'use strict';

const { abortError, throwIfAborted } = require('./errors');

/**
 * 官方网页版真实音源嗅探（仅 Electron 主进程可用）。
 *
 * 用隐藏的 BrowserWindow 复用用户本人的登录分区加载官方歌曲页并自动点击播放，
 * 通过 session.webRequest 捕获网页版真实放行的音频媒体 URL
 * （即用户自己账号在官方页面可访问的内容），随后交回 stream:// 代理播放。
 * 仅作为接口方式失败后的最后回退，不绕过任何权限校验。
 */

function createSniffer({ session, BrowserWindow, partitions, getUserAgent, log }) {
  const logger = typeof log === 'function' ? log : () => {};
  const platformQueues = new Map();

  const DEFAULT_PAGES = {
    qq: (id) => `https://y.qq.com/n/ryqq/songDetail/${id}`,
    netease: (id) => `https://music.163.com/song?id=${id}`,
    kugou: (id) => `https://www.kugou.com/mixsong/${id}.html`,
  };
  const HOST_PATTERNS = {
    qq: /(qqmusic\.qq\.com|gtimg\.cn)$/,
    netease: /(126\.net|163\.com)$/,
    kugou: /(kugou\.com|kugou\.net)$/,
  };
  const MEDIA_PATTERN = /\.(m4a|flac|mp3|ogg|aac|opus|m4s)(\?|&|$)/i;

  function raceWithAbort(promise, signal) {
    if (!signal) return promise;
    throwIfAborted(signal, '音源嗅探已取消');
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(abortError(signal, '音源嗅探已取消'));
      signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve(promise).then(
        (value) => {
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        (error) => {
          signal.removeEventListener('abort', onAbort);
          reject(error);
        }
      );
    });
  }

  function abortableDelay(milliseconds, signal) {
    if (!signal) return new Promise((resolve) => setTimeout(resolve, milliseconds));
    throwIfAborted(signal, '音源嗅探已取消');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, milliseconds);
      const onAbort = () => {
        clearTimeout(timer);
        reject(abortError(signal, '音源嗅探已取消'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  const CLICK_SCRIPT = `(() => {
    const w = window;
    w.__rippleSniffClicks = w.__rippleSniffClicks || 0;
    const media = document.querySelector('audio');
    if (media && !media.paused) return 'already-playing';
    if (media && w.__rippleSniffClicks > 0) {
      media.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      media.play().catch(() => {});
      return 'resume-audio';
    }
    if (w.__rippleSniffClicks >= 3) return 'waiting';
    const closer = [...document.querySelectorAll('[class*="close"],[class*="Close"]')]
      .find((node) => node.offsetWidth > 8 && node.offsetWidth < 60 && node.offsetHeight > 8);
    if (closer && w.__rippleSniffClicks === 0) { closer.click(); }
    const selectors = [
      '.mod_btn_play', '.js_all_play', '.mod_btn__play', '#btnplay', '.js_play',
      '.data__actions a', '[class*="btn_play"]', '[class*="playBtn"]',
      '[class*="play-btn"]', '[aria-label*="播放"]', '.data__actions .mod_btn'
    ];
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el) { el.click(); w.__rippleSniffClicks += 1; return 'clicked:' + selector + '#' + w.__rippleSniffClicks; }
    }
    // 酷狗新版播放器的按钮是无文本的 span/i，类名由构建工具改写；
    // 按可见尺寸与 play/pause 语义定位，避免误点整个播放器容器。
    const iconCandidates = [...document.querySelectorAll('button,a,span,i,div')]
      .filter((node) => {
        const semantic = [
          node.className, node.id, node.getAttribute('title'),
          node.getAttribute('aria-label'), node.getAttribute('data-testid')
        ].map((value) => String(value || '')).join(' ');
        const rect = node.getBoundingClientRect();
        return /(^|[-_ ])(?:play|pause)(?:[-_ ]|$)/i.test(semantic)
          && rect.width >= 18 && rect.width <= 180
          && rect.height >= 18 && rect.height <= 180
          && getComputedStyle(node).visibility !== 'hidden';
      })
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return ar.width * ar.height - br.width * br.height;
      });
    if (iconCandidates[0]) {
      iconCandidates[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      iconCandidates[0].click();
      w.__rippleSniffClicks += 1;
      return 'semantic-play#' + w.__rippleSniffClicks;
    }
    const buttons = [...document.querySelectorAll('a,button')]
      .filter((node) => /播放/.test(node.textContent || '') && node.offsetWidth > 30);
    if (buttons[0]) { buttons[0].click(); w.__rippleSniffClicks += 1; return 'text-match#' + w.__rippleSniffClicks; }
    return 'no-trigger';
  })()`;

  async function sniffOnce(platform, id, requestedPageUrl = '', { signal } = {}) {
    throwIfAborted(signal, '音源嗅探已取消');
    const partition = process.env.RIPPLE_SNIFF_GUEST ? `sniff-guest-${platform}` : partitions[platform];
    if (!partition) return null;
    const ses = session.fromPartition(partition);
    const pageUrl = requestedPageUrl || DEFAULT_PAGES[platform]?.(id);
    if (!pageUrl) return null;
    const hostPattern = HOST_PATTERNS[platform];
    const debug = Boolean(process.env.RIPPLE_SNIFF_DEBUG);
    let captured = null;
    let receiveMedia;
    const mediaReady = new Promise((resolve) => { receiveMedia = resolve; });
    const seen = [];
    const listener = (details, callback) => {
      try {
        const host = new URL(details.url).hostname;
        if (MEDIA_PATTERN.test(details.url) && hostPattern?.test(host)) {
          seen.push(details.statusCode);
          const headers = Object.entries(details.responseHeaders || {});
          const contentType = String(headers.find(([name]) => name.toLowerCase() === 'content-type')?.[1]?.[0] || '');
          const media = /^(audio\/|application\/(octet-stream|x-mpegurl)|video\/mp4|binary\/octet-stream)/i.test(contentType);
          if (!captured && media && [200, 206].includes(details.statusCode)) {
            captured = { url: details.url };
            receiveMedia();
          }
        }
      } catch {
        // 忽略异常请求，继续嗅探
      }
      callback({});
    };
    ses.webRequest.onHeadersReceived({ urls: ['*://*/*'] }, listener);
    const sniffWindow = new BrowserWindow({
      show: false,
      width: 1280,
      height: 800,
      webPreferences: { partition, sandbox: true, autoplayPolicy: 'no-user-gesture-required' }
    });
    sniffWindow.webContents.setAudioMuted(true);
    let cleaned = false;
    let stopped = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      stopped = true;
      try { ses.webRequest.onHeadersReceived(null); } catch { /* 已清理 */ }
      try { if (!sniffWindow.isDestroyed()) sniffWindow.destroy(); } catch { /* 已销毁 */ }
    };
    const onAbort = () => cleanup();
    signal?.addEventListener('abort', onAbort, { once: true });
    const watchdog = setTimeout(cleanup, 22000);
    const triggers = [];
    try {
      await raceWithAbort(Promise.race([sniffWindow.loadURL(pageUrl), mediaReady]), signal);
      if (!captured) await Promise.race([abortableDelay(650, signal), mediaReady]);
      const deadline = Date.now() + 16000;
      while (!captured && !stopped && Date.now() < deadline) {
        const result = await raceWithAbort(
          sniffWindow.webContents.executeJavaScript(CLICK_SCRIPT, true).catch(() => 'trigger-failed'),
          signal
        );
        triggers.push(String(result));
        if (!captured) await Promise.race([abortableDelay(1050, signal), mediaReady]);
      }
    } catch (error) {
      if (signal?.aborted) throw abortError(signal, '音源嗅探已取消');
      // 页面加载失败按未捕获处理
    } finally {
      clearTimeout(watchdog);
      signal?.removeEventListener('abort', onAbort);
      if (debug && !captured && !signal?.aborted && !sniffWindow.isDestroyed()) {
        const title = await sniffWindow.webContents.executeJavaScript('document.title').catch(() => '?');
        logger(`[sniff] ${platform} miss title=${JSON.stringify(title)} triggers=${JSON.stringify(triggers)} seen=${seen.length}`);
      }
      cleanup();
    }
    return captured;
  }

  /** 捕获失败重试一次（页面渲染慢时第一轮可能来不及触发播放）。 */
  async function sniffWithRetry(platform, id, pageUrl = '', options = {}, attempt = 0) {
    throwIfAborted(options.signal, '音源嗅探已取消');
    const captured = await sniffOnce(platform, id, pageUrl, options);
    if (captured) return captured;
    if (attempt < 1) return sniffWithRetry(platform, id, pageUrl, options, attempt + 1);
    return null;
  }

  // Electron 的 webRequest 每个事件只能注册一个监听器。同一平台并发嗅探时
  // 串行执行，避免后一次注册覆盖前一次监听器并导致两首歌都随机失败。
  function sniff(platform, id, pageUrl = '', options = {}) {
    const signal = options?.signal;
    throwIfAborted(signal, '音源嗅探已取消');
    const previousTail = platformQueues.get(platform) || Promise.resolve();
    const task = previousTail.catch(() => {}).then(() => {
      throwIfAborted(signal, '音源嗅探已取消');
      return sniffWithRetry(platform, id, pageUrl, options);
    });
    // Keep a non-rejecting tail in the per-platform queue. A canceled queued
    // task remains ordered behind the active sniffer, while its caller is
    // released immediately by raceWithAbort below.
    const tail = task.catch(() => {});
    platformQueues.set(platform, tail);
    tail.then(() => {
      if (platformQueues.get(platform) === tail) platformQueues.delete(platform);
    });
    return raceWithAbort(task, signal);
  }

  return { sniff };
}

module.exports = { createSniffer };

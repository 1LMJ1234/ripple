'use strict';

const { abortError, throwIfAborted, httpError } = require('./errors');

/**
 * 统一 HTTP 传输层。
 *
 * 通过依赖注入同时支持两种运行环境：
 * - Electron 主进程：transport 走 session.fromPartition(partition).fetch
 *   （自动携带该平台的登录 Cookie，与官方网页版同源同会话）；
 * - 纯 Node（测试）：transport 走全局 fetch（无登录态，访客模式）。
 *
 * 所有请求都有超时与 AbortSignal 支持；日志输出前统一 redact 敏感信息。
 */

const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';

const SECRET_PATTERN = /(Cookie|token|vkey|musickey|music_key|qm_keyst|qqmusic_key|authst|sessionid(?:_ss)?|sid_guard|MUSIC_U|KugooPwd|p_skey|skey|p_lskey|wxrefresh_token|__csrf)(=|: ?)[^;"'&\s]+/gi;

/** 日志脱敏：绝不输出 Cookie、token、vkey 或完整签名参数。 */
function redactSecrets(input) {
  return String(input ?? '').replace(SECRET_PATTERN, '$1=<redacted>');
}

/**
 * @param {object} deps
 * @param {(platform:string)=>((url:string,init:object)=>Promise<any>)|null} deps.getSessionFetch
 *   返回某平台分区会话的 fetch；不可用时返回 null。
 * @param {(url:string,init:object)=>Promise<any>} [deps.fetchImpl] 非会话 fetch（默认全局 fetch）。
 * @param {(msg:string)=>void} [deps.log]
 */
function createHttp({ getSessionFetch, fetchImpl, log } = {}) {
  const baseFetch = fetchImpl || globalThis.fetch;
  if (typeof baseFetch !== 'function') throw new Error('当前运行时没有可用的 fetch');
  const logger = typeof log === 'function' ? log : () => {};

  function platformFetch(platform) {
    const sessionFetch = platform && getSessionFetch ? getSessionFetch(platform) : null;
    return typeof sessionFetch === 'function' ? sessionFetch : null;
  }

  /**
   * 核心请求：优先平台会话传输，失败时回退非会话传输（或反之）。
   * 有些平台（如酷狗历史路由）在 Chromium 会话里会被拦截，
   * 而 Node/Undici 可以放行，因此保留双通道回退。
   */
  async function request(url, { platform = '', headers = {}, method = 'GET', body, timeoutMs = 9000, signal, session = 'auto' } = {}) {
    throwIfAborted(signal);
    const timeoutSignal = AbortSignal.timeout(Math.max(1, Math.min(60000, Number(timeoutMs) || 9000)));
    const init = {
      method,
      headers: { 'User-Agent': DESKTOP_UA, ...headers },
      redirect: 'follow',
      // 搜索层传入取消信号时仍保留单次 HTTP 请求超时，避免某个传输
      // 已开始但永不结束。Electron 37 / Node 22 均支持 AbortSignal.any。
      signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal
    };
    if (body !== undefined) init.body = body;
    const transports = [];
    const sessionFetch = platformFetch(platform);
    if (session !== 'never' && sessionFetch) transports.push((u, i) => sessionFetch(u, { ...i, credentials: 'include' }));
    if (session !== 'only') transports.push((u, i) => baseFetch(u, i));
    if (session === 'only' && !sessionFetch) transports.push((u, i) => baseFetch(u, i));
    let lastError;
    for (let index = 0; index < transports.length; index += 1) {
      const transport = transports[index];
      try {
        const response = await transport(url, init);
        const hasFallback = index < transports.length - 1;
        // Authentication, permission and rate-limit refusals are authoritative.
        // Switching transports must never retry those requests behind the user's back.
        const retryableStatus = response?.status === 408 || response?.status >= 500;
        if (!hasFallback || !retryableStatus) return response;
        try { await response.body?.cancel(); } catch { /* 部分传输层不支持 cancel */ }
        logger(`[http] transport fallback ${new URL(url).host}${new URL(url).pathname} HTTP ${response.status}`);
      } catch (error) {
        lastError = error;
        if (init.signal.aborted) throw error;
        logger(`[http] transport fallback ${new URL(url).host}${new URL(url).pathname} ${redactSecrets(error?.message || error)}`);
      }
    }
    throw lastError || new Error('所有传输层均失败');
  }

  async function fetchJson(url, options = {}) {
    const response = await request(url, options);
    if (!response.ok) throw httpError(response.status, new URL(url).origin + '/');
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch {
      // 官方接口偶尔用 JSONP/回调包裹，兜底剥一层
      const json = text.match(/\{[\s\S]*\}/)?.[0];
      if (json) return JSON.parse(json);
      throw new Error('响应不是 JSON');
    }
  }

  async function fetchText(url, options = {}) {
    const response = await request(url, options);
    if (!response.ok) throw httpError(response.status, new URL(url).origin + '/');
    return response.text();
  }

  const MEDIA_TYPES = /^(audio\/|application\/octet-stream|application\/x-mpegurl|video\/mp4|binary\/octet-stream)/i;

  /**
   * 播放地址验证：发 Range: bytes=0-1，检查状态码与 Content-Type。
   * 绝不把 HTML 登录页 / JSON 错误页当成音乐。
   * @returns {Promise<{ok:boolean,status:number,contentType:string,acceptsRanges:boolean}>}
   */
  async function probeStream(url, { platform = '', headers = {}, timeoutMs = 3800, signal } = {}) {
    let response;
    try {
      response = await request(url, {
        platform,
        session: 'never', // 验证用裸请求即可，避免会话传输的额外开销与重定向差异
        headers: { ...headers, Range: 'bytes=0-1' },
        timeoutMs,
        signal
      });
    } catch (error) {
      if (signal?.aborted) throw abortError(signal, '音源验证已取消');
      return { ok: false, status: 0, contentType: '', acceptsRanges: false, error: redactSecrets(error?.message || error) };
    }
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    const status = response.status;
    // The headers already identify the response. A slow CDN must not hold
    // playback until the transport finishes tearing down a 2-byte probe.
    try { void response.body?.cancel()?.catch(() => {}); } catch { /* 部分传输层不支持 cancel */ }
    const looksHtml = contentType.includes('text/html') || contentType.includes('json') || contentType.includes('xml');
    const ok = (status === 200 || status === 206) && (MEDIA_TYPES.test(contentType) || (!looksHtml && contentType !== ''));
    return {
      ok,
      status,
      contentType,
      finalUrl: response.url || url,
      acceptsRanges: status === 206 || /bytes/i.test(String(response.headers.get('accept-ranges') || ''))
    };
  }

  return { request, fetchJson, fetchText, probeStream, DESKTOP_UA, redactSecrets };
}

module.exports = { createHttp, redactSecrets, DESKTOP_UA };

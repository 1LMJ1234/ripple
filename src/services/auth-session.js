'use strict';

const { redactSecrets } = require('./music/http');

/**
 * 官方网页登录会话管理器。
 *
 * 每个平台使用独立的 persist: 分区；登录是否成功只由 Provider 的真实账号
 * 校验结果决定，不能再用“存在任意 Cookie”冒充已登录。
 */
function createAuthSessionManager({
  session,
  BrowserWindow,
  configs,
  getUserAgent,
  getAuthStatus,
  isInternalCookieChange = () => false,
  emit = () => {},
  log = () => {}
}) {
  const flows = new Map();
  const sessions = new Map();

  async function flushSession(ses) {
    if (!ses) return;
    try {
      // Electron 版本间 flushStorageData 既出现过同步 void，也出现过 Promise。
      await Promise.resolve(ses.flushStorageData());
    } catch {
      // 持久化失败不应破坏登录确认，后续 Cookie 变化还会再次触发。
    }
  }

  function publicState(platform, patch = {}) {
    const flow = flows.get(platform);
    return {
      platform,
      phase: flow?.phase || 'idle',
      windowOpen: Boolean(flow?.window && !flow.window.isDestroyed()),
      checkedAt: flow?.checkedAt || 0,
      generation: flow?.generation || 0,
      message: flow?.message || '',
      ...(flow?.status || {}),
      ...patch
    };
  }

  function notify(platform, patch = {}) {
    const payload = publicState(platform, patch);
    emit(payload);
    return payload;
  }

  function isAllowedLoginUrl(platform, rawUrl) {
    try {
      const protocol = new URL(rawUrl).protocol;
      if (protocol !== 'https:' && protocol !== 'http:') return false;
      const host = new URL(rawUrl).hostname.toLowerCase();
      return (configs[platform]?.loginHosts || configs[platform]?.hosts || [])
        .some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
    } catch {
      return false;
    }
  }

  function platformSession(platform) {
    const config = configs[platform];
    if (!config) return null;
    if (sessions.has(platform)) return sessions.get(platform);
    const ses = session.fromPartition(config.partition);
    const userAgent = getUserAgent();
    ses.setUserAgent(userAgent);
    ses.setPermissionRequestHandler((_webContents, permission, callback) => {
      // 登录只需要安全网页、剪贴板和全屏；摄像头、麦克风、定位、通知一律拒绝。
      callback(['clipboard-sanitized-write', 'fullscreen'].includes(permission));
    });
    sessions.set(platform, ses);
    return ses;
  }

  async function verify(platform, reason = 'manual') {
    const config = configs[platform];
    if (!config) return { platform, phase: 'error', logged: false, message: '不支持此来源或来源已移除' };
    let flow = flows.get(platform);
    if (!flow) {
      flow = { phase: 'idle', window: null, children: new Set(), status: {}, checkedAt: 0, checking: null, message: '', generation: 0 };
      flows.set(platform, flow);
    }
    if (flow.loggingOut) return publicState(platform, { logged: false, verified: false, reason });
    const generation = Number(flow.generation) || 0;
    if (flow.checking?.generation === generation) return flow.checking.promise;
    flow.phase = flow.window && !flow.window.isDestroyed() ? 'verifying' : flow.phase;
    notify(platform, { reason });
    const verification = { generation, promise: null };
    flow.checking = verification;
    verification.promise = (async () => {
      try {
        const status = await getAuthStatus(platform);
        if (flow.loggingOut || generation !== (Number(flow.generation) || 0)) return publicState(platform, { reason, superseded: true });
        flow.status = status || { logged: false };
        flow.checkedAt = Date.now();
        if (status?.logged) {
          flow.phase = 'authenticated';
          flow.message = '登录成功，账号权限已由官方接口确认';
          await flushSession(platformSession(platform));
          if (flow.loggingOut || generation !== (Number(flow.generation) || 0)) return publicState(platform, { reason, superseded: true });
          if (flow.window && !flow.window.isDestroyed()) {
            flow.window.setTitle(`${config.name} · 登录成功，可以关闭此窗口`);
          }
        } else if (flow.window && !flow.window.isDestroyed()) {
          flow.phase = status?.verificationUnavailable ? 'unverified' : 'waiting';
          flow.message = status?.message || status?.error || '请在官方页面完成登录，完成后会自动确认';
        } else {
          flow.phase = status?.verificationUnavailable ? 'unverified' : 'idle';
          flow.message = status?.message || status?.error || '';
        }
      } catch (error) {
        if (flow.loggingOut || generation !== (Number(flow.generation) || 0)) return publicState(platform, { reason, superseded: true });
        flow.status = { logged: false, verified: false, verificationUnavailable: true, retryable: true };
        flow.checkedAt = Date.now();
        flow.phase = flow.window && !flow.window.isDestroyed() ? 'waiting' : 'idle';
        flow.message = '暂时无法确认账号，请检查网络后重试';
        log(`[auth] ${platform} verify failed: ${redactSecrets(error?.message || error)}`);
      } finally {
        if (flow.checking === verification) flow.checking = null;
      }
      return notify(platform, { reason });
    })();
    flow.checking = verification;
    return verification.promise;
  }

  function scheduleVerify(platform, reason, delay = 650) {
    const flow = flows.get(platform);
    if (!flow) return;
    clearTimeout(flow.verifyTimer);
    flow.verifyTimer = setTimeout(() => verify(platform, reason).catch(() => {}), delay);
  }

  function attachChildWindow(platform, child) {
    const flow = flows.get(platform);
    if (!flow || !child) return;
    flow.children.add(child);
    child.webContents.setUserAgent(getUserAgent());
    child.on('closed', () => {
      flow.children.delete(child);
      scheduleVerify(platform, 'popup-closed', 350);
    });
    child.webContents.on('did-finish-load', () => scheduleVerify(platform, 'popup-loaded', 900));
  }

  async function start(platform, requestedUrl = '') {
    const config = configs[platform];
    if (!config) return { platform, phase: 'error', logged: false, message: '不支持此来源或来源已移除' };
    const target = requestedUrl && isAllowedLoginUrl(platform, requestedUrl)
      ? requestedUrl
      : config.loginUrl || config.url;
    let flow = flows.get(platform);
    if (!flow) {
      flow = { phase: 'opening', window: null, children: new Set(), status: {}, checkedAt: 0, checking: null, message: '', verifyTimer: null, pollTimer: null, generation: 0 };
      flows.set(platform, flow);
    }
    if (flow.window && !flow.window.isDestroyed()) {
      if (flow.window.isMinimized()) flow.window.restore();
      flow.window.show();
      flow.window.focus();
      if (requestedUrl && flow.window.webContents.getURL() !== target) await flow.window.loadURL(target).catch(() => {});
      scheduleVerify(platform, 'refocus', 100);
      return publicState(platform);
    }

    const ses = platformSession(platform);
    flow.phase = 'opening';
    flow.message = '正在打开官方登录页面…';
    const pageWindow = new BrowserWindow({
      width: 1180,
      height: 820,
      minWidth: 880,
      minHeight: 640,
      autoHideMenuBar: true,
      title: `${config.name} · 安全登录`,
      backgroundColor: '#090b10',
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nativeWindowOpen: true,
        partition: config.partition
      }
    });
    flow.window = pageWindow;
    pageWindow.webContents.setUserAgent(getUserAgent());
    pageWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (!isAllowedLoginUrl(platform, url)) return { action: 'deny' };
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 720,
          parent: pageWindow,
          autoHideMenuBar: true,
          backgroundColor: '#090b10',
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            nativeWindowOpen: true,
            partition: config.partition
          }
        }
      };
    });
    pageWindow.webContents.on('did-create-window', (child) => attachChildWindow(platform, child));
    pageWindow.webContents.on('did-start-loading', () => {
      if (flow.phase !== 'authenticated') {
        flow.phase = 'opening';
        flow.message = '官方页面加载中…';
        notify(platform);
      }
    });
    pageWindow.webContents.on('did-finish-load', () => {
      if (flow.phase !== 'authenticated') {
        flow.phase = 'waiting';
        flow.message = '请在官方页面完成登录，完成后会自动确认';
        notify(platform);
      }
      scheduleVerify(platform, 'page-loaded', 900);
    });
    pageWindow.webContents.on('did-fail-load', (_event, code, description, validatedUrl, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      flow.phase = 'error';
      flow.message = `官方页面加载失败：${description || code}`;
      notify(platform, { failedHost: (() => { try { return new URL(validatedUrl).hostname; } catch { return ''; } })() });
    });
    pageWindow.on('closed', () => {
      clearTimeout(flow.verifyTimer);
      clearInterval(flow.pollTimer);
      flow.window = null;
      for (const child of flow.children) {
        try { if (!child.isDestroyed()) child.close(); } catch { /* 已关闭 */ }
      }
      flow.children.clear();
      ses.cookies.removeListener('changed', flow.cookieListener);
      flushSession(ses);
      verify(platform, 'window-closed').catch(() => {});
    });

    const authCookieNames = new Set((config.authCookies || []).map((name) => name.toLowerCase()));
    flow.cookieListener = (_event, cookie, cause, removed) => {
      if (!cookie?.name || !authCookieNames.has(cookie.name.toLowerCase())) return;
      if (isInternalCookieChange(platform, cookie, removed)) return;
      flow.generation = (Number(flow.generation) || 0) + 1;
      flow.status = { ...flow.status, logged: false, verified: false };
      flow.phase = 'verifying';
      flow.message = '正在确认新的网页会话…';
      notify(platform);
      scheduleVerify(platform, 'credential-cookie', 500);
    };
    ses.cookies.on('changed', flow.cookieListener);
    let polls = 0;
    flow.pollTimer = setInterval(() => {
      if (++polls > 40) { clearInterval(flow.pollTimer); return; }
      if (flow.window && !flow.window.isDestroyed() && flow.phase !== 'authenticated') {
        verify(platform, 'poll').catch(() => {});
      }
    }, 3000);

    notify(platform);
    // 窗口立即出现，网页在后台加载；不能让 IPC 等待官方 SPA 的 load
    // 事件，否则长连接页面会让主界面一直像“无法登录”。
    pageWindow.show();
    pageWindow.loadURL(target, { userAgent: getUserAgent() }).catch((error) => {
      flow.phase = 'error';
      flow.message = `无法打开官方登录页面：${error?.message || '网络异常'}`;
      notify(platform);
    });
    return publicState(platform);
  }

  async function status(platform = '') {
    if (platform) return verify(platform, 'status');
    const entries = await Promise.all(Object.keys(configs).map(async (key) => [key, await verify(key, 'status')]));
    return Object.fromEntries(entries);
  }

  async function logout(platform) {
    const config = configs[platform];
    if (!config) return { platform, phase: 'error', logged: false, message: '不支持此来源或来源已移除' };
    const flow = flows.get(platform);
    if (flow) {
      flow.loggingOut = true;
      flow.generation = (Number(flow.generation) || 0) + 1;
      flow.status = { logged: false, verified: false };
      flow.phase = 'idle';
      flow.message = '';
      clearTimeout(flow.verifyTimer);
      clearInterval(flow.pollTimer);
      notify(platform);
    }
    if (flow?.window && !flow.window.isDestroyed()) flow.window.close();
    const ses = platformSession(platform);
    await ses.clearStorageData({
      storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage']
    }).catch(() => {});
    await ses.clearCache().catch(() => {});
    await flushSession(ses);
    if (flow) {
      flow.status = { logged: false };
      flow.phase = 'idle';
      flow.message = '';
      flow.generation = (Number(flow.generation) || 0) + 1;
      flow.loggingOut = false;
    }
    return notify(platform, { logged: false, sessionReady: false });
  }

  async function repair(platform) {
    const flow = flows.get(platform);
    if (flow?.window && !flow.window.isDestroyed()) {
      await flow.window.webContents.session.clearCache().catch(() => {});
      flow.window.webContents.reloadIgnoringCache();
      flow.phase = 'opening';
      flow.message = '正在重新加载官方登录页面…';
      return notify(platform);
    }
    return start(platform);
  }

  function close(platform) {
    if (!configs[platform]) return { platform, phase:'error', logged:false, message:'不支持此来源或来源已移除' };
    const flow = flows.get(platform);
    if (flow?.window && !flow.window.isDestroyed()) flow.window.close();
    return publicState(platform);
  }

  return { start, status, verify, logout, repair, close, isAllowedLoginUrl };
}

module.exports = { createAuthSessionManager };

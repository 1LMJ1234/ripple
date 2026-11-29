'use strict';

/**
 * 统一错误模型。所有 provider 失败都抛出 MusicError，
 * index.js 负责序列化为 renderer 可理解的 { error, code, pageUrl, retryable }。
 */

const ERROR_CODES = Object.freeze({
  LOGIN_REQUIRED: 'LOGIN_REQUIRED',
  VIP_REQUIRED: 'VIP_REQUIRED',
  COPYRIGHT: 'COPYRIGHT',
  REGION_BLOCKED: 'REGION_BLOCKED',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  RATE_LIMITED: 'RATE_LIMITED',
  AUTH_UNVERIFIED: 'AUTH_UNVERIFIED',
  API_CHANGED: 'API_CHANGED',
  NETWORK_ERROR: 'NETWORK_ERROR',
  INVALID_INPUT: 'INVALID_INPUT',
  NOT_FOUND: 'NOT_FOUND'
});

class MusicError extends Error {
  constructor(message, { code = ERROR_CODES.API_CHANGED, pageUrl = '', retryable = false, needsLogin = code === ERROR_CODES.LOGIN_REQUIRED,
    status = 0, cause } = {}) {
    super(message);
    this.name = 'MusicError';
    this.code = code;
    this.pageUrl = pageUrl;
    this.retryable = retryable;
    this.needsLogin = Boolean(needsLogin);
    this.status = Number(status) || 0;
    if (cause) this.cause = cause;
  }

  toJSON() {
    return {
      error: this.message,
      code: this.code,
      pageUrl: this.pageUrl,
      retryable: this.retryable,
      needsLogin: this.needsLogin,
      status: this.status
    };
  }
}

function isMusicError(value) {
  return value instanceof MusicError || (value && value.name === 'MusicError');
}

function abortError(signal, message = '操作已取消') {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal, message) {
  if (signal?.aborted) throw abortError(signal, message);
}

/** 把任意异常归一化成 MusicError（网络/超时类归为 NETWORK_ERROR）。 */
function toMusicError(error, fallbackMessage, options = {}) {
  if (isMusicError(error)) return error;
  const message = String(error?.message || error || fallbackMessage || '未知错误');
  const network = /timeout|abort|timed out|network|fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|socket|HTTP 5\d\d/i.test(message);
  return new MusicError(fallbackMessage && network ? `${fallbackMessage}（网络异常）` : (fallbackMessage || message), {
    code: network ? ERROR_CODES.NETWORK_ERROR : (options.code || ERROR_CODES.API_CHANGED),
    pageUrl: options.pageUrl || '',
    retryable: network || Boolean(options.retryable),
    cause: error
  });
}

function httpError(status, pageUrl = '') {
  const code = status === 401 ? ERROR_CODES.LOGIN_REQUIRED
    : status === 403 ? ERROR_CODES.PERMISSION_DENIED
      : status === 429 ? ERROR_CODES.RATE_LIMITED
        : status === 404 ? ERROR_CODES.NOT_FOUND
          : status >= 500 || status === 408 ? ERROR_CODES.NETWORK_ERROR : ERROR_CODES.API_CHANGED;
  const detail = status === 401 ? '平台要求重新登录' : status === 403 ? '平台拒绝该请求，需在官方页面确认权限'
    : status === 429 ? '平台请求过于频繁，请稍后重试' : '平台请求失败';
  return new MusicError(`HTTP ${status}：${detail}`, { code, status, pageUrl, retryable: status === 429 || status === 408 || status >= 500 });
}

function isAccessError(error) {
  return [ERROR_CODES.LOGIN_REQUIRED, ERROR_CODES.PERMISSION_DENIED, ERROR_CODES.REGION_BLOCKED,
    ERROR_CODES.VIP_REQUIRED, ERROR_CODES.COPYRIGHT, ERROR_CODES.RATE_LIMITED].includes(error?.code);
}

/** Official APIs often report access failures inside a HTTP 200 JSON body. */
function assertPlatformAccess(data, platform, { success = [0, 200], pageUrl = '' } = {}) {
  const raw = data?.code ?? data?.retcode ?? data?.errno;
  const message = String(data?.message || data?.msg || data?.error_msg || '').slice(0, 160);
  if (/歌单被.*隐私|私密歌单|permission denied|access denied/i.test(message)) {
    throw new MusicError(`${platform}未放行该内容，请在官方页面确认权限`, { code: ERROR_CODES.PERMISSION_DENIED, pageUrl });
  }
  if (raw === undefined || raw === null || success.includes(Number(raw))) return;
  const value = Number(raw);
  if ([301, 401, 1000, -100].includes(value)) {
    throw new MusicError(`${platform}要求重新登录`, { code: ERROR_CODES.LOGIN_REQUIRED, pageUrl });
  }
  if ([403, 4000, 460, -460].includes(value) || /隐私|私密|权限|privacy|permission denied/i.test(message)) {
    throw new MusicError(`${platform}未放行该内容，请在官方页面确认权限`, { code: ERROR_CODES.PERMISSION_DENIED, pageUrl });
  }
  if (value === 429) {
    throw new MusicError(`${platform}请求过于频繁，请稍后重试`, { code: ERROR_CODES.RATE_LIMITED, pageUrl, retryable: true });
  }
  if (value === 404) throw new MusicError(`${platform}未找到该内容`, { code: ERROR_CODES.NOT_FOUND, pageUrl });
  throw new MusicError(`${platform}接口返回异常`, { code: ERROR_CODES.API_CHANGED, pageUrl, retryable: true });
}

module.exports = { ERROR_CODES, MusicError, isMusicError, abortError, throwIfAborted, toMusicError, httpError, isAccessError, assertPlatformAccess };

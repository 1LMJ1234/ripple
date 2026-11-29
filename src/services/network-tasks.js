'use strict';

const crypto = require('node:crypto');
const { ERROR_CODES, toMusicError } = require('./music/errors');

function operationIdFor(value) {
  const id = String(value || '').trim();
  return /^[a-zA-Z0-9:_-]{1,96}$/.test(id) ? id : '';
}

/** Bounded, sender-owned requests shared by the main-process network IPCs. */
function createNetworkTaskManager({ maxTasks = 64 } = {}) {
  const active = new Map();

  function cancel(operationId, sender, reason = 'canceled') {
    const record = active.get(operationIdFor(operationId));
    if (!record || record.sender !== sender) return false;
    if (!record.controller.signal.aborted) {
      record.reason = reason;
      const error = new Error(reason === 'timeout' ? '网络操作超时' : '网络操作已取消');
      error.name = 'AbortError';
      record.controller.abort(error);
    }
    return true;
  }

  function cancelAll(reason = 'shutdown') {
    for (const [id, record] of active) cancel(id, record.sender, reason);
  }

  function failure(kind, operationId, patch) {
    const result = { operationId, ...patch };
    if (kind === 'search') Object.assign(result, { netease: [], qq: [], kugou: [],
      errors: { network: result.error }, diagnostics: { network: { ...patch } } });
    if (kind === 'playlist') result.tracks = [];
    return result;
  }

  async function run({ sender, operationId: requestedId = '', kind = '', timeoutMs = 12000 }, task) {
    const explicitId = String(requestedId || '').trim();
    const operationId = operationIdFor(explicitId) || (!explicitId ? `legacy-${crypto.randomUUID()}` : '');
    if (!operationId) return failure(kind, '', { error: '网络操作标识无效', code: ERROR_CODES.INVALID_INPUT, retryable: false });
    const previous = active.get(operationId);
    if (previous && previous.sender !== sender) {
      return failure(kind, operationId, { error: '此网络操作属于其他窗口', code: ERROR_CODES.PERMISSION_DENIED, retryable: false });
    }
    if (previous) cancel(operationId, sender, 'superseded');
    if (!sender || sender.isDestroyed?.()) return failure(kind, operationId, { error: '播放器窗口已关闭', canceled: true, code: ERROR_CODES.NETWORK_ERROR, retryable: true });
    if (active.size >= maxTasks && !previous) return failure(kind, operationId, { error: '网络操作过多，请稍后重试', code: ERROR_CODES.RATE_LIMITED, retryable: true });
    const controller = new AbortController();
    const record = { sender, controller, reason: '', timer: null, onDestroyed: null };
    active.set(operationId, record);
    record.onDestroyed = () => cancel(operationId, sender, 'shutdown');
    sender.once?.('destroyed', record.onDestroyed);
    record.timer = setTimeout(() => cancel(operationId, sender, 'timeout'), Math.max(1, Math.min(30000, Number(timeoutMs) || 12000)));
    let onAbort;
    const aborted = new Promise((_resolve, reject) => {
      onAbort = () => reject(controller.signal.reason);
      controller.signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      const result = await Promise.race([Promise.resolve().then(() => task(controller.signal)), aborted]);
      if (controller.signal.aborted || active.get(operationId) !== record || sender.isDestroyed?.()) {
        throw controller.signal.reason || new Error('网络操作已替换');
      }
      return { ...(result || {}), operationId };
    } catch (error) {
      if (controller.signal.aborted || active.get(operationId) !== record || sender.isDestroyed?.()) {
        const timedOut = record.reason === 'timeout';
        return failure(kind, operationId, { error: timedOut ? '网络操作超时，请检查网络后重试' : '网络操作已取消',
          canceled: !timedOut, timedOut, code: ERROR_CODES.NETWORK_ERROR, retryable: true });
      }
      return failure(kind, operationId, toMusicError(error, '网络操作失败', { retryable: true }).toJSON());
    } finally {
      clearTimeout(record.timer);
      controller.signal.removeEventListener('abort', onAbort);
      sender.removeListener?.('destroyed', record.onDestroyed);
      if (active.get(operationId) === record) active.delete(operationId);
    }
  }

  return { run, cancel, cancelAll, get pending() { return active.size; } };
}

module.exports = { createNetworkTaskManager, operationIdFor };

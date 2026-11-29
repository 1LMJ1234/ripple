(function (root) {
  'use strict';
  const slotKey = (item) => typeof item === 'string'
    ? item
    : (item && typeof item.queueEntryId === 'string' ? item.queueEntryId + '\0' + (item.trackId || '') : String(item));
  const copyItem = (item) => item && typeof item === 'object' ? { queueEntryId: item.queueEntryId, trackId: item.trackId } : item;
  const copy = (ids) => ids.map(copyItem);
  const same = (a, b) => a.length === b.length && a.every((item, i) => slotKey(item) === slotKey(b[i]));
  function create(initial = []) {
    let current = copy(initial), past = [], future = [];
    const reset = ids => { current = copy(ids); past = []; future = []; };
    const record = ids => {
      if (same(current, ids)) return;
      past.push(current); if (past.length > 20) past.shift();
      current = copy(ids); future = [];
    };
    const step = direction => {
      const from = direction === 'redo' ? future : past;
      const to = direction === 'redo' ? past : future;
      if (!from.length) return null;
      to.push(current); current = from.pop(); return copy(current);
    };
    return { record, reset, step, inspect: () => ({ undo: past.length, redo: future.length }) };
  }
  const api = { create };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QueueHistory = api;
})(typeof window === 'object' ? window : globalThis);

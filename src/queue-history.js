(function (root) {
  'use strict';
  const same = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
  function create(initial = []) {
    let current = [...initial], past = [], future = [];
    const reset = ids => { current = [...ids]; past = []; future = []; };
    const record = ids => {
      if (same(current, ids)) return;
      past.push(current); if (past.length > 20) past.shift();
      current = [...ids]; future = [];
    };
    const step = direction => {
      const from = direction === 'redo' ? future : past;
      const to = direction === 'redo' ? past : future;
      if (!from.length) return null;
      to.push(current); current = from.pop(); return [...current];
    };
    return { record, reset, step, inspect: () => ({ undo: past.length, redo: future.length }) };
  }
  const api = { create };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QueueHistory = api;
})(typeof window === 'object' ? window : globalThis);

(function (root) {
  'use strict';
  const slotKey = (item) => typeof item === 'string'
    ? item
    : (item && typeof item.queueEntryId === 'string' ? item.queueEntryId + '\0' + (item.trackId || '') + (item.playNext === true ? '\0next' : '') : String(item));
  const copyItem = (item) => item && typeof item === 'object' ? { queueEntryId: item.queueEntryId, trackId: item.trackId, ...(item.playNext === true ? {playNext:true} : {}) } : item;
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
    // An external library edit must not become a separate undo step in the
    // queue, or a later Ctrl+Z could resurrect a removed track.
    const rebase = transform => {
      current=copy(transform(copy(current)));
      const project=entries=>{
        const next=[];
        let boundary=current;
        for(let i=entries.length-1;i>=0;i--){
          const projected=copy(transform(copy(entries[i])));
          if(!same(boundary,projected))next.push(projected);
          boundary=projected;
        }
        return next.reverse();
      };
      past=project(past);future=project(future);
    };
    // The Undo notice for the latest removal is the same operation as the
    // toolbar shortcut. Record a new edit only if the queue changed since.
    function undoRemoval(before,after) {
      return past.length&&same(current,after)&&same(past.at(-1),before)?step('undo'):null;
    }
    return { record, reset, step, rebase, undoRemoval, inspect: () => ({ undo: past.length, redo: future.length }) };
  }
  const api = { create };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QueueHistory = api;
})(typeof window === 'object' ? window : globalThis);

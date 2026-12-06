(function (root) {
  'use strict';
  const search = typeof module === 'object' && module.exports ? require('./library-search') : root.LibrarySearch;
  const searchIndex = new WeakMap();
  function indexedText(track) {
    const fields = [track.title, track.artist, track.album];
    const cached = searchIndex.get(track);
    if (cached && fields.every((value, index) => value === cached.fields[index])) return cached.text;
    const text = search.text(fields);
    searchIndex.set(track, { fields, text });
    return text;
  }
  function indexTracks(tracks) {
    const lookup = new Map();
    for (const track of tracks) lookup.set(track.id, track);
    return lookup;
  }
  function slotTrackId(slot) {
    if (typeof slot === 'string') return slot;
    return slot && typeof slot.trackId === 'string' ? slot.trackId : '';
  }
  function readSlot(item) {
    const trackId = slotTrackId(item);
    if (!trackId) return null;
    const queueEntryId = item && typeof item === 'object' && typeof item.queueEntryId === 'string' ? item.queueEntryId : '';
    return { queueEntryId, trackId };
  }
  // A slot keeps the queueEntryId it already has. A bare track id, or a repeated
  // entry id, gets a new id. trackId is never copied into queueEntryId.
  function normalizeSlots(list, limit = Infinity, mint) {
    const issue = typeof mint === 'function' ? mint : () => 'entry-' + crypto.randomUUID();
    const slots = [], seen = new Set();
    for (const item of Array.isArray(list) ? list : []) {
      const read = readSlot(item);
      if (!read) continue;
      let queueEntryId = read.queueEntryId;
      if (!queueEntryId || seen.has(queueEntryId)) queueEntryId = issue();
      if (!queueEntryId || seen.has(queueEntryId)) continue;
      seen.add(queueEntryId);
      slots.push({ queueEntryId, trackId: read.trackId });
      if (slots.length >= limit) break;
    }
    return slots;
  }
  function count(ids, lookup) {
    const present = new Set();
    for (const id of ids) if (lookup.has(id)) present.add(id);
    return present.size;
  }
  function project(ids, tracks, query = '', limit = 200) {
    const lookup = tracks instanceof Map ? tracks : indexTracks(tracks);
    const terms = search.terms(query);
    const rows = [], seen = new Set();
    let total = 0, matches = 0, seconds = 0, unknown = 0;
    for (const id of ids) {
      const track = lookup.get(id);
      if (!track || seen.has(id)) continue;
      seen.add(id);
      const position = ++total;
      if (terms.length) {
        if (!search.matches(indexedText(track), terms)) continue;
      }
      matches++;
      const duration = Number(track.duration);
      if (Number.isFinite(duration) && duration > 0) seconds += duration;
      else unknown++;
      if (rows.length < limit) rows.push({ track, position, id });
    }
    return { rows, total, matches, seconds, unknown, filtered: terms.length > 0 };
  }
  function durationLabel({ seconds, unknown }) {
    if (!seconds) return unknown ? '时长待读取' : '';
    const minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
    const label = hours ? `${hours} 小时 ${minutes % 60} 分` : minutes ? `${minutes} 分` : `${Math.floor(seconds)} 秒`;
    return `${unknown ? '已知时长 ' : ''}${label}`;
  }
  function slotKey(id) {
    if (typeof id === 'string') return id;
    const entryId = id && typeof id.queueEntryId === 'string' ? id.queueEntryId : '';
    return entryId || id;
  }
  function restoreRemoved(current, snapshot, removed) {
    // Link nodes instead of repeatedly copying and splicing the whole queue.
    // A prefix-count index finds the next surviving snapshot anchor in O(log n),
    // including duplicate snapshot ids, without changing later queue edits.
    // Slot objects are keyed by queueEntryId, so two copies of one song undo separately.
    const end = {}, nodes = new Map(), wanted = new Set(removed);
    end.next = end.previous = end;
    const insertBefore = (id, anchor) => {
      const key = slotKey(id);
      const node = { id, key, next: anchor, previous: anchor.previous };
      anchor.previous.next = node; anchor.previous = node;
      if (!nodes.has(key)) nodes.set(key, node);
      return node;
    };
    for (const id of current) insertBefore(id, end);
    const counts = new Int32Array(snapshot.length + 1), occurrences = new Map();
    let active = 0;
    for (let i = 0; i < snapshot.length; i++) {
      const id = snapshot[i], key = slotKey(id);
      if (!occurrences.has(key)) occurrences.set(key, []);
      occurrences.get(key).push(i);
      if (nodes.has(key)) { counts[i + 1] = 1; active++; }
    }
    for (let i = 1; i < counts.length; i++) {
      const parent = i + (i & -i);
      if (parent < counts.length) counts[parent] += counts[i];
    }
    const prefix = index => {
      let total = 0;
      for (; index > 0; index -= index & -index) total += counts[index];
      return total;
    };
    const rankedIndex = rank => {
      let index = 0;
      for (let step = 2 ** Math.floor(Math.log2(Math.max(1, snapshot.length))); step; step = Math.floor(step / 2)) {
        const next = index + step;
        if (next < counts.length && counts[next] < rank) { index = next; rank -= counts[next]; }
      }
      return index;
    };
    let preceding;
    for (let i = 0; i < snapshot.length; i++) {
      const id = snapshot[i], key = slotKey(id);
      if (nodes.has(key)) { preceding = nodes.get(key); continue; }
      if (!wanted.has(key)) continue;
      const before = prefix(i + 1);
      const anchor = before < active ? snapshot[rankedIndex(before + 1)] : null;
      const following = anchor == null ? null : nodes.get(slotKey(anchor));
      preceding = insertBefore(id, following || preceding?.next || end);
      for (const position of occurrences.get(key)) {
        for (let index = position + 1; index < counts.length; index += index & -index) counts[index]++;
        active++;
      }
    }
    const restored = [];
    for (let node = end.next; node !== end; node = node.next) restored.push(node.id);
    return restored;
  }
  function restoreHistory(current, snapshot, available, limit = 80) {
    const seen = new Set(), restored = [];
    for (const id of [...current, ...snapshot]) {
      if (seen.has(id) || !available.has(id)) continue;
      seen.add(id); restored.push(id);
      if (restored.length >= limit) break;
    }
    return restored;
  }
  const api = { indexTracks, count, project, durationLabel, restoreRemoved, restoreHistory, slotTrackId, readSlot, normalizeSlots };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QueueView = api;
})(typeof window === 'object' ? window : globalThis);

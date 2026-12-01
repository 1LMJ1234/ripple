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
      if (rows.length < limit) rows.push({ track, position });
    }
    return { rows, total, matches, seconds, unknown, filtered: terms.length > 0 };
  }
  function durationLabel({ seconds, unknown }) {
    if (!seconds) return unknown ? '时长待读取' : '';
    const minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
    const label = hours ? `${hours} 小时 ${minutes % 60} 分` : minutes ? `${minutes} 分` : `${Math.floor(seconds)} 秒`;
    return `${unknown ? '已知时长 ' : ''}${label}`;
  }
  function restoreRemoved(current, snapshot, removed) {
    // Link nodes instead of repeatedly copying and splicing the whole queue.
    // A prefix-count index finds the next surviving snapshot anchor in O(log n),
    // including duplicate snapshot ids, without changing later queue edits.
    const end = {}, nodes = new Map(), wanted = new Set(removed);
    end.next = end.previous = end;
    const insertBefore = (id, anchor) => {
      const node = { id, next: anchor, previous: anchor.previous };
      anchor.previous.next = node; anchor.previous = node;
      if (!nodes.has(id)) nodes.set(id, node);
      return node;
    };
    for (const id of current) insertBefore(id, end);
    const counts = new Int32Array(snapshot.length + 1), occurrences = new Map();
    let active = 0;
    for (let i = 0; i < snapshot.length; i++) {
      const id = snapshot[i];
      if (!occurrences.has(id)) occurrences.set(id, []);
      occurrences.get(id).push(i);
      if (nodes.has(id)) { counts[i + 1] = 1; active++; }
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
      const id = snapshot[i];
      if (nodes.has(id)) { preceding = nodes.get(id); continue; }
      if (!wanted.has(id)) continue;
      const before = prefix(i + 1);
      const following = before < active ? nodes.get(snapshot[rankedIndex(before + 1)]) : null;
      preceding = insertBefore(id, following || preceding?.next || end);
      for (const position of occurrences.get(id)) {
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
  const api = { indexTracks, count, project, durationLabel, restoreRemoved, restoreHistory };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QueueView = api;
})(typeof window === 'object' ? window : globalThis);

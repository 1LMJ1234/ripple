(function (root) {
  'use strict';
  const LIMITS = { duplicateGroups: 200, flagged: 500, duplicatePaths: 200 };
  const normText = value => (typeof value === 'string' ? value.trim().toLowerCase() : '');
  const hasCover = value => typeof value === 'string' && value.trim() !== '';
  const idOf = track => (track && typeof track.id === 'string') ? track.id : '';
  const emptyResult = () => ({ total: 0, duplicates: [], missingCover: [], unavailable: [], duplicatePaths: [] });
  function analyze(tracks) {
    if (!Array.isArray(tracks)) return emptyResult();
    const items = tracks.filter(t => t && typeof t === 'object' && !Array.isArray(t));
    const groups = new Map(), paths = new Map();
    const missingCover = [], unavailable = [];
    for (const t of items) {
      const id = idOf(t);
      const title = normText(t.title);
      if (title) {
        const key = title + '|' + normText(t.artist);
        const group = groups.get(key);
        if (group) { group.count += 1; group.ids.push(id); }
        else groups.set(key, { key, count: 1, title: t.title, artist: t.artist, ids: [id] });
      }
      if (!hasCover(t.coverUrl)) missingCover.push(id);
      if (t.sourceUnavailable === true) unavailable.push(id);
      const path = t.path;
      if (typeof path === 'string' && path.trim() !== '') {
        const entry = paths.get(path);
        if (entry) entry.ids.push(id);
        else paths.set(path, { path, ids: [id] });
      }
    }
    const duplicates = [...groups.values()].filter(g => g.count >= 2)
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
      .slice(0, LIMITS.duplicateGroups)
      .map(g => ({ key: g.key, title: g.title, artist: g.artist, ids: g.ids }));
    const duplicatePaths = [...paths.values()].filter(p => p.ids.length >= 2).slice(0, LIMITS.duplicatePaths);
    return {
      total: items.length,
      duplicates,
      missingCover: missingCover.slice(0, LIMITS.flagged),
      unavailable: unavailable.slice(0, LIMITS.flagged),
      duplicatePaths
    };
  }
  const api = { analyze };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LibraryCheckupCore = api;
})(typeof window === 'object' ? window : globalThis);

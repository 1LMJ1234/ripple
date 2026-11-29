(function (root) {
  'use strict';
  // 本地自建歌单：纯逻辑核心。存储上限 50 个歌单 × 每个 1000 首；条目保留标题快照防止原曲移除后空白。
  const LIMITS = { playlists: 50, items: 1000, id: 60, name: 40, trackId: 300, title: 160, artist: 120, album: 120 };

  const cleanText = (value, max) => String(value ?? '').replace(/[\n\r]/g, ' ').trim().slice(0, max);
  const clampIndex = (value, length) => (Number.isInteger(value) && value >= 0 && value < length ? value : -1);

  function cleanItem(item) {
    if (!item || typeof item !== 'object') return null;
    const id = cleanText(item.id, LIMITS.trackId);
    if (!id) return null;
    const duration = Number(item.duration);
    return {
      id,
      title: cleanText(item.title, LIMITS.title) || '未命名歌曲',
      artist: cleanText(item.artist, LIMITS.artist),
      album: cleanText(item.album, LIMITS.album),
      duration: Number.isFinite(duration) && duration >= 0 ? duration : 0,
      addedAt: Number.isFinite(Number(item.addedAt)) ? Number(item.addedAt) : 0,
    };
  }

  function cleanPlaylist(playlist) {
    if (!playlist || typeof playlist !== 'object') return null;
    const id = cleanText(playlist.id, LIMITS.id);
    if (!id) return null;
    const createdAt = Number.isFinite(Number(playlist.createdAt)) ? Number(playlist.createdAt) : 0;
    const seen = new Set();
    const items = [];
    for (const item of Array.isArray(playlist.items) ? playlist.items : []) {
      const clean = cleanItem(item);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      items.push(clean);
      if (items.length >= LIMITS.items) break;
    }
    return { id, name: cleanText(playlist.name, LIMITS.name) || '未命名歌单', createdAt, items };
  }

  function normalize(raw) {
    const source = Array.isArray(raw?.playlists) ? raw.playlists : Array.isArray(raw) ? raw : [];
    const playlists = [];
    const ids = new Set();
    for (const entry of source) {
      const clean = cleanPlaylist(entry);
      if (!clean || ids.has(clean.id)) continue;
      ids.add(clean.id);
      playlists.push(clean);
      if (playlists.length >= LIMITS.playlists) break;
    }
    return { version: 1, playlists };
  }

  function makeId() {
    return `lp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function create(lists, name, now = Date.now()) {
    const base = normalize(lists);
    if (base.playlists.length >= LIMITS.playlists) return { lists: base, playlist: null };
    const playlist = { id: makeId(), name: cleanText(name, LIMITS.name) || '未命名歌单', createdAt: now, items: [] };
    base.playlists.push(playlist);
    return { lists: base, playlist };
  }

  function find(lists, id) {
    return normalize(lists).playlists.find((playlist) => playlist.id === id) || null;
  }

  function addItem(lists, id, track, now = Date.now()) {
    const base = normalize(lists);
    const playlist = base.playlists.find((entry) => entry.id === id);
    if (!playlist) return { lists: base, added: false, reason: 'missing' };
    const item = cleanItem(track);
    if (!item) return { lists: base, added: false, reason: 'invalid' };
    if (playlist.items.some((entry) => entry.id === item.id)) return { lists: base, added: false, reason: 'duplicate' };
    playlist.items.push({ ...item, addedAt: now });
    return { lists: base, added: true, playlist };
  }

  function removeItem(lists, id, index) {
    const base = normalize(lists);
    const playlist = base.playlists.find((entry) => entry.id === id);
    if (!playlist) return base;
    const at = clampIndex(index, playlist.items.length);
    if (at >= 0) playlist.items.splice(at, 1);
    return base;
  }

  function moveItem(lists, id, from, to) {
    const base = normalize(lists);
    const playlist = base.playlists.find((entry) => entry.id === id);
    if (!playlist) return base;
    const length = playlist.items.length;
    const a = clampIndex(from, length), b = clampIndex(to, length);
    if (a < 0 || b < 0 || a === b) return base;
    const [item] = playlist.items.splice(a, 1);
    playlist.items.splice(b, 0, item);
    return base;
  }

  function rename(lists, id, name) {
    const base = normalize(lists);
    const playlist = base.playlists.find((entry) => entry.id === id);
    if (playlist) playlist.name = cleanText(name, LIMITS.name) || playlist.name;
    return base;
  }

  function remove(lists, id) {
    const base = normalize(lists);
    base.playlists = base.playlists.filter((playlist) => playlist.id !== id);
    return base;
  }

  // 把存储条目映射到当前曲库：live = 可播放，missing = 原曲已不在曲库（仅显示快照）。
  function resolve(lists, id, tracks) {
    const playlist = find(lists, id);
    if (!playlist) return null;
    const byId = new Map((Array.isArray(tracks) ? tracks : []).filter((track) => track && typeof track.id === 'string').map((track) => [track.id, track]));
    const live = [], missing = [];
    for (const item of playlist.items) {
      const track = byId.get(item.id);
      if (track) live.push({ item, track });
      else missing.push(item);
    }
    return { playlist, live, missing };
  }

  const api = { LIMITS, normalize, create, find, addItem, removeItem, moveItem, rename, remove, resolve, cleanItem };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LocalPlaylistsCore = api;
})(typeof window === 'object' ? window : globalThis);

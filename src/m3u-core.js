(function (root) {
  'use strict';
  // M3U / M3U8 解析与曲库匹配：本地文件 URI 与路径精确匹配（Windows 大小写不敏感回退）。
  const MAX_ITEMS = 500;

  function cleanLine(value) { return String(value ?? '').replace(/^﻿/, '').trim(); }

  function parse(text) {
    const lines = String(text ?? '').split(/\r\n|\r|\n/);
    const items = [];
    let pending = null;
    for (const rawLine of lines) {
      const line = cleanLine(rawLine);
      if (!line) continue;
      if (/^#EXTM3U/i.test(line)) continue;
      const extInf = line.match(/^#EXTINF:\s*(-?\d+(?:\.\d+)?)\s*,\s*(.*)$/i);
      if (extInf) {
        const duration = Number(extInf[1]);
        const label = extInf[2] || '';
        const dash = label.indexOf(' - ');
        pending = {
          duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
          artist: dash > 0 ? label.slice(0, dash).trim() : '',
          title: dash > 0 ? label.slice(dash + 3).trim() : label.trim(),
        };
        continue;
      }
      if (line.startsWith('#')) continue;
      const uri = line;
      items.push({
        uri,
        title: pending?.title || decodeURIComponent(uri.replace(/^file:\/\//i, '').split(/[\\/]/).pop() || '未知曲目') || '未知曲目',
        artist: pending?.artist || '',
        duration: pending?.duration || 0,
      });
      pending = null;
      if (items.length >= MAX_ITEMS) break;
    }
    return { items };
  }

  function uriToPath(uri) {
    const value = String(uri ?? '');
    if (/^[A-Za-z]:[\\/]/.test(value)) return value.replace(/\//g, '\\');
    if (!/^file:\/\//i.test(value)) return null;
    try {
      const url = new URL(value);
      let path = decodeURIComponent(url.pathname);
      if (/^\/[A-Za-z]:/.test(path)) path = path.slice(1);
      return path.replace(/\//g, '\\');
    } catch { return null; }
  }

  function normalizePath(value) { return String(value ?? '').replace(/\//g, '\\').toLowerCase(); }

  // 匹配到曲库：file URI 与路径双写法匹配，命中返回曲目；http(s) 与未命中分别计数。
  function matchToLibrary(items, tracks) {
    const source = Array.isArray(items) ? items : [];
    const library = Array.isArray(tracks) ? tracks.filter((track) => track && typeof track.path === 'string' && track.path) : [];
    const byExact = new Map(library.map((track) => [normalizePath(track.path), track]));
    const matched = [], unmatched = [];
    let remote = 0;
    for (const item of source) {
      const path = uriToPath(item.uri);
      if (path === null) {
        if (/^https?:\/\//i.test(item.uri)) { remote += 1; unmatched.push(item); }
        else unmatched.push(item);
        continue;
      }
      const track = byExact.get(normalizePath(path));
      if (track) matched.push(track);
      else unmatched.push(item);
    }
    return { matched, unmatched, remote };
  }

  const api = { MAX_ITEMS, parse, uriToPath, matchToLibrary };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.M3uCore = api;
})(typeof window === 'object' ? window : globalThis);

(function (root) {
  'use strict';
  const MAX_EVENTS = 2000, MAX_ID = 300, MAX_TITLE = 160, MAX_ARTIST = 120, UNNAMED = '未命名歌曲';
  const sanitize = event => {
    if (!event || typeof event !== 'object') return null;
    if (typeof event.id !== 'string' || !event.id || event.id.length > MAX_ID) return null;
    if (typeof event.t !== 'number' || !Number.isFinite(event.t) || event.t < 0) return null;
    return {
      id: event.id,
      title: typeof event.title === 'string' ? event.title.slice(0, MAX_TITLE) : '',
      artist: typeof event.artist === 'string' ? event.artist.slice(0, MAX_ARTIST) : '',
      t: event.t
    };
  };
  const dayKey = t => {
    const d = new Date(t), pad = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  };
  function normalize(raw) {
    const events = (Array.isArray(raw?.events) ? raw.events : []).map(sanitize).filter(Boolean);
    return { version: 1, events: events.slice(-MAX_EVENTS) };
  }
  function append(events, entry) {
    if (!Array.isArray(events)) return events;
    const clean = sanitize(entry);
    if (!clean) return events;
    return [...events, clean].slice(-MAX_EVENTS);
  }
  function aggregate(events, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const now = typeof opts.now === 'number' && Number.isFinite(opts.now) ? opts.now : Date.now();
    let days = typeof opts.days === 'number' && Number.isFinite(opts.days) ? Math.floor(opts.days) : 14;
    days = Math.min(90, Math.max(1, days));
    const list = (Array.isArray(events) ? events : []).map(sanitize).filter(Boolean);
    const tracks = new Map(), artists = new Map(), buckets = new Map();
    let from = null, to = null;
    for (const e of list) {
      const track = tracks.get(e.id) || { id: e.id, title: e.title, artist: e.artist, count: 0 };
      if (!track.title && e.title) track.title = e.title;
      track.count++;
      tracks.set(e.id, track);
      if (e.artist) artists.set(e.artist, (artists.get(e.artist) || 0) + 1);
      const key = dayKey(e.t);
      buckets.set(key, (buckets.get(key) || 0) + 1);
      if (from === null || e.t < from) from = e.t;
      if (to === null || e.t > to) to = e.t;
    }
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    const dayList = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(midnight);
      d.setDate(d.getDate() - i);
      const key = dayKey(d.getTime());
      dayList.push({ day: key, count: buckets.get(key) || 0 });
    }
    const topTracks = [...tracks.values()]
      .sort((a, b) => b.count - a.count || (a.title || UNNAMED).localeCompare(b.title || UNNAMED) || a.id.localeCompare(b.id))
      .slice(0, 10)
      .map(t => ({ id: t.id, title: t.title || UNNAMED, artist: t.artist, count: t.count }));
    const topArtists = [...artists.entries()]
      .map(([artist, count]) => ({ artist, count }))
      .sort((a, b) => b.count - a.count || a.artist.localeCompare(b.artist))
      .slice(0, 10);
    return {
      total: list.length,
      uniqueTracks: tracks.size,
      uniqueArtists: artists.size,
      days: dayList,
      topTracks,
      topArtists,
      span: { from, to }
    };
  }
  const api = { normalize, append, aggregate, dayKey };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ListeningStatsCore = api;
})(typeof window === 'object' ? window : globalThis);

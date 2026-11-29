(function (root) {
  'use strict';

  function positionAt(snapshot, now = Date.now()) {
    if (!snapshot) return 0;
    const start = Number.isFinite(snapshot.position) ? Math.max(0, snapshot.position) : 0;
    const rate = Number.isFinite(snapshot.rate) && snapshot.rate > 0 ? snapshot.rate : 1;
    const running = snapshot.clockRunning ?? snapshot.playing;
    const elapsed = running && Number.isFinite(snapshot.updatedAt)
      ? Math.max(0, now - snapshot.updatedAt) / 1000 : 0;
    const position = start + elapsed * rate;
    return Number.isFinite(snapshot.duration) && snapshot.duration > 0
      ? Math.min(position, snapshot.duration) : position;
  }

  // One published media snapshot. Lyric surfaces project it; they do not read the element clock.
  let published = null;
  function publish(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') {
      published = null;
      return null;
    }
    published = {
      position: Number.isFinite(snapshot.position) ? Math.max(0, snapshot.position) : 0,
      rate: Number.isFinite(snapshot.rate) && snapshot.rate > 0 ? snapshot.rate : 1,
      playing: snapshot.playing === true,
      clockRunning: snapshot.clockRunning,
      duration: Number.isFinite(snapshot.duration) && snapshot.duration > 0 ? snapshot.duration : 0,
      updatedAt: Number.isFinite(snapshot.updatedAt) ? snapshot.updatedAt : Date.now()
    };
    return published;
  }
  function project(now = Date.now()) { return positionAt(published, now); }
  function current() { return published; }

  const api = { positionAt, publish, project, current };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PlaybackClock = api;
})(typeof window === 'object' ? window : globalThis);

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

  if (typeof module === 'object' && module.exports) module.exports = { positionAt };
  else root.PlaybackClock = { positionAt };
})(typeof window === 'object' ? window : globalThis);

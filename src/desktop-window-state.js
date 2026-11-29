'use strict';
// Electron work areas and BrowserWindow bounds share device-independent
// coordinates. Re-clamp against the current monitors when DPI/layout changes.
function clampOverlayBounds(saved, displays, primary) {
  const areaOf = (display) => display?.workArea || display;
  const defaultArea = areaOf(primary);
  const candidate = saved && ['x', 'y', 'width', 'height'].every((key) => Number.isFinite(saved[key])) ? saved : {
    width: Math.min(980, Math.max(520, defaultArea.width - 240)), height: 178,
    x: defaultArea.x + 100, y: defaultArea.y + defaultArea.height - 250
  };
  const containing = displays.map(areaOf).find((area) => candidate.x + candidate.width > area.x + Math.min(64, area.width / 3)
    && candidate.x < area.x + area.width - Math.min(64, area.width / 3)
    && candidate.y + candidate.height > area.y + Math.min(32, area.height / 3)
    && candidate.y < area.y + area.height - Math.min(32, area.height / 3));
  const area = containing || defaultArea;
  const width = Math.floor(Math.min(area.width, Math.max(520, candidate.width)));
  const height = Math.floor(Math.min(area.height, Math.max(118, Math.min(520, candidate.height))));
  return { width, height, x: Math.round(Math.max(area.x, Math.min(candidate.x, area.x + area.width - width))), y: Math.round(Math.max(area.y, Math.min(candidate.y, area.y + area.height - height))) };
}
module.exports = { clampOverlayBounds };

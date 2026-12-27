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
  // A window straddling two monitors belongs to the one showing most of it.
  // Screen enumeration order can change when a display is reconnected.
  let area = defaultArea, largest = 0;
  if (candidate === saved) for (const current of displays.map(areaOf)) {
    const w = Math.min(candidate.x + candidate.width, current.x + current.width) - Math.max(candidate.x, current.x);
    const h = Math.min(candidate.y + candidate.height, current.y + current.height) - Math.max(candidate.y, current.y);
    if (w <= Math.min(64, current.width / 3) || h <= Math.min(32, current.height / 3)) continue;
    if (w * h > largest || (w * h === largest && current.x === defaultArea.x && current.y === defaultArea.y)) {
      area = current;
      largest = w * h;
    }
  }
  const width = Math.floor(Math.min(area.width, Math.max(520, candidate.width)));
  const height = Math.floor(Math.min(area.height, Math.max(118, Math.min(520, candidate.height))));
  return { width, height, x: Math.round(Math.max(area.x, Math.min(candidate.x, area.x + area.width - width))), y: Math.round(Math.max(area.y, Math.min(candidate.y, area.y + area.height - height))) };
}
module.exports = { clampOverlayBounds };

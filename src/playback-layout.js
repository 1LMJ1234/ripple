/* Layout paths for the standard player's sleeve and captions. All inputs are
   already measured in CSS pixels. Never read the DOM or run a clock here. */
(function (root) {
  'use strict';
  const valueAt = (a, b, t) => a + (b - a) * t;
  const interpolate = (a, b, t) => ({
    x: valueAt(a.x, b.x, t), y: valueAt(a.y, b.y, t),
    width: valueAt(a.width, b.width, t), height: valueAt(a.height, b.height, t)
  });
  const right = rect => rect.x + rect.width;
  const bottom = rect => rect.y + rect.height;
  function bounds(rects) {
    const x = Math.min(...rects.map(r => r.x));
    const y = Math.min(...rects.map(r => r.y));
    return { x, y, width: Math.max(...rects.map(right)) - x, height: Math.max(...rects.map(bottom)) - y };
  }
  // CSS has already changed to the new layout at the point of interruption.
  // Sample the previous animation in its own coordinates, including bends.
  function position(points, progress) {
    const at = Math.min(1, Math.max(0, progress)) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(at));
    return interpolate(points[i], points[i + 1], at - i);
  }
  // A wrapped verse can change aspect ratio. Move it at the new line breaks,
  // fitting it inside the previous space without stretching any glyphs.
  function fit(old, rect) {
    const scale = Math.min(old.width / rect.width, old.height / rect.height, 1.67);
    const width = rect.width * scale, height = rect.height * scale;
    return { x: old.x + (old.width - width) / 2, y: old.y + (old.height - height) / 2, width, height };
  }
  function pose(r, rect) {
    const x = r.x - rect.x + (r.width - rect.width) / 2;
    const y = r.y - rect.y + (r.height - rect.height) / 2;
    return { translate: x + 'px ' + y + 'px', scale: r.width / rect.width };
  }
  // Route the whole verse past the bottom-right corner of the *moving*
  // caption. One bend and one scale for both lines keep their spacing intact.
  function turn(routes, obstacles, roomRight, roomBottom) {
    const midway = r => interpolate(r.points[0], r.points[1], .5);
    const block = bounds(routes.map(midway));
    const x = Math.max(block.x, right(obstacles) + 12);
    const y = Math.max(block.y, bottom(obstacles) + 10);
    const scale = Math.max(.1, Math.min(1, (roomRight - x) / block.width, (roomBottom - y) / block.height));
    for (const route of routes) {
      const [start, end] = route.points;
      const mid = midway(route);
      const via = { x: x + (mid.x - block.x) * scale, y: y + (mid.y - block.y) * scale,
        width: mid.width * scale, height: mid.height * scale };
      // Round off the change of direction around the corner. Fixed sample
      // offsets also let a second command resume the exact presented bounds.
      const points = Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        const bend = 1 - Math.pow(Math.abs(2 * t - 1), 1.23);
        const r = interpolate(start, end, t);
        return {
          x: r.x + (via.x - mid.x) * bend, y: r.y + (via.y - mid.y) * bend,
          width: r.width + (via.width - mid.width) * bend,
          height: r.height + (via.height - mid.height) * bend
        };
      });
      route.points = points;
      route.frames = points.map(r => pose(r, end));
    }
  }
  function plan(before, after, parts, calm, geometry) {
    const { jacket, source, credits, lines } = parts;
    const crossing = !calm && before.compact !== after.compact;
    const moves = new Map(), verse = [], obstacles = [];
    for (const [node, rect] of after.boxes) {
      const old = before.boxes.get(node);
      if (!old) continue;
      let route;
      const text = lines.includes(node) || credits.includes(node);
      // Rewrapping can also happen without switching columns (large type
      // or a pinned editor). Never draw the new line outside its old slot.
      const rewrap = Math.abs(old.width * rect.height / (old.height * rect.width) - 1) > .04;
      if (!calm && text && (crossing || rewrap)) {
        const start = fit(old, rect);
        route = { points: [start, rect], frames: [pose(start, rect), pose(rect, rect)] };
        if (crossing && lines.includes(node)) verse.push(route);
      } else {
        const path = geometry(old, rect, calm, node === jacket);
        if (path) route = { points: [path.source, rect], frames: path.frames };
      }
      if (route) moves.set(node, route);
      if (node === jacket || credits.includes(node)) obstacles.push([route?.points[0] || rect, rect]);
    }
    if (verse.length && obstacles.length) {
      turn(verse, bounds(obstacles.map(([a,b]) => interpolate(a,b,.5))),
        (before.right + after.right) / 2 - 12, (before.floor + after.floor) / 2);
    }
    // The source line is absent in the stacked layout. Reveal it once the
    // trailing edge of the sleeve and credits passes its leading edge.
    const label = after.boxes.get(source);
    if (label && !before.boxes.has(source)) {
      let free = .5;
      for (const [a, b] of obstacles) {
        const dx = right(a) - right(b);
        if (dx > 0) free = Math.max(free, (right(a) + 10 - label.x) / dx);
      }
      const frames = [{ opacity: 0 }, { offset: Math.min(.98, free), opacity: 0 }, { opacity: 1 }];
      moves.set(source, { points: [label, label], frames });
    }
    return moves;
  }
  const api = { plan, position };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PlaybackLayout = api;
})(globalThis);

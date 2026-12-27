// Queue indices always refer to slots. Only the free wall may repeat a tile.
(function(root) {
  'use strict';
  const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
  // Fractional cell widths can put an exact edge a few ulps past an integer.
  const cellStart = n => Math.floor(n + 1e-9);
  const cellEnd = n => Math.ceil(n - 1e-9);
  const wrap = (n, period) => n - period * Math.floor(n / period);

  // The camera is copied with object spread for search and organize snapshots.
  // Carry only the old geometry with it, never any track data or DOM references.
  const cameraLayout = Symbol('queueWallLayout');

  function create(count, width, height, ordered) {
    width = Math.max(1, width);
    height = Math.max(1, height);
    // Grow the card size gradually. Crossing 900px or 420px used to remove
    // a column and unexpectedly turn a short queue into a repeating wall.
    const density = clamp((width - 840) / 300, 0, 1);
    const nominal = 174 + 34 * density;
    const budget = 72;
    const unit = Math.max(nominal, Math.sqrt(width * height / budget));
    const shallow = height < 220;
    const minStep = height < 90 ? 176 : 145;
    const across = size => clamp(Math.round(width / size), 1, Math.floor(width / minStep));
    // Capacity must not drop as the window grows, even when the free wall
    // uses larger cells to limit the number of mounted posters.
    const capacity = across(nominal) * Math.max(2, Math.floor(height / 220));
    const finite = ordered || count <= clamp(capacity, 6, budget);
    const gridCols = Math.floor(width / Math.max(minStep, 145 + 19 * density));
    const cols = Math.max(1, Math.min(count, ordered ? gridCols : across(unit)));
    const rows = Math.ceil(count / cols);
    const preferred = ordered ? 170 + 24 * density : clamp(height * .51, 160, 250);
    let step = finite ? Math.min(width / cols, Math.max(minStep, preferred)) : Math.max(unit * .92, width / cols);
    const footer = !finite || shallow ? 0 : ordered ? 47 : 68;
    // Only a final row containing an odd column needs bottom space for stagger.
    const staggeredTail = finite && !ordered && cols > 1 && count % cols !== 1;
    if (footer && rows) {
      step = Math.min(step, height - footer);
      const fit = Math.floor((height - rows * footer) / (rows + (staggeredTail ? .1 : 0)));
      if (fit >= Math.max(ordered ? 125 : 148, step * .79)) step = Math.min(step, fit);
    }
    // In a short viewport the label overlays a cropped cover. Keep a whole
    // clickable row visible and publish the actual crop to the focus sampler.
    const pitch = shallow ? Math.max(36, Math.min(step, height)) : step + footer;
    const gap = Math.min(step - 1, shallow ? clamp(height - 36, 4, 12) : !finite ? 14 : ordered ? 18 : 28);
    const stagger = finite ? Math.floor(step * .1) : Math.round(pitch * .31);
    const drift = ordered || cols < 2 ? 0 : Math.min(stagger, Math.max(0, height - pitch));
    const span = {width:rows ? step * cols : 0, height:pitch * rows + (staggeredTail ? drift : 0)};
    const layout = finite ? null : Object.freeze({width, height, count, cols, rows, step, pitch, drift});

    function tile(column, row) {
      if (!rows || finite && (column < 0 || column >= cols || row < 0 || row >= rows)) return null;
      const x = wrap(column, cols), y = wrap(row, rows), index = y * cols + x;
      if (finite && index >= count) return null;
      // The period counts cells, not the stagger at the bottom of odd columns.
      return {index, column, row, block:y, x:column * step, y:row * pitch + (x % 2) * drift,
        width:step, height:pitch, gap, footer, tile:Math.floor(column / cols) + ':' + Math.floor(row / rows)};
    }
    function nearby(camera, padding=0) {
      const result = [];
      if (!rows) return result;
      const x0 = Math.max(finite ? 0 : -Infinity, cellStart((-camera.x - padding) / step));
      const x1 = Math.min(finite ? cols : Infinity, cellEnd((width - camera.x + padding) / step));
      for (let col = x0; col < x1; col++) {
        const offset = camera.y + (wrap(col, cols) % 2) * drift;
        const y0 = Math.max(finite ? 0 : -Infinity, cellStart((-offset - padding) / pitch));
        const y1 = Math.min(finite ? rows : Infinity, cellEnd((height - offset + padding) / pitch));
        for (let row = y0; row < y1; row++) {
          const r = tile(col, row);
          if (r) result.push(r);
        }
      }
      return result;
    }
    function nearest(index, camera, allowFill) {
      if (index < 0 || index >= count) return null;
      if (finite) return tile(index % cols, Math.floor(index / cols));
      let chosen, distance = Infinity;
      for (let i = index; i < cols * rows; i += count) {
        const r = tile(i % cols, Math.floor(i / cols));
        const dx = r.x + step / 2 + camera.x - width / 2;
        const dy = r.y + pitch / 2 + camera.y - height / 2;
        const tx = Math.round(-dx / span.width), ty = Math.round(-dy / span.height);
        const d = Math.hypot(dx + tx * span.width, dy + ty * span.height);
        if (d < distance) {
          chosen = tile(r.column + tx * cols, r.row + ty * rows);
          distance = d;
        }
        if (!allowFill) break;
      }
      return chosen;
    }
    function constrain(point, center=false) {
      if (!point) return;
      const prior = point[cameraLayout];
      if (!finite) {
        if (prior === layout) return;
        // Keep the same queue slot, repeat and fractional position under the
        // viewport centre. A missing end-of-row filler maps to its real slot.
        if (prior?.count === count && (prior.width !== width || prior.height !== height)) {
          const u = (prior.width / 2 - point.x) / prior.step;
          const col = cellStart(u), x = wrap(col, prior.cols);
          const v = (prior.height / 2 - point.y - x % 2 * prior.drift) / prior.pitch;
          const row = cellStart(v);
          const index = wrap(row, prior.rows) * prior.cols + x;
          const slot = index < cols * rows ? index : index % count;
          const r = tile(Math.floor(col / prior.cols) * cols + slot % cols,
            Math.floor(row / prior.rows) * rows + Math.floor(slot / cols));
          point.x = width / 2 - r.x - (u - col) * step;
          point.y = height / 2 - r.y - (v - row) * pitch;
        }
        point[cameraLayout] = layout;
        return;
      }
      if (prior) delete point[cameraLayout];
      // Short free rows can be nudged without losing the records offscreen.
      const align = (n, space) => {
        if (space < 0) return clamp(n,space,0);
        const travel = ordered || center ? 0 : Math.min(135, space * .39);
        return clamp(n,space/2-travel,space/2+travel);
      };
      point.x = align(point.x,width-span.width);
      point.y = align(point.y,height-span.height);
    }
    return {...span, finite, ordered, cols, rows, buckets:cols * rows, tile, nearby, nearest, constrain};
  }

  // The primary player has already assigned permanent slot ids. Reading a
  // wall never mints any more and never adds the current song to the queue.
  function project(slots, tracks, current, headId) {
    const all = [];
    if (current) all.push({track:current, trackId:current.id, queueEntryId:headId, position:0});
    let waiting=0;
    for (const slot of slots) {
      if (!slot?.queueEntryId || slot.queueEntryId === headId) continue;
      const track = tracks.get(slot.trackId);
      if (!track) continue;
      all.push({track, trackId:slot.trackId, queueEntryId:slot.queueEntryId, position:all.length});
      waiting++;
    }
    return {waiting, all:waiting ? all : []};
  }
  const api = Object.freeze({create,project});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QueueWall = api;
})(globalThis);

// Queue indices always refer to slots. Only the free wall may repeat a tile.
(function(root) {
  'use strict';
  const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
  const wrap = (n, period) => n - period * Math.floor(n / period);

  function create(count, width, height, ordered) {
    width = Math.max(1, width);
    height = Math.max(1, height);
    const compact = width < 900 || height < 420;
    const unit = Math.max(compact ? 174 : 208, Math.sqrt(width * height / 72));
    const across = Math.max(1, Math.round(width / unit));
    // In a short queue each real slot gets its own caption and room to breathe.
    const rowLimit = Math.max(2, Math.floor(height / (unit + 30)));
    const finite = ordered || count <= Math.max(6, across * rowLimit);
    const cols = Math.max(1, Math.min(count, ordered ? Math.floor(width / (compact ? 145 : 164)) : across));
    const rows = Math.ceil(count / cols);
    let step = finite ? Math.min(width / cols, ordered ? (compact ? 170 : 194) :
      clamp(height * .51, 160, 250)) : Math.max(unit * .92, width / cols);
    const gap = !finite ? 14 : ordered ? 18 : 28;
    const footer = !finite ? 0 : ordered ? 47 : 68;
    // Fit complete final rows including labels if that only costs a little art.
    if (ordered && rows > 1 && height / rows - footer >= Math.max(125, step * .79)) {
      step = Math.min(step, height / rows - footer);
    }
    const pitch = step + footer;
    const drift = !finite ? Math.round(step * .31) : ordered || cols < 2 ? 0 : Math.round(step * .1);
    const span = {width:step * cols, height:pitch * rows + (finite ? drift : 0)};

    function tile(column, row) {
      if (!rows || finite && (column < 0 || column >= cols || row < 0 || row >= rows)) return null;
      const x = wrap(column, cols), y = wrap(row, rows), index = y * cols + x;
      if (finite && index >= count) return null;
      // The period counts cells, not the stagger at the bottom of odd columns.
      return {index, column, row, block:y, x:column * step, y:row * pitch + (x % 2) * drift,
        width:step, height:pitch, gap, footer, tile:Math.floor(column / cols) + ':' + Math.floor(row / rows)};
    }
    function nearby(camera, padding) {
      const result = [];
      const x0 = Math.floor((-camera.x - padding) / step);
      const x1 = Math.floor((width - camera.x + padding) / step);
      const y0 = Math.floor((-camera.y - padding - drift) / pitch);
      const y1 = Math.floor((height - camera.y + padding) / pitch);
      for (let col = x0; col <= x1; col++) {
        for (let row = y0; row <= y1; row++) {
          const r = tile(col, row);
          if (r && r.y + pitch + camera.y > -padding && r.y + camera.y < height + padding) result.push(r);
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
      if (!point || !finite) return;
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

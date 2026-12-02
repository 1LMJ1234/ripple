'use strict';
const assert = require('node:assert/strict');
const { readOffsets, clampOffset, validSegment, canSeek } = require('../../../listening-tools');
assert.equal(clampOffset(235), 200);
assert.equal(clampOffset(-100000), -10000);
assert.equal(clampOffset(Infinity), 10000);
assert.equal(readOffsets({ malformed: true }).size, 0);
const records = Array.from({ length: 6000 }, (_, n) => ({ id: `song:${n}`, ms: n }));
const restored = readOffsets(records);
assert.equal(restored.size, 5000);
assert.equal(restored.has('song:0'), false);
assert.equal(readOffsets([{ id: '__proto__', ms: 100 }, { id: 'b', ms: NaN }]).get('__proto__'), 100);
for (const [a, b, d] of [[null, 2, 10], [2, 1, 10], [-1, 2, 10], [0, 10.1, 10], [1, 1.49, 10], [0, 1, Infinity]]) assert.equal(validSegment(a, b, d), false);
assert.equal(validSegment(0, .5, 10), true);
assert.equal(validSegment(9.5, 10, 10), true);
const media = { seekable: { length: 2, start: n => [2, 7][n], end: n => [5, 10][n] } };
assert.equal(canSeek(media, 3), true); assert.equal(canSeek(media, 6), false);
assert.equal(canSeek({ seekable: { length: 0 } }, 0), false);
const QueueFocus = require('../../../queue-focus');
for(const [width,height] of [[760,490],[1440,848],[3840,2160],[1600,2400]]){
  const raster=QueueFocus.rasterSize(width,height);
  assert(raster.scale>0&&raster.scale<=.5);
  assert(raster.plateWidth<=768&&raster.plateHeight<=512,'blur texture stays bounded at large and tall sizes');
  assert(raster.plateWidth>raster.width&&raster.plateHeight>raster.height,'camera overscan surrounds the viewport');
}
assert.deepEqual(QueueFocus.coverCrop(400,800,200,200),[0,200,400,400]);
assert.deepEqual(QueueFocus.coverCrop(800,400,200,200),[200,0,400,400]);
console.log('[PASS] calibration rejects malformed records, bounds storage, and keeps per-track IDs; segments validate length, endpoints and seekable gaps');

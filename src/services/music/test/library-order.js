'use strict';
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const core = require('../../../library-order');
const rows = [
  { index: 7, track: { id: 'ten', title: '曲目 10', artist: 'Artist 10', album: '专辑 10', duration: 300, addedAt: 300 } },
  { index: 2, track: { id: 'two', title: '曲目 2', artist: 'Artist 2', album: '专辑 2', duration: 120, addedAt: 100 } },
  { index: 9, track: { id: 'tie', title: '曲目 2', artist: 'Artist 2', album: '专辑 2', duration: 120, addedAt: 100 } },
  { index: 4, track: { id: 'unknown', title: '', artist: '未知歌手', album: '未知专辑', duration: Infinity, addedAt: -1 } }
];
const ids = list => list.map(row => row.track.id);
const before = JSON.stringify(rows);
assert.deepEqual(core.normalize(null), { key: 'default', direction: 'asc' });
assert.deepEqual(core.normalize({ key: 'invalid', direction: 'desc' }), { key: 'default', direction: 'asc' });
assert.deepEqual(core.normalize({ key: 'title', direction: 'wrong' }), { key: 'title', direction: 'asc' });
assert.notEqual(core.sort(rows, null), rows);
assert.deepEqual(ids(core.sort(rows, { key: 'default', direction: 'desc' })), ['ten', 'two', 'tie', 'unknown']);
for (const key of ['title', 'artist', 'album', 'duration', 'added']) {
  assert.deepEqual(ids(core.sort(rows, { key, direction: 'asc' })), ['two', 'tie', 'ten', 'unknown']);
  assert.deepEqual(ids(core.sort(rows, { key, direction: 'desc' })), ['ten', 'two', 'tie', 'unknown']);
}
assert.equal(JSON.stringify(rows), before, 'no mutation of track metadata, indexes or input array');
assert.equal(core.sort(rows, { key: 'title', direction: 'asc' })[0], rows[1], 'keeps the original row identity');
assert.deepEqual(core.totalDuration(rows), { seconds: 540, unknown: 1 });
assert.equal(core.durationLabel(rows), '已知时长 9 分');
assert.equal(core.durationLabel([{ track: { duration: 3661 } }]), '1 小时 1 分');
assert.equal(core.durationLabel([{ track: { duration: NaN } }]), '时长待读取');
assert.equal(core.durationLabel([]), '');
const normalizedText = [{ track: { title: ' Track １０ ' } }, { track: { title: 'track 2' } }];
assert.equal(core.sort(normalizedText, { key: 'title' })[0], normalizedText[1]);
const many = Array.from({ length: 5000 }, (_, index) => ({ index, track: { id: String(index), title: `曲目 ${5000 - index}`, duration: index + 1 } }));
const started = performance.now(), sorted = core.sort(many, { key: 'title' });
assert.equal(sorted.length, 5000); assert.equal(sorted[0].index, 4999); assert.equal(sorted[4999].index, 0);
assert.equal(new Set(sorted.map(row => row.track.id)).size, 5000);
assert.equal(many[0].index, 0);
console.log(`[PASS] library ordering: natural text order, stable ties, missing metadata last, immutable indexes, duration totals and 5000 songs (${(performance.now() - started).toFixed(2)} ms)`);

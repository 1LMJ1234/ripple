'use strict';
const assert = require('node:assert/strict'), C = require('../../../listening-stats-core');
const ts = (y, mo, d, h = 12) => new Date(y, mo, d, h, 0, 0, 0).getTime();

// normalize: null / 坏结构 / 非法字段过滤
assert.deepEqual(C.normalize(null), { version: 1, events: [] });
assert.deepEqual(C.normalize({}), { version: 1, events: [] });
assert.deepEqual(C.normalize({ events: 'x' }), { version: 1, events: [] });
const ok = { id: 'a', title: 'T', artist: 'A', t: 5 };
const mixed = [ok, null, 42, {}, { id: '' }, { id: 3 }, { id: 'x'.repeat(301) },
  { id: 'b', t: -1 }, { id: 'b', t: Infinity }, { id: 'b' }, { id: 'b', t: '5' },
  { id: 'c', title: 9, artist: 8, t: 7 },
  { id: 'd', title: 'x'.repeat(200), artist: 'y'.repeat(200), t: 9 }];
const n = C.normalize({ events: mixed });
assert.equal(n.version, 1);
assert.equal(n.events.length, 3);
assert.deepEqual(n.events[0], { id: 'a', title: 'T', artist: 'A', t: 5 });
assert.deepEqual(n.events[1], { id: 'c', title: '', artist: '', t: 7 });
assert.equal(n.events[2].title.length, 160);
assert.equal(n.events[2].artist.length, 120);

// normalize: 2000 上限保留最新（裁最旧）
const many = Array.from({ length: 2010 }, (_, i) => ({ id: 't' + i, t: i }));
const capped = C.normalize({ events: many });
assert.equal(capped.events.length, 2000);
assert.equal(capped.events[0].id, 't10');
assert.equal(capped.events[1999].id, 't2009');

// append: 不修改原数组、无效原样返回、裁剪上限
const base = [{ id: 'a', title: 'T', artist: 'A', t: 1 }];
const snapshot = JSON.stringify(base);
const next = C.append(base, { id: 'b', t: 2 });
assert.equal(base.length, 1);
assert.equal(JSON.stringify(base), snapshot);
assert.deepEqual(next, [{ id: 'a', title: 'T', artist: 'A', t: 1 }, { id: 'b', title: '', artist: '', t: 2 }]);
assert.equal(C.append(base, { id: '' }), base);
assert.equal(C.append(base, null), base);
assert.equal(C.append(base, { id: 'b', t: -5 }), base);
const full = Array.from({ length: 2000 }, (_, i) => ({ id: 'f' + i, t: i }));
const pushed = C.append(full, { id: 'new', t: 99999 });
assert.equal(pushed.length, 2000);
assert.equal(pushed[0].id, 'f1');
assert.equal(pushed[1999].id, 'new');
assert.equal(full.length, 2000);
assert.equal(full[0].id, 'f0');

// aggregate: 空输入零值结构
const empty = C.aggregate([], {});
assert.equal(empty.total, 0);
assert.equal(empty.uniqueTracks, 0);
assert.equal(empty.uniqueArtists, 0);
assert.equal(empty.days.length, 14);
assert.ok(empty.days.every(d => d.count === 0));
assert.deepEqual(empty.topTracks, []);
assert.deepEqual(empty.topArtists, []);
assert.deepEqual(empty.span, { from: null, to: null });
const emptyDays = C.aggregate(null, { now: ts(2026, 9, 24), days: 7 }).days;
assert.equal(emptyDays.length, 7);
assert.equal(emptyDays[6].day, '2026-10-24');

// aggregate: 跨天分桶（本地时区构造）、窗口外事件只进 total 不进 days
const now = ts(2026, 9, 24, 15);
const ev = (id, t, artist) => ({ id, title: '歌' + id, artist: artist || 'ar' + id, t });
const events = [
  ev('a', ts(2026, 9, 24, 9)), ev('b', ts(2026, 9, 24, 22)),
  ev('c', ts(2026, 9, 23, 8)),
  ev('d', ts(2026, 9, 11, 7)), ev('d', ts(2026, 9, 11, 8)), ev('d', ts(2026, 9, 11, 9)),
  ev('old', ts(2026, 9, 10, 7))
];
const agg = C.aggregate(events, { now, days: 14 });
assert.equal(agg.total, 7);
assert.equal(agg.uniqueTracks, 5);
assert.equal(agg.uniqueArtists, 5);
assert.equal(agg.days.length, 14);
assert.equal(agg.days[0].day, '2026-10-11');
assert.equal(agg.days[0].count, 3);
assert.equal(agg.days[12].day, '2026-10-23');
assert.equal(agg.days[12].count, 1);
assert.equal(agg.days[13].day, '2026-10-24');
assert.equal(agg.days[13].count, 2);
assert.equal(agg.days[5].count, 0);
assert.equal(agg.days.reduce((s, d) => s + d.count, 0), 6);
assert.deepEqual(agg.span, { from: ts(2026, 9, 10, 7), to: ts(2026, 9, 24, 22) });
// days 范围钳制 1..90
assert.equal(C.aggregate([], { now, days: 500 }).days.length, 90);
assert.equal(C.aggregate([], { now, days: 0 }).days.length, 1);
assert.equal(C.aggregate([], { now, days: 'x' }).days.length, 14);

// topTracks: count 降序 + title localeCompare 并列打破 + 空标题显示名不污染原数据
const trackEvents = [
  { id: 'x', title: 'B', artist: 'p', t: 1 },
  { id: 'y', title: 'A', artist: 'p', t: 2 },
  { id: 'y', title: 'A', artist: 'q', t: 3 },
  { id: 'z', title: '', artist: '', t: 4 },
  { id: 'z', title: '', artist: '', t: 5 },
  { id: 'z', title: '', artist: '', t: 6 },
  { id: 'x', title: 'B', artist: 'p', t: 7 }
];
const ta = C.aggregate(trackEvents, { now: 10, days: 1 });
assert.deepEqual(ta.topTracks, [
  { id: 'z', title: '未命名歌曲', artist: '', count: 3 },
  { id: 'y', title: 'A', artist: 'p', count: 2 },
  { id: 'x', title: 'B', artist: 'p', count: 2 }
]);
assert.equal(trackEvents[3].title, '');

// topArtists: 排序 + 并列打破 + 跳过空 artist（并列只用同文字符串，避免跨文字排序差异）
const artistEvents = [
  { id: '1', artist: '王五', t: 1 },
  { id: '2', artist: '李四', t: 2 },
  { id: '4', artist: '', t: 4 },
  { id: '5', artist: '李四', t: 5 },
  { id: '6', artist: '李四', t: 6 },
  { id: '7', artist: 'CD', t: 7 },
  { id: '8', artist: 'CD', t: 8 },
  { id: '9', artist: 'AB', t: 9 },
  { id: '10', artist: 'AB', t: 10 }
];
const aa = C.aggregate(artistEvents, { now: 10, days: 1 });
assert.equal(aa.uniqueArtists, 4);
assert.deepEqual(aa.topArtists, [
  { artist: '李四', count: 3 },
  { artist: 'AB', count: 2 },
  { artist: 'CD', count: 2 },
  { artist: '王五', count: 1 }
]);

// UMD 全局挂载
const fakeRoot = {};
(function (root) {
  'use strict';
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', '..', '..', 'listening-stats-core.js'), 'utf8');
  new Function('window', 'module', src)(fakeRoot, undefined);
})(fakeRoot);
assert.equal(typeof fakeRoot.ListeningStatsCore.aggregate, 'function');

const fs = require('node:fs');
const path = require('node:path');
const { positionAt } = require('../../../playback-clock');
const tools = fs.readFileSync(path.join(__dirname, '../../../experience-tools.js'), 'utf8');
const renderer = fs.readFileSync(path.join(__dirname, '../../../renderer.js'), 'utf8');
function fnBody(source, name, until) {
  const start = source.indexOf(`function ${name}`);
  const end = source.indexOf(`function ${until}`, start + 1);
  assert.ok(start >= 0 && end > start, `${name} body`);
  return source.slice(start, end);
}
const sampled = fnBody(tools, 'sampledPosition', 'ended');
const helper = fnBody(tools, 'publishedNow', 'selected');
const progress = fnBody(renderer, 'publishedMedia', 'updateProgress');
assert.match(sampled, /heard \+= delta/);
assert.match(sampled, /sessionHeard \+= delta/);
assert.match(sampled, /publishedNow\(\)/);
assert.equal(sampled.includes('audio.currentTime'), false, 'listening-stats increments use the published clock');
assert.match(helper, /return MusicSpace\.clock\(\)/);
assert.match(progress, /const position = MusicSpace\.clock\(\)/);
const fast = { position: 10, updatedAt: 0, playing: true, clockRunning: true, rate: 1.5, duration: 200 };
assert.equal(positionAt(fast, 2000), 13, 'two wall seconds at 1.5x are three seconds on the progress bar');

console.log('Listening stats: normalize/append/aggregate passed; heard increments share the progress-bar clock');

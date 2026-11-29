'use strict';
const assert = require('node:assert/strict');
const Checkup = require('../../../checkup-actions-core');
const M3u = require('../../../m3u-core');

// ---- 体检批量处理 ----
const group = { key: 'a|b', title: '同一首', ids: ['x1', 'x2', 'x3'] };
const tracks = [
  { id: 'x1', duration: 200, addedAt: 100 },
  { id: 'x2', duration: 300, addedAt: 50 },   // 时长最长 → 保留
  { id: 'x3', duration: 300, addedAt: 900 },  // 时长并列 → 最近添加 → 保留
];
let plan = Checkup.plan(group, tracks);
assert.equal(plan.keep.id, 'x3');
assert.deepEqual(plan.remove, ['x1', 'x2']);
// 当前播放曲目保护
plan = Checkup.plan(group, tracks, new Set(['x3']));
assert.equal(plan.keep.id, 'x3');
assert.deepEqual(plan.remove, ['x1', 'x2']);
plan = Checkup.plan(group, tracks, new Set(['x3', 'x1', 'x2']));
assert.deepEqual(plan.remove, []);
assert.deepEqual(Checkup.plan({ ids: ['gone'] }, tracks), { keep: null, remove: [] });
const all = Checkup.planAll([group, null, { key: 'z', ids: ['x1'] }], tracks);
assert.equal(all.length, 1);
assert.equal(all[0].key, 'a|b');

// ---- M3U 解析 ----
const parsed = M3u.parse([
  '#EXTM3U',
  '#EXTINF:200,林晚棠 - 晚风留声',
  'file:///E:/music/%E6%99%9A%E9%A3%8E.flac',
  '#EXTINF:180,陆一舟 - 潮汐',
  'E:\\music\\tide.mp3',
  '#COMMENT 忽略',
  'https://example.com/stream',
  '',
  '#EXTINF:-1,负时长按 0',
  'relative/file.ogg',
].join('\n'));
assert.equal(parsed.items.length, 4);
assert.equal(parsed.items[0].title, '晚风留声');
assert.equal(parsed.items[0].artist, '林晚棠');
assert.equal(parsed.items[0].duration, 200);
assert.equal(parsed.items[1].uri, 'E:\\music\\tide.mp3');
assert.equal(parsed.items[2].uri, 'https://example.com/stream');
assert.equal(parsed.items[3].title, '负时长按 0');
assert.equal(parsed.items[3].duration, 0);
// 上限
assert.equal(M3u.parse(Array.from({ length: 600 }, (_, i) => `file:///x/${i}.mp3`).join('\n')).items.length, 500);

// URI → 路径
assert.equal(M3u.uriToPath('file:///E:/music/a%20b.flac'), 'E:\\music\\a b.flac');
assert.equal(M3u.uriToPath('https://x.com/a.mp3'), null);
assert.equal(M3u.uriToPath('garbage'), null);

// 匹配曲库：精确 + Windows 大小写不敏感回退 + 远程计数
const library = [
  { id: 't1', title: '晚风', path: 'E:\\music\\晚风.flac' },
  { id: 't2', title: '潮汐', path: 'E:\\music\\tide.mp3' },
  { id: 't3', title: '错位', path: 'e:\\MUSIC\\other.mp3' },
];
const items = M3u.parse([
  '#EXTM3U',
  'file:///E:/music/%E6%99%9A%E9%A3%8E.flac',
  'E:/music/TIDE.MP3',
  'e:\\music\\other.mp3',
  'https://example.com/live',
  'E:\\music\\缺失.mp3',
].join('\n')).items;
const result = M3u.matchToLibrary(items, library);
assert.deepEqual(result.matched.map((t) => t.id), ['t1', 't2', 't3']);
assert.equal(result.remote, 1);
assert.equal(result.unmatched.length, 2);
console.log('Checkup actions and M3U: keeper recommendation, plan, parse, path matching passed');

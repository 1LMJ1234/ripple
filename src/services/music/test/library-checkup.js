'use strict';
const assert = require('node:assert/strict'), C = require('../../../library-checkup-core');

// 非数组 / 空输入
const emptyResult = { total: 0, duplicates: [], missingCover: [], unavailable: [], duplicatePaths: [] };
for (const bad of [null, undefined, 42, 'x', true, {}]) assert.deepEqual(C.analyze(bad), emptyResult);
assert.deepEqual(C.analyze([]), emptyResult);

// 重复分组：大小写与首尾空格差异视为重复；空 title 不参与；原始 title/artist 取组内第一条
const dup = C.analyze([
  { id: 'd1', title: '夜航', artist: 'Ripple' },
  { id: 'd2', title: ' 夜航 ', artist: 'ripple' },
  { id: 'd3', title: 'NIGHT DRive', artist: 'Echo' },
  { id: 'd4', title: 'night drive', artist: ' echo ' },
  { id: 'd5', title: '夜航', artist: '其他歌手' },
  { id: 'd6', title: '   ', artist: 'Ripple' },
  { id: 'd7', title: '夜航', artist: 'Ripple', coverUrl: 'http://c/7.png' }
]);
assert.deepEqual(dup.duplicates, [
  { key: '夜航|ripple', title: '夜航', artist: 'Ripple', ids: ['d1', 'd2', 'd7'] },
  { key: 'night drive|echo', title: 'NIGHT DRive', artist: 'Echo', ids: ['d3', 'd4'] }
]);

// 排序确定性：数量降序优先；同数量按 key 升序（同文字符串）
const tie = C.analyze([
  { id: 'b1', title: 'bravo', artist: 'one' },
  { id: 'b2', title: 'bravo', artist: 'one' },
  { id: 'a1', title: 'alpha', artist: 'two' },
  { id: 'a2', title: 'alpha', artist: 'two' },
  { id: 'z1', title: 'zulu', artist: 'three' },
  { id: 'z2', title: 'zulu', artist: 'three' }
]);
assert.deepEqual(tie.duplicates.map(g => g.key), ['alpha|two', 'bravo|one', 'zulu|three']);

// missingCover / unavailable 判定
const flags = C.analyze([
  { id: 'f1', title: 't1', artist: 'a', coverUrl: '', sourceUnavailable: true },
  { id: 'f2', title: 't2', artist: 'a', coverUrl: null, sourceUnavailable: false },
  { id: 'f3', title: 't3', artist: 'a', sourceUnavailable: 1 },
  { id: 'f4', title: 't4', artist: 'a', coverUrl: '   ', sourceUnavailable: 'true' },
  { id: 'f5', title: 't5', artist: 'a', coverUrl: 'http://cover/5.png', sourceUnavailable: true },
  { id: 'f6', title: 't6', artist: 'a', coverUrl: 0 }
]);
assert.deepEqual(flags.missingCover, ['f1', 'f2', 'f3', 'f4', 'f6']);
assert.deepEqual(flags.unavailable, ['f1', 'f5']);

// duplicatePaths：非空字符串路径重复 ≥2，按首次出现顺序，ids 按出现顺序
const paths = C.analyze([
  { id: 'p1', title: 't', artist: 'a', path: '/m/same.mp3' },
  { id: 'p2', title: 'u', artist: 'a', path: '/m/same.mp3' },
  { id: 'p3', title: 'v', artist: 'a', path: '/m/other.mp3' },
  { id: 'p4', title: 'w', artist: 'a', path: '' },
  { id: 'p5', title: 'x', artist: 'a', path: null },
  { id: 'p6', title: 'y', artist: 'a', path: '/m/same.mp3' },
  { id: 'p7', title: 'z', artist: 'a', path: 42 }
]);
assert.deepEqual(paths.duplicatePaths, [{ path: '/m/same.mp3', ids: ['p1', 'p2', 'p6'] }]);

// 上限裁剪：missingCover 500 / unavailable 500 / duplicatePaths 200 / duplicates 200
const noCovers = Array.from({ length: 600 }, (_, i) => ({ id: 'm' + i, title: 't' + i, artist: 'a' }));
const capCover = C.analyze(noCovers);
assert.equal(capCover.missingCover.length, 500);
assert.deepEqual(capCover.missingCover.slice(0, 3), ['m0', 'm1', 'm2']);
assert.deepEqual(capCover.missingCover.slice(497), ['m497', 'm498', 'm499']);

const dead = Array.from({ length: 505 }, (_, i) => ({ id: 'u' + i, title: 't' + i, artist: 'a', sourceUnavailable: true }));
const capDead = C.analyze(dead);
assert.equal(capDead.unavailable.length, 500);
assert.deepEqual(capDead.unavailable.slice(498), ['u498', 'u499']);

const shared = Array.from({ length: 500 }, (_, i) => ({ id: 'a' + i, title: 't' + (i % 250), artist: 'x', path: '/dup/' + String(i % 250).padStart(3, '0') + '.mp3' }));
const capPaths = C.analyze(shared);
assert.equal(capPaths.duplicatePaths.length, 200);
assert.deepEqual(capPaths.duplicatePaths[0], { path: '/dup/000.mp3', ids: ['a0', 'a250'] });
assert.deepEqual(capPaths.duplicatePaths[199], { path: '/dup/199.mp3', ids: ['a199', 'a449'] });

const manyDup = Array.from({ length: 500 }, (_, i) => ({ id: 'g' + i, title: 'song ' + String(i % 250).padStart(3, '0'), artist: 'x' }));
const capDup = C.analyze(manyDup);
assert.equal(capDup.duplicates.length, 200);
assert.deepEqual(capDup.duplicates[0], { key: 'song 000|x', title: 'song 000', artist: 'x', ids: ['g0', 'g250'] });
assert.deepEqual(capDup.duplicates[199].ids, ['g199', 'g449']);

// total 计数：非对象条目（含数组）不计入也不参与分析
const mixed = C.analyze([null, undefined, 42, 'x', [], { id: 'ok1', title: 'a', artist: 'b' }, { id: 'ok2', title: 'a', artist: 'b' }]);
assert.equal(mixed.total, 2);
assert.deepEqual(mixed.duplicates, [{ key: 'a|b', title: 'a', artist: 'b', ids: ['ok1', 'ok2'] }]);

console.log('Library checkup: duplicates, covers, availability, paths, caps and totals passed');

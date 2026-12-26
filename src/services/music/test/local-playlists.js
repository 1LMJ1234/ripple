'use strict';
const assert = require('node:assert/strict');
const Core = require('../../../local-playlists-core');

// normalize：过滤坏结构、去重歌单 ID、保留曲目顺序和标题快照
const raw = {
  playlists: [
    null,
    { id: 'a', name: '  夜跑  ', items: [{ id: 't1', title: '歌一', artist: '甲', duration: 180 }, { id: 't1', title: '歌一的第二个条目' }, 'bad', null] },
    { id: 'a', name: '重复 id 跳过' },
    { name: '无 id 跳过' },
    { id: 'b' },
  ],
};
const normalized = Core.normalize(raw);
assert.equal(normalized.version, 1);
assert.equal(normalized.playlists.length, 2);
assert.equal(normalized.playlists[0].name, '夜跑');
assert.deepEqual(normalized.playlists[0].items.map((i) => i.id), ['t1', 't1']);
assert.equal(normalized.playlists[0].items[0].title, '歌一');
assert.equal(normalized.playlists[1].name, '未命名歌单');
assert.deepEqual(normalized.playlists[1].items, []);

// 上限：50 个歌单，单个歌单容纳当前曲目和 5000 个待播槽
const many = Core.normalize({ playlists: Array.from({ length: 60 }, (_, i) => ({ id: 'p' + i, name: 'x', items: [] })) });
assert.equal(many.playlists.length, 50);
const full = Core.create([], 'x', 0, Array.from({ length: 5010 }, () => ({ id: 'repeat', title: 'x' })));
assert.equal(Core.find(full.lists, full.playlist.id).items.length, 5001);

assert.equal(Core.addItem(full.lists, full.playlist.id, { id:'another' }).reason, 'full');
{
const repeated = [{id:'mixed', items:['song','start','song','song','tail'].map((id,i)=>({id,title:String(i)}))}];
assert.equal(Core.takeItem(repeated,'mixed',-1),null);
const { lists:trimmed, removal } = Core.takeItem(repeated,'mixed',2);
trimmed.playlists[0].items.unshift({id:'head',title:'head'});
const restored = Core.restoreItem(trimmed,removal);
assert.equal(restored.position,3);
assert.deepEqual(restored.lists.playlists[0].items.map(x=>x.title),['head','0','1','2','3','4']);
assert.equal(Core.restoreItem(restored.lists, removal).reason,'restored');
assert.equal(Core.restoreItem([], removal).reason,'missing');
assert.equal(repeated[0].items.length,5);
}

{
  const updates = Core.addItems(normalized, 'a', [{id:'t1'}, {id:'z'}, {id:'y'}, {id:'z'}], 409);
  assert.equal(updates.count, 2);
  assert.deepEqual(updates.playlist.items.map(t=>t.id), ['t1','t1','z','y']);
  assert.equal(updates.playlist.items.at(-1).addedAt, 409);
  const almost = Core.removeItem(full.lists, full.playlist.id, 0);
  const tooMany = Core.addItems(almost, full.playlist.id, [{id:'t3'}, {id:'t4'}]);
  assert.equal(tooMany.reason, 'full');
  assert.equal(tooMany.lists.playlists[0].items.length, 5000);
}

// create：命名兜底、满 50 拒绝
const created = Core.create(normalized, '  深夜安静听  ');
assert.ok(created.playlist.id.startsWith('lp-'));
assert.equal(created.playlist.name, '深夜安静听');
assert.equal(created.lists.playlists.length, 3);
assert.equal(Core.create(many, 'x').playlist, null);
assert.equal(Core.create([], '').playlist.name, '未命名歌单');

const queueSnapshot = Core.create([], '队列', 123, [
  { id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'a', title: 'A' }, { id: 'a', title: 'A' }
]);
const restored = Core.normalize(JSON.parse(JSON.stringify(queueSnapshot.lists)));
assert.deepEqual(restored.playlists[0].items.map(item => item.id), ['a', 'b', 'a', 'a']);
assert.ok(restored.playlists[0].items.every(item => item.addedAt === 123));
const oneCopyRemoved = Core.removeItem(restored, queueSnapshot.playlist.id, 2);
assert.deepEqual(oneCopyRemoved.playlists[0].items.map(item => item.id), ['a', 'b', 'a']);

// addItem：追加、去重、坏输入
const withItem = Core.addItem(created.lists, created.playlist.id, { id: 't9', title: '晚风', artist: '林', duration: 200, album: '纸' });
assert.equal(withItem.added, true);
assert.equal(withItem.playlist.items[0].id, 't9');
const dup = Core.addItem(withItem.lists, created.playlist.id, { id: 't9', title: '再加' });
assert.equal(dup.added, false);
assert.equal(dup.reason, 'duplicate');
assert.equal(Core.addItem(withItem.lists, 'nope', { id: 'x' }).reason, 'missing');
assert.equal(Core.addItem(withItem.lists, created.playlist.id, { title: '没有 id' }).reason, 'invalid');
// 快照清洗：超长与换行
const cleaned = Core.addItem(withItem.lists, created.playlist.id, { id: 't10', title: 'a\nb'.repeat(100), artist: 42, duration: -5 });
assert.equal(cleaned.playlist.items[1].title.length, 160);
assert.ok(!cleaned.playlist.items[1].title.includes('\n'));
assert.equal(cleaned.playlist.items[1].artist, '42'); // 非字符串按字符串化兜底
assert.equal(cleaned.playlist.items[1].duration, 0);

// removeItem / moveItem / rename / remove
const one = Core.removeItem(cleaned.lists, created.playlist.id, 0);
assert.equal(Core.find(one, created.playlist.id).items.length, 1);
const base = Core.normalize({ playlists: [{ id: 'm', name: 'x', items: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }] }] });
const moved = Core.moveItem(base, 'm', 0, 2);
assert.deepEqual(Core.find(moved, 'm').items.map((i) => i.id), ['b', 'c', 'a']);
assert.deepEqual(Core.find(Core.moveItem(moved, 'm', 99, 0), 'm').items.map((i) => i.id), ['b', 'c', 'a'], '越界索引不动');
const renamed = Core.rename(moved, 'm', '  新名字  ');
assert.equal(Core.find(renamed, 'm').name, '新名字');
assert.equal(Core.find(Core.rename(renamed, 'm', '   '), 'm').name, '新名字');
const removed = Core.remove(renamed, 'm');
assert.equal(Core.find(removed, 'm'), null);
assert.equal(Core.remove(removed, 'm').playlists.length, removed.playlists.length);

// resolve：live 与 missing 分流，输入顺序保持
const lists = Core.normalize({ playlists: [{ id: 'p', name: 'x', items: [{ id: 't2', title: '二' }, { id: 'gone', title: '失效' }, { id: 't1', title: '一' }] }] });
const library = [{ id: 't1', title: '一', path: '/a' }, { id: 't2', title: '二', path: '/b' }];
const resolved = Core.resolve(lists, 'p', library);
assert.equal(resolved.live.length, 2);
assert.equal(resolved.live[0].track.path, '/b');
assert.equal(resolved.live[1].track.title, '一');
assert.deepEqual(resolved.missing.map((i) => i.id), ['gone']);
assert.equal(Core.resolve(lists, 'nope', library), null);

// 不可变：normalize/操作不修改原数组
const original = [{ id: 'z', name: 'n', items: [] }];
Core.create(original, 'new');
assert.equal(original.length, 1);
console.log('Local playlists: ordered queue snapshots, caps, manual dedupe, resolve and immutability passed');

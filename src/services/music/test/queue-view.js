'use strict';
const assert = require('node:assert/strict');
const { indexTracks, count, project, durationLabel, restoreRemoved, restoreHistory, normalizeSlots, removal, reorder } = require('../../../queue-view');
const tracks = Array.from({ length: 501 }, (_, i) => ({ id: `q${i}`, title: `曲目 ${i}`, artist: '歌手', album: '专辑', duration: 60 }));
tracks[450] = { ...tracks[450], title: 'Ｍｏｏｎ 450', artist: '夜航', album: '静谧' };
const ids = tracks.map(t => t.id), before = JSON.stringify({ tracks, ids });
const first = project(ids, tracks);
assert.equal(first.rows.length, 200); assert.equal(first.total, 501); assert.equal(first.matches, 501);
assert.equal(project(ids, tracks, '', 400).rows.at(-1).position, 400);
assert.equal(project(ids, tracks, '', 600).rows.length, 501);
const distant = project(ids, tracks, 'moon 夜航 静谧');
assert.equal(distant.rows[0].position, 451); assert.equal(distant.rows[0].track.id, 'q450');
assert.equal(distant.total, 501); assert.equal(distant.matches, 1); assert.equal(distant.seconds, 60);
assert.equal(project(ids, tracks, 'nothing').matches, 0);
assert.equal(project(ids, tracks, '  \t ').filtered, false);
assert.equal(project(['missing','q1','q1','q2'], tracks).total, 2, 'one repeated queue key is still one slot');
const lookup = indexTracks(tracks);
assert.equal(count(['missing','q1','q1','q2'],lookup),2);
const sameSong = { id: 'song', title: 'Same', artist: '夜航', album: '静谧', duration: 30 };
const entryLookup = new Map([['entry-a', sameSong], ['entry-b', sameSong]]);
const doubled = project(['entry-a', 'entry-b'], entryLookup);
assert.equal(doubled.total, 2, 'two queue entries of one song both stay visible');
assert.deepEqual(doubled.rows.map((row) => row.id), ['entry-a', 'entry-b']);
assert.equal(doubled.seconds, 60);
assert.equal(count(['entry-a', 'entry-b'], entryLookup), 2);
assert.deepEqual(project(ids,lookup,'moon 夜航 静谧'),distant);
assert.equal(JSON.stringify({ tracks, ids }), before, 'search and pagination must not mutate playback order');
assert.equal(durationLabel(first), '8 小时 21 分');
assert.equal(durationLabel(project(['a','b'], [{id:'a',duration:90},{id:'b',duration:Infinity}])), '已知时长 1 分');
assert.equal(durationLabel(project(['a'], [{id:'a',duration:-1}])), '时长待读取');
assert.equal(durationLabel(project([], [])), '');
const large = Array.from({length:5000},(_,i)=>({id:String(i),title:`歌曲 ${i}`,artist:'歌手',duration:120}));
assert.equal(project(large.map(t=>t.id),large,'歌曲 4999').rows[0].position,5000);
assert.deepEqual(restoreRemoved(['c','a','new'], ['a','b','c'], ['b']), ['b','c','a','new'], 'undo restores only the removed song and retains later reordering and additions');
assert.deepEqual(restoreRemoved(['new'], ['a','b','c'], ['a','b','c']), ['new','a','b','c'], 'undo clearing keeps later next-up additions at the front');
assert.deepEqual(restoreRemoved(['b','a'], ['a','b','c'], ['b']), ['b','a'], 'undo does not duplicate an already requeued song');
const versions = [{id:'live',title:'Moon-rise (Live 2026)',artist:'夜航',album:'静谧'}, {id:'symbols',title:'C++ 💗',artist:'A',album:'B'}];
assert.equal(project(['live'], versions, 'ＭＯＯＮＲＩＳＥ 夜航 LIVE２０２６').matches, 1);
assert.equal(project(['live'], versions, '夜航静谧').matches, 0, 'query cannot join artist and album fields');
assert.equal(project(['symbols'], versions, 'C++ 💗').matches, 1);
assert.equal(project(['symbols'], versions, '💙').matches, 0);
versions[0].title = 'Sun (Studio)';
assert.equal(project(['live'], versions, 'moonrise').matches, 0, 'in-place metadata edits invalidate the cached text');
assert.equal(project(['live'], versions, 'sun studio').matches, 1);
function referenceRestore(current, snapshot, removed) {
  const restored = [...current], present = new Set(current), wanted = new Set(removed);
  for (let i = 0; i < snapshot.length; i++) {
    const id = snapshot[i];
    if (!wanted.has(id) || present.has(id)) continue;
    const following = snapshot.slice(i + 1).find(next => present.has(next));
    const preceding = snapshot.slice(0, i).reverse().find(previous => present.has(previous));
    const position = following !== undefined ? restored.indexOf(following) : preceding !== undefined ? restored.indexOf(preceding) + 1 : restored.length;
    restored.splice(position, 0, id); present.add(id);
  }
  return restored;
}
let seed = 814;
const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
for (let attempt = 0; attempt < 1500; attempt++) {
  const snapshot = Array.from({length: 30}, () => 'q' + Math.floor(random() * 22));
  const current = snapshot.filter(() => random() < .3).concat(['new-1', 'new-2']);
  for (let i = current.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [current[i], current[j]] = [current[j], current[i]]; }
  const removed = snapshot.filter(() => random() < .6);
  const input = JSON.stringify({current,snapshot,removed});
  assert.deepEqual(restoreRemoved(current,snapshot,removed), referenceRestore(current,snapshot,removed), 'undo retains anchor behavior after later changes, including duplicate snapshots');
  assert.equal(JSON.stringify({current,snapshot,removed}), input, 'undo never mutates input arrays');
}
const all = large.map(track => track.id);
assert.deepEqual(restoreRemoved(['new'], all, all), ['new', ...all]);
assert.deepEqual(restoreRemoved(all.slice().reverse(), all, all), all.slice().reverse());
assert.deepEqual(restoreRemoved([], [], []), []);
let minted = 0;
const slots = normalizeSlots(['song-a', 'song-a', 'song-b'], 10, () => 'entry-' + (++minted));
assert.equal(slots.length, 3);
assert.equal(slots[0].trackId, 'song-a');
assert.equal(slots[1].trackId, 'song-a');
assert.notEqual(slots[0].queueEntryId, slots[1].queueEntryId);
assert.notEqual(slots[0].queueEntryId, slots[0].trackId);
assert.deepEqual(normalizeSlots([slots[1], slots[0], slots[2]]), [slots[1], slots[0], slots[2]], 'normalizing again keeps slot ids and does not match them by track');
const fresh = normalizeSlots(['song-a', 'song-a']);
assert.equal(fresh.length, 2);
assert.notEqual(fresh[0].queueEntryId, fresh[1].queueEntryId);
const slot = (queueEntryId, trackId) => ({ queueEntryId, trackId });
{
  const a=slot('e1','a'),b=slot('e2','a'),c=slot('e3','b'),d=slot('e4','d');
  const source=Object.freeze([a,c,b]);
  assert.deepEqual(reorder(source,'e2','e1'),{items:[b,a,c],to:0});
  assert.deepEqual(reorder(source,'e1',1),{items:[c,a,b],to:1});
  for (const [id,destination] of [['e1',-1],['e2',1],['e2','missing'],['missing','e3'],['e2','e2']]) {
    assert.equal(reorder(source,id,destination),null);
  }
  assert.equal(removal(source,['missing']),null);
  const edit=removal(source,['e1','e2']);
  assert.deepEqual(edit.after,[c]);
  assert.deepEqual(edit.removed,[a,b]);
  const available=new Set(['a','b']);
  assert.deepEqual(edit.restore([d,c],available),{items:[d,a,c,b],count:2,skipped:0});
  assert.deepEqual(edit.restore([d,c],available,3),{items:[d,a,c],count:1,skipped:1});
  assert.deepEqual(edit.restore([d,c],available,2),{items:[d,c],count:0,skipped:2});
  assert.deepEqual(edit.restore([d,c],new Set(['b'])).items,[d,c]);
  assert.deepEqual(edit.restore([d,a,c,b],available).count,0);
  assert.deepEqual(removal(source).restore([d],available,10).items,[d,a,c,b]);
}
const restoredSlots = restoreRemoved(
  [slot('e1', 'a'), slot('e3', 'b'), slot('e4', 'c')],
  [slot('e1', 'a'), slot('e2', 'a'), slot('e3', 'b')],
  ['e2']
);
assert.deepEqual(restoredSlots.map((item) => item.queueEntryId), ['e1', 'e2', 'e3', 'e4']);
assert.equal(restoredSlots[1].trackId, 'a');
assert.notEqual(restoredSlots[0].queueEntryId, restoredSlots[1].queueEntryId, 'undo puts back that slot, not every copy of the song');
assert.deepEqual(restoreHistory(['new','b'], ['a','b','missing','c'], new Set(['a','b','c','new'])), ['new','b','a','c'], 'history undo retains newly played songs first and excludes deleted tracks');
assert.deepEqual(restoreHistory(['new'], all, new Set(['new',...all])), ['new',...all.slice(0,79)], 'restored history respects the 80-song limit');
console.log('[PASS] queue browsing: search beyond render window, stable original positions, multilingual tokens, pagination, duration and immutable 5000-track order');

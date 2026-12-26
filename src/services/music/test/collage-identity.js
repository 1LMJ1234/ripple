'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require('path').join(__dirname, '../../../music-space.js'), 'utf8');
const wall = require('../../../queue-wall.js');
const context = {
  QueueView:require('../../../queue-view.js'),
  localStorage: { getItem: () => null, setItem() {} },
  crypto: globalThis.crypto,
  console
};
context.window = context;
vm.createContext(context);
vm.runInContext(source, context);
const { identifyQueue, instanceIdFor, sameInstance, emptyWallMode } = context.MusicSpace;

const first = identifyQueue(['song-a', 'song-a', 'song-b']);
assert.equal(first.entries.length, 3);
assert.equal(first.entries[0].trackId, 'song-a');
assert.equal(first.entries[1].trackId, 'song-a');
assert.notEqual(first.entries[0].queueEntryId, first.entries[1].queueEntryId, 'repeated queue entries stay independently selectable');
assert.notEqual(first.entries[0].queueEntryId, 'song-a');
assert.equal(first.entries[0].ordinal, 0);
assert.equal(first.entries[1].ordinal, 1);
const reminted = identifyQueue(['song-a', 'song-a', 'song-b']);
assert.notEqual(reminted.entries[0].queueEntryId, first.entries[0].queueEntryId, 'a track id list does not reuse queue entry ids');
assert.notEqual(reminted.entries[1].queueEntryId, first.entries[1].queueEntryId);
const reordered = identifyQueue([
  { trackId: 'song-a', queueEntryId: first.entries[1].queueEntryId },
  { trackId: 'song-b', queueEntryId: first.entries[2].queueEntryId },
  { trackId: 'song-a', queueEntryId: first.entries[0].queueEntryId }
]);
assert.deepEqual([...reordered.entries.map((entry) => entry.queueEntryId)], [
  first.entries[1].queueEntryId,
  first.entries[2].queueEntryId,
  first.entries[0].queueEntryId
], 'reordering keeps each slot id instead of renumbering by track');
assert.deepEqual([...reordered.entries.map((entry) => entry.trackId)], ['song-a', 'song-b', 'song-a']);
const identify = source.slice(source.indexOf('function identifyQueue'), source.indexOf('function instanceIdFor'));
assert.doesNotMatch(identify, /trackId\s*\+\s*'#'/);
assert.doesNotMatch(identify, /remembered\.get/);
assert.equal(source.includes('upcoming.indexOf(now)'), false, 'the wall does not drop a queued copy of the current song');

const copy = instanceIdFor(first.entries[0].queueEntryId, '1:0', 8);
assert.notEqual(copy, first.entries[0].queueEntryId);
assert.equal(copy.startsWith(first.entries[0].queueEntryId + '@'), true, 'a visual instance points at the queue entry');
assert.equal(instanceIdFor(first.entries[0].queueEntryId, '0:0'), first.entries[0].queueEntryId + '@0:0');

assert.equal(sameInstance('entry', 'entry@1:0', 'entry', 'entry@0:0'), false, 'another wall copy is not the same activation');
assert.equal(sameInstance('entry', 'entry@0:0', '', ''), false, 'a hover preview has no committed activation');
assert.equal(sameInstance('entry', 'entry@0:0', 'entry', 'entry@0:0'), true, 'a second activation matches the committed instance');
assert.equal(sameInstance('entry', '', 'entry', ''), false, 'an empty instance cannot count as armed');

const playEntry = source.slice(source.indexOf('function playEntry'), source.indexOf('function placeActivation'));
const adoptAt = playEntry.indexOf('nowPoster={trackId:entry.track.id,queueEntryId:entry.queueEntryId}');
const removeAt = playEntry.indexOf("playQueueEntry(entry.queueEntryId,'wall')");
assert.ok(adoptAt >= 0 && removeAt > adoptAt, 'the played slot becomes the head before it leaves the queue');
assert.match(playEntry, /holdWall=true/);
assert.match(playEntry, /placeActivation\(keptPoster\)/);
const refresh = source.slice(source.indexOf('function refresh'), source.indexOf('function makePoster'));
assert.match(refresh, /if\(holdWall\|\|!initialized\)return/);
assert.match(source.slice(source.indexOf('function placeActivation'), source.indexOf('function sameInstance')), /activatedInstance=instance/);
assert.match(source.slice(source.indexOf('function seek'), source.indexOf('function projection')), /audio\.currentTime=/);

const hover = source.slice(source.indexOf('function hoverAt'), source.indexOf('const current='));
assert.match(hover, /140/);
assert.match(hover, /previewWall\(/);
assert.doesNotMatch(hover, /select\(/);
assert.doesNotMatch(hover, /commit\(/);
assert.doesNotMatch(hover, /playEntry\(/);
assert.doesNotMatch(hover, /selectedInstance\s*=/);
assert.doesNotMatch(hover, /activatedEntry\s*=/);
assert.doesNotMatch(hover, /activatedInstance\s*=/);
assert.doesNotMatch(hover, /selected\s*=/);
const previewWall = source.slice(source.indexOf('function previewWall'), source.indexOf('function commit'));
assert.match(previewWall, /hoverEntry=nextEntry/);
assert.match(previewWall, /hoverInstance=nextInstance/);
assert.doesNotMatch(previewWall, /selectedInstance\s*=/);
assert.doesNotMatch(previewWall, /activatedEntry\s*=/);
assert.doesNotMatch(previewWall, /activatedInstance\s*=/);
assert.doesNotMatch(previewWall, /playEntry\(/);
const enter = source.slice(source.indexOf("event.key==='Enter'&&event.target===card"), source.indexOf("event.key==='Escape'"));
assert.match(enter, /if\(event\.shiftKey\|\|sameInstance\(card\.dataset\.entry,card\.dataset\.instance,activatedEntry,activatedInstance\)\)playEntry\(entry,card\);else commit\(card\.dataset\.entry,card\.dataset\.instance\)/);
assert.doesNotMatch(enter, /selectedInstance/);
const posterClick = source.slice(source.indexOf("card.addEventListener('click'"), source.indexOf("card.addEventListener('keydown'"));
assert.match(posterClick, /closest\('\[data-poster-play\]'\)/);
assert.match(posterClick, /if\(event\.shiftKey\|\|sameInstance\(entry\.queueEntryId,card\.dataset\.instance,activatedEntry,activatedInstance\)\)playEntry\(entry,card\);\s*else commit\(entry\.queueEntryId,card\.dataset\.instance\)/);
assert.doesNotMatch(posterClick, /select\(/);

const room = fs.readFileSync(require('path').join(__dirname, '../../../room-experience.js'), 'utf8');
const roomHover = room.slice(room.indexOf("card.addEventListener('pointermove'"), room.indexOf("card.addEventListener('click'"));
assert.match(roomHover, /select\(g,card\.dataset\.key,card\.dataset\.instance\);\},140\)/);
assert.doesNotMatch(roomHover, /select\([^)]*,true\)/);

const renderer = fs.readFileSync(require('path').join(__dirname, '../../../renderer.js'), 'utf8');
assert.equal(renderer.includes('[...new Set(state.playQueue)]'), false, 'saving the queue does not collapse slots by track id');
assert.equal(renderer.includes('playQueue.filter((id) => id !== track.id)'), false, 'play next does not delete earlier copies of the song');
assert.equal(renderer.includes("toast('这首歌正在播放')"), false, 'queueing the playing song does not refuse');
const drawer = fs.readFileSync(require('path').join(__dirname, '../../../queue-drawer.js'), 'utf8');
const drawerPlay = drawer.slice(drawer.indexOf('function playRow('),drawer.indexOf('function promoteRow('));
assert.match(drawerPlay, /if\s*\(!history\)\s*return playQueueEntry\(entryId\)/);
assert.match(drawerPlay, /goToTrack\(index,\s*true,\s*1,\s*\{\s*queueEntryId:\s*''\s*\}\)/);
const playSlot = renderer.slice(renderer.indexOf('function playQueueEntry('),renderer.indexOf('function setQueueTab('));
const head = {trackId:'a',queueEntryId:'a1'}, second = {trackId:'a',queueEntryId:'a2'};
const calls=[];
const playback = {
  state: {tracks:[{id:'a'},{id:'b',sourceUnavailable:true}],current:0,currentQueueEntryId:'a1',
    playQueue:[head,second,{trackId:'b',queueEntryId:'b1'}]},
  audio: {paused:false,pause(){calls.push('pause');}},
  setPlaybackIntent(){},playAudio(){calls.push('play');},closePlayQueue(){},
  persistPlayQueue(){calls.push('persist');},
  goToTrack(index,autoplay,delta,opts){calls.push([index,autoplay,delta,opts.startFromBeginning,opts.queueEntryId]);}
};
playback.window=playback;
vm.runInNewContext(playSlot,playback);
assert.equal(playback.playQueueEntry('a1'),true);
playback.audio.paused=true;
assert.equal(playback.playQueueEntry('a1'),true);
assert.deepEqual(calls,['pause','play'],'the current occurrence toggles without advancing');
assert.equal(playback.playQueueEntry('a'),false,'a track id must not select a slot');
assert.equal(playback.playQueueEntry('b1'),false,'unavailable songs are not consumed');
assert.equal(playback.playQueueEntry('a2'),true);
assert.deepEqual(calls,['pause','play','persist',[0,true,1,true,'a2']],'another same-song occurrence restarts');
assert.deepEqual(playback.state.playQueue.map(e=>e.queueEntryId),['a1','b1']);
assert.equal(playback.playQueueEntry('a2'),false,'a stale occurrence cannot play twice');
const advanced = fs.readFileSync(require('path').join(__dirname,'../../../advanced-listening-ui.js'),'utf8');
vm.runInNewContext(advanced,playback);
vm.runInNewContext(renderer.slice(renderer.indexOf('function nextTrackIndex('),renderer.indexOf('function setPlaybackIntent(')),playback);
const { nextTrack } = playback.AdvancedListening;
const missing = {trackId:'b',queueEntryId:'b1'};
const other = {id:'c'}, backup = {id:'d'};
playback.state.tracks.push(other,backup);
playback.state.playMode='shuffle';
playback.state.playQueue=[missing,head,second];
assert.equal(nextTrack(),playback.state.tracks[0],'skip missing audio, but keep a queued copy of the current track');
assert.equal(playback.state.playQueue.length,3,'preview never consumes an occurrence');
playback.state.playQueue=[missing];
const firstPick=nextTrack();
assert.ok(firstPick===other || firstPick===backup);
assert.equal(playback.state.tracks[playback.nextTrackIndex()],firstPick,'manual next agrees with the gapless reservation');
firstPick.sourceUnavailable=true;
const replacement=nextTrack();
assert.equal(replacement,firstPick===other?backup:other,'invalidated reservation is replaced with playable audio');
assert.equal(playback.state.tracks[playback.nextTrackIndex()],replacement);
replacement.sourceUnavailable=true;
assert.equal(nextTrack(),null,'a queue of unavailable tracks cannot reserve dead audio');
assert.equal(playback.nextTrackIndex(),playback.state.current);


assert.equal(emptyWallMode(0, 0, ''), 'gallery', 'an empty queue shows the record-gallery wall');
assert.equal(emptyWallMode(0, 0, '夜'), 'gallery', 'typing into an empty queue is not a failed search');
assert.equal(emptyWallMode(3, 0, '夜'), 'search', 'a queue with no matches keeps the search empty state');
assert.equal(emptyWallMode(3, 2, '夜'), 'wall', 'matching slots stay on the collage');
assert.equal(emptyWallMode(1, 1, ''), 'wall', 'one waiting slot still uses the collage');
const slots = [{trackId:'a',queueEntryId:'next'}, {trackId:'x',queueEntryId:'missing'},
  {trackId:'a',queueEntryId:'current'}, {trackId:'a',queueEntryId:'later'}];
const currentTrack = {id:'a',title:'Song A'}, lookup = new Map([['a',currentTrack]]);
const visible = wall.project(slots,lookup,currentTrack,'current');
assert.equal(visible.waiting,2);
assert.deepEqual(visible.all.map(entry=>[entry.queueEntryId,entry.position]),[['current',0],['next',1],['later',2]]);
assert.deepEqual(wall.project([slots[1],slots[2]],lookup,currentTrack,'current'),{waiting:0,all:[]});
assert.equal(wall.project(slots,lookup,null,'').waiting,3);
assert.equal(slots.length,4,'projection is read-only');
for (const [w,h] of [[320,290],[782,346],[1347,582],[2360,1020],[3700,1916]]) {
  for (const count of [1,2,3,6]) {
    const short=wall.create(count,w,h,false);
    assert.ok(short.finite);
    const area=short.nearby({x:0,y:0},10000);
    assert.deepEqual(area.map(row=>row.index).sort((a,b)=>a-b),Array.from({length:count},(_,i)=>i));
  }
  const grid=wall.create(5000,w,h,true);
  const last={x:1500,y:-1e6};
  grid.constrain(last);
  assert.ok(Math.abs(grid.height+last.y-h)<.001);
  assert.ok(grid.nearby(last,0).some(r=>r.index===4999));
  const free=wall.create(5000,w,h,false);
  for (const camera of [{x:0,y:0},{x:-4791.125,y:9456},{x:14308,y:-13026}]) {
    const local=free.nearby(camera,92);
    assert.ok(local.length < 150, 'work bounded by viewport');
    for(const r of local){
      const left=free.tile(r.column-1,r.row);
      const right=free.tile(left.column+1,left.row);
      assert.deepEqual(r,right,'keyboard travel across periodic seam is reversible');
      assert.ok(r.index>=0&&r.index<free.buckets);
    }
    const nearest=free.nearest(0,camera,false);
    assert.equal(nearest.index,0);
    assert.ok(Math.abs(nearest.x+nearest.width/2+camera.x-w/2)<=free.width/2+.001);
  }
}
const html=fs.readFileSync(require('path').join(__dirname,'../../../index.html'),'utf8');
for (const id of ['collageEmptyAction','collageEmptyQueue','collageEmptyClear','collageTools','collageOutcome','collageFollow']) {
  assert.equal(html.split('id="'+id+'"').length,2,id+' exists once');
}
assert.match(source,/\$\('#collageEmptyAction'\)\.onclick=\(\)=>switchView\('library'\)/);
assert.match(source,/\$\('#collageEmptyQueue'\)\.onclick=\(\)=>openPlayQueue\(\)/);
assert.match(source,/\$\('#collageEmptyClear'\)\.onclick=/);
assert.match(source,/\$\('#collageEmptyClear'\)\.hidden=!searching/);
assert.doesNotMatch(source,/docs\/folia-reference|正在听的这首还在播放栏里|THE RECORD WALL/);
assert.match(fs.readFileSync(require('path').join(__dirname, '../../../../package.json'), 'utf8'), /!\*\*\/folia-reference\/\*\*/);
assert.match(source, /priorHead=playingEntryId/);
assert.match(source, /focusEntry\(playingEntryId/);
assert.match(source, /headAnchor/);

console.log('[PASS] Queue identity keeps repeated entries apart from visual instances');

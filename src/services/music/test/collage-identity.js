'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require('path').join(__dirname, '../../../music-space.js'), 'utf8');
const context = {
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
const removeAt = playEntry.indexOf('state.playQueue=state.playQueue.filter');
assert.ok(adoptAt >= 0 && removeAt > adoptAt, 'the played slot becomes the head before it leaves the queue');
assert.match(playEntry, /holdWall=true/);
assert.match(playEntry, /placeActivation\(keptPoster\)/);
const refresh = source.slice(source.indexOf('function refresh'), source.indexOf('function makePoster'));
assert.match(refresh, /if\(holdWall\|\|!initialized\)return/);
assert.match(source.slice(source.indexOf('function placeActivation'), source.indexOf('function sameInstance')), /activatedInstance=instance/);
assert.match(source.slice(source.indexOf('function seek'), source.indexOf('function escape')), /audio\.currentTime=/);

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
const drawerPlay = renderer.slice(renderer.indexOf("row.querySelector('.queue-row-play').addEventListener('click'"), renderer.indexOf("row.querySelector('.queue-row-remove')"));
assert.match(drawerPlay, /entryId === playingHead && trackId === state\.tracks\[state\.current\]\?\.id/);
assert.match(drawerPlay, /audio\.pause\(\)/);
assert.match(drawerPlay, /playAudio\(\)/);
assert.match(drawerPlay, /startFromBeginning:\s*!history && index === state\.current/);
assert.match(drawerPlay, /slot\.queueEntryId !== entryId/);
const headToggle = drawerPlay.indexOf('entryId === playingHead');
const restart = drawerPlay.indexOf('startFromBeginning:');
assert.ok(headToggle >= 0 && restart > headToggle, 'the playing head toggles before another same-song slot restarts');

assert.equal(emptyWallMode(0, 0, ''), 'gallery', 'an empty queue shows the record-gallery wall');
assert.equal(emptyWallMode(0, 0, '夜'), 'gallery', 'typing into an empty queue is not a failed search');
assert.equal(emptyWallMode(3, 0, '夜'), 'search', 'a queue with no matches keeps the search empty state');
assert.equal(emptyWallMode(3, 2, '夜'), 'wall', 'matching slots stay on the collage');
assert.equal(emptyWallMode(1, 1, ''), 'wall', 'one waiting slot still uses the collage');
const waitingFn = source.slice(source.indexOf('function countWaiting'), source.indexOf('function emptyWallMode'));
assert.match(waitingFn, /waiting\+=1/);
assert.doesNotMatch(waitingFn, /new Set\(state\.playQueue\)/);
assert.doesNotMatch(waitingFn, /trackId\s*\+\s*'#'/);
assert.match(refresh, /const all=waiting\?projection\(\):\[\]/);
assert.match(source, /队列还没有唱片/);
assert.doesNotMatch(source, /墙面还在等唱片/);
assert.match(source, /THE RECORD WALL/);
assert.match(source, /从音乐库播放一首，或把下一首加进队列。封面会在这面墙上铺开。/);
assert.match(source, /正在听的这首还在播放栏里。/);
assert.match(source, /id="collageEmptyAction">去音乐库/);
assert.match(source, /id="collageEmptyQueue">管理队列/);
assert.match(source, /id="collageEmptyClear" hidden>清除筛选/);
const emptyActions = source.slice(source.indexOf("id=\"collageEmptyAction\""), source.indexOf('const blurMaterialObserver'));
assert.match(emptyActions, /\$\('#collageEmptyAction'\)\.onclick=\(\)=>switchView\('library'\)/);
assert.match(emptyActions, /\$\('#collageEmptyQueue'\)\.onclick=\(\)=>openPlayQueue\(\)/);
assert.match(emptyActions, /\$\('#collageEmptyClear'\)\.onclick=/);
assert.doesNotMatch(emptyActions, /openPlayQueue\(\)[\s\S]*switchView\('library'\)/);
const paint = source.slice(source.indexOf('function paintEmptyWall'), source.indexOf('function renderWall'));
assert.match(paint, /searching\?'没有匹配的唱片':'队列还没有唱片'/);
assert.match(paint, /library\.hidden=searching/);
assert.match(paint, /queueButton\.hidden=searching/);
assert.match(paint, /clearButton\.hidden=!searching/);
assert.doesNotMatch(paint, /去音乐库/);
assert.doesNotMatch(paint, /管理队列/);
assert.doesNotMatch(source, /QUEUE IS EMPTY/);
assert.doesNotMatch(source, /Play anything and the queue will spread/);
assert.equal(source.includes('docs/folia-reference'), false);
const house = fs.readFileSync(require('path').join(__dirname, '../../../record-house.css'), 'utf8');
assert.match(house, /#collageEmpty \.gallery-sleeve/);
assert.match(house, /var\(--paper-rgb\)/);
assert.match(house, /Georgia,'Songti SC'/);
assert.doesNotMatch(house, /QUEUE IS EMPTY/);
assert.match(fs.readFileSync(require('path').join(__dirname, '../../../../package.json'), 'utf8'), /!\*\*\/folia-reference\/\*\*/);
assert.match(source, /priorHead=playingEntryId/);
assert.match(source, /focusEntry\(playingEntryId/);
assert.match(source, /headAnchor/);

console.log('[PASS] Queue identity keeps repeated entries apart from visual instances');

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
const { identifyQueue, instanceIdFor, sameInstance } = context.MusicSpace;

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

const hover = source.slice(source.indexOf('function hoverAt'), source.indexOf('const current='));
assert.match(hover, /previewInstance\(/);
assert.doesNotMatch(hover, /commit\(/);
assert.doesNotMatch(hover, /activatedEntry\s*=/);
const wall = source.slice(source.indexOf('function renderWall'), source.indexOf('function focusEntry'));
assert.doesNotMatch(wall, /selectedInstance\s*=/, 'panning the wall does not rewrite selectedInstance');
const click = source.slice(source.indexOf("card.addEventListener('click'"), source.indexOf("card.addEventListener('keydown'"));
assert.match(click, /sameInstance\(entry\.queueEntryId,card\.dataset\.instance,activatedEntry,activatedInstance\)/);
assert.match(click, /commit\(entry\.queueEntryId,card\.dataset\.instance\)/);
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

const room = fs.readFileSync(require('path').join(__dirname, '../../../room-experience.js'), 'utf8');
const roomHover = room.slice(room.indexOf("card.addEventListener('pointermove'"), room.indexOf("card.addEventListener('click'"));
assert.match(roomHover, /select\(g,card\.dataset\.key,card\.dataset\.instance\);\},140\)/);
assert.doesNotMatch(roomHover, /select\([^)]*,true\)/);
const roomPaint = room.slice(room.indexOf('function paint'), room.indexOf('function refreshGallery'));
assert.match(roomPaint, /g\.mode!=='collage'&&g\.selected/);
const roomKeys = room.slice(room.indexOf("card.addEventListener('keydown'"), room.indexOf('g.world.append'));
assert.match(roomKeys, /MusicSpace\.sameInstance\(card\.dataset\.key,card\.dataset\.instance,g\.activated,g\.activatedInstance\)/);

const renderer = fs.readFileSync(require('path').join(__dirname, '../../../renderer.js'), 'utf8');
const desktop = renderer.slice(renderer.indexOf('function syncDesktopLyrics'), renderer.indexOf('function toggleLyricStage'));
assert.equal(desktop.includes('audio.currentTime'), false, 'desktop lyrics read the published clock');
assert.equal(desktop.includes('LyricPresentation.cue'), true);
const play = renderer.slice(renderer.indexOf('function openPlayDestination'), renderer.indexOf('function switchView'));
assert.match(play, /ListeningDesign\.openPlay|setMode\('stage'\)/);
assert.doesNotMatch(renderer, /vinylPlay[\s\S]{0,80}openPlayDestination/);
assert.equal(renderer.includes('[...new Set(state.playQueue)]'), false, 'saving the queue does not collapse slots by track id');
assert.equal(renderer.includes('playQueue.filter((id) => id !== track.id)'), false, 'play next does not delete earlier copies of the song');

console.log('[PASS] Queue identity keeps repeated entries apart from visual instances');

'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const marks = require('../../../segment-bookmarks');
const { validSegment } = require('../../../listening-tools');

test('simultaneous lyrics share the next distinct boundary, with offset and clipping applied once', () => {
  const lines = [{t: .2}, {t: .2}, {t: 1.7}, {t: 2.7}];
  for (const i of [0, 1]) {
    assert.deepEqual(marks.lyricRange(lines, i, -500, 3.4), {startSeconds: 0, endSeconds: 1.2});
  }
  assert.deepEqual(marks.lyricRange(lines, 3, 100, 3.4), {startSeconds: 2.8, endSeconds: 3.4});
  assert.equal(marks.lyricRange(lines, 3, 500, 3.4), null);
  assert.deepEqual(marks.lyricRange([{t: .2}, {t: .7}], 0, -200, 3.4), {startSeconds: 0, endSeconds: .5});
  const half = marks.lyricRange([{t: 1.502}, {t: 2.002}], 0, -600, 3.4);
  assert.ok(Math.abs(half.startSeconds - .902) < 1e-12 && half.endSeconds === 1.402);
  assert.ok(validSegment(half.startSeconds, half.endSeconds, 3.4));
  assert.equal(marks.lyricRange([{t: null}, {t: 1}], 0, 0, 8), null);
  assert.equal(marks.lyricRange([{t: 1}, {t: NaN}], 0, 0, 8), null);
  assert.deepEqual(marks.markers([{startSeconds: 2}], Infinity, 300), []);
});

test('decimal half-second ranges are playable, and actually shorter ranges are rejected', () => {
  for (const a of [.07, .33, .42, 1.14, 12.11]) {
    const b = Number((a + .5).toFixed(2));
    const range = marks.lyricRange([{t: a}, {t: b}], 0, 0, b);
    assert.ok(range && validSegment(range.startSeconds, range.endSeconds, b), String(a));
    assert.ok(Math.abs(range.startSeconds - a) < 1e-12);
    assert.equal(range.endSeconds, b);
    assert.equal(marks.lyricRange([{t: a}], 0, 0, b - .000001), null);
  }
  // Sweep all 201 calibration choices over 24 s of millisecond-spaced cues.
  let invalid = 0;
  for (let ms = 0; ms < 24000; ms++) {
    const cues = [{t: ms / 1000}, {t: (ms + 500) / 1000}];
    for (let offset = -10000; offset <= 10000; offset += 100) {
      if (ms + offset < 0) continue;
      const r = marks.lyricRange(cues, 0, offset, 50);
      if (!r || !validSegment(r.startSeconds, r.endSeconds, 50)
        || Math.abs(r.startSeconds - (ms + offset) / 1000) > 1e-12 || r.endSeconds !== (ms + offset + 500) / 1000) invalid++;
    }
  }
  assert.equal(invalid, 0);
});

// Load the browser code with its real A/B controller and an in-memory profile.
function player() {
  const document = { activeElement: null, createElement: node };
  function node() {
    const events = new Map();
    return {
      style: {}, dataset: {}, children: [], scrollTop: 0, validity: {}, isConnected: true,
      classList: { contains: () => true },
      addEventListener(name, fn) { events.set(name, fn); },
      fire(name, data) { events.get(name)({currentTarget: this, preventDefault() {}, stopPropagation() {}, ...data}); },
      get valueAsNumber() { return this.value ? Number(this.value) : NaN; },
      append(...children) { this.children.push(...children); },
      replaceChildren() { this.children = []; },
      contains() { return false; },
      focus() { document.activeElement = this; },
      select() {}, setAttribute() {}, scrollIntoView() {}
    };
  }
  const nodes = new Map();
  function $(id) {
    if (!nodes.has(id)) nodes.set(id, node());
    return nodes.get(id);
  }
  const state = {current: 0, trackSelectionGeneration: 1, tracks: [
    {id: 'a', contentFingerprint: 'a'.repeat(64)}, {id: 'b', contentFingerprint: 'b'.repeat(64)}
  ], lyrics: [], lyricIndex: -1};
  const writes = [], seeks = [], plays = [];
  let time = 3, next = 0;
  const audio = Object.assign(node(), {duration: 8, paused: true, readyState: 1, hasAttribute: () => true,
    seekable: { length: 1, start: () => 0, end: () => audio.duration }});
  Object.defineProperty(audio, 'currentTime', {configurable: true, get: () => time, set: v => { seeks.push(v); time = v; }});
  const ctx = vm.createContext({
    document, $, $$: () => [], state, audio, clearInterval, performance,
    UiMotion: {content() {}}, MusicSpace: {clock: () => time, duration: () => audio.duration},
    crypto: {randomUUID: () => 'm' + (++next)}, readJson: () => null,
    localStorage: {setItem: (key, data) => writes.push(JSON.parse(data).entries)},
    formatTime: String, toast() {}, setPlaybackIntent() {}, playAudio() { plays.push(time); },
    addEventListener() {}
  });
  ctx.window = ctx;
  for (const file of ['../../../listening-tools', '../../../segment-bookmarks']) {
    vm.runInContext(readFileSync(require.resolve(file), 'utf8'), ctx);
  }
  const {SegmentBookmarks: app, ListeningTools: loops, MusicSpace: space} = ctx;
  loops.selected();
  app.init();
  const edit = () => $('#bookmarkList').children[0].children[2];
  return {app, loops, space, state, audio, document, $, edit, writes, seeks, plays};
}

test('playing from inside a saved range rewinds to A once, outside uses the controller seek', () => {
  for (const startSeconds of [1, 4]) {
    const {app, loops, seeks, plays} = player();
    const mark = app.add({startSeconds, endSeconds: startSeconds + 3});
    assert.equal(app.play(mark, true), true);
    assert.deepEqual(seeks, [startSeconds]);
    assert.deepEqual(plays, [startSeconds]);
    assert.equal(loops.status().enabled, true);
    assert.equal(loops.status().a, startSeconds);
  }
});

test('saving the buffered position uses the audible clock, and editing just the name preserves sub-centiseconds', () => {
  const {space, $, edit, writes} = player();
  space.clock = () => 1.23456;
  $('#bookmarkAddPoint').fire('click');
  assert.equal($('#bookmarkStart').value, '1.23');
  space.clock = () => 6;
  $('#bookmarkEditor').fire('submit');
  assert.equal(writes.at(-1)[0].startSeconds, 1.23456);
  edit().fire('click');
  $('#bookmarkLabel').value = '新名字';
  $('#bookmarkEditor').fire('submit');
  assert.equal(writes.at(-1)[0].startSeconds, 1.23456);
  assert.equal(writes.at(-1)[0].label, '新名字');
});

test('a range ending at the exact media boundary can be renamed and edited to a half second', () => {
  const {app, audio, $, edit, writes} = player();
  audio.duration = 7.998765;
  app.add({startSeconds: 1.0049, endSeconds: audio.duration});
  edit().fire('click');
  $('#bookmarkLabel').value = '收尾';
  $('#bookmarkEditor').fire('submit');
  assert.equal(writes.at(-1)[0].label, '收尾');
  assert.equal(writes.at(-1)[0].startSeconds, 1.0049);
  assert.equal(writes.at(-1)[0].endSeconds, audio.duration);
  edit().fire('click');
  $('#bookmarkStart').value = '0.07';
  $('#bookmarkEnd').value = '0.57';
  $('#bookmarkEditor').fire('submit');
  assert.equal(app.editorOpen(), false);
  assert.ok(app.play(app.list()[0], true));
});

test('Esc, same-track reselection and changed content discard edits without writes or stale seeks', () => {
  const {app, $, state, edit, document, writes, seeks} = player();
  app.add({startSeconds: 1});
  const trigger = edit();
  const old = $('#bookmarkList').children[0].children[0];
  trigger.fire('click');
  $('#bookmarkLabel').value = '未保存';
  $('#bookmarkEditor').fire('keydown', {key: 'Escape', isComposing: true});
  assert.ok(app.editorOpen());
  $('#bookmarkEditor').fire('keydown', {key: 'Escape', keyCode: 229});
  assert.ok(app.editorOpen());
  $('#bookmarkEditor').fire('keydown', {key: 'Escape'});
  assert.equal(document.activeElement, trigger);
  trigger.fire('click');
  state.trackSelectionGeneration++;
  app.selected();
  assert.equal(app.editorOpen(), false);
  old.fire('click');
  assert.deepEqual(seeks, []);
  edit().fire('click');
  state.tracks[0].contentFingerprint = 'd'.repeat(64);
  $('#bookmarkEditor').fire('submit');
  assert.equal(writes.length, 1);
  assert.equal(app.list().length, 0);
  state.tracks[0] = {id: 'moved', contentFingerprint: 'a'.repeat(64)};
  assert.equal(app.list().length, 1);
});

test('a stale A/B selection and unknown duration cannot write to the current track', () => {
  const {loops, app, $, state, audio, writes} = player();
  loops.setSegment(1, 2, 'a');
  state.current = 1;
  state.trackSelectionGeneration++;
  $('#bookmarkSaveAB').fire('click');
  assert.equal(writes.length, 0);
  audio.duration = NaN;
  assert.equal(app.add({startSeconds: 1}), false);
  assert.equal(writes.length, 0);
});

test('new entries derive identity from the selected track, and rejected seeks never start playback', () => {
  const {app, audio, plays} = player();
  const entry = app.add({id: 'old', trackId: 'b', contentFingerprint: 'b'.repeat(64), startSeconds: 2});
  assert.equal(entry.trackId, 'a');
  assert.equal(entry.contentFingerprint, 'a'.repeat(64));
  assert.notEqual(entry.id, 'old');
  Object.defineProperty(audio, 'currentTime', {set() { throw new Error('unavailable'); }});
  assert.equal(app.play(entry, true), false);
  assert.deepEqual(plays, []);
});

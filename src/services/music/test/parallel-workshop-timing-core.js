'use strict';

const assert = require('node:assert/strict');
const { parseLrc, parseYrc, serializeLrc, stamp, undoStamp } = require('../../../lyric-editor-core');

const parse = text => parseLrc(text, { precise: true });
const save = lines => serializeLrc(lines, { precise: true });
const roundTrip = lines => assert.deepEqual(parse(save(lines)), lines);

// An early correction used to put the first word 4e-16 s before the line,
// causing export to discard all word times for the line.
const source = '[00:10.100]<00:10.100>A<00:10.700><00:10.800>B<00:11.120>';
const initial = parse(source);
const shifted = stamp(initial, 0, 1.1);
assert.equal(save(shifted), '[00:01.100]<00:01.100>A<00:01.700><00:01.800>B<00:02.120>');
assert.deepEqual(undoStamp(shifted, 1, initial[0].t), initial);
assert.equal(save(initial), source);
const oldDraft = structuredClone(shifted);
oldDraft[0].words[0].startTime = 1.0999999999999996;
assert.equal(save(oldDraft), save(shifted));
const pending = undoStamp(shifted, 1);
assert.equal(pending[0].t, null);
assert.equal(pending[0].words[1].startTime, .7);
assert.deepEqual(stamp(pending, 0, 10.1), initial);
const carry = stamp(initial, 0, 59.9997);
assert.equal(save(carry), '[01:00.000]<01:00.000>A<01:00.600><01:00.700>B<01:01.020>');
roundTrip(carry);

let lost = 0, drifted = 0;
for (let ms = 0; ms <= 20000; ms++) {
  const [line] = parse(save(stamp(initial, 0, ms / 1000)));
  if (line.words?.length !== 2) lost++;
  else if (line.t !== ms / 1000 || line.words[0].startTime !== line.t ||
    line.words[0].endTime !== (ms + 600) / 1000 || line.words[1].startTime !== (ms + 700) / 1000 ||
    line.words[1].endTime !== (ms + 1020) / 1000) drifted++;
}
assert.deepEqual({lost, drifted}, {lost: 0, drifted: 0});

// Offset applies once to all clocks, including repeated cues, even with a
// byte-order mark, surrounding whitespace, CR endings or a trailing tag.
const repeated = parse('\uFEFF[offset:+317]  \r[00:00.316][00:10.300][01:00.003]<00:00.333>灯<00:00.701>');
assert.deepEqual(repeated, [
  { t: 9.983, text: '灯', words: [{ text: '灯', startTime: 10, endTime: 10.368 }] },
  { t: 59.686, text: '灯', words: [{ text: '灯', startTime: 59.703, endTime: 60.071 }] }
]);
roundTrip(repeated);
const capped = parse('[00:01.000]行\n'.repeat(1001) + '  [offset:-13] ');
assert.equal(capped.length, 1000);
assert.equal(capped[999].t, 1.013);
assert.equal(parseLrc('[offset:17]\n[00:02.345]行')[0].t, 2.32);
assert.equal(serializeLrc([{t:2.349,text:'行'}]), '[00:02.34]行');

// A simultaneous translation must not turn an open-ended final word into
// a zero-duration cue. The next distinct line still bounds the estimate.
const simultaneous = parse('[00:01.000]<00:01.000>左\n[00:01.000]<00:01.000>右\n[00:01.400]下');
assert.equal(simultaneous[0].words[0].endTime, 1.4);
assert.equal(simultaneous[1].words[0].endTime, 1.4);
roundTrip(simultaneous);

// Independent start/end tags can represent overlap without moving either
// word. YRC and enhanced LRC must agree on the ordering of start times.
const yrc = parseYrc('[offset:-7]\r[1000,2000](1000,800,0)雾(1760,1200,0) 𠀀\r[3000,300](3000,300,0)海');
assert.equal(yrc.length, 2);
assert.equal(yrc[0].t, 1.007);
assert.equal(yrc[0].words[0].endTime, 1.807);
assert.equal(yrc[0].words[1].startTime, 1.767);
assert.equal(yrc[1].words[0].endTime, 3.307);
roundTrip(yrc);
roundTrip(stamp(yrc, 0, .001));
assert.deepEqual(parseYrc('[offset:1001]\n[1000,120](1000,120,0)灯'), []);

// Preserve visible text when timestamps or cached word fragments are bad.
assert.deepEqual(parse('[00:01.000]<00:01.400>甲<00:01.200>乙'), [{ t:1, text:'甲乙' }]);
assert.deepEqual(parse('[00:01.000]<00:01.400>甲<00:01.500><00:01.300>乙'), [{ t:1, text:'甲乙' }]);
assert.deepEqual(parse('[00:01.000]甲<' + '9'.repeat(400) + ':01.000>乙'), [{ t:1, text:'甲乙' }]);
assert.equal(save([{ ...initial[0], text:'新字' }]), '[00:10.100]新字');
assert.equal(save([{ t:1, text:'新字', words:[null] }]), '[00:01.000]新字');
assert.equal(save([{ t:1, text:'新字', words:'错误' }]), '[00:01.000]新字');
assert.equal(save([{ t:1, text:'新字', words:[, initial[0].words[1]] }]), '[00:01.000]新字');
console.log('Workshop clocks: 20001 restamps, lost=%d, drifted=%d.', lost, drifted);

// Deterministic stress test across offsets, word gaps/overlaps and long tracks.
// Shift each row five times at sub-millisecond input precision, then undo.
const engine = require('../../../listening-engine');
let seed = 73510397;
const draw = max => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed % max;
};
for (let i = 0; i < 10000; i++) {
  const base = 1000 + draw(36000000), offset = draw(1999) - 999;
  const first = base + draw(200), a = draw(600) + 200, b = draw(400) + 90, c = draw(400) + 90;
  const second = first + a + draw(100) - 50, third = second + b + draw(200) - 80;
  const row = parseYrc('[offset:' + offset + ']\r[' + base + ',5000](' + first + ',' + a +
    ',0)A(' + second + ',' + b + ',0) B(' + third + ',' + c + ',0)C');
  assert.equal(row.length, 1);
  const copy = parse(save(row));
  assert.deepEqual(copy, row);
  if (i < 500) assert.equal(engine.sweepPlan(copy[0], { t:copy[0].t + 5 }).timed, true);
  let moved = row;
  for (let j = 0; j < 5; j++) moved = stamp(moved, 0, draw(360000000) / 10000);
  const restored = parse(save(moved));
  assert.deepEqual(restored, moved);
  assert.deepEqual(undoStamp(restored, 1, row[0].t), row);
}
console.log('Workshop: 10000 YRC/LRC rows, 50000 shifts, 500 playback plans and malformed rows passed.');

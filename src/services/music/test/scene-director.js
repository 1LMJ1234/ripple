'use strict';

const assert = require('node:assert/strict');
const { create, profile, readingMoment } = require('../../../scene-director');

const sung = (t, endTime, text) => ({ t, text, words: [{ startTime: t, endTime, text }] });
const timeline = [sung(3, 4.4, 'The lamp fades.'), sung(12, 13.2, 'The next line')];
const at = (index, time, end = 20) => readingMoment(timeline, index, time, end);
assert.equal(at(-1, 1.3).section, 'prelude');
assert.equal(at(-1, 1.3).space, 1);
assert.equal(at(0, 4.6).section, 'singing');
assert.equal(at(0, 6).space, 1);
assert.equal(at(0, 6).safeCut, true);
assert.equal(at(0, 11.75).space, 0);
assert.equal(at(1, 12).space, 0);
assert.equal(at(1, 16).section, 'outro');
assert.equal(at(1, 19).safeCut, false);
assert.equal(at(0, 6).space, 1, 'seeking backward reconstructs the same composition');
assert.equal(readingMoment([sung(2, 3, 'Short prelude')], -1, 1, 15).space, 0);

const untimed = [{ t: 3, text: 'We waited.' }, { t: 12, text: 'The next line' }, { t: 15, text: 'Another line' }];
assert.equal(readingMoment(untimed, 0, 8, 20).section, 'singing');
assert.equal(readingMoment(untimed, 0, 8, 20).space, 0);
const paragraph = readingMoment(untimed, 1, 12.9, 20);
assert.equal(paragraph.safeCut, true);
assert.equal(paragraph.space, 0);
assert.equal(readingMoment([timeline[0], { t: 3, text: 'Untimed second singer' }, timeline[1]], 1, 8, 20).space, 0);
assert.equal(readingMoment([], -1, 10, 20, true).space, 1);
assert.equal(readingMoment([], -1, 10, 20, false, true).safeCut, true);
assert.equal(readingMoment([], -1, 10, 20).safeCut, false);
const duet = [timeline[0], sung(3, 6.8, 'Still singing'), timeline[1]];
assert.equal(readingMoment(duet, 1, 7.1, 20).safeCut, false);
assert.equal(readingMoment(duet, 1, 9, 20).section, 'singing', 'the latest end leaves too short a gap');

function run(director, start, end, values) {
  const cuts = [];
  for (let time = start; time <= end; time += .25) {
    const flags = values(time);
    const { energy = .16, silent = false, ...input } = flags;
    const next = director.sample({ time, key: 'track', active: true, response: 'follow', safeCut: false,
      ...input, features: { playing: true, slowEnergy: energy, silence: silent ? 1 : 0 } });
    if (next) cuts.push([time, next]);
  }
  return cuts;
}

assert.deepEqual(run(create(), 0, 80, () => ({ safeCut: true })), []);
assert.deepEqual(run(create(), 0, 90, t => ({ energy: t >= 20 && t < 22 ? .52 : .16, safeCut: true })), []);
assert.deepEqual(run(create(), 0, 90, t => ({ energy: t >= 20 ? .05 : .16, silent: t >= 20, safeCut: true })), []);
assert.deepEqual(run(create(), 0, 110, t => ({ energy: t < 22 ? .15 : .46, safeCut: t >= 43 })), [[43, 'surge']]);
assert.deepEqual(run(create(), 0, 110, () => ({ energy: .40, safeCut: true })), [[34, 'surge']]);
assert.deepEqual(run(create(), 0, 23, t => ({ energy: t < 11 ? .16 : .09, response: 'vivid', residence: 20, safeCut: true })),
  [[20, 'quiet']]);
assert.deepEqual(run(create(), 0, 27, t => ({ energy: t < 11 ? .16 : .09, response: 'vivid', residence: 20, contrast: .12, safeCut: true })), []);

const seeking = create();
assert.deepEqual(run(seeking, 0, 33.75, () => ({ energy: .43 })), []);
assert.deepEqual(run(seeking, 900, 928, () => ({ energy: .43, safeCut: true })), []);
assert.deepEqual(run(seeking, 928.25, 960, () => ({ key: 'new selection of the same song', energy: .43, safeCut: true })), []);
assert.equal(profile('quiet').residence, 42);
assert.equal(profile('vivid').residence, 24);
assert.equal(profile('invalid'), profile('follow'));
console.log('[PASS] Director needs sustained media-time contrast, respects reading windows and resets on seeks or new selections');

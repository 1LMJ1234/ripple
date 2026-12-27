'use strict';
// Verify complete cascades on simultaneous, distant peaks. A large treble
// correction must not attenuate the correction of an unrelated bass peak.
const assert = require('node:assert/strict');
const { A, C, make, preflight, round } = require('./parallel-audio-room-signal');
const rate = 48000;
const response = (filters, f) => filters.reduce((sum, b) => sum + A.filterDb(rate, f, b), 0);
function shape(target) {
  // Account for overlap in the test room too, so that 10 dB is the sum.
  const room = A.frequencies.map((frequency, i) => ({frequency, db:target[i], q:1.34}));
  for (let pass = 0; pass < 30; pass++) {
    room.forEach((filter,i) => { filter.db += target[i] - response(room, filter.frequency); });
  }
  return room;
}
const bass = {frequency:160,db:8,q:1.3};
function capture(test, seat) {
  const delay = [44,43.5,44.5][seat], lag = [.5,1.2,-.3][seat];
  const input = make({rate,acoustic:.025,noise:2e-6,balance:.84,lag,delay,
    reflections:[], seed:221+seat, eq:test.eq || []});
  const {mic,options:{frame},peak} = input;
  if (test.drop) {
    for (const [i,start] of frame.start.entries()) {
      const at = start + Math.round(rate * (delay + i%2*lag) / 1000);
      for (let j = 0; j < frame.length; j++) {
        mic[at+j] *= 10 ** (test.drop * Math.max(0, 1 - j / rate / test.time) / 20);
      }
    }
  }
  assert.equal(preflight(input),'');
  return A.analyse(mic, rate, peak);
}
const cases = {
  low10:{eq:shape([10,10,10,10,0,0,0,0,0,0,0,0])},
  tilt:{eq:shape(A.frequencies.map(f => -3*Math.log2(f/1000)))},
  dual10:{eq:[bass,...shape([0,0,0,0,0,0,0,0,10,10,10,0])]},
  dual12:{eq:[bass,...shape([0,0,0,0,0,0,0,0,12,12,12,0])]},
  single:{eq:[bass]},
  slow9:{drop:9,time:.54}, slow12:{drop:12,time:.81},
  realPeak:{eq:[bass],drop:12,time:.54}
};
const rows = [];
for (const [name,test] of Object.entries(cases)) {
  const points = [0,1,2].map(i => capture(test,i));
  for (const n of [1,3]) {
    const r = A.combine(points.slice(0,n));
    const amount = A.proposals(r).neutral.amount;
    const filters = C.plan(r,{amount}).filters;
    let deepest = 0, where = 0;
    for (let f=25; f<16000; f*=1.002) {
      const v = response(filters, f);
      if (v < deepest) { deepest = v; where = f; }
    }
    const row = {name,n,processed:r.processed,amount,deepest:round(deepest),where:round(where),
      bass:round(response(filters,160)),modes:r.resonances.length};
    rows.push(row);
  }
}
console.log(JSON.stringify({rows},null,2));
for (const row of rows) {
  const {name,n,processed,amount,deepest,bass,modes} = row;
  const message = JSON.stringify(row);
  assert.equal(processed,!!cases[name].drop,message);
  const cap = (n === 3 && !processed ? 6 : 4.5) + (modes ? 0 : .3);
  assert.ok(deepest >= -cap*amount/100 - .03,message);
  if (name.startsWith('dual') || name === 'single') assert.ok(bass < (n === 3 ? -5.5 : -4.1),message);
  if (name.startsWith('slow')) assert.ok(deepest > -2,message);
  if (name === 'realPeak') assert.ok(bass < -2.4,message);
}

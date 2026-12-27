'use strict';
// Offline only. Exercise the worklet gate and inspect the *combined* filter
// response on a 1 Hz grid so that a broad cut cannot hide a false notch.
const assert = require('node:assert/strict');
const { A, make, preflight, round, planFor } = require('./parallel-audio-room-signal');

const rate = 32000, acoustic = .013, delay = 80;
const hann = (offset, duration) =>
  .5 + .5 * Math.cos(Math.min(Math.PI, 2 * Math.PI * Math.abs(offset) / duration));

function evaluate(kind, seed, {period, pulseAt=.323, duration=.19, frequency=175, db=0, q=5, drift=0, ratio=1.7}={}) {
  const loop = make({rate, peak:.005, acoustic, delay, lag:.15, balance:.95, seed,
    noise:2.3e-6, drift, reflections:[], eq:db ? [{frequency, db, q}] : []});
  const {mic, options:{frame}, peak} = loop;
  const crossing = delay / 1000 + frame.length / rate * Math.log(frequency / 40) /
    Math.log(Math.min(14500, .43 * rate) / 40);
  const scale = ratio * peak * acoustic;
  for (let i = 0; i < mic.length && kind !== 'resonance'; i++) {
    const t = i / rate, phase = seed * .73;
    const carrier = 2 * Math.PI * frequency * t + phase;
    if (kind === 'rotor') {
      // This pulse train runs on its own clock, not the sweep clock.
      const dt = t - pulseAt;
      if (t > .65) mic[i] += scale * Math.sin(carrier) * hann(dt - period * Math.round(dt / period), duration);
    } else if (kind === 'fan') {
      mic[i] += scale * (.55 + .45 * Math.cos(2 * Math.PI * t * .8)) *
        Math.sin(carrier + .45 * Math.cos(2 * Math.PI * t * .45));
    } else if (i >= frame.main) {
      const s = ((i - frame.main) % frame.slot) / rate, x = s - crossing;
      const gate = Math.max(0, Math.min(1, (s - .05) * 25, (1.18 - s) * 18));
      if (kind === 'burst') mic[i] += scale * Math.sin(carrier) * hann(x, .25);
      if (kind === 'agc') mic[i] *= 1 + ratio * hann(x, .25);
      if (kind === 'sweep') mic[i] += scale * gate * Math.sin(2 * Math.PI * (frequency*s + 100*x*x) + phase);
      if (kind === 'harmonics') mic[i] += scale * gate *
        (Math.sin(carrier) + .42 * Math.sin(2*carrier) + .2 * Math.sin(3*carrier));
    }
  }
  assert.equal(preflight(loop), '', kind + ' pilot ' + seed);
  const point = A.analyse(mic, rate, peak);
  const result = A.combine([point], kind === 'agc');
  const { filters } = planFor(result);
  const change = f => filters.reduce((sum, b) => sum + A.filterDb(rate, f, b), 0);
  let worst = 0;
  for (let hz = 55; hz <= 325; hz++) worst = Math.min(worst, change(hz));
  const timing = kind === 'rotor' ? {period, pulseAt, duration} : {};
  return {kind, seed, ...timing, frequency, drift, ratio, worst:round(worst),
    atPeak:round(change(frequency)), snr:result.snrDb, modes:result.resonances};
}

const rows = [];
for (const period of [.409,.410,.411]) {
  for (const seed of [41,7,193,59]) rows.push(evaluate('rotor', seed, {period, ratio:.95}));
}
// Shift the disturbance through the crossing. Onsets after the direct
// sound can evade a detector that only checks the precursor.
for (const [seed,pulseAt,duration] of [[59,.402,.12],[7,.342,.18],[193,.322,.12]]) {
  rows.push(evaluate('rotor', seed, {period:.41, pulseAt, duration, ratio:.95}));
}
for (const seed of [41,193]) {
  rows.push(evaluate('burst', seed, {ratio:.95}));
  for (const kind of ['burst','harmonics','sweep','fan','agc']) rows.push(evaluate(kind, seed));
}
for (const [frequency,q,db] of [[92,5,8],[176,9,12],[223,9,18],[299,5,8]]) {
  for (const drift of [-85,0,85]) rows.push(evaluate('resonance', 2, {frequency,q,db,drift}));
}

console.log(JSON.stringify(rows, null, 2));
for (const row of rows) {
  const label = JSON.stringify(row);
  if (row.kind === 'resonance') {
    assert.equal(row.modes.length, 1, label);
    assert.ok(Math.abs(row.modes[0].frequency / row.frequency - 1) < .025, label);
    assert.ok(row.atPeak <= -3 && row.worst >= -4.6, label);
  } else {
    assert.equal(row.modes.length, 0, label);
    // A declared AGC path allows conservative broad corrections only.
    assert.ok(row.kind === 'agc' ? row.worst >= -2.2 : row.worst > -1, label);
  }
}

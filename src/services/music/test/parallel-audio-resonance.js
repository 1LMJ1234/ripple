'use strict';
// Offline sweeps through three independently synthesised seats. No playback,
// real input, personal profiles or storage. Run with node, without Electron.
const assert = require('node:assert/strict');
const { A, C, make, measure, db, round, planFor } = require('./parallel-audio-room-signal');

// Evaluate the transfer of each actual biquad, independently of filterDb
// and the twelve displayed bands. Refer to 1 kHz so reducing the volume or
// adding master headroom cannot be mistaken for suppressing a room mode.
function response(rate, filters) {
  const coefficients = filters.filter(f => f.db).map(filter => {
    const w = Math.PI * 2 * filter.frequency / rate, a = 10 ** (filter.db / 40);
    const alpha = Math.sin(w) / (2 * filter.q), b1 = -2 * Math.cos(w);
    return [1 + alpha*a, b1, 1 - alpha*a, 1 + alpha/a, 1 - alpha/a];
  });
  function at(frequency) {
    const w = Math.PI * 2 * frequency / rate;
    const x = Math.cos(w), y = Math.sin(w), u = Math.cos(2*w), v = Math.sin(2*w);
    const power = (c0,c1,c2) => (c0+c1*x+c2*u)**2 + (c1*y+c2*v)**2;
    return coefficients.reduce((s,[b0,b1,b2,a0,a2]) =>
      s + 10*Math.log10(power(b0,b1,b2) / power(a0,b1,a2)), 0);
  }
  const ref = at(1000);
  return frequency => at(frequency) - ref;
}

// DFT the original and compensated time-domain sweeps in a separate clean
// recapture. Use off-grid frequencies, not the displayed calibration trace.
function recapture(options, plan, f) {
  function read(compensate) {
    const capture = make({...options, compensate, noise:0, hum:[], fan:0});
    const {mic, rate, options:{frame}} = capture;
    function magnitude(freq) {
      const w = Math.PI * 2 * freq / rate;
      let re=0, im=0;
      for (let i=0; i<frame.slot; i++) {
        const x=mic[frame.start[0]+i];
        re += x*Math.cos(w*i);
        im += x*Math.sin(w*i);
      }
      return db(Math.hypot(re,im));
    }
    return magnitude(f) - magnitude(1000);
  }
  return read(plan) - read(null);
}
const mode = (frequency, q=8, db=8) => ({frequency, q, db});
const clean = {rate:48000, noise:1e-7, acoustic:.024, reflections:[], balance:1};
const seat = (i,eq,extra={}) => ({...clean, delay:[46,48,47][i], lag:[.5,-.31,1.35][i], seed:77+i, eq, ...extra});
const group = (f,q=8,levels=[8,8,8],extra={}) => levels.map((v,i) => seat(i,v?[mode(f,q,v)]:[],extra));
const cache = new Map();
function point(options) {
  const key = JSON.stringify(options);
  if (!cache.has(key)) {
    const {pre,error,point} = measure(options);
    assert.equal(pre, '', key);
    assert.equal(error, '', key);
    cache.set(key,point);
  }
  return cache.get(key);
}
function calibrate(seats,processed=false) {
  const r = A.combine(seats.map(point),processed);
  const p = planFor(r);
  assert.ok(p.filters.every(f => [f.frequency,f.db,f.q].every(Number.isFinite) && f.q>0));
  assert.ok(C.plan(r,{amount:0}).filters.every(f => !f.db), 'zero strength');
  return {p, at:response(r.rate,p.filters), snr:r.snrDb};
}

// Sample at intervals of one Hz, including the regions between the display
// bands. Report negative spill into bass that has <1 dB of peak energy.
function evaluate(seats, f, processed=false) {
  const {p,at,snr} = calibrate(seats,processed);
  const measured = recapture(seats[0],p,f);
  assert.ok(Math.abs(measured-at(f))<.03, [f,measured,at(f)].join(' '));
  let dip=0, position=null, spill=0, boost=0;
  const room = seats.map(s=>response(s.rate,[...s.eq,...(s.channelEq?.[0]||[])]));
  for (let hz=55; hz<=330; hz++) {
    const correction=at(hz);
    if (correction < dip) {dip=correction;position=hz;}
    if (room.some(r=>r(hz)<1)) spill=Math.min(spill, correction);
    boost=Math.max(boost,correction);
  }
  return {snr,change:round(at(f)),recaptured:round(measured),dip:round(dip),position,
    spill:round(spill),boost:round(boost),remainingLeft:room.map(r=>round(r(f)+at(f)))};
}

function run() {
  const common = {};
  for (const f of [79,100,126,160,200,250]) {
    const seats = group(f);
    common[f] = {quick:evaluate(seats.slice(0,1),f), professional:evaluate(seats,f)};
  }
  const varying = {
    softer: evaluate(group(126,4,[8,7,6]),126),
    shifted: evaluate([126,123,128].map((f,i)=>seat(i,[mode(f,5,[8,6,7][i])])),126),
    quiet: evaluate(group(126,5,[8,7,8],{noise:1e-5,acoustic:.008}),126),
    at44: evaluate(group(126,8,[8,8,8],{rate:44100}),126),
    at96: evaluate(group(126,8,[8,8,8],{rate:96000}),126)
  };
  const protect = {
    flat: evaluate(group(126,8,[0,0,0]),126),
    oneSeat: evaluate(group(126,8,[8,0,0]),126),
    flatCentre: evaluate(group(126,8,[0,8,8]),126),
    flatSide: evaluate(group(126,8,[8,8,0]),126),
    opposite: evaluate(group(126,8,[8,-8,8]),126),
    oneSpeaker: evaluate(group(126,8,[0,0,0],{channelEq:[[mode(126)],[]]}),126),
    hum: evaluate(group(126,8,[0,0,0],{hum:[[126,.00012,.6]]}),126),
    processed: evaluate(group(126),126,true)
  };
  const dual = [0,1,2].map(i=>seat(i,[mode(79,6),mode(200,6)]));
  const paired = [79,200].map(f=>evaluate(dual,f));
  console.log(JSON.stringify({captures:cache.size,common,varying,protect,paired},null,2));
  for (const f of [79,126,200]) {
    const {quick,professional} = common[f];
    assert.ok(quick.change<=-1, 'missed quick peak at '+f);
    assert.ok(professional.change<=-2, 'missed three-seat peak at '+f);
    assert.ok(professional.spill>=-1.7, 'collateral cut at '+f);
  }
  for (const f of [100,160,250]) {
    assert.ok(common[f].professional.change<=-2, 'lost centre-band attenuation at '+f);
    assert.ok(common[f].professional.spill>=-1.7, 'wide cut under a narrow resonance at '+f);
  }
  for (const key of ['softer','shifted','at44','at96']) assert.ok(varying[key].change<=-1, key);
  for (const [key,value] of Object.entries(protect)) {
    assert.ok(value.dip>=-.9,key+' caused a false cut');
    assert.ok(value.boost<=1.5,key+' caused a false boost');
  }
  for(const pair of paired) assert.ok(pair.change<=-1, 'two separated modes');
}
run();

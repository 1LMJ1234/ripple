'use strict';
// Run directly in Node. The unknown gain is applied to the complete analogue
// input (including ambient noise), before any optional 16-bit quantisation.
const assert = require('node:assert/strict');
const {A, make, preflight, round, planFor} = require('./parallel-audio-room-signal');

const seats = new Map();
function capture({name, seed=7, rate=32000, ratio=0, noise=2.3e-6, tone=0, peakHz=0,
  pulseCount=0, pcm=false, acoustic=.013, delay=80, lag=.15, transient=0, balance=.95, hiddenAfterPilot=false, dispersive=false}) {
  const loop = make({rate, peak:.005, acoustic, delay, lag, balance, seed, noise,
    reflections:[], eq:peakHz ? [{frequency:peakHz, db:8, q:7}] : []});
  const {mic, options:{frame}, peak} = loop;
  // A first-order all-pass creates group delay that varies with frequency.
  // Its direct onset has opposite polarity but the magnitude stays flat.
  if (dispersive) {
    const k = Math.tan(Math.PI*160/rate), a = (k-1)/(k+1);
    let previous=0, filtered=0;
    for (let i=0; i<mic.length; i++) {
      const x=mic[i];
      filtered = a*x + previous - a*filtered;
      previous=x;
      mic[i]=filtered;
    }
  }
  let envelope=0, gain=0;
  for (let i=0; i<mic.length; i++) {
    const time = i/rate;
    if (transient) {
      const offset = (i-frame.head)/rate-delay/1000-.17;
      const hann = .5+.5*Math.cos(2*Math.PI*offset/.08);
      if (Math.abs(offset)<.04) mic[i] += .00022*Math.sin(2*Math.PI*transient*time)*hann;
    }
    if (tone) mic[i] += tone * Math.sin(2*Math.PI*9350*time + seed);
    if (pulseCount && i >= frame.main) {
      const pass = Math.floor((i-frame.main)/frame.slot);
      const s = ((i-frame.main)%frame.slot)/rate - delay/1000;
      // High-frequency noise at the start of some sweeps, independently
      // of the gain. One noisy side or three noisy passes are not AGC.
      if (pass < pulseCount && s > .025 && s < .155) {
        const fade = Math.sin(Math.PI * (s-.025)/.13) ** 2;
        mic[i] += 4e-5 * fade * Math.sin(2*Math.PI*(9360*s+900*s*s)+seed);
      }
    }
    if (ratio) {
      envelope += (mic[i]**2-envelope)/(rate*.009);
      const target = Math.min(ratio, .6*peak*acoustic / Math.sqrt(Math.max(1e-20,envelope)));
      gain += (target-gain)/(rate*(gain > 1 ? .14 : .06));
      if (!hiddenAfterPilot || i>=frame.main) mic[i] *= gain;
    }
    if (pcm) mic[i] = Math.round(mic[i]*32768)/32768;
  }
  // Diagnostic only, measured at known simulated times. The product receives
  // only samples, rate and output peak, never these ratios or the true delay.
  function highBand(start, seconds) {
    const a = Math.round(start + rate*(delay/1000+seconds)), n = Math.round(rate*.1);
    let sum = 0;
    for(let i=a; i<a+n; i++) sum += (mic[i]-4*mic[i-1]+6*mic[i-2]-4*mic[i-3]+mic[i-4])**2;
    return Math.sqrt(sum/n);
  }
  const changes = frame.start.map(s => round(20*Math.log10(
    Math.max(1e-14,highBand(s,.04)) / Math.max(1e-14,highBand(s,.45)))));
  const pre = preflight(loop);
  const point = A.analyse(mic, rate, peak);
  if (name === 'normal' && seed === 7 && !ratio) seats.set('flat',point);
  if (name === 'normal' && seed === 7 && ratio === 5) seats.set('gain',point);
  if (name === 'tone' && seed === 7 && !ratio) seats.set('tone',point);
  const result = A.combine([point], false);
  const plan = planFor(result);
  const at = hz => plan.filters.reduce((sum,b) => sum + A.filterDb(rate,hz,b),0);
  let worst=0;
  for(let f=55; f<=325; f++) worst=Math.min(worst,at(f));
  return {name, seed, rate, ratio, peakHz, pre, changes, processed:result.processed,
    worst:round(worst), atPeak:peakHz ? round(at(peakHz)) : null, modes:result.resonances,
    snr:result.snrDb, trim:result.trim, delay:result.delay};
}

const cases = [];
for (const seed of [7,193]) {
  const rate = seed === 7 ? 32000 : 48000;
  for (const ratio of [0,5,10]) {
    cases.push({name:'normal',seed,rate,ratio});
    cases.push({name:'quiet',seed,rate,ratio,noise:0});
    cases.push({name:'tone',seed,rate,ratio,noise:0,tone:3e-6});
    cases.push({name:'resonance',seed,rate,ratio,peakHz:seed===7?92:223});
    cases.push({name:'pcm',seed,rate,ratio,noise:0,pcm:true,acoustic:.021});
  }
  for (const pulseCount of [1,3]) cases.push({name:'pulse'+pulseCount,seed,rate,pulseCount,peakHz:176});
  cases.push({name:'faint',seed,rate,noise:1.5e-7,acoustic:.002,peakHz:176});
  const common = {seed, rate};
  // A single external beep raises the full pilot RMS but leaves the
  // rest of its sweep unchanged. The real 176 Hz peak must be retained.
  for (const transient of [880,9350]) {
    cases.push({...common,name:'pilotBeep'+transient,transient,peakHz:176});
  }
  cases.push({...common,name:'phase',balance:-.87,lag:.38,peakHz:176});
  cases.push({...common,name:'lag',lag:2.41,peakHz:176});
  cases.push({...common,name:'group',dispersive:true,peakHz:176});
  cases.push({...common,name:'noisy',noise:1.8e-5,acoustic:.008});
  cases.push({...common,name:'floor',noise:1.7e-5,acoustic:.004});
  cases.push({...common,name:'tiny',noise:2e-7,acoustic:.0016,peakHz:176});
  // Keep the pilot unmodified to exercise the hidden-gain detector
  // separately from any pilot-to-main comparison.
  cases.push({...common,name:'afterPilot',hiddenAfterPilot:true,ratio:5});
}

const rows = cases.map(capture);
// Just one affected seat should protect all three positions.
const pro = A.combine([seats.get('flat'),seats.get('gain'),seats.get('tone')],false);
const declared = A.combine([seats.get('flat')],true);
console.log(JSON.stringify({rows, pro:{processed:pro.processed,trim:pro.trim,delay:pro.delay,
  timing:pro.timing,modes:pro.resonances}, declared:declared.processed}, null, 2));

for(const row of rows) {
  const label = JSON.stringify(row);
  assert.equal(row.pre,'',label);
  assert.ok(Number.isFinite(row.worst),label);
  if (!row.ratio) {
    assert.equal(row.processed,false,label);
    if (row.peakHz) {
      assert.ok(row.modes.some(m => Math.abs(m.frequency/row.peakHz-1)<.025),label);
      assert.ok(row.atPeak < -2.5,label);
    } else {
      assert.equal(row.modes.length,0,label);
      assert.ok(row.worst > -1,label);
    }
  } else {
    assert.equal(row.processed,true,label);
    assert.equal(row.modes.length,0,label);
    assert.ok([...row.trim,...row.delay].every(x=>x===0),label);
    if (!row.peakHz) assert.ok(row.worst >= -2.2,label);
  }
}
assert.equal(pro.processed,true);
assert.equal(pro.timing,false);
assert.ok([...pro.trim,...pro.delay].every(x=>x===0));
assert.equal(pro.resonances.length,0);
assert.equal(declared.processed,true);

'use strict';
// Independent input perturbations. No browser, microphone, device or persistence.
const assert = require('node:assert/strict');
const {A,make,preflight,round,planFor} = require('./parallel-audio-room-signal');

function sample(test,rate,compensate=null) {
  const probe = !test.startsWith('absent');
  const weak = test === 'soft';
  const processed = test === 'agc';
  const seed = 721;
  const data = make({
    seed, rate, peak:.225 * 10**(-36/20),
    acoustic:!probe ? 0 : weak ? .0015 : .0104,
    noise:weak ? 2e-7 : processed ? 3.5e-6 : 4.7e-6,
    agc:processed ? .28 : 0, delay:131.57, lag:-.4, balance:.92,
    eq:test === 'peak' ? [{frequency:250,db:7,q:1.33}] : [],
    reflections:[], compensate
  });
  const {mic,options:{frame}} = data;
  let state = seed, prior = 0, low = 0;
  for (let i=0; i<mic.length; i++) {
    state = Math.imul(state,22695477)+1|0;
    const t = i/rate, w = 2*Math.PI*t, x = state/2147483648;
    const level = .35+.6*Math.sin(3*t)**2;
    low = low*.973+x*.027;
    switch (test) {
      case 'dc': mic[i] += .00042; break;
      case 'step': if (i>=frame.main) mic[i] += .00042; break;
      case 'lateTone': if(i>=frame.main) mic[i] += .000125*Math.sin(160*w); break;
      case 'fan': case 'absentFan':
        mic[i] += level*(low*.00013+Math.sin(135*w+1.5*Math.sin(9*t))*.000034);
        break;
      case 'peak': case 'rustle': case 'absentRustle':
        mic[i] += .00004*(x-prior)*(Math.sin(4*t)>.9?1:.12);
        break;
      case 'whistle': case 'absentWhistle':
        mic[i] += .00004*Math.sin(1010*w+.3*Math.sin(10*t))*level;
        break;
    }
    prior = x;
  }
  const pre = preflight(data);
  if (!probe) return {pre};
  try {
    const point = A.analyse(mic,rate,data.peak);
    const r = A.combine([point],processed);
    const plan = planFor(r);
    const i = A.frequencies.indexOf(250);
    const brief = {pre,snr:r.snrDb,delay:r.offsetMs,lr:r.offsetDb};
    if (test === 'lateTone') brief.falseCut = plan.filters.find(f=>f.frequency===160)?.db;
    if (processed) {
      const pro = A.combine([point,point,point],true);
      brief.trim = pro.trim;
      brief.timing = pro.timing;
    }
    if (test === 'peak') {
      brief.hump = r.measured[i];
      if (!compensate) brief.retested = sample(test,rate,plan).hump;
    }
    return brief;
  } catch (error) {
    if (error.code === 'ERR_ASSERTION') throw error;
    return {pre,error:error.message};
  }
}

const tests = ['base','soft','dc','step','lateTone','agc','fan','rustle','whistle','peak',
  'absentFan','absentRustle','absentWhistle'];
const results = {};
for (const rate of [24000,32000,44100,48000,88200,96000]) {
  const group = results[rate] = {};
  for (const test of tests) group[test] = sample(test,rate);
}
console.log(JSON.stringify(results,null,2));
for (const [rate,group] of Object.entries(results)) {
  for (const [name,row] of Object.entries(group)) {
    const context = rate+' Hz '+name+' '+JSON.stringify(row);
    if (name.startsWith('absent')) {
      assert.equal(row.pre,'weak',context);
      continue;
    }
    assert.ok(!row.pre && !row.error,context);
    assert.ok(Math.abs(row.delay-.4)<.06,context);
    if(name==='agc') {
      // AGC can change the apparent stereo level, never set delay or trim.
      assert.ok(!row.timing && row.trim.every(x=>x===0),context);
    } else {
      assert.ok(Math.abs(row.lr-.72)<.5,context);
    }
    if (name==='dc'||name==='step') assert.ok(Math.abs(row.snr-group.base.snr)<.5,context);
    if (name==='lateTone') assert.ok(row.falseCut===0 && row.snr<18,context);
    if (name==='peak') assert.ok(row.hump - row.retested > 1.5,context);
  }
}

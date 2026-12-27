'use strict';
const assert = require('node:assert/strict');
const {A,round,measure,planFor} = require('./parallel-audio-room-signal');
const hum50 = [[50.15,.000118],[100.3,.000079,.4],[150.45,.000037,.75]];
const hum60 = [[60,.000126],[120,.000055],[180,.000034,.7]];
const clean = {noise:1e-7,acoustic:.07};
const cases = {
  quiet:{}, veryQuiet:{acoustic:.003}, still:{acoustic:.002,noise:1e-6},
  fan:{fan:.00011}, air:{fan:.000049,acoustic:.005,delay:216},
  fanHum:{fan:.000053,hum:hum50}, hum50:{hum:hum50}, hum60:{hum:hum60},
  amplified:{acoustic:.018,hum:hum60}, tone:{hum:[[1000,.00014]]},
  fanAt160:{hum:[[160,.00014]],eq:[]}, humFlat:{hum:hum50,eq:[]},
  far:{delay:366,lag:1.13,acoustic:.005}, fanFar:{fan:.00006,delay:365,lag:1.15,acoustic:.005},
  agc:{inputCut:145,inputRoll:6000,agc:.14,acoustic:.008}, laptop:{inputCut:175,inputRoll:5500,acoustic:.006},
  echo:{reflections:[[4.5,-.4],[12,.6],[24,.22],[43,-.15]],noise:.000017},
  drift:{drift:60,noise:.000015}, clock:{drift:-100,delay:70,noise:.000015},
  light16:{dither16:true,acoustic:.004}, quiet16:{dither16:true,acoustic:.004,noise:1e-6},
  inverted:{balance:-.78,lag:0}, noPhase:{balance:-1,lag:0},
  white:{acoustic:.005,noise:.000022}, highWhite:{acoustic:.003,noise:.000021},
  fanLow:{acoustic:.004,noise:.000008,fan:.00004,hum:hum60},
  room44:{rate:44100,hum:hum50,delay:175,acoustic:.006}, room96:{rate:96000,hum:hum60,acoustic:.006},
  lightPreset:{peak:.4*10**(-42/20),acoustic:.008,fan:.000033}
};
function report(args) {
  const {pre,error,result:r} = measure(args);
  if (!r) return {pre,error};
  const plan = planFor(r);
  // Evaluate the entire cascade. A narrow section can replace the displayed
  // 160 Hz section even when its individual gain becomes exactly zero.
  const change = hz => plan.filters.reduce((v, filter) => v + A.filterDb(r.rate, hz, filter), 0);
  return {pre,error,snr:r.snrDb,Lr:r.offsetMs,db:r.offsetDb,band:r.measured[2],cut:round(change(160)-change(1000)),
    skip:r.unstable.map((x,i)=>x ? A.frequencies[i] : 0).filter(Boolean),
    audible:plan.filters.filter(f=>Math.abs(f.db)>.16).map(f=>[f.frequency,round(f.db)])};
}
function run() {
  const scenarios = Object.fromEntries(Object.entries(cases).map(([k,args])=>[k,report(args)]));
  const invalid = {};
  for (const fault of ['missingPilot','pilotOnly','missingRepeat','oneSpeaker','moved','gate','outlier','click','tone']) {
    const acoustic = ['click','tone'].includes(fault) ? 0 : .025;
    invalid[fault] = report({acoustic,fault});
  }
  for (const [name,params] of Object.entries({
    noise:{noise:.000030},hum:{hum:hum60},fan:{fan:.000118},chord:{hum:[[391,.0001],[812,.0001],[1569,.0001]]},
    belowNoise:{acoustic:.0001},belowFloor:{acoustic:.00012,noise:1e-8}
  })) invalid[name] = report({acoustic:0,...params});
  const accepted = Object.values(scenarios).filter(s=>!s.pre&&!s.error);
  const totals = {accepted:accepted.length,total:Object.keys(scenarios).length,
    useful:accepted.filter(s=>s.cut<=-1).length,invalidAccepted:Object.values(invalid).filter(s=>!s.pre&&!s.error).length};
  const retest = {};
  for (const name of ['veryQuiet','hum50','hum60','white','light16','tone','room44','room96']) {
    const input = cases[name], first = measure(input);
    assert.ok(!first.pre && !first.error, name);
    const independent = measure({...input,seed:438,compensate:planFor(first.result)});
    retest[name] = {before:first.result.measured[2],after:independent.result?.measured[2],
      pre:independent.pre,error:independent.error};
  }
  console.log(JSON.stringify({scenarios,invalid,totals,retest},null,2));
  for (const row of Object.values(invalid)) assert.ok(row.pre || row.error);
  assert.ok(totals.accepted >= 22);
  for (const name of ['humFlat','fanAt160']) assert.ok(!scenarios[name].pre && Math.abs(scenarios[name].cut)<.5);
  for (const name of ['clock','drift']) assert.ok(Math.abs(scenarios[name].Lr+.75)<.05);
  for (const [name, row] of Object.entries(retest)) {
    assert.ok(!row.pre && !row.error && row.after < row.before-1.8, name+' '+JSON.stringify(row));
  }
}
if (require.main === module) run();
module.exports={cases,clean,hum50,hum60,report};

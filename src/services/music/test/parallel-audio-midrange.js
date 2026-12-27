'use strict';
// Synthetic sweeps for two independently reflected speakers, two passes
// per seat. All samples and profiles stay in memory. The reported response
// excludes trim and master gain so attenuation alone never counts as EQ.
const assert = require('node:assert/strict');
const {A,C,make,preflight,planFor,round} = require('./parallel-audio-room-signal');
const centers=[500,800,1250,2000];
const rate=48000;
function reflections(kind,i,c,spacing=4) {
  const x=[0,-.57,.6][i]*(c?-1:1);
  if(kind==='flat')return [];
  if(kind==='asymmetric')return [[6.8+x+c*.64,.17+.02*c],[13.6-x+1.15*c,-.11],[28+x*1.8,.07]];
  if(kind==='comb')return [[4.5+x+.38*c,.51],[8.4-x-.16*c,-.39],[16.25+x*1.6,.22],[31-x*.84,-.13]];
  if(kind==='desk')return [[1.25+x*.042+c*.028,.77],[2.5+x*.084+c*.056,.42],[4.8+x*.71+c*.61,-.12]];
  if(kind==='wall') {
    // Three coherent early returns. A small path change shifts their
    // comb peaks even though no speaker EQ was injected in this scene.
    const step=spacing+x*.1+c*.04;
    return [[step,.79],[2*step,.56],[3*step,.36]];
  }
  if(kind==='floor')return [[2+x*.042+c*.05,.68],[4+x*.08+c*.1,.36],[5.4+x,.11]];
  throw Error(kind);
}
function makeSeat({kind='asymmetric',f=0,policy='both',q=8,gain=8,spacing},i,c) {
  const active=policy==='left'?c===0:policy==='two'?i!==2:policy==='sides'?i!==0:true;
  const frequency=policy==='shift' ? f*[1,.82,1.24][i] : f;
  const eq=active&&f?[{frequency,q,db:gain}]:[];
  return {rate,eq,reflections:reflections(kind,i,c,spacing),acoustic:policy==='quiet' ? .007 : .028,
    noise:policy==='quiet'?1e-5:2.5e-6,seed:330+i,delay:[46,45.6,46.4][i],
    balance:[.84,.76,.92][i],lag:[.55,1.36,-.28][i]};
}
function take(options,i) {
  const L=makeSeat(options,i,0), R=makeSeat(options,i,1);
  const first=make(L), other=make(R), {frame}=first.options;
  // The simulator takes one path per capture. Construct the second path
  // from its actual sweep slots. Preserve the pilot and both repetitions.
  for(let k=1;k<4;k++) {
    const start=frame.start[k], right=k%2;
    if(options.policy==='once'&&k>=2) {
      const next=make({...(right?R:L),eq:[]});
      first.mic.set(next.mic.subarray(start,start+frame.slot),start);
    } else if(right) first.mic.set(other.mic.subarray(start,start+frame.slot),start);
  }
  assert.equal(preflight(first),'');
  return A.analyse(first.mic,rate,first.peak);
}
const cache=new Map();
function run(options,mode='pro') {
  const key=JSON.stringify(options);
  if(!cache.has(key))cache.set(key,[0,1,2].map(i=>take(options,i)));
  const rows=cache.get(key);
  const result=A.combine(mode==='quick'?rows.slice(0,1):rows,mode==='processed');
  const settings=planFor(result);
  assert.ok(C.plan(result,{amount:0}).filters.every(f=>!f.db),'zero strength');
  const {filters}=settings;
  const narrow=filters.filter(b=>b.frequency>315&&b.q>2&&b.db<-.01);
  const response=f=>filters.reduce((s,b)=>s+A.filterDb(rate,f,b),0);
  const f=options.f;
  let deepest=0,loc=0;
  for(let hz=316;hz<=3500;hz+=2){const d=response(hz); if(d<deepest){deepest=d;loc=hz;}}
  const candidates=result.resonances.filter(p=>p.frequency>315);
  return {...options,mode,snr:result.snrDb,reflectionDb:result.reflectionDb,lateRatio:result.lateRatio,
    candidates,at:f?round(response(f)):null,deepest:round(deepest),loc,narrow};
}

const clean=centers.map(f=>run({kind:'flat',f}));
const reflected=centers.map(f=>run({kind:'asymmetric',f}));
const heavy=centers.map(f=>run({kind:'comb',f}));
const interference=['flat','asymmetric','comb','floor','desk','wall'].map(kind=>run({kind,f:0}));
// Vary wall spacing independently of the 4 ms case above. Check that
// the simulated captures still contain a strong, repeatable early return.
const strongWalls=[2.8,3.7,5.1,7.2].map(spacing=>run({kind:'wall',f:0,spacing}));
const protectedCases=[
  ...['left','two','sides','shift','once','quiet'].map(policy=>run({kind:'asymmetric',f:1250,policy})),
  ...['quick','processed'].map(mode=>run({kind:'asymmetric',f:1250},mode))
];
// A modest peak can fall below the narrow-cut threshold but sit directly
// between two broad bands that would otherwise ask for a boost.
const bass=run({kind:'flat',f:79,q:7,gain:4});
console.log(JSON.stringify({captures:cache.size*3,clean,reflected,heavy,interference,strongWalls,protectedCases,bass},null,2));
for (const row of [...clean,...reflected,...heavy,...interference,...strongWalls,...protectedCases]) {
  assert.ok(row.narrow.every(p=>p.db>=-2.501 && p.frequency<=3500),'midrange safety cap');
}
for (const row of [...clean,...reflected]) {
  assert.ok(row.at<=-1 && row.narrow.some(p=>Math.abs(Math.log2(p.frequency/row.f))<.08),
    'missed shared peak at '+row.f);
}
assert.ok(bass.at<=.05,'79 Hz positive peak boosted by '+bass.at+' dB');
for (const row of [...interference,...strongWalls,...protectedCases]) {
  if(row.kind==='wall') {
    assert.ok(Number.isFinite(row.reflectionDb) && row.reflectionDb>-4 && row.lateRatio>.4,
      'missing strong early reflections '+JSON.stringify(row));
  }
  assert.equal(row.candidates.length,0,JSON.stringify(row));
  assert.equal(row.narrow.length,0,JSON.stringify(row));
}

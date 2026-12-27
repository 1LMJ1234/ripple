'use strict';
// Signal -> optional correction -> synthetic speakers + room -> worklet -> analyser.
// No access to navigator, a sound card, personal music, localStorage or the network.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict');
const A=require('../../../room-acoustics'),C=require('../../../room-correction');
const code=fs.readFileSync(path.join(__dirname,'../../../room-capture-worklet.js'),'utf8');
const round=x=>Math.round(x*100)/100;
function filter(x,rate,frequency,db,q){
  if(!db)return;
  const w=2*Math.PI*frequency/rate,alpha=Math.sin(w)/(2*q),a=10**(db/40);
  const b0=1+alpha*a,b1=-2*Math.cos(w),b2=1-alpha*a,a0=1+alpha/a,a2=1-alpha/a;
  let x1=0,x2=0,y1=0,y2=0;
  for(let i=0;i<x.length;i++){
    const y=(b0*x[i]+b1*x1+b2*x2-b1*y1-a2*y2)/a0;
    x2=x1;x1=x[i];y2=y1;y1=y;x[i]=y;
  }
}
function signal({rate=48000,gain=.04,noise=.00002,delay=42,gap=.75,right=.76,echo=.18,
  frequency=160,bump=8,peak=.4*10**(-36/20),seed=23,correction=null,hum=0,pilot=true,invalid='',steady=0}={}){
  const options=A.signal(rate,peak),{frame:f,chirp}=options;
  const mic=new Float32Array(f.total);
  for(let i=0;i<mic.length;i++){
    seed=Math.imul(1664525,seed)+1013904223|0;
    mic[i]=noise*seed/2147483648+hum*Math.sin(2*Math.PI*i*60/rate);
    if(i>=f.head)mic[i]+=steady*Math.sin(2*Math.PI*i*860/rate);
  }
  for(const channel of [0,1]){
    const offset=Math.round(rate*(delay+channel*gap+(correction?.delay[channel]||0))/1000);
    const ratio=gain*(channel?right:1)*10**((correction?.trim[channel]||0)/20);
    function inject(wave,starts,level){
      const x=wave.slice();
      for(const band of correction?.filters||[])filter(x,rate,band.frequency,band.db,band.q);
      filter(x,rate,frequency,bump,1.3);
      for(const pos of starts)for(let i=0;i<x.length;i++){
        const at=pos+i+offset;
        mic[at]+=x[i]*ratio*level;
        mic[at+Math.round(rate*.012)]+=x[i]*ratio*level*echo;
      }
    }
    if(pilot)inject(options.pilot,[f.head],.5);
    inject(chirp,[f.start[channel],f.start[channel+2]],1);
  }
  if(invalid==='clip')mic[f.main+18]=.98;
  if(invalid==='nan')mic[f.head+45]=NaN;
  return {options,mic,rate,peak};
}
const install=vm.compileFunction(code,['AudioWorkletProcessor','registerProcessor','sampleRate']);
function worklet({options,mic,rate},invalid){
  let Probe,answer;
  class Base {port={postMessage(d){if(d.type!=='progress')answer=d;}};}
  install(Base,(_,p)=>{Probe=p;},rate);
  const w=new Probe({processorOptions:options});
  const left=new Float32Array(128),right=left.slice(),input=left.slice(),out=[[left,right]],ins=[[input]];
  const f=options.frame;
  for(let at=0;at<f.total;at+=128){
    input.fill(0);left.fill(0);right.fill(0);input.set(mic.subarray(at,at+128));
    if(invalid==='cancel' && at>f.head){w.port.onmessage({data:'stop'});assert.equal(w.samples.some(Boolean),false);return 'cancelled';}
    const running=w.process(invalid==='drop'&&at>f.head?[[]]:ins,out);
    for(let i=0;i<128;i++){
      const p=at+i;
      if(p<f.head||p>=f.head+f.check&&p<f.main)assert.ok(!left[i]&&!right[i]);
      if(p>=f.main&&p<f.total){
        const k=Math.floor((p-f.main)/f.slot);
        assert.equal(k%2?left[i]:right[i],0,'input must not reach the output');
        if(running)assert.equal((k%2?right[i]:left[i])||0,options.chirp[p-f.start[k]]||0);
      }
    }
    if(!running)break;
  }
  if(answer?.code){assert.equal(w.samples.some(Boolean),false);return answer.code;}
  assert.ok(answer?.samples);return answer.samples;
}
function take(options){
  try{
    const fixture=signal(options),samples=worklet(fixture,options.invalid);
    if(typeof samples==='string')return 'pre:'+samples;
    return A.analyse(samples,fixture.rate,fixture.peak);
  }catch(error){if(error.code==='ERR_ASSERTION')throw error;return 'analysis:'+error.message;}
}
const clean=p=>typeof p==='string'?p:{lr:p.offsetMs,db:p.offsetDb,reflection:p.channels[0].reflectionMs,
  snr:Math.min(...p.channels.map(ch=>ch.snr)),bump:A.combine([p]).measured[2]};
const levels=[.06,.04,.025,.02,.015,.01,.008,.006,.004,.002,.001];
const weak=levels.map(gain=>[gain,clean(take({gain}))]);
const rates=[22050,44100,48000,96000,192000].map(rate=>[rate,clean(take({rate,gain:.012,delay:276}))]);
const invalid={};
for(const [id,options] of Object.entries({silence:{gain:0,noise:0},noise:{noise:.08},onlyNoise:{gain:0},
  tone:{gain:0,steady:.0005},noPilot:{pilot:false},clip:{invalid:'clip'},nonfinite:{invalid:'nan'},
  missing:{invalid:'drop'},cancel:{invalid:'cancel'},oneSide:{right:0},farBelowNoise:{gain:.0005},
  stale:{gain:.03,gap:11}}))invalid[id]=clean(take(options));
function check(positions){
  const before=A.combine(positions.map(take)),settings=A.proposals(before).neutral;
  const plan=C.plan(before,{amount:settings.amount});
  const after=A.combine([take({...positions[0],correction:plan,seed:755})]);
  return {gain:positions[0].gain,points:positions.length,start:before.measured[2],filterDb:plan.filters[2].db,
    end:after.measured[2],offsetBefore:[before.offsetMs,before.offsetDb],offsetAfter:[after.offsetMs,after.offsetDb],
    adjacent:[1,3,4,5,6].map(i=>[A.frequencies[i],before.measured[i],after.measured[i]])};
}
const correction=[];
for(const gain of [.06,.012]){
  for(const group of [[{}],[{},{gap:.35,right:.84,bump:7,seed:29},{gap:1.2,right:.71,bump:8.4,seed:31}]]){
    try { correction.push(check(group.map(pos=>({gain,...pos})))); }
    catch(error){if(error.code==='ERR_ASSERTION')throw error;correction.push('unavailable');}
  }
}
const cleanQuiet=clean(take({gain:.004,noise:1e-6}));
const hum=clean(take({gain:.025,hum:.000085}));
const sample=take({gain:.06});
const malformed=['snr','bands','rate','channel'].map(k=>{
  const bad=structuredClone(sample);
  if(k==='snr')bad.channels[0].snr=NaN;
  if(k==='bands')bad.channels[1].bands[4]=Infinity;
  if(k==='rate')bad.rate=44100;
  if(k==='channel')bad.channels.pop();
  try{A.combine([sample,bad,sample]);return 'accepted';}catch(error){return error.message;}
});
const sweep=[];
for(const frequency of [63,100,160,250,400,630,2500]){
  const args={frequency,gain:.05,echo:.04,seed:1234};
  const raw=A.combine([take(args)]),correction=C.plan(raw,{amount:A.proposals(raw).neutral.amount});
  const measured=A.combine([take({...args,correction,seed:1235})]);
  const i=A.frequencies.indexOf(frequency);
  sweep.push({frequency,before:raw.measured[i],after:measured.measured[i],target:A.target[i]});
}
const nearFlat=take({bump:0,echo:0,gain:.008});
const falseCuts=typeof nearFlat==='string'?nearFlat:A.combine([nearFlat]).correction.filter(v=>v<-.9).length;
console.log(JSON.stringify({weak,rates,invalid,cleanQuiet,hum,correction,malformed,sweep,falseCuts},null,2));
for(const {before,after,target} of sweep)assert.ok(Math.abs(after-target)<Math.abs(before-target));
assert.equal(falseCuts,0);
for(const [gain,point] of weak)if(gain>=.002){
  assert.ok(typeof point==='object',gain+' '+point);
  assert.ok(Math.abs(point.lr+.75)<.06 && Math.abs(point.db-2.38)<.6 && Math.abs(point.bump-8)<1.4);
}
for(const [,point] of rates)assert.ok(Math.abs(point.lr+.75)<.06);
for(const value of Object.values(invalid))assert.equal(typeof value,'string');
assert.ok(malformed.every(v=>v==='incomplete'));
assert.ok(typeof cleanQuiet==='object'&&typeof hum==='object');
for(const row of correction){
  assert.ok(row.end<row.start-(row.points===1?2.5:3.5));
  if(row.gain===.06)assert.ok(row.end<(row.points===1?4:2.6));
  assert.ok(row.adjacent.every(([f,,value])=>Math.abs(value-A.target[A.frequencies.indexOf(f)])<1.5));
  if(row.points===1)assert.equal(row.offsetBefore[0],row.offsetAfter[0]);
  if(row.points===3 && row.gain===.06)assert.ok(Math.abs(row.offsetAfter[0])<.05);
}

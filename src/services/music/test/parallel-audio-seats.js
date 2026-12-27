'use strict';
// Four virtual listening positions. Only the first three are measured.
// The fourth is an independent, clean sweep through the actual filter
// coefficients plus reflections. No sound card, browser or user profile.
const assert = require('node:assert/strict');
const {A, make, preflight, planFor, round, db} = require('./parallel-audio-room-signal');
const rate=48000;
const seats = [
  [47, .45, .82, [[8,.18],[15,-.12],[27,.06]]],
  [46.35, 1.26, .74, [[7.7,.17],[15.6,-.09],[28,.08]]],
  [47.68, -.44, .94, [[8.45,.22],[14.6,-.08],[26,.08]]],
  [47.35, .09, .89, [[8.15,.2],[14.75,-.11],[26.35,.065]]]
];
function room(i,eq,extra={}) {
  const [delay,lag,balance,reflections]=seats[i];
  return {rate,acoustic:.024,noise:.000003,seed:121+i,delay,lag,balance,reflections,eq,...extra};
}
const mode=(frequency,q,db)=>({frequency,q,db});
const group=(f,q,amps=[8,7,9,7.5])=>amps.map((v,i)=>room(i,[mode(f,q,v)]));
const response=(filters,f)=>filters.reduce((v,b)=>v+A.filterDb(rate,f,b),0);
const median=a=>a.toSorted((a,b)=>a-b)[a.length>>1];
const middle=Array.from({length:101},(_,i)=>400*6.25**(i/100));
function target(f) {
  const k=A.frequencies.findIndex(x=>x>=f);
  if(k===0)return A.target[0];
  if(k<0)return A.target.at(-1);
  const t=Math.log(f/A.frequencies[k-1])/Math.log(A.frequencies[k]/A.frequencies[k-1]);
  return A.target[k-1]+(A.target[k]-A.target[k-1])*t;
}
function transfer(s,f,c) {
  let re=1,im=0;
  for (const [t,g] of s.reflections) {
    const w=2*Math.PI*f*Math.round(t*rate/1000)/rate;
    re+=g*Math.cos(w);im+=g*Math.sin(w);
  }
  return response(s.eq,f)+response(s.channelEq?.[c]||[],f)+db(Math.hypot(re,im));
}

// A one-pass anomaly affects both speakers on the first sweep only.
// The second measurement at that seat has no such peak.
function capture(s,transient) {
  const signal=make(s), {mic,options,peak}=signal;
  if (transient) {
    const at=options.frame.start[2];
    mic.set(make({...s,eq:[]}).mic.subarray(at),at);
  }
  assert.equal(preflight(signal),'');
  return A.analyse(mic,rate,peak);
}

// Independent DFT of each speaker, in time, before and after processing.
// Remove the known channel trim and the headroom reduction. Their gains
// must never count towards correction of a resonance.
function heldOut(s,plan,f) {
  function read(compensate) {
    const {mic,options:{frame}}=make({...s,noise:0,compensate});
    const w=2*Math.PI*f/rate;
    return [0,1].map(c=>{
      let x=0,y=0;
      for(let i=0;i<frame.slot;i++) {
        const v=mic[frame.start[c]+i];
        x+=v*Math.cos(i*w);y+=v*Math.sin(i*w);
      }
      return db(Math.hypot(x,y))-(compensate?.trim[c]||0)+(compensate?.reserve||0);
    });
  }
  const before=read(null), after=read(plan);
  const delta=after.map((a,c)=>a-before[c]);
  for(const d of delta)assert.ok(Math.abs(d-response(plan.filters,f))<.025,'time-domain mismatch at '+f);
  return delta.map(round);
}
function inspect(group,f,{transient=false,processed=false}={}) {
  const points=group.slice(0,3).map(s=>capture(s,transient));
  const r=A.combine(points,processed), plan=planFor(r);
  const actual=heldOut(group[3],plan,f);
  const at=hz=>response(plan.filters,hz);
  const reference=median(middle.map(at));
  const change=at(f)-reference;
  // Compare the same spot to the same tonal target before and after.
  // Normalise out overall gain with the median response at 400–2500 Hz.
  const levels=group.map(s=>{
    const ref=median(middle.map(hz=>transfer(s,hz,0)));
    return hz=>transfer(s,hz,0)-ref-target(hz);
  });
  let min=0, spill=0, where;
  for(let hz=57;hz<=380;hz++) {
    const amount=at(hz)-reference;
    min=Math.min(min,amount);
    for (const [i,level] of levels.entries()) {
      const before=level(hz);
      const increase=Math.abs(before+amount)-Math.abs(before);
      if (increase>spill) {spill=increase;where=[i+1,hz,round(before),round(before+amount)];}
    }
  }
  return {f,snr:r.snrDb,change:round(change),fourthDb:actual,
    before:levels.map(l=>round(l(f))),after:levels.map(l=>round(l(f)+change)),
    min:round(min),spill:round(spill),where,modes:r.resonances};
}
const common=[79,126,200].map(f=>inspect(group(f,5),f));
const strong=[110,147,220].map(f=>inspect(group(f,5,[10,10,11,9]),f));
const upper=[500,800,1250,2000,3200,5000].map(f=>inspect(group(f,8),f));
const protect={
  lowTransient:inspect(group(126,5),126,{transient:true}),
  highTransient:inspect(group(1250,8),1250,{transient:true}),
  sideOnly:inspect(group(126,5,[0,8,8,0]),126),
  oneSpeaker:inspect(seats.map((_,i)=>room(i,[],{channelEq:[[mode(126,5,8)],[]]})),126),
  highSideOnly:inspect(group(1250,8,[0,8,8,0]),1250),
  processed:inspect(group(126,5),126,{processed:true})
};
console.log(JSON.stringify({common,strong,upper,protect},null,2));
for(const row of common) {
  assert.ok(row.change<=-2,'weak common correction '+row.f);
  assert.ok(Math.abs(row.after[3])<=Math.abs(row.before[3])-2,'held-out seat '+row.f);
}
for(const row of strong) {
  assert.ok(row.change<=-3,'lost useful correction '+row.f);
  assert.ok(row.min>=-6.6,'narrow and wide cuts stack at '+row.f);
  assert.ok(row.spill<=2.6,'neighbour damaged at '+row.where.join('/'));
}
for(const [key,row] of Object.entries(protect)) {
  assert.ok(row.change>=-1.3,key+' caused a false cut');
  assert.ok(!row.modes.some(m=>Math.abs(Math.log2(m.frequency/row.f))<.12),key+' generated a false mode');
}

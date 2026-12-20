'use strict';
const assert = require('node:assert/strict');
const { PeakGuard, ceiling, delayFrames, curve } = require('../../../peak-guard');
const C = require('../../../sound-lab-core');

for (const rate of [32000, 44100, 48000, 96000, 192000]) {
  const delay = delayFrames(rate);
  const guard = new PeakGuard(rate);
  const length = rate * 2 + delay;
  const left = new Float32Array(length), right = new Float32Array(length);
  const outL = new Float32Array(length), outR = new Float32Array(length);
  for (let i=0; i<length-delay; i++) {
    const boost = i > rate*.3 && i < rate*.8 ? (i%509===0?5:1.6) : .22;
    left[i] = Math.sin(i * 2*Math.PI * 2047 / rate) * boost;
    right[i] = Math.sin(i * 2*Math.PI * 773 / rate) * boost * .62;
  }
  left[rate] = 4;
  right[rate] = -8;
  for (let i=0; i<length; i+=128) {
    const quantum = v=>v.subarray(i,i+128);
    guard.render(quantum(left),quantum(right),quantum(outL),quantum(outR));
  }
  // Transparent until anticipation of the first peak, including between blocks.
  for(let i=0; i<Math.floor(rate*.28); i++){
    assert.equal(outL[i+delay],left[i]);
    assert.equal(outR[i+delay],right[i]);
  }
  let peak=0,maxPanError=0;
  for(let i=delay; i<length; i++){
    peak = Math.max(peak, Math.abs(outL[i]), Math.abs(outR[i]));
    maxPanError=Math.max(maxPanError,Math.abs(outL[i]*right[i-delay]-outR[i]*left[i-delay]));
  }
  assert.ok(peak<=ceiling+1e-6 && peak>.96);
  assert.ok(maxPanError<1e-6);
  assert.ok(guard.gain>.9999 && guard.gain<=1);
}
const a = new PeakGuard(48000), l = new Float32Array(256), r = new Float32Array(256);
a.render([NaN,Infinity],undefined,l,r);
assert.ok(l.every(v=>v===0) && r.every(v=>v===0));
const shape=curve();
for(let i=0;i<shape.length;i++){
  const x=(2*i/(shape.length-1)-1)*4;
  assert.ok(Math.abs(shape[i])<=ceiling+1e-6);
  if(Math.abs(x)<=.88)assert.ok(Math.abs(x-shape[i])<1e-6);
  if(i)assert.ok(shape[i]>=shape[i-1]);
}
console.log('[PASS] Linked look-ahead guard at five rates, channel balance, transparent quiet passages, peak ceiling and fallback curve');
const field = {enabled:true, ...C.preset('cinema')};
for (const device of Object.keys(C.devices)){
  const f=C.plan({...field,device}),phones=['headphones','bluetooth'].includes(device);
  assert.equal(f.hrtf,phones);
  assert.equal(f.cross>0,phones);
  assert.equal(f.mid,1);
  assert.equal(C.plan({...field,device,mono:true}).hrtf,false);
  assert.equal(C.plan({...field,device,intensity:0}).spatial,false);
}
for(const fx of Object.keys(C.legacyProfiles)){
  const prior=C.route({enabled:false,device:'speakers'},fx);
  assert.equal(prior.prefs.device,'speakers');
  assert.equal(prior.prefs.enabled,true);
  assert.deepEqual(C.route(field,fx).prefs,C.normalize(field));
  assert.equal(C.route(field,fx).replaced,true);
}
assert.ok(C.route(field,'bath').exclusive);
assert.ok(C.route(field,'dream').exclusive);
assert.equal(C.route({enabled:false},'dream').exclusive,false);
assert.equal(C.route(field,'vocal').exclusive,false);
assert.equal(C.normalize({crossfeed:999,softness:-4}).crossfeed,100);
assert.equal(C.normalize({crossfeed:999,softness:-4}).softness,0);
assert.equal(C.normalize().levelMatch,true);
assert.equal(C.normalize({levelMatch:false}).levelMatch,false);
assert.equal(C.normalize().crossfeed,45);
console.log('[PASS] Device voicing, bypass semantics, single spatial path and backward-compatible settings');

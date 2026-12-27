'use strict';
// Synthetic acoustic loop. The only sources are the application's probes,
// deterministic noise and adjustable non-musical interference.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const A = require('../../../room-acoustics');
const C = require('../../../room-correction');
const install = vm.compileFunction(fs.readFileSync(path.join(__dirname, '../../../room-capture-worklet.js'), 'utf8'),
  ['AudioWorkletProcessor', 'registerProcessor', 'sampleRate']);
const round = v => Math.round(100 * v) / 100;
const db = v => 20 * Math.log10(Math.max(1e-10, v));
function bandpass(x, rate, {frequency, db:boost, q}) {
  if (!boost) return;
  const w = 2 * Math.PI * frequency / rate, a = 10 ** (boost / 40), alpha = Math.sin(w) / (2 * q);
  const b0 = 1 + alpha*a, b1 = -2*Math.cos(w), b2 = 1 - alpha*a, a0 = 1 + alpha/a, a2 = 1 - alpha/a;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = (b0*x[i] + b1*x1 + b2*x2 - b1*y1 - a2*y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y;
  }
}
function make({
  rate=48000, peak=.4*10**(-36/20), seed=41, noise=1.1e-5, hum=[], fan=0, acoustic=.008,
  delay=48, lag=.75, balance=.78, reflections=[[8,.22],[17,-.14],[31,.07]],
  eq=[{frequency:160,db:8,q:1.3}], channelEq=[[],[]], inputCut=0, inputRoll=0,
  compensate=null, agc=0, drift=0, dither16=false, fault='', pilotScale=1
}={}) {
  const options = A.signal(rate,peak), f = options.frame;
  const mic = new Float32Array(f.total);
  const random = () => (seed = (Math.imul(seed,1664525) + 1013904223)|0) / 2147483648 * Math.sqrt(3);
  const pole = Math.exp(-2*Math.PI*185/rate), scale = Math.sqrt(1-pole*pole);
  let air=0;
  for (let j=0; j<mic.length; j++) {
    air = pole*air + scale*random();
    mic[j] = noise*random() + air*fan;
  }
  for (const [frequency,amplitude,phase=0] of hum) {
    const w = 2*Math.PI*frequency/rate;
    for (let j=0; j<mic.length; j++) mic[j] += amplitude*Math.sin(w*j+phase);
  }
  for (let c=0; c<2; c++) {
    const base = rate * (delay + c*lag + (compensate?.delay[c] || 0)) / 1000;
    const gain = acoustic * (c ? balance : 1) * 10**(((compensate?.trim[c] || 0) - (compensate?.reserve || 0)) / 20);
    for (const pilot of [true,false]) {
      const signal = pilot ? options.pilot : options.chirp;
      const x = new Float32Array(signal.length + Math.round(.06*rate));
      x.set(signal);
      for (const filter of [...(compensate?.filters || []), ...eq, ...channelEq[c]]) bandpass(x, rate, filter);
      for (const [hz,high] of [[inputCut,true],[inputRoll,false]]) {
        if (!hz) continue;
        const a = Math.exp(-2*Math.PI*hz/rate);
        let low=0;
        for (let i=0; i<x.length; i++) {
          low = a*low+(1-a)*x[i];
          x[i] = high ? x[i]-low : low;
        }
      }
      const starts = pilot ? [f.head] : [f.start[c], f.start[c+2]];
      for (const start of starts) {
        if (fault === 'pilotOnly' && !pilot || fault === 'missingPilot' && pilot ||
            fault === 'missingRepeat' && start === f.start[3] ||
            fault === 'oneSpeaker' && c) continue;
        const speed = 1 + drift*1e-6;
        const offset = Math.round(base + start*speed);
        const pass = gain*(pilot ? .5*pilotScale : 1)*(fault === 'moved' && start === f.start[2] ? .32 : 1);
        const resampled = new Float32Array(Math.floor((x.length - 1) * speed));
        for (let i=0; i<resampled.length; i++) {
          const p=i/speed, j=Math.floor(p);
          resampled[i] = pass * (x[j] + (p-j)*(x[j+1]-x[j]));
        }
        for (const [ms, factor] of [[0,1], ...reflections]) {
          const at = offset + Math.round(ms*.001*rate);
          for (let i=0; i<resampled.length; i++) mic[at+i] += resampled[i]*factor;
        }
      }
    }
  }
  for (let i=0; i<mic.length; i++) {
    if (agc) mic[i] *= 1+agc*Math.sin(2*Math.PI*i/(rate*3.5));
    if (dither16) mic[i] = Math.round(mic[i]*32768)/32768;
    if (fault === 'gate' && i>=f.start[2]+.25*rate && i<f.start[2]+.33*rate) mic[i] = 0;
    if (fault === 'tone' && i>=f.head) mic[i] += .001*Math.sin(2*Math.PI*i*1200/rate);
  }
  if (fault === 'click') for (const pos of [f.head,...f.start]) mic[pos+Math.round(.21*rate)] += .17;
  if (fault === 'outlier') mic[f.start[3]+Math.round(.57*rate)] += .17;
  return {options,mic,rate,peak};
}
function preflight({options,rate,mic}) {
  let Probe, error='';
  class Base { port={postMessage(message) { if (message.type==='error') error=message.code; }}; }
  install(Base,(_,cls)=>{ Probe=cls; },rate);
  const w = new Probe({processorOptions:options}), length=128;
  const inBuffer=new Float32Array(length);
  const input=[[inBuffer]], output=[[new Float32Array(length),new Float32Array(length)]];
  for (let i=0; i<=options.frame.main; i+=length) {
    inBuffer.set(mic.subarray(i,i+length));
    if (!w.process(input,output)) break;
  }
  w.port.onmessage({data:'stop'});
  return error;
}
function measure(parameters, skipProbe=false) {
  const signal = make(parameters);
  const pre = skipProbe ? '' : preflight(signal);
  let point, result, error='';
  try {
    point = A.analyse(signal.mic,signal.rate,signal.peak);
    result = A.combine([point],!!parameters.agc);
  } catch (e) {error=e.message;}
  return {pre,error,point,result};
}
const planFor = result => C.plan(result,{amount:A.proposals(result).neutral.amount});
module.exports = {A,C,round,db,make,preflight,measure,planFor};

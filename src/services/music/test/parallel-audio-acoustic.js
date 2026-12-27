'use strict';
// Independent loopback. Actual 128-frame worklet output drives a synthetic
// two-speaker room, including realistic transport delay and an optional rail.
// No sound cards, microphones or user settings.
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const assert = require('node:assert/strict');
const A = require('../../../room-acoustics'), C = require('../../../room-correction');
const read = file => fs.readFileSync(path.resolve(__dirname, '../../..', file), 'utf8');
const rate = 48000, peak = .008, block = 128;
let Probe;
const install = vm.compileFunction(read('room-capture-worklet.js'), ['registerProcessor','AudioWorkletProcessor','sampleRate']);
install((name,ctor) => { Probe = ctor; }, class { port = {}; }, rate);

function capture({gap=.5, delay=100, gain=.01, right=.85, rail=1, noise=0, echo=0, quantize=false, drop=0, seed=416}={}) {
  const options = A.signal(rate,peak), f = options.frame;
  const response = new Float32Array(f.total + rate);
  const offsets = [delay,delay+gap].map(ms=>Math.round(rate*ms/1000));
  const probe = new Probe({processorOptions:options});
  const input = new Float32Array(block), output = [input.slice(),input.slice()];
  let samples, error;
  probe.port.postMessage = event => {
    if (event.type === 'complete') samples = event.samples;
    if (event.type === 'error') error = event.code;
  };
  const gaps = f.start.map((p,i)=>p + offsets[i%2] + 4550);
  for (let at=0; at<f.total; at+=block) {
    for (let i=0; i<block; i++) {
      seed = Math.imul(seed,1664525)+1013904223|0;
      let x = response[at+i] + noise*seed/2147483648;
      if (quantize) x = Math.round(x*32768)/32768;
      const lost = drop && gaps.some(t=>at+i>=t && at+i<t+drop*48);
      input[i] = lost ? 0 : Math.max(-rail,Math.min(rail,x));
    }
    output[0].fill(0);output[1].fill(0);
    if (!probe.process([[input]],[output])) break;
    for (const ch of [0,1]) {
      const to = at+offsets[ch], scale = gain*(ch?right:1);
      for (let i=0;i<block;i++) {
        const v = output[ch][i]*scale;
        response[to+i] += v;
        response[to+i+840] += v*echo;
      }
    }
  }
  if (error) throw Error(error);
  assert.ok(samples);
  return A.analyse(samples,rate,peak);
}

function summary(point) {
  return {lrMs:point.offsetMs, lrDb:point.offsetDb, snr:Math.min(...point.channels.map(c=>c.snr)),
    band100:A.combine([point]).measured[1]};
}
function invalid(options) {
  try {return summary(capture(options));}
  catch (ex) {if (ex.code==='ERR_ASSERTION') throw ex; return ex.message;}
}
const center = capture();
const stable = A.combine([center,capture({gap:-.2}),capture({gap:1.16})]);
const inconsistent = A.combine([center,capture({gap:-5.25}),capture({gap:-4.5})]);
const describe = r => ({timing:r.timing,delay:r.delay,trim:r.trim});
const report = {clean:summary(center),flatTop:invalid({rail:.00004}),dropout:invalid({drop:125}),
  stable:describe(stable),inconsistent:describe(inconsistent)};

async function profiles() {
  // Test the shipped lifecycle with a private in-memory profile store.
  const window = new EventTarget(), document = Object.assign(new EventTarget(),{hidden:false});
  const writes=[], grants=[], monitors=[], outputs=[{kind:'audiooutput',deviceId:'desk',label:'Desk speaker'}];
  const phones = Object.freeze({device:'headphones',balance:7,enabled:true,clarity:21});
  const speakers = Object.freeze({device:'speakers',balance:-2,enabled:true,clarity:42});
  const mediaDevices = Object.assign(new EventTarget(),{enumerateDevices:async()=>outputs});
  const ctx = Object.assign(new EventTarget(),{sinkId:'desk',state:'running',sampleRate:rate});
  const bank = {input:{},output:{connect(){}},configure(plan,dry){this.plan=plan;this.dry=dry;},
    inspect(){return {active:!!this.plan,dry:this.dry};}};
  window.ripple = {roomMic:async on=>{grants.push(on);return on;}};
  vm.runInNewContext(read('room-audio.js'),{
    document,window,navigator:{mediaDevices},RoomAcoustics:A,RoomCorrection:{...C,create:()=>bank},
    localStorage:{getItem:()=>null,setItem:(key,value)=>writes.push([key,value])},
    audio:new EventTarget(),state:{volume:45},AbortController,CustomEvent:class extends Event {},
    setTimeout,clearTimeout,setInterval,clearInterval
  });
  const room=window.RoomAudio;
  room.connect(ctx,{});room.configure(phones);
  await assert.rejects(room.start({enumerate:true}),/device/);
  assert.deepEqual(grants,[]);
  room.stageDevice({prefs:speakers,effective:()=>speakers,monitor:on=>monitors.push(on),
    commit(){assert.fail('Audition cannot commit a room');}});
  const record={id:'trial',seat:'center',result:stable,binding:room.describe().binding,
    selected:'neutral',profiles:A.proposals(stable)};
  // A staged speaker target must wait for physical jack verification.
  room.preview(record,'voice');
  assert.equal(bank.inspect().active,false);
  assert.equal(monitors.at(-1),false);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(bank.inspect().active,true);
  assert.equal(monitors.at(-1),true);
  for(const id of ['neutral','voice','live','cinema','only','dry']){
    room.preview(record,id);
    assert.equal(bank.inspect().active,id!=='dry');
    assert.equal(bank.inspect().dry,id==='dry');
  }
  room.preview(record,'live');room.cancel();
  assert.equal(monitors.at(-1),false);
  assert.equal(room.describe().preview,'');
  assert.equal(bank.inspect().active,false);
  // A cancelled request can still resolve with a stream. Its sole track
  // must be stopped, and the old permission token must stay revoked.
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  let provide, stops=0;
  mediaDevices.getUserMedia=()=>new Promise(resolve=>{provide=resolve;});
  const pending=room.start({enumerate:true});await tick();
  room.cancel();await assert.rejects(pending,/cancelled/);
  provide({getTracks:()=>[{stop(){stops++;}}]});await tick();
  assert.equal(stops,1);assert.deepEqual(grants,[true,false]);
  room.stageDevice();
  assert.equal(room.describe().type,'headphones');
  assert.equal(room.describe().graph.active,false);
  assert.throws(()=>room.preview(record,'voice'),/device/);
  assert.equal(writes.length,0);
  return {afterDiscard:room.describe().type,lateTrackStops:stops,grants,writes:writes.length};
}

async function main() {
  report.lowLevel = [
    {delay:19,gain:.006,noise:.000008,echo:.17},
    {delay:197,gain:.0035,noise:.000008,echo:.31},
    {delay:345,gain:.0028,noise:.000006,echo:.17}
  ].map(invalid);
  report.quantized = [.009,.012,.02].map(gain=>invalid({delay:14,gain,noise:.00001,echo:.17,quantize:true}));
  report.profiles = await profiles();
  console.log(JSON.stringify(report,null,2));
  assert.equal(report.flatTop,'clip');
  assert.equal(report.dropout,'incomplete');
  assert.equal(stable.timing,true);
  assert.deepEqual(stable.delay,[.5,0]);
  assert.equal(inconsistent.timing,false);
  assert.ok(inconsistent.delay.every(value=>value===0));
  assert.ok(report.quantized[0].snr<18,'quantized silence must not claim high confidence');
  assert.equal(A.combine([center]).timing,false);
  assert.equal(A.combine([center,center,center],true).timing,false);
  for(const row of [...report.lowLevel,...report.quantized]) {
    assert.equal(typeof row,'object',String(row));
    assert.ok(Math.abs(row.lrDb - 1.41)<.35);
    assert.ok(Math.abs(row.lrMs+.5)<.04);
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});

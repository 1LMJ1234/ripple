'use strict';
// In-memory profile history and device events only. No real storage, media,
// network calls or Web Audio devices are exposed to this VM.
const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const A = require('../../../room-acoustics'), C = require('../../../room-correction');
const Core = require('../../../sound-lab-core');
const code = fs.readFileSync(path.join(__dirname, '../../../room-audio.js'), 'utf8');
const key = 'ripple-room-profiles-v1';
const tick = () => new Promise(resolve => setImmediate(resolve));
const clone = obj => JSON.parse(JSON.stringify(obj));
const deferred = () => { let resolve; const promise = new Promise(r => {resolve = r;}); return {promise,resolve}; };
const speakers = Object.freeze({device:'speakers', bass:7, enabled:true, intensity:60});
const headphones = Object.freeze({device:'headphones', bass:21, enabled:true, intensity:20});
const route = (id, label) => ['default', id].map(deviceId => ({
  kind:'audiooutput',deviceId,groupId:id,label:deviceId === 'default' ? 'Default' : label
}));
const desk = route('desk','Speakers'), buds = route('buds','Headphones');
const jack = route('desk','Headphones');
const band = fn => A.frequencies.map(fn);
function record(id = 'pro', count = 3, binding = 'speakers:desk') {
  const channels = [0,1].map(() => ({level:0,snr:40,drift:0,arrival:0,lateRatio:.17,
    bands:band(f=>f===100?8:0),unstable:band(()=>false),margin:band(()=>25),repeatDb:band(()=>.1)}));
  const result = A.combine(Array.from({length:count},()=>({rate:48000,offsetDb:1.2,offsetMs:.7,noiseDb:-72,channels})));
  result.resonances = [{frequency:84,q:7,db:-4.12},{frequency:160,q:5.5,db:-3.1}].slice(0,count);
  return {id, binding, seat:'Desk', date:1730000000000, selected:'live', result, profiles:A.proposals(result)};
}
function mockStream() {
  const track=Object.assign(new EventTarget(), {readyState:'live',getSettings:()=>({}),stop(){}});
  return {getTracks:()=>[track],getAudioTracks:()=>[track]};
}
function memory(records = []) {
  return {raw:JSON.stringify(records),writes:0,fail:false,
    getItem(k){assert.equal(k,key);return this.raw;},
    setItem(k,v){assert.equal(k,key); if(this.fail) throw Error('QuotaExceededError'); this.raw=v;this.writes++;}};
}
function boot(storage, sinkId = '', enumerateDevices = async () => desk, overrides = {}) {
  const grants = [], sources = [];
  const mediaDevices = Object.assign(new EventTarget(), {enumerateDevices});
  const document = new EventTarget(), audio = Object.assign(new EventTarget(), {paused:true});
  const state = {volume:40,tracks:[],current:0,audioFx:'rain',fxBusIn:{}};
  const ctx = Object.assign(new EventTarget(), {sinkId, state:'running',sampleRate:48000,currentTime:0,
    resume:async()=>{},decodeAudioData:async()=>({duration:10}),
    createGain(){return {gain:{setTargetAtTime(){},cancelScheduledValues(){}},connect(){},disconnect(){}};},
    createBufferSource(){const src={connect(){},disconnect(){this.retired=true;},start(){},stop(){}};sources.push(src);return src;}
  });
  const graph = {output:{connect(){}},configure(plan,dry){this.plan=plan;this.dry=dry;},
    inspect(){return {plan:this.plan,dry:this.dry};}};
  const window = Object.assign(new EventTarget(), {ripple:{roomMic:async on=>{grants.push(on);return true;}}});
  vm.runInNewContext(code,{document,navigator:{mediaDevices},window,state,audio,localStorage:storage,
    RoomAcoustics:A,RoomCorrection:{...C,create:()=>graph},SoundLabCore:Core,AbortController,CustomEvent,
    fetch:async ()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(0)}),setTimeout,clearTimeout,setInterval,clearInterval,...overrides});
  const room = window.RoomAudio;
  room.connect(ctx,{}); room.configure(speakers);
  if(!sinkId) room.outputsChanged(desk);
  return {room,mediaDevices,ctx,graph,grants,sources,window,document};
}
const failures = [], results = {};
async function check(name, fn) {
  const info = results[name] = {};
  try { await fn(info); info.pass = true; }
  catch(e) { info.pass=false;info.error=e.message; failures.push(name); }
}
async function main() {
  const saved = {...record(),enabled:true};
  await check('invalidStoredPeaks',info=>{
    const damaged = clone(saved);
    damaged.result.resonances = [null];
    const {room} = boot(memory([damaged]));
    info.loaded = room.records().length;
    for(const r of room.records()) A.proposals(r.result);
  });
  await check('falseStringActivation',info=>{
    const {room} = boot(memory([{...saved,enabled:'false'}]));
    info.active = room.describe().enabled;
    assert.equal(info.active,false);
  });
  await check('sameJackRestoration',async info=>{
    const {room,mediaDevices,graph} = boot(memory([saved]));
    mediaDevices.getUserMedia=async()=>mockStream();
    mediaDevices.enumerateDevices=async()=>jack;
    await room.start({enumerate:true});
    info.onPhones=!!graph.plan;
    mediaDevices.enumerateDevices=async()=>desk;
    await room.start({enumerate:true});
    room.outputsChanged(desk);
    info.back=!!graph.plan;
    assert.deepEqual([info.onPhones,info.back],[false,true]);
  });
  await check('oldFixedDeviceResponse',async info=>{
    const pending = deferred();
    const {room,graph} = boot(memory([saved]), 'desk', ()=>pending.promise);
    room.outputsChanged(desk);
    info.initial=!!graph.plan;
    pending.resolve(jack);
    await tick();
    info.phones=room.describe().phones;
    info.after=!!graph.plan;
    assert.ok(info.initial && info.after && !info.phones);
  });
  await check('endpointChangedDuringPreview',async info=>{
    const pending=deferred();
    const {room,graph}=boot(memory([saved]),'desk',()=>pending.promise);
    try {room.preview(saved,'live');}catch(e){assert.equal(e.message,'device');}
    pending.resolve(jack);
    await tick();
    info.phones = room.describe().phones;
    info.filter=!!graph.plan;
    info.preview=room.describe().preview;
    assert.ok(info.phones && !info.filter && !info.preview);
  });
  await check('staleSpeakerAfterMicGrant',async info=>{
    const earlier=deferred();
    const {room,mediaDevices,graph} = boot(memory([saved]),'desk',()=>earlier.promise);
    mediaDevices.getUserMedia=async()=>mockStream();
    mediaDevices.enumerateDevices=async()=>jack;
    await room.start({enumerate:true});
    info.before=room.describe().phones;
    earlier.resolve(desk);
    await tick();
    info.after=room.describe().phones;
    info.filter=!!graph.plan;
    assert.ok(info.before && info.after && !info.filter);
  });
  await check('failedFixedRetry',async info=>{
    const {room,graph}=boot(memory([saved]),'desk',async()=>{throw Error('timeout');});
    await tick();
    info.before=!!graph.plan;
    room.outputsChanged(desk);
    info.retry=!!graph.plan;
    assert.ok(!info.before && info.retry);
  });

  await check('historyAndUndo',info=>{
    const old={...record('old',1),enabled:true};
    delete old.result.resonances;
    const other={...record('other',1,'speakers:studio'),enabled:true};
    const store=memory([old,other]);
    const first=boot(store);
    const baseline=clone(first.graph.plan);
    info.legacy=baseline.filters.length;
    assert.equal(info.legacy,A.frequencies.length);
    assert.deepEqual(clone(first.room.records()),[clone(old)]);
    const next=record();
    next.profiles.live.amount=72;
    const expected=clone(C.plan(next.result,next.profiles.live,speakers));
    assert.equal(expected.filters.length,A.frequencies.length+2);
    for(const id of [...Object.keys(A.recipes),'only','dry','current']) {
      first.room.preview(next,id);
      const plan = id==='current'?baseline:id==='dry'?null:C.plan(next.result,id==='only'?{amount:100}:next.profiles[id],speakers);
      assert.deepEqual(clone(first.graph.plan),clone(plan));
      assert.equal(first.graph.dry,id==='dry');
    }
    assert.equal(store.writes,0);
    first.room.confirm(next);
    info.saved=first.graph.plan.filters.length;
    assert.equal(store.writes,1);
    assert.deepEqual(clone(first.graph.plan),expected);
    const raw=store.raw;
    next.result.resonances[0].q=3;
    first.room.records()[0].result.correction[0]=5;
    first.room.describe().current.profiles.live.amount=0;
    assert.deepEqual(clone(first.room.describe().current),JSON.parse(raw)[0]);
    assert.deepEqual(JSON.parse(raw).map(x=>[x.id,x.enabled]),[['pro',true],['old',false],['other',true]]);
    const {room,graph}=boot(store);
    info.reloaded=graph.plan.filters.length;
    assert.deepEqual(clone(graph.plan),expected);
    const quick=record('quick',1);
    room.preview(quick,'only');
    info.quick=graph.plan.filters.length;
    assert.equal(info.quick,A.frequencies.length+1);
    room.cancel();
    assert.deepEqual(clone(graph.plan),expected);
    room.confirm(quick);
    assert.equal(graph.plan.filters.length,info.quick);
    room.revert();
    assert.equal(store.raw,raw);
    room.bypass();
    assert.equal(boot(store).graph.plan,null);
    room.revert();
    assert.equal(store.raw,raw);
    assert.deepEqual(clone(graph.plan),expected);
    room.outputsChanged(route('studio','Speakers'));
    assert.equal(room.describe().current.id,'other');
    room.outputsChanged(desk);
    assert.deepEqual(clone(graph.plan),expected);
    info.writes=store.writes;
    assert.equal(info.writes,5);
  });
  await check('stagingRollbackAndCommit',info=>{
    const store=memory();
    const {room,graph}=boot(store);
    room.configure(headphones);
    const actions=[];
    const choice={prefs:speakers,effective:()=>speakers,monitor:on=>actions.push(on),
      commit(){actions.push('commit');room.configure(speakers);}};
    const stage=()=>{room.stageDevice(choice);room.outputsChanged(desk);};
    stage();
    room.preview(saved,'live');
    assert.equal(actions.at(-1),true);
    store.fail=true;
    assert.throws(()=>room.confirm(saved),/storage/);
    room.cancel();
    room.stageDevice(null);
    assert.equal(actions.at(-1),false);
    assert.equal(room.describe().type,'headphones');
    assert.equal(graph.plan,null);
    assert.equal(store.writes,0);
    store.fail=false;
    stage();
    room.confirm(saved);
    assert.equal(room.describe().type,'speakers');
    assert.deepEqual(clone(graph.plan),clone(C.plan(saved.result,saved.profiles.live,speakers)));
    room.configure(headphones);
    assert.equal(graph.plan,null);
    room.configure(speakers);
    room.outputsChanged(desk);
    assert.equal(room.describe().current.id,saved.id);
    info.commits=actions.filter(x=>x==='commit').length;
    info.writes=store.writes;
    assert.equal(info.commits,1);
    assert.equal(info.writes,1);
  });
  await check('cancelLateInput',async info=>{
    const store=memory([saved]);
    const {room,graph,mediaDevices,grants}=boot(store);
    const gate=deferred();
    mediaDevices.getUserMedia=opts=>{assert.equal(opts.video,false);return gate.promise;};
    const pending=room.start({enumerate:true});
    await tick();
    room.cancel();
    await assert.rejects(pending,/cancelled/);
    room.outputsChanged(buds);
    info.stopped=0;
    gate.resolve({getTracks:()=>[{stop(){info.stopped++;}}]});
    await tick();
    info.grants=grants;
    assert.deepEqual(grants,[true,false]);
    assert.equal(info.stopped,1);
    assert.equal(graph.plan,null);
    assert.equal(room.describe().measuring,false);
    room.outputsChanged(desk);
    mediaDevices.getUserMedia=async()=>{throw Object.assign(Error(),{name:'NotAllowedError'});};
    await assert.rejects(room.start({enumerate:true}),/permission/);
    assert.deepEqual(grants,[true,false,true,false]);
    assert.equal(room.describe().current.id,saved.id);
    assert.equal(store.writes,0);
  });
  await check('blindComparisonCancellation',async info=>{
    const store=memory([saved]);
    const {room,graph,ctx,sources}=boot(store);
    const expected=clone(graph.plan),sample=record('quick',1);
    try {
      await room.compare(sample,['dry','only']);
      const choices=room.reveal();
      room.switchTrial(choices.indexOf('only'));
      assert.equal(graph.plan.filters.length,A.frequencies.length+1);
      room.switchTrial(choices.indexOf('dry'));
      assert.equal(graph.dry,true);
      room.cancel();
      assert.deepEqual(clone(graph.plan),expected);
      assert.equal(graph.dry,false);
      const gate=deferred();
      ctx.decodeAudioData=()=>gate.promise;
      const pending=room.compare(sample,['neutral','current']);
      await tick();
      room.outputsChanged(buds);
      gate.resolve({duration:8});
      await assert.rejects(pending,/cancelled/);
      info.sources=sources.length;
      assert.equal(sources.length,1);
      assert.ok(sources.every(s=>s.retired));
      assert.equal(graph.plan,null);
      assert.equal(room.describe().comparing,false);
      room.outputsChanged(desk);
      assert.deepEqual(clone(graph.plan),expected);
      assert.equal(store.writes,0);
    } finally { room.cancel('interrupted',false); }
  });

  await check('emptyOutputPermission',async info=>{
    const earlier=deferred();
    const {room,mediaDevices,graph} = boot(memory([saved]),'desk',()=>earlier.promise);
    mediaDevices.getUserMedia=async()=>mockStream();
    mediaDevices.enumerateDevices=async()=>[];
    info.before=!!graph.plan;
    try { await room.start({enumerate:true}); }catch(e) {assert.equal(e.message,'device');}
    info.afterEmpty=!!graph.plan;
    earlier.resolve(jack);
    await tick();
    info.afterHeadphone=!!graph.plan;
    assert.ok(!info.before && !info.afterEmpty && !info.afterHeadphone);
    room.outputsChanged(desk);
    assert.equal(room.describe().current.id,saved.id);
  });
  await check('pendingStaged',async info=>{
    const earlier=deferred();
    const store=memory([saved]);
    const {room,graph}=boot(store,'desk',()=>earlier.promise);
    room.configure(headphones);
    const actions=[];
    room.stageDevice({prefs:speakers,effective:()=>speakers,monitor:on=>actions.push(on),commit(){actions.push('commit');}});
    try {room.preview(saved,'voice');}catch(e){assert.equal(e.message,'device');}
    info.filter=!!graph.plan;
    try {room.confirm(saved);}catch(e){assert.equal(e.message,'device');}
    earlier.resolve(jack);
    await tick();
    room.outputsChanged(jack);
    info.writes=store.writes;
    info.actions=actions.slice();
    assert.ok(!info.filter && !info.writes && !actions.includes(true));
    room.outputsChanged(desk);
    room.preview(saved,'voice');
    assert.ok(graph.plan && actions.at(-1)===true);
    room.confirm(saved);
    assert.equal(store.writes,1);
    assert.equal(actions.at(-1),'commit');
  });
  await check('pendingCompare',async info=>{
    const earlier=deferred();
    const {room,sources}=boot(memory([saved]),'desk',()=>earlier.promise);
    const comparison=room.compare(saved,['live','dry']).catch(e=>e.message);
    await tick();
    info.started=sources.length;
    earlier.resolve(jack);
    await tick();
    room.cancel();
    const outcome=await comparison;
    assert.equal(info.started,0);
    assert.match(outcome,/device|headphones|cancelled/);
  });
  await check('idCollision',info=>{
    const store=memory([saved,{...saved,binding:'speakers:studio'}]);
    const {room}=boot(store);
    room.confirm({...saved,seat:'New seat'});
    info.records=JSON.parse(store.raw).map(r=>r.binding);
    assert.deepEqual(info.records,['speakers:desk','speakers:studio']);
    assert.equal(room.describe().current.seat,'New seat');
    room.outputsChanged(route('studio','Speakers'));
    assert.equal(room.describe().current.seat,saved.seat);
  });
  await check('redactedHeadphone',async info=>{
    const fixed=boot(memory([saved]),'desk',async()=>jack);
    await tick();
    assert.ok(fixed.room.describe().phones && !fixed.graph.plan);
    const hidden=route('desk','');
    fixed.mediaDevices.enumerateDevices=async()=>hidden;
    fixed.mediaDevices.dispatchEvent(new Event('devicechange'));
    await tick();
    info.fixedFilter=!!fixed.graph.plan;
    const alias=boot(memory([saved]));
    alias.room.outputsChanged(jack);
    assert.ok(alias.room.describe().phones && !alias.graph.plan);
    alias.room.outputsChanged(hidden);
    info.defaultFilter=!!alias.graph.plan;
    for(const {room,graph} of [alias,fixed]){
      assert.ok(room.describe().phones && !graph.plan);
      assert.throws(()=>room.confirm(saved),/headphones|device/);
      room.outputsChanged(desk);
      assert.ok(!room.describe().phones && graph.plan);
    }
  });
  await check('pickAfterReplay',async info=>{
    // Offline scoring sees 1:4 energy, so the second choice must stay at
    // half gain after the 35 ms handoff even if selected 10 ms into replay.
    let amplitude=0;
    const node=()=>({connect(to){return to;},start(){},gain:{},Q:{},frequency:{}});
    class ScoringContext {
      createBufferSource(){return node();}
      createBiquadFilter(){return node();}
      async startRendering(){
        const values=new Float32Array([++amplitude]);
        return {getChannelData:()=>values};
      }
    }
    const processor=()=>({input:node(),output:node(),configure(){},dispose(){}});
    const {ctx,room}=boot(memory([saved]),'',undefined,{OfflineAudioContext:ScoringContext,
      state:{volume:40,tracks:[],current:0,audioFx:'off',eqNodes:[],fxBusIn:{}},
      RoomCorrection:{...C,create:()=>({...processor(),inspect(){}})},
      SoundLabCore:{...Core,create:processor,eqFilters:()=>[]}});
    const events=[];
    ctx.createGain=()=>({connect(){},disconnect(){},gain:{
      setTargetAtTime(value,time,tau){events.push({value,time,tau});},
      cancelScheduledValues(time){for(let i=events.length-1;i>=0;i--)if(events[i].time>=time)events.splice(i,1);}
    }});
    function gainAt(t) {
      let x=0;
      events.sort((a,b)=>a.time-b.time);
      for(const [i,{time,value,tau}] of events.entries()){
        if(time>=t)break;
        x=value+(x-value)*Math.exp(-(Math.min(events[i+1]?.time??t,t)-time)/tau);
      }
      return x;
    }
    try {
      assert.equal((await room.compare(saved,['live','voice'])).matched,true);
      ctx.currentTime=.5;room.switchTrial(0,true);
      ctx.currentTime=.51;room.switchTrial(1);
      info.handoff=gainAt(.535);
      info.settled=gainAt(.735);
      assert.ok(info.handoff<.005 && Math.abs(info.settled-.39)<.001);
    } finally {room.cancel('interrupted',false);}
  });
  await check('anonymousHistoryOnHeadphones',async info=>{
    const anonymous={...saved,binding:'speakers:unidentified'};
    const store=memory([anonymous]),before=store.raw;
    const fresh=deferred(),actions=[];
    const {room,graph,sources}=boot(store,'',()=>fresh.promise);
    room.configure(headphones);
    room.outputsChanged(buds);
    room.stageDevice({prefs:speakers,effective:()=>speakers,
      monitor:on=>actions.push(on),commit:()=>actions.push('commit')});
    // The wizard has staged speakers. A new device list has not arrived yet.
    // The last identified default is still a headphone endpoint.
    const previous=room.records().find(r=>r.id===anonymous.id) || anonymous;
    try {
      info.phones=room.describe().phones;
      assert.throws(()=>room.preview(previous,'voice'),/headphones|device/);
      assert.throws(()=>room.confirm(previous),/headphones|device/);
      await assert.rejects(room.compare(previous,['voice','dry']),/headphones|device/);
      info.filter=!!graph.plan;
      info.sources=sources.length;
      info.writes=store.writes;
      assert.ok(info.phones && !info.filter && !info.sources && !info.writes);
      assert.ok(!actions.includes(true) && !actions.includes('commit'));
      fresh.resolve(desk);
      room.outputsChanged(await fresh.promise);
      assert.throws(()=>room.confirm(previous),/device/);
      room.preview(saved,'voice');
      assert.ok(graph.plan && actions.at(-1)===true);
    } finally {room.cancel();room.stageDevice(null);}
    assert.equal(room.describe().type,'headphones');
    assert.ok(!graph.plan && actions.at(-1)===false);
    assert.equal(store.raw,before);
    assert.equal(store.writes,0);
  });
}
main().then(()=>{console.log(JSON.stringify({results,failures},null,2));if(failures.length)process.exitCode=1;});

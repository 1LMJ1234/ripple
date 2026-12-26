'use strict';
// Run with node. All inputs, permission callbacks and browser devices are
// synthetic. Nothing in this test reads or emits real sound.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../../../room-acoustics');
const C = require('../../../room-correction');
const install = require('../../../room-permission');
const read = file => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');
const close = (a,b,e) => assert.ok(Math.abs(a-b)<e, a+' vs '+b);
function simulate(rate=48000,options={}) {
  const peak=.023,{frame,chirp,pilot}=A.signal(rate,peak),mic=new Float32Array(frame.total);
  const {delay=43,gap=.75,amp=.24,noise=.00002,bump=0,echo=0,tail=0,volume=.76}=options;
  let seed=7;
  function random(){seed=Math.imul(1664525,seed)+1013904223|0;return seed/2147483648}
  for(let i=0;i<mic.length;i++)mic[i]=noise*random();
  const start=Math.round(delay*.001*rate),d=Math.round(gap*.001*rate);
  for(let i=0;i<pilot.length;i++)mic[frame.head+i+start]+=pilot[i]*amp;
  frame.start.forEach((t,k)=>{
    const at=t+start+(k%2?d:0);
    const w=2*Math.PI*160/rate, a=10**(bump/40), alpha=Math.sin(w)/(2*1.3);
    const b0=1+alpha*a, b1=-2*Math.cos(w), b2=1-alpha*a, a0=1+alpha/a, a1=b1, a2=1-alpha/a;
    let x1=0,x2=0,y1=0,y2=0;
    for(let i=0;i<chirp.length;i++){
      const x=chirp[i]*amp*(k%2?volume:1);
      const y=(b0*x+b1*x1+b2*x2-a1*y1-a2*y2)/a0; x2=x1;x1=x;y2=y1;y1=y;
      mic[at+i]+=y;
      if(echo)mic[at+i+Math.round(rate*.012)]+=y*echo;
    }
    seed=431; // identical diffuse tail on each test pass
    if(tail)for(let j=1;j<120;j++) {
      const delayed=at+Math.round(rate*(.003+j*.00134));
      const factor=.21*random()*Math.exp(-j*.00134/tail);
      for(let i=0;i<chirp.length;i++)mic[delayed+i]+=chirp[i]*amp*factor*(k%2?volume:1);
    }
  });
  return {mic,rate,peak};
}

function predict({mic,rate,peak}) { return A.analyse(mic,rate,peak); }
function accuracy() {
  for (const rate of [44100,48000,96000,192000]) {
    const point=predict(simulate(rate,{echo:.24,bump:8,tail:.04}));
    const quick=A.combine([point]), pro=A.combine([point,point,point]);
    close(point.offsetMs,-.75,.04);
    close(point.offsetDb,-20*Math.log10(.76),.3);
    close(quick.reflectionMs,12,.3);
    assert.ok(quick.correction[2]<-1.5 && quick.correction.every(x=>x<=0));
    assert.equal(quick.timing,false);assert.equal(pro.timing,true);
    close(pro.delay[0],.75,.04);close(pro.delay[1],0,.01);
    assert.ok(pro.trim[0]<0 && pro.trim[1]===0);
    const defaults=A.proposals(pro);
    assert.deepEqual(Object.keys(defaults),['neutral','voice','live','cinema']);
    const base=C.plan(pro,{amount:100}), after=C.predicted(pro,base);
    assert.ok(Math.abs(after[2])<Math.abs(pro.measured[2]));
    const live=C.plan(pro,defaults.live), reduced=C.plan(pro,defaults.live,{enabled:true,surround:true,intensity:100});
    assert.ok(live.width>reduced.width && live.reflections>reduced.reflections);
    assert.equal(C.plan(pro,defaults.live,{mono:true}).reflections,0);
    const processed=A.combine([point,point,point],true);
    assert.equal(processed.timing,false);
    assert.ok(processed.constrained && processed.correction[0]===0);
    console.log('Synthetic', rate, 'Hz. L-R', point.offsetMs, 'ms. Early reflection', quick.reflectionMs,
      'ms. 160 Hz', pro.measured[2], 'dB, predicted', after[2], 'dB');
  }
  const flat=predict(simulate()), peak=predict(simulate(48000,{bump:13})), dip=predict(simulate(48000,{bump:-13}));
  const mixed=A.combine([flat,peak,dip]);
  assert.ok(mixed.unstable[2] && mixed.correction[2]===0);
  assert.equal(A.combine([dip,dip,dip]).correction[2],0);
  for (const [error,options] of [['noise',{noise:.09}],['weak',{amp:.0001}],['imbalance',{gap:10}],['imbalance',{volume:.1}]]) {
    assert.throws(()=>predict(simulate(48000,options)),new RegExp(error));
  }
  const broken=simulate();
  broken.mic[A.layout(48000).start[0]+4]=.99;
  assert.throws(()=>predict(broken),/clip/);
  broken.mic.fill(1e-6);
  assert.throws(()=>predict(broken),/weak/);
  const moved=simulate();
  const at=A.layout(48000).start[2];
  moved.mic.copyWithin(at+700,at,at+52000);
  assert.throws(()=>predict(moved),/inconsistent/);
  assert.throws(()=>A.signal(48000,.05),/volume/);
  assert.throws(()=>A.signal(100,0),/format/);
}

function permission() {
  let now=10, request, check, foreground=true;
  const url='file:///unit/index.html';
  const wc={isDestroyed:()=>false,getURL:()=>url};
  const gate=install({setPermissionCheckHandler:fn=>check=fn,setPermissionRequestHandler:fn=>request=fn},
    ()=>({isDestroyed:()=>false,webContents:wc,isVisible:()=>true,isFocused:()=>foreground}),url,()=>now);
  const doc={isMainFrame:true, requestingUrl:url, mediaType:'audio', mediaTypes:['audio']};
  function ask(extra={},who=wc,kind='media') {
    let ok; request(who,kind,value=>{ok=value;},{...doc,...extra});return ok;
  }
  assert.equal(ask(),false);
  assert.equal(gate.arm({},true),false);
  assert.equal(gate.arm(wc,true),true);
  assert.equal(check(wc,'media','file://',doc),true);
  assert.equal(check(wc,'media','file://',{...doc,mediaType:'video'}),false);
  for (const bad of [{isMainFrame:false},{requestingUrl:'file:///other.html'},{mediaTypes:['video']},
      {mediaTypes:['audio','video']},{mediaTypes:[]},{requestingUrl:'https://example.invalid/'}]) {
    assert.equal(ask(bad),false);
  }
  assert.equal(ask({},wc,'display-capture'),false);
  assert.equal(ask({},null),false);
  assert.equal(ask(),true);
  assert.equal(ask(),false);
  gate.arm(wc,true); now+=7001;assert.equal(ask(),false);
  gate.arm(wc,true);foreground=false;assert.equal(ask(),false);
  foreground=true;gate.arm(wc,true);gate.revoke();assert.equal(ask(),false);
}

async function preload() {
  let api, trigger, expire;
  const calls=[];
  const dialog={open:true,isConnected:true,querySelector:id=>fields[id]};
  const fields={'#roomSetup':{hidden:false},'#roomConsent':{checked:false}};
  const button={id:'roomAction',disabled:false,classList:{contains:()=>false},closest:()=>dialog};
  const document={hidden:false},navigator={userActivation:{isActive:true}};
  const ipcRenderer={invoke:(...args)=>{calls.push(args);return Promise.resolve(args[1]);}};
  vm.runInNewContext(read('preload.js'),{
    document,navigator,setTimeout:fn=>{expire=fn;},
    addEventListener:(type,fn,capture)=>{if(type==='click'&&capture)trigger=fn;},
    require:()=>({contextBridge:{exposeInMainWorld:(_,exposed)=>{api=exposed;}},ipcRenderer,webUtils:{}})
  });
  const press=(trusted=true)=>trigger({isTrusted:trusted,target:{closest:()=>button}});
  assert.equal(await api.roomMic(true),false);
  press();assert.equal(await api.roomMic(true),false,'no consent');
  fields['#roomConsent'].checked=true;
  press(false);assert.equal(await api.roomMic(true),false,'programmatic click');
  press();expire();assert.equal(await api.roomMic(true),false,'gesture expired');
  press();document.hidden=true;assert.equal(await api.roomMic(true),false);
  document.hidden=false;press();dialog.open=false;assert.equal(await api.roomMic(true),false);
  dialog.open=true;press();navigator.userActivation.isActive=false;assert.equal(await api.roomMic(true),false);
  navigator.userActivation.isActive=true;fields['#roomSetup'].hidden=true;
  press();assert.equal(await api.roomMic(true),false,'save and audition are not measurement actions');
  fields['#roomSetup'].hidden=false;
  assert.equal(calls.length,0);
  press();assert.equal(await api.roomMic(true),true);assert.equal(await api.roomMic(true),false);
  fields['#roomConsent'].checked=false;button.id='roomDiscover';
  press();assert.equal(await api.roomMic(true),true);
  dialog.open=false;assert.equal(await api.roomMic(false),false);
  assert.deepEqual(calls,[['room:mic',true],['room:mic',true],['room:mic',false]]);
}

async function interruptions() {
  const calls=[], gains=[], deviceEvents={};
  const state={volume:72,muted:false,tracks:[],current:-1};
  const fakeTrack={readyState:'live',addEventListener(){},getSettings:()=>({deviceId:'unit-mic'}),stop(){this.stops++;},stops:0};
  const stream={getTracks:()=>[fakeTrack],getAudioTracks:()=>[fakeTrack]};
  const mediaDevices={addEventListener(k,fn){deviceEvents[k]=fn;},enumerateDevices:async()=>[]};
  const doc={hidden:false,addEventListener(){},dispatchEvent(){}};
  const ripple={roomMic:async on=>{calls.push(on);return on;}};
  const window={ripple,addEventListener(){}};
  const context={addEventListener(){},destination:{channelCount:2},currentTime:0,sampleRate:48000,
    createGain:()=>({gain:{setTargetAtTime:v=>gains.push(v)}})};
  vm.runInNewContext(read('room-audio.js'),{window,document:doc,navigator:{mediaDevices},
    RoomAcoustics:A,RoomCorrection:{create:()=>({output:{connect(){}},configure(){},inspect(){}})},
    AbortController,localStorage:{getItem:()=>null},CustomEvent:class{},state,audio:{paused:true},
    setTimeout,clearTimeout,setInterval,clearInterval});
  const room=window.RoomAudio;
  room.connect(context,{});room.connectMain({connect:n=>({connect:()=>n})});
  room.configure({device:'headphones'});
  await assert.rejects(room.start({}),/device/);assert.equal(calls.length,0);
  room.configure({device:'speakers'});
  mediaDevices.getUserMedia=async()=>{throw Object.assign(Error('denied'),{name:'NotAllowedError'});};
  await assert.rejects(room.start({}),/permission/);
  assert.deepEqual(gains,[0,1]);assert.deepEqual(calls,[true,false]);
  mediaDevices.getUserMedia=async()=>stream;
  assert.equal((await room.start({enumerate:true})).input,'unit-mic');
  assert.equal(fakeTrack.stops,1);
  let provide;
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  for (const [reason,stop] of [['cancelled',()=>room.cancel()],['device',()=>deviceEvents.devicechange()],
    ['volume',()=>{state.volume--;room.volumeChanged();}]]) {
    const before=fakeTrack.stops;
    mediaDevices.getUserMedia=()=>new Promise(resolve=>{provide=resolve;});
    const trial=room.start({}); await tick();
    await assert.rejects(room.start({}),/busy/);
    stop();await assert.rejects(trial,new RegExp(reason));
    assert.equal(room.describe().measuring,false);assert.equal(gains.at(-1),1);
    assert.equal(calls.at(-1),false);
    provide(stream);await tick();assert.equal(fakeTrack.stops,before+1);
  }
  let unarm;
  ripple.roomMic=on=>{calls.push(on);return on?new Promise(resolve=>{unarm=resolve;}):Promise.resolve(false);};
  const early=room.start({});
  room.cancel();await assert.rejects(early,/cancelled/);
  assert.equal(calls.at(-1),false);unarm(true);await tick();
}

// Exercise the shipped session, not a mocked RoomAudio.start. Each "track",
// context, worklet, device change and permission request is made in this VM.
async function lifecycle() {
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const once=()=>{let done,fail;const wait=new Promise((yes,no)=>{done=yes;fail=no;});return {wait,done,fail};};
  const stats={grants:[],tracks:[],probes:[],graphs:[],mounted:[],workers:[],gates:[],writes:[],loops:[],guards:[]};
  const speakers=[{kind:'audiooutput',deviceId:'desk',label:'Desk monitors',groupId:'D'}];
  let list=speakers, permission=true, hold, enumerateHold, capturing, throwOnClose=false;
  const state={volume:41,muted:false,tracks:[],current:-1};
  const document=Object.assign(new EventTarget(),{hidden:false});
  const window=Object.assign(new EventTarget(),{ripple:{roomMic:async on=>{stats.grants.push(on);return on && permission;}}});
  function fakeStream() {
    const t=Object.assign(new EventTarget(),{readyState:'live',stops:0,
      stop(){this.stops++;this.readyState='ended';},getSettings:()=>({deviceId:'virtual-mic'})});
    stats.tracks.push(t);
    return {getTracks:()=>[t],getAudioTracks:()=>[t]};
  }
  const mediaDevices=Object.assign(new EventTarget(),{
    enumerateDevices:()=>enumerateHold?.wait||Promise.resolve(list),
    getUserMedia:async constraints=>{
      assert.equal(constraints.video,false);assert.equal(constraints.audio.echoCancellation,false);
      capturing=hold?.wait||fakeStream();return capturing;
    }
  });
  function node(props={}) {
    return Object.assign({connect:n=>n,disconnect(){this.disconnected=true;}},props);
  }
  const workletContexts=new WeakSet();
  function output(rate=48000,id='desk',waiter) {
    const ctx=Object.assign(new EventTarget(),{
      destination:{channelCount:2},sinkId:id,currentTime:0,state:'running',sampleRate:rate,
      resume:async()=>{},audioWorklet:{addModule:async()=>{stats.mounted.push(ctx);if(waiter)await waiter.wait;workletContexts.add(ctx);}},
      createGain:()=>{const values=[];stats.gates.push(values);return node({gain:{cancelScheduledValues(){},setTargetAtTime:v=>values.push(v)}});},
      decodeAudioData:async()=>({duration:12}),
      createBufferSource:()=>{
        const loop=node({start(){this.running=true;},stop(){this.running=false;}});
        stats.loops.push(loop);return loop;
      },
      createWaveShaper:()=>{const guard=node();stats.guards.push(guard);return guard;},
      createMediaStreamSource:()=>node()
    });return ctx;
  }
  class Probe {
    constructor(ctx,name,opts){
      if(!workletContexts.has(ctx))throw Error('unregistered worklet on '+ctx.sampleRate);
      this.context=ctx;this.opts=opts;
      this.port={postMessage:v=>this.stop=v,close:()=>{this.closed=true;}};
      stats.probes.push(this);
    }
    connect(n){return n;}
    disconnect(){this.disconnected=true;if(throwOnClose)throw Error('context disposed');}
    send(data){this.port.onmessage?.({data});}
  }
  class Analysis{
    constructor(){stats.workers.push(this);}
    postMessage(data){this.rate=data.rate;}
    terminate(){this.terminated=true;}
  }
  function create(ctx) {
    const bank={context:ctx,input:node(),output:node(),raw:node(),
      configure(plan,dry){this.plan=plan;this.dry=dry;},inspect:()=>({active:!!bank.plan,dry:!!bank.dry}),
      dispose(){this.closed=true;}};
    stats.graphs.push(bank);return bank;
  }
  const storage=new Map();
  const localStorage={getItem:k=>storage.get(k)||null,setItem(k,v){stats.writes.push(k);storage.set(k,v);}};
  const audio=Object.assign(new EventTarget(),{paused:true,duration:12,currentTime:0,pause(){this.paused=true;}});
  vm.runInNewContext(read('room-audio.js'),{window,document,navigator:{mediaDevices},
    RoomAcoustics:A,RoomCorrection:{...C,create},Worker:Analysis,AudioWorkletNode:Probe,
    SoundLabCore:require('../../../sound-lab-core'),
    AbortController,localStorage,CustomEvent:class extends Event{constructor(n,{detail}){super(n);this.detail=detail;}},
    state,audio,setTimeout,clearTimeout,setInterval,clearInterval});
  function expire(){
    const dummy={classList:{toggle(){}},setAttribute(){}};
    const elements={getElementById:()=>dummy};
    const testWindow={RoomAudio:window.RoomAudio};
    vm.runInNewContext(read('listening-timer.js'),{window:testWindow,state,audio,document:elements,
      AmbientMixer:{forgetSong(){},stop(){}},toast(){},setPlaybackIntent(){},setTimeout:()=>0,clearTimeout,
      localStorage:{removeItem(){}}});
    state.sleep={mode:'time',scope:'all',endAt:0};
    testWindow.ListeningTimer.finish();assert.equal(state.sleep.mode,'off');
  }
  const room=window.RoomAudio;
  const attach=ctx=>{state.audioContext=ctx;room.connect(ctx,node());room.connectMain(node());};
  const first=output(), profile={device:'speakers'};
  attach(first);room.configure(profile);await tick();
  const begin=async()=>{
    const n=stats.probes.length;
    const result=room.start({}).then(()=>'',e=>e.message);
    await tick();
    if(stats.probes.length!==n+1)assert.fail('expected a probe, got '+await result);
    return {result,probe:stats.probes.at(-1),track:stats.tracks.at(-1)};
  };
  const released=(active)=>{
    assert.equal(active.track.stops,1);
    assert.equal(stats.guards.at(-1).disconnected,true);
    assert.equal(active.probe.closed,true);assert.equal(active.probe.stop,'stop');
    assert.equal(active.probe.port.onmessage,null);assert.equal(active.probe.disconnected,true);
    assert.equal(stats.grants.at(-1),false);
    assert.equal(room.describe().measuring,false);
    assert.equal(stats.gates.at(-1).at(-1),1);
  };
  permission=false;
  await assert.rejects(room.start({}),/permission/);
  assert.equal(stats.tracks.length,0);assert.deepEqual(stats.grants,[true,false]);
  permission=true;
  const denied=once();hold=denied;
  const p=room.start({}).catch(e=>e.message);await tick();
  denied.fail(Object.assign(Error('busy'),{name:'NotReadableError'}));
  assert.equal(await p,'inuse');hold=null;
  const waiting=once();enumerateHold=waiting;
  const interrupted=room.start({}).catch(e=>e.message);await tick();
  const t0=stats.tracks.at(-1);assert.equal(t0.stops,0);
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(await interrupted,'interrupted');assert.equal(t0.stops,1);
  enumerateHold=null;waiting.done(list);await tick();assert.equal(stats.probes.length,0);
  // Start on headphones, choose speakers temporarily. The target for every
  // professional point and the verification pass must remain the speaker.
  room.configure({device:'headphones'});
  const audition=[];
  room.stageDevice({prefs:profile,effective:()=>profile,monitor:on=>audition.push(on),commit(){assert.fail('implicit save');}});
  const fixture=simulate(48000,{bump:7,echo:.22});
  const take=async options=>{
    const request=room.start(options);request.catch(()=>{});
    const count=stats.probes.length;
    await tick();
    if (stats.probes.length!==count+1)assert.fail('probe not armed '+await request);
    const probe=stats.probes.at(-1),track=stats.tracks.at(-1);
    probe.send({type:'complete',samples:fixture.mic});
    await tick();
    assert.equal(track.stops,1,'input released before analysis');
    assert.equal(stats.guards.at(-1).disconnected,true,'test sound disconnected before analysis');
    const worker=stats.workers.at(-1);
    worker.onmessage({data:{point:A.analyse(fixture.mic,worker.rate,fixture.peak)}});
    const response=await request;
    assert.equal(worker.terminated,true);released({probe,track});
    assert.equal(response.binding,'speakers:desk');assert.equal(response.input,'virtual-mic');
    return response;
  };
  const center=await take({});
  const nextPosition={expectedRoute:center.binding,expectedInput:center.input};
  const left=await take(nextPosition),right=await take(nextPosition);
  const professional=A.combine([center.point,left.point,right.point]);
  assert.equal(professional.pointCount,3);assert(professional.timing);
  await take({...nextPosition,verify:C.plan(professional,{amount:100})});
  assert.equal(stats.graphs.at(-1).closed,true,'verification branch disconnected');
  assert.equal(room.describe().staged,true);assert.equal(room.describe().enabled,false);
  const uncommitted={binding:center.binding,result:professional,profiles:A.proposals(professional),selected:'voice'};
  for(const id of ['neutral','voice','live','cinema','only','dry','current']){
    room.preview(uncommitted,id);
    assert.equal(room.describe().graph.active,!['current','dry'].includes(id));
    assert.equal(room.describe().graph.dry,id==='dry');
    assert.equal(stats.writes.length,0);
  }
  room.preview(uncommitted,'cinema');document.dispatchEvent(new Event('ripple:selection-changed'));
  assert.equal(room.describe().preview,'');assert.equal(audition.at(-1),false);
  const n0=stats.probes.length;
  await assert.rejects(room.start({...nextPosition,expectedInput:'another-mic'}),/device/);
  await assert.rejects(room.start({...nextPosition,expectedRoute:'speakers:other'}),/device/);
  list=[{kind:'audiooutput',deviceId:'moved',label:'Other speakers'}];
  await assert.rejects(room.start(nextPosition),/device/);
  assert.equal(stats.probes.length,n0,'no test signal on the wrong input or output');
  first.sinkId='';first.dispatchEvent(new Event('sinkchange'));
  list=[{kind:'audiooutput',deviceId:'default',label:'System audio',groupId:'X'},
    {kind:'audiooutput',deviceId:'set',label:'蓝牙耳机',groupId:'X'}];
  await assert.rejects(room.start({}),/headphones/);
  assert.equal(stats.probes.length,n0,'generic alias cannot mask an explicit headphone endpoint');
  list=speakers;first.sinkId='desk';first.dispatchEvent(new Event('sinkchange'));await tick();
  for(const [name,dispatch] of [
    ['selection',()=>document.dispatchEvent(new Event('ripple:selection-changed'))],
    ['source load',()=>audio.dispatchEvent(new Event('emptied'))],
    ['start playback',()=>audio.dispatchEvent(new Event('play'))],
    ['timer',()=>expire()]
  ]){
    const task=await begin();dispatch();
    assert.equal(task.track.stops,1,name+' stops the track synchronously');
    assert.equal(stats.guards.at(-1).disconnected,true,name+' cuts the output immediately');
    assert.equal(await task.result,name==='timer'?'timer':'interrupted');released(task);
  }
  room.stageDevice();assert.equal(room.describe().type,'headphones');
  assert.equal(stats.writes.length,0);room.configure(profile);
  // A system alias which has lost its physical identity may no longer
  // borrow the last known speaker's EQ or receive a sweep on autopilot.
  first.sinkId='';first.dispatchEvent(new Event('sinkchange'));
  list=[{kind:'audiooutput',deviceId:'default',label:'System speakers',groupId:'D'},...speakers];
  room.outputsChanged(list);assert.equal(room.describe().binding,'speakers:desk');
  const nBefore=stats.probes.length;
  list=[];
  await assert.rejects(room.start({}),/device/);
  assert.equal(room.describe().binding,'speakers:unidentified');
  assert.equal(stats.tracks.at(-1).stops,1);
  assert.equal(stats.probes.length,nBefore);
  list=speakers;first.sinkId='desk';first.dispatchEvent(new Event('sinkchange'));await tick();
  const muted=once();hold=muted;
  const mutedTrack=fakeStream();mutedTrack.getTracks()[0].muted=true;muted.done(mutedTrack);
  await assert.rejects(room.start({}),/muted/);hold=null;
  assert.equal(mutedTrack.getTracks()[0].stops,1);
  assert.equal(stats.probes.length,nBefore,'no probe while the input is muted');
  const early=await begin();
  early.probe.send({type:'error',code:'clip'});
  assert.equal(await early.result,'clip');released(early);
  const active=await begin();const second=output(96000);
  attach(second);room.configure(profile);
  await tick();
  assert.equal(active.track.stops,1,'replacing the context must release the old track immediately');
  assert.equal(await active.result,'interrupted');
  assert.equal(stats.graphs[0].closed,true);
  const next=await begin();
  assert.equal(next.probe.context,second);assert.deepEqual(stats.mounted,[first,second]);
  first.state='closed';first.dispatchEvent(new Event('statechange'));first.dispatchEvent(new Event('sinkchange'));
  assert.equal(room.describe().measuring,true,'retired context has no access to the new session');
  next.track.dispatchEvent(new Event('ended'));
  assert.equal(await next.result,'device');released(next);
  const unload=await begin();
  throwOnClose=true;room.cancel();throwOnClose=false;
  assert.equal(await unload.result,'cancelled');released(unload);
  const aborted=await begin();
  aborted.probe.send({type:'complete',samples:new Float32Array(120)});await tick();
  const worker=stats.workers.at(-1);assert.equal(worker.rate,96000);
  assert.equal(aborted.track.stops,1,'release capture while comparing offline');
  document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(await aborted.result,'interrupted');released(aborted);
  assert.equal(worker.terminated,true);document.hidden=false;
  const stopped=await begin();window.dispatchEvent(new Event('blur'));
  assert.equal(await stopped.result,'interrupted');released(stopped);
  const paused=await begin();second.state='suspended';second.dispatchEvent(new Event('statechange'));
  assert.equal(await paused.result,'interrupted');released(paused);second.state='running';
  const playing=await begin();
  room.configure({device:'headphones'});
  assert.equal(await playing.result,'device');released(playing);
  await assert.rejects(room.start({}),/device/);
  assert.equal(room.describe().graph.active,false);room.configure(profile);
  const n=stats.probes.length;
  list=[{kind:'audiooutput',deviceId:'desk',label:'Bluetooth Headphones'}];
  await assert.rejects(room.start({}),/headphones/);
  assert.equal(stats.tracks.at(-1).stops,1);assert.equal(stats.probes.length,n);
  list=speakers;room.deviceChanged();await tick();
  const point=predict(simulate(48000,{bump:8,echo:.24})),result=A.combine([point]);
  const record={binding:room.describe().binding,result,profiles:A.proposals(result),seat:'Desk',selected:'voice',id:'r'};
  room.preview(record,'voice');assert.equal(room.describe().graph.active,true);
  room.cancel();assert.equal(stats.writes.length,0);assert.equal(room.describe().graph.active,false);
  room.confirm(record);assert.equal(stats.writes.length,1);
  const third=output(44100);attach(third);room.configure(profile);await tick();
  assert.equal(room.describe().enabled,true);
  assert.equal(room.describe().graph.active,true,'the new graph must receive the saved plan');
  const ready=await begin();
  third.state='closed';third.dispatchEvent(new Event('statechange'));
  assert.equal(await ready.result,'interrupted');released(ready);
  const wait=once();attach(output(48000,'desk',wait));room.configure(profile);await tick();
  const late=room.start({}).catch(e=>e.message);await tick();
  const fourth=output();attach(fourth);room.configure(profile);await tick();
  assert.equal(await late,'interrupted');
  const latest=await begin();
  wait.fail(Error('older worklet'));await tick();
  assert.equal(room.describe().measuring,true);room.cancel();released(latest);
  const retry=await begin();room.cancel();released(retry);
  assert.equal(stats.mounted.filter(c=>c===fourth).length,1);
  assert(stats.tracks.every(t=>t.stops===1));
  // No actual media read, sound card, or audible sample. Only exercise the
  // loop's teardown when a closed clock cannot deliver an onended event.
  state.audioFx='rain';state.tracks=[{id:'test',path:'fake.file'}];state.current=0;state.fxBusIn=node();
  window.ripple.localAudioRead=async()=>({ok:true,bytes:new Uint8Array(16)});
  await room.compare(record,['dry','voice'],true);
  for(const interrupt of [expire,()=>document.dispatchEvent(new Event('ripple:selection-changed')),
    ()=>mediaDevices.dispatchEvent(new Event('devicechange'))]){
    const previous=stats.loops.at(-1);interrupt();
    assert.equal(previous.running,false);assert.equal(previous.disconnected,true);
    assert.equal(room.describe().comparing,false);assert.equal(room.describe().preview,'');
    await tick();await room.compare(record,['dry','voice'],true);
  }
  const suspended=stats.loops.at(-1);
  fourth.state='suspended';fourth.dispatchEvent(new Event('statechange'));
  assert.equal(suspended.running,false);assert.equal(suspended.disconnected,true);
  assert.equal(room.describe().comparing,false);
  fourth.state='running';fourth.dispatchEvent(new Event('statechange'));
  assert.equal(room.describe().comparing,false,'never resume a stale comparison on wake');
  await room.compare(record,['dry','voice'],true);
  const loop=stats.loops.at(-1);assert.equal(loop.running,true);assert.equal(room.describe().comparing,true);
  fourth.state='closed';fourth.dispatchEvent(new Event('statechange'));
  assert.equal(loop.running,false);assert.equal(loop.disconnected,true);
  assert.equal(room.describe().comparing,false);assert.equal(room.describe().preview,'');
  assert.equal(stats.writes.length,1);
  console.log('Synthetic permissions, track teardown, stale contexts and speaker profiles passed.');
}

async function main() {
  permission();await preload();await interruptions();await lifecycle();accuracy();
  console.log('Room calibration, permission scope and interruption checks passed.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});

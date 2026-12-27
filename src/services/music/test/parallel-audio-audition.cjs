'use strict';
// Synthetic local-only blind audition. The production session controls real
// Chromium AudioBufferSourceNodes, rendered exclusively on an offline clock.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../..');
const work = path.join(root,'work','parallel-audio-79','round2','transport');
if (!process.versions.electron) {
  fs.mkdirSync(work,{recursive:true});
  const dir = fs.mkdtempSync(path.join(work,'audition-'));
  const env = {...process.env,TEMP:dir,TMP:dir,TMPDIR:dir,LOCALAPPDATA:dir,APPDATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+dir,'--mute-audio','--disable-background-networking',__filename],
    {cwd:root,env,windowsHide:true,stdio:'inherit',timeout:45000});
  if (child.error) throw child.error;
  process.exitCode=child.status ?? 1;
} else {
  const {app,BrowserWindow,session}=require('electron');
  const dir=process.env.TEMP;
  assert.equal(path.dirname(dir),work);
  app.setPath('userData',dir); app.setPath('sessionData',dir);
  app.disableHardwareAcceleration();
  app.whenReady().then(async()=>{
    const isolated=session.fromPartition('parallel-audio-audition');
    isolated.setPermissionCheckHandler(()=>false);
    isolated.setPermissionRequestHandler((_wc,_permission,done)=>done(false));
    isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_d,cb)=>cb({cancel:true}));
    const win=new BrowserWindow({show:false,webPreferences:{session:isolated,backgroundThrottling:false,sandbox:true}});
    win.webContents.setAudioMuted(true);
    await win.loadURL('data:text/html,<title>Offline audition</title>');
    const load=name=>fs.readFileSync(path.join(root,'src',name+'.js'),'utf8');
    for(const name of ['room-acoustics','room-correction','sound-lab-core']) await win.webContents.executeJavaScript(load(name));
    const factory='function(window,document,navigator,localStorage,state,audio,setPlaybackIntent,playAudio){'+
      load('room-audio')+'\nreturn window.RoomAudio;}';
    const report=await win.webContents.executeJavaScript('('+render.toString()+')('+factory+')');
    console.log(JSON.stringify(report,null,2));
    for (const r of report.loop) {
      assert.equal(r.duration,8); assert.ok(r.matched);
      assert.ok(r.attackStep < .009 && r.loopStep < .009 && r.endStep < .009);
      assert.ok(r.bodyPeak > .14 && r.bodyPeak < .16 && r.afterLoopPeak>.14);
      assert.ok(r.afterCancelPeak < 1e-6 && r.resumes===1);
    }
    for(const r of report.interruptions) {
      assert.equal(r.attached,0,r.mode);
      assert.equal(r.active,false,r.mode);
      assert.equal(r.preview,'',r.mode);
      assert.equal(r.resumes,r.mode.startsWith('cancel-')?1:0,r.mode);
    }
    assert.ok(report.replay.peak>.14 && report.replay.peak<.16 && report.replay.maxStep<.009);
    assert.equal(report.replay.resumes,1);
    assert.deepEqual(report.cancelRead,{outcome:'cancelled',sources:0,resumes:1});
    assert.equal(report.writes,0);
    app.exit(0);
  }).catch(err=>{console.error(err);app.exit(1);});
}
async function render(createSession) {
  let writes=0;
  const round=v=>Math.round(v*1e6)/1e6;
  function setup(rate,duration=1,matching=false){
    const clock=new OfflineAudioContext(2,Math.round(rate*duration),rate);
    const clip=clock.createBuffer(2,rate*10,rate);
    const t0=.25;
    // Exactly half a period out of phase at the eight-second join.
    for(let ch=0;ch<2;ch++) {
      const x=clip.getChannelData(ch);
      for(let i=0;i<x.length;i++) x[i]=.2*Math.cos(2*Math.PI*220.0625*(i/rate-t0));
    }
    const sources=[], events=new EventTarget(), mediaDevices=new EventTarget();
    let status='running', resumes=0;
    const ctx=new Proxy(clock,{get(target,key){
      if(key==='addEventListener')return events.addEventListener.bind(events);
      if(key==='state')return status;
      if(key==='resume')return async()=>{};
      if(key==='decodeAudioData')return async()=>clip;
      if(key==='createBufferSource')return ()=>{
        const n=clock.createBufferSource(), trace={attached:false};
        const connect=n.connect.bind(n),disconnect=n.disconnect.bind(n);
        n.connect=(...args)=>{trace.attached=true;return connect(...args);};
        n.disconnect=(...args)=>{trace.attached=false;return disconnect(...args);};
        sources.push(trace);
        return n;
      };
      const v=Reflect.get(target,key,target);
      return typeof v==='function'?v.bind(target):v;
    }});
    const state={volume:50,audioContext:ctx,audioFx:matching?'off':'rain',eqGains:[],eqNodes:[],
      current:0,tracks:[{id:'signal',path:'synthetic.wav'}],fxBusIn:clock.createGain(),
      trackSelectionGeneration:1,playbackIntentGeneration:1,playbackWanted:true};
    state.fxBusIn.connect(clock.destination);
    const audio=Object.assign(new EventTarget(),{duration:10,currentTime:t0,paused:false,pause(){this.paused=true;}});
    const localStorage={getItem:()=>null,setItem:()=>{writes++;}};
    const bridge={localAudioRead:async()=>({ok:true,bytes:new Uint8Array(1)})};
    const shell=Object.assign(new EventTarget(),{ripple:bridge});
    const doc=Object.assign(new EventTarget(),{hidden:false});
    const room=createSession(shell,doc,{mediaDevices},localStorage,state,audio,
      value=>{state.playbackWanted=value;state.playbackIntentGeneration++;},
      async()=>{resumes++;audio.paused=false;});
    room.connect(ctx,clock.createGain());
    room.configure({device:'speakers'});
    const record={binding:room.describe().binding};
    const compare=()=>room.compare(record,['dry','current'],true);
    const stats=()=>({attached:sources.filter(n=>n.attached).length,sources:sources.length,
      active:room.describe().comparing,preview:room.describe().preview,resumes});
    const suspend=()=>{status='suspended';events.dispatchEvent(new Event('statechange'));};
    return {clock,room,mediaDevices,state,doc,bridge,compare,suspend,stats};
  }
  const loop=[];
  for (const rate of [44100,48000]) {
    const {clock,room,compare,stats}=setup(rate,8.65,true);
    const result=await compare();
    const pause=clock.suspend(8.35), render=clock.startRendering();
    await pause;
    room.cancel();
    await clock.resume();
    const x=(await render).getChannelData(0);
    const peak=(start,end,diff=false)=>{
      let max=0;
      for(let i=Math.round(start*rate);i<end*rate;i++)max=Math.max(max,Math.abs(x[i]-(diff?x[i-1]||0:0)));
      return round(max);
    };
    loop.push({rate,...result,attackStep:peak(0,.2,true),loopStep:peak(7.99,8.2,true),
      endStep:peak(8.32,8.42,true),bodyPeak:peak(.3,7.8),afterLoopPeak:peak(8.18,8.32),
      afterCancelPeak:peak(8.41,8.64),resumes:stats().resumes});
  }
  let replay;
  {
    const {room,compare,clock,stats}=setup(48000);
    await compare();
    const edits=[.01,.024,.25,.268,.281,.295,.45,.65].map(t=>clock.suspend(t));
    const render=clock.startRendering();
    for(const [index,edit] of edits.entries()) {
      await edit;
      if(index===edits.length-1)room.cancel();
      else room.switchTrial(index%2,true);
      await clock.resume();
    }
    const x=(await render).getChannelData(0);
    replay={peak:round(x.reduce((p,v)=>Math.max(p,Math.abs(v)),0)),
      maxStep:round(x.reduce((p,v,i)=>Math.max(p,Math.abs(v-(x[i-1]||0))),0)),resumes:stats().resumes};
  }
  const interruptions=[];
  for (const mode of ['suspend','device','selection','cancel-suspend','cancel-device']) {
    const {room,compare,suspend,mediaDevices,state,doc,stats,clock}=setup(48000);
    await compare();
    // All commands precede the scheduled first sample. The offline clock
    // deliberately does not advance, so ended events cannot help teardown.
    for(let i=0;i<6;i++)room.switchTrial(i%2,true);
    let tail;
    if(mode.startsWith('cancel-')) {
      // Even a tail scheduled while playing cannot rely on onended when
      // the clock is suspended or the route is lost during its fade-out.
      const stop=clock.suspend(.18);tail=clock.startRendering();await stop;
      room.switchTrial(0,true);
      room.cancel();
    }
    if(mode.includes('device'))mediaDevices.dispatchEvent(new Event('devicechange'));
    if(mode==='selection'){state.trackSelectionGeneration++;doc.dispatchEvent(new Event('ripple:selection-changed'));}
    if(mode.includes('suspend'))suspend();
    interruptions.push({mode,...stats()});
    if(tail){await clock.resume();await tail;}
  }
  const {room,compare,bridge,stats}=setup(48000);
  let release;
  bridge.localAudioRead=()=>new Promise(resolve=>{release=resolve;});
  const pending=compare().then(()=> 'played',err=>err.message);
  await Promise.resolve(); await Promise.resolve();
  room.cancel();
  release({ok:true,bytes:new Uint8Array(1)});
  const outcome=await pending;
  return {loop,replay,interruptions,cancelRead:{outcome,sources:stats().sources,resumes:stats().resumes},writes};
}

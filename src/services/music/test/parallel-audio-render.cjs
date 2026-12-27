'use strict';
// Run with node. Isolated Chromium renderer. No speakers, input devices, IPC bridge or network.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname,'../../../..');
if (!process.versions.electron) {
  const dir = path.join(root,'work','parallel-audio-79');
  fs.mkdirSync(dir,{recursive:true});
  const profile = fs.mkdtempSync(path.join(dir,'render-'));
  const env = {...process.env, TEMP:profile,TMP:profile,TMPDIR:profile,APPDATA:profile,LOCALAPPDATA:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+profile,'--mute-audio','--disable-background-networking',__filename],
    {env,cwd:root,stdio:'inherit',windowsHide:true,timeout:60000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app,BrowserWindow,session} = require('electron');
  app.disableHardwareAcceleration();
  app.setPath('userData',process.env.TEMP);
  app.setPath('sessionData',process.env.TEMP);
  app.whenReady().then(async()=>{
    const isolated=session.fromPartition('parallel-audio');
    isolated.setPermissionCheckHandler(()=>false);
    isolated.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_d,cb)=>cb({cancel:true}));
    const win=new BrowserWindow({show:false,webPreferences:{session:isolated,backgroundThrottling:false,sandbox:true}});
    win.webContents.setAudioMuted(true);
    const blank=path.join(process.env.TEMP,'silent.html');
    fs.writeFileSync(blank,'<title>Ripple audio regression</title>');
    await win.loadFile(blank);
    for(const file of ['playback-engine','sound-lab-core','room-acoustics','room-correction']){
      await win.webContents.executeJavaScript(fs.readFileSync(path.join(root,'src',file+'.js'),'utf8'));
    }
    const probe=fs.readFileSync(path.join(root,'src','room-capture-worklet.js'),'utf8');
    const report=await win.webContents.executeJavaScript('('+render.toString()+')('+JSON.stringify(probe)+')',true);
    console.log(JSON.stringify(report,null,2));
    assert.ok(report.fade.maxStep<.0002 && report.fade.peak<=.25001 && report.fade.minimum>.2499);
    assert.ok(report.seek.silentMs<.1 && report.seek.maxStep<.005 && report.seek.tailMean>.24);
    assert.ok(report.roomGlide.minGain>.97 && report.roomGlide.maxStep<.001);
    assert.ok(report.boundary.maxError<.00001);
    assert.deepEqual(report.delay,[36,0]);
    for(const r of report.surround){
      // Check the dry centre before the intentional opposite-polarity wall
      // taps arrive. Bound the later field by its existing stereo response.
      assert.ok(r.directDifference<.00001 && r.firstLR===0);
      assert.ok(Math.abs(r.balanceDb)<(r.device==='speakers'?.05:.33) && r.sideDb< -33 && r.peak<.2);
    }
    for(const row of report.room) {
      assert.ok(row.before-row.quick>3.5 && row.before-row.pro>4.8);
      assert.ok(row.quickDelay===-.75);
      if(row.level===-36)assert.ok(Math.abs(row.proDelay)<.05 && Math.abs(row.proBalance)<.4);
      else assert.ok(row.proDelay===-.75 && row.proSnr<18);
    }
    assert.deepEqual(report.voices.map(r=>r.id),['neutral','voice','live','cinema']);
    assert.equal(new Set(report.voices.map(r=>r.sideRms)).size,4);
    assert.ok(report.voices.every(r=>r.peak>0 && r.peak<.4));
    assert.ok(report.rawError<.000001);
    assert.equal(report.transport.afterSeek,true);
    assert.equal(report.transport.held,true);
    assert.equal(report.transport.tracks.join(''),'123');
    assert.equal(report.crossfade.tracks.join(''),'123');
    assert.equal(report.crossfade.cancelled,true);
    assert.equal(report.crossfade.retimed,true);
    assert.ok(!report.crossfade.errors.length);
    app.exit(0);
  }).catch(err=>{console.error(err);app.exit(1);});
}
async function render(worklet){
  const rate=48000, output={};
  const offline=(seconds=1)=>new OfflineAudioContext(2,Math.round(rate*seconds),rate);
  const round=v=>Math.round(v*1e6)/1e6;
  const db=x=>20*Math.log10(Math.max(1e-9,x));
  const tone=(c,frequency,amplitude,phase=0)=>{
    const buffer=c.createBuffer(2,c.length,rate);
    for(let ch=0;ch<2;ch++){
      const x=buffer.getChannelData(ch);
      for(let i=0;i<x.length;i++)x[i]=amplitude*Math.cos(2*Math.PI*frequency*i/rate+phase);
    }
    return buffer;
  };
  const source=(c,buffer,to)=>{
    const n=c.createBufferSource();n.buffer=buffer;n.connect(to);n.start();return n;
  };
  const realtimeParams=c=>new Proxy(c,{get(obj,key){
    if(key==='startRendering')return;
    if(key==='createMediaElementSource')return ()=>c.createGain();
    const v=obj[key];return typeof v==='function'?v.bind(obj):v;
  }});
  const step=x=>x.reduce((m,v,i)=>i?Math.max(m,Math.abs(v-x[i-1])):0,0);
  const mean=x=>x.reduce((s,v)=>s+v,0)/x.length;
  const peak=x=>x.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
  const engineFor=(c,current,next)=>{
    const input=c.createGain(),a=Object.assign(new EventTarget(),{paused:false,currentTime:0,playbackRate:1});
    const e=PlaybackEngine.attach({audio:a,context:realtimeParams(c),source:input,inputNode:c.destination,
      getTrack:()=>current,getNextTrack:()=>next});
    clearInterval(e.timer);return {e,input};
  };
  // Constant, equal, in-phase samples expose envelope jumps directly.
  {
    const c=offline(.5),{e,input}=engineFor(c,{id:'a'},{id:'b'});
    const signal=tone(c,0,.25);
    source(c,signal,input);source(c,signal,e.secondarySource);
    const paused=c.suspend(.1),rendering=c.startRendering();await paused;
    e.fade={track:{id:'b'}};e.fadeEnvelope(e.fade,.3);clearTimeout(e.fade.timeout);
    await c.resume();
    const x=(await rendering).getChannelData(0);
    output.fade={maxStep:round(step(x)),peak:round(peak(x)),minimum:round(Math.min(...x))};
    e.destroy();
  }
  {
    const c=offline(1),track={id:'a'},{e}=engineFor(c,track,null),b=tone(c,0,.25);
    e.startBuffered(track,b,0);
    const start=c.suspend(.16),end=c.suspend(.32),rendering=c.startRendering();await start;
    const from=Math.round(c.currentTime*rate);e.seekBuffered(.45);
    await c.resume();await end;
    const tail=Math.round(c.currentTime*rate);e.seekBuffered(.91);
    await c.resume();
    const x=(await rendering).getChannelData(0);
    const edit=x.slice(from,from+rate*.1);
    output.seek={silentMs:round(edit.filter(v=>v===0).length*1000/rate),maxStep:round(step(edit)),
      tailMean:round(mean(x.slice(tail+rate*.02,tail+rate*.08)))};
    e.destroy();
  }
  {
    const c=offline(.8),first={id:'a'},next={id:'b'},{e}=engineFor(c,first,next);
    const a=tone(c,375,.22),b=tone(c,375,.22);
    e.prepared={track:next,buffer:b};e.startBuffered(first,a,.4);
    const boundary=e.bufferState.next.at;
    const x=(await c.startRendering()).getChannelData(0);
    const sample=Math.round(boundary*rate);
    output.boundary={at:sample,maxError:round(peak(x.slice(sample-128,sample+128).map((v,i)=>v-.22*Math.cos(2*Math.PI*375*(i-128)/rate))))};
    e.destroy();
  }
  // Exercise live parameter automation with an offline clock. Three render
  // quanta between edits expose prematurely disconnected filter banks.
  {
    const c=offline(.5),r=RoomCorrection.create(realtimeParams(c));
    source(c,tone(c,0,.25),r.input);r.output.connect(c.destination);
    const change=delay=>r.configure(RoomCorrection.plan({delay:[delay,0]},{amount:100}));
    change(.75);
    const times=Array.from({length:14},(_,i)=>c.suspend(.2+i*.008));
    const rendering=c.startRendering();
    for(const [i,at] of times.entries()){await at;change(.2+i*.03);await c.resume();}
    const rendered=await rendering;
    const changes=[0,1].map(ch=>rendered.getChannelData(ch).slice(rate*.15));
    output.roomGlide={minGain:round(4*Math.min(...changes.map(x=>Math.min(...x)))),
      maxStep:round(Math.max(...changes.map(step)))};r.dispose();
  }
  {
    const c=offline(.2),r=RoomCorrection.create(c),b=tone(c,0,0);
    for(let ch=0;ch<2;ch++)b.getChannelData(ch)[480]=.25;
    source(c,b,r.input);r.output.connect(c.destination);
    r.configure(RoomCorrection.plan({delay:[.75,0]},{amount:100}));
    const rendered=await c.startRendering();
    output.delay=[0,1].map(ch=>rendered.getChannelData(ch).findIndex(v=>Math.abs(v)>.1)-480);
    r.dispose();
  }
  output.surround=[];
  for(const device of ['speakers','headphones'])for(const [room,{field}] of Object.entries(SoundLabCore.rooms)){
    const c=offline(.4),lab=SoundLabCore.create(c);
    const cfg={enabled:true,surround:true,device,separation:true,...field};
    const input=tone(c,1600,.18);source(c,input,lab.input);lab.output.connect(c.destination);lab.configure(cfg);
    const y=await c.startRendering(),l=y.getChannelData(0),r=y.getChannelData(1);
    const rms=x=>Math.sqrt(mean(x.slice(rate*.12).map(v=>v*v)));
    const first=x=>x.findIndex(v=>Math.abs(v)>.001);
    const directDifference=peak(l.slice(0,128).map((v,i)=>v-r[i]));
    output.surround.push({device,room,directDifference,firstLR:first(l)-first(r),balanceDb:round(db(rms(l)/rms(r))),
      sideDb:round(db(rms(l.map((v,i)=>v-r[i]))/rms(l.map((v,i)=>v+r[i])))),peak:round(Math.max(peak(l),peak(r)))});
    lab.dispose();
  }
  {
    const c=offline(.2),r=RoomCorrection.create(c),b=tone(c,360,.18);
    source(c,b,r.raw);source(c,tone(c,110,.15),r.input);
    r.output.connect(c.destination);r.configure(null,true);
    const x=(await c.startRendering()).getChannelData(0);
    output.rawError=peak(x.map((v,i)=>v-b.getChannelData(0)[i]));r.dispose();
  }
  // Render actual correction biquads, speaker delays and a simulated room.
  // Run the production worklet on the returned mono signal, including pilot.
  const A=RoomAcoustics,C=RoomCorrection;
  const url=URL.createObjectURL(new Blob([worklet],{type:'text/javascript'}));
  async function measure(level,gain,seat,plan,seed){
    const amplitude=.4*10**(level/20),options=A.signal(rate,amplitude);
    const f=options.frame,c=new OfflineAudioContext(2,f.total,rate),b=c.createBuffer(2,f.total,rate);
    for(const ch of [0,1]){
      const channel=b.getChannelData(ch);
      channel.set(options.pilot.map(x=>.5*x),f.head);
      for(const i of [ch,ch+2])channel.set(options.chirp,f.start[i]);
    }
    const graph=C.create(c);
    graph.configure(plan);source(c,b,graph.input);
    const split=c.createChannelSplitter(2);graph.output.connect(split);
    const room=c.createBiquadFilter();
    room.type='peaking';room.frequency.value=160;room.Q.value=1.3;room.gain.value=8+seat*.4;
    for(const ch of [0,1]){
      const delay=c.createDelay(.1),speaker=c.createGain();
      delay.delayTime.value=.042+ch*(.00075+seat*.0002);
      speaker.gain.value=gain*(ch?.76+seat*.03:1);
      split.connect(delay,ch).connect(speaker).connect(room);
    }
    const echo=c.createDelay(.04),echoLevel=c.createGain();
    echo.delayTime.value=.012;echoLevel.gain.value=.18;
    room.connect(c.destination);room.connect(echo).connect(echoLevel).connect(c.destination);
    const mic=(await c.startRendering()).getChannelData(0);graph.dispose();
    const capture=new OfflineAudioContext(2,f.total,rate);
    await capture.audioWorklet.addModule(url);
    const m=capture.createBuffer(1,f.total,rate);
    for(let i=0;i<mic.length;i++){
      seed=Math.imul(1664525,seed)+1013904223|0;mic[i]+=.00002*seed/2147483648;
    }
    m.copyToChannel(mic,0);
    const probe=new AudioWorkletNode(capture,'ripple-room-probe',{numberOfInputs:1,numberOfOutputs:1,
      channelCount:1,channelCountMode:'explicit',outputChannelCount:[2],processorOptions:options});
    const result=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('capture timeout')),5000);
      probe.onprocessorerror=()=>reject(Error('worklet error'));
      probe.port.onmessage=({data:d})=>{
        if(d.type==='progress')return;
        clearTimeout(timer);
        if(d.samples)resolve(d.samples);else reject(Error('probe '+d.code));
      };
    });
    source(capture,m,probe);probe.connect(capture.destination);
    const [rendered,samples]=await Promise.all([capture.startRendering(),result]);
    probe.port.close();probe.disconnect();
    for(const ch of [0,1])if(peak(rendered.getChannelData(ch))>amplitude+1e-7)throw Error('unexpected output');
    try{return A.analyse(samples,rate,amplitude);}finally{samples.fill(0);}
  }
  output.room=[];
  for(const [level,gain] of [[-36,.06],[-42,.024]]){
    const point=await measure(level,gain,0,null,31);
    const quick=A.combine([point]),pro=A.combine([point,await measure(level,gain,-1,null,32),await measure(level,gain,1,null,33)]);
    async function verify(r){
      const amount=A.proposals(r).neutral.amount;
      return A.combine([await measure(level,gain,0,C.plan(r,{amount}),420)]);
    }
    const a=await verify(quick),b=await verify(pro);
    if (level===-36) {
      output.voices=[];
      for(const [id,recipe] of Object.entries(A.proposals(pro))){
        const c=offline(.35),r=C.create(c),data=tone(c,1600,.09);
        for(const ch of [0,1]){
          const channel=data.getChannelData(ch);
          for(let i=0;i<c.length;i++){
            channel[i]+=.06*Math.sin(2*Math.PI*i*100/rate)+(ch?-.05:.05)*Math.sin(2*Math.PI*i*900/rate);
          }
        }
        source(c,data,r.input);r.output.connect(c.destination);
        r.configure(C.plan(pro,recipe,{device:'speakers'}));
        const y=await c.startRendering(),left=y.getChannelData(0),right=y.getChannelData(1);
        const sideRms=Math.sqrt(mean(left.map((v,i)=>((v-right[i])/2)**2).slice(rate*.1)));
        output.voices.push({id,sideRms:round(sideRms),peak:round(Math.max(peak(left),peak(right)))});
        r.dispose();
      }
    }
    output.room.push({level,gain,before:quick.measured[2],quick:a.measured[2],pro:b.measured[2],quickDelay:a.offsetMs,
      proDelay:b.offsetMs,proBalance:b.offsetDb,proSnr:pro.snrDb,reflection:pro.reflectionMs});
  }
  URL.revokeObjectURL(url);
  output.transport=await transport();
  output.crossfade=await transport(true);
  return output;

  async function transport(crossfade=false){
    // Chromium runs the HTML media clock, decodes generated WAVs and drives
    // the actual Web Audio graph. A silent sink and muted window are required.
    const c=new AudioContext({sampleRate:rate,sinkId:{type:'none'}});
    if(c.sinkId?.type!=='none')throw Error('Silent audio context unavailable');
    const a=new Audio(), tracks=[], log=[];
    for(let t=0;t<4;t++){
      const n=rate*.8,bytes=new ArrayBuffer(44+n*2),view=new DataView(bytes);
      const str=(at,s)=>[...s].forEach((x,i)=>view.setUint8(at+i,x.charCodeAt(0)));
      const put=(at,n)=>view.setUint32(at,n,true);
      str(0,'RIFF');put(4,36+n*2);str(8,'WAVEfmt ');put(16,16);put(20,65537);
      put(24,rate);put(28,rate*2);put(32,16*65536+2);str(36,'data');put(40,n*2);
      for(let i=0;i<n;i++)view.setInt16(44+2*i,3000*Math.sin(2*Math.PI*i*(350+t*20)/rate),true);
      const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
      tracks.push({id:String(t),artist:'P',album:'test',url,path:'sample'+t,bytes});
    }
    let index=0;
    const errors=[];
    window.addEventListener('error',event=>errors.push(event.message));
    window.addEventListener('unhandledrejection',event=>errors.push(String(event.reason)));
    const e=PlaybackEngine.attach({audio:a,context:c,source:c.createMediaElementSource(a),inputNode:c.destination,
      getTrack:()=>tracks[index],getNextTrack:()=>tracks[index+1],canAdvance:()=>true,
      commitTrack(t,transition){index++;log.push(t.id);a.src=t.url;a.load();e.selected(t,{transition});void a.play().catch(()=>{});return true;}});
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const until=async condition=>{for(let i=0;i<220&&!condition();i++)await wait(10);return !!condition();};
    try {
      for(const t of tracks)e.buffers.set(t.id,await c.decodeAudioData(t.bytes));
      if(crossfade)e.settings.crossfadeSeconds=.31;
      else e.settings.albumFlow=true;
      a.addEventListener('ended',()=>e.handlesEnd());
      a.src=tracks[0].url;await c.resume();await a.play();
      if(crossfade){
        if(!await until(()=>!!e.fade?.timeout))throw Error('Missing crossfade '+JSON.stringify(errors));
        await wait(65);
        a.currentTime=.08;
        await until(()=>!a.seeking && !e.fade);
        const cancelled=e.secondary.paused && !e.pendingPromotion && !e.fade;
        if(!await until(()=>!!e.fade?.timeout))throw Error('Missing second fade '+JSON.stringify(errors));
        await wait(55);
        a.defaultPlaybackRate=1.25;a.playbackRate=1.25;e.setRate();
        const retimed=e.fade?.start>0 && e.secondary.playbackRate===1.25;
        await until(()=>index===3);
        return {tracks:[...log],cancelled,retimed,errors};
      }
      if(!await until(()=>e.bufferState?.next && e.clock()>.14))throw Error('Missing PCM prefetch');
      for(let i=0;i<18;i++)a.currentTime=.08+i*.02;
      await until(()=>!a.seeking);await wait(30);
      a.pause();await until(()=>e.bufferState?.paused);
      const frozen=e.clock();await wait(60);const held=e.clock()===frozen;await a.play();
      await until(()=>index===1&&a.readyState>=2&&!a.seeking);
      a.currentTime=.43;
      await wait(55);
      const afterSeek=e.clock()>=.42&&e.clock()<.65;
      await until(()=>index===3);
      return {tracks:[...log],held,afterSeek,sink:c.sinkId.type};
    } finally {a.pause();e.destroy();await c.close();tracks.forEach(t=>URL.revokeObjectURL(t.url));}
  }
}

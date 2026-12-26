'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{spawn}=require('node:child_process');
const crypto=require('node:crypto');
const [file,output,size='common',mode='full',profileOverride]=process.argv.slice(2);
const root=path.resolve(__dirname,'..'),out=path.resolve(output),exe=path.resolve(file);
const legacyReport=new Map([['layout','ui-qa'],['native-ui','menu-motion-qa'],['queue-stress','queue-experience-qa']]).get(mode);
const interfaceTest=mode==='ui-review'||!!legacyReport;
const conditions={common:[1180,780,1.5],wide:legacyReport?[1920,1080,1]:[1480,860,1],small:[820,620,1.5],dpi1:[1180,780,1],dpi2:[1180,780,2],max:[2560,1368,1],tablet:[1024,710,1],tiny:[710,540,1]}[size];
if(!conditions)throw Error('Invalid size');
if(mode==='ui-review'){
  const expected=path.join(root,'work','unified-ui')+path.sep;
  if(!out.startsWith(expected)||profileOverride||fs.existsSync(path.join(out,'profile'))||
      exe!==path.join(root,'node_modules','electron','dist','electron.exe')){
    throw Error('Interface review needs a fresh source profile under work/unified-ui');
  }
  process.env.RIPPLE_NATIVE_QA='background';
}
fs.mkdirSync(out,{recursive:true});
const report={ok:false,checks:[],screenshots:[],conditions:{requested:conditions,native:true},rendererErrors:[],boundaries:[]};
let child,connection,timeout,log='';const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){
  // Windows can assign a low ephemeral port (e.g. 6000) that fetch rejects.
  for(let i=0;i<32;i++){
    const server=net.createServer();
    try{
      await new Promise((resolve,reject)=>server.once('error',reject).listen(crypto.randomInt(49152,65536),'127.0.0.1',resolve));
    }catch(error){if(error.code==='EADDRINUSE'||error.code==='EACCES')continue;throw error;}
    const p=server.address().port;
    await new Promise(r=>server.close(r));
    return p;
  }
  throw Error('No high ephemeral port available for the native inspector');
}
// A portable must extract its application before the renderer can accept CDP.
// Allow for a busy disk without changing any in-app interaction deadlines.
async function connect(port){for(const until=Date.now()+90000;Date.now()<until;){if(child?.exitCode!==null)throw Error('Portable closed during launch');try{const pages=await(await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(800)})).json();const page=pages.find(x=>x.type==='page'&&x.url.endsWith('/src/index.html'));
  if(page){const ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});let seq=0;const requests=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data),p=requests.get(m.id);
      if(m.method==='Runtime.exceptionThrown'){
        const details=m.params.exceptionDetails;
        (report.uncaught||=[]).push((details.exception?.description||details.text).slice(0,480));
        console.error(report.uncaught.at(-1));
      }
      if(p){requests.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}};
    ws.onclose=()=>{for(const p of requests.values())p.reject(Error('Inspector closed'));requests.clear();};
    return{ws,call:(method,params={})=>new Promise((resolve,reject)=>{if(ws.readyState!==WebSocket.OPEN)return reject(Error('Inspector is not open'));const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));})};}}catch{}await wait(120);}throw Error('Native window inspector unavailable');}
async function evaluate(expression){const r=await connection.call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
function assert(pass,message){if(!pass)throw Error(message);report.checks.push(message);}
async function capture(name){await wait(120);const r=await connection.call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));report.screenshots.push(name+'.png');}
async function click(selector){const p=await evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n)throw Error('Missing target '+${JSON.stringify(selector)});n.scrollIntoView({block:'nearest'});const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return{x,y,hit:!!hit&&(hit===n||n.contains(hit)),disabled:n.disabled};})()`);
  assert(p.hit&&!p.disabled,'native pointer reaches '+selector);await connection.call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1});await connection.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1});await wait(100);}
async function key(key,code,virtual){await connection.call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:virtual});await connection.call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:virtual});await wait(160);}
async function start(){const port=await freePort(),env={...process.env,RIPPLE_CAPTURE_WIDTH:String(conditions[0]),RIPPLE_CAPTURE_HEIGHT:String(conditions[1]),RIPPLE_SKIP_GUIDE:'1'};for(const k of ['RIPPLE_CAPTURE_PATH','RIPPLE_CAPTURE_EVAL','ELECTRON_RUN_AS_NODE'])delete env[k];
  if(interfaceTest)report.port=port;
  const args=[...(path.basename(exe).toLowerCase()==='electron.exe'?[root]:[]),`--user-data-dir=${profileOverride?path.resolve(profileOverride):path.join(out,'profile')}`,`--remote-debugging-port=${port}`,`--force-device-scale-factor=${conditions[2]}`,'--disable-features=CalculateNativeWinOcclusion,HardwareMediaKeyHandling'];
  // Keep the startup chord and calibration audio off the user's speakers.
  args.push('--mute-audio');
  const background=env.RIPPLE_NATIVE_QA==='background'&&mode!=='lifecycle';
  if(!background)delete env.RIPPLE_NATIVE_QA;
  else args.push('--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling');
  report.conditions.presentation=background?'isolated background':'desktop';
  if(mode==='fallback'||mode==='reed-field-fallback'||mode==='vinyl-fallback'||mode==='daily-fallback'||mode==='passages-fallback')args.push('--disable-webgl');
  if(mode==='beacon-fallback'||mode==='reed-field-fallback'||mode==='vinyl-fallback'||mode==='daily-fallback'||mode==='passages-fallback'||mode==='coast-light-fallback')args.push('--disable-3d-apis');
  child=spawn(exe,args,{env,windowsHide:true});child.done=new Promise(r=>child.on('close',r));for(const s of[child.stdout,child.stderr])s.on('data',x=>log+=x);
  connection=await connect(port);await connection.call('Runtime.enable');
  if(interfaceTest){
    await connection.call('Network.enable');
    await connection.call('Network.setBlockedURLs',{urls:['http://*','https://*']});
  }
  await evaluate(`(async()=>{const deadline=performance.now()+30000;while(document.readyState==='loading'||!document.body||document.body.classList.contains('app-booting')){if(performance.now()>deadline)throw Error('Startup did not finish after 30 seconds');await new Promise(r=>setTimeout(r,80));}window.__nextErrors=[];window.addEventListener('error',e=>__nextErrors.push(e.message));window.addEventListener('unhandledrejection',e=>__nextErrors.push(String(e.reason)));Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});state.autoHide=false;state.autoRotate=false;${interfaceTest?'':'state.intensity=80;'}setFrameRateLimit(60,false);if(!${interfaceTest||['welcome','daily','daily-fallback','listening-shell','settings-usability','tidal-preview','space-preview','pulse-reel','dissolve-reel','first-open','versions-live','browse-player','catalog','catalog-live','stations','live-quiet','long-listen','mixed-search','mixed-live','rooms','passages','passages-fallback','sound-path','windows-control','flow','audio-routes','audio-lab','audio-memory'].includes(mode)})setMode('immersive');closePanel();closeTrackDetail();switchView('player',{transition:false});})()`);
  if(background)await connection.call('Emulation.setFocusEmulationEnabled',{enabled:true});
  else await evaluate("ripple.windowAction('focus')");
  report.conditions.actual=await evaluate('[innerWidth,innerHeight,devicePixelRatio,document.hidden]');assert(report.conditions.actual[2]===conditions[2]&&!report.conditions.actual[3],'active native renderer and requested DPR');
  report.environment={userAgent:await evaluate('navigator.userAgent'),os:require('node:os').release()};
  report.packagedSource=await require('./verify-runtime-package')(evaluate,exe,root);
  if(!report.packagedSource.sourceRun){
    assert(report.packagedSource.files>50,'source files and preview assets match the current workspace');
    assert(!!report.packagedSource.version,'actual portable version verified');
  }
}
async function closeQAWindow(session){
  if(!session||session.ws.readyState!==WebSocket.OPEN)return;
  let timer;
  try{
    await Promise.race([
      session.call('Runtime.evaluate',{expression:"ripple.windowAction('close')",awaitPromise:false}),
      new Promise(resolve=>{timer=setTimeout(resolve,1650);})
    ]);
  }catch{}finally{clearTimeout(timer);session.ws.close();}
}
function expire(label){
  report.error=label;
  if(connection)void closeQAWindow(connection);
  else child?.kill();
}
async function stop(){if(connection){await closeQAWindow(connection);connection=null;}
  if(child){await Promise.race([child.done,wait(3000)]);if(child.exitCode===null)child.kill();child=null;}}
const seek=seconds=>evaluate(`(async()=>{audio.currentTime=${seconds};const at=performance.now();while((audio.seeking||Math.abs(audio.currentTime-${seconds})>.15)&&performance.now()-at<3000)await new Promise(r=>setTimeout(r,20));if(Math.abs(audio.currentTime-${seconds})>.15)throw Error('Seek not settled');})()`);
async function importAudio() {
  const paths = ['tone.wav', 'calibration-second.wav'].map(name => path.join(root, 'tools/fixtures/audio', name));
  if(process.env.RIPPLE_UI_CHECK==='stage-contact'&&process.env.RIPPLE_REVIEW_FILM==='yes'){
    // Do not cross a forced 8-second fixture loop in the middle of a drag.
    // Extend only this synthetic mono QA signal, inside the isolated profile.
    const src=fs.readFileSync(paths[0]);
    if(src.toString('ascii',36,40)!=='data'||src.readUInt32LE(40)!==src.length-44)
      throw Error('Expected a PCM calibration signal with a 44-byte header');
    const wave=Buffer.concat([src,src.subarray(44),src.subarray(44),src.subarray(44)]);
    wave.writeUInt32LE(wave.length-8,4);wave.writeUInt32LE(wave.length-44,40);
    paths[0]=path.join(out,'stage-test-tone.wav');
    fs.writeFileSync(paths[0],wave,{flag:'wx'});
  }
  await evaluate(`(async () => {
    const tracks = await ripple.importAudioPaths(${JSON.stringify(paths)});
    if (tracks.length !== 2) throw Error('Two local WAV files required');
    state.tracks = tracks;
    for (const track of tracks) {
      await ripple.matchSelect({ trackId: track.id, pure: true });
      track.userConfirmed = true;
    }
    selectTrack(0, false, { deferEnrichment: true });
    ensureAudioAnalysis();
    state.volume = 0;
    applyMasterGain();
    audio.loop = true;
    // The WAV may be ready before the deferred match. Wait for both so the
    // pending "instrumental" result cannot overwrite a scenario's sample lyrics.
    const start = performance.now();
    while (!Number.isFinite(audio.duration) || state.lyricEmptyReason !== 'pure') {
      if (performance.now() - start > 9000) {
        throw Error('Calibration import did not settle: ' + audio.readyState + '/' + state.lyricEmptyReason);
      }
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  })()`);
}
async function sceneTest(scene,quality,name){
  await evaluate(`setQuality(${JSON.stringify(quality)},false);
    state.qualityLevel=${{eco:0,balanced:1,ultra:2}[quality]};
    applyAmbientPreset(${JSON.stringify(scene)},{announce:false});
    new Promise(resolve=>setTimeout(resolve,350)).then(()=>{draw(performance.now(),true)})`);
  if(mode==='fallback'&&scene==='alpine_frost'){
    const deadline=Date.now()+6500;
    while(await evaluate('NextScenes.inspect().softwareWorker')){
      if(Date.now()>deadline)throw Error('Waiting for the mountain plate timed out');
      await wait(45);
    }
    await evaluate('draw(performance.now(),true)');
  }
  await capture(name);
  const data=await evaluate('NextScenes.inspect()');
  assert(data.active===scene&&(!data.error||mode==='fallback'),'new scene visible '+scene+' '+quality);
  if(mode==='fallback'&&scene==='alpine_frost'){
    assert(!data.webgl&&data.softwareSize?.[0]>=500&&!data.softwareWorker,'software ridge ready '+quality);
  }
  return data;
}
(async()=>{try{timeout=setTimeout(()=>expire('Native QA timeout'),interfaceTest||['soak','scene-motion','gallery','previews','light-show'].includes(mode)?450000:180000);await start();
  if(interfaceTest){
    report.conditions.pointerInput=true;
    await require('./ui-review/index.cjs')({
      task:legacyReport?mode:process.env.RIPPLE_UI_CHECK,connection,
      start,stop,wait,capture,evaluate,click,key,importAudio,report,out,assert,
      socket:()=>connection.ws,call:(op,params)=>connection.call(op,params)
    });
    delete report.port;
    report.ok=true;return;
  }
  if(mode==='particles'||mode==='welcome'){
    await require(mode==='welcome'?'./qa-welcome':'./qa-entry-particles')({evaluate,assert,capture,wait,report,click,key});
    report.ok=true;return;
  }
  if(mode==='pulse-reel'){
    await require('./qa-space-preview')({evaluate,connection,assert,wait,report,root,out,click,seek,lightReel:true});
    report.ok=true;return;
  }
  if(mode==='tidal-preview'||mode==='space-preview'||mode==='dissolve-reel'||mode==='first-open'){
    await require('./qa-'+mode)({evaluate,connection,assert,wait,report,root,out,click,seek});
    report.ok=true;return;
  }
  if(['render-default','render-shared','render-restored'].includes(mode)){
    if(!profileOverride)throw Error('Rendering tests need one shared, isolated QA profile');
    await require('./qa-render-preference')({evaluate,assert,capture,wait,report,click,key,mode,call:(...args)=>connection.call(...args)});
    report.ok=true;return;
  }
  await importAudio();report.audio={fixtures:'Real local WAV imports; synthetic calibration signals, not commercial recordings',gain:0};
  if(mode==='vinyl'||mode==='vinyl-fallback'){
    await require('./qa-vinyl')({evaluate,assert,capture,wait,report,click,key,mode,connection});report.ok=true;return;
  }
  if(mode==='daily-picks'||mode==='picks-live'||mode==='light-show'){
    await require(mode==='light-show'?'./qa-light-show':'./qa-daily-picks')({evaluate,assert,capture,wait,report,click,key,mode,connection,seek,out});report.ok=true;return;
  }
  if(mode==='exit-motion'){
    await require('./qa-exit-motion')({evaluate,assert,click,key,wait,capture,report});
    report.rendererErrors=await evaluate('__nextErrors');
    const start=Date.now();
    await click('[data-window=close]');
    assert(await evaluate('WindowMotion.inspect().pending&&ParticleMotes.inspect().windowLight==="close"'),'native title bar requests a single dissolve');
    const code=await Promise.race([child.done,wait(5500).then(()=>-1)]);
    report.closeMs=Date.now()-start;
    assert(code===0&&report.closeMs>=550,'ordinary close exits the process cleanly after visible animation');
    connection.ws.close();connection=null;child=null;
    report.ok=report.rendererErrors.length===0;return;
  }
  const audioSuites={'audio-routes':834,'audio-lab':835,'audio-memory':836};
  if(Object.hasOwn(audioSuites,mode)){
    const id=audioSuites[mode], requested=report.conditions;
    // Earlier sound checks read a tuple. Retain the native report schema.
    try{
      report.conditions=conditions;
      await require('./qa-'+id+'-checks').run({evaluate,call:(...args)=>connection.call(...args),click,capture,assert,wait,report,out});
    }finally{report.conditions=requested;}
    report.ok=true;return;
  }
  if(['catalog','catalog-live','stations','live-quiet','sound-path','daily','daily-fallback','long-listen','windows-control','flow','mixed-search','mixed-live','versions-live','rooms','passages','passages-fallback','coast-light','coast-light-fallback','reed-field','reed-field-fallback','browse-player'].includes(mode)){
    if(mode==='catalog-live'||mode==='stations'||mode==='mixed-live'||mode==='versions-live'||mode==='long-listen'){
      clearTimeout(timeout);timeout=setTimeout(()=>expire('Live QA timeout'),mode==='long-listen'?1500000:330000);
    }
    const fallback=mode.endsWith('-fallback');
    await require('./qa-'+(fallback?mode.slice(0,-9):mode))({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,root,seek,click,key,fallback});
    report.ok=true;return;
  }
  if(mode==='blind-room'){
    await require('./qa-blind-room')({evaluate,connection,assert,capture,wait,report,root,out,seek,click,key,importAudio});
    report.ok=true;return;
  }
  if(mode==='settings-route'){
    await require('./qa-settings-route')({evaluate,connection,assert,capture,wait,report,root,out,seek,click,key,importAudio});
    report.ok=true;return;
  }
  if(mode==='feature-stage'){
    await require('./qa-feature-stage')({evaluate,connection,assert,capture,wait,report,root,out,seek,click,key,importAudio});
    report.ok=true;return;
  }
  if(mode==='night-visual'){
    await require('./qa-night-visual')({evaluate,connection,assert,capture,wait,report,root,out,seek,click,key,importAudio});
    report.ok=true;return;
  }
  if(mode==='stage-output'){
    await require('./qa-stage-output')({evaluate,connection,assert,capture,wait,report,root,out,seek,click,key,importAudio});
    report.ok=true;return;
  }
  if(mode==='stage-library'){
    await require('./qa-stage-library')({evaluate,connection,assert,capture,wait,report,root,out,seek,click,key,importAudio});
    report.ok=true;return;
  }
  if(mode==='listening-shell'){
    await require('./qa-listening-shell')({evaluate,connection,assert,capture,wait,report,click,key});
    report.ok=true;return;
  }
  if(mode==='settings-usability'){
    await require('./qa-settings-usability')({evaluate,connection,assert,capture,wait,report,root,out,seek,click,key,importAudio});
    report.ok=true;return;
  }
  if(mode==='settings-page'){
    await require('./qa-settings-page')({evaluate,connection,assert,capture,wait,report,root,out,seek,click,key,importAudio});
    report.ok=true;return;
  }
  if(mode==='previews'){
    await require('./qa-gallery')({evaluate,assert,capture,wait,report,seek,out,previews:true});
    report.ok=true;return;
  }
  if(['train','scene-motion','alpine-motion','fields','gallery','architecture','scenic','writing','city-lights','weather-stability','paper-proof','editions','interface-flow'].includes(mode)){
    const alpineOnly=mode==='alpine-motion';
    await require('./qa-'+(alpineOnly?'scene-motion':mode))({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,root,out,seek,click,key,alpineOnly});
    report.ok=true;return;
  }
  if(mode==='optics'){
    await require('./qa-optics')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report});
    report.ok=true;return;
  }
  if(mode==='beacon'||mode==='beacon-fallback'){
    await require('./qa-beacon')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,click,key,fallback:mode==='beacon-fallback'});
    report.ok=true;return;
  }
  if(mode==='artwork-continuity'){
    await require('./qa-artwork-continuity')({evaluate,assert,capture,wait,report});
    report.ok=true;return;
  }
  if(mode==='artwork'){
    await require('./qa-artwork')({evaluate,assert,capture,wait,report});
    report.ok=true;return;
  }
  if(mode==='motion'){
    await require('./qa-motion-feedback')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,seek});
    report.ok=true;return;
  }
  if(mode==='collage-camera'){
    await require('./qa-collage-camera')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,seek,click,key});
    report.ok=true;return;
  }
  if(mode==='lyric-library'){
    await require('./qa-lyric-library')({evaluate,assert,capture,wait,report,seek,click,key,out});
    report.ok=true;return;
  }
  if(mode==='stage-compare'){
    await require('./qa-stage-compare')({evaluate,assert,capture,wait,report,seek,click,key});
    report.ok=true;return;
  }
  if(mode==='rehearsal'){
    await require('./qa-rehearsal')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,seek,click});
    report.ok=true;return;
  }
  if(mode==='pv-focus'){
    await require('./qa-pv-focus')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,seek,click});
    report.ok=true;return;
  }
  if(mode==='pv-light'){
    await require('./qa-pv-light')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,seek,out});
    report.ok=true;return;
  }
  if(mode==='pv-duet'){
    await require('./qa-pv-duet')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,seek});
    report.ok=true;return;
  }
  if(mode==='pv-overlap'){
    await require('./qa-pv-overlap')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,seek});
    report.ok=true;return;
  }
  if(mode==='pv-captions'){
    await require('./qa-pv-captions')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,seek,click});
    report.ok=true;return;
  }
  if(mode==='held-seek'){
    await require('./qa-held-seek')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,seek});
    report.ok=true;return;
  }
  if(mode==='bamboo'){
    await require('./qa-bamboo')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,click,seek,root,out});
    report.ok=true;return;
  }
  if(mode==='stage'){
    await require('./qa-stage-surface')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,click,seek});
    report.ok=true;return;
  }
  if(mode==='restart'){
    const entries=await evaluate('SegmentBookmarks.inspect().entries');assert(entries.some(x=>x.label==='重启可见的片段'),'bookmark survives isolated-profile restart');
    assert(await evaluate("SegmentBookmarks.list().some(x=>x.label==='重启可见的片段'&&x.startSeconds===1.2&&x.endSeconds===2.4)"),'reimported current track identity and fingerprint recover the saved audio range');
    await evaluate('openTrackDetail()');await wait(240);await capture('restored-bookmarks');report.ok=true;return;
  }
  if(mode==='bands'){
    report.bandSamples=[];
    const files=['cyber-low.wav','cyber-mid.wav','cyber-high.wav'].map(f=>path.join(root,'tools/fixtures/audio',f));
    await evaluate(`(async()=>{const tracks=await ripple.importAudioPaths(${JSON.stringify(files)});if(tracks.length!==3)throw Error('Three frequency WAVs required');for(const t of tracks){await ripple.matchSelect({trackId:t.id,pure:true});t.userConfirmed=true;}state.tracks=tracks;})()`);
    for(const scene of ['alpine_frost','bamboo_dawn','dusk_beacon']){
      await evaluate(`applyAmbientPreset(${JSON.stringify(scene)},{announce:false});setPlaybackIntent(false);audio.pause()`);await wait(280);await capture(scene+'-static');
      for(let i=0;i<3;i++){
        await evaluate(`(async()=>{selectTrack(${i},false,{deferEnrichment:true});audio.loop=true;setPlaybackIntent(true);await playAudio();})()`);await wait(2000);
        const sample=await evaluate('({...AudioVisualFeatures.value})'),key=['low','mid','high'][i];report.bandSamples.push({scene,key,...sample});
        // These are averages over unequal bandwidths. A narrow high tone is
        // diluted across far more FFT bins than the low tone; compare the
        // channel and centroid response, rather than imposing equal levels.
        const previous=report.bandSamples.slice(-3,-1);
        assert(sample[key]>.001&&sample.playing&&sample.generation>0,'shared features respond to actual '+key+' WAV in '+scene);
        if(i>0)assert(sample.centroid>previous.at(-1).centroid*1.3,'spectral centroid increases with actual '+key+' frequency in '+scene);
        if(i===2)assert(sample.high>previous[0].high&&sample.high>previous[1].high,'high WAV raises the high channel above the low and mid fixtures in '+scene);
        await capture(scene+'-'+key);
      }
    }
    report.boundaries.push('Three real WAV files carry synthetic band signals; these tests do not establish subjective response to commercial music genres');report.ok=true;return;
  }
  if(mode==='soak'){
    report.performance=[];
    for(const scene of ['alpine_frost','bamboo_dawn'])for(const quality of ['eco','balanced','ultra']){
      await sceneTest(scene,quality,scene+'-'+quality);await evaluate("state.playMode='one';syncPlayModeButton();setPlaybackIntent(true);void playAudio();");
      const sample=await evaluate(`(async()=>{const intervals=[],submit=[],longTasks=[],rafIntervals=[];const observer=new PerformanceObserver(list=>longTasks.push(...list.getEntries().map(x=>x.duration)));observer.observe({type:'longtask',buffered:false});let prior=0,priorRaf=0,begin=0;
        const originalBegin=ExperienceTools.frameBegin,originalEnd=ExperienceTools.frameEnd,originalAdapt=adaptQuality,originalGpuFrame=SceneGpuTiming.frame;
        // Pin the internal middle geometry tier for a controlled matrix. This
        // is recorded separately from a user's normal adaptive AUTO behavior.
        if(${JSON.stringify(quality)}==='balanced'){adaptQuality=()=>{};state.qualityLevel=state.effectsQuality=1;resizeCanvas();}
        SceneGpuTiming.frame=(time,_active,scope)=>originalGpuFrame(time,true,scope);
        ExperienceTools.frameBegin=function(now,...args){begin=performance.now();if(prior)intervals.push(begin-prior);prior=begin;return originalBegin(now,...args);};
        ExperienceTools.frameEnd=function(){submit.push(performance.now()-begin);return originalEnd();};
        let gpuSegment;const start=performance.now();try{while(performance.now()-start<60000){await new Promise(r=>requestAnimationFrame(r));const now=performance.now();if(priorRaf)rafIntervals.push(now-priorRaf);priorRaf=now;}gpuSegment=SceneGpuTiming.inspect();}
        finally{ExperienceTools.frameBegin=originalBegin;ExperienceTools.frameEnd=originalEnd;adaptQuality=originalAdapt;SceneGpuTiming.frame=originalGpuFrame;SceneGpuTiming.suspend();observer.disconnect();}
        const stats=values=>{values.sort((a,b)=>a-b);return{n:values.length,p50:values[Math.floor(values.length*.5)]??null,p95:values[Math.floor(values.length*.95)]??null,max:values.at(-1)??null}};
        return{visible:!document.hidden,playback:{paused:audio.paused,wanted:state.playbackWanted,mode:state.playMode,time:audio.currentTime,features:{...AudioVisualFeatures.value}},frameIntervalsMs:stats(intervals),jsSubmitMs:stats(submit),rafIntervalMs:stats(rafIntervals),longTasksMs:stats(longTasks),renderer:NextScenes.inspect(),durationSeconds:(performance.now()-start)/1000,gpuSegment,chromiumCompositorMs:null,conditions:[innerWidth,innerHeight,devicePixelRatio]};})()`);
      assert(!sample.playback.paused&&sample.playback.wanted&&sample.playback.mode==='one','real WAV remains playing throughout the visible sample '+scene+' '+quality);
      report.performance.push({scene,quality,...sample});fs.writeFileSync(path.join(out,'next-stage-qa.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({scene,quality,p95:sample.frameIntervalsMs.p95,js:sample.jsSubmitMs.p95}));
    }report.ok=true;return;
  }
  if(mode==='lifecycle'){
    report.resources=[];await evaluate("setPlaybackIntent(true);void playAudio();setQuality('eco',false)");
    const sceneIds=await evaluate('SceneRegistry.items.filter(x=>!x.modeOnly).map(x=>x.id)');
    for(let i=0;i<72;i++){
      const id=sceneIds[i%sceneIds.length];await evaluate(`setScene(${JSON.stringify(id)});setAtmosphere('none')`);await wait(60);
      if((i+1)%24===0){const counters=await evaluate('({next:NextScenes.inspect(),cinema:SceneCinema.inspect(),materials:SceneMaterials.inspect(),transition:SceneTransitions.status(),preview:SceneBrowser.inspect()})');
        assert(counters.next.programs<=5&&counters.next.contexts<=1&&counters.cinema.programs<=3&&counters.materials.plates<=3&&counters.next.raf===0&&counters.preview.raf===0,'bounded resources after '+(i+1)+' scene switches');report.resources.push(counters);}
    }
    await evaluate("setScene('bamboo_dawn');setAtmosphere('bamboo_leaves');setMode('lite');setMode('immersive');setMode('lite');setMode('immersive')");await wait(550);await capture('rapid-modes');
    assert(await evaluate("state.mode==='immersive'&&NextScenes.inspect().active==='bamboo_dawn'"),'rapid forward and reverse mode switches settle to last request');
    await evaluate('openPanel("visual");UiLayout.reveal(".scenes")');await wait(350);
    const boxes=[];for(const material of ['default','frosted','liquid']){await evaluate(`applyMaterial(${JSON.stringify(material)})`);await wait(120);boxes.push(await evaluate("['#sceneCategories','.scene-grid','#sceneSearch'].map(s=>{const r=$(s).getBoundingClientRect();return[r.x,r.y,r.width,r.height]})"));}
    assert(boxes.every(b=>JSON.stringify(b)===JSON.stringify(boxes[0])),'three menu materials retain exact layout coordinates');report.materialGeometry=boxes;
    await evaluate("closePanel();window.__hiddenBefore=NextScenes.inspect().time;ripple.windowAction('minimize')");await wait(600);
    report.visibility={hidden:await evaluate('document.hidden'),during:await evaluate('NextScenes.inspect().time')};
    // Maximize is an existing native window action and restores a minimized
    // Windows window; unmaximize returns to the configured acceptance size.
    await evaluate("ripple.windowAction('maximize')");await wait(350);await evaluate("ripple.windowAction('maximize')");await wait(350);
    report.visibility.after=await evaluate('({hidden:document.hidden,time:NextScenes.inspect().time,frames:state.renderFrame,wake:state.renderWakeTimer})');
    assert(report.visibility.hidden&&!report.visibility.after.hidden,'actual native minimize and restore report correct visibility');
    assert(await evaluate('NextScenes.inspect().time-__hiddenBefore<.7'),'hidden elapsed time is not replayed as accumulated displacement');
    await capture('restored-window');report.ok=true;return;
  }
  await seek(1);await evaluate('ListeningTools.open()');await wait(420);await click('#lyricLater');await click('#lyricLater');
  assert(await evaluate('ListeningTools.offset()===200'),'native calibration applies +200 ms');
  // The second line starts at media time 1.2 s after this calibration.
  // Only the current line exposes bookmark buttons.
  await seek(1.5);
  await evaluate("closePanel();setLyrics([{t:0,text:'校准歌词段落一'},{t:1,text:'校准歌词段落二'},{t:3,text:'校准歌词段落三'},{t:7,text:'结尾'}]);toggleLyricStage(true)");await wait(350);
  await click('[data-lyric-index="1"][data-lyric-action="save"]');
  assert(await evaluate('SegmentBookmarks.list().some(e=>e.startSeconds===1.2&&e.endSeconds===3.2)'),'lyric bookmark saves actual audio time exactly once');
  await evaluate('toggleLyricStage(false);openTrackDetail("marks")');await wait(240);
  await evaluate("$('#bookmarkListSection').scrollIntoView({block:'center'})");await capture('bookmarks-detail');
  await click('#bookmarkAddPoint');await capture('bookmark-editor');
  await evaluate("$('#bookmarkLabel').value='单点位置';$('#bookmarkStart').value='4';$('#bookmarkEnd').value=''");await click('#bookmarkEditor button[type="submit"]');
  assert(await evaluate("SegmentBookmarks.list().some(e=>e.label==='单点位置'&&e.startSeconds===4&&e.endSeconds==null)"),'point bookmark saves without lyrics or range');
  await click('#bookmarkList [data-bookmark-edit]');await key('Escape','Escape',27);
  assert(await evaluate("!SegmentBookmarks.editorOpen()&&$('#trackDetailOverlay').classList.contains('show')&&document.activeElement.dataset.bookmarkEdit"),'Esc returns one level and restores bookmark focus');
  await click('#bookmarkList [data-bookmark-edit]');await evaluate("$('#bookmarkLabel').value='重启可见的片段';$('#bookmarkStart').value='1.2';$('#bookmarkEnd').value='2.4'");await click('#bookmarkEditor button[type="submit"]');
  assert(await evaluate("SegmentBookmarks.list().some(e=>e.label==='重启可见的片段'&&e.endSeconds===2.4)"),'name and range editing persist');
  await click('#bookmarkList .bookmark-row:last-child button:last-child');
  assert(await evaluate('SegmentBookmarks.list().length===1'),'deleting a bookmark keeps the other segment');
  await evaluate("[...$('#trackDetailOverlay').querySelectorAll('button,input,select,textarea,[href],[tabindex]')].filter(n=>n.tabIndex>=0&&!n.hidden&&n.getClientRects().length).at(-1).focus()");await key('Tab','Tab',9);
  assert(await evaluate("document.activeElement.id==='toastAction'"),'detail modal Tab cycle reaches the shared undo action');
  await click('#toastAction');
  assert(await evaluate('SegmentBookmarks.list().length===2'),'existing toast undo restores the removed bookmark');
  await click('#bookmarkList .bookmark-row button:nth-child(2)');await wait(220);
  assert(await evaluate('ListeningTools.status().enabled&&ListeningTools.status().a===1.2&&ListeningTools.status().b===2.4&&!audio.paused'),'range playback reuses active A/B and the existing audio engine');
  await seek(2.32);await wait(320);assert(await evaluate('audio.currentTime<1.95&&state.current===0'),'actual audio crosses B and loops to A without selecting another song');
  await evaluate("setPlaybackIntent(false);audio.pause();closeTrackDetail();ListeningTools.open()");await wait(300);await click('#lyricLater');await evaluate('closePanel()');
  assert(await evaluate('SegmentBookmarks.list()[0].startSeconds===1.2'),'later lyric offset does not move stored audio bookmark');
  await evaluate("openTrackDetail();window.__staleBookmarkButton=$('#bookmarkList .bookmark-jump');selectTrack(1,false,{deferEnrichment:true})");await wait(250);
  await evaluate('__staleBookmarkButton.click()');assert(await evaluate('state.current===1&&audio.currentTime<.2&&!ListeningTools.status().enabled'),'detached old bookmark callback cannot seek the newly selected track');
  await evaluate('selectTrack(0,false,{deferEnrichment:true});closeTrackDetail();ListeningTools.clear();openPanel("visual");UiLayout.reveal(".scenes")');await wait(420);
  assert(await evaluate("$('.scene-grid').children.length===31&&$('.scene[data-scene=dusk_beacon]')?.hasAttribute('aria-pressed')&&$('.scene[data-scene=rain_platform]')?.hasAttribute('aria-pressed')&&$('.scene[data-scene=bamboo_dawn]')?.hasAttribute('aria-pressed')&&$('[data-ambient-preset=sanctuary] span').textContent===AMBIENT_PRESETS.sanctuary.label&&$('[data-ambient-preset=sanctuary] small').textContent.includes('天穹圣殿')"),'background and narrative cards and the sanctuary preset use the registered copy');
  const playbackIdentity=await evaluate('({id:state.tracks[state.current].id,generation:state.trackSelectionGeneration,src:audio.currentSrc})');
  await click('[data-scene-category="建筑"]');assert(await evaluate("$$('.scene-grid .scene:not([hidden])').map(x=>x.dataset.scene).sort().join(',')==='metal_tide,sanctum,tidal'"),'architecture category narrows scene list');
  await click('[data-scene-category="全部"]');await click('#sceneSearch');await connection.call('Input.insertText',{text:'山'});await wait(160);
  assert(await evaluate("$$('.scene-grid .scene:not([hidden])').some(n=>n.dataset.scene==='alpine_frost')"),'native text input searches registered keywords');
  await click('#sceneSearchClear');await click('[data-scene-category="自然"]');
  const categoryBox=await evaluate("(()=>{const bar=$('#sceneCategories').getBoundingClientRect(),list=$('.scene-grid').getBoundingClientRect(),panel=$('#effectPanel').getBoundingClientRect();return{panelTop:panel.y,bar:{x:bar.x,y:bar.y,bottom:bar.bottom,height:bar.height},list:{x:list.x,y:list.y,bottom:list.bottom,height:list.height},visibleListHeight:Math.min(list.bottom,panel.bottom)-list.y,viewport:[innerWidth,innerHeight]};})()");
  report.categoryLayout=categoryBox;assert(categoryBox.bar.bottom<=categoryBox.list.y+2&&categoryBox.list.height>=120,'category toolbar precedes the scene gallery');await capture('scene-categories');
  if(size==='small')assert(categoryBox.list.y-categoryBox.panelTop<conditions[1]/2&&categoryBox.visibleListHeight>=120,'small-window fixed controls occupy less than half the height and leave a visible list');
  await connection.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:20,y:80});
  // Pointer focus intentionally doesn't preview a card. Traverse with real
  // Tab events so Chromium applies :focus-visible as it does for keyboard users.
  for(let i=0;i<32&&!await evaluate("document.activeElement.matches('.scene[data-scene=alpine_frost]')");i++)await key('Tab','Tab',9);
  await wait(420);
  assert(await evaluate("SceneBrowser.inspect().preview==='alpine_frost'&&SceneBrowser.inspect().raf===0"),'keyboard preview uses one local snapshot and zero animation loops');
  await evaluate('closePanel()');assert(await evaluate('!SceneBrowser.inspect().preview&&!SceneBrowser.inspect().pending'),'closing settings cancels the preview timer and image');
  assert(JSON.stringify(playbackIdentity)===JSON.stringify(await evaluate('({id:state.tracks[state.current].id,generation:state.trackSelectionGeneration,src:audio.currentSrc})')),'browsing and preview leave current source and selection generation intact');
  await evaluate("ListeningDesign.go('immersive')");
  for(const scene of ['alpine_frost','bamboo_dawn'])for(const quality of ['eco','balanced','ultra'])await sceneTest(scene,quality,scene+'-'+quality);
  if(mode==='fallback'){
    const stopped=await evaluate(`(()=>{
      const temp=document.createElement('canvas');
      temp.width=851;temp.height=493;
      const render=sun=>NextScenes.render(temp.getContext('2d'),'alpine_frost',{
        width:temp.width,height:temp.height,quality:2,ridge:1,cloud:.8,sun,now:performance.now(),intensity:.8
      });
      render(.73);render(.42);render(.5);
      const active=NextScenes.inspect().softwareWorker;
      NextScenes.suspend();
      const after=NextScenes.inspect();
      return active&&!after.softwareWorker&&!after.active;
    })()`);
    assert(stopped,'a pending sky update is cancelled when the room closes');
  }
  await evaluate("state.lyrics=[];state.lyricEmptyReason='pure';state.lyricIndex=-2;updateLyricsDisplay()");await capture('bamboo-pure');
  assert(await evaluate("getComputedStyle($('#focusLyricTrans')).color==='rgb(214, 201, 191)'&&getComputedStyle($('#miniLyric .ml-trans')).color==='rgb(214, 201, 191)'"),'bamboo empty-lyric explanation remains readable in both player modes');
  await evaluate("state.lyricTrans=true;setLyrics([{t:0,text:'音乐经过林间，留下微小的回声',trans:'石阶上的回声'},{t:1,text:'把喜欢的这一段，留给下一次聆听',trans:'留到下一次聆听'},{t:3,text:'晨光从叶尖缓缓落下'}]);state.lyricIndex=-2;updateLyricsDisplay()");await capture('bamboo-lyrics');
  assert(await evaluate("['#focusLyricMain','#miniLyric'].every(s=>{const c=getComputedStyle($(s));return c.color==='rgb(246, 237, 226)'&&c.webkitTextFillColor==='rgb(246, 237, 226)'})"),'bamboo main and mini lyrics render warm ivory text without a gradient');
  const inks=await evaluate(`(async()=>{
    const ink=async value=>{
      ListeningPersonalization.set('captionInk',value);
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return [getComputedStyle($('#focusLyricMain')).webkitTextFillColor,getComputedStyle($('#focusLyricTrans')).color];
    };
    const saved=document.body.dataset.captionInk;
    try { return [await ink('dark'),await ink('cool')]; }
    finally { await ink(saved); }
  })()`);
  assert(inks[0][0]==='rgb(32, 42, 44)'&&inks[1][1]==='rgb(194, 216, 232)','manual caption and translation ink override the bamboo palette');
  // The standard card and reading room now follow the application theme.
  // Check both schemes through the real room switch, including text fill.
  const checkInk=async (selectors,theme)=>evaluate(`(${((selectors,theme)=>selectors.every(selector=>{
    const n=document.querySelector(selector);
    if(!n||!n.getClientRects().length)return false;
    const style=getComputedStyle(n),rgb=style.color.match(/[0-9.]+/g)?.slice(0,3).map(Number);
    if(!rgb||style.webkitTextFillColor!==style.color)return false;
    const y=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
    return theme==='light'?y<130:y>144;
  })).toString()})(${JSON.stringify(selectors)},'${theme}')`);
  await seek(1.5);
  for(const theme of ['light','dark']){
    await evaluate(`Appearance.set('${theme}');ListeningDesign.go('standard')`);await wait(590);
    await capture('bamboo-lite-'+theme);
    assert(await checkInk(['#trackTitle','#trackArtist','#trackAlbum','#miniLyric','#miniLyric .ml-trans'],theme),'standard player title, lyrics and translation follow '+theme+' surfaces');
    await evaluate("ListeningDesign.go('lyrics')");await wait(610);
    await capture('bamboo-reading-'+theme);
    assert(await checkInk(['.lyric-line.active','#readingStatus .lyric-actions button'],theme),'reading line and action ink follow '+theme+' surfaces');
  }
  await evaluate("Appearance.set('light');ListeningDesign.go('immersive')");await wait(540);
  await evaluate("state.tune.bamboo_dawn={...(state.tune.bamboo_dawn||{}),beam:0};draw(performance.now(),true)");await capture('bamboo-shade');
  await evaluate("state.tune.bamboo_dawn={...(state.tune.bamboo_dawn||{}),beam:70};draw(performance.now(),true)");
  const before=await evaluate("(()=>{state.tune.bamboo_dawn.pace=0;return NextScenes.inspect().time})()");
  await wait(280);
  assert(Math.abs(await evaluate('NextScenes.inspect().time')-before)<.03,'zero speed freezes integrated scene time');
  await evaluate("state.tune.bamboo_dawn.pace=65;setAtmosphere('none');state.comfortMotion=true;syncComfortMotion()");await capture('bamboo-comfort');
  await evaluate("state.comfortMotion=false;syncComfortMotion();setPlaybackIntent(false);audio.pause();setScene('alpine_frost');setAtmosphere('frost_needles')");
  assert(await evaluate('AudioVisualFeatures.value.onset===0'),'paused music does not synthesize transient events');
  // Sample and stop within one renderer task. A frame can land between CDP calls.
  const quietTime=await evaluate('(()=>{state.intensity=0;return NextScenes.inspect().time})()');
  await wait(180);
  assert(await evaluate('NextScenes.inspect().time')===quietTime,'zero visual intensity stops new scene simulation');await evaluate('state.intensity=80');
  if(mode!=='fallback'){
    // Actual context loss/restoration through the production-owned canvas.
    await evaluate("window.__contextExtension=NextScenes.surface().getContext('webgl2').getExtension('WEBGL_lose_context');__contextExtension.loseContext()");await wait(120);
    assert(await evaluate('NextScenes.inspect().lost'),'actual WebGL context loss is handled');
    await evaluate('__contextExtension.restoreContext()');await wait(320);await evaluate('draw(performance.now(),true)');
    assert(await evaluate('NextScenes.inspect().webgl&&!NextScenes.inspect().lost&&!NextScenes.inspect().error'),'actual restored WebGL context recreates its mesh and program');
  }
  await evaluate("persistLibrary();localStorage.setItem('qa-next-saved',JSON.stringify(SegmentBookmarks.list()))");
  report.bookmarks=await evaluate('SegmentBookmarks.inspect()');report.renderer=await evaluate('NextScenes.inspect()');
  report.boundaries.push('Input.insertText and CDP native clicks tested; operating-system IME candidate window not tested','Output hardware and live online authorization unchanged and not verified','Music mapping checked with local synthetic WAV; commercial recordings not present in workspace','Soak mode samples supported WebGL segments and records Chromium compositing time as unavailable');
  report.ok=true;
}catch(error){report.error=report.error||error.stack;}finally{if(report.error)report.ok=false;if(connection){try{report.rendererErrors=await evaluate('__nextErrors');report.gpu=await evaluate("(()=>{const g=NextScenes.surface()?.getContext('webgl2');if(!g)return null;const ext=g.getExtension('WEBGL_debug_renderer_info');return{renderer:g.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:g.RENDERER),vendor:g.getParameter(ext?ext.UNMASKED_VENDOR_WEBGL:g.VENDOR),version:g.getParameter(g.VERSION)}})()");}catch{}}report.ok=report.ok&&report.rendererErrors.length===0&&!report.uncaught?.length;await stop();clearTimeout(timeout);delete report.port;
  fs.writeFileSync(path.join(out,(legacyReport||'next-stage-qa')+'.json'),JSON.stringify(report,null,2));
  fs.writeFileSync(path.join(out,(legacyReport||'native')+'.log'),log);console.log(JSON.stringify({ok:report.ok,checks:report.checks.length,error:report.error,rendererErrors:report.rendererErrors}));if(!report.ok)process.exitCode=1;}})();

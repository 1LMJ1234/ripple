'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{spawn}=require('node:child_process');
const crypto=require('node:crypto'),asar=require('@electron/asar'),{fileURLToPath}=require('node:url');
const [file,output,size='common',mode='full',profileOverride]=process.argv.slice(2);
const root=path.resolve(__dirname,'..'),out=path.resolve(output),exe=path.resolve(file);
const conditions={common:[1180,780,1.5],small:[820,620,1.5],dpi1:[1180,780,1],dpi2:[1180,780,2]}[size];
if(!conditions)throw Error('Invalid size');fs.mkdirSync(out,{recursive:true});
const report={ok:false,checks:[],screenshots:[],conditions:{requested:conditions,native:true},rendererErrors:[],boundaries:[]};
let child,connection,timeout,log='';const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const p=server.address().port;await new Promise(r=>server.close(r));return p;}
async function connect(port){for(let i=0;i<150;i++){try{const pages=await(await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(800)})).json();const page=pages.find(x=>x.type==='page'&&x.url.endsWith('/src/index.html'));
  if(page){const ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});let seq=0;const requests=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data),p=requests.get(m.id);if(p){requests.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}};
    ws.onclose=()=>{for(const p of requests.values())p.reject(Error('Inspector closed'));requests.clear();};
    return{ws,call:(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));})};}}catch{}await wait(120);}throw Error('Native window inspector unavailable');}
async function evaluate(expression){const r=await connection.call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
function assert(pass,message){if(!pass)throw Error(message);report.checks.push(message);}
async function capture(name){await wait(120);const r=await connection.call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));report.screenshots.push(name+'.png');}
async function click(selector){const p=await evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n)throw Error('Missing target '+${JSON.stringify(selector)});n.scrollIntoView({block:'nearest'});const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return{x,y,hit:!!hit&&(hit===n||n.contains(hit)),disabled:n.disabled};})()`);
  assert(p.hit&&!p.disabled,'native pointer reaches '+selector);await connection.call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1});await connection.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1});await wait(100);}
async function key(key,code,virtual){await connection.call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:virtual});await connection.call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:virtual});await wait(160);}
async function start(){const port=await freePort(),env={...process.env,RIPPLE_CAPTURE_WIDTH:String(conditions[0]),RIPPLE_CAPTURE_HEIGHT:String(conditions[1]),RIPPLE_SKIP_GUIDE:'1'};for(const k of ['RIPPLE_CAPTURE_PATH','RIPPLE_CAPTURE_EVAL','ELECTRON_RUN_AS_NODE'])delete env[k];
  const args=[...(path.basename(exe).toLowerCase()==='electron.exe'?[root]:[]),`--user-data-dir=${profileOverride?path.resolve(profileOverride):path.join(out,'profile')}`,`--remote-debugging-port=${port}`,`--force-device-scale-factor=${conditions[2]}`,'--disable-features=CalculateNativeWinOcclusion,HardwareMediaKeyHandling'];
  // Keep the startup chord and calibration audio off the user's speakers.
  args.push('--mute-audio');
  if(mode==='fallback')args.push('--disable-webgl');child=spawn(exe,args,{env,windowsHide:true});child.done=new Promise(r=>child.on('close',r));for(const s of[child.stdout,child.stderr])s.on('data',x=>log+=x);
  connection=await connect(port);await connection.call('Runtime.enable');await evaluate(`(async()=>{while(!document.body||document.body.classList.contains('app-booting'))await new Promise(r=>setTimeout(r,80));window.__nextErrors=[];window.addEventListener('error',e=>__nextErrors.push(e.message));window.addEventListener('unhandledrejection',e=>__nextErrors.push(String(e.reason)));Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});state.autoHide=false;state.autoRotate=false;state.intensity=80;setFrameRateLimit(60,false);setMode('immersive');closePanel();closeTrackDetail();switchView('player',{transition:false});})()`);
  await evaluate("ripple.windowAction('focus')");
  report.conditions.actual=await evaluate('[innerWidth,innerHeight,devicePixelRatio,document.hidden]');assert(report.conditions.actual[2]===conditions[2]&&!report.conditions.actual[3],'visible native window and requested DPR');
  report.environment={userAgent:await evaluate('navigator.userAgent'),os:require('node:os').release()};
  const runtimeURL=await evaluate('location.href');
  if(runtimeURL.includes('.asar/')){
    const runtimeFile=fileURLToPath(runtimeURL),archive=runtimeFile.slice(0,runtimeFile.indexOf('.asar')+5),hash=data=>crypto.createHash('sha256').update(data).digest('hex');let files=0;
    function visit(directory){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name),nativeRelative=path.relative(root,file),relative=nativeRelative.replaceAll('\\','/');if(relative.startsWith('src/services/music/test/'))continue;if(entry.isDirectory())visit(file);else{if(hash(asar.extractFile(archive,nativeRelative))!==hash(fs.readFileSync(file)))throw Error('Actual portable contains stale source '+relative);files++;}}}
    visit(path.join(root,'src'));const pkg=JSON.parse(asar.extractFile(archive,'package.json'));assert(pkg.version===JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version,'actual portable archive version matches the current package');
    report.packagedSource={runtimeURL,archiveSha256:hash(fs.readFileSync(archive)),files,exeSha256:hash(fs.readFileSync(exe)),executable:exe};assert(files>50,'all source files and preview assets inside the actual running portable match the workspace');
  }
}
async function stop(){if(connection){try{await evaluate("ripple.windowAction('close')");}catch{}connection.ws.close();connection=null;}
  if(child){await Promise.race([child.done,wait(3000)]);if(child.exitCode===null)child.kill();child=null;}}
const seek=seconds=>evaluate(`(async()=>{audio.currentTime=${seconds};const at=performance.now();while((audio.seeking||Math.abs(audio.currentTime-${seconds})>.15)&&performance.now()-at<3000)await new Promise(r=>setTimeout(r,20));if(Math.abs(audio.currentTime-${seconds})>.15)throw Error('Seek not settled');})()`);
async function importAudio(){await evaluate(`(async()=>{const tracks=await ripple.importAudioPaths(${JSON.stringify(['tools/fixtures/audio/tone.wav','tools/fixtures/audio/calibration-second.wav'].map(p=>path.join(root,p)))});if(tracks.length!==2)throw Error('Two local WAV files required');state.tracks=tracks;for(const t of tracks){await ripple.matchSelect({trackId:t.id,pure:true});t.userConfirmed=true;}selectTrack(0,false,{deferEnrichment:true});ensureAudioAnalysis();state.volume=0;applyMasterGain();audio.loop=true;const start=performance.now();while(!Number.isFinite(audio.duration)&&performance.now()-start<5000)await new Promise(r=>setTimeout(r,30));})()`);}
async function sceneTest(scene,quality,name){await evaluate(`(async()=>{setQuality(${JSON.stringify(quality)},false);state.qualityLevel=${{eco:0,balanced:1,ultra:2}[quality]};applyAmbientPreset(${JSON.stringify(scene)},{announce:false});await new Promise(r=>setTimeout(r,350));draw(performance.now(),true);})()`);await capture(name);
  const data=await evaluate('NextScenes.inspect()');assert(data.active===scene&&!data.error||mode==='fallback'&&data.active===scene,'new scene visible '+scene+' '+quality);return data;}
async function previews(){const directory=path.join(root,'src/assets/scene-previews');fs.mkdirSync(directory,{recursive:true});const ids=await evaluate('SceneRegistry.items.filter(x=>!x.modeOnly).map(x=>x.id)');
  for(const id of ids){const data=await evaluate(`(async()=>{const item=SceneRegistry.byId.get(${JSON.stringify(id)});state.intensity=100;setQuality('balanced',false);applyTheme(item.theme);setScene(item.id,false);setAtmosphere('none',false);await new Promise(r=>setTimeout(r,450));draw(performance.now(),true);const c=document.createElement('canvas');c.width=360;c.height=225;const target=c.getContext('2d');target.drawImage(canvas,0,0,360,225);if(item.id==='cyber')target.drawImage(cyberCanvas,0,0,360,225);if(isArchitectureScene(item.id))target.drawImage(monolithCanvas,0,0,360,225);return c.toDataURL('image/png').split(',')[1];})()`);fs.writeFileSync(path.join(directory,id+'.png'),Buffer.from(data,'base64'));}
  assert(ids.length===26,'26 local snapshots generated by actual renderers without second audio analysis');}
(async()=>{try{timeout=setTimeout(()=>{report.error='Native QA timeout';child?.kill();},mode==='soak'?450000:180000);await start();
  if(mode==='previews'){await previews();report.ok=true;return;}
  if(mode==='particles'){
    await require('./qa-entry-particles')({evaluate,assert,capture,wait,report});
    report.ok=true;return;
  }
  if(mode==='basalt'){
    await require('./qa-basalt')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,root});
    report.ok=true;return;
  }
  await importAudio();report.audio={fixtures:'Real local WAV imports; synthetic calibration signals, not commercial recordings',gain:0};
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
  if(mode==='rehearsal'){
    await require('./qa-rehearsal')({evaluate,call:(...args)=>connection.call(...args),assert,capture,wait,report,seek,click});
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
    for(const scene of ['alpine_frost','ink_wash','basalt_ember']){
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
    for(const scene of ['alpine_frost','ink_wash'])for(const quality of ['eco','balanced','ultra']){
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
      if((i+1)%24===0){const counters=await evaluate('({next:NextScenes.inspect(),cinema:SceneCinema.inspect(),materials:SceneMaterials.inspect(),transition:SceneTransitions.status(),preview:SceneRegistry.inspect()})');
        assert(counters.next.programs<=5&&counters.next.contexts<=1&&(counters.next.basalt.framebuffer||0)<=1&&counters.cinema.programs<=3&&counters.materials.plates<=3&&counters.next.raf===0&&counters.preview.raf===0,'bounded resources after '+(i+1)+' scene switches');report.resources.push(counters);}
    }
    await evaluate("setScene('ink_wash');setAtmosphere('ink_granules');setMode('lite');setMode('immersive');setMode('lite');setMode('immersive')");await wait(550);await capture('rapid-modes');
    assert(await evaluate("state.mode==='immersive'&&NextScenes.inspect().active==='ink_wash'"),'rapid forward and reverse mode switches settle to last request');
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
  await evaluate("closePanel();setLyrics([{t:0,text:'校准歌词段落一'},{t:1,text:'校准歌词段落二'},{t:3,text:'校准歌词段落三'},{t:7,text:'结尾'}]);toggleLyricStage(true)");await wait(350);
  await click('[data-lyric-index="1"][data-lyric-action="save"]');
  assert(await evaluate('SegmentBookmarks.list().some(e=>e.startSeconds===1.2&&e.endSeconds===3.2)'),'lyric bookmark saves actual audio time exactly once');
  await evaluate('toggleLyricStage(false);openTrackDetail()');await wait(240);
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
  assert(await evaluate("$('.scene-grid').children.length===30&&$('.scene[data-scene=rain_platform]')?.hasAttribute('aria-pressed')&&$('.scene[data-scene=bamboo_dawn]')?.hasAttribute('aria-pressed')&&$('[data-ambient-preset=velvet] span').textContent===AMBIENT_PRESETS.velvet.label&&$('[data-ambient-preset=velvet] small').textContent.includes('黑曜序厅')"),'background and narrative cards and the velvet preset use the registered copy');
  const playbackIdentity=await evaluate('({id:state.tracks[state.current].id,generation:state.trackSelectionGeneration,src:audio.currentSrc})');
  await click('[data-scene-category="水墨"]');assert(await evaluate("$$('.scene-grid .scene:not([hidden])').length===1&&$('.scene-grid .scene:not([hidden])').dataset.scene==='ink_wash'"),'ink category narrows scene list');
  await click('[data-scene-category="全部"]');await click('#sceneSearch');await connection.call('Input.insertText',{text:'山'});await wait(160);
  assert(await evaluate("$$('.scene-grid .scene:not([hidden])').some(n=>n.dataset.scene==='alpine_frost')"),'native text input searches registered keywords');
  await click('#sceneSearchClear');await click('[data-scene-category="自然"]');
  const categoryBox=await evaluate("(()=>{const bar=$('#sceneCategories').getBoundingClientRect(),list=$('.scene-grid').getBoundingClientRect(),panel=$('#effectPanel').getBoundingClientRect();return{panelTop:panel.y,bar:{x:bar.x,y:bar.y,bottom:bar.bottom,height:bar.height},list:{x:list.x,y:list.y,bottom:list.bottom,height:list.height},visibleListHeight:Math.min(list.bottom,panel.bottom)-list.y,viewport:[innerWidth,innerHeight]};})()");
  report.categoryLayout=categoryBox;assert(categoryBox.bar.bottom<=categoryBox.list.y+2&&categoryBox.list.height>=120,'category toolbar stays outside the independently scrolling list');await capture('scene-categories');
  if(size==='small')assert(categoryBox.list.y-categoryBox.panelTop<conditions[1]/2&&categoryBox.visibleListHeight>=120,'small-window fixed controls occupy less than half the height and leave a visible list');
  await connection.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:20,y:80});
  await evaluate("const card=$('[data-scene=alpine_frost]');card.focus();");await wait(420);
  assert(await evaluate("SceneRegistry.inspect().preview==='alpine_frost'&&SceneRegistry.inspect().raf===0"),'keyboard preview uses one local snapshot and zero animation loops');
  await evaluate('closePanel()');assert(await evaluate('!SceneRegistry.inspect().preview&&!SceneRegistry.inspect().pending'),'closing settings cancels the preview timer and image');
  assert(JSON.stringify(playbackIdentity)===JSON.stringify(await evaluate('({id:state.tracks[state.current].id,generation:state.trackSelectionGeneration,src:audio.currentSrc})')),'browsing and preview leave current source and selection generation intact');
  for(const scene of ['alpine_frost','ink_wash'])for(const quality of ['eco','balanced','ultra'])await sceneTest(scene,quality,scene+'-'+quality);
  await evaluate("state.lyrics=[];state.lyricEmptyReason='pure';state.lyricIndex=-2;updateLyricsDisplay()");await capture('ink-pure');
  assert(await evaluate("getComputedStyle($('#focusLyricTrans')).color==='rgb(70, 80, 84)'&&getComputedStyle($('#miniLyric .ml-trans')).color==='rgb(70, 80, 84)'"),'warm paper empty-lyric explanation remains readable in both player modes');
  await evaluate("state.lyricTrans=true;setLyrics([{t:0,text:'音乐经过纸纤维，留下微小的回声',trans:'纸纹上的回声'},{t:1,text:'把喜欢的这一段，留给下一次聆听'},{t:3,text:'中央留白，墨流在两侧缓缓生长'}]);state.lyricIndex=-2;updateLyricsDisplay()");await capture('ink-lyrics');
  assert(await evaluate("['#focusLyricMain','#miniLyric'].every(s=>{const c=getComputedStyle($(s));return c.color==='rgb(38, 46, 48)'&&c.webkitTextFillColor==='rgb(38, 46, 48)'})"),'warm paper main and mini lyrics render readable dark text without a pale gradient');
  await evaluate("setMode('lite')");await wait(400);await capture('ink-lite');
  assert(await evaluate("['#trackTitle','#trackArtist','#trackAlbum'].every(s=>Math.min(...getComputedStyle($(s)).color.match(/[0-9.]+/g).slice(0,3).map(Number))>=180)&&getComputedStyle($('#miniLyric')).color==='rgb(238, 240, 243)'&&getComputedStyle($('#miniLyric .ml-trans')).color==='rgb(179, 190, 193)'"),'lite player dark card retains readable light title, lyrics and translation over warm paper');
  await evaluate("setMode('immersive')");await wait(400);
  await evaluate('toggleLyricStage(true)');await wait(300);await capture('ink-lyric-stage');
  assert(await evaluate("getComputedStyle($('.lyric-line.active')).color==='rgb(242, 240, 232)'"),'dark lyric-stage surface keeps its own readable light foreground');await evaluate('toggleLyricStage(false)');
  assert(await evaluate("getComputedStyle($('.lyric-actions button')).webkitTextFillColor==='rgb(238, 240, 243)'"),'lyric action buttons override the active line transparent text fill');
  await evaluate("state.tune.ink_wash={...(state.tune.ink_wash||{}),paper:100};draw(performance.now(),true)");await capture('ink-night');
  await evaluate("state.tune.ink_wash={...(state.tune.ink_wash||{}),paper:0};draw(performance.now(),true)");
  const before=await evaluate('NextScenes.inspect().time');await evaluate("state.tune.ink_wash.pace=0");await wait(280);
  assert(Math.abs(await evaluate('NextScenes.inspect().time')-before)<.03,'zero speed freezes integrated scene time');
  await evaluate("state.tune.ink_wash.pace=65;setAtmosphere('none');state.comfortMotion=true;syncComfortMotion()");await capture('ink-comfort');
  await evaluate("state.comfortMotion=false;syncComfortMotion();setPlaybackIntent(false);audio.pause();setScene('alpine_frost');setAtmosphere('frost_needles')");
  assert(await evaluate('AudioVisualFeatures.value.onset===0'),'paused music does not synthesize transient events');
  const quietTime=await evaluate('NextScenes.inspect().time');await evaluate('state.intensity=0');await wait(180);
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
  report.boundaries.push('Input.insertText and CDP native clicks tested; operating-system IME candidate window not tested','Output hardware and live online authorization unchanged and not verified','Music mapping checked with local synthetic WAV; commercial recordings not present in workspace','Ink uses Canvas 2D bounded advection/diffusion/deposit approximation, not the planned GPU fluid textures','Soak mode samples supported WebGL segments and records Chromium compositing time as unavailable');
  report.ok=true;
}catch(error){report.error=error.stack;}finally{if(connection){try{report.rendererErrors=await evaluate('__nextErrors');report.gpu=await evaluate("(()=>{const g=NextScenes.surface()?.getContext('webgl2');if(!g)return null;const ext=g.getExtension('WEBGL_debug_renderer_info');return{renderer:g.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:g.RENDERER),vendor:g.getParameter(ext?ext.UNMASKED_VENDOR_WEBGL:g.VENDOR),version:g.getParameter(g.VERSION)}})()");}catch{}}report.ok=report.ok&&report.rendererErrors.length===0;await stop();clearTimeout(timeout);fs.writeFileSync(path.join(out,'next-stage-qa.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,'native.log'),log);console.log(JSON.stringify({ok:report.ok,checks:report.checks.length,error:report.error,rendererErrors:report.rendererErrors}));if(!report.ok)process.exitCode=1;}})();

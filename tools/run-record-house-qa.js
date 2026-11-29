'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const asar=require('@electron/asar');
const {fileURLToPath,pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),[exeArg='node_modules/electron/dist/electron.exe',outArg='artifacts/qa-8.17/record-house',size='common']=process.argv.slice(2);
const exe=path.resolve(exeArg),out=path.resolve(outArg),conditions=size==='small'?[820,720]:size==='large'?[2560,1368]:[1440,900];
fs.mkdirSync(out,{recursive:true});
// A new isolated profile for each run; only this run's restart reuses it.
const profile=path.join(out,'profiles',Date.now()+'-'+crypto.randomUUID());
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let child,ws,seq=0,port,log='',requests=new Map();
const report={ok:false,checks:[],screenshots:[],errors:[],conditions,profile,boundaries:['Real local playback uses synthetic WAV files. Cover images and album titles are original QA fixtures. QQ/Kugou account login is not performed; platform responses in automated regressions are fixtures.']};
function assert(ok,name,data){report.checks.push({name,ok:Boolean(ok),...(data?{data}:{})});if(!ok)throw Error(name);}
function call(method,params={}){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{requests.delete(id);reject(Error('Inspector timeout: '+method));},20000);requests.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){if(/\bawait ListeningDesign\.go/.test(expression)&&!expression.startsWith('(async()=>'))expression='(async()=>{'+expression+'})()';const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function capture(name,delay=360){await wait(delay);const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));report.screenshots.push(name+'.png');}
async function click(selector){const parents=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing '+${JSON.stringify(selector)});const a=[];for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS'&&!p.open&&!(e.tagName==='SUMMARY'&&e.parentElement===p)){if(!p.id)p.id='qa-menu-'+Math.random().toString(36).slice(2);a.unshift('#'+p.id+' > summary');}return a;})()`);for(const parent of parents)await click(parent);const point=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y);return{x,y,hit:h===e||e.contains(h),tag:h?.outerHTML.slice(0,240),pointer:getComputedStyle(e).pointerEvents,inert:e.closest('[inert]')?.id};})()`);assert(point.hit,'Native pointer reaches '+selector,point);const r={x:point.x,y:point.y};await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...r});await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...r});await wait(180);}
async function start(){
  const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));port=server.address().port;await new Promise(r=>server.close(r));
  const env={...process.env,RIPPLE_CAPTURE_WIDTH:String(conditions[0]),RIPPLE_CAPTURE_HEIGHT:String(conditions[1])};delete env.ELECTRON_RUN_AS_NODE;delete env.RIPPLE_CAPTURE_PATH;delete env.RIPPLE_CAPTURE_EVAL;
  child=spawn(exe,[...(path.basename(exe).toLowerCase()==='electron.exe'?[root]:[]),'--user-data-dir='+profile,'--remote-debugging-port='+port,'--force-device-scale-factor=1','--disable-features=CalculateNativeWinOcclusion'],{env,windowsHide:true});
  child.on('error',e=>report.errors.push(e.message));for(const s of [child.stdout,child.stderr])s.on('data',x=>log+=x);
  let page;
  for(let i=0;i<200;i++){try{const pages=await(await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(600)})).json();page=pages.find(p=>p.url.endsWith('/src/index.html'));if(page)break;}catch{}await wait(100);}
  if(!page)throw Error('Native inspector unavailable');
  ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  ws.onmessage=e=>{const m=JSON.parse(e.data),p=requests.get(m.id);if(p){requests.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')report.errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
  await call('Runtime.enable');
  await evaluate(`(async()=>{const start=performance.now();while((!document.body||document.body.classList.contains('app-booting'))&&performance.now()-start<15000)await new Promise(r=>setTimeout(r,100));if(!document.body||document.body.classList.contains('app-booting'))throw Error('Boot did not finish');Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});state.autoHide=false;state.autoRotate=false;closePanel();switchView('player',{transition:false});MusicSpace.setMode('immersive');})()`);
  const bootDiagnostic=await evaluate('({space:typeof MusicSpace,hidden:document.hidden,ready:document.body.className,studio:window.ListeningStudio?.ready})');
  assert(await evaluate('typeof MusicSpace === "object" && !document.hidden'),'Native app boots with shared playback views',bootDiagnostic);
  const runtime=await evaluate('location.href');if(runtime.includes('.asar/')){
    const f=fileURLToPath(runtime),archive=f.slice(0,f.indexOf('.asar')+5),hash=b=>crypto.createHash('sha256').update(b).digest('hex');let files=0;
    const visit=directory=>{for(const e of fs.readdirSync(directory,{withFileTypes:true})){const f=path.join(directory,e.name),relative=path.relative(root,f);if(relative.replaceAll('\\','/').startsWith('src/services/music/test/'))continue;if(e.isDirectory())visit(f);else{assert(hash(asar.extractFile(archive,relative))===hash(fs.readFileSync(f)),'Packaged source matches '+relative);files++;}}};
    visit(path.join(root,'src'));assert(!asar.listPackage(archive).some(n=>n.endsWith('/qishui.js')),'Final package has no removed provider');report.package={files,version:JSON.parse(asar.extractFile(archive,'package.json')).version,sha256:hash(fs.readFileSync(exe))};
  }
}
async function stop(){try{if(ws)await Promise.race([evaluate("ripple.windowAction('close')"),wait(800)]);}catch{}try{ws?.close();}catch{}await wait(800);child?.kill();}
(async()=>{const timeout=setTimeout(()=>child?.kill(),420000);try{
  await start();
  const fixtures=['tone.wav','calibration-second.wav'].map(f=>path.join(root,'tools/fixtures/audio',f));
  await evaluate(`(async()=>{state.tracks=await ripple.importAudioPaths(${JSON.stringify(fixtures)});for(const t of state.tracks){await ripple.matchSelect({trackId:t.id,pure:true});t.userConfirmed=true;}selectTrack(0,false,{deferEnrichment:true});ensureAudioAnalysis();state.volume=0;applyMasterGain();audio.loop=true;const start=performance.now();while(!Number.isFinite(audio.duration)&&performance.now()-start<5000)await new Promise(r=>setTimeout(r,50));setLyrics([{t:0,text:'这是一段用于验收的歌词'},{t:2,text:'歌曲封面应在沉浸中保留'},{t:4,text:'播放时间来自真实媒体时钟'}],'');MusicSpace.refresh();})()`);
  const covers=['cover-a.svg','cover-b.svg'].map(f=>pathToFileURL(path.join(root,'tools/fixtures/covers',f)).href);
  await evaluate(`state.tracks[0].album='纸上夜曲 · 测试专辑';state.tracks[1].album='海边来信 · 测试专辑';state.tracks[0].title='晚风留声 · 测试音频';state.tracks[1].title='潮汐之间 · 测试音频';state.tracks[0].coverUrl=${JSON.stringify(covers[0])};state.tracks[1].coverUrl=${JSON.stringify(covers[1])};state.tracks.push({...state.tracks[0],id:'qa-same-album',title:'慢慢走 · 同专辑测试音频'});MusicSpace.refresh();`);
  assert(await evaluate('Number.isFinite(audio.duration)&&audio.duration>0'),'Real local WAV imports with duration');
  await evaluate('setPlaybackIntent(true);playAudio()');await wait(350);
  const before=await evaluate('MusicSpace.clock()');await wait(500);assert(await evaluate(`MusicSpace.clock()>${before} && !audio.paused`),'Real media clock advances during playback');
  await evaluate('window.__themeEngine=state.playbackEngine;window.__themeTrack=state.current;window.__themeTime=MusicSpace.clock();Appearance.set("dark");Appearance.set("light")');
  assert(await evaluate('state.playbackEngine===window.__themeEngine&&state.current===window.__themeTrack&&!audio.paused&&MusicSpace.clock()>=window.__themeTime'),'Rapid theme switching preserves the live engine, track and media time');
  for(const theme of (process.env.RIPPLE_QA_SPATIAL==='1'?[]:['light','dark'])){
    await evaluate(`selectTrack(0,true,{deferEnrichment:true});audio.loop=true;Appearance.set('${theme}');MusicSpace.setView('single');MusicSpace.setMode('immersive');setScene('reeds');state.autoHide=true;state.lastMouseMove=performance.now();setFocusHidden(false);setLyrics([{t:0,text:'音乐让空间安静下来'},{t:2,text:'封面在沉浸中保留'},{t:4,text:'播放来自真实媒体时钟'}],'');`);await capture(theme+'-controls');
    for(let i=0;i<5;i++){
      await evaluate('document.activeElement?.blur();state.lastMouseMove=performance.now()-10000;updateFocusVisibility()');await wait(650);
      const box=await evaluate(`(()=>{const e=document.querySelector('#coverWrap'),r=e.getBoundingClientRect(),s=getComputedStyle(e),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{opacity:s.opacity,visibility:s.visibility,x:r.x,y:r.y,width:r.width,height:r.height,hit:hit===e||e.contains(hit),controls:getComputedStyle(document.querySelector('.transport')).visibility,hidden:state.focusHidden};})()`);
      assert(box.hidden && box.controls==='hidden' && box.opacity!=='0'&&box.visibility==='visible'&&box.width>80&&box.x>=0&&box.y>=0&&box.y+box.height<=conditions[1]&&box.hit,theme+' cover remains visibly on stage after auto-hide '+i,box);
      if(i===0)await capture(theme+'-hidden');
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:500+i*5,y:280});await wait(450);assert(await evaluate('!state.focusHidden'),theme+' pointer wakes controls '+i);
    }
    await capture(theme+'-restored');
    await evaluate('state.autoHide=false;replacePlayQueue([state.tracks[1].id]);MusicSpace.clearSelection();MusicSpace.setView("collage");MusicSpace.focusCurrent()');await wait(800);await capture(theme+'-collage');
    assert(await evaluate(`(()=>{const n=document.querySelector('.queue-poster.current'),img=n.querySelector('.poster-art img'),r=n.getBoundingClientRect(),a=img.getBoundingClientRect();window.__coverCheck={src:img.src,expected:state.tracks[0].coverUrl,width:a.width,cardWidth:r.width,height:a.height,cardHeight:r.height};return img.src===state.tracks[0].coverUrl&&img.complete&&img.naturalWidth>0&&Math.abs(a.width-r.width)<3&&Math.abs(a.height-r.height)<3;})()`),'Actual cover fills the collage frame without a music-note placeholder '+theme,await evaluate('window.__coverCheck'));
    if(theme==='light'){
      await evaluate(`window.__originalCover=state.tracks[0].coverUrl;state.tracks[0].coverUrl=${JSON.stringify(pathToFileURL(path.join(root,'tools/fixtures/covers/missing-cover-for-qa.svg')).href)};MusicSpace.refresh()`);await wait(250);
      const fallback=await evaluate(`(async()=>{const deadline=performance.now()+2500;let img;do{img=document.querySelector('.queue-poster.current .poster-art img');if(img.src.startsWith('data:image/svg+xml')&&img.complete&&img.naturalWidth>0)break;await new Promise(r=>setTimeout(r,50));}while(performance.now()<deadline);return{src:img.src.slice(0,150),complete:img.complete,width:img.naturalWidth,current:state.current,cover:state.tracks[0].coverUrl};})()`);
      assert(fallback.src.startsWith('data:image/svg+xml')&&fallback.complete&&fallback.width>0,'Failed cover keeps the collage frame filled with a valid original fallback',fallback);
      await evaluate('state.tracks[0].coverUrl=window.__originalCover;delete window.__originalCover;MusicSpace.refresh()');await wait(150);
    }
    const entry=await evaluate('document.querySelector(".queue-poster:not(.current)")?.dataset.entry');
    await click(`.queue-poster[data-entry="${entry}"]`);const expanded=await evaluate('({space:MusicSpace.inspect(),current:state.current,paused:audio.paused})');assert(expanded.space.selected===entry&&expanded.current===0&&!expanded.paused,'Expand a non-current poster without switching audio '+theme,expanded);await capture(theme+'-expanded');
    await click(`.queue-poster.expanded[data-entry="${entry}"] [data-poster-play]`);const played=await evaluate('({current:state.current,space:MusicSpace.inspect()})');assert(played.current===1,'Expanded poster plays the selected real track '+theme,played);
    await evaluate('MusicSpace.setView("single");MusicSpace.setMode("vinyl")');await wait(1100);await capture(theme+'-vinyl');
    await click('#queueButton');await evaluate('closePlayQueue()');
    assert(await evaluate(`(()=>{const e=document.querySelector('#seek'),r=e.getBoundingClientRect();return Math.max(r.width,r.height)>60&&r.bottom<innerHeight&&getComputedStyle(e.closest('.transport')).visibility==='visible'&&getComputedStyle(document.querySelector('#focusLyric')).display==='none';})()`),'Shared progress controls remain visible without an overlapping lyric overlay '+theme);
    for(const p of [0,.5,.95]){
      const point=await evaluate(`(()=>{const q=RecordGeometry.needle(${p}),svg=document.querySelector('#turntable'),handle=document.querySelector('#stylus');const start=new DOMPoint(Number(handle.getAttribute('cx')),Number(handle.getAttribute('cy'))).matrixTransform(svg.getScreenCTM()),target=new DOMPoint(q.x,q.y).matrixTransform(svg.getScreenCTM());return{start:{x:start.x,y:start.y},target:{x:target.x,y:target.y}};})()`);
      await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point.start});await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...point.target});
      const preview=await evaluate('MusicSpace.inspect().preview');assert(preview!==null&&Math.abs(preview-p)<.02,'Needle previews a mechanically valid target '+theme+' '+p);
      await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point.target});await wait(80);assert(await evaluate(`Math.abs(MusicSpace.clock()/audio.duration-${p})<.08`),'Needle release seeks actual media '+theme+' '+p);
    }
    await evaluate('state.comfortMotion=false;audio.loop=true;selectTrack(1,true,{deferEnrichment:true});');await wait(1000);
    const rackKey=await evaluate("'album:'+state.tracks[0].artist+':'+state.tracks[0].album");
    await click(`.sleeve[data-record="${rackKey}"]`);
    assert(await evaluate('state.current===1&&!audio.paused&&!document.querySelector("#pickedRecord").hidden'),'Taking a jacket from the rack previews its tracks without interrupting audio '+theme);await capture(theme+'-jacket');
    await click('#recordLoad');
    assert(await evaluate('state.current===0&&document.querySelector("#pickedRecord").hidden&&state.playQueue.includes("qa-same-album")'),'Load commits the real track, installs its remaining tracks and returns the jacket '+theme);
    await wait(1000);assert(await evaluate('RecordRoom.inspect().phase==="ready"&&!audio.paused'),'Record settles while real playback continues '+theme);
    await click(`.sleeve[data-record="${rackKey}"]`);await click('#recordTracks button:nth-child(2)');
    assert(await evaluate('state.current===2&&!document.querySelector("#vinylRoom").classList.contains("record-exchanging")&&!document.querySelector("#outgoingRecord").children.length'),'Same-record track change moves the arm and keeps the disc '+theme);await wait(550);
    // Native drag from the physical rack to the platter; no synthetic click.
    const other=await evaluate(`(()=>{const key='album:'+state.tracks[1].artist+':'+state.tracks[1].album,e=[...document.querySelectorAll('.sleeve')].find(e=>e.dataset.record===key);e.scrollIntoView({block:'nearest'});const r=e.querySelector('img').getBoundingClientRect(),p=new DOMPoint(270,240).matrixTransform(document.querySelector('#turntable').getScreenCTM()),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return{start:{x,y},target:{x:p.x,y:p.y},hit:hit?.closest('.sleeve')===e,tag:hit?.outerHTML.slice(0,180)};})()`);
    assert(other.hit,'Native drag reaches the visible shelf jacket '+theme,other);await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...other.start});await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:other.start.x+15,y:other.start.y+10});await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...other.target});
    assert(await evaluate('RecordRoom.inspect().dragging&&document.querySelector("#recordGhost")&&document.querySelector("#vinylRoom").classList.contains("drop-ready")'),'Dragging a jacket shows a valid platter drop target '+theme);
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...other.target});
    assert(await evaluate('state.current===1&&document.querySelector("#vinylRoom").classList.contains("record-exchanging")&&!document.querySelector("#recordGhost")'),'Dropping a different record commits playback and begins the exchange '+theme);await capture(theme+'-exchange-lift',40);
    await wait(160);await capture(theme+'-exchange-out',0);await wait(190);await capture(theme+'-exchange-in',0);await wait(650);
    assert(await evaluate('RecordRoom.inspect().phase==="ready"&&RecordRoom.inspect().pendingTimers===0&&!document.querySelector(".record-flight")&&!document.querySelector("#outgoingRecord").children.length'),'Exchange completes and releases temporary animation resources '+theme);await capture(theme+'-rack-loaded');
    await evaluate('selectTrack(0,true,{deferEnrichment:true});selectTrack(1,true,{deferEnrichment:true});selectTrack(2,true,{deferEnrichment:true});');await wait(1100);
    assert(await evaluate('state.current===2&&RecordRoom.inspect().phase==="ready"&&RecordRoom.inspect().pendingTimers===0&&document.querySelector("#vinylTitle").textContent===state.tracks[2].title'),'Rapid track changes converge to the latest actual track '+theme);
    await evaluate('setPlaybackIntent(false);audio.pause();MusicSpace.seek(audio.duration*.2);document.querySelector("#stylus").focus()');
    const cancelPoint=await evaluate(`(()=>{const h=document.querySelector('#stylus'),s=document.querySelector('#turntable'),q=RecordGeometry.needle(.8),a=new DOMPoint(+h.getAttribute('cx'),+h.getAttribute('cy')).matrixTransform(s.getScreenCTM()),b=new DOMPoint(q.x,q.y).matrixTransform(s.getScreenCTM());return{start:{x:a.x,y:a.y},target:{x:b.x,y:b.y}};})()`);
    await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...cancelPoint.start});await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...cancelPoint.target});
    assert(await evaluate('Math.abs(MusicSpace.inspect().preview-.8)<.02'),'Needle preview is independent of the paused media time '+theme);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...cancelPoint.target});
    assert(await evaluate('MusicSpace.inspect().preview===null&&Math.abs(MusicSpace.clock()/audio.duration-.2)<.01'),'Escape cancels a needle drag without committing a seek '+theme);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Home',code:'Home',windowsVirtualKeyCode:36});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Home',code:'Home',windowsVirtualKeyCode:36});
    assert(await evaluate('MusicSpace.clock()<.05'),'Keyboard Home seeks the real media to its beginning '+theme);
    if(theme==='light'){
      await evaluate('MusicSpace.seek(audio.duration*.2)');
      const c=await evaluate(`(()=>{const h=document.querySelector('#stylus'),s=document.querySelector('#turntable'),q=RecordGeometry.needle(.8),a=new DOMPoint(+h.getAttribute('cx'),+h.getAttribute('cy')).matrixTransform(s.getScreenCTM()),b=new DOMPoint(q.x,q.y).matrixTransform(s.getScreenCTM());return{start:{x:a.x,y:a.y},target:{x:b.x,y:b.y}};})()`);
      await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...c.start});await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...c.target});await evaluate('document.querySelector("#stylus").dispatchEvent(new PointerEvent("pointercancel",{bubbles:true}))');await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...c.target});
      assert(await evaluate('MusicSpace.inspect().preview===null&&Math.abs(MusicSpace.clock()/audio.duration-.2)<.01'),'Pointer cancellation discards the needle preview');
      await evaluate('window.__savedEngine=state.playbackEngine;state.playbackEngine=null;audio.removeAttribute("src");audio.load();MusicSpace.refresh()');await wait(100);
      assert(await evaluate('document.querySelector("#stylus").getAttribute("aria-disabled")==="true"&&document.querySelector("#needleTime").textContent.includes("载入")'),'Unknown duration disables the needle with a visible explanation');
      await evaluate('state.playbackEngine=window.__savedEngine;delete window.__savedEngine;selectTrack(1,false,{deferEnrichment:true})');await wait(1100);
      await evaluate('setPlaybackIntent(false);audio.pause();MusicSpace.setView("collage");MusicSpace.clearSelection();replacePlayQueue([state.tracks[0].id]);MusicSpace.focusCurrent()');await wait(400);
      const pan=await evaluate(`(()=>{const r=document.querySelector('#collageViewport').getBoundingClientRect();return{x:r.x+r.width*.55,y:r.y+r.height*.45};})()`);
      await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...pan});await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:pan.x-100,y:pan.y-30});await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:pan.x-100,y:pan.y-30});
      assert(await evaluate('state.current===1&&MusicSpace.inspect().selected===""&&MusicSpace.inspect().followSuspended'),'Dragging the collage pans without expanding a card or switching audio');
      await evaluate('MusicSpace.setView("single");MusicSpace.setMode("vinyl")');
    }
    await evaluate('setPlaybackIntent(true);playAudio()');
    await evaluate('setLyrics([{t:0,text:"当音乐落在纸上"},{t:2,text:"在留白中听见回声"},{t:4,text:"时间沿着唱片流动"}],"");MusicSpace.setMode("lyrics");MusicSpace.setStyle("poetry")');await capture(theme+'-poetry');
    await evaluate('MusicSpace.setStyle("performance")');await capture(theme+'-performance');
    await evaluate('toggleLyricStage(false);MusicSpace.setMode("standard");switchView("library",{transition:false})');await capture(theme+'-library');
    assert(await evaluate('!document.querySelector("[data-platform-open=qishui],[data-online-source=qishui],#qishuiLogin")'),'Removed platform has no active entry '+theme);
    await evaluate('state.mine.loaded=true;switchView("mine",{transition:false});state.mine.kugou={logged:false,credentialPresent:true,sessionReady:true,verificationUnavailable:true,message:"网页会话已保存，账号暂无法验证",playlists:[]};renderMinePlatform("kugou")');await capture(theme+'-session-state');
    assert(await evaluate('document.querySelector("#mineKugouLogin strong").textContent.includes("暂无法验证")'),'Playlist UI distinguishes saved session from failed login '+theme);
    await evaluate('switchView("player",{transition:false})');
  }
  if(process.env.RIPPLE_QA_DESIGN!=='1'&&process.env.RIPPLE_QA_STUDIO!=='1')await require('./qa-room-experience-checks')({evaluate,call,click,capture,assert,wait,report});
  if(process.env.RIPPLE_QA_821_ONLY!=='1')await require(process.env.RIPPLE_QA_STUDIO==='1'?'./qa-listening-studio-checks':'./qa-listening-design-checks')({evaluate,call,click,capture,assert,wait,report});
  if(process.env.RIPPLE_QA_821==='1')await require('./qa-821-checks')({evaluate,call,click,capture,assert,wait,report});
  if(process.env.RIPPLE_QA_822==='1')await require('./qa-822-checks')({evaluate,call,click,capture,assert,wait,report});
  if(process.env.RIPPLE_QA_823==='1')await require('./qa-823-checks')({evaluate,call,click,capture,assert,wait,report});
  if(process.env.RIPPLE_QA_826==='1')await require('./qa-826-checks')({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_827==='1')await require('./qa-827-checks')({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_828==='1')await require('./qa-828-checks')({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_829==='1')await require('./qa-829-checks')({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_830==='1')await require('./qa-830-checks')({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_831==='1')await require('./qa-831-checks')({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_832==='1')await require('./qa-832-checks')({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_825==='1')await require('./qa-825-checks')({evaluate,call,click,capture,assert,wait,report});
  if(process.env.RIPPLE_QA_824==='1')await require('./qa-824-checks')({evaluate,call,click,capture,assert,wait,report});
  if(process.env.RIPPLE_QA_833==='1')await require('./qa-833-checks').run({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_837==='1')await require('./qa-837-checks').run({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_836==='1')await require('./qa-836-checks').run({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_835==='1')await require('./qa-835-checks').run({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_834==='1')await require('./qa-834-checks').run({evaluate,call,click,capture,assert,wait,report,out});
  await evaluate('Appearance.set("system")');assert(await evaluate('Appearance.resolved===(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")'),'System preference resolves correctly');
  const stress=await evaluate(`(async()=>{const originalTracks=state.tracks,originalCurrent=state.current,originalQueue=state.playQueue;try{const start=performance.now();state.tracks=Array.from({length:5000},(_,i)=>({...originalTracks[0],id:'stress-'+i,title:'合成队列压力条目 '+i}));state.current=0;replacePlayQueue(state.tracks.slice(1).map(t=>t.id));MusicSpace.setView('collage');MusicSpace.focusCurrent();await new Promise(r=>setTimeout(r,350));const samples=[];let previous=performance.now();for(let i=0;i<45;i++){await new Promise(r=>requestAnimationFrame(r));const now=performance.now();samples.push(now-previous);previous=now;}samples.sort((a,b)=>a-b);return{...MusicSpace.inspect(),setupMs:performance.now()-start,p95FrameMs:samples[Math.floor(samples.length*.95)],heapBytes:performance.memory?.usedJSHeapSize,synthetic:true};}finally{state.tracks=originalTracks;state.current=originalCurrent;replacePlayQueue(originalQueue);MusicSpace.setView('single');MusicSpace.setMode('standard');}})()`);
  report.queueStress=stress;assert(stress.entries===5000&&stress.nodes<=100,'5000-entry queue stress keeps only visible poster nodes',stress);
  await evaluate('Appearance.set("dark")');await wait(150);await stop();await start();assert(await evaluate('Appearance.preference==="dark" && document.documentElement.dataset.theme==="dark"'),'Native restart restores the selected dark theme');await capture('restart-dark');
  if(process.env.RIPPLE_QA_STUDIO==='1')assert(await evaluate('ListeningStudio.inspect().prefs.fontSize===120'),'Native restart restores studio typography preferences');
  if(process.env.RIPPLE_QA_827==='1')assert(await evaluate(`ListeningStudio.inspect().prefs.stageStyle==="${process.env.RIPPLE_QA_831==='1'?'pv':'aurora'}"&&ListeningStudio.inspect().prefs.auroraPalette==="iris"`),'Native restart restores the selected stage and saved Aurora palette');
  if(process.env.RIPPLE_QA_828==='1')assert(await evaluate('ListeningStudio.inspect().prefs.stageImpact===1.15'),'Native restart restores spectrum performance intensity');
  if(process.env.RIPPLE_QA_830==='1')assert(await evaluate('ListeningStudio.inspect().prefs.cameraShot==="arc"&&ListeningStudio.inspect().prefs.stageMood==="manual"'),'Native restart restores the selected camera shot and atmosphere policy');
  if(process.env.RIPPLE_QA_831==='1')assert(await evaluate('ListeningStudio.inspect().prefs.stageStyle==="pv"&&ListeningStudio.inspect().prefs.pvImpact===1&&ListeningStudio.inspect().prefs.pvStyle==="script"'),'Native restart restores PV selection and impact');
  if(process.env.RIPPLE_QA_824==='1'||process.env.RIPPLE_QA_825==='1')assert(await evaluate('MusicSpace.inspect().atmosphere.mode==="center"&&MusicSpace.inspect().atmosphere.strength===24&&MusicSpace.inspect().atmosphere.spread===80'),'Native restart restores center blur mode, strength and spread');
  if(process.env.RIPPLE_QA_833==='1')await require('./qa-833-checks').restart({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_837==='1')await require('./qa-837-checks').restart({evaluate,assert});
  if(process.env.RIPPLE_QA_836==='1')await require('./qa-836-checks').restart({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_835==='1')await require('./qa-835-checks').restart({evaluate,call,click,capture,assert,wait,report,out});
  if(process.env.RIPPLE_QA_834==='1')await require('./qa-834-checks').restart({evaluate,call,click,capture,assert,wait,report,out});
  assert(report.errors.length===0,'No renderer exceptions',report.errors);
  report.ok=true;
}catch(e){report.error=e.stack;console.error(e.stack);}finally{clearTimeout(timeout);await stop();fs.writeFileSync(path.join(out,'record-house-qa.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,'runtime.log'),log);console.log(JSON.stringify({ok:report.ok,checks:report.checks.length,error:report.error,output:out}));process.exitCode=report.ok?0:1;}})();

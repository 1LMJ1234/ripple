'use strict';
// Real native window, CDP pointer/keyboard input, isolated profile. Candidate
// rows in the matching layout stress case are labelled synthetic UI fixtures.
const fs = require('node:fs'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const [file, output, size = 'common'] = process.argv.slice(2);
if (!file || !output) throw new Error('Usage: node tools/run-native-ui-qa.js EXE OUTPUT [common|small|wide|dpi2]');
const out = path.resolve(output), executable = path.resolve(file), root = path.resolve(__dirname, '..');
const conditions = { common: [1180,780,1.5], small: [820,620,1.5], wide: [1920,1080,1], dpi2: [1180,780,2] }[size];
if (!conditions) throw new Error('Unknown dimensions');
fs.mkdirSync(out, { recursive: true });
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const report = { ok: false, checks: [], screenshots: [], geometry: {}, conditions: { requested: conditions, native: true, pointerInput: true } };
let child, connection, timer, processLog = '';
async function port() { const s = net.createServer(); await new Promise(r=>s.listen(0,'127.0.0.1',r)); const p=s.address().port; await new Promise(r=>s.close(r)); return p; }
async function connect(endpoint) {
  for (let i=0;i<200;i++) {
    try {
      const pages=await (await fetch(`${endpoint}/json/list`,{signal:AbortSignal.timeout(800)})).json();
      const page=pages.find(p=>p.type==='page'&&p.url.endsWith('/src/index.html'));
      if (page) {
        const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
        let seq=0; const requests=new Map();
        ws.onmessage=e=>{const m=JSON.parse(e.data);const pending=requests.get(m.id);if(pending){requests.delete(m.id);m.error?pending.reject(Error(JSON.stringify(m.error))):pending.resolve(m.result);}};
        ws.onclose=()=>{for(const pending of requests.values())pending.reject(Error('Native inspector closed'));requests.clear();};
        return { ws, call: (method,params={})=>new Promise((resolve,reject)=>{const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));}) };
      }
    } catch {}
    await wait(100);
  }
  throw Error('Native UI inspection did not start');
}
const evaluate=async expression=>{
  const result=await connection.call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  return result.result.value;
};
const assert=(value,message)=>{if(!value)throw Error(message);report.checks.push(message);};
async function capture(name) {
  await connection.call('Page.bringToFront'); await wait(220);
  const result=await connection.call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  fs.writeFileSync(path.join(out,`${name}.png`),Buffer.from(result.data,'base64')); report.screenshots.push(`${name}.png`);
}
async function click(selector, text = null) {
  const target = `(() => {const nodes=[...document.querySelectorAll(${JSON.stringify(selector)})];const n=${text===null?'nodes[0]':`nodes.find(n=>n.textContent.trim()===${JSON.stringify(text)})`};if(!n)throw Error('Missing click target');n.scrollIntoView({block:'nearest',inline:'nearest'});const r=n.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;const hit=document.elementFromPoint(x,y);return {x,y,width:r.width,height:r.height,hit:!!hit&&(hit===n||n.contains(hit)),disabled:n.disabled};})()`;
  const point=await evaluate(target); assert(point.hit&&!point.disabled, `native pointer can reach ${text||selector}`);
  await connection.call('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});
  await connection.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1}); await wait(160);
}
async function escape() { await connection.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await connection.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait(400); }
async function geometry(name, selectors) {
  const active=await evaluate('[innerWidth,innerHeight,devicePixelRatio]');
  report.conditions.active=active;
  report.conditions.observed ||= [];
  if(!report.conditions.observed.some(value=>JSON.stringify(value)===JSON.stringify(active))) report.conditions.observed.push(active);
  const boxes=await evaluate(`(() => {const result={};for(const s of ${JSON.stringify(selectors)}){const n=document.querySelector(s);if(!n)continue;const r=n.getBoundingClientRect(),c=getComputedStyle(n);result[s]={x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,radius:c.borderTopLeftRadius,overflow:n.scrollWidth-n.clientWidth,marginTop:c.marginTop,position:c.position,translate:c.translate,transform:c.transform};}return result;})()`);
  report.geometry[name]=boxes;return boxes;
}
function inside(box) { const [w,h]=report.conditions.active||report.conditions.actual;return box.x>=-1&&box.y>=-1&&box.right<=w+1&&box.bottom<=h+1; }
(async()=>{
  try {
    const debugPort=await port(); const env={...process.env,RIPPLE_CAPTURE_WIDTH:String(conditions[0]),RIPPLE_CAPTURE_HEIGHT:String(conditions[1]),RIPPLE_STARTUP_METRICS:'1'};
    for(const key of ['RIPPLE_CAPTURE_PATH','RIPPLE_CAPTURE_EVAL','RIPPLE_TUNE_CHECK','ELECTRON_RUN_AS_NODE'])delete env[key];
    const args=[...(path.basename(executable).toLowerCase()==='electron.exe'?[root]:[]),`--remote-debugging-port=${debugPort}`,`--user-data-dir=${path.join(out,'profile')}`,`--force-device-scale-factor=${conditions[2]}`];
    args.push('--disable-features=CalculateNativeWinOcclusion');
    child=spawn(executable,args,{env,windowsHide:true}); child.done=new Promise(r=>child.on('close',r));
    child.stdout.on('data',x=>processLog+=x);child.stderr.on('data',x=>processLog+=x);
    timer=setTimeout(()=>{report.error='Native UI QA timeout';child.kill();},180000);
    connection=await connect(`http://127.0.0.1:${debugPort}`);
    await connection.call('Runtime.enable');
    report.packagedSource=await require('./verify-runtime-package')(evaluate,executable,root);
    await evaluate(`(async()=>{const start=performance.now();while((!document.body||document.body.classList.contains('app-booting')||typeof UiLayout==='undefined')&&performance.now()-start<16000)await new Promise(r=>setTimeout(r,80));if(!document.body||document.body.classList.contains('app-booting')||typeof UiLayout==='undefined')throw Error('Shell did not become ready');await new Promise(r=>setTimeout(r,1200));window.__uiErrors=[];window.addEventListener('error',e=>__uiErrors.push(e.message));window.addEventListener('unhandledrejection',e=>__uiErrors.push(String(e.reason)));})()`);
    report.conditions.actual=await evaluate('[innerWidth,innerHeight,devicePixelRatio]');
    assert(Math.abs(report.conditions.actual[2]-conditions[2])<.01,'native DPR matches the requested test condition');
    await evaluate(`(async()=>{
      Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});
      state.onlineChart='native-ui-audit';state.mine.loaded=true;state.autoHide=false;setFocusHidden(false);
      const imported=await ripple.importAudioPaths(${JSON.stringify(['gapless-a.wav','gapless-b.wav'].map(name=>path.join(root,'tools/fixtures/audio',name)))});
      if(imported.length!==2||imported[0].id===imported[1].id)throw Error('Need two different real WAVs');
      for(const track of imported){await ripple.matchSelect({trackId:track.id,pure:true});track.userConfirmed=true;}
      state.tracks=[...imported,...Array.from({length:40},(_,index)=>({...imported[0],id:'motion-ui-fixture:'+index,title:'合成排布条目 '+(index+1)}))];state.libraryRevision++;state.libraryRenderLimit=120;state.libraryOrder={key:'default',direction:'asc'};state.libraryFacet='tracks';state.librarySource='all';state.libraryGroup='';
      state.current=-1;selectTrack(0,false,{deferEnrichment:true});applyAmbientPreset('instrument',{announce:false});state.volume=0;ensureAudioAnalysis();applyMasterGain();
      document.querySelector('#emptyState').hidden=true;document.querySelector('#libraryCount').textContent='42 首';renderTrackList();
      switchView('player',{transition:false});setMode('immersive');UiMotion.cancel();
      const start=performance.now();while(audio.readyState<2&&performance.now()-start<5000)await new Promise(r=>setTimeout(r,40));if(audio.readyState<2)throw Error('Native audio unavailable');
    })()`);
    await wait(600);
    const historyBox = await geometry('navigation-controls',['#pageBack','#pageForward','.sidebar']);
    assert(inside(historyBox['#pageBack'])&&inside(historyBox['#pageForward']),'both history controls stay reachable in the native viewport');
    assert(historyBox['#pageBack'].width>=36&&historyBox['#pageBack'].height>=36&&historyBox['#pageForward'].height>=36,'back and forward keep 36 px click targets');
    await click('.nav-item[data-view="library"]');
    assert(await evaluate('UiMotion.status().artwork&&document.querySelectorAll(".motion-artwork").length===1'),'player-to-library uses exactly one moving artwork surface');
    await wait(400);
    await evaluate('document.querySelector("#trackList").scrollTop=240;window.__historyScroll=document.querySelector("#trackList").scrollTop');
    const before = await evaluate('document.querySelector(".nav-active-track").getBoundingClientRect().y');
    await click('.nav-item[data-view="online"]');
    const marker = await evaluate('({actual:document.querySelector(".nav-active-track").getBoundingClientRect().y,target:document.querySelector(".nav-item.active").getBoundingClientRect().y})');
    assert(marker.actual>before&&marker.actual<marker.target,'navigation selection travels continuously between rows');
    assert(await evaluate('document.querySelectorAll(".motion-outgoing").length===1&&document.querySelector(".motion-outgoing").inert&&document.querySelector(".motion-outgoing").getAttribute("aria-hidden")==="true"'),'outgoing page remains visible only for compositing and is inaccessible to input');
    await wait(350);
    assert(await evaluate('UiMotion.status().active===0&&UiMotion.status().outgoing===0'),'page transition releases all completed animation resources');
    await click('.nav-item[data-view="mine"]');await wait(350);
    await click('#pageBack');assert(await evaluate('state.activeView==="online"'),'native back button returns to previously visited page');
    await click('#pageBack');assert(await evaluate('state.activeView==="library"'),'second back step preserves page history');
    assert(await evaluate('Math.abs(document.querySelector("#trackList").scrollTop-__historyScroll)<1&&__historyScroll>100'),'returning restores the library scroll position');
    await click('#pageForward');assert(await evaluate('state.activeView==="online"'),'native forward button restores the following page');
    async function alt(key,number){await connection.call('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:number,modifiers:1});await connection.call('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:number,modifiers:1});await wait(100);}
    await evaluate('document.activeElement?.blur()');await alt('ArrowLeft',37);assert(await evaluate('state.activeView==="library"'),'Alt Left navigates back without playing the previous song');
    await alt('ArrowRight',39);assert(await evaluate('state.activeView==="online"'),'Alt Right navigates forward without playing the next song');
    await click('.nav-item[data-view="player"]');await wait(400);
    assert(await evaluate('document.querySelector("#pageForward").disabled&&!UiNavigation.inspect().canForward'),'new page navigation replaces the discarded forward branch');
    await evaluate('openCommandCenter();document.querySelector("#commandSearch").value="返回上一页";filterCommands()');await wait(250);
    await click('#commandList [data-command="page-back"]');assert(await evaluate('state.activeView==="online"'),'new history action is discoverable and works from the command center');
    await click('.nav-item[data-view="player"]');await wait(450);
    const identity = await evaluate('state.tracks[state.current].id');
    await evaluate('audio.loop=true;setPlaybackIntent(true);playAudio()');await wait(200);
    assert(await evaluate('!audio.paused&&audio.currentTime>0'),'real local audio plays before transition stress');
    const sceneReversal=await evaluate(`(async()=>{
      setScene('lightsea');await new Promise(r=>setTimeout(r,80));const before=SceneTransitions.status();
      setScene('orrery');const after=SceneTransitions.status();return {before,after,count:document.querySelectorAll('.scene-transition-snapshot').length};
    })()`);
    assert(sceneReversal.before.snapshot&&sceneReversal.after.snapshot&&sceneReversal.count===1&&sceneReversal.after.bytes<=1280*960*4,'scene reversal keeps exactly one bounded snapshot of the current visible composition');
    await evaluate('(async()=>{const start=performance.now();while(SceneTransitions.status().active&&performance.now()-start<1200)await new Promise(r=>setTimeout(r,25));})()');
    assert(await evaluate('!SceneTransitions.status().snapshot&&SceneTransitions.status().active===0'),'scene crossfade releases its image and animation after completion');
    const reversal = await evaluate(`(async()=>{
      switchView('library');await new Promise(r=>setTimeout(r,95));const old=document.querySelector('.motion-artwork').getBoundingClientRect();
      const before={x:old.x,y:old.y,width:old.width,height:old.height};switchView('player');const next=document.querySelector('.motion-artwork').getBoundingClientRect();
      return {before,after:{x:next.x,y:next.y,width:next.width,height:next.height},copies:document.querySelectorAll('.motion-artwork').length};
    })()`);
    report.artworkReversal=reversal;
    assert(reversal.copies===1&&['x','y','width','height'].every(key=>Math.abs(reversal.before[key]-reversal.after[key])<1),'interrupting artwork movement starts the return from its exact visible rectangle');
    await wait(450);assert(await evaluate('!UiMotion.status().artwork&&!document.querySelector(".motion-artwork-muted")'),'artwork completion restores the real cover without hidden remnants');
    await click('[data-mode="lite"]');assert(await evaluate('UiMotion.status().artwork'),'mode change moves the same artwork instead of restarting nested content animations');
    await wait(650);await click('[data-mode="immersive"]');await wait(650);
    const modeReversal=await evaluate(`(async()=>{
      const nodes=[document.querySelector('#playerView .track-copy'),document.querySelector('#playerView .transport')];
      const bounds=()=>nodes.map(node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,opacity:getComputedStyle(node).opacity,visible:r.width>1&&r.height>1&&getComputedStyle(node).visibility==='visible'};});
      setMode('lite');await new Promise(r=>setTimeout(r,95));const before=bounds();setMode('immersive');const after=bounds();
      return {before,after};
    })()`);
    report.modeReversal=modeReversal;
    const shared=modeReversal.before.map((point,index)=>({point,next:modeReversal.after[index]})).filter(pair=>pair.point.visible&&pair.next.visible);
    assert(shared.length>0&&shared.every(({point,next})=>['x','y','width','height'].every(key=>Math.abs(point[key]-next[key])<1)&&Math.abs(parseFloat(point.opacity)-parseFloat(next.opacity))<.02),'interrupting player mode keeps shared visible controls at their exact current positions');
    await wait(650);
    report.controlShape=await evaluate(`(async()=>{
      const samples=[];const pair=n=>{const parts=getComputedStyle(n).scale.split(' ').map(Number);return Number.isFinite(parts[0])?[parts[0],parts[1]??parts[0]]:[1,1];};
      for(let i=0;i<6;i++){setMode(i%2?'immersive':'lite');await new Promise(r=>setTimeout(r,95));
        for(const selector of ['.transport','.sidebar','.mode-header']){const parent=document.querySelector(selector),a=pair(parent);for(const child of parent.children){const b=pair(child);samples.push({selector,scale:[a[0]*b[0],a[1]*b[1]]});}}
      }
      await new Promise(r=>setTimeout(r,450));return {samples,settled:UiMotion.status()};
    })()`);
    assert(report.controlShape.samples.every(x=>x.scale.every(n=>Math.abs(n-1)<.025)),'controls and labels keep their proportions during six interrupted mode changes');
    assert(report.controlShape.settled.active===0&&!report.controlShape.settled.artwork&&report.controlShape.settled.pending===0,'interrupted mode changes release every animation and artwork copy');
    await capture('mode-immersive');await evaluate('setMode("lite")');await wait(650);await capture('mode-lite');
    const sizes=await geometry('mode-buttons',['.mode-switch','[data-mode=immersive]','[data-mode=lite]']);
    assert(sizes['[data-mode=lite]'].width>=92&&sizes['[data-mode=lite]'].height===36&&sizes['.mode-switch'].height===44,'both mode labels have balanced full-text 36 px targets inside a 44 px group');
    await evaluate('setMode("immersive")');await wait(650);
    for(const material of ['default','frosted','liquid']){
      await evaluate(`applyMaterial(${JSON.stringify(material)});openPanel('interface');document.querySelector('#effectPanel').scrollTop=0`);await wait(350);
      const geometryBefore=await geometry('material-layout-'+material,['#effectPanel','.panel-navigation','#panelTabs','.settings-jump-nav','.sidebar','.mode-header','.transport','.titlebar-tools']);
      await evaluate('document.querySelector("#effectPanel").scrollTop=520');await wait(100);
      const geometryAfter=await geometry('material-scroll-'+material,['#effectPanel','.panel-navigation','#panelTabs','.settings-jump-nav','.sidebar','.mode-header','.transport','.titlebar-tools']);
      assert(Math.abs(geometryBefore['.panel-navigation'].y-geometryAfter['.panel-navigation'].y)<1,material+': secondary menu remains pinned after material switch and scroll');
      if(material!=='default'){const baseline=report.geometry['material-layout-default'];assert(Object.entries(geometryBefore).every(([key,r])=>['x','y','width','height'].every(k=>Math.abs(r[k]-baseline[key][k])<1)),material+': menu geometry exactly matches clear material');}
      await capture('material-'+material);await evaluate('closePanel()');await wait(350);
      const surfaces=await evaluate(`(()=>{const selectors=['.effect-panel','.queue-drawer','.track-detail','.matching-dialog','.command-dialog','.shortcut-dialog','.workflow-popover','.transport-popover','.library-sort-menu'];return selectors.map(selector=>{const style=getComputedStyle(document.querySelector(selector));return {selector,radius:style.borderTopLeftRadius,fill:style.backgroundImage,shadow:style.boxShadow,blur:style.backdropFilter,before:getComputedStyle(document.querySelector(selector),'::before').display};});})()`);
      report.geometry['surfaces-'+material]=surfaces;
      assert(surfaces.every(surface=>surface.radius==='18px'&&surface.fill===surfaces[0].fill&&surface.shadow===surfaces[0].shadow&&surface.blur===surfaces[0].blur&&(material==='liquid'?surface.before!=='none':surface.before==='none')),`${material}: nine menu surfaces share radius, material, shadow and share one deliberate optical treatment`);
    }
    const liquid=report.geometry['surfaces-liquid'][0],frosted=report.geometry['surfaces-frosted'][0];assert(liquid.fill!==frosted.fill&&liquid.blur!==frosted.blur&&liquid.shadow!==frosted.shadow,'liquid glass has distinct transparency, scattering and lens rim highlights');
    await evaluate('applyMaterial("default");openPanel("audio")');await wait(350);
    report.stickyNavigation=await evaluate(`(async()=>{
      setPanelTab('interface');await new Promise(r=>setTimeout(r,350));
      const panel=document.querySelector('#effectPanel'),header=document.querySelector('.panel-navigation');
      panel.scrollTop=0;const top=header.getBoundingClientRect().top,height=header.offsetHeight;
      panel.scrollTop=650;await new Promise(r=>requestAnimationFrame(r));await new Promise(r=>requestAnimationFrame(r));
      const selected=document.querySelector('.settings-jump-nav .active'),r=selected.getBoundingClientRect(),nav=selected.parentElement.getBoundingClientRect();
      const sticky=Math.abs(header.getBoundingClientRect().top-top)<1&&header.offsetHeight===height;
      const visible=r.left>=nav.left-1&&r.right<=nav.right+1;
      panel.scrollTop=0;UiLayout.reveal('.backup-setting');
      await new Promise(r=>setTimeout(r,60));const intermediate=panel.scrollTop,traveling=UiLayout.inspect().traveling;
      panel.dispatchEvent(new WheelEvent('wheel',{deltaY:-120}));const stopped=panel.scrollTop;
      await new Promise(r=>setTimeout(r,300));const canceled=!UiLayout.inspect().traveling&&Math.abs(panel.scrollTop-stopped)<1;
      UiLayout.reveal('.backup-setting');await new Promise(r=>setTimeout(r,300));
      const settled=!UiLayout.inspect().traveling;
      return {sticky,visible,height,intermediate,traveling,canceled,settled};
    })()`);
    assert(report.stickyNavigation.sticky&&report.stickyNavigation.visible,'secondary navigation stays pinned with its active destination visible while scrolling');
    assert(report.stickyNavigation.intermediate>0&&report.stickyNavigation.traveling,'settings destination moves through an intermediate scroll position');
    assert(report.stickyNavigation.canceled&&report.stickyNavigation.settled,'manual scrolling interrupts navigation and a subsequent destination completes without stale frames');
    await evaluate('setPanelTab("audio")');await wait(350);
    const categoryTrack=await evaluate(`(async()=>{
      const marker=document.querySelector('#panelTabs .segment-active-track');const first=marker.getBoundingClientRect().x;
      setPanelTab('interface');await new Promise(r=>setTimeout(r,70));const moving=marker.getBoundingClientRect().x;
      await new Promise(r=>setTimeout(r,300));const target=marker.getBoundingClientRect().x;
      return {first,moving,target};
    })()`);
    assert(categoryTrack.moving>categoryTrack.first&&categoryTrack.moving<categoryTrack.target,'secondary category selection glides continuously between buttons');
    await evaluate('setPanelTab("audio")');await wait(350);
    await capture('settings-redesign');
    await alt('ArrowLeft',37);assert(await evaluate('state.activeView==="player"&&document.querySelector("#effectPanel").classList.contains("open")'),'history shortcuts respect an open modal sheet');
    await evaluate('setPanelTab("interface")');await wait(70);
    assert(await evaluate('UiMotion.status().active>0'),'category content shares a short coordinated transition');
    await evaluate('setPanelTab("audio");setPanelTab("visual");closePanel()');await wait(400);
    assert(await evaluate('UiMotion.status().active===0&&UiMotion.status().pending===0'),'rapid settings category changes cancel stale animation work');
    await evaluate('openPlayQueue();setQueueTab("upnext")');await wait(350);
    await click('#queueTabs [data-queue-tab="history"]');
    assert(await evaluate('state.queueTab==="history"&&UiMotion.status().active>0'),'queue history changes through the coordinated function transition');
    await evaluate('setQueueTab("upnext");closePlayQueue()');await wait(400);
    assert(await evaluate('UiMotion.status().active===0'),'queue function reversal releases its animation after closing');
    report.performance = await evaluate(`(async()=>{
      const frames=[],longTasks=[];let last=0,frame=0,running=true,maxSurfaces=0,maxOutgoing=0,maxArtwork=0;
      const observer=new PerformanceObserver(list=>{for(const entry of list.getEntries())if(longTasks.length<128)longTasks.push({ms:entry.duration,at:entry.startTime});});observer.observe({type:'longtask',buffered:false});
      const tick=now=>{if(last&&frames.length<1000)frames.push(now-last);last=now;maxSurfaces=Math.max(maxSurfaces,UiMotion.status().active);maxOutgoing=Math.max(maxOutgoing,UiMotion.status().outgoing);maxArtwork=Math.max(maxArtwork,document.querySelectorAll('.motion-artwork').length);if(running)frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);
      for(let i=0;i<32;i++){switchView(['library','online','mine','player'][i%4]);await new Promise(r=>setTimeout(r,40));openPanel(i%2?'audio':'visual');await new Promise(r=>setTimeout(r,40));closePanel();}
      await new Promise(r=>setTimeout(r,450));running=false;cancelAnimationFrame(frame);observer.disconnect();const sorted=frames.slice().sort((a,b)=>a-b),percentile=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))];
      return {window:[innerWidth,innerHeight,devicePixelRatio],visibility:document.visibilityState,samples:frames.length,frameIntervals:{p50:percentile(.5),p95:percentile(.95),max:sorted.at(-1)},longTasks,maxSurfaces,maxOutgoing,maxArtwork,settled:UiMotion.status(),note:'Visible native renderer with real audio. RAF intervals during programmatic rapid UI stress, not GPU execution time or a universal FPS guarantee.'};
    })()`);
    assert(report.performance.visibility==='visible'&&report.performance.samples>=60,'motion stress records a useful visible native frame sample');
    assert(report.performance.maxOutgoing<=1&&report.performance.maxArtwork<=1&&report.performance.maxSurfaces<=8,'rapid actions keep compositor surfaces and artwork copies bounded');
    assert(report.performance.settled.active===0&&report.performance.settled.outgoing===0&&!report.performance.settled.artwork&&report.performance.settled.pending===0,'rapid animation stress finishes with no stale pages, copies or pending frames');
    assert(await evaluate('!audio.paused&&state.tracks[state.current].id')===identity,'page and menu stress preserves real audio playback and current identity');
    assert(await evaluate('UiNavigation.inspect().entries.length<=24'),'page history remains bounded after repeated navigation');
    await connection.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await evaluate('switchView("library");openPanel("audio")');await wait(120);
    assert(await evaluate('UiMotion.status().active===0&&!UiMotion.status().artwork&&getComputedStyle(document.querySelector("#effectPanel")).transitionDuration==="0s"'),'reduced motion immediately settles pages, artwork and menus');
    await evaluate('UiLayout.reveal(".eq-setting")');
    assert(await evaluate('!UiLayout.inspect().traveling&&getComputedStyle(document.querySelector("#panelTabs .segment-active-track")).transitionDuration==="0s"'),'reduced motion settles destination scrolling and segmented selection immediately');
    await evaluate('closePanel();switchView("player")');await wait(50);await connection.call('Emulation.setEmulatedMedia',{features:[]});
    await evaluate('audio.loop=false;setPlaybackIntent(false);audio.pause();switchView("library")');await wait(450);await capture('library-redesign');
    await click('#librarySort');await capture('sort-redesign');await escape();
    report.rendererErrors=await evaluate('__uiErrors');assert(report.rendererErrors.length===0,'menu and motion audit has no uncaught renderer errors');
    report.ok=true;
  } catch(error) { report.error=error.stack; }
  finally {
    clearTimeout(timer);
    if(connection?.ws.readyState===WebSocket.OPEN){try{await evaluate('setTimeout(()=>ripple.windowAction("close"),30);true');}catch{}connection.ws.close();}
    if(child){await Promise.race([child.done,wait(5000)]);if(child.exitCode===null){const kill=spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});await new Promise(r=>kill.once('close',r));}}
    fs.writeFileSync(path.join(out,'menu-motion-qa.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,'menu-motion-qa.log'),processLog);
    console.log(JSON.stringify({ok:report.ok,error:report.error,checks:report.checks.length,screenshots:report.screenshots.length,conditions:report.conditions},null,2));if(!report.ok)process.exitCode=1;
  }
})();


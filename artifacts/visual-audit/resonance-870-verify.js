'use strict';
// Real Electron, isolated data and synthetic audio. Never touches the user's library.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),packaged=!!process.env.RIPPLE_VERIFY_EXE;
const exe=process.env.RIPPLE_VERIFY_EXE||path.join(root,'node_modules/electron/dist/electron.exe');
const dir=path.join(__dirname,'resonance-870'),results=[];fs.mkdirSync(dir,{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let child,app,runtimeLog='';const exceptions=[];
function check(name,ok,detail){results.push({name,ok,detail});console.log((ok?'PASS ':'FAIL ')+name+' '+JSON.stringify(detail??''));}
async function connect(url){
  const ws=new WebSocket(url);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});let id=0;const pending=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}};
  const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id,timer=setTimeout(()=>{pending.delete(n);reject(Error('CDP timeout '+method));},30000);pending.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));});
  const ev=async expression=>{let r;try{r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});}catch(e){throw Error(e.message+' '+expression.slice(0,180));}if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  await call('Runtime.enable');return{ev,call,close:()=>ws.close()};
}
async function screenshot(name){const s=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(s.data,'base64'));}
(async()=>{
  const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));
  const env={...process.env,RIPPLE_SKIP_GUIDE:'1',RIPPLE_CAPTURE_WIDTH:'1440',RIPPLE_CAPTURE_HEIGHT:'900'};delete env.ELECTRON_RUN_AS_NODE;
  child=spawn(exe,[...(packaged?[]:[root]),'--user-data-dir='+path.join(__dirname,'profiles','resonance-'+crypto.randomUUID()),'--remote-debugging-port='+port,'--force-device-scale-factor=1','--disable-features=CalculateNativeWinOcclusion'],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});
  for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{runtimeLog=(runtimeLog+b).slice(-60000);});
  let page;for(let i=0;i<150;i++){try{const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(700)})).json();page=pages.find(p=>p.url.endsWith('/src/index.html'));if(page)break;}catch{}await wait(150);}
  if(!page)throw Error('Isolated main window unavailable');app=await connect(page.webSocketDebuggerUrl);
  await app.ev('(async()=>{const at=performance.now();while((!window.ListeningPersonalization||document.body.classList.contains("app-booting"))&&performance.now()-at<25000)await new Promise(r=>setTimeout(r,80));await EntryMotion.finished;})()');
  const integrity=await require('../../tools/verify-runtime-package')(app.ev,exe,root);check('Loaded source matches the selected runtime',true,integrity);
  const fixture=path.join(root,'tools/fixtures/audio/tone.wav');
  await app.ev('window.__fieldImport=null;ripple.importAudioPaths('+JSON.stringify([fixture])+').then(t=>window.__fieldImport=t).catch(e=>window.__fieldImport={error:String(e)});true');
  let imported;for(let i=0;i<100;i++){imported=await app.ev('window.__fieldImport');if(imported)break;await wait(200);}
  if(!Array.isArray(imported)||!imported.length)throw Error('Synthetic fixture import did not complete: '+JSON.stringify(imported));
  check('Synthetic local audio imports through the real IPC',true,{tracks:imported.length});
  await app.ev('state.tracks=window.__fieldImport;state.tracks[0].title="Between the stars / 在星光里听见每一次细小的回响";state.tracks[0].artist="Ripple Studio";selectTrack(0,false,{deferEnrichment:true});true');
  await app.ev('switchView("player");MusicSpace.setMode("immersive");state.autoHide=false;state.volume=0;applyMasterGain();setFocusHidden(false);ListeningStudio.set("scenePolicy","off");state.comfortMotion=false;syncComfortMotion();ripple.windowAction("focus");true');
  await wait(700);
  for(const mode of ['constellation','sonic','chromatic']){
    await app.ev('setAtmosphere('+JSON.stringify(mode)+');state.qualityLevel=2;state.density=135;');await wait(650);
    const data=await app.ev('({field:ResonanceField.inspect(),layer:{width:document.getElementById("roomAtmosphere").width,height:document.getElementById("roomAtmosphere").height},selected:document.querySelector("[data-atmosphere='+mode+']").getAttribute("aria-pressed"),transition:SceneTransitions.status()})');
    check('Music field renders with bounded resources '+mode,data.field.mode===mode&&data.field.visible>50&&data.field.visible<=160&&data.field.checks<=1920&&data.layer.width*data.layer.height<=2010000&&data.selected==='true'&&!data.transition.atmosphereSnapshot,data);
    await app.ev('Appearance.set("dark");setFocusHidden(true)');await wait(500);await screenshot(mode+'-dark');await app.ev('setFocusHidden(false)');
  }
  await app.ev('state.smoothedLow=state.smoothedMid=state.smoothedHigh=0;draw(performance.now()+40,true)');
  const envelope=await app.ev('({low:state.smoothedLow,mid:state.smoothedMid,allowed:ListeningStudio.sceneAllowed()})');
  check('Ambient envelopes keep updating while dynamic scenes are disabled',!envelope.allowed&&envelope.low>0&&envelope.mid>0,envelope);
  const pacing=await app.ev('(async()=>{let n=0,last=state.lastDraw;const began=performance.now();while(performance.now()-began<1400){await new Promise(requestAnimationFrame);if(state.lastDraw!==last){n++;last=state.lastDraw;}}return{n,elapsed:performance.now()-began}})()');
  check('Ambient-only rendering follows the selected frame cap instead of 12 FPS',pacing.n>=25,pacing);
  await app.ev('document.getElementById("intensity").value=0;document.getElementById("intensity").dispatchEvent(new Event("input",{bubbles:true}));');await wait(200);
  const zero=await app.ev('(()=>{const c=document.getElementById("roomAtmosphere"),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return{pixels:n,transition:SceneTransitions.status(),motes:ParticleMotes.inspect().motes}})()');
  check('Zero effect strength completely clears the ambient layer and feedback',zero.pixels===0&&zero.transition.active===0&&zero.motes===0,zero);
  await app.ev('document.getElementById("intensity").value=100;document.getElementById("intensity").dispatchEvent(new Event("input",{bubbles:true}));setAtmosphere("constellation");setAtmosphere("sonic");setAtmosphere("chromatic");');
  const fade=await app.ev('({status:SceneTransitions.status(),copies:document.querySelectorAll(".atmosphere-transition-snapshot").length})');
  check('Rapid field changes retain exactly one bounded outgoing composition',fade.copies===1&&fade.status.atmosphereSnapshot&&fade.status.bytes<=1280*960*4,fade);await wait(650);
  check('Crossfade releases its snapshot after completion',await app.ev('!SceneTransitions.status().atmosphereSnapshot&&!document.querySelector(".atmosphere-transition-snapshot")'));
  await app.ev('ParticleMotes.burst(400,300,"theme");state.comfortMotion=true;syncComfortMotion()');await wait(100);
  check('Live comfort switch clears existing interaction particles',await app.ev('ParticleMotes.inspect().motes===0'));
  await app.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await wait(200);
  const still=await app.ev('(async()=>{const a=ResonanceField.inspect();await new Promise(r=>setTimeout(r,250));return{a,b:ResonanceField.inspect()}})()');
  check('Reduced motion freezes the field and keeps bounded static detail',still.b.visible<=160&&still.b.sprites<=8&&JSON.stringify(still.a.clocks)===JSON.stringify(still.b.clocks),still);
  await app.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});await app.ev('state.comfortMotion=false;syncComfortMotion()');
  for(const [width,height]of [[1440,900],[1180,620],[1024,768]])for(const theme of ['light','dark']){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await app.ev('Appearance.set('+JSON.stringify(theme)+');applyMaterial("liquid");UiLayout.openDestination("visual:.atmosphere-setting");');await wait(400);
    const layout=await app.ev('(()=>{const p=document.getElementById("effectPanel").getBoundingClientRect(),cards=[...document.querySelectorAll(".music-field-option")].map(n=>{const r=n.getBoundingClientRect();return{left:r.left,right:r.right,width:r.width,height:r.height,overflow:n.scrollWidth>n.clientWidth+2}});return{panel:p.toJSON(),cards,close:(()=>{const n=document.getElementById("closePanel"),r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===n||n.contains(hit)})()}})()');
    check('Effect settings fit and controls remain clickable '+[width,height,theme].join('-'),layout.panel.x>=0&&layout.panel.right<=width&&layout.panel.bottom<=height&&layout.close&&layout.cards.every(c=>c.left>=layout.panel.left&&c.right<=layout.panel.right&&!c.overflow),layout);
    if(width===1440)await screenshot('settings-'+theme);
    await app.ev('document.getElementById("atmosphereTune").click()');await wait(200);
    const tune=await app.ev('Array.from(document.querySelectorAll('+JSON.stringify('#tunePanel [data-tune-scope="atm:chromatic"]')+')).map(n=>n.dataset.tuneKey)');check('Selected field exposes all four tuning controls '+[width,height,theme].join('-'),['speed','density','size','response'].every(k=>tune.includes(k)),tune);await app.ev('closePanel()');
  }
  await app.call('Emulation.setDeviceMetricsOverride',{width:1180,height:620,deviceScaleFactor:1,mobile:false});
  await app.ev('document.getElementById("spaceMenu").open=true');await wait(180);await app.ev('document.getElementById("singleModeMenu").open=true');await wait(180);
  await app.ev('document.querySelector("#singleModeMenu > .optical-menu button").focus()');const oldTime=await app.ev('audio.currentTime');
  await app.call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown'});await app.call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown'});
  const key=await app.ev('({time:audio.currentTime,inside:!!document.activeElement.closest("#singleModeMenu > .optical-menu")})');check('Arrow keys navigate the submenu without seeking audio',key.inside&&key.time===oldTime,key);
  await app.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await app.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});await wait(180);
  check('Escape returns focus to the submenu trigger',await app.ev('!document.getElementById("singleModeMenu").open&&document.activeElement===document.querySelector("#singleModeMenu > summary")'));
  await app.ev('document.getElementById("spaceMenu").open=false;switchView("library");document.getElementById("libraryDiscoveryToggle").click()');await wait(220);
  const discovery=await app.ev('(()=>{const n=document.getElementById("libraryDiscovery"),r=n.getBoundingClientRect();return{open:n.matches(":popover-open"),left:r.left,right:r.right,top:r.top,bottom:r.bottom}})()');
  check('Library tools use the shared viewport-safe floating surface',discovery.open&&discovery.left>=12&&discovery.right<=1180-12&&discovery.top>=12&&discovery.bottom<=620-12,discovery);
  await app.ev('document.getElementById("libraryDiscovery").hidePopover();state.lyrics=[{t:0,text:"让每一束光，慢慢找到自己的方向"},{t:2,text:"听见星光落下，听见此刻的回响"},{t:4.2,text:"Between the notes, a quieter sky"}];ListeningStudio.lyricsChanged();ListeningStudio.set("appearanceScope","all");ListeningStudio.set("globalAppearance","highlight");Appearance.set("dark");ListeningDesign.go("stage");audio.currentTime=1;');await wait(500);
  for(const style of ['aurora','prism','halo','letterpress','pv']){
    await app.ev('ListeningStudio.set("stageStyle",'+JSON.stringify(style)+');ListeningStudio.set("stageParticle",1.5);ListeningStudio.stageFrame();');await wait(450);
    const stage=await app.ev('(()=>{const s=document.getElementById("performanceStage"),canvases=[...document.querySelectorAll("#auroraStageField,#spectrumMesh,#prismStageField,#pvStageField")].filter(c=>!c.hidden&&getComputedStyle(c).display!=="none");return{hidden:s.hidden,style:s.dataset.studioStyle,canvases:canvases.map(c=>({id:c.id,pixels:c.width*c.height})),glyphs:s.querySelectorAll(".lyric-unit").length}})()');
    check('Refined stage preserves a bounded visible composition '+style,!stage.hidden&&stage.style===style&&stage.canvases.some(c=>c.pixels>1)&&stage.canvases.every(c=>c.pixels<=2400000),stage);
    if(style==='aurora'||style==='pv')await screenshot('stage-'+style);
    await app.ev('ListeningStudio.set("stageParticle",0);ListeningStudio.stageFrame()');await wait(120);
    check('Particle detail remains adjustable while paused '+style,await app.ev('ListeningStudio.inspect().prefs.stageParticle===0'));
  }
  await app.ev('ListeningStudio.set("stageStyle","aurora");ListeningStudio.stageFrame()');await wait(100);
  const writes=await app.ev('(()=>{let n=0;const node=document.getElementById("performanceLine"),o=new MutationObserver(rows=>{n+=rows.filter(r=>r.target.classList?.contains("lyric-unit")).length});o.observe(node,{attributes:true,subtree:true});for(let i=0;i<8;i++)ListeningStudio.stageFrame();const rows=o.takeRecords();n+=rows.filter(r=>r.target.classList?.contains("lyric-unit")).length;o.disconnect();return n})()');
  check('Unchanged paused glyphs stop redundant per-character style writes',writes===0,writes);
  check('No uncaught renderer exceptions',exceptions.length===0,exceptions);
})().catch(e=>{check('Native verification completes',false,e.stack);}).finally(async()=>{
  fs.writeFileSync(path.join(__dirname,'resonance-870-verify.json'),JSON.stringify({packaged,results},null,2));
  fs.writeFileSync(path.join(dir,'runtime.log'),runtimeLog);
  console.log('SUMMARY '+JSON.stringify({total:results.length,failed:results.filter(r=>!r.ok).length}));
  if(app){try{await Promise.race([app.ev('ripple.windowAction("close")'),wait(1200)]);}catch{}app.close();}await wait(1000);child?.kill();process.exitCode=results.length&&results.every(r=>r.ok)?0:1;
});

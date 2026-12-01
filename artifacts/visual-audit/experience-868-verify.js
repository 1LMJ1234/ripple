'use strict';
/* 迷你播放器 / 桌面歌词：形式切换、记忆与"散开式关闭"的验证。
   这两个是独立窗口，用 CDP 直接连它们自己的 page target。 */
const fs = require('node:fs'), path = require('node:path'), net = require('node:net'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..', '..');
const exe = process.env.RIPPLE_VERIFY_EXE || path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
const packaged = Boolean(process.env.RIPPLE_VERIFY_EXE);
const profile = path.join(__dirname, 'profiles', 'nodes-' + crypto.randomUUID());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' ' + JSON.stringify(detail ?? '')); };

async function connect(url) {
  const ws = new WebSocket(url); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data), p = pending.get(m.id); if (p) { pending.delete(m.id); p(m.result); } };
  const call = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expr) => { const r = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await call('Runtime.enable');
  return { ev, close: () => ws.close(), call };
}
async function target(port, suffix, tries = 80) {
  for (let i = 0; i < tries; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(600) })).json();
      const page = pages.find((p) => p.url.endsWith(suffix));
      if (page) return page;
    } catch {}
    await wait(150);
  }
  return null;
}

(async () => {
  const server = net.createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const port = server.address().port; await new Promise((r) => server.close(r));
  const env = { ...process.env, RIPPLE_CAPTURE_WIDTH: '1440', RIPPLE_CAPTURE_HEIGHT: '900' }; delete env.ELECTRON_RUN_AS_NODE; delete env.RIPPLE_SKIP_GUIDE;
  const child = spawn(exe, [...(packaged ? [] : [root]), '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion'], { env, windowsHide: true });
  const main = await target(port, '/src/index.html');
  if (!main) throw new Error('main window unavailable');
  const app = await connect(main.webSocketDebuggerUrl);
  await app.ev('(async()=>{const s=performance.now();while((!document.body||document.body.classList.contains("app-booting"))&&performance.now()-s<25000)await new Promise(r=>setTimeout(r,100));})()');
  const fixtures = ['tone.wav'].map((f) => path.join(root, 'tools/fixtures/audio', f));
  await app.ev(`(async()=>{state.tracks=await ripple.importAudioPaths(${JSON.stringify(fixtures)});
    state.tracks[0].title='晚风留声';state.tracks[0].artist='林晚棠';state.tracks[0].album='纸上夜曲';
    selectTrack(0,false,{deferEnrichment:true});state.volume=0;applyMasterGain();MusicSpace.refresh();})()`);
  await wait(500);






  const dir=path.join(__dirname,'experience-868');fs.mkdirSync(dir,{recursive:true});
  await app.ev('ripple.windowAction("focus");state.autoHide=false;');
  const waitReady=async()=>{await wait(200);await app.ev('(async()=>{const at=performance.now();while((document.body.classList.contains("app-booting")||!window.ListeningGuide||!window.EntryMotion)&&performance.now()-at<20000)await new Promise(r=>setTimeout(r,80));await EntryMotion.finished;const guide=ListeningGuide.inspect();if(guide.everyLaunch||!guide.seen){const end=performance.now()+4000;while(!ListeningGuide.inspect().open&&performance.now()<end)await new Promise(r=>setTimeout(r,50));}})()');await wait(300);};
  await app.ev('(async()=>{const at=performance.now();while(!ListeningGuide.inspect().open&&performance.now()-at<5000)await new Promise(r=>setTimeout(r,80));})()');
  check('Fresh profile automatically opens the introduction',await app.ev('ListeningGuide.inspect().open'));
  const audioBefore=await app.ev('audio.paused');
  await app.call('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',text:' '});await app.call('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space'});
  check('Welcome keyboard activation cannot trigger background playback',await app.ev('audio.paused')===audioBefore);
  await app.ev('ListeningGuide.close();ListeningGuide.open()');
  for(const [width,height]of [[1440,900],[1024,768],[1180,620]])for(const theme of ['light','dark']){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await app.ev('Appearance.set('+JSON.stringify(theme)+');ListeningGuide.open()');await wait(150);
    const layout=await app.ev('(()=>{const d=document.getElementById("listeningGuide"),r=d.getBoundingClientRect(),buttons=Array.from(d.querySelectorAll("button")).filter(b=>b.getClientRects().length),bad=buttons.filter(b=>{const q=b.getBoundingClientRect();return q.left<r.left||q.right>r.right||q.bottom>r.bottom||q.top<r.top});return{inside:r.left>=12&&r.right<=innerWidth-12&&r.top>=12&&r.bottom<=innerHeight-12,bad:bad.map(b=>b.id),heading:document.getElementById("guideTitle").textContent}})()');
    check('Introduction remains readable and bounded '+width+' '+theme,layout.inside&&!layout.bad.length,layout);
    if(width===1440){const shot=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,'guide-'+theme+'.png'),Buffer.from(shot.data,'base64'));}
  }
  const pages=await app.ev('(()=>{const titles=[];for(let i=0;i<4;i++){titles.push(document.getElementById("guideTitle").textContent);document.getElementById("guideNext").click();}return{titles,prefs:ListeningGuide.inspect(),stored:JSON.parse(localStorage.getItem("ripple-listening-guide-v1"))}})()');
  check('All four pages complete and save the default one-time preference',new Set(pages.titles).size===4&&!pages.prefs.open&&pages.stored.seen&&!pages.stored.everyLaunch,pages);
  await app.call('Page.reload');await waitReady();check('Next launch does not repeat a completed introduction',await app.ev('!ListeningGuide.inspect().open'));
  await app.ev('UiLayout.openDestination("tools:#listeningGuideSetting");document.getElementById("reopenListeningGuide").click();const c=document.querySelector("#listeningGuide [data-guide-repeat]");c.checked=true;c.dispatchEvent(new Event("change",{bubbles:true}));ListeningGuide.close();');
  await app.call('Page.reload');await waitReady();check('Every-launch choice persists and reopens automatically',await app.ev('ListeningGuide.inspect().open&&ListeningGuide.inspect().everyLaunch'));
  await app.ev('const c=document.querySelector("#listeningGuide [data-guide-repeat]");c.checked=false;c.dispatchEvent(new Event("change",{bubbles:true}));');
  await app.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await app.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});
  check('Escape closes only the introduction and saves the repeat choice',await app.ev('!ListeningGuide.inspect().open&&!ListeningGuide.inspect().everyLaunch'));
  await app.call('Page.reload');await waitReady();check('Turning repeat off survives a full renderer restart',await app.ev('!ListeningGuide.inspect().open'));
  await app.ev('state.tracks=[{id:"test-guide",title:"流动的月光",artist:"Ripple",album:"场景测试",duration:268}];state.current=0;state.volume=0;switchView("player");MusicSpace.setMode("immersive");state.autoHide=false;document.getElementById("libraryCount").textContent="1378";');
  await wait(750);
  for(const [width,height]of [[2560,1368],[1440,900],[1024,768],[1180,620]]){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    for(const theme of ['light','dark'])for(const active of [false,true]){
      await app.ev('Appearance.set('+JSON.stringify(theme)+');ListeningStudio.set("scenePolicy",'+JSON.stringify(active?'immersive':'off')+');setFocusHidden(false);document.getElementById("focusLyric").classList.add("has-text");document.getElementById("focusLyric").classList.remove("is-status");document.getElementById("focusLyricMain").innerHTML="<span class=lyric-unit>Cause I really wanna stay at your house</span>";document.getElementById("focusLyricTrans").textContent="因为我真心希望，我能永远停留在你的港湾啊";document.getElementById("focusLyricNext").textContent="I could not wait for you to come clear the cupboards";document.getElementById("focusLyric").style.setProperty("--lyric-scale","2");');await wait(250);
      const v=await app.ev('(()=>{const n=document.getElementById("focusLyric"),r=n.getBoundingClientRect(),c=document.getElementById("coverWrap").getBoundingClientRect(),t=document.querySelector(".transport").getBoundingClientRect(),s=getComputedStyle(n),p=getComputedStyle(n,"::before"),m=getComputedStyle(document.getElementById("focusLyricMain"));return{background:s.backgroundColor,blur:s.backdropFilter,radius:s.borderRadius,scrim:p.backgroundImage,scrimDisplay:p.display,ink:m.color,shadow:m.textShadow,clear:r.bottom<t.top-12&&c.bottom<t.top-12,apart:r.left>=c.right+12,inside:r.right<=innerWidth&&r.top>=130,width:r.width,height:r.height}})()');
      check('Integrated captions keep scenery and controls clear '+[width,height,theme,active?'scene':'paper'].join('-'),v.background==='rgba(0, 0, 0, 0)'&&v.blur==='none'&&v.radius==='0px'&&v.clear&&v.apart&&v.inside&&(active?v.scrim==='none'&&v.scrimDisplay==='none'&&v.ink==='rgb(245, 243, 236)':v.scrimDisplay==='none'),v);
      if(width===1440&&active){const shot=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,'immersive-'+theme+'.png'),Buffer.from(shot.data,'base64'));}
    }
  }
  for(const [width,height]of [[1440,900],[1180,620]]){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await app.ev('ListeningStudio.openMenu("spaces")');await wait(220);
    const menu=await app.ev('(()=>{const n=document.getElementById("studioMenu"),r=n.getBoundingClientRect();return{top:n.matches(":popover-open"),inside:r.left>=10&&r.right<=innerWidth-10&&r.top>=10&&r.bottom<=innerHeight-10,count:n.querySelectorAll(".studio-option").length,details:n.querySelectorAll(".studio-option small").length,selected:n.querySelectorAll(".studio-option[aria-pressed=true]").length}})()');check('Space choice uses one anchored surface with descriptions '+width,menu.top&&menu.inside&&menu.count===6&&menu.details===6&&menu.selected===1,menu);
    await app.ev('document.querySelector("#studioMenu header button:last-child").focus()');
    await app.call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowUp',code:'ArrowUp'});await app.call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowUp',code:'ArrowUp'});
    check('Keyboard navigation skips the disabled root-back control '+width,await app.ev('document.activeElement.classList.contains("studio-option")&&!document.activeElement.disabled'));
    await app.ev('ListeningStudio.closeMenu();MusicSpace.setMode("stage");ListeningStudio.set("stageStyle","aurora");ListeningStudio.openMenu("舞台镜头");');await wait(220);
    const choose=label=>app.ev('Array.from(document.querySelectorAll("#studioMenu .studio-option")).find(b=>b.querySelector("strong").textContent==='+JSON.stringify(label)+').click()');
    await choose('切句运镜');await wait(200);
    const hierarchy=await app.ev('(()=>{const n=document.getElementById("studioMenu"),r=n.getBoundingClientRect(),p=document.getElementById("effectPanel").getBoundingClientRect();return{path:ListeningStudio.inspect().menuPath,rail:n.querySelectorAll(".studio-category-rail button").length,crumbs:n.querySelectorAll(".studio-breadcrumbs button").length,visible:r.left>=p.left&&r.right<=p.right&&r.top>=p.top&&r.bottom<=p.bottom}})()');check('Second-level settings retain category and a clickable return path '+width,hierarchy.path.join('/')==='舞台镜头/切句运镜'&&hierarchy.rail>=3&&hierarchy.crumbs===2&&hierarchy.visible,hierarchy);
    await app.ev('document.querySelector("#studioMenu .studio-breadcrumbs button").click()');check('Breadcrumb returns without closing the settings surface '+width,await app.ev('ListeningStudio.inspect().menuOpen&&ListeningStudio.inspect().menuPath.length===1'));
    if(width===1440){await wait(230);const shot=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,'menu.png'),Buffer.from(shot.data,'base64'));}
    await app.ev('ListeningStudio.closeMenu()');
  }
  const selectedStyle=await app.ev('(()=>{const read=n=>{const s=getComputedStyle(n);return{fill:s.backgroundColor,edge:s.borderTopColor,color:s.color}};ListeningStudio.openMenu("spaces");const space=read(document.querySelector("#studioMenu .studio-option[aria-pressed=true]"));ListeningStudio.closeMenu();UiLayout.openDestination("visual:.material-layout-setting");applyMaterial("liquid");const material=read(document.querySelector("[data-material=liquid]"));closePanel();return{space,material}})()');check('Space and material selections share the same visual vocabulary',JSON.stringify(selectedStyle.space)===JSON.stringify(selectedStyle.material),selectedStyle);
  const noise=await app.ev('(async()=>{ParticleMotes.clear();for(let i=0;i<25;i++)ParticleMotes.orbit({x:400,y:400,width:80,height:40});const active=ParticleMotes.inspect();await new Promise(r=>setTimeout(r,1600));return{active,idle:ParticleMotes.inspect().motes}})()');check('Richer randomized particles respect their budget and stop after the interaction',noise.active.motes<=1280&&noise.active.kinds.dust>0&&noise.active.kinds.thread>0&&noise.idle===0,noise);
  fs.writeFileSync(path.join(__dirname,'experience-868-verify.json'),JSON.stringify({packaged,results},null,2));console.log('SUMMARY '+JSON.stringify({total:results.length,failed:results.filter(r=>!r.ok).length}));try{await app.ev('ripple.windowAction("close")')}catch{}app.close();await wait(1200);child.kill();process.exitCode=results.every(r=>r.ok)?0:1;
})().catch(e=>{console.error(e);process.exitCode=1;});

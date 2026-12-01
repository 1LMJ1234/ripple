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
  const env = { ...process.env, RIPPLE_CAPTURE_WIDTH: '1440', RIPPLE_CAPTURE_HEIGHT: '900' }; delete env.ELECTRON_RUN_AS_NODE; env.RIPPLE_SKIP_GUIDE='1';
  const child = spawn(exe, [...(packaged ? [] : [root]), '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion'], { env, windowsHide: true });
  const main = await target(port, '/src/index.html');
  if (!main) throw new Error('main window unavailable');
  const app = await connect(main.webSocketDebuggerUrl);
  await app.ev('(async()=>{const s=performance.now();while((!document.body||document.body.classList.contains("app-booting"))&&performance.now()-s<25000)await new Promise(r=>setTimeout(r,100));})()');

  const dir=path.join(__dirname,'personal-869');fs.mkdirSync(dir,{recursive:true});
  const boot=await app.ev('EntryMotion.inspect()');check('Actual startup invokes the bounded gathering presentation',boot.count>500&&boot.targets>0&&boot.duration===1400,boot);await app.ev('EntryMotion.finished');
  await app.ev('ripple.windowAction("focus")');await wait(350);
  const stableBefore=await app.ev('Array.from(document.querySelectorAll(".sidebar,.content,.transport")).map(n=>{const r=n.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})');
  await app.ev('state.autoHide=false;ListeningPersonalization.set("entryDensity","full");EntryMotion.start();true');await wait(220);
  const incoming=await app.ev('({entry:EntryMotion.inspect(),particles:ParticleMotes.inspect()})');check('Many particles converge on visible interface targets',incoming.entry.active&&incoming.particles.families.materialize>800&&incoming.particles.motes<=1280,incoming);
  const stableDuring=await app.ev('Array.from(document.querySelectorAll(".sidebar,.content,.transport")).map(n=>{const r=n.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})');check('Gathering presentation never moves fixed controls',JSON.stringify(stableBefore)===JSON.stringify(stableDuring),{before:stableBefore,during:stableDuring});
  let shot=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,'arrival.png'),Buffer.from(shot.data,'base64'));
  await app.ev('EntryMotion.finished');check('Arrival leaves no ongoing particles or stale presentation styles',await app.ev('!EntryMotion.inspect().active&&ParticleMotes.inspect().motes===0&&!document.body.classList.contains("entry-materializing")'));
  const replay=await app.ev('(async()=>{EntryMotion.start();EntryMotion.start();await Promise.resolve();return EntryMotion.inspect().active})()');check('Restarting arrival is not canceled by the previous completion',replay);
  await app.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await app.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});check('User input immediately ends arrival without leaving invisible controls',await app.ev('!EntryMotion.inspect().active&&ParticleMotes.inspect().motes===0'));
  const quiet=await app.ev('(()=>{state.comfortMotion=true;EntryMotion.start();const v=EntryMotion.inspect();state.comfortMotion=false;return v})()');check('Comfort mode skips presentation and particle allocation',!quiet.active&&quiet.count===0,quiet);
  const off=await app.ev('(()=>{ListeningPersonalization.set("entryStyle","off");EntryMotion.start();const v=EntryMotion.inspect();ListeningPersonalization.set("entryStyle","assembly");return v})()');check('Arrival can be switched off explicitly',!off.active&&off.duration===0,off);
  const fade=await app.ev('(()=>{ListeningPersonalization.set("entryStyle","fade");EntryMotion.start();return EntryMotion.inspect()})()');check('Gentle arrival uses a short presentation without particles',fade.active&&fade.count===0&&fade.duration<=600,fade);await app.ev('EntryMotion.finished');await app.ev('ListeningPersonalization.set("entryStyle","assembly")');
  const fixtures=['tone.wav'].map(f=>path.join(root,'tools/fixtures/audio',f));await app.ev('(async()=>{state.tracks=await ripple.importAudioPaths('+JSON.stringify(fixtures)+');selectTrack(0,false,{deferEnrichment:true});switchView("player");MusicSpace.setMode("immersive");state.autoHide=false;ListeningStudio.set("scenePolicy","immersive");})()');await wait(800);
  const caption='document.getElementById("focusLyric").classList.add("has-text");document.getElementById("focusLyric").classList.remove("is-status");document.getElementById("focusLyricMain").innerHTML="<span class=lyric-unit>Hide away, a little company in the moonlight</span>";document.getElementById("focusLyricTrans").textContent="让歌声与此刻的场景融为一体";document.getElementById("focusLyricNext").textContent="Looking high and low, someone let me know";';
  for(const [width,height]of [[1440,900],[1180,620]])for(const theme of ['light','dark'])for(const layout of ['balanced','centered','compact']){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await app.ev('Appearance.set('+JSON.stringify(theme)+');setFocusHidden(false);ListeningPersonalization.set("captionLayout",'+JSON.stringify(layout)+');'+caption);await wait(650);
    const v=await app.ev('(()=>{const n=document.getElementById("focusLyric"),r=n.getBoundingClientRect(),c=document.getElementById("coverWrap").getBoundingClientRect(),t=document.querySelector(".transport").getBoundingClientRect(),s=getComputedStyle(n);return{unmodified:!document.getElementById("immersiveScrim")&&getComputedStyle(n,"::before").display==="none"&&s.backgroundColor==="rgba(0, 0, 0, 0)",clear:r.bottom<t.top-12&&c.bottom<t.top-12,inside:r.left>=0&&r.right<=innerWidth&&r.top>135&&c.top>135,separated:document.body.dataset.captionLayout==="centered"?c.bottom<=r.top-10:r.left>=c.right+12,rect:{x:r.x,y:r.y,width:r.width,height:r.height},cover:{x:c.x,y:c.y,width:c.width,height:c.height}}})()');
    check('Scene-preserving responsive caption layout '+[width,height,theme,layout].join('-'),v.unmodified&&v.clear&&v.inside&&v.separated,v);
    if(width===1440&&theme==='dark'){shot=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,'layout-'+layout+'.png'),Buffer.from(shot.data,'base64'));}
  }
  for(const [width,height,dpr]of [[1024,768,1],[1707,912,1.5]])for(const layout of ['balanced','centered','compact']){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});
    await app.ev('ListeningPersonalization.set("captionLayout",'+JSON.stringify(layout)+');ListeningPersonalization.set("coverSize","large");ListeningPersonalization.set("captionSize",135);ListeningPersonalization.set("captionMargin",80);'+caption);await wait(650);
    const v=await app.ev('(()=>{const r=document.getElementById("focusLyric").getBoundingClientRect(),c=document.getElementById("coverWrap").getBoundingClientRect(),t=document.querySelector(".transport").getBoundingClientRect();return{inside:r.left>=0&&r.right<=innerWidth&&c.top>=135,clear:r.bottom<t.top-12&&c.bottom<t.top-12,separated:document.body.dataset.captionLayout==="centered"?c.bottom<r.top-10:r.left>=c.right+12}})()');check('Largest text, margin and cover fit without collisions '+[width,height,dpr,layout].join('-'),v.inside&&v.clear&&v.separated,v);
  }
  await app.call('Emulation.setDeviceMetricsOverride',{width:1180,height:620,deviceScaleFactor:1,mobile:false});
  await app.ev('ListeningPersonalization.set("captionLayout","balanced");ListeningPersonalization.set("coverSize","normal");ListeningPersonalization.set("captionSize",100);ListeningPersonalization.set("captionMargin",40);'+caption);await wait(650);
  const expanded=await app.ev('(async()=>{const before=document.getElementById("focusLyric").getBoundingClientRect().width;ListeningPersonalization.set("showCover",false);await new Promise(r=>setTimeout(r,500));return{before,after:document.getElementById("focusLyric").getBoundingClientRect().width,cover:getComputedStyle(document.getElementById("coverWrap")).visibility}})()');check('Hiding the cover gives its space to the caption',expanded.after>expanded.before+100&&expanded.cover==='hidden',expanded);
  const options=await app.ev('(()=>{ListeningPersonalization.set("showTranslation",false);ListeningPersonalization.set("showNext",false);ListeningPersonalization.set("captionInk","cool");ListeningPersonalization.set("readability","none");const v={trans:getComputedStyle(document.getElementById("focusLyricTrans")).display,next:getComputedStyle(document.getElementById("focusLyricNext")).display,ink:getComputedStyle(document.getElementById("focusLyricMain")).color,shadow:getComputedStyle(document.getElementById("focusLyricMain")).textShadow};return v})()');check('Content, color and pure-text preferences take effect',options.trans==='none'&&options.next==='none'&&options.ink==='rgb(222, 239, 255)'&&options.shadow==='none',options);
  const halo=await app.ev('(()=>{ListeningPersonalization.set("readability","halo");const n=document.getElementById("focusLyric"),r=n.getBoundingClientRect(),s=getComputedStyle(n,"::before");return{display:s.display,position:s.position,height:parseFloat(s.height),bound:r.height,fill:s.backgroundImage}})()');check('Optional soft halo stays confined to the caption area',halo.display==='block'&&halo.position==='absolute'&&halo.height<=halo.bound+.5&&halo.fill.includes('radial-gradient'),halo);
  await app.ev('ListeningPersonalization.set("readability","shadow");ListeningPersonalization.set("showCover",true);ListeningPersonalization.set("showTranslation",true);ListeningPersonalization.set("showNext",true);ListeningPersonalization.set("captionInk","auto");');
  await wait(650);
  const hide=await app.ev('(async()=>{const n=document.getElementById("focusLyric"),before=n.getBoundingClientRect().left;setFocusHidden(true);await new Promise(r=>setTimeout(r,600));return{before,after:n.getBoundingClientRect().left,bottom:n.getBoundingClientRect().bottom}})()');check('Hidden chrome releases sidebar space for immersive content',hide.after<hide.before-100&&hide.bottom<=620,hide);await app.ev('setFocusHidden(false)');
  for(const target of ['listening:#captionSettings','visual:#entryLayoutSettings']){
    await app.ev('UiLayout.openDestination('+JSON.stringify(target)+')');await wait(250);
    const v=await app.ev('(()=>{const p=document.getElementById("effectPanel"),q=p.getBoundingClientRect(),n=document.getElementById('+JSON.stringify(target.split('#')[1])+'),r=n.getBoundingClientRect();return{visible:!n.classList.contains("settings-pane-hidden")&&r.height>0,inside:r.left>=q.left&&r.right<=q.right,labels:n.querySelectorAll(".personal-field > small").length}})()');check('Customization page is grouped, explained and inside its panel '+target,v.visible&&v.inside&&v.labels>=4,v);
    if(target.startsWith('listening')){shot=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,'customization.png'),Buffer.from(shot.data,'base64'));}
    await app.ev('closePanel()');
  }
  await app.ev('ListeningPersonalization.set("captionSize",120);ListeningPersonalization.set("entryPace",1900);ListeningPersonalization.set("controlDensity","compact");');
  await app.call('Page.reload');await wait(800);await app.ev('(async()=>{const at=performance.now();while((!window.EntryMotion||document.body.classList.contains("app-booting"))&&performance.now()-at<20000)await new Promise(r=>setTimeout(r,80));await EntryMotion.finished;})()');
  const persisted=await app.ev('ListeningPersonalization.inspect()');check('Listening and entry preferences survive a renderer restart',persisted.captionSize===120&&persisted.entryPace===1900&&persisted.controlDensity==='compact',persisted);
  await app.ev('ListeningGuide.open();document.querySelector("#listeningGuide .guide-details").open=true;');
  const details=await app.ev('document.querySelector("#listeningGuide .guide-details").textContent');check('The introduction explains background blending and settings with examples',details.includes('不再强行压暗')&&details.includes('沉浸字幕'),details);
  await app.ev('ListeningGuide.close()');await wait(1600);
  const runtime=await app.ev('({left:document.querySelectorAll(".entry-materializing").length,motes:ParticleMotes.inspect().motes})');check('Final presentation leaves no animated remnants',runtime.left===0&&runtime.motes===0,runtime);
  fs.writeFileSync(path.join(__dirname,'personal-869-verify.json'),JSON.stringify({packaged,results},null,2));console.log('SUMMARY '+JSON.stringify({total:results.length,failed:results.filter(r=>!r.ok).length}));try{await app.ev('ripple.windowAction("close")')}catch{}app.close();await wait(1200);child.kill();process.exitCode=results.every(r=>r.ok)?0:1;
})().catch(e=>{console.error(e);process.exitCode=1;});

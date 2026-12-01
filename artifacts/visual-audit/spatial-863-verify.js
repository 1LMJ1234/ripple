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
  const env = { ...process.env, RIPPLE_CAPTURE_WIDTH: '1440', RIPPLE_CAPTURE_HEIGHT: '900' }; delete env.ELECTRON_RUN_AS_NODE;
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



  const dir=path.join(__dirname,'spatial-863');fs.mkdirSync(dir,{recursive:true});
  const shot=async(name)=>{const r=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(r.data,'base64'));};
  for(const theme of ['light','dark']){
    await app.ev('Appearance.set('+JSON.stringify(theme)+');switchView("library");UiLayout.openDestination("listening:.lyric-layout-setting");');await wait(400);
    const compact=await app.ev('(()=>{const d=document.getElementById("interfaceShortcuts");return {closed:!d.open,hidden:getComputedStyle(d.querySelector(".settings-quick")).display==="none",height:d.getBoundingClientRect().height};})()');check('Secondary controls start folded '+theme,compact.closed&&compact.hidden&&compact.height<55,compact);
    await app.ev('document.getElementById("interfaceShortcuts").open=true');await wait(450);
    const quick=await app.ev('(()=>{const buttons=[...document.querySelectorAll("#interfaceShortcuts button")];return{count:buttons.length,within:buttons.every(b=>{const r=b.getBoundingClientRect();return r.x>=0&&r.right<=innerWidth&&r.y>=0&&r.bottom<=innerHeight&&r.height>20})}})()');check('Expanded shortcuts remain in the panel '+theme,quick.count>=7&&quick.within,quick);await shot('settings-'+theme);
    await app.ev('document.getElementById("interfaceShortcuts").open=false;closePanel();switchView("library");');await wait(400);await shot('library-'+theme);
  }
  await app.ev('switchView("player");MusicSpace.setMode("immersive");');await wait(700);
  const frames=await app.ev('(async()=>{const deltas=[];let last=performance.now();ParticleMotes.clear();for(let i=0;i<30;i++)ParticleMotes.burst(innerWidth/2,innerHeight/2,"mode");const peak=ParticleMotes.inspect();for(let i=0;i<90;i++)await new Promise(r=>requestAnimationFrame(t=>{deltas.push(t-last);last=t;r()}));deltas.shift();deltas.sort((a,b)=>a-b);return{peak:peak.motes,capacity:peak.capacity,median:deltas[Math.floor(deltas.length*.5)],p95:deltas[Math.floor(deltas.length*.95)],remaining:ParticleMotes.inspect().motes}})()');check('Repeated feedback obeys the global particle budget',frames.peak===frames.capacity,frames);await wait(1800);check('Particle feedback fully settles',await app.ev('ParticleMotes.inspect().motes===0'));
  await app.ev('window.qaMotePixels=()=>{const c=document.getElementById("moteLayer"),p=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let a=0,x=0,y=0,n=0;for(let i=3;i<p.length;i+=4){if(!p[i])continue;const k=(i-3)/4;a+=p[i];x+=(k%c.width)*p[i];y+=Math.floor(k/c.width)*p[i];n++}return{x:x/a*innerWidth/c.width,y:y/a*innerHeight/c.height,pixels:n}}');
  const directional=await app.ev('(async()=>{ParticleMotes.clear();const x=innerWidth/2,y=innerHeight/2;dispatchEvent(new PointerEvent("pointermove",{clientX:x-80,clientY:y}));await new Promise(r=>setTimeout(r,50));dispatchEvent(new PointerEvent("pointermove",{clientX:x,clientY:y}));ParticleMotes.interact(document.getElementById("play"),x,y);await new Promise(r=>setTimeout(r,180));return{origin:x,...qaMotePixels()}})()');check('Light threads inherit the pointer direction',directional.pixels>30&&directional.x>directional.origin+10,directional);await shot('directional-feedback');
  await app.ev('ParticleMotes.clear();MusicSpace.setMode("vinyl");');await wait(900);
  const vertical=await app.ev('(async()=>{const s=document.getElementById("seek");s.value=250;s.max=1000;const r=s.getBoundingClientRect();ParticleMotes.clear();const emitted=ParticleMotes.trail(s);await new Promise(r=>setTimeout(r,100));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return{emitted,motes:ParticleMotes.inspect(),hidden:document.hidden,rect:{x:r.x,y:r.y,width:r.width,height:r.height},...qaMotePixels()}})()');check('Vertical deck seek emits at its actual thumb',vertical.rect.height>vertical.rect.width&&Math.abs(vertical.x-vertical.rect.x-vertical.rect.width/2)<45&&vertical.y>vertical.rect.y+vertical.rect.height*.4,vertical);

  await app.ev('UiLayout.openDestination("audio:.eq-setting")');await wait(500);
  const eq=await app.ev('(async()=>{const s=document.querySelector("#eqBands input");s.value=-6;const r=s.getBoundingClientRect();ParticleMotes.clear();ParticleMotes.trail(s);await new Promise(r=>setTimeout(r,100));return{rect:{x:r.x,y:r.y,width:r.width,height:r.height},...qaMotePixels()}})()');check('Rotated EQ sliders emit at their actual thumb',eq.rect.height>eq.rect.width&&Math.abs(eq.x-eq.rect.x-eq.rect.width/2)<45&&eq.y>eq.rect.y+eq.rect.height*.4,eq);await app.ev('closePanel()');
  await app.ev('ParticleMotes.clear();state.comfortMotion=true;ParticleMotes.burst(200,200,"mode")');check('Comfort mode suppresses feedback',await app.ev('ParticleMotes.inspect().motes===0'));await app.ev('state.comfortMotion=false');
  await app.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await app.ev('ParticleMotes.clear();ParticleMotes.burst(200,200,"mode")');check('Reduced motion suppresses feedback',await app.ev('ParticleMotes.inspect().motes===0'));await app.call('Emulation.setEmulatedMedia',{features:[]});
  const continuity=await app.ev('(async()=>{MusicSpace.setMode("immersive");await new Promise(r=>setTimeout(r,600));let ready=0,rejected=[];const original=document.startViewTransition.bind(document);document.startViewTransition=f=>{const t=original(f);t.ready.then(()=>ready++,e=>rejected.push(e.message));return t;};for(const mode of ["lyrics","vinyl","immersive"]){const t=ListeningDesign.go(mode);await t;await new Promise(r=>setTimeout(r,650));}document.startViewTransition=original;return{ready,rejected,active:UiMotion.status().transition,chrome:getComputedStyle(document.querySelector(".titlebar")).viewTransitionName,transport:getComputedStyle(document.querySelector(".transport")).viewTransitionName}})()');check('Named controls participate in real continuous transitions',continuity.ready===3&&continuity.rejected.length===0&&!continuity.active&&continuity.transport==='playback-controls',continuity);await shot('immersive');
  fs.writeFileSync(path.join(__dirname,'spatial-863-verify.json'),JSON.stringify({results},null,2));const failed=results.filter(r=>!r.ok).length;console.log('SUMMARY '+JSON.stringify({total:results.length,failed}));try{await app.ev('ripple.windowAction("close")');}catch{}app.close();await wait(1100);child.kill();process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;});

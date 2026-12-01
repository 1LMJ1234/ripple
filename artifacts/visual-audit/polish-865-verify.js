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



  const dir=path.join(__dirname,'polish-865');fs.mkdirSync(dir,{recursive:true});const shot=async name=>{const r=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(r.data,'base64'));};
  await app.ev('ripple.windowAction("focus");ParticleMotes.setDetail("full");');await wait(250);
  const families=await app.ev('(()=>{const out={};const nav=document.querySelector(".nav-item[data-view=library]"),summary=document.querySelector("#musicManagement > summary");for(const [name,emit]of [["contact",()=>ParticleMotes.interact(document.getElementById("play"),500,400)],["navigation",()=>ParticleMotes.burstAt(nav,"view")],["menu",()=>ParticleMotes.burstAt(summary,"view")],["mode",()=>ParticleMotes.burst(500,400,"mode")],["track",()=>ParticleMotes.burst(500,400,"track")],["scrub",()=>ParticleMotes.burst(500,400,"scrub")]]){ParticleMotes.clear();emit();out[name]=ParticleMotes.inspect();}ParticleMotes.clear();return out})()');check('Interactions select distinct particle families',Object.entries(families).every(([key,value])=>value.families[key]>0),families);
  await app.ev('ParticleMotes.interact(document.getElementById("play"),innerWidth/2,innerHeight/2)');await wait(90);check('Button feedback includes a visible lens ripple',await app.ev('ParticleMotes.inspect().rings>0'));await shot('contact');await app.ev('ParticleMotes.clear();ParticleMotes.burstAt(document.querySelector(".nav-item[data-view=library]"),"view")');await wait(130);await shot('navigation');
  const bridge=await app.ev('(async()=>{ParticleMotes.clear();ParticleMotes.bridge({x:200,y:250,width:80,height:80},{x:900,y:430,width:120,height:120},{duration:420});await new Promise(r=>setTimeout(r,140));return ParticleMotes.inspect()})()');check('Artwork motion carries a bounded light trail',bridge.families.bridge>50&&bridge.motes<=bridge.capacity,bridge);await shot('artwork-bridge');await wait(450);check('Artwork light trail settles after its flight',await app.ev('ParticleMotes.inspect().motes===0'));
  for(const theme of ['light','dark']){
    await app.ev('Appearance.set('+JSON.stringify(theme)+');switchView("library");');await wait(300);
    const start=await app.ev('(()=>{const n=document.createElement("div");n.id="qaExitSurface";Object.assign(n.style,{position:"fixed",left:"300px",top:"200px",width:"180px",height:"100px",opacity:".18",transform:"rotate(3deg)",background:"var(--accent)",zIndex:"999"});document.body.append(n);const b=n.getBoundingClientRect();void WindowMotion.exit("close");const a=n.getBoundingClientRect();return{before:{x:b.x,y:b.y},after:{x:a.x,y:a.y},opacity:Number(getComputedStyle(n).opacity)}})()');check('Exit preserves initial transparency and position '+theme,Math.hypot(start.before.x-start.after.x,start.before.y-start.after.y)<1&&start.opacity<=.181&&start.opacity>.1,start);await wait(250);await shot('exit-'+theme);await app.ev('WindowMotion.reset();document.getElementById("qaExitSurface").remove()');await wait(250);
  }
  const queued=await app.ev('(async()=>{switchView("player");MusicSpace.setMode("immersive");await new Promise(r=>setTimeout(r,500));const original=document.startViewTransition.bind(document),tasks=[];let rejected=[];document.startViewTransition=update=>{const t=original(update);tasks.push(t);t.ready.catch(e=>rejected.push(e.message));return t};const a=ListeningDesign.go("lyrics");await new Promise(r=>setTimeout(r,50));const b=ListeningDesign.go("vinyl");await new Promise(r=>setTimeout(r,30));const c=ListeningDesign.go("stage");await new Promise(r=>setTimeout(r,30));const d=ListeningDesign.go("immersive");await Promise.all([a,b,c,d]);document.startViewTransition=original;return{calls:tasks.length,rejected,mode:MusicSpace.inspect().mode,active:UiMotion.status().transition,heroes:document.querySelectorAll("[data-journey-hero],#vinylJourneyHero").length}})()');check('Rapid mode input finishes intact takes and follows the latest choice',queued.calls===2&&queued.rejected.length===0&&queued.mode==='immersive'&&!queued.active&&queued.heroes===0,queued);
  const leave=await app.ev('(async()=>{const a=ListeningDesign.go("lyrics");await new Promise(r=>setTimeout(r,50));const b=ListeningDesign.go("vinyl");switchView("library");await Promise.all([a,b]);return state.activeView})()');check('Leaving the player cancels queued mode navigation',leave==='library',leave);
  await app.ev('switchView("player");MusicSpace.setMode("vinyl");RecordPlayer3D.setMode("2d",{animate:false})');await wait(800);
  const title=await app.ev('(()=>{const n=document.getElementById("vinylTitle"),parent=n.parentElement;const before=parent.getBoundingClientRect().height;n.textContent="Very long title ".repeat(25);const after=parent.getBoundingClientRect().height;return{before,after,overflow:n.scrollWidth>n.clientWidth,ellipsis:getComputedStyle(n).textOverflow}})()');check('Long track titles retain stable record-room geometry',Math.abs(title.before-title.after)<1&&title.overflow&&title.ellipsis==='ellipsis',title);await shot('record-title');
  fs.writeFileSync(path.join(__dirname,'polish-865-verify.json'),JSON.stringify({packaged,results},null,2));console.log('SUMMARY '+JSON.stringify({total:results.length,failed:results.filter(r=>!r.ok).length}));try{await app.ev('ripple.windowAction("close")')}catch{}app.close();await wait(1200);child.kill();process.exitCode=results.every(r=>r.ok)?0:1;
})().catch(e=>{console.error(e);process.exitCode=1;});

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
  await wait(500);await app.ev('EntryMotion.finished');





  const dir=path.join(__dirname,'immersive-8661');fs.mkdirSync(dir,{recursive:true});
  await app.ev('ripple.windowAction("focus");switchView("player");MusicSpace.setMode("immersive");state.autoHide=false;state.lyrics=[];document.getElementById("libraryCount").textContent="1378";ListeningStudio.set("scenePolicy","off");');
  for(const [width,height]of [[2560,1368],[1440,900],[1024,768],[1180,620]]){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    for(const theme of ['light','dark']){
      await app.ev('Appearance.set('+JSON.stringify(theme)+');setFocusHidden(false);document.getElementById("focusLyric").classList.add("has-text");document.getElementById("focusLyricMain").innerHTML="<span class=lyric-unit>Cause I really wanna stay at your house</span>";document.getElementById("focusLyricTrans").textContent="因为我真心希望，我能永远停留在你的港湾啊";document.getElementById("focusLyricNext").textContent="I could not wait for you to come clear the cupboards";document.getElementById("focusLyric").style.setProperty("--lyric-scale","2");');await wait(450);
      const result=await app.ev('(()=>{const r=id=>document.getElementById(id).getBoundingClientRect(),l=r("focusLyric"),c=r("coverWrap"),t=document.querySelector(".transport").getBoundingClientRect(),n=document.querySelector(".nav-item[data-view=library] > span:not(.nav-icon):not(.nav-count)"),rgb=s=>s.match(/[\\d.]+/g).slice(0,3).map(Number),lum=a=>a.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0),ink=getComputedStyle(document.getElementById("focusLyricMain")).color,paper="rgb("+getComputedStyle(document.documentElement).getPropertyValue("--paper-rgb")+")",a=lum(rgb(ink)),b=lum(rgb(paper));return{contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),ink,paper,clear:l.bottom<=t.top-12&&c.bottom<=t.top-12,apart:l.left>=c.right+12,inside:l.right<=innerWidth&&l.top>=140,nav:n.scrollWidth<=n.clientWidth+1,navWidths:[n.scrollWidth,n.clientWidth],height:l.height}})()');
      check('Readable lyrics and separated controls '+width+'x'+height+' '+theme,result.contrast>=4.5&&result.clear&&result.apart&&result.inside&&result.nav,result);
      const shot=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,width+'-'+height+'-'+theme+'.png'),Buffer.from(shot.data,'base64'));
    }
  }
  fs.writeFileSync(path.join(__dirname,'immersive-8661-verify.json'),JSON.stringify({packaged,results},null,2));console.log('SUMMARY '+JSON.stringify({total:results.length,failed:results.filter(r=>!r.ok).length}));try{await app.ev('ripple.windowAction("close")')}catch{}app.close();await wait(1200);child.kill();process.exitCode=results.every(r=>r.ok)?0:1;
})().catch(e=>{console.error(e);process.exitCode=1;});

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


  const dir=path.join(__dirname,'repair-862');fs.mkdirSync(dir,{recursive:true});
  const shot=async(name)=>{const r=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(r.data,'base64'));};
  for(const theme of ['light','dark']){
    await app.ev('Appearance.set('+JSON.stringify(theme)+');MusicSpace.setView("collage");UiLayout.openDestination("listening:.lyric-layout-setting")');await wait(400);
    const controls=await app.ev('({fonts:document.querySelectorAll("#lyricFontSwitch button").length,visible:[...document.querySelectorAll("#lyricFontSwitch button,#lyricScaleImmersive,#lyricScaleLite")].every(e=>e.getClientRects().length>0),open:document.querySelector(".lyric-layout-setting").open})');check('Real lyric controls visible from collage '+theme,controls.fonts===5&&controls.visible&&controls.open,controls);await shot('lyric-controls-'+theme);
    await app.ev('closePanel();switchView("mine");');await wait(300);const mine=await app.ev('(()=>{const h=document.getElementById("mineHome"),cards=[...h.querySelectorAll(":scope > .mine-platform:not(.local-playlists)")];return{local:document.getElementById("localPlaylists").parentElement===h,cards:cards.length,widths:cards.map(c=>c.getBoundingClientRect().width),overflow:h.scrollWidth>h.clientWidth+1}})()');check('All playlist providers share one responsive grid '+theme,mine.local&&mine.cards===3&&!mine.overflow&&Math.max(...mine.widths)-Math.min(...mine.widths)<2,mine);await shot('playlists-'+theme);
  }
  await app.ev('switchView("library");const base=state.tracks[0];state.tracks=Array.from({length:180},(_,i)=>({...base,id:"qa-long-"+i,title:"Long library track "+i,artist:"QA artist",userConfirmed:true}));state.libraryRenderLimit=180;state.libraryRevision=(state.libraryRevision||0)+1;renderTrackList();');await wait(300);
  const rows=await app.ev('document.querySelectorAll("#trackList .track-row").length');check('Long list has real rows',rows>=30,rows);
  await app.ev('document.getElementById("trackList").scrollTop=900');await wait(350);const table=await app.ev('(()=>{const h=document.querySelector("#libraryView .list-head").getBoundingClientRect(),l=document.getElementById("trackList").getBoundingClientRect();return{headBottom:h.bottom,listTop:l.top,scroll:document.getElementById("trackList").scrollTop}})()');check('Header stays outside the scrolled row viewport',table.listTop>=table.headBottom-1&&table.scroll>0,table);await shot('long-library-scrolled');
  await app.ev('closePanel();ParticleMotes.clear();ParticleMotes.burst(innerWidth/2,innerHeight/2,"mode");');await wait(100);const count=await app.ev('ParticleMotes.inspect()');check('Denser bounded particles',count.motes>=60&&count.motes<=count.capacity,count);await wait(250);await shot('natural-particles');await wait(1600);check('Particle engine becomes idle after feedback',await app.ev('ParticleMotes.inspect().motes===0'));
  fs.writeFileSync(path.join(__dirname,'repair-862-verify.json'),JSON.stringify({results},null,2));const failed=results.filter(r=>!r.ok).length;console.log('SUMMARY '+JSON.stringify({total:results.length,failed}));try{await app.ev('ripple.windowAction("close")');}catch{}app.close();await wait(1100);child.kill();process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;});
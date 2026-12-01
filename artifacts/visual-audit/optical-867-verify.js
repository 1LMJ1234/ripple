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





  const dir=path.join(__dirname,'optical-867');fs.mkdirSync(dir,{recursive:true});
  await app.ev('ripple.windowAction("focus");state.autoHide=false;');
  for(const [width,height,deviceScaleFactor]of [[1440,900,1],[1024,768,1],[1180,620,1],[1707,912,1.5]]){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:false});
    for(const theme of ['light','dark'])for(const material of ['default','frosted','liquid']){
      await app.ev('Appearance.set('+JSON.stringify(theme)+');applyMaterial('+JSON.stringify(material)+');UiLayout.openDestination("visual:.material-layout-setting")');await wait(350);
      const v=await app.ev('(()=>{const p=document.getElementById("effectPanel"),r=p.getBoundingClientRect(),s=getComputedStyle(p),b=document.getElementById("closePanel"),q=b.getBoundingClientRect(),h=document.elementFromPoint(q.x+q.width/2,q.y+q.height/2);return{inside:r.x>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,fill:s.backgroundImage,color:s.color,blur:s.backdropFilter,button:h===b||b.contains(h),reflection:getComputedStyle(p,"::after").backdropFilter}})()');
      check('Material preserves geometry and controls '+[width,height,theme,material].join('-'),v.inside&&v.button&&(material==='default'?v.blur==='none':v.blur.includes('blur'))&&v.reflection==='none',v);
      await app.ev('document.querySelector("#settingsDestinations > summary").click()');await wait(240);
      const menu=await app.ev('(()=>{const n=document.querySelector(".settings-jump-nav"),r=n.getBoundingClientRect();return{open:n.matches(":popover-open"),height:r.height,inside:r.x>=10&&r.right<=innerWidth-10&&r.y>=10&&r.bottom<=innerHeight-10,scroll:n.scrollHeight>=n.clientHeight}})()');check('Section menu stays in the viewport '+[width,height,theme,material].join('-'),menu.open&&menu.inside&&menu.height>=200,menu);
      if(width===1440){const shot=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,theme+'-'+material+'.png'),Buffer.from(shot.data,'base64'));}
      await app.ev('document.getElementById("settingsDestinations").open=false;closePanel()');
    }
  }
  const particles=await app.ev('(async()=>{ParticleMotes.clear();ParticleMotes.orbit({x:400,y:300,width:80,height:40});ParticleMotes.dismiss({x:500,y:200,width:300,height:220});const active=ParticleMotes.inspect();await new Promise(r=>setTimeout(r,1600));return{active,idle:ParticleMotes.inspect().motes,pending:SurfaceSystem.inspect().pending}})()');check('Orbit and dismissal share a bounded, idle-stopping particle engine',particles.active.families.orbit>0&&particles.active.families.dismiss>0&&particles.active.motes<=1280&&particles.idle===0&&!particles.pending,particles);
  await app.ev('UiLayout.openDestination("audio:.eq-setting");document.getElementById("settingsSearchToggle").click()');await wait(350);
  const finder=await app.ev('(()=>{const n=document.getElementById("settingsFinder"),r=n.getBoundingClientRect();return{open:n.matches(":popover-open"),height:r.height,inside:r.x>=10&&r.right<=innerWidth-10&&r.bottom<=innerHeight-10}})()');check('Settings finder measures correctly before entering the top layer',finder.open&&finder.height>100&&finder.inside,finder);
  const levels=await app.ev('(()=>{applyMaterial("liquid");const n=document.getElementById("effectPanel"),out=[];for(const level of ["soft","deep"]){setMaterialLevel(level,false);out.push({blur:getComputedStyle(n).backdropFilter,width:n.getBoundingClientRect().width})}setMaterialLevel("balanced",false);return out})()');check('Material intensity changes optical response without changing geometry',levels[0].blur!==levels[1].blur&&levels[0].width===levels[1].width,levels);
  await app.ev('closePanel()');
  for(const [width,height]of [[1440,900],[1180,620]]){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await app.ev('document.getElementById("spaceMenu").open=true');await wait(200);await app.ev('document.getElementById("singleModeMenu").open=true');await wait(250);
    const menus=await app.ev('Array.from(document.querySelectorAll("#spaceMenu > .optical-menu,#singleModeMenu > .optical-menu")).map(n=>{const r=n.getBoundingClientRect();return{open:n.matches(":popover-open"),inside:r.x>=10&&r.right<=innerWidth-10&&r.top>=10&&r.bottom<=innerHeight-10,place:n.dataset.placement}})');check('Nested music-space menus use bounded top-layer surfaces '+width,menus.length===2&&menus.every(n=>n.open&&n.inside),menus);
    await app.ev('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');await wait(250);check('Escape closes every nested optical surface '+width,await app.ev('!document.querySelector(".optical-menu:popover-open")'));
  }
  fs.writeFileSync(path.join(__dirname,'optical-867-verify.json'),JSON.stringify({packaged,results},null,2));console.log('SUMMARY '+JSON.stringify({total:results.length,failed:results.filter(r=>!r.ok).length}));try{await app.ev('ripple.windowAction("close")')}catch{}app.close();await wait(1200);child.kill();process.exitCode=results.every(r=>r.ok)?0:1;
})().catch(e=>{console.error(e);process.exitCode=1;});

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
  const inspectorServer=net.createServer();await new Promise(r=>inspectorServer.listen(0,"127.0.0.1",r));const inspectorPort=inspectorServer.address().port;await new Promise(r=>inspectorServer.close(r));
  const env = { ...process.env, RIPPLE_CAPTURE_WIDTH: '1440', RIPPLE_CAPTURE_HEIGHT: '900' }; delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe, [...(packaged ? [] : [root]), '--inspect='+inspectorPort,'--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion'], { env, windowsHide: true });
  const main = await target(port, '/src/index.html');
  if (!main) throw new Error('main window unavailable');
  const app = await connect(main.webSocketDebuggerUrl);
  await app.ev('(async()=>{const s=performance.now();while((!document.body||document.body.classList.contains("app-booting"))&&performance.now()-s<25000)await new Promise(r=>setTimeout(r,100));})()');
  const fixtures = ['tone.wav'].map((f) => path.join(root, 'tools/fixtures/audio', f));
  await app.ev(`(async()=>{state.tracks=await ripple.importAudioPaths(${JSON.stringify(fixtures)});
    state.tracks[0].title='晚风留声';state.tracks[0].artist='林晚棠';state.tracks[0].album='纸上夜曲';
    selectTrack(0,false,{deferEnrichment:true});state.volume=0;applyMasterGain();MusicSpace.refresh();})()`);
  await wait(500);



  const debugPages=await(await fetch('http://127.0.0.1:'+inspectorPort+'/json/list')).json();const mainDebug=await connect(debugPages[0].webSocketDebuggerUrl);
  await mainDebug.ev('(()=>{const e=process.getBuiltinModule("module").createRequire(process.cwd()+"/package.json")("electron");for(const w of e.BrowserWindow.getAllWindows()){w.show();w.focus();}})()');await wait(400);
  check('Window action tests start with a visible native window',await mainDebug.ev('process.getBuiltinModule("module").createRequire(process.cwd()+"/package.json")("electron").BrowserWindow.getAllWindows()[0].isVisible()'));
  const dir=path.join(__dirname,'harmony-864');fs.mkdirSync(dir,{recursive:true});
  const shot=async name=>{const r=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(r.data,'base64'));};
  const click=async selector=>{const p=await app.ev('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y);return{x,y,hit:h===e||e.contains(h)}})()');if(!p.hit)throw Error('Pointer blocked: '+selector);await app.call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:p.x,y:p.y});await app.call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:p.x,y:p.y});await wait(280);};
  for(const theme of ['light','dark']){
    await app.ev('Appearance.set('+JSON.stringify(theme)+');switchView("library");');await wait(350);
    const rail=await app.ev('({manage:!document.getElementById("musicManagement").open,imports:document.querySelectorAll("#musicManagement button").length,workshop:!!document.querySelector("#listeningToolsDock #creativeOpen"),outside:!document.querySelector(".sidebar nav #creativeOpen")})');check('Navigation separates listening and management '+theme,rail.manage&&rail.imports===2&&rail.workshop&&rail.outside,rail);await shot('library-'+theme);
    await app.ev('UiLayout.openDestination("visual:.material-layout-setting")');await wait(350);
    const section=await app.ev('({folded:!document.getElementById("settingsDestinations").open,label:document.querySelector("#settingsDestinations > summary").textContent,density:document.querySelectorAll("#particleDetailSwitch button").length})');check('One section chooser replaces the overflowing index '+theme,section.folded&&section.label.includes('材质')&&section.density===3,section);await shot('settings-'+theme);
    await click('#settingsDestinations > summary');
    const menu=await app.ev('(()=>{const n=document.querySelector(".settings-jump-nav"),r=n.getBoundingClientRect();return{open:n.matches(":popover-open"),count:n.children.length,inside:r.x>=10&&r.right<=innerWidth-10&&r.bottom<=innerHeight-10,columns:getComputedStyle(n).gridTemplateColumns.split(" ").length}})()');check('Section destinations open in a bounded two-column surface '+theme,menu.open&&menu.count>=8&&menu.inside&&menu.columns===2,menu);await shot('section-menu-'+theme);await app.ev('document.querySelector("#settingsDestinations > summary").click()');await wait(180);
    await click('[data-particle-detail="light"]');check('Light detail is persisted '+theme,await app.ev('ParticleMotes.inspect().detail==="light"&&localStorage.getItem("ripple-optical-detail")==="light"'));await click('[data-particle-detail="full"]');await app.ev('closePanel()');
  }

  for(const material of ['default','frosted','liquid']){
    await app.ev('applyMaterial('+JSON.stringify(material)+');UiLayout.openDestination("visual:.material-layout-setting")');await wait(350);await click('#settingsDestinations > summary');const style=await app.ev('(()=>{const e=document.querySelector(".settings-jump-nav"),r=e.getBoundingClientRect(),s=getComputedStyle(e);return{font:getComputedStyle(document.querySelector(".sidebar")).fontFamily,menu:s.backgroundColor,fill:s.backgroundImage,inside:r.x>=10&&r.right<=innerWidth-10&&r.bottom<=innerHeight-10}})()');check('Shared navigation material stays readable '+material,style.font.includes('HarmonyOS')&&style.inside&&(style.menu!=='rgba(0, 0, 0, 0)'||style.fill!=='none'),style);await shot('material-'+material);await app.ev('closePanel()');
  }
  await app.call('Emulation.setDeviceMetricsOverride',{width:1180,height:620,deviceScaleFactor:1,mobile:false});await wait(400);const compact=await app.ev('(()=>{const d=document.getElementById("listeningToolsDock"),s=document.querySelector(".sidebar").getBoundingClientRect(),b=document.getElementById("sidebarSettings").getBoundingClientRect();return{folded:!d.open,settingsInside:b.y>=s.y&&b.bottom<=s.bottom}})()');check('Short windows fold secondary listening tools',compact.folded&&compact.settingsInside,compact);await shot('compact');await app.call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await wait(350);
  const layers=await app.ev('(async()=>{ParticleMotes.clear();ParticleMotes.burst(innerWidth/2,innerHeight/2,"theme",{count:80});await new Promise(r=>setTimeout(r,110));return ParticleMotes.inspect()})()');check('Three particle scales share a denser bounded field',layers.motes>=300&&layers.motes<=layers.capacity&&layers.kinds.dust>0&&layers.kinds.thread>0&&layers.kinds.glint>0,layers);await shot('layered-particles');await wait(1500);check('Dense feedback settles completely',await app.ev('ParticleMotes.inspect().motes===0'));
  const density=await app.ev('(()=>{ParticleMotes.setDetail("light");ParticleMotes.burst(500,400,"view");const light=ParticleMotes.inspect().motes;ParticleMotes.clear();ParticleMotes.setDetail("full");ParticleMotes.burst(500,400,"view");const full=ParticleMotes.inspect().motes;ParticleMotes.clear();return{light,full}})()');check('Detail controls actual density',density.full>=density.light*1.9,density);
  await app.ev('window.qaParticleCenter=()=>{const c=document.getElementById("moteLayer"),p=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let a=0,y=0;for(let i=3;i<p.length;i+=4){a+=p[i];y+=Math.floor((i-3)/4/c.width)*p[i]}return y/a*innerHeight/c.height}');
  const gather=await app.ev('(async()=>{ParticleMotes.clear();ParticleMotes.gather(document.querySelector(".app-shell"));await new Promise(r=>setTimeout(r,50));const early=qaParticleCenter();await new Promise(r=>setTimeout(r,140));return{early,later:qaParticleCenter(),count:ParticleMotes.inspect().motes}})()');check('Minimize particles converge towards the lower edge',gather.later>gather.early+40&&gather.count>200,gather);await app.ev('ParticleMotes.clear()');
  await app.ev('window.qaMin=ripple.windowAction("minimize");void 0');await wait(65);const minimizing=await app.ev('({pending:WindowMotion.inspect().pending,count:ParticleMotes.inspect().motes})');check('Native minimize waits for a visible particle phase',minimizing.pending&&minimizing.count>300,minimizing);if(minimizing.pending)await shot('minimize');await wait(650);await app.ev('ripple.windowAction("focus")');await wait(350);check('Restore leaves no faded shell or residual particles',await app.ev('!WindowMotion.inspect().pending&&ParticleMotes.inspect().motes===0'));
  let exited=false;child.once('exit',()=>{exited=true;});await mainDebug.ev('process.getBuiltinModule("module").createRequire(process.cwd()+"/package.json")("electron").app.quit()');await wait(60);const quitting=await app.ev('({pending:WindowMotion.inspect().pending,count:ParticleMotes.inspect().motes,leaving:!!document.querySelector(".app-shell.leaving")})');check('Explicit application quit also runs the dissolve phase',quitting.pending&&quitting.count>300&&quitting.leaving,quitting);await shot('quit');mainDebug.close();await wait(1600);check('Quit completes after its bounded animation',exited,exited);
  app.close();child.kill();fs.writeFileSync(path.join(__dirname,'harmony-864-verify.json'),JSON.stringify({packaged,results},null,2));const failed=results.filter(r=>!r.ok).length;console.log('SUMMARY '+JSON.stringify({total:results.length,failed}));process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;});

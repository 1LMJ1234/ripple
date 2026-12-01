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



  const dir=path.join(__dirname,'screenshot-8631');fs.mkdirSync(dir,{recursive:true});
  const shot=async(name)=>{const r=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(r.data,'base64'));};
  const click=async(selector)=>{const p=await app.ev('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');await app.call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});await app.call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...p});await wait(300);};
  const key=async(value)=>{await app.call('Input.dispatchKeyEvent',{type:'keyDown',key:value,code:value});await app.call('Input.dispatchKeyEvent',{type:'keyUp',key:value,code:value});await wait(300);};
  await app.ev('const base=state.tracks[0];state.tracks=Array.from({length:220},(_,i)=>({...base,id:"qa-fix-"+i,title:"Long title with album and artist "+i,artist:"Artist "+i,album:"Album "+i,userConfirmed:true}));state.current=21;state.libraryRevision++;renderTrackList();MusicSpace.refresh();');
  for(const [width,height,density=1]of [[2560,1368],[1707,912,1.5],[1440,900],[1024,768],[1180,620]]){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:density,mobile:false});
    for(const theme of ['dark','light']){
      const tag=width+'x'+height+(density>1?'-150dpi':'')+'-'+theme;
      await app.ev('Appearance.set('+JSON.stringify(theme)+');switchView("library");closePanel();document.getElementById("versionNotice").hidden=true;');await wait(350);
      await click('#libraryView .browse-switch > .room-submenu > summary');
      const menu=await app.ev('(()=>{const e=document.querySelector("#libraryView .browse-switch .room-submenu-body"),r=e.getBoundingClientRect();return{topLayer:e.matches(":popover-open"),x:r.x,y:r.y,right:r.right,bottom:r.bottom,overflow:document.documentElement.scrollWidth>innerWidth+1,buttons:[...e.querySelectorAll("button")].map(b=>{const t=b.getBoundingClientRect(),h=document.elementFromPoint(t.x+t.width/2,t.y+t.height/2);return t.x>=r.x&&t.right<=r.right+1&&t.y>=r.y&&t.bottom<=r.bottom+1&&(h===b||b.contains(h));})}})()');
      check('View menu fully visible and reachable '+tag,menu.topLayer&&menu.x>=10&&menu.right<=width-10&&menu.y>=10&&menu.bottom<=height-10&&!menu.overflow&&menu.buttons.every(Boolean),menu);await shot('menu-'+tag);
      await click('#librarySort');const sort=await app.ev('(()=>{const r=document.getElementById("librarySortMenu").getBoundingClientRect();return{open:document.getElementById("librarySortMenu").matches(":popover-open"),x:r.x,right:r.right,bottom:r.bottom}})()');check('Nested sort menu remains bounded '+tag,sort.open&&sort.x>=0&&sort.right<=width&&sort.bottom<=height,sort);await key('Escape');await key('Escape');
      const closed=await app.ev('!document.querySelector("#libraryView .browse-switch .room-submenu").open&&!document.querySelector("#libraryView .browse-switch .room-submenu-body").matches(":popover-open")');check('Escape closes both menu levels '+tag,closed);
      await app.ev('switchView("player");MusicSpace.setMode("vinyl");RecordPlayer3D.setMode("2d",{animate:false});state.volume=64;document.getElementById("volumeValue").textContent="64"');await wait(900);
      const deck=await app.ev('(()=>{const svg=document.getElementById("turntable"),m=svg.getScreenCTM(),edge=new DOMPoint(28,431).matrixTransform(m),c=document.querySelector(".deck-console").getBoundingClientRect(),v=document.getElementById("volumeValue"),r=v.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2),tools=document.querySelector(".deck-presentation-tools").getBoundingClientRect(),surface=document.getElementById("turntableSurface").getBoundingClientRect();const probe=document.createElement("span");probe.style.color="var(--deck-mid)";document.body.append(probe);const background=getComputedStyle(probe).color;probe.remove();const rgb=s=>s.match(/[\\d.]+/g).slice(0,3).map(Number),l=a=>a.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0),a=l(rgb(getComputedStyle(v).color)),b=l(rgb(background));const controls=[...document.querySelectorAll("#deckPrimary button,#deckSound input,#deckSound button,#deckSound output,#deckOptions > summary")].filter(b=>b.getClientRects().length);return{join:Math.abs(c.y-edge.y),left:Math.abs(c.x-edge.x),console:{x:c.x,y:c.y,right:c.right,bottom:c.bottom},volume:{color:getComputedStyle(v).color,visible:r.width>0&&r.height>0,hit:h===v||v.contains(h),inside:r.x>=c.x&&r.right<=c.right},contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),toolsAbove:tools.bottom<=surface.y+1,controls:controls.every(b=>{const t=b.getBoundingClientRect(),h=document.elementFromPoint(t.x+t.width/2,t.y+t.height/2);return t.x>=c.x&&t.right<=c.right+1&&t.y>=c.y&&t.bottom<=c.bottom+1&&(h===b||b.contains(h));})}})()');
      check('Console meets the chassis and controls stay reachable '+tag,deck.join<2&&deck.left<2&&deck.console.bottom<=height&&deck.controls,deck);check('Volume value readable and mode tools clear the model '+tag,deck.volume.visible&&deck.volume.hit&&deck.volume.inside&&deck.contrast>=4.5&&deck.toolsAbove,deck);await shot('deck-'+tag);
    }
  }

  for(const [width,height]of [[1180,620],[1024,768]]){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await app.ev('switchView("player");MusicSpace.setMode("vinyl");RecordPlayer3D.setMode("3d",{animate:false})');await wait(1100);
    const row=await app.ev('(()=>{const p=document.querySelector(".deck-presentation-tools").getBoundingClientRect(),buttons=[...document.querySelectorAll(".deck-presentation-tools button")].filter(b=>b.getClientRects().length);return{count:buttons.length,inside:buttons.every(b=>{const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.x>=p.x&&r.right<=p.right+1&&r.bottom<=p.bottom+1&&(hit===b||b.contains(hit));})}})()');check('3D camera controls stay separate and reachable '+width+'x'+height,row.count===5&&row.inside,row);await shot('deck-3d-'+width+'x'+height);
  }
  await app.ev('switchView("library")');await wait(400);await click('#libraryView .browse-switch > .room-submenu > summary');await app.ev('switchView("mine")');await wait(350);check('Leaving the page dismisses its top-layer menu',await app.ev('!document.querySelector("#libraryView .browse-switch .room-submenu-body").matches(":popover-open")'));
  fs.writeFileSync(path.join(__dirname,'screenshot-8631-verify.json'),JSON.stringify({packaged,executable:exe,results},null,2));const failed=results.filter(r=>!r.ok).length;console.log('SUMMARY '+JSON.stringify({total:results.length,failed}));try{await app.ev('ripple.windowAction("close")');}catch{}app.close();await wait(1100);child.kill();process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;});

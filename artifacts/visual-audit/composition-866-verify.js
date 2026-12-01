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




  const dir=path.join(__dirname,'composition-866');fs.mkdirSync(dir,{recursive:true});
  const shot=async name=>{const r=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(r.data,'base64'));};
  const click=async selector=>{const p=await app.ev('(()=>{const n=document.querySelector('+JSON.stringify(selector)+');const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y);if(!(h===n||n.contains(h)))throw Error("Obscured "+'+JSON.stringify(selector)+');return{x,y}})()');await app.call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});await app.call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...p});await wait(250);};
  await app.ev('ripple.windowAction("focus");Object.defineProperty(navigator,"onLine",{configurable:true,get:()=>false});const b=state.tracks[0];state.tracks=Array.from({length:220},(_,i)=>({...b,id:"qa-composition-"+i,title:"晚风留声 · "+i,artist:"林晚棠",album:"纸上夜曲",userConfirmed:true}));state.current=21;state.libraryRevision++;renderTrackList();MusicSpace.refresh();');
  for(const [width,height]of [[1440,900],[1024,768],[1180,620],[2560,1368]]){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    for(const theme of ['light','dark']){
      const tag=width+'x'+height+'-'+theme;
      await app.ev('Appearance.set('+JSON.stringify(theme)+');switchView("library");closePanel();document.getElementById("versionNotice").hidden=true;');await wait(500);
      const library=await app.ev('(()=>{const list=document.getElementById("trackList").getBoundingClientRect(),header=document.querySelector("#libraryView .library-header").getBoundingClientRect();const ids=["librarySearch","libraryPlayAll","libraryCheckup","libraryAdd","libraryDiscoveryToggle"];return{listHeight:list.height,start:list.top,header:header.height,footerClear:list.bottom<=document.getElementById("miniPlayer").getBoundingClientRect().top-8,overflow:document.documentElement.scrollWidth>innerWidth+1,controls:ids.map(id=>{const n=document.getElementById(id),r=n.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{id,hit:h===n||n.contains(h),inside:r.x>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight}})}})()');
      check('Library keeps commands reachable and a useful song viewport '+tag,!library.overflow&&library.listHeight>=150&&library.footerClear&&library.controls.every(c=>c.hit&&c.inside),library);await shot('library-'+tag);
      await click('#libraryDiscoveryToggle');const discovery=await app.ev('(()=>{const d=document.getElementById("libraryDiscovery"),r=d.getBoundingClientRect();return{open:d.matches(":popover-open"),width:r.width,height:r.height,inside:r.x>=12&&r.right<=innerWidth-12&&r.bottom<=innerHeight-12,count:d.querySelectorAll(".quick-card").length}})()');
      check('Discovery opens above the page without clipping '+tag,discovery.open&&discovery.inside&&discovery.count>=7,discovery);await shot('discovery-'+tag);await click('.discovery-close');
      await app.ev('switchView("mine")');await wait(350);const mine=await app.ev('(()=>{const cards=[...document.querySelectorAll("#mineHome > .mine-platform:not(#localPlaylists)")],r=document.getElementById("miniPlayer").getBoundingClientRect(),buttons=[...document.querySelectorAll("#miniPlayer button")];return{cards:cards.map(n=>({height:n.getBoundingClientRect().height,width:n.getBoundingClientRect().width})),mini:{height:r.height,right:r.right,bottom:r.bottom},playback:buttons.every(n=>{const b=n.getBoundingClientRect(),h=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return h===n||n.contains(h)})}})()');
      check('Playlist connections use compact peer cards and reachable playback '+tag,mine.cards.every(c=>c.height<=300)&&mine.mini.right<=width&&mine.mini.bottom<=height&&mine.playback,mine);await shot('mine-'+tag);
      await app.ev('switchView("online")');await wait(350);await click('#onlineView .room-submenu:has(#platformConnectGrid) > summary');const online=await app.ev('(()=>{const p=document.querySelector("#onlineView .platform-connect-grid").getBoundingClientRect(),search=document.getElementById("onlineSearch").getBoundingClientRect(),cards=[...document.querySelectorAll(".platform-connect-card")];return{width:p.width,right:p.right,search:search.right<=innerWidth,cards:cards.length,overflow:document.documentElement.scrollWidth>innerWidth+1,visible:cards.every(n=>{const r=n.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.width>60&&r.right<=innerWidth&&(h===n||n.contains(h))})}})()');check('Online search and platform choices share the workspace grid '+tag,online.search&&online.cards===3&&online.width>0&&!online.overflow&&online.right<=width&&online.visible,online);await shot('online-'+tag);await click('#onlineView .room-submenu:has(#platformConnectGrid) > summary');
      await app.ev('UiLayout.openDestination("listening:.lyric-layout-setting")');await wait(450);const panel=await app.ev('(()=>{const n=document.querySelector(".lyric-layout-setting"),r=n.getBoundingClientRect();return{open:n.open,controls:n.querySelectorAll("button,input,select").length,inside:r.x>=0&&r.right<=innerWidth,body:getComputedStyle(n).display}})()');check('Lyric typography has visible real settings '+tag,panel.open&&panel.controls>5&&panel.inside&&panel.body!=="none",panel);await shot('settings-'+tag);await app.ev('closePanel()');
    }
  }
  await app.call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await app.ev('switchView("mine");const grid=document.getElementById("mineNeteaseGrid");grid.innerHTML=Array.from({length:3},(_,i)=>"<button class=playlist-card>歌单 "+i+"</button>").join("");document.getElementById("mineNeteaseLogin").hidden=true');await wait(400);
  const collection=await app.ev('(()=>{const c=document.getElementById("mineNeteaseGrid").closest(".mine-platform"),r=c.getBoundingClientRect();return{kind:c.dataset.content,width:r.width,parent:c.parentElement.getBoundingClientRect().width}})()');check('A connected collection expands into the full reading plane',collection.kind==='collection'&&collection.width>collection.parent*.85,collection);await shot('connected-collection');
  await app.ev('switchView("mine")');await wait(400);await click('.playlist-create-menu > summary');await app.ev('document.getElementById("localPlaylistName").value="设计验收歌单"');await click('#localPlaylistCreate');
  check('Recomposed playlist controls still create a persisted playlist',await app.ev('document.getElementById("localPlaylistGrid").textContent.includes("设计验收歌单")&&localStorage.getItem("ripple-local-playlists").includes("设计验收歌单")'));
  await app.ev('switchView("library")');await wait(400);await click('#libraryDiscoveryToggle');await app.ev('switchView("player")');await wait(400);check('Navigation dismisses the discovery surface',await app.ev('!document.getElementById("libraryDiscovery").matches(":popover-open")'));
  for(const delay of [0,20,60,120]){
    const cancelled=await app.ev('(async()=>{switchView("player");MusicSpace.setMode("immersive");await new Promise(r=>setTimeout(r,300));const original=document.startViewTransition.bind(document);document.startViewTransition=update=>original(async()=>{await new Promise(r=>setTimeout(r,150));return update()});try{const first=ListeningDesign.go("lyrics");const queued=ListeningDesign.go("vinyl");await new Promise(r=>setTimeout(r,'+delay+'));switchView("library");await Promise.all([first,queued]);return{view:state.activeView,journey:ListeningDesign.inspect().journey,heroes:document.querySelectorAll("[data-journey-hero],#vinylJourneyHero").length}}finally{document.startViewTransition=original}})()');check('Leaving the page invalidates a delayed transition commit at '+delay+'ms',cancelled.view==='library'&&!cancelled.journey&&cancelled.heroes===0,cancelled);
  }
  fs.writeFileSync(path.join(__dirname,'composition-866-verify.json'),JSON.stringify({packaged,executable:exe,results},null,2));console.log('SUMMARY '+JSON.stringify({total:results.length,failed:results.filter(r=>!r.ok).length}));try{await app.ev('ripple.windowAction("close")')}catch{}app.close();await wait(1200);child.kill();process.exitCode=results.every(r=>r.ok)?0:1;
})().catch(e=>{console.error(e);process.exitCode=1;});

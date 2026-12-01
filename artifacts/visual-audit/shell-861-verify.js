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

  const snaps=path.join(__dirname,'companion-860');fs.mkdirSync(snaps,{recursive:true});
  const photo=async(client,name)=>{const r=await client.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(snaps,name+'.png'),Buffer.from(r.data,'base64'));};
  const geometry=async(client,selectors)=>client.ev('('+function(selectors){return selectors.flatMap(selector=>[...document.querySelectorAll(selector)]).filter(e=>e.getClientRects().length&&getComputedStyle(e).display!=='none').map(e=>{const r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{tag:e.id||e.className,inside:r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1,hit:h===e||e.contains(h),rect:{x:r.x,y:r.y,w:r.width,h:r.height}};});}.toString()+')('+JSON.stringify(selectors)+')');
  /* 迷你播放器 */
  await app.ev(`window.IntegrationUI?.toggleMini()`);
  const miniTarget = await target(port, '/src/mini-player.html');
  check('迷你播放器窗口已打开', Boolean(miniTarget), { url: miniTarget?.url });
  if (miniTarget) {
    const mini = await connect(miniTarget.webSocketDebuggerUrl);
    await wait(400);
    const forms = await mini.ev(`(async()=>{
      const out=[];const root=document.documentElement;
      for(let i=0;i<5;i++){document.getElementById('form').click();await new Promise(r=>setTimeout(r,220));
        const art=document.querySelector('.art').getBoundingClientRect();out.push({form:root.dataset.form,art:Math.round(art.width),motes:ParticleMotes.inspect().motes});}
      const saved=localStorage.getItem('ripple-mini-form');
      return {out,saved};
    })()`);
    check('迷你播放器可切换五种形式且封面尺寸随之变化', forms.out.length === 5 && new Set(forms.out.map((o) => o.art)).size >= 2, forms.out);
    check('迷你播放器记住上次形式', ['bar', 'pill', 'cover', 'record', 'focus'].includes(forms.saved), { saved: forms.saved });
    const types=await mini.ev('({caption:getComputedStyle(document.documentElement).getPropertyValue("--comp-caption").trim(),body:getComputedStyle(document.body).fontFamily,title:getComputedStyle(document.querySelector(".title")).fontSize})');
    check('Shared mini type scale',types.caption==='11px'&&types.title==='16px',types);
    for(let i=0;i<5;i++){await mini.ev('document.getElementById("form").click()');await wait(280);const g=await geometry(mini,['#form','#close','#title','#artist','#toggle','#seek']);check('Mini layout '+i,g.every(e=>e.inside&&e.hit),g);await photo(mini,'mini-'+i);}
    const closing = await mini.ev(`(async()=>{document.getElementById('close').click();await new Promise(r=>setTimeout(r,60));
      return {leaving:document.getElementById('card').classList.contains('leaving'),motes:ParticleMotes.inspect().motes};})()`);
    check('迷你播放器关闭时散成光点并淡出', closing.leaving === true && closing.motes > 0, closing);
    mini.close();
  }
  await wait(1100);
  await app.ev(`window.IntegrationUI?.toggleMini()`).catch(() => {});
  await wait(400);

  /* 桌面歌词 */
  await app.ev(`document.getElementById('desktopLyricsToggle')?.click()`);
  const lyricTarget = await target(port, '/src/desktop-lyrics.html');
  check('桌面歌词窗口已打开', Boolean(lyricTarget), { url: lyricTarget?.url });
  if (lyricTarget) {
    const lyric = await connect(lyricTarget.webSocketDebuggerUrl);
    await wait(500);
    const forms = await lyric.ev(`(async()=>{
      const out=[];const root=document.documentElement;const button=document.querySelector('[data-action="form"]');
      for(let i=0;i<5;i++){button.click();await new Promise(r=>setTimeout(r,220));
        const surface=document.querySelector('.drag-surface').getBoundingClientRect();
        out.push({form:root.dataset.form,cols:getComputedStyle(document.querySelector('.drag-surface')).gridTemplateColumns.split(' ').length,motes:ParticleMotes.inspect().motes,w:Math.round(surface.width)});}
      return {out,saved:localStorage.getItem('ripple-desktop-lyric-form'),stillOpen:!document.body.dataset.closed};
    })()`);
    check('桌面歌词可切换五种形式', forms.out.length === 5 && new Set(forms.out.map((o) => o.form)).size >= 2, forms.out);
    check('桌面歌词记住上次形式', ['stack', 'line', 'card', 'ribbon', 'cinema'].includes(forms.saved), { saved: forms.saved });
    await app.ev('ripple.desktopLyricsLock(false)');await wait(150);
    for(const height of [178,118]){await lyric.call('Emulation.setDeviceMetricsOverride',{width:520,height,deviceScaleFactor:1,mobile:false});
      for(let i=0;i<5;i++){await lyric.ev('document.querySelector("[data-action=form]").click()');await wait(280);await lyric.ev('document.getElementById("mainLine").textContent="把晚风留在这一首歌里 · 一句很长很长的歌词";document.getElementById("transLine").textContent="Let the melody stay a little longer"');const g=await geometry(lyric,['.toolbar button','#mainLine','#transLine']);check('Lyric layout '+height+' '+i,g.every(e=>e.inside&&e.hit),g);await photo(lyric,'lyric-'+height+'-'+i);}}
    await lyric.call('Emulation.clearDeviceMetricsOverride');
    const closing = await lyric.ev(`(async()=>{document.querySelector('[data-action="close"]').click();await new Promise(r=>setTimeout(r,60));
      return {leaving:document.getElementById('lyricShell').classList.contains('leaving'),motes:ParticleMotes.inspect().motes};})()`);
    check('桌面歌词关闭时散成光点并淡出', closing.leaving === true && closing.motes > 0, closing);
    await wait(800);await app.ev('ripple.desktopLyricsToggle(true)');await wait(250);
    check('Reopening lyrics resets dissolve',await lyric.ev('!document.getElementById("lyricShell").classList.contains("leaving")&&!WindowMotion.inspect().pending&&getComputedStyle(document.getElementById("lyricShell")).opacity==="1"'));
    await app.ev('ripple.desktopLyricsToggle(false)');lyric.close();
  }
  await app.ev('MusicSpace.setView("single");MusicSpace.setMode("vinyl");RecordPlayer3D.setMode("3d",{animate:false});');await wait(1600);await app.ev('RecordPlayer3D.resetView("front")');await wait(1000);
  const camera=await app.ev('RecordPlayer3D.inspect().camera');
  await app.ev('RecordPlayer3D.setMode("2d")');await wait(160);
  // Sample the reversal in one renderer task: separate CDP calls allow a real
  // animation frame between the two readings, which is ordinary camera travel.
  const reversal=await app.ev('(()=>{const before=RecordPlayer3D.inspect();RecordPlayer3D.setMode("3d");return{before,after:RecordPlayer3D.inspect()}})()');const beforeReverse=reversal.before,afterReverse=reversal.after;
  check('Interrupted deck camera continues from displayed pose',Math.hypot(...beforeReverse.camera.map((x,i)=>x-afterReverse.camera[i]))<.025,{before:beforeReverse.camera,after:afterReverse.camera});
  await wait(1050);const landed=await app.ev('RecordPlayer3D.inspect()');check('Deck returns to remembered user viewpoint',Math.hypot(...camera.map((x,i)=>x-landed.camera[i]))<.035&&!landed.morphing,{camera,landed:landed.camera});
  check('Space settings and desktop tools mount',await app.ev('InterfaceShell.inspect().inlineMenus===2&&UiLayout.catalog().some(x=>x.id==="listening:#spaceSettings")'));
  await app.ev('UiLayout.openDestination("listening:#spaceSettings")');await wait(450);check('Context settings reachable without nested floating menu',await app.ev('!!document.getElementById("spaceSettings").getClientRects().length'));await photo(app,'space-settings');await app.ev('closePanel();switchView("library")');await wait(400);await photo(app,'library-restructured');await app.ev('document.getElementById("desktopTools").open=true');await wait(180);const toolsGeometry=await geometry(app,['#desktop-tool-lyrics','#desktop-tool-mini','#desktop-tool-remote']);check('Expanded desktop tools do not overlap other controls',toolsGeometry.every(e=>e.inside&&e.hit),toolsGeometry);await app.ev('document.getElementById("desktopTools").open=false');
  const remote=await app.ev('ripple.remoteControlEnable()');
  const shared=await fetch('http://127.0.0.1:'+remote.port+'/companion-ui.css');check('Remote serves actual shared CSS',shared.status===200&&(await shared.text()).includes('--comp-title:16px'));
  const asset=await fetch('http://127.0.0.1:'+remote.port+'/window-motion.js');check('Remote motion asset has correct MIME',asset.status===200&&asset.headers.get('content-type').includes('javascript'));
  const url='http://127.0.0.1:'+remote.port+'/'+new URL(remote.url).hash;
  const srv=net.createServer();await new Promise(r=>srv.listen(0,'127.0.0.1',r));const remotePort=srv.address().port;await new Promise(r=>srv.close(r));
  const remoteChild=spawn(path.join(root,'node_modules/electron/dist/electron.exe'),[path.join(__dirname,'remote-preview.cjs'),'--remote-debugging-port='+remotePort,'--user-data-dir='+profile+'-remote'],{windowsHide:true,env:{...env,RIPPLE_REMOTE_PREVIEW:url}});
  const rp=await target(remotePort,new URL(url).hash);check('Remote native render target created',!!rp);
  if(rp){const client=await connect(rp.webSocketDebuggerUrl);await wait(800);
    for(const [width,height]of [[390,844],[320,568],[844,390]]){await client.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await wait(200);const g=await geometry(client,['#title','#artist','#seek','#toggle','#prev','#next','#volume']);check('Remote viewport '+width+'x'+height,g.every(e=>e.inside&&e.hit),g);await photo(client,'remote-'+width+'x'+height);}
    check('Remote shared type hierarchy',await client.ev('getComputedStyle(document.getElementById("title")).fontSize==="24px"&&getComputedStyle(document.querySelector(".artist")).fontSize==="13px"'));
    client.close();}
  remoteChild.kill();
  await app.ev('ripple.remoteControlDisable()');
  await app.ev('ripple.windowAction("focus")');await wait(250);
  await app.ev('window.qaMin=ripple.windowAction("minimize");void 0');await wait(60);check('Minimize animates before native action',await app.ev('WindowMotion.inspect().pending'),await app.ev('({hidden:document.hidden,comfort:state.comfortMotion,pending:WindowMotion.inspect()})'));await wait(1000);await app.ev('ripple.windowAction("focus")');await wait(300);check('Restore resets content transforms',await app.ev('!WindowMotion.inspect().pending'));
  fs.writeFileSync(path.join(__dirname, 'shell-861-verify.json'), JSON.stringify({ results }, null, 2));
  const failed = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + JSON.stringify({ total: results.length, failed }));
  try { await app.ev(`ripple.windowAction('close')`); } catch {}
  try { app.close(); } catch {}
  await wait(1100); try { child.kill(); } catch {}
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('NODES FAIL:', e.message); process.exit(1); });

'use strict';
/* 越界复查：只看"没有被滚动容器裁掉"的越界元素，避免把列表行/画布这种正常滚动误报成问题。 */
const fs = require('node:fs'), path = require('node:path'), net = require('node:net'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..', '..');
const exe = process.env.RIPPLE_VERIFY_EXE || path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
const packaged = Boolean(process.env.RIPPLE_VERIFY_EXE);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const profile = path.join(__dirname, 'profiles', 'clip-' + crypto.randomUUID());
  const server = net.createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const port = server.address().port; await new Promise((r) => server.close(r));
  const WIDTH = process.env.RIPPLE_SWEEP_W || '2560', HEIGHT = process.env.RIPPLE_SWEEP_H || '1440';
  const env = { ...process.env, RIPPLE_CAPTURE_WIDTH: WIDTH, RIPPLE_CAPTURE_HEIGHT: HEIGHT }; delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe, [...(packaged ? [] : [root]), '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion'], { env, windowsHide: true });
  let page; for (let i = 0; i < 240; i++) { try { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(600) })).json(); page = pages.find((p) => p.url.endsWith('/src/index.html')); if (page) break; } catch {} await wait(100); }
  if (!page) throw new Error('inspector unavailable');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data), p = pending.get(m.id); if (p) { pending.delete(m.id); p(m.result); } };
  const call = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expr) => { const r = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await call('Runtime.enable');
  await ev('(async()=>{const s=performance.now();while((!document.body||document.body.classList.contains("app-booting"))&&performance.now()-s<25000)await new Promise(r=>setTimeout(r,100));})()');
  const fixtures = ['tone.wav'].map((f) => path.join(root, 'tools/fixtures/audio', f));
  await ev(`(async()=>{state.tracks=await ripple.importAudioPaths(${JSON.stringify(fixtures)});
    for(let i=0;i<30;i++)state.tracks.push({...state.tracks[0],id:'t'+i,title:'测试歌曲 '+i,artist:'歌手 '+i,album:'专辑 '+(i%7)});
    selectTrack(0,false,{deferEnrichment:true});state.volume=0;applyMasterGain();MusicSpace.refresh();state.autoHide=false;Appearance.set('dark');})()`);
  const audit = () => ev(`(function(){
    const W=innerWidth,H=innerHeight,out=[];
    const clipped = (node) => {
      for (let p=node.parentElement;p;p=p.parentElement){
        const s=getComputedStyle(p);
        if(/(hidden|auto|scroll|clip)/.test(s.overflowX)||/(hidden|auto|scroll|clip)/.test(s.overflowY))return true;
        if(+s.opacity===0||s.visibility==='hidden'||s.display==='none')return true;
      }
      const s=getComputedStyle(node);if(+s.opacity===0||s.visibility==='hidden')return true;
      return false;
    };
    for(const n of document.querySelectorAll('body *')){
      const s=getComputedStyle(n);if(s.visibility==='hidden'||s.display==='none'||+s.opacity===0)continue;
      const r=n.getBoundingClientRect();if(!r.width||!r.height)continue;
      if(r.right<=W+2&&r.left>=-2&&r.bottom<=H+2)continue;
      if(clipped(n))continue;
      out.push({k:(n.id||n.className||n.tagName).toString().slice(0,40),l:Math.round(r.left),r:Math.round(r.right),b:Math.round(r.bottom)});
    }
    return out.slice(0,10);})()`);
  const report = {};
  for (const view of ['player', 'library', 'online', 'mine']) {
    await ev(`switchView(${JSON.stringify(view)},{transition:false})`); await wait(700);
    report[view] = await audit();
  }
  await ev(`switchView('player',{transition:false});openPanel()`); await wait(500); report.panel = await audit();
  await ev(`closePanel();document.getElementById('queueButton').click()`); await wait(500); report.queue = await audit();
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await wait(400);
  await ev(`document.querySelector('button[data-playback-view="collage"]').click()`); await wait(900); report.collage = await audit();
  await ev(`document.querySelector('button[data-playback-view="single"]').click();MusicSpace.setMode('vinyl')`); await wait(1800); report.vinyl = await audit();
  console.log('CLIPPED_OVERFLOW ' + JSON.stringify({ size: WIDTH + 'x' + HEIGHT, report }));
  try { await ev(`ripple.windowAction('close')`); } catch {}
  try { ws.close(); } catch {}
  await wait(600); try { child.kill(); } catch {}
})().catch((e) => { console.error('CLIP FAIL:', e.message); process.exit(1); });

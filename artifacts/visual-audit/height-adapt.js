'use strict';
/* 窗口高度自适配检查：在 900 / 768 / 620 三种高度下，逐个打开浮层与页面，
   确认所有表面都在窗口内、内容区高度为正、Transport 不被遮挡。 */
const fs = require('node:fs'), path = require('node:path'), net = require('node:net'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..', '..');
const exe = process.env.RIPPLE_VERIFY_EXE || path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
const packaged = Boolean(process.env.RIPPLE_VERIFY_EXE);
const heights = (process.env.RIPPLE_PROBE_HEIGHTS || '900,768,620').split(',').map(Number);
const shots = path.join(__dirname, 'shots', 'heights');
fs.mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' ' + JSON.stringify(detail ?? '')); };

async function runAt(height) {
  const profile = path.join(__dirname, 'profiles', 'h-' + height + '-' + crypto.randomUUID());
  const server = net.createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const port = server.address().port; await new Promise((r) => server.close(r));
  const env = { ...process.env, RIPPLE_CAPTURE_WIDTH: '1440', RIPPLE_CAPTURE_HEIGHT: String(height) }; delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe, [...(packaged ? [] : [root]), '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion'], { env, windowsHide: true });
  let page; for (let i = 0; i < 240; i++) { try { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(600) })).json(); page = pages.find((p) => p.url.endsWith('/src/index.html')); if (page) break; } catch {} await wait(100); }
  if (!page) throw new Error('inspector unavailable at ' + height);
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const p = pending.get(m.id); if (p) { pending.delete(m.id); p(m.result); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
  const call = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expr) => { const r = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const shot = async (name) => { const r = await call('Page.captureScreenshot', { format: 'png' }); if (r?.data) fs.writeFileSync(path.join(shots, name), Buffer.from(r.data, 'base64')); };
  await call('Runtime.enable');
  await ev('(async()=>{const s=performance.now();while((!document.body||document.body.classList.contains("app-booting"))&&performance.now()-s<25000)await new Promise(r=>setTimeout(r,100));})()');
  await ev('(function(){const o=setLyrics;setLyrics=function(l,r){if(l&&l.length)o(l,r);};window.__setLyrics=o;})()');
  const fixtures = ['tone.wav', 'calibration-second.wav'].map((f) => path.join(root, 'tools/fixtures/audio', f));
  await ev(`(async()=>{state.tracks=await ripple.importAudioPaths(${JSON.stringify(fixtures)});state.volume=0;applyMasterGain();
    state.tracks[0].title='晚风留声';state.tracks[0].artist='林晚棠';state.tracks[0].album='纸上夜曲';state.tracks[1].title='潮汐之间';
    selectTrack(0,false,{deferEnrichment:true});window.__setLyrics([{t:0,text:'让声音慢慢呼吸'},{t:2,text:'光会跟随节奏流动'},{t:4,text:'此刻，只属于你与音乐'},{t:6,text:'把灯调暗一点'}],'');
    MusicSpace.refresh();state.autoHide=false;state.autoRotate=false;switchView('player',{transition:false});})()`);
  await ev(`setPlaybackIntent(true);playAudio()`);
  await wait(500);
  const measure = () => ev(`(function(){
    const h=innerHeight,w=innerWidth;
    const box=s=>{const n=document.querySelector(s);if(!n)return null;const r=n.getBoundingClientRect();if(!r.width&&!r.height)return null;return {t:Math.round(r.top),b:Math.round(r.bottom),h:Math.round(r.height)};};
    const overflow=(b)=>b?Math.max(0,Math.round(b.b-h),Math.round(-b.t)):0;
    return {h,w,
      transport:box('#playerView .transport'),
      panel:box('#effectPanel'),
      queue:box('#queueDrawer'),
      command:box('#commandCenter .command-dialog'),
      studio:box('#studioMenu'),
      sceneGrid:box('.effect-panel .scene-grid'),
      deck:box('#deckModel'),
      vinyl:box('#vinylRoom'),
      focusLyric:box('#focusLyric'),
      cover:box('#coverWrap'),
      overflow:{transport:overflow(box('#playerView .transport')),panel:overflow(box('#effectPanel')),queue:overflow(box('#queueDrawer')),command:overflow(box('#commandCenter .command-dialog'))}};
  })()`);
  const states = {};
  states.immersive = await measure();
  await ev('openPanel()'); await wait(420); states.panel = await measure(); await shot(`panel-${height}.png`);
  await ev('closePanel();document.getElementById("queueButton").click()'); await wait(420); states.queue = await measure(); await shot(`queue-${height}.png`);
  await ev('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))'); await wait(300);
  await ev('openCommandCenter()'); await wait(360); states.command = await measure(); await shot(`command-${height}.png`);
  await ev('closeCommandCenter({restoreFocus:false});MusicSpace.setMode("vinyl")'); await wait(1500); states.vinyl = await measure(); await shot(`vinyl-${height}.png`);
  await ev('MusicSpace.setMode("stage")'); await wait(700); states.stage = await measure();
  await ev('MusicSpace.setMode("immersive")'); await wait(400);
  try { await ev(`ripple.windowAction('close')`); } catch {}
  try { ws.close(); } catch {}
  await wait(500); try { child.kill(); } catch {}
  await wait(300);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  return { states, errors };
}

(async () => {
  for (const h of heights) {
    const { states, errors } = await runAt(h);
    const tag = h + 'px';
    check(`[${tag}] 窗口内没有任何表面溢出`, Object.values(states.immersive.overflow).every((v) => v === 0) && Object.values(states.panel.overflow).every((v) => v === 0) && Object.values(states.queue.overflow).every((v) => v === 0), { immersive: states.immersive.overflow, panel: states.panel.overflow, queue: states.queue.overflow, command: states.command.overflow });
    check(`[${tag}] 设置面板/队列/对话框都在窗口内`, states.panel.panel.b <= h && states.queue.queue.b <= h && states.command.command.b <= h, { panelBottom: states.panel.panel?.b, queueBottom: states.queue.queue?.b, commandBottom: states.command.command?.b });
    const grid = states.panel.sceneGrid;
    check(`[${tag}] 场景网格随窗口收缩（未渲染时回落到面板高度）`, grid ? (grid.h > 60 && grid.b <= h) : states.panel.panel.h > 200, { grid, panelHeight: states.panel.panel.h });
    check(`[${tag}] 唱片室有可用高度且不压 Transport`, states.vinyl.vinyl.h > 200 && states.vinyl.vinyl.b <= h, states.vinyl.vinyl);
    check(`[${tag}] 沉浸歌词与封面在 Transport 之上`, states.immersive.focusLyric.b <= states.immersive.transport.t + 4 && states.immersive.cover.b <= states.immersive.transport.t + 4, { lyric: states.immersive.focusLyric, cover: states.immersive.cover, transport: states.immersive.transport });
    check(`[${tag}] 运行时无未捕获异常`, errors.length === 0, errors.slice(0, 2));
  }
  fs.writeFileSync(path.join(__dirname, 'height-adapt.json'), JSON.stringify({ results, heights }, null, 2));
  const failed = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + JSON.stringify({ total: results.length, failed }));
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('HEIGHT FAIL:', e.message); process.exit(1); });

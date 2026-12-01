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
    const closing = await lyric.ev(`(async()=>{document.querySelector('[data-action="close"]').click();await new Promise(r=>setTimeout(r,60));
      return {leaving:document.getElementById('lyricShell').classList.contains('leaving'),motes:ParticleMotes.inspect().motes};})()`);
    check('桌面歌词关闭时散成光点并淡出', closing.leaving === true && closing.motes > 0, closing);
    lyric.close();
  }
  fs.writeFileSync(path.join(__dirname, 'nodes-verify.json'), JSON.stringify({ results }, null, 2));
  const failed = results.filter((r) => !r.ok).length;
  console.log('SUMMARY ' + JSON.stringify({ total: results.length, failed }));
  try { await app.ev(`ripple.windowAction('close')`); } catch {}
  try { app.close(); } catch {}
  await wait(1100); try { child.kill(); } catch {}
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('NODES FAIL:', e.message); process.exit(1); });

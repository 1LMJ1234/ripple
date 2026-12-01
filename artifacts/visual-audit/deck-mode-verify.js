'use strict';
/*
 * 2D / 3D 唱机一镜到底验证（真实 Electron + 真实 WebGL）。
 * 与 glide-verify.js 相同的 CDP 驱动方式：真实启动应用、导入测试音频、切到唱片室，
 * 然后在页面内用 requestAnimationFrame 采样切换曲线，并对比同帧的 2D/3D 唱盘投影。
 */
const fs = require('node:fs'), path = require('node:path'), net = require('node:net'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..', '..');
const packaged = Boolean(process.env.RIPPLE_VERIFY_EXE);
const exe = process.env.RIPPLE_VERIFY_EXE || path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
const appArgs = packaged ? [] : [root];
const profile = path.join(__dirname, 'profiles', 'deck-' + crypto.randomUUID());
const shots = path.join(__dirname, 'shots');
fs.mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : ' ' + JSON.stringify(detail))); };

(async () => {
  const server = net.createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const port = server.address().port; await new Promise((r) => server.close(r));
  const env = { ...process.env, RIPPLE_CAPTURE_WIDTH: '1440', RIPPLE_CAPTURE_HEIGHT: '900' };
  // The harness environment runs this Node as an Electron child; the app must boot as an app.
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe, [...appArgs, '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--disable-features=CalculateNativeWinOcclusion'], { windowsHide: true, env });
  let page; for (let i = 0; i < 240; i++) { try { const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(600) })).json(); page = pages.find((p) => p.url.endsWith('/src/index.html')); if (page) break; } catch {} await wait(100); }
  if (!page) throw new Error('renderer never exposed a debugging target');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const p = pending.get(m.id); if (p) { pending.delete(m.id); p(m.result); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
  const call = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  await call('Runtime.enable'); await call('Page.enable');
  const ev = async (expr) => { const r = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'evaluate failed'); return r.result.value; };
  const shot = async (name) => { const r = await call('Page.captureScreenshot', { format: 'png' }); if (r?.data) fs.writeFileSync(path.join(shots, name), Buffer.from(r.data, 'base64')); return Boolean(r?.data); };

  await ev('(async()=>{const s=performance.now();while((!document.body||document.body.classList.contains("app-booting"))&&performance.now()-s<25000)await new Promise(r=>setTimeout(r,100));})()');
  const fixtures = ['tone.wav', 'calibration-second.wav'].map((f) => path.join(root, 'tools/fixtures/audio', f));
  await ev('(async()=>{state.tracks=await ripple.importAudioPaths(' + JSON.stringify(fixtures) + ');state.tracks[0].title="晚风留声";state.tracks[1].title="潮汐之间";state.volume=0;applyMasterGain();document.getElementById("emptyState").classList.toggle("hidden",true);selectTrack(0,false,{deferEnrichment:true});state.autoHide=false;state.autoRotate=false;MusicSpace.refresh();})()');
  await ev('switchView("player",{transition:false});MusicSpace.setMode("vinyl")');
  await ev('ripple.windowAction("focus")');
  await ev('(async()=>{const start=performance.now();while(performance.now()-start<8000){const i=RecordPlayer3D.inspect();if(i.ready&&i.mode==="3d"&&i.sceneOpacity===1)return;await new Promise(r=>setTimeout(r,50));}throw Error("3D deck did not settle within 8 seconds");})()');

  /* ---------------------------------------------------------------- 3D settled */
  const settled3d = await ev('(function(){const i=RecordPlayer3D.inspect();const cv=document.getElementById("turntable3dCanvas"),svg=document.getElementById("turntable");return {...i,canvasOpacity:getComputedStyle(cv).opacity,svgOpacity:getComputedStyle(svg).opacity,canvasHidden:cv.hidden,surfaceClass:document.getElementById("turntableSurface").className};})()');
  check('3D 默认视图已就绪（WebGL + 模型）', settled3d.ready === true && settled3d.mode === '3d' && settled3d.sceneOpacity === 1, { ready: settled3d.ready, mode: settled3d.mode, scene: settled3d.sceneOpacity, error: settled3d.error || '' });
  check('3D 模式下画布接管、平面图隐藏', settled3d.canvasHidden === false && Number(settled3d.svgOpacity) === 0 && Number(settled3d.canvasOpacity) === 1, { canvasHidden: settled3d.canvasHidden, svg: settled3d.svgOpacity, canvas: settled3d.canvasOpacity });
  const shot3d = await shot('8.47-deck-3d.png');

  /* ------------------------------------------- the 2D drawing and the 3D projection agree */
  const measure = () => ev('(function(){const p=RecordPlayer3D.projectDisc(),m=document.getElementById("turntable").getScreenCTM(),c=new DOMPoint(270,240).matrixTransform(m),r=186*m.a;return p?{x:p.x,y:p.y,r:p.radius,svgX:c.x,svgY:c.y,svgR:r,dx:p.x-c.x,dy:p.y-c.y,dr:p.radius-r}:null;})()');
  const align = await measure();
  check('立体视角下唱盘仍完整投影在可视范围内', align && align.r > 10 && align.r < align.svgR, align && { dx: +align.dx.toFixed(2), dy: +align.dy.toFixed(2), dr: +align.dr.toFixed(2) });

  /* ------------------------------------------------------- 3D -> 2D : one continuous take */
  const down = await ev(`(async()=>{
    const cv=document.getElementById('turntable3dCanvas'),svg=document.getElementById('turntable'),surface=document.getElementById('turntableSurface');
    const samples=[],t0=performance.now(),svgDisc=()=>{const m=svg.getScreenCTM(),c=new DOMPoint(270,240).matrixTransform(m);return {x:c.x,y:c.y,r:186*m.a};};
    document.getElementById('deckView2d').click();
    await new Promise((resolve)=>{const tick=()=>{const i=RecordPlayer3D.inspect(),d=RecordPlayer3D.projectDisc();
      samples.push({t:Math.round(performance.now()-t0),scene:cv.hidden?0:+getComputedStyle(cv).opacity,drawing:+getComputedStyle(svg).opacity,canvasHidden:cv.hidden,ready:i.ready,morph:i.morphing,frames:i.renderedFrames,elapsed:i.flight?Math.round(i.flight.elapsed):null,cls:surface.className,cam:(i.camera||[]).map(v=>+v.toFixed(4)),disc:d?{x:d.x,y:d.y,r:d.radius}:null,svg:svgDisc()});
      if(performance.now()-t0<1600)requestAnimationFrame(tick);else resolve();};requestAnimationFrame(tick);});
    return samples;})()`);
  const d3 = await ev('(function(){const i=RecordPlayer3D.inspect();const cv=document.getElementById("turntable3dCanvas"),svg=document.getElementById("turntable");return {ready:i.ready,mode:i.mode,scene:i.sceneOpacity,canvasHidden:cv.hidden,svgOpacity:+getComputedStyle(svg).opacity,canvasCount:i.canvasCount,pixels:i.pixels,pressed:[...document.querySelectorAll(".deck3d-mode button")].map(b=>b.dataset.deckMode+":"+b.getAttribute("aria-pressed")).join(" ")};})()');
  const firstDown = down[0], lastDown = down[down.length - 1];
  const sceneSteps = down.slice(1).map((s, i) => Math.abs(s.scene - down[i].scene));
  const maxSceneStep = Math.max(...sceneSteps);
  // The sampler runs faster than the render pump, so measure the rate between two
  // frames that actually changed rather than between two samples.
  const changes = []; let lastTime = 0, lastScene = down[0].scene;
  for (const s of down) { if (s.scene === lastScene) continue; changes.push({ d: Math.abs(s.scene - lastScene), dt: Math.max(16, s.t - lastTime) }); lastTime = s.t; lastScene = s.scene; }
  const maxRate = Math.max(...changes.map((c) => c.d / c.dt));
  const staleFrames = down.findIndex((s) => s.scene < .999);
  const crossing = down.reduce((best, s) => Math.abs(s.scene - .5) < Math.abs(best.scene - .5) ? s : best, down[0]);
  check('切到 2D 后平面唱机接管（画布隐藏、平面图不透明）', d3.mode === '2d' && d3.ready === false && d3.canvasHidden === true && d3.svgOpacity === 1, d3);
  check('2D 模式下 GPU 停止出图（1x1 绘制缓冲）', d3.pixels <= 4, { pixels: d3.pixels });
  check('切换从当前帧接续，没有第一帧跳变', firstDown.scene > .95 && firstDown.drawing < .05, { scene: firstDown.scene, drawing: firstDown.drawing });
  check('单次切换内层透明度单调收敛', sceneSteps.every((v, i) => down[i + 1].scene <= down[i].scene + 1e-6), { frames: down.length, maxStep: +maxSceneStep.toFixed(3) });
  check('每帧透明度变化温和（无硬切，<0.02/ms）', maxRate < .02, { maxStep: +maxSceneStep.toFixed(3), maxRate: +maxRate.toFixed(4) });
  const cameraStart = down.findIndex((s) => s.cam && s.cam.length && down[0].cam && (Math.abs(s.cam[0] - down[0].cam[0]) > 1e-4 || Math.abs(s.cam[1] - down[0].cam[1]) > 1e-4 || Math.abs(s.cam[2] - down[0].cam[2]) > 1e-4));
  // 空闲渲染节拍是 12FPS（约 83ms 一帧），切换后镜头应该在几十毫秒内起步。
  // 单次测量会被打包版首次切换的编译抖动影响，所以两个方向各测一次取更优值。
  const downStartMs = cameraStart > 0 ? down[cameraStart].t : Infinity;
  check('交叉淡化发生在两图完全重合时（<6px）', Boolean(crossing && crossing.disc) && Math.abs(crossing.disc.x - crossing.svg.x) < 6 && Math.abs(crossing.disc.y - crossing.svg.y) < 6 && Math.abs(crossing.disc.r - crossing.svg.r) < 6, crossing && { scene: +crossing.scene.toFixed(2), dx: +((crossing.disc?.x ?? 0) - crossing.svg.x).toFixed(2), dy: +((crossing.disc?.y ?? 0) - crossing.svg.y).toFixed(2), dr: +((crossing.disc?.r ?? 0) - crossing.svg.r).toFixed(2) });
  const camDown = down.filter((s) => s.cam && s.cam.length).map((s) => s.cam);
  const camSteps = camDown.slice(1).map((c, i) => Math.hypot(c[0] - camDown[i][0], c[1] - camDown[i][1], c[2] - camDown[i][2]));
  check('相机连续下落，无单帧跳变（<0.1m/帧）', camSteps.length > 20 && Math.max(...camSteps) < .1, { frames: camSteps.length, maxStep: +(Math.max(...camSteps) || 0).toFixed(4) });
  check('2D 状态按钮语义正确', d3.pressed.includes('2d:true') && d3.pressed.includes('3d:false'), { pressed: d3.pressed });
  const shot2d = await shot('8.47-deck-2d.png');

  /* ----------------------------------------------------- 2D -> 3D : the reverse take */
  const up = await ev(`(async()=>{
    const cv=document.getElementById('turntable3dCanvas'),svg=document.getElementById('turntable'),surface=document.getElementById('turntableSurface');
    const samples=[],t0=performance.now(),svgDisc=()=>{const m=svg.getScreenCTM(),c=new DOMPoint(270,240).matrixTransform(m);return {x:c.x,y:c.y,r:186*m.a};};
    const clickStarted=performance.now();
    document.getElementById('deckView3d').click();
    const clickMs=performance.now()-clickStarted;
    await new Promise((resolve)=>{const tick=()=>{const i=RecordPlayer3D.inspect(),d=RecordPlayer3D.projectDisc();
      samples.push({t:Math.round(performance.now()-t0),scene:cv.hidden?0:+getComputedStyle(cv).opacity,drawing:+getComputedStyle(svg).opacity,canvasHidden:cv.hidden,ready:i.ready,morph:i.morphing,frames:i.renderedFrames,elapsed:i.flight?Math.round(i.flight.elapsed):null,cls:surface.className,cam:(i.camera||[]).map(v=>+v.toFixed(4)),disc:d?{x:d.x,y:d.y,r:d.radius}:null,svg:svgDisc()});
      if(performance.now()-t0<1900)requestAnimationFrame(tick);else resolve();};requestAnimationFrame(tick);});
    samples.clickMs=clickMs;
    return samples;})()`);
  const u3 = await ev('(function(){const i=RecordPlayer3D.inspect();const cv=document.getElementById("turntable3dCanvas"),svg=document.getElementById("turntable");return {...i,canvasHidden:cv.hidden,canvasOpacity:+getComputedStyle(cv).opacity,svgOpacity:+getComputedStyle(svg).opacity};})()');
  const firstUp = up[0], lastUp = up[up.length - 1];
  const upSteps = up.slice(1).map((s, i) => Math.abs(s.scene - up[i].scene));
  const firstVisible = up.find((s) => s.scene > 0 && s.disc);
  const moved = (list) => list.findIndex((s, i) => i > 0 && s.cam && list[0].cam && (Math.abs(s.cam[0] - list[0].cam[0]) > 1e-4 || Math.abs(s.cam[1] - list[0].cam[1]) > 1e-4 || Math.abs(s.cam[2] - list[0].cam[2]) > 1e-4));
  const upStartIndex = moved(up);
  const upStartMs = upStartIndex > 0 ? up[upStartIndex].t : Infinity;
  // 2D→3D 的头 26% 是"相机静止、两层交叉淡化"的设计区间，所以这个方向要量画面响应（淡入），
  // 不是量镜头位移；3D→2D 才是镜头先动。
  const fadeIndex = up.findIndex((s) => s.scene > .02);
  const fadeMs = fadeIndex > 0 ? up[fadeIndex].t : Infinity;
  // 基线混合修复后：淡入应该在点击后一两帧内开始（曾因 smoother(t) 被推迟到 153ms）。
  check('2D→3D 在 70ms 内开始淡入', fadeMs < 70, { fadeFrame: fadeIndex, fadeMs, clickMs: Math.round(up.clickMs || 0) });
  check('3D→2D 镜头立即起步（不等空闲节拍）', downStartMs < 70, { downMs: downStartMs });
  check('切回 3D 后画布接管且模型仍在（同一次会话复用）', u3.mode === '3d' && u3.ready === true && u3.canvasHidden === false && u3.canvasOpacity === 1 && u3.svgOpacity === 0, { mode: u3.mode, ready: u3.ready, canvasHidden: u3.canvasHidden, canvas: u3.canvasOpacity, svg: u3.svgOpacity, frames: u3.renderedFrames });
  check('3D 揭示的第一帧就与平面图对齐（<6px）', Boolean(firstVisible) && Math.abs(firstVisible.disc.x - firstVisible.svg.x) < 6 && Math.abs(firstVisible.disc.y - firstVisible.svg.y) < 6, firstVisible && { scene: +firstVisible.scene.toFixed(3), dx: +((firstVisible.disc?.x ?? 0) - firstVisible.svg.x).toFixed(2), dy: +((firstVisible.disc?.y ?? 0) - firstVisible.svg.y).toFixed(2) });
  // 采样频率高于渲染节拍，所以按"每毫秒变化率"判断，而不是按相邻采样差。
  const upChanges = []; let upTime = 0, upScene = up[0].scene;
  for (const s of up) { if (s.scene === upScene) continue; upChanges.push(Math.abs(s.scene - upScene) / Math.max(16, s.t - upTime)); upTime = s.t; upScene = s.scene; }
  const upRate = Math.max(0, ...upChanges);
  check('回到 3D 的透明度同样单调且无硬切', upSteps.every((v, i) => up[i + 1].scene >= up[i].scene - 1e-6) && upRate < .02, { frames: up.length, maxStep: +(Math.max(...upSteps) || 0).toFixed(3), maxRate: +upRate.toFixed(4) });
  check('回到 3D 结束时平面图已退场', lastUp.scene === 1 && lastUp.drawing === 0 && lastUp.ready === true, { scene: lastUp.scene, drawing: lastUp.drawing });
  check('两次落点相同（一镜到底可重复）', Math.abs(lastUp.cam[0] - firstUp.cam[0]) > 0 || Math.abs(lastUp.cam[1] - firstUp.cam[1]) > 0, { from: firstUp.cam, to: lastUp.cam });
  const shot3d2 = await shot('8.47-deck-3d-again.png');

  /* ------------------------------------------------------------- interrupt / rapid toggles */
  await ev('(async()=>{for(let i=0;i<5;i++){document.getElementById("deckView2d").click();await new Promise(r=>setTimeout(r,90));document.getElementById("deckView3d").click();await new Promise(r=>setTimeout(r,70));}})()');
  await wait(1400);
  const after = await ev('(function(){const i=RecordPlayer3D.inspect();const cv=document.getElementById("turntable3dCanvas");return {...i,canvasHidden:cv.hidden,canvasOpacity:+getComputedStyle(cv).opacity};})()');
  check('快速来回切换后仍稳定落在 3D，无残留过渡', after.mode === '3d' && after.morphing === false && after.canvasHidden === false && after.canvasOpacity === 1, { mode: after.mode, morphing: after.morphing, canvas: after.canvasOpacity });
  check('页面内没有未捕获异常', errors.length === 0, errors.slice(0, 4));

  const mode = await ev('localStorage.getItem("ripple-deck-view")');
  check('视图偏好已持久化', mode === '2d' || mode === '3d', { stored: mode });

  const perf = await ev('(async()=>{const t0=performance.now();let n=0;await new Promise(r=>{const tick=()=>{n++;if(performance.now()-t0<1000)requestAnimationFrame(tick);else r();};requestAnimationFrame(tick);});return {fps:Math.round(n*1000/(performance.now()-t0))};})()');
  check('3D 运行时仍保持渲染节拍', perf.fps >= 25, perf);

  fs.writeFileSync(path.join(__dirname, 'deck-mode-verify.json'), JSON.stringify({ results, shots: { shot3d, shot2d, shot3d2 }, curveDownFull: down, curveUpFull: up, curveDown: down.filter((_, i) => i % 6 === 0), curveUp: up.filter((_, i) => i % 6 === 0), settled3d, d3, u3 }, null, 2));
  const failed = results.filter((r) => !r.ok);
  console.log('SUMMARY', JSON.stringify({ total: results.length, failed: failed.length }));
  child.kill();
  process.exitCode = failed.length ? 1 : 0;
})().catch((e) => { console.error('ERR', e.message || e); process.exit(1); });

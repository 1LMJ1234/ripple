'use strict';
/* 8.48 体验验收：沉浸构图、拼贴居中、面板时钟/分栏、离场过渡、操作中心搜曲库。 */
const fs = require('node:fs'), path = require('node:path'), net = require('node:net'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..', '..');
const exe = process.env.RIPPLE_VERIFY_EXE || path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
const packaged = Boolean(process.env.RIPPLE_VERIFY_EXE);
const shots = path.join(__dirname, 'shots', 'after');
fs.mkdirSync(shots, { recursive: true });
const profile = path.join(__dirname, 'profiles', 'ux-' + crypto.randomUUID());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' ' + JSON.stringify(detail ?? '')); };
(async () => {
  const server = net.createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const port = server.address().port; await new Promise((r) => server.close(r));
  const env = { ...process.env, RIPPLE_CAPTURE_WIDTH: '1440', RIPPLE_CAPTURE_HEIGHT: '900' }; delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe, [...(packaged ? [] : [root]), '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion'], { env, windowsHide: true });
  let page; for (let i = 0; i < 240; i++) { try { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(600) })).json(); page = pages.find((p) => p.url.endsWith('/src/index.html')); if (page) break; } catch {} await wait(100); }
  if (!page) throw new Error('inspector unavailable');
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
  const covers = ['cover-a.svg', 'cover-b.svg'].map((f) => pathToFileURL(path.join(root, 'tools/fixtures/covers', f)).href);
  await ev(`(async()=>{state.tracks=await ripple.importAudioPaths(${JSON.stringify(fixtures)});
    state.tracks[0].album='纸上夜曲 · 测试专辑';state.tracks[1].album='海边来信 · 测试专辑';
    state.tracks[0].title='晚风留声';state.tracks[1].title='潮汐之间';state.tracks[0].artist='林晚棠';state.tracks[1].artist='陆一舟';
    state.tracks[0].coverUrl=${JSON.stringify(covers[0])};state.tracks[1].coverUrl=${JSON.stringify(covers[1])};
    selectTrack(0,false,{deferEnrichment:true});state.volume=0;applyMasterGain();audio.loop=true;
    window.__setLyrics([{t:0,text:'让声音慢慢呼吸'},{t:2,text:'光会跟随节奏流动'},{t:4,text:'此刻，只属于你与音乐'},{t:6,text:'把灯调暗一点'}],'');
    MusicSpace.refresh();state.autoHide=false;state.autoRotate=false;switchView('player',{transition:false});MusicSpace.setView('single');})()`);
  await ev(`setPlaybackIntent(true);playAudio()`);
  await ev(`(async()=>{audio.currentTime=3.2;await new Promise(r=>setTimeout(r,400));})()`);

  /* A. 沉浸构图 */
  await ev(`MusicSpace.setMode('immersive')`);
  await wait(900);
  const immersive = await ev(`(function(){
    const box=s=>{const n=document.querySelector(s);if(!n)return null;const r=n.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};};
    return {cover:box('#coverWrap'),lyric:box('#focusLyric'),main:box('#focusLyricMain'),next:box('#focusLyricNext'),
      nextText:document.getElementById('focusLyricNext').textContent,nextDisplay:getComputedStyle(document.getElementById('focusLyricNext')).display,
      mainFont:getComputedStyle(document.getElementById('focusLyricMain')).fontSize};
  })()`);
  check('沉浸模式封面放大成实体锚点（≥150px）', immersive.cover && immersive.cover.w >= 150, { cover: immersive.cover });
  check('当前句与封面同处一条视平线（纵向重叠）', immersive.lyric && immersive.lyric.y < immersive.cover.y + immersive.cover.h && immersive.lyric.y + immersive.lyric.h > immersive.cover.y, { lyric: immersive.lyric, cover: immersive.cover });
  check('当前句字号提升到 ≥34px', parseFloat(immersive.mainFont) >= 34, { font: immersive.mainFont });
  check('下一句淡影已渲染且可见', immersive.nextDisplay === 'block' && immersive.nextText === '把灯调暗一点', { text: immersive.nextText, display: immersive.nextDisplay });
  await shot('8.48-immersive.png');

  /* B. 操作中心搜曲库 */
  const commandRows = await ev(`(async()=>{
    openCommandCenter();
    const input=document.getElementById('commandSearch');
    input.value='潮汐';input.dispatchEvent(new Event('input',{bubbles:true}));
    await new Promise(r=>setTimeout(r,160));
    const rows=[...document.querySelectorAll('#commandTracks [data-command]')].map(b=>({cmd:b.dataset.command,text:b.textContent,hidden:b.hidden,id:b.id}));
    return rows.filter(r=>!r.hidden);
  })()`);
  await shot('8.48-command.png');
  const command = await ev(`(async()=>{
    const input=document.getElementById('commandSearch');
    input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    await new Promise(r=>setTimeout(r,500));
    return {current:state.tracks[state.current]&&state.tracks[state.current].title,view:document.body.dataset.view,closed:!document.getElementById('commandCenter').classList.contains('show')};
  })()`);
  command.visible = commandRows.length;
  check('操作中心输入歌名即出曲库结果', commandRows.length >= 1, commandRows[0] || null);
  check('回车直接播放命中的歌曲并关闭面板', command.current === '潮汐之间' && command.closed === true && command.view === 'player', { current: command.current, closed: command.closed, view: command.view });
  /* C. 拼贴居中（走真实入口，让 body.listening-collage 生效） */
  await ev(`document.querySelector('button[data-playback-view="collage"]').click()`);
  await wait(900);
  const collage = await ev(`(function(){const v=document.getElementById('collageViewport'),p=document.querySelector('.queue-poster');if(!p)return null;
    const vr=v.getBoundingClientRect(),pr=p.getBoundingClientRect();
    return {poster:{x:Math.round(pr.x),y:Math.round(pr.y),w:Math.round(pr.width),h:Math.round(pr.height)},dx:Math.round(pr.x+pr.width/2-(vr.x+vr.width/2)),dy:Math.round(pr.y+pr.height/2-(vr.y+vr.height/2)),underToolbar:pr.y<84};})()`);
  check('拼贴进入后不再缩在工具栏下方的左上角', collage && collage.underToolbar === false, collage);
  check('拼贴卡片水平居中（±60px）', collage && Math.abs(collage.dx) < 60, collage);
  await shot('8.48-collage.png');

  /* D. 离开播放页有离场过渡 */
  await ev(`MusicSpace.setMode('immersive');MusicSpace.setView('single')`);
  await wait(500);
  const leaving = await ev(`(async()=>{switchView('library');await new Promise(r=>setTimeout(r,40));
    const p=document.getElementById('playerView'),s=getComputedStyle(p);
    return {outgoing:p.classList.contains('motion-outgoing'),visibility:s.visibility,opacity:+s.opacity};})()`);
  check('离开播放页时旧画面淡出而不是瞬间消失', leaving.outgoing === true && leaving.visibility === 'visible', leaving);
  await wait(600);

  /* E. 面板：5 等分 + 开/关同一时钟 */
  const panel = await ev(`(async()=>{
    switchView('player',{transition:false});openPanel();await new Promise(r=>setTimeout(r,420));
    const el=document.getElementById('effectPanel');
    const open={cols:getComputedStyle(document.getElementById('panelTabs')).gridTemplateColumns.split(' ').length,dur:getComputedStyle(el).transitionDuration,prop:getComputedStyle(el).transitionProperty};
    closePanel();await new Promise(r=>setTimeout(r,60));
    const close={dur:getComputedStyle(el).transitionDuration,prop:getComputedStyle(el).transitionProperty};
    await new Promise(r=>setTimeout(r,400));
    return {open,close};})()`);
  check('设置面板一级分栏为 5 等分', panel.open.cols === 5, { columns: panel.open.cols });
  check('面板打开与关闭使用同一时钟与属性', panel.open.dur === panel.close.dur && panel.open.prop === panel.close.prop, panel);

  /* F. 焦点环变柔和 */
  const ring = await ev(`(async()=>{const b=document.getElementById('openPanel');b.focus();
    const s=getComputedStyle(b);return {shadow:s.boxShadow,outline:s.outlineColor+' '+s.outlineWidth};})()`);
  check('键盘焦点环不再使用近黑色描边', !/rgb\(7, 9, 14\)/.test(ring.shadow), ring);

  /* G. 光尘：切换时真的被点亮，并在收尾后自动停 */
  const motes = await ev(`(async()=>{
    closePanel();switchView('library',{transition:false});await new Promise(r=>setTimeout(r,200));
    const before=ParticleMotes.inspect().motes;
    document.querySelector('.nav-item[data-view="player"]').click();
    await new Promise(r=>requestAnimationFrame(r));
    const at=performance.now(),peak=ParticleMotes.inspect();
    audio.pause();
    await new Promise(r=>setTimeout(r,1600));
    return {before,peak:peak.motes,rings:peak.rings,after:ParticleMotes.inspect().motes,sawFrame:performance.now()-at<1600};
  })()`);
  check('切换导航时点亮光尘', motes.peak >= 20, motes);
  check('暂停后光尘在 1.6s 内自行收干净', motes.after === 0, { after: motes.after });

  /* G2. 拖动进度条 / 音量 → 拖尾光点；播放中进度条有呼吸光点 */
  const trail = await ev(`(async()=>{
    setPlaybackIntent(true);await playAudio();await new Promise(r=>setTimeout(r,300));
    ParticleMotes.clear();
    const seek=document.getElementById('seek');seek.value=420;seek.dispatchEvent(new Event('input',{bubbles:true}));
    await new Promise(r=>requestAnimationFrame(r));
    const scrub=ParticleMotes.inspect().motes;
    ParticleMotes.clear();
    const vol=document.getElementById('volume');vol.value=64;vol.dispatchEvent(new Event('input',{bubbles:true}));
    await new Promise(r=>requestAnimationFrame(r));
    const volume=ParticleMotes.inspect().motes;
    ParticleMotes.clear();
    await new Promise(r=>setTimeout(r,1200));
    const pulse=ParticleMotes.inspect().motes;
    const seekRect=document.getElementById('seek').getBoundingClientRect();
    const direct=ParticleMotes.pulse(document.getElementById('seek'));
    const after=ParticleMotes.inspect().motes;
    return {scrub,volume,pulse,direct,after,paused:audio.paused,time:+audio.currentTime.toFixed(2),seekRect:{w:Math.round(seekRect.width),h:Math.round(seekRect.height)}};
  })()`);
  check('拖动进度条产生拖尾光点', trail.scrub > 0, trail);
  check('拖动音量同样有拖尾光点', trail.volume > 0, trail);
  check('播放进度推进时有呼吸光点', trail.pulse > 0, trail);

  /* G3. 关闭窗口的退场动画 */
  const exit = await ev(`(async()=>{
    const started=window.playExitMotion();
    await new Promise(r=>setTimeout(r,80));
    const cls=document.documentElement.classList.contains('app-exiting');
    const shell=getComputedStyle(document.querySelector('.app-shell'));
    const shellOpacity=+shell.opacity;
    window.restoreExitMotion();
    await new Promise(r=>setTimeout(r,80));
    const restored=!document.documentElement.classList.contains('app-exiting');
    return {started,cls,shellOpacity,restored};
  })()`);
  check('关闭前播放退场动画并可复原', exit.started === true && exit.cls === true && exit.restored === true, exit);

  /* G4. 唱机功能菜单不再挤成两列换行 */
  const deckMenu = await ev(`(async()=>{
    MusicSpace.setMode('vinyl');RecordPlayer3D.setMode('2d',{animate:false});
    await new Promise(r=>setTimeout(r,900));
    document.querySelector('#deckOptions>summary').click();
    await new Promise(r=>setTimeout(r,220));
    const body=document.getElementById('deckOptionsBody');
    const r=body.getBoundingClientRect();
    const buttons=[...body.querySelectorAll('.control')].map(b=>({w:Math.round(b.getBoundingClientRect().width),h:Math.round(b.getBoundingClientRect().height),text:b.textContent.trim()}));
    const rows=new Set(buttons.map(b=>b.h)).size;
    document.querySelector('#deckOptions>summary').click();
    MusicSpace.setMode('immersive');
    return {width:Math.round(r.width),minW:Math.min(...buttons.map(b=>b.w)),height:Math.round(r.height),count:buttons.length,rows,wrap:[...body.querySelectorAll('.control')].some(b=>b.scrollWidth>b.clientWidth+1)};
  })()`);
  check('唱机功能菜单是一行、按钮不换行、宽度足够', deckMenu.count >= 3 && deckMenu.wrap === false && deckMenu.minW >= 60 && deckMenu.width >= 200, deckMenu);

  /* H. 唱机 2D→3D 交叉期的柔光罩 */
  const veil = await ev(`(async()=>{
    MusicSpace.setMode('vinyl');RecordPlayer3D.setMode('3d',{animate:false});
    const settle=async()=>{const t0=performance.now();while(performance.now()-t0<6000){const i=RecordPlayer3D.inspect();if(i.ready&&!i.morphing)return true;await new Promise(r=>setTimeout(r,80));}return false;};
    await settle();
    const reading=()=>+getComputedStyle(document.querySelector('.deck3d-veil')).opacity;
    const rest3d=reading();
    RecordPlayer3D.setMode('2d',{animate:true});
    const samples=[];const t0=performance.now();
    await new Promise(r=>{const tick=()=>{samples.push(reading());if(performance.now()-t0<900)requestAnimationFrame(tick);else r();};requestAnimationFrame(tick);});
    await new Promise(r=>setTimeout(r,600));
    return {rest3d,peak:Math.max(...samples),rest2d:reading(),samples:samples.length};
  })()`);
  check('交叉淡化期柔光罩亮起，两端归零', veil.rest3d === 0 && veil.peak > 0.2 && veil.rest2d === 0, veil);

  /* I. 全局只允许一个 View Transition 快照，且期间不再叠封面 WAAPI */
  const vt = await ev(`(async()=>{
    switchView('player',{transition:false});MusicSpace.setView('single');MusicSpace.setMode('standard');
    await new Promise(r=>setTimeout(r,600));
    const orig=document.startViewTransition.bind(document);
    let calls=0,max=0,active=new Set();
    document.startViewTransition=(cb)=>{
      calls++;
      const t=orig(cb);const record={skipped:false};const skip=t.skipTransition.bind(t);
      t.skipTransition=()=>{if(!record.skipped){record.skipped=true;active.delete(record);}skip();};
      active.add(record);max=Math.max(max,active.size);
      t.finished.catch(()=>{}).finally(()=>active.delete(record));
      return t;
    };
    const first=ListeningDesign.go('lyrics');
    await new Promise(r=>setTimeout(r,140));
    const mid={art:UiMotion.status().artwork,transition:UiMotion.status().transition};
    void ListeningDesign.go('vinyl');
    await new Promise(r=>setTimeout(r,140));
    void ListeningDesign.go('immersive');
    await first.catch(()=>{});
    await new Promise(r=>setTimeout(r,2000));
    document.startViewTransition=orig;
    return {calls,max,active:active.size,mid,mode:MusicSpace.inspect().mode,stuck:UiMotion.status().transition};
  })()`);
  check('任意时刻只有一个未被打断的 View Transition', vt.max <= 1 && vt.active === 0 && vt.calls >= 2, vt);
  check('过场期间不再叠加封面 WAAPI 影子', vt.mid.art === false, vt.mid);
  check('连续切模式后状态收敛、没有卡住的过场', vt.mode === 'immersive' && vt.stuck === false, { mode: vt.mode, stuck: vt.stuck });

  /* J. 两套“沉浸”状态只由一个来源写 */
  const unified = await ev(`(async()=>{
    MusicSpace.setMode('standard');await new Promise(r=>setTimeout(r,300));
    const lite=document.body.classList.contains('lite');
    MusicSpace.setMode('immersive');await new Promise(r=>setTimeout(r,300));
    const notLite=!document.body.classList.contains('lite');
    return {lite,notLite,mode:MusicSpace.inspect().mode};
  })()`);
  check('标准模式 = 轻量外观，沉浸模式取消 lite（同一来源）', unified.lite === true && unified.notLite === true, unified);
  check('页面运行期没有未捕获异常', errors.length === 0, errors.slice(0, 3));

  /* 留档：光尘与唱机柔光的瞬间 */
  await ev(`(async()=>{switchView('library',{transition:false});await new Promise(r=>setTimeout(r,300));document.querySelector('.nav-item[data-view="player"]').click();})()`);
  await wait(150);
  await shot('8.49-motes.png');
  await wait(900);
  await ev(`(async()=>{MusicSpace.setMode('vinyl');RecordPlayer3D.setMode('3d',{animate:false});await new Promise(r=>setTimeout(r,1500));RecordPlayer3D.setMode('2d',{animate:true});})()`);
  await wait(380);
  await shot('8.49-deck-morph.png');
  fs.writeFileSync(path.join(__dirname, 'ux-verify.json'), JSON.stringify({ results, immersive, command, collage, leaving, panel, ring }, null, 2));
  console.log('SUMMARY ' + JSON.stringify({ total: results.length, failed: results.filter((r) => !r.ok).length }));
  const failed = results.filter((r) => !r.ok).length;
  try { await ev(`ripple.windowAction('close')`); } catch {}
  try { ws.close(); } catch {}
  await wait(600); try { child.kill(); } catch {}
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('UX FAIL:', e.message); process.exit(1); });

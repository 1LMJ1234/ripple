'use strict';

// Run with Node from the project root. The real preload and renderer talk only
// to this isolated test process. No production main, user profile or TCP port.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const root = path.resolve(__dirname, '../../../..');
assert.equal(process.cwd(), root);
const base = path.join(root, 'work/parallel-lyric-find-79/integration');
if (!process.versions.electron) {
  fs.mkdirSync(base, { recursive:true });
  const dir = fs.mkdtempSync(path.join(base, 'run-'));
  const profile = path.join(dir, 'profile');
  fs.mkdirSync(profile);
  const env = { ...process.env, TEMP:dir, TMP:dir, TMPDIR:dir, APPDATA:dir, LOCALAPPDATA:dir };
  for (const key of Object.keys(env)) if (/^(ELECTRON_RUN_AS_NODE$|RIPPLE_|NODE_OPTIONS$)/i.test(key)) delete env[key];
  console.log(dir);
  const child = spawnSync(require('electron'), [__filename, '--user-data-dir=' + profile,
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio',
    '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--force-device-scale-factor=1',
    '--disable-features=CalculateNativeWinOcclusion,HardwareMediaKeyHandling', '--host-resolver-rules=MAP * ~NOTFOUND'
  ], { cwd:root, env, windowsHide:true, stdio:'inherit', timeout:180000 });
  if (child.error) console.error(child.error);
  process.exit(child.status ?? 1);
}
const dir = process.env.TEMP;
assert.equal(path.dirname(dir), base);
const { app, BrowserWindow, session, ipcMain } = require('electron');
for (const k of ['appData','temp','crashDumps','sessionData','userData'])
  app.setPath(k, k==='userData' || k==='sessionData' ? path.join(dir,'profile') : dir);
app.setAppLogsPath(dir);
app.disableHardwareAcceleration();
const { safeId, MatchStore } = require('../../../advanced-store');
const { createMusicService } = require('..');
const { DiskJsonCache } = require('../cache');
const core = require('../../../lyric-library-core');
const src = name => path.join(root, 'src', name);
const save = (name, data) => fs.writeFileSync(path.join(dir, name), data);
const report = { checks:[], network:[], permissions:[], errors:[], batches:[], reads:{} };
let win, wc, gate, phase = 'boot';
const command = (method, params) => wc.debugger.sendCommand(method, params);
const run = async expression => {
  const r = await command('Runtime.evaluate', { expression, returnByValue:true, awaitPromise:true, userGesture:true });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
async function until(expression, timeout = 6000) {
  for (const end = Date.now() + timeout; Date.now() < end; ) {
    if (await run(expression)) return;
    await wait(50);
  }
  throw Error('timeout: ' + expression + ' ' + JSON.stringify(await run(
    '[state.activeView, state.current, audio.currentTime, audio.paused, document.activeElement.id, document.activeElement.dataset.hit, $("#libraryLyricStatus").textContent]')));
}
function check(label, condition, value) {
  report.checks.push({ label, pass:!!condition, value });
  console.log(condition ? 'PASS' : 'FAIL', label, JSON.stringify(value) ?? '');
}
const snap = async name => save(name + '.png', Buffer.from((await command('Page.captureScreenshot', {format:'png'})).data, 'base64'));
async function click(selector) {
  const point = await run('(' + (sel => {
    const node = document.querySelector(sel);
    if (!node) return null;
    node.scrollIntoView({block:'nearest', behavior:'instant'});
    const r = node.getBoundingClientRect(), x = r.left+r.width/2, y = r.top+r.height/2;
    return node.contains(document.elementFromPoint(x,y)) ? { x,y } : null;
  }) + ')(' + JSON.stringify(selector) + ')');
  assert.ok(point, 'not clickable: ' + selector);
  await command('Input.dispatchMouseEvent', {type:'mouseMoved', ...point});
  for (const type of ['mousePressed','mouseReleased'])
    await command('Input.dispatchMouseEvent', {type, button:'left', clickCount:1, ...point});
}
async function key(key) {
  const vk = {ArrowDown:40, ArrowUp:38, Enter:13, Escape:27}[key];
  for (const type of ['keyDown','keyUp']) await command('Input.dispatchKeyEvent', {type, key, code:key, windowsVirtualKeyCode:vk,
    text:type==='keyDown' && key==='Enter' ? '\r' : ''});
}
async function search(term) {
  await run('lf.field.focus();lf.field.select()');
  await command('Input.insertText', { text:term });
  await wait(155);
  await until('!lf.results.hasAttribute("aria-busy") && !lf.summary().includes("正在查找")');
}
const count = label => { report.reads[label] = (report.reads[label] || 0) + 1; };
const forbidden = name => { report.network.push([phase,name]); throw Error('unexpected service: ' + name); };
const offline = new DiskJsonCache(path.join(dir,'offline'));
const confirmed = new MatchStore(path.join(dir,'confirmed'));
const cacheDir = path.join(dir,'provider');
const provider = new DiskJsonCache(path.join(cacheDir, 'lyric-cache'));
const service = createMusicService({ cacheDir, fetchImpl:() => forbidden('fetch'), getSessionFetch:() => forbidden('session') });
const readers = {
  offline:key => { count('offline'); return offline.get(safeId(key), {touch:false}); },
  confirmed:id => { count('confirmed'); return confirmed.get(id); },
  cached:key => { count('cached'); return service.peekLyric(key); }
};
async function fixtures() {
  const manual = (id, lrc) => offline.set(safeId('manual-lyric:'+id), {lrc});
  await manual('studio', '[00:01.00]灯塔亮起\n[00:02.00]橙色罗盘，橙色罗盘\n[00:05]潮线轻摇\n[00:12.00]落在刻度之外\n[00:15] [00:17]钟摆走了一圈');
  await manual('live', '[offset:100]\n[00:00.15]风从船尾转身\n[00:01.225][00:04.725]橙色，罗盘\n[00:06.5]Ｓｅａ — 风标\n[00:07.8]听见桅杆轻响');
  await manual('plain', '[ar:不应入库]\n一张航图\n橙色罗盘\n橙色罗盘\n折好放在口袋');
  await manual('empty', '[00:08.20]\n[offset:100]');
  await confirmed.set('match', {platform:'qq',songId:'demo',ylrc:'[2280,420](2280,420,0)弧形舷窗'});
  await offline.set(safeId('local-match:match'), {lrc:'[00:04]被覆盖的旧词'});
  await offline.set(safeId('local-match:local'), {lrc:'[00:05]远处的回声'});
  await provider.set('qq-demo', {lrc:'[00:02]玻璃气泡'});
  await provider.set('qq-denied', {lrc:'[00:02]禁止索引', allowIndex:false});
}
function register() {
  const stubs = {
    'app:launchContext':{ showWelcome:false }, 'app:version':require('../../../../package.json').version,
    'miniPlayer:status':{open:false}, 'desktopLyrics:status':{visible:false}, 'auth:status':{},
    'integration:status':{}, 'interfaceRendering:read':{}, 'remoteControl:status':{}, 'catalog:status':{},
    'stage:control':{}, 'cache:stats':{}, 'library:write':true
  };
  const preload = fs.readFileSync(src('preload.js'), 'utf8');
  const channels = new Set([...preload.matchAll(/ipcRenderer\.invoke\('([^']+)'/g)].map(m=>m[1]));
  for (const channel of channels) ipcMain.handle(channel, async (_, ...args) => {
    if (channel === 'library:lyrics') {
      const batch = args[0];
      assert.ok(batch.length <= core.BATCH && batch.every(x => Object.keys(x).sort().join() === 'id,local,platform,remote'));
      report.batches.push({phase, size:batch.length});
      if (gate && batch.length === 1 && batch[0].id === gate.id) {
        const g = gate; g.waiting = true; await g.block;
      }
      return core.readBatch(batch, readers);
    }
    if (channel === 'cache:get') return args[0] === 'offline' ? offline.get(safeId(args[1]), {touch:false}) : null;
    if (channel === 'cache:set' && args[0] === 'offline') { await offline.set(safeId(args[1]),args[2]); return {ok:true}; }
    if (channel === 'cache:delete' && args[0] === 'offline') { await offline.delete(safeId(args[1])); return {ok:true}; }
    if (channel === 'match:get') return confirmed.get(args[0]);
    if (/^(net:(?!taskCancel|streamCancel)|external:|open:|match:candidates|recommend:external|auth:(?!status)|catalog:portal|cache:offlineCover)/.test(channel)) return forbidden(channel);
    return stubs[channel] ?? null;
  });
}
async function boot() {
  await fixtures();
  register();
  const partition = session.fromPartition('lyric-find-' + path.basename(dir), { cache:false });
  partition.setPermissionRequestHandler((_,p,cb) => { report.permissions.push(p); cb(false); });
  partition.setPermissionCheckHandler(() => false);
  partition.setDevicePermissionHandler(() => false);
  partition.webRequest.onBeforeRequest((req, cb) => {
    const cancel = !/^(file|about|data|blob):/.test(req.url);
    if (cancel) report.network.push([phase, req.url.split(':')[0]]);
    cb({ cancel });
  });
  win = new BrowserWindow({show:false, width:1480, height:860, frame:false, useContentSize:true,
    webPreferences:{ session:partition, preload:src('preload.js'), sandbox:true, contextIsolation:true,
      nodeIntegration:false, backgroundThrottling:false }});
  wc = win.webContents;
  wc.setWindowOpenHandler(() => ({action:'deny'}));
  wc.setAudioMuted(true);
  await win.loadURL('about:blank');
  wc.debugger.attach('1.3');
  wc.debugger.on('message', (_,method,p) => {
    if (method === 'Runtime.exceptionThrown') report.errors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
  });
  for (const cmd of ['Page.enable','Runtime.enable','Network.enable']) await command(cmd);
  await command('Network.emulateNetworkConditions', {offline:true, latency:0, downloadThroughput:-1, uploadThroughput:-1});
  await command('Page.addScriptToEvaluateOnNewDocument', {source:"Object.defineProperty(navigator, 'mediaDevices', {value:undefined})"});
  await command('Emulation.setFocusEmulationEnabled', {enabled:true});
  await win.loadFile(src('index.html'));
  await until('!document.body.classList.contains("app-booting") && window.ListeningStudio?.ready',18000);
  await run('EntryMotion.finished.then(()=>true)');
  // Let renderer startup's unrelated idle auto-matcher finish on the empty
  // library. The network guards stay active throughout startup and playback.
  await run('new Promise(resolve=>requestIdleCallback(()=>resolve(true),{timeout:8200}))');
  await run('(' + setup + ')()');
  await until('audio.readyState >= 3 && state.current === 0');
  await wait(300);
  check('offline renderer, muted, no input devices', await run('!navigator.onLine && !navigator.mediaDevices && audio.muted'));
}
function setup() {
  // Two independent, silent PCM streams. The lengths differ to catch a wrong recording.
  function wav(seconds) {
    const data = new Uint8Array(44 + seconds * 16000), v = new DataView(data.buffer);
    const str = (at,s) => data.set(new TextEncoder().encode(s),at);
    str(0,'RIFF'); v.setUint32(4,data.length-8,true); str(8,'WAVEfmt '); v.setUint32(16,16,true);
    v.setUint16(20,1,true); v.setUint16(22,1,true); v.setUint32(24,8000,true); v.setUint32(28,16000,true);
    v.setUint16(32,2,true); v.setUint16(34,16,true); str(36,'data'); v.setUint32(40,data.length-44,true);
    return URL.createObjectURL(new Blob([data], {type:'audio/wav'}));
  }
  closePanel();
  audio.muted = true;
  audio.volume = 0;
  const ids = ['studio','live','plain','empty','match','local','qq:demo','qq:denied'];
  const albums = ['录音室版','灯塔现场版','手写稿','空白手稿','已确认录音','本地录音','离线记录','不可索引'];
  state.tracks = ids.map((id,i) => ({
    id, title:i<3?'环礁夜航':albums[i], artist:'拾光小组', album:albums[i],
    ...(id.startsWith('qq:') ? { source:'qq', onlineId:id.slice(3) } :
      { path:id+'.wav', url:wav(i===0?10:30), duration:i===0?10:30 })
  }));
  state.libraryRevision++;
  selectTrack(1,false);
  $('#lyricLater').click();
  $('#lyricLater').click();
  selectTrack(0,false);
  switchView('library',{transition:false});
  $('#librarySearch').value = '夜航';
  renderTrackList();
  window.lf = {
    hits:() => [...document.querySelectorAll('.lyric-library-hit')],
    field:$('#libraryLyricSearch'), results:$('#libraryLyricResults'), summary:() => $('#libraryLyricStatus').textContent,
    ordinary:localStorage.getItem('ripple-search-library'), starts:[], seeks:[], selections:[],
    now:() => ({id:state.tracks[state.current].id, t:audio.currentTime, duration:audio.duration, view:state.activeView})
  };
  audio.addEventListener('playing', () => lf.starts.push(lf.now()));
  audio.addEventListener('seeking', () => lf.seeks.push(lf.now()));
  document.addEventListener('ripple:selection-changed', () => lf.selections.push(lf.now()));
}
async function hold(id, selector) {
  let release;
  const block = new Promise(resolve=>{release=resolve;});
  gate = {id, block};
  await click(selector);
  for (let n=0; n<120 && !gate.waiting; n++) await wait(25);
  assert.ok(gate.waiting, 'did not reach IPC gate');
  return () => { gate = null; release(); };
}
async function flow() {
  phase = 'query';
  await click('#libraryLyricScope');
  await until('document.activeElement === lf.field');
  await search('橙色罗盘');
  const rows = await run('lf.hits().map(e=>[e.dataset.trackId,e.dataset.line,e.querySelectorAll("mark").length,e.querySelector(".lyric-library-time").textContent])');
  check('both timed occurrences and both untimed lines', rows.map(r=>r[0]).join() === 'studio,live,live,plain,plain',rows);
  check('both phrases in first row marked', rows[0]?.[2]===2);
  check('per-track offset after LRC offset', rows[2]?.[3].endsWith('04.825'));
  await snap('results');
  for (const [term,id,n] of [['sea 风标','live',1],['玻璃气泡','qq:demo',1],['弧形舷窗','match',1],
    ['远处的回声','local',1],['被覆盖的旧词','',0],['禁止索引','',0],['000820','',0],['钟摆走了一圈','studio',2]]) {
    await search(term);
    const ids = await run('lf.hits().map(e=>e.dataset.trackId)');
    check('query '+term, ids.length===n && ids.every(item=>item===id),ids);
  }
  check('a warm query uses the in-memory index',report.batches.filter(b=>b.phase==='query').length===1);
  await search('橙色罗盘');
  if (await run('!!document.querySelector("[data-lyric-context]")')) {
    await click('[data-lyric-context="2"]');
    await until('lf.results.classList.contains("is-reading")');
    check('expand without starting playback', await run('audio.paused && state.current===0 && lf.results.textContent.includes("风从船尾转身") && lf.results.textContent.includes("听见桅杆轻响")'));
    check('context identifies the selected version', await run('lf.summary().includes("灯塔现场版") && lf.summary().includes("拾光小组")'));
    await snap('context');
    await key('Escape');
    await until('!lf.results.classList.contains("is-reading")');
    check('context focus restored',await run('document.activeElement.dataset.lyricContext==="2"'));
  } else check('timed context',false);
  await click('[data-hit="3"]');
  await until('lf.results.classList.contains("is-reading")');
  check('untimed match leaves original track paused', await run('state.current===0 && audio.paused && lf.summary().includes("无时间")'));
  await click('#libraryLyricBack');
  await until('document.activeElement === lf.hits()[3]');
  check('no search query in ordinary history or external requests', await run('$("#librarySearch").value==="夜航" && localStorage.getItem("ripple-search-library")===lf.ordinary') &&
    !report.network.some(([p])=>p==='query'),report.network);
  phase = 'play';
  await search('落在刻度之外');
  await click('[data-hit="0"]');
  await until('lf.summary().includes("超出")');
  check('out of range does not interrupt',await run('state.current===0 && audio.paused && state.activeView==="library"'));
  await search('橙色罗盘');
  const cancel = await hold('live','[data-hit="2"]');
  await search('sea 风标');
  cancel();
  await wait(250);
  check('new search cancels an outstanding click', await run('audio.paused && state.current===0 && state.activeView==="library"'));
  await search('橙色罗盘');
  const interrupted = await hold('live','[data-hit="2"]');
  await run('selectTrack(0,false)');
  interrupted();
  await wait(250);
  check('external re-selection supersedes delayed lyric action', await run('audio.paused && state.current===0 && state.activeView==="library"'));
  const release = await hold('studio','[data-hit="0"]');
  await click('[data-hit="2"]');
  await until('lf.starts.length && state.activeView==="player"');
  release();
  await wait(250);
  const playback = await run('({selected:lf.selections.at(-1), start:lf.starts[0], now:lf.now(), source:audio.currentSrc===state.tracks[1].url})');
  check('last click plays the later occurrence on the exact recording', playback.start.id==='live' && playback.source &&
    Math.abs(playback.selected.t-4.825)<.002 && playback.start.duration===30 && playback.start.t>=4.80 && playback.start.t<5.5 && playback.now.id==='live',playback);
  await run('switchView("library",{history:false,transition:false})');
  await until('document.activeElement===lf.hits()[2]');
  check('return to selected match', await run('lf.field.value==="橙色罗盘"'));
  await key('ArrowUp');
  await until('document.activeElement===lf.hits()[1]');
  await run('lf.seeks.length=0');
  await key('Enter');
  await until('state.activeView==="player" && !audio.seeking && lf.seeks.length>0');
  const seek = await run('lf.seeks[0]');
  check('keyboard re-seek first occurrence of current recording', seek.id==='live' && seek.t>=1.30 && seek.t<1.80,seek);
  await run('switchView("library",{history:false,transition:false})');
  await until('document.activeElement===lf.hits()[1]');
  phase = 'invalidate';
  await run('ripple.cacheSet("offline","manual-lyric:live",{lrc:"[00:03] [00:07]新刻度"})');
  await until('!lf.hits().some(b=>b.dataset.trackId==="live") && lf.hits().length>0');
  check('only changed record re-read', report.batches.filter(b=>b.phase==='invalidate').reduce((s,b)=>s+b.size,0)===1, await run('lf.hits().length'));
  await search('新刻度');
  await until('lf.hits().length===2');
  await click('[data-lyric-context="1"]');
  await until('lf.results.classList.contains("is-reading")');
  await run('lf.seeks.length=0');
  await click('[data-lyric-play="1"]');
  await until('state.activeView==="player" && !audio.seeking && lf.seeks.length>0');
  const second = await run('lf.seeks[0]');
  check('context link jumps to second spaced timestamp with offset', second.id==='live' && second.t>=7.18 && second.t<7.65,second);
  await run('switchView("library",{history:false,transition:false})');
  await until('document.activeElement.dataset.lyricContext==="1"');
  check('context action restores the exact entry', await run('lf.hits()[1].dataset.line==="1"'));
  await run('ripple.cacheDelete("offline","manual-lyric:live")');
  await until('!lf.hits().length && !lf.results.hasAttribute("aria-busy") && !lf.summary().includes("正在查找")');
  check('deleting the record removes the match', await run('!lf.hits().length && state.current===1 && !audio.paused'));
  await click('#libraryLyricBack');
  check('ordinary song search preserved', await run('!$("#librarySearch").hidden && $("#librarySearch").value==="夜航" && localStorage.getItem("ripple-search-library")===lf.ordinary'));
  check('network, permissions and renderer exceptions', !report.network.length && !report.errors.length && !report.permissions.length);
}
app.whenReady().then(boot).then(flow).catch(e => {
  console.error(e);
  report.errors.push(String(e.stack || e));
}).finally(async () => {
  report.phase = phase;
  report.pass = !report.errors.length && !report.network.length && report.checks.every(c=>c.pass);
  if (!report.pass && wc && !wc.isDestroyed()) await snap('failure').catch(()=>{});
  save('report.json', JSON.stringify(report,null,2));
  if (report.errors.length) console.error(report.errors);
  offline.dispose(); provider.dispose(); service.disposeCaches();
  win?.destroy();
  app.exit(report.pass ? 0 : 1);
});

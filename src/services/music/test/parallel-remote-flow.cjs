'use strict';
// Run with node. Use the real renderer, preload, remote server and handset.
// Desktop services outside the remote flow stay in memory. No system integration.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const root = path.resolve(__dirname, '../../../..');
const scratch = path.join(root, 'work/parallel-remote-79/integration');
if (!process.versions.electron) {
  fs.mkdirSync(scratch, { recursive: true });
  const dir = fs.mkdtempSync(path.join(scratch, 'flow-'));
  const env = { ...process.env, TEMP: dir, TMP: dir, TMPDIR: dir, APPDATA: dir, LOCALAPPDATA: dir };
  delete env.ELECTRON_RUN_AS_NODE;
  console.log('Evidence', dir);
  const child = spawnSync(require('electron'), [__filename, '--user-data-dir=' + dir,
    '--disable-background-networking', '--mute-audio', '--force-device-scale-factor=1',
    '--no-proxy-server', '--disable-renderer-backgrounding'], {
    env, cwd: root, stdio: 'inherit', timeout: 155000, windowsHide: true
  });
  if (child.error) throw child.error;
  if (child.status!==0) console.error('Flow process',child.status,child.signal);
  process.exit(child.status ?? 1);
}

const { app, BrowserWindow, session, ipcMain } = require('electron');
const { createRemoteControlServer } = require('../../../remote-control-server');
const { canSeek } = require('../../../playback-command-core');
const out = app.commandLine.getSwitchValue('user-data-dir');
assert.equal(path.dirname(out), scratch);
assert.equal(process.env.TEMP, out);
assert(app.commandLine.hasSwitch('mute-audio'));
app.disableHardwareAcceleration();
app.setPath('userData', out);
app.setPath('sessionData', out);
const report = { checks: [], screens: {}, commands: [], blocked: 0, errors: [] };
let host, phone, control, allowedOrigin, localSnapshot;
const js = (w, code) => w.webContents.executeJavaScript(typeof code === 'string' ? code : '(' + code + ')()');
const desktop = code => js(host, code);
const mobile = code => js(phone, code);
const send = (w, method, params) => w.webContents.debugger.sendCommand(method, params);
const exists = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
const clean = message => String(message).replace(/tk=[^&\s"']+/ig, '[link]');
function check(name, value, data) {
  assert.ok(value, name);
  report.checks.push({ name, data });
  console.log('[pass]', name, data ? JSON.stringify(data) : '');
}
async function until(label, read, ms = 6500) {
  const deadline = Date.now() + ms;
  do {
    if (await read()) return;
    await wait(32);
  } while (Date.now() < deadline);
  throw new Error('Timeout waiting for ' + label);
}
const visible = (code, ms) => until(code, () => mobile(code), ms);
function createWindow(isDesktop) {
  const part = session.fromPartition(isDesktop ? 'remote-desktop' : 'remote-phone');
  part.setPermissionCheckHandler(() => false);
  part.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  part.webRequest.onBeforeRequest({ urls: ['http://*/*','https://*/*','ws://*/*','wss://*/*'] }, (req, cb) => {
    const cancel = isDesktop || !allowedOrigin || new URL(req.url).origin !== allowedOrigin;
    if (cancel) report.blocked++;
    cb({ cancel });
  });
  const win = new BrowserWindow({ show: false, frame: false, skipTaskbar: true,
    width: isDesktop ? 1480 : 390, height: isDesktop ? 860 : 844,
    webPreferences: { session: part, backgroundThrottling: false,
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      ...(isDesktop && { preload: path.join(root, 'src/preload.js') }) }
  });
  const wc = win.webContents;
  wc.setAudioMuted(true);
  win.setOpacity(0);
  win.setIgnoreMouseEvents(true);
  win.showInactive();
  wc.on('console-message', ({message, lineNumber}) => {
    if (/Uncaught|SyntaxError|ReferenceError|TypeError/.test(message)) {
      report.errors.push([isDesktop ? 'desktop' : 'mobile', lineNumber, clean(message)]);
    }
  });
  wc.debugger.attach('1.3');
  return win;
}

function useLocalServices() {
  control = createRemoteControlServer({
    configPath: path.join(out, 'control.json'), pagePath: path.join(root, 'src/remote-page.html'),
    loopbackOnly: true,
    onCommand(command) {
      if (command.action === 'seek' && !canSeek(command, localSnapshot)) return false;
      report.commands.push(command.action);
      host.webContents.send('playback:command', command);
      return true;
    },
    onPick(key) {
      report.commands.push('pick');
      host.webContents.send('remoteControl:pick', key);
      return true;
    }
  });
  ipcMain.on('remoteControl:state', (event, snapshot) => {
    assert.equal(event.sender, host.webContents);
    const { share, ...local } = snapshot;
    localSnapshot = local;
    if (control.enabled) control.setSnapshot(snapshot);
  });
  const channels = fs.readFileSync(path.join(root, 'src/preload.js'), 'utf8')
    .matchAll(/ipcRenderer\.invoke\('([^']+)'/g);
  for (const channel of new Set([...channels].map(m => m[1]))) {
    ipcMain.handle(channel, async (event, data, key) => {
      assert.equal(event.sender, host.webContents);
      switch (channel) {
        case 'remoteControl:status': await control.ready(); return control.status();
        case 'remoteControl:enable': await control.start(); return control.status();
        case 'remoteControl:disable': await control.stop(); return control.status();
        case 'app:version': return 'test';
        case 'app:launchContext': return {showWelcome:false};
        case 'library:read': return {found:false};
        case 'library:lyrics': return [];
        case 'match:get': return null;
        case 'cache:get': return String(key).startsWith('local-match:') ? {pure:true} : null;
        case 'room:mic': throw new Error('No microphone in this test');
        default: return {};
      }
    });
  }
}

// 204 seconds of local, silent PCM. No user paths or online sources.
function fixture() {
  const hz = 8000, length = hz * 204 * 2;
  const data = new DataView(new ArrayBuffer(44 + length));
  for (const [at, word] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
    Array.from(word, (c, i) => data.setUint8(at + i, c.charCodeAt(0)));
  }
  for (const [at,n] of [[4,length+36],[16,16],[24,hz],[28,hz*2],[40,length]]) data.setUint32(at,n,true);
  for (const [at,n] of [[20,1],[22,1],[32,2],[34,16]]) data.setUint16(at,n,true);
  const wav = new Blob([data.buffer], {type:'audio/wav'});
  state.tracks = ['向海的列车','回声之岛','远处灯塔'].map((title, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0,0,0,320);
    g.addColorStop(0, ['#1e5361','#9f4831','#5f5892'][i]);
    g.addColorStop(.68,'#ecbd86');
    g.addColorStop(1,'#143d50');
    ctx.fillStyle = g;
    ctx.fillRect(0,0,320,320);
    ctx.fillStyle = '#ffeabd';
    ctx.beginPath(); ctx.arc(196,152,52,0,2*Math.PI); ctx.fill();
    for (let k=0; k<14; k++) {
      ctx.fillStyle = k%2 ? '#133948' : '#275867';
      ctx.beginPath();
      for(let x=0;x<=320;x++) ctx.lineTo(x,198+9*k+Math.sin(x/39+2*k)*9);
      ctx.lineTo(320,320); ctx.lineTo(0,320); ctx.fill();
    }
    return {id:'local-fixture-'+i, lyricSongId:'synthetic', url:URL.createObjectURL(wav), title, duration:204,
      artist:'听潮实验室', album:'窗外很蓝', coverUrl:canvas.toDataURL('image/jpeg')};
  });
  invalidateLibraryRows();
  selectTrack(0, false);
  state.autoHide = false;
  state.material = 'liquid';
  Appearance.set('light');
  setVolume(38);
  replacePlayQueue([1,2,1].map((i,n) => ({trackId:state.tracks[i].id,queueEntryId:'slot-'+n})));
  UiLayout.openDestination('tools:.remote-control-setting');
}
async function viewport(width,height) {
  await send(phone, 'Emulation.setDeviceMetricsOverride', {mobile:true,width,height,deviceScaleFactor:1});
  await send(phone, 'Emulation.setTouchEmulationEnabled', {enabled:true, maxTouchPoints:1});
  await wait(170);
  assert.deepEqual(await mobile('[innerWidth,innerHeight]'), [width,height]);
}
async function captureGrants() {
  // The share link and QR code begin below this rectangle. Exclude both.
  const area = await desktop(() => {
    const card = document.querySelector('.remote-control-setting').getBoundingClientRect();
    const edge = document.querySelector('#remoteShare').getBoundingClientRect().top;
    const x = Math.max(0,Math.ceil(card.left)), y = Math.max(0,Math.ceil(card.top));
    return {x,y,width:Math.floor(Math.min(innerWidth,card.right))-x,
      height:Math.floor(Math.min(edge,innerHeight))-y};
  });
  assert(area.height > 0 && area.width > 0);
  const frame = await host.webContents.capturePage(area);
  fs.writeFileSync(path.join(out,'desktop.png'),frame.toPNG());
}
async function screenshot(name) {
  await wait(240);
  const {data} = await send(phone,'Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(data,'base64'));
  report.screens[name] = await mobile(() => ({
    width:innerWidth, height:innerHeight, doc:document.documentElement.scrollHeight,
    overflow:document.documentElement.scrollWidth-innerWidth,
    controls:['seek','toggle','volume','mute'].map(id=>{
      const r=document.getElementById(id).getBoundingClientRect();
      return {id,top:r.top,height:r.height};
    })
  }));
  return report.screens[name];
}
async function point(win, selector, fraction=.5) {
  const el=exists(selector);
  await js(win, el+'.scrollIntoView({block:"nearest",behavior:"instant"})');
  await wait(100);
  const p = await js(win, '(()=>{const el='+el+',r=el.getBoundingClientRect(),x=r.x+r.width*'+fraction+
    ',y=r.y+r.height/2,over=document.elementFromPoint(x,y);return {x,y,over:over?.id||over?.className,hit:!el.matches(":disabled")&&el.contains(over)}})()');
  assert(p.hit, 'Unreachable '+selector+' '+JSON.stringify(p));
  return {x:p.x,y:p.y};
}
async function click(selector) {
  const p = await point(host,selector);
  for (const type of ['mouseMoved','mousePressed','mouseReleased']) {
    await send(host, 'Input.dispatchMouseEvent', {...p,type,button:type==='mouseMoved'?'none':'left',clickCount:1});
  }
  await wait(290);
}
async function touch(type, pt) {
  await send(phone,'Input.dispatchTouchEvent',{type,touchPoints:pt?[{...pt,id:1}]:[]});
  await wait(50);
}
async function tap(selector) {
  await touch('touchStart',await point(phone,selector));
  await touch('touchEnd');
}
async function drag(selector, end, beforeRelease) {
  const from = await point(phone,selector,.18), to = await point(phone,selector,end);
  await touch('touchStart',from);
  for (let i=1; i<=5; i++) await touch('touchMove',{x:from.x+(to.x-from.x)*i/5,y:from.y});
  await beforeRelease?.();
  await touch('touchEnd');
}
function currentLink() {
  const u = new URL(control.status().url);
  assert.equal(u.hostname, '127.0.0.1');
  assert.equal(u.protocol, 'http:');
  return u;
}
async function api(u, body, token=u.hash.slice(4)) {
  assert.equal(u.origin, allowedOrigin);
  const res = await fetch(u.origin + (body?'/api/cmd':'/api/state')+'?tk='+encodeURIComponent(token),
    {signal:AbortSignal.timeout(3000),...(body && {method:'POST',body:JSON.stringify(body)})});
  return {status:res.status, data:await res.json()};
}
const shared = async () => (await api(currentLink())).data;
const cleanPhone = () => mobile(() => !document.querySelector('#tracks').childElementCount &&
  !document.querySelector('#line').textContent && !document.querySelector('#art').hasAttribute('src') &&
  !document.querySelector('#artist').textContent && document.querySelector('#seek').disabled &&
  !document.body.style.getPropertyValue('--album-key'));

async function run() {
  useLocalServices();
  host = createWindow(true);
  await host.loadFile(path.join(root, 'src/index.html'));
  host.webContents.send('window:firstShow');
  await until('boot', () => desktop("!!window.RemoteControlUI && !document.body.classList.contains('app-booting')"), 15000);
  await desktop('EntryMotion.finished.then(()=>true)');
  await desktop(fixture);
  await until('fixture ready', () => desktop("audio.readyState>=2 && state.lyricEmptyReason==='pure'"));
  await desktop("MusicSpace.seek(48);setLyrics([{text:'白帆从清晨出发',t:0},{text:'海风吹过站台',t:110}]);RemoteControlUI.push(true)");
  await wait(500);
  check('permissions disabled before enabling', await desktop("document.querySelector('#allowQueue').matches(':disabled')"));
  await click('#remoteToggle');
  await until('listening', () => control.enabled);
  const link = currentLink();
  allowedOrigin = link.origin;
  await until('desktop snapshot', async () => (await shared()).title==='向海的列车');
  const initial = await shared();
  const defaultPayload = snap => ['share','cover','lyric','queue','art','artFallback','sessionId'].every(k => !(k in snap));
  check('default sends no optional content', defaultPayload(initial) && !!initial.selection &&
    await desktop("!!document.querySelector('#remoteQr svg')"));
  phone = createWindow(false);
  await phone.loadURL(link.href);
  await viewport(390,844);
  await visible("document.querySelector('#title').textContent==='向海的列车' && !document.querySelector('#seek').disabled");
  await screenshot('connected');
  await until('online status', () => desktop("/1/.test(document.querySelector('#remoteStatus').textContent)"));
  check('one active page', control.status().clients===1, await desktop("document.querySelector('#remoteStatus').textContent"));
  await click('#allowCover');
  await visible("document.querySelector('#art').naturalWidth>0");
  const coverOnly = await shared();
  check('cover only', !!coverOnly.cover && !('lyric' in coverOnly || 'queue' in coverOnly));
  await click('#allowLyrics');
  await click('#allowQueue');
  await visible("document.querySelector('#line').textContent==='白帆从清晨出发' && document.querySelector('#tracks').childElementCount===3");
  const full = await shared();
  check('three distinct queue entries without local keys', new Set(full.queue.map(t=>t.key)).size===3 &&
    full.queue.every(t=>Object.keys(t).sort().join()==='artist,key,title') &&
    !JSON.stringify(full).includes('local-fixture-'));
  await captureGrants();
  await screenshot('track');
  await mobile("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))");
  await until('page detached',()=>control.status().clients===0);
  check('background page cleared and unsubscribed',await cleanPhone());
  await mobile("dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))");
  await visible("document.querySelector('#art').naturalWidth>0 && document.querySelector('#tracks').childElementCount===3");
  check('foreground resubscribes and reads current grants',control.status().clients===1);
  await tap('#queue summary');
  await visible("document.querySelector('#queue').open");
  await screenshot('sharing');
  await tap('#queue summary');
  await wait(360);
  await click('#allowCover');
  await visible("!document.querySelector('#art').hasAttribute('src') && !!document.querySelector('#line').textContent");
  const noCover = await shared();
  check('withdrawing cover preserves queue and lyric', !noCover.cover && noCover.lyric===full.lyric &&
    !noCover.palette?.tint && noCover.queue[0].key===full.queue[0].key);
  await click('#allowCover');
  await click('#allowLyrics');
  await visible("document.querySelector('#art').naturalWidth>0 && !document.querySelector('#line').textContent");
  const noLine = await shared();
  check('withdrawing lyric preserves cover and queue', !('lyric' in noLine) && !!noLine.cover && noLine.queue[0].key===full.queue[0].key);
  await click('#allowLyrics');
  await visible("!!document.querySelector('#line').textContent");
  await drag('#seek',.72,async()=>{
    await desktop('setVolume(41)');
    await wait(200);
    check('seek preview survives desktop change', await mobile("Number(document.querySelector('#seek').value)>660"));
  });
  await until('seek command',()=>desktop('MusicSpace.clock()>134 && MusicSpace.clock()<162'));
  await visible("document.querySelector('#line').textContent==='海风吹过站台'");
  check('seek and lyric synchronized', report.commands.filter(c=>c==='seek').length===1,
    { seconds:Math.round(await desktop('MusicSpace.clock()')) });
  await drag('#volume',.65,async()=>{
    await desktop('MusicSpace.seek(64);RemoteControlUI.push(true)');
    await wait(200);
    check('volume preview survives desktop change', await mobile("Number(document.querySelector('#volume').value)>57"));
  });
  await until('volume command',()=>desktop('state.volume>=58 && state.volume<=75'));
  check('volume delivered once',report.commands.filter(c=>c==='volume').length===1,{volume:await desktop('state.volume')});
  await tap('#mute');
  await until('mute',()=>desktop('state.muted'));
  await visible("document.querySelector('#mute').getAttribute('aria-pressed')==='true'");
  await tap('#mute');
  await until('unmute',()=>desktop('!state.muted'));
  await tap('#toggle');
  await until('playing',()=>desktop('!audio.paused'));
  await visible("document.querySelector('#toggle').getAttribute('aria-pressed')==='true'");
  await tap('#toggle');
  await until('paused',()=>desktop('audio.paused'));
  check('mute, unmute, play and pause', report.commands.slice(-4).join()==='mute,mute,toggle,toggle');
  await tap('#queue summary');
  await wait(360);
  await tap('#tracks button:nth-child(2)');
  await visible("document.querySelector('#title').textContent==='远处灯塔'");
  check('phone picked exact queue slot',await desktop("state.current===2 && state.currentQueueEntryId==='slot-1'"));
  await tap('#next');
  await visible("document.querySelector('#title').textContent==='回声之岛'");
  await tap('#prev');
  await visible("document.querySelector('#title').textContent==='向海的列车'");
  check('next and previous update phone',await desktop('state.current===0'));
  await until('media ready after previous',()=>desktop('audio.readyState>=2 && MusicSpace.duration()>0'));
  await visible("!document.querySelector('#seek').disabled && document.querySelector('#art').naturalWidth>0");
  const previous = await shared();
  await drag('#seek',.8,async()=>{
    await desktop('selectTrack(1,false,{startFromBeginning:true})');
    await visible("document.querySelector('#title').textContent==='回声之岛'");
  });
  await wait(220);
  check('track switch cancels stale seek', report.commands.filter(c=>c==='seek').length===1 &&
    (await api(link,{action:'seek',value:120,selection:previous.selection})).status===409 &&
    await desktop('MusicSpace.clock()<1'));
  await until('new track loaded',()=>desktop("audio.readyState>=2 && state.lyricEmptyReason==='pure'"));
  await click('#allowCover');
  await viewport(320,568);
  await desktop(()=>{
    MusicSpace.seek(48);
    setVolume(38);
    state.tracks[1].title='向海的列车 · 特别演出版'.repeat(6);
    setLyrics([{t:0,text:'微风推着白帆去往银色海岸'.repeat(40)}]);
    RemoteControlUI.push(true);
  });
  await visible("document.querySelector('#line').textContent.length===480 && !document.querySelector('#art').hasAttribute('src')");
  await mobile("document.querySelector('#queue').open=false;scrollTo(0,0)");
  const narrow = await screenshot('narrow');
  const fits = m => m.overflow<=0 && m.controls.every(b=>b.top>=0 && b.top+b.height<=m.height && b.height>=44);
  check('320x568 long content, reachable targets',fits(narrow),narrow);
  await click('#allowCover');
  await visible("document.querySelector('#art').naturalWidth>0");
  const narrowCover = await screenshot('narrow-cover');
  check('320x568 long content with cover', fits(narrowCover),narrowCover);
  await viewport(667,375);
  const landscape = await screenshot('landscape');
  check('667x375 landscape controls',fits(landscape),landscape);
  await viewport(390,844);
  await desktop(()=>{
    state.tracks[1].title='回声之岛';
    setLyrics([{t:0,text:'码头的灯在风里摇晃'}]);
    replacePlayQueue([{trackId:state.tracks[0].id,queueEntryId:'slot-new'}]);
    RemoteControlUI.push(true);
  });
  await visible("document.querySelector('#title').textContent==='回声之岛' && document.querySelector('#tracks button strong')?.textContent==='向海的列车'");
  const pick = {action:'pick',value:(await shared()).queue[0].key};
  await click('#allowQueue');
  await visible("!document.querySelector('#tracks').children.length && document.querySelector('#queue').hidden");
  check('withdraw queue from phone and API',!('queue' in await shared()) &&
    (await api(link,pick)).status===403 && await desktop('state.current===1'));
  await click('#allowQueue');
  await visible("document.querySelector('#tracks').children.length===1");
  check('renewed queue denies old keys', (await api(link,pick)).status===403);
  const renewed = await shared();
  await desktop('ExperienceTools.setPrivate(true,false)');
  await visible("document.querySelector('#title').textContent==='私密听歌'");
  const hidden = await shared();
  check('private hides all metadata and controls sharing',
    hidden.private && Object.keys(hidden).sort().join()==='muted,playing,private,volume' && await cleanPhone() &&
    await desktop("document.querySelector('#allowQueue').matches(':disabled')"),Object.keys(hidden).sort());
  check('private denies queue and seek', (await api(link,{action:'pick',value:renewed.queue[0].key})).status===403 &&
    (await api(link,{action:'seek',value:10,selection:renewed.selection})).status===409);
  await tap('#mute');
  await until('private mute',()=>desktop('state.muted'));
  await visible("document.querySelector('#mute').getAttribute('aria-pressed')==='true'");
  await screenshot('private');
  await desktop('ExperienceTools.setPrivate(false,false)');
  await visible("document.querySelector('#title').textContent==='回声之岛' && document.querySelector('#tracks').children.length===1");
  check('same session resumes with fresh selection', (await shared()).selection!==renewed.selection &&
    (await api(link,{action:'pick',value:renewed.queue[0].key})).status===403);
  await click('#remoteToggle');
  await visible("document.querySelector('#title').textContent==='遥控已断开'");
  check('desktop disconnect clears both ends',!control.enabled && await cleanPhone() &&
    await mobile("document.querySelector('#next').disabled && document.querySelector('#volume').disabled") &&
    await desktop("!document.querySelector('#remoteUrl').textContent && !document.querySelector('#remoteQr').children.length"));
  await screenshot('closed');
  await click('#remoteToggle');
  await until('reopened',()=>control.enabled);
  const fresh=currentLink();
  allowedOrigin=fresh.origin;
  await until('new snapshot',async()=>(await shared()).title==='回声之岛');
  check('old link denied after restart', link.hash!==fresh.hash &&
    (await api(fresh,null,link.hash.slice(4))).status===403 &&
    (await api(fresh,{action:'toggle'},link.hash.slice(4))).status===403);
  const expired = new URL(fresh.href);
  expired.hash = link.hash;
  await phone.loadURL(expired.href);
  await visible("document.querySelector('#title').textContent==='遥控已断开'");
  check('expired link leaves no control', await cleanPhone() && await mobile("document.querySelector('#toggle').disabled"));
  // This navigation changes only the fragment. Chromium may reuse the
  // existing document, so check for a new subscription before reading it.
  await phone.loadURL(fresh.href);
  await until('new link in the same tab',()=>control.status().clients===1);
  await visible("document.querySelector('#title').textContent==='回声之岛'");
  check('fresh pairing on the same origin replaces expired link', await mobile("!document.querySelector('#toggle').disabled"));
  check('new session starts with no grants', defaultPayload(await shared()) &&
    await desktop("!document.querySelector('#remoteAccess :checked')") &&
    await mobile("!document.querySelector('#tracks').children.length && !document.querySelector('#line').textContent && !document.querySelector('#art').hasAttribute('src')"));
  await screenshot('reconnected');
  await mobile("location.hash=''");
  await until('no pairing on incomplete link',()=>control.status().clients===0);
  await visible("document.querySelector('#toggle').disabled");
  check('removing pairing clears content and controls',await cleanPhone());
  await phone.loadURL(fresh.href);
  await until('paired after incomplete link',()=>control.status().clients===1);
  await visible("document.querySelector('#title').textContent==='回声之岛'");
  await click('#remoteToggle');
  await visible("document.querySelector('#title').textContent==='遥控已断开'");
  check('no renderer exceptions or blocked external requests',!report.errors.length && !report.blocked);
}
app.whenReady().then(async () => {
  let code=0;
  try { await run(); }
  catch (e) {
    code=1;
    report.failure=clean(e.stack);
    console.error(report.failure, report.errors);
    if(host && !host.isDestroyed()) console.error('Desktop state',await desktop(
      "[state.current, state.lyrics.length,state.lyricEmptyReason,lyricIndexAt(MusicSpace.clock()),state.playQueue.length,Array.from(document.querySelectorAll('#remoteAccess :checked'),el=>el.id)]"));
    if(phone && !phone.isDestroyed()) console.error('Phone state',await mobile(
      "[document.getElementById('remoteState')?.textContent,document.getElementById('line')?.textContent.length,document.getElementById('tracks')?.children.length]"));
    if (phone && !phone.isDestroyed()) {
      const frame=await phone.webContents.capturePage();
      fs.writeFileSync(path.join(out,'failed-phone.png'),frame.toPNG());
    }
  } finally {
    phone?.destroy();
    host?.destroy();
    await control?.stop();
    fs.writeFileSync(path.join(out,'flow.json'),JSON.stringify(report,null,2));
    app.exit(code);
  }
}).catch(error=>{console.error(clean(error.stack));app.exit(1);});

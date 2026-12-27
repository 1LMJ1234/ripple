'use strict';
// node src/services/music/test/parallel-workshop-flow.cjs [wide|small|max|zoom] [probe]
// The real renderer, modal dialogs, seek control, switch guard and IPC store.
// Only the clock and transport are simulated. Neither track has a media URL.
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {setTimeout: wait} = require('node:timers/promises');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../..');
const [size = 'wide', mode] = process.argv.slice(2);
const [width, height, scale] = {wide:[1480,860,1],small:[820,620,1.5],max:[2560,1368,1],zoom:[820,620,2]}[size];
const base = path.join(root, 'work/parallel-workshop-79/flow');
fs.mkdirSync(base, {recursive:true});
const dir = fs.mkdtempSync(path.join(base, size + '-'));
console.log(dir);
const env = {...process.env, TEMP:dir, TMP:dir, TMPDIR:dir, APPDATA:dir, LOCALAPPDATA:dir};
for (const key in env) if (/^(?:RIPPLE_|ELECTRON_RUN_AS_NODE)/.test(key)) delete env[key];
Object.assign(env, {RIPPLE_NATIVE_QA:'background', RIPPLE_SKIP_GUIDE:'1',
  RIPPLE_CAPTURE_WIDTH:String(width), RIPPLE_CAPTURE_HEIGHT:String(height)});
const child = spawn(require('electron'), [root, '--user-data-dir=' + path.join(dir, 'profile'),
  '--remote-debugging-port=0','--mute-audio','--disable-background-networking',
  '--disable-renderer-backgrounding','--disable-background-timer-throttling',
  '--disable-features=CalculateNativeWinOcclusion,HardwareMediaKeyHandling',
  '--force-device-scale-factor=' + scale], {env,cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe']});
let port, ws, seq = 0;
const pending = new Map();
const report = {size,checks:[],errors:[],images:[]};
child.stderr.on('data', data => {port ||= /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(data)?.[1]});
const deadline = setTimeout(() => {child.kill(); throw Error('Electron test timed out');}, 120000);
async function until(test, label, limit = 6000) {
  for (const end = Date.now() + limit; Date.now() < end; ) {
    if (child.exitCode != null) throw Error('Early exit at ' + label);
    const result = await test();
    if (result) return result;
    await wait(60);
  }
  throw Error('Timeout at ' + label);
}
function call(method,params = {}) {
  return new Promise((resolve,reject) => {
    const id = ++seq;
    pending.set(id,{resolve,reject});
    ws.send(JSON.stringify({id,method,params}));
  });
}
async function evaluate(expression) {
  const result = await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
const run = (fn,...args) => evaluate('(' + fn + ')(...' + JSON.stringify(args) + ')');
async function check(label, expression) {
  const value = await evaluate(expression);
  assert.ok(value,label);
  report.checks.push(label);
}
async function connect() {
  const target = await until(async () => {
    if (!port) return;
    const list = await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json()).catch(()=>[]);
    return list.find(page=>page.type==='page' && page.url.endsWith('/src/index.html'));
  },'window',30000);
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject) => {ws.onopen=resolve;ws.onerror=reject});
  ws.onclose = () => {for (const p of pending.values()) p.reject(Error('Window closed'));pending.clear()};
  ws.onmessage = ({data}) => {
    const {id,method,params,result,error} = JSON.parse(data);
    if (method==='Runtime.exceptionThrown') report.errors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if(error) p.reject(Error(error.message)); else p.resolve(result);
  };
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['http://*','https://*']});
  await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  await until(()=>evaluate('document.readyState==="complete"&&!document.body.classList.contains("app-booting")&&window.ListeningStudio?.ready'),'boot',30000);
  report.viewport = await run(async dir => {
    if(state.tracks.length) throw Error('Expected empty test library');
    Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});
    closePanel();closeTrackDetail();switchView('player',{transition:false});
    state.autoHide = state.autoRotate = false;
    state.tracks = ['折纸观察','纸面刻度'].map((title,i)=>({
      id:'workshop-qa-'+i,title,artist:'离线校对',duration:120,path:dir+'/mock-'+i
    }));
    window.lab = {now:0,length:120,seeks:[],plays:0,
      draft:()=>LyricWorkshopCore.key(state.tracks[0].id),
      formal:()=>ripple.cacheGet('offline','manual-lyric:'+state.tracks[0].id),
      cursor:()=>document.querySelector('.lyric-editor-line.cursor')?.dataset.index,
      cue:()=>document.querySelector('.lyric-editor-line[aria-current="time"]')?.dataset.index};
    MusicSpace.clock = ()=>lab.now;
    MusicSpace.duration = ()=>lab.length;
    MusicSpace.seek = n=>{
      if (!lab.length || !Number.isFinite(n)) return false;
      lab.now = Math.max(0,Math.min(n,lab.length));lab.seeks.push(lab.now);return true;
    };
    runTransportControl = action=>{
      if (action!=='play') throw Error(action);
      lab.plays++;state.playbackWanted = !state.playbackWanted;
    };
    selectTrack(0,false);
    await ListeningDesign.go('lyrics');
    return [innerWidth,innerHeight,devicePixelRatio,document.hidden];
  },dir);
  assert.equal(report.viewport[2],scale);
  assert.equal(report.viewport[3],false);
  await wait(600);
}
async function snap(name) {
  await wait(130);
  const {data} = await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(data,'base64'));
  report.images.push(name+'.png');
}
async function point(selector,fraction=.5) {
  return until(()=>run((s,f)=>{
    const el = document.querySelector(s);
    if (!el || el.disabled) return null;
    el.scrollIntoView({block:'nearest',behavior:'instant'});
    const b = el.getBoundingClientRect(),x=b.left+b.width*f,y=b.top+b.height/2;
    return b.width && b.height && el.contains(document.elementFromPoint(x,y)) ? {x,y}:null;
  },selector,fraction),selector);
}
async function mouse(type,pos) {
  await call('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...pos});
}
async function click(selector) {
  const pos = await point(selector);
  await mouse('mousePressed',pos);await mouse('mouseReleased',pos);
  await wait(105);
}
async function key(key,code,windowsVirtualKeyCode,modifiers=0) {
  for (const type of ['keyDown','keyUp']) {
    await call('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode,modifiers});
  }
  await wait(100);
}
const esc = ()=>key('Escape','Escape',27);
const stamp = ()=>key(' ','Space',32);
const undo = ()=>key('z','KeyZ',90,2);
const redo = ()=>key('y','KeyY',89,2);
const open = ()=>click('#lyricEditorOpen');
async function typeText(text) {
  await click('#lyricEditorText');
  await key('a','KeyA',65,2);
  await call('Input.insertText',{text});
  await wait(90);
  assert.equal(await evaluate('lyricEditorText.value=== ' + JSON.stringify(text)),true);
}
const timed = Array.from({length:36},(_,i)=>'[00:'+String(i+1).padStart(2,'0')+'.125]'+
  ['记录第一个转角','把纸面轻轻翻到背面','寻找两条折痕的交点','沿着标记对齐边缘'][i%4]+' · '+(i+1)).join('\n');
async function probe() {
  await open();
  await typeText(timed);
  await click('#lyricEditorParse');
  await click('#workshopPlay');
  await evaluate('lab.now=28.125');
  await wait(400);
  report.follow = await run(()=>({clock:lyricEditorClock.textContent,current:lab.cue() ?? null,
    cursor:lab.cursor(),top:lyricEditorLines.scrollTop}));
  await snap('follow');
  await click('#workshopPlay');
  await stamp();await undo();await redo();
  report.afterRedo = await evaluate('lyricEditorLines.firstChild.firstChild.textContent');
  await esc();
  await click('#draftDiscard');
  await open();
  await typeText('[00:10.100]<00:10.100>折<00:10.500><00:10.550>线<00:10.800>');
  await click('#lyricEditorParse');
  await evaluate('lab.now=1.1');
  await stamp();
  await click('#lyricEditorSave');
  report.cached = await evaluate('lab.formal().then(v=>v.lrc)');
  console.log(report.follow,report.afterRedo,report.cached);
}
async function main() {
  await connect();
  if (mode==='probe') await probe(); else await flow();
  assert.deepEqual(report.errors,[]);
  report.ok = true;
}
main().catch(async error=>{
  report.failure = error.stack;
  process.exitCode = 1;
  console.error(error);
  if (ws?.readyState===1) await snap('failure').catch(()=>{});
}).finally(async ()=>{
  fs.writeFileSync(path.join(dir,'result.json'),JSON.stringify(report,null,2));
  console.log(report.viewport, report.checks.length,'checks',report.errors,report.ok);
  if (ws?.readyState===1) {
    ws.send(JSON.stringify({id:++seq,method:'Runtime.evaluate',params:{expression:"ripple.windowAction('close')"}}));
    ws.close();
  }
  clearTimeout(deadline);
  child.stderr.destroy();
  if (child.exitCode===null) setTimeout(()=>{if(child.exitCode===null)child.kill()},4500).unref();
});

async function revisions() {
  await open();
  await check('New text editor receives focus', 'document.activeElement===lyricEditorText');
  await typeText('纸面留下一道折痕\n指尖停在第二格\n第三次翻面');
  await click('#lyricEditorPlain');
  await click('[data-index="1"].lyric-editor-line .cue');
  await evaluate('lab.now=3.141');
  await click('#lyricEditorStamp');
  await click('[data-index="0"].lyric-editor-line .cue');
  await evaluate('lab.now=1.234');
  await stamp();
  await check('Out-of-order stamping skips previously timed row', 'lab.cursor()==="2" && lyricEditorLines.children[1].firstChild.textContent==="00:03.141"');
  await undo();
  await check('Undo restores pending first line', 'lab.cursor()==="0" && lyricEditorLines.firstChild.firstChild.disabled');
  await redo();
  await check('Redo keeps previous point and destination', 'lab.cursor()==="2" && lyricEditorLines.firstChild.firstChild.textContent==="00:01.234"');
  await click('#lyricEditorBackInput');
  await click('#lyricEditorPlain');
  await check('Resume preserves progress', 'lab.cursor()==="2"');
  await click('#lyricEditorSave');
  await check('Pending lines require approval','workshopExit.open && draftDiscard.hidden && draftWarning.textContent.includes("1 句未打点")');
  await esc();
  await check('Partial save cancelled', '!workshopExit.open && lyricEditorOverlay.open && !localStorage.getItem(lab.draft()) && document.activeElement===lyricEditorSave');
  await undo();
  await evaluate('ripple.windowAction("close")');
  await until(()=>evaluate('workshopExit.open'),'native close guard');
  await check('Window close offers all choices', '!draftDiscard.hidden && document.activeElement===draftContinue && draftSave.textContent==="保存草稿"');
  await click('#draftContinue');
  await check('Continue cancels the native close', 'lyricEditorOverlay.open && !workshopExit.open && lab.cursor()==="0"');
  // Repeated requests must never remove two identical queued tracks.
  await run(()=>{
    replacePlayQueue(['copy01','copy02'].map(queueEntryId=>({trackId:state.tracks[1].id,queueEntryId})));
    changeTrack(1,false);changeTrack(1,false);
  });
  await check('Switch held before dequeue', 'workshopExit.open && !localStorage.getItem(lab.draft()) && state.current===0 && state.playQueue.length===2');
  await snap('choice');
  await esc();
  await check('Escape cancels pending switch', 'lyricEditorOverlay.open && !workshopExit.open && state.current===0 && state.playQueue.length===2');
  await run(()=>{
    changeTrack(1,false);
    lab.write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,...args){
      if(key===lab.draft()) throw new DOMException('Simulated quota','QuotaExceededError');
      return lab.write.call(this,key,...args);
    };
  });
  await click('#draftSave');
  await check('Failed write holds pending selection and editor', 'workshopExit.open && draftWarning.textContent.includes("无法保存") && !localStorage.getItem(lab.draft()) && state.current===0 && state.playQueue.length===2');
  await snap('quota');
  await evaluate('Storage.prototype.setItem=lab.write;void 0');
  await click('#draftSave');
  await check('Retry consumes exactly one queue slot', '!lyricEditorOverlay.open && state.current===1 && state.currentQueueEntryId==="copy01" && state.playQueue.length===1 && state.playQueue[0].queueEntryId==="copy02"');
  const saved = await evaluate('JSON.parse(localStorage.getItem(lab.draft()))');
  report.draft = {song:await evaluate('state.current'),cursor:saved.cursor,times:saved.lines.map(l=>l.t),redo:saved.redo.length};
  assert.deepEqual(report.draft,{song:1,cursor:0,times:[null,3.141,null],redo:1});
  await check('No manual lyrics written', 'lab.formal().then(v=>!v?.lrc)');
  await open();
  await check('Song B does not see song A draft', 'workshopSaved.hidden && !lyricEditorText.value');
  await esc();
  await evaluate('selectTrack(0,false)');
  await wait(240);
  await open();
  await check('Draft reopens in place', '!workshopSaved.hidden && lab.cursor()==="0"');
  await key('Z','KeyZ',90,10);
  await check('Redo survives reopening, including Ctrl+Shift+Z', 'lab.cursor()==="2" && lyricEditorLines.firstChild.firstChild.textContent==="00:01.234"');
  await evaluate('lab.now=6.789');
  await stamp();
  await stamp();
  await check('Extra space cannot write a song', 'lyricEditorOverlay.open && !workshopExit.open && document.activeElement!==lyricEditorSave && lab.formal().then(v=>!v?.lrc)');
  await check('No silent change to stored draft', 'JSON.parse(localStorage.getItem(lab.draft())).lines[2].t===null');
  await snap('complete');
  await esc();
  await run(()=>{
    lab.remove=Storage.prototype.removeItem;
    Storage.prototype.removeItem=function(key){
      if(key===lab.draft()) throw new DOMException('Simulated denial','SecurityError');
      return lab.remove.call(this,key);
    };
  });
  await click('#draftDiscard');
  await check('Failed removal leaves draft and prompt open', 'workshopExit.open && draftWarning.textContent.includes("无法删除") && !!localStorage.getItem(lab.draft())');
  await evaluate('Storage.prototype.removeItem=lab.remove;void 0');
  await click('#draftDiscard');
  await check('Discard releases draft, rows and focus', '!lyricEditorOverlay.open && !localStorage.getItem(lab.draft()) && !lyricEditorLines.childElementCount && !lyricEditorText.value && document.activeElement===lyricEditorOpen');
}
async function listen() {
  await evaluate('lab.now=0;lab.length=0');
  await open();
  await check('Transport unavailable without duration', 'workshopSeek.disabled && workshopReplay.disabled');
  await typeText(timed);
  await evaluate('lab.length=120');
  await click('#lyricEditorParse');
  await click('#workshopPlay');
  await check('Preroll has no active cue', 'state.playbackWanted && !lab.cue() && lab.plays===1');
  await evaluate('lab.now=28.124');
  await until(()=>evaluate('lab.cue()==="26"'),'1ms before boundary');
  await evaluate('lab.now=28.125');
  await until(()=>evaluate('lab.cue()==="27"'),'28th cue');
  await wait(250);
  report.follow = await run(()=>{
    const list=lyricEditorLines.getBoundingClientRect();
    const rows=lyricEditorLines.querySelectorAll('[aria-current="time"]');
    const row=rows[0].getBoundingClientRect();
    return {clock:lyricEditorClock.textContent,current:lab.cue(),cursor:lab.cursor(),top:lyricEditorLines.scrollTop,
      count:rows.length,visible:row.top>=list.top-1 && row.bottom<=list.bottom+1};
  });
  assert.deepEqual([report.follow.current,report.follow.cursor,report.follow.count,report.follow.visible],['27','0',1,true]);
  await snap('follow');
  const where=await point('.lyric-editor-line[data-index="27"] .cue');
  await call('Input.dispatchMouseEvent',{type:'mouseWheel',...where,deltaX:0,deltaY:-700});
  await wait(340);
  const top = await evaluate('lyricEditorLines.scrollTop');
  assert.ok(top < report.follow.top);
  await evaluate('lab.now=33.125');
  await until(()=>evaluate('lab.cue()==="32"'),'manual scroll and playback');
  assert.equal(await evaluate('lyricEditorLines.scrollTop'),top);
  await evaluate('lab.now=28.125');
  await click('#workshopReplay');
  await check('Replay seeks three seconds without moving cursor', 'lab.now===25.125 && lab.cue()==="24" && lab.cursor()==="0"');
  await click('.lyric-editor-line[data-index="24"] .time');
  await check('Clicking a time selects and seeks', 'lab.now===25.125 && lab.cursor()==="24"');
  const start=await point('#workshopSeek',.16), end=await point('#workshopSeek',.25);
  await mouse('mousePressed',start);
  await esc();
  await mouse('mouseReleased',start);
  await check('Escape cancels drag, not the session', 'lab.seeks.length===2 && !workshopExit.open && lyricEditorOverlay.open && lab.now===25.125');
  await mouse('mousePressed',start);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...end});
  await check('Scrub previews without committing', 'lab.seeks.length===2 && lyricEditorClock.textContent!=="00:25.125"');
  await mouse('mouseReleased',end);
  await until(()=>evaluate('lab.seeks.length===3 && Math.abs(lab.now-30)<3'),'scrub commit');
  await check('Playback index and edit cursor remain separate after scrub', 'Number(lab.cue())===Math.floor(lab.now-0.125)-1 && lab.cursor()==="24"');
  report.seeks=await evaluate('lab.seeks');
  await click('#workshopPlay');
  await check('Playback paused','!state.playbackWanted && lab.plays===2');
  await esc();await click('#draftDiscard');
}
async function roundTrip() {
  await open();
  await typeText('[offset:+7]\n[10107,900](10107,400,0)折(10557,250,0)线\n[00:13.008]检查末端');
  await click('#lyricEditorParse');
  await check('Mixed YRC/LRC parsed with offset', 'lyricEditorLines.childElementCount===2 && lyricEditorLines.firstChild.firstChild.textContent==="00:10.100"');
  await evaluate('lab.now=1.1');
  await stamp();
  await click('#lyricEditorSave');
  await until(()=>evaluate('!lyricEditorOverlay.open && state.lyrics.length===2'),'formal save');
  report.cached = await evaluate('lab.formal().then(v=>v.lrc)');
  assert.equal(report.cached,'[00:01.100]<00:01.100>折<00:01.500><00:01.550>线<00:01.800>\n[00:13.001]检查末端');
  await check('IPC readback restores both word intervals', 'state.lyrics[0].words.length===2 && state.lyrics[0].words[1].startTime===1.55 && !localStorage.getItem(lab.draft())');
  await open();
  assert.equal(await evaluate('lyricEditorText.value'),report.cached);
  await esc();
  await check('No exit prompt after unedited reopen', '!workshopExit.open && !lyricEditorOverlay.open');
  await evaluate('localStorage.setItem(lab.draft(),"{")');
  await open();
  await check('Bad draft handled without replacing saved lyrics', '!workshopError.hidden && !lyricEditorText.value.includes("{") && workshopSaved.hidden');
  await typeText('[00:01.234]保留行\n漏掉时间');
  await click('#lyricEditorParse');
  await click('#lyricEditorSave');
  await check('Skipped lines require confirmation', 'workshopExit.open && draftWarning.textContent.includes("1 行未解析")');
  await click('#draftContinue');
  await esc();await click('#draftDiscard');
  assert.equal(await evaluate('lab.formal().then(v=>v.lrc)'),report.cached);
  await check('Invalid original draft untouched', 'localStorage.getItem(lab.draft())==="{"');
}
async function flow() {
  await revisions();
  await listen();
  await roundTrip();
  if(size==='wide') await oversizedRecord();
  await open();
  await typeText('仅保留这一行\n这一行尚未打点');
  await click('#lyricEditorPlain');
  await evaluate('lab.now=5.678');
  await stamp();
  await esc();await click('#draftSave');
  assert.equal(await evaluate('lab.formal().then(v=>v.lrc)'),report.cached);
  await open();
  await click('#lyricEditorSave');
  await check('Partial save warns before removing restored draft', 'workshopExit.open && draftWarning.textContent.includes("草稿") && !!localStorage.getItem(lab.draft())');
  await snap('partial');
  await click('#draftSave');
  await until(()=>evaluate('!lyricEditorOverlay.open && state.lyrics.length===1'),'explicit partial save');
  report.partial = await evaluate('lab.formal().then(v=>v.lrc)');
  assert.equal(report.partial,'[00:05.678]仅保留这一行');
  await check('Explicit partial save removes only the current draft', '!localStorage.getItem(lab.draft()) && state.lyrics[0].text==="仅保留这一行"');
}
async function oversizedRecord() {
  await open();
  // The actual IPC handler refuses records over 1 MiB. Exercise it without
  // granting the renderer any extra access or touching real media.
  report.payloadBytes = await run(()=>{
    const text=Array.from({length:700},(_,i)=>'[00:01.125]'+('格纸'.repeat(255))+i).join('\n');
    lyricEditorText.value=text;
    lyricEditorText.dispatchEvent(new Event('input',{bubbles:true}));
    return new TextEncoder().encode(text).length;
  });
  assert.ok(report.payloadBytes>1024*1024);
  await click('#lyricEditorParse');
  await click('#lyricEditorSave');
  await until(()=>evaluate('!lyricEditorOverlay.hasAttribute("aria-busy") && !workshopError.hidden'),'large record refused',15000);
  await check('IPC refusal keeps all 700 cues editable', 'lyricEditorOverlay.open && !lyricEditorSync.inert && lyricEditorLines.childElementCount===700 && document.activeElement===lyricEditorSave && workshopError.textContent.includes("未保存")');
  await snap('limit');
  await esc();await click('#draftDiscard');
  assert.equal(await evaluate('lab.formal().then(v=>v.lrc)'),report.cached);
}

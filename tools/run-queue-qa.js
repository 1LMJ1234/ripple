'use strict';
// Real native window, CDP pointer/keyboard input, isolated profile. Candidate
// rows in the matching layout stress case are labelled synthetic UI fixtures.
const fs = require('node:fs'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const [file, output, size = 'common'] = process.argv.slice(2);
if (!file || !output) throw new Error('Usage: node tools/run-queue-qa.js EXE OUTPUT [common|small|wide|dpi2]');
const out = path.resolve(output), executable = path.resolve(file), root = path.resolve(__dirname, '..');
const conditions = { common: [1180,780,1.5], small: [820,620,1.5], wide: [1920,1080,1], dpi2: [1180,780,2] }[size];
if (!conditions) throw new Error('Unknown dimensions');
fs.mkdirSync(out, { recursive: true });
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const report = { ok: false, checks: [], screenshots: [], geometry: {}, conditions: { requested: conditions, native: true, pointerInput: true } };
let child, connection, timer, processLog = '';
async function port() { const s = net.createServer(); await new Promise(r=>s.listen(0,'127.0.0.1',r)); const p=s.address().port; await new Promise(r=>s.close(r)); return p; }
async function connect(endpoint) {
  for (let i=0;i<200;i++) {
    try {
      const pages=await (await fetch(`${endpoint}/json/list`,{signal:AbortSignal.timeout(800)})).json();
      const page=pages.find(p=>p.type==='page'&&p.url.endsWith('/src/index.html'));
      if (page) {
        const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
        let seq=0; const requests=new Map();
        ws.onmessage=e=>{const m=JSON.parse(e.data);const pending=requests.get(m.id);if(pending){requests.delete(m.id);m.error?pending.reject(Error(JSON.stringify(m.error))):pending.resolve(m.result);}};
        ws.onclose=()=>{for(const pending of requests.values())pending.reject(Error('Native inspector closed'));requests.clear();};
        return { ws, call: (method,params={})=>new Promise((resolve,reject)=>{const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));}) };
      }
    } catch {}
    await wait(100);
  }
  throw Error('Native UI inspection did not start');
}
const evaluate=async expression=>{
  const result=await connection.call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  return result.result.value;
};
const assert=(value,message)=>{if(!value)throw Error(message);report.checks.push(message);};
async function capture(name) {
  await connection.call('Page.bringToFront'); await wait(220);
  const result=await connection.call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  fs.writeFileSync(path.join(out,`${name}.png`),Buffer.from(result.data,'base64')); report.screenshots.push(`${name}.png`);
}
async function click(selector, text = null) {
  const target = `(() => {const nodes=[...document.querySelectorAll(${JSON.stringify(selector)})];const n=${text===null?'nodes[0]':`nodes.find(n=>n.textContent.trim()===${JSON.stringify(text)})`};if(!n)throw Error('Missing click target');n.scrollIntoView({block:'nearest',inline:'nearest'});const r=n.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;const hit=document.elementFromPoint(x,y);return {x,y,width:r.width,height:r.height,hit:!!hit&&(hit===n||n.contains(hit)),disabled:n.disabled};})()`;
  const point=await evaluate(target); assert(point.hit&&!point.disabled, `native pointer can reach ${text||selector}`);
  await connection.call('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});
  await connection.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1}); await wait(160);
}
async function escape() { await connection.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await connection.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait(400); }
async function geometry(name, selectors) {
  const active=await evaluate('[innerWidth,innerHeight,devicePixelRatio]');
  report.conditions.active=active;
  report.conditions.observed ||= [];
  if(!report.conditions.observed.some(value=>JSON.stringify(value)===JSON.stringify(active))) report.conditions.observed.push(active);
  const boxes=await evaluate(`(() => {const result={};for(const s of ${JSON.stringify(selectors)}){const n=document.querySelector(s);if(!n)continue;const r=n.getBoundingClientRect(),c=getComputedStyle(n);result[s]={x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,radius:c.borderTopLeftRadius,overflow:n.scrollWidth-n.clientWidth,marginTop:c.marginTop,position:c.position,translate:c.translate,transform:c.transform};}return result;})()`);
  report.geometry[name]=boxes;return boxes;
}
function inside(box) { const [w,h]=report.conditions.active||report.conditions.actual;return box.x>=-1&&box.y>=-1&&box.right<=w+1&&box.bottom<=h+1; }

async function waitFor(expression, message) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return;
    await wait(45);
  }
  throw Error(message);
}

async function enter() {
  const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
  await connection.call('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: '\r', unmodifiedText: '\r' });
  await connection.call('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
}

async function previewSlot(slotExpression) {
  await connection.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 4 });
  const point = await evaluate(`(() => {
    const id = (${slotExpression}).queueEntryId;
    for (const card of document.querySelectorAll('.queue-poster')) {
      if (card.dataset.entry !== id) continue;
      const bounds = card.getBoundingClientRect(), x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2;
      if (card.contains(document.elementFromPoint(x, y))) return { x, y, instance: card.dataset.instance };
    }
    return null;
  })()`);
  assert(point, 'a waiting queue slot has an interactive wall instance');
  await evaluate('window.__hoverBefore=MusicSpace.inspect();true');
  await connection.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
  await waitFor(`(() => {
    const wall=MusicSpace.inspect(), before=__hoverBefore;
    return wall.hoverInstance===${JSON.stringify(point.instance)}
      && wall.selectedInstance===before.selectedInstance
      && wall.activatedEntry===before.activatedEntry
      && wall.activatedInstance===before.activatedInstance;
  })()`, 'Cover hover did not preview the expected slot');
  const selector = `.queue-poster[data-instance="${point.instance}"]`;
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus({preventScroll:true});true`);
  return selector;
}

async function verifyRepeatedSlots() {
  const queued = await evaluate(`(() => {
    const current = state.tracks[state.current], other = state.tracks[1];
    const online = { ...other, id: 'netease:queue-qa-online', title: '在线槽位测试' };
    state.tracks = [current, other, online];
    state.libraryRevision++;
    replacePlayQueue([current.id, other.id, current.id]);
    const old = state.playQueue.slice();
    enqueueTrackNext(current);
    const direct = state.playQueue[0];
    queueLibraryNext(state.current);
    const library = state.playQueue[0];
    const sameSong = library.trackId === current.id && direct.trackId === current.id;
    const kept = __sameQueue(state.playQueue.slice(2), old);
    const fresh = state.playQueue.every(slot => slot.queueEntryId && slot.queueEntryId !== slot.trackId)
      && new Set(state.playQueue.map(slot => slot.queueEntryId)).size === state.playQueue.length;
    const libraryNotice = $('#toast').textContent.includes('下一首播放');
    selectTrack(2, false, { deferEnrichment: true });
    replacePlayQueue([online.id, current.id, online.id]);
    const waiting = state.playQueue.slice();
    queueOnlineNext({ platform: 'netease', id: 'queue-qa-online', title: online.title });
    return { sameSong, kept, fresh, libraryNotice,
      online: state.playQueue[0].trackId === online.id && !waiting.some(slot => slot.queueEntryId === state.playQueue[0].queueEntryId)
        && __sameQueue(state.playQueue.slice(1), waiting) && $('#toast').textContent.includes('下一首播放') };
  })()`);
  assert(queued.sameSong && queued.kept && queued.fresh && queued.libraryNotice, 'direct and library next-up prepend fresh copies of the playing song');
  assert(queued.online, 'online next-up adds a fresh copy of the playing song and keeps its earlier slots');

  await evaluate(`selectTrack(0,false,{deferEnrichment:true});replacePlayQueue([state.tracks[1].id,state.tracks[0].id,state.tracks[1].id]);openPlayQueue();true`);
  await wait(340);
  await click('#queueSavePlaylist');
  assert(await evaluate(`(() => {
    const playlist = LocalPlaylistsCore.normalize(JSON.parse(localStorage.getItem('ripple-local-playlists'))).playlists.at(-1);
    const expected = [state.tracks[state.current].id, ...state.playQueue.map(slot => slot.trackId)];
    window.__savedQueue = playlist;
    return JSON.stringify(playlist?.items.map(item => item.id)) === JSON.stringify(expected);
  })()`), 'saving the queue persists the current song and every repeated slot in order');
  await evaluate("closePlayQueue();switchView('mine',{transition:false});LocalPlaylistsUI.render();true");
  const playlistButton = await evaluate("'.local-playlist-card [data-play=\"'+__savedQueue.id+'\"]'");
  await click(playlistButton);
  assert(await evaluate(`state.tracks[state.current].id===__savedQueue.items[0].id &&
    JSON.stringify(state.playQueue.map(slot=>slot.trackId))===JSON.stringify(__savedQueue.items.slice(1).map(item=>item.id))`),
    'playing the saved playlist starts the first row and retains the remaining repeated rows in order');

  await evaluate(`(async () => {
    const [song, other] = state.tracks;
    replacePlayQueue([song.id, other.id, song.id]);
    await ListeningDesign.go('collage');
    MusicSpace.focusCurrent(true);MusicSpace.clearSelection();
    window.__wallBefore = state.playQueue.slice();
    window.__wallGeneration = state.trackSelectionGeneration;
  })()`);
  await waitFor("MusicSpace.view==='collage'&&!UiMotion.status().space&&audio.readyState>=2", 'Collage and its audio did not become ready');
  await evaluate('audio.currentTime=Math.min(1.5,audio.duration*.6);true');
  const firstPoster = await previewSlot('__wallBefore[0]');
  await evaluate('window.__hoverTime=audio.currentTime;true');
  assert(await evaluate(`MusicSpace.inspect().activatedEntry==='' && MusicSpace.inspect().selectedInstance==='' && MusicSpace.inspect().hoverInstance!==''
    && state.trackSelectionGeneration===__wallGeneration && __sameQueue(state.playQueue,__wallBefore)`), '140 ms wall hover only previews the waiting slot');
  await enter();
  assert(await evaluate(`(() => {
    const wall=MusicSpace.inspect();
    return wall.activatedEntry===__wallBefore[0].queueEntryId && wall.selected===__wallBefore[0].queueEntryId
      && wall.hoverInstance==='' && state.trackSelectionGeneration===__wallGeneration
      && __sameQueue(state.playQueue,__wallBefore) && !audio.paused && Math.abs(audio.currentTime-__hoverTime)<0.5;
  })()`), 'Enter after hover confirms expansion without playing');
  await click(`${firstPoster} [data-poster-play]`);
  assert(await evaluate(`(() => {
    const wall=MusicSpace.inspect(), played=__wallBefore[0];
    return state.trackSelectionGeneration===__wallGeneration+1 && state.tracks[state.current].id===played.trackId
      && wall.playingEntryId===played.queueEntryId && wall.selectedInstance===wall.activatedInstance
      && wall.activatedInstance===MusicSpace.instanceIdFor(played.queueEntryId,'0:0')
      && __sameQueue(state.playQueue,__wallBefore.slice(1));
  })()`), 'the poster play control plays only the selected repeated slot and keeps its poster armed as the head');
  await waitFor('!audio.paused&&audio.readyState>=2&&audio.currentTime<1.25', 'The repeated song did not start from the beginning');
  await evaluate(`(() => {
    const instance=MusicSpace.inspect().activatedInstance;
    document.querySelector('.queue-poster[data-instance="'+instance+'"]').focus({preventScroll:true});
    window.__headGeneration=state.trackSelectionGeneration;
  })()`);
  await enter();
  assert(await evaluate('audio.paused&&state.trackSelectionGeneration===__headGeneration'), 'activating the current slot pauses without restarting it');
  await enter();
  await waitFor('!audio.paused&&state.trackSelectionGeneration===__headGeneration', 'Activating the current slot again did not resume it');

  const buttonPoster = await previewSlot('__wallBefore[2]');
  assert(await evaluate(`(() => {
    const button=document.querySelector(${JSON.stringify(buttonPoster + ' [data-poster-play]')});
    button.focus({preventScroll:true});
    return button===document.activeElement;
  })()`), 'a previewed slot exposes its play control to the keyboard');
  await enter();
  assert(await evaluate(`MusicSpace.inspect().playingEntryId===__wallBefore[2].queueEntryId
    && MusicSpace.inspect().activatedInstance===MusicSpace.inspect().selectedInstance
    && __sameQueue(state.playQueue,[__wallBefore[1]])`), 'the poster play control consumes the other repeated slot and arms the new head');

  await waitFor('!audio.paused&&audio.readyState>=2', 'The poster playback did not start');
  await evaluate(`(() => {
    const [song, other] = state.tracks;
    replacePlayQueue([song.id, other.id, song.id]);
    window.__endQueue=state.playQueue.slice();window.__endGeneration=state.trackSelectionGeneration;
    audio.loop=false;audio.currentTime=Math.max(0,audio.duration-.18);
  })()`);
  await waitFor('state.trackSelectionGeneration===__endGeneration+1&&!audio.paused&&audio.currentTime<1.25', 'Natural end did not play the next same-song slot');
  assert(await evaluate('state.tracks[state.current].id===__endQueue[0].trackId&&__sameQueue(state.playQueue,__endQueue.slice(1))'),
    'natural track end plays and consumes just the next same-song slot');
}

(async()=>{
  try {
    const debugPort=await port(); const env={...process.env,RIPPLE_CAPTURE_WIDTH:String(conditions[0]),RIPPLE_CAPTURE_HEIGHT:String(conditions[1]),RIPPLE_STARTUP_METRICS:'1'};
    for(const key of ['RIPPLE_CAPTURE_PATH','RIPPLE_CAPTURE_EVAL','RIPPLE_TUNE_CHECK','ELECTRON_RUN_AS_NODE'])delete env[key];
    const args=[...(path.basename(executable).toLowerCase()==='electron.exe'?[root]:[]),`--remote-debugging-port=${debugPort}`,`--user-data-dir=${path.join(out,'profile')}`,`--force-device-scale-factor=${conditions[2]}`];
    args.push('--disable-features=CalculateNativeWinOcclusion');
    child=spawn(executable,args,{env,windowsHide:true}); child.done=new Promise(r=>child.on('close',r));
    child.stdout.on('data',x=>processLog+=x);child.stderr.on('data',x=>processLog+=x);
    timer=setTimeout(()=>{report.error='Native UI QA timeout';child.kill();},180000);
    connection=await connect(`http://127.0.0.1:${debugPort}`);
    await connection.call('Runtime.enable');
    report.packagedSource=await require('./verify-runtime-package')(evaluate,executable,root);
    await evaluate(`(async()=>{const start=performance.now();while((!document.body||document.body.classList.contains('app-booting')||typeof UiLayout==='undefined')&&performance.now()-start<16000)await new Promise(r=>setTimeout(r,80));if(!document.body||document.body.classList.contains('app-booting')||typeof UiLayout==='undefined')throw Error('Shell did not become ready');await new Promise(r=>setTimeout(r,1200));window.__uiErrors=[];window.addEventListener('error',e=>__uiErrors.push(e.message));window.addEventListener('unhandledrejection',e=>__uiErrors.push(String(e.reason)));})()`);
    report.conditions.actual=await evaluate('[innerWidth,innerHeight,devicePixelRatio]');
    assert(Math.abs(report.conditions.actual[2]-conditions[2])<.01,'native DPR matches the requested test condition');
    await evaluate(`(async()=>{
      Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});
      state.autoHide=false;setFocusHidden(false);state.mine.loaded=true;
      const songs=await ripple.importAudioPaths(${JSON.stringify(['gapless-a.wav','gapless-b.wav'].map(name=>path.join(root,'tools/fixtures/audio',name)))});
      if(songs.length!==2)throw Error('Two real WAV imports required');
      for(const track of songs){await ripple.matchSelect({trackId:track.id,pure:true});track.userConfirmed=true;}
      state.tracks=[songs[0],...Array.from({length:501},(_,i)=>({...songs[1],id:'queue-qa:'+i,title:'队列示例 '+(i+1),artist:'夜航',album:'月光',duration:60}))];
      state.tracks[451].title='Ｍｏｏｎ-rise 451 (Live 2026)';state.current=-1;selectTrack(0,false,{deferEnrichment:true});
      state.volume=0;ensureAudioAnalysis();applyMasterGain();audio.loop=true;setPlaybackIntent(true);await playAudio();
      state.recentTracks=[state.tracks[451].id,state.tracks[1].id];state.queueTab='upnext';replacePlayQueue(state.tracks.slice(1).map(t=>t.id));
      window.__sameSlot=(a,b)=>Boolean(a?.queueEntryId && a.queueEntryId===b?.queueEntryId && a.trackId===b.trackId);
      window.__sameQueue=(a,b)=>a.length===b.length && a.every((slot,i)=>__sameSlot(slot,b[i]));
      switchView('player',{transition:false});setMode('immersive');UiMotion.cancel();window.__queueBefore=state.playQueue.map(slot=>({...slot}));window.__songBefore=state.tracks[state.current].id;
    })()`);
    await wait(650);await click('#queueButton');await wait(300);
    assert(await evaluate('document.querySelectorAll("#queueList .queue-row").length===200 && !!document.querySelector("#queueLoadMore")'),'large queue offers more than its first 200 rows');
    assert(await evaluate('document.querySelector("#queueTabCount").textContent==="501" && document.querySelector("#queueSummary").textContent.includes("8 小时 21 分")'),'queue count and duration include every waiting track');
    await capture('queue-browse');
    await click('#queueLoadMore');
    assert(await evaluate('(()=>{const row=document.activeElement.closest(".queue-row");return document.querySelectorAll("#queueList .queue-row").length===400 && row?.dataset.queueId===__queueBefore[200].queueEntryId && row.dataset.trackId===__queueBefore[200].trackId;})()'),'loading a page exposes the next 200 songs and preserves keyboard focus');
    assert(await evaluate('(()=>{const row=document.activeElement.closest(".queue-row").getBoundingClientRect(),list=document.querySelector("#queueList").getBoundingClientRect();return row.top>=list.top-1&&row.bottom<=list.bottom+1;})()'),'loading more scrolls the first new song into the visible queue viewport');
    await click('#queueLoadMore');
    assert(await evaluate('document.querySelectorAll("#queueList .queue-row").length===501 && !document.querySelector("#queueLoadMore")'),'final queue page reaches the actual last song');
    await connection.call('Input.dispatchKeyEvent',{type:'keyDown',key:'f',code:'KeyF',modifiers:2,windowsVirtualKeyCode:70});
    await connection.call('Input.dispatchKeyEvent',{type:'keyUp',key:'f',code:'KeyF',modifiers:2,windowsVirtualKeyCode:70});
    assert(await evaluate('document.activeElement.id==="queueSearch"'),'Ctrl F focuses queue search inside the modal');
    await connection.call('Input.insertText',{text:'moonrise 夜航 月光 live2026'});await wait(160);
    assert(await evaluate('(()=>{const rows=document.querySelectorAll("#queueList .queue-row");return rows.length===1 && rows[0].dataset.queueId===__queueBefore[450].queueEntryId && rows[0].dataset.trackId===__queueBefore[450].trackId;})()'),'search reaches a song beyond 200 using normalized title artist and album');
    assert(await evaluate('document.querySelector(".queue-row-play > span").textContent==="451" && !document.querySelector("#queueList [draggable=true]")'),'filtered results retain actual playback positions and protect hidden-row order');
    assert(await evaluate('__sameQueue(state.playQueue,__queueBefore) && !audio.paused && state.tracks[state.current].id===__songBefore'),'search and pagination preserve playback and queue order');
    await capture('queue-search');
    const positions = [];
    for(const material of ['default','frosted','liquid']){
      await evaluate(`applyMaterial(${JSON.stringify(material)})`);await wait(200);
      const boxes=await geometry('queue-'+material,['#queueDrawer','#queueSearch','#queueList','#queueClear']);
      for(const [key,box] of Object.entries(boxes))assert(inside(box)&&box.overflow<=2,material+' '+key+' is visible without horizontal clipping');
      positions.push(boxes);
    }
    assert(positions.every(boxes=>Object.keys(boxes).every(key=>['x','y','width','height'].every(field=>Math.abs(boxes[key][field]-positions[0][key][field])<1))),'queue controls retain geometry across all three materials');
    await escape();
    assert(await evaluate('!state.queueQuery && document.querySelector("#queueDrawer").classList.contains("open") && document.activeElement.id==="queueSearch"'),'first Escape clears search while keeping the queue and input open');
    const composition=await evaluate(`(async()=>{
      const input=document.querySelector('#queueSearch'),list=document.querySelector('#queueList'),before=list.firstElementChild;
      input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
      input.value='夜';input.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));await new Promise(r=>setTimeout(r,110));
      const firstStable=list.firstElementChild===before&&!list.hasAttribute('aria-busy');
      input.value='夜航';input.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));await new Promise(r=>setTimeout(r,110));
      const secondStable=list.firstElementChild===before;
      input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true,isComposing:true}));
      const staysOpen=document.querySelector('#queueDrawer').classList.contains('open')&&input.value==='夜航';
      input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'夜航'}));await new Promise(r=>setTimeout(r,140));
      return {firstStable,secondStable,staysOpen,committed:state.queueQuery==='夜航'&&document.querySelector('#queueSummary').textContent.includes('501 / 501')&&!list.hasAttribute('aria-busy')};
    })()`);
    assert(composition.firstStable&&composition.secondStable,'Chinese composition keeps queue rows stable until text is committed');
    assert(composition.staysOpen,'composition Escape preserves the input and queue drawer');
    assert(composition.committed,'committed Chinese input filters the complete queue and clears pending feedback');
    const pendingEscape=await evaluate(`(async()=>{
      filterPlayQueue('');const input=document.querySelector('#queueSearch');input.focus();
      input.value='not-yet-committed';input.dispatchEvent(new InputEvent('input',{bubbles:true}));
      const pending=queueSearchDebounce!==0&&document.querySelector('#queueList').getAttribute('aria-busy')==='true';
      input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      await new Promise(r=>setTimeout(r,140));
      return pending&&!input.value&&!state.queueQuery&&queueSearchDebounce===0&&!document.querySelector('#queueList').hasAttribute('aria-busy')&&document.querySelector('#queueDrawer').classList.contains('open')&&document.activeElement===input;
    })()`);
    assert(pendingEscape,'Escape clears a pending query immediately without a delayed search reappearing');
    await connection.call('Input.insertText',{text:'不存在的条目'});await wait(120);
    assert(await evaluate('document.querySelector("#queueList").textContent.includes("没有找到") && !document.querySelector("#queueClear").disabled && document.querySelector("#queueClear").textContent==="清空全部队列"'),'no matches does not masquerade as an empty queue or mislabel the clear action');
    await click('#queueSearchClear');await click('#queueTabHistory');await click('#queueSearch');
    await connection.call('Input.insertText',{text:'moon'});await wait(120);
    assert(await evaluate('document.querySelectorAll(".history-row").length===1 && document.querySelector("#queueList").getAttribute("aria-labelledby")==="queueTabHistory"'),'recent history supports the same search with correct tab labeling');
    await evaluate(`filterPlayQueue('');clearActiveQueueTab();state.recentTracks=[state.tracks[2].id,state.tracks[1].id];document.querySelector('#toastAction').click()`);
    assert(await evaluate('state.recentTracks[0]===state.tracks[2].id && state.recentTracks[1]===state.tracks[1].id && state.recentTracks.includes(state.tracks[451].id) && new Set(state.recentTracks).size===state.recentTracks.length'),'undo history clearing retains newly added history at the front without duplication');
    assert(await evaluate('JSON.stringify(state.recentTracks)===localStorage.getItem("ripple-recent-tracks")'),'merged history undo persists the visible order');
    await click('#queueTabUpNext');
    await evaluate('const row=document.querySelector("#queueList .queue-row");row.focus({preventScroll:true})');
    await connection.call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',modifiers:1,windowsVirtualKeyCode:40});
    await connection.call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',modifiers:1,windowsVirtualKeyCode:40});await wait(120);
    assert(await evaluate('__sameSlot(state.playQueue[0],__queueBefore[1]) && __sameSlot(state.playQueue[1],__queueBefore[0])'),'clearing search restores keyboard reordering');
    await evaluate('document.querySelectorAll("#queueList .queue-row")[199].focus()');
    await connection.call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',modifiers:1,windowsVirtualKeyCode:40});
    await connection.call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',modifiers:1,windowsVirtualKeyCode:40});await wait(120);
    assert(await evaluate('__sameSlot(state.playQueue[200],__queueBefore[199]) && state.queueRenderLimit>=201 && document.activeElement.closest(".queue-row")?.dataset.queueId===__queueBefore[199].queueEntryId'),'moving the last rendered row across a page keeps it rendered and keyboard focused');
    await click('#queueSearch');await connection.call('Input.insertText',{text:'moon'});await wait(120);
    await click('#queueList .queue-row-remove');
    assert(await evaluate('!state.playQueue.some(slot=>__sameSlot(slot,__queueBefore[450])) && state.playQueue.length===500 && state.tracks[state.current].id===__songBefore && !audio.paused'),'filtered removal only removes the selected waiting slot without interrupting audio');
    assert(await evaluate('document.activeElement.id==="queueSearch"'),'removing the final search result restores input focus');
    await evaluate('filterPlayQueue("");moveQueueItem(state.playQueue[0].queueEntryId,1);window.__afterRemoval=state.playQueue.map(slot=>({...slot}));document.querySelector("#toastAction").click()');
    assert(await evaluate('state.playQueue.some(slot=>__sameSlot(slot,__queueBefore[450])) && __sameQueue(state.playQueue.filter(slot=>slot.queueEntryId!==__queueBefore[450].queueEntryId),__afterRemoval)'),'undo restores the removed slot while preserving later reorder operations');
    await click('#queueSearch');await connection.call('Input.insertText',{text:'moon'});await wait(100);
    await click('#queueSearchClear');await escape();
    assert(await evaluate('!document.querySelector("#queueDrawer").classList.contains("open") && document.activeElement.id==="queueButton"'),'Escape closes queue and returns focus to its trigger');
    const largeUndo=await evaluate(`(async()=>{
      const identity={id:state.tracks[state.current].id,src:audio.src,generation:state.trackSelectionGeneration};
      const template=state.tracks[1];
      while(state.tracks.length<5001){const index=state.tracks.length;state.tracks.push({...template,id:'queue-large:'+index,title:'大队列 '+index});}
      const added={...template,id:'queue-added',title:'后来加入的歌曲'};state.tracks.push(added);
      filterPlayQueue('');replacePlayQueue(state.tracks.slice(1,5001).map(t=>t.id));const before=state.playQueue.map(slot=>({...slot}));
      clearPlayQueue();const emptied=state.playQueue.length===0;enqueueTrackNext(added);
      const addedSlot=state.playQueue[0];
      const start=performance.now();document.querySelector('#toastAction').click();const elapsed=performance.now()-start;
      const expected=[addedSlot,...before].slice(0,5000);
      openPlayQueue();await new Promise(r=>setTimeout(r,200));
      return {emptied,elapsed,order:addedSlot?.trackId===added.id&&__sameQueue(state.playQueue,expected),count:state.playQueue.length,rendered:document.querySelectorAll('#queueList .queue-row').length,
        persisted:__sameQueue(JSON.parse(localStorage.getItem('ripple-play-queue')),expected),audio:state.tracks[state.current].id===identity.id&&audio.src===identity.src&&state.trackSelectionGeneration===identity.generation&&!audio.paused};
    })()`);
    report.largeQueueUndo=largeUndo;
    assert(largeUndo.emptied&&largeUndo.count===5000&&largeUndo.order,'5000-song clear and undo retain a later addition first and respect the queue limit');
    assert(largeUndo.persisted&&largeUndo.rendered===200,'large restored queue persists all ids while rendering only the first page');
    assert(largeUndo.audio,'large queue clearing and undo preserve the current playing source and selection');
    await capture('queue-large-restored');
    const pendingClose=await evaluate(`(async()=>{
      const input=document.querySelector('#queueSearch');input.value='moonrise live2026';input.dispatchEvent(new InputEvent('input',{bubbles:true}));
      closePlayQueue();const canceled=queueSearchDebounce===0&&!document.querySelector('#queueList').hasAttribute('aria-busy');
      openPlayQueue();await new Promise(r=>setTimeout(r,140));
      return canceled&&state.queueQuery==='moonrise live2026'&&document.querySelectorAll('#queueList .queue-row').length===1;
    })()`);
    assert(pendingClose,'closing during a pending search cancels the timer and reopening applies its committed text');
    const pendingTab=await evaluate(`(()=>{
      const input=document.querySelector('#queueSearch');input.value='moonrise';input.dispatchEvent(new InputEvent('input',{bubbles:true}));
      setQueueTab('history');return queueSearchDebounce===0&&state.queueQuery==='moonrise'&&document.querySelectorAll('#queueList .history-row').length===1;
    })()`);
    assert(pendingTab,'changing tabs flushes pending text into the matching history view');
    report.conditions.composition='Synthetic DOM composition events in a native window; OS candidate window was not exercised';
    report.conditions.metadata='5000 synthetic queue records with real local WAV paths; history additions are synthetic metadata fixtures';
    await evaluate(`filterPlayQueue('');setQueueTab('upnext');closePlayQueue()`);
    await verifyRepeatedSlots();
    report.rendererErrors=await evaluate('__uiErrors');assert(report.rendererErrors.length===0,'queue usability audit has no uncaught renderer errors');

    report.ok=true;
  } catch(error) { report.error=error.stack; }
  finally {
    clearTimeout(timer);
    if(connection?.ws.readyState===WebSocket.OPEN){try{await evaluate('setTimeout(()=>ripple.windowAction("close"),30);true');}catch{}connection.ws.close();}
    if(child){await Promise.race([child.done,wait(5000)]);if(child.exitCode===null){const kill=spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});await new Promise(r=>kill.once('close',r));}}
    fs.writeFileSync(path.join(out,'queue-experience-qa.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,'queue-experience-qa.log'),processLog);
    console.log(JSON.stringify({ok:report.ok,error:report.error,checks:report.checks.length,screenshots:report.screenshots.length,conditions:report.conditions},null,2));if(!report.ok)process.exitCode=1;
  }
})();


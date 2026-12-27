'use strict';
// Run with Node. Use the real queue markup, styles, navigation and queue edit handlers.
// The shell contains no account, providers, preload bridge, real tracks or audio graph.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../..');
const read = file => fs.readFileSync(path.join(root, 'src', file), 'utf8');
if (!process.versions.electron) {
  const parent = path.join(root, 'work/parallel-collection-79/queue');
  fs.mkdirSync(parent, { recursive: true });
  const dir = fs.mkdtempSync(path.join(parent, 'drawer-'));
  const env = {...process.env, APPDATA: dir, LOCALAPPDATA: dir, TMPDIR: dir, TEMP: dir, TMP: dir, RIPPLE_QUEUE_FIXTURE: dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'), [
    '--user-data-dir=' + dir, '--disable-background-networking', '--mute-audio', __filename
  ], {cwd: root, env, windowsHide: true, stdio: 'inherit', timeout: 120000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app, BrowserWindow, session} = require('electron');
  const dir = process.env.RIPPLE_QUEUE_FIXTURE;
  assert.ok(dir && path.dirname(dir) === path.join(root,'work/parallel-collection-79/queue'), 'Use node to create an isolated profile');
  app.disableHardwareAcceleration();
  app.setPath('userData', dir);
  app.setPath('sessionData', dir);
  app.whenReady().then(async () => {
    const isolated = session.fromPartition('queue-drawer');
    isolated.setPermissionRequestHandler((_w, _p, cb) => cb(false));
    isolated.setPermissionCheckHandler(() => false);
    isolated.webRequest.onBeforeRequest({urls: ['https://*/*','http://*/*']}, (_d, cb) => cb({cancel: true}));
    const win = new BrowserWindow({show: false, frame: false, webPreferences: {session: isolated, backgroundThrottling: false, sandbox: true}});
    const wc = win.webContents;
    wc.setAudioMuted(true);
    const run = code => wc.executeJavaScript(code, true);
    const html = read('index.html');
    const links = html.match(/<link rel="stylesheet"[^>]+>/g).join('\n');
    const drawer = html.match(/<aside [^>]*id="queueDrawer"[\s\S]*?<\/aside>/)[0];
    const notice = html.match(/<div [^>]*id="toast"[\s\S]*?<\/div>/)[0];
    const base = require('node:url').pathToFileURL(path.join(root,'src','index.html')).href;
    const page = path.join(dir,'fixture.html');
    fs.writeFileSync(page, '<!doctype html><html lang="zh-CN" data-theme="light"><meta charset="utf-8"><base href="'+base+'">'+links+
      '<body class="mat-liquid reduced-motion queue-open" data-material="liquid" data-design="glass" data-finish="clear">'+
      '<div hidden><button id="playMode"></button><button id="queueButton"></button><button id="miniQueue"></button><div id="libraryView"></div></div>'+
      '<div id="queueBackdrop"></div><button id="interactionHint" hidden></button>'+notice+drawer+'</body></html>');
    await win.loadFile(page);
    const renderer = read('renderer.js');
    function section(first, last) {
      const start = renderer.indexOf(first), end = renderer.indexOf(last, start + 1);
      assert.ok(start >= 0 && end > start, first);
      return renderer.slice(start, end);
    }
    const queueSource = [
      section('const MAX_LIBRARY_TRACKS =', 'const QUEUE_DRAWER_RENDER_LIMIT =')+renderer.match(/const QUEUE_DRAWER_RENDER_LIMIT = \d+;/)[0],
      section('const queueEdits =', 'function queueLibraryNext('),
      section('function nextTrackIndex(', 'function setPlaybackIntent('),
      section('function handleRovingTabs(', 'function libraryRows('),
      section('let toastTimer;', 'let adaptiveSize;'),
      section('function formatTime(', 'function colorForText('),
      section("$('#queueClear').addEventListener(", "$('#streamLoadingCancel').addEventListener(")
    ].join('\n');
    await run('('+setup.toString()+')()');
    for (const name of ['library-search','queue-view','queue-history','console-collection','playback-engine','advanced-listening-ui','queue-drawer']) {
      await run(read(name+'.js'));
    }
    await run(queueSource + '\nrenderPlayQueue({opening:true});');
    const results = {checks:await run('('+privacy.toString()+')()'), layouts:[]};
    fs.writeFileSync(path.join(dir,'privacy.json'),JSON.stringify(results.checks,null,2));
    console.log(dir,results.checks);
    for(const [name,passed] of Object.entries(results.checks)) assert.equal(passed,true,name);
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const layout = async (width, height, zoom, expanded, tab='upnext') => {
      win.setContentSize(width,height);
      wc.setZoomFactor(zoom);
      await run("setQueueTab('"+tab+"');if($('#queueDrawer').hasAttribute('data-expanded')!=="+expanded+")$('#queueExpand').click()");
      await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
      await sleep(160);
      const reading = await run('('+measure.toString()+')()');
      results.layouts.push({width,height,zoom,expanded,tab,...reading});
      if (width===820 || width===1480 && expanded) {
        const shot = await wc.capturePage();
        fs.writeFileSync(path.join(dir,[width,zoom,tab,expanded?'full':'drawer'].join('-')+'.png'),shot.toPNG());
      }
    };
    for (const [w,h,z] of [[1480,860,1],[2560,1368,1],[820,620,1],[1100,680,1.5],[820,620,1.5],[820,620,2]]) {
      await layout(w,h,z,false);
      await layout(w,h,z,true);
    }
    await layout(820,620,2,true,'history');
    await layout(820,620,2,false);
    // Cross-filter selection with four-digit counts in the narrowest layouts.
    await run("state.queueRenderLimit=1200;renderPlayQueue();$('#queueMulti').click();$('#queueAllVisible').click();filterPlayQueue('远岸小船');");
    results.warnings=[];
    for(const zoom of [1.5,2]){
      wc.setZoomFactor(zoom);
      await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
      await sleep(160);
      results.warnings.push(await run('('+warningMetrics.toString()+')()'));
      fs.writeFileSync(path.join(dir,'selection-'+zoom+'.png'),(await wc.capturePage()).toPNG());
    }
    await run("$('#queueMulti').click();filterPlayQueue('');");
    Object.assign(results.checks,await run('('+exercise.toString()+')()'));
    const output = path.join(dir, 'record.json');
    fs.writeFileSync(output, JSON.stringify(results,null,2));
    console.log(output, results.checks);
    console.table(results.layouts.map(({viewport,zoom,expanded,tab,listHeight,queryWidth,titleWidth,overflow}) =>
      ({viewport,zoom,expanded,tab,listHeight,queryWidth,titleWidth,overflow})));
    for (const [name,passed] of Object.entries(results.checks)) assert.equal(passed, true, name);
    for (const warning of results.warnings) assert.ok(warning.readable, JSON.stringify(warning));
    for (const l of results.layouts) {
      assert.ok(l.listHeight >= 60 && l.queryWidth >= 80 && l.titleWidth >= 70 && l.tabGap >= -1 &&
        l.controlGap >= -1 && !l.overflow && l.nowTitleWidth >= 70 && l.artistWidth >= 32 && l.nextWidth >= 60, JSON.stringify(l));
    }
    console.log('[PASS] Queue drawer interactions and layout');
    app.exit(0);
  }).catch(error => {console.error(error);app.exit(1);});
}

function setup() {
  window.$ = selector => document.querySelector(selector);
  window.$$ = selector => Array.from(document.querySelectorAll(selector));
  window.errors = [];
  window.addEventListener('error', event => errors.push(event.message));
  const tracks = Array.from({length: 90}, (_, i) => ({
    id: 'fiction-'+i, title: '纸页小路 '+i+' · '+('虚构的长标题与路边的纸风车 '.repeat(6)),
    artist: '示例乐队 / 未名歌手 / 虚构钢琴组', album: '走过很长的路之后 · 练习录音版', duration: 188, sourceUnavailable: i===1
  }));
  tracks[4].title = '远岸小船';
  const playQueue = Array.from({length: 5000}, (_, i) => ({queueEntryId: 'slot-'+i, trackId: tracks[i===3?2:1+i%89].id}));
  window.state = {tracks,playQueue, current:0, playing:true, queueTab:'upnext', queueRenderLimit:200,
    queueQuery:'', playMode:'shuffle', recentTracks: tracks.slice(0,80).reverse().map(t=>t.id)};
  window.currentLibraryRevision = () => 1;
  window.invalidateLibraryRows = () => {};
  window.audio = {playbackRate:1};
  window.streamPreflight = null;
  window.UiMotion = {content(){}, prepareQueue(){}, queueRows(){}};
  window.motionAllowed = () => false;
  window.closePanel=window.resetParallax=window.updateAdaptivePlayerLayout=window.resizeCanvas=()=>{};
  localStorage.setItem('ripple-playback-settings', JSON.stringify({albumFlow:true}));
  $('#queueDrawer').inert = false;
  $('#queueDrawer').classList.add('open');
  $('#queueDrawer').setAttribute('aria-hidden','false');
}

async function privacy() {
  const out={}, field=$('#queueSearch'), list=$('#queueList');
  const change=enabled=>document.dispatchEvent(new CustomEvent('ripple:privacy-changed',{detail:{enabled}}));
  const type=value=>{field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));};
  const settle=()=>new Promise(resolve=>setTimeout(resolve,120));
  const snapshot=()=>JSON.stringify([state.playQueue,state.current,state.recentTracks,state.playMode,state.queueTab,queueEdits.inspect(),localStorage]);
  const before=snapshot();
  filterPlayQueue('纸页小路');
  change(true);change(false);
  out.publicFilterPreserved = field.value==='纸页小路' && state.queueQuery===field.value;
  change(true);
  type('远岸小船');
  await settle();
  const committed=state.queueQuery==='远岸小船';
  closePlayQueue();
  change(false);
  openPlayQueue();
  out.privateClearedOnReopen = committed && !field.value && !state.queueQuery && $('#queueSearchClear').hidden && !$('.queue-filter-hint');
  change(true);
  type('临时筛选词');
  const pending=list.hasAttribute('aria-busy');
  $('#queueMulti').focus();
  change(false);
  out.privateDebounceCancelled = pending && !list.hasAttribute('aria-busy') && queueSearchDebounce===0;
  await settle();
  out.noPrivateRepaint = !field.value && !state.queueQuery && document.activeElement===$('#queueMulti') && !$('.queue-empty');
  out.queueAndSettingsUnchanged = before===snapshot();
  filterPlayQueue('');
  return out;
}

function measure() {
  const width = selector => Math.round($(selector).getBoundingClientRect().width);
  const gap = (a,b) => Math.round($(b).getBoundingClientRect().left-$(a).getBoundingClientRect().right);
  const overflow = ['#queueDrawer','#queueList','#queueEditActions'].some(s=>$(s).scrollWidth>$(s).clientWidth+1);
  return {viewport:[innerWidth,innerHeight],dpr:devicePixelRatio, listHeight:$('#queueList').clientHeight, queryWidth:width('#queueSearch'),
    titleWidth:width('.queue-row-play b'), artistWidth:width('#queueNowArtist'), nowTitleWidth:width('#queueNowTitle'),
    nextWidth:width('#queueUpcoming'), tabGap:$('#queueTabs').getBoundingClientRect().top>=$('#queueExpand').getBoundingClientRect().bottom?0:gap('#queueTabs','#queueExpand'),controlGap:$('#queueEditActions').hidden?0:
      $('#queueEditActions').getBoundingClientRect().top>=$('.queue-search').getBoundingClientRect().bottom?0:gap('.queue-search','#queueEditActions'),overflow};
}

function warningMetrics() {
  const summary=$('#queueSummary'), box=summary.getBoundingClientRect(), remove=$('#queueRemoveSelected');
  const expected='已选 1200 首，其中 '+(1200-$$('.queue-row[data-picked]').length)+' 首未显示';
  const readable=summary.innerText===expected && box.width>0 && box.height>0 && box.bottom<=innerHeight &&
    box.left>=0 && box.right<=innerWidth && summary.scrollWidth<=summary.clientWidth+1 &&
    remove.scrollWidth<=remove.clientWidth+1 && document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)===summary;
  return {viewport:[innerWidth,innerHeight], text:summary.innerText, available:summary.clientWidth, needed:summary.scrollWidth, readable};
}

async function exercise() {
  const out = {};
  const click = selector => $(selector).click();
  const row = n => '[data-queue-id="slot-'+n+'"]';
  const press = (key,opts={}) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...opts}));
  const frame = () => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const snapshot = () => JSON.stringify(state.playQueue);
  const focusSlot = () => document.activeElement.closest('.queue-row')?.dataset.queueId;
  const original = snapshot();
  out.initialLimit = $$('.queue-row').length===200;
  out.skipUnavailable = $(row(1)+' .queue-promote').disabled && $(row(1)+' .queue-promote').textContent==='即将播放' &&
    !$(row(3)+' .queue-promote').disabled && $('#queueUpcoming').title.includes(state.tracks[2].title);
  click(row(3)+' .queue-promote');
  await frame();
  out.manualNext = state.playQueue[0].queueEntryId==='slot-3' && state.playQueue[0].playNext===true &&
    !state.playQueue[2].playNext && !$('#queueUpcoming').title.includes('同专辑');
  click('#queueUndo');
  out.undoManual = snapshot()===original;
  click('#queueRedo');
  const isManualNext = () => state.playQueue[0].queueEntryId==='slot-3' && state.playQueue[0].playNext===true &&
    AdvancedListening.nextTrack()===state.tracks[2] && !$('#queueUpcoming').title.includes('同专辑');
  out.redoManual = isManualNext();
  moveQueueItem('slot-3','slot-2');
  await frame();
  const reordered = snapshot();
  out.keepMarkerOnSlot = state.playQueue[3].playNext===true && state.playQueue[3].queueEntryId==='slot-3' &&
    !state.playQueue[1].playNext && $(row(1)+' .queue-promote').disabled && $('#queueUpcoming').title.includes('同专辑');
  click('#queueUndo');
  out.undoSort = isManualNext();
  click('#queueRedo');
  out.redoSort = snapshot()===reordered && localStorage.getItem('ripple-play-queue')===reordered;
  click('#queueUndo');
  click('#queueUndo');
  const dataTransfer = new DataTransfer();
  const drag = (n, type) => $(row(n)).dispatchEvent(new DragEvent(type,{dataTransfer,bubbles:true,cancelable:true}));
  drag(3,'dragstart');
  drag(0,'dragover');
  drag(0,'drop');
  await frame();
  out.dragOneCopy = state.playQueue[0].queueEntryId==='slot-3' && !state.playQueue[0].playNext &&
    state.playQueue[2].queueEntryId==='slot-1' && $('#queueUpcoming').title.includes('同专辑');
  click('#queueUndo');
  $(row(3)+' .queue-row-play').focus();
  press('Delete');
  out.singleDelete = !$(row(3)) && !!$(row(1)) && focusSlot()==='slot-4';
  press('z',{ctrlKey:true});
  out.undoSingle = snapshot()===original;
  click('#queueLoadMore');
  out.pagination = $$('.queue-row').length===400 && focusSlot()==='slot-200';
  press('ArrowDown',{altKey:true});
  await frame();
  out.altDown = state.playQueue[201].queueEntryId==='slot-200' && focusSlot()==='slot-200';
  press('z',{ctrlKey:true});
  out.undoKeyboard = snapshot()===original;
  click('#queueMulti');
  click(row(1)+' .queue-select');
  click(row(3)+' .queue-row-play');
  out.duplicateSelect = $$('[data-picked]').length===2;
  click('#queueRemoveSelected');
  out.duplicateRemoval = state.playQueue.length===4998 && !$(row(1)) && !$(row(3)) && state.current===0;
  click('#toastAction');
  out.duplicateUndo = snapshot()===original;
  click('#queueMulti');
  click(row(1)+' .queue-select');
  filterPlayQueue('远岸小船');
  out.hiddenSelection = $('#queueSummary').textContent.includes('1 首未显示');
  $('#queueMulti').focus();
  press('Escape');
  out.escapeSelection = !$('#queueDrawer').hasAttribute('data-choosing') && document.activeElement===$('#queueMulti');
  click('#queueMulti');
  click('#queueAllVisible');
  click('#queueRemoveSelected');
  out.filteredRemoval = !!$('.queue-empty') && document.activeElement===$('#queueSearch') && state.playQueue.length>4900;
  click('#queueUndo');
  out.filteredUndo = snapshot()===original;
  filterPlayQueue('');
  click('#queueClear');
  out.emptyQueue = !!$('.queue-empty') && document.activeElement===$('#queueUndo');
  press('z',{ctrlKey:true});
  out.undoClear = snapshot()===original;
  press('y',{ctrlKey:true});
  out.redoClear = !state.playQueue.length;
  const next = AdvancedListening.nextTrack();
  out.shuffle = !state.playQueue.length && next===state.tracks[nextTrackIndex()] && $('#queueUpcoming').title.includes(next.title) &&
    $('#queueUpcoming').title.includes('随机下一首');
  // Redo replaces the original toast. Clear again before testing a delayed undo.
  click('#queueUndo');
  click('#queueClear');
  enqueueTrackNext(state.tracks[0]);
  click('#toastAction');
  out.limitRestore = state.playQueue.length===5000 && state.playQueue[0].trackId===state.tracks[0].id &&
    state.playQueue[0].playNext===true && state.playQueue.at(-1).queueEntryId==='slot-4998';
  $('#queueTabUpNext').focus();
  press('ArrowRight');
  out.historyKey = state.queueTab==='history' && document.activeElement===$('#queueTabHistory');
  await frame();
  const active=$('.queue-row[aria-current=true]'), box=$('#queueList').getBoundingClientRect();
  out.currentVisible = active?.dataset.trackId===state.tracks[0].id && active.getBoundingClientRect().bottom<=box.bottom+1 &&
    active.getBoundingClientRect().top>=box.top-1;
  click('#queueClear');
  out.emptyHistory = !!$('.queue-empty') && !state.recentTracks.length;
  click('#toastAction');
  out.historyUndo = state.recentTracks.length===80;
  const planned=state.playQueue[0];
  const consumed=dequeueNextSlot();
  out.consumeOnlyInsertedCopy = consumed.queueEntryId===planned.queueEntryId && consumed.index===state.current &&
    state.playQueue.length===4999 && queueEdits.inspect().undo===0 && queueEdits.inspect().redo===0;
  click('.queue-row[aria-current=true] .queue-promote');
  out.repeatFromHistory = state.playQueue[0].playNext===true && state.playQueue[0].queueEntryId!==planned.queueEntryId &&
    state.playQueue[0].trackId===state.tracks[state.current].id && AdvancedListening.nextTrack()===state.tracks[state.current];
  out.noErrors = !errors.length;
  return out;
}

'use strict';
// node src/services/music/test/parallel-reading-layout-render.cjs [small|wide|max|dpi2]
// A native source window with a disposable app profile. No user library or device access.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../..');
const work = path.join(root, 'work/parallel-reading-79/layout');
const sizes = { small:[820,620,1.5], wide:[1480,860,1], max:[2560,1368,1], dpi2:[1180,780,2] };

if (!process.versions.electron) {
  const size = process.argv[2] || 'small';
  assert(Object.hasOwn(sizes, size));
  const [width,height,dpr] = sizes[size];
  fs.mkdirSync(work, {recursive:true});
  const out = fs.mkdtempSync(path.join(work, size + '-'));
  console.log(out);
  const env = {...process.env, APPDATA:out, LOCALAPPDATA:out, TMP:out, TEMP:out, TMPDIR:out,
    RIPPLE_NATIVE_QA:'background', RIPPLE_SKIP_GUIDE:'1', RIPPLE_CAPTURE_WIDTH:String(width),
    RIPPLE_CAPTURE_HEIGHT:String(height), RIPPLE_LAYOUT_TEST:size };
  for (const k of ['ELECTRON_RUN_AS_NODE','RIPPLE_CAPTURE_PATH','RIPPLE_CAPTURE_EVAL','RIPPLE_TUNE_CHECK']) delete env[k];
  const result = require('node:child_process').spawnSync(require('electron'), [__filename,
    '--user-data-dir=' + path.join(out, 'profile'), '--mute-audio', '--remote-debugging-port=0',
    '--force-device-scale-factor=' + dpr, '--disable-background-networking',
    '--disable-features=CalculateNativeWinOcclusion,HardwareMediaKeyHandling'
  ], {cwd:root, windowsHide:true, stdio:'inherit', env, timeout:120000});
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  const {app,BrowserWindow,session} = require('electron');
  const out = process.env.TEMP;
  assert.equal(path.dirname(out), work);
  assert.equal(app.commandLine.getSwitchValue('user-data-dir'), path.join(out, 'profile'));
  assert(app.commandLine.hasSwitch('mute-audio') && process.env.RIPPLE_NATIVE_QA === 'background');
  require('../../../main.js');
  app.whenReady().then(async () => {
    const isolated = session.defaultSession;
    isolated.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']}, (_,cb)=>cb({cancel:true}));
    isolated.setPermissionRequestHandler((_wc,_perm,cb)=>cb(false));
    let page;
    for (let i=0; i<400 && !page; i++) {
      await new Promise(resolve=>setTimeout(resolve,50));
      page = BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/src/index.html'))?.webContents;
    }
    assert(page, 'No native Ripple window');
    page.setAudioMuted(true);
    await run(page, out);
    app.exit(0);
  }).catch(error=>{ console.error(error); app.exit(1); });
}

async function run(page, out) {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const js = (fn, ...args) => page.executeJavaScript('(' + fn + ')(...' + JSON.stringify(args) + ')');
  const capture = async name => {
    const image = await page.capturePage();
    fs.writeFileSync(path.join(out, name + '.png'), image.toPNG());
  };
  await js(async file => {
    const until = async ready => {
      for (let i=0;i<500;i++) {
        if (ready()) return;
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      throw Error('Timeout: ' + ready);
    };
    await until(()=>document.readyState==='complete' && !document.body.classList.contains('app-booting'));
    window.layoutErrors=[];
    for(const type of ['error','unhandledrejection']) window.addEventListener(type,e=>{
      window.layoutErrors.push(e.error?.stack || e.reason?.stack || String(e.message || e.reason));
    });
    Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});
    state.autoHide=false;
    state.autoRotate=false;
    closePanel(); closeTrackDetail(); switchView('player',{transition:false});
    state.tracks = await ripple.importAudioPaths([file]);
    const track = state.tracks[0];
    await ripple.matchSelect({trackId:track.id,pure:true});
    Object.assign(track, {title:'最后一班渡船',artist:'阅读排版样本',userConfirmed:true});
    selectTrack(0,false,{deferEnrichment:true});
    state.volume=0; applyMasterGain(); audio.pause();
    await until(()=>Number.isFinite(audio.duration) && state.lyricEmptyReason==='pure');
    PlaybackPreferences.set('lyricTrans',true);
    Appearance.set('dark');
    ListeningDesign.go('lyrics');
  }, path.join(root,'tools/fixtures/audio/tone.wav'));
  await pause(520);
  await js(()=>{
    const rows = Array.from({length:16},(_,i)=>({t:i*.4,text:['风在码头停了一会儿','潮声又近了','末班船驶过海湾','我数着渐远的灯'][i%4]}));
    Object.assign(rows[6],{
      text:'Beyond the breakwater, one last ferry crosses the bay while we stand on the steps and count the lights along the shore.',
      trans:'我们站在台阶上数着岸边的灯，最后一班渡船越过防波堤，缓缓驶过安静的海湾。',
      romanization:'Wǒ men zhàn zài tái jiē shàng shǔ zhe àn biān de dēng, zuì hòu yì bān dù chuán.'
    });
    Object.assign(rows[9],{trans:'The tide is coming in',romanization:'Cháo shēng yòu jìn le'});
    setLyrics(rows);
    MusicSpace.seek(2.46);
    for(const check of document.querySelectorAll('#readingLayerFields input[type=checkbox]')) if(!check.checked) check.click();
    ListeningStudio.quickWrite('size',140);
  });
  await pause(500);
  const size = process.env.RIPPLE_LAYOUT_TEST;
  const actual = await js(()=>[innerWidth, innerHeight, devicePixelRatio]);
  assert.equal(actual[2],sizes[size][2]);
  const report = {size, actual, cases:[]};
  const modes = await js(()=>ReadingLayout.modes.map(([id])=>id));
  assert.equal(modes.length,18);
  for (const pinned of [false,true]) {
    if (pinned) {
      await js(()=>{
        document.querySelector('#duetTuneLyrics').click();
        document.querySelector('#playerTuning [data-tool=pin]').click();
      });
      await pause(650);
    }
    for (const id of modes) {
      await js(id=>{
        noteUserActivity();
        const picker=document.querySelector('#playerTuning:not([hidden]) [data-tool=reading-layout]');
        if (picker) {
          picker.value=id;
          picker.dispatchEvent(new Event('change',{bubbles:true}));
          document.querySelector('#playerTuning').dispatchEvent(new PointerEvent('pointermove',{pointerId:1,pointerType:'mouse'}));
        } else ListeningStudio.setReadingStyle(id);
      },id);
      await pause(440);
      const item = await js(measure);
      assert.equal(item.id,id);
      assert.equal(item.pinned,pinned);
      if (id==='cascade' && pinned && item.w<=400) {
        const pair=await js(()=>{
          const row=document.querySelector('#lyricLines .active'), even=document.querySelector('#lyricLines').children[9];
          return {left:row.offsetLeft, evenLeft:even.offsetLeft, alignment:getComputedStyle(even).textAlign};
        });
        assert(pair.evenLeft>pair.left+10 && pair.alignment==='right');
        const [main,translation,phonetic]=item.layers.map(layer=>layer.font);
        assert(phonetic>10 && Math.abs(translation/main-.65)<.01 && Math.abs(phonetic/main-.58)<.01);
        item.stagger=pair;
      }
      report.cases.push(item);
      if (id==='performance'||(size==='small'&&['echo','parallel','prose','folio','panes','cascade'].includes(id)))
        await capture((pinned?'pinned-':'')+id);
    }
  }
  // One oversized cue must not shrink the next line or rewrite a saved layer size.
  await js(()=>{
    PlayerTuning.close();
    ListeningStudio.setReadingStyle('performance');
    MusicSpace.seek(2.86);
  });
  await pause(630);
  report.shortCue = await js(()=>{
    const row=document.querySelector('#lyricLines .active');
    return {index:state.lyricIndex, size:ListeningStudio.quickRead().size,
      fit:row.style.getPropertyValue('--read-fit'),
      layers:[...document.querySelectorAll('#readingLayerFields input[type=range]')].map(el=>Number(el.value))};
  });
  assert.deepEqual(report.shortCue,{index:7,size:140,fit:'',layers:[100,65,58]});
  await js(()=>{
    MusicSpace.seek(2.46);
    const input=document.getElementById('layer-trans');
    input.value='120';
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await pause(520);
  report.largerTranslation = await js(measure);
  report.errors = await js(()=>[...new Set(window.layoutErrors)]);
  if(report.errors.length)console.error(report.errors);
  const failures = report.cases.filter(c=>!c.valid);
  fs.writeFileSync(path.join(out,'geometry.json'), JSON.stringify(report,null,2));
  console.table(report.cases.map(c=>({id:c.id,h:c.h,top:c.layers[0]?.y,bottom:c.layers.at(-1)?.bottom,fit:c.fit,ok:c.valid})));
  assert.deepEqual(failures.map(c=>c.id), []);
  assert.deepEqual(report.errors, []);
  const {valid,layers} = report.largerTranslation;
  assert(valid && Math.abs(layers[1].font/layers[0].font-1.2)<.01, 'Translation size change should preserve all layers');
}

function measure() {
  const q=s=>document.querySelector(s), frame=q('#lyricStageBody'), bounds=frame.getBoundingClientRect();
  const row=q('#lyricLines .lyric-line.active');
  const round=x=>Math.round(x*10)/10;
  const layers=[...row.children].filter(el=>el.dataset.layer && !el.hidden).map(el=>{
    const range=document.createRange();
    range.selectNodeContents(el);
    const rect=range.getBoundingClientRect();
    return {id:el.dataset.layer, y:round(rect.top-bounds.top), bottom:round(rect.bottom-bounds.top),
      x:round(rect.left-bounds.left), right:round(rect.right-bounds.left), font:round(parseFloat(getComputedStyle(el).fontSize))};
  });
  const w=frame.clientWidth,h=frame.clientHeight;
  const pinned=!!(document.body.dataset.tuneDock||document.body.dataset.tuneFloat);
  const id=MusicSpace.style;
  const margin=ReadingLayout.projected(id)?(id==='longroll'?0:h*.05):Math.min(22,h*.06);
  const valid=state.lyricIndex===6 && ListeningStudio.quickRead().size===140 && layers.length===3 &&
    layers.every((p,i)=>p.bottom<=h-margin+1 && p.y>=margin-1 && p.x>=-1 && p.right<=w+1 && p.bottom-p.y>4 &&
      layers.slice(0,i).every(a=>p.y>=a.bottom-1||p.x>=a.right-1||p.right<=a.x+1));
  return {id, pinned, index:state.lyricIndex, w,h, layers, fit:row.style.getPropertyValue('--read-fit'),valid};
}

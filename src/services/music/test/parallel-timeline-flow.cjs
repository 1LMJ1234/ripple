'use strict';
// node src/services/music/test/parallel-timeline-flow.cjs [wide|compact|dpi2|large] [--baseline]
// Offline renderer integration. Only the four files under test are substituted in baseline mode.
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { spawnSync, execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const root = path.resolve(__dirname, '../../../..');
const parent = path.join(root, 'work/parallel-timeline-79/flow');
const sizes = { wide:[1480,860,1], compact:[820,620,1.5], dpi2:[820,620,2], large:[2560,1368,1] };
const baseline = process.argv.includes('--baseline');
const mode = process.argv.find(arg => Object.hasOwn(sizes,arg)) || 'wide';
const [width,height,scale] = sizes[mode];
if (!process.versions.electron) {
  fs.mkdirSync(parent,{recursive:true});
  const dir = fs.mkdtempSync(path.join(parent,(baseline?'before-':'current-')+mode+'-'));
  const env = {...process.env, TMP:dir, TEMP:dir, TMPDIR:dir, APPDATA:dir, LOCALAPPDATA:dir};
  for (const key of Object.keys(env)) if (/^(RIPPLE_|ELECTRON_RUN_AS_NODE$)/.test(key)) delete env[key];
  console.log(dir);
  const child = spawnSync(require('electron'), ['--user-data-dir='+dir,'--mute-audio','--disable-background-networking',
    '--force-device-scale-factor='+scale,'--disable-renderer-backgrounding','--disable-features=HardwareMediaKeyHandling',
    __filename,mode,...(baseline?['--baseline']:[])], {cwd:root,env,stdio:'inherit',windowsHide:true,timeout:110000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app, BrowserWindow, session, ipcMain} = require('electron');
  const dir = process.env.TEMP;
  assert.equal(path.dirname(dir),parent);
  app.disableHardwareAcceleration();
  app.setPath('userData',dir);
  app.setPath('sessionData',dir);
  const evidence = {mode,baseline,checks:[],errors:[],blocked:[],permissions:[],served:[]};
  let win;
  const capture = async name => {
    win.webContents.invalidate();
    await win.webContents.executeJavaScript('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
    await wait(180);
    const shot = await win.webContents.capturePage();
    fs.writeFileSync(path.join(dir,name+'.png'),shot.toPNG());
  };
  function installBaseline(isolated) {
    const src = path.join(root,'src');
    const original = new Map(['playback-timeline.js','playback-timeline.css','segment-bookmarks.js','seek-control.js']
      .map(name=>[path.join(src,name),execFileSync('git',['show','HEAD:src/'+name],{cwd:root,windowsHide:true})]));
    const types = {'.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml',
      '.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2','.json':'application/json'};
    isolated.protocol.handle('file', async request=>{
      const file = fileURLToPath(request.url);
      if (!file.startsWith(src+path.sep)) return new Response(null,{status:403});
      const content = original.get(file);
      if (content) evidence.served.push(path.basename(file));
      try {
        return new Response(content || await fs.promises.readFile(file), {
          headers:{'content-type':types[path.extname(file)] || 'application/octet-stream'}
        });
      } catch { return new Response(null,{status:404}); }
    });
  }
  // A low-level fixed-frequency calibration signal. No audio device or external file is required.
  function signal(seconds) {
    const rate=16000, count=rate*seconds, data=Buffer.alloc(44+2*count);
    data.write('RIFF'); data.writeUInt32LE(data.length-8,4); data.write('WAVEfmt ',8);
    data.writeUInt32LE(16,16); data.writeUInt16LE(1,20); data.writeUInt16LE(1,22);
    data.writeUInt32LE(rate,24); data.writeUInt32LE(2*rate,28); data.writeUInt16LE(2,32);
    data.writeUInt16LE(16,34); data.write('data',36); data.writeUInt32LE(2*count,40);
    for(let i=0;i<count;i++)data.writeInt16LE(Math.round(35*Math.sin(i*2*Math.PI*240/rate)),44+i*2);
    return data.toString('base64');
  }
  async function run() {
    const isolated=session.fromPartition('timeline-flow');
    isolated.setPermissionCheckHandler(()=>false);
    isolated.setPermissionRequestHandler((wc,p,done)=>{evidence.permissions.push(p);done(false);});
    isolated.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},
      (req,done)=>{evidence.blocked.push(req.resourceType);done({cancel:true});});
    if (baseline) installBaseline(isolated);
    const preload = path.join(root,'src/preload.js');
    const lyrics='[00:00.20]纸面点亮一盏灯\n[00:02.00]把光分给窗沿\n[00:04.00]第二声回响\n[00:06.00]沿着弧线往回走\n[00:08.00]再听一次';
    const channels = [...fs.readFileSync(preload,'utf8').matchAll(/ipcRenderer\.invoke\('([^']+)'/g)].map(match=>match[1]);
    for (const name of new Set(channels)) ipcMain.handle(name,(_,scope,key)=>{
      if (name==='app:version') return 'test';
      if (name==='library:read') return {found:false};
      if (name==='cache:get') return String(key).startsWith('manual-lyric:') ? {lrc:lyrics} : null;
      if (name==='match:get') return null;
      if (name==='library:lyrics') return [];
      return {};
    });
    win=new BrowserWindow({width,height,frame:false,show:false,useContentSize:true,
      webPreferences:{preload,session:isolated,offscreen:true,sandbox:true,backgroundThrottling:false}});
    const wc=win.webContents;
    wc.setAudioMuted(true);
    wc.on('console-message',({message,lineNumber,sourceId})=>{
      if (/Uncaught|SyntaxError|TypeError|ReferenceError/.test(message)) evidence.errors.push([message.slice(0,180),lineNumber,path.basename(sourceId)]);
    });
    wc.debugger.attach('1.3');
    const call=(cmd,args)=>wc.debugger.sendCommand(cmd,args);
    const ev=(fn,...args)=>wc.executeJavaScript(typeof fn==='string'?fn:'('+fn+')(...'+JSON.stringify(args)+')');
    async function until(predicate,ms=15000){
      const end=Date.now()+ms;
      while(Date.now()<end){ if(await ev(predicate))return; await wait(45); }
      throw Error('Timed out at '+predicate);
    }
    function check(name,ok,value,changed=false){
      evidence.checks.push({name,ok,value});
      console.log(ok?'PASS':changed&&baseline?'BEFORE':'FAIL',name,JSON.stringify(value??''));
      if (!baseline || !changed) assert.ok(ok,name);
    }
    async function point(selector,ratio=.5){
      await ev(s=>document.querySelector(s).scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'}),selector);
      wc.invalidate();
      await ev("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))");
      await wait(85);
      const p=await ev((s,f)=>{
        const el=document.querySelector(s),r=el.getBoundingClientRect(),x=r.left+r.width*f,y=r.top+r.height/2;
        const hit=document.elementFromPoint(x,y);
        return {x,y,ok:el.contains(hit)&&!el.disabled,hit:hit?.id||hit?.className};
      },selector,ratio);
      assert.ok(p.ok,selector+' unreachable '+JSON.stringify(p));
      return {x:p.x,y:p.y};
    }
    const mouse=(type,p,buttons=0)=>call('Input.dispatchMouseEvent',{type,...p,buttons,
      button:buttons||type==='mouseReleased'?'left':'none',clickCount:type==='mouseMoved'?0:1});
    async function click(s,f=.5,delay=180){
      let p=await point(s,f);
      await mouse('mouseMoved',p);
      // The popover re-anchors as the filtered list grows or shrinks.
      if(s.startsWith('#playbackTimeline')){
        const actual=await point(s,f);
        if(actual.y!==p.y||actual.x!==p.x){p=actual;await mouse('mouseMoved',p);}
      }
      await mouse('mousePressed',p,1); await mouse('mouseReleased',p);
      await wait(delay);
    }
    async function key(key,code,modifiers=0){
      for (const type of ['keyDown','keyUp']) await call('Input.dispatchKeyEvent',{type,key,
        code:key.length===1?'Key'+key.toUpperCase():key,windowsVirtualKeyCode:code,modifiers,
        text:type==='keyDown'&&key==='Enter'?'\r':''});
      await wait(120);
    }
    async function fill(selector,text){
      await click(selector);
      await key('a',65,2);
      await call('Input.insertText',{text});
      await wait(110);
    }
    const seekTo=async t=>{
      await ev(time=>{audio.currentTime=time;},t);
      await until('!audio.seeking');
      await ev('updateProgress()');
    };
    const select=async(index,queue)=>{
      await ev((i,id)=>{selectTrack(i,false,{queueEntryId:id,startFromBeginning:true});},index,queue);
      await until('audio.readyState>=2 && audio.seekable.length && !audio.seeking && state.lyrics.length===5 && !$("#seek").disabled');
      await wait(170);
    };
    const read=()=>ev(()=>({time:audio.currentTime,clock:MusicSpace.clock(),label:$('#currentTime').textContent,
      seek:$('#seek').value,mini:$('#miniSeek').value,preview:!$('#seekPreview').hidden,dragging:state.draggingSeek,
      loop:ListeningTools.status(),playing:!audio.paused,marks:SegmentBookmarks.list().length,focus:document.activeElement.id}));
    const boot=async()=>{
      console.log('loading renderer');await win.loadFile(path.join(root,'src/index.html'));console.log('renderer loaded');
      wc.send('window:firstShow');
      await until("!document.body.classList.contains('app-booting')");
      await ev('EntryMotion.finished.then(()=>true)');
      await ev(sound=>{
        const src=()=>URL.createObjectURL(new Blob([Uint8Array.from(atob(sound),c=>c.charCodeAt(0))],{type:'audio/wav'}));
        state.tracks=['t-one','t-two'].map((id,i)=>({id,path:'fixture/'+id+'.wav',url:src(),lyricSongId:'fixture',
          title:'弧线练习',artist:'测试信号',album:'拾光',duration:10,contentFingerprint:(i?'b':'a').repeat(64)}));
        state.autoHide=false;state.comfortMotion=true;syncComfortMotion();
        state.lyricScaleLite=state.lyricScaleImmersive=140;applyLyricScale();
        switchView('player',{transition:false});
      },signal(10));
      await select(0,'slot-one');
      await wait(400);
      await ev(()=>{window.clicks=[]; for(const type of ['pointerdown','pointerup','click']) document.addEventListener(type,e=>clicks.push([type,e.target.id||e.target.tagName,e.clientX,e.clientY]),true);});
    };
    await boot();
    if (baseline) assert.equal(new Set(evidence.served).size,4);
    evidence.viewport=await ev('[innerWidth,innerHeight,devicePixelRatio]');
    console.log(evidence.viewport);
    check('isolated renderer',wc.isAudioMuted()&&await ev('audio.duration===10 && !SegmentBookmarks.list().length'),await read());
    await seekTo(1);
    await ev("$('#seek').focus()");
    await key('ArrowRight',39);
    const step=await read();
    check('10 ms keyboard step',Math.abs(step.time-1.01)<.0001&&step.seek==='101'&&step.mini==='101',step,true);
    await click('#seek',.32);
    await until('!audio.seeking');
    const clickAt=await read();
    check('native seek and both sliders',clickAt.time>2.7&&clickAt.time<3.7&&clickAt.seek===clickAt.mini&&!clickAt.dragging,clickAt);
    await click('#currentTime');
    await until("$('#playbackTimelineMenu').matches(':popover-open')");
    await capture('timeline');
    await fill('#playbackTimelineSearch','回响');
    await key('ArrowDown',40);
    check('one matching lyric focused',await ev("$('#playbackTimelineRows').childElementCount===1 && document.activeElement.dataset.cue==='2'"));
    await key('Enter',13);
    const result=await read();
    check('search jumps to precise cue',Math.abs(result.time-4)<.0001,result);
    await wait(450);
    await click('#playbackTimelineReturn',.5,390);
    const previous=await read();
    check('return to prior exact position',Math.abs(previous.time-clickAt.time)<.0001,previous);
    await click('#playbackTimelineLocate');
    await click('#playbackTimelineSave');
    check('point saved at current clock',await ev(t=>SegmentBookmarks.list().length===1&&SegmentBookmarks.list()[0].startSeconds===t,clickAt.time));
    await ev(()=>{
      window.loopTimes=[];
      audio.addEventListener('seeked',()=>window.loopTimes.push(audio.currentTime));
    });
    await click('#playbackTimelineLoop');
    await until('ListeningTools.looping() && !audio.paused && loopTimes.length>=2');
    const loops=await ev('({seeks:loopTimes.slice(),...ListeningTools.status()})');
    check('two cycles return to A',loops.a===2&&loops.b===4&&loops.seeks.slice(-2).every(t=>Math.abs(t-2)<.21),loops);
    await ev("PlaybackTimeline.jump(2.7)");
    await until("!audio.seeking");
    const inside=await read();
    check('inside loop preserves playback',inside.loop.enabled&&inside.playing&&inside.time>=2.69&&inside.time<4,inside);
    await ev("PlaybackTimeline.jump(7.2)");
    await wait(320);
    const outside=await read();
    check('playing: seek outside loop stays there',!outside.loop.enabled&&outside.loop.a===2&&outside.loop.b===4&&outside.time>=7.19,outside,true);
    await ev('setPlaybackIntent(false); audio.pause(); ListeningTools.clear();');
    await key('Escape',27);
    await until("$('#playbackTimelineMenu').hidden");
    await seekTo(1.25);
    if (await ev("!!$('#listeningToolsButton').closest('#transportPalette')")) await click('#transportMore');
    await click('#listeningToolsButton');
    await until("$('#abMenu').matches(':popover-open')");
    await click('#loopSetA');
    await seekTo(3.75);
    await click('#loopSetB');
    await click('#loopToggle');
    const ab=await read();
    check('A/B panel applies selection',ab.loop.enabled&&ab.loop.a===1.25&&ab.loop.b===3.75,ab);
    await capture('ab');
    await key('Escape',27);
    await until("$('#abMenu').hidden");
    await click('#coverWrap',.5,460);
    await click('#detailMarks');
    await wait(460);
    await click('#bookmarkSaveAB');
    const saved=await ev("SegmentBookmarks.list().find(e=>e.endSeconds!=null)");
    check('stored A/B endpoints',saved?.startSeconds===1.25&&saved?.endSeconds===3.75,[saved?.startSeconds,saved?.endSeconds]);
    await capture('bookmarks');
    const edit='.bookmark-row:first-child [data-bookmark-edit]';
    await click(edit);
    await fill('#bookmarkLabel','撤销这次修改');
    await key('Escape',27);
    const canceled=await ev(()=>({open:SegmentBookmarks.editorOpen(),focus:!!document.activeElement.dataset.bookmarkEdit,original:SegmentBookmarks.list().every(e=>e.label!=='撤销这次修改')}));
    check('cancel restores focus and original entry',!canceled.open&&canceled.focus&&canceled.original,canceled);
    await ev("ListeningTools.clear()");
    await seekTo(2.4);
    await ev("window.loopTimes=[]");
    await click('.bookmark-row:first-child button:nth-child(2)');
    await until('!audio.paused && ListeningTools.looping()');
    const restart=await ev('({seeks:loopTimes.slice(),time:audio.currentTime})');
    check('play inside saved range starts at A',restart.seeks.some(t=>Math.abs(t-1.25)<.18),restart,true);
    await ev('setPlaybackIntent(false);audio.pause();ListeningTools.clear()');
    await click(edit);
    await fill('#bookmarkLabel','半秒记号');
    await fill('#bookmarkStart','0.07');
    await fill('#bookmarkEnd','0.56');
    await click('#bookmarkEditor [type=submit]');
    const short=await ev(()=>({focused:document.activeElement.id,invalid:$('#bookmarkEnd').getAttribute('aria-invalid'),open:SegmentBookmarks.editorOpen()}));
    check('0.49 s blocked and field focused',short.open&&short.focused==='bookmarkEnd'&&short.invalid==='true',short);
    await fill('#bookmarkEnd','0.57');
    await click('#bookmarkEditor [type=submit]');
    const half=await ev(()=>{const mark=SegmentBookmarks.list().find(e=>e.label==='半秒记号');
      return {open:SegmentBookmarks.editorOpen(),valid:!!mark&&ListeningTools.validSegment(mark.startSeconds,mark.endSeconds,MusicSpace.duration()),
        a:mark?.startSeconds,b:mark?.endSeconds};});
    check('0.50 s saved and loopable',!half.open&&half.valid&&Math.abs(half.a-.07)<1e-8&&half.b===.57,half,true);
    if (half.open) await key('Escape',27);
    await click('#bookmarkAddPoint');
    await fill('#bookmarkLabel','不应跨到下一首');
    await select(0,'slot-two');
    const after=await ev(()=>({open:SegmentBookmarks.editorOpen(),count:SegmentBookmarks.list().length,focus:document.activeElement.id,
      old:SegmentBookmarks.list().some(e=>e.label==='不应跨到下一首')}));
    check('reselect same song cancels unsaved edit',!after.open&&!after.old&&after.count===2&&after.focus==='trackDetailClose',after);
    await click('#trackDetailClose');
    await wait(400);
    await select(1,'slot-three');
    const other=await read();
    check('different audio, same title',other.marks===0&&!other.loop.enabled&&!other.loop.a,other);
    const p=await point('#seek',.62),q=await point('#seek',.84);
    await mouse('mousePressed',p,1);await mouse('mouseMoved',q,1);
    await until('state.draggingSeek && !$("#seekPreview").hidden');
    await capture('drag');
    await select(0,'slot-four');
    await mouse('mouseReleased',q);
    await wait(240);
    const late=await read();
    check('late release cannot seek new song',late.marks===2&&late.time===0&&!late.dragging&&!late.preview,late);
    const beforeReload=await ev("localStorage.getItem('ripple-segment-bookmarks')");
    await boot();
    const restored=await ev(raw=>({unchanged:localStorage.getItem('ripple-segment-bookmarks')===raw,
      count:SegmentBookmarks.list().length,markerCount:$('#bookmarkMarkers').childElementCount}),beforeReload);
    check('in-memory profile reload',restored.unchanged&&restored.count===2&&restored.markerCount===2,restored);
    const offset=await ev(()=>{
      $('#lyricLater').click();
      const ms=ListeningTools.offset();
      const mark=SegmentBookmarks.lyricAction('save',1);
      $('#lyricOffsetReset').click();
      const value=SegmentBookmarks.list().find(m=>m.id===mark.id);
      return {ms,reset:ListeningTools.offset(),start:value?.startSeconds,end:value?.endSeconds};
    });
    check('offset applied once and saved as absolute media time',offset.ms===100&&offset.reset===0&&offset.start===2.1&&offset.end===4.1,offset);
    await click('#currentTime');
    await until("$('#playbackTimelineMenu').matches(':popover-open')");
    await fill('#playbackTimelineSearch','窗沿');
    await click('#playbackTimelineRows [data-bookmark]');
    const bookmarkTime=await read();
    check('filtered bookmark jump ignores later offset reset',Math.abs(bookmarkTime.time-2.1)<.0001,bookmarkTime);
    check('no real requests, device prompts or uncaught errors',!evidence.blocked.length&&!evidence.permissions.length&&!evidence.errors.length,evidence.errors);
  }
  app.whenReady().then(run).catch(async error=>{
    evidence.failure=error.message;
    console.error(error,evidence.errors);
    if(win)console.log(await win.webContents.executeJavaScript("window.clicks?.slice(-15)").catch(()=>[]));
    if(win)await capture('failure').catch(()=>{});
  }).finally(()=>{
    fs.writeFileSync(path.join(dir,'flow.json'),JSON.stringify(evidence,null,2));
    app.exit(evidence.failure?1:0);
  });
}

'use strict';
// Run with node. Exercise the production preload bridges without touching a
// daily profile, registering system shortcuts, or opening a physical output.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {setTimeout: delay} = require('node:timers/promises');
const root = path.resolve(__dirname, '../../../..');
const base = path.join(root,'work/parallel-windows-79/integration');
if (!process.versions.electron) {
  fs.mkdirSync(base,{recursive:true});
  const dir = fs.mkdtempSync(path.join(base,'check-'));
  const profile = path.join(dir,'profile');
  fs.mkdirSync(profile);
  console.log('Results:',dir);
  const env={...process.env,TMP:dir,TEMP:dir,APPDATA:profile,LOCALAPPDATA:profile,
    RIPPLE_NATIVE_QA:'background',RIPPLE_CAPTURE_PATH:'',RIPPLE_TUNE_CHECK:'',
    RIPPLE_CAPTURE_WIDTH:'1480',RIPPLE_CAPTURE_HEIGHT:'860'};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawnSync(require('electron'),[__filename,'--user-data-dir='+profile,
    '--remote-debugging-port=0','--mute-audio','--disable-background-networking'],
    {cwd:root,stdio:'inherit',windowsHide:true,env,timeout:120000});
  if (child.error) throw child.error;
  process.exit(child.status ?? 1);
}

const {app, BrowserWindow, globalShortcut} = require('electron');
const profile = app.commandLine.getSwitchValue('user-data-dir');
const dir = path.dirname(profile);
assert.equal(path.dirname(dir),base);
assert.equal(app.commandLine.getSwitchValue('remote-debugging-port'),'0');
assert.equal(process.env.RIPPLE_NATIVE_QA,'background');
assert(app.commandLine.hasSwitch('mute-audio'));
app.setPath('userData',profile);
app.setPath('sessionData',profile);
globalShortcut.register=()=>false;
const errors=[];
app.on('web-contents-created',(_,wc)=>{
  wc.on('console-message',event=>{
    if (/Uncaught|\[Ripple:error\]/.test(event.message)) errors.push(event.message);
  });
});
app.on('session-created',session=>{
  session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,done)=>done({cancel:true}));
});
require('../../../main.js');
const js=(w,code)=>w.webContents.executeJavaScript(code);
async function waitFor(read,name){
  const until=Date.now()+25000;
  do {
    const value=await read();
    if (value) return value;
    await delay(50);
  } while (Date.now()<until);
  throw new Error('Timeout: '+name+' '+JSON.stringify(errors));
}
const findWindow=file=>waitFor(()=>BrowserWindow.getAllWindows().find(w=>
  !w.isDestroyed() && w.isVisible() && !w.webContents.isLoadingMainFrame() &&
  w.webContents.getURL().endsWith('/'+file+'.html')),file);
async function shot(w,name){
  const image=await w.webContents.capturePage();
  assert(!image.isEmpty());
  fs.writeFileSync(path.join(dir,name+'.png'),image.toPNG());
  return image;
}
async function press(w,selector,key,code){
  const api=w.webContents.debugger;
  if(!api.isAttached()) api.attach('1.3');
  await js(w,"document.querySelector("+JSON.stringify(selector)+").focus()");
  for (const type of ['keyDown','keyUp']) await api.sendCommand('Input.dispatchKeyEvent',{
    type,key,code:key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code,
    text:key==='Enter' && type==='keyDown'?'\r':''
  });
}
const inPage=(win,fn,arg={})=>js(win,'('+fn+')('+JSON.stringify(arg)+')');
function loadTrack(){
  state.comfortMotion=true;
  state.lyricTrans=true;
  state.desktopLyricScale=140;
  document.getElementById('desktopLyricLayout').value='current-translation';
  state.tracks=[{id:'demo-window',title:'潮汐刻度',artist:'独立窗口联测',album:'冬日航线'}];
  state.current=0;
  state.trackSelectionGeneration++;
  setLyrics([{t:0,text:'风停在渡口，远处的船灯亮了',trans:'At the pier, the lights come on.'},
    {t:6,text:'下一班船靠岸'}]);
  RemoteControlUI.push(true);
  syncDesktopLyrics(true);
}
function changeTheme({theme,design,material}){
  Appearance.set(theme);
  document.body.dataset.design=design;
  state.material=material;
  state.matStrength=30;
  RemoteControlUI.push(true);
  syncDesktopLyrics(true);
}
function readSample({theme,design,material,selector}){
  const {body,documentElement:root}=document;
  if(root.dataset.theme!==theme || body.dataset.material!==material || body.dataset.design!==design)return;
  const e=document.querySelector(selector);
  const r=e.getBoundingClientRect();
  if(!e.textContent||!r.height)return;
  root.style.background=theme==='light'?'black':'white';
  const c=document.createElement('canvas').getContext('2d');
  c.fillStyle=getComputedStyle(e).color;
  c.fillRect(0,0,1,1);
  return {rgb:Array.from(c.getImageData(0,0,1,1).data.slice(0,3)),
    x:r.left+r.width*.88,y:r.top+r.height*.5,width:innerWidth,height:innerHeight,
    quiet:body.matches('[data-quiet],.reduced-motion')};
}
async function exitPending(){
  const task=WindowMotion.exit('close');
  const state=WindowMotion.inspect();
  await task;
  WindowMotion.reset();
  return state.pending;
}
function loadSilence(){
  const hz=8000, length=120*hz*2;
  const data=new DataView(new ArrayBuffer(44+length));
  const text=(at,word)=>Array.from(word).forEach((c,i)=>data.setUint8(at+i,c.charCodeAt(0)));
  text(0,'RIFF');text(8,'WAVEfmt ');text(36,'data');
  for(const [at,n] of [[4,length+36],[16,16],[24,hz],[28,hz*2],[40,length]])data.setUint32(at,n,true);
  for(const [at,n] of [[20,1],[22,1],[32,2],[34,16]])data.setUint16(at,n,true);
  audio.src=URL.createObjectURL(new Blob([data.buffer],{type:'audio/wav'}));
  audio.load();
}
// Compare the CSS text colour against a blank point on the same painted row.
function sampleContrast(image,{x,y,width,height,rgb}){
  const size=image.getSize(),bitmap=image.toBitmap();
  const offset=4*(Math.floor(y*size.height/height)*size.width+Math.floor(x*size.width/width));
  const [b,g,r,a]=bitmap.subarray(offset,offset+4);
  assert.equal(a,255);
  const luminance=channels=>channels.reduce((sum,c,i)=>{
    const s=c/255;
    return sum+[.2126,.7152,.0722][i]*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4);
  },.05);
  const bg=[r,g,b],ratio=luminance(rgb)/luminance(bg);
  return {bg,contrast:Number(Math.max(ratio,1/ratio).toFixed(2))};
}
async function run(){
  const host=await findWindow('index');
  const main=code=>js(host,code);
  await waitFor(()=>main("!!window.StageOutput && !!window.RemoteControlUI && !document.body.classList.contains('app-booting')"),'ready');
  await main("ripple.miniPlayerToggle()");
  await main("toggleDesktopLyrics()");
  const mini=await findWindow('mini-player');
  const lyrics=await findWindow('desktop-lyrics');
  await waitFor(()=>js(mini,"document.querySelector('#toggle').disabled"),'empty');
  await main("ripple.desktopLyricsOptions({surface:'panel',tools:false})");
  await inPage(host,loadTrack);
  await waitFor(()=>js(mini,"document.getElementById('title').textContent==='潮汐刻度'"),'title');
  await waitFor(()=>js(lyrics,"document.getElementById('mainLine').textContent.includes('渡口')"),'line');
  const checkArt=async w=>{
    const expected=await main("RecordArt.artwork(state.tracks[state.current])");
    const actual=await waitFor(()=>inPage(w,()=>{
      const img=document.getElementById('artImage');
      return !img.hidden && img.complete && img.naturalWidth && img.src;
    }),'decoded cover');
    assert(actual===expected,'cover differs from the host');
  };
  await checkArt(mini);
  const report = {samples:[],exit:[]};
  for(const theme of ['light','dark']){
    for(const design of ['glass','album']) for(const material of ['default','frosted','liquid']){
      const appearance={theme,design,material};
      await inPage(host,changeTheme,appearance);
      for(const [w,selector,name] of [[mini,'#artist','mini'],[lyrics,'#transLine','desktop']]){
        const info=await waitFor(()=>inPage(w,readSample,{...appearance,selector}),'palette '+name);
        await delay(75);
        const image=await shot(w,[name,theme,design,material].join('-'));
        report.samples.push({name,...appearance,...info,...sampleContrast(image,info),image:image.getSize()});
      }
    }
  }
  for(const w of [mini,lyrics]){
    report.exit.push(await inPage(w,exitPending));
  }
  console.log('Minimum contrast',Math.min(...report.samples.map(s=>s.contrast)),'exit',report.exit);
  assert.deepEqual(report.exit,[false,false]);
  for(const {name,theme,design,material,quiet,contrast} of report.samples){
    assert(quiet && contrast>=4.5,[name,theme,design,material,contrast].join(' '));
  }

  // An in-memory, silent PCM fixture gives all three windows the same real
  // paused media clock. It contains no audio from a user library or device.
  await inPage(host,loadSilence);
  await waitFor(()=>js(mini,"!document.getElementById('seek').disabled"),'seek enabled');
  // Exercise overlapping IPC calls with the preview target only. A stale
  // completion must not destroy the replacement or change host throttling.
  const throttle=host.webContents.getBackgroundThrottling();
  const handover=await main(`Promise.all([ripple.stageControl('open',null),
    ripple.stageControl('close'),ripple.stageControl('open',null)])`);
  assert.equal(handover[0],null);
  assert.equal(handover[1].active,false);
  assert.equal(handover[2].active,true);
  assert.equal(handover[2].displayId,null);
  assert.equal(host.webContents.getBackgroundThrottling(),false);
  report.handover=handover;
  const stage=await findWindow('stage-view');
  const out=code=>js(stage,code);
  await waitFor(()=>out("StageView.inspect().ready"),'stage ready');
  assert.equal(await out("document.querySelectorAll('audio,video').length"),0);
  assert.equal(await out("typeof ripple"),"undefined");
  assert.equal(await main("StageOutput.inspect().displayId"),null);
  await main("StageOutput.open()");
  await press(host,'#projectionSize','End',35);
  await press(host,'#projectionInset','End',35);
  await waitFor(()=>out("document.getElementById('projectionSubtitles').style.getPropertyValue('--inset')==='18%'"),'inset');
  assert.equal(await main("document.getElementById('projectionSize').value"),'180');
  await delay(300);
  await shot(host,'stage-controls');
  await shot(stage,'stage-first');
  await press(mini,'#seek','PageUp',33);
  await waitFor(()=>main("!audio.seeking && MusicSpace.clock()>6"),'mini seek');
  await waitFor(()=>js(lyrics,"document.getElementById('mainLine').textContent==='下一班船靠岸'"),'lyric seek');
  await waitFor(()=>out("StageView.inspect().index===1 && document.getElementById('projectionSubtitles').firstChild.textContent==='下一班船靠岸'"),'stage seek');
  const time=await main("MusicSpace.clock()");
  const position=await js(mini,"Number(document.getElementById('seek').value)*.12");
  const stats=await out("StageView.inspect()");
  const label=await js(lyrics,"document.getElementById('mainLine').textContent");
  assert(Math.abs(time-position)<.13 && Math.abs(time-stats.time)<.05);
  assert.equal(stats.error,'');
  assert.equal(await main("state.desktopLyricScale"),140);
  report.seek={time,position,label,stats};
  console.log('Synchronized seek',report.seek);
  for(const [name,w] of [['mini',mini],['desktop',lyrics],['stage',stage]]) await shot(w,name+'-seek');

  // Return control to the original host without enabling the hidden toolbar
  // or needing any system shortcut. Re-open from the same isolated profile.
  stage.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});
  await waitFor(()=>main("!StageOutput.inspect().active"),'Esc');
  assert(stage.isDestroyed());
  assert.equal(await main("!document.getElementById('projectionStart').disabled"),true);
  await main("document.getElementById('projectionDialog').close()");
  await main("ripple.stageControl('open',null)");
  const again=await findWindow('stage-view');
  await waitFor(()=>js(again,"StageView.inspect().ready && StageView.inspect().index===1"),'reopen');
  await main("StageOutput.stop()");
  await waitFor(()=>main("!StageOutput.inspect().active"),'stop');
  assert(again.isDestroyed());
  assert.equal(host.webContents.getBackgroundThrottling(),throttle);
  assert.equal(await main("MusicSpace.clock()"),time);
  await main("document.getElementById('desktopLyricsLock').click()");
  await waitFor(()=>js(lyrics,"!document.getElementById('lyricShell').classList.contains('locked')"),'host unlock');
  await press(lyrics,'[data-action=lock]','Enter',13);
  await waitFor(()=>main("state.desktopLyrics.locked && !state.desktopLyrics.tools"),'full click-through');
  await waitFor(()=>js(lyrics,"document.getElementById('lyricShell').classList.contains('locked') && document.body.hasAttribute('data-fully-clear')"),'locked');
  await main("document.getElementById('desktopLyricsLock').click()");
  await waitFor(()=>js(lyrics,"document.activeElement?.dataset.action==='lock'"),'focus restored');
  await shot(lyrics,'desktop-unlock');
  report.unlock={fullClickThrough:true,focus:await js(lyrics,'document.activeElement.dataset.action')};
  // Both auxiliary control surfaces can change the same muted transport.
  await press(mini,'#toggle','Enter',13);
  await waitFor(()=>main("!audio.paused && MusicSpace.clock()>12.4"),'start from mini');
  await waitFor(()=>js(lyrics,"document.getElementById('desktopPlay').hasAttribute('data-playing')"),'lyrics playing');
  await press(lyrics,'#desktopPlay','Enter',13);
  await waitFor(()=>main("audio.paused"),'pause from lyrics');
  await waitFor(()=>js(mini,"document.getElementById('toggle').getAttribute('aria-pressed')==='false'"),'mini paused');
  report.paused=await main("MusicSpace.clock()");
  assert(report.paused>time);
  await main("ripple.desktopLyricsToggle(false)");
  assert(!lyrics.isVisible());
  await main("ripple.desktopLyricsToggle(true)");
  await waitFor(()=>js(lyrics,"getComputedStyle(document.getElementById('lyricShell')).opacity==='1'"),'visible on return');
  await press(mini,'#form','Enter',13);
  await waitFor(()=>js(mini,"document.documentElement.dataset.form==='pill'"),'pill');
  await main("ripple.miniPlayerToggle()");
  assert(mini.isDestroyed());
  await main("ripple.miniPlayerToggle()");
  const reopened=await findWindow('mini-player');
  await waitFor(()=>js(reopened,"document.documentElement.dataset.form==='pill' && !document.getElementById('seek').disabled"),'mini reopen');
  await checkArt(reopened);
  await js(reopened,"new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))");
  await shot(reopened,'mini-reopen');
  report.recovery={stageStopped:true,lyricsVisible:lyrics.isVisible(),miniLayout:'pill',sameCover:true};
  const enabled=await main("state.comfortMotion=false;RemoteControlUI.push(true);syncDesktopLyrics(true);motionAllowed()");
  report.normalExit=[];
  for(const w of [reopened,lyrics]){
    await waitFor(()=>js(w,"document.body.matches('[data-quiet],.reduced-motion')!=="+enabled),'motion preference');
    report.normalExit.push(await inPage(w,exitPending));
  }
  assert.deepEqual(report.normalExit,[enabled,enabled]);
  fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify({...report,errors},null,2));
  assert.deepEqual(errors,[]);
}
const deadline=setTimeout(()=>{console.error('Window test timed out');app.exit(1)},90000);
app.whenReady().then(run).then(()=>{clearTimeout(deadline);console.log('[PASS] Window integration');app.exit(0)},
  error=>{console.error(error,errors);app.exit(1)});

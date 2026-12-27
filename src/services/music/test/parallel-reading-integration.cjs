'use strict';
// node src/services/music/test/parallel-reading-integration.cjs [small|wide|max|dpi2] [anchor|paper|reader|stress|deck]
// Drive the source app in an isolated, muted Electron process. No installed profile or shared QA directories.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const root = path.resolve(__dirname, '../../../..');
const [size = 'small', task = 'anchor'] = process.argv.slice(2);
const [width,height,dpr] = {small:[820,620,1.5], wide:[1480,860,1], max:[2560,1368,1], dpi2:[1180,780,2]}[size];
if (!['anchor','paper','reader','stress','deck'].includes(task)) throw Error('Unknown scenario');
const dir = path.join(root,'work/parallel-reading-79/integration');
fs.mkdirSync(dir,{recursive:true});
const out = fs.mkdtempSync(path.join(dir,task+'-'+size+'-'));
const env = {...process.env, TEMP:out,TMP:out,TMPDIR:out,APPDATA:out,LOCALAPPDATA:out};
for (const key of Object.keys(env)) if (/^RIPPLE_|^ELECTRON_RUN_AS_NODE$/.test(key)) delete env[key];
Object.assign(env,{RIPPLE_NATIVE_QA:'background',RIPPLE_SKIP_GUIDE:'1',RIPPLE_CAPTURE_WIDTH:String(width),RIPPLE_CAPTURE_HEIGHT:String(height)});
const report = {task,size,checks:[],errors:[],screenshots:[]};
console.log(out);
const child = spawn(require('electron'), [root,'--user-data-dir='+path.join(out,'profile'),
  '--force-device-scale-factor='+dpr,'--remote-debugging-port=0','--mute-audio',
  '--disable-background-networking','--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding','--disable-background-timer-throttling',
  '--disable-features=CalculateNativeWinOcclusion,HardwareMediaKeyHandling'],
  {cwd:root,env,windowsHide:true,stdio:['ignore','ignore','pipe']});
let port, ws, seq=0;
child.stderr.on('data',s=>{port ||= /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(String(s))?.[1]});
const pending=new Map();
async function until(fn,label,ms=12500) {
  for (const end=Date.now()+ms;Date.now()<end;) {
    if(child.exitCode!==null)throw Error('App closed at '+label);
    const result=await fn();
    if(result)return result;
    await wait(65);
  }
  throw Error('Timeout at '+label);
}
async function connect(){
  const target=await until(async()=>{
    if(!port)return;
    const list=await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json()).catch(()=>[]);
    return list.find(p=>p.type==='page'&&p.url.endsWith('/src/index.html'));
  },'native window',30000);
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  ws.onmessage=({data})=>{
    const {id,result,error,method,params}=JSON.parse(data);
    if(method==='Runtime.exceptionThrown')report.errors.push(params.exceptionDetails.exception?.description||params.exceptionDetails.text);
    const reply=pending.get(id);
    if(!reply)return;
    pending.delete(id);
    if(error)reply.reject(Error(error.message));else reply.resolve(result);
  };
  ws.onclose=()=>{for(const p of pending.values())p.reject(Error('Inspector closed'));pending.clear()};
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['http://*','https://*']});
  await call('Emulation.setFocusEmulationEnabled',{enabled:true});
}
function call(method,params={}) {
  return new Promise((resolve,reject)=>{
    const id=++seq;
    pending.set(id,{resolve,reject});
    ws.send(JSON.stringify({id,method,params}));
  });
}
async function evaluate(expression){
  const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
  return r.result.value;
}
const run=(fn,...args)=>evaluate('('+fn+')(...'+JSON.stringify(args)+')');
function assert(pass,label){
  if(!pass)throw Error(label);
  report.checks.push(label);
}
async function capture(name){
  await wait(90);
  const frame=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(frame.data,'base64'));
  report.screenshots.push(name+'.png');
}
async function click(selector){
  const point=await run(s=>{
    const el=document.querySelector(s);
    if(!el||el.disabled) return null;
    el.scrollIntoView({block:'nearest'});
    const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
    return el.contains(document.elementFromPoint(x,y))?{x,y}:null;
  },selector);
  assert(point,'Pointer reaches '+selector);
  for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});
  await wait(130);
}
async function key(key,code,windowsVirtualKeyCode){
  for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode});
  await wait(160);
}
async function importAudio(){
  await run(async files=>{
    const tracks=await ripple.importAudioPaths(files);
    if(tracks.length!==2)throw Error('Missing test signals');
    state.tracks=tracks;
    for(const t of tracks){await ripple.matchSelect({trackId:t.id,pure:true});t.userConfirmed=true}
    selectTrack(0,false,{deferEnrichment:true});
    ensureAudioAnalysis();
    state.volume=0;applyMasterGain();audio.loop=true;
  },['tone.wav','calibration-second.wav'].map(n=>path.join(root,'tools/fixtures/audio',n)));
  await until(()=>evaluate("Number.isFinite(audio.duration)&&state.lyricEmptyReason==='pure'"),'fixture load');
}
async function main(){
  await connect();
  await until(()=>evaluate("document.readyState==='complete'&&!document.body.classList.contains('app-booting')&&window.ListeningStudio?.ready"),'boot',30000);
  report.viewport=await run(()=>{
    Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});
    state.autoHide=state.autoRotate=false;setFrameRateLimit(60,false);
    closePanel();closeTrackDetail();switchView('player',{transition:false});
    return [innerWidth,innerHeight,devicePixelRatio,document.hidden];
  });
  assert(report.viewport[2]===dpr&&!report.viewport[3],'Isolated visible renderer at requested scale');
  if(task==='anchor'||task==='paper'){
    await importAudio();
    if(task==='paper')await paper();else await anchors();
  }else{
    process.env.RIPPLE_REVIEW_READING_STRESS=task==='stress'?'1':'0';
    await require(path.join(root,'tools/ui-review/index.cjs'))({
      task:task==='stress'?'reader':task,wait,call,evaluate,click,capture,key,importAudio,assert,report,out
    });
  }
  assert(!report.errors.length,'No uncaught renderer errors');
  report.ok=true;
}
const deadline=setTimeout(()=>child.kill(),180000);
main().catch(async e=>{
  report.failure=e.stack;process.exitCode=1;
  console.error(e);
  if(ws?.readyState===1)await capture('failure').catch(()=>{});
}).finally(async()=>{
  fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2));
  console.log(report.viewport,report.checks.length,'checks',report.errors);
  if(ws?.readyState===1){
    await call('Runtime.evaluate',{expression:"ripple.windowAction('close')"}).catch(()=>{});
    ws.close();
  }
  clearTimeout(deadline);
  if(child.exitCode===null)setTimeout(()=>{if(child.exitCode===null)child.kill()},3500).unref();
});

async function anchors(){
  await run(()=>{
    PlaybackPreferences.set('autoHide',false);
    PlaybackPreferences.set('lyricTrans',true);
    ListeningDesign.go('lyrics');
    ListeningStudio.setReadingStyle('compact');
    const lines=Array.from({length:56},(_,i)=>({
      t:i*.135,
      text:String(i+1).padStart(2,'0')+'　'+['远山落在浅色的水面','渡口最后一班船正在靠岸','一只白鸟掠过平静的长河','风轻轻翻过了书页'][i%4],
      trans:i===47?'The last crossing':'The river at dusk'
    }));
    setLyrics(lines);MusicSpace.seek(.58);
  });
  await wait(880);
  const probe=()=>run(()=>{
    const f=document.getElementById('lyricStageBody').getBoundingClientRect();
    const lines=[...document.querySelectorAll('#lyricLines .lyric-line')];
    const mid=f.y+f.height/2;
    const row=lines.find(n=>n.hasAttribute('data-reading-anchor'))||lines.find(n=>n.getBoundingClientRect().bottom>=mid);
    return {style:MusicSpace.style,row:Number(row?.dataset.lineNumber),offset:Math.round(row?.getBoundingClientRect().top-mid),
      active:state.lyricIndex+1,time:MusicSpace.clock(),following:ListeningStudio.inspect().follow};
  });
  const checkpoints=report.anchors={};
  const record=async name=>{
    await wait(470);
    const point=checkpoints[name]=await probe();
    console.log(name,point.row,point.time);
    if(['browse','find-return','performance','larger','shrink','turnscale','lightfield','follow'].includes(name))await capture(name);
  };
  const at=await run(()=>{
    const rect=document.querySelector('#lyricStageBody').getBoundingClientRect();
    return {x:Math.round(rect.x+rect.width*.55),y:Math.round(rect.y+rect.height*.54)};
  });
  for(let i=0;i<4;i++){
    await call('Input.dispatchMouseEvent',{type:'mouseWheel',...at,deltaX:0,deltaY:264});
    await wait(140);
  }
  await record('browse');
  await click('#lyricFindOpen');
  await call('Input.insertText',{text:'last crossing'});
  await wait(380);
  assert(await evaluate("document.querySelector('#lyricLines [data-find-current]')?.dataset.lineNumber==='48'"),'Match a distant translation');
  await click('#lyricFindClose');
  await record('find-return');
  for(const id of await evaluate("ReadingLayout.modes.map(([id])=>id).filter(id=>id!=='lightfield').concat('lightfield')")){
    await run(id=>ListeningStudio.setReadingStyle(id),id);
    await record(id);
    if(id==='performance'){
      await run(()=>ListeningStudio.quickWrite('size',140));
      await record('larger');
      // Read near the bottom of the line before shrinking. A viewport-based
      // offset can now land in the next line, even if centred cases pass.
      const dy=await run(n=>{
        const frame=document.getElementById('lyricStageBody').getBoundingClientRect();
        const row=document.getElementById('lyricLines').children[n-1].getBoundingClientRect();
        return Math.round(row.top+row.height*.84-frame.y-frame.height*.5);
      },checkpoints.browse.row);
      await call('Input.dispatchMouseEvent',{type:'mouseWheel',...at,deltaX:0,deltaY:dy});
      await record('lower');
      await run(()=>ListeningStudio.quickWrite('size',75));
      await record('shrink');
      await run(()=>ListeningStudio.quickWrite('size',140));
      await record('expand');
      await run(()=>ListeningStudio.quickWrite('size',100));
      await record('original');
    }
  }
  await click('#readingFollow');
  await record('follow');
  const {browse,follow}=checkpoints;
  assert(browse.row>browse.active+3&&!browse.following,'Native wheel suspends follow');
  for(const [name,v]of Object.entries(checkpoints)){
    assert(Math.abs(browse.time-v.time)<.002&&v.active===browse.active,'No seek at '+name);
    if(name!=='follow')assert(v.row===browse.row&&!v.following,'Manual row preserved at '+name);
  }
  assert(follow.row===follow.active&&follow.following,'Resume follows the active row');

  // In prose several short cues can share a baseline. The fourth cue
  // must survive both a layout round trip and an undo outside the reader.
  await run(()=>{
    setLyrics(Array.from({length:60},(_,i)=>({t:i*.12,text:['远山','无声','天色','微明'][i%4]+(i+1)})));
    MusicSpace.seek(2.31);
  });
  await wait(540);
  await key('PageDown','PageDown',34);
  const shared=report.sharedLine={before:await probe()};
  await run(()=>ListeningStudio.setReadingStyle('prose'));
  await wait(500);
  await run(()=>ListeningStudio.setReadingStyle('lightfield'));
  await wait(530);
  shared.after=await probe();
  await run(()=>ListeningStudio.setReadingStyle('compact'));
  await wait(410);
  await run(()=>ListeningStudio.setReadingStyle('performance'));
  await wait(510);
  shared.leaving=await probe();
  await run(()=>ListeningDesign.go('standard'));
  await wait(650);
  await run(()=>EditSession.undo());
  await wait(230);
  await run(()=>ListeningDesign.go('lyrics'));
  await wait(730);
  shared.reentered=await probe();
  console.log(shared);
  assert(shared.before.row===24&&!shared.before.following,'PageDown selects the fourth cue in a paragraph');
  assert(shared.after.row===24&&!shared.after.following,'Keep selected cue across a shared baseline');
  assert(shared.leaving.row===24&&shared.reentered.style==='compact'&&shared.reentered.row===24&&
    !shared.reentered.following&&Math.abs(shared.reentered.time-shared.before.time)<.002,'Undo outside reader retains the manual cue');
}

async function paper(){
  const select=async style=>{
    await run(id=>ListeningStudio.set('stageStyle',id),style);
    await until(()=>run(id=>document.querySelector('.book-camera>.bound-book:not(.book-prepared,.book-edition-outgoing)')?.dataset.print===id,style),style);
    await wait(520);
  };
  const sample=()=>run(()=>{
    const host=document.querySelector('.book-camera>.bound-book:not(.book-prepared,.book-edition-outgoing)');
    const ink=host?.querySelector('.book-leaf:not(.book-underleaf) .book-current .book-ink-body:not(.book-ink-finish) .book-verse');
    const q=id=>document.getElementById(id);
    return {style:host?.dataset.print,free:!q('paperResume').hidden,zoom:new DOMMatrix(getComputedStyle(host.parentElement).transform).a,
      auto:q('paperAutoFocus').ariaPressed==='true',light:q('paperLight').ariaPressed==='true',
      aligned:!!ink&&ink.textContent===state.lyrics[state.lyricIndex]?.text,
      time:MusicSpace.clock(),index:state.lyricIndex,track:state.current,paused:audio.paused};
  });
  const observations=report.paper={};
  const inspect=async (name,auto,light,track=0)=>{
    await wait(220);
    const v=observations[name]=await sample();
    console.log(name,v);
    assert(v.auto===auto&&v.light===light&&!v.free,'Independent focus and light at '+name);
    assert(v.paused&&v.track===track&&v.aligned,'Correct paused track and cue at '+name);
    assert(auto?v.zoom>1.06:Math.abs(v.zoom-1)<.001,'Camera follows selected preference at '+name);
    await capture(name);
  };
  const fixture=async label=>{
    await run(label=>{
      const rows=Array.from({length:52},(_,i)=>({t:i*.14,text:label+'　'+(i+1)+'　'+['清早的风穿过渡口','山间薄雾落在木船上','河岸的灯光慢慢暗了','一声汽笛掠过屋顶'][i%4],trans:'The river at dawn'}));
      setLyrics(rows);MusicSpace.seek(.75);
    },label);
    await until(()=>evaluate('state.lyricIndex===5&&!audio.seeking'),'paused cue');
  };
  await run(()=>{
    PlaybackPreferences.set('autoHide',false);
    PlaybackPreferences.set('lyricTrans',true);
    ListeningDesign.go('stage');
  });
  await wait(600);
  await fixture('甲');
  await select('lyric_paper');
  await click('#paperWhole');
  await click('#paperLight');
  await inspect('news-full',false,false);
  await select('lyric_book');
  await inspect('book-auto',true,true);
  await click('#paperNext');
  await wait(160);
  const held=await sample();
  assert(held.free&&!held.aligned&&Math.abs(held.time-observations['book-auto'].time)<.002,'Manual page holds without seeking');
  await click('#paperResume');
  await inspect('book-resume',true,true);
  await select('lyric_paper');
  await inspect('news-return',false,false);
  await select('lyric_book');
  await click('#paperNext');
  await wait(250);
  assert((await sample()).free,'Manual browsing before switching track');
  await evaluate('selectTrack(1,false,{deferEnrichment:true})');
  await until(()=>evaluate("state.current===1&&state.lyricEmptyReason==='pure'&&Number.isFinite(audio.duration)"),'second track');
  await fixture('乙');
  await inspect('book-next-track',true,true,1);
  await run(()=>ListeningDesign.go('lyrics'));
  await wait(590);
  await run(()=>ListeningDesign.go('stage'));
  await wait(690);
  await inspect('book-reenter',true,true,1);
  await select('lyric_paper');
  await inspect('news-reenter',false,false,1);
}

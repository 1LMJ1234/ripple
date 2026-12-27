// Run with node tools/parallel-integration-queue.cjs from the project root.
// Local fixtures enter through the preload IPC boundary. No real main process.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {spawnSync} = require('node:child_process');
const root = path.dirname(__dirname);
const runId = process.env.RPI_RUN_ID || ('single-' + Date.now() + '-' + process.pid);
if (!/^[A-Za-z0-9_-]+$/.test(runId) || process.cwd() !== root) throw Error('Invalid run id or working directory');
const bridges=process.env.RPI_BRIDGES==='1';
const lane=bridges?'bridges':'queue';
const temp = path.join(root,'work','parallel-integration-79',lane,runId);
const out = path.join(root,'outputs','Ripple-并行优化-联测',lane,runId);
const write = (name, data) => fs.writeFileSync(path.join(out,name),data);
const delay = ms=>new Promise(resolve=>setTimeout(resolve,ms));
const result = {
  startedAt:new Date().toISOString(),runId,checks:[],issues:[],metrics:{},
  limitations:['使用内存 IPC、合成 WAV 和临时配置。未连接真实曲库、外部音源、账号或播放设备。','隐藏窗口、静音且使用软件渲染。耗时包含测试机器当前负载，不能代表现场听感或显示帧率。'],
  screenshots:[],actions:[],blocked:[],errors:[],events:[],late:[],snapshots:{}
};
function finish(err) {
  if(err) result.error=String(err.stack||err);
  result.endedAt=new Date().toISOString();
  const exit=result.exitCode=err?2:result.checks.some(c=>!c.ok)?1:0;
  const md=['# 本地搜索、歌单与连续播放','',result.startedAt+' → '+result.endedAt,'',
    '本轮通过隔离的预加载接口恢复模拟曲库，使用 Chromium 鼠标、滚轮和键盘输入操作实际播放页。一次「播放全部」建立常规队列，再从本地搜索插播一首，保留相邻重复项。主动延后旧曲的本地歌词响应，检查快速前进后能否保持新曲。','',
    '从 Ripple 根目录运行 '+String.fromCharCode(96)+'node tools/parallel-integration-queue.cjs'+String.fromCharCode(96)+' 可生成新的独立报告。','',
    '[逐步输入、媒体事件、队列及时间记录](result.json)','',
    ...result.checks.map(c=>'- '+(c.ok?'通过':'失败')+' · '+c.name+'　'+c.detail),
    ...(err?['','## 工具异常','','~~~',result.error,'~~~']:[]),
    ...result.issues.flatMap(i=>['','## '+i.severity+' · '+i.title,'',i.owner,'','1. '+i.steps,'2. 预期为'+i.expected,'3. 实际为'+i.actual,'4. '+i.suggestion]),
    ...(result.metrics.selectionIntervalsMs?['','五次点击触发的相邻选曲事件间隔分别为 '+result.metrics.selectionIntervalsMs.join('、')+' ms。此值包含自动化输入间隔与渲染调度，不代表音乐衔接耗时。']:[]),
    '','## 现场截图','',...result.screenshots.map(name=>'['+name+']('+name+')  '),'','## 范围','',...result.limitations.map(s=>'- '+s),''];
  write('report.md',md.join('\n'));
  write('result.json',JSON.stringify(result,null,2));
  return exit;
}
if (!process.versions.electron) {
  for(const dir of [out,temp]) {
    fs.mkdirSync(path.dirname(dir),{recursive:true});
    fs.mkdirSync(dir);
  }
  const env={...process.env,RPI_RUN_ID:runId,TEMP:temp,TMP:temp,APPDATA:temp,LOCALAPPDATA:temp};
  for (const key of Object.keys(env)) if (/^(ELECTRON_RUN_AS_NODE$|NODE_OPTIONS$|RIPPLE_)/i.test(key)) delete env[key];
  env.TMPDIR=temp;
  console.log(lane,out);
  const child=spawnSync(require('electron'),[
    '--disable-audio-output','--mute-audio','--disable-background-networking','--disable-component-update',
    '--disable-features=HardwareMediaKeyHandling,CalculateNativeWinOcclusion','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',
    '--disable-sync','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND','--force-device-scale-factor=1',
    '--user-data-dir='+temp,__filename],{cwd:root,env,stdio:'inherit',windowsHide:true,timeout:95000});
  process.exitCode=fs.existsSync(path.join(out,'result.json')) && !child.error ? child.status??2 :
    finish(child.error||Error('Electron process exited before report: '+child.status));
} else {
  const {app,BrowserWindow,ipcMain,session}=require('electron');
  if(process.env.TEMP!==temp) throw Error('Missing isolated profile');
  for (const key of ['appData','userData','sessionData','temp','logs','crashDumps']) app.setPath(key,temp);
  app.disableHardwareAcceleration();
  let win;
  const check=(name,ok,detail,issue)=>{
    result.checks.push({name,ok:!!ok,detail});
    console.log(ok?'PASS':'FAIL',name,detail);
    if(!ok && issue)result.issues.push({title:name,severity:'P2',owner:'曲库、搜索、歌单与队列组',actual:detail,...issue});
  };
  function wave(){
    const bytes=8000*45, wav=Buffer.alloc(bytes+44,128);
    wav.write('RIFF');wav.writeUInt32LE(bytes+36,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
    wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(8000,28);
    wav.writeUInt16LE(1,32);wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(bytes,40);
    for(let i=44;i<wav.length;i++)wav[i]=128+Math.round(2*Math.sin(i*2*Math.PI*200/8000));
    return wav;
  }
  // A hidden compositor can present a frame well after the renderer commits
  // state. Synchronize to real presentation opportunities before reading back.
  const frames=async()=>win.webContents.executeJavaScript(
    'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const snap=async label=>{
    if(label!=='failure')await frames();
    const file=label+'.png', img=await win.webContents.capturePage();
    if(img.isEmpty())throw Error('No capture for '+label);
    write(file,img.toPNG());result.screenshots.push(file);
  };
  async function run(){
    const s=session.fromPartition('offline-queue-'+runId);
    s.setPermissionCheckHandler(()=>false);
    s.setPermissionRequestHandler((_w,type,cb)=>{result.blocked.push(type);cb(false);});
    s.setDevicePermissionHandler(()=>false);
    s.webRequest.onBeforeRequest((req,cb)=>{
      const ok=/^(file:|data:|blob:|about:)/.test(req.url);
      if(!ok)result.blocked.push(req.resourceType+' '+req.url.split(':')[0]);
      cb({cancel:!ok});
    });
    const bytes=wave(),tracks=Array.from({length:48},(_,i)=>{
      const id='slot-'+i,file=path.join(temp,id+'.wav');
      fs.writeFileSync(file,bytes);
      return {id,title:'微澜 '+String(i).padStart(2,'0'),artist:'离线试音',album:'浅滩',duration:45,
        path:file,url:pathToFileURL(file).href,addedAt:500+i,matchFailedAt:Date.now()};
    });
    const order=[9,22,22,3,19,7,...Array.from({length:58},(_,i)=>(i*7+1)%39)];
    const items=order.map(i=>tracks[i]);
    items.splice(2,0,{id:'absent',title:'缺失曲目'});
    const playlists=Array.from({length:28},(_,i)=>({id:'list-'+i,name:'微澜 · 第 '+String(i).padStart(2,'0')+' 组',
      createdAt:i+500,items:(i===20?items:tracks.slice(i,i+4)).map(({id,title})=>({id,title}))}));
    let release;
    const delayed=new Promise(resolve=>release=resolve);
    const preload=path.join(root,'src','preload.js');
    const channels=new Set([...fs.readFileSync(preload,'utf8').matchAll(/ipcRenderer\.invoke\('([^']+)'/g)].map(m=>m[1]));
    for(const channel of channels)ipcMain.handle(channel,async(_e,a,b)=>{
      if(/^net:|^room:/.test(channel)&&!['net:taskCancel','net:streamCancel'].includes(channel))result.blocked.push(channel);
      if(channel==='app:version')return 'test';
      if(channel==='remoteControl:status')return {enabled:false};
      if(channel==='library:read')return {found:true,raw:JSON.stringify(tracks)};
      if(channel==='audio:localRead')return bytes;
      if(channel==='library:lyrics')return [];
      if(channel==='cache:get' && /^manual-lyric:slot-\d+$/.test(b)){
        const key=b.split(':')[1];
        if(key==='slot-3'){
          result.late.push({phase:'started',at:Date.now()});
          await delayed;
          result.late.push({phase:'released',at:Date.now()});
        }
        return {lrc:'[00:00.00]离线行 '+key+'\n[00:35.00]终行 '+key};
      }
      if(['cache:get','match:get','audio:loudnessGet'].includes(channel))return null;
      return {};
    });
    win=new BrowserWindow({width:1480,height:860,useContentSize:true,show:false,frame:false,
      webPreferences:{session:s,sandbox:true,contextIsolation:true,backgroundThrottling:false,preload}});
    const wc=win.webContents;
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    wc.setAudioMuted(true);
    wc.on('console-message',({message,lineNumber,sourceId})=>{
      if(/Uncaught|SyntaxError|ReferenceError|TypeError/.test(message))
        result.errors.push([message,lineNumber,path.basename(sourceId)]);
    });
    // Bootstrap the in-memory file: partition before installing CDP. A page
    // script registered on about:blank may not survive a renderer swap.
    const seed=path.join(temp,'seed.html');
    fs.writeFileSync(seed,'<!doctype html><meta charset=utf-8><title>Offline</title>');
    await win.loadFile(seed);
    wc.debugger.attach('1.3');
    const send=(method,args)=>wc.debugger.sendCommand(method,args);
    const ev=(fn,...args)=>wc.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')');
    const until=async(fn,...args)=>{
      for(let i=0;i<110;i++){
        const v=await ev(fn,...args);
        if(v)return v;
        await delay(64);
      }
      throw Error('Timeout '+fn+' '+JSON.stringify(args));
    };
    const point=async(selector,scroll=false)=>{
      if(scroll)await ev(sel=>document.querySelector(sel)?.scrollIntoView({block:'center',behavior:'instant'}),selector);
      return until(sel=>{
        const el=document.querySelector(sel);if(!el||el.disabled)return false;
        const r=el.getBoundingClientRect(),x=r.x+r.width*.5,y=r.y+r.height*.5;
        return el.contains(document.elementFromPoint(x,y))?{x,y}:false;
      },selector);
    };
    const click=async(selector,pause=190,scroll=false)=>{
      const xy=await point(selector,scroll);
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',...xy});
      result.actions.push({at:Date.now(),selector,...xy});
      for(const type of ['mousePressed','mouseReleased'])
        await send('Input.dispatchMouseEvent',{type,...xy,button:'left',clickCount:1});
      await delay(pause);
    };
    const key=async(key,code,modifiers=0)=>{
      result.actions.push({at:Date.now(),key,modifiers});
      for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode:code,modifiers});
      await delay(235);
    };
    const type=async text=>{
      result.actions.push({at:Date.now(),text});await send('Input.insertText',{text});await delay(335);
    };
    const prefs={'ripple-auto-hide':'0','ripple-mode':'lite','ripple-single-mode':'standard',
      'ripple-local-playlists':JSON.stringify({version:1,playlists})};
    await ev(settings=>{ for(const [k,v] of Object.entries(settings))localStorage.setItem(k,v); },prefs);
    await send('Network.enable');
    await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    console.log('Loading isolated renderer');
    await win.loadFile(path.join(root,'src','index.html'));
    wc.send('window:firstShow');
    await until(()=>!document.body.classList.contains('app-booting')&&state.tracks.length===48);
    await ev(()=>EntryMotion.finished.then(()=>true));
    result.metrics.fixture=await ev(settings=>{
      const seeded=!!LocalPlaylistsUI.read().length;
      if(!seeded){
        localStorage.setItem('ripple-local-playlists',settings['ripple-local-playlists']);
        LocalPlaylistsUI.render();
      }
      return {seeded,playlists:LocalPlaylistsUI.read().length,tracks:state.tracks.length,
        source:state.libraryStorageSource,restore:state.libraryRestoreMode,online:navigator.onLine};
    },prefs);
    if(result.metrics.fixture.playlists!==28) throw Error('Unexpected playlist fixture');
    console.log('Renderer ready',result.metrics.fixture);
    await delay(550);
    result.metrics.viewport=await ev(()=>[innerWidth,innerHeight,devicePixelRatio]);
    await ev(()=>{
      window.queueEvidence=[];
      const record=event=>window.queueEvidence.push({at:Date.now(),type:event.type,
        song:state.tracks[state.current]?.id,current:state.currentQueueEntryId,left:state.playQueue.length,
        media:audio.currentSrc.split('/').pop(),mediaTime:audio.currentTime});
      for(const name of ['playing','pause','ended','error'])audio.addEventListener(name,record);
      document.addEventListener('ripple:selection-changed',record);
      return true;
    });
    const bookmark=()=>ev(()=>{
      const rows=document.querySelector('.local-playlist-rows'),finder=document.querySelector('#musicFinder');
      return {view:state.activeView,open:finder.open,top:finder.querySelector('.finder-results').scrollTop,
        key:document.activeElement.dataset.key,query:finder.querySelector('input').value,
        list:document.querySelector('#localPlaylistDetail').dataset.playlist,position:rows?.scrollTop,
        active:state.tracks[state.current].id,paused:audio.paused};
    });
    const current=()=>ev(()=>({id:state.tracks[state.current].id,title:document.querySelector('#trackTitle').textContent,
      entry:state.currentQueueEntryId,media:audio.currentSrc.split('/').pop(),time:audio.currentTime,paused:audio.paused,
      lyrics:state.lyrics[0]?.text,queue:state.playQueue,persisted:JSON.stringify(state.playQueue)===localStorage.getItem('ripple-play-queue')}));
    if(bridges){
      release();
      return require('./parallel-integration-bridges.cjs')({win,output:out,ipcMain,tracks,ev,send,click,key,until,type,blocked:result.blocked,errors:result.errors});
    }
    const marks=result.snapshots;
    await click('#duetFind');
    await type('微澜');
    await click('#musicFinder .finder-group:last-child [data-finder-action=expand]',350,true);
    const target='#musicFinder [data-key="list-20"]';
    await point(target,true);await delay(300);
    marks.origin=await bookmark();
    await snap('01-search');
    await click(target,650);
    const xy=await point('.local-playlist-rows');
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',...xy,deltaX:0,deltaY:1080});
    result.actions.push({at:Date.now(),deltaY:1080,...xy});
    await until(()=>document.querySelector('.local-playlist-rows').scrollTop>0);
    await frames();
    marks.playlist=await bookmark();
    check('本地检索进入指定歌单并滚动',marks.origin.top>0&&marks.playlist.list==='list-20'&&marks.playlist.position>0,
      '搜索位置 '+marks.origin.top+' px，歌单位置 '+marks.playlist.position+' px',
      {steps:'搜索「微澜」并展开歌单，滚到第 20 组后点开并滚动详情。',expected:'歌单和检索列表均离开初始位置。',suggestion:'检查 music-finder.js 和 playlist-workspace.js 的结果容器与滚动状态。'});
    await snap('02-playlist');
    await click('#localPlaylistPlayAll',670);
    await until(()=>!audio.paused&&audio.currentTime>0);
    marks.initial=await current();
    const queue=marks.initial.queue,ids=queue.map(row=>row.trackId);
    const playlistSteps='在统一搜索输入「微澜」，打开第 20 组，滚动歌单并点播放全部。';
    check('播放全部过滤失效项并保留相邻重复项',marks.initial.id==='slot-9'&&ids.join()===order.slice(1).map(i=>'slot-'+i).join()
      &&new Set(queue.map(row=>row.queueEntryId)).size===queue.length&&marks.initial.persisted,
      '当前 '+marks.initial.id+'，待播 '+queue.length+' 项，前四项 '+ids.slice(0,4).join('、'),
      {steps:playlistSteps,expected:'首项 9 开始播放，剩余 63 项以 22、22、3、19 开头，重复项有不同队列标识。',suggestion:'核对 local-playlists-ui.js 的 playPlaylist 和 queue-view.js 的 normalizeSlots。'});
    await click('#duetFind');
    await type('微澜 44');
    await click('#musicFinder [data-key="slot-44"] + [data-finder-action=inspect]',350);
    await click('#musicFinder [data-finder-action=next]');
    await key('Escape',27);await key('Escape',27);
    await click('#queueButton',520);
    marks.insert=await current();
    const next=marks.insert.queue;
    const rows=marks.drawer=await ev(()=>[...document.querySelectorAll('#queueList .queue-row')].slice(0,5).map(row=>row.dataset.queueId));
    const steps=playlistSteps+'再次搜索「微澜 44」，点详情、下一首播放，按两次 Esc，打开队列。';
    check('手动插播只新增一个队首，抽屉与持久化顺序一致',next.length===queue.length+1&&next[0].trackId==='slot-44'&&
      JSON.stringify(next.slice(1))===JSON.stringify(queue)&&rows.length===5&&rows.every((id,i)=>id===next[i].queueEntryId)&&marks.insert.persisted,
      '首项 '+next[0]?.trackId+'，待播 '+next.length+' 项，取样 '+rows.length+' 行',
      {steps,expected:'新插播排在原两项 22 之前，原队列项标识与顺序不变。',suggestion:'检查 renderer.js 的 enqueueTrackNext、persistPlayQueue 和 queue-drawer.js 的 updateRow。'});
    await snap('03-enqueued');
    await click('#queueClose',400);
    const times=[],nextPoint=await point('#next');
    // Keep the pointer on Next for the burst. Sending redundant movement
    // before each click can queue an entire frame in a hidden Chromium window.
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...nextPoint});
    for(let i=0;i<5;i++){
      times.push(Date.now());
      result.actions.push({at:times[i],selector:'#next',...nextPoint});
      for(const type of ['mousePressed','mouseReleased'])
        await send('Input.dispatchMouseEvent',{type,...nextPoint,button:'left',clickCount:1});
      await delay(i===3?120:65);
    }
    result.metrics.nextIntervalsMs=times.slice(1).map((v,i)=>v-times[i]);
    // Flush the last input dispatch, including the selection event, before
    // replying to slot-3. The new lyric may already have arrived by now.
    result.metrics.atRelease=await ev(()=>({id:state.tracks[state.current].id,at:Date.now(),lyric:state.lyrics[0]?.text}));
    release();
    await delay(760);
    await frames();
    marks.final=await current();
    result.events=await ev(()=>window.queueEvidence);
    const selections=result.events.filter(event=>event.type==='ripple:selection-changed').slice(1);
    const sequence=selections.map(e=>e.song);
    const flow=steps+'关闭队列，连续点五次下一首。';
    check('五次切歌逐项消费，重复歌曲仍各占一位',sequence.join()==='slot-44,slot-22,slot-22,slot-3,slot-19'&&
      selections.every((e,i)=>e.current===next[i].queueEntryId)&&marks.final.persisted&&JSON.stringify(marks.final.queue)===JSON.stringify(next.slice(5)),
      '实际 '+sequence.join(' → ')+'，剩余 '+marks.final.queue.length+' 项',
      {steps:flow,expected:'依次切到 44、22、22、3、19，仅消费前 5 个队列项。',severity:'P1',suggestion:'检查 renderer.js 的 changeTrack、dequeueNextSlot 与 selectTrack 是否按队列项标识传递。'});
    const f=marks.final;
    result.metrics.selectionIntervalsMs=selections.slice(1).map((e,i)=>e.at-selections[i].at);
    const late=selections.length===5&&result.late[0]?.at<selections[4].at&&result.late[1]?.at>=selections[4].at;
    check('迟到的旧歌词没有覆盖新曲，标题、媒体和时钟一致',late&&f.id==='slot-19'&&f.title===tracks[19].title&&
      f.media==='slot-19.wav'&&f.lyrics==='离线行 slot-19'&&!f.paused&&f.time>0,
      f.title+'，'+f.media+'，'+f.lyrics+'，媒体 '+f.time.toFixed(3)+' s，已收到迟到响应 '+Boolean(late),
      {owner:'播放与歌词组',steps:flow+'模拟 slot-3 歌词响应晚于第 5 次切歌。',expected:'显示微澜 19，当前音频及首行歌词均属于 slot-19。',suggestion:'检查 renderer.js 的 loadTrackLyrics 在等待本地缓存后的 token 与 track.id 校验，以及 selectTrack 的媒体切换。'});
    await snap('04-playback');
    await key('ArrowLeft',37,1);
    await frames();
    marks.backPlaylist=await bookmark();
    const p=marks.backPlaylist;
    check('第一次返回保留歌单和滚动位置',p.view==='mine'&&p.list===marks.playlist.list&&Math.abs(p.position-marks.playlist.position)<2,
      '页面 '+p.view+'，歌单 '+p.list+'，'+marks.playlist.position+' → '+p.position+' px',
      {steps:flow+'按 Alt + 左方向键。',expected:'回到同一歌单且滚动位置不变。',suggestion:'排查 playlist-workspace.js 的 rememberRows、resume 与 local-playlists-ui.js 的 restoreRows 调用时序。'});
    await snap('05-back-list');
    await click('#pageBack',630);
    await frames();
    marks.backFinder=await bookmark();
    const b=marks.backFinder;
    check('第二次返回恢复搜索词、滚动位置和焦点',b.open&&b.key==='list-20'&&b.query==='微澜'&&Math.abs(b.top-marks.origin.top)<2,
      '检索「'+b.query+'」，焦点 '+b.key+'，'+marks.origin.top+' → '+b.top+' px',
      {steps:flow+'按 Alt + 左方向键后点返回上一页。',expected:'恢复原检索弹窗，聚焦第 20 组并保持滚动位置。',suggestion:'检查 music-finder.js 的 depart/open 和 ui-navigation.js 的 history.takeReturn。'});
    await snap('06-back-search');
    const final=await current();
    check('跨页返回期间媒体继续前进，待播项目未变化',b.active===f.id&&!b.paused&&final.time>f.time&&JSON.stringify(final.queue)===JSON.stringify(f.queue),
      f.time.toFixed(3)+' → '+final.time.toFixed(3)+' s，当前 '+b.active,
      {steps:flow+'按两次返回。',expected:'媒体时钟持续、当前曲目和待播不变。',suggestion:'核查 renderer.js 的 switchView 是否意外重置播放状态。'});
    check('没有在线搜索、外部请求、设备申请或渲染异常',!result.blocked.length&&!result.errors.length,
      '拦截 '+JSON.stringify(result.blocked)+'，异常 '+result.errors.length,
      {steps:flow,expected:'仅使用离线数据，渲染器无未捕获错误。',suggestion:'查看 result.json 的 blocked 和 errors，逐项追踪触发模块。'});
  }
  const timer=setTimeout(()=>app.exit(finish(Error('Renderer timed out'))),85000);
  timer.unref();
  app.whenReady().then(run).then(code=>app.exit(code??finish())).catch(async err=>{
    console.error(err,result.errors);
    if(win&&!win.isDestroyed())await Promise.race([snap('failure').catch(()=>{}),delay(2000)]);
    app.exit(finish(err));
  });
}

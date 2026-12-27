'use strict';
// node src/services/music/test/parallel-wall-integration.cjs [after|before] [small|wide|max|dpi2|zoom]
// Real player and wall in an offline, muted Electron renderer. Nothing points at a user profile.
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {spawnSync, execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {setTimeout:wait} = require('node:timers/promises');
const root = path.resolve(__dirname,'../../../..');
const work = path.join(root,'work/parallel-wall-79/root');
const [mode='after', size='small'] = process.versions.electron ? process.argv.slice(2,4) : process.argv.slice(2);
const [width,height,dpr] = {small:[820,620,1.5],zoom:[820,620,1.5],wide:[1480,860,1],max:[2560,1368,1],dpi2:[820,620,2]}[size];
if (process.cwd()!==root || !['before','after'].includes(mode)) throw Error('Check working directory and scenario');
if (!process.versions.electron) {
  fs.mkdirSync(work,{recursive:true});
  const dir=fs.mkdtempSync(path.join(work,mode+'-'+size+'-'));
  console.log(dir);
  const env={...process.env, WALL_RUN:dir,APPDATA:dir,LOCALAPPDATA:dir,TEMP:dir,TMP:dir,TMPDIR:dir};
  for(const k of Object.keys(env)) if(/^(RIPPLE_|NODE_OPTIONS$|ELECTRON_RUN_AS_NODE$)/i.test(k)) delete env[k];
  const child=spawnSync(require('electron'),[__filename,mode,size,'--user-data-dir='+path.join(dir,'profile'),
    '--force-device-scale-factor='+dpr,'--disable-background-networking','--disable-component-update',
    '--disable-sync','--mute-audio','--disable-audio-output','--disable-renderer-backgrounding',
    '--disable-background-timer-throttling','--disable-backgrounding-occluded-windows',
    '--disable-features=CalculateNativeWinOcclusion,HardwareMediaKeyHandling','--host-resolver-rules=MAP * ~NOTFOUND'],
    {cwd:root,env,stdio:'inherit',windowsHide:true,timeout:320000});
  if(child.error)throw child.error;
  process.exit(child.status??2);
}
const dir=process.env.WALL_RUN;
if (path.dirname(dir)!==work || process.env.TEMP!==dir) throw Error('Use Node launcher');
const {app,BrowserWindow,session}=require('electron');
for(const key of ['appData','userData','sessionData','crashDumps','temp']) app.setPath(key,dir);
app.setAppLogsPath(dir);
app.disableHardwareAcceleration();
const result={mode,size,versions:{electron:process.versions.electron},files:{},checks:[],shots:[],errors:[],blocked:0,permissions:0};
const save=(name,data)=>fs.writeFileSync(path.join(dir,name),data,{flag:'wx'});
const check=(name,ok,data)=>{
  console.log(ok?'PASS':'FAIL',name,ok?'':JSON.stringify(data));
  result.checks.push({name,ok:!!ok,data});
};
let win,wc;
const send=(name,args={})=>wc.debugger.sendCommand(name,args);
async function run(fn,...args) {
  const expression=typeof fn==='string'?fn:'('+fn+')(...'+JSON.stringify(args)+')';
  const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
  if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
  return r.result.value;
}
async function until(expr,limit=15000) {
  for(let end=Date.now()+limit;Date.now()<end;){
    if(await run(expr))return;
    await wait(45);
  }
  throw Error('Timeout '+expr);
}
async function shot(name,jpg=false) {
  await run('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
  const opt=jpg?{format:'jpeg',quality:90}:{format:'png'};
  const frame=await send('Page.captureScreenshot',{...opt,captureBeyondViewport:false});
  const file=name+(jpg?'.jpg':'.png');
  save(file,Buffer.from(frame.data,'base64'));
  result.shots.push(file);
}
function offline(){
  Object.defineProperty(navigator,'onLine',{value:false});
  Object.defineProperty(navigator,'mediaDevices',{value:undefined});
  const noop=()=>{}, empty=async()=>null, status=async()=>({});
  window.ripple={
    launchContext:async()=>({showWelcome:false}),appVersion:async()=>'8.100.79',libraryRead:empty,libraryWrite:empty,
    libraryLyrics:async()=>[],onLibraryLyricsChanged:noop, cacheGet:empty,cacheSet:empty,matchGet:empty,
    desktopLyricsStatus:async()=>({visible:false}),onDesktopLyricsStatus:noop,miniPlayerStatus:async()=>({open:false}),
    onStageOutput:noop,stageControl:status,catalogStatus:empty,navidromeStatus:empty,authStatus:status,
    remoteControlStatus:status,remoteControlPush:noop,netSearch:async()=>[],integrationStatus:status,
    interfaceRendering:status,appearanceSave:empty
  };
}
async function boot(){
  const s=session.fromPartition('wall-'+path.basename(dir),{cache:false});
  s.setPermissionRequestHandler((_w,_p,respond)=>{result.permissions++;respond(false)});
  s.setPermissionCheckHandler(()=>false);
  s.setDevicePermissionHandler(()=>false);
  const redirect=new Map(),seen=new Set();
  const wallFiles=['queue-wall.js','queue-wall.css','wall-transition.js'];
  for(const f of [...wallFiles,'index.html','music-space.js','renderer.js','queue-view.js','console-player.css']){
    const src=path.join(root,'src',f);
    let data=fs.readFileSync(src);
    if(mode==='before'&&wallFiles.includes(f)){
      data=execFileSync('git',['show','9d9b956b5c5e81fb78c5bdd45ab25dc27d885818:src/'+f],{cwd:root});
      const file='parallel-wall-old-'+f;
      save(file,data);
      redirect.set(pathToFileURL(src).href,pathToFileURL(path.join(dir,file)).href);
    }
    result.files[f]=createHash('sha256').update(data).digest('hex');
  }
  s.webRequest.onBeforeRequest((req,respond)=>{
    if(redirect.has(req.url)){
      seen.add(req.url);
      return respond({redirectURL:redirect.get(req.url)});
    }
    const cancel=!/^(file|about|data|blob):/i.test(req.url);
    if(cancel)result.blocked++;
    respond({cancel});
  });
  win=new BrowserWindow({width,height,frame:false,show:false,useContentSize:true,skipTaskbar:true,
    webPreferences:{session:s,nodeIntegration:false,sandbox:true,contextIsolation:true,backgroundThrottling:false}});
  wc=win.webContents;
  wc.setAudioMuted(true);
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  await win.loadURL('about:blank');
  wc.debugger.attach('1.3');
  wc.debugger.on('message',(_e,name,p)=>{
    if(name==='Runtime.exceptionThrown')result.errors.push(p.exceptionDetails.exception?.description||p.exceptionDetails.text);
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'if(window===top) ('+offline+')()'});
  await win.loadFile(path.join(root,'src/index.html'));
  await until("!document.body.classList.contains('app-booting')&&window.ListeningStudio?.ready",50000);
  await run('EntryMotion.finished.then(()=>true)');
  if(seen.size!==redirect.size)throw Error('Incomplete baseline');
  const view=await run(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,hidden:document.hidden,online:navigator.onLine,media:!!navigator.mediaDevices}));
  check('isolated renderer',!view.hidden&&!view.online&&!view.media&&view.dpr===dpr&&Math.abs(view.width-width)<=2&&Math.abs(view.height-height)<=2,view);
}
const mouse=(type,p,buttons=0)=>send('Input.dispatchMouseEvent',{type,...p,buttons,button:type==='mouseMoved'&&!buttons?'none':'left',clickCount:type==='mouseMoved'?0:1});
async function point(selector){
  const p=await run(s=>{
    for(const el of document.querySelectorAll(s)){
      const b=el.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+(el.matches("article")?22:b.height/2);
      if(!el.disabled&&el.contains(document.elementFromPoint(x,y)))return {x,y};
    }
  },selector);
  if(!p)throw Error('Unreachable '+selector);
  return p;
}
async function click(selector,delay=80){
  const p=await point(selector);
  await mouse('mouseMoved',p);
  await mouse('mousePressed',p,1);
  await mouse('mouseReleased',p);
  await wait(delay);
}
async function key(key,modifiers=0){
  const digit=/^\d$/.test(key);
  const keyCode=digit?key.charCodeAt(0):{Enter:13,Escape:27,Tab:9,ArrowRight:39,ArrowDown:40,End:35,Home:36}[key];
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code:digit?'Digit'+key:key,windowsVirtualKeyCode:keyCode,modifiers});
  await wait(80);
}
function fixtures(){
  // 24 s silent mono PCM in memory. Ripple's generated sleeves exercise the native image load path.
  const wav=new Uint8Array(44+24*16000),v=new DataView(wav.buffer);
  const word=(i,n)=>v.setUint16(i,n,true),dword=(i,n)=>v.setUint32(i,n,true);
  const ascii=(i,s)=>wav.set(new TextEncoder().encode(s),i);
  ascii(0,'RIFF');dword(4,wav.length-8);ascii(8,'WAVEfmt ');dword(16,16);word(20,1);word(22,1);
  dword(24,8000);dword(28,16000);word(32,2);word(34,16);ascii(36,'data');dword(40,wav.length-44);
  const url=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
  state.autoHide=state.autoRotate=false;
  audio.muted=true;
  closePanel();closeTrackDetail();switchView('player',{transition:false});
  const titles=['浅滩上被风吹动的白帆与海面上迟迟不肯散去的薄雾','双岸回声','逆光','六月的折页','弧光','潮间带','一粒沙','风过塔台','第七次日出','白色信标','沙洲','飞越沿岸线','晚归线','离岛手札','海雾散去以前','坡道上的风','群青','灯火尽头','岛屿抄本','湾流','初晴','远行','去往上游','观潮台'];
  state.tracks=titles.map((title,i)=>({id:'wall-'+i,title,artist:['北岸手记','河口工作室','沉舟','风帆小组'][i%4],
    album:'海风小样',url,userConfirmed:true,duration:24,lyricSongId:'sample-'+i}));
  selectTrack(0,false,{queueEntryId:'head',deferEnrichment:true});
  window.seedWall=n=>{
    state.playQueue=Array.from({length:n},(_,j)=>({trackId:state.tracks[j===2?1:(j+1)%titles.length].id,queueEntryId:'q'+(j+1)}));
    MusicSpace.refresh();
    MusicSpace.focusCurrent(true);
  };
  window.wallState=()=>{
    const w=MusicSpace.inspect(),v=document.querySelector('#collageViewport'),r=v.getBoundingClientRect();
    const cards=[...v.querySelectorAll('article.queue-poster')].map(el=>{
      const a=el.querySelector('.poster-art').getBoundingClientRect();
      return {id:el.dataset.entry,instance:el.dataset.instance,x:a.x-r.x,y:a.y-r.y,side:a.width,
        rank:Math.hypot(a.x+a.width/2-r.x-r.width/2,a.y+a.height/2-r.y-r.height/2)};
    }).sort((a,b)=>a.rank-b.rank);
    return {width:r.width,height:r.height,captioned:v.hasAttribute('data-captioned'),organized:w.organized,entries:w.entries,
      selected:w.selected,activated:w.activatedEntry,hover:w.hoverEntry,current:w.playingEntryId,query:w.query,camera:w.camera,
      nodes:w.nodes,center:cards[0]?.id,focus:document.activeElement?.dataset?.entry,empty:v.querySelector('#collageEmpty').hidden?'':v.querySelector('#collageEmpty').dataset.empty,
      cards,moving:WallTransition.moving,reflow:v.hasAttribute('data-reflow'),time:audio.currentTime,paused:audio.paused};
  };
}
const settle=async()=>{await until("!WallTransition.moving&&!MusicSpace.inspect().wallRaf");await wait(100)};
const stateOf=()=>run('wallState()');
const arrange='#collageArrange';
const toggle=async()=>{await click(arrange);await settle()};
const sameLayout=(a,b)=>a.cards.length===b.cards.length&&a.cards.every(p=>b.cards.some(q=>q.instance===p.instance&&Math.hypot(q.x-p.x,q.y-p.y,q.side-p.side)<.1));
async function begin(){
  await boot();
  await run(fixtures);
  await until('audio.duration===24');
  await run('MusicSpace.seek(7.25)');
  await key('6',1);
  await until("document.body.dataset.playerShell==='collage'&&MusicSpace.view==='collage'");
  await wait(800);
  await run('setFrameRateLimit(25,false)');
  const empty=await stateOf();
  check('Alt+6 opens empty gallery',empty.empty==='gallery'&&empty.nodes===0&&empty.paused&&Math.abs(empty.time-7.25)<.03,empty);
  if(size==='small')await shot('empty');
  await run('seedWall(1)');
  await settle();
  const two=await stateOf();
  check('single pending slot plus head',two.entries===2&&two.nodes===2&&two.captioned,two);
  if(size==='small')await shot('two');
}
async function selection(){
  await run('seedWall(3)');
  await settle();
  const dup='article[data-entry=q3]';
  await mouse('mouseMoved',await point(dup));
  await until("wallState().hover==='q3'");
  const hovered=await stateOf();
  check('hover previews only',hovered.hover==='q3'&&!hovered.activated&&!hovered.selected&&hovered.current==='head',hovered.hover);
  await click(dup);
  await mouse('mouseMoved',await point(arrange));
  await wait(225);
  const free=await stateOf();
  await shot('selected');
  await toggle();
  const grid=await stateOf();
  check('ordered slots retain duplicates',grid.organized&&grid.cards.sort((a,b)=>a.x-b.x).map(c=>c.id).join()==='head,q1,q2,q3',grid);
  await toggle();
  const restored=await stateOf();
  check('selection, armed slot and all cover bounds restored',free.selected==='q3'&&restored.activated==='q3'&&restored.selected==='q3'&&sameLayout(free,restored),restored);
  await click('#collageSearch');
  await send('Input.insertText',{text:'双岸回声'});
  await until("wallState().entries===2");
  await settle();
  await key('ArrowDown');
  await key('ArrowRight');
  await settle();
  const focused=await stateOf();
  check('filtered keyboard traversal by occurrence',focused.focus==='q3'&&focused.current==='head',focused);
  await shot('keyboard');
  await toggle();
  await toggle();
  const filtered=await stateOf();
  check('restore a filtered wall',filtered.query==='双岸回声'&&filtered.selected===focused.selected&&sameLayout(focused,filtered),filtered);
  await click('#collageClearSearch');
  await settle();
  check('clear filter restores unfiltered view',sameLayout(free,await stateOf()));
  await click('#collageSearch');
  await send('Input.insertText',{text:'无匹配的岛屿编号'});
  await until("wallState().empty==='search'");
  check('empty search differs from empty queue',await run("wallState().nodes===0&&!document.querySelector('#collageEmptyClear').hidden"));
  await click('#collageEmptyClear');
  await settle();
  await run('MusicSpace.clearSelection()');
}
async function motion(){
  // Sample the same transition at controlled local times. No synthetic transforms or display overlays.
  await run('seedWall(5)');
  await settle();
  await mouse('mouseMoved',await point(arrange));
  await wait(260);
  const origin=await stateOf();
  await run(()=>{
    window.sampleMotion=(t,toggle)=>{
      if(toggle)document.querySelector('#collageArrange').click();
      const v=document.querySelector('#collageViewport');
      for(const a of v.getAnimations({subtree:true})){
        if(a.constructor.name!=='Animation'||a.playState==='finished')continue;
        a.pause();a.currentTime=t;
      }
      return [...v.querySelectorAll('article')].map(el=>{
        const r=el.querySelector('.poster-art').getBoundingClientRect();
        const opacity=+getComputedStyle(el).opacity;
        return {id:el.dataset.entry,x:r.x,y:r.y,w:r.width,opacity,title:opacity*Number(getComputedStyle(el.querySelector('.poster-copy')).opacity)};
      });
    };
  });
  const frames=[];
  for(const [i,t] of [0,65,140,205,0,65,140,205].entries()){
    const cards=await run('sampleMotion('+t+','+(t===0)+')');
    frames.push({i,t,cards});
    if(size==='small')await shot('motion-'+i,true);
  }
  result.frames=frames;
  const pairs=frames[3].cards.map(a=>[a,frames[4].cards.find(b=>a.id===b.id)]).filter(([,b])=>b);
  const jump=Math.max(...pairs.map(([a,b])=>Math.hypot(a.x-b.x,a.y-b.y,a.w-b.w)));
  const alpha=Math.max(...pairs.map(([a,b])=>Math.abs(a.title-b.title)));
  check('mid-flight reversal retains position and visible captions',pairs.length>=2&&jump<1&&alpha<.03,{pairs:pairs.length,jump,alpha});
  await run("document.querySelector('#collageViewport').getAnimations({subtree:true}).forEach(a=>{if(a.constructor.name==='Animation')a.finish()})");
  await settle();
  if(size==='small')await shot('motion-8',true);
  const end=await stateOf();
  check('reversal ends at original layout with no effects',sameLayout(origin,end)&&!end.reflow&&!end.moving);
  const interrupt=await run(async()=>{
    document.querySelector('#collageArrange').click();
    const started=WallTransition.moving;
    state.playQueue=[];MusicSpace.refresh();
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
    const {moving,reflow,nodes}=wallState();
    return {started,moving,reflow,nodes};
  });
  check('clear queue during reflow',interrupt.started&&!interrupt.moving&&!interrupt.reflow&&!interrupt.nodes,interrupt);
  await settle();
  await toggle();
  await run('seedWall(23)');
  await settle();
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  const reduced=await run(()=>{
    const b=document.querySelector('#collageArrange');
    b.click();const grid=wallState();b.click();const free=wallState();
    return {grid:grid.organized,free:!free.organized,running:grid.reflow||free.reflow||grid.moving||free.moving};
  });
  check('reduced motion is immediate in both directions',reduced.grid&&reduced.free&&!reduced.running,reduced);
  await send('Emulation.setEmulatedMedia',{features:[]});
}
async function zoom(){
  await run('seedWall(3)');
  await settle();
  await toggle();
  for(const factor of [1.5,2]){
    wc.setZoomFactor(factor);
    await wait(530);
    await run("MusicSpace.clearSelection();MusicSpace.focusCurrent(true)");
    await wait(90);
    const p=await run(()=>{
      const v=document.querySelector('#collageViewport').getBoundingClientRect();
      const el=document.querySelector('article.current');
      if(!el)return;
      const a=el.getBoundingClientRect();
      const x=a.left+a.width/2,y=Math.min(v.bottom-8,Math.max(v.top+8,a.top+18));
      return {x,y,hit:el.contains(document.elementFromPoint(x,y))};
    });
    if(p?.hit){
      // A real sweep across the preceding tile clears the pointer guard after a resize.
      await mouse('mouseMoved',{x:p.x+110,y:p.y});
      await run('new Promise(r=>requestAnimationFrame(()=>r(true)))');
      await mouse('mouseMoved',{x:p.x,y:p.y});
      await until("wallState().hover==='head'");
    }
    await wait(300);
    const bounds=await run(()=>{
      const v=document.querySelector('#collageViewport').getBoundingClientRect(),el=document.querySelector('article.current');
      const rect=e=>{const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]};
      const onscreen=e=>{
        const b=e.getBoundingClientRect();
        return b.width>0&&b.height>0&&b.top>=v.top-.5&&b.bottom<=v.bottom+.5&&b.left>=v.left-.5&&b.right<=v.right+.5;
      };
      const h=el?.querySelector('h3'),buttons=[...el?.querySelectorAll('button:not([hidden])')||[]];
      const targets=buttons.every(b=>{
        const r=b.getBoundingClientRect();
        return onscreen(b)&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      });
      return {wall:[v.x,v.y,v.width,v.height],width:innerWidth,height:innerHeight,hover:wallState().hover,
        title:h&&rect(h),visible:h&&onscreen(h),buttons:buttons.map(rect),reachable:buttons.length===2&&targets};
    });
    check('browser zoom '+factor+' preview and controls',bounds.hover==='head'&&bounds.reachable&&bounds.visible,bounds);
    await shot('zoom-'+factor*100);
    if(size==='zoom'){
      // Opening and dismissing quick settings must leave the poster grid usable.
      await click('#duetTuneLyrics',350);
      const panel=await run(()=>{
        const q=document.querySelector('#playerTuning'),v=document.querySelector('#collageViewport'),s=document.querySelector('#collageSearch');
        return {open:!q.hidden,side:document.body.dataset.tuneFloat,box:q.getBoundingClientRect().toJSON(),
          viewport:v.clientWidth,search:s.clientWidth,tools:document.querySelector('#collageTools').clientWidth};
      });
      result['panel'+factor]=panel;
      check('quick panel preserves usable layout at '+factor,panel.open&&!!panel.side&&panel.search>60&&Math.abs(panel.viewport-bounds.wall[2])<1,panel);
      await shot('panel-'+factor*100);
      await key('Escape');
      await until("document.querySelector('#playerTuning').hidden");
      await settle();
      const returned=await stateOf();
      check('quick panel closure restores wall at '+factor,panel.open&&returned.organized&&returned.entries===4&&Math.abs(returned.width-bounds.wall[2])<1,returned.width);
    }
    await mouse('mouseMoved',{x:7,y:7});
  }
  wc.setZoomFactor(1);
  await wait(580);
  await toggle();
}
async function resizeTo(w,h){
  win.setContentSize(w,h);
  await until('Math.abs(innerWidth-'+w+')<3&&Math.abs(innerHeight-'+h+')<3');
  await wait(380);
  await settle();
}
async function boundary(){
  await run('seedWall(8)');
  for(const target of [899,900]){
    let w=Math.round(target/.954);
    for(let trial=0;trial<4;trial++){
      // On Windows the OS may round a requested odd window size to an even one.
      await send('Emulation.setDeviceMetricsOverride',{width:w,height:760,deviceScaleFactor:1,mobile:false});
      await until('innerWidth==='+w);
      await wait(300);
      const delta=target-await run("document.querySelector('#collageViewport').clientWidth");
      if(!delta)break;
      w+=delta;
    }
    await run('MusicSpace.focusCurrent(true)');
    const v=await stateOf();
    const measured=await run("document.querySelector('#collageViewport').clientWidth");
    check('nine covers at '+target+' CSS px',measured===target&&v.nodes===9&&v.captioned,{measured,w:v.width,h:v.height,nodes:v.nodes,captioned:v.captioned});
    await shot('boundary-'+target);
  }
  await send('Emulation.clearDeviceMetricsOverride');
  await until('innerWidth==='+width);
  await wait(400);
}
async function longWall(){
  await run("seedWall(5002);Appearance.set('dark')");
  await wait(620);
  const v=await run(()=>{
    const r=document.querySelector('#collageViewport').getBoundingClientRect();
    return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};
  });
  await send('Input.dispatchMouseEvent',{type:'mouseWheel',...v,deltaY:1280,deltaX:200});
  await wait(270);
  await settle();
  await mouse('mouseMoved',v);
  await mouse('mousePressed',v,1);
  const end={x:v.x-35,y:v.y-76};
  await mouse('mouseMoved',end,1);
  await wait(230);
  await mouse('mouseReleased',end);
  await mouse('mouseMoved',await point(arrange));
  await settle();
  const initial=await stateOf();
  check('5,003 slots virtualized after wheel and drag',initial.entries===5003&&initial.nodes<160&&initial.camera.y<-900,
    {camera:initial.camera,count:initial.nodes,center:initial.center});
  await shot('panned');
  await toggle();
  await click('#collageSearch');
  await key('ArrowDown');
  await key('End');
  await settle();
  const endView=await stateOf();
  const last=endView.cards.find(c=>c.id==='q5002');
  check('End reaches last real occurrence',endView.focus==='q5002'&&last&&last.y>=0&&last.y+last.side<=endView.height+1&&!endView.moving,
    {focus:endView.focus,nodes:endView.nodes,last});
  await shot('last');
  await toggle();
  const back=await stateOf();
  check('return restores dragged camera exactly',sameLayout(initial,back)&&Math.abs(initial.camera.x-back.camera.x)<.01&&Math.abs(initial.camera.y-back.camera.y)<.01,
    {initial:initial.camera,restored:back.camera});
  if(size==='wide'){
    await toggle();
    await resizeTo(820,620);
    await toggle();
    const narrow=await stateOf();
    check('restore across window sizes retains the centre occurrence',narrow.center===initial.center&&narrow.center,
      {before:initial.center,after:narrow.center,initial:initial.cards[0],narrow:narrow.cards[0]});
    await shot('restore-narrow');
    await resizeTo(width,height);
    const roundtrip=await stateOf();
    check('resize round trip returns to the same covers',sameLayout(initial,roundtrip),{initial:initial.camera,roundtrip:roundtrip.camera});
  }
  const time=await stateOf();
  check('navigation keeps the paused clock',time.paused&&Math.abs(time.time-7.25)<.03&&time.current==='head',{paused:time.paused,time:time.time,id:time.current});
}
async function directPlay(){
  await run('seedWall(3);MusicSpace.clearSelection()');
  await settle();
  await toggle();
  await click('article[data-entry=q3]');
  await wait(230);
  await click('article[data-entry=q3] [data-poster-play]');
  await until("state.currentQueueEntryId==='q3'");
  await run('audio.pause()');
  const played=await run(()=>({head:wallState().current,id:state.tracks[state.current].id,left:state.playQueue.map(e=>e.queueEntryId),action:MusicSpace.inspect().lastAction}));
  check('play only the second same-song slot',played.id==='wall-1'&&played.head==='q3'&&played.left.join()==='q1,q2'&&played.action.queueEntryId==='q3',played);
}
async function scenarios(){
  if(size==='zoom')return zoom();
  if(size==='small'){
    await selection();
    await motion();
    await zoom();
  }
  if(size==='wide')await boundary();
  await longWall();
  if(size==='small')await directPlay();
}
async function main(){
  await begin();
  await scenarios();
  check('offline and no uncaught errors',!result.errors.length&&!result.permissions&&!result.blocked,{blocked:result.blocked,permissions:result.permissions,errors:result.errors});
}
app.whenReady().then(main).catch(async error=>{
  result.failure=error.stack;
  console.error(error);
  if(wc?.debugger.isAttached())await shot('failure').catch(()=>{});
}).finally(()=>{
  save('result.json',JSON.stringify(result,null,2));
  const fail=!!result.failure||result.checks.some(c=>!c.ok);
  console.log(mode,size,'passed',result.checks.filter(c=>c.ok).length,'/',result.checks.length);
  app.exit(fail?1:0);
});

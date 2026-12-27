'use strict';
// node tools/parallel-integration-modes.cjs
// Hidden renderer with a private offline bridge. No main process, real devices or CDP port.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const root = path.resolve(__dirname, '..');
const id = process.env.RPI_RUN_ID || 'modes-' + randomUUID();
if (process.cwd()!==root||!/^[A-Za-z0-9_-]+$/.test(id)) { console.error('无效编号'); process.exit(2); }
const out = path.join(root,'outputs/Ripple-并行优化-联测/modes',id);
const sandbox = path.join(root,'work/parallel-integration-79/modes',id);
const profile = path.join(sandbox,'profile');
if (!process.versions.electron) {
  for (const folder of [out,sandbox]) {
    fs.mkdirSync(path.dirname(folder),{recursive:true});
    fs.mkdirSync(folder);
  }
  fs.mkdirSync(profile);
  const env = {...process.env, RPI_RUN_ID:id, TEMP:sandbox,TMP:sandbox,TMPDIR:sandbox,APPDATA:sandbox,LOCALAPPDATA:sandbox};
  for (const key of Object.keys(env)) if (/^(ELECTRON_RUN_AS_NODE$|RIPPLE_|NODE_OPTIONS$)/i.test(key)) delete env[key];
  const child = spawnSync(require('electron'),[__filename, '--user-data-dir='+profile,'--force-device-scale-factor=1.5',
    '--disable-background-networking','--disable-component-update','--disable-sync','--mute-audio','--disable-audio-output',
    '--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows',
    '--disable-features=CalculateNativeWinOcclusion,HardwareMediaKeyHandling','--host-resolver-rules=MAP * ~NOTFOUND'],
    {cwd:root,env,stdio:'inherit',windowsHide:true,timeout:225000});
  if (child.error) console.error(child.error);
  process.exit([0,1,2].includes(child.status)?child.status:2);
}
if(process.env.TEMP!==sandbox) throw Error('请使用 Node 启动隔离测试');
const { app, BrowserWindow, session } = require('electron');
for (const k of ['appData','userData','sessionData','temp','crashDumps']) app.setPath(k,k==='appData'||k==='temp'?sandbox:profile);
app.setAppLogsPath(sandbox);
app.disableHardwareAcceleration();
const result = {id,startedAt:new Date().toISOString(), checks:[],issues:[],limitations:[
  '离屏透明且不激活的 Electron 窗口使用软件绘制真实 index.html，IPC 桥仅返回模拟离线数据。未加载主进程、个人账户、曲库或偏好，也未申请媒体权限。',
  '单窗口 820 × 620 逻辑像素，设备缩放 150%。采用自动化键鼠、静音 PCM 和自拟双语句，未覆盖实体屏、触控或主观视觉验收。',
  '覆盖六模式的一次循环与阅读返回路径，排版精测聚焦唱盘刻度。等待稳定后的时间包含脚本等待及机器负载，不代表帧率。'
],metrics:{blocked:0,permissions:0},errors:[],captures:[],actions:[]};
const { metrics } = result;
const save = (file,data) => fs.writeFileSync(path.join(out,file),data);
const stamp = () => new Date().toISOString();
let win, wc, step='启动', done=false;
function note(action,item) { result.actions.push({at:stamp(),action,item}); }
function check(name,ok,detail,issue) {
  console.log(ok ? 'PASS' : 'FAIL',name);
  result.checks.push({name,ok:!!ok,detail:typeof detail==='string'?detail:JSON.stringify(detail)});
  if (!ok && issue) result.issues.push({...issue,title:issue.title||name,actual:issue.actual||JSON.stringify(detail)});
}
const command = (method,params={}) => wc.debugger.sendCommand(method,params);
const evaluate = async (fn,...args) => {
  const expression = typeof fn==='string'?fn:'('+fn+')(...'+JSON.stringify(args)+')';
  const r=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
  return r.result.value;
};
async function until(expression,timeout=5000) {
  for(let end=Date.now()+timeout;Date.now()<end;){
    if(await evaluate(expression)) return true;
    await wait(65);
  }
  return false;
}
async function shot(name) {
  const before=Date.now();
  step='截图 '+name;
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const frame=await wc.capturePage();
  if(frame.isEmpty()) throw Error('缺少截图 '+name);
  const file=name+'.png';
  save(file,frame.toPNG());
  result.captures.push({file,at:stamp(),elapsedMs:Date.now()-before});
}
const keycodes={Escape:27,ArrowDown:40,Enter:13,Home:36,End:35,PageDown:34,Tab:9,ArrowLeft:37};
async function key(key,modifiers=0,delay=165) {
  const digit=/^\d$/.test(key);
  const code=digit?'Digit'+key:key;
  const windowsVirtualKeyCode=digit?key.charCodeAt(0):keycodes[key];
  note('按键',(modifiers===1?'Alt+':'')+key);
  for (const type of ['keyDown','keyUp']) await command('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode,modifiers});
  await wait(delay);
}
async function pointer(selector) {
  return evaluate(s=>{
    const el=document.querySelector(s);
    if(!el||el.disabled||!el.checkVisibility({opacityProperty:true,visibilityProperty:true}))return null;
    const r=el.getBoundingClientRect();
    const x=r.x+r.width/2,y=r.y+r.height/2;
    return el.contains(document.elementFromPoint(x,y))?{x,y}:null;
  },selector);
}
async function click(selector,delay=450) {
  step='点击 '+selector;
  const end=Date.now()+3500;
  let p;
  while(!(p=await pointer(selector))&&Date.now()<end){
    await evaluate(s=>document.querySelector(s)?.scrollIntoView({block:'center',behavior:'instant'}),selector);
    await wait(90);
  }
  if(!p) throw Error('找不到可命中目标 '+selector);
  note('点击',{selector,...p});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',...p});
  for(const type of ['mousePressed','mouseReleased']) await command('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...p});
  await wait(delay);
}
function offlineBridge(){
  Object.defineProperty(navigator,'onLine',{value:false});
  Object.defineProperty(navigator,'mediaDevices',{value:undefined});
  window.ripple={
    onLibraryLyricsChanged:()=>{},libraryLyrics:async()=>[],miniPlayerStatus:async()=>({open:false}),
    launchContext:async()=>({showWelcome:false}), libraryRead:async()=>null, libraryWrite:async()=>true,
    appVersion:async()=>'8.100.79', authStatus:async()=>({}), desktopLyricsStatus:async()=>({visible:false}),
    cacheGet:async()=>null, cacheSet:async()=>false, matchGet:async()=>null,
    onDesktopLyricsStatus:()=>{},onStageOutput:()=>{},stageControl:async()=>({}),
    catalogStatus:async()=>null, navidromeStatus:async()=>null, remoteControlStatus:async()=>({}), remoteControlPush:()=>{},
    netSearch:async()=>[], integrationStatus:async()=>({}), interfaceRendering:async()=>({}), appearanceSave:async()=>false
  };
}
async function boot() {
  const s=session.fromPartition('integration-modes-'+id,{cache:false});
  s.setPermissionRequestHandler((_w,_p,cb)=>{ metrics.permissions++; cb(false); });
  s.setPermissionCheckHandler(()=>false);
  s.setDevicePermissionHandler(()=>false);
  s.webRequest.onBeforeRequest((req,cb)=>{
    const cancel=!/^(file|data|blob|about):/i.test(req.url);
    if(cancel) metrics.blocked++;
    cb({cancel});
  });
  win=new BrowserWindow({show:false,frame:false,width:820,height:620,useContentSize:true,
    webPreferences:{session:s,nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}});
  win.setSkipTaskbar(true);
  win.setFocusable(false);
  win.setIgnoreMouseEvents(true);
  win.setPosition(-30000,-30000);
  win.setOpacity(0);
  if(win.getOpacity()!==0||win.isFocusable()||win.getPosition()[0]>-10000)throw Error('无法隔离窗口');
  win.showInactive();
  wc=win.webContents;
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  wc.setAudioMuted(true);
  step='初始化隔离窗口';
  await win.loadURL('about:blank');
  wc.debugger.attach('1.3');
  wc.debugger.on('message',(_e,method,params)=>{
    if(method==='Runtime.exceptionThrown')result.errors.push(params.exceptionDetails.exception?.description||params.exceptionDetails.text);
  });
  await command('Page.enable');
  await command('Runtime.enable');
  await command('Page.addScriptToEvaluateOnNewDocument',{source:"if (location.protocol==='file:'&&window===top) ("+offlineBridge+")()"});
  await command('Emulation.setFocusEmulationEnabled',{enabled:true});
  await command('Network.enable');
  await command('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  step='加载真实渲染器';
  await win.loadFile(path.join(root,'src/index.html'));
  if(!await until("!document.body.classList.contains('app-booting')&&window.ListeningStudio?.ready",18000)) throw Error('启动未完成');
  step='等待启动动效';
  await evaluate('EntryMotion.finished.then(()=>true)');
  const v=metrics.viewport=await evaluate(()=>({width:innerWidth,height:innerHeight,scale:devicePixelRatio,visible:!document.hidden,online:navigator.onLine,hardware:!!navigator.mediaDevices}));
  if(!v.visible||v.online||v.hardware||v.scale!==1.5||Math.abs(v.width-820)>2||Math.abs(v.height-620)>2)throw Error('窗口或隔离条件不符 '+JSON.stringify(v));
  check('窄窗和 150% 设备缩放',true,v);
  step='准备测试曲目';
  await evaluate(()=>{
    const wave=new Uint8Array(44+8000*2*90);
    const dv=new DataView(wave.buffer);
    const write=(i,s)=>wave.set(new TextEncoder().encode(s),i);
    const u16=(i,n)=>dv.setUint16(i,n,true), u32=(i,n)=>dv.setUint32(i,n,true);
    write(0,'RIFF');u32(4,wave.length-8);write(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,1);
    u32(24,8000);u32(28,16000);u16(32,2);u16(34,16);write(36,'data');u32(40,wave.length-44);
    const url=URL.createObjectURL(new Blob([wave],{type:'audio/wav'}));
    state.autoHide=state.autoRotate=false;
    setFrameRateLimit(60,false);
    closePanel();closeTrackDetail();switchView('player',{transition:false});
    state.tracks=Array.from({length:6},(_,i)=>({title:'河岸测量 '+(i+1),artist:'联测样本',album:'窗口观察',duration:90,id:'mode-fixture-'+i,url,userConfirmed:true,lyricSongId:'fixture-'+i}));
    audio.muted=true;audio.volume=0;
    const lines=Array.from({length:64},(_,i)=>({t:i,text:'第 '+(i+1)+' 个标记经过观察窗',trans:'Marker '+(i+1)+' reaches the window.'}));
    lines[10].text='沿着河岸的测量员把每一根细小的标尺依次插在浅滩上，等待第二天清晨核对桥洞外缓慢变化的水位';
    lines[10].trans='The survey team sets the gauges in a line across the shallows to compare water levels near the bridge at dawn.';
    lines[10].romanization='Yan zhe he an de ce liang yuan';
    const lrc=field=>lines.filter(line=>line[field]).map(line=>
      '['+String(Math.floor(line.t/60)).padStart(2,'0')+':'+String(line.t%60).padStart(2,'0')+'.00]'+line[field]).join('\n');
    const record={lrc:lrc('text'),tlrc:lrc('trans'),rlrc:lrc('romanization')};
    ripple.cacheGet=async(scope,key)=>scope==='offline'&&key==='local-match:mode-fixture-2'?record:null;
    selectTrack(2,false);
    window.modeInputLog=[];
    for(const type of ['pointerdown','click','focusin','focusout','keydown']){
      document.addEventListener(type,e=>{
        const el=e.target.closest?.('[data-tool],button,input,select');
        if(!el)return;
        window.modeInputLog.push([Math.round(performance.now()),e.type,el.dataset.tool||el.id||el.tagName,e.key||'',document.querySelector('#quickDetailOnce')?.hidden]);
      },true);
    }
  });
  if(!await until('audio.duration===90&&state.lyrics.length===64'))throw Error('内存静音音轨或离线匹配歌词未就绪');
  await evaluate(()=>{
    PlaybackPreferences.set('lyricTrans',true);
    MusicSpace.seek(10.25);
  });
  if(!await until('state.lyricIndex===10&&!audio.seeking'))throw Error('未定位到第 11 句');
  await wait(550);
}
const tool = name=>'#playerTuning [data-tool="'+name+'"]';
const ui = (steps,expected,suggestion,actual)=>({owner:'播放界面与设置组',severity:'P2',steps,expected,suggestion,actual});
const reading = (steps,expected,suggestion)=>({owner:'阅读与歌词组',severity:'P2',steps,expected,suggestion});
async function settled(){
  await until("!document.querySelector('[data-workspace-flight]')",5500);
}
const scene = async()=>{await settled();return evaluate(()=>{
  const focus=document.activeElement, q=document.querySelector('#playerTuning'), full=document.querySelector('#effectPanel');
  const studio=ListeningStudio.inspect();
  return {mode:studio.mode,shell:document.body.dataset.playerShell,current:state.tracks[state.current]?.id,
    time:audio.currentTime,paused:audio.paused,index:state.lyricIndex,follow:studio.follow,
    anchor:document.querySelector('#lyricLines [data-reading-anchor]')?.dataset.lineNumber,
    layout:MusicSpace.style,fontSize:ListeningStudio.quickRead().size,
    quick:!q.hidden,full:full.classList.contains('open'),detail:q.hasAttribute('data-detail'),
    fixed:q.hasAttribute('data-fixed'),fold:q.hasAttribute('data-fold'),side:q.dataset.side,
    focus:focus.id||focus.dataset.tool||focus.tagName,
    visible:focus.checkVisibility({opacityProperty:true,visibilityProperty:true})};
});};
const sustained = d=>d.paused&&d.current==='mode-fixture-2'&&Math.abs(d.time-10.25)<.02&&d.index===10;
const modeNames=['standard','immersive','lyrics','stage','vinyl','collage'];
async function changeMode(n) {
  step='Alt+'+n;
  const before=Date.now();
  await key(String(n),1,90);
  const expected=modeNames[n-1];
  await until("ListeningStudio.inspect().mode==='"+expected+"'&&document.body.dataset.playerShell==='"+expected+"'",2400);
  const ms=Date.now()-before;
  await wait(630);
  const d=await scene();
  metrics.modes.push({expected,observedAfterMs:ms,...d});
  check('Alt+'+n+' 切换至 '+expected+' 并保留暂停位置',d.mode===expected&&d.shell===expected&&sustained(d),d,
    ui('在播放页暂停于第 11 句，依次 Alt+1 到 Alt+6 后 Alt+3。','切至 '+expected+'，媒体时间、当前曲和句号不变。','检查 listening-studio.js 与 listening-shell.js 的键盘路由及视图同步。'));
}
async function tuning() {
  await click('#duetTuneLyrics',650);
  const options=await evaluate(()=>Array.from(document.querySelector('#playerTuning [data-tool=reading-layout]')?.options||[],o=>o.value));
  check('快调提供 18 种阅读排布',options.length===18&&options.includes('turnscale'),options);
  await click(tool('reading-layout'),190);
  await key('End');await key('Enter',0,450);
  const d=await scene();
  check('键盘选择唱盘刻度并保留当前句',d.layout==='turnscale'&&sustained(d),d,
    ui('阅读 → 歌词快调 → 排布 → End、Enter。','保存唱盘刻度并保持当前进度。','检查 player-tuning.js 选择器对原生 select 事件的处理。'));
  const fontStatus=()=>evaluate(()=>{
    const select=document.querySelector('#playerTuning [data-tool=font]');
    const r=select.getBoundingClientRect(), row=select.selectedOptions[0].getBoundingClientRect();
    const h=parseFloat(getComputedStyle(select,'::picker(select)').height);
    const top=row.top<r.top?r.top-6-h:r.bottom+6;
    return {open:select.matches(':open'),focus:document.activeElement===select,value:select.value,
      family:document.querySelector('.qt-verse').style.fontFamily,top,bottom:top+h,
      proof:document.querySelector('.qt-proof').getBoundingClientRect().bottom,
      transport:document.querySelector('#playerView .transport').getBoundingClientRect().top};
  });
  const base=await fontStatus();
  await click(tool('font'),225);
  const picker=await fontStatus();
  await key('ArrowDown',0,250);
  const preview=await fontStatus();
  await shot('08-font');
  await key('Escape',0,320);
  await until("document.querySelector('.qt-verse')?.style.fontFamily==="+JSON.stringify(base.family),3500);
  const back=await fontStatus();
  metrics.picker={base,picker,preview,back};
  check('悬浮字体列表避开预览和播放栏',picker.open&&picker.top>=picker.proof-1&&picker.bottom<=picker.transport+1,picker,
    ui('窄窗阅读快调打开字体列表。','列表上下边界留在预览与播放栏之间。','检查 type-controls.js 的 bindPickers 计算及 player-tuning.css 的锚点。'));
  check('方向键临时试读，Esc 撤回并聚焦字体',preview.value===base.value&&preview.family!==base.family&&back.value===base.value&&back.family===base.family&&!back.open&&back.focus,metrics.picker,
    ui('阅读快调 → 字体 → 方向下键 → Esc。','仅试读，撤销后焦点回到字体选框。','检查 type-controls.js 的试听撤销以及 player-tuning.js 的 Escape 层级。'));
  await click(tool('size-number'),100);
  await command('Input.insertText',{text:'140'});
  await key('Enter',0,400);
  const sized=await scene();
  check('快调数值输入 140% 生效',sized.fontSize===140&&sustained(sized),sized);
  await click(tool('detail'),620);
  const detail=await scene();
  check('原处精调首个字段获焦',detail.quick&&detail.detail&&detail.focus==='weight'&&detail.visible,detail,
    ui('阅读 → 歌词快调 → 精调排布。','聚焦可见的字重编辑框。','检查 player-tuning.js 的 expand 和 sticky 预览高度。'));
  await shot('09-inline');
  await click(tool('all'),850);
  const full={...await scene(),size:await evaluate("document.querySelector('#modeLyricSize')?.value")};
  check('全部设置使用同一字号和曲目',full.full&&!full.quick&&full.size==='140'&&sustained(full),full,
    ui('阅读快调将字号定为 140% → 精调排布 → 全部设置。','完整设置显示 140%，播放位置不变。','核对 type-controls.js 的 reflect 和 player-tuning.js 的 leaveTo。'));
  await shot('10-settings');
  await click('#settingsBack',840);
  const resumed=await scene();
  check('设置返回原处精调并复原焦点',resumed.quick&&resumed.detail&&!resumed.full&&resumed.focus==='all'&&resumed.visible,resumed,
    ui('原处精调 → 全部设置 → 左上返回。','返回精调并聚焦「全部设置」。','检查 ui-layout.js 的 back 和 player-tuning.js 的 resume / restore。'));
  await key('Escape',0,550);
  const quick=await scene();
  check('Esc 返回快调并聚焦精调入口',quick.quick&&!quick.detail&&quick.focus==='detail'&&quick.visible,quick,
    ui('从完整设置返回精调后按 Esc。','快调保留，焦点回到精调排布按钮。','检查 player-tuning.js 的 base 与 restore。'));
  await click(tool('other'),450);
  let opened=await evaluate("!document.querySelector('#quickDetailOnce').hidden");
  if(!opened){
    await shot('10a-route-closed');
    await click(tool('other'),540);
    opened=await evaluate("!document.querySelector('#quickDetailOnce').hidden");
  }
  const menuState=await scene();
  check('精调箭头展开一次性路线菜单',opened&&menuState.focus==='once',menuState,
    ui('精调退回快调 → 点击精调右侧箭头。','显示本次直达完整设置，首项可用。','检查 player-tuning.js 中 showChoice 与 group.onfocusout 的先后顺序。'));
  if(!opened&&menuState.focus==='other')await key('ArrowDown',0,440);
  if(await evaluate("!document.querySelector('#quickDetailOnce').hidden"))await click(tool('once'),750);
  else return await key('Escape',0,700);
  await settled();
  const direct=await scene();
  await key('ArrowLeft',1,800);
  const restored=await scene();
  check('本次直达设置，Alt+左返回快调',direct.full&&restored.quick&&!restored.detail&&restored.focus==='other'&&restored.visible,{direct,restored},
    ui('快调精调箭头 → 本次直达完整设置 → Alt+左。','返回原快调，焦点回到箭头。','核查 ui-layout.js 导航栈、player-tuning.js 的临时路径快照。'));
  await key('Escape',0,700);
  const player=await scene();
  check('Esc 退出快调并聚焦播放页歌词入口',!player.quick&&!player.full&&player.focus==='duetTuneLyrics'&&player.visible&&player.fontSize===140&&sustained(player),player,
    ui('从快调按 Esc 退出。','聚焦歌词快调入口，字号、当前曲和暂停时间保持。','检查 player-tuning.js 的 close(restore) 和设置路径存档。'));
}
async function read() {
  step='长句、手动翻阅和恢复跟随';
  const bounds=metrics.longCue=await evaluate(()=>{
    const box=e=>{if(!e)return null;const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round)};
    const el=document.querySelector('#lyricLines .active');
    return {area:box(document.querySelector('#lyricStageBody')),cue:box(el),trans:box(el?.querySelector('.lyric-trans')),
      active:el?.dataset.lineNumber,len:el?.textContent.length,style:MusicSpace.style,
      overlap:[...document.querySelectorAll('#lyricLines [data-reading-near]:not(.active,[data-reading-out])')].some(x=>{
        const a=box(el),b=box(x);
        return b[2]>a[0]+2&&b[0]<a[2]-2&&b[3]>a[1]+2&&b[1]<a[3]-2;
      })};
  });
  const inside=b=>b&&b[2]>b[0]&&b[3]>b[1]&&b[0]>=bounds.area[0]-1&&b[1]>=bounds.area[1]-1&&b[2]<=bounds.area[2]+1&&b[3]<=bounds.area[3]+1;
  check('140% 长句与译文在阅读区内且相邻句不叠压',inside(bounds.cue)&&inside(bounds.trans)&&!bounds.overlap&&bounds.active==='11'&&bounds.len>140,bounds,
    reading('阅读 → 唱盘刻度 → 字号 140% → 退出快调查看第 11 句。','双语长句保持可见且不与邻行叠压。','检查 reading-layout.js 的 arrange 与阅读区实际安全高度。'));
  await shot('11-long-cue');
  await key('PageDown',0,650);
  const free=await scene();
  check('PageDown 手动前进四句，暂停时间未动',!free.follow&&free.anchor==='15'&&sustained(free),free,
    reading('第 11 句暂停，按 PageDown。','阅读锚点至第 15 句，不寻址音频。','检查 reading-layout.js 的 handleKey、move 及 reading-room.js 的手动状态。'));
  await shot('12-manual');
  await click('#readingFollow',650);
  const followed=await scene();
  check('回到当前句恢复跟随',followed.follow&&followed.anchor==='11'&&sustained(followed),followed,
    reading('手动阅读后点击回到当前句。','聚焦正在唱的第 11 句。','检查 listening-studio.js 的 resume 及 reading-room.js 锚点回收。'));
  await evaluate('audio.play()');
  const moved=await until('state.lyricIndex>=12',6500);
  await evaluate('audio.pause()');
  await wait(580);
  const progress=await scene();
  check('静音播放自然跨句时锚点跟随',moved&&progress.follow&&Number(progress.anchor)===progress.index+1&&progress.time>12,progress,
    reading('恢复跟随后继续播放约两秒，再暂停。','当前句随媒体时钟递进，阅读锚点一致。','检查 listening-studio.js 的 readingFrame 与 reading-layout.js 的 frame。'));
  await shot('13-resumed');
}
async function pin() {
  await click('#duetTuneLyrics',620);
  await click(tool('pin'),200);
  await click(tool('side'),380);
  await key('2',1,800);
  const folded=await scene();
  check('固定快调左置后切模式收为可用图标',folded.mode==='immersive'&&folded.quick&&folded.fixed&&folded.side==='left'&&folded.fold&&await pointer(tool('tune')),folded,
    ui('阅读歌词快调 → 固定 → 换至左侧 → Alt+2。','窄窗快调收为左侧可点击图标。','检查 player-tuning.js 的 fold、reserve 及监听模式切换的 MutationObserver。'));
  if(folded.fold) await click(tool('tune'),560);
  await click(tool('close'),570);
  await click('#duetTuneLyrics',550);
  const reopened=await scene();
  check('重开快调仍在左侧并保持固定',reopened.fixed&&reopened.side==='left'&&reopened.quick,reopened);
  await click(tool('pin'),180);
  await key('Escape',0,530);
  await key('3',1,770);
  const remembered=await scene();
  check('重回阅读保留版式、字号和当前句',remembered.mode==='lyrics'&&remembered.fontSize===140&&remembered.layout==='turnscale'&&Number(remembered.anchor)===remembered.index+1,remembered,
    reading('唱盘刻度 140% → 沉浸 → 阅读。','恢复原排版与字级，并跟随当前句。','检查 listening-studio.js 读取分模式偏好与阅读重建。'));
  await shot('14-return');
}
async function checkManualLyrics(){
  step='人工歌词优先级';
  // Re-enter through normal library restoration. Delay the mocked offline
  // response until the manual cue has rendered. Do not invoke the idle job.
  const file=path.join(sandbox,'manual-fixture.wav');
  const wave=Buffer.alloc(44+8000*2*12);
  wave.write('RIFF');wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8);
  wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22);
  wave.writeUInt32LE(8000,24);wave.writeUInt32LE(16000,28);wave.writeUInt16LE(2,32);
  wave.writeUInt16LE(16,34);wave.write('data',36);wave.writeUInt32LE(wave.length-44,40);
  fs.writeFileSync(file,wave);
  const t={id:'manual-local',title:'人工记号',artist:'样本',album:'观察',path:file,url:require('node:url').pathToFileURL(file).href,duration:12};
  function manualBoot(track){
    localStorage.setItem('ripple-current-track',track.id);
    localStorage.setItem('ripple-single-mode','lyrics');
    localStorage.removeItem('ripple-library-recovery');
    const record={lrc:['[00:00.00]手工标记保存在本机','[00:05.00]下一行保留在这里'].join(String.fromCharCode(10)),source:'manual',savedAt:Date.now()};
    ripple.libraryRead=async()=>({found:true,raw:JSON.stringify([track])});
    ripple.cacheGet=async(scope,key)=>scope==='offline'&&key==='manual-lyric:manual-local'?record:null;
    window.offlineProbeCalls=0;
    const blocked=new Promise(resolve=>{window.releaseOfflineProbe=resolve});
    ripple.netSearch=async()=>{window.offlineProbeCalls++;await blocked;throw Error('offline test')};
  }
  await command('Page.addScriptToEvaluateOnNewDocument',{source:"if(location.protocol==='file:'&&window===top)("+manualBoot+")("+JSON.stringify(t)+")"});
  await win.loadFile(path.join(root,'src/index.html'));
  if(!await until("!document.body.classList.contains('app-booting')&&state.lyrics.length===2&&state.lyricIndex===0",17000))throw Error('手工样本未载入');
  await evaluate('EntryMotion.finished.then(()=>true)');
  if(!await evaluate('state.lyricStage'))await key('3',1,900);
  await until('window.offlineProbeCalls>0',8500);
  await wait(520);
  const snapshot=()=>evaluate(async()=>({
    id:state.tracks[state.current].id,clock:audio.currentTime,count:state.lyrics.length,
    first:state.lyrics[0]?.text,reason:state.lyricEmptyReason,attempts:window.offlineProbeCalls,
    stored:!!(await ripple.cacheGet('offline','manual-lyric:manual-local'))?.lrc,
    active:document.querySelector('#lyricLines .active')?.textContent
  }));
  const before=await snapshot();
  await shot('15-manual-before');
  await evaluate('window.releaseOfflineProbe()');
  await until('state.localMatchJobs.size===0');
  await wait(520);
  const after=await snapshot();
  await shot('16-manual-after');
  await evaluate('loadTrackLyrics(state.tracks[state.current])');
  await wait(400);
  const reload=await snapshot();
  metrics.manualLyrics={before,after,reload};
  check('离线恢复不联网且保留已载入的手工歌词',after.attempts===0&&after.count===before.count&&after.first===before.first&&after.active===before.active,metrics.manualLyrics,{
    title:'离线预匹配会清空阅读中的手工歌词',owner:'阅读与歌词组、公共渲染入口',severity:'P2',
    steps:'将一首未关联在线 ID 的本地曲目放在前四项，预存两句手工歌词。离线恢复这首歌，启动预匹配自动触发，等手工歌词显示后让模拟查询返回离线失败。对照图片 15、16。',
    expected:'手工歌词优先于后台自动匹配，失败后保持首句和阅读位置。',
    actual:'原有 '+before.count+' 句，预匹配后剩 '+after.count+' 句，页面状态为 '+after.reason+'。缓存仍在，重新载入后为 '+reload.count+' 句。',
    suggestion:'在 src/renderer.js 的 warmLocalMatches 中跳过当前曲或已有手工歌词的曲目，并使 autoMatchLocalTrack 的过期、失败、空响应不能覆盖已有手工歌词。loadTrackLyrics 已具备手工优先的读取路径。'
  });
}
async function main(){
  const bootTimeout=setTimeout(()=>finish(2,Error('启动超过 38 秒')),38000);
  await boot(); clearTimeout(bootTimeout);
  metrics.modes=[];
  for(const n of [1,2,3,4,5,6,3]){
    await changeMode(n); await shot('0'+metrics.modes.length+'-'+modeNames[n-1]);
  }
  await tuning(); metrics.tuningEvents=await evaluate('window.modeInputLog'); await read(); await pin(); await checkManualLyrics();
  check('运行期间无未捕获渲染异常',result.errors.length===0,result.errors);
}
function finish(code,error) {
  if(done)return; done=true;
  if(error) result.failure={step,error:String(error.stack||error)};
  result.exitCode=code; result.finishedAt=stamp();
  save('result.json',JSON.stringify(result,null,2));
  const failed=result.checks.filter(c=>!c.ok).length;
  const report=['# 六模式、快调与阅读联测','',
    '运行编号 `'+id+'`，时间 '+result.startedAt+' 至 '+result.finishedAt+'。','',
    '在项目根目录运行 `node tools/parallel-integration-modes.cjs`。每次生成新的独立目录。','',
    '完成 '+result.checks.length+' 项断言，'+failed+' 项未通过。'+(error?'工具提前退出，未完成的路径不计入通过。':''),'',
    '用同一段内存 PCM 定位到 10.25 秒，先按 Alt+1 至 Alt+6，再回到阅读。键鼠通过当前窗口内部调试接口发送。截图序号按操作顺序排列。[事件、边界和焦点数据](./result.json)','',
    ...(error?['失败步骤 '+step+'，'+String(error),'']:[]),
    ...result.checks.map(c=>'- '+(c.ok?'通过':'失败')+' · '+c.name),'',
    ...result.issues.flatMap(i=>['## '+i.severity+' · '+i.title,'',i.owner+'。'+i.steps,'','预期 '+i.expected,'','实际 `'+i.actual+'`','','建议 '+i.suggestion,'']),
    '## 操作证据','',...result.captures.map(c=>'- ['+c.file+'](./'+c.file+')'),'','## 范围','',...result.limitations.map(t=>'- '+t)];
  save('report.md',report.join('\n')+'\n');
  console.log(JSON.stringify({id,code,checks:result.checks.length,failed,errors:result.errors,failure:result.failure,report:out}));
  if(win&&!win.isDestroyed())win.destroy();
  app.exit(code);
}
setTimeout(()=>finish(2,Error('超过 200 秒')),200000).unref();
app.whenReady().then(main).then(()=>finish(result.checks.some(c=>!c.ok)?1:0)).catch(async e=>{
  metrics.tuningEvents=await evaluate('window.modeInputLog').catch(()=>[]);
  await shot('failure').catch(()=>{});
  finish(2,e);
});

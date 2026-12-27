'use strict';
// Run with Node from the project root. Only the window-preview IPC controller
// is installed. Ripple's application entry point and service layer never run.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const wait = require('node:timers/promises').setTimeout;
const root = path.resolve(__dirname, '..');
const id = process.env.RPI_RUN_ID ?? ('sc-' + Date.now() + '-' + crypto.randomUUID().slice(0,8));
if (!/^[A-Za-z0-9_-]+$/.test(id)) throw Error('Invalid RPI_RUN_ID');
const tmp = path.join(root, 'work', 'parallel-integration-79', 'scenes', id);
const out = path.join(root, 'outputs', 'Ripple-并行优化-联测', 'scenes', id);
const src = path.join(root, 'src');
const profile = path.join(tmp, 'profile');
const started = new Date().toISOString();
const modules = ['index.html','renderer.js','preload.js','listening-studio.js','music-space.js','playback-engine.js',
  'stage-output-main.js','stage-output.js','stage-present.js','stage-present-preload.js','stage-view.html',
  'stage-view.js','stage-view.css','stage-view-model.js','feature-stage.js','feature-stage.css','stage-environments.js',
  'stage-dynamics.js','stage-contact.js','scene-transitions.js','stage-catalog.js'];
const fingerprint = () => Object.fromEntries(modules.map(name => [name,
  crypto.createHash('sha256').update(fs.readFileSync(path.join(src, name))).digest('hex')]));
const result = {
  id, started, checks:[], issues:[], metrics:{}, limitations:[
    '两扇窗口均移到屏幕外，透明、不激活且不参与鼠标命中。通过本机窗口预演验证副屏渲染、IPC 与释放，不覆盖实体副屏、热拔插、全屏和系统休眠。',
    '主窗使用项目原始 HTML、渲染器和预加载脚本，独立装载 stage-output-main.js。服务端账号、曲库、授权和设备均未连接。',
    '用自拟逐字文本和零值 PCM，播放时钟来自媒体元素。帧间隔是本机离屏窗口的回调观测，不能推算用户显示器帧率或实际听感。',
    '选择舞台与跳转调用应用已有控制函数，播放使用页面按钮，退出使用预演窗口的 Esc。未遍历全部舞台、画质组合或真实鼠标菜单。'
  ],
  images:[], errors:[], blocked:[], before:fingerprint()
};
const write = (name,value) => fs.writeFileSync(path.join(out,name),value,'utf8');
const json = (name,value) => write(name,JSON.stringify(value,null,2)+'\n');
function finish(error) {
  if (error) result.toolError = String(error.stack || error);
  result.finished = new Date().toISOString();
  result.after = fingerprint();
  result.changed = modules.filter(name=>result.before[name]!==result.after[name]);
  if (result.changed.length) result.limitations.push('执行期间变更，须按新指纹复跑：'+result.changed.join('、'));
  const code = result.exitCode = result.toolError ? 2 : result.checks.some(c=>!c.ok) ? 1 : 0;
  const m = result.metrics;
  const report = ['# 舞台与副屏联测','',started+' 至 '+result.finished+' · '+id,
    '', ['通过','出现断言失败','工具中断'][code]+'，'+result.checks.filter(c=>c.ok).length+' / '+result.checks.length+' 项符合预期。',
    '', '播放零值 PCM，在琴槌、暗礁、电波、纱幕之间连续切换。暂停后快速反向换景、跨句倒拖并更换同一时间点的字幕，恢复后按 Esc 退出，再重开预演验证旧会话隔离。','',
    '## 操作记录','', ...result.checks.map(c=>'- '+(c.ok?'通过':'失败')+' · '+c.name+'。'+c.detail),
    '', '## 时间与画面','',
    '切换同步处理和首个后续动画回调分开计时。副屏以新舞台的可读帧为准。帧间隔采样不含截图，不设固定帧率门槛。首个回调未必已提交到显示器。','',
    '| 舞台 | 同步处理 ms | 主窗下个回调 ms | 副屏报告新景 ms |','|---|---:|---:|---:|',
    ...(m.switches||[]).map(s=>'| '+s.style+' | '+s.sync+' | '+s.nextRaf+' | '+(s.remote??'未见')+' |'),
    '',...Object.entries(m.pacing||{}).map(([k,v])=>'- '+k+'，'+v.n+' 个帧间隔，P95 '+v.p95+' ms，最长 '+v.max+' ms，超 100 ms 共 '+v.over100+' 次。'),
    '',...(m.idle?['静置期间 '+round(m.idle.span)+' ms，主窗发送 '+m.idle.packetCount+' 个时钟包，预演新增 '+m.idle.redraws+' 次绘制。三次像素摘要'+(m.idle.identicalSamples?'相同。':'有差异。'),'']:[]),
    ...result.images.map(n=>'['+n+'](./'+n+')  '),
    '', '## 缺陷记录','',
    ...result.issues.flatMap(i=>['### '+i.severity+' · '+i.owner+' · '+i.title,'',i.steps,'','期望 '+i.expected,'','实测 '+i.actual,'','建议 '+i.suggestion,'']),
    ...(result.issues.length?[]:[code===2?'测试中断，未完成判断。':'本轮未发现已确认的功能缺陷。']),
    '', '## 验证边界','',...result.limitations.map(x=>'- '+x),
    '',...(result.toolError?['工具异常','', '~~~', result.toolError, '~~~','']:[]),
    '[含模块前后 SHA-256 的原始记录](./result.json)',
    ...(m.pacing?[' · [按窗口记录的回调时间与 IPC 状态](./timeline.json)']:[]),
    '', '复跑时从项目根目录执行 `node tools/parallel-integration-scenes.cjs`，默认创建新目录。'];
  write('report.md',report.join('\n')+'\n');
  json('result.json',result);
  console.log('scenes',code,out);
  if (result.toolError) console.error(result.toolError);
  return code;
}

if (!process.versions.electron) {
  // Never reuse a profile or overwrite an earlier run.
  for (const dir of [out, tmp]) {
    fs.mkdirSync(path.dirname(dir), {recursive:true});
    fs.mkdirSync(dir);
  }
  fs.mkdirSync(profile);
  const env = {...process.env, RPI_RUN_ID:id, TMP:tmp, TEMP:tmp, TMPDIR:tmp, LOCALAPPDATA:profile, APPDATA:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawnSync(require('electron'),[
    '--mute-audio','--disable-audio-output','--disable-background-networking','--disable-sync','--disable-component-update',
    '--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows',
    '--disable-features=HardwareMediaKeyHandling,GlobalMediaControls,MediaSessionService,CalculateNativeWinOcclusion',
    '--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required',
    '--force-device-scale-factor=1','--user-data-dir='+profile,__filename
  ],{cwd:root,windowsHide:true,env,timeout:110000,stdio:'inherit'});
  process.exitCode = fs.existsSync(path.join(out,'result.json')) ? (child.status ?? 2) :
    finish(child.error || Error('Electron 提前退出，状态 '+child.status));
} else {
  const {app} = require('electron');
  if(process.env.TEMP!==tmp || process.env.APPDATA!==profile ||
    !app.commandLine.hasSwitch('disable-audio-output') || !app.commandLine.hasSwitch('mute-audio'))
    throw Error('Use node to launch the isolated run');
  for (const key of ['appData','userData','sessionData','crashDumps']) app.setPath(key,profile);
  app.setAppLogsPath(profile);
  app.setPath('temp',tmp);
  app.on('window-all-closed',()=>{});
  app.on('session-created',ses=>{
    ses.setDevicePermissionHandler(()=>false);
    ses.setPermissionCheckHandler(()=>false);
    ses.setPermissionRequestHandler((wc,permission,done)=>{result.blocked.push(permission); done(false);});
    ses.webRequest.onBeforeRequest((req,done)=>{
      let allowed=/^(data:|blob:|about:)/.test(req.url);
      if(req.url.startsWith('file:')) {
        const local = require('node:url').fileURLToPath(req.url);
        allowed = [src,path.join(root,'node_modules','three')].some(dir=>local.startsWith(dir+path.sep));
      }
      if (!allowed) result.blocked.push(req.resourceType);
      done({cancel:!allowed});
    });
  });
  app.on('web-contents-created',(_,wc)=>{
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    wc.on('console-message',({message,lineNumber,sourceId})=>{
      if (/Uncaught|SyntaxError|ReferenceError|TypeError|\[Ripple:error\]/.test(message))
        result.errors.push({file:path.basename(sourceId || ''),lineNumber,message:message.slice(0,220)});
    });
  });
  app.on('browser-window-created',(_,win)=>{
    // Completely unmapped Windows renderers run rAF at 1 Hz on this host.
    // Allow composition only while transparent, off-screen and non-interactive.
    win.setSkipTaskbar(true);
    win.setFocusable(false);
    win.setIgnoreMouseEvents(true);
    win.setPosition(-30000,-30000);
    win.setOpacity(0);
    if(win.getOpacity()!==0 || win.isFocusable() || win.getPosition()[0]>-10000)
      throw Error('离屏隔离未就绪');
  });
  const end = error=>app.exit(finish(error));
  process.once('uncaughtException',end);
  process.once('unhandledRejection',end);
  const watchdog = setTimeout(()=>end(Error('隔离联测超时')),95000);
  app.whenReady().then(run).then(()=>{clearTimeout(watchdog);end();},end);
}

const words = [
  '刻度线旁亮起一枚白点','风向旗绕过旧塔','雨后橘灯映着平静的码头，远方的山谷刚刚露出第一道晨光','山脚的石头染成浅蓝',
  '第七扇窗前停着一只纸鹤','旧桥边的座钟慢了三分钟','林间小路转过了湖畔','帆布上带着细小的水珠'
];
const captions = words.map((text,i)=>({text,t:i*8,trans:'Fixture '+(i+1)+' / shore markers',
  words:Array.from(text,(s,j)=>({text:s,startTime:i*8+8*j/text.length,endTime:i*8+8*(j+1)/text.length}))}));
function loadFixture(lines) {
  const rate=8000, size=rate*64*2, wav=new DataView(new ArrayBuffer(44+size));
  for (const [p,s] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])
    [...s].forEach((c,i)=>wav.setUint8(p+i,c.charCodeAt(0)));
  for (const [p,n] of [[4,size+36],[16,16],[24,rate],[28,rate*2],[40,size]]) wav.setUint32(p,n,true);
  for (const [p,n] of [[20,1],[22,1],[32,2],[34,16]]) wav.setUint16(p,n,true);
  const url=URL.createObjectURL(new Blob([wav.buffer],{type:'audio/wav'}));
  state.tracks=[{id:'rpi-scenes-01',lyricSongId:'rpi-offline',title:'河堤上的刻度',artist:'联测样本',duration:64,url}];
  state.current=0;
  state.trackSelectionGeneration++;
  state.comfortMotion=false;
  state.autoHide=false;
  state.lyricTrans=true;
  syncComfortMotion();
  syncTransportAvailability();
  setLyrics(lines);
  audio.src=url;
  audio.load();
  return url;
}


// Passive probes. No Canvas replacement, mocked clock or forced animation loop
// in the pause test. Stop these observers before measuring idle repaint cost.
function traceFrames() {
  const rows=window.rpiFrames=[];
  const observe=()=>{
    const s=window.StageView?.inspect();
    const layer=document.querySelector('#performanceStage > .feature-stage');
    const trans=SceneTransitions.status();
    rows.push({at:performance.timeOrigin+performance.now(),time:s?.time??MusicSpace.clock(),
      style:layer?.dataset.feature,frame:s?.frames,index:s?.index??state.lyricIndex,
      ready:s?.ready,live:trans.stageLiveLayers,copy:trans.stageCopy});
    window.rpiObserver=requestAnimationFrame(observe);
  };
  observe();
}
function inspectFrame(){
  const node=document.querySelector('#performanceStage > .feature-stage');
  const canvas=node?.querySelector('canvas'), b=canvas?.getBoundingClientRect();
  const overlay=document.querySelector('#projectionSubtitles'), box=overlay?.getBoundingClientRect();
  return {stats:window.StageView?.inspect(),innerWidth,innerHeight,style:node?.dataset.feature,
    title:node?.getAttribute('aria-label'), trans:SceneTransitions.status(),
    viewport:b?[b.left,b.top,b.right-innerWidth,b.bottom-innerHeight]:null,
    raster:canvas?[canvas.width,canvas.height]:null,
    copies:document.querySelectorAll('.stage-layout-copy,.scene-transition-snapshot,.studio-outgoing-set').length,
    canvasCount:document.querySelectorAll('#performanceStage .feature-stage canvas').length,
    caption:overlay&&!overlay.hidden?overlay.firstElementChild.textContent:null,
    fits:box&&box.left>=0&&box.top>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&
      [...overlay.children].every(n=>n.scrollWidth<=overlay.clientWidth+1)};
}
const round = n=>Math.round(n*10)/10;
function stats(rows){
  const gaps=rows.slice(1).map((r,i)=>round(r.at-rows[i].at)).sort((a,b)=>a-b);
  return {n:gaps.length,p95:gaps[Math.ceil(.95*gaps.length)-1],max:gaps.at(-1),over100:gaps.filter(g=>g>100).length};
}
function check(name,ok,detail,owner,steps,expected,suggestion,severity='P2'){
  result.checks.push({name,ok:!!ok,detail});
  if (!ok) result.issues.push({title:name,owner,severity,steps,expected,actual:detail,suggestion});
  console.log(ok?'OK':'FAIL',name,detail);
}
async function until(read,label,ms=10000) {
  const end=Date.now()+ms;
  do {
    const v=await read();
    if (v) return v;
    await wait(45);
  } while (Date.now()<end);
  throw Error('等待超时：'+label+' '+JSON.stringify(result.errors.slice(-2)));
}
async function shot(win,name) {
  const image=await win.webContents.capturePage();
  if (image.isEmpty()) throw Error('空截图 '+name);
  result.images.push(name+'.png');
  write(name+'.png',image.toPNG());
  return crypto.createHash('sha256').update(image.toBitmap()).digest('hex');
}
const wcJS = win=>(fn,...args)=>win.webContents.executeJavaScript(
  typeof fn==='string'?fn:'('+fn.toString()+')(...'+JSON.stringify(args)+')',true);
const owner='舞台与场景组', secondary='独立窗口与副屏组';
async function run() {
  const {BrowserWindow,session,ipcMain}=require('electron');
  const preload=path.join(src,'preload.js');
  const channels=new Set([...fs.readFileSync(preload,'utf8').matchAll(/ipcRenderer\.invoke\('([^']+)'/g)].map(m=>m[1]));
  channels.delete('stage:control');
  for (const channel of channels) ipcMain.handle(channel,()=>{
    if (channel==='app:version') return '8.100.79';
    if (channel==='library:read') return {found:false};
    if (['cache:get','match:get','cache:audioGet','settings:snapshotRead'].includes(channel)) return null;
    if (channel==='library:lyrics') return [];
    if (/^net:|^room:|^auth:start|^remoteControl:enable/.test(channel)) {result.blocked.push(channel);return false;}
    return {};
  });
  const host=new BrowserWindow({width:1180,height:720,frame:false,show:false,useContentSize:true,
    webPreferences:{session:session.fromPartition('rpi-host-'+id),preload,sandbox:true,
      contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
  host.webContents.setAudioMuted(true);
  const controller=require(path.join(src,'stage-output-main.js'))(()=>host,false);
  const main=wcJS(host), m=result.metrics;
  const packets=[];
  let firstPacket, preview, remote;
  ipcMain.on('stage:frame',(_,v)=>{
    if (!firstPacket&&v.snapshot) firstPacket=v;
    const {seq,time,at,seek,paused,seeking,revision}=v.tick;
    packets.push({token:v.token,seq,time,at,seek,paused,seeking,revision,style:v.snapshot?.style});
  });
  async function open(){
    await main("ripple.stageControl('open',null)");
    preview=await until(()=>BrowserWindow.getAllWindows().find(w=>w!==host&&
      w.webContents.getURL().endsWith('/stage-view.html')),'预演窗口');
    remote=wcJS(preview);
    await until(()=>remote('StageView.inspect().ready'),'副屏就绪');
    return main('StageOutput.inspect().token');
  }
  try {
    host.showInactive();
    await host.loadFile(path.join(src,'index.html'));
    host.webContents.send('window:firstShow');
    await until(()=>main("window.ListeningStudio?.ready && !!window.StageOutput && !document.body.classList.contains('app-booting')"),'主窗口启动',18000);
    await main('EntryMotion.finished.then(()=>true)');
    const url=await main(loadFixture,captions);
    await until(()=>main('audio.readyState>=3 && audio.duration===64'),'静音波形');
    await main("ListeningStudio.set('stageStyle','piano_action'); ListeningDesign.go('stage').then(()=>true)");
    await until(()=>main("document.querySelector('#performanceStage > .feature-stage')?.dataset.feature==='piano_action'"),'舞台');
    const play=async wanted=>{
      await main("document.getElementById('play').click()");
      await until(()=>main('state.playing==='+wanted+' && audio.paused!=='+wanted+' && !audio.seeking'),'切换播放状态');
    };
    await play(true);
    await until(()=>main('MusicSpace.clock()>.25'),'媒体时钟');
    const throttle=host.webContents.getBackgroundThrottling();
    const firstToken=await open();
    const onlyVisual=await remote("typeof ripple==='undefined' && document.querySelectorAll('audio,video').length===0");
    const isolated=[host,preview].every(w=>w.getOpacity()===0&&!w.isFocusable()&&w.getPosition()[0]<-10000);
    check('预演只显示画面',onlyVisual&&preview.webContents.isAudioMuted()&&isolated,
      '预演只读与无媒体元素 '+onlyVisual+'，静音 '+preview.webContents.isAudioMuted()+'，两个测试窗口均隔离 '+isolated,
      secondary,'主窗播放时打开本机预演。','演出窗口无音轨和主窗口权限。','检查 stage-output-main.js 的隔离分区与 stage-present-preload.js。');
    await wait(680);
    await Promise.all([main(traceFrames),remote(traceFrames)]);
    await wait(650);
    m.switches=[];
    for(const style of ['tide_reef','signal_valley','silk_veil','piano_action','silk_veil']){
      const s=await main(style=>{
        const t=performance.now();
        ListeningStudio.set('stageStyle',style);
        const sync=performance.now()-t;
        return new Promise(resolve=>requestAnimationFrame(()=>resolve({
          style,start:performance.timeOrigin+t,sync,nextRaf:performance.now()-t
        })));
      },style);
      m.switches.push({style,start:s.start,sync:round(s.sync),nextRaf:round(s.nextRaf)});
      await wait(310);
    }
    await wait(950);
    const stop=()=>{cancelAnimationFrame(window.rpiObserver);return window.rpiFrames};
    const [localFrames,remoteFrames]=await Promise.all([main(stop),remote(stop)]);
    if(!localFrames.length||!remoteFrames.length) throw Error('帧时间采样为空');
    m.pacing={'主窗':stats(localFrames),'副屏预演':stats(remoteFrames)};
    if(Math.min(localFrames.length,remoteFrames.length)<16)
      result.limitations.push('样本量低，存在后台节流或计算机负载干扰，切景回调数据仅用于诊断。');
    for (const [i,s] of m.switches.entries()){
      const next=m.switches[i+1]?.start??Infinity;
      const first=remoteFrames.find(f=>f.at>=s.start&&f.at<next&&f.ready&&f.style===s.style);
      s.remote=first?round(first.at-s.start):null;
    }
    const backwards=rows=>rows.slice(1).filter((r,i)=>r.time+.025<rows[i].time);
    const errors=[...backwards(localFrames),...backwards(remoteFrames)];
    m.backwards=errors;
    const timeline={host:localFrames,preview:remoteFrames,packets};
    json('timeline.json',timeline);
    check('连续换景时双窗时间不倒退',!errors.length&&localFrames.at(-1).time-localFrames[0].time>.3&&
      remoteFrames.at(-1).time-remoteFrames[0].time>.3,
      '超过 25 ms 的回退 '+errors.length+' 次，主窗推进 '+round(localFrames.at(-1).time-localFrames[0].time)+' 秒，预演推进 '+round(remoteFrames.at(-1).time-remoteFrames[0].time)+' 秒。',
      secondary,'播放中每次约隔 310 ms 切换五次舞台，同时记录两窗的时钟。','两侧媒体时钟连续推进。','比对 stage-present.js 的插值时钟与 listening-studio.js 输出的时间锚点。');
    const [a,b]=await Promise.all([main(inspectFrame),remote(inspectFrame)]);
    m.landing={host:a,preview:b,peakLayers:Math.max(...localFrames.map(f=>f.live))};
    const fills=x=>x.viewport&&x.viewport.every(v=>Math.abs(v)<1.1)&&x.raster.every(v=>v>1);
    check('最后一景一致且画面铺到四边',[a,b].every(x=>x.style==='silk_veil'&&fills(x))&&
      b.stats.ready&&!b.stats.error&&await main("MusicSpace.mode==='stage'"),
      '主窗 '+a.style+' 边距 '+JSON.stringify(a.viewport)+'，副屏 '+b.style+' 边距 '+JSON.stringify(b.viewport)+'，单位为 CSS 像素。',
      owner,'琴槌起步，连续换至暗礁、电波、纱幕、琴槌、纱幕，等待 950 ms。','最后一景匹配且四边余量不超过 1 px。','检查 feature-stage.css 舞台四边及 stage-view.js 切换时的配置同步。');
    await shot(host,'01-host');
    await shot(preview,'02-preview');


    await play(false);
    await wait(350);
    if(!await main("state.lyrics[0]?.text==="+JSON.stringify(words[0]))) throw Error('初始样本歌词有变更');
    const paused=await main('MusicSpace.clock()');
    await main("ListeningStudio.set('stageStyle','tide_reef')");
    await wait(65);
    await main("ListeningStudio.set('stageStyle','silk_veil')");
    await wait(1300);
    const [still,stillOut]=await Promise.all([main(inspectFrame),remote(inspectFrame)]);
    const after=await main('MusicSpace.clock()');
    m.paused={paused,after,host:still,preview:stillOut};
    check('暂停后快速反向换景，时间保持不变',Math.abs(after-paused)<.01&&Math.abs(stillOut.stats.time-paused)<.04&&
      [still,stillOut].every(x=>x.style==='silk_veil'),
      '主窗 '+paused.toFixed(3)+' → '+after.toFixed(3)+' 秒，副屏 '+stillOut.stats.time.toFixed(3)+' 秒，终景 '+still.style+' / '+stillOut.style+'。',
      secondary,'暂停，纱幕换暗礁约 65 ms 后切回，等待 1.3 秒。','暂停位置不漂移，预演接受最后一景。','核对 stage-output.js 暂停事件、stage-present.js 锚点以及过渡完成后的终景。');
    const clean=x=>!x.trans.stageCopy&&!x.trans.stageWaiting&&!x.trans.stageAnimations&&!x.trans.stageLiveLayers&&
      !x.trans.snapshot&&!x.trans.bytes&&x.copies===0&&x.canvasCount===1;
    check('反向切景后释放旧图层',[still,stillOut].every(clean)&&m.landing.peakLayers<=2,
      '过渡中主窗保留图层峰值 '+m.landing.peakLayers+'，结束后两窗副本 '+still.copies+' / '+stillOut.copies+'，舞台画布 '+still.canvasCount+' / '+stillOut.canvasCount+'。',
      owner,'连续换景并暂停后原路反向切回，静置 1.3 秒。','两个窗口仅各保留活动舞台，旧画布、动画与过渡引用清零。','检查 scene-transitions.js 的 clearStage 与取消重入时保留的渲染器。');
    await main(()=>{
      const el=document.getElementById('inlineProjectionCaption');
      el.value='translation';
      el.dispatchEvent(new Event('change',{bubbles:true}));
      MusicSpace.seek(18);
    });
    const atTime=async t=>{
      await until(()=>main('!audio.seeking && Math.abs(MusicSpace.clock()-'+t+')<.01'),'停稳在 '+t);
      const revision=await main("ListeningStudio.stageSnapshot().revision");
      const untilMs=Date.now()+2500;
      await wait(390);
      while(Date.now()<untilMs && !await remote((t,revision)=>{
        const s=StageView.inspect();
        return s.ready&&Math.abs(s.time-t)<.03&&s.revision===revision;
      },t,revision)) await wait(70);
      return Promise.all([main(inspectFrame),remote(inspectFrame)]);
    };
    const jump=await atTime(18);
    await shot(preview,'03-seek-forward');
    await main("MusicSpace.seek(2)");
    const back=await atTime(2);
    const revised='返航标记落在石阶的第九级';
    await main((lines,text)=>{lines[0].text=text;delete lines[0].words;setLyrics(lines);},captions,revised);
    const changed=await atTime(2);
    m.seeks={jump,back,changed};
    const matches=([x,y],index,text)=>x.title?.includes(text)&&y.stats.index===index&&
      y.caption===text&&y.fits&&y.stats.ready&&!y.stats.error;
    check('暂停中跨句倒拖及同位置改词',matches(jump,2,words[2])&&matches(back,0,words[0])&&
      matches(changed,0,revised)&&changed[1].stats.revision>back[1].stats.revision,
      '副屏行号 '+[jump,back,changed].map(([,x])=>x.stats.index+1).join(' → ')+'，主窗最终文本「'+changed[0].title+'」，副屏「'+changed[1].caption+'」，副屏文本在边界内 '+[jump,back,changed].every(([,x])=>x.fits)+'。',
      secondary,'暂停后开启独立译文，跳至 18 秒，倒回 2 秒，在原时间点更新首句。','两个窗口按第 3 句、第 1 句、修订首句更新，长句不越界。','检查 stage-output.js 的 stageStamp、stage-view.js 的 captionKey 与 listening-studio.js 的歌词修订缓存。');
    // After settling, compare the rendered images at three instants with
    // primitive paint counters. No polling or trace observer in this window.
    await wait(900);
    const idle=[];
    for(let i=0;i<3;i++) {
      if(i) await wait(620);
      const observation=await remote('({at:performance.timeOrigin+performance.now(),...StageView.inspect()})');
      idle.push({...observation,bitmap:await shot(preview,'0'+(4+i)+'-paused')});
    }
    const span=idle.at(-1).at-idle[0].at;
    const redraws=idle.at(-1).frames-idle[0].frames;
    const same=idle.every(x=>x.bitmap===idle[0].bitmap&&x.time===idle[0].time);
    m.idle={idle,span,redraws,identicalSamples:same};
    m.idle.packetCount=packets.filter(x=>x.at>=idle[0].at&&x.at<=idle.at(-1).at).length;
    if(same&&redraws>span*.01) {
      result.issues.push({owner:secondary,severity:'P3',title:'静止预演持续重复绘制',
        steps:'在风动纱幕暂停并显示独立字幕，等待约 1 秒后不再交互，比较预演窗口三次像素摘要和 StageView.inspect().frames。',
        expected:'画面稳定后可合并完全相同的绘制请求，同时保留字幕、尺寸、音量动态和恢复播放等刷新入口。',
        actual:round(span)+' ms 内新增 '+redraws+' 次渲染，三次截图像素摘要相同且媒体时间未变。仅说明存在重复工作，未测系统功耗。',
        suggestion:'在 stage-present.js 的 subscribe 内区分仅序号和时间戳变化的暂停心跳与有效变更。保留新的快照、seek、字幕位置、静态资源就绪、过渡、分数变化和重新唤醒。'});
    }
    await play(true);
    await until(()=>main('MusicSpace.clock()>2.65'),'恢复推进');
    await wait(380);
    const resumed=await remote('StageView.inspect()');
    const position=await main('MusicSpace.clock()');
    check('恢复播放后两窗继续推进',position>2.65&&resumed.time>2.4&&Math.abs(resumed.time-position)<.5,
      '从 2 秒恢复，主窗 '+position.toFixed(3)+' 秒，副屏 '+resumed.time.toFixed(3)+' 秒。读数为相邻两次异步采样。',
      secondary,'暂停倒拖到 2 秒，点击播放。','主窗与预演继续前进。','检查 stage-present.js 解除暂停后首次时间锚点与播放更新。');
    const wc=preview.webContents;
    let keyReceived=false;
    wc.prependListener('before-input-event',(_,e)=>{if(e.type==='keyDown'&&e.key==='Escape') keyReceived=true;});
    wc.sendInputEvent({type:'keyDown',keyCode:'Escape'});
    if(!wc.isDestroyed()) wc.sendInputEvent({type:'keyUp',keyCode:'Escape'});
    for(let i=0;i<24&&!preview.isDestroyed();i++) await wait(50);
    await wait(160);
    const closed=preview.isDestroyed();
    if(!closed&&!keyReceived) throw Error('预演窗口没有接到测试 Esc 按键');
    const count=packets.length;
    await wait(420);
    const exit=await main('({active:StageOutput.inspect().active,time:MusicSpace.clock(),playing:state.playing})');
    m.exit={...exit,closed,keyReceived,lateFrames:packets.length-count,restored:host.webContents.getBackgroundThrottling()===throttle};
    check('Esc 仅退出副屏并停止发送',closed&&!exit.active&&exit.playing&&exit.time>position&&
      packets.length===count&&m.exit.restored,
      '销毁 '+closed+'，退出稳定后 420 ms 新发包 '+(packets.length-count)+'，主窗播放 '+exit.playing+'，节流设置还原 '+m.exit.restored+'。',
      secondary,'保持主窗播放，在预演窗口按 Esc。','仅销毁预演窗口，主窗继续播放并停止投递。','检查 stage-output-main.js 的 close 和 stage-output.js 的 schedule。','P1');
    if(!closed) await main('StageOutput.stop()');
    await play(false);
    await main("ListeningStudio.set('stageStyle','signal_valley'); MusicSpace.seek(10)");
    await wait(460);
    const secondToken=await open();
    await wait(320);
    const initial=await remote(inspectFrame);
    // Replay a real, earlier score after reconnecting, with a deliberately
    // high sequence, to distinguish session rejection from sequence checks.
    const old=structuredClone(firstPacket);
    old.tick.seq+=1e6;
    preview.webContents.send('stage:render',old);
    await wait(320);
    const later=await remote(inspectFrame);
    m.reopened={firstToken,secondToken,initial,later};
    check('重开后拒收上一场的延迟帧',secondToken>firstToken&&[initial,later].every(x=>
      x.style==='signal_valley'&&x.caption===words[1]&&Math.abs(x.stats.time-10)<.05),
      '会话 '+firstToken+' → '+secondToken+'，注入旧帧后画面 '+later.style+'，第 '+(later.stats.index+1)+' 句，位置 '+later.stats.time+' 秒。',
      secondary,'关掉预演，选择山谷电波并停在 10 秒，重开后在测试 IPC 层重放上一会话带高序号的首帧。','新窗口拒绝旧会话数据。','检查 stage-present.js 在订阅入口的 token 校验和首帧初始化。');
    await shot(preview,'07-reopened');
    await main('StageOutput.stop()');
    await wait(500);
    const lost=await main('!StageOutput.inspect().active && !document.querySelector("iframe[src*=stage-view]")');
    check('主窗停止后无残留预演窗口',lost&&preview.isDestroyed()&&BrowserWindow.getAllWindows().length===1,
      '独立窗口销毁 '+preview.isDestroyed()+'，无内嵌预演 '+lost+'，测试进程剩余窗口 '+BrowserWindow.getAllWindows().length+'。',
      secondary,'在主窗执行结束预演。','预演销毁，主窗保留。','检查 stage-output.js 与 stage-output-main.js 的停止流程。');
    check('渲染器无未捕获异常',result.errors.length===0,'异常 '+result.errors.length+' 条。'+JSON.stringify(result.errors.slice(0,2)),
      owner,'按本报告全流程运行。','无未捕获渲染异常。','按 result.json 的源文件和行号定位。');
    json('timeline.json',timeline);
    await main(url=>{audio.pause();audio.removeAttribute('src');audio.load();URL.revokeObjectURL(url);},url);
  } finally {
    controller.close();
    for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.destroy();
  }
}

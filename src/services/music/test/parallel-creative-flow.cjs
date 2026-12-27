'use strict';
// Run with Node. The Electron child loads Ripple in a fresh, muted offline profile.
// Only chooser results and explicit storage faults are substituted.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {setTimeout: wait} = require('node:timers/promises');
const root = path.resolve(__dirname,'../../../..');
const base = path.join(root,'work/parallel-creative-79/main');
const probe = process.argv.includes('--probe');
const evidence = process.argv.includes('--evidence');
if (!process.versions.electron) {
  fs.mkdirSync(base,{recursive:true});
  const dir = fs.mkdtempSync(path.join(base,'run-'));
  const env = {...process.env,TEMP:dir,TMP:dir,TMPDIR:dir,APPDATA:dir,LOCALAPPDATA:dir};
  for (const key of Object.keys(env)) if (/^(RIPPLE_|ELECTRON_RUN_AS_NODE)/.test(key)) delete env[key];
  Object.assign(env,{RIPPLE_NATIVE_QA:'background',RIPPLE_SKIP_GUIDE:'1',RIPPLE_CAPTURE_WIDTH:'1280',RIPPLE_CAPTURE_HEIGHT:'800'});
  const child = require('node:child_process').spawnSync(require('electron'),[
    __filename,'--user-data-dir='+path.join(dir,'profile'),'--remote-debugging-port=0','--mute-audio',
    '--disable-background-networking','--disable-features=HardwareMediaKeyHandling,CalculateNativeWinOcclusion',
    '--disable-background-timer-throttling','--force-device-scale-factor=1',...process.argv.slice(2)
  ],{cwd:root,env,windowsHide:true,stdio:'inherit',timeout:120000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app,BrowserWindow,dialog,session,globalShortcut} = require('electron');
  const dir = path.dirname(app.getPath('userData'));
  assert.equal(path.dirname(dir),base);
  assert.equal(path.basename(app.getPath('userData')),'profile');
  assert.equal(process.env.RIPPLE_NATIVE_QA,'background');
  assert(app.commandLine.hasSwitch('mute-audio') && app.commandLine.getSwitchValue('remote-debugging-port')==='0');
  const output = evidence ? path.join(root,'outputs/Ripple-并行优化-创作工作室/flow') : dir;
  fs.mkdirSync(output,{recursive:true});
  const results = {checks:[],errors:[]}, prefix = probe ? 'before' : 'after';
  const saved = ext=>path.join(dir,'islands.'+ext);
  let openFile=saved('rippleart'), cancel=false, failRead=true, failWrite=false, draftWrites=0;
  dialog.showSaveDialog = async (...args)=>cancel ? {canceled:true} : {filePath:saved(args.at(-1).filters[0].extensions[0])};
  dialog.showOpenDialog = async ()=>cancel ? {canceled:true} : {filePaths:[openFile]};
  globalShortcut.register = ()=>false;
  globalThis.fetch = async ()=>{throw Error('Offline fixture');};
  app.on('session-created',s=>s.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_req,cb)=>cb({cancel:true})));
  const library = require('../../../creative-library');
  const create = library.createLibrary;
  library.createLibrary = (...args)=>{
    assert.equal(args[0],path.join(dir,'profile/creative-works'));
    const lib = create(...args);
    return {request(req){
      if (req.action==='draft') {
        if (!req.project && failRead) {failRead=false;return {ok:false,error:'暂时无法读取草稿'};}
        if (req.project) {
          draftWrites++;
          if (failWrite) return {ok:false,error:'测试写入失败'};
        }
      }
      return lib.request(req);
    }};
  };
  async function until(fn,label,timeout=10000) {
    for (const end=Date.now()+timeout; Date.now()<end; ) {
      const v=await fn();
      if (v) return v;
      await wait(40);
    }
    throw Error('Timeout: '+label);
  }
  function check(label,ok,actual,baseline=false) {
    const pass=!!ok;
    results.checks.push({label,pass,actual});
    console.log(pass?'PASS':'FAIL',label,JSON.stringify(actual??''));
    if (!probe || !baseline) assert.ok(pass,label);
  }
  require('../../../main.js');
  (async()=>{
    await app.whenReady();
    session.defaultSession.setPermissionRequestHandler((_wc,_p,cb)=>cb(false));
    const win=await until(()=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/src/index.html')),'main window',30000);
    const wc=win.webContents;
    const js=code=>wc.executeJavaScript(code,true);
    const run=(fn,...args)=>js('('+fn+').apply(null,'+JSON.stringify(args)+')');
    const ready=()=>until(()=>js('document.readyState==="complete"&&!document.body.classList.contains("app-booting")&&!!window.ListeningStudio?.ready'),'boot',30000);
    const stable=()=>until(()=>js('!!window.CreativeStudio?.inspect().opened&&!CreativeStudio.inspect().busy&&!document.querySelector("#creativeStudio").hasAttribute("data-preparing")'),'editor');
    const frames=()=>js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
    async function shot(name) {
      await frames();await wait(180);
      const data=(await wc.capturePage()).toPNG();
      fs.writeFileSync(path.join(output,prefix+'-'+name+'.png'),data);
    }
    const click=async selector=>{
      await run(s=>{
        const b=document.querySelector(s);
        if(!b||b.disabled)throw Error('Unreachable '+s);
        b.click();
      },selector);
      await wait(40);
    };
    const input=(sel,value)=>run((s,v)=>{
      const e=document.querySelector(s);
      e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));
    },sel,value);
    const key=async (keyCode,modifiers=[])=>{
      wc.sendInputEvent({type:'keyDown',keyCode,modifiers});wc.sendInputEvent({type:'keyUp',keyCode,modifiers});await wait(80);
    };
    const flush=()=>js('CreativeStudio.flushDraft().then(()=>true)');
    const active=()=>js('CreativeStudio.inspect()');
    const workName=()=>js('document.querySelector("#creativeWorkName").value');
    const draft=()=>js('ripple.creativeLibrary({action:"draft"}).then(r=>r.project?.design.title)');
    const gallery=async ()=>{
      if(!(await active()).gallery)await click('#creativeGalleryToggle');
      await until(()=>js('document.querySelector(".creative-work")!==null'),'gallery');
    };
    wc.on('console-message',({message})=>{if (/Uncaught|Ripple:error/.test(message)) results.errors.push(message.slice(0,180));});
    await ready();
    await run(async ()=>{
      if (state.tracks.length) throw Error('Test library must be empty');
      Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});
      closePanel();switchView('player',{transition:false});state.autoHide=false;state.autoRotate=false;
      const art=(w,h,alternate=false)=>{
        const c=document.createElement('canvas');c.width=w;c.height=h;
        const ctx=c.getContext('2d');ctx.scale(w/1600,h/900);
        const sky=ctx.createLinearGradient(0,0,0,900);
        sky.addColorStop(0,alternate?'#ecadaa':'#648294');sky.addColorStop(.6,alternate?'#f8e4b6':'#f1c898');
        sky.addColorStop(1,'#78b7ba');ctx.fillStyle=sky;ctx.fillRect(0,0,1600,900);
        ctx.fillStyle='#ffe6b5';ctx.beginPath();ctx.arc(456,363,135,0,Math.PI*2);ctx.fill();
        for(let i=0;i<4;i++){
          ctx.beginPath();ctx.moveTo(0,900);
          for(let x=0;x<=1600;x+=8)ctx.lineTo(x,445+i*84+Math.sin(x/163+i*1.4)*59+Math.sin(x/71+i*2.1)*18);
          ctx.lineTo(1600,900);ctx.fillStyle=['#72949b','#517884','#235064','#133849'][i];ctx.fill();
        }
        return c.toDataURL();
      };
      window.geom={background:art(1600,900),cover:art(420,420),other:art(400,400,true)};
      state.tracks=[{userConfirmed:true,id:'draft-test',title:'日光折入纸页',artist:'几何实验室',album:'圆与山',duration:60,coverUrl:geom.other}];
      state.current=0;
      await DeferredModules.load('creative');
      CreativeStudio.init();
      const saved=await ripple.creativeLibrary({action:'draft',project:{schema:CreativeCore.SCHEMA,version:1,createdAt:'2025-01-02T03:04:05.000Z',
        background:geom.background,cover:geom.cover,design:{title:'旧稿还在',subtitle:'光落在第七层山脊',format:'portrait',zoom:132}},
        thumbnail:art(128,72),customName:true,name:'岛屿手记'});
      if(!saved.ok)throw Error(saved.error);
      document.querySelector('#creativeOpen').focus();
    });
    draftWrites=0;
    await js('CreativeStudio.open()');await stable();await flush();
    const initial={writes:draftWrites,disk:await draft(),hasBackground:(await active()).hasBackground};
    check('恢复失败不自动覆盖旧稿',initial.writes===0&&initial.disk==='旧稿还在'&&!initial.hasBackground,initial,true);
    await shot('restore');
    await click('#creativeDraftRetry');await stable();await flush();
    check('重试恢复原图和名称',(await active()).design.title==='旧稿还在'&&await workName()==='岛屿手记',
      {title:(await active()).design.title,name:await workName(),writes:draftWrites},true);
    await js('CreativeStudio.loadProject({schema:CreativeCore.SCHEMA,version:1,background:geom.background,cover:geom.cover,createdAt:"2025-01-02T03:04:05.000Z",design:{title:"越过七座山",subtitle:"第 07 号观察记录",format:"portrait",zoom:132}})');
    await frames();await shot('portrait');
    const ratios=await js('Array.from(document.querySelectorAll("[data-template] canvas"),e=>[e.width,e.height])');
    check('三张模板遵循竖版比例',ratios.length===3&&ratios.every(([w,h])=>Math.abs(w/h-9/16)<.005),ratios,true);
    await click('#art-tab-text');await click('#creativeFillSong');await stable();
    const filled=await js('window.filled=CreativeStudio.project();filled.cover!==geom.cover&&!!filled.cover');
    check('带入当前歌曲更换封面',filled);
    await click('#creativeUndo');
    check('撤销还原标题与封面',await js('CreativeStudio.project().cover===geom.cover&&CreativeStudio.project().design.title==="越过七座山"'),(await active()).design.title,true);
    await click('#creativeRedo');check('重做恢复歌曲封面',await js('CreativeStudio.project().cover===filled.cover'));
    await click('#creativeUndo');
    await click('#art-tab-works');await input('#creativeWorkName','群山与岛');
    await click('#creativeKeep');await stable();await click('#creativeKeep');await stable();
    await click('#art-tab-text');await input('#creativeTitle','正在编辑的岸线');await flush();
    const beforeHistory=(await active()).history;
    await gallery();
    const ids=await js('Array.from(document.querySelectorAll(".creative-work"),e=>e.dataset.work)');
    check('同名作品分别保留',ids.length===2&&ids[0]!==ids[1]);
    await click('[data-work-action="present"]');await until(async()=>(await active()).desk,'static presentation');
    await flush();
    const afterPresent={disk:await draft(),title:(await active()).design.title,undo:(await active()).history.undo};
    check('展映其他作品不替换草稿与历史',afterPresent.disk==='正在编辑的岸线'&&afterPresent.title===afterPresent.disk&&afterPresent.undo===beforeHistory.undo,afterPresent,true);
    await click('#creativeDeskExit');await js('CreativeStudio.open()');await stable();
    if((await active()).gallery)await click('#creativeGalleryToggle');
    await click('#art-tab-text');await input('#creativeTitle','写盘失败时的编辑');failWrite=true;
    await gallery();await click('[data-work-action="edit"]');await stable();
    check('草稿写入失败保留编辑', (await active()).design.title==='写盘失败时的编辑',(await active()).design.title,true);
    failWrite=false;
    if (probe) return;
    await click('#creativeDraftRetry');await flush();
    check('重试写入后磁盘内容一致',await draft()==='写盘失败时的编辑');
    await click('[data-work-action="present"]');await until(async()=>(await active()).desk,'preview');
    await click('#creativeDeskMake');await stable();
    check('从展映明确继续编辑，历史独立',await workName()==='群山与岛'&&(await active()).design.title==='越过七座山'&&(await active()).history.undo===0);
    const burst=await run(async()=>{
      const input=document.querySelector('#creativeTitle'),start=CreativeStudio.inspect().paintCount;
      let first;
      for(let i=1;i<=50;i++){
        input.value='沿着雾的边缘 '+i;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        if(i===1)first=CreativeStudio.flushDraft();
      }
      await Promise.all([first,CreativeStudio.flushDraft()]);
      const s=CreativeStudio.inspect();
      return {entries:s.history.entries,paints:s.paintCount-start,saved:s.savedEpoch===s.draftEpoch&&s.draftPending===0};
    });
    check('连续输入与在途草稿以末次为准',burst.saved&&burst.entries<=4&&await draft()==='沿着雾的边缘 50',burst);
    await click('#art-tab-layout');
    await input('[data-design="format"]','square');
    await input('[data-design="format"]','wide');
    await click('#creativeUndo');check('连续选择比例可逐项撤销',(await active()).design.format==='square');
    await click('#creativeRedo');check('重做选中的画幅',(await active()).design.format==='wide');
    await js('document.querySelector("#art-layout details").open=true;document.querySelector("#art-layout [data-design=zoom]").focus()');
    await input('[data-design="zoom"]',153);
    await key('Z',['control']);
    check('滑块键盘撤销',(await active()).design.zoom===132,(await active()).design.zoom);
    await key('Y',['control']);check('滑块键盘重做',(await active()).design.zoom===153);
    await click('#art-tab-text');
    await input('#creativeTitle','山脚的风将纸页一遍遍翻到海岸'.repeat(6));await frames();
    const truncation=await js('document.querySelector("#creativeTruncation").innerText');
    check('长标题明确提示省略',truncation.includes('标题'),truncation);
    await shot('long');
    await input('#creativeTitle','昼夜交界的岛屿');await frames();
    check('标题恢复后提示消失',await js('document.querySelector("#creativeTruncation").hidden'));
    await run(()=>{state.tracks[0].title='X:\\offline-fixture\\private-demo.png';state.tracks[0].album='https://offline.invalid/user-token';});
    await click('#creativeFillSong');await stable();
    check('带入元数据排除文件路径与链接',await js('!JSON.stringify(CreativeStudio.project().design).match(/private-demo|user-token/)'));
    await click('#creativeUndo');
    await click('#art-tab-picture');await click('[data-template="sleeve"]');
    await input('[data-design="zoom"]',100);
    await input('[data-design="shade"]',48);
    await click('#creativeGuideToggle');
    await click('#creativeSaveProject');await stable();
    const project=JSON.parse(fs.readFileSync(saved('rippleart'),'utf8'));
    check('可编辑工程落盘不携带曲目、路径和账户',project.design.title==='昼夜交界的岛屿'&&!!project.cover&&
      !JSON.stringify(project).match(/user-token|private-demo|draft-test|offline-fixture|coverUrl|"account"/),Object.keys(project));
    await click('#creativeExport');await stable();
    const png=fs.readFileSync(saved('png'));
    const size=require('electron').nativeImage.createFromBuffer(png).getSize();
    check('全尺寸导出 PNG 可解码',size.width===2560&&size.height===1440,size);
    if(evidence)fs.writeFileSync(path.join(output,'poster.png'),png);
    await shot('export');
    cancel=true;
    await click('#creativeExport');await stable();
    check('取消导出不写盘',fs.readFileSync(saved('png')).equals(png)&&await js('document.querySelector("#creativeStatus").innerText.includes("取消")'));
    await click('#creativeImport');await stable();cancel=false;
    check('取消导入保留工程',(await active()).design.title===project.design.title);
    await click('#art-tab-text');await input('#creativeTitle','临时的蓝色岸边');
    openFile=path.join(dir,'broken.rippleart');fs.writeFileSync(openFile,'{"bad"');
    const history=(await active()).history;
    await click('#creativeImport');await stable();
    check('损坏文件保留编辑和历史',(await active()).design.title==='临时的蓝色岸边'&&history.undo===(await active()).history.undo);
    openFile=saved('rippleart');
    await click('#creativeImport');await stable();
    check('导入不沿用上一作品的名字',(await workName())===''&&(await active()).history.undo===0);
    check('再次打开工程后设计和图片一致',await run(p=>JSON.stringify(p)===JSON.stringify(CreativeStudio.project()),project));
    await flush();
    const libraryDir=path.join(dir,'profile/creative-works'),indexFile=path.join(libraryDir,'index.json');
    const index=JSON.parse(fs.readFileSync(indexFile,'utf8'));
    const misplaced=path.join(libraryDir,index.works[0].file);
    fs.renameSync(misplaced,misplaced+'.held');
    index.works[1].thumbnail='bad-thumbnail';
    fs.writeFileSync(indexFile,JSON.stringify(index));
    await gallery();await frames();
    check('坏预览独立占位，缺文件标记在对应卡片',await js('document.querySelectorAll(".creative-placeholder").length===1&&document.querySelector(".creative-work time").textContent.includes("缺失")'));
    await click('[data-work-action="edit"]');await stable();
    check('缺失作品读取不影响编辑', (await active()).gallery&&(await active()).design.title===project.design.title);
    await shot('gallery');
    fs.renameSync(misplaced+'.held',misplaced);
    await click('[data-work-action="edit"]');await stable();
    check('文件恢复后可直接重试',(await active()).design.title==='越过七座山'&&await workName()==='群山与岛');
    await click('#art-tab-works');await input('#creativeWorkName','重新启程 07');await flush();
    const started=await run(async ()=>{
      const rate=8000,length=rate*60,wave=new Uint8Array(44+length);wave.fill(128,44);
      const data=new DataView(wave.buffer);
      for(const [i,t] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])for(let j=0;j<t.length;j++)wave[i+j]=t.charCodeAt(j);
      for(const [i,n] of [[4,length+36],[16,16],[24,rate],[28,rate],[40,length]])data.setUint32(i,n,true);
      for(const [i,n] of [[20,1],[22,1],[32,1],[34,8]])data.setUint16(i,n,true);
      audio.src=URL.createObjectURL(new Blob([wave],{type:'audio/wav'}));audio.muted=true;
      await audio.play();
      return {mode:MusicSpace.inspect().mode,time:audio.currentTime,queue:[...state.playQueue],index:state.current};
    });
    await click('#creativeArtworkPresent');await until(async()=>(await active()).staticDesk,'artwork desk');
    await wait(340);
    check('静态展映释放场景帧且播放继续',await js('!audio.paused&&!state.renderFrame&&!state.renderWakeTimer'));
    await key('Escape');
    const returned=await js('({mode:MusicSpace.inspect().mode,time:audio.currentTime,queue:[...state.playQueue],index:state.current,desk:CreativeStudio.inspect().desk,canvas:document.querySelector("#creativeDeskArt").width})');
    check('Esc 返回保持时间、队列与播放模式',!returned.desk&&returned.time>started.time&&returned.canvas===1&&returned.mode===started.mode&&
      returned.index===started.index&&JSON.stringify(started.queue)===JSON.stringify(returned.queue),{start:started.time,after:returned.time,mode:returned.mode});
    await js('CreativeStudio.open()');await stable();await click('#creativePresent');await wait(170);
    check('场景展映启动时钟',(await active()).clockTimer&&!await js('audio.paused'));
    await key('Escape');
    check('结束场景展映释放时钟与遮罩',!(await active()).clockTimer&&await js('!document.body.matches(".creative-desk,.creative-capture,.creative-static-desk,.creative-editing")'));
    await js('audio.pause();CreativeStudio.open()');await stable();await click('#art-tab-text');
    await input('#creativeTitle','雨后的小岛');
    await key('Escape');await flush();
    check('Esc 退出立即写入，释放预览帧',!(await active()).opened&&!(await active()).previewRaf&&await draft()==='雨后的小岛');
    const writes=draftWrites;
    const reload=async ()=>{
      const loaded=require('node:events').once(wc,'did-finish-load');
      wc.reload();await loaded;await ready();
      await js('document.querySelector("#creativeOpen").click()');await stable();
    };
    await reload();
    await flush();
    check('重载恢复自定名、封面和内容，未重复写入',await workName()==='重新启程 07'&&(await active()).design.title==='雨后的小岛'&&(await active()).hasCover&&writes===draftWrites,
      {name:await workName(),title:(await active()).design.title,writes:draftWrites-writes});
    await shot('reload');
    failRead=true;
    await reload();
    await click('#creativeImport');await stable();await flush();
    check('读失败后手动打开其他工程仍保护旧草稿',await draft()==='雨后的小岛'&&(await active()).design.title===project.design.title);
    await click('#creativeDraftRetry');await flush();
    check('明确替换后才恢复自动保存',await draft()===project.design.title);
    await click('#art-tab-picture');await click('#creativeCapture');await stable();
    const capture=await active();
    check('重新取景恢复画布并清除取景状态',capture.hasBackground&&capture.history.undo===0&&capture.sourceSize.width===1280&&
      await js('!document.body.classList.contains("creative-capture")'),capture.sourceSize);
    await flush();await js('CreativeStudio.close()');
  })().then(()=>{
    check('无渲染异常',!results.errors.length,results.errors);
    fs.writeFileSync(path.join(output,prefix+'.json'),JSON.stringify(results,null,2));
    app.exit(0);
  }).catch(e=>{console.error(e);app.exit(1);});
}

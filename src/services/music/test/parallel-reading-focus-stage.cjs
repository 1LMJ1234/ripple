'use strict';
// node src/services/music/test/parallel-reading-focus-stage.cjs
// Exercise the real renderer and styles without loading the player or its profile.
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname, '../../../..');
const src = path.join(root, 'src');
if (!process.versions.electron) {
  const dir = path.join(root,'work','parallel-reading-79','focus');
  fs.mkdirSync(dir,{recursive:true});
  const profile = fs.mkdtempSync(path.join(dir,'run-'));
  const env = {...process.env, TEMP:profile, TMP:profile, TMPDIR:profile, APPDATA:profile, LOCALAPPDATA:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const run = require('node:child_process').spawnSync(require('electron'),[
    '--user-data-dir='+profile,'--mute-audio','--disable-background-networking',__filename
  ], {cwd:root,env,windowsHide:true,stdio:'inherit',timeout:150000});
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
} else {
  const {app,BrowserWindow,session} = require('electron');
  const dir = process.env.TEMP;
  app.disableHardwareAcceleration();
  app.setPath('userData',dir);
  app.setPath('sessionData',dir);
  app.whenReady().then(async()=>{
    const isolated = session.fromPartition('parallel-reading-focus');
    isolated.setPermissionCheckHandler(()=>false);
    isolated.setPermissionRequestHandler((_wc,_p,done)=>done(false));
    isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_d,done)=>done({cancel:true}));
    const win = new BrowserWindow({useContentSize:true,width:1480,height:860,show:false,frame:false,
      webPreferences:{offscreen:true,session:isolated,sandbox:true,contextIsolation:true,backgroundThrottling:false}});
    const wc=win.webContents;
    wc.setAudioMuted(true);
    const markup=fs.readFileSync(path.join(src,'index.html'),'utf8');
    const styles=markup.match(/<link rel="stylesheet"[^>]*>/g).join('\n');
    const page=path.join(dir,'fixture.html');
    fs.writeFileSync(page,`<!doctype html><html lang="zh-CN" data-theme="dark"><head><meta charset="UTF-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'self' data: file:; script-src 'self' file:; style-src 'self' 'unsafe-inline' file:">
      <base href="${pathToFileURL(src+path.sep)}">${styles}</head>
      <body data-view="player" data-player-shell="stage" data-single-mode="stage" data-stage-shell="book" data-listen="stage">
      <main class="app-shell"><div class="content"><div id="playerView" class="active">
      <section id="performanceStage" data-style="kinetic">
      <div id="stageInkBounds"></div><div class="performance-footer"></div></section></div></div></main>
      ${['listening-engine','lyric-presentation','stage-catalog','book-stage'].map(id=>'<script src="'+id+'.js"></script>').join('')}</body></html>`);
    await win.loadFile(page);
    wc.debugger.attach('1.3');
    const run=code=>wc.executeJavaScript(code,true);
    const snap=async label=>{
      await new Promise(done=>setTimeout(done,260));
      const image=await wc.capturePage();
      fs.writeFileSync(path.join(dir,label+'.png'),image.resize({width:1110}).toPNG());
    };
    const errors=[], cases=[];
    function test(label,pass,data) {
      if(!pass) errors.push(label);
      cases.push({label,pass,data});
      console.log(pass?'PASS':'FAIL', label, pass?'':JSON.stringify(data));
    }
    await run('('+fixture.toString()+')()');
    await run('start("lyric_book", "horizontal", 15, false); settle()');
    const ready=await run('cue(15,31.96,false);waitForPage()');
    test('idle preparation',ready,ready);
    const begin=await run('sample()');
    const immediate=await run('cue(16,32.01,false); sample()');
    await run('settle()');
    const next=await run('sample()');
    await snap('turn');
    await run('cue(16,32.11,false);settle()');
    await snap('turn-motion');
    test('no camera cut on pre-rendered spread before the next media tick',
      immediate.lens.every((v,i)=>Math.abs(v-next.lens[i])<.02),{begin,immediate,next});
    const steps=await run('Array.from({length:5},(_,i)=>{cue(16,32.12+.025*i,false);return sample().lens})');
    test('camera travels with media clock',new Set(steps.map(p=>p.join())).size===5,steps);
    const stopped=await run('cue(16,32.24,true);sample()');
    test('pause settles the new sheet',stopped.active && !stopped.turning && stopped.opacity===1,stopped);
    const layouts=[['lyric_book','vertical','vertical'],['lyric_book','horizontal','horizontal'],['lyric_paper','horizontal','paper']];
    for (const [id,orientation,tag] of layouts) {
      await run(`start("${id}","${orientation}",0,true);settle()`);
      const first=await run('sample()');
      const {x,y}=first;
      await wc.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:180});
      await new Promise(done=>setTimeout(done,420));
      const free=await run('sample()');
      if(tag==='vertical')await snap(tag+'-browse');
      test(tag+' wheel releases camera and moves text',free.free && Math.abs(free.scroll-first.scroll)>3,{first,free});
      const back=await run('document.querySelector("#paperResume").click();settle().then(sample)');
      if(tag==='vertical')await snap(tag+'-return');
      test(tag+' resume without seek',back.active && !back.free && back.time===first.time && back.margin>=-2,back);
      // A page held by the user stays put while the song advances.
      const held=await run('pageKey("PageDown"); cue(4,8.2,false);sample()');
      test(tag+' holds manual page until resume',held.free && !held.active,held);
      const resumed=await run('document.querySelector("#paperResume").click();settle().then(sample)');
      test(tag+' returns to the live cue',resumed.active && resumed.time===8.2 && !resumed.free && resumed.margin>=-2,resumed);
      const switched=await run(`pageKey("PageDown");start("${id}","${orientation}",5,true);settle().then(sample)`);
      test(tag+' track change clears manual page',switched.active && !switched.free && switched.margin>=-2,switched);
      const end=id==='lyric_paper'?12:16;
      const paused=await run(`cue(${end-1},${2*end-.06},true);cue(${end},${2*end+.03},false);cue(${end},${2*end+.08},true);settle().then(sample)`);
      test(tag+' pause while crossing spread',paused.active && !paused.turning && paused.opacity===1 && paused.margin>=-2,paused);
    }
    test('browsing and return never overwrite preferences',await run('writes.length===0'));
    await run('start("lyric_book","vertical",15,false);settle()');
    const scaleChange=await run('checkPreload()');
    test('type scale invalidates pre-rendered spread',scaleChange.ok,scaleChange);
    for(const [w,h,z] of [[1230,930,1.5],[1640,1240,2]]) {
      win.setContentSize(w,h);
      wc.setZoomFactor(z);
      await run('settle()');
      const viewport=await run('[innerWidth,innerHeight]');
      test(z+'× logical viewport',viewport.every((n,i)=>Math.abs(n-[820,620][i])<=2),viewport);
      if(z===1.5) {
        const refreshed=await run('checkResize()');
        test('resize invalidates pre-rendered spread',refreshed.fresh && refreshed.reused && refreshed.fit,refreshed);
      }
      for(const [id,orientation,tag] of layouts) {
        await run(`start("${id}","${orientation}",0,true);settle()`);
        const results=await run('[0,3,4,7,8,11,12,15,16,67,71].map(i=>{cue(i,i*2+.03,true);return sample()})');
        const failed=results.filter(s=>!s.active || s.free || s.margin < -2 || s.opacity!==1);
        test(tag+' '+z+'× focused text and translations',!failed.length,failed.length ? failed : results);
        if(tag==='paper' && z===1.5)await snap('paper-zoom');
      }
    }
    fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(cases,null,2));
    console.log('Evidence',dir);
    wc.debugger.detach();
    win.destroy();
    app.exit(errors.length?1:0);
  }).catch(e=>{console.error(e);app.exit(1)});
}

function fixture(){
  const $=selector=>document.querySelector(selector);
  const stage=$('#performanceStage');
  let f,generation=0;
  const lines=Array.from({length:72},(_,i)=>({
    t:i*2,text:(i+1)+'  '+['远处的树林又亮起了一盏灯，沿着小径去看第一场春雨','小桥边刚睡醒的猫，蜷在微暖的屋檐下','露水落进了小院，轻轻敲开一扇木窗','雾气绕着山，清晨的列车向东'][i%4],
    trans:['One lamp glows among the trees. Follow the path to the first rain of spring.',
      'The cat at the bridge curls up under the eaves.','Dew falls into the yard and taps on the wooden window.',
      'Mist surrounds the mountain. The morning train heads east.'][i%4]
  }));
  const refresh=()=>BookStage.render(stage,f);
  window.writes=[];
  BookStage.mount($('.performance-footer'),{refresh,write(k,v){writes.push([f.style,k,v]);f[k==='paperFocus'?'focus':k]=v;refresh()}});
  window.settle=async()=>{await document.fonts.ready;for(let i=0;i<4;i++)await new Promise(requestAnimationFrame)};
  window.waitForPage=async()=>{
    for(let i=0;i<80&&!$('.book-prepared');i++){
      await new Promise(requestAnimationFrame);
      refresh();
    }
    return !!$('.book-prepared');
  };
  window.start=(style,orientation,index,quiet)=>{
    stage.dataset.studioStyle=style;
    f={style,orientation,index,time:index*2+1.94,lines,track:{id:'t'+(++generation),title:'寄给清晨的信',artist:'小城散记'},
      revision:1,seek:0,generation,offset:0,scale:1.4,translation:true,quiet,focus:true,spotlight:true,turn:true};
    refresh();
  };
  let previousPaper;
  window.checkPreload=async()=>{
    cue(15,31.95,false);
    await waitForPage();
    const first=$('.book-prepared');
    f.scale=1;
    refresh();
    await waitForPage();
    previousPaper=$('.book-prepared');
    const ok=!!first && !first.isConnected && previousPaper?.style.getPropertyValue('--book-scale')==='1';
    return {ok,original:first?.style.getPropertyValue('--book-scale'),updated:previousPaper?.style.getPropertyValue('--book-scale')};
  };
  window.checkResize=async()=>{
    // Allow the CSS paper inset transition to finish before checking the new fit.
    await Promise.allSettled($('.bound-book').getAnimations().map(a=>a.finished));
    await settle();
    const fresh=!!previousPaper && !previousPaper.isConnected;
    cue(15,31.98,false);
    await waitForPage();
    const planned=$('.book-prepared .book-right .book-text-row');
    cue(16,32.02,true);
    await settle();
    const after=sample();
    const reused=Boolean(planned?.isConnected && planned.matches('.book-current'));
    return {fresh,reused,fit:after.margin>=-2,after};
  };
  window.pageKey=key=>BookStage.handleKey(new KeyboardEvent('keydown',{key,cancelable:true}));
  window.cue=(index,time,quiet)=>{Object.assign(f,{index,time,quiet});refresh()};
  window.sample=()=>{
    const host=$('.book-camera>.bound-book:not(.book-prepared,.book-edition-outgoing)');
    const current=host.querySelector('.book-leaf:not(.book-underleaf) .book-current');
    const lens=new DOMMatrix(getComputedStyle($('.book-camera')).transform);
    const out={active:!!current,time:f.time,lens:[lens.e,lens.f,lens.a],free:!$('#paperResume').hidden,turning:BookStage.transitioning};
    if(!current)return out;
    const copy=current.closest('.book-copy'), clip=copy.getBoundingClientRect();
    const vertical=host.dataset.orientation==='vertical';
    const safe=$('#stageInkBounds').getBoundingClientRect();
    const bar=$('.performance-footer').getBoundingClientRect();
    const boxes=[...current.querySelector('.book-ink-body').children].map(el=>{
      const r=document.createRange();
      r.selectNodeContents(el);
      return r.getBoundingClientRect();
    });
    const margin=Math.min(...boxes.flatMap(b=>[b.left-Math.max(clip.left,safe.left),b.top-Math.max(clip.top,safe.top,bar.bottom),
      Math.min(clip.right,safe.right)-b.right,Math.min(clip.bottom,safe.bottom)-b.bottom]));
    return {...out,margin,scroll:vertical?copy.scrollLeft:copy.scrollTop,extent:vertical?copy.scrollWidth-copy.clientWidth:copy.scrollHeight-copy.clientHeight,
      x:Math.round(boxes[0].left+boxes[0].width*.5),y:Math.round(boxes[0].top+boxes[0].height*.5),
      opacity:Number(current.querySelector('.book-ink-finish').style.opacity)};
  };
}

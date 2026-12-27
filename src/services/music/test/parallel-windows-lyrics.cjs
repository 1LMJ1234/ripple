'use strict';
// Run with Node. Only the desktop lyric renderer and its real, sandboxed preload
// are loaded. The synthetic IPC driver never registers a system shortcut.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../..');
const work = path.join(root, 'work/parallel-windows-79/lyrics');

if (!process.versions.electron) {
  fs.mkdirSync(work, {recursive:true});
  const dir = fs.mkdtempSync(path.join(work,'timing-'));
  const profile = path.join(dir,'profile');
  fs.mkdirSync(profile);
  const env = {...process.env, TEMP:profile, TMP:profile, TMPDIR:profile, APPDATA:profile, LOCALAPPDATA:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  console.log(dir);
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+profile,'--mute-audio','--disable-background-networking',__filename],
    {cwd:root,env,windowsHide:true,stdio:'inherit',timeout:65000});
  if (child.error) throw child.error;
  process.exitCode=child.status ?? 1;
} else {
  const {app,BrowserWindow,ipcMain,session}=require('electron');
  const dir=path.dirname(process.env.TEMP);
  assert.equal(path.dirname(dir),work);
  app.setPath('userData',process.env.TEMP);
  app.setPath('sessionData',process.env.TEMP);
  app.disableHardwareAcceleration();
  app.whenReady().then(async()=>{
    const isolated=session.fromPartition('parallel-windows-lyrics');
    isolated.setPermissionCheckHandler(()=>false);
    isolated.setPermissionRequestHandler((_wc,_permission,done)=>done(false));
    isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_d,cb)=>cb({cancel:true}));
    const win=new BrowserWindow({width:980,height:178,frame:false,transparent:true,show:false,webPreferences:{
      session:isolated,offscreen:true,backgroundThrottling:false,contextIsolation:true,sandbox:true,nodeIntegration:false,
      preload:path.join(root,'src/desktop-lyrics-preload.js')
    }});
    const wc=win.webContents;
    const check=[],captures={},errors=[],actions=[];
    const verify=(name,ok)=>check.push({name,ok:!!ok});
    const run=script=>wc.executeJavaScript(script);
    const layout=()=>run('('+measure.toString()+')()');
    const tick=async()=>run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))');
    const capture=async(name)=>{
      await tick();
      // Flush any compositor frame queued during a window or zoom change.
      const paint=()=>new Promise(resolve=>{wc.once('paint',()=>resolve());wc.invalidate();});
      await paint();
      await paint();
      await new Promise(resolve=>setTimeout(resolve,110));
      const image=await wc.capturePage();
      assert(!image.isEmpty());
      fs.writeFileSync(path.join(dir,name+'.png'),image.toPNG());
      return captures[name]={...await layout(),hotspot};
    };
    let locked=true,hotspot;
    const standard={
      title:'小城夜航',artist:'期末试排 · 演示',lineKey:'demo-1',line:'过桥的风把晚霞吹进我们的窗',
      translation:'A breeze brings dusk through the window.',
      nextLine:'再往前走就是灯火通明的车站',nextTranslation:'The next stop is just ahead.',
      romanization:'Guò qiáo de fēng',lineStart:0,lineEnd:9,time:4,progress:42,playing:false,
      subtitleLayout:'pairs',lyricScale:1.4,reduced:true,surface:'panel',tools:true,
      resolvedTheme:'light',material:'liquid',design:'glass'
    };
    let payload=standard;
    const status=()=>({locked,tools:payload.tools,surface:payload.surface});
    const send=(data={})=>{payload={...payload,...data};wc.send('desktopLyrics:update',payload);};
    const lock=value=>{locked=value;wc.send('desktopLyrics:hotspotState',false);wc.send('desktopLyrics:lockState',value);};
    ipcMain.handle('desktopLyrics:status',status);
    ipcMain.handle('desktopLyrics:control',(_,action)=>{
      actions.push(action);
      if(action==='lock'||action==='unlock')lock(action==='lock');
      if(action==='surface')send({surface:payload.surface==='panel'?'clear':'panel'});
      return status();
    });
    ipcMain.on('desktopLyrics:hotspotBounds',(_,box)=>{hotspot=box;});
    wc.on('console-message',details=>{if(details.level==='error')errors.push(details.message);});
    wc.on('render-process-gone',(_,details)=>errors.push(details.reason));
    wc.setAudioMuted(true);
    await win.loadFile(path.join(root,'src/desktop-lyrics.html'));
    verify('renderer active',!await run('document.hidden'));
    const size=async(w,h,zoom=1)=>{win.setContentSize(w,h);wc.setZoomFactor(zoom);await tick();};
    const key=async keyCode=>{
      wc.sendInputEvent({type:'keyDown',keyCode});
      if(keyCode==='Enter')wc.sendInputEvent({type:'char',keyCode:'\r'});
      wc.sendInputEvent({type:'keyUp',keyCode});
      await tick();
    };
    const click=async selector=>{
      const pt=await run('(()=>{const b=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)};})()');
      wc.sendInputEvent({type:'mouseMove',...pt});
      for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...pt,button:'left',clickCount:1});
      await tick();
    };
    await run("window.testEvents=[];for(const event of ['keydown','keypress','keyup','click'])document.addEventListener(event,e=>testEvents.push([e.type,e.key,e.target.dataset.action,e.isTrusted,document.hasFocus()]))");
    send();
    const normal=await capture('light-tools');
    verify('four requested rows',normal.rows.length===4);
    verify('collapsed controls do not intercept adjacent clicks',normal.hotspot?.width<=normal.unlockWidth+10);
    wc.send('desktopLyrics:hotspotState',true);
    const expanded=await capture('light-hover');
    verify('expanded controls report full width',expanded.hotspot?.width>=normal.unlockWidth*4);
    wc.send('desktopLyrics:hotspotState',false);
    await tick();
    verify('hotspot shrinks when pointer leaves',hotspot.width===normal.hotspot.width);
    wc.send('desktopLyrics:hotspotState',true);
    await tick();
    await click('[data-action=unlock]');
    verify('pointer unlock via preload',actions.at(-1)==='unlock'&&!(await layout()).locked);
    lock(false);
    await run("document.querySelector('[data-action=surface]').focus()");
    await key('Enter');
    verify('keyboard switches plate',actions.at(-1)==='surface'&&(await layout()).surface==='clear');
    await run("document.querySelector('[data-action=lock]').focus()");
    await key('Enter');
    verify('keyboard lock',actions.at(-1)==='lock'&&(await layout()).locked);
    await key('Enter');
    verify('keyboard returns to unlock',actions.slice(-2).join()==='lock,unlock'&&!(await layout()).locked);
    lock(true);
    send({...standard,tools:false,resolvedTheme:'dark',material:'frosted',design:'album'});
    const free=await capture('dark-clear-lock');
    verify('fully transparent lock removes controls',!free.unlockWidth&&!free.toolbarWidth);
    send({tools:true});
    const relocked=await capture('dark-relock');
    verify('tool mode refits without changing lyric',relocked.safe&&free.mainSize>relocked.mainSize);
    send({tools:false});
    await tick();
    lock(false);
    const recovered=await capture('dark-recovered');
    verify('external unlock restores toolbar',!recovered.locked&&recovered.toolbarWidth>0&&recovered.safe);
    send({...standard,tools:true,material:'default',subtitleLayout:'current',line:'一路向前'});
    await tick();
    for(const form of ['stack','line','card','ribbon','cinema','stage']){
      await click('[data-action=form]');
      const view=await layout();
      verify(form+' selected and fitted',view.form===form&&view.rows.length===1&&view.safe);
    }
    lock(true);
    await size(520,118,2);
    send({...standard,line:'',title:'',nextLine:'',translation:'',nextTranslation:''});
    const empty=await capture('empty-200');
    verify('smallest empty hotspot accepted',empty.hotspot?.height>=30&&empty.hotspot?.width>=32&&empty.safe);
    lock(false);
    const compact=await capture('tiny-toolbar');
    verify('compact toolbar fits',compact.buttonFit&&compact.safe);
    lock(true);
    await size(720,150,1.5);
    const long='窗外是缓慢移向远处的楼影，桥下的灯光依旧摇曳，我们走到长街尽头的书店时，最后一班车已经出发。';
    send({...standard,line:long,subtitleLayout:'groups',desktopGroups:{count:2},lyricScale:1.8});
    const narrow=await capture('long-150');
    verify('narrow long line safe',narrow.safe&&narrow.rows[0]==='mainLine');
    await size(520,118,2);
    send({line:long.repeat(3),entrance:'words',reduced:false});
    const extreme=await capture('long-200');
    verify('extreme zoom safe',extreme.safe&&extreme.rows[0]==='mainLine');
    send({time:0});
    await tick();
    const head=await layout();
    send({time:8.95});
    await tick();
    const tail=await layout();
    verify('long line follows cue',head.scroll===0&&tail.scroll>extreme.scroll&&extreme.scroll>0);
    send({time:4,words:[{text:long,startTime:0,endTime:8},{text:long+long,startTime:8,endTime:9}]});
    await tick();
    const timed=await layout();
    verify('follow uneven word timing',timed.scroll<extreme.scroll&&timed.safe);
    await size(1240,250);
    send({...standard,words:undefined,subtitleLayout:'groups',desktopGroups:{count:2,large:'translation',small:'original'}});
    const groups=await capture('custom-groups');
    verify('custom group order',groups.mainText===standard.translation&&groups.rows.length===4&&groups.safe);
    for(const [subtitleLayout,order] of [
      ['auto','mainLine,transLine,nextLine'],['current','mainLine'],['current-translation','mainLine,transLine'],
      ['current-reading','mainLine,transLine'],['translation-current','transLine,mainLine'],
      ['current-next','mainLine,nextLine'],['triple','mainLine,transLine,nextLine'],
      ['pairs','mainLine,transLine,nextLine,nextTransLine'],['groups','mainLine,transLine']
    ]){
      send({...standard,subtitleLayout,desktopGroups:{count:1}});
      await tick();
      const trial=await layout();
      verify('content '+subtitleLayout,trial.rows.join()===order&&trial.safe&&
        (subtitleLayout!=='current-reading'||trial.second===standard.romanization));
    }
    send({...standard,subtitleLayout:'current',line:'',subtitlePreview:true,surface:'clear'});
    const preview=await capture('next-only');
    verify('empty row uses next',preview.rows.join()==='nextLine'&&preview.safe);
    send({...standard,entrance:'words',reduced:false,subtitleLayout:'current-translation',accent:'#c7dcff'});
    const words=await capture('light-words');
    const rgb=words.sweep.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/);
    verify('light sweep ink',rgb&&Math.max(...rgb.slice(1).map(Number))<.55&&words.rows.length===2&&words.safe);
    const background=await wc.insertCSS('html{background:#fff!important}');
    send({surface:'clear'});
    await new Promise(resolve=>setTimeout(resolve,280));
    const clear=await capture('clear-words');
    verify('clear sweep edge',clear.stroke>0&&clear.plate==='none');
    await wc.removeInsertedCSS(background);
    // One row at 200% zoom. Place a real word boundary at a measured wrap
    // and leave a long vocal pause before it, so the exact row is known.
    await size(520,118,2);
    const cue='清晨我们沿着石阶走到旧码头看潮水漫过岸边的石头抬头看见一盏路灯还亮着远处有一艘白色的小船慢慢驶向薄雾深处';
    send({...standard,subtitlePreview:false,line:cue,lineIndex:0,lineKey:'timing',subtitleLayout:'current',
      entrance:'words',reduced:false,lineStart:0,lineEnd:9,time:0,clockRunning:false});
    await tick();
    const split=await run("(()=>{const spans=[...document.querySelectorAll('#mainLine>span')];return spans.findIndex(s=>s.offsetTop>spans[0].offsetTop+7);})()");
    assert(split>0);
    const splitWords=[{text:cue.slice(0,split),startTime:0,endTime:1},
      {text:cue.slice(split,split*2),startTime:3,endTime:6},{text:cue.slice(split*2),startTime:6,endTime:9}];
    send({time:2.85,playing:true,clockRunning:false,rate:2,words:splitWords});
    const held=await capture('timing-paused');
    verify('buffering holds prior page',held.scroll===0);
    send({clockRunning:true});
    await new Promise(resolve=>setTimeout(resolve,200));
    const live=await capture('timing-live');
    verify('ink crosses measured boundary',await run("parseFloat(document.querySelectorAll('#mainLine>span')["+split+"].style.getPropertyValue('--sung'))>0"));
    verify('page follows ink between IPC samples',live.scroll>0&&live.safe);
    send({time:2.85,clockRunning:false,playing:false,seekRevision:1});
    const rewind=await capture('timing-rewind');
    verify('seek back into vocal pause',rewind.scroll===0);
    send({time:3});
    await tick();
    verify('boundary exactness',(await layout()).scroll>0);
    send({time:2.81,clockRunning:true,playing:true,rate:1});
    send({time:2.84,clockRunning:false});
    await new Promise(resolve=>setTimeout(resolve,240));
    verify('buffering cancels imminent page turn',(await layout()).scroll===0);
    send({time:2.81,clockRunning:true,playing:true});
    send({time:0,clockRunning:false,playing:false,line:'新段落',lineKey:'new-track',selectionGeneration:2,words:undefined});
    await new Promise(resolve=>setTimeout(resolve,240));
    const changed=await layout();
    verify('track change cancels pending page',changed.scroll===0&&changed.mainText==='新段落'&&changed.safe);
    send({line:cue,lineKey:'timing',selectionGeneration:3});
    const uneven=[{text:cue.slice(0,5),startTime:0,endTime:3.5},{text:cue.slice(5),startTime:3.5,endTime:9}];
    for(const entrance of ['veil','step','ripple','phrase','words']){
      send({time:3.25,entrance,reduced:entrance==='words',words:uneven});
      await tick();
      const firstPage=await layout();
      verify('uneven '+entrance+' follows first syllables',firstPage.scroll===0&&firstPage.safe);
    }
    // Exercise bridge payloads with and without an authored word clock.
    // The main renderer currently omits words for these three entrances.
    for(const entrance of ['fade','rise','mist']){
      send({time:3.25,entrance,reduced:false,words:uneven});
      const slow=await capture('slow-'+entrance);
      verify('timed '+entrance+' holds first row',slow.scroll===0&&slow.safe);
      send({time:8.91});
      await tick();
      verify('timed '+entrance+' reaches end',(await layout()).scroll>slow.scroll);
      send({time:3.25,words:undefined});
      await tick();
      verify('untimed '+entrance+' keeps duration fallback',(await layout()).scroll>0);
      send({words:uneven});
      await tick();
      verify('late '+entrance+' timing refits',(await layout()).scroll===0);
    }
    send({time:8.91,entrance:'words',reduced:false,words:splitWords});
    await tick();
    const endPage=await layout();
    verify('last word shown',endPage.scroll>live.scroll);
    send({time:9,lineStart:9,lineEnd:14,words:undefined,line:'天亮了',lineKey:'after',lineIndex:1,clockRunning:true,rate:.1});
    await tick();
    const ghost=await run("(()=>{const n=document.getElementById('outgoingLine');return {hidden:n.hidden,scroll:n.scrollTop}})()");
    verify('handoff retains last page',!ghost.hidden&&Math.abs(ghost.scroll-endPage.scroll)<2);
    send({line:'',lineKey:'empty',title:'',nextLine:'',subtitlePreview:false,clockRunning:false,playing:false});
    await tick();
    const cleared=await layout();
    verify('empty resets prior scroll and word state',cleared.scroll===0&&cleared.mainText==='让声音开始呼吸'&&cleared.safe);
    send({line:'',lineStart:0,lineEnd:12,time:11,title:'序曲',nextLine:cue,subtitlePreview:true});
    await tick();
    verify('unsung preview starts at first row',await run("document.getElementById('nextLine').scrollTop===0"));
    send({subtitleLayout:'groups',desktopGroups:{count:1},translation:'',romanization:''});
    await tick();
    const waiting=await layout();
    verify('group preview shows first row',waiting.mainText===cue&&waiting.scroll===0&&waiting.safe);
    lock(false);
    send({tools:false,subtitlePreview:false,nextLine:'',line:'晨雾散开'});
    await tick();
    await run("document.querySelector('[data-action=lock]').focus()");
    await key('Enter');
    verify('full lock hides keyboard controls',(await layout()).locked&&!(await layout()).unlockWidth);
    lock(false);
    await tick();
    verify('external unlock restores keyboard origin',await run("document.activeElement.dataset.action==='lock'"));
    await key('Tab');
    verify('compact keyboard focus continues in order',await run("document.activeElement.dataset.action==='close'"));
    const events=await run('testEvents');
    verify('trusted keys and pointer',events.some(e=>e[0]==='keydown'&&e[3])&&events.some(e=>e[0]==='click'&&e[3]));
    const {clampOverlayBounds}=require('../../../desktop-window-state');
    const a={x:0,y:0,width:1280,height:720},b={...a,x:-1280};
    const saved={x:-850,y:506,width:980,height:178};
    const restored=clampOverlayBounds(saved,[a,b],a);
    verify('recover on greatest overlap',restored.x===-980&&restored.x===clampOverlayBounds(saved,[b,a],a).x);
    verify('removed display',clampOverlayBounds(saved,[a],a).x===0);
    verify('tie keeps primary',clampOverlayBounds({...saved,x:-490},[b,a],a).x===0);
    verify('small work area recovery',clampOverlayBounds(null,[{...a,width:320}],{...a,width:320}).width===320);
    verify('no renderer errors',errors.length===0);
    fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify({check,captures,errors,actions,events,restored,split,ghost},null,2));
    console.log({checks:check.length,errors,actions,failed:check.filter(item=>!item.ok)});
    win.destroy();
    app.exit(check.every(item=>item.ok)?0:1);
  }).catch(error=>{console.error(error);app.exit(1);});
}

function measure(){
  const by=id=>document.getElementById(id);
  const surface=document.querySelector('.drag-surface');
  const box=surface.getBoundingClientRect(),style=getComputedStyle(surface);
  const lyric=document.querySelector('.lyrics').getBoundingClientRect();
  const rows=['mainLine','transLine','nextLine','nextTransLine'].filter(id=>by(id).offsetWidth);
  rows.sort((a,b)=>by(a).offsetTop-by(b).offsetTop);
  const toolbar=document.querySelector('.toolbar');
  const buttons=Array.from(toolbar.querySelectorAll('button'),b=>b.getBoundingClientRect());
  const top=box.top+1+parseFloat(style.paddingTop),bottom=box.bottom-1-parseFloat(style.paddingBottom);
  return {
    form:document.documentElement.dataset.form,surface:document.body.dataset.surface,
    locked:by('lyricShell').classList.contains('locked'),width:innerWidth,height:innerHeight,
    scroll:by('mainLine').scrollTop,mainSize:parseFloat(getComputedStyle(by('mainLine')).fontSize),mainText:by('mainLine').textContent,
    buttonFit:buttons.every((b,i)=>b.width>0&&b.left>=0&&b.right<=innerWidth&&(!i||b.left>=buttons[i-1].right-1)),
    second:by('transLine').textContent,plate:style.backgroundImage,
    stroke:parseFloat(getComputedStyle(by('mainLine').querySelector('span')||by('mainLine')).webkitTextStrokeWidth),
    sweep:by('mainLine').querySelector('span')?getComputedStyle(by('mainLine').querySelector('span')).backgroundImage:'',
    toolbarWidth:document.querySelector('.toolbar').offsetWidth,unlockWidth:document.querySelector('[data-action=unlock]').offsetWidth,
    rows,top,bottom,lyricTop:lyric.top,lyricBottom:lyric.bottom,
    safe:lyric.top>=top-1&&lyric.bottom<=bottom+1&&rows.every(id=>by(id).scrollWidth<=by(id).clientWidth+1)
  };
}

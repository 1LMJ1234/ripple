'use strict';
// Run with node. The real mini HTML, preload and frame controller are connected
// to an isolated Electron window. Only synthetic snapshots reach this session.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const frame = require('../../../mini-player-frame');
const src = path.resolve(__dirname,'../../..');
const root = path.dirname(src);
if (!process.versions.electron) {
  const parent = path.join(root,'work','parallel-windows-79','mini');
  fs.mkdirSync(parent,{recursive:true});
  const out = fs.mkdtempSync(path.join(parent,'render-'));
  const profile = path.join(out,'profile');
  fs.mkdirSync(profile);
  console.log(out);
  const env = {...process.env, TEMP:profile,TMP:profile,TMPDIR:profile,APPDATA:profile,LOCALAPPDATA:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+profile,'--mute-audio','--disable-background-networking','--force-device-scale-factor=1',__filename],
    {env,cwd:root,stdio:'inherit',windowsHide:true,timeout:90000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app} = require('electron');
  app.on('window-all-closed',()=>{});
  app.disableHardwareAcceleration();
  app.setPath('userData',process.env.TEMP);
  app.setPath('sessionData',process.env.TEMP);
  app.whenReady().then(run).then(()=>app.exit(0)).catch(err=>{console.error(err);app.exit(1);});
}

async function run() {
  const {BrowserWindow,session,ipcMain,screen} = require('electron');
  const out = path.dirname(process.env.TEMP);
  const isolated=session.fromPartition('parallel-windows-mini');
  isolated.setPermissionCheckHandler(()=>false);
  isolated.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
  // Real image requests, confined to an isolated local fixture. Hold one
  // response until the test releases it, and simulate a repaired cache file.
  const imageFile=path.join(out,'during-repair.svg');
  const {pathToFileURL}=require('node:url');
  const repaired=pathToFileURL(imageFile).href;
  const slow=pathToFileURL(path.join(out,'slow.svg')).href;
  let releaseImage,releaseStale,requests=0;
  isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*','file:///*']},({url},cb)=>{
    if(url===repaired)requests++;
    if(url===slow&&!releaseImage){releaseImage=()=>cb({});return;}
    if(url===slow+'?late'&&!releaseStale){releaseStale=()=>cb({});return;}
    cb({cancel:/^https?:/i.test(url)});
  });
  const report={views:[],checks:[],commands:[],errors:[]};
  const check = (name,ok,detail) => report.checks.push({name,ok,detail});
  const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms));
  let win, wc, adjust, saved={x:64,y:72,width:398,height:184};
  ipcMain.on('miniPlayer:frame',(e,data)=>{if(e.sender===wc)adjust(data);});
  ipcMain.on('playback:command',(e,data)=>{if(e.sender===wc)report.commands.push(data);});
  ipcMain.on('miniPlayer:close',e=>{if(e.sender===wc)win.destroy();});
  async function open(offscreen=false){
    win = new BrowserWindow({
      ...frame.place(frame.initialForm(saved),saved,screen),
      frame:false,transparent:true,backgroundColor:'#00000000',show:false,hasShadow:false,
      resizable:false,skipTaskbar:true,
      webPreferences:{session:isolated,offscreen,backgroundThrottling:false,preload:path.join(src,'mini-player-preload.js'),
        contextIsolation:true,nodeIntegration:false,sandbox:true}
    });
    wc=win.webContents;
    wc.setAudioMuted(true);
    wc.on('console-message',e=>{if(e.level==='error')report.errors.push(e.message);});
    adjust=frame.attach(win,screen,saved,data=>{saved=structuredClone(data);});
    await win.loadFile(path.join(src,'mini-player.html'));
    wc.debugger.attach('1.3');
    await wait(120);
  }
  const js=code=>wc.executeJavaScript(code);
  const key=async (id,key,code)=>{
    await js('document.getElementById('+JSON.stringify(id)+').focus()');
    for(const type of ['keyDown','keyUp'])await wc.debugger.sendCommand('Input.dispatchKeyEvent',{
      type,key,code:key,text:key==='Enter'&&type==='keyDown'?'\r':'',windowsVirtualKeyCode:code,nativeVirtualKeyCode:code
    });
    await wait(55);
  };
  const center=id=>js('(()=>{const b=document.getElementById('+JSON.stringify(id)+').getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2}})()');
  async function zoomTo(zoom){
    wc.setZoomFactor(zoom);
    for(let retry=0;retry<15;retry++){
      // Hidden windows can defer compositor work until an explicit capture.
      await wc.capturePage();
      await wait(60);
      if(await js('Math.abs(devicePixelRatio-'+zoom+')<0.01'))return;
    }
    throw Error('zoom did not settle: '+zoom);
  }
  const click=async id=>{
    const {x,y}=await center(id);
    for(const type of ['mousePressed','mouseReleased'])await wc.debugger.sendCommand('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
    await wait(170);
  };
  async function dragGrip(dx,dy,onPress){
    const {x,y}=await center('miniGrip');
    const input=(type,dx,dy,buttons)=>wc.debugger.sendCommand('Input.dispatchMouseEvent',{
      type,x:x+dx,y:y+dy,button:'left',clickCount:1,buttons
    });
    await input('mousePressed',0,0,1);
    if(onPress)await onPress();
    await input('mouseMoved',dx,dy,1);
    await input('mouseReleased',dx,dy,0);
  }
  const art=(color,bg)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="'+bg+'"/><circle cx="50" cy="40" r="26" fill="'+color+'"/><path fill="#163750" d="M0 75L56 48L100 80V100H0Z"/></svg>');
  const first=art('#ffcb60','#bd5749'),second=art('#8bf4e6','#4585ab');
  const song={title:'天光越过海岬，慢慢照亮沿岸的每一扇窗',artist:'蓝色天文台与海边的合奏团',album:'夏日清晨特别版',selection:'one',
    duration:253,position:55,clockRunning:false,playing:false,reducedMotion:true,art:first,artFallback:first,material:'liquid',resolvedTheme:'light'};
  const show=async patch=>{wc.send('miniPlayer:state',{...song,...patch});await wait(100);};
  const snap=async name=>{
    await wc.capturePage();
    await wait(85);
    const shot=await wc.capturePage();
    assert(!shot.isEmpty());
    fs.writeFileSync(path.join(out,name+'.png'),shot.toPNG());
  };
  async function inspect(name){
    const details=await js('('+inspectPage.toString()+')()');
    const bounds=win.getBounds();
    report.views.push({name,bounds,...details});
    check(name,details.issues.length===0,details.issues);
    await snap(name);
    return bounds;
  }
  await open();
  const original=win.getBounds();
  check('legacy bar size',original.width===398&&original.height===184,original);
  await show({art:'data:image/png,unreadable',selection:'red',title:'铜色海岸'});
  await snap('cover-red');
  await show({art:'data:image/png,unreadable',selection:'blue',title:'远处的蓝',artFallback:second});
  await snap('cover-blue');
  check('invalid primary, new fallback',await js('document.getElementById("artImage").src')===second);
  await show({});
  await click('toggle');
  await key('next','Enter',13);
  await key('prev','Enter',13);
  await key('seek','ArrowRight',39);
  await snap('seek-focus');
  check('inset focus',await js('parseFloat(getComputedStyle(document.getElementById("seek")).outlineOffset)<0'));
  check('click and keys',report.commands.slice(0,3).join(',')==='toggle,next,prev');
  check('seek selection',report.commands.some(x=>x.action==='seek'&&x.selection==='one'&&x.value>55));
  await js('document.activeElement.blur()');
  const stored={};
  for(const [i,layout] of ['bar','pill','cover','record','focus'].entries()){
    if(i)await click('form');
    check('form '+layout,await js('document.documentElement.dataset.form')===layout);
    win.setPosition(55+i*9,64+i*7);
    adjust({layout,width:1,height:1});
    await wait(135);
    for(const zoom of [1,1.5,2]){
      await zoomTo(zoom);
      await show({resolvedTheme:zoom===1?'light':'dark',art:second,playing:true});
      await inspect(layout+'-'+zoom*100);
    }
    adjust({layout,width:368+i*8,height:190+i*8});
    await wait(170);
    if(layout==='bar'){
      const start=win.getBounds();
      await dragGrip(-8,-5);
      await wait(180);
      const end=win.getBounds();
      check('drag at 200%',end.width===start.width-16&&end.height===start.height-10,{start,end});
    }
    const start=win.getBounds();
    await key('miniGrip','ArrowRight',39);
    await key('miniGrip','ArrowDown',40);
    const end=win.getBounds();
    check(layout+' zoomed resize',end.width===start.width+8&&end.height===start.height+8,{start,end});
    await zoomTo(1);
    await show({title:'',artist:'',album:'',selection:'',duration:0,position:0,art:'',artFallback:'',resolvedTheme:'dark'});
    check('empty '+layout,await js('document.querySelectorAll("button:disabled").length===3&&document.getElementById("seek").disabled&&document.getElementById("artImage").hidden'));
    stored[layout]=await inspect(layout+'-empty');
  }
  await click('close');
  check('closed',win.isDestroyed());
  await open();
  await show({});
  for(const layout of ['focus','bar','pill','cover','record']){
    if(layout!=='focus')await click('form');
    const current=win.getBounds();
    check('restore '+layout,await js('document.documentElement.dataset.form')===layout&&Object.keys(current).every(k=>current[k]===stored[layout][k]),{expected:stored[layout],current});
  }
  await js('localStorage.removeItem("ripple-mini-form")');
  win.destroy();
  await open();
  const restored=win.getBounds();
  check('reopen without localStorage',await js('document.documentElement.dataset.form')==='record'&&Object.keys(restored).every(k=>restored[k]===stored.record[k]),restored);
  const artSource=()=>js('(()=>{const img=document.getElementById("artImage");return !img.hidden&&img.naturalWidth>0?img.src:""})()');
  const svg=decodeURIComponent(second.split(',')[1]);
  fs.writeFileSync(path.join(out,'slow.svg'),svg);
  await show({title:'潮水渐近',art:slow});
  await wait(550);
  await snap('pending');
  check('pending cover shows selected fallback',await artSource()===first);
  assert(releaseImage,'slow image request');
  releaseImage();
  await wait(240);
  check('slow primary replaces fallback',await artSource()===slow);
  await snap('arrived');
  fs.writeFileSync(imageFile,'incomplete');
  const retryState={title:'修复后的海岸',selection:'repair',art:repaired};
  await show(retryState);
  await snap('failed-once');
  check('decode error shows fallback',await artSource()===first);
  fs.writeFileSync(imageFile,svg);
  await wait(1700);
  await show(retryState);
  await snap('recovered');
  check('repaired primary recovers at same URL',await artSource()===repaired&&requests===2,{requests});
  await show({selection:'stale',art:slow+'?late'});
  assert(releaseStale,'late image held');
  await show({selection:'replacement',art:first});
  releaseStale();
  await wait(450);
  check('late cover ignored after track change',await artSource()===first);
  await zoomTo(2);
  const begin=win.getBounds();
  await js('document.getElementById("miniGrip").focus()');
  const events=[];
  for(let i=0;i<14;i++){
    const key=i%2?'ArrowRight':'ArrowDown',code=i%2?39:40;
    for(const type of ['keyDown','keyUp'])events.push(wc.debugger.sendCommand('Input.dispatchKeyEvent',{
      type,key,code:key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code
    }));
  }
  await Promise.all(events);
  await wait(260);
  const end=win.getBounds();
  check('14 fast resize keys at 200%',end.width===begin.width+56&&end.height===begin.height+56,{begin,end});
  await js('document.getElementById("form").focus()');
  for(let i=0;i<10;i++)await key('form','Enter',13);
  await wait(350);
  const settled=win.getBounds();
  check('two fast layout cycles',await js('document.documentElement.dataset.form')==='record'&&
    Object.keys(end).every(k=>end[k]===settled[k]),{end,settled});
  await dragGrip(-12,-12,()=>key('form','Enter',13));
  await wait(260);
  const focus=win.getBounds();
  check('interrupted drag does not resize another layout',await js('document.documentElement.dataset.form')==='focus'&&
    Object.keys(focus).every(k=>focus[k]===stored.focus[k]),{expected:stored.focus,focus});
  await dragGrip(-12,-12);
  await js('window.mini.close()');
  await wait(120);
  assert(win.isDestroyed());
  await open();
  const reopened=win.getBounds();
  check('drag immediately followed by close and reopen',reopened.width===focus.width-24&&reopened.height===focus.height-24,{focus,reopened});
  win.destroy();
  check('virtual display recovery',displayRecovery());

  // Offscreen painting keeps the hidden test window eligible for motion.
  const same={x:80,y:90,width:390,height:190};
  saved={form:'bar',forms:{bar:same,pill:same,cover:{...same,width:502,height:246}}};
  await open(true);
  await wc.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await zoomTo(2);
  await show({reducedMotion:false});
  await js('CompanionMotion.clear()');
  const trace=()=>js('('+firstPaint.toString()+')()');
  const equal=await trace();
  check('equal-size first paint',equal.distance<1.5&&equal.first.moving,equal);
  const resize=adjust;
  let releaseResize;
  adjust=data=>{releaseResize=()=>resize(data);};
  const delayed=await trace();
  check('late resize first paint',delayed.distance<1.5&&delayed.first.moving,delayed);
  assert(releaseResize);
  releaseResize();
  await wait(460);
  await inspect('late-resize');
  check('native resize settles',win.getBounds().width===502&&await js('document.documentElement.dataset.form==="cover"'));
  win.destroy();
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(report,null,2));
  const failed=report.checks.filter(c=>!c.ok);
  console.log({views:report.views.length,checks:report.checks.length,failed,commands:report.commands,errors:report.errors});
  assert.equal(failed.length+report.errors.length,0);
}

async function firstPaint(){
  const button=document.getElementById('toggle');
  const sample=()=>{
    const r=button.getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2,moving:button.getAnimations().some(a=>a.constructor.name==='Animation')};
  };
  const start=sample();
  document.getElementById('form').click();
  await new Promise(requestAnimationFrame);
  const first=sample();
  await new Promise(requestAnimationFrame);
  const second=sample();
  const distance=Math.hypot(start.x-first.x,start.y-first.y)*devicePixelRatio;
  return {start,first,second,distance};
}

function displayRecovery(){
  const {EventEmitter}=require('node:events');
  let bounds={x:-540,y:480,width:512,height:185};
  const win=new EventEmitter(),screen=new EventEmitter();
  win.isDestroyed=()=>false;
  win.getBounds=()=>({...bounds});
  win.setBounds=next=>{bounds=next;win.emit('move');};
  screen.getDisplayMatching=({width,height})=>{
    assert.equal(width,bounds.width);
    assert.equal(height,bounds.height);
    return {workArea:{x:20,y:10,width:960,height:620}};
  };
  frame.attach(win,screen,{},()=>{});
  screen.emit('display-removed');
  assert.deepEqual(bounds,{x:20,y:445,width:512,height:185});
  screen.getDisplayMatching=()=>({workArea:{x:-768,y:0,width:768,height:510}});
  screen.emit('display-metrics-changed');
  assert.deepEqual(bounds,{x:-512,y:325,width:512,height:185});
  win.emit('closed');
  return !screen.listenerCount('display-removed')&&!screen.listenerCount('display-metrics-changed');
}

function inspectPage(){
  const issues=[];
  const rect=s=>document.querySelector(s).getBoundingClientRect();
  const items=['#form','#close','.art','#title','#artist','#toggle','#prev','#next','#seek','#miniGrip'];
  for(const [i,s] of items.entries()){
    const a=rect(s);
    if(!a.width||!a.height)continue;
    if(a.x<-.5||a.y<-.5||a.right>innerWidth+.5||a.bottom>innerHeight+.5)issues.push(s+' clipped');
    for(const other of items.slice(0,i)){
      const b=rect(other);
      if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>.75&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.75)issues.push(other+' / '+s);
    }
  }
  if(rect('#seek').width<44)issues.push('short slider');
  if(rect('#title').width<40)issues.push('short title');
  return {issues,innerWidth,innerHeight,outerWidth,outerHeight,devicePixelRatio,form:document.documentElement.dataset.form};
}

'use strict';
// Real Chromium range controls, isolated from the app, user profiles and network.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../../../..');
if(!process.versions.electron){
  const base=path.join(root,'work','parallel-timeline-79','seek');
  fs.mkdirSync(base,{recursive:true});
  const profile=fs.mkdtempSync(path.join(base,'profile-'));
  const env={...process.env,APPDATA:profile,LOCALAPPDATA:profile,TEMP:profile,TMP:profile,TMPDIR:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const child=require('node:child_process').spawnSync(require('electron'),[
    '--user-data-dir='+profile,'--disable-background-networking','--disable-component-update','--mute-audio',
    '--force-device-scale-factor=1',__filename
  ],{cwd:root,env,stdio:'inherit',windowsHide:true,timeout:120000});
  if(child.error)throw child.error;
  process.exitCode=child.status??1;
}else{
  const {app}=require('electron');
  app.disableHardwareAcceleration();
  app.setPath('userData',process.env.TEMP);
  app.setPath('sessionData',process.env.TEMP);
  app.whenReady().then(run).then(()=>app.exit(0),e=>{console.error(e);app.exit(1)});
}
async function run(){
  const {BrowserWindow,session}=require('electron');
  const isolated=session.fromPartition('seek-offline');
  isolated.setPermissionCheckHandler(()=>false);
  isolated.setPermissionRequestHandler((_wc,_p,cb)=>cb(false));
  isolated.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>cb({cancel:true}));
  const win=new BrowserWindow({show:false,width:600,height:300,frame:false,webPreferences:{
    sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false,session:isolated
  }});
  const wc=win.webContents;
  await wc.loadURL('about:blank');
  wc.debugger.attach('1.3');
  const send=(method,params)=>wc.debugger.sendCommand(method,params);
  const js=code=>wc.executeJavaScript(code);
  const key=async(key,windowsVirtualKeyCode)=>{
    for(const type of ['rawKeyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode});
  };
  const mouse=(type,x)=>send('Input.dispatchMouseEvent',{type,x,y:40,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  const touch=(type,x)=>send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:40}]:[]});
  await js(fs.readFileSync(path.join(root,'src/seek-control.js'),'utf8'));
  await js('('+fixture.toString()+')()');

  const failures=[];
  let passed=0;
  const check=async(name,valid)=>{
    const state=await js('({commits,dragging:control.dragging,value:Number(slider.value),preview})');
    if(!state.dragging&&valid(state))passed++;
    else failures.push({name,...state});
  };
  const canceled=({commits,value})=>!commits.length&&value===100;
  const switched=({commits,value})=>!commits.length&&value===90;
  const released=({commits,value})=>commits.length===1&&commits[0][1]==='A'&&value>650&&Math.abs(commits[0][0]-value/10)<.001;
  for(const [name,interrupt,valid] of [
    ['ordinary mouse release',null,released],
    ['focus moves on pointerup in the lyrics editor',()=>js("slider.addEventListener('pointerup',()=>next.focus(),{once:true})"),released],
    ['focus moves before release',()=>js('next.focus()'),canceled],
    ['Tab during drag',()=>key('Tab',9),canceled],
    ['arrow then switch',async()=>{await key('ArrowRight',39);await js('swap()')},switched],
    ['switch then arrow',async()=>{await js('swap()');await key('ArrowRight',39)},switched],
    ['Esc then arrow while still held',async()=>{await key('Escape',27);await key('ArrowRight',39)},canceled],
    ['switch on pointerup before change',()=>js("slider.addEventListener('pointerup',swap,{once:true})"),switched],
    ['window blur',()=>js("window.dispatchEvent(new Event('blur'))"),canceled],
    ['early capture loss',()=>js("eventAt('lostpointercapture')"),canceled],
    ['cancel',()=>js("eventAt('pointercancel')"),canceled],
    ['disabled',()=>js('slider.disabled=true;control.reconcile();slider.disabled=false'),canceled],
    ['unbounded duration',()=>js('d.duration=Infinity;control.reconcile();d.duration=100'),canceled]
  ]){
    await js('reset()');
    await mouse('mousePressed',110);
    await mouse('mouseMoved',280);
    if(interrupt)await interrupt();
    await mouse('mouseMoved',340);
    await mouse('mouseReleased',340);
    await check(name,valid);
  }
  for(const name of ['touch release','touch cancel','touch switch']){
    await js('reset()');
    await touch('touchStart',110);
    await touch('touchMove',340);
    if(name==='touch switch')await js('swap()');
    await touch(name==='touch cancel'?'touchCancel':'touchEnd');
    await js("slider.dispatchEvent(new Event('change'))");
    await check(name,name==='touch release'?released:name==='touch cancel'?canceled:switched);
  }

  await js('reset();slider.focus()');
  await key('ArrowRight',39);
  await key('End',35);
  await key('Home',36);
  await check('keyboard recovers after cancel',({commits,value})=>value===0&&commits.length===3&&commits[1][0]===100&&commits[2][0]===0);

  // Reuse a mouse ID synchronously, including a release without any change.
  await js('reset();eventAt("pointerdown");eventAt("pointerup");eventAt("pointerdown");edit(730)');
  await js('new Promise(resolve=>setTimeout(resolve,20))');
  assert.equal(await js('control.dragging && preview'),73);
  await js('eventAt("pointerup");change();change()');
  await check('rapid retry, no duplicate commit',released);

  await js('reset();eventAt("pointerdown");edit(700);eventAt("pointerup");d.selection="B";change()');
  await check('recheck selection even without an explicit reconcile',canceled);
  await js('reset();eventAt("pointerdown");eventAt("pointerup")');
  await js('new Promise(resolve=>setTimeout(resolve,20))');
  await check('unchanged release ends preview',canceled);
  await js('reset();eventAt("pointerdown");edit(800);d.duration=40;control.reconcile();eventAt("pointerup");change()');
  await check('duration corrected during drag',({commits,preview,value})=>commits.length===1&&commits[0][0]===32&&preview===32&&value===800);
  await js('reset();eventAt("pointerdown");edit(750);eventAt("pointerup");d.duration=.5;change()');
  await check('duration corrected after release',({commits,preview})=>commits.length===1&&commits[0][0]===.375&&preview===.375);
  await js('reset();for(let i=1;i<=24;i++){eventAt("pointerdown");edit(i*35);eventAt("pointerup");change()}');
  await check('consecutive seeks stay in order',({commits})=>commits.length===24&&commits.every(([s,k],i)=>k==='A'&&Math.abs(s-(i+1)*3.5)<.001));
  await js('reset();d.selection="volume";slider.max=100;eventAt("pointerdown");edit(67);control.reconcile();eventAt("pointerup");change()');
  await check('fixed remote volume range',({commits,value,preview})=>commits.length===1&&commits[0][0]===67&&commits[0][1]==='volume'&&value===67&&preview===67);
  console.log(JSON.stringify({passed,failures},null,2));
  assert.equal(failures.length,0);
}
function fixture(){
  document.body.innerHTML='<input type="range" style="position:absolute;left:0;top:10px;margin:0;width:480px;height:60px;touch-action:none" min="0" max="1000" value="100"><button style="margin-top:100px">Next</button>';
  const slider=window.slider=document.querySelector('input');
  window.next=document.querySelector('button');
  const control=window.control=SeekControl.attach(slider,{
    read:()=>d,
    refresh(){if(!control.dragging)slider.value=Number.isFinite(d.duration)?Math.round(d.position/d.duration*Number(slider.max)):100},
    preview(s){window.preview=s},
    commit(pos,selection){commits.push([pos,selection]);d.position=pos}
  });
  window.swap=()=>{
    window.d={selection:'B',duration:200,position:18};
    control.reconcile();
    if(!control.dragging)slider.value=90;
  };
  window.reset=()=>{
    control.cancel();
    window.d={selection:'A',duration:100,position:10};
    slider.max=1000;
    slider.value=100;
    window.commits=[];
    window.preview=null;
  };
  window.eventAt=type=>slider.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:1,isPrimary:true}));
  window.edit=value=>{slider.value=value;slider.dispatchEvent(new Event('input'))};
  window.change=()=>slider.dispatchEvent(new Event('change'));
}

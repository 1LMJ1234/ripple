'use strict';
// Isolate CSS fitting from native resizing by holding the same window size for
// all five layouts. Sample actual Chromium animations at deterministic times.
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'../../../..');
const base = path.join(root,'work/parallel-windows-79/motion');
if (!process.versions.electron) {
  fs.mkdirSync(base,{recursive:true});
  const dir = fs.mkdtempSync(path.join(base,'run-'));
  const profile = path.join(dir,'profile');
  fs.mkdirSync(profile);
  const env={...process.env,APPDATA:profile,LOCALAPPDATA:profile,TEMP:dir,TMP:dir,TMPDIR:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  console.log('Results:',dir);
  const child=spawnSync(require('electron'),[__filename,'--user-data-dir='+profile,
    '--force-device-scale-factor=1','--mute-audio','--disable-background-networking'],
    {cwd:root,windowsHide:true,env,stdio:'inherit',timeout:60000});
  if (child.error) throw child.error;
  process.exit(child.status ?? 1);
}
const {app,BrowserWindow,ipcMain,session} = require('electron');
const profile=app.commandLine.getSwitchValue('user-data-dir');
const dir=path.dirname(profile);
assert.equal(path.dirname(dir),base);
app.setPath('userData',profile);
app.setPath('sessionData',profile);
app.disableHardwareAcceleration();

async function measure(interrupt,quiet) {
  const button=document.getElementById('toggle');
  const center=()=>{
    const r=button.getBoundingClientRect();
    return [r.x+r.width/2,r.y+r.height/2];
  };
  const opacity=()=>Number(getComputedStyle(button).opacity);
  const before=center();
  const source=document.documentElement.dataset.form;
  document.getElementById('form').click();
  await new Promise(resolve=>requestAnimationFrame(resolve));
  const firstFrame=center();
  await new Promise(resolve=>requestAnimationFrame(resolve));
  const animations=document.getAnimations().filter(a=>a.constructor.name==='Animation');
  const seek=fraction=>{
    for (const a of animations) {
      a.pause();
      a.currentTime=fraction*a.effect.getTiming().duration;
    }
  };
  seek(0);
  const start=center(), alpha=[opacity()];
  seek(.5);
  alpha.push(opacity());
  seek(.98);
  alpha.push(opacity());
  seek(1);
  const end=center(),rest=opacity();
  // Large movements are intentionally bounded in companion-motion.js.
  const expected=end.map((v,i)=>v+Math.min([120,75][i],Math.max(-[120,75][i],before[i]-v)));
  const deviation=([x,y])=>Math.hypot(x-expected[0],y-expected[1])*devicePixelRatio;
  seek(interrupt ? .24 : 1);
  return {source,to:document.documentElement.dataset.form,zoom:devicePixelRatio,
    fit:button.currentCSSZoom,quiet,disabled:button.disabled,motions:animations.length,
    before,firstFrame,start,end,error:deviation(start),firstError:deviation(firstFrame),alpha,rest};
}

async function run(){
  session.defaultSession.setPermissionRequestHandler((wc,permission,done)=>done(false));
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,done)=>done({cancel:true}));
  const win=new BrowserWindow({show:false,frame:false,width:390,height:190,transparent:true,
    webPreferences:{offscreen:true,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,
      preload:path.join(root,'src/mini-player-preload.js')}});
  const wc=win.webContents;
  ipcMain.on('miniPlayer:frame',(event,data)=>{
    if (data?.restore) event.sender.send('miniPlayer:frame','bar');
  });
  await win.loadFile(path.join(root,'src/mini-player.html'));
  wc.debugger.attach('1.3');
  const motion=value=>wc.debugger.sendCommand('Emulation.setEmulatedMedia',
    {features:[{name:'prefers-reduced-motion',value}]});
  await motion('no-preference');
  const js=code=>wc.executeJavaScript(code);
  const paint=()=>js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const shot=async name=>{
    await paint();
    const picture=await wc.capturePage();
    assert(!picture.isEmpty());
    fs.writeFileSync(path.join(dir,name+'.png'),picture.toPNG());
  };
  const rows=[];
  const sample=async (interrupt=false,quiet=false)=>{
    const result=await js('('+measure+')('+interrupt+','+quiet+')');
    rows.push(result);
    return result;
  };
  for (const zoom of [1,1.5,2]) {
    console.log('Zoom',zoom);
    wc.setZoomFactor(zoom);
    await wc.capturePage();
    await paint();
    assert.equal(await js('document.hidden'),false);
    assert.equal(await js('devicePixelRatio'),zoom);
    if(zoom===2)await shot('bar');
    for (let i=0;i<5;i++){
      const row=await sample(true);
      if(zoom===2&&i===0)await shot('moving');
      if(zoom===2&&i===1)await shot('interrupted');
      assert.equal(row.disabled,true);
    }
    await js('CompanionMotion.clear()');
    await paint();
  }
  wc.send('miniPlayer:state',{title:'测试窗口',artist:'测试',selection:'demo',duration:80,position:12});
  await paint();
  await js('CompanionMotion.clear()');
  for (let i=0;i<5;i++)await sample();
  await motion('reduce');
  await paint();
  await sample(false,true);
  const normal=rows.filter(r=>!r.quiet);
  const worst=Math.max(...normal.map(r=>r.error));
  const excess=Math.max(...normal.filter(r=>r.disabled).map(r=>Math.max(...r.alpha)-r.rest));
  const flash=Math.max(...normal.map(r=>r.firstError));
  const result={worst,flash,excess,rows};
  fs.writeFileSync(path.join(dir,'samples.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify({samples:rows.length,worst,flash,excess}));
  assert(normal.some(r=>r.fit<1)&&normal.some(r=>!r.disabled));
  assert(normal.every(r=>r.motions>0)&&rows.at(-1).motions===0);
  assert(worst<1.5,'play control jumped during a fitted layout switch');
  assert(excess<.01,'disabled controls flashed at enabled opacity');
  assert(flash<1.5,'a frame at the destination flashed before the transition began');
}
app.whenReady().then(run).then(()=>app.exit(0),err=>{console.error(err);app.exit(1)});

'use strict';
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const [source,outArg='artifacts/qa-8.31/reference']=process.argv.slice(2),out=path.resolve(outArg);
if(!source||!fs.existsSync(source))throw Error('A local reference video is required');
fs.mkdirSync(out,{recursive:true});app.setPath('userData',path.join(out,'profile-'+Date.now()));app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,width:1600,height:1000,webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});win.webContents.setAudioMuted(true);
 try{
  const html=path.join(out,'inspect.html');fs.writeFileSync(html,'<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#111;color:white}video{position:absolute;left:-9999px;width:640px}canvas{display:block}</style><video muted preload="auto"></video><canvas></canvas>');await win.loadFile(html);
  const meta=await win.webContents.executeJavaScript(`(async()=>{const v=document.querySelector('video');v.src=${JSON.stringify(pathToFileURL(path.resolve(source)).href)};await new Promise((r,j)=>{v.onloadedmetadata=r;v.onerror=()=>j(Error(v.error?.message||'Cannot decode video'));});return{duration:v.duration,width:v.videoWidth,height:v.videoHeight};})()`);
  fs.writeFileSync(path.join(out,'metadata.json'),JSON.stringify(meta,null,2));console.log(JSON.stringify(meta));
  const times=Array.from({length:24},(_,i)=>Math.min(meta.duration-.05,.12+i*meta.duration/24));
  for(let sheet=0;sheet<2;sheet++){
   await win.webContents.executeJavaScript(`(()=>{const c=document.querySelector('canvas');c.width=1536;c.height=936;const x=c.getContext('2d');x.fillStyle='#111';x.fillRect(0,0,c.width,c.height);})()`);
   for(let i=0;i<12;i++){
    const t=times[sheet*12+i];
    await win.webContents.executeJavaScript(`(async()=>{const v=document.querySelector('video');await new Promise((r,j)=>{v.onseeked=r;v.onerror=j;v.currentTime=${t};});await new Promise(r=>setTimeout(r,50));const c=document.querySelector('canvas'),x=c.getContext('2d'),col=${i%4},row=${Math.floor(i/4)};x.drawImage(v,col*384,row*312+(288-384*v.videoHeight/v.videoWidth)/2,384,384*v.videoHeight/v.videoWidth);x.fillStyle='#fff';x.font='16px Segoe UI';x.fillText('${t.toFixed(2)}s',col*384+8,row*312+306);})()`);
   }
   fs.writeFileSync(path.join(out,'sheet-'+sheet+'.png'),Buffer.from(await win.webContents.executeJavaScript("document.querySelector('canvas').toDataURL('image/png').split(',')[1]"),'base64'));
  }
  for(const t of [0.8,meta.duration*.25,meta.duration*.5,meta.duration*.75]){
   await win.webContents.executeJavaScript(`(async()=>{const v=document.querySelector('video');await new Promise(r=>{v.onseeked=r;v.currentTime=${t};});await new Promise(r=>setTimeout(r,50));const c=document.querySelector('canvas');c.width=1440;c.height=${Math.round(1440*meta.height/meta.width)};c.getContext('2d').drawImage(v,0,0,c.width,c.height);})()`);
   fs.writeFileSync(path.join(out,'frame-'+t.toFixed(2)+'.png'),Buffer.from(await win.webContents.executeJavaScript("document.querySelector('canvas').toDataURL('image/png').split(',')[1]"),'base64'));
  }
 }catch(e){console.error(e.stack);process.exitCode=1;}finally{win.destroy();app.quit();}
});

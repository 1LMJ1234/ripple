'use strict';
// Read a public reference in a sandboxed, isolated Chromium window; no saved account.
const {app,BrowserWindow}=require('electron');
const fs=require('fs'),path=require('path');
const directory=path.resolve('artifacts/qa-8.18/video-reference');
app.setPath('userData',path.join(directory,'profile'));
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.whenReady().then(async()=>{
 fs.mkdirSync(directory,{recursive:true});
 const window=new BrowserWindow({show:false,width:1440,height:900,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 window.webContents.setAudioMuted(true);
 const report={requested:'https://www.douyin.com/video/7694633242762202394',samples:[],watched:false};
 try{
  await window.loadURL(report.requested);
  for(let index=0;index<8;index++){
   await new Promise(r=>setTimeout(r,2200));
   await window.webContents.executeJavaScript(`(()=>{const close=document.elementFromPoint(innerWidth*.726,innerHeight*.259);if(document.body.innerText.includes('登录后免费畅享高清视频'))close?.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));const v=[...document.querySelectorAll('video')].sort((a,b)=>b.getBoundingClientRect().width*b.getBoundingClientRect().height-a.getBoundingClientRect().width*a.getBoundingClientRect().height)[0];if(v&&Number.isFinite(v.duration)){v.currentTime=[2,14,28,42,55,68,82,94][${index}];}return true})()`);await new Promise(r=>setTimeout(r,1100));
   const sample=await window.webContents.executeJavaScript(`(()=>{const v=[...document.querySelectorAll('video')].sort((a,b)=>b.getBoundingClientRect().width*b.getBoundingClientRect().height-a.getBoundingClientRect().width*a.getBoundingClientRect().height)[0];if(v){v.muted=true;v.play().catch(()=>{});}return{title:document.title,url:location.href,text:document.body.innerText.slice(0,2500),video:v?{time:v.currentTime,duration:Number.isFinite(v.duration)?v.duration:null,width:v.videoWidth,ready:v.readyState,paused:v.paused}:null}})()`);
   report.samples.push(sample);
   if(sample.video?.width>0){fs.writeFileSync(path.join(directory,'frame-'+index+'.png'),(await window.webContents.capturePage()).toPNG());if(sample.video.time>1)report.watched=true;}
  }
  fs.writeFileSync(path.join(directory,'page.png'),(await window.webContents.capturePage()).toPNG());
 }catch(error){report.error=error.message;}
 finally{fs.writeFileSync(path.join(directory,'report.json'),JSON.stringify(report,null,2));window.destroy();app.quit();}
});

// Optional regeneration of the static groove and paper textures.
// Run with Electron from the project root. Input consists only of our procedural drawing code.
'use strict';
const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const dir=path.join(root,'src','assets','exhibits');
fs.mkdirSync(dir,{recursive:true});
const profile=path.join(root,'artifacts','exhibit-texture-profile');
fs.mkdirSync(profile,{recursive:true});
app.setPath('userData',profile);app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  await win.loadURL('about:blank');
  const src=fs.readFileSync(path.join(root,'src','exhibit-scenes.js'),'utf8')
    .replace('const api={supported,','window.exhibitPrints={pressing,layer,bristle};const api={supported,');
  await win.webContents.executeJavaScript(src);
  const prints=await win.webContents.executeJavaScript(`(()=>{
    const {pressing,layer,bristle}=exhibitPrints;
    return {record:pressing().toDataURL(),paper:layer(768,768,(g,W,H)=>bristle(g,W,H,9500,.077)).toDataURL()};
  })()`);
  for(const [name,url] of Object.entries(prints))fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(url.split(',')[1],'base64'));
  win.destroy();app.quit();
}).catch(e=>{console.error(e);app.exit(1);});
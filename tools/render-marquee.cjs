// Regenerate the four static layers using Chromium's own path and colour rasterizer.
// node node_modules/electron/cli.js tools/render-marquee.cjs
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path');
app.setPath('userData',path.resolve('artifacts/qa-'+require('../package.json').version+'/marquee-profile'));
app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async()=>{
  const w=new BrowserWindow({show:false,skipTaskbar:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  await w.loadURL('data:text/html,<meta charset=utf-8>');
  const source=fs.readFileSync(path.resolve(__dirname,'../src/marquee-art.js'),'utf8');
  const dir=path.resolve(__dirname,'../src/assets/marquee');
  fs.mkdirSync(dir,{recursive:true});
  const frames=await w.webContents.executeJavaScript('window.__bakeTheatre=true;'+source+';MarqueeArt.bake()');
  for(const id of ['drape','beam','front','back']){
    const p=Buffer.from(frames[id].split(',')[1],'base64');
    if(p.subarray(1,4).toString()!=='PNG')throw Error('Invalid layer '+id);
    fs.writeFileSync(path.join(dir,id+'.png'),p);
    console.log(id,p.length);
  }
  w.destroy();app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});

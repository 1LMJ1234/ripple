'use strict';
// Generate real menu thumbnails with the same drawings used during playback.
// node node_modules/electron/cli.js tools/render-illustrations.cjs
const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const src=path.resolve(__dirname,'../src');
app.setPath('userData',path.resolve(__dirname,'../artifacts/qa-'+require('../package.json').version+'/art-profile'));
app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,webPreferences:{contextIsolation:true,sandbox:true}});
  await win.loadURL('about:blank');
  for(const [id,namespace] of [['hanabi','HanabiArt'],['pixelport','PixelportArt'],['giltwood','GiltwoodArt']]){
    await win.webContents.executeJavaScript(fs.readFileSync(path.join(src,id+'-art.js'),'utf8')+'\n;true');
    const capture=await win.webContents.executeJavaScript(`(()=>{
      const art=window.${namespace};
      const canvas=document.createElement('canvas'),tile=document.createElement('canvas');
      canvas.width=1152;canvas.height=720;tile.width=360;tile.height=225;
      const c=canvas.getContext('2d',{alpha:false}),small=tile.getContext('2d');
      c.save();
      art.draw(c,1152,720,{t:15.42,progress:.53,low:.17,mid:.12,high:.25,crest:.89,lead:.85,wake:0,encore:.32,energy:.62,index:5});
      c.restore();
      small.imageSmoothingQuality='high';small.drawImage(canvas,0,0,360,225);
      art.dispose();return tile.toDataURL().split(',')[1];
    })()`);
    fs.writeFileSync(path.join(src,'assets/scene-previews',id+'.png'),Buffer.from(capture,'base64'));
  }
  win.destroy();app.exit(0);
}).catch(e=>{console.error(e);app.exit(1);});
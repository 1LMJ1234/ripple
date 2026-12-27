'use strict';
// Run with node. Paint only synthetic assets in an offline, disposable Electron session.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../../..'),work=path.join(root,'work/parallel-creative-79/design');
if(!process.versions.electron){
  fs.mkdirSync(work,{recursive:true});
  const dir=fs.mkdtempSync(path.join(work,'paint-'));
  const env={...process.env,TEMP:dir,TMP:dir,TMPDIR:dir,APPDATA:dir,LOCALAPPDATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const child=require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+dir,'--mute-audio','--disable-background-networking',__filename],
    {env,cwd:root,stdio:'inherit',windowsHide:true,timeout:60000});
  if(child.error)throw child.error;
  process.exitCode=child.status??1;
}else{
  const {app,BrowserWindow,session}=require('electron');
  const dir=process.env.TEMP;
  assert.equal(path.dirname(dir),work);
  app.setPath('userData',dir);
  app.setPath('sessionData',dir);
  app.disableHardwareAcceleration();
  app.whenReady().then(async()=>{
    const isolated=session.fromPartition('creative-design');
    isolated.setPermissionRequestHandler((win,name,done)=>done(false));
    isolated.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,done)=>done({cancel:true}));
    const win=new BrowserWindow({show:false,webPreferences:{session:isolated,sandbox:true,backgroundThrottling:false}});
    const run=code=>win.webContents.executeJavaScript(code);
    await win.loadURL('data:text/html,<!doctype html><meta charset=utf-8>');
    await run(fs.readFileSync(path.join(root,'src/creative-core.js'),'utf8'));
    const results=await run('('+paintChecks.toString()+')()');
    console.log('Canvas',results);
    const F=require('../../../creative-files');
    const data=await run('('+noisyExport.toString()+')()');
    const save=F.createTransfers({documents:()=>dir,chooseSave:async()=>({filePath:path.join(dir,'wide.png')})});
    const result=await save.save({kind:'png',data});
    console.log('Wide PNG',data.length,'characters',result);
    assert.equal(result.ok,true);
    const bytes=fs.readFileSync(path.join(dir,'wide.png'));
    assert.equal(bytes.readUInt32BE(16),2560);
    assert.equal(bytes.readUInt32BE(20),1440);
    assert.deepEqual(bytes,Buffer.from(data.split(',')[1],'base64'));
    assert.deepEqual(results,{renders:36,fullSize:4,partialEdges:0,outside:0,missingHints:0});
    win.destroy();
    app.exit(0);
  }).catch(error=>{console.error(error);app.exit(1);});
}
function paintChecks(){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  const artwork=document.createElement('canvas'),art=artwork.getContext('2d');
  artwork.width=128;artwork.height=128;
  art.fillStyle='#234050';art.fillRect(0,0,128,128);
  art.fillStyle='#def4bf';art.beginPath();art.arc(64,64,44,0,Math.PI*2);art.fill();
  let renders=0,fullSize=0,partialEdges=0,outside=0,missingHints=0;
  const printed=[];
  const draw=ctx.fillText.bind(ctx);
  ctx.fillText=(text,x,y)=>{
    const m=ctx.measureText(text),transform=ctx.getTransform();
    if((x-m.actualBoundingBoxLeft)*transform.a < -1 || (x+m.actualBoundingBoxRight)*transform.a>canvas.width+1 ||
      (y-m.actualBoundingBoxAscent)*transform.d < -1 || (y+m.actualBoundingBoxDescent)*transform.d>canvas.height+1)outside++;
    printed.push(text);draw(text,x,y);
  };
  for(const format of Object.keys(CreativeCore.FORMATS))for(const template of ['lyric','quiet','sleeve'])for(const position of ['left','center','right']){
    const design={format,template,position,title:'星光沿着岸边流过'.repeat(12),quote:'走出云层\r\n'.repeat(30),
      subtitle:'月与清晨'.repeat(36),note:'给明天的自己'.repeat(20),showCredit:true,zoom:180,panY:100,panX:0};
    printed.length=0;
    const result=CreativeCore.paint(canvas,design,artwork,artwork,300);
    if(!result.truncated?.includes(template==='lyric'?'quote':'title'))missingHints++;
    if(ctx.getImageData(canvas.width-1,canvas.height-1,1,1).data[3]<255)partialEdges++;
    renders++;
    if(template==='sleeve'&&position==='center'){
      const preview=JSON.stringify({printed,result});
      printed.length=0;
      const full=CreativeCore.paint(canvas,design,artwork,artwork);
      if(canvas.width!==full.width||canvas.height!==full.height)throw Error('Output dimensions '+format);
      if(preview!==JSON.stringify({printed,result:full}))throw Error('Text changed on export '+format);
      fullSize++;
    }
  }
  return {renders,fullSize,partialEdges,outside,missingHints};
}
function noisyExport(){
  const source=document.createElement('canvas'),output=document.createElement('canvas');
  source.width=2560;source.height=1440;
  const ctx=source.getContext('2d'),raster=ctx.createImageData(source.width,source.height);
  let n=123;
  for(let i=0;i<raster.data.length;i+=4){
    n^=n<<13;n^=n>>>17;n^=n<<5;
    raster.data[i]=n&255;raster.data[i+1]=(n>>>8)&255;raster.data[i+2]=(n>>>16)&255;raster.data[i+3]=255;
  }
  ctx.putImageData(raster,0,0);
  CreativeCore.paint(output,{title:'星砂',subtitle:'自拟纹理',format:'wide',shade:0},source,null);
  return output.toDataURL('image/png');
}

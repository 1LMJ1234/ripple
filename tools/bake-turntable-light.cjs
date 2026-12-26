// Run with Electron from the project root when Three or RoomEnvironment changes.
// Store the static light probe only. Tone mapping, shadows and lights remain live.
'use strict';
const { app, BrowserWindow }=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const zlib=require('node:zlib');
const root=path.resolve(__dirname,'..');
const output=path.join(root,'src','assets','turntable-room.pmrem.gz');
const profile=path.join(root,'work','turntable-probe');
fs.mkdirSync(profile,{recursive:true});
app.setPath('userData',profile);
app.commandLine.appendSwitch('mute-audio');

async function bake(){
  const threeURL=new URL('../src/vendor/three.module.js',location.href);
  const roomURL=new URL('../src/vendor/RoomEnvironment.js',location.href);
  const [THREE,{RoomEnvironment}]=await Promise.all([import(threeURL.href),import(roomURL.href)]);
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  const filter=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();
  try{
    const probe=filter.fromScene(room,.04);
    const {width,height,texture}=probe;
    if(texture.type!==THREE.HalfFloatType||texture.mapping!==THREE.CubeUVReflectionMapping)throw Error('Unexpected render target');
    const data=new Uint16Array(width*height*4);
    renderer.readRenderTargetPixels(probe,0,0,width,height,data);
    probe.dispose();
    const bytes=new Uint8Array(data.buffer),chunks=[];
    for(let i=0;i<bytes.length;i+=32768)chunks.push(String.fromCharCode(...bytes.subarray(i,i+32768)));
    return {width,height,revision:Number(THREE.REVISION),pixels:btoa(chunks.join(''))};
  } finally {
    room.dispose();filter.dispose();renderer.dispose();
  }
}

app.whenReady().then(async()=>{
  const win=new BrowserWindow({width:260,height:210,show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  try{
    await win.loadFile(path.join(__dirname,'turntable-probe.html'));
    const {width,height,revision,pixels}=await win.webContents.executeJavaScript('('+bake.toString()+')()');
    const bytes=Buffer.from(pixels,'base64');
    if(!revision||bytes.length!==width*height*8||!bytes.some((v,i)=>v&&i%8<6))throw Error('Invalid probe');
    const header=Buffer.alloc(16);
    header.write('RPL1');header.writeUInt32LE(revision,4);
    header.writeUInt32LE(width,8);header.writeUInt32LE(height,12);
    const archive=zlib.gzipSync(Buffer.concat([header,bytes]),{level:9});
    fs.writeFileSync(output,archive,{flag:process.argv.includes('--replace')?'w':'wx'});
    console.log('Room reflection',width,height,'r'+revision,archive.length,'bytes');
  }finally{win.destroy();}
}).then(()=>app.exit(0),error=>{console.error(error);app.exit(1);});

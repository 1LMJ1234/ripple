'use strict';
const Core=require('./creative-core');
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {crc32,inflateSync}=require('node:zlib');
const prefix='data:image/png;base64,',signature=Buffer.from([137,80,78,71,13,10,26,10]);
const keep=new Set(['IHDR','PLTE','IDAT','IEND','tRNS','sRGB','gAMA','cHRM','sBIT','pHYs','cICP']);
function invalidImage(){throw Error('PNG 图片无效或不完整');}
function pngBytes(data){
  Core.png(data,true);
  const b=Buffer.from(data.slice(prefix.length),'base64');
  if(b.length<57||!b.subarray(0,8).equals(signature)||b.readUInt32BE(8)!==13||b.toString('latin1',12,16)!=='IHDR')invalidImage();
  const width=b.readUInt32BE(16),height=b.readUInt32BE(20);
  if(width<1||height<1||width>4096||height>4096||width*height>9000000)throw Error('图片尺寸超出支持范围');
  const depth=b[24],color=b[25],channels=[1,0,3,1,2,0,4][color];
  if(!channels||![1,2,4,8,16].includes(depth)||color===3&&depth>8||channels>1&&depth<8||b[26]||b[27]||b[28]>1)invalidImage();

  // Validate chunk boundaries before publishing a revision. Retain the compressed
  // pixels, palette and color information, never text tags, EXIF or file trailers.
  const chunks=[signature],pixels=[];
  let palette=false,repair=false,filtered=false;
  for(let i=8;i+12<=b.length;){
    const size=b.readUInt32BE(i),type=b.toString('latin1',i+4,i+8),end=i+8+size;
    if(end+4>b.length||chunks.length>65536||!(/^[A-Za-z]{4}$/).test(type))invalidImage();
    if(!keep.has(type)){
      if(type[0]<'a')invalidImage();
      filtered=true;i=end+4;continue;
    }
    const checksum=crc32(b.subarray(i+4,end));
    if(checksum!==b.readUInt32BE(end)){
      if(type!=='IDAT')invalidImage();
      repair=true;b.writeUInt32BE(checksum,end);
    }
    chunks.push(b.subarray(i,end+4));
    if(type==='IHDR'&&i!==8)invalidImage();
    if(type==='PLTE'){
      if(palette||pixels.length||!size||size%3||size>768)invalidImage();
      palette=true;
    }
    if(type==='IDAT'&&size)pixels.push(b.subarray(i+8,end));
    if(type==='IEND'){
      if(size||end+4!==b.length||!pixels.length||color===3&&!palette)invalidImage();
      // Some older images have a stale IDAT checksum. Only repair it if the
      // independent zlib checksum and exact non-interlaced pixel length agree.
      if(repair){
        const expected=(1+Math.ceil(width*channels*depth/8))*height;
        if(b[28])invalidImage();
        try{if(inflateSync(Buffer.concat(pixels),{maxOutputLength:expected}).length!==expected)invalidImage();}
        catch{invalidImage();}
      }
      return filtered?Buffer.concat(chunks):b;
    }
    i=end+4;
  }
  invalidImage();
}
function cleanProject(raw){
  const p=Core.project(raw);
  p.background=prefix+pngBytes(p.background).toString('base64');
  if(p.cover)p.cover=prefix+pngBytes(p.cover).toString('base64');
  return p;
}
function encodeProject(raw){return Core.serialize(cleanProject(raw));}
function decodeProject(raw){
  if(typeof raw!=='string'||Buffer.byteLength(raw)>Core.MAX_FILE)throw Error('工程文件过大');
  let parsed;
  try{parsed=JSON.parse(raw.replace(/^\uFEFF/,''));}
  catch{throw Error('工程文件损坏');}
  return cleanProject(parsed);
}
// A locked destination must leave the previous work or index intact. Unlike
// disposable cache entries, it must never be removed to retry a failed rename.
async function writeRevision(target,data){
  const temporary=path.join(path.dirname(target),'.ripple-'+randomUUID()+'.tmp');
  try{await fs.promises.writeFile(temporary,data,{flag:'wx'});}
  catch(e){
    if(e.code!=='EEXIST')await fs.promises.unlink(temporary).catch(()=>{});
    throw e;
  }
  try{await fs.promises.rename(temporary,target);}
  catch(e){await fs.promises.unlink(temporary).catch(()=>{});throw e;}
}
function createTransfers({chooseSave,chooseOpen,documents}){
  return {
    async save(request){
      try{
        const kind=request?.kind;if(!['png','project'].includes(kind))return{ok:false,error:'不支持的导出格式'};
        const bytes=kind==='png'?pngBytes(request.data):encodeProject(request.data),ext=kind==='png'?'png':'rippleart',date=new Date().toISOString().slice(0,10);
        const result=await chooseSave({title:kind==='png'?'导出氛围画面':'保存可编辑氛围工程',defaultPath:path.join(documents(),`Ripple-${date}.${ext}`),filters:[{name:kind==='png'?'PNG 图片':'Ripple 氛围工程',extensions:[ext]}],properties:['createDirectory','showOverwriteConfirmation']});
        if(result.canceled||!result.filePath)return{ok:false,canceled:true};
        let target=path.resolve(result.filePath);
        if(path.extname(target).toLowerCase()==='.'+ext)await writeRevision(target,bytes);
        else{
          // The dialog cannot confirm replacement of a different, inferred path.
          target+='.'+ext;
          let handle;
          try{handle=await fs.promises.open(target,'wx');}
          catch(e){
            if(e.code==='EEXIST')return{ok:false,error:'补全扩展名后文件已存在，请换名或选择原文件确认覆盖'};
            throw e;
          }
          try{await handle.writeFile(bytes);}
          catch(e){await handle.close();await fs.promises.unlink(target).catch(()=>{});throw e;}
          await handle.close();
        }
        return{ok:true,fileName:path.basename(target)};
      }catch{return{ok:false,error:'导出未完成，请检查图片、目标位置或磁盘空间'};}
    },
    async open(){
      try{
        const result=await chooseOpen({title:'打开 Ripple 氛围工程',properties:['openFile'],filters:[{name:'Ripple 氛围工程',extensions:['rippleart']}]});
        if(result.canceled||!result.filePaths?.[0])return{ok:false,canceled:true};
        const file=result.filePaths[0],stat=await fs.promises.stat(file);if(!stat.isFile()||stat.size>Core.MAX_FILE)return{ok:false,error:'工程文件过大或无法读取'};
        return{ok:true,project:decodeProject(await fs.promises.readFile(file,'utf8'))};
      }catch{return{ok:false,error:'工程文件损坏或版本不受支持，当前画面已保留'};}
    }
  };
}
module.exports={pngBytes,encodeProject,decodeProject,writeRevision,createTransfers};

'use strict';
const Core=require('./creative-core');
const fs=require('node:fs'),path=require('node:path');
const {atomicWriteFile}=require('./services/music/cache');
function pngBytes(data){
  Core.png(data,true);const b=Buffer.from(data.slice('data:image/png;base64,'.length),'base64');
  if(b.length<33||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.toString('ascii',12,16)!=='IHDR')throw Error('PNG 图片无效');
  const width=b.readUInt32BE(16),height=b.readUInt32BE(20);
  if(width<1||height<1||width>4096||height>4096||width*height>9000000)throw Error('图片尺寸超出支持范围');
  return b;
}
function encodeProject(raw){const p=Core.project(raw);pngBytes(p.background);if(p.cover)pngBytes(p.cover);return Core.serialize(p);}
function decodeProject(raw){if(typeof raw!=='string'||Buffer.byteLength(raw)>Core.MAX_FILE)throw Error('工程文件过大');return JSON.parse(encodeProject(JSON.parse(raw)));}
function createTransfers({chooseSave,chooseOpen,documents}){
  return {
    async save(request){
      try{
        const kind=request?.kind;if(!['png','project'].includes(kind))return{ok:false,error:'不支持的导出格式'};
        const bytes=kind==='png'?pngBytes(request.data):encodeProject(request.data),ext=kind==='png'?'png':'rippleart',date=new Date().toISOString().slice(0,10);
        const result=await chooseSave({title:kind==='png'?'导出氛围画面':'保存可编辑氛围工程',defaultPath:path.join(documents(),`Ripple-${date}.${ext}`),filters:[{name:kind==='png'?'PNG 图片':'Ripple 氛围工程',extensions:[ext]}],properties:['createDirectory','showOverwriteConfirmation']});
        if(result.canceled||!result.filePath)return{ok:false,canceled:true};
        let target=path.resolve(result.filePath);if(path.extname(target).toLowerCase()!=='.'+ext)target+='.'+ext;
        await atomicWriteFile(target,bytes);return{ok:true,fileName:path.basename(target)};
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
module.exports={pngBytes,encodeProject,decodeProject,createTransfers};

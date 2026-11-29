'use strict';
// User-owned works live outside the evictable music cache. Listings never read
// the full-resolution projects; immutable revisions precede the index commit.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const Files=require('./creative-files'),Core=require('./creative-core');
const {atomicWriteFile}=require('./services/music/cache');
const LIMIT=24,MAX_BYTES=192*1024*1024,MAX_THUMB=400*1024;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const nameOf=value=>typeof value==='string'?value.replace(/[\u0000-\u001f]/g,'').trim().slice(0,60):'';
function createLibrary(directory,{write=atomicWriteFile,maxBytes=MAX_BYTES,limit=LIMIT}={}){
  const indexPath=path.join(directory,'index.json');let tail=Promise.resolve();
  const serial=job=>{const pending=tail.then(job);tail=pending.catch(()=>{});return pending;};
  const fileOf=entry=>path.join(directory,entry.file);
  const summary=e=>({id:e.id,name:e.name,updatedAt:e.updatedAt,thumbnail:e.thumbnail,bytes:e.bytes});
  async function index(){
    try{
      const stat=await fs.stat(indexPath);if(stat.size>12*1024*1024)throw Error('作品目录过大');
      const v=JSON.parse(await fs.readFile(indexPath,'utf8'));
      if(v.version!==1||!Array.isArray(v.works)||v.works.length>LIMIT)throw Error('作品目录损坏');
      const all=[...v.works,...(v.draft?[v.draft]:[])],ids=new Set();
      for(const e of all){
        if(!e||!(e.id==='draft'||uuid.test(e.id))||!uuid.test(String(e.file).replace(/\.rippleart$/,''))||!e.file.endsWith('.rippleart')||!Number.isSafeInteger(e.bytes)||e.bytes<1||e.bytes>Core.MAX_FILE||!nameOf(e.name)||typeof e.updatedAt!=='string'||e.updatedAt.length>40||typeof e.thumbnail!=='string'||e.thumbnail.length>MAX_THUMB||ids.has(e.id))throw Error('作品目录损坏');
        Files.pngBytes(e.thumbnail);ids.add(e.id);
      }
      if(v.works.some(e=>e.id==='draft')||v.draft&&v.draft.id!=='draft')throw Error('作品目录损坏');
      return{version:1,works:v.works,draft:v.draft||null};
    }catch(e){if(e.code==='ENOENT')return{version:1,works:[],draft:null};throw e;}
  }
  async function read(entry){if(!entry)return null;const stat=await fs.stat(fileOf(entry));if(stat.size>Core.MAX_FILE)throw Error('工程过大');return Files.decodeProject(await fs.readFile(fileOf(entry),'utf8'));}
  const clean=entry=>entry?fs.unlink(fileOf(entry)).catch(()=>{}):Promise.resolve();
  async function put(v,{project,thumbnail,name,id},draft=false){
    const data=Files.encodeProject(project);if(typeof thumbnail!=='string'||thumbnail.length>MAX_THUMB)throw Error('预览画面过大');Files.pngBytes(thumbnail);
    if(id&&!uuid.test(id))throw Error('作品编号无效');
    const previous=draft?v.draft:id?v.works.find(e=>e.id===id):null;
    if(id&&!previous)throw Error('作品已不存在');
    if(!draft&&!previous&&v.works.length>=limit)throw Error('作品集已满，请先导出并移除部分作品');
    const entry={id:draft?'draft':previous?.id||crypto.randomUUID(),file:crypto.randomUUID()+'.rippleart',name:nameOf(name)||'未命名作品',updatedAt:new Date().toISOString(),bytes:Buffer.byteLength(data),thumbnail};
    const total=v.works.reduce((n,e)=>n+e.bytes,0)+(v.draft?.bytes||0)-(previous?.bytes||0)+entry.bytes;
    if(total>maxBytes)throw Error('作品空间已满，请先导出并移除部分作品');
    const next={...v,works:draft?v.works:[entry,...v.works.filter(e=>e.id!==entry.id)],draft:draft?entry:v.draft};
    await fs.mkdir(directory,{recursive:true});await write(fileOf(entry),data);
    try{await write(indexPath,JSON.stringify(next));}catch(e){await clean(entry);throw e;}
    await clean(previous);return{ok:true,entry:summary(entry)};
  }
  return{request(request){return serial(async()=>{
    try{
      const v=await index();switch(request?.action){
        case 'list':return{ok:true,works:v.works.map(summary),draft:v.draft?summary(v.draft):null,limit,bytes:v.works.reduce((n,e)=>n+e.bytes,0)+(v.draft?.bytes||0),maxBytes};
        case 'draft':return request.project?await put(v,request,true):{ok:true,project:await read(v.draft)};
        case 'save':return await put(v,request);
        case 'load':{if(!uuid.test(request.id))throw Error('作品编号无效');const entry=v.works.find(e=>e.id===request.id);if(!entry)throw Error('作品已不存在');return{ok:true,project:await read(entry),entry:summary(entry)};}
        case 'remove':{if(!uuid.test(request.id))throw Error('作品编号无效');const entry=v.works.find(e=>e.id===request.id);if(!entry)throw Error('作品已不存在');await write(indexPath,JSON.stringify({...v,works:v.works.filter(e=>e.id!==entry.id)}));await clean(entry);return{ok:true};}
        default:throw Error('不支持的作品操作');
      }
    }catch(e){return{ok:false,error:['ENOSPC','EACCES','EPERM'].includes(e.code)?'本地保存失败，请检查磁盘空间和文件权限':e.code==='ENOENT'?'作品文件缺失，当前编辑已保留':e.message||'作品操作未完成'};}
  });}};
}
module.exports={createLibrary,LIMIT,MAX_BYTES};

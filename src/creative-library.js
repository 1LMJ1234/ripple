'use strict';
// User-owned works live outside the evictable music cache. Listings never read
// the full-resolution projects; immutable revisions precede the index commit.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const Files=require('./creative-files'),Core=require('./creative-core');
const LIMIT=24,MAX_BYTES=192*1024*1024,MAX_THUMB=400*1024,MAX_INDEX=12*1024*1024;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const nameOf=value=>typeof value==='string'?value.replace(/[\u0000-\u001f]/g,'').trim().slice(0,60).replace(/[\ud800-\udbff]$/,''):'';

function preview(value){
  if(typeof value!=='string'||value.length>MAX_THUMB)throw Error('预览画面过大');
  return 'data:image/png;base64,'+Files.pngBytes(value).toString('base64');
}
function summary(e,thumbnail){
  // A broken preview should not make the source project inaccessible.
  if(thumbnail===undefined){
    try{thumbnail=preview(e.thumbnail);}catch{thumbnail='';}
  }
  const entry={id:e.id,name:e.name,updatedAt:e.updatedAt,thumbnail,bytes:e.bytes};
  if(e.id==='draft'&&e.customName===true)entry.customName=true;
  return entry;
}
function createLibrary(directory,{write=Files.writeRevision,maxBytes=MAX_BYTES,limit=LIMIT}={}){
  limit=Math.min(limit,LIMIT);
  const indexPath=path.join(directory,'index.json');let tail=Promise.resolve();
  const serial=job=>{const pending=tail.then(job);tail=pending.catch(()=>{});return pending;};
  const fileOf=entry=>path.join(directory,entry.file);
  async function index(){
    try{
      const stat=await fs.lstat(indexPath);
      if(!stat.isFile())throw Error('作品目录无法读取');
      if(stat.size>MAX_INDEX)throw Error('作品目录过大');
      const v=JSON.parse(await fs.readFile(indexPath,'utf8'));
      if(v?.version!==1||!Array.isArray(v.works)||v.works.length>LIMIT)throw Error('作品目录损坏');
      const all=[...v.works,...(v.draft?[v.draft]:[])],ids=new Set(),files=new Set();
      for(const e of all){
        if(typeof e?.id!=='string'||!(e.id==='draft'||uuid.test(e.id))||ids.has(e.id)||
          typeof e.file!=='string'||!e.file.endsWith('.rippleart')||!uuid.test(e.file.replace(/\.rippleart$/,''))||files.has(e.file)||
          !Number.isSafeInteger(e.bytes)||e.bytes<1||e.bytes>Core.MAX_FILE||!nameOf(e.name)||
          typeof e.updatedAt!=='string'||e.updatedAt.length>40)throw Error('作品目录损坏');
        ids.add(e.id);files.add(e.file);
      }
      if(v.works.some(e=>e.id==='draft')||v.draft&&v.draft.id!=='draft')throw Error('作品目录损坏');
      return{version:1,works:v.works,draft:v.draft||null};
    }catch(e){
      if(e.code==='ENOENT')return{version:1,works:[],draft:null};
      if(e instanceof SyntaxError)throw Error('作品目录损坏');
      throw e;
    }
  }
  async function commitIndex(value){
    const data=JSON.stringify(value);
    if(Buffer.byteLength(data)>MAX_INDEX)throw Error('作品目录过大');
    await write(indexPath,data);
  }
  async function fileProblem(entry){
    try{
      const stat=await fs.lstat(fileOf(entry));
      if(!stat.isFile())return '作品文件无法读取';
      return stat.size===entry.bytes?'':'作品文件大小与记录不一致';
    }catch(e){return e.code==='ENOENT'?'作品文件缺失':'作品文件无法读取';}
  }
  async function describe(entry){
    const unavailable=await fileProblem(entry);
    return unavailable?{...summary(entry),unavailable}:summary(entry);
  }
  async function read(entry){
    if(!entry)return null;
    const error=await fileProblem(entry);
    if(error)throw Error(error);
    const data=await fs.readFile(fileOf(entry),'utf8');
    try{return Files.decodeProject(data);}
    catch{throw Error('作品文件损坏或版本不受支持');}
  }
  const clean=entry=>entry?fs.unlink(fileOf(entry)).catch(()=>{}):Promise.resolve();
  async function put(v,{project,thumbnail,name,id,customName},draft=false){
    const data=Files.encodeProject(project);thumbnail=preview(thumbnail);
    if(id&&!uuid.test(id))throw Error('作品编号无效');
    const previous=draft?v.draft:id?v.works.find(e=>e.id===id):null;
    if(id&&!previous)throw Error('作品已不存在');
    if(!draft&&!previous&&v.works.length>=limit)throw Error('作品集已满，请先导出并移除部分作品');
    name=nameOf(name);
    const entry={id:draft?'draft':previous?.id||crypto.randomUUID(),file:crypto.randomUUID()+'.rippleart',name:name||'未命名作品',updatedAt:new Date().toISOString(),bytes:Buffer.byteLength(data),thumbnail};
    if(entry.bytes>Core.MAX_FILE)throw Error('工程文件过大');
    if(draft&&name&&customName===true)entry.customName=true;
    const total=v.works.reduce((n,e)=>n+e.bytes,0)+(v.draft?.bytes||0)-(previous?.bytes||0)+entry.bytes;
    if(total>maxBytes)throw Error('作品空间已满，请先导出并移除部分作品');
    const next={...v,works:draft?v.works:[entry,...v.works.filter(e=>e.id!==entry.id)],draft:draft?entry:v.draft};
    await fs.mkdir(directory,{recursive:true});await write(fileOf(entry),data);
    try{await commitIndex(next);}catch(e){await clean(entry);throw e;}
    await clean(previous);return{ok:true,entry:summary(entry,thumbnail)};
  }
  return{request(request){return serial(async()=>{
    try{
      const v=await index();switch(request?.action){
        case 'list':return{ok:true,works:await Promise.all(v.works.map(describe)),draft:v.draft?await describe(v.draft):null,limit,bytes:v.works.reduce((n,e)=>n+e.bytes,0)+(v.draft?.bytes||0),maxBytes};
        case 'draft':return request.project?await put(v,request,true):{ok:true,project:await read(v.draft),entry:v.draft?summary(v.draft):null};
        case 'save':return await put(v,request);
        case 'load':{if(!uuid.test(request.id))throw Error('作品编号无效');const entry=v.works.find(e=>e.id===request.id);if(!entry)throw Error('作品已不存在');return{ok:true,project:await read(entry),entry:summary(entry)};}
        case 'remove':{if(!uuid.test(request.id))throw Error('作品编号无效');const entry=v.works.find(e=>e.id===request.id);if(!entry)throw Error('作品已不存在');await commitIndex({...v,works:v.works.filter(e=>e.id!==entry.id)});await clean(entry);return{ok:true};}
        default:throw Error('不支持的作品操作');
      }
    }catch(e){
      if(['ENOSPC','EACCES','EPERM'].includes(e.code))return{ok:false,error:'请检查磁盘空间和作品文件权限'};
      if(e.code==='ENOENT')return{ok:false,error:'作品文件缺失'};
      return{ok:false,error:e.code?'作品文件读写失败，请重试':e.message||'作品操作未完成'};
    }
  });}};
}
module.exports={createLibrary,LIMIT,MAX_BYTES};

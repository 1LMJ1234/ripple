'use strict';

const fs=require('node:fs');
const path=require('node:path');
const { Readable }=require('node:stream');
const {invalid,discard,unavailable,bytes}=require('./source-transport');
const { MusicError, abortError, throwIfAborted }=require('./errors');
const {mirror}=require('./source-public');
const policy={'Access-Control-Allow-Origin':'*','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const mime=res=>(res.headers.get('content-type')||'').toLowerCase().split(';')[0].trim();
function inferMime(chunk,stated) {
  const b=Buffer.from(chunk.buffer,chunk.byteOffset,Math.min(96,chunk.byteLength));
  const s=b.toString('latin1');
  if(!b.length || /^\s*(?:<|#EXTM3U|\[playlist\]|\{)/i.test(s))return '';
  if(s.startsWith('ID3'))return 'audio/mpeg';
  if(s.startsWith('fLaC'))return 'audio/flac';
  if(s.startsWith('OggS'))return 'audio/ogg';
  if(s.startsWith('RIFF')&&s.slice(8,12)==='WAVE')return 'audio/wav';
  if(s.slice(4,8)==='ftyp')return 'audio/mp4';
  if(b[0]===255&&(b[1]&0xe0)===0xe0)return (b[1]&6)===0?'audio/aac':'audio/mpeg';
  if(b[0]===0x1a&&b[1]===0x45&&b[2]===0xdf&&b[3]===0xa3)return 'audio/webm';
  return /^audio\/(mpeg|mp3|aacp?|mp4|ogg|flac|wav|wave|x-wav|x-flac|opus|webm|x-m4a)$/.test(stated)?stated:'';
}
function rangeOf(raw) {
  if(!raw)return '';
  if(!/^bytes=(?:\d{1,15}-\d{0,15}|-\d{1,15})$/.test(raw))throw invalid('无效的音频分段请求');
  return raw;
}
function localMedia(kind,range='') {
  const cover=kind==='cover';
  const file=path.join(__dirname,'../../assets',cover?'beacon-evening.jpg':'audio/tidal-notes.flac');
  const size=fs.statSync(file).size;
  const headers={...policy,'Content-Type':cover?'image/jpeg':'audio/flac','Accept-Ranges':'bytes'};
  const [from,to]=range?rangeOf(range).slice(6).split('-'):[];
  const start=range?(from===''?Math.max(0,size-Number(to)):Number(from)):0;
  const end=range&&from!==''&&to?Math.min(Number(to),size-1):size-1;
  if(start>=size||end<start)return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+size}});
  headers['Content-Length']=String(end-start+1);
  if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
  // The bundled FLAC is read through Electron's asar-aware fs implementation.
  const source=fs.createReadStream(file,{start,end});
  return new Response(Readable.toWeb(source,{strategy:{highWaterMark:131072,size:v=>v.byteLength}}),{status:range?206:200,headers});
}
async function peek(res,signal) {
  if(!res.body)throw unavailable();
  const reader=res.body.getReader();
  let timer,head;
  const cancel=()=>{reader.cancel().catch(()=>{});};
  signal?.addEventListener('abort',cancel,{once:true});
  try {
    timer=setTimeout(cancel,9000);
    head=(await reader.read()).value;
    if(!head?.byteLength)throw unavailable();
  } catch(error) {cancel();throw error;}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
  const type=inferMime(head,mime(res));
  if(!type){cancel();throw invalid('地址没有返回可解码的音频，请使用 MP3、AAC、FLAC、Ogg 或 M4A 直链');}
  // Replay the initial bytes used for format detection. A second GET would
  // cost another radio connection and may invalidate one-time media URLs.
  const body=new ReadableStream({
    start(controller){controller.enqueue(head);},
    async pull(controller){
      try{
        const next=await reader.read();
        if(next.done)controller.close();else controller.enqueue(next.value);
      }catch{controller.error(unavailable());}
    },
    cancel(){cancel();}
  },{highWaterMark:1});
  return {type,body};
}
function passthrough(res,body,type,live) {
  const headers={...policy,'Content-Type':type};
  if(!live)for(const name of ['content-length','content-range','accept-ranges']){
    const value=res.headers.get(name);
    if(value)headers[name]=value;
  }
  return new Response(body,{status:live?200:res.status,headers});
}
function createStreams(net,resolve) {
  const primed=new Map(), formats=new Map();
  function release(key){
    const old=primed.get(key);
    if(!old)return;
    clearTimeout(old.timer);
    primed.delete(key);
    if(!old.response.bodyUsed)void discard(old.response);
  }
  function clear(platform,ownerId) {
    const match=(key,item)=>(!platform||key.startsWith(platform+':'))&&(!ownerId||item.ownerId===ownerId);
    for(const [key,item] of primed)if(match(key,item))release(key);
    for(const [key,item] of formats)if(match(key,item))formats.delete(key);
  }
  async function prepare(record,signal,rawRange='',initial=false) {
    throwIfAborted(signal);
    if(record.platform==='studio')return {response:localMedia('audio',rawRange),quality:'FLAC · 48 kHz'};
    const key=record.platform+':'+record.id;
    const descriptor=await resolve(record,'audio',signal);
    const range=record.live?'':rangeOf(rawRange);
    let quality=descriptor.quality||record.quality||'音源原音';
    const candidates=descriptor.lines||(descriptor.urls||[descriptor.url]).map(url=>({url}));
    const source=await mirror(candidates,async line=>{
      const {url}=line;
      if(line.hls){
        if(!record.live)throw invalid('只支持直播电台的分段音频');
        const res=await require('./source-hls').openLive(net,url,signal);
        quality=line.quality||'HLS · AAC';
        return passthrough(res,res.body,'audio/aac',true);
      }
      const options=descriptor.options||{};
      const res=await net.request(url,{...options,signal,timeout:record.live?(candidates.length>1?5100:11500):10000,
        headers:{...options.headers,...(range?{Range:range}:{})}});
      if(!res.ok||!res.body){await discard(res);throw unavailable();}
      if(range && !/^bytes=0-/.test(range) && res.status===206) {
        const type=formats.get(key)?.type||mime(res);
        if(!/^audio\/[a-z0-9.+-]+$/.test(type)){await discard(res);throw invalid('暂时不能跳转这段音频');}
        return passthrough(res,res.body,type,false);
      }
      const {type,body}=await peek(res,signal);
      quality=line.quality||quality;
      formats.set(key,{type,ownerId:record.ownerId});
      if(formats.size>160)formats.delete(formats.keys().next().value);
      return passthrough(res,body,type,record.live);
    },signal);
    if(signal?.aborted){await discard(source);throw abortError(signal);}
    if(initial){
      release(key);
      // At most two unclaimed responses. Nothing is written to disk.
      while(primed.size>=2)release(primed.keys().next().value);
      const timer=setTimeout(()=>release(key),12000);
      timer.unref?.();
      primed.set(key,{response:source,timer,ownerId:record.ownerId});
    }
    return {response:source,quality};
  }
  async function stream(record,{signal,onStage=()=>{}}={}){
    throwIfAborted(signal);
    onStage('connect');
    let quality='FLAC · 48 kHz';
    if(record.platform!=='studio'){
      onStage('verify');
      const ready=await prepare(record,signal,record.live?'':'bytes=0-',true);
      quality=ready.quality;
    }
    return {url:'stream://catalog/audio/'+record.platform+'/'+record.id,qualityLabel:quality,
      live:!!record.live,via:record.platform,expiresAt:Date.now()+(record.live?30000:180000)};
  }
  async function audio(record,request) {
    const key=record.platform+':'+record.id;
    const range=record.live?'':rangeOf(request.headers.get('range')||'');
    const pending=primed.get(key);
    if(pending && (!range||range==='bytes=0-')){
      primed.delete(key);clearTimeout(pending.timer);
      // A primed socket predates Chromium's request. Tie its reader to
      // that request as soon as ownership passes to the player.
      if(request.signal){
        const source=pending.response;
        const cancel=()=>{try{reader.cancel().catch(()=>{});}catch{}};
        const reader=source.body.getReader();
        const cleanup=()=>request.signal.removeEventListener('abort',cancel);
        const body=new ReadableStream({
          start(){if(request.signal.aborted)cancel();else request.signal.addEventListener('abort',cancel,{once:true});},
          async pull(controller){
            try{
              const chunk=await reader.read();
              if(chunk.done){cleanup();controller.close();}else controller.enqueue(chunk.value);
            }catch{cleanup();controller.error(unavailable());}
          },
          cancel(){cleanup();cancel();}
        },{highWaterMark:1});
        pending.response=new Response(body,{status:source.status,headers:source.headers});
      }
      if(!range && pending.response.status===206){
        const headers=new Headers(pending.response.headers);headers.delete('content-range');
        return new Response(pending.response.body,{status:200,headers});
      }
      return pending.response;
    }
    release(key);
    return (await prepare(record,request.signal,range)).response;
  }
  async function cover(record,signal) {
    if(record.platform==='studio')return localMedia('cover');
    const deadline=AbortSignal.timeout(7000);
    const combined=signal?AbortSignal.any([signal,deadline]):deadline;
    const descriptor=await resolve(record,'cover',combined);
    if(!descriptor?.url)throw invalid('暂无图片');
    const res=await net.request(descriptor.url,{...descriptor.options,signal:combined});
    const type=mime(res);
    if(!/^image\/(png|jpeg|webp|gif|avif)$/.test(type)){await discard(res);throw invalid('图片格式不受支持');}
    const data=await bytes(res,4*1024*1024);
    return new Response(data,{headers:{...policy,'Content-Type':type,'Content-Length':String(data.length)}});
  }
  async function proxy(record,kind,request) {
    try{
      if(!record||request.method!=='GET')return new Response(null,{status:404,headers:policy});
      return kind==='cover'?await cover(record,request.signal):await audio(record,request);
    }catch(error){
      const code=error instanceof MusicError && error.status>=400&&error.status<600?error.status:502;
      return new Response(null,{status:code,headers:policy});
    }
  }
  return {proxy,stream,cover,clear};
}
module.exports={createStreams,inferMime,rangeOf,localMedia};

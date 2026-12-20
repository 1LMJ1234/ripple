'use strict';

// Live audio only. No key requests, DRM, video playback or files on disk.
// Expose the station's existing ADTS frames to the same HTMLAudioElement
// used for other sources. EQ, spatial audio and visual analysis stay in sync.
const {setTimeout:pause}=require('node:timers/promises');
const {Parser}=require('m3u8-parser');
const m2ts=require('mux.js/lib/m2ts/m2ts');
const {invalid,endpoint,bytes,unavailable}=require('./source-transport');
const {throwIfAborted,ERROR_CODES}=require('./errors');
const manifestLimit=512*1024,segmentLimit=3*1024*1024;

function relative(raw,base){
  let url;
  try {url=endpoint(new URL(raw,base));}catch{throw invalid('电台分段地址不可用');}
  if(new URL(base).protocol==='https:'&&url.protocol!=='https:')throw invalid('无法安全载入电台分段');
  return url.href;
}
function parsePlaylist(text,base){
  const data=text.replace(/^\uFEFF/,'').trimStart();
  if(!/^#EXTM3U[ \t]*\r?\n/.test(data))throw invalid('此链接没有返回直播列表');
  // Reject protected, byte-range or initialization-map playlists before
  // resolving a single child address.
  if(/^\s*#EXT-X-(?:SESSION-KEY|KEY|MAP|BYTERANGE|I-FRAMES-ONLY|DEFINE|ENDLIST)\b/im.test(data))
    throw invalid('仅支持公开、未加密的 AAC 分段直播');
  if(data.split('\n').length>4500)throw invalid('电台列表过长');
  const parser=new Parser();
  try{parser.push(data);parser.end();}catch{throw invalid('无法识别此直播列表');}
  const p=parser.manifest;
  if(p.playlists?.length){
    const variants=p.playlists.filter(r=>r.uri&&!r.attributes?.RESOLUTION
      &&(!r.attributes?.CODECS||/mp4a|aac/i.test(r.attributes.CODECS))
      &&Number(r.attributes?.BANDWIDTH||0)<=1500000);
    variants.sort((a,b)=>Number(b.attributes?.BANDWIDTH||0)-Number(a.attributes?.BANDWIDTH||0));
    if(!variants[0])throw invalid('未找到可用的音频直播线路');
    return {next:relative(variants[0].uri,base)};
  }
  const seq=Number(p.mediaSequence||0);
  const duration=Number(p.targetDuration);
  if(!Number.isSafeInteger(seq)||seq<0||!Number.isFinite(duration)||duration<1||duration>35
    ||!Array.isArray(p.segments)||!p.segments.length)throw invalid('未找到可用的电台分段');
  const segments=p.segments.slice(-16).map((segment,index,arr)=>{
    if(!segment.uri||segment.key||segment.map||segment.byterange||!segment.duration||segment.duration>36)
      throw invalid('仅支持公开、未加密的 AAC 分段直播');
    return {seq:seq+p.segments.length-arr.length+index,url:relative(segment.uri,base),duration:segment.duration};
  });
  return {segments,duration};
}
function extractAAC(chunk){
  // ADTS as packed audio, optionally preceded by ID3.
  let raw=chunk;
  if(raw[0]===73&&raw[1]===68&&raw[2]===51&&raw.length>=10){
    let length=0;
    for(let i=6;i<10;i++)length=(length<<7)|(raw[i]&127);
    raw=raw.subarray(10+length+(raw[5]&16?10:0));
  }
  if(raw[0]===0x47&&raw[188]===0x47){
    const packets=new m2ts.TransportPacketStream();
    const tables=new m2ts.TransportParseStream();
    const elementary=new m2ts.ElementaryStream();
    const audio=[];
    packets.pipe(tables).pipe(elementary);
    elementary.on('data',p=>{if(p.type==='audio'&&p.data?.length)audio.push(p.data);});
    try{packets.push(raw);packets.flush();}catch{throw invalid('电台分段损坏');}
    raw=Buffer.concat(audio);
  }
  if(raw.length<7||raw[0]!==0xff||(raw[1]&0xf6)!==0xf0)throw invalid('此分段没有 AAC 音轨');
  return raw;
}

async function openLive(net,initial,outerSignal){
  const lifetime=new AbortController();
  const signal=outerSignal?AbortSignal.any([lifetime.signal,outerSignal]):lifetime.signal;
  let address=endpoint(initial).href,next=0,playlist,lastLoad=0,current;
  async function get(url,limit,timeout){
    // One bounded retry while the previous segment is playing. Keep the
    // same URL and sequence until the complete frame buffer has arrived.
    for(let attempt=0;;attempt++){
      throwIfAborted(signal);
      const budget=attempt?Math.min(timeout,3500):timeout;
      const deadline=AbortSignal.any([signal,AbortSignal.timeout(budget)]);
      try{
        const res=await net.request(url,{timeout:budget,signal:deadline});
        return {buffer:await bytes(res,limit),url:res.url||url};
      }catch(error){
        throwIfAborted(signal);
        const transient=deadline.aborted||error.name==='TimeoutError'
          ||(error.code===ERROR_CODES.NETWORK_ERROR&&(error.retryable||error.status===408))
          ||['ECONNRESET','ETIMEDOUT','ERR_STREAM_PREMATURE_CLOSE'].includes(error.code)
          ||(limit===segmentLimit&&error.status===404);
        if(attempt||!transient)throw error;
        await pause(220,null,{signal});
      }
    }
  }
  async function refresh(){
    for(let level=0;level<3;level++){
      const {buffer,url}=await get(address,manifestLimit,4900);
      const parsed=parsePlaylist(buffer.toString('utf8'),url);
      if(parsed.next){address=parsed.next;continue;}
      playlist=parsed;
      lastLoad=Date.now();
      return;
    }
    throw invalid('直播列表跳转次数过多');
  }
  async function read(segment){
    const {buffer}=await get(segment.url,segmentLimit,6800);
    throwIfAborted(signal);
    const audio=extractAAC(buffer);
    next=segment.seq+1;
    return audio;
  }
  await refresh();
  const rows=playlist.segments;
  const start=rows[Math.max(0,rows.length-2)];
  // Confirm the actual audio before the UI commits to a new station.
  current=await read(start);
  let due=Date.now()+start.duration*520;
  let lastSegment=Date.now();
  const body=new ReadableStream({
    start(controller){controller.enqueue(current);current=null;},
    async pull(controller){
      try{
        throwIfAborted(signal);
        if(due>Date.now())await pause(due-Date.now(),null,{signal});
        for(;;){
          throwIfAborted(signal);
          const row=playlist.segments.find(s=>s.seq>=next);
          if(row){
            const data=await read(row);
            lastSegment=Date.now();
            due=Math.max(due+row.duration*1000,lastSegment+row.duration*320);
            controller.enqueue(data);
            return;
          }
          if(Date.now()-lastSegment>Math.max(22000,playlist.duration*2700))throw unavailable();
          const delay=Math.max(0,lastLoad+Math.max(1000,playlist.duration*460)-Date.now());
          if(delay)await pause(delay,null,{signal});
          await refresh();
        }
      }catch{
        lifetime.abort();
        controller.error(unavailable());
      }
    },
    cancel(){lifetime.abort();}
  },{highWaterMark:0});
  return new Response(body,{headers:{'Content-Type':'audio/aac'}});
}
module.exports={openLive,parsePlaylist,extractAAC};


'use strict';
const Catalog=require('../../source-catalog');
const {createVault}=require('./source-vault');
const {createStreams}=require('./source-streams');
const {createTransport,endpoint,invalid,unavailable}=require('./source-transport');
const {label,episodes}=require('./source-documents');
const {MusicError,ERROR_CODES,throwIfAborted,abortError}=require('./errors');
const Public=require('./source-public');
const {createOpenSearch,lookup:openTerm}=require('./source-open');
const Private=require('./source-private');
const {digest}=Private;
const mediaPattern=/^stream:\/\/catalog\/(cover|audio)\/([a-z]{3,12})\/([a-f0-9]{32})$/;
const studio={uid:'tidal-notes-v1',title:'潮光手记',artist:'Ripple',album:'声场试听 · 原创器乐',duration:54,quality:'FLAC · 48 kHz'};
const publicFailure=error=>error instanceof MusicError?error:unavailable();
function createSourceHub({file,safeStorage,transport=createTransport()}={}){
  const vault=createVault(file,safeStorage),records=new Map(),sessions=new Map(),attempts=new Map();
  const net=transport;
  const openSearch=createOpenSearch(net);
  const streams=createStreams(net,resolve);
  // A saved feed or stream has its own lifetime. Editing a different
  // subscription must not tear down the connection already in the audio tag.
  const scope=(platform,ownerId)=>ownerId?platform+'/'+ownerId:platform;
  function activeSignal(platform,signal,ownerId){
    const key=scope(platform,ownerId);
    if(!sessions.has(key))sessions.set(key,new AbortController());
    const internal=sessions.get(key).signal;
    return signal?AbortSignal.any([internal,signal]):internal;
  }
  function reset(platform,ownerId){
    const exact=scope(platform,ownerId);
    for(const [key,controller] of sessions){
      if(key!==exact&&(ownerId||!key.startsWith(platform+'/')))continue;
      controller.abort();
      sessions.delete(key);
    }
    streams.clear(platform,ownerId);
    for(const [id,r] of records)if(r.platform===platform&&(!ownerId||ownerId===r.ownerId))records.delete(id);
  }
  function lookup(platform,id){
    if(!Catalog.isAdapter(platform)||typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))return null;
    const entry=records.get(id)||vault.find(id);
    if(entry?.platform!==platform)return null;
    if(entry.ownerId&&!vault.list().some(s=>s.id===entry.ownerId))return null;
    if(entry.namespace&&vault.profile(platform)?.namespace!==entry.namespace)return null;
    return entry;
  }
  function add(platform,raw){
    const {title,artist,album,duration,pageUrl,uid,...config}=raw;
    const id=digest([platform,config.ownerId||config.namespace||'',uid]);
    const record={...config,id,platform,page:label(pageUrl,1600)};
    records.set(id,record);
    if(records.size>900){
      for(const [k,v] of records)if(v.platform!=='studio'){records.delete(k);break;}
    }
    return {platform,id,title:label(title)||'未命名',artist:label(artist)||Catalog.get(platform).label,
      album:label(album),duration:Number.isFinite(duration)&&duration>0?Math.min(duration,604800):0,
      coverUrl:record.artId||record.cover||platform==='studio'?'stream://catalog/cover/'+platform+'/'+id:'',
      qualities:[],live:!!record.live,canSubscribe:!!record.collection,
      pageUrl:label(pageUrl,1600)};
  }
  const original=add('studio',studio);
  function profileFor(platform){
    const profile=vault.profile(platform);
    if(!profile)throw new MusicError('请先连接 '+Catalog.get(platform).label,{code:ERROR_CODES.LOGIN_REQUIRED});
    return profile;
  }
  async function resolve(item,kind,signal){
    const platform=item.platform;
    if(platform==='jellyfin'||platform==='webdav'){
      const target=Private.privateMedia(profileFor(platform),item,kind);
      return target;
    }
    if(kind==='cover')return {url:item.cover};
    if(platform==='radio'&&item.lines?.length)return {lines:item.lines};
    if(platform==='audius')return {urls:Public.audiusUrls(item)};
    if(platform==='jamendo'){
      const current=profileFor(platform);
      const [fresh]=await Public.jamendo(net,current.client,{id:item.remoteId,limit:1},signal);
      if(!fresh?.media)throw invalid('这首歌目前无法串流');
      return {url:fresh.media};
    }
    if(platform==='direct'){
      const saved=vault.list().find(e=>e.id===item.ownerId&&e.platform==='direct');
      if(!saved)throw invalid('此地址已移除');
      return saved.live&&/\.m3u8$/i.test(new URL(saved.url).pathname)
        ?{lines:[{url:saved.url,hls:true,quality:'直播 · HLS · AAC'}]}:{url:saved.url};
    }
    return {url:item.media};
  }
  function status(){
    const connected={};
    for(const id of ['jellyfin','webdav','jamendo']){
      const stored=vault.profile(id);
      if(stored)connected[id]=stored.server?new URL(stored.server).host:'已连接';
    }
    return {ok:true,locked:vault.locked(),connected,
      saved:vault.list().map(({id,platform,title,live})=>({id,platform,title,live:!!live})),original};
  }
  async function feedData(url,signal){
    const xml=await net.text(url,{signal,limit:9*1024*1024,timeout:9500});
    const data=episodes(xml,url);
    if(!data.tracks.length)throw invalid('没有找到包含公开音频的播客单集');
    return data;
  }
  async function configure(input={},signal) {
    const platform=input?.platform;
    if(!Catalog.get(platform)?.setup)throw invalid('请选择需要连接的音源');
    vault.writable();
    const pending=new AbortController();
    attempts.get(platform)?.abort();attempts.set(platform,pending);
    const combined=AbortSignal.any([pending.signal,AbortSignal.timeout(18000),...(signal?[signal]:[])]);
    try{
      let value;
      switch(platform){
        case 'jellyfin':value=await Private.jellyfinConnect(net,input,combined);break;
        case 'webdav':value=await Private.davConnect(net,input,combined);break;
        case 'jamendo': {
          const client=String(input.client||'').trim();
          await Public.jamendo(net,client,{limit:1},combined);
          value={platform,client,namespace:digest([platform,client])};
          break;
        }
        case 'feeds':
        case 'direct':{
          const from=platform==='feeds'&&input.episodeId?lookup('podcast',input.episodeId):null;
          const url=endpoint(from?await Public.directoryFeed(net,from,combined):input.url).href;
          const id=digest([platform,url]);
          const live=platform==='direct'&&input.live!==false;
          const data=platform==='feeds'?await feedData(url,combined):null;
          const title=label(input.title||data?.title||new URL(url).hostname,90);
          value={id,platform,title,live,url};
          if(!data) {
            // Verify the user-supplied stream before replacing a saved address.
            const check=createStreams(net,async()=>live&&/\.m3u8$/i.test(new URL(url).pathname)?{lines:[{url,hls:true}]}:{url});
            try{await check.stream({platform,id,live},{signal:combined});}
            finally{check.clear();}
          }
          break;
        }
      }
      throwIfAborted(combined);
      if(Catalog.get(platform).saved){
        const prior=vault.list().find(entry=>entry.id===value.id);
        vault.remember(value);
        if(prior&&prior.live!==value.live)reset(platform,value.id);
      }else{
        vault.storeProfile(platform,value);
        reset(platform);
      }
      return {...status(),selected:value.id||''};
    }catch(error){
      if(combined.aborted)throw invalid('连接已取消或超时');
      throw publicFailure(error);
    }finally{if(attempts.get(platform)===pending)attempts.delete(platform);}
  }
  async function disconnect(platform,id) {
    if(!Catalog.get(platform)?.setup)throw invalid('未找到这项连接');
    attempts.get(platform)?.abort();
    if(Catalog.get(platform).saved){
      if(!vault.list().some(e=>e.platform===platform&&e.id===id))throw invalid('该地址已移除');
      vault.forget(id);
    }else{
      const previous=vault.profile(platform);
      vault.storeProfile(platform,null);
      if(previous&&platform==='jellyfin')void Private.jellyfinLogout(net,previous).catch(()=>{});
    }
    reset(platform,Catalog.get(platform).saved?id:undefined);
    return status();
  }
  async function search(platform,term,options={}) {
    if(!Catalog.isAdapter(platform))throw invalid('无法使用此来源');
    const query=label(term,150);
    const signal=activeSignal(platform,options.signal);
    let rows=[],notice='';
    try {
      throwIfAborted(signal);
      if(platform==='studio')return {rows:!query||label([studio.title,studio.artist,studio.album]).toLowerCase().includes(query.toLowerCase())?[original]:[]};
      if(!query&&!['direct','feeds','webdav','jellyfin'].includes(platform))return {rows:[]};
      switch(platform){
        case 'audius':rows=await Public.songs(net,openTerm(query),signal);break;
        case 'archive':rows=await Public.archive(net,openTerm(query),signal);break;
        case 'commons':case 'openverse':({rows,notice}=await openSearch(platform,query,signal));break;
        case 'radio':({rows,notice}=await Public.stationSearch(net,query,signal));break;
        case 'podcast':rows=await Public.podcasts(net,query,signal);break;
        case 'jamendo':{
          const profile=profileFor(platform);
          const tracks=await Public.jamendo(net,profile.client,{search:query,limit:36},signal);
          rows=tracks.map(({media,...t})=>({...t,namespace:profile.namespace}));
          break;
        }
        case 'jellyfin':rows=await Private.jellyfinTracks(net,profileFor(platform),query,signal);break;
        case 'webdav':({rows,notice}=await Private.davTracks(net,profileFor(platform),query,signal));break;
        case 'direct':
        case 'feeds': {
          const saved=vault.list().filter(x=>x.platform===platform);
          if(!saved.length)throw invalid(platform==='direct'?'请添加一个音频地址':'请先订阅播客');
          if(platform==='direct'){
            rows=saved.filter(x=>x.title.toLowerCase().includes(query.toLowerCase())).map(e=>({
              uid:e.id,ownerId:e.id,title:e.title,artist:'我的音频',album:e.live?'直播':'单曲',live:e.live,quality:e.live?'实时音频':'原始音频'
            }));
          }else{
            const feed=saved.find(x=>x.id===options.folder)||saved[0];
            const list=await feedData(feed.url,activeSignal(platform,signal,feed.id));
            if(!vault.list().some(e=>e.id===feed.id))throw expired();
            rows=list.tracks.filter(x=>x.title.toLowerCase().includes(query.toLowerCase()))
              .map(t=>({...t,ownerId:feed.id,artist:t.artist||feed.title,quality:'播客原音'}));
            notice=feed.title;
          }
          break;
        }
      }
      throwIfAborted(signal);
      return {rows:rows.filter(Boolean).map(row=>add(platform,row)),notice};
    } catch(error){
      if(options.signal?.aborted)throw abortError(options.signal);
      throw publicFailure(error);
    }
  }
  const originalPages={audius:['audius.co'],archive:['archive.org'],commons:['commons.wikimedia.org'],
    openverse:['openverse.org'],podcast:['podcasts.apple.com'],jamendo:['jamendo.com','www.jamendo.com']};
  function origin(platform,id){
    const page=lookup(platform,id)?.page;
    if(!page)return '';
    try{
      const url=new URL(page);
      if(url.protocol==='https:' && !url.username && !url.password && !url.port
        && originalPages[platform]?.includes(url.hostname))return url.href;
    }catch{}
    return '';
  }
  function pin(platform,id){
    const item=lookup(platform,id);
    if(!item)return false;
    return vault.pin(item);
  }
  function expired(){return new MusicError('这条音源记录已失效，请重新搜索或连接原来的曲库',{code:ERROR_CODES.NOT_FOUND});}
  async function stream({platform,id},{signal,onStage}={}){
    const record=lookup(platform,id);
    if(!record)throw expired();
    try{
      const lifetime=activeSignal(platform,signal,record.ownerId);
      const result=await streams.stream(record,{onStage,signal:lifetime});
      throwIfAborted(lifetime);
      return {...result,remembered:vault.pin(record)};
    }catch(error){
      if(signal?.aborted)throw abortError(signal);
      throw publicFailure(error);
    }
  }
  function lyric({platform,id}){
    if(platform==='studio' && id===original.id){
      const editor=require('../../lyric-editor-core');
      return {lrc:editor.serializeLrc(require('../../assets/audio/tidal-notes.json'),{precise:true}),tlrc:''};
    }
    return {lrc:'',tlrc:''};
  }
  function proxy(request){
    const match=mediaPattern.exec(request.url);
    if(!match)return new Response(null,{status:404});
    const [,kind,platform,id]=match;
    const record=lookup(platform,id);
    if(!record)return new Response(null,{status:404});
    return streams.proxy(record,kind,{method:request.method,headers:request.headers,
      signal:activeSignal(platform,request.signal,record.ownerId)});
  }
  function canOpenCover(url){return mediaPattern.exec(url)?.[1]==='cover';}
  async function openCover(url,{signal}={}){
    const m=mediaPattern.exec(url);
    const record=m?.[1]==='cover'?lookup(m[2],m[3]):null;
    if(!record)throw expired();
    return streams.cover(record,activeSignal(m[2],signal,record.ownerId));
  }
  function dispose(){
    for(const c of attempts.values())c.abort();
    for(const c of sessions.values())c.abort();
    attempts.clear();sessions.clear();streams.clear();
  }
  return {status,configure,disconnect,search,stream,lyric,proxy,canOpenCover,openCover,pin,origin,dispose};
}
module.exports={createSourceHub,mediaPattern};

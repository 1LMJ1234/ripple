'use strict';
const { MusicError, ERROR_CODES, throwIfAborted } = require('./errors');
const { invalid, unavailable, endpoint } = require('./source-transport');
const { label, seconds, urlOf } = require('./source-documents');
const radioPresets = require('./radio-presets');

function parameters(base, params) {
  const u=new URL(base);
  for(const [k,v] of Object.entries(params)){
    for(const value of Array.isArray(v)?v:[v])u.searchParams.append(k,String(value));
  }
  return u.href;
}
const audioFormat = name=>({mp3:'MP3',flac:'FLAC',aac:'AAC',m4a:'M4A',ogg:'Ogg',opus:'Opus',wav:'WAV'})[String(name||'').split('.').at(-1).toLowerCase()] || '';
function httpTrack(track) {
  const media=urlOf(track.media);
  return media?{...track, media, cover:urlOf(track.cover)}:null;
}
function noRetry(error) {
  return [ERROR_CODES.PERMISSION_DENIED,ERROR_CODES.LOGIN_REQUIRED,ERROR_CODES.REGION_BLOCKED,
    ERROR_CODES.RATE_LIMITED,ERROR_CODES.COPYRIGHT].includes(error.code)||
    (error.status>=400&&error.status<500&&![404,408,410].includes(error.status));
}
async function mirror(bases, fn, signal) {
  let last;
  for(const base of bases){
    throwIfAborted(signal);
    try{return await fn(base);}
    catch(error){last=error;if(noRetry(error))break;}
  }
  throw last||unavailable();
}

const audiusNodes=['https://api.audius.co/v1/','https://discoveryprovider.audius.co/v1/'];
async function songs(net,query,signal) {
  const {data}=await mirror(audiusNodes,base=>net.json(parameters(base+'tracks/search',{
    query, limit:36, app_name:'RippleDesktop'
  }),{signal,timeout:5200}),signal);
  if(!Array.isArray(data))throw unavailable();
  return data.filter(t=>t?.id && /^[A-Za-z0-9_-]{1,32}$/.test(t.id)
    && !t.is_delete && !t.is_unlisted && !t.is_stream_gated && !t.is_scheduled_release
    && t.is_available!==false && t.is_streamable!==false && t.access?.stream===true
    && t.title && t.user?.name).map(t=>({
      uid:t.id, title:t.title, artist:t.user.name, album:t.album_backlink?.playlist_name||t.genre,
      duration:seconds(t.duration), cover:urlOf(t.artwork?.['480x480']||t.artwork?.['150x150']),
      pageUrl:/^\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._%-]+$/.test(t.permalink)?'https://audius.co'+t.permalink:'https://audius.co',
      quality:'Audius · MP3', remoteId:t.id
    }));
}
function audiusUrls(track) {
  if(!/^[A-Za-z0-9_-]{1,32}$/.test(track.remoteId||''))throw invalid('缺少 Audius 曲目编号');
  return audiusNodes.map(base=>parameters(base+'tracks/'+track.remoteId+'/stream',{app_name:'RippleDesktop'}));
}

const ccPublic=license=>/^https?:\/\/(?:www\.)?creativecommons\.org\/(?:publicdomain\/(?:mark|zero)\/1\.0|licenses\/publicdomain)\/?$/i.test(license||'');
// Metadata varies across public collections. Prefer a human title to a rip
// number, preserve the original recording and keep stable ties within an album.
const isCode=value=>!/[\p{L}\p{N}]/u.test(value)||/^(?:\d+\s*[+\-. _]?\s*)+(?:bis)?$/i.test(value)||
  /^(?:new|track|audio|cd|t|side)[\d_ .-]+[a-z\d_ .-]*$/i.test(value);
function recordingTitle(file,album){
  const title=label(file.title),group=label(album);
  if(title&&!isCode(title))return title;
  if(group)return group+(title&&title!==group?' · '+title:'');
  return title||label(file.name).replace(/\.mp3$/i,'');
}
function rankRecording(item,term){
  const title=label(item.title).normalize('NFKC').toLowerCase();
  let rank=title.includes(term)?4:0;
  if(label(item.artist).toLowerCase().includes(term))rank+=2;
  if(isCode(title)||title.length<4||title.length>130)rank-=4;
  if(item.duration>=52&&item.duration<=1100)rank+=2;
  if(item.duration>3300)rank-=2;
  return rank;
}
async function archive(net,query,signal) {
  const term=query.replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
  if(!term)return [];
  const solr='mediatype:audio AND licenseurl:(*publicdomain*) AND (title:("'+term+'") OR creator:("'+term+'")) AND format:("VBR MP3" OR "MP3" OR "128Kbps MP3")';
  const result=await net.json(parameters('https://archive.org/advancedsearch.php',{
    q:solr,'fl[]':['identifier','title','creator','licenseurl'],rows:6,output:'json'
  }),{signal,timeout:5100});
  const items=(result.response?.docs||[]).filter(d=>ccPublic(d.licenseurl)&&/^[\w.-]{1,150}$/.test(d.identifier));
  const batches=await Promise.allSettled(items.map(async d=>{
    const id=d.identifier;
    const m=await net.json('https://archive.org/metadata/'+id,{signal,timeout:5400,limit:2*1024*1024});
    if(!Array.isArray(m.files)
      ||!ccPublic(m.metadata?.licenseurl||d.licenseurl)||m.is_dark||String(m.metadata?.['access-restricted-item']).toLowerCase()==='true')return [];
    return m.files.filter(f=>f&&typeof f.name==='string'&&!f.private&&/\.mp3$/i.test(f.name)
      && !f.name.includes('/') && !f.name.includes('\\') && seconds(f.length)>10)
      .slice(0,12).map(f=>({
        uid:id+'/'+f.name, title:recordingTitle(f,d.title), artist:f.artist||d.creator||'Internet Archive',
        album:f.album||d.title||'公共录音', duration:seconds(f.length),
        media:'https://archive.org/download/'+id+'/'+encodeURIComponent(f.name.toWellFormed()),
        cover:'https://archive.org/services/img/'+id,
        pageUrl:'https://archive.org/details/'+id, quality:'MP3 · 公共录音'
      }));
  }));
  throwIfAborted(signal);
  const lookup=term.normalize('NFKC').toLowerCase();
  const rows=batches.flatMap(b=>b.status==='fulfilled'?b.value:[])
    .sort((a,b)=>rankRecording(b,lookup)-rankRecording(a,lookup)).slice(0,50);
  if(!rows.length && batches.some(b=>b.status==='rejected'))throw unavailable();
  return rows;
}
const radioNodes=['https://all.api.radio-browser.info','https://de1.api.radio-browser.info'];
async function stations(net,query,signal) {
  const tags={古典:'classical',爵士:'jazz',氛围:'ambient',轻音乐:'easy listening',流行:'pop',电子:'electronic',摇滚:'rock',民谣:'folk',钢琴:'piano'};
  // The UI keeps at most 40 results. Allow room for duplicates and invalid
  // codecs without spending the whole lookup budget on station metadata.
  const args={limit:56,hidebroken:true,order:'clickcount',reverse:true};
  const key=query.toLowerCase().trim();
  if(['中国','中文','国内'].includes(key))args.countrycode='CN';
  else if(Object.hasOwn(tags,key)||Object.values(tags).includes(key))args.tag=tags[key]||key;
  else args.name=query;
  const deadline=Date.now()+8400;
  const data=await mirror(radioNodes,base=>{
    const timeout=Math.min(5600,deadline-Date.now());
    if(timeout<1)throw unavailable();
    return net.json(parameters(base+'/json/stations/search',args),{signal,timeout});
  },signal);
  if(!Array.isArray(data))throw unavailable();
  const stations=new Map();
  const regions=new Intl.DisplayNames('zh-CN',{type:'region',fallback:'none'});
  const languages=new Intl.DisplayNames('zh-CN',{type:'language',fallback:'none'});
  const genres={news:'新闻',talk:'谈话',culture:'文化',local:'本地',sports:'体育',music:'音乐',
    ...Object.fromEntries(Object.entries(tags).map(([cn,en])=>[en,cn]))};
  function translated(token,lookup){
    return label(token,140).split(',').slice(0,5).map(part=>part.trim()).filter(Boolean)
      .map(value=>lookup(value.toLowerCase())||value).join('、');
  }
  for(const station of data) {
    if(!station.name||!/^[a-f0-9-]{36}$/i.test(station.stationuuid)||!station.lastcheckok)continue;
    const codec=String(station.codec||'').toUpperCase();
    const url=station.url_resolved||station.url;
    const hls=!!station.hls||/\.m3u8(?:$|\?)/i.test(url);
    if(!hls&&codec&&!/^(MP3|AAC|AAC\+|FLAC|OGG|OPUS|VORBIS)$/.test(codec))continue;
    if(/\.(?:m3u|pls|asx)(?:$|\?)/i.test(url))continue;
    const row=httpTrack({
      uid:station.stationuuid, title:station.name,
      artist:label([typeof station.countrycode==='string'&&/^[a-z]{2}$/i.test(station.countrycode)?regions.of(station.countrycode.toUpperCase())||station.country:station.country,
        translated(station.languagecodes||station.language,k=>/^[a-z]{2,3}$/.test(k)?languages.of(k):k==='chinese'?'中文':'')],120)||'Radio Browser',
      album:label(translated(station.tags,k=>Object.hasOwn(genres,k)?genres[k]:''),88)||'直播',duration:0,live:true,
      media:url, cover:station.favicon, quality:['直播',hls?'HLS · AAC':codec,station.bitrate>=16&&!hls?Number(station.bitrate)+' kbps':''].filter(Boolean).join(' · ')
    });
    if(!row)continue;
    // Only group exact station names from the same broadcaster and country.
    const site=urlOf(station.homepage);
    const host=site?new URL(site).hostname.replace(/^www\./,''):'';
    const name=label(station.name).normalize('NFKC').replace(/^CNR[- ]?\d+\s+(?=[\u4e00-\u9fff])/i,'').toLowerCase();
    const key=host&&name?JSON.stringify([station.countrycode,host,name]):row.uid;
    const u=new URL(row.media);
    const score=(u.protocol==='https:'?10:0)+(host&&(u.hostname===host||u.hostname.endsWith('.'+host))?4:0)+(hls?0:1);
    const entry=stations.get(key)||{...row,lines:[]};
    if(!entry.lines.some(line=>line.url===row.media))entry.lines.push({url:row.media,hls,score,quality:row.quality});
    stations.set(key,entry);
  }
  return [...stations.values()].map(({media,...entry})=>{
    entry.lines.sort((a,b)=>b.score-a.score);
    entry.lines=entry.lines.slice(0,3);
    return {...entry,quality:entry.lines[0].quality};
  }).sort((a,b)=>Number(b.lines[0].url.startsWith('https:'))-Number(a.lines[0].url.startsWith('https:'))).slice(0,40);
}
async function stationSearch(net,query,signal){
  throwIfAborted(signal);
  const local=radioPresets.matches(query);
  if(query.trim()==='精选')return {rows:local,notice:'精选电台 · 联网收听'};
  try {
    const rows=await stations(net,query,signal);
    throwIfAborted(signal);
    if(rows.length||!local.length)return {rows,notice:''};
    return {rows:local,notice:'目录暂无结果，显示匹配的精选电台'};
  }catch(error){
    throwIfAborted(signal);
    if(!local.length||noRetry(error)||![ERROR_CODES.NETWORK_ERROR,ERROR_CODES.API_CHANGED,ERROR_CODES.NOT_FOUND].includes(error.code))throw error;
    return {rows:local,notice:'目录暂时不可用，显示匹配的精选电台'};
  }
}
async function podcasts(net,query,signal) {
  const countries=/\p{Script=Han}/u.test(query)?['CN','US']:['US','CN'];
  for(const country of countries){
    const result=await net.json(parameters('https://itunes.apple.com/search',{
      term:query,country,media:'podcast',entity:'podcastEpisode',limit:36
    }),{signal,timeout:5000});
    const rows=(result.results||[]).filter(r=>r.episodeContentType!=='video'&&r.episodeUrl&&r.trackName)
      .map(r=>httpTrack({
        uid:r.trackId||r.episodeGuid||r.episodeUrl,title:r.trackName,
        artist:r.collectionName||r.artistName||'播客', album:String(r.releaseDate||'').slice(0,10),
        duration:Number(r.trackTimeMillis||0)/1000, media:r.episodeUrl,
        cover:r.artworkUrl600||r.artworkUrl160||r.artworkUrl60, quality:'播客原音',
        collection:/^\d{1,20}$/.test(String(r.collectionId))?String(r.collectionId):'',country,
        pageUrl:/^https:\/\/podcasts\.apple\.com\//.test(r.trackViewUrl||'')?r.trackViewUrl:''
      })).filter(Boolean);
    if(rows.length)return rows;
  }
  return [];
}
async function directoryFeed(net,entry,signal) {
  if(!/^\d{1,20}$/.test(entry?.collection||''))throw invalid('此节目没有可用的播客编号');
  const result=await net.json(parameters('https://itunes.apple.com/lookup',{
    id:entry.collection,country:entry.country||'CN',entity:'podcast'
  }),{signal});
  const row=result.results?.find(x=>x.feedUrl);
  if(!row)throw invalid('这个节目没有公开 RSS，可手动添加订阅地址');
  return endpoint(row.feedUrl).href;
}

async function jamendo(net,client,params,signal) {
  if(!/^[A-Za-z0-9_-]{5,96}$/.test(client||''))throw invalid('请填写个人 Jamendo Client ID');
  const result=await net.json(parameters('https://api.jamendo.com/v3.0/tracks/',{
    client_id:client,format:'json',audioformat:'mp32',...params
  }),{signal,noRedirect:true});
  if(result.headers?.status!=='success'||!Array.isArray(result.results)){
    throw new MusicError('Jamendo 未授权，请核对个人 Client ID',{code:ERROR_CODES.LOGIN_REQUIRED});
  }
  return result.results.map(t=>httpTrack({
    uid:t.id,remoteId:String(t.id),title:t.name,artist:t.artist_name,album:t.album_name,
    duration:seconds(t.duration),cover:t.image,media:t.audio,quality:'Jamendo · MP3',
    pageUrl:/^https:\/\/(?:www\.)?jamendo\.com\//.test(t.shareurl||'')?t.shareurl:''
  })).filter(Boolean);
}

module.exports={parameters,mirror,songs,audiusUrls,archive,stations,stationSearch,podcasts,directoryFeed,jamendo,audioFormat};

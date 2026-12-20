'use strict';

// Full audio files published by their hosts. Keep the original creator, licence
// and source page together. Neither a search hit nor a URL proves decodability.
const {urlOf,label}=require('./source-documents');
const {unavailable,invalid}=require('./source-transport');
const {throwIfAborted}=require('./errors');

const {openTerm:lookup}=require('../../source-catalog');
// Public page IDs, no saved media addresses. A busy search cluster can
// still leave the independent page-info service available. Recheck all fields.
const selections=new Map([
  ['chopin',[1065797,2447026,3433339,13389399,137940432,150285091]],
  ['beethoven',[57480,61547,3612108,6562417,6562501,6562532]],
  ['mozart',[57057,62178,62207,62218,585017,3475367,3475435,3475508]],
  ['bach',[1065896,1065898,1065903,1065905,1065907,1065908,1065910,1066258]],
  ['debussy',[137940834,138087882,138088555,138092509,138145132,138145645,139696772]]
]);
const creativeCommons=/^(?:cc0|public domain|cc by(?:-sa)? [1-4]\.[05](?: [a-z]{2,3})?)$/i;
const licenceNames=new Map([['pdm','Public domain'],['cc0','CC0'],['by','CC BY'],['by-sa','CC BY-SA']]);
const formats=new Map([['audio/mpeg','MP3'],['application/ogg','Ogg'],['audio/ogg','Ogg'],
  ['audio/flac','FLAC'],['audio/x-flac','FLAC'],['audio/wav','WAV'],['audio/x-wav','WAV'],
  ['audio/mp4','M4A'],['audio/webm','WebM'],['audio/opus','Opus']]);
function secure(raw,hosts) {
  const value=urlOf(raw);
  if(!value)return '';
  const url=new URL(value);
  if(url.protocol!=='https:'||url.port||!hosts.includes(url.hostname))return '';
  return value;
}
// Artist is sometimes an HTML fragment. It is never inserted as markup.
function artistText(value){
  if(typeof value!=='string')return '';
  return label(value.slice(0,5000).replace(/<[^>]{0,2048}>/g,' ').replace(/&(?:amp|nbsp|quot|#39);/g,
    k=>({'&amp;':'&','&nbsp;':' ','&quot;':'"','&#39;':"'"})[k]),180);
}
async function commons(net,query,signal){
  const term=lookup(query).replace(/[^\p{L}\p{N}\s'’-]/gu,' ').trim();
  if(!term)return {rows:[]};
  const args=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',
    gsrsearch:'filetype:audio '+term,gsrnamespace:'6',gsrlimit:'12',prop:'imageinfo',
    iiprop:'url|mime|size|extmetadata',iiextmetadatafilter:'LicenseShortName|Artist'});
  const fetchInfo=timeout=>net.json('https://commons.wikimedia.org/w/api.php?'+args,{signal,timeout,limit:1024*1024});
  const selected=selections.get(term.toLowerCase());
  let data,notice='';
  try {data=await fetchInfo(5300);}
  catch(error){
    throwIfAborted(signal);
    if(!selected||!error.retryable||error.status===429)throw error;
  }
  if(selected&&(!data||data.error?.code==='cirrussearch-too-busy-error')){
    throwIfAborted(signal);
    for(const k of ['generator','gsrsearch','gsrnamespace','gsrlimit'])args.delete(k);
    args.set('pageids',selected.join('|'));
    data=await fetchInfo(4800);
    notice='搜索繁忙，已按作品编号读取精选录音';
  }
  throwIfAborted(signal);
  if(data?.error?.code==='cirrussearch-too-busy-error')throw invalid('搜索繁忙，请稍后重试');
  if(data?.error)throw unavailable();
  const pages=data?.query?.pages;
  if(!Array.isArray(pages)){
    if(data?.batchcomplete!==undefined)return {rows:[]};
    throw unavailable();
  }
  const rows=[];
  for(const page of pages.slice().sort((a,b)=>(a?.index||0)-(b?.index||0))){
    const info=page?.imageinfo?.[0],meta=info?.extmetadata;
    const format=formats.get(info?.mime),license=label(meta?.LicenseShortName?.value,55);
    const media=secure(info?.url,['upload.wikimedia.org']);
    const pageUrl=secure(info?.descriptionurl,['commons.wikimedia.org']);
    const duration=Number(info?.duration);
    if(!format||!media||!pageUrl||!Number.isSafeInteger(page?.pageid)||page.ns!==6||
        !creativeCommons.test(license)||duration<20||!(duration<=7200))continue;
    const title=label(page.title).replace(/^File:/i,'').replace(/\.[a-z0-9]{2,5}$/i,'').replaceAll('_',' ').trim();
    const creator=artistText(meta?.Artist?.value);
    if(!title||(!creator&&/^CC BY/i.test(license)))continue;
    rows.push({uid:String(page.pageid),title,artist:creator||'Wikimedia Commons',
      album:'Wikimedia Commons · '+license,quality:format+' · 维基共享',duration,media,pageUrl});
  }
  return {rows,notice};
}
async function openverse(net,query,signal){
  const args=new URLSearchParams({q:lookup(query),category:'music',page_size:'20',license:'by,by-sa,cc0,pdm'});
  const data=await net.json('https://api.openverse.org/v1/audio/?'+args,{signal,timeout:7600,limit:1024*1024});
  throwIfAborted(signal);
  if(!Array.isArray(data?.results))throw unavailable();
  const rows=[];
  for(const entry of data.results){
    if(entry?.category!=='music'||entry.mature||entry.is_sensitive||!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(entry.id))continue;
    const name=licenceNames.get(entry.license),duration=Number(entry.duration)/1000;
    const title=label(entry.title),creator=label(entry.creator);
    const media=secure(entry.url,['prod-1.storage.jamendo.com','prod-2.storage.jamendo.com','upload.wikimedia.org']);
    if(!media||!name||!(duration>=30&&duration<=7200)||!title||!creator)continue;
    const version=/^[1-4]\.[05]$/.test(entry.license_version)?' '+entry.license_version:'';
    const license=name+version;
    rows.push({uid:entry.id,title,artist:creator,album:'Openverse · '+license,duration,
      pageUrl:'https://openverse.org/audio/'+entry.id,media,quality:'Openverse · '+license});
  }
  return {rows};
}

// Avoid spending an anonymous API request on every return to the same view.
// Store only public catalogue results in memory. No audio, server or account data.
function createOpenSearch(net){
  const recent=new Map(),providers={commons,openverse};
  return async function search(id,query,signal){
    throwIfAborted(signal);
    if(!Object.hasOwn(providers,id))throw invalid('未知的公开曲库');
    const key=id+'|'+lookup(query).toLowerCase(),hit=recent.get(key);
    if(hit&&hit.until>Date.now())return hit.result;
    const result=await providers[id](net,query,signal);
    throwIfAborted(signal);
    if(result.rows.length){
      if(recent.size>=32)recent.delete(recent.keys().next().value);
      recent.set(key,{result,until:Date.now()+180000});
    }
    return result;
  };
}
module.exports={createOpenSearch,lookup};

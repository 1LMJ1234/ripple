(function(root){
 'use strict';
 const catalog=typeof module==='object'&&module.exports?require('./source-catalog'):root.SourceCatalog;
 const SOURCE_KEYS=['local','netease','qq','kugou'];
 const MAX_RULES=20,MAX_ID=60,MAX_NAME=40,MAX_TEXT=80,MIN_LIMIT=1,MAX_LIMIT=500,DEFAULT_LIMIT=100;
 const cleanText=v=>(typeof v==='string'?v.trim():'').slice(0,MAX_TEXT);
 const contains=(haystack,needle)=>{
  if(!needle)return true;
  const hay=typeof haystack==='string'?haystack:String(haystack==null?'':haystack);
  return hay.trim().toLowerCase().includes(needle.toLowerCase());
 };
 function sourceOf(track){
  if(SOURCE_KEYS.includes(track.source))return track.source;
  // Known remote adapters are only included when the source filter is cleared.
  // Keep built-in audio and legacy local files without a catalog entry.
  const adapter=catalog?.get(track.source);
  return adapter&&!adapter.local?track.source:'local';
 }
 const limitOf=value=>Number.isInteger(value)&&value>=MIN_LIMIT&&value<=MAX_LIMIT?value:DEFAULT_LIMIT;
 function normalizeMatch(raw){
  const m=raw&&typeof raw==='object'?raw:{};
  let sources=[];
  if(Array.isArray(m.sources))for(const s of m.sources)if(SOURCE_KEYS.includes(s)&&!sources.includes(s))sources.push(s);
  return {text:cleanText(m.text),artist:cleanText(m.artist),genre:cleanText(m.genre),liked:m.liked===true,sources};
 }
 function normalizeRules(raw){
  const out=[];
  const list=Array.isArray(raw)?raw:[];
  for(const item of list){
   if(out.length>=MAX_RULES)break;
   if(!item||typeof item!=='object')continue;
   const id=typeof item.id==='string'?item.id.trim():'';
   if(!id||id.length>MAX_ID)continue;
   const name=typeof item.name==='string'?item.name.trim().slice(0,MAX_NAME):'';
   const limit=limitOf(item.limit);
   out.push({id,name:name||'未命名歌单',match:normalizeMatch(item.match),limit});
  }
  return out;
 }
 function matchesFields(track,{text,artist,genre,liked:heartsOnly,sources},liked){
  if(!track||typeof track!=='object'||Array.isArray(track))return false;
  if(text&&!contains(track.title,text)&&!contains(track.album,text))return false;
  if(artist&&!contains(track.artist,artist))return false;
  if(genre){
   const genres=Array.isArray(track.genre)?track.genre:[track.genre];
   if(!genres.some(g=>contains(g,genre)))return false;
  }
  if(heartsOnly&&!(liked?liked.has(track.id):track.liked===true))return false;
  if(sources.length&&!sources.includes(sourceOf(track)))return false;
  return true;
 }
 function matches(track,rule,liked){
  return !track?.sourceUnavailable&&matchesFields(track,normalizeMatch(rule?.match),liked);
 }
 function inspect(tracks,rule,liked){
  const result={rows:[],unavailable:false};
  if(!Array.isArray(tracks))return result;
  const limit=limitOf(rule?.limit),match=normalizeMatch(rule?.match),seen=new Set();
  for(const track of tracks){
   if(!matchesFields(track,match,liked))continue;
   // Queue slots require string IDs. Count only usable, distinct picks in library order.
   if(track.sourceUnavailable||typeof track.id!=='string'||!track.id.trim()){
    result.unavailable=true;
    continue;
   }
   if(seen.has(track.id))continue;
   seen.add(track.id);
   result.rows.push(track);
   if(result.rows.length>=limit)break;
  }
  return result;
 }
 function select(tracks,rule,liked){
  return inspect(tracks,rule,liked).rows;
 }
 const api={normalizeRules,matches,select,inspect,MAX_RULES};
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SmartPlaylistCore=api;
})(typeof window==='object'?window:globalThis);

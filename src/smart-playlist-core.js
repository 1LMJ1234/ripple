(function(root){
 'use strict';
 const SOURCE_KEYS=['local','netease','qq','kugou'];
 const MAX_RULES=20,MAX_ID=60,MAX_NAME=40,MAX_TEXT=80,MIN_LIMIT=1,MAX_LIMIT=500,DEFAULT_LIMIT=100;
 const cleanText=v=>(typeof v==='string'?v.trim():'').slice(0,MAX_TEXT);
 const contains=(haystack,needle)=>{
  if(!needle)return true;
  const hay=typeof haystack==='string'?haystack:String(haystack==null?'':haystack);
  return hay.trim().toLowerCase().includes(needle.toLowerCase());
 };
 const sourceOf=track=>(track.source==='netease'||track.source==='qq'||track.source==='kugou')?track.source:'local';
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
   const limit=Number.isInteger(item.limit)&&item.limit>=MIN_LIMIT&&item.limit<=MAX_LIMIT?item.limit:DEFAULT_LIMIT;
   out.push({id,name:name||'未命名歌单',match:normalizeMatch(item.match),limit});
  }
  return out;
 }
 function matches(track,rule,liked){
  if(!track||typeof track!=='object'||Array.isArray(track))return false;
  const m=rule&&typeof rule==='object'&&rule.match&&typeof rule.match==='object'?rule.match:{};
  const text=cleanText(m.text),artist=cleanText(m.artist),genre=cleanText(m.genre);
  const sources=Array.isArray(m.sources)?m.sources.filter(s=>SOURCE_KEYS.includes(s)):[];
  if(text&&!contains(track.title,text)&&!contains(track.album,text))return false;
  if(artist&&!contains(track.artist,artist))return false;
  if(genre){
   const genres=Array.isArray(track.genre)?track.genre:[track.genre];
   if(!genres.some(g=>contains(g,genre)))return false;
  }
  if(m.liked===true&&!(liked?liked.has(track.id):track.liked===true))return false;
  if(sources.length&&!sources.includes(sourceOf(track)))return false;
  return true;
 }
 function select(tracks,rule,liked){
  if(!Array.isArray(tracks))return [];
  const limit=rule&&typeof rule==='object'&&Number.isInteger(rule.limit)&&rule.limit>=MIN_LIMIT&&rule.limit<=MAX_LIMIT?rule.limit:DEFAULT_LIMIT;
  const out=[];
  for(const track of tracks){
   if(out.length>=limit)break;
   if(matches(track,rule,liked))out.push(track);
  }
  return out;
 }
 const api={normalizeRules,matches,select,MAX_RULES};
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SmartPlaylistCore=api;
})(typeof window==='object'?window:globalThis);

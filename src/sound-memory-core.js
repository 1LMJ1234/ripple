(function(root){
 'use strict';
 const SoundLabCore=typeof module==='object'&&module.exports?require('./sound-lab-core'):root.SoundLabCore;
 const effects=SoundLabCore.effectKeys;
 function effectSnapshot(raw){const p=SoundLabCore.normalize(raw);return Object.fromEntries(effects.map(k=>[k,p[k]]));}
 function normalize(raw){
  const names=new Set(),ids=new Set(),songs=new Set();
  const profiles=(Array.isArray(raw?.profiles)?raw.profiles:[]).filter(p=>{
   if(!p||typeof p.id!=='string'||!p.id||p.id.length>80||ids.has(p.id)||typeof p.name!=='string'||!p.name.trim()||names.has(p.name.trim().slice(0,32)))return false;
   ids.add(p.id);names.add(p.name.trim().slice(0,32));return true;
  }).slice(0,12).map(p=>({id:p.id,name:p.name.trim().slice(0,32),prefs:SoundLabCore.normalize(p.prefs)}));
  const tracks=(Array.isArray(raw?.tracks)?raw.tracks:[]).filter(t=>{
   if(!t||typeof t.id!=='string'||!t.id||t.id.length>300||songs.has(t.id))return false;songs.add(t.id);return true;
  }).slice(0,200).map(t=>({id:t.id,title:String(t.title||'未命名歌曲').slice(0,160),effects:effectSnapshot(t.effects)}));
  return {version:1,profiles,tracks};
 }
 const api={effectSnapshot,normalize};if(typeof module==='object'&&module.exports)module.exports=api;else root.SoundMemoryCore=api;
})(typeof window==='object'?window:globalThis);

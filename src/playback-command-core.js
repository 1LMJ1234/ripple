(function(root){
  'use strict';
  const actions=new Set(['toggle','play','pause','resume','next','prev','volume','seek','mute']);
  const selectionKey=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(value);
  function normalize(raw){
    const action=typeof raw==='string'?raw:raw&&typeof raw==='object'&&!Array.isArray(raw)?raw.action:'';
    if(!actions.has(action))return null;
    if(action==='mute')return typeof raw.value==='boolean'?{action,value:raw.value}:null;
    if(action==='volume'||action==='seek'){
      if(typeof raw.value!=='number'||!Number.isFinite(raw.value))return null;
      const value=Math.max(0,Math.min(action==='volume'?100:604800,raw.value));
      if(action==='seek'&&raw.selection!==undefined){
        if(!selectionKey(raw.selection))return null;
        return {action,value,selection:raw.selection};
      }
      return {action,value};
    }
    return{action};
  }
  function canSeek(command,snapshot){
    return !!(snapshot&&snapshot.duration>0&&selectionKey(command?.selection)&&command.selection===snapshot.selection);
  }
  const api={normalize,selectionKey,canSeek};if(typeof module==='object'&&module.exports)module.exports=api;else root.PlaybackCommandCore=api;
})(typeof window==='object'?window:globalThis);

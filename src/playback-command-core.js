(function(root){
  'use strict';
  const actions=new Set(['toggle','play','pause','resume','next','prev','volume','seek','mute']);
  function normalize(raw){
    const action=typeof raw==='string'?raw:raw&&typeof raw==='object'&&!Array.isArray(raw)?raw.action:'';
    if(!actions.has(action))return null;
    if(action==='mute')return typeof raw.value==='boolean'?{action,value:raw.value}:null;
    if(action==='volume'||action==='seek'){
      if(typeof raw.value!=='number'||!Number.isFinite(raw.value))return null;
      return{action,value:Math.max(0,Math.min(action==='volume'?100:604800,raw.value))};
    }
    return{action};
  }
  const api={normalize};if(typeof module==='object'&&module.exports)module.exports=api;else root.PlaybackCommandCore=api;
})(typeof window==='object'?window:globalThis);

(function(root){
  'use strict';
  const MAX=5000,INITIAL=120,BATCH=60;
  const count=(value,max)=>Number.isFinite(value)?Math.max(0,Math.min(max,Math.floor(value))):0;
  function page(total,shown=0){
    total=count(total,MAX);const start=count(shown,total),end=Math.min(total,start+(start?BATCH:INITIAL));
    return{start,end,total,remaining:total-end};
  }
  const api={MAX,INITIAL,BATCH,page};if(typeof module==='object'&&module.exports)module.exports=api;else root.ListBatchCore=api;
})(typeof window==='object'?window:globalThis);

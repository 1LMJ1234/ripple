(function(root){
  'use strict';
  const tabs=Object.freeze(['audio','visual','listening','tools','account']);
  function tab(value){return value==='interface'?'tools':value==='environment'?'visual':tabs.includes(value)?value:'audio';}
  function destination(value){
    if(typeof value!=='string'||value.length>200)return '';
    const i=value.indexOf(':');if(i<1)return '';
    const selector=value.slice(i+1);let group=tab(value.slice(0,i));
    if(['#listeningTools'].includes(selector))group='audio';
    if(selector==='.lyric-layout-setting')group='listening';
    if(selector==='.material-layout-setting')group='visual';
    return group+':'+selector;
  }
  function announcement(current,seen){
    const parse=v=>typeof v==='string'&&/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v)?v.split('.').map(Number):null;
    const a=parse(current),b=parse(seen);if(!a)return '';
    if(!b)return 'welcome';
    for(let i=0;i<3;i++){if(a[i]>b[i])return 'update';if(a[i]<b[i])return '';}
    return '';
  }
  function stagger(count){return Number.isInteger(count)&&count>0&&count<=60?Array.from({length:count},(_,i)=>Math.min(240,i*15)):[];}
  const api={tabs,tab,destination,announcement,stagger};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.NavCore=api;
})(typeof window==='object'?window:globalThis);

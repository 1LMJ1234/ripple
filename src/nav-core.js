(function(root){
  'use strict';
  const groups=Object.freeze({audio:'声音与设备',listening:'歌词与舞台',visual:'场景与外观',playback:'播放与曲库',account:'账号与隐私',tools:'系统与性能'});
  const tabs=Object.freeze(Object.keys(groups));
  const moved=Object.freeze({
    '#listeningTools':'playback','.advanced-audio-setting':'playback','.storage-layout-setting':'playback',
    '.advanced-track-setting':'playback','.desktop-lyrics-setting':'listening','.lyric-layout-setting':'listening',
    '#captionSettings':'listening','.material-layout-setting':'visual','.experience-settings':'visual',
    '#privateListening':'account','.privacy-shortcut-setting':'account'
  });
  function tab(value){return value==='interface'?'tools':value==='environment'?'visual':tabs.includes(value)?value:'audio';}
  function destination(value){
    if(typeof value!=='string'||value.length>200)return '';
    const i=value.indexOf(':');if(i<1)return '';
    const selector=value.slice(i+1);let group=tab(value.slice(0,i));
    if(Object.hasOwn(moved,selector))group=moved[selector];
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
  const api={tabs,groups,tab,destination,announcement,stagger};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.NavCore=api;
})(typeof window==='object'?window:globalThis);

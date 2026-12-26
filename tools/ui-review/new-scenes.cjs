'use strict';
module.exports=async({test,e,go,runJS,wait,out,theme,snap,report})=>{
 const fs=require('node:fs'),path=require('node:path');
 const ids=['piano_action','tide_reef','signal_valley','silk_veil'];
 await theme('dark','liquid');
 await go('stage');await wait(480);
 await runJS(()=>{
  const text='顺着夜色漂向对岸';
  const words=Array.from(text,(text,i)=>({text,startTime:i*.61,endTime:(i+1)*.61}));
  setLyrics([{text,t:0,words},{text:'天亮之前再说晚安',t:5.4}]);state.lyricTrans=false;
  MusicSpace.seek(2.2);state.autoHide=false;document.body.classList.add('focus-hide');
 });
 for(const id of ids){
  await runJS(id=>{ListeningStudio.set('stageStyle',id);document.body.classList.add('focus-hide')},id);
  await wait(810);await snap(id,65);
  const result=await runJS(id=>{
    const live=document.querySelector('#performanceStage .feature-stage[data-feature="'+id+'"] canvas');
    const r=live.getBoundingClientRect();
    const host=document.createElement('div');
    host.style.cssText='position:fixed;width:720px;height:420px;left:-9999px;top:0;pointer-events:none';
    document.body.append(host);
    const brush=FeatureStage.create();
    try{
      const draw=(time,reduced=false)=>brush.render(host,id,{lines:[],index:-1,time,section:'interlude',generation:1},{reduced,score:{bass:.32,voice:.54,air:.32},quality:2});
      const canvas=()=>host.querySelector('canvas');
      draw(2.23);const url=canvas().toDataURL('image/jpeg',.90);
      const at=performance.now();for(let j=0;j<30;j++)draw(10+j/15);
      const avg=(performance.now()-at)/30;
      const changed=url!==canvas().toDataURL('image/jpeg',.90);
      draw(5,true);const read=()=>canvas().getContext('2d').getImageData(0,0,canvas().width,canvas().height).data;
      read();draw(5,true);read();draw(5,true);const still=read();
      draw(7,true);const now=read();let peak=0,mae=0,diffs=0;
      for(let i=0;i<still.length;i++){const d=Math.abs(now[i]-still[i]);peak=Math.max(peak,d);mae+=d;if(d>3)diffs++}
      mae/=still.length;const calm=mae<.1&&diffs<still.length*.002;
      return {url,changed,avg,calm,peak,mae,diffs,full:Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2&&r.left===0&&r.top===0};
    }finally{brush.destroy();host.remove()}
  },id);
  const {url,...data}=result;
  console.log(id,JSON.stringify(data));
  fs.writeFileSync(path.join(out,id+'.jpg'),Buffer.from(url.split(',')[1],'base64'));
  test(id+' media time movement',data.changed);
  test(id+' reduced motion still',data.calm);
  test(id+' edge to edge',data.full);
 }
};

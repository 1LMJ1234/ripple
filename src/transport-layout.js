/* A single fit calculation drives the real bar and the edit preview. Only
   choices of position are stored. Shrinking a window never mutates them. */
((root,factory)=>{
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.TransportLayout=api;
})(typeof window==='object'?window:globalThis,()=>{
  'use strict';
  const names={likeButton:'喜欢',queueButton:'播放队列',playMode:'播放模式',listeningToolsButton:'A/B 循环',
    previous:'上一首',next:'下一首',volumeGroup:'音量',noiseQuick:'白噪音',transportFx:'均衡器',
    playbackRate:'倍速',sleepTimer:'定时关闭',duetPin:'固定控件',recommendPlay:'推荐播放'};
  const defaults={left:['likeButton','queueButton','playMode','listeningToolsButton','duetPin','previous'],
    right:['next','volumeGroup','noiseQuick','transportFx','playbackRate','sleepTimer'],more:['recommendPlay']};
  const areas=['left','right','more'];
  function normalize(prefs){
    const result={left:[],right:[],more:[]},seen=new Set();
    function take(area,values){
      if(!Array.isArray(values))return;
      for(const id of values)if(typeof id==='string'&&Object.hasOwn(names,id)&&!seen.has(id)){
        seen.add(id);result[area].push(id);
      }
    }
    for(const area of areas)take(area,prefs?.[area]);
    for(const area of areas)take(area,defaults[area]);
    return result;
  }
  function move(order,name,to,at){
    if(!areas.includes(to)||!Object.hasOwn(names,name))return order;
    const next=normalize(order);
    for(const area of areas)next[area]=next[area].filter(key=>key!==name);
    next[to].splice(Math.max(0,Math.min(next[to].length,at)),0,name);
    return next;
  }
  function fit(order,width,play,queued=false,density='comfortable'){
    const compact=density==='compact';
    const small=width<850,roomy=width>=(compact?905:970);
    const unit=small||compact?36:40,gap=compact?(small?1:3):small?3:7;
    const centre=compact?(small?7:10):small?10:14;
    const volume=small?122:compact?138:156,more=roomy?83:unit;
    const sizes={volumeGroup:volume,queueButton:roomy?(queued?110:82):queued?unit+34:unit,recommendPlay:80};
    const limit=Math.max(0,(width-play)/2-centre);
    const side=(items,budget)=>{
      const keep=new Set();
      // Give the transport pair priority, then fit in the user's order.
      const rank=id=>id==='previous'||id==='next'?0:id==='volumeGroup'?1:2;
      for(const id of [...items].sort((a,b)=>rank(a)-rank(b))){
        const size=(sizes[id]||unit)+(keep.size?gap:0);
        if(size<=budget){keep.add(id);budget-=size;}
      }
      return items.filter(id=>keep.has(id));
    };
    const left=side(order.left,limit),right=side(order.right,limit-more-gap);
    const folded=[...order.left,...order.right,...order.more].filter(id=>!left.includes(id)&&!right.includes(id));
    return {left,right,more:folded,small,roomy,unit,gap,centre,volume,moreWidth:more,queueWidth:sizes.queueButton};
  }
  return {names,normalize,move,fit};
});

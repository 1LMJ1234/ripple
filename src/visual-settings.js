/* The main editor and the playback sheet are independent views of these values. */
((root,factory)=>{
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.VisualSettings=api;
})(typeof window==='object'?window:globalThis,()=>{
  'use strict';
  const materials={default:'普通',frosted:'毛玻璃',liquid:'液态玻璃'};
  const levels={
    soft:{label:'轻盈',strength:66},
    balanced:{label:'平衡',strength:100},
    deep:{label:'浓郁',strength:136}
  };
  const spec={
    intensity:{label:'光效强度',min:0,max:100,initial:78},
    response:{label:'响应速度',min:10,max:100,initial:68},
    glow:{label:'辉光强度',min:0,max:100,initial:60},
    musicGlow:{label:'随乐变化',min:0,max:150,initial:100,step:5,storage:'music-glow'},
    density:{label:'粒子密度',min:30,max:160,initial:100},
    hue:{label:'色相偏移',min:0,max:360,initial:0,unit:'°'},
    matStrength:{label:'材质强度',min:30,max:150,initial:100,storage:'material-strength'}
  };
  const keyFor=k=>'ripple-'+(spec[k]?.storage||k);
  const level=n=>n<84?'soft':n>117?'deep':'balanced';
  const material=m=>Object.hasOwn(materials,m)?m:'default';
  function initial(storage,readNumber){
    const values={};
    for(const [key,opt] of Object.entries(spec))values[key]=readNumber(keyFor(key),opt.initial,opt.min,opt.max);
    const saved=storage.getItem('ripple-material-level');
    values.materialLevel=Object.hasOwn(levels,saved)?saved:level(values.matStrength);
    values.material=material(storage.getItem('ripple-material'));
    return values;
  }
  function create(state,storage,edits,paint){
    const subscribers=new Set();
    function sync(key){
      paint(key,state[key]);
      for(const fn of subscribers)fn(key,state[key]);
    }
    function write(key,value){
      state[key]=value;
      if(key==='matStrength')state.materialLevel=level(value);
      try{
        storage.setItem(keyFor(key),String(value));
        if(key==='matStrength')storage.setItem('ripple-material-level',state.materialLevel);
      }catch{/* In-memory changes remain usable in a read-only profile. */}
      sync(key);
    }
    function set(key,value,final=true){
      if(key==='material')value=material(value);
      else{
        if(!Object.hasOwn(spec,key)||!Number.isFinite(value))return;
        const {min,max,step=1}=spec[key];
        value=Math.max(min,Math.min(max,min+Math.round((value-min)/step)*step));
      }
      edits.apply('visual.'+key,()=>state[key],n=>write(key,n),value,
        {final,label:spec[key]?.label||'界面材质'});
    }
    return {set,read:key=>state[key],subscribe(fn){subscribers.add(fn);return ()=>subscribers.delete(fn)},
      refresh(){for(const k of Object.keys(spec))sync(k);sync('material')}};
  }
  return {initial,create,materials,levels,spec,material};
});

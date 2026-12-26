/* The EQ stays global. Device profiles are owned by SoundLab. Each view
   subscribes to the same ten values and can be removed without losing them. */
((root,factory)=>{
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.EqualizerCore=api;
})(typeof window==='object'?window:globalThis,()=>{
  'use strict';
  const presets = {
    flat: { label: '平直', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    bass: { label: '低频', gains: [5, 7, 6, 4, 2, 0, -1, -1, 0, 0] },
    vocal: { label: '人声', gains: [-3, -2, -1, 0, 2, 3, 5, 4, 2, 0] },
    bright: { label: '明亮', gains: [-2, -1, 0, 0, 1, 2, 3, 4.5, 6, 5] },
    warm: { label: '温暖', gains: [3, 4, 3, 2, 1, 0, -1, -2, -3, -3] },
    pop: { label: '流行', gains: [-1, 1, 3, 3, 1, -1, 1, 3, 4, 2] },
    rock: { label: '摇滚', gains: [4, 5, 3, 1, -1, -2, 1, 3, 4, 4] },
    electronic: { label: '电子', gains: [5, 6, 4, 1, -1, 0, 1, 3, 5, 6] },
    classical: { label: '古典', gains: [2, 2, 1, 0, -1, -1, 0, 2, 3, 3] },
    jazz: { label: '爵士', gains: [3, 3, 2, 1, -1, 0, 2, 3, 3, 2] },
    sleep: { label: '深夜', gains: [2, 2, 1, 0, -1, -2, -3, -5, -7, -9] },
    custom: { label: '自定', gains: null }
  };
  const valid=name=>Object.hasOwn(presets,name);
  const clip=n=>Math.max(-12,Math.min(12,Number(n)||0));
  function migrate(gains){
    if(!Array.isArray(gains))return [...presets.flat.gains];
    if(gains.length===10)return gains.map(clip);
    if(gains.length!==6)return [...presets.flat.gains];
    const [low,bass,lowMid,mid,presence,air]=gains.map(clip);
    return [low,(low+bass)/2,bass,(bass+lowMid)/2,lowMid,mid,(mid+presence)/2,presence,(presence+air)/2,air];
  }
  const same=(a,b)=>a.preset===b.preset&&a.gains.every((g,i)=>g===b.gains[i]);
  function create(state,storage,edits,processGains){
    const listeners=new Set();
    const legacy=state.eqGains?.length===6;
    state.eqGains=migrate(state.eqGains);
    if(!valid(state.eqPreset))state.eqPreset='custom';
    const snapshot=()=>({preset:state.eqPreset,gains:[...state.eqGains]});
    function persist(){
      if(state.sleepModeActive)return;
      storage.setItem('ripple-eq-preset',state.eqPreset);
      storage.setItem('ripple-eq-gains',JSON.stringify(state.eqGains));
    }
    if(legacy)persist();
    let fine=false;
    try{fine=storage.getItem('ripple-eq-fine')==='true'}catch{}
    function publish(){const next=snapshot();for(const fn of listeners)fn(next,fine)}
    function subscribe(fn){listeners.add(fn);fn(snapshot(),fine);return ()=>listeners.delete(fn)}
    function setFine(value){
      fine=!!value;
      try{storage.setItem('ripple-eq-fine',JSON.stringify(fine))}catch{}
      publish();
    }
    // Undo is data-only. A drag can touch multiple frames. Comparing the
    // serialized ten gains also handles a journey back to the same value.
    const read=()=>JSON.stringify(snapshot());
    function write(json){
      const {preset,gains}=JSON.parse(json);
      state.eqPreset=preset;state.eqGains=gains;
      persist();processGains();publish();
    }
    function restore(saved,{record=true,final=true,label='均衡器'}={}){
      if(!Array.isArray(saved?.gains)||saved.gains.length!==10)return false;
      const value=JSON.stringify({preset:valid(saved.preset)?saved.preset:'custom',gains:saved.gains.map(clip)});
      if(!record||state.sleepModeActive){
        edits.finish();
        if(value!==read())write(value);
      }else edits.apply('eq.global',read,write,value,{final,label});
      return true;
    }
    function select(preset,options){
      if(!valid(preset))return false;
      return restore({preset,gains:presets[preset].gains||state.eqGains},options);
    }
    function band(index,value,final=true){
      if(!Number.isInteger(index)||index<0||index>=10||!Number.isFinite(Number(value)))return false;
      const gains=[...state.eqGains];gains[index]=Math.round(clip(value)*2)/2;
      if(gains[index]===state.eqGains[index]){if(final)edits.finish();return true;}
      return restore({preset:'custom',gains},{label:'均衡器增益',final});
    }
    return {subscribe,select,restore,band,snapshot,finish:edits.finish,publish,setFine,get fine(){return fine}};
  }
  return {presets,migrate,same,create};
});

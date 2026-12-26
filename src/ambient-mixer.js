/* The selected layers share master volume and peak protection with music.
   They bypass song analytics, song EQ and room comparison stimuli. */
window.AmbientMixer=(()=>{
  'use strict';
  const A=AmbientCore,key='ripple-ambient-v1',shelf='ripple-ambient-saved-v1';
  const cache=new Map(),playing=new Map(),pending=new Map();
  let settings,library,worker,master,restoreMix,revision=0,loading=false,paused,seed=Date.now();
  function read(item) {try{return JSON.parse(localStorage.getItem(item));}catch{return null;}}
  function write(item,value) {try {localStorage.setItem(item,JSON.stringify(value));return true;}catch{toast('无法保存环境声，请检查可用空间');return false;}}
  function init() {
    if(settings)return;
    state.noiseMode=state.noiseMode==='solo'?'solo':'mix';
    settings=A.normalize(read(key),state.noisePreset,state.noiseVolume);
    library=A.saved(read(shelf));
    reflect(false);
  }
  function reflect(persist=true) {
    state.noisePreset=settings.layers[0].id;
    state.noiseVolume=settings.levels[state.noiseMode];
    if(persist&&!state.sleepModeActive&&!restoreMix&&write(key,settings)) {
      // Keep the classic keys for exports and existing single-sound profiles.
      try {
        localStorage.setItem('ripple-noise-mode',state.noiseMode);
        localStorage.setItem('ripple-noise-preset',state.noisePreset);
        localStorage.setItem('ripple-noise-volume',String(state.noiseVolume));
      } catch {}
    }
  }
  const snapshot=()=>{init();return A.normalize(settings);};
  const saved=()=>{init();return A.saved(library);};
  const update=()=>window.NoiseControls?.refresh();
  function store(rows) {
    const records=A.saved(rows);
    if(!write(shelf,records))return;
    library=records;update();
  }
  function clearWorker(){
    worker?.terminate();worker=null;
    for(const task of pending.values()){clearTimeout(task.timer);task.reject(Error('cancelled'));}
    pending.clear();
  }
  function prepare(id) {
    if(cache.has(id)){
      const data=cache.get(id);cache.delete(id);cache.set(id,data);return data;
    }
    if(pending.has(id))return pending.get(id).promise;
    if(!worker){
      worker=new Worker('ambient-worker.js');
      worker.onerror=clearWorker;
      worker.onmessage=({data})=>{
        const task=pending.get(data.id);
        if(!task)return;
        clearTimeout(task.timer);pending.delete(data.id);
        try {
          if(data.error||!data.channels?.length)throw Error('unavailable');
          const buffer=state.audioContext.createBuffer(2,data.frames,data.rate);
          data.channels.forEach((samples,ch)=>buffer.copyToChannel(samples,ch));
          cache.set(data.id,buffer);
          let bytes=0;for(const b of cache.values())bytes+=b.length*8;
          while(bytes>24*1024*1024&&cache.size>1) {
            const [first,b]=cache.entries().next().value;
            bytes-=b.length*8;cache.delete(first);
          }
          task.resolve(buffer);
        }catch(error){task.reject(error);}
      };
    }
    let task;
    const promise=new Promise((resolve,reject)=>{task={resolve,reject,timer:setTimeout(clearWorker,14000)};});
    pending.set(id,{...task,promise});
    worker.postMessage({id,seed:++seed});
    return promise;
  }
  function attach(layer,buffer) {
    const ctx=state.audioContext;
    const source=ctx.createBufferSource(),tone=ctx.createBiquadFilter(),gain=ctx.createGain();
    source.buffer=buffer;source.loop=true;
    tone.type='lowpass';tone.frequency.value=Math.min(ctx.sampleRate*.45,A.cutoff[layer.id]);tone.Q.value=.28;
    gain.gain.value=0;
    const lfo=ctx.createOscillator(),motion=ctx.createGain(),depth=ctx.createGain();
    lfo.frequency.value=1/(5.3+(A.order.indexOf(layer.id)*.79)%9.8);
    depth.gain.value=0;motion.gain.value=1;
    lfo.connect(depth).connect(motion.gain);
    source.connect(tone).connect(motion).connect(gain).connect(master);
    source.start();lfo.start();
    playing.set(layer.id,{source,lfo,tone,motion,gain,depth});
  }
  function retire(id,immediate=false){
    const group=playing.get(id);
    if(!group)return;
    playing.delete(id);
    const ctx=state.audioContext,when=ctx.currentTime;
    const {source,lfo,gain}=group;
    source.onended=()=>{for(const node of Object.values(group))node.disconnect();};
    gain.gain.cancelScheduledValues(when);gain.gain.setTargetAtTime(0,when,.026);
    source.stop(when+(immediate?0:.16));lfo.stop(when+(immediate?0:.16));
    if(immediate)gain.disconnect();
  }
  function tune() {
    if(!master)return;
    const now=state.audioContext.currentTime;
    // Count muted layers too. Muting a layer never lifts another one.
    const amplitude=settings.layers.map(l=>(l.volume/100)**1.25);
    const headroom=Math.max(1,Math.hypot(...amplitude)/1.25);
    master.gain.setTargetAtTime((state.noiseVolume/100)**1.35*.48/headroom,now,.026);
    settings.layers.forEach((layer,i)=>{
      const voice=playing.get(layer.id);
      if(!voice)return;
      voice.gain.gain.setTargetAtTime(layer.muted?0:amplitude[i],now,.04);
      voice.depth.gain.setTargetAtTime(layer.swell*.0045,now,.21);
      voice.motion.gain.setTargetAtTime(1-layer.swell*.0045,now,.21);
    });
  }
  function pauseSong() {
    if(!state.playbackWanted)return;
    setPlaybackIntent(false);audio.pause();state.playbackEngine?.pauseBuffers();
    paused={song:state.trackSelectionGeneration,intent:state.playbackIntentGeneration};
    state.noiseResumeTrack=true;
  }
  function forgetSong() {paused=null;state.noiseResumeTrack=false;}
  function resumeSong() {
    const resume=paused&&state.noiseResumeTrack&&state.current>=0&&paused.song===state.trackSelectionGeneration&&
      paused.intent===state.playbackIntentGeneration&&audio.paused&&!audio.ended;
    forgetSong();
    if(resume){setPlaybackIntent(true,{clearRecovery:true});void playAudio();}
  }
  async function play() {
    const current=++revision;
    init();loading=true;
    const first=!state.noiseEnabled;
    state.noiseEnabled=true;update();
    try{
      ensureAudioAnalysis();
      const ctx=state.audioContext;
      if(ctx.state==='suspended')await ctx.resume();
      if(current!==revision)return;
      if(!master){
        master=ctx.createGain();master.gain.value=0;
        master.connect(ListeningTimer.ambientOutput());
      }
      const wanted=settings.layers.filter(l=>!playing.has(l.id));
      const ready=await Promise.all(wanted.map(l=>prepare(l.id)));
      if(current!==revision)return;
      if(state.noiseMode==='solo')pauseSong();
      for(const id of playing.keys())if(!settings.layers.some(l=>l.id===id))retire(id);
      wanted.forEach((layer,i)=>attach(layer,ready[i]));
      tune();loading=false;document.body.classList.add('noise-active');update();
      if(first)toast((settings.layers.length>1?settings.layers.length+' 层环境声':A.names[state.noisePreset])+
        (state.noiseMode==='solo'?' · 独立放松':' · 叠加音乐'));
    }catch{
      if(current===revision){stop(true);toast('环境声生成失败，请重新开启');}
    }
  }
  function restoreOnStop(mix,mode) {
    restoreMix ||= {mix:A.normalize(mix),mode};
  }
  function stop(resume=false,immediate=false) {
    ++revision;loading=false;
    for(const id of playing.keys())retire(id,immediate);
    clearWorker();state.noiseEnabled=false;
    document.body.classList.remove('noise-active');
    if(restoreMix){
      settings=restoreMix.mix;state.noiseMode=restoreMix.mode;
      restoreMix=null;reflect(false);
    }
    if(resume)resumeSong();else forgetSong();
    update();
  }
  function apply(value){
    init();
    const before=settings.layers.map(l=>l.id).join('|');
    settings=A.normalize(value);
    reflect();
    if(state.noiseEnabled&&before!==settings.layers.map(l=>l.id).join('|'))void play();
    else {tune();update();}
  }
  function preset(id) {
    const value=snapshot();
    value.layers=[A.item(A.valid(id)?id:'pink')];
    apply(value);
  }
  function setMode(mode,manualPlay=false) {
    init();
    mode=mode==='solo'?'solo':'mix';
    if(manualPlay)forgetSong();
    if(mode===state.noiseMode)return;
    state.noiseMode=mode;reflect();tune();
    if(state.noiseEnabled){
      if(mode==='solo')pauseSong();else if(!manualPlay)resumeSong();
    }
    update();
  }
  function volume(value,mode=state.noiseMode) {
    const copy=snapshot();copy.levels[mode]=Number(value)||0;apply(copy);
  }
  function inspect(){return {loading,active:[...playing.keys()],pending:[...pending.keys()],enabled:state.noiseEnabled,
    levels:snapshot().levels,voices:[...playing.values()].map(v=>({level:v.gain.gain.value,depth:v.depth.gain.value}))};}
  window.addEventListener('pagehide',()=>{clearWorker();cache.clear();});
  return {init,snapshot,saved,store,play,stop,apply,preset,setMode,volume,forgetSong,restoreOnStop,inspect};
})();

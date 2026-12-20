/* A short original felt-key attack with a quiet, slightly inharmonic glass tail. */
(() => {
  'use strict';
  let voice=null,started=0,played=false;
  const changed=()=>window.dispatchEvent(new Event('ripple:chime'));
  function stop(){
    if(!voice)return;
    const {context,bus,deadline}=voice;
    voice=null;clearTimeout(deadline);
    bus.gain.setTargetAtTime(0,context.currentTime,.009);
    setTimeout(()=>context.close().catch(()=>{}),55);
    changed();
  }
  function sync(){
    if(!voice)return;
    if(state.muted||state.volume<=0||!audio.paused)return stop();
    voice.bus.gain.setTargetAtTime(state.volume/100,voice.context.currentTime,.012);
  }
  function score(context,bus){
    const start=context.currentTime+.008;
    for(const [hz,delay,strength,position] of [[293.665,0,.081,-.18],[440,.075,.059,.21],[659.255,.165,.043,.08]]){
      const pan=context.createStereoPanner();
      pan.pan.value=position;pan.connect(bus);
      for(const [ratio,level,life] of [[1,1,.69],[2.003,.21,.37],[3.009,.072,.16]]){
        const tone=context.createOscillator(),env=context.createGain();
        const t=start+delay;
        tone.frequency.value=hz*ratio;
        env.gain.setValueAtTime(0,t);
        env.gain.linearRampToValueAtTime(strength*level,t+.016);
        env.gain.exponentialRampToValueAtTime(strength*level*.27,t+life*.36);
        env.gain.exponentialRampToValueAtTime(.00001,t+life);
        tone.connect(env).connect(pan);
        tone.start(t);tone.stop(t+life+.005);
      }
    }
  }
  function play(preview=false){
    if(!preview&&played)return;
    if(!preview)played=true;
    stop();
    if(document.hidden||state.muted||state.volume<=0||!audio.paused||!window.AudioContext)return;
    let context;
    try{
      context=new AudioContext();
      const bus=context.createGain();
      voice={context,bus,deadline:setTimeout(stop,1100)};
      bus.gain.value=state.volume/100;
      bus.connect(context.destination);
      const begin=()=>{
        if(voice?.context!==context)return;
        if(document.hidden||state.muted||state.volume<=0||!audio.paused)return stop();
        score(context,bus);started++;
      };
      if(context.state==='running')begin();
      else context.resume().then(begin).catch(()=>{if(voice?.context===context)stop();});
      if(voice)changed();
    }catch{
      if(voice)stop();
      else context?.close().catch(()=>{});
    }
    return voice?.context===context&&!!voice;
  }
  document.addEventListener('play',sync,true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.EntryChime={play,stop,sync,inspect:()=>({started,active:!!voice})};
})();

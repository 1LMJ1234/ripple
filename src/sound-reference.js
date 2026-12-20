/* A temporary comparison source, never a second playlist item. */
window.SoundReference=(()=>{
  'use strict';
  let session=null,control=null,paint=null;
  function label(){
    const active=!!session,t=active?Math.min(1,session.player.currentTime/54):0;
    control.setAttribute('aria-pressed',String(active));
    control.querySelector('span').textContent=active?'结束试听':'试听样曲';
    control.style.setProperty('--audition-progress',(t*100).toFixed(2)+'%');
    control.title=active?'结束试听，回到原曲':'用当前调音试听《潮光手记》，不改变队列';
  }
  function stop(resume=true){
    const current=session;
    if(!current)return;
    session=null;
    const {player,source,gain}=current;
    current.abort.abort();
    const now=state.audioContext.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0,now,.006);
    setTimeout(()=>{
      player.pause();
      player.removeAttribute('src');
      player.load();
      source.disconnect();
      gain.disconnect();
    },38);
    label();paint();
    if(resume&&current.resume&&state.trackSelectionGeneration===current.selection
      &&state.tracks[state.current]?.id===current.id&&state.playbackIntentGeneration===current.intent
      &&!state.playbackWanted&&audio.paused&&!audio.ended){
      setPlaybackIntent(true,{clearRecovery:true});
      void playAudio();
    }
  }
  async function start(){
    if(session)return stop();
    if(state.activeStreamOperationId||state.autoAdvanceSession&&audio.paused)return SoundMemoryUI.notice('当前正在切换歌曲，请稍后重试。');
    if(state.muted||state.volume===0)return SoundMemoryUI.notice('当前已静音，请先调高播放器音量。');
    const context=state.audioContext;
    const player=new Audio();
    const source=context.createMediaElementSource(player);
    const gain=context.createGain();
    gain.gain.value=0;
    source.connect(gain);gain.connect(state.fxBusIn);
    const resume=!audio.paused&&!audio.ended&&!!state.tracks[state.current];
    if(resume){setPlaybackIntent(false);audio.pause();}
    const abort=new AbortController();
    const current=session={player,source,gain,resume,abort,id:state.tracks[state.current]?.id,
      selection:state.trackSelectionGeneration,intent:state.playbackIntentGeneration};
    const hooks={signal:abort.signal};
    const failed=()=>{
      if(current!==session)return;
      stop();
      SoundMemoryUI.notice('试听文件无法播放，请检查程序文件是否完整。');
    };
    audio.addEventListener('play',()=>stop(false),hooks);
    player.addEventListener('ended',()=>stop(),hooks);
    player.addEventListener('error',failed,hooks);
    player.addEventListener('timeupdate',label,hooks);
    player.addEventListener('playing',()=>{gain.gain.setTargetAtTime(.82,context.currentTime,.018);paint();},hooks);
    label();
    try{
      await context.resume();
      if(session!==current)return;
      player.src='assets/audio/tidal-notes.flac';
      await player.play();
      if(current===session)paint();
    }catch{failed();}
  }
  function init(button,redraw){
    if(control)return;
    control=button;
    paint=redraw;
    control.addEventListener('click',()=>void start());
    window.addEventListener('pagehide',()=>stop(false));
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
    label();
  }
  return {init,stop,active:()=>!!session,elapsed:()=>session?.player.currentTime||0};
})();

/* Radio is unbounded. Replace the seek affordance with a short, in-memory
   level history sampled from the active analyser. Never a synthetic timeline. */
(() => {
  'use strict';
  const signals=['liveSignal','miniSignal'].map(id=>{
    const canvas=document.getElementById(id);
    const ctx=canvas.getContext('2d');
    const item={canvas,ctx,width:0,height:0};
    const bounds=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      item.width=width;item.height=height;
      const dpr=Math.min(devicePixelRatio,2);
      canvas.width=Math.max(1,Math.round(width*dpr));
      canvas.height=Math.max(1,Math.round(height*dpr));
      ctx.setTransform(dpr,0,0,dpr,0,0);
      dirty=true;
    });
    bounds.observe(canvas);
    return item;
  });
  const history=new Float32Array(256),samples=new Float32Array(2048);
  const [band,clock,station,actions,back,forward,remaining]=['airBand','airClock','airStatus','episodeActions','episodeBack','episodeForward','episodeRemaining']
    .map(id=>document.getElementById(id));
  let episode=false,clockAt=-1;
  const media=document.getElementById('audio'),browse=document.getElementById('airBrowse');
  const times=['duration','miniDuration'].map(id=>document.getElementById(id));
  let quiet=false,lowSeconds=0,stamp=null;
  const caption=()=>quiet?'无声':'直播';
  const quietHint='直播已连接，连续 12 秒几乎没有声音。可等待信号恢复或换台。';
  function level(){
    state.analyser.getFloatTimeDomainData(samples);
    let sum=0;
    for(let i=0;i<samples.length;i++)sum+=samples[i]*samples[i];
    return Math.sqrt(sum/samples.length);
  }
  function indicate(low){
    if(quiet===low)return;
    quiet=low;clockAt=-1;
    document.body.classList.toggle('stream-quiet',low);
    band.dataset.quiet=String(low);
    if(!low&&browse===document.activeElement)document.getElementById('play').focus({preventScroll:true});
    browse.hidden=!low;
    for(const node of times){
      if(current()?.live)node.textContent=caption();
      if(low)node.title=quietHint;
      else node.removeAttribute('title');
    }
    stationTime();
  }
  function clearReading(){
    stamp=null;lowSeconds=0;indicate(false);
  }
  // Read upstream of master mute, on media updates rather than animation
  // frames. Neither a stalled clock nor background throttling counts as silence.
  function observe(){
    if(!stream)return;
    if(!state.playing||media.paused||media.seeking||media.readyState<2||
        !state.analyser||state.audioContext?.state!=='running'||stream!==current()?.id){
      clearReading();return;
    }
    const at=media.currentTime,elapsed=stamp===null?0:at-stamp;
    stamp=at;
    if(!Number.isFinite(elapsed)||elapsed<0||elapsed>1.5){
      lowSeconds=0;indicate(false);return;
    }
    // Enter around -78 dBFS, leave around -70 dBFS. This is only a status
    // hint. Never change playback, DSP, user volume or the listening queue.
    if(level()>(quiet?.000316:.000126)){
      lowSeconds=0;indicate(false);
    }else{
      lowSeconds=Math.min(12,lowSeconds+elapsed);
      if(lowSeconds>=12)indicate(true);
    }
  }
  media.addEventListener('timeupdate',observe);
  for(const name of ['pause','waiting','emptied','seeking','error','ended'])media.addEventListener(name,clearReading);
  browse.addEventListener('click',async()=>{
    switchView('online');
    await SourceBrowser.pick('radio','精选');
    if(state.activeView==='online'&&state.onlineSource==='radio'){
      document.querySelector('#onlineList [data-online]')?.focus({preventScroll:true});
    }
  });
  function episodePosition(position,total){
    if(!episode)return;
    const valid=Number.isFinite(total)&&total>0;
    back.disabled=!valid||position<.1;
    forward.disabled=!valid||position>=total-.75;
    const text=valid?'还剩 '+formatTime(Math.max(0,total-position)):'';
    if(remaining.textContent!==text)remaining.textContent=text;
  }
  function skip(seconds){
    if(episode&&Number.isFinite(audio.duration)&&PlaybackTimeline.jump(Math.min(audio.duration-.12,audio.currentTime+seconds))){
      ListeningTools.manualSeek();
      updateProgress();
    }
  }
  back.addEventListener('click',()=>skip(-15));
  forward.addEventListener('click',()=>skip(30));
  function stationTime(){
    const stamp=Date.now(),sec=Math.floor(stamp/1000);
    if(clockAt===sec&&band.dataset.on===String(state.playing))return;
    clockAt=sec;
    const date=new Date(stamp);
    clock.textContent=date.toTimeString().slice(0,8);
    clock.dateTime=date.toISOString();
    band.dataset.on=String(state.playing);
    const text=quiet?'暂时无声':state.playing?'正在直播':state.playbackWanted?'连接中':'已暂停';
    if(station.textContent!==text)station.textContent=text;
  }
  let cursor=0,last=0,dirty=true,stream='',moving=false,painted=0,currentTheme='',light=false;
  const current=()=>state.tracks[state.current];
  function sync(){
    const track=current(),live=!!track?.live,id=live?track.id:'';
    band.hidden=!live;
    episode=!live&&['podcast','feeds'].includes(track?.source);
    actions.hidden=!episode;
    episodePosition(0,0);
    if(stream!==id){
      clearReading();clockAt=-1;
      history.fill(0);cursor=last=0;stream=id;dirty=true;
      if(live&&navigator.mediaSession?.setPositionState)try{navigator.mediaSession.setPositionState();}catch{}
    }
    if(live){
      stationTime();
      document.getElementById('abMenu').hidden=true;
      document.getElementById('playbackTimelineMenu').hidden=true;
    }
    window.PlaybackRate?.sync();
  }
  function frame(now){
    if(!stream||document.hidden)return;
    stationTime();
    const allowed=motionAllowed(),run=state.playing&&!audio.paused&&allowed;
    const day=Appearance.resolved==='light';
    if(moving!==run||state.theme!==currentTheme||day!==light){
      moving=run;currentTheme=state.theme;light=day;dirty=true;
    }
    if(!dirty&&(!run||now-last<49))return;
    last=now;dirty=false;
    if(run){
      history[cursor]=state.analyser?Math.min(1,Math.log1p(22*level())/2.45):0;
      cursor=(cursor+1)&255;
    }
    for(const {width:w,height:h,ctx} of signals){
      if(w<1||h<1)continue;
      const bars=Math.min(250,Math.floor(w/4));
      const tint=THEMES[currentTheme]||THEMES.aurora;
      const color=ctx.createLinearGradient(0,0,w,0);
      color.addColorStop(0,tint.accent2);color.addColorStop(.76,tint.accent);color.addColorStop(1,day?'#194e4d':'#88f5d4');
      ctx.clearRect(0,0,w,h);
      ctx.lineCap='round';ctx.strokeStyle=color;ctx.lineWidth=2.1;
      for(let j=0;j<bars;j++){
        const amp=history[(cursor-bars+j)&255],x=w*(j+.5)/bars,length=allowed?amp*(h*.44):0;
        ctx.globalAlpha=(.25+.73*(j+1)/bars)*(moving?1:.59);
        ctx.beginPath();ctx.moveTo(x,h*.5-length);ctx.lineTo(x,h*.5+length+.01);ctx.stroke();
      }
      painted++;
    }
  }
  window.LiveSignal={sync,frame,episodePosition,caption,inspect:()=>({stream:!!stream,moving,painted,peak:Math.max(...history),quiet,lowSeconds})};
})();

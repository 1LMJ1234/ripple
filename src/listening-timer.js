/* Count completed songs, not UI selection changes. Each real handoff and
   ordinary media end has one owner. A/B segments and live retries do not count. */
window.ListeningTimer=(()=>{
  'use strict';
  const key='ripple-sleep-timer', by=id=>document.getElementById(id);
  const minute=60000, reset=()=>({mode:'off',endAt:0});
  let scope='all',soft=true,ready=false,closeTimer=0;
  let ctx,music,ambience,horizon=null;
  const live=()=>!!state.tracks[state.current]?.live;
  const extra=()=>Number(state.sleep?.extra)||0;
  const last=()=>state.sleep?.mode==='end'||(state.sleep?.mode==='count'&&state.sleep.count===1);
  const reached=()=>state.sleep?.mode==='time'?state.sleep.endAt<=Date.now():!live()&&last()&&!extra();
  const left=()=>Math.max(0,state.sleep.endAt-Date.now());
  function normalized(item) {
    const opts={scope:item?.scope==='music'?'music':'all',soft:item?.soft!==false,
      extra:Number.isFinite(item?.extra)?Math.min(24*60*minute,Math.max(0,item.extra)):0};
    if(item?.mode==='time'&&Number.isFinite(item.endAt)&&item.endAt>Date.now())
      return {mode:'time',endAt:item.endAt,...opts,extra:0};
    if(item?.mode==='end')return {mode:'end',endAt:0,...opts};
    if(item?.mode==='count'&&Number.isInteger(item.count)&&item.count>0&&item.count<=99)
      return {mode:'count',endAt:0,count:item.count,...opts};
    return reset();
  }
  function attach(context,source,master) {
    ctx=context;
    ctx.addEventListener('statechange',()=>automate(true));
    music=ctx.createGain();ambience=ctx.createGain();
    source.connect(music).connect(master);
    ambience.connect(master);
    automate(true);
  }
  // Wall-clock fades are scheduled on the audio clock too. The player may be
  // minimized while a minute boundary or the end of the fade is reached.
  function remaining() {
    if(state.sleep.mode==='time')return left()/1000;
    if(!last()||extra()||live()||audio.paused||audio.seeking||window.ListeningTools?.status()?.enabled)return null;
    const buffer=state.playbackEngine?.bufferState;
    const end=buffer?.buffer?.duration??audio.duration;
    const pos=buffer?state.playbackEngine.clock():audio.currentTime;
    return Number.isFinite(end)&&end>0?Math.max(0,(end-pos)/(audio.playbackRate||1)):null;
  }
  function automate(force=false) {
    if(!ctx)return;
    const seconds=remaining(),now=ctx.currentTime;
    const next=seconds==null?null:now+seconds;
    if(!force&&(next===horizon||(next!=null&&horizon!=null&&Math.abs(next-horizon)<.2)))return;
    horizon=next;
    for(const [bus,fade] of [[music,true],[ambience,scope==='all']]){
      const p=bus.gain;
      if(p.cancelAndHoldAtTime)p.cancelAndHoldAtTime(now);else p.cancelScheduledValues(now);
      if(!fade||next==null){p.linearRampToValueAtTime(1,now+.09);continue;}
      const duration=soft?6:.015;
      if(seconds>duration+.1) {
        p.linearRampToValueAtTime(1,now+.1);
        p.setValueAtTime(1,next-duration);
      }
      p.linearRampToValueAtTime(0,Math.max(now+.012,next));
    }
  }
  function save() {
    if(state.sleepModeActive && state.sleep.mode!=='off')return;
    try{
      if(state.sleep.mode==='off')localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify(state.sleep));
    }catch{toast('此次定时仅在当前窗口生效');}
  }
  function resetClose() {clearTimeout(closeTimer);closeTimer=0;}
  function change(next,announce) {
    resetClose();
    state.sleep=normalized(next);
    if(state.sleep.mode==='off'){scope='all';soft=true;}
    if(state.sleep.mode!=='off'){scope=state.sleep.scope;soft=state.sleep.soft;}
    save();schedule();automate(true);state.playbackEngine?.prepareNext();
    window.QueueDrawer?.refreshNext?.();
    if(announce)toast(announce);
  }
  function set(value,options={}) {
    const defaults={scope:options.scope==='all'?'all':scope,soft};
    const target=defaults.scope==='all'?'停止全部播放':'停止音乐';
    if(value==='end'||value==='count'){
      if(live()){toast('直播没有固定结尾，请按分钟定时');return false;}
      const count=Math.max(1,Math.min(99,Math.floor(Number(options.count)||1)));
      const mode=count===1?'end':value;
      change({mode,count,...defaults},(mode==='end'?'本曲结束后':'再听 '+count+' 首后')+target);
    } else {
      const minutes=Math.min(720,Number(value));
      change(minutes>0?{mode:'time',endAt:Date.now()+minutes*minute,...defaults}:reset(),
        minutes>0?minutes+' 分钟后'+target:'定时已取消');
    }
    return true;
  }
  function extend(){
    if(state.sleep.mode==='time')change({...state.sleep,endAt:state.sleep.endAt+5*minute},'已延长 5 分钟');
    else if(state.sleep.mode!=='off')change({...state.sleep,extra:extra()+5*minute},'听完后再延长 '+(extra()/minute+5)+' 分钟');
    else set('5');
  }
  function completed(){
    if(state.sleep.mode==='off'||live())return false;
    if(reached()){finish();return true;}
    if(last())change({...state.sleep,mode:'time',endAt:Date.now()+extra()});
    else if(state.sleep.mode==='count')change({...state.sleep,count:state.sleep.count-1});
    return false;
  }
  function schedule(){
    clearTimeout(state.sleepTick);state.sleepTick=0;tick();
    if(state.sleep.mode!=='time')return;
    const ms=left();
    state.sleepTick=setTimeout(schedule,Math.max(1,Math.min(ms,(ms%minute||minute)+12)));
  }
  function tick(){
    if(state.sleep.mode==='time'&&left()<=0){finish();return;}
    let label='定时',text='未设置';
    if(state.sleep.mode==='time'){
      const n=Math.ceil(left()/minute);label=n+'m';text='还剩 '+n+' 分钟';
    }else if(state.sleep.mode==='end'){label='本曲';text='本曲播完';}
    else if(state.sleep.mode==='count'){label=state.sleep.count+'首';text='还剩 '+state.sleep.count+' 首';}
    if(extra())text+=' ＋ '+Math.round(extra()/minute)+' 分钟';
    by('sleepTimerLabel').textContent=label;by('sleepTimerStatus').textContent=text;
    by('sleepTimer').classList.toggle('active',state.sleep.mode!=='off');
    by('sleepTimer').title=state.sleep.mode==='off'?'设置定时':text+' · '+(scope==='music'?'只停音乐':'全部停止');
    if(ready) {
      by('timerAddFive').textContent=state.sleep.mode==='off'?'5 分钟后停':'+5 分钟';
      for(const el of by('sleepMenu').querySelectorAll('[data-stop-scope]'))el.setAttribute('aria-pressed',String(el.dataset.stopScope===scope));
      by('timerSoft').setAttribute('aria-checked',String(soft));
      by('timerScopeTip').textContent=scope==='all'?'音乐和环境声一起停止，随后按关闭偏好退出或收起。':'到时只停音乐，环境声继续播放。';
      by('sleepMenu').querySelector('[data-sleep=end]').disabled=live();
      by('timerCountStart').disabled=live();
      by('timerCountHelp').textContent=live()?'直播请按分钟定时':'含本曲，手动切歌不计';
    }
  }
  function finish() {
    if(!state.sleep||state.sleep.mode==='off')return;
    const all=state.sleep.scope!=='music';
    clearTimeout(state.sleepTick);state.sleepTick=0;
    state.sleep=reset();save();
    // Closing the window can prompt about drafts or keep a tray process
    // alive. Stop every current source before asking the window to close.
    window.RoomAudio?.cancel('timer',false);
    window.SoundReference?.stop(false);
    window.BlindListening?.stop(false);
    window.SoundLab?.stopAudition?.();
    AmbientMixer.forgetSong();
    setPlaybackIntent(false,{forceGeneration:true});
    audio.pause();state.playbackEngine?.pauseBuffers();
    state.playbackEngine?.prepareNext();
    if(all)AmbientMixer.stop(false,true);
    window.SleepMode?.finish?.(!all);
    scope='all';soft=true;
    automate(true);tick();window.QueueDrawer?.refreshNext?.();
    toast(all?'定时结束，已停止音乐和环境声':'定时结束，已停止音乐');
    if(all)closeTimer=setTimeout(()=>{
      if(!state.playbackWanted&&!state.noiseEnabled&&state.sleep.mode==='off')window.ripple.windowAction('close');
    },550);
  }
  function install(){
    if(ready)return;
    const menu=by('sleepMenu');
    menu.querySelector('h2').textContent='睡眠定时';
    menu.querySelector('.console-status').insertAdjacentHTML('beforeend','<button id="timerAddFive" type="button">+5 分钟</button>');
    menu.querySelector('footer').insertAdjacentHTML('beforebegin',`
      <form id="timerCount" class="sleep-dial">
        <input id="timerSongs" type="number" min="1" max="99" step="1" value="3" required aria-label="再听几首，含本曲">
        <span>首</span><button type="submit" id="timerCountStart">再听几首</button>
      </form>
      <small id="timerCountHelp"></small>
      <section class="timer-options">
        <div role="group" aria-label="到时停止">
          <button type="button" data-stop-scope="all">全部停止</button>
          <button type="button" data-stop-scope="music">只停音乐</button>
        </div>
        <p id="timerScopeTip"></p>
        <button id="timerSoft" type="button" role="switch" aria-checked="true"><span>柔和渐停 <small>最后 6 秒</small></span><i></i></button>
      </section>`);
    by('timerCount').onsubmit=event=>{
      event.preventDefault();
      if(!event.target.reportValidity())return;
      if(set('count',{count:by('timerSongs').valueAsNumber})){menu.hidden=true;by('sleepTimer').focus({preventScroll:true});}
    };
    by('timerAddFive').onclick=extend;
    function update(){
      if(state.sleep.mode!=='off'){state.sleep={...state.sleep,scope,soft};save();automate(true);}
      tick();
    }
    for(const b of menu.querySelectorAll('[data-stop-scope]'))b.onclick=()=>{scope=b.dataset.stopScope;update();};
    by('timerSoft').onclick=()=>{soft=!soft;update();};
    menu.addEventListener('beforetoggle',e=>{if(e.newState==='open')tick();});
    window.addEventListener('pagehide',()=>{clearTimeout(state.sleepTick);state.sleepTick=0;resetClose();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden){schedule();automate(true);}});
    for(const name of ['ratechange','play','pause','seeking','seeked','loadedmetadata','timeupdate'])
      audio.addEventListener(name,()=>{
        if(name==='play')resetClose();
        if(name==='loadedmetadata')tick();
        if(state.sleep.mode!=='off')automate(name!=='timeupdate');
      });
    ready=true;
  }
  function restore(value=state.sleep){
    install();scope='all';soft=true;
    if(value?.mode==='count'&&Number.isInteger(value.count))by('timerSongs').value=String(value.count);
    if(value?.mode==='time'&&value.endAt<=Date.now())value=reset();
    change(value);
  }
  return {attach,ambientOutput:()=>ambience,set,restore,schedule,tick,finish,extend,reached,completed,
    inspect:()=>({scope,soft,music:music?.gain.value,ambience:ambience?.gain.value,horizon})};
})();

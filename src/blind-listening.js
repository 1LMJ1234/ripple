/* One temporary source enters the same processing chain as the library.
   The audition never moves the original media element or writes a profile. */
window.BlindListening=(()=>{
  'use strict';
  let dialog,api,trial,opener;
  const by=id=>dialog.querySelector('#'+id);
  const sample='assets/audio/tidal-notes.flac';
  const C=SoundLabCore;
  const names={dry:'原声对照',...Object.fromEntries(Object.entries(C.rooms).map(([id,v])=>[id,v.label]))};
  const note=text=>{by('blindNote').textContent=text;};
  function choices(){
    const mark=ListeningTools.status(),current=Number.isFinite(audio.duration)&&audio.duration>.5&&audio.currentSrc&&ListeningTools.canSeek(audio.currentTime);
    const segment=current&&mark.trackId===state.tracks[state.current]?.id&&Number.isFinite(mark.a)&&Number.isFinite(mark.b)&&mark.b-mark.a>=.5;
    by('blindSource').options[0].disabled=!current;
    by('blindSource').options[1].disabled=!segment;
    by('blindSource').value=segment?'segment':current?'track':'sample';
    return {mark,current};
  }
  function range(){
    const src=by('blindSource').value,loop=ListeningTools.status(),builtin=src==='sample';
    const start=by('blindStart'),length=by('blindLength');
    start.disabled=length.disabled=src==='segment';
    const duration=builtin?54:audio.duration;
    start.max=Math.max(0,duration-.5);
    start.value=src==='segment'?loop.a.toFixed(2):builtin?18:Math.max(0,Math.min(duration-12,audio.currentTime)).toFixed(1);
    length.value=src==='segment'?(loop.b-loop.a).toFixed(2):Math.min(12,duration).toFixed(1);
  }
  // Estimate relative loudness on the same excerpt. Exclude silence, weight
  // the presence band, and only attenuate. Never boost a quieter candidate.
  async function match(t){
    if(!/^(file:|blob:|assets\/)/.test(t.src)||t.duration>480||t.end-t.start>30)return;
    const res=await fetch(t.src,{signal:t.abort.signal});
    if(!res.ok||Number(res.headers.get('content-length'))>40*1024*1024)return;
    const bytes=await res.arrayBuffer();
    if(bytes.byteLength>40*1024*1024||trial!==t)return;
    const original=await t.context.decodeAudioData(bytes);
    const rate=original.sampleRate,frames=Math.floor((Math.min(t.end,original.duration)-t.start)*rate);
    if(frames<.5*rate)return;
    const scores={};
    for(const id of new Set([...t.ids,'dry'])){
      if(trial!==t)return;
      const c=new OfflineAudioContext(2,frames,rate),s=c.createBufferSource(),g=C.create(c);
      s.buffer=original;
      g.configure(api.trialPrefs(id),C.eqFilters(state.eqGains));
      let input=s;
      for(const node of state.eqNodes){
        const b=c.createBiquadFilter();b.type=node.type;
        b.frequency.value=node.frequency.value;b.gain.value=node.gain.value;b.Q.value=node.Q.value;
        input=input.connect(b);
      }
      input.connect(g.input);
      const low=c.createBiquadFilter(),presence=c.createBiquadFilter();
      low.type='highpass';low.frequency.value=60;low.Q.value=.5;
      presence.type='highshelf';presence.frequency.value=1650;presence.gain.value=4;
      g.output.connect(low).connect(presence).connect(c.destination);
      s.start(0,t.start);
      const rendered=await c.startRendering();g.dispose();
      let power=0;
      for(let ch=0;ch<2;ch++)for(const x of rendered.getChannelData(ch))power+=x*x;
      if(!(power>frames*1e-9))return;
      scores[id]=power;
    }
    const min=Math.min(...Object.values(scores));
    return Object.fromEntries(Object.entries(scores).map(([id,p])=>[id,Math.sqrt(min/p)]));
  }
  function valid(t){
    return trial===t&&t.selection===state.trackSelectionGeneration&&t.context===state.audioContext&&
      t.sink===t.context.sinkId&&t.intent===state.playbackIntentGeneration;
  }
  function switchTo(k,replay=false){
    const t=trial;if(!t||!t.source||!valid(t))return;
    t.key=k;
    const id=k==='dry'?k:t.ids[k];
    api.previewRoom(id);
    t.gain.gain.setTargetAtTime(.82*(t.levels?.[id]??1),t.context.currentTime,.015);
    for(const b of dialog.querySelectorAll('[data-blind]'))b.setAttribute('aria-pressed',String(b.dataset.blind===String(k)));
    if(replay)t.player.currentTime=t.start;
  }
  function finishTrial(resume=true){
    const t=trial;if(!t)return;
    const back=resume&&t.resume&&t.selection===state.trackSelectionGeneration&&t.intent===state.playbackIntentGeneration&&audio.paused&&!audio.ended;
    trial=null;clearInterval(t.clock);t.abort.abort();
    t.player.pause();t.player.removeAttribute('src');t.player.load();
    t.source?.disconnect();t.gain?.disconnect();
    api.cancelRoom();
    if(back){setPlaybackIntent(true,{clearRecovery:true});void playAudio();}
  }
  function stop(resume=true){
    finishTrial(resume);
    if(dialog?.open){dialog.close();opener?.focus({preventScroll:true});}
  }
  function page(id){
    for(const item of dialog.querySelectorAll('section'))item.hidden=item.id!==id;
    by('blindStartButton').disabled=false;
  }
  async function begin(){
    if(trial)return;
    const a=by('blindOne').value,b=by('blindTwo').value;
    if(a===b)return note('请选择两个不同的声场。');
    if(SoundLab.inspect().prefs.mono)return note('当前为单声道，请先在设备与听感中关闭单声道。');
    if(state.activeStreamOperationId)return note('正在切换歌曲，请稍后重试。');
    const builtin=by('blindSource').value==='sample',duration=builtin?54:audio.duration;
    const start=Math.max(0,Number(by('blindStart').value));
    const end=Math.min(duration,start+Number(by('blindLength').value));
    if(!(end-start>=.5)||(!builtin&&!ListeningTools.canSeek(start)))return note('此片段无法定位，请调整起点或使用内置样曲。');
    const context=state.audioContext,player=new Audio(),resume=!audio.paused&&!audio.ended;
    if(resume){setPlaybackIntent(false);audio.pause();}
    const t=trial={ids:Math.random()<.5?[a,b]:[b,a],resume,start,end,duration,context,player,abort:new AbortController(),
      selection:state.trackSelectionGeneration,intent:state.playbackIntentGeneration,sink:context.sinkId,src:builtin?sample:audio.currentSrc};
    by('blindStartButton').disabled=true;
    note('正在准备同一片段，测量相对响度…');
    const hooks={signal:t.abort.signal};
    audio.addEventListener('play',()=>stop(false),hooks);
    audio.addEventListener('emptied',()=>stop(false),hooks);
    navigator.mediaDevices?.addEventListener('devicechange',()=>stop(),hooks);
    const fail=()=>{
      if(trial!==t)return;
      finishTrial();page('blindSetup');note('无法播放该片段，请重选起点或使用内置样曲。');
    };
    player.addEventListener('error',fail,hooks);
    t.clock=setInterval(()=>{
      if(!valid(t)){stop(t.selection===state.trackSelectionGeneration);return;}
      if(!t.source)return;
      if(player.currentTime>=end-.025||player.ended){
        player.currentTime=start;
        if(player.paused)player.play().catch(fail);
      }
      by('blindProgress').value=Math.max(0,(player.currentTime-start)/(end-start));
    },40);
    try{
      await context.resume();
      t.levels=await Promise.race([match(t).catch(()=>null),new Promise(r=>setTimeout(()=>r(null),4200))]);
      if(!valid(t))return;
      if(t.src.startsWith('stream:'))player.crossOrigin='anonymous';
      player.src=t.src;player.currentTime=start;
      t.gain=context.createGain();t.gain.gain.value=0;
      t.source=context.createMediaElementSource(player);
      t.source.connect(t.gain).connect(state.fxBusIn);
      switchTo(0);
      await player.play();
      if(!valid(t))return;
      page('blindTrial');by('blindA').focus();
      note((t.levels?'响度已估算匹配':'响度未匹配')+' · '+start.toFixed(1)+' 至 '+end.toFixed(1)+' 秒循环');
    }catch{fail();}
  }
  function reveal(choice){
    const t=trial;if(!t||!valid(t))return;
    const id=t.ids[choice];t.choice=id;
    page('blindResult');
    by('blindAnswer').textContent=id?'你选择了'+(choice?' B':' A')+' · '+names[id]:'这次没有明显偏好';
    by('blindMap').textContent='A　'+names[t.ids[0]]+'　　 B　'+names[t.ids[1]];
    by('blindSave').hidden=!id;
    by('blindRetry').focus();
  }
  function open(){
    if(dialog.open)return;
    window.SoundReference.stop();api.stopAudition();api.cancelRoom();
    const {current}=choices();range();page('blindSetup');
    note(current?'可选择当前进度、已有片段或内置样曲。':'当前歌曲无法定位，改用内置样曲。');
    dialog.showModal();
  }
  function init(button,controller){
    api=controller;opener=button;button.onclick=open;
    dialog=document.createElement('dialog');dialog.id='blindListening';dialog.setAttribute('aria-labelledby','blindTitle');
    const opts=Object.entries(names).map(([v,n])=>'<option value="'+v+'">'+n+'</option>').join('');
    dialog.innerHTML=`<header><div><small>声音实验室　/　同段对比</small><h2 id="blindTitle">环绕盲听</h2></div><button id="blindExit" aria-label="退出并还原">×</button></header>
    <section id="blindSetup"><label>试听来源<select id="blindSource"><option value="track">当前歌曲</option><option value="segment">已有 A/B 片段</option><option value="sample">内置样曲 · 潮光手记</option></select></label>
    <div><label>开始位置（秒）<input id="blindStart" type="number" min="0" step=".1"></label><label>片段长度（秒）<input id="blindLength" type="number" min=".5" step=".1"></label></div>
    <div><label>候选声场<select id="blindOne">${opts}</select></label><label>对照声场<select id="blindTwo">${opts}</select></label></div>
    <button id="blindStartButton" class="primary">随机顺序，开始听</button></section>
    <section id="blindTrial" hidden><p>比较主唱的位置、乐器的远近与尾音。可随时切换。</p>
    <div class="choices"><button id="blindA" data-blind="0">A</button><button data-blind="1">B</button></div>
    <progress id="blindProgress" max="1" value="0"></progress>
    <div><button data-blind="dry">原声对照</button><button id="blindReplay">重听这段</button></div>
    <div><button data-vote="0">喜欢 A</button><button data-vote="1">喜欢 B</button><button data-vote="-1">听不出</button></div></section>
    <section id="blindResult" hidden><h3 id="blindAnswer"></h3><p id="blindMap"></p>
    <div><button id="blindRetry">重新对比</button><button class="primary" id="blindSave">应用到此调音设备</button></div></section>
    <footer id="blindNote" role="status"></footer>`;
    document.body.append(dialog);
    by('blindOne').value='natural';by('blindTwo').value='stage';
    by('blindSource').onchange=range;by('blindStartButton').onclick=begin;
    by('blindExit').onclick=()=>stop();
    dialog.oncancel=e=>{e.preventDefault();stop();};
    for(const b of dialog.querySelectorAll('[data-blind]'))b.onclick=()=>switchTo(b.dataset.blind);
    for(const b of dialog.querySelectorAll('[data-vote]'))b.onclick=()=>reveal(+b.dataset.vote);
    by('blindReplay').onclick=()=>switchTo(trial?.key,true);
    by('blindRetry').onclick=()=>{finishTrial();page('blindSetup');note('重新开始将再次打乱顺序。');};
    by('blindSave').onclick=()=>{
      const id=trial?.choice;if(!id||!valid(trial))return;
      stop();api.previewRoom(id);SoundLab.applyRoom();
    };
    window.addEventListener('pagehide',()=>stop(false));
  }
  return {init,open,stop,active:()=>!!trial};
})();
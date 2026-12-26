'use strict';
// Runs only in ui-review's --mute-audio and isolated local WAV environment.
module.exports=async ctx=>{
  const {e,runJS,report,test,ok,change,wait,snap,theme,page,close,click,drag,press}=ctx;
  const {tap,open,back,geometry}=require('./viewport.cjs')(ctx);
  async function until(expr,ms=6600) {
    const start=Date.now();
    while(!await e(expr)){
      if(Date.now()-start>ms)throw Error('timeout '+expr+' '+JSON.stringify(await runJS(()=>({
        trace:window.amTrace,ctx:state.audioContext?.state,player:state.playbackEngine?.inspect(),ambient:AmbientMixer.inspect(),timer:state.sleep,
        now:audio.currentTime,rate:audio.playbackRate,current:state.current,paused:audio.paused
      }))));
      await wait(45);
    }
  }
  async function fits(name,sel){
    const measured=await geometry(name,[sel]);
    test(name+' fits without horizontal overflow',measured[sel].overflow<2);
  }
  report.boundaries.push('All sounds use the muted test renderer and generated local media. No outside playback or microphone.');
  await theme('light','liquid');
  const before=await e('JSON.stringify([SoundLab.status().prefs,state.eqGains,state.volume])');
  await open('#noiseQuick');await fits('noise-classic','#noiseMenu');
  await snap('classic',95);
  const q='#noiseMenu ';
  await ok('both panels contain all sounds','[noiseMenu,noisePreferences].every(el=>el.querySelectorAll("[data-noise-preset]").length===22)');
  await tap(q+'[data-amb-tab=extra]',230);
  await tap(q+'[data-noise-preset=brook]',90);await tap(q+'.amb-multi',90);
  await tap(q+'[data-noise-preset=bamboo]',80);await tap(q+'[data-noise-preset=bells]',80);
  await tap('#noiseToggle',90);
  await until('AmbientMixer.inspect().active.length===3');
  await snap('soundscapes',150);await tap(q+'[data-amb-tab=adjust]',240);
  await fits('noise-adjust','#noiseMenu');await snap('mixer',55);
  const first=q+'[data-layer=brook] ';
  await drag(first+'input[data-attr=volume]',.52,.71);
  await drag(first+'input[data-attr=swell]',.25,.6);
  const custom=await e('AmbientMixer.snapshot()');
  test('layer controls are independent',custom.layers[0].volume>58&&custom.layers[0].volume<82&&
    custom.layers[0].swell>50&&custom.layers[1].volume===52);
  await tap(first+'.amb-mute',360);
  await ok('muting a single layer keeps the other channels','AmbientMixer.inspect().voices[0].level<.02&&AmbientMixer.inspect().voices[1].level>.05');
  await tap(first+'.amb-mute',85);
  await change(q+'.amb-save input','竹溪');await tap(q+'.amb-save button',120);
  await ok('save mix without changing EQ','AmbientMixer.saved()[0].name==="竹溪"');
  await snap('saved',50);
  await tap(first+'.amb-remove',130);
  await until('AmbientMixer.inspect().active.length===2');
  await tap(q+'.amb-recall button',110);await until('AmbientMixer.inspect().active.length===3');
  test('recalled exact layer values',JSON.stringify(custom)===await e('JSON.stringify(AmbientMixer.snapshot())'));
  await change('#noiseVolume',32);await tap(q+'[data-noise-mode=solo]',120);
  await change('#noiseVolume',18);await tap(q+'[data-noise-mode=mix]',120);
  await ok('separate solo level recalled','state.noiseVolume===32&&AmbientMixer.snapshot().levels.solo===18');
  await back();await page('audio:.noise-setting');await snap('settings',100);
  await fits('noise-settings','#noisePower');
  await ok('full panel scrolls without width overflow','noisePreferences.scrollWidth<=noisePreferences.clientWidth+1');
  await runJS(()=>noisePreferences.querySelector('.amb-recall button').scrollIntoView({block:'nearest'}));
  await wait(220);await fits('noise-settings-end','#noisePreferences .amb-recall button');
  await snap('settings-end',80);
  await ok('quick and full controls agree','noisePreferenceVolume.value==="32"&&noisePreferences.querySelectorAll(".amb-layer").length===3');
  await close();await theme('dark','frosted');
  await open('#sleepTimer');await fits('timer','#sleepMenu');await snap('timer',85);
  await tap('[data-stop-scope=music]',160);
  await tap('#timerSoft',85);await ok('fade switch accessible','timerSoft.getAttribute("aria-checked")==="false"');
  await tap('#timerSoft',85);await change('#timerSongs',2);await tap('#timerCountStart');
  await ok('song sleep timer','state.sleep.mode==="count"&&state.sleep.count===2&&state.sleep.scope==="music"');
  await open('#sleepTimer');await tap('#timerAddFive',110);
  await ok('extend count timer','state.sleep.extra===300000');
  await snap('extension',110);await back();
  await runJS(()=>setSleepTimer('0'));
  await open('#sleepTimer');await tap('[data-sleep="15"]');
  const end=await e('state.sleep.endAt');
  await open('#sleepTimer');await tap('#timerAddFive',120);
  test('extend wall clock deadline',await e('state.sleep.endAt')===end+300000);
  await tap('[data-sleep="0"]',240);
  await ok('cancel preserves original state','state.sleep.mode==="off"&&state.noiseEnabled');
  test('no preference drift',before===await e('JSON.stringify([SoundLab.status().prefs,state.eqGains,state.volume])'));
  await theme('light','default');await page('playback:.advanced-audio-setting');
  await tap('#albumFlow',220);await change('#crossfadeSeconds',2);
  await snap('album',90);await close();
  await runJS(async()=>{
    state.tracks[1].album=state.tracks[0].album;state.tracks[1].artist=state.tracks[0].artist;
    // importAudio loops the renderer fixture by default. Let real media ends run.
    audio.loop=false;state.playMode='sequence';state.playQueue=[];state.radioActive=false;
    selectTrack(0,false);setPlaybackIntent(true,{clearRecovery:true});await playAudio();
    await state.playbackEngine.prepareNext();
  });
  await until('state.playbackEngine?.inspect().gaplessBoundary?.differenceMs===0');
  const orderedQueue=await runJS(async()=>{
    const engine=state.playbackEngine, next=state.tracks[1],id=next.id;
    // The album is ordered inside the queue, with an unrelated item between
    // the two real synthetic tracks in the library. Keep their paths intact.
    state.tracks.splice(1,0,{id:'qa-unrelated-song',album:'另一张专辑',sourceUnavailable:true});
    const describe=()=>({id:AdvancedListening.nextTrack()?.id,reason:AdvancedListening.handoff(next),
      scheduled:engine.bufferState?.next?.track.id||'',slot:state.playQueue[0]?.queueEntryId,
      manual:!!state.playQueue[0]?.playNext,prepared:engine.prepared?.track.id||'',pcm:!!engine.prepared?.buffer});
    try {
      replacePlayQueue([id]);await engine.prepareNext();
      const queued=describe();
      enqueueTrackNext(next);await engine.prepareNext();
      const inserted=describe();
      restoreQueueEdit('undo');await engine.prepareNext();
      const restored=describe();
      return {queued,inserted,restored,id};
    } finally {
      state.tracks.splice(1,1);replacePlayQueue([]);await engine.prepareNext();
    }
  });
  report.orderedQueue=orderedQueue;
  const {id,queued,inserted,restored}=orderedQueue;
  test('album queue uses playable sequence even when library order differs',queued.id===id && queued.scheduled===id&&queued.reason.includes('同专辑'));
  test('explicit insert of same song retargets the prepared source',inserted.id===id&&inserted.prepared===id&&inserted.manual&&!inserted.pcm&&!inserted.scheduled&&inserted.slot!==queued.slot);
  test('undo insert restores the specific album slot and exact scheduling',restored.slot===queued.slot&&restored.scheduled===id&&restored.pcm&&!restored.manual);
  await open('#queueButton');await snap('queue',80);
  await ok('same album reason at actual queue head','queueUpcoming.title.includes("同专辑")');
  await tap('#queueClose',170);
  await open('#playbackRate');await tap('#speedChoices [data-rate="1.5"]',150);
  await ok('preserve pitch on both paths','!state.playbackEngine.bufferState&&audio.playbackRate===1.5&&state.playbackEngine.secondary.playbackRate===1.5&&audio.preservesPitch&&state.playbackEngine.secondary.preservesPitch');
  await runJS(async()=>{
    window.amTrace=[];
    document.addEventListener('ripple:selection-changed',()=>amTrace.push({track:state.current,
      pcm:!!state.playbackEngine.bufferState,fade:!!state.playbackEngine.pendingPromotion,rate:audio.playbackRate}));
    setPlaybackIntent(false);audio.pause();selectTrack(0,false);
    state.tracks[1].album='海岸线';setPlaybackIntent(true,{clearRecovery:true});await playAudio();
    await state.playbackEngine.prepareNext();
    audio.currentTime=4.9;
  });
  await until('!!state.playbackEngine.fade?.timeout');
  await runJS(()=>{
    const before=state.playbackEngine.secondary.currentTime;
    audio.playbackRate=1.25;state.playbackEngine.setRate();
    window.ambientFade={before,after:state.playbackEngine.secondary.currentTime,playing:!!state.playbackEngine.fade};
  });
  await ok('retime running overlap without replaying its start','ambientFade.playing&&ambientFade.after>=ambientFade.before&&state.playbackEngine.secondary.playbackRate===1.25');
  await until('state.current===1&&!state.playbackEngine.pendingPromotion');
  await ok('no noise level boost at handoff','state.noiseEnabled&&state.noiseVolume===32&&AmbientMixer.inspect().active.length===3');
  await open('#playbackRate');await tap('#speedChoices [data-rate="1"]',150);
  await runJS(()=>{
    setPlaybackIntent(false);audio.pause();
    ListeningTimer.restore({mode:'time',scope:'music',soft:true,endAt:Date.now()+1250});
    setPlaybackIntent(true,{clearRecovery:true});void playAudio();
  });
  await wait(530);
  await ok('music-only fade stays off ambient bus','ListeningTimer.inspect().music<.95&&ListeningTimer.inspect().ambience>.99');
  await until('state.sleep.mode==="off"&&audio.paused');
  await ok('environment plays after music timer','state.noiseEnabled&&AmbientMixer.inspect().active.length===3');
  await runJS(async()=>{
    state.tracks[1].album=state.tracks[0].album;
    audio.defaultPlaybackRate=audio.playbackRate=1;
    selectTrack(0,false);state.playbackEngine.setRate();
    ListeningTimer.restore({mode:'count',scope:'music',count:2,soft:true});
    setPlaybackIntent(true,{clearRecovery:true});await playAudio();
    audio.currentTime=6.8;
  });
  await until('state.current===1&&state.sleep.count===1');
  // Let the final eight-second fixture reach a real end. A seek before
  // loadedmetadata would be overwritten by the newly promoted media clock.
  await until('state.sleep.mode==="off"&&audio.paused',11500);
  await ok('both natural completions counted once','state.current===1&&state.noiseEnabled&&!state.playbackWanted');
  // Inspect the pre-close state synchronously, then cancel the delayed
  // window-close action so the isolated harness can write its report.
  report.handoffs=await e('amTrace');
  console.log('actual audio handoffs',report.handoffs);
  test('scheduled PCM handoff survived natural media pause',report.handoffs.some(t=>t.track===1&&t.pcm));
  test('crossfade handoff survived a speed change',report.handoffs.some(t=>t.track===1&&t.fade));
  const allStopped=await runJS(()=>{
    let drafts=0;
    const old=LyricWorkshop.deferSwitch;
    LyricWorkshop.deferSwitch=()=>{drafts++;return true;};
    try {
      setSleepTimer('end');handleTrackEnded();
      const passed=!state.noiseEnabled&&!state.playbackWanted&&audio.paused&&!AmbientMixer.inspect().active.length&&!drafts;
      setSleepTimer('0');return passed;
    }finally{LyricWorkshop.deferSwitch=old;}
  });
  test('default all stops before workshop and tray close',allStopped);
  // Repeat with a powered-off, non-default mix and a custom EQ. Neither
  // pressing the sleep shortcut nor letting its timer run may save the night
  // values over the two device banks or the hand-mixed layer settings.
  await runJS(()=>{
    Equalizer.restore({preset:'custom',gains:[1,-1,3,1,0,2,3,-2,-1,1]},{record:false});
    window.amSaved=()=>JSON.stringify([Equalizer.snapshot(),AmbientMixer.snapshot(),AmbientMixer.saved(),SoundLab.status().prefs,
      state.noiseMode,state.noiseVolume,...['ripple-eq-gains','ripple-eq-preset','ripple-ambient-v1',
        'ripple-ambient-saved-v1','ripple-noise-preset','ripple-noise-mode','ripple-noise-volume','ripple-sound-per-device-v1'].map(k=>localStorage.getItem(k))]);
    window.amBefore=amSaved();
    setSleepTimer('count',{count:4});SleepMode.toggle();
  });
  await until('AmbientMixer.inspect().active.includes("rain")');
  await ok('night EQ and temporary rain leave the persistent profile intact','state.eqPreset==="sleep"&&localStorage.getItem("ripple-eq-preset")==="custom"&&JSON.parse(localStorage.getItem("ripple-ambient-v1")).layers.length===3');
  await runJS(()=>SleepMode.toggle());
  await ok('manual return restores prior EQ, mix, devices and timer','amSaved()===amBefore && !state.noiseEnabled && !SleepMode.inspect().on && state.sleep.count===4');
  await runJS(()=>{setSleepTimer('0');SleepMode.toggle();});
  await until('AmbientMixer.inspect().active.includes("rain")');
  const expired=await runJS(()=>{
    ListeningTimer.finish();
    const ok=!SleepMode.inspect().on && amSaved()===amBefore && !state.noiseEnabled && !state.playbackWanted &&
      audio.paused && !AmbientMixer.inspect().active.length && state.sleep.mode==='off';
    setSleepTimer('0');return ok;
  });
  test('expired night timer restores EQ and mix while all playback stays stopped',expired);
  await runJS(()=>SleepMode.toggle());
  await until('AmbientMixer.inspect().active.includes("rain")');
  await runJS(()=>ListeningTimer.restore({mode:'time',scope:'music',soft:true,endAt:Date.now()+650}));
  await until('state.sleep.mode==="off"&&!SleepMode.inspect().on');
  await ok('music only keeps the same temporary sound and restores original EQ','state.eqPreset==="custom" && state.noiseEnabled && AmbientMixer.inspect().active[0]==="rain"');
  await runJS(()=>AmbientMixer.stop(false,true));
  await ok('stopping temporary sound returns to the original layers','amSaved()===amBefore && !state.noiseEnabled');

};

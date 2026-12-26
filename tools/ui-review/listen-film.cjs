'use strict';
// Only for the isolated, muted QA application with local oscillator fixtures.
// The room input is synthetic even if a real microphone is available.
module.exports=async function listenFilm(ctx){
  const {call,socket,out,snap,e,wait,ok,test,runJS,page,theme,close,over,click,drag,report}=ctx;
  const {back,shown}=require('./viewport.cjs')(ctx);
  const film=require('./movie.cjs');
  const directory=require('node:path');
  const asset=await e('state.tracks[state.current]?.path');
  test('isolated test tone only',report.audio.muted &&
    directory.resolve(asset)===directory.resolve(__dirname,'../fixtures/audio/tone.wav'));
  await runJS(()=>{
    window.roomCaptureCalls=0;
    navigator.mediaDevices.getUserMedia=async()=>{
      window.roomCaptureCalls++;
      throw new DOMException('No capture in review','NotAllowedError');
    };
  });
  await runJS(require('./room.cjs').simulatedCapture,460);
  report.boundaries.push('Muted application recording. The sweep and microphone response use a synthetic fixture. No real room or actual playback device tested.');
  const until=async expr=>{
    const until=Date.now()+14000;
    while(!await e(expr)){if(Date.now()>until)throw Error(expr);await wait(75);}
  };
  const tap=async (s,ms=550)=>{await over(s);await click(s);await wait(ms)};
  const open=async s=>{if(!await shown(s))await tap('#transportMore',420);await tap(s)};
  async function shoot(name,body) {
    const camera=await film({call,socket,out,name,maxWidth:1480,maxHeight:860,quality:91});
    try{
      camera.mark('start',name);await wait(580);
      await body(title=>camera.mark('step',title));
      await wait(900);
    }finally{
      const {frames}=await camera.stop();
      test(name+' rendered on-device UI frames',frames.length>12);
    }
  }
  const part=process.env.RIPPLE_LISTEN_FILM;
  if(!part||part==='field'){
    await theme('light','liquid');
    await page('audio:.listening-goals');
    await snap('goals',420);
    await shoot('field',async mark=>{
      mark('进入声场微调');
      await tap('[data-hearing=intensity]',610);
      await tap('.ps-listen .tone-row button:last-of-type',780);
      await tap('[data-tune=headphones]',390);
      mark('试听当前曲');
      await tap('#layersOpen',520);
      await tap('.sound-room-choices [data-room=stage]',440);
      await tap('#layersPlayback',700);
      await ok('local clip playing','!audio.paused');
      mark('调节人声与乐器');
      await drag('#layer-frontFocus',.76,.94);await wait(485);
      await drag('#layer-instrumentSpace',.68,.45);await wait(630);
      mark('比较原声、当前和试调');
      await tap('[data-listen=original]',900);
      await tap('[data-listen=current]',870);
      await tap('[data-listen=edit]',960);
      await ok('no early writes','!SoundLab.status().prefs.separation && SoundLab.inspect().graph.layers');
      mark('应用到耳机');
      await tap('#layersApply',450);
      await ok('saved for the chosen device','SoundLab.status().prefs.device==="headphones"&&SoundLab.status().prefs.separation');
    });
    await e('setPlaybackIntent(false);audio.pause()');
    await click('#soundLabClose');await wait(440);await close();
  }
  if(!part||part==='room'){
    await theme('dark','liquid');
    await page('audio:.listening-goals');
    await e("SoundLab.chooseDevice('speakers')");
    await wait(340);
    await shoot('room',async mark=>{
      mark('打开测量房间');
      await tap('.ps-destinations .rc-compact',950);
      await ok('confirmation required','roomAction.disabled && roomCaptureCalls===0');
      mark('确认外放');
      await tap('#roomConsent',760);
      mark('模拟一次快速测量');
      await tap('#roomAction',220);
      await until('!roomResults.hidden');
      await ok('single simulated point','roomRuns===1 && roomCaptureCalls===0');
      mark('查看结果，选择方案');
      await wait(1070);
      await tap('[data-voice=live]',1000);
      await tap('[data-voice=cinema]',910);
      mark('同段盲听');
      await tap('#roomBlind',1000);
      await ok('only local synthetic audio','roomSource.value==="song"');
      await tap('#roomAction',420);
      await until('!roomEars.hidden');
      await wait(840);
      await tap('[data-ear-choice="1"]',1050);
      mark('揭晓方案');
      await tap('#roomReveal',670);
    });
    await tap('#roomAction',100);await tap('#roomCalBack',140);await tap('#roomClose',210);
    await ok('no implicit calibration storage','!RoomAudio.describe().enabled&&roomCaptureCalls===0');
    await close();
  }
  if(!part||part==='ambient'){
    await theme('light','liquid');
    const menu='#noiseMenu ';
    await shoot('ambient',async mark=>{
      mark('打开白噪音空间');
      await open('#noiseQuick');await wait(410);
      mark('多选三层环境声');
      await tap(menu+'[data-amb-tab=extra]',550);
      await tap(menu+'[data-noise-preset=brook]',300);
      await tap(menu+'.amb-multi',320);
      await tap(menu+'[data-noise-preset=bamboo]',340);
      await tap(menu+'[data-noise-preset=bells]',420);
      await tap('#noiseToggle',450);await until('AmbientMixer.inspect().active.length===3');
      mark('调节单层音量与起伏');
      await tap(menu+'[data-amb-tab=adjust]',700);
      await drag(menu+'[data-layer=brook] input[data-attr=volume]',.52,.72);await wait(480);
      await drag(menu+'[data-layer=brook] input[data-attr=swell]',.25,.60);await wait(350);
      mark('单独静音，再恢复');
      await tap(menu+'[data-layer=bamboo] .amb-mute',660);
      await tap(menu+'[data-layer=bamboo] .amb-mute',340);
      mark('保存组合');
      await tap(menu+'.amb-save input',260);
      await call('Input.insertText',{text:'竹溪'});await wait(430);
      await tap(menu+'.amb-save button',530);
      await ok('saved local mix','AmbientMixer.saved()[0].name==="竹溪"');
    });
    await back();
    await theme('dark','frosted');
    await shoot('timer',async mark=>{
      mark('打开定时关闭');
      await open('#sleepTimer');await wait(570);
      mark('保留环境声');
      await tap('[data-stop-scope=music]',900);
      mark('按剩余曲数定时');
      await tap('#timerCountStart',780);
      await ok('count includes the playing item','state.sleep.mode==="count"&&state.sleep.count===3&&state.sleep.scope==="music"');
      mark('在原计划后加五分钟');
      await open('#sleepTimer');await wait(470);
      await tap('#timerAddFive',860);
      await ok('extra time appended','state.sleep.extra===300000');
    });
    await tap('[data-sleep="0"]',200);
    await e('AmbientMixer.stop?.()');
  }
  if(!part||part==='album'){
    await theme('light','default');
    await page('playback:.advanced-audio-setting');
    await runJS(()=>{
      state.tracks[1].album=state.tracks[0].album;
      state.tracks[1].artist=state.tracks[0].artist;
      state.playMode='sequence';state.radioActive=false;
      audio.loop=false;
      enqueueTrackNext(state.tracks[1]);
    });
    await shoot('album',async mark=>{
      mark('开启按专辑衔接');
      await tap('#albumFlow',610);
      await drag('#crossfadeSeconds',.01,.18);
      await snap('album',450);
      await close();await wait(560);
      mark('播放并查看下一首');
      await tap('#play',470);
      await until('state.playbackEngine?.inspect().gaplessBoundary?.differenceMs===0');
      await open('#queueButton');
      await ok('queue shows next track and album route','state.playQueue.length===1&&document.querySelector("#queueUpcoming").textContent.includes("同专辑")');
      await snap('queue',520);await wait(480);
      await tap('#queueClose',300);
      mark('切换倍速');
      await open('#playbackRate');
      await snap('rate',245);
      await tap('#speedChoices [data-rate="1.5"]',250);
      await ok('both playback slots follow the new speed','audio.playbackRate===1.5&&state.playbackEngine.secondary.playbackRate===1.5');
      mark('观察切歌后的速度');
      await until('state.current===1');
      await ok('speed holds across the track change','audio.playbackRate===1.5');
      await wait(640);
    });
    await e('setPlaybackIntent(false);audio.pause()');
  }
  await ok('no device capture attempts','roomCaptureCalls===0');
};

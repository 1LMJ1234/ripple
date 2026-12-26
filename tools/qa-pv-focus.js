'use strict';

module.exports=async({evaluate,call,assert,capture,wait,report,seek,click})=>{
  const pv='PVStage.inspect()',preview='ListeningStudio.inspect().rehearsal',audit=report.focus={};
  async function until(expression,limit=4200){
    for(const start=Date.now();Date.now()-start<limit;){
      const value=await evaluate(expression);
      if(value)return value;
      await wait(25);
    }
    return null;
  }
  const cues=[
    {t:0,text:'Follow the light',trans:'循着这束光。',words:[
      {text:'Follow ',startTime:0,endTime:.42},{text:'the ',startTime:.44,endTime:.74},
      {text:'light',startTime:.8,endTime:6.12}
    ]},
    {t:6.5,text:'水面落满星光'}
  ];
  const position=()=>evaluate('JSON.stringify([audio.src,audio.currentTime,audio.playbackRate,state.trackSelectionGeneration,state.playQueue])');
  const set=(k,v)=>evaluate(`ListeningStudio.set(${JSON.stringify(k)},${JSON.stringify(v)});true`);
  await evaluate(`(async()=>{await EntryMotion.finished;await ListeningDesign.go('stage');
    Appearance.set('dark');ListeningStudio.set('stageStyle','pv');ListeningStudio.set('pvStyle','script');
    ListeningStudio.set('appearanceScope','all');ListeningStudio.set('globalAppearance','words');
    ListeningStudio.set('pvFitLyrics',true);ListeningStudio.set('stageParticle',1);
    ListeningStudio.set('pvFocus',1);ListeningStudio.set('cameraStrength',0);
    setLyrics(${JSON.stringify(cues)},'');})()`);
  await seek(1.44);
  assert(await until(`${pv}.spotlights?.[0]?.text==='light' && ${pv}.inkParticles===0`),
    'a paused seek lights the held word without re-firing ink');
  const original=await position();
  for(const appearance of ['normal','mist','words']){
    await set('globalAppearance',appearance);
    assert(await until(`${pv}.appearance==='${appearance}' && !${pv}.transitioning && `+
      (appearance==='words'?`${pv}.wordProgress?.text==='light'`:`${pv}.wordProgress===null`)),
    'switching lyric appearance rebuilds the live word plan for '+appearance);
  }
  assert(await position()===original,'switching appearance keeps the exact playback position');
  const lamp=()=>evaluate(`(()=>{const v=${pv},canvas=$('#pvStageField'),sample=document.createElement('canvas');
    sample.width=180;sample.height=120;
    const paint=sample.getContext('2d',{willReadFrequently:true});
    paint.drawImage(canvas,0,0,180,120);
    const data=paint.getImageData(0,0,180,120).data;
    let luma=0;for(let i=0;i<data.length;i+=4)luma+=data[i]+data[i+1]+data[i+2];
    return {luma,spot:v.spotlights[0],sweep:v.wordProgress,dust:v.dust,area:v.area,bridge:v.bridgeCopies};})()`);
  await wait(220);
  audit.on=await lamp();
  await set('pvFocus',0);
  assert(await until(`!${pv}.spotlights.length&&${pv}.tuning.focus===0`),'focus has an independent zero setting');
  audit.off=await lamp();
  assert(audit.on.luma>audit.off.luma+200&&audit.on.dust===audit.off.dust&&
    audit.on.sweep.progress===audit.off.sweep.progress&&audit.on.bridge===audit.off.bridge,
    'light changes real pixels without disturbing the lyric, dust or transition');
  await set('pvFocus',1);
  await set('stageParticle',0);
  assert(await until(`${pv}.spotlights.length===1&&${pv}.dust===0&&${pv}.inkParticles===0`),
    'disabling particles preserves the light');
  await set('stageParticle',1);
  await set('pvLamp',0);
  assert(await until(`!${pv}.spotlights.length&&${pv}.dust>0`),'master light zero extinguishes the accent independently');
  await set('pvLamp',1);
  await seek(4.55);await wait(120);
  assert(await until(`${pv}.inkParticles===0&&${pv}.spotlights?.[0]?.progress>.65`),'a late seek retains the mask position and skips earlier particles');
  await evaluate('setPlaybackIntent(true);playAudio()');
  audit.tail=await until(`(()=>{const v=${pv},s=v.spotlights[0];
    return audio.currentTime>5.22&&s?.text==='light'&&v.inkParticles>2?
      {time:audio.currentTime,spot:s,word:v.wordProgress,ink:v.inkParticles,reads:v.maskReads}:null})()`);
  assert(audit.tail?.time<6.12&&audit.tail.ink<=112&&audit.tail.reads<=2&&
    audit.tail.word.progress===audit.tail.spot.progress&&audit.tail.spot.x>audit.on.spot.x,
    'a 5.32 second note still emits at its live edge after the former time limit');
  await capture('01-held-note');
  assert(await until(`${pv}.index===1&&${pv}.spotlights[0]?.vertical&&${pv}.inkParticles>3`),
    'the next line-only cue has a stationary vertical anchor and fresh stroke particles');
  await evaluate('setPlaybackIntent(false);audio.pause()');
  await capture('02-vertical');
  const duet=[
    {t:.2,text:'向着光',words:[{text:'向着',startTime:.2,endTime:.42},{text:'光',startTime:.5,endTime:3.2}]},
    {t:.2,text:'Hold on',words:[{text:'Hold ',startTime:.2,endTime:.42},{text:'on',startTime:.5,endTime:3.2}]},
    {t:4.8,text:'尾声'}
  ];
  await evaluate(`setLyrics(${JSON.stringify(duet)},'');`);
  await seek(.26);
  await set('stageParticle',1.5);
  await evaluate('setPlaybackIntent(true);playAudio()');
  audit.duet=await until(`(()=>{const v=${pv};return audio.currentTime>1.02&&v.spotlights.length===2&&
    v.inkByVoice.length===2&&v.inkByVoice.every(x=>x.count>0)?{inks:v.inkByVoice,spots:v.spotlights,shots:v.shots,reads:v.maskReads}:null})()`);
  assert(audit.duet&&audit.duet.inks.every(voice=>voice.count<=56)&&audit.duet.reads<=2&&
    audit.duet.spots.every(s=>audit.duet.shots.some(shot=>shot.index===s.index&&
      Math.abs(s.x-shot.x)<=shot.width/2+1&&Math.abs(s.y-shot.y)<=shot.height/2+1)),
    'both voices receive a bounded ink budget and their own projected focus');
  await capture('03-duet');
  await evaluate('setPlaybackIntent(false);audio.pause()');
  await seek(1.52);
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await seek(1.71);
  assert(await until(`${pv}.spotlights.length===0&&${pv}.inkParticles===0&&${pv}.voiceProgress?.length===2`),
    'reduced motion retains both real sweeps with no traveling accents');
  await call('Emulation.setEmulatedMedia',{features:[]});
  await seek(1.83);
  await wait(180);
  const media=await position();
  await evaluate(`ListeningStudio.openMenu('排演预览',true);true`);
  await wait(380);
  assert(await evaluate(`[...document.querySelectorAll('#panelTabs button')].every(b=>b.scrollWidth<=b.clientWidth+1)`),
    'the settings tabs accommodate all labels');
  await click('[data-preview-action="sustain"]');
  assert(await until(`${preview}?.pv?.spotlights.some(s=>s.text==='光')&&${preview}.pv.inkParticles>1`),
    'the sustain sample auditions real word lighting without seeking the player');
  await capture('04-sample');
  await click('[data-preview-action="play"]');
  await click('[data-preview-action="tune"]');
  await evaluate(`(()=>{const field=$('.studio-preview-tuning select');field.value='pvFocus';field.dispatchEvent(new Event('change'));
    const slider=$('#rehearsalPvRange');slider.value='0';slider.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  assert(await until(`${preview}.pv.tuning.focus===0&&${pv}.tuning.focus===1`),'preview changes stay in the draft');
  await capture('05-draft');
  audit.controls=await evaluate(`(()=>{const panel=$('#effectPanel').getBoundingClientRect();
    return [...document.querySelectorAll('.studio-preview-controls button:not([hidden])')].map(b=>{
      const r=b.getBoundingClientRect();
      return {action:b.dataset.previewAction,room:panel.bottom-r.bottom,
        hit:b.contains(document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5))};
    });})()`);
  assert(audit.controls.length===4&&audit.controls.every(b=>b.room>=0&&b.hit),
    'all four draft controls are fully visible and clickable without an extra scroll');
  await click('[data-preview-action="compare"]');
  assert(await until(`${preview}.pv.tuning.focus===1&&$('#rehearsalPvRange').disabled`),'comparison restores saved lighting in the same preview');
  await click('[data-preview-action="compare"]');
  assert(await until(`${preview}.pv.tuning.focus===0&&!$('#rehearsalPvRange').disabled`),'returning from comparison restores the adjusted light');
  await click('[data-preview-action="apply"]');
  assert(await until(`${pv}.tuning.focus===0&&JSON.parse(localStorage.getItem('ripple-listening-studio-v1')).pvFocus===0`),
    'Apply persists the lighting value on the main stage');
  assert(await position()===media,'audition, adjustment and Apply leave the song, position, speed and queue untouched');
  await click('#settingsSteps [data-step$="|舞台镜头"]');
  await click('#settingsGroup [data-step$="|舞台镜头"]');
  assert(await until(`$('#pv-control-pvFocus')?.value==='0'`),'the live studio opens with the applied spotlight setting');
  await evaluate(`$('#pv-control-pvFocus').focus()`);
  const key={key:'End',code:'End',windowsVirtualKeyCode:35};
  await call('Input.dispatchKeyEvent',{type:'keyDown',...key});
  await call('Input.dispatchKeyEvent',{type:'keyUp',...key});
  assert(await until(`${pv}.tuning.focus===1.5&&${pv}.spotlights.length===2&&$('#pv-control-pvFocus').getAttribute('aria-valuetext')==='150%'`),
    'keyboard adjustment updates both voices and announces the value');
  await capture('06-controls');
  await evaluate('ListeningStudio.closeMenu();true');
  assert(await position()===media,'closing the studio preserves playback identity');
};

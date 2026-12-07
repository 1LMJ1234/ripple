'use strict';

module.exports=async ({evaluate,call,assert,capture,wait,report,seek})=>{
  async function until(expression,limit=3800){
    for(const start=Date.now();Date.now()-start<limit;){
      const value=await evaluate(expression);
      if(value)return value;
      await wait(16);
    }
    return null;
  }
  const audit=report.overlap={};
  const left={t:1,text:'Hold the light',trans:'握住这束光',words:[
    {text:'Hold the ',startTime:1,endTime:1.51},{text:'light',startTime:2.17,endTime:3.55}
  ]};
  const right={t:1.8,text:'让远处的回声回答',trans:'Let the echo answer.',words:[
    {text:'让远处的',startTime:1.9,endTime:2.14},{text:'回声回答',startTime:2.2,endTime:4.4}
  ]};
  const next={t:6.1,text:'Now the room is still'};
  const lyrics=JSON.stringify([left,right,next]);
  const stateKey=()=>evaluate('JSON.stringify([state.tracks[state.current]?.id,state.trackSelectionGeneration,audio.currentSrc,audio.playbackRate,state.playQueue])');
  const play=()=>evaluate('setPlaybackIntent(true);playAudio()');
  const pause=()=>evaluate('setPlaybackIntent(false);audio.pause()');
  const visible=when=>until(`(()=>{const p=PVStage.inspect();return ${when}?{shots:p.shots,voices:p.voices,area:p.area,progress:p.voiceProgress}:null;})()`);
  await evaluate(`(async()=>{await EntryMotion.finished;await ListeningDesign.go('stage');Appearance.set('dark');
    ListeningStudio.set('stageStyle','pv');ListeningStudio.set('globalAppearance','words');ListeningStudio.set('appearanceScope','all');
    ListeningStudio.set('cameraStrength',.65);ListeningStudio.set('stageParticle',1);ListeningStudio.set('pvFitLyrics',true);
    setLyrics(${lyrics},'');})()`);
  const original=await stateKey();
  const axis=report.conditions.actual[0]<900?'y':'x';
  const span=axis==='x'?'width':'height';
  await seek(1.18);
  audit.center=await visible("p.voices?.join()==='0'");
  await seek(1.77);
  audit.approach=await visible("p.voices?.join()==='0'&&p.shots?.length===1");
  assert(audit.center&&audit.approach&&audit.center.shots[0][axis]-audit.approach.shots[0][axis]>26,
    'the first voice makes room before the second lyric is visible');
  await seek(2.42);
  audit.duet=await visible("p.voices?.join()==='0,1'&&p.voiceProgress?.length===2");
  assert(audit.duet&&audit.duet.shots.length===2,'overlapping timed originals both remain on the stage');
  const [a,b]=audit.duet.shots;
  assert(b[axis]-b[span]/2-a[axis]-a[span]/2>=10&&Math.abs(a[axis]-audit.approach.shots[0][axis])<18,
    'the two reading lanes are separated and the sustained voice does not jump at the onset');
  assert(await evaluate(`$('#pvStageCaption p').textContent===${JSON.stringify(left.text+'\n'+right.text)}&&
    $('#pvStageCaption small').textContent===${JSON.stringify(left.trans+'\n'+right.trans)}&&PVStage.inspect().trails===0`),
  'both captions retain the original order and the overlap never invents a rest');
  assert(await until(`!SceneTransitions.status().stageCopy&&!PVStage.inspect().transitioning`),'the stage settles before the visual audit');
  await capture('01-PV-overlapping-originals');
  await seek(2.67);
  const advanced=await visible("p.voiceProgress?.some(v=>v.index===0&&v.text==='light'&&v.progress>.33)");
  assert(advanced?.progress.every(v=>v.text===audit.duet.progress.find(before=>v.index===before.index)?.text
    &&v.progress>audit.duet.progress.find(before=>v.index===before.index)?.progress),'both voices continue their own word sweeps');

  await seek(2.07);
  await play();
  audit.accent=await until(`(()=>{const p=PVStage.inspect();return p.accentVoice===0&&p.glints>0?{time:audio.currentTime,count:p.glints}:null;})()`);
  assert(audit.accent?.time>=2.17&&audit.accent?.count<=8,'the earlier voice can emit its own bounded accent after the second voice enters');
  audit.fade=await visible("p.voices?.join()==='1'&&p.shots?.some(s=>s.index===0&&s.alpha<.9)");
  assert(audit.fade&&audit.fade.shots.length===2,'the ended voice fades while the other voice stays in its lane');
  audit.after=await visible("p.voices?.join()==='1'&&p.shots?.length===1&&audio.currentTime>=4.03");
  await pause();
  assert(audit.after&&Math.abs(audit.after.shots[0][axis]-(audit.after.area[axis]+audit.after.area[span]/2))<24,
    'the remaining voice glides back to the center');
  await seek(3.60);
  assert(await visible("p.voices?.join()==='1'&&p.shots?.map(s=>s.index).join()==='1'&&p.glints===0"),
    'seeking into the fade resolves directly to the surviving lyric');

  const held={...left,words:[left.words[0],{...left.words[1],endTime:4.82}]};
  await evaluate(`setLyrics(${JSON.stringify([held,right,next])},'');`);
  await seek(4.61);
  assert(await visible("p.voices?.join()==='0'&&p.shots?.map(s=>s.index).join()==='0'&&p.wordProgress?.text==='light'"),
    'the first voice stays active when the later voice finishes first');

  const pauseBetweenWords={...left,words:[left.words[0],{...left.words[1],startTime:4.45,endTime:5.2}]};
  await evaluate(`setLyrics(${JSON.stringify([pauseBetweenWords,right,next])},'');`);
  await seek(2.42);
  assert(await visible("p.voices?.join()==='1'&&p.shots?.map(s=>s.index).join()==='1'"),
    'an answer entirely inside a pause does not create a duet');

  await evaluate(`setLyrics(${lyrics},'');ListeningStudio.set('stageStyle','folio_ensemble')`);
  await seek(2.45);
  const folio=`document.querySelector('.folio-stage[data-layout="folio_ensemble"]')`;
  assert(await until(`(()=>{const h=${folio};return h?.querySelector('[data-index="0"][data-role="co-current"] .folio-line')&&
    h.querySelector('[data-index="1"][data-role="current"] .folio-line')?true:false;})()`),
  'the same authored overlap drives the letter layout');
  assert(await until(`!SceneTransitions.status().stageCopy`),'the letter layout releases the previous stage');
  assert(await evaluate(`Array.from(${folio}.querySelectorAll('.folio-duet > .folio-row')).every(row=>{
    const style=getComputedStyle(row);return style.borderTopColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage.startsWith('radial-gradient');})`),
  'the letter layout uses soft local lighting without solid card outlines');
  await capture('02-letter-layout-overlap');
  await seek(3.8);
  assert(await until(`!${folio}?.querySelector('[data-role="co-current"]')&&${folio}?.querySelector('[data-index="1"][data-role="current"]')?true:false`),
    'the letter layout follows the voiced ending even between lyric onsets');

  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await evaluate(`ListeningStudio.set('stageStyle','pv')`);
  await seek(2.44);
  assert(await visible("p.voices?.join()==='0,1'&&p.voiceProgress?.length===2&&p.tuning.motion===0&&p.glints===0"),
    'reduced motion keeps both sweeps and stops moving accents');
  assert(await stateKey()===original,'voice layouts, seeks, and styling keep the selected media and queue');
};

'use strict';

module.exports=async ({evaluate,call,assert,capture,wait,report,seek})=>{
  async function until(expression,limit=3500){
    for(const start=Date.now();Date.now()-start<limit;){
      const value=await evaluate(expression);
      if(value)return value;
      await wait(16);
    }
    return null;
  }
  const audit=report.duet={};
  const left={t:1,text:'Hold the light',trans:'握住这束光',words:[
    {text:'Hold the ',startTime:1,endTime:1.50},{text:'light',startTime:1.55,endTime:3.04}
  ]};
  const right={t:1,text:'我把回声留在这里',trans:'I leave the echo here.',words:[
    {text:'我把',startTime:1,endTime:1.26},{text:'回声',startTime:1.35,endTime:2.6},
    {text:'留在这里',startTime:2.8,endTime:3.65}
  ]};
  const cues=[left,right,right,right,right,{t:5,text:'Next line 共唱之后'},{t:5.16,text:'短句'}];
  const stateKey=()=>evaluate('JSON.stringify([state.tracks[state.current]?.id,state.trackSelectionGeneration,audio.currentSrc,audio.playbackRate,state.playQueue])');
  await evaluate(`(async()=>{await EntryMotion.finished;await ListeningDesign.go('stage');Appearance.set('dark');
    ListeningStudio.set('stageStyle','pv');ListeningStudio.set('globalAppearance','words');ListeningStudio.set('appearanceScope','all');
    ListeningStudio.set('pvFitLyrics',true);setLyrics(${JSON.stringify(cues)},'');})()`);
  const original=await stateKey();
  await seek(.38);
  assert(await until(`$('#pvStageCaption p').textContent==='前奏'&&PVStage.inspect().shots?.length===0`),'the lead-in holds the prelude without showing a future singer');
  await seek(1.91);
  audit.first=await until(`(()=>{const p=PVStage.inspect();return p.shots?.length===2&&p.voiceProgress?.some(x=>x.index===0)
    &&p.voiceProgress.some(x=>x.index===4)?{voices:p.voices,shots:p.shots,progress:p.voiceProgress,area:p.area}:null;})()`);
  assert(audit.first?.voices?.join()==='0,4','two simultaneous originals survive duplicate records between them');
  const [a,b]=audit.first.shots;
  const {area}=audit.first;
  assert([a,b].every(s=>s.x-s.width/2>=area.x-1&&s.x+s.width/2<=area.x+area.width+1
    &&s.y-s.height/2>=area.y-1&&s.y+s.height/2<=area.y+area.height+1),'both originals fit inside the reading area');
  const narrow=report.conditions.actual[0]<900;
  const gap=narrow?b.y-b.height/2-(a.y+a.height/2):b.x-b.width/2-(a.x+a.width/2);
  assert(gap>=10,'the two voices have a clear gutter in this window size');
  assert(await evaluate(`$('#pvStageCaption p').textContent===${JSON.stringify(left.text+'\n'+right.text)}&&
    $('#pvStageCaption small').textContent===${JSON.stringify(left.trans+'\n'+right.trans)}`),'the accessible caption and translations are ordered and deduplicated');
  assert(await until(`!SceneTransitions.status().stageCopy&&!PVStage.inspect().transitioning`),'the stage settles before the visual audit');
  await capture('01-PV-duet-two-voices');
  await seek(2.21);
  const later=await until(`(()=>{const progress=PVStage.inspect().voiceProgress||[];
    return progress.some(v=>v.index===0&&v.text==='light')&&progress.some(v=>v.index===4&&v.text==='声')?progress:null;})()`);
  assert(later?.some(v=>v.index===0&&v.progress>audit.first.progress.find(first=>first.index===0).progress)
    &&later.some(v=>v.index===4&&v.text==='声')&&audit.first.progress.some(v=>v.index===4&&v.text==='回'),
  'both voices advance independently on their real word times');

  await seek(4.77);
  await evaluate('setPlaybackIntent(true);playAudio()');
  assert(await until(`audio.currentTime>=5&&audio.currentTime<5.155&&PVStage.inspect().shots?.map(s=>s.index).join()==='5'`),
    'the fast next cue clears the outgoing duet in a single handoff');
  assert(await until(`audio.currentTime>=5.18&&PVStage.inspect().shots?.map(s=>s.index).join()==='6'`),'the following short cue stays readable');
  await evaluate('setPlaybackIntent(false);audio.pause();');

  const untimed={...right,words:undefined};
  await evaluate(`setLyrics(${JSON.stringify([left,untimed,{t:9,text:'Long gap if both singers have ended'}])},'');`);
  await seek(6.0);
  assert(await until(`$('#performanceStage').dataset.lyricSection==='singing'&&$('#pvStageCaption p').textContent.includes('Hold the light')&&PVStage.inspect().trails===0`),
    'missing word timing on one voice does not invent a vocal rest');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await seek(1.76);
  const start=await until(`PVStage.inspect().voiceProgress?.find(v=>v.index===0)?.progress`);
  await evaluate('setPlaybackIntent(true);playAudio()');
  assert(await until(`PVStage.inspect().voiceProgress?.some(v=>v.index===0&&v.progress>${start+.13})&&PVStage.inspect().tuning.motion===0&&PVStage.inspect().glints===0`),
    'a timed peer keeps sweeping in reduced motion even when the lead has line-only timing');
  await evaluate('setPlaybackIntent(false);audio.pause();');
  await capture('02-PV-duet-reduced-motion');
  assert(await stateKey()===original,'chorus, seek, and reduced motion retain the media selection and queue');
};

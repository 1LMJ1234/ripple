'use strict';
module.exports=async({evaluate:ev,wait,assert,report,capture})=>{
  const q=report.train={};
  await ev(`(async()=>{
    await EntryMotion.finished;
    Appearance.set('dark');setQuality('ultra',false);
    await ListeningDesign.go('immersive');applyMaterial('liquid');
    state.playMode='one';syncPlayModeButton();setPlaybackIntent(true);await playAudio();
    setLyrics([{t:.01,text:'最后一班车'},{t:4.4,text:'窗外还在下雨'}],'');
    await ListeningStudio.chooseScenicStage('rain_platform');
  })()`);
  const waitUntil=async(condition,ms)=>{
    const until=Date.now()+ms;
    while(Date.now()<until){
      if(await ev(condition))return true;
      await wait(60);
    }
    return false;
  };
  assert(await waitUntil("NarrativeScenes.frameReady('rain_platform')&&!NarrativeScenes.inspect().error&&!SceneTransitions.status().snapshot",12500),'station warmup finishes');
  await ev("showSceneOnly(true);true");
  const samples=()=>ev(`(()=>{
    const s=NarrativeScenes.inspect();
    return {train:s.train,at:s.clock,programs:s.scenicLight.programs,headlight:s.scenicLight.headlight,
      surfaces:s.surfaces,triangles:s.triangles,playing:state.playing&&!audio.paused,draws:s.drawCalls};
  })()`);
  assert(await waitUntil("NarrativeScenes.inspect().train.x>=-3",14000),'arrival reaches the platform');
  q.arrival=await samples();await capture('01-arrival');
  assert(q.arrival.train.windows===36&&q.arrival.train.beam&&q.arrival.headlight>=104&&q.arrival.draws<150&&q.arrival.triangles>30000,'cabin windows, running lights and the beam are active');
  assert(q.arrival.surfaces.uploaded===18&&q.arrival.surfaces.loaded===6&&q.arrival.surfaces.failed===0,'all station textures uploaded');
  assert(await waitUntil("NarrativeScenes.inspect().train.x>22",9400),'carriages pass');
  q.mid=await samples();await capture('02-carriages');
  assert(await waitUntil("!NarrativeScenes.inspect().train.visible",12500),'last carriage leaves');
  q.departure=await samples();await capture('03-departure');
  assert(q.departure.headlight===0&&!q.departure.train.beam,'headlight is dark off screen');
  assert(await waitUntil("NarrativeScenes.inspect().train.visible&&NarrativeScenes.inspect().train.x>=-37",14500),'ambient cycle resumes at track entry');
  q.next=await samples();
  assert(q.next.headlight>0&&q.next.headlight<105,'headlight returns gradually');
  assert(Object.values(q).every(s=>s.playing&&s.programs===q.arrival.programs),'no extra shaders or audio interruption on departure and return');
};

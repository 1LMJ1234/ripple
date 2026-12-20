'use strict';
// Real track, playback clock and shader. No overrides to the music envelope.
module.exports=async({evaluate:ev,seek,wait,assert,report,capture,call,fallback})=>{
  async function until(expression,ms=5000){
    for(let start=Date.now();Date.now()-start<ms;){
      const r=await ev(expression);
      if(r)return r;
      await wait(54);
    }
    return false;
  }
  const sound=()=>ev('JSON.stringify([SoundLab.inspect().prefs,state.eqGains,state.volume,state.playQueue,state.tracks[state.current].id])');
  await ev(`(async()=>{
    await EntryMotion.finished;Appearance.set("dark");applyMaterial("liquid");
    await SourceBrowser.original();await ListeningDesign.go("immersive");
    SoundLab.chooseDevice("headphones");SoundLab.chooseRoom("cinema");
    applyAmbientPreset("dusk_beacon",{announce:false,persist:false});setQuality("ultra",false);
    state.intensity=94;
  })()`);
  const path=fallback?'canvas':'webgl';
  const view='BeaconScene.inspect()';
  assert(await until(`${view}.mode==='${path}'&&${view}.coverTint&&!${view}.error&&!audio.paused&&!SceneTransitions.status().snapshot`),'cover palette reaches the visible coast on '+path);
  await ev('showSceneOnly(true);true');
  const full=process.env.RIPPLE_FULL_COAST==='1';
  await seek(full ? .5 :29);
  const baseline=await sound();
  assert(await until(`${view}.arc[2]>.83&&!${view}.reduced`),'cinema reaches the far field');
  await wait(850);await capture('coast');
  // Follow the audio clock to the tail. A 16.7 s wall timer after the
  // initial capture can end at the same moment as the final transition.
  const sample=`(()=>{
    const b=${view},cue=state.visualFeatures.passage;
    return {surf:b.surf,arc:b.arc,t:MusicSpace.clock(),cue,cover:b.coverTint,tier:b.tier,sparks:b.sparks,
      paused:audio.paused,ended:audio.ended,length:audio.duration};
  })()`;
  const trace=report.trace={first:null,last:null,reads:0,longestGap:0,maxContrast:0,maxLift:0,maxSurf:0,seconds:[]};
  let crest=false;
  const limit=Date.now()+(full?61500:31000);
  while(Date.now()<limit){
    const scan=await ev(sample);
    if(trace.first===null)trace.first=scan.t;
    if(trace.last!==null)trace.longestGap=Math.max(trace.longestGap,scan.t-trace.last);
    trace.last=scan.t;trace.reads++;
    trace.maxContrast=Math.max(trace.maxContrast,scan.cue.contrast);
    trace.maxLift=Math.max(trace.maxLift,scan.cue.lift);
    trace.maxSurf=Math.max(trace.maxSurf,scan.surf[3]);
    if(!trace.seconds.length||Math.floor(scan.t)>trace.seconds.at(-1)[0]){
      trace.seconds.push([Math.floor(scan.t),+scan.cue.contrast.toFixed(3),scan.cue.sequence,+scan.surf[3].toFixed(3)]);
    }
    if(scan.surf[3]>=.42&&scan.cue.lift>=.4){crest=scan;break;}
    if(scan.ended||scan.t>=scan.length-.15||scan.t<trace.first-.4)break;
    await wait(54);
  }
  report.crest=crest;
  assert(!!crest,'music moves the reflected light without a pointer');
  await capture('crest');
  assert(crest.cover&&crest.surf[2]>.36&&crest.surf[3]<=crest.cue.lift+.001,'crest uses the cached artwork and the playback envelope');
  assert(await sound()===baseline,'the crest does not write tone, selected room, gain or transport state');
  await seek(21);
  assert(await until(`${view}.surf[3]===0`),'seek clears the previous crest');
  await ev("SoundLab.chooseRoom('stage');SoundLab.set({yaw:60});true");
  report.stage=await until(`(()=>{
    const a=${view}.arc,s=SoundLab.visual(),weight=.44+.56*s.intensity;
    const target=[s.width*weight,s.depth*weight,s.yaw];
    return s.active&&s.yaw>.4&&a[1]>.73&&a[2]<.45&&target.every((n,i)=>Math.abs(n-a[i+1])<.005)&&{a,target};
  })()`);
  assert(!!report.stage,'listener angle and width track the effective stage output after spatial mix');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  try{
    assert(await until(`${view}.reduced&&${view}.surf[3]===0&&${view}.sparks===0`),'reduced motion suppresses foam and musical light');
  }finally{await call('Emulation.setEmulatedMedia',{features:[]});}
  if(!fallback)assert(await ev("NextScenes.surface().getContext('webgl2').getError()===0"),'no WebGL errors');
};

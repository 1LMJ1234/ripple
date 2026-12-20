'use strict';
// Run against the real clock, decoder and FFT. No injected envelopes.
module.exports=async({evaluate,assert,capture,wait,report,call,seek,fallback})=>{
  async function ready(expr,description,timeout=4500){
    const start=Date.now();
    while(!await evaluate(expr)&&Date.now()-start<timeout)await wait(75);
    assert(await evaluate(expr),description);
  }
  const image=()=>evaluate(`(()=>{const {space,kind,frames,day,section,levels,source,quiet,error,animated}=DailyLight.inspect();
    return {time:MusicSpace.clock(),cue:{...state.visualFeatures.passage},space,section,kind,frames,day,levels,source,quiet,error,animated};
  })()`);
  const sound=()=>evaluate(`(()=>{const info=SoundLab.inspect();
    return {prefs:info.prefs,eq:state.eqGains,writes:info.writes,id:state.tracks[state.current].id,volume:state.volume};
  })()`);
  await evaluate("Appearance.set('dark');applyMaterial('liquid');SoundLab.chooseDevice('headphones');SoundLab.chooseRoom('natural');SourceBrowser.original()");
  await ready("state.tracks[state.current]?.source==='studio'&&!audio.paused&&DailyLight.inspect().source==='cover'&&audio.currentTime>.3",'packaged original plays with cover palette');
  await wait(720);
  report.natural=await image();
  assert(!report.natural.error&&report.natural.kind===(fallback?'2d':'webgl2'),'correct renderer initialized');
  assert(report.natural.space[0]>.18&&report.natural.space[1]<.14,'natural setting gives an intimate orbit');
  const a=await sound();
  await capture('near');
  let peak=0,above=0,points=[],crest;
  const limit=Date.now()+42000;
  while(Date.now()<limit){
    const live=await image();
    peak=Math.max(peak,live.cue.contrast);
    if(live.cue.contrast>.45)above++;
    if(!points.length||live.time-points.at(-1).t>.36)points.push({t:+live.time.toFixed(2),contrast:+live.cue.contrast.toFixed(3),event:live.cue.sequence});
    if(live.cue.sequence>0&&live.cue.phase>.38&&live.cue.phase<.64&&live.section[1]>.28){
      crest=live;break;
    }
    await wait(85);
  }
  report.analysis={peak,above,points,crest};
  assert(!!crest,'a sustained change on the real recording reaches the visible crest');
  await capture('arrival');
  assert(Math.abs(crest.cue.lift-crest.section[1])<.001,'geometry follows the live section envelope');
  const b=await sound();
  assert(JSON.stringify(a)===JSON.stringify(b),'passage detection writes no EQ, sound profile or master volume');
  await seek(19);
  await wait(150);
  const afterSeek=await image();
  assert(!afterSeek.cue.sequence&&afterSeek.section[1]===0,'seek resets the novelty history and particles');
  await evaluate("SoundLab.chooseRoom('stage')");
  await wait(1040);
  report.stage=await image();
  await capture('wide');
  await evaluate("SoundLab.chooseRoom('cinema')");
  await wait(1120);
  report.cinema=await image();
  await capture('deep');
  assert(report.stage.space[0]>report.natural.space[0]+.4&&report.stage.space[0]>report.cinema.space[0],'stage widens the arc with the same recording');
  assert(report.cinema.space[1]>report.stage.space[1]+.35&&report.cinema.space[3]>.8,'cinema deepens and scatters the rear arcs');
  await evaluate("SoundLab.set({yaw:-64});Appearance.set('light');applyMaterial('frosted')");
  await wait(930);
  report.light=await image();
  assert(report.light.day&&report.light.space[2]<-.6,'listener rotation drives the light-theme projection');
  await capture('day');
  const c=await sound();
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  try {
    await ready('DailyLight.inspect().quiet&&!DailyLight.animating()','reduced motion takes priority');
    await wait(460);
    const held=await image();await wait(560);
    const still=await image();
    assert(held.frames===still.frames&&still.section[1]===0&&still.levels.every(n=>n===0),'still view stops drawing and suppresses swells');
    assert(JSON.stringify(c)===JSON.stringify(await sound()),'theme and motion never reset the chosen sound');
  } finally {await call('Emulation.setEmulatedMedia',{features:[]});}
  await evaluate("SoundLab.set({enabled:false});Appearance.set('dark')");
  await wait(1350);
  assert((await image()).space.every(n=>Math.abs(n)<.006),'bypass releases all visual spatial offsets');
  if(!fallback)assert(await evaluate("$('#dailyLight').getContext('webgl2').getError()===0"),'geometry and particle passes are GL-error free');
};

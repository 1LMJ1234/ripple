'use strict';
const measureRooms=require('./space-meter');
module.exports=async({evaluate,assert,capture,wait,report,click,call})=>{
  const ready=async(predicate,desc,ms=4200)=>{
    const start=Date.now();
    while(!await evaluate(predicate)&&Date.now()-start<ms)await wait(60);
    assert(await evaluate(predicate),desc);
  };
  const snapshot=()=>evaluate(`(()=>{
    const {opened,prefs:p,graph:g,paints}=SoundLab.inspect();
    return {opened,playing:!audio.paused,time:audio.currentTime,id:state.tracks[state.current].id,trial:SoundReference.active(),
      elapsed:SoundReference.elapsed(),lines:state.lyrics.length,queue:state.playQueue.length,mode:g?.mode,nodes:g?.nodes,created:g?.created,
      panners:g?.panners,trim:g?.trimDb,cross:g?.cross,rear:g?.rear,
      device:p.device,yaw:p.yaw,depth:p.depth,intensity:p.intensity,softness:p.softness,adjust:p.enabled,paints,
      master:state.masterGain.gain.value,guard:state.peakGuard.inspect(),rate:state.audioContext.sampleRate};
  })()`);
  await evaluate("audio.loop=true;state.volume=50;applyMasterGain();Appearance.set('dark');applyMaterial('liquid');setPlaybackIntent(true);playAudio()");
  await wait(660);
  await click('#dailySound');
  await ready('SoundLab.inspect().opened&&state.peakGuard.inspect().mode==="linked"','audio worklet and sound lab are active');
  await click('[data-tune=headphones]');
  await ready("SoundLab.inspect().prefs.device==='headphones'",'headphone pill commits the selected device');
  await click('[data-sound-tab=effects]');
  assert(await evaluate(`(()=>{
    const buttons=[...document.querySelectorAll('[data-sound-preset]')];
    return buttons.length===26&&new Set(buttons.map(el=>el.dataset.soundPreset)).size===26&&
      buttons.every(el=>SoundLabCore.preset(el.dataset.soundPreset)&&el.querySelector('svg'));
  })()`),'twenty-six distinct preset cards use the real DSP settings');
  const beforeFilter=await evaluate("JSON.stringify(SoundLab.inspect().prefs)");
  await click('[data-preset-filter=beat]');
  assert(await evaluate(`document.querySelectorAll('[data-sound-preset]:not([hidden])').length===5`)&&
    await evaluate("JSON.stringify(SoundLab.inspect().prefs)")===beforeFilter,'filtering by genre keeps playback settings');
  await click('[data-sound-preset=club]');
  assert(await evaluate(`SoundLab.inspect().prefs.impact===86&&document.querySelector('[data-sound-out=impact]').textContent==='+4.3 dB'`),'club setting drives a new low-frequency filter');
  await click('[data-preset-filter=space]');
  await click('[data-sound-preset=vault]');
  assert(await evaluate('Math.abs(SoundLab.inspect().graph.late-.345*.36*.99**2)<1e-6&&SoundLab.inspect().graph.late>SoundLab.inspect().graph.early&&SoundLab.inspect().prefs.envelope===100'),'vault keeps the delayed arrival dominant at the calibrated headphone centre send');
  await click('[data-preset-filter=all]');
  await click('[data-sound-preset=cinema]');
  const fastPresets=await evaluate(`(()=>{
    const compare=document.querySelector('#soundCompare');
    document.querySelector('[data-sound-preset=calm]').click();
    document.querySelector('[data-sound-preset=cinema]').click();
    compare.click();const before=SoundLab.inspect().prefs;
    compare.click();const after=SoundLab.inspect().prefs;
    return before.depth===26&&before.softness===56&&after.depth===78&&after.softness===0;
  })()`);
  assert(fastPresets,'rapid preset choices compare the last two sounds in order');
  await wait(340);
  await capture('presets');
  await click('[data-sound-tab=field]');
  await wait(330);
  report.headphones=await snapshot();
  const hp=report.headphones;
  assert(hp.mode==='headphones'&&hp.panners===2&&hp.cross>0&&hp.rear>0,'only two rear headphone channels use HRTF, with low-band crossfeed');
  assert(hp.guard.frames===Math.round(hp.rate*.003)&&hp.guard.watch,'linked peak protection is aligned to the output sample rate');
  assert(hp.trim>=0&&hp.trim<2&&hp.nodes>0&&hp.nodes<90,'cinema is active without the former broadband attenuation');
  assert(await evaluate('document.querySelector("#soundLab").scrollWidth<=document.querySelector("#soundLab").clientWidth+1'),'no horizontal overflow in the sound lab');
  await capture('headphones');
  const compare=()=>evaluate("document.querySelector('#soundCompare').click();SoundLab.inspect().prefs");
  const right=(type,autoRepeat=false)=>call('Input.dispatchKeyEvent',{type,key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39,autoRepeat});
  await evaluate("document.querySelector('[data-sound=yaw]').focus({preventScroll:true})");
  await right('keyDown');await right('keyDown',true);await right('keyUp');
  assert((await snapshot()).yaw===hp.yaw+2&&(await compare()).yaw===hp.yaw,'one held key compares against the original angle');
  const dragPoints=await evaluate(`(()=>{
    const svg=document.querySelector('.sound-field');
    svg.scrollIntoView({block:'center',behavior:'instant'});
    return [[300,155],[344,134],[372,91]].map(([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());
      return {x:p.x,y:p.y};});
  })()`);
  const send=(type,p,buttons)=>call('Input.dispatchMouseEvent',{type,...p,button:'left',buttons,clickCount:1});
  await send('mousePressed',dragPoints[0],1);
  await send('mouseMoved',dragPoints[1],1);
  await wait(510);
  await send('mouseMoved',dragPoints[2],1);
  await send('mouseReleased',dragPoints[2],0);
  report.drag=await snapshot();
  assert(report.drag.yaw>=31&&report.drag.yaw<=34&&Math.abs(report.drag.depth-79)<=1,'pointer drag controls depth and rotation in SVG coordinates');
  assert(report.drag.created===hp.created,'continuous drag reuses the existing audio nodes');
  const origin=await compare(),edited=await compare();
  assert(origin.yaw===hp.yaw&&origin.depth===hp.depth&&edited.yaw===report.drag.yaw&&edited.depth===report.drag.depth,'one drag retains its origin across a pause in movement');
  await send('mousePressed',dragPoints[1],1);
  await send('mouseMoved',dragPoints[0],1);
  await send('mouseReleased',dragPoints[0],0);
  const second=await snapshot(),first=await compare();
  assert(Math.abs(second.depth-50)<=1&&first.yaw===report.drag.yaw&&first.depth===report.drag.depth,'a second drag has a separate comparison point');
  await wait(270);
  await click('#soundReference');
  await ready('SoundReference.active()&&SoundReference.elapsed()>.29&&audio.paused','reference player holds the main song in place');
  report.reference=await snapshot();
  const held=report.reference;
  await capture('reference');
  await click('[data-tune=speakers]');
  await wait(470);
  report.speakers=await snapshot();
  const desk=report.speakers;
  // rear is a send BEFORE the HRTF or stereo panner. Comparing its value
  // across two unlike panners (and different drag depths) cannot tell which
  // output has the stronger reflection. Check the rendered outputs below.
  assert(desk.mode==='speakers'&&desk.panners===0&&desk.cross===0&&desk.rear>0&&desk.created>hp.created,
    'loudspeakers switch to a separate stereo graph without headphone crossfeed');
  assert(Math.abs(desk.rear/(desk.intensity*desk.depth/1e4)-.140)<1e-6,
    'speaker send is calibrated to the current depth and intensity');
  assert(desk.yaw===0&&report.drag.yaw!==0,'an uncalibrated speaker pair starts centered');
  assert(desk.trial&&desk.elapsed>held.elapsed&&Math.abs(desk.time-held.time)<.06,'a live device change does not advance the held track');
  await click('[data-sound-tab=effects]');
  await click('[data-sound-preset=calm]');
  await click('[data-sound-tab=field]');
  await wait(260);
  report.calm=await snapshot();
  assert(report.calm.softness===56&&report.calm.depth===26,'long listening preset applies the treble and depth parameters');
  await click('[data-tune=headphones]');
  await wait(240);
  const recalled=await snapshot();
  assert(recalled.yaw===report.drag.yaw&&recalled.depth===report.drag.depth&&recalled.softness===0,'returning to headphones recalls the edited position');
  await click('[data-tune=speakers]');
  await wait(330);
  assert((await snapshot()).softness===56,'independent speaker settings survive a round trip');
  assert(await evaluate('JSON.parse(localStorage.getItem("ripple-sound-per-device-v1")).headphones.yaw!==0'),'the saved device bank includes headphone changes');
  await click('#soundLabToggle');
  await wait(260);
  assert(!(await snapshot()).adjust,'bypass comparison works with a temporary source');
  await click('#soundLabToggle');
  assert((await snapshot()).adjust,'restoring the effect preserves the device');
  await click('#soundReference');
  await ready('!SoundReference.active()&&!audio.paused','stopping the reference resumes playback');
  report.returned=await snapshot();
  const after=report.returned;
  assert(after.id===held.id&&after.queue===held.queue&&after.lines===held.lines,'original lyric and queue stay intact');
  assert(after.master===hp.master&&after.time>=held.time-.05&&after.time<held.time+1,'no master gain jump, seek or skip');
  await evaluate('setPlaybackIntent(false);audio.pause();Appearance.set("light");applyMaterial("frosted")');
  await click('#soundReference');
  await ready('SoundReference.active()&&SoundReference.elapsed()>.17','a paused track can start a separate audition');
  await wait(420);await capture('speakers');
  await click('#soundLabClose');
  await wait(400);
  const closed=await snapshot();
  assert(!closed.trial&&!closed.opened&&!closed.playing&&!closed.guard.watch,'closing tears down audition and meters without unexpectedly unpausing');
  await wait(340);
  assert((await snapshot()).paints===closed.paints,'meter rendering is dormant after closing');
  await click('#dailySound');
  await click('#soundReference');
  await ready('SoundReference.active()&&SoundReference.elapsed()>.15','a second visit can restart the reference');
  await evaluate('selectTrack(1,true,{deferEnrichment:true})');
  await ready('!audio.paused&&!SoundReference.active()&&state.current===1','starting another track releases the reference');
  await click('#soundLabClose');
  assert(await evaluate('!audio.paused&&state.current===1'),'closing after a track change keeps the new track playing');
  const {rows}=await evaluate('('+measureRooms.toString()+')(['+hp.rate+'])');
  const preset=device=>rows.find(r=>r.device===device&&r.name==='preset');
  const phones=preset('headphones'),speakers=preset('speakers');
  report.reflections={rate:hp.rate,preset:'cinema',headphones:phones.reflection,speakers:speakers.reflection};
  assert(phones.panners===2&&speakers.panners===0&&speakers.reflection> -48&&speakers.reflection<phones.reflection,
    'with the same cinema preset, the speaker output has less impulse energy from 1 to 20 ms than the binaural output');
  assert(speakers.limits.high<3&&speakers.limits.low> -3&&speakers.tail< -65,
    'speaker preset has bounded side response and a short impulse tail');
};

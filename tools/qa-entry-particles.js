'use strict';

// The native window runs with --mute-audio. Inspect the synthesized voice and
// routing while leaving the desktop and the user's real player profile alone.
module.exports=async({evaluate,assert,capture,wait,report})=>{
  await evaluate('EntryMotion.finished.then(()=>true)');
  await wait(200);
  report.launch=await evaluate('({chime:EntryChime.inspect(),portal:EntryPortal.inspect(),style:ListeningPersonalization.inspect().entryStyle})');
  assert(report.launch.portal.firstVisibleFrameMs!==null,'a visible frame was painted during startup');
  assert(report.launch.chime.started===1,'the new profile schedules exactly one startup chord');
  await evaluate("Appearance.set('dark');ListeningPersonalization.set('entryPace',1900);EntryMotion.start({preview:true});true");
  await wait(230);
  await capture('01-grooves');
  report.entry=await evaluate('EntryPortal.inspect()');
  assert(report.entry.drawn>100&&report.entry.active,'moving grooves are visible in preview');
  await wait(350);await capture('02-material');
  assert(await evaluate('EntryChime.inspect().started===2'),'preview plays one chord');
  await evaluate('EntryMotion.cancel();state.muted=true;applyMasterGain();EntryMotion.start({preview:true});true');
  await wait(80);
  assert(await evaluate('!EntryChime.inspect().active&&EntryChime.inspect().started===2'),'mute suppresses chord');
  await evaluate("EntryMotion.cancel();state.muted=false;state.volume=0;EntryMotion.start({preview:true});true");
  assert(await evaluate('!EntryChime.inspect().active'),'zero volume skips the audio context');
  await evaluate("EntryMotion.cancel();state.volume=55;ListeningPersonalization.set('entrySound',false);EntryMotion.start({preview:true});true");
  assert(await evaluate('!EntryChime.inspect().active&&EntryPortal.inspect().active'),'sound can be disabled independently');
  await evaluate("EntryMotion.cancel();ListeningPersonalization.set('entrySound',true);Appearance.set('light');");
  await wait(330);
  await evaluate(`for(const id of ['play','next','likeButton']){
    const b=document.getElementById(id),r=b.getBoundingClientRect();
    ParticleMotes.interact(b,r.left+r.width/2,r.top+r.height/2);
  }`);
  await capture('03-controls');
  const state=await evaluate('ParticleMotes.inspect()');
  assert(['playback','skip','favorite'].every(f=>state.families[f]>0),'all three transport reactions are present');
  await evaluate("WindowMotion.exit('close');true");await wait(140);await capture('04-close');
  const exit=await evaluate('ParticleMotes.inspect()');
  assert(exit.windowLight==='close'&&exit.paintedMotes>40,'particles converge on close');
  await evaluate('WindowMotion.reset();true');
  assert(await evaluate('!WindowMotion.inspect().pending&&!ParticleMotes.inspect().motes&&!EntryPortal.inspect().active'),'interrupted exit leaves no stale overlay or particles');
};

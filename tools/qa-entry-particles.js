'use strict';

// The native window runs with --mute-audio. Inspect the synthesized voice and
// routing while leaving the desktop and the user's real player profile alone.
module.exports=async({evaluate,assert,capture,wait,report,click,key})=>{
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
  await evaluate("EntryMotion.cancel();UiLayout.openDestination('visual:#entryLayoutSettings');true");
  await wait(470);
  await evaluate("$('#previewEntrySound').scrollIntoView({block:'center',behavior:'instant'});true");
  await wait(190);
  await capture('02-sound');
  await click('#previewEntrySound');
  assert(await evaluate("EntryChime.inspect().active&&EntryChime.inspect().started===3&&!ListeningPersonalization.inspect().entrySound&&$('#previewEntrySound').textContent==='停止试听'&&!EntryPortal.inspect().active"),'sound preview runs without entry animation or changing the preference');
  await click('#previewEntrySound');
  assert(await evaluate("!EntryChime.inspect().active&&$('#previewEntrySound').textContent==='试听启动音'"),'the same button can dismiss the chord');
  await evaluate("state.muted=true;applyMasterGain();true");
  await click('#previewEntrySound');
  assert(await evaluate("!EntryChime.inspect().active&&EntryChime.inspect().started===3"),'manual preview respects mute');
  await evaluate("state.muted=false;applyMasterGain();ListeningPersonalization.set('entrySound',true);true");
  await click('#previewEntrySound');
  await click('[data-pref="entrySound"]');
  assert(await evaluate("!EntryChime.inspect().active&&!ListeningPersonalization.inspect().entrySound&&EntryChime.inspect().started===4"),'disabling sound also ends a current preview');
  await evaluate("ListeningPersonalization.set('entrySound',true);closePanel();Appearance.set('light');true");
  await wait(440);
  await evaluate("EntryMotion.start({preview:true});true");
  await wait(60);
  await key('Escape','Escape',27);
  assert(await evaluate("!EntryMotion.inspect().active&&!EntryChime.inspect().active&&EntryChime.inspect().started===5"),'skipping entry releases both picture and sound');
  await wait(330);
  // The shortest action lasts 265 ms. Record the first live frame before
  // asking the compositor to copy and encode the full-resolution PNG.
  const frame=report.controls=await evaluate(`(async()=>{
    const accepted=[];
    for(const id of ['play','next','likeButton']){
      const b=document.getElementById(id),r=b.getBoundingClientRect();
      accepted.push(ParticleMotes.interact(b,r.left+r.width/2,r.top+r.height/2));
    }
    const start=performance.now();
    let view;
    do{
      await new Promise(requestAnimationFrame);
      view=ParticleMotes.inspect();
    }while(performance.now()-start<210&&(view.paintedMotes<3||performance.now()-start<35));
    return {accepted,at:performance.now(),elapsed:performance.now()-start,
      families:view.families,painted:view.paintedMotes};
  })()`);
  await capture('03-controls');
  frame.after=await evaluate('({at:performance.now(),families:ParticleMotes.inspect().families})');
  assert(frame.painted>=3&&['playback','skip','favorite'].every(f=>frame.families[f]>0),'all three transport reactions are present on a painted frame');
  // Read the visible effect while it runs. PNG transfer can outlast the exit.
  const exit=report.departure=await evaluate(`(async()=>{
    WindowMotion.exit('close');
    const start=performance.now();
    let view;
    do{
      await new Promise(requestAnimationFrame);view=ParticleMotes.inspect();
    }while(performance.now()-start<450&&(view.paintedMotes<41||performance.now()-start<102));
    return {...view,elapsed:performance.now()-start};
  })()`);
  await capture('04-close');
  assert(exit.windowLight==='close'&&exit.paintedMotes>40,'a wave of particles detaches on close');
  await evaluate('WindowMotion.reset();true');
  assert(await evaluate('!WindowMotion.inspect().pending&&!ParticleMotes.inspect().motes&&!EntryPortal.inspect().active'),'interrupted exit leaves no stale overlay or particles');
};

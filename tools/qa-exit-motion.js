'use strict';
module.exports=async({evaluate:ev,assert,click,key,wait,capture,report})=>{
  await ev(`(async()=>{await EntryMotion.finished;await ListeningDesign.go('standard');
    Appearance.set('dark');await SourceBrowser.original()})()`);
  await wait(950);
  const idle='!WindowMotion.inspect().pending&&!document.querySelector("#windowExitSurface")';
  const playing=await ev('[state.tracks[state.current]?.source,audio.currentTime,state.trackSelectionGeneration]');
  assert(playing[0]==='studio'&&playing[1]>0,'original score already playing');
  await ev("UiLayout.openDestination('visual:#entryLayoutSettings');true");
  await wait(500);
  await ev("$('#previewExitMotion').scrollIntoView({behavior:'instant',block:'center'});true");
  await wait(180);await capture('settings');
  report.grain=await ev("(()=>{const {grainReady,grainPixels}=ParticleMotes.inspect();return {grainReady,grainPixels};})()");
  await click('#previewExitMotion');
  assert(await ev('WindowMotion.inspect().previewing'),'preview uses the actual exit overlay');
  await key('Escape','Escape',27);
  assert(await ev(idle+'&&document.body.classList.contains("panel-open")'),'Escape cancels the preview and keeps the settings open');
  await ev('closePanel();true');await wait(550);
  for(const theme of ['dark','light']){
    await ev("Appearance.set('"+theme+"');true");await wait(520);
    const draw=await ev(`(async()=>{
      WindowMotion.previewExit();
      const start=performance.now();
      while(performance.now()-start<135)await new Promise(requestAnimationFrame);
      const c=$('#moteLayer'),ctx=c.getContext('2d');
      const alpha=x=>ctx.getImageData(Math.round(x*c.width),Math.round(c.height*.12),1,1).data[3];
      return {left:alpha(.06),right:alpha(.94),view:ParticleMotes.inspect(),elapsed:performance.now()-start};
    })()`);
    report[theme]=draw;
    await capture('dissolve-'+theme);
    assert(draw.left<100&&draw.right>155&&draw.view.paintedMotes>35,'upper right dissolves first in '+theme);
    assert(draw.view.additive===(theme==='dark')&&draw.view.motes<=draw.view.windowCapacity,'bounded themed particles in '+theme);
    await wait(920);
    assert(await ev(idle+'&&!audio.paused&&state.trackSelectionGeneration==='+playing[2]+'&&audio.currentTime>'+playing[1]),'preview restores playback and the interactive surface in '+theme);
  }
  await ev('state.comfortMotion=true;syncComfortMotion();WindowMotion.previewExit()');
  assert(await ev(idle),'comfort mode skips the exit effect');
  await ev('state.comfortMotion=false;syncComfortMotion();true');
  await ev("WindowMotion.exit('minimize');true");
  assert(await ev('ParticleMotes.inspect().windowLight==="minimize"'),'minimizing keeps its separate gather');
  await ev('WindowMotion.reset();true');
  assert(await ev(idle),'cancelled minimize releases its veil');
  // Exclude screenshot readback and CDP round-trips from setup/frame timings.
  report.timing=await ev(`(async()=>{
    Appearance.set('dark');setQuality('ultra',false);
    await new Promise(r=>setTimeout(r,420));
    const samples=[];
    for(let i=0;i<4;i++){
      await new Promise(requestAnimationFrame);
      const warm=ParticleMotes.inspect().grainReady;
      const then=performance.now(),done=WindowMotion.exit('close',true),setup=performance.now()-then;
      let last=then,first;
      const gaps=[];
      while(last-then<626){
        await new Promise(requestAnimationFrame);
        const at=performance.now();
        if(!first)first=at-then;
        else gaps.push(at-last);
        last=at;
      }
      const quantile=f=>Math.round((gaps[Math.floor(f*gaps.length)]||0)*100)/100;
      gaps.sort((a,b)=>a-b);
      const ok=await done;
      samples.push({ok,warm,setup:+setup.toFixed(2),first:+first.toFixed(2),frames:gaps.length+1,median:quantile(.5),p95:quantile(.95),max:quantile(.999)});
      WindowMotion.reset();
      await new Promise(r=>setTimeout(r,185));
    }
    return samples;
  })()`);
  assert(report.timing.every(v=>v.ok&&v.frames>1)&&await ev(idle),'repeated full-resolution sweeps finish and release their masks');
};

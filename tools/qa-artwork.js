'use strict';

module.exports=async({evaluate,assert,capture,wait,report})=>{
  const audit=report.artwork={};
  const identity=()=>evaluate('JSON.stringify([state.tracks[state.current].id,state.trackSelectionGeneration,audio.currentSrc,state.playQueue])');
  await evaluate(`(async()=>{
    await EntryMotion.finished;
    await ListeningDesign.go('standard');
    setLyrics([{t:0,text:'沿着光走回唱片架'},{t:3,text:'再听一次'}],'');
    document.querySelector('#play').focus({preventScroll:true});
  })()`);
  await evaluate("replacePlayQueue([state.tracks[1].id]);");
  const original=await identity();
  audit.forward=await evaluate(`(()=>{
    const before=$('#cover').getBoundingClientRect().toJSON();
    ListeningDesign.go('immersive');
    const copy=$('.motion-artwork'),anim=copy?.getAnimations()[0];
    const target=$('#cover').getBoundingClientRect().toJSON();
    return {before,target,count:document.querySelectorAll('.motion-artwork').length,
      frames:anim?.effect.getKeyframes().length,duration:anim?.effect.getTiming().duration,
      play:$('#play').getAnimations().find(a=>a.effect.getKeyframes().some(f=>f.translate))?.effect.getTiming().duration};
  })()`);
  assert(audit.forward.count===1&&audit.forward.frames>=20,'the shared player cover follows a continuous path to its new bounds');
  // Sample a known intermediate frame even on a slow first compositor frame.
  audit.reverse=await evaluate(`(()=>{
    const copy=$('.motion-artwork');
    const rect=node=>node.getBoundingClientRect().toJSON();
    const anim=copy.getAnimations()[0];
    anim.pause();anim.currentTime=anim.effect.getTiming().duration*.46;
    const old=rect(copy),control=rect($('#play'));
    ListeningDesign.go('standard');
    const next=$('.motion-artwork');
    return {same:next===copy,old,now:rect(next),control,button:rect($('#play')),count:document.querySelectorAll('.motion-artwork').length};
  })()`);
  const delta=(a,b)=>Math.max(...['x','y','width','height'].map(k=>Math.abs(a[k]-b[k])));
  const r=audit.reverse;
  assert(delta(r.old,audit.forward.before)>4&&delta(r.old,audit.forward.target)>4,'the actual cover is in flight between both layouts');
  assert(r.same&&r.count===1&&delta(r.old,r.now)<1,'reversal retains the moving cover and its exact visible geometry');
  assert(delta(r.control,r.button)<2,'the play control continues from its visible frame');
  await evaluate("ListeningDesign.go('standard')");
  await evaluate("void ListeningDesign.go('lyrics')");
  await capture('01-artwork-to-reader');
  await evaluate("ListeningDesign.go('lyrics')");
  await evaluate("void ListeningDesign.go('vinyl')");
  await wait(94);
  await evaluate("ListeningDesign.go('standard')");
  assert(await evaluate('!UiMotion.status().artwork&&!document.querySelector(".motion-artwork,.motion-artwork-muted")&&!ParticleMotes.inspect().artworkTrail'),
    'reader and turntable interruptions restore all real surfaces and release the trail');
  await evaluate("ListeningDesign.go('collage')");
  audit.wall=await evaluate(`(()=>{
    const from=ListeningDesign.artworkSurface()?.node?.getBoundingClientRect().toJSON();
    ListeningDesign.go('standard');
    const copy=$('.motion-artwork');
    return {from,copy:copy?.getBoundingClientRect().toJSON(),frames:copy?.getAnimations()[0]?.effect.getKeyframes().length};
  })()`);
  assert(audit.wall.from&&audit.wall.frames>=20&&delta(audit.wall.from,audit.wall.copy)<1,
    'leaving the collage starts at the current poster without a second cover');
  await evaluate("ListeningDesign.go('standard')");
  await evaluate("switchView('library')");
  await wait(88);
  await evaluate("switchView('player')");
  await wait(650);
  assert(await evaluate('!document.querySelector(".motion-artwork,.motion-artwork-muted")&&Number(getComputedStyle($("#cover")).opacity)>.95'),
    'a rapid library return restores the cover');
  assert(await identity()===original,'mode changes preserve the audio source, selection and queue');
};

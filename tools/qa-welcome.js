'use strict';
// Exercise first use with an empty library, via the same guide API used at
// startup. Background sessions do not display a modal automatically.
module.exports=async({evaluate:ev,capture,assert,wait,click,key,report})=>{
  const until=async(expr,description,ms=5400)=>{
    const start=Date.now();while(Date.now()-start<ms&&!await ev(expr))await wait(55);
    assert(!!await ev(expr),description);
  };
  await ev("Appearance.set('dark');applyMaterial('liquid');state.volume=0;applyMasterGain();ListeningGuide.open()");
  await wait(500);
  assert(await ev('ListeningGuide.inspect().open&&!state.tracks.length&&audio.paused'),'the guide opens before the first import without starting playback');
  report.pages=[];
  for(let i=0;i<4;i++){
    if(i>0)await click('#guideNext');
    if(i===2)await ev('Appearance.set("light");applyMaterial("frosted")');
    await wait(435);
    const metrics=await ev(`(()=>{
      const d=$('#listeningGuide'),r=d.getBoundingClientRect(),text=d.querySelector('.guide-content');
      const buttons=Array.from(d.querySelectorAll('button')).filter(b=>b.getClientRects().length);
      const clipped=buttons.filter(b=>{
        const t=b.getBoundingClientRect();return t.left<r.left||t.top<r.top||t.right>r.right+1||t.bottom>r.bottom+1;
      }).map(b=>b.id);
      const image=[...d.querySelectorAll('img')],copy=d.querySelector('.guide-feature small').getBoundingClientRect();
      const overlap=image.some(n=>{const art=n.getBoundingClientRect();return art.bottom>=copy.top&&art.left<=copy.right;});
      return {index:ListeningGuide.inspect().step,title:$('#guideTitle').textContent,cta:$('#guideTry').textContent,
        overflow:[d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight,text.scrollWidth-text.clientWidth,text.scrollHeight-text.clientHeight],
        images:image.length,overlap,broken:image.some(n=>!n.complete||n.naturalWidth===0),clipped,margin:Math.min(r.top,innerHeight-r.bottom,r.left,innerWidth-r.right)};
    })()`);
    report.pages.push(metrics);
    await capture('welcome-'+(i+1));
    assert(metrics.margin>=12&&!metrics.clipped.length&&metrics.overflow.every(n=>n<=2),'page '+i+' fits without hidden controls or nested scrolling');
    assert(metrics.index===i&&!metrics.broken&&!metrics.overlap&&metrics.cta.length>=4,'page '+i+' has a usable illustration and a direct action');
  }
  await click('#guideTry');
  assert(await ev('WindowMotion.inspect().previewing&&ParticleMotes.inspect().windowLight==="close"&&!ListeningGuide.inspect().open'),'motion action starts a reversible particle preview');
  await key('Escape','Escape',27);
  await until('!WindowMotion.inspect().pending&&!WindowMotion.inspect().returning','Escape restores the app');
  await ev('ListeningGuide.open()');await wait(280);await click('.guide-steps button:nth-child(2)');await wait(310);
  await click('#guideTry');
  await until('state.activeView==="online"&&state.onlineSource==="mix"&&!$("#sourceHome").hidden','search action opens only the default domestic scope');
  await wait(430);await capture('fresh-search');
  await ev('ListeningGuide.open()');await wait(310);await click('.guide-steps button:nth-child(3)');await wait(290);
  await click('#guideTry');
  await until('SoundLab.inspect().opened&&!ListeningGuide.inspect().open','sound action opens the lab');
  await ev('SoundLab.close();ListeningGuide.open()');await wait(380);
  await click('#guideTry');
  await until('state.tracks[state.current]?.source==="studio"&&state.activeView==="player"&&!audio.paused&&audio.currentTime>.7','the first action plays the offline original from an empty library');
  await wait(520);await capture('fresh-song');
  await ev('setPlaybackIntent(false);audio.pause();ListeningGuide.open()');await wait(305);
  await click('#listeningGuide [data-guide-repeat]');
  await click('#guideClose');
  assert(await ev('ListeningGuide.inspect().seen&&ListeningGuide.inspect().everyLaunch&&$("#listeningGuideSetting [data-guide-repeat]").checked'),'repeat choice persists and matches settings');
  await ev('ListeningGuide.open()');await wait(280);
  await click('#listeningGuide [data-guide-repeat]');await click('.guide-steps button:nth-child(4)');await click('#guideNext');
  assert(await ev('!ListeningGuide.inspect().open&&!ListeningGuide.inspect().everyLaunch&&ListeningGuide.inspect().seen'),'ordinary completion preserves one-time behavior');
  report.boundaries.push('Programmatic open in an isolated test profile. Checking the saved preference does not imply a desktop restart.');
};

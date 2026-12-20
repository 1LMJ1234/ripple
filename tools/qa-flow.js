'use strict';

// Exercise actual sheet focus, reversible exit, the shared cover, and GL
// lifetime in a single browsing session. Report timings without an FPS target.
module.exports=async({evaluate,click,assert,wait,report,capture})=>{
  const ready=async(predicate,description,budget=2900)=>{
    const start=Date.now();
    while(!await evaluate(predicate)&&Date.now()-start<budget)await wait(60);
    assert(!!await evaluate(predicate),description);
  };
  await evaluate("Appearance.set('dark');applyMaterial('liquid');setQuality('ultra',false);setVolume(62);audio.loop=true;state.autoRotate=false;SourceBrowser.original()");
  await ready("DailyLight.inspect().active&&GlassLens.inspect().version>0&&!GlassLens.inspect().pending&&audio.currentTime>.25",'both the live cover and the physical lens are ready',7000);
  await wait(650);
  const snapshot=()=>evaluate('({id:state.tracks[state.current].id,view:state.activeView,t:audio.currentTime,lens:GlassLens.inspect(),light:DailyLight.inspect(),lighting:SurfaceSystem.inspect().lighting,panel:state.panelTab,layout:document.body.style.getPropertyValue("--transport-height")})');
  const start=report.start=await snapshot();
  await evaluate(`(()=>{
    window.switchSamples=[];
    document.addEventListener('click',event=>{
      const b=event.target.closest('button');
      if(!b)return;
      const t=performance.now();
      const a={name:b.id||b.dataset.view||'',frame:0,next:0};
      switchSamples.push(a);
      requestAnimationFrame(()=>{a.frame=performance.now()-t;requestAnimationFrame(()=>{a.next=performance.now()-t})});
    },true);
  })()`);
  const go=async name=>{await click('.nav-item[data-view='+name+']');await wait(650);};
  await go('online');
  const away=report.away=await snapshot();
  assert(!away.light.active&&away.light.releasePending&&away.light.frames<=start.light.frames+18,'hidden light stops drawing while a quick return can reuse its buffer');
  assert(away.layout===start.layout&&away.lighting==='workspace','the hidden player cannot change global transport geometry in a list');
  assert(away.lens.field===start.lens.field&&away.lens.version===start.lens.version,'switching to a list never encodes another lens');
  await go('player');
  const quick=report.quick=await snapshot();
  assert(quick.lighting===start.lighting&&quick.light.active&&!quick.light.releasePending,'returning during the grace period cancels release and restores scene light');
  assert(quick.lens.builds===start.lens.builds&&quick.lens.version===start.lens.version,'the original displacement map survives the round trip');
  await go('online');
  await click('#sourceLibrary');await wait(390);await click('#sourceClose');await wait(270);
  await ready('DailyLight.inspect().pixels===1&&!DailyLight.inspect().releasePending','longer visits release the GPU buffer',4500);
  const asleep=report.asleep=await snapshot();
  assert(asleep.lens.version===start.lens.version,'the hidden lens stays dormant through a source dialog');
  await go('player');
  await ready('DailyLight.inspect().active&&DailyLight.inspect().pixels>100000','the live cover wakes after a long visit');
  await click('#dailySound');await wait(480);
  await click('#soundLabClose');await wait(410);
  const sheets=[
    ['effectPanel','openPanel("visual")','closePanel()'],
    ['queueDrawer','openPlayQueue()','closePlayQueue()'],
    ['trackDetailOverlay','openTrackDetail()','closeTrackDetail()'],
    ['commandCenter','openCommandCenter()','closeCommandCenter()'],
    ['shortcutOverlay','openShortcutGuide()','closeShortcutGuide()']
  ];
  const stateOf=id=>evaluate('(()=>{const p=document.getElementById("'+id+'"),s=getComputedStyle(p);return {display:s.display,opacity:Number(s.opacity),inert:p.inert,hidden:p.getAttribute("aria-hidden"),focus:p.contains(document.activeElement),top:p.scrollTop,height:p.clientHeight,extent:p.scrollHeight}})()');
  report.sheets=[];
  for(const [id,open,close] of sheets){
    if(id==='trackDetailOverlay')await evaluate('$("#coverWrap").focus({preventScroll:true})');
    assert((await stateOf(id)).display==='none',id+' is outside layout while closed');
    const startAnimation=await evaluate(open+';document.getElementById("'+id+'").getAnimations().map(a=>a.transitionProperty).filter(Boolean)');
    await wait(455);
    const active=await stateOf(id);
    assert(!active.inert&&active.hidden==='false'&&active.opacity>.98&&active.focus&&active.height>50,id+' opens and receives keyboard focus');
    assert(startAnimation.includes('opacity'),id+' entry animation remains active');
    if(id==='effectPanel'){
      report.settings=active;
      await evaluate('$("#effectPanel").scrollTo({top:167,behavior:"instant"})');await wait(250);
      report.settingsTop=(await stateOf(id)).top;
      assert(report.settingsTop>20,'the real settings panel scrolls');
    }
    await evaluate(close);
    const closing=await stateOf(id);
    if(id==='trackDetailOverlay')assert(await evaluate('document.activeElement===$("#coverWrap")'),'track details return focus to the original cover');
    assert(closing.inert&&closing.hidden==='true'&&!closing.focus,id+' becomes inert as the animation starts');
    await wait(360);
    const hidden=await stateOf(id);
    assert(hidden.display==='none'&&hidden.height===0,id+' is excluded after the exit');
    report.sheets.push({id,startAnimation,active,closing,hidden});
  }
  await evaluate('openPanel("visual")');await wait(420);
  assert(Math.abs((await stateOf('effectPanel')).top-report.settingsTop)<3,'reopening settings restores the last scroll offset');
  await evaluate('closePanel()');await wait(35);await evaluate('openPanel("visual")');await wait(380);
  const reverse=await stateOf('effectPanel');
  assert(reverse.opacity>.98&&reverse.focus&&!reverse.inert,'reversing a closing panel does not let its old exit hide it');
  await evaluate('closePanel()');await wait(390);
  await evaluate('openPanel("audio")');await wait(450);
  await evaluate('closePanel()');await wait(390);
  await evaluate('openPanel("visual")');await wait(450);
  report.reopened=(await stateOf('effectPanel')).top;
  assert(Math.abs(report.reopened-report.settingsTop)<3,'visiting another category while the sheet was hidden keeps the first offset');
  await evaluate('closePanel()');await wait(450);
  await evaluate('switchView("library");switchView("online");switchView("player")');await wait(720);
  assert(await evaluate('state.activeView==="player"&&!document.querySelector(".motion-outgoing")&&!UiMotion.status().artwork&&document.querySelectorAll(".view.active").length===1'),'a rapid route reversal leaves a single view and no borrowed artwork');
  const end=report.end=await snapshot();
  assert(end.lens.cached<=3&&end.lens.pixels<=768*128&&end.id===start.id&&end.t>start.t,'lens budget, song identity and advancing media clock survive rapid switches');
  report.switchSamples=await evaluate('switchSamples');
  await capture('returned');
};

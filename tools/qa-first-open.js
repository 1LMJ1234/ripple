'use strict';
// Measure first and subsequent openings without readbacks or a screencast.
// RAF here measures callback cadence in the renderer, not display response.
module.exports=async({evaluate:ev,connection,assert,report,click,wait})=>{
  const call=(...args)=>connection.call(...args);
  await ev(`(async()=>{
    await EntryMotion.finished;await ListeningDesign.go('standard');
    setQuality('ultra',false);Appearance.set('dark');applyMaterial('liquid');
    state.intensity=93;ensureAudioAnalysis();setVolume(76);
    SoundLab.chooseDevice('headphones');SoundLab.chooseRoom('natural');
    await SourceBrowser.original();await ListeningDesign.go('standard');
  })()`);
  await wait(1450);
  const playing="state.tracks[state.current]?.source==='studio'&&!audio.paused";
  assert(await ev(playing+'&&DailyLight.inspect().animated'),'the original is playing in the daily view');
  report.interfacePainting=await ev('ripple.interfaceRendering()');
  await call('Performance.enable');
  const metrics=async()=>Object.fromEntries((await call('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  await ev(`(()=>{
    const p=window.__entryTest={t:0,last:0,run:false,frames:[],long:[],events:[],marks:[],observers:[]};
    const listen=(type,fn)=>{
      if(!PerformanceObserver.supportedEntryTypes.includes(type))return;
      const o=new PerformanceObserver(list=>{
        for(const e of list.getEntries())if(e.startTime>=p.t)fn(e);
      });
      o.observe({type,...(type==='event'?{durationThreshold:16}:{})});p.observers.push(o);
    };
    const ms=n=>+n.toFixed(1);
    listen('long-animation-frame',e=>p.long.push({
      at:ms(e.startTime-p.t),ms:ms(e.duration),
      style:e.styleAndLayoutStart?ms(e.startTime+e.duration-e.styleAndLayoutStart):null,
      scripts:e.scripts.filter(s=>s.duration>5).map(s=>({what:s.invoker,fn:s.sourceFunctionName,ms:ms(s.duration),layout:ms(s.forcedStyleAndLayoutDuration)}))
    }));
    listen('event',e=>{if(['pointerdown','pointerup','click'].includes(e.name))p.events.push({type:e.name,ms:e.duration,handler:ms(e.processingEnd-e.processingStart)});});
    for(const type of ['pointerdown','click'])window.addEventListener(type,()=>{if(p.run)p.marks.push([type,ms(performance.now()-p.t)])},true);
    p.start=()=>{p.frames=[];p.long=[];p.events=[];p.marks=[];p.run=true;p.t=p.last=performance.now();};
    p.stop=()=>{
      p.run=false;
      const gaps=p.frames.map(v=>v[1]).sort((a,b)=>a-b);
      return {samples:gaps.length,p95:gaps[Math.floor(gaps.length*.95)],max:gaps.at(-1),slow:p.frames.filter(v=>v[1]>32),long:p.long,events:p.events,marks:p.marks};
    };
    requestAnimationFrame(function frame(){
      const now=performance.now();if(p.run)p.frames.push([ms(p.last-p.t),ms(now-p.last)]);p.last=now;
      if(window.__entryTest)requestAnimationFrame(frame);
    });
  })()`);
  const measure=async(name,fn,duration=730)=>{
    const before=await metrics();
    await ev('__entryTest.start()');
    await fn();await wait(duration);
    const stats=await ev('__entryTest.stop()'),after=await metrics();
    stats.main={};
    for(const key of ['LayoutDuration','RecalcStyleDuration','ScriptDuration','TaskDuration','LayoutCount','RecalcStyleCount']){
      const scale=key.endsWith('Count')?1:1e3;
      if(Number.isFinite(after[key]))stats.main[key]=+((after[key]-before[key])*scale).toFixed(1);
    }
    report.openings[name]=stats;
    assert(stats.samples>1&&await ev(playing),name+' keeps the track playing and receives frames');
  };
  report.openings={};
  await measure('idle',async()=>{});
  for(const suffix of ['First','Again']){
    await measure('picker'+suffix,()=>click('#dailyRoomToggle'));
    assert(await ev("$('#dailyRooms').matches(':popover-open')"),'quick choices visible');
    await click('#dailyRoomToggle');await wait(460);
    await measure('lab'+suffix,()=>click('#dailySound'));
    assert(await ev("$('#soundLab').matches(':modal')"),'sound lab is modal');
    await click('#soundLabClose');await wait(550);
    await measure('paper'+suffix,()=>ev("Appearance.set('light');applyMaterial('frosted');true"));
    await measure('dark'+suffix,()=>ev("Appearance.set('dark');applyMaterial('liquid');applyAmbientPreset('dusk_beacon',{announce:false,persist:false});true"));
    await measure('coast'+suffix,()=>ev("ListeningDesign.go('immersive')"),870);
    assert(await ev("NextScenes.inspect().active==='dusk_beacon'&&!NextScenes.inspect().error"),'coast ready');
    await measure('return'+suffix,()=>ev("ListeningDesign.go('standard')"));
    assert(await ev("DailyLight.inspect().animated&&SoundLab.inspect().graph.room==='natural'"),'return preserves the room and the daily surface');
  }
  await ev('__entryTest.observers.forEach(o=>o.disconnect());delete window.__entryTest;true');
  await call('Performance.disable');
  report.boundaries.push('Native input, no screencast or screenshots. Durations in ms. Callback and interaction samples include scheduler and machine load.');
};

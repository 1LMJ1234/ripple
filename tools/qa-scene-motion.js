'use strict';
module.exports=async({evaluate:ev,assert,report,wait,capture,alpineOnly=false})=>{
  // Measure the unmodified frame scheduler. Only the public begin/end sample
  // hooks are observed. Compositor and GPU times are not inferred from rAF.
  const data=report.sceneMotion={};
  const adaptive=!alpineOnly&&process.env.RIPPLE_SAMPLE_ADAPTIVE==='1';
  const quality=adaptive?'auto':'ultra';
  if(adaptive)report.settleMs=5900;
  await ev(`(async()=>{
    await EntryMotion.finished;
    Appearance.set('dark');await ListeningDesign.go('immersive');
    setFrameRateLimit(60,false);setQuality('${quality}',false);applyMaterial('liquid');
    state.playMode='one';syncPlayModeButton();setPlaybackIntent(true);await playAudio();
    setLyrics([{t:.02,text:'在雾里等你'},{t:3.8,text:'一盏灯照着潮汐'},{t:6.5,text:'回声'}],'');
  })()`);
  await wait(750);
  const items=await ev('SceneRegistry.items.map(({id,name,modeOnly,renderer})=>({id,name,stage:!!modeOnly,recital:renderer==="recital"})).sort((a,b)=>Number(a.stage)-Number(b.stage))');
  for(const {id,name,stage,recital}of items){
    if(alpineOnly&&id!=='alpine_frost')continue;
    if(stage)await ev(`ListeningStudio.chooseScenicStage('${id}')`);
    else await ev(`(()=>{const s=SceneRegistry.byId.get('${id}');applyTheme(s.theme,false);
      setScene(s.id,false,false);setAtmosphere(s.atmosphere,false,false);
    })()`);
    await wait(adaptive?report.settleMs:alpineOnly?2400:stage?1700:935);
    const r=data[id]=await ev(`(async()=>{
      const metrics=ExperienceTools,start=performance.now(),begin=metrics.frameBegin,end=metrics.frameEnd;
      const initial=audio.currentTime,frames=[],js=[],raf=[],exceptions=[];
      let opened=0;
      const observe=new PerformanceObserver(list=>exceptions.push(...list.getEntries().map(x=>x.duration)));
      observe.observe({type:'longtask',buffered:false});
      metrics.frameBegin=function(now,budget,scene,...rest){
        opened=budget>0&&(scene==='${id}'||LyricScenes.inspect().active==='${id}')?performance.now():0;
        if(opened)frames.push(opened);
        return begin(now,budget,scene,...rest);
      };
      metrics.frameEnd=function(...args){
        if(opened)js.push(performance.now()-opened);opened=0;return end(...args);
      };
      try{
        while(performance.now()-start<${alpineOnly?10000:2450})raf.push(await new Promise(requestAnimationFrame));
      }finally{
        metrics.frameBegin=begin;metrics.frameEnd=end;observe.disconnect();
      }
      const dt=performance.now()-start;
      const gaps=v=>v.slice(1).map((n,i)=>n-v[i]);
      const summarize=a=>{
        if(!a.length)return {n:0};
        a.sort((x,y)=>x-y);
        return {n:a.length,median:+a[Math.floor(a.length*.5)].toFixed(2),p95:+a[Math.floor(a.length*.95)].toFixed(2),
          max:+a.at(-1).toFixed(2),over50:a.filter(n=>n>50).length};
      };
      return {quality:state.quality,detail:state.qualityLevel,effects:sceneEffectsLevel(),atmosphere:state.atmosphere,target:state.frameRateLimit,
        active:!audio.paused&&state.playing&&!document.hidden,initial,at:audio.currentTime,duration:audio.duration,
        ready:!SceneTransitions.status().snapshot&&(${recital?`LyricScenes.inspect().active===\x27${id}\x27`:stage?`NarrativeScenes.frameReady('${id}')&&!NarrativeScenes.inspect().error`:`state.scene==='${id}'`}),
        elapsedMs:Math.round(dt),fps:+(frames.length*1000/dt).toFixed(1),
        screen:summarize(gaps(raf)),gaps:summarize(gaps(frames)),submit:summarize(js),longTasks:summarize(exceptions)};
    })()`);
    r.name=name;
    if(adaptive)assert(r.quality==='auto'&&r.target===60,'default adaptive detail at 60 fps target in '+id);
    console.log(id,r.fps,r.gaps.p95,r.submit.p95,r.longTasks.n);
    assert(r.active&&r.ready&&Math.abs(r.at-r.initial)>.3,'visible real-time playback in '+id);
    assert(r.gaps.n>8&&r.submit.n>8,'measured active scene draws in '+id);
  }
  if(alpineOnly){
    report.alpine=await ev('NextScenes.inspect()');
    assert(data.alpine_frost&&report.alpine.active==='alpine_frost'&&report.alpine.webgl,'sampled the active WebGL valley');
    assert(await ev("NextScenes.surface().getContext('webgl2').getError()===0"),'valley completed without GL errors');
    await capture('valley');
  }else assert(items.length===28&&items.filter(x=>x.stage).length===10&&Object.keys(data).length===28,'sampled all 28 renderers while playing');
  const levels=await ev(`['html','body','.cover-aura','#lyricStageBg'].map(sel=>$(sel).style.getPropertyValue('--beat'))`);
  assert(!levels[0]&&!levels[1]&&levels[2]!==''&&levels[2]===levels[3],'pulse values are scoped to the two surfaces that read them');
  report.boundaries.push('Short real-time draw samples under '+(adaptive?'adaptive':'forced ultra')+' quality with local WAV looping. JS submission time excludes GPU completion. Refresh and machine load affect cadence.');
};

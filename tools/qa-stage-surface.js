'use strict';

module.exports=async({evaluate,call,assert,capture,wait,report,click,seek})=>{
  async function until(expression,message){
    for(let i=0;i<90;i++){
      if(await evaluate(expression))return;
      await wait(70);
    }
    throw Error(message);
  }
  const pv='PVStage.inspect()';
  const narrative='NarrativeScenes.inspect()';
  const layouts=[
    {t:.4,text:'I love you (I love you)',trans:'我爱你，一声轻轻的回响',words:[
      {text:'I ',startTime:.4,endTime:.65},{text:'love ',startTime:.65,endTime:1.98},
      {text:'you (I love you)',startTime:1.98,endTime:2.5}
    ]},
    {t:4.34,text:'雨光和夜色相接',trans:'Rain and night meet.',words:[
      {text:'雨光',startTime:4.34,endTime:4.65},{text:'和夜色相接',startTime:4.65,endTime:5.48}
    ]},
    {t:6.15,text:'Every small light brings us home'}
  ];
  // Sample the rendered canvas at a fixed media time.
  const frame=selector=>evaluate('('+((selector)=>{
    const source=document.querySelector(selector),target=document.createElement('canvas');
    target.width=96;target.height=64;
    const ctx=target.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(source,0,0,target.width,target.height);
    const pixels=ctx.getImageData(0,0,target.width,target.height).data;
    let hash=2166136261,luma=0;
    for(let i=0;i<pixels.length;i+=4){
      for(let j=0;j<3;j++)hash=Math.imul(hash^pixels[i+j],16777619);
      luma+=pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722;
    }
    return {hash,luma:luma/(pixels.length/4)};
  }).toString()+')('+JSON.stringify(selector)+')');
  async function drag(id,to,read,canvas){
    const selector='#'+id;
    await evaluate('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center"})');
    await wait(180);
    const slider=await evaluate('('+((selector)=>{
      const node=document.querySelector(selector),r=node.getBoundingClientRect();
      window.qaHeldSlider=node;
      const x=r.left+8,y=r.top+r.height/2,width=r.width-16;
      return {x,y,width,hit:document.elementFromPoint(x+width/2,y)===node,value:node.valueAsNumber,
        progress:(node.valueAsNumber-Number(node.min))/(Number(node.max)-Number(node.min))};
    }).toString()+')('+JSON.stringify(selector)+')');
    assert(slider.hit,'native pointer can reach '+id);
    const point={x:slider.x+slider.width*slider.progress,y:slider.y};
    const before=await read(),pixelsBefore=await frame(canvas);
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...point});
    const x=slider.x+slider.width*to;
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x,y:point.y});
    await wait(175);
    const held=await read(),pixelsHeld=await frame(canvas);
    const during=await evaluate('({same:qaHeldSlider.isConnected,focused:document.activeElement===qaHeldSlider,value:qaHeldSlider.valueAsNumber})');
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x,y:point.y});
    await wait(220);
    assert(during.same&&during.focused&&during.value!==slider.value,'native drag holds and changes '+id);
    return {before,held,pixelsBefore,pixelsHeld,value:during.value};
  }
  const useStage=id=>evaluate('ListeningStudio.chooseScenicStage('+JSON.stringify(id)+')');
  const livePanel=()=>evaluate('getComputedStyle(document.getElementById("panelBackdrop")).backdropFilter==="none"');
  await evaluate('(async()=>{await ListeningDesign.go("stage");})()');
  await evaluate('Appearance.set("dark");ListeningStudio.set("stageStyle","pv");ListeningStudio.set("globalAppearance","words");ListeningStudio.set("appearanceScope","all");ListeningStudio.set("pvFitLyrics",true);');
  await evaluate('setLyrics('+JSON.stringify(layouts)+',"");');
  await seek(1.28);
  await until(pv+'.wordProgress?.text==="love"','Could not find the real timed long note');
  assert(await evaluate(`(()=>{const stage=document.getElementById('performanceStage'),view=document.getElementById('playerView');
    const bg=document.getElementById('pvStageField'),a=bg.getBoundingClientRect(),b=view.getBoundingClientRect();
    const css=getComputedStyle(stage);
    return a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height&&css.backgroundImage==='none'&&css.boxShadow==='none'&&css.overflow==='visible';
  })()`),'PV light reaches the entire player surface through a transparent lyric section');
  const pausedSnapshot=()=>evaluate(`(()=>{const frame=${pv};
    return {word:frame.wordProgress,time:audio.currentTime,index:frame.index,line:state.lyrics[frame.index]?.text,
      appearance:frame.appearance,transition:frame.transitioning,paused:audio.paused};})()`);
  const beforePause=await pausedSnapshot();await wait(180);
  const afterPause=await pausedSnapshot();
  report.pausedSamples=[beforePause,afterPause];
  const paused=beforePause.word?.progress;
  assert(beforePause.word?.text==='love'&&afterPause.word?.text==='love'&&beforePause.word.progress===afterPause.word.progress,
    'the paused word stays at the exact media position');
  await capture('01-PV-ambient-and-lyrics');

  await click('#stageDesign');
  await until('!!document.getElementById("pv-control-pvImpact")','Stage design did not mount the PV controls');
  assert(await livePanel(),'stage settings keep the live preview sharp');
  const canvasSelector='#pvStageField';
  const readPv=()=>evaluate(`(()=>{const x=${pv};return {zoom:x.shots[0]?.zoom,pose:x.pose,tuning:x.tuning,dust:x.dust,bridge:x.bridgeCopies,painted:x.painted}})()`);
  const size=await drag('pv-control-pvImpact',.05,readPv,canvasSelector);
  assert(size.held.zoom<size.before.zoom&&size.pixelsHeld.hash!==size.pixelsBefore.hash,'PV word scale changes while the pointer is still down');
  assert(size.held.bridge===size.before.bridge&&size.held.painted>size.before.painted,'continuous tuning bypasses the previous-frame crossfade');
  const dust=await drag('pv-control-stageParticle',-.07,readPv,canvasSelector);
  report.dustDrag={value:dust.value,before:dust.before.dust,held:dust.held.dust};
  assert(dust.held.dust===0&&dust.before.dust>0&&dust.pixelsHeld.hash!==dust.pixelsBefore.hash,'PV zero density removes ambient dust while dragging');
  assert(await evaluate('JSON.parse(localStorage.getItem("ripple-listening-studio-v1")).stageParticle===0'),'PV tuning persists on release');
  assert(await evaluate(`(()=>{const x=${pv},panel=document.getElementById("effectPanel").getBoundingClientRect();
    return x.shots.every(s=>s.x+s.width/2<panel.left-8);
  })()`),'settings leave the whole primary lyric visible');
  await capture('02-PV-live-tuning');
  await evaluate('closePanel();ListeningStudio.set("pvStyle","stanzas");Appearance.set("light");');
  await until(`${pv}.wordProgress?.text==="love"&&${pv}.light&&!${pv}.transitioning`,'Stacked lyric format did not render the long note');
  await capture('03-PV-stacked-light');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await seek(1.62);
  await until(`${pv}.wordProgress?.progress>${paused}`,'Quiet mode froze a real timed word after seek');
  assert(await evaluate(`${pv}.tuning.motion===0&&${pv}.trails===0&&!${pv}.transitioning`),'reduced motion keeps reading and removes moving effects');
  await call('Emulation.setEmulatedMedia',{features:[]});
  await evaluate('Appearance.set("dark");');

  await useStage('rain_platform');
  await until('NarrativeScenes.frameReady("rain_platform")','Rain platform did not render');
  await click('[data-narrative-design]');
  assert(await livePanel(),'scenic settings keep the paused scene sharp');
  const readScenic=()=>evaluate(narrative);
  const low=await drag('scene-field-brightness',.02,readScenic,'#visualizer');
  const high=await drag('scene-field-brightness',.98,readScenic,'#visualizer');
  assert(low.pixelsHeld.luma+6<high.pixelsHeld.luma&&low.held.clock===high.held.clock,'paused station gets visibly darker and brighter across the full control');
  const wet=await drag('scene-field-weather',.96,readScenic,'#visualizer');
  assert(wet.held.rain.streaks>wet.before.rain.streaks&&wet.held.scenicLight.mist>wet.before.scenicLight.mist,'rain changes streaks and mist while the pointer is held');
  const lens=await drag('scene-field-platformFocus',.98,readScenic,'#visualizer');
  assert(lens.held.depth.boardAperture>lens.before.depth.boardAperture&&lens.pixelsHeld.hash!==lens.pixelsBefore.hash,'lens adjustment reaches the rendered station');
  const bloom=await drag('scene-field-platformBloom',.01,readScenic,'#visualizer');
  assert(bloom.pixelsHeld.hash!==bloom.pixelsBefore.hash,'station lamp bloom changes live');
  await evaluate('closePanel();');
  await capture('04-rain-platform');
  await useStage('fogged_car');
  await until('NarrativeScenes.frameReady("fogged_car")','Fogged car did not render');
  await click('[data-narrative-design]');
  const fog=await drag('scene-field-fog',.04,readScenic,'#visualizer');
  assert(fog.pixelsHeld.hash!==fog.pixelsBefore.hash&&fog.held.clock===fog.before.clock,'fog changes at a frozen media time');
  const water=await drag('scene-field-weather',.94,readScenic,'#visualizer');
  assert(water.pixelsHeld.hash!==water.pixelsBefore.hash,'glass water changes without a reload');
  const persisted=await evaluate('JSON.parse(localStorage.getItem("ripple-narrative-v1"))');
  assert(persisted.rain_platform.brightness===high.value&&persisted.fogged_car.weather===water.value,'each scene saves its own live settings');
  await evaluate('closePanel();');
  await capture('05-fogged-car');
  const runtime=await evaluate('({id:state.tracks[state.current].id,time:audio.currentTime})');
  await click('#play');
  await until('!audio.paused&&audio.currentTime>'+runtime.time,'The transport did not start playing');
  assert(await evaluate('state.tracks[state.current].id===' + JSON.stringify(runtime.id)),'scene tuning and switching retain the same working playback');
  await click('#play');
  report.stage={pausedSweep:paused,pvSize:[size.before.zoom,size.held.zoom],dust:[dust.before.dust,dust.held.dust],
    stationLight:[low.pixelsHeld.luma,high.pixelsHeld.luma],stationRain:[wet.before.rain.streaks,wet.held.rain.streaks],
    fogHashes:[fog.pixelsBefore.hash,fog.pixelsHeld.hash]};
};

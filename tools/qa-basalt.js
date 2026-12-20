'use strict';

const fs=require('node:fs'),path=require('node:path');

module.exports=async ({evaluate:ev,call,assert,capture,wait,report,root,renderOnly=false})=>{
  const audit=report.basalt={};
  const until=async (condition,ms=8000)=>{
    for(const started=Date.now();Date.now()-started<ms;){
      const value=await ev(condition);
      if(value)return value;
      await wait(60);
    }
    return null;
  };
  const tune=(key,value)=>ev('(()=>{const e=document.querySelector("[data-tune-scope=basalt_ember][data-tune-key='+key+']");e.value='+value+';e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));return +e.value})()');
  const identity=()=>ev('JSON.stringify([state.tracks[state.current]?.id,state.trackSelectionGeneration,audio.currentSrc,state.playQueue,audio.playbackRate])');
  const click=async ({x,y})=>{
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1,buttons:1});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
  };
  const pixel=()=>ev('(()=>{const c=document.createElement("canvas");c.width=72;c.height=48;const x=c.getContext("2d");x.drawImage(NextScenes.surface(),0,0,72,48);return x.getImageData(0,0,72,48).data.reduce((s,n)=>Math.imul(s^n,16777619),2166136261)>>>0;})()');
  const inspect=()=>ev('NextScenes.inspect()');

  await ev('(async()=>{await ListeningDesign.go("immersive");Appearance.set("light");setQuality("auto",false);setFrameRateLimit(60,false);applyAmbientPreset("basalt_ember",{announce:false});closePanel();})()');
  assert(await until('NextScenes.inspect().active==="basalt_ember"&&NextScenes.inspect().webgl&&!SceneTransitions.status().snapshot'),'Basalt scene finishes its retained transition');
  assert(await ev('getComputedStyle(canvas).opacity==="1"&&getComputedStyle($("#playerView"),"::after").display==="none"&&!$("#playerView .lyric-ambience")'),'Immersive scene owns the full background in the light theme');
  await capture('01-basalt-static');

  await ev('UiLayout.openDestination("visual:.tune-setting")');
  assert(await until('document.querySelector("#tune-basalt_ember-crust")?.getClientRects().length'),'Actual scene opens its five tuning controls');
  await tune('pace',0);await wait(150);
  const before=(await inspect()).basalt,initialPixel=await pixel();
  const range=await ev('(()=>{const n=$("#tune-basalt_ember-crust");n.scrollIntoView({block:"center"});const r=n.getBoundingClientRect(),x=r.x+r.width*.49,y=r.y+r.height/2;return {x,y,to:r.x+r.width*.14,hit:document.elementFromPoint(x,y)===n}})()');
  assert(range.hit,'A native pointer reaches the crust slider');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:range.x,y:range.y,button:'left',clickCount:1,buttons:1});
  let dragged;
  try{
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:range.to,y:range.y,button:'left',buttons:1});
    await wait(130);
    dragged={value:await ev('getTune("basalt_ember","crust")'),pixels:await pixel()};
  }finally{await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:range.to,y:range.y,button:'left',clickCount:1});}
  audit.crustDrag={...dragged,before:initialPixel,saved:await ev('JSON.parse(localStorage.getItem("ripple-tune")).basalt_ember.crust')};
  assert(dragged.value!==72&&dragged.pixels!==initialPixel&&audit.crustDrag.saved===dragged.value,
    'Held native slider updates cold-shell pixels before release and persists the value');
  const freeze=(await inspect()).basalt;
  assert(before.sceneClock===freeze.sceneClock&&before.flow===freeze.flow,'Zero pace freezes the integrated scene clock while tuning');
  await tune('crust',72);await tune('seams',0);await wait(100);const pale=await pixel();
  await tune('seams',145);await wait(100);
  assert(pale!==await pixel(),'The rock-fissure slider changes the still frame');
  await tune('seams',75);await tune('heat',65);
  const heat=await ev('(()=>{const gl=NextScenes.surface().getContext("webgl2"),p={...nextSceneFrame(performance.now(),state.intensity/100),effectsQuality:1,pace:0,density:0,reduced:false};'
    +'const s=document.createElement("canvas");s.width=gl.canvas.width;s.height=gl.canvas.height;const x=s.getContext("2d",{willReadFrequently:true});'
    +'const capture=value=>{BasaltScene.render({drawImage(){}},{...p,heat:value},gl);x.drawImage(gl.canvas,0,0);return x.getImageData(0,0,s.width,s.height).data};'
    +'const a=capture(.01),b=capture(1.22);let affected=0,sky=0;for(let i=0;i<a.length;i+=4){if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])<7)continue;affected++;if(i/4<s.width*s.height*.23)sky++;}'
    +'return {affected,sky,total:s.width*s.height,error:gl.getError()};})()');
  audit.heat=heat;
  assert(heat.affected>50&&heat.affected<heat.total*.11&&heat.sky===0&&heat.error===0,'Heat shifts a bounded area above the river, with unchanged upper sky');
  await tune('pace',68);await tune('scales',100);await ev('closePanel()');

  const spot=await ev('(()=>{const frame=nextSceneFrame(performance.now(),1),aspect=frame.width/frame.height;'
    +'const rocks=BasaltCore.rockMesh(NextScenes.inspect().quality);for(let d=6;d<28;d+=.6){const [u,v]=BasaltCore.project(BasaltCore.channel(d),BasaltCore.lavaHeight(d),-d,aspect);'
    +'const x=Math.round(u*frame.width),y=Math.round(v*frame.height),hit=document.elementFromPoint(x,y);if(hit?.closest("#playerView")&&!hit.closest("button,.focus-lyric,.transport,.cover-wrap,.room-toolbar")'
    +'&&!frame.safeRects.some(r=>x>=r.x&&x<=r.right&&y>=r.y&&y<=r.bottom)&&BasaltCore.riverHit(x/frame.width,y/frame.height,aspect,rocks))return{x,y,d};}})()');
  assert(spot,'A visible part of the river is outside cover and transport safe areas');
  await click({x:Math.floor(spot.x*.96),y:Math.floor(spot.y*.41)});
  assert(!(await inspect()).basalt.pulse,'A sky click produces no river pulse');
  await click(spot);
  const pulse=await until('NextScenes.inspect().basalt.pulse');
  assert(pulse&&Math.abs(pulse.d-spot.d)<.7,'Native river input lands on the 3D river');
  await capture('02-river-pulse');
  await tune('scales',0);
  assert(await until('NextScenes.inspect().basalt.particles===0'),'Zero debris hides all instances at once');
  await tune('scales',100);
  await ev('setAtmosphere("none");setQuality("eco",false);');
  assert(await until('NextScenes.inspect().quality===0&&NextScenes.inspect().basalt.heat===false&&NextScenes.inspect().basalt.framebuffer===0'),'Eco retains 3D terrain and releases the heat pass');
  audit.eco=(await inspect()).basalt;
  await capture('03-eco');
  await ev('setAtmosphere("cooling_scales");setQuality("ultra",false);');
  assert(await until('NextScenes.inspect().quality===2&&NextScenes.inspect().basalt.heat'),'High quality uses the detailed rock mesh and heat pass');
  audit.high=(await inspect()).basalt;
  await ev('setQuality("auto",false);state.comfortMotion=true;syncComfortMotion()');
  const comfortable=await until('(()=>{const v=NextScenes.inspect().basalt;return !v.heat&&!v.particles&&v.sceneClock})()');
  await wait(200);
  assert(comfortable===(await inspect()).basalt.sceneClock,'Comfort motion keeps the complete static terrain with no heat or flakes');
  await ev('state.comfortMotion=false;syncComfortMotion()');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert(await until('!NextScenes.inspect().basalt.heat&&!NextScenes.inspect().basalt.particles'),'System reduced motion also disables heat and debris');
  await call('Emulation.setEmulatedMedia',{features:[]});

  await ev('window.__basaltLoss=NextScenes.surface().getContext("webgl2").getExtension("WEBGL_lose_context");__basaltLoss.loseContext()');
  assert(await until('NextScenes.inspect().lost&&NextScenes.inspect().basalt.mode==="canvas"&&NextScenes.basaltReady()'),'Actual WebGL loss falls back to projected stone and lava');
  await capture('04-webgl-fallback');
  await ev('__basaltLoss.restoreContext()');
  assert(await until('!NextScenes.inspect().lost&&NextScenes.inspect().webgl&&!NextScenes.inspect().error'),'Actual restored context draws the scene again');

  const bandPaths=['low','mid','high'].map(key=>path.join(root,'tools','fixtures','audio','cyber-'+key+'.wav'));
  const musicPaths=JSON.parse(process.env.RIPPLE_BASALT_MUSIC||'[]').map(p=>path.resolve(p));
  assert([...bandPaths,...musicPaths].every(file=>fs.existsSync(file)),'Local audio fixtures are present');
  await ev('(async()=>{state.tracks=await ripple.importAudioPaths('+JSON.stringify([...bandPaths,...musicPaths])+');for(const t of state.tracks)t.userConfirmed=true;setVolume(0);})()');
  const startTrack=async i=>{
    await ev('(async()=>{state.playMode="sequence";selectTrack('+i+',false,{deferEnrichment:true});audio.loop=true;setPlaybackIntent(true);await playAudio();})()');
    assert(await until('!audio.paused&&audio.currentTime>.12&&Number.isFinite(audio.duration)'),'The selected audio file actually plays '+i);
  };
  audit.bands=[];
  for(let i=0;i<3;i++){
    await startTrack(i);await wait(1450);
    const data=await ev('({bands:NextScenes.inspect().basalt.bands,flow:NextScenes.inspect().basalt.flow,centroid:state.visualFeatures.centroid,media:audio.currentTime})');
    audit.bands.push(data);
    assert(data.bands[i]>.001&&data.media>.8,'The actual '+['low','mid','high'][i]+' WAV reaches the intended visual band');
    await capture('05-band-'+['low','mid','high'][i]);
  }
  assert(audit.bands[0].bands[0]>audit.bands[1].bands[0]&&audit.bands[1].centroid>audit.bands[0].centroid*1.3
    &&audit.bands[2].bands[2]>audit.bands[1].bands[2],'The three fixture spectra stay distinct in the shared analysis');
  await ev('setQuality("eco",false);state.comfortMotion=true;syncComfortMotion();');
  const beforeSwitch=await identity();
  const ids=await ev('SceneRegistry.items.filter(x=>!x.modeOnly).map(x=>x.id)');
  audit.switches=0;
  for(let i=0;i<ids.length*2;i++){
    await ev('setScene('+JSON.stringify(ids[i%ids.length])+',false,false)');
    await wait(63);
    audit.switches++;
  }
  assert(audit.switches>=50&&beforeSwitch===await identity(),'Visible scene changes preserve track, media URL, queue, rate and selection generation');
  const bounds=await inspect();
  audit.retained={contexts:bounds.contexts,programs:bounds.programs,framebuffers:bounds.basalt.framebuffer,pool:bounds.pools.scales,raf:bounds.raf};
  assert(bounds.contexts===1&&bounds.programs<=5&&!bounds.basalt.framebuffer&&bounds.pools.scales===48&&bounds.raf===0,
    'A single retained context, bounded shaders and no extra animation loop after repeated switching');
  await ev('state.comfortMotion=false;syncComfortMotion();setQuality("auto",false);applyAmbientPreset("basalt_ember",{announce:false});');
  assert(await until('NextScenes.inspect().webgl&&!SceneTransitions.status().snapshot'),'Basalt resumes after cycling through the scene browser');
  if(renderOnly){
    report.boundaries.push('Rendering checks only. No foreground window, OS minimize or restore.');
    return;
  }

  audit.music=[];
  for(let i=0;i<musicPaths.length;i++){
    await startTrack(i+3);await wait(1900);
    const data=await ev('({duration:audio.duration,current:audio.currentTime,bands:NextScenes.inspect().basalt.bands,visible:!document.hidden})');
    assert(data.visible&&data.current>1&&data.duration>60&&data.bands.some(n=>n>.004),'Selected real recording reaches the visible music-driven scene');
    audit.music.push({file:path.basename(musicPaths[i]),...data});
    await capture('06-real-'+String(i+1));
  }
  if(process.env.RIPPLE_BASALT_SOAK==='1'){
    const start=await ev('(()=>{const s=window.__basaltBench={intervals:[],js:[],tasks:[],hidden:false,begin:performance.now(),media:audio.currentTime};'
      +'const before=ExperienceTools.frameBegin,after=ExperienceTools.frameEnd,originalGpu=SceneGpuTiming.frame;let at=0,last=0;'
      +'const observer=new PerformanceObserver(list=>s.tasks.push(...list.getEntries().map(e=>e.duration)));observer.observe({type:"longtask",buffered:false});'
      +'ExperienceTools.frameBegin=function(now,target,...rest){if(target){at=performance.now();if(last)s.intervals.push(now-last);last=now;}return before(now,target,...rest)};'
      +'ExperienceTools.frameEnd=function(){if(at)s.js.push(performance.now()-at);at=0;return after()};'
      +'SceneGpuTiming.frame=(now,_active,scope)=>originalGpu(now,true,scope);'
      +'s.finish=()=>{ExperienceTools.frameBegin=before;ExperienceTools.frameEnd=after;SceneGpuTiming.frame=originalGpu;observer.disconnect();return s;};'
      +'return {time:s.media,id:state.tracks[state.current]?.id};})()');
    for(let i=0;i<12;i++){
      await wait(5100);
      assert(await ev('!document.hidden&&!audio.paused&&state.scene==="basalt_ember"'),'Window remains visible and playing during soak '+(i+1));
    }
    audit.soak=await ev('(()=>{const s=__basaltBench.finish(),stats=a=>{a.sort((x,y)=>x-y);return{n:a.length,p50:a[(a.length*.5)|0]??null,p95:a[(a.length*.95)|0]??null,max:a.at(-1)??null}};'
      +'return {seconds:(performance.now()-s.begin)/1000,mediaAdvance:audio.currentTime-s.media,frame:stats(s.intervals),js:stats(s.js),longTasks:stats(s.tasks),'
      +'gpu:SceneGpuTiming.inspect(),scene:NextScenes.inspect().basalt,viewport:[innerWidth,innerHeight,devicePixelRatio],id:state.tracks[state.current]?.id};})()');
    assert(audit.soak.seconds>=60&&audit.soak.mediaAdvance>=58&&audit.soak.id===start.id&&audit.soak.frame.n>1000,
      'A visible, real music playback window sustains at least 60 seconds of measured rendering');
  }
  await ev('ripple.windowAction("minimize")');
  assert(await until('document.hidden',3500),'Real native minimize suspends the scene');
  const hidden=(await inspect()).basalt.sceneClock;
  await wait(750);
  assert(hidden===(await inspect()).basalt.sceneClock,'Scene clock stays frozen while actually hidden');
  await ev('(()=>{window.__basaltResumed=null;const prior=ExperienceTools.frameEnd;ExperienceTools.frameEnd=function(){const result=prior();'
    +'if(!document.hidden&&NextScenes.inspect().active==="basalt_ember"){__basaltResumed=NextScenes.inspect().basalt.sceneClock;ExperienceTools.frameEnd=prior;}return result;};})()');
  await ev('ripple.windowAction("maximize")');await wait(250);await ev('ripple.windowAction("maximize")');
  assert(await until('!document.hidden&&NextScenes.inspect().webgl',4500),'Real native restore resumes the renderer');
  const firstResumed=await until('__basaltResumed');
  audit.visibility={hidden,firstResumed};
  assert(firstResumed&&firstResumed-hidden<.06,'The first restored frame does not replay elapsed wall time');
  const lyric=await ev('(()=>{const t=MusicSpace.clock();state.lyricTrans=true;setLyrics([{t:Math.max(0,t-1),text:"沿着光，穿过层层冷岩",trans:"Follow the light through the basalt"}],"");updateLyricsDisplay();return $("#focusLyricMain").textContent;})()');
  assert(lyric.includes('穿过')&&await ev('getComputedStyle($("#focusLyricMain")).color==="rgb(246, 237, 226)"'),'Current lyrics remain readable against the valley');
  audit.scaled=[];
  for(const [width,height,dpr] of [[820,620,1.5],[1180,780,2]]){
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});
    const size=await until('innerWidth==='+width+'&&innerHeight==='+height+'&&devicePixelRatio==='+dpr+'&&NextScenes.inspect().webgl');
    const layout=await ev('(()=>{const r=$(".transport").getBoundingClientRect(), b=$("#play").getBoundingClientRect();return [r.x,r.right,r.bottom,b.width,devicePixelRatio,innerWidth,innerHeight,document.hidden];})()');
    assert(size&&layout[0]>=0&&layout[1]<=width+1&&layout[2]<=height+1&&layout[3]>=36&&!layout[7],'A visible scaled window retains the playback controls at '+width+' by '+height+' / '+dpr);
    audit.scaled.push(layout);
    await capture('07-dpr-'+dpr);
  }
  assert(await ev('__nextErrors.length===0'),'No uncaught renderer errors during scene tests');
};

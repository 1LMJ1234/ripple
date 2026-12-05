'use strict';
const fs=require('node:fs'),path=require('node:path');

module.exports=async ({evaluate:ev,call,assert,capture,wait,report,click,root,out})=>{
  const audit=report.bamboo={};
  const model='BambooScene.inspect()';
  async function until(expression,limit=8000){
    for(const start=Date.now();Date.now()-start<limit;){
      const value=await ev(expression);
      if(value)return value;
      await wait(70);
    }
    return null;
  }
  const tune=(name,value)=>ev(`(()=>{const n=document.getElementById('tune-bamboo_dawn-${name}');
    n.value=${value};n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const frame=()=>ev('(()=>{const n=document.createElement("canvas"),g=n.getContext("2d",{willReadFrequently:true});n.width=160;n.height=100;g.drawImage(canvas,0,0,160,100);return Array.from(g.getImageData(0,0,160,100).data);})()');
  function delta(a,b){
    let pixels=0,edges=0,difference=0;
    for(let i=0;i<a.length;i+=4){
      const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
      if(d>=12){pixels++;if((i/4)%160<22||(i/4)%160>=138)edges++;}
      difference+=d;
    }
    return {pixels,edges,total:a.length/4,mean:difference/(a.length/4*3)};
  }
  const event=(type,x,y,buttons)=>call('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons,clickCount:type==='mouseMoved'?0:1});
  const identity=()=>ev('JSON.stringify([state.tracks[state.current].id,state.trackSelectionGeneration,audio.currentSrc,state.playQueue,audio.playbackRate])');

  await ev('(async()=>{await ListeningDesign.go("immersive");Appearance.set("light");setQuality("ultra",false);setFrameRateLimit(60,false);})()');
  const original=await identity();
  await ev('UiLayout.openDestination("visual:.scenes")');
  assert(await until(`(()=>{const input=document.getElementById('sceneSearch');
    if(!input?.getClientRects().length)return false;
    const rect=input.getBoundingClientRect();
    return document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)===input;
  })()`),'the scene search fully enters the pointer area');
  await click('#sceneSearch');
  await call('Input.insertText',{text:'竹林'});
  assert(await until('!document.querySelector(".scene[data-scene=bamboo_dawn]")?.hidden'),'竹林 can be found from the current scene browser');
  const preview=await ev(`(()=>{const button=document.querySelector('.scene[data-scene=bamboo_dawn]');
    const art=button.querySelector('img');return {hasSource:art?.getAttribute('src')?.endsWith('/bamboo_dawn.png'),selected:button.getAttribute('aria-pressed')};})()`);
  assert(preview.hasSource&&preview.selected==='false','the original renderer preview is available before applying');
  await click('.scene[data-scene=bamboo_dawn]');
  await ev('closePanel();setAtmosphere("bamboo_leaves",false);');
  assert(await until(`document.body.classList.contains('bamboo-visible')&&${model}.tier===2&&!SceneTransitions.status().snapshot`),
    'the actual bamboo mesh reaches highest quality and finishes its transition');
  assert(original===await identity(),'search, preview and apply preserve current media identity');
  assert(await ev('getComputedStyle(canvas).opacity==="1"&&getComputedStyle($("#playerView"),"::after").display==="none"'),'the grove shares the full player background');
  audit.geometry=await ev(model);
  assert(audit.geometry.nodes>500&&audit.geometry.canopyLeaves>1000&&audit.geometry.grasses>=450&&audit.geometry.triangles<200000,
    'bounded 3D geometry includes nodes, branches, leaves, undergrowth and path stones');
  await ev('setLyrics([{t:0,text:"清晨，林间的风把光吹亮",trans:"Light through the leaves."},{t:5,text:"小径尽头还有回声"}],"")');
  await capture('01-bamboo-lyrics');

  await ev('UiLayout.openDestination("visual:.tune-setting")');
  assert(await until('document.getElementById("tune-bamboo_dawn-pace")?.getClientRects().length'),'the same native controls are available in Effect tuning');
  await wait(280);
  await tune('pace',0);await wait(150);
  const still=await ev(`${model}.clock`),before=await frame();
  const range=await ev(`(()=>{const n=$("#tune-bamboo_dawn-beam");n.scrollIntoView({block:"center"});
    const r=n.getBoundingClientRect(),x=r.left+r.width*.5,y=r.top+r.height/2;
    return {x,y,near:r.left-9,hit:document.elementFromPoint(x,y)===n};})()`);
  assert(range.hit,'native pointer can reach the beam slider');
  await event('mousePressed',range.x,range.y,1);
  let held,pixels;
  try{
    await event('mouseMoved',range.near,range.y,1);await wait(180);
    held=await ev('getTune("bamboo_dawn","beam")');pixels=await frame();
  }finally{await event('mouseReleased',range.near,range.y,0);}
  audit.beam={value:held,change:delta(before,pixels)};
  assert(held===0&&audit.beam.change.pixels>110&&audit.beam.change.pixels<audit.beam.change.total*.45&&audit.beam.change.edges<audit.beam.change.pixels*.08,
    'held slider darkens the local shafts while both sides remain largely unchanged');
  assert(await ev(`${model}.clock===${still}&&JSON.parse(localStorage.getItem('ripple-tune')).bamboo_dawn.beam===0`),
    'while tuning the zero-speed frame is still and the slider persists');
  await tune('beam',70);await wait(140);const full=await frame();
  await tune('foliage',60);await wait(140);const thin=await frame();
  assert(delta(full,thin).pixels>100,'canopy density alters the rendered leaf geometry');
  await tune('foliage',140);await tune('pace',68);await ev('closePanel()');

  const spot=await ev(`(()=>{const f=nextSceneFrame(performance.now(),1);
    for(const u of [.60,.68,.75,.54])for(const v of [.63,.60,.56,.52]){
      const x=Math.round(f.width*u),y=Math.round(f.height*v),target=document.elementFromPoint(x,y);
      if(target?.closest('#playerView')&&!target.closest('button,.transport,.focus-lyric,.cover-wrap')
        &&!f.safeRects.some(r=>x>=r.x&&x<=r.right&&y>=r.y&&y<=r.bottom)
        &&BambooCore.pickGround(x/f.width,y/f.height,f.width/f.height))return {x,y};
    }return null;
  })()`);
  assert(spot,'the 3D path alongside the lyric and controls is safely targetable');
  await event('mousePressed',spot.x+28,spot.y,1);
  await event('mouseMoved',spot.x,spot.y,1);
  await wait(160);
  const gust=await ev(`${model}.gust`);
  await event('mouseReleased',spot.x,spot.y,0);
  audit.gust=gust;
  assert(gust?.dx===-1&&gust.power>0.2,'a real leftward drag starts a bounded gust in the scene');
  await capture('02-bamboo-gust');
  assert(await until(`${model}.gust===null`),'the local gust dissipates');

  await ev('setQuality("eco",false);');
  assert(await until(`${model}.tier===0&&${model}.leaves<=12`),'eco preserves the scene with reduced far vegetation and a bounded leaf budget');
  audit.eco=await ev(model);
  await capture('03-bamboo-eco');
  await ev('setAtmosphere("none");setQuality("ultra",false);');
  assert(await until(`${model}.leaves===0&&${model}.dust===0`),'turning off particles removes leaves and illuminated specks');
  await ev('setAtmosphere("bamboo_leaves");');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert(await until(`${model}.leaves===0&&${model}.dust===0`),'system reduced motion keeps the complete forest still');
  const quiet=await ev(`${model}.clock`);await wait(180);
  assert(quiet===await ev(`${model}.clock`),'the scene clock stays frozen');
  await call('Emulation.setEmulatedMedia',{features:[]});
  await ev('window.bambooLoss=NextScenes.surface().getContext("webgl2").getExtension("WEBGL_lose_context");bambooLoss.loseContext()');
  assert(await until(`NextScenes.inspect().lost&&${model}.mode==="canvas"`),'actual context loss switches to the projected grove');
  await capture('04-bamboo-static-fallback');
  await ev('bambooLoss.restoreContext()');
  assert(await until(`!NextScenes.inspect().lost&&${model}.mode==="webgl"&&${model}.tier===2`),'hardware drawing restores within the same view');

  const bands=['low','mid','high'];
  const files=bands.map(band=>path.join(root,'tools','fixtures','audio','cyber-'+band+'.wav'));
  const music=JSON.parse(process.env.RIPPLE_BAMBOO_MUSIC||'[]');
  const measurePlayback=process.env.RIPPLE_BAMBOO_SOAK==='1';
  assert([...files,...music].every(file=>fs.existsSync(file)),'the local frequency and music fixtures are available');
  await ev(`(async()=>{const tracks=await ripple.importAudioPaths(${JSON.stringify([...files,...music])});
    state.tracks=tracks;for(const track of tracks)track.userConfirmed=true;setVolume(0);})()`);
  if(measurePlayback){
    audit.sink=await ev(`(async()=>{await state.audioContext.setSinkId({type:'none'});return state.audioContext.sinkId.type;})()`);
    assert(audit.sink==='none','the duration sample isolates the visual and decoding work from the Windows output device');
    report.boundaries.push('Continuous playback uses a silent Web Audio sink and does not measure physical audio output.');
  }
  audit.audio=[];
  for(let i=0;i<files.length+music.length;i++){
    await ev(`(async()=>{selectTrack(${i},false,{deferEnrichment:true});audio.loop=true;setPlaybackIntent(true);await playAudio();})()`);
    assert(await until('!audio.paused&&audio.currentTime>1.52'),'testing uses actual local audio playback '+i);
    const level=await ev(`({bands:${model}.bands,centroid:state.visualFeatures.centroid,position:audio.currentTime,duration:audio.duration})`);
    audit.audio.push(level);
    if(i<3)assert(level.bands[i]>.001,'the correct shared band reaches the wind, twigs or foliage highlight '+bands[i]);
    await capture(i<3?'05-band-'+bands[i]:'06-music-'+String(i-2));
  }
  assert(audit.audio[0].bands[0]>audit.audio[1].bands[0]&&audit.audio[1].bands[1]>audit.audio[2].bands[1]&&audit.audio[2].bands[2]>audit.audio[1].bands[2],
    'low, mid and high tests remain separated at the renderer');

  if(measurePlayback){
    await ev('setQuality("auto",false);');
    assert(await ev('!audio.paused&&audio.duration-audio.currentTime>65'),'soak uses a playing recording with at least 65 seconds remaining');
    await ev(`(()=>{const b=window.bambooBench={begin:performance.now(),samples:[],js:[],tasks:[],media:audio.currentTime,last:0,mediaSamples:[],events:[],source:audio.currentSrc,rate:audio.playbackRate};
      const observer=new PerformanceObserver(list=>b.tasks.push(...list.getEntries().map(e=>e.duration)));
      observer.observe({type:'longtask',buffered:false});
      const sample=()=>b.mediaSamples.push({seconds:(performance.now()-b.begin)/1000,position:audio.currentTime,
        rate:audio.playbackRate,paused:audio.paused,ready:audio.readyState,context:state.audioContext?.currentTime,visible:!document.hidden});
      const events=['seeking','waiting','pause','ratechange','ended','emptied'];
      const log=event=>b.events.push({seconds:(performance.now()-b.begin)/1000,name:event.type,position:audio.currentTime});
      for(const type of events)audio.addEventListener(type,log);
      sample();const interval=setInterval(sample,1000);
      const originalStart=ExperienceTools.frameBegin,originalEnd=ExperienceTools.frameEnd;let began=0;
      ExperienceTools.frameBegin=function(now,fps,...args){if(fps){began=performance.now();if(b.last)b.samples.push(now-b.last);b.last=now;}return originalStart(now,fps,...args);};
      ExperienceTools.frameEnd=function(){if(began)b.js.push(performance.now()-began);began=0;return originalEnd();};
      b.finish=()=>{clearInterval(interval);observer.disconnect();sample();
        ExperienceTools.frameBegin=originalStart;ExperienceTools.frameEnd=originalEnd;
        for(const type of events)audio.removeEventListener(type,log);};
    })()`);
    await wait(61200);
    audit.soak=await ev(`(()=>{const b=bambooBench;b.finish();
      const percentile=(items,p)=>{const sorted=[...items].sort((a,b)=>a-b);return sorted[Math.floor((sorted.length-1)*p)];};
      return {seconds:(performance.now()-b.begin)/1000,advance:audio.currentTime-b.media,rate:b.rate,visible:b.mediaSamples.every(s=>s.visible),sameSource:audio.currentSrc===b.source,
        intervals:{frames:b.samples.length,p50:percentile(b.samples,.5),p95:percentile(b.samples,.95)},cpuP95:percentile(b.js,.95),
        longTasks:b.tasks,mediaSamples:b.mediaSamples,mediaEvents:b.events,viewport:[innerWidth,innerHeight,devicePixelRatio],level:state.qualityLevel};
    })()`);
    const soak=audit.soak,expected=soak.seconds*soak.rate;
    assert(soak.visible&&soak.sameSource&&soak.seconds>=60&&soak.advance>=expected*.94&&soak.advance<=expected*1.06
      &&!soak.mediaEvents.length&&soak.intervals.frames>1200,
      'one minute of visible continuous playback is sampled on the portable');
  }
  await ev('setQuality("eco",false);state.comfortMotion=true;syncComfortMotion();');
  const keep=await identity(),ids=await ev('SceneRegistry.items.filter(s=>!s.modeOnly).map(s=>s.id)');
  audit.switches=ids.length*2;
  for(let i=0;i<audit.switches;i++){
    await ev(`setScene(${JSON.stringify(ids[i%ids.length])},false,false);`);
    await wait(51);
  }
  assert(audit.switches>=50&&keep===await identity(),'ambient switching preserves track identity, source, queue, rate and selection generation');
  const usage=await ev('NextScenes.inspect()');
  assert(usage.contexts===1&&usage.programs<=5&&usage.pools.bambooLeaves===48&&usage.raf===0,'one retained context, bounded resources and no extra animation loop');
  await ev('state.comfortMotion=false;syncComfortMotion();applyAmbientPreset("bamboo_dawn",{announce:false});');
  const returned=await until(`NextScenes.inspect().active==="bamboo_dawn"&&${model}.mode==="webgl"&&!SceneTransitions.status().snapshot`);
  audit.returned=await ev(`({scene:state.scene,visible:document.body.classList.contains("bamboo-visible"),
    mode:MusicSpace.mode,allowed:ListeningStudio.sceneAllowed(),features:state.visualFeatures,
    atlas:NextScenes.inspect(),transition:SceneTransitions.status()})`);
  assert(returned,'switching back lands at a complete first frame');
  await ev(`(()=>{const request=window.requestAnimationFrame;
    window.requestAnimationFrame=function(callback){
      if(callback!==draw)return request(callback);
      window.requestAnimationFrame=request;
      window.droppedBambooFrame=performance.now();
      return request(()=>{});
    };
  })()`);
  assert(await until('window.droppedBambooFrame&&state.lastDraw>window.droppedBambooFrame+195',2500),
    'a missed compositor callback does not strand the shared render loop');
  await ev('setPlaybackIntent(false);audio.pause();');
  await capture('07-bamboo-restored');
  if(process.env.RIPPLE_BAMBOO_POSTER==='1'){
    const png=await ev(`(()=>{const target=document.createElement("canvas");target.width=980;target.height=648;
      const g=target.getContext("2d");g.drawImage(canvas,0,0,980,648);return target.toDataURL().split(",")[1];
    })()`);
    fs.writeFileSync(path.join(out,'scene-thumb.png'),Buffer.from(png,'base64'));
  }
  if(process.env.RIPPLE_BAMBOO_AUDIT==='1'){
    audit.referenceScenes=[];
    for(const id of ['reeds','eclipse','orrery','singularity','lightsea']){
      await ev(`(()=>{setQuality("ultra",false);const item=SceneRegistry.byId.get(${JSON.stringify(id)});
        applyTheme(item.theme);setScene(item.id,false);setAtmosphere("none",false);})()`);
      await wait(650);
      await capture('08-reference-'+id);
      audit.referenceScenes.push(id);
    }
  }
};

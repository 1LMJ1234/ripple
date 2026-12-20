'use strict';

module.exports=async({evaluate:ev,call,wait,report,assert,capture,root})=>{
  const path=require('node:path');
  const files=['low','mid','high'].map(f=>path.join(root,'tools/fixtures/audio/cyber-'+f+'.wav'));
  const evidence=report.fields={bands:[],interactions:[],switches:[]};
  await ev(`(async()=>{await ListeningDesign.go('immersive');setQuality('ultra',false);Appearance.set('dark');state.intensity=94;state.glow=65;
    const tracks=await ripple.importAudioPaths(${JSON.stringify(files)});
    if(tracks.length!==3)throw Error('Frequency fixtures missing');
    for(const track of tracks){await ripple.matchSelect({trackId:track.id,pure:true});track.userConfirmed=true;}
    state.tracks=tracks;setScene('silk',false,false);setAtmosphere('none',false,false);showSceneOnly(true);
  })()`);
  for(const [i,freq]of [80,900,7000].entries()){
    await ev(`(async()=>{selectTrack(${i},false,{deferEnrichment:true});audio.loop=true;setPlaybackIntent(true);await playAudio();})()`);
    await wait(1100);
    const result=await ev(`(()=>{const s=SceneCinema.inspect(),clock=s.clocks.find(c=>c.scene==='silk');
      const fft=state.spectrum,peak=Math.max(...fft),bin=fft.indexOf(peak),hz=bin*state.audioContext.sampleRate/(2*fft.length);
      return {peak:peak/255,bin,hz,index:Math.log(hz/55)/Math.log(13000/55)*63,sampleRate:state.audioContext.sampleRate,bins:fft.length,playing:!audio.paused,active:s.active,score:clock?.music};})()`);
    const expected=Math.log(freq/55)/Math.log(13000/55)*63;
    evidence.bands.push({freq,expected,...result});
    assert(result.active==='silk'&&result.playing&&result.peak>.2&&result.score?.some(v=>v>0),'real '+freq+' Hz audio drives the rendered silk scene');
    assert(Math.abs(result.index-expected)<(i===0?5:2.1),'peak at '+freq+' Hz falls in the expected logarithmic band');
    await capture('band-'+freq);
  }
  await ev("setPlaybackIntent(false);audio.pause();showSceneOnly(true);true");
  await wait(400);
  const baseline=()=>ev('JSON.stringify([state.trackSelectionGeneration,state.tracks[state.current]?.id,audio.src,audio.currentTime,audio.paused])');
  const id=await baseline();
  const scenes=await ev('SceneRegistry.items.filter(x=>SceneCinema.supported(x.id)).map(x=>x.id)');
  const canPaint=async scene=>{
    await ev(`(()=>{const s=SceneRegistry.byId.get('${scene}');applyTheme(s.theme,false);setScene(s.id,false,false);showSceneOnly(true);requestVisualPreview()})()`);
    for(let i=0;i<96;i++){
      if(await ev(`SceneCinema.inspect().active==='${scene}'&&!SceneTransitions.status().snapshot`))break;
      await wait(60);
    }
    const result=await ev("(()=>{const s=SceneCinema.inspect();return {active:s.active,programs:s.programs,pending:s.pending,error:s.error,width:s.width,height:s.height};})()");
    evidence.switches.push({scene,...result});
    assert(result.active===scene&&!result.error&&!result.pending&&result.programs<=3,scene+' linked and rendered within the shared 3-program limit');
  };
  const point=await ev('({x:innerWidth*.53,y:innerHeight*.59})');
  const send=(type,x,y,buttons=1)=>call('Input.dispatchMouseEvent',{type,x,y,buttons,button:'left',clickCount:1});
  for(const scene of scenes){
    await canPaint(scene);
    const {x,y}=point;
    await send('mousePressed',x,y);
    await send('mouseReleased',x,y,0);await wait(110);
    const b=await ev(`state.sceneBursts.filter(s=>s.scene==='${scene}').at(-1)`);
    evidence.interactions.push({scene,burst:b});
    assert(b&&Math.abs(b.x-x)<1.5&&Math.abs(b.y-y)<1.5,scene+' receives the actual pointer location');
  }
  await canPaint('silk');
  await ev('state.sceneBursts.length=0');
  await send('mousePressed',point.x,point.y);
  for(let i=1;i<=9;i++){await send('mouseMoved',point.x+i*21,point.y-41*Math.sin(i*.7));await wait(60);}
  await send('mouseReleased',point.x+189,point.y-41*Math.sin(6.3),0);
  const count=await ev("state.sceneBursts.filter(s=>s.scene==='silk').length");
  assert(count>=3&&count<=10,'silk drag emits bounded travelling disturbances');
  await capture('silk-drag');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await wait(260);
  await ev('state.sceneBursts.length=0');
  await send('mousePressed',point.x,point.y);await send('mouseReleased',point.x,point.y,0);
  assert(await ev("state.sceneBursts.length===0"),'reduced motion suppresses pointer waves');
  await call('Emulation.setEmulatedMedia',{features:[]});
  assert(await baseline()===id,'shader compilation, switching and interaction leave the paused track untouched');
};

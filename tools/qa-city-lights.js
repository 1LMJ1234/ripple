'use strict';
// A real muted player drives the city. Fixed input envelopes are used only
// for the registered, same-camera image comparison below.
module.exports=async({evaluate:ev,wait,capture,report,assert,seek,click,root,out})=>{
  const path=require('node:path');
  function set(name,value){return ev("NarrativeScenes.setParam("+JSON.stringify(name)+","+JSON.stringify(value)+");true");}
  async function until(test,ms=13000){
    const end=Date.now()+ms;
    while(Date.now()<end){if(await ev(test))return true;await wait(90);}
    return false;
  }
  const inspect='NarrativeScenes.inspect()';
  await ev(`(async()=>{
    await EntryMotion.finished;
    Appearance.set('dark');setQuality('ultra',false);await ListeningDesign.go("stage");
  })()`);
  await seek(3.95);
  await ev("ListeningStudio.chooseScenicStage('city_lights')");
  await wait(460);
  await ev("setLyrics([{t:.1,text:'夜空中的星河'},{t:4.6,text:'灯火穿过窗台'}],'');true");
  assert(await until(inspect+".geography==='ready'&&!SceneTransitions.status().snapshot"),'measured Midtown model is ready');
  await wait(600);
  report.initial=await ev(inspect);
  const s=report.initial;
  assert(s.citySource.models===4691&&s.scenicLight.street.roofs===520&&s.scenicLight.street.roads===40,'real buildings, roof details and street grid are intact');
  // The opening line now occupies the free sky. Test both placements: that
  // default must spare the buildings, and the centre must still project.
  assert(s.view.tilt===18&&s.depth.haze<.0001&&s.scenicLight.street.backdrop>1500,'shallow night flight opens on waterfront');
  assert(s.lyricSection==='singing'&&s.cityGlyph.lit===0&&s.cityGlyph.total===4691,'upper lyric clears the buildings');
  assert(s.scenicLight.lyric==='ffedd2'&&s.scenicLight.palette==='umber'&&s.scenicLight.window==='ffbf85'&&s.scenicLight.music.every(v=>v===0),'umber skyline, warm interiors and ivory lyrics are the default');
  await capture('player');
  await click('#sceneView');await wait(790);
  await capture('waterfront');
  if(process.env.RIPPLE_CAPTURE_CITY_THUMB==='1'){
    await ev("document.getElementById('endSceneView').style.visibility='hidden';true");
    await wait(170);await capture('city_lights');
    await require('./qa-gallery').savePreview({evaluate:ev,out,assert,id:'city_lights'});
    await ev("document.getElementById('endSceneView').style.removeProperty('visibility');true");
  }
  await set('cityPosition','center');
  assert(await until(inspect+'.cityGlyph.lit>0'),'centre lyric projects onto the buildings');
  report.centerGlyph=await ev(inspect+'.cityGlyph');
  await capture('projected-centre');
  await set('cityPosition','north');
  assert(await until(inspect+'.cityGlyph.lit===0'),'moving the lyric back into the sky clears the projection');
  await set('cityCameraStyle','manual');
  await set('cityInk','moon');await seek(1.65);
  assert(await until(inspect+".scenicLight.lyric==='ced9df'"),'a cool silver ink is selectable');
  await capture('moon');
  await set('cityInk','amber');
  assert(await until(inspect+".scenicLight.lyric==='f4d5b7'"),'an amber ink is selectable');
  await set('cityInk','pearl');
  assert(await until(inspect+".scenicLight.lyric==='faf6f2'"),'soft white remains available');
  await set('cityInk','ivory');
  await seek(3.95);await wait(550);
  report.palettes={};
  for(const [name,color] of [['teal','f0d2aa'],['violet','ffc69c'],['umber','ffbf85']]){
    assert(await ev(`(()=>{
      const select=document.querySelector('select[name=cityPalette]');
      if(!select)return false;
      select.value='${name}';select.dispatchEvent(new Event('change',{bubbles:true}));
      return true;
    })()`),'night palette selector accepts '+name);
    assert(await until(inspect+".scenicLight.window==='"+color+"'"),'palette settles to '+name);
    const scene=report.palettes[name]=await ev(inspect+'.scenicLight');
    assert(scene.lyric==='ffedd2'&&scene.palette===name,'palette leaves lyric ink intact');
    await capture(name);
  }
  const {lights,...envelopes}=await ev(`(()=>{
    const lights=[];
    const target=document.createElement('canvas'),w=target.width=innerWidth,h=target.height=innerHeight;
    const ctx=target.getContext('2d',{willReadFrequently:true});
    const probe=document.createElement('canvas');probe.width=200;probe.height=120;
    const g=probe.getContext('2d',{willReadFrequently:true});
    const lyrics=NarrativeCore.snapshot(state.lyrics,3.95,state.tracks[state.current].id,1);
    let now=performance.now();
    const draw=(pulse,paused=false,reduced=false,time=3.95)=>{
      now+=50;
      NarrativeScenes.render(ctx,'city_lights',{now,width:w,height:h,reduced,paused,analysed:true,lyrics:{...lyrics,time},pulse});
    };
    const read=()=>{
      g.drawImage(target,0,0,probe.width,probe.height);
      const d=g.getImageData(0,0,probe.width,probe.height).data,out=[];
      for(let i=0;i<d.length;i+=4)out.push(.2126*d[i]+.7152*d[i+1]+.0722*d[i+2]);
      return out;
    };
    // Local motion accumulates distance, so replay the same media interval
    // for each branch. Camera, ink, base traffic and final time are fixed.
    const measure=(pulse={},save=true,reduced=false)=>{
      draw(null,true,false,.95);
      for(let step=1;step<=60;step++)draw(pulse,false,reduced,.95+step*.05);
      if(save)lights.push(target.toDataURL('image/jpeg',.96).split(',')[1]);
      return read();
    };
    const mix={bass:.92,voice:.89,air:.81,phrase:.8,swell:.95,bands:new Float32Array(12).fill(.84)};
    // A one-frame jump in all inputs should settle on four independent
    // time scales, even if a future analyser sends unsmoothed samples.
    draw(null,true);
    draw(mix);
    const early=NarrativeScenes.inspect().scenicLight.music;
    for(let step=1;step<10;step++)draw(mix);
    const later=NarrativeScenes.inspect().scenicLight.music;
    const base=measure(),bass=measure({bass:1}),voice=measure({voice:1}),air=measure({air:1}),chorus=measure(mix);
    draw(null,true);
    const held=read();
    // Legacy fields must not move or relight a single building.
    const legacy=measure({wave:.45,waveStrength:1,hit:1},false);
    // Reduced motion freezes ordinary traffic and water at the start of
    // the interval too. Compare two frozen runs, not two different times.
    const still=measure({},false,true),quiet=measure(mix,false,true);
    function delta(a,b){
      let n=0,distance=0,drift=0;
      for(let i=0;i<a.length;i++){
        const v=Math.abs(a[i]-b[i]);
        if(v>10)n++;
        distance+=v;
        drift+=b[i]-a[i];
      }
      return {mean:distance/a.length,fraction:n/a.length,drift:drift/a.length};
    }
    return {lights,early,later,bass:delta(base,bass),voice:delta(base,voice),air:delta(base,air),
      timbre:delta(voice,air),chorus:delta(base,chorus),held:delta(chorus,held),quiet:delta(still,quiet),legacy:delta(base,legacy)};
  })()`);
  report.envelopes=envelopes;
  for(const [i,name] of ['base','bass','voice','air','swell'].entries()){
    require('node:fs').writeFileSync(path.join(out,'light-'+name+'.jpg'),Buffer.from(lights[i],'base64'));
  }
  const {bass,voice,air,timbre,chorus,quiet,legacy,early,later}=report.envelopes;
  assert(early.every((n,i)=>n>0&&n<later[i]*.25),'a 50 ms accent does not switch the city on');
  assert(bass.fraction>.012&&voice.fraction>.012&&air.fraction>.012,'three isolated frequency groups affect materials');
  assert(timbre.mean>1,'glass and interiors change different pixels');
  assert(chorus.fraction>.1&&chorus.mean>3,'sustained input displaces the reflections, traffic and interior shadows');
  assert(Math.abs(chorus.drift)<chorus.mean*.22,'lit regions relocate without a common brightness surge');
  assert(report.envelopes.held.mean<.1,'pause holds the integrated positions of the city');
  assert(legacy.mean<.1,'old radial and percussion inputs have no effect');
  assert(quiet.mean<.5,'reduced motion suppresses injected frequency response');
  report.boundaries.push('Fixed-camera images isolate low, middle, high and sustained movement over the same three-second interval. Real WAVs separately verify the analyser and local control.');
  const files=['cyber-low','cyber-mid','cyber-high','stage-beats'].map(name=>path.join(root,'tools','fixtures','audio',name+'.wav'));
  await ev(`(async()=>{
    const tracks=await ripple.importAudioPaths(${JSON.stringify(files)});
    if(tracks.length!==4)throw Error('four local WAVs required');
    for(const t of tracks){await ripple.matchSelect({trackId:t.id,pure:true});t.userConfirmed=true;}
    state.tracks=tracks;
  })()`);
  report.tones=[];
  for(let i=0;i<4;i++){
    await ev(`(async()=>{selectTrack(${i},false,{deferEnrichment:true});audio.loop=true;setPlaybackIntent(true);await playAudio()})()`);
    if(i===3)break;
    await wait(2690);
    const data=await ev(inspect+'.scenicLight');
    const peak=Math.max(...data.spectrum),band=data.spectrum.indexOf(peak);
    report.tones.push({peak,band,channels:data.music});
    assert(peak>.12&&band>=[0,4,8][i]&&band<=[2,7,11][i],'live frequency group '+i+' lights its band');
  }
  assert(await until(inspect+'.scenicLight.music.some(v=>v>.08)',7500),'an actual beat recording reaches city materials');
  await wait(600);
  report.live=await ev(inspect+'.scenicLight');
  await capture('beat');
  await set('musicLight',0);
  assert(await until(inspect+'.scenicLight.music.every(v=>v===0)&&'+inspect+'.scenicLight.spectrum.every(v=>v===0)'), 'local light control stops music modulation');
  await set('musicLight',.65);
  assert(await until(inspect+'.scenicLight.music.some(v=>v>.04)'), 'restoring local lighting does not require restarting playback');
  await ev("state.musicGlow=0;true");
  assert(await until(inspect+'.scenicLight.spectrum.every(v=>v===0)&&'+inspect+'.scenicLight.music.every(v=>v===0)'), 'global light control suppresses every district');
  await ev("state.musicGlow=100;setPlaybackIntent(false);audio.pause();true");
  assert(await until(inspect+'.scenicLight.music.every(v=>v===0)&&'+inspect+'.scenicLight.spectrum.every(v=>v===0)'), 'paused frames clear live envelopes');
  await ev(`(async()=>{
    await SourceBrowser.original({stay:true});
    audio.loop=false;
    setPlaybackIntent(true);await playAudio();
    document.head.insertAdjacentHTML('beforeend','<style>.toast,#endSceneView{visibility:hidden!important}</style>');
  })()`);
  assert(await until("state.tracks[state.current]?.source==='studio'&&!audio.paused&&"+inspect+".active==='city_lights'"),'bundled composition plays in city view');
  report.performance=[];
  for(const name of ['teal','violet','umber']){
    await set('cityPalette',name);
    await seek(22);await wait(2160);
    const sample=await ev(inspect+'.scenicLight');
    report.performance.push({palette:sample.palette,channels:sample.music,time:sample.traffic});
    assert(sample.palette===name&&sample.music.some(v=>v>.06)&&sample.traffic>22,'actual music reaches '+name);
    await capture('song-'+name);
  }
  await ev("setPlaybackIntent(false);audio.pause();true");
  await set('cityTilt',70);await wait(1300);
  report.overhead=await ev(inspect+'.cityCamera');
  const {bounds,footprint}=report.overhead;
  assert(footprint&&footprint[0]>=bounds.left-.01&&footprint[1]>=bounds.top-.01&&footprint[2]<=bounds.right+.01&&footprint[3]<=bounds.bottom+.01,'aerial view remains within official orthophoto bounds');
  await capture('overhead');
  await set('day','dawn');
  assert(await until(inspect+'.scenicLight.mix>.98'),'daylight remains available');
  await capture('day');
};

'use strict';
module.exports=async({evaluate:ev,call,wait,capture,report,assert,seek,click,key})=>{
  const result=report.scenic={},status='NarrativeScenes.inspect()';
  async function until(code,ms=6800){
    for(const start=Date.now();Date.now()-start<ms;){
      const val=await ev(code);if(val)return val;
      await wait(45);
    }
    return false;
  }
  await ev(`(async()=>{await EntryMotion.finished;Appearance.set('dark');setQuality('ultra',false);await ListeningDesign.go("stage");})()`);
  await wait(410);
  const track=()=>ev(`JSON.stringify([state.trackSelectionGeneration,state.tracks[state.current]?.id,state.playQueue,audio.src,audio.playbackRate])`);
  const before=await track();
  const sceneSet=(key,value)=>ev(`NarrativeScenes.setParam('${key}',${JSON.stringify(value)});true`);
  const lines=[{t:.1,text:'等雨停下来',trans:'Until the rain lets up'},{t:4.6,text:'最后一班车'}];
  const [w,h]=await ev('[innerWidth,innerHeight]');
  const drag=async()=>{
    for(let i=0;i<=10;i++){
      await call('Input.dispatchMouseEvent',{type:i===0?'mousePressed':i<10?'mouseMoved':'mouseReleased',
        x:w*(.31+.038*i),y:h*(.57+.037*Math.sin(i)),button:'left',buttons:i<10?1:0,clickCount:i===0||i===10?1:0});
      await wait(29);
    }
  };
  for(const name of ['fogged_car','rain_platform','neon_alley','city_lights']){
    await seek(3.89);
    await ev(`ListeningStudio.chooseScenicStage('${name}')`);
    await wait(540);
    await ev(`setLyrics(${JSON.stringify(lines)},'');true`);
    assert(await until(`NarrativeScenes.frameReady('${name}')&&!${status}.error&&!SceneTransitions.status().snapshot`),'real native '+name+' loads and finishes its transition');
    if(name==='city_lights')assert(await until(`${status}.geography==="ready"`),'city source is completely loaded');
    const info=result[name]={};
    info.player=await ev(`({mode:document.body.dataset.singleMode,view:document.body.dataset.playbackView,eligible:canViewScene(),rect:$('#sceneView').getBoundingClientRect().toJSON()})`);
    assert(info.player.eligible&&info.player.rect.width>24,'viewing button is available on '+name);
    await wait(210);await capture(name+'-player');await click('#sceneView');
    assert(await until(`state.sceneViewing&&document.body.classList.contains("narrative-active")&&getComputedStyle($('.narrative-toolbar')).visibility==='hidden'&&getComputedStyle($('.transport')).visibility==='hidden'`),'viewing hides panels and preserves the staged renderer for '+name);
    await wait(740);
    if(name==='fogged_car'){
      await seek(1.42);
      assert(await until(`${status}.handwriting?.ordered>=4&&${status}.handwriting?.progress>0`),'default Chinese lyrics use ordered medians');
      await wait(260);
      info.writing=await ev(`${status}.handwriting`);
      assert(info.writing.font==='finger'&&info.writing.progress<.98,'brush contact is still writing mid-line');
      await capture(name+'-writing');
      await seek(3.89);await wait(380);await capture(name+'-written');
      const completed=await ev(`${status}.handwriting.progress`);
      await seek(1.42);await wait(240);
      assert(completed>info.writing.progress&&Math.abs(await ev(`${status}.handwriting.progress`)-info.writing.progress)<.01,'a seek restores the same partial stroke');
      await drag();await wait(230);
      assert(await ev('state.sceneViewing&&audio.paused'),'dragging across the mist does not show controls or resume playback');
      info.glass=await ev(status);
      assert(info.glass.manualSamples>=8&&info.glass.manualSamples<=512&&info.glass.water?.wipeRuns>0,'a hand drawn stroke deposits moisture with bounded samples');
      await capture(name+'-manual');
      await sceneSet('fogFont','shared');
      assert(await until(`${status}.handwriting?.font==="shared"`),'global font can be explicitly selected');
      await sceneSet('fogFont','finger');
    }else if(name==='city_lights'){
      await sceneSet('day','night');await sceneSet('cityTilt',58);await wait(1220);
      info.city=await ev(status);
      const roads=info.city.scenicLight.street;
      assert(roads?.roads===40&&roads.roofs===520&&info.city.buildings===4691&&info.city.cityGlyph?.lit>0,'city adds roof details and street light geometry without losing lyric-lit buildings');
      await capture(name+'-night');
      await seek(1.79);await wait(310);
      assert(Math.abs(await ev(`${status}.scenicLight.traffic`)-1.79)<.18,'traffic follows a media seek');
      await drag();await wait(540);
      assert((await ev(`${status}.view.x`))!==info.city.view.x&&await ev("state.sceneViewing"),'panning the city preserves scene observation');
      await sceneSet('day','dawn');
      assert(await until(`${status}.scenicLight.mix>.98`),'street lighting responds to dawn');
      await capture(name+'-dawn');
    }else{
      await sceneSet('weather',1.55);await wait(450);info.wet=await ev(status);
      assert(info.wet.rain.streaks>420&&info.wet.rain.impacts>0&&info.wet.rain.impacts<=480&&info.wet.scenicLight.reflection?.updates>0,'bounded splash pool and wet mirror visible on '+name);
      assert(info.wet.scenicLight.district?.blocks===36&&info.wet.surfaces.loaded>=4&&info.wet.triangles>15000&&info.wet.drawCalls<150,'batched station environment and textures on '+name);
      const {setbacks,tanks,aerials}=info.wet.scenicLight.district;
      assert(setbacks>0&&tanks>0&&aerials>0,'roof details and stepped towers on '+name);
      assert(!info.wet.scenicLight.preparing&&!info.wet.scenicLight.compileError&&info.wet.surfaces.uploaded>=15&&!info.wet.surfaces.failed,'textured materials are prepared before revealing '+name);
      await capture(name+'-wet');await sceneSet('platformView','track');await sceneSet('platformLight','late');await wait(940);await capture(name+'-late');
      await sceneSet('weather',0);
      assert(await until(`${status}.rain.streaks===0&&${status}.rain.impacts===0`),'dry weather clears streaks and splash points on '+name);
      await sceneSet('weather',1);await ev("state.comfortMotion=true;syncComfortMotion();true");
      assert(await until(`${status}.rain.streaks===0&&!${status}.rain.impacts`),'comfort motion suppresses rain on '+name);
      await ev('state.comfortMotion=false;syncComfortMotion();true');
    }
    await key('Escape','Escape',27);
    assert(await until(`!state.sceneViewing&&document.activeElement===$('#sceneView')&&getComputedStyle($('.transport')).visibility==='visible'`),'Escape restores the same mode with keyboard focus on '+name);
    if(name==='fogged_car'){
      await wait(370);await click('[data-narrative-clear]');
      assert(await until(`${status}.manualSamples===0&&${status}.water?.wipeRuns===0&&${status}.handwriting?.ordered>=4`),'clearing hand marks keeps lyric strokes');
    }
    assert(before===await track()&&await ev('audio.paused'),'viewing, dragging and returning preserve queue and transport on '+name);
  }
};

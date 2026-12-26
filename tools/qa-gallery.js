'use strict';
const savePreview=async ({evaluate:ev,out,assert,id})=>{
  const fs=require('node:fs'),path=require('node:path');
  // Resize the actual composited frame, including independent WebGL surfaces.
  const png=fs.readFileSync(path.join(out,id+'.png')).toString('base64');
  const {image,frame,contrast,mean}=await ev(`(async()=>{
    const img=new Image();img.src='data:image/png;base64,${png}';await img.decode();
    const c=document.createElement('canvas'),g=c.getContext('2d',{willReadFrequently:true});
    const W=img.naturalWidth,H=img.naturalHeight,w=360,h=225,s=Math.min(W/w,H/h);
    c.width=w;c.height=h;g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
    g.drawImage(img,(W-w*s)/2,(H-h*s)/2,w*s,h*s,0,0,w,h);
    const data=g.getImageData(0,0,w,h).data;
    let m=0,v=0;
    for(let i=0;i<data.length;i+=4){
      const luma=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];m+=luma;v+=luma*luma;
    }
    m/=w*h;
    const image=c.toDataURL('image/png').split(',')[1];
    c.width=W;c.height=H;g.drawImage(img,0,0);
    return {image,frame:c.toDataURL('image/webp',.94).split(',')[1],contrast:+Math.sqrt(v/(w*h)-m*m).toFixed(2),mean:+m.toFixed(2)};
  })()`);
  assert(contrast>6&&mean>4&&mean<239,'visible composited preview for '+id);
  for(const [directory,file,data] of [['thumbnails',id+'.png',image],['frames',id+'.webp',frame]]){
    fs.mkdirSync(path.join(out,directory),{recursive:true});
    fs.writeFileSync(path.join(out,directory,file),Buffer.from(data,'base64'));
  }
  return {mean,contrast};
};

module.exports=async({evaluate:ev,assert,capture,wait,report,seek,out,previews=false})=>{
  const g=report.gallery={};
  await ev(`(async()=>{await EntryMotion.finished;await ListeningDesign.go("immersive");Appearance.set("dark");setQuality("ultra",false);state.intensity=94;state.glow=65;})()`);
  await wait(650);await seek(3.94);
  if(previews)await ev(`(()=>{const style=document.createElement('style');
    style.textContent='#endSceneView,.narrative-subtitles,.toast,#moteLayer{display:none!important}';
    document.head.append(style);})()`);
  const items=await ev("SceneRegistry.items.filter(i=>i.renderer!=='recital').map(({id,name,modeOnly,category,description})=>({id,name,stage:!!modeOnly,category,description})).sort((a,b)=>Number(a.stage)-Number(b.stage))");
  const fingerprint=()=>ev(`JSON.stringify([state.trackSelectionGeneration,state.tracks[state.current]?.id,state.playQueue,audio.src,audio.currentTime,audio.paused])`);
  const before=await fingerprint();
  const timbre=()=>ev('JSON.stringify([state.volume,state.eqGains,state.audioFx,SoundLab.inspect().prefs])');
  const originalSound=await timbre();
  const sample=()=>ev(`(async()=>{
    const info=NarrativeScenes.inspect(),next=NextScenes.inspect(),film=SceneCinema.inspect();
    const w=96,h=64,c=document.createElement('canvas'); c.width=w;c.height=h;
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#07101d';ctx.fillRect(0,0,w,h);
    ctx.drawImage(canvas,0,0,w,h);
    if(isArchitectureScene()&&state.sceneViewing&&monolithRenderer?.ready){
      monolithRenderer.hasFrame=false;draw(performance.now(),true);
      ctx.drawImage(monolithCanvas,0,0,w,h);
    }
    const pixels=ctx.getImageData(0,0,w,h).data;
    let sum=0,m2=0,peak=0,dark=0,clip=0,k=0;
    for(let i=0;i<pixels.length;i+=4){
      const v=(pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722);
      sum+=v;m2+=v*v;peak=Math.max(peak,v);dark+=Number(v<=5);clip+=Number(v>=250);k++;
    }
    return {average:+(sum/k).toFixed(2),contrast:+Math.sqrt(m2/k-sum*sum/(k*k)).toFixed(2),peak:Math.round(peak),dark:+(dark/k).toFixed(2),clip:+(clip/k).toFixed(3),
      scene:state.scene,view:state.sceneViewing,stage:info.active,three:info.renderer,triangles:info.triangles,calls:info.drawCalls,level:state.qualityLevel,
      next:next.active,usesNext:!info.active&&NextScenes.supported(state.scene),terrainWorker:next.terrainWorker,terrainCache:next.terrainCache,
      geometry:next.triangles,quality:next.quality,meadow:state.scene==='reeds'?ReedMeadow.inspect():null,
      film:film.active,requiresFilm:!info.active&&SceneCinema.supported(state.scene),ready:film.ready,cinemaError:film.error,nextError:next.error,narrativeError:info.error,frame:state.renderFrame};
  })()`);
  for(const {id,name,stage,category,description}of items){
    if(stage){
      const line={fogged_car:'雾里见你',city_lights:'星河',rain_platform:'最后一班车',neon_alley:'雨落在长街'}[id];
      await ev(`(async()=>{showSceneOnly(false);await ListeningStudio.chooseScenicStage('${id}');})()`);
      await wait(475);
      await ev(`setLyrics([{t:.1,text:'${line}'},{t:4.6,text:'等雨停下来'}],'');true`);
      if(previews)await ev('showSceneOnly(true);true');
    }else{
      await ev(`(()=>{const scene=SceneRegistry.byId.get('${id}');applyTheme(scene.theme,false);setScene(scene.id,false,false);setAtmosphere('none',false,false);showSceneOnly(true);requestVisualPreview()})()`);
    }
    await wait(stage?1240:825);
    const ready=stage
      ? `NarrativeScenes.frameReady('${id}')&&(
        '${id}'==='city_lights'?NarrativeScenes.inspect().geography==='ready':
        '${id}'==='fogged_car'?NarrativeScenes.inspect().handwriting?.ordered>=3:
        NarrativeScenes.inspect().surfaces?.loaded>=4)`
      : `state.scene==='${id}'&&(!SceneCinema.supported('${id}')||SceneCinema.inspect().active==='${id}')
        &&(!NextScenes.supported('${id}')||NextScenes.inspect().active==='${id}')
        &&(!ExhibitScenes.supported('${id}')||ExhibitScenes.inspect().id==='${id}')
        &&('${id}'!=='alpine_frost'||NextScenes.alpineReady())
        &&('${id}'!=='bamboo_dawn'||NextScenes.bambooReady())
        &&('${id}'!=='dusk_beacon'||BeaconScene.inspect().active)`;
    let settled=false;
    for(let n=0;n<120&&!settled;n++){
      settled=await ev(`!SceneTransitions.status().snapshot&&(${ready})`);
      if(!settled)await wait(65);
    }
    assert(settled,'finished loading '+id);
    if(previews&&id==='rain_platform'){
      // Wait for the real train. Restore the original paused media cue
      // before capturing the platform and its lyric board.
      await ev('setPlaybackIntent(true);playAudio()');
      for(let n=0;n<180;n++){
        if(await ev('NarrativeScenes.inspect().train.x>=-2.3'))break;
        await wait(70);
      }
      await ev('setPlaybackIntent(false);audio.pause()');
      await seek(3.94);
      assert(await ev('Math.abs(NarrativeScenes.inspect().train.x)<3'),'service has reached the platform');
    }
    await ev("draw(performance.now(),true);true");
    await wait(148);
    g[id]={name,category,description,...await sample()};
    await capture(id);
    if(previews)g[id].preview=await savePreview({evaluate:ev,out,assert,id});
    console.log(id,g[id].average,g[id].contrast,g[id].stage||g[id].scene);
    assert(stage?g[id].stage===id&&g[id].three==='three':g[id].scene===id&&g[id].view,'renders '+id+' on its own player surface');
    const data=g[id];
    if(!stage&&data.usesNext)assert(data.next===id,'active expansion surface matches '+id);
    if(id==='alpine_frost')assert(!data.terrainWorker&&data.terrainCache<=2&&data.geometry>90000&&data.contrast>12,'detailed terrain is displayed without a stale coarse mesh');
    if(id==='bamboo_dawn')assert(data.contrast>12,'the grove has visible contrast');
    if(id==='reeds')assert(data.meadow?.active&&data.meadow.plumes===9&&data.meadow.plants>80&&data.meadow.plate?.[0]>=768&&data.contrast>12,'reed landscape, textured plumes and sunlit sky are visible');
    if(id==='sanctum')assert(data.contrast>12,'a lit hall survives the final canvas composite');
    if(!stage&&g[id].requiresFilm)assert(g[id].film===id,'shader finished and rendered on '+id);
    assert(!(stage?g[id].narrativeError:g[id].nextError||g[id].cinemaError),'scene renderer reports no errors on '+id);
    if(!previews)assert(await fingerprint()===before&&await timbre()===originalSound,
      'selection, queue, clock, EQ, room and volume are unchanged for '+id);
  }
  assert(items.length===25&&Object.keys(g).length===25,'all 21 backgrounds and 4 scenic lyric stages render');
  assert(await fingerprint()===before,'scene changes leave the queue, selected file and paused time intact');
};

module.exports.savePreview=savePreview;

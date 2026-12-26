'use strict';
// Run with the isolated, muted fixture player through run-interface-review.
module.exports=async({e,go,test,ok,runJS,click,wait,press,change,over,page,snap,call,theme,report,escape,socket,out})=>{
  const tool=id=>'#playerTuning [data-tool="'+id+'"]';
  const read=()=>e('({mode:MusicSpace.mode,view:MusicSpace.view,scene:state.scene,current:SceneRegistry.currentId(),stage:ListeningStudio.selectedScenicStage(),pinned:playerTuning.hasAttribute("data-fixed"),position:MusicSpace.clock(),track:state.current})');
  const expect=async(name,id,pin=false)=>{
    const result=await read();
    if(result.current!==id||pin&&!result.pinned)console.log(name,id,result);
    test(name,result.scene===id&&result.mode==='immersive'&&result.view==='single'&&result.current===id&&
      (!pin||result.pinned)&&result.track===0&&Math.abs(result.position-2.34)<.14);
  };
  const ready=async id=>runJS(async id=>{
    const deadline=performance.now()+7600;
    while(performance.now()<deadline){
      if(SceneRegistry.currentId()===id&&!SceneTransitions.status().snapshot&&
        (id!=='bamboo_dawn'||['webgl','canvas'].includes(BambooScene.inspect().mode))&&
        (id!=='alpine_frost'||NextScenes.alpineReady())&&
        (!NarrativeScenes.supported(id)||NarrativeScenes.frameReady(id))&&
        (!ImmersiveScenes.supported(id)||ImmersiveScenes.inspect()?.id===id))return true;
      await new Promise(resolve=>setTimeout(resolve,64));
    }
    return false;
  },id);
  await theme('dark','liquid');
  await go('immersive');
  await e('setScene("dusk_beacon");MusicSpace.seek(2.34);state.autoHide=false');
  await wait(721);
  const route=process.env.RIPPLE_REVIEW_ROUTE||'paths';
  if(route==='actions')return require('./immersive-actions.cjs')({e,test,runJS,ready,wait,call,report});
  if(route==='film')return require('./immersive-film.cjs')({e,call,socket,out,test,runJS,wait,click,snap,ready,report});
  if(route==='motion')return require('./immersive-motion.cjs')({e,click,runJS,test,ready,report,wait,call,snap});
  if(route==='pointer')return require('./immersive-pointer.cjs')({e,expect,test,runJS,ready,wait,snap,call,report});
  const names=await e('SceneRegistry.items.map(s=>s.id)');
  const next='#sceneSteps [data-step="1"]',prev='#sceneSteps [data-step="-1"]';
  await click(next);
  test('fog window becomes ready',await ready('fogged_car'));
  await expect('next from the beacon keeps playback and mode','fogged_car');
  await snap('after-beacon',120);
  await click(prev);
  await expect('back returns to the beacon','dusk_beacon');
  await click('#duetTuneVisual');
  await wait(510);
  await click(tool('pin'));
  await wait(440);
  await click(tool('next'));
  await wait(270);
  await expect('preview holds mode, scene, time and pin','dusk_beacon',true);
  await ok('next previews fog', 'document.querySelector("#playerTuning select[data-tool=scene]").value==="fogged_car"');
  await snap('quick-preview',120);
  await click(tool('enter'));
  test('quick fog window becomes ready',await ready('fogged_car'));
  await expect('pinned action applies in place','fogged_car',true);
  await click(tool('undo'));
  await wait(400);
  await expect('pinned undo stays in place','dusk_beacon',true);
  await ok('undo also restores the preview', 'document.querySelector("#playerTuning select[data-tool=scene]").value==="dusk_beacon"');
  await change(tool('scene'),'hanabi');
  await click(tool('enter'));
  await wait(622);
  await expect('illustrated background selectable from quick settings','hanabi',true);
  await click(tool('close'));
  await wait(461);
  await page('visual:.scenes');
  await wait(380);
  const card='.scene-grid .scene[data-scene="city_lights"]';
  await over(card);
  await wait(302);
  await expect('hover on the full gallery is a preview only','hanabi');
  await click(card);
  await wait(375);
  await click('.landscape-detail .save-scene');
  await expect('favorite never selects a stage','hanabi');
  await ok('favorite persisted','state.sceneFavorites.has("city_lights")');
  await click('.landscape-detail .choose-scene');
  test('city ready',await ready('city_lights'));
  await expect('full gallery applies in the same player','city_lights');
  await ok('recents use the background id','JSON.parse(localStorage.getItem("ripple-scene-history"))[0]==="city_lights"');
  await e('document.querySelector("#sceneSteps [data-step=\\\"1\\\"]").focus()');
  await press('Enter','Enter',13);
  await expect('Enter selects the next background','rain_platform');
  await wait(430);
  // Check real listeners and their state after rapid foreground changes.
  const result=await runJS(async list=>{
    const step=document.querySelector('#sceneSteps [data-step="1"]');
    const prev=document.querySelector('#sceneSteps [data-step="-1"]');
    const start=state.scene;
    for(let dir of [1,-1])for(let i=0;i<list.length;i++){
      const from=state.scene,to=list[(list.indexOf(from)+list.length+dir)%list.length];
      const action=dir===1?step:prev;
      if(action.dataset.destination!==to)return ['stale target',from,to,action.dataset.destination];
      action.click();
      if(state.scene!==to||MusicSpace.mode!=='immersive'||SceneRegistry.currentId()!==to)return ['selection mismatch',to,state.scene];
      if(i%7===6)await new Promise(resolve=>setTimeout(resolve,8));
    }
    if(state.scene!==start)return ['loop',state.scene,start];
    return [];
  },names);
  if(result.length)console.log(result);
  test('all 38 backgrounds loop in both directions',result.length===0);
  await expect('rapid steps never seek or switch modes','rain_platform');
  test('latest requested frame wins',await ready('rain_platform'));
  await page('visual:.scenes');
  await wait(456);
  const curation=await runJS(async list=>{
    for(const id of list){
      const card=document.querySelector('.scene-grid [data-scene="'+id+'"]');
      card.click();
      const dialog=document.querySelector('.landscape-detail');
      const btn=dialog.querySelector('.save-scene');
      if(!dialog.open)return ['detail',id];
      const before=state.sceneFavorites.has(id);
      btn.click();
      if(state.sceneFavorites.has(id)===before)return ['favorite',id];
      btn.click();dialog.close();
      if(state.sceneFavorites.has(id)!==before||state.scene!=='rain_platform'||MusicSpace.mode!=='immersive')return ['mode',id];
      await Promise.resolve();
    }
    return [];
  },names);
  if(curation.length)console.log(curation);
  test('all gallery favorites reversible without playback changes',!curation.length);
  await e('closePanel()');
  await wait(580);
  const edits=await runJS(async list=>{
    for(const id of list){
      if(state.scene===id)continue;
      const from=state.scene;
      await SceneBrowser.activate(SceneRegistry.byId.get(id));
      const recent=JSON.parse(localStorage.getItem('ripple-scene-history'));
      if(recent[0]!==id||recent.length>8||state.scene!==id||MusicSpace.mode!=='immersive')return ['apply',id];
      if(!EditSession.undo()||state.scene!==from||MusicSpace.mode!=='immersive')return ['undo',id];
    }
    return [];
  },names);
  if(edits.length)console.log(edits);
  test('all changes can be undone without touching stage preferences',!edits.length);
  await wait(355);
  await e("ListeningStudio.chooseScenicStage('hanabi')");
  await wait(1148);
  test('stage remains explicitly accessible',(await read()).stage==='hanabi');
  await click(next);
  await wait(638);
  const staged=await read();
  test('stage steps do not replace selected background',staged.stage==='pixelport'&&staged.scene==='rain_platform'&&staged.mode==='stage');
  await snap('stage',229);
  await go('immersive');
  await expect('stage exit restores last background','rain_platform');
  await go('stage');
  test('stage selection retained',(await read()).stage==='pixelport');
  report.immersivePaths={scenes:names.length,stageCount:await e('SceneRegistry.stageItems.length')};
};

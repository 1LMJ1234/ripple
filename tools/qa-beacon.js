'use strict';

module.exports=async({evaluate:ev,call,assert,capture,wait,report,click,key,fallback})=>{
  const audit=report.beacon={}, b='BeaconScene.inspect()';
  async function until(code,ms=5800){
    for(const start=Date.now();Date.now()-start<ms;){
      const v=await ev(code);
      if(v)return v;
      await wait(34);
    }
    return null;
  }
  const identity=()=>ev(`JSON.stringify([state.trackSelectionGeneration,state.tracks[state.current]?.id,state.playQueue,audio.src,audio.currentTime,audio.playbackRate,audio.paused])`);
  await ev(`(async()=>{await EntryMotion.finished;await ListeningDesign.go("immersive");setQuality("ultra",false);
     Appearance.set('dark');applyMaterial('liquid');state.intensity=94;})()`);
  const before=await identity();
  if(fallback){
    const path=await ev(`(()=>{
      NextScenes.prepare('alpine_frost');
      const gl=NextScenes.surface()?.getContext('webgl2');
      if(!gl)return 'unavailable';
      const loss=gl.getExtension('WEBGL_lose_context');
      if(!loss)throw Error('Cannot exercise the missing-context path');
      loss.loseContext();
      return 'context-loss';
    })()`);
    audit.fallback=path;
    if(path==='context-loss')assert(await until('NextScenes.inspect().lost'),'an actual lost context forces the compatibility path');
  }
  await ev("UiLayout.openDestination('visual:.scenes')");
  assert(await until(`$('#sceneSearch')?.getClientRects().length`),'scene browser can open while music is loaded');
  await wait(440);
  audit.choices=await ev(`(()=>{
    const grid=$('.scene-grid'),buttons=[...grid.querySelectorAll('button.scene:not([hidden])')];
    const b=grid.getBoundingClientRect();
    const captions=buttons.map(el=>({name:el.dataset.scene,overflow:el.scrollWidth-el.clientWidth,
      title:parseFloat(getComputedStyle(el.querySelector('span')).fontSize),
      text:parseFloat(getComputedStyle(el.querySelector('small')).fontSize),
      shown:el.getBoundingClientRect().bottom<=Math.min(innerHeight,b.bottom,document.querySelector('#effectPanel[data-rail-player]')?innerHeight:$('#settingsPlayback').getBoundingClientRect().top)+1}));
    return {total:buttons.length,visible:captions.filter(c=>c.shown).length,
      bad:captions.filter(c=>c.overflow>1||c.title<13||c.text<11.9)};
  })()`);
  assert(audit.choices.total===31&&audit.choices.visible>=4&&!audit.choices.bad.length,'scene cards have readable captions and two complete rows');
  await capture('00-choices');await click('#sceneSearch');
  const original=await ev('SceneRegistry.currentId()');
  const timbre=()=>ev('JSON.stringify([state.eqGains,state.audioFx,state.volume,SoundLab.inspect().prefs])');
  const unchanged=await timbre();
  await call('Input.insertText',{text:'暮屿'});
  const scene='.scene[data-scene=dusk_beacon]';
  assert(await until(`!$('${scene}').hidden&&$('${scene} img').naturalWidth>0`),'the lighthouse is searchable and has an offline preview');
  assert(await until(`SceneBrowser.inspect().match==='dusk_beacon'&&$('.scene-exhibit').dataset.preview==='dusk_beacon'&&
    $('.scene-exhibit img').naturalWidth>0&&$('.scene-exhibit figcaption span').textContent==='预览'`),'a unique result previews the searched scene without changing playback');
  audit.catalog=await ev(`(()=>{
    const card=$('${scene}'),hint=$('#sceneMatchHint'),r=card.getBoundingClientRect(),bar=$('#sceneSearch'),
      title=$('.scene-exhibit figcaption strong').getBoundingClientRect(),policy=$('#scenePolicySelect').getBoundingClientRect();
    bar.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}));
    return {ime:SceneRegistry.currentId(),dialogOpen:!!document.querySelector('.landscape-detail[open]'),
      distinct:title.right<=policy.left||policy.right<=title.left||title.bottom<=policy.top||policy.bottom<=title.top,
      hint:hint.textContent,width:r.width,spill:card.scrollWidth-card.clientWidth,bottom:r.bottom,height:innerHeight};
  })()`);
  const cat=audit.catalog;
  assert(cat.ime===original&&!cat.dialogOpen&&cat.hint.includes('回车')&&cat.distinct&&cat.spill<=1&&cat.bottom<cat.height,
    'composition Enter cannot apply a scene and the preview stays clear of the policy control');
  assert(await identity()===before&&await timbre()===unchanged,'search preview keeps track, queue, time and tone');
  await capture('01-catalog');
  if(fallback){
    await key('ArrowDown','ArrowDown',40);
    assert(await ev(`document.activeElement===$('${scene}')`),'down focuses the only visible match');
    await click('#sceneFavoriteToggle');
    assert(await ev(`state.sceneFavorites.has('dusk_beacon')&&!state.sceneFavorites.has(SceneRegistry.currentId())`),'the favorite button operates on the labeled preview');
    await click('#sceneFavoritesFilter');
    await click('#sceneFavoriteToggle');
    assert(await ev(`!state.sceneFavorites.size&&!SceneBrowser.inspect().match&&$('.scene-exhibit').dataset.preview===SceneRegistry.currentId()`),
      'removing the last matching favorite restores the actual scene preview');
    await click('#sceneFavoritesFilter');
    await click('#sceneSearchClear');
    assert(await ev(`!SceneBrowser.inspect().match&&$('.scene-exhibit').dataset.preview===SceneRegistry.currentId()`),'clearing a search restores the current scene');
    await call('Input.insertText',{text:'暮屿'});
    await key('Enter','Enter',13);
  }else await click(scene);
  assert(await until(`$('.landscape-detail')?.open&&$('.landscape-detail h3').textContent==='暮屿灯塔'&&
    $('.landscape-detail img').naturalWidth>0&&$('.landscape-detail .choose-scene').textContent==='进入沉浸'`),
    'the matched scene opens its full artwork and interaction notes');
  assert(await ev('SceneRegistry.currentId()')===original&&await identity()===before&&await timbre()===unchanged,
    'opening details keeps the scene, track, position and device processing intact');
  await capture('01-detail');await click('.landscape-detail .choose-scene');
  assert(await until(`SceneRegistry.currentId()==='dusk_beacon'&&!$('.landscape-detail').open&&
    !$('#effectPanel').classList.contains('open')&&document.body.dataset.playerShell==='immersive'`),
    'entering immersion applies the selected scene after confirmation');
  assert(await timbre()===unchanged,'manual scene selection keeps the chosen tone');
  await ev(`setAtmosphere('tide_glints',false);`);
  const ready=await until(`${b}.mode==='${fallback?'canvas':'webgl'}'&&!SceneTransitions.status().snapshot`);
  audit.model=await ev(b);
  assert(ready,'the lighthouse appears on the requested rendering path');
  const m=audit.model;
  if(!fallback){
    assert(m.tier===2&&m.triangles>15000&&m.triangles<26000&&m.rocks>180&&m.panes===16&&m.rails===16&&m.trees>=14,
      'full detail includes stable geometry for the lantern, island and vegetation');
    assert(m.reflected.every(x=>x>200)&&m.draws===3&&m.programs===2&&!m.error,'the same geometry is mirrored with a bounded render target');
  }else assert(m.programs===0&&!m.error,'no GPU resource is required by the compatibility path');
  assert(await until(`${b}.sparks>0&&${b}.sparks<=${b}.pool`),'glints use a finite pool');
  await ev(`setLyrics([{t:0,text:'暮色落在海上',trans:'Evening settles over the sea.'},{t:4,text:'你看得见那盏灯吗'}],'');`);
  await wait(530);await capture('02-lyrics');
  await ev("UiLayout.openDestination('visual:.tune-setting')");
  if(!await ev("$('#settingsPreview').getClientRects().length"))await click('#settingsPreviewToggle');
  assert(await until(`$('#settingsPreview canvas').getClientRects().length>0&&${b}.view.lampX>.769`),
    'the full sheet preserves the original composition in its live preview');
  if(await ev('innerWidth>=950')){
    await ev(`$('#settingsLayout').value='side';$('#settingsLayout').dispatchEvent(new Event('change',{bubbles:true}));`);
    if(!fallback)assert(await until(`(()=>{const x=${b}.view.lampX*innerWidth;
      return x<$('#effectPanel').getBoundingClientRect().left-32&&x>42;})()`),
      'a docked editor keeps the lantern in the exposed player');
  }
  await wait(480);
  assert(await ev(`document.querySelectorAll('[data-tune-scope="dusk_beacon"]').length===6&&document.querySelectorAll('[data-tune-scope="atm:tide_glints"]').length===3`),
    'all six scene controls and three particle controls use the regular tuning panel');
  await ev(`$('#tune-dusk_beacon-twilight').focus()`);
  await key('End','End',35);
  assert(await until('getTune("dusk_beacon","twilight")===100'),'the night control accepts keyboard changes');
  await capture('03-tune-night');
  await ev(`$('#tune-dusk_beacon-twilight').value='52';$('#tune-dusk_beacon-twilight').dispatchEvent(new Event('input',{bubbles:true}));closePanel();`);
  assert(await until(`${b}.view.lampX>.769&&!document.body.classList.contains('panel-open')`),'the prior composition returns when tuning closes');
  await wait(190);await click('#sceneView');
  assert(await until(`state.sceneViewing&&state.focusHidden&&getComputedStyle($('.transport')).visibility==='hidden'&&getComputedStyle($('#focusLyric')).visibility==='hidden'`),
    'viewing the scene hides the player without changing modes');
  await wait(490);await capture('04-coast');
  const [w,h]=await ev('[innerWidth,innerHeight]');
  const mouse=(type,x,y,buttons)=>call('Input.dispatchMouseEvent',{type,x:x*w,y:y*h,button:'left',buttons,clickCount:type==='mouseMoved'?0:1});
  await mouse('mousePressed',.40,.21,1);await mouse('mouseReleased',.40,.21,0);
  assert(await ev(`${b}.wakes===0`),'a click in the sky does not disturb the water');
  const accepted=await ev(`${b}.accepted`);
  await mouse('mousePressed',.34,.82,1);
  assert(await ev(`${b}.accepted===${accepted+1}`),'the water responds on contact before release');
  await wait(120);
  await mouse('mouseReleased',.34,.82,0);
  assert(await ev(`${b}.accepted===${accepted+1}`),'release does not create a second ring');
  await mouse('mousePressed',.27,.73,1);
  for(let j=1;j<=9;j++){await wait(59);await mouse('mouseMoved',.27+.046*j,.73+Math.sin(.54*j)*.048,1);}
  await mouse('mouseReleased',.684,.683,0);
  audit.wake=await ev(b);
  assert(audit.wake.wakes>=3&&audit.wake.wakes<=6&&audit.wake.accepted>=4&&await ev('state.sceneViewing'),
    'an actual sea drag creates a bounded wake and keeps the controls hidden');
  assert(audit.wake.links>=2,'consecutive sea contacts share a continuous crest');
  const stamp=()=>ev(`(()=>{const {wakes,accepted,clock,frames}=${b};
    return {wakes,accepted,clock,frames,at:performance.now(),lastDraw:state.lastDraw,hidden:document.hidden}})()`);
  audit.decay=[await stamp()];
  await capture('05-wake');
  for(const start=Date.now();Date.now()-start<2700;){
    const current=await stamp();
    audit.decay.push(current);
    if(current.wakes===0)break;
    await wait(34);
  }
  assert(audit.decay.at(-1).wakes===0,'wave activity ends after release');
  audit.releaseMs=Math.round(audit.decay.at(-1).at-audit.decay[0].at);
  assert(audit.releaseMs<2700,'decay stays within budget including screenshot transfer');
  await call('Emulation.setTouchEmulationEnabled',{enabled:true});
  try{
    const touch=(type,x)=>call('Input.dispatchTouchEvent',{type,touchPoints:x?[{x:w*x,y:h*.79,id:1}]:[]});
    await touch('touchStart',.29);
    for(let i=1;i<=5;i++){await wait(66);await touch('touchMove',.29+i*.042);}
    await touch('touchEnd');
    assert(await ev(`${b}.links>=2`),'a touchscreen stroke also propagates across the sea');
  }finally{
    await call('Emulation.setTouchEmulationEnabled',{enabled:false});
  }
  await key('Escape','Escape',27);
  audit.exit=await ev(`({view:state.sceneViewing,focus:state.focusHidden,button:document.activeElement?.id,
    player:getComputedStyle($('.transport')).visibility,trigger:getComputedStyle($('#sceneView')).visibility})`);
  assert(await until(`!state.sceneViewing&&!state.focusHidden&&document.activeElement===$('#sceneView')&&getComputedStyle($('.transport')).visibility==='visible'`),
    'Escape restores both the player and keyboard focus');
  await wait(390);await click('#sceneView');await wait(240);await click('#endSceneView');
  assert(await until("!state.sceneViewing&&$('#endSceneView').hidden"),'pointer exit restores the same player');
  assert(before===await identity(),'search, light changes, observation and drag preserve the track, speed, time and queue');
  await ev("state.comfortMotion=true;syncComfortMotion();");
  assert(await until(`${b}.reduced&&${b}.sparks===0`),'comfort mode suppresses water motion and glints');
  const rest=await ev(`${b}.clock`);
  await wait(320);
  assert(await ev(`${b}.clock===${rest}&&!BeaconScene.interact(.48*innerWidth,.76*innerHeight,performance.now())`),'reduced motion freezes the camera and rejects wake gestures');
  await ev(`state.comfortMotion=false;syncComfortMotion();setQuality('eco',false);`);
  assert(await until(`!${b}.reduced&&${b}.tier===0`),'a live change to energy-saving detail keeps the scene open');
  if(!fallback){
    assert(await ev(`${b}.triangles<${m.triangles}&&${b}.panes===16`),'detail changes keep the landmark intact');
    const loss=await ev(`(()=>{const ext=NextScenes.surface().getContext('webgl2').getExtension('WEBGL_lose_context');if(!ext)return false;
      window.qaBeaconLoss=ext;ext.loseContext();return true;})()`);
    if(loss){
      assert(await until(`NextScenes.inspect().lost&&${b}.mode==='canvas'`),'a lost context uses the local poster and interactive overlay');
      await wait(330);await capture('06-recovery');
      await ev('qaBeaconLoss.restoreContext()');
      assert(await until(`!NextScenes.inspect().lost&&${b}.mode==='webgl'&&${b}.programs===2`),'the shared context recovers without duplicated programs');
    }
  }
  await ev(`setScene('aurora',false,false);`);
  assert(await until(`!${b}.active&&${b}.programs===0&&${b}.wakes===0`),'switching scenes releases the island pass and all wakes');
  assert(await until(`${b}.sparks>0`),'the new atmosphere is usable independently');
  if(m.parallel&&!fallback){
    // Exercise a pending link even when the driver has cached both shaders.
    // An accidental blocking query would defeat the poster handover.
    await ev(`(()=>{
      const gl=NextScenes.surface().getContext('webgl2');
      const ext=gl.getExtension('KHR_parallel_shader_compile'),read=gl.getProgramParameter;
      window.holdBeacon={polls:0,blocked:0};
      gl.getProgramParameter=function(program,key){
        if(key===ext.COMPLETION_STATUS_KHR){holdBeacon.polls++;return false;}
        if(key===gl.LINK_STATUS)holdBeacon.blocked++;
        return read.call(this,program,key);
      };
      applyAmbientPreset('dusk_beacon',{announce:false,persist:false});
    })()`);
    assert(await until(`${b}.compiling&&${b}.mode==='canvas'&&holdBeacon.polls>=3`),'the coast keeps drawing while programs link');
    // The bottom controls move into the old 33% / 83% sample at high DPI.
    // Distinguish a blocked program query from taps protected by the player.
    audit.pending=await ev(`(()=>{
      const {view}=BeaconScene.inspect();
      const at=(u,v)=>{
        const x=innerWidth*u,y=innerHeight*v;
        return {u,v,water:BeaconCore.waterAt(view,u,v),
          protected:SceneViewport.read(state).safeRects.some(s=>x>=s.x&&x<=s.right&&y>=s.y&&y<=s.bottom)};
      };
      const original=at(.33,.83);
      const location=[original,at(.35,.715),at(.29,.75),at(.51,.69),at(.21,.85),at(.09,.79)].find(p=>p.water&&!p.protected);
      const tap=p=>BeaconScene.interact(innerWidth*p.u,innerHeight*p.v,performance.now());
      const before=BeaconScene.inspect().accepted;
      const oldAccepted=tap(original);
      const accepted=location===original?oldAccepted:!!location&&tap(location);
      return {...holdBeacon,original,location,oldAccepted,accepted,count:BeaconScene.inspect().accepted-before};
    })()`);
    const pending=audit.pending;
    assert(pending.blocked===0&&pending.polls>=3,'no blocking link queries while the async shaders are pending');
    assert(pending.oldAccepted===(pending.original.water&&!pending.original.protected),
      'the same protected areas apply during compilation');
    assert(pending.accepted&&pending.count===1,'unobstructed water responds exactly once during compilation');
    await ev(`setScene('aurora',false,false);delete NextScenes.surface().getContext('webgl2').getProgramParameter;delete window.holdBeacon;true`);
    assert(await until(`!${b}.active&&${b}.programs===0&&${b}.wakes===0`),'a pending compile can be discarded without a stray scene update');
  }
  await ev(`applyAmbientPreset('dusk_beacon',{announce:false,persist:false});setQuality('ultra',false);`);
  assert(await until(`${b}.active&&${b}.tier===2&&${b}.mode==='${fallback?'canvas':'webgl'}'`),'a return restores the scene at the requested detail');
  assert(before===await identity(),'switching quality and scenes preserves audio identity');
};

/* Spatial presentation shares the existing player, media clock and controls. */
(() => {
  'use strict';
  let ready=false,journey=null,generation=0,returnRoute=null,readingReturn=null,artKey='',deckMounted=false;
  const spaces=['standard','immersive','lyrics','stage','vinyl','collage'];
  const current=()=>state.tracks[state.current];
  const route=()=>({view:MusicSpace.view,mode:MusicSpace.mode,style:MusicSpace.style});
  const quiet=()=>!motionAllowed()||document.hidden;
  function holdVinylArtwork(){
    const deck=window.RecordPlayer3D;
    if(deck?.mode!=='3d')return null;
    deck.setArtworkInTransit(true);
    return ()=>deck.setArtworkInTransit(false);
  }
  function vinylArtwork(){
    const deck=window.RecordPlayer3D,projected=deck?.projectDisc();
    const svg=$('#turntable'),matrix=svg?.getScreenCTM();
    if(!projected&&(!matrix||!svg.getClientRects().length))return null;
    let rect=projected?.box;
    if(!rect){
      const a=new DOMPoint(86,56).matrixTransform(matrix),b=new DOMPoint(454,424).matrixTransform(matrix);
      rect={x:a.x,y:a.y,width:b.x-a.x,height:b.y-a.y};
    }
    // Sample the actual label orientation before hiding the drawing. A paused
    // record may be at any angle, independent of the current media time.
    let discAngle=projected?.angle;
    if(discAngle===undefined){
      const transform=getComputedStyle($('#spinningRecord')).transform;
      const spin=new DOMMatrixReadOnly(transform==='none'?undefined:transform);
      discAngle=Math.atan2(spin.b,spin.a);
    }
    // Match the artwork printed on the actual vinyl. A picture disc owns
    // the full face, a black pressing only the paper label at its centre.
    const labelScale=$('#vinylRoom').hasAttribute('data-picture-disc')?1:
      projected?.labelScale||Number($('#labelClip circle').getAttribute('r'))/184;
    return {node:$('#recordCarrier'),rect,radius:'50%',discAngle,labelScale,hide:holdVinylArtwork};
  }
  function posterArtwork(card){
    if(!card)return null;
    const node=card.querySelector('.poster-art');
    return node?{node,frame:card}:null;
  }
  function pvFocus(){
    // PV has no sleeve of its own. End above the lyric baseline, without
    // muting the canvas or leaving an extra cover on the stage.
    const stage=$('#performanceStage').getBoundingClientRect();
    if(stage.width<2||stage.height<2)return null;
    const size=Math.min(108,Math.max(56,stage.height*.18));
    const x=stage.left+(stage.width-size)/2,y=stage.top+stage.height*.23-size/2;
    return {node:null,rect:{x,y,width:size,height:size},radius:'50%',dissolve:true};
  }
  function showsSleeve(){
    return state.scene==='sleeve_exhibit'&&state.intensity>0&&!state.sceneViewing&&
      !(state.wallpaperLayerMode==='wallpaper'&&state.wallpaper)&&window.ListeningStudio?.sceneAllowed();
  }
  function sleeveArtwork(){
    const face=ExhibitScenes.coverFace()||ExhibitScenes.sleeveFace(nextSceneFrame(performance.now(),state.intensity/100));
    ListeningShell.cover(face);
    const xs=face.map(p=>p[0]),ys=face.map(p=>p[1]);
    const x=Math.min(...xs),y=Math.min(...ys);
    const rect={x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y};
    return {node:$('#sleeveTarget'),rect,radius:'2px',hide:()=>requestVisualPreview};
  }
  function artworkSurface(){
    const {view,mode}=route();
    if(state.activeView!=='player'){
      const row=browseTrackRow(state.activeView);
      const art=row?.querySelector('.pick-print img,.pick-thumb img,.mini-cover,.online-cover');
      if(art?.getClientRects().length){
        const box=art.getBoundingClientRect();
        const clip=viewScrollNode(state.activeView).getBoundingClientRect();
        const center=box.top+box.height/2;
        if(center>=clip.top&&center<=clip.bottom)return {node:art};
      }
      return {node:$('.view.active .browse-poster.current img')||$('#miniPlayerCover')};
    }
    if(view==='collage')return posterArtwork($('.queue-poster.expanded.current')||$('.queue-poster[aria-current="true"]'));
    if(mode==='vinyl')return vinylArtwork();
    if(mode==='lyrics')return {node:$('#readingRecordArt')};
    if(mode==='stage'){
      const style=document.body.dataset.studioStage;
      if(style==='pv')return pvFocus();
      if(style==='chat')return {node:$('#chatMessages .peer:last-of-type img')};
      return window.ListeningStudio?.hasStageRecord()?{node:$('#stageRecordArt')}:null;
    }
    if(mode==='immersive'&&showsSleeve())return sleeveArtwork();
    if(mode==='immersive'&&NarrativeCore.ids.includes(state.scene)&&window.ListeningStudio?.sceneAllowed())return null;
    return {node:$('#cover')};
  }
  function cancelNavigation(preserveArtwork=false){
    if(!journey)return;
    generation++;
    journey=null;UiMotion.cancelSpace(preserveArtwork);
  }
  function go(target,{keepScenePicker=false,findLyrics=false,fromPoster=null}={}){
    if(!spaces.includes(target))return Promise.resolve();
    const before=route(),inPlayer=state.activeView==='player';
    const previous=before.view==='collage'?'collage':before.mode;
    if(inPlayer&&previous===target)return journey||Promise.resolve();
    const serial=++generation;
    const animate=!quiet();
    const direction=Math.sign(spaces.indexOf(target)-spaces.indexOf(previous))||1;
    const poster=before.view==='collage'&&inPlayer&&fromPoster?.isConnected?posterArtwork(fromPoster):null;
    if(poster)poster.fromActivation=true;
    const snapshot=animate?UiMotion.prepareSpace(poster||artworkSurface,target==='vinyl'?holdVinylArtwork:null,!!journey):null;
    if(!animate)UiMotion.cancelSpace();
    if(target!=='lyrics'&&target!=='stage')readingReturn=null;
    if(target==='stage'||target==='lyrics'){
      if(before.mode!=='stage'&&before.mode!=='lyrics'||before.view==='collage')returnRoute=before;
    }
    if(animate&&inPlayer&&state.wallpaperLayerMode!=='wallpaper'){
      // Keep the last painted cue before leave() releases its renderer.
      const outgoing=previous==='stage'&&snapshot.stageAlpha>.08?snapshot.stage:null;
      const feature=outgoing?.querySelector('.feature-stage:not([hidden]) canvas');
      // The typographic PV draws the words in a full-window sibling of
      // performanceStage. Its optional translation remains on the stage.
      const pv=outgoing?.dataset.studioStyle==='pv'?$('#pvStageField:not([hidden])'):null;
      if(outgoing&&!feature)snapshot.departure=SceneTransitions.captureDeparture(outgoing);
      const light=previous==='standard'&&['immersive','stage'].includes(target)?$('#dailyLight'):null;
      const local=feature||light||pv;
      snapshot.retainedCue=!!(feature||pv||snapshot.departure);
      const layers=pv?[pv,$('#pvStageBridge')]:local?[local]:
        [$('#monolithVisualizer'),$('#cyberVisualizer'),$('#visualizer')];
      const inside=local||target==='standard'||target==='stage';
      const room=snapshot?.artwork&&previous==='immersive'&&showsSleeve()?ExhibitScenes.roomBackdrop():null;
      SceneTransitions.prepare(layers,!snapshot.departure?.opaque,direction,inside?$('#playerView .player-stage'):null,room,feature?snapshot.stageAlpha:1);
      if(pv)PVStage.sync(false,true);
    }
    const flight=UiMotion.commitSpace(()=>{
      window.ListeningStudio?.leave(keepScenePicker);
      if(!inPlayer)switchView('player',{transition:false,spatial:animate});
      else{closePlayQueue();if(!keepScenePicker)closePanel();resetParallax();}
      MusicSpace.setRoom(target);
      document.querySelectorAll('.room-submenu[open]').forEach(n=>n.open=false);
      // Resolve the first lyric row and the turntable dimensions before
      // the cover samples the platter. Otherwise it aims at the previous size.
      if(target==='immersive'&&showsSleeve())ListeningShell.reserveSleeve();
      if(target==='vinyl')window.ListeningStudio?.frame();
      if(target==='lyrics'&&findLyrics)requestAnimationFrame(()=>{
        if(serial===generation)window.ListeningStudio?.openLyricFind();
      });
      state.nextRenderAt=0;scheduleRenderTick();
      return UiMotion.finishSpace(snapshot,artworkSurface,direction);
    });
    journey=flight.finally(()=>{if(serial===generation)journey=null;});
    return journey;
  }
  function back(){if(route().mode==='lyrics'&&readingReturn){const previous=readingReturn;readingReturn=null;return go(previous.mode);}const previous=returnRoute||{view:'single',mode:'immersive'};returnRoute=null;return go(previous.view==='collage'?'collage':previous.mode);}
  function readLyrics(findLyrics=false){readingReturn=route();return go('lyrics',{findLyrics});}
  function syncArtwork(){
    if(!ready)return;
    const t=current(),key=(t?.id||'')+':'+(t?.coverUrl||'');
    if(key===artKey)return;
    artKey=key;
    const image=RecordArt.artwork(t||{});
    for(const id of ['stageRecordArt','readingRecordArt'])$('#'+id).src=image;
    $('#stageRecordTitle').textContent=t?.title||'让音乐开始';
    $('#stageRecordArtist').textContent=t?.artist||'RIPPLE';
    $('#readingRecordTitle').textContent=t?.title||'等待一首歌';
    $('#readingRecordArtist').textContent=t?.artist||'';
  }
  function sync(){
    if(!ready)return;
    const s=route(),on=state.activeView==='player'&&s.view==='single'&&s.mode==='vinyl';
    deckMounted=on;syncArtwork();
    $('#immersiveChoose').hidden=state.activeView!=='player'||s.view!=='single'||s.mode!=='immersive';
    $('#collageStage').hidden=s.view!=='collage';$('#collageImmersive').hidden=s.view!=='collage';
    document.body.classList.toggle('listening-collage',state.activeView==='player'&&s.view==='collage');
    document.body.classList.toggle('listening-vinyl',on);
    document.body.classList.toggle('listening-reading',state.activeView==='player'&&s.mode==='lyrics'&&s.view==='single');
  }
  function stageFrame(){window.ListeningStudio?.stageFrame();}
  function init(){
    if(ready)return;ready=true;
    $('.room-toolbar').insertAdjacentHTML('beforeend','<button type="button" id="spaceMenu" aria-haspopup="dialog" aria-controls="studioMenu" aria-expanded="false"><span id="spaceMenuLabel">音乐空间</span><i class="button-chevron" aria-hidden="true"></i></button>');
    window.SceneBrowser.installSteps();
    const stage=$('#performanceStage');stage.insertAdjacentHTML('beforeend','<div id="stageInkBounds" aria-hidden="true"></div><aside class="stage-record"><img id="stageRecordArt" alt="正在演出的歌曲封面"><div><small>ON STAGE</small><strong id="stageRecordTitle"></strong><span id="stageRecordArtist"></span></div></aside>');
    $('#performanceExit').onclick=back;$('#performanceRead').onclick=()=>readLyrics();
    $('#readingBackToWall').onclick=()=>go('collage');
    const choose=document.createElement('button');choose.id='immersiveChoose';choose.className='glass';choose.textContent='选一张唱片 ↗';choose.onclick=()=>go('collage');$('#playerView').append(choose);
    const model=document.createElement('div');model.id='deckModel';$('#turntableSurface').before(model);model.append($('#turntableSurface'));
    $('#turntableSurface').append($('.deck-caption'));
    window.RecordPlayer3D?.mount($('#turntableSurface'));
    $('#vinylPlay').hidden=true;
    for(const id of ['stageRecordArt','readingRecordArt'])$('#'+id).onerror=()=>{const t=current();if(t?.coverUrl)$('#'+id).src=RecordArt.artwork({...t,coverUrl:''});};
    window.ListeningStudio?.init();sync();
  }
  window.ListeningDesign={init,sync,syncArtwork,go,back,readLyrics,stageFrame,artworkSurface,cancelNavigation,get ready(){return ready;},inspect:()=>({ready,journey:Boolean(journey),generation,returnRoute,deckMounted})};
})();

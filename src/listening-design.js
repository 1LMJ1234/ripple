/* Spatial presentation shares the existing player, media clock and controls. */
(() => {
  'use strict';
  let ready=false,journey=null,generation=0,returnRoute=null,readingReturn=null,artKey='',deckMounted=false;
  const spaces=['standard','immersive','lyrics','stage','vinyl','collage'];
  const homes=new Map();
  let fitDeck=()=>{};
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
    return {node:$('#recordCarrier'),rect,radius:'50%',discAngle,hide:holdVinylArtwork};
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
  function artworkSurface(){
    const {view,mode}=route();
    if(state.activeView!=='player')return {node:$('.view.active .browse-poster.current img')||$('#miniPlayerCover')};
    if(view==='collage')return posterArtwork($('.queue-poster.expanded.current')||$('.queue-poster[aria-current="true"]'));
    if(mode==='vinyl')return vinylArtwork();
    if(mode==='lyrics')return {node:$('#readingRecordArt')};
    if(mode==='stage'){
      if(document.body.dataset.studioStage==='pv')return pvFocus();
      if(window.ListeningStudio?.selectedScenicStage())return null;
      return {node:document.body.dataset.studioStage==='chat'?$('#chatMessages .peer:last-of-type img'):$('#stageRecordArt')};
    }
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
    const snapshot=animate?UiMotion.prepareSpace(poster||artworkSurface,target==='vinyl'?holdVinylArtwork:null):null;
    if(!animate)UiMotion.cancelSpace();
    if(target!=='lyrics'&&target!=='stage')readingReturn=null;
    if(target==='stage'||target==='lyrics'){
      if(before.mode!=='stage'&&before.mode!=='lyrics'||before.view==='collage')returnRoute=before;
    }
    const flight=UiMotion.commitSpace(()=>{
      if(animate&&inPlayer&&state.wallpaperLayerMode!=='wallpaper'){
        SceneTransitions.prepare([$('#monolithVisualizer'),$('#cyberVisualizer'),$('#visualizer')],true,direction);
      }
      window.ListeningStudio?.leave(keepScenePicker);
      if(!inPlayer)switchView('player',{transition:false,spatial:animate});
      else{closePlayQueue();if(!keepScenePicker)closePanel();resetParallax();}
      if(target==='collage'){
        if(before.view!=='collage')MusicSpace.setView('collage');
      }else{
        if(before.view!=='single')MusicSpace.setView('single');
        if(before.mode!==target||!inPlayer)MusicSpace.setMode(target);
      }
      document.querySelectorAll('.room-submenu[open]').forEach(n=>n.open=false);
      sync();window.ListeningStudio?.sync();
      // Resolve the first lyric row and the console's container query before
      // the cover samples the platter. Otherwise it aims at the previous size.
      if(target==='vinyl'){window.ListeningStudio?.frame();fitDeck();}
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
  function move(n,parent){if(!n||!parent)return;if(!homes.has(n)){const anchor=document.createComment('original playback control');n.before(anchor);homes.set(n,anchor);}parent.append(n);}
  function deck(on){
    if(on===deckMounted)return;deckMounted=on;
    if(on){
      for(const id of ['previous','play','next','likeButton'])move($('#'+id),$('#deckPrimary'));
      move($('.volume-control'),$('#deckSound'));
      for(const id of ['playMode','transportFx','noiseQuick','sleepTimer'])move($('#'+id),$('#deckOptionsBody'));
    }else for(const [node,anchor]of homes)if(anchor.parentNode)anchor.after(node);
  }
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
    const s=route(),on=state.activeView==='player'&&s.view==='single'&&s.mode==='vinyl',enteringDeck=on&&!deckMounted;
    deck(on);syncArtwork();
    $('#immersiveChoose').hidden=state.activeView!=='player'||s.view!=='single'||s.mode!=='immersive';
    $('#collageStage').hidden=s.view!=='collage';$('#collageImmersive').hidden=s.view!=='collage';
    document.body.classList.toggle('listening-collage',state.activeView==='player'&&s.view==='collage');
    document.body.classList.toggle('listening-vinyl',on);
    if(enteringDeck&&!UiMotion.transitioning())fitDeck();
    document.body.classList.toggle('listening-reading',state.activeView==='player'&&s.mode==='lyrics'&&s.view==='single');
  }
  function stageFrame(){window.ListeningStudio?.stageFrame();}
  function init(){
    if(ready)return;ready=true;
    $('.room-toolbar').insertAdjacentHTML('beforeend','<button type="button" id="spaceMenu" aria-haspopup="dialog" aria-controls="studioMenu" aria-expanded="false"><span id="spaceMenuLabel">音乐空间</span><i class="button-chevron" aria-hidden="true"></i></button>');
    window.SceneRegistry.installSteps();
    const stage=$('#performanceStage');stage.insertAdjacentHTML('beforeend','<aside class="stage-record"><img id="stageRecordArt" alt="正在演出的歌曲封面"><div><small>ON STAGE</small><strong id="stageRecordTitle"></strong><span id="stageRecordArtist"></span></div></aside><small id="stageSection"></small>');
    $('#performanceExit').onclick=back;$('#performanceRead').onclick=()=>readLyrics();
    const reading=document.createElement('aside');reading.id='readingRecord';reading.innerHTML='<div class="reading-sleeve"><img id="readingRecordArt" alt="歌词所属歌曲的封面"></div><small>THE LYRIC ROOM</small><h2 id="readingRecordTitle"></h2><p id="readingRecordArtist"></p>';
    reading.insertAdjacentHTML('beforeend','<button type="button" id="readingStyleMenu" class="secondary-button" aria-haspopup="dialog" aria-controls="effectPanel">歌词设计</button>');
    $('#lyricStage').append(reading);
    const readingExit=document.createElement('button');readingExit.id='readingBackToWall';readingExit.textContent='返回选歌空间';readingExit.onclick=()=>go('collage');reading.append(readingExit);
    $('#lyricStage .lyric-stage-meta small').textContent='LYRIC READING';
    const choose=document.createElement('button');choose.id='immersiveChoose';choose.className='glass';choose.textContent='选一张唱片 ↗';choose.onclick=()=>go('collage');$('#playerView').append(choose);
    const actions=document.createElement('div');actions.id='collageJourney';actions.setAttribute('role','group');actions.setAttribute('aria-label','拼贴快捷操作');
    actions.innerHTML='<button type="button" id="collageFocusToggle" aria-pressed="false" title="鼠标移动时保持焦点，柔化外围封面" hidden>封面跟焦</button>'
      +'<button type="button" id="collageStage">歌词舞台 ↗</button><button type="button" id="collageImmersive">沉浸聆听 ↗</button>';
    $('#playerView .header-actions').prepend(actions);
    $('#collageFocusToggle').onclick=()=>MusicSpace.setAtmosphere({mode:MusicSpace.inspect().atmosphere.mode==='center'?'off':'center'});
    $('#collageStage').onclick=()=>go('stage');$('#collageImmersive').onclick=()=>go('immersive');
    const model=document.createElement('div');model.id='deckModel';$('#turntableSurface').before(model);model.append($('#turntableSurface'));model.insertAdjacentHTML('beforeend','<div class="deck-console"><div id="deckPrimary"></div><div id="deckSound"></div><details class="room-submenu" id="deckOptions"><summary aria-label="唱机功能">⋯</summary><div class="room-submenu-body" id="deckOptionsBody"></div></details></div>');
    $('#turntableSurface').append($('.deck-caption'));
    window.RecordPlayer3D?.mount($('#turntableSurface'));
    $('#vinylPlay').hidden=true;
    fitDeck=()=>{
      const stage=model.parentElement;if(!stage.clientHeight)return;
      const siblings=[...stage.children].filter(n=>n!==model&&getComputedStyle(n).display!=='none');
      const gap=parseFloat(getComputedStyle(stage).gap)||0;
      const occupied=node=>{
        const style=getComputedStyle(node);
        // The controls may be mid-flight. Size the platter using layout
        // height, never a transient transformed bounding box.
        return node.offsetHeight+(parseFloat(style.marginTop)||0)+(parseFloat(style.marginBottom)||0);
      };
      const chrome=[...model.children].filter(node=>node.id!=='turntableSurface');
      const area=stage.clientHeight-siblings.reduce((height,node)=>height+occupied(node),0)-gap*siblings.length;
      // At narrow widths sound moves below the play buttons. One additional
      // measurement accounts for that row without waiting for another paint.
      for(let pass=0;pass<2;pass++){
        const available=area-chrome.reduce((height,node)=>height+occupied(node),0);
        const width=Math.min(640,stage.clientWidth,Math.max(196,available*4/3));
        if(Math.abs(model.offsetWidth-width)<=.5)break;
        model.style.width=width+'px';
      }
    };
    let pendingFit=null;
    const deckSizer=new ResizeObserver(()=>{
      if(!deckMounted||pendingFit)return;
      // Updating the width during observer delivery can change the height
      // of the view selector and recursively resize the platter.
      pendingFit=UiMotion.requestFrame(()=>{pendingFit=null;if(deckMounted)fitDeck();});
    });
    for(const node of [model.parentElement,...model.parentElement.children,...model.children]){
      if(node!==model&&node.id!=='turntableSurface')deckSizer.observe(node);
    }
    for(const id of ['stageRecordArt','readingRecordArt'])$('#'+id).onerror=()=>{const t=current();if(t?.coverUrl)$('#'+id).src=RecordArt.artwork({...t,coverUrl:''});};
    window.ListeningStudio?.init();sync();
  }
  window.ListeningDesign={init,sync,syncArtwork,go,back,readLyrics,stageFrame,artworkSurface,cancelNavigation,get ready(){return ready;},inspect:()=>({ready,journey:Boolean(journey),generation,returnRoute,deckMounted})};
})();

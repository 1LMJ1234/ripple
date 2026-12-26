(() => {
  'use strict';
  let view='single', mode=localStorage.getItem('ripple-single-mode') || 'standard', style=localStorage.getItem('ripple-lyric-style') || 'reading';
  let entries=[],selected='',selectedInstance='',camera={x:32,y:32},drag=null,preview=null,raf=0,layoutCount=-1,lastAction=null,cancelNeedle=()=>{};
  let autoFollow=localStorage.getItem('ripple-collage-follow')!=='0', followSuspended=false, initialized=false;
  let wallEntered=false,framedEntry='',keyboardCard=null,headAnchor=null,wallReveal=null;
  const nodes=new Map();
  let playingEntryId='', nowPoster={trackId:'',queueEntryId:''}, holdWall=false, activatedEntry='', activatedInstance='';
  let nowPosterGeneration=-1;
  let hoverEntry='', hoverInstance='';
  let hoverTimer=0, outcome=(localStorage.getItem('ripple-collage-outcome')==='single'?'immersive':localStorage.getItem('ripple-collage-outcome'))||'stay',wallFrame=null,wallPaint={x:Infinity,y:Infinity},pointer=null,hoverKey='',hoverBlocked=null;
  let pointerFrame=null,pointerSample=null,hoverFrame=null;
  let cameraTarget=null,velocity={x:0,y:0},lastPan=0,field=null,fieldWidth=0,fieldHeight=0,needleFrame=null,needleFrameAt=0;
  const entryByKey=new Map();
  let atmosphere={mode:'off',strength:16,spread:60};
  try{const saved=JSON.parse(localStorage.getItem('ripple-collage-atmosphere-v1')||'{}');atmosphere={mode:saved?.mode==='center'?'center':'off',strength:[8,16,24].includes(saved?.strength)?saved.strength:16,spread:[40,60,80].includes(saved?.spread)?saved.spread:60};}catch{}
  let atmosphereStamp='',blurSize={width:0,height:0},blurFocus=null,blurTarget=null,blurRequest=null,blurTime=0,blurCamera={...camera},blurFollows=false,blurPaint='',blurTransform='',blurPointer=null;
  let blurImage=null,artFrame=null,blurPosters=[],blurBackdrop='#e5dfd2';
  function stopBlur(){blurRequest?.();blurRequest=null;blurTime=0;}
  function invalidateBlur(){
    blurImage?.invalidate();
    blurPaint='';
  }
  function coverLoaded(){
    if(!blurImage)return;
    invalidateBlur();
    if(!artFrame)artFrame=UiMotion.requestFrame(()=>{artFrame=null;paintBlur();});
  }
  function syncBlurMaterial(){
    if(!blurImage)return;
    blurBackdrop=getComputedStyle($('#collageViewport')).getPropertyValue('--bg-raised').trim()||'#e5dfd2';
    paintBlur();
  }
  function paintBlur(){
    const layer=$('#collageCenterBlur');if(!layer||layer.hidden||!blurFocus)return;
    // Counter the wall camera so its covers move under one viewport-sized sampler.
    const transform=`translate3d(${-camera.x}px,${-camera.y}px,0)`;
    if(blurTransform!==transform){blurTransform=transform;layer.style.transform=transform;}
    const strength=document.body.dataset.glassBudget==='tint'?Math.min(8,atmosphere.strength):atmosphere.strength;
    const stamp=[blurFocus.x,blurFocus.y,blurFocus.radius,...(blurImage?[camera.x,camera.y,strength]:[])].map(v=>v.toFixed(1)).join('|')+blurBackdrop;
    if(stamp===blurPaint)return;blurPaint=stamp;
    if(blurImage){
      blurImage.paint({...blurSize,camera,focus:blurFocus,blur:strength,background:blurBackdrop,posters:blurPosters});
      return;
    }
    layer.style.setProperty('--collage-focus-x',blurFocus.x.toFixed(1)+'px');
    layer.style.setProperty('--collage-focus-y',blurFocus.y.toFixed(1)+'px');
    layer.style.setProperty('--collage-focus-radius',blurFocus.radius.toFixed(1)+'px');
  }
  function blurFrame(now){
    blurRequest=null;if(!visible()||view!=='collage'||atmosphere.mode!=='center'){stopBlur();return;}
    const dt=Math.max(0,Math.min(80,now-(blurTime||now-16)));blurTime=now;
    const a=motionAllowed()?1-Math.exp(-dt/50):1;
    for(const key of ['x','y','radius'])blurFocus[key]+=(blurTarget[key]-blurFocus[key])*a;
    const remaining=Math.max(...['x','y','radius'].map(key=>Math.abs(blurTarget[key]-blurFocus[key])));
    if(remaining<.5)blurFocus={...blurTarget};
    paintBlur();if(remaining>=.5)blurRequest=UiMotion.requestFrame(blurFrame);else blurTime=0;
  }
  function placeBlur(){
    const layer=$('#collageCenterBlur');if(!layer||layer.hidden)return;
    const {width:w,height:h}=blurSize,radius=Math.min(w,h)*atmosphere.spread/200;
    if(blurPointer){
      const {x,y}=blurPointer;
      stopBlur();
      blurFollows=false;
      blurTarget={x:Math.max(0,Math.min(w,x)),y:Math.max(0,Math.min(h,y)),radius};
      blurFocus={...blurTarget};
      paintBlur();
      return;
    }
    const card=(keyboardCard?.isConnected?keyboardCard:nodes.get(hoverInstance||selectedInstance))
      ||(framedEntry===playingEntryId?headAnchor:null);
    const r=card?._wallRect,follows=Boolean(r);
    if(blurFocus&&follows&&blurFollows){blurFocus.x+=camera.x-blurCamera.x;blurFocus.y+=camera.y-blurCamera.y;}
    blurCamera={...camera};blurFollows=follows;
    blurTarget={x:follows?r.x+r.width/2+camera.x:w/2,y:follows?r.y+r.height/2+camera.y:h/2,radius};
    if(!blurFocus||!motionAllowed())blurFocus={...blurTarget};
    paintBlur();
    if(!blurRequest&&visible()&&Math.max(...['x','y','radius'].map(key=>Math.abs(blurTarget[key]-blurFocus[key])))>=.5)blurRequest=UiMotion.requestFrame(blurFrame);
  }
  function flushWallPointer(present=true){
    pointerFrame=null;
    const sample=pointerSample;pointerSample=null;
    if(!sample||view!=='collage'||!visible())return;
    const box=$('#collageViewport').getBoundingClientRect();
    const x=sample.x-box.left,y=sample.y-box.top;
    if(atmosphere.mode==='center'){
      blurPointer={x,y};
      if(present)placeBlur();
    }
    if(sample.hover&&!drag)hoverAt(sample,x,y);
  }
  function queueWallPointer(e,hover=false){
    if(!hover&&atmosphere.mode!=='center')return;
    pointerSample={x:e.clientX,y:e.clientY,time:e.timeStamp,hover};
    if(!pointerFrame)pointerFrame=UiMotion.requestFrame(()=>flushWallPointer());
  }
  function cancelWallPointer(){
    pointerFrame?.();pointerFrame=null;pointerSample=null;
  }
  function releaseBlur(){
    cancelWallPointer();
    if(!blurPointer)return;
    blurPointer=null;stopBlur();placeBlur();
  }
  function syncAtmosphere(w,h){
    const layer=$('#collageCenterBlur'),viewport=$('#collageViewport');if(!layer||!viewport)return;
    const active=view==='collage'&&visible();
    // Single-song mode changes dirty the whole player. Don't force a
    // layout for a hidden wall just to release its backdrop.
    const needsSize=active&&atmosphere.mode==='center'&&entries.length>0;
    if(needsSize){w??=viewport.clientWidth;h??=viewport.clientHeight;}
    else{w=0;h=0;}
    const focusToggle=$('#collageFocusToggle');
    if(focusToggle){
      focusToggle.hidden=!active||!entries.length;
      const pressed=String(atmosphere.mode==='center');
      if(focusToggle.getAttribute('aria-pressed')!==pressed)focusToggle.setAttribute('aria-pressed',pressed);
    }
    if(!active)cancelWallPointer();
    const enabled=needsSize&&w>0&&h>0;
    const stamp=[enabled,atmosphere.mode,atmosphere.strength,atmosphere.spread,w,h].join('|');if(stamp===atmosphereStamp)return;atmosphereStamp=stamp;
    layer.hidden=!enabled;viewport.dataset.blur=atmosphere.mode;
    if(layer.hidden){
      stopBlur();artFrame?.();artFrame=null;
      blurImage?.dispose();blurImage=null;
      blurPointer=null;blurFocus=null;blurTarget=null;blurFollows=false;blurPaint='';
      return;
    }
    blurImage??=QueueFocus.create(layer);
    layer.toggleAttribute('data-fallback',!blurImage);
    layer.style.setProperty('--collage-blur-strength',atmosphere.strength+'px');
    blurSize={width:w,height:h};layer.style.width=w+'px';layer.style.height=h+'px';
    blurBackdrop=getComputedStyle(viewport).getPropertyValue('--bg-raised').trim()||'#e5dfd2';
    invalidateBlur();placeBlur();
  }
  const destinations=['stay','standard','immersive','stage','lyrics','vinyl'];
  function syncChoices(){
    for(const selector of ['#collageOutcome','#wallOutcome'])$(selector).value=outcome;
    for(const selector of ['#collageFollow','#wallFollow'])$(selector).checked=autoFollow;
    $('#collageLens').checked=atmosphere.mode==='center';
    $('#collageSoftness').value=String(atmosphere.strength);
    $('#collageRadius').value=String(atmosphere.spread);
    $('#collageSoftness').disabled=$('#collageRadius').disabled=atmosphere.mode==='off';
  }
  function destination(value){
    if(!destinations.includes(value))return;
    EditSession.apply('wall.destination',()=>outcome,next=>{
      outcome=next;localStorage.setItem('ripple-collage-outcome',next);
      syncChoices();
    },value,{label:'拼贴选歌后'});
  }
  function follow(value){
    EditSession.apply('wall.follow',()=>autoFollow,next=>{
      autoFollow=next;followSuspended=false;framedEntry='';
      localStorage.setItem('ripple-collage-follow',next?'1':'0');
      syncFollowControl();syncChoices();
    },value,{label:'切歌自动聚焦'});
  }
  function setAtmosphere(patch={}){
    const next={...atmosphere};
    if(['off','center'].includes(patch.mode))next.mode=patch.mode;
    if([8,16,24].includes(patch.strength))next.strength=patch.strength;
    if([40,60,80].includes(patch.spread))next.spread=patch.spread;
    EditSession.apply('wall.atmosphere',()=>JSON.stringify(atmosphere),saved=>{
      atmosphere=JSON.parse(saved);
      localStorage.setItem('ripple-collage-atmosphere-v1',saved);
      syncChoices();syncAtmosphere();
    },JSON.stringify(next),{label:'封面跟焦'});
  }
  let query='',queryTimer=0,queryComposing=false,unfilteredCount=0,queryHome=null;
  const normalize=s=>String(s||'').normalize('NFKC').toLocaleLowerCase();
  function snapshot(){
    return {camera:{...camera},framedEntry,followSuspended,selected,selectedInstance,activatedEntry,activatedInstance};
  }
  function restoreWall(saved){
    framedEntry=entryByKey.has(saved.framedEntry)?saved.framedEntry:'';
    followSuspended=saved.followSuspended;
    if(entryByKey.has(saved.selected)){selected=saved.selected;selectedInstance=saved.selectedInstance;}
    if(entryByKey.has(saved.activatedEntry)){activatedEntry=saved.activatedEntry;activatedInstance=saved.activatedInstance;}
    panTo(saved.camera,true);
    syncFollowControl();
  }
  function prepareLayout(){
    stopPan();blockHover();releaseBlur();
    selected=selectedInstance=activatedEntry=activatedInstance=framedEntry=hoverEntry=hoverInstance='';
    return WallTransition.capture($('#collageViewport'),nodes);
  }
  function filter(value){
    const next=String(value||'').trim();
    const input=$('#collageSearch');
    if(input.value!==value)input.value=value;
    $('#collageClearSearch').hidden=!input.value;
    if(next===query)return;
    if(!query&&next)queryHome=snapshot();
    const finish=prepareLayout();
    query=next;
    refresh();
    if(!query&&queryHome){restoreWall(queryHome);queryHome=null;}
    else if(entries.length)focusEntry(entries[0].queueEntryId,true);
    finish();
  }
  function find(value=''){const input=$('#collageSearch');if(!input)return;input.focus();if(value){input.value+=value;clearTimeout(queryTimer);queryTimer=setTimeout(()=>filter(input.value),100);}}
  // Hover is an overlay on a fixed field: its geometry cannot move the pointer onto a neighbour.
  // Organize is a temporary, finite view of queue slots. A repeated song
  // stays a distinct slot; restore returns to the exact free-wall camera.
  let freeWall=null;
  function organize(){
    if(!freeWall&&!entries.length)return;
    const former=freeWall;
    freeWall=former?null:{...snapshot(),query,queryHome};
    const finish=prepareLayout();
    clearTimeout(queryTimer);
    queryHome=former?.queryHome||null;
    if(former)query=former.query;
    $('#collageSearch').value=query;
    $('#collageClearSearch').hidden=!query;
    const toggle=$('#collageArrange');
    toggle.setAttribute('aria-pressed',String(!!freeWall));
    toggle.querySelector('span').textContent=freeWall?'返回构图':'一键整理';
    $('#collageViewport').toggleAttribute('data-organized',!!freeWall);
    field=null;
    refresh();
    if(former)restoreWall(former);
    else panTo({x:0,y:0},true);
    finish();
  }
  const wallSafe=()=>({top:0,bottom:fieldHeight});
  const entryFor=r=>entries[r.index%entries.length];
  // trackId is the song. queueEntryId belongs to one queue slot and is never
  // derived from trackId. instanceId is only a wall copy of that slot.
  function nowPosterId(trackId){
    if(nowPosterGeneration!==state.trackSelectionGeneration||nowPoster.trackId!==trackId||!nowPoster.queueEntryId){
      nowPoster={trackId,queueEntryId:state.currentQueueEntryId||'entry-'+crypto.randomUUID()};
      nowPosterGeneration=state.trackSelectionGeneration;
    }
    return nowPoster.queueEntryId;
  }
  function identifyQueue(ids) {
    return {entries:QueueView.normalizeSlots(ids).map((slot,position)=>({...slot,position,ordinal:position}))};
  }
  function instanceIdFor(queueEntryId,tile,fillIndex=null){
    return queueEntryId+'@'+(tile||'0:0')+(fillIndex==null?'':':fill-'+fillIndex);
  }
  const instanceFor=r=>instanceIdFor(entryFor(r).queueEntryId,r.tile||'0:0',r.index>=entries.length?r.index:null);
  function moveWall(){
    field?.constrain(camera);field?.constrain(cameraTarget);
    if(drag?.moved&&pointerSample){pointerFrame?.();flushWallPointer(false);}
    const world=$('#collageWorld');world.style.transform=`translate3d(${camera.x}px,${camera.y}px,0)`;
    updateScroll();
    if(Math.hypot(camera.x-wallPaint.x,camera.y-wallPaint.y)>64){wallPaint={...camera};renderWall();}
    else placeBlur();
  }
  function stopPan(){
    wallFrame?.();wallFrame=null;lastPan=0;cameraTarget=null;velocity={x:0,y:0};
    wallReveal?.cancel();wallReveal=null;
  }
  function panFrame(now){
    wallFrame=null;if(!visible()||view!=='collage'){stopPan();return;}
    if(!drag&&!motionAllowed()){
      if(cameraTarget)camera={...cameraTarget};
      stopPan();moveWall();renderWall();return;
    }
    const dt=Math.max(0,Math.min(32,now-(lastPan||now-16)));lastPan=now;
    if(cameraTarget){const a=drag?.moved?1:1-Math.exp(-dt/70);camera.x+=(cameraTarget.x-camera.x)*a;camera.y+=(cameraTarget.y-camera.y)*a;if(Math.hypot(cameraTarget.x-camera.x,cameraTarget.y-camera.y)<.35){camera={...cameraTarget};cameraTarget=null;}}
    else if(!drag&&Math.hypot(velocity.x,velocity.y)>.15){camera.x+=velocity.x*dt/16;camera.y+=velocity.y*dt/16;const decay=Math.exp(-dt/125);velocity.x*=decay;velocity.y*=decay;}
    moveWall();
    if(cameraTarget||Math.hypot(velocity.x,velocity.y)>.15)wallFrame=UiMotion.requestFrame(panFrame);else{renderWall();lastPan=0;}
  }
  function panTo(point,immediate=false){cameraTarget=point;velocity={x:0,y:0};if(immediate||!motionAllowed()){stopPan();camera={...point};moveWall();renderWall();}else if(!wallFrame)wallFrame=UiMotion.requestFrame(panFrame);}
  function cancelHover(){
    clearTimeout(hoverTimer);hoverFrame?.();
    hoverTimer=0;hoverFrame=null;hoverKey='';
  }
  function blockHover(){
    cancelHover();
    const last=pointerSample||pointer;
    hoverBlocked=last?{x:last.x,y:last.y}:null;
    if(pointerSample)pointerSample.hover=false;
  }
  function hoverAt(p,localX,localY){
    if(pointer&&Math.hypot(p.x-pointer.x,p.y-pointer.y)<2)return;
    pointer=p;
    if(hoverBlocked&&Math.hypot(p.x-hoverBlocked.x,p.y-hoverBlocked.y)<24)return;
    hoverBlocked=null;
    const x=localX-camera.x,y=localY-camera.y;
    let hit='';
    for(const [instance,node] of nodes){
      const q=node._wallRect;
      if(q&&x>=q.x&&x<=q.x+q.width&&y>=q.y&&y<=q.y+q.height){hit=instance;break;}
    }
    if(hit===hoverKey)return;
    cancelHover();hoverKey=hit;
    if(!hit){previewWall('','');return;}
    hoverTimer=setTimeout(()=>{
      hoverTimer=0;
      const show=()=>{
        hoverFrame=null;
        const hovered=nodes.get(hit);
        if(hovered&&!drag&&hoverKey===hit&&view==='collage'&&visible())previewWall(hovered.dataset.entry,hit);
      };
      // A new pointer sample can arrive just before the dwell timer expires.
      if(pointerFrame)hoverFrame=UiMotion.requestFrame(show);else show();
    },Math.max(0,140-(performance.now()-p.time)));
  }
  const current=()=>state.tracks[state.current];
  function emptyWallMode(waitingCount,matchedCount,activeQuery){
    if(matchedCount>0)return 'wall';
    if(Number(waitingCount)>0&&String(activeQuery||'').trim())return 'search';
    return 'gallery';
  }
  const clock=()=>state.playbackEngine?.clock() ?? (Number(audio.currentTime)||0);
  const duration=()=>state.tracks[state.current]?.live?0:state.playbackEngine?.bufferState?.buffer?.duration || (Number.isFinite(audio.duration)?audio.duration:0);
  function timing(){
    return PlaybackClock.sample({media:audio,engine:state.playbackEngine,
      hasTrack:!!state.tracks[state.current],wanted:state.playbackWanted,
      position:clock(),duration:duration()});
  }
  function seek(seconds) {
    const length=duration();
    if(!length||!Number.isFinite(seconds))return false;
    audio.currentTime=Math.max(0,Math.min(length,seconds));
    updateProgress();frame();return true;
  }
  function projection(){
    const now=current();
    playingEntryId=now?nowPosterId(now.id):'';
    if(!state.playQueue.length)return {waiting:0,all:[]};
    return QueueWall.project(state.playQueue,QueueView.indexTracks(state.tracks),now,playingEntryId);
  }
  function visible() { return initialized && !document.hidden && $('#playerView').classList.contains('active'); }
  function refresh() {
    if(holdWall||!initialized)return;
    if(view!=='collage'||!visible()){
      renderVinyl();window.RecordPlayer3D?.sync();syncAtmosphere();
      if(!raf&&mode==='vinyl'&&visible()&&!audio.paused)raf=requestAnimationFrame(tick);
      return;
    }
    const priorHead=playingEntryId;
    const {waiting,all}=projection();
    $('#collageArrange').disabled=!all.length&&!freeWall;
    unfilteredCount=all.length;const terms=normalize(query).split(/\s+/u).filter(Boolean);
    entries=terms.length?all.filter(e=>{const text=normalize([e.track.title,e.track.artist,e.track.album].join(' '));return terms.every(term=>text.includes(term));}):all;
    if(!entries.length&&!query){wallEntered=false;framedEntry='';}
    entryByKey.clear();entries.forEach((e,i)=>{e.wallIndex=i;entryByKey.set(e.queueEntryId,e)});
    if(!entryByKey.has(selected)){selected=selectedInstance='';}
    if(!entryByKey.has(activatedEntry)){activatedEntry=activatedInstance='';}
    if(!entryByKey.has(hoverEntry)){hoverEntry=hoverInstance='';}
    const viewport=$('#collageViewport'),width=viewport.clientWidth,height=viewport.clientHeight;
    const resized=width!==fieldWidth||height!==fieldHeight;
    const shortBefore=field?.finite;
    if(!field||layoutCount!==entries.length||resized){
      fieldWidth=width;fieldHeight=height;layoutCount=entries.length;
      field=QueueWall.create(layoutCount,width,height,!!freeWall);
      viewport.toggleAttribute('data-captioned',field.finite);
      field.constrain(camera,resized);field.constrain(cameraTarget,resized);
      if(shortBefore&&!field.finite&&!query)wallEntered=false;
    }
    $('#collageManage').hidden=!waiting;
    $('#collageSearch').disabled=!waiting&&!query;
    $('#collageFocus').disabled=!entries.length&&!query;
    $('#collageCount').textContent=String(waiting);
    $('#collageSearchStatus').textContent=query?entries.length+' / '+unfilteredCount:'';
    if(!wallEntered&&entries.length){
      wallEntered=true;
      focusEntry(playingEntryId||entries[0].queueEntryId,true);
    }else if(priorHead!==playingEntryId&&autoFollow&&!followSuspended&&!query&&!drag){
      focusEntry(playingEntryId,resized);
    }else if(resized&&framedEntry&&!drag){
      focusEntry(framedEntry,true);
    }
    if(priorHead!==playingEntryId&&playingEntryId&&(selected===playingEntryId||activatedEntry===playingEntryId))placeActivation(playingEntryId);
    else renderWall();
    syncFollowControl();
    renderVinyl();window.RecordPlayer3D?.sync();
    syncAtmosphere(width,height);
    if(!raf && visible() && !audio.paused && (view==='collage'||mode==='vinyl'))raf=requestAnimationFrame(tick);
  }
  function makePoster(e,instance=e.queueEntryId) {
    const card=document.createElement('article');card.className='queue-poster';card.tabIndex=-1;card.dataset.entry=e.queueEntryId;card.dataset.instance=instance;
    card.innerHTML='<div class="poster-art"><img alt="" draggable="false"></div>'
      +'<div class="poster-copy"><small></small><h3></h3><p></p></div>'
      +'<div class="poster-details" hidden><p class="poster-lyric"></p>'
      +'<button type="button" data-poster-play></button><button type="button" data-poster-lyrics>歌词</button></div>';
    const image=card.querySelector('img');
    card._focusArt={image,rect:null};
    image.addEventListener('load',coverLoaded);
    image.addEventListener('error',()=>{
      const entry=entryByKey.get(card.dataset.entry);
      if(!entry||card._fallback)return;
      card._fallback=true;
      image.src=RecordArt.artwork({...entry.track,coverUrl:''});
    });
    card.addEventListener('click',event=>{
      if(drag?.moved)return;
      const entry=entryByKey.get(card.dataset.entry);if(!entry)return;
      if(event.target.closest('[data-poster-play]')) { playEntry(entry,card); return; }
      if(event.target.closest('[data-poster-lyrics]')) { if(entry.queueEntryId===playingEntryId){if(window.ListeningDesign)void ListeningDesign.go('lyrics');else{setView('single');setMode('lyrics');}}return; }
      if(event.shiftKey||sameInstance(entry.queueEntryId,card.dataset.instance,activatedEntry,activatedInstance))playEntry(entry,card);
      else commit(entry.queueEntryId,card.dataset.instance);
    });
    card.addEventListener('keydown',event=>{
      if(!event.altKey&&!event.ctrlKey&&!event.metaKey&&navigateWall(event.key,card)){
        event.preventDefault();event.stopPropagation();
      } else if(event.key==='Enter'&&event.target===card){event.preventDefault();event.stopPropagation();releaseBlur();const entry=entryByKey.get(card.dataset.entry);if(event.shiftKey||sameInstance(card.dataset.entry,card.dataset.instance,activatedEntry,activatedInstance))playEntry(entry,card);else commit(card.dataset.entry,card.dataset.instance);}
      else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(query){clearTimeout(queryTimer);filter('');}else clearSelection();}
    });
    $('#collageWorld').append(card);nodes.set(instance,card);return card;
  }
  function playEntry(entry,card){
    if(!entry||entry.track.sourceUnavailable)return;
    const instanceId=card?.dataset.instance||'';
    const playingThis=entry.track.id===current()?.id&&playingEntryId===entry.queueEntryId;
    if(!playingThis&&!state.playQueue.some(slot=>slot.queueEntryId===entry.queueEntryId&&slot.trackId===entry.trackId))return;
    if(!playingThis&&window.LyricWorkshop?.deferSwitch(()=>{
      const pending=entryByKey.get(entry.queueEntryId);
      if(pending&&pending.track.id===entry.track.id)playEntry(pending,card?.isConnected?card:null);
    }))return;
    lastAction={action:'play',trackId:entry.trackId,queueEntryId:entry.queueEntryId,instanceId};
    blockHover();
    hoverEntry='';hoverInstance='';
    selected=activatedEntry=entry.queueEntryId;
    selectedInstance=activatedInstance=instanceId;
    playingEntryId=entry.queueEntryId;
    let keptPoster='';
    if(!playingThis){
      // The slot leaves the queue, but this poster stays the playing head.
      // Refresh waits until the new song is current so the id is not replaced.
      nowPoster={trackId:entry.track.id,queueEntryId:entry.queueEntryId};
      keptPoster=entry.queueEntryId;
      holdWall=true;
      try{
        if(!playQueueEntry(entry.queueEntryId,'wall'))return;
      }finally{holdWall=false;}
    }else{
      const playing=audio.paused;setPlaybackIntent(playing);if(playing)void playAudio();else audio.pause();
    }
    if(outcome!=='stay'){
      const target=['standard','vinyl','stage','lyrics','immersive'].includes(outcome)?outcome:'immersive';
      // The old head still owns .current until refresh. Carry the exact
      // activated tile, including the chosen copy of a repeated queue slot.
      if(window.ListeningDesign)ListeningDesign.go(target,{fromPoster:card});
      else{setView('single');setMode(target);}
    }
    refresh();
    if(keptPoster&&view==='collage'){
      if(!query)focusEntry(keptPoster,false,false);
      placeActivation(keptPoster);
    }
  }
  function placeActivation(entryId){
    const rect=nearestPoster(entryId,false);
    if(!rect)return;
    const instance=instanceIdFor(entryId,rect.tile||'0:0');
    if(selected===entryId)selectedInstance=instance;
    if(activatedEntry===entryId)activatedInstance=instance;
    renderWall();
  }
  function sameInstance(entryId,instanceId,activeEntry,activeInstance){return Boolean(instanceId&&activeEntry===entryId&&activeInstance===instanceId);}
  function previewWall(id,instance=''){
    const nextEntry=id||'',nextInstance=instance||'';
    if(hoverEntry===nextEntry&&hoverInstance===nextInstance)return;
    hoverEntry=nextEntry;hoverInstance=nextInstance;renderWall();
  }
  function commit(id,instance=''){
    hoverEntry='';hoverInstance='';
    if(id&&id!==playingEntryId)suspendFollow();
    activatedEntry=id||'';activatedInstance=instance||'';
    selected=id||'';selectedInstance=instance||'';
    renderWall();
  }
  function select(id,instance=''){hoverEntry='';hoverInstance='';selected=id||'';selectedInstance=instance;renderWall();}
  function paintEmptyWall(){
    const empty=$('#collageEmpty');if(!empty)return;
    const mode=emptyWallMode(unfilteredCount,0,query);
    empty.hidden=false;
    const searching=mode==='search',song=current();
    empty.dataset.empty=mode;
    empty.querySelector('strong').textContent=searching?'没有匹配的歌曲':'还没有待播歌曲';
    empty.querySelector('.gallery-copy').textContent=searching?'换个歌名、歌手或专辑试试。':'从音乐库加入歌曲，封面会在这里铺开。';
    const cover=empty.querySelector('img'),sleeve=cover.parentElement;
    sleeve.hidden=searching;
    if(!searching&&song){
      const src=RecordArt.artwork(song);
      if(cover.getAttribute('src')!==src)cover.src=src;
    }
    cover.hidden=!song;
    $('#collageEmptyAction').hidden=searching;
    $('#collageEmptyQueue').hidden=searching;
    $('#collageEmptyClear').hidden=!searching;
  }
  function updateScroll(){
    const track=$('#wallScroll');
    track.hidden=!field?.finite||field.height<=fieldHeight;
    if(track.hidden)return;
    const height=Math.max(32,fieldHeight*fieldHeight/field.height);
    const y=-camera.y*(fieldHeight-height)/(field.height-fieldHeight);
    const thumb=track.firstElementChild;
    thumb.style.height=height+'px';thumb.style.transform='translateY('+y+'px)';
  }
  function renderWall() {
    if(view!=='collage'||!visible())return;
    if(!entries.length){
      for(const[key,node]of nodes){node.remove();nodes.delete(key);}
      blurPosters=[];invalidateBlur();
      headAnchor=null;
      updateScroll();
      paintEmptyWall();
      return;
    }
    const viewport=$('#collageViewport'),w=viewport.clientWidth,safe=wallSafe();
    const keep=new Set();
    let artChanged=false;
    if(!field)return;
    const wallVisible=field.nearby(camera,92);
    const axis=(safe.top+safe.bottom)/2,fromCenter=r=>Math.hypot(r.x+r.width/2+camera.x-w/2,r.y+r.height/2+camera.y-axis);
    wallVisible.sort((a,b)=>fromCenter(a)-fromCenter(b));
    const posters=wallVisible;
    const anchor=posters.find(r=>entryFor(r).queueEntryId===playingEntryId&&r.x+r.width+camera.x>0&&r.x+camera.x<w
      &&r.y+r.height+camera.y>safe.top&&r.y+camera.y<safe.bottom);
    headAnchor=null;
    if(selected&&!(cameraTarget&&selectedInstance===activatedInstance)&&!wallVisible.some(r=>instanceFor(r)===selectedInstance)){const r=wallVisible.find(r=>entryFor(r).queueEntryId===selected);selectedInstance=r?instanceFor(r):'';}
    if(hoverEntry&&!wallVisible.some(r=>instanceFor(r)===hoverInstance)){const r=wallVisible.find(r=>entryFor(r).queueEntryId===hoverEntry);hoverInstance=r?instanceFor(r):'';if(!hoverInstance)hoverEntry='';}
    posters.forEach(r=>{
      const e=entryFor(r),instance=instanceFor(r);keep.add(instance);const card=nodes.get(instance)||makePoster(e,instance);card._wallRect=r;
      const centered=r===anchor;
      if(centered)headAnchor=card;
      const geometry=[r.x,r.y,r.width,r.height,r.gap].join('|');
      if(card._geometry!==geometry){
        artChanged=true;card._focusArt.rect=r;card._geometry=geometry;
        Object.assign(card.style,{left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'});
        card.style.setProperty('--inset',r.gap/2+'px');
      }
      const previewing=Boolean(hoverInstance)&&instance===hoverInstance&&e.queueEntryId===hoverEntry;
      const expanded=previewing||(!hoverInstance&&instance===selectedInstance&&e.queueEntryId===selected);
      const playingThis=e.queueEntryId===playingEntryId;
      const artChangedForSlot=card._trackId!==e.trackId||card._cover!==e.track.coverUrl;
      if(artChangedForSlot){
        artChanged=true;
        card._trackId=e.trackId;card._cover=e.track.coverUrl;card._fallback=false;
        card._focusArt.image.src=RecordArt.artwork(e.track);
      }
      const content=JSON.stringify([e.track.title,e.track.artist,e.track.sourceUnavailable,e.position,expanded,playingThis,centered,playingThis&&audio.paused]);
      if(card._content===content)return;
      card._content=content;
      card.classList.toggle('expanded',expanded);card.classList.toggle('current',centered);
      const playState=audio.paused?'已暂停':'正在播放';
      const ordinal=e.position+(playingEntryId?0:1);
      card.setAttribute('aria-label',[e.track.title,e.track.artist,playingThis?playState:'待播第'+ordinal+'首'].filter(Boolean).join('，'));
      card.setAttribute('aria-expanded',String(expanded));
      if(centered)card.setAttribute('aria-current','true');else card.removeAttribute('aria-current');
      card.querySelector('.poster-copy > small').textContent=playingThis?playState:String(ordinal).padStart(2,'0');
      card.querySelector('h3').textContent=e.track.title;
      card.querySelector('.poster-copy > p').textContent=e.track.artist;
      card.querySelector('.poster-details').hidden=!expanded;
      card.querySelector('[data-poster-lyrics]').hidden=!playingThis;
      const play=card.querySelector('[data-poster-play]');
      play.disabled=Boolean(e.track.sourceUnavailable);
      play.textContent=play.disabled?'暂不可用':playingThis?(audio.paused?'继续':'暂停'):'播放这首';
    });
    for(const[key,n]of nodes)if(!keep.has(key)){artChanged=true;n.remove();nodes.delete(key);}
    if(artChanged){blurPosters=Array.from(nodes.values(),node=>node._focusArt);invalidateBlur();}
    wallPaint={...camera};
    $('#collageWorld').style.transform=`translate3d(${camera.x}px,${camera.y}px,0)`;
    placeBlur();
    const active=keyboardCard?.isConnected?keyboardCard:nodes.get(selectedInstance)||headAnchor||nodes.get(posters.length?instanceFor(posters[0]):'');
    for(const card of nodes.values()){
      const tabIndex=card===active?0:-1;
      if(card.tabIndex!==tabIndex)card.tabIndex=tabIndex;
    }
    updateScroll();
    $('#collageEmpty').hidden=true;
    updatePosterLyric();
  }
  const posterDirections=Object.freeze({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]});
  function wallCenter(){
    const v=$('#collageViewport'),safe=wallSafe();
    return {x:v.clientWidth/2,y:(safe.top+safe.bottom)/2};
  }
  function nearestPoster(id,allowFill=false){
    const entry=entryByKey.get(id);
    return entry&&field?.nearest(entry.wallIndex,camera,allowFill);
  }
  function focusEntry(id,immediate=false,allowFill=false){
    const center=wallCenter(),rect=nearestPoster(id,allowFill);
    if(!rect)return;
    framedEntry=id;
    blockHover();hoverEntry=hoverInstance='';releaseBlur();
    const point={x:center.x-rect.x-rect.width/2,y:center.y-rect.y-rect.height/2};
    field.constrain(point,true);
    const dx=point.x-camera.x,dy=point.y-camera.y,distance=Math.hypot(dx,dy);
    const approach=Math.min(fieldWidth,fieldHeight)*.42;
    wallReveal?.cancel();wallReveal=null;
    if(!immediate&&motionAllowed()&&distance>Math.max(fieldWidth,fieldHeight)){
      // Reframe distant records before the short final approach.
      camera={x:point.x-dx/distance*approach,y:point.y-dy/distance*approach};
      const world=$('#collageWorld');
      wallReveal=world.animate([{opacity:.74},{opacity:1}],{duration:240,easing:'ease-out'});
      const reveal=wallReveal;
      const clear=()=>{if(wallReveal===reveal)wallReveal=null;};
      reveal.finished.then(clear,clear);
      moveWall();
    }
    panTo(point,immediate);
  }
  function focusCurrent(immediate=false){
    clearTimeout(queryTimer);
    const search=$('#collageSearch');
    if(search.value)search.value='';
    filter('');
    refresh();
    focusEntry(playingEntryId||entries[0]?.queueEntryId,immediate);
  }
  function syncFollowControl(){
    const status=$('#collageFollowState'),button=$('#collageFocus');
    const paused=autoFollow&&entries.length>0&&(followSuspended||!!query);
    button.toggleAttribute('data-follow-paused',paused);
    const copy=paused?'跟随已暂停':'';
    if(status.textContent!==copy)status.textContent=copy;
  }
  function suspendFollow(){
    framedEntry='';
    wallReveal?.cancel();
    if(followSuspended)return;
    followSuspended=true;
    syncFollowControl();
  }
  function revealShift(start,end,min,max){
    if(end-start>max-min)return (min+max-start-end)/2;
    return Math.max(min-start,Math.min(0,max-end));
  }
  function navigateWall(key,card){
    if(view!=='collage'||!field||!entries.length||!visible())return false;
    const direction=posterDirections[key];
    if(!direction&&!['Home','End','PageUp','PageDown'].includes(key))return false;
    WallTransition.stop();
    card??=nodes.get(hoverInstance)||$('#collageWorld article[tabindex="0"]')||headAnchor;
    if(direction){
      if(card){card.focus({preventScroll:true});stepPoster(card,...direction);}
      return true;
    }
    suspendFollow();blockHover();hoverEntry=hoverInstance='';releaseBlur();
    const first=key==='Home',last=key==='End';
    const row=card?._wallRect;
    const step=Math.max(1,Math.floor(fieldHeight/(row?.height||fieldHeight)));
    const index=first?0:last?entries.length-1:
      Math.max(0,Math.min(entries.length-1,((row?.index||0)%entries.length)+(key==='PageDown'?step:-step)*field.cols));
    const id=entries[index].queueEntryId;
    const r=nearestPoster(id,false);
    if(!r)return false;
    const keyId=instanceFor(r);
    focusEntry(id,!nodes.has(keyId),false);
    nodes.get(keyId)?.focus({preventScroll:true});
    return true;
  }
  function stepPoster(card,dx,dy){
    const origin=card._wallRect;
    if(entries.length<2||!origin||!field)return;
    const rect=field.tile(origin.column+dx,origin.row+dy);
    if(!rect)return;
    suspendFollow();
    blockHover();hoverEntry=hoverInstance='';releaseBlur();
    const safe=wallSafe(),left=rect.x+camera.x,top=rect.y+camera.y;
    const point={x:camera.x+revealShift(left,left+rect.width,16,fieldWidth-16),
      y:camera.y+revealShift(top,top+rect.height,safe.top,safe.bottom)};
    field.constrain(point);
    const instance=instanceFor(rect);
    if(point.x!==camera.x||point.y!==camera.y)panTo(point,!nodes.has(instance));
    else stopPan();
    renderWall();
    nodes.get(instance)?.focus({preventScroll:true});
  }
  function clearSelection(){selected='';selectedInstance='';activatedEntry='';activatedInstance='';hoverEntry='';hoverInstance='';blockHover();releaseBlur();refresh();}
  function updatePosterLyric(){
    const card=nodes.get(hoverInstance||selectedInstance);
    if(!card?.classList.contains('expanded'))return;
    const entry=entryByKey.get(card.dataset.entry),live=entry?.queueEntryId===playingEntryId;
    const line=live?state.lyrics[lyricIndexAt(clock()-ListeningTools.offset()/1000)]:null;
    const text=live?(line?.text||entry?.track.album||''):entry?.track.album||'';
    const lyric=card.querySelector('.poster-lyric');
    if(lyric.dataset.lyricText!==text){lyric.dataset.lyricText=text;lyric.textContent=text;delete lyric.dataset.effectStamp;}
  }
  // Commit the presentation and its remembered single mode together.
  // Returning from the wall must never mount the prior mode on the way.
  function applyRoom(nextView,nextMode) {
    const newView=nextView==='collage'?'collage':'single';
    const newMode=['standard','immersive','lyrics','stage','vinyl'].includes(nextMode)?nextMode:'standard';
    const changed=mode!==newMode,wall=newView==='collage';
    setFocusHidden(false);
    needleFrame=null;
    cancelNeedle();
    RecordRoom.leave();
    const viewChanged=view!==newView||document.body.dataset.playbackView!==newView;
    view=newView;
    mode=newMode;
    if(viewChanged){
      document.body.dataset.playbackView=view;
      blockHover();
      if(!wall){stopPan();drag=null;WallTransition.stop();$('#collageJourney').hidePopover();}
      for(const id of ['collageViewport','collageTools'])$('#'+id).hidden=!wall;
      document.querySelectorAll('button[data-playback-view]').forEach(button=>{
        const active=button.dataset.playbackView===view;
        button.classList.toggle('active',active);
        button.setAttribute('aria-pressed',String(active));
      });
    }
    if(document.body.dataset.singleMode!==mode)document.body.dataset.singleMode=mode;
    if(changed||!localStorage.getItem('ripple-single-mode'))localStorage.setItem('ripple-single-mode',mode);
    // Publish material lighting along with the route. Deferring these inherited
    // values to the mutation observer would restyle the newly measured room.
    window.SurfaceSystem?.syncLighting();
    window.setMode(wall||mode!=='standard'?'immersive':'lite');
    toggleLyricStage(!wall&&mode==='lyrics');
    $('#vinylRoom').hidden=wall||mode!=='vinyl';
    window.RoomExperience?.sync();
    // The wall reads the viewport, so wait until the route-specific layout
    // is final. There is only one refresh and no temporary disc or lyric row.
    if(wall)syncAtmosphere();
    refresh();
    if(changed&&!wall&&!window.UiMotion?.transitioning()){
      const origin=document.querySelector('[data-single-choice="'+mode+'"]')||$('#coverWrap');
      requestAnimationFrame(()=>window.ParticleMotes?.burstAt(origin?.getClientRects().length?origin:document.querySelector('.room-toolbar'),'mode'));
    }
  }
  function setView(next){applyRoom(next,mode);}
  function setMode(next){applyRoom(view,next);}
  function setRoom(target){target==='collage'?applyRoom('collage',mode):applyRoom('single',target);}
  function setStyle(value) {
    style=Object.hasOwn(ReadingLayout.labels,value)?value:'reading';
    document.body.dataset.lyricStyle=style;
    localStorage.setItem('ripple-lyric-style',style);
    window.ReadingRoom?.layoutChanged(style);
  }
  function renderVinyl() {
    $('#vinylRoom').hidden=mode!=='vinyl'||view!=='single';
    if(mode!=='vinyl'||view!=='single'||!visible())return;
    RecordRoom.refresh();
    frame();
  }
  function frame(){
    if(!visible())return;
    if(view==='collage')updatePosterLyric();
    if(mode==='vinyl'&&view==='single'){
      const d=duration(),p=Math.max(0,Math.min(1,preview??(d?clock()/d:0))),q=RecordRoom.arm(p);
      $('#tonearm').setAttribute('x2',q.x);$('#tonearm').setAttribute('y2',q.y);$('#stylusSvg').setAttribute('cx',q.x);$('#stylusSvg').setAttribute('cy',q.y);positionNeedle(p,q);
      $('#stylus').setAttribute('aria-disabled',String(!d||RecordRoom.cueActive));
      const needleTime=$('#needleTime');
      needleTime.parentElement.dataset.preview=String(preview!==null&&!!d);
      needleTime.textContent=d?`${preview!==null?'预览':'播放'} ${formatTime(p*d)} / ${formatTime(d)}`:'载入歌曲后可拖动唱针';
      $('#stylus').setAttribute('aria-valuenow',String(Math.round(p*100)));$('#stylus').setAttribute('aria-valuetext',d?formatTime(p*d)+' / '+formatTime(d):'尚无有效时长');
    }
  }
  function needleGeometry(){
    const now=performance.now();
    if(needleFrame&&now-needleFrameAt<250)return needleFrame;
    const surface=$('#turntableSurface'),svg=$('#turntable');
    needleFrame={rect:surface.getBoundingClientRect(),matrix:svg.getScreenCTM()};needleFrameAt=now;
    return needleFrame;
  }
  function positionNeedle(progress,point){
    if(!visible()||mode!=='vinyl'||view!=='single')return;
    // The shared transition has not measured the new platter yet. The SVG
    // stylus is already positioned. Project the interactive handle once the
    // stage has settled its width on this same frame.
    if(window.UiMotion?.transitioning())return;
    const d=duration(),p=Math.max(0,Math.min(1,progress??preview??(d?clock()/d:0))),handle=$('#stylus');
    let projected=window.RecordPlayer3D?.ready?window.RecordPlayer3D.needlePoint(p):null;
    const geometry=needleGeometry();
    if(!projected){const matrix=geometry.matrix;if(matrix){const q=point||RecordGeometry.needle(p);projected=new DOMPoint(q.x,q.y).matrixTransform(matrix);}}
    if(!projected||!Number.isFinite(projected.x)||!Number.isFinite(projected.y))return;
    const rect=geometry.rect;handle.style.left=(projected.x-rect.left)+'px';handle.style.top=(projected.y-rect.top)+'px';
  }
  function tick(){raf=0;frame();if(visible()&&!audio.paused&&(view==='collage'||mode==='vinyl'))raf=requestAnimationFrame(tick);}
  function init(){
    initialized=true;
    const toolbar=document.createElement('div');toolbar.className='room-toolbar';
    toolbar.innerHTML='<button type="button" id="roomBack">‹ 音乐库</button><div class="room-views" role="group" aria-label="播放视图"><button type="button" data-playback-view="single">单曲</button><button type="button" data-playback-view="collage">拼贴</button></div>';
    $('#playerView').append(toolbar);$('#roomBack').onclick=()=>switchView('library');
    for(const button of toolbar.querySelectorAll('[data-playback-view]')){
      button.onclick=()=>ListeningDesign.go(button.dataset.playbackView==='collage'?'collage':'immersive');
    }
    const collage=$('#collageViewport');
    $('#collageEmptyAction').onclick=()=>switchView('library');
    $('#collageEmptyQueue').onclick=()=>openPlayQueue();
    $('#collageEmptyClear').onclick=()=>{clearTimeout(queryTimer);const input=$('#collageSearch');if(input)input.value='';filter('');input?.focus();};
    const blurMaterialObserver=new MutationObserver(syncBlurMaterial);
    blurMaterialObserver.observe(document.body,{attributes:true,attributeFilter:['data-glass-budget']});
    blurMaterialObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    const search=$('#collageSearchBar');
    const input=search.querySelector('input');
    const placeholder=()=>{input.placeholder=search.clientWidth<240?'筛选队列':'筛选歌曲、歌手或专辑'};
    new ResizeObserver(placeholder).observe(search);
    const searchSoon=()=>{
      $('#collageClearSearch').hidden=!input.value;
      clearTimeout(queryTimer);
      if(!queryComposing)queryTimer=setTimeout(()=>filter(input.value),100);
    };
    input.addEventListener('compositionstart',()=>{queryComposing=true;clearTimeout(queryTimer)});
    input.addEventListener('compositionend',()=>{queryComposing=false;searchSoon()});
    input.addEventListener('input',searchSoon);
    $('#collageClearSearch').onclick=()=>{clearTimeout(queryTimer);input.value='';filter('');input.focus();};
    input.addEventListener('keydown',e=>{
      if(e.isComposing||!['Escape','Enter','ArrowDown'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();clearTimeout(queryTimer);
      if(e.key==='Escape'){filter('');input.blur();return;}
      filter(input.value);
      const id=entries[0]?.queueEntryId;
      if(!id)return;
      focusEntry(id,true);
      const rect=nearestPoster(id);
      const card=rect&&nodes.get(instanceFor(rect));
      if(card){select(id,card.dataset.instance);card.focus({preventScroll:true})}
    });
    $('#collageArrange').onclick=organize;
    $('#collageFocus').addEventListener('click',()=>{followSuspended=false;focusCurrent();});
    $('#collageManage').onclick=()=>openPlayQueue();
    $('#collageFocusToggle').onclick=()=>setAtmosphere({mode:atmosphere.mode==='center'?'off':'center'});
    if(!destinations.includes(outcome))outcome='stay';
    syncChoices();
    for(const selector of ['#collageOutcome','#wallOutcome'])$(selector).onchange=e=>destination(e.target.value);
    for(const selector of ['#collageFollow','#wallFollow'])$(selector).onchange=e=>follow(e.target.checked);
    $('#collageLens').onchange=e=>setAtmosphere({mode:e.target.checked?'center':'off'});
    $('#collageSoftness').onchange=e=>setAtmosphere({strength:Number(e.target.value)});
    $('#collageRadius').onchange=e=>setAtmosphere({spread:Number(e.target.value)});
    const menu=$('#collageJourney'),options=$('#collageOptions');
    const place=()=>{
      if(menu.matches(':popover-open'))SurfaceGeometry.place(menu,options.getBoundingClientRect(),{width:314,ceiling:42,avoid:document.querySelector('#playerView .transport')});
    };
    menu.addEventListener('beforetoggle',e=>{if(e.newState==='open')queueMicrotask(place)});
    menu.addEventListener('toggle',()=>{
      options.setAttribute('aria-expanded',String(menu.matches(':popover-open')));
      place();
    });
    $('#collageStage').onclick=()=>{menu.hidePopover();void ListeningDesign.go('stage')};
    $('#collageImmersive').onclick=()=>{menu.hidePopover();void ListeningDesign.go('immersive')};
    $('#collageDestination').onclick=()=>{menu.hidePopover();UiLayout.openDestination('listening:#spaceSettings')};
    let suppressDragClick=false;
    collage.addEventListener('focusin',e=>{
      keyboardCard=e.target.matches(':focus-visible')?e.target.closest('.queue-poster'):null;
      if(keyboardCard){
        releaseBlur();
        for(const node of nodes.values())node.tabIndex=node===keyboardCard?0:-1;
      }
      placeBlur();
    });
    collage.addEventListener('focusout',e=>{
      if(keyboardCard&&!keyboardCard.contains(e.relatedTarget)){keyboardCard=null;placeBlur();}
    });
    collage.addEventListener('wheel',e=>{
      if(e.ctrlKey||!field||!entries.length)return;
      e.preventDefault();
      if(field.finite&&field.height<=fieldHeight)return;
      suspendFollow();blockHover();previewWall('','');
      const step=e.deltaMode===1?20:e.deltaMode===2?fieldHeight:1,origin=cameraTarget||camera;
      panTo({x:origin.x-e.deltaX*step,y:origin.y-e.deltaY*step});
      queueWallPointer(e);
    },{passive:false});
    collage.addEventListener('pointerenter',e=>{
      if(e.isPrimary&&e.pointerType!=='touch')queueWallPointer(e);
    });
    collage.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      suppressDragClick=false;
      if(e.pointerType!=='touch')queueWallPointer(e);
      if(e.target.closest('button,input')||!entries.length)return;
      blockHover();cameraTarget=null;velocity={x:0,y:0};
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,cx:camera.x,cy:camera.y,lastX:e.clientX,lastY:e.clientY,lastTime:performance.now(),moved:false};
    });
    collage.addEventListener('pointermove',e=>{
      if(!e.isPrimary||drag&&drag.id!==e.pointerId)return;
      if(!drag){if(e.pointerType!=='touch')queueWallPointer(e,!WallTransition.moving);return;}
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!drag.moved&&Math.hypot(dx,dy)<=6){if(e.pointerType!=='touch')queueWallPointer(e);return;}
      if(!drag.moved){
        drag.moved=true;WallTransition.stop();suspendFollow();previewWall('','');
        collage.setPointerCapture(e.pointerId);
      }
      const now=performance.now(),dt=Math.max(8,now-drag.lastTime);
      velocity={x:Math.max(-28,Math.min(28,(e.clientX-drag.lastX)*16/dt)),y:Math.max(-28,Math.min(28,(e.clientY-drag.lastY)*16/dt))};
      drag.lastX=e.clientX;drag.lastY=e.clientY;drag.lastTime=now;cameraTarget={x:drag.cx+dx,y:drag.cy+dy};
      if(!wallFrame)wallFrame=UiMotion.requestFrame(panFrame);
      queueWallPointer(e);
    });
    collage.addEventListener('pointerup',e=>{
      if(drag?.id!==e.pointerId)return;
      suppressDragClick=drag.moved;
      if(!motionAllowed()||performance.now()-drag.lastTime>80)velocity={x:0,y:0};
      drag=null;blockHover();
      if(e.pointerType==='touch')releaseBlur();
      if(!wallFrame&&Math.hypot(velocity.x,velocity.y)>.15)wallFrame=UiMotion.requestFrame(panFrame);
    });
    collage.addEventListener('click',e=>{
      if(!suppressDragClick||!e.detail)return;
      suppressDragClick=false;e.stopPropagation();e.preventDefault();
    },true);
    collage.addEventListener('pointercancel',e=>{
      if(drag?.id!==e.pointerId)return;
      drag=null;velocity={x:0,y:0};cameraTarget=null;blockHover();releaseBlur();
    });
    collage.addEventListener('pointerleave',()=>{blockHover();previewWall('','');releaseBlur();});
    const room=document.createElement('section');room.id='vinylRoom';room.hidden=true;room.setAttribute('aria-label','唱片室');
    $('#playerView').append(room);RecordRoom.init(room);
    const handle=$('#stylus'),svg=$('#turntable');let needleId=null;
    cancelNeedle=()=>{const prior=needleId;needleId=null;preview=null;if(prior!==null&&handle.hasPointerCapture(prior))handle.releasePointerCapture(prior);window.RecordPlayer3D?.dragState(false);};
    const position=e=>{let next=window.RecordPlayer3D?.ready?window.RecordPlayer3D.progressAtScreen(e.clientX,e.clientY):null;if(next===null||next===undefined){const matrix=svg.getScreenCTM();if(!matrix)return;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());next=RecordGeometry.progressForPoint(p.x,p.y);}if(!Number.isFinite(next))return;preview=Math.max(0,Math.min(1,next));frame();};
    handle.addEventListener('pointerdown',e=>{if(e.button!==0||!duration()||!visible()||handle.getAttribute('aria-disabled')==='true'||needleId!==null||RecordRoom.cueActive)return;e.preventDefault();e.stopPropagation();handle.focus({preventScroll:true});needleId=e.pointerId;handle.setPointerCapture(needleId);window.RecordPlayer3D?.dragState(true);position(e);});
    handle.addEventListener('pointermove',e=>{if(e.pointerId===needleId)position(e);});
    handle.addEventListener('pointerup',e=>{if(e.pointerId!==needleId)return;const target=preview===null?null:preview*duration();cancelNeedle();if(target!==null)seek(target);else frame();});
    handle.addEventListener('pointercancel',()=>{cancelNeedle();frame();});
    handle.addEventListener('lostpointercapture',()=>{if(needleId!==null){cancelNeedle();frame();}});
    handle.addEventListener('keydown',e=>{if(RecordRoom.cueActive||!duration())return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancelNeedle();frame();}else if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();e.stopPropagation();cancelNeedle();seek(e.key==='Home'?0:e.key==='End'?duration():clock()+(e.key==='ArrowRight'?5:-5));}});
    document.addEventListener('ripple:selection-changed',({detail:{previousTrack,track}})=>{
      cancelNeedle();
      if(track.id!==previousTrack?.id)RecordRoom.animateSelection(previousTrack,track,window.__rippleLoadingRecord);
      refresh();
    });
    document.addEventListener('ripple:queue-changed',({detail:{consumedId}})=>{
      if(consumedId&&view==='collage'&&!holdWall){
        // Let the selection adopt this exact slot before drawing the new head.
        const generation=state.trackSelectionGeneration;
        queueMicrotask(()=>{if(generation===state.trackSelectionGeneration)refresh();});
      }else refresh();
    });
    audio.addEventListener('play',()=>{renderWall();if(!raf)raf=requestAnimationFrame(tick);});
    audio.addEventListener('pause',renderWall);
    for(const event of ['pause','seeked','loadedmetadata','timeupdate'])audio.addEventListener(event,frame);
    document.addEventListener('visibilitychange',()=>{if(document.hidden){syncAtmosphere();cancelNeedle();cancelAnimationFrame(raf);raf=0;stopPan();drag=null;blockHover();}else refresh();});
    const resize=new ResizeObserver(()=>{needleFrame=null;refresh();frame();place();});
    resize.observe($('#playerView'));
    resize.observe(collage);
    document.addEventListener('ripple:before-view',({detail:{view}})=>{
      if(view!=='player'){cancelNeedle();RecordRoom.leave();menu.hidePopover();WallTransition.stop();stopPan();drag=null;blockHover();}
    });
    document.addEventListener('ripple:view-changed',()=>{
      if(!window.UiMotion?.committingSpace())refresh();
    });
    setStyle(style);setRoom(mode);window.RoomExperience?.init();
  }
  window.MusicSpace={init,refresh,setView,setMode,setRoom,setStyle,filter,find,setAtmosphere,focusCurrent,clearSelection,navigateWall,seek,clock,duration,timing,frame,positionNeedle,identifyQueue,instanceIdFor,sameInstance,emptyWallMode,
    get view(){return view;},get mode(){return mode;},get style(){return style;},
    inspect:()=>({view,mode,style,organized:Boolean(freeWall),entries:entries.length,identity:entries.map(e=>({trackId:e.trackId,queueEntryId:e.queueEntryId})),playingEntryId,atmosphere:{...atmosphere},blurFocus:blurFocus?{...blurFocus}:null,blurTarget:blurTarget?{...blurTarget}:null,blurRaf:Number(Boolean(blurRequest)),blurImage:blurImage?.inspect()||null,query,unfilteredCount,nodes:nodes.size,camera:{...camera},selected,selectedInstance,activatedEntry,activatedInstance,hoverEntry,hoverInstance,preview,raf,wallRaf:Number(Boolean(wallFrame)),hoverKey,autoFollow,followSuspended,lastAction,period:field?{width:field.width,height:field.height,buckets:field.buckets}:null})};
})();

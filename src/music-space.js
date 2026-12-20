(() => {
  'use strict';
  let view='single', mode=localStorage.getItem('ripple-single-mode') || 'standard', style=localStorage.getItem('ripple-lyric-style') || 'reading';
  let entries=[],rects=[],selected='',selectedInstance='',camera={x:32,y:32},drag=null,preview=null,raf=0,signature='',lastAction=null,cancelNeedle=()=>{};
  let autoFollow=localStorage.getItem('ripple-collage-follow')!=='0', followSuspended=false, initialized=false;
  let wallEntered=false,framedEntry='',keyboardCard=null,headAnchor=null,wallReveal=null;
  let headMarkMotion=null;
  const nodes=new Map();
  let playingEntryId='', nowPoster={trackId:'',queueEntryId:''}, holdWall=false, activatedEntry='', activatedInstance='';
  let nowPosterGeneration=-1;
  let hoverEntry='', hoverInstance='';
  let hoverTimer=0, outcome=(localStorage.getItem('ripple-collage-outcome')==='single'?'immersive':localStorage.getItem('ripple-collage-outcome'))||'stay',wallFrame=null,wallPaint={x:Infinity,y:Infinity},pointer=null,hoverKey='',hoverBlocked=null;
  let pointerFrame=null,pointerSample=null,hoverFrame=null;
  let cameraTarget=null,velocity={x:0,y:0},lastPan=0,worldBottom=0,field=null,fieldWidth=0,fieldHeight=0,needleFrame=null,needleFrameAt=0;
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
    w??=viewport.clientWidth;h??=viewport.clientHeight;
    const active=visible()&&view==='collage';
    const focusToggle=$('#collageFocusToggle');
    if(focusToggle){
      focusToggle.hidden=!active||!entries.length;
      const pressed=String(atmosphere.mode==='center');
      if(focusToggle.getAttribute('aria-pressed')!==pressed)focusToggle.setAttribute('aria-pressed',pressed);
    }
    if(!active)cancelWallPointer();
    const enabled=active&&atmosphere.mode==='center'&&entries.length>0&&w>0&&h>0;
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
  function setAtmosphere(patch={}){
    if(['off','center'].includes(patch.mode))atmosphere.mode=patch.mode;
    if([8,16,24].includes(patch.strength))atmosphere.strength=patch.strength;
    if([40,60,80].includes(patch.spread))atmosphere.spread=patch.spread;
    localStorage.setItem('ripple-collage-atmosphere-v1',JSON.stringify(atmosphere));syncAtmosphere();
  }
  let query='',queryTimer=0,queryComposing=false,unfilteredCount=0,queryHome=null;
  const normalize=s=>String(s||'').normalize('NFKC').toLocaleLowerCase();
  function filter(value){
    const next=String(value||'').trim();if(next===query)return;
    blockHover();stopPan();
    if(!query&&next)queryHome={camera:{...camera},selected,selectedInstance,framedEntry};
    query=next;selected='';selectedInstance='';hoverEntry='';hoverInstance='';signature=null;refresh();
    if(!query&&queryHome){({camera,selected,selectedInstance,framedEntry}=queryHome);queryHome=null;renderWall();}
    else if(entries.length)focusEntry(entries[0].queueEntryId,true);
    const input=$('#collageSearch');if(input&&input.value!==value)input.value=value;
    syncFollowControl();
  }
  function find(value=''){const input=$('#collageSearch');if(!input)return;input.focus();if(value){input.value+=value;clearTimeout(queryTimer);queryTimer=setTimeout(()=>filter(input.value),100);}}
  // Hover is an overlay on a fixed field: its geometry cannot move the pointer onto a neighbour.
  const wallSafe=()=>{const v=$('#collageViewport');return {top:100,bottom:Math.max(220,(v?.clientHeight||720)-((v?.clientWidth||1440)<=1000?240:210))};};
  const wallLayout=()=>{const width=$('#collageViewport')?.clientWidth||1440,rectangles=ListeningEngine.wallLayout(entries.length,width,true);if(entries.length===1){const safe=wallSafe(),size=Math.min(480,width*.7,(safe.bottom-safe.top)/1.42);rectangles[0].width=size;rectangles[0].height=size;}return rectangles;};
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
    const used=new Set(), rows=[];
    for (const item of Array.isArray(ids)?ids:[]) {
      const trackId=typeof item==='string'?item:(typeof item?.trackId==='string'?item.trackId:'');
      if(!trackId)continue;
      let queueEntryId=typeof item==='object'&&item&&typeof item.queueEntryId==='string'?item.queueEntryId:'';
      if(!queueEntryId||used.has(queueEntryId))queueEntryId='entry-'+crypto.randomUUID();
      if(!queueEntryId||used.has(queueEntryId))continue;
      used.add(queueEntryId);
      rows.push({trackId,queueEntryId,ordinal:rows.length,position:rows.length});
    }
    return {entries:rows};
  }
  function instanceIdFor(queueEntryId,tile,fillIndex=null){
    return queueEntryId+'@'+(tile||'0:0')+(fillIndex==null?'':':fill-'+fillIndex);
  }
  const instanceFor=r=>instanceIdFor(entryFor(r).queueEntryId,r.tile||'0:0',r.index>=entries.length?r.index:null);
  function moveWall(){
    if(drag?.moved&&pointerSample){pointerFrame?.();flushWallPointer(false);}
    const world=$('#collageWorld');world.style.transform=`translate3d(${camera.x}px,${camera.y}px,0)`;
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
    const x=localX-camera.x,y=localY-camera.y,card=nodes.get(hoverInstance||selectedInstance);
    const r=card?.classList.contains('expanded')?card._wallRect:null;
    if(r&&x>=r.x-r.width*.21-16&&x<=r.x+r.width*1.21+16&&y>=r.y-r.height*.21-16&&y<=r.y+r.height*1.21+16){
      cancelHover();return;
    }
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
  // Waiting slots are play-queue rows that still resolve to a song.
  // Duplicate songs each count. This does not collapse the queue.
  function countWaiting(){
    if(!state.playQueue.length)return 0;
    const known=new Map(state.tracks.map(track=>[track.id,true]));
    let waiting=0;
    for(const item of state.playQueue){
      const trackId=QueueView.slotTrackId(item);
      if(trackId&&known.has(trackId))waiting+=1;
    }
    return waiting;
  }
  function emptyWallMode(waitingCount,matchedCount,activeQuery){
    if(matchedCount>0)return 'wall';
    if(Number(waitingCount)>0&&String(activeQuery||'').trim())return 'search';
    return 'gallery';
  }
  const clock=()=>state.playbackEngine?.clock() ?? (Number(audio.currentTime)||0);
  const duration=()=>state.tracks[state.current]?.live?0:state.playbackEngine?.bufferState?.buffer?.duration || (Number.isFinite(audio.duration)?audio.duration:0);
  function seek(seconds) { if(!duration())return false; audio.currentTime=Math.max(0,Math.min(duration(),seconds)); updateProgress(); updateLyricsDisplay(); frame(); return true; }
  function escape(s){return escapeHtml(String(s||''));}
  function projection() {
    const byId=new Map(state.tracks.map((t,i)=>[t.id,{track:t,index:i}]));
    const now=current();
    playingEntryId=now?nowPosterId(now.id):'';
    const listed=now?[{trackId:now.id,queueEntryId:playingEntryId}]:[];
    for(const item of state.playQueue){
      const trackId=QueueView.slotTrackId(item);
      const queueEntryId=item&&typeof item==='object'&&typeof item.queueEntryId==='string'?item.queueEntryId:'';
      if(trackId&&queueEntryId&&queueEntryId!==playingEntryId)listed.push({trackId,queueEntryId});
    }
    return identifyQueue(listed).entries.map(entry=>({...byId.get(entry.trackId),...entry})).filter(e=>e.track);
  }
  function visible() { return initialized && !document.hidden && $('#playerView').classList.contains('active'); }
  function refresh() {
    if(holdWall||!initialized)return;
    if(view!=='collage'||!visible()){
      renderVinyl();window.RecordPlayer3D?.sync();syncAtmosphere();
      if(!raf&&mode==='vinyl'&&visible()&&!audio.paused)raf=requestAnimationFrame(tick);
      return;
    }
    // No waiting slots: do not paint the current song as a queue of one.
    // It stays in the player. The wall becomes the record gallery at rest.
    // Head follow below still runs once projection builds the wall.
    const waiting=countWaiting();
    const priorHead=playingEntryId;
    const all=waiting?projection():[];
    unfilteredCount=all.length;const terms=normalize(query).split(/\s+/u).filter(Boolean);
    entries=terms.length?all.filter(e=>{const text=normalize([e.track.title,e.track.artist,e.track.album].join(' '));return terms.every(term=>text.includes(term));}):all;
    if(!entries.length&&!query){wallEntered=false;framedEntry='';}
    entryByKey.clear();entries.forEach(e=>entryByKey.set(e.queueEntryId,e));
    const next=entries.map(e=>e.queueEntryId+':'+e.track.title+':'+e.track.coverUrl).join('|');
    if(!entries.some(e=>e.queueEntryId===selected)){selected='';selectedInstance='';}
    if(activatedEntry&&!entries.some(e=>e.queueEntryId===activatedEntry)){activatedEntry='';activatedInstance='';}
    if(hoverEntry&&!entries.some(e=>e.queueEntryId===hoverEntry)){hoverEntry='';hoverInstance='';}
    const width=$('#collageViewport').clientWidth,height=$('#collageViewport').clientHeight;
    const resized=width!==fieldWidth||height!==fieldHeight;
    if(next!==signature||resized||!field){rects=wallLayout();field=ListeningEngine.spatialIndex(rects,320,0);fieldWidth=width;fieldHeight=height;worldBottom=field.height;}
    signature=next;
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
    const card=document.createElement('article');card.className='queue-poster';card.tabIndex=0;card.dataset.entry=e.queueEntryId;card.dataset.instance=instance;
    card.innerHTML='<div class="poster-art"><img alt="" draggable="false"/></div>'
      +'<div class="poster-copy"><small></small><h3></h3><p></p><div class="poster-details" hidden><p class="poster-lyric"></p>'
      +'<button type="button" data-poster-play>播放这首 ↗</button><button type="button" data-poster-lyrics>完整歌词</button></div></div>';
    const image=card.querySelector('img');
    card._focusArt={image,rect:null};
    image.addEventListener('load',coverLoaded);
    image.addEventListener('error',()=>{const entry=entries.find(e=>e.queueEntryId===card.dataset.entry);if(entry)image.src=RecordArt.artwork({...entry.track,coverUrl:''});});
    card.addEventListener('click',event=>{
      if(drag?.moved)return;
      const entry=entries.find(e=>e.queueEntryId===card.dataset.entry);if(!entry)return;
      if(event.target.closest('[data-poster-play]')) { playEntry(entry,card); return; }
      if(event.target.closest('[data-poster-lyrics]')) { if(entry.queueEntryId===playingEntryId){if(window.ListeningDesign)void ListeningDesign.go('lyrics');else{setView('single');setMode('lyrics');}}return; }
      if(event.shiftKey||sameInstance(entry.queueEntryId,card.dataset.instance,activatedEntry,activatedInstance))playEntry(entry,card);
      else commit(entry.queueEntryId,card.dataset.instance);
    });
    card.addEventListener('keydown',event=>{
      const direction=posterDirections[event.key];
      if(event.target===card&&direction){
        event.preventDefault();event.stopPropagation();
        stepPoster(card,...direction);
      } else if(event.key==='Enter'&&event.target===card){event.preventDefault();event.stopPropagation();releaseBlur();const entry=entryByKey.get(card.dataset.entry);if(event.shiftKey||sameInstance(card.dataset.entry,card.dataset.instance,activatedEntry,activatedInstance))playEntry(entry,card);else commit(card.dataset.entry,card.dataset.instance);}
      else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(query){clearTimeout(queryTimer);filter('');}else clearSelection();}
    });
    $('#collageWorld').append(card);nodes.set(instance,card);return card;
  }
  function playEntry(entry,card){
    if(!entry||entry.track.sourceUnavailable)return;
    const instanceId=card?.dataset.instance||'';
    const sameTrack=entry.track.id===current()?.id;
    const playingThis=sameTrack&&playingEntryId===entry.queueEntryId;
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
        const before=state.playQueue.length;
        state.playQueue=state.playQueue.filter(slot=>slot?.queueEntryId!==entry.queueEntryId);
        if(state.playQueue.length!==before)persistPlayQueue();
        selectTrack(entry.index,true,{startFromBeginning:sameTrack,queueEntryId:entry.queueEntryId});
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
    const rect=nearestPoster(entryId,wallCenter(),false);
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
    const mode=emptyWallMode(countWaiting(),0,query);
    const playing=mode==='gallery'&&Boolean(current());
    const stamp=mode+'|'+(playing?'1':'0');
    empty.hidden=false;
    if(empty.dataset.stamp!==stamp){
      empty.dataset.stamp=stamp;empty.dataset.empty=mode;
      const searching=mode==='search';
      empty.querySelector('strong').textContent=searching?'没有匹配的唱片':'队列还没有唱片';
      empty.querySelector('.gallery-copy').textContent=searching?'试试歌曲、歌手或专辑名；Esc 清除筛选。':'从音乐库播放一首，或把下一首加进队列。封面会在这面墙上铺开。';
      const nowLine=empty.querySelector('.gallery-now');
      if(nowLine){nowLine.hidden=!playing;nowLine.textContent=playing?'正在听的这首还在播放栏里。':'';}
      const library=$('#collageEmptyAction'),queueButton=$('#collageEmptyQueue'),clearButton=$('#collageEmptyClear');
      if(library)library.hidden=searching;
      if(queueButton)queueButton.hidden=searching;
      if(clearButton)clearButton.hidden=!searching;
    }
    const status=$('#collageSearchStatus');if(status)status.textContent=query?`0 / ${unfilteredCount} 首`:`${unfilteredCount} 首 · 直接输入筛选`;
    $('#collageCount').textContent='当前歌曲与待播队列 · 0 项';
  }
  function renderWall() {
    if(view!=='collage'||!visible())return;
    if(!entries.length){
      for(const[key,node]of nodes){node.remove();nodes.delete(key);}
      blurPosters=[];invalidateBlur();
      headAnchor=null;
      paintHeadMark();
      paintEmptyWall();
      return;
    }
    const viewport=$('#collageViewport'),w=viewport.clientWidth,h=viewport.clientHeight,safe=wallSafe();
    const keep=new Set();
    let artChanged=false;
    if(!field)return;
    const wallVisible=entries.length===1?rects.map(r=>({...r,tile:'0:0'})):field.periodic({x:-camera.x-180,y:-camera.y-180,width:w+360,height:h+360});
    const axis=(safe.top+safe.bottom)/2,fromCenter=r=>Math.hypot(r.x+r.width/2+camera.x-w/2,r.y+r.height/2+camera.y-axis);
    wallVisible.sort((a,b)=>fromCenter(a)-fromCenter(b));
    const posters=wallVisible.slice(0,100);
    const anchor=posters.find(r=>entryFor(r).queueEntryId===playingEntryId&&r.x+r.width+camera.x>0&&r.x+camera.x<w
      &&r.y+r.height+camera.y>safe.top&&r.y+camera.y<safe.bottom);
    headAnchor=null;
    if(selected&&!(cameraTarget&&selectedInstance===activatedInstance)&&!wallVisible.some(r=>instanceFor(r)===selectedInstance)){const r=wallVisible.find(r=>entryFor(r).queueEntryId===selected);selectedInstance=r?instanceFor(r):'';}
    if(hoverEntry&&!wallVisible.some(r=>instanceFor(r)===hoverInstance)){const r=wallVisible.find(r=>entryFor(r).queueEntryId===hoverEntry);hoverInstance=r?instanceFor(r):'';if(!hoverInstance)hoverEntry='';}
    posters.forEach(r=>{
      const e=entryFor(r),instance=instanceFor(r);keep.add(instance);const card=nodes.get(instance)||makePoster(e,instance);card._wallRect=r;
      const centered=r===anchor;
      if(centered)headAnchor=card;
      const geometry=[r.x,r.y,r.width,r.height].join('|'),changed=card.dataset.geometry&&card.dataset.geometry!==geometry;const old=card._previousRect;
      if(!old||changed){
        artChanged=true;card._focusArt.rect=r;card.dataset.geometry=geometry;card._previousRect={...r};
        Object.assign(card.style,{left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'});
      }
      const lift=ListeningEngine.posterLift(r,{width:w,height:entries.length===1?safe.bottom-safe.top+36:h});if(card._lift!==lift){card._lift=lift;card.style.setProperty('--poster-lift',lift);}
      if(changed&&old&&motionAllowed()&&!drag){
        card._layoutMotion?.cancel();
        card._layoutMotion=card.animate([{transform:`translate(${old.x-r.x}px,${old.y-r.y}px) scale(${old.width/r.width},${old.height/r.height})`},{transform:'none'}],
          {duration:340,easing:'cubic-bezier(.2,.8,.2,1)'});
      }
      const previewing=Boolean(hoverInstance)&&instance===hoverInstance&&e.queueEntryId===hoverEntry;
      const expanded=previewing||(!hoverInstance&&instance===selectedInstance&&e.queueEntryId===selected);
      const playingThis=e.queueEntryId===playingEntryId;
      const content=JSON.stringify([e.trackId,e.queueEntryId,e.track.title,e.track.artist,e.track.coverUrl,e.track.sourceUnavailable,e.position,expanded,playingThis,centered,playingThis&&audio.paused]);
      if(card._content===content)return;card._content=content;
      card.classList.toggle('expanded',expanded);card.classList.toggle('current',playingThis);
      const playState=audio.paused?'已暂停':'正在播放';
      card.setAttribute('aria-label',`${e.track.title}，${e.track.artist}，${playingThis?playState:'队列第'+(e.position+1)+'项'}`);
      card.setAttribute('aria-expanded',String(expanded));
      if(centered)card.setAttribute('aria-current','true');else card.removeAttribute('aria-current');
      const art=card.querySelector('.poster-art');
      const artKey=e.track.id+':'+(e.track.coverUrl||'');
      if(art.dataset.cover!==artKey){artChanged=true;art.dataset.cover=artKey;card._focusArt.image.src=RecordArt.artwork(e.track);}
      card.querySelector('.poster-copy > small').textContent=playingThis?'● '+playState:String(e.position+1).padStart(2,'0')+' · 队列';
      card.querySelector('h3').textContent=e.track.title;card.querySelector('.poster-copy > p').textContent=e.track.artist;
      card.querySelector('.poster-details').hidden=!expanded;
      card.querySelector('[data-poster-lyrics]').hidden=!playingThis;
      card.querySelector('[data-poster-play]').disabled=Boolean(e.track.sourceUnavailable);
      card.querySelector('[data-poster-play]').textContent=playingThis?(audio.paused?'继续播放 ↗':'暂停播放'):'播放这首 ↗';
    });
    for(const[key,n]of nodes)if(!keep.has(key)){artChanged=true;n.remove();nodes.delete(key);}
    if(artChanged){blurPosters=Array.from(nodes.values(),node=>node._focusArt);invalidateBlur();}
    $('#collageWorld').style.transform=`translate3d(${camera.x}px,${camera.y}px,0)`;
    placeBlur();
    paintHeadMark();
    $('#collageEmpty').hidden=true;
    const status=$('#collageSearchStatus');if(status)status.textContent=query?`${entries.length} / ${unfilteredCount} 首`:`${unfilteredCount} 首 · 直接输入筛选`;
    $('#collageCount').textContent=`当前歌曲与待播队列 · ${entries.length} 项`;
    updatePosterLyric();
  }
  function paintHeadMark(){
    const mark=$('#collageNowMark'),rect=headAnchor?._wallRect;
    const motion=headAnchor?._layoutMotion;
    const moving=motion?.playState==='running'||motion?.pending;
    mark.hidden=!rect||entries.length<2||moving||headAnchor.matches('.expanded,:focus-visible');
    if(mark.hidden){
      if(moving&&headMarkMotion!==motion){
        headMarkMotion=motion;
        const finish=()=>{if(headMarkMotion===motion){headMarkMotion=null;paintHeadMark();}};
        motion.finished.then(finish,finish);
      }
      return;
    }
    const geometry=[rect.x+4,rect.y+rect.height-4,rect.width-8].join('|');
    if(mark.dataset.geometry!==geometry){
      mark.dataset.geometry=geometry;
      Object.assign(mark.style,{left:rect.x+4+'px',top:rect.y+rect.height-4+'px',width:rect.width-8+'px'});
    }
    const status=audio.paused?'已暂停':'正在播放',title=current()?.title||'';
    if(mark.firstElementChild.textContent!==status)mark.firstElementChild.textContent=status;
    if(mark.lastElementChild.textContent!==title)mark.lastElementChild.textContent=title;
  }
  const posterDirections=Object.freeze({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]});
  function wallCenter(){
    const v=$('#collageViewport'),safe=wallSafe();
    return {x:v.clientWidth/2,y:(safe.top+safe.bottom)/2};
  }
  function nearestPoster(id,center,allowFill=true){
    const index=entries.findIndex(e=>e.queueEntryId===id);
    if(index<0||!field)return null;
    const rect=rects[index];
    if(entries.length===1)return rect;
    let nearest=null,distance=Infinity;
    for(let i=index;i<rects.length;i+=entries.length){
      const candidate=rects[i];
      const dx=candidate.x+candidate.width/2+camera.x-center.x,dy=candidate.y+candidate.height/2+camera.y-center.y;
      const tileX=Math.round(-dx/field.width),tileY=Math.round(-dy/field.height);
      const x=tileX*field.width,y=tileY*field.height,nextDistance=Math.hypot(dx+x,dy+y);
      if(nextDistance<distance){nearest={...candidate,x:candidate.x+x,y:candidate.y+y,tile:tileX+':'+tileY};distance=nextDistance;}
      if(!allowFill)break;
    }
    return nearest;
  }
  function focusEntry(id,immediate=false,allowFill=true){
    const center=wallCenter(),rect=nearestPoster(id,center,allowFill);
    if(!rect)return;
    framedEntry=id;
    blockHover();hoverEntry=hoverInstance='';releaseBlur();
    const point={x:center.x-rect.x-rect.width/2,y:center.y-rect.y-rect.height/2};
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
    if(query)filter('');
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
  function stepPoster(card,dx,dy){
    const origin=card._wallRect;
    if(entries.length<2||!origin||!field)return;
    const x=origin.x+origin.width*(.5+dx),y=origin.y+origin.height*(.5+dy);
    const rect=field.periodic({x,y,width:1,height:1})[0];
    if(!rect)return;
    suspendFollow();
    blockHover();hoverEntry=hoverInstance='';releaseBlur();
    const safe=wallSafe(),left=rect.x+camera.x,top=rect.y+camera.y;
    const point={x:camera.x+revealShift(left,left+rect.width,16,fieldWidth-16),
      y:camera.y+revealShift(top,top+rect.height,safe.top,safe.bottom)};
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
    const text=live?(line?.text||'暂无同步歌词'):entry?.track.album||'浏览此歌曲，当前播放继续';
    const lyric=card.querySelector('.poster-lyric');
    if(lyric.dataset.lyricText!==text){lyric.dataset.lyricText=text;lyric.textContent=text;delete lyric.dataset.effectStamp;}
  }
  function setView(next) {
    setFocusHidden(false);
    needleFrame=null;
    cancelNeedle();
    RecordRoom.leave();
    view=next==='collage'?'collage':'single';document.body.dataset.playbackView=view;
    syncAtmosphere();
    blockHover();if(view!=='collage')stopPan();
    $('#collageViewport').hidden=view!=='collage';$('#collageSearchBar').hidden=view!=='collage';$('#collageTools').hidden=view!=='collage';
    $('#collageHeading').hidden=view!=='collage';
    document.body.classList.remove('active');document.body.removeAttribute('aria-pressed');
    document.querySelectorAll('button[data-playback-view]').forEach(b=>{b.classList.toggle('active',b.dataset.playbackView===view);b.setAttribute('aria-pressed',String(b.dataset.playbackView===view));});
    if(view==='collage'){toggleLyricStage(false);refresh();}
    else if(mode==='lyrics')toggleLyricStage(true);
    window.setMode(view==='collage'||mode!=='standard'?'immersive':'lite');
    $('#vinylRoom').hidden=mode!=='vinyl'||view!=='single';refresh();
    window.RoomExperience?.sync();
  }
  function setMode(next) {
    setFocusHidden(false);
    needleFrame=null;
    cancelNeedle();
    RecordRoom.leave();
    const changed=mode!==next;
    mode=['standard','immersive','lyrics','stage','vinyl'].includes(next)?next:'standard';
    document.body.dataset.singleMode=mode;
    localStorage.setItem('ripple-single-mode',mode);
    window.setMode(mode==='standard'?'lite':'immersive');
    toggleLyricStage(mode==='lyrics'&&view==='single');$('#vinylRoom').hidden=mode!=='vinyl'||view!=='single';
    refresh();
    window.RoomExperience?.sync();
    // The shared artwork path already owns feedback during a space change.
    if(changed&&!window.UiMotion?.transitioning()){
      const origin=document.querySelector(`[data-single-choice="${mode}"]`)||$('#coverWrap');
      requestAnimationFrame(()=>window.ParticleMotes?.burstAt(origin?.getClientRects().length?origin:document.querySelector('.room-toolbar'),'mode'));
    }
  }
  function setStyle(value){style=['reading','poetry','performance','compact','centered','manuscript','fan','editorial','parallel','folio','cascade','echo'].includes(value)?value:'reading';document.body.dataset.lyricStyle=style;localStorage.setItem('ripple-lyric-style',style);}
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
      $('#stylus').setAttribute('aria-disabled',String(!d));
      const needleTime=$('#needleTime');
      needleTime.parentElement.dataset.preview=String(preview!==null&&!!d);
      needleTime.textContent=d?`${preview!==null?'预览':'播放'} ${formatTime(p*d)} / ${formatTime(d)}`:'载入歌曲后可拖动唱针';
      $('#stylus').setAttribute('aria-valuenow',String(Math.round(p*100)));$('#stylus').setAttribute('aria-valuetext',d?formatTime(p*d)+' / '+formatTime(d):'尚无有效时长');
      $('#spinningRecord').style.animationPlayState=!audio.paused&&preview===null&&!state.comfortMotion?'running':'paused';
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
    const collage=document.createElement('section');collage.id='collageViewport';collage.hidden=true;collage.setAttribute('aria-label','当前播放队列拼贴');
    collage.innerHTML='<div id="collageWorld"><canvas id="collageCenterBlur" aria-hidden="true" hidden></canvas>'
      +'<div id="collageNowMark" aria-hidden="true" hidden><small></small><strong></strong></div></div>'
      +'<div id="collageEmpty" hidden data-empty="gallery"><div class="gallery-wait" aria-hidden="true"><span class="gallery-sleeve"></span><span class="gallery-sleeve"></span><span class="gallery-sleeve"></span></div><div class="gallery-invite" role="status"><small>THE RECORD WALL</small><strong>队列还没有唱片</strong><p class="gallery-copy">从音乐库播放一首，或把下一首加进队列。封面会在这面墙上铺开。</p><p class="gallery-now" hidden>正在听的这首还在播放栏里。</p><div class="gallery-actions"><button type="button" id="collageEmptyAction">去音乐库</button><button type="button" id="collageEmptyQueue">管理队列</button><button type="button" id="collageEmptyClear" hidden>清除筛选</button></div></div></div>';
    $('#playerView').append(collage);
    $('#collageEmptyAction').onclick=()=>switchView('library');
    $('#collageEmptyQueue').onclick=()=>openPlayQueue();
    $('#collageEmptyClear').onclick=()=>{clearTimeout(queryTimer);const input=$('#collageSearch');if(input)input.value='';filter('');input?.focus();};
    const blurMaterialObserver=new MutationObserver(syncBlurMaterial);
    blurMaterialObserver.observe(document.body,{attributes:true,attributeFilter:['data-glass-budget']});
    blurMaterialObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    const search=document.createElement('div');search.id='collageSearchBar';search.hidden=true;search.innerHTML='<label for="collageSearch" aria-label="筛选队列">⌕</label><input id="collageSearch" type="search" autocomplete="off" placeholder="找一首歌、歌手或专辑…" aria-label="筛选当前队列"><span id="collageSearchStatus" role="status"></span><button type="button" id="collageClearSearch" aria-label="清除筛选">×</button>';$('#playerView').append(search);
    const input=search.querySelector('input');input.addEventListener('compositionstart',()=>{queryComposing=true;clearTimeout(queryTimer);});input.addEventListener('compositionend',()=>{queryComposing=false;clearTimeout(queryTimer);queryTimer=setTimeout(()=>filter(input.value),100);});input.addEventListener('input',()=>{clearTimeout(queryTimer);if(!queryComposing)queryTimer=setTimeout(()=>filter(input.value),100);});
    $('#collageClearSearch').onclick=()=>{clearTimeout(queryTimer);input.value='';filter('');input.focus();};
    input.addEventListener('keydown',e=>{if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();clearTimeout(queryTimer);input.value='';filter('');input.blur();}else if(e.key==='Enter'||e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();clearTimeout(queryTimer);filter(input.value);const first=entries[0];if(first){focusEntry(first.queueEntryId,true);const card=[...nodes.values()].find(n=>n.dataset.entry===first.queueEntryId);if(card){select(first.queueEntryId,card.dataset.instance);card.focus({preventScroll:true});}}}});
    const heading=document.createElement('div');heading.id='collageHeading';heading.hidden=true;heading.innerHTML='<small>QUEUE COLLAGE</small><h2>接下来，听什么。</h2>';$('#playerView').append(heading);
    const tools=document.createElement('div');tools.id='collageTools';tools.hidden=true;
    tools.innerHTML='<small id="collageCount"></small><button type="button" id="collageFocus" aria-label="回到正在播放" aria-describedby="collageFollowState">回到正在播放<span id="collageFollowState"></span></button>'
      +'<label><input type="checkbox" id="collageFollow">切歌自动聚焦</label>'
      +'<button type="button" id="collageManage">管理队列</button>';
    $('#playerView').append(tools);
    $('#collageFocus').addEventListener('click',()=>{followSuspended=false;focusCurrent();});
    $('#collageManage').addEventListener('click',()=>openPlayQueue());
    $('#collageFollow').checked=autoFollow;
    $('#collageFollow').addEventListener('change',e=>{
      autoFollow=e.target.checked;followSuspended=false;framedEntry='';
      localStorage.setItem('ripple-collage-follow',autoFollow?'1':'0');
      syncFollowControl();
    });
    const behavior=document.createElement('select');behavior.id='collageOutcome';behavior.setAttribute('aria-label','从拼贴播放后');
    behavior.innerHTML='<option value="stay">留在拼贴</option><option value="standard">进入标准播放</option><option value="immersive">进入沉浸</option><option value="stage">进入歌词舞台</option><option value="lyrics">进入歌词阅读</option><option value="vinyl">进入唱片室</option>';
    behavior.value=outcome;behavior.addEventListener('change',()=>{outcome=behavior.value;localStorage.setItem('ripple-collage-outcome',outcome);});tools.prepend(behavior);
    let suppressDragClick=false;
    collage.addEventListener('focusin',e=>{
      keyboardCard=e.target.matches(':focus-visible')?e.target.closest('.queue-poster'):null;
      placeBlur();paintHeadMark();
    });
    collage.addEventListener('focusout',e=>{
      if(keyboardCard&&!keyboardCard.contains(e.relatedTarget)){keyboardCard=null;placeBlur();}
      queueMicrotask(paintHeadMark);
    });
    collage.addEventListener('pointerenter',e=>{
      if(e.isPrimary&&e.pointerType!=='touch')queueWallPointer(e);
    });
    collage.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      suppressDragClick=false;
      if(e.pointerType!=='touch')queueWallPointer(e);
      if(e.target.closest('button,input'))return;
      blockHover();cameraTarget=null;velocity={x:0,y:0};
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,cx:camera.x,cy:camera.y,lastX:e.clientX,lastY:e.clientY,lastTime:performance.now(),moved:false};
    });
    collage.addEventListener('pointermove',e=>{
      if(!e.isPrimary||drag&&drag.id!==e.pointerId)return;
      if(!drag){if(e.pointerType!=='touch')queueWallPointer(e,true);return;}
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!drag.moved&&Math.hypot(dx,dy)<=6){if(e.pointerType!=='touch')queueWallPointer(e);return;}
      if(!drag.moved){drag.moved=true;suspendFollow();collage.setPointerCapture(e.pointerId);}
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
    const room=document.createElement('section');room.id='vinylRoom';room.hidden=true;
    $('#playerView').append(room);RecordRoom.init(room);
    const handle=$('#stylus'),svg=$('#turntable');let needleId=null;
    cancelNeedle=()=>{const prior=needleId;needleId=null;preview=null;if(prior!==null&&handle.hasPointerCapture(prior))handle.releasePointerCapture(prior);window.RecordPlayer3D?.dragState(false);};
    const position=e=>{let next=window.RecordPlayer3D?.ready?window.RecordPlayer3D.progressAtScreen(e.clientX,e.clientY):null;if(next===null||next===undefined){const matrix=svg.getScreenCTM();if(!matrix)return;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());next=RecordGeometry.progressForPoint(p.x,p.y);}if(!Number.isFinite(next))return;preview=Math.max(0,Math.min(1,next));frame();};
    handle.addEventListener('pointerdown',e=>{if(e.button!==0||!duration()||!visible()||handle.getAttribute('aria-disabled')==='true'||needleId!==null)return;e.preventDefault();e.stopPropagation();handle.focus({preventScroll:true});needleId=e.pointerId;handle.setPointerCapture(needleId);window.RecordPlayer3D?.dragState(true);position(e);});
    handle.addEventListener('pointermove',e=>{if(e.pointerId===needleId)position(e);});
    handle.addEventListener('pointerup',e=>{if(e.pointerId!==needleId)return;const target=preview===null?null:preview*duration();cancelNeedle();if(target!==null)seek(target);else frame();});
    handle.addEventListener('pointercancel',()=>{cancelNeedle();frame();});
    handle.addEventListener('lostpointercapture',()=>{if(needleId!==null){cancelNeedle();frame();}});
    handle.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancelNeedle();frame();}else if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();e.stopPropagation();cancelNeedle();seek(e.key==='Home'?0:e.key==='End'?duration():clock()+(e.key==='ArrowRight'?5:-5));}});
    // Reuse real playback and queue changes. No second media element is made.
    const originalSelect=selectTrack;selectTrack=function(...args){const prior=current();if(state.tracks[args[0]]?.id!==prior?.id)cancelNeedle();const result=originalSelect(...args);if(current()?.id!==prior?.id){RecordRoom.animateSelection(prior,current(),window.__rippleLoadingRecord);}refresh();return result;};
    const originalQueue=persistPlayQueue;persistPlayQueue=function(resetHistory,consumedId){
      const result=originalQueue(resetHistory,consumedId);
      if(consumedId&&view==='collage'&&!holdWall){
        // Playback selects synchronously after consuming a slot. Avoid a wall
        // projection in which that slot belongs to neither the queue nor the head.
        const generation=state.trackSelectionGeneration;
        queueMicrotask(()=>{if(generation===state.trackSelectionGeneration)refresh();});
      }else refresh();
      return result;
    };
    audio.addEventListener('play',()=>{renderWall();if(!raf)raf=requestAnimationFrame(tick);});
    audio.addEventListener('pause',renderWall);
    for(const event of ['pause','seeked','loadedmetadata','timeupdate'])audio.addEventListener(event,frame);
    document.addEventListener('visibilitychange',()=>{if(document.hidden){syncAtmosphere();cancelNeedle();cancelAnimationFrame(raf);raf=0;stopPan();drag=null;blockHover();}else refresh();});
    collage.addEventListener('wheel',e=>{e.preventDefault();suspendFollow();blockHover();const base=cameraTarget||camera,unit=e.deltaMode===1?16:e.deltaMode===2?collage.clientHeight:1;panTo({x:base.x-e.deltaX*unit,y:base.y-e.deltaY*unit});queueWallPointer(e);},{passive:false});
    const resize=new ResizeObserver(()=>{needleFrame=null;refresh();frame();});
    resize.observe($('#playerView'));
    resize.observe(collage);
    const originalView=switchView;switchView=function(...args){if(args[0]!=='player'){cancelNeedle();RecordRoom.leave();}const result=originalView(...args);refresh();return result;};
    setStyle(style);setMode(mode);setView('single');window.RoomExperience?.init();
  }
  window.MusicSpace={init,refresh,setView,setMode,setStyle,filter,find,setAtmosphere,focusCurrent,clearSelection,seek,clock,frame,positionNeedle,identifyQueue,instanceIdFor,sameInstance,emptyWallMode,
    get view(){return view;},get mode(){return mode;},get style(){return style;},
    inspect:()=>({view,mode,style,entries:entries.length,identity:entries.map(e=>({trackId:e.trackId,queueEntryId:e.queueEntryId})),playingEntryId,atmosphere:{...atmosphere},blurFocus:blurFocus?{...blurFocus}:null,blurTarget:blurTarget?{...blurTarget}:null,blurRaf:Number(Boolean(blurRequest)),blurImage:blurImage?.inspect()||null,query,unfilteredCount,nodes:nodes.size,camera:{...camera},selected,selectedInstance,activatedEntry,activatedInstance,hoverEntry,hoverInstance,preview,raf,wallRaf:Number(Boolean(wallFrame)),hoverKey,autoFollow,followSuspended,lastAction,period:field?{width:field.width,height:field.height,buckets:field.buckets}:null})};
})();

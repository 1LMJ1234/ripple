(() => {
  'use strict';
  let view='single', mode=localStorage.getItem('ripple-single-mode') || 'standard', style=localStorage.getItem('ripple-lyric-style') || 'reading';
  let entries=[],rects=[],selected='',selectedInstance='',activatedEntry='',activatedInstance='',camera={x:32,y:32},drag=null,preview=null,raf=0,signature='',lastAction=null,cancelNeedle=()=>{};
  let autoFollow=localStorage.getItem('ripple-collage-follow')!=='0', followSuspended=false, initialized=false;
  const nodes=new Map();
  let playingEntryId='', nowPoster={trackId:'',queueEntryId:''}, holdWall=false;
  // trackId is the song. queueEntryId belongs to one queue slot and is never
  // derived from trackId. instanceId is only a wall copy of that slot.
  function nowPosterId(trackId){
    if(nowPoster.trackId!==trackId||!nowPoster.queueEntryId)nowPoster={trackId,queueEntryId:'entry-'+crypto.randomUUID()};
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
  let hoverTimer=0, outcome=(localStorage.getItem('ripple-collage-outcome')==='single'?'immersive':localStorage.getItem('ripple-collage-outcome'))||'stay',wallRaf=0,wallPaint={x:Infinity,y:Infinity},pointer=null,hoverKey='',hoverBlocked=null;
  let cameraTarget=null,velocity={x:0,y:0},lastPan=0,worldBottom=0,field=null,fieldWidth=0,fieldHeight=0,needleFrame=null,needleFrameAt=0;
  const entryByKey=new Map();
  let atmosphere={mode:'off',strength:16,spread:60};
  try{const saved=JSON.parse(localStorage.getItem('ripple-collage-atmosphere-v1')||'{}');atmosphere={mode:saved?.mode==='center'?'center':'off',strength:[8,16,24].includes(saved?.strength)?saved.strength:16,spread:[40,60,80].includes(saved?.spread)?saved.spread:60};}catch{}
  let atmosphereStamp='',blurSize={width:0,height:0},blurFocus=null,blurTarget=null,blurRaf=0,blurTime=0,blurCamera={...camera},blurFollows=false,blurPaint='',blurTransform='',blurPointer=null;
  function stopBlur(){cancelAnimationFrame(blurRaf);blurRaf=0;blurTime=0;}
  function paintBlur(){
    const layer=$('#collageCenterBlur');if(!layer||layer.hidden||!blurFocus)return;
    // Counter the wall camera so its covers move under one viewport-sized sampler.
    const transform=`translate3d(${-camera.x}px,${-camera.y}px,0)`;
    if(blurTransform!==transform){blurTransform=transform;layer.style.transform=transform;}
    const stamp=[blurFocus.x,blurFocus.y,blurFocus.radius].map(v=>v.toFixed(1)).join('|');
    if(stamp===blurPaint)return;blurPaint=stamp;
    layer.style.setProperty('--collage-focus-x',blurFocus.x.toFixed(1)+'px');
    layer.style.setProperty('--collage-focus-y',blurFocus.y.toFixed(1)+'px');
    layer.style.setProperty('--collage-focus-radius',blurFocus.radius.toFixed(1)+'px');
  }
  function blurFrame(now){
    blurRaf=0;if(!visible()||view!=='collage'||atmosphere.mode!=='center'){stopBlur();return;}
    if(blurPointer){placeBlur();return;}
    const dt=Math.min(40,now-(blurTime||now-16));blurTime=now;
    const a=motionAllowed()?1-Math.exp(-dt/110):1;
    for(const key of ['x','y','radius'])blurFocus[key]+=(blurTarget[key]-blurFocus[key])*a;
    const remaining=Math.max(...['x','y','radius'].map(key=>Math.abs(blurTarget[key]-blurFocus[key])));
    if(remaining<.12)blurFocus={...blurTarget};
    paintBlur();if(remaining>=.12)blurRaf=requestAnimationFrame(blurFrame);else blurTime=0;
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
    const card=nodes.get(selectedInstance),r=card?._wallRect;
    const follows=Boolean(selected&&r&&card.dataset.entry===selected);
    if(blurFocus&&follows&&blurFollows){blurFocus.x+=camera.x-blurCamera.x;blurFocus.y+=camera.y-blurCamera.y;}
    blurCamera={...camera};blurFollows=follows;
    blurTarget={x:follows?r.x+r.width/2+camera.x:w/2,y:follows?r.y+r.height/2+camera.y:h/2,radius};
    if(!blurFocus||!motionAllowed())blurFocus={...blurTarget};
    paintBlur();
    if(!blurRaf&&visible()&&Math.max(...['x','y','radius'].map(key=>Math.abs(blurTarget[key]-blurFocus[key])))>=.12)blurRaf=requestAnimationFrame(blurFrame);
  }
  function followBlur(e,viewport){
    if(atmosphere.mode!=='center'||!visible())return;
    const box=viewport.getBoundingClientRect();
    blurPointer={x:e.clientX-box.left,y:e.clientY-box.top};
    if(!blurRaf&&!wallRaf)blurRaf=requestAnimationFrame(blurFrame);
  }
  function releaseBlur(){
    if(!blurPointer)return;
    blurPointer=null;stopBlur();placeBlur();
  }
  function syncAtmosphere(w,h){
    const layer=$('#collageCenterBlur'),viewport=$('#collageViewport');if(!layer||!viewport)return;
    w??=viewport.clientWidth;h??=viewport.clientHeight;
    const enabled=visible()&&view==='collage'&&atmosphere.mode==='center'&&w>0&&h>0;
    const stamp=[enabled,atmosphere.mode,atmosphere.strength,atmosphere.spread,w,h].join('|');if(stamp===atmosphereStamp)return;atmosphereStamp=stamp;
    layer.hidden=!enabled;viewport.dataset.blur=atmosphere.mode;
    if(layer.hidden){stopBlur();blurPointer=null;blurFocus=null;blurTarget=null;blurFollows=false;blurPaint='';return;}
    layer.style.setProperty('--collage-blur-strength',atmosphere.strength+'px');
    blurSize={width:w,height:h};layer.style.width=w+'px';layer.style.height=h+'px';placeBlur();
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
    blockHover();cancelAnimationFrame(wallRaf);wallRaf=0;cameraTarget=null;velocity={x:0,y:0};
    if(!query&&next)queryHome={camera:{...camera},selected,selectedInstance,activatedEntry,activatedInstance};
    query=next;selected='';selectedInstance='';activatedEntry='';activatedInstance='';signature=null;refresh();
    if(!query&&queryHome){camera={...queryHome.camera};selected=queryHome.selected;selectedInstance=queryHome.selectedInstance;activatedEntry=queryHome.activatedEntry;activatedInstance=queryHome.activatedInstance;queryHome=null;renderWall();}
    else if(entries.length)focusEntry(entries[0].queueEntryId,true);
    const input=$('#collageSearch');if(input&&input.value!==value)input.value=value;
  }
  function find(value=''){const input=$('#collageSearch');if(!input)return;input.focus();if(value){input.value+=value;clearTimeout(queryTimer);queryTimer=setTimeout(()=>filter(input.value),100);}}
  // Hover is an overlay on a fixed field: its geometry cannot move the pointer onto a neighbour.
  const wallSafe=()=>{const v=$('#collageViewport');return {top:100,bottom:Math.max(220,(v?.clientHeight||720)-((v?.clientWidth||1440)<=1000?240:210))};};
  const wallLayout=()=>{const width=$('#collageViewport')?.clientWidth||1440,rectangles=ListeningEngine.wallLayout(entries.length,width,true);if(entries.length===1){const safe=wallSafe(),size=Math.min(480,width*.7,(safe.bottom-safe.top)/1.42);rectangles[0].width=size;rectangles[0].height=size;}return rectangles;};
  const entryFor=r=>entries[r.index%entries.length];
  const instanceFor=r=>instanceIdFor(entryFor(r).queueEntryId,r.tile,r.index>=entries.length?r.index:null);
  function moveWall(){
    const world=$('#collageWorld');world.style.transform=`translate3d(${camera.x}px,${camera.y}px,0)`;
    placeBlur();
    if(Math.hypot(camera.x-wallPaint.x,camera.y-wallPaint.y)>64){wallPaint={...camera};renderWall();}
  }
  function panFrame(now){
    wallRaf=0;if(!visible()||view!=='collage'){cameraTarget=null;velocity={x:0,y:0};return;}
    const dt=Math.min(32,now-(lastPan||now-16));lastPan=now;
    if(cameraTarget){const a=drag?.moved?1:1-Math.exp(-dt/70);camera.x+=(cameraTarget.x-camera.x)*a;camera.y+=(cameraTarget.y-camera.y)*a;if(Math.hypot(cameraTarget.x-camera.x,cameraTarget.y-camera.y)<.35){camera={...cameraTarget};cameraTarget=null;}}
    else if(!drag&&Math.hypot(velocity.x,velocity.y)>.15){camera.x+=velocity.x*dt/16;camera.y+=velocity.y*dt/16;const decay=Math.exp(-dt/125);velocity.x*=decay;velocity.y*=decay;}
    moveWall();
    if(cameraTarget||Math.hypot(velocity.x,velocity.y)>.15)wallRaf=requestAnimationFrame(panFrame);else{renderWall();lastPan=0;}
  }
  function panTo(point,immediate=false){cameraTarget=point;velocity={x:0,y:0};if(immediate||!motionAllowed()){camera={...point};cameraTarget=null;moveWall();renderWall();}else if(!wallRaf)wallRaf=requestAnimationFrame(panFrame);}
  function blockHover(){clearTimeout(hoverTimer);hoverKey='';hoverBlocked=pointer?{...pointer}:null;}
  function hoverAt(e){
    const p={x:e.clientX,y:e.clientY};if(pointer&&Math.hypot(p.x-pointer.x,p.y-pointer.y)<2)return;pointer=p;
    if(drag||hoverBlocked&&Math.hypot(p.x-hoverBlocked.x,p.y-hoverBlocked.y)<24)return;hoverBlocked=null;
    const box=$('#collageViewport').getBoundingClientRect(),x=p.x-box.x-camera.x,y=p.y-box.y-camera.y,r=[...nodes.values()].filter(n=>n.classList.contains('expanded')&&n.dataset.instance===selectedInstance).map(n=>n._wallRect).find(q=>x>=q.x-q.width*.21-16&&x<=q.x+q.width*1.21+16&&y>=q.y-q.height*.21-16&&y<=q.y+q.height*1.21+16);
    if(r){clearTimeout(hoverTimer);hoverKey='';return;}
    const hit=[...nodes.values()].find(n=>{const q=n._wallRect;return q&&x>=q.x&&x<=q.x+q.width&&y>=q.y&&y<=q.y+q.height;})?.dataset.instance;
    if(hit===hoverKey)return;clearTimeout(hoverTimer);hoverKey=hit||'';if(hit)hoverTimer=setTimeout(()=>{if(!drag&&hoverKey===hit&&view==='collage')previewInstance(nodes.get(hit)?.dataset.entry,hit);},140);
  }
  const current=()=>state.tracks[state.current];
  function mediaFlags(){
    const engine=state.playbackEngine, buffered=engine?.bufferState;
    const playing=Boolean(current()&&!audio.paused&&!audio.ended);
    const clockRunning=playing&&(buffered
      ? !buffered.paused&&engine.context?.state==='running'
      : !audio.seeking&&audio.readyState>=HTMLMediaElement.HAVE_FUTURE_DATA);
    const rate=Number(audio.playbackRate)>0?Number(audio.playbackRate):1;
    return {engine,buffered,playing,clockRunning,rate};
  }
  function sampleMediaClock(now=Date.now()){
    if(!window.PlaybackClock)return null;
    const flags=mediaFlags();
    const position=typeof flags.engine?.clock==='function'?flags.engine.clock():0;
    const duration=flags.buffered?.buffer?.duration||(Number.isFinite(audio.duration)?audio.duration:Number(current()?.duration)||0);
    return PlaybackClock.publish({position,rate:flags.rate,playing:flags.playing,clockRunning:flags.clockRunning,duration,updatedAt:now});
  }
  function clock(now=Date.now()){
    if(!window.PlaybackClock)return state.playbackEngine?.clock?.()||0;
    const snap=PlaybackClock.current(), flags=mediaFlags();
    if(!snap||audio.seeking||now-snap.updatedAt>80||snap.playing!==flags.playing||snap.clockRunning!==flags.clockRunning||snap.rate!==flags.rate)sampleMediaClock(now);
    return PlaybackClock.project(now);
  }
  const duration=()=>state.playbackEngine?.bufferState?.buffer?.duration || (Number.isFinite(audio.duration)?audio.duration:0);
  function syncPlayingEntry(){
    const trackId=current()?.id||'';
    if(!trackId){playingEntryId='';return;}
    const bound=entries.find(e=>e.queueEntryId===playingEntryId);
    if(bound?.trackId===trackId)return;
    playingEntryId=nowPoster.trackId===trackId?nowPoster.queueEntryId:'';
  }
  function seek(seconds) { if(!duration())return false; audio.currentTime=Math.max(0,Math.min(duration(),seconds)); updateProgress(); updateLyricsDisplay(); frame(); return true; }
  function escape(s){return escapeHtml(String(s||''));}
  function projection() {
    const byId=new Map(state.tracks.map((t,i)=>[t.id,{track:t,index:i}]));
    const now=current();
    const slots=[];
    for(const item of state.playQueue){
      const trackId=typeof item==='string'?item:(typeof item?.trackId==='string'?item.trackId:'');
      const queueEntryId=item&&typeof item==='object'&&typeof item.queueEntryId==='string'?item.queueEntryId:'';
      if(trackId&&queueEntryId)slots.push({trackId,queueEntryId});
    }
    const headSlot=now&&slots.find(slot=>slot.queueEntryId===playingEntryId&&slot.trackId===now.id);
    const listed=[];
    if(now)listed.push(headSlot||{trackId:now.id,queueEntryId:nowPosterId(now.id)});
    for(const slot of slots)if(!headSlot||slot.queueEntryId!==headSlot.queueEntryId)listed.push(slot);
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
    const all=projection();unfilteredCount=all.length;const terms=normalize(query).split(/\s+/u).filter(Boolean);
    entries=terms.length?all.filter(e=>{const text=normalize([e.track.title,e.track.artist,e.track.album].join(' '));return terms.every(term=>text.includes(term));}):all;
    entryByKey.clear();entries.forEach(e=>entryByKey.set(e.queueEntryId,e));
    syncPlayingEntry();
    const next=entries.map(e=>e.queueEntryId+':'+e.track.title+':'+e.track.coverUrl).join('|');
    if(!entries.some(e=>e.queueEntryId===selected)){selected='';selectedInstance='';}
    if(activatedEntry&&!entries.some(e=>e.queueEntryId===activatedEntry)){activatedEntry='';activatedInstance='';}
    const width=$('#collageViewport').clientWidth,height=$('#collageViewport').clientHeight;
    if(next!==signature||width!==fieldWidth||height!==fieldHeight||!field){rects=wallLayout();field=ListeningEngine.spatialIndex(rects,320,0);fieldWidth=width;fieldHeight=height;worldBottom=field.height;}
    if(next!==signature){signature=next;for(const [key,n]of nodes)if(!entryByKey.has(n.dataset.entry)){n.remove();nodes.delete(key);}}
    renderWall(); renderVinyl();window.RecordPlayer3D?.sync();
    syncAtmosphere(width,height);
    if(!raf && visible() && !audio.paused && (view==='collage'||mode==='vinyl'))raf=requestAnimationFrame(tick);
  }
  function makePoster(e,instance=e.queueEntryId) {
    const card=document.createElement('article');card.className='queue-poster';card.tabIndex=0;card.dataset.track=e.trackId||e.track?.id||'';card.dataset.entry=e.queueEntryId;card.dataset.instance=instance;
    card.innerHTML='<div class="poster-art"><img alt="" draggable="false"/></div><div class="poster-copy"><small></small><h3></h3><p></p><div class="poster-details" hidden><p class="poster-lyric"></p><button type="button" data-poster-play>播放这首 ↗</button><button type="button" data-poster-lyrics>完整歌词</button></div></div>';
    card.querySelector('img').addEventListener('error',()=>{const entry=entries.find(e=>e.queueEntryId===card.dataset.entry);if(entry)card.querySelector('img').src=RecordArt.artwork({...entry.track,coverUrl:''});});
    card.addEventListener('click',event=>{
      if(drag?.moved)return;
      const entry=entryByKey.get(card.dataset.entry);if(!entry)return;
      if(event.target.closest('[data-poster-play]')) { playEntry(entry,card); return; }
      if(event.target.closest('[data-poster-lyrics]')) { if(entry.queueEntryId===playingEntryId){if(window.ListeningDesign)void ListeningDesign.go('lyrics');else{setView('single');setMode('lyrics');}}return; }
      // Expand this visual instance first. A second activation on the same instance plays that queue entry.
      // Hover only previews, so it does not count as that first activation.
      if(sameInstance(entry.queueEntryId,card.dataset.instance,activatedEntry,activatedInstance))playEntry(entry,card);
      else commit(entry.queueEntryId,card.dataset.instance);
    });
    card.addEventListener('keydown',event=>{
      const at=entries.findIndex(e=>e.queueEntryId===card.dataset.entry);
      if(['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(event.key)){
        event.preventDefault();event.stopPropagation();const r=rects[at],horizontal=event.key==='ArrowRight'||event.key==='ArrowLeft',sign=['ArrowRight','ArrowDown'].includes(event.key)?1:-1;
        const candidates=rects.map((q,i)=>({i,dx:q.x+q.width/2-r.x-r.width/2,dy:q.y+q.height/2-r.y-r.height/2})).filter(q=>(horizontal?q.dx:q.dy)*sign>10).sort((a,b)=>(Math.abs(horizontal?a.dx:a.dy)+Math.abs(horizontal?a.dy:a.dx)*2)-(Math.abs(horizontal?b.dx:b.dy)+Math.abs(horizontal?b.dy:b.dx)*2));
        const hit=candidates[0]; if(hit&&rects[hit.i]){const target=entries[hit.i%entries.length];selected=target.queueEntryId;selectedInstance=instanceFor({...rects[hit.i],index:hit.i,tile:rects[hit.i].tile||'0:0'});activatedEntry=selected;activatedInstance=selectedInstance;refresh();focusEntry(target.queueEntryId);nodes.get(selectedInstance)?.focus({preventScroll:true});}
      } else if(event.key==='Enter'&&event.target===card){event.preventDefault();event.stopPropagation();releaseBlur();if(event.shiftKey||sameInstance(card.dataset.entry,card.dataset.instance,activatedEntry,activatedInstance))playEntry(entryByKey.get(card.dataset.entry),card);else commit(card.dataset.entry,card.dataset.instance);}
      else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(query){clearTimeout(queryTimer);filter('');}else clearSelection();}
    });
    $('#collageWorld').append(card);nodes.set(instance,card);return card;
  }
  function playEntry(entry,card){
    if(!entry||entry.track.sourceUnavailable)return;
    const instanceId=card?.dataset.instance||'';
    const previousPlaying=playingEntryId;
    lastAction={action:'play',trackId:entry.trackId,queueEntryId:entry.queueEntryId,instanceId};
    blockHover();
    playingEntryId=entry.queueEntryId;
    const sameTrack=entry.track.id===current()?.id;
    const repeated=entries.filter(e=>e.trackId===entry.trackId).length>1;
    let keptPoster='';
    if(!sameTrack){
      // The slot leaves the queue, but this poster stays the playing head.
      // Refresh waits until the new song is current so the id is not replaced.
      nowPoster={trackId:entry.track.id,queueEntryId:entry.queueEntryId};
      keptPoster=entry.queueEntryId;
      holdWall=true;
      try{
        const before=state.playQueue.length;
        state.playQueue=state.playQueue.filter(slot=>slot?.queueEntryId!==entry.queueEntryId);
        if(state.playQueue.length!==before)persistPlayQueue();
        selectTrack(entry.index,true);
      }finally{holdWall=false;}
    }
    else if(!repeated||previousPlaying===entry.queueEntryId){
      const playing=audio.paused;setPlaybackIntent(playing);if(playing)void playAudio();else audio.pause();
    }else if(audio.paused){setPlaybackIntent(true);void playAudio();}
    if(outcome!=='stay'){const target=['standard','vinyl','stage','lyrics','immersive'].includes(outcome)?outcome:'immersive';if(window.ListeningDesign)ListeningDesign.go(target);else{setView('single');setMode(target);}}
    refresh();
    if(keptPoster&&view==='collage')placeActivation(keptPoster);
  }
  function placeActivation(entryId){
    const at=entries.findIndex(e=>e.queueEntryId===entryId),rect=rects[at];
    if(!rect)return;
    const instance=instanceIdFor(entryId,rect.tile||'0:0');
    if(selected===entryId)selectedInstance=instance;
    if(activatedEntry===entryId)activatedInstance=instance;
    renderWall();
  }
  function sameInstance(entryId,instanceId,activeEntry,activeInstance){return Boolean(instanceId&&activeEntry===entryId&&activeInstance===instanceId);}
  function previewInstance(id,instance=''){selected=id||'';selectedInstance=instance||'';renderWall();}
  function commit(id,instance=''){activatedEntry=id||'';activatedInstance=instance||'';previewInstance(id,instance);}
  function renderWall() {
    if(view!=='collage'||!visible())return;
    const viewport=$('#collageViewport'),w=viewport.clientWidth,h=viewport.clientHeight,safe=wallSafe();
    const keep=new Set();
    if(!field)return;
    const wallVisible=entries.length===1?rects.map(r=>({...r,tile:'0:0'})):field.periodic({x:-camera.x-180,y:-camera.y-180,width:w+360,height:h+360});
    wallVisible.sort((a,b)=>Math.hypot(a.x+camera.x-w/2,a.y+camera.y-h/2)-Math.hypot(b.x+camera.x-w/2,b.y+camera.y-h/2));
    wallVisible.slice(0,100).forEach(r=>{
      const e=entryFor(r),instance=instanceFor(r);keep.add(instance);const card=nodes.get(instance)||makePoster(e,instance);card._wallRect=r;
      const geometry=[r.x,r.y,r.width,r.height].join('|'),changed=card.dataset.geometry&&card.dataset.geometry!==geometry;const old=card._previousRect;
      if(!old||changed){card.dataset.geometry=geometry;card._previousRect={...r};Object.assign(card.style,{left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'});}
      const lift=ListeningEngine.posterLift(r,{width:w,height:entries.length===1?safe.bottom-safe.top+36:h});if(card._lift!==lift){card._lift=lift;card.style.setProperty('--poster-lift',lift);}
      if(changed&&old&&motionAllowed()&&!drag){card.getAnimations().forEach(a=>a.cancel());card.animate([{transform:`translate(${old.x-r.x}px,${old.y-r.y}px) scale(${old.width/r.width},${old.height/r.height})`},{transform:'none'}],{duration:340,easing:'cubic-bezier(.2,.8,.2,1)'});}
      const expanded=instance===selectedInstance&&e.queueEntryId===selected;
      const playingThis=e.queueEntryId===playingEntryId;
      const content=JSON.stringify([e.trackId,e.queueEntryId,e.track.title,e.track.artist,e.track.coverUrl,e.track.sourceUnavailable,e.position,expanded,playingThis,audio.paused]);
      if(card._content===content)return;card._content=content;
      card.classList.toggle('expanded',expanded);card.classList.toggle('current',playingThis);
      card.dataset.track=e.trackId;
      card.setAttribute('aria-label',`${e.track.title}，${e.track.artist}，队列第${e.position+1}项`);
      card.setAttribute('aria-expanded',String(expanded));
      if(playingThis)card.setAttribute('aria-current','true');else card.removeAttribute('aria-current');
      const art=card.querySelector('.poster-art');
      const artKey=e.track.id+':'+(e.track.coverUrl||'');
      if(art.dataset.cover!==artKey){art.dataset.cover=artKey;art.querySelector('img').src=RecordArt.artwork(e.track);}
      card.querySelector('small').textContent=playingThis?'● 正在播放':String(e.position+1).padStart(2,'0')+' · 队列';
      card.querySelector('h3').textContent=e.track.title;card.querySelector('.poster-copy > p').textContent=e.track.artist;
      card.querySelector('.poster-details').hidden=!expanded;
      card.querySelector('[data-poster-lyrics]').hidden=!playingThis;
      card.querySelector('[data-poster-play]').disabled=Boolean(e.track.sourceUnavailable);
      card.querySelector('[data-poster-play]').textContent=playingThis?(audio.paused?'继续播放 ↗':'暂停播放'):'播放这首 ↗';
    });
    for(const[key,n]of nodes)if(!keep.has(key)){n.remove();nodes.delete(key);}
    $('#collageWorld').style.transform=`translate3d(${camera.x}px,${camera.y}px,0)`;
    placeBlur();
    $('#collageEmpty').hidden=entries.length>0;
    const status=$('#collageSearchStatus');if(status)status.textContent=query?`${entries.length} / ${unfilteredCount} 首`:`${unfilteredCount} 首 · 直接输入筛选`;
    const empty=$('#collageEmpty');empty.querySelector('strong').textContent=query?'没有匹配的唱片':'队列还没有唱片';empty.querySelector('p').textContent=query?'试试歌曲、歌手或专辑名；Esc 清除筛选。':'从音乐库播放歌曲，或通过队列入口添加下一首。';
    $('#collageCount').textContent=`当前歌曲与待播队列 · ${entries.length} 项`;
    updatePosterLyric();
  }
  function focusEntry(id,immediate=false) {
    const at=entries.findIndex(e=>e.queueEntryId===id),r=rects[at];if(!r)return;
    const v=$('#collageViewport'),safe=wallSafe(),x=v.clientWidth/2-r.x-r.width/2,y=(entries.length===1?(safe.top+safe.bottom)/2:v.clientHeight/2)-r.y-r.height/2;
    blockHover();releaseBlur();panTo(entries.length===1?{x,y}:{x:x+Math.round((camera.x-x)/field.width)*field.width,y:y+Math.round((camera.y-y)/field.height)*field.height},immediate);
  }
  function focusCurrent(immediate=false){if(query){clearTimeout(queryTimer);filter('');}refresh();const id=entries.some(e=>e.queueEntryId===playingEntryId)?playingEntryId:(nowPoster.trackId===current()?.id?nowPoster.queueEntryId:entries[0]?.queueEntryId);focusEntry(id,immediate);}
  // 进入拼贴时一定把画面带到"正在播放"：否则相机会停在上次的位置，单曲队列会缩在左上角。
  function centerCollage(immediate=true){
    if(!initialized||!entries.length)return;
    const active=entries.find(e=>e.queueEntryId===selected)||entries.find(e=>e.queueEntryId===playingEntryId)||entries.find(e=>e.queueEntryId===nowPoster.queueEntryId)||entries[0];
    if(active)focusEntry(active.queueEntryId,immediate);
  }
  function clearSelection(){selected='';selectedInstance='';activatedEntry='';activatedInstance='';releaseBlur();refresh();}
  function updatePosterLyric(){
    const cue=window.LyricPresentation?.cue(state.lyrics,clock(),ListeningTools.offset());
    for(const n of nodes.values()){
      const e=n.dataset.entry;
      if(e!==selected||!n.classList.contains('expanded'))continue;
      const entry=entryByKey.get(e),live=entry?.queueEntryId===playingEntryId;
      const text=live?(cue?.text||'暂无同步歌词'):entry?.track.album||'浏览此歌曲，当前播放继续';
      const p=n.querySelector('.poster-lyric');
      p.dataset.lyricPrecision=live?(cue?.precisionLabel||''):'';
      if(p.dataset.lyricText!==text){p.dataset.lyricText=text;p.textContent=text;delete p.dataset.effectStamp;}
    }
  }
  function setView(next) {
    setFocusHidden(false);
    needleFrame=null;
    cancelNeedle();
    RecordRoom.leave();
    view=next==='collage'?'collage':'single';document.body.dataset.playbackView=view;
    syncAtmosphere();
    blockHover();if(view!=='collage'){cancelAnimationFrame(wallRaf);wallRaf=0;cameraTarget=null;velocity={x:0,y:0};}
    $('#collageViewport').hidden=view!=='collage';$('#collageSearchBar').hidden=view!=='collage';$('#collageTools').hidden=view!=='collage';
    $('#collageHeading').hidden=view!=='collage';
    document.body.classList.remove('active');document.body.removeAttribute('aria-pressed');
    document.querySelectorAll('button[data-playback-view]').forEach(b=>{b.classList.toggle('active',b.dataset.playbackView===view);b.setAttribute('aria-pressed',String(b.dataset.playbackView===view));});
    if(view==='collage'){toggleLyricStage(false);refresh();centerCollage(true);}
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
    const collage=document.createElement('section');collage.id='collageViewport';collage.hidden=true;collage.setAttribute('aria-label','当前播放队列拼贴');collage.innerHTML='<div id="collageWorld"><div id="collageCenterBlur" aria-hidden="true" hidden></div></div><div id="collageEmpty"><strong>队列还没有唱片</strong><p>从音乐库播放歌曲，或通过队列入口添加下一首。</p></div>';
    $('#playerView').append(collage);
    const search=document.createElement('div');search.id='collageSearchBar';search.hidden=true;search.innerHTML='<label for="collageSearch" aria-label="筛选队列">⌕</label><input id="collageSearch" type="search" autocomplete="off" placeholder="找一首歌、歌手或专辑…" aria-label="筛选当前队列"><span id="collageSearchStatus" role="status"></span><button type="button" id="collageClearSearch" aria-label="清除筛选">×</button>';$('#playerView').append(search);
    const input=search.querySelector('input');input.addEventListener('compositionstart',()=>{queryComposing=true;clearTimeout(queryTimer);});input.addEventListener('compositionend',()=>{queryComposing=false;clearTimeout(queryTimer);queryTimer=setTimeout(()=>filter(input.value),100);});input.addEventListener('input',()=>{clearTimeout(queryTimer);if(!queryComposing)queryTimer=setTimeout(()=>filter(input.value),100);});
    $('#collageClearSearch').onclick=()=>{clearTimeout(queryTimer);input.value='';filter('');input.focus();};
    input.addEventListener('keydown',e=>{if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();clearTimeout(queryTimer);input.value='';filter('');input.blur();}else if(e.key==='Enter'||e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();clearTimeout(queryTimer);filter(input.value);const first=entries[0];if(first){focusEntry(first.queueEntryId,true);const card=[...nodes.values()].find(n=>n.dataset.entry===first.queueEntryId);if(card){commit(first.queueEntryId,card.dataset.instance);card.focus({preventScroll:true});}}}});
    const heading=document.createElement('div');heading.id='collageHeading';heading.hidden=true;heading.innerHTML='<small>QUEUE COLLAGE</small><h2>接下来，听什么。</h2>';$('#playerView').append(heading);
    const tools=document.createElement('div');tools.id='collageTools';tools.hidden=true;tools.innerHTML='<small id="collageCount"></small><button type="button" id="collageFocus">回到正在播放</button><label><input type="checkbox" id="collageFollow">切歌自动聚焦</label><button type="button" id="collageManage">管理队列</button>';
    $('#playerView').append(tools);$('#collageFocus').addEventListener('click',()=>{followSuspended=false;focusCurrent();});$('#collageManage').addEventListener('click',()=>openPlayQueue());$('#collageFollow').checked=autoFollow;$('#collageFollow').addEventListener('change',e=>{autoFollow=e.target.checked;followSuspended=false;localStorage.setItem('ripple-collage-follow',autoFollow?'1':'0');});
    const behavior=document.createElement('select');behavior.id='collageOutcome';behavior.setAttribute('aria-label','从拼贴播放后');
    behavior.innerHTML='<option value="stay">留在拼贴</option><option value="standard">进入标准播放</option><option value="immersive">进入沉浸</option><option value="stage">进入歌词舞台</option><option value="lyrics">进入歌词阅读</option><option value="vinyl">进入唱片室</option>';
    behavior.value=outcome;behavior.addEventListener('change',()=>{outcome=behavior.value;localStorage.setItem('ripple-collage-outcome',outcome);});tools.prepend(behavior);
    let suppressDragClick=false;
    collage.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      suppressDragClick=false;
      if(e.pointerType!=='touch')followBlur(e,collage);
      if(e.target.closest('button,input'))return;
      blockHover();cameraTarget=null;velocity={x:0,y:0};
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,cx:camera.x,cy:camera.y,lastX:e.clientX,lastY:e.clientY,lastTime:performance.now(),moved:false};
    });
    collage.addEventListener('pointermove',e=>{
      if(!e.isPrimary||drag&&drag.id!==e.pointerId)return;
      if(!drag){if(e.pointerType!=='touch'){followBlur(e,collage);hoverAt(e);}return;}
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!drag.moved&&Math.hypot(dx,dy)<=6)return;
      drag.moved=true;followSuspended=true;collage.setPointerCapture(e.pointerId);
      const now=performance.now(),dt=Math.max(8,now-drag.lastTime);
      velocity={x:Math.max(-28,Math.min(28,(e.clientX-drag.lastX)*16/dt)),y:Math.max(-28,Math.min(28,(e.clientY-drag.lastY)*16/dt))};
      drag.lastX=e.clientX;drag.lastY=e.clientY;drag.lastTime=now;cameraTarget={x:drag.cx+dx,y:drag.cy+dy};
      if(!wallRaf)wallRaf=requestAnimationFrame(panFrame);
      followBlur(e,collage);
    });
    collage.addEventListener('pointerup',e=>{
      if(drag?.id!==e.pointerId)return;
      suppressDragClick=drag.moved;
      if(!motionAllowed()||performance.now()-drag.lastTime>80)velocity={x:0,y:0};
      drag=null;blockHover();
      if(e.pointerType==='touch')releaseBlur();
      if(!wallRaf&&Math.hypot(velocity.x,velocity.y)>.15)wallRaf=requestAnimationFrame(panFrame);
    });
    collage.addEventListener('click',e=>{
      if(!suppressDragClick||!e.detail)return;
      suppressDragClick=false;e.stopPropagation();e.preventDefault();
    },true);
    collage.addEventListener('pointercancel',e=>{
      if(drag?.id!==e.pointerId)return;
      drag=null;velocity={x:0,y:0};cameraTarget=null;blockHover();releaseBlur();
    });
    collage.addEventListener('pointerleave',()=>{blockHover();releaseBlur();});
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
    const originalSelect=selectTrack;selectTrack=function(...args){const prior=current();if(state.tracks[args[0]]?.id!==prior?.id)cancelNeedle();const result=originalSelect(...args);if(current()?.id!==prior?.id){RecordRoom.animateSelection(prior,current(),window.__rippleLoadingRecord);}refresh();if(current()?.id!==prior?.id&&view==='collage'&&autoFollow&&!followSuspended&&!query)focusCurrent();return result;};
    const originalQueue=persistPlayQueue;persistPlayQueue=function(...args){const result=originalQueue(...args);refresh();return result;};
    audio.addEventListener('play',()=>{if(!raf)raf=requestAnimationFrame(tick);});for(const event of ['pause','seeked','loadedmetadata','timeupdate'])audio.addEventListener(event,frame);
    document.addEventListener('visibilitychange',()=>{if(document.hidden){syncAtmosphere();cancelNeedle();cancelAnimationFrame(raf);raf=0;cancelAnimationFrame(wallRaf);wallRaf=0;cameraTarget=null;velocity={x:0,y:0};drag=null;blockHover();}else refresh();});
    collage.addEventListener('wheel',e=>{e.preventDefault();followSuspended=true;blockHover();const base=cameraTarget||camera,unit=e.deltaMode===1?16:e.deltaMode===2?collage.clientHeight:1;panTo({x:base.x-e.deltaX*unit,y:base.y-e.deltaY*unit});followBlur(e,collage);},{passive:false});
    new ResizeObserver(()=>{fieldWidth=0;needleFrame=null;refresh();frame();}).observe($('#playerView'));
    const originalView=switchView;switchView=function(...args){if(args[0]!=='player'){cancelNeedle();RecordRoom.leave();}const result=originalView(...args);refresh();return result;};
    setStyle(style);setMode(mode);setView('single');window.RoomExperience?.init();
  }
  window.MusicSpace={init,refresh,setView,setMode,setStyle,filter,find,setAtmosphere,focusCurrent,clearSelection,seek,clock,sampleMediaClock,frame,positionNeedle,identifyQueue,instanceIdFor,sameInstance,
    get view(){return view;},get mode(){return mode;},get style(){return style;},
    inspect:()=>({view,mode,style,entries:entries.length,identity:entries.map(e=>({trackId:e.trackId,queueEntryId:e.queueEntryId})),playingEntryId,atmosphere:{...atmosphere},blurFocus:blurFocus?{...blurFocus}:null,blurTarget:blurTarget?{...blurTarget}:null,blurRaf,query,unfilteredCount,nodes:nodes.size,camera:{...camera},selected,selectedInstance,activatedEntry,activatedInstance,preview,raf,wallRaf,hoverKey,autoFollow,followSuspended,lastAction,period:field?{width:field.width,height:field.height,buckets:field.buckets}:null})};
})();

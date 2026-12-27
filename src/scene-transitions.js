(() => {
  'use strict';
  const running = new Map();
  let mode = '';
  let snapshot=null,snapshotAnimation=null,snapshotAt=0,snapshotDirection=1;
  let snapshotDeadline=0, drift=null,waitingForCanvas=false;
  // A renderer with an explicit canvas may still be linking a shader or
  // uploading the first set of maps. A generic animation can fall back
  // earlier. Bound both waits, including when no further RAF is delivered.
  const releaseAfter=()=>waitingForCanvas?5000:750;
  let incomingScene=[];
  let atmosphereSnapshot=null,atmosphereAnimation=null,atmosphereDeadline=0;
  let stageCopy=null,stageAnimations=[],stagePending=null,stageDeadline=0,lastStageCue='';
  const stageRenderers=new Map();
  // The old canvas remains live inside the departure sheet. Do not
  // select it again as the entering renderer on a rapid second switch.
  const stageSurface=':is(.feature-stage,.folio-stage,.bound-book,#chatStage,#pvStageCaption,.performance-poem):not([hidden],.stage-layout-copy *)';
  function clearStage(keep){
    window.clearTimeout?.(stageDeadline);
    stageDeadline=0;
    if(stagePending){
      stagePending.cancelFrame?.();
      stagePending.hold?.cancel();
      stagePending=null;
    }
    for(const animation of stageAnimations)animation.cancel();
    stageAnimations=[];
    for(const live of stageRenderers.values())if(!keep?.has(live.node))live.dispose();
    stageRenderers.clear();
    stageCopy?.remove();
    stageCopy=null;
  }
  function cancelStage(){clearStage();}
  // A page spread and a picture caption are real layout. Keep those and the
  // pixels underneath together when leaving the stage, or changing its set.
  function captureSet(stage){
    const source=stage.querySelector(':scope > .book-view,:scope > .song-picture:not([hidden],[aria-hidden=true])');
    if(!source)return;
    const sheet=document.createElement('div'),copy=source.cloneNode(true);
    sheet.className='studio-outgoing-set';sheet.inert=true;
    sheet.setAttribute('aria-hidden','true');
    for(const el of copy.querySelectorAll('[id]'))el.removeAttribute('id');
    const css=getComputedStyle(stage);
    const canvas=source.querySelector('canvas');
    if(canvas){
      const still=copy.querySelector('canvas');
      still.width=Math.min(canvas.width,stage.clientWidth);
      still.height=Math.min(canvas.height,stage.clientHeight);
      still.getContext('2d')?.drawImage(canvas,0,0,still.width,still.height);
    }else{
      sheet.style.background=css.background;
      // The host normally enforces a width derived from the playback tools.
      // Outside the stage its sheets would expand to the entire player.
      const pages=source.querySelectorAll('.bound-book');
      copy.querySelectorAll('.bound-book').forEach((page,index)=>{
        const box=getComputedStyle(pages[index]);
        for(const key of ['top','bottom','left','right','width','height','maxWidth'])
          page.style[key]=box[key];
      });
    }
    const properties=canvas?['--ink-start','--ink-end']:[
      '--book-top','--book-bottom','--book-margin','--book-sheet-margin',
      '--paper-scene-background','--reading-light-hot','--reading-light-spill',
      '--reading-spot-edge','--reading-spot-shadow','--finished-ink','--book-scale','--spatial-depth'
    ];
    for(const prop of properties)sheet.style.setProperty(prop,css.getPropertyValue(prop));
    sheet.append(copy);
    return sheet;
  }
  function copyLayer(node,opacity,bounds,live){
    const rect=node.getBoundingClientRect(),style=getComputedStyle(node);
    if(rect.width<1||rect.height<1||style.visibility==='hidden')return null;
    const {display,font,color,maskImage,padding,textAlign}=style;
    const folio=node.matches('.folio-stage,.folio-layout-layer');
    const copy=live?node:node.cloneNode(true);
    copy.querySelector('.folio-cue-outgoing')?.remove();
    const identity=copy.id;
    if(identity)copy.dataset.clonedStage=identity;
    for(const child of copy.querySelectorAll('[id],[data-cloned-stage]')){
      if(child.id)child.dataset.clonedStage=child.id;
      child.removeAttribute('id');
    }
    copy.removeAttribute('id');
    copy.classList.remove('folio-stage');
    copy.classList.add('stage-layout-layer');
    if(folio)copy.classList.add('folio-layout-layer');
    const scroll=node.querySelector('.folio-lines,#chatMessages,[data-cloned-stage="chatMessages"]')?.scrollTop||0;
    Object.assign(copy.style,{position:'absolute',inset:'auto',left:`${rect.left-bounds.left}px`,top:`${rect.top-bounds.top}px`,
      width:`${rect.width}px`,height:`${rect.height}px`,margin:'0',translate:'none',transform:'none',zIndex:'auto',
      display,opacity:String(opacity),font,color,maskImage,padding,textAlign});
    return {copy,scroll,live};
  }
  function restoreScroll({copy,scroll}){
    const viewport=copy.querySelector('.folio-lines,[data-cloned-stage="chatMessages"]');
    if(viewport)viewport.scrollTop=scroll;
  }
  function captureDeparture(stage){
    const sheet=captureSet(stage);
    if(sheet)return {sheet,opaque:true};
    const node=stage.querySelector(':is(.folio-stage,#chatStage,#pvStageCaption,.performance-poem):not([hidden])');
    if(!node)return;
    const layer=copyLayer(node,Number(getComputedStyle(node).opacity),stage.getBoundingClientRect());
    if(!layer)return;
    const frame=document.createElement('div');
    frame.className='stage-layout-copy';
    frame.inert=true;
    frame.setAttribute('aria-hidden','true');
    frame.append(layer.copy);
    return {sheet:frame,restore:()=>restoreScroll(layer)};
  }
  function concertLayers(active,destination,opacity){
    // A CSS opacity group fades as one image. A fully hidden child
    // must never come to the front just because its own opacity is 1.
    const old=stageCopy?.children;
    let left=opacity,returning=0,top=null;
    for(let i=(old?.length??0)-1;i>=0;i--){
      const node=old[i],share=left*Number(node.style.opacity);
      left-=share;
      if(node.dataset.feature===destination)returning+=share;
      else if(share>.035&&(!top||share>top.opacity))top={node,opacity:share};
    }
    // Keep the active pen for continuity and the strongest old layer.
    // The new canvas supplies its own share on a reversal. Any weaker
    // third scene is absorbed by the active layer, never a third copy.
    const available=1-(top?.opacity||0);
    const bottom={node:active,opacity:returning&&available>0?Math.max(0,1-returning/available):1};
    return top?[bottom,top]:[bottom];
  }
  function prepareStage(stage,enabled,source){
    if(!enabled){cancelStage();return;}
    const active=stage.querySelector(stageSurface);
    const outgoingOpacity=stageCopy?Number(getComputedStyle(stageCopy).opacity):0;
    // Full concert canvases have no scroll, cloned IDs or typography to
    // extract. Their CSS already fills the entire departure sheet.
    const concert=source?.destination&&active===source.node&&
      (!stageCopy||[...stageCopy.children].every(node=>stageRenderers.get(node)?.destination));
    let candidates=concert?concertLayers(active,source.destination,outgoingOpacity):[];
    if(!concert){
      if(active)candidates.push({node:active,opacity:Number(getComputedStyle(active).opacity)});
      for(const node of stageCopy?.children||[]){
        candidates.push({node,opacity:Number(node.style.opacity)*outgoingOpacity});
      }
      const strongest=new Set(candidates.filter(({opacity})=>opacity>.035)
        .sort((a,b)=>b.opacity-a.opacity).slice(0,2));
      candidates=candidates.filter(item=>strongest.has(item));
    }
    const bounds=concert?null:stage.getBoundingClientRect();
    const copies=candidates.map(({node,opacity})=>{
      const live=node===source?.node?source:stageRenderers.get(node);
      if(concert){
        node.classList.add('stage-layout-layer');
        node.style.opacity=String(opacity);
        return {copy:node,live};
      }
      return copyLayer(node,opacity,bounds,live);
    }).filter(Boolean);
    clearStage(new Set(copies.filter(item=>item.live).map(item=>item.copy)));
    if(!copies.length)return;
    stageCopy=document.createElement('div');
    stageCopy.className='stage-layout-copy';
    stageCopy.dataset.cue=lastStageCue;
    stageCopy.setAttribute('aria-hidden','true');
    stageCopy.inert=true;
    for(const {copy,live} of copies){
      if(live)stageRenderers.set(copy,live);
      stageCopy.append(copy);
    }
    stage.append(stageCopy);
    for(const layer of copies)restoreScroll(layer);
    return copies.some(item=>item.live===source && Boolean(source));
  }
  function updateStageCue(key,line,sample){
    lastStageCue=key;
    if(sample)for(const live of stageRenderers.values())live.paint(sample);
    if(!stageCopy||stageCopy.dataset.cue===key)return;
    stageCopy.dataset.cue=key;
    for(const layer of stageCopy.children){
      if(stageRenderers.has(layer))continue;
      const current=layer.querySelector('[aria-current="true"] .folio-line,[data-cloned-stage="performanceLine"]')
        ||(layer.dataset.clonedStage==='pvStageCaption'?layer.querySelector('p'):null);
      if(!current)continue;
      current.textContent=line?.text||'';
      for(const other of layer.querySelectorAll('.folio-row:not([aria-current="true"]),.folio-companions,.camera-translation'))other.hidden=true;
      const companions=layer.querySelector('.pv-companions');
      if(companions)companions.hidden=true;
    }
  }
  function startStage(stage,enabled,ready=()=>true,maximumWait=750){
    if(!enabled){cancelStage();return;}
    if(!stageCopy){animateStage(stage);return;}
    const incoming=stage.querySelector(stageSurface);
    // A retained live canvas must be above the fresh opaque frame,
    // regardless of the order in which the new renderer attached its root.
    if(stageCopy.parentNode===stage&&stage.lastElementChild!==stageCopy)stage.append(stageCopy);
    const covered=incoming?.classList.contains('feature-stage')&&stageCopy.querySelector('.feature-stage');
    const hold=covered?null:incoming?.animate?.([{opacity:0},{opacity:0}],{duration:1,fill:'both'});
    hold?.pause();
    const pending=stagePending={hold,cancelFrame:null};
    const deadline=performance.now()+maximumWait;
    function present(now){
      if(stagePending!==pending)return;
      if(stage.hidden||document.hidden){cancelStage();return;}
      if(now<deadline&&!ready()){
        pending.cancelFrame=window.UiMotion.requestFrame(present);
        return;
      }
      pending.hold?.cancel();
      stagePending=null;
      animateStage(stage);
    }
    pending.cancelFrame=window.UiMotion.requestFrame(present);
  }
  function animateStage(stage){
    const incoming=stage.querySelector(stageSurface);
    const duration=window.UiMotion?.timing('mode')||280;
    const easing='cubic-bezier(.24,.52,.22,1)';
    const travel=window.UiMotion?.motionProfile?.(typeof state==='undefined'?undefined:state.motionStyle).travel??8;
    const previousFull=stageCopy?.querySelector('.feature-stage');
    if(incoming&&!(previousFull&&incoming.classList.contains('feature-stage'))){
      const opacity=Number(getComputedStyle(incoming).opacity);
      // A full-frame set must not move away from the viewport edge,
      // even for the first frame of a transition. Composite the old set
      // over the new one, keeping the sum of their weights constant.
      const full=incoming.classList.contains('feature-stage');
      const frames=full?[{opacity:stageCopy?opacity:opacity*.83},{opacity}]:stageCopy?[
        {opacity:0,translate:`0 ${travel}px`},
        {opacity:.81*opacity,translate:`0 ${travel*.25}px`,offset:.34},
        {opacity,translate:'0 0'}
      ]:[{opacity:opacity*.76,translate:`0 ${travel*.7}px`},{opacity,translate:'0 0'}];
      stageAnimations.push(incoming.animate(frames,{duration,easing,fill:'backwards'}));
    }
    if(stageCopy)stageAnimations.push(stageCopy.animate(previousFull?[
      {opacity:1},{opacity:.55,offset:.44},{opacity:0}
    ]:[
      {opacity:1,translate:'0 0'},
      {opacity:.43,translate:`0 ${-travel*.3}px`,offset:.34},
      {opacity:0,translate:`0 ${-travel*.8}px`}
    ],{duration,easing,fill:'backwards'}));
    const batch=stageAnimations;
    const finish=()=>{if(batch===stageAnimations)cancelStage();};
    const aligned=batch.length&&window.UiMotion?.alignScene?.(...batch);
    stageDeadline=window.setTimeout?.(finish,duration+(aligned?1000:100));
    Promise.allSettled(batch.map(animation=>animation.finished)).then(finish);
  }
  function clearAtmosphere(){
    window.clearTimeout?.(atmosphereDeadline);
    atmosphereDeadline=0;
    if(atmosphereAnimation){atmosphereAnimation.onfinish=null;atmosphereAnimation.cancel();atmosphereAnimation=null;}
    if(atmosphereSnapshot){atmosphereSnapshot.remove();atmosphereSnapshot.width=1;atmosphereSnapshot.height=1;atmosphereSnapshot=null;}
  }
  function prepareAtmosphere(source,enabled=true){
    if(!enabled||!source||source.width<2||source.height<2){clearAtmosphere();return;}
    const rect=source.getBoundingClientRect();if(rect.width<1||rect.height<1){clearAtmosphere();return;}
    const next=document.createElement('canvas'),scale=Math.min(1,1280/source.width,960/source.height);
    next.width=Math.max(2,Math.round(source.width*scale));next.height=Math.max(2,Math.round(source.height*scale));
    const context=next.getContext('2d');if(!context){clearAtmosphere();return;}
    const style=getComputedStyle(source);
    const opacity=Number(style.opacity)||0;
    // Retain one particle texture. Multiplying the former snapshot opacity
    // again on every swap would progressively drain it in light themes.
    context.globalAlpha=opacity;
    context.drawImage(source,0,0,next.width,next.height);
    if(atmosphereSnapshot){
      const progress=atmosphereAnimation?.effect?.getComputedTiming().progress??0;
      context.globalAlpha=1-progress;context.drawImage(atmosphereSnapshot,0,0,next.width,next.height);
    }
    clearAtmosphere();atmosphereSnapshot=next;
    next.className='scene-transition-snapshot atmosphere-transition-snapshot';next.setAttribute('aria-hidden','true');
    Object.assign(next.style,{position:'fixed',left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px',pointerEvents:'none',zIndex:style.zIndex,opacity:'1',mixBlendMode:style.mixBlendMode});
    source.after(next);
  }
  function startAtmosphere(enabled=true){
    if(!enabled){clearAtmosphere();return;}
    if(!atmosphereSnapshot||atmosphereAnimation)return;
    const current=atmosphereSnapshot,opacity=Number(current.style.opacity)||0;
    const duration=window.UiMotion?.timing('scene')||380;
    atmosphereAnimation=current.animate([{opacity},{opacity:0}],{duration,easing:'cubic-bezier(.22,.72,.22,1)'});
    const finish=()=>{if(atmosphereSnapshot===current)clearAtmosphere();};
    atmosphereAnimation.onfinish=finish;
    atmosphereDeadline=window.setTimeout?.(finish,duration+100);
  }
  function stopIncomingScene(){
    for(const animation of incomingScene)animation.cancel();
    incomingScene=[];
  }
  function clearSnapshot(){
    window.clearTimeout?.(snapshotDeadline);snapshotDeadline=0;
    if(snapshotAnimation){snapshotAnimation.onfinish=null;snapshotAnimation.cancel();snapshotAnimation=null;}
    stopIncomingScene();
    if(snapshot){drift?.cancel();drift=null;snapshot.remove();snapshot.width=1;snapshot.height=1;snapshot=null;}
  }
  function prepare(elements,enabled=true,direction=1,room=null,background=null,layerAlpha=1){
    if(!enabled||typeof document==='undefined'){clearSnapshot();return;}
    const sources=[...new Set(elements)].filter(element=>element?.tagName==='CANVAS'&&element.width>1&&element.height>1).map(element=>({element,style:getComputedStyle(element)})).filter(({style})=>style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0);
    if(!sources.length&&!snapshot)return;
    // Composite in paint order, even when a caller passes the main canvas first.
    sources.sort((a,b)=>{
      const position=a.element.compareDocumentPosition?.(b.element);
      return position&2?1:position&4?-1:0;
    });
    const redirected=Boolean(snapshot);
    const first=sources[0]?.element||snapshot;
    const rect=first.offsetWidth>0?{x:first.offsetLeft,y:first.offsetTop,width:first.offsetWidth,height:first.offsetHeight}:first.getBoundingClientRect?.();
    if(!rect||rect.width<1||rect.height<1)return;
    const next=document.createElement('canvas');
    const density=Math.min(first.width/rect.width,1280/rect.width,960/rect.height);
    next.width=Math.max(2,Math.round(rect.width*density));next.height=Math.max(2,Math.round(rect.height*density));
    const context=next.getContext('2d');if(!context){clearSnapshot();return;}
    const sx=next.width/rect.width,sy=next.height/rect.height;
    const composite=(element,style)=>{
      const bounds=element.getBoundingClientRect?.()||rect;
      if(bounds.width<1||bounds.height<1)return;
      context.globalAlpha=Number(style.opacity)*(element===snapshot?1:layerAlpha);
      context.filter=style.filter||'none';
      // A travelling sleeve is already represented by the overlay. Capture
      // only the room behind it, keeping the real canvas' transform and tint.
      const source=background&&element.id==='visualizer'?background:element;
      context.drawImage(source,(bounds.x-rect.x)*sx,(bounds.y-rect.y)*sy,bounds.width*sx,bounds.height*sy);
    };
    for(const {element,style} of sources)composite(element,style);
    // If the user changes scenes mid-fade, flatten the outgoing layer at its
    // current transform and opacity into the new snapshot.
    if(snapshot)composite(snapshot,getComputedStyle(snapshot));
    clearSnapshot();snapshot=next;snapshotAt=performance.now();snapshotDirection=Math.sign(direction)||1;
    waitingForCanvas=!!document.body?.classList?.contains('narrative-active');
    const includesCue=first.id==='pvStageField'||first.closest?.('.feature-stage');
    next.className=includesCue?'scene-transition-snapshot stage-frame':'scene-transition-snapshot';
    if(redirected)next.classList?.add('scene-redirected');
    next.setAttribute('aria-hidden','true');
    Object.assign(next.style,{position:'fixed',left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px',zIndex:'0',pointerEvents:'none'});
    // Standard mode paints an opaque gradient inside the player. A snapshot
    // behind that element would disappear as soon as the view changes.
    if(room){
      if(first.id==='dailyLight'){
        const paint=getComputedStyle(room);
        next.style.backgroundImage=paint.backgroundImage;
        next.style.backgroundColor=paint.backgroundColor;
      }
      Object.assign(next.style,{position:'absolute',inset:'0',width:'100%',height:'100%',zIndex:'1'});
      room.append(next);
    }else (document.getElementById('visualizer')||document.getElementById('rainVisualizer')||first).after(next);
    // A short compositor-only dolly bridges shader preparation. Scale is
    // independent of the transform used by the handoff, so the fade can
    // start at any point without resetting the camera.
    drift=next.animate?.([{scale:'1'},{scale:'1.033'}],
      {duration:1260,easing:'cubic-bezier(.22,.35,.33,1)',fill:'forwards'});
    // A dormant or delayed destination must release the retained image as well.
    function expire(){
      if(snapshot!==next||snapshotAnimation)return;
      const remaining=releaseAfter()-(performance.now()-snapshotAt);
      if(remaining>0)snapshotDeadline=window.setTimeout?.(expire,remaining);
      else start([],'scene',true);
    }
    snapshotDeadline=window.setTimeout?.(expire,releaseAfter());
  }
  function resume(enabled=true,ready=true,targets=[]){
    if(!enabled){if(snapshot)cancelScene();return;}
    if(!snapshot||snapshotAnimation)return;
    if(!ready&&targets.some(node=>node?.tagName==='CANVAS'))waitingForCanvas=true;
    if(ready||performance.now()-snapshotAt>=releaseAfter())start(ready?targets:[],'scene',true);
  }
  function cancelScene() {
    for (const { animation } of running.values()) {
      animation.onfinish = null;
      animation.cancel();
    }
    running.clear();
    mode = '';
    clearSnapshot();
  }
  function cancel(){cancelScene();clearAtmosphere();cancelStage();}
  function start(elements, kind = 'scene', enabled = true) {
    // Read animation timing, not computed styles or layout. Rapid swaps
    // continue from their current opacity instead of dipping again.
    const continuity = new Map();
    for (const [element, { animation, from }] of running) {
      const progress = animation.effect?.getComputedTiming().progress ?? 0;
      continuity.set(element, from + (1 - from) * progress);
    }
    const preserved=kind==='scene'?snapshot:null;if(preserved)snapshot=null;cancelScene();snapshot=preserved;
    if (!enabled) { clearSnapshot();return; }
    if(kind==='scene'&&snapshot){
      mode=kind;const current=snapshot;
      // A rendered line is part of the outgoing pixels. Let it recede
      // before the destination's live lyrics take over the same space.
      const hasCue=current.classList?.contains('stage-frame');
      const speed=current.classList?.contains('scene-redirected')?'page':'scene';
      const duration=hasCue?(window.UiMotion?.cueRelease?.()??140):(window.UiMotion?.timing(speed)||380);
      const easing=hasCue?'cubic-bezier(.36,.08,.73,.84)':'cubic-bezier(.36,0,.24,1)';
      const travel=(window.UiMotion?.motionProfile?.(typeof state==='undefined'?undefined:state.motionStyle).travel??8)*snapshotDirection;
      snapshotAnimation=current.animate([
        {opacity:1,transform:'translate3d(0,0,0) scale(1)'},
        {opacity:.67,transform:`translate3d(${-travel*.48}px,-1px,0) scale(1.019)`,offset:.43},
        {opacity:0,transform:`translate3d(${-travel*1.5}px,-4px,0) scale(1.045)`}
      ],{duration,easing,fill:'both'});
      for(const node of new Set(elements)){
        if(!node?.animate||document.body?.dataset?.playerShell==='stage'&&node.id==='visualizer')continue;
        incomingScene.push(node.animate([
          {translate:`${travel*.52}px 2px`,scale:'1.027'},
          {translate:'0px 0px',scale:'1'}
        ],{duration,easing,fill:'backwards'}));
      }
      const finish=()=>{if(snapshot===current){clearSnapshot();if(!running.size)mode='';}};
      snapshotAnimation.onfinish=finish;
      const aligned=window.UiMotion?.alignScene?.(snapshotAnimation,...incomingScene);
      snapshotDeadline=window.setTimeout?.(finish,duration+(aligned?1000:150));
      return;
    }
    mode = kind;
    for (const element of new Set(elements)) {
      if (!element?.animate) continue;
      const from = continuity.get(element) ?? (kind === 'scene' ? .88 : .94);
      const animation = element.animate([{ opacity: from }, { opacity: 1 }], {
        duration:window.UiMotion?.timing(kind==='scene'?'scene':'page')||(kind==='scene'?360:240),
        easing: 'cubic-bezier(.2,.75,.25,1)'
      });
      running.set(element, { animation, from });
      animation.onfinish = () => {
        if (running.get(element)?.animation !== animation) return;
        running.delete(element);
        if (!running.size) mode = '';
      };
    }
    if (!running.size) mode = '';
  }
  window.addEventListener?.('resize',cancel);
  if(typeof document!=='undefined')document.addEventListener?.('visibilitychange',()=>{if(document.hidden)cancel();});
  window.SceneTransitions = { captureSet,captureDeparture,prepare,start,resume,prepareAtmosphere,startAtmosphere,prepareStage,updateStageCue,startStage,cancelStage,cancel,status:()=>({mode,active:running.size+Number(!!snapshotAnimation)+Number(!!atmosphereAnimation),snapshot:!!snapshot,stageAnimations:stageAnimations.length,stageWaiting:!!stagePending,stageCopy:!!stageCopy,stageLiveLayers:stageRenderers.size,atmosphereSnapshot:!!atmosphereSnapshot,bytes:(snapshot?snapshot.width*snapshot.height*4:0)+(atmosphereSnapshot?atmosphereSnapshot.width*atmosphereSnapshot.height*4:0)}) };
})();

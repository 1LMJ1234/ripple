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
  const stageSurface=':is(.folio-stage,.bound-book,#chatStage,#pvStageCaption,.performance-poem):not([hidden])';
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
  function prepareStage(stage,enabled,source){
    if(!enabled){cancelStage();return;}
    const active=stage.querySelector(stageSurface);
    const outgoingOpacity=stageCopy?Number(getComputedStyle(stageCopy).opacity):0;
    const candidates=[];
    if(active)candidates.push({node:active,opacity:Number(getComputedStyle(active).opacity)});
    for(const node of stageCopy?.children||[]){
      candidates.push({node,opacity:Number(node.style.opacity)*outgoingOpacity});
    }
    const bounds=stage.getBoundingClientRect();
    // Keep paint order when retaining the two strongest contributors.
    const strongest=new Set(candidates.filter(({opacity})=>opacity>.035).sort((a,b)=>b.opacity-a.opacity).slice(0,2));
    const copies=candidates.filter(item=>strongest.has(item)).map(({node,opacity})=>{
        const rect=node.getBoundingClientRect(),style=getComputedStyle(node);
        if(rect.width<1||rect.height<1||style.visibility==='hidden')return null;
        const {display,font,color,maskImage,padding,textAlign}=style;
        const folio=node.matches('.folio-stage,.folio-layout-layer');
        const live=node===source?.node?source:stageRenderers.get(node);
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
    for(const {copy,scroll} of copies){
      const viewport=copy.querySelector('.folio-lines,[data-cloned-stage="chatMessages"]');
      if(viewport)viewport.scrollTop=scroll;
    }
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
  function startStage(stage,enabled,ready=()=>true){
    if(!enabled){cancelStage();return;}
    if(!stageCopy){animateStage(stage);return;}
    const incoming=stage.querySelector(stageSurface);
    const hold=incoming?.animate?.([{opacity:0},{opacity:0}],{duration:1,fill:'both'});
    hold?.pause();
    const pending=stagePending={hold,cancelFrame:null};
    const deadline=performance.now()+750;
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
    const easing='cubic-bezier(.28,.28,.22,1)';
    const travel=window.UiMotion?.motionProfile?.(typeof state==='undefined'?undefined:state.motionStyle).travel??8;
    if(incoming){
      const opacity=Number(getComputedStyle(incoming).opacity);
      const frames=stageCopy?[
        {opacity:0,translate:`0 ${travel}px`},
        {opacity:.81*opacity,translate:`0 ${travel*.25}px`,offset:.34},
        {opacity,translate:'0 0'}
      ]:[{opacity:opacity*.76,translate:`0 ${travel*.7}px`},{opacity,translate:'0 0'}];
      stageAnimations.push(incoming.animate(frames,{duration,easing,fill:'backwards'}));
    }
    if(stageCopy)stageAnimations.push(stageCopy.animate([
      {opacity:1,translate:'0 0'},
      {opacity:.43,translate:`0 ${-travel*.3}px`,offset:.34},
      {opacity:0,translate:`0 ${-travel*.8}px`}
    ],{duration,easing,fill:'backwards'}));
    const batch=stageAnimations;
    const finish=()=>{if(batch===stageAnimations)cancelStage();};
    stageDeadline=window.setTimeout?.(finish,duration+100);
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
  function prepare(elements,enabled=true,direction=1){
    if(!enabled||typeof document==='undefined'){clearSnapshot();return;}
    const sources=[...new Set(elements)].filter(element=>element?.tagName==='CANVAS'&&element.width>1&&element.height>1).map(element=>({element,style:getComputedStyle(element)})).filter(({style})=>style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0);
    if(!sources.length&&!snapshot)return;
    // Composite in paint order, even when a caller passes the main canvas first.
    sources.sort((a,b)=>{
      const position=a.element.compareDocumentPosition?.(b.element);
      return position&2?1:position&4?-1:0;
    });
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
      context.globalAlpha=Number(style.opacity);
      context.filter=style.filter||'none';
      context.drawImage(element,(bounds.x-rect.x)*sx,(bounds.y-rect.y)*sy,bounds.width*sx,bounds.height*sy);
    };
    for(const {element,style} of sources)composite(element,style);
    // If the user changes scenes mid-fade, flatten the outgoing layer at its
    // current transform and opacity into the new snapshot.
    if(snapshot)composite(snapshot,getComputedStyle(snapshot));
    clearSnapshot();snapshot=next;snapshotAt=performance.now();snapshotDirection=Math.sign(direction)||1;
    waitingForCanvas=!!document.body?.classList?.contains('narrative-active');
    next.className='scene-transition-snapshot';next.setAttribute('aria-hidden','true');
    Object.assign(next.style,{position:'fixed',left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px',zIndex:'0',pointerEvents:'none'});
    (document.getElementById('visualizer')||document.getElementById('rainVisualizer')||first).after(next);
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
      const duration=window.UiMotion?.timing('scene')||380;
      const easing='cubic-bezier(.36,0,.24,1)';
      const travel=(window.UiMotion?.motionProfile?.(typeof state==='undefined'?undefined:state.motionStyle).travel??8)*snapshotDirection;
      snapshotAnimation=current.animate([
        {opacity:1,transform:'translate3d(0,0,0) scale(1)'},
        {opacity:.67,transform:`translate3d(${-travel*.48}px,-1px,0) scale(1.019)`,offset:.43},
        {opacity:0,transform:`translate3d(${-travel*1.5}px,-4px,0) scale(1.045)`}
      ],{duration,easing,fill:'both'});
      for(const node of new Set(elements)){
        if(!node?.animate)continue;
        incomingScene.push(node.animate([
          {translate:`${travel*.52}px 2px`,scale:'1.027'},
          {translate:'0px 0px',scale:'1'}
        ],{duration,easing,fill:'backwards'}));
      }
      const finish=()=>{if(snapshot===current){clearSnapshot();if(!running.size)mode='';}};
      snapshotAnimation.onfinish=finish;
      snapshotDeadline=window.setTimeout?.(finish,duration+150);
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
  window.SceneTransitions = { prepare,start,resume,prepareAtmosphere,startAtmosphere,prepareStage,updateStageCue,startStage,cancelStage,cancel,status:()=>({mode,active:running.size+Number(!!snapshotAnimation)+Number(!!atmosphereAnimation),snapshot:!!snapshot,stageAnimations:stageAnimations.length,stageWaiting:!!stagePending,stageCopy:!!stageCopy,stageLiveLayers:stageRenderers.size,atmosphereSnapshot:!!atmosphereSnapshot,bytes:(snapshot?snapshot.width*snapshot.height*4:0)+(atmosphereSnapshot?atmosphereSnapshot.width*atmosphereSnapshot.height*4:0)}) };
})();

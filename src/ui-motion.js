(function (root) {
  'use strict';
  const ease = 'cubic-bezier(.22,.72,.22,1)';
  const motionProfiles=Object.freeze(Object.fromEntries(Object.entries({calm:{factor:.78,travel:4},fluid:{factor:1,travel:8},vivid:{factor:1.16,travel:11}}).map(([style,config])=>[style,Object.freeze({...Object.fromEntries(Object.entries({hover:140,menu:180,exit:130,page:240,lyric:230,mode:360,artwork:420,scene:380}).map(([key,value])=>[key,Math.round(value*config.factor)])),travel:config.travel,easing:ease})])));
  function motionProfile(style='fluid'){
    return motionProfiles[Object.hasOwn(motionProfiles,style)?style:'fluid'];
  }
  function createFrameBatch({next, cancel, later, cancelLater, now, reportError}, deadline = 80) {
    let pending = null;
    function release(batch) {
      pending = null;
      cancel(batch.frame);
      if (batch.timer) cancelLater(batch.timer);
    }
    function paint(batch, time) {
      if (pending !== batch) return;
      release(batch);
      for (const job of batch.jobs) {
        batch.jobs.delete(job);
        try { job.callback(time); }
        catch (error) { reportError(error); }
      }
    }
    return function request(callback) {
      if (!pending) {
        const batch = pending = { jobs: new Set(), frame: 0, timer: 0 };
        batch.frame = next(time => paint(batch, time));
        // Use one deadline for all pending input and transition work. A display
        // callback that never arrives must not retain the previous input state.
        batch.timer = later(() => paint(batch, now()), deadline);
      }
      const batch = pending;
      const job = { callback };
      batch.jobs.add(job);
      return () => {
        batch.jobs.delete(job);
        if (pending === batch && !batch.jobs.size) release(batch);
      };
    };
  }
  // A first GPU raster can take several refresh intervals. Count only the
  // time we could actually show at the start of a flight. After the first
  // short stretch hand it back to the compositor at the same position.
  function createArrivalClock({next,cancel,later,cancelLater},span=112,from=0){
    let raf,limit,last,elapsed=from,active=true;
    const batch=new Set();
    function hold(animation){
      if(!active||!animation||animation.playState==='idle')return;
      animation.pause();
      animation.currentTime=elapsed;
      batch.add(animation);
    }
    function release(){
      if(!active)return;
      active=false;
      cancel(raf);cancelLater(limit);
      for(const animation of batch){
        if(animation.playState!=='paused')continue;
        // play() rewinds a paused effect at its end. A short outgoing cue
        // can already be there when the shared clock releases a longer cover.
        const end=animation.effect?.getComputedTiming?.().endTime;
        if(Number.isFinite(end)&&animation.currentTime>=end)animation.finish();
        else animation.play();
      }
      batch.clear();
    }
    function advance(time){
      if(!active)return;
      if(last!==undefined)elapsed+=Math.max(0,Math.min(32,time-last));
      last=time;
      for(const animation of batch){
        if(animation.playState==='idle')batch.delete(animation);
        else animation.currentTime=elapsed;
      }
      if(!batch.size||elapsed>=from+span)release();
      else raf=next(advance);
    }
    raf=next(advance);
    // A busy renderer may deliver only one or two frames in this window.
    // Stop holding the compositor after a bounded startup, even on a rapid
    // interruption. Otherwise the hold alone can outlast the entire flight.
    limit=later(release,Math.max(160,Math.round(span*2.5)));
    return {hold,release,get active(){return active;},get elapsed(){return elapsed;}};
  }
  // Reverse at the visible keyframe, accounting for the fact that the
  // workspace timing curve is deliberately faster on arrival than departure.
  // The Web Animations progress is eased, while currentTime is linear.
  const workspaceCurve='cubic-bezier(.32,.12,.26,1)';
  function workspaceTime(progress){
    if(progress<=0)return 0;
    if(progress>=1)return 1;
    const cubic=(t,a,b)=>3*(1-t)*(1-t)*t*a+3*(1-t)*t*t*b+t*t*t;
    let low=0,high=1;
    for(let i=0;i<20;i++){
      const t=(low+high)*.5;
      if(cubic(t,.12,1)<progress)low=t;
      else high=t;
    }
    return cubic((low+high)*.5,.32,.26);
  }
  // Fit the tool's centre to the nearest edge inside the full pane.
  // A left-pinned tool may be entirely outside a right-hand side pane.
  // Translate its labels with that edge while the glass changes size.
  function workspaceBounds(small,large){
    const width=Math.min(small.width,large.width),height=Math.min(small.height,large.height);
    const x=small.left+(small.width-width)/2-large.left;
    const y=small.top+(small.height-height)/2-large.top;
    const left=Math.max(0,Math.min(x,large.width-width)),top=Math.max(0,Math.min(y,large.height-height));
    return {left,top,right:large.width-left-width,bottom:large.height-top-height,dx:x-left,dy:y-top};
  }
  function reframeGeometry(old,rect,calm,artwork){
    const dx=old.x-rect.x+(old.width-rect.width)/2;
    const dy=old.y-rect.y+(old.height-rect.height)/2;
    if(Math.abs(dx)+Math.abs(dy)+Math.abs(old.width-rect.width)<2)return null;
    // When a line wraps, transfer its centre but never distort the type.
    const sx=old.width/rect.width,sy=old.height/rect.height;
    const scale=calm?1:artwork?sx:Math.abs(sx/sy-1)<.06?
      Math.max(.6,Math.min(1.67,sy)):Math.max(.8,Math.min(1.25,sy));
    const travel=calm?Math.min(1,10/Math.max(1,Math.hypot(dx,dy))):1;
    const source={x:rect.x+dx*travel+(1-scale)*rect.width/2,y:rect.y+dy*travel+(1-scale)*rect.height/2,
      width:rect.width*scale,height:rect.height*scale};
    const offset=(x,y)=>x+'px '+y+'px';
    if(artwork&&scale>1){
      // Composite the larger sleeve down to its destination. Painting the
      // small jacket first and blowing it up re-rasterizes its shadows at
      // the same time the tool glass is first drawn.
      const size={width:source.width+'px',height:source.height+'px'};
      const start={...size,translate:offset(source.x-rect.x,source.y-rect.y),scale:1,borderRadius:old.radius+'px'};
      const end={...size,translate:offset((rect.width-source.width)/2,(rect.height-source.height)/2),
        scale:1/scale,borderRadius:rect.radius*scale+'px'};
      return {source,frames:[start,end]};
    }
    return {source,frames:[{translate:offset(dx*travel,dy*travel),scale},{translate:'0px 0px',scale:1}]};
  }
  // On a normal handoff the settings pane itself is the glass. Both sets
  // of real controls keep their native scale and never share a visible
  // frame. A calm handoff stays in place and uses opacity only.
  function workspaceFrames(forward,small,large,calm=false,smallRadius=18,largeRadius=18){
    const route=frames=>forward?frames:frames.reverse().map(frame=>({...frame,offset:1-frame.offset}));
    const lift=.17,spread=.58,settled=.89;
    const {dx,dy}=workspaceBounds(small,large);
    const sx=small.width/large.width,sy=small.height/large.height;
    const offset=(x,y)=>x+'px '+y+'px';
    const closed=calm?{}:{
      scale:sx+' '+sy,translate:offset(small.left-large.left,small.top-large.top),
      borderRadius:smallRadius/sx+'px / '+smallRadius/sy+'px'
    };
    const open=calm?{}:{scale:'1 1',translate:'0px 0px',borderRadius:largeRadius+'px'};
    const home=calm?{}:{translate:'0px 0px'},away=calm?{}:{translate:offset(-dx,-dy)};
    const fade=route([{offset:0,opacity:1},{offset:.43,opacity:0},{offset:1,opacity:0}]);
    const reveal=route([{offset:0,opacity:0},{offset:spread,opacity:0},{offset:settled,opacity:1},{offset:1,opacity:1}]);
    const cross=route([{offset:0,opacity:1},{offset:lift,opacity:1},{offset:spread,opacity:0},{offset:1,opacity:0}]);
    return {
      controls:calm?fade:cross,
      tool:calm?cross:route([
        {offset:0,opacity:1,...home},
        {offset:lift,opacity:.78,...home},
        {offset:.39,opacity:0},
        {offset:spread,opacity:0,...away},
        {offset:1,opacity:0,...away}
      ]),
      sheet:route([
        {offset:0,opacity:calm?0:1,visibility:'visible',...closed},
        {offset:lift,opacity:calm?0:1,...closed},
        {offset:spread,opacity:1,...open},
        {offset:1,opacity:1,visibility:'visible',...open}
      ]),
      quickText:calm?fade:null,
      editor:reveal
    };
  }
  // Counter the container's FLIP scale so controls and text keep their shape.
  function counterScaleFrames(x, y, steps = 12) {
    const sx = Math.max(.1, Number.isFinite(x) ? x : 1), sy = Math.max(.1, Number.isFinite(y) ? y : 1);
    return Array.from({length:steps+1},(_,i)=>{const p=i/steps;return {offset:p,scale:`${1/(sx+(1-sx)*p)} ${1/(sy+(1-sy)*p)}`};});
  }
  // Map a control's screen-space path back into its moving dock. Both layers
  // are compositor transforms: no layout reads while the transition runs.
  function controlFrames(from,to,{dock,swap,startOpacity=1,endOpacity=1,base,timeline}={}){
    const smooth=t=>t*t*(3-2*t);
    return Array.from({length:17},(_,i)=>{
      const t=i/16,q=1-smooth(t);
      const f=swap?1-smooth(Math.min(1,Math.max(0,(t-.14)/.72))):q;
      let dx=(from.x-to.x+(from.width-to.width)/2)*f;
      let dy=(from.y-to.y+(from.height-to.height)/2)*f;
      let sx=1+(from.width/to.width-1)*f,sy=1+(from.height/to.height-1)*f;
      if(dock){
        const {from:a,to:b}=dock;
        const px=1+(a.width/b.width-1)*q,py=1+(a.height/b.height-1)*q;
        dx=(dx-(a.x-b.x)*q-(to.x+to.width/2-b.x)*(px-1))/px;
        dy=(dy-(a.y-b.y)*q-(to.y+to.height/2-b.y)*(py-1))/py;
        sx/=px;sy/=py;
      }
      // CSS scale is applied outside any existing translateX(-50%).
      if(base){dx+=(1-sx)*base.e;dy+=(1-sy)*base.f;}
      const frame={offset:t,translate:`${dx}px ${dy}px`,scale:`${sx} ${sy}`};
      // In the two-part deck the secondary controls change rows and order.
      // Fade through their crossing while play/previous/next stay continuous.
      if(swap)frame.opacity=startOpacity*Math.max(0,1-4*t)+endOpacity*Math.max(0,4*t-3);
      else if(timeline||Math.abs(startOpacity-endOpacity)>.001){
        const distance=Math.abs(t-(timeline==='enter' ? .36 : .64));
        const under=timeline?1-.85*smooth(Math.max(0,1-distance/.31)):1;
        frame.opacity=(endOpacity+(startOpacity-endOpacity)*q)*under;
      }
      return frame;
    });
  }
  function createAnimator(read = element => getComputedStyle(element),easing=()=>ease) {
    const running = new Map(); let retargets = 0;
    function cancel(element) {
      const record = running.get(element); if (!record) return;
      running.delete(element);record.animation.onfinish=null;record.animation.oncancel=null;record.animation.cancel();record.cleanup?.();
    }
    function animate(element, from, to, duration = 280, cleanup, group = 'surface', frames, timingCurve) {
      if (!element?.animate) { cleanup?.(); return; }
      const replacing=running.has(element);
      if (replacing) {
        // CSS offset describes a motion path. The identically named field
        // in a keyframe is its timeline position. Preserve the new timing
        // when an entry animation hands the control to a space transition.
        const style = read(element);
        from = { ...from };
        for (const key of Object.keys(to)) {
          if (key === 'offset' || key === 'easing' || key === 'composite') continue;
          from[key] = style[key];
        }
        retargets++;
      }
      cancel(element);
      const sequence=frames?frames.map((frame,index)=>index===0&&replacing?{...frame,...from}:frame):[from,to];
      const animation = element.animate(sequence, { duration, easing:timingCurve||easing(), fill: 'both' });
      const record = { animation, cleanup, group }; running.set(element, record);
      animation.onfinish = () => {
        if (running.get(element) !== record) return;
        running.delete(element);animation.onfinish=null;animation.oncancel=null;animation.cancel();cleanup?.();
      };
      animation.oncancel=()=>{if(running.get(element)!==record)return;running.delete(element);animation.onfinish=null;animation.oncancel=null;cleanup?.();};
      return animation;
    }
    function clear(group) { for (const [element, record] of [...running]) if (!group || record.group === group) cancel(element); }
    return { animate, cancel, clear, current: element => running.get(element)?.animation, entries: group => [...running].filter(([,record])=>!group||record.group===group).map(([node])=>node), status: () => ({ active: running.size, retargets }) };
  }
  function createMarkerMotion(animator,measure=element=>element.getBoundingClientRect()) {
    const targets=new WeakMap();
    return function move(element,target,duration=240,immediate=false){
      if(!element||!target||!['x','y','width','height'].every(key=>Number.isFinite(target[key]))||target.width<=0||target.height<=0)return;
      const previous=targets.get(element);
      if(!immediate&&previous&&['x','y','width','height'].every(key=>previous[key]===target[key]))return;
      const from=previous?measure(element):null;
      // Commit the destination once, then animate its decoration in compositing.
      // Reading the displayed rectangle first keeps fast reversals continuous.
      animator.cancel(element);
      Object.assign(element.style,{left:target.x+'px',top:target.y+'px',width:target.width+'px',height:target.height+'px',transform:'none'});
      targets.set(element,{...target});
      if(immediate||!from||from.width<=0||from.height<=0)return;
      const to=measure(element),parent=element.offsetParent,parentBox=parent&&measure(parent);
      if(!to||to.width<=0||to.height<=0)return;
      const px=parentBox&&parent.offsetWidth>0?parentBox.width/parent.offsetWidth:1,py=parentBox&&parent.offsetHeight>0?parentBox.height/parent.offsetHeight:1;
      const dx=(from.x-to.x)/Math.max(.01,px),dy=(from.y-to.y)/Math.max(.01,py),sx=from.width/to.width,sy=from.height/to.height;
      if(Math.abs(dx)+Math.abs(dy)+Math.abs(sx-1)+Math.abs(sy-1)<.01)return;
      return animator.animate(element,{transform:`translate3d(${dx}px,${dy}px,0) scale(${sx},${sy})`},{transform:'translate3d(0,0,0) scale(1,1)'},duration,null,'marker');
    };
  }
  // A travelling cover keeps its original layout size. CSS scales its
  // shadows too. Express the intended screen pixels in the moving box's
  // local units. The inverse operation preserves them on interruption.
  function fitArtworkShadow(shadow,layout,displayed){
    if(!shadow||shadow==='none')return 'none';
    const scale=Math.sqrt((layout.width*layout.height)/(displayed.width*displayed.height));
    if(!Number.isFinite(scale)||scale<=0||Math.abs(scale-1)<.0001)return shadow;
    return shadow.replace(/(-?(?:\d*\.)?\d+(?:e[+-]?\d+)?)px/gi,
      (_,distance)=>Number((Number(distance)*scale).toFixed(4))+'px');
  }

  function artworkPath(from,to,fromRadius,toRadius,duration,travel,carried,focus=0){
    const start={x:from.x+from.width/2,y:from.y+from.height/2};
    const end={x:to.x+to.width/2,y:to.y+to.height/2};
    const dx=end.x-start.x,dy=end.y-start.y,distance=Math.hypot(dx,dy);
    const arc=Math.min(travel*4,distance*.14);
    const carry=Math.hypot(carried?.x||0,carried?.y||0)*duration/3;
    // A reversal can continue briefly along the old tangent before turning.
    const limit=carry>0?Math.min(1,Math.max(12,Math.min(64,distance*.28))/carry):0;
    const control=carried
      ? {x:start.x+carried.x*duration/3*limit,y:start.y+carried.y*duration/3*limit}
      : start;
    const approach=carried?{...end}:{x:end.x+(distance?dy/distance*arc:0),y:end.y-(distance?dx/distance*arc:0)};
    // A fading cover rises and shrinks before crossing the lyric baseline.
    // The same bend runs backwards on exit. All extra terms have zero
    // endpoint derivatives so an interruption can retain its live velocity.
    if(focus){
      const lift=Math.min(94,Math.max(0,-dy*focus)*.8);
      approach.y-=lift*16/3;
      approach.x-=dx*focus*.9;
    }
    const resize=(a,b,rate=0)=>{
      const delta=b-a,bend=delta*focus*.9;
      const tangent=Math.sign(rate)*Math.min(Math.abs(rate)*duration,a*.3,Math.max(5,Math.abs(delta)*1.75));
      return {value:t=>a+delta*t*t*(3-2*t)+(tangent+3*t*bend)*t*(1-t)**2,
        velocity:t=>(((delta+bend*(1-2*t))*6*t*(1-t)+tangent*(1-t)*(1-3*t))/duration)||0};
    };
    const widthCurve=resize(from.width,to.width,carried?.width);
    const heightCurve=resize(from.height,to.height,carried?.height);
    const velocity=t=>{
      const a=3*(1-t)**2/duration,b=6*(1-t)*t/duration;
      // The approach offset falls off before landing, leaving no final kick.
      const correction=6*t*(1-t)*(1-2*t)/duration;
      return {
        x:a*(control.x-start.x)+b*(end.x-control.x)+correction*(approach.x-end.x),
        y:a*(control.y-start.y)+b*(end.y-control.y)+correction*(approach.y-end.y),
        width:widthCurve.velocity(t),height:heightCurve.velocity(t)
      };
    };
    function point(t){
      const q=1-t,arcAmount=3*q*q*t*t;
      const coordinate=(a,b,c,d)=>q**3*a+3*q*q*t*b+(3*q*t*t+t**3)*c+arcAmount*(d-c);
      return {x:coordinate(start.x,control.x,end.x,approach.x),y:coordinate(start.y,control.y,end.y,approach.y),
        width:widthCurve.value(t),height:heightCurve.value(t)};
    }
    // Intersect a ray with the actual rounded sleeve. The same function also
    // covers a circular record and an oblong poster as their sizes change.
    function rim(t,angle,padding=0){
      const p=point(t),blend=t*t*(3-2*t);
      const a=p.width*.5,b=p.height*.5;
      const rx=Math.min(a,fromRadius[0]+(toRadius[0]-fromRadius[0])*blend);
      const ry=Math.min(b,fromRadius[1]+(toRadius[1]-fromRadius[1])*blend);
      const dx=Math.cos(angle),dy=Math.sin(angle),u=Math.abs(dx),v=Math.abs(dy);
      let hit=Math.min(a/u,b/v);
      if(rx>.01&&ry>.01&&hit*u>a-rx&&hit*v>b-ry){
        const x=(a-rx)/rx,y=(b-ry)/ry,ux=u/rx,uy=v/ry;
        const d=ux*ux+uy*uy,dot=x*ux+y*uy;
        hit=(dot+Math.sqrt(Math.max(0,dot*dot-d*(x*x+y*y-1))))/d;
      }
      return {x:p.x+(hit+padding)*dx,y:p.y+(hit+padding)*dy};
    }
    const frames=Array.from({length:25},(_,i)=>{
      const t=i/24,smooth=t*t*(3-2*t);
      const {x,y,width,height}=point(t);
      const sx=width/from.width,sy=height/from.height;
      const rx=(fromRadius[0]+(toRadius[0]-fromRadius[0])*smooth)/sx;
      const ry=(fromRadius[1]+(toRadius[1]-fromRadius[1])*smooth)/sy;
      return {offset:t,transform:`translate3d(${x-width/2-from.x}px,${y-height/2-from.y}px,0) scale(${sx},${sy})`,borderRadius:`${rx}px / ${ry}px`};
    });
    return {frames,velocity,point,rim,focus};
  }
  // Turn mostly while the sleeve is round. The cover's corners stay filled
  // even for a near-half-turn or a reversal partway through pressing a disc.
  function pressingAt(t,from,toAngle,roundness,labelScale=1){
    const disc=Number.isFinite(toAngle);
    const u=t*t*(3-2*t);
    const turn=disc?u*u:1-(1-u)**2;
    const delta=(disc?toAngle:0)-from.angle;
    const angle=from.angle+Math.atan2(Math.sin(delta),Math.cos(delta))*turn;
    const opacity=from.opacity+(Number(disc)-from.opacity)*u;
    const extra=Math.abs(Math.cos(angle))+Math.abs(Math.sin(angle))-1;
    const scale=1+Math.max(0,extra)*(1-Math.min(1,Math.max(0,roundness)));
    const start=Math.min(1,from.scale),end=disc?labelScale:1;
    const size=start+(end-start)*u;
    return {angle,opacity,scale:t===0?from.scale:scale*size};
  }
  if (typeof module === 'object' && module.exports) { module.exports = { createAnimator, createFrameBatch, createArrivalClock, createMarkerMotion,workspaceTime,workspaceBounds,workspaceFrames,reframeGeometry,counterScaleFrames,motionProfile,artworkPath,fitArtworkShadow,pressingAt,controlFrames }; return; }
  const profile=()=>motionProfile(state.motionStyle),timing=kind=>profile()[kind]||profile().page;
  // A feature stage includes the sung line in the bitmap. Cut over to live
  // text at one shared boundary, including when motion speed changes.
  const cueRelease=()=>Math.floor(timing('mode')*.39);
  function applyProfile(){const p=profile();for(const key of ['hover','menu','exit','page','lyric','mode','artwork','scene'])document.documentElement.style.setProperty('--motion-'+key,p[key]+'ms');document.documentElement.style.setProperty('--motion-ease',p.easing);document.documentElement.style.setProperty('--spring',p.easing);document.documentElement.style.setProperty('--ui-ease-flow',p.easing);}
  const requestFrame = createFrameBatch({
    next: callback => requestAnimationFrame(callback), cancel: id => cancelAnimationFrame(id),
    later: (callback, delay) => root.setTimeout?.(callback, delay), cancelLater: id => root.clearTimeout?.(id),
    now: () => performance.now(), reportError: error => root.reportError(error)
  });
  const animator = createAnimator(undefined,()=>profile().easing);
  const moveMarker=createMarkerMotion(animator);
  let indicator, navigation, installed = false, artwork=null, ghostFrame = null, settingsFrame = null, spaceCommit=false;
  const frameClock={
    next:cb=>root.requestAnimationFrame(cb),cancel:id=>root.cancelAnimationFrame(id),
    later:(cb,ms)=>root.setTimeout(cb,ms),cancelLater:id=>root.clearTimeout(id)
  };
  let arrival, pageClock, sheetClock, layoutClock;
  const layoutEffects=new Set();
  const layoutEasing='cubic-bezier(.2,.77,.22,1)';
  // A resize of the listening area may be requested by several owners in
  // one task. CSS transitions, the projected cover and text start together.
  function alignLayout(...effects){
    const visible=effects.filter(fx=>fx&&fx.playState!=='idle');
    if(!visible.length||!allowed())return;
    if(!layoutClock?.active||layoutClock.elapsed>0){
      layoutClock?.release();
      layoutClock=createArrivalClock(frameClock,Math.min(100,timing('menu')*.52));
    }
    for(const fx of visible){
      layoutClock.hold(fx);
      // The compositor can outlive the shared startup clock. Keep ownership
      // until the effect ends so a live motion preference can stop it too.
      if(layoutEffects.has(fx))continue;
      layoutEffects.add(fx);
      const forget=()=>layoutEffects.delete(fx);
      fx.finished.then(forget,forget);
    }
  }
  const muted = new Set();
  const segments = [];
  const allowed = () => typeof motionAllowed === 'function' && motionAllowed() && document.visibilityState === 'visible';
  const box = node => { const r = node?.getBoundingClientRect(); return r && r.width > 1 && r.height > 1 ? { x: r.x, y: r.y, width: r.width, height: r.height } : null; };
  function visibleBox(node,ignoreOwnMute=false){
    if(!node)return null;
    const style=getComputedStyle(node);
    return style.display!=='none'&&style.visibility!=='hidden'&&(ignoreOwnMute&&muted.has(node)||Number(style.opacity||1)>.015)?box(node):null;
  }
  function unmuteArtwork(){
    for(const node of muted){
      node.classList.remove('motion-artwork-muted');
      if(node.id==='cover')node.closest('#coverWrap')?.classList.remove('motion-muted-frame');
    }
    muted.clear();
  }
  function muteArtwork(node){
    if(!node)return;
    node.classList.add('motion-artwork-muted');muted.add(node);
    if(node.id==='cover')node.closest('#coverWrap')?.classList.add('motion-muted-frame');
  }
  function clearArtwork() {
    ghostFrame?.(); ghostFrame = null;
    const moving=artwork;artwork=null;
    if(moving){
      root.clearTimeout?.(moving.deadline);
      moving.stopPressing?.();animator.cancel(moving.copy);moving.copy.remove();moving.stopTrail?.();moving.release?.();moving.resolve?.();
    }
    unmuteArtwork();
  }
  function artworkSurface(reference){
    const value=typeof reference==='function'?reference():reference;
    const surface=typeof value==='string'?{node:document.querySelector(value)}:value;
    if(!surface)return null;
    // Standard and immersive reuse #cover. Its temporary mute must not
    // turn a real destination into a fade-out, even on a quick reversal.
    const rect=surface.rect||visibleBox(surface.node,true);
    return rect?{...surface,rect}:null;
  }
  function cornerRadii(node,rect,value){
    const [rx='0',ry=rx]=(value||getComputedStyle(node).borderTopLeftRadius||'0').split(' ');
    const scale=(term,length,layout)=>Math.max(0,Math.min(length/2,(parseFloat(term)||0)*(term.endsWith('%')?length/100:length/layout)));
    return [scale(rx,rect.width,value?rect.width:node.offsetWidth||rect.width),scale(ry,rect.height,value?rect.height:node.offsetHeight||rect.height)];
  }
  function artworkCopy(source){
    const {node,image}=source;
    const copy=image?document.createElement('div'):node.cloneNode(true);
    if(image){
      const print=document.createElement('div'),face=document.createElement('img');
      print.className='motion-artwork-print';
      face.className='motion-artwork-face';face.alt='';
      face.onerror=()=>{
        face.onerror=null;
        const track=state.tracks[state.current];
        if(track?.id===source.trackId&&track.coverUrl)face.src=root.RecordArt.artwork({...track,coverUrl:''});
      };
      face.src=image;
      print.append(face);copy.append(print);
    }
    copy.classList.remove('motion-artwork-muted');copy.classList.add('motion-artwork');copy.removeAttribute('id');
    for(const child of copy.querySelectorAll('[id]'))child.removeAttribute('id');
    copy.setAttribute('aria-hidden','true');copy.inert=true;
    const style=node&&getComputedStyle(node);
    Object.assign(copy.style,{position:'fixed',inset:'auto',margin:'0',transition:'none',transform:'none',translate:'none',scale:'none',rotate:'none',
      boxShadow:(source.frame?getComputedStyle(source.frame):style)?.boxShadow||'none',transformOrigin:'0 0',pointerEvents:'none',
      backgroundImage:image?'none':style.backgroundImage,backgroundColor:image?'var(--bg-surface)':style.backgroundColor,objectFit:'cover',overflow:'hidden'});
    return copy;
  }
  function pressingLayer(copy){
    const face=copy.querySelector('.motion-artwork-face');
    if(!face)return null;
    let grooves=copy.querySelector('.motion-artwork-pressing');
    if(!grooves){
      grooves=document.createElement('div');grooves.className='motion-artwork-pressing';
      face.parentElement.classList.add('motion-wax');
      face.after(grooves);
    }
    return {face,grooves};
  }
  function freezePressing(snapshot){
    if(!snapshot?.pressing)return;
    const {face,grooves}=snapshot.pressing;
    const transform=getComputedStyle(face).transform;
    const matrix=new DOMMatrixReadOnly(transform==='none'?undefined:transform);
    const opacity=Number(getComputedStyle(grooves).opacity);
    face.style.transform=transform;face.style.borderRadius=(opacity*50)+'%';grooves.style.opacity=opacity;
    snapshot.stopPressing?.();
    return {angle:Math.atan2(matrix.b,matrix.a),opacity,scale:Math.hypot(matrix.a,matrix.b)};
  }
  function animatePressing(snapshot,destination,path,endRadius,duration){
    const {copy,radius}=snapshot;
    if(!snapshot.press&&!Number.isFinite(destination.discAngle))return;
    snapshot.pressing=pressingLayer(copy);
    if(!snapshot.pressing)return;
    const {face,grooves}=snapshot.pressing;
    const start=snapshot.press||{angle:0,opacity:0,scale:1};
    const turns=[],fades=[];
    for(const {offset:t} of path.frames){
      const u=t*t*(3-2*t),shape=path.point(t);
      const rx=radius[0]+(endRadius[0]-radius[0])*u,ry=radius[1]+(endRadius[1]-radius[1])*u;
      const {angle,scale,opacity}=pressingAt(t,start,destination.discAngle,2*Math.min(rx/shape.width,ry/shape.height),destination.labelScale);
      turns.push({offset:t,borderRadius:(opacity*50)+'%',transform:`rotate(${angle}rad) scale(${scale})`});
      fades.push({offset:t,opacity});
    }
    const timing={duration,easing:'linear',fill:'both'};
    const spin=face.animate(turns,timing),shine=grooves.animate(fades,timing);
    snapshot.pressingAnimations=[spin,shine];
    snapshot.stopPressing=()=>{spin.cancel();shine.cancel();};
  }
  function captureArtwork(reference) {
    const track=state.tracks[state.current];
    if(!allowed()||!track){clearArtwork();return null;}
    const previous=!reference?.fromActivation&&artwork?.trackId===track.id?artwork:null;
    const displayed=previous&&box(previous.copy);
    const source=artworkSurface(reference);
    if(!displayed&&!source){clearArtwork();return null;}
    const from=displayed||source.rect;
    const radius=displayed?cornerRadii(previous.copy,from):cornerRadii(source.frame||source.node,from,source.radius);
    const progress=previous?.animation?.effect?.getComputedTiming().progress;
    const velocity=progress!=null&&previous.path?previous.path.velocity(progress):previous?.velocity;
    const displayStyle=displayed&&getComputedStyle(previous.copy);
    const frame=source?.node?.id==='cover'?source.node.closest('#coverWrap'):null;
    const revealing=animator.current(frame)?.id==='cover-arrival';
    const opacity=displayed?Number(displayStyle.opacity):source.dissolve?0:revealing?Number(getComputedStyle(frame).opacity):1;
    const shadow=displayed&&fitArtworkShadow(displayStyle.boxShadow,from,previous.from);
    // A dedicated face keeps its picture independent of the page's theme,
    // inherited button styles and the play/hover controls on the original.
    const copy=displayed?previous.copy:artworkCopy({...source,image:root.RecordArt?.artwork(track),trackId:track.id});
    const press=displayed?freezePressing(previous):Number.isFinite(source.discAngle)?{angle:source.discAngle,opacity:1,scale:source.labelScale||1}:null;
    if(displayed){
      ghostFrame?.();ghostFrame=null;
      root.clearTimeout?.(previous.deadline);
      artwork=null;animator.cancel(copy);previous.stopTrail?.();previous.release?.();previous.resolve?.();unmuteArtwork();
      copy.style.boxShadow=shadow;
    }else{
      clearArtwork();document.body.append(copy);
    }
    Object.assign(copy.style,{left:`${from.x}px`,top:`${from.y}px`,width:`${from.width}px`,height:`${from.height}px`,borderRadius:`${radius[0]}px / ${radius[1]}px`,opacity});
    const print=copy.querySelector?.('.motion-artwork-print');
    if(print)print.style.transform=`scaleY(${from.height/from.width})`;
    const pressing=press&&pressingLayer(copy);
    if(pressing){
      pressing.face.style.transform=`rotate(${press.angle}rad) scale(${press.scale})`;
      pressing.face.style.borderRadius=(press.opacity*50)+'%';
      pressing.grooves.style.opacity=press.opacity;
    }
    muteArtwork(source?.node);
    return artwork={from,trackId:track.id,copy,radius,velocity,opacity,press,pressing,dissolve:source?.dissolve};
  }
  function alignArtwork(clock,art,duration) {
    if(!clock?.active||!art?.animation)return;
    clock.hold(art.animation);
    for(const track of art.pressingAnimations||[])clock.hold(track);
    root.clearTimeout(art.deadline);
    art.deadline=root.setTimeout(()=>{if(artwork===art)clearArtwork();},duration+980);
  }
  function moveArtwork(snapshot, reference, duration=timing('artwork'),immediate=false,clock) {
    if(!snapshot)return Promise.resolve();
    if(snapshot.completion)return snapshot.completion;
    ghostFrame?.();ghostFrame=null;
    return snapshot.completion=new Promise(resolve=>{
      snapshot.resolve=resolve;
      // Cleanup must also run when a compositor flight never dispatches finish.
      snapshot.deadline=root.setTimeout?.(()=>{if(artwork===snapshot)clearArtwork();},duration+(clock?980:80));
      const start=()=>{
        if(artwork!==snapshot){resolve();return;}
        ghostFrame=null;
        if(!allowed()||state.tracks[state.current]?.id!==snapshot.trackId){clearArtwork();return;}
        const destination=artworkSurface(reference);
        const {from,copy,radius,velocity,opacity}=snapshot;
        if(!destination){
          if(!opacity){clearArtwork();return;}
          snapshot.animation=animator.animate(copy,{opacity,transform:'translate3d(0,0,0) scale(1)'},
            {opacity:0,transform:`translate3d(${from.width*.016}px,${from.height*.016-8}px,0) scale(.968)`},
            Math.min(duration,260),()=>{if(artwork===snapshot)clearArtwork();},'artwork');
          alignArtwork(clock,snapshot,duration);
          return;
        }
        const {rect:to,node}=destination;
        const endRadius=cornerRadii(destination.frame||node,to,destination.radius);
        const resize=Math.hypot(to.width-from.width,to.height-from.height);
        const travel=Math.hypot(to.x-from.x+(to.width-from.width)*.5,to.y-from.y+(to.height-from.height)*.5);
        if(opacity>.99&&travel+resize+Math.hypot(endRadius[0]-radius[0],endRadius[1]-radius[1])<1){
          clearArtwork();return;
        }
        const shadow=destination.dissolve?'none':getComputedStyle(destination.frame||node).boxShadow;
        muteArtwork(node);
        if(!snapshot.release)snapshot.release=destination.hide?.();
        const distance=Math.max(travel,resize);
        const length=Math.round(duration*(.65+.35*Math.min(1,distance/380)));
        const focus=destination.dissolve?1:snapshot.dissolve?-1:0;
        const path=artworkPath(from,to,radius,endRadius,length,profile().travel,velocity,focus);
        snapshot.duration=length;
        snapshot.path=path;
        const frames=path.frames;
        if(destination.dissolve||opacity<1){
          const end=destination.dissolve?0:1;
          // Give the lyrics a clear centre before the trail reaches them.
          // On reversal opacity starts exactly where the interrupted take left it.
          for(const frame of frames){
            const t=Math.min(1,frame.offset/(destination.dissolve ? .66 : .78));
            frame.opacity=opacity+(end-opacity)*t*t*(3-2*t);
          }
        }
        // The moving cover casts a soft shadow in transit and hands the
        // edge back to the destination's material before the copy disappears.
        frames[0].boxShadow=copy.style.boxShadow;
        const middle=frames[Math.floor(frames.length/2)];
        middle.boxShadow=fitArtworkShadow('0 14px 34px rgba(10,12,14,.24),0 3px 8px rgba(10,12,14,.12)',from,path.point(middle.offset));
        frames.at(-1).boxShadow=fitArtworkShadow(shadow,from,to);
        animatePressing(snapshot,destination,path,endRadius,length);
        snapshot.animation=animator.animate(copy,frames[0],frames.at(-1),length,()=>{if(artwork===snapshot)clearArtwork();},'artwork',frames,'linear');
        alignArtwork(clock,snapshot,duration);
        if(snapshot.animation)snapshot.stopTrail=root.ParticleMotes?.followArtwork(path,
          ()=>snapshot.animation.effect?.getComputedTiming().progress??0
        );
      };
      if(immediate)start();else ghostFrame=requestFrame(start);
    });
  }
  const spaceControls='#play,#previous,#next,#likeButton,#currentTime,.bookmark-timeline,#duration,#queueButton,#listeningToolsButton,#playbackRate,#playMode,#recommendPlay,#volumeMute,#volume,#volumeValue,#duetPin,#noiseQuick,#transportFx,#sleepTimer';
  const dockSelector='#playerView .transport';
  function controlLayout(){
    const layout=new Map();
    for(const node of document.querySelectorAll(spaceControls)){
      const rect=box(node);
      if(!rect)continue;
      const style=getComputedStyle(node);
      if(style.visibility!=='hidden')layout.set(node,{rect,opacity:Number(style.opacity)});
    }
    return layout;
  }
  const spaceSurfaces='#playerView .track-copy,#focusLyric,#lyricStageBody,#performanceStage .performance-poem,#performanceStage .folio-stage,#performanceStage .bound-book,#prismStageField,#chatStage,#pvStageCaption,#collageViewport,#vinylRoom .record-shelf,#deckModel,#vinylRoom .now-record';
  // The standard and immersive views use different lyric elements. Track the
  // painted words, since their containing blocks can span the whole window.
  function sungLine(){
    const mode=document.body.dataset.playerShell;
    const ids=mode==='standard'?['miniLyric','miniLyricNext']:mode==='immersive'?['focusLyricMain','focusLyricNext']:[];
    if(!ids.length||state.motionStyle==='calm')return [];
    return ids.map(id=>{
      const el=document.getElementById(id);
      if(!visibleBox(el)||!el.textContent.trim())return null;
      const range=document.createRange();range.selectNodeContents(el);
      const r=range.getBoundingClientRect();
      if(!r.width||!r.height)return null;
      return {el,text:el.textContent.trim(),x:r.x+r.width/2,y:r.y+r.height/2,size:parseFloat(getComputedStyle(el).fontSize)};
    });
  }
  function prepareSpace(reference,hold,interrupted=false){
    layoutClock?.release();
    arrival?.release();
    const controls=controlLayout();
    const dock=visibleBox(document.querySelector(dockSelector));
    const vinyl=document.body.classList.contains('listening-vinyl');
    const surfaces=new Map();
    for(const node of document.querySelectorAll(spaceSurfaces)){
      const rect=visibleBox(node);if(!rect)continue;
      surfaces.set(node,{rect,opacity:Number(getComputedStyle(node).opacity)});
    }
    const stage=document.getElementById('performanceStage');
    const stageAlpha=stage&&!stage.hidden?Number(getComputedStyle(stage).opacity):0;
    const reader=document.getElementById('lyricStage');
    const readerOpacity=visibleBox(reader)?Number(getComputedStyle(reader).opacity):0;
    const lines=sungLine(),focused=document.activeElement;
    const captured=captureArtwork(reference);
    if(captured)captured.release=hold?.();
    const snapshot={controls,dock,vinyl,surfaces,lines,focused,artwork:captured,reader,readerOpacity,stage,stageAlpha,interrupted};
    animator.clear('track');
    animator.clear('space');
    return snapshot;
  }
  function commitSpace(update){
    const stage=document.querySelector('#playerView .player-stage');
    spaceCommit=true;stage?.classList.add('space-committing');
    try{return update();}
    catch(error){cancelSpace();throw error;}
    finally{spaceCommit=false;stage?.classList.remove('space-committing');}
  }
  function leaveStage({departure,stageAlpha},moving){
    if(!departure)return;
    const {sheet,restore}=departure;
    sheet.classList.add('stage-departure');
    document.querySelector('#playerView .player-stage').append(sheet);
    restore?.();
    const start={opacity:stageAlpha,scale:1},end={opacity:0,scale:1.018};
    const fade=animator.animate(sheet,start,end,cueRelease(),()=>sheet.remove(),'space',null,
      'cubic-bezier(.36,.08,.73,.84)');
    if(fade){fade.id='stage-departure';moving.push(fade.finished);}
  }
  function enterStage({stage,stageAlpha,surfaces},duration,moving){
    if(!stage||stage.hidden||stageAlpha>=.99)return;
    // Cross the two rooms in place. Never translate or zoom the stage edge.
    const wall=document.getElementById('collageViewport');
    const before=wall?.hidden&&surfaces.get(wall);
    const start={opacity:stageAlpha},end={opacity:1};
    const frames=before?[start,{offset:.30,opacity:0},{offset:.46,opacity:.28},{offset:.75,opacity:.88},end]:null;
    const show=animator.animate(stage,start,end,duration,null,'space',frames,before?'linear':'cubic-bezier(.28,.16,.2,1)');
    if(show){show.id='stage-arrival';moving.push(show.finished);}
    if(!before)return;
    const host=wall.parentElement,tools=document.getElementById('collageTools');
    const wasInert=wall.inert,toolsInert=tools.inert;
    const release=root.LyricBackdrop?.retain(host,'collage');
    wall.inert=tools.inert=true;
    host.classList.add('wall-leaving');
    const cleanup=()=>{
      host.classList.remove('wall-leaving');
      wall.inert=wasInert;
      tools.inert=toolsInert;
      release?.();
    };
    // Keep both nodes logically hidden. Neither the outgoing search input
    // nor a poster underneath the stage can accept pointer or keyboard input.
    const fade=(node,opacity,done)=>{
      const parts=[{opacity},{opacity:0,offset:.30},{opacity:0}];
      const leave=animator.animate(node,parts[0],parts[2],duration,done,'space',parts,'linear');
      if(leave){leave.id='wall-departure';moving.push(leave.finished);}
    };
    fade(tools,1);
    fade(wall,before.opacity,cleanup);
  }
  function finishSpace(snapshot,reference,direction){
    if(!snapshot)return Promise.resolve();
    if(!allowed()){if(snapshot.artwork===artwork)clearArtwork();return Promise.resolve();}
    const moving=[];
    // Read the destination positions before starting any of the animations.
    const controls=controlLayout();
    const dockNode=document.querySelector(dockSelector),endDock=visibleBox(dockNode);
    const changed=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.width-b.width,a.height-b.height)>.5;
    const dock=snapshot.dock&&endDock&&changed(snapshot.dock,endDock)
      ?{from:snapshot.dock,to:endDock}:null;
    const vinyl=document.body.classList.contains('listening-vinyl'),deckChange=snapshot.vinyl!==vinyl;
    const transform=dock&&getComputedStyle(dockNode).transform;
    const base=transform&&transform!=='none'?new DOMMatrixReadOnly(transform):null;
    const arriving=[];
    for(const node of document.querySelectorAll(spaceSurfaces)){
      const to=visibleBox(node);if(!to)continue;
      const from=snapshot.surfaces.get(node),style=getComputedStyle(node);
      if(from&&Math.hypot(from.rect.x-to.x,from.rect.y-to.y)<.5&&Math.abs(from.opacity-Number(style.opacity))<.01)continue;
      arriving.push({node,to,from,opacity:style.opacity,translate:style.translate});
    }
    // After a redirect the previous frame is already visible. Follow the
    // latest target on the compositor without holding another cold start.
    const redirected=snapshot.interrupted;
    // With no live sleeve at the destination, the poster belongs to the
    // departing wall. Restore it before the wall's first compositor frame.
    if(snapshot.artwork&&snapshot.stage&&!snapshot.stage.hidden&&
       snapshot.surfaces.has(document.getElementById('collageViewport'))&&!artworkSurface(reference)){
      if(snapshot.artwork===artwork)clearArtwork();
      snapshot.artwork=null;
    }
    const travel=redirected?timing('page'):snapshot.artwork?.release?Math.min(330,timing('artwork')):timing('artwork');
    if(snapshot.artwork)moving.push(moveArtwork(snapshot.artwork,reference,travel,true));
    const duration=redirected?timing('page'):Math.max(timing('page'),snapshot.artwork?.duration??timing('mode'));
    leaveStage(snapshot,moving);
    enterStage(snapshot,duration,moving);
    const {reader,readerOpacity,retainedCue}=snapshot;
    const handoff=cueRelease()/duration;
    const reveal=(start,end)=>[{...start,opacity:0},{offset:handoff,opacity:0},{offset:.73,opacity:Number(end.opacity)*.78},end];
    if(snapshot.lines?.length){
      sungLine().forEach((to,i)=>{
        const from=snapshot.lines[i];
        if(!from||!to||from.el===to.el||from.text!==to.text)return;
        const dx=from.x-to.x,dy=from.y-to.y;
        if(Math.hypot(dx,dy)<8)return;
        const el=to.el;
        // Leave karaoke masks and timing on the destination DOM.
        const start={translate:dx+'px '+dy+'px',scale:Math.min(1.45,Math.max(.7,from.size/to.size))};
        const line=animator.animate(el,start,{translate:'0px 0px',scale:1},duration,null,'space',null,'cubic-bezier(.29,.09,.21,1)');
        if(line){line.id='sung-line-flight';moving.push(line.finished);}
      });
    }
    if(reader){
      const open=reader.classList.contains('open');
      const destination=Number(open);
      if(Math.abs(destination-readerOpacity)>.01){
        reader.classList.toggle('motion-reading-outgoing',!open);
        const animation=animator.animate(reader,{opacity:readerOpacity},{opacity:destination},duration,
          ()=>reader.classList.remove('motion-reading-outgoing'),'space',retainedCue&&open?reveal({},{opacity:1}):null,
          retainedCue&&open?'linear':'cubic-bezier(.34,.22,.24,1)');
        if(animation)moving.push(animation.finished);
      }
    }
    const playFrames=(node,frames)=>{
      const animation=animator.animate(node,frames[0],frames.at(-1),duration,null,'space',frames,'linear');
      if(animation)moving.push(animation.finished);
    };
    if(dock)playFrames(dockNode,controlFrames(dock.from,dock.to,{base}));
    for(const [node,{rect:to,opacity}] of controls){
      const before=snapshot.controls.get(node);
      if(!before){
        if(deckChange)playFrames(node,[{opacity:0},{offset:.68,opacity:0},{opacity}]);
        continue;
      }
      if(node.contains(snapshot.focused)&&document.activeElement!==snapshot.focused)snapshot.focused.focus({preventScroll:true});
      const from=before.rect,parent=dock&&dockNode.contains(node)?dock:null;
      if(!parent&&!changed(from,to)&&Math.abs(before.opacity-opacity)<.01)continue;
      const swap=deckChange&&node.matches('#likeButton,#queueButton,#listeningToolsButton,#playbackRate');
      const timeline=deckChange&&node.matches('.bookmark-timeline,#currentTime,#duration')&&(vinyl?'enter':'leave');
      playFrames(node,controlFrames(from,to,{dock:parent,swap,timeline,startOpacity:before.opacity,endOpacity:opacity}));
    }
    for(const {node,to,from,opacity,translate} of arriving){
      const start={opacity:from?.opacity??Number(opacity)*(node.id==='lyricStageBody'?1:.68)},end={opacity};
      if(!from&&(node.id==='deckModel'||node.id==='collageViewport'))start.opacity=.16;
      if(translate==='none'&&node.id!=='deckModel'&&node.id!=='collageViewport'){
        start.translate=from?`${from.rect.x-to.x}px ${from.rect.y-to.y}px`:`0px ${profile().travel*.75*direction}px`;
        end.translate='0px 0px';
      }
      const waitForCue=retainedCue&&!from&&node.matches('.track-copy,#focusLyric,#collageViewport,.now-record');
      const animation=animator.animate(node,start,end,duration,null,'space',waitForCue?reveal(start,end):null,
        waitForCue?'linear':from?'cubic-bezier(.333,0,.667,1)':undefined);
      if(animation){
        if(node.id==='deckModel')animation.id='turntable-entry';
        moving.push(animation.finished);
      }
    }
    if(!snapshot.artwork){
      const destination=artworkSurface(reference)?.node;
      if(destination&&visibleBox(destination)){
        // The title and artwork should enter together after the last painted
        // lyric. Include the glow, or it outlines an empty sleeve for a frame.
        const frame=retainedCue&&destination.id==='cover'?destination.closest('#coverWrap'):null;
        const target=frame||destination,opacity=getComputedStyle(target).opacity;
        const animation=animator.animate(target,{opacity:Number(opacity)*.38},{opacity},duration,null,'space',
          frame?reveal({},{opacity}):null,frame?'linear':undefined);
        if(animation){
          if(frame)animation.id='cover-arrival';
          moving.push(animation.finished);
        }
      }
    }
    const art=snapshot.artwork;
    // Text, artwork, controls and any incoming scene share time from the
    // first painted frame, including a route with no cover at either end.
    // This keeps a first raster from skipping the middle of the gesture.
    const surfaces=animator.entries('space');
    if((!redirected||retainedCue)&&(art?.animation||surfaces.length)){
      arrival=createArrivalClock(frameClock,Math.min(112,duration*.36));
      for(const node of surfaces)arrival.hold(animator.current(node));
      alignArtwork(arrival,art,duration);
    }
    return Promise.allSettled(moving);
  }
  function cancelSpace(preserveArtwork=false){
    arrival?.release();
    animator.clear('space');
    if(!preserveArtwork)clearArtwork();
  }
  let departingCover=null;
  function trackSurfaces(){
    const {singleMode,playbackView}=document.body.dataset;
    if(state.activeView!=='player')return {cover:document.getElementById('miniPlayerCover'),title:document.getElementById('miniPlayerTitle')};
    if(playbackView==='collage'||singleMode==='vinyl')return {};
    if(singleMode==='lyrics')return {cover:document.getElementById('readingRecordArt'),title:document.getElementById('readingRecordTitle')};
    if(singleMode==='stage')return {cover:document.getElementById('stageRecordArt'),title:document.getElementById('stageRecordTitle')};
    return {cover:document.querySelector('#cover .cover-art'),title:document.getElementById('trackTitle')};
  }
  function captureTrack(nextId){
    if(!allowed()||document.body.classList.contains('app-booting')||!state.tracks[state.current]||state.tracks[state.current].id===nextId)return null;
    const {cover,title}=trackSurfaces();
    const ongoing=departingCover&&getComputedStyle(departingCover).opacity>.65?departingCover:null;
    const source=artwork?.copy||ongoing||(visibleBox(cover)?cover:null);
    const rect=box(source);
    const style=source&&getComputedStyle(source);
    const opacity=style?.opacity||'1',clipPath=style?.clipPath||'none';
    if(source===artwork?.copy)freezePressing(artwork);
    const copy=rect?artworkCopy({node:source}):null;
    const radius=rect?cornerRadii(source.closest?.('#cover')||source,rect):null;
    clearArtwork();animator.clear('track');
    if(copy){
      copy.classList.remove('motion-artwork');copy.classList.add('track-artwork-outgoing');
      Object.assign(copy.style,{left:`${rect.x}px`,top:`${rect.y}px`,width:`${rect.width}px`,height:`${rect.height}px`,
        borderRadius:`${radius[0]}px / ${radius[1]}px`});
      document.body.append(copy);departingCover=copy;
    }
    return {copy,cover,title,opacity,clipPath};
  }
  function finishTrack(snapshot,direction=1){
    if(!snapshot)return;
    const {copy,cover,title,opacity,clipPath}=snapshot;
    const duration=timing('artwork');
    if(copy){
      const cleanup=()=>{copy.remove();if(departingCover===copy)departingCover=null;};
      if(!allowed()){cleanup();return;}
      const last={opacity:0,translate:`${direction*-profile().travel*2}px 0px`,clipPath:direction>0?'inset(0 96% 0 0)':'inset(0 0 0 96%)'};
      animator.animate(copy,{opacity,translate:'0px 0px',clipPath:clipPath==='none'?'inset(0)':clipPath},last,duration,cleanup,'track');
    }
    if(visibleBox(cover))animator.animate(cover,{opacity:.82,scale:'1.035'},{opacity:1,scale:'1'},duration,null,'track');
    if(visibleBox(title))animator.animate(title,{opacity:.52,translate:`0px ${profile().travel*direction}px`},{opacity:1,translate:'0px 0px'},timing('page'),null,'track');
  }
  function playbackIcon(node){
    if(!allowed()||!visibleBox(node)||document.body.classList.contains('app-booting'))return;
    animator.animate(node,{scale:'.92',opacity:.65},{scale:'1',opacity:1},timing('hover'),null,'playback');
  }
  // A page switch replaces the full transport with a second, smaller DOM
  // surface. Only the primary buttons have a stable one-to-one correspondence.
  function pageTransport(view){
    const player=view==='player';
    const bar=document.querySelector(player?dockSelector:'#miniPlayer');
    const rect=visibleBox(bar);
    if(!rect)return null;
    const controls=(player?['previous','play','next']:['miniPrevious','miniPlay','miniNext']).map(id=>{
      const node=document.getElementById(id);
      return {node,rect:visibleBox(node)};
    });
    return {bar,rect,controls};
  }
  function carryTransport(from,view,clock,duration){
    // The artwork task runs first and needs the mini cover's *final* box.
    requestFrame(()=>{
      if(pageClock!==clock||!clock.active||!allowed())return;
      const next=pageTransport(view);
      if(!next)return;
      if(!from){
        if(view!=='player')clock.hold(animator.animate(next.bar,{opacity:.42,translate:'0px 7px'},{opacity:1,translate:'0px 0px'},duration,null,'page'));
        return;
      }
      const {bar,rect:to,controls}=next;
      const transform=getComputedStyle(bar).transform;
      const base=transform!=='none'?new DOMMatrixReadOnly(transform):null;
      // A compact or two-level console changes row count. Keep its final
      // proportions in that case and only bridge the primary control centres.
      // Use the current mix of controls; an icon removed or reordered by the
      // listener must not acquire its own duplicate for the transition.
      const controlsToReveal=view==='player'
        ? ':scope > .timeline-row, :scope > .controls-row > .transport-cluster > :not(#play,#previous,#next,[hidden])'
        : ':scope > :not(.mini-player-actions), #miniQueue';
      const secondaries=[...bar.querySelectorAll(controlsToReveal)].filter(el=>el.getClientRects().length);
      const matched=Math.abs(from.rect.height/to.height-1)<.36&&Math.abs(from.rect.width/to.width-1)<.46;
      const dock=matched?{from:from.rect,to}:null;
      const move=(node,frames)=>{
        const effect=animator.animate(node,frames[0],frames.at(-1),duration,null,'page',frames,'linear');
        if(effect)effect.id='page-transport';
        clock.hold(effect);
      };
      if(dock)move(bar,controlFrames(dock.from,to,{base}));
      for(const [i,{node,rect}] of controls.entries()){
        const start=from.controls[i].rect;
        if(rect&&start)move(node,controlFrames(start,rect,{dock}));
      }
      // Let the three moving buttons clear the text and timecode before
      // revealing the new arrangement. An implicit final keyframe returns
      // opacity to the current theme, including disabled and hover states.
      const reveal=[{opacity:0},{offset:.68,opacity:0},{offset:1}];
      for(const node of secondaries)move(node,reveal);
    });
  }
  function showPlayerPage(active,duration){
    // Let the transport remain legible throughout the route back. Fade only
    // the surrounding content and leave the shared artwork to its own track.
    const surfaces=active.querySelectorAll(
      ':scope > :is(.mode-header,.room-toolbar,.lyric-ambience,#collageViewport,#collageTools),'+
      ':scope > .player-stage > :not(.transport,[hidden])'
    );
    const elements=[...surfaces].filter(node=>node.getClientRects().length);
    const frames=[{opacity:0},{offset:.38,opacity:.04},{offset:1}];
    for(const node of elements)animator.animate(node,frames[0],frames.at(-1),duration,null,'page',frames);
  }
  function preparePage(previous, next) {
    layoutClock?.release();
    pageClock?.release();
    const snapshots=new Map();
    for(const node of animator.entries('page')){
      if(!node.classList.contains('view'))continue;
      const {opacity,translate}=getComputedStyle(node);
      snapshots.set(node,{opacity,translate});
    }
    const source = document.getElementById(`${previous}View`), bounds = box(source);
    const sourceArt=root.ListeningDesign?.ready?root.ListeningDesign.artworkSurface:
      previous==='player'?'#cover':'#miniPlayerCover';
    const bridge=previous!==next&&(previous==='player'||next==='player');
    const transport=bridge?pageTransport(previous):null;
    const artwork = bridge
      ? captureArtwork(sourceArt) : null;
    if (!artwork) clearArtwork();
    animator.clear('page');
    return { previous, next, source, bounds, snapshots, artwork, bridge, transport };
  }
  function page(active, snapshot) {
    if (!snapshot || snapshot.previous === snapshot.next) return;
    if (!allowed()) { cancel(); return; }
    const pages = ['player', 'library', 'online', 'mine'];
    const direction = pages.indexOf(snapshot.next) > pages.indexOf(snapshot.previous) ? 1 : -1;
    const interrupted=snapshot.snapshots.has(active)||snapshot.snapshots.has(snapshot.source);
    const travel=profile().travel*(interrupted?1:2.25);
    const duration=timing(interrupted?'menu':'page');
    const outgoing = snapshot.source;
    // Keep the first few frames of a content switch readable even after an
    // expensive first paint. The cover and transport use their own curves.
    const turn=!interrupted&&!snapshot.bridge?'cubic-bezier(.26,.32,.24,1)':undefined;
    // A hidden rail must be visible and hit-testable at the instant navigation
    // starts. Animate its contents without transitioning CSS visibility.
    if(snapshot.previous==='player'){
      const rail=document.getElementById('mainNavigation');
      if(rail)animator.animate(rail,{opacity:.62,translate:'-7px 0px'},{opacity:1,translate:'0px 0px'},timing('menu'),null,'page');
    }
    // Library, online and playlists share one absolute containing block.
    // A fixed child of its backdrop-filter would apply the sidebar inset a
    // second time. Only freeze the bounds when the parent becomes fullscreen.
    // Never show the inactive player's fallback layout during a page exit.
    if (outgoing && snapshot.bounds && snapshot.previous !== 'player') {
      const r=snapshot.bounds, returning=snapshot.next==='player';
      const props=['left','top','width','height','clipPath'];
      const saved=returning?props.map(key=>outgoing.style[key]):null;
      outgoing.classList.add('motion-outgoing');
      if(returning){
        Object.assign(outgoing.style,{left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'});
        // Leave the moving transport in front of the returning page. The
        // library keeps its original row height and viewport during the fade.
        if(snapshot.transport){
          const cut=Math.max(0,r.y+r.height-snapshot.transport.rect.y+6);
          outgoing.style.clipPath='inset(0 0 '+cut+'px 0 round var(--collection-radius,0px))';
        }
      }
      const cleanup=()=>{
        outgoing.classList.remove('motion-outgoing');
        if(saved)props.forEach((key,i)=>{outgoing.style[key]=saved[i];});
      };
      const start=snapshot.snapshots.get(outgoing)||{opacity:1,translate:'0px 0px'};
      if(returning)start.translate='0px 0px';
      const end={opacity:0,translate:(-direction*travel)+'px 0px'};
      animator.animate(outgoing,start,end,duration,cleanup,'page',[start,{offset:.62,opacity:.06},end],turn);
    }
    const entering=snapshot.bridge?'0px 0px':(direction*travel)+'px 0px';
    const from=snapshot.snapshots.get(active)||{opacity:snapshot.previous==='player'?.42:.025,translate:entering};
    const to={opacity:1,translate:'0px 0px'};
    const frames=snapshot.previous==='player'||interrupted?null:[from,{offset:.35,opacity:.16},to];
    if(snapshot.next==='player')showPlayerPage(active,duration);
    else animator.animate(active,from,to,duration,null,'page',frames,turn);
    const destination=root.ListeningDesign?.ready?root.ListeningDesign.artworkSurface:
      snapshot.next==='player'?'#cover':'#miniPlayerCover';
    // The first visit can spend a whole transition painting a new list. Give
    // the pages, sidebar marker and delayed artwork a common visible start.
    pageClock=createArrivalClock(frameClock,Math.min(112,duration*.38));
    for(const node of animator.entries('page'))pageClock.hold(animator.current(node));
    moveArtwork(snapshot.artwork,destination,timing('artwork'),false,pageClock);
    if(snapshot.bridge)carryTransport(snapshot.transport,snapshot.next,pageClock,timing('mode'));
  }
  // The full editor supplies its own transport. Only fade the controls
  // that were on screen, leaving the native window buttons and the
  // underlying listening route alone.
  function visibleWorkspaceChrome(){
    const chrome='#duetModes,#duetNav,.titlebar-tools,#playerView .room-toolbar,#playerView .mode-header,#playerView .transport,.performance-footer';
    const lyric='body[data-player-shell=standard] #playerView .track-copy,body[data-player-shell=immersive] #focusLyric.has-text';
    const items=[];
    for(const node of document.querySelectorAll(chrome+','+lyric)){
      if(!visibleBox(node))continue;
      const opacity=Number(getComputedStyle(node).opacity);
      items.push({node,opacity,lyric:node.matches(lyric)});
    }
    return items;
  }
  let workspaceFlight;
  function stopWorkspace(){
    const stop=workspaceFlight;
    workspaceFlight=null;
    stop?.release();
  }
  function transferWorkspace(quick,desk,forward,commit,finish){
    const prior=workspaceFlight;
    const progress=prior?.quick===quick&&prior?.desk===desk&&prior?.forward!==forward
      ?animator.current(desk)?.effect?.getComputedTiming().progress:null;
    stopWorkspace();
    if(!allowed()||!quick||!desk)return commit(false);
    const source=forward?quick:desk,target=forward?desk:quick;
    const from=source.getBoundingClientRect();
    if(!from.width||!from.height)return commit(false);
    const before=forward?visibleWorkspaceChrome():null;
    source.dataset.workspaceFlight='out';
    target.dataset.workspaceFlight='in';
    let clock,disposed=false;
    const release=()=>{
      if(disposed)return;
      disposed=true;
      workspaceFlight=null;
      clock?.release();
      animator.clear('workspace');
      delete source.dataset.workspaceFlight;delete target.dataset.workspaceFlight;
      delete quick.dataset.sharedGlass;
      finish?.();
    };
    let started=false;
    try{
      // Hand off actual DOM controls and native focus synchronously. The
      // outgoing editor is inert and contains no copied form values.
      commit(true);
      if(!allowed()||forward!==desk.classList.contains('open')||quick.hidden!==forward)return;
      const to=target.getBoundingClientRect();
      if(!to.width||!to.height)return;
      const calm=state.motionStyle==='calm',duration=timing(calm?'page':'mode');
      const radius=node=>parseFloat(getComputedStyle(node).borderTopLeftRadius)||0;
      const frames=workspaceFrames(forward,forward?from:to,forward?to:from,calm,radius(quick),radius(desk));
      const {controls,tool,sheet,editor,quickText}=frames;
      const pages=Array.from(desk.children).filter(child=>child.getClientRects().length);
      // Keep the pane geometry, live controls and their backdrop on the
      // same presented frame, including during a slow first raster.
      const fromTime=progress!=null&&prior.calm===calm?duration*workspaceTime(1-progress):0;
      if(duration-fromTime<5)return;
      // Protect early frames, then let the compositor finish without a
      // main-thread request on every refresh of a large glass surface.
      // Hold through the chrome crossfade. Cutting over before that short
      // interval can skip it entirely when refraction delays the first draw.
      clock=createArrivalClock(frameClock,Math.min(duration*.62,duration-fromTime),fromTime);
      const chrome=before||visibleWorkspaceChrome();
      const run=(node,frames,cleanup)=>{
        const fx=animator.animate(node,frames[0],frames.at(-1),duration,cleanup,'workspace',frames,
          workspaceCurve);
        if(fx)fx.id='workspace-'+(node.dataset.workspaceFlight||'content');
        clock.hold(fx);
      };
      const layout=desk.dataset.settingsLayout;
      for(const {node,opacity,lyric} of chrome){
        if(layout!=='page'&&!(layout==='float'&&(lyric||node.matches(dockSelector))))continue;
        const floor=lyric ? .1 : 0;
        run(node,controls.map(frame=>({...frame,visibility:'visible',opacity:floor+(opacity-floor)*frame.opacity})));
      }
      if(quickText){
        for(const child of quick.children)if(child.dataset.tool!=='tune')run(child,quickText);
      }else quick.dataset.sharedGlass='';
      for(const page of pages)run(page,editor);
      run(quick,tool);
      run(desk,sheet,release);
      if(!disposed){workspaceFlight={release,forward,quick,desk,calm};started=true;}
    }finally{
      if(!started)release();
    }
  }
  // One render ticket per settings route. Hydration, resize and clock ticks
  // never retrigger it, and interrupted destinations cannot paint afterwards.
  let editorKey='',editorTime=-Infinity;
  function settings(panel,key='',page){
    if(editorKey===key)return;
    const previous=editorKey,returning=panel.hasAttribute?.('data-returning');
    editorKey=key;
    settingsFrame?.();settingsFrame=null;
    animator.clear('settings');
    if(panel.hasAttribute?.('data-workspace-flight'))return;
    if(!key||!allowed()){updateSegments(true);return}
    settingsFrame=requestFrame(()=>{
      settingsFrame=null;
      if(!allowed()||!panel.classList.contains('open')||editorKey!==key)return;
      updateSegments();
      const target=page||panel.querySelector('#settingsFinder .finder-results');
      if(!target||target.hidden||!target.getClientRects().length)return;
      const now=performance.now(),brief=now-editorTime<195||state.motionStyle==='calm';
      editorTime=now;
      const back=returning||key==='home'||previous.startsWith(key+'/');
      const x=previous?(back?-1:1)*(brief?3:profile().travel*2):0;
      const from={opacity:brief?.81:.49,translate:x+'px '+(previous?0:7)+'px'};
      const to={opacity:1,translate:'0px 0px'};
      const animation=animator.animate(target,from,to,timing(brief?'menu':'page'),null,'settings');
      if(animation)animation.id='settings-navigate';
    });
  }
  // The workspace stays mounted as a single backplate behind a native
  // modal. Animate the new foreground, never a snapshot of editable data.
  function dismissSheet(){
    sheetClock?.release();
    sheetClock=null;
    animator.clear('sheet');
  }
  function presentSheet(panel,dialog,extension=0){
    dismissSheet();
    if(!dialog?.open||!allowed())return;
    const widen=extension>2&&state.motionStyle!=='calm';
    const duration=timing(widen?'mode':'page');
    sheetClock=createArrivalClock(frameClock,Math.min(100,duration*.38));
    const inset=n=>'inset(0px 0px 0px '+n+'px round 17px)';
    const from={opacity:.55,translate:profile().travel*1.7+'px 0px'},to={opacity:1,translate:'0px 0px'};
    if(widen){
      // Clip the side panel and its content together so text isn't stretched.
      from.clipPath=inset(extension);
      to.clipPath=inset(0);
      sheetClock.hold(animator.animate(panel,{clipPath:from.clipPath},{clipPath:to.clipPath},duration,null,'sheet'));
    }
    const flight=animator.animate(dialog,from,to,duration,null,'sheet');
    if(flight)flight.id='workspace-enter';
    sheetClock.hold(flight);
    return dismissSheet;
  }
  function content(node,direction=0) {
    if (!node || !allowed()) { if (node) animator.cancel(node); return; }
    const d=direction*profile().travel;
    const start={opacity:direction?.62:.86,translate:direction?d+'px 0px':'0px 4px'};
    const motion=animator.animate(node,start,{opacity:1,translate:'0px 0px'},timing(direction?'page':'menu'),null,'function');
    if(motion)motion.id=direction?'section-slide':'content-update';
  }
  function rows(host) {
    if(!host||!allowed()||host.closest('[aria-hidden="true"]'))return;
    const items=[...host.querySelectorAll(':scope > .track-row,:scope > .online-row')];
    const delays=NavCore.stagger(items.length);if(!delays.length)return;
    items.forEach((node,i)=>animator.animate(node,{opacity:0,transform:'translateY('+profile().travel+'px)'},{opacity:1,transform:'translateY(0)'},timing('menu')+delays[i],null,'rows',[{opacity:0,transform:'translateY('+profile().travel+'px)',offset:0},{opacity:0,transform:'translateY('+profile().travel+'px)',offset:delays[i]/(timing('menu')+delays[i])},{opacity:1,transform:'translateY(0)',offset:1}]));
  }
  function visibleQueueRows(host){
    const rect=host.getBoundingClientRect(),rows=[];
    if(rect.height<1)return rows;
    for(const node of host.querySelectorAll(':scope > .queue-row')){
      const bounds=node.getBoundingClientRect();
      if(bounds.bottom>=rect.top&&bounds.top<=rect.bottom)rows.push({node,id:node.dataset.queueId,y:bounds.y});
      if(rows.length>=18||bounds.top>rect.bottom+100)break;
    }
    return rows;
  }
  function prepareQueue(host,history){
    if(!allowed()||!host.closest('.queue-drawer.open')||host.classList.contains('history-mode')!==history)return null;
    return new Map(visibleQueueRows(host).map(({id,y})=>[id,y]));
  }
  function queueRows(host,snapshot){
    animator.clear('queue');
    if(!snapshot||!allowed())return;
    const duration=timing('page');
    for(const {node,id,y} of visibleQueueRows(host)){
      const previous=snapshot.get(id),offset=previous===undefined?profile().travel:previous-y;
      if(Math.abs(offset)<1)continue;
      const dy=Math.max(-180,Math.min(180,offset));
      animator.animate(node,{opacity:previous===undefined?.65:1,translate:`0px ${dy}px`},
        {opacity:1,translate:'0px 0px'},duration,null,'queue');
    }
  }
  function focusText(text,translation,next='') {
    // This is the shared cue boundary, including an empty, pending or
    // instrumental track. Never leave a previous track's words on screen.
    for(const id of ['miniLyricNext','focusLyricNext']){
      const preview=document.getElementById(id);
      if(preview&&preview.textContent!==next)preview.textContent=next;
    }
    const main=document.getElementById('focusLyricMain'),trans=document.getElementById('focusLyricTrans');
    if(!main||!trans)return;
    if(main.textContent!==text)main.textContent=text;
    if(trans.textContent!==translation)trans.textContent=translation;
  }
  function prepareMode() {
    const nodes = allowed() ? [...document.querySelectorAll('#playerView .track-copy,#playerView .transport,.focus-lyric,.sidebar,#playerView .mode-header')].map(node=>{const style=getComputedStyle(node);return {node,opacity:style.opacity,rect:style.display!=='none'&&style.visibility==='visible'?box(node):null};}) : [];
    animator.clear('mode'); return nodes;
  }
  function mode(snapshot) {
    if(!allowed()) return;
    // Read every destination before mutating any transform. Two shared layout
    // measurements replace interleaved read/write cycles for every control.
    const items=(snapshot||[]).map(item=>{const style=getComputedStyle(item.node);return {...item,style:{fontSize:style.fontSize,color:style.color},target:style.display!=='none'&&style.visibility==='visible'?box(item.node):null};});
    const moving=items.filter(item=>item.rect&&item.target);
    for(const item of moving){const {node,rect,target}=item;item.saved={origin:node.style.transformOrigin,scale:node.style.scale,translate:node.style.translate};item.ratio=`${rect.width/target.width} ${rect.height/target.height}`;node.style.transformOrigin='0 0';node.style.scale=item.ratio;node.style.translate='0px 0px';}
    for(const item of moving)item.scaled=box(item.node);
    for(const {node,saved} of moving){node.style.scale=saved.scale;node.style.translate=saved.translate;}
    for(const {node,rect,opacity,style,target,saved,ratio,scaled} of items) {
      if(!target){
        if(rect&&parseFloat(opacity)>.1){
          const copy=node.cloneNode(true);copy.removeAttribute('id');for(const child of copy.querySelectorAll('[id]'))child.removeAttribute('id');copy.classList.add('motion-mode-outgoing');copy.setAttribute('aria-hidden','true');copy.inert=true;
          Object.assign(copy.style,{position:'fixed',inset:'auto',left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px',margin:'0',transform:'none',translate:'none',scale:'none',display:'block',visibility:'visible',opacity,fontSize:style.fontSize,color:style.color});
          document.body.append(copy);animator.animate(copy,{opacity,translate:'0px 0px'},{opacity:0,translate:'0px -4px'},timing('exit'),()=>copy.remove(),'mode');
        }
        continue;
      }
      if(!rect){animator.animate(node,{translate:'0px 5px',opacity:0},{translate:'0px 0px',opacity:1},timing('page'),null,'mode');continue;}
      // Measure the scaled geometry before deriving translation. This includes
      // existing CSS transforms and permits reversal from any visible frame.
      const cleanup=()=>{node.style.transformOrigin=saved.origin;node.style.scale=saved.scale;node.style.translate=saved.translate;};
      animator.animate(node,{translate:`${rect.x-scaled.x}px ${rect.y-scaled.y}px`,scale:ratio,opacity},{translate:'0px 0px',scale:'1 1',opacity:1},timing('mode'),cleanup,'mode');
      if(node.matches('.transport,.sidebar,.mode-header'))for(const child of node.children){
        const origin=child.style.transformOrigin;child.style.transformOrigin='0 0';
        const frames=counterScaleFrames(rect.width/target.width,rect.height/target.height);
        animator.animate(child,frames[0],frames.at(-1),timing('mode'),()=>{child.style.transformOrigin=origin;},'mode',frames);
      }
    }
  }
  function updateSegments(immediate = false, changed = null) {
    const updates=[];
    for (const { node, marker } of segments) {
      if(changed && changed!==node)continue;
      // In the unified shell the settings rail paints selection itself.
      // Measuring a hidden sibling here would force layout on every keypress.
      if(node.id==='panelTabs'&&node.closest('#settingsRail')||
         node.id==='queueTabs'&&node.closest('[aria-hidden=true]')||
         node.classList.contains('room-views')&&document.body.dataset.playerShell)continue;
      const selected = node.querySelector('button.active,button[aria-selected="true"],button[aria-pressed="true"]');
      const r = box(selected); if (!r || !node.getClientRects().length) continue;
      updates.push({marker,target:{x:selected.offsetLeft,y:selected.offsetTop,width:selected.offsetWidth,height:selected.offsetHeight}});
    }
    for(const {marker,target} of updates)moveMarker(marker,target,timing('page'),immediate||!allowed());
  }
  function updateIndicator(immediate = false) {
    if (!indicator) return;
    const active = navigation.querySelector('.nav-item.active'); if (!active) return;
    const movement=moveMarker(indicator,{x:active.offsetLeft,y:active.offsetTop,width:active.offsetWidth,height:active.offsetHeight},timing('page'),immediate||!allowed());
    pageClock?.hold(movement);
  }
  function cancel() {
    stopWorkspace();
    window.WallTransition?.stop();
    if(!allowed()){
      for(const fx of layoutEffects)fx.cancel();
      layoutEffects.clear();
    }
    arrival?.release();pageClock?.release();layoutClock?.release();
    dismissSheet();animator.clear();
    settingsFrame?.();settingsFrame=null;clearArtwork();
  }
  /* 全应用唯一的 View Transition 入口。
     之前 listening-design 与 room-experience 各自调用 document.startViewTransition，
     同一次切换里可能同时存在两个快照（旧快照还没结束就被新快照顶掉，表现为闪一下）。
     现在谁先开始谁持有，新的调用会先 skip 掉旧的，保证任何时刻只有一个过场。 */
  let viewTask = null, viewSerial = 0;
  function viewTransition(update) {
    const ticket = ++viewSerial;
    if (viewTask) { try { viewTask.skipTransition(); } catch {} viewTask = null; }
    const commit = () => { if (ticket === viewSerial) update(); };
    if (!allowed() || !document.startViewTransition) { commit(); return null; }
    const task = document.startViewTransition(commit);
    viewTask = task;
    task.finished.catch(() => {}).finally(() => { if (viewTask === task) viewTask = null; });
    return task;
  }
  function transitioning() { return spaceCommit||Boolean(viewTask); }
  function install() {
    if (installed) return; installed = true;applyProfile();
    navigation = document.querySelector('.sidebar nav'); indicator = document.createElement('div'); indicator.className = 'nav-active-track'; indicator.setAttribute('aria-hidden', 'true'); navigation.prepend(indicator); navigation.classList.add('has-motion-indicator'); updateIndicator(true);
    new ResizeObserver(() => updateIndicator(true)).observe(navigation);
    const observer = new ResizeObserver(() => updateSegments(true));
    for (const selector of ['#panelTabs','#queueTabs','.room-views']) {
      const node = document.querySelector(selector); if (!node) continue;
      const marker = document.createElement('div'); marker.className = 'segment-active-track'; marker.setAttribute('aria-hidden','true');
      node.prepend(marker); node.classList.add('has-segment-track'); segments.push({node,marker}); observer.observe(node);
      new MutationObserver(() => updateSegments(false,node)).observe(node, { subtree: true, attributes: true, attributeFilter: ['class','aria-selected','aria-pressed'] });
    }
    updateSegments(true);
    window.addEventListener('resize', () => { cancel(); updateIndicator(true); updateSegments(true); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { if (!allowed()) cancel(); updateIndicator(true); });
    new MutationObserver(() => { if (!allowed()) cancel(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  root.UiMotion = { motionProfile,timing,cueRelease,applyProfile,counterScaleFrames, requestFrame, install, preparePage, page, settings, transferWorkspace, stopWorkspace, presentSheet, content, rows, prepareQueue, queueRows, focusText, prepareMode, mode, updateIndicator, captureArtwork, moveArtwork, prepareSpace, commitSpace, finishSpace, cancelSpace, captureTrack, finishTrack, playbackIcon, cancel, viewTransition, transitioning,
    alignLayout,layoutEasing,reframeGeometry,
    committingSpace: () => spaceCommit,
    alignScene(...animations){
      if(!arrival?.active)return false;
      for(const animation of animations)arrival.hold(animation);
      return true;
    },
    artworkInFlight: () => !!artwork&&(artwork.animation?.effect?.getComputedTiming().progress??0)<.92,
    settling: element => animator.current(element)?.finished.catch(()=>{}),
    status({hierarchy=false}={}){
      const result={...animator.status(),artwork:!!artwork,space:animator.entries('space').length,
        outgoing:document.querySelectorAll('.motion-outgoing').length,
        pending:Number(!!settingsFrame)+Number(!!ghostFrame)+Number(!!layoutClock?.active),transition:Boolean(viewTask)};
      if(hierarchy){
        // Every button can have its own trajectory. Count live page owners
        // separately and flag any effects that outlived their actual view.
        const targets=animator.entries('page'),owners=new Set();
        const stale=targets.filter(node=>{
          const owner=node.closest('.view,#miniPlayer')||node;
          owners.add(owner);
          return !node.isConnected||owner.hidden||owner.matches('.view:not(.active,.motion-outgoing)');
        });
        result.page={targets:targets.length,owners:owners.size,stale:stale.length};
      }
      return result;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);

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
    return { animate, cancel, clear, entries: group => [...running].filter(([,record])=>!group||record.group===group).map(([node])=>node), status: () => ({ active: running.size, retargets }) };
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
  function pressingAt(t,from,toAngle,roundness){
    const disc=Number.isFinite(toAngle);
    const u=t*t*(3-2*t);
    const turn=disc?u*u:1-(1-u)**2;
    const delta=(disc?toAngle:0)-from.angle;
    const angle=from.angle+Math.atan2(Math.sin(delta),Math.cos(delta))*turn;
    const opacity=from.opacity+(Number(disc)-from.opacity)*u;
    const extra=Math.abs(Math.cos(angle))+Math.abs(Math.sin(angle))-1;
    const scale=1+Math.max(0,extra)*(1-Math.min(1,Math.max(0,roundness)));
    return {angle,opacity,scale:t===0?from.scale:scale};
  }
  if (typeof module === 'object' && module.exports) { module.exports = { createAnimator, createFrameBatch, createMarkerMotion,counterScaleFrames,motionProfile,artworkPath,pressingAt,controlFrames }; return; }
  const profile=()=>motionProfile(state.motionStyle),timing=kind=>profile()[kind]||profile().page;
  function applyProfile(){const p=profile();for(const key of ['hover','menu','exit','page','lyric','mode','artwork','scene'])document.documentElement.style.setProperty('--motion-'+key,p[key]+'ms');document.documentElement.style.setProperty('--motion-ease',p.easing);document.documentElement.style.setProperty('--spring',p.easing);document.documentElement.style.setProperty('--ui-ease-flow',p.easing);}
  const requestFrame = createFrameBatch({
    next: callback => requestAnimationFrame(callback), cancel: id => cancelAnimationFrame(id),
    later: (callback, delay) => root.setTimeout?.(callback, delay), cancelLater: id => root.clearTimeout?.(id),
    now: () => performance.now(), reportError: error => root.reportError(error)
  });
  const animator = createAnimator(undefined,()=>profile().easing);
  const moveMarker=createMarkerMotion(animator);
  let indicator, navigation, installed = false, artwork=null, ghostFrame = null, categoryFrame = null, spaceCommit=false;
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
    for(const node of muted)node.classList.remove('motion-artwork-muted');
    muted.clear();
  }
  function muteArtwork(node){
    if(!node)return;
    node.classList.add('motion-artwork-muted');muted.add(node);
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
    face.style.transform=transform;grooves.style.opacity=opacity;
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
      const {angle,scale,opacity}=pressingAt(t,start,destination.discAngle,2*Math.min(rx/shape.width,ry/shape.height));
      turns.push({offset:t,transform:`rotate(${angle}rad) scale(${scale})`});
      fades.push({offset:t,opacity});
    }
    const timing={duration,easing:'linear',fill:'both'};
    const spin=face.animate(turns,timing),shine=grooves.animate(fades,timing);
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
    const opacity=displayed?Number(displayStyle.opacity):source.dissolve?0:1;
    const shadow=displayed&&displayStyle.boxShadow;
    // A dedicated face keeps its picture independent of the page's theme,
    // inherited button styles and the play/hover controls on the original.
    const copy=displayed?previous.copy:artworkCopy({...source,image:root.RecordArt?.artwork(track),trackId:track.id});
    const press=displayed?freezePressing(previous):Number.isFinite(source.discAngle)?{angle:source.discAngle,opacity:1,scale:1}:null;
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
      pressing.grooves.style.opacity=press.opacity;
    }
    muteArtwork(source?.node);
    return artwork={from,trackId:track.id,copy,radius,velocity,opacity,press,pressing,dissolve:source?.dissolve};
  }
  function moveArtwork(snapshot, reference, duration=timing('artwork'),immediate=false) {
    if(!snapshot)return Promise.resolve();
    if(snapshot.completion)return snapshot.completion;
    ghostFrame?.();ghostFrame=null;
    return snapshot.completion=new Promise(resolve=>{
      snapshot.resolve=resolve;
      // Cleanup must also run when a compositor flight never dispatches finish.
      snapshot.deadline=root.setTimeout?.(()=>{if(artwork===snapshot)clearArtwork();},duration+80);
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
          return;
        }
        const {rect:to,node}=destination;
        const endRadius=cornerRadii(destination.frame||node,to,destination.radius);
        const resize=Math.hypot(to.width-from.width,to.height-from.height);
        const travel=Math.hypot(to.x-from.x+(to.width-from.width)*.5,to.y-from.y+(to.height-from.height)*.5);
        if(opacity>.99&&travel+resize+Math.hypot(endRadius[0]-radius[0],endRadius[1]-radius[1])<1){
          clearArtwork();return;
        }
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
        frames[Math.floor(frames.length/2)].boxShadow='0 14px 34px rgba(10,12,14,.24),0 3px 8px rgba(10,12,14,.12)';
        frames.at(-1).boxShadow=destination.dissolve?'none':getComputedStyle(destination.frame||node).boxShadow;
        animatePressing(snapshot,destination,path,endRadius,length);
        snapshot.animation=animator.animate(copy,frames[0],frames.at(-1),length,()=>{if(artwork===snapshot)clearArtwork();},'artwork',frames,'linear');
        if(snapshot.animation)snapshot.stopTrail=root.ParticleMotes?.followArtwork(path,
          ()=>snapshot.animation.effect?.getComputedTiming().progress??0
        );
      };
      if(immediate)start();else ghostFrame=requestFrame(start);
    });
  }
  const spaceControls='#play,#previous,#next,#likeButton,#currentTime,.bookmark-timeline,#duration,#queueButton,#listeningToolsButton,#playbackRate,#playMode,#recommendPlay,.volume-control,#noiseQuick,#transportFx,#sleepTimer,#deckOptions';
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
  const spaceSurfaces='#playerView .track-copy,#focusLyric,#lyricStageBody,#performanceStage .performance-poem,#performanceStage .folio-stage,#performanceStage .bound-book,#prismStageField,#chatStage,#pvStageCaption,#collageHeading,#rackGrid';
  function prepareSpace(reference,hold){
    const controls=controlLayout();
    const dock=visibleBox(document.querySelector(dockSelector));
    const consoleRect=visibleBox(document.querySelector('.deck-console'));
    const vinyl=document.body.classList.contains('listening-vinyl');
    const surfaces=new Map();
    for(const node of document.querySelectorAll(spaceSurfaces)){
      const rect=visibleBox(node);if(!rect)continue;
      surfaces.set(node,{rect,opacity:Number(getComputedStyle(node).opacity)});
    }
    const captured=captureArtwork(reference);
    if(captured)captured.release=hold?.();
    const reader=document.getElementById('lyricStage');
    const readerOpacity=visibleBox(reader)?Number(getComputedStyle(reader).opacity):0;
    const snapshot={controls,dock,consoleRect,vinyl,surfaces,focused:document.activeElement,artwork:captured,reader,readerOpacity};
    animator.clear('track');
    animator.clear('space');
    return snapshot;
  }
  function commitSpace(update){
    spaceCommit=true;document.body.classList.add('space-committing');
    try{return update();}
    catch(error){cancelSpace();throw error;}
    finally{spaceCommit=false;document.body.classList.remove('space-committing');}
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
    const consoleNode=document.querySelector('.deck-console'),endConsole=vinyl&&visibleBox(consoleNode);
    let startConsole=snapshot.consoleRect;
    if(endConsole&&!startConsole){
      const play=snapshot.controls.get(document.getElementById('play'))?.rect;
      const volume=snapshot.controls.get(document.querySelector('.volume-control'))?.rect;
      if(play){
        const x=play.x-play.width*1.25;
        const right=volume?volume.x+volume.width+10:play.x+play.width*2.25;
        startConsole={x,y:play.y-5,width:Math.max(play.width*3.5,right-x),height:play.height+10};
      }
    }
    const consoleDock=startConsole&&endConsole&&changed(startConsole,endConsole)?{from:startConsole,to:endConsole}:null;
    const transform=dock&&getComputedStyle(dockNode).transform;
    const base=transform&&transform!=='none'?new DOMMatrixReadOnly(transform):null;
    const deckHints=consoleDock?[...document.querySelectorAll('#vinylRoom .needle-help,#rackStatus,#deckLyric,#vinylRoom .record-shelf')].map(node=>({node,opacity:getComputedStyle(node).opacity})):[];
    const arriving=[];
    for(const node of document.querySelectorAll(spaceSurfaces)){
      const to=visibleBox(node);if(!to)continue;
      const from=snapshot.surfaces.get(node),style=getComputedStyle(node);
      if(from&&Math.hypot(from.rect.x-to.x,from.rect.y-to.y)<.5&&Math.abs(from.opacity-Number(style.opacity))<.01)continue;
      arriving.push({node,to,from,opacity:style.opacity,translate:style.translate});
    }
    if(snapshot.artwork)moving.push(moveArtwork(snapshot.artwork,reference,snapshot.artwork.release?Math.min(330,timing('artwork')):timing('artwork'),true));
    const duration=snapshot.artwork?.duration??timing('mode');
    const {reader,readerOpacity}=snapshot;
    if(reader){
      const open=reader.classList.contains('open');
      const destination=Number(open);
      if(Math.abs(destination-readerOpacity)>.01){
        reader.classList.toggle('motion-reading-outgoing',!open);
        const animation=animator.animate(reader,{opacity:readerOpacity},{opacity:destination},duration,
          ()=>reader.classList.remove('motion-reading-outgoing'),'space',null,'cubic-bezier(.34,.22,.24,1)');
        if(animation)moving.push(animation.finished);
      }
    }
    const playFrames=(node,frames)=>{
      const animation=animator.animate(node,frames[0],frames.at(-1),duration,null,'space',frames,'linear');
      if(animation)moving.push(animation.finished);
    };
    if(dock)playFrames(dockNode,controlFrames(dock.from,dock.to,{base}));
    if(consoleDock){
      // The deck sits below the timeline in its final stacking order. Keep the
      // live play button above that surface as the two parts separate.
      playFrames(document.getElementById('vinylRoom'),[{zIndex:18},{offset:.64,zIndex:18},{offset:.65,zIndex:2},{zIndex:2}]);
      playFrames(consoleNode,controlFrames(consoleDock.from,consoleDock.to));
      for(const {node,opacity} of deckHints){
        const shelf=node.classList.contains('record-shelf');
        playFrames(node,[{opacity:0},{offset:shelf ? .34 : .64,opacity:0},{opacity}]);
      }
    }
    for(const [node,{rect:to,opacity}] of controls){
      const before=snapshot.controls.get(node);
      if(!before){
        if(deckChange)playFrames(node,[{opacity:0},{offset:.68,opacity:0},{opacity}]);
        continue;
      }
      if(node.contains(snapshot.focused)&&document.activeElement!==snapshot.focused)snapshot.focused.focus({preventScroll:true});
      const from=before.rect,parent=dock&&dockNode.contains(node)?dock:consoleDock&&consoleNode.contains(node)?consoleDock:null;
      if(!parent&&!changed(from,to)&&Math.abs(before.opacity-opacity)<.01)continue;
      const swap=deckChange&&node.matches('#likeButton,#queueButton,#listeningToolsButton,#playbackRate');
      const timeline=deckChange&&node.matches('.bookmark-timeline,#currentTime,#duration')&&(vinyl?'enter':'leave');
      playFrames(node,controlFrames(from,to,{dock:parent,swap,timeline,startOpacity:before.opacity,endOpacity:opacity}));
    }
    for(const {node,to,from,opacity,translate} of arriving){
      const start={opacity:from?.opacity??Number(opacity)*(node.id==='lyricStageBody'?1:.68)},end={opacity};
      if(translate==='none'){
        start.translate=from?`${from.rect.x-to.x}px ${from.rect.y-to.y}px`:`0px ${profile().travel*.75*direction}px`;
        end.translate='0px 0px';
      }
      const animation=animator.animate(node,start,end,duration,null,'space',null,from?'cubic-bezier(.333,0,.667,1)':undefined);
      if(animation)moving.push(animation.finished);
    }
    if(!snapshot.artwork){
      const destination=artworkSurface(reference)?.node;
      if(destination&&visibleBox(destination)){
        const opacity=getComputedStyle(destination).opacity;
        const animation=animator.animate(destination,{opacity:Number(opacity)*.38},{opacity},duration,null,'space');
        if(animation)moving.push(animation.finished);
      }
    }
    return Promise.allSettled(moving);
  }
  function cancelSpace(preserveArtwork=false){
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
  function preparePage(previous, next) {
    const snapshots = new Map(animator.entries().map(node => { const style = getComputedStyle(node); return [node, { opacity: style.opacity, translate: style.translate }]; }));
    const source = document.getElementById(`${previous}View`), bounds = box(source);
    const playerArt=root.ListeningDesign?.ready?root.ListeningDesign.artworkSurface:'#cover';
    const artwork = previous !== next && (previous === 'player' || next === 'player')
      ? captureArtwork(previous === 'player' ? playerArt : '#miniPlayerCover') : null;
    if (!artwork) clearArtwork();
    animator.clear('page');
    return { previous, next, source, bounds, snapshots, artwork };
  }
  function page(active, snapshot) {
    if (!snapshot || snapshot.previous === snapshot.next) return;
    if (!allowed()) { cancel(); return; }
    const pages = ['player', 'library', 'online', 'mine'];
    const direction = pages.indexOf(snapshot.next) > pages.indexOf(snapshot.previous) ? 1 : -1;
    const travel = profile().travel;
    const outgoing = snapshot.source;
    // Preserve the old page's viewport bounds while its inactive DOM is inert.
    // The player leaves in place instead: its artwork is already flying out, so
    // repositioning the page would move the very element the transition carries.
    if (outgoing && snapshot.bounds) {
      const saved = outgoing.getAttribute('style'), r = snapshot.bounds;
      outgoing.classList.add('motion-outgoing');
      if (snapshot.previous !== 'player') Object.assign(outgoing.style, { position: 'fixed', inset: 'auto', left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px` });
      const cleanup = () => { outgoing.classList.remove('motion-outgoing'); if (saved === null) outgoing.removeAttribute('style'); else outgoing.setAttribute('style', saved); };
      const drift = snapshot.previous === 'player' ? '0px 0px' : `${-direction * travel}px 0px`;
      animator.animate(outgoing, snapshot.snapshots.get(outgoing) || { opacity: 1, translate: '0px 0px' }, { opacity: 0, translate: drift }, timing('page'), cleanup, 'page');
    }
    const entering = snapshot.next === 'player' || snapshot.previous === 'player' ? '0px 0px' : `${direction * travel}px 0px`;
    const from = snapshot.snapshots.get(active) || { opacity: snapshot.previous === 'player' ? .9 : .12, translate: entering };
    animator.animate(active, from, { opacity: 1, translate: '0px 0px' }, timing('page'), null, 'page');
    const playerArt=root.ListeningDesign?.ready?root.ListeningDesign.artworkSurface:'#cover';
    moveArtwork(snapshot.artwork, snapshot.next === 'player' ? playerArt : '#miniPlayerCover');
  }
  function prepareCategory() {
    return new Map(animator.entries().map(node => { const style = getComputedStyle(node); return [node, { opacity: style.opacity, translate: style.translate }]; }));
  }
  function category(previous, next, snapshots) {
    categoryFrame?.(); categoryFrame = null; animator.clear('category');
    updateSegments();
    if (previous === next || !allowed() || !document.querySelector('#effectPanel.open')) return;
    categoryFrame = requestFrame(() => {
      categoryFrame = null;
      if (!allowed() || state.panelTab !== next || !document.querySelector('#effectPanel.open')) return;
      const ceiling = document.querySelector('.panel-navigation').getBoundingClientRect().bottom;
      for (const node of document.querySelectorAll('#effectPanel > [data-panel-section]:not(.panel-section-hidden)')) {
        const r = node.getBoundingClientRect(); if (r.bottom <= ceiling || r.top >= innerHeight) continue;
        animator.animate(node, snapshots?.get(node) || { opacity: .86, translate:'0px '+Math.round(profile().travel/2)+'px' }, { opacity: 1, translate: '0px 0px' }, timing('menu'), null, 'category');
      }
    });
  }
  function content(node) {
    if (!node || !allowed()) { if (node) animator.cancel(node); return; }
    animator.animate(node, { opacity: .86, translate: '0px 4px' }, { opacity: 1, translate: '0px 0px' }, timing('menu'), null, 'function');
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
  function focusText(text,translation) {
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
  function updateSegments(immediate = false) {
    const updates=[];
    for (const { node, marker } of segments) {
      const selected = node.querySelector('button.active,button[aria-selected="true"],button[aria-pressed="true"]');
      const r = box(selected); if (!r || !node.getClientRects().length) continue;
      updates.push({marker,target:{x:selected.offsetLeft,y:selected.offsetTop,width:selected.offsetWidth,height:selected.offsetHeight}});
    }
    for(const {marker,target} of updates)moveMarker(marker,target,timing('page'),immediate||!allowed());
  }
  function updateIndicator(immediate = false) {
    if (!indicator) return;
    const active = navigation.querySelector('.nav-item.active'); if (!active) return;
    moveMarker(indicator,{x:active.offsetLeft,y:active.offsetTop,width:active.offsetWidth,height:active.offsetHeight},timing('page'),immediate||!allowed());
  }
  function cancel() { animator.clear(); categoryFrame?.(); categoryFrame = null; clearArtwork(); }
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
      new MutationObserver(() => updateSegments()).observe(node, { subtree: true, attributes: true, attributeFilter: ['class','aria-selected','aria-pressed'] });
    }
    updateSegments(true);
    window.addEventListener('resize', () => { cancel(); updateIndicator(true); updateSegments(true); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { if (!allowed()) cancel(); updateIndicator(true); });
    new MutationObserver(() => { if (!allowed()) cancel(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  root.UiMotion = { motionProfile,timing,applyProfile,counterScaleFrames, requestFrame, install, preparePage, page, prepareCategory, category, content, rows, prepareQueue, queueRows, focusText, prepareMode, mode, updateIndicator, captureArtwork, moveArtwork, prepareSpace, commitSpace, finishSpace, cancelSpace, captureTrack, finishTrack, playbackIcon, cancel, viewTransition, transitioning,
    status: () => ({ ...animator.status(), artwork: !!artwork, space: animator.entries('space').length, outgoing: document.querySelectorAll('.motion-outgoing').length, pending: Number(!!categoryFrame) + Number(!!ghostFrame), transition: Boolean(viewTask) }) };
})(typeof window !== 'undefined' ? window : globalThis);

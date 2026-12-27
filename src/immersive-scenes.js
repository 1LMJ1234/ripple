/* Separate scenery from stage layout, typography and lyric timing.
 * These renderers share the player's material score. They never start an
 * independent animation loop, change audio parameters or switch modes. */
(function(root){
  'use strict';
  const ids=Object.freeze(['sun_gate','ferro_tide','rain_court','glass_chimes','paper_hill','night_radio','forest_glow']);
  const supported=id=>ids.includes(id)||Object.hasOwn(rects,id)&&!!root.LyricScenes?.has(id);
  const PI=Math.PI,TWO=PI*2,{sin,cos,pow,exp,sqrt,min,max,abs,floor,round,hypot}=Math;
  const clamp=(n,a=0,b=1)=>min(b,max(a,n));
  const mix=(a,b,p)=>a+(b-a)*p;
  const curve=t=>t*t*(3-2*t);
  const fade=t=>curve(clamp(t));
  const fract=x=>x-floor(x);
  function seeded(seed){
    let n=seed>>>0;
    return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  }
  function colors(g,stops){
    stops.forEach((color,i)=>Array.isArray(color)?g.addColorStop(color[0],color[1]):g.addColorStop(i/(stops.length-1),color));
    return g;
  }
  const lineFill=(c,x,y,u,v,...stops)=>colors(c.createLinearGradient(x,y,u,v),stops);
  const down=(c,y,h,...stops)=>lineFill(c,0,y,0,y+h,...stops);
  const across=(c,x,w,...stops)=>lineFill(c,x,0,x+w,0,...stops);
  const radial=(c,x,y,r,...stops)=>colors(c.createRadialGradient(x,y,0,x,y,max(.01,r)),stops);
  function rect(c,x,y,w,h,fill){c.fillStyle=fill;c.fillRect(x,y,w,h);}
  function roundBox(c,x,y,w,h,r,fill,edge,weight=1){
    c.beginPath();c.roundRect(x,y,w,h,r);
    if(fill){c.fillStyle=fill;c.fill();}
    if(edge){c.lineWidth=weight;c.strokeStyle=edge;c.stroke();}
  }
  function oval(c,x,y,rx,ry,fill,angle=0,edge,weight=1){
    c.beginPath();c.ellipse(x,y,abs(rx),abs(ry),angle,0,TWO);
    if(fill){c.fillStyle=fill;c.fill();}
    if(edge){c.strokeStyle=edge;c.lineWidth=weight;c.stroke();}
  }
  function path(c,coords){
    c.beginPath();c.moveTo(coords[0],coords[1]);
    for(let i=2;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);
  }
  function shape(c,points,paint,edge,weight=1){
    path(c,points);c.closePath();
    if(paint){c.fillStyle=paint;c.fill();}
    if(edge){c.strokeStyle=edge;c.lineWidth=weight;c.stroke();}
  }
  function stroke(c,points,paint,weight=1){
    path(c,points);c.lineWidth=weight;c.strokeStyle=paint;c.stroke();
  }
  function shine(c,x,y,r,tint,ratio=1){
    c.save();c.translate(x,y);c.scale(1,ratio);
    rect(c,-r,-r,r*2,r*2,radial(c,0,0,r,tint,tint.slice(0,7)+'00'));
    c.restore();
  }
  function plate(w,h,fn,scale=1){
    const layer=document.createElement('canvas');
    layer.width=max(1,round(w*scale));layer.height=max(1,round(h*scale));
    const c=layer.getContext('2d');
    c.scale(layer.width/w,layer.height/h);fn(c,w,h);return layer;
  }
  // Grain belongs to the surface. Sample once, tile it at a stable scale and
  // never read back a presentation canvas during playback.
  let paper;
  function grain(c,x,y,w,h,amount=.08,onPaper=false){
    paper??=plate(184,184,g=>{
      const data=g.createImageData(184,184),rand=seeded(5023);
      for(let i=0;i<data.data.length;i+=4){
        data.data[i]=data.data[i+1]=data.data[i+2]=rand()*255;
        data.data[i+3]=255;
      }
      g.putImageData(data,0,0);
    });
    c.save();c.globalAlpha*=amount;c.globalCompositeOperation=onPaper?'source-atop':'overlay';
    rect(c,x,y,w,h,c.createPattern(paper,'repeat'));c.restore();
  }
  function glint(c,x,y,r,k=1){
    c.save();c.globalAlpha*=clamp(k);
    shine(c,x,y,r,'#ffca8060');
    shine(c,x,y,r*1.35,'#ffe89ea0',.04);
    oval(c,x,y,r*.072,r*.061,'#fff9d8');c.restore();
  }
  function cast(c,x,y,angle,fn){
    c.save();c.translate(x,y);c.rotate(angle);fn(c);c.restore();
  }

  const rects=Object.freeze({
    hanabi:[.047,.46],pixelport:[.068,.45],giltwood:[.046,.53],
    murmuration:[.044,.55],chronograph:[.057,.66],marquee:[.054,.45]
  });
  function recital(c,w,h,r,f){
    const score=f.reduced||f.musicOff?{}:f.score||{},s=score.story||{},g=score.groove||{};
    const [inset,anchor]=rects[r.id];
    const t=r.time,hand=r.hand.strength>.002?r.hand:null;
    // The pixel rooftop and the cat are drawn on a single integral grid.
    // Lift them together when a large two-line caption enters their row.
    const rail=f.focus||!f.caption?.y?1:f.caption.y/h;
    const rise=r.id==='pixelport'?clamp(.823-rail,.14,.285):.14;
    r.inset=mix(r.inset??rise,rise,f.reduced?1:1-exp(-r.dt*9));
    const base={t,reduced:f.reduced,progress:fract(t/5.2),index:max(0,floor(t/5.2)),
      low:g.low||0,mid:g.mid||0,high:g.high||0,lead:s.lead||0,encore:s.encore||0,wake:s.wake||0,interaction:hand,
      crest:r.crest,energy:r.energy,voice:r.voice,lift:f.reduced?0:root.LyricChoreography.passage(score),
      focus:mix(.5+.15*sin(.37*t)+.1*(g.mid||0),r.cue.x,r.cue.level*.57),
      focusY:mix(.42,r.cue.y,r.cue.level*.22),inset:r.inset,
      tuning:{light:r.light,particles:r.detail,motion:r.speed}};
    // No letter masks or duplicate captions. Keep the central subject above
    // the lower lyric rail, with camera travel taking place in overscan.
    const z=f.reduced?0:inset*(.68+.38*base.lift+.18*sin(t*.22));
    const center=clamp(anchor-.11*base.encore+.09*(hand?.strength||0),.22,.77);
    c.save();c.translate(-w*z*center,-h*z*.78);c.scale(1+z,1+z);
    root.LyricScenes.paint(c,w,h,r.id,base);
    c.restore();
  }

  function hash(n){
    n=Math.imul(n^n>>>16,0x7feb352d);n=Math.imul(n^n>>>15,0x846ca68b);
    return ((n^n>>>16)>>>0)/4294967296;
  }
  function field(x,y){
    const i=floor(x),j=floor(y),a=curve(x-i),b=curve(y-j),k=i+j*53777;
    return mix(mix(hash(k),hash(k+1),a),mix(hash(k+53777),hash(k+53778),a),b);
  }
  const noise=(x,y)=>.51*field(x,y)+.25*field(x*2.07,y*2.07)+.16*field(x*4.31,y*4.31)+.08*field(x*9.28,y*9.28);
  // Two procedural material tiles are shared across sizes. Bake in short
  // idle slices after load and never put an unfinished tile on the screen.
  function pixels(width,height,sample){
    let layer=null,c=null,image=null,row=0,ticket=0,budget=130;
    function bake(deadline){
      if(row>=height)return;
      ticket=0;
      if(deadline&&document.hidden)return;
      const start=performance.now();
      if(!layer){
        layer=plate(width,height,()=>{});
        c=layer.getContext('2d');image=c.createImageData(width,height);
      }
      while(row<height){
        if(deadline&&(deadline.timeRemaining()<1.25||performance.now()-start>3)){
          if(--budget>0)ticket=root.requestIdleCallback(bake);
          return;
        }
        for(let x=0,at=row*width*4;x<width;x++,at+=4){
          sample(image.data,at,x,row);image.data[at+3]=255;
        }
        row++;
      }
      c.putImageData(image,0,0);image=c=null;
    }
    if(root.requestIdleCallback)root.addEventListener('load',()=>{
      if(row<height&&!document.hidden)ticket=root.requestIdleCallback(bake);
    },{once:true});
    return ()=>{
      if(ticket)root.cancelIdleCallback(ticket);
      bake(null);
      return layer;
    };
  }
  // Scene modules register factories, not bitmaps. An idle preview warms at
  // most one factory; all large sheets are owned by its returned instance.
  const brushes={physics:root.ImmersivePhysics,clamp,mix,curve,fade,fract,seeded,hash,field,noise,pixels,colors,lineFill,down,across,
    radial,rect,roundBox,oval,path,shape,stroke,shine,plate,grain,glint,cast};
  const renderers=Object.create(null);
  function register(factory){
    for(const [id,create] of Object.entries(factory(brushes))){
      if(!ids.includes(id)||renderers[id]||typeof create!=='function')throw Error('Invalid scene: '+id);
      renderers[id]=create;
    }
  }
  let room=null,drag=null,warm=null,warmTicket=0,warmTimer=0,warmFrom;
  const soundValue=n=>Number.isFinite(n)?clamp(n):0;
  // Read the same timed glyph the caption paints. A short release lets light
  // travel into the set; the lyric engine remains the only playback clock.
  function phrase(r,f){
    const cue=r.cue;
    const cur=(f.musicOff||f.reduced||f.focus)?null:root.SceneVerse?.cue?.(r.id);
    const active=cur&&Number.isFinite(cur.x)&&Number.isFinite(cur.progress);
    cue.live=!!active;
    if(active){
      const phase=soundValue(cur.phase),p=soundValue(cur.progress);
      const onset=phase<cue.phase-.22||p<cue.p-.17||!cue.wasLive;
      const jumped=cue.initial&&cur.revision!==cue.revision;
      const first=jumped||!cue.initial||p<cue.p-.37;
      cue.revision=cur.revision;
      // A font or line break can change the glyph while playback is
      // paused. A frozen exposure should not chase its old location.
      const amount=first||f.paused?1:1-exp(-r.dt*17);
      // Follow actual position on a wrapped line; the building or instrument
      // may instead use p to span its whole physical width.
      // Translate the whole light rig with the caption. Ease only the
      // movement of the sung glyph relative to that moving anchor.
      const dx=cue.wasLive&&Number.isFinite(cur.anchorX)?cur.anchorX-(cue.anchorX??cur.anchorX):0;
      const dy=cue.wasLive&&Number.isFinite(cur.anchorY)?cur.anchorY-(cue.anchorY??cur.anchorY):0;
      cue.anchorX=cur.anchorX;cue.anchorY=cur.anchorY;
      cue.x=clamp(mix(cue.x+dx,clamp(cur.x),amount));
      cue.y=clamp(mix(cue.y+dy,soundValue(cur.y),amount));
      cue.p=p;cue.phase=phase;cue.initial=true;
      cue.travel=mix(cue.travel,p,amount);
      const ink=soundValue(cur.ink),voice=soundValue(cur.voice);
      const gain=ink*(.23+.77*voice)*(.68+.32*sin(phase*PI));
      if(onset&&!f.paused&&ink>0&&!(jumped&&cue.wasLive))cue.hits++;
      cue.level+=(gain-cue.level)*(jumped?1:1-exp(-r.dt*(gain>cue.level?21:8)));
      cue.bow=cue.level*(.5+.5*cos(PI*phase));
    }else{
      cue.level*=f.reduced||f.musicOff?0:exp(-r.dt*8);
      cue.bow*=f.reduced||f.musicOff?0:exp(-r.dt*15);
      if(cue.level<.002)cue.level=cue.bow=0;
    }
    cue.wasLive=cue.live;
  }
  function fresh(id){
    return {id,t:id==='hanabi'?1.84:2.21,last:null,frames:0,energy:0,bass:0,voice:0,air:0,crest:0,
      hand:{x:.5,y:.4,tx:.5,ty:.4,power:0,strength:0,touched:-Infinity,down:false,pressure:0},
      cue:{initial:false,x:.5,y:.6,p:0,phase:0,travel:0,hits:0,level:0,bow:0},gestures:[],dx:0,dy:0,rotation:0,view:0,fixed:new Set(),strokes:0};
  }
  function sample(r,f){
    const dt=r.last===null?1/60:clamp((f.now-r.last)/1000,0,.08);
    r.last=f.now;r.dt=dt;
    const hand=r.hand;
    const liveSet=!!renderers[r.id];
    if(liveSet){
      // Reduced motion uses a still exposure. Never let invisible controls
      // collect drag distance or impulses to be replayed on the next frame.
      const blocked=!!f.reduced||f.interactionAllowed===false;
      if(blocked&&!r.blocked){
        endHover();endDrag(true,f.now);
        hand.down=false;hand.touched=-Infinity;
        hand.strength=hand.power=hand.pressure=r.dx=r.dy=0;
        r.gestures.length=0;
      }
      r.blocked=blocked;
    }
    const k=f.reduced?1:1-exp(-dt*11);
    const pressure=hand.down?1:0;
    hand.pressure+=((f.reduced?0:pressure)-hand.pressure)*k;
    const desired=f.reduced?0:hand.down?1:hand.power*exp(-max(0,f.now-hand.touched-260)/570);
    hand.strength+=(desired-hand.strength)*k;
    hand.x+=(hand.tx-hand.x)*k;hand.y+=(hand.ty-hand.y)*k;
    r.speed=(f.pace??1)*(root.NightVisual?.camera??1);
    r.detail=(f.density??1)*(root.NightVisual?.particles??1)*(f.effectsQuality===0?.58:f.effectsQuality===1?.81:1);
    r.light=(f.beam??1)*(.55+.45*min(1.5,f.intensity));
    const score=f.reduced||f.musicOff?null:f.score;
    for(const key of ['energy','bass','voice','air','crest'])r[key]=soundValue(score?.[key]);
    // A gesture in a paused set uses dt for the local response, never for
    // the train, rainfall or the rest of the score. Keep the exact phase
    // across a still exposure, even if the player stops requesting frames.
    if(liveSet){
      if(!f.paused&&!f.reduced&&!r.frozen)r.t+=dt*r.speed;
      r.frozen=!!(f.paused||f.reduced);
      r.time=r.t;
    }else{
      if(!f.reduced&&(!f.paused||hand.down||f.now-hand.touched<2200))r.t+=dt*r.speed;
      r.time=f.reduced?(r.id==='hanabi'?1.84:2.21):r.t;
    }
    phrase(r,f);
    r.gestures=r.gestures.filter(g=>f.now-g.when<2100);
    r.frames++;
  }
  function release(r){
    if(!r)return;
    r.stage?.dispose?.();r.stage=null;r.still=null;
  }
  // The previous room can be requested again before the next frame.
  // Only opt-in factories can drop all transient state and keep their art.
  const recent=new Map();
  function take(id){
    const saved=recent.get(id);
    if(!saved)return;
    clearTimeout(saved.timer);recent.delete(id);
    return saved.stage;
  }
  function discardExcept(id){
    for(const name of recent.keys())if(name!==id)take(name).dispose?.();
  }
  function cancelWarm(){
    if(warmTicket)cancelIdleCallback(warmTicket);
    warmTicket=0;
  }
  function takeWarm(){
    const prepared=warm;
    if(warmTimer)clearTimeout(warmTimer);
    warmTimer=0;warm=null;
    return prepared;
  }
  function clearPrepared(){
    cancelWarm();takeWarm()?.dispose?.();discardExcept();
  }
  function endHover(){
    if(room?.hover==null)return;
    room.hover=null;
    room.stage?.endHover?.();
  }
  function endDrag(cancelled,now){
    const held=drag;
    if(!held)return;
    drag=null;
    if(room){
      room.hand.down=false;room.hand.touched=now;
      room.stage?.letGo?.(now,cancelled);
    }
    if(held.host.hasPointerCapture?.(held.id))held.host.releasePointerCapture(held.id);
  }
  function resetView(){
    endHover();
    if(drag)endDrag(true,performance.now());
    clearPrepared();
  }
  const page=typeof document==='object'?document:null;
  page?.addEventListener?.('visibilitychange',()=>{if(page.hidden)resetView()});
  page?.addEventListener?.('ripple:view-changed',resetView);
  root.addEventListener?.('pagehide',resetView);
  root.addEventListener?.('resize',resetView);
  function suspend(){
    if(drag)endDrag(true,performance.now());
    const target=page?.body?.dataset?.scene;
    // A narrative scene calls suspend on every frame. A hover from
    // that scene remains useful until selection changes or it expires.
    if(room||target!==warmFrom||page?.hidden){
      cancelWarm();
      if(warm&&(warm.id!==target||page?.hidden))takeWarm().dispose?.();
    }
    if(!room&&(recent.size>1||!renderers[target]))discardExcept(target);
    if(room&&target!==room.id&&renderers[target]&&!page.hidden){
      // Keep the destination until it consumes its slot, plus one way back.
      // The returning frame may be interrupted or use another aspect ratio.
      discardExcept(target);
      if(room.stage?.reset){
        const {id,stage}=room;
        room.stage=null;stage.reset();
        recent.set(id,{stage,timer:setTimeout(()=>take(id)?.dispose?.(),5000)});
      }
    }else if(room)discardExcept();
    release(room);room=null;
  }
  function render(c,id,f){
    if(!supported(id)||!(f.width>0&&f.height>0))return false;
    if(room?.id!==id){if(room)suspend();room=fresh(id);}
    const r=room;
    sample(r,f);
    const {width:w,height:h}=f;
    c.save();
    try{
      c.globalAlpha=1;c.globalCompositeOperation='source-over';c.shadowBlur=0;
      if(c.filter!=='none')c.filter='none';
      if(rects[id]){
        recital(c,w,h,r,f);
      }else if(renderers[id]){
        // Quality adjusts sampling, never ownership. Rebuilding here would
        // reset the dial, pendulums and impulses under the user's pointer.
        r.quality=f.effectsQuality??1;
        const descriptor=spec(id,w,h);
        // During a resize, keep drawing the existing set edge to edge. Avoid
        // rebuilding procedural sheets for every intermediate window width.
        if(r.pending!==descriptor.key){r.pending=descriptor.key;r.changed=f.now;}
        if(!r.stage||r.stage.key!==descriptor.key&&f.now-r.changed>=84){
          release(r);
          if(warm&&warm.key!==descriptor.key)takeWarm().dispose?.();
          const saved=take(id);
          if(saved?.key===descriptor.key)r.stage=saved;
          else{
            saved?.dispose?.();
            if(warm?.key===descriptor.key)r.stage=takeWarm();
            else r.stage=create(descriptor);
          }
        }
        c.scale(w/r.stage.w,h/r.stage.h);
        if(f.reduced){
          // A still exposure is immutable. Reuse it on caption or HUD ticks,
          // and rebuild only when the view or a physical control changes.
          const key=[r.stage.key,w,h,c.canvas.width,r.quality,r.light,r.detail,f.swell,f.focus,
            f.caption?.y,f.bounds?.left,f.bounds?.span].join('/');
          if(key!==r.still?.key){
            const ratio=clamp(c.canvas.width/r.stage.w,.5,1.7);
            const image=plate(r.stage.w,r.stage.h,g=>r.stage.draw(g,r,f),ratio);
            r.still={key,image};
          }
          c.drawImage(r.still.image,0,0,r.stage.w,r.stage.h);
        }else{
          r.still=null;
          r.stage.draw(c,r,f);
        }
      }else return false;
      return true;
    }finally{c.restore();}
  }

  function spec(id,w,h){
    // Logical height is constant. Portrait layouts recompose around the hero.
    const W=clamp(round(840*w/h),420,2920),H=840;
    return {id,w:W,h:H,key:id+'/'+W};
  }
  function create(d){return {...d,...renderers[d.id](d.w,d.h)};}
  function prepare(id,w,h){
    cancelWarm();
    if(!renderers[id]||id===room?.id)return;
    const d=spec(id,w,h);
    warmFrom=page?.body?.dataset?.scene;
    const prepared=()=>warm?.key===d.key||recent.get(id)?.stage.key===d.key;
    if(prepared())return;
    warmTicket=requestIdleCallback(deadline=>{
      warmTicket=0;
      if(document.hidden||deadline.timeRemaining()<4||room?.id===id||prepared())return;
      // A prepared replacement supersedes the old aspect ratio. Never
      // keep two full-size sets for the same room across a resize.
      take(id)?.dispose?.();
      takeWarm()?.dispose?.();warm=create(d);
      warmTimer=setTimeout(()=>takeWarm()?.dispose?.(),8000);
    });
  }
  const canPlay=(id)=>ids.includes(id)||!!rects[id];
  function install(host,blocked,redraw){
    function target(e){
      return room&&!room.blocked&&canPlay(room.id)&&!blocked(e.target)&&e.isPrimary!==false&&e.button<=0&&
        !e.target.closest?.('dialog,[role=dialog],#playerTuning,.popover,.narrative-toolbar,.mode-tools');
    }
    function gesture(e,kind){
      const hand=room.hand,now=performance.now(),x=clamp(e.clientX/max(1,innerWidth)),y=clamp(e.clientY/max(1,innerHeight));
      if(!hand.strength){hand.x=x;hand.y=y;}
      hand.tx=x;hand.ty=y;hand.touched=now;hand.power=kind==='move'?.75:1;
      if(kind==='down'||kind==='drag'&&now-(room.gestures.at(-1)?.when||0)>70){
        room.gestures.push({x,y,when:now});if(room.gestures.length>12)room.gestures.shift();
      }
      room.stage?.interact?.(room,kind,x,y,now);
      room.strokes++;
    }
    host.addEventListener('pointerdown',e=>{
      if(drag||!target(e))return;
      endHover();
      drag={host,id:e.pointerId,x:e.clientX,y:e.clientY};
      room.hand.down=true;
      if(e.isTrusted)host.setPointerCapture(e.pointerId);
      gesture(e,'down');redraw();
    });
    function move(e){
      if(!room||room.blocked||drag&&drag.id!==e.pointerId)return;
      // A touch still in progress after a cut, blur or resize is not
      // a new hover. A fresh primary press can start another gesture.
      if(!drag){
        if(e.buttons>0||e.pointerType==='touch'||!target(e)){
          if(room.hover===e.pointerId)endHover();
          return;
        }
        if(room.hover!==e.pointerId){endHover();room.hover=e.pointerId;}
      }
      if(drag){
        room.dx=(e.clientX-drag.x)/innerWidth;room.dy=(e.clientY-drag.y)/innerHeight;
        drag.x=e.clientX;drag.y=e.clientY;
      }
      gesture(e,drag?'drag':'move');
    }
    host.addEventListener('pointermove',move,{passive:true});
    function end(e){
      if(!drag||e&&e.pointerId!==drag.id)return;
      const released=e?.type==='pointerup';
      if(released&&Number.isFinite(e.clientX)&&Number.isFinite(e.clientY)&&
        (e.clientX!==drag.x||e.clientY!==drag.y))move(e);
      endDrag(!released,performance.now());
      if(room)redraw();
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(type,end);
    host.addEventListener('pointerleave',e=>{if(room?.hover===e.pointerId)endHover();});
    root.addEventListener('blur',()=>{endHover();end();});
  }
  const inspect=()=>room?{id:room.id,frames:room.frames,time:room.time,strokes:room.strokes,
    pressure:room.hand.pressure,cue:{...room.cue},draw:room.stage?.key||'recital',...(room.stage?.inspect?.()||{})}:null;
  const api={ids,register,supported,install,prepare,render,suspend,inspect};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ImmersiveScenes=api;
})(typeof window==='object'?window:globalThis);

/* One direct gesture on the visible stage. The playback loop owns rendering.
   A tail decays in real time so interactions still work when the song pauses.
   Frozen previews, the projector and outgoing stage canvases never own input. */
(() => {
  'use strict';
  const ids=new Set(['piano_action','tide_reef','signal_valley','silk_veil']);
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const ms=1230;
  let hand=null,current=null,revision=0;
  function clear(){hand=null;current=null;}
  function active(){return !!hand&&(hand.down||performance.now()-hand.at<ms);}
  function at(e){return [clamp(e.clientX/Math.max(1,innerWidth)),clamp(e.clientY/Math.max(1,innerHeight))];}
  function disturb(x,y,t,release=false){
    if(hand.id!=='tide_reef')return;
    const wake=hand.ripples,prior=wake.at(-1);
    if(prior){
      const distance=Math.hypot((x-prior.x)*innerWidth/Math.max(1,innerHeight),y-prior.y);
      if(distance<(release?.028:.085)||t-prior.t<(release?76:188))return;
    }
    wake.push({x,y,t});
    if(wake.length>3)wake.shift();
  }
  function install(host,blocked,redraw){
    const avoid='dialog,[role="dialog"],[role="menu"],[popover],#playerTuning,.mode-tools,.narrative-toolbar,[role="button"],#stageTools';
    host.addEventListener('pointerdown',e=>{
      if(!current||!ids.has(current.id)||e.isPrimary===false||e.button!==0||hand?.down||
        blocked(e.target)||e.target.closest?.(avoid)||e.defaultPrevented)return;
      const [x,y]=at(e),now=performance.now();
      hand={x,y,fromX:x,fromY:y,id:current.id,at:now,start:now,down:true,vx:0,vy:0,pointer:e.pointerId,points:[{x,y,t:now}],ripples:[],revision:++revision};
      disturb(x,y,now);
      if(e.isTrusted)host.setPointerCapture(e.pointerId);
      redraw();
    });
    host.addEventListener('pointermove',e=>{
      if(!hand?.down||hand.pointer!==e.pointerId)return;
      const [x,y]=at(e),now=performance.now();
      const prior=hand.points.at(-1);
      const distance=Math.hypot(x-prior.x,y-prior.y);
      if(distance>.056||(now-prior.t>46&&distance>.005)){
        hand.points.push({x,y,t:now});
        if(hand.points.length>10)hand.points.shift();
      }
      disturb(x,y,now);
      const dt=Math.max(4,now-hand.at);
      hand.vx=hand.vx*.52+.48*(x-hand.x)*1000/dt;
      hand.vy=hand.vy*.52+.48*(y-hand.y)*1000/dt;
      hand.x=x;hand.y=y;hand.at=now;
    },{passive:true});
    function release(e){
      if(!hand?.down||e&&e.pointerId!==hand.pointer)return;
      const now=performance.now(),brake=Math.exp(-(now-hand.at)/62);
      disturb(hand.x,hand.y,now,true);
      hand.vx*=brake;hand.vy*=brake;hand.down=false;hand.at=now;
      redraw();
    }
    host.addEventListener('pointerup',release);
    host.addEventListener('lostpointercapture',release);
    host.addEventListener('pointercancel',clear);
    window.addEventListener('blur',clear);
    document.addEventListener('visibilitychange',clear);
    window.addEventListener('resize',clear);
  }
  function sample(id,cue,tuning){
    if(!ids.has(id)||cue.quiet||cue.seeking||!tuning.motion||document.hidden){clear();return null;}
    if(current?.id!==id||current.generation!==cue.generation||current.seek!==cue.seek){
      hand=null;current={id,generation:cue.generation,seek:cue.seek};
    }
    if(!hand)return null;
    const now=performance.now(),age=hand.down?0:(now-hand.at)/ms;
    if(age>=1){hand=null;return null;}
    const envelope=1-age*age*(3-2*age),strength=envelope*clamp(tuning.motion);
    return {x:hand.x,y:hand.y,fromX:hand.fromX,fromY:hand.fromY,vx:hand.vx,vy:hand.vy,dx:hand.x-hand.fromX,dy:hand.y-hand.fromY,strength,age,
      seconds:(now-hand.start)/1000,ripples:hand.ripples.map(p=>({x:p.x,y:p.y,seconds:(now-p.t)/1000})),
      points:hand.points.map(p=>({x:p.x,y:p.y,age:clamp((now-p.t)/ms),seconds:(now-p.t)/1000}))};
  }
  window.StageContact={install,sample,active,clear,
    inspect:()=>({id:current?.id||null,active:active(),down:!!hand?.down,revision,ripples:hand?.ripples.length||0,points:hand?.points.length||0,x:hand?.x,y:hand?.y})};
})();

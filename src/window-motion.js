/* Bounded content motion; native window actions remain owned by Electron. */
(() => {
  'use strict';
  let pending=null, animation=null, rimMotion=null, surface=null, particleLayer=null, returning=null, companionTarget=null;
  let previewing=false;
  function reset(restore=false){
    if(!pending)return;
    previewing=false;
    const target=surface?.firstElementChild||companionTarget;
    if(restore&&target&&!document.hidden&&!returning){
      rimMotion?.cancel();rimMotion=null;
      returning=target.animate([{opacity:getComputedStyle(target).opacity},{opacity:surface?0:1}],{duration:175,easing:'cubic-bezier(.2,.7,.25,1)',fill:'forwards'});
      returning.finished.then(()=>reset(),()=>{});
      window.ParticleMotes?.clear();
      return;
    }
    if(restore&&returning)return;
    returning?.cancel();returning=null;
    rimMotion?.cancel();rimMotion=null;
    animation?.cancel();animation=null;pending=null;
    window.ParticleMotes?.clear();
    if(particleLayer)document.body.append(particleLayer);
    particleLayer=null;surface?.remove();surface=null;companionTarget=null;
  }
  function exit(kind='close',preview=false){
    window.EntryChime?.stop();
    if(!preview)previewing=false;
    if(returning)reset();
    if(pending)return pending;
    const quiet=matchMedia('(prefers-reduced-motion: reduce)').matches||document.hidden||
      typeof state!=='undefined'&&(state.comfortMotion===true||state.intensity===0);
    if(document.body.classList.contains('app-booting'))window.EntryPortal?.cancelBoot();
    if(quiet||document.body.classList.contains('app-booting'))return Promise.resolve(false);
    const companion=document.body.dataset.companion;
    const target=document.querySelector(companion==='mini'?'#card':companion==='desktop'?'#lyricShell':'.app-shell');
    if(!target)return Promise.resolve(false);
    const minimizing=kind==='minimize';
    const bounds=companion||minimizing?target.getBoundingClientRect():{x:0,y:0,width:innerWidth,height:innerHeight};
    const duration=companion?365:minimizing?450:690;
    const count=companion?Math.round(Math.min(330,Math.max(120,bounds.width*bounds.height/450)))
      :Math.round(Math.min(2320,1250+bounds.width*bounds.height/1900)*(minimizing?.87:1));
    const anchor={x:innerWidth*.5,y:innerHeight-12};
    window.EntryMotion?.cancel();
    window.ParticleMotes?.clear();
    if(minimizing)window.ParticleMotes?.gather(target,{count,anchor,duration});
    else{
      const targets=companion?[]:Array.from(document.querySelectorAll(
        '.brand,.sidebar .nav-item,.view.active :is(#coverWrap,#trackTitle,#miniLyric,.transport,#focusLyric,.feature-play,.browse-poster,.online-row,.track-row),.sound-field,#effectPanel h2'
      )).slice(0,42).filter(n=>n.checkVisibility({opacityProperty:true,visibilityProperty:true}))
        .map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight);
      window.ParticleMotes?.scatterExit(bounds,{count,duration,fullWindow:!companion,targets:targets.slice(0,30)});
    }
    const timing={duration,easing:'linear',fill:'forwards'};
    if(companion){
      companionTarget=target;
      animation=target.animate([{opacity:getComputedStyle(target).opacity},{opacity:0}],timing);
    }else{
      surface=document.createElement('div');
      surface.setAttribute('popover','manual');surface.setAttribute('aria-hidden','true');
      surface.id='windowExitSurface';
      Object.assign(surface.style,{position:'fixed',inset:'0',margin:'0',border:'0',padding:'0',width:'100vw',height:'100vh',background:'transparent',overflow:'hidden',pointerEvents:'none'});
      const veil=document.createElement('div'),rim=document.createElement('div');
      veil.className='window-exit-veil';rim.className='window-exit-rim';
      surface.dataset.kind=kind;
      surface.append(veil,rim);document.body.append(surface);
      particleLayer=document.getElementById('moteLayer');if(particleLayer)surface.append(particleLayer);
      surface.showPopover();
      // Only seal the last frames after the granular mask has passed. Earlier
      // in the sweep the unreleased parts of the player keep their contrast.
      animation=veil.animate(minimizing
        ?[{opacity:0},{opacity:.08,offset:.28},{opacity:.36,offset:.66},{opacity:.48}]
        :[{opacity:0},{opacity:.04,offset:.48},{opacity:.22,offset:.71},{opacity:1,offset:.86},{opacity:1}],timing);
      if(minimizing)rimMotion=rim.animate([
        {opacity:0,transform:'scale(1)'},
        {opacity:.82,transform:'scale(.995)',offset:.23},
        {opacity:.42,transform:'translateY(5vh) scale(.97,.86)',offset:.62},
        {opacity:0,transform:'translateY(27vh) scale(.56,.36)'}
      ],timing);
    }
    let deadline;
    pending=Promise.race([animation.finished.then(()=>true,()=>false),new Promise(resolve=>{deadline=setTimeout(()=>resolve(true),duration+65);})])
      .finally(()=>clearTimeout(deadline));
    return pending;
  }
  async function previewExit(){
    if(pending)return;
    const task=exit('close',true);
    if(!pending)return;
    previewing=true;
    await task;
    if(previewing&&pending===task)reset(true);
  }
  window.addEventListener('keydown',event=>{
    if(previewing&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();reset();}
  },true);
  window.addEventListener('pointerdown',()=>{if(previewing)reset();},true);
  window.WindowMotion={exit,previewExit,reset,cancelRange,inspect:()=>({pending:!!pending,previewing,returning:!!returning,animations:Number(!!animation),opacity:surface?Number(getComputedStyle(surface.firstElementChild).opacity):null})};
  const rangeSelector='input[type=range]';
  let rangeGesture=null;
  function cancelRange(input){
    if(rangeGesture?.input!==input)return;
    rangeGesture.cancelled=true;
    delete input.dataset.rangeDrag;
    window.ParticleMotes?.endRange(input,false);
  }
  function finishRange(event,commit=false){
    if(!rangeGesture||(event&&event.pointerId!==rangeGesture.id))return;
    const {input,cancelled}=rangeGesture;rangeGesture=null;
    delete input.dataset.rangeDrag;
    if(!cancelled)window.ParticleMotes?.endRange(input,commit);
  }
  document.addEventListener('pointerdown',event=>{
    const input=event.target;
    if(event.button!==0||!event.isPrimary||!input.matches?.(rangeSelector)||input.disabled)return;
    finishRange();
    rangeGesture={input,id:event.pointerId};
    input.dataset.rangeDrag='';
    window.ParticleMotes?.beginRange(input);
  },{capture:true,passive:true});
  document.addEventListener('input',event=>{
    if(rangeGesture?.input===event.target&&rangeGesture.cancelled)return;
    if(event.isTrusted&&event.target.matches?.(rangeSelector))window.ParticleMotes?.trail(event.target);
  });
  document.addEventListener('change',event=>{
    if(event.isTrusted&&rangeGesture?.input!==event.target&&event.target.matches?.(rangeSelector)){
      window.ParticleMotes?.endRange(event.target);
    }
  });
  window.addEventListener('pointerup',event=>finishRange(event,true),true);
  window.addEventListener('pointercancel',event=>finishRange(event),true);
  window.addEventListener('blur',()=>finishRange());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finishRange();});
  let last=0;
  document.addEventListener('pointerup',e=>{if(window.SurfaceSystem)return;const b=e.target.closest?.('button');if(!b||b.disabled||/close|minimize/i.test(b.id)||['close','minimize'].includes(b.dataset.window)||b.dataset.action==='close'||performance.now()-last<90)return;last=performance.now();window.ParticleMotes?.interact(b,e.clientX,e.clientY);},true);
})();

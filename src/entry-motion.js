/* The usable application is already ready. This presentation never gates it. */
(() => {
  'use strict';
  let animations=[],timer=0,resolve=null,active=false,stopPortal=null,finished=Promise.resolve(),generation=0,last={count:0,targets:0,duration:0};
  const quiet=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||state.comfortMotion||state.intensity===0;
  function cancel(){generation++;stopPortal?.();stopPortal=null;clearTimeout(timer);timer=0;animations.forEach(a=>a.cancel());animations=[];if(active)ParticleMotes.clear();active=false;document.body.classList.remove('entry-materializing');if(resolve){resolve();resolve=null;}}
  function start({preview=false,skipPortal=false}={}){
    const bootPortal=preview?null:EntryPortal.takeBoot();
    cancel();const prefs=window.ListeningPersonalization?.inspect()||ListeningPrefsCore.defaults;
    if(prefs.entrySound)window.EntryChime?.play(preview);
    if(quiet()||prefs.entryStyle==='off'){
      bootPortal?.();
      last={count:0,targets:0,duration:0,reason:prefs.entryStyle==='off'?'off':'quiet'};
      return finished=Promise.resolve();
    }
    const turn=generation;active=true;finished=new Promise(r=>resolve=r);document.body.classList.add('entry-materializing');
    const duration=prefs.entryStyle==='fade'?Math.min(600,prefs.entryPace):prefs.entryPace;
    const displayed=n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n);return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&s.visibility!=='hidden'&&s.display!=='none'&&Number(s.opacity)>.01;};
    const targets=[...document.querySelectorAll('.titlebar .brand,.sidebar .nav-item,.sidebar > .eyebrow,#playerView.active #coverWrap,#playerView.active .track-copy,#playerView.active .transport,.view.active .library-header,.view.active .workspace-tools,.view.active .track-row,#focusLyric.has-text')]
      .filter(displayed).slice(0,24).map(n=>({...n.getBoundingClientRect().toJSON(),weight:n.closest('.content')?3:1}));
    const portal=prefs.entryStyle==='portal'&&!skipPortal;
    const portalDuration=portal?Math.min(1180,Math.round(duration*.77)):0;
    const assemblyDuration=bootPortal?Math.min(665,duration*.49):Math.max(420,duration-Math.round(portalDuration*.63));
    const amount=prefs.entryStyle==='portal'?({light:740,rich:1320,full:1920})[prefs.entryDensity]:({light:490,rich:950,full:1520})[prefs.entryDensity];
    last={count:0,targets:targets.length,duration,firstFrame:performance.now()};
    const assemble=()=>{
      if(turn!==generation)return;
      last.count=ParticleMotes.materialize(targets,{duration:assemblyDuration,count:amount});
    };
    if(bootPortal&&(portal||prefs.entryStyle==='assembly')){
      stopPortal=bootPortal;
      stopPortal.reveal();
      if(!document.hidden)assemble();
      else document.addEventListener('visibilitychange',assemble,{once:true});
    }else if(portal&&preview){
      stopPortal=EntryPortal.start({duration:portalDuration,density:prefs.entryDensity,onReveal:assemble});
    }else if(prefs.entryStyle==='assembly'||prefs.entryStyle==='portal'){
      bootPortal?.();
      assemble();
    }
    animations=[...document.querySelectorAll('.titlebar,.sidebar,.content,#focusLyric')].filter(displayed).map((n,i)=>{
      const opacity=Number(getComputedStyle(n).opacity),delay=Math.min(100,i*32);
      // Transform or filter on an ancestor re-anchors fixed descendants.
      // Keep every playback control in its final coordinates throughout entry.
      return n.animate([{opacity:opacity*.8},{opacity:opacity*.9,offset:.34},{opacity}],{duration:Math.min(510,duration-delay),delay,easing:'cubic-bezier(.2,.7,.2,1)'});
    });
    timer=setTimeout(()=>{if(turn===generation)cancel();},(bootPortal?Math.max(490,assemblyDuration):duration)+80);return finished;
  }
  window.EntryMotion={start,cancel,get finished(){return finished;},inspect:()=>({active,...last})};
  function skip(){if(active){cancel();window.EntryChime?.stop();}}
  window.addEventListener('pointerdown',skip,{capture:true,passive:true});
  window.addEventListener('keydown',skip,true);
  window.addEventListener('resize',()=>{if(active)cancel();},{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)cancel();});
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',event=>{if(event.matches&&active)cancel();});
})();

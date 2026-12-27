/* Read-only stage display. Interpolate between host transport anchors, but
   never infer a seek, repeat or song change from a wall clock. */
(()=>{
  'use strict';
  // Both the embedded preview and the detached view measure this block.
  // Keep explicit companion row breaks without disabling soft wrapping.
  const companion=document.querySelector('#projectionSubtitles > :last-child');
  if(companion)companion.style.whiteSpace='pre-line';
  const bridge=window.stageProjector;if(!bridge)return;
  const gaps=[];
  const epoch=()=>performance.timeOrigin+performance.now();
  let token=0,config,current,last=0,reported=0,drift=0,interval=0,slow=0,raf=0,degraded=false;
  const clock=(sample,now)=>sample.time+(sample.paused||sample.seeking?0:Math.min(400,Math.max(0,now-sample.at))*sample.rate/1000);
  const queue=()=>{if(!raf)raf=requestAnimationFrame(render);};
  // Detached windows still receive transport heartbeats while paused. Only
  // remember a frame that actually drew, so late resources can finish loading.
  let drawnKey='',pendingKey='';
  function pausedKey(tick){
    if(!tick.paused||tick.seeking)return '';
    return JSON.stringify([tick.time,tick.rate,tick.score,tick.surtitles,innerWidth,innerHeight,window.devicePixelRatio]);
  }
  function render(){
    raf=0;if(!current)return;
    const now=epoch(),time=clock(current,now);
    if(last&&!current.paused){
      const gap=now-last;
      interval=gap;
      gaps.push(gap);if(gaps.length>240)gaps.shift();
      slow=gap>48?slow+1:Math.max(0,slow-1);
      if(slow>9&&!degraded){
        degraded=true;
        config.visual={...config.visual,qualityLevel:0};
        config.tuning={...config.tuning,particles:config.tuning.particles*.5};
        StageView.configure(config);
      }
    }
    last=now;
    drawnKey=StageView.frame({...current,time})?pendingKey:'';
    report(now);
    if(!current.paused&&!current.seeking&&now-current.at<420)queue();
  }
  function report(now){
    if(now-reported>155||!reported){
      const stats=StageView.inspect();reported=now;
      const frame95=gaps.length?gaps.slice().sort((a,b)=>a-b)[Math.ceil(gaps.length*.95)-1]:0;
      bridge.report({...stats,error:!!stats.error,seq:current.seq,at:now,interval,frame95,drift,token,
        quality:config.visual.qualityLevel,audio:document.querySelectorAll('audio,video').length,
        width:innerWidth,height:innerHeight});
    }
  }
  bridge.subscribe(packet=>{
    const {snapshot,tick}=packet;
    if(token&&packet.token!==token||!tick||current&&tick.seq<=current.seq)return;
    if(snapshot){
      if(config&&(snapshot.generation<config.generation||snapshot.generation===config.generation&&snapshot.revision<config.revision))return;
      if(!StageViewModel.accepts(snapshot,tick)||!StageView.configure(snapshot))return;
      config=snapshot;token=packet.token;reported=0;degraded=false;slow=0;
    }
    if(!StageViewModel.accepts(config,tick))return;
    const reset=!current||snapshot||tick.seek!==current.seek||current.paused!==tick.paused||tick.seeking||current.seeking;
    drift=reset?0:Math.abs(clock(current,tick.at)-tick.time)*1000;
    if(reset){reported=0;last=0;drawnKey='';}
    current=tick;
    pendingKey=pausedKey(tick);
    // Consume seq even for skipped frames, and keep the host's health report
    // current. StageView owns independent image, font and resize redraws.
    if(!raf&&pendingKey&&pendingKey===drawnKey&&!window.ListeningStudio.animating()){
      report(epoch());
      return;
    }
    queue();
  });
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&current){drawnKey='';queue();}
  });
  addEventListener('pagehide',()=>{cancelAnimationFrame(raf);current=config=null;},{once:true});
})();
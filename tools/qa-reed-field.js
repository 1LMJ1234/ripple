'use strict';
// Exercise the real Electron compositor and audio scheduler in the isolated
// profile, including a driver reset. No QA-only code runs inside the product.
module.exports=async({evaluate:ev,assert,capture,report,wait,fallback,call})=>{
  report.boundaries.push('Draw counts are calls to the scene, not measured display presentation. Audio uses the isolated local calibration file at zero master gain.');
  const until=async(expression,label,timeout=6000)=>{
    const start=Date.now();
    while(Date.now()-start<timeout){
      if(await ev(expression))return assert(true,label);
      await wait(72);
    }
    throw Error('Timed out '+label+' '+JSON.stringify(await ev('ReedMeadow.inspect()')));
  };
  report.transition=await ev(`(async()=>{
    await EntryMotion.finished;
    Appearance.set('dark');setFrameRateLimit(60,false);setQuality('ultra',false);applyMaterial('liquid');
    state.playMode='one';syncPlayModeButton();setPlaybackIntent(true);await playAudio();
    await ListeningDesign.go('standard');
    const before=UiMotion.status();
    // A mode entrance still owns the dock when the listening space changes.
    // This used to send the CSS motion path as the first frame's offset.
    const steel=$('#playerView .transport');
    const cssOffset=getComputedStyle(steel).offset;
    UiMotion.mode(UiMotion.prepareMode());
    const flights=[ListeningDesign.go('immersive'),ListeningDesign.go('standard'),ListeningDesign.go('immersive')];
    const during=UiMotion.status();
    await Promise.all(flights);
    return {cssOffset,before,during,settled:UiMotion.status(),mode:MusicSpace.inspect().mode};
  })()`);
  const flight=report.transition;
  assert(flight.mode==='immersive'&&flight.during.retargets>flight.before.retargets,'rapid standard and immersive reversals take over a still moving control');
  await until("!UiMotion.status().artwork&&!UiMotion.status().space&&!document.querySelector('.motion-artwork,.motion-mode-outgoing,.motion-artwork-muted')",'transient artwork and controls return to their owners');
  report.reference=await ev(`(async()=>{
    // A fixed frame on a separate canvas makes it possible to compare both
    // paths before the live scene starts. No application flags are added.
    const proto=HTMLCanvasElement.prototype,native=proto.getContext;
    ReedMeadow.destroy();
    try {
      proto.getContext=function(kind,options){
        const result=native.apply(this,arguments);
        if(kind==='webgl2')window.__meadowGL=result;
        return result;
      };
      ReedMeadow.prepare();
    } finally {proto.getContext=native;}
    const w=1180,h=780;
    const ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
    const p={width:w,height:h,now:32000,quality:2,low:.54,mid:.32,high:.16,
      pace:1,controls:[1,1.4,1.6,.85],intensity:.82,bursts:[{x:w*.37,y:h*.4,born:31354,scene:'reeds',strength:1}]};
    const paint=()=>{
      ctx.clearRect(0,0,w,h);
      ReedMeadow.render(ctx,p);
      return ctx.getImageData(0,0,w,h).data;
    };
    const sample=bytes=>{
      let sum=0,hash=1,bright=0;
      for(let i=0;i<bytes.length;i+=4){
        sum+=bytes[i];hash=(Math.imul(hash,31)+bytes[i])>>>0;
        if(bytes[i]>174&&bytes[i+1]>130)bright++;
      }
      return {hash,red:sum/(w*h),bright};
    };
    const began=performance.now();
    let first=paint();
    while(ReedMeadow.inspect().batch?.state==='linking'&&performance.now()-began<5500){
      await new Promise(requestAnimationFrame);
      first=paint();
    }
    const initial=ReedMeadow.inspect();
    const still=sample(first);
    const gl=window.__meadowGL;
    window.__meadowReset=gl?.getExtension('WEBGL_lose_context');
    window.__meadowCompare=()=>{
      const next=paint();
      let worst=0,sum=0,large=0;
      for(let i=0;i<first.length;i++){
        const d=Math.abs(first[i]-next[i]);
        sum+=d;if(d>4)large++;worst=Math.max(worst,d);
      }
      return {stats:sample(next),mean:sum/first.length,worst,large,scene:ReedMeadow.inspect()};
    };
    window.__meadowPaint=paint;
    return {still,initial,canReset:!!window.__meadowReset,error:gl?.getError()};
  })()`);
  const ref=report.reference;
  assert(ref.initial.plants>330&&ref.initial.plumes===9&&ref.still.bright>40000,'same dense sunlit field with the pointer gust and all nine textured seed heads');
  if(fallback){
    assert(!ref.canReset&&ref.initial.batch.state==='fallback'&&ref.initial.backend==='native-canvas-projection','WebGL blocked at launch, Canvas projection succeeds');
  }else{
    assert(ref.canReset&&ref.error===0&&ref.initial.batch.state==='ready'&&ref.initial.backend==='webgl2-ribbons','linked the two ordered draws in a hardware context');
    assert(ref.initial.batch.vertices>=90000&&ref.initial.batch.vertices<=ref.initial.batch.capacity&&ref.initial.batch.instances>900,'dynamic ribbon capacity and instanced near bank');
    await ev('window.__meadowReset.loseContext()');
    await until("ReedMeadow.inspect().batch?.state==='lost'",'the context loss is acknowledged');
    report.loss=await ev('window.__meadowCompare()');
    const loss=report.loss;
    assert(loss.scene.backend==='native-canvas-projection'&&loss.scene.plants===ref.initial.plants&&loss.scene.flow===ref.initial.flow,'same plants, phase and gust on the continuity frame');
    assert(loss.mean<1.65&&loss.worst<125&&loss.large<230000,'matched appearance and fine edges against Canvas on a fixed 1180 × 780 frame');
    await ev('window.__meadowReset.restoreContext()');
    await until("ReedMeadow.inspect().batch?.restores===1",'the graphics driver returns');
    await until("(__meadowPaint(),ReedMeadow.inspect().batch?.state==='ready')",'rebuilt the atlas, VAO and buffers');
    report.restored=await ev('window.__meadowCompare()');
    assert(report.restored.mean<.05&&report.restored.scene.batch.links===2&&report.restored.scene.batch.atlasUploads===1,'restored at the original time with no duplicate GPU uploads');
  }
  report.scales=await ev(`(()=>{
    delete window.__meadowPaint;delete window.__meadowCompare;
    const samples=[];
    for(const [w,h,dpr,quality] of [[822,620,1.5,0],[1240,720,1,1],[1180,780,2,2],[1650,840,2,2]]){
      const dst=new OffscreenCanvas(Math.floor(w*dpr),Math.floor(h*dpr));
      const ctx=dst.getContext('2d');ctx.scale(dpr,dpr);
      const p={width:w,height:h,intensity:.9,quality,controls:[1.175,1.6,1.6,1.6],now:32000,low:.28,mid:.46,high:.62};
      for(let i=0;i<2;i++){p.now+=16;ReedMeadow.render(ctx,p);}
      const s=ReedMeadow.inspect();
      samples.push({w,h,dpr,quality,plants:s.plants,backend:s.backend,metrics:s.batch,error:window.__meadowGL?.getError()});
      dst.width=dst.height=1;
    }
    return samples;
  })()`);
  for(const item of report.scales){
    assert(item.backend===ref.initial.backend&&item.plants>100,'resize keeps the requested path at '+item.w+' × '+item.h+' @ '+item.dpr);
    if(!fallback){
      const s=item.metrics;
      assert(item.error===0&&s.width*s.height<=5250000&&s.vertices<=s.capacity&&s.atlasUploads===1&&s.links===2,'bounded texture and geometry after resizing at '+item.dpr+'×');
      if(item.w===1180)assert(s.width===2360&&s.height===1560,'native 2× target retains half-pixel detail');
    }
  }
  await ev(`(()=>{
    const s=SceneRegistry.byId.get('reeds');
    applyTheme(s.theme,false);setScene(s.id,false,false);setAtmosphere(s.atmosphere,false,false);
    state.intensity=82;
  })()`);
  await until("ReedMeadow.inspect().active&&ReedMeadow.inspect().width===innerWidth&&ReedMeadow.inspect().height===innerHeight",'active renderer owns the scene at the actual viewport');
  await wait(870);
  const point=await ev('[Math.round(innerWidth*.59),Math.round(innerHeight*.4)]');
  const [x,y]=point;
  const mouse=(type,x,y,buttons)=>call('Input.dispatchMouseEvent',{type,x,y,buttons,button:'left',clickCount:1});
  await mouse('mousePressed',x,y,1);
  for(let i=0;i<8;i++)await mouse('mouseMoved',x+8*i,y-i*2,1);
  await mouse('mouseReleased',x+56,y-14,0);
  report.pointer=await ev("state.sceneBursts.filter(b=>b.scene==='reeds').length");
  assert(report.pointer>0,'native pointer drag sends a gust into the live meadow');
  await capture('wind');
  report.timing=await ev(`(async()=>{
    const before=ReedMeadow.inspect(),draw=ReedMeadow.render;
    const start=performance.now(),cost=[],gaps=[];
    let prev=start;
    ReedMeadow.render=(ctx,p)=>{
      const at=performance.now();
      const output=draw(ctx,p);
      gaps.push(at-prev);prev=at;
      cost.push(performance.now()-at);
      return output;
    };
    try {while(performance.now()-start<3550)await new Promise(requestAnimationFrame);}
    finally{ReedMeadow.render=draw;}
    const duration=performance.now()-start;
    const q=(rows,p)=>+rows.sort((a,b)=>a-b)[Math.floor(rows.length*p)]?.toFixed(1);
    return {before,after:ReedMeadow.inspect(),duration,draws:cost.length,rate:+(cost.length*1000/duration).toFixed(1),
      p50Ms:q(cost,.5),p95Ms:q(cost,.95),gap95Ms:q(gaps,.95),audio:!audio.paused&&!audio.error,gl:window.__meadowGL?.getError()};
  })()`);
  const t=report.timing;
  assert(t.audio&&t.after.flow>t.before.flow&&t.draws>15&&t.after.backend===ref.initial.backend,'music and gusts advance in the active path');
  if(!fallback){
    const b=t.before.batch,a=t.after.batch;
    assert(t.gl===0&&a.frames-b.frames===t.draws&&a.bankUploads===b.bankUploads&&a.atlasUploads===b.atlasUploads,'stable uploads and an actual batch for every draw');
  }
  report.retire=await ev(`(async()=>{
    const first=ReedMeadow.inspect();
    await ListeningDesign.go('standard');
    const away={...ReedMeadow.inspect(),allowed:ListeningStudio.sceneAllowed(),mode:MusicSpace.inspect().mode};
    await ListeningDesign.go('immersive');
    const start=performance.now();
    while(!ReedMeadow.inspect().active&&performance.now()-start<3000)await new Promise(requestAnimationFrame);
    const second=ReedMeadow.inspect();
    return {first,away,second};
  })()`);
  const r=report.retire;
  assert(!r.away.active&&r.second.active&&r.first.batch.links===r.second.batch.links,'brief visit to daily player suspends and reuses the field');
  if(!fallback&&report.conditions.requested[2]===1){
    await ev("ListeningDesign.go('standard')");
    const parked=await ev("ReedMeadow.inspect()");
    assert(!parked.active&&parked.batch.frames>0,'there is a live allocation to release after the grace interval');
    await until("!ReedMeadow.inspect().batch",'fifteen idle seconds retire the GPU allocation',19500);
    report.parked=await ev('ReedMeadow.inspect()');
    assert(!report.parked.active&&report.parked.flow===parked.flow&&report.parked.time===parked.time,'an idle field does not advance during release');
    await ev("ListeningDesign.go('immersive')");
    await until("ReedMeadow.inspect().active&&ReedMeadow.inspect().batch?.frames>1",'a later visit recreates the two passages of geometry');
    report.reopened=await ev("ReedMeadow.inspect()");
    assert(report.reopened.batch.links===1&&report.reopened.batch.atlasUploads===1&&report.reopened.flow>=parked.flow,'one fresh link and texture restore the retained wind phase');
  }
  await ev(`(async()=>{
    await ListeningDesign.go('standard');
    ReedMeadow.destroy();ReedMeadow.destroy();
    delete window.__meadowGL;delete window.__meadowReset;
  })()`);
  assert(await ev('!ReedMeadow.inspect().batch&&!ReedMeadow.inspect().active&&ReedMeadow.inspect().time===0'),'idempotent disposal with no retained context or clock');
};

'use strict';
module.exports=async({evaluate:ev,call,assert,capture,wait,report})=>{
  const result=report.architecture={hall:[],terrain:[]};
  const waitUntil=async code=>{
    for(let i=0;i<88;i++){if(await ev(code))return true;await wait(70);}
    return false;
  };
  const scene=async id=>{
    await ev(`(async()=>{await ListeningDesign.go('immersive');const item=SceneRegistry.byId.get('${id}');applyTheme(item.theme,false);setScene(item.id,false,false);setAtmosphere('none',false,false);setQuality('ultra',false);showSceneOnly(true);})()`);
    await wait(770);
    assert(await waitUntil("!SceneTransitions.status().snapshot&&state.sceneViewing"),id+" is displayed in the live player");
  };
  const press=async(x,y)=>{
    for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
  };
  const roundtrip=`(p,view,proj,offset=0)=>{const coordinate=i=>p[0]*view[i]+p[1]*view[i+4]+p[2]*view[i+8]+view[i+12];const w=-coordinate(2);return [(1+proj[0]*coordinate(0)/w)*innerWidth*.5,(1+offset-proj[5]*coordinate(1)/w)*innerHeight*.5]}`;
  const id=()=>ev('JSON.stringify([state.current,audio.src,audio.paused,audio.currentTime,state.trackSelectionGeneration])');
  const before=await id();
  await scene('sanctum');
  for(const [quality,scale] of [['ultra',112],['eco',55],['ultra',165]]){
    await ev(`setQuality('${quality}',false);state.tune.sanctum={vault:${scale}};requestVisualPreview()`);
    await wait(508);
    const stats=await ev(`(()=>{const m=monolithRenderer;return {level:m.sceneQuality,depth:m.viewState?.depth,visible:m.visible,ready:m.ready,instances:m.instanceCount,mirror:m.mirror?[m.mirror.width,m.mirror.height]:null,err:m.gl.getError()}})()`);
    result.hall.push(stats);
    assert(stats.ready&&stats.visible&&stats.instances>140&&!stats.err,'visible hall renders without WebGL errors at '+quality+' '+scale);
    assert(quality==='eco'?!stats.mirror:stats.mirror&&stats.mirror[0]<=760&&stats.mirror[1]<=480,'limited reflection and economy release at '+scale);
    const [x,y]=await ev('[innerWidth*.587,innerHeight*.788]');
    await press(x,y);await wait(132);
    const xy=await ev(`(()=>{const {ripple,viewState:{projection,view}}=monolithRenderer;return (${roundtrip})([ripple.x,Sanctum.floorY,ripple.z],view,projection)})()`);
    stats.roundTrip=Math.hypot(xy[0]-x,xy[1]-y);
    assert(stats.roundTrip<3,'floor interaction follows the displayed depth at '+scale);
    await capture('vault-'+scale);
  }
  assert(result.hall[2].depth>result.hall[0].depth&&result.hall[0].depth>result.hall[1].depth,'vault slider changes the geometry of a paused scene');
  const recovery=async name=>{
    const ext=await ev(`(()=>{const r=${name};window.auditLoss=r.gl.getExtension('WEBGL_lose_context');if(auditLoss)auditLoss.loseContext();return !!auditLoss})()`);
    assert(ext&&await waitUntil('!'+name+'.ready'),'context loss detected on '+name);
    await wait(235);
    await ev('auditLoss.restoreContext()');
    assert(await waitUntil(name+'.ready&&'+name+'.instanceCount>0&&!'+name+'.gl.isContextLost()'),'renderer recovers on '+name);
    await wait(435);
    assert(await ev(name+'.gl.getError()===0'),'no GL errors after restoration on '+name);
    await capture('restored-'+name);
  };
  await recovery('monolithRenderer');
  await scene('cyber');
  for(const mode of ['orbit','top','low','free']){
    await ev(`state.cyberCam='${mode}';state.cyberRipples.length=0;requestVisualPreview()`);
    await wait(354);
    const [x,y]=await ev('[innerWidth*.579,innerHeight*.532]');
    await press(x,y);await wait(86);
    const stats=await ev(`(()=>{const c=cyberRenderer,p=state.cyberRipples.at(-1),{view,projection}=c.camera;return {mode:state.cyberCam,ready:c.ready,count:c.instanceCount,err:c.gl.getError(),tap:p&&(${roundtrip})([p.x,2.2,p.z],view,projection,.078)}})()`);
    result.terrain.push(stats);
    assert(stats.ready&&stats.count>1000&&!stats.err,'visible voxel terrain and gestures in '+mode);
    assert(stats.tap&&Math.hypot(stats.tap[0]-x,stats.tap[1]-y)<11,'a pointer projects back into the same cap in '+mode);
    await capture('terrain-'+mode);
  }
  await recovery('cyberRenderer');
  assert(before===await id(),'reflection passes, reinitialization and gestures leave the media clock unchanged');
};

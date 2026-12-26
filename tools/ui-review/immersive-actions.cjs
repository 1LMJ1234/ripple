'use strict';
// Supplement the seven new instrument tests and the three physical exhibits
// with a real pointer hit on every remaining renderer in the fixture app.
module.exports=async ({e,test,runJS,ready,wait,call,report})=>{
  const names=process.env.RIPPLE_REVIEW_SCENES?.split(',')||await e("SceneRegistry.items.filter(it=>!['immersive','exhibit'].includes(it.renderer)).map(it=>it.id)");
  const [w,h]=await e('[innerWidth,innerHeight]');
  const dispatch=(type,x,y)=>call('Input.dispatchMouseEvent',{type,x:x*w,y:y*h,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:type==='mouseMoved'?0:1});
  const signal=()=>e('('+function(){
    const id=state.scene;
    if(NarrativeScenes.supported(id)){
      const a=NarrativeScenes.inspect();
      return id==='fogged_car'?a.manualSamples:id==='city_lights'?a.view.x:a.lookX;
    }
    if(ImmersiveScenes.supported(id))return ImmersiveScenes.inspect().strokes;
    if(id==='bamboo_dawn')return BambooScene.inspect().gust?.sequence||0;
    if(id==='dusk_beacon')return BeaconScene.inspect().wakes;
    if(id==='sanctum')return monolithRenderer?.ripple?.born||-1;
    if(id==='cyber')return state.cyberRipples.length;
    return state.sceneBursts.filter(n=>n.scene===id).at(-1)?.born||0;
  }+')()');
  const drags=new Set(['bamboo_dawn','dusk_beacon','fogged_car','city_lights','neon_alley','rain_platform']);
  report.interactions=[];
  await e('showSceneOnly(true)');
  for(const id of names){
    await runJS(id=>{applySceneFromBrowser(id);},id);
    test(id+' ready',await ready(id));
    await wait(161);
    const start=await signal(),y=id==='dusk_beacon'?.71:id==='bamboo_dawn'?.64:.39;
    await dispatch('mousePressed',.41,y);
    if(drags.has(id)){
      for(let k=1;k<=6;k++){await dispatch('mouseMoved',.41+k*.021,y+.008*k);await wait(41);}
      await dispatch('mouseReleased',.536,y+.048);
    }else await dispatch('mouseReleased',.41,y);
    await wait(64);
    const end=await signal();
    const stable=await runJS(id=>MusicSpace.mode==='immersive'&&state.scene===id&&Math.abs(MusicSpace.clock()-2.34)<.13,id);
    const pass=stable&&Number.isFinite(end)&&start!==end;
    report.interactions.push({id,start,end,stable,pass});
    console.log(id,pass,start,end);
  }
  await e('showSceneOnly(false)');
  test('every renderer receives actual pointer input without changing modes or seeking',report.interactions.every(r=>r.pass));
};

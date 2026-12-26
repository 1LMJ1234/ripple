'use strict';
// Exercise native pointer capture over the full player, including when paused.
module.exports=async ({e,expect,test,runJS,ready,wait,snap,call,report})=>{
  const [W,H]=await e('[innerWidth,innerHeight]');
  const events=[];
  const inspect=()=>e('ImmersiveScenes.inspect()');
  const paint=(type,x,y,pressed=true)=>call('Input.dispatchMouseEvent',{
    type,x:x*W,y:y*H,button:pressed?'left':'none',buttons:pressed&&type!=='mouseReleased'?1:0,clickCount:type==='mouseMoved'?0:1
  });
  const choose=async id=>{
    await runJS(id=>{applySceneFromBrowser(id);},id);
    test(id+' is ready',await ready(id));
    await wait(220);
  };
  const corner=await e('({volume:state.volume,rate:audio.playbackRate})');
  const changes=async(id,points,check)=>{
    await choose(id);
    const from=await inspect();
    const [x,y]=points[0];
    if(process.env.RIPPLE_REVIEW_SAMPLE)await snap(id+'-idle',80);
    await paint('mousePressed',x,y);
    await wait(93);
    const [a,b]=points.at(-1);
    for(let i=1;i<8;i++){
      await paint('mouseMoved',x+(a-x)*i/7,y+(b-y)*i/7);
      await wait(22);
    }
    await wait(162);
    const held=await inspect();
    await snap(id+'-touch',60);
    await paint('mouseReleased',a,b);
    await wait(460);
    const released=await inspect();
    events.push({id,from,held,released});
    console.log(id,held);
    test(id+' responds to pointer',held.strokes>from.strokes&&held.pressure>.48&&check(held,from));
    test(id+' releases pointer',released.pressure<.26);
    await expect(id+' retains paused transport',id);
  };
  await e('showSceneOnly(true)');
  await wait(580);
  await changes('sun_gate',[[.48,.47],[.54,.41]],()=>true);
  await changes('ferro_tide',[[.31,.31],[.58,.48]],held=>held.field>.38);
  await wait(510);
  test('ferrofluid relaxes after release',(await inspect()).field<.05);
  await changes('rain_court',[[.78,.79],[.66,.74]],s=>s.evades>0&&s.ringCount>0&&s.falling>0);
  await changes('glass_chimes',[[.31,.24],[.57,.28]],s=>s.impulses>2&&s.maxAngle>0&&s.maxAngle<.19);
  await changes('paper_hill',[[.22,.52],[.34,.54]],s=>s.pan>34&&Math.abs(s.ride.spin*s.ride.radius-s.ride.distance)<1e-7);
  const w=840*W/H,scale=Math.min(.963,w/1220);
  const x=.498+333*scale/w,y=(622-113*scale)/840;
  await changes('night_radio',[[x+.035,y],[x,y+.074]],(s,before)=>Math.abs(s.tuning-before.tuning)>.15&&Math.abs(s.angle)<=2.6&&Math.abs(371+s.tuning*480-s.needle)<1e-7);
  await changes('forest_glow',[[.48,.54],[.68,.32]],s=>s.flySpeed>0&&s.flySpeed<=390&&s.chasing>0);
  await e('showSceneOnly(false)');
  await wait(460);
  const now=await e('({volume:state.volume,rate:audio.playbackRate})');
  test('visual interaction leaves gain and playback rate alone',corner.volume===now.volume&&corner.rate===now.rate);
  await choose('fogged_car');
  const start=await e('NarrativeScenes.inspect().manualSamples');
  await paint('mousePressed',.51,.27);
  for(let i=0;i<9;i++){
    await paint('mouseMoved',.51+i*.023,.29+i*.015);
    await wait(25);
  }
  await paint('mouseReleased',.71,.43);
  await snap('wipe',240);
  const after=await e('NarrativeScenes.inspect().manualSamples');
  console.log('fog',start,after);
  test('manual wipe remains available',after>start);
  await expect('fog gesture keeps transport','fogged_car');
  await choose('marquee');
  await paint('mouseMoved',.81,.43,false);
  await wait(195);
  await snap('spotlight',90);
  test('illustrated backdrop receives pointer gestures',(await inspect()).strokes>0);
  await expect('spotlight keeps player','marquee');
  report.gestures=events;
};

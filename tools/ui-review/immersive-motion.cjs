'use strict';
// Real media clock, a muted local calibration fixture, and an original timed line.
// Compare only the central upper set so lyric motion cannot pass for scene motion.
module.exports=async ({e,click,runJS,test,ready,report,wait,call,snap})=>{
  const names=process.env.RIPPLE_REVIEW_SCENES?.split(',')||await e('SceneRegistry.items.map(s=>s.id)');
  const [width,height]=await e('[innerWidth,innerHeight]');
  const clip={x:width*.11,y:height*.17,width:width*.78,height:height*.34,scale:.24};
  const pixels=async()=>{
    const {data}=await call('Page.captureScreenshot',{format:'png',clip});
    return runJS(async payload=>{
      const img=new Image();
      img.src='data:image/png;base64,'+payload;
      await img.decode();
      const can=document.createElement('canvas');
      can.width=154;can.height=54;
      const g=can.getContext('2d');
      g.drawImage(img,0,0,154,54);
      return Array.from(g.getImageData(0,0,154,54).data);
    },data);
  };
  const snapshot=()=>e('({id:state.scene,clock:MusicSpace.clock(),mode:MusicSpace.mode,playing:state.playing,lyric:SceneVerse.inspect(),word:SceneVerse.cue(state.scene),bamboo:state.scene==="bamboo_dawn"?BambooScene.inspect():null,set:ImmersiveScenes.inspect()})');
  report.motion=[];
  await e("setLyrics(['光落在你经过的每一扇窗','起风的方向有一盏灯'].map((text,j)=>({text,t:5.5*j,words:Array.from(text,(text,i)=>({text,startTime:5.5*j+i*.5,endTime:5.5*j+i*.5+.47}))})));MusicSpace.seek(.5)");
  await click('#play');
  await wait(420);
  for(const id of names){
    await runJS(id=>{applySceneFromBrowser(id);MusicSpace.seek(.72);},id);
    test(id+' is ready',await ready(id));
    await e('setFocusHidden(true)');
    await wait(423);
    const from=await snapshot(),a=await pixels();
    await wait(548);
    const b=await pixels(),to=await snapshot();
    let delta=0,changed=0;
    for(let i=0;i<a.length;i+=4){
      const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
      delta+=d;if(d>=4)changed++;
    }
    const pass=to.id===id&&to.mode==='immersive'&&to.playing&&to.clock>from.clock&&changed>0;
    const curve=!to.set||to.set.cue?.live&&to.set.cue.p>from.set.cue.p&&to.set.cue.level>.01;
    report.motion.push({id,from,to,delta,changed,pass,curve});
    if(from.bamboo)console.log('bamboo',from.bamboo.mode,from.bamboo.clock,to.bamboo.clock,from.bamboo.leaves);
    console.log(id,changed,delta,from.word?.progress,to.word?.progress,to.set?.cue?.level,pass,curve);
    if(process.env.RIPPLE_REVIEW_SAMPLE)await snap(id+'-verse',30);
  }
  await e('audio.pause();setFocusHidden(false)');
  test('every selected set moves independently of text',report.motion.every(v=>v.pass));
  test('all active scenery instruments follow the timed glyph',report.motion.every(v=>v.curve));
};

'use strict';
// Capture directly from the isolated, muted fixture player. Output frame times
// are recorded by Chromium. No draw calls or timing overrides are injected.
module.exports=async function({e,call,socket,out,test,runJS,wait,click,snap,ready,report}){
  const chapters=[
    ['sun_gate','落日沿着石阶沉入海面','伸手就能触到远方',[.51,.35],[.58,.48]],
    ['ferro_tide','一滴黑夜落在金色潮头','仿佛星辰浮上水面',[.31,.39],[.58,.51]],
    ['rain_court','檐下的雨落进石青色的池塘','一尾鱼游进了灯影',[.74,.71],[.52,.66]],
    ['glass_chimes','风经过时水晶开出一道虹','听见了透明的回声',[.21,.39],[.84,.25]],
    ['paper_hill','我们坐上开往山顶的末班车','等每扇窗都亮起来',[.28,.36],[.46,.37]],
    ['night_radio','转动旋钮遇见一个慢慢的夜','留一盏灯听到天明'],
    ['forest_glow','有微光停在深林的叶脉上','沿着小溪找到归路',[.35,.48],[.63,.32]]
  ];
  const [W,H]=await e('[innerWidth,innerHeight]');
  const film=require('./movie.cjs');
  const pointer=(type,x,y)=>call('Input.dispatchMouseEvent',{type,x:x*W,y:y*H,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:type==='mouseMoved'?0:1});
  const takeGesture=process.env.RIPPLE_REVIEW_GESTURE==='1';
  report.chapters=[];
  for(const [id,text,next,a,b] of chapters){
    await runJS((id,text,next)=>{
      applySceneFromBrowser(id);
      const size=4.5/Array.from(text).length;
      const words=Array.from(text,(text,i)=>({text,startTime:i*size,endTime:i*size+size*.964}));
      setLyrics([{text,t:0,words},{text:next,t:4.72}]);MusicSpace.seek(.38);
      setFocusHidden(true);
    },id,text,next);
    test(id+' ready',await ready(id));
    await wait(485);
    await e('setFocusHidden(true)');
    const camera=await film({call,socket,out,name:id,maxWidth:1440,maxHeight:860,quality:90});
    camera.mark('start',id);
    await e('audio.play()');
    await wait(871);
    const from=await e('ImmersiveScenes.inspect()');
    if(takeGesture){
      let origin=a,end=b;
      if(id==='night_radio'){
        const [x,y]=from.dial;
        origin=[x+.68*from.radius*H/W,y];end=[x,y+.7*from.radius];
      }
      await pointer('mousePressed',...origin);
      for(let i=1;i<=16;i++){
        const p=(1-Math.cos(Math.PI*i/16))*.5;
        await pointer('mouseMoved',origin[0]+p*(end[0]-origin[0]),origin[1]+p*(end[1]-origin[1]));
        await wait(49);
      }
      await pointer('mouseReleased',...end);
      await wait(799);
    }else await wait(1598);
    const to=await e('ImmersiveScenes.inspect()');
    camera.mark('end',id);
    await wait(670);
    const {frames}=await camera.stop();
    await e('audio.pause()');
    await snap(id+'-song',80);
    report.chapters.push({id,from,to,frames:frames.length});
    console.log(id,frames.length,from.cue.level,to.cue.level,to.strokes);
    test(id+' is the selected scene',from.id===id&&to.id===id);
    test(id+' animates while timed lines progress',to.cue.p>from.cue.p&&from.cue.live&&to.cue.live&&frames.length>5);
    if(takeGesture)test(id+' heard the pointer',to.strokes>from.strokes);
  }
};

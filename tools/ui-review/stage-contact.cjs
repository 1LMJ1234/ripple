'use strict';
module.exports=async({test,e,go,runJS,wait,out,theme,snap,send,call,socket,click,report})=>{
  const ids=['piano_action','tide_reef','signal_valley','silk_veil'];
  const film=process.env.RIPPLE_REVIEW_FILM==='yes';
  await theme('dark','liquid');await go('stage');await wait(410);
  const [w,h]=await runJS(()=>{
    setQuality('ultra',false);state.autoHide=false;state.lyricTrans=false;state.comfortMotion=false;syncComfortMotion();
    const lines=['木槌敲醒沉睡的弦','潮水写下月光的名字','山谷把远灯连成星河','风拨开一层层红纱'];
    const part=Math.min(audio.duration*.5,5.75);
    setLyrics(lines.map((text,j)=>({t:j*part,text,words:[...text].map((text,i,arr)=>({
      text,startTime:part*(j+i*.94/arr.length),endTime:part*(j+(i+1)*.94/arr.length)}))})));
    ListeningStudio.set('stageStyle','piano_action');MusicSpace.seek(1.72);
    return [innerWidth,innerHeight];
  });
  const info=()=>e('StageContact.inspect()');
  const brush=async(i,real)=>{
    const from=[[.25,.622],[.59,.65],[.135,.65],[.824,.44]][i],to=[[.67,.46],[.29,.785],[.74,.82],[.964,.586]][i];
    const [X,Y]=from;await send('mouseMoved',X*w,Y*h,'none');await wait(70);
    const target=await runJS((x,y)=>{const n=document.elementFromPoint(x,y);return n.id+' '+n.className},X*w,Y*h);
    await send('mousePressed',X*w,Y*h);
    let now=await info();console.log(ids[i],target,now);
    test(ids[i]+' press lands on stage',now.id===ids[i]&&now.down&&now.active);
    for(let k=1;k<=23;k++){
      const t=(1-Math.cos(k*Math.PI/23))*.5;
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:(X+(to[0]-X)*t)*w,y:(Y+(to[1]-Y)*t)*h,buttons:1,button:'left'});
      await wait(real?36:17);
    }
    await wait(100);now=await info();
    test(ids[i]+' updates movement with bounded wake',now.down&&now.points>2&&now.points<=10&&Math.abs(now.x-to[0])<.01);
    if(i===1)test('wake follows a maximum of three independent disturbances',now.ripples>=1&&now.ripples<=3);
    if(!real)await snap(ids[i]+'-contact',55);
    await send('mouseReleased',to[0]*w,to[1]*h);await wait(86);
    now=await info();test(ids[i]+' releases pointer',!now.down&&now.active);
  };
  const read=()=>runJS(()=>{
    const el=document.querySelector('#performanceStage .feature-stage canvas');
    const sheet=document.createElement('canvas');sheet.width=100;sheet.height=60;
    const c=sheet.getContext('2d');c.drawImage(el,0,0,100,60);
    return Array.from(c.getImageData(0,0,100,60).data);
  });
  await wait(655);
  if(film){
    // Use the normal idle timer during capture. Let the recorded pointer
    // wake the player, without forcing a toolbar change at a scene cut.
    await e('audio.loop=false;state.autoHide=true;state.focusHideHintShown=true;noteUserActivity();MusicSpace.seek(0)');
    await wait(370);
  }
  const movie=film?await require('./movie.cjs')({call,socket,out,quality:94}):null;
  try{
    if(movie){
      await runJS(()=>{
        const trace=window.__stageMovie={rows:[],raf:0};
        const sample=at=>{
          trace.rows.push([at,audio.currentTime,state.focusHidden,document.body.dataset.studioStage]);
          trace.raf=requestAnimationFrame(sample);
        };
        trace.raf=requestAnimationFrame(sample);
      });
      await click('#play');await wait(200);
    }
    for(let i=0;i<ids.length;i++){
      if(movie&&i>0){
        const start=performance.now();
        const boundary=i*5.75+.018;
        while(performance.now()-start<6500&&await e('audio.currentTime')<boundary)await wait(28);
      }
      movie?.mark(ids[i]);
      await runJS((id,recording)=>{
        ListeningStudio.set('stageStyle',id);
        if(!recording)setFocusHidden(true);
      },ids[i],film);
      await wait(film?905:850);
      const before=!film&&await read();
      await brush(i,film);
      if(film)continue;
      const after=await read();const changed=after.filter((v,j)=>Math.abs(v-before[j])>6).length;
      console.log('pixels changed',changed);
      test(ids[i]+' actual set responds while paused',changed>24);
      await wait(1390);
      const rest=await info();test(ids[i]+' wake ends',!rest.down&&!rest.active);
    }
    if(film){
      await wait(450);
      for(let i=0;i<90&&await e('audio.currentTime')<22.6;i++)await wait(40);
      test('playback remains live',await e('state.playing&&document.body.dataset.playerShell==="stage"'));
    }
  }finally{
    await movie?.stop();
  }
  if(film){
    report.timing=await runJS(()=>{
      const {rows,raf}=window.__stageMovie;
      cancelAnimationFrame(raf);delete window.__stageMovie;
      const gaps=[],clock=[],events=[];
      for(let i=1;i<rows.length;i++){
        const [at,time,idle,stage]=rows[i],a=rows[i-1];
        if(time<.01||time>22.61)continue;
        gaps.push(at-a[0]);clock.push((time-a[1])*1000);
        if(stage!==a[3]||idle!==a[2]||!events.length)events.push({time,stage,idle});
      }
      gaps.sort((a,b)=>a-b);
      return {frames:gaps.length,maxRafGapMs:gaps.at(-1),p95Ms:gaps[Math.floor(.95*gaps.length)],
        maxClockStepMs:Math.max(...clock),clockRewinds:clock.filter(n=>n< -3).length,events};
    });
    test('measured media time remains monotone while waking and switching',report.timing.frames>100&&!report.timing.clockRewinds);
    test('the same playback visits all four sets',ids.every(id=>report.timing.events.some(t=>t.stage===id)));
  }else{
    await runJS(()=>{state.comfortMotion=true;syncComfortMotion()});await wait(320);
    const start=await info();await send('mousePressed',w*.44,h*.65);await wait(120);await send('mouseReleased',w*.44,h*.65);
    test('reduced motion ignores gestures',(await info()).revision===start.revision);
    await go('standard');await wait(225);test('leaving clears gesture backdrop',(await info()).id===null);
  }
};
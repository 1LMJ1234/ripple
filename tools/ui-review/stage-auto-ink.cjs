'use strict';
// Trace the actual character destination in a native Chromium window.
// The matrix includes device scale, stage type scale and glyph transforms.
module.exports=async({go,runJS,theme,report,test,wait,e})=>{
  await theme('dark','liquid');
  await go('stage');
  await runJS(()=>{
    state.autoHide=false;state.lyricTrans=false;state.comfortMotion=false;syncComfortMotion();
    setLyrics([{t:0,text:'风拨开一层层红纱'},{t:6,text:'灯影落回舞台'}]);
    ListeningStudio.set('stageStyle','silk_veil');MusicSpace.seek(2.41);
  });
  await wait(1100);
  const trace=await runJS(async()=>{
    const proto=CanvasRenderingContext2D.prototype,original=proto.fillText,rows=[];
    let step=0,serial=0;
    proto.fillText=function(text,x,y,...args){
      const host=this.canvas.parentElement;
      if(host?.dataset.feature==='silk_veil'&&text.includes('风')){
        const m=this.getTransform(),pt=new DOMPoint(x,y).matrixTransform(m);
        if(m.a*m.d>m.b*m.c){
          const size=parseFloat(this.font.match(/[\d.]+(?=px)/)?.[0])*Math.hypot(m.a,m.b);
          rows.push({step,at:performance.now(),x:pt.x/this.canvas.width,y:pt.y/this.canvas.height,
            width:size/this.canvas.width,time:audio.currentTime,serial});
        }
      }
      return original.call(this,text,x,y,...args);
    };
    const render=async(ms)=>{
      const start=performance.now();
      do{
        await new Promise(requestAnimationFrame);
        serial++;
        ListeningStudio.stageFrame();
      }while(performance.now()-start<ms);
    };
    try{
      await render(50);
      step=1;setFocusHidden(true);await render(430);
      step=2;noteUserActivity();await render(430);
      step=3;setFocusHidden(true);await render(78);
      step=4;noteUserActivity();await render(450);
      state.comfortMotion=true;syncComfortMotion();
      step=5;setFocusHidden(true);await render(140);
      step=6;noteUserActivity();await render(170);
    }finally{proto.fillText=original}
    return rows;
  });
  const frame=n=>trace.filter(f=>f.step===n);
  const base=frame(0).at(-1),peak=frame(1).at(-1);
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.width-b.width);
  const span=distance(base,peak);
  const movement=report.settingMotion={};
  for(const step of [1,2,3,4,5,6]){
    const prev=frame(step-1).at(-1),data=frame(step);
    const distinct=new Set(data.map(row=>Math.round(row.width*100000))).size;
    movement[step]={n:data.length,total:distance(prev,data.at(-1)),first:distance(prev,data[0]),
      max:Math.max(...data.map((p,i)=>distance(i===0?prev:data[i-1],p))),distinct};
  }
  console.log('transition',JSON.stringify(movement));
  test('traced current cue without restarting it',span>.004&&trace.every(f=>f.time===base.time));
  test('goes to idle by intermediate sizes',movement[1].distinct>=3&&movement[1].first<span*.10);
  test('wakes without a jump',movement[2].distinct>=3&&movement[2].first<span*.10&&distance(base,frame(2).at(-1))<.001);
  test('change direction from intermediate state',movement[4].first<span*.10&&distance(base,frame(4).at(-1))<.001);
  test('reduced motion settles on first draw',movement[5].distinct===1&&movement[6].distinct===1&&distance(base,frame(6).at(-1))<.001);
  // Changing from cached fabric to a painter with cached bitmaps must not
  // depend on the transition making a new canvas.
  await runJS(()=>{for(const id of ['tide_reef','silk_veil','piano_action','silk_veil','signal_valley']){
    ListeningStudio.set('stageStyle',id);ListeningStudio.stageFrame();
  }});
  test('switching in reduced motion returns a single working renderer',await e("document.querySelectorAll('#performanceStage .feature-stage').length===1&&document.querySelector('#performanceStage .feature-stage').dataset.feature==='signal_valley'"));
};
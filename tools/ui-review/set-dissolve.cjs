'use strict';
module.exports=async({go,theme,wait,e,test,snap,runJS,report})=>{
  await theme('dark','liquid');
  await go('stage');
  await runJS(()=>{
    state.autoHide=false;state.comfortMotion=false;syncComfortMotion();
    ListeningStudio.set('stageStyle','signal_valley');
    setFocusHidden(true);
  });
  await wait(1150);await snap('from',20);
  await runJS(()=>{
    const base=CanvasRenderingContext2D.prototype.fillText;
    const samples=[];
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
      const id=this.canvas.parentElement?.dataset.feature;
      if(id&&text.includes('风')&&samples.length<700){
        const t=this.getTransform(),p=new DOMPoint(x,y).matrixTransform(t);
        const em=parseFloat(this.font.match(/[\d.]+(?=px)/)?.[0]);
        samples.push({id,mirrored:t.a*t.d<t.b*t.c,time:performance.now(),x:p.x/this.canvas.width,y:p.y/this.canvas.height,
          size:em*Math.hypot(t.a,t.b)/this.canvas.width});
      }
      return base.call(this,text,x,y,...args);
    };
    window.__inkTrace=()=>{
      CanvasRenderingContext2D.prototype.fillText=base;
      delete window.__inkTrace;
      return samples;
    };
    ListeningStudio.stageFrame();
  });
  const change=await runJS(async()=>{
    const stage=document.getElementById('performanceStage');
    const records=[],orig=Element.prototype.animate;
    Element.prototype.animate=function(...args){
      const animation=orig.apply(this,args);
      if(this.matches('.stage-layout-copy,.feature-stage'))records.push({
        target:this.className,style:this.dataset.feature,inCopy:!!this.closest('.stage-layout-copy'),duration:animation.effect.getTiming().duration
      });
      if(this.classList.contains('stage-layout-copy')){
        animation.pause();
        animation.currentTime=animation.effect.getTiming().duration*.196;
      }
      return animation;
    };
    try{
      ListeningStudio.set('stageStyle','silk_veil');
      for(let i=0;i<5&&!records.some(a=>a.target==='stage-layout-copy');i++)await new Promise(requestAnimationFrame);
      const incoming=stage.querySelector(':scope > .feature-stage');
      const prev=stage.querySelector(':scope > .stage-layout-copy');
      if(!prev||!incoming)return {records,error:'no departure'};
      const a=prev.querySelector('.feature-stage');
      return {records,from:a?.dataset.feature,to:incoming.dataset.feature,
        layers:[prev,a,incoming].map(l=>{const css=getComputedStyle(l);return [css.opacity,css.zIndex,css.display,css.width,css.height]}),
        top:prev.compareDocumentPosition(incoming)&Node.DOCUMENT_POSITION_PRECEDING?true:+getComputedStyle(prev).zIndex>0
      };
    }finally{Element.prototype.animate=orig}
  });
  console.log('stage handover',JSON.stringify(change));
  report.change=change;
  await snap('during',45);
  await wait(610);await snap('after',75);
  const trace=await runJS(()=>{ListeningStudio.stageFrame();return window.__inkTrace()});
  const start=trace.find(s=>s.id==='signal_valley'),to=trace.filter(s=>s.id==='silk_veil'&&!s.mirrored);
  const end=to.at(-1),overlap=to[0];
  const key=s=>Math.round(s*1000)/1000;
  const ys=[...new Set(to.map(s=>key(s.y)))];
  report.trace={start,overlap,end,ys};
  console.log('ink handover',JSON.stringify(report.trace));
  test('floor reflection appears below the cue',trace.some(s=>s.id==='silk_veil'&&s.mirrored&&s.y>end.y+.1));
  test('same glyph in the same position during the dissolve',!!start&&!!overlap&&
    ['x','y','size'].every(k=>Math.abs(start[k]-overlap[k])<.002));
  test('letter settles in its new place with intermediate positions',!!end&&Math.abs(start.y-end.y)>.04&&
    ys.some(y=>y>Math.min(start.y,end.y)+.006&&y<Math.max(start.y,end.y)-.006));
  test('first layer is the outgoing canvas',change.top&&change.from==='signal_valley'&&change.to==='silk_veil');
  test('no hold on the departing canvas',!change.records.some(r=>r.inCopy&&r.style));
  test('old sheet dissolves over a fully drawn new one',+change.layers[0][0]>.1&&+change.layers[0][0]<.9&&+change.layers[1][0]===1&&+change.layers[2][0]===1);
  test('outgoing layer released',await e("!document.querySelector('.stage-layout-copy')"));
  for(const id of ['tide_reef','piano_action','silk_veil','signal_valley']){
    const layers=await runJS(s=>{
      ListeningStudio.set('stageStyle',s);
      const stage=document.getElementById('performanceStage');
      return [stage.querySelector(':scope > .feature-stage')?.dataset.feature,stage.querySelectorAll('.stage-layout-copy > *').length];
    },id);
    test('interrupted '+id,layers[0]===id&&layers[1]<=2);
    await wait(32);
  }
  await wait(850);
  test('no duplicate after interruptions',await e("document.querySelectorAll('#performanceStage .feature-stage').length===1&&!document.querySelector('.stage-layout-copy')"));
  await runJS(()=>{state.comfortMotion=true;syncComfortMotion();ListeningStudio.set('stageStyle','tide_reef')});
  test('reduced motion replaces without fading',await e("!document.querySelector('.stage-layout-copy')&&!!document.querySelector('#performanceStage > .feature-stage[data-feature=tide_reef]')"));
};
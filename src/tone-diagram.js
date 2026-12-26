/* A visual index for the three hearing goals, drawn only on a goal or level
   change. These contours represent controls, not a measured frequency plot.
   There is no connection here to an audio context, output or stored profile. */
window.ToneDiagram=(()=>{
  'use strict';
  const ns='http://www.w3.org/2000/svg';
  function add(parent,tag,attributes){
    const node=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attributes))node.setAttribute(k,v);
    parent.append(node);return node;
  }
  const nLines=26,nSamples=86;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const bell=t=>Math.exp(-t*t);
  const rounded=n=>Math.round(10*n)/10;
  function coordinates(index,level,z,t){
    const u=t*2-1;
    if(index===2){
      const a=t*Math.PI*2,depth=.24+.7*z;
      const r=depth*(118+76*level);
      const x=Math.cos(a)*r;
      const y=Math.sin(a)*depth*(38+29*level);
      return [220+x,69+y+(.5-z)*20+Math.sin(a*3-z*4)*level*3];
    }
    if(index===1){
      const k=u*5-z*1.64;
      const h=bell(u*.98)*Math.cos(k)*(.32+.68*level);
      return [220+194*u,53+47*z+h*(37+21*Math.sin(z*3.14))];
    }
    const distance=(u-(z-.5)*.35)*(.95+.55*level);
    const focus=bell(distance*2.12);
    const wave=Math.sin(u*8.4+z*4-1)*focus;
    return [220+u*196,74+(z-.5)*(32+42*focus)+wave*(27+28*level)+4*Math.cos(z*4+u*7)];
  }
  function path(goal,level,z,from,progress){
    let line='';
    for(let j=0;j<=nSamples;j++){
      const t=j/nSamples;
      let [x,y]=coordinates(goal,level,z,t);
      if(from&&progress<1){
        const [u,v]=coordinates(from.goal,from.level,z,t);
        x=u+(x-u)*progress;y=v+(y-v)*progress;
      }
      line+=(j?'L':'M')+rounded(x)+' '+rounded(y);
    }
    return line;
  }
  function mount(){
    const box=document.createElement('div');
    box.className='tone-diagram';box.setAttribute('aria-hidden','true');
    const svg=add(box,'svg',{viewBox:'0 0 440 150',fill:'none',preserveAspectRatio:'xMidYMid meet'});
    const gradient=add(add(svg,'defs',{}),'linearGradient',{id:'toneTrace',x1:'0',x2:'1',y1:'.55',y2:'.32'});
    for(const [offset,color]of [[0,'var(--tone-end)'],[.54,'var(--finish-accent)'],[1,'var(--tone-start)']]){
      add(gradient,'stop',{offset,'stop-color':color});
    }
    const mesh=add(svg,'g',{stroke:'url(#toneTrace)','stroke-linejoin':'round','stroke-linecap':'round'});
    const rows=Array.from({length:nLines},(_,i)=>{
      const z=i/(nLines-1);
      const line=add(mesh,'path',{'stroke-width':i%6===0?1.7:1.12,opacity:.3+.7*z});
      return {z,line};
    });
    let previous,frame;
    function sync(goal,percent){
      const level=clamp(Number(percent)/100)||0;
      if(previous?.goal===goal&&previous.level===level)return;
      cancelAnimationFrame(frame);
      const from=previous;
      const animate=from&&from.goal!==goal&&motionAllowed()&&!document.hidden&&box.getClientRects().length;
      previous={goal,level};
      const start=performance.now();
      function draw(now){
        const u=animate?clamp((now-start)/320):1;
        const t=u*u*(3-2*u);
        for(const {z,line}of rows)line.setAttribute('d',path(goal,level,z,from,t));
        if(u<1&&box.isConnected&&!document.hidden)frame=requestAnimationFrame(draw);
      }
      draw(start);
    }
    return {box,sync};
  }
  return {mount};
})();

/* The two player renderers share the same short-lived, distance-sampled stroke. */
((root,create)=>{
  if(typeof module==='object'&&module.exports)module.exports=create;
  else root.createDailyTrail=create;
})(globalThis,function createDailyTrail(){
  'use strict';
  const capacity=80,life=1040;
  const marks=Array.from({length:capacity},()=>({born:-Infinity}));
  // x, y, diameter in CSS pixels, opacity, mix of the two cover colors
  const data=new Float32Array(capacity*4*5);
  let head=0,serial=0,last=null,count=0,expires=-Infinity;
  function clear(){
    for(const p of marks)p.born=-Infinity;
    last=null;head=count=0;expires=-Infinity;
  }
  function begin(id,x,y,now){
    last={id,x,y,now};
  }
  function end(id){if(last?.id===id)last=null;}
  function move(id,x,y,now,w,h){
    if(last?.id!==id)return;
    const dx=x-last.x,dy=y-last.y,length=Math.hypot(dx,dy);
    if(now-last.now>170||length>Math.min(w,h)*.42)return begin(id,x,y,now);
    const step=Math.min(10,Math.max(5,h*.009));
    if(length<step)return;
    const ux=dx/length,uy=dy/length,elapsed=now-last.now;
    const speed=Math.min(1,length/Math.max(1,elapsed)/1.45);
    const steps=Math.floor(length/step);
    for(let i=Math.max(1,steps-capacity+1);i<=steps;i++){
      const p=marks[head],s=i*step;
      p.x=(last.x+ux*s)/w;p.y=(last.y+uy*s)/h;
      p.ux=ux;p.uy=uy;p.born=last.now+elapsed*s/length;
      p.speed=speed;p.phase=++serial*.24;
      p.seed=serial*.61803398875%1;
      head=(head+1)%capacity;
    }
    const dist=step*steps;
    expires=now+life;
    last.x+=dist*ux;last.y+=dist*uy;last.now+=elapsed*dist/length;
  }
  function push(x,y,d,a,tint){
    const i=count++*5;
    data[i]=x;data[i+1]=y;data[i+2]=d;data[i+3]=a;data[i+4]=tint;
  }
  function sample(now,w,h,high,eco){
    count=0;
    if(now>=expires)return count;
    for(const p of marks){
      if(now-p.born>=life)continue;
      const t=Math.max(0,(now-p.born)/life),fade=(1-t)**2;
      const phase=p.phase+5*t,energy=.7+.52*p.speed+.26*high;
      // Inherit the hand's velocity. Let two strands separate across its
      // tangent, then shed a few bright grains that rise away from the fold.
      const drift=(1-Math.exp(-4*t))*(5+21*p.speed);
      const x=p.x+p.ux*drift/w,y=p.y+(p.uy*drift-t*t*29)/h;
      const cross=Math.sin(phase)*(3+32*t)*energy;
      const dx=p.uy*cross/w,dy=p.ux*cross/h;
      push(x,y,31*energy,.55*fade,.5);
      push(x-dx,y+dy,11+9*p.seed,.99*fade,0);
      if(eco)continue;
      push(x+dx,y-dy,10+6*(1-p.seed),.91*fade,1);
      const scatter=(p.seed-.5)*(9+158*t)*energy;
      push(x-p.uy*scatter/w,y+(p.ux*scatter-43*t*p.seed)/h,
        7+13*p.seed,.87*(1-t)*(.75+.25*Math.sin(p.phase*29+16*t)),p.seed);
    }
    return count;
  }
  return {clear,begin,end,move,sample,data,get count(){return count;}};
});

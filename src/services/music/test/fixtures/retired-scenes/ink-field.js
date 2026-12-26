'use strict';
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));
  const mix=(a,b,t)=>a+(b-a)*t;
  // Explicit diffusion <= .12 (four-neighbour stability bound .25). Advection
  // is bounded semi-Lagrangian backtracing, not a full fluid simulation.
  function inkField(w=256,h=144){
    let front=new Float32Array(w*h),back=new Float32Array(w*h);const dry=new Float32Array(w*h),vx=new Float32Array(w*h),vy=new Float32Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;vx[i]=Math.sin(y*.038+x*.017)*.32;vy[i]=Math.cos(x*.041-y*.028)*.24;}
    function inject(nx,ny,r,amount){const px=nx*w,py=ny*h,rx=r*w,ry=r*h;
      for(let y=Math.max(1,Math.floor(py-ry*2));y<Math.min(h-1,py+ry*2);y++)for(let x=Math.max(1,Math.floor(px-rx*2));x<Math.min(w-1,px+rx*2);x++){
        const d=((x-px)/rx)**2+((y-py)/ry)**2;if(d<4)front[y*w+x]=clamp(front[y*w+x]+amount*Math.exp(-d*1.6));
      }
    }
    function step(p){
      const diffusion=clamp(p.diffusion??.08,0,.12),dryRate=clamp(p.dryRate??.01,0,.08),speed=clamp(p.speed??1,0,2);
      back.fill(0);
      for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
        const i=y*w+x,sx=clamp(x-vx[i]*speed,1,w-2),sy=clamp(y-vy[i]*speed,1,h-2),ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy,k=iy*w+ix;
        const adv=mix(mix(front[k],front[k+1],fx),mix(front[k+w],front[k+w+1],fx),fy);
        const lap=(front[i-1]+front[i+1]+front[i-w]+front[i+w]-4*front[i]);
        const density=clamp(adv+lap*diffusion),deposit=density*dryRate;back[i]=density-deposit;dry[i]=clamp(dry[i]+deposit*.6);
      }
      const swap=front;front=back;back=swap;
    }
    return{w,h,step,inject,sample:(x,y)=>front[Math.floor(clamp(y)* (h-1))*w+Math.floor(clamp(x)*(w-1))],
      wet:()=>front,dry,bytes:(front.byteLength+back.byteLength+dry.byteLength+vx.byteLength+vy.byteLength)};
  }
module.exports=inkField;

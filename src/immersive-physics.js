/* Short-range physics for the immersive sets. Times are seconds and all
 * distances are local to each set. No timers, random state, or audio writes. */
(function(root){
  'use strict';
  const {min,max,abs,sin,cos,exp,hypot,sqrt,atan2,PI}=Math;
  const clamp=(x,a=0,b=1)=>min(b,max(a,x));
  const mix=(a,b,t)=>a+(b-a)*t;
  const wrap=(t,p)=>t-p*Math.floor(t/p);

  // Exact critically damped response for a constant target over dt. Retain
  // velocity between frames instead of jumping a magnetic peak to the pointer.
  function approach(s,target,dt,omega){
    const d=s.x-target,p=s.v+omega*d,k=exp(-omega*dt);
    s.x=target+k*(d+p*dt);
    s.v=k*(s.v-omega*p*dt);
    return s;
  }
  // A funicular runs on one straight incline. Minimum-jerk travel makes
  // position, speed and acceleration continuous through the station dwell.
  function rail(w,rise,tower,time,scale){
    const run=13.8,stop=1.75,period=run+stop;
    const age=wrap(time+5.17,period*2);
    const direction=age<period?1:-1;
    const u=clamp((wrap(age,period)-stop*.5)/run);
    const travel=u*u*u*(10+u*(6*u-15));
    const slope=rise/w;
    const x0=w*.285,x1=tower-min(.172*w,145*scale);
    const x=mix(x0,x1,direction===1?travel:1-travel);
    const radius=18*scale,distance=(x-x0)*hypot(1,slope),span=(x1-x0)*hypot(1,slope);
    const speed=direction*span*(30*u*u*(1-u)*(1-u))/run;
    const accel=direction*span*(60*u*(1-u)*(1-2*u))/(run*run);
    const y=339+(tower-x)*slope-3;
    return {x,y,radius,distance,angle:-atan2(rise,w),spin:distance/radius,
      speed,accel,direction,dwell:u===0||u===1};
  }

  const dialRange=5.2;
  function makeDial(){return {x:.57,v:0,held:false,angle:0,last:0,target:null};}
  function twist(s,angle,now,first=false){
    if(first){s.held=true;s.v=0;s.target=null;}
    else if(s.held){
      const d=angle-s.angle;
      const turn=atan2(sin(d),cos(d))/dialRange;
      const dt=clamp(now-s.last,.008,.125);
      const before=s.x;
      s.x=clamp(before+turn);
      s.v=mix(s.v,clamp((s.x-before)/dt,-1.25,1.25),1-exp(-dt*32));
      if(!s.x||s.x===1)s.v=0;
    }
    s.last=now;s.angle=angle;
  }
  function release(s,now,cancel){
    if(!s.held)return;
    s.held=false;
    s.v*=cancel?0:exp(-max(0,now-s.last-.042)*27);
  }
  function tune(s,dt,quiet=false){
    if(quiet){s.x=s.target??s.x;s.v=0;s.target=null;}
    if(s.held)return s.x;
    if(s.target!==null){
      approach(s,s.target,dt,22);
      if(abs(s.x-s.target)<.00005&&abs(s.v)<.002){s.x=s.target;s.target=null;s.v=0;}
    }else if(s.v){
      const k=exp(-12.5*dt);
      s.x+=s.v*(1-k)/12.5;
      s.v*=k;
      if(abs(s.v)<.0003)s.v=0;
    }
    if(s.x<=0||s.x>=1){s.x=clamp(s.x);s.v=0;}
    return s.x;
  }

  // Glass suspended from a fixed point. I/m = L² + (h² + w²)/12.
  // Three parallel rows have separate contacts. The restitution coefficient
  // is below one so adjacent cylinders lose energy after an impact.
  function hang(rod){
    rod.top=max(38,rod.y-rod.height+17);
    rod.tip=rod.top+rod.height;
    const length=rod.top+rod.height*.5;
    const moment=length*length+(rod.height*rod.height+rod.width*rod.width)/12;
    rod.gravity=8060*length/moment;
    rod.inverse=1/(moment*rod.width*rod.height);
    rod.layer=rod.i%3;
    return rod;
  }
  function suspend(rods,dt,t,power,reduced=false){
    if(reduced){for(const r of rods)r.angle=r.velocity=0;return;}
    const steps=max(1,Math.ceil(dt*144)),h=dt/steps;
    for(let j=0;j<steps;j++){
      for(const r of rods){
        const {i,angle}=r;
        const flex=(rods[i-1]?.angle??angle)+(rods[i+1]?.angle??angle)-2*angle;
        const wind=power*(sin((t+ j*h)*3.72-i*.53)+.59*sin(t*.97-i*.82+r.phase*.25));
        r.velocity+=h*(wind+(r.pluck||0)+flex*44-r.gravity*sin(angle)-r.velocity*2.11);
      }
      for(const r of rods){
        r.angle+=r.velocity*h;
        if(abs(r.angle)>.168){r.angle=clamp(r.angle,-.168,.168);r.velocity*=-.19;}
      }
      for(let i=3;i<rods.length;i++){
        const a=rods[i-3],b=rods[i],level=min(a.tip,b.tip);
        if(level<=max(a.top,b.top))continue;
        const clearance=(a.width+b.width)*.5+.9;
        const gap=b.x-a.x+level*(sin(b.angle)-sin(a.angle));
        if(gap>=clearance)continue;
        const weight=a.inverse/(a.inverse+b.inverse);
        const correction=(clearance-gap)/(level*.985);
        a.angle-=correction*weight;b.angle+=correction*(1-weight);
        const impact=max(0,a.velocity-b.velocity)*1.31;
        a.velocity-=impact*weight;b.velocity+=impact*(1-weight);
      }
    }
  }

  // The shoreline is a fixed point. Source rays use the same displacement
  // at either side of a strip so the reflected scene cannot tear at the bank.
  function surface(y,h,t,roughness,out){
    const z=clamp(y/h),amplitude=z*(.21+.79*z)*roughness;
    const slow=sin(y*.23-t*1.94),fast=sin(y*.61+t*2.45);
    out.dx=amplitude*(9.4*slow+3.7*fast+1.9*sin(y*1.13-t*.71));
    out.dy=amplitude*(1.76*slow+1.31*fast);
    out.shine=clamp(.43+.37*slow+.29*fast);
    return out;
  }
  function shower(x,ceiling,water,depth,phase,wind){
    const length=water-ceiling,v=476+180*depth,g=924+420*depth;
    const fall=(sqrt(v*v+2*g*length)-v)/g;
    const linger=.46+.62*depth,period=fall+linger+.05;
    return {x,ceiling,water,depth,v,g,wind,fall,linger,period,offset:phase*period};
  }
  function rain(d,t,out){
    const age=wrap(t+d.offset,d.period),fall=min(age,d.fall);
    out.splash=age-d.fall;
    out.x=d.x-d.wind*(d.fall-fall);
    out.y=d.ceiling+fall*(d.v+.5*d.g*fall);
    out.dy=d.v+d.g*fall;
    out.age=age;
    return out;
  }

  // Magnetic microdroplets follow a ballistic arc. Remember the impulse of
  // each launch: a later beat cannot teleport a drop already in flight.
  function toss(d,t,k){
    const age=wrap(t+d.start,d.period);
    if(d.age===undefined||d.age>age){
      d.rise=d.height*(.82+.42*k);
      d.flight=sqrt(8*d.rise/4.9);
      d.vy=2.45*d.flight;
    }
    d.age=age;
    const u=clamp(age/d.flight);
    d.y=age>=d.flight?0:age*(d.vy-2.45*age);
    d.radius=d.r*min(1,u*13,(1-u)*13);
    d.u=d.x+d.drift*age;
    return d;
  }
  // Steering is acceleration limited. A moving hand changes a firefly's goal,
  // never its coordinates. Collision at the moss surface removes energy.
  function fly(b,x,y,dt,limit,attracted){
    if(!Number.isFinite(b.x)){b.x=x;b.y=min(y,limit);b.vx=b.vy=0;return;}
    const steps=max(1,Math.ceil(dt*72)),h=dt/steps;
    const gain=attracted?5.2:2.9;
    for(let i=0;i<steps;i++){
      const dx=x-b.x,dy=y-b.y;
      const v=attracted?389:179,cap=min(gain,v/max(.01,hypot(dx,dy)));
      const vx=dx*cap-b.vx,vy=dy*cap-b.vy;
      const a=min(1-exp(-h*6.8),h*725/max(.01,hypot(vx,vy)));
      b.vx+=vx*a;b.vy+=vy*a;b.x+=b.vx*h;b.y+=b.vy*h;
      if(b.y>limit){b.y=limit;b.vy=-abs(b.vy)*.28;}
    }
  }
  const api={approach,rail,dialRange,makeDial,twist,release,tune,hang,suspend,surface,shower,rain,toss,fly};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ImmersivePhysics=api;
})(typeof window==='object'?window:globalThis);

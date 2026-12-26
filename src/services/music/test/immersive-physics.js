'use strict';
require('./immersive-playback');
const assert=require('node:assert/strict');
const sim=require('../../../immersive-physics');
const {max,min,sin,cos,abs,hypot,PI}=Math;
const rates=[24,30,60,90,120,144];
const metrics={};
let touch=0,spin=0,stop=0,steps=0;
for(const width of [420,738,1104,1446,1572,2920]){
  const rise=min(663,width*.456),tower=.739*width;
  const size=min(1.12,max(.62,width/1260))*.89;
  for(let frame=0;frame<3840;frame++){
    const rail=sim.rail(width,rise,tower,frame/120,size);
    const {x,y,angle,distance,radius,speed,accel,dwell}=rail;
    for(const axle of [-66,63]){
      // Transform the axle's bottom point to the painted track line in world coordinates.
      const u=x+axle*size*cos(angle),v=y+axle*size*sin(angle);
      const height=339+(tower-u)*rise/width-3;
      touch=max(touch,abs(v-height));steps++;
    }
    spin=max(spin,abs(rail.spin*radius-distance));
    if(dwell){assert(abs(speed)<1e-8);assert(abs(accel)<1e-8);stop++;}
  }
}
assert(steps===46080&&stop>0&&touch<1e-9&&spin<1e-9);
Object.assign(metrics,{wheelSamples:steps,contactError:touch,rollingError:spin,stoppedFrames:stop});

let splash=0,shore=0,diagonal=0;
for(let i=0;i<1600;i++){
  const d=(i+.5)/1600,x=d*1536;
  const drop=sim.shower(x,93,536+d*304,d,0,-15-6*d);
  const head=sim.rain(drop,drop.fall,{});
  splash=max(splash,abs(head.splash),abs(head.x-drop.x),abs(head.y-drop.water));
  const a=sim.rain(drop,drop.fall-1e-5,{}),b=sim.rain(drop,drop.fall+1e-5,{});
  assert(a.splash<0&&b.splash>0&&a.y<=head.y&&abs(a.x-b.x)<.001);
  const bank=sim.surface(0,266,d*81,1.65,{});
  shore=max(shore,abs(bank.dx),abs(bank.dy));
  const offset=sim.surface(d*304,304,3,1.65,{});
  assert(Number.isFinite(offset.dx+offset.dy));
  diagonal=max(diagonal,abs(offset.dy));
}
assert(shore===0&&splash<1e-9&&diagonal<5.1);
Object.assign(metrics,{splashError:splash,shoreOffset:shore});

let drift=0,delta=0,after=0,first=null,settled=0,peak=0,ring=0,brake=0;
for(const rate of rates){
  const dt=1/rate,dial=sim.makeDial();
  sim.twist(dial,PI-.01,0,true);sim.twist(dial,-PI+.11,.025);
  assert(abs(dial.x-.57-.12/sim.dialRange)<1e-8);
  const release=dial.x;
  sim.release(dial,.046);
  for(let frame=0;frame<rate;frame++){
    const speed=abs(dial.v);
    sim.tune(dial,dt);
    assert(abs(dial.v)<=speed&&dial.x>=release&&dial.x<=1);
  }
  assert(dial.x>release&&dial.v===0);
  const extent=dial.x;
  first??=extent;
  drift=max(drift,abs(first-extent));
  for(const turn of [-1,1]){
    sim.twist(dial,0,0,true);
    for(let i=1;i<=28;i++){
      sim.twist(dial,turn*i*.34,i*.02);
      const angle=(dial.x-.5)*sim.dialRange;
      assert(abs(angle)<=2.6);
    }
    sim.release(dial,.562);sim.tune(dial,dt);
    assert.equal(dial.v,0);assert.equal(dial.x,turn>0?1:0);
  }
  dial.target=.42;for(let frame=0;frame<rate;frame++)sim.tune(dial,dt);
  assert.equal(dial.x,.42);
  const magnet={x:0,v:0};
  for(let frame=0;frame<rate;frame++)sim.approach(magnet,1,dt,15);
  assert(magnet.x>.999);
  for(let frame=0;frame<rate;frame++){
    sim.approach(magnet,0,dt,10.5);
    if(frame===rate/2-1)after=max(after,magnet.x);
  }
  settled=max(settled,magnet.x);
  const rods=Array.from({length:31},(_,i)=>sim.hang({
    i,x:18*i,y:384+74*cos(i*.168),height:143+42*sin(1.21*i),
    width:13,angle:0,velocity:i===16?.97:0,phase:i*.87
  }));
  const fly={};
  sim.fly(fly,123,200,0,720,true);
  for(let frame=0;frame<6*rate;frame++){
    sim.suspend(rods,dt,frame*dt,0,false);
    for(const [n,r] of rods.entries()){
      assert.equal(r.x,18*n);
      assert(abs(r.angle)<.18);
      const l=hypot(r.tip*sin(r.angle),r.tip*cos(r.angle));
      delta=max(delta,abs(l-r.tip));
      peak=max(peak,abs(r.angle));
      if(frame===6*rate-1)ring=max(ring,abs(r.angle));
    }
    sim.fly(fly,frame>rate*2?20:1268,350,dt,674,true);
    brake=max(brake,hypot(fly.vx,fly.vy));
  }
  sim.suspend(rods,dt,7,0,true);
  assert(rods.every(r=>r.angle===0&&r.velocity===0));
}
assert(drift<.00004&&after<.034&&settled<.00033&&peak>.013&&delta<1e-9&&ring<.0003&&brake<=389.001);
Object.assign(metrics,{dialRateDrift:drift,fieldAtHalfSecond:after,fieldAtOneSecond:settled,
  anchorRadiusError:delta,peakSwing:peak,swingAfter6s:ring,maxFlightSpeed:brake});
const d={x:.22,period:2.78,start:0,height:.81,drift:.078,r:.065};
sim.toss(d,0,.48);
sim.toss(d,d.flight*.5,.99);assert(abs(d.y-d.rise)<1e-9);
sim.toss(d,d.flight,.1);assert(d.y===0&&d.radius===0);
console.log('[PASS] Immersive motion across 24–144 Hz',JSON.stringify(metrics));

'use strict';
const assert=require('node:assert/strict');
const {hammer,stroke,ring,strike,pool,cloth,shoal}=require('../../../stage-dynamics');
let lengthError=0,penetration=0;
for(const d of [6.2,19,48.5,112]){
  const x=532.7,y=209.11,off=hammer(x,y,d,0);
  let gap=Infinity;
  for(let i=0;i<=1000;i++){
    const h=hammer(x,y,d,i/1000);
    assert.equal(h.rootX,off.rootX);
    assert.equal(h.rootY,off.rootY);
    const length=Math.hypot(h.hx-h.rootX,h.hy-h.rootY,h.shankZ);
    lengthError=Math.max(lengthError,Math.abs(length-4.48*d));
    penetration=Math.max(penetration,y-h.tipY);
    assert.ok(h.tipY-y<=gap);
    gap=h.tipY-y;
    if(i===1000)assert.ok(Math.hypot(h.tipX-x,gap)<1e-9,'strike reaches the string');
  }
  assert.ok(off.tipY>y+.65*d);
}
assert.ok(lengthError<1e-9&&penetration<1e-9);
for(const fps of [20,24,30,48,60,90,120,144]){
  for(const gain of [.74,.95,1])for(const phase of [.18,.57,.92]){
    const t=phase/fps;
    const strikeAt=strike(t,gain,1,1/fps);
    assert.equal(strikeAt.lift,1);
    assert.equal(strikeAt.ring,0);
    assert.equal(strike(t,gain,1,1/fps,true).ring,0);
    assert.equal(strike(t,gain,0,1/fps).lift,0);
    assert.notEqual(strike(.056,gain,1,1/fps).ring,0);
    assert.equal(strike(.056,.7,1,1/fps).ring,0);
  }
}
for(const side of [-1,1])for(const layer of [0,1,2]){
  for(const sign of [-1,1]){
    const fromX=side<0?.15:.85, dx=.16*sign,fromY=.6;
    const hand={fromX,fromY,dx,dy:0,x:fromX+dx,y:fromY,vx:0,seconds:.6,age:0,strength:1};
    const local=cloth(side,layer,.62+.043*side,hand);
    const remote=cloth(-side,layer,.62-.043*side,hand);
    assert.equal(Math.sign(-side*local),sign);
    assert.ok(Math.abs(remote)<Math.abs(local)*.25);
    assert.ok(Math.abs(local)>.06);
    const beyond={...hand,dx:-side*.67,x:fromX-side*.67};
    assert.ok(cloth(side,layer,.65,beyond)>0);
    assert.equal(Math.abs(cloth(-side,layer,.65,beyond)),0);
  }
}
assert.equal(stroke(-.088),0);assert.equal(stroke(0),1);
assert.equal(stroke(.401),0);assert.equal(stroke(12),0);
assert.equal(ring(-.01),0);assert.equal(ring(0),0);assert.equal(ring(.71),0);
for(let i=-90;i<735;i++){
  const t=i/1000;
  assert.ok(stroke(t)>=0&&stroke(t)<=1);
  assert.ok(Math.abs(ring(t))<=Math.exp(-7.1*t)+1e-12);
}
for(const ratio of [.63,1,1.777,2.41]){
  let previous=pool(.52,.735,0,ratio);
  for(let i=1;i<=1230;i++){
    const p=pool(.52,.735,i/1000,ratio);
    assert.equal(p.x,.52);assert.equal(p.y,.735);
    assert.ok(p.rx>previous.rx&&p.ry>previous.ry&&p.ry<p.rx*ratio);
    assert.ok(p.alpha>=0&&p.alpha<=previous.alpha);
    previous=p;
  }
  assert.equal(previous.alpha,0);
  assert.ok(pool(.4,.2,0,ratio).y>.5);
  assert.ok(pool(.4,.9,.42,ratio).rx>pool(.4,.54,.42,ratio).rx);
}
for(const side of [-1,1])for(const layer of [0,1,2]){
  const held={fromX:.5+.18*side,fromY:.86,x:.5+.32*side,y:.89,dx:.14*side,dy:.03,vx:.52*side,seconds:.41,age:0,strength:1};
  const release=t=>({...held,age:t/1.23,seconds:.41+t,strength:1});
  for(let i=0;i<=123;i++)assert.equal(Math.abs(cloth(side,layer,0,release(i/100))),0);
  const load=cloth(side,layer,1,held);
  assert.ok(Math.abs(load)>.06);
  assert.ok(Math.abs(cloth(side,layer,1,release(1e-6))-load)<1e-5);
  assert.ok(Math.abs(cloth(side,layer,1,release(1.23)))<.014);
  assert.equal(Math.abs(cloth(side,layer,.7,{...held,strength:0})),0);
}
assert.deepEqual(shoal(-.001),shoal(0));
assert.deepEqual(pool(.2,.91,-.1,1.2),pool(.2,.91,0,1.2));
let prior=0;
for(let j=0;j<=1000;j++){
  const w=shoal(j/1000);
  assert.ok(w.distance>=prior&&w.distance<=1&&w.height>0);
  assert.ok(w.dissipate>=0&&w.dissipate<=1);
  if(j===0||j===1000)assert.ok(w.dissipate<1e-10);
  prior=w.distance;
}
console.log('stage dynamics passed',JSON.stringify({samples:4004,lengthError,penetration}));

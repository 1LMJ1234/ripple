'use strict';
const assert=require('node:assert/strict');
const C=require('../../../daily-palette');
const theme=C.theme({accent:'#8822ee',accent2:'#00aaff'});
assert.deepEqual(theme,[136/255,34/255,238/255,0,170/255,1]);
assert.deepEqual(C.palette([0,0,0,255,255,255,255,255,255,0,128,0],theme),{colors:theme,cover:false});
assert(C.theme({accent:'var(--unsafe)',accent2:null}).every(Number.isFinite));
const image=Uint8Array.from([...Array(40).fill([25,116,177,255]).flat(),...[240,128,9,255],...[5,5,5,255]]);
const pair=C.palette(image,theme);
assert(pair.cover&&pair.colors[2]>.87&&pair.colors[3]>.87);
for(let h=0;h<360;h++){
  const c=C.palette([128+127*Math.cos(h),128+127*Math.cos(h+2),128+127*Math.cos(h+4),255],theme);
  assert(c.colors.length===6&&c.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
}
console.log('[PASS] Cover sampling ignores matte and transparent edges and recovers a secondary accent');
for(const [w,h] of [[640,540],[966,702],[3000,1500],[7680,4320]]){
  for(const q of [0,1,2])for(const d of [1,1.5,2,4])for(const quiet of [true,false]){
    const [x,y,scale]=C.measure(w,h,d,q,quiet);
    assert(x*y<=(q<.8?840000:1640000)&&x*y>0);
    assert(scale<=d&&scale<=(quiet?1.2:1.75));
    assert(Math.abs(x/y-w/h)<.01);
  }
}
console.log('[PASS] Active and reduced motion drawing budgets stay bounded across DPR and 8K displays');

const trail=require('../../../daily-trail')();
const sample=(now,eco=false)=>trail.sample(now,1000,680,.32,eco);
trail.begin(1,100,400,0);
trail.move(2,150,400,16,1000,680);
trail.move(1,101,401,24,1000,680);
assert.equal(sample(30),0,'ignore unrelated pointer and jitter');
for(let i=1;i<=80;i++)trail.move(1,100+i*10,400,30+i*6,1000,680);
assert.equal(sample(510),320);
assert(trail.data.every(Number.isFinite));
assert.equal(sample(511,true),160);
trail.end(1);
trail.move(1,912,400,520,1000,680);
assert.equal(sample(1550),0,'elapsed time expires the trail even after a long frame');
trail.begin(2,10,400,1580);
trail.move(2,990,400,1590,1000,680);
assert.equal(sample(1600),0,'do not draw a line across a jump');
trail.move(2,960,400,1610,1000,680);
assert(sample(1611)>0);
trail.clear();
assert.equal(sample(1612),0);
console.log('[PASS] Short-lived drag particles use bounded storage, ignore jumps and survive a change of detail');

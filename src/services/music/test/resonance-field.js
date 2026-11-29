'use strict';
const assert=require('node:assert/strict'),F=require('../../../resonance-field');
const frame={now:0,speed:.7,density:1,quality:2,playing:true,low:.8,mid:.6,high:.4,response:.85};
const f=F.create();f.update(frame);
for(let n=1;n<=120;n++)f.update({...frame,now:n*1000/60});
assert(f.frame.low>.6&&f.frame.mid>.4&&f.frame.high>.3);
const before=f.frame.points.map(p=>({...p})),time=f.frame.time;
f.update({...frame,now:2000+1000/60,speed:1.8,density:.1});
assert(f.frame.time-time<.02,'changing speed integrates continuously');
assert(Math.max(...f.frame.points.map((p,i)=>Math.hypot(p.x-before[i].x,p.y-before[i].y)))<.002,'density and speed changes do not relocate existing motes');
assert(f.frame.points[50].alpha>0&&f.frame.points[50].alpha<1,'density reduction fades a stable population');
for(let n=1;n<=180;n++)f.update({...frame,now:2020+n*1000/60,playing:false,density:0});
assert(f.frame.low<.001&&f.frame.high<.001,'paused audio releases the response');assert(f.frame.coverage<.001);
f.update({...frame,now:5100,reduced:true});const quiet=f.frame.time;
f.update({...frame,now:5200,reduced:true});assert.equal(f.frame.time,quiet);assert.equal(f.frame.low,0);
f.suspend();f.update({...frame,now:900000});assert.equal(f.frame.time,quiet,'resuming after hiding does not advance an absent interval');
for(let n=0;n<120;n++)f.update({...frame,now:900100+n*16,density:20,speed:NaN,low:Infinity});
assert(f.frame.points.every(p=>[p.x,p.y,p.alpha,p.angle].every(Number.isFinite)));
assert(f.frame.visible<=F.capacity);const network=F.links(f.frame.points,1440,900,170);
assert(network.checks<=F.capacity*12&&network.items.length<=F.capacity*2);
assert(network.items.every(p=>p.a!==p.b&&p.alpha>=0&&p.alpha<=1));
// Near-identical motion at different refresh rates with constant settings.
function run(hz){const m=F.create();for(let i=0;i<=hz*2;i++)m.update({...frame,now:i*1000/hz});return m.frame;}
const a=run(30),b=run(120);assert(Math.abs(a.time-b.time)<1e-8);assert(Math.abs(a.low-b.low)<1e-7);
console.log('[PASS] Music fields retain identity, decay on pause, freeze with reduced motion and bound network work');

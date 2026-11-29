'use strict';
const assert=require('node:assert/strict'),N=require('../../../narrative-core');
const lines=[{t:1,text:'风经过山湖',trans:'Across the lake'},{t:7,text:'夜色在城市中亮起'},{t:7.3,text:'短句'}];
for(const time of [-1,1,2,4,4.2,9]){const s=N.snapshot(lines,time,'a',1);assert.equal(s.index,lines.filter(l=>l.t<=time).length-1);for(const id of N.ids){const r=N.rhythm(id,s);assert(r.units.every(n=>Number.isFinite(n)&&n>=0&&n<=1));assert.equal(N.rhythm(id,s,true).alpha,1);}}
const s=N.snapshot(lines,1.2);assert(N.rhythm('city_lights',s).alpha>N.rhythm('fogged_car',s).alpha,'city lights arrive faster than condensation');
const timed=N.snapshot([{t:0,text:'你好',words:[{text:'你',startTime:0,endTime:1},{text:'好',startTime:1,endTime:2}]}],.5);assert(N.rhythm('city_lights',timed).timed);assert.deepEqual(N.rhythm('city_lights',timed).wordProgress,[.5,0]);
const a=N.snapshot(lines,7.1),b=N.snapshot(lines,1.2);assert.notEqual(a.key,b.key);assert.deepEqual(N.rhythm('fogged_car',b),N.rhythm('fogged_car',N.snapshot(lines,1.2)),'seek reconstructs directly from media time');
assert.deepEqual(new Set(N.ids),new Set(['fogged_car','city_lights','rain_platform','neon_alley']));
const drop={phase:0,cycle:10,distance:60};
const pinned=N.glassBead(4,drop),sliding=N.glassBead(7,drop),film=N.glassBead(8,drop);
assert.deepEqual(pinned,{distance:0,stretch:0,bead:1,trail:0});
assert(sliding.bead>0&&sliding.distance>0&&sliding.distance<drop.distance&&sliding.trail>0);
assert.equal(film.bead,0);
assert(film.trail>N.glassBead(9.6,drop).trail);
assert.deepEqual(N.glassBead(17,drop),sliding,'glass motion stays deterministic across frame rates');
console.log('[PASS] narrative media snapshots, distinct rhythms, short lines, real word timing and reversible seek');

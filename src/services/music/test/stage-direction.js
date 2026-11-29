'use strict';
const assert=require('node:assert/strict'),D=require('../../../stage-direction');
const lines=[{t:0,text:'光落在旋律之间'},{t:2,text:'向着远方！'},{t:4,text:'Every small moment returns to the sea'},{t:4.12,text:'短句'},{t:4.12,text:'同刻'},{t:6,text:'雨夜里慢慢走'}];
for(const style of ['aurora','kinetic','scatter','stairs','dial','panorama','constellation'])for(const shot of D.shots)for(const strength of [0,.65,1.3])for(const pace of [.35,.65,1.1]){
  for(const t of [0,2,4,4.12,6]){
    const a=D.camera(lines,t-.000001,900,420,style,strength,false,pace,shot),b=D.camera(lines,t+.000001,900,420,style,strength,false,pace,shot);
    if(strength){assert(Math.hypot(a.x-b.x,a.y-b.y)<.2,style+shot+' position continuity');assert(Math.abs(a.scale-b.scale)<.002);assert(Math.abs(a.angle-b.angle)<.01);}
    assert.deepEqual(b,D.camera(lines,t+.000001,900,420,style,strength,false,pace,shot));
  }
  const quiet=D.camera(lines,1.95,900,420,style,strength,true,pace,shot);assert.equal(quiet.scale,1);assert.equal(quiet.focus,0);
}
const distinct=new Set(D.shots.slice(0,5).map(shot=>JSON.stringify((({x,y,angle,scale,focus})=>({x,y,angle,scale,focus}))(D.camera(lines,1.8,900,420,'kinetic',.65,false,.65,shot)))));assert.equal(distinct.size,5);
for(const style of ['scatter','stairs','dial'])for(const n of [1,8,14,28,84])for(const [w,h]of [[280,100],[900,260]])for(const p of D.glyphs(n,style,w,h,3)){assert(p.x>=0&&p.x<=w);assert(p.y>=0&&p.y<=h);assert(Number.isFinite(p.angle));}
const m=D.retarget(),a={x:0,y:0,angle:0,scale:1},b={x:500,y:300,angle:8,scale:.8};
assert.deepEqual(m.step(a,'a',0),a);assert.deepEqual(m.step(b,'b',1),a);const visible=m.step(b,'b',260);assert(visible.x>0&&visible.x<500);assert.deepEqual(m.step(a,'c',260),visible);assert.deepEqual(m.step(b,'b',270,false,true),b);assert.equal(m.active,false);m.reset();assert.deepEqual(m.step(a,'a',900),a);
assert.equal(D.mood([{text:'雨落在夜里 rain night'}]).id,'rain');assert.equal(D.mood([{text:'暖阳 sunshine'}]).id,'dawn');assert.equal(D.mood([{text:'飞向天空 sky'}]).id,'sky');assert.equal(D.mood([{text:'没有对应意象'}]).id,'cover');
console.log('[PASS] Six deterministic camera choices stay continuous across normal, rapid and duplicate lyric boundaries; interrupted retargets, seeking, reduced motion, bounded glyph layouts and local mood rules');

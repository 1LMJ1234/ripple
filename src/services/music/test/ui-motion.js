'use strict';
const assert = require('node:assert/strict');
const { createAnimator, counterScaleFrames, artworkPath, pressingAt, controlFrames } = require('../../../ui-motion');
const animations = [];
const element = { animate(frames, options) { const animation = { frames, options, canceled: false, cancel() { this.canceled = true; } }; animations.push(animation); return animation; } };
const animator = createAnimator(() => ({ opacity: '.46', translate: '5px 0px' }));
let cleanups = 0;
const first = animator.animate(element, { opacity: 0, translate: '12px 0px' }, { opacity: 1, translate: '0px 0px' }, 280, () => cleanups++, 'page');
const staleFinish = first.onfinish;
const second = animator.animate(element, { opacity: 1, translate: '0px 0px' }, { opacity: 0, translate: '-12px 0px' }, 280, () => cleanups++, 'page');
assert(first.canceled); assert.equal(first.onfinish, null); assert.equal(cleanups, 1);
assert.deepEqual(second.frames[0], { opacity: '.46', translate: '5px 0px' });
staleFinish(); assert.equal(animator.status().active, 1); assert.equal(cleanups, 1);
second.onfinish(); assert.equal(cleanups, 2); assert.equal(animator.status().active, 0); assert(second.canceled);
const a = animator.animate(element, { opacity: 0 }, { opacity: 1 }, 280, () => cleanups++, 'page');
const other = { animate: element.animate };
const b = animator.animate(other, { opacity: 0 }, { opacity: 1 }, 200, () => cleanups++, 'category');
animator.clear('category'); assert(b.canceled); assert(!a.canceled); assert.equal(animator.status().active, 1);
animator.clear(); assert(a.canceled); assert.equal(animator.status().active, 0);
for (let i = 0; i < 100; i++) animator.animate(element, { opacity: 0 }, { opacity: i % 2 }, 280, null, 'page');
assert.equal(animator.status().active, 1); animator.clear(); assert.equal(animator.status().active, 0);
assert(animations.every(animation => animation.canceled));
for(const [sx,sy] of [[.6,1.4],[1.7,.8],[1,1]])for(const frame of counterScaleFrames(sx,sy)){
  const [cx,cy]=frame.scale.split(' ').map(Number),p=frame.offset;
  assert(Math.abs((sx+(1-sx)*p)*cx-1)<1e-8);
  assert(Math.abs((sy+(1-sy)*p)*cy-1)<1e-8);
}
assert(counterScaleFrames(NaN,Infinity).every(frame=>frame.scale==='1 1'));
const start={x:110,y:50,width:220,height:220},end={x:560,y:360,width:90,height:66};
const shot=artworkPath(start,end,[18,18],[45,33],420,8);
assert.equal(shot.frames[0].transform,'translate3d(0px,0px,0) scale(1,1)');
assert.equal(shot.frames.at(-1).transform,`translate3d(450px,310px,0) scale(${90/220},${66/220})`);
assert.equal(shot.frames.at(-1).borderRadius,'110px / 110px');
assert.deepEqual(shot.velocity(1),{x:0,y:0,width:0,height:0});
assert.deepEqual(shot.velocity(0),{x:0,y:0,width:0,height:0});
const sleeve={x:268,y:252,width:230,height:230},focus={x:635,y:218,width:86,height:86};
const intoPV=artworkPath(sleeve,focus,[18,18],[43,43],420,8,undefined,1);
const outOfPV=artworkPath(focus,sleeve,[43,43],[18,18],420,8,intoPV.velocity(.47),-1);
const crossing=intoPV.point(.34);
assert(crossing.y+crossing.height/2<365,'The sleeve clears the lyric line before crossing it');
assert.deepEqual(intoPV.point(1),{x:678,y:261,width:86,height:86});
assert.deepEqual(outOfPV.point(1),{x:383,y:367,width:230,height:230},'An interrupted return still lands at the real cover');
const carried=shot.velocity(.41);
const reverse=artworkPath({x:340,y:175,width:145,height:145},start,[18,18],[18,18],300,8,carried);
assert.equal(reverse.frames[0].transform,'translate3d(0px,0px,0) scale(1,1)');
assert(reverse.velocity(0).x>0,'A reversal starts along the visible trajectory before turning');
assert(reverse.velocity(0).x<=carried.x+1e-6,'The carried tangent is bounded');
assert(reverse.velocity(0).width<0,'A reversal preserves the current shrink before growing again');
for(const path of [shot,reverse,intoPV,outOfPV]) {
  for(const t of [.1,.41,.65,.9]){
    const a=path.point(t-.00001),b=path.point(t+.00001),v=path.velocity(t);
    const duration=path===reverse?300:420;
    for(const key of ['x','y','width','height'])assert(Math.abs((b[key]-a[key])/(.00002*duration)-v[key])<.00001);
  }
}
assert(reverse.frames.every(frame=>!/(NaN|Infinity)/.test(frame.transform)));
// An offset dock may already use translateX(-50%). Parent and child both
// animate, yet the button should follow its own measured path, scale once
// and keep a circular silhouette at every keyframe.
const dock={from:{x:250,y:656,width:680,height:104},to:{x:304,y:631,width:760,height:112}};
const btn={from:{x:361,y:698,width:48,height:48},to:{x:455,y:678,width:48,height:48}};
const base={e:-380,f:0};
const dockFrames=controlFrames(dock.from,dock.to,{base});
const buttonFrames=controlFrames(btn.from,btn.to,{dock});
for(let i=0;i<buttonFrames.length;i++){
  const panel=dockFrames[i],button=buttonFrames[i],t=panel.offset,q=1-t*t*(3-2*t);
  const translation=f=>f.translate.split(' ').map(parseFloat);
  const scale=f=>f.scale.split(' ').map(Number);
  for(const [axis,side,anchor,j] of [['x','width',base.e,0],['y','height',base.f,1]]){
    const center=rect=>rect[axis]+rect[side]/2;
    const s=scale(panel)[j];
    const origin=center(dock.to)+translation(panel)[j]+anchor*(s-1);
    assert(Math.abs(origin-center(dock.from)*q-center(dock.to)*(1-q))<1e-6);
    const point=origin+s*(center(btn.to)-center(dock.to)+translation(button)[j]);
    assert(Math.abs(point-center(btn.from)*q-center(btn.to)*(1-q))<1e-6);
    assert(Math.abs(s*scale(button)[j]-1)<1e-6);
  }
}
const reordered=controlFrames(btn.from,btn.to,{dock,swap:true,startOpacity:.6});
assert.equal(reordered[0].opacity,.6);assert.equal(reordered[8].opacity,0);assert.equal(reordered.at(-1).opacity,1);
const upright={angle:0,opacity:0,scale:1};
const rad=n=>Math.PI*n/180;
for(const target of [-179,-90,0,24,129,180]){
  let prior=upright;
  for(let i=0;i<=24;i++){
    const t=i/24,round=t*t*(3-2*t);
    const p=pressingAt(t,upright,rad(target),round);
    assert(p.opacity>=prior.opacity&&p.opacity<=1);
    assert(p.scale>=1&&p.scale<=Math.SQRT2);
    const minimum=round+(1-round)*(Math.abs(Math.cos(p.angle))+Math.abs(Math.sin(p.angle)));
    assert(p.scale>=minimum-1e-8,'No empty corners while rotating a partially rounded sleeve');
    assert.deepEqual(pressingAt(0,p,undefined,round),p,'The return begins at the displayed angle and material');
    assert(Math.abs(pressingAt(1,p,undefined,0).angle)<1e-8);
    prior=p;
  }
  assert(Math.abs(prior.angle-rad(target))<1e-8&&prior.scale===1&&prior.opacity===1);
}
assert(Math.abs(pressingAt(1,{angle:rad(178),scale:1,opacity:1},rad(-179),1).angle-rad(181))<1e-8,'Use the short arc across the seam');
console.log('[PASS] interruptible UI motion: reversals start at visible state, stale finishes cannot delete replacements, groups cancel independently and resources remain bounded');

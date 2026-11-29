'use strict';
const assert = require('node:assert/strict');
const { createAnimator, counterScaleFrames, artworkPath } = require('../../../ui-motion');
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
const carried=shot.velocity(.41);
const reverse=artworkPath({x:340,y:175,width:145,height:145},start,[18,18],[18,18],300,8,carried);
assert.equal(reverse.frames[0].transform,'translate3d(0px,0px,0) scale(1,1)');
assert(reverse.velocity(0).x>0,'A reversal starts along the visible trajectory before turning');
assert(reverse.velocity(0).x<=carried.x+1e-6,'The carried tangent is bounded');
assert(reverse.velocity(0).width<0,'A reversal preserves the current shrink before growing again');
for(const path of [shot,reverse]) {
  for(const t of [.1,.41,.65,.9]){
    const a=path.point(t-.00001),b=path.point(t+.00001),v=path.velocity(t);
    const duration=path===shot?420:300;
    for(const key of ['x','y','width','height'])assert(Math.abs((b[key]-a[key])/(.00002*duration)-v[key])<.00001);
  }
}
assert(reverse.frames.every(frame=>!/(NaN|Infinity)/.test(frame.transform)));
console.log('[PASS] interruptible UI motion: reversals start at visible state, stale finishes cannot delete replacements, groups cancel independently and resources remain bounded');

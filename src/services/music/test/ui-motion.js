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
// A page or track entrance can still own the dock when a listening-space
// flight takes over. CSS offset is a motion path, not a keyframe time.
{
  const running = createAnimator(() => ({
    offset: 'normal none 0px auto 0deg', easing: '', composite: undefined,
    scale: '.945 .969', translate: '1.2px 0px'
  }));
  const frames = controlFrames({x:7,y:9,width:88,height:120},{x:0,y:0,width:94,height:120});
  frames[0].easing='linear';
  frames[0].composite='replace';
  const end={...frames.at(-1),easing:'ease',composite:'add'};
  const old=running.animate(element,{opacity:0},{opacity:1});
  const next=running.animate(element,frames[0],end,280,null,'space',[...frames.slice(0,-1),end]);
  assert(old.canceled);
  assert.deepEqual(next.frames[0],{...frames[0],scale:'.945 .969',translate:'1.2px 0px'});
  assert.deepEqual(next.frames.map(f=>f.offset),frames.map(f=>f.offset));
  const flipped=running.animate(element,{offset:0,scale:'0'},{offset:1,scale:'1'});
  assert.deepEqual(flipped.frames[0],{offset:0,scale:'.945 .969'});
  running.clear();
  assert.equal(running.status().active,0);
  console.log('[PASS] interrupted dock preserves keyframe timing metadata while inheriting displayed CSS values');
}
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
const corner=shot.rim(0,Math.PI/4);
assert(Math.abs(corner.x-(start.x+202+18/Math.SQRT2))<1e-8);
assert(Math.abs(corner.y-(start.y+202+18/Math.SQRT2))<1e-8);
for(let i=0;i<64;i++){
  const ray=i*Math.PI/32,last=shot.rim(1,ray),p=shot.point(1);
  assert(Math.abs(((last.x-p.x)/45)**2+((last.y-p.y)/33)**2-1)<1e-8);
  for(const {offset:t} of shot.frames){
    const at=shot.point(t),edge=shot.rim(t,ray),padded=shot.rim(t,ray,2.5);
    const k=t*t*(3-2*t),rx=18+27*k,ry=18+15*k;
    const dx=Math.abs(edge.x-at.x)-at.width/2,dy=Math.abs(edge.y-at.y)-at.height/2;
    assert(dx<=1e-8&&dy<=1e-8);
    assert(Math.abs(Math.max(0,1+dx/rx)**2+Math.max(0,1+dy/ry)**2-1)<1e-8,
      'every trail anchor touches the interpolated sleeve');
    assert(Math.abs(Math.hypot(padded.x-edge.x,padded.y-edge.y)-2.5)<1e-8);
  }
}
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

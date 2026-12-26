'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createAnimator,createFrameBatch,createMarkerMotion,motionProfile,fitArtworkShadow}=require('../../../ui-motion');

const callbacks=new Map(),deadlines=new Map(),delivered=[],errors=[];
let ticket=0,clock=0;
const request=createFrameBatch({
  next(fn){callbacks.set(++ticket,fn);return ticket;},cancel:id=>callbacks.delete(id),
  later(fn,delay){deadlines.set(++ticket,{fn,delay});return ticket;},cancelLater:id=>deadlines.delete(id),
  now:()=>clock,reportError:error=>errors.push(error.message)
});
const cancelFirst=request(time=>delivered.push(['cancelled',time]));
const missingFrame=[...callbacks.values()][0];
request(time=>{
  delivered.push(['first',time]);
  cancelDuringPaint();
  request(at=>delivered.push(['next batch',at]));
  throw Error('isolated');
});
const cancelDuringPaint=request(time=>delivered.push(['removed during paint',time]));
request(time=>delivered.push(['last',time]));
assert.equal(callbacks.size,1);
assert.equal(deadlines.size,1);
cancelFirst();
const deadline=[...deadlines.values()][0];
clock=deadline.delay;
deadline.fn();
assert.deepEqual(delivered,[['first',80],['last',80]]);
assert.deepEqual(errors,['isolated']);
missingFrame(87);
assert.equal(delivered.length,2,'A delayed compositor callback cannot run the released batch a second time');
[...callbacks.values()][0](96);
assert.deepEqual(delivered.at(-1),['next batch',96]);
assert.equal(callbacks.size,0);
assert.equal(deadlines.size,0);
request(()=>assert.fail('a cancelled-only batch must stay idle'))();
assert.equal(callbacks.size,0);
assert.equal(deadlines.size,0);

// A marker travels from its visible rectangle, including a scaled parent.
const animations=[];
function animate(frames,options){const item={frames,options,cancelled:false,cancel(){this.cancelled=true;this.oncancel?.();}};animations.push(item);return item;}
const parent={offsetWidth:200,offsetHeight:100},marker={style:{},offsetParent:parent,animate};
let visible=null;
const measure=node=>{if(node===parent)return{x:0,y:0,width:400,height:200};if(visible){const current=visible;visible=null;return current;}return{x:parseFloat(node.style.left)*2,y:parseFloat(node.style.top)*2,width:parseFloat(node.style.width)*2,height:parseFloat(node.style.height)*2};};
const animator=createAnimator(),move=createMarkerMotion(animator,measure);
move(marker,{x:4,y:4,width:80,height:36},240,true);
assert.equal(animations.length,0);
visible={x:40,y:10,width:170,height:72};
let flight=move(marker,{x:100,y:4,width:90,height:36},240);
assert.equal(flight.frames[0].transform,'translate3d(-80px,1px,0) scale(0.9444444444444444,1)');
assert.equal(flight.options.duration,240);
const count=animations.length;
move(marker,{x:100,y:4,width:90,height:36},240);
assert.equal(animations.length,count,'Unrelated selected-state mutations do not restart a marker');
const stale=flight.onfinish;
for(let i=0;i<200;i++){
 visible={x:60+i%19,y:10+i%3,width:170,height:72};
 flight=move(marker,{x:i%2?4:100,y:4,width:i%2?80:90,height:36},motionProfile('vivid').page);
 assert.equal(animator.status().active,1);
}
stale();assert.equal(animator.status().active,1,'A finished old flight cannot remove its replacement');
flight.cancel();assert.equal(animator.status().active,0,'External cancellation releases a marker');
move(marker,{x:4,y:60,width:80,height:36},240);
move(marker,{x:4,y:60,width:80,height:36},240,true);
assert.equal(animator.status().active,0,'Resize or reduced motion snaps immediately');
assert.equal(marker.style.transform,'none');
const before={...marker.style};move(marker,{x:NaN,y:0,width:30,height:36});assert.deepEqual(marker.style,before);
assert(animations.every(item=>item.cancelled));
assert.equal(motionProfile('fluid'),motionProfile('fluid'),'Timing profiles are reused in hot animation paths');
assert(Object.isFrozen(motionProfile('fluid')));

// A library thumbnail can grow by nearly ten times on a large screen.
const thumbnail={width:48,height:48},jacket={width:468,height:468};
const ink='color(srgb 0.1 0.5 0.7 / 0.3) 3px 30px 50px -12px, rgba(8, 9, 10, 0.15) 0px 6px 0px 0px inset';
const local=fitArtworkShadow(ink,thumbnail,jacket);
const distances=s=>[...s.matchAll(/(-?[.\d]+)px/g)].map(m=>Number(m[1]));
assert(local.startsWith('color(srgb 0.1 0.5 0.7 / 0.3) '));
assert(local.endsWith(' inset'));
assert(Math.abs(distances(local)[2]*468/48-50)<.01);
const reversed=distances(fitArtworkShadow(local,jacket,thumbnail));
assert(distances(ink).every((n,i)=>Math.abs(n-reversed[i])<.01));
assert.equal(fitArtworkShadow('none',thumbnail,jacket),'none');
assert.equal(fitArtworkShadow(ink,thumbnail,{width:0,height:0}),ink);

// Execute the browser integration with controlled animation callbacks. The
// source and destination must be restored even if the browser cancels a cover.
const frames=new Map(),clones=[],browserAnimations=[];let nextFrame=1;
function node(rect){return{style:{},offsetWidth:rect.width,removed:false,classList:{items:new Set(),add(c){this.items.add(c);},remove(c){this.items.delete(c);}},getBoundingClientRect:()=>rect,querySelectorAll:()=>[],removeAttribute(){},setAttribute(){},remove(){this.removed=true;},cloneNode(){const copy=node({...rect});clones.push(copy);return copy;},animate(keyframes,options){const a={keyframes,options,cancel(){this.oncancel?.();}};browserAnimations.push(a);return a;}};}
const source=node({x:20,y:30,width:200,height:200}),destination=node({x:600,y:100,width:80,height:80});
const document={visibilityState:'visible',hidden:false,querySelector:selector=>selector==='#from'?source:selector==='#to'?destination:null,querySelectorAll:()=>[],body:{append(){}}};
const sandbox={window:{},state:{motionStyle:'fluid',current:0,tracks:[{id:'track-a'}]},document,motionAllowed:()=>true,getComputedStyle:element=>({borderTopLeftRadius:'16px',backgroundImage:'none',backgroundColor:'transparent',...element.style}),requestAnimationFrame:callback=>{const id=nextFrame++;frames.set(id,callback);return id;},cancelAnimationFrame:id=>frames.delete(id)};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../../ui-motion.js'),'utf8'),sandbox);
const api=sandbox.window.UiMotion;
function flush(){const pending=[...frames.values()];frames.clear();pending.forEach(callback=>callback());}
let snapshot=api.captureArtwork('#from');api.moveArtwork(snapshot,'#to');flush();
assert(source.classList.items.has('motion-artwork-muted')&&destination.classList.items.has('motion-artwork-muted'));
browserAnimations.at(-1).cancel();
assert(!source.classList.items.has('motion-artwork-muted')&&!destination.classList.items.has('motion-artwork-muted'));
assert(clones.at(-1).removed);assert.equal(api.status().active,0);assert.equal(api.status().artwork,false);
snapshot=api.captureArtwork('#from');api.moveArtwork(snapshot,'#to');
const lateCallback=[...frames.values()][0];
const fresh=api.captureArtwork('#from');
assert.equal(fresh.copy,snapshot.copy,'A retarget carries the same composited artwork');
lateCallback();
assert.equal(api.status().artwork,true,'A stale scheduled cover cannot clear a newer surface');
assert.equal(fresh.copy.removed,false);
api.moveArtwork(fresh,'#to');flush();api.cancel();
assert(clones.every(copy=>copy.removed));assert.equal(api.status().active,0);assert.equal(api.status().pending,0);
assert(!source.classList.items.has('motion-artwork-muted')&&!destination.classList.items.has('motion-artwork-muted'));
// A mode swap moves the very same cover element while it is temporarily muted.
const readStyle=sandbox.getComputedStyle;
sandbox.getComputedStyle=element=>({...readStyle(element),opacity:element.classList.items.has('motion-artwork-muted')?'0':'1'});
snapshot=api.captureArtwork('#from');
source.getBoundingClientRect=()=>({x:70,y:80,width:100,height:100});
api.moveArtwork(snapshot,'#from');flush();
assert(snapshot.path,'A muted shared node is still a valid destination');
assert.equal(snapshot.path.point(1).x,120);
browserAnimations.at(-1).onfinish();
assert(!source.classList.items.has('motion-artwork-muted'));
console.log('[PASS] Marker geometry reversals, scaled parents, duplicate intent coalescing, bounded cancellation and externally cancelled cover restoration');

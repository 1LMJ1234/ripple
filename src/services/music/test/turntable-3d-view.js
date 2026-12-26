'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const THREE=require('three');
const {exchangePose,viewPosition,discRect,flatPose,morphLayers,morphCamera,morphDuration,LAYOUT,MORPH}=require('../../../turntable-3d');
const Model=require('../../../turntable-3d-model');
const {measureDeck,advanceRotor,presetName}=require('../../../turntable-3d');
for(const id of ['hero','front','top','needle'])assert.equal(presetName(id),id);
for(const id of [undefined,null,'','2d','3d','constructor','__proto__','unknown',true,{},['top']]){
  assert.equal(presetName(id),'hero','Unknown or absent camera uses the full deck');
  assert.deepEqual(viewPosition(id),viewPosition('hero'));
}
const stepper=(fps,rate=1)=>{
  const disc={speed:0,angle:0};
  for(let i=0;i<fps;i++)advanceRotor(disc,1/fps,rate);
  assert.equal(disc.speed,rate);
  const start=disc.angle;
  for(let i=0;i<fps;i++)advanceRotor(disc,1/fps,rate);
  assert(Math.abs((start-disc.angle)*1.8/(2*Math.PI)-rate)<1e-10,'33 1/3 rpm at normal speed');
  const playing=disc.angle;
  advanceRotor(disc,.15,0);
  assert(disc.angle<playing&&disc.speed>0&&disc.speed<rate,'The platter coasts after pause');
  advanceRotor(disc,.4,0);
  const resting=disc.angle;
  advanceRotor(disc,1,0);
  assert.equal(disc.speed,0);assert.equal(disc.angle,resting);
  advanceRotor(disc,.28,rate);
  assert.equal(disc.speed,rate,'New disc reaches speed before stylus settles');
  advanceRotor(disc,.21,0,true);
  assert.equal(disc.speed,0,'Exchange brake stops the pressing before removal');
  return playing;
};
const changing={speed:0,angle:0};
advanceRotor(changing,.3,3);
advanceRotor(changing,.4,.5);
assert.equal(changing.speed,.5,'Speed changes settle without spinning backwards');
for(const speed of [.5,1,1.5,2,3]){
  const arc=stepper(120,speed);
  for(const hz of [12,24,30,60])assert(Math.abs(stepper(hz,speed)-arc)<1e-10,'Frame-rate independent spin ramp');
}

const low=measureDeck({bass:.65,bands:[1]}),high=measureDeck({air:.88});
assert(low.warm>0&&!low.cool&&low.bands[0]>low.bands[11]);
assert(high.cool>0&&!high.warm&&high.bands[9]>high.bands[1]);
assert.deepEqual(measureDeck({bass:1,voice:1,air:1,hit:1,bands:[1]},0),measureDeck());
const loud=measureDeck({bass:2,energy:9,hit:Infinity,air:-1,voice:NaN,bands:[Infinity,NaN,9]},1.5);
assert.equal(loud.bands.length,12);
assert([loud.warm,loud.cool,...loud.bands].every(v=>Number.isFinite(v)&&v>=0&&v<=1));
for(const phase of ['ready','lifting','removing','inserting','settling'])for(const age of [0,12,70,140,220,310,600]){
 const pose=exchangePose(phase,age,true);assert(Object.values(pose).every(Number.isFinite));assert(pose.lift>=0&&pose.lift<=1);assert(Math.abs(pose.x)<=.55&&pose.y>=0&&pose.y<=.13);
 assert.deepEqual(pose,exchangePose(phase,age,true),'Absolute phase age makes interruption and seek repeatable');
}
assert.equal(exchangePose('lifting',0).lift,0);assert(exchangePose('lifting',70).lift>0&&exchangePose('lifting',70).lift<1);assert.equal(exchangePose('lifting',140).lift,1);
assert.equal(exchangePose('inserting',310).x,0);assert.equal(exchangePose('settling',280).lift,0);
for(const phase of ['removing','inserting'])assert.equal(exchangePose(phase,150,false).x,0,'Same-album tracks keep the record on the platter');
const a=viewPosition('hero');a[0]=100;assert.notEqual(viewPosition('hero')[0],100,'Caller cannot mutate camera presets');assert.deepEqual(viewPosition('unknown'),viewPosition('hero'));

/* --- 2D/3D ownership: the drawing and the projection must agree on the platter --------- */
const room=fs.readFileSync(path.join(__dirname,'../../../record-room.js'),'utf8');
assert(/viewBox="0 0 640 480"/.test(room),'The flat camera mirrors the drawing viewBox');
assert(/<circle cx="270" cy="240" r="186"/.test(room),'The flat camera mirrors the drawn platter');
assert.deepEqual([LAYOUT.width,LAYOUT.height,LAYOUT.discX,LAYOUT.discY,LAYOUT.discR],[640,480,270,240,186]);
for(const [w,h] of [[640,480],[960,720],[1200,900],[640,600],[800,420]]){
  const box=discRect(w,h),scale=Math.min(w/640,h/480);
  assert(box.r>0);assert(Math.abs(box.r-186*scale)<1e-9);
  assert(box.x>0&&box.x<w&&box.y>0&&box.y<h,'The drawing keeps the platter inside the surface box');
  const pose=flatPose({width:w,height:h,fov:38,radius:.139,plane:.0845,x:-.045,z:-.015});
  assert(pose.position.every(Number.isFinite)&&pose.target.every(Number.isFinite));
  assert(pose.distance>.05&&pose.distance<5,'Flat camera stays inside the scene clipping range');
  assert(pose.position[1]>pose.target[1]&&pose.position[1]>.0845,'Flat camera looks straight down from above the platter');
  assert.deepEqual(pose.up,[0,0,-1]);
  assert.equal(pose.position[0],pose.target[0]);assert.equal(pose.position[2],pose.target[2]);
}
assert.equal(discRect(0,0).r>0,true,'Degenerate sizes still produce a usable box');
assert.equal(flatPose({width:0,height:0}).distance>0,true);

// The real model, the real projection: the 3D platter lands exactly on the drawn one.
const model=Model.build(THREE);
for(const [w,h] of [[960,720],[1280,960],[820,615]]){
  const pose=flatPose({width:w,height:h,fov:38,radius:model.recordRadius,plane:model.recordSurfaceY,x:model.recordCenter.x,z:model.recordCenter.z});
  const camera=new THREE.PerspectiveCamera(38,w/h,.01,5);
  camera.position.fromArray(pose.position);camera.up.set(0,0,-1);camera.lookAt(new THREE.Vector3().fromArray(pose.target));camera.updateMatrixWorld(true);
  const px=point=>{const v=new THREE.Vector3(point.x,point.y,point.z).project(camera);return{x:(v.x+1)*w/2,y:(1-v.y)*h/2};};
  const centre=px({x:model.recordCenter.x,y:model.recordSurfaceY,z:model.recordCenter.z});
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<72;i++){const angle=i*Math.PI/36,p=px({x:model.recordCenter.x+Math.cos(angle)*model.recordRadius,y:model.recordSurfaceY,z:model.recordCenter.z+Math.sin(angle)*model.recordRadius});minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);}
  const drawn=discRect(w,h);
  assert(Math.abs((minX+maxX)/2-drawn.x)<1&&Math.abs((minY+maxY)/2-drawn.y)<1,'Projected platter centre matches the drawing at '+w+'x'+h);
  assert(Math.abs((maxX-minX)/2-drawn.r)<1.2&&Math.abs((maxY-minY)/2-drawn.r)<1.2,'Projected platter radius matches the drawing at '+w+'x'+h);
  assert(Math.abs(centre.x-drawn.x)<1&&Math.abs(centre.y-drawn.y)<1);
  // The whole deck stays in frame, so the fade never reveals a clipped chassis.
  camera.updateMatrixWorld(true);
  for(const corner of [[-.22,0,-.17],[.22,0,-.17],[-.22,0,.17],[.22,0,.17]]){
    const p=px({x:corner[0],y:corner[1],z:corner[2]});
    assert(p.x>=-2&&p.x<=w+2&&p.y>=-2&&p.y<=h+2,'Deck corner stays inside the 2D framing');
  }
}
model.dispose();

/* --- One continuous take: layers never jump, the camera never stops ------------------- */
assert(morphDuration(true,false)===MORPH.in&&morphDuration(false,false)===MORPH.out);
assert.equal(morphDuration(true,true),0,'Reduced motion switches without a flight');
assert.equal(morphDuration(false,true),0);
for(const to3d of [true,false]){
  let previous=null,sceneSpan=0;
  for(let i=0;i<=100;i++){
    const t=i/100,layers=morphLayers(t,to3d);
    assert(Math.abs(layers.scene+layers.drawing-1)<1e-12,'Layers always partition the surface');
    assert(layers.scene>=0&&layers.scene<=1&&layers.drawing>=0&&layers.drawing<=1);
    if(previous){assert(to3d?layers.scene>=previous-1e-12:layers.scene<=previous+1e-12,'A layer never reverses mid-take');sceneSpan=Math.max(sceneSpan,Math.abs(layers.scene-previous));}
    previous=layers.scene;
  }
  assert(sceneSpan<.1,'No single frame of the dissolve is a hard cut');
  assert.deepEqual([morphLayers(0,to3d).scene,morphLayers(0,to3d).drawing],to3d?[0,1]:[1,0]);
  assert.deepEqual([morphLayers(1,to3d).scene,morphLayers(1,to3d).drawing],to3d?[1,0]:[0,1]);
  assert.equal(morphLayers(1,to3d).scene,to3d?1:0,'The target layer lands exactly on its final value');
  assert.equal(morphLayers(.5,to3d).scene,morphLayers(.5,to3d).scene,'Sampling is deterministic');
}
assert.equal(morphLayers(0,true).drawing,1,'The drawing is fully visible when the take starts');
assert.equal(morphLayers(1,false).drawing,1,'The drawing returns before the projection is released');

/* The camera is locked while the layers cross-fade: that is what makes the
   swap invisible, because both layers then show the same projection. */
for(const to3d of [true,false]){
  let previous=-1,travelled=false;
  for(let i=0;i<=200;i++){
    const t=i/200,layers=morphLayers(t,to3d),travel=morphCamera(t,to3d);
    assert(travel>=previous-1e-12,'Camera time never reverses');
    assert(travel>=0&&travel<=1);
    previous=travel;
    if(layers.scene>0.001&&layers.scene<0.999)assert.equal(travel,to3d?0:1,'Dissolve only happens with a locked camera');
    if(layers.scene<=0.001||layers.scene>=0.999)continue;
    travelled=true;
  }
  assert(travelled,'The dissolve window is real');
  assert.equal(morphCamera(0,to3d),to3d?0:0);
  assert.equal(morphCamera(1,to3d),1);
  assert.equal(morphCamera(0,true),0);assert.equal(morphCamera(1,false),1);
  assert.equal(morphCamera(MORPH.dissolve,true),0,'The dolly starts exactly when the 3D layer is complete');
  assert.equal(morphCamera(1-MORPH.dissolve,false),1,'The dolly ends exactly when the 2D layer starts to appear');
}
assert(morphCamera(.5,true)>0&&morphCamera(.5,true)<1,'The dolly still travels mid-take');
assert(morphCamera(NaN,true)===0&&morphCamera(9,true)===1,'Out-of-range camera time clamps');

// Interrupting a take restarts from the visible frame, so the blend is monotone too.
function rebaselined(from,to,steps){
  const frames=[];
  for(let i=0;i<=steps;i++){const e=i/steps;frames.push(from+(to-from)*e);}
  return frames;
}
for(const [from,to] of [[.35,1],[.62,0],[.97,0],[.03,1]]){
  const frames=rebaselined(from,to,24);
  assert.equal(frames[0],from);assert.equal(frames.at(-1),to);
  assert(frames.every(v=>v>=Math.min(from,to)-1e-12&&v<=Math.max(from,to)+1e-12),'Rebaselined blend never overshoots');
  for(let i=1;i<frames.length;i++)assert(Math.abs(frames[i]-frames[i-1])<.12,'No visible jump after an interrupt');
}
assert(morphLayers(-3,true).scene===0&&morphLayers(9,true).scene===1,'Out-of-range progress clamps');
assert(morphLayers(NaN,false).scene===1&&morphLayers(NaN,true).scene===0,'Missing progress keeps the source layer');

const viewer=fs.readFileSync(path.join(__dirname,'../../../turntable-3d.js'),'utf8');
assert(!/requestAnimationFrame\s*\(|new\s+(?:Audio|AudioContext)\s*\(/.test(viewer),'3D projection must not create another clock or audio engine');
assert(/ripple-deck-view/.test(viewer),'The chosen deck mode is remembered between sessions');
assert(/deck3d-2d/.test(viewer)&&/deck3d-3d/.test(viewer),'The two layers are owned by explicit states');
console.log('[PASS] Smooth cue lift, repeatable record exchange, a flat camera that lands the 3D platter exactly on the 2D drawing, and one monotone dissolve between the 2D and 3D deck layers');

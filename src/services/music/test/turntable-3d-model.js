'use strict';
const assert=require('node:assert/strict');
const THREE=require('three');
const Model=require('../../../turntable-3d-model');
assert.throws(()=>Model.build(),/requires Three/);
const guide=require('../../../record-geometry');
const model=Model.build(THREE),info=model.inspect();
assert(info.meshes>60&&info.meshes<180,'Detailed scene remains bounded');
assert(info.triangles<70000,'Geometry budget remains suitable for the shared music renderer');
assert.equal(info.ownedTextures,2,'All artwork is procedurally generated');
const meter=model.group.getObjectByName('Twelve-band illuminated scale');
assert.equal(meter.count,12);
const bar=new THREE.Matrix4(),knob=model.group.getObjectByName('Volume index');
model.setMeters({warm:.9,bands:[1]},100);
meter.getMatrixAt(0,bar);const high=bar.elements[10],top=knob.getWorldPosition(new THREE.Vector3()).z;
model.setMeters(null,0);meter.getMatrixAt(0,bar);
assert(bar.elements[10]<high/4&&knob.getWorldPosition(new THREE.Vector3()).z>top&&model.inspect().progress===0);
let meterDisposed=0;meter.addEventListener('dispose',()=>meterDisposed++);
assert(model.recordFace.material===model.materials.recordArt);
for(const action of ['power','play','previous','next','tonearm','volume'])assert(info.controls.includes(action),'Raycast action '+action);
assert(!info.controls.includes('speed'),'The decorative speed selector does not intercept camera gestures');
assert(model.group.getObjectByName('Diamond stylus / groove contact'));
assert(model.group.getObjectByName('Graphite chassis / removable lower plinth'));
const bounds=new THREE.Box3().setFromObject(model.group),size=bounds.getSize(new THREE.Vector3());
assert(size.x>.43&&size.x<.47&&size.z>.33&&size.z<.38);
assert(bounds.min.y>=-.001,'Feet make physical contact with the floor');
const needle=model.group.getObjectByName('Diamond stylus / groove contact');
function radius(progress){model.setProgress(progress);model.group.updateMatrixWorld(true);const p=needle.getWorldPosition(new THREE.Vector3());return Math.hypot(p.x-Model.SIZE.recordX,p.z-Model.SIZE.recordZ);}
assert(radius(0)>radius(1),'Needle moves from the outer groove to the inner groove');
assert(radius(0)<Model.SIZE.recordRadius&&radius(1)>.020);
const envelope=model.controls.find(item=>item.userData.action==='tonearm');
for(const value of [0,.5,1]){
  model.setProgress(value);model.group.updateMatrixWorld(true);
  for(const point of [[0,-.001,.048],[.005,-.002,.087],[.017,-.0038,.127]]){
    const world=model.arm.localToWorld(new THREE.Vector3(...point));
    const ray=new THREE.Raycaster(world.clone().add(new THREE.Vector3(0,.2,0)),new THREE.Vector3(0,-1,0));
    assert(ray.intersectObject(envelope,false).length,'A ray over the visible tonearm hits its drag envelope at progress '+value);
  }
}
for(const value of [0,.25,.5,.75,1]){
  const angle=model.armPivot.rotation.y,p=model.needlePosition(value);
  assert(Math.abs(model.progressForPoint(p.x,p.z)-value)<1e-10,'Groove position has an exact inverse');
  assert.equal(model.armPivot.rotation.y,angle,'Seeking calculations do not mutate the displayed arm');
  model.setProgress(value);model.group.updateMatrixWorld(true);assert(needle.localToWorld(new THREE.Vector3(0,.002,0)).distanceTo(p)<1e-10);
}
assert.equal(model.progressForPoint(NaN,0),0);assert.equal(model.recordSurfaceY,.0845);
model.setProgress(0);model.group.updateMatrixWorld(true);const down=needle.getWorldPosition(new THREE.Vector3()).y;
model.setArmLift(1);model.group.updateMatrixWorld(true);assert(needle.getWorldPosition(new THREE.Vector3()).y>down+.015);
assert.equal(model.setProgress(Infinity),0);assert.equal(model.setProgress(9),1);assert.equal(model.setArmLift(-3),0);
const light=model.materials.body.color.getHex();model.setTheme('dark');assert.notEqual(model.materials.body.color.getHex(),light);model.setTheme('light');assert.equal(model.materials.body.color.getHex(),light);
for(const value of [0,.25,.7,1]){model.setProgress(value);const p=needle.getWorldPosition(new THREE.Vector3());assert([p.x,p.y,p.z].every(Number.isFinite));}
const pivot=model.armPivot.position.clone();
for(let i=0;i<=1000;i++){
  const progress=i/1000,q=guide.needle(progress);
  model.setProgress(progress);
  const contact=needle.localToWorld(new THREE.Vector3(0,.002,0));
  assert(Math.abs(contact.x-(guide.deck.recordX+(q.x-guide.C.x)*guide.deck.unit))<1e-9);
  assert(Math.abs(contact.z-(guide.deck.recordZ+(q.y-guide.C.y)*guide.deck.unit))<1e-9);
  assert(Math.abs(contact.y-model.recordSurfaceY)<1e-9);
  assert(Math.abs(model.progressForPoint(contact.x,contact.z)-progress)<1e-9);
}
for(let v=0;v<=100;v++){
  model.setMeters(null,v);
  const z=knob.getWorldPosition(new THREE.Vector3()).z;
  assert.equal(guide.faderVolume(z),v);
}
const spindle=model.group.getObjectByName('Stainless steel spindle');
const shaft=spindle.getWorldPosition(new THREE.Vector3());
const base=model.record.position.clone();
model.setProgress(.45);
let prev=null;
for(const [phase,duration] of Object.entries(guide.timings)){
  for(let i=0;i<=100;i++){
    const sample=guide.exchangePose(phase,duration*i/100,true);
    if(!i&&prev)for(const key of Object.keys(prev))assert(Math.abs(prev[key]-sample[key])<1e-8,'Continuous exchange '+phase);
    model.setArmLift(sample.lift);
    model.setArmAngle(guide.yaw(.45)*(1-sample.park)+guide.deck.park*sample.park);
    model.record.position.copy(base).add(new THREE.Vector3(sample.x,sample.y,0));
    assert.equal(spindle.getWorldPosition(new THREE.Vector3()).distanceTo(shaft),0,'Spindle is part of the deck');
    assert.equal(model.armPivot.position.distanceTo(pivot),0,'Arm pivot stays fixed during lift');
    const tip=needle.localToWorld(new THREE.Vector3(0,.002,0));
    if(sample.park>0)assert(tip.y>model.recordSurfaceY+.014,'Never scrape the stylus while crossing the vinyl');
    if(sample.x){
      assert(sample.y>.014&&sample.lift===1&&sample.park===1);
      assert(needle.getWorldPosition(new THREE.Vector3()).x>guide.deck.recordX+guide.deck.recordRadius,'Parked stylus clears the rim');
    }
    prev=sample;
  }
}
const face=new THREE.Box3().setFromObject(model.group.getObjectByName('Bead blasted graphite deck'));
assert(Math.abs(face.max.y-.063)<.0001,'Thin bevel is capped by deck thickness');
const geometrySet=new Set(),materialSet=new Set(),textureSet=new Set();model.group.traverse(object=>{if(object.geometry)geometrySet.add(object.geometry);if(object.material)materialSet.add(object.material);});
for(const material of Object.values(model.materials)){materialSet.add(material);if(material.map)textureSet.add(material.map);}
let geometryDisposed=0,materialDisposed=0,textureDisposed=0;
for(const item of geometrySet)item.addEventListener('dispose',()=>geometryDisposed++);
for(const item of materialSet)item.addEventListener('dispose',()=>materialDisposed++);
for(const item of textureSet)item.addEventListener('dispose',()=>textureDisposed++);
model.dispose();model.dispose();assert.equal(meterDisposed,1);assert.equal(geometryDisposed,geometrySet.size);assert.equal(materialDisposed,materialSet.size);assert.equal(textureDisposed,textureSet.size);assert.equal(model.group.children.length,0);assert.equal(model.inspect().disposed,true);
console.log('[PASS] Real 3D turntable: bounded meshes, editable names, interactive controls, physical needle arc and lift, themes and idempotent GPU disposal');

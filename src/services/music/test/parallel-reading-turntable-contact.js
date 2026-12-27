'use strict';
const assert=require('node:assert/strict');
const THREE=require('three');
const model=require('../../../turntable-3d-model').build(THREE);
const guide=require('../../../record-geometry');
const {viewPosition}=require('../../../turntable-3d');
const {Vector3,Raycaster,Box3}=THREE;
const named=name=>model.group.getObjectByName(name);
const tube=named('Polished S tonearm / continuous tube');
const rest=named('Padded arm rest');
const pivot=model.armPivot.position.clone();
const centre=model.record.position.clone();
const crown=named('Spindle rounded crown');
const top=new Box3().setFromObject(crown,true).max.y;
const bottom=new Box3().setFromObject(model.record,true).min.y;
assert(bottom+guide.deck.spindleClearance>top,'The lowest edge clears the spindle before the SVG shifts sideways');

// Sample the actual curved tube above the contact patch, from underneath.
// This also exercises the zero-lift request made by reduced-motion mode.
function gap(){
  model.group.updateMatrixWorld(true);
  const floor=new Box3().setFromObject(rest,true).max.y;
  const ray=new Raycaster();
  let low=Infinity;
  for(let i=-10;i<=10;i++)for(let j=-4;j<=4;j++){
    const {x,z}=rest.position;
    ray.set(new Vector3(x+i*.0001,.07,z+j*.000575),new Vector3(0,1,0));
    const hit=ray.intersectObject(tube,false)[0];
    if(hit)low=Math.min(low,hit.point.y);
  }
  return low-floor;
}
const readings=[];
for(const command of [0,guide.deck.restLift]){
  model.setArmAngle(guide.deck.park);
  model.setArmLift(command);
  const clearance=gap();
  readings.push((clearance*1000).toFixed(4));
  assert(clearance>=0 && clearance<.00006,'The parked tube must touch the rest within 0.06 mm: '+clearance);
}
model.setArmLift(1);
assert(gap()>.00025,'The cueing lift clears the pad');
model.setArmLift(0);

for(const progress of [0,.25,.5,.75,1]){
  model.setProgress(progress);
  model.group.updateMatrixWorld(true);
  const target=model.needlePosition(progress);
  assert(new Vector3(...model.inspect().tip).distanceTo(target)<1e-9,'No residual lift after leaving the rest');
  target.y+=.00032;
  for(const camera of ['hero','front','top','needle']){
    const eye=new Vector3(...viewPosition(camera));
    const hits=new Raycaster(eye,target.clone().sub(eye).normalize()).intersectObject(model.group,true);
    const first=hits.find(hit=>hit.object.material.colorWrite);
    assert.equal(first?.object.name,camera==='top'?'Cartridge headshell':'Diamond stylus / groove contact',
      'The shell hides the diamond only from above: '+camera+' '+progress);
  }
}
const axisRay=new Raycaster(new Vector3(centre.x,.3,centre.z),new Vector3(0,-1,0));
for(const phase of ['removing','inserting']){
  const cases=new Set();
  for(let i=0;i<=40;i++){
    const p=guide.exchangePose(phase,guide.timings[phase]*i/40);
    model.setArmLift(p.lift);model.setArmAngle(guide.deck.park);
    model.record.position.copy(centre).add(new Vector3(p.x,p.y,0));
    model.spin(i*.17);
    model.group.updateMatrixWorld(true);
    assert(model.armPivot.position.equals(pivot),'The bearing axis moved');
    if(p.x!==0)assert(p.y>=guide.deck.spindleClearance,'Lateral motion before clearance');
    const x=Math.abs(p.x);
    if(x===0 || x>.141 || (x>.052 && x<.137)){
      const first=axisRay.intersectObjects([crown,model.record],true)[0]?.object;
      assert.equal(first?.name,x===0||x>.141?crown.name:model.recordFace.name);
      cases.add(x===0?'bore':x>.141?'clear':'covered');
    }
  }
  assert.equal(cases.size,3,'Missing an occlusion state: '+phase);
}
model.dispose();
console.log('[PASS] Parked tube gaps (mm) '+readings.join(' / ')+', 20 camera rays, spindle occlusion in both directions');

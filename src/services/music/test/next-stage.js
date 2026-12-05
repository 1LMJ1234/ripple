'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const marks=require('../../../segment-bookmarks'),features=require('../../../audio-visual-features'),scenes=require('../../../next-scenes'),registry=require('../../../scene-registry');
const basalt=require('../../../basalt-core');
const entry={id:'b1',trackId:'t1',contentFingerprint:'a'.repeat(64),label:'副歌',startSeconds:1,endSeconds:2,createdAt:1};
assert.deepEqual(marks.read({schemaVersion:1,entries:[entry,entry,{...entry,id:'bad',endSeconds:1.1},{...entry,id:'nan',startSeconds:NaN},null]}),[entry]);
assert.deepEqual(marks.read({schemaVersion:2,entries:[entry]}),[]);
assert.equal(marks.normalize({...entry,startSeconds:-1}),null);
assert.equal(marks.normalize({...entry,endSeconds:Infinity}),null);
assert.equal(marks.normalize({...entry,label:'x'.repeat(1000)}).label.length,80);
assert(marks.belongs(entry,{id:'relocated',contentFingerprint:'a'.repeat(64)}));
assert(!marks.belongs(entry,{id:'other',contentFingerprint:'b'.repeat(64)}));
const range=marks.lyricRange([{t:1,text:'one'},{t:3,text:'two'}],0,200,8);
assert.deepEqual(range,{startSeconds:1.2,endSeconds:3.2});
const saved={...entry,...range};assert.equal(JSON.parse(JSON.stringify(saved)).startSeconds,1.2,'saved audio bookmark is independent of later offsets');
assert.equal(marks.lyricRange([{t:7.9}],0,200,8),null);
assert.equal(marks.markers([entry,{...entry,id:'b2',startSeconds:1.03}, {...entry,id:'b3',startSeconds:6}],8,600).length,2);
const bounded=marks.read({schemaVersion:1,entries:Array.from({length:140},(_,i)=>({...entry,id:'m'+i}))});assert.equal(bounded.length,100);
function signal(rate){const engine=features.create(),spectrum=new Uint8Array(64).fill(90);for(let i=0;i<rate*2;i++)engine.update({trackId:'a',generation:1,playing:true,low:.4,mid:.2,high:.1,spectrum,dtSeconds:1/rate,nowSeconds:i/rate});return engine.value;}
for(const key of ['low','mid','high','fastEnergy','slowEnergy'])assert(Math.abs(signal(30)[key]-signal(60)[key])<.001,'frame-independent '+key);
const engine=features.create(),spectrum=new Uint8Array(64);
const update=(now,playing=true)=>engine.update({trackId:'a',generation:1,playing,low:spectrum[0]/255,mid:spectrum[0]/255,high:spectrum[0]/255,spectrum,dtSeconds:1/60,nowSeconds:now});
for(let i=0;i<120;i++)update(i/60);assert.equal(engine.value.eventSequence,0,'silence has no transients');
spectrum.fill(100);update(2);assert.equal(engine.value.eventSequence,1);
for(let i=0;i<120;i++)update(2+i/60);assert.equal(engine.value.eventSequence,1,'sustained bass is not a beat train');
update(4,false);assert.equal(engine.value.onset,0);engine.reset('b',2);assert.equal(engine.value.eventSequence,0);
for(const dimensions of [[90,76],[136,112],[188,148]]){const m=scenes.mesh(...dimensions);assert(m.vertices.every(Number.isFinite));assert(m.indices.every(i=>i<m.vertices.length/6));for(let i=0;i<m.vertices.length;i+=6)assert(Math.abs(Math.hypot(...m.vertices.slice(i+3,i+6))-1)<1e-5);}
const ink=scenes.inkField(48,32);ink.inject(.2,.5,.09,.8);const first=ink.wet().slice();
for(let i=0;i<400;i++)ink.step({diffusion:100,speed:100,dryRate:.02});assert(ink.wet().every(v=>Number.isFinite(v)&&v>=0&&v<=1));assert(ink.dry.some(v=>v>0));assert(!ink.wet().every((v,i)=>v===first[i]));
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../../scene-catalog.js'),'utf8'),sandbox);
const items=registry.build(sandbox.window.ExpansionCatalog.items);assert.equal(items.length,30);assert.equal(new Set(items.map(x=>x.id)).size,30);
assert.deepEqual(items.filter(x=>x.modeOnly).map(x=>x.id).sort(),['city_lights','fogged_car','neon_alley','rain_platform']);
for(const item of items)assert(fs.existsSync(path.join(__dirname,'../../..',item.preview)),item.preview);
assert(!items.some(x=>Object.hasOwn(sandbox.window.ExpansionCatalog.retiredScenes,x.id)));
console.log('[PASS] bookmark validation, calibration, identity, bounded markers/storage; spectral transients/envelopes; mesh normals; stable wet/dry simulation; 30-scene registry');

const bamboo=require('../../../bamboo-core');
assert.equal(registry.build(sandbox.window.ExpansionCatalog.items).find(item=>item.id==='bamboo_dawn').atmosphere,'bamboo_leaves');
const forestTiers=[];
for(let q=0;q<3;q++){
  const job=bamboo.meshJob(q);
  assert.equal(job.result(),null);
  while(!job.step(13)){}
  const {vertices,indices,stats}=job.result();
  const vertexCount=vertices.length/14;
  assert(indices.every(index=>index<vertexCount));
  assert(vertices.every(Number.isFinite));
  for(let i=0;i<vertices.length;i+=14){
    assert(Math.abs(Math.hypot(vertices[i+3],vertices[i+4],vertices[i+5])-1)<.002);
  }
  assert(stats.nodes>stats.stems*5&&stats.branches>100&&stats.leaves>1000&&stats.grasses>200);
  if(q>0)assert(stats.stems>forestTiers[q-1].stems);
  forestTiers.push(stats);
}
const bambooModel=bamboo.forest[0];
assert.equal(bamboo.culm(bambooModel,0)[0],bambooModel.x);
assert.equal(bamboo.culm(bambooModel,0)[1],bambooModel.y);
assert(Math.abs(bamboo.culm(bambooModel,bambooModel.h)[0]-bambooModel.x)>.2);
assert(bamboo.forest.every(t=>Math.abs(t.x-bamboo.path(t.d))>bamboo.pathWidth(t.d)));
const groundPoint=bamboo.pickGround(.52,.67,1.52);
assert(groundPoint&&bamboo.pickGround(.52,.18,1.52)===null);
const forestMotion=(fps)=>{
  const motion=bamboo.createMotion();
  const features={playing:true,generation:1,low:.55,mid:.12,high:.04};
  const options={pace:.68,density:1,quality:2,features};
  for(let i=0;i<=fps;i++)motion.step({...options,now:i*1000/fps});
  const {time,phase}=motion.info;
  assert(motion.visible.length>=20&&motion.visible.length<=bamboo.budgets[2]);
  assert(motion.stir(groundPoint,-1,1000));
  assert(!motion.stir(groundPoint,1,1050));
  motion.step({...options,now:1170});
  assert(motion.info.gust?.power>.4&&motion.info.gust.dx===-1);
  const clock=motion.info.time,leaf={...motion.visible[0]},gust={...motion.info.gust};
  motion.step({...options,pace:0,now:1200});
  assert.equal(motion.info.time,clock);
  assert.equal(motion.visible[0].x,leaf.x);
  assert.equal(motion.visible[0].turn,leaf.turn);
  assert.deepEqual(motion.info.gust,gust);
  motion.suspend();
  motion.step({...options,now:15000});
  assert.equal(motion.info.time,clock);
  motion.step({...options,reduced:true,now:15017});
  assert.equal(motion.info.time,clock);
  assert.deepEqual([motion.info.low,motion.info.mid,motion.info.high],[0,0,0]);
  return {time,phase};
};
const at30=forestMotion(30),at60=forestMotion(60);
assert(Math.abs(at30.time-at60.time)<.001&&Math.abs(at30.phase-at60.phase)<.002);
console.log('[PASS] Bamboo terrain clearance, unit mesh normals, rooted culms, scaled canopy, bounded leaf motion and local gust');

for(const tier of [0,1,2]){
  const job=basalt.meshJob(tier);
  let world,calls=0;
  while(!world&&calls++<60)world=job.step();
  assert(world&&calls>1,'geometry builds in bounded slices');
  assert.deepEqual(world.terrain,basalt.terrainMesh(tier));
  assert.deepEqual(world.river,basalt.riverMesh(tier));
  for(const {vertices,indices} of [world.terrain,world.river,{vertices:world.rocks}]){
    assert(vertices.every(Number.isFinite));
    if(indices)assert(indices.every(i=>i<vertices.length/7));
    for(let i=0;i<vertices.length;i+=7)assert(Math.abs(Math.hypot(vertices[i+3],vertices[i+4],vertices[i+5])-1)<1e-5);
  }
}
for(let d=0;d<86;d+=2){
  const center=basalt.channel(d), water=basalt.lavaHeight(d);
  assert(basalt.terrainAt(center,d)<water-.3);
  assert(basalt.terrainAt(center+basalt.channelWidth(d)+1,d)>water);
  assert(basalt.spillAt(center,water,d)>basalt.spillAt(center+basalt.channelWidth(d)+4,water,d));
  assert.equal(basalt.spillAt(center+basalt.channelWidth(d)+13,water,d),0);
}
const centre=[basalt.channel(8),basalt.lavaHeight(8),-8], aspect=1.6, point=basalt.project(...centre,aspect);
const hit=basalt.riverHit(point[0],point[1],aspect);
assert(Math.abs(hit.d-8)<.001&&Math.abs(hit.x-centre[0])<.001);
assert.equal(basalt.riverHit(.02,.18,aspect),null);
assert.equal(basalt.riverHit(NaN,.6,aspect),null);
const mid=basalt.view.eye.map((v,i)=>(v+centre[i])*.5);
const blocker=[[-1,-1],[1,-1],[0,1]].flatMap(([x,y])=>[
  ...mid.map((m,i)=>m+x*basalt.view.right[i]+y*basalt.view.up[i]),0,1,0,1
]);
assert.equal(basalt.riverHit(point[0],point[1],aspect,blocker),null,'near rocks occlude click rays');

const samples={trackId:'song',generation:1,playing:true,silence:0,onset:.8,onsetConfidence:.9,eventSequence:0,low:0,mid:0,high:0};
function motionTrial(level,patch={}){
  const obj=basalt.createMotion(), args={quality:level,density:1.5,pace:1,features:samples};
  for(let i=0;i<360;i++)obj.step({...args,now:i*40,features:{...samples,eventSequence:Math.floor(i/13),...patch}});
  return obj;
}
for(let tier=0;tier<3;tier++)assert(motionTrial(tier).info.peak<=basalt.BUDGETS[tier]);
const low=motionTrial(1,{low:1}), neutral=motionTrial(1), high=motionTrial(1,{high:1});
assert(low.info.flow>neutral.info.flow*1.25);
assert.equal(neutral.info.flow,high.info.flow);
assert.equal(neutral.info.staged,high.info.staged);
const narrow=motionTrial(1,{mid:.014,high:.005,silence:1});
assert(narrow.info.mid>.014&&narrow.info.high>.005,'quiet narrow bands still light their own materials');
assert(narrow.info.staged<neutral.info.staged,'quiet narrow bands do not manufacture onset packets');
assert.deepEqual(neutral.instances,motionTrial(1).instances,'deterministic flight and spin');
const fx=basalt.createMotion();
function step(now,opts={}){
  const {features:cue,...other}=opts;
  return fx.step({now,quality:0,density:1,pace:1,...other,features:{...samples,...cue}});
}
step(0);step(30);step(90,{features:{eventSequence:1}});
assert(fx.info.staged>=1&&fx.info.staged<=4);
const count=fx.info.staged;
step(110,{features:{eventSequence:90,generation:2}});
step(140,{features:{eventSequence:91,generation:2,silence:1}});
assert.equal(fx.info.staged,count,'seek to silence and new-track serial cannot replay an onset');
assert.equal(fx.interact(hit,140,false),true);
assert.equal(fx.interact(hit,160,false),false);
for(let i=4;i<=12;i++)step(i*40,{features:{generation:2,eventSequence:91}});
assert(fx.info.pulse&&fx.info.count>0);
const frozen={...fx.info}, flakes=fx.instances.slice();
step(515,{pace:0,features:{generation:2,eventSequence:91}});
assert.equal(fx.info.time,frozen.time);assert.equal(fx.info.flow,frozen.flow);assert.deepEqual(fx.instances,flakes);
fx.suspend();
step(100000,{reduced:true,features:{generation:2,eventSequence:91}});
assert.equal(fx.info.time,frozen.time);assert.equal(fx.info.count,0);assert.equal(fx.info.pulse,null);
step(100040,{density:0,features:{generation:2,eventSequence:91}});
assert.equal(fx.info.count,0);
console.log('[PASS] Basalt geometry, in-channel hit and rock occlusion, finite local light, bounded deterministic cooling flakes and stopped motion');

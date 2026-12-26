'use strict';
require('./immersive-physics.js');
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const marks=require('../../../segment-bookmarks'),features=require('../../../audio-visual-features'),scenes=require('../../../next-scenes'),registry=require('../../../scene-registry');
// Offline reference geometry for two retired profiles is excluded from the app.
const basalt=require('./fixtures/retired-scenes/basalt-core');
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
for(const [width,rows] of [[104,85],[170,139],[246,196]]){
  const m=scenes.mesh(width,rows),trim=scenes.mesh(width,rows,.56);
  assert(m.vertices.every(Number.isFinite));
  assert.equal(m.indices.length/3,width*rows*2);
  assert(m.indices.every(i=>i<m.vertices.length/6));
  for(let i=0;i<m.vertices.length;i+=6)assert(Math.abs(Math.hypot(...m.vertices.slice(i+3,i+6))-1)<1e-5);
  assert.equal(m.shadow.length,m.vertices.length/3);
  assert(m.shadow.every(x=>Number.isFinite(x)&&x>=0));
  for(const side of [0,1])assert(m.shadow.some((x,i)=>i%2===side&&x>.3),'horizon occludes low sunlight');
  const near=(Math.ceil(rows*.54)+1)*(width+1);
  assert.deepEqual(trim.vertices.slice(0,near*6),m.vertices.slice(0,near*6));
  assert.deepEqual(trim.shadow.slice(0,near*2),m.shadow.slice(0,near*2));
  assert.deepEqual(trim.vertices.slice(-(width+1)*6),m.vertices.slice(-(width+1)*6));
}
{
  const settings={width:167,height:99,quality:0,ridge:1,cloud:.8,sun:.35};
  const {pixels,light}=scenes.alpinePlate(settings);
  assert.deepEqual(scenes.alpinePlate(settings).pixels,pixels,'no random flicker on a stationary ridge');
  let lit=0;
  const colors=new Set();
  for(let i=0;i<settings.width*Math.ceil(settings.height*.7);i++){
    assert.equal(pixels[i*4+3],255,'solid sky and mountains extend to the water');
    colors.add(pixels[i*4]);
    if(light[i*4+3])lit++;
  }
  assert(colors.size>110&&lit>300,'snow and illuminated faces retain gradients');
  const dusk=scenes.alpinePlate({...settings,sun:.85});
  assert.notDeepEqual(dusk.light,light,'moving the sun changes ridge lighting');
  assert.notDeepEqual(scenes.alpinePlate({...settings,cloud:0}).pixels,pixels,'cloud height changes mist');
  assert.notDeepEqual(scenes.alpinePlate({...settings,ridge:.78}).pixels,pixels,'height changes projection');
}
const ink=require('./fixtures/retired-scenes/ink-field')(48,32);ink.inject(.2,.5,.09,.8);const first=ink.wet().slice();
for(let i=0;i<400;i++)ink.step({diffusion:100,speed:100,dryRate:.02});assert(ink.wet().every(v=>Number.isFinite(v)&&v>=0&&v<=1));assert(ink.dry.some(v=>v>0));assert(!ink.wet().every((v,i)=>v===first[i]));
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../../scene-catalog.js'),'utf8'),sandbox);
const catalog=sandbox.window.ExpansionCatalog,items=registry.build(catalog.items);
const mainDocument=fs.readFileSync(path.join(__dirname,'../../../index.html'),'utf8');
assert.doesNotMatch(mainDocument, /(?:basalt-(?:core|shaders|scene)|ink-landscape)\.js/);
for(const [oldId,scene,theme,atmosphere] of [['ink_wash','bamboo_dawn','ink_paper','ink_granules'],['basalt_ember','alpine_frost','basalt_night','cooling_scales']]){
  const migrated=catalog.migrate({scene:oldId,theme,atmosphere});
  assert.equal(migrated.scene,scene);
  assert(items.some(s=>s.id===scene)&&!items.some(s=>s.id===oldId));
  assert.equal(migrated.theme,catalog.items.find(s=>s.id===scene).theme);
  assert.equal(migrated.atmosphere,catalog.items.find(s=>s.id===scene).atmosphere);
}
// The scene stays edge to edge while left/right controls reserve only the
// subject's working area. Outside the text column, the scene receives taps.
{
  const {region,captionBounds}=require('../../../scene-viewport');
  const stage=region(1480,0,0);
  assert.deepEqual(stage,{left:0,right:1480,span:1480,lamp:null});
  for(const width of [820,1180,1480,2560]){
    const rail=Math.min(465,width*.52);
    const left=region(width,rail,0),right=region(width,0,rail);
    assert.equal(left.span,right.span);
    assert.equal(left.left+left.span/2+right.span/2,width);
    assert.ok(right.lamp*width>0&&right.lamp*width<right.right-36);
  }
  const holder={hasAttribute:()=>false,children:[
    {offsetLeft:480,offsetWidth:438,offsetHeight:58},
    {offsetLeft:0,offsetWidth:0,offsetHeight:0},
    {offsetLeft:600,offsetWidth:170,offsetHeight:26}
  ]};
  const box={x:30,right:1450,y:530,bottom:710};
  assert.deepEqual(captionBounds(holder,box),{x:510,right:968,y:530,bottom:710});
  holder.hasAttribute=()=>true;
  assert.equal(captionBounds(holder,box),box);
}
const legacyIds='hanabi pixelport giltwood murmuration chronograph marquee cyber nebula galaxy shockwave aurora silk lightsea lunar sanctum orrery singularity argent magnetar dusk_beacon fogged_car city_lights rain_platform alpine_frost bamboo_dawn tidal reeds neon_alley'.split(' ');
const exhibits=require('../../../exhibit-scenes');
const immersive=require('../../../immersive-scenes');
assert.deepEqual(immersive.ids,["sun_gate","ferro_tide","rain_court","glass_chimes","paper_hill","night_radio","forest_glow"]);
assert.equal(items.length,38);
assert.equal(new Set(items.map(i=>i.id)).size,38);
assert.equal(items.some(i=>i.modeOnly),false,'No background may send the user into another mode');
assert.deepEqual(registry.sequence(items,false),items);
assert.deepEqual(items.filter(i=>i.renderer==='immersive').map(i=>i.id),immersive.ids);
for(const id of immersive.ids){
  const desc=items.find(i=>i.id===id);
  assert(immersive.supported(id)&&desc.gesture&&desc.musicDetail&&desc.params?.length>=2);
  assert(catalog.presets[id]&&catalog.tunes[id]&&catalog.themes[desc.theme]);
}
const scenic=registry.sequence(items,true);
assert.equal(scenic.length,10);
assert(scenic.every(i=>i.stageVariant));
assert.deepEqual(items.map(x=>x.id).sort(),[...legacyIds,...exhibits.ids,...immersive.ids].sort());
assert.deepEqual(items.filter(i=>i.renderer==='exhibit'&&!i.modeOnly).map(i=>i.id),exhibits.ids);
{
  // The floor remains pickable after both camera axes move.
  const project=exhibits.camera(310,174,63,-.31,.71);
  const face=[project(-1,0,-1),project(1,0,-1),project(1,0,1),project(-1,0,1)];
  const [u,v]=exhibits.uv(face,...project(.5,0,-.5));
  assert(Math.abs(u-.75)<1e-6&&Math.abs(v-.25)<1e-6);
  assert.equal(exhibits.uv(face,...project(1.2,0,0)),null);
  assert.equal(exhibits.uv(Array(4).fill([0,0]),1,1),null);
  const bed=exhibits.bed(640);
  const quiet={rise:0,lead:0,travel:0,encore:0,wake:0,low:0,mid:0,high:0,instant:null,step:1/60,t:0};
  bed.points[0]=1;bed.points[1]=1;
  for(let i=0;i<36;i++)exhibits.simulate(bed,quiet,1);
  const prior=bed.points.slice(),rest=bed.shift;
  assert.equal(exhibits.simulate(bed,{...quiet,step:0},1),false);
  assert.deepEqual(bed.points,prior);
  exhibits.simulate(bed,{...quiet,rise:1,encore:.6},1);
  assert(bed.shift>rest*1.5,'change of mode displaces settled sand');
  for(let i=0;i<80;i++)exhibits.simulate(bed,{...quiet,step:.05,instant:{u:.55,v:.32,age:i*.05}},1.4);
  assert(bed.points.every((q,i)=>Number.isFinite(q)&&(i%4<2?q>=0&&q<=1:Math.abs(q)<=.0121)));
  console.log('[PASS] projected plate picking, paused and re-excited vibration modes, finite grain positions and velocities');
}
{
  const {daylight,impactEnvelope,shell,sandHeight,sandDepth}=exhibits;
  const swatch=daylight([220,48,18,255, 6,75,240,255, 255,255,255,0, 238,241,253,255],2);
  assert(swatch.x>.65&&swatch.y>.65,'light follows the brightest visible swatch');
  assert.notEqual(swatch.left,swatch.right,'opposite walls keep their source colours');
  const kick={gravity:[0,.9,.10,.85]};
  assert(impactEnvelope(kick,false)>.65,'a new onset does not erase the previous lift');
  assert.equal(impactEnvelope(kick,true),0);
  assert.equal(impactEnvelope({gravity:[2,1,3,.7]},false),0);
  for(const [m,n] of [[30,12],[40,16],[48,16]]){
    const {points}=shell(m,n);
    assert(points.length>=350&&points.length<=800);
    points.forEach((q,i)=>{
      assert.equal(points[q.before].after,i);
      assert.equal(points[q.near].far,i);
      assert.equal(points[q.near].ix,points[q.far].ix);
    });
  }
  const film={W:5,ridges:Float32Array.from({length:6*9},(_,i)=>.14+.017*Math.floor(i/9)+.011*(i%9)**2)};
  for(const u of [0,.21,.5,.98,1])for(const z of [.001,.41,.75,.999]){
    const v=sandHeight(film,u,z);
    assert(Math.abs(sandDepth(film,u,v)-z)<1e-5);
    assert.equal(sandDepth(film,u,.04),null,'touch in the sky cannot move the bed');
  }
  assert.equal(exhibits.coverFace(),null);
  console.log('[PASS] sleeve light selection, damped impact inputs, torus seams and macro sand picking');
}
assert.deepEqual(scenic.map(x=>x.id).sort(),['chronograph','city_lights','fogged_car','giltwood','hanabi','marquee','murmuration','neon_alley','pixelport','rain_platform']);
const previewHashes=new Set();
for(const item of items){
 const plate=fs.readFileSync(path.join(__dirname,'../../..',item.preview));
 assert.equal(plate.subarray(0,8).toString('hex'),'89504e470d0a1a0a',item.preview);
 assert.deepEqual([plate.readUInt32BE(16),plate.readUInt32BE(20)],[360,225],item.preview);
 previewHashes.add(require('node:crypto').createHash('sha256').update(plate).digest('hex'));
}
assert.equal(previewHashes.size,items.length,'Each scene must have its own preview');
assert(!items.some(x=>Object.hasOwn(sandbox.window.ExpansionCatalog.retiredScenes,x.id)));
console.log('[PASS] bookmark validation, calibration, identity, bounded markers/storage; spectral transients/envelopes; mesh normals; stable wet/dry simulation; 28 original scenes, 3 exhibits, 7 new scenes and 10 stage variants');

const beacon=require('../../../beacon-core');
for(const aspect of [1.18,1.6,1.87,2.3]){
  const view=beacon.view(aspect,1.18,.3,.61);
  for(const age of [0,70,150,190]){
    const camera=beacon.entry(view,age);
    assert.equal(camera.moonRise,.307);
    assert.equal(camera.view.lampX,.775);
    assert.equal(camera.view.lampY,beacon.view(1.6).lampY);
  }
  const midway=beacon.entry(view,440);
  assert.equal(midway.mix,1);
  assert(midway.moonRise>.307&&midway.moonRise<.373);
  assert(Math.abs(beacon.project(midway.view,0,beacon.lampY,0).x-midway.view.lampX)<1e-8);
  assert.equal(beacon.entry(view,970).view,view);
}
const lens=require('../../../glass-lens');
const coastLevels=[];
for(let tier=0;tier<=2;tier++){
  const m=beacon.model(tier);
  assert(m.triangles>5000&&m.triangles<26000);
  assert.equal(m.vertices.length,m.triangles*3*m.stride);
  assert(m.vertices.every(Number.isFinite));
  for(let i=0;i<m.vertices.length;i+=m.stride)
    assert(Math.abs(Math.hypot(m.vertices[i+3],m.vertices[i+4],m.vertices[i+5])-1)<1e-5);
  assert.equal(m.counts.panes,16);assert.equal(m.counts.rails,16);
  if(tier){
    assert(m.triangles>coastLevels[tier-1].triangles);
    assert.deepEqual(m.lights,coastLevels[0].lights,'lamp positions do not jump with detail');
  }
  coastLevels.push({lights:m.lights,triangles:m.triangles});
}
for(const aspect of [1,820/620,1180/780,16/9,2.4]){
  for(const framing of [.78,1,1.12])for(const anchor of [.39,.775]){
    const v=beacon.view(aspect,framing,0,anchor);
    const light=beacon.project(v,0,beacon.lampY,0);
    assert(Math.hypot(light.x-v.lampX,light.y-v.lampY)<1e-7);
    assert(beacon.waterAt(v,light.x,light.y)===null);
    const hit=beacon.waterAt(v,.38,.84);
    const projected=beacon.project(v,hit.x,0,hit.z);
    assert(Math.hypot(projected.x-.38,projected.y-.84)<1e-6);
  }
}
for(const [w,h] of [[760,104],[557,144],[1900,350]]){
  const d=lens.displacement(w,h,24);
  assert(d.width<=768&&d.height<=128&&d.rgba.length===d.width*d.height*4);
  const at=(x,y,c)=>d.rgba[(Math.floor(d.height*y)*d.width+Math.floor(d.width*x))*4+c];
  assert.equal(at(.5,.5,0),128);assert.equal(at(.5,.5,1),128);
  assert(at(4/w,.5,0)>151&&at(1-4/w,.5,0)<105);
  assert(at(.5,4/h,1)>151&&at(.5,1-4/h,1)<105);
}
{
  const panel=lens.displacement(980,1190,24,true);
  assert(panel.width<=768&&panel.height===448);
  assert.equal(panel.rgba.length,panel.width*panel.height*4);
  assert.equal(panel.rgba[4*Math.floor((panel.height/2)*panel.width+panel.width/2)],128);
}
console.log('[PASS] Coastal mesh levels, lamp projection, water picking and bounded glass displacement');
{
  const horizon=beacon.view(1.5).horizon;
  const far={start:420,y:.6},near={start:420,y:.91};
  assert(beacon.advanceWake(far,760,horizon)&&beacon.advanceWake(near,760,horizon));
  assert(far.radius<near.radius&&far.squash<near.squash&&near.squash<1);
  const initial=near.strength;
  assert(beacon.advanceWake(near,1919,horizon)&&near.strength<initial);
  assert.equal(beacon.advanceWake(near,1920,horizon),false);
  assert.equal(beacon.advanceWake(far,4500,horizon),false);
}
console.log('[PASS] Tide crests flatten with distance and expire at 1500 ms independent of frame count');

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

// A heat target can keep its opaque depth only while geometry and projection
// match. Test the actual draw path, including the asynchronous LOD change.
{
  const jobs=[],draws=[];
  const env={window:{BasaltCore:basalt},devicePixelRatio:1,Image:class{naturalWidth=360;},
    requestIdleCallback:fn=>jobs.push(fn),cancelIdleCallback(){}};
  for(const file of ['basalt-shaders','basalt-scene'])
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'fixtures/retired-scenes',file+'.js'),'utf8'),env);
  const scene=env.window.BasaltScene;
  let write,test,func,clear,now=0;
  const record=()=>draws.push([test,func,write]);
  const gl=new Proxy({
    canvas:{},COLOR_BUFFER_BIT:1,DEPTH_BUFFER_BIT:2,getProgramParameter:()=>true,
    createBuffer:()=>({}),checkFramebufferStatus:()=>'FRAMEBUFFER_COMPLETE',
    enable(k){if(k==='DEPTH_TEST')test=true;},disable(k){if(k==='DEPTH_TEST')test=false;},
    depthMask(v){write=v;},depthFunc(v){func=v;},clear(bits){clear=bits;},
    drawArrays:record,drawElements:record
  },{get:(target,key)=>key in target?target[key]:/^[A-Z_0-9]+$/.test(key)?key:()=>{}});
  const frame={width:1180,height:780,quality:2,density:0};
  function draw(patch={}){
    draws.length=0;clear=0;
    now+=16;
    scene.render({drawImage(){}},{...frame,...patch,now},gl);
    while(jobs.length)jobs.shift()({timeRemaining:()=>15});
  }
  draw();
  function verify(reuse,patch={}){
    draw(patch);
    assert.equal(scene.inspect().mode,'webgl');
    assert.equal(clear,reuse?1:3);
    assert.equal(draws.length,patch.heat===0?4:5);
    for(const pass of draws.slice(0,4))assert.deepEqual(pass,[true,'LEQUAL',!reuse]);
    if(patch.heat!==0)assert.deepEqual(draws[4],[true,'ALWAYS',true],'composite restores depth writes for flake occlusion');
    assert(write&&func==='LEQUAL','shared context leaves with standard depth state');
  }
  verify(false);
  verify(true,{heat:.9,seams:.5});
  verify(false,{width:1180.2}); // Same rounded target size, changed lens.
  verify(false,{width:590,height:390});
  verify(true,{width:590,height:390});
  verify(false);
  verify(true,{quality:1}); // old mesh while the next level builds
  verify(false,{quality:1});
  verify(true,{quality:1});
  verify(false,{heat:0});
  verify(false,{heat:0});
  verify(false);
  scene.suspend();
  verify(false);
  verify(true);
  scene.release();
  verify(false);
  scene.destroy();
}
console.log('[PASS] Basalt heat depth reuse, geometry and projection invalidation, direct rendering and suspend');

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

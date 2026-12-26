'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const C=require('../../../sound-lab-core');
const p=C.normalize({enabled:'yes',surround:true,left:[100,-900,NaN],right:[1,2,3],width:500,device:'fake',detail:-1,balance:-500,yaw:900,ambience:Infinity,night:500});
assert(!p.enabled&&p.surround);assert.deepEqual(p.left,[6,-6,0,0,0,0]);assert.equal(p.width,100);assert.equal(p.device,'neutral');assert.equal(p.detail,0);assert.equal(p.balance,-100);assert.equal(p.yaw,90);assert.equal(p.ambience,0);assert.equal(p.night,100);
assert.equal(C.metrics([1,0,-1],[1,0,-1]).correlation,1);assert.equal(C.metrics([1,0,-1],[-1,0,1]).correlation,-1);assert.equal(C.metrics([],[]).peak,0);assert.equal(C.normalize(null).device,'neutral');assert.equal(C.normalize({device:'constructor'}).device,'neutral');
for(const width of [0,25,60,100]) {
 const g=C.geometry({width});assert.equal(g.length,6);
 for(const i of [0,1,2])assert(g[i].z<0,'front speakers stay in front');
 for(const i of [3,4])assert(g[i].z>0,'rear speakers stay behind');
 assert(Math.abs(g[0].x+g[2].x)<1e-12);assert(Math.abs(g[3].x+g[4].x)<1e-12);
 for(const pos of g)assert(Math.abs(pos.x**2+pos.z**2-1)<1e-12);
}
assert.equal(C.preset('constructor'),null);assert.equal(C.preset('unknown'),null);
assert.equal(Object.keys(C.presets).length,26);
assert.equal(new Set(Object.keys(C.presets).map(id=>JSON.stringify(C.preset(id)))).size,26);
const modern=C.normalize({impact:-120,air:108,envelope:500});
assert.deepEqual([modern.impact,modern.air,modern.envelope],[-100,100,100]);
assert.deepEqual([p.impact,p.air,p.envelope],[0,0,80]);
for(const id of Object.keys(C.presets)) {
 const preset=C.preset(id);assert.deepEqual(Object.keys(preset),C.effectKeys);
 const merged=C.normalize({...C.defaults,device:'laptop',left:[2,0,0,0,0,0],...preset});
 assert.equal(merged.device,'laptop');assert.equal(merged.left[0],2);
 for(const key of C.effectKeys)assert.equal(merged[key],preset[key]);
}
for(const device of Object.keys(C.devices)){
  const active={enabled:true,surround:true,device};
  const plans=Object.values(C.rooms).map(room=>C.plan({...active,...room.field}));
  const [near,stage,cinema]=plans;
  assert(near.early<stage.early&&stage.early>stage.late&&cinema.late>cinema.early&&cinema.late>stage.late);
  for(const settings of [{mono:true},{surround:false},{envelope:0},{enabled:false},{intensity:0}]){
    const plan=C.plan({...active,...settings});
    assert.equal(plan.early+plan.late,0);
  }
  for(let depth=0;depth<=100;depth+=5){
    const plan=C.plan({...active,depth,width:100,intensity:100,envelope:100});
    assert(plan.early>=0&&plan.late>=0&&plan.early+plan.late<=.3450001);
  }
  const boost=C.plan({...active,impact:100,air:-100});
  assert.deepEqual(boost.tone.slice(-2),[['peaking',68,5,1.22],['highshelf',10000,-5.4]]);
}
console.log('[PASS] Bounded early and late arrivals, stereo bypasses, independently adjustable kick and upper treble');
// Moving a room behind the listener must leave the direct EQ intact.
// The centre spread and the recorded L-R ambience are independent sends.
for(const [device,limit] of Object.entries({headphones:.125,bluetooth:.125,speakers:.076,laptop:.063})){
  const dry={enabled:true,device,bass:13,clarity:8,left:[1],right:[-2]};
  const reference=C.plan(dry);
  for(const room of Object.values(C.rooms)){
    const prefs={...dry,...room.field,surround:true};
    const wet=C.plan(prefs),direct=C.plan({...prefs,envelope:0}),mono=C.plan({...prefs,mono:true});
    for(const key of ['tone','ears','mid','side','subDb'])assert.deepEqual(wet[key],reference[key]);
    for(const key of ['rear','space','expand','cross'])assert.equal(wet[key],direct[key]);
    assert(wet.early+wet.late>0&&wet.early+wet.late<limit);
    assert.equal(direct.early+direct.late,0);
    assert.equal(mono.early+mono.late+mono.rear+mono.space+mono.cross,0);
  }
}
console.log('[PASS] Headphone and speaker room changes preserve direct voicing and isolate recorded side ambience');
const root=path.resolve(__dirname,'../../../..');
for(const file of ['src/main.js','src/preload.js','src/renderer.js','src/sound-lab.js'])assert(!/audioAI|audio-ai|AudioSR|Demucs|SoundLab\?\.visualPaused/.test(fs.readFileSync(path.join(root,file),'utf8')),'Removed AI capability in '+file);
for(const file of ['audio-ai-service.js','audio-ai-worker.py','audio-ai-setup.js'])assert(!fs.existsSync(path.join(root,'src',file)));
console.log('[PASS] Sound parameter migration and bounds, front/rear geometry, twenty-six independent presets, correlation and retired AI capability removal');

// Exercise the real controller with the dialog closed and no audio device.
const vm=require('node:vm');
const host={SoundReference:{active:()=>false}};
vm.runInNewContext(fs.readFileSync(path.join(root,'src/sound-lab.js'),'utf8'),{
  window:host,SoundLabCore:C,state:{audioFx:'off'},document:{querySelector:()=>({dataset:{}})},
  localStorage:{getItem:()=>null},setTimeout:()=>1,clearTimeout(){},cancelAnimationFrame(){}
});
const lab=host.SoundLab,prefs=()=>lab.inspect().prefs;
lab.chooseDevice('headphones',true);
lab.applyPreset('cinema');
lab.applyPreset('calm');
lab.applyPreset('calm');
lab.compare();assert.equal(prefs().depth,78);
lab.compare();assert.equal(prefs().depth,26);
lab.chooseDevice('speakers',true);
lab.applyPreset('strings');
const selected=prefs();
lab.chooseRoom('cinema');
assert.equal(prefs().impact,-40);assert.equal(prefs().air,62);
lab.compare();assert.deepEqual(prefs(),selected);
lab.applyPreset('vault');
assert.equal(prefs().envelope,100);
lab.chooseDevice('headphones',true);
assert.equal(prefs().envelope,C.defaults.envelope);
lab.chooseDevice('speakers',true);
assert.equal(prefs().envelope,100);
const beforeDrag=prefs(),drag1={},drag2={},cancelled={};
lab.set({yaw:12,depth:48},true,drag1);
lab.set({yaw:30,depth:76},true,drag1);
lab.compare();assert.deepEqual(prefs(),beforeDrag);
lab.compare();assert.equal(prefs().yaw,30);
lab.set({yaw:41},true,drag2);
lab.set({yaw:53},true,drag2);
lab.set({yaw:70},true,cancelled);
lab.set({yaw:53},false,cancelled);
lab.compare();assert.equal(prefs().yaw,30);
lab.compare();assert.equal(prefs().yaw,53);
lab.set({left:[0,1,0,0,0,0]});
lab.set({right:[0,2,0,0,0,0]});
lab.compare();assert.equal(prefs().left[1],1);assert.equal(prefs().right[1],0);
console.log('[PASS] Sound comparisons isolate presets, device changes, consecutive drags, cancelled gestures and per-ear edits');

// Layering is opt-in per device. Old profile data, legacy effects, zero
// controls, mono and bypass preserve their established rendering path.
{
  const R=require('../../../room-correction');
  const M=require('../../../sound-memory-core');
  const bad=C.normalize({separation:'true',frontFocus:999,instrumentSpace:-100,bassAnchor:Infinity});
  assert.deepEqual([bad.separation,bad.frontFocus,bad.instrumentSpace,bad.bassAnchor],
    [false,100,0,C.separationDefaults.bassAnchor]);
  const field={enabled:true,surround:true,...C.rooms.stage.field};
  for(const id of Object.keys(C.presets)){
    const recipe=C.preset(id);
    for(const key of Object.keys(C.separationDefaults))assert.ok(!(key in recipe));
    assert.equal(C.plan({enabled:true,...recipe}).layers,null);
  }
  for(const device of Object.keys(C.devices)){
    for(const room of Object.values(C.rooms)){
      const p={...field,...room.field,device,separation:true};
      const a=C.plan({...p,separation:false}),b=C.plan(p);
      for(const key of ['tone','ears','mid','side','subDb','expand','cross','rearAngle','hrtf'])
        assert.deepEqual(b[key],a[key]);
      assert.ok(b.layers.bass<0 && b.layers.body<0 && b.layers.duck<0 && b.layers.follow> -1);
      assert.ok(b.early+b.late<a.early+a.late);
      assert.ok(b.rear>a.rear && b.space<a.space && b.diffusion<a.diffusion);
      const zero=C.plan({...p,frontFocus:0,instrumentSpace:0,bassAnchor:0});
      assert.deepEqual(zero,a);
      for(const off of [{mono:true},{intensity:0},{enabled:false},{surround:false}]){
        assert.equal(C.plan({...p,...off}).layers,null);
        assert.equal(C.route({...p,...off},'concert').prefs.separation && C.plan(C.route({...p,...off},'concert').prefs).spatial,false);
      }
    }
  }
  const measurement={correction:[-2,1,-3],trim:[-.4,0],delay:[0,.8]};
  const preset={amount:80,width:86,depth:85,focus:53,bass:1.2};
  const normal=R.plan(measurement,preset,field),shared=R.plan(measurement,preset,C.normalize({...field,separation:true}));
  assert.ok(normal.width>0&&normal.reflections>0);
  assert.equal(shared.width,0);assert.equal(shared.reflections,0);
  for(const k of ['trim','delay','filters'])assert.deepEqual(shared[k],normal[k]);
  const own={...field,separation:true,frontFocus:44,bassAnchor:80,instrumentSpace:69};
  const memory=M.normalize({profiles:[{id:'desk',name:'Desk',prefs:own}],tracks:[{id:'1',effects:own}]});
  assert.equal(memory.profiles[0].prefs.frontFocus,44);
  for(const key of Object.keys(C.separationDefaults))assert.ok(!(key in memory.tracks[0].effects));
  assert.equal(C.normalize(memory.profiles[0].prefs).bassAnchor,80);
  lab.chooseDevice('headphones');lab.set(own);
  const hp=prefs();
  lab.chooseDevice('bluetooth');assert.equal(prefs().separation,false);
  lab.chooseDevice('headphones');assert.deepEqual(prefs(),hp);
  lab.applyPreset('cinema');assert.equal(prefs().separation,true);assert.equal(prefs().frontFocus,44);
  lab.set({separation:false});assert.equal(prefs().bassAnchor,80);
  console.log('[PASS] Opt-in spatial separation, mono and legacy bypass, room correction and per-device recall');
}

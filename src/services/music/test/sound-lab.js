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

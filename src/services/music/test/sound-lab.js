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
for(const id of Object.keys(C.presets)) {
 const preset=C.preset(id);assert.deepEqual(Object.keys(preset),C.effectKeys);
 const merged=C.normalize({...C.defaults,device:'laptop',left:[2,0,0,0,0,0],...preset});
 assert.equal(merged.device,'laptop');assert.equal(merged.left[0],2);
 for(const key of C.effectKeys)assert.equal(merged[key],preset[key]);
}
const root=path.resolve(__dirname,'../../../..');
for(const file of ['src/main.js','src/preload.js','src/renderer.js','src/sound-lab.js'])assert(!/audioAI|audio-ai|AudioSR|Demucs|SoundLab\?\.visualPaused/.test(fs.readFileSync(path.join(root,file),'utf8')),'Removed AI capability in '+file);
for(const file of ['audio-ai-service.js','audio-ai-worker.py','audio-ai-setup.js'])assert(!fs.existsSync(path.join(root,'src',file)));
console.log('[PASS] Sound parameter migration and bounds, front/rear geometry, eight independent presets, correlation and retired AI capability removal');

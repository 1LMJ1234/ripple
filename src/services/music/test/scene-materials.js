'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const materials = require('../../../scene-materials.js');
const StageCatalog = require('../../../stage-catalog.js');
const root = path.resolve(__dirname, '../../..');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root,'scene-catalog.js'),'utf8'), sandbox);
const registry = require('../../../scene-registry').build(sandbox.window.ExpansionCatalog.items);
const active = registry.map(item => item.id);
assert.deepEqual(Object.keys(materials.profiles).sort(), active.sort(), 'every active scene has an explicit material');
assert.equal(active.length,38);
const renderer=fs.readFileSync(path.join(root,'renderer.js'),'utf8');
const labels=renderer.slice(renderer.indexOf('const SCENE_LABELS = '),renderer.indexOf('const PLATFORM_LABELS'));
const catalog={window:{SceneRegistry:{labels:Object.fromEntries(registry.map(item=>[item.id,item.name]))}}};
vm.runInNewContext(labels+'\nthis.ids=Object.keys(SCENE_LABELS);',catalog);
assert.deepEqual([...catalog.ids].sort(),active.sort(),'renderer and public scene menu agree');
for(const [retired,replacement] of Object.entries(sandbox.window.ExpansionCatalog.retiredScenes)) {
  assert.ok(!active.includes(retired)&&active.includes(replacement));
  assert.equal(sandbox.window.ExpansionCatalog.migrate({scene:retired}).scene,replacement);
}
for(const id of active){
  const p = materials.profile(id), l = p.light;
  assert.ok(p.roughness>0&&p.roughness<1&&p.metal>=0&&p.metal<=1);
  const toward=materials.lighting(id,l), away=materials.lighting(id,l.map(v=>-v));
  assert.ok(toward.diffuse>away.diffuse,'shading must follow the surface normal');
  const grazing=materials.lighting(id,[1,0,.001]), front=materials.lighting(id,[0,0,1]);
  assert.ok(grazing.fresnel>front.fresnel,'grazing reflection grows toward the rim');
  for(const n of [[0,0,0],[1,2,3],[-3,1,0],[0,-1,0]])
    assert.ok(Object.values(materials.lighting(id,n)).every(Number.isFinite),'shading stays finite for valid degenerate geometry');
}
assert.ok(materials.profile('silk').roughness>materials.profile('argent').roughness);
const placements = new Set();
for (const id of active) {
  const rig = materials.rig(id);
  assert.ok(rig.x>0 && rig.x<1 && rig.y>0 && rig.y<1 && rig.shadow>0 && rig.shadow<1, id);
  assert.ok(Math.abs(Math.hypot(...rig.direction)-1)<1e-8, id);
  assert.notDeepEqual(rig.keyRGB,rig.bounceRGB,id);
  const angle=rig.angle*Math.PI/180;
  assert.ok(rig.angle>=0&&rig.angle<360,id);
  assert.ok(Math.sin(angle)*(.5-rig.x)-Math.cos(angle)*(.5-rig.y)>0,id+' face shades away from its light');
  placements.add(`${rig.x}:${rig.y}`);
}
assert.equal(placements.size,active.length,'the source occupies a deliberate position in every world');
const classic='hanabi pixelport giltwood murmuration chronograph marquee lyric_book lyric_paper bound_book city_lights fogged_car rain_platform neon_alley folio_contact folio_arcade folio_cut folio_still folio_glow folio_steps folio_press folio_rail folio_voice folio_scatter folio_ensemble folio_loop folio_clock folio_paint folio_frames prism halo letterpress pv aurora spotlight duet wave scatter stairs dial kinetic orbit ribbon horizon dusk poem cinema panorama constellation chat'.split(' ');
const added=['longtake','arena_live','glass_type','movable_type','darkroom','facade','piano_action','tide_reef','signal_valley','silk_veil'];
assert.deepEqual(StageCatalog.stages.map(s=>s.id).sort(),classic.concat(added).sort());
for (const {id,group} of StageCatalog.stages) assert.ok(materials.stageRig(id,group),id);
assert.equal(new Set(added.map(id=>JSON.stringify(materials.stageRig(id)))).size,added.length);
const sun=materials.stageRig('signal_valley'),moon=materials.stageRig('tide_reef');
assert.ok(Math.abs(sun.x-(.348*1.05-.025))<.002&&sun.shadowOffset[0]>0);
assert.ok(Math.abs(moon.x-.713)<.002&&moon.shadowOffset[0]<0);
assert.ok(Math.abs(moon.y-(.182*1.02-.01))<.002);
assert.notDeepEqual(materials.stageRig('lyric_book'),materials.stageRig('lyric_paper'));
assert.notDeepEqual(materials.rig('rain_platform'),materials.rig('neon_alley'));
assert.ok(materials.rig('rain_platform').shadowOffset[0]>0);
assert.ok(materials.rig('neon_alley').shadowOffset[0]<0);
assert.equal(materials.profile('abyss'),null);
assert.throws(()=>materials.lighting('missing',[0,0,1]));
assert.deepEqual(materials.inspect(),{plates:0,bytes:0,limit:3});
console.log('[PASS] every active scene and stage resolves lighting with directional normals and a separate bounce color');

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const DeepScenes = require('../../../deep-scenes');
const { CyberVoxelRenderer, cubeGeometry, visibleCellIndices } = require('../../../cyber-gl');
const sourceRoot = path.resolve(__dirname, '../../..');
const fakeWindow = { addEventListener() {} };
const sandbox = { window: fakeWindow, document: { addEventListener() {} }, Float32Array, Uint16Array, Map, Math, Number };
vm.runInNewContext(fs.readFileSync(path.join(sourceRoot, 'titanium-scene.js'), 'utf8'), sandbox);
let count = 0;
const check = (condition, message) => { assert.ok(condition, message); count++; };
function geometry(mesh, uvName = 'uv') {
  check(mesh.positions.length === mesh.normals.length, 'every physical vertex has a normal');
  check(mesh[uvName].length === mesh.positions.length / 3 * 2, 'every vertex has material coordinates');
  check([...mesh.positions, ...mesh.normals, ...mesh[uvName]].every(Number.isFinite), 'all geometry components are finite');
  check(Math.max(...mesh.indices) < mesh.positions.length / 3, 'all triangles index real vertices');
  for (let i = 0; i < mesh.normals.length; i += 3) assert.ok(Math.abs(Math.hypot(...mesh.normals.slice(i, i + 3)) - 1) < .001);
  check(true, 'surface normals have unit length');
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ids = mesh.indices.slice(i, i + 3), p = Array.from(ids, id => mesh.positions.slice(id * 3, id * 3 + 3));
    const a = Array.from(p[1], (v, k) => v - p[0][k]), b = Array.from(p[2], (v, k) => v - p[0][k]);
    const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const n = mesh.normals.slice(ids[0] * 3, ids[0] * 3 + 3);
    assert.ok(cross.reduce((sum, value, k) => sum + value * n[k], 0) > 1e-9, 'every physical triangle faces along its surface normal');
  }
  check(true, 'triangle winding agrees with physical surface normals');
}
function edgeCounts(mesh) {
  const map = new Map(), vertexKey = id => Array.from(mesh.positions.slice(id * 3, id * 3 + 3)).map(v => Math.round(v * 100000)).join(',');
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ids = mesh.indices.slice(i, i + 3);
    for (let j = 0; j < 3; j++) {
      const a = vertexKey(ids[j]), b = vertexKey(ids[(j + 1) % 3]);
      const key = a < b ? `${a}|${b}` : `${b}|${a}`; map.set(key, (map.get(key) || 0) + 1);
    }
  }
  return [...map.values()];
}
for (const q of [0, 1, 2]) {
  const cave = DeepScenes.caveMesh(q); geometry(cave);
  check(DeepScenes.caveMesh(q) === cave, 'cave geometry is shared and cached by quality');
  const edges = edgeCounts(cave);
  check(edges.filter(n => n === 1).length === cave.segments * 2 && edges.every(n => n <= 2), 'cave has only two intentional open mouths, with no internal seam');
  for (let ring = 0; ring < cave.rings; ring++) {
    const first = cave.positions.slice(ring * (cave.segments + 1) * 3, ring * (cave.segments + 1) * 3 + 3);
    const end = cave.positions.slice((ring * (cave.segments + 1) + cave.segments) * 3, (ring * (cave.segments + 1) + cave.segments) * 3 + 3);
    check(first.every((v, i) => Math.abs(v - end[i]) < .00001), 'cave ring closes continuously');
  }
  const blade = fakeWindow.TitaniumScene.bladeMesh(q); geometry(blade, 'uvs');
  check(edgeCounts(blade).every(n => n === 2), 'curved beveled titanium blade is a closed solid with connected end caps');
  check(fakeWindow.TitaniumScene.bladeMesh(q) === blade, 'all blade instances share static geometry');
}
const prism = DeepScenes.prismMesh(); geometry(prism);
check(edgeCounts(prism).every(n => n === 2), 'refractive blocks have physical thickness and no open joints');
const prismCenter = [0, 1, 2].map(k => prism.corners.reduce((n, p) => n + p[k], 0) / prism.corners.length);
for (const ids of prism.faces) {
  const ps = ids.map(id => prism.corners[id]), a = ps[1].map((v, k) => v - ps[0][k]), b = ps[2].map((v, k) => v - ps[0][k]);
  const normal = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const center = [0, 1, 2].map(k => ps.reduce((n, p) => n + p[k], 0) / ps.length - prismCenter[k]);
  check(normal.reduce((sum, v, k) => sum + v * center[k], 0) > .01,
    'each optical face normal points outside the physical volume, including both end caps');
}
check(prism.faces.length === 7 && prism.faces[0].length === 5, 'optical solid has distinct angled crown facets and a pentagonal silhouette');
const highLayout = DeepScenes.refractionLayout(2), highIds = new Set(highLayout.map(p => p.id));
for (const q of [0, 1, 2]) {
  const layout = DeepScenes.refractionLayout(q);
  check(layout.length === [5, 7, 9][q] && new Set(layout.map(p => p.id)).size === layout.length, 'courtyard quality retains stable, unique optical members');
  check(layout.every(p => highIds.has(p.id) && p.height === highLayout.find(h => h.id === p.id).height), 'quality changes retain each member pose and height');
  check(new Set(layout.map(p => p.height)).size >= 5 && Math.max(...layout.map(p => p.z)) - Math.min(...layout.map(p => p.z)) > 1,
    'courtyard has varied heights and depth rather than a repeated planar row');
  for (const pose of layout) for (const fold of [0, .2, 1, 1.8]) {
    const vertices = prism.corners.map(v => DeepScenes.opticalVertex(v, pose, pose.angle * (.55 + .45 * fold), 1));
    check(vertices.every(v => v.every(Number.isFinite)), 'extreme optical fold preserves finite thick geometry');
    check([0, 1, 5, 6].every(id => Math.abs(vertices[id][1] - .88) < 1e-9), 'each optical solid remains in contact with the flat courtyard plinth');
    const projected = vertices.map(DeepScenes.opticalProjection);
    check(Math.max(...projected.map(v => v[0])) < 2.25 && Math.min(...projected.map(v => v[0])) > -2.25,
      'oblique courtyard projections remain within the reserved scene bounds');
  }
}
const opticalSource = fs.readFileSync(path.join(sourceRoot, 'deep-scenes.js'), 'utf8');
check(opticalSource.includes('const vec4 poses[9]') && opticalSource.includes('projectOptical(vec3 p)'), 'GPU compiles the shared courtyard poses and oblique projection without extra instance buffers');
const cube = cubeGeometry(); geometry(cube, 'uvs');
check(edgeCounts(cube).every(n => n === 2), 'cyber column bevel is a closed solid');
for (const grid of [64, 80, 120, 180, 240]) {
  const cells = visibleCellIndices(grid);
  check(cells.length > grid * grid * .7 && cells.length < grid * grid * .8, 'cyber field retains a dense complete circular terrain');
  check(new Set(cells).size === cells.length && cells.every(v => v >= 0 && v < grid * grid), 'visible cells retain unique original stable identities');
}
function cyber() {
  const canvas = { width: 400, height: 300, style: {}, getContext: () => null, addEventListener() {}, removeEventListener() {} };
  const c = new CyberVoxelRenderer(canvas);
  const gl = { isContextLost: () => false };
  for (const method of ['bindBuffer', 'bufferData', 'uniform1f', 'uniform3fv', 'uniform4f', 'uniform4fv', 'uniform1i', 'uniformMatrix4fv',
    'clearColor', 'clear', 'useProgram', 'bindVertexArray', 'drawElementsInstanced']) gl[method] = () => {};
  c.gl = gl; c.ready = true;
  return c;
}
const base = { gridSize: 64, audioIntensity: 1, responseRange: 1, cellFill: .8, energy: 0, idleWave: 1, ripples: new Float32Array(24),
  colors: { base1: [0, 0, 0], base2: [0, 0, 0], coolCore: [0, 0, 0], coolEdge: [0, 0, 0], warmCore: [0, 0, 0], warmEdge: [0, 0, 0], ripple: [0, 0, 0], peak: [0, 0, 0] } };
for (const band of [0, 3, 7]) {
  const results = [];
  for (const fps of [25, 30, 45, 60]) {
    const c = cyber(), bands = new Float32Array(8); bands[band] = 1;
    for (let i = 0; i <= fps; i++) c.render({ ...base, time: i / fps, bands });
    const end = c.inspect();
    check(Math.abs(end.time - 1) < .000001 && end.envelopes[band] > .999, 'cyber motion and attack integrate one real second at every frame cap');
    check(end.envelopes.every((v, i) => i === band || v === 0), 'single frequency input cannot energize other envelopes');
    results.push(end.envelopes[band]);
    c.suspend(); c.render({ ...base, time: 1000, bands });
    check(Math.abs(c.inspect().time - 1) < .000001, 'cyber resume discards hidden elapsed time');
    c.render({ ...base, time: 1000.04, bands: new Float32Array(8) });
    check(c.inspect().envelopes[band] > 0 && c.inspect().envelopes[band] < end.envelopes[band], 'frequency release decays independently after silence');
  }
  check(Math.max(...results) - Math.min(...results) < .000001, 'attack envelopes are invariant across 25/30/45/60 FPS');
}
check(DeepScenes.ratio({ tuneScene: () => 900 }, 'depth') === 2 && DeepScenes.ratio({}, 'depth') === 1, 'parameter bounds and defaults survive malformed settings');
console.log(`DEEP_SCENES_CHECK OK assertions=${count}`);

let depth = 0, operations = 0;
const finiteDraw = (...values) => {
  operations++;
  for (const value of values) if (typeof value === 'number') assert.ok(Number.isFinite(value), 'Canvas projection coordinates remain finite');
};
const pen = new Proxy({
  save() { depth++; }, restore() { depth--; },
  createLinearGradient(...values) { finiteDraw(...values); return { addColorStop: finiteDraw }; },
  createRadialGradient(...values) { finiteDraw(...values); return { addColorStop: finiteDraw }; }
}, { get(target, key) { return key in target ? target[key] : finiteDraw; } });
global.document = { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) };
for (const scene of ['abyss', 'refraction']) for (const quality of [0, 1, 2]) for (const extreme of [.2, 1.8]) {
  DeepScenes.reset(scene); operations = 0;
  const p = { scene, quality, intensity: 1, now: 0, width: 1180, height: 780, forceCanvas: true,
    low: 1, mid: 1, high: 1, bursts: [{ scene, x: 680, y: 320, born: 20 }],
    tuneScene: () => extreme, tuneParticle: () => extreme };
  for (let frame = 0; frame <= 60; frame++) { p.now = frame / 60; DeepScenes.render(pen, p); DeepScenes.renderParticles(pen, p); }
  const snapshot = DeepScenes.inspect().scenes.find(s => s.scene === scene);
  assert.ok(snapshot.finiteParticles && snapshot.particles === 96 && snapshot.visibleParticles > 0);
  assert.equal(depth, 0, 'fallback rendering restores every Canvas save');
  assert.ok(operations > 100 && operations < 6000 * 61,
    `${scene} quality ${quality}: ${operations} operations in 61 frames stays below the bounded geometry/particle budget`);
  const before = snapshot.time; DeepScenes.suspend(); p.now = 400; DeepScenes.render(pen, p);
  assert.equal(DeepScenes.inspect().scenes.find(s => s.scene === scene).time, before, 'Deep fallback does not catch up hidden elapsed time');
}
DeepScenes.destroy(); delete global.document;
assert.equal(DeepScenes.inspect().scenes.length, 0); assert.equal(DeepScenes.inspect().meshes, 0); assert.equal(DeepScenes.inspect().textures, 0);
console.log('[PASS] both complete Deep Canvas fallbacks render finite bounded geometry, physical particles, local interactions and extreme parameter values at every quality');


{
  const hall=require('../../../sanctum');
  let previous=0;
  for(const level of [0,1,2]){
    const pieces=[];
    hall.build((...p)=>pieces.push(p),level);
    assert(pieces.length>previous&&pieces.length<750);
    previous=pieces.length;
    for(const p of pieces){
      assert(p.every(Number.isFinite));
      assert(p.slice(3,6).every(n=>n>0));
    }
    const floor=pieces.find(p=>p[6]===hall.materials.floor);
    assert(Math.abs(floor[1]+floor[4]/2-hall.floorY)<1e-6);
    const shafts=pieces.filter(p=>p[6]===hall.materials.shaft);
    assert.equal(shafts.length,18);
    for(const p of shafts)assert(shafts.some(q=>q[2]===p[2]&&p[0]===-q[0]));
    const eye=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,3,-2,1,1]);
    const reflected=hall.mirrorView(eye);
    assert(Math.abs(reflected[5]*hall.floorY+reflected[13]-(eye[5]*hall.floorY+eye[13]))<1e-5);
    assert.equal(reflected[5],-1);
    assert.equal(eye[5],1);
  }
  const field=cyber();
  assert.equal(field.pointOnField(.5,.5),null);
  for(const azimuth of [110,154,240,320])for(const elevation of [15,26,60]){
    field.render({...base,azimuth,elevation,distance:87,time:1.2});
    const {view,projection}=field.camera;
    for(const u of [.381,.49,.599]){
      const v=.517,pt=field.pointOnField(u,v);
      const pos=i=>pt.x*view[i]+2.2*view[i+4]+pt.z*view[i+8]+view[i+12];
      assert(Math.abs(.5-.5*projection[0]*pos(0)/pos(2)-u)<1e-5);
      assert(Math.abs(.539+.5*projection[5]*pos(1)/pos(2)-v)<1e-5);
    }
    const outside=field.pointOnField(.01,.01);
    assert(Math.hypot(outside.x,outside.z)<=72.0001);
  }
  console.log('[PASS] vaulted hall contacts, mirrored plane and voxel camera projection');
}

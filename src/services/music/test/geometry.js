'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../..');

function particleClock() {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'particle-motion.js'), 'utf8'), sandbox);
  return sandbox.window.ParticleMotion;
}
for (const mode of ['storm', 'wind', 'embers', 'bubbles', 'comets', 'snow']) {
  const motion = particleClock();
  const options = { speed: 1, low: .3, mid: .4 };
  motion.advance(mode, 3600000, options);
  for (let frame = 1; frame <= 60; frame++) motion.advance(mode, 3600000 + frame * 1000 / 60, options);
  const previousTravel = motion.advance(mode, 3601000, options).travel;
  const changed = motion.advance(mode, 3601000, { speed: 2.5, low: 1, mid: 1 });
  assert.equal(changed.travel, previousTravel, 'speed/energy changes cannot rewrite the past trajectory');
  const after = motion.advance(mode, 3601016, { speed: 2.5, low: 1, mid: 1 });
  assert.ok(after.travel > previousTravel && after.travel - previousTravel < 400);
  const pausedTravel = after.travel;
  motion.advance(mode, 3605000, { ...options, reduced: true });
  const comfortTravel = motion.advance(mode, 3606000, { ...options, reduced: true }).travel;
  assert.ok(comfortTravel > pausedTravel && comfortTravel - pausedTravel < 100, 'comfort keeps small continuous environmental motion');
  motion.suspend();
  const hiddenTravel = motion.advance(mode, 7200000, options).travel;
  assert.equal(hiddenTravel, comfortTravel, 'resume must discard hidden elapsed time');
  const resumed = motion.advance(mode, 7200000, options);
  assert.ok(resumed.travel - comfortTravel <= 50 * resumed.rate + 1e-8, 'hidden time must not be replayed');
  const results = [25, 60].map(fps => {
    const clock = particleClock(); clock.advance(mode, 0, options);
    for (let frame = 1; frame <= fps; frame++) clock.advance(mode, frame * 1000 / fps, options);
    return clock.advance(mode, 1000, options).travel;
  });
  assert.ok(Math.abs(results[0] - results[1]) / results[1] < .01, 'travel must remain consistent at supported frame caps');
}
console.log('[PASS] six particle motions preserve position across speed/audio changes, frame caps and suspension');

const transitionSandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'scene-transitions.js'), 'utf8'), transitionSandbox);
const transitions = transitionSandbox.window.SceneTransitions;
const animationLog = [];
const animatedSurface = () => ({ animate(frames, timing) {
  assert.ok(frames.every(frame => Object.keys(frame).every(key => key === 'opacity')));
  assert.ok(timing.duration <= 360);
  const animation = { frames, progress: 0, cancelled: false,
    effect: { getComputedTiming: () => ({ progress: animation.progress }) },
    cancel() { this.cancelled = true; } };
  animationLog.push(animation);
  return animation;
} });
const firstSurface = animatedSurface(), secondSurface = animatedSurface();
transitions.start([firstSurface, firstSurface], 'scene');
assert.equal(transitions.status().active, 1);
const firstAnimation = animationLog.at(-1), staleFinish = firstAnimation.onfinish;
firstAnimation.progress = .5;
transitions.start([firstSurface, secondSurface], 'scene');
assert.ok(firstAnimation.cancelled);
assert.equal(animationLog.at(-2).frames[0].opacity, .94);
staleFinish();
assert.equal(transitions.status().active, 2, 'stale callbacks must not clear newer animations');
for (const animation of animationLog.slice(-2)) animation.onfinish();
assert.equal(transitions.status().active, 0);
assert.equal(transitions.status().mode, '');
transitions.start([firstSurface], 'atmosphere');
transitions.start([firstSurface], 'scene', false);
assert.ok(animationLog.at(-1).cancelled);
assert.equal(transitions.status().active, 0);
transitions.cancel();
console.log('[PASS] visual transitions preserve opacity continuity, cancel stale work and respect disabled motion');

function extract(file, start, end, name) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const context = {};
  vm.runInNewContext(source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start))) + `\nthis.result = ${name};`, context);
  return context.result;
}

function validateMesh(mesh) {
  assert.equal(mesh.positions.length, mesh.normals.length);
  assert.equal(mesh.indices.length % 3, 0);
  for (const value of [...mesh.positions, ...mesh.normals]) assert.ok(Number.isFinite(value));
  for (let i = 0; i < mesh.normals.length; i += 3) {
    assert.ok(Math.abs(Math.hypot(...mesh.normals.slice(i, i + 3)) - 1) < 1e-5);
  }
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = Array.from(mesh.indices.slice(i, i + 3), index => {
      assert.ok(index * 3 < mesh.positions.length);
      return Array.from(mesh.positions.slice(index * 3, index * 3 + 3));
    });
    const u = b.map((v, j) => v - a[j]);
    const v = c.map((x, j) => x - a[j]);
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const normal = mesh.normals.slice(mesh.indices[i] * 3, mesh.indices[i] * 3 + 3);
    assert.ok(cross.reduce((sum, value, j) => sum + value * normal[j], 0) > 1e-10, `degenerate or reversed triangle ${i / 3}`);
  }
}

const rounded = extract('monolith-gl.js', '  function roundedBoxGeometry(', '  function clamp(', 'roundedBoxGeometry');
for (const quality of [0, 1, 2]) validateMesh(rounded(.065, quality));
console.log('[PASS] all architectural quality meshes have finite unit normals, valid indices and outward triangles');
const cube = extract('cyber-gl.js', '  function cubeGeometry()', '  class CyberVoxelRenderer', 'cubeGeometry');
const voxel = cube();
validateMesh(voxel);
assert.equal(voxel.indices.length, 60);
assert.equal(voxel.uvs.length, voxel.positions.length / 3 * 2);
assert.ok(Array.from(voxel.normals).some(value => value > .6 && value < .8));
console.log('[PASS] voxel bevel has diagonal surface normals within the ten-quad budget');

const trace = extract('renderer.js', 'function traceSceneCurve(', 'function drawLightSea(', 'traceSceneCurve');
const calls = [];
const pen = Object.fromEntries(['moveTo', 'lineTo', 'quadraticCurveTo', 'closePath'].map(name => [name, (...args) => calls.push([name, ...args])]));
trace(pen, []);
assert.equal(calls.length, 0);
trace(pen, [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }], true);
assert.equal(calls.filter(c => c[0] === 'quadraticCurveTo').length, 4);
assert.equal(calls.at(-1)[0], 'closePath');
for (const call of calls) for (const value of call.slice(1)) assert.ok(value >= 0 && value <= 2);
calls.length = 0;
trace(pen, [{ x: 0, y: 0 }, { x: 1, y: 1 }, null, { x: 4, y: 4 }, { x: 5, y: 5 }], true);
assert.equal(calls.filter(c => c[0] === 'moveTo').length, 2);
assert.equal(calls.filter(c => c[0] === 'closePath').length, 0);
console.log('[PASS] reconstructed contours close continuously and never bridge clipped projection gaps');

const cells = extract('cyber-gl.js', '  function visibleCellIndices(', '  class CyberVoxelRenderer', 'visibleCellIndices');
for (const grid of [64, 160, 240]) {
  const visible = new Set(cells(grid));
  assert.ok(visible.size < grid * grid * .8);
  for (let id = 0; id < grid * grid; id += 1) {
    const x = (id % grid - (grid - 1) / 2) * 168 / grid;
    const z = (Math.floor(id / grid) - (grid - 1) / 2) * 168 / grid;
    if (Math.hypot(x, z) <= 82.35) assert.ok(visible.has(id), 'visible silhouette cell omitted');
    if (visible.has(id)) {
      assert.ok(Math.hypot(x, z) <= 83);
      assert.ok(visible.has(grid * grid - 1 - id), 'disc must remain symmetric');
    }
  }
}
console.log('[PASS] compact disc preserves every potentially visible cell and original symmetric IDs');

const advance = extract('renderer.js', 'function advanceSceneFrame(', 'function drawCyberGpu(', 'advanceSceneFrame');
for (const refresh of [60, 120, 144]) {
  for (const cap of [25, 30, 45]) {
    const clock = { next: 0, fps: 0, last: 0 };
    let frames = 0;
    for (let i = 0; i < refresh * 4; i += 1) if (advance(clock, 1000 + i * 1000 / refresh, cap)) frames++;
    assert.ok(Math.abs(frames - cap * 4) <= 1, `${refresh} Hz / ${cap} FPS: ${frames}`);
    assert.equal(advance(clock, 50000, cap), true);
    assert.equal(advance(clock, 100, cap), true);
    assert.equal(advance(clock, 101, cap === 25 ? 45 : 25), true);
  }
}
console.log('[PASS] scene deadlines preserve 25/30/45 FPS on 60/120/144 Hz and recover after clock changes');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'cyber-gl.js'), 'utf8'), sandbox);
const renderer = Object.create(sandbox.window.CyberVoxelRenderer.prototype);
const deleted = [];
const removed = [];
Object.assign(renderer, {
  gl: { isContextLost: () => false, deleteBuffer: b => deleted.push(b), deleteVertexArray: v => deleted.push(v), deleteProgram: p => deleted.push(p) },
  buffers: ['position', 'normal', 'uv', 'indices', 'cells'], vao: 'vao', program: 'program', ready: true,
  canvas: { removeEventListener: name => removed.push(name) }
});
renderer.destroy();
renderer.destroy();
assert.equal(deleted.length, 7);
assert.equal(new Set(deleted).size, 7);
assert.equal(removed.length, 2);
assert.equal(renderer.ready, false);
console.log('[PASS] GPU cleanup is idempotent and releases every owned buffer/program/listener');

const atelierSandbox = { window: {} };
atelierSandbox.window.SceneMaterials = require('../../../scene-materials.js');
vm.runInNewContext(fs.readFileSync(path.join(root, 'atelier-scenes.js'), 'utf8'), atelierSandbox);
const atelier = atelierSandbox.window.AtelierScenes;
for (const fps of [25, 30, 60, 144]) {
  const key = `clock-${fps}`;
  atelier.timeFor(key, 0);
  for (let i = 1; i <= fps; i++) atelier.timeFor(key, i * 1000 / fps);
  assert.ok(Math.abs(atelier.timeFor(key, 1000) - 1) < 1e-8);
  const paused = atelier.timeFor(key, 1000);
  assert.equal(atelier.timeFor(key, 1020, 0), paused);
  assert.ok(Math.abs(atelier.timeFor(key, 1040, 1, true) - (paused + .0036)) < 1e-8);
  assert.ok(Math.abs(atelier.timeFor(key, 1060, 3) - 1.0636) < 1e-8);
  assert.ok(Math.abs(atelier.timeFor(key, 50000) - 1.1136) < 1e-8);
}
console.log('[PASS] atelier motion is frame-rate independent, retains comfort movement and bounds resume deltas');

let operations = 0, depth = 0;
const finite = (...values) => {
  operations++;
  for (const value of values) if (typeof value === 'number') assert.ok(Number.isFinite(value));
};
const gradient = (...values) => { finite(...values); return { addColorStop: finite }; };
const canvasPen = Object.fromEntries(['beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'fillRect', 'arc', 'ellipse'].map(name => [name, finite]));
Object.assign(canvasPen, { save: () => depth++, restore: () => depth--,
  createLinearGradient: gradient, createRadialGradient: gradient });
for (const scene of ['orrery', 'singularity', 'argent']) for (const quality of [0, 1, 2]) {
  for (const detail of [.6, 1.4]) for (const reduced of [false, true]) {
    operations = 0;
    atelier.render(canvasPen, scene, { now: 2000, width: 1180, height: 780, quality, detail,
      intensity: 1, glow: 1.6, pace: 1.6, low: 1, mid: 1, high: 1, reduced,
      bursts: [{ scene, x: 450, y: 250, born: 1900 }] });
    assert.equal(depth, 0);
    assert.ok(operations > 100 && operations < 12000, `${scene}: ${operations} canvas operations`);
  }
}
console.log('[PASS] three atelier scenes render finite bounded geometry at all qualities and restore canvas state');

vm.runInNewContext(fs.readFileSync(path.join(root, 'optical-scenes.js'), 'utf8'), atelierSandbox);
const optical = atelierSandbox.window.OpticalScenes;
for (const [segments, sides] of [[64, 8], [128, 20], [240, 28]]) {
  const mesh = optical.meshFor(segments, sides);
  assert.equal(mesh.vertices.length, segments * sides);
  assert.equal(mesh.faces.length, segments * sides);
  assert.equal(optical.meshFor(segments, sides), mesh, 'topology should be reused');
  for (const vertex of mesh.vertices) {
    assert.ok(Math.abs(Math.hypot(...vertex.normal) - 1) < 1e-7);
    vertex.center.forEach(value => assert.ok(Number.isFinite(value)));
  }
  for (const face of mesh.faces) for (const id of face.ids) assert.ok(id >= 0 && id < mesh.vertices.length);
}
for (const scene of ['iridescence', 'magnetar']) for (const quality of [0, 1, 2]) {
  for (const detail of [.6, 1.4]) {
    operations = 0;
    optical.render(canvasPen, scene, { now: 2000, width: 1180, height: 780, quality, detail,
      intensity: 1, glow: 1.6, pace: 1, low: .8, high: .9, reduced: false,
      bursts: [{ scene, x: 450, y: 250, born: 1900 }] });
    assert.equal(depth, 0); assert.ok(operations > 100 && operations < 26000, `${scene}: ${operations}`);
  }
}
console.log('[PASS] optical topology is cached, finite, unit-normal and closed-indexed; Canvas fallback is bounded');

const knotBounds = optical.knotViewport(684, 335, 183);
assert.ok(knotBounds.size < 780 && knotBounds.size > 550);
for (const angle of [0, .7, 1.4, 2.3, Math.PI, 4.1, 5.2, 6.1]) {
  const mesh = optical.meshFor(128, 20);
  for (const vertex of mesh.vertices) {
    const local = vertex.center.map((v, i) => v + vertex.normal[i] * .144);
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const xx = local[0] * cosine + local[2] * sine;
    const zz = local[2] * cosine - local[0] * sine;
    const y = local[1] * .92 - zz * .392, z = local[1] * .392 + zz * .92;
    const perspective = 4.5 / (4.5 + z);
    const x = 684 + xx * 183 * perspective, yy = 335 + y * 183 * perspective;
    assert.ok(x > knotBounds.left + 1 && x < knotBounds.left + knotBounds.size - 1);
    assert.ok(yy > knotBounds.top + 1 && yy < knotBounds.top + knotBounds.size - 1);
  }
}
const field = optical.fieldFor(34, 56);
assert.equal(optical.fieldFor(34, 56), field);
assert.equal(field.samples.length, 57);
assert.equal(field.strands.length, 34);
for (const strand of field.strands) assert.equal(strand.points.length, 57);
console.log('[PASS] compact GPU viewport retains every model vertex and magnetic-field samples are reused');

let spriteAllocations = 0, imagesDrawn = 0, gradientCount = 0;
canvasPen.drawImage = (...args) => { imagesDrawn++; finite(...args); };
const spritePen = { ...canvasPen, createRadialGradient: (...args) => { gradientCount++; return gradient(...args); },
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: data => { spritePen.pixels = data.data; } };
atelierSandbox.document = { createElement: () => { spriteAllocations++; return { getContext: () => spritePen }; } };
vm.runInNewContext(fs.readFileSync(path.join(root, 'optical-particles.js'), 'utf8'), atelierSandbox);
const optics = atelierSandbox.window.OpticalParticles;
const particleParams = { now: 1000, width: 1180, height: 780, quality: 2, intensity: 1, density: 1.8, visualDensity: 1.5, size: 1.8, speed: 1, reduced: false };
for (const mode of ['bio', 'ions', 'lens']) {
  optics.render(canvasPen, mode, particleParams);
  const allocations = spriteAllocations, gradients = gradientCount;
  imagesDrawn = 0;
  optics.render(canvasPen, mode, { ...particleParams, now: 1040 });
  assert.equal(spriteAllocations, allocations); assert.equal(gradientCount, gradients);
  assert.ok(imagesDrawn > 0 && imagesDrawn <= 180); assert.equal(depth, 0);
}
const seed = { x: .5, y: 0, z: .7, phase: 0, drift: 1 };
assert.equal(optics.sample(seed, 0, 'bio').alpha, 0);
for (let t = 0; t < 120; t += .25) {
  const point = optics.sample(seed, t, 'ions');
  assert.ok(point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1 && point.alpha >= 0 && point.alpha <= 1);
}
const fog = optics.fogTexture(), pixels = spritePen.pixels;
assert.equal(optics.fogTexture(), fog);
assert.ok(new Set(pixels.filter((_, i) => i % 4 === 3)).size > 60, 'fog needs continuous density, not a flat fill');
for (let x = 0; x < 192; x++) { assert.equal(pixels[x * 4 + 3], 0); assert.equal(pixels[((95 * 192) + x) * 4 + 3], 0); }
for (const mode of ['mist', 'haze']) {
  optics.renderMist(canvasPen, mode, { ...particleParams, flow: 1.2, depth: 1.8 });
  assert.equal(depth, 0);
}
console.log('[PASS] particle sprites and fog reuse cached textures; lifecycles fade at boundaries and densities are bounded');

// At a frozen animation time, density must only change visibility, not
// reassign surviving particle positions to different seeds.
let particleDraws = [];
canvasPen.drawImage = (_sprite, x, y, w, h) => particleDraws.push({ x, y, w, h, alpha: canvasPen.globalAlpha });
const stableParams = { ...particleParams, now: 3000, speed: 0, density: 1, visualDensity: 1, quality: 0 };
optics.render(canvasPen, 'bio', stableParams);
const beforeDensityChange = particleDraws;
particleDraws = [];
optics.render(canvasPen, 'bio', { ...stableParams, now: 3033, quality: 2, density: 2 });
for (let i = 0; i < 30; i++) {
  for (const key of ['x', 'y', 'w', 'h']) assert.equal(particleDraws[i][key], beforeDensityChange[i][key]);
}
const beforeFade = particleDraws;
particleDraws = [];
optics.render(canvasPen, 'bio', { ...stableParams, now: 3066, density: 0 });
assert.equal(particleDraws.length, beforeFade.length, 'density reduction must fade rather than remove particles in one frame');
assert.ok(particleDraws.some((point, i) => point.alpha > 0 && point.alpha < beforeFade[i].alpha));
for (let frame = 1; frame <= 40; frame++) {
  particleDraws = [];
  optics.render(canvasPen, 'bio', { ...stableParams, now: 3066 + frame * 33, density: 0 });
}
assert.equal(particleDraws.length, 0, 'invisible particles should stop drawing after the fade');
console.log('[PASS] particle identity survives density/quality changes; removal fades and stops drawing');

const knotGpu = Object.create(optical.KnotGpu.prototype), gpuDeletes = [], gpuListeners = [];
Object.assign(knotGpu, { gl: { isContextLost: () => false, deleteBuffer: x => gpuDeletes.push(x), deleteProgram: x => gpuDeletes.push(x), deleteVertexArray: x => gpuDeletes.push(x) },
  buffers: ['centers', 'normals', 'indices'], program: 'shader', vao: 'array',
  canvas: { removeEventListener: name => gpuListeners.push(name) } });
knotGpu.destroy(); knotGpu.destroy();
assert.equal(gpuDeletes.length, 5); assert.equal(new Set(gpuDeletes).size, 5); assert.equal(knotGpu.ready, false);
console.log('[PASS] optical GPU cleanup releases geometry and shader resources exactly once');

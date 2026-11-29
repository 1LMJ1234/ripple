'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = path.resolve(__dirname, '../../..');
let drawCalls = 0;
const numeric = args => {
  for (const value of args) if (typeof value === 'number') assert.ok(Number.isFinite(value), 'projected geometry must stay finite');
};
class Path {
  moveTo(...args) { numeric(args); } lineTo(...args) { numeric(args); }
  bezierCurveTo(...args) { numeric(args); } quadraticCurveTo(...args) { numeric(args); }
  closePath() {}
}
function pen() {
  const gradient = { addColorStop(position) { assert.ok(position >= 0 && position <= 1); } };
  return new Proxy({
    createLinearGradient(...args) { numeric(args); return gradient; },
    createRadialGradient(...args) { numeric(args); return gradient; },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; }
  }, { get(target, key) {
    if (key in target) return target[key];
    return (...args) => { numeric(args); drawCalls++; };
  } });
}
const canvas = () => ({ width: 1, height: 1, style: {}, classList: { toggle() {} },
  getContext(kind) { return kind === '2d' ? pen() : null; }, addEventListener() {}, removeEventListener() {} });
const sandbox = { window: { addEventListener() {}, SceneMaterials: require('../../../scene-materials.js') }, document: { createElement: canvas, addEventListener() {} }, Path2D: Path };
vm.runInNewContext(fs.readFileSync(path.join(src, 'landscape-scenes.js'), 'utf8'), sandbox);
const scenes = sandbox.window.LandscapeScenes;
const input = (scene, now = 0, extra = {}) => ({ scene, now, width: 1180, height: 780, intensity: 1,
  quality: 1, pace: .7, low: 0, mid: 0, high: 0, bursts: [], density: 1, speed: 1, size: 1, ...extra });
for (const scene of scenes.scenes) {
  for (const band of ['low', 'mid', 'high']) {
    scenes.destroy(); const p = input(scene); scenes.render(pen(), p);
    p[band] = 1;
    for (let frame = 1; frame <= 120; frame++) { p.now = frame / 60; scenes.render(pen(), p); }
    const env = scenes.inspect(scene).envelopes;
    const index = ['low', 'mid', 'high'].indexOf(band);
    assert.ok(env[index] > .99, `${scene}: isolated ${band} reaches its own envelope`);
    assert.ok(env.every((value, i) => i === index || value === 0), 'isolated input must not contaminate other envelopes');
    p.low = p.mid = p.high = 0;
    for (let frame = 1; frame <= 480; frame++) { p.now = 2 + frame / 60; scenes.render(pen(), p); }
    assert.ok(scenes.inspect(scene).envelopes.every(x => x < .001), 'release returns smoothly to ambient state');
  }
  const clocks = [];
  for (const fps of [25, 30, 45, 60]) {
    scenes.destroy(); const p = input(scene); scenes.render(pen(), p);
    for (let f = 1; f <= fps * 3; f++) { p.now = f / fps; scenes.render(pen(), p); }
    const before = scenes.inspect(scene); clocks.push(before.time);
    p.pace = 1.5; scenes.render(pen(), p);
    assert.equal(scenes.inspect(scene).time, before.time, 'changing speed at the same timestamp cannot change past position');
    scenes.suspend(scene); p.now = 800; scenes.render(pen(), p);
    assert.equal(scenes.inspect(scene).time, before.time, 'suspension must discard hidden wall-clock time');
  }
  assert.ok(Math.max(...clocks) - Math.min(...clocks) < 1e-8, `${scene} movement is independent of supported frame cap`);
}
console.log('[PASS] two retained projected landscapes: isolated attack/release, finite geometry, integral clocks, supported frame caps and suspension');

scenes.destroy();
for (let frame = 0; frame < 420; frame++) for (const scene of scenes.scenes) {
  const p = input(scene, frame / 60, { quality: Math.floor(frame / 60) % 3 });
  scenes.render(pen(), p); scenes.renderParticles(pen(), p);
}
for (const scene of scenes.scenes) {
  const r = scenes.inspect(scene);
  assert.ok(r.meshes <= 9 && r.sprites <= 5, 'quality switching must reuse bounded shared meshes and sprites');
  assert.equal(r.particlePool, 96); assert.ok(r.finiteParticles);
  assert.ok(r.backgroundPixels <= 1600000 && r.cityLayers <= 3, 'bounded single-background cache per scene');
}
const before = drawCalls;
scenes.render(pen(), input('reeds', 8, { intensity: 0 }));
scenes.renderParticles(pen(), input('tidal', 8, { intensity: 0 }));
assert.equal(drawCalls, before, 'zero intensity/density must do no drawing');
for (let frame = 0; frame < 120; frame++) scenes.renderParticles(pen(), input('tidal', 8 + frame / 30, { density: 0 }));
assert.equal(scenes.inspect('tidal').visibleParticles, 0, 'density zero fades the existing pool before all drawing stops');
scenes.destroy();
for (let frame = 0; frame < 120; frame++) scenes.renderParticles(pen(), input('reeds', frame / 60, { high: 1 }));
assert.ok(scenes.inspect('reeds').particleEnvelopes[2] > .99, 'a particle atmosphere responds independently of the selected scene');
scenes.destroy(); assert.equal(scenes.inspect('tidal'), null);
console.log('[PASS] quality changes preserve bounded cache/pools; zero intensity does no drawing; destruction frees scene references');

for (const quality of [0, 1, 2]) {
  for (const [kind, mesh, stride] of [['water', scenes.core.waterGeometry(quality), 2], ['reed', scenes.core.reedGeometry(quality), 3]]) {
    assert.ok([...mesh.positions].every(Number.isFinite));
    const vertices = mesh.positions.length / stride;
    assert.ok(mesh.indices.length % 3 === 0 && [...mesh.indices].every(index => index < vertices));
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const a = mesh.indices[i] * stride, b = mesh.indices[i + 1] * stride, d = mesh.indices[i + 2] * stride;
      const area = (mesh.positions[b] - mesh.positions[a]) * (mesh.positions[d + 1] - mesh.positions[a + 1])
        - (mesh.positions[b + 1] - mesh.positions[a + 1]) * (mesh.positions[d] - mesh.positions[a]);
      assert.ok(Math.abs(area) > 1e-10, `${kind} has no collapsed physical triangle at quality ${quality}`);
      if (kind === 'water') assert.ok(area < 0, 'water triangles keep continuous winding across the finite grid');
    }
    if (kind === 'water') {
      assert.equal(mesh.indices.length, [32 * 15, 48 * 22, 64 * 30][quality] * 6);
      assert.ok([...mesh.positions].every(value => value >= 0 && value <= 1));
    } else {
      const kinds = new Set(Array.from({ length: vertices }, (_, i) => mesh.positions[i * 3 + 2]));
      assert.deepEqual([...kinds].sort(), quality > 0 ? [0, 1, 2, 3] : [0, 1, 2], 'shared mesh separates stems, lamina, seed heads and quality-dependent leaf ribs');
      assert.ok(Math.min(...Array.from({ length: vertices }, (_, i) => mesh.positions[i * 3 + 1])) < -1.1, 'head connects beyond the stem tip');
    }
  }
}
console.log('[PASS] all finite water grids and curved stem/leaf/head meshes have valid indices, noncollapsed triangles and stable proportions');

for (const scene of ['tidal', 'reeds']) {
  scenes.destroy();
  for (let f = 0; f <= 120; f++) scenes.renderParticles(pen(), input(scene, f / 60));
  const before = scenes.inspect(scene).particleSamples;
  scenes.renderParticles(pen(), input(scene, 2, { density: 1.8, quality: 2 }));
  assert.deepEqual(scenes.inspect(scene).particleSamples, before, 'changing particle density at the same time preserves identities and positions');
  const time = scenes.inspect(scene).particleTime;
  scenes.suspend(); scenes.renderParticles(pen(), input(scene, 300));
  assert.equal(scenes.inspect(scene).particleTime, time, 'particles do not replay hidden wall-clock time');
  for (let f = 1; f <= 60; f++) scenes.renderParticles(pen(), input(scene, 300 + f / 60, { reduced: true }));
  assert.ok(Math.abs(scenes.inspect(scene).particleTime - time - .18) < 1e-8, 'comfort motion keeps a continuous slow integral clock');
}
scenes.destroy();

vm.runInNewContext(fs.readFileSync(path.join(src, 'rain-gl.js'), 'utf8'), sandbox);
const rainA = new sandbox.window.RainGlassRenderer(canvas());
const rainB = new sandbox.window.RainGlassRenderer(canvas());
rainA.logicalWidth = rainB.logicalWidth = 1180; rainA.logicalHeight = rainB.logicalHeight = 780;
for (let frame = 0; frame < 120; frame++) for (const rain of [rainA, rainB]) rain.updateWaterMap({
  time: frame * 1000 / 30, dt: 1 / 30, amount: 1, size: 1, rate: 1, trail: 1, low: 0, beat: 0, budget: 620
});
const identities = rain => rain.staticDrops.map(d => [d.id, d.x, d.y, d.r]);
assert.deepEqual(identities(rainA), identities(rainB), 'fixed seed must reproduce wet surface identities and physics');
const original = new Map(rainA.staticDrops.map(d => [d.id, [d.x, d.y]]));
rainA.updateWaterMap({ time: 4200, dt: .05, amount: .5, size: 1, rate: 1, trail: 1, low: 0, beat: 0, budget: 340 });
for (const d of rainA.staticDrops) if (original.has(d.id)) assert.deepEqual([d.x, d.y], original.get(d.id), 'changing density never rerolls existing drop position');
for (let frame = 0; frame < 1000; frame++) rainA.updateWaterMap({
  time: 5000 + frame * 1000 / 30, dt: 1 / 30, amount: 1.6, size: 1.6, rate: 1.6, trail: 1.8, low: 0, beat: 0, budget: 860
});
const resources = rainA.inspect();
assert.ok(resources.staticDrops <= 1160 && resources.runners <= 28 && resources.trails <= 12 && resources.finite);
rainA.destroy(); assert.equal(rainA.inspect().staticDrops, 0); assert.equal(rainA.normalSprite.width, 1);
console.log('[PASS] rain surface has repeatable seed, stable density changes, finite water physics, bounded trails/drops and disposal');

// Exercise ownership and restoration with a stateful GL contract. Actual
// shader compilation and image output are checked in qa-landscapes.js.
const ownedCanvases = [];
function glCanvas() {
  const surface = canvas(), listeners = new Map(), owned = { programs: new Set(), buffers: new Set(), textures: new Set(), vaos: new Set(), shaders: new Set() };
  let lost = false, sequence = 0, instanceDraws = 0, lastInstances = 0;
  const create = group => { const object = { id: ++sequence }; owned[group].add(object); return object; };
  const gl = new Proxy({
    createProgram: () => create('programs'), deleteProgram: object => owned.programs.delete(object),
    createBuffer: () => create('buffers'), deleteBuffer: object => owned.buffers.delete(object),
    createTexture: () => create('textures'), deleteTexture: object => owned.textures.delete(object),
    createVertexArray: () => create('vaos'), deleteVertexArray: object => owned.vaos.delete(object),
    createShader: () => create('shaders'), deleteShader: object => owned.shaders.delete(object),
    getShaderParameter: () => true, getProgramParameter: () => true,
    getUniformLocation: (program, name) => ({ program, name }), isContextLost: () => lost,
    bufferData(target, values) { assert.ok(values && values.length > 0 && [...values].every(Number.isFinite)); },
    bufferSubData(target, offset, values, sourceOffset = 0, length = values.length) {
      assert.ok(length >= 0 && length <= values.length && sourceOffset === 0);
      assert.ok([...values].every(Number.isFinite));
    },
    drawElementsInstanced(mode, elements, type, offset, instances) {
      assert.ok(elements > 0 && instances > 0 && instances <= 240); instanceDraws++; lastInstances = instances;
    },
    getExtension(name) {
      if (name !== 'WEBGL_lose_context') return null;
      return {
        loseContext() { lost = true; for (const group of Object.values(owned)) group.clear(); listeners.get('webglcontextlost')?.({ preventDefault() {} }); },
        restoreContext() { lost = false; listeners.get('webglcontextrestored')?.(); }
      };
    }
  }, { get(target, key) { return key in target ? target[key] : /^[A-Z_0-9]+$/.test(key) ? key : () => {}; } });
  surface.getContext = kind => kind === 'webgl2' ? gl : kind === '2d' ? pen() : null;
  surface.addEventListener = (name, listener) => listeners.set(name, listener);
  surface.removeEventListener = (name, listener) => { if (listeners.get(name) === listener) listeners.delete(name); };
  surface.glState = { gl, owned, listeners, stats: () => ({ instanceDraws, lastInstances }) };
  ownedCanvases.push(surface); return surface;
}
const gpuSandbox = { window: { devicePixelRatio: 1.5, addEventListener() {}, SceneMaterials: require('../../../scene-materials.js') }, document: { createElement: glCanvas, addEventListener() {} }, Path2D: Path };
vm.runInNewContext(fs.readFileSync(path.join(src, 'landscape-scenes.js'), 'utf8'), gpuSandbox);
const accelerated = gpuSandbox.window.LandscapeScenes;
for (const quality of [0, 1, 2]) {
  for (let frame = 0; frame <= 120; frame++) for (const scene of ['tidal', 'reeds']) {
    accelerated.render(pen(), input(scene, quality * 3 + frame / 60, { quality }));
  }
}
const landscapeCanvas = accelerated.gpuCanvas(), contract = landscapeCanvas.glState;
assert.equal(accelerated.inspect('reeds').backend, 'webgl2');
assert.ok(accelerated.inspect('reeds').gpu.meshes === 6 && accelerated.inspect('reeds').gpu.buffers === 18);
assert.equal(contract.owned.programs.size, 2); assert.equal(contract.owned.shaders.size, 0);
assert.equal(contract.stats().lastInstances, 170, 'high quality submits only the 170 visible stable reed instances');
for (let frame = 1; frame <= 180; frame++) accelerated.render(pen(), input('reeds', 8 + frame / 60, { quality: 0 }));
assert.equal(contract.stats().lastInstances, 75, 'low quality fades then submits only 75 visible reed instances');
const glLoss = contract.gl.getExtension('WEBGL_lose_context'), clock = accelerated.inspect('reeds').time;
glLoss.loseContext(); accelerated.render(pen(), input('reeds', 900));
assert.equal(accelerated.inspect('reeds').backend, 'canvas-projection');
assert.equal(accelerated.inspect('reeds').time, clock, 'context loss excludes its elapsed stall from world motion');
glLoss.restoreContext(); accelerated.render(pen(), input('reeds', 901));
assert.equal(accelerated.inspect('reeds').backend, 'webgl2');
assert.equal(contract.owned.programs.size, 2); assert.equal(contract.owned.vaos.size, 1);
accelerated.destroy();
assert.equal(contract.listeners.size, 0);
for (const group of Object.values(contract.owned)) assert.equal(group.size, 0);
assert.equal(landscapeCanvas.width, 1);
console.log('[PASS] shared GPU ownership, stable visible instance counts, context fallback/restoration, clock suspension and complete resource disposal');

vm.runInNewContext(fs.readFileSync(path.join(src, 'rain-gl.js'), 'utf8'), gpuSandbox);
const wetCanvas = glCanvas(), rainGpu = new gpuSandbox.window.RainGlassRenderer(wetCanvas);
rainGpu.resize(1180, 780, 1.5);
assert.equal(rainGpu.inspect().buffers, 3); assert.equal(rainGpu.inspect().textures, 3);
const source = { width: 1180, height: 780 }, rainOptions = { scene: source, blurred: source, intensity: 1,
  amount: 1, size: 1, rate: 1, trail: 1, low: 0, mid: 0, high: 0, budget: 340, clarity: 1,
  variant: 'condensation', updateFps: 60, sceneRevision: 1, blurredRevision: 1 };
for (let f = 0; f <= 60; f++) rainGpu.render({ ...rainOptions, time: 100 + f * 1000 / 60, dt: 1 / 60 });
assert.equal(rainGpu.inspect().waterUpdateFps, 60, 'rain physics respects the selected 60 FPS cap');
assert.ok(rainGpu.inspect().waterRevision >= 59, 'rain water motion does not retain its old forced 45 FPS limit');
assert.equal(rainGpu.inspect().lensDetail, 0); assert.equal(rainGpu.inspect().maxLensSamples, 3);
assert.equal(rainGpu.textureStates[1].allocated, false, 'ECO never uploads the unused blurred scene');
for (const variant of ['rain', 'condensation']) for (const [budget, detail, samples] of [[340, 0, 3], [620, 1, 5], [860, 2, 7]]) {
  rainGpu.render({ ...rainOptions, time: 1500 + budget, budget, variant });
  assert.equal(rainGpu.inspect().variant, variant, 'sampling quality does not change the wet surface variant');
  assert.equal(rainGpu.inspect().lensDetail, detail); assert.equal(rainGpu.inspect().maxLensSamples, samples);
}
rainGpu.render({ ...rainOptions, time: 2500, lensDetail: 1 });
assert.equal(rainGpu.inspect().lensDetail, 1, 'an explicit sampling tier can override automatic budget selection');
assert.equal(rainGpu.textureStates[1].allocated, true, 'balanced/high tiers upload their scene blur once its shader path needs it');
wetCanvas.glState.gl.getExtension('WEBGL_lose_context').loseContext();
assert.equal(rainGpu.ready, false);
wetCanvas.glState.gl.getExtension('WEBGL_lose_context').restoreContext();
assert.equal(rainGpu.ready, true); assert.equal(rainGpu.inspect().buffers, 3); assert.equal(rainGpu.inspect().textures, 3);
rainGpu.destroy(); assert.equal(wetCanvas.glState.listeners.size, 0);
for (const group of Object.values(wetCanvas.glState.owned)) assert.equal(group.size, 0);
console.log('[PASS] both wet variants use 3/5/7-sample lens tiers, skip unused ECO blur uploads, own bounded GPU resources, follow 60 FPS and restore/release safely');

vm.runInNewContext(fs.readFileSync(path.join(src,'reed-meadow.js'),'utf8'),sandbox);
const meadow=sandbox.window.ReedMeadow;
for(const fps of [25,30,60,144]){
  meadow.destroy();const context=pen();context.globalAlpha=1;
  for(let frame=0;frame<=fps*2;frame++)assert(meadow.render(context,{now:frame*1000/fps,width:1180,height:780,quality:2,intensity:1,low:.8,mid:.4,high:.2,controls:[1,1,1,1]}));
  const status=meadow.inspect();assert(Math.abs(status.time-2)<1e-8);assert(status.plants>0&&status.plants<=420&&status.bands.every(Number.isFinite));
  meadow.suspend();meadow.render(context,{now:200000,width:820,height:620,intensity:1,quality:0});assert.equal(meadow.inspect().time,status.time);
  meadow.render(context,{now:200030,width:820,height:620,intensity:1,quality:0,pace:0});assert.equal(meadow.inspect().time,status.time);
}
meadow.destroy();assert.equal(meadow.inspect().active,false);
console.log('[PASS] native-resolution meadow: finite projected leaves/plumes, bounded seed count, integral wind, zero speed and hidden-time suspension');

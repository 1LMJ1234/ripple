'use strict';

const assert = require('node:assert/strict');
const quality = require('../../../render-quality');
const createTimer = require('../../../webgl-timing');
const { mesh } = require('../../../next-scenes');

const epoch = 1796212800000;
const key = (name, width = 1440, dpr = 1, rate = 60) => quality.scope(name, width, 900, dpr, rate, 'rain', 'liquid', false);
let saved = [];
const scene = quality.create({ epoch, write: (records) => { saved = structuredClone(records); } });
const budget = (value) => [value.inspect().detail, value.inspect().effects];
const rainKey = key('rain_platform');
scene.enter(rainKey, 0, epoch);
assert.deepEqual(budget(scene), [1, 1]);
assert.equal(scene.observe(38, 60, 1000, epoch + 1000), '');
assert.equal(scene.observe(36, 60, 2000, epoch + 2000), '');
assert.equal(scene.observe(34, 60, 3000, epoch + 3000), 'lower');
assert.deepEqual(budget(scene), [1, 0], 'lower secondary cost before reducing primary detail');
for (let t = 4000; t <= 8000; t += 1000) scene.observe(59, 60, t, epoch + t);
assert.equal(saved[0][0], rainKey);
assert.deepEqual([saved[0][1].step, saved[0][1].checkedAt], [1, epoch + 8000]);
for (let t = 9000; t <= 20000; t += 1000) assert.notEqual(scene.observe(60, 60, t, epoch + t), 'raise');
assert.deepEqual(budget(scene), [1, 0], 'avoid retrying an over-budget tier immediately');
scene.enter(key('halo'), 21000, epoch + 21000);
assert.deepEqual(budget(scene), [1, 1], 'other scenes start with their own budget');
for (let t = 22000; t <= 33000; t += 1000) scene.observe(59, 60, t, epoch + t);
assert.deepEqual(budget(scene), [2, 1], 'upgrade more slowly and restore primary detail before extra effects');
for (const variant of [key('rain_platform', 1200), key('rain_platform', 1440, 1.5), key('rain_platform', 1440, 1, 45)]) {
  scene.enter(variant, 35000, epoch + 35000);
  assert.deepEqual(budget(scene), [1, 1]);
  assert.equal(scene.inspect().restored, false);
}
scene.enter(rainKey, 36000, epoch + 36000);
assert.deepEqual(budget(scene), [1, 0]);
assert.equal(scene.inspect().restored, true);

const restarted = quality.create({ saved, epoch: epoch + 37000 });
restarted.enter(rainKey, 10, epoch + 37000);
assert.deepEqual(budget(restarted), [1, 0], 'the stable level survives app restart');
restarted.observe(29, 60, 3000, epoch + 38000);
restarted.reset();
assert.equal(restarted.observe(32, 60, 5000, epoch + 40000), '', 'hidden time cannot complete a pressure window');
assert.equal(restarted.observe(32, 60, 6000, epoch + 41000), 'lower');
assert.deepEqual(budget(restarted), [0, 0]);
const expired = quality.create({ saved, epoch: epoch + 700000000 });
expired.enter(rainKey, 1, epoch + 700000000);
assert.deepEqual(budget(expired), [1, 1]);
assert.equal(expired.inspect().restored, false);
const many = Array.from({ length: 300 }, (_, i) => ['scene' + i, { step: 3, checkedAt: epoch - 300 + i, retryAfter: 0 }]);
assert.equal(quality.create({ saved: many, epoch }).inspect().records, 96);
assert.equal(quality.create({ saved: [['invalid', { step: 3, checkedAt: String(epoch), retryAfter: 0 }]], epoch }).inspect().records, 0);
const uneven = quality.create({ epoch });
uneven.enter(rainKey, 0, epoch);
uneven.observe(59, 60, 2500, epoch + 2500, .2);
assert.equal(uneven.observe(59, 60, 3500, epoch + 3500, .2), 'lower', 'repeated gaps count even with a good mean');

const full = mesh(136, 112), trim = mesh(136, 112, .56);
const nearBytes = (Math.ceil(112 * .54) + 1) * (136 + 1) * 6;
assert.deepEqual(trim.vertices.slice(0, nearBytes), full.vertices.slice(0, nearBytes));
assert(trim.indices.length < full.indices.length * .82);
assert.deepEqual(trim.vertices.slice(-6), full.vertices.slice(-6));

function mockGl(supportsTimer) {
  const canvas = new EventTarget();
  const owned = new Set();
  let active = null, available = false, disjoint = false, lost = false, result = 1800000;
  let reads = 0, polls = 0;
  const tokens = { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 };
  const gl = {
    canvas, drawingBufferWidth: 1240, drawingBufferHeight: 780,
    RENDERER: 3, VENDOR: 4, VERSION: 5, CURRENT_QUERY: 6, QUERY_RESULT_AVAILABLE: 7, QUERY_RESULT: 8,
    getExtension: (name) => supportsTimer && name === 'EXT_disjoint_timer_query_webgl2' ? tokens : null,
    getParameter: (name) => name === tokens.GPU_DISJOINT_EXT ? disjoint : 'Mock WebGL 2',
    isContextLost: () => lost,
    getQuery: () => active,
    createQuery() { const query = {}; owned.add(query); return query; },
    beginQuery(_target, query) { assert.equal(active, null); active = query; },
    endQuery() { assert(active); active = null; },
    getQueryParameter(query, name) {
      assert(owned.has(query));
      if (name === gl.QUERY_RESULT_AVAILABLE) { polls++; return available; }
      assert(available, 'a pending result must never be read synchronously');
      reads++;
      return result;
    },
    deleteQuery(query) { owned.delete(query); }
  };
  return { gl, owned, setAvailable(value) { available = value; }, setDisjoint(value) { disjoint = value; },
    setResult(value) { result = value; }, reads: () => reads, polls: () => polls,
    lose() { lost = true; active = null; canvas.dispatchEvent(new Event('webglcontextlost')); },
    restore() { lost = false; } };
}

const timer = createTimer(), fake = mockGl(true);
function draw(at, label = 'WebGL segment') {
  timer.frame(at, true, rainKey);
  const pass = timer.begin(fake.gl, label);
  assert.equal(timer.begin(fake.gl, 'secondary draw'), null);
  timer.end(pass);
}
draw(1000);
assert.equal(fake.owned.size, 1);
draw(1100);
assert.equal(fake.polls(), 0, 'wait for later frames before polling');
draw(1130);
assert.equal(fake.polls(), 1);
assert.equal(fake.reads(), 0);
fake.setAvailable(true);
draw(1250);
assert.equal(timer.inspect().p95, 1.8);
assert.equal(fake.owned.size, 0);
draw(1800);
fake.setDisjoint(true);
draw(1930);
assert.equal(timer.inspect().samples, 0);
assert.equal(timer.inspect().rejected, 1);
assert.equal(fake.owned.size, 0);
fake.setDisjoint(false);
fake.setResult(Infinity);
draw(2600);
draw(2730);
assert.equal(timer.inspect().samples, 0);
assert.equal(timer.inspect().rejected, 2);
fake.setAvailable(false);
draw(3400);
draw(3550);
draw(5000);
draw(5950);
assert.equal(timer.inspect().rejected, 3, 'an unavailable query is reclaimed after a bounded wait');
assert(fake.owned.size <= 1);
fake.lose();
assert.equal(timer.inspect().pending, 0);
assert.equal(fake.owned.size, 0);
fake.restore();
draw(6300);
assert.equal(timer.inspect().supported, true);
timer.frame(6320, false, '');
assert.equal(fake.owned.size, 0);
assert.equal(timer.inspect().p95, null);
const unsupported = mockGl(false);
timer.frame(6400, true, 'halo');
assert.equal(timer.begin(unsupported.gl, 'WebGL segment'), null);
assert.equal(timer.inspect().supported, false);
assert.equal(unsupported.owned.size, 0);
timer.suspend();
assert.equal(timer.inspect().supported, null);
console.log('[PASS] Scene quality memory, near-detail preservation and bounded asynchronous WebGL timings');

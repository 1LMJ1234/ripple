'use strict';
// Run the real room factories and physics with a virtual clock. Only raster
// operations are stubbed. Count plate allocations rather than timing the CPU.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const radio = 'night_radio', forest = 'forest_glow', hill = 'paper_hill';
const wide = [1480, 860], narrow = [820, 620];
let now = 0, serial = 0, plates = 0, pointer = null;
const listeners = {}, timers = new Map(), idle = new Map();
const host = {
  addEventListener(name, fn) { listeners[name] = fn; },
  setPointerCapture(id) { pointer = id; },
  hasPointerCapture(id) { return pointer === id; },
  releasePointerCapture(id) { assert.equal(pointer, id); pointer = null; }
};
const noop = () => {}, gradient = () => ({ addColorStop: noop });
function canvas() {
  const el = { getContext: () => ctx };
  const ctx = new Proxy({
    canvas: el, createLinearGradient: gradient, createRadialGradient: gradient,
    createConicGradient: gradient,
    createImageData(w, h) { return { data: new Uint8ClampedArray(4 * w * h) }; }
  }, { get: (obj, key) => obj[key] ?? noop });
  return el;
}
const screen = canvas().getContext('2d');
const document = {
  body: { dataset: {} }, hidden: false, addEventListener: host.addEventListener,
  createElement(tag) { assert.equal(tag, 'canvas'); plates++; return canvas(); }
};
const context = vm.createContext({
  document, window: { ...host }, innerWidth: wide[0], innerHeight: wide[1],
  performance: { now: () => now },
  setTimeout(fn, delay) { timers.set(++serial, { fn, at: now + delay }); return serial; },
  clearTimeout(id) { timers.delete(id); },
  requestIdleCallback(fn) { idle.set(++serial, fn); return serial; },
  cancelIdleCallback(id) { idle.delete(id); }
});
for (const name of ['physics', 'scenes', 'town', 'garden']) {
  const filename = require.resolve('../../../immersive-' + name);
  vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const api = context.window.ImmersiveScenes;
api.install(host, () => false, noop);
function advance(ms) {
  now += ms;
  for (const [id, timer] of timers) if (now >= timer.at) {
    timers.delete(id);
    timer.fn();
  }
}
function select(id) {
  // The player publishes the destination before suspending the old painter.
  document.body.dataset.scene = id;
  api.suspend();
}
function frame([width, height] = wide) {
  advance(16);
  screen.canvas.width = width;
  const id = document.body.dataset.scene;
  assert.ok(api.render(screen, id, { now, width, height, intensity: 1, paused: true, effectsQuality: 2 }));
  assert.equal(api.inspect().id, id);
  return api.inspect();
}
function send(type, x, y) {
  listeners['pointer' + type]({ pointerId: 7, button: 0, isPrimary: true, isTrusted: true,
    target: {}, clientX: x * wide[0], clientY: y * wide[1] });
}
for (const [id, next] of [[radio, forest], [forest, radio], [hill, radio]]) {
  select(id);
  const before = frame(), [x, y] = before.dial || [.45, .54];
  send('down', x + .03, y);
  advance(45);
  send('move', x, y + .07);
  for (let n = 0; n < 12; n++) frame();
  const active = api.inspect();
  assert.equal(active.time, before.time);
  assert.equal(pointer, 7);
  if (id === radio) assert.ok(active.held && active.tuning !== before.tuning);
  if (id === forest) assert.ok(active.chasing && active.flySpeed > 0);
  if (id === hill) assert.notEqual(active.pan, 0);
  select(next);
  assert.equal(pointer, null, 'leaving during a drag releases capture');
  frame();
  const mark = plates;
  api.prepare(id, ...wide);
  assert.equal(idle.size, 0, 'a return visit needs no prefetch');
  select(id);
  assert.deepEqual(frame(), before, 'no previous pointer, clock, dial, lamp or fly state');
  assert.equal(plates, mark, 'return reuses the scenery at the same aspect ratio');
  send('up', x, y);
}

// An interrupted reversal must not discard a prepared version of the same
// scene for a different aspect ratio, or keep an expired plate alive.
select(radio);
frame();
api.prepare(hill, ...narrow);
assert.equal(idle.size, 1);
for (const [id, callback] of idle) { idle.delete(id); callback({ timeRemaining: () => 20 }); }
assert.equal(timers.size, 1, 'only the new preheated aspect ratio has a lifetime');
const prepared = plates;
select(hill);
const small = frame(narrow);
assert.equal(plates, prepared);
assert.equal(frame(wide).draw, small.draw, 'keep covering the viewport during resize');
advance(100);
assert.notEqual(frame(wide).draw, small.draw, 'recompose after a stable resize');
select(radio);
frame();
select(hill); // Interrupted before painting.
select(forest);
frame();
assert.ok(timers.size <= 1, 'interrupted traversal must not accumulate return slots');
select(hill);
frame();
select(radio);
frame();
assert.equal(timers.size, 1, 'one recent room awaiting a return');
advance(5200);
assert.equal(timers.size, 0);
const expired = plates;
select(hill);
frame();
assert.ok(plates > expired, 'expired artwork must be rebuilt');
api.prepare(forest, ...wide);
assert.equal(idle.size, 1);
select(radio);
frame(narrow);
assert.equal(idle.size, 0, 'redirect cancels the unpainted target before idle');
api.prepare(forest, ...wide);
assert.equal(idle.size, 1);
listeners.resize();
assert.equal(idle.size, 0, 'a resized window cannot preheat an obsolete aspect ratio');
function preheat() {
  api.prepare(forest, ...narrow);
  assert.equal(idle.size, 1);
  for (const [id, callback] of idle) { idle.delete(id); callback({ timeRemaining: () => 20 }); }
}
preheat();
select('reeds'); // Other renderer, no subsequent immersive.render call.
assert.equal(timers.size, 0, 'unselected warm plates cannot outlive a redirect');
const stale = plates;
select(forest);
frame(narrow);
assert.ok(plates > stale, 'the warm forest was discarded on the way to reeds');
select(radio);
frame(narrow);
advance(5200);
preheat();
assert.equal(timers.size, 1);
advance(8100);
assert.equal(timers.size, 0, 'unselected hover artwork expires even without a change');
const abandoned = plates;
select(forest);
frame(narrow);
assert.ok(plates > abandoned);
api.prepare(hill, ...narrow);
assert.equal(idle.size, 1);
document.hidden = true;
listeners.visibilitychange();
api.suspend();
assert.equal(idle.size, 0);
assert.equal(timers.size, 0);
assert.equal(api.inspect(), null);
console.log('[PASS] Three immersive returns, capture release, resize, interrupted switch, expiry and hidden cleanup');

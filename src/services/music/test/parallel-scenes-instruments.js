'use strict';
// Project gestures onto the real dial and chimes. Retain the physical rods
// to check the instant of contact, before the first coupled simulation step.
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const noop = () => {}, w = 1200, h = 840;
function setup(id) {
  let now = 1000, pointer = null;
  const rods = [], events = {};
  const emit = (name, e = {}) => { for (const fn of events[name] || []) fn(e); };
  const host = {
    addEventListener(name, fn) { (events[name] ??= []).push(fn); },
    setPointerCapture(n) { pointer = n; },
    hasPointerCapture(n) { return pointer === n; },
    releasePointerCapture(n) { assert.equal(pointer, n); pointer = null; }
  };
  const document = { ...host, body: { dataset: { scene: id } }, hidden: false };
  const world = vm.createContext({ window: { ...host }, document, innerWidth: w, innerHeight: h,
    performance: { now: () => now }, setTimeout: () => 1, clearTimeout: noop });
  function load(name) {
    const filename = require.resolve('../../../immersive-' + name);
    vm.runInContext(fs.readFileSync(filename, 'utf8'), world, { filename });
  }
  load('physics'); load('scenes');
  const { ImmersiveScenes: api, ImmersivePhysics: physics } = world.window;
  const { register } = api, hang = physics.hang;
  physics.hang = r => { rods.push(r); return hang(r); };
  api.register = factory => register(brushes => factory({ ...brushes, plate: () => ({}), pixels: () => () => ({}) }));
  load('town'); load('architecture');
  api.install(host, () => false, noop);
  const ramp = () => ({ addColorStop: noop });
  const screen = new Proxy({ canvas: { width: w }, globalAlpha: 1,
    createLinearGradient: ramp, createRadialGradient: ramp }, { get: (obj, key) => obj[key] ?? noop });
  document.createElement = () => ({ getContext: () => screen });
  const frame = (reduced = false) => {
    now += 16;
    api.render(screen, id, { now, width: w, height: h, intensity: 1, paused: true, reduced });
    return api.inspect();
  };
  function touch(type, x, y, dt = 0, buttons = 1, pointerType = 'touch') {
    now += dt;
    emit(type, { type, pointerId: 7, pointerType, buttons, isPrimary: true, button: 0, isTrusted: true,
      target: {}, clientX: x * w, clientY: y * h });
  }
  return { frame, touch, emit, rods, world, pointer: () => pointer, info: frame() };
}
function twist(withMove) {
  const s = setup('night_radio'), { dial: [x,y], radius: r } = s.info;
  const send = (type,a,dt) => s.touch(type, x + r * Math.cos(a) * h / w, y + r * Math.sin(a), dt);
  send('pointerdown',0,0);
  if (withMove) send('pointermove',.65,40);
  send('pointerup',.65,withMove ? 0 : 40);
  return s.frame().tuning;
}
assert.equal(twist(false),twist(true),'include a final rotation delivered only at release');
for (const name of ['blur','resize','visibilitychange']) {
  const s = setup('night_radio'), { dial: [x,y], radius: r } = s.info;
  s.touch('pointerdown',x,y+r);
  assert.equal(s.pointer(),7);
  if (name === 'resize') s.world.innerWidth = 1440;
  if (name === 'visibilitychange') s.world.document.hidden = true;
  s.emit(name);
  assert.equal(s.pointer(),null,name+' releases capture');
  s.touch('pointermove',x+1/w,y+r,16);
  const after = s.frame();
  assert.equal(after.held,false);
  assert.equal(after.tuning,s.info.tuning);
}
for (const stop of ['pointerup','pointercancel','lostpointercapture','blur','reduced','drag']) {
  const s = setup('glass_chimes'), left = s.rods[4].x/w, right = s.rods[35].x/w;
  s.touch('pointerdown',left,.21);
  if (stop === 'blur') s.emit('blur');
  else if (stop === 'reduced') { s.frame(true); s.frame(); }
  else if (stop !== 'drag') s.touch(stop,left,.21,14,0);
  s.touch('pointermove',right,.21,16);
  if (stop !== 'drag') {
    assert.equal(s.frame().impulses,1,'stale contact after '+stop);
    s.touch('pointerdown',right,.21,24);
  }
  assert.equal(s.rods.slice(5,35).filter(r => Math.abs(r.velocity) > .1).length,stop === 'drag' ? 30 : 0,
    'only a continuous sweep should play intermediate rods');
  for (let i=0;i<6;i++) s.touch('pointermove',right+.25*(i%2)/w,.21,480);
  assert.equal(s.frame().impulses,2,'holding the same rod should not keep striking it');
  s.touch('pointerup',right,.21,12,0);
  s.touch('pointermove',left,.21,32,0,'mouse');
  assert.equal(s.frame().impulses,3,'free mouse hover still plays');
}
for (const stop of ['blur','pointerleave','device','none']) {
  const s = setup('glass_chimes');
  s.touch('pointermove',s.rods[4].x/w,.21,0,0,'mouse');
  if (stop==='device') {
    s.emit('pointermove',{pointerId:9,pointerType:'pen',buttons:0,button:-1,clientX:s.rods[35].x,clientY:.21*h,target:{}});
  } else {
    if (stop!=='none') s.emit(stop,{pointerId:7});
    s.touch('pointermove',s.rods[35].x/w,.21,40,0,'mouse');
  }
  assert.equal(s.rods.slice(5,35).filter(r=>r.velocity!==0).length,stop==='none'?30:0,
    'hover path interrupted by '+stop);
}
console.log('[PASS] Final dial rotation, resize, focus, chime hits and interrupted contacts');

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Controlled DOM/animation clock: exercise the actual popover module without
// starting another native window or depending on wall-clock frame timing.
const observers = [], sizeObservers = [], mutations = [], frames = new Map();
const windowEvents = new Map(), documentEvents = new Map();
let nextFrame = 1, overlay = false;
function addEvent(events, type, callback) { const list = events.get(type) || []; list.push(callback); events.set(type, list); }
function attribute(node, name) {
  for (const observer of observers) if (observer.node === node && observer.options.attributeFilter.includes(name)) mutations.push(observer.callback);
}
function flush() { while (mutations.length) mutations.shift()(); }
function frame() { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(16)); flush(); }
function dispatch(events, name, event = {}) { for (const callback of events.get(name) || []) callback(event); flush(); }
function element(id, rect = {}) {
  const node = {
    id, style: {}, dataset: {}, attributes: {}, animations: [], parentElement: null, _hidden: true, _open: false,
    rect: { left: 720, right: 756, top: 600, bottom: 636, width: 36, height: 36, ...rect },
    classList: { add() {} }, focusCalls: 0,
    setAttribute(name, value) { this.attributes[name] = value; },
    getBoundingClientRect() {
      return this.id.endsWith('Menu')
        ? { ...this.rect, width: parseFloat(this.style.width) || 360, height: Math.min(this.rect.height, parseFloat(this.style.maxHeight) || Infinity) }
        : { ...this.rect };
    },
    matches() { return this._open; },
    showPopover() { this._open = true; }, hidePopover() { this._open = false; },
    getAnimations() { return this.animations; },
    focus() { this.focusCalls++; document.activeElement = this; },
    querySelectorAll() { return []; },
    append(child) { child.parentElement = this; }
  };
  Object.defineProperty(node, 'hidden', { get() { return this._hidden; }, set(value) { if (this._hidden !== value) { this._hidden = value; attribute(this, 'hidden'); } } });
  return node;
}
const body = element('body'); body.dataset.view = 'player';
const transport = element('transport'); transport.parentElement = body;
const nodes = Object.fromEntries(['noiseMenu', 'noiseQuick', 'sleepMenu', 'sleepTimer', 'abMenu', 'listeningToolsButton', 'playbackTimelineMenu', 'currentTime', 'miniCue'].map(id => [id, element(id, id.endsWith('Menu') ? { height: 200 } : {})]));
nodes.noiseQuick.parentElement = transport; nodes.sleepTimer.parentElement = transport;
const document = {
  body, hidden: false, activeElement: null,
  getElementById: id => nodes[id],
  querySelector: () => overlay ? {} : null,
  querySelectorAll: () => [],
  addEventListener: (type, callback) => addEvent(documentEvents, type, callback)
};
const window = { addEventListener: (type, callback) => addEvent(windowEvents, type, callback) };
const context = {
  window, document, innerWidth: 1180, innerHeight: 780,
  requestAnimationFrame(callback) { const id = nextFrame++; frames.set(id, callback); return id; },
  cancelAnimationFrame(id) { frames.delete(id); },
  MutationObserver: class { constructor(callback) { this.callback = callback; } observe(node, options) { observers.push({ callback: this.callback, node, options }); } },
  ResizeObserver: class { constructor(callback) { this.callback = callback; } observe(node) { sizeObservers.push({ callback: this.callback, node }); } }
};
const source = process.env.RIPPLE_POPOVER_TEST_SOURCE
  ? fs.readFileSync(process.env.RIPPLE_POPOVER_TEST_SOURCE, 'utf8')
  : fs.readFileSync(path.resolve(__dirname, '../../../transport-popovers.js'), 'utf8');
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../../surface-geometry.js'), 'utf8'), context);
context.SurfaceGeometry=context.window.SurfaceGeometry;
vm.runInNewContext(source, context);
const menus = window.UiTransportMenus;
menus.install(); menus.install();
assert.equal(sizeObservers.length, 9, 'installation observes each trigger and menu once');
nodes.noiseMenu.hidden = false; flush();
assert(nodes.noiseMenu._open); assert.equal(nodes.noiseQuick.attributes['aria-expanded'], 'true');
frame(); assert.equal(frames.size, 0, 'a static menu leaves no positioning loop');

const moving = { playState: 'running', pending: false, effect: { target: transport, pseudoElement: null, getComputedTiming: () => ({ endTime: 520 }) } };
transport.animations = [moving];
attribute(body, 'class'); flush(); frame();
assert.equal(frames.size, 1, 'a mode transition keeps exactly one frame pending');
const firstLeft = parseFloat(nodes.noiseMenu.style.left);
nodes.noiseQuick.rect.right -= 80; nodes.noiseQuick.rect.top -= 45; nodes.noiseQuick.rect.bottom -= 45;
frame();
assert.equal(parseFloat(nodes.noiseMenu.style.left), firstLeft - 80, 'menu follows the actual animated anchor horizontally');
assert.equal(parseFloat(nodes.noiseMenu.style.top), nodes.noiseQuick.rect.top - 210, 'menu follows the actual animated anchor vertically');
assert.equal(nodes.noiseQuick.focusCalls, 1, 'following an animation does not steal keyboard focus repeatedly');
moving.playState = 'finished'; frame(); assert.equal(frames.size, 0, 'the last animation frame releases positioning work');

transport.animations = [
  { ...moving, playState: 'running', effect: { ...moving.effect, getComputedTiming: () => ({ endTime: Infinity }) } },
  { ...moving, playState: 'running', effect: { ...moving.effect, pseudoElement: '::before' } }
];
attribute(body, 'class'); flush(); frame();
assert.equal(frames.size, 0, 'decorative infinite or pseudo-element animations never keep tracking alive');
transport.animations = [];
nodes.noiseMenu.rect.height = 260;
sizeObservers.find(observer => observer.node === nodes.noiseMenu).callback(); frame();
assert.equal(parseFloat(nodes.noiseMenu.style.top), nodes.noiseQuick.rect.top - 270, 'content resizing recomputes available placement');
nodes.noiseQuick.rect.right -= 20;
dispatch(windowEvents, 'scroll'); frame();
assert.equal(parseFloat(nodes.noiseMenu.style.left), firstLeft - 100, 'ancestor scrolling keeps the top-layer menu anchored');

transport.animations = [moving]; moving.playState = 'running';
attribute(body, 'class'); flush(); frame(); assert.equal(frames.size, 1);
document.hidden = true; dispatch(documentEvents, 'visibilitychange'); assert.equal(frames.size, 0, 'hidden documents cancel tracking');
document.hidden = false; dispatch(documentEvents, 'visibilitychange'); frame(); assert.equal(frames.size, 1, 'a visible document resumes unfinished placement');
menus.dismiss(false); flush(); assert.equal(frames.size, 0); assert(!nodes.noiseMenu._open);

nodes.sleepMenu.hidden = false; flush();
const escape = { key: 'Escape', preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
dispatch(windowEvents, 'keydown', escape);
assert(escape.prevented && escape.stopped); assert(!nodes.sleepMenu._open); assert.equal(frames.size, 0);
assert.equal(document.activeElement, nodes.sleepTimer, 'Escape returns focus to the owning trigger');
nodes.abMenu.hidden=false;flush();
assert(nodes.abMenu._open);assert.equal(nodes.listeningToolsButton.attributes['aria-expanded'],'true');
menus.dismiss();flush();assert.equal(document.activeElement,nodes.listeningToolsButton);
nodes.noiseQuick.rect.width = 0; nodes.noiseMenu.hidden = false; flush();
assert(nodes.noiseMenu.hidden && !nodes.noiseMenu._open, 'an unavailable anchor closes the top layer in the same update');
assert.equal(nodes.noiseQuick.attributes['aria-expanded'], 'false');
nodes.noiseQuick.rect.width = 36; nodes.noiseMenu.hidden = false; flush();
overlay = true; attribute(body, 'class'); flush(); frame();
assert(!nodes.noiseMenu._open && nodes.noiseMenu.hidden && frames.size === 0, 'opening a higher menu cancels transport positioning');
overlay=false;
body.dataset.view='browse';
const timeline=nodes.playbackTimelineMenu;
assert(!menus.openFrom(timeline,nodes.sleepTimer),'only a registered owner can show the timeline');
assert(menus.openFrom(timeline,nodes.miniCue));flush();frame();
assert(timeline._open);
assert.equal(nodes.miniCue.attributes['aria-expanded'],'true');
assert.equal(nodes.currentTime.attributes['aria-expanded'],'false');
dispatch(windowEvents,'keydown',escape);
assert.equal(document.activeElement,nodes.miniCue);
assert(menus.openFrom(timeline,nodes.miniCue));flush();
dispatch(documentEvents,'ripple:view-changed',{detail:{view:'library',previousKey:'library'}});
assert(timeline._open,'a same-page refresh preserves the timeline');
dispatch(documentEvents,'ripple:view-changed',{detail:{view:'online',previousKey:'library'}});frame();
assert(timeline.hidden&&!timeline._open,'browsing to a different page dismisses the timeline');
body.dataset.view='player';
assert(menus.openFrom(timeline,nodes.currentTime));flush();frame();
assert.equal(nodes.currentTime.attributes['aria-expanded'],'true');
assert.equal(nodes.miniCue.attributes['aria-expanded'],'false');
menus.dismiss();flush();
assert.equal(document.activeElement,nodes.currentTime);
console.log('[PASS] a single timeline follows its opening control and returns focus across pages');
console.log('[PASS] transport popovers: animated anchor tracking, idle cleanup, decorative animation exclusion, resize/scroll, visibility, Escape and missing-anchor dismissal');

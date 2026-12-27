'use strict';
// Run independently with node src/services/music/test/parallel-ui-pickers.js.
// Exercise the delegated listeners on newly mounted fields, without an app profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const handlers = new Map();
const player = { left: 16, right: 806, top: 518, height: 83 };
const proof = { bottom: 231 };
const pane = {
  querySelector: name => name === '.qt-proof' ? { getBoundingClientRect: () => proof } : null,
  addEventListener(name, handler, capture) {
    assert.equal(capture, true);
    handlers.set(name, handler);
  }
};
const window = { innerHeight: 620 };
const document = {
  querySelector: name => name === '#playerView .transport' ? { getBoundingClientRect: () => player } : null
};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../../type-controls.js'), 'utf8'),
  { window, document, innerHeight: window.innerHeight });
window.TypeControls.bindPickers(pane);

function measure(name, top, props = {}) {
  const css = {};
  const select = {
    size: 0, multiple: false, matches: () => false,
    getBoundingClientRect: () => ({ left: 540, right: 781, top, bottom: top + 42 }),
    style: { setProperty(key, value) { css[key] = value; } },
    ...props
  };
  handlers.get(name)({ target: { closest: tag => tag === 'select' ? select : null } });
  return css;
}

for (const input of ['pointerdown', 'keydown']) {
  const down = measure(input, 325);
  assert.equal(down['--picker-order'], 'normal');
  assert.equal(down['--picker-height'], '137px');
  const up = measure(input, 371);
  assert.equal(up['--picker-order'], 'most-height');
  assert.equal(up['--picker-row'], '37px');
  assert.equal(up['--picker-height'], '125px');
  // A tall proof leaves only 73px below the anchor. Scroll within one row
  // instead of falling back to a full-height popup over the volume slider.
  proof.bottom = 363;
  const tight = measure(input, 394);
  assert.equal(tight['--picker-order'], 'normal');
  assert.equal(tight['--picker-height'], '51px');
  proof.bottom = 231;
  for (const props of [{ matches: s => s === ':open' }, { multiple: true }, { size: 4 }]) {
    assert.deepEqual(measure(input, 325, props), {});
  }
  // A field outside the horizontal span of the transport may use its full
  // vertical space, including the area beside the transport.
  const side = measure(input, 325, {
    getBoundingClientRect: () => ({ left: 825, right: 1010, top: 325, bottom: 367 })
  });
  assert.ok(parseInt(side['--picker-height'], 10) > parseInt(down['--picker-height'], 10));
}
console.log('[PASS] quick picker placement, proof and transport clearance, keyboard, pointer, open and multi-select guards');

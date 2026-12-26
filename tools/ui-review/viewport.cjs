'use strict';

// Bounds are measured after the current menu has settled. A zero-size node, a
// hidden break-point fallback or a control underneath a sheet is not a target.
module.exports = ({ report, test, runJS, click, wait, escape }) => {
  report.geometry = {};
  const tap = async (selector, ms = 380) => {
    await click(selector);
    await wait(ms);
  };
  const back = async () => {
    await escape();
    await wait(380);
  };
  const shown = (selector) =>
    runJS(
      (s) => !!document.querySelector(s)?.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
      selector
    );
  async function open(trigger) {
    if (!(await shown(trigger))) await tap(trigger === '#nightQuick' ? '#duetNav' : '#transportMore');
    await tap(trigger);
  }
  async function geometry(name, selectors) {
    const info = await runJS((list) => {
      const boxes = {};
      for (const selector of list) {
        const n = document.querySelector(selector);
        if (!n) throw Error('Missing ' + selector);
        const { x, y, width, height, bottom, right } = n.getBoundingClientRect();
        const hit = document.elementFromPoint(x + width / 2, y + height / 2);
        boxes[selector] = {
          x,
          y,
          width,
          height,
          bottom,
          right,
          visible: n.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
          hit: n.contains(hit) && !n.disabled,
          overflow: n.scrollWidth - n.clientWidth,
          radius: getComputedStyle(n).borderRadius,
        };
      }
      return { viewport: [innerWidth, innerHeight, devicePixelRatio], boxes };
    }, selectors);
    const { viewport, boxes } = info;
    report.conditions.active = viewport;
    report.conditions.observed ||= [];
    if (!report.conditions.observed.some((a) => String(a) === String(viewport)))
      report.conditions.observed.push(viewport);
    report.geometry[name] = boxes;
    const out = Object.entries(boxes).filter(
      ([, r]) =>
        !r.visible ||
        r.width <= 0 ||
        r.height <= 0 ||
        r.x < -1 ||
        r.y < -1 ||
        r.right > viewport[0] + 1 ||
        r.bottom > viewport[1] + 1
    );
    test(name + ' visible inside the viewport ' + JSON.stringify(out.map(([name]) => name)), !out.length);
    return boxes;
  }
  async function controls(name, list, min = 32) {
    const boxes = await geometry(name, list);
    for (const [label, r] of Object.entries(boxes)) {
      test(name + ' hit at centre ' + label, r.hit);
      test(name + ' ' + label + ' target at least ' + min + ' px', Math.min(r.width, r.height) >= min - 0.75);
    }
    return boxes;
  }
  return { tap, open, back, shown, geometry, controls };
};

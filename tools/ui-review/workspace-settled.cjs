'use strict';

// Observe the presented editor, including CSS transitions started by layout.
// Waiting a fixed number of milliseconds can sample an intermediate frame
// when the first visit is busy loading fonts, artwork or the refraction map.
module.exports = (runJS, selectors = ['#playerTuning', '#effectPanel']) =>
  runJS((list) => new Promise((resolve, reject) => {
    const deadline = 2200;
    const started = performance.now();
    let last, stable = 0, diagnostics;
    const limit = setTimeout(() => reject(Error('Workspace did not settle ' + JSON.stringify(diagnostics))), deadline);
    function sample() {
      const elements = list.map((s) => document.querySelector(s));
      const busy = document.querySelectorAll('[data-workspace-flight],[data-leaving],[data-tune-resize]').length;
      const effects = document.getAnimations().filter((a) =>
        a.playState !== 'finished' && a.playState !== 'idle' &&
        ( /^(workspace-|settings-|tune-)/.test(a.id) ||
          elements.includes(a.effect?.target) && Number.isFinite(a.effect?.getComputedTiming().endTime)
        )
      );
      const boxes = elements.flatMap((n) => {
        if (!n) return [];
        const r = n.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height];
      });
      const still = last && last.length === boxes.length && boxes.every((v, i) => Math.abs(v - last[i]) < .05);
      stable = !busy && !effects.length && still ? stable + 1 : 0;
      diagnostics = { busy, effects: effects.map((a) => a.id || a.transitionProperty || a.animationName), boxes };
      if (stable >= 2) {
        clearTimeout(limit);
        resolve(Math.round(performance.now() - started));
      } else if (performance.now() - started < deadline) {
        last = boxes;
        requestAnimationFrame(sample);
      }
    }
    requestAnimationFrame(sample);
  }), selectors);

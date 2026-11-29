(() => {
  'use strict';
  const clocks = new Map();
  const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));
  function advance(mode, timestamp, options = {}) {
    let clock = clocks.get(mode);
    if (!clock) {
      clock = { last: timestamp, time: 0, travel: 0, rate: 0 };
      clocks.set(mode, clock);
    }
    const dt = clock.last === null ? 0 : clamp(timestamp - clock.last, 0, 50);
    clock.last = timestamp;
    const step = options.paused ? 0 : dt * (options.reduced ? .18 : 1);
    clock.time += step;
    const speed = clamp(options.speed ?? 1, 0, 3);
    const responseScale = options.reduced ? .18 : 1;
    const low = clamp(options.low, 0, 1) * responseScale, mid = clamp(options.mid, 0, 1) * responseScale;
    const response = mode === 'storm' ? 1 + mid * (.00016 / .00022)
      : mode === 'wind' ? 1.6 + Math.sin(clock.time * .00037) * .7 + low * 5.8
      : mode === 'embers' ? 1 + low * .28 : 1;
    clock.rate = speed * response;
    clock.travel += step * clock.rate;
    return clock;
  }
  function suspend(mode) { clocks.forEach((clock, key) => { if (!mode || key === mode) clock.last = null; }); }
  window.ParticleMotion = { advance, suspend, pause: suspend, resume: suspend, destroy: () => clocks.clear(),
    inspect: () => [...clocks.entries()].map(([mode, c]) => ({ mode, time: c.time, travel: c.travel, rate: c.rate })) };
})();

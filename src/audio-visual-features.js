(function (root) {
  'use strict';
  const passages = typeof module === 'object' && module.exports ? require('./music-passages') : root.MusicPassages;
  const clamp = v => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
  function follow(value, target, dt, attack, release) {
    return value + (target - value) * (1 - Math.exp(-dt / (target > value ? attack : release)));
  }
  function create() {
    const estimator = passages.create();
    let previous = new Float32Array(0), baseline = 0, lastOnset = -Infinity, primed = false;
    const value = { trackId: '', generation: 0, playing: false, low: 0, mid: 0, high: 0,
      slowEnergy: 0, fastEnergy: 0, onset: 0, onsetConfidence: 0, centroid: 0, silence: 1,
      timeSeconds: 0, dtSeconds: 0, eventSequence: 0, passage: estimator.value };
    function reset(trackId = value.trackId, generation = value.generation) {
      previous.fill(0); baseline = 0; lastOnset = -Infinity; primed = false; estimator.reset();
      Object.assign(value, { trackId, generation, low: 0, mid: 0, high: 0, slowEnergy: 0,
        fastEnergy: 0, onset: 0, onsetConfidence: 0, centroid: 0, silence: 1, eventSequence: 0 });
    }
    function update(p) {
      if (p.trackId !== value.trackId || p.generation !== value.generation) reset(p.trackId, p.generation);
      const dt = Math.max(0, Math.min(.05, Number(p.dtSeconds) || 0));
      value.playing = !!p.playing; value.timeSeconds = Number(p.timeSeconds) || 0; value.dtSeconds = dt;
      const bands = p.playing ? [p.low, p.mid, p.high] : [0, 0, 0];
      ['low', 'mid', 'high'].forEach((key, i) => {
        value[key] = follow(value[key], clamp(bands[i]), dt, [.12,.07,.025][i], [.9,.45,.18][i]);
      });
      let energy = 0, weighted = 0, flux = 0;
      const spectrum = p.spectrum;
      if (spectrum && previous.length !== spectrum.length) { previous = new Float32Array(spectrum.length); primed = false; }
      if (p.playing && spectrum?.length) {
        for (let i = 0; i < spectrum.length; i++) {
          const sample = spectrum[i] / 255;
          energy += sample; weighted += sample * i / spectrum.length;
          flux += Math.max(0, sample - previous[i]); previous[i] = sample;
        }
        flux /= spectrum.length; energy /= spectrum.length;
        value.centroid = follow(value.centroid, energy > .001 ? weighted / (energy * spectrum.length) : 0, dt, .1, .4);
      } else { previous.fill(0); primed = false; }
      const bandEnergy = clamp((clamp(bands[0]) * .42 + clamp(bands[1]) * .38 + clamp(bands[2]) * .2));
      value.fastEnergy = follow(value.fastEnergy, bandEnergy, dt, .05, .2);
      value.slowEnergy = follow(value.slowEnergy, bandEnergy, dt, 1.6, 3.5);
      value.silence = follow(value.silence, bandEnergy < .018 ? 1 : 0, dt, .4, .12);
      value.onset *= Math.exp(-dt / .12); value.onsetConfidence *= Math.exp(-dt / .25);
      const now = Number(p.nowSeconds) || 0, threshold = Math.max(.012, baseline * 1.7 + .006);
      if (primed && p.playing && bandEnergy > .035 && energy > .008 && flux > threshold && now - lastOnset >= .24) {
        value.onset = clamp((flux - threshold) * 7);
        value.onsetConfidence = clamp((flux - threshold) / Math.max(.025, threshold * 2));
        lastOnset = now; value.eventSequence++;
      }
      baseline = follow(baseline, flux, dt, .18, .7);
      primed = !!p.playing && !!spectrum?.length;
      if (!p.playing) { value.onset = 0; value.onsetConfidence = 0; }
      estimator.update(p);
      return value;
    }
    return { update, reset, value, suspend: () => { primed = false; value.onset = value.onsetConfidence = 0; estimator.reset(); } };
  }
  const api = { create, follow, ...create(), source: '歌曲经音效、EQ 与声场后，主音量和峰值保护前，不包含白噪音' };
  if (typeof module === 'object' && module.exports) module.exports = { create, follow };
  else root.AudioVisualFeatures = api;
})(typeof window === 'object' ? window : globalThis);

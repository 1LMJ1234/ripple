/* Logarithmic sweep, transfer estimate and room correction. The worklet never
   streams microphone audio into the playback graph. Only aggregate results
   leave the analysis worker. Also usable from Node for signal regression. */
(function (root) {
  'use strict';
  const frequencies = Object.freeze([63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000]);
  const target = [1.8, 1.4, 1, .65, .35, .12, 0, -.15, -.36, -.65, -1.05, -1.6];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, Number.isFinite(x) ? x : a));
  const db = x => 20 * Math.log10(Math.max(1e-10, x));
  const round = n => Math.round(n * 100) / 100;
  const median = values => {
    const a = values.filter(Number.isFinite).sort((a, b) => a - b);
    const n = a.length;
    return n ? (a[n >> 1] + a[(n - 1) >> 1]) * .5 : null;
  };
  const positionNames = Object.freeze(['常坐位置', '左侧约 30 厘米', '右侧约 30 厘米']);
  function fail(code) { throw new Error(code); }
  function level(samples, from, to) {
    let total = 0, peak = 0;
    for (let i = from; i < to; i++) {
      const x = samples[i];
      if (!Number.isFinite(x)) fail('incomplete');
      peak = Math.max(peak, Math.abs(x));
      total += x * x;
    }
    return { rms: Math.sqrt(total / Math.max(1, to - from)), peak };
  }

  function layout(rate) {
    if (!(rate >= 22050 && rate <= 192000 && Number.isInteger(rate))) fail('format');
    const frames = seconds => Math.round(seconds * rate);
    const head = frames(.66), check = frames(.38), main = frames(1.61);
    const length = frames(1.03), slot = length + frames(.61);
    // The interval between repeats can reveal a drifting clock or a moving mic.
    return {rate, head, check, main, slot, length, total: main + slot * 4,
      start: [0, 1, 2, 3].map(i => main + i * slot)};
  }
  function sweep(rate, count, lo, hi, amplitude) {
    const wave = new Float32Array(count);
    const k = Math.log(hi / lo) / count, a = (2 * Math.PI * lo) / (rate * k);
    for (let i = 0; i < count; i++) {
      const envelope = clamp(Math.min(i, count - i - 1) / (.026 * rate), 0, 1);
      wave[i] = amplitude * Math.sin(a * Math.expm1(k * i)) * (.5 - .5 * Math.cos(Math.PI * envelope));
    }
    return wave;
  }
  function signal(rate, peak) {
    const frame = layout(rate);
    if (!(peak >= .0001 && peak <= .04)) fail('volume');
    const pilot = sweep(rate, frame.check, 340, 2600, peak * .32);
    const chirp = sweep(rate, frame.length, 40, Math.min(14500, rate * .43), peak);
    return { frame, chirp, pilot };
  }

  // Radix-2 FFT, with a reusable reference for all four passes.
  function fft(real, imag, inverse = false) {
    const n = real.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const r = real[j], m = imag[j];
        real[j] = real[i]; imag[j] = imag[i];
        real[i] = r; imag[i] = m;
      }
    }
    for (let size = 2; size <= n; size *= 2) {
      const angle = (inverse ? 2 : -2) * Math.PI / size;
      const c = Math.cos(angle), s = Math.sin(angle), half = size >> 1;
      for (let i = 0; i < n; i += size) {
        let wr = 1, wi = 0;
        for (let j = i; j < i + half; j++) {
          const k = j + half, a = real[k] * wr - imag[k] * wi, b = real[k] * wi + imag[k] * wr;
          real[k] = real[j] - a; imag[k] = imag[j] - b;
          real[j] += a; imag[j] += b;
          const next = wr * c - wi * s;
          wi = wr * s + wi * c; wr = next;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { real[i] /= n; imag[i] /= n; }
  }
  function transfer(chirp, slot, rate) {
    const n = 2 ** Math.ceil(Math.log2(slot));
    const xr = new Float64Array(n), xi = new Float64Array(n);
    const yr = new Float64Array(n), yi = new Float64Array(n);
    xr.set(chirp); fft(xr, xi);
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, xr[i] ** 2 + xi[i] ** 2);
    for (let i = 0; i < n; i++) {
      const f = Math.min(i, n - i) * rate / n;
      // Taper the inverse at both edges. Avoid amplifying unexcited bins.
      const mask = clamp((f - 38) / 18, 0, 1) * clamp((Math.min(14200, rate * .42) - f) / 2700, 0, 1);
      const scale = mask / (xr[i] ** 2 + xi[i] ** 2 + peak * 1e-6);
      xr[i] *= scale; xi[i] *= -scale;
    }
    return function estimate(samples) {
      yr.fill(0); yi.fill(0); yr.set(samples); fft(yr, yi);
      for (let i = 0; i < n; i++) {
        const r = yr[i] * xr[i] - yi[i] * xi[i];
        yi[i] = yr[i] * xi[i] + yi[i] * xr[i]; yr[i] = r;
      }
      fft(yr, yi, true);
      let at = 0;
      for (let i = 1; i < rate * .405; i++) if (Math.abs(yr[i]) > Math.abs(yr[at])) at = i;
      // A late, unrelated sound does not define the acoustic origin.
      if (Math.abs(yr[at]) < 1e-6) fail('weak');
      const noise = level(yr, Math.floor(rate * .74), Math.floor(rate * .95)).rms;
      const coherence = db(Math.abs(yr[at]) / Math.max(1e-11, noise));
      if (coherence < 27) fail('inconsistent');
      for (let i = 0; i < at; i++) {
        if (Math.abs(yr[i]) >= Math.abs(yr[at]) * .54) { at = i; break; }
      }
      const tail = reflections(yr, at, rate, noise);
      // Preserve negative-time filter ringing, including low-latency wrap.
      const before = Math.round(rate * .05), after = Math.round(rate * .165);
      const pad = new Float64Array(before + after);
      for (let i = -before; i < after; i++) {
        const shape = clamp(Math.min((i + before) / (before * .5), (after - i) / (after * .25)), 0, 1);
        pad[i + before] = yr[(at + i + n) % n] * (.5 - .5 * Math.cos(Math.PI * shape));
      }
      yr.fill(0); yi.fill(0); yr.set(pad); fft(yr, yi);
      // Average power over 1/3 octave to avoid fitting individual comb nulls.
      const bands = frequencies.map(f => {
        if (f > rate * .355) return null;
        const low = Math.round(f / 1.122462 * n / rate), high = Math.round(f * 1.122462 * n / rate);
        let sum = 0;
        for (let i = low; i <= high; i++) sum += yr[i] ** 2 + yi[i] ** 2;
        return db(Math.sqrt(sum / (high - low + 1)));
      });
      return { bands, arrival: at * 1000 / rate, coherence, ...tail };
    };
  }

  // Times are relative to the direct arrival. A short, noisy capture cannot
  // establish a reliable RT60. Report measured -5 to -25 dB duration only.
  function reflections(ir, at, rate, noise) {
    const ms = x => Math.round(rate * x / 1000);
    const energy = (a, b) => {
      let sum = 0;
      for (let j = a; j < b; j++) sum += ir[(j + ir.length) % ir.length] ** 2;
      return Math.max(0, sum - noise ** 2 * (b - a));
    };
    const direct = energy(at - ms(1), at + ms(1.5));
    const half = ms(.35);
    let strongest = 0, where = 0;
    for (let i = at + ms(2.5); i < at + ms(64); i += Math.max(1, ms(.2))) {
      const e = energy(i - half, i + half);
      if (e > strongest) { strongest = e; where = i; }
    }
    const strength = db(Math.sqrt(strongest / Math.max(1e-12, direct)));
    const valid = strength >= -23 && strongest > (noise ** 2 * rate * .025);
    // Reverse-integrated energy, excluding the noise-dominated tail.
    const tail = new Float64Array(180);
    let last = 0;
    for (let i = 0; i < tail.length; i++) {
      tail[i] = energy(at + ms(i), at + ms(i + 1));
      if (tail[i] > noise ** 2 * ms(1) * 4 && tail[i] > direct * 1e-7) last = i;
    }
    for (let i = last - 1; i >= 0; i--) tail[i] += tail[i + 1];
    let begin, end;
    for (let i = 0; i <= last; i++) {
      if (begin === undefined && tail[i] < tail[0] * .31623) begin = i;
      if (tail[i] < tail[0] * .0031623) { end = i; break; }
    }
    const decay = end - begin;
    return {
      reflectionMs: valid ? (where - at) * 1000 / rate : null,
      reflectionDb: valid ? strength : null,
      decayMs: Number.isFinite(decay) && decay >= 8 && last - end >= 2 ? decay : null,
      lateRatio: round(clamp((tail[0] - direct) / Math.max(1e-12, tail[0]), 0, 1))
    };
  }

  function analyse(samples, rate, peak) {
    const {frame, chirp} = signal(rate, peak);
    if (!(samples instanceof Float32Array) || samples.length !== frame.total) fail('incomplete');
    const quiet = level(samples, Math.round(.15 * rate), frame.head);
    if (quiet.rms > .018 || quiet.peak > .2) fail('noise');
    const estimate = transfer(chirp, frame.slot, rate);
    const responses = frame.start.map(start => {
      const pass = samples.subarray(start, start + frame.slot);
      const measured = level(pass, 0, pass.length);
      if (measured.peak > .91) fail('clip');
      const snr = db(measured.rms / Math.max(quiet.rms, .000001));
      if (snr < 12 || measured.rms < .000035) fail('weak');
      return { snr, ...estimate(pass) };
    });
    const channels = [0, 1].map(c => {
      const a = responses[c], b = responses[c + 2];
      const differences = a.bands.map((x, i) => x === null ? null : Math.abs(x - b.bands[i]));
      const drift = Math.abs(a.arrival - b.arrival);
      if (median(differences) > 2.6 || differences.filter(d => d > 5).length >= 5 || drift > 4.5) fail('inconsistent');
      const bands = a.bands.map((x, i) => x === null ? null : round((x + b.bands[i]) * .5));
      const reflection = a.reflectionMs != null && b.reflectionMs != null && Math.abs(a.reflectionMs - b.reflectionMs) < 1.9;
      const decay = a.decayMs != null && b.decayMs != null && Math.abs(a.decayMs - b.decayMs) < 28;
      return { bands, unstable: differences.map(d => d === null || d > 3),
        arrival: round((a.arrival + b.arrival) * .5), drift: round(drift),
        snr: round(Math.min(a.snr, b.snr)),
        reflectionMs: reflection ? round((a.reflectionMs + b.reflectionMs) * .5) : null,
        reflectionDb: reflection ? round((a.reflectionDb + b.reflectionDb) * .5) : null,
        decayMs: decay ? Math.round((a.decayMs + b.decayMs) * .5) : null,
        lateRatio: round((a.lateRatio + b.lateRatio) * .5),
        level: round(median(bands.slice(4, 9))) };
    });
    const offsetDb = round(channels[0].level - channels[1].level);
    const offsetMs = round(channels[0].arrival - channels[1].arrival);
    if (Math.abs(offsetDb) > 12 || Math.abs(offsetMs) > 8) fail('imbalance');
    return { channels, rate, offsetDb, offsetMs, noiseDb: round(db(quiet.rms)) };
  }

  function combine(points, processed = false) {
    const professional = points.length === 3;
    if (!professional && points.length !== 1) fail('incomplete');
    const channels = points.flatMap(p => p.channels);
    if (channels.some(ch => !Number.isFinite(ch.level) || ch.bands.length !== frequencies.length)) fail('incomplete');
    const leastSnr = Math.min(...channels.map(c => c.snr));
    const raw = channels.map(c => c.bands.map(x => x == null ? null : round(x - c.level)));
    const measured = frequencies.map((_, i) => {
      const val = median(raw.map(row => row[i]));
      return val == null ? null : round(val);
    });
    const unstable = frequencies.map((f, i) => {
      const values = points.map((point, p) => median([raw[2*p][i], raw[2*p+1][i]]));
      const available = values.every(x => x !== null);
      const wide = Math.max(...values) - Math.min(...values) > 5.5;
      const flips = Math.max(...values) > target[i] + 1.4 && Math.min(...values) < target[i] - 1.4;
      return !available || wide || flips || channels.some(c => c.unstable[i]) ||
        (leastSnr < 18 && (f < 120 || f > 4000)) || (processed && (f < 140 || f > 4200));
    });
    const confidence = clamp((leastSnr - 10) / 18, .25, 1) * (processed ? .5 : 1) * (professional ? 1 : .72);
    const correction = measured.map((actual, i) => {
      if (actual == null || unstable[i]) return 0;
      const diff = target[i] - actual;
      if (Math.abs(diff) <= .85 || diff > 6) return 0;
      // Only support a broad, repeatable dip. A single deep null is left alone.
      if (diff > 0 && (!professional || ![i - 1, i + 1].some(k =>
        measured[k] != null && !unstable[k] && target[k] - measured[k] > 1))) return 0;
      const taper = frequencies[i] > 4000 || frequencies[i] < 90 ? .56 : 1;
      return round(clamp(diff * confidence * taper * .59, -4.5, 1.2));
    });
    const first = points[0];
    const stable = !processed && leastSnr >= 18 && first.channels.every(c => c.drift <= .25);
    const agree = points.every(p => Math.abs(p.offsetDb - first.offsetDb) < 4);
    // A built-in mic isn't necessarily near the listener. Use it for
    // conservative overall EQ. Only a centred, repeatable reference can set
    // channel timing. Delay the earlier speaker, never advance the other.
    const trim = stable && agree ? clamp(first.offsetDb * (professional ? .75 : .2), -2.4, 2.4) : 0;
    const delay = stable && professional && Math.abs(first.offsetMs) <= 2.8
      ? clamp(first.offsetMs, -1.8, 1.8) : 0;
    const decayMs = median(channels.map(c => c.decayMs));
    const reflections = channels.filter(c => c.reflectionMs != null);
    const lateRatio = median(channels.map(c => c.lateRatio)) || 0;
    const uncertainty = unstable.filter(Boolean).length;
    if (uncertainty >= 9) fail('inconsistent');
    return {
      pointCount: points.length, rate: first.rate, processed, snrDb: round(leastSnr),
      measured, correction, unstable, offsetDb: first.offsetDb, offsetMs: first.offsetMs,
      trim: [round(-Math.max(0, trim)), round(Math.min(0, trim))],
      delay: [round(-Math.min(0, delay)), round(Math.max(0, delay))],
      reflectionMs: median(reflections.map(c => c.reflectionMs)),
      reflectionDb: median(reflections.map(c => c.reflectionDb)),
      decayMs, lateRatio: round(lateRatio),
      constrained: processed || leastSnr < 18 || uncertainty > 3,
      timing: stable && professional && Math.abs(first.offsetMs) <= 2.8,
      positions: points.map(p => ({
        level: round(p.offsetDb), arrival: round(p.offsetMs), noise: round(p.noiseDb),
        channels: p.channels.map(c => ({snr: c.snr, reflectionMs: c.reflectionMs, decayMs: c.decayMs,
          bands: c.bands.map(v => v == null ? null : round(v - c.level))}))
      }))
    };
  }

  const recipes = Object.freeze({
    neutral: { title:'自然原声', hint:'保留原有音色与空间', width:10, depth:5, focus:0, bass:0 },
    voice:   { title:'人声清晰', hint:'收窄两侧，突出人声', width:0, depth:3, focus:78, bass:-.65 },
    live:    { title:'现场环绕', hint:'人声在前，乐器铺开', width:82, depth:57, focus:24, bass:.32 },
    cinema:  { title:'影院空间', hint:'拉开远近，增强低音', width:66, depth:91, focus:12, bass:1.38 }
  });
  function proposals(result) {
    // A lively room needs less artificial return than an absorptive one.
    const space = clamp(1 - .58 * result.lateRatio - (result.decayMs || 0) / 800, .48, 1);
    const bass = Math.max(...result.correction.slice(0,4).map(v=>-v));
    const intensity = result.constrained ? 65 : 100;
    return Object.fromEntries(Object.entries(recipes).map(([id,r]) => [id, {
      amount:intensity, depth:Math.round(r.depth * space), width:Math.round(r.width * (.76 + space * .24)),
      focus:r.focus, bass:round(r.bass > 0 ? r.bass * clamp(1 - bass / 6, .23, 1) : r.bass)
    }]));
  }
  const api = { frequencies, positionNames, target:Object.freeze(target), signal, layout, analyse, combine, recipes, proposals };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RoomAcoustics = api;
})(globalThis);

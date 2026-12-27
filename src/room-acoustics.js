/* Logarithmic sweep, transfer estimate and room correction. The worklet never
   streams microphone audio into the playback graph. Only aggregate results
   leave the analysis worker. Also usable from Node for signal regression. */
(function (root) {
  'use strict';
  const frequencies = Object.freeze([63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000]);
  const target = [1.8, 1.4, 1, .65, .35, .12, 0, -.15, -.36, -.65, -1.05, -1.6];
  const detailGrid = Array.from({length:209}, (_, i) => 48 * 2 ** (i / 32));
  const analysisBands = frequencies.concat(detailGrid);
  const localBins = frequencies.map(f => detailGrid.map((x, i) => Math.abs(Math.log2(x / f)) <= 1/6 ? i : -1)
    .filter(i => i >= 0));
  const maxResonances = 4;
  const pilotGain = .32;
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
    let total = 0, peak = 0, sum = 0;
    for (let i = from; i < to; i++) {
      const x = samples[i];
      if (!Number.isFinite(x)) fail('incomplete');
      peak = Math.max(peak, Math.abs(x));
      total += x * x; sum += x;
    }
    const count = Math.max(1, to - from);
    return { rms: Math.sqrt(total / count), mean: sum / count, peak };
  }

  // DC bias can change when the input gate opens. Remove it independently
  // on every block, leaving the original samples intact for rail/PCM checks.
  function centred(samples, {mean, rms}) {
    if (Math.abs(mean) <= .01 * rms) return samples;
    const copy = samples.slice();
    for (let i = 0; i < copy.length; i++) copy[i] -= mean;
    return copy;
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
    if (!(Number.isFinite(peak) && peak >= .00005 && peak <= .04)) fail('volume');
    const pilot = sweep(rate, frame.check, 340, 2600, peak * pilotGain);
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
  // Identify strong, stationary lines from the quiet preamble. Never notch
  // playback: regress the corresponding sine/cosine only on the analysis copy.
  // A spectral peak on the sweep itself is not evidence of background hum.
  function ambientFilter(quiet, rms, rate, real, imag) {
    const n = real.length, size = quiet.length;
    for (let i = 0; i < size; i++) real[i] = quiet[i] * (.5 - .5 * Math.cos(2 * Math.PI * i / size));
    fft(real, imag);
    const power = i => real[i] ** 2 + imag[i] ** 2;
    const lines = [];
    const floor = (rms * size * .065) ** 2;
    for (let i = Math.ceil(34 * n / rate); i < .42 * n; i++) {
      const centre = power(i);
      if (centre <= floor || centre <= power(i - 1) || centre < power(i + 1)) continue;
      const left = Math.log(power(i - 1) / centre), right = Math.log(power(i + 1) / centre);
      const offset = .5 * (left - right) / (left + right);
      const w = (i + offset) * 2 * Math.PI / n;
      lines.push({cos:Math.cos(w), sin:Math.sin(w), amplitude:4 * Math.sqrt(centre) / size});
    }
    lines.sort((a, b) => b.amplitude - a.amplitude);
    return samples => {
      let output = samples;
      for (const {cos, sin, amplitude} of lines.slice(0, 6)) {
        let x = 1, y = 0, a = 0, b = 0, halfA, halfB;
        // Check both halves independently. Reject a moving tone, speech or
        // an isolated crossing with the probe instead of fitting it away.
        for (let i = 0; i < samples.length; i++) {
          if (i === (samples.length >> 1)) { halfA = a; halfB = b; }
          a += x * output[i]; b += y * output[i];
          const next = cos*x - sin*y;
          y = sin*x + cos*y; x = next;
        }
        const total = Math.hypot(a, b), expected = samples.length * amplitude / 2;
        if (total < expected * .55 || total > expected * 1.6 ||
            Math.hypot(2*halfA - a, 2*halfB - b) > .32 * total) continue;
        if (output === samples) output = samples.slice();
        x = 2*a / samples.length; y = -2*b / samples.length;
        for (let i = 0; i < output.length; i++) {
          output[i] -= x;
          const next = cos*x - sin*y;
          y = sin*x + cos*y; x = next;
        }
      }
      return output;
    };
  }

  function transfer(chirp, slot, rate, quiet, rms) {
    const n = 2 ** Math.ceil(Math.log2(slot));
    const xr = new Float64Array(n), xi = new Float64Array(n);
    const yr = new Float64Array(n), yi = new Float64Array(n);
    const clean = ambientFilter(quiet, rms, rate, yr, yi);
    const initialNoise = level(clean(quiet), 0, quiet.length).rms;
    const emitted = level(chirp, 0, chirp.length).rms;
    xr.set(chirp); fft(xr, xi);
    let peak = 0, response = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, xr[i] ** 2 + xi[i] ** 2);
    for (let i = 0; i < n; i++) {
      const f = Math.min(i, n - i) * rate / n;
      // Taper the inverse at both edges. Avoid amplifying unexcited bins.
      const mask = clamp((f - 38) / 18, 0, 1) * clamp((Math.min(14200, rate * .42) - f) / 2700, 0, 1);
      const scale = mask / (xr[i] ** 2 + xi[i] ** 2 + peak * 1e-6);
      response += (xr[i] ** 2 + xi[i] ** 2) * scale;
      xr[i] *= scale; xi[i] *= -scale;
    }
    return function estimate(pass) {
      const samples = clean(pass);
      const sound = level(samples, 0, samples.length);
      // With 610 ms between probes and at most 405 ms of transport
      // delay, the last 100 ms also monitor newly arrived background noise.
      const tailNoise = level(samples, slot - Math.round(rate * .1), slot).rms;
      const cleanNoise = Math.max(initialNoise, tailNoise);
      const energy = (sound.rms ** 2 - cleanNoise ** 2) * slot / chirp.length;
      const roughSnr = db(Math.sqrt(Math.max(0, energy)) / Math.max(.0000005, cleanNoise));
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
      const directRms = emitted * Math.abs(yr[at]) * n / response;
      if (Math.max(energy, directRms ** 2) < .000003 ** 2) fail('weak');
      if (coherence < 27) fail('inconsistent');
      for (let i = 0; i < at; i++) {
        if (Math.abs(yr[i]) >= Math.abs(yr[at]) * .54) { at = i; break; }
      }
      const tail = reflections(yr, at, rate, noise);
      // On a noisy recording integrate the direct sound and early reflections
      // without accumulating a long tail of unrelated room noise. Use the
      // same taper off the impulse to estimate noise separately in each band.
      const noisy = roughSnr < 12;
      const before = Math.round(rate * (noisy ? .009 : .05));
      const after = Math.round(rate * (noisy ? .047 : .165));
      const size = 2 ** Math.ceil(Math.log2(rate * .6));
      const real = new Float64Array(size), imag = new Float64Array(size);
      function spectrum(position, direction = 1) {
        real.fill(0); imag.fill(0);
        for (let i = -before; i < after; i++) {
          const shape = clamp(Math.min((i + before) / (before * .5), (after - i) / (after * .25)), 0, 1);
          real[i + before] = yr[(position + direction * i + n) % n] * (.5 - .5 * Math.cos(Math.PI * shape));
        }
        fft(real, imag);
        // Average power over 1/3 octave for the broad response. Keep a
        // denser trace for locating peaks, never for filling nulls.
        return analysisBands.map((f, index) => {
          if (f > rate * .355) return null;
          const fine = index >= frequencies.length, span = Math.max(2.3, f * (f > 315 ? .032 : .018));
          const low = Math.round((fine ? f - span : f / 1.122462) * size / rate);
          const high = Math.round((fine ? f + span : f * 1.122462) * size / rate);
          let sum = 0;
          for (let i = low; i <= high; i++) sum += real[i] ** 2 + imag[i] ** 2;
          return sum / (high - low + 1);
        });
      }
      const power = spectrum(at);
      // Keep even the last high-frequency bin inside the recorded slot.
      const background = spectrum(at + Math.round(rate * (at > .29 * rate ? -.235 : .25)));
      // A timed burst can repeat at the same point in successive sweeps.
      // Unlike a room mode, its inverse response extends BEFORE direct sound.
      // Leave a short guard for the inverse filter's own pre-ringing.
      const precursor = spectrum(at - before - Math.round(.010 * rate), -1);
      // Low frequencies arrive early in a log sweep. Their longer usable
      // tail also catches periodic motor noise between the other windows.
      const late = spectrum(at + Math.round(rate * .4));
      const margin = power.map((p, i) => p == null ? null :
        db(Math.sqrt(p / Math.max(1e-20, background[i], precursor[i], analysisBands[i] <= 400 ? late[i] : 0))));
      const bands = power.map((p, i) => p == null ? null : db(Math.sqrt(Math.max(p * .65, p - background[i]))));
      const detail = bands.splice(frequencies.length), floorDb = margin.splice(frequencies.length);
      return { bands, margin, detail, floorDb, arrival: at * 1000 / rate, coherence, directRms, energy, cleanNoise, ...tail };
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

  // An upstream converter may clip before its signal is attenuated.
  // Check only the active sweep, never its delay, taper or settling tail.
  function checkCapture(samples, frame, arrival, peak) {
    const guard = Math.round(.05 * frame.rate);
    const start = Math.round(arrival * frame.rate / 1000) + guard;
    const end = start + frame.length - 2 * guard;
    let plateau = 0, flat = 0, silence = 0, pcm16 = true;
    for (let i = start; i < end; i++) {
      const x = samples[i];
      if (pcm16 && !Number.isInteger(x * 32768)) pcm16 = false;
      silence = x === 0 ? silence + 1 : 0;
      if (silence >= .04 * frame.rate) fail('incomplete');
      flat = Math.abs(x) >= .995 * peak && x === samples[i - 1] ? flat + 1 : 0;
      if (flat >= 2) plateau++;
    }
    // With very quiet 16-bit capture several adjacent samples naturally
    // share the same code. A digital zero floor is not infinite precision.
    if ((!pcm16 || peak * 32768 > 64) && plateau > (end - start) * .025) fail('clip');
    return pcm16 ? 1 / (32768 * Math.sqrt(12)) : .0000005;
  }

  // Some drivers change gain without reporting AGC. At these two points
  // the sweep is still below 1 kHz, so a fourth difference mostly measures
  // the much higher-frequency noise floor. Require a visible floor and the
  // same large decrease across all four passes before limiting correction.
  function gainDrop(pass, rate, arrival) {
    const power = offset => {
      const start = Math.round(rate * (arrival / 1000 + offset)), count = Math.round(.10 * rate);
      let sum = 0;
      for (let i = start; i < start + count; i++) {
        const x = pass[i] - 4 * pass[i-1] + 6 * pass[i-2] - 4 * pass[i-3] + pass[i-4];
        sum += x * x;
      }
      return sum / count;
    };
    const early = power(.04), middle = power(.45);
    if (middle <= 1e-12 || early <= middle * 10 ** .55) return false;
    // Broadband rustling can happen to subside on every pass. Reject a
    // large intervening rise and require a steady slope for smaller drops.
    const between = power(.245);
    if (early > middle * 10 ** .7) return between < early * 1.6 && middle < between * 1.6;
    return early > between * 1.35 && between > middle * 1.35;
  }

  // In very quiet or quantised captures there may be no background to
  // track. The pilot plays at a known fraction of the sweep level. Compare
  // the same octave range, correcting for each sweep's rate and arrival.
  // Acoustic cancellation can make the pilot quieter, so only excess gain
  // is evidence. Demand a clear pilot to avoid measuring the noise floor.
  function raisedPilot(samples, frame, responses, noise) {
    function band(start, length, lo, hi, arrival, from = 490, to = 1800) {
      const at = hz => Math.round(start + arrival * frame.rate / 1000 +
        length * Math.log(hz / lo) / Math.log(hi / lo));
      const {rms, mean} = level(samples, at(from), at(to));
      return Math.sqrt(Math.max(0, rms * rms - mean * mean));
    }
    const arrival = median(responses.map(r => r.arrival));
    const pilot = band(frame.head, frame.check, 340, 2600, arrival);
    if (pilot < Math.max(6 * noise, 1e-6)) return false;
    const mean = responses.reduce((sum, r, i) => sum + band(frame.start[i], frame.length,
      40, Math.min(14500, frame.rate * .43), r.arrival), 0) / responses.length;
    if (mean <= 0 || pilot <= mean * pilotGain * 10 ** .35) return false;
    // A brief sound during the pilot should not invalidate a clean capture.
    const edges = [490, 760, 1170, 1800];
    return edges.slice(1).every((to, i) =>
      band(frame.head, frame.check, 340, 2600, arrival, edges[i], to) > mean * pilotGain * 10 ** .2);
  }

  function analyse(samples, rate, peak) {
    const {frame, chirp} = signal(rate, peak);
    if (!(samples instanceof Float32Array) || samples.length !== frame.total) fail('incomplete');
    const head = samples.subarray(Math.round(.15 * rate), frame.head);
    const raw = level(head, 0, head.length);
    if (raw.rms > .018 || raw.peak > .2) fail('noise');
    const quiet = centred(head, raw);
    const noise = level(quiet, 0, quiet.length).rms;
    const estimate = transfer(chirp, frame.slot, rate, quiet, noise);
    const responses = frame.start.map(start => {
      const pass = samples.subarray(start, start + frame.slot);
      const measured = level(pass, 0, pass.length);
      if (measured.peak > .91) fail('clip');
      if (measured.rms < .0000015) fail('weak');
      // An isolated click can dominate one pass without clipping the ADC.
      // Reject it before deriving a channel level or a delay from that pass.
      if (measured.peak > measured.rms * 20) fail('inconsistent');
      const response = estimate(centred(pass, measured));
      const floor = checkCapture(pass, frame, response.arrival, measured.peak);
      const {energy, directRms, cleanNoise, coherence} = response;
      const background = Math.max(cleanNoise, floor);
      // With a loud fan, subtracting two similar powers is ill-conditioned.
      // Fall back to the matched impulse only with independent band evidence.
      const signalPower = clamp(energy, directRms ** 2, 2 * directRms ** 2);
      const snr = db(Math.sqrt(signalPower) / background);
      if (snr < -14 || (snr < 10 && coherence < 34) ||
          (snr < -3 && (coherence < 38 || median(response.margin.slice(4, 9)) < 7))) fail('weak');
      return { snr, ...response, gainDrop:floor < 1e-6 && gainDrop(pass, rate, response.arrival) };
    });
    const channels = [0, 1].map(c => {
      const a = responses[c], b = responses[c + 2];
      const differences = a.bands.map((x, i) => x === null ? null : Math.abs(x - b.bands[i]));
      const drift = Math.abs(a.arrival - b.arrival);
      if (median(differences) > 2.6 || differences.filter(d => d > 5).length >= 5 || drift > 4.5) fail('inconsistent');
      const bands = a.bands.map((x, i) => x === null ? null : round((x + b.bands[i]) * .5));
      const reflection = a.reflectionMs != null && b.reflectionMs != null && Math.abs(a.reflectionMs - b.reflectionMs) < 1.9;
      const decay = a.decayMs != null && b.decayMs != null && Math.abs(a.decayMs - b.decayMs) < 28;
      const snr = Math.min(a.snr, b.snr);
      if (snr < 10 && (median(differences) > 1.25 || drift > .5)) fail('inconsistent');
      const margin = a.margin.map((x, i) => x == null ? null : round(Math.min(x, b.margin[i])));
      const detail = a.detail.map((x, i) => Math.min(a.floorDb[i], b.floorDb[i]) >= 12 &&
        Math.abs(x - b.detail[i]) <= 1.3 ? round((x + b.detail[i]) / 2) : null);
      const reference = median(margin.slice(4, 9));
      const unstable = differences.map((d, i) => {
        const bins = localBins[i];
        // A strong timed whistle may dominate the octave average while most
        // finer bins in it are contaminated. Don't cut the whole octave.
        const contaminated = margin[i] < 12 && margin[i] + 5 < reference &&
          bins.length > 0 && bins.filter(j => detail[j] != null).length <= bins.length / 2;
        if (contaminated || (margin[i] != null && margin[i] < 4)) bands[i] = null;
        return contaminated || d === null || margin[i] < 7 || d > (snr < 12 ? 1.6 : 3);
      });
      if (bands.slice(4, 9).filter(Number.isFinite).length < 3) fail('inconsistent');
      return { bands, margin, detail, unstable,
        repeatDb: differences.map(d => d == null ? null : round(d)),
        arrival: round((a.arrival + b.arrival) * .5), drift: round(drift),
        snr: round(snr),
        reflectionMs: reflection ? round((a.reflectionMs + b.reflectionMs) * .5) : null,
        reflectionDb: reflection ? round((a.reflectionDb + b.reflectionDb) * .5) : null,
        decayMs: decay ? Math.round((a.decayMs + b.decayMs) * .5) : null,
        lateRatio: round((a.lateRatio + b.lateRatio) * .5),
        level: round(median(bands.slice(4, 9))) };
    });
    const offsetDb = round(channels[0].level - channels[1].level);
    // L and R start one slot apart. Consistent clock drift between passes
    // would otherwise appear to be part of the speaker distance difference.
    const delta = [0, 1].map(c => responses[c + 2].arrival - responses[c].arrival);
    const clock = Math.max(...delta.map(Math.abs)) <= .65 && Math.abs(delta[0] - delta[1]) <= .08
      ? (delta[0] + delta[1]) / 4 : 0;
    const offsetMs = round(channels[0].arrival - channels[1].arrival + clock);
    if (Math.abs(offsetDb) > 12 || Math.abs(offsetMs) > 8) fail('imbalance');
    return { channels, rate, offsetDb, offsetMs, noiseDb: round(db(noise)),
      gainRiding:responses.every(r => r.gainDrop) || raisedPilot(samples, frame, responses, noise) };
  }

  // Same peaking response as the playback graph. A broad peak often
  // spans two or three bands, whose filters also act on one another.
  const filterQ = frequency => frequency < 400 ? 1.66 : 1.34;
  function filterDb(rate, frequency, filter) {
    const w = 2 * Math.PI * frequency / rate;
    const w0 = 2 * Math.PI * Math.min(filter.frequency, rate * .45) / rate;
    const alpha = Math.sin(w0) / (2 * filter.q), a = 10 ** (filter.db / 40);
    const phase = (Math.cos(w) - Math.cos(w0)) ** 2;
    const amplitude = (alpha * Math.sin(w)) ** 2;
    return 10 * Math.log10((phase + amplitude * a * a) / (phase + amplitude / (a * a)));
  }
  // This is the same cascade evaluated during fitting and rendered by
  // RoomCorrection. User-selected voicing remains a separate playback step.
  function correctionFilters(result, mix) {
    const modes = [];
    if (!result.processed && Array.isArray(result.resonances) &&
        Number.isInteger(result.rate) && result.rate >= 22050 && result.rate <= 192000) {
      for (const mode of result.resonances.slice(0, maxResonances)) {
        if (!mode || ![mode.frequency, mode.q, mode.db].every(Number.isFinite) ||
            mode.frequency < 57 || mode.frequency > 3500 || mode.q < 3 || mode.q > 9 || mode.db >= 0 ||
            modes.some(other => Math.abs(Math.log2(other.frequency / mode.frequency)) < .39)) continue;
        const mid = mode.frequency > 315;
        if (mid && (result.pointCount !== 3 || !(result.snrDb >= 18))) continue;
        if (modes.filter(p => (p.frequency > 315) === mid).length >= 2) continue;
        const floor = mid ? -2.5 : result.pointCount === 3 ? -6 : -4.5;
        modes.push({frequency:mode.frequency, q:mode.q, db:Math.max(floor, mode.db) * mix});
      }
    }
    const filters = frequencies.map((frequency, i) => {
      let db = Number.isFinite(result.correction?.[i]) ? clamp(result.correction[i], -6, 1.2) * mix : 0;
      if (modes.length && frequency <= 4000) {
        // Reallocate an existing broad cut to the actual peak instead of
        // stacking both filters. Don't boost back into a nearby dip.
        const narrow = modes.reduce((s, mode) => s + filterDb(result.rate, frequency, mode), 0);
        const distance = Math.min(...modes.map(mode => Math.abs(Math.log2(frequency / mode.frequency))));
        if (db < 0) db = Math.min(0, db - narrow) * clamp((distance - .16) / .23, 0, 1);
        else if (narrow < -.3 * mix) db = 0;
      }
      return {frequency, db, q:filterQ(frequency)};
    });
    filters.push(...modes);
    if (mix && Array.isArray(result.resonances) && Number.isInteger(result.rate)) {
      // Bound overlapping bands even if none of the peaks is narrow.
      // Legacy profiles have no resonances field and keep their saved sound.
      const cuts = filters.filter(f => f.db < 0);
      const budget = result.pointCount === 3 && !result.processed ? 6 : 4.5;
      // Broad filters have overlapping shoulders even on an isolated peak.
      // Allow 0.3 dB for those tails, never for a narrow resonance.
      const limit = (budget + (modes.length ? 0 : .3)) * mix;
      if (-cuts.reduce((sum, f) => sum + f.db, 0) <= limit) return filters;
      // Reduce only the filters contributing at each offending frequency.
      // A large overlap near 4 kHz shouldn't weaken a valid 160 Hz cut.
      const grid = cuts.map(f => Math.min(f.frequency, result.rate * .45));
      for (let f = 55; f < Math.min(10500, result.rate * .49); f *= 1.015) grid.push(f);
      for (const hz of grid) {
        const depth = -cuts.reduce((sum, f) => sum + filterDb(result.rate, hz, f), 0);
        if (depth <= limit) continue;
        const weights = cuts.map(f => f.db ? Math.min(1, filterDb(result.rate, hz, f) / f.db) : 0);
        const effect = cuts.reduce((sum, f, i) => sum - f.db * weights[i] ** 2, 0);
        const excess = (depth - limit + .02 * mix) / Math.max(effect, 1e-9);
        cuts.forEach((f, i) => { f.db *= Math.max(0, 1 - excess * weights[i]); });
      }
    }
    return filters;
  }

  // Early reflections can put a narrow ripple on top of a broad peak.
  // Only replace the broad fit if the candidate also reduces squared error
  // across the reliable neighbouring bins, including both shoulders.
  function selectModes(trace, candidates, result) {
    if (!candidates.length) return [];
    const selected = [];
    let current = correctionFilters({...result, resonances:[]}, 1);
    for (const candidate of candidates) {
      const next = correctionFilters({...result, resonances:[...selected, candidate]}, 1);
      let before = 0, after = 0, count = 0;
      for (const [i, point] of trace.entries()) {
        const f = detailGrid[i];
        if (!point || f < 57 || Math.abs(Math.log2(f / candidate.frequency)) > .55) continue;
        // A very tall peak cannot be flattened within the cut budget. Don't
        // spend more of that budget on its quieter neighbours to compensate.
        const goal = Math.min(point.value, result.pointCount === 3 ? 6 : 4.5);
        const error = filters => filters.reduce((v, b) => b.db ? v + filterDb(result.rate, f, b) : v, goal);
        before += error(current) ** 2;
        after += error(next) ** 2;
        count++;
      }
      if (count >= 6 && after < before) {
        selected.push(candidate);
        current = next;
      }
    }
    return selected;
  }

  function fitPeaks(rate, desired, limit) {
    const values = desired.slice();
    // Subtract the contribution of neighbouring filters. Never change a
    // cut into a boost, or fill a skipped band to undo another filter.
    for (let pass = 0; pass < 5; pass++) {
      for (let i = 0; i < values.length; i++) {
        if (!desired[i]) continue;
        let residual = desired[i];
        for (let j = 0; j < values.length; j++) {
          if (i === j || !values[j]) continue;
          const frequency = frequencies[j];
          residual -= filterDb(rate, frequencies[i], {frequency, db:values[j], q:filterQ(frequency)});
        }
        values[i] = desired[i] < 0 ? clamp(residual, -limit, 0) : clamp(residual, 0, 1.2);
      }
    }
    return values.map(round);
  }

  // Find a common, narrow peak between displayed bands. The
  // dense trace is transient. Only a matched centre, Q and cut can be saved.
  function detailTrace(channels) {
    if (channels.some(c => !Array.isArray(c.detail) || c.detail.length !== detailGrid.length)) return [];
    return detailGrid.map((f, i) => {
      if (channels.some(c => !Number.isFinite(c.detail[i]))) return null;
      const j = Math.max(1, frequencies.findIndex(x => x >= f));
      const t = clamp(Math.log(f / frequencies[j - 1]) / Math.log(frequencies[j] / frequencies[j - 1]), 0, 1);
      const goal = target[j - 1] + (target[j] - target[j - 1]) * t;
      const values = channels.map(c => c.detail[i] - c.level - goal);
      return {value:median(values), low:Math.min(...values), high:Math.max(...values)};
    });
  }
  function resonances(trace, professional, clear) {
    const peaks = [];
    for (let i = 1; i < trace.length - 1; i++) {
      const point = trace[i], frequency = detailGrid[i];
      if (!point || !trace[i-1] || !trace[i+1] || frequency < 57 || frequency > 3500) continue;
      const {value, low, high} = point;
      const mid = frequency > 315;
      if (mid && (!professional || !clear || value < 4 || low < 2.2)) continue;
      if (value < 2.8 || low < 1.3 || high - low > 5.5 ||
          value < trace[i-1].value || value <= trace[i+1].value) continue;
      // Both shoulders must be visible. A missing band is not a valley.
      const edge = step => {
        let k = i;
        while (trace[k + step] && trace[k + step].value > value / 2) k += step;
        if (!trace[k + step]) return null;
        const fraction = (trace[k].value - value / 2) / (trace[k].value - trace[k + step].value);
        return detailGrid[k] + fraction * (detailGrid[k + step] - detailGrid[k]);
      };
      const left = edge(-1), right = edge(1);
      if (!left || !right) continue;
      const q = frequency / (right - left);
      if (q < (mid ? 3.6 : 2.9) || q > 15) continue;
      // A reflection can put a sharp ripple on a broad hump. Keep the
      // broad fit if both surrounding shoulders are still elevated.
      const shoulders = [-1, 1].map(side => median(Array.from({length:8}, (_, k) =>
        trace[i + side * (6 + k)]?.value)));
      if (shoulders.every(x => x != null && x > value * .52)) continue;
      const cut = mid ? Math.min(2.5, low * .75, value * .45) :
        Math.min(professional ? 6 : 4.5, low + 1, value * (professional ? .94 : .73));
      peaks.push({frequency:round(frequency), q:round(clamp(q, 3, 9)), db:round(-cut)});
    }
    // Avoid several filters chasing adjacent lobes of one resonance.
    const chosen = [];
    for (const peak of peaks.sort((a, b) => a.db - b.db)) {
      if (chosen.filter(p => (peak.frequency > 315) === (p.frequency > 315)).length >= 2) continue;
      if (chosen.every(p => Math.abs(Math.log2(peak.frequency / p.frequency)) > .4)) chosen.push(peak);
      if (chosen.length === maxResonances) break;
    }
    return chosen;
  }

  function combine(points, processed = false) {
    if (!Array.isArray(points) || ![1,3].includes(points.length)) fail('incomplete');
    const professional = points.length === 3;
    for (const p of points) {
      if (!p || !Number.isInteger(p.rate) || p.rate < 22050 || p.rate > 192000 || p.rate !== points[0].rate ||
          ![p.offsetDb, p.offsetMs, p.noiseDb].every(Number.isFinite) ||
          !Array.isArray(p.channels) || p.channels.length !== 2) fail('incomplete');
      for (const ch of p.channels) {
        if (!ch || ![ch.level, ch.snr, ch.drift, ch.arrival, ch.lateRatio].every(Number.isFinite) ||
            !Array.isArray(ch.bands) || ch.bands.length !== frequencies.length ||
            !Array.isArray(ch.unstable) || ch.unstable.length !== frequencies.length ||
            [ch.margin, ch.repeatDb].some(a => a != null && (!Array.isArray(a) || a.length !== frequencies.length ||
              a.some((v, i) => !Number.isFinite(v) && !(v === null && ch.unstable[i])))) ||
            frequencies.some((_, i) => typeof ch.unstable[i] !== 'boolean' ||
              !(Number.isFinite(ch.bands[i]) || (ch.bands[i] === null && ch.unstable[i])))) fail('incomplete');
      }
    }
    processed = processed || points.some(p => p.gainRiding === true);
    const channels = points.flatMap(p => p.channels);
    const leastSnr = Math.min(...channels.map(c => c.snr));
    // Both repetitions on both speakers must clear the local noise floor.
    // Keep a separate check for the midrange used as the level reference.
    const margin = frequencies.map((_, i) => Math.min(...channels.map(c => c.margin?.[i] ?? 0)));
    const reference = median(margin.slice(4, 9));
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
        (leastSnr < 18 && (f > 4000 || (f < 120 && (margin[i] < 22 || reference < 14)))) ||
        (processed && (f < 140 || f > 4200));
    });
    const first = points[0];
    const trace = detailTrace(channels);
    const desired = measured.map((actual, i) => {
      if (actual == null || unstable[i]) return 0;
      const diff = target[i] - actual;
      if (Math.abs(diff) <= .85 || diff > 6) return 0;
      // Only support a broad, repeatable dip. A single deep null is left alone.
      if (diff > 0 && (!professional || ![i - 1, i + 1].some(k =>
        measured[k] != null && !unstable[k] && target[k] - measured[k] > 1))) return 0;
      const f = frequencies[i];
      const taper = f > 4000 || f < 90 ? .56 : 1;
      if (diff > 0) {
        if (leastSnr < 18 || processed) return 0;
        // A wide boost must not lift a confirmed peak between two dips.
        if (trace.some((p, j) => p && p.value > 1 && p.low > .25 &&
            Math.abs(Math.log2(detailGrid[j] / f)) < .45)) return 0;
        return Math.min(1.2, diff * .5 * taper);
      }
      // Only attenuate a resonance shared by both speakers. Global SNR
      // alone penalizes a clean band twice (the preset is already reduced).
      const weakest = Math.min(...raw.map(row => row[i]));
      if (weakest < target[i] - 1) return 0;
      const repeat = Math.max(...channels.map(c => c.repeatDb?.[i] ?? 1.5));
      const repeatability = clamp(1.25 - repeat * .37, .3, 1);
      const strength = f < 400 ? (professional ? .94 : .76) : (professional ? .68 : .5);
      const local = clamp((margin[i] - 7) / 13, 0, 1) * clamp(reference / 15, 0, 1);
      const quality = Math.max(local, clamp(leastSnr / 12, .4, 1)) * (processed ? .55 : 1);
      return Math.max(diff, target[i] - weakest - 1.5) * taper * strength * quality * repeatability;
    });
    const correction = fitPeaks(first.rate, desired, professional && !processed ? 6 : 4.5);
    // A very strong early reflection creates comb peaks that can turn into
    // nulls a short distance away. Do not pin the midrange to those peaks.
    const strongWall = channels.filter(c => c.reflectionDb != null &&
      c.reflectionDb > -4 && c.lateRatio > .4).length >= channels.length / 2;
    const candidates = !processed && leastSnr >= 0 && reference >= 12 ?
      resonances(trace, professional, !strongWall && leastSnr >= 18 && reference >= 20) : [];
    const modes = selectModes(trace, candidates, {rate:first.rate, correction, pointCount:points.length, snrDb:leastSnr});
    const stable = !processed && leastSnr >= 18 && first.channels.every(c => c.drift <= .25);
    const agree = points.every(p => Math.abs(p.offsetDb - first.offsetDb) < 4);
    // A built-in mic isn't necessarily near the listener. Use it for
    // conservative overall EQ. Only a centred, repeatable reference can set
    // channel timing. Delay the earlier speaker, never advance the other.
    const trim = stable && agree ? clamp(first.offsetDb * (professional ? .9 : .2), -2.4, 2.4) : 0;
    // Nearby seats should agree on direct arrival. Large jumps can mean
    // that a reflection or a changed device was mistaken for one speaker.
    const timing = stable && professional && Math.abs(first.offsetMs) <= 2.8 &&
      points.every(p => Math.abs(p.offsetMs - first.offsetMs) <= 2.2 && p.channels.every(c => c.drift <= .25));
    const delay = timing ? clamp(first.offsetMs, -1.8, 1.8) : 0;
    const decayMs = median(channels.map(c => c.decayMs));
    const reflections = channels.filter(c => c.reflectionMs != null);
    const lateRatio = median(channels.map(c => c.lateRatio)) || 0;
    const uncertainty = unstable.filter(Boolean).length;
    if (uncertainty >= 9) fail('inconsistent');
    return {
      pointCount: points.length, rate: first.rate, processed, snrDb: round(leastSnr),
      measured, correction, unstable, resonances:modes, offsetDb: first.offsetDb, offsetMs: first.offsetMs,
      trim: [round(-Math.max(0, trim)), round(Math.min(0, trim))],
      delay: [round(-Math.min(0, delay)), round(Math.max(0, delay))],
      reflectionMs: median(reflections.map(c => c.reflectionMs)),
      reflectionDb: median(reflections.map(c => c.reflectionDb)),
      decayMs, lateRatio: round(lateRatio),
      constrained: processed || leastSnr < 18 || uncertainty > 3, clearMidrange: reference >= 14,
      timing,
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
    const modes = Array.isArray(result.resonances) ? result.resonances.filter(p =>
      p?.frequency <= 315 && Number.isFinite(p.db)) : [];
    const bass = Math.max(...result.correction.slice(0,4).map(v=>-v), ...modes.map(p=>-p.db));
    // A moderate SNR already excludes edge bands, boosts and timing.
    // Keep useful attenuation on the remaining repeatable peaks.
    const moderate = !result.processed && (result.snrDb >= 10 || result.clearMidrange) &&
      result.unstable.filter(Boolean).length <= 4;
    const intensity = !result.constrained ? 100 : moderate ? 85 : 65;
    return Object.fromEntries(Object.entries(recipes).map(([id,r]) => [id, {
      amount:intensity, depth:Math.round(r.depth * space), width:Math.round(r.width * (.76 + space * .24)),
      focus:r.focus, bass:round(r.bass > 0 ? r.bass * clamp(1 - bass / 6, .23, 1) : r.bass)
    }]));
  }
  const api = { frequencies, maxResonances, correctionFilters, filterDb, filterQ, positionNames, target:Object.freeze(target), signal, layout, analyse, combine, recipes, proposals };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RoomAcoustics = api;
})(globalThis);

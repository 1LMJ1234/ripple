'use strict';

// Bounded background BS.1770-style measurement: K weighting, 400 ms blocks,
// -70 LUFS absolute gate and relative -10 LU gate. This is a sample-peak
// measurement (with conservative output margin), not certified true-peak or
// album loudness scanning.
const canceled = new Set();
function filterCoefficients(type, rate, frequency, q, db = 0) {
  const w = 2 * Math.PI * frequency / rate, c = Math.cos(w), s = Math.sin(w), alpha = s / (2 * q), a = Math.pow(10, db / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'highpass') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + alpha; a1 = -2 * c; a2 = 1 - alpha; }
  else { const r = 2 * Math.sqrt(a) * alpha; b0 = a * ((a + 1) + (a - 1) * c + r); b1 = -2 * a * ((a - 1) + (a + 1) * c); b2 = a * ((a + 1) + (a - 1) * c - r); a0 = (a + 1) - (a - 1) * c + r; a1 = 2 * ((a - 1) - (a + 1) * c); a2 = (a + 1) - (a - 1) * c - r; }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
function processor(coefficients) {
  const [b0, b1, b2, a1, a2] = coefficients;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
async function analyze({ token, channels, sampleRate }) {
  const started = Date.now();
  if (!Array.isArray(channels) || channels.length < 1 || channels.length > 2 || !Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 192000) throw new Error('分析参数无效');
  const frames = Math.min(...channels.map((channel) => channel.length));
  if (frames <= 0 || frames * channels.length * 4 > 96 * 1024 * 1024 || frames / sampleRate > 900) throw new Error('分析音频超过限制');
  const processors = channels.map(() => [processor(filterCoefficients('shelf', sampleRate, 1681.97, .7071, 4)), processor(filterCoefficients('highpass', sampleRate, 38.135, .5003))]);
  const blockFrames = Math.max(1, Math.round(sampleRate * .4));
  const stepFrames = Math.max(1, Math.round(sampleRate * .1));
  const ring = new Float64Array(blockFrames);
  const blocks = [];
  let ringAt = 0, ringSum = 0, peak = 0;
  for (let offset = 0; offset < frames; offset += 32768) {
    if (canceled.has(token)) throw new Error('分析已取消');
    if (Date.now() - started > 30000) throw new Error('分析超时');
    const end = Math.min(frames, offset + 32768);
    for (let i = offset; i < end; i += 1) {
      let energy = 0;
      for (let channel = 0; channel < channels.length; channel += 1) {
        const sample = Number.isFinite(channels[channel][i]) ? channels[channel][i] : 0;
        peak = Math.max(peak, Math.abs(sample));
        const weighted = processors[channel][1](processors[channel][0](sample));
        energy += weighted * weighted;
      }
      ringSum += energy - ring[ringAt]; ring[ringAt] = energy; ringAt = (ringAt + 1) % blockFrames;
      if (i + 1 >= blockFrames && (i + 1 - blockFrames) % stepFrames === 0) blocks.push(Math.max(0, ringSum / blockFrames));
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const toLufs = (power) => power > 0 ? -.691 + 10 * Math.log10(power) : -120;
  const absolute = blocks.filter((power) => toLufs(power) >= -70);
  const average = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const relativeGate = toLufs(average(absolute)) - 10;
  const gated = absolute.filter((power) => toLufs(power) >= relativeGate);
  const integratedLufs = toLufs(average(gated));
  return { integratedLufs: Math.max(-120, Math.min(20, integratedLufs)), gainDb: Math.max(-24, Math.min(12, -18 - integratedLufs)), peak: Math.min(16, peak), sampleRate, duration: frames / sampleRate, algorithm: 'k-weighted-gated-sample-peak-v1', measuredAt: Date.now(), elapsedMs: Date.now() - started };
}
if (typeof self !== 'undefined' && self.addEventListener) self.addEventListener('message', async ({ data }) => {
  if (data?.cancel) { canceled.add(data.token); return; }
  try { self.postMessage({ token: data.token, ok: true, data: await analyze(data) }); }
  catch (error) { self.postMessage({ token: data.token, ok: false, error: error.message }); }
  finally { canceled.delete(data.token); }
});
if (typeof module !== 'undefined') module.exports = { analyze, filterCoefficients };

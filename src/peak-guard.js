(function (root) {
  'use strict';

  // A linked stereo sample limiter. Use a running maximum so the work for each
  // render quantum is bounded independently of sample rate. No per-frame allocs.
  const ceiling = .966;
  const delayFrames = rate => Math.max(1, Math.round(.003 * rate));
  class PeakGuard {
    constructor(rate) {
      this.delay = delayFrames(rate);
      const n = this.delay + 1;
      this.left = new Float32Array(n);
      this.right = new Float32Array(n);
      this.targets = new Float64Array(n).fill(1);
      this.peaks = new Float64Array(n + 1);
      this.times = new Float64Array(n + 1);
      this.front = this.back = this.t = 0;
      this.gain = 1;
      this.total = n;
      this.release = -Math.expm1(-1 / (.085 * rate));
    }
    render(left, right, outL, outR) {
      const n = this.targets.length, m = this.peaks.length;
      let minimum = 1;
      for (let i = 0; i < outL.length; i++) {
        const l = Number.isFinite(left?.[i]) ? left[i] : 0;
        const r = Number.isFinite(right?.[i]) ? right[i] : 0;
        const t = this.t++, at = t % n, read = (at + 1) % n;
        this.left[at] = l;
        this.right[at] = r;
        const peak = Math.max(Math.abs(l), Math.abs(r));
        while (this.back !== this.front && this.times[this.front] <= t - n) this.front = (this.front + 1) % m;
        while (this.back !== this.front && this.peaks[(this.back + m - 1) % m] <= peak) this.back = (this.back + m - 1) % m;
        this.peaks[this.back] = peak;
        this.times[this.back] = t;
        this.back = (this.back + 1) % m;

        // Every gain in this moving average protects the sample at read. This
        // spreads the attack across the look-ahead interval without overshoot.
        const maximum = this.peaks[this.front];
        const target = maximum <= ceiling ? 1 : ceiling / maximum;
        this.total += target - this.targets[at];
        this.targets[at] = target;
        this.gain = Math.max(0, Math.min(this.total / n, this.gain + this.release * (1 - this.gain)));
        minimum = Math.min(minimum, this.gain);
        outL[i] = this.left[read] * this.gain;
        outR[i] = this.right[read] * this.gain;
      }
      return minimum;
    }
  }

  if (typeof registerProcessor === 'function') {
    class StereoGuard extends AudioWorkletProcessor {
      constructor() {
        super();
        this.limiter = new PeakGuard(sampleRate);
        this.frames = 0;
        this.minimum = 1;
        this.active = false;
        this.ready = false;
        this.port.onmessage = e => { this.active = e.data === true; };
      }
      process(inputs, outputs) {
        const src = inputs[0], dest = outputs[0];
        const g = this.limiter.render(src[0], src[1] || src[0], dest[0], dest[1]);
        if (!this.ready) { this.ready = true; this.port.postMessage('ready'); }
        if (this.active) {
          this.minimum = Math.min(g, this.minimum);
          this.frames += dest[0].length;
          if (this.frames >= sampleRate / 8) {
            this.port.postMessage(this.minimum);
            this.frames = 0;
            this.minimum = 1;
          }
        } else this.minimum = 1;
        return true;
      }
    }
    registerProcessor('ripple-linked-peak', StereoGuard);
    return;
  }

  // A delay-matched, memoryless curve protects the very first frame, even when
  // the audio worklet module is unavailable. Linear to 0.88, then a soft knee.
  function curve() {
    const values = new Float32Array(65537);
    for (let i = 0; i < values.length; i++) {
      const x = (2 * i / (values.length - 1) - 1) * 4;
      values[i] = Math.abs(x) <= .88 ? x : Math.sign(x) * (.88 + .086 * Math.tanh((Math.abs(x) - .88) / .086));
    }
    return values;
  }
  function create(ctx) {
    const input = ctx.createGain(), output = ctx.createGain();
    input.channelCount = 2;
    input.channelCountMode = 'explicit';
    input.channelInterpretation = 'speakers';
    const delay = ctx.createDelay(.02), pre = ctx.createGain(), knee = ctx.createWaveShaper();
    const backup = ctx.createGain(), active = ctx.createGain();
    const frames = delayFrames(ctx.sampleRate);
    delay.delayTime.value = frames / ctx.sampleRate;
    pre.gain.value = .25;
    knee.curve = curve();
    active.gain.value = 0;
    input.connect(delay).connect(pre).connect(knee).connect(backup).connect(output);
    active.connect(output);
    let node = null, mode = 'fallback', reduction = 0, watch = false, disposed = false;
    function fail() {
      if (disposed) return;
      const now = ctx.currentTime;
      mode = 'fallback';
      reduction = 0;
      backup.gain.cancelScheduledValues(now);
      active.gain.cancelScheduledValues(now);
      backup.gain.setValueAtTime(1, now);
      active.gain.setValueAtTime(0, now);
      if (node) { input.disconnect(node); node.disconnect(); node.port.close(); node = null; }
    }
    async function enable() {
      if (!ctx.audioWorklet || typeof AudioWorkletNode !== 'function') return;
      await ctx.audioWorklet.addModule(new URL('peak-guard.js', document.baseURI).href);
      if (disposed || ctx.state === 'closed') return;
      node = new AudioWorkletNode(ctx, 'ripple-linked-peak', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
        channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers'
      });
      node.onprocessorerror = fail;
      node.port.onmessage = e => {
        if (disposed || !node) return;
        if (e.data === 'ready') {
          const now = ctx.currentTime + .006;
          backup.gain.setValueAtTime(1, now).linearRampToValueAtTime(0, now + .012);
          active.gain.setValueAtTime(0, now).linearRampToValueAtTime(1, now + .012);
          mode = 'linked';
        } else if (watch && Number.isFinite(e.data)) reduction = -20 * Math.log10(Math.max(1e-6, e.data));
      };
      node.port.postMessage(watch);
      input.connect(node).connect(active);
    }
    void enable().catch(fail);
    return {
      input, output,
      inspect: () => ({mode, frames, reduction, watch}),
      monitor(on) { watch = !!on; reduction = 0; node?.port.postMessage(watch); },
      dispose() {
        disposed = true;
        node?.port.close();
        for (const n of [input, output, delay, pre, knee, backup, active, node]) n?.disconnect();
      }
    };
  }
  const api = {PeakGuard, ceiling, delayFrames, curve, create};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RipplePeakGuard = api;
})(globalThis);

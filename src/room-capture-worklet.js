/* The only samples emitted on either output are the local probe.
   Microphone audio is neither monitored nor posted incrementally. */
class RoomProbe extends AudioWorkletProcessor {
  constructor({processorOptions: options}) {
    super();
    this.frame = options.frame;
    this.chirp = options.chirp;
    this.pilot = options.pilot;
    this.position = 0;
    this.samples = new Float32Array(this.frame.total);
    this.until = 0;
    this.peak = 0;
    this.noise = 0;
    this.test = 0;
    // Spread the pilot search across the preflight, never FFT or allocate
    // in process(). The delay grid covers the analyser's 405 ms range.
    this.lagStep = Math.max(1, Math.floor(sampleRate / 8000));
    // Integrate each block BEFORE decimating. Sparse mic reads alias wideband
    // hiss into the pilot and can miss it completely at low playback levels.
    const step = this.lagStep;
    const count = Math.floor(this.pilot.length / step) - 1;
    this.reference = new Float32Array(count);
    this.history = new Float32Array(count + Math.floor(sampleRate * .405 / step));
    this.matched = false;
    this.count = this.sum = this.previous = this.power = 0;
    let previous = 0, power = 0;
    for (let i = 0; i <= count; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) sum += this.pilot[i * step + j];
      if (i) {
        const x = sum - previous;
        this.reference[i - 1] = x;
        power += x * x;
      }
      previous = sum;
    }
    this.referencePower = power;
    this.noisePeak = 0;
    this.r0 = this.r1 = this.r2 = this.last = this.older = this.notch = 0;
    this.missing = 0;
    this.stopped = false;
    this.port.onmessage = () => { this.stopped = true; this.samples?.fill(0); this.clearPilot(); };
  }
  clearPilot() {
    this.history.fill(0);
    this.sum = this.previous = this.power = 0;
    this.last = this.older = this.r0 = this.r1 = this.r2 = 0;
  }
  ambientBlock() {
    const x = this.sum - this.previous;
    this.previous = this.sum;
    this.sum = 0;
    this.r0 += x * x;
    this.r1 += x * this.last;
    this.r2 += x * this.older;
    this.older = this.last;
    this.last = x;
  }
  preparePilot() {
    // A persistent whistle can drown out a valid probe. For a stationary
    // sinusoid, x[n] + x[n-2] = 2 cos(w) x[n-1]. Reject only a dominant
    // line and apply the identical operation to the matching reference.
    if (this.r0 > 0) {
      const c = this.r1 / this.r0;
      const residual = 2 + 2 * this.r2 / this.r0 - 4 * c * c;
      if (c > -.5 && c < .985 && residual < .14) {
        this.notch = 2 * c;
        this.referencePower = 0;
        const ref = this.reference;
        for (let i = ref.length - 1; i >= 0; i--) {
          if (i > 1) ref[i] += ref[i - 2] - this.notch * ref[i - 1];
          this.referencePower += ref[i] * ref[i];
        }
      }
    }
    this.last = this.older = this.sum = this.previous = 0;
  }
  matchPilot() {
    const history = this.history, ref = this.reference;
    const i = this.count++ - 1, x = this.sum - this.previous;
    this.previous = this.sum;
    this.sum = 0;
    if (i < 0 || i >= history.length) return;
    const v = this.notch && i > 1 ? x + this.older - this.notch * this.last : x;
    this.older = this.last;
    this.last = x;
    history[i] = v;
    this.power += v * v;
    const start = i + 1 - ref.length;
    if (start < 0) return;
    if (start) this.power -= history[start - 1] ** 2;
    // First differences reject rumble. Match either polarity without using
    // an absolute mic gain or allowing a lone high peak to start the sweep.
    let dot = 0;
    for (let j = 0; j < ref.length; j++) dot += history[start + j] * ref[j];
    this.matched = this.power > 0 && dot * dot > .125 ** 2 * this.power * this.referencePower;
  }
  halt(code) {
    this.stopped = true;
    this.samples?.fill(0);
    this.clearPilot();
    this.port.postMessage({type:'error', code});
    return false;
  }
  process(inputs, outputs) {
    if (this.stopped) return false;
    const incoming = inputs[0]?.[0], [left, right] = outputs[0] || [];
    if (!left || !right) return this.halt('stereo');
    const f = this.frame;
    if (!incoming && (this.missing += left.length) > sampleRate * .22) return this.halt('incomplete');
    if (incoming) this.missing = 0;
    for (let i = 0; i < left.length && this.position < f.total; i++, this.position++) {
      const p = this.position, x = incoming ? incoming[i] : 0;
      if (!Number.isFinite(x) || Math.abs(x) > .91) return this.halt('clip');
      this.samples[p] = x;
      this.peak = Math.max(this.peak, Math.abs(x));
      if (p < f.head) {
        if (p >= .15 * sampleRate) {
          this.noise += x * x;
          this.sum += x;
          if ((p + 1) % this.lagStep === 0) this.ambientBlock();
          this.noisePeak = Math.max(this.noisePeak, Math.abs(x));
        }
      } else if (p < f.main) {
        if (p === f.head) {
          this.noise = Math.sqrt(this.noise / (f.head - Math.ceil(.15 * sampleRate)));
          if (this.noise > .018 || this.noisePeak > .2) return this.halt('noise');
          this.preparePilot();
        }
        this.test += x * x;
        if (!this.matched) {
          this.sum += x;
          if ((p - f.head + 1) % this.lagStep === 0) this.matchPilot();
        }
        // Two half-amplitude sends make the preflight quieter even for a
        // microphone hearing the two speakers in phase.
        if (p < f.head + f.check) left[i] = right[i] = .5 * this.pilot[p - f.head];
      } else {
        if (p === f.main) {
          this.clearPilot();
          const rms = Math.sqrt(this.test / (f.main - f.head));
          if (rms > .065) return this.halt('clip');
          // The 570 ms latency allowance is silent. It must not reduce
          // the measured level of a short, positively identified pilot.
          if (!this.matched || this.test < f.check * .0000005 ** 2) return this.halt('weak');
        }
        const pass = Math.floor((p - f.main) / f.slot);
        const j = p - f.start[pass];
        if (j >= 0 && j < f.length) (pass % 2 ? right : left)[i] = this.chirp[j];
      }
    }
    if (this.position >= f.total) {
      this.stopped = true;
      const samples = this.samples;
      this.samples = null;
      this.port.postMessage({type:'complete', samples}, [samples.buffer]);
      return false;
    }
    if (this.position >= this.until) {
      this.port.postMessage({type:'progress', position:this.position, peak:this.peak});
      this.peak = 0;
      this.until = this.position + sampleRate * .08;
    }
    return true;
  }
}
registerProcessor('ripple-room-probe', RoomProbe);

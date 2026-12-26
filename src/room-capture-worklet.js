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
    this.noisePeak = 0;
    this.missing = 0;
    this.stopped = false;
    this.port.onmessage = () => { this.stopped = true; this.samples?.fill(0); };
  }
  halt(code) {
    this.stopped = true;
    this.samples?.fill(0);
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
          this.noisePeak = Math.max(this.noisePeak, Math.abs(x));
        }
      } else if (p < f.main) {
        if (p === f.head) {
          this.noise = Math.sqrt(this.noise / (f.head - Math.ceil(.15 * sampleRate)));
          if (this.noise > .018 || this.noisePeak > .2) return this.halt('noise');
        }
        this.test += x * x;
        // Two half-amplitude sends make the preflight quieter even for a
        // microphone hearing the two speakers in phase.
        if (p < f.head + f.check) left[i] = right[i] = .5 * this.pilot[p - f.head];
      } else {
        if (p === f.main) {
          const rms = Math.sqrt(this.test / (f.main - f.head));
          if (rms < Math.max(.000012, this.noise * 1.6)) return this.halt('weak');
          if (rms > .065) return this.halt('clip');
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

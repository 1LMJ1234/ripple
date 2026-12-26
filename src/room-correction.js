/* A removable, loudspeaker-only stage. No calibration writes personal EQ,
   hearing profiles, master volume or the saved surround recipe. */
(function (root) {
  'use strict';
  const acoustic = typeof module === 'object' && module.exports ? require('./room-acoustics') : root.RoomAcoustics;
  const bounded = (x, min, max, fallback = 0) => Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : fallback;
  const gain = value => 10 ** (value / 20);
  const profile = (options = {}) => ({
    amount: bounded(options.amount, 0, 100, 100),
    focus: bounded(options.focus, 0, 100),
    width: bounded(options.width, 0, 100),
    depth: bounded(options.depth, 0, 100),
    bass: bounded(options.bass, -1.5, 1.5)
  });

  function plan(result, settings, prefs = {}) {
    const p = profile(settings);
    const mix = p.amount / 100;
    const filters = acoustic.frequencies.map((frequency, i) => {
      let db = bounded(result.correction?.[i], -4.5, 1.2) * mix;
      if (frequency === 100) db += p.bass;
      if (frequency === 400) db -= p.focus * .011;
      if (frequency === 2500) db += p.focus * .018;
      return {frequency, db:bounded(db, -5, 2.5), q:frequency < 400 ? 1.66 : 1.34};
    });
    // Keep the original Mid. Do not synthesize a second center or throw
    // vocal energy at the opposite speaker. For a dry mono source L-R=0.
    const existing = prefs.enabled && prefs.surround ? bounded(prefs.intensity, 0, 100) / 100 : 0;
    // Leave measured EQ, arrival times and level matching active. Only one
    // set of lateral reflections is needed when Sound Lab separates layers.
    const layered = existing > 0 && prefs.separation && (prefs.frontFocus || prefs.instrumentSpace || prefs.bassAnchor);
    const space = prefs.mono || layered ? 0 : (1 - existing * .64);
    const width = space * (.0028 * p.width - .0012 * p.focus);
    const reflections = space * p.depth / 100;
    const trim = [0, 1].map(i => mix * bounded(result.trim?.[i], -2.4, 0));
    const delay = [0, 1].map(i => mix * bounded(result.delay?.[i], 0, 1.8));
    // Profile gain is attenuation-only. Reserve a small amount of headroom
    // where broad tonal adjustments or the two side taps can add up.
    const positive = Math.max(0, ...filters.map(f => f.db));
    const reserve = positive * .58 + Math.max(0, width) * 2.1 + reflections * .33;
    return { filters, trim, delay, width, reflections, reserve };
  }

  function create(context) {
    const instant = typeof context.startRendering === 'function';
    const input = context.createGain(), raw = context.createGain(), output = context.createGain();
    const original = context.createGain(), bypass = context.createGain();
    const bus = context.createGain(), wet = context.createGain();
    bypass.gain.value = 0;
    input.connect(original).connect(bus).connect(wet).connect(output);
    raw.connect(bypass).connect(output);
    let active = null, retired = null, timeout, dry = false;
    function change(param, value, direct = false, ramp = .014) {
      if (direct || instant) { param.value = value; return; }
      const now = context.currentTime;
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
      else param.cancelScheduledValues(now);
      param.setTargetAtTime(value, now, ramp);
    }
    // Read the same 85 ms (at 48 kHz) from both stereo feeds when the user
    // requests the original. Never chase individual beats, boost either feed
    // or write the player's volume. Leave the master peak guard downstream.
    let audition='', taps=[], rawLevel=1, treatedLevel=1;
    function meter(source) {
      const split=context.createChannelSplitter(2), channels=[0,1].map(i=>{
        const m=context.createAnalyser(); m.fftSize=4096;
        split.connect(m,i);return m;
      });
      source.connect(split);
      const samples=new Float32Array(channels[0].fftSize);
      return {
        level() {
          let energy=0;
          for (const channel of channels) {
            channel.getFloatTimeDomainData(samples);
            for (let i=0;i<samples.length;i++) energy+=samples[i]*samples[i];
          }
          return Math.sqrt(energy/(2*samples.length));
        },
        close() {source.disconnect(split);split.disconnect();for(const m of channels)m.disconnect();}
      };
    }
    function listen() {
      const original=dry || audition==='original';
      change(wet.gain,original?0:treatedLevel,false,.032);
      change(bypass.gain,original?rawLevel:0,false,.032);
    }
    function reference(mode='') {
      if (mode===audition) return;
      audition=mode;
      if (!mode) {
        taps.forEach(m=>m.close());taps=[];rawLevel=treatedLevel=1;
      } else {
        if (!taps.length) taps=[meter(raw),meter(bus)];
        if (mode==='original') {
          const a=taps[0].level(),b=taps[1].level();
          if (Math.min(a,b)>.0001) {
            rawLevel=Math.max(.4,Math.min(1,b/a));
            treatedLevel=Math.max(.4,Math.min(1,a/b));
          }
        }
      }
      listen();
    }
    function make(p) {
      const nodes = [], track = node => (nodes.push(node), node);
      const scale = value => { const n = track(context.createGain()); n.gain.value = value; return n; };
      const eq = (type, f, q) => {
        const n = track(context.createBiquadFilter());
        n.type = type;
        n.frequency.value = Math.min(f, context.sampleRate * .45);
        n.Q.value = q;
        n.channelCount = 1;
        n.channelCountMode = 'explicit';
        return n;
      };
      const source = scale(1), split = track(context.createChannelSplitter(2)), merge = track(context.createChannelMerger(2));
      source.channelCount = 2;
      source.channelCountMode = 'explicit';
      input.connect(source).connect(split);
      const side = scale(1), pan = scale(0), slap = scale(0), far = scale(0);
      for (let i = 0; i < 2; i++) {
        const send = scale(i ? -.5 : .5);
        split.connect(send, i);
        send.connect(side);
      }
      const band = side.connect(eq('highpass', 255, -.8)).connect(eq('lowpass', 7900, -2));
      const first = track(context.createDelay(.04)), second = track(context.createDelay(.04));
      first.delayTime.value = .0067; second.delayTime.value = .0163;
      band.connect(pan);
      band.connect(first).connect(slap);
      band.connect(second).connect(eq('lowpass', 4400, -2)).connect(far);
      const balance = [], filters = p.trim.map((_, i) => {
        const branch = scale(1), polarity = scale(i ? -1 : 1);
        branch.channelCount = polarity.channelCount = 1;
        branch.channelCountMode = polarity.channelCountMode = 'explicit';
        split.connect(branch, i);
        for (const send of [pan, slap, far]) send.connect(polarity);
        polarity.connect(branch);
        let tail = branch;
        const chain = p.filters.map(filter => (tail = tail.connect(eq('peaking', filter.frequency, filter.q))));
        // The delay never changes on a sounding branch. A different seating
        // position is brought in with a new, crossfaded branch.
        if (p.delay[i] > 0) {
          const node = track(context.createDelay(.004));
          node.delayTime.value = p.delay[i] / 1000;
          tail = tail.connect(node);
        }
        const volume = scale(1); balance.push(volume);
        tail.connect(volume).connect(merge, 0, i);
        return chain;
      });
      const master = scale(0);
      merge.connect(master).connect(bus);
      return {source, nodes, filters, master, balance, pan, slap, far, delay:p.delay};
    }
    function disposeBank(bank) {
      if (!bank) return;
      input.disconnect(bank.source);
      for (const node of bank.nodes) node.disconnect();
    }
    function retire() {
      if (!active) return;
      clearTimeout(timeout); disposeBank(retired);
      const prior = active; active = null;
      if (instant) {disposeBank(prior); retired = null; return;}
      change(prior.master.gain, 0); retired = prior;
      timeout = setTimeout(() => { disposeBank(retired); retired = null; }, 180);
    }
    function configure(p, bypassPersonal = false) {
      dry = !!bypassPersonal;
      const on = p && !dry;
      if (!on || active?.delay.some((v, i) => v !== p.delay[i])) retire();
      change(original.gain, on ? 0 : 1);
      listen();
      if (!on) return;
      const fresh = !active;
      active ||= make(p);
      active.filters.forEach((chain, i) => {
        chain.forEach((filter, j) => change(filter.gain, p.filters[j].db, fresh));
        change(active.balance[i].gain, gain(p.trim[i]), fresh);
      });
      change(active.pan.gain, p.width, fresh);
      change(active.slap.gain, p.reflections * .113, fresh);
      change(active.far.gain, -p.reflections * .078, fresh);
      change(active.master.gain, gain(-p.reserve));
    }
    return {input, raw, output, configure, reference,
      inspect:() => ({active:!!active, dry:dry||audition==='original', audition, rawLevel, treatedLevel, nodes:active?.nodes.length || 0}),
      dispose() {
        reference();clearTimeout(timeout);disposeBank(active);disposeBank(retired);active = retired = null;
        for (const node of [input, raw, original, bypass, bus, wet, output]) node.disconnect();
      }};
  }

  // Analytical magnitude of the same peaking filters used in the two buses.
  // Only the common frequency response is represented, not the room itself.
  function predicted(result, p) {
    const rate = result.rate;
    return acoustic.frequencies.map((frequency, i) => {
      if (result.measured[i] == null) return null;
      const w = 2 * Math.PI * frequency / rate;
      let value = result.measured[i];
      for (const filter of p.filters) {
        const w0 = 2 * Math.PI * Math.min(filter.frequency, rate * .45) / rate;
        const alpha = Math.sin(w0) / (2 * filter.q), a = 10 ** (filter.db / 40);
        const phase = (Math.cos(w) - Math.cos(w0)) ** 2;
        const amplitude = (alpha * Math.sin(w)) ** 2;
        value += 10 * Math.log10((phase + amplitude * a * a) / (phase + amplitude / (a * a)));
      }
      return Math.round(value * 100) / 100;
    });
  }
  const api = {profile, plan, create, predicted};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RoomCorrection = api;
})(globalThis);

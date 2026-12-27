/* Lifecycle of the room-only path. The device profile, user's preferred
   effects and volume remain entirely owned by SoundLab and the player. */
window.RoomAudio = (() => {
  'use strict';
  const A = RoomAcoustics, C = RoomCorrection;
  const key = 'ripple-room-profiles-v1';
  const dbFrom = x => 20 * Math.log10(Math.max(.000001, x));
  const clone = value => JSON.parse(JSON.stringify(value));
  const listener = (type, data = {}) => document.dispatchEvent(new CustomEvent('ripple:room', {detail:{type, ...data}}));
  const issue = code => {throw new Error(code);};
  const allowed = name => name === 'speakers' || name === 'laptop';
  // The device selected in the wizard is only a measurement target. The
  // normal path continues to use the committed tuning until an audition.
  let target = null;
  const owner = () => prefs?.device || 'neutral';
  const type = () => target?.prefs.device || owner();
  const sink = () => typeof context?.sinkId === 'string' ? context.sinkId : '';
  const isFixed = id => !!id && id !== 'default' && id !== 'communications';
  let context, graph, mainGate, prefs, current, override, loading;
  let active = null, trial = null, retiringTrial = null, undo = null, route, lastConfirmed;
  let cache, lastSignal, events, devicesVersion = 0, phones = false, detached = false, checkingSink = false;
  // Closing one node must never prevent the release of the other resources.
  function release(fn) { try { fn(); } catch { /* Already closed by the OS or the previous context. */ } }
  function stopStream(stream) {
    for (const track of stream?.getTracks() || []) release(() => track.stop());
  }
  // A shared laptop jack can expose both speakers and headphones in its
  // label. Only reject explicit headphone-only routes. Never infer a tuning.
  // Permission changes can redact labels without changing the endpoint.
  // Keep only the headphone IDs in memory, never device names or settings.
  const headphoneIds = new Set();
  function inspectOutput(list) {
    const outputs = list.filter(d => d.kind === 'audiooutput');
    const selected = outputs.find(d => d.deviceId === (sink() || 'default')) ||
      (!isFixed(sink()) && outputs.length === 1 ? outputs[0] : null);
    // "Default" is often just a generic label. Always check the physical
    // endpoint behind the alias as well, including the communications sink.
    const actual = !isFixed(sink()) && selected?.groupId &&
      outputs.find(d => isFixed(d.deviceId) && d.groupId === selected.groupId);
    const id = actual?.deviceId || (isFixed(selected?.deviceId) ? selected.deviceId : '');
    const labels = [selected?.label, actual?.label].filter(Boolean);
    const speaker = /speaker|扬声器|喇叭|音箱/i;
    if (labels.some(label =>
      /head[ -]?(?:phone|set)|ear[ -]?(?:bud|phone)|airpods|耳机|耳麦/i.test(label) &&
      !speaker.test(label))) {
      if (id) headphoneIds.add(id);
      phones = true;
    } else if (labels.some(label => speaker.test(label) || /\bmonitors?\b|音响/i.test(label))) {
      if (id) headphoneIds.delete(id);
      phones = false;
    } else if (id) phones = headphoneIds.has(id);
    return phones;
  }
  function validRecord(item) {
    const numeric = (list, n, optional = false) => Array.isArray(list) && list.length === n &&
      list.every(value => (optional && value === null) || Number.isFinite(value));
    const r = item?.result;
    return typeof item?.id === 'string' && typeof item?.seat === 'string' &&
      typeof item?.binding === 'string' && Object.hasOwn(A.recipes, item?.selected) &&
      Object.keys(A.recipes).every(id => item?.profiles?.[id] && typeof item.profiles[id] === 'object') &&
      r && Number.isInteger(r.rate) && r.rate >= 22050 && r.rate <= 192000 &&
      numeric(r.correction, A.frequencies.length) && numeric(r.measured, A.frequencies.length, true) &&
      Array.isArray(r.unstable) && r.unstable.length === A.frequencies.length &&
      r.unstable.every(v => typeof v === 'boolean') && numeric(r.delay, 2) && numeric(r.trim, 2) &&
      (r.resonances == null || (Array.isArray(r.resonances) && r.resonances.length <= A.maxResonances &&
        r.resonances.every(m => m && [m.frequency, m.q, m.db].every(Number.isFinite)))) &&
      Array.isArray(r.positions) && [1,3].includes(r.positions.length) &&
      r.positions.every(p => p && Number.isFinite(p.level) && Number.isFinite(p.arrival) &&
        Array.isArray(p.channels) && p.channels.length === 2 &&
        p.channels.every(c => c && numeric(c.bands, A.frequencies.length, true)));
  }
  function read() {
    if (cache) return cache;
    let records;
    try { records = JSON.parse(localStorage.getItem(key)); } catch {}
    return cache = (Array.isArray(records) ? records : []).filter(validRecord);
  }
  function write(records) {
    try { localStorage.setItem(key, JSON.stringify(records)); }
    catch { issue('storage'); }
    cache = records;
  }
  // A default output is not an identity. Resolve it only during explicit
  // permission, or after enumeration by the user. Never silently carry a
  // calibration across an unknown default or a headphone transition.
  function identify(list = []) {
    if (isFixed(sink())) return owner() + ':' + sink();
    const outputs = list.filter(d => d.kind === 'audiooutput');
    const system = outputs.find(d => d.deviceId === (sink() || 'default'));
    const actual = system?.groupId && outputs.find(d => isFixed(d.deviceId) && d.groupId === system.groupId);
    return owner() + ':' + (actual?.deviceId || 'unidentified');
  }
  // Compare the same measurement target on every pass. The listening
  // profile can remain "headphones" throughout a staged speaker calibration.
  function binding(key = route || identify()) {
    return target ? type() + key.slice(key.indexOf(':')) : key;
  }
  function records() { return read().filter(r => r.binding === binding()).map(clone); }
  function permitted(record) {
    return !checkingSink && !detached && !phones && allowed(owner()) && record?.binding === (route || identify()) &&
      (!record.binding.endsWith(':unidentified') || record.id === lastConfirmed);
  }
  function describe() {
    const saved = !target && permitted(current) ? current : null;
    return {enabled:!!saved, current:saved ? clone(saved) : null, staged:!!target, phones,
      name:saved ? A.recipes[saved.selected].title : '', type:type(), binding:binding(),
      measuring:!!active, comparing:!!trial, preview:override?.id || '', undo:!!undo && !target,
      graph:graph?.inspect()};
  }
  function planFor(record, id) {
    if (!record || id === 'dry') return null;
    const mode = target && record.binding === binding() ? target.effective() : prefs;
    if (id === 'only') return C.plan(record.result, {amount:100}, mode);
    if (!record.profiles[id] || !Object.hasOwn(A.recipes, id)) issue('invalid');
    return C.plan(record.result, record.profiles[id], mode);
  }
  function audible(record, id) {
    if (id === 'current') {
      record = permitted(current) ? current : null;
      id = record?.selected;
    }
    return {plan:planFor(record, id), dry:id === 'dry'};
  }
  function apply() {
    if (!graph) return;
    const selected = override && !checkingSink && allowed(type()) ? override : {id:'current'};
    const {plan, dry} = audible(selected.record, selected.id);
    const signature = JSON.stringify([plan, dry]);
    if (lastSignal === signature) return;
    lastSignal = signature;
    graph.configure(plan, dry);
  }
  function reference(mode='') {
    if (mode && (!graph || active || trial || override)) return false;
    graph?.reference?.(mode);
    return true;
  }
  function preview(record = null, id = 'current') {
    if (id !== 'current' && phones) issue('headphones');
    if (id !== 'current' && (detached || !allowed(type()) || !record || record.binding !== binding())) issue('device');
    override = id === 'current' ? null : {record, id};
    target?.monitor(!checkingSink && !!override && id !== 'dry');
    apply();
  }
  function stageDevice(choice = null) {
    if (active || trial) issue('busy');
    if (choice && !allowed(choice.prefs?.device)) issue('device');
    if (choice === target) return;
    preview();
    target = choice;
    if (isFixed(sink()) && !allowed(owner())) {
      // A temporary speaker target may start while the saved device type
      // remains headphones. Resolve the physical jack before monitoring.
      checkingSink = !!choice;
      const version = ++devicesVersion;
      if (checkingSink) checkFixedOutput(version);
    }
    listener('route');
  }
  function confirm(record) {
    if (phones) issue('headphones');
    if (detached || checkingSink || !allowed(type()) || record?.binding !== binding()) issue('device');
    if (!validRecord(record)) issue('invalid');
    finishTrial();
    const before = read();
    const next = clone(record);
    for (const id of Object.keys(A.recipes)) next.profiles[id] = C.profile(record.profiles[id]);
    next.enabled = true;
    const updated = [next, ...before.filter(r => r.id !== next.id || r.binding !== next.binding).map(r =>
      r.binding === next.binding ? {...r, enabled:false} : r)];
    write(updated);
    override = null;
    // Commit the output's own existing profile only after the room record
    // has been saved successfully. Never overwrite the previous profile.
    const staged = target;
    undo = {before, current:staged ? before.find(x => x.enabled === true && x.binding === next.binding) || null : current,
      lastConfirmed:staged ? null : lastConfirmed};
    lastConfirmed = next.id;
    current = next;
    if (staged) {
      prefs = staged.effective(); route = next.binding; target = null;
      staged.commit();
    }
    apply();listener('saved');
  }
  function bypass() {
    if (target) issue('device');
    finishTrial(); override = null;
    const before = read();
    write(before.map(r => r.binding === binding() ? {...r, enabled:false} : r));
    undo = {before, current, lastConfirmed};
    current = null; lastConfirmed = null; apply(); listener('saved');
  }
  function revert() {
    if (!undo || target) return;
    finishTrial();
    write(undo.before);
    current = undo.current; lastConfirmed = undo.lastConfirmed;
    undo = override = null; apply(); listener('saved');
  }
  function restore() {
    current = read().find(r => r.enabled === true && permitted(r)) || null;
    apply(); listener('route');
  }
  function missingSink(list) {
    if (!isFixed(sink())) return false;
    const outputs = list.filter(d => d.kind === 'audiooutput' && isFixed(d.deviceId));
    return outputs.length ? !outputs.some(d => d.deviceId === sink()) : detached;
  }
  function outputsChanged(list) {
    if (!context) return;
    // Remember the actual route even if the next speaker audition is staged
    // while the active personal settings still belong to headphones.
    if (!allowed(type())) { inspectOutput(list); return; }
    // Enumeration can reveal a new system default before sinkchange fires.
    // Never leave an audition, sweep or saved filter on that new endpoint.
    const wasPhones = phones;
    const next = identify(list);
    const missing = missingSink(list);
    inspectOutput(list);
    const changed = next !== route;
    if (missing === detached && !changed && phones === wasPhones) {
      // A matching fixed ID still resolves a pending check. It also
      // supersedes older requests, even when the route string is unchanged.
      if (checkingSink && list.some(d => d.kind === 'audiooutput' && d.deviceId === sink())) {
        ++devicesVersion;
        checkingSink = false;
        if (!phones && !missing) {
          if (override) target?.monitor(override.id !== 'dry');
          restore();
        }
      }
      return;
    }
    // A first permission grant may resolve an unknown alias. acquire()
    // owns that check for the active point, including expectedRoute.
    if (active && !active.started && !active.released && !phones && !missing && route?.endsWith(':unidentified')) return;
    cutTail();
    ++devicesVersion;
    checkingSink = false;
    detached = missing;
    route = next;
    current = undo = lastConfirmed = null;
    if (active || trial || override) cancel('device', false);
    if (phones || missing) {
      apply(); listener('device', {code:phones ? 'headphones' : 'device'});
      return;
    }
    restore();
    if (wasPhones) listener('device');
  }
  function configure(next) {
    const previous = owner(); prefs = next;
    if (next.device !== previous) {
      const pending = target; target = null;
      pending?.monitor(false);
      deviceChanged();
    } else apply();
  }
  function checkFixedOutput(version) {
    const expected = route;
    navigator.mediaDevices?.enumerateDevices?.().then(list => {
      if (version !== devicesVersion || expected !== route) return;
      outputsChanged(list);
    }).catch(() => {});
  }
  function deviceChanged() {
    cutTail();
    reference();
    if (active || trial || override) cancel('device', false);
    const version = ++devicesVersion;
    detached = false;
    if (isFixed(sink())) phones = headphoneIds.has(sink());
    checkingSink = isFixed(sink()) && allowed(type());
    route = identify(); override = undo = lastConfirmed = null;
    current = null; apply();
    // Explicit sink identifiers survive a profile swap. Never enable on a
    // generic audio device change until the actual endpoint is re-identified.
    if (checkingSink) checkFixedOutput(version);
    listener('device');
  }
  function connect(ctx, output) {
    const previous = context;
    if (previous) {
      events.abort();
      cancel('interrupted', false);
      release(() => graph.dispose?.());
      release(() => mainGate?.disconnect());
      mainGate = null;
    }
    // A worklet registration and every filter, gain and listener belong to a
    // particular AudioContext, even when the nominal sample rate is unchanged.
    if (ctx !== previous) loading = null;
    lastSignal = null;
    context = ctx;
    graph = C.create(ctx);
    graph.output.connect(output);
    events = new AbortController();
    const {signal} = events;
    // A late event from a retired context cannot invalidate its replacement.
    ctx.addEventListener('sinkchange', () => { if (!signal.aborted) deviceChanged(); }, {signal});
    for (const name of ['play','emptied']) audio.addEventListener?.(name, () => {
      if (!signal.aborted && ((active && !active.enumerate) || trial)) cancel('interrupted', false);
    }, {signal});
    ctx.addEventListener('statechange', () => {
      if (signal.aborted || ctx.state === 'running') return;
      cutTail();
      if (active?.started || trial?.playing || ctx.state === 'closed' && (active || trial || override)) {
        cancel('interrupted', false);
      }
    }, {signal});
    if (previous) deviceChanged();
    return graph.input;
  }
  function connectMain(output) {
    mainGate = context.createGain();
    output.connect(mainGate).connect(context.destination);
  }
  function connectOriginal(input) { if (graph) input.connect(graph.raw); }
  function volumeChanged() {
    if (active && !active.enumerate && (state.muted || state.volume !== active.volume)) cancel('volume', false);
  }
  function pauseForTest() {
    if (state.activeStreamOperationId || state.playbackEngine?.fade || state.playbackEngine?.pendingPromotion ||
        state.autoAdvanceSession && audio.paused || state.tracks[state.current]?.live && !audio.paused) issue('busy');
    const resume = !audio.paused && !audio.ended && !!state.tracks[state.current];
    if (resume) {
      setPlaybackIntent(false);
      audio.pause(); state.playbackEngine?.pauseBuffers();
    }
    return {resume, selection:state.trackSelectionGeneration, intent:state.playbackIntentGeneration};
  }
  function sameSong(token) {
    return token && state.trackSelectionGeneration === token.selection &&
      state.playbackIntentGeneration === token.intent;
  }
  function releaseSong(token, resume) {
    if (resume && token?.resume && sameSong(token) && audio.paused && !audio.ended &&
        !state.playbackWanted && !document.hidden) {
      setPlaybackIntent(true, {clearRecovery:true});
      void playAudio();
    }
  }
  function live(token) {
    if (active !== token) issue('cancelled');
    if (token.sink !== sink() || token.device !== type() || document.hidden) issue('device');
    if (token.song && !sameSong(token.song)) issue('interrupted');
  }
  function disarm(t) {
    if (!t.armed) return;
    t.armed = false;
    release(() => {void window.ripple.roomMic(false).catch(() => {});});
  }
  function releaseCapture(t) {
    if (!t || t.released) return;
    t.released = true;
    // Silence the probe first. No error in an already-detached Web Audio
    // graph may leave a microphone, IPC grant or muted player behind.
    release(() => t.guard?.disconnect());
    stopStream(t.stream);t.stream = null;
    disarm(t);
    if (t.probe) {
      const {probe} = t;
      release(() => {probe.port.onmessage = null; probe.onprocessorerror = null;});
      release(() => probe.port.postMessage('stop'));
      release(() => probe.port.close());
      release(() => probe.disconnect());
    }
    release(() => t.streamNode?.disconnect());
    release(() => t.verifyGraph?.dispose());
    if (t.quiet) release(() => mainGate.gain.setTargetAtTime(1, context.currentTime, .018));
    t.quiet = false;
  }
  function end(t, resume = true) {
    if (!t || active !== t) return;
    active = null;
    clearTimeout(t.watchdog);clearInterval(t.check);
    t.abort.abort(); releaseCapture(t);
    if (t.worker) {
      t.worker.onmessage = t.worker.onerror = null;
      release(() => t.worker.terminate());
    }
    releaseSong(t.song, resume);
  }
  function cancel(code = 'cancelled', resume = true) {
    reference();
    const t = active;
    if (t) {
      end(t, resume);
      t.reject(new Error(code));
    }
    finishTrial(resume, !resume || code === 'device');
    if (override) preview();
    if (code !== 'cancelled') listener('interrupted', {code});
  }
  function loadProcessor() {
    if (!context?.audioWorklet) issue('format');
    if (!loading) {
      const pending = context.audioWorklet.addModule('room-capture-worklet.js')
        .catch(() => {if (loading === pending) loading = null; issue('format');});
      loading = pending;
    }
    return loading;
  }
  async function acquire(t) {
    if (!navigator.mediaDevices?.getUserMedia || !window.ripple?.roomMic) issue('permission');
    // Arm synchronously, so cancellation can revoke the outstanding IPC
    // grant even if the response is still queued on the main thread.
    t.armed = true;
    if (!await window.ripple.roomMic(true)) issue('permission');
    live(t);
    const audioSettings = {echoCancellation:false, noiseSuppression:false, autoGainControl:false,
      channelCount:{ideal:1}, ...(t.mic ? {deviceId:{exact:t.mic}} : {})};
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({video:false, audio:audioSettings}); }
    catch (error) {
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError') issue('permission');
      if (error.name === 'NotReadableError') issue('inuse');
      issue('microphone');
    } finally {
      // Stop a late-arriving stream before any further await. A newer
      // operation may already own a fresh grant, so never revoke its token.
      disarm(t);
    }
    if (active !== t) {
      stopStream(stream);
      issue('cancelled');
    }
    t.stream = stream;
    const track = stream.getAudioTracks()[0];
    if (!track || track.readyState !== 'live') issue('microphone');
    const lost = () => {if (active === t && !t.released) cancel('device', false);};
    track.addEventListener('ended', lost, {signal:t.abort.signal});
    track.addEventListener('mute', () => {if (t.started) lost();}, {signal:t.abort.signal});
    live(t);
    const settings = track.getSettings();
    t.processed = !!(settings.autoGainControl || settings.echoCancellation || settings.noiseSuppression);
    t.input = settings.deviceId || t.mic || 'default';
    if (t.expectedInput && t.input !== t.expectedInput) issue('device');
    const devices = await navigator.mediaDevices.enumerateDevices();
    live(t);
    t.devices = devices;
    if (checkingSink && !devices.some(d => d.kind === 'audiooutput' && isFixed(d.deviceId))) {
      // Input permission does not guarantee any output identity. Keep the
      // pending fixed-device check alive until the endpoint is known.
      if (!t.enumerate) issue('device');
      return;
    }
    const wasPhones = phones, wasChecking = checkingSink;
    ++devicesVersion;
    checkingSink = false;
    if (inspectOutput(devices)) {
      current = undo = lastConfirmed = null; apply();
      if (!t.enumerate) issue('headphones');
      return;
    }
    const next = identify(devices);
    if (missingSink(devices)) {
      detached = true;
      current = undo = lastConfirmed = null; apply();
      if (!t.enumerate) issue('device');
      return;
    }
    const wasDetached = detached;
    detached = false;
    // After explicit permission the fresh device list takes precedence over
    // the cached default. Never bind an anonymous measurement to a previous
    // speaker, or keep that speaker's filters active on an unknown output.
    const lostOutput = next.endsWith(':unidentified') && route && next !== route;
    if (wasPhones || wasChecking || wasDetached || next !== route) {
      route = next;lastConfirmed = undo = null;restore();
    }
    if (lostOutput || t.expectedRoute && binding(next) !== t.expectedRoute) issue('device');
  }
  function analyse(t, samples) {
    live(t);
    releaseCapture(t);
    return new Promise((resolve, reject) => {
      const worker = t.worker = new Worker('room-analyse-worker.js');
      worker.onerror = () => reject(new Error('analysis'));
      worker.onmessage = e => {
        if (e.data?.point) resolve(e.data.point);
        else reject(new Error(e.data?.code || 'analysis'));
      };
      worker.postMessage({samples, rate:context.sampleRate, peak:t.peak}, [samples.buffer]);
    });
  }
  async function measure(t) {
    if (!allowed(type())) issue('device');
    if (!t.enumerate) {
      if (phones) issue('headphones');
      if (state.muted || !(state.volume > 0)) issue('volume');
      if (context.destination.channelCount < 2 || context.destination.maxChannelCount === 1) issue('stereo');
      t.song = pauseForTest();
      t.quiet = true;
      mainGate.gain.setTargetAtTime(0, context.currentTime, .009);
      t.peak = Math.min(1, state.volume / 100) * 10 ** (t.level / 20);
      t.signal = A.signal(context.sampleRate, t.peak);
    }
    // The permission bridge is reached synchronously from the explicit UI gesture.
    await acquire(t);
    live(t);
    if (t.enumerate) return {devices:t.devices, input:t.input, binding:binding()};
    await context.resume(); live(t);
    await loadProcessor(); live(t);
    // An input can arrive already muted or lose signal while the processor
    // module is loading. Don't send even the preflight pulse in that state.
    const input = t.stream.getAudioTracks()[0];
    if (!input || input.readyState !== 'live') issue('microphone');
    if (input.muted || input.enabled === false) issue('muted');
    if (context.state !== 'running') issue('interrupted');
    const started = await new Promise((resolve, reject) => {
      const probe = t.probe = new AudioWorkletNode(context, 'ripple-room-probe', {
        numberOfInputs:1, numberOfOutputs:1, channelCount:1, channelCountMode:'explicit',
        outputChannelCount:[2], processorOptions:t.signal
      });
      probe.onprocessorerror = () => reject(new Error('incomplete'));
      probe.port.onmessage = e => {
        if (active !== t) return;
        const d = e.data;
        if (d.type === 'error') { reject(new Error(d.code)); return; }
        if (d.type === 'complete') { resolve(d.samples); return; }
        if (d.type === 'progress') {
          const f = t.signal.frame;
          const phase = d.position < f.head ? 0 : d.position < f.main ? 1 :
            2 + Math.floor((d.position - f.main) / f.slot);
          t.progress({fraction:d.position / f.total, level:dbFrom(d.peak), phase});
        }
      };
      // A hard ceiling remains in place even during the acoustic verification
      // pass. The microphone input and output samples never share a buffer.
      const guard = t.guard = context.createWaveShaper();
      guard.curve = Float32Array.from({length:8193}, (_, i) => Math.max(-.04, Math.min(.04, i/4096 - 1)));
      t.started = true;
      t.streamNode = context.createMediaStreamSource(t.stream);
      t.streamNode.connect(probe);
      if (t.verify) {
        t.verifyGraph = C.create(context);
        t.verifyGraph.configure(t.verify);
        probe.connect(t.verifyGraph.input);
        t.verifyGraph.output.connect(guard);
      } else probe.connect(guard);
      guard.connect(context.destination);
    });
    live(t);
    t.progress({fraction:1, level:-120, phase:6});
    const point = await analyse(t, started);
    live(t);
    return {point, processed:t.processed, input:t.input, binding:binding(), devices:t.devices};
  }
  function start({mic = '', level = -36, enumerate = false, verify, expectedRoute, expectedInput, progress = () => {}}) {
    if (active || trial || !context) return Promise.reject(new Error('busy'));
    if (context.state === 'closed' || document.hidden) return Promise.reject(new Error('interrupted'));
    preview();
    const t = active = {mic, level:[-42,-36,-30].includes(level) ? level : -36, enumerate, verify, expectedRoute,
      expectedInput, progress, abort:new AbortController(), sink:sink(), device:type(), volume:state.volume};
    const stop = new Promise((resolve, reject) => { t.reject = reject; });
    t.watchdog = setTimeout(() => cancel('timeout'), 26000);
    t.check = setInterval(() => {
      if (active !== t) return;
      if (t.sink !== sink() || t.device !== type()) cancel('device', false);
      else if (t.song && (!audio.paused || !sameSong(t.song))) cancel('interrupted', false);
    }, 100);
    return Promise.race([measure(t), stop]).finally(() => end(t));
  }

  // Render only the chosen local excerpt, twice, at the current output
  // rate. Ignore unavailable sources instead of requesting network audio.
  function hasLocal() {
    const track = state.tracks[state.current];
    return !!(track?.path && !track.live && Number.isFinite(audio.duration) &&
      audio.duration >= 1 && audio.duration <= 360 && state.audioContext.sampleRate * audio.duration < 25e6);
  }
  async function sourceBuffer(t) {
    let bytes;
    if (t.local) {
      if (!hasLocal()) issue('source');
      const {id, path} = state.tracks[state.current];
      const loaded = await window.ripple.localAudioRead({id,path});
      if (!loaded?.ok) issue('source');
      bytes = loaded.bytes.buffer.slice(loaded.bytes.byteOffset, loaded.bytes.byteOffset + loaded.bytes.byteLength);
    } else {
      const response = await fetch('assets/audio/tidal-notes.flac', {signal:t.abort.signal});
      if (!response.ok) issue('source');
      bytes = await response.arrayBuffer();
    }
    if (trial !== t) issue('cancelled');
    const buffer = await context.decodeAudioData(bytes);
    if (trial !== t) issue('cancelled');
    if (buffer.duration < .5) issue('source');
    t.start = Math.max(0, Math.min(buffer.duration - 8, t.start));
    t.duration = Math.min(8, buffer.duration - t.start);
    if (!context.createBuffer) return buffer;
    // Use the same sample-accurate excerpt for scoring, looping and replay.
    // The full decode can be released. No edit ever touches the source file.
    const rate = buffer.sampleRate, frames = Math.min(buffer.length, Math.round(t.duration * rate));
    const first = Math.min(buffer.length - frames, Math.round(t.start * rate));
    const clip = context.createBuffer(buffer.numberOfChannels, frames, rate);
    const fade = Math.min(frames >> 1, Math.round(rate * .005));
    for (let c = 0; c < clip.numberOfChannels; c++) {
      const samples = clip.getChannelData(c);
      samples.set(buffer.getChannelData(c).subarray(first, first + frames));
      // Arbitrary end points can be opposite in phase. Join at zero on both
      // channels without offsetting the chosen excerpt or its repeat period.
      for (let i = 0; i < fade; i++) {
        const gain = .5 - .5 * Math.cos(Math.PI * i / fade);
        samples[i] *= gain; samples[frames - 1 - i] *= gain;
      }
    }
    t.start = 0; t.duration = frames / rate;
    return clip;
  }
  async function score(t, choice) {
    if (trial !== t) issue('cancelled');
    const fx = SoundLabCore.route(choice === 'current' ? prefs : target?.prefs || prefs, state.audioFx);
    if (state.audioFx !== 'off' && !fx.legacy && !fx.exclusive && !fx.replaced) return null;
    const rate = context.sampleRate;
    const frames = Math.floor(t.duration * rate);
    const c = new OfflineAudioContext(2, frames, rate);
    const s = c.createBufferSource(), processor = C.create(c), lab = SoundLabCore.create(c);
    s.buffer = t.buffer;
    try {
      let cursor = s;
      for (const original of state.eqNodes) {
        const eq = c.createBiquadFilter();
        eq.type = original.type; eq.frequency.value = original.frequency.value;
        eq.gain.value = original.gain.value; eq.Q.value = original.Q.value;
        cursor = cursor.connect(eq);
      }
      cursor.connect(lab.input);
      lab.configure(fx.prefs, SoundLabCore.eqFilters(state.eqGains));
      const {plan,dry} = audible(t.record, choice);
      s.connect(processor.raw); lab.output.connect(processor.input);
      processor.configure(plan, dry);
      const low = c.createBiquadFilter(), presence = c.createBiquadFilter();
      low.type = 'highpass';low.frequency.value = 60;low.Q.value = .5;
      presence.type = 'highshelf';presence.frequency.value = 1650;presence.gain.value = 4;
      processor.output.connect(low).connect(presence).connect(c.destination);
      s.start(0, t.start, t.duration);
      const rendered = await c.startRendering();
      let sum = 0;
      for (let ch = 0; ch < 2; ch++) for (const v of rendered.getChannelData(ch)) sum += v * v;
      return sum > frames * 1e-9 ? sum : null;
    } finally {lab.dispose();processor.dispose();}
  }
  function detachSource(t, source) {
    source.onended = null;
    release(() => source.disconnect());
    t.sources.delete(source);
    if (trial !== t && !t.sources.size) {
      release(() => t.amp?.disconnect());
      if (retiringTrial === t) retiringTrial = null;
    }
  }
  function makeSource(t) {
    const source = context.createBufferSource();
    t.sources.set(source, Infinity);
    source.onended = () => detachSource(t, source);
    source.buffer = t.buffer;
    source.loop = true;
    source.loopStart = t.start;
    source.loopEnd = t.start + t.duration;
    source.connect(t.amp);
    return source;
  }
  function stopSource(t, source, at) {
    // stop() replaces an earlier scheduled stop. Never extend a previous
    // replay past its hand-off when finishing the whole comparison.
    if (at >= t.sources.get(source)) return;
    t.sources.set(source, at);
    try { source.stop(at); } catch { detachSource(t, source); }
  }
  function cutTail() {
    const t = retiringTrial;
    if (!t) return;
    retiringTrial = null;
    for (const source of t.sources.keys()) {
      release(() => source.stop());
      detachSource(t, source);
    }
  }
  function finishTrial(resume = true, immediate = false) {
    const t = trial;
    if (immediate || t) cutTail();
    if (!t) return;
    trial = null;
    clearInterval(t.clock); t.abort.abort();
    if (t.sources.size) {
      retiringTrial = t;
      // A suspended or replaced clock cannot deliver onended for old
      // replays. Keep every source reachable through the last release ramp.
      if (immediate || context.state !== 'running' || !t.playing) cutTail();
      else {
        const now = context.currentTime;
        t.amp.gain.cancelScheduledValues(now);
        t.amp.gain.setTargetAtTime(0, now, .003);
        for (const source of t.sources.keys()) stopSource(t, source, now + .025);
      }
    } else release(() => t.amp?.disconnect());
    t.buffer = t.source = null;
    preview();
    releaseSong(t.song, resume);
  }
  function switchTrial(index, replay = false) {
    const t = trial;
    if (!t || !t.source || !sameSong(t.song) || t.sink !== sink()) return;
    const j = index === 1 ? 1 : 0;
    t.current = j;
    preview(t.record, t.choices[j]);
    const now = context.currentTime, level = .78 * (t.levels?.[j] ?? 1);
    if (!replay) {
      if (t.replaying && t.when > now) {
        // Keep the retiring source's fade intact. Only replace the gain
        // scheduled for the new source at the exact hand-off.
        t.amp.gain.cancelScheduledValues(t.when);
        t.amp.gain.setTargetAtTime(level, t.when, .01);
      } else t.amp.gain.setTargetAtTime(level, now, .015);
      return;
    }
    try {
      const previous = t.source, at = now + .035;
      const replacement = makeSource(t);
      t.amp.gain.cancelScheduledValues(now);
      t.amp.gain.setTargetAtTime(0, now, .005);
      t.amp.gain.setTargetAtTime(level, at, .01);
      replacement.start(at, t.start);
      if (t.when > now) {
        // Superseded before its first sample. Don't queue a silent loop.
        release(() => previous.stop());
        detachSource(t, previous);
      } else stopSource(t, previous, at);
      t.source = replacement;
      t.when = at;
      t.replaying = true;
    } catch {
      finishTrial(true, true);
      listener('interrupted', {code:'source'});
    }
  }
  async function compare(record, ids, local = false) {
    if (trial || active) issue('busy');
    if (phones) issue('headphones');
    if (state.muted || state.volume === 0) issue('volume');
    if (detached || checkingSink || !allowed(type()) || record.binding !== binding()) issue('device');
    if (ids.length !== 2 || ids[0] === ids[1]) issue('same');
    preview();
    const song = pauseForTest();
    const t = trial = {record, song, local, sources:new Map(), abort:new AbortController(), start:local ? audio.currentTime : 18,
      choices:Math.random() < .5 ? [...ids] : [...ids].reverse(), sink:sink()};
    t.clock = setInterval(() => {
      if (trial === t && (!sameSong(song) || !audio.paused || t.sink !== sink())) cancel('interrupted', false);
    }, 80);
    try {
      await context.resume();
      if (trial !== t) issue('cancelled');
      t.buffer = await sourceBuffer(t);
      const scores = [];
      for (const id of t.choices) scores.push(await score(t, id).catch(() => null));
      if (trial !== t) issue('cancelled');
      if (!sameSong(song) || !audio.paused || t.sink !== sink() || context.state !== 'running') issue('interrupted');
      if (scores.every(x => Number.isFinite(x) && x > 0)) t.levels = scores.map(x => Math.sqrt(Math.min(...scores) / x));
      t.amp = context.createGain();t.amp.gain.value = 0;
      t.amp.connect(state.fxBusIn);
      t.source = makeSource(t);
      switchTrial(0);
      t.when = context.currentTime + .065;
      t.source.start(t.when, t.start);t.playing = true;
      return {matched:!!t.levels, duration:t.duration};
    } catch (error) {
      if (trial !== t) issue('cancelled');
      finishTrial();
      throw error;
    }
  }
  function reveal() { return trial ? [...trial.choices] : []; }

  document.addEventListener('ripple:selection-changed', () => {
    cutTail();
    if (active || trial || override) cancel('interrupted', false);
  });
  navigator.mediaDevices?.addEventListener('devicechange', deviceChanged);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cutTail();
    if (document.hidden && (active || trial || override)) cancel('interrupted', false);
  });
  window.addEventListener('blur', () => {
    cutTail();
    if (active || trial || override) cancel('interrupted', false);
  });
  window.addEventListener('pagehide', () => cancel('interrupted', false));
  return {connect, connectMain, connectOriginal, configure, deviceChanged, outputsChanged, volumeChanged,
    stageDevice, targetProfile:()=>target ? clone(target.prefs) : null, describe, start, cancel, preview, reference, monitorState:()=>graph?.inspect(), records, confirm, bypass, revert, hasLocal, compare, switchTrial, reveal, finishTrial};
})();

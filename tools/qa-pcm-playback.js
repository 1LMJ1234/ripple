(async () => {
  const checks = [], rendererErrors = [], details = { phases: [] };
  const started = performance.now();
  const assert = (value, message) => { if (!value) throw Error(message); checks.push(message); };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (condition, timeout = 6000) => {
    const deadline = performance.now() + timeout;
    while (!condition() && performance.now() < deadline) await wait(25);
    return Boolean(condition());
  };
  const onError = event => rendererErrors.push(event.message || String(event.reason));
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onError);
  const onlineDescriptor = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  let engine, oldSource, nativeStop, stopProbe;
  const snapshot = () => {
    const pcm = engine?.bufferState, next = pcm?.next;
    return {
      atMs: Math.round(performance.now() - started), currentIndex: state.current,
      currentId: state.tracks[state.current]?.id || '', queue: [...state.playQueue],
      mode: state.playMode, sleep: state.sleep, playbackWanted: state.playbackWanted,
      audio: { paused: audio.paused, ended: audio.ended, seeking: audio.seeking,
        currentTime: audio.currentTime, duration: Number.isFinite(audio.duration) ? audio.duration : null,
        readyState: audio.readyState, source: audio.currentSrc, error: audio.error?.message || '' },
      context: { state: state.audioContext?.state, currentTime: state.audioContext?.currentTime },
      engine: engine?.inspect(), preparedId: engine?.prepared?.track.id || '',
      buffer: pcm ? { trackId: pcm.track.id, paused: pcm.paused, offset: pcm.offset,
        at: pcm.at, end: pcm.end, duration: pcm.buffer.duration,
        nextId: next?.track.id || '', nextAt: next?.at ?? null } : null,
      oldScheduledSource: stopProbe ? { ...stopProbe } : null
    };
  };
  const record = phase => details.phases.push({ phase, ...snapshot() });
  try {
    // These are real imported local WAVs. An explicit pure-music confirmation
    // prevents matching requests; the renderer offline flag prevents retries.
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    state.autoHide = false; setFocusHidden(false); closePanel(); closePlayQueue();
    switchView('player', { transition: false });
    const fixtureDirectory = window.__qaAudioDirectory;
    const files = ['gapless-a.wav', 'gapless-b.wav', 'loud.wav', 'quiet.wav'];
    const imported = await ripple.importAudioPaths(files.map(name => fixtureDirectory + name));
    assert(imported.length === 4 && imported.every(track => track.path && track.contentFingerprint && track.id.startsWith('local-'))
      && new Set(imported.map(track => track.id)).size === 4, 'four real WAV files import with unique stable local identities');
    // Resolve by filename: correctness must not depend on importer completion order.
    const tracks = files.map(name => imported.find(track => track.path.replace(/\\/g, '/').endsWith('/' + name)));
    assert(tracks.every(Boolean), 'A, B, C and D resolve to the requested fixture files');
    for (const track of tracks) {
      const result = await ripple.matchSelect({ trackId: track.id, pure: true });
      assert(result?.ok && (await ripple.matchGet(track.id))?.pure === true, track.title + ': confirmed pure music without online matching');
      track.userConfirmed = true;
    }
    const [a, b, c, d] = tracks;
    details.fixtures = tracks.map((track, index) => ({ role: 'ABCD'[index], file: files[index], id: track.id, duration: track.duration }));
    setPlaybackIntent(false); audio.pause(); audio.loop = false;
    state.tracks = tracks; state.current = -1; state.playQueue = []; state.radioActive = false;
    state.playMode = 'sequence'; syncPlayModeButton(); setSleepTimer('0');
    selectTrack(0, false, { deferEnrichment: true }); ensureAudioAnalysis();
    state.volume = 0; applyMasterGain(); engine = state.playbackEngine;
    assert(Boolean(engine) && engine.context === state.audioContext, 'real playback engine is attached to the native audio graph');
    engine.configure({ gapless: true, crossfadeSeconds: 0, normalization: false });
    replacePlayQueue([b.id, d.id]);
    setPlaybackIntent(true); assert(await playAudio(), 'native media playback starts with muted master output');
    assert(await until(() => engine.bufferState?.next?.track.id === b.id && !engine.bufferState.paused, 12000), 'B is actually pre-scheduled as a native PCM source after A');
    assert(engine.inspect().gaplessBoundary?.differenceMs === 0, 'initial PCM sources share an exact end/start boundary');
    assert(engine.bufferBytes <= PlaybackEngine.MAX_PCM_BYTES, 'decoded PCM stays within the 96 MiB memory budget');
    record('A playing, B already scheduled');

    oldSource = engine.bufferState.next.source;
    nativeStop = oldSource.stop;
    stopProbe = { calls: 0, ended: false, scheduledAt: engine.bufferState.next.at, canceledAt: null };
    oldSource.addEventListener('ended', () => { stopProbe.ended = true; }, { once: true });
    // Observe cancellation while still invoking the real AudioBufferSourceNode.stop.
    // No clocks, buffer objects, selection callbacks or engine ticks are mocked.
    oldSource.stop = function (...args) {
      stopProbe.calls += 1; stopProbe.canceledAt = engine.context.currentTime;
      return nativeStop.apply(this, args);
    };
    replacePlayQueue([c.id, d.id]);
    assert(stopProbe.calls === 1 && stopProbe.canceledAt < stopProbe.scheduledAt, 'changing next song invokes native stop on B before its scheduled start');
    assert(await until(() => engine.bufferState?.next?.track.id === c.id, 6000), 'queue replacement schedules C in place of B');
    assert(engine.bufferState.next.source !== oldSource && engine.inspect().gaplessBoundary?.differenceMs === 0, 'C uses a new native source at the unchanged continuous PCM boundary');
    assert(await until(() => stopProbe.ended, 1200), 'the canceled B source emits its native ended event');
    assert(AdvancedListening.nextTrack()?.id === c.id && state.playQueue[0] === c.id, 'renderer next-song plan and persisted queue both point to C');
    record('B canceled, C scheduled');
    assert(await until(() => state.tracks[state.current]?.id === c.id, 7500), 'natural A-to-C boundary commits C without playing removed B');
    assert(await until(() => engine.bufferState?.track.id === c.id && !engine.bufferState.paused && !audio.paused && engine.clock() > .04, 1200), 'C keeps an active PCM buffer and playing shadow media after queue-to-selection handoff');
    assert(!state.playQueue.includes(c.id) && !state.playQueue.includes(b.id) && state.playQueue[0] === d.id, 'actual playback consumes C once and leaves D as the next queued song');
    // D is decoded asynchronously after the accepted C handoff. Wait for the
    // actual schedule rather than assuming its IPC/decode completes in 50ms.
    assert(await until(() => engine.bufferState?.track.id === c.id
      && engine.bufferState.next?.track.id === d.id, 1200), 'following PCM plan agrees with the remaining D queue before C ends');
    record('C committed, buffer remains active');

    // Restart A to give the mode and sleep tests a full five-second runway.
    setPlaybackIntent(false); audio.pause();
    replacePlayQueue([]); state.playMode = 'sequence'; syncPlayModeButton();
    selectTrack(0, true, { deferEnrichment: true });
    assert(await until(() => engine.bufferState?.track.id === a.id && engine.bufferState.next?.track.id === b.id && !audio.paused, 8000), 'fresh A playback schedules the ordinary sequence target B');
    cyclePlayMode(); cyclePlayMode();
    assert(state.playMode === 'one', 'normal mode control reaches single-track repeat');
    assert(await until(() => !engine.bufferState?.next && !engine.prepared, 1200), 'single-track repeat cancels the previous cross-track PCM plan');
    assert(state.tracks[state.current]?.id === a.id && !audio.paused && engine.bufferState?.track.id === a.id, 'changing to single repeat preserves current A playback');
    record('single repeat blocks next PCM');
    cyclePlayMode(); cyclePlayMode();
    assert(state.playMode === 'sequence', 'normal mode control returns to sequence playback');
    assert(await until(() => engine.bufferState?.next?.track.id === b.id, 2500), 'leaving single repeat restores the current sequence target');

    setSleepTimer('end');
    assert(await until(() => !engine.bufferState?.next && !engine.prepared, 1200), 'end-of-track sleep cancels pending next PCM before the boundary');
    assert(state.sleep.mode === 'end' && state.tracks[state.current]?.id === a.id && !audio.paused, 'sleep preserves the active current song while preventing the next one');
    record('end-of-track sleep blocks next PCM');
    setSleepTimer('0');
    assert(await until(() => engine.bufferState?.next?.track.id === b.id, 2500), 'canceling sleep automatically restores B without manually preparing or ticking the engine');
    assert(state.sleep.mode === 'off' && engine.inspect().gaplessBoundary?.differenceMs === 0, 'resumed PCM still uses an exact continuous boundary');
    record('cancel sleep restores scheduled PCM');
    assert(rendererErrors.length === 0, 'no renderer errors or unhandled rejections during native queue playback checks');
    return { ok: true, checks, details, rendererErrors, elapsedMs: Math.round(performance.now() - started),
      conditions: { nativeAudioContext: true, realImportedWav: true, masterVolume: 0,
        rendererOfflineFlag: true, explicitPureMusicConfirmation: true,
        boundary: 'natural WebAudio clock; no forced engine ticks or synthetic track commits',
        cancellationProbe: 'observer wraps native stop and verifies native ended event' } };
  } catch (error) {
    return { ok: false, checks, details, rendererErrors, error: error.stack, failureState: snapshot(), elapsedMs: Math.round(performance.now() - started) };
  } finally {
    if (oldSource && nativeStop) oldSource.stop = nativeStop;
    clearTimeout(state.sleepTick); state.sleepTick = 0; state.sleep = { mode: 'off', endAt: 0 };
    localStorage.removeItem('ripple-sleep-timer');
    setPlaybackIntent(false); audio.pause(); engine?.configure({ gapless: false, crossfadeSeconds: 0, normalization: false });
    if (onlineDescriptor) Object.defineProperty(navigator, 'onLine', onlineDescriptor); else delete navigator.onLine;
    window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onError);
  }
})()

(function (root) {
  'use strict';
  const MAX_PCM_BYTES = 96 * 1024 * 1024;
  function equalPower(points = 128) {
    const outgoing = new Float32Array(points), incoming = new Float32Array(points);
    for (let i = 0; i < points; i += 1) { const phase = i / (points - 1) * Math.PI / 2; outgoing[i] = Math.cos(phase); incoming[i] = Math.sin(phase); }
    return { outgoing, incoming };
  }
  function normalizationGain(record, headroomDb = 0) {
    if (!record || !Number.isFinite(Number(record.gainDb))) return 1;
    const gain = Math.pow(10, Math.max(-24, Math.min(12, Number(record.gainDb))) / 20);
    const peak = Math.max(0, Number(record.peak) || 0);
    // Unknown peaks never authorize amplification. Sample peaks have 2 dB
    // intersample margin plus the supplied EQ/effect boost budget.
    const safe = peak > 0 ? Math.pow(10, -(2 + Math.max(0, headroomDb)) / 20) / peak : 1;
    return Math.max(.01, Math.min(gain, safe));
  }
  class Engine {
    constructor(options) {
      this.options = options; this.audio = options.audio; this.context = options.context;
      this.primaryGain = this.context.createGain();
      options.source.disconnect(); options.source.connect(this.primaryGain); this.primaryGain.connect(options.inputNode);
      this.secondary = new Audio(); this.secondary.preload = 'auto'; this.secondary.crossOrigin = 'anonymous';
      this.secondaryGain = this.context.createGain(); this.secondaryGain.gain.value = 0;
      this.secondarySource = this.context.createMediaElementSource(this.secondary); this.secondarySource.connect(this.secondaryGain); this.secondaryGain.connect(options.inputNode);
      this.settings = { crossfadeSeconds: 0, gapless: false, normalization: false };
      this.generation = 0; this.buffers = new Map(); this.loading = new Map(); this.records = new Map(); this.bufferBytes = 0;
      this.decodeQueue = Promise.resolve(); this.analysisRevision = 0; this.prepareRevision = 0; this.destroyed = false; this.metadataWaiters = new Set(); this.promotionTimer = null;
      this.bufferState = null; this.prepared = null; this.fade = null; this.pendingPromotion = null; this.analysis = null; this.analysisQueue = []; this.listeners = [];
      this.committingTransition = false; this.advanceBlocked = false;
      this.status = { mode: 'ordinary', message: '普通切歌', normalization: 'off' };
      this.listen('timeupdate', () => this.tick());
      this.listen('pause', () => { if (!this.internalPause) this.pauseBuffers(); });
      this.listen('play', () => { if (this.bufferState?.paused) this.resumeBuffers(); this.prepareNext(); });
      this.listen('seeking', () => { if ((this.suppressSeekUntil || 0) > this.context.currentTime) return; if (!this.internalSeek && this.bufferState) this.seekBuffered(Number(this.audio.currentTime) || 0); else if (!this.internalSeek && this.fade) this.cancelFade(); });
      this.listen('ratechange', () => { if (!this.bufferState || this.bufferState.paused) return; this.seekBuffered(this.clock()); });
      this.timer = setInterval(() => this.tick(), 40);
    }
    listen(type, callback) { this.audio.addEventListener(type, callback); this.listeners.push([type, callback]); }
    waitMetadata(delay) {
      if (this.audio.readyState >= 1 || this.destroyed) return Promise.resolve();
      return new Promise((resolve) => {
        let timer;
        const done = () => { clearTimeout(timer); this.audio.removeEventListener('loadedmetadata', done); this.metadataWaiters.delete(done); resolve(); };
        this.metadataWaiters.add(done); this.audio.addEventListener('loadedmetadata', done); timer = setTimeout(done, delay);
      });
    }
    configure(settings = {}) {
      this.settings = { crossfadeSeconds: Math.max(0, Math.min(12, Number(settings.crossfadeSeconds) || 0)), gapless: settings.gapless === true, normalization: settings.normalization === true };
      if (!this.settings.crossfadeSeconds) this.cancelFade();
      if (!this.settings.gapless && this.bufferState) this.releaseBuffered();
      if (!this.settings.normalization) this.cancelAnalysis();
      this.applyLoudness(); this.loadLoudness(this.options.getTrack?.()); this.prepareNext();
      return { ...this.settings };
    }
    report(mode, message, extra = {}) {
      this.status = { ...this.status, mode, message, ...extra }; this.options.onStatus?.({ ...this.status });
    }
    selected(track, { transition = '' } = {}) {
      if (transition === 'gapless' && this.bufferState?.track.id === track?.id) {
        this.generation += 1; this.cancelAnalysis();
        this.syncShadow(); this.applyLoudness(); this.prepareNext(); return;
      }
      if (transition === 'crossfade' && this.pendingPromotion?.track.id === track?.id) {
        this.generation += 1; this.cancelAnalysis(); this.loadLoudness(track);
        const elapsed = this.secondary.currentTime || 0;
        const promotion = this.pendingPromotion;
        this.primaryGain.gain.cancelScheduledValues(this.context.currentTime); this.primaryGain.gain.value = 0;
        const promote = async () => {
          try {
            await this.waitMetadata(1200);
            if (this.pendingPromotion !== promotion) return;
            this.suppressSeekUntil = this.context.currentTime + .25;
            this.internalSeek = true; this.audio.currentTime = elapsed + Math.max(0, this.context.currentTime - promotion.at); this.internalSeek = false;
            await this.audio.play();
            if (this.pendingPromotion !== promotion || this.destroyed) return;
            const now = this.context.currentTime, gain = this.trackGain(track);
            this.primaryGain.gain.setTargetAtTime(gain, now, .015); this.secondaryGain.gain.setTargetAtTime(0, now, .015);
            this.promotionTimer = setTimeout(() => { this.promotionTimer = null; if (this.pendingPromotion !== promotion) return; this.secondary.pause(); this.secondary.removeAttribute('src'); this.pendingPromotion = null; this.prepareNext(); }, 100);
          } catch { if (this.pendingPromotion === promotion) { this.cancelFade(); this.report('ordinary', '交叠衔接失败，已返回普通播放'); } }
        };
        promote(); return;
      }
      this.generation += 1; this.cancelFade(); this.stopBuffers(); this.cancelAnalysis(); this.prepared = null;
      this.audio.muted = false; this.primaryGain.gain.cancelScheduledValues(this.context.currentTime); this.primaryGain.gain.value = this.trackGain(track);
      this.report('ordinary', '普通播放'); this.loadLoudness(track); this.prepareNext();
    }
    trackGain(track) { return this.settings.normalization ? normalizationGain(track?.replayGain || this.records.get(track?.id), this.options.getEqHeadroomDb?.() || 0) : 1; }
    applyLoudness() {
      const track = this.options.getTrack?.(), gain = this.trackGain(track), now = this.context.currentTime;
      if (!this.fade && !this.pendingPromotion) this.primaryGain.gain.setTargetAtTime(this.bufferState ? 0 : gain, now, .05);
      if (this.bufferState?.gain) this.bufferState.gain.gain.setTargetAtTime(gain, now, .05);
      this.report(this.status.mode, this.status.message, { normalization: !this.settings.normalization ? 'off' : track?.replayGain ? 'ReplayGain' : this.records.has(track?.id) ? 'measured' : this.analysis ? 'analyzing' : 'unavailable', gainDb: 20 * Math.log10(gain) });
    }
    async loadLoudness(track) {
      if (!this.settings.normalization || !track?.id) return;
      this.cancelAnalysis();
      const request = this.analysisRevision;
      const generation = this.generation;
      const current = () => !this.destroyed && request === this.analysisRevision && generation === this.generation && this.settings.normalization;
      if (track.replayGain) { this.applyLoudness(); return; }
      if (this.records.has(track.id)) { this.applyLoudness(); return; }
      const cached = await root.ripple?.loudnessGet?.(track.id, track.contentFingerprint).catch(() => null);
      if (!current()) return;
      if (cached) { this.records.set(track.id, cached); this.applyLoudness(); return; }
      if (!track.path) { this.applyLoudness(); return; }
      try {
        const buffer = await this.decode(track);
        if (!current()) return;
        const token = `analysis-${generation}-${Date.now()}`;
        const worker = new Worker('audio-analysis-worker.js');
        this.analysis = { worker, token, trackId: track.id };
        const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, channel) => new Float32Array(buffer.getChannelData(channel)));
        const timeout = setTimeout(() => { if (this.analysis?.token === token) { this.cancelAnalysis(); this.report(this.status.mode, this.status.message, { normalization: 'timeout' }); } }, 35000);
        this.analysis.timeout = timeout;
        worker.onmessage = async ({ data }) => {
          if (data.token !== token || !current()) return;
          clearTimeout(timeout); worker.terminate(); this.analysis = null;
          if (data.ok && this.settings.normalization) { this.records.set(track.id, data.data); await root.ripple?.loudnessSet?.(track.id, track.contentFingerprint, data.data).catch(() => {}); }
          this.applyLoudness();
        };
        worker.onerror = () => { if (current()) { this.cancelAnalysis(); this.applyLoudness(); } };
        worker.postMessage({ token, channels, sampleRate: buffer.sampleRate }, channels.map((channel) => channel.buffer)); this.applyLoudness();
      } catch { if (current()) this.applyLoudness(); }
    }
    cancelAnalysis() { this.analysisRevision += 1; if (this.analysis) { clearTimeout(this.analysis.timeout); try { this.analysis.worker.postMessage({ token: this.analysis.token, cancel: true }); } catch {} this.analysis.worker.terminate(); this.analysis = null; } }
    async decode(track) {
      if (!track?.path) throw new Error('仅本地歌曲支持 PCM 预取');
      if (this.buffers.has(track.id)) return this.buffers.get(track.id);
      if (this.destroyed) throw new Error('播放器已经关闭');
      if (this.loading.get(track.id)?.generation === this.generation) return this.loading.get(track.id);
      const generation = this.generation;
      const task = this.decodeQueue.then(async () => {
        if (this.destroyed || generation !== this.generation) throw new Error('预取已取消');
        const bytes = await root.ripple.localAudioRead({ id: track.id, path: track.path });
        if (this.destroyed || generation !== this.generation) throw new Error('预取已取消');
        if (!bytes?.ok || !bytes.bytes) throw new Error(bytes?.error || '本地解码读取失败');
        const array = bytes.bytes instanceof Uint8Array ? bytes.bytes : new Uint8Array(bytes.bytes);
        const buffer = await this.context.decodeAudioData(array.buffer.slice(array.byteOffset, array.byteOffset + array.byteLength));
        if (this.destroyed || generation !== this.generation) throw new Error('预取已取消');
        const size = buffer.length * buffer.numberOfChannels * 4;
        if (size > MAX_PCM_BYTES || buffer.duration > 900) throw new Error('PCM 预取超过内存或时长限制');
        for (const [id, old] of this.buffers) {
          if (this.bufferBytes + size <= MAX_PCM_BYTES) break;
          if (id === this.bufferState?.track.id || id === this.prepared?.track.id) continue;
          this.bufferBytes -= old.length * old.numberOfChannels * 4; this.buffers.delete(id);
        }
        if (this.bufferBytes + size > MAX_PCM_BYTES) throw new Error('两首 PCM 超过 96 MiB 预算');
        this.buffers.set(track.id, buffer); this.bufferBytes += size;
        return buffer;
      }).finally(() => { if (this.loading.get(track.id) === task) this.loading.delete(track.id); });
      task.generation = generation;
      this.decodeQueue = task.catch(() => {});
      this.loading.set(track.id, task); return task;
    }
    nextCandidate() {
      const current = this.options.getTrack?.();
      if (!current || this.options.canAdvance?.() === false) return null;
      const next = this.options.getNextTrack?.();
      return next && next.id !== current.id ? next : null;
    }
    stopScheduledNext() {
      const next = this.bufferState?.next;
      if (!next) return;
      try { next.source.stop(); } catch {}
      next.source.disconnect(); next.gain.disconnect(); this.bufferState.next = null;
    }
    reconcileNext(next) {
      const id = next?.id;
      if (this.bufferState?.next && this.bufferState.next.track.id !== id) this.stopScheduledNext();
      if (this.fade && this.fade.track.id !== id) this.cancelFade();
      if (this.prepared && this.prepared.track.id !== id) {
        this.prepared = null;
        if (!this.fade && !this.pendingPromotion) { this.secondary.pause(); this.secondary.removeAttribute('src'); }
      }
    }
    commitTransition(track, transition) {
      // Removing the promoted item from the UI queue calls prepareNext before
      // selectTrack updates the current item. Preserve the already accepted
      // handoff through that synchronous intermediate state.
      this.committingTransition = true;
      try { return this.options.commitTrack?.(track, transition) !== false; }
      finally { this.committingTransition = false; }
    }
    async prepareNext() {
      if (this.destroyed || this.committingTransition || this.pendingPromotion) return;
      const request = ++this.prepareRevision;
      const current = this.options.getTrack?.(), next = this.nextCandidate();
      this.reconcileNext(next);
      if (!next || this.fade) return;
      const generation = this.generation;
      const fresh = () => !this.destroyed && request === this.prepareRevision && generation === this.generation
        && this.options.getTrack?.()?.id === current.id && this.nextCandidate()?.id === next.id;
      if (this.settings.gapless && current.path && next.path) {
        try {
          const currentBuffer = await this.decode(current), nextBuffer = await this.decode(next);
          if (!fresh() || !this.settings.gapless) return;
          this.prepared = { track: next, buffer: nextBuffer };
          if (!this.audio.paused && !this.bufferState) this.startBuffered(current, currentBuffer, Number(this.audio.currentTime) || 0);
          else if (this.bufferState && !this.bufferState.paused) this.scheduleBufferNext();
          this.report('gapless-ready', '本地 PCM 已预取，连续调度待就绪');
          return;
        } catch (error) { if (fresh()) this.report('ordinary', `${error.message}，使用普通切歌`); }
      }
      if (fresh() && this.settings.crossfadeSeconds && next.url) {
        if (this.prepared?.track.id === next.id && this.prepared.url === next.url) return;
        this.prepared = { track: next, url: next.url };
        this.secondary.src = next.url; this.secondary.load();
        this.report('crossfade-ready', '下一首已预载，可用时等功率交叠');
      }
    }
    tick() {
      if (this.options.canAdvance?.() === false) {
        if (!this.advanceBlocked) { this.advanceBlocked = true; this.prepareRevision += 1; this.reconcileNext(null); }
        return;
      }
      if (this.advanceBlocked) { this.advanceBlocked = false; this.prepareNext(); }
      if (this.bufferState && !this.bufferState.paused) {
        const state = this.bufferState, clock = this.clock();
        if (state.next && this.context.currentTime >= state.next.at) this.promoteBuffer();
        else if (!state.next && clock >= state.buffer.duration - .05) this.releaseBuffered();
        else if (!state.next && this.prepared?.buffer) this.scheduleBufferNext();
        return;
      }
      if (!this.bufferState && this.settings.gapless && this.prepared?.buffer && !this.audio.paused) {
        const track = this.options.getTrack?.(), buffer = this.buffers.get(track?.id);
        if (buffer) { this.startBuffered(track, buffer, Number(this.audio.currentTime) || 0); return; }
      }
      if (this.audio.paused || this.fade || this.pendingPromotion || !this.prepared || !this.settings.crossfadeSeconds || !Number.isFinite(this.audio.duration)) return;
      const remaining = this.audio.duration - this.audio.currentTime;
      if (remaining > .15 && remaining <= this.settings.crossfadeSeconds && this.secondary.readyState >= 2) this.startFade(Math.min(this.settings.crossfadeSeconds, remaining));
    }
    async startFade(seconds) {
      const track = this.prepared?.track;
      if (!track || this.nextCandidate()?.id !== track.id) { this.prepareNext(); return; }
      const generation = this.generation, now = this.context.currentTime;
      this.secondary.currentTime = 0; this.secondaryGain.gain.value = 0;
      const fade = this.fade = { track, generation, at: now, seconds };
      try {
        await this.secondary.play();
        if (this.fade !== fade || generation !== this.generation || this.destroyed) return;
        const curves = equalPower(), outGain = this.trackGain(this.options.getTrack?.()), inGain = this.trackGain(track), at = this.context.currentTime;
        const duration = Math.min(seconds, Math.max(.05, this.audio.duration - this.audio.currentTime));
        // 3 dB margin bounds even correlated overlap peaks. Equal-power
        // weighting is not advertised as sample-accurate gapless playback.
        for (let i = 0; i < curves.outgoing.length; i += 1) { curves.outgoing[i] *= outGain * Math.SQRT1_2; curves.incoming[i] *= inGain * Math.SQRT1_2; }
        this.primaryGain.gain.cancelScheduledValues(at); this.primaryGain.gain.setValueCurveAtTime(curves.outgoing, at, duration);
        this.secondaryGain.gain.cancelScheduledValues(at); this.secondaryGain.gain.setValueCurveAtTime(curves.incoming, at, duration);
        this.fade.at = at; this.fade.seconds = duration;
        this.fade.timeout = setTimeout(() => { if (this.fade === fade) this.finishFade(); }, duration * 1000);
        this.report('crossfade', '等功率交叠进行中');
      } catch { if (this.fade === fade) { this.cancelFade(); this.report('ordinary', '下一首预载不可播放，使用普通切歌'); } }
    }
    finishFade() {
      if (!this.fade || this.fade.generation !== this.generation || this.nextCandidate()?.id !== this.fade.track.id) { this.cancelFade(); this.prepareNext(); return false; }
      const track = this.fade.track; clearTimeout(this.fade.timeout); this.fade = null;
      this.pendingPromotion = { track, at: this.context.currentTime }; this.prepared = null;
      if (!this.commitTransition(track, 'crossfade')) { this.cancelFade(); this.prepareNext(); return false; }
      return true;
    }
    cancelFade() {
      if (this.fade) clearTimeout(this.fade.timeout);
      clearTimeout(this.promotionTimer); this.promotionTimer = null;
      this.fade = null; this.pendingPromotion = null;
      this.secondary.pause(); this.secondaryGain.gain.cancelScheduledValues(this.context.currentTime); this.secondaryGain.gain.value = 0;
      if (!this.bufferState) { this.primaryGain.gain.cancelScheduledValues(this.context.currentTime); this.primaryGain.gain.value = this.trackGain(this.options.getTrack?.()); }
    }
    mediaRate() {
      const rate = Number(this.audio?.playbackRate);
      return Number.isFinite(rate) && rate > 0 ? rate : 1;
    }
    makeSource(track, buffer, at, offset = 0) {
      const source = this.context.createBufferSource(), gain = this.context.createGain(); source.buffer = buffer;
      const rate = this.mediaRate();
      if (source.playbackRate) source.playbackRate.value = rate;
      const startOffset = Math.min(Math.max(0, offset), Math.max(0, buffer.duration - .001));
      gain.gain.value = this.trackGain(track); source.connect(gain); gain.connect(this.options.inputNode); source.start(at, startOffset);
      return { source, gain, track, buffer, at, offset: startOffset, rate, end: at + Math.max(0, buffer.duration - startOffset) / rate };
    }
    startBuffered(track, buffer, offset) {
      const rate = this.mediaRate();
      const at = this.context.currentTime + .04;
      const adjustedOffset = Math.min(buffer.duration - .01, offset + .04 * rate);
      if (adjustedOffset < 0 || buffer.duration - adjustedOffset < .15) return;
      this.bufferState = { ...this.makeSource(track, buffer, at, adjustedOffset), paused: false, next: null };
      this.primaryGain.gain.cancelScheduledValues(at); this.primaryGain.gain.setValueAtTime(0, at);
      this.scheduleBufferNext(); this.report('gapless', '本地 PCM 连续调度');
    }
    scheduleBufferNext() {
      const state = this.bufferState, prepared = this.prepared;
      if (!state || state.paused || state.next || !prepared?.buffer || this.options.canAdvance?.() === false || prepared.track.id === state.track.id) return;
      if (state.end < this.context.currentTime + .02) return;
      state.next = this.makeSource(prepared.track, prepared.buffer, state.end);
    }
    promoteBuffer() {
      const state = this.bufferState;
      if (!state?.next) return false;
      if (this.nextCandidate()?.id !== state.next.track.id) { this.stopScheduledNext(); this.releaseBuffered(); this.prepareNext(); return false; }
      const next = state.next; state.source.disconnect(); state.gain.disconnect();
      this.bufferState = { ...next, paused: false, next: null }; this.prepared = null;
      if (!this.commitTransition(next.track, 'gapless')) { this.releaseBuffered(); this.prepareNext(); return false; }
      this.syncShadow(); this.loadLoudness(next.track); this.prepareNext();
      this.report('gapless', '本地 PCM 在同一音频时钟连续调度');
      return true;
    }
    syncShadow() {
      const state = this.bufferState;
      if (!state) return;
      const synchronize = async () => {
        await this.waitMetadata(1000);
        if (state !== this.bufferState) return;
        this.suppressSeekUntil = this.context.currentTime + .25;
        this.internalSeek = true; try { this.audio.currentTime = this.clock(); } catch {} this.internalSeek = false;
        this.primaryGain.gain.cancelScheduledValues(this.context.currentTime); this.primaryGain.gain.value = 0;
        if (!state.paused) await this.audio.play().catch(() => {});
      };
      synchronize();
    }
    clock() {
      const state = this.bufferState;
      if (!state) return Number(this.audio.currentTime) || 0;
      const rate = state.rate > 0 ? state.rate : 1;
      const elapsed = state.paused ? 0 : (this.context.currentTime - state.at) * rate;
      return Math.max(0, Math.min(state.buffer.duration, state.offset + elapsed));
    }
    pauseBuffers() {
      if (this.fade || this.pendingPromotion) this.cancelFade();
      const state = this.bufferState; if (!state || state.paused) return;
      state.offset = this.clock(); state.paused = true;
      try { state.source.stop(); } catch {} state.source.disconnect(); state.gain.disconnect();
      if (state.next) { try { state.next.source.stop(); } catch {} state.next.source.disconnect(); state.next.gain.disconnect(); state.next = null; }
    }
    resumeBuffers() { const state = this.bufferState; if (!state?.paused) return; this.bufferState = null; this.startBuffered(state.track, state.buffer, state.offset); }
    seekBuffered(position) {
      const state = this.bufferState; if (!state) return;
      const paused = state.paused || this.audio.paused, track = state.track, buffer = state.buffer;
      this.stopBuffers();
      if (paused) this.bufferState = { track, buffer, offset: Math.max(0, Math.min(buffer.duration, position)), at: this.context.currentTime, paused: true, next: null };
      else this.startBuffered(track, buffer, position);
    }
    stopBuffers() {
      const state = this.bufferState;
      if (state) for (const item of [state, state.next].filter(Boolean)) { try { item.source?.stop(); } catch {} item.source?.disconnect(); item.gain?.disconnect(); }
      this.bufferState = null;
    }
    releaseBuffered() { const position = this.clock(); this.stopBuffers(); this.primaryGain.gain.cancelScheduledValues(this.context.currentTime); this.primaryGain.gain.value = this.trackGain(this.options.getTrack?.()); this.suppressSeekUntil = this.context.currentTime + .25; this.internalSeek = true; try { this.audio.currentTime = position; } catch {} this.internalSeek = false; this.report('ordinary', 'PCM 连续调度已结束，普通播放'); }
    handlesEnd() {
      if (this.bufferState?.next && this.options.canAdvance?.() !== false) {
        if (this.nextCandidate()?.id !== this.bufferState.next.track.id) { this.stopScheduledNext(); this.releaseBuffered(); this.prepareNext(); return false; }
        if (this.context.currentTime >= this.bufferState.next.at) return this.promoteBuffer();
        return true;
      }
      if (this.pendingPromotion) return true;
      if (this.fade) return this.finishFade();
      return false;
    }
    inspect() { return { ...this.status, settings: { ...this.settings }, bufferBytes: this.bufferBytes, buffers: this.buffers.size, analyzing: Boolean(this.analysis), preparedId: this.prepared?.track.id || '', clock: this.clock(), gaplessBoundary: this.bufferState?.next ? { currentEnd: this.bufferState.end, nextStart: this.bufferState.next.at, differenceMs: (this.bufferState.next.at - this.bufferState.end) * 1000 } : null }; }
    destroy() { this.destroyed = true; this.generation += 1; this.prepareRevision += 1; clearInterval(this.timer); for (const finish of [...this.metadataWaiters]) finish(); this.cancelAnalysis(); this.cancelFade(); this.stopBuffers(); for (const [type, callback] of this.listeners) this.audio.removeEventListener(type, callback); this.listeners = []; this.secondary.pause(); this.secondary.removeAttribute('src'); this.secondarySource.disconnect(); this.secondaryGain.disconnect(); this.primaryGain.disconnect(); this.buffers.clear(); this.loading.clear(); this.bufferBytes = 0; }
  }
  const api = { attach: (options) => new Engine(options), equalPower, normalizationGain, MAX_PCM_BYTES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PlaybackEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);

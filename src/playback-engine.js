(function (root) {
  'use strict';
  // The cache holds at most 96 MiB. The current source owns its buffer
  // independently until the last frame. Never decode that same source again.
  const MAX_PCM_BYTES = 96 * 1024 * 1024;
  const pcmBytes = buffer => buffer.length * buffer.numberOfChannels * 4;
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
  function albumPair(current,next) {
    if (!current || !next || current.id===next.id || current.live || next.live) return false;
    const normalize=x=>String(x||'').normalize('NFKC').toLowerCase().trim();
    if(current.albumId && next.albumId && current.source===next.source)
      return String(current.albumId)===String(next.albumId);
    const album=normalize(current.album);
    if(!album||album!==normalize(next.album)||/^(未知专辑|无专辑|unknown(?: album)?|untitled|单曲)$/.test(album))return false;
    const a=normalize(current.albumArtist||current.artist),b=normalize(next.albumArtist||next.artist);
    if(a&&a===b)return true;
    const folder=x=>normalize(x).replace(/[^\\/]+$/,'');
    const parent=folder(current.path);
    return !!parent&&parent===folder(next.path);
  }
  // The drawer and the audio scheduling paths share this decision. A
  // protected album boundary never falls back to overlapping two songs.
  function transitionPlan(current,next,settings={}, {ordered=true,rate=1,blocked=''}={}) {
    const plain=reason=>({mode:'ordinary',reason});
    if(blocked)return plain(blocked);
    if(!current||!next||next.sourceUnavailable)return plain('等待下一首');
    if(current.live||next.live)return plain('直播 · 不预载');
    if(current.id===next.id)return plain('同曲 · 从头播放');
    const album=!!settings.albumFlow&&ordered&&albumPair(current,next);
    const local=current.path&&next.path;
    if(album){
      if(!local)return plain('同专辑 · 不交叠');
      if(rate!==1)return plain('同专辑 · 保调不交叠');
      return {mode:'pcm',album,reason:'同专辑 · 保留接缝'};
    }
    if(settings.gapless&&local&&rate===1)return {mode:'pcm',reason:'本地 · 连续播放'};
    if(settings.crossfadeSeconds&&next.url)
      return {mode:'fade',reason:(rate===1?'等功率':'变速同步')+' · 交叠 '+settings.crossfadeSeconds+' 秒'};
    return plain(rate===1?'按序 · 不交叠':'变速 · 保持音调');
  }
  class Engine {
    constructor(options) {
      this.options = options; this.audio = options.audio; this.context = options.context;
      this.primaryGain = this.context.createGain();
      options.source.disconnect(); options.source.connect(this.primaryGain); this.primaryGain.connect(options.inputNode);
      this.secondary = new Audio(); this.secondary.preload = 'auto'; this.secondary.crossOrigin = 'anonymous';
      this.secondaryGain = this.context.createGain(); this.secondaryGain.gain.value = 0;
      this.secondarySource = this.context.createMediaElementSource(this.secondary); this.secondarySource.connect(this.secondaryGain); this.secondaryGain.connect(options.inputNode);
      this.activeRate=this.rate();
      this.secondary.defaultPlaybackRate=this.activeRate;this.secondary.playbackRate=this.activeRate;
      this.settings = { albumFlow:false, crossfadeSeconds: 0, gapless: false, normalization: false };
      this.generation = 0; this.buffers = new Map(); this.loading = new Map(); this.records = new Map(); this.bufferBytes = 0;
      this.decodeQueue = Promise.resolve(); this.analysisRevision = 0; this.prepareRevision = 0; this.destroyed = false; this.metadataWaiters = new Set(); this.promotionTimer = null;
      this.bufferState = null; this.prepared = null; this.fade = null; this.pendingPromotion = null; this.analysis = null; this.analysisQueue = []; this.listeners = [];
      this.committingTransition = false; this.advanceBlocked = false;
      this.status = { mode: 'ordinary', message: '普通切歌', normalization: 'off' };
      this.listen('timeupdate', () => this.tick());
      this.listen('ratechange', () => this.setRate());
      this.listen('pause', () => {
        if (this.internalPause) return;
        // The media element emits pause before ended at a natural boundary.
        if (this.audio.ended && (this.fade || this.bufferState?.next) && this.options.canAdvance?.() !== false) return;
        this.pauseBuffers();
      });
      this.listen('play', () => { if (this.bufferState?.paused) this.resumeBuffers(); this.prepareNext(); });
      this.seekTails = new Set();
      this.listen('seeking', () => {
        const position = Number(this.audio.currentTime) || 0;
        // A queued internal seek and a drag can arrive in the same frame.
        // Ignore only the matching target, never a window of user input.
        if (this.shadowSeek != null && Math.abs(position - this.shadowSeek) < .002) return;
        this.shadowSeek = null;
        if (this.bufferState) this.seekBuffered(position);
        else if (this.fade || this.pendingPromotion) {
          this.cancelFade();
          this.prepareNext();
        }
      });
      this.listen('seeked', () => { this.shadowSeek = null; });
      this.timer = setInterval(() => this.tick(), 40);
    }
    listen(type, callback) { this.audio.addEventListener(type, callback); this.listeners.push([type, callback]); }
    seekShadow(position) {
      this.shadowSeek = position;
      try { this.audio.currentTime = position; }
      catch (error) { this.shadowSeek = null; throw error; }
    }
    clearMetadataWaiters() {
      for (const finish of this.metadataWaiters) finish();
    }
    waitMetadata(delay) {
      if (this.audio.readyState >= 1 || this.destroyed) return Promise.resolve();
      return new Promise((resolve) => {
        let timer;
        const done = () => { clearTimeout(timer); this.audio.removeEventListener('loadedmetadata', done); this.metadataWaiters.delete(done); resolve(); };
        this.metadataWaiters.add(done); this.audio.addEventListener('loadedmetadata', done); timer = setTimeout(done, delay);
      });
    }
    configure(settings = {}) {
      this.settings = { albumFlow:settings.albumFlow===true, crossfadeSeconds: Math.max(0, Math.min(12, Number(settings.crossfadeSeconds) || 0)), gapless: settings.gapless === true, normalization: settings.normalization === true };
      if (!this.settings.crossfadeSeconds) this.cancelFade();
      if (!this.settings.gapless && !this.settings.albumFlow && this.bufferState) this.releaseBuffered();
      if (!this.settings.normalization) this.cancelAnalysis();
      this.applyLoudness(); this.loadLoudness(this.options.getTrack?.()); this.prepareNext();
      return { ...this.settings };
    }
    report(mode, message, extra = {}) {
      this.status = { ...this.status, mode, message, ...extra }; this.options.onStatus?.({ ...this.status });
    }
    selected(track, { transition = '' } = {}) {
      this.shadowSeek = null;
      this.clearMetadataWaiters();
      if (transition === 'gapless' && this.bufferState?.track.id === track?.id) {
        this.generation += 1; this.cancelAnalysis();
        // promoteBuffer owns the single shadow sync after commitTrack returns.
        if (!this.committingTransition) this.syncShadow();
        this.applyLoudness(); this.prepareNext(); return;
      }
      if (transition === 'crossfade' && this.pendingPromotion?.track.id === track?.id) {
        this.generation += 1; this.cancelAnalysis(); this.loadLoudness(track);
        const elapsed = this.secondary.currentTime || 0;
        const promotion = this.pendingPromotion;
        this.resetGain(this.primaryGain, 0);
        this.resetGain(this.secondaryGain, this.trackGain(track));
        const promote = async () => {
          try {
            await this.waitMetadata(1200);
            if (this.pendingPromotion !== promotion) return;
            if (this.audio.paused && this.options.canAdvance?.() === false) { this.cancelFade(); return; }
            this.seekShadow(this.secondary.currentTime || elapsed + Math.max(0, this.context.currentTime - promotion.at)*this.rate());
            await this.audio.play();
            if (this.pendingPromotion !== promotion || this.destroyed) return;
            const now = this.context.currentTime, gain = this.trackGain(track);
            this.primaryGain.gain.setTargetAtTime(gain, now, .015); this.secondaryGain.gain.setTargetAtTime(0, now, .015);
            this.promotionTimer = setTimeout(() => { this.promotionTimer = null; if (this.pendingPromotion !== promotion) return; this.secondary.pause(); this.secondary.removeAttribute('src'); this.pendingPromotion = null; this.prepareNext(); }, 100);
          } catch { if (this.pendingPromotion === promotion) { this.cancelFade(); this.report('ordinary', '交叠衔接失败，已返回普通播放'); } }
        };
        promote(); return;
      }
      this.generation += 1; this.prepared = null;
      this.cancelFade(); this.stopBuffers(); this.cancelAnalysis();
      this.audio.muted = false; this.resetGain(this.primaryGain, this.trackGain(track));
      this.report('ordinary', '普通播放'); this.loadLoudness(track); this.prepareNext();
    }
    trackGain(track) { return this.settings.normalization ? normalizationGain(track?.replayGain || this.records.get(track?.id), this.options.getEqHeadroomDb?.() || 0) : 1; }
    applyLoudness() {
      const track = this.options.getTrack?.(), gain = this.trackGain(track), now = this.context.currentTime;
      if (!this.fade && !this.pendingPromotion) this.primaryGain.gain.setTargetAtTime(this.bufferState ? 0 : gain, now, .05);
      if (this.bufferState?.gain) this.bufferState.gain.gain.setTargetAtTime(gain, now, .05);
      const next = this.bufferState?.next;
      if (next) {
        const target = this.trackGain(next.track);
        if (next.at > now) this.resetGain(next.gain, target);
        else next.gain.gain.setTargetAtTime(target, now, .05);
      }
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
          if (current()) this.applyLoudness();
        };
        worker.onerror = () => { if (current()) { this.cancelAnalysis(); this.applyLoudness(); } };
        worker.postMessage({ token, channels, sampleRate: buffer.sampleRate }, channels.map((channel) => channel.buffer)); this.applyLoudness();
      } catch { if (current()) this.applyLoudness(); }
    }
    cancelAnalysis() { this.analysisRevision += 1; if (this.analysis) { clearTimeout(this.analysis.timeout); try { this.analysis.worker.postMessage({ token: this.analysis.token, cancel: true }); } catch {} this.analysis.worker.terminate(); this.analysis = null; } }
    async decode(track) {
      if (!track?.path) throw new Error('仅本地歌曲支持 PCM 预取');
      if (this.destroyed) throw new Error('播放器已经关闭');
      if (this.bufferState?.track.id === track.id) return this.bufferState.buffer;
      if (this.prepared?.track.id === track.id && this.prepared.buffer) return this.prepared.buffer;
      if (this.buffers.has(track.id)) return this.buffers.get(track.id);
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
        const size = pcmBytes(buffer);
        if (size > MAX_PCM_BYTES || buffer.duration > 900) throw new Error('PCM 预取超过内存或时长限制');
        for (const [id, old] of this.buffers) {
          if (this.bufferBytes + size <= MAX_PCM_BYTES) break;
          // Evict the cache entry only. The node keeps a strong reference
          // while playing, just as it does at the first album boundary.
          this.bufferBytes -= pcmBytes(old); this.buffers.delete(id);
        }
        this.buffers.set(track.id, buffer); this.bufferBytes += size;
        return buffer;
      }).finally(() => { if (this.loading.get(track.id) === task) this.loading.delete(track.id); });
      task.generation = generation;
      this.decodeQueue = task.catch(() => {});
      this.loading.set(track.id, task); return task;
    }
    rate() { return Number(this.audio.playbackRate)||1; }
    plan(current,next) {
      return transitionPlan(current,next,this.settings,{ordered:this.options.isOrdered?.(current,next)!==false,rate:this.rate()});
    }
    setRate() {
      const rate=this.rate();
      if(this.secondary.defaultPlaybackRate!==rate)this.secondary.defaultPlaybackRate=rate;
      if(this.secondary.playbackRate!==rate)this.secondary.playbackRate=rate;
      if('preservesPitch' in this.secondary)this.secondary.preservesPitch=true;
      if (this.activeRate===rate) return;
      this.activeRate=rate;
      // AudioBufferSource playbackRate transposes the music. Switch the
      // audible path to its pitch-preserving media element before changing
      // pace, and prefetch PCM afresh as soon as normal speed is restored.
      if (this.bufferState&&rate!==1)this.releaseBuffered();
      if(this.fade?.timeout) {
        const f=this.fade;
        const position=f.start+(1-f.start)*Math.min(1,Math.max(0,(this.context.currentTime-f.at)/f.seconds));
        try { this.fadeEnvelope(f,(this.audio.duration-this.audio.currentTime)/rate,position); }
        catch {this.cancelFade();this.report('ordinary','变速调整中，使用普通切歌');}
      }
      void this.prepareNext();
    }
    fadeEnvelope(fade,seconds,progress=0) {
      const at=this.context.currentTime;
      const duration=Math.max(.03,seconds), curves=equalPower();
      const outGain=this.trackGain(this.options.getTrack?.()),inGain=this.trackGain(fade.track);
      // Preserve the equal-power ratio but reserve headroom only as the
      // signals overlap. A fixed -3 dB pad stepped down at the first sample.
      for(let i=0;i<curves.incoming.length;i++){
        const phase=(progress+(1-progress)*i/(curves.incoming.length-1))*Math.PI*.5;
        const a=Math.cos(phase), b=Math.sin(phase), pad=1/(a+b);
        curves.outgoing[i]=a*outGain*pad;
        curves.incoming[i]=b*inGain*pad;
      }
      for(const [param,curve] of [[this.primaryGain.gain,curves.outgoing],[this.secondaryGain.gain,curves.incoming]]){
        if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(at);else param.cancelScheduledValues(at);
        // Chromium can retain a truncated value curve when speed changes.
        // Cancelling that curve again at promotion then throws. Linear
        // segments yield the same interpolation and can be cut repeatedly.
        if (param.linearRampToValueAtTime) {
          param.setValueAtTime(curve[0], at);
          for (let i=1;i<curve.length;i++) {
            param.linearRampToValueAtTime(curve[i], at + duration * i / (curve.length - 1));
          }
        } else param.setValueCurveAtTime(curve,at,duration);
      }
      clearTimeout(fade.timeout);
      fade.at=at;fade.seconds=duration;fade.start=progress;
      fade.timeout=setTimeout(()=>{if(this.fade===fade)this.finishFade();},duration*1000);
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
      const current=this.options.getTrack?.(), next=this.nextCandidate();
      const plan=this.plan(current,next);
      if((this.prepared?.buffer&&plan.mode!=='pcm')||(this.prepared?.url&&plan.mode!=='fade'))this.reconcileNext(null);
      this.reconcileNext(next);
      if(!next || this.fade)return;
      const generation=this.generation;
      const fresh=()=>!this.destroyed&&request===this.prepareRevision&&generation===this.generation&&
        this.options.getTrack?.()?.id===current.id&&this.nextCandidate()?.id===next.id;
      let fallback=false;
      if(plan.mode==='pcm') {
        try {
          const currentBuffer=await this.decode(current);
          if(!fresh())return;
          const nextBuffer=await this.decode(next);
          if(!fresh()||this.plan(current,next).mode!=='pcm')return;
          this.prepared={track:next,buffer:nextBuffer,reason:plan.reason};
          if(!this.audio.paused&&!this.bufferState)this.startBuffered(current,currentBuffer,Number(this.audio.currentTime)||0);
          else if(this.bufferState&&!this.bufferState.paused)this.scheduleBufferNext();
          this.report('gapless-ready',plan.album?'同专辑 · 已准备连续播放':'本地 PCM 已预取，连续调度待就绪');
          return;
        }catch {
          if(!fresh())return;
          this.reconcileNext(null);
          fallback=!plan.album&&this.settings.crossfadeSeconds&&next.url;
          if(!fallback){this.report('ordinary',plan.album?'同专辑 · 预取失败，不交叠':'本地预取失败，普通切歌');return;}
        }
      }
      // Keep the audible PCM source intact while the media element loads.
      // tick() returns to its shadow only when a new overlap is due.
      if(fresh()&&(plan.mode==='fade'||fallback)) {
        if(this.prepared?.track.id===next.id&&this.prepared.url===next.url)return;
        this.prepared={track:next,url:next.url,reason:fallback?'预取失败 · 改为交叠':plan.reason};
        this.secondary.defaultPlaybackRate=this.rate();
        this.secondary.src=next.url;this.secondary.load();this.secondary.playbackRate=this.rate();
        if('preservesPitch' in this.secondary)this.secondary.preservesPitch=true;
        this.report('crossfade-ready',this.prepared.reason);
      } else if(plan.mode==='ordinary')this.report('ordinary',plan.reason);
    }
    tick() {
      if (this.destroyed) return;
      if (this.options.canAdvance?.() === false) {
        // load() may already have paused the shadow. In that interval
        // an explicit stop produces no additional media pause event.
        if (this.audio.paused && (this.pendingPromotion || this.fade || (this.bufferState && !this.bufferState.paused))) this.pauseBuffers();
        if (!this.advanceBlocked) { this.advanceBlocked = true; this.prepareRevision += 1; this.reconcileNext(null); }
        return;
      }
      if (this.advanceBlocked) { this.advanceBlocked = false; this.prepareNext(); }
      if (this.bufferState && !this.bufferState.paused) {
        const state = this.bufferState, clock = this.clock();
        if (state.next && this.context.currentTime >= state.next.at) this.promoteBuffer();
        else if (!state.next && (clock >= state.buffer.duration - .05 ||
          (this.prepared?.url && !this.audio.paused && this.audio.readyState >= 2 &&
            clock >= state.buffer.duration - this.settings.crossfadeSeconds - .5)))this.releaseBuffered();
        else if (!state.next && this.prepared?.buffer) this.scheduleBufferNext();
        return;
      }
      if (!this.bufferState && this.rate()===1 && this.prepared?.buffer && !this.audio.paused) {
        const track = this.options.getTrack?.(), buffer = this.buffers.get(track?.id);
        if (buffer) { this.startBuffered(track, buffer, Number(this.audio.currentTime) || 0); return; }
      }
      if (this.audio.paused || this.audio.seeking || this.fade || this.pendingPromotion || !this.prepared?.url || !this.settings.crossfadeSeconds || !Number.isFinite(this.audio.duration)) return;
      const remaining = (this.audio.duration - this.audio.currentTime)/this.rate();
      if (remaining > .15 && remaining <= this.settings.crossfadeSeconds && this.secondary.readyState >= 2) this.startFade(Math.min(this.settings.crossfadeSeconds, remaining));
    }
    async startFade(seconds) {
      const track = this.prepared?.track;
      if (!track || this.nextCandidate()?.id !== track.id) { this.prepareNext(); return; }
      const generation = this.generation, now = this.context.currentTime;
      this.secondary.playbackRate=this.rate();
      this.secondary.currentTime = 0; this.secondaryGain.gain.value = 0;
      const fade = this.fade = { track, generation, at: now, seconds };
      try {
        await this.secondary.play();
        if (this.fade !== fade || generation !== this.generation || this.destroyed) return;
        this.fadeEnvelope(fade, Math.min(seconds,(this.audio.duration-this.audio.currentTime)/this.rate()));
        this.report('crossfade', '等功率交叠进行中');
      } catch {
        if (this.fade === fade) {
          this.cancelFade(); this.reconcileNext(null);
          this.report('ordinary', '下一首预载不可播放，使用普通切歌');
        }
      }
    }
    finishFade() {
      if (!this.fade || this.fade.generation !== this.generation || this.nextCandidate()?.id !== this.fade.track.id) { this.cancelFade(); this.prepareNext(); return false; }
      const track = this.fade.track; clearTimeout(this.fade.timeout); this.fade = null;
      this.pendingPromotion = { track, at: this.context.currentTime }; this.prepared = null;
      if (!this.commitTransition(track, 'crossfade')) { this.cancelFade(); this.prepareNext(); return false; }
      return true;
    }
    resetGain(node, value) {
      const param = node.gain, now = this.context.currentTime;
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
      else param.cancelScheduledValues(now);
      if (param.setValueAtTime) param.setValueAtTime(value, now);
      else param.value = value;
    }
    cancelFade() {
      if (this.fade) clearTimeout(this.fade.timeout);
      if (this.pendingPromotion) this.clearMetadataWaiters();
      clearTimeout(this.promotionTimer); this.promotionTimer = null;
      this.fade = null; this.pendingPromotion = null;
      this.secondary.pause();
      if (!this.prepared?.url) this.secondary.removeAttribute('src');
      this.resetGain(this.secondaryGain, 0);
      if (!this.bufferState) this.resetGain(this.primaryGain, this.trackGain(this.options.getTrack?.()));
    }
    makeSource(track, buffer, at, offset = 0) {
      const source = this.context.createBufferSource(), gain = this.context.createGain(); source.buffer = buffer;
      gain.gain.value = this.trackGain(track); source.connect(gain); gain.connect(this.options.inputNode); source.start(at, Math.min(Math.max(0, offset), Math.max(0, buffer.duration - .001)));
      return { source, gain, track, buffer, at, offset, end: at + buffer.duration - offset };
    }
    startBuffered(track, buffer, offset, restart = false) {
      // The media element covers the 40 ms lead only on initial takeover.
      // On resume/seek it is already muted. Start at the requested sample.
      const lead = restart ? 0 : .04, at = this.context.currentTime + lead;
      const adjustedOffset = Math.max(0, offset + lead);
      if (buffer.duration - adjustedOffset < (restart ? .005 : .15)) {
        if (restart) this.resetGain(this.primaryGain, this.trackGain(track));
        return;
      }
      this.bufferState = { ...this.makeSource(track, buffer, at, adjustedOffset), paused: false, next: null };
      if (restart) {
        this.resetGain(this.primaryGain, 0);
        const param = this.bufferState.gain.gain;
        if (param.linearRampToValueAtTime) {
          param.setValueAtTime(0, at);
          param.linearRampToValueAtTime(this.trackGain(track), at + .004);
        }
      } else {
        this.primaryGain.gain.cancelScheduledValues(at); this.primaryGain.gain.setValueAtTime(0, at);
      }
      this.scheduleBufferNext(); this.report('gapless', '本地 PCM 连续调度');
    }
    scheduleBufferNext() {
      const state = this.bufferState, prepared = this.prepared;
      if (!state || state.paused || state.next || !prepared?.buffer || this.options.canAdvance?.() === false || prepared.track.id === state.track.id) return;
      if (state.end <= this.context.currentTime) return;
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
        if (this.audio.paused && this.options.canAdvance?.() === false) { this.pauseBuffers(); return; }
        try { this.seekShadow(this.clock()); } catch {}
        this.resetGain(this.primaryGain, 0);
        if (!state.paused) await this.audio.play().catch(() => {});
      };
      synchronize();
    }
    clock() { const state = this.bufferState; return state ? Math.max(0, Math.min(state.buffer.duration, state.paused ? state.offset : state.offset + this.context.currentTime - state.at)) : Number(this.audio.currentTime) || 0; }
    pauseBuffers() {
      this.stopSeekTails();
      if (this.fade || this.pendingPromotion) this.cancelFade();
      const state = this.bufferState; if (!state || state.paused) return;
      state.offset = this.clock(); state.paused = true;
      try { state.source.stop(); } catch {} state.source.disconnect(); state.gain.disconnect();
      if (state.next) { try { state.next.source.stop(); } catch {} state.next.source.disconnect(); state.next.gain.disconnect(); state.next = null; }
    }
    resumeBuffers() { const state = this.bufferState; if (!state?.paused) return; this.bufferState = null; this.startBuffered(state.track, state.buffer, state.offset, true); }
    seekBuffered(position) {
      const state = this.bufferState; if (!state) return;
      const paused = state.paused || this.audio.paused, track = state.track, buffer = state.buffer;
      const now = this.context.currentTime;
      this.clearMetadataWaiters();
      this.stopScheduledNext();
      // A 4 ms complementary ramp softens discontinuous waveform edits.
      // Stop these short tails immediately on pause, selection or teardown.
      if (!paused && state.at < now && state.gain?.gain.linearRampToValueAtTime) {
        const param = state.gain.gain;
        if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
        else { param.cancelScheduledValues(now); param.setValueAtTime(param.value, now); }
        param.linearRampToValueAtTime(0, now + .004);
        this.seekTails.add(state);
        state.source.onended = () => this.disconnectTail(state);
        state.source.stop(now + .004);
        this.bufferState = null;
      } else this.stopBuffers(false);
      if (paused) this.bufferState = { track, buffer, offset: Math.max(0, Math.min(buffer.duration, position)), at: this.context.currentTime, paused: true, next: null };
      else this.startBuffered(track, buffer, position, true);
    }
    disconnectTail(item) {
      item.source.onended = null;
      item.source.disconnect(); item.gain.disconnect();
      this.seekTails.delete(item);
    }
    stopSeekTails() {
      for (const item of this.seekTails) {
        try { item.source.stop(); } catch {}
        this.disconnectTail(item);
      }
    }
    stopBuffers(stopTails = true) {
      if (stopTails) this.stopSeekTails();
      const state = this.bufferState;
      if (state) for (const item of [state, state.next].filter(Boolean)) { try { item.source?.stop(); } catch {} item.source?.disconnect(); item.gain?.disconnect(); }
      this.bufferState = null;
    }
    releaseBuffered() {
      const position = this.clock();
      this.stopBuffers();
      this.resetGain(this.primaryGain, this.trackGain(this.options.getTrack?.()));
      try { this.seekShadow(position); } catch {}
      this.report('ordinary', 'PCM 连续调度已结束，普通播放');
    }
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
    residentBytes() {
      const held = new Set([...this.buffers.values(), this.bufferState?.buffer,
        this.bufferState?.next?.buffer, this.prepared?.buffer]);
      let total=0;
      for (const buffer of held) if (buffer) total+=pcmBytes(buffer);
      return total;
    }
    inspect() { return { ...this.status, settings: { ...this.settings }, bufferBytes: this.bufferBytes, residentPcmBytes: this.residentBytes(), buffers: this.buffers.size, analyzing: Boolean(this.analysis), preparedId: this.prepared?.track.id || '', clock: this.clock(), gaplessBoundary: this.bufferState?.next ? { currentEnd: this.bufferState.end, nextStart: this.bufferState.next.at, differenceMs: (this.bufferState.next.at - this.bufferState.end) * 1000 } : null }; }
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true; this.generation += 1; this.prepareRevision += 1;
      clearInterval(this.timer); this.clearMetadataWaiters();
      this.prepared = null;
      this.cancelAnalysis(); this.cancelFade(); this.stopBuffers();
      for (const [type, callback] of this.listeners) this.audio.removeEventListener(type, callback);
      this.listeners = [];
      try { this.options.source.disconnect(this.primaryGain); } catch { /* Context already detached. */ }
      this.secondarySource.disconnect(); this.secondaryGain.disconnect(); this.primaryGain.disconnect();
      this.buffers.clear(); this.loading.clear(); this.records.clear(); this.bufferBytes = 0;
    }
  }
  const api = { albumPair,transitionPlan,attach: (options) => new Engine(options), equalPower, normalizationGain, MAX_PCM_BYTES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PlaybackEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);

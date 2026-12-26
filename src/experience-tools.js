(function (root) {
  'use strict';
  const BINDINGS_KEY = 'ripple-track-atmospheres';
  const HABITS_KEY = 'ripple-listening-habits';
  const AVOID_KEY = 'ripple-radio-avoid';
  const PRIVATE_KEY = 'ripple-private-listening';
  const clamp = (n, min, max) => Math.max(min, Math.min(max, Number(n) || 0));
  const stored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } };
  function boundedRecords(raw, limit = 5000) {
    const entries = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.entries(raw) : [];
    return Object.fromEntries(entries.filter(([key]) => key && key.length <= 2048).slice(-limit));
  }
  function normalizeHabits(raw) {
    return Object.fromEntries(Object.entries(boundedRecords(raw)).map(([id, row]) => [id, {
      heard: clamp(row?.heard, 0, 1e9), completed: clamp(row?.completed, 0, 1e6),
      skipped: clamp(row?.skipped, 0, 1e6), updatedAt: clamp(row?.updatedAt, 0, 1e15)
    }]));
  }
  function diversify(rows, amount = .55, limit = 30) {
    const pending = rows.slice(0, 300), result = [], artists = new Map(), genres = new Map();
    while (pending.length && result.length < limit) {
      let best = 0, score = -Infinity;
      for (let i = 0; i < pending.length; i++) {
        const row = pending[i], artist = String(row.track?.artist || '未知歌手');
        const genre = String(row.track?.genre || row.track?.genres?.[0] || '');
        const adjusted = row.score - amount * ((artists.get(artist) || 0) * 32 + (genre ? genres.get(genre) || 0 : 0) * 9);
        if (adjusted > score) { score = adjusted; best = i; }
      }
      const [row] = pending.splice(best, 1); result.push(row);
      const artist = String(row.track?.artist || '未知歌手'), genre = String(row.track?.genre || row.track?.genres?.[0] || '');
      artists.set(artist, (artists.get(artist) || 0) + 1);
      if (genre) genres.set(genre, (genres.get(genre) || 0) + 1);
    }
    return result;
  }
  function percentile(values, fraction) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction))];
  }
  function summarizeRenderCheck(intervals, target, qualityLevel, limits) {
    const elapsed = intervals.reduce((total, interval) => total + interval, 0);
    const fps = intervals.length * 1000 / elapsed;
    const p95 = percentile(intervals, .95);
    // Allow uneven display ticks at a cap that does not divide the refresh rate.
    const withinBudget = limit => fps >= limit * .9 && p95 <= 1600 / limit;
    const stable = withinBudget(target);
    const frameLimit = stable ? 0 : Math.max(0, ...limits.filter(limit => limit < target && withinBudget(limit)));
    const quality = !stable && !frameLimit && qualityLevel > 0 ? 'eco' : '';
    return { fps, p95, stable, frameLimit, quality };
  }
  const core = { boundedRecords, normalizeHabits, diversify, percentile, summarizeRenderCheck };
  if (typeof module === 'object' && module.exports) { module.exports = core; return; }
  let ready = false, privateListening = localStorage.getItem(PRIVATE_KEY) === '1';
  let bindings = boundedRecords(stored(BINDINGS_KEY, {}));
  let habits = normalizeHabits(stored(HABITS_KEY, {}));
  let avoided = boundedRecords(stored(AVOID_KEY, {}), 300);
  let automaticDepth = 0, manualTrackId = '', activeTrackId = '', mediaPosition = 0, heard = 0, completed = false;
  let privateBlockedSnapshot, lastHabitWrite = 0, sessionHeard = 0;
  let diversity = clamp(localStorage.getItem('ripple-radio-diversity') ?? 55, 0, 100) / 100;
  const intervals = new Float64Array(600), submissions = new Float64Array(600), rafIntervals = new Float64Array(600);
  let samples = 0, cursor = 0, rafSamples = 0, rafCursor = 0, lastFrame = 0, lastRaf = 0, drawStart = 0;
  let graceUntil = performance.now() + 3000, sampleKey = '', sampledScene = '';
  let performanceDetails, performanceCard, settingsPanel;
  let lastStatsUi = 0, downgradeReason = '等待稳定采样', longTasks = [], observer;
  let renderCheck = null, renderSuggestion = null, scheduledTarget = 0;
  const track = () => state.tracks[state.current];
  const store = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { toast('设置未能保存，请释放存储空间后重试'); return false; }
  };
  function privateMode() { return privateListening; }
  function canRecord() { return !privateListening; }
  function automatic(fn) { automaticDepth++; try { return fn(); } finally { automaticDepth--; } }
  function manualVisual() {
    const id = track()?.id;
    if (!ready || automaticDepth || !id || manualTrackId === id) return;
    manualTrackId = id;
    adoptDirectorLook();
    SceneLibrary.adoptBoundLook();
    syncSceneDirectorControls();
  }
  function hasBinding() { return Boolean(bindings[track()?.id] && SceneLibrary.get?.(bindings[track()?.id])); }
  function directorBlock() {
    if (track()?.id && manualTrackId === track().id) return 'manual';
    return hasBinding() ? 'binding' : '';
  }
  function canDirect() { return !directorBlock(); }
  function flushHabits(ended = false, skipped = false) {
    if (!canRecord() || !activeTrackId || (heard < 1 && !ended && !skipped)) return;
    if (sessionHeard < 1) return;
    const previous = habits[activeTrackId] || { heard: 0, completed: 0, skipped: 0 };
    habits = boundedRecords({ ...habits, [activeTrackId]: {
      heard: previous.heard + heard, completed: previous.completed + Number(ended),
      skipped: previous.skipped + Number(skipped && sessionHeard < 45), updatedAt: Date.now()
    } });
    heard = 0; store(HABITS_KEY, habits); lastHabitWrite = performance.now();
  }
  function selectionBefore(nextId, isEnded = false) {
    if (activeTrackId && nextId !== activeTrackId) flushHabits(isEnded || completed, !isEnded && !completed);
    if (nextId !== activeTrackId || isEnded) { manualTrackId = ''; activeTrackId = nextId || ''; completed = false; heard = 0; sessionHeard = 0; }
    mediaPosition = 0;
  }
  function selected() {
    const id = track()?.id;
    activeTrackId = id || ''; mediaPosition = audio.currentTime || 0;
    restoreDirectorLook();
    const entryId = bindings[id];
    const entry = SceneLibrary.get(entryId);
    if (entry && manualTrackId !== id) automatic(() => SceneLibrary.apply(entryId, { automatic: true }));
    else {
      SceneLibrary.restoreBoundLook();
      if (entryId && !entry) {
        delete bindings[id];
        store(BINDINGS_KEY, bindings);
        toast('绑定的氛围方案已删除，已回到当前搭配');
      }
    }
    sync();
    syncSceneDirectorControls();
  }
  function sampledPosition() {
    const current = Number(audio.currentTime) || 0, delta = current - mediaPosition;
    if (canRecord() && !audio.paused && !audio.seeking && delta > 0 && delta < 2.5) { heard += delta; sessionHeard += delta; }
    mediaPosition = current;
    if (performance.now() - lastHabitWrite > 15000 && heard > 0) flushHabits(false, false);
  }
  function ended() {
    if (completed) return;
    completed = true; flushHabits(true, false);
  }
  function setPrivate(enabled, announce = true) {
    enabled = Boolean(enabled);
    if (enabled === privateListening) return;
    if (enabled) {
      persistPlaybackPosition(true); flushHabits(); privateBlockedSnapshot = new Set(state.radioBlocked);
    } else if (privateBlockedSnapshot) state.radioBlocked = privateBlockedSnapshot;
    privateListening = enabled; heard = 0; sessionHeard = 0; completed = false; mediaPosition = audio.currentTime || 0;
    if(enabled)cancelStreamPreflight();
    if(state.activeView==='online')window.DailyPicks?.refresh(true);
    localStorage.setItem(PRIVATE_KEY, enabled ? '1' : '0');
    state.preferenceTrackId = track()?.id || '';
    state.radioToken += 1;
    sync();
    if (announce) toast(enabled ? '私密听歌已开启：暂停历史、进度和推荐学习' : '私密听歌已关闭，从现在继续记录');
  }
  function bindCurrent() {
    const id = track()?.id, entryId = $('#trackAtmosphereSelect').value;
    if (!id) return toast('先选择一首歌曲');
    const next = { ...bindings };
    if (entryId && SceneLibrary.get(entryId)) next[id] = entryId; else delete next[id];
    if (!store(BINDINGS_KEY, boundedRecords(next))) return;
    bindings = boundedRecords(next); manualTrackId = '';
    if (entryId) {
      restoreDirectorLook();
      automatic(() => SceneLibrary.apply(entryId, { automatic: true }));
    } else SceneLibrary.restoreBoundLook();
    syncSceneDirectorControls();
    sync(); toast(entryId ? '已绑定这首歌的氛围；手动调整在本曲内优先' : '已解除这首歌的氛围绑定');
  }
  function schemesChanged() {
    let changed = false;
    for (const [id, entryId] of Object.entries(bindings)) if (!SceneLibrary.get(entryId)) { delete bindings[id]; changed = true; }
    if (changed) { store(BINDINGS_KEY, bindings); if (ready) toast('已解除已删除方案的曲目绑定，继续使用当前搭配'); }
    if (!hasBinding()) SceneLibrary.restoreBoundLook();
    sync();
    syncSceneDirectorControls();
  }
  function feedbackPenalty(song) {
    const artist = String(song.artist || ''), genres = trackGenres(song);
    let penalty = (Number(avoided[`artist:${artist}`]) || 0) * 10;
    for (const genre of genres) penalty += (Number(avoided[`genre:${genre}`]) || 0) * 7;
    const habit = habits[song.id];
    if (habit) penalty += Math.min(36, habit.skipped * 6) - Math.min(20, habit.completed * 3);
    return penalty;
  }
  function less(song) {
    if (!canRecord()) return;
    const before = { ...avoided }, next = { ...avoided };
    const keys = [`artist:${song.artist || ''}`, ...trackGenres(song).map(g => `genre:${g}`)].filter(key => !key.endsWith(':'));
    for (const key of keys) next[key] = Math.min(8, (Number(next[key]) || 0) + 1);
    if (store(AVOID_KEY, boundedRecords(next, 300))) avoided = boundedRecords(next, 300);
    toast('已降低同歌手与同类型推荐权重', { actionLabel: '撤销', action: () => {
      avoided = before; store(AVOID_KEY, before); buildAiRadio(state.radioStyle);
    } });
  }

  function renderCheckContext() {
    return [
      state.activeView, root.MusicSpace?.mode, document.body.dataset.studioStage,
      state.scene, state.atmosphere, state.intensity, state.wallpaperLayerMode,
      state.trackSelectionGeneration, state.playing, state.frameRateLimit,
      state.quality, state.qualityLevel, sceneEffectsLevel(), state.comfortMotion, state.material, state.materialLevel,
      state.viewportWidth, state.viewportHeight, root.devicePixelRatio
    ].join('|');
  }
  function reportRenderCheck(message, suggestion = null) {
    if (renderCheck) clearTimeout(renderCheck.timeout);
    renderCheck = null;
    renderSuggestion = suggestion;
    $('#startRenderCheck').textContent = '检测当前画面';
    $('#applyRenderCheck').hidden = !suggestion;
    $('#renderCheckStatus').textContent = message;
  }
  function startRenderCheck() {
    if (renderCheck) return reportRenderCheck('已取消检测。');
    if (document.hidden || state.activeView !== 'player') {
      return reportRenderCheck('打开播放器画面后再进行检测。');
    }
    renderSuggestion = null;
    renderCheck = {
      context: renderCheckContext(), readyAt: performance.now() + 500,
      target: 0, first: 0, previous: 0, intervals: [],
      timeout: setTimeout(() => reportRenderCheck('可用帧太少。请在前台播放或打开动态场景后再试。'), 8000)
    };
    $('#startRenderCheck').textContent = '取消检测';
    $('#applyRenderCheck').hidden = true;
    $('#renderCheckStatus').textContent = '正在检测当前画面，约 3 秒。';
  }
  function sampleRenderCheck(now, target) {
    const check = renderCheck;
    if (check.context !== renderCheckContext() || (check.target && check.target !== target)) {
      return reportRenderCheck('画面或渲染设置已变化，请重新检测。');
    }
    if (now < Math.max(check.readyAt, graceUntil)) return;
    if (target < 25) return reportRenderCheck('当前画面以低频刷新。开启动态场景或播放后再试。');
    if (!check.target) {
      check.target = target;
      check.first = check.previous = now;
      return;
    }
    if (now <= check.previous) return;
    check.intervals.push(now - check.previous);
    check.previous = now;
    if (now - check.first < 3000 || check.intervals.length < 8) return;
    const limits = $$('#frameLimitSwitch [data-frame-limit]').map(button => Number(button.dataset.frameLimit));
    const result = summarizeRenderCheck(check.intervals, target, state.qualityLevel, limits);
    const summary = '平均 ' + Math.round(result.fps) + ' FPS · 目标 ' + target
      + ' FPS · 帧间隔 P95 ' + result.p95.toFixed(1) + ' ms。';
    const label = result.frameLimit ? result.frameLimit + ' FPS 帧率上限' : result.quality ? '节能画质' : '';
    const detail = label ? '建议使用' + label + '。' : result.stable ? '帧率稳定。' : '帧间隔仍有波动。';
    reportRenderCheck(summary + detail, label ? { ...result, context: check.context, label } : null);
  }
  function applyRenderSuggestion() {
    const suggestion = renderSuggestion;
    if (!suggestion) return;
    if (suggestion.context !== renderCheckContext()) {
      return reportRenderCheck('画面或渲染设置已变化，请重新检测。');
    }
    if (suggestion.frameLimit) setFrameRateLimit(suggestion.frameLimit, false);
    else setQuality(suggestion.quality, false);
    reportRenderCheck('已应用' + suggestion.label + '，可再次检测。');
  }

  function resetSamples() {
    samples = cursor = rafSamples = rafCursor = lastFrame = lastRaf = 0;
    longTasks = [];
  }
  function diagnosticsVisible() {
    return performanceDetails?.open && !performanceCard.hidden && settingsPanel.classList.contains('open');
  }
  function animationFrame(now) {
    const interval = now - lastRaf;
    if (lastRaf && interval > 0 && now >= graceUntil) {
      rafIntervals[rafCursor] = interval;
      rafCursor = (rafCursor + 1) % rafIntervals.length;
      rafSamples = Math.min(rafIntervals.length, rafSamples + 1);
    }
    lastRaf = now;
  }
  function frameBegin(now, target, scene = '', scope = '') {
    scheduledTarget = target;
    if (!target) {
      root.SceneGpuTiming.frame(now, false, '');
      return;
    }
    const key = scope + '|' + state.activeView + '|' + target + '|' + state.qualityLevel + '|' + sceneEffectsLevel();
    if (key !== sampleKey) {
      sampleKey = key;
      sampledScene = scene;
      resetSamples();
    }
    root.SceneGpuTiming.frame(now, Boolean(!document.hidden && now >= graceUntil && (renderCheck || diagnosticsVisible())), key);
    intervals[cursor] = lastFrame && now >= graceUntil ? now - lastFrame : 0;
    drawStart = performance.now();
    lastFrame = now;
  }
  function frameEnd() {
    if (!scheduledTarget) return;
    if (lastFrame >= graceUntil && intervals[cursor] > 0) {
      submissions[cursor] = performance.now() - drawStart;
      cursor = (cursor + 1) % intervals.length; samples = Math.min(intervals.length, samples + 1);
    }
    if (renderCheck && scheduledTarget) sampleRenderCheck(lastFrame, scheduledTarget);
    if (performance.now() - lastStatsUi >= 1000) { lastStatsUi = performance.now(); syncStats(); }
  }
  function pauseSampling(ms = 1300, reason = '场景或窗口正在调整') {
    graceUntil = Math.max(graceUntil, performance.now() + ms);
    lastFrame = lastRaf = 0; downgradeReason = reason;
    root.SceneGpuTiming.suspend();
    if (renderCheck?.previous) reportRenderCheck('画面正在调整，请重新检测。');
  }
  function canAutoQuality() {
    return !document.hidden && performance.now() > graceUntil && !state.draggingSeek && !audio.seeking
      && !renderCheck && !diagnosticsVisible() && !root.SceneTransitions?.status().snapshot;
  }
  function qualityReason(reason) { downgradeReason = reason; }
  function metrics() {
    const frame = [...intervals.slice(0, samples)], js = [...submissions.slice(0, samples)], raf = [...rafIntervals.slice(0, rafSamples)];
    const inspection = {};
    for (const [key, module] of [['titanium', root.TitaniumScene], ['landscapes', root.LandscapeScenes], ['deep', root.DeepScenes]]) {
      if (module?.inspect) inspection[key] = module.inspect(state.scene);
    }
    return { samples, fps: state.fps, cap: state.frameRateLimit, quality: currentProfile().label,
      effectsQuality: sceneEffectsLevel(), targetFps: scheduledTarget,
      frameMs: { p50: percentile(frame, .5), p95: percentile(frame, .95), max: Math.max(0, ...frame) },
      scheduledRafMs: { p50: percentile(raf, .5), p95: percentile(raf, .95), samples: rafSamples },
      jsSubmissionMs: { p50: percentile(js, .5), p95: percentile(js, .95), max: Math.max(0, ...js) },
      gpuSegment: root.SceneGpuTiming.inspect(), chromiumCompositorMs: null,
      longTasks: longTasks.slice(), heapBytes: performance.memory?.usedJSHeapSize || null,
      downgradeReason, scene: sampledScene, window: [state.viewportWidth, state.viewportHeight], dpr: window.devicePixelRatio,
      visible: !document.hidden, canvasPixels: [canvas.width, canvas.height], resources: inspection };
  }
  function syncStats() {
    if (!ready || !diagnosticsVisible() || document.hidden) return;
    const m = metrics(), ms = n => n ? `${n.toFixed(1)} ms` : '—';
    $('#frameP50').textContent = ms(m.frameMs.p50);
    $('#frameP95').textContent = ms(m.frameMs.p95);
    $('#frameMax').textContent = ms(m.frameMs.max);
    $('#rafP95').textContent = ms(m.scheduledRafMs.p95);
    $('#jsP95').textContent = ms(m.jsSubmissionMs.p95);
    $('#gpuP95').textContent = m.gpuSegment.samples ? ms(m.gpuSegment.p95)
      : m.gpuSegment.supported ? '采样中' : performance.now() < graceUntil ? '等待采样' : '不可用';
    $('#gpuDetail').textContent = m.gpuSegment.label
      ? `${m.gpuSegment.label} · ${m.gpuSegment.pixels.join(' × ')}${m.gpuSegment.samples ? ` · ${m.gpuSegment.samples} 个样本` : ''}`
      : '当前画面无 GPU 样本';
    $('#longTaskCount').textContent = String(m.longTasks.length);
    $('#heapSize').textContent = m.heapBytes ? `${(m.heapBytes / 1048576).toFixed(1)} MiB` : '不可用';
    const level = ['节能档','均衡档','高画质档'][state.qualityLevel];
    $('#qualityReason').textContent = `${m.cap} FPS 上限 · ${level}${m.effectsQuality < state.qualityLevel ? ' · 远景与雨雾已精简' : ''} · ${downgradeReason}`;
    const resources = m.gpuSegment.adapter ? { graphics: m.gpuSegment.adapter, ...m.resources } : m.resources;
    $('#resourceStatus').textContent = Object.entries(resources).map(([name, value]) => `${name} ${JSON.stringify(value)}`).join('\n').slice(0, 2200);
  }
  function sync() {
    if (!ready) return;
    document.body.classList.toggle('private-listening', privateListening);
    $('#privateListening').checked = privateListening;
    $('#privateIndicator').hidden = !privateListening;
    const privacyButton=$('#privateQuick');
    if(privacyButton.getAttribute('aria-pressed')!==String(privateListening)){
      privacyButton.setAttribute('aria-pressed',String(privateListening));
      document.dispatchEvent(new CustomEvent('ripple:privacy-changed',{detail:{enabled:privateListening}}));
    }
    const select = $('#trackAtmosphereSelect'), selectedId = bindings[track()?.id] || '';
    const options = [new Option('跟随当前搭配 / 智能导演', '')];
    for (const entry of SceneLibrary.list?.() || []) options.push(new Option(entry.name, entry.id));
    select.replaceChildren(...options); select.value = selectedId;
    $('#trackAtmosphereBind').disabled = !track();
    $('#trackAtmosphereValue').textContent = selectedId ? '已有单曲绑定' : '未绑定';
  }
  function setupPainting() {
    const control = $('#cpuPainting'), status = $('#cpuPaintingStatus');
    const bridge = root.ripple;
    if (!control || !bridge?.interfaceRendering) {
      if (control) control.closest('.raster-preference').hidden = true;
      return;
    }
    let current, busy = false;
    async function update(save) {
      if (busy) return;
      busy = true;
      control.setAttribute('aria-busy','true');
      try {
        const info = save ? await bridge.interfaceRenderingSave(!current.cpuPainting) : await bridge.interfaceRendering();
        if (!info || typeof info.cpuPainting !== 'boolean') throw new Error('No rendering preference');
        current = info;
        control.disabled = false;
        control.setAttribute('aria-checked',String(info.cpuPainting));
        const gpu = info.rasterization.startsWith('enabled');
        const active = info.rasterization ? (gpu ? '当前由 GPU 绘制' : '当前由 CPU 绘制') : '正在检测绘制方式';
        const next = info.cpuPainting ? '由 CPU 分担' : '恢复自动选择';
        const note = info.external ? '本次启动参数优先' : info.cpuPainting !== info.startup ?
          '完全退出后再打开，'+next : '更改后下次启动生效';
        status.textContent = active+' · '+note;
      } catch {
        status.textContent = save ? '未能保存，已保留之前的选择。请重试。' : '未能读取本机设置，重新展开可重试。';
      } finally {
        control.removeAttribute('aria-busy');
        busy = false;
      }
    }
    control.addEventListener('click', () => update(true));
    performanceDetails.addEventListener('toggle', () => { if (performanceDetails.open) void update(false); });
    if (performanceDetails.open) void update(false);
  }
  function init() {
    if (ready) return; ready = true;
    performanceDetails = $('#advancedPerformance');
    setupPainting();
    performanceCard = performanceDetails.closest('.performance-card');
    settingsPanel = $('#effectPanel');
    $('#privateListening').addEventListener('change', event => setPrivate(event.target.checked));
    $('#privateQuick').addEventListener('click', () => setPrivate(!privateListening));
    $('#trackAtmosphereBind').addEventListener('click', bindCurrent);
    $('#radioDiversity').value = Math.round(diversity * 100);
    $('#radioDiversity').addEventListener('input', event => {
      diversity = clamp(event.target.value, 0, 100) / 100;
      localStorage.setItem('ripple-radio-diversity', String(Math.round(diversity * 100)));
      $('#radioDiversityValue').textContent = `${Math.round(diversity * 100)}%`;
    });
    $('#radioDiversity').addEventListener('change', () => buildAiRadio(state.radioStyle));
    $('#radioDiversityValue').textContent = `${Math.round(diversity * 100)}%`;
    $('#resetRadioLearning').addEventListener('click', () => {
      const before = { habits, avoided, blocked: new Set(state.radioBlocked) };
      if (!canRecord()) return toast('私密听歌期间不修改已有推荐记录');
      habits = {}; avoided = {}; state.radioBlocked = new Set();
      store(HABITS_KEY, habits); store(AVOID_KEY, avoided); store('ripple-radio-blocked', []);
      buildAiRadio(state.radioStyle);
      toast('已重置跳过和听完反馈；收藏与历史保留', { actionLabel: '撤销', action: () => {
        habits = before.habits; avoided = before.avoided; state.radioBlocked = before.blocked;
        store(HABITS_KEY, habits); store(AVOID_KEY, avoided); store('ripple-radio-blocked', [...state.radioBlocked]); buildAiRadio(state.radioStyle);
      } });
    });
    $('#startRenderCheck').addEventListener('click', startRenderCheck);
    $('#applyRenderCheck').addEventListener('click', applyRenderSuggestion);
    performanceDetails.addEventListener('toggle', syncStats);
    $('#resetPerformanceSamples').addEventListener('click', () => { resetSamples(); pauseSampling(500); syncStats(); });
    $('#copyPerformanceSamples').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(JSON.stringify(metrics(), null, 2)); toast('性能快照已复制'); } catch { toast('无法访问剪贴板'); }
    });
    audio.addEventListener('timeupdate', sampledPosition);
    window.addEventListener('resize', () => pauseSampling(1600, '窗口缩放后等待稳定采样'));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && renderCheck) reportRenderCheck('检测已结束，请将 Ripple 保持在前台后再试。');
      pauseSampling(1500, '恢复窗口后等待稳定采样');
    });
    window.addEventListener('pagehide', () => { flushHabits(); observer?.disconnect(); });
    if (privateListening) privateBlockedSnapshot = new Set(state.radioBlocked);
    if (typeof PerformanceObserver === 'function') try {
      observer = new PerformanceObserver(list => {
        for (const item of list.getEntries()) if (item.startTime >= graceUntil) longTasks.push({ at: item.startTime, ms: item.duration });
        longTasks = longTasks.slice(-64);
      }); observer.observe({ entryTypes: ['longtask'] });
    } catch { /* optional platform metric */ }
    sync();
  }
  root.ExperienceTools = { init, privateMode, canRecord, setPrivate, manualVisual, automatic, directorBlock, canDirect,
    selected, selectionBefore, ended, schemesChanged, habits: () => structuredClone(habits), habit: id => habits[id] ? { ...habits[id] } : null, feedbackPenalty, less,
    diversify: rows => diversify(rows, diversity), animationFrame, frameBegin, frameEnd, pauseSampling, canAutoQuality,
    qualityReason, metrics, sync, inspect: () => ({ privateListening, bindings: { ...bindings }, manualTrackId, activeTrackId }) };
})(typeof window === 'object' ? window : globalThis);

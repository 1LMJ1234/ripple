(function (root) {
  'use strict';
  const OFFSET_KEY = 'ripple-lyric-offsets';
  const MIN_SEGMENT = .5;
  const clampOffset = value => Math.max(-10000, Math.min(10000, Math.round(Number(value) / 100) * 100 || 0));
  function readOffsets(raw) {
    const offsets = new Map();
    if (Array.isArray(raw)) for (const record of raw.slice(-5000)) {
      if (typeof record?.id === 'string' && record.id.length <= 2048 && Number.isFinite(record.ms)) offsets.set(record.id, clampOffset(record.ms));
    }
    return offsets;
  }
  function validSegment(a, b, duration) {
    return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(duration)
      && a >= 0 && b >= MIN_SEGMENT && b <= duration
      && MIN_SEGMENT - (b - a) <= Number.EPSILON * Math.max(1,b);
  }
  function canSeek(media, time) {
    for (let i = 0; i < media.seekable.length; i++) {
      if (time >= media.seekable.start(i) - .01 && time <= media.seekable.end(i) + .01) return true;
    }
    return false;
  }
  const core = { readOffsets, clampOffset, validSegment, canSeek, MIN_SEGMENT };
  if (typeof module === 'object' && module.exports) { module.exports = core; return; }
  let offsets = new Map(), ready = false;
  let a = null, b = null, enabled = false, pendingSeek = null, seekDeadline = 0, timer = 0;
  let loopTrackId = '';
  const live=()=>!!state.tracks[state.current]?.live;
  const trackId = () => state.tracks[state.current]?.id || '';
  const clock = () => performance.now();
  function precise(value){
    const ticks=Math.round(Math.max(0,value)*10);
    return formatTime(ticks/10)+'.'+ticks%10;
  }
  function offset(id = trackId()) { return offsets.get(id) || 0; }
  function sync() {
    if (!ready) return;
    const track = state.tracks[state.current];
    const ms = offset();
    $('#lyricOffsetValue').textContent = ms === 0 ? '原始时间' : `${ms > 0 ? '延后' : '提前'} ${Math.abs(ms)} ms`;
    $('#listeningTrackName').textContent = track?.title || '选择歌曲后可用';
    $('#readingTimingSong').textContent = track?.title || '选择歌曲后可用';
    $('#readingOffset').textContent = $('#lyricOffsetValue').textContent;
    $('#readingEarlier').disabled = !track || ms <= -10000;
    $('#readingLater').disabled = !track || ms >= 10000;
    $('#readingReset').disabled = !track || !ms;
    for (const id of ['lyricEarlier', 'lyricLater', 'lyricOffsetReset']) $('#' + id).disabled = !track;
    $('#retryCurrentLyrics').disabled = !track;
    $('#listeningToolsButton').disabled=live();
    $('#loopSetA').disabled = $('#loopSetB').disabled = !track || live() || MusicSpace.duration()<MIN_SEGMENT;
    $('#loopToggle').disabled = !validSegment(a, b, MusicSpace.duration());
    $('#loopToggle').textContent = enabled ? '暂停循环' : '开始循环';
    $('#loopToggle').setAttribute('aria-pressed', String(enabled));
    $('#miniCue').toggleAttribute('data-loop', enabled);
    $('#miniLoopStatus').textContent = enabled ? '循环中' : '';
    const loop = $('#playbackTimelineLoop');
    loop.textContent = enabled ? '停止循环' : '循环这句';
    loop.setAttribute('aria-pressed', String(enabled));
    root.PlaybackTimeline?.positionChanged();
    $('#loopClear').disabled = a === null && b === null;
    $('#loopStatus').textContent = live()?'直播不支持片段循环':enabled ? `循环 ${precise(a)} — ${precise(b)}`
      : a !== null && b !== null ? `已选 ${precise(a)} — ${precise(b)}`
      : a !== null ? `A ${precise(a)} · 等待 B 点` : '尚未设置片段';
    $('#listeningToolsButton').classList.toggle('active', enabled);
    $('#listeningToolsButton').title = live()?'直播不支持片段循环':enabled ? `A/B 循环 ${precise(a)} — ${precise(b)}` : 'A/B 片段循环';
    for (const seek of ['#seek', '#miniSeek']) {
      const input = $(seek), duration = MusicSpace.duration();
      input.classList.toggle('has-loop', validSegment(a, b, duration));
      input.classList.toggle('has-loop-start', a !== null && b === null && Number.isFinite(duration) && duration > 0);
      input.style.setProperty('--loop-a', `${a !== null && duration > 0 ? a / duration * 100 : 0}%`);
      input.style.setProperty('--loop-b', `${b !== null && duration > 0 ? b / duration * 100 : 0}%`);
    }
  }
  function changeOffset(delta, reset = false) {
    const id = trackId(); if (!id) return;
    const before = offset(id), value = reset ? 0 : clampOffset(before + delta);
    if (value === before) return;
    root.EditSession.apply('lyric-offset:' + id, () => offset(id), ms => writeOffset(id, ms), value,
      { guard:true, label:'本曲歌词时间', valid:() => trackId() === id });
    if (reset && !offset(id)) toast('已恢复这首歌的原始歌词时间');
  }
  function writeOffset(id, ms) {
    if (trackId() !== id) return;
    const next = new Map(offsets);
    next.delete(id); if (ms) next.set(id, ms);
    while (next.size > 5000) next.delete(next.keys().next().value);
    try { localStorage.setItem(OFFSET_KEY, JSON.stringify([...next].map(([id, ms]) => ({ id, ms })))); }
    catch { return toast('歌词校准未能保存，请释放存储空间后重试'); }
    offsets = next;
    window.LyricLibrary?.offsetChanged(id);
    lyricSeekRevision++;
    clearPlayerLyricHandoff();
    syncDesktopLyrics(true);
    state.lyricIndex = -2; updateLyricsDisplay(); sync();
    window.ListeningStudio?.stageFrame();
    window.PlaybackTimeline?.contentChanged();
    root.ReadingRoom?.timingChanged();
  }
  function stopTimer() { clearInterval(timer); timer = 0; }
  function disable(message) {
    enabled = false; pendingSeek = null; stopTimer(); sync();
    if (message) toast(message);
  }
  function jump() {
    if (!canSeek(audio, a)) { disable('此音频暂不支持跳转到 A 点，已暂停片段循环'); return false; }
    try { pendingSeek = a; seekDeadline = clock() + 1800; audio.currentTime = a; return true; }
    catch { disable('音频跳转失败，已暂停片段循环，可重新设置后重试'); return false; }
  }
  function tick() {
    if (!enabled || audio.paused || state.draggingSeek || loopTrackId !== trackId()) return;
    if (pendingSeek !== null) {
      if (!audio.seeking && Math.abs(MusicSpace.clock() - pendingSeek) < .25) pendingSeek = null;
      else if (clock() >= seekDeadline) disable('跳转未完成，已暂停片段循环');
      return;
    }
    if (MusicSpace.clock() >= b - .035) jump();
  }
  function startTimer() {
    stopTimer(); if (enabled && !audio.paused) timer = setInterval(tick, 35);
  }
  function mark(which) {
    const time = MusicSpace.clock();
    if (live() || !trackId() || MusicSpace.duration() < MIN_SEGMENT) return;
    if (which === 'a') {
      if (!validSegment(time, MusicSpace.duration(), MusicSpace.duration())) return toast('A 点距离曲尾太近，请至少保留 0.5 秒');
      disable(); a = time; if (!validSegment(a, b, MusicSpace.duration())) b = null;
    } else {
      if (!validSegment(a, time, MusicSpace.duration())) return toast('请先设置 A 点，B 点须至少比 A 点晚 0.5 秒');
      if (!canSeek(audio, a) || !canSeek(audio, time)) return toast('所选片段尚不能跳转，请等待加载或使用本地音频');
      b = time;
    }
    sync();
  }
  function toggle() {
    if (enabled) return disable();
    if (!validSegment(a, b, MusicSpace.duration())) return;
    if (!canSeek(audio, a) || !canSeek(audio, b)) return toast('此片段暂不支持跳转');
    enabled = true; loopTrackId = trackId();
    if (MusicSpace.clock() < a || MusicSpace.clock() >= b) jump();
    startTimer(); sync();
  }
  function selected() {
    disable(); a = b = null; loopTrackId = trackId(); sync();
  }
  function loopEnded() {
    if (!enabled || loopTrackId !== trackId() || !jump()) return false;
    void playAudio(); return true;
  }
  function manualSeek() {
    if (enabled && (MusicSpace.clock() < a - .05 || MusicSpace.clock() > b + .05)) disable('已跳到片段外，A/B 循环暂停');
  }
  function open() {
    root.UiLayout.openDestination('audio:#listeningTools');
  }
  function init() {
    if (ready) return; ready = true;
    offsets = readOffsets(readJson(OFFSET_KEY, []));
    $('#lyricEarlier').addEventListener('click', () => changeOffset(-100));
    $('#lyricLater').addEventListener('click', () => changeOffset(100));
    $('#lyricOffsetReset').addEventListener('click', () => changeOffset(0, true));
    $('#retryCurrentLyrics').addEventListener('click', () => {
      const track = state.tracks[state.current]; if (!track) return;
      delete track.matchFailedAt; delete track.matchFailed;
      void loadTrackLyrics(track);
    });
    $('#loopSetA').addEventListener('click', () => mark('a'));
    $('#loopSetB').addEventListener('click', () => mark('b'));
    $('#loopToggle').addEventListener('click', toggle);
    $('#loopClear').addEventListener('click', selected);
    $('#listeningToolsButton').addEventListener('click', () => {
      const menu=$('#abMenu'),show=menu.hidden;
      root.UiTransportMenus.dismiss(false);
      if(show){sync();menu.hidden=false;}
    });
    document.addEventListener('click',event=>{
      if(!event.target.closest('#abMenu,#listeningToolsButton,#seek,#miniSeek'))$('#abMenu').hidden=true;
    });
    $('#readingEarlier').onclick = () => changeOffset(-100);
    $('#readingLater').onclick = () => changeOffset(100);
    $('#readingReset').onclick = () => changeOffset(0, true);
    $('#readingMore').onclick = () => {
      $('#readingTiming').hidePopover();
      root.UiLayout.openDestination('audio:#listeningTools', {origin:$('#lyricStageTools')});
    };
    audio.addEventListener('loadedmetadata', sync);
    audio.addEventListener('play', startTimer);
    audio.addEventListener('pause', stopTimer);
    audio.addEventListener('timeupdate', tick);
    audio.addEventListener('seeked', () => {
      if (pendingSeek !== null) {
        if (Math.abs(MusicSpace.clock() - pendingSeek) > .25) disable('音频未能跳转到 A 点，片段循环已暂停');
        else pendingSeek = null;
      } else manualSeek();
    });
    window.addEventListener('beforeunload', stopTimer);
    sync();
  }
  function setSegment(start, end, id) {
    if (live() || id !== trackId() || !validSegment(start, end, MusicSpace.duration())
      || !canSeek(audio, start) || !canSeek(audio, end)) {
      toast('此片段暂不支持跳转，书签已保留'); return false;
    }
    disable(); a = start; b = end; loopTrackId = id; toggle();
    if (enabled) state.playbackEngine?.tick();
    return enabled;
  }
  root.ListeningTools = { init, selected, offset, open, loopEnded, manualSeek,
    setSegment, precise, clear: selected, pauseLoop: () => disable(), looping: () => enabled, validSegment, canSeek: time => !live() && canSeek(audio, time),
    status: () => ({ a, b, enabled, pendingSeek, timerActive: Boolean(timer), trackId: loopTrackId }) };
})(typeof window === 'object' ? window : globalThis);

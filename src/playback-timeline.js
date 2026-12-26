/* Preview, bookmark and seek against the current media selection. */
(() => {
  'use strict';
  let gesture = null;
  let returnPoint = null;
  let previewFrame = null;
  let previewRequest = null;
  let previewLyric = null;
  let currentRow = null;
  let searchComposing = false;
  const cueRows = new Map();
  const cancelled = new WeakSet();
  const menu = () => $('#playbackTimelineMenu');
  const track = () => state.tracks[state.current];
  const lineAt = time => lyricIndexAt(time - ListeningTools.offset() / 1000);
  const seekDuration = () => track() && !track().live && audio.readyState >= 1 && audio.hasAttribute('src')
    ? MusicSpace.duration() : 0;
  const hasDuration = () => seekDuration() > 0;
  const current=()=>MusicSpace.clock();
  const ownsSource = session => session.generation === state.trackSelectionGeneration && session.source === audio.currentSrc;
  const textStageVisible = () => state.activeView === 'player' && MusicSpace.view === 'single' && MusicSpace.mode === 'stage'
    && !state.lyricStage && !$('#performanceStage').hidden && !ListeningStudio.scenicStage();

  function lyricPreview(offset = ListeningTools.offset()) {
    if (!gesture || !ownsSource(gesture) || !hasDuration() || document.hidden || !textStageVisible()) return null;
    const time = gesture.fraction * MusicSpace.duration() - offset / 1000;
    return { time, offset, index: lyricIndexAt(time), preview: true };
  }

  function jump(time, remember = true) {
    if (!hasDuration() || !Number.isFinite(time)) return false;
    const target = Math.max(0, Math.min(MusicSpace.duration(), time));
    if (audio.readyState < 1 || !ListeningTools.canSeek(target)) {
      toast('音源尚不能跳转到此处');
      return false;
    }
    const before = current();
    if (Math.abs(before - target) < .035) return false;
    try { audio.currentTime = target; }
    catch { toast('暂时无法跳转到此处'); return false; }
    if (remember) returnPoint = before;
    positionChanged(target);
    return true;
  }

  // The elapsed label changes shape after 59:59. Reserve for the longest
  // timestamp of the selection before the first seek, using the UI font.
  let reservedDigits = 0;
  function reserveClock(seconds) {
    const hours = Math.floor(seconds / 3600);
    const digits = hours > 0 && Number.isFinite(hours) ? String(hours).length + 6 : 0;
    if (digits === reservedDigits) return;
    reservedDigits = digits;
    for (const id of ['#currentTime', '#miniCurrentTime']) {
      const style = $(id).parentElement.style;
      if (digits) style.setProperty('--clock-span', digits + 'ch');
      else style.removeProperty('--clock-span');
    }
  }
  function syncAvailability() {
    const duration = seekDuration(), available = duration > 0;
    reserveClock(available ? duration : track()?.live ? 0 : track()?.duration);
    for (const id of ['#currentTime', '#miniCue', '#seek', '#miniSeek']) {
      const control = $(id);
      if (control.disabled === available) control.disabled = !available;
    }
    if (!available && menu() && !menu().hidden) menu().hidden = true;
    return available;
  }

  function positionChanged(time = current()) {
    const available = syncAvailability();
    if (available && gesture) markLivePosition(time);
    if (!menu() || menu().hidden) return;
    const index = lineAt(time);
    const line = state.lyrics[index];
    const range = line && SegmentBookmarks.lyricRange(state.lyrics, index, ListeningTools.offset(), MusicSpace.duration());
    const stamp = formatTime(time);
    const position = $('#playbackTimelineTime');
    if (position.textContent !== stamp) position.textContent = stamp;
    const caption = $('#playbackTimelineLine');
    const text = line?.text || (state.lyrics.length ? '前奏' : '暂无同步歌词');
    if (caption.textContent !== text) caption.textContent = text;
    $('#playbackTimelineLoop').disabled = !ListeningTools.looping() && (!available || !range);
    $('#playbackTimelineSave').disabled = !available;
    $('#playbackTimelineReturn').disabled = !available || returnPoint === null;
    const selected = cueRows.get(index);
    if (currentRow !== selected) {
      currentRow?.removeAttribute('aria-current');
      selected?.setAttribute('aria-current', 'true');
      currentRow = selected;
    }
  }

  function contentChanged() {
    if (!menu() || menu().hidden) return;
    const offset = ListeningTools.offset() / 1000;
    const terms = LibrarySearch.terms($('#playbackTimelineSearch').value);
    const items = state.lyrics.map((line, index) => ({
      index, time: Math.max(0, line.t + offset), label: line.text,
      translation: line.trans, reading: line.romanization
    }));
    for (const mark of SegmentBookmarks.list()) {
      items.push({ time: mark.startSeconds, label: mark.label, bookmark: mark });
    }
    const host = $('#playbackTimelineRows');
    const fragment = document.createDocumentFragment();
    cueRows.clear();
    currentRow = null;
    for (const item of items.sort((a, b) => a.time - b.time)) {
      if (item.time > MusicSpace.duration()) continue;
      if (terms.length && !LibrarySearch.matches(LibrarySearch.text([item.label, item.translation, item.reading]), terms)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      if (item.bookmark) button.dataset.bookmark = '';
      else {
        button.dataset.cue = item.index;
        cueRows.set(item.index, button);
      }
      const time = document.createElement('time');
      time.textContent = formatTime(item.time);
      const label = document.createElement('span');
      label.textContent = item.bookmark ? `书签 · ${item.label}` : item.label;
      label.dir = 'auto';
      button.append(time, label);
      button.addEventListener('click', () => jump(item.time));
      fragment.append(button);
    }
    if (!fragment.childElementCount) {
      const empty = document.createElement('p');
      empty.textContent = terms.length ? '没有匹配的歌词或书签' : '可在当前位置保存书签';
      fragment.append(empty);
    }
    host.replaceChildren(fragment);
    positionChanged();
  }

  function locate() {
    const host = $('#playbackTimelineRows');
    const row = host.querySelector('[aria-current]') || host.firstElementChild;
    if (!row) return;
    host.scrollTop += row.getBoundingClientRect().top - host.getBoundingClientRect().top - host.clientHeight * .35;
  }

  function focusResult(event) {
    if (event.isComposing || searchComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const fromSearch = event.target.id === 'playbackTimelineSearch';
    const keys = fromSearch ? ['ArrowDown', 'ArrowUp', 'Enter'] : ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const rows = [...$('#playbackTimelineRows').querySelectorAll('button')];
    if (!rows.length) return;
    const current = rows.indexOf(event.target);
    let index = 0;
    if (event.key === 'End' || fromSearch && event.key === 'ArrowUp') index = rows.length - 1;
    else if (!fromSearch && event.key === 'ArrowDown') index = Math.min(rows.length - 1, current + 1);
    else if (!fromSearch && event.key === 'ArrowUp') index = Math.max(0, current - 1);
    event.preventDefault();
    event.stopPropagation();
    focusListItem(rows[index]);
  }

  function requestPreview(input, fraction, pointerX) {
    if (!hasDuration() || !menu().hidden || document.hidden) return;
    previewRequest = { input, fraction, pointerX };
    if (!previewFrame) previewFrame = UiMotion.requestFrame(paintPreview);
  }

  function sliderGeometry(input) {
    const rect = input.getBoundingClientRect();
    const thumbSize = parseFloat(getComputedStyle(input).getPropertyValue('--range-thumb-size')) || 0;
    const inset = Math.min(thumbSize / 2, rect.width / 2);
    return { left: rect.left + inset, width: rect.width - inset * 2, top: rect.top };
  }

  function paintPreviewLyric(node, time) {
    const lyricTime = time - ListeningTools.offset() / 1000;
    const index = lyricIndexAt(lyricTime);
    const voice = ListeningEngine.vocalIndices(state.lyrics, index, lyricTime).at(-1) ?? index;
    const line = state.lyrics[voice];
    const next = line && state.lyrics[lyricIndexAt(line.t) + 1];
    const text = line?.text || (state.lyrics.length && index < 0 ? '前奏' : '');
    if (!previewLyric || previewLyric.line !== line || previewLyric.next !== next || previewLyric.text !== text) {
      const plan = line?.words?.length ? ListeningEngine.sweepPlan(line, next) : null;
      const timed = plan?.timed;
      LyricPresentation.tagLanguage(node, text);
      node.toggleAttribute('data-timed', Boolean(timed));
      let spans = [];
      if (timed) {
        spans = ListeningEngine.mountInk(node, plan, 'seek-preview-word', (span, token) => {
          span.dataset.sweepDir = ListeningEngine.textDirection(token);
        });
      } else node.textContent = text;
      previewLyric = { line, next, text, plan, spans };
    }
    for (const [index, span] of previewLyric.spans.entries()) {
      const progress = ListeningEngine.sweepProgress(previewLyric.plan.ranges[index], lyricTime);
      ListeningEngine.paintSweep(span, progress);
    }
    node.hidden = !text;
  }

  function paintPreview() {
    previewFrame = null;
    const request = previewRequest;
    previewRequest = null;
    if (!request || !hasDuration() || !menu().hidden || document.hidden) return;
    const { input, pointerX } = request;
    const rect = sliderGeometry(input);
    if (rect.width <= 0) return;
    const fraction = request.fraction ?? Math.max(0, Math.min(1, (pointerX - rect.left) / rect.width));
    const time = MusicSpace.duration() * fraction;
    const card = $('#seekPreview');
    const caption = card.lastElementChild;
    const held = gesture?.input === input;
    const stageBadge = held && textStageVisible();
    const stamp = formatTime(time);
    if (card.firstElementChild.textContent !== stamp) card.firstElementChild.textContent = stamp;
    if (stageBadge) caption.hidden = true;
    else paintPreviewLyric(caption, time);
    card.toggleAttribute('data-held', held);
    card.toggleAttribute('data-stage-badge', stageBadge);
    card.toggleAttribute('data-compact', caption.hidden);
    card.style.setProperty('--seek-preview-center', rect.left + fraction * rect.width + 'px');
    card.style.top = (stageBadge ? rect.top + 7 : Math.max(118, rect.top - 11)) + 'px';
    card.hidden = false;
  }

  function hidePreview() {
    previewFrame?.();
    previewFrame = null;
    previewRequest = null;
    $('#seekPreview').hidden = true;
  }

  function markLivePosition(time = current()) {
    const mark = Math.max(0, Math.min(100, time / MusicSpace.duration() * 100)).toFixed(2) + '%';
    if (gesture.input.style.getPropertyValue('--seek-live') !== mark) gesture.input.style.setProperty('--seek-live', mark);
  }

  function repaintStage() {
    if (!textStageVisible()) return;
    scheduleRenderTick();
  }

  function finish(cancel = false) {
    if (!gesture) return;
    const { input } = gesture;
    if (cancel) {
      cancelled.add(input);
      window.WindowMotion?.cancelRange?.(input);
    }
    gesture = null;
    state.draggingSeek = false;
    input.removeAttribute('data-seek-hold');
    input.style.removeProperty('--seek-live');
    hidePreview();
    updateProgress();
    repaintStage();
  }

  function bindRange(input, label) {
    const fraction = () => Number(input.value) / Number(input.max);
    input.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary || !hasDuration()) return;
      finish(true);
      cancelled.delete(input);
      gesture = { input, id: event.pointerId, generation: state.trackSelectionGeneration, source: audio.currentSrc, fraction: fraction() };
      state.draggingSeek = true;
      input.setAttribute('data-seek-hold', '');
      markLivePosition();
      label.textContent = formatTime(fraction() * MusicSpace.duration());
      requestPreview(input, fraction());
      repaintStage();
    });
    input.addEventListener('pointermove', event => {
      if (gesture || event.buttons || event.pointerType === 'touch' || input.disabled) return;
      requestPreview(input, null, event.clientX);
    }, { passive: true });
    input.addEventListener('pointerleave', () => { if (!gesture) hidePreview(); });
    input.addEventListener('input', () => {
      if (!hasDuration()) return;
      if (cancelled.has(input)) {
        input.value = Math.round(current() / MusicSpace.duration() * Number(input.max));
        syncRange(input);
        return;
      }
      const progress = fraction(), time = MusicSpace.duration() * progress;
      const stamp = formatTime(time);
      label.textContent = stamp;
      input.setAttribute('aria-valuetext', stamp);
      syncRange(input);
      if (gesture?.input === input && ownsSource(gesture)) {
        gesture.fraction = progress;
        requestPreview(input, progress);
        repaintStage();
      }
    });
    input.addEventListener('change', () => {
      if (cancelled.has(input) || gesture && (gesture.input !== input || !ownsSource(gesture))) {
        if (gesture?.input === input) finish(true);
        else updateProgress();
        return;
      }
      jump(MusicSpace.duration() * fraction());
      finish();
      hidePreview();
      updateProgress();
    });
    input.addEventListener('keydown', event => {
      if (event.key !== 'Escape' && !gesture) cancelled.delete(input);
    });
    input.addEventListener('blur', () => { if (gesture?.input === input) finish(true); else hidePreview(); });
    const time = formatTime(current());
    input.setAttribute('aria-valuetext', time);
  }

  function init() {
    const card = document.createElement('div');
    card.id = 'seekPreview';
    card.className = 'seek-preview';
    card.hidden = true;
    card.setAttribute('aria-hidden', 'true');
    const caption = document.createElement('p');
    caption.dir = 'auto';
    card.append(document.createElement('time'), caption);
    document.body.append(card);
    bindRange($('#seek'), $('#currentTime'));
    bindRange($('#miniSeek'), $('#miniCurrentTime'));
    for(const trigger of [$('#currentTime'),$('#miniCue')])trigger.addEventListener('click', () => {
      const open = menu().hidden;
      UiTransportMenus.dismiss(false);
      if (!open || !hasDuration()) return;
      hidePreview();
      $('#playbackTimelineSearch').value = '';
      $('#playbackTimelineTrack').textContent = track().title || '未知歌曲';
      if(!UiTransportMenus.openFrom(menu(),trigger))return;
      contentChanged();
      requestAnimationFrame(() => { if (!menu().hidden) locate(); });
    });
    const search = $('#playbackTimelineSearch');
    const filterResults = () => {
      contentChanged();
      $('#playbackTimelineRows').scrollTop = 0;
    };
    search.addEventListener('compositionstart', () => { searchComposing = true; });
    search.addEventListener('compositionend', () => {
      searchComposing = false;
      filterResults();
    });
    search.addEventListener('input', event => {
      if (!event.isComposing && !searchComposing) filterResults();
    });
    search.addEventListener('blur', () => { searchComposing = false; });
    search.addEventListener('keydown', focusResult);
    $('#playbackTimelineRows').addEventListener('keydown', focusResult);
    $('#playbackTimelineLocate').addEventListener('click', () => {
      $('#playbackTimelineSearch').value = '';
      contentChanged();
      locate();
    });
    $('#playbackTimelineReturn').addEventListener('click', () => {
      if (returnPoint !== null && jump(returnPoint, false)) {
        returnPoint = null;
        $('#playbackTimelineLocate').focus({ preventScroll: true });
        positionChanged(current());
      }
    });
    $('#playbackTimelineLoop').addEventListener('click', () => {
      if (ListeningTools.looping()) {
        ListeningTools.pauseLoop();
        return;
      }
      const time = current(), index = lineAt(time);
      const range = SegmentBookmarks.lyricRange(state.lyrics, index, ListeningTools.offset(), MusicSpace.duration());
      if (index < 0 || !range) return;
      if (ListeningTools.setSegment(range.startSeconds, range.endSeconds, track().id)) {
        if (Math.abs(time - current()) > .035) returnPoint = time;
        setPlaybackIntent(true);
        void playAudio();
      }
    });
    $('#playbackTimelineSave').addEventListener('click', () => {
      const time = current();
      const label = state.lyrics[lineAt(time)]?.text || `书签 ${formatTime(time)}`;
      SegmentBookmarks.add({ startSeconds: time, label });
    });
    document.addEventListener('click', event => {
      if (!menu().hidden && !event.target.closest('#currentTime,#miniCue,#playbackTimelineMenu,#seek,#miniSeek')) menu().hidden = true;
    });
    window.addEventListener('pointerup', event => {
      if (gesture?.id !== event.pointerId) return;
      const ended = gesture;
      setTimeout(() => { if (gesture === ended) finish(); }, 0);
    }, true);
    window.addEventListener('pointercancel', event => { if (gesture?.id === event.pointerId) finish(true); }, true);
    window.addEventListener('keydown', event => {
      if (!gesture || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      finish(true);
    }, true);
    window.addEventListener('blur', () => { finish(true); hidePreview(); });
    window.addEventListener('resize', hidePreview);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { finish(true); hidePreview(); } });
    audio.addEventListener('seeking', () => { if (gesture) finish(true); });
    audio.addEventListener('loadedmetadata', () => { positionChanged(); contentChanged(); });
    audio.addEventListener('durationchange', syncAvailability);
    audio.addEventListener('emptied', () => { finish(true); positionChanged(); });
  }

  window.PlaybackTimeline = {
    init, syncAvailability, positionChanged, contentChanged, lyricPreview, jump,
    isPreviewing: input => gesture?.input === input,
    selectionChanged(next) {
      reserveClock(next?.live ? 0 : next?.duration);
      returnPoint = null;
      finish(true);
      menu().hidden = true;
      hidePreview();
      previewLyric = null;
      $('#currentTime').disabled = true;
      $('#miniCue').disabled = true;
    }
  };
})();

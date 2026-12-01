/* Preview, bookmark and seek against the current media selection. */
(() => {
  'use strict';
  let gesture = null;
  let returnPoint = null;
  let previewFrame = 0;
  let previewRequest = null;
  let currentRow = null;
  let searchComposing = false;
  const cueRows = new Map();
  const cancelled = new WeakSet();
  const menu = () => $('#playbackTimelineMenu');
  const track = () => state.tracks[state.current];
  const lineAt = time => lyricIndexAt(time - ListeningTools.offset() / 1000);
  const hasDuration = () => !!track() && Number.isFinite(audio.duration) && audio.duration > 0;
  const current = () => state.playbackEngine?.clock() ?? audio.currentTime;

  function jump(time, remember = true) {
    if (!hasDuration() || !Number.isFinite(time)) return false;
    const target = Math.max(0, Math.min(audio.duration, time));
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

  function positionChanged(time = current()) {
    const available = hasDuration();
    $('#currentTime').disabled = !available;
    if (!menu() || menu().hidden) return;
    const index = lineAt(time);
    const line = state.lyrics[index];
    const range = line && SegmentBookmarks.lyricRange(state.lyrics, index, ListeningTools.offset(), audio.duration);
    const stamp = formatTime(time);
    const position = $('#playbackTimelineTime');
    if (position.textContent !== stamp) position.textContent = stamp;
    const caption = $('#playbackTimelineLine');
    const text = line?.text || (state.lyrics.length ? '前奏' : '暂无同步歌词');
    if (caption.textContent !== text) caption.textContent = text;
    $('#playbackTimelineLoop').disabled = !available || !range;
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
      if (item.time > audio.duration) continue;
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

  function preview(input, time, fraction) {
    if (!hasDuration() || !menu().hidden || document.hidden) return;
    previewRequest = { input, time, fraction };
    if (!previewFrame) previewFrame = requestAnimationFrame(paintPreview);
  }

  function sliderGeometry(input) {
    const rect = input.getBoundingClientRect();
    const thumbSize = parseFloat(getComputedStyle(input).getPropertyValue('--range-thumb-size')) || 0;
    const inset = Math.min(thumbSize / 2, rect.width / 2);
    return { left: rect.left + inset, width: rect.width - inset * 2, top: rect.top };
  }

  function paintPreview() {
    previewFrame = 0;
    const { input, time, fraction } = previewRequest;
    previewRequest = null;
    if (!hasDuration() || !menu().hidden || document.hidden || !input.getClientRects().length) return;
    const card = $('#seekPreview');
    const rect = sliderGeometry(input);
    const caption = state.lyrics[lineAt(time)]?.text || '';
    const stamp = formatTime(time);
    if (card.firstElementChild.textContent !== stamp) card.firstElementChild.textContent = stamp;
    if (card.lastElementChild.textContent !== caption) card.lastElementChild.textContent = caption;
    card.lastElementChild.hidden = !caption;
    card.hidden = false;
    const width = card.offsetWidth;
    card.style.left = Math.max(12, Math.min(innerWidth - width - 12, rect.left + fraction * rect.width - width / 2)) + 'px';
    card.style.top = Math.max(56, rect.top - card.offsetHeight - 11) + 'px';
  }

  function hidePreview() {
    cancelAnimationFrame(previewFrame);
    previewFrame = 0;
    previewRequest = null;
    $('#seekPreview').hidden = true;
  }

  function finish(cancel = false) {
    if (!gesture) return;
    if (cancel) cancelled.add(gesture.input);
    gesture = null;
    state.draggingSeek = false;
    hidePreview();
    updateProgress();
  }

  function bindRange(input, label) {
    const fraction = () => Number(input.value) / Number(input.max);
    input.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary || !hasDuration()) return;
      finish(true);
      cancelled.delete(input);
      gesture = { input, id: event.pointerId, generation: state.trackSelectionGeneration, source: audio.currentSrc };
      state.draggingSeek = true;
      label.textContent = formatTime(fraction() * audio.duration);
    });
    input.addEventListener('pointermove', event => {
      if (gesture || event.pointerType === 'touch' || input.disabled) return;
      const rect = sliderGeometry(input);
      if (!rect.width) return;
      const progress = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      preview(input, audio.duration * progress, progress);
    }, { passive: true });
    input.addEventListener('pointerleave', () => { if (!gesture) hidePreview(); });
    input.addEventListener('input', () => {
      if (!hasDuration() || cancelled.has(input)) return;
      const time = audio.duration * fraction();
      label.textContent = formatTime(time);
      input.setAttribute('aria-valuetext', formatTime(time));
      syncRange(input);
      if (gesture?.input === input) preview(input, time, fraction());
    });
    input.addEventListener('change', () => {
      if (cancelled.has(input) || gesture && (gesture.input !== input
        || gesture.generation !== state.trackSelectionGeneration || gesture.source !== audio.currentSrc)) {
        if (gesture?.input === input) finish(true);
        else updateProgress();
        return;
      }
      jump(audio.duration * fraction());
      finish();
      hidePreview();
      updateProgress();
    });
    input.addEventListener('keydown', event => {
      if (event.key !== 'Escape' && !gesture) cancelled.delete(input);
    });
    input.addEventListener('blur', hidePreview);
    const time = formatTime(audio.currentTime);
    input.setAttribute('aria-valuetext', time);
  }

  function init() {
    const card = document.createElement('div');
    card.id = 'seekPreview';
    card.className = 'seek-preview';
    card.hidden = true;
    card.setAttribute('aria-hidden', 'true');
    card.append(document.createElement('time'), document.createElement('p'));
    document.body.append(card);
    bindRange($('#seek'), $('#currentTime'));
    bindRange($('#miniSeek'), $('#miniCurrentTime'));
    $('#currentTime').addEventListener('click', () => {
      const open = menu().hidden;
      UiTransportMenus.dismiss(false);
      if (!open || !hasDuration()) return;
      hidePreview();
      $('#playbackTimelineSearch').value = '';
      $('#playbackTimelineTrack').textContent = track().title || '未知歌曲';
      menu().hidden = false;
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
        positionChanged(audio.currentTime);
      }
    });
    $('#playbackTimelineLoop').addEventListener('click', () => {
      const time = current(), index = lineAt(time);
      const range = SegmentBookmarks.lyricRange(state.lyrics, index, ListeningTools.offset(), audio.duration);
      if (index < 0 || !range) return;
      if (ListeningTools.setSegment(range.startSeconds, range.endSeconds, track().id)) {
        if (Math.abs(time - audio.currentTime) > .035) returnPoint = time;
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
      if (!menu().hidden && !event.target.closest('#currentTime,#playbackTimelineMenu,#seek')) menu().hidden = true;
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
    audio.addEventListener('loadedmetadata', () => { positionChanged(); contentChanged(); });
    audio.addEventListener('emptied', () => { finish(true); positionChanged(); });
  }

  window.PlaybackTimeline = {
    init, positionChanged, contentChanged,
    isPreviewing: input => gesture?.input === input,
    selectionChanged() {
      returnPoint = null;
      finish(true);
      menu().hidden = true;
      hidePreview();
      $('#currentTime').disabled = true;
    }
  };
})();

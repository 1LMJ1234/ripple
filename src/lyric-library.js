(() => {
  'use strict';
  const Core = window.LyricLibraryCore, player = window.LyricLibraryPlay;
  const index = new Core.Index(batch => ripple.libraryLyrics(batch), window.LyricEditorCore);
  const host = $('#libraryView'), toggle = $('#libraryLyricScope'), field = $('#libraryLyricSearch');
  const results = $('#libraryLyricResults'), summary = $('#libraryLyricStatus'), back = $('#libraryLyricBack');
  const page = 64;
  const origin = { manual:'手动导入', confirmed:'已确认匹配', matched:'本地匹配', cache:'已缓存' };
  let active = false, timer, generation = 0, dirty = true, composing = false, busy = false;
  let hits = [], limit = page, rendered = 0, reading = false, saved, tracksRef, count = 0;
  const visible = () => active && state.activeView === 'library' && !$('#libraryList').hidden;
  const setStatus = message => { summary.textContent = message; };
  const pause = () => window.scheduler?.yield?.() || new Promise(resolve => setTimeout(resolve, 0));

  function text(tag, value, className = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = value;
    node.dir = 'auto';
    return node;
  }
  function marked(value) {
    const node = text('strong', value), term = Core.fold(field.value);
    const at = Core.fold(value).indexOf(term);
    if (at < 0) return node;
    // Original punctuation and spaces stay visible even if they weren't typed.
    let offset = 0, start = -1, end = -1, length = 0;
    for (const char of value) {
      const size = Core.fold(char).length;
      if (start < 0 && length + size > at) start = offset;
      length += size;
      offset += char.length;
      if (length >= at + term.length) { end = offset; break; }
    }
    if (start >= 0 && end > start) node.replaceChildren(value.slice(0,start), text('mark', value.slice(start,end)), value.slice(end));
    return node;
  }
  function timeLabel(seconds) {
    if (seconds === null) return '无时间信息';
    const millis = Math.round(seconds * 1000);
    const fraction = String(millis % 1000).padStart(3,'0').replace(/0+$/,'');
    return formatTime(Math.floor(millis / 1000)) + (fraction ? '.' + fraction : '');
  }
  function info({ track, doc }) {
    const provider = PLATFORM_LABELS[track.source || doc.provider] || '';
    const where = track.source ? provider : '本地' + (provider ? ' · ' + provider : '');
    const version = [track.version, track.album, track.duration > 0 ? formatTime(track.duration) : '',
      track.path?.split(/[\\/]/).pop()].filter(Boolean).join(' · ');
    return { name:track.title || '未命名曲目', artist:track.artist || '未知歌手',
      source:[where, origin[doc.origin]].filter(Boolean).join(' · '), version };
  }
  function makeRow(hit, number) {
    const { track, doc, index:i } = hit, lines = doc.lines, line = lines[i], label = info(hit);
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'lyric-library-hit';
    row.dataset.hit = String(number);
    row.dataset.trackId = track.id;
    row.dataset.line = String(i);
    const meta = document.createElement('span'), context = document.createElement('span');
    meta.append(text('strong',label.name),text('small',label.artist + (label.version ? ' · ' + label.version : '')),text('small',label.source));
    context.append(text('small',lines[i-1]?.text || ''), marked(line.text), text('small',lines[i+1]?.text || ''));
    const time = timeLabel(Core.start(line, ListeningTools.offset(track.id)));
    row.title = [label.name, label.artist, label.version, label.source, line.text, time].filter(Boolean).join('\n');
    row.append(meta, context, text('span', time, 'lyric-library-time'));
    return row;
  }
  function paint() {
    if (reading) return;
    const end = Math.min(limit, hits.length);
    if (end === rendered && results.querySelector('[data-lyric-more]')) return;
    results.querySelector('[data-lyric-more]')?.remove();
    const fragment = document.createDocumentFragment();
    for (; rendered < end; rendered++) fragment.append(makeRow(hits[rendered], rendered));
    if (rendered < hits.length) {
      const more = text('button', '显示更多歌词', 'library-load-more');
      more.type = 'button';
      more.dataset.lyricMore = '';
      fragment.append(more);
    }
    results.append(fragment);
  }
  function remember(number) {
    const hit = hits[number];
    if (!hit) return;
    saved = { id:hit.track.id, line:hit.index, top:results.scrollTop, outer:host.scrollTop };
  }
  function restore() {
    if (!saved || !visible() || reading) return;
    const position = hits.findIndex(hit => hit.track.id === saved.id && hit.index === saved.line);
    if (position >= rendered) {
      limit = Math.max(limit, position + page);
      paint();
    }
    results.scrollTop = saved.top;
    host.scrollTop = saved.outer;
    const row = results.querySelector('[data-hit="' + position + '"]');
    if (row && document.activeElement !== field) {
      row.focus({ preventScroll:true });
      const frame = results.getBoundingClientRect(), rect = row.getBoundingClientRect();
      if (rect.bottom < frame.top || rect.top > frame.bottom) row.scrollIntoView({ block:'nearest' });
    }
    saved = null;
  }
  function showText(hit, lines) {
    reading = true;
    back.textContent = '返回搜索结果';
    setStatus(info(hit).name + ' · 无时间信息，仅查看文本');
    const nodes = lines.map((line, i) => i === hit.index ? marked(line.text) : text('p',line.text));
    results.replaceChildren(...nodes);
    results.classList.add('is-reading');
    back.focus({ preventScroll:true });
    nodes[hit.index].scrollIntoView({ block:'center' });
  }
  function resetRows() {
    rendered = 0;
    reading = false;
    back.textContent = '返回歌曲';
    results.classList.remove('is-reading');
    results.replaceChildren();
  }
  function finishSummary() {
    setStatus(hits.length ? hits.length + ' 处命中 · 点击歌词从这句播放' : '没有找到这句歌词 · 仅查找本机已有的歌词');
  }
  function leaveText() {
    resetRows();
    paint();
    finishSummary();
    restore();
  }
  function stop() {
    clearTimeout(timer);
    player.cancel();
    generation++;
    busy = false;
    results.removeAttribute('aria-busy');
  }
  async function scan() {
    if (!visible() || composing || !dirty) return;
    const ticket = ++generation, query = field.value;
    const current = () => ticket === generation && visible();
    hits = [];
    resetRows();
    if (!Core.fold(query) || !state.tracks.length) {
      setStatus(!state.tracks.length ? '导入音乐后，就能按歌词查找歌曲' :
        query ? '请输入歌词文字' : '输入半句歌词 · 仅在本机搜索已导入和已缓存的歌词');
      dirty = false;
      return;
    }
    busy = true;
    results.setAttribute('aria-busy','true');
    tracksRef = state.tracks;
    count = tracksRef.length;
    let lastPaint = -Infinity;
    setStatus('正在查找本机歌词…');
    try {
      await index.scan(tracksRef.slice(), query, { current, pause, publish(batch, done) {
        for (const hit of batch) hits.push(hit);
        if (performance.now() - lastPaint < 120 || reading) return;
        lastPaint = performance.now();
        if (rendered < limit || hits.length > limit && !results.querySelector('[data-lyric-more]')) paint();
        setStatus('已查找 ' + done + ' / ' + count + ' 首 · ' + hits.length + ' 处命中');
      } });
      if (!current()) return;
      dirty = false;
      if (!reading) {
        paint();
        finishSummary();
        requestAnimationFrame(restore);
      }
    } catch {
      if (current()) setStatus('部分本机歌词读取失败，请重新搜索');
    } finally {
      if (current()) {
        results.removeAttribute('aria-busy');
        busy = false;
      }
    }
  }
  function schedule(reset = false) {
    stop();
    dirty = true;
    if (reset) { saved = null; limit = page; }
    else if (!saved && !reading && results.contains(document.activeElement)) {
      remember(Number(document.activeElement.dataset.hit));
    }
    if (hits.length || reading) { hits = []; resetRows(); }
    if (!visible() || composing) return;
    if (field.value) {
      setStatus('正在查找本机歌词…');
      timer = setTimeout(scan, 90);
    } else void scan();
  }
  function scope(next) {
    if (next === active) return;
    active = next;
    composing = false;
    toggle.setAttribute('aria-pressed', String(active));
    toggle.title = active ? '返回歌曲搜索' : '按半句歌词搜索整座曲库';
    host.classList.toggle('searching-lyrics', active);
    field.hidden = $('#libraryLyrics').hidden = !active;
    $('#librarySearch').hidden = active;
    if (active) {
      field.focus({ preventScroll:true });
      if (dirty) void scan();
    } else {
      stop();
      $('#librarySearch').focus({ preventScroll:true });
    }
  }
  function invalidate(id) {
    if (id && !busy && !index.records.has(id)) return;
    index.invalidate(id);
    if (active || hits.length) schedule();
    else dirty = true;
  }
  function tracksChanged() {
    if (tracksRef === state.tracks && count === state.tracks.length) return;
    if (!index.records.size && !active) { dirty = true; return; }
    index.prune(state.tracks);
    tracksRef = state.tracks;
    count = tracksRef.length;
    schedule();
  }
  function viewChanged(view, previous) {
    if (!active) return;
    if (view !== 'library') {
      if (busy) dirty = true;
      stop();
    } else if (previous !== view) {
      tracksChanged();
      if (dirty) { clearTimeout(timer); void scan(); }
      else requestAnimationFrame(restore);
    }
  }
  field.addEventListener('compositionstart', () => { composing = true; schedule(true); });
  field.addEventListener('compositionend', () => { composing = false; schedule(true); });
  field.addEventListener('input', event => { if (!event.isComposing) schedule(true); });
  field.addEventListener('keydown', event => {
    if (event.isComposing || composing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (reading) leaveText();
      else if (field.value) { field.value = ''; schedule(true); }
      else scope(false);
    } else if (event.key === 'ArrowDown' || event.key === 'Enter') {
      event.preventDefault();
      results.querySelector('[data-hit]')?.focus();
    }
  });
  toggle.addEventListener('click', () => scope(!active));
  back.addEventListener('click', () => reading ? leaveText() : scope(false));
  results.addEventListener('keydown', event => {
    if (!event.target.closest('[data-hit]') || !['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const row = event.target.closest('[data-hit]');
    if (event.key === 'ArrowUp') (row.previousElementSibling || field).focus();
    else row.nextElementSibling?.focus();
  });
  results.addEventListener('click', event => {
    if (event.target.closest('[data-lyric-more]')) {
      const first = rendered;
      limit += page;
      paint();
      results.querySelector('[data-hit="' + first + '"]')?.focus({ preventScroll:true });
      return;
    }
    const row = event.target.closest('[data-hit]');
    if (!row) return;
    const number = Number(row.dataset.hit), hit = hits[number];
    if (!hit || !state.tracks.includes(hit.track)) return schedule();
    void player.open(hit, {
      status:setStatus, changed:invalidate,
      readText:lines => { remember(number); showText(hit, lines); },
      selecting:() => { remember(number); finishSummary(); }
    });
  });
  // Sheets, radio and check-up share the library header but have their own list.
  const list = $('#libraryList');
  new MutationObserver(() => {
    toggle.hidden = list.hidden;
    if (!active) return;
    field.hidden = list.hidden;
    $('#librarySearch').hidden = !list.hidden;
    if (list.hidden) stop();
    else if (dirty) void scan();
  }).observe(list, { attributes:true, attributeFilter:['hidden'] });
  ripple.onLibraryLyricsChanged(invalidate);
  window.LyricLibrary = {
    invalidate, tracksChanged, viewChanged,
    offsetChanged(id) { if (hits.some(hit => hit.track.id === id)) schedule(); },
    close:() => scope(false), field:() => visible() ? field : null
  };
})();

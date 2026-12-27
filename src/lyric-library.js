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
  let failed = 0, timedHits = 0, feedback = false, focusFirst = false;
  const visible = () => active && state.activeView === 'library' && !$('#libraryList').hidden;
  const setStatus = message => { summary.textContent = summary.title = message; };
  const pause = () => window.scheduler?.yield?.() || new Promise(resolve => setTimeout(resolve, 0));

  function text(tag, value, className = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = value;
    node.dir = 'auto';
    return node;
  }
  const graphemes = new Intl.Segmenter(undefined, { granularity:'grapheme' });
  function marked(line, preview = false) {
    const value = line.text, term = Core.fold(field.value), folded = line.folded ?? Core.fold(value);
    const node = text('strong', '', 'lyric-library-phrase');
    let match = term ? folded.indexOf(term) : -1;
    if (match < 0) { node.textContent = value; return node; }
    // A decomposed accent or compatibility glyph can change length when folded.
    // Walk original graphemes so punctuation, accents and emoji stay intact.
    const parts = graphemes.segment(value);
    let position = 0, start = -1, cursor = 0, end = value.length;
    for (const { segment, index } of parts) {
      if (index >= end) break;
      position += Core.fold(segment).length;
      if (position <= match) continue;
      if (start < 0) start = index;
      if (position < match + term.length) continue;
      const stop = index + segment.length;
      if (preview && !cursor && value.length > 56) {
        cursor = parts.containing(Math.max(0,start - 10)).index;
        if (cursor) node.append('…');
        end = parts.containing(stop + 24)?.index ?? value.length;
      }
      node.append(value.slice(cursor,start), text('mark',value.slice(start,stop)));
      cursor = stop;
      start = -1;
      match = folded.indexOf(term, position);
      if (match < 0) break;
    }
    node.append(value.slice(cursor,end), end < value.length ? '…' : '');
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
    const meta = text('span','','lyric-library-meta'), context = text('span','','lyric-library-lines');
    meta.append(text('strong',label.name),text('small',label.artist + (label.version ? ' · ' + label.version : '')),text('small',label.source));
    context.append(text('small',lines[i-1]?.text || ''), marked(line, true), text('small',lines[i+1]?.text || ''));
    const seconds = Core.start(line, ListeningTools.offset(track.id)), time = timeLabel(seconds);
    const action = seconds === null ? '查看全文' : '从这句播放';
    row.title = [label.name, label.artist, label.version, label.source, line.text, time, action].filter(Boolean).join('\n');
    row.setAttribute('aria-label', row.title);
    row.append(meta, context, text('span', time, 'lyric-library-time'));
    const entry = document.createElement('div');
    entry.className = 'lyric-library-entry';
    entry.append(row);
    if (seconds !== null) {
      const expand = text('button','全文','lyric-library-context');
      expand.type = 'button';
      expand.dataset.lyricContext = String(number);
      expand.title = '查看全文 · ' + label.name + ' · ' + time;
      expand.setAttribute('aria-label', expand.title);
      entry.append(expand);
    }
    return entry;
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
    if (focusFirst && rendered) {
      if (document.activeElement === field) focusResult(rowFor(0));
      focusFirst = false;
    }
  }
  function focusResult(button) {
    if (!button) return;
    button.focus();
    const mark = button.querySelector('mark');
    if (mark) mark.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function rowFor(position, context = false) {
    return (context && results.querySelector('[data-lyric-context="' + position + '"]')) ||
      results.querySelector('[data-hit="' + position + '"]');
  }
  function remember(number, context = false) {
    const hit = hits[number];
    if (!hit) return;
    const {t, text} = hit.doc.lines[hit.index];
    saved = { id:hit.track.id, line:hit.index, t, text, context, top:results.scrollTop, outer:host.scrollTop };
  }
  function restore() {
    if (!saved || !visible() || reading) return;
    const position = hits.findIndex(hit => hit.track.id === saved.id && hit.index === saved.line &&
      hit.doc.lines[hit.index].t === saved.t && hit.doc.lines[hit.index].text === saved.text);
    if (position >= rendered) {
      limit = Math.max(limit, position + page);
      paint();
    }
    results.scrollTop = saved.top;
    host.scrollTop = saved.outer;
    const row = rowFor(position, saved.context);
    if (row && document.activeElement !== field) {
      row.focus({ preventScroll:true });
      const frame = results.getBoundingClientRect(), rect = row.getBoundingClientRect();
      const viewport = host.getBoundingClientRect(), reserve = parseFloat(getComputedStyle(host).scrollPaddingBottom) || 0;
      if (rect.bottom <= Math.max(frame.top,viewport.top) || rect.top >= Math.min(frame.bottom,viewport.bottom-reserve))
        row.scrollIntoView({ block:'nearest' });
    } else if (!row && document.activeElement === document.body) field.focus();
    saved = null;
  }
  function showText(number, lines, context = false) {
    const hit = hits[number], label = info(hit);
    remember(number, context);
    reading = true;
    back.textContent = '返回搜索结果';
    const seconds = Core.start(lines[hit.index], ListeningTools.offset(hit.track.id));
    const version = hit.track.version || hit.track.album;
    setStatus([label.name, label.artist, version, seconds === null ? '无时间信息，仅查看文本' : '点击高亮句播放'].filter(Boolean).join(' · '));
    const nodes = lines.map((line, i) => {
      if (i !== hit.index) return text('p',line.text);
      const focus = marked(line);
      if (seconds === null) { focus.tabIndex = -1; return focus; }
      const play = text('button','','lyric-library-play');
      play.type = 'button';
      play.dataset.lyricPlay = String(number);
      play.append(focus,text('small','从 ' + timeLabel(seconds) + ' 播放'));
      return play;
    });
    results.replaceChildren(...nodes);
    results.classList.add('is-reading');
    const match = nodes[hit.index];
    match.focus({ preventScroll:true });
    match.querySelector('mark')?.scrollIntoView({ block:'center', behavior:'instant' });
  }
  function resetRows() {
    rendered = 0;
    reading = false;
    back.textContent = '返回歌曲';
    results.classList.remove('is-reading');
    results.replaceChildren();
  }
  function finishSummary() {
    if (reading || feedback) return;
    const note = failed > 0 ? ' · ' + failed + ' 首读取失败' : failed ? ' · 读取未完成' : '';
    if (hits.length) {
      const hint = timedHits === hits.length ? '点击歌词从这句播放' :
        timedHits ? '有时间可播放，无时间可查看全文' : '无时间信息，点击查看全文';
      setStatus(hits.length + ' 处命中' + note);
      summary.append(text('span',' · ' + hint,'lyric-library-hint'));
      summary.title = summary.textContent;
    } else {
      setStatus(failed ? '尚未找到这句歌词' + note : '没有找到这句歌词 · 仅查找本机已有的歌词');
      results.replaceChildren(text('p',failed ? '部分本地歌词未能读取。' :
        '试试更短的片段，可以省略标点和空格。','lyric-library-empty'));
    }
    if (failed && !results.querySelector('[data-lyric-retry]')) {
      const retry = text('button','重新查找','library-load-more');
      retry.type = 'button';
      retry.dataset.lyricRetry = '';
      results.prepend(retry);
    }
  }
  function leaveText() {
    player.cancel();
    feedback = false;
    resetRows();
    paint();
    finishSummary();
    restore();
  }
  function stop() {
    clearTimeout(timer);
    player.cancel();
    if (feedback) { feedback = false; finishSummary(); }
    focusFirst = false;
    generation++;
    busy = false;
    results.removeAttribute('aria-busy');
  }
  async function scan() {
    if (!visible() || composing || !dirty) return;
    const ticket = ++generation, query = field.value;
    const current = () => ticket === generation && visible();
    hits = [];
    timedHits = failed = 0;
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
      await index.scan(tracksRef.slice(), query, { current, pause, publish(batch, done, errors = 0) {
        failed = errors;
        for (const hit of batch) {
          hits.push(hit);
          if (Number.isFinite(hit.doc.lines[hit.index].t)) timedHits++;
        }
        if (performance.now() - lastPaint < 120 || reading) return;
        lastPaint = performance.now();
        if (rendered < limit || hits.length > limit && !results.querySelector('[data-lyric-more]')) paint();
        if (!feedback) setStatus('已查找 ' + done + ' / ' + count + ' 首 · ' + hits.length + ' 处命中');
      } });
      if (!current()) return;
      dirty = false;
      if (!reading) {
        paint();
        finishSummary();
        requestAnimationFrame(restore);
      }
    } catch {
      if (current()) { failed = -1; paint(); finishSummary(); }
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
    if (reset) { saved = null; limit = page; host.scrollTop = 0; }
    else if (!saved && !reading && results.contains(document.activeElement)) {
      const { hit, lyricContext } = document.activeElement.dataset;
      remember(Number(hit ?? lyricContext), lyricContext !== undefined);
    }
    if (results.childElementCount || hits.length || reading) { hits = []; resetRows(); }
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
    host.scrollTop = 0;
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
      const target = reading ? results.querySelector('[data-lyric-play],.lyric-library-phrase') :
        rowFor(0) || results.querySelector('[data-lyric-retry]');
      if (target) focusResult(target);
      else focusFirst = dirty;
    }
  });
  toggle.addEventListener('click', () => scope(!active));
  back.addEventListener('click', () => reading ? leaveText() : scope(false));
  $('#libraryLyrics').addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    if (key === 'Escape') {
      event.preventDefault();
      if (reading) leaveText();
      else {
        player.cancel();
        if (feedback) { feedback = false; finishSummary(); }
        field.focus();
      }
      return;
    }
    const arrow = ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(key);
    if (reading && (arrow || key === ' ' || event.code === 'Space')) {
      // Let the reader scroll normally without leaking arrows to the player.
      event.stopPropagation();
      return;
    }
    const button = event.target.closest('button');
    if (!arrow || !button) return;
    event.preventDefault();
    const context = button.hasAttribute('data-lyric-context');
    const n = Number(button.dataset.hit ?? button.dataset.lyricContext);
    const more = results.querySelector('[data-lyric-more]');
    let target;
    if (key === 'Home') target = rowFor(0);
    else if (key === 'End') target = more || rowFor(rendered-1);
    else if (key === 'ArrowUp') target = button === more ? rowFor(rendered-1) : rowFor(n-1,context) || field;
    else if (key === 'ArrowDown') target = Number.isFinite(n) ? rowFor(n+1,context) || more : button === more ? more : rowFor(0);
    else if (Number.isFinite(n)) target = rowFor(n,key === 'ArrowRight');
    focusResult(target);
  });
  results.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || !visible()) return;
    if (button.hasAttribute('data-lyric-retry')) {
      field.focus();
      schedule(true);
      return;
    }
    if (button.hasAttribute('data-lyric-more')) {
      const first = rendered;
      limit += page;
      paint();
      focusResult(rowFor(first));
      return;
    }
    const number = Number(button.dataset.hit ?? button.dataset.lyricContext ?? button.dataset.lyricPlay);
    const hit = hits[number];
    if (!hit || !state.tracks.includes(hit.track)) return schedule();
    if (hit.doc.expiresAt && hit.doc.expiresAt <= Date.now()) return invalidate(hit.track.id);
    feedback = false;
    if (button.hasAttribute('data-lyric-context')) {
      player.cancel();
      showText(number, hit.doc.lines, true);
      return;
    }
    void player.open(hit, {
      status:message => { feedback = true; setStatus(message); },
      changed:invalidate,
      cancelled:() => { feedback = false; finishSummary(); },
      readText:lines => showText(number, lines),
      selecting:() => {
        feedback = false;
        if (reading) { resetRows(); paint(); }
        else remember(number);
        finishSummary();
      }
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

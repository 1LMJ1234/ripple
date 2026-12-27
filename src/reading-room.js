/* A reader shares the player clock. Keep only the visible song's rows and a
   single set of actions. The studio still owns the word clock and camera. */
(() => {
  'use strict';
  const get = id => document.getElementById(id);
  const stage = get('lyricStage'), body = get('lyricStageBody'), lines = get('lyricLines');
  const menu = get('readingLayerOptions'), timing = get('readingTiming');
  const key = 'ripple-reading-layers-v1';
  const fields = [
    {id:'text', label:'原文', className:'studio-line', size:100},
    {id:'trans', label:'译文', className:'lyric-trans', size:65},
    {id:'romanization', label:'音译', className:'reading-phonetic', size:58}
  ];
  const actions = [...get('readingStatus').querySelectorAll('[data-lyric-action]')];
  const prefs = {}, controls = new Map();
  let events, find, layout, freeAnchor, reflow = 0, rendered, active = -1, pointer = null;
  const panels = [[menu, get('readingLayers')], [timing, get('lyricStageTools')]];
  const closeTools = () => {
    for (const [panel] of panels) if (panel.matches(':popover-open')) panel.hidePopover();
  };
  const recenter = () => {
    if (!state.lyricStage) return;
    layout?.clearFits();
    if (find?.opened) find.reflow();
    else if (events?.following()) events.center();
    else if (layout?.spatial) layout.show(layout.selected);
    else if (freeAnchor) layout.restore(freeAnchor);
  };
  const sizeText = id => lines.style.setProperty('--read-' + id, prefs[id].size + '%');
  function persist() {
    try { localStorage.setItem(key, JSON.stringify(prefs)); }
    catch { get('readingLayerHint').textContent = '当前设置已生效，无法写入本机。'; }
  }
  function updateLayers() {
    layout?.clearFits();
    for (const row of lines.children) {
      let visible = 0;
      for (const span of row.children) {
        if (!span.dataset.layer) continue;
        const on = prefs[span.dataset.layer].on;
        span.hidden = !on;
        if (on) visible++;
      }
      row.toggleAttribute('data-layered', visible > 1);
      // A line missing its translation still has a readable fallback.
      if (!visible && row.firstElementChild) row.firstElementChild.hidden = false;
    }
    const missing = fields.filter(({id}) => controls.get(id).check.disabled).map(f => f.label);
    get('readingLayerHint').textContent = missing.length ? '本曲没有' + missing.join('和') + '。缺少所选文字时显示原文。' : '各层字号分别保存，仅用于阅读模式。';
  }
  function position() {
    const pair = panels.find(([panel]) => panel.matches(':popover-open'));
    if (!pair) return;
    const [panel, trigger] = pair;
    if (!state.lyricStage || !trigger.getClientRects().length) return closeTools();
    const rect = trigger.getBoundingClientRect();
    const art = get('readingRecordArt').getBoundingClientRect();
    // Align over the sleeve while possible, leaving the sample cue in view.
    const margin = body.getBoundingClientRect().left;
    const beside = art.width > 96 && margin > 248;
    const width = beside ? Math.min(344, margin - 24) : 344;
    const anchor = beside ?
      { top:rect.top, bottom:rect.bottom, right:Math.min(margin - 12, art.x + art.width / 2 + width / 2) } : rect;
    panel.toggleAttribute('data-compact', width < 306);
    SurfaceGeometry.place(panel, anchor, { width, ceiling:42, avoid:document.querySelector('#playerView .transport') });
  }
  function buildLayers() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
    for (const {id, label, size} of fields) {
      const value = saved?.[id];
      prefs[id] = {
        on: typeof value?.on === 'boolean' ? value.on : id === 'text' || id === 'trans' && !!state.lyricTrans,
        size: Math.max(45, Math.min(145, Math.round(Number(value?.size) || size)))
      };
      const row = document.createElement('div');
      row.className = 'layer-control';
      row.dataset.field = id;
      row.innerHTML = '<label><input type="checkbox" role="switch">' + label + '</label>' +
        '<input id="layer-' + id + '" type="range" min="45" max="145" step="1" aria-label="' + label +
        '字号比例"><output for="layer-' + id + '"></output>';
      const [check, range] = row.querySelectorAll('input'), output = row.querySelector('output');
      check.checked = prefs[id].on;
      range.value = prefs[id].size;
      function resize() {
        prefs[id].size = Number(range.value);
        range.style.setProperty('--fill', (prefs[id].size - 45) + '%');
        output.value = range.value + '%';
        range.setAttribute('aria-valuetext', output.value);
        sizeText(id);
      }
      resize();
      check.onchange = () => {
        if (!check.checked && !fields.some(other => other.id !== id &&
            !controls.get(other.id).check.disabled && prefs[other.id].on)) {
          check.checked = true;
          get('readingLayerHint').textContent = '至少保留本曲可用的一层文字。';
          return;
        }
        const anchor = events.following() ? null : layout.anchor();
        prefs[id].on = check.checked;
        updateLayers();
        persist();
        if (anchor && !find.opened) layout.restore(anchor);
        else recenter();
        position();
      };
      range.oninput = () => {
        const anchor = events.following() ? null : layout.anchor();
        resize();
        cancelAnimationFrame(reflow);
        reflow = requestAnimationFrame(() => {
          if (anchor && !find.opened && !events.following()) layout.restore(anchor);
          else recenter();
        });
      };
      range.onchange = () => { persist(); recenter(); };
      controls.set(id, {check, range, row});
      get('readingLayerFields').append(row);
    }
    for (const [panel, trigger] of panels) {
      panel.addEventListener('beforetoggle', event => {
        if (event.newState === 'open') queueMicrotask(position);
      });
      panel.addEventListener('toggle', () => {
        const shown = panel.matches(':popover-open');
        trigger.setAttribute('aria-expanded', String(shown));
        if (shown) position();
      });
    }
    window.addEventListener('resize', position, {passive:true});
  }
  function render() {
    if (!events || !state.lyricStage) return;
    if (rendered === state.lyrics) {
      // Apply an undo performed in another mode only once the reader has a viewport.
      layout.change(MusicSpace.style, layout.spatial ? layout.selected : freeAnchor?.index);
      return;
    }
    if (menu.matches(':popover-open')) menu.hidePopover();
    rendered = state.lyrics;
    const available = new Set();
    const fragment = document.createDocumentFragment();
    let groupStart = 0;
    for (const [index, line] of rendered.entries()) {
      const row = document.createElement('div');
      row.className = 'lyric-line';
      row.dataset.lineNumber = String(index + 1).padStart(2,'0');
      row.dir = 'auto';
      if (index && (index - groupStart >= 4 || line.t - rendered[index - 1].t >= 8)) {
        row.dataset.paragraph = '';
        groupStart = index;
      }
      const lang = LyricPresentation.language(line.text);
      if (lang) row.lang = lang;
      for (const {id, className} of fields) {
        if (!line[id]) continue;
        const span = document.createElement('span');
        span.className = className;
        span.dataset.layer = id;
        span.dir = 'auto';
        span.textContent = line[id];
        row.append(span);
        available.add(id);
      }
      fragment.append(row);
    }
    lines.replaceChildren(fragment);
    for (const [id, {row, check, range}] of controls) {
      const missing = !available.has(id);
      check.disabled = range.disabled = missing;
      row.toggleAttribute('data-unavailable', missing);
    }
    freeAnchor = null;
    active = -1;
    get('readingFollow').hidden = events.following();
    stage.toggleAttribute('data-reading-free', !events.following());
    updateLayers();
    layout.reset();
    layout.change(MusicSpace.style);
    select(state.lyricIndex);
    find?.refresh();
  }
  function select(index) {
    if (!state.lyricStage || rendered !== state.lyrics) return;
    const nodes = lines.children;
    const prior = nodes[active];
    if (prior) {
      prior.classList.remove('active');
      prior.removeAttribute('aria-current');
    }
    const row = nodes[index];
    if (row) {
      row.classList.add('active');
      row.setAttribute('aria-current', 'true');
    }
    const start = Math.max(0, Math.min(index, active));
    const stop = Math.min(nodes.length, Math.max(index, active) + 1);
    for (let i = start; i < stop; i++) nodes[i].classList.toggle('past', i < index);
    active = index;
    get('readingIndex').textContent = row ? '当前 ' + (index + 1) + ' / ' + nodes.length + ' 句' : nodes.length ? '前奏' : '';
    for (const button of actions) {
      button.disabled = !row;
      button.dataset.lyricIndex = index;
      const save = button.dataset.lyricAction === 'save';
      button.setAttribute('aria-label', (save ? '保存' : '重听') + (row ? '第 ' + (index+1) + ' 句' : '当前句'));
    }
  }
  function reset() {
    rendered = null;
    active = -1;
    if (state.lyricStage) render();
    else if (lines.childElementCount) { lines.replaceChildren(); layout?.reset(); }
  }
  function play(index) {
    const row = lines.children[index];
    if (!row || rendered !== state.lyrics) return;
    if (!SegmentBookmarks.lyricAction('play', index, row)) return false;
    events.resume();
    return true;
  }
  function installScroll() {
    body.addEventListener('scroll', () => {
      if (!state.lyricStage || events.following() || layout.spatial || find?.opened) return;
      freeAnchor = layout.anchor(freeAnchor?.index);
    }, {passive:true});
    body.addEventListener('wheel', () => {
      if (layout.spatial) return;
      if (events.following()) freeAnchor = layout.anchor();
      events.pause();
    }, {passive:true});
    body.addEventListener('pointerdown', event => {
      if (event.button || !event.isPrimary) return;
      if (event.clientX >= body.getBoundingClientRect().left + body.clientWidth) { events.pause(); return; }
      pointer = {id:event.pointerId, x:event.clientX, y:event.clientY, top:body.scrollTop,
        selected:layout.selected, moved:false};
    });
    body.addEventListener('pointermove', event => {
      if (!pointer || event.pointerId !== pointer.id || !(event.buttons & 1)) return;
      const dy = event.clientY - pointer.y;
      const distance = layout.horizontal ? event.clientX - pointer.x : layout.inverted ? -dy : dy;
      if (!pointer.moved && Math.abs(distance) <= 7) return;
      if (!pointer.moved) {
        events.pause();
        pointer.moved = true;
        body.setPointerCapture(event.pointerId);
      }
      if (layout.spatial) {
        const step = layout.horizontal ? Math.max(64,body.clientWidth / 5) : Math.max(30,body.clientHeight / 6);
        layout.move(pointer.selected - layout.selected - Math.round(distance / step));
      } else body.scrollTop = pointer.top - dy;
    });
    body.addEventListener('pointercancel', () => { pointer = null; });
    window.addEventListener('pointerup', event => {
      if (pointer?.id === event.pointerId) {
        const drag = pointer;
        setTimeout(() => { if (pointer === drag) pointer = null; }, 0);
      }
    }, true);
    body.addEventListener('click', event => {
      if (pointer?.moved || event.defaultPrevented || !getSelection().isCollapsed) return;
      const row = event.target.closest('.lyric-line');
      if (row) play(Number(row.dataset.lineNumber) - 1);
    });
    for (const button of actions) button.onclick = () => {
      if (button.dataset.lyricAction === 'play') play(active);
      else SegmentBookmarks.lyricAction('save', active);
    };
    get('readingFollow').onclick = events.resume;
  }

  function installFind() {
    const panel = get('lyricFind'), input = get('lyricFindInput'), toggle = get('lyricFindOpen');
    const previous = get('lyricFindPrevious'), next = get('lyricFindNext'), go = get('lyricFindPlay');
    const status = get('lyricFindStatus'), match = get('lyricFindMatch');
    const fold = text => LibrarySearch.fold(text).normalize('NFKD').replace(/\p{M}/gu, '');
    let indexed = [], source, generation, hits = [], at = -1, highlight, wasFollowing, anchor, query = '';
    function clear() {
      highlight?.removeAttribute('data-find-current');
      highlight = null;
    }
    function show(smooth = false) {
      clear();
      const hit = hits[at];
      const row = hit && lines.children[hit.index];
      next.disabled = previous.disabled = hits.length < 2;
      go.disabled = !row;
      match.hidden = true;
      match.textContent = '';
      if (!row) {
        status.textContent = query ? '没有匹配' : source?.length ? '' : '暂无歌词';
        return;
      }
      const time = Math.max(0, source[hit.index].t + ListeningTools.offset() / 1000);
      status.textContent = (at + 1) + ' / ' + hits.length + ' · ' + hit.label + ' · ' + formatTime(time);
      // A matching translation may have been switched off. Show it here
      // without enabling the layer or duplicating the text already on screen.
      if (row.querySelector('[data-layer="' + hit.id + '"]')?.hidden) {
        match.hidden = false;
        match.textContent = hit.text;
      }
      highlight = row;
      row.dataset.findCurrent = '';
      layout.show(hit.index, smooth);
    }
    function refresh() {
      if (panel.hidden || !state.lyricStage) return;
      if (generation !== state.trackSelectionGeneration) {
        if (generation != null) { input.value = ''; wasFollowing = true; }
        generation = state.trackSelectionGeneration;
      }
      if (source !== state.lyrics) {
        source = state.lyrics;
        indexed = source.map(line => fields.map(({id, label}) => ({
          id, label, text:line[id], folded:fold(line[id] || '')
        })));
      }
      const value = fold(input.value), prior = value === query ? hits[at]?.index : null;
      query = value;
      hits = [];
      if (value) for (const [index, row] of indexed.entries()) {
        const entry = row.find(item => item.folded.includes(value));
        if (entry) hits.push({index, ...entry});
      }
      at = hits.length ? Math.max(0, hits.findIndex(hit => hit.index >= (prior ?? state.lyricIndex))) : -1;
      show();
    }
    function move(delta) {
      if (hits.length < 2) return;
      at = (at + delta + hits.length) % hits.length;
      show(true);
    }
    function open() {
      if (!state.lyricStage) return;
      if (panel.hidden) {
        closeTools();
        wasFollowing = events.following();
        anchor = layout.anchor(freeAnchor?.index);
        panel.hidden = false;
        toggle.setAttribute('aria-expanded','true');
        events.pause();
        refresh();
        UiMotion.content(panel);
      }
      focusInput();
    }
    function focusInput() {
      input.focus({preventScroll:true});
      input.select();
    }
    function close({focus = true, restore = true} = {}) {
      if (panel.hidden) return;
      clear();
      panel.hidden = true;
      input.value = match.textContent = status.textContent = query = '';
      indexed = []; hits = []; at = -1; source = generation = null;
      toggle.setAttribute('aria-expanded','false');
      if (restore && wasFollowing) events.resume();
      else if (restore && state.lyricStage) {
        freeAnchor = anchor;
        layout.restore(anchor);
      }
      if (focus && state.lyricStage) toggle.focus({preventScroll:true});
    }
    function jump() {
      if (generation !== state.trackSelectionGeneration || source !== state.lyrics) { refresh(); return; }
      const hit = hits[at];
      if (!hit) return;
      const seconds = Math.max(0,source[hit.index].t + ListeningTools.offset() / 1000);
      if (!ListeningTools.canSeek(seconds)) return toast('当前音源暂时不能定位歌词');
      play(hit.index);
      if (panel.hidden) toggle.focus({preventScroll:true});
    }
    toggle.onclick = () => panel.hidden ? open() : close();
    get('lyricFindClose').onclick = () => close();
    previous.onclick = () => move(-1);
    next.onclick = () => move(1);
    go.onclick = jump;
    input.addEventListener('input', event => { if (!event.isComposing) refresh(); });
    input.addEventListener('compositionend', refresh);
    input.addEventListener('keydown', event => {
      if (event.isComposing || event.keyCode === 229 || event.key !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
      if (event.ctrlKey || event.metaKey) jump();
      else move(event.shiftKey ? -1 : 1);
    });
    return {open, close, refresh, reflow:() => show(), get opened(){return !panel.hidden;}};
  }
  function install(options) {
    if (events) return find;
    events = options;
    layout = ReadingLayout.create(stage, body, lines, events, play);
    layout.change(MusicSpace.style);
    document.fonts?.addEventListener('loadingdone', recenter);
    buildLayers();
    installScroll();
    find = installFind();
    const resize = new ResizeObserver(entries => {
      if (!state.lyricStage) return;
      if (entries.some(entry => entry.target === body)) {
        recenter();
        position();
      } else if (freeAnchor && !events.following() && !layout.spatial && !find.opened) {
        // Font and spacing edits can rewrap the transcript without resizing
        // the viewport. Scrolling to the saved line does not resize the text.
        layout.restore(freeAnchor);
      }
    });
    resize.observe(body);
    resize.observe(lines);
    render();
    return find;
  }
  function leave() {
    pointer = null;
    cancelAnimationFrame(reflow);
    layout?.stop();
    closeTools();
    find?.close({focus:false});
  }
  window.ReadingRoom = {
    install, render, reset, select, leave, timingChanged:recenter,
    layoutChanged(style) {
      if (!layout || !state.lyricStage) return;
      // MusicSpace has already applied the new typography. Measuring the old
      // scroll offset against those line heights can skip many sentences.
      if (!events.following() && !find?.opened) {
        const index = layout.spatial ? layout.selected : freeAnchor?.index ?? layout.anchor().index;
        freeAnchor = {index};
        layout.change(style, index);
        return;
      }
      freeAnchor = null;
      layout.change(style);
      recenter();
    },
    frame(index, changed, continuous) { return layout?.frame(index, changed, continuous); },
    handleKey(event) { return layout?.handleKey(event); }
  };
})();

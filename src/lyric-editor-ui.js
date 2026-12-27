(() => {
  'use strict';
  const Core = window.LyricWorkshopCore;
  const get = id => document.getElementById(id);
  const editor = get('lyricEditorOverlay'), decision = get('workshopExit');
  const input = get('lyricEditorText'), list = get('lyricEditorLines'), seek = get('workshopSeek');
  const stampButton = get('lyricEditorStamp'), saveButton = get('lyricEditorSave');
  const sameTrack = () => session && state.tracks[state.current]?.id === session.track.id;
  function focus(node) {
    node.focus({ preventScroll: true });
    revealControl(node);
  }
  function revealControl(node) {
    // A short window also scrolls the dialog. Keep the focus ring in view
    // without resetting the text selection or the inner list's scroll.
    if (!editor.contains(node) || editor.scrollHeight <= editor.clientHeight) return;
    const box = editor.getBoundingClientRect();
    const rect = (list.contains(node) ? list : node).getBoundingClientRect();
    if (rect.top < box.top + 4) editor.scrollTop += rect.top - box.top - 4;
    else if (rect.bottom > box.bottom - 4) editor.scrollTop += rect.bottom - box.bottom + 4;
  }
  const pad = value => String(value).padStart(2, '0');
  function format(time, short = false) {
    const ms = Math.max(0, Math.round(time * 1000));
    const result = pad(Math.floor(ms / 60000)) + ':' + pad(Math.floor(ms / 1000) % 60);
    return short ? result : result + '.' + String(ms % 1000).padStart(3, '0');
  }
  let session = null, timer = 0, answer = null, selected = -1;
  function message(text = '') {
    const warning = get('workshopError');
    warning.textContent = text;
    warning.hidden = !text;
    if (text && editor.scrollHeight > editor.clientHeight) warning.scrollIntoView({ block: 'nearest' });
  }

  // One seek gesture, one playback engine and one clock across both panes.
  function setClock(time) {
    const text = format(time);
    if (get('lyricEditorClock').textContent === text) return;
    get('lyricEditorClock').textContent = text;
    seek.setAttribute('aria-valuetext', text);
  }
  function tick() {
    clearTimeout(timer);
    if (!session || !editor.open || document.hidden) return;
    const play = get('workshopPlay'), available = sameTrack();
    play.disabled = !available;
    const length = available ? MusicSpace.duration() : 0;
    const label = state.playbackWanted ? '暂停' : '播放';
    if (play.title !== label) {
      play.title = label;
      play.setAttribute('aria-label', label);
    }
    position.reconcile();
    if (!position.dragging) {
      const time = available ? MusicSpace.clock() : 0;
      setClock(time);
      if (session.doc.sync && !decision.open) previewLine(available ? time : -1);
      const fraction = length > 0 ? Math.min(1, Math.max(0, time / length)) : 0;
      const value = String(Math.round(fraction * Number(seek.max)));
      if (seek.value !== value || !seek.style.getPropertyValue('--through')) {
        seek.value = value;
        seek.style.setProperty('--through', fraction * 100 + '%');
      }
    }
    const end = length ? format(length, true) : '--:--';
    if (get('workshopLength').textContent !== end) get('workshopLength').textContent = end;
    seek.disabled = get('workshopReplay').disabled = !(length > 0);
    timer = setTimeout(tick, state.playbackWanted && !decision.open ? 50 : 240);
  }
  function jump(time) {
    if (!sameTrack() || decision.open) return;
    if (!MusicSpace.seek(time)) message('音频准备好后才可以定位。');
    else resumePreview();
    tick();
  }
  const position = SeekControl.attach(seek, {
    read: () => sameTrack() && !decision.open
      ? { duration: MusicSpace.duration(), selection: session } : null,
    preview: setClock, commit: jump, refresh: tick
  });
  function focusCue() {
    // An extra Space after the final cue must never activate Save.
    if (session?.doc.sync) focus(stampButton.disabled ? list : stampButton);
  }
  get('workshopPlay').onclick = event => {
    if (!sameTrack()) return;
    if (!state.playbackWanted) resumePreview();
    void runTransportControl('play');
    tick();
    if (event.detail) focusCue();
  };
  get('workshopReplay').onclick = event => {
    if (!sameTrack()) return;
    jump(Math.max(0, MusicSpace.clock() - 3));
    if (event.detail) focusCue();
  };
  seek.addEventListener('pointerup', () => { if (editor.open) focusCue(); });
  document.addEventListener('visibilitychange', tick);

  function remember() {
    const doc = session.doc;
    doc.text = input.value;
    if (doc.sync) doc.top = list.scrollTop;
    else Object.assign(doc, {
      start: input.selectionStart, end: input.selectionEnd,
      direction: input.selectionDirection, scroll: input.scrollTop
    });
    return doc;
  }
  function restoreView(node) {
    const doc = session.doc;
    if (!doc.sync) {
      input.setSelectionRange(doc.start, doc.end, doc.direction);
      input.scrollTop = doc.scroll;
    } else list.scrollTop = doc.top;
    if (node?.isConnected && !node.disabled && editor.contains(node)) focus(node);
    else if (doc.sync) focusCue();
    else focus(input);
  }
  function updateCount() {
    const text = input.value;
    const count = Core.split(text).length;
    const timed = Core.hasTiming(text);
    const resume = session.doc.lines.length && text === session.doc.parsedText ? session.doc.format : '';
    get('workshopCount').textContent = count + ' 行';
    get('lyricEditorPlain').textContent = resume === 'plain' ? '继续打点' : '逐句打点';
    get('lyricEditorParse').textContent = resume === 'timed' ? '继续校对' : '解析时间轴';
    get('lyricEditorPlain').disabled = !count;
    get('lyricEditorParse').disabled = !timed;
    get('lyricEditorInput').toggleAttribute('data-timed', timed);
  }
  function lineElement(line, index) {
    const row = document.createElement('div');
    row.className = 'lyric-editor-line';
    row.dataset.index = index;
    const time = document.createElement('button'), text = document.createElement('button');
    time.type = text.type = 'button';
    time.className = 'time';
    // A wrapped cue may be taller than the viewport. Keep its clock within that row.
    Object.assign(time.style, { position: 'sticky', top: '0', alignSelf: 'start' });
    text.className = 'cue';
    text.textContent = line.text;
    time.tabIndex = text.tabIndex = -1;
    row.append(time, text);
    return row;
  }
  function refreshRow(index) {
    const row = list.children[index];
    if (!row) return;
    const doc = session.doc, line = doc.lines[index];
    const current = doc.cursor === index;
    const [time, cue] = row.children;
    const clock = Number.isFinite(line.t) ? format(line.t) : '--:--.-';
    if (time.textContent !== clock) time.textContent = clock;
    time.disabled = !Number.isFinite(line.t);
    time.setAttribute('aria-label', time.disabled ? '尚未打点' : '回听 ' + clock);
    row.classList.toggle('cursor', current);
    cue.setAttribute('aria-pressed', String(current));
    cue.setAttribute('aria-label', '第 ' + (index + 1) + ' 句 ' + line.text);
    time.tabIndex = cue.tabIndex = current || doc.cursor === doc.lines.length && index === doc.cursor - 1 ? 0 : -1;
  }
  function reveal(index = selected) {
    const row = list.children[index];
    if (!row) return;
    session.anchor = index;
    const box = list.getBoundingClientRect(), rect = row.getBoundingClientRect();
    if (rect.top <= box.top && rect.bottom >= box.bottom) return;
    if (rect.top < box.top || rect.bottom > box.bottom - 4) {
      list.scrollTop += rect.top - box.top - Math.max(0, Math.min(70, (box.height - rect.height) * .4));
    }
  }
  // The playback indicator follows the clock, independently of the next cue
  // to edit. Rebuild the sorted index on edits, never on the 50 ms tick.
  function previewLine(time, force = false) {
    const { timeline, sounding } = session;
    const index = timeline[ListeningEngine.indexAt(timeline, time)]?.index;
    const row = list.children[index];
    if (row !== sounding) {
      if (sounding) {
        sounding.removeAttribute('aria-current');
        sounding.firstElementChild.style.textDecoration = '';
        sounding.firstElementChild.style.backgroundColor = '';
      }
      if (row) {
        row.setAttribute('aria-current', 'time');
        row.firstElementChild.style.textDecoration = 'underline 2px';
        row.firstElementChild.style.backgroundColor = 'var(--aux-hover)';
      }
      session.sounding = row;
    }
    if (row && session.follow && (row !== sounding || force)) reveal(index);
  }
  function resumePreview() {
    if (!session.doc.sync || session.doc.format !== 'timed') return;
    session.follow = true;
    previewLine(MusicSpace.clock(), true);
  }
  function pausePreview() {
    if (!session) return;
    session.follow = false;
    session.anchor = null;
  }
  list.tabIndex = -1;
  list.addEventListener('focusin', event => { if (event.target !== list) pausePreview(); });
  list.addEventListener('wheel', pausePreview, { passive: true });
  list.addEventListener('pointerdown', pausePreview);
  window.addEventListener('resize', () => {
    if (!session || decision.open || position.dragging) return;
    // Reflow can move a distant cue by thousands of pixels at high zoom.
    const active = document.activeElement;
    const index = active.closest('.lyric-editor-line')?.dataset.index ?? session.anchor;
    if (session.doc.sync && index != null) reveal(index);
    revealControl(active);
  });
  function refresh(modified, full = false) {
    const doc = session.doc;
    if (full) {
      list.replaceChildren(...doc.lines.map(lineElement));
      doc.lines.forEach((_, index) => refreshRow(index));
    } else {
      for (const index of new Set([modified, selected, doc.cursor])) {
        if (index != null) refreshRow(index);
      }
    }
    selected = Math.min(doc.cursor, doc.lines.length - 1);
    if (full || modified != null) {
      session.timeline = doc.lines.map(({ t }, index) => ({ t, index }))
        .filter(entry => Number.isFinite(entry.t)).sort((a, b) => a.t - b.t);
      previewLine(sameTrack() ? MusicSpace.clock() : -1);
    }
    get('lyricEditorUndoStamp').disabled = !doc.undo.length;
    stampButton.disabled = doc.cursor >= doc.lines.length;
    const target = '第 ' + (doc.cursor + 1) + ' 句';
    stampButton.firstChild.textContent = stampButton.disabled ? '打点 ' : '打点' + target + ' ';
    stampButton.title = stampButton.disabled ? '已完成打点' : '为' + target + '打点 · 空格';
    const { marked, pending, skipped } = Core.summary(doc);
    saveButton.disabled = !marked;
    get('lyricEditorStatus').textContent = (pending ? '已打点 ' + marked + ' / ' + doc.lines.length + ' 句'
      : '已打点 ' + marked + ' 句') + (skipped ? ' · 跳过 ' + skipped + ' 行' : '');
    if (!full) reveal();
  }
  function pane(sync, animate = true) {
    pausePreview();
    session.doc.sync = sync;
    get('lyricEditorInput').hidden = sync;
    get('lyricEditorSync').hidden = !sync;
    message();
    if (sync) refresh(null, true);
    else updateCount();
    restoreView();
    if (sync && !session.doc.top) reveal();
    if (animate) window.UiMotion?.content(get(sync ? 'lyricEditorSync' : 'lyricEditorInput'), sync ? 1 : -1);
  }
  function compile(format) {
    const doc = remember();
    const result = Core.compile(doc, format);
    if (result.error) return message(result.error);
    const apply = () => {
      if (result.next) Object.assign(doc, result.next);
      pane(true);
      if (result.next && sameTrack()) resumePreview();
    };
    if (result.replaceMarks) {
      confirmAction('重新生成时间轴？', '这会替换刚才手动打点的时间。返回编辑后可保留原来的打点。', '重新生成', apply);
    } else apply();
  }
  function editCue(action) {
    if (!session?.doc.sync || decision.open || session.saving || position.dragging) return;
    if (action === Core.mark && !sameTrack()) return message('歌曲已切换，请返回原曲后打点。');
    const index = action(session.doc, action === Core.mark ? MusicSpace.clock() : undefined);
    if (index == null) return;
    pausePreview();
    message();
    refresh(index);
    focusCue();
  }
  function selectLine(index, replay) {
    const doc = session.doc;
    const line = doc.lines[index];
    if (!line) return;
    pausePreview();
    doc.cursor = index;
    refresh();
    if (replay) jump(line.t);
  }
  list.onclick = event => {
    const target = event.target.closest('.cue,.time');
    if (!target) return;
    const replay = target.classList.contains('time');
    selectLine(Number(target.parentElement.dataset.index), replay);
    if (event.detail || !replay) focusCue();
  };
  get('lyricEditorParse').onclick = () => compile('timed');
  get('lyricEditorPlain').onclick = () => compile('plain');
  get('lyricEditorBackInput').onclick = () => { remember(); pane(false); };
  stampButton.onclick = () => editCue(Core.mark);
  get('lyricEditorUndoStamp').onclick = () => editCue(Core.undo);
  input.oninput = () => { message(); updateCount(); };

  function confirmAction(title, warning, label, yes, discard = null, cancel = null) {
    if (decision.open) return;
    position.cancel();
    remember();
    const previous = document.activeElement;
    answer = { previous, yes, discard, cancel };
    get('draftSong').textContent = session.track.title;
    get('draftTitle').textContent = title;
    get('draftWarning').textContent = warning;
    get('draftDiscard').hidden = !discard;
    get('draftSave').textContent = label;
    decision.showModal();
    focus(get('draftContinue'));
  }
  function choose(key) {
    if (!answer) return;
    const { previous, [key]: action } = answer;
    const closeDecision = () => {
      answer = null;
      decision.close();
      restoreView(previous);
    };
    if (key === 'cancel') {
      closeDecision();
      action?.();
    } else if (action) {
      // A failed synchronous draft write keeps the decision and its pending
      // navigation intact. Closing the prompt is part of a successful choice.
      if (session.leaving) {
        try {
          if (key === 'yes') localStorage.setItem(session.key, JSON.stringify(session.doc));
          else if (session.restored) localStorage.removeItem(session.key);
        } catch {
          get('draftWarning').textContent = key === 'yes' ? '无法保存到本机。检查可用空间，或继续编辑。' : '本机草稿无法删除，请继续编辑。';
          return;
        }
      }
      closeDecision();
      action();
    }
  }
  get('draftSave').onclick = () => choose('yes');
  get('draftContinue').onclick = () => choose('cancel');
  get('draftDiscard').onclick = () => choose('discard');
  decision.oncancel = event => { event.preventDefault(); choose('cancel'); };

  function deferSwitch(after, cancel) {
    if (!session) return false;
    if (session.saving || decision.open) { cancel?.(); return true; }
    if (Core.signature(remember()) === session.baseline) { close(); return false; }
    session.leaving = true;
    const complete = saved => {
      close();
      if (saved) toast('本曲草稿已保存在本机');
      after?.();
    };
    confirmAction('离开前保存歌词草稿？', '草稿保留原文、未打点的行和当前进度，正式歌词保持不变。' +
      (session.restored ? '丢弃也会删除已恢复的本曲草稿。' : ''), '保存草稿',
      () => complete(true), () => complete(false), () => { session.leaving = false; cancel?.(); });
    return true;
  }
  function approveQuit() {
    return new Promise(resolve => {
      if (!deferSwitch(() => resolve(true), () => resolve(false))) resolve(true);
    });
  }
  function requestExit() { deferSwitch(); }
  async function commit() {
    if (!session || session.saving) return;
    const active = session;
    const lrc = LyricEditorCore.serializeLrc(active.doc.lines, { precise: true });
    if (!lrc) return message('还没有可保存的时间轴。');
    active.saving = true;
    editor.setAttribute('aria-busy', 'true');
    get('lyricEditorSync').inert = true;
    message('正在保存到本机…');
    try {
      const saved = await window.ripple.cacheSet('offline', 'manual-lyric:' + active.track.id, {
        lrc, source: 'manual', savedAt: Date.now()
      });
      if (session !== active) return;
      if (saved !== true) return message('本机曲库正忙，歌词未保存。请稍后重试。');
      let notice = '歌词已保存到本机';
      try { localStorage.removeItem(active.key); }
      catch { notice += '，旧草稿未能删除'; }
      close();
      toast(notice);
      if (state.tracks[state.current]?.id === active.track.id) void loadTrackLyrics(active.track);
    } catch {
      if (session === active) message('歌词未保存。请检查内容大小和磁盘空间，然后重试。');
    } finally {
      active.saving = false;
      editor.removeAttribute('aria-busy');
      get('lyricEditorSync').inert = false;
      if (active === session) focus(saveButton);
    }
  }
  saveButton.onclick = () => {
    const { pending, skipped, marked } = Core.summary(session.doc);
    if (!pending && !skipped) return void commit();
    const omitted = [pending && pending + ' 句未打点', skipped && skipped + ' 行未解析'].filter(Boolean).join('，');
    confirmAction('只保存已打点的 ' + marked + ' 句？', omitted +
      '。这些内容不会写入正式歌词，保存后本曲的草稿也会清除。', '仅保存已打点的句子', commit);
  };
  function open() {
    if (session) return;
    const track = state.tracks[state.current];
    if (!track) return toast('先选择一首歌');
    if (!track.path) return toast('歌词工坊目前只支持本地歌曲');
    const key = Core.key(track.id);
    let draft, invalid = false;
    try {
      const raw = localStorage.getItem(key);
      if (raw) { draft = Core.restore(JSON.parse(raw)); invalid = !draft; }
    } catch { invalid = true; }
    const text = LyricEditorCore.serializeLrc(state.lyrics, { precise: true }) || state.lyrics.map(l => l.text).join('\n');
    const doc = draft || Core.restore({ text, lines: [] });
    session = { doc, key, track, restored: !!draft, previous: document.activeElement, baseline: Core.signature(doc) };
    void window.ripple.workshopActive(true);
    input.value = doc.text;
    get('workshopSong').textContent = [track.title, track.artist].filter(Boolean).join(' · ');
    get('workshopSaved').hidden = !draft;
    editor.hidden = false;
    editor.showModal();
    pane(doc.sync, false);
    if (invalid) message('无法读取本曲草稿，已显示当前歌词。');
    tick();
  }
  function close() {
    const previous = session.previous;
    session = null;
    void window.ripple.workshopActive(false);
    position.cancel();
    clearTimeout(timer);
    editor.close();
    editor.hidden = true;
    selected = -1;
    list.replaceChildren();
    input.value = '';
    get('workshopSong').textContent = get('draftSong').textContent = '';
    if (previous?.isConnected && previous.getClientRects().length) focus(previous);
  }
  editor.oncancel = event => { event.preventDefault(); requestExit(); };
  editor.onclick = event => {
    if (event.target !== editor) return;
    const r = editor.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) requestExit();
  };
  // Capture before the range input's own Escape handler clears its drag.
  editor.addEventListener('keydown', event => {
    if (event.key === 'Escape' && position.dragging) {
      event.preventDefault();
      position.cancel();
    }
  }, true);
  editor.onkeydown = event => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey) return;
    if (!session?.doc.sync || session.saving || decision.open) return;
    if (event.ctrlKey || event.metaKey) {
      if (event.code === 'KeyZ' || event.code === 'KeyY' && !event.shiftKey) {
        event.preventDefault();
        editCue(event.shiftKey || event.code === 'KeyY' ? Core.redo : Core.undo);
      }
      return;
    }
    if (event.target === seek) return;
    if (event.key === 'PageDown' || event.key === 'PageUp') pausePreview();
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const { cursor, lines } = session.doc;
      const destination = event.key === 'Home' ? 0 : event.key === 'End' ? lines.length - 1
        : cursor + (event.key === 'ArrowDown' ? 1 : -1);
      selectLine(Math.max(0, Math.min(lines.length - 1, destination)));
      focus(list.children[session.doc.cursor].querySelector('.cue'));
    }
    if (event.code === 'Space' && (!event.target.closest('button') || event.target === stampButton || event.target.matches('.cue'))) {
      event.preventDefault();
      if (!event.repeat) editCue(Core.mark);
    }
  };
  get('lyricEditorUndoStamp').title = '撤销打点 · Ctrl+Z，重做 · Ctrl+Y 或 Ctrl+Shift+Z';
  get('lyricEditorOpen').onclick = open;
  get('lyricEditorClose').onclick = requestExit;
  window.LyricWorkshop = { open, deferSwitch, approveQuit };
})();

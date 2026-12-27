(function (root) {
  'use strict';
  const KEY = 'ripple-segment-bookmarks', LIMIT = 2000, PER_TRACK = 100;
  const validId = v => typeof v === 'string' && v.length > 0 && v.length <= 2048;
  // Two decimal times exactly 0.5 s apart may subtract to 0.49999999999999994.
  // Keep B (possibly the end of the file) fixed and fit A to the loop controller.
  function segmentStart(a, b) {
    if (!Number.isFinite(a) || !Number.isFinite(b) || b < .5) return null;
    if (b - a >= .5) return a;
    return .5 - (b - a) <= Number.EPSILON * Math.max(1,b) ? b - .5 : null;
  }
  function normalize(record) {
    if (!record || !validId(record.id) || !validId(record.trackId)
      || !Number.isFinite(record.startSeconds) || record.startSeconds < 0 || record.startSeconds > 604800
      || !Number.isFinite(record.createdAt) || record.createdAt < 0) return null;
    const startSeconds = record.endSeconds == null ? record.startSeconds : segmentStart(record.startSeconds,record.endSeconds);
    if (startSeconds == null || record.endSeconds > 604800) return null;
    return { id: record.id, trackId: record.trackId,
      contentFingerprint: /^[a-f0-9]{64}$/i.test(record.contentFingerprint || '') ? record.contentFingerprint : '',
      label: typeof record.label === 'string' ? record.label.trim().slice(0,80) || '音乐片段' : '音乐片段',
      startSeconds, ...(record.endSeconds != null ? { endSeconds: record.endSeconds } : {}), createdAt: record.createdAt };
  }
  function read(raw) {
    const rows = raw?.schemaVersion === 1 && Array.isArray(raw.entries) ? raw.entries : [];
    const ids = new Set(), counts = new Map(), result = [];
    for (const row of rows.slice(0,LIMIT * 2)) {
      const entry = normalize(row);
      if (!entry || ids.has(entry.id) || (counts.get(entry.trackId) || 0) >= PER_TRACK) continue;
      ids.add(entry.id); counts.set(entry.trackId,(counts.get(entry.trackId) || 0)+1); result.push(entry);
      if (result.length >= LIMIT) break;
    }
    return result;
  }
  function belongs(entry, track) {
    return !!track && (entry.trackId === track.id && (!entry.contentFingerprint || !track.contentFingerprint || entry.contentFingerprint === track.contentFingerprint)
      || !!entry.contentFingerprint && entry.contentFingerprint === track.contentFingerprint);
  }
  function shiftedTime(seconds, offsetMs) {
    // Apply calibration in the original millisecond unit for timed lyrics.
    const ms = Math.round(seconds * 1000);
    return ms / 1000 === seconds ? (ms + offsetMs) / 1000 : seconds + offsetMs / 1000;
  }
  function lyricRange(lines, index, offsetMs, duration) {
    const cue = lines?.[index]?.t;
    if (!Number.isFinite(cue) || !Number.isFinite(offsetMs) || !Number.isFinite(duration) || duration <= 0) return null;
    let next = index + 1;
    while (next < lines.length && lines[next]?.t === cue) next++;
    if (next < lines.length && !Number.isFinite(lines[next]?.t)) return null;
    const endSeconds = next < lines.length ? Math.min(duration,shiftedTime(lines[next].t,offsetMs)) : duration;
    const startSeconds = segmentStart(Math.max(0,shiftedTime(cue,offsetMs)),endSeconds);
    return startSeconds == null ? null : { startSeconds,endSeconds };
  }
  function markers(entries, duration, width) {
    if (!Number.isFinite(duration) || duration <= 0) return [];
    const result = [], gap = 8 / Math.max(40,width);
    for (const e of entries.filter(e => e.startSeconds <= duration).slice().sort((a,b)=>a.startSeconds-b.startSeconds)) {
      const position = e.startSeconds/duration, last = result.at(-1);
      if (last && position - last.position < gap) last.entries.push(e);
      else result.push({ position, entries:[e] });
    }
    return result;
  }
  const core = { normalize, read, belongs, lyricRange, markers, LIMIT, PER_TRACK };
  if (typeof module === 'object' && module.exports) { module.exports = core; return; }
  let entries = [], ready = false, editorIdentity = null, returnFocus = null, returnScroll = 0;
  const track = () => state.tracks[state.current];
  const identity = () => ({ id:track()?.id, fingerprint:track()?.contentFingerprint, generation:state.trackSelectionGeneration });
  const same = token => !!token && !!track() && !track().live && token.id === track().id
    && token.generation === state.trackSelectionGeneration && token.fingerprint === track().contentFingerprint;
  const list = () => entries.filter(e => belongs(e,track()));
  function persist(next) {
    try { localStorage.setItem(KEY, JSON.stringify({ schemaVersion:1, entries:next })); entries = next; render(); window.PlaybackTimeline?.contentChanged(); return true; }
    catch { toast('书签未能保存，请释放存储空间后重试'); return false; }
  }
  function add(raw) {
    const current = track(); if (!raw || !current || current.live) return false;
    if (entries.length >= LIMIT || list().length >= PER_TRACK) { toast('书签已达上限，请先删除不再需要的片段'); return false; }
    const duration = MusicSpace.duration();
    if (!Number.isFinite(duration) || duration <= 0) { toast('等待歌曲时长载入后再试。'); return false; }
    const entry = normalize({ id:crypto.randomUUID(), trackId:current.id, contentFingerprint:current.contentFingerprint,
      label:raw.label || state.lyrics[Math.max(0,state.lyricIndex)]?.text || '音乐片段', createdAt:Date.now(),
      startSeconds:raw.startSeconds, endSeconds:raw.endSeconds });
    if (!entry || entry.startSeconds > duration || entry.endSeconds > duration) {
      toast('片段须在歌曲时长内，范围至少 0.5 秒'); return false;
    }
    if (!persist([...entries,entry])) return false;
    toast('已保存片段书签，重启后仍可使用'); return entry;
  }
  function play(entry, range = false) {
    const token = identity();
    if (!entry || !belongs(entry,track()) || !same(token)) return false;
    const duration = MusicSpace.duration();
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(entry.startSeconds)
      || entry.startSeconds < 0 || entry.startSeconds > duration || !ListeningTools.canSeek(entry.startSeconds)) {
      toast('此音源暂时不能跳转，书签已保留'); return false;
    }
    const segment = range && entry.endSeconds != null;
    if (segment && !ListeningTools.setSegment(entry.startSeconds,entry.endSeconds,token.id)) return false;
    if (!same(token)) return false;
    try {
      // The controller jumps only from outside the range. Explicit replay also
      // starts at A when the user has paused or is listening inside the range.
      if (!segment || (ListeningTools.status().pendingSeek == null && MusicSpace.clock() !== entry.startSeconds)) {
        audio.currentTime = entry.startSeconds;
      }
    } catch {
      if (segment) ListeningTools.pauseLoop();
      toast('此音源暂时不能跳转，书签已保留'); return false;
    }
    if (!segment) ListeningTools.clear();
    // No delayed seek is registered. The playback engine owns source loading;
    // its pending work already uses the selection generation.
    if (range && same(token)) { setPlaybackIntent(true); void playAudio(); }
    return true;
  }
  function closeEditor(focus = true) {
    const editor = $('#bookmarkEditor'); if (!editor || !editorIdentity) return;
    editor.hidden = true; $('#bookmarkListSection').hidden = !!track()?.live;
    $('#detailTabs').hidden = false; $('.track-detail-hero').inert = false;
    $('#bookmarkError').hidden = true;
    editorIdentity = null;
    $('.track-detail-body').scrollTop = returnScroll;
    if(focus)UiMotion.content($('.track-detail-body'),-1);
    if (focus) (returnFocus?.isConnected ? returnFocus : $$('#bookmarkList [data-bookmark-edit]').find(n=>n.dataset.bookmarkEdit===returnFocus?.dataset.bookmarkEdit) || $('#bookmarkAddPoint')).focus({preventScroll:true});
  }
  function clearValidation(){
    $('#bookmarkError').hidden=true;
    $$('#bookmarkEditor [aria-invalid]').forEach(el=>{
      el.removeAttribute('aria-invalid');el.removeAttribute('aria-errormessage');
    });
  }
  // Keep the form's 0.01 s step, but never quantize untouched audio times.
  const displayTime = seconds => seconds == null ? '' : seconds.toFixed(2);
  const editorTime = (field, original) => field.value === displayTime(original) ? original : field.valueAsNumber;
  function edit(entry, trigger) {
    if (!track() || track().live) return;
    clearValidation();
    returnFocus = trigger; returnScroll = $('.track-detail-body').scrollTop;
    editorIdentity = { ...identity(), entryId:entry?.id || '',
      startSeconds:entry?.startSeconds ?? MusicSpace.clock(), endSeconds:entry?.endSeconds };
    $('#detailTabs').hidden=true;
    $('#bookmarkListSection').hidden=true;
    $('.track-detail-hero').inert=true;
    $('#bookmarkEditor').hidden=false;
    $('#bookmarkError').hidden=true;
    $('#bookmarkLabel').value = entry?.label || state.lyrics[Math.max(0,state.lyricIndex)]?.text || '音乐片段';
    $('#bookmarkStart').value = displayTime(editorIdentity.startSeconds);
    $('#bookmarkEnd').value = displayTime(editorIdentity.endSeconds);
    $('#bookmarkEditorTitle').textContent = entry ? '编辑片段' : '保存当前位置';
    const body=$('.track-detail-body');
    body.scrollTop=0;
    UiMotion.content(body,1);
    $('#bookmarkLabel').value=$('#bookmarkLabel').value.slice(0,80);
    $('#bookmarkLabel').focus({preventScroll:true});$('#bookmarkLabel').select();
  }
  function saveEditor(event) {
    event.preventDefault();
    if (!same(editorIdentity)) { closeEditor(false); return toast('歌曲已改变，请重新选择片段'); }
    const fail=(field,message)=>{
      const box=$('#bookmarkError');
      box.textContent=message;
      box.hidden=false;
      const control=$('#'+field);
      control.setAttribute('aria-invalid','true');
      control.setAttribute('aria-errormessage','bookmarkError');
      control.focus({preventScroll:true});
      box.scrollIntoView({block:'nearest'});
    };
    const label=$('#bookmarkLabel').value.trim();
    const startSeconds=editorTime($('#bookmarkStart'),editorIdentity.startSeconds);
    const end=$('#bookmarkEnd'), endSeconds=end.value?editorTime(end,editorIdentity.endSeconds):undefined;
    if(!label)return fail('bookmarkLabel','请给片段起个名字。');
    if(!Number.isFinite(startSeconds)||startSeconds<0)return fail('bookmarkStart','开始时间应为零或正数。');
    if(end.validity.badInput||endSeconds!=null&&segmentStart(startSeconds,endSeconds)==null)
      return fail('bookmarkEnd','结束比开始至少晚 0.5 秒。保存单点请留空。');
    const duration=MusicSpace.duration();
    if(!Number.isFinite(duration)||duration<=0)return fail('bookmarkStart','等待歌曲时长载入后再试。');
    if(startSeconds>duration||endSeconds>duration){
      return fail(startSeconds>duration?'bookmarkStart':'bookmarkEnd','时间不能超过本曲时长 '+displayTime(duration)+' 秒。');
    }
    const old=entries.find(e=>e.id===editorIdentity.entryId);
    if(editorIdentity.entryId&&!old)return fail('bookmarkLabel','这条书签已经删除，请返回列表。');
    const values={label,startSeconds,endSeconds};
    const updated=old?normalize({...old,...values}):values;
    if(!updated)return fail('bookmarkStart','请检查时间，片段至少 0.5 秒。');
    if (old ? persist(entries.map(e => e.id === old.id ? updated : e)) : add(updated)) {
      closeEditor(); if (old) toast('已更新片段书签');
    }
  }
  function renderMarkers() {
    if (!ready) return;
    const layer = $('#bookmarkMarkers'), input = $('#seek'); layer.replaceChildren();
    if(track()?.live)return;
    for (const group of markers(list(),MusicSpace.duration(),input.clientWidth)) {
      const mark = document.createElement('button'); mark.type = 'button'; mark.style.left = `${group.position*100}%`;
      mark.title = group.entries.length > 1 ? `${group.entries.length} 个片段 · 打开歌曲详情` : `${group.entries[0].label} · ${formatTime(group.entries[0].startSeconds)}`;
      mark.setAttribute('aria-label',mark.title); mark.textContent = group.entries.length > 1 ? '▾' : '·';
      const token = identity(); mark.addEventListener('click',()=>{
        if(!same(token))return;
        if(group.entries.length>1)openTrackDetail('marks');
        else if(play(group.entries[0]))window.ParticleMotes?.ringAt(mark,{life:360,to:2.2,opacity:.6});
      });
      layer.append(mark);
    }
  }
  function render() {
    if (!ready) return;
    const active=$('#bookmarkList').contains(document.activeElement)?document.activeElement:null;
    const activeId=active?.closest('.bookmark-row')?.dataset.key;
    const actionIndex=active?[...active.parentNode.children].indexOf(active):-1;
    const rows = list().sort((a,b)=>a.startSeconds-b.startSeconds), host = $('#bookmarkList'), scroll = host.scrollTop;
    host.replaceChildren(); $('#bookmarkEmpty').hidden = rows.length > 0; $('#bookmarkCount').textContent = `${rows.length} / ${PER_TRACK}`;
    for (const entry of rows) {
      const row=document.createElement('div');row.className='bookmark-row';row.dataset.key=entry.id;
      const name = document.createElement('button'); name.type='button'; name.className='bookmark-jump';
      const label = document.createElement('strong'); label.textContent=entry.label;
      const clock=s=>formatTime(Math.floor(s))+'.'+String(Math.floor(s*100+.00001)%100).padStart(2,'0');
      const time=document.createElement('small');
      time.textContent=clock(entry.startSeconds)+(entry.endSeconds!=null?' — '+clock(entry.endSeconds):' · 单点');
      name.append(label,time); const token=identity(); name.addEventListener('click',()=>same(token)&&play(entry));
      const loop=document.createElement('button');loop.type='button';loop.textContent=entry.endSeconds!=null?'播放片段':'从此播放';
      loop.addEventListener('click',()=>same(token)&&play(entry,true));
      const change=document.createElement('button');change.type='button';change.textContent='编辑';change.dataset.bookmarkEdit=entry.id;change.addEventListener('click',()=>same(token)&&edit(entry,change));
      const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label',`删除书签 ${entry.label}`);
      remove.addEventListener('click',()=>{if(!same(token))return;const index=entries.indexOf(entry);if(!persist(entries.filter(e=>e.id!==entry.id)))return;
        toast('已删除片段书签',{owner:'bookmark',actionLabel:'撤销',action:()=>{if(entries.length>=LIMIT||entries.some(e=>e.id===entry.id))return;const next=entries.slice();next.splice(Math.min(index,next.length),0,entry);persist(next);}});
        const nextRow=$$('#bookmarkList .bookmark-row')[Math.min(rows.indexOf(entry),rows.length-2)];
        (nextRow?.querySelector('[data-bookmark-edit]')||$('#bookmarkAddPoint')).focus({preventScroll:true});});
      row.append(name,loop,change,remove);host.append(row);
      if(activeId===entry.id)row.children[actionIndex]?.focus({preventScroll:true});
    }
    host.scrollTop=scroll;renderMarkers();
  }
  function lyricAction(action, index, row) {
    const line = state.lyrics[index];
    if (!Number.isFinite(line?.t)) return false;
    if (action === 'save') {
      const range = lyricRange(state.lyrics, index, ListeningTools.offset(), MusicSpace.duration());
      if (!range) return toast('此歌词段暂无法确定范围，加载后可重试');
      return add({ ...range, label: line.text });
    }
    const startSeconds = Math.max(0, shiftedTime(line.t,ListeningTools.offset()));
    if (action !== 'play' || !play({trackId:track()?.id, startSeconds}, true)) return false;
    window.ParticleMotes?.lyricCue(row?.querySelector('.studio-line'));
    return true;
  }
  function init() {
    if(ready)return;ready=true;entries=read(readJson(KEY,null));
    $('#bookmarkAddPoint').addEventListener('click',event=>edit(null,event.currentTarget));
    $('#bookmarkSaveAB').addEventListener('click',()=>{const status=ListeningTools.status();
      if(status.trackId!==track()?.id||!ListeningTools.validSegment(status.a,status.b,MusicSpace.duration()))return toast('请先在听歌工具中设置 A/B 范围');
      add({startSeconds:status.a,endSeconds:status.b});});
    $('#bookmarkEditor').addEventListener('input',clearValidation);
    $('#bookmarkEditor').addEventListener('submit',saveEditor);$('#bookmarkEditorBack').addEventListener('click',()=>closeEditor());
    $('#bookmarkEditor').addEventListener('keydown',event=>{if(event.key==='Escape'&&!event.isComposing&&event.keyCode!==229){event.preventDefault();event.stopPropagation();closeEditor();}});
    for (const event of ['loadedmetadata','durationchange','emptied']) audio.addEventListener(event,renderMarkers);
    window.addEventListener('resize',renderMarkers);render();
  }
  root.SegmentBookmarks={init,add,play,lyricAction,render,list,selected:()=>{
      const wasEditing=!!editorIdentity;
      closeEditor(false);render();
      if(wasEditing&&$('#trackDetailOverlay').classList.contains('show')){
        $('#trackDetailClose').focus({preventScroll:true});
        toast('已切歌，刚才的编辑没有写入其他歌曲');
      }
    },closeEditor,renderMarkers,
    editorOpen:()=>!!editorIdentity,inspect:()=>({schemaVersion:1,count:entries.length,entries:entries.slice(),editorIdentity}),...core};
})(typeof window === 'object' ? window : globalThis);

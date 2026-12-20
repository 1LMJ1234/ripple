(() => {
  'use strict';
  const getStored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } };
  let ready = false, cachedSettings = getStored('ripple-playback-settings', {});
  let matchGeneration = 0, matchingId = '', candidates = [], snapshotTimer = 0, statsGeneration = 0;
  let previewGeneration = 0, previewOperation = '', activePreview = null;
  let plannedNext = null;
  const current = () => state.tracks[state.current];
  function playbackSettings() {
    return { gapless: $('#gaplessEnabled')?.checked || false, normalization: $('#normalizationEnabled')?.checked || false,
      crossfadeSeconds: Math.max(0, Math.min(12, Number($('#crossfadeSeconds')?.value) || 0)) };
  }
  function configurePlayback() {
    cachedSettings = playbackSettings();
    try { localStorage.setItem('ripple-playback-settings', JSON.stringify(cachedSettings)); }
    catch { return toast('声音设置未能保存'); }
    ensureAudioAnalysis(); state.playbackEngine?.configure(cachedSettings); sync(); saveSnapshot();
  }
  const queueTrackId = (slot) => typeof slot === 'string' ? slot : slot?.trackId || '';
  function nextTrack() {
    if (state.playQueue.length) {
      const tracksById = new Map(state.tracks.map(track => [track.id, track]));
      for (const slot of state.playQueue) {
        const track = tracksById.get(queueTrackId(slot));
        if (track) return track;
      }
    }
    if (state.radioActive) return localRadioRows(state.radioStyle).find(row => row.track.id !== current()?.id && !state.radioSessionPlayed.has(row.track.id))?.track || null;
    if (state.playMode === 'one') return current() || null;
    if (state.playMode === 'sequence' && state.current >= state.tracks.length - 1) return null;
    if (state.playMode === 'shuffle') {
      if (plannedNext?.current === current()?.id && state.tracks.some(track => track.id === plannedNext.next)) return state.tracks.find(track => track.id === plannedNext.next);
      const others = state.tracks.filter(track => track.id !== current()?.id);
      const choice = others[Math.floor(Math.random() * others.length)]; plannedNext = { current: current()?.id, next: choice?.id };
      return choice || null;
    }
    return state.tracks[(state.current + 1) % Math.max(1, state.tracks.length)] || null;
  }
  function commitTrack(song, transition) {
    const index = state.tracks.findIndex(track => track.id === song.id);
    if (index < 0 || state.tracks[index].sourceUnavailable) return false;
    const removeAt = state.playQueue.findIndex((slot) => queueTrackId(slot) === song.id);
    const queueEntryId = state.playQueue[removeAt]?.queueEntryId;
    if (removeAt >= 0) {
      state.playQueue = state.playQueue.filter((_, at) => at !== removeAt);
      persistPlayQueue(false, song.id);
    }
    if (state.radioActive) state.radioSessionPlayed.add(song.id);
    window.ExperienceTools.ended();
    selectTrack(index, true, { playbackTransition: transition, preserveRadio: true, queueEntryId }); return true;
  }
  function attach(source) {
    state.playbackEngine = window.PlaybackEngine.attach({ audio, context: state.audioContext, source, inputNode: state.fxBusIn,
      getTrack: current, getNextTrack: nextTrack, commitTrack,
      canAdvance: () => !window.ListeningTools.status().enabled && state.sleep?.mode !== 'end' && state.playbackWanted,
      getEqHeadroomDb: () => window.SoundLab.headroom(),
      onStatus: status => {
        if (!ready) return;
        $('#transitionMode').textContent = status.message || '普通播放';
        const modes = { off:'已关闭', ReplayGain:'使用 ReplayGain', measured:'使用本机测量', analyzing:'后台测量中', unavailable:'暂无测量，保持原增益' };
        $('#normalizationStatus').textContent = `${modes[status.normalization] || status.normalization}${Number.isFinite(status.gainDb) ? ` · ${status.gainDb.toFixed(1)} dB` : ''}`;
      }
    });
    state.playbackEngine.configure(cachedSettings); state.playbackEngine.selected(current());
  }
  function protect(song = current()) {
    if (!song) return;
    void window.ripple.cacheProtect?.({ trackId: song.id, url: song.url, coverUrl: song.coverUrl,
      platform: song.matchPlatform || song.source, songId: song.lyricSongId || song.onlineId }).catch(() => {});
  }
  function selected(options = {}) {
    plannedNext = null;
    if (matchingId && matchingId !== current()?.id) closeMatching();
    state.playbackEngine?.selected(current(), { transition: options.playbackTransition });
    protect(); sync();
  }
  function sync() {
    if (!ready) return;
    const song = current();
    $('#matchCorrect').disabled = !song?.path;
    const managed = window.SourceCatalog?.isAdapter(song?.source);
    $('#offlineAudioSave').disabled = managed || !song?.source || !String(song.url || '').startsWith('stream://');
    $('#offlineAudioSave').title=managed?(song.source==='studio'?'原声已随软件保存在本机':'这个音源仅提供在线播放'):'保存到本机';
    $('#offlineAudioCancel').disabled = managed || !song?.source;
    $('#advancedTrackName').textContent = song?.title || '选择歌曲后可用';
    $('#crossfadeValue').textContent = `${Number($('#crossfadeSeconds').value).toFixed(1)} 秒`;
  }
  async function cacheStats() {
    if (!ready) return;
    const generation = ++statsGeneration;
    const result = await window.ripple.cacheManageStats?.().catch(() => null);
    if (generation !== statsGeneration || !result) return;
    const bytes = n => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MiB` : `${Math.round(n / 1024)} KiB`;
    for (const category of ['audio','covers','lyrics']) {
      const row = result.categories?.[category] || { bytes: 0, files: 0 };
      $(`#managed-${category}`).textContent = `${bytes(row.bytes || 0)} · ${row.files || row.entries || 0} 项`;
    }
    $('#cacheProtection').textContent = `当前使用的 ${result.protectedFiles || 0} 个文件受保护；本地原始歌曲不进入清理范围`;
    return result;
  }
  async function cleanManaged(options = {}) {
    const scope = options.scope || $('#managedCacheScope').value, order = options.order || $('#managedCacheOrder').value;
    $('#managedCacheClean').disabled = true;
    try {
      const result = await window.ripple.cacheManageClean({ scope, order, olderThanDays: options.scope ? 0 : Number($('#managedCacheAge').value) || 0,
        bytes: options.scope ? 1073741824 : Math.min(1073741824, Math.max(1048576, (Number($('#managedCacheMiB').value) || 256) * 1048576)) });
      if (!result.ok) return toast(result.error || '缓存清理失败');
      await cacheStats(); refreshCacheStats(true);
      toast(`已整理 ${result.files || 0} 项缓存，60 秒内可撤销`, result.token ? { actionLabel:'撤销', action:async () => {
        const restored = await window.ripple.cacheUndo(result.token); toast(restored.ok ? `已恢复 ${restored.restored || 0} 项缓存` : restored.error || '撤销失败');
        cacheStats(); refreshCacheStats(true);
      } } : undefined);
    } catch (error) { toast(error.message || '缓存清理失败'); }
    finally { $('#managedCacheClean').disabled = false; }
  }
  async function saveOfflineAudio() {
    const song = current(); if (!song?.source) return;
    const id = song.id;
    $('#offlineAudioSave').disabled = true; $('#offlineDownloadStatus').textContent = '正在保存已取得播放权限的音频…';
    try {
      const result = await window.ripple.cacheAudioSave({ id, url: song.url });
      if (current()?.id !== id) return;
      $('#offlineDownloadStatus').textContent = result.ok ? `已保存 ${(result.bytes / 1048576).toFixed(1)} MiB，可离线恢复` : result.error || '未能保存';
      await cacheStats();
    } catch (error) { if(current()?.id===id) $('#offlineDownloadStatus').textContent = error.message; }
    finally { sync(); }
  }
  function previewStatus(output, status, message) {
    output.hidden = false; output.dataset.previewState = status; output.textContent = message;
  }
  function cancelMatchPreview(clear = false) {
    previewGeneration++;
    const operation = previewOperation; previewOperation = '';
    if (operation) void window.ripple.netTaskCancel?.(operation).catch(() => {});
    if (activePreview) {
      activePreview.button.textContent = '预览歌词';
      if (clear) { activePreview.output.hidden = true; activePreview.output.textContent = ''; delete activePreview.output.dataset.previewState; }
      else if (operation) previewStatus(activePreview.output, 'canceled', '已取消此候选的歌词预览，可重新尝试');
    }
    if (clear) {
      for (const output of $('#matchCandidates').querySelectorAll('.match-lyric-preview')) {
        output.hidden = true; output.textContent = ''; delete output.dataset.previewState;
      }
      for (const button of $('#matchCandidates').querySelectorAll('.match-preview-button')) button.textContent = '预览歌词';
    }
    activePreview = null;
  }
  async function previewMatch(candidate, output, button) {
    if (activePreview?.output === output && previewOperation) { cancelMatchPreview(); return; }
    cancelMatchPreview();
    const song = current(); if (!song || matchingId !== song.id || !output.isConnected || !$('#matchingDialog').open) return;
    const generation = previewGeneration, searchGeneration = matchGeneration;
    const operation = `match-preview-${Date.now()}-${generation}`;
    previewOperation = operation; activePreview = { output, button };
    button.textContent = '取消预览'; previewStatus(output, 'loading', '正在加载此候选的歌词…');
    const stillCurrent = () => generation === previewGeneration && searchGeneration === matchGeneration
      && matchingId === song.id && current()?.id === song.id && output.isConnected && $('#matchingDialog').open;
    try {
      const result = await window.ripple.netLyric({ platform: candidate.platform, id: candidate.id }, { operationId: operation });
      if (!stillCurrent()) return;
      if (result?.canceled || /^(?:ABORTED|CANCELED)$/.test(result?.code || '')) {
        previewStatus(output, 'canceled', '已取消此候选的歌词预览，可重新尝试'); return;
      }
      if (result?.error) {
        const message = String(result.error).slice(0, 240);
        previewStatus(output, /暂无歌词|没有歌词|无歌词/.test(message) ? 'empty' : 'error',
          /暂无歌词|没有歌词|无歌词/.test(message) ? '此候选暂无歌词' : `歌词预览失败，可重试：${message}`); return;
      }
      const lrc = String(result?.lrc || '').slice(0, 100000);
      const timed = parseLrc(lrc).map(line => line.text);
      const lines = timed.length ? timed : lrc.split(/\r?\n/).map(line => line.replace(/\[(?:\d{1,2}:\d{2}(?:[.:]\d{1,3})?|(?:ti|ar|al|by|offset|re|ve):[^\]]*)\]/gi, '').trim()).filter(Boolean);
      if (result?.pure || (lines.length === 1 && /^纯音乐(?:[，,。\s]*请欣赏)?[。.!！\s]*$/.test(lines[0]))) {
        previewStatus(output, 'pure', '此候选标记为纯音乐，无演唱歌词'); return;
      }
      if (!lines.length) { previewStatus(output, 'empty', '此候选暂无歌词'); return; }
      previewStatus(output, 'ready', `候选歌词预览（不改变当前歌词）\n${lines.slice(0, 8).map(line => line.slice(0, 240)).join('\n')}${lines.length > 8 ? '\n…仅展示前 8 行' : ''}`);
    } catch (error) {
      if (stillCurrent()) previewStatus(output, 'error', `歌词预览失败，可重试：${String(error.message || '网络请求失败').slice(0, 240)}`);
    } finally {
      if (previewOperation === operation) { previewOperation = ''; button.textContent = '预览歌词'; }
    }
  }
  async function closeMatching() {
    cancelMatchPreview(true);
    const id = matchingId; matchingId = ''; candidates = []; matchGeneration++;
    if (id) void window.ripple.matchCancel?.(id).catch(() => {});
    if ($('#matchingDialog').open) $('#matchingDialog').close();
  }
  async function openMatching() {
    window.UiTransportMenus?.dismiss(false);
    const song = current(); if (!song?.path) return toast('匹配纠错用于本地歌曲');
    cancelMatchPreview(true); matchGeneration++;
    matchingId = song.id; $('#matchQuery').value = `${song.title} ${song.artist || ''}`.trim();
    $('#matchSearch').disabled = false;
    $('#matchingTrack').textContent = `${song.title} · ${song.artist || ''}`;
    $('#matchCandidates').replaceChildren(); $('#matchCenterStatus').textContent = '搜索官方公开候选，或保留已有结果离线使用';
    $('#matchingDialog').showModal(); $('#matchQuery').focus();
    const confirmed = await window.ripple.matchGet(song.id).catch(() => null);
    if (matchingId !== song.id) return;
    if (confirmed) $('#matchCenterStatus').textContent = confirmed.pure ? '当前人工确认：纯音乐' : `当前人工确认：${confirmed.title} · ${confirmed.artist}；离线可用`;
  }
  async function searchMatches() {
    const song = current(); if (!song || matchingId !== song.id) return;
    cancelMatchPreview(true); candidates = []; $('#matchCandidates').replaceChildren();
    const generation = ++matchGeneration;
    $('#matchSearch').disabled = true; $('#matchCenterStatus').textContent = '正在查询候选…';
    try {
      const result = await window.ripple.matchCandidates({ id:song.id, title:song.title, artist:song.artist, query:$('#matchQuery').value.trim().slice(0,160) });
      if (generation !== matchGeneration || current()?.id !== song.id) return;
      candidates = result.candidates || [];
      $('#matchCandidates').replaceChildren();
      for (const candidate of candidates) {
        const row=document.createElement('article'); row.className='match-candidate'; row.dataset.songId=candidate.id;
        const image=document.createElement('img'); image.alt=''; image.loading='lazy';
        if (/^https?:\/\//.test(candidate.coverUrl || '')) image.src=candidate.coverUrl;
        const text=document.createElement('div'), title=document.createElement('strong'), detail=document.createElement('small');
        title.textContent=candidate.title; detail.textContent=[candidate.artist,candidate.album,formatTime(Number(candidate.duration)||0),candidate.version,PLATFORM_LABELS[candidate.platform]].filter(Boolean).join(' · ');
        text.append(title,detail);
        const actions=document.createElement('div'); actions.className='match-candidate-actions';
        const preview=document.createElement('button'); preview.className='secondary-button subtle match-preview-button'; preview.type='button'; preview.textContent='预览歌词';
        const output=document.createElement('pre'); output.className='match-lyric-preview'; output.hidden=true; output.setAttribute('aria-live','polite');
        preview.addEventListener('click',()=>previewMatch(candidate,output,preview));
        const choose=document.createElement('button'); choose.className='secondary-button subtle match-confirm-button'; choose.type='button'; choose.textContent='确认使用';
        choose.addEventListener('click',()=>confirmMatch(candidate)); actions.append(preview,choose); row.append(image,text,actions,output); $('#matchCandidates').append(row);
      }
      $('#matchCenterStatus').textContent=candidates.length ? `找到 ${candidates.length} 个候选，确认后优先于自动匹配` : Object.values(result.errors || {}).filter(Boolean).join('；') || '暂无候选；可修改名称重试，已有确认结果仍保留';
    } catch(error) { if(generation===matchGeneration) $('#matchCenterStatus').textContent=error.message||'查询失败，可重试'; }
    finally { if(generation===matchGeneration) $('#matchSearch').disabled=false; }
  }
  async function confirmMatch(candidate, pure=false) {
    const song=current(); if(!song || matchingId!==song.id) return;
    cancelMatchPreview(true);
    const generation=++matchGeneration;
    song.matchRevision = (Number(song.matchRevision) || 0) + 1; state.lyricToken++;
    $('#matchCenterStatus').textContent='正在保存人工确认结果…';
    try {
      const result=await window.ripple.matchSelect({trackId:song.id,platform:candidate?.platform,songId:candidate?.id,pure});
      if(generation!==matchGeneration || current()?.id!==song.id) return;
      if(!result.ok) { $('#matchCenterStatus').textContent=result.error||'确认失败，可重试'; return; }
      applyMatch(song,result.match); state.lyricToken++; await loadTrackLyrics(song); persistLibrary();
      $('#matchCenterStatus').textContent=result.lyricError ? `已保存封面及版本；歌词暂不可用：${result.lyricError}` : '已保存人工确认，离线可用；自动匹配不会覆盖';
      protect(song);
    } catch(error) { if(generation===matchGeneration) $('#matchCenterStatus').textContent=error.message; }
  }
  function applyMatch(song, match) {
    song.userConfirmed=true; song.matchPlatform=match.platform; song.lyricSongId=match.songId;
    if(match.coverUrl) { song.coverUrl=match.coverUrl; song.coverSourceUrl=match.coverSourceUrl; song.coverCacheScope='offline'; song.coverMatchedOnline=true; }
    if(current()?.id===song.id) applyCover(song);
  }
  async function resetMatch() {
    const song=current();if(!song || matchingId!==song.id) return;
    cancelMatchPreview(true);
    song.matchRevision = (Number(song.matchRevision) || 0) + 1; state.lyricToken++;
    const generation = ++matchGeneration; await window.ripple.matchReset(song.id);
    if (generation !== matchGeneration || current()?.id !== song.id) return;
    for(const key of ['userConfirmed','lyricSongId','matchPlatform','lastLocalMatchFailure','lastLocalMatchAttemptAt']) delete song[key];
    await window.ripple.cacheDelete?.('offline',`local-match:${song.id}`);
    state.lyricToken++; persistLibrary(); await loadTrackLyrics(song);
    $('#matchCenterStatus').textContent='已解除人工确认并重新匹配；原始歌曲不受影响';
  }
  function saveSnapshot() {
    clearTimeout(snapshotTimer); snapshotTimer=setTimeout(()=> {
      const data={}; for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith('ripple-') && !SETTINGS_BACKUP_EXCLUDED.test(key) && !/habits|private-listening|current-track/.test(key)) data[key]=localStorage.getItem(key);}
      void window.ripple.settingsSnapshotWrite?.(data).catch(()=>{});
    },1000);
  }
  async function recoverSnapshot() {
    const result = await window.ripple.settingsSnapshotRead?.().catch(() => null);
    const entries = Object.entries(result?.data || {}).filter(([key, value]) => key.startsWith('ripple-')
      && !SETTINGS_BACKUP_EXCLUDED.test(key) && !/habits|private-listening|current-track/.test(key)
      && typeof value === 'string' && value.length <= 1048576);
    if (!entries.length) return toast('还没有可恢复的本机快照；修改设置后会自动创建');
    for (const [key, value] of entries) localStorage.setItem(key, value);
    toast(`已恢复 ${entries.length} 项偏好${result.recovered ? '，使用了有效备份' : ''}，正在重新载入…`);
    setTimeout(() => location.reload(), 650);
  }
  function init() {
    if(ready)return;ready=true;
    $('#gaplessEnabled').checked=cachedSettings.gapless===true;$('#normalizationEnabled').checked=cachedSettings.normalization===true;
    $('#crossfadeSeconds').value=Math.max(0,Math.min(12,Number(cachedSettings.crossfadeSeconds)||0));
    for(const id of ['gaplessEnabled','normalizationEnabled','crossfadeSeconds']) $('#'+id).addEventListener('change',configurePlayback);
    $('#crossfadeSeconds').addEventListener('input',sync);
    $('#matchCorrect').addEventListener('click',openMatching);$('#matchSearch').addEventListener('click',searchMatches);
    $('#matchQuery').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();searchMatches();}});
    $('#matchingClose').addEventListener('click',closeMatching);$('#matchingDialog').addEventListener('cancel',closeMatching);
    $('#matchingDialog').addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      void closeMatching();
    });
    $('#matchingDialog').addEventListener('close',()=>cancelMatchPreview(true));
    window.addEventListener('beforeunload',()=>cancelMatchPreview(true));
    $('#matchPure').addEventListener('click',()=>confirmMatch(null,true));$('#matchReset').addEventListener('click',resetMatch);
    $('#managedCacheClean').addEventListener('click',()=>cleanManaged());$('#managedCacheRefresh').addEventListener('click',cacheStats);
    $('#offlineAudioSave').addEventListener('click',saveOfflineAudio);$('#offlineAudioCancel').addEventListener('click',()=>{const id=current()?.id;if(id)window.ripple.cacheAudioCancel(id);$('#offlineDownloadStatus').textContent='已取消保存，未完成文件不会保留';});
    $('#managedCacheTools').addEventListener('toggle',()=>{if($('#managedCacheTools').open)cacheStats();});
    $('#effectPanel').addEventListener('change',saveSnapshot);sync();
    $('#effectPanel').addEventListener('click',saveSnapshot);
    $('#settingsRecover').addEventListener('click',recoverSnapshot);
  }
  window.AdvancedListening={init,attach,selected,protect,nextTrack,commitTrack,settings:()=>({...cachedSettings}),sync,cacheStats,
    openMatching,closeMatching,applyMatch,saveSnapshot,cleanManaged};
})();

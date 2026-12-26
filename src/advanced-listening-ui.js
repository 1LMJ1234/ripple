(() => {
  'use strict';
  const getStored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } };
  let ready = false, cachedSettings = getStored('ripple-playback-settings', {});
  let snapshotTimer = 0, statsGeneration = 0;
  let plannedNext = null;
  const current = () => state.tracks[state.current];
  function playbackSettings() {
    return { albumFlow:$('#albumFlow').checked, gapless: $('#gaplessEnabled')?.checked || false, normalization: $('#normalizationEnabled')?.checked || false,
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
        if (track && !track.sourceUnavailable) return track;
      }
    }
    if (state.radioActive) return localRadioRows(state.radioStyle).find(row => row.track.id !== current()?.id && !state.radioSessionPlayed.has(row.track.id))?.track || null;
    if (state.playMode === 'one') return current() || null;
    if (state.playMode === 'sequence' && state.current >= state.tracks.length - 1) return null;
    if (state.playMode === 'shuffle') {
      const currentId = current()?.id;
      if (plannedNext && plannedNext.current === currentId) {
        const reserved = state.tracks.find(track => track.id === plannedNext.next);
        if (reserved && !reserved.sourceUnavailable) return reserved;
      }
      const others = state.tracks.filter(track => track.id !== currentId && !track.sourceUnavailable);
      const choice = others[Math.floor(Math.random() * others.length)];
      plannedNext = choice ? {current: currentId, next: choice.id} : null;
      return choice || null;
    }
    return state.tracks[(state.current + 1) % Math.max(1, state.tracks.length)] || null;
  }
  function ordered(a,b) {
    if(!a||!b||state.radioActive||state.current<0)return false;
    // nextTrack gives an explicit queue priority over the library and over
    // shuffle/repeat. Albums, filters and playlists build their own queues.
    // Use that same first playable occurrence even for repeated song IDs.
    const slot=state.playQueue.find(item=>queueTrackId(item)===b.id);
    if(slot)return slot.playNext!==true;
    return state.playMode!=='shuffle'&&state.playMode!=='one'&&state.tracks[state.current+1]?.id===b.id;
  }
  function handoff(song) {
    const loop=window.ListeningTools?.status()?.enabled;
    const blocked=loop?'A/B 循环中':window.ListeningTimer?.reached()?'定时 · 本曲后停':'';
    if(blocked)return blocked;
    const e=state.playbackEngine;
    if(e?.fade?.track?.id===song.id)return '交叠中 · '+e.rate()+'×';
    if(e?.prepared?.track?.id===song.id&&e.prepared.reason)return e.prepared.reason;
    if(e?.status.mode==='ordinary'&&e.status.message.includes('预取失败'))return e.status.message;
    const plan=PlaybackEngine.transitionPlan(current(),song,e?.settings||cachedSettings,{rate:audio.playbackRate||1,
      ordered:ordered(current(),song)});
    if(plan.mode==='fade'&&e?.secondary?.readyState<2)return '交叠待预载';
    return plan.reason;
  }
  function commitTrack(song, transition) {
    if(ListeningTimer.reached()){ListeningTimer.finish();return false;}
    // The engine can reach the transition point before the draft dialog closes.
    // A deferred switch must not consume a slot or adopt a stale audio buffer.
    if(window.LyricWorkshop?.deferSwitch(()=>changeTrack(1,true)))return false;
    const index = state.tracks.findIndex(track => track.id === song.id);
    if (index < 0 || state.tracks[index].sourceUnavailable) return false;
    if(ListeningTimer.completed())return false;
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
      getTrack: current, getNextTrack: nextTrack, commitTrack, isOrdered:ordered,
      canAdvance: () => !window.ListeningTools.status().enabled && !ListeningTimer.reached() && state.playbackWanted && !current()?.live,
      getEqHeadroomDb: () => window.SoundLab.headroom(),
      onStatus: status => {
        if (!ready) return;
        window.QueueDrawer?.refreshNext?.();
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
    window.TrackMatching?.selected();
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
  function applyMatch(song, match) {
    song.userConfirmed=true; song.matchPlatform=match.platform; song.lyricSongId=match.songId;
    if(match.coverUrl) { song.coverUrl=match.coverUrl; song.coverSourceUrl=match.coverSourceUrl; song.coverCacheScope='offline'; song.coverMatchedOnline=true; }
    if(current()?.id===song.id) applyCover(song);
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
    $('#albumFlow').checked=cachedSettings.albumFlow===true;
    $('#gaplessEnabled').checked=cachedSettings.gapless===true;$('#normalizationEnabled').checked=cachedSettings.normalization===true;
    $('#crossfadeSeconds').value=Math.max(0,Math.min(12,Number(cachedSettings.crossfadeSeconds)||0));
    for(const id of ['albumFlow','gaplessEnabled','normalizationEnabled','crossfadeSeconds']) $('#'+id).addEventListener('change',configurePlayback);
    $('#crossfadeSeconds').addEventListener('input',sync);
    TrackMatching.init();
    $('#managedCacheClean').addEventListener('click',()=>cleanManaged());$('#managedCacheRefresh').addEventListener('click',cacheStats);
    $('#offlineAudioSave').addEventListener('click',saveOfflineAudio);$('#offlineAudioCancel').addEventListener('click',()=>{const id=current()?.id;if(id)window.ripple.cacheAudioCancel(id);$('#offlineDownloadStatus').textContent='已取消保存，未完成文件不会保留';});
    $('#managedCacheTools').addEventListener('toggle',()=>{if($('#managedCacheTools').open)cacheStats();});
    $('#effectPanel').addEventListener('change',saveSnapshot);sync();
    $('#effectPanel').addEventListener('click',saveSnapshot);
    $('#settingsRecover').addEventListener('click',recoverSnapshot);
  }
  window.AdvancedListening={init,attach,selected,protect,nextTrack,commitTrack,handoff,settings:()=>({...cachedSettings}),sync,cacheStats,
    openMatching:()=>TrackMatching.open(),closeMatching:()=>TrackMatching.close(),applyMatch,saveSnapshot,cleanManaged};
})();

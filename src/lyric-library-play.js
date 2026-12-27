// A lyric result is not a playback command until the exact recording and
// position have been checked. The silent probe never replaces the player.
(() => {
  'use strict';
  const Core = window.LyricLibraryCore;
  const STREAM_RESERVE_MS = 1000; // Keep the URL valid through the player handoff.
  let pending;
  function cancel() {
    pending?.abort();
    pending = null;
  }
  function probe(url, seconds, signal) {
    const media = new Audio();
    media.muted = true;
    media.preload = 'auto';
    if (url.startsWith('stream://')) media.crossOrigin = 'anonymous';
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish('核对音源超时，请稍后再试'), 12000);
      const abort = () => finish('已取消');
      function finish(error) {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        media.onerror = media.onloadedmetadata = media.oncanplay = media.onseeked = null;
        media.removeAttribute('src');
        media.load();
        if (error) reject(new Error(error));
        else resolve();
      }
      function ready() {
        if (media.readyState >= 3 && !media.seeking && Math.abs(media.currentTime - seconds) < .1) finish();
      }
      signal.addEventListener('abort', abort, { once:true });
      media.onerror = () => finish('文件已移动或音源不可用');
      media.onloadedmetadata = () => {
        if (!Number.isFinite(media.duration) || seconds >= media.duration) return finish('此句超出可播放的时长或试听片段');
        try { media.currentTime = seconds; }
        catch { finish('这个版本暂不支持定位到此句'); }
      };
      media.oncanplay = media.onseeked = ready;
      media.src = url;
    });
  }
  async function prepare(track, signal, valid) {
    if (!track.source) return { url:track.url };
    const download = await ripple.cacheAudioGet(track.id).catch(() => null);
    // An intervening transport command can invalidate the click during cache IPC.
    if (!valid()) return null;
    if (download?.url) return { url:download.url, offlineAudio:true };
    const access = MusicSearch.trackAccess({ ...track, offlineAudio:false });
    if (access?.type === 'login') throw new Error((PLATFORM_LABELS[track.source] || '该平台') + '需登录后才可播放');
    if (access?.type === 'restricted') throw new Error('当前账号没有此版本的播放权限');
    if (!navigator.onLine) throw new Error('当前离线，未在本机找到这首歌的音频');
    if (streamIsFresh(track, STREAM_RESERVE_MS) && !track.offlineAudio) return { url:track.url };
    const operationId = nextStreamOperationId(), quality = state.audioQuality;
    // Cancelling IPC is best-effort. Settle our own wait independently so a
    // late success after a timeout cannot replace the current recording.
    let timer, abort;
    const cancelled = new Promise((_, reject) => {
      function stop(reason) {
        reject(new Error(reason === 'timeout' ? '获取音源超时，请稍后重试' : '已取消'));
        void ripple.netStreamCancel(operationId, reason).catch(() => {});
      }
      abort = () => stop('superseded');
      signal.addEventListener('abort', abort, { once:true });
      timer = setTimeout(() => stop('timeout'), STREAM_REQUEST_TIMEOUT_MS);
    });
    try {
      // Never include the search query, local path or lyric data in this request.
      const { source, onlineId, hash, highHash, losslessHash, albumId, encodeId, mediaMid, pageUrl } = track;
      const request = ripple.netStream({
        platform:source, id:onlineId || Core.source(track).remote,
        hash, highHash, losslessHash, albumId, encodeId, mediaMid, pageUrl, quality
      }, operationId);
      const result = await Promise.race([request, cancelled]);
      if (!result?.url || result.canceled || result.timedOut) throw new Error(result?.error || '此版本暂时不可播放');
      if (result.live) throw new Error('直播不支持跳转到此句');
      return {
        url:makeStreamProxyUrl(result.url), offlineAudio:false, streamResolvedAt:Date.now(),
        streamExpiresAt:result.expiresAt || 0, streamQuality:result.qualityLabel || '',
        streamPreference:quality, preview:result.preview === true || track.catalogPreview === true
      };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }
  async function open(hit, { readText, changed, status, selecting, cancelled }) {
    cancel();
    const controller = pending = new AbortController(), { signal } = controller;
    const { track, doc, index } = hit, expected = doc.lines[index];
    const selection = state.trackSelectionGeneration, intent = state.playbackIntentGeneration;
    const online = state.onlinePlayOperation, { path, url } = track;
    const interrupt = () => {
      if (signal.aborted) return;
      controller.abort();
      cancelled?.();
    };
    const current = () => {
      if (signal.aborted) return false;
      if (state.activeView === 'library' && state.tracks.includes(track) &&
          selection === state.trackSelectionGeneration && intent === state.playbackIntentGeneration &&
          online === state.onlinePlayOperation) return true;
      interrupt();
      return false;
    };
    let expiresAt;
    const staleLyrics = () => {
      controller.abort();
      changed(track.id);
      toast('歌词已更改或缓存已失效，已更新结果');
      return false;
    };
    const valid = () => {
      if (!current()) return false;
      if (expiresAt > 0 && expiresAt <= Date.now()) return staleLyrics();
      // Library records can be updated in place. The same object and the same
      // lyric text alone do not prove that the recording is unchanged.
      const key = Core.source(track);
      if (key.id !== doc.id || key.local !== doc.local || key.platform !== doc.platform || key.remote !== doc.remote ||
          track.path !== path || track.url !== url) throw new Error('录音已更改，请重新搜索');
      if (Number.isFinite(expected?.t) && (track.sourceUnavailable || track.live)) throw new Error('此版本已不可用或不支持跳转');
      return true;
    };
    window.document?.addEventListener('ripple:selection-changed', interrupt, { once:true, signal });
    try {
      if (!valid()) return;
      const [record] = await ripple.libraryLyrics([Core.source(track)]);
      expiresAt = record?.expiresAt;
      if (!valid()) return;
      if (record?.error) throw new Error('读取本机歌词失败，请重试');
      const lines = Core.parse(record, LyricEditorCore), line = lines[index];
      if (!line || !expected || line.text !== expected.text || line.t !== expected.t) return staleLyrics();
      const seconds = Core.start(line, ListeningTools.offset(track.id));
      if (seconds === null) return readText(lines);
      const loadedUrl = audio.currentSrc || audio.src;
      if (state.tracks[state.current] === track && loadedUrl === url &&
          (!audio.paused || !track.source || track.offlineAudio || (navigator.onLine && streamIsFresh(track, STREAM_RESERVE_MS))) &&
          audio.readyState >= 1 && !audio.error && seconds < audio.duration && ListeningTools.canSeek(seconds)) {
        // MusicSpace.seek clamps to the active buffer, which can be shorter than audio.duration.
        if (seconds >= MusicSpace.duration() || !MusicSpace.seek(seconds)) throw new Error('这个版本暂不支持定位到此句');
        selecting();
        state.pendingResumeTrack = '';
        if (audio.paused) {
          setPlaybackIntent(true, { clearRecovery:true });
          void playAudio();
        }
      } else {
        status('正在核对此版本的可播范围…');
        const prepared = await prepare(track, signal, valid);
        if (!valid()) return;
        if (!prepared?.url) throw new Error('找不到可播放的音频文件');
        await probe(prepared.url, seconds, signal);
        if (!valid()) return;
        // selectTrack discards startAt for stale streams and reloads at zero.
        if (track.source && !prepared.offlineAudio && (!navigator.onLine || !streamIsFresh({ ...track, ...prepared }, STREAM_RESERVE_MS))) {
          throw new Error('音源已失效，请重新选择');
        }
        if (seconds !== Core.start(line, ListeningTools.offset(track.id))) throw new Error('歌词偏移刚刚更改，请重新选择');
        window.document?.removeEventListener('ripple:selection-changed', interrupt);
        selecting();
        Object.assign(track, prepared);
        selectTrack(state.tracks.indexOf(track), true, { startAt:seconds, startFromBeginning:true });
      }
      switchView('player');
    } catch (error) {
      if (current()) status((error?.message || '暂时无法播放') + '，已保留当前播放');
    } finally {
      window.document?.removeEventListener('ripple:selection-changed', interrupt);
      if (pending === controller) pending = null;
    }
  }
  window.LyricLibraryPlay = { open, cancel };
})();

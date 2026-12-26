// A lyric result is not a playback command until the exact recording and
// position have been checked. The silent probe never replaces the player.
(() => {
  'use strict';
  const Core = window.LyricLibraryCore;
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
  async function prepare(track, signal) {
    if (!track.source) return { url:track.url };
    const download = await ripple.cacheAudioGet(track.id).catch(() => null);
    if (signal.aborted) return null;
    if (download?.url) return { url:download.url, offlineAudio:true };
    const access = MusicSearch.trackAccess({ ...track, offlineAudio:false });
    if (access?.type === 'login') throw new Error((PLATFORM_LABELS[track.source] || '该平台') + '需登录后才可播放');
    if (access?.type === 'restricted') throw new Error('当前账号没有此版本的播放权限');
    if (streamIsFresh(track) && !track.offlineAudio) return { url:track.url };
    if (!navigator.onLine) throw new Error('当前离线，未在本机找到这首歌的音频');
    const operationId = nextStreamOperationId();
    const stop = () => { void ripple.netStreamCancel(operationId,'superseded').catch(() => {}); };
    signal.addEventListener('abort', stop, { once:true });
    const timer = setTimeout(stop, STREAM_REQUEST_TIMEOUT_MS);
    try {
      // Never include the search query, local path or lyric data in this request.
      const { source, onlineId, hash, highHash, losslessHash, albumId, encodeId, mediaMid, pageUrl } = track;
      const result = await ripple.netStream({
        platform:source, id:onlineId || Core.source(track).remote,
        hash, highHash, losslessHash, albumId, encodeId, mediaMid, pageUrl, quality:state.audioQuality
      }, operationId);
      if (!result?.url) throw new Error(result?.error || '此版本暂时不可播放');
      return {
        url:makeStreamProxyUrl(result.url), offlineAudio:false, streamResolvedAt:Date.now(),
        streamExpiresAt:result.expiresAt || 0, streamQuality:result.qualityLabel || '',
        streamPreference:state.audioQuality, preview:result.preview === true || track.catalogPreview === true
      };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  }
  async function open(hit, { readText, changed, status, selecting }) {
    cancel();
    const controller = pending = new AbortController(), { signal } = controller;
    const { track, doc, index } = hit, expected = doc.lines[index];
    const selection = state.trackSelectionGeneration, intent = state.playbackIntentGeneration;
    const current = () => !signal.aborted && state.activeView === 'library' &&
      selection === state.trackSelectionGeneration && intent === state.playbackIntentGeneration &&
      state.tracks.includes(track);
    try {
      const [record] = await ripple.libraryLyrics([Core.source(track)]);
      if (!current()) return;
      const lines = Core.parse(record, LyricEditorCore), line = lines[index];
      if (!line || line.text !== expected.text || line.t !== expected.t) {
        changed(track.id);
        toast('歌词已更改或缓存已失效，已更新结果');
        return;
      }
      const seconds = Core.start(line, ListeningTools.offset(track.id));
      if (seconds === null) return readText(lines);
      if (track.sourceUnavailable || track.live) throw new Error('此版本已不可用或不支持跳转');
      if (state.tracks[state.current] === track && audio.readyState >= 1 && !audio.error && seconds < audio.duration && ListeningTools.canSeek(seconds)) {
        selecting();
        state.pendingResumeTrack = '';
        MusicSpace.seek(seconds);
        if (audio.paused) {
          setPlaybackIntent(true, { clearRecovery:true });
          void playAudio();
        }
      } else {
        status('正在核对此版本的可播范围…');
        const prepared = await prepare(track, signal);
        if (!current()) return;
        if (!prepared?.url) throw new Error('找不到可播放的音频文件');
        await probe(prepared.url, seconds, signal);
        if (!current()) return;
        if (seconds !== Core.start(line, ListeningTools.offset(track.id))) throw new Error('歌词偏移刚刚更改，请重新选择');
        selecting();
        Object.assign(track, prepared);
        selectTrack(state.tracks.indexOf(track), true, { startAt:seconds, startFromBeginning:true });
      }
      switchView('player');
    } catch (error) {
      if (current()) status((error?.message || '暂时无法播放') + '，已保留当前播放');
    } finally {
      if (pending === controller) pending = null;
    }
  }
  window.LyricLibraryPlay = { open, cancel };
})();

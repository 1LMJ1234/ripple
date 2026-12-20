(() => {
  'use strict';
  // 手机遥控渲染端：向主进程推送快照、执行遥控命令、设置界面。
  if (!window.ripple?.remoteControlPush) return;

  let lastKey = '';
  function snapshot() {
    const track = state.tracks[state.current];
    const engine = state.playbackEngine;
    const buffered = engine?.bufferState;
    const playing = Boolean(track && !audio.paused && !audio.ended);
    const clockRunning = playing && (buffered
      ? !buffered.paused && engine.context.state === 'running'
      : !audio.seeking && audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA);
    return {
      title: track?.title || '',
      artist: track?.artist || '',
      album: track?.album || '',
      selection: state.trackSelectionGeneration,
      resolvedTheme:window.Appearance?.resolved||'light',
      reducedMotion:!motionAllowed(),
      muted:state.muted===true,
      playing,
      clockRunning,
      rate: buffered ? 1 : audio.playbackRate,
      position: MusicSpace.clock(),
      duration: track?.live ? 0 : buffered?.buffer.duration || (Number.isFinite(audio.duration) ? audio.duration : 0),
      volume: state.volume ?? 0,
    };
  }
  function push(force = false) {
    const snap = snapshot();
    const key = JSON.stringify([
      snap.selection, snap.title, snap.artist, snap.album, snap.resolvedTheme, snap.reducedMotion,
      snap.muted, snap.playing, snap.clockRunning, snap.rate, snap.duration, Math.round(snap.volume),
      Math.floor(snap.position / 5)
    ]);
    if (!force && key === lastKey) return;
    lastKey = key;
    window.ripple.remoteControlPush(snap);
  }
  setInterval(() => push(state.playing === true), 2000);
  push(true);

  window.RemoteControlUI={push};
  for (const event of ['play', 'playing', 'pause', 'waiting', 'seeking', 'seeked', 'ratechange',
    'loadedmetadata', 'durationchange', 'emptied', 'ended', 'volumechange']) {
    audio.addEventListener(event, () => push(true));
  }
  window.addEventListener('ripple:appearance',()=>push(true));

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  function applyStatus(status) {
    if (!status) return;
    document.getElementById('remoteStatus').textContent = status.enabled ? '已开启' : '未开启';
    document.getElementById('remoteToggle').textContent = status.enabled ? '关闭遥控' : '开启遥控';
    document.getElementById('remoteShare').hidden = !status.enabled;
    document.getElementById('remoteCopy').hidden = !status.enabled;
    if (status.enabled) {
      document.getElementById('remoteQr').innerHTML = status.qr || '';
      document.getElementById('remoteUrl').textContent = status.url || '';
    }
  }
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('remoteToggle');
    if (!toggle) return;
    void window.ripple.remoteControlStatus?.().then(applyStatus).catch(() => {});
    toggle.addEventListener('click', async () => {
      const current = await window.ripple.remoteControlStatus();
      const next = current.enabled ? await window.ripple.remoteControlDisable() : await window.ripple.remoteControlEnable();
      applyStatus(next);
      toast(next.enabled ? '手机遥控已开启，扫码即可连接' : '手机遥控已关闭');
    });
    document.getElementById('remoteCopy').addEventListener('click', async () => {
      const status = await window.ripple.remoteControlStatus();
      if (!status?.url) return;
      try { await navigator.clipboard.writeText(status.url); toast('链接已复制'); }
      catch { toast(`复制失败，链接：${status.url}`); }
    });
  });
})();

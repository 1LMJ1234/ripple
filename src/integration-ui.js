(() => {
  'use strict';
  if(!window.ripple?.integrationStatus)return;
  const miniKey='ripple-mini-player';let pending=null;
  function syncMini(status){
    if(!status)return;
    localStorage.setItem(miniKey,status.open?'1':'0');
    const button=document.getElementById('miniPlayerToggle');
    if(button){button.textContent=status.open?'关闭迷你悬浮播放器':'打开迷你悬浮播放器';button.setAttribute('aria-pressed',String(status.open));}
    document.dispatchEvent(new Event('ripple:integration'));
  }
  function toggleMini(){
    if(pending)return pending;
    pending=window.ripple.miniPlayerToggle().then(status=>{syncMini(status);toast(status.open?'迷你播放器已显示，可拖到任意角落':'迷你播放器已关闭');return status.open;}).finally(()=>{pending=null;});
    return pending;
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const restore=localStorage.getItem(miniKey)==='1';
    window.ripple.onMiniPlayerStatus?.(syncMini);
    void window.ripple.miniPlayerStatus().then(async status=>{if(restore&&!status.open)status=await window.ripple.miniPlayerToggle();syncMini(status);}).catch(()=>{});
    document.getElementById('miniPlayerToggle')?.addEventListener('click',()=>void toggleMini().catch(()=>toast('迷你播放器暂时无法打开')));
    const tray=document.getElementById('closeToTrayToggle');
    const syncTray=status=>{if(tray)tray.checked=status.closeToTray===true;document.dispatchEvent(new Event('ripple:integration'));};
    void window.ripple.integrationStatus().then(syncTray).catch(()=>{});
    tray?.addEventListener('change',async()=>{try{const status=await window.ripple.setCloseToTray(tray.checked);syncTray(status);toast(status.closeToTray?'关闭窗口时将最小化到系统托盘':'关闭窗口即退出 Ripple');}catch{toast('托盘设置暂时无法更改');}});
  });
  window.IntegrationUI={toggleMini};
})();

// ---- 切歌系统通知（默认关；私密听歌不发；点击通知聚焦主窗口） ----
(() => {
  'use strict';
  if (!window.ripple?.appVersion) return;
  const KEY = 'ripple-track-notify';
  let lastId = '';
  const enabled = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
  function onTrackChanged(track, autoplay) {
    if (!enabled() || !autoplay || !track?.title) return;
    if (window.ExperienceTools && !window.ExperienceTools.canRecord()) return;
    if (track.id === lastId) return;
    lastId = track.id;
    try {
      const body = [track.artist, track.album].filter(Boolean).join(' · ');
      const notification = new Notification(track.title, { body, silent: true, icon: typeof track.coverUrl === 'string' && track.coverUrl.startsWith('http') ? track.coverUrl : undefined });
      notification.onclick = () => { try { window.ripple.windowAction('focus'); } catch {} };
    } catch {}
  }
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('notifyTracksToggle');
    if (!toggle) return;
    toggle.checked = enabled();
    toggle.addEventListener('change', () => {
      try { localStorage.setItem(KEY, toggle.checked ? '1' : '0'); } catch {}
      toast(toggle.checked ? '切歌通知已开启' : '切歌通知已关闭');
    });
  });
  window.TrackNotifier = { onTrackChanged };
})();

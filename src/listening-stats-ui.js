(() => {
  'use strict';
  // 听歌足迹：本机收听记录（localStorage，上限 2000 条），私密听歌不记录。
  const Core = window.ListeningStatsCore;
  const KEY = 'ripple-listening-log';
  if (!Core) return;

  function readEvents() {
    try { return Core.normalize(JSON.parse(localStorage.getItem(KEY))).events; } catch { return []; }
  }
  function writeEvents(events) {
    try { localStorage.setItem(KEY, JSON.stringify(Core.normalize({ events }))); } catch {}
  }
  function record(track) {
    if (!track?.id || typeof track.id !== 'string') return;
    writeEvents(Core.append(readEvents(), { id: track.id, title: track.title || '', artist: track.artist || '', t: Date.now() }));
    updateBadge();
  }
  function updateBadge() {
    const el = document.getElementById('quickStatsMeta');
    if (!el) return;
    const stats = Core.aggregate(readEvents(), { days: 7 });
    el.textContent = stats.total ? `累计 ${stats.total} 次 · 近 7 天 ${stats.days.reduce((sum, d) => sum + d.count, 0)} 次` : '最近 14 天的收听曲线';
  }
  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function weeklyDelta(events) {
    const now = Date.now(), week = 7 * 86400000;
    const current = events.filter((event) => event.t >= now - week).length;
    const previous = events.filter((event) => event.t >= now - week * 2 && event.t < now - week).length;
    if (!previous && !current) return { current: 0, previous: 0, text: '—' };
    if (!previous) return { current, previous: 0, text: `本周 ${current} · 新开始` };
    const delta = Math.round(((current - previous) / previous) * 100);
    return { current, previous, text: `${delta > 0 ? '+' : ''}${delta}% 较上周` };
  }
  function render() {
    if(document.getElementById('statsStudio').hidden)return;
    const events = readEvents();
    const stats = Core.aggregate(events, { days: 14 });
    const delta = weeklyDelta(events);
    document.getElementById('statsSummary').innerHTML = [
      { value: stats.total, label: '累计收听次数' },
      { value: stats.uniqueTracks, label: '听过的歌曲' },
      { value: stats.uniqueArtists, label: '听过的歌手' },
      { value: `${delta.current}<small style="font-size:11px;color:var(--text-secondary)"> / ${delta.previous}</small>`, label: `本周 / 上周 · ${delta.text}` },
    ].map((item) => `<div class="stats-summary-card"><strong>${item.value}</strong><small>${item.label}</small></div>`).join('');
    const max = Math.max(1, ...stats.days.map((d) => d.count));
    document.getElementById('statsBars').innerHTML = stats.days.map((d) =>
      `<div class="stats-bar" title="${d.day} · ${d.count} 次"><i style="height:${Math.round((d.count / max) * 100)}%"></i><span>${d.day.slice(5)}</span></div>`).join('');
    document.getElementById('statsTopTracks').innerHTML = stats.topTracks.length
      ? stats.topTracks.map((t, i) =>
        `<button class="stats-row" type="button" data-track-id="${esc(t.id)}"><span class="stats-rank">${String(i + 1).padStart(2, '0')}</span><span class="stats-name"><strong>${esc(t.title || '未命名歌曲')}</strong><small>${esc(t.artist)}</small></span><span class="stats-count">${t.count} 次</span></button>`).join('')
      : '<p class="studio-note">还没有记录。播放几首歌后再来看看。</p>';
    window.LibraryToolsUI?.renderHeatmap();
    document.getElementById('statsTopArtists').innerHTML = stats.topArtists.length
      ? stats.topArtists.map((a, i) =>
        `<div class="stats-row"><span class="stats-rank">${String(i + 1).padStart(2, '0')}</span><span class="stats-name"><strong>${esc(a.artist)}</strong></span><span class="stats-count">${a.count} 次</span></div>`).join('')
      : '<p class="studio-note">还没有歌手记录。</p>';
  }

  document.addEventListener('DOMContentLoaded', () => {
    const studio = document.getElementById('statsStudio');
    if (!studio) return;
    studio.addEventListener('ripple:studio-hide',()=>{for(const id of ['statsSummary','statsBars','statsTopTracks','statsTopArtists'])document.getElementById(id).replaceChildren();});
    document.getElementById('quickStats').addEventListener('click', () => { FeatureStudios.open(studio); render(); });
    document.getElementById('statsBack').addEventListener('click', () => FeatureStudios.close(studio));
    document.getElementById('statsClear').addEventListener('click', () => {
      const snapshot = readEvents();
      if (!snapshot.length) return toast('还没有可清空的统计');
      writeEvents([]);
      render();
      updateBadge();
      toast('听歌统计已清空', {
        actionLabel: '撤销',
        action: () => { writeEvents(snapshot); render(); updateBadge(); },
      });
    });
    document.getElementById('statsTopTracks').addEventListener('click', (event) => {
      const row = event.target.closest('[data-track-id]');
      if (!row) return;
      const index = state.tracks.findIndex((track) => track.id === row.dataset.trackId);
      if (index < 0) return toast('这首歌已不在曲库中');
      openPlayDestination();
      selectTrack(index, true);
    });
    updateBadge();
  });

  window.ListeningStatsUI = { record, updateBadge };
})();

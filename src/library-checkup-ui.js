(() => {
  'use strict';
  // 曲库体检：纯本机分析，点击问题条目跳到对应歌曲；重复组支持“保留推荐并移除其余”。
  const Core = window.LibraryCheckupCore;
  if (!Core) return;
  let lastReport = null;

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function jumpTo(trackId) {
    const index = state.tracks.findIndex((track) => track.id === trackId);
    if (index < 0) return toast('这首歌已不在曲库中');
    switchView('player');
    selectTrack(index, false);
  }
  function group(title, rows, emptyText) {
    if (!rows.length) return `<div class="checkup-group"><h4>${esc(title)}</h4><p class="studio-note checkup-ok">✓ ${esc(emptyText)}</p></div>`;
    return `<div class="checkup-group"><h4>${esc(title)} · ${rows.length}</h4>${rows.join('')}</div>`;
  }
  function trackButton(id, label, note) {
    return `<button class="checkup-row" type="button" data-track-id="${esc(id)}"><span>${esc(label)}</span><small>${esc(note || '')}</small></button>`;
  }
  function run() {
    const report = Core.analyze(state.tracks);
    lastReport = report;
    const parts = [];
    parts.push(`<p class="studio-note">共检查 ${report.total} 首歌曲。</p>`);
    parts.push(group('重复歌曲', report.duplicates.map((dup) => `
      <div class="checkup-row-group">
        <button class="checkup-row" type="button" data-track-id="${esc(dup.ids[0])}"><span>${esc(dup.title)}${dup.artist ? ` — ${esc(dup.artist)}` : ''}</span><small>${dup.ids.length} 首</small></button>
        <button class="checkup-keep" type="button" data-keep-group="${esc(dup.key)}" title="保留时长最长、最近添加的一首，移除其余副本">✓ 保留推荐，移除其余</button>
      </div>`), '没有发现重复歌曲'));
    parts.push(group('缺失封面', report.missingCover.map((id) => {
      const track = state.tracks.find((t) => t.id === id);
      return trackButton(id, track?.title || id, track?.artist || '');
    }), '每首歌都有封面'));
    parts.push(group('来源不可用', report.unavailable.map((id) => {
      const track = state.tracks.find((t) => t.id === id);
      return trackButton(id, track?.title || id, '音源已失效');
    }), '全部来源可用'));
    parts.push(group('重复文件路径', report.duplicatePaths.map((dup) => {
      const track = state.tracks.find((t) => t.id === dup.ids[0]);
      return trackButton(dup.ids[0], dup.path.split(/[\\/]/).pop(), `${dup.ids.length} 首共用`);
    }), '没有共用同一文件的曲目'));
    document.getElementById('checkupResult').innerHTML = parts.join('');
  }

  document.addEventListener('DOMContentLoaded', () => {
    const studio = document.getElementById('checkupStudio');
    if (!studio) return;
    document.getElementById('libraryCheckup').addEventListener('click', () => { FeatureStudios.open(studio); run(); });
    document.getElementById('checkupRun').addEventListener('click', run);
    document.getElementById('checkupBack').addEventListener('click', () => FeatureStudios.close(studio));
    document.getElementById('checkupResult').addEventListener('click', (event) => {
      const keep = event.target.closest('[data-keep-group]');
      if (keep) {
        const group = lastReport?.duplicates?.find((dup) => dup.key === keep.dataset.keepGroup);
        if (group && window.LibraryToolsUI) { window.LibraryToolsUI.keepRecommended(group); run(); }
        return;
      }
      const row = event.target.closest('[data-track-id]');
      if (row) jumpTo(row.dataset.trackId);
    });
  });
})();

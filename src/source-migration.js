(function (root) {
  'use strict';
  function migrateTrack(track) {
    if (!track || track.source !== 'qishui') return track;
    const hasPath = Boolean(track.path && /^[a-z]:[\\/]/i.test(String(track.path)));
    const local = hasPath || /^file:/i.test(String(track.url||''));
    const localUrl = hasPath ? 'file:///' + String(track.path).replaceAll('\\','/').split('/').map((part,i) => i === 0 ? part : encodeURIComponent(part)).join('/') : local ? track.url : '';
    return { ...track, sourceRemoved: true, sourceUnavailable: !local, sourceMigrationVersion: 1,
      sourceNotice: local ? '来源已移除 · 本地文件可播放' : '来源已移除 · 在线音源不可用',
      url: localUrl };
  }
  function migratePreferences(storage) {
    for (const key of ['ripple-online-source','ripple-library-source']) if (storage.getItem(key) === 'qishui') storage.setItem(key,'all');
    try { const cached = JSON.parse(storage.getItem('ripple-mine-cache') || '{}'); delete cached.qishui; storage.setItem('ripple-mine-cache',JSON.stringify(cached)); } catch {}
    storage.setItem('ripple-removed-source-migration','1');
  }
  const api = { migrateTrack, migratePreferences };
  if (typeof module !== 'undefined') module.exports = api;
  else { root.SourceMigration = api; migratePreferences(root.localStorage); }
})(typeof window !== 'undefined' ? window : globalThis);

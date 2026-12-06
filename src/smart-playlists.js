(() => {
  'use strict';
  // 智能歌单：条件规则保存在本机，一键生成队列。
  const Core = window.SmartPlaylistCore;
  const KEY = 'ripple-smart-playlists';
  if (!Core) return;

  const SOURCE_LABELS = { local: '本地', netease: '网易云', qq: 'QQ', kugou: '酷狗' };

  function readRules() {
    try { return Core.normalizeRules(JSON.parse(localStorage.getItem(KEY))); } catch { return []; }
  }
  function writeRules(rules) {
    try { localStorage.setItem(KEY, JSON.stringify(Core.normalizeRules(rules))); } catch {}
  }
  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function summary(rule) {
    const parts = [];
    if (rule.match.text) parts.push(`文字“${rule.match.text}”`);
    if (rule.match.artist) parts.push(`歌手“${rule.match.artist}”`);
    if (rule.match.genre) parts.push(`类型“${rule.match.genre}”`);
    if (rule.match.liked) parts.push('只看红心');
    if (rule.match.sources.length) parts.push(`来源 ${rule.match.sources.map((s) => SOURCE_LABELS[s] || s).join(' / ')}`);
    parts.push(`上限 ${rule.limit} 首`);
    return parts.join(' · ');
  }
  function currentRuleFromForm() {
    const sources = [...document.querySelectorAll('#smartSources [data-source].active')].map((b) => b.dataset.source);
    return {
      id: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      name: document.getElementById('smartName').value,
      match: {
        text: document.getElementById('smartText').value,
        artist: document.getElementById('smartArtist').value,
        genre: document.getElementById('smartGenre').value,
        liked: document.getElementById('smartLiked').checked === true,
        sources,
      },
      limit: Number(document.getElementById('smartLimit').value) || 100,
    };
  }
  function playRule(rule, { switchToPlayer }) {
    const rows = Core.select(state.tracks, rule);
    if (!rows.length) return toast('没有匹配这个条件的歌曲');
    replacePlayQueue((switchToPlayer ? rows.slice(1) : rows).map((track) => track.id));
    if (switchToPlayer) {
      switchView('player');
      selectTrack(state.tracks.indexOf(rows[0]), true);
    }
    toast(`开始播放「${rule.name}」 · 共 ${rows.length} 首`);
  }
  function render() {
    const rules = readRules();
    document.getElementById('smartRules').innerHTML = rules.map((rule) =>
      `<div class="smart-rule"><span><strong>${esc(rule.name)}</strong><small>${esc(summary(rule))}</small></span>` +
      `<button type="button" data-play="${esc(rule.id)}">播放</button><button type="button" data-export="${esc(rule.id)}">导出 M3U</button><button type="button" data-delete="${esc(rule.id)}">删除</button></div>`).join('');
    document.getElementById('smartEmpty').hidden = rules.length > 0;
  }
  async function exportRule(rule) {
    if (!window.ripple?.exportM3u) return;
    const rows = Core.select(state.tracks, rule);
    if (!rows.length) return toast('没有匹配这个条件的歌曲');
    const result = await window.ripple.exportM3u({
      name: rule.name,
      items: rows.map((track) => ({ title: track.title, artist: track.artist, duration: track.duration, path: track.path, pageUrl: track.pageUrl })),
    }).catch(() => null);
    if (!result) return toast('导出未完成');
    if (result.saved) toast(`已导出 ${result.count} 首到 ${String(result.path).split(/[\\/]/).pop()}`);
    else if (result.reason !== 'canceled') toast('导出失败，请重试');
  }

  document.addEventListener('DOMContentLoaded', () => {
    const studio = document.getElementById('smartStudio');
    if (!studio) return;
    document.getElementById('quickSmart').addEventListener('click', () => { FeatureStudios.open(studio); render(); });
    document.getElementById('smartBack').addEventListener('click', () => FeatureStudios.close(studio));
    document.getElementById('smartSources').addEventListener('click', (event) => {
      const button = event.target.closest('[data-source]');
      if (button) button.classList.toggle('active');
    });
    document.getElementById('smartForm').addEventListener('submit', (event) => {
      event.preventDefault();
      const rules = [...readRules(), currentRuleFromForm()];
      writeRules(rules);
      render();
      document.getElementById('smartForm').reset();
      document.querySelectorAll('#smartSources [data-source]').forEach((b) => b.classList.toggle('active', b.dataset.source === 'local'));
      document.getElementById('smartLimit').value = 100;
      toast('规则已保存');
    });
    document.getElementById('smartPreview').addEventListener('click', () => playRule(Core.normalizeRules([currentRuleFromForm()])[0], { switchToPlayer: false }));
    document.getElementById('smartRules').addEventListener('click', (event) => {
      const play = event.target.closest('[data-play]');
      if (play) {
        const rule = readRules().find((r) => r.id === play.dataset.play);
        if (rule) playRule(rule, { switchToPlayer: true });
        return;
      }
      const remove = event.target.closest('[data-delete]');
      if (remove) {
        writeRules(readRules().filter((rule) => rule.id !== remove.dataset.delete));
        render();
        toast('规则已删除');
        return;
      }
      const exportButton = event.target.closest('[data-export]');
      if (exportButton) {
        const rule = readRules().find((r) => r.id === exportButton.dataset.export);
        if (rule) void exportRule(rule);
      }
    });
    render();
  });
})();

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
    if(rules.length>Core.MAX_RULES){toast('最多可保存 '+Core.MAX_RULES+' 条规则');return false;}
    try { localStorage.setItem(KEY, JSON.stringify(Core.normalizeRules(rules)));return true; }
    catch { toast('暂时无法保存规则');return false; }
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
  function currentRuleFromForm(id) {
    const sources = [...document.querySelectorAll('#smartSources [data-source].active')].map((b) => b.dataset.source);
    return {
      id: id || `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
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
  function pendingRule(){return Core.normalizeRules([currentRuleFromForm('preview')])[0];}
  function updateMatches(){
    if(document.getElementById('smartStudio').hidden)return;
    const rows=Core.select(state.tracks,pendingRule(),state.liked);
    const count=document.getElementById('smartMatchCount'),names=document.getElementById('smartMatchTitles');
    count.textContent=rows.length?'匹配 '+rows.length+' 首':'未找到歌曲';
    names.textContent=rows.length?rows.slice(0,4).map(t=>t.title).join('  /  ')+(rows.length>4?' …':''):'尝试减少条件或切换来源';
    names.title=names.textContent;
    for(const id of ['smartPreview','smartListen'])document.getElementById(id).disabled=!rows.length;
    for(const btn of document.querySelectorAll('#smartSources button'))btn.setAttribute('aria-pressed',String(btn.classList.contains('active')));
  }
  function playRule(rule, { switchToPlayer }) {
    const rows = Core.select(state.tracks, rule, state.liked);
    if (!rows.length) return toast('没有匹配这个条件的歌曲');
    replacePlayQueue((switchToPlayer ? rows.slice(1) : rows).map((track) => track.id));
    if (switchToPlayer) {
      switchView('player');
      selectTrack(state.tracks.indexOf(rows[0]), true);
    }
    toast(switchToPlayer?`开始播放「${rule.name}」 · 共 ${rows.length} 首`:`待播队列已替换为 ${rows.length} 首匹配歌曲`);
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
    const rows = Core.select(state.tracks, rule, state.liked);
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
    let previewFrame=0;
    FeatureStudios.register(studio,'quickSmart','smartBack',()=>{render();updateMatches();});
    document.getElementById('smartForm').addEventListener('input',()=>{
      if(previewFrame)return;
      previewFrame=requestAnimationFrame(()=>{previewFrame=0;updateMatches();});
    });
    document.addEventListener('ripple:view-changed',event=>{if(event.detail.view==='library')updateMatches();});
    document.getElementById('smartSources').addEventListener('click', (event) => {
      const button = event.target.closest('[data-source]');
      if (button) {button.classList.toggle('active');updateMatches();}
    });
    document.getElementById('smartForm').addEventListener('submit', (event) => {
      event.preventDefault();
      const rules = [...readRules(), currentRuleFromForm()];
      if(!writeRules(rules))return;
      render();
      document.getElementById('smartForm').reset();
      document.querySelectorAll('#smartSources [data-source]').forEach((b) => b.classList.toggle('active', b.dataset.source === 'local'));
      document.getElementById('smartLimit').value = 100;updateMatches();
      toast('规则已保存');
    });
    document.getElementById('smartPreview').addEventListener('click',()=>playRule(pendingRule(),{switchToPlayer:false}));
    document.getElementById('smartListen').addEventListener('click',()=>playRule(pendingRule(),{switchToPlayer:true}));
    document.getElementById('smartRules').addEventListener('click', (event) => {
      const play = event.target.closest('[data-play]');
      if (play) {
        const rule = readRules().find((r) => r.id === play.dataset.play);
        if (rule) playRule(rule, { switchToPlayer: true });
        return;
      }
      const remove = event.target.closest('[data-delete]');
      if (remove) {
        const before=readRules(),index=before.findIndex(rule=>rule.id===remove.dataset.delete);
        if(index<0||!writeRules(before.filter((_,i)=>i!==index)))return;
        render();
        document.getElementById('smartSave').focus({preventScroll:true});
        toast('规则已删除',{actionLabel:'撤销',action:()=>{
          const rules=readRules(),removed=before[index];
          if(rules.some(r=>r.id===removed.id))return;
          rules.splice(index,0,removed);
          if(writeRules(rules))render();
        }});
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

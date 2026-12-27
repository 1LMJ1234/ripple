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
    parts.push(`按曲库原顺序，最多 ${rule.limit} 首`);
    return parts.join(' · ');
  }
  function currentRuleFromForm(id) {
    const limit = document.getElementById('smartLimit');
    // Preview and listen are not submit buttons, so native form checks do not run.
    if (!limit.validity.valid) return null;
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
      limit: Number(limit.value || 100),
    };
  }
  function pendingRule(){return Core.normalizeRules([currentRuleFromForm('preview')])[0];}
  function evaluate(rule) {
    if (!rule) return { rows: [], label: '上限无效', hint: '请输入 1 至 500 之间的整数' };
    if (!state.tracks.length) return { rows: [], label: '曲库还是空的', hint: '先在曲库中导入歌曲' };
    const { rows, unavailable } = Core.inspect(state.tracks, rule, state.liked);
    if (rows.length) return { rows, label: rows.length === rule.limit ? `已选 ${rows.length} 首` : `匹配 ${rows.length} 首` };
    if (unavailable) return { rows, label: '匹配项不可用', hint: '检查歌曲来源或重新导入' };
    const hint = rule.match.liked ? '取消「只看红心」或减少条件'
      : rule.match.sources.length ? '减少条件或清空来源限制' : '试试缩短关键词或减少条件';
    return { rows, label: '未找到歌曲', hint };
  }
  function updateMatches(){
    if(document.getElementById('smartStudio').hidden)return;
    const { rows, label, hint } = evaluate(pendingRule());
    const count=document.getElementById('smartMatchCount'),names=document.getElementById('smartMatchTitles');
    count.textContent=label;
    names.textContent=hint || rows.slice(0,4).map(t=>t.title||'未命名歌曲').join('  /  ')+(rows.length>4?' …':'');
    names.title=hint || '按曲库原顺序选取 · '+names.textContent;
    for(const id of ['smartPreview','smartListen'])document.getElementById(id).disabled=!rows.length;
    for(const btn of document.querySelectorAll('#smartSources button'))btn.setAttribute('aria-pressed',String(btn.classList.contains('active')));
  }
  function playRule(rule, { switchToPlayer }) {
    const { rows, label, hint } = evaluate(rule);
    if (!rows.length) return toast(`${label}，${hint}`);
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
    const { rows, label, hint } = evaluate(rule);
    if (!rows.length) return toast(`${label}，${hint}`);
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
    document.getElementById('smartLimit').placeholder = '默认 100';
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
      const rule = currentRuleFromForm();
      if (!rule) return updateMatches();
      const rules = [...readRules(), rule];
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

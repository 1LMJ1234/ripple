(() => {
  'use strict';
  // 曲库工具批处理：体检“保留推荐并移除其余”、M3U 导入、EQ 自定义预设、设备变更提示、收听热力图。
  const Checkup = window.CheckupActionsCore;
  const M3u = window.M3uCore;
  const Stats = window.ListeningStatsCore;
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  // ---- 从曲库移除（保护当前播放；可撤销） ----
  function removeLibraryTracks(ids) {
    const currentId = state.tracks[state.current]?.id;
    const set = new Set(ids.filter((id) => id && id !== currentId));
    const snapshot = [];
    state.tracks.forEach((track, index) => { if (set.has(track.id)) snapshot.push({ index, track }); });
    if (!snapshot.length) return 0;
    const skipped = ids.length - snapshot.length;
    state.tracks = state.tracks.filter((track) => !set.has(track.id));
    state.current = currentId ? state.tracks.findIndex((track) => track.id === currentId) : -1;
    state.playQueue = state.playQueue.filter((slot) => !set.has(typeof slot === 'string' ? slot : slot?.trackId));
    persistLibrary();
    renderTrackList();
    document.getElementById('libraryCount').textContent = state.tracks.length;
    document.getElementById('emptyState').classList.toggle('hidden', state.tracks.length > 0);
    MusicSpace.refresh?.();
    toast(`已移除 ${snapshot.length} 首歌曲${skipped ? `（跳过 ${skipped} 首正在播放）` : ''}`, {
      actionLabel: '撤销',
      action: () => {
        for (const { index, track } of [...snapshot].sort((a, b) => a.index - b.index)) state.tracks.splice(Math.min(index, state.tracks.length), 0, track);
        persistLibrary();
        renderTrackList();
        document.getElementById('libraryCount').textContent = state.tracks.length;
        MusicSpace.refresh?.();
      },
    });
    return snapshot.length;
  }

  // ---- 体检“保留推荐并移除其余” ----
  function keepRecommended(group) {
    const plan = Checkup.plan(group, state.tracks, new Set([state.tracks[state.current]?.id].filter(Boolean)));
    if (!plan.keep) return toast('这首歌已不在曲库中');
    if (!plan.remove.length) return toast('没有可移除的重复项（其余副本正在播放）');
    const removed = removeLibraryTracks(plan.remove);
    if (removed) toast(`保留「${plan.keep.title}」，移除其余 ${removed} 首`);
    document.querySelector('#checkupRun')?.click();
  }

  // ---- M3U 导入 → 创建本地歌单 ----
  async function importM3u(file) {
    if (!window.LocalPlaylistsUI || !M3u) return;
    const text = await file.text().catch(() => null);
    if (text === null) return toast('无法读取该文件');
    const { items } = M3u.parse(text);
    if (!items.length) return toast('文件里没有可识别的曲目行');
    const { matched, unmatched, remote } = M3u.matchToLibrary(items, state.tracks);
    if (!matched.length) return toast(`没有匹配到曲库中的歌曲（解析 ${items.length} 行${remote ? ` · ${remote} 条在线链接暂不支持` : ''}）`);
    const { lists, playlist } = window.LocalPlaylistsCore.create(readLists(), file.name.replace(/\.(m3u8?|M3U8?)$/, '') || '导入歌单');
    if (!playlist) return toast('歌单数量已达上限（50 个）');
    let next = lists;
    for (const track of matched) next = window.LocalPlaylistsCore.addItem(next, playlist.id, { id: track.id, title: track.title, artist: track.artist, album: track.album, duration: track.duration }).lists;
    writeLists(next.playlists);
    toast(`已从 M3U 导入 ${matched.length} 首到「${playlist.name}」${unmatched.length ? ` · ${unmatched.length} 行未匹配${remote ? `（含 ${remote} 条在线链接）` : ''}` : ''}`);
  }
  function readLists() { try { return window.LocalPlaylistsCore.normalize(JSON.parse(localStorage.getItem('ripple-local-playlists'))).playlists; } catch { return []; } }
  function writeLists(lists) { try { localStorage.setItem('ripple-local-playlists', JSON.stringify(window.LocalPlaylistsCore.normalize({ playlists: lists }))); } catch {} document.dispatchEvent(new CustomEvent('ripple:local-playlists')); }

  // ---- EQ 自定义预设 ----
  const EQ_KEY = 'ripple-eq-custom';
  function readEq() { try { const raw = JSON.parse(localStorage.getItem(EQ_KEY)); return Object.entries(raw || {}).filter(([name, gains]) => typeof name === 'string' && name && Array.isArray(gains) && gains.length === 10).slice(0, 12).map(([name, gains]) => ({ name: name.slice(0, 16), gains: gains.map((g) => Math.max(-12, Math.min(12, Number(g) || 0))) })); } catch { return []; } }
  function writeEq(list) { try { localStorage.setItem(EQ_KEY, JSON.stringify(Object.fromEntries(list.map((p) => [p.name, p.gains])))); } catch {} document.dispatchEvent(new CustomEvent('ripple:eq-custom')); }
  function currentGains() { return [...state.eqGains || $$('#eqBands input').map((input) => Number(input.value))]; }
  function saveEqPreset() {
    const input = document.getElementById('eqCustomName');
    const name = (input?.value || '').trim();
    if (!name) return toast('先给预设起个名字');
    const list = readEq().filter((preset) => preset.name !== name);
    list.push({ name, gains: currentGains().map((g) => Math.max(-12, Math.min(12, Number(g) || 0))) });
    if (list.length > 12) return toast('自定义预设已达 12 个，请先删除旧的');
    writeEq(list);
    input.value = '';
    renderEqCustom();
    toast(`已保存 EQ 预设「${name}」`);
  }
  function applyEqPreset(name) {
    const preset = readEq().find((entry) => entry.name === name);
    if (!preset) return;
    state.eqGains = [...preset.gains];
    state.eqPreset = 'custom';
    localStorage.setItem('ripple-eq-preset', 'custom');
    localStorage.setItem('ripple-eq-gains', JSON.stringify(state.eqGains));
    applyEqGains();
    syncEqUi();
    toast(`EQ：${name}`);
  }
  function renderEqCustom() {
    const chips = document.getElementById('eqCustomChips');
    if (!chips) return;
    chips.innerHTML = readEq().map((preset) => `<span class="eq-custom-chip"><button type="button" data-eq-custom="${esc(preset.name)}">${esc(preset.name)}</button><button type="button" data-eq-custom-del="${esc(preset.name)}" aria-label="删除预设 ${esc(preset.name)}">×</button></span>`).join('');
  }

  // ---- 收听热力图（近 12 周） ----
  function renderHeatmap() {
    const grid = document.getElementById('statsHeatmap');
    if (!grid || !Stats) return;
    const events = (() => { try { return Stats.normalize(JSON.parse(localStorage.getItem('ripple-listening-log'))).events; } catch { return []; } })();
    const counts = new Map();
    for (const event of events) {
      const day = new Date(event.t);
      const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const cells = [];
    for (let offset = 83; offset >= 0; offset -= 1) {
      const day = new Date(today);
      day.setDate(day.getDate() - offset);
      const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      cells.push({ key, count: counts.get(key) || 0, label: `${key} · ${counts.get(key) || 0} 次` });
    }
    const max = Math.max(1, ...cells.map((cell) => cell.count));
    grid.innerHTML = cells.map((cell) => {
      const level = cell.count === 0 ? 0 : Math.min(4, 1 + Math.floor((cell.count / max) * 4));
      return `<i class="heat-cell level-${level}" title="${esc(cell.label)}"></i>`;
    }).join('');
  }

  // ---- 设备变更提示 ----
  function watchDevices() {
    try {
      let last = '';
      navigator.mediaDevices?.enumerateDevices?.().then((list) => { last = list.filter((d) => d.kind === 'audiooutput').map((d) => d.deviceId).join(','); }).catch(() => {});
      navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
        const list = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const next = list.filter((d) => d.kind === 'audiooutput').map((d) => d.deviceId).join(',');
        if (next !== last) { last = next; toast('音频设备列表已变化，可在声音实验室里重新选择输出'); }
      });
    } catch {}
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('eqCustomSave')?.addEventListener('click', saveEqPreset);
    document.getElementById('eqCustomName')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); saveEqPreset(); } });
    document.getElementById('eqCustomChips')?.addEventListener('click', (event) => {
      const apply = event.target.closest('[data-eq-custom]');
      if (apply) return applyEqPreset(apply.dataset.eqCustom);
      const del = event.target.closest('[data-eq-custom-del]');
      if (del) {
        writeEq(readEq().filter((preset) => preset.name !== del.dataset.eqCustomDel));
        renderEqCustom();
        toast('预设已删除');
      }
    });
    document.addEventListener('ripple:eq-custom', renderEqCustom);
    renderEqCustom();
    document.getElementById('statsHeatmap') && document.addEventListener('ripple:local-playlists', renderHeatmap);
    renderHeatmap();
    watchDevices();
  });

  window.LibraryToolsUI = { removeLibraryTracks, keepRecommended, importM3u, renderHeatmap };
})();

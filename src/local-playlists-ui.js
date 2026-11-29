(() => {
  'use strict';
  // 本地自建歌单：我的歌单页区块 + 歌曲菜单“添加到歌单” + 队列“存为歌单”。
  const Core = window.LocalPlaylistsCore;
  if (!Core) return;
  const KEY = 'ripple-local-playlists';
  let openId = '';

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  function read() { try { return Core.normalize(JSON.parse(localStorage.getItem(KEY))).playlists; } catch { return []; } }
  function write(lists) {
    try { localStorage.setItem(KEY, JSON.stringify(Core.normalize({ playlists: lists }))); } catch { toast('歌单保存失败，请检查可用空间'); return; }
    document.dispatchEvent(new CustomEvent('ripple:local-playlists'));
  }
  const find = (id) => Core.find(read(), id);

  // ---- 我的歌单页区块 ----
  function renderSection() {
    const home = document.getElementById('mineHome');
    if (!home || document.getElementById('localPlaylists')) return;
    const section = document.createElement('section');
    section.id = 'localPlaylists';
    section.className = 'mine-platform local-playlists';
    section.innerHTML = `
      <div class="mine-platform-head"><span class="platform-badge local">本地</span><strong>本地歌单</strong><small id="localPlaylistCount"></small>
        <div class="local-playlist-actions"><input id="localPlaylistName" maxlength="40" placeholder="新歌单名称…" aria-label="新歌单名称" autocomplete="off"><button type="button" class="secondary-button" id="localPlaylistCreate">新建歌单</button><button type="button" class="secondary-button subtle" id="importM3uButton" title="从 .m3u8 播放列表文件创建本地歌单（匹配曲库中的本地文件）">导入 M3U</button><input type="file" id="importM3uFile" accept=".m3u,.m3u8" hidden></div>
      </div>
      <div class="playlist-grid" id="localPlaylistGrid"></div>
      <div id="localPlaylistDetail" class="local-playlist-detail" hidden></div>`;
    const first = home.querySelector('.mine-platform');
    home.prepend(section);
    section.addEventListener('click', onSectionClick);
    section.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target.id === 'localPlaylistName') { event.preventDefault(); createPlaylist(); }
    });
    section.addEventListener('change', (event) => {
      if (event.target.id === 'importM3uFile' && event.target.files?.[0]) {
        void window.LibraryToolsUI?.importM3u(event.target.files[0]);
        event.target.value = '';
      }
    });
  }

  function render() {
    renderSection();
    const lists = read();
    document.getElementById('localPlaylistCount').textContent = lists.length ? `${lists.length} 个歌单` : '还没有本地歌单';
    const grid = document.getElementById('localPlaylistGrid');
    grid.innerHTML = lists.map((playlist) => `
      <div class="local-playlist-card${playlist.id === openId ? ' open' : ''}" data-id="${esc(playlist.id)}" role="button" tabindex="0" aria-expanded="${String(playlist.id === openId)}">
        <span class="local-playlist-icon" aria-hidden="true">♫</span>
        <span class="local-playlist-copy"><strong>${esc(playlist.name)}</strong><small>${playlist.items.length} 首</small></span>
        <span class="local-playlist-buttons">
          <button type="button" data-play="${esc(playlist.id)}" title="播放全部">▶</button>
          <button type="button" data-export="${esc(playlist.id)}" title="导出 M3U">⇩</button>
          <button type="button" data-rename="${esc(playlist.id)}" title="重命名">✎</button>
          <button type="button" data-delete="${esc(playlist.id)}" title="删除歌单">×</button>
        </span>
      </div>`).join('');
    renderDetail();
  }

  function renderDetail() {
    const detail = document.getElementById('localPlaylistDetail');
    if (!detail) return;
    const resolved = openId ? Core.resolve(read(), openId, state.tracks) : null;
    if (!resolved) { detail.hidden = true; detail.innerHTML = ''; return; }
    const rows = [...resolved.live.map(({ item, track }) => `
      <div class="local-playlist-row" data-item-id="${esc(item.id)}" data-live="1">
        <button type="button" class="local-row-play" data-play-index="${esc(String(track.id))}" title="播放">${esc(item.title)}</button>
        <small>${esc(item.artist || track.artist || '')}</small>
        <button type="button" data-remove-item="${esc(item.id)}" title="从歌单移除">×</button>
      </div>`), ...resolved.missing.map((item) => `
      <div class="local-playlist-row missing" data-item-id="${esc(item.id)}" data-live="">
        <span class="local-row-play">${esc(item.title)}</span><small>原曲已不在曲库</small><button type="button" data-remove-item="${esc(item.id)}" title="从歌单移除">×</button>
      </div>`)];
    detail.innerHTML = `
      <header><strong>${esc(resolved.playlist.name)}</strong><small>${resolved.live.length} 首可播放${resolved.missing.length ? ` · ${resolved.missing.length} 首已失效` : ''}</small>
        <span class="local-detail-actions"><button type="button" class="secondary-button" id="localPlaylistPlayAll" ${resolved.live.length ? '' : 'disabled'}>▶ 播放全部</button><button type="button" class="secondary-button subtle" id="localPlaylistExport" ${resolved.live.length ? '' : 'disabled'}>导出 M3U</button></span>
      </header>
      <div class="local-playlist-rows">${rows.join('') || '<p class="studio-note">歌单是空的：在歌曲的“更多”菜单里选择“添加到歌单”。</p>'}</div>`;
    detail.hidden = false;
  }

  function onSectionClick(event) {
    const target = event.target.closest('button, .local-playlist-card');
    if (!target) return;
    const card = target.closest('.local-playlist-card');
    if (target.matches('[data-play]')) return playPlaylist(target.dataset.play);
    if (target.matches('[data-export]')) return exportPlaylist(target.dataset.export);
    if (target.matches('[data-rename]')) return renameInline(card, target.dataset.rename);
    if (target.matches('[data-delete]')) return deletePlaylist(target.dataset.delete);
    if (target.id === 'localPlaylistCreate' || target.id === 'localPlaylistName') return;
    if (target.id === 'importM3uButton') { document.getElementById('importM3uFile')?.click(); return; }
    if (target.id === 'localPlaylistPlayAll') return playPlaylist(openId);
    if (target.id === 'localPlaylistExport') return exportPlaylist(openId);
    if (target.matches('[data-remove-item]')) {
      write(Core.removeItem(read(), openId, [...target.closest('.local-playlist-rows').children].indexOf(target.closest('.local-playlist-row'))));
      return;
    }
    if (target.matches('[data-play-index]')) {
      const track = state.tracks.find((entry) => entry.id === target.dataset.playIndex);
      const index = state.tracks.indexOf(track);
      if (index >= 0) { openPlayDestination(); selectTrack(index, true); }
      return;
    }
    if (card) { openId = openId === card.dataset.id ? '' : card.dataset.id; render(); }
  }

  function createPlaylist() {
    const input = document.getElementById('localPlaylistName');
    const { lists, playlist } = Core.create(read(), input.value);
    if (!playlist) return toast('歌单数量已达上限（50 个）');
    write(lists.playlists);
    input.value = '';
    openId = playlist.id;
    toast(`已创建「${playlist.name}」`);
  }

  function renameInline(card, id) {
    const copy = card.querySelector('.local-playlist-copy');
    if (copy.querySelector('input')) return;
    const current = find(id);
    if (!current) return;
    const input = document.createElement('input');
    input.value = current.name;
    input.maxLength = 40;
    input.setAttribute('aria-label', '重命名歌单');
    copy.replaceChildren(input);
    input.focus();
    input.select();
    const commit = () => {
      write(Core.rename(read(), id, input.value));
      if (openId === id) renderDetail();
      render();
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); commit(); }
      if (event.key === 'Escape') { event.preventDefault(); render(); }
    });
    input.addEventListener('blur', commit);
  }

  function deletePlaylist(id) {
    const playlist = find(id);
    if (!playlist) return;
    if (openId === id) openId = '';
    write(Core.remove(read(), id).playlists);
    toast(`已删除「${playlist.name}」`, { actionLabel: '撤销', action: () => write(Core.normalize({ playlists: [playlist] }).playlists) });
  }

  function playPlaylist(id) {
    const resolved = Core.resolve(read(), id, state.tracks);
    if (!resolved || !resolved.live.length) return toast('这个歌单没有可播放的歌曲');
    replacePlayQueue(resolved.live.map(({ track }) => track.id));
    openPlayDestination();
    selectTrack(state.tracks.indexOf(resolved.live[0].track), true);
    toast(`开始播放「${resolved.playlist.name}」 · 共 ${resolved.live.length} 首`);
  }

  async function exportPlaylist(id) {
    const resolved = Core.resolve(read(), id, state.tracks);
    if (!resolved || !window.ripple?.exportM3u) return;
    const result = await window.ripple.exportM3u({
      name: resolved.playlist.name,
      items: resolved.live.map(({ track }) => ({ title: track.title, artist: track.artist, duration: track.duration, path: track.path, pageUrl: track.pageUrl })),
    }).catch(() => null);
    if (!result) return toast('导出未完成');
    if (result.saved) toast(`已导出 ${result.count} 首到 ${String(result.path).split(/[\\/]/).pop()}`);
    else if (result.reason !== 'canceled') toast('导出失败，请重试');
  }

  // ---- 歌曲“添加到歌单”弹层 ----
  let addMenu = null;
  function openAddMenu(song, trigger) {
    if (!song) return;
    addMenu ||= (() => {
      const menu = document.createElement('div');
      menu.id = 'addToPlaylistMenu';
      menu.className = 'workflow-popover song-action-menu';
      menu.setAttribute('popover', 'auto');
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', '添加到歌单');
      document.body.append(menu);
      return menu;
    })();
    const lists = read();
    addMenu.replaceChildren();
    const title = document.createElement('header');
    const name = document.createElement('strong');
    name.textContent = song.title;
    title.append(name);
    addMenu.append(title);
    if (!lists.length) {
      const empty = document.createElement('p');
      empty.className = 'studio-note';
      empty.textContent = '还没有本地歌单，先新建一个：';
      addMenu.append(empty);
    }
    for (const playlist of lists) {
      const node = document.createElement('button');
      node.type = 'button';
      node.setAttribute('role', 'menuitem');
      node.className = 'song-menu-action';
      node.innerHTML = `<span aria-hidden="true">♫</span><span>${esc(playlist.name)}</span><small>${playlist.items.length}</small>`;
      node.addEventListener('click', () => {
        const result = Core.addItem(read(), playlist.id, { id: song.id, title: song.title, artist: song.artist, album: song.album, duration: song.duration });
        write(result.lists.playlists);
        toast(result.added ? `已添加到「${playlist.name}」` : result.reason === 'duplicate' ? '这首歌已经在这个歌单里' : '添加失败');
        addMenu.hidePopover();
        render();
      });
      addMenu.append(node);
    }
    const newRow = document.createElement('div');
    newRow.className = 'add-playlist-row';
    const input = document.createElement('input');
    input.placeholder = '新歌单名称…';
    input.maxLength = 40;
    input.setAttribute('aria-label', '新歌单名称');
    const create = document.createElement('button');
    create.type = 'button';
    create.textContent = '创建';
    create.className = 'secondary-button';
    create.addEventListener('click', () => {
      const { lists: next, playlist } = Core.create(read(), input.value);
      if (!playlist) return toast('歌单数量已达上限（50 个）');
      write(next.playlists);
      const result = Core.addItem(next, playlist.id, { id: song.id, title: song.title, artist: song.artist, album: song.album, duration: song.duration });
      write(result.lists.playlists);
      toast(`已创建「${playlist.name}」并添加歌曲`);
      addMenu.hidePopover();
      render();
    });
    newRow.append(input, create);
    addMenu.append(newRow);
    addMenu.style.left = '12px';
    addMenu.style.top = '12px';
    addMenu.showPopover();
    const bounds = addMenu.getBoundingClientRect(), anchor = (trigger || document.activeElement || document.body).getBoundingClientRect();
    addMenu.style.left = `${Math.max(12, Math.min(anchor.left, innerWidth - bounds.width - 12))}px`;
    addMenu.style.top = `${Math.max(12, Math.min(anchor.bottom + 6, innerHeight - bounds.height - 12))}px`;
    addMenu.querySelector('input, button:not(:disabled)')?.focus({ preventScroll: true });
  }

  // ---- 队列“存为歌单” ----
  function saveQueue() {
    const items = state.playQueue.map((slot) => state.tracks.find((track) => track.id === (typeof slot === 'string' ? slot : slot?.trackId))).filter(Boolean);
    const current = state.tracks[state.current];
    if (current) items.unshift(current);
    const seen = new Set();
    const unique = items.filter((track) => track && !seen.has(track.id) && seen.add(track.id));
    if (!unique.length) return toast('队列为空，没有可保存的歌曲');
    const { lists, playlist } = Core.create(read(), `队列 ${new Date().toLocaleDateString('zh-CN')}`);
    if (!playlist) return toast('歌单数量已达上限（50 个）');
    let next = lists;
    for (const track of unique) next = Core.addItem(next, playlist.id, { id: track.id, title: track.title, artist: track.artist, album: track.album, duration: track.duration }).lists;
    write(next.playlists);
    toast(`已把 ${unique.length} 首歌存为「${playlist.name}」，在我的歌单里查看`);
  }

  document.addEventListener('DOMContentLoaded', () => {
    render();
    document.getElementById('localPlaylistCreate')?.addEventListener('click', createPlaylist);
    document.getElementById('queueSavePlaylist')?.addEventListener('click', saveQueue);
    document.addEventListener('ripple:local-playlists', render);
  });

  window.LocalPlaylistsUI = { openAddMenu, saveQueue, render };
})();

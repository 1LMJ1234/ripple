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
    // Core mutations return a collection, while imports can pass a raw array.
    // Wrapping an existing collection twice normalizes to an empty library.
    if (!Array.isArray(lists) && !Array.isArray(lists?.playlists)) return false;
    try { localStorage.setItem(KEY, JSON.stringify(Core.normalize(lists))); } catch { toast('歌单保存失败，请检查可用空间'); return false; }
    document.dispatchEvent(new CustomEvent('ripple:local-playlists'));
    return true;
  }
  const find = (id) => Core.find(read(), id);

  // ---- 我的歌单页区块 ----
  function bindSection() {
    const section = document.getElementById('localPlaylists');
    section.addEventListener('click', onSectionClick);
    document.getElementById('localPlaylistDetail').addEventListener('click', onSectionClick);
    section.addEventListener('keydown', event => {
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
      if (event.target.matches('.local-playlist-card') && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        event.stopPropagation();
        event.target.click();
      }
    });
    document.getElementById('localPlaylistName').addEventListener('keydown', event => {
      if (!event.isComposing && event.keyCode !== 229 && event.key === 'Enter') {
        event.preventDefault(); event.stopPropagation(); createPlaylist();
      }
    });
    const picker = document.getElementById('importM3uFile');
    document.getElementById('importM3uButton').addEventListener('click', () => {
      picker.click();
      picker.closest('details').open = false;
    });
    picker.addEventListener('change', () => {
      if (picker.files?.[0]) void window.LibraryToolsUI?.importM3u(picker.files[0]);
      picker.value = '';
    });
  }

  function render() {
    const lists = read();
    document.getElementById('localPlaylistCount').textContent = lists.length ? `${lists.length} 个歌单` : '还没有本地歌单';
    const grid = document.getElementById('localPlaylistGrid');
    if (!lists.some(p => p.id === openId)) openId = '';
    grid.innerHTML = lists.map((playlist) => `
      <div class="local-playlist-card${playlist.id === openId ? ' open' : ''}" data-id="${esc(playlist.id)}" role="button" tabindex="0" aria-controls="localPlaylistDetail" aria-expanded="${String(playlist.id === openId)}">
        <span class="local-playlist-icon" aria-hidden="true">♫</span>
        <span class="local-playlist-copy"><strong>${esc(playlist.name)}</strong><small>${playlist.items.length} 首</small></span>
        <span class="local-playlist-buttons">
          <button type="button" data-play="${esc(playlist.id)}" title="播放全部">▶</button>
          <button type="button" data-export="${esc(playlist.id)}" title="导出 M3U">⇩</button>
          <button type="button" data-rename="${esc(playlist.id)}" title="重命名">✎</button>
          <button type="button" data-delete="${esc(playlist.id)}" title="删除歌单">×</button>
        </span>
      </div>`).join('');
    CollectionConsole.playlistCards(lists);
    renderDetail(lists);
  }

  function cardFor(id) {
    return [...document.querySelectorAll('#localPlaylistGrid .local-playlist-card')].find(card => card.dataset.id === id);
  }
  function reveal(id) {
    const card = cardFor(id);
    if (!card) return;
    if (card.hidden) PlaylistWorkspace.revealLocal();
    card.focus({ preventScroll: true });
    const home = document.getElementById('mineHome');
    if (!card.getClientRects().length) {
      document.getElementById('localPlaylistBack')?.focus({preventScroll:true});
      return;
    }
    const bounds = home.getBoundingClientRect(), rect = card.getBoundingClientRect();
    if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
      home.scrollTop += rect.top - bounds.top - 8;
    }
  }
  // Slots are stable within this snapshot, even if several songs share an ID.
  // Keep the focused row mounted during wheel scrolling, including offscreen.
  let rowView;
  function mountRows(rows, items, available) {
    rows.setAttribute('role','list');
    rows.style.setProperty('--song-count',items.length);
    let pitch=0;
    function fill() {
      if (!pitch || !rows.clientHeight) return;
      const start=Math.max(0,Math.floor(rows.scrollTop/pitch)-10);
      const end=Math.min(items.length,Math.ceil((rows.scrollTop+rows.clientHeight)/pitch)+10);
      for (const row of [...rows.children]) {
        const i=Number(row.dataset.slot);
        if ((i<start || i>=end) && !row.contains(document.activeElement)) row.remove();
      }
      let node=rows.firstElementChild;
      if (node && Number(node.dataset.slot)<start) node=node.nextElementSibling;
      for (let i=start;i<end;i++) {
        if (node && Number(node.dataset.slot)===i) node=node.nextElementSibling;
        else rows.insertBefore(CollectionConsole.playlistRow(items[i],available.get(items[i].id),i,items.length),node);
      }
    }
    function restore(top=rows.scrollTop, oldPitch=pitch) {
      if (!rows.clientHeight) return;
      pitch=parseFloat(getComputedStyle(rows).getPropertyValue('--playlist-pitch'));
      rows.dataset.pitch=String(pitch);
      if (oldPitch && oldPitch!==pitch) top=Math.max(0,(top-9)*pitch/oldPitch+9);
      rows.scrollTop=top;
      fill();
    }
    function focus(index,remove=false) {
      if (!pitch || index<0 || index>=items.length) return;
      const y=9+index*pitch;
      if (y<rows.scrollTop) rows.scrollTop=y-9;
      else if (y+pitch-2>rows.scrollTop+rows.clientHeight) rows.scrollTop=y+pitch+7-rows.clientHeight;
      fill();
      const row=rows.querySelector('[data-slot="'+index+'"]');
      row?.querySelector(remove?'[data-remove-item]':'button')?.focus({preventScroll:true});
    }
    rows.addEventListener('keydown', event=>{
      const row=event.target.closest('.local-playlist-row');
      if (!row || event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
      let index=Number(row.dataset.slot);
      const remove=event.target.matches('[data-remove-item]');
      const forward=event.key==='ArrowDown' || event.key==='Home';
      if (event.key==='Tab') {
        // A wheel scroll can put a large gap between the focused row and
        // the rendered rows. Follow the snapshot order across that gap.
        if (event.shiftKey) {
          if (!remove || !available.has(items[index].id)) index--;
        } else if (remove) index++;
        if (index<0 || index>=items.length) return;
        event.preventDefault();
        focus(index,event.shiftKey ? index!==Number(row.dataset.slot) : !remove);
      } else if (forward || event.key==='ArrowUp' || event.key==='End') {
        event.preventDefault();event.stopPropagation();
        if (event.key==='Home') index=-1;
        if (event.key==='End') index=items.length;
        for (let i=0;i<items.length;i++) {
          index=(index+(forward?1:-1)+items.length)%items.length;
          if (remove || available.has(items[index].id)) return focus(index,remove);
        }
      } else if (event.key==='ArrowLeft' || event.key==='ArrowRight') {
        event.preventDefault();event.stopPropagation();
        focus(index,event.key==='ArrowRight');
      }
    });
    rows.addEventListener('scroll',fill,{passive:true});
    const size=new ResizeObserver(()=>restore());
    size.observe(rows);
    return {focus,restore,count:items.length,disconnect:()=>size.disconnect()};
  }

  function renderDetail(lists = read(), notify = true) {
    const detail = document.getElementById('localPlaylistDetail');
    if (!detail) return;
    rowView?.disconnect(); rowView=null;
    const selected = cardFor(openId);
    for (const card of document.querySelectorAll('#localPlaylistGrid .local-playlist-card')) {
      card.classList.toggle('open', card === selected);
      card.setAttribute('aria-expanded', String(card === selected));
    }
    const resolved = selected ? Core.resolve(lists, openId, state.tracks) : null;
    if (!resolved) {
      detail.hidden = true; detail.innerHTML = ''; detail.dataset.playlist = '';
      if (notify) PlaylistWorkspace.localChanged('');
      return;
    }
    const top = detail.dataset.playlist === openId ? detail.querySelector('.local-playlist-rows')?.scrollTop : 0;
    detail.dataset.playlist = openId;
    const available = new Map(resolved.live.map(({ track }) => [track.id, track]));
    const items = resolved.playlist.items;
    detail.innerHTML = `
      <header class="playlist-detail-head">
        <button id="localPlaylistBack" type="button" aria-label="返回歌单" title="返回歌单（Esc）"></button>
        <div class="playlist-detail-title"><strong title="${esc(resolved.playlist.name)}">${esc(resolved.playlist.name)}</strong>
          <small>${resolved.live.length} 首可播放${resolved.missing.length ? ` · ${resolved.missing.length} 首已失效` : ''}</small></div>
        <span class="local-detail-actions">
          <button type="button" class="primary-button playlist-play-all" id="localPlaylistPlayAll" ${resolved.live.length ? '' : 'disabled'}>播放全部</button>
          <button type="button" id="localPlaylistAdd" title="从曲库添加歌曲" ${items.length ? '' : 'hidden'}>加歌</button>
          <button type="button" class="secondary-button subtle" id="localPlaylistExport" ${resolved.live.length ? '' : 'disabled'}>导出 M3U</button>
        </span>
      </header>
      <div class="local-playlist-rows">${items.length ? '' : `
        <div class="playlist-empty">
          <strong>歌单里还没有歌曲</strong>
          <button type="button" id="playlistFirstSong">${state.tracks.length?'从曲库选歌':'导入音乐'}</button>
        </div>`}</div>`;
    CollectionConsole.playlistDetail(resolved.playlist);
    if (items.length) rowView=mountRows(detail.querySelector('.local-playlist-rows'), items, available);
    if (notify) PlaylistWorkspace.localChanged(openId);
    rowView?.restore(top || detail.querySelector('.local-playlist-rows').scrollTop);
  }

  function showDetail(id) {
    const card=cardFor(id),lists=read();
    if(!card||!lists.some(item=>item.id===id))return false;
    if (card.hidden || document.getElementById('mineView').dataset.playlistScope === 'cloud') PlaylistWorkspace.revealLocal();
    PlaylistWorkspace.rememberRows();
    openId=id;
    renderDetail(lists);
    reveal(id);
    return true;
  }

  function pickTracks(trigger) {
    const id = openId, detail = document.getElementById('localPlaylistDetail');
    const list = find(id);
    if (!list || detail.querySelector('.playlist-picker')) return;
    if (!state.tracks.length) return document.getElementById('addFiles').click();
    const capacity = Core.LIMITS.items - list.items.length;
    if (!capacity) return toast('歌单的曲目数量已达上限');
    const existing = new Set(list.items.map(t=>t.id)), selected = new Set();
    const candidates = state.tracks.filter(t=>!existing.has(t.id));
    const picker = document.getElementById('playlistPickerTemplate').content.firstElementChild.cloneNode(true);
    const field = picker.querySelector('input'), results = picker.querySelector('.playlist-candidates');
    const confirm = picker.querySelector('[data-add]');
    const rows = detail.querySelector('.local-playlist-rows'), top = rows.scrollTop;
    let matches=[], limit=0;
    function cancel() {
      picker.remove(); rows.hidden=false; rows.scrollTop=top;
      detail.querySelector('.local-detail-actions').hidden=false;
      trigger.focus({preventScroll:true});UiMotion.content(rows,-1);
    }
    function renderMore() {
      const first=limit, batch=document.createDocumentFragment();
      limit=Math.min(matches.length, first+80);
      results.querySelector('[data-more]')?.remove();
      for(let i=first;i<limit;i++){
        const song=matches[i], b=document.createElement('button');
        b.type='button'; b.dataset.songId=song.id;
        b.setAttribute('aria-pressed',String(selected.has(song.id)));
        b.innerHTML='<span><strong>'+esc(song.title)+'</strong><small>'+esc([song.artist,song.album].filter(Boolean).join(' · '))+'</small></span>';
        b.prepend(CollectionConsole.jacket(song));
        b.append(CollectionConsole.menuIcon('checked'));
        batch.append(b);
      }
      results.append(batch);
      if(limit<matches.length){
        const more=document.createElement('button');more.type='button';more.dataset.more='';
        more.textContent='再显示 '+Math.min(80,matches.length-limit)+' 首';results.append(more);
      }
    }
    function filter() {
      const terms=LibrarySearch.terms(field.value);
      matches=terms.length?candidates.filter(t=>LibrarySearch.matches(indexedLibraryText(t),terms)):candidates;
      limit=0;results.replaceChildren();results.scrollTop=0;
      if(!matches.length)results.textContent=candidates.length?'没有匹配的歌曲':'曲库里的歌曲都已在这张歌单中';
      else renderMore();
    }
    function commit() {
      if(!selected.size||id!==openId)return;
      const byId=queueTrackLookup();
      const update=Core.addItems(read(),id,Array.from(selected,x=>byId.get(x)).filter(Boolean));
      if(!update.added)return toast(update.reason==='full'?'数量超过歌单上限，请减少选择':'可用曲目已变化，请重新选择');
      if(!write(update.lists))return;
      rowView?.focus(update.playlist.items.length-update.count);
      toast('已添加 '+update.count+' 首到「'+update.playlist.name+'」');
    }
    picker.addEventListener('click',event=>{
      event.stopPropagation();
      const b=event.target.closest('button');
      if(!b)return;
      if(b===confirm)return commit();
      if(b.hasAttribute('data-cancel'))return cancel();
      if(b.hasAttribute('data-more')){
        const first=limit;renderMore();results.children[first]?.focus();return;
      }
      const key=b.dataset.songId;
      if(!key)return;
      if(selected.has(key))selected.delete(key);
      else if(selected.size>=capacity)return toast('歌单最多还可添加 '+capacity+' 首');
      else selected.add(key);
      b.setAttribute('aria-pressed',String(selected.has(key)));
      confirm.disabled=!selected.size;
      confirm.textContent=selected.size?'加入 '+selected.size+' 首':'加入歌单';
    });
    picker.addEventListener('keydown',event=>{
      if(event.isComposing||event.keyCode===229)return;
      if(event.key==='Escape'||event.key==='Enter'&&event.ctrlKey){
        event.preventDefault();event.stopPropagation();
        if(event.key==='Escape')cancel();else commit();
      }else if((event.key==='ArrowDown'||event.key==='Enter')&&event.target===field){
        event.preventDefault();event.stopPropagation();results.querySelector('button')?.focus();
      }else if(results.contains(event.target)&&['ArrowUp','ArrowDown','Home','End'].includes(event.key)){
        BrowseMenu.step(event,[field,...BrowseMenu.buttons(results)]);
      }
    });
    field.addEventListener('input',e=>{if(!e.isComposing)filter();});
    field.addEventListener('compositionend',filter);
    detail.querySelector('.local-detail-actions').hidden=true;
    rows.hidden=true;detail.append(picker);filter();
    field.focus({preventScroll:true});
    UiMotion.content(picker,1);
  }

  function onSectionClick(event) {
    if (event.target.closest('input')) return;
    const target = event.target.closest('button, .local-playlist-card');
    if (!target) return;
    const card = target.closest('.local-playlist-card');
    if (target.matches('[data-play]')) return playPlaylist(target.dataset.play);
    if (target.matches('[data-export]')) return exportPlaylist(target.dataset.export);
    if (target.matches('[data-rename]')) return renameInline(card, target.dataset.rename);
    if (target.matches('[data-delete]')) return deletePlaylist(target.dataset.delete);
    if (target.id === 'playlistFirstSong' || target.id === 'localPlaylistAdd') return pickTracks(target);
    if (target.id === 'localPlaylistBack') return PlaylistWorkspace.back();
    if (target.id === 'localPlaylistPlayAll') return playPlaylist(openId);
    if (target.id === 'localPlaylistExport') return exportPlaylist(openId);
    if (target.matches('[data-remove-item]')) {
      const index = Number(target.closest('.local-playlist-row').dataset.slot);
      const change = Core.takeItem(read(), openId, index);
      if (!change || change.removal.item.id !== target.dataset.removeItem) { render(); return; }
      const { removal } = change;
      if (write(change.lists)) {
        toast('已从歌单移除「' + removal.item.title + '」', { actionLabel:'撤销', action:() => {
          const result = Core.restoreItem(read(), removal);
          if (result.reason === 'missing') return toast('这张歌单已删除');
          if (result.reason === 'full') return toast('歌单已满，无法恢复');
          if (!result.lists || !write(result.lists) || openId !== removal.id) return;
          rowView?.focus(result.position,true);
        }});
        if (rowView) rowView.focus(Math.min(index,rowView.count-1),true);
        else document.getElementById('localPlaylistBack')?.focus({preventScroll:true});
      }
      return;
    }
    if (target.matches('[data-play-index]')) {
      const track = state.tracks.find((entry) => entry.id === target.dataset.playIndex);
      const index = state.tracks.indexOf(track);
      if (index >= 0) { switchView('player'); selectTrack(index, true); }
      return;
    }
    if (card) {
      if(openId!==card.dataset.id)showDetail(card.dataset.id);
      else PlaylistWorkspace.close();
    }
  }

  function createPlaylist() {
    const input = document.getElementById('localPlaylistName');
    const { lists, playlist } = Core.create(read(), input.value);
    if (!playlist) return toast('歌单数量已达上限（50 个）');
    if (!write(lists)) return;
    PlaylistWorkspace.revealLocal();
    input.value = '';
    const menu = input.closest('details');
    if (menu) menu.open = false;
    showDetail(playlist.id);
  }

  const visibleCards = () => [...document.querySelectorAll('#localPlaylistGrid .local-playlist-card:not([hidden])')];
  function focusAfterEdit(index) {
    // The grid observer reapplies the current filter after render().
    queueMicrotask(()=>{
      const cards=visibleCards();
      const next=cards[Math.min(index,cards.length-1)];
      if (next) reveal(next.dataset.id);
      else if (document.getElementById('playlistSearch').value) PlaylistWorkspace.focusSearch();
      else document.querySelector('.playlist-create-menu summary')?.focus({preventScroll:true});
    });
  }

  function renameInline(card, id) {
    const index=visibleCards().indexOf(card);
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
    let finished = false;
    function finish(save, restoreFocus) {
      if (finished) return;
      finished = true;
      const changed = save && input.value.trim() && input.value.trim() !== current.name;
      if (!changed || !write(Core.rename(read(), id, input.value))) render();
      if (restoreFocus) focusAfterEdit(index);
    }
    input.addEventListener('keydown', event => {
      if (event.isComposing || event.keyCode === 229 || !['Enter','Escape'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      finish(event.key === 'Enter', true);
    });
    input.addEventListener('blur', () => finish(true, false));
  }

  function deletePlaylist(id) {
    const lists = read();
    const index = lists.findIndex(entry => entry.id === id);
    if (index < 0) return;
    const playlist = lists[index];
    const visibleIndex=visibleCards().findIndex(card=>card.dataset.id===id);
    if (!write(Core.remove(lists, id))) return;
    focusAfterEdit(visibleIndex);
    toast(`已删除「${playlist.name}」`, { actionLabel: '撤销', action: () => {
      const current = read();
      if (current.some(entry => entry.id === id)) return;
      if (current.length >= Core.LIMITS.playlists) return toast('歌单已满，无法恢复');
      current.splice(Math.min(index, current.length), 0, playlist);
      if (write(current)) queueMicrotask(()=>{
        if (cardFor(id)?.getClientRects().length) reveal(id);
      });
    }});
  }

  function playPlaylist(id) {
    const resolved = Core.resolve(read(), id, state.tracks);
    if (!resolved || !resolved.live.length) return toast('这个歌单没有可播放的歌曲');
    replacePlayQueue(resolved.live.slice(1).map(({ track }) => track.id));
    switchView('player');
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

  function addSong(song, {id, name}) {
    const result = id ? Core.addItem(read(), id, song) : Core.create(read(), name, Date.now(), [song]);
    if (!result.playlist) {
      const reasons = { duplicate:'这首歌已经在这个歌单里', full:'歌单的曲目数量已达上限',
        missing:'这张歌单已删除', invalid:'无法添加这首歌' };
      return { ok:false, message:reasons[result.reason] || '歌单数量已达上限（50 个）' };
    }
    if (!write(result.lists)) return { ok:false, message:'歌单保存失败，请检查可用空间' };
    const label = '「' + result.playlist.name + '」';
    return { ok:true, message:id ? '已添加到' + label : '已创建' + label + '并添加歌曲' };
  }

  // ---- 队列“存为歌单” ----
  function saveQueue() {
    const tracks = QueueView.indexTracks(state.tracks);
    const items = state.playQueue.map((slot) => tracks.get(QueueView.slotTrackId(slot))).filter(Boolean);
    const current = state.tracks[state.current];
    if (current) items.unshift(current);
    if (!items.length) return toast('队列为空，没有可保存的歌曲');
    const now = Date.now();
    const { lists, playlist } = Core.create(read(), `队列 ${new Date(now).toLocaleDateString('zh-CN')}`, now, items);
    if (!playlist) return toast('歌单数量已达上限（50 个）');
    if (write(lists.playlists)) toast(`已把 ${playlist.items.length} 首歌存为「${playlist.name}」，在我的歌单里查看`);
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindSection();
    render();
    document.getElementById('localPlaylistCreate')?.addEventListener('click', createPlaylist);
    document.getElementById('queueSavePlaylist')?.addEventListener('click', saveQueue);
    document.addEventListener('ripple:local-playlists', render);
  });

  function closeDetail(notify=true){
    if(!openId)return;
    openId='';
    renderDetail([],notify);
  }
  window.LocalPlaylistsUI = { addSong, saveQueue, render, read, showDetail, closeDetail,
    restoreRows:(top,pitch)=>rowView?.restore(top,pitch),
    refreshDetail:()=>{if(openId)renderDetail();} };
})();

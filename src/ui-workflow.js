/* Fast settings and local song actions. Popovers use the browser top layer. */
(() => {
  'use strict';
  const PIN_KEY = 'ripple-settings-pins', RECENT_KEY = 'ripple-settings-recent';
  let ready = false, panel, header, finder, search, results, finderButton, songMenu, catalog = [];
  let pins = [], recent = [], songId = '', returnTarget, resizeFrame = 0;
  const glyph = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';
  const shown = element => element?.matches(':popover-open');
  const button = (label, className) => { const node = document.createElement('button'); node.type = 'button'; node.className = className; node.textContent = label; return node; };
  const bounded = (raw, limit) => [...new Set(Array.isArray(raw) ? raw.map(NavCore.destination).filter(id => catalog.some(entry => entry.id === id)) : [])].slice(0, limit);
  function read(key, fallback, limit) { try { const raw = localStorage.getItem(key); return bounded(raw === null ? fallback : JSON.parse(raw), limit); } catch { return bounded(fallback, limit); } }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); window.AdvancedListening?.saveSnapshot(); return true; }
    catch { toast('快捷设置未能保存，请释放存储空间后重试'); return false; }
  }
  function positionFinder() {
    const bounds=panel.getBoundingClientRect(),anchor=header.getBoundingClientRect();
    SurfaceGeometry.place(finder,{...anchor.toJSON(),right:bounds.right-14},{width:Math.min(496,bounds.width-28)});
  }
  function togglePin(id) {
    const exists = pins.includes(id);
    if (!exists && pins.length >= 8) { toast('最多收藏 8 个设置；取消一个后可以继续添加'); return; }
    const next = exists ? pins.filter(value => value !== id) : [...pins, id];
    if (!save(PIN_KEY, next)) return;
    pins = next; renderFinder();
    [...results.querySelectorAll('.finder-pin')].find(node => node.dataset.destination === id)?.focus({ preventScroll: true });
  }
  function remember(id) {
    // Recent setting destinations are interaction history; honor private mode.
    if (window.ExperienceTools?.privateMode()) return;
    const next = bounded([id, ...recent], 6);
    if (save(RECENT_KEY, next)) recent = next;
  }
  function addFinderGroup(title, entries) {
    if (!entries.length) return;
    const label = document.createElement('p'); label.className = 'workflow-group'; label.textContent = title; results.append(label);
    for (const entry of entries) {
      const row = document.createElement('div'); row.className = 'finder-row';
      const go = button('', 'finder-go'); go.dataset.destination = entry.id;
      const titleNode = document.createElement('strong'); titleNode.textContent = entry.label;
      const category = document.createElement('small'); category.textContent = entry.category;
      go.append(titleNode, category);
      go.addEventListener('click', () => { dismiss(false); UiLayout.openDestination(entry.id); });
      const pin = button(pins.includes(entry.id) ? '★' : '☆', 'finder-pin'); pin.dataset.destination = entry.id;
      pin.setAttribute('aria-label', `${pins.includes(entry.id) ? '取消收藏' : '收藏'}${entry.label}`);
      pin.setAttribute('aria-pressed', String(pins.includes(entry.id))); pin.addEventListener('click', () => togglePin(entry.id));
      row.append(go, pin); results.append(row);
    }
  }
  function renderFinder() {
    results.replaceChildren();
    const query = search.value.trim().toLocaleLowerCase();
    const byIds = ids => ids.map(id => catalog.find(entry => entry.id === id)).filter(Boolean);
    if (query) {
      const matches = catalog.filter(entry => `${entry.label} ${entry.category} ${entry.keywords}`.toLocaleLowerCase().includes(query));
      addFinderGroup(`找到 ${matches.length} 个设置`, matches);
      if (!matches.length) { const empty = document.createElement('p'); empty.className = 'workflow-empty'; empty.textContent = '没有找到设置，试试“歌词”“EQ”或“缓存”'; results.append(empty); }
    } else {
      addFinderGroup('常用设置', byIds(pins));
      addFinderGroup('最近使用', byIds(recent.filter(id => !pins.includes(id))));
      addFinderGroup('更多设置', catalog.filter(entry => !pins.includes(entry.id) && !recent.includes(entry.id)));
    }
    finder.querySelector('.finder-hint').textContent = `★ 收藏 ${pins.length}/8 · ↑↓ 选择 · Esc 返回`;
  }
  function openFinder() {
    search.value = ''; renderFinder(); finder.showPopover(); positionFinder(); finderButton.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => search.focus({ preventScroll: true }));
  }
  function dismiss(restoreFocus = true) {
    if (shown(finder)) { finder.hidePopover(); if (restoreFocus) finderButton.focus({ preventScroll: true }); }
    if (shown(songMenu)) { songMenu.hidePopover(); if (restoreFocus) restoreSongFocus(); }
  }
  function finderKey(event) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); return; }
    const rows = [...results.querySelectorAll('.finder-go')];
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation();
      const index = rows.indexOf(document.activeElement), direction = event.key === 'ArrowDown' ? 1 : -1;
      const next = index < 0 ? (direction > 0 ? 0 : rows.length - 1) : (index + direction + rows.length) % rows.length;
      rows[next]?.focus({ preventScroll: true });
      const item = rows[next]?.getBoundingClientRect(), bounds = results.getBoundingClientRect();
      if (item?.top < bounds.top) results.scrollTop -= bounds.top - item.top;
      else if (item?.bottom > bounds.bottom) results.scrollTop += item.bottom - bounds.bottom;
    } else if (event.key === 'Enter') {
      const target = event.target === search ? rows[0] : event.target.closest('button');
      if (target && !target.disabled) { event.preventDefault(); event.stopPropagation(); target.click(); }
    }
  }
  function installCommands() {
    const list = document.getElementById('commandList');
    const groups = [ ['页面', ['player','library','online','mine']], ['播放', ['toggle-play','continue','queue','lyrics','desktop-lyrics']], ['工具', ['settings','personal-atmospheres','backup-settings','import','radio']] ];
    for (const [label, ids] of groups) {
      const heading = document.createElement('p'); heading.className = 'command-group'; heading.dataset.commandGroup = label; heading.textContent = label; list.append(heading);
      for (const id of ids) { const row = list.querySelector(`[data-command="${id}"]`); if (row) { row.dataset.commandGroup = label; list.append(row); } }
    }
    const heading = document.createElement('p'); heading.className = 'command-group'; heading.dataset.commandGroup = '设置'; heading.textContent = '直达设置'; list.append(heading);
    for (const entry of catalog) {
      const row = button('', ''); row.dataset.command = `destination:${entry.id}`; row.dataset.commandGroup = '设置'; row.dataset.keywords = `${entry.label} ${entry.category} ${entry.keywords}`;
      const icon = document.createElement('i'); icon.textContent = '⌕'; icon.setAttribute('aria-hidden','true');
      const copy = document.createElement('span'), title = document.createElement('strong'), subtitle = document.createElement('small');
      title.textContent = entry.label; subtitle.textContent = entry.category; copy.append(title,subtitle); row.append(icon,copy); list.append(row);
    }
    list.querySelectorAll('[data-command]').forEach((row,index) => { row.id = `command-option-${index}`; row.setAttribute('role','option'); row.setAttribute('aria-selected','false'); row.tabIndex = -1; });
  }
  function restoreSongFocus() {
    if (returnTarget?.isConnected) returnTarget.focus({ preventScroll: true });
    else {
      const index = state.tracks.findIndex(track => track.id === songId);
      document.querySelector(`#trackList .track-row[data-index="${index}"] .row-more`)?.focus({ preventScroll: true });
    }
  }
  function songAction(action) {
    const index = state.tracks.findIndex(track => track.id === songId), song = state.tracks[index];
    dismiss(false); if (!song) return;
    if (action === 'play') { selectTrack(index, true); openPlayDestination(); }
    else if (action === 'next') { queueLibraryNext(index); restoreSongFocus(); }
    else if (action === 'like') { toggleTrackLike(song); toast(state.liked.has(song.id) ? '已收藏歌曲' : '已取消收藏'); restoreSongFocus(); }
    else if (action === 'artist') { switchView('library'); const input = document.getElementById('librarySearch'); input.value = song.artist || ''; renderTrackList(); input.focus({ preventScroll: true }); }
    else if (action === 'copy') { navigator.clipboard.writeText(`${song.title}\n${song.artist || '未知歌手'}\n${song.album || '未知专辑'}`).then(() => toast('歌曲信息已复制'), () => toast('无法访问剪贴板')); restoreSongFocus(); }
    else if (action === 'playlist') { window.LocalPlaylistsUI?.openAddMenu(song, returnTarget); }
  }
  function openSongMenu(row, point, trigger = row) {
    const song = state.tracks[Number(row.dataset.index)]; if (!song) return;
    songId = song.id; returnTarget = trigger; songMenu.replaceChildren();
    if (trigger.hasAttribute('aria-haspopup')) trigger.setAttribute('aria-expanded','true');
    const title = document.createElement('header'), name = document.createElement('strong'), artist = document.createElement('small'); name.textContent = song.title; artist.textContent = song.artist || '未知歌手'; title.append(name,artist); songMenu.append(title);
    const actions = [['play','立即播放','▶'],['next','下一首播放','↪'],['like',state.liked.has(song.id)?'取消收藏':'收藏歌曲','♡'],['artist','在曲库查找歌手','⌕'],['copy','复制歌曲信息','▣'],...(window.LocalPlaylistsUI?[['playlist','添加到歌单','＋']]:[])];
    for (const [action,label,icon] of actions) { const node = button('', 'song-menu-action'); node.dataset.action = action; node.setAttribute('role','menuitem'); const symbol = document.createElement('span'); symbol.textContent = icon; symbol.setAttribute('aria-hidden','true'); const copy = document.createElement('span'); copy.textContent = label; node.append(symbol,copy); node.disabled = action === 'next' && state.tracks[state.current]?.id === song.id; node.addEventListener('click',()=>songAction(action)); songMenu.append(node); }
    songMenu.style.left = '12px'; songMenu.style.top = '12px'; songMenu.showPopover();
    const width=songMenu.offsetWidth,height=songMenu.offsetHeight,anchor=trigger.getBoundingClientRect();
    const x=point?.x??anchor.right,y=point?.y??anchor.bottom+6;
    const left=Math.max(12,Math.min(point?.x??x-width,innerWidth-width-12));
    const top=Math.max(12,Math.min(y,innerHeight-height-12));
    songMenu.style.left=left+'px';songMenu.style.top=top+'px';
    songMenu.style.setProperty('--popup-x',Math.max(0,Math.min(width,x-left))+'px');
    songMenu.style.setProperty('--popup-y',Math.max(0,Math.min(height,y-top))+'px');
    requestAnimationFrame(() => songMenu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true }));
  }
  function menuKey(event) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); return; }
    if (event.key === 'Tab') { dismiss(); return; }
    if (event.key === 'Enter' && event.target.closest('button')) { event.preventDefault(); event.stopPropagation(); event.target.closest('button').click(); return; }
    if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); const rows = [...songMenu.querySelectorAll('button:not(:disabled)')], index = rows.indexOf(document.activeElement); const next = event.key==='Home'?0:event.key==='End'?rows.length-1:(index + (event.key==='ArrowDown'?1:-1) + rows.length)%rows.length; rows[next]?.focus(); }
  }
  function install(settingsPanel, settingsHeader) {
    if (ready) return; ready = true; panel = settingsPanel; header = settingsHeader; catalog = UiLayout.catalog();
    pins = read(PIN_KEY, ['audio:.eq-setting','interface:#listeningTools','visual:.scenes'],8); recent = read(RECENT_KEY,[],6);
    finderButton = button('', 'icon-button settings-search-toggle'); finderButton.id='settingsSearchToggle'; finderButton.innerHTML=glyph; finderButton.title='查找与收藏设置'; finderButton.setAttribute('aria-label',finderButton.title); finderButton.setAttribute('aria-haspopup','dialog'); finderButton.setAttribute('aria-controls','settingsFinder'); finderButton.setAttribute('aria-expanded','false'); header.querySelector('.panel-title-actions').insertBefore(finderButton,document.getElementById('closePanel'));
    finder = document.createElement('div'); finder.id='settingsFinder'; finder.className='workflow-popover settings-finder'; finder.setAttribute('popover','auto'); finder.setAttribute('role','dialog'); finder.setAttribute('aria-label','查找与收藏设置');
    finder.innerHTML='<label class="finder-search"><span aria-hidden="true">⌕</span><input type="search" maxlength="80" placeholder="查找歌词、EQ、场景或缓存…" aria-label="查找设置" aria-controls="settingsSearchResults" autocomplete="off" id="settingsSearch" /></label><div class="finder-results" id="settingsSearchResults"></div><p class="finder-hint"></p>';
    header.append(finder); search=finder.querySelector('input'); results=finder.querySelector('.finder-results'); finderButton.addEventListener('click',()=>shown(finder)?dismiss():openFinder()); search.addEventListener('input',()=>{renderFinder();results.scrollTop=0;}); finder.addEventListener('keydown',finderKey); finder.addEventListener('toggle',()=>finderButton.setAttribute('aria-expanded',String(shown(finder))));
    songMenu=document.createElement('div'); songMenu.id='songActionMenu'; songMenu.className='workflow-popover song-action-menu'; songMenu.setAttribute('popover','auto'); songMenu.setAttribute('role','menu'); songMenu.setAttribute('aria-label','歌曲操作'); document.body.append(songMenu); songMenu.addEventListener('keydown',menuKey);
    songMenu.addEventListener('toggle',()=>{if(!shown(songMenu)&&returnTarget?.hasAttribute('aria-haspopup'))returnTarget.setAttribute('aria-expanded','false');});
    const library=document.getElementById('trackList');
    library.addEventListener('contextmenu',event=>{const row=event.target.closest('.track-row[data-index]');if(!row)return;event.preventDefault();openSongMenu(row,{x:event.clientX,y:event.clientY});});
    library.addEventListener('click',event=>{const trigger=event.target.closest('.row-more');if(!trigger)return;event.preventDefault();event.stopImmediatePropagation();openSongMenu(trigger.closest('.track-row'),null,trigger);},true);
    library.addEventListener('keydown',event=>{const row=event.target.closest('.track-row[data-index]');if(!row)return;const more=event.target.closest('.row-more');if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'||more&&['Enter',' '].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();openSongMenu(row,null,more||row);}},true);
    window.addEventListener('resize',()=>{if(resizeFrame)return;resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;if(shown(finder))positionFinder();if(shown(songMenu))dismiss();});});
    installCommands();
  }
  window.UiWorkflow = { install, remember, dismiss, categoryChanged:()=>{if(shown(finder))dismiss(false);}, menuOpen:()=>shown(finder)||shown(songMenu), inspect:()=>({pins:[...pins],recent:[...recent],catalog:catalog.length,finderOpen:shown(finder),songMenuOpen:shown(songMenu)}) };
})();

(function (root) {
  'use strict';
  const choices = [
    ['default', '分类默认', '保留当前分类的原有顺序'],
    ['title', '歌名', '按名称排列，数字按大小排序'],
    ['artist', '歌手', '按歌手名称排列'],
    ['album', '专辑', '按专辑名称排列'],
    ['duration', '时长', '优先显示较长的歌曲'],
    ['added', '添加时间', '优先显示最近添加的歌曲']
  ];
  const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
  const KEY = 'ripple-library-order';
  function normalize(raw) {
    const key = choices.some(([key]) => key === raw?.key) ? raw.key : 'default';
    return { key, direction: key !== 'default' && raw?.direction === 'desc' ? 'desc' : 'asc' };
  }
  function value(track, key) {
    if (key === 'duration' || key === 'added') {
      const number = Number(track?.[key === 'added' ? 'addedAt' : key]);
      return Number.isFinite(number) && number > 0 ? number : null;
    }
    const text = String(track?.[key] || '').normalize('NFKC').trim();
    return !text || ['未知歌手', '未知专辑', '未知歌曲'].includes(text) ? null : text;
  }
  function sort(rows, raw) {
    const order = normalize(raw);
    if (order.key === 'default') return rows.slice();
    const direction = order.direction === 'desc' ? -1 : 1;
    // Sort a separate projection. Imported indexes, the playing track and
    // queued stable IDs must never change when the visible order changes.
    return rows.map((row, ordinal) => ({ row, ordinal, value: value(row.track, order.key) }))
      .sort((a, b) => {
        if (a.value === null || b.value === null) {
          if (a.value !== b.value) return a.value === null ? 1 : -1;
        } else {
          const comparison = typeof a.value === 'number' ? a.value - b.value : collator.compare(a.value, b.value);
          if (comparison) return comparison * direction;
        }
        return a.ordinal - b.ordinal;
      }).map(entry => entry.row);
  }
  function totalDuration(rows) {
    let seconds = 0, unknown = 0;
    for (const { track } of rows) {
      const duration = value(track, 'duration');
      if (duration === null) unknown++; else seconds += duration;
    }
    return { seconds, unknown };
  }
  function durationLabel(rows) {
    if (!rows.length) return '';
    const { seconds, unknown } = totalDuration(rows);
    if (!seconds) return '时长待读取';
    const minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
    const label = hours ? `${hours} 小时 ${minutes % 60} 分` : minutes ? `${minutes} 分` : `${Math.floor(seconds)} 秒`;
    return `${unknown ? '已知时长 ' : ''}${label}`;
  }
  const api = { choices, normalize, sort, totalDuration, durationLabel };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  let trigger, reverse, menu, installed = false, resizeFrame = 0;
  const open = () => !!menu?.matches(':popover-open');
  function dismiss(focus = false) {
    cancelAnimationFrame(resizeFrame); resizeFrame=0;
    if (!open()) return;
    menu.hidePopover(); trigger.setAttribute('aria-expanded', 'false');
    if (focus && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
  }
  function position() {
    if (!open()) return;
    const ceiling = ($('.titlebar')?.getBoundingClientRect().bottom || 56) + 12;
    const width=302, gap=8, anchor=trigger.getBoundingClientRect();
    const parent=trigger.closest('.browse-menu-popover')?.getBoundingClientRect();
    const side=!!parent&&(parent.left>=width+gap+12||innerWidth-parent.right>=width+gap+12);
    const target=side?{left:parent.left,right:parent.right,top:anchor.top,bottom:anchor.bottom}:anchor;
    SurfaceGeometry.place(menu,target,{width,gap,ceiling,side});
  }
  function followPosition(){
    if(resizeFrame||!open()||document.hidden)return;
    resizeFrame=requestAnimationFrame(()=>{
      resizeFrame=0;
      position();
      if(SurfaceGeometry.anchorMoving(trigger))followPosition();
    });
  }
  function sync() {
    if (!installed) return;
    const order = normalize(state.libraryOrder);
    // All four indexes have a playable set of songs. Changing its order
    // affects Play All, gallery tiles and the songs inside each group.
    const groups = !state.libraryGroup && Object.hasOwn(collectionGroupLabels, state.libraryFacet);
    const label = choices.find(([key]) => key === order.key)[1];
    trigger.querySelector('span').textContent = `${groups ? '曲目排序' : '排序'} · ${label}`;
    trigger.title = groups ? '调整分组内的歌曲与播放顺序，分类卡片仍按歌曲数量排列' : '调整当前歌曲列表的顺序';
    trigger.setAttribute('aria-label', `歌曲排序：${label}${order.key === 'default' ? '' : order.direction === 'desc' ? '，降序' : '，升序'}`);
    reverse.disabled = order.key === 'default';
    reverse.textContent = order.direction === 'desc' ? '↓' : '↑';
    reverse.title = order.direction === 'desc' ? '当前为降序，点击切换升序' : '当前为升序，点击切换降序';
    reverse.setAttribute('aria-label', reverse.title);
    for (const button of menu.querySelectorAll('[data-order]')){
      const active=button.dataset.order===order.key;
      button.setAttribute('aria-checked',String(active));
      const description=button.querySelector('small');
      const text=active&&order.key!=='default'?
        order.key==='duration'?(order.direction==='desc'?'从长到短':'从短到长'):
        order.key==='added'?(order.direction==='desc'?'从新到旧':'从旧到新'):
        order.direction==='desc'?'按名称降序':'按名称升序':button.title;
      if(description.textContent!==text)description.textContent=text;
    }
  }
  function apply(raw) {
    state.libraryOrder = normalize(raw);
    try { localStorage.setItem(KEY, JSON.stringify(state.libraryOrder)); } catch { toast('排序已应用，本次无法保存偏好'); }
    renderTrackList(); sync();
  }
  function install() {
    if (installed) return; installed = true;
    trigger = $('#librarySort'); reverse = $('#librarySortReverse');
    menu = document.createElement('div'); menu.id = 'librarySortMenu'; menu.className = 'library-sort-menu';
    menu.setAttribute('popover', 'auto'); menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', '歌曲排序方式');
    const heading=document.createElement('h3');
    heading.textContent='歌曲排序';menu.append(heading);
    for (const [key, label, note] of choices) {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.order = key;
      button.setAttribute('role', 'menuitemradio'); button.setAttribute('aria-checked', 'false');
      const title = document.createElement('strong'), description = document.createElement('small');
      title.textContent = label; description.textContent = note; button.append(title, description); menu.append(button);
      button.title = note; button.setAttribute('aria-description', note);
      button.addEventListener('click', () => {
        const direction = key === state.libraryOrder.key ? state.libraryOrder.direction : ['duration', 'added'].includes(key) ? 'desc' : 'asc';
        apply({ key, direction }); dismiss(true);
      });
    }
    document.body.append(menu);
    trigger.addEventListener('click', () => {
      if (open()) { dismiss(); return; }
      UiTransportMenus?.dismiss(false); menu.style.left = '12px'; menu.style.top = '12px';
      menu.showPopover(); trigger.setAttribute('aria-expanded', 'true'); position();
      menu.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true });
      followPosition();
    });
    reverse.addEventListener('click', () => apply({ key: state.libraryOrder.key, direction: state.libraryOrder.direction === 'asc' ? 'desc' : 'asc' }));
    menu.addEventListener('toggle', () => {
      trigger.setAttribute('aria-expanded', String(open()));
      if(!open()){cancelAnimationFrame(resizeFrame);resizeFrame=0;}
    });
    window.addEventListener('keydown', event => {
      if (!open()) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); dismiss(true); }
      else if (event.key === 'Tab') dismiss(true);
      else if (['Enter', ' '].includes(event.key) && menu.contains(document.activeElement)) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (!event.repeat) document.activeElement.closest('button')?.click();
      }
      else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault(); event.stopImmediatePropagation();
        const items = [...menu.querySelectorAll('button')], index = items.indexOf(document.activeElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus({ preventScroll: true }); items[next]?.scrollIntoView({ block: 'nearest' });
      }
    }, true);
    window.addEventListener('resize',followPosition,{passive:true});
    new ResizeObserver(followPosition).observe(trigger);
    document.addEventListener('scroll', event => { if (open() && !menu.contains(event.target)) position(); }, true);
    // Track invalidation only for an open menu. Reading the bounds of a
    // collapsed sort action otherwise forces layout for every class change.
    const owner=new MutationObserver(()=>{
      if(!open())return;
      if (state.activeView !== 'library' || !trigger.getClientRects().length
        || document.querySelector('#effectPanel.open,#queueDrawer.open,#trackDetailOverlay.show,#commandCenter.show,#shortcutOverlay.show')) dismiss();
    });
    menu.addEventListener('beforetoggle',event=>{
      if(event.newState==='open')owner.observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','data-view','hidden']});
      else owner.disconnect();
    });
    sync();
  }
  root.LibraryOrder = { ...api, install, sync, menuOpen: open, dismiss };
})(typeof window !== 'undefined' ? window : globalThis);

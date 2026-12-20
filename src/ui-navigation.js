(function (root) {
  'use strict';
  const pages = ['player', 'library', 'online', 'mine'];
  function createHistory(initial = 'player', limit = 24) {
    const entries = [pages.includes(initial) ? initial : 'player']; let cursor = 0;
    const cap = Math.max(2, Math.min(64, Number(limit) || 24));
    const snapshot = () => ({ entries: entries.slice(), cursor, current: entries[cursor], canBack: cursor > 0, canForward: cursor < entries.length - 1 });
    function visit(page) {
      if (!pages.includes(page) || entries[cursor] === page) return snapshot();
      entries.splice(cursor + 1); entries.push(page);
      if (entries.length > cap) entries.splice(0, entries.length - cap);
      cursor = entries.length - 1; return snapshot();
    }
    function move(direction) { cursor = Math.max(0, Math.min(entries.length - 1, cursor + (direction < 0 ? -1 : 1))); return snapshot(); }
    return { visit, move, snapshot };
  }
  if (typeof module === 'object' && module.exports) { module.exports = { createHistory }; return; }
  let history, back, forward, ready = false;
  function sync() {
    if (!ready) return;
    const value = history.snapshot(); back.disabled = !value.canBack; forward.disabled = !value.canForward;
  }
  function visit(page) { if (ready) { history.visit(page); sync(); } }
  function move(direction) {
    if (!ready) return false;
    const previous = history.snapshot(), next = history.move(direction);
    if (previous.cursor === next.cursor) return false;
    switchView(next.current, { history: false }); sync(); return true;
  }
  function installRail(row) {
    const aside=document.querySelector('aside.sidebar');
    if(!aside)return;
    const toggle=document.createElement('button');
    toggle.id='foldSidebar';toggle.type='button';
    toggle.innerHTML='<svg class="ui-glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.25" width="18" height="15.5" rx="3"/><path d="M9 4.5v15m7.5-10-2.5 2.5 2.5 2.5"/></svg>';
    row.append(toggle);
    const key='ripple-narrow-navigation';
    const links=Array.from(aside.querySelectorAll('.nav-item'),button=>({
      button,label:button.querySelector('span:not(.nav-icon):not(.nav-count)')?.textContent.trim()||button.textContent.trim(),
      title:button.title
    }));
    function apply(narrow,save){
      document.body.classList.toggle('nav-rail',narrow);
      toggle.setAttribute('aria-expanded',String(!narrow));
      toggle.setAttribute('aria-label',toggle.title=narrow?'展开侧栏':'收起侧栏');
      for(const {button,label,title} of links){
        button.title=narrow?label:title;
        if(narrow)button.setAttribute('aria-label',label);
        else button.removeAttribute('aria-label');
      }
      if(save){
        try{localStorage.setItem(key,narrow?'1':'0');}catch{}
        root.UiMotion?.updateIndicator?.(true);
        if(typeof requestVisualPreview==='function')requestVisualPreview();
      }
    }
    let saved=false;
    try{saved=localStorage.getItem(key)==='1';}catch{}
    apply(saved,false);
    toggle.onclick=()=>apply(!document.body.classList.contains('nav-rail'),true);
    // Reuse the existing disclosures and their keyboard behaviour. A compact
    // shortcut opens its target even if it was expanded before folding.
    aside.addEventListener('click',event=>{
      const summary=event.target.closest('details>summary');
      if(!summary||!document.body.classList.contains('nav-rail'))return;
      event.preventDefault();event.stopPropagation();
      apply(false,true);
      summary.parentElement.open=true;
      summary.focus({preventScroll:true});
      summary.parentElement.scrollIntoView({block:'nearest'});
    },true);
  }
  function install() {
    if (ready) return; ready = true; history = createHistory(state.activeView);
    const row = document.createElement('div'); row.className = 'navigation-history'; row.setAttribute('aria-label', '页面历史导航');
    for (const [id, label, symbol, direction] of [['pageBack', '返回上一页 (Alt+←)', '←', -1], ['pageForward', '前进一页 (Alt+→)', '→', 1]]) {
      const button = document.createElement('button'); button.type = 'button'; button.id = id; button.textContent = symbol; button.title = label; button.setAttribute('aria-label', label);
      button.addEventListener('click', () => move(direction)); row.append(button);
      if (direction < 0) back = button; else forward = button;
    }
    document.querySelector('.sidebar nav').before(row); installRail(row); sync();
    window.addEventListener('keydown', event => {
      if (!event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      if (event.target.closest('input,textarea,select,[contenteditable=true]')
        || document.querySelector('#effectPanel.open,#queueDrawer.open,#trackDetailOverlay.show,#shortcutOverlay.show,#commandCenter.show,#matchingDialog[open],#streamLoading.show,#creativeStudio[open],#creativeDesk:not([hidden])')
        || window.ListeningStudio?.inspect().menuOpen || UiWorkflow.menuOpen() || UiTransportMenus.menuOpen() || LibraryOrder.menuOpen()) return;
      event.preventDefault(); event.stopImmediatePropagation(); move(event.key === 'ArrowLeft' ? -1 : 1);
    }, true);
  }
  root.UiNavigation = { install, visit, move, inspect: () => history?.snapshot() };
})(typeof window !== 'undefined' ? window : globalThis);

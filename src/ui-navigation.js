(function (root) {
  'use strict';
  const pages = ['player', 'library', 'online', 'mine'];
  function createHistory(initial = 'player', limit = 24) {
    // The optional return action belongs to one departure. It is consumed
    // on Back, never serialized or carried into a new history branch.
    const entries = [{page:pages.includes(initial) ? initial : 'player'}]; let cursor = 0;
    const cap = Math.max(2, Math.min(64, Number(limit) || 24));
    const snapshot = () => ({ entries: entries.map(item=>item.page), cursor, current: entries[cursor].page, canBack: cursor > 0, canForward: cursor < entries.length - 1 });
    function visit(page, onBack) {
      const action=typeof onBack==='function'?onBack:null;
      if (!pages.includes(page) || (entries[cursor].page===page&&!action)) return snapshot();
      entries[cursor].onBack=action;
      entries.splice(cursor + 1); entries.push({page,fromOverlay:!!action});
      if (entries.length > cap) entries.splice(0, entries.length - cap);
      cursor = entries.length - 1; return snapshot();
    }
    function move(direction) { cursor = Math.max(0, Math.min(entries.length - 1, cursor + (direction < 0 ? -1 : 1))); return snapshot(); }
    function takeReturn(){
      const action=entries[cursor].onBack;
      entries[cursor].onBack=null;
      return action;
    }
    function forgetReturns(){for(const entry of entries)entry.onBack=null;}
    return { visit, move, snapshot, takeReturn, forgetReturns, fromOverlay:()=>!!entries[cursor].fromOverlay };
  }
  if (typeof module === 'object' && module.exports) { module.exports = { createHistory }; return; }
  let history, back, forward, ready = false, revision = 0;
  function sync() {
    if (!ready) return;
    const value = history.snapshot();
    back.disabled = !value.canBack&&!root.LibraryNavigation?.canBack()&&!root.PlaylistWorkspace?.canBack();
    forward.disabled = !value.canForward;
  }
  function visit(page,onBack) { if (ready) { revision++; history.visit(page,onBack); sync(); } }
  function move(direction) {
    if (!ready) return false;
    // Privacy can invalidate an overlay's content. Its parent page is still
    // the destination of Back and must not turn into an unrelated subpage.
    const fromOverlay=direction<0&&history.fromOverlay();
    if(direction<0&&!fromOverlay&&(root.LibraryNavigation?.back()||root.PlaylistWorkspace?.back()))return true;
    const previous = history.snapshot(), next = history.move(direction);
    if (previous.cursor === next.cursor) return false;
    const ticket=++revision, resume=direction<0?history.takeReturn():null;
    switchView(next.current, { history: false, localOnly:fromOverlay||history.fromOverlay() }); sync();
    if(resume)requestAnimationFrame(()=>{
      if(ticket===revision&&history.snapshot().cursor===next.cursor&&state.activeView===next.current)resume();
    });
    return true;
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
    document.addEventListener('ripple:privacy-changed',()=>{revision++;history.forgetReturns();});
    const row = document.createElement('div'); row.className = 'navigation-history'; row.setAttribute('aria-label', '页面历史导航');
    for (const [id, label, symbol, direction] of [['pageBack', '返回上一页 (Alt+←)', '←', -1], ['pageForward', '前进一页 (Alt+→)', '→', 1]]) {
      const button = document.createElement('button'); button.type = 'button'; button.id = id; button.textContent = symbol; button.title = label; button.setAttribute('aria-label', label);
      button.addEventListener('click', () => move(direction)); row.append(button);
      if (direction < 0) back = button; else forward = button;
    }
    document.querySelector('.sidebar nav').before(row); installRail(row); sync();
    window.addEventListener('keydown', event => {
      if (event.defaultPrevented||event.isComposing||document.querySelector('dialog:modal')||!event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      // A second Back during a return belongs to the restored editor, even
      // when the playback page has its own history behind the editor.
      if(event.key==='ArrowLeft'&&document.querySelector('#playerTuning:not([hidden],[data-fold])'))return;
      if (event.target.closest('input,textarea,select,[contenteditable=true]')
        || document.querySelector('#effectPanel.open,#queueDrawer.open,#trackDetailOverlay.show,#shortcutOverlay.show,#commandCenter.show,#matchingDialog[open],#streamLoading.show,#creativeStudio[open],#creativeDesk:not([hidden])')
        || window.ListeningStudio?.inspect().menuOpen || UiWorkflow.menuOpen() || UiTransportMenus.menuOpen() || LibraryOrder.menuOpen()) return;
      event.preventDefault(); event.stopImmediatePropagation(); move(event.key === 'ArrowLeft' ? -1 : 1);
    }, true);
  }
  root.UiNavigation = { install, visit, move, sync, inspect: () => history?.snapshot() };
})(typeof window !== 'undefined' ? window : globalThis);

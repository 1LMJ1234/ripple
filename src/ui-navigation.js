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
  function install() {
    if (ready) return; ready = true; history = createHistory(state.activeView);
    const row = document.createElement('div'); row.className = 'navigation-history'; row.setAttribute('aria-label', '页面历史导航');
    for (const [id, label, symbol, direction] of [['pageBack', '返回上一页 (Alt+←)', '←', -1], ['pageForward', '前进一页 (Alt+→)', '→', 1]]) {
      const button = document.createElement('button'); button.type = 'button'; button.id = id; button.textContent = symbol; button.title = label; button.setAttribute('aria-label', label);
      button.addEventListener('click', () => move(direction)); row.append(button);
      if (direction < 0) back = button; else forward = button;
    }
    document.querySelector('.sidebar nav').before(row); sync();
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

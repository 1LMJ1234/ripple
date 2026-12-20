/* Viewport-anchored transport menus, independent of glass/transform containers. */
(() => {
  'use strict';
  let ready = false, frame = 0;
  const entries = [];
  const opened = node => node.matches(':popover-open');
  const setStyle = (node, key, value) => { if (node.style[key] !== value) node.style[key] = value; };
  function position({ node, trigger, width }) {
    const anchor = trigger.getBoundingClientRect();
    if (anchor.width < 1 || anchor.height < 1 || anchor.bottom < 0 || anchor.top > innerHeight) { node.hidden = true; return; }
    const transport=['abMenu','playbackTimelineMenu'].includes(node.id)?trigger.closest?.('.transport,.mini-player'):null;
    const centre=(anchor.left+anchor.right)/2;
    const mini=trigger.id==='miniCue';
    const target=transport?{
      left:mini?centre-width/2:anchor.left,
      right:mini?centre+width/2:node.id==='playbackTimelineMenu'?anchor.left+width:anchor.right,
      top:transport.getBoundingClientRect().top,bottom:anchor.bottom
    }:anchor;
    SurfaceGeometry.place(node,target,{width,edge:16,gap:10,ceiling:68,preferred:'above'});
  }
  function sync(entry) {
    const { node, trigger } = entry;
    if (node.hidden) { if (opened(node)) node.hidePopover(); }
    else {
      if (!opened(node)) { node.showPopover(); trigger.focus({ preventScroll: true }); }
      position(entry);
      if (node.hidden && opened(node)) node.hidePopover();
    }
    trigger.setAttribute('aria-expanded', String(!node.hidden && opened(node)));
  }
  // One timeline, two entry points. Pin its position and keyboard return
  // to the trigger that opened it until the popover closes.
  function openFrom(node,trigger){
    const entry=entries.find(item=>item.node===node);
    if(!entry||!entry.triggers.includes(trigger)||trigger.disabled)return false;
    if(entry.trigger!==trigger)entry.trigger.setAttribute('aria-expanded','false');
    entry.trigger=trigger;
    entry.view=document.body.dataset.view;
    const close=node.querySelector?.('[data-popover-close]');
    if(close)close.dataset.returnFocus=trigger.id;
    node.hidden=false;
    return true;
  }
  function dismiss(restoreFocus = true) {
    cancelAnimationFrame(frame); frame = 0;
    const current = entries.find(entry => !entry.node.hidden);
    for (const entry of entries) { entry.node.hidden = true; sync(entry); }
    if (restoreFocus) current?.trigger.focus({ preventScroll: true });
  }
  function overlayOpen() { return !!document.querySelector('.effect-panel.open,.queue-drawer.open,.command-center.show,.shortcut-overlay.show,.track-detail-overlay.show,#matchingDialog[open],.lyric-stage.open,.stream-loading.show'); }
  function refresh() {
    frame = 0;
    if (document.hidden) return;
    if (entries.some(e=>!e.node.hidden&&e.view!==document.body.dataset.view) || overlayOpen()) { dismiss(false); return; }
    for (const entry of entries) if (!entry.node.hidden) sync(entry);
    if (entries.some(entry => !entry.node.hidden && SurfaceGeometry.anchorMoving(entry.trigger))) schedule();
  }
  function schedule() { if (!frame && !document.hidden && entries.some(entry => !entry.node.hidden)) frame = requestAnimationFrame(refresh); }
  function key(event) {
    const current = entries.find(entry => !entry.node.hidden); if (!current) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); dismiss(); }
    else if (event.key === 'Tab') {
      const nodes = [...current.node.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')].filter(node => node.getClientRects().length);
      const index = nodes.indexOf(document.activeElement);
      if (index < 0 || !event.shiftKey && index === nodes.length - 1 || event.shiftKey && index === 0) {
        event.preventDefault(); event.stopImmediatePropagation(); (event.shiftKey ? nodes.at(-1) : nodes[0])?.focus();
      }
    }
  }
  function install() {
    if (ready) return; ready = true;
    const sizes = new ResizeObserver(schedule);
    for (const [id, triggerId, width, label] of [['noiseMenu','noiseQuick',360,'白噪音空间'],['sleepMenu','sleepTimer',304,'定时关闭'],['abMenu','listeningToolsButton',355,'A/B 片段循环'],['playbackTimelineMenu','currentTime',460,'歌曲时间轴']]) {
      const node = document.getElementById(id), trigger = document.getElementById(triggerId);
      node.classList.add('transport-popover'); node.setAttribute('popover','manual'); node.setAttribute('role','dialog'); node.setAttribute('aria-label',label);
      const triggers=[trigger];
      if(id==='playbackTimelineMenu')triggers.push(document.getElementById('miniCue'));
      for(const control of triggers){
        control.setAttribute('aria-haspopup','dialog'); control.setAttribute('aria-controls',id); control.setAttribute('aria-expanded','false');
        sizes.observe(control);
      }
      document.body.append(node);
      const entry = { node, trigger, triggers, width, view:'player' }; entries.push(entry);
      new MutationObserver(() => { sync(entry); schedule(); }).observe(node, { attributes: true, attributeFilter: ['hidden'] });
      sizes.observe(node);
    }
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
      else schedule();
    });
    new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['class','data-view']});
    for (const node of document.querySelectorAll('#effectPanel,#queueDrawer,#commandCenter,#shortcutOverlay,#trackDetailOverlay,#matchingDialog,#lyricStage,#streamLoading')) {
      new MutationObserver(schedule).observe(node,{attributes:true,attributeFilter:['class','open']});
    }
    window.addEventListener('keydown',key,true);
  }
  window.UiTransportMenus = { install, dismiss, openFrom, menuOpen: () => entries.some(entry => !entry.node.hidden), status: () => ({ pending: !!frame }), inspect: () => entries.map(({node,trigger}) => ({id:node.id,open:opened(node),hidden:node.hidden,trigger:trigger.id,placement:node.dataset.placement})) };
})();

/* Viewport-anchored transport menus, independent of glass/transform containers. */
(() => {
  'use strict';
  let ready = false, frame = 0;
  const entries = [];
  const opened = node => node.matches(':popover-open');
  function position({ node, trigger, width }) {
    // An overflow command replaces its parent menu visually. Keep the
    // original trigger mounted so Escape returns to the same command.
    const parent=trigger.closest?.('#transportPalette');
    const anchor = (parent?document.getElementById('transportMore'):trigger).getBoundingClientRect();
    if (anchor.width < 1 || anchor.height < 1 || anchor.bottom < 0 || anchor.top > innerHeight) { node.hidden = true; return; }
    const transport=trigger.closest?.('.transport,.mini-player');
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
      const entering = !opened(node);
      if (entering) node.showPopover();
      position(entry);
      if (node.hidden && opened(node)) node.hidePopover();
      if (entering && !node.hidden) {
        // The parent palette is invisible behind the tool. Move focus once
        // on entry so arrows and Tab start inside the visible dialog.
        const group = node.querySelector?.('.console-duration,.noise-mode-switch,.listening-tool-buttons');
        const first = group?.querySelector('button:is(.active,[aria-pressed=true]):enabled') ||
          group?.querySelector('button:enabled') || node.querySelector?.('[data-popover-close]');
        (first || trigger).focus({ preventScroll: true });
      }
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
  function overlayOpen() { return !!document.querySelector('.effect-panel.open,.queue-drawer.open,.tool-overlay.show,#matchingDialog[open],body:not([data-player-shell=lyrics]) .lyric-stage.open,.stream-loading.show'); }
  function refresh() {
    frame = 0;
    if (document.hidden) return;
    if (overlayOpen()) { dismiss(false); return; }
    for (const entry of entries) if (!entry.node.hidden) sync(entry);
    if (entries.some(entry => !entry.node.hidden && SurfaceGeometry.anchorMoving(entry.trigger))) schedule();
  }
  function schedule() { if (!frame && !document.hidden && entries.some(entry => !entry.node.hidden)) frame = requestAnimationFrame(refresh); }
  // Follow the live button grid. Filtering presets and resizing the window
  // both change its rows. Moving focus never applies a new sound on its own.
  function moveChoice(event,group) {
    if(!group||event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
        !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return false;
    const current=event.target.closest('button');
    if(!current)return false;
    const nodes=[...group.querySelectorAll('button:enabled:not([data-popover-close])')].filter(n=>n.getClientRects().length);
    const at=nodes.indexOf(current);
    if(at<0)return false;
    let next;
    switch(event.key){
      case 'Home': next=nodes[0];break;
      case 'End': next=nodes.at(-1);break;
      case 'ArrowLeft': next=nodes[at-1];break;
      case 'ArrowRight': next=nodes[at+1];break;
      default: {
        const box=current.getBoundingClientRect(),x=box.left+box.width/2;
        const direction=event.key==='ArrowUp'?-1:1;
        let best=Infinity;
        for(const node of nodes){
          const r=node.getBoundingClientRect(),dy=direction*(r.top-box.top);
          if(dy<box.height/2)continue;
          const score=dy*innerWidth+Math.abs(r.left+r.width/2-x);
          if(score<best){best=score;next=node;}
        }
      }
    }
    event.preventDefault();
    if(next&&next!==current) {
      next.focus({preventScroll:true});
      next.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    return true;
  }
  function key(event) {
    if (event.isComposing || event.defaultPrevented) return;
    // Speed handles its own choice keys and placement. Let it share the
    // visible layer's Tab and Escape handling without suspending bar reflow.
    const back = event.key === 'Escape' || (event.altKey && event.key === 'ArrowLeft');
    const speed = back || event.key === 'Tab' ? document.getElementById('speedChoices') : null;
    const current = speed?.matches(':popover-open') ? speed : entries.find(entry => !entry.node.hidden)?.node;
    if (!current || current.querySelector?.('select:open')) return;
    if (back) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (current === speed) {
        speed.hidePopover();
        document.getElementById('playbackRate').focus({preventScroll:true});
      } else dismiss();
    } else if (current.contains?.(event.target) &&
      moveChoice(event,event.target.closest('.noise-mode-switch,.noise-preset-grid,.amb-picker,#sleepMenu,#abMenu .listening-tool-buttons'))) {
      event.stopImmediatePropagation();
    }
    else if (event.key === 'Tab') {
      const nodes = [...current.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')].filter(node => node.tabIndex >= 0 && node.getClientRects().length);
      const index = nodes.indexOf(document.activeElement);
      if (index < 0 || !event.shiftKey && index === nodes.length - 1 || event.shiftKey && index === 0) {
        event.preventDefault(); event.stopImmediatePropagation(); (event.shiftKey ? nodes.at(-1) : nodes[0])?.focus();
      }
    }
  }
  function install() {
    if (ready) return; ready = true;
    const sizes = new ResizeObserver(schedule);
    for (const [id, triggerId, width, label] of [['noiseMenu','noiseQuick',428,'白噪音空间'],['sleepMenu','sleepTimer',388,'睡眠定时'],['abMenu','listeningToolsButton',374,'A/B 片段循环'],['playbackTimelineMenu','currentTime',460,'歌曲时间轴']]) {
      const node = document.getElementById(id), trigger = document.getElementById(triggerId);
      node.classList.add('transport-popover'); node.setAttribute('popover','manual'); node.setAttribute('role','dialog'); node.setAttribute('aria-label',label);
      const triggers=[trigger];
      if(id==='playbackTimelineMenu')triggers.push(document.getElementById('miniCue'));
      for(const control of triggers){
        control.setAttribute('aria-haspopup','dialog'); control.setAttribute('aria-controls',id); control.setAttribute('aria-expanded','false');
        sizes.observe(control);
      }
      document.body.append(node);
      if(id==='sleepMenu')node.addEventListener?.('click',event=>{
        if(event.target.closest('[data-sleep]')&&node.hidden)trigger.focus({preventScroll:true});
      });
      const entry = { node, trigger, triggers, width }; entries.push(entry);
      new MutationObserver(() => { sync(entry); schedule(); }).observe(node, { attributes: true, attributeFilter: ['hidden'] });
      sizes.observe(node);
    }
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
      else schedule();
    });
    document.addEventListener('ripple:view-changed',({detail:{view,previousKey}})=>{
      if(view!==previousKey&&entries.some(entry=>!entry.node.hidden))dismiss(false);
    });
    new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['class']});
    for (const node of document.querySelectorAll('#effectPanel,#queueDrawer,#commandCenter,#shortcutOverlay,#trackDetailOverlay,#matchingDialog,#lyricStage,#streamLoading')) {
      new MutationObserver(schedule).observe(node,{attributes:true,attributeFilter:['class','open']});
    }
    window.addEventListener('keydown',key,true);
  }
  window.UiTransportMenus = { install, dismiss, openFrom, moveChoice, menuOpen: () => entries.some(entry => !entry.node.hidden), status: () => ({ pending: !!frame }), inspect: () => entries.map(({node,trigger}) => ({id:node.id,open:opened(node),hidden:node.hidden,trigger:trigger.id,placement:node.dataset.placement})) };
})();

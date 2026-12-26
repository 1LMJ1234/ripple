// These three sheets participate in the same focus loop as Ripple's undo
// notice and loading surface. The backdrop is inert throughout its exit.
(() => {
  'use strict';
  const mounted = new WeakMap();

  function toolOrigin(...nodes) {
    return nodes.find(node=>node && node!==document.body && node!==document.documentElement &&
      node.isConnected && !node.matches(':disabled') && !node.closest('[inert],[aria-hidden=true]') &&
      node.getClientRects().length && getComputedStyle(node).visibility==='visible');
  }
  function returnFromTool(origin,fallback) {
    const modal=window.SurfaceSystem?.activeModal();
    const target=toolOrigin(origin,fallback,document.getElementById('openPanel'),document.getElementById('play'));
    if(modal && !modal.contains(target)) {
      if(!modal.contains(document.activeElement))modal.querySelector('button:enabled,input:enabled')?.focus({preventScroll:true});
      return;
    }
    target?.focus({preventScroll:true});
  }

  function create(id,{closeButton,first=closeButton,fallback,bodyClass,onClose,back}){
    const root=document.getElementById(id);
    if(mounted.has(root))return mounted.get(root);
    const find=selector=>root.querySelector(selector);
    const panel=root.querySelector('[role=dialog]');
    let generation=0,origin=null;
    const visible=()=>root.classList.contains('show');
    function placeFocus(node,epoch=generation) {
      if(epoch===generation && visible() && SurfaceSystem.activeModal()===root) {
        (node||find(first))?.focus({preventScroll:true});
      }
    }
    function open(trigger,draw){
      if (visible()) { placeFocus(); return; }
      const token=++generation;
      origin=toolOrigin(trigger,document.activeElement,document.querySelector(fallback));
      const rect=origin?.getBoundingClientRect();
      // A small movement in the direction of the source is enough. Never
      // scale the text or animate a full-window snapshot of personal details.
      const dx=rect ? Math.max(-17,Math.min(17,(rect.x+rect.width/2-innerWidth/2)*.04)) : 0;
      const dy=rect ? Math.max(-14,Math.min(14,(rect.y+rect.height/2-innerHeight/2)*.05)) : 8;
      panel.style.setProperty('--sheet-x',dx+'px');
      panel.style.setProperty('--sheet-y',dy+'px');
      root.inert=false;
      root.setAttribute('aria-hidden','false');
      root.classList.add('show');
      if(bodyClass)document.body.classList.add(bodyClass);
      draw?.();
      placeFocus();
      requestAnimationFrame(()=>{
        if(document.activeElement===document.body)placeFocus(null,token);
      });
    }
    function close({restoreFocus=true}={}){
      if(!visible())return;
      ++generation;
      const target=origin;
      origin=null;
      root.inert=true;
      root.classList.remove('show');
      if(bodyClass)document.body.classList.remove(bodyClass);
      onClose?.();
      if(restoreFocus)returnFromTool(target,document.querySelector(fallback));
      root.setAttribute('aria-hidden','true');
    }
    find(closeButton).addEventListener('click',()=>close());
    let outside=false;
    root.addEventListener('pointerdown',e=>{outside=e.target===root&&e.button===0});
    root.addEventListener('click',e=>{
      if(e.target===root && (outside || !e.detail)) (back||close)();
      outside=false;
    });
    const api={open,close,visible,placeFocus,get origin(){return origin}};
    mounted.set(root,api);
    return api;
  }
  window.ToolDialog=Object.freeze({create});
})();

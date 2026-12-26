/* Library filters and all four gallery menus share a single disclosure.
   Keep the original button events and the document tab order inside details.
   The popup follows its anchor only while visible. */
((root)=>{
  'use strict';
  function nextIndex(key,index,count,columns=1,flow='row'){
    if(count<1)return -1;
    if(key==='Home')return 0;
    if(key==='End')return count-1;
    const horizontal=flow==='column'?columns:1,vertical=flow==='column'?1:columns;
    const step={ArrowLeft:-horizontal,ArrowRight:horizontal,ArrowUp:-vertical,ArrowDown:vertical}[key];
    if(!step)return -1;
    if(index<0)return step>0?0:count-1;
    if(columns===1)return (index+step+count)%count;
    return Math.max(0,Math.min(count-1,index+step));
  }
  if(typeof module==='object'&&module.exports){module.exports={nextIndex};return;}

  function buttons(panel){
    return Array.from(panel.querySelectorAll('button:enabled:not([hidden])'))
      .filter(b=>b.getClientRects().length>0);
  }
  function focus(button){
    button?.focus({preventScroll:true});
    button?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  }
  function step(event,items,columns=1,flow='row'){
    if(event.altKey||event.metaKey||event.ctrlKey||event.isComposing||event.defaultPrevented)return false;
    const index=nextIndex(event.key,items.indexOf(document.activeElement),items.length,columns,flow);
    if(index<0)return false;
    event.preventDefault();event.stopPropagation();focus(items[index]);return true;
  }

  // Each opening owns its listeners. Scrolling the panel itself should never
  // reposition it or force a second layout on a long list of sources.
  function follow(panel,anchor,options,close){
    const view=anchor.closest('.view');
    const life=new AbortController(),{signal}=life;
    let frame=0;
    function reposition(){
      if(signal.aborted||!panel.matches(':popover-open'))return;
      if(!anchor.getClientRects().length||anchor.closest('[inert],[aria-hidden=true]')){
        close();return;
      }
      const box=anchor.getBoundingClientRect();
      if(options.clip){
        const clip=options.clip.getBoundingClientRect();
        if(box.bottom<=clip.top||box.top>=clip.bottom||box.right<=clip.left||box.left>=clip.right){
          close();return;
        }
      }
      SurfaceGeometry.place(panel,options.anchorRect?options.anchorRect(box):box,options);
      if(SurfaceGeometry.anchorMoving(anchor))request();
    }
    function request(){
      if(!frame&&!signal.aborted)frame=requestAnimationFrame(()=>{frame=0;reposition();});
    }
    const changed=new MutationObserver(request);
    if(view)changed.observe(view,{attributes:true,attributeFilter:['class','hidden','aria-hidden']});
    const resize=new ResizeObserver(request);resize.observe(anchor);
    if(options.avoid)resize.observe(options.avoid);
    if(options.clip){
      changed.observe(options.clip,{childList:true});
      resize.observe(options.clip);
    }
    document.addEventListener('scroll',event=>{if(!panel.contains(event.target))request();},{capture:true,passive:true,signal});
    window.addEventListener('resize',request,{passive:true,signal});
    panel.addEventListener('beforetoggle',event=>{
      if(event.newState!=='closed')return;
      life.abort();cancelAnimationFrame(frame);changed.disconnect();resize.disconnect();
    },{signal});
    reposition();
  }

  let current;
  function attach(details,{width=280,columns=1,choose='button',ceiling=62,input=''}={}){
    const anchor=details.querySelector('summary'),panel=anchor.nextElementSibling;
    panel.popover='manual';panel.classList.add('browse-menu-popover');
    function close(restore=false){
      if(current===close)current=null;
      details.open=false;
      if(panel.matches(':popover-open'))panel.hidePopover();
      if(restore&&anchor.getClientRects().length)anchor.focus({preventScroll:true});
    }
    let firstKey='';
    details.addEventListener('toggle',()=>{
      if(!details.open||!anchor.getClientRects().length){firstKey='';close();return;}
      if(current!==close)current?.();
      current=close;
      if(panel.matches(':popover-open'))return;
      panel.showPopover();
      follow(panel,anchor,{width,ceiling},close);
      if(input){firstKey='';panel.querySelector(input)?.focus({preventScroll:true});return;}
      const items=buttons(panel);
      const selected=items.find(b=>b.matches('.active,[aria-pressed=true]'));
      if(firstKey||anchor.matches(':focus-visible')){
        focus(firstKey==='ArrowUp'?items.at(-1):selected||items[0]);
      }else selected?.scrollIntoView({block:'nearest',behavior:'instant'});
      firstKey='';
    });
    details.addEventListener('keydown',event=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.isComposing||event.defaultPrevented)return;
      if(!details.open){
        if(event.key==='ArrowUp'||event.key==='ArrowDown'){
          event.preventDefault();event.stopPropagation();firstKey=event.key;details.open=true;
        }
        return;
      }
      if(event.key==='Escape'){
        event.preventDefault();event.stopPropagation();close(true);return;
      }
      if(event.target.matches('input,textarea,select'))return;
      if(event.key.startsWith('Arrow')||event.key==='Home'||event.key==='End')step(event,buttons(panel),columns);
    });
    details.addEventListener('focusout',event=>{
      if(!details.open||!event.relatedTarget||details.contains(event.relatedTarget))return;
      if(event.relatedTarget.closest?.('#librarySortMenu')&&details.querySelector('#librarySort'))return;
      close();
    });
    panel.addEventListener('click',event=>{if(event.target.closest(choose))close(true);});
    return close;
  }
  root.BrowseMenu={attach,follow,step,buttons};
})(typeof window==='object'?window:globalThis);

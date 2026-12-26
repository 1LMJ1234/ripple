/* Local transitions stay on the visible controls. Never clone text or covers,
 * especially when the desktop withdraws sharing. */
(() => {
  'use strict';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const running=new Map();
  const quiet=()=>document.hidden||reduced.matches||
    document.body.matches('[data-quiet],.reduced-motion')||!Element.prototype.animate;
  function stop(element) {
    running.get(element)?.cancel();
    running.delete(element);
  }
  function clear() {
    for(const element of running.keys())stop(element);
  }
  function enter(element,from,duration=275) {
    if(!element)return;
    stop(element);
    if(quiet()||!element.getClientRects().length)return;
    const animation=element.animate([from,{transform:'none',opacity:1}],{
      duration,easing:'cubic-bezier(.18,.78,.22,1)'
    });
    running.set(element,animation);
    animation.onfinish=()=>{if(running.get(element)===animation)running.delete(element)};
  }
  const bounds=element=>{
    const {x,y,width,height}=element.getBoundingClientRect();
    return width&&height?{x:x+width/2,y:y+height/2,width}:null;
  };
  function capture(selector) {
    if(quiet()){clear();return ()=>{};}
    const before=new Map();
    for(const el of document.querySelectorAll(selector))before.set(el,bounds(el));
    return ()=>{
      for(const el of before.keys())stop(el);
      if(quiet())return;
      const after=new Map(Array.from(before.keys(),el=>[el,bounds(el)]));
      for(const [el,from] of before){
        const to=after.get(el);
        if(!to)continue;
        if(!from){enter(el,{transform:'translateY(5px) scale(.9)',opacity:.18});continue;}
        const dx=Math.max(-120,Math.min(120,from.x-to.x));
        const dy=Math.max(-75,Math.min(75,from.y-to.y));
        const ratio=from.width/to.width;
        const scale=el.matches('.art,#toggle')?Math.max(.55,Math.min(1.38,ratio)):1;
        if(Math.abs(dx)+Math.abs(dy)<1&&Math.abs(1-scale)<.005)continue;
        enter(el,{transform:'translate('+dx+'px,'+dy+'px) scale('+scale+')',opacity:.84},315);
      }
    };
  }
  reduced.addEventListener('change',clear);
  document.addEventListener('visibilitychange',clear);
  window.CompanionMotion={capture,enter,clear};
})();

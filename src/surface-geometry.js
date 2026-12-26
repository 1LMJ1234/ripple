(function(root){
  'use strict';
  function fit(anchor,size,viewport,options={}){
    const edge=options.edge??12,gap=options.gap??8,top=Math.max(edge,options.ceiling??edge);
    const width=Math.max(1,Math.min(size.width,viewport.width-edge*2));
    if(options.side){
      const maxHeight=Math.max(1,Math.min(size.height,viewport.height-top-edge));
      const right=anchor.right+gap,left=(anchor.left??anchor.right)-gap-width;
      const placeRight=right+width<=viewport.width-edge;
      const desiredTop=options.align==='center'?(anchor.top+anchor.bottom-maxHeight)/2:anchor.top;
      return {left:Math.max(edge,Math.min(placeRight?right:left,viewport.width-edge-width)),
        top:Math.max(top,Math.min(desiredTop,viewport.height-edge-maxHeight)),width,maxHeight,
        placement:placeRight?'right':'left'};
    }
    const below=Math.max(0,viewport.height-edge-anchor.bottom-gap),above=Math.max(0,anchor.top-top-gap);
    const down=options.preferred==='above'?above<size.height&&below>above:below>=Math.min(size.height,200)||below>=above;
    const maxHeight=Math.max(1,Math.min(size.height,down?below:above));
    return {left:Math.max(edge,Math.min(anchor.right-width,viewport.width-width-edge)),top:Math.max(top,Math.min(down?anchor.bottom+gap:anchor.top-maxHeight-gap,viewport.height-edge-maxHeight)),width,maxHeight,placement:down?'below':'above'};
  }
  function place(node,anchor,options={}){
    const width=options.width??node.getBoundingClientRect().width;
    const inset=2*(options.edge??12);
    node.style.width=Math.min(width,innerWidth-inset)+'px';node.style.maxHeight=(innerHeight-inset)+'px';
    const natural=Math.max(node.offsetHeight??node.getBoundingClientRect().height,(Number(node.scrollHeight)||0)+2);
    const avoid=options.avoid?.getClientRects().length?options.avoid.getBoundingClientRect():null;
    const bottom=avoid&&avoid.top>(options.ceiling||0)+180?Math.min(innerHeight,avoid.top):innerHeight;
    const r=fit(anchor,{width,height:options.height??(natural>2?natural:Math.min(380,bottom-24))},{width:innerWidth,height:bottom},options);
    for(const key of ['left','top','width','maxHeight'])node.style[key]=r[key]+'px';
    const x=Math.round(((anchor.left??anchor.right)+anchor.right)/2-r.left);
    const y=Math.round((anchor.top+anchor.bottom)/2-r.top);
    node.style.setProperty?.('--popup-x',Math.max(0,Math.min(r.width,x))+'px');
    node.style.setProperty?.('--popup-y',Math.max(0,Math.min(r.maxHeight,y))+'px');
    node.dataset.placement=r.placement;
    return r;
  }
  function anchorMoving(trigger){
    // ResizeObserver does not see transforms. Track finite surface animations,
    // excluding decorative pseudo-elements and infinite loops.
    for(let node=trigger;node;node=node.parentElement){
      if(node.getAnimations?.().some(animation=>
        (animation.playState==='running'||animation.pending)&&
        animation.effect?.target===node&&!animation.effect.pseudoElement&&
        Number.isFinite(animation.effect.getComputedTiming().endTime)))return true;
    }
    return false;
  }
  const api={fit,place,anchorMoving};if(typeof module==='object'&&module.exports)module.exports=api;else root.SurfaceGeometry=api;
})(typeof window==='undefined'?globalThis:window);

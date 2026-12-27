/* One camera and hit-testing boundary for the live player. Keep rendering
   edge to edge. Only the subject and user input avoid opaque controls. */
(function(root){
  'use strict';

  function region(width,start,end) {
    const left=Math.max(0,Math.min(width*.75,start));
    const right=Math.max(left+width*.25,width-Math.max(0,end));
    const span=right-left;
    // Preserve the composition while there is room. When a right-hand
    // editor would cover the lantern, move it inside the visible water.
    const lamp=end ? Math.max(.19,Math.min(.775,(left+span*.61)/width)) : null;
    return {left,right,span,lamp};
  }
  function captionBounds(node,rect) {
    if(node.hasAttribute('data-overlong'))return rect;
    // Use untransformed sizes. The shadow and rhythmic lift are decoration.
    let left=Infinity,right=-Infinity;
    for(const row of node.children){
      if(!row.offsetWidth||!row.offsetHeight)continue;
      left=Math.min(left,row.offsetLeft);
      right=Math.max(right,row.offsetLeft+row.offsetWidth);
    }
    return left<right?{...rect,x:rect.x+left,right:rect.x+right+20}:rect;
  }
  if(typeof module==='object'&&module.exports){
    module.exports={region,captionBounds};
    return;
  }
  const body=document.body,byId=id=>document.getElementById(id);
  const lyric=byId('focusLyric'),jacket=byId('coverWrap'),cover=byId('cover');
  const mini=byId('miniLyric'),transport=document.querySelector('.transport');
  const stage=byId('lyricStageBody');
  let start=0,end=0,key='',snapshot;
  const invalidate=()=>{key='';};
  const observer=new ResizeObserver(invalidate);
  for(const node of [jacket,cover,lyric,...lyric.children,mini,transport,stage]){
    if(node)observer.observe(node,{box:'border-box'});
  }
  function space(from,to){
    const nextStart=Math.round(from),nextEnd=Math.round(to);
    if(nextStart===start&&nextEnd===end)return;
    start=nextStart;end=nextEnd;
    invalidate();
    if(body.dataset.playerShell==='immersive')requestVisualPreview();
  }
  for(const el of [lyric,jacket]){
    el.addEventListener('transitionend',event=>{
      if(event.target!==el||!['bottom','left','right','width','height'].includes(event.propertyName))return;
      invalidate();
      if(root.ExhibitScenes?.supported(state.scene))requestVisualPreview();
    });
  }
  function read(player){
    const {viewportWidth:w,viewportHeight:h,activeView,scene,sceneViewing,focusHidden,lyricStage,mode}=player;
    const {captionLayout,captionAlign,captionCover,coverSize,coverPlacement,playerShell}=body.dataset;
    const hasText=!sceneViewing&&lyric.classList.contains('has-text');
    const miniVisible=!focusHidden&&mini.classList.contains('show');
    // These canvas rooms differ only behind the same player chrome. Keep
    // its safe rectangles until a real layout change invalidates them.
    const layout=playerShell==='immersive'&&root.ImmersiveScenes?.ids?.includes(scene)?'procedural':scene;
    const next=[w,h,activeView,layout,sceneViewing,focusHidden,lyricStage,mode,playerShell,hasText,miniVisible,
      captionLayout,captionAlign,captionCover,coverSize,coverPlacement,player.lyricScaleImmersive,player.lyricScaleLite].join(':');
    if(next===key)return snapshot;
    const bounds=playerShell==='immersive'&&!sceneViewing?region(w,start,end):region(w,0,0);
    const safeRects=[];
    function protect(node){
      if(!node)return null;
      const r=node.getBoundingClientRect();
      if(!r.width||!r.height)return null;
      const box={x:r.left-10,y:r.top-6,right:r.right+10,bottom:r.bottom+6};
      const rect=node===lyric?captionBounds(lyric,box):box;
      safeRects.push(rect);
      return rect;
    }
    if(!focusHidden)protect(transport);
    const visibleCover=scene!=='sleeve_exhibit'&&!sceneViewing&&captionCover!=='hide'&&
      (!focusHidden||body.dataset.listen)&&cover.checkVisibility({visibilityProperty:true});
    const sleeve=visibleCover?protect(cover):null;
    const caption=hasText?protect(lyric):null;
    if(miniVisible)protect(mini);
    if(lyricStage)protect(stage);
    key=next;
    snapshot={bounds,safeRects,caption,sleeve,hasText};
    return snapshot;
  }
  root.SceneViewport={read,space};
})(typeof window==='object'?window:globalThis);

/* Selection light for rows which are replaced by the same action. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  // These choices replace the originating row as soon as the click is
  // handled. Capture its position while it is still in the visible layer.
  function indicateChoice(event,node) {
    if(!event.isTrusted||!node||!motionAllowed()||node.matches('[aria-pressed],[role=tab],:disabled'))return;
    if(event.detail)ParticleMotes.interact(node,event.clientX,event.clientY,null,'selection');
    else {
      const r=node.getBoundingClientRect();
      ParticleMotes.interact(node,r.left+r.width/2,r.top+r.height/2,null,'selection');
    }
  }
  function library(){
    const view=el('libraryView');
    view.addEventListener('click',event=>{
      const target=event.target.closest('.library-group-card,#libraryGroupBack');
      if(target)indicateChoice(event,target);
    },true);
  }
  window.addEventListener('DOMContentLoaded',()=>{
    library();
    el('musicFinder')?.addEventListener('click',event=>{
      indicateChoice(event,event.target.closest('[data-finder-action=inspect],[data-finder-action=expand],[data-finder-action=playlist],#finderBack'));
    },true);
    el('mineHome').addEventListener('click',event=>{
      if(!event.target.closest('.local-playlist-buttons,input'))indicateChoice(event,event.target.closest('.local-playlist-card,.playlist-card'));
    },true);
  },{once:true});
})();

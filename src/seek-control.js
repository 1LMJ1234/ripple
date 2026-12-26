/* A gesture owns the selection visible at pointer-down. Changing track, losing
   the window or losing access invalidates even a late native change event. */
((root)=>{
  'use strict';
  function attach(input,{read,preview,commit,refresh}){
    let draft=null,pointer=null,cancelled=false,release=0;
    const window=input.ownerDocument.defaultView;
    const owner=()=>{
      const state=read();
      return state?.duration>0&&state.selection?{selection:state.selection,duration:state.duration}:null;
    };
    function cancel(){
      clearTimeout(release);
      if(!draft&&pointer===null)return;
      pointer=null;draft=null;cancelled=true;refresh();
    }
    function reconcile(){
      if(draft&&draft.selection!==owner()?.selection)cancel();
    }
    function capture(id=null){
      clearTimeout(release);
      pointer=id;draft=owner();cancelled=!draft;
    }
    function valid(){
      reconcile();
      return !cancelled&&!!draft;
    }
    function position(){
      return Number(input.value)/Number(input.max)*draft.duration;
    }
    input.addEventListener('pointerdown',event=>{
      if(event.button===0&&event.isPrimary!==false)capture(event.pointerId);
    });
    input.addEventListener('keydown',event=>{
      if(event.key==='Escape'){cancel();return;}
      if(pointer===null&&!event.altKey&&!event.ctrlKey&&
         ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key)){
        cancelled=false;
      }
    });
    input.addEventListener('input',()=>{
      if(!draft&&!cancelled)capture();
      if(!valid()){refresh();return;}
      input.style.setProperty('--through',Number(input.value)/Number(input.max)*100+'%');
      preview(position());
    });
    input.addEventListener('change',()=>{
      if(!valid()){refresh();return;}
      const destination=position(),selection=draft.selection;
      pointer=null;draft=null;
      commit(destination,selection);refresh();
    });
    window.addEventListener('pointerup',event=>{
      if(pointer!==event.pointerId)return;
      release=setTimeout(()=>{if(pointer===event.pointerId)cancel()},0);
    },true);
    window.addEventListener('pointercancel',event=>{
      if(pointer===event.pointerId)cancel();
    },true);
    window.addEventListener('blur',cancel);
    input.ownerDocument.addEventListener('visibilitychange',()=>{
      if(input.ownerDocument.hidden)cancel();
      else refresh();
    });
    return {cancel,reconcile,get dragging(){return !!draft}};
  }
  root.SeekControl={attach};
})(window);

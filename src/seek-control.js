/* A gesture owns the selection visible at pointer-down. Changing track, losing
   the window or losing access invalidates even a late native change event. */
((root)=>{
  'use strict';
  function attach(input,{read,preview,commit,refresh}){
    let draft=null,pointer=null,cancelled=false,release=0;
    const window=input.ownerDocument.defaultView;
    const owner=()=>{
      const state=read();
      if(input.disabled||!state?.selection||!Number.isFinite(state.duration)||state.duration<=0)return null;
      return {selection:state.selection,duration:state.duration};
    };
    function clearRelease(){
      clearTimeout(release);release=0;
    }
    function cancel(){
      clearRelease();
      if(!draft)return;
      // Esc or a song switch invalidates the draft, but the finger can still
      // be down. Don't let an arrow key re-arm that same physical drag.
      draft=null;cancelled=true;refresh();
    }
    function interrupt(){
      pointer=null;cancel();
    }
    function reconcile(){
      if(!draft)return;
      const latest=owner();
      if(draft.selection!==latest?.selection){cancel();return;}
      // Metadata can correct the length during a drag. Keep the thumb's
      // fraction and preview in sync with the seek that will be committed.
      if(draft.duration!==latest.duration){
        draft.duration=latest.duration;
        preview(position());
      }
    }
    function capture(id=null){
      clearRelease();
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
      if(!event.altKey&&!event.ctrlKey&&
         ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key)){
        if(pointer!==null){event.preventDefault();return;}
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
      // Chromium can fire change *before* blur (Tab, disabled) or for
      // a key pressed mid-drag. Only a matching pointerup ends a drag.
      if(pointer!==null)return;
      const destination=position(),selection=draft.selection;
      clearRelease();draft=null;
      commit(destination,selection);refresh();
    });
    window.addEventListener('pointerup',event=>{
      if(pointer!==event.pointerId)return;
      pointer=null;
      // Native change may follow focus transfer or lostpointercapture on
      // touch. Restore the live clock if no change arrives (unchanged value).
      if(draft)release=setTimeout(cancel,0);
    },true);
    function lost(event){
      if(pointer===event.pointerId)interrupt();
    }
    window.addEventListener('pointercancel',lost,true);
    input.addEventListener('lostpointercapture',lost);
    input.addEventListener('blur',()=>{if(!release)cancel();});
    window.addEventListener('blur',interrupt);
    input.ownerDocument.addEventListener('visibilitychange',()=>{
      if(input.ownerDocument.hidden)interrupt();
      else refresh();
    });
    return {cancel,reconcile,get dragging(){return !!draft}};
  }
  root.SeekControl={attach};
})(window);

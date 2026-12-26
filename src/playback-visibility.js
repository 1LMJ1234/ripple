/* One idle deadline for all six playback views, their navigation and pin.
   Keep the public names used by the scene and player modules. */
'use strict';
const FOCUS_HIDE_DELAY_MS = 3200;
const {bindPlayerActivity, suspendPlayerActivity, noteUserActivity, setFocusHidden,
  scheduleFocusVisibilityCheck, updateFocusVisibility} = (() => {
  let timer=0, deadline=0, lastPointer=null;
  const holding=new Set();
  let idleHint;
  const sheets=[
    'dialog:modal','[popover]:popover-open:not(#moteLayer,#windowExitSurface)',
    '#playerTuning:not([hidden],[data-fold])','#lyricFind:not([hidden])',
    ...(CSS.supports('selector(select:open)')?['select:open']:[]),
    ':is(#playbackTimelineMenu,#abMenu,#noiseMenu,#sleepMenu):not([hidden])'
  ].join(',');
  const focusTargets=[
    '.titlebar','.sidebar','.mode-header','.transport','.cover-wrap','.interaction-hint',
    '.room-toolbar','#sleeveTarget','#collageTools','#vinylRoom','#lyricStage button','#lyricStage [role=slider]',
    '#performanceStage button','#performanceStage:is([data-studio-style=bound_book],[data-studio-style=lyric_book],[data-studio-style=lyric_paper])'
  ].join(',');
  function setFocusHidden(hidden){
    if(state.focusHidden===hidden&&document.body.classList.contains('focus-hide')===hidden)return;
    if(!hidden&&idleHint){idleHint.abort();idleHint=null;}
    state.focusHidden=hidden;
    document.body.classList.toggle('focus-hide',hidden);
    // The live lyrics already belong to the player. Hiding navigation must
    // not restart their timed entrance, replace the current line or scroll.
  }
  function wantsIdle(){
    return !document.hidden&&state.autoHide&&!state.sceneViewing&&state.activeView==='player';
  }
  function canHide(){
    const room=document.body.dataset.playerShell;
    if(!wantsIdle()||!room||holding.size||(!state.playing&&room!=='immersive'&&room!=='lyrics'))return false;
    if(state.lyricStage&&room!=='lyrics')return false;
    if(room==='vinyl'){
      const record=window.RecordRoom?.inspect();
      if(record?.dragging||record?.changing||record?.picked||document.querySelector('#vinylRoom[data-browsing]'))return false;
    }
    if(window.ListeningShell?.hasNav()||window.SurfaceSystem?.activeModal()||
      document.body.classList.contains('panel-open')||document.querySelector(sheets))return false;
    const focused=document.activeElement;
    if(focused?.matches('input:not([type=range]),textarea,select,[contenteditable=true]'))return false;
    // A pointer click leaves Chromium focus on the last button. Only a
    // keyboard focus ring should prevent automatic hiding after release.
    return !(focused?.matches(':focus-visible')&&focused.closest(focusTargets));
  }
  function updateFocusVisibility(){
    if(state.sceneViewing){
      if(!canViewScene())showSceneOnly(false);
      return;
    }
    const idle=performance.now()-state.lastMouseMove>=FOCUS_HIDE_DELAY_MS;
    if(idle&&wantsIdle()&&!holding.size)window.ListeningShell?.settleNavigation();
    const hide=idle&&canHide();
    if(hide&&!state.focusHidden&&!state.focusHideHintShown&&!document.querySelector('#toast.show')){
      state.focusHideHintShown=true;
      idleHint=new AbortController();
      toast('控制已自动隐藏 · 移动鼠标或按键唤回',{owner:'idle',signal:idleHint.signal});
    }
    if(hide!==state.focusHidden)setFocusHidden(hide);
  }
  function disarm(){
    if(timer)clearTimeout(timer);
    timer=deadline=0;
  }
  function suspendPlayerActivity(){
    holding.clear();
    lastPointer=null;
    disarm();
  }
  function scheduleFocusVisibilityCheck(){
    if(!wantsIdle()||state.focusHidden||holding.size){disarm();return;}
    const next=state.lastMouseMove+FOCUS_HIDE_DELAY_MS;
    // No layout reads, focus queries or timer churn on a high-rate pointer.
    if(timer&&deadline<=next+24)return;
    disarm();
    deadline=next;
    timer=setTimeout(()=>{
      timer=deadline=0;
      if(performance.now()-state.lastMouseMove<FOCUS_HIDE_DELAY_MS){
        scheduleFocusVisibilityCheck();
        return;
      }
      updateFocusVisibility();
    },Math.max(40,next-performance.now()));
  }
  function noteUserActivity(){
    state.lastMouseMove=performance.now();
    if(state.sceneViewing)return;
    if(state.focusHidden)setFocusHidden(false);
    scheduleFocusVisibilityCheck();
  }
  function moved(event){
    // Layout changes can synthesize a move at a stationary screen point.
    if(lastPointer?.id===event.pointerId&&Math.hypot(event.screenX-lastPointer.x,event.screenY-lastPointer.y)<.5)return;
    lastPointer={id:event.pointerId,x:event.screenX,y:event.screenY};
    if(!event.buttons)holding.delete(event.pointerId);
    noteUserActivity();
  }
  function release(event){
    if(holding.delete(event.pointerId))noteUserActivity();
  }
  function bindPlayerActivity(){
    const passive={capture:true,passive:true};
    window.addEventListener('pointermove',moved,passive);
    window.addEventListener('pointerdown',event=>{holding.add(event.pointerId);noteUserActivity()},passive);
    for(const type of ['pointerup','pointercancel'])window.addEventListener(type,release,passive);
    window.addEventListener('blur',()=>{holding.clear();scheduleFocusVisibilityCheck()});
    window.addEventListener('wheel',noteUserActivity,passive);
    window.addEventListener('focusin',noteUserActivity,true);
    window.addEventListener('focusout',scheduleFocusVisibilityCheck,true);
    window.addEventListener('keydown',event=>{
      if(!event.isComposing&&event.keyCode!==229)noteUserActivity();
    },true);
    document.addEventListener('toggle',event=>{
      if(event.newState==='closed'&&event.target.matches('dialog,[popover]:not(#moteLayer,#windowExitSurface)'))scheduleFocusVisibilityCheck();
    },true);
  }
  return {bindPlayerActivity,suspendPlayerActivity,noteUserActivity,setFocusHidden,
    scheduleFocusVisibilityCheck,updateFocusVisibility};
})();

/* An open tool owns the library's content slot. The list and its gallery
   stay mounted, with their own scroll positions, until the tool closes. */
(()=>{
  'use strict';
  const byId=id=>document.getElementById(id);
  const pages=new Map();
  const current=()=>document.querySelector('#libraryView > :is(.feature-studio,#librarySheet,#aiRadioStudio):not([hidden])');
  function hide(panel){
    if(panel.id==='aiRadioStudio')state.radioToken++;
    if(panel.id==='librarySheet')nextSheetOperation();
    panel.hidden=true;
    panel.dispatchEvent(new Event('ripple:studio-hide'));
  }
  function show(panel,restoreFocus){
    const previous=current();
    if(previous===panel)return;
    saveViewScroll('library');
    if(previous)hide(previous);
    if(panel)panel.hidden=false;
    document.body.toggleAttribute('data-library-tool',!!panel?.classList.contains('feature-studio'));
    for(const node of [byId('libraryList'),byId('libraryDiscovery'),byId('libraryDiscoveryToggle'),
      document.querySelector('#libraryView > .library-explorer')])node.hidden=!!panel;
    window.RoomExperience?.syncLibrary();
    window.UiNavigation?.sync();
    const target=panel?.querySelector('header button,#sheetBack')||byId('libraryDiscoveryToggle');
    if(state.activeView==='library'&&restoreFocus)target.focus({preventScroll:true});
    requestAnimationFrame(()=>{
      if(state.activeView==='library'&&current()===panel)restoreViewScroll('library');
    });
  }
  function close(panel=current(),restoreFocus=true){
    if(!panel||panel!==current())return false;
    show(null,restoreFocus);return true;
  }
  function open(panel){show(panel,true);}
  function visit(id){
    const page=pages.get(id);
    if(!page)return false;
    open(page.panel);page.render();return true;
  }
  function register(panel,trigger,back,render){
    pages.set(panel.id,{panel,render});
    byId(trigger).addEventListener('click',()=>visit(panel.id));
    byId(back).addEventListener('click',()=>close(panel));
  }
  function refresh(){
    const active=current();
    if(active)pages.get(active.id)?.render();
  }
  window.FeatureStudios={current,open,close,register,visit,refresh};
})();

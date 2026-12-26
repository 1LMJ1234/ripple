/* Material choices share the one monitor used by settings. A pointer or
   keyboard preview never writes a preference, or touches the undo stack. */
window.MaterialPreview=(()=>{
  'use strict';
  function create(preview){
    const list=document.getElementById('materialSwitch');
    const buttons=[...list.querySelectorAll('button[data-material]')];
    const holder=list.closest('.material-comparison');
    const picture=preview.querySelector('.settings-picture');
    const caption=preview.querySelector('small');
    let choice;
    function paint(){
      if(preview.hidden||preview.parentElement!==holder)return;
      const value=choice?.dataset.material||state.material;
      if(picture.dataset.finish!==value)picture.dataset.finish=value;
      const label=(value!==state.material?'预览 · ':'')+VisualControls.materials[value]+' · '+state.matStrength+'%';
      if(label!==caption.textContent)caption.textContent=label;
    }
    function show(button){
      if(choice===button)return;
      choice=button;paint();
    }
    for(const button of buttons){
      button.setAttribute('aria-description',button.querySelector('small').textContent);
      button.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')show(button);});
      button.addEventListener('pointerleave',()=>show(list.querySelector(':focus-visible')));
      button.addEventListener('pointercancel',()=>show(null));
      button.addEventListener('focus',()=>show(button));
      button.addEventListener('blur',()=>show(null));
      button.addEventListener('click',()=>show(null));
      button.addEventListener('keydown',e=>{
        if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
        const direction={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];
        if(!direction&&!['Home','End'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        const n=buttons.length;
        const next=e.key==='Home'?0:e.key==='End'?n-1:(buttons.indexOf(button)+direction+n)%n;
        buttons[next].focus({preventScroll:true});
        buttons[next].scrollIntoView({block:'nearest'});
      });
    }
    window.addEventListener('ripple:material',paint);
    function place(){
      if(preview.parentElement!==holder)holder.prepend(preview);
      paint();
    }
    function clear(){
      choice=null;
      delete picture.dataset.finish;
    }
    return {place,clear,paint};
  }
  return {create};
})();

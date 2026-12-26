/* Keyboard navigation follows the filtered, responsive grid, including
   its short last row. Scene and stage galleries both use DOM order. */
window.GalleryGrid=(()=>{
  'use strict';
  const clean=s=>s.normalize('NFKC').trim().toLocaleLowerCase();
  const columns=grid=>Math.max(1,getComputedStyle(grid).gridTemplateColumns.split(' ').length);
  const cells=grid=>[...grid.children].filter(node=>node.tagName==='BUTTON'&&!node.hidden);
  function move(event){
    if(event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    const grid=event.currentTarget,button=event.target.closest('button');
    if(button?.parentElement!==grid)return;
    const keys=['Home','End','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];
    if(!keys.includes(event.key))return;
    const list=cells(grid),width=columns(grid);
    const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-width,ArrowDown:width};
    const target=event.key==='Home'?0:event.key==='End'?list.length-1:list.indexOf(button)+step[event.key];
    event.preventDefault();event.stopPropagation();
    const next=list[Math.min(list.length-1,Math.max(0,target))];
    next?.focus({preventScroll:true});next?.scrollIntoView({block:'nearest'});
  }
  return {columns,cells,move,clean};
})();

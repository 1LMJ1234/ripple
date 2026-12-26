/* The quick picker and full gallery each own one preview slot, independent
   of the number of thumbnails. Hover never changes the player's stage. */
window.StageBrowser=(()=>{
  'use strict';
  const studio=window.ListeningStudio;
  const editors=new WeakMap();
  const element=(tag,name,label)=>{
    const el=document.createElement(tag);
    if(name)el.className=name;
    if(label)el.textContent=label;
    return el;
  };
  const button=(name,label,action)=>{
    const b=element('button','',label);
    b.type='button';b.dataset.stageAction=name;
    b.onclick=action;return b;
  };
  function audition(grid,{quick=false,onPreview}={}){
    const anchor=element('div',quick?'qt-live':'stage-live');
    anchor.setAttribute('aria-hidden','true');
    let live,active,item,hover,releaseTimer,interval,pending,closed=false;
    function tick(){
      if(!live||!active||!item||document.hidden||grid.hidden||!grid.isConnected)return;
      live.show(studio.stageStamp(),item.id,studio.tuningFor(item.id),studio.stageTick());
    }
    function align(){
      if(!active||!active.isConnected||active.hidden)return;
      // The overlay is absolutely positioned within the same grid area as
      // the print. Moving the iframe itself would reload the document.
      const index=GalleryGrid.cells(grid).indexOf(active);
      if(index<0)return;
      const cols=GalleryGrid.columns(grid);
      anchor.style.gridColumn=String(index%cols+1)+' / span 1';
      anchor.style.gridRow=String(1+Math.floor(index/cols))+' / span 1';
    }
    const resize=new ResizeObserver(align);
    function play(target,stage){
      pending=null;
      if(closed||grid.hidden||!target.isConnected||target.hidden||!target.getClientRects().length)return;
      clearTimeout(releaseTimer);active=target;item=stage;
      if(!live){
        grid.append(anchor);resize.observe(grid);
        live=StageQuick.surface(anchor,'当前歌词 · 舞台预演',tick);
        interval=setInterval(tick,110);
      }
      align();tick();anchor.style.visibility='visible';
      onPreview?.(stage);
    }
    function release(){
      clearInterval(interval);resize.disconnect();
      live?.dispose();live=null;anchor.remove();
    }
    function stop(now=false){
      clearTimeout(hover);clearTimeout(releaseTimer);pending=null;
      anchor.style.visibility='hidden';active=null;item=null;
      if(now)release();
      else if(live)releaseTimer=setTimeout(release,420);
    }
    function attach(b,stage){
      const start=()=>{
        if(closed||active===b||pending===b)return;
        clearTimeout(hover);pending=b;
        hover=setTimeout(()=>play(b,stage),live?68:138);
      };
      const leave=()=>{if(active===b||pending===b)stop()};
      b.onpointermove=e=>{if(e.pointerType!=='touch')start()};
      b.onpointerleave=leave;
      b.onfocus=()=>{if(b.matches(':focus-visible'))start()};
      b.onblur=leave;
    }
    return {attach,stop,dispose:()=>{closed=true;stop(true)}};
  }

  let group='all';
  function mount(host){
    const header=element('div','stage-browser-tools'),search=element('input','stage-search');
    const categories=element('div','stage-categories'),count=element('span','score-library-count');
    const grid=element('div','stage-browser-grid'),empty=element('div','stage-find-empty');
    const title=element('strong','stage-current-name');
    const subtitle=element('span','stage-current-kind','当前舞台');
    let selected,candidate,old,release,origin,offset=0,external=false;
    const locate=button('locate','',()=>{
      const tile=tiles.get(selected);
      if(!tile)return;
      if(tile.hidden){group='all';search.value='';filter();}
      tile.focus({preventScroll:true});tile.scrollIntoView({block:'center'});
    });
    locate.append(subtitle,title);
    const detail=button('edit','精调舞台',()=>openEditor(false));
    const compare=button('comparison','双舞台对比',openComparison);
    const undo=button('revert','撤销选择',()=>{
      if(old?.generation===state.trackSelectionGeneration)studio.restoreSelection(old);
      old=null;mark();
    });
    const back=button('back','返回舞台库',restore);
    back.hidden=true;
    const controls=element('div','stage-commands');
    controls.append(locate,undo,detail,compare);
    search.type='search';search.autocomplete='off';search.placeholder='搜索舞台名或画面';
    search.setAttribute('aria-label','搜索舞台名或画面');
    count.setAttribute('role','status');count.setAttribute('aria-atomic','true');
    const searchRow=element('div','stage-search-row');
    searchRow.append(search,count);
    header.append(searchRow,controls,back);
    categories.setAttribute('role','group');categories.setAttribute('aria-label','舞台分类');
    const groups=new Map(StageCatalog.groups.map(entry=>[entry.id,entry.label]));
    for(const entry of StageCatalog.groups){
      const tab=button('filter',entry.label,()=>{
        if(group===entry.id)return;
        group=entry.id;filter();UiMotion.content(grid);
      });
      tab.dataset.stageGroup=entry.id;categories.append(tab);
    }
    empty.append(element('span','','没有匹配的舞台'),button('clear','查看全部',()=>{
      group='all';search.value='';filter();search.focus({preventScroll:true});
    }));
    host.append(header,categories,empty,grid);
    const live=audition(grid,{onPreview:it=>{
      candidate=it.id;
      compare.title=selected!==it.id?'与「'+it.label+'」对比':'对比两个舞台';
    }});
    function transition(source,fromQuick=false){
      origin=source;offset=host.scrollTop;external=fromQuick;
      live.stop(true);
      grid.hidden=categories.hidden=empty.hidden=controls.hidden=searchRow.hidden=true;
      back.hidden=false;host.scrollTop=0;
    }
    function openEditor(fromQuick,session){
      if(release)restore();
      transition(detail,fromQuick);
      const editor=element('div','stage-detail');host.append(editor);
      const dispose=StageQuick.mount(editor,{close:restore,openFull:restore,embedded:true,session});
      release=()=>{dispose();editor.remove()};
      editor.querySelector('[data-stage-gain]')?.focus({preventScroll:true});
      UiMotion.content(editor,1);
    }
    function openComparison(){
      transition(compare);
      release=StageQuick.compare(host,candidate);
      const body=host.querySelector('.stage-comparison');
      body?.querySelector('select')?.focus({preventScroll:true});
      UiMotion.content(body,1);
    }
    function restore(){
      if(!release)return;
      release();release=null;external=false;
      grid.hidden=categories.hidden=controls.hidden=searchRow.hidden=false;
      empty.hidden=!!GalleryGrid.cells(grid).length;
      back.hidden=true;mark();
      host.scrollTop=offset;
      (origin||detail).focus({preventScroll:true});
      UiMotion.content(grid,-1);
    }
    function mark(){
      selected=studio.quickRead().style;
      const label=StageCatalog.find(selected)?.label;
      title.textContent=label||'选择舞台';
      locate.title='定位当前舞台 · '+title.textContent;
      for(const [id,b] of tiles)b.setAttribute('aria-pressed',String(selected===id));
      if(old?.generation!==state.trackSelectionGeneration)old=null;
      undo.hidden=!old;
    }
    function choose(item){
      live.stop(true);
      const entering=studio.quickRead().id!=='stage';
      if(!entering&&studio.quickRead().style===item.id)return;
      const saved=old=studio.captureSelection();
      studio.set('stageStyle',item.id,false,entering);
      if(entering){
        void Promise.resolve(ListeningDesign.go('stage')).then(()=>{
          const same=()=>saved.generation===state.trackSelectionGeneration&&studio.quickRead().style===item.id;
          if(!same())return;
          toast('已应用「'+item.label+'」',{actionLabel:'撤销',action:()=>{
            if(same())studio.restoreSelection(saved);
          }});
        });
      }
      mark();
    }
    const tiles=new Map();
    for(const it of StageCatalog.stages){
      const tile=button('select','',()=>choose(it));
      tile.dataset.style=it.id;
      tile.dataset.search=GalleryGrid.clean([it.label,groups.get(it.group),it.detail,it.id].join(' '));
      tile.title=it.label+' · '+it.detail;
      tile.setAttribute('aria-label',it.label);tile.setAttribute('aria-description',it.detail);
      const frame=element('span','stage-print'),art=element('img');
      art.alt='';art.loading='lazy';art.decoding='async';art.src='assets/stage-previews/'+it.id+'.jpg';
      frame.append(art);
      const caption=element('span','stage-label',it.label);
      const note=element('small','',it.detail.split(' · ').at(-1));
      tile.append(frame,caption,note);
      live.attach(tile,it);
      grid.append(tile);tiles.set(it.id,tile);
    }
    function filter(){
      live.stop(true);
      const terms=GalleryGrid.clean(search.value).split(/\s+/u).filter(Boolean);
      let visible=0,first;
      for(const it of StageCatalog.stages){
        const tile=tiles.get(it.id);
        tile.hidden=(group!=='all'&&group!==it.group)||!terms.every(t=>tile.dataset.search.includes(t));
        if(!tile.hidden){visible++;first??=it.id}
      }
      candidate=visible===1?first:null;
      compare.title=candidate&&candidate!==selected?'与「'+StageCatalog.find(candidate).label+'」对比':'对比两个舞台';
      for(const tab of categories.children)tab.setAttribute('aria-pressed',String(group===tab.dataset.stageGroup));
      count.textContent=visible+' 款';
      empty.hidden=visible!==0;host.scrollTop=0;
    }
    search.oninput=filter;
    search.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.key==='Escape'&&search.value){
        e.preventDefault();e.stopPropagation();search.value='';filter();
      }
      if(['Enter','ArrowDown'].includes(e.key)){
        e.preventDefault();e.stopPropagation();
        GalleryGrid.cells(grid)[0]?.focus({preventScroll:true});
      }
    };
    grid.addEventListener('keydown',GalleryGrid.move);
    function refresh(){
      if(host.isConnected&&!release)mark();
    }
    document.addEventListener('ripple:selection-changed',refresh);
    const observer=new MutationObserver(refresh);
    observer.observe(document.body,{attributes:true,attributeFilter:['data-studio-stage']});
    editors.set(host,{
      edit:session=>openEditor(true,session),
      back(){
        if(!release||external)return false;
        restore();return true;
      }
    });
    mark();filter();
    return ()=>{
      observer.disconnect();document.removeEventListener('ripple:selection-changed',refresh);
      editors.delete(host);live.dispose();release?.();
      header.remove();categories.remove();empty.remove();grid.remove();
    };
  }
  return {audition,mount,edit:(host,session)=>editors.get(host)?.edit(session),back:host=>editors.get(host)?.back()};
})();

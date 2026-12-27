/* The drawer operates on occurrences; history rows use track ids only.
   Playback and persistence remain with the main player. */
(()=>{
  'use strict';
  const id=name=>document.getElementById(name);
  const drawer=id('queueDrawer'),list=id('queueList'),now=id('queueNow');
  const expand=id('queueExpand'),multi=id('queueMulti'),all=id('queueAllVisible'),remove=id('queueRemoveSelected');
  const clear=id('queueClear'),search=id('queueSearch');
  const controls=id('queueEditActions'),upcoming=id('queueUpcoming');
  const chosen=new Set();
  const rowsById=new Map();
  let selecting=false,anchor='',history=false,filtered=false,visible=[];
  let dragId='',dragOver=null,cover,shown,nextSlotId='',summary='';
  const cleanText=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  const control=(key,label)=>{
    const item=id(key);
    item.title=label;
    item.setAttribute('aria-label',label);
    return item;
  };
  function updateNext(){
    const lookup=queueTrackLookup();
    let next;
    nextSlotId='';
    for(const entry of state.playQueue){
      next=lookup.get(entry.trackId);
      if(next&&!next.sourceUnavailable){nextSlotId=entry.queueEntryId;break;}
      next=null;
    }
    const queued=!!next;
    if(!next)next=window.AdvancedListening?.nextTrack();
    const prefix=queued?'下一首':state.radioActive?'接续电台':state.playMode==='shuffle'?'随机下一首':state.playMode==='one'?'单曲循环':'下一首';
    const label=next&&!next.sourceUnavailable?prefix+'  ·  '+next.title+(next.artist?'  /  '+next.artist:''):'';
    upcoming.hidden=!label;
    const reason=label&&window.AdvancedListening?.handoff(next);
    const text=reason?label+' · '+reason:label;
    if(upcoming.title!==text) {
      const name=document.createElement('span'),detail=document.createElement('span');
      name.textContent=label;detail.textContent=reason||'';detail.className='queue-handoff';
      upcoming.replaceChildren(name,detail);upcoming.title=text;
    }
  }
  function sync(track=state.tracks[state.current]){
    const url=CollectionConsole.artwork(track);
    if(!cover||shown!==url){
      const next=CollectionConsole.jacket(track);
      if(cover)cover.replaceWith(next);else now.append(next);
      shown=url;cover=next;
    }
    cleanText(id('queueNowState'),state.playing&&track?'正在播放':'当前歌曲');
    cleanText(id('queueNowTitle'),track?.title||'尚未选择歌曲');
    cleanText(id('queueNowArtist'),track?track.artist||'未知歌手':'从曲库或在线音乐开始播放');
    now.title=track?[track.title,track.artist].filter(Boolean).join(' · '):'';
    updateNext();
  }
  new MutationObserver(()=>{if(drawer.classList.contains('open'))updateNext();})
    .observe(id('playMode'),{attributes:true,attributeFilter:['aria-label']});
  // The same input survives closing the drawer. Keep an untouched public
  // filter, but cancel private typing even during the renderer's debounce.
  let publicQuery=window.ExperienceTools?.privateMode?.()?'':null;
  document.addEventListener('ripple:privacy-changed',event=>{
    const enabled=event.detail?.enabled;
    if(enabled===true){publicQuery??=search.value;return;}
    if(enabled!==false||publicQuery===null)return;
    const keep=search.value===publicQuery?publicQuery:'';
    publicQuery=null;
    if(search.value!==keep||state.queueQuery!==keep||list.hasAttribute('aria-busy')){
      filterPlayQueue(keep);
      id('queueSearchClear').hidden=!keep;
    }
  });
  function paintChoice(){
    drawer.toggleAttribute('data-choosing',selecting);
    all.hidden=remove.hidden=!selecting;
    multi.textContent=selecting?'取消':'多选';
    multi.setAttribute('aria-pressed',String(selecting));
    multi.disabled=!state.playQueue.length&&!selecting;
    remove.textContent='移除 '+chosen.size;remove.disabled=!chosen.size;
    const selectedHere=chosen.size?visible.reduce((count,key)=>count+Number(chosen.has(key)),0):0;
    const outside=chosen.size-selectedHere;
    const complete=visible.length>0&&selectedHere===visible.length;
    // Preserve selections across searches but disclose what a batch removal includes.
    const warning=outside?'已选 '+chosen.size+' 首，其中 '+outside+' 首未显示':'';
    cleanText(id('queueSummary'),warning||summary);
    remove.title=warning?warning+'，将一起移除':'';
    all.disabled=!visible.length;
    all.textContent=complete?'取消本页':'全选本页';
    clear.hidden=selecting;
    for(const [entryId,item] of rowsById)paintRow(entryId,item);
  }
  function paintRow(entryId,entry){
    const {node,pick,play}=entry;
    const selected=chosen.has(entryId),draggable=!selecting&&!filtered&&!history;
    pick.checked=selected;pick.hidden=!selecting;
    node.toggleAttribute('data-picked',selected);
    if(node.draggable!==draggable)node.draggable=draggable;
    node.tabIndex=draggable?0:-1;
    play.tabIndex=selecting?-1:0;
    play.title=selecting?(selected?'取消选择':'选择'):entry.disabled?'音源失效，暂不可播放':entry.description;
    if(draggable){
      node.title='拖动排序，或按 Alt + ↑ / ↓ 移动';
      node.setAttribute('role','group');node.setAttribute('aria-label','调整 '+entry.title+' 的播放顺序');
    }else{
      node.removeAttribute('title');node.removeAttribute('role');node.removeAttribute('aria-label');
    }
  }
  function setSelection(value){
    selecting=value;anchor='';chosen.clear();paintChoice();
  }
  function choose(key,extend){
    const active=!chosen.has(key);
    const a=visible.indexOf(anchor),b=visible.indexOf(key);
    const entries=extend&&a>=0&&b>=0?visible.slice(Math.min(a,b),Math.max(a,b)+1):[key];
    entries.forEach(item=>active?chosen.add(item):chosen.delete(item));
    anchor=key;paintChoice();rowsById.get(key)?.pick.focus({preventScroll:true});
  }
  function focusAfterRemoval(next){
    // A filter may have no results even though the rest of the queue is intact.
    const target=visible.length?next:filtered?search:id('queueUndo');
    (target||multi).focus({preventScroll:true});
  }
  function removeSelection(){
    const keys=[...chosen];
    if(!keys.length)return;
    setSelection(false);removeQueueEntries(keys);
    focusAfterRemoval(multi);
  }
  expand.onclick=()=>{
    const expanded=drawer.toggleAttribute('data-expanded');
    expand.setAttribute('aria-expanded',String(expanded));
    cleanText(expand.querySelector('span'),expanded?'收起列表':'展开列表');
    control('queueExpand',expanded?'收起列表':'展开列表');
    UiMotion.content(list,expanded?-1:1);
  };
  multi.onclick=()=>setSelection(!selecting);
  all.onclick=()=>{
    const complete=visible.every(key=>chosen.has(key));
    visible.forEach(key=>complete?chosen.delete(key):chosen.add(key));paintChoice();
  };
  remove.onclick=removeSelection;
  const rowFor=target=>target.closest?.('.queue-row');
  const findMoveTarget=(key)=>rowsById.get(key)?.node;
  function makeRow(){
    const node=document.createElement('article');
    node.className='queue-row';
    node.innerHTML='<input class="queue-select" type="checkbox" hidden>'+
      '<span class="queue-row-drag" aria-hidden="true"></span>'+
      '<button type="button" class="queue-row-play"><span></span><b></b><small></small><span class="queue-album"></span><time></time></button>'+
      '<button type="button" class="queue-promote"></button>'+
      '<button type="button" class="queue-row-remove"></button>';
    const [pick,handle,play,promote,drop]=node.children;
    const [position,title,artist,album,duration]=play.children;
    drop.append(CollectionConsole.symbol('M6 6l12 12M6 18L18 6'));
    const promoteLabel=document.createElement('span');
    promote.append(CollectionConsole.menuIcon('next'),promoteLabel);
    return {node,pick,handle,play,promote,promoteLabel,drop,position,titleNode:title,artist,album,duration};
  }
  function updateRow(entry,row){
    const {id:key,track,position}=row;
    const {node,pick,handle,play,promote,drop}=entry;
    const title=track.title||'未命名歌曲',artist=track.artist||'未知歌手';
    const current=history&&track.id===state.tracks[state.current]?.id;
    const first=!history&&key===nextSlotId;
    const disabled=!!track.sourceUnavailable;
    node.dataset.queueId=key;node.dataset.trackId=track.id;
    node.classList.toggle('history-row',history);
    node.toggleAttribute('data-filtered',filtered);
    if(current)node.setAttribute('aria-current','true');else node.removeAttribute('aria-current');
    entry.title=title;entry.disabled=disabled;
    entry.description=[title,artist,track.album].filter(Boolean).join(' · ');
    handle.hidden=filtered||history;
    pick.setAttribute('aria-label','选择 '+title+'，第 '+position+' 项');
    cleanText(entry.position,String(position).padStart(2,'0'));
    cleanText(entry.titleNode,title);cleanText(entry.artist,artist);
    cleanText(entry.album,track.album||'—');
    cleanText(entry.duration,track.duration>0?formatTime(track.duration):'—');
    const uri=CollectionConsole.artwork(track);
    if(!entry.art||entry.uri!==uri){
      const next=CollectionConsole.jacket(track);
      if(entry.art)entry.art.replaceWith(next);else play.append(next);
      entry.art=next;entry.uri=uri;
    }
    play.setAttribute('aria-disabled',String(disabled));
    play.setAttribute('aria-label','播放 '+title+' · '+artist+'，第 '+position+' 项'+(disabled?'，音源已失效':''));
    drop.hidden=history;drop.setAttribute('aria-label','从队列移除 '+title+'，第 '+position+' 项');drop.title='移除';
    promote.disabled=disabled||first;
    promote.title=disabled?'音源失效，暂不可播放':first?'已排在下一首':history?'下一首播放':'移到下一首';
    promote.setAttribute('aria-label',promote.title+' '+title);
    cleanText(entry.promoteLabel,disabled?'已失效':first?'即将播放':'下一首');
  }
  function playRow(row){
    const entryId=row.dataset.queueId;
    if(rowsById.get(entryId)?.disabled)return toast('音源失效，暂不可播放');
    if(!history)return playQueueEntry(entryId);
    const index=state.tracks.findIndex(track=>track.id===row.dataset.trackId);
    if(index<0)return;
    goToTrack(index,true,1,{queueEntryId:''});
    closePlayQueue();
  }
  function promoteRow(row){
    if(history){
      const track=queueTrackLookup().get(row.dataset.trackId);
      if(enqueueTrackNext(track))toast('下一首播放 · '+track.title);
    }else{
      moveQueueItem(row.dataset.queueId,{playNext:true});
      list.scrollTop=0;
    }
  }
  function removeOne(entryId){
    const at=visible.indexOf(entryId);
    if(at<0)return;
    removeQueueEntries([entryId]);
    const next=rowsById.get(visible[Math.min(at,visible.length-1)]);
    focusAfterRemoval(next?.drop);
  }
  list.addEventListener('click',event=>{
    const row=rowFor(event.target),key=row?.dataset.queueId;
    if(!row)return;
    if(selecting){choose(key,event.shiftKey);return;}
    const button=event.target.closest('button');
    if(button?.matches('.queue-row-play'))playRow(row);
    else if(button?.matches('.queue-row-remove'))removeOne(key);
    else if(button?.matches('.queue-promote'))promoteRow(row);
  });
  drawer.addEventListener('keydown',event=>{
    if(event.isComposing||event.defaultPrevented||event.keyCode===229||event.target===search)return;
    if(event.key==='Escape'&&selecting){
      event.preventDefault();event.stopPropagation();setSelection(false);multi.focus();return;
    }
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&['z','y'].includes(event.key.toLowerCase())){
      const redo=event.shiftKey||event.key.toLowerCase()==='y';
      if(history)return;
      event.preventDefault();event.stopPropagation();
      if(!selecting)restoreQueueEdit(redo?'redo':'undo');
      return;
    }
    const row=rowFor(event.target);
    if(!row)return;
    const entryId=row.dataset.queueId;
    const dir=event.key==='ArrowUp'?-1:event.key==='ArrowDown'?1:0;
    if(event.altKey&&dir){
      event.preventDefault();event.stopPropagation();
      if(row.draggable)moveQueueItem(entryId,dir);
    }else if(!event.altKey&&!event.ctrlKey&&!event.metaKey){
      if(dir||event.key==='Home'||event.key==='End'){
        const keys=[...rowsById.keys()];
        const index=dir?keys.indexOf(entryId)+dir:event.key==='Home'?0:keys.length-1;
        const dest=rowsById.get(keys[index]);
        event.preventDefault();event.stopPropagation();
        if(dest){
          const next=selecting?dest.pick:event.target===row&&dest.node.draggable?dest.node:
            event.target.closest('.queue-row-remove')?dest.drop:event.target.closest('.queue-promote')&&!dest.promote.disabled?dest.promote:dest.play;
          next.focus({preventScroll:true});dest.node.scrollIntoView({block:'nearest',behavior:'instant'});
        }
      }else if(event.key==='Delete'&&!history&&!selecting){
        event.preventDefault();event.stopPropagation();removeOne(entryId);
      }else if(event.target===row&&(event.key==='Enter'||event.key===' ')){
        event.preventDefault();event.stopPropagation();
        if(selecting)choose(entryId,event.shiftKey);else playRow(row);
      }
    }
  });
  function finishDrag(){
    findMoveTarget(dragId)?.classList.remove('dragging');
    dragOver?.classList.remove('drag-target');dragId='';dragOver=null;
  }
  function bindReorder(){
    list.addEventListener('dragstart',event=>{
      const row=rowFor(event.target);
      if(!row?.draggable){event.preventDefault();return;}
      finishDrag();dragId=row.dataset.queueId;row.classList.add('dragging');
      if(event.dataTransfer){
        event.dataTransfer.setData('text/plain',dragId);event.dataTransfer.effectAllowed='move';
      }
    });
    list.addEventListener('dragover',event=>{
      const row=rowFor(event.target);
      if(!dragId||!row?.draggable||dragId===row.dataset.queueId)return;
      event.preventDefault();
      if(dragOver!==row){dragOver?.classList.remove('drag-target');dragOver=row;row.classList.add('drag-target');}
    });
    list.addEventListener('dragleave',event=>{
      if(dragOver&&!dragOver.contains(event.relatedTarget)){
        dragOver.classList.remove('drag-target');
        dragOver=null;
      }
    });
    list.addEventListener('drop',event=>{
      const row=rowFor(event.target),source=dragId;
      // Only a drag begun on a live, unfiltered row can change the order.
      if(!source)return;
      event.preventDefault();finishDrag();
      if(row?.draggable&&source!==row.dataset.queueId)moveQueueItem(source,row.dataset.queueId);
    });
    list.addEventListener('dragend',finishDrag);
  }
  bindReorder();
  function draw({opening,projection,history:recent,queuedTotal,recentTotal,edits}){
    const {rows,filtered:limited,total,matches}=projection;
    const reset=opening||history!==recent;
    if(reset||filtered!==limited||!queuedTotal){
      finishDrag();
      if(reset||!queuedTotal){selecting=false;chosen.clear();anchor='';}
    }
    if(history!==recent){rowsById.clear();list.replaceChildren();}
    history=recent;filtered=limited;
    if(chosen.size){
      const lookup=queueSlotLookup();
      chosen.forEach(key=>{if(!lookup.has(key))chosen.delete(key);});
    }
    if(dragId&&!rows.some(row=>row.id===dragId))finishDrag();
    visible=history?[]:rows.map(row=>row.id);
    drawer.dataset.tab=history?'history':'upnext';
    drawer.toggleAttribute('data-long-order',total>=1000);
    controls.hidden=history;
    id('queueUndo').disabled=!edits.undo;id('queueRedo').disabled=!edits.redo;
    for(const button of id('queueTabs').querySelectorAll('[data-queue-tab]')){
      const active=button.dataset.queueTab===drawer.dataset.tab;
      button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;
    }
    cleanText(id('queueTabCount'),String(queuedTotal));
    cleanText(id('queueHistoryCount'),String(recentTotal));
    cleanText(id('queueDrawerTitle'),history?'最近播放':'接下来播放');
    search.placeholder=history?'搜索最近播放的歌曲':'搜索歌名、歌手或专辑';
    search.setAttribute('aria-label',history?'搜索最近播放中的歌名、歌手或专辑':'搜索队列中的歌名、歌手或专辑');
    id('queueSearchClear').hidden=!search.value;
    list.setAttribute('aria-labelledby',history?'queueTabHistory':'queueTabUpNext');
    list.classList.toggle('history-mode',history);
    // Preserve row identity through reordering and appends. Never duplicate
    // handlers on historical rows, two identical recordings or a live drag.
    const next=new Map();
    for(const row of rows){
      const entry=rowsById.get(row.id)||makeRow();
      updateRow(entry,row);next.set(row.id,entry);
    }
    for(const [key,entry] of rowsById)if(!next.has(key))entry.node.remove();
    list.querySelectorAll(':scope > :not(.queue-row)').forEach(item=>item.remove());
    rowsById.clear();
    let before=list.firstElementChild;
    for(const [key,entry] of next){
      rowsById.set(key,entry);
      if(before!==entry.node)list.insertBefore(entry.node,before);
      else before=before.nextElementSibling;
    }
    if(!rows.length){
      const box=document.createElement('div');box.className='queue-empty';
      const title=document.createElement('strong'),prompt=document.createElement('small');
      title.textContent=filtered?'没有找到匹配歌曲':history?'还没有播放记录':'还没有待播歌曲';
      prompt.textContent=filtered?'换个关键词，或清空搜索。':history?'播放过的歌曲会按时间出现在这里。':'在歌曲菜单里选择「下一首播放」即可加入。';
      box.append(CollectionConsole.menuIcon(filtered?'list':history?'default':'next'),title,prompt);list.append(box);
    }else{
      if(filtered&&!history){
        const hint=document.createElement('p');hint.className='queue-filter-hint';
        hint.textContent='保留播放顺序，清空搜索后可拖动排序';list.prepend(hint);
      }
      if(matches>rows.length){
        const more=document.createElement('button');
        more.type='button';more.id='queueLoadMore';more.className='queue-load-more';
        more.textContent='再显示 '+Math.min(QUEUE_DRAWER_RENDER_LIMIT,matches-rows.length)+' 首 · 还有 '+(matches-rows.length)+' 首';
        more.onclick=()=>{
          const previous=rows.length,scroll=list.scrollTop;
          state.queueRenderLimit+=QUEUE_DRAWER_RENDER_LIMIT;
          renderPlayQueue();
          list.scrollTop=scroll;
          const first=[...rowsById.values()][previous];
          (selecting?first?.pick:first?.play)?.focus({preventScroll:true});
          first?.node.scrollIntoView({block:'nearest'});
        };
        list.append(more);
      }
    }
    const count=filtered?'找到 '+matches+' / '+total+' 首':history?'最近 '+recentTotal+' 首':queuedTotal+' 首等待播放';
    const duration=QueueView.durationLabel(projection);
    summary=count+(duration?' · '+duration:'');
    cleanText(clear,filtered?(history?'清空全部历史':'清空全部队列'):(history?'清空历史':'清空队列'));
    clear.disabled=!total;
    paintChoice();
    if(reset){
      list.scrollTop=0;
      if(history)requestAnimationFrame(()=>{
        if(history&&drawer.classList.contains('open'))list.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
      });
    }
  }
  function focusMoved(entryId){
    if(!drawer.classList.contains('open')||history||selecting)return;
    const entry=rowsById.get(entryId);
    if(entry)(entry.node.draggable?entry.node:entry.play).focus();
  }
  window.QueueDrawer={draw,sync,finishDrag,focusMoved,refreshNext:()=>{if(drawer.classList.contains('open'))updateNext();}};
})();

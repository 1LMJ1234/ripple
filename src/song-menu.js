/* One anchored surface for pointer, context and keyboard entry. The cover
   and the popover stay mounted while the command list changes underneath. */
(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const menu=byId('songActionMenu'), head=menu.querySelector('header'), actions=byId('songActions');
  const picker=byId('addToPlaylistMenu'), field=picker.querySelector('input'), newList=byId('addToNewPlaylist');
  const previous=byId('songActionBack'), targets=picker.querySelector('.playlist-targets');
  const message=picker.querySelector('[role=status]');
  const item=action=>actions.querySelector('[data-action="'+action+'"]');
  const visible=()=>menu.matches(':popover-open');
  let anchor=null, songId='', installed=false;
  function restore(){
    if(anchor?.getClientRects().length&&!anchor.closest('[inert]'))return anchor.focus({preventScroll:true});
    if(state.activeView!=='library')return;
    const row=byId('trackList').querySelector('[data-track-id="'+CSS.escape(songId)+'"]');
    (row?.querySelector('.row-more')||byId('librarySearch')).focus({preventScroll:true});
  }
  function dismiss(restoreFocus=true){
    if(!visible())return;
    menu.hidePopover();
    if(restoreFocus)restore();
  }
  function reset(){
    if(anchor?.hasAttribute('aria-haspopup'))anchor.setAttribute('aria-expanded','false');
    field.value='';targets.replaceChildren();message.hidden=true;
    picker.hidden=true;previous.hidden=true;actions.hidden=false;
    menu.removeAttribute('data-picking');
    menu.setAttribute('aria-label','歌曲操作');
    menu.scrollTop=0;
  }
  function filter(){
    const terms=LibrarySearch.terms(field.value);
    let count=0;
    for (const button of targets.children) {
      button.hidden=!LibrarySearch.matches(button.dataset.title,terms);
      if(!button.hidden)count++;
    }
    message.hidden=count>0;
    message.textContent=targets.children.length?'没有匹配的歌单，可用上方名称新建。':'输入歌单名，再点“新建”。';
    targets.scrollTop=0;
  }
  function choose(){
    if(!picker.hidden)return;
    const fragment=document.createDocumentFragment();
    for(const list of LocalPlaylistsUI.read()){
      const added=list.items.some(t=>t.id===songId);
      const b=document.createElement('button'), label=document.createElement('span'), count=document.createElement('small');
      b.type='button';b.dataset.list=list.id;b.dataset.title=LibrarySearch.text([list.name]);
      b.className='song-menu-action';b.disabled=added;
      label.textContent=list.name;count.textContent=added?'已添加':list.items.length+' 首';
      b.append(CollectionConsole.menuIcon(added?'checked':'quickMine'),label,count);
      fragment.append(b);
    }
    targets.replaceChildren(fragment);field.value='';filter();
    menu.dataset.picking='';
    menu.setAttribute('aria-label','添加到歌单');
    previous.hidden=false;actions.hidden=true;picker.hidden=false;
    field.focus({preventScroll:true});UiMotion.content(picker,1);
  }
  function up(){
    actions.hidden=false;previous.hidden=true;picker.hidden=true;field.value='';
    menu.removeAttribute('data-picking');menu.setAttribute('aria-label','歌曲操作');
    item('playlist').focus({preventScroll:true});UiMotion.content(actions,-1);
  }
  function add(id){
    const track=queueTrackLookup().get(songId);
    if(!track){dismiss();return toast('这首歌已从曲库移除');}
    const result=LocalPlaylistsUI.addSong(track,{id,name:field.value});
    if(result.ok){dismiss();toast(result.message);}
    else{message.hidden=false;message.textContent=result.message;}
  }
  function act(action){
    const index=state.tracks.findIndex(t=>t.id===songId),song=state.tracks[index];
    if(!song){dismiss();return toast('这首歌已从曲库移除');}
    if(action==='playlist')return choose();
    dismiss(false);
    switch(action){
      case 'play': selectTrack(index,true);switchView('player');return;
      case 'next': queueLibraryNext(index);break;
      case 'like': toggleTrackLike(song);toast(state.liked.has(song.id)?'已收藏歌曲':'已取消收藏');break;
      case 'artist': LibraryNavigation.searchAll(song.artist||'');return;
      case 'copy':
        navigator.clipboard.writeText([song.title,song.artist||'未知歌手',song.album||'未知专辑'].join('\n'))
          .then(()=>toast('歌曲信息已复制'),()=>toast('无法访问剪贴板'));
        break;
    }
    restore();
  }
  function keyboard(event){
    if(event.isComposing||event.keyCode===229||event.defaultPrevented)return;
    const key=event.key;
    const stop=()=>{event.preventDefault();event.stopPropagation();};
    if(key==='Escape'){
      stop();
      if(picker.hidden)dismiss();
      else if(field.value){field.value='';filter();field.focus();}
      else up();
      return;
    }
    if(event.altKey&&key==='ArrowLeft'){
      stop();if(picker.hidden)dismiss();else up();return;
    }
    if(event.altKey||event.ctrlKey||event.metaKey)return;
    if(picker.hidden){
      if(key==='Tab'){dismiss();return;}
      if(key==='ArrowRight'&&event.target===item('playlist')){stop();choose();return;}
      if(key.startsWith('Arrow')||key==='Home'||key==='End')BrowseMenu.step(event,BrowseMenu.buttons(actions));
      return;
    }
    if(key==='ArrowLeft'&&event.target!==field){stop();up();return;}
    if(key==='Enter'&&event.target===field){
      stop();
      const available=BrowseMenu.buttons(targets);
      if(field.value.trim()&&available.length===1)add(available[0].dataset.list);
      else (available[0]||newList).focus();
    }else if(key==='ArrowUp'||key==='ArrowDown'){
      BrowseMenu.step(event,[field,...BrowseMenu.buttons(targets)]);
    }else if(event.target!==field&&(key==='Home'||key==='End')){
      BrowseMenu.step(event,BrowseMenu.buttons(targets));
    }
  }
  function open(row,trigger,point){
    const song=state.tracks[Number(row.dataset.index)];
    if(!song)return;
    if(visible())dismiss(false);
    reset();
    songId=song.id;anchor=trigger;
    if(trigger.hasAttribute('aria-haspopup'))trigger.setAttribute('aria-expanded','true');
    head.querySelector('.cc-jacket')?.remove();
    previous.after(CollectionConsole.jacket(song));
    head.querySelector('strong').textContent=song.title;
    head.querySelector('small').textContent=song.artist||'未知歌手';
    head.title=[song.title,song.artist,song.album].filter(Boolean).join(' · ');
    const liked=state.liked.has(songId);
    item('like').setAttribute('aria-checked',String(liked));
    item('like').querySelector('span').textContent=liked?'取消收藏':'收藏歌曲';
    item('next').disabled=state.tracks[state.current]?.id===songId;
    const origin=trigger.getBoundingClientRect();
    const anchorRect=rect=>{
      if(!point)return rect;
      const x=rect.left+point.x-origin.left, y=rect.top+point.y-origin.top;
      return {left:x,right:x,top:y,bottom:y};
    };
    menu.showPopover();
    BrowseMenu.follow(menu,trigger,{side:true,align:'center',width:352,ceiling:58,
      anchorRect,clip:byId('trackList'),avoid:byId('miniPlayer')},()=>dismiss(false));
    item('play').focus({preventScroll:true});
  }
  function install(){
    if(installed)return;installed=true;
    previous.append(CollectionConsole.symbol('M20 12H4m7-7-7 7 7 7'));
    for(const b of actions.querySelectorAll('[data-action]'))b.prepend(CollectionConsole.menuIcon(b.dataset.action));
    previous.onclick=up;
    newList.onclick=()=>add();
    menu.addEventListener('click',event=>{
      const b=event.target.closest('button');
      if(!b||b.disabled)return;
      if(b.hasAttribute('data-action'))act(b.dataset.action);
      if(b.hasAttribute('data-list'))add(b.dataset.list);
    });
    menu.addEventListener('keydown',keyboard);
    menu.addEventListener('beforetoggle',event=>{
      if(event.newState==='closed'&&anchor?.hasAttribute('aria-haspopup'))anchor.setAttribute('aria-expanded','false');
    });
    menu.addEventListener('toggle',()=>{
      if(visible())return;
      anchor=null;songId='';field.value='';targets.replaceChildren();
    });
    field.addEventListener('input',event=>{if(!event.isComposing)filter();});
    field.addEventListener('compositionend',filter);
    const library=byId('trackList');
    library.addEventListener('contextmenu',event=>{
      const row=event.target.closest('.track-row[data-index]');
      if(!row)return;
      event.preventDefault();
      open(row,row,{x:event.clientX,y:event.clientY});
    });
    library.addEventListener('click',event=>{
      const trigger=event.target.closest('.row-more');
      if(!trigger)return;
      event.preventDefault();event.stopImmediatePropagation();
      open(trigger.closest('.track-row'),trigger);
    },true);
    library.addEventListener('keydown',event=>{
      const row=event.target.closest('.track-row[data-index]');
      if(!row||event.isComposing)return;
      const more=event.target.closest('.row-more');
      if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'||more&&['Enter',' '].includes(event.key)){
        event.preventDefault();event.stopImmediatePropagation();
        open(row,more||row);
      }
    },true);
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
  window.SongMenu={dismiss,visible};
})();

/* The library, playlists, online providers and queue each keep their own
   controllers. Recompose their existing controls, never duplicate a route. */
(()=>{
  'use strict';
  const id=key=>document.getElementById(key);
  const make=(tag,cls='',text='')=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text)node.textContent=text;
    return node;
  };
  const watch=(el,fn,options={childList:true})=>new MutationObserver(fn).observe(el,options);
  const control=(text,run)=>{
    const node=make('button','',text);
    node.type='button';node.onclick=run;return node;
  };
  const symbol=(d)=>{
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
    icon.classList.add('cc-symbol');
    const path=document.createElementNS(icon.namespaceURI,'path');
    path.setAttribute('d',d);icon.append(path);return icon;
  };
  const paths={
    more:'M4 12h.2M12 12h.2M20 12h.2',play:'M7 4l12 8-12 8z',
    import:'M12 4v16M4 12h16',download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
    edit:'M14 5l5 5M3 21l5-1L21 7l-4-4L4 16z',remove:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v7M14 10v7',
    music:'M9 17V6l11-3v12M9 17a3 3 0 1 1-3-3h3M20 15a3 3 0 1 1-3-3h3',
    search:'M17 17l5 5M18 10a8 8 0 1 0-16 0 8 8 0 0 0 16 0Z',
    view:'M4 5h4v4H4zM4 15h4v4H4zM12 7h8M12 17h8',
    account:'M4 20a8 5 0 0 1 16 0M16 8a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z',
    library:'M5 4v16m5-16v16m5-15 5 14',local:'M3 7h18v12H3zM7 7V4h7l3 3',
    cloud:'M6 18a4 4 0 0 1-.4-8A6.5 6.5 0 0 1 18 9a4.5 4.5 0 1 1 0 9z'
  };
  const menuIcons={
    checked:'M4 12l5 5L20 6',play:paths.play,next:'M4 5l10 7-10 7zM18 5v14',
    like:'M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6Z',
    artist:paths.account,copy:'M9 9h11v12H9zM5 16H3V3h12v2',
    playlist:'M3 5h17M3 11h9M3 17h5M17 13v8m-4-4h8',
    list:paths.view,grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    collage:'M4 4h7v10H4zM14 4h6v5h-6zM4 17h7v3H4zM14 12h6v8h-6z',
    default:'M4 6h16M4 12h12M4 18h8',title:paths.music,album:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
    duration:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
    added:'M4 6h16v14H4zM8 3v6M16 3v6M5 11h14M9 15h1',
    quickMine:paths.music,quickDaily:'M3 12h1M20 12h1M12 3v1M12 20v1M5 5l1 1M18 18l1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
    quickAiRadio:'M4 8h16v12H4zM5 8l12-5M12 14a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M15 13h2M15 16h2',
    quickStats:'M4 19v-6M9 19V5M14 19V9M19 19v-8',
    quickSmart:'M9 4l2 6 6 2-6 2-2 6-2-6-5-2 5-2zM18 3v6m-3-3h6',
    libraryCheckup:'M3 13h4l3-8 4 14 3-9 2 3h2'
  };
  function menuIcon(key){return symbol(menuIcons[key]||menuIcons.like)}
  // Artwork is read only from existing local references. Fixture, private and
  // offline screens must never trigger a cover or provider request.
  function artwork(track){
    const url=track?.coverUrl||'';
    return /^(?:blob:|data:image\/|file:\/\/\/(?!\/))/i.test(url)?url:'';
  }
  function jacket(track,playlist){
    const wrap=make('span','cc-jacket');wrap.setAttribute('aria-hidden','true');
    const sources=[];
    if(track){
      const url=artwork(track);if(url)sources.push(url);
    }else if(playlist){
      const tracks=queueTrackLookup();
      for(const item of playlist.items){
        const url=artwork(tracks.get(item.id));
        if(url&&!sources.includes(url))sources.push(url);
        if(sources.length===4)break;
      }
      if(sources.length<4)sources.splice(1);
    }
    if(!sources.length)wrap.append(symbol(paths.music));
    if(sources.length===4)wrap.classList.add('cc-mosaic');
    for(const url of sources){
      const image=make('img');image.alt='';image.loading='lazy';image.decoding='async';image.draggable=false;
      image.onerror=()=>{image.remove();if(!wrap.children.length)wrap.append(symbol(paths.music));};
      image.src=url;wrap.append(image);
    }
    return wrap;
  }
  function library(){
    const view=id('libraryView');
    id('libraryAdd').prepend(symbol(paths.import));
    const layout=view.querySelector('.library-explorer .browse-switch');
    const label=layout.querySelector('summary');
    label.replaceChildren(symbol(paths.view),make('span','cc-label','视图与排序'));
    label.setAttribute('aria-label','视图与排序');
    label.title='切换列表、网格、拼贴或更改排序';
    layout.classList.add('cc-layout');
    const dock=id('libraryDiscovery');
    for(const b of document.querySelectorAll('#librarySortMenu [data-order]'))b.prepend(menuIcon(b.dataset.order));
    for(const b of dock.querySelectorAll('.quick-card'))b.querySelector('i')?.replaceWith(menuIcon(b.id));
    for(const choice of layout.querySelectorAll('[data-browse-choice]'))choice.prepend(menuIcon(choice.dataset.browseChoice));
    for(const header of view.querySelectorAll('.feature-studio-head')){
      const back=header.querySelector('button');
      back.replaceChildren(symbol('M20 12H4m7-7-7 7 7 7'),'曲库');
      back.setAttribute('aria-label','返回曲库');
    }
  }
  function playlistTools(card){
    const commands=card.querySelector('.local-playlist-buttons');
    if(commands.querySelector('.cc-playlist-menu'))return;
    const menu=make('span','cc-playlist-menu browse-menu-popover');
    menu.popover='auto';
    const more=control('',e=>e.stopPropagation());
    more.popoverTargetElement=menu;
    menu.addEventListener('beforetoggle',event=>{
      if(event.newState==='open')requestAnimationFrame(()=>{
        if(!menu.matches(':popover-open'))return;
        BrowseMenu.follow(menu,more,{width:190,ceiling:62},()=>menu.hidePopover());
        if(more.matches(':focus-visible'))BrowseMenu.buttons(menu)[0]?.focus({preventScroll:true});
      });
    });
    more.className='cc-actions';
    more.append(symbol(paths.more));
    more.setAttribute('aria-label',card.querySelector('strong').textContent+'的更多操作');
    more.title='更多操作';
    more.setAttribute('aria-expanded','false');
    menu.addEventListener('toggle',()=>more.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
    menu.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();menu.hidePopover();more.focus({preventScroll:true});}
      else if(e.key.startsWith('Arrow')||e.key==='Home'||e.key==='End')BrowseMenu.step(e,BrowseMenu.buttons(menu));
    });
    menu.addEventListener('click',e=>{
      if(!e.target.closest('button')){e.stopPropagation();return;}
      menu.hidePopover();
    });
    for(const b of commands.querySelectorAll('button:not([data-play])')){
      b.append(document.createTextNode(b.title));menu.append(b);
    }
    commands.append(more,menu);
  }
  const backSymbol=()=>symbol('M20 12H4m7-7-7 7 7 7');
  function playlists(){
    const view=id('mineView');
    for(const b of view.querySelectorAll('.cc-identities [data-scope]')){
      b.prepend(symbol(paths[b.dataset.scope==='all'?'library':b.dataset.scope]));
    }
    id('mineBack').append(backSymbol());
    id('minePlayAll').prepend(symbol(paths.play));
    view.querySelector('.playlist-create-menu summary').prepend(symbol(paths.import));
    const layout=view.querySelector('.browse-switch');
    if(layout){
      const summary=layout.querySelector('summary');
      summary.replaceChildren(symbol(paths.view),make('span','cc-label','视图'));
      summary.setAttribute('aria-label','切换歌单视图');
      summary.title='切换列表、网格或拼贴';
      layout.classList.add('cc-layout');
      for(const b of layout.querySelectorAll('[data-browse-choice]'))b.prepend(menuIcon(b.dataset.browseChoice));
    }
  }
  function playlistCards(items){
    const grid=id('localPlaylistGrid'),lists=new Map(items.map(p=>[p.id,p]));
    const icons={play:'play',export:'download',rename:'edit',delete:'remove'};
    for(const card of grid.querySelectorAll('.local-playlist-card')){
      const art=card.querySelector('.local-playlist-icon');
      if(art)art.replaceWith(jacket(null,lists.get(card.dataset.id)));
      for(const b of card.querySelectorAll('.local-playlist-buttons button')){
        if(b.querySelector('svg'))continue;
        const key=Object.keys(icons).find(k=>k in b.dataset);
        if(!key)continue;
        b.setAttribute('aria-label',b.title);
        b.replaceChildren(symbol(paths[icons[key]]));
      }
      playlistTools(card);
    }
  }
  function playlistDetail(playlist){
    const detail=id('localPlaylistDetail');
    id('localPlaylistBack').append(backSymbol());
    id('localPlaylistPlayAll').prepend(symbol(paths.play));
    (id('playlistFirstSong')||id('localPlaylistAdd')).prepend(symbol(paths.import));
    id('localPlaylistBack').after(jacket(null,playlist));
  }
  function playlistRow(item,track,index,total){
    const row=make('div','local-playlist-row'+(track?'':' missing'));
    Object.assign(row.dataset,{itemId:item.id,live:track?'1':'',slot:index});
    row.setAttribute('role','listitem');
    row.setAttribute('aria-posinset',index+1);
    row.setAttribute('aria-setsize',total);
    row.style.setProperty('--slot',index);
    const play=make(track?'button':'span','local-row-play');
    if(track){play.type='button';play.dataset.playIndex=track.id;}
    play.title=(track?'播放 ':'')+item.title;
    play.append(jacket(track),make('span','cc-song-name',item.title));
    const artist=make('small','',track?(item.artist||track.artist):'原曲已不在曲库');
    artist.title=artist.textContent;
    const remove=make('button','','×');
    remove.type='button';remove.dataset.removeItem=item.id;
    remove.title='从歌单移除';
    remove.setAttribute('aria-label','从歌单移除 '+item.title);
    row.append(play,artist,remove);
    return row;
  }
  // Page navigation and row reordering have dedicated animators. Local swaps
  // own only the revealed pane, its caption and (when present) the same cover.
  function installCollectionMotion(){
    const running=new Map(),reduce=matchMedia('(prefers-reduced-motion: reduce)');
    const enabled=()=>!document.hidden&&motionAllowed()&&!document.body.classList.contains('app-booting');
    function stop(node){
      const previous=running.get(node);
      if(previous){previous.cancel();running.delete(node);}
    }
    function clear(host){
      for(const node of running.keys())if(!node.isConnected||host.contains(node))stop(node);
    }
    function animate(node,frames,kind='page'){
      if(!node||!enabled()||!node.isConnected||node.closest('[hidden],[inert],.view[aria-hidden=true],#queueDrawer[aria-hidden=true]'))return;
      stop(node);
      const effect=node.animate(frames,{duration:UiMotion.timing(kind),easing:'cubic-bezier(.18,.78,.23,1)'});
      effect.id='collection-'+kind;
      running.set(node,effect);
      effect.onfinish=effect.oncancel=()=>{if(running.get(node)===effect)running.delete(node);};
    }
    function enter(node,direction=1,kind='page'){
      const d=direction*(kind==='menu'?7:15);
      animate(node,[{opacity:.58,translate:d+'px 3px'},{opacity:1,translate:'0px 0px'}],kind);
    }
    function followCover(from,to){
      if(!from?.width||!to||!enabled())return;
      stop(to);
      const rect=to.getBoundingClientRect();
      if(!rect.width)return;
      const dx=from.x-rect.x+(from.width-rect.width)*.5;
      const dy=from.y-rect.y+(from.height-rect.height)*.5;
      const scale=from.width/rect.width;
      if(Math.abs(dx)+Math.abs(dy)<2&&Math.abs(scale-1)<.03)return;
      // Travel within the content viewport. Do not leave a cloned picture
      // over an unrelated view if a second command interrupts the motion.
      animate(to,[{translate:dx+'px '+dy+'px',scale:String(scale),opacity:.76},
        {translate:'0px 0px',scale:'1',opacity:1}],'artwork');
    }
    const reduceNow=()=>{if(!enabled())clear(document);};
    reduce.addEventListener('change',reduceNow);
    document.addEventListener('visibilitychange',reduceNow);
    function discardHidden(){
      for(const node of running.keys()){
        if(!node.isConnected||node.closest('.view[aria-hidden=true],#queueDrawer[aria-hidden=true],[inert]'))stop(node);
      }
      reduceNow();
    }
    document.addEventListener('ripple:view-changed',discardHidden);
    watch(document.body,discardHidden,{attributes:true,attributeFilter:['class']});

    // Observe only changes of navigational state. Typing in a filter or a
    // background metadata refresh should never restart an entrance.
    function onChange(node,attributes,read,run){
      let last=read();
      watch(node,()=>{
        const next=read();if(next===last)return;
        const before=last;last=next;
        if(enabled()&&!node.closest('.view[aria-hidden=true],#queueDrawer[aria-hidden=true],[inert]'))run(next,before);
      },attributes?{attributes:true,attributeFilter:attributes}:{childList:true});
    }
    const library=id('libraryView'),list=id('trackList'),mine=id('mineView');
    const queue=id('queueDrawer');
    const capture=el=>enabled()?el?.getBoundingClientRect():null;
    let groupArt,playlistArt,playlistOrigin;
    library.addEventListener('click',e=>{
      const source=e.target.closest('.library-group-card,#libraryGroupBack');
      if(source)groupArt={key:source.dataset.libraryGroup||state.libraryGroup,
        rect:capture(source.querySelector('.library-group-cover,.cc-jacket'))};
    },true);
    onChange(id('libraryFilterSummary'),null,()=>JSON.stringify([state.libraryFacet,state.librarySource,state.libraryGroup]),()=>{
      const before=groupArt;groupArt=null;
      clear(list);
      if(!state.libraryGroup&&list.dataset.renderMode==='groups')enter(list,before?-1:1);
      else enter(id('libraryFilterSummary'),1,'menu');
      if(before?.rect){
        const target=state.libraryGroup?library.querySelector('#libraryGroupBack .cc-jacket'):
          list.querySelector('[data-library-group="'+CSS.escape(before.key)+'"] .library-group-cover');
        followCover(before.rect,target);
      }
    });
    const studios=library.querySelectorAll('.feature-studio,#librarySheet,#libraryLyrics,#aiRadioStudio');
    for(const node of studios)onChange(node,['hidden'],()=>node.hidden,hidden=>{
      if(hidden)clear(node);
      enter(hidden?id('libraryList'):node,hidden?-1:1);
    });

    mine.addEventListener('click',e=>{
      const source=e.target.closest('.local-playlist-card,.playlist-card');
      if(source&&!e.target.closest('.local-playlist-buttons,input')){
        playlistOrigin=source.matches('.playlist-card')
          ? '[data-platform="'+CSS.escape(source.dataset.platform)+'"][data-playlist-id="'+CSS.escape(source.dataset.playlistId)+'"]'
          : '.local-playlist-card[data-id="'+CSS.escape(source.dataset.id)+'"]';
        playlistArt=capture(source.querySelector('.cc-jacket,.playlist-cover'));
      }else if(e.target.closest('#localPlaylistBack,#mineBack'))playlistArt=capture(e.target.closest('.playlist-detail-head').querySelector('.cc-jacket'));
    },true);
    const playlistState=()=>[mine.dataset.playlistDetail||'',id('localPlaylistDetail').dataset.playlist||'',
      id('mineDetail').dataset.playlist||'',mine.dataset.playlistLayout,mine.dataset.playlistScope].join('|');
    let lastPlaylist=playlistState();
    function revealPlaylist(){
      const current=playlistState();if(current===lastPlaylist)return;
      const previous=lastPlaylist;lastPlaylist=current;
      const before=playlistArt;playlistArt=null;
      if(!enabled()||mine.inert)return;
      const kind=mine.dataset.playlistDetail;
      const panel=kind==='local'?id('localPlaylistDetail'):kind==='cloud'?id('mineDetail'):id('mineHome');
      clear(id('playlistWorkspace'));
      enter(panel,!kind&&previous[0]!=='|'?-1:1);
      if(before){
        const target=kind?panel.querySelector('.playlist-detail-head .cc-jacket'):
          playlistOrigin&&panel.querySelector(playlistOrigin)?.querySelector('.cc-jacket,.playlist-cover');
        followCover(before,target);
      }
    }
    watch(mine,revealPlaylist,{attributes:true,attributeFilter:['data-playlist-layout','data-playlist-scope','data-playlist-detail']});
    for(const p of ['localPlaylistDetail','mineDetail'])watch(id(p),revealPlaylist,{attributes:true,attributeFilter:['data-playlist']});

    onChange(queue,['data-expanded'],()=>queue.hasAttribute('data-expanded'),expanded=>{
      const sign=expanded?-1:1;
      enter(id('queueNow'),sign);enter(id('queueTabs'),-sign,'menu');
    });
    onChange(queue,['data-choosing'],()=>queue.hasAttribute('data-choosing'),active=>{
      enter(id('queueEditActions'),active?1:-1,'menu');
    });
    onChange(queue,['data-tab'],()=>queue.dataset.tab,tab=>{
      // Queue rows and the list itself already animate via UiMotion.
      enter(id('queueDrawerTitle'),tab==='history'?1:-1,'menu');
    });

    MusicFinder.bindMotion({capture,clear,enter,animate,followCover});

    // Outer popovers already have a transform-origin and a release animation.
    // Give the content of larger popovers a second, bounded depth cue.
    document.addEventListener('toggle',event=>{
      const popup=event.target;
      if(!popup.matches?.('#songActionMenu,#libraryDiscovery,#librarySortMenu'))return;
      if(event.newState!=='open'){clear(popup);return;}
      const first=popup.querySelector('header .cc-jacket,#personalDockGroups,h3');
      if(first)animate(first,[{opacity:.55,translate:'0px 5px'},{opacity:1,translate:'0px 0px'}],'menu');
    },true);
  }
  window.CollectionConsole={artwork,jacket,symbol,menuIcon,playlistCards,playlistDetail,playlistRow};
  window.addEventListener('DOMContentLoaded',()=>{
    library();playlists();installCollectionMotion();
  },{once:true});
})();

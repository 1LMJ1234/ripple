/* A modal local search, owned by one controller across all four pages.
   Search inputs, bookmarks and query indexes never go to disk here. */
(function(root){
  'use strict';
  const SONGS='本地音乐',LISTS='本地歌单',PAGE=60;
  function ranked(items,query,search){
    const terms=search.terms(query),key=search.fold(query);
    const matches=[[],[],[],[]];
    // Keep the original library order for equal relevance without sorting
    // the whole library on every keystroke.
    for(const item of items){
      if(!search.matches(item.keys,terms))continue;
      const bucket=!key||item.title===key?0:item.title.startsWith(key)?1:item.title.includes(key)?2:3;
      matches[bucket].push(item);
    }
    return matches.flat();
  }
  if(typeof module==='object'&&module.exports){module.exports={ranked};return;}

  function install(){
    const id=key=>document.getElementById(key);
    if(id('musicFinder'))return;
    const {artwork,jacket,symbol}=CollectionConsole;
    const node=(tag,cls,copy)=>{
      const el=document.createElement(tag);
      if(cls)el.className=cls;
      if(copy)el.textContent=copy;
      return el;
    };
    const button=(kind,label,run)=>{
      const b=node('button','',label);
      b.type='button';b.dataset.finderAction=kind;b.onclick=run;
      return b;
    };
    const dialog=node('dialog');
    dialog.id='musicFinder';dialog.setAttribute('aria-labelledby','finderHeading');
    dialog.innerHTML='<header><button type="button" id="finderBack" aria-label="返回搜索结果" title="返回（Esc）" hidden></button>'+
      '<h2 id="finderHeading">搜索音乐</h2>'+
      '<div class="cc-finder-field"><input type="search" autocomplete="off" autofocus spellcheck="false" aria-label="歌曲、歌手、专辑或歌单" placeholder="搜索本地歌曲、歌手、专辑或歌单" aria-keyshortcuts="ArrowDown ArrowUp Enter Escape">'+
      '<button type="button" id="finderErase" hidden>清空</button><span class="cc-keys" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> 选择</span></div>'+
      '<button type="button" aria-label="关闭搜索" title="关闭搜索"></button></header>'+
      '<div class="finder-results"></div><p class="finder-count" role="status"></p>'+
      '<footer><p>仅搜索本机内容，选择在线搜索才会发送关键词。</p><button type="button" disabled>搜索在线音乐</button></footer>';
    document.body.append(dialog);
    const find=selector=>dialog.querySelector(selector);
    const back=id('finderBack'),heading=id('finderHeading'),field=find('.cc-finder-field'),input=find('input'),erase=id('finderErase');
    const close=find('header button:last-child'),list=find('.finder-results'),status=find('[role=status]'),online=find('footer button');
    field.prepend(symbol('M17 17l5 5M18 10a8 8 0 1 0-16 0 8 8 0 0 0 16 0Z'));
    back.append(symbol('M20 12H4m7-7-7 7 7 7'));
    close.append(symbol('M6 6l12 12m0-12L6 18'));
    online.dataset.finderAction='online';
    online.prepend(symbol('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-7 9 0 18 7-9 0-18'));
    let tracks=[],lists=[],timer,selection=null,group='',limit=PAGE,overviewTop=0,epoch=0;
    let motion,sourcePage,preferredSource='',overProfile=false;
    function leaveProfile(){
      if(overProfile)TrackProfile.close();
      overProfile=false;
    }
    const fly=(forward,draw,cover,target)=>{
      const from=motion?.capture(cover),frame=motion?.capture(dialog);
      motion?.clear(dialog);
      draw();
      if(!motion||!frame?.width||!dialog.open)return;
      const end=dialog.getBoundingClientRect();
      const to=target?.();
      if(!list.scrollTop&&Math.abs(end.height-frame.height)>3){
        motion.animate(dialog,[{height:frame.height+'px'},{height:end.height+'px'}]);
      }
      if(selection){
        for(const part of list.querySelectorAll('.finder-song > :not(.finder-art)'))motion.enter(part,1);
      }else motion.enter(list,forward?1:-1);
      if(to)motion.followCover(from,to);
    };
    function describe(){
      const detail=!!selection;
      dialog.dataset.step=detail?'detail':group?'all':'preview';
      heading.textContent=detail?'歌曲详情':group||'搜索音乐';
      back.hidden=!detail&&!group;
      back.setAttribute('aria-label',detail?'返回搜索结果':'返回分区结果');
      field.hidden=input.hidden=detail;
      erase.hidden=detail||!input.value;
      online.disabled=detail||!input.value.trim();
    }
    function showDetail(track,origin){
      const sourceCover=origin.closest('.finder-row')?.querySelector('.cc-jacket');
      fly(true,()=>{
        const content=document.createDocumentFragment();
        selection={content,top:list.scrollTop,origin,jacket:sourceCover};
        content.append(...list.childNodes);
        describe();
        const box=node('section','finder-song'),art=node('div','finder-art');
        const url=artwork(track);
        if(url){
          const image=new Image();image.src=url;image.alt='';art.append(image);
        }else art.append(CollectionConsole.menuIcon('title'));
        const title=node('h3','',track.title||'未命名歌曲');
        const artist=node('p','',track.artist||'未知歌手');
        const facts=node('dl');
        for(const [key,value] of [['专辑',track.album],['类型',trackGenres(track).join(' / ')],['时长',track.duration&&formatTime(track.duration)],['年份',track.year]]){
          if(value)facts.append(node('dt','',key),node('dd','',String(value)));
        }
        const actions=node('div','finder-actions');
        const playButton=button('play','播放',()=>play(track));
        playButton.prepend(CollectionConsole.menuIcon('play'));
        const next=button('next','下一首播放',()=>{
          const current=state.tracks.find(t=>t.id===track.id&&t.path);
          if(!current)return toast('这首歌已从曲库移除');
          if(enqueueTrackNext(current)){next.textContent='已加入待播';next.disabled=true;playButton.focus({preventScroll:true});}
        });
        next.prepend(CollectionConsole.menuIcon('next'));
        actions.append(playButton,next);
        box.append(art,title,artist,facts,actions);
        list.append(box);list.scrollTop=0;back.focus({preventScroll:true});
        status.textContent=title.textContent+' · '+artist.textContent;
      },sourceCover,()=>find('.finder-art'));
    }
    function retreat(){
      if(selection){
        const {content,top,origin,jacket}=selection;
        fly(false,()=>{
          selection=null;describe();
          list.replaceChildren(content);list.scrollTop=top;
          origin.focus({preventScroll:true});status.textContent='';
        },find('.finder-art'),()=>jacket);
      }else if(group){
        const prior=group;
        fly(false,()=>{
          group='';show();list.scrollTop=overviewTop;
          const section=[...list.children].find(item=>item.getAttribute('aria-label')===prior);
          (section?.querySelector('[data-finder-action=expand]')||input).focus({preventScroll:true});
        });
      }else dialog.close();
    }
    // Retain primitives only. A later Back rebuilds the results from live
    // tracks, so removed songs and playlists cannot be invoked accidentally.
    function depart(destination,anchor,options={}){
      const bookmark={query:input.value,top:list.scrollTop,overviewTop,group,limit,
        key:anchor?.dataset.key,action:anchor?.dataset.finderAction};
      dialog.close();leaveProfile();
      switchView(destination,{...options,onBack:()=>open(bookmark)});
    }
    function play(track){
      const index=state.tracks.findIndex(t=>t.id===track.id&&t.path);
      if(index<0)return toast('这首歌已从曲库移除');
      dialog.close();leaveProfile();selectTrack(index,true);
      if(state.activeView!=='player')switchView('player');
    }
    function playlist(playlist,anchor){
      if(!LocalPlaylistsUI.read().some(item=>item.id===playlist.id))return toast('歌单已被移除');
      depart('mine',anchor,{localOnly:true});
      PlaylistWorkspace.revealLocal();
      LocalPlaylistsUI.showDetail(playlist.id);
    }
    function show(){
      clearTimeout(timer);timer=0;
      if(!dialog.open||selection)return;
      const query=input.value.trim();
      describe();
      const fragment=document.createDocumentFragment(),totals=[];
      function section(label,index,max){
        if(group&&group!==label)return;
        const items=ranked(index,query,LibrarySearch);
        totals.push(label+' '+items.length);
        const part=node('section','finder-group'),title=node('h3');
        part.setAttribute('aria-label',label);
        title.append(node('span','',label),node('small','',String(items.length)));
        if(!group&&items.length>max){
          const expand=button('expand','查看全部',()=>{
            overviewTop=list.scrollTop;
            fly(true,()=>{group=label;limit=PAGE;show();back.focus({preventScroll:true});});
          });
          expand.setAttribute('aria-label','查看全部'+label);
          title.append(expand);
        }
        part.append(title);fragment.append(part);
        if(!items.length)part.append(node('p','finder-empty',query?'没有匹配的'+label:label+'暂时为空'));
        const more=button('more','载入更多',()=>{
          const top=list.scrollTop,start=limit;
          limit+=PAGE;append(start,limit);list.scrollTop=top;
          const focus=part.querySelectorAll('.finder-row > button:first-child')[start];
          focus?.focus({preventScroll:true});focus?.scrollIntoView({block:'nearest',behavior:'instant'});
          status.textContent='已经显示 '+Math.min(limit,items.length)+' 项';
        });
        const all=label===SONGS&&(group||!tracks.length)?button('library',tracks.length?'在曲库中查看':'去曲库导入音乐',()=>{
          depart('library',all,{localOnly:true});
          LibraryNavigation.searchAll(query);
        }):null;
        const append=(start,end)=>{
          more.remove();all?.remove();
          const batch=document.createDocumentFragment();
          for(const {t,p} of items.slice(start,end)){
            const row=node('div','finder-row'),name=t?t.title||'未命名歌曲':p.name;
            const secondary=t?[t.artist,t.album].filter(Boolean).join(' · '):p.items.length+' 首';
            const main=button(t?'play':'playlist','',()=>t?play(t):playlist(p,main));
            main.dataset.key=(t||p).id;main.title=[name,secondary].filter(Boolean).join(' · ');
            main.append(jacket(t,p),node('span','',name),node('small','',secondary));
            row.append(main);
            if(t){
              const inspect=button('inspect','详情',()=>showDetail(t,inspect));
              inspect.setAttribute('aria-label','查看 '+name+' 的详情');
              row.append(inspect);
            }
            batch.append(row);
          }
          if(group&&end<items.length)batch.append(more);
          if(all)batch.append(all);
          part.append(batch);
        };
        append(0,group?limit:max);
      }
      section(SONGS,tracks,5);
      section(LISTS,lists,5);
      list.replaceChildren(fragment);list.scrollTop=0;
      status.textContent=totals.join('，');
    }
    function open(saved,related){
      const modal=window.SurfaceSystem?.activeModal();
      if(dialog.open||document.querySelector('dialog:modal')||modal&&!(related?.profile&&modal.id==='trackDetailOverlay'))return;
      overProfile=!!(related?.profile&&modal);
      preferredSource=related?.source||'';
      ++epoch;clearTimeout(timer);sourcePage=state.activeView;
      ListeningShell.navigation(false);
      tracks=state.tracks.filter(t=>t.path).map(t=>({t,keys:indexedLibraryText(t),title:LibrarySearch.fold(t.title)}));
      lists=LocalPlaylistsUI.read().map(p=>({p,keys:LibrarySearch.text([p.name]),title:LibrarySearch.fold(p.name)}));
      const source={library:'librarySearch',online:'onlineSearch'}[state.activeView];
      input.value=saved?.query??(source?id(source).value:'');
      group=saved?.group||'';limit=saved?.limit||PAGE;selection=null;overviewTop=saved?.overviewTop||0;
      if(saved&&!related)(state.activeView==='player'?player:browse).focus({preventScroll:true});
      describe();dialog.showModal();show();
      const action=saved?.action;
      if(!action){input.focus({preventScroll:true});input.select();return;}
      const key=saved.key;
      const target=action==='online'?online:[...list.querySelectorAll('button')].find(b=>b.dataset.finderAction===action&&b.dataset.key===key);
      list.scrollTop=saved.top;
      (target||input).focus({preventScroll:true});
      if(target&&list.contains(target)){
        const bounds=list.getBoundingClientRect(),r=target.getBoundingClientRect();
        if(r.top<bounds.top||r.bottom>bounds.bottom)target.scrollIntoView({block:'nearest',behavior:'instant'});
      }
    }
    root.MusicFinder={
      bindMotion(handlers){motion=handlers;},
      related(query,source,profile){open({query},{source,profile});}
    };
    const player=id('duetFind'), browse=node('button');
    browse.id='browseFind';browse.type='button';browse.title='搜索本地音乐、歌单和在线音乐';
    browse.setAttribute('aria-label','全局搜索音乐');
    browse.innerHTML=player.innerHTML+'<b>全局搜索</b>';
    id('nightQuick').before(browse);
    for(const b of [player,browse]){
      b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-controls',dialog.id);b.onclick=()=>open();
    }
    back.onclick=retreat;close.onclick=()=>dialog.close();
    erase.onclick=()=>{
      input.value='';group='';show();input.focus({preventScroll:true});
    };
    field.addEventListener('click',event=>{
      if(!event.target.closest('button,input'))input.focus({preventScroll:true});
    });
    dialog.addEventListener('click',event=>{
      if(event.target!==dialog)return;
      const rect=dialog.getBoundingClientRect();
      if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();
    });
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      const serial=epoch;
      preferredSource='';overProfile=false;
      clearTimeout(timer);tracks=[];lists=[];selection=null;group='';
      motion?.clear(dialog);noteUserActivity();
      // Keep the departing frame intact. Never let a delayed close clear
      // the results of a search reopened during its exit transition.
      const clear=()=>{
        if(serial!==epoch||dialog.open)return;
        const focused=document.activeElement;
        const emptyFocus=!focused||focused===document.body||dialog.contains(focused);
        list.replaceChildren();status.textContent='';input.value='';describe();
        if(emptyFocus&&sourcePage===state.activeView&&!document.querySelector('dialog:modal')&&!SurfaceSystem.activeModal()){
          (state.activeView==='player'?player:browse).focus({preventScroll:true});
        }
      };
      Promise.allSettled(dialog.getAnimations().map(a=>a.finished)).then(clear);
    });
    input.addEventListener('input',event=>{
      clearTimeout(timer);
      erase.hidden=!input.value;online.disabled=!input.value.trim()||event.isComposing;
      if(!event.isComposing){group='';timer=setTimeout(show,65);}
    });
    input.addEventListener('compositionend',()=>{group='';show();});
    dialog.addEventListener('keydown',event=>{
      if(event.isComposing||event.keyCode===229)return;
      if(event.key==='Escape'||(event.altKey&&event.key==='ArrowLeft')){
        event.preventDefault();event.stopPropagation();retreat();return;
      }
      if(event.altKey||event.ctrlKey||event.metaKey)return;
      if(event.target===input&&event.key==='Enter'){
        event.preventDefault();if(timer)show();
        if(input.value.trim())list.querySelector('.finder-row > button')?.click();
        return;
      }
      const dir=event.key==='ArrowDown'?1:event.key==='ArrowUp'?-1:0;
      const row=event.target.closest('.finder-row'),part=row?.closest('section');
      let target;
      if(dir){
        if(timer)show();
        if(row){
          const peer=dir>0?row.nextElementSibling:row.previousElementSibling;
          if(peer?.matches('.finder-row'))target=peer.querySelector(event.target.dataset.finderAction==='inspect'?'[data-finder-action=inspect]':'button');
          else if(dir<0)target=input;
          else target=part.querySelector('button[data-finder-action=more],button[data-finder-action=library]')||online;
        }else if(event.target===input&&dir>0)target=find('.finder-row>button');
        if(!target){
          const buttons=[back,input,...list.querySelectorAll('button'),online].filter(b=>!b.hidden&&!b.disabled);
          const ix=buttons.indexOf(event.target);
          if(ix>=0)target=buttons[ix+dir];
        }
      }else if(row&&['ArrowLeft','ArrowRight'].includes(event.key)){
        const right=event.key==='ArrowRight';
        const peer=right?part.nextElementSibling:part.previousElementSibling;
        const col=right?event.target.nextElementSibling:event.target.previousElementSibling;
        if(col)target=col;
        else if(peer){
          const index=[...part.querySelectorAll('.finder-row')].indexOf(row);
          const candidates=peer.querySelectorAll('.finder-row');
          target=candidates[Math.min(index,candidates.length-1)]?.querySelector('button')||peer.querySelector('button');
        }
      }
      if(target&&!target.disabled&&!target.hidden){event.preventDefault();target.focus();}
    });
    online.onclick=()=>{
      const query=input.value.trim();if(!query)return;
      OnlineWorkspace.select('search');
      id('onlineSearch').value=query;
      const source=preferredSource;
      depart('online',online);
      if(source&&SourceCatalog.has(source)&&source!==state.onlineSource)selectOnlineSource(source,{empty:true});
      id('onlineSearch').value=query;
      rememberSearch('online',query);void runOnlineSearch(query);
    };
  }
  install();
})(typeof window!=='undefined'?window:globalThis);

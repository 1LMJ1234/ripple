/* A single online workspace. Navigation and the lifetime of a query are
   independent. Late results may fill the list but never select a tab. */
window.OnlineWorkspace=(()=>{
  'use strict';
  const key='ripple-collection-online-section';
  const order=['search','discover','mine'];
  const id=name=>document.getElementById(name);
  const panels={search:'onlineSearchPage',discover:'sourceHome',mine:'onlinePersonal'};
  const scroll=new Map();
  let current='',showingResults=false,closeQuality;
  function resultView(){
    return id('onlineView').dataset.browse||'list';
  }
  function location(){
    if(current==='discover')return 'online:discovery';
    if(current==='mine')return 'online:mine';
    if(!showingResults)return 'online:start';
    return resultView()==='list'?'online':'online:'+resultView();
  }
  function scroller(){
    if(!current)return null;
    if(current!=='search')return id(panels[current]);
    if(!showingResults)return id('onlineStart');
    return resultView()==='list'?id('onlineList'):id('onlineResults').querySelector('.browse-gallery');
  }
  function remember(){
    const node=scroller();
    if(node?.clientHeight)scroll.set(location(),node.scrollTop);
  }
  function resume(){
    if(state.activeView!=='online')return;
    const node=scroller(),name=location();
    if(node&&scroll.has(name))node.scrollTop=scroll.get(name);
  }
  function select(next,{focus=false,animate=true}={}){
    if(!order.includes(next))next='discover';
    const view=id('onlineView'),previous=current;
    if(previous!==next){
      remember();
      closeQuality?.();
      const layout=id('onlineGalleryTools').querySelector('details');
      if(layout)layout.open=false;
      current=next;
      view.dataset.onlineSection=next;
      // Switching tabs should not fabricate an online search or replay one.
      if(!ExperienceTools.privateMode())localStorage.setItem(key,next);
      for(const tab of id('onlineSections').children){
        const on=tab.dataset.section===next;
        tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;
        id(panels[tab.dataset.section]).hidden=!on;
      }
      SourceBrowser.sectionChanged(next);
      if(next==='search'&&showingResults&&resultView()!=='list')window.RoomExperience?.refreshGallery('online');
      resume();
      if(animate&&previous&&state.activeView==='online'){
        UiMotion.content(id(panels[next]),Math.sign(order.indexOf(next)-order.indexOf(previous)));
      }
    }
    if(focus&&next==='search')id('onlineSearch').focus({preventScroll:true});
  }
  function field(){
    const query=id('onlineSearch').value.trim();
    const browse=SourceBrowser.browsable(state.onlineSource);
    id('onlineClear').hidden=!query&&!showingResults;
    id('searchSubmit').textContent=browse&&!query?'浏览':'搜索';
    id('searchSubmit').disabled=!query&&!browse;
    id('onlineQuery').classList.toggle('has-query',!!query);
  }
  function results(on,{begin=false}={}){
    const changed=showingResults!==on;
    if(changed)remember();
    showingResults=on;
    if(begin||!on){
      for(const name of ['online','online:grid','online:collage'])scroll.set(name,0);
      id('onlineList').scrollTop=0;
    }
    id('onlineStart').hidden=on;
    id('onlineResults').hidden=!on;
    id('onlineView').dataset.results=String(on);
    field();
    const alreadyHere=current==='search';
    if(begin){
      select('search');
      // A repeat search can start without changing tabs. Drop the previous
      // gallery immediately, before its posters can start the wrong track.
      if(alreadyHere&&resultView()!=='list')window.RoomExperience?.refreshGallery('online');
      if(!changed&&alreadyHere)resume();
    }
    if(changed&&alreadyHere){
      resume();
      if(state.activeView==='online')UiMotion.content(id(on?'onlineResults':'onlineStart'),on?1:-1);
    }
  }
  function focusSearch(){
    select('search',{focus:true});
    id('onlineSearch').select();
  }
  function enterResults(event){
    const node=scroller();
    if(!node?.clientHeight)return;
    const list=resultView()==='list';
    const items=node.querySelectorAll(list?'[data-online]':'.browse-poster');
    const viewport=node.getBoundingClientRect();
    // Keyboard entry should not undo the restored scroll position. Virtual
    // galleries also keep posters mounted just outside the visible area.
    let visible,partial;
    for(const item of items){
      const r=item.getBoundingClientRect();
      if(r.bottom<=viewport.top||r.top>=viewport.bottom||r.right<=viewport.left||r.left>=viewport.right)continue;
      partial??=item;
      if(r.top>=viewport.top-1&&r.bottom<=viewport.bottom+1&&r.left>=viewport.left-1&&r.right<=viewport.right+1){
        visible=item;break;
      }
    }
    if(!visible&&!partial)return;
    event.preventDefault();event.stopPropagation();
    if(!visible&&list)focusListItem(partial);
    else (visible||partial).focus({preventScroll:true});
  }
  function clear(){
    id('onlineSearch').value='';
    handleOnlineInput();
    id('onlineSearch').focus({preventScroll:true});
  }
  function submit(){
    const query=id('onlineSearch').value.trim();
    if(query||SourceBrowser.browsable(state.onlineSource))void runOnlineSearch(query);
    else focusSearch();
  }
  function account(id,auth,sync,action,connecting){
    const button=document.querySelector('[data-platform-open="'+id+'"]');
    if(!button)return;
    window.SourceCatalog.refreshHints?.(id,auth,document.getElementById('onlineList'),state.onlineRows);
    const status=button.querySelector('small'),logged=!!auth?.logged;
    const text=logged?[auth.nickname,auth.vip?'已连接 · VIP':'已连接',sync].filter(Boolean).join(' · '):
      connecting?auth.message||'请在官方页面完成登录':
      auth?.credentialPresent&&(auth.verificationUnavailable||auth.portalOnly)?auth.message||'已保留会话，请重新核验':
      auth?.phase==='error'?auth.message||'连接失败，请重试':'登录后同步歌单';
    button.classList.toggle('connected',logged);
    button.classList.toggle('connecting',connecting);
    button.classList.toggle('auth-error',auth?.phase==='error');
    button.querySelector('i').textContent=logged?'管理':action;
    status.textContent=text;
  }
  function init(){
    if(current)return;
    const tabs=id('onlineSections'),input=id('onlineSearch');
    tabs.addEventListener('click',event=>{
      const tab=event.target.closest('[data-section]');
      if(tab)select(tab.dataset.section,{focus:true});
    });
    tabs.addEventListener('keydown',event=>{
      if(event.altKey||event.metaKey||event.ctrlKey)return;
      const key=event.key;
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(key))return;
      event.preventDefault();event.stopPropagation();
      const index=key==='Home'?0:key==='End'?order.length-1:
        (order.indexOf(current)+order.length+(key==='ArrowLeft'?-1:1))%order.length;
      select(order[index]);tabs.children[index].focus({preventScroll:true});
    });
    let composing=false;
    id('onlineQuery').addEventListener('submit',event=>{
      event.preventDefault();
      if(!composing&&current==='search'&&state.activeView==='online')submit();
    });
    // An IME may finish without a final non-composing input event. Draft
    // edits cancel stale work, but accepting a candidate never sends a query.
    input.addEventListener('compositionstart',()=>{composing=true;});
    input.addEventListener('input',handleOnlineInput);
    input.addEventListener('compositionend',()=>{composing=false;handleOnlineInput();});
    input.addEventListener('keydown',event=>{
      if(composing||event.isComposing||event.keyCode===229){event.stopPropagation();return;}
      if(event.key==='Escape'&&(input.value||showingResults)){
        event.preventDefault();event.stopPropagation();clear();
      }else if(event.key==='ArrowDown'&&showingResults&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey){
        enterResults(event);
      }
    });
    id('onlineClear').addEventListener('click',clear);
    const edit=document.createElement('button');
    edit.type='button';edit.id='onlineEditQuery';edit.textContent='返回搜索框';
    edit.addEventListener('click',focusSearch);
    id('onlineResults').append(edit);
    const openAccount=button=>UiLayout.openDestination('account:.account-card',{focusFrom:button});
    id('onlineAccountSettings').addEventListener('click',event=>openAccount(event.currentTarget));
    id('platformConnectGrid').addEventListener('click',event=>{
      const button=event.target.closest('[data-platform-open]');
      if(!button)return;
      const platform=button.dataset.platformOpen;
      if(state.authFlow.statuses[platform]?.logged)openAccount(button);
      else void connectPlatform(platform);
    });
    id('onlinePlaylists').addEventListener('click',()=>{
      PlaylistWorkspace.revealCloud();switchView('mine');
    });
    id('onlineCatalog').addEventListener('click',event=>{
      const button=event.target.closest('[data-family-link]');
      if(button)SourceBrowser.show('',button.dataset.familyLink);
    });
    closeQuality=BrowseMenu.attach(id('onlineQuality'),{width:368,columns:4,choose:'[data-close-quality]'});
    document.addEventListener('ripple:before-view',()=>closeQuality());
    document.addEventListener('ripple:privacy-changed',()=>{
      scroll.clear();
      renderSearchHistory();
      if(ExperienceTools.privateMode())return;
      if(input.value||showingResults){input.value='';handleOnlineInput();}
    });
    results(false);
    select(localStorage.getItem(key),{animate:false});
  }
  return {init,account,select,focusSearch,field,results,scroller,location,remember,resume,
    section:()=>current,hasResults:()=>showingResults};
})();

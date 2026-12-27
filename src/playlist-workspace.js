/* One navigation state for local and provider playlists. Ids, queries and
   positions live for the current session. Only the layout preference persists. */
((root)=>{
  'use strict';
  const SETTING='ripple-collection-layout';
  function resolveLayout(width,preference){
    if(width<708)return 'page';
    return ['split','page'].includes(preference)?preference:width>=865?'split':'page';
  }
  function bookmarks(max=72){
    const positions=new Map();
    function save(key,top,rendered=0,pitch=0){
      if(!key||!Number.isFinite(top))return;
      positions.delete(key);
      positions.set(key,{top:Math.max(0,top),rendered:Math.max(0,Number(rendered)||0)});
      if(pitch)positions.get(key).pitch=Number(pitch);
      if(positions.size>max)positions.delete(positions.keys().next().value);
    }
    return {save,read:key=>positions.get(key)||{top:0,rendered:0},clear:()=>positions.clear()};
  }
  if(typeof module==='object'&&module.exports){module.exports={resolveLayout,bookmarks};return;}
  const byId=id=>document.getElementById(id);
  const view=byId('mineView'),workspace=byId('playlistWorkspace'),home=byId('mineHome');
  const field=byId('playlistSearch'),clear=byId('playlistSearchClear');
  const message=home.querySelector('.playlist-search-status'),layout=view.querySelector('.collection-layout');
  const local=byId('localPlaylistDetail'),cloud=byId('mineDetail'),grid=byId('localPlaylistGrid');
  const positions=bookmarks(),scopes=['all','local','cloud'];
  let preferred=localStorage.getItem(SETTING),active=null,ready=false,fromGallery='',overviewKey='',galleryTop=0;
  const scope=()=>view.dataset.playlistScope||'all';
  const visible=()=>state.activeView==='mine'&&view.dataset.browse==='list';
  const matchKey=()=>JSON.stringify([scope(),LibrarySearch.terms(field.value)]);
  const selectionKey=(platform,id)=>platform==='local'?'local:'+id:'cloud:'+platform+':'+id;
  function selectedCard(){
    if(!active)return null;
    const id=CSS.escape(active.id);
    return active.kind==='local'?grid.querySelector('[data-id="'+id+'"]'):
      home.querySelector('[data-platform="'+CSS.escape(active.platform)+'"][data-playlist-id="'+id+'"]');
  }
  function detailRows(){
    return active?.kind==='local'?local.querySelector('.local-playlist-rows'):active?byId('mineDetailList'):null;
  }
  function rememberRows(){
    if(!active||active.pending)return;
    const rows=detailRows();
    if(rows?.clientHeight)positions.save(active.key,rows.scrollTop,rows.dataset.rendered,rows.dataset.pitch);
  }
  function rememberHome(){
    if(!active&&home.clientHeight)positions.save(overviewKey,home.scrollTop);
  }
  function remember(){
    if(!ready||!visible())return;
    rememberRows();rememberHome();
  }
  function restoreRows(){
    const rows=detailRows();
    if(!rows?.clientHeight||active.pending)return;
    const saved=positions.read(active.key);
    if(active.kind==='local')LocalPlaylistsUI.restoreRows(saved.top,saved.pitch);
    else rows.scrollTop=saved.top;
  }
  function ensure(card,focus=false){
    if(!card||!card.getClientRects().length)return;
    if(focus)card.focus({preventScroll:true});
    const item=card.getBoundingClientRect(),pane=home.getBoundingClientRect();
    if(item.top<pane.top-1||item.bottom>pane.bottom+1)card.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function updateLayout(){
    const width=workspace.clientWidth||Math.max(0,innerWidth-210);
    const next=resolveLayout(width,preferred);
    const changed=view.dataset.playlistLayout!==next;
    if(changed)view.dataset.playlistLayout=next;
    for(const button of layout.querySelectorAll('[data-layout]')){
      const on=next===button.dataset.layout;
      button.setAttribute('aria-pressed',String(on));
      button.disabled=button.dataset.layout==='split'&&width<708;
      button.title=button.disabled?'加宽窗口以左右分栏':button.textContent;
    }
    const overview=!active||next==='split';
    home.hidden=!overview;
    if(active&&changed&&visible()){
      if(overview)ensure(selectedCard());
      else if(home.contains(document.activeElement))focusBack();
    }
  }
  function focusBack(){
    const b=byId(active?.kind==='local'?'localPlaylistBack':'mineBack');
    b?.focus({preventScroll:true});
  }
  function resume(){
    if(!ready||!visible())return;
    updateLayout();
    if(!active)home.scrollTop=positions.read(overviewKey).top;
    else {restoreRows();ensure(selectedCard());}
  }
  function filter(resetPosition=false){
    const next=matchKey();
    if(next!==overviewKey)rememberHome();
    overviewKey=next;
    const terms=LibrarySearch.terms(field.value),searching=terms.length>0;
    clear.hidden=!field.value;
    let count=0;
    for(const section of home.querySelectorAll(':scope > .mine-platform')){
      const items=section.querySelectorAll('.local-playlist-card,.playlist-card');
      const isLocal=section.id==='localPlaylists';
      section.dataset.content=isLocal||items.length?'collection':'connection';
      const inScope=isLocal?scope()!=='cloud':scope()!=='local';
      let found=0;
      for(const item of items){
        const title=item.querySelector('strong')?.textContent||'';
        item.hidden=searching&&!LibrarySearch.matches(LibrarySearch.text([title]),terms);
        if(inScope&&!item.hidden)found++;
      }
      section.classList.toggle('playlist-filtered',searching&&!found);
      count+=found;
    }
    message.hidden=!searching;
    message.textContent=searching?(count?'找到 '+count+' 个歌单':'没有匹配的歌单，换个名称试试'):'';
    if(resetPosition)home.scrollTop=positions.read(overviewKey).top;
    if(view.dataset.browse!=='list')root.RoomExperience?.refreshGallery('mine');
  }
  function sync(){
    if(active)view.dataset.playlistDetail=active.kind;
    else delete view.dataset.playlistDetail;
    const current=selectedCard();
    for(const c of home.querySelectorAll('[data-open-cloud]'))if(c!==current)c.removeAttribute('data-open-cloud');
    if(active?.kind==='cloud')current?.setAttribute('data-open-cloud','');
    updateLayout();
    root.UiNavigation?.sync();
  }
  function cancelCloud(){
    if(state.mineNetworkId)void window.ripple.netTaskCancel?.(state.mineNetworkId).catch(()=>{});
    state.mineNetworkId='';state.mineDetailOperation++;
    state.mineDetailRows=[];
    byId('mineDetailList').replaceChildren();
    byId('minePlayAll').hidden=true;
    cloud.dataset.playlist='';
    cloud.hidden=true;
  }
  function begin(platform,id){
    const kind=platform==='local'?'local':'cloud',key=selectionKey(platform,id);
    if(active?.key===key&&kind==='local')return false;
    if(!active)rememberHome();
    else if(active.kind==='cloud'||platform!=='local')rememberRows();
    if(active?.kind==='cloud')cancelCloud();
    else if(active?.kind==='local'&&kind==='cloud')LocalPlaylistsUI.closeDetail(false);
    active={kind,platform,id:String(id),key,pending:kind==='cloud'};
    if(kind==='cloud')cloud.hidden=false;
    else local.hidden=false;
    sync();
    if(visible()&&view.dataset.playlistLayout==='split')ensure(selectedCard());
    return true;
  }
  function localChanged(id){
    if(!ready)return;
    if(!id){
      if(active?.kind==='local')finish(false);
      return;
    }
    const changed=begin('local',id);
    if(changed){
      restoreRows();
      if(visible()&&view.dataset.playlistLayout==='page')focusBack();
    }
  }
  function openCloud(platform,list){
    begin(platform,list.id);
    cloud.dataset.playlist=String(list.id);
    const header=cloud.querySelector('.playlist-detail-head');
    const image=selectedCard()?.querySelector('.playlist-cover');
    const artwork=image?image.cloneNode(true):CollectionConsole.jacket();
    artwork.removeAttribute('data-cover');
    artwork.classList.add('cc-jacket');
    artwork.setAttribute('aria-hidden','true');
    header.querySelector('.cc-jacket')?.remove();
    byId('mineBack').after(artwork);
    if(visible()&&view.dataset.playlistLayout==='page')focusBack();
  }
  function updateArtwork(card,cover){
    if(!card.matches('[data-open-cloud]')||active?.kind!=='cloud'||card!==selectedCard())return;
    const icon=cloud.querySelector('.cc-jacket');
    if(icon)icon.style.backgroundImage=cover.style.backgroundImage;
  }
  function cloudReady(){
    if(active?.kind!=='cloud')return;
    active.pending=false;
    restoreRows();
  }
  function finish(restoreFocus){
    const origin=selectedCard(),gallery=fromGallery;
    active=null;fromGallery='';
    sync();
    home.scrollTop=positions.read(overviewKey).top;
    if(gallery&&restoreFocus){
      RoomExperience.browse('mine',gallery);
      const host=view.querySelector('.browse-gallery');
      host.scrollTop=galleryTop;
      const poster=host.querySelector('[data-key="'+CSS.escape(galleryFocus)+'"]');
      if(poster)poster.focus({preventScroll:true});else view.querySelector('.browse-switch summary')?.focus();
    }else if(restoreFocus&&visible()){
      if(origin?.getClientRects().length)ensure(origin,true);
      else field.focus({preventScroll:true});
    }
  }
  function close(restoreFocus=true){
    if(!active)return false;
    rememberRows();
    if(active.kind==='cloud')cancelCloud();
    else LocalPlaylistsUI.closeDetail(false);
    finish(restoreFocus);return true;
  }
  function canBack(){return ready&&state.activeView==='mine'&&!!active;}
  function back(){
    if(!canBack())return false;
    const cancel=local.querySelector('.playlist-picker [data-cancel]');
    if(cancel&&visible()){cancel.click();return true;}
    if(view.dataset.browse!=='list'){RoomExperience.browse('mine','list');focusBack();return true;}
    return close();
  }
  function choose(next,explicit=false){
    if(!scopes.includes(next))return;
    if(active&&(view.dataset.playlistLayout!=='split'||next!=='all'&&next!==active.kind))close(false);
    rememberHome();
    view.dataset.playlistScope=next;
    const title=next==='local'?'刷新本地歌单':'同步在线歌单';
    byId('mineRefresh').title=title;byId('mineRefresh').setAttribute('aria-label',title);
    for(const button of view.querySelectorAll('[data-scope]'))button.setAttribute('aria-pressed',String(button.dataset.scope===next));
    filter(true);
    if(explicit&&next!=='local'&&!state.mine.loaded&&!state.mine.loading)void loadMyPlaylists();
  }
  function reveal(scope){
    if(view.dataset.browse!=='list')RoomExperience.browse('mine','list');
    if(active)close(false);
    field.value='';choose(scope);
  }
  const revealLocal=()=>reveal('local'),revealCloud=()=>reveal('cloud');
  function focusSearch(){
    if(view.dataset.browse!=='list')RoomExperience.browse('mine','list');
    if(active&&view.dataset.playlistLayout==='page')close(false);
    field.focus({preventScroll:true});field.select();
  }
  let galleryFocus='';
  function enterGalleryItem(key,open){
    const mode=view.dataset.browse;
    galleryFocus=key;
    galleryTop=view.querySelector('.browse-gallery')?.scrollTop||0;
    RoomExperience.browse('mine','list');
    fromGallery=mode==='list'?'':mode;
    open();
  }
  function galleryRows(){
    if(!root.LocalPlaylistsUI)return [];
    if(active?.kind==='cloud')return state.mineDetailRows.map((t,i)=>({track:t,key:'song:'+i+':'+t.platform+':'+t.id,remote:true}));
    if(active?.kind==='local'){
      const data=LocalPlaylistsCore.resolve(LocalPlaylistsUI.read(),active.id,state.tracks);
      const indices=new Map(state.tracks.map((t,i)=>[t.id,i]));
      return (data?.live||[]).map(({track},i)=>({track,key:'song:'+i+':'+track.id,index:indices.get(track.id)}));
    }
    const terms=LibrarySearch.terms(field.value);
    const match=name=>!terms.length||LibrarySearch.matches(LibrarySearch.text([name]),terms);
    const rows=[];
    if(scope()!=='cloud'){
      const lookup=queueTrackLookup();
      for(const p of LocalPlaylistsUI.read()){
        if(!match(p.name))continue;
        const id=p.id,key='local:'+id;
        let coverUrl='';
        for(const item of p.items){
          coverUrl=root.CollectionConsole?.artwork(lookup.get(item.id))||'';
          if(coverUrl)break;
        }
        rows.push({key,track:{id,title:p.name,artist:'本地 · '+p.items.length+' 首',coverUrl},
          open:()=>enterGalleryItem(key,()=>LocalPlaylistsUI.showDetail(id))});
      }
    }
    if(scope()!=='local')for(const [platform,info] of Object.entries(state.mine)){
      if(!info?.logged)continue;
      for(const list of info.playlists||[]){
        if(!match(list.name))continue;
        const key=selectionKey(platform,list.id);
        rows.push({key,track:{id:list.id,title:list.name,artist:PLATFORM_LABELS[platform]+' · '+list.count+' 首',coverUrl:list.cover},
          open:()=>enterGalleryItem(key,()=>openMinePlaylist(platform,list))});
      }
    }
    return rows;
  }
  function filterResults(){
    if(!visible())RoomExperience.browse('mine','list');
    if(active&&view.dataset.playlistLayout==='page')close(false);
    filter(true);
  }
  function resetSearch(){
    field.value='';filterResults();field.focus({preventScroll:true});
  }
  function stepCards(event){
    if(event.isComposing||event.metaKey||event.altKey||event.ctrlKey)return;
    if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    const card=event.target.closest('.local-playlist-card,.playlist-card');
    if(event.target!==card)return;
    const cards=Array.from(home.querySelectorAll('.local-playlist-card,.playlist-card')).filter(x=>x.getClientRects().length);
    const cols=getComputedStyle(card.parentElement).gridTemplateColumns.split(' ').length;
    BrowseMenu.step(event,cards,cols);
  }
  function install(){
    ready=true;
    const create=view.querySelector('.playlist-create-menu');
    BrowseMenu.attach(create,{width:350,choose:'[data-close]' ,input:'#localPlaylistName'});
    layout.addEventListener('click',event=>{
      const chosen=event.target.closest('button[data-layout]');
      if(!chosen||chosen.disabled)return;
      if(view.dataset.browse!=='list')RoomExperience.browse('mine','list');
      rememberRows();
      preferred=chosen.dataset.layout;
      try{localStorage.setItem(SETTING,preferred);}catch{toast('布局已应用，本次无法保存偏好');}
      updateLayout();restoreRows();
    });
    view.querySelector('.cc-identities').addEventListener('click',event=>{
      const button=event.target.closest('button[data-scope]');
      if(button)choose(button.dataset.scope,true);
    });
    for(const group of [layout,view.querySelector('.cc-identities')])group.addEventListener('keydown',event=>{
      if(event.key.startsWith('Arrow')||event.key==='Home'||event.key==='End')BrowseMenu.step(event,BrowseMenu.buttons(group));
    });
    home.addEventListener('keydown',stepCards);
    field.addEventListener('input',event=>{if(!event.isComposing)filterResults()});
    field.addEventListener('compositionend',filterResults);
    clear.addEventListener('click',resetSearch);
    field.addEventListener('keydown',event=>{
      if(event.isComposing||event.keyCode===229)return;
      if(event.key==='Escape'){
        event.preventDefault();event.stopPropagation();
        if(field.value)resetSearch();else field.blur();
      }else if(event.key==='Enter'||event.key==='ArrowDown'){
        event.preventDefault();event.stopPropagation();filterResults();
        const first=[...home.querySelectorAll('.local-playlist-card,.playlist-card')].find(c=>c.getClientRects().length);
        if(first)ensure(first,true);
      }
    });
    workspace.addEventListener('scroll',event=>{
      if(event.target===detailRows())rememberRows();
      if(event.target===home)rememberHome();
    },true);
    const refresh=()=>{
      filter();
      selectedCard()?.toggleAttribute('data-open-cloud',active?.kind==='cloud');
    };
    const grids=new MutationObserver(refresh);
    for(const node of home.querySelectorAll('.playlist-grid'))grids.observe(node,{childList:true});
    // Hiding the sources bar changes the workspace height during a layout
    // switch. Commit that change outside the observer delivery cycle.
    let width=0;
    new ResizeObserver(()=>{
      if(workspace.clientWidth===width)return;
      width=workspace.clientWidth;
      requestAnimationFrame(updateLayout);
    }).observe(workspace);
    let privateEdits=root.ExperienceTools?.privateMode?.()?new WeakSet():null;
    function markPrivateEdit(event){
      if(privateEdits&&(event.target===field||event.target.matches('.playlist-picker input')))privateEdits.add(event.target);
    }
    view.addEventListener('input',markPrivateEdit,true);
    view.addEventListener('compositionend',markPrivateEdit,true);
    document.addEventListener('ripple:privacy-changed',event=>{
      positions.clear();fromGallery='';galleryFocus='';galleryTop=0;
      if(event.detail?.enabled){privateEdits??=new WeakSet();return;}
      if(event.detail?.enabled!==false||!privateEdits)return;
      const edited=privateEdits;
      privateEdits=null;
      // Refresh in place: do not reopen the list, drop pending additions
      // or save the previous (private) query as a new scroll bookmark.
      if(edited.has(field)&&field.value){
        field.value='';
        overviewKey=matchKey();
        filter(true);
      }
      const picker=local.querySelector('.playlist-picker input');
      if(picker?.value&&edited.has(picker)){
        picker.value='';
        picker.dispatchEvent(new Event('input'));
      }
    });
    document.addEventListener('ripple:view-changed',event=>{
      if(event.detail.view!=='mine')return;
      updateLayout();
      if(active?.kind==='local')LocalPlaylistsUI.refreshDetail();
    });
    byId('mineBack').addEventListener('click',()=>close());
    choose(scope());sync();
    const saved=Number(state.viewScroll?.['mine:home']);
    if(saved>0)positions.save(overviewKey,saved);
  }
  window.addEventListener('DOMContentLoaded',install,{once:true});
  root.PlaylistWorkspace={remember,rememberRows,localChanged,openCloud,cloudReady,updateArtwork,close,back,canBack,focusSearch,
    resume,revealLocal,revealCloud,galleryRows,layout:updateLayout,preferredCount:()=>active?positions.read(active.key).rendered:0,
    accountLeft:platform=>{if(active?.platform===platform)close(false)}};
})(typeof window==='object'?window:globalThis);

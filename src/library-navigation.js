/* The three shelves share navigation, never provider requests. Filtering mine
   reads only rendered names. The command for an online search stays in Finder. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const glyph = d => '<svg class="ui-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
  const magnifier = glyph('M19 10.5a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM16.5 16.5 22 22');

  // A location describes the rendered list, not the input being composed.
  // Search terms and folder names live in memory only.
  function locations(max=60){
    const positions=new Map();
    let current=null;
    function begin(key,y,count){
      if(current===key)return null;
      // The previous list only needs measuring when its location changes.
      if(current!==null&&typeof y==='function')y=y();
      if(current!==null&&Number.isFinite(y)){
        positions.delete(current);
        positions.set(current,{top:Math.max(0,y),limit:Math.max(120,Number(count)||0)});
        if(positions.size>max)positions.delete(positions.keys().next().value);
      }
      current=key;
      return positions.get(key)||{top:0,limit:120};
    }
    function clear(){positions.clear();current=null;}
    return {begin,clear};
  }
  if(typeof module==='object'&&module.exports){module.exports={locations};return;}
  const positions=locations();
  function startList(){
    const list=byId('trackList');
    // Group cards are ordered by count and name, independent of the song
    // order selected inside a group. Keep their loaded pages on Back.
    const index=!state.libraryGroup&&Object.hasOwn(collectionGroupLabels,state.libraryFacet);
    const key=JSON.stringify([state.libraryFacet,state.librarySource,state.libraryGroup,
      index?null:state.libraryOrder,LibrarySearch.terms(byId('librarySearch').value)]);
    const point=positions.begin(key,()=>list.clientHeight?list.scrollTop:null,list.dataset.rendered);
    if(point)state.libraryRenderLimit=point.limit;
    return point;
  }
  function endList(point){
    const list=byId('trackList'),tabs=byId('libraryFacet');
    byId('libraryView').dataset.collection=state.libraryFacet;
    list.classList.toggle('collection-index',list.dataset.renderMode==='groups');
    if(!point)return;
    list.scrollTop=point.top;
    const active=tabs.querySelector(':scope > .active');
    if(active&&tabs.scrollWidth>tabs.clientWidth)active.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  }
  function select({facet=state.libraryFacet,source=state.librarySource,group=''}={}){
    if(state.libraryFacet!==facet)localStorage.setItem('ripple-library-facet',facet);
    if(state.librarySource!==source)localStorage.setItem('ripple-library-source',source);
    state.libraryFacet=facet;state.librarySource=source;state.libraryGroup=group;
    renderTrackList();
  }
  function openGroup(key){
    select({group:key});
    byId('libraryGroupBack').focus({preventScroll:true});
    window.UiNavigation?.sync();
  }
  function inGroup(){
    return state.activeView==='library'&&!!state.libraryGroup&&byId('libraryView').dataset.browse==='list'
      &&!byId('libraryList').hidden&&byId('libraryGroupBack').getClientRects().length>0;
  }
  function canBack(){
    return state.activeView==='library'&&(!!window.FeatureStudios?.current()||inGroup());
  }
  function back(){
    if(state.activeView!=='library')return false;
    if(window.FeatureStudios?.close())return true;
    if(!inGroup())return false;
    const origin=state.libraryGroup;
    select();
    const list=byId('trackList');
    const card=list.querySelector('[data-library-group="'+CSS.escape(origin)+'"]');
    if(card){
      card.focus({preventScroll:true});
      const visible=card.getBoundingClientRect(),viewport=list.getBoundingClientRect();
      if(visible.bottom<viewport.top+1||visible.top>viewport.bottom-1){
        card.scrollIntoView({block:'nearest',behavior:'instant'});
      }
    }else byId('librarySearch').focus({preventScroll:true});
    window.UiNavigation?.sync();return true;
  }
  function describe(rows){
    syncFilters();
    const button=byId('libraryGroupBack'),key=state.libraryGroup;
    button.hidden=!key;
    if(!key)return;
    const name=collectionGroupName(key,state.libraryFacet);
    const label='返回全部'+collectionGroupLabels[state.libraryFacet];
    button.title=label+' · '+name;
    button.setAttribute('aria-label',button.title);
    button.querySelector('strong').textContent=name;
    button.querySelector('small').textContent=label;
    if(window.CollectionConsole){
      const track=rows.find(({track})=>CollectionConsole.artwork(track))?.track;
      const url=CollectionConsole.artwork(track);
      if(button._artwork!==url){
        const old=button.querySelector('.cc-jacket');
        const art=CollectionConsole.jacket(track);
        if(old)old.replaceWith(art);else button.querySelector('svg').after(art);
        button._artwork=url;
      }
    }
  }
  function cardStep(event){
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return false;
    const list=byId('trackList'),origin=event.target.closest('.library-group-card');
    if(!origin)return false;
    const arrows=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'];
    if(!arrows.includes(event.key))return false;
    const items=Array.from(list.querySelectorAll('.library-group-card'));
    const cols=Math.max(1,getComputedStyle(list).gridTemplateColumns.split(' ').length);
    const step=[-cols,cols,-1,1,-Infinity,Infinity][arrows.indexOf(event.key)];
    const next=Math.min(items.length-1,Math.max(0,items.indexOf(origin)+step));
    event.preventDefault();event.stopPropagation();focusListItem(items[next]);
    return true;
  }
  window.LibraryNavigation={startList,endList,select,openGroup,describe,canBack,back,cardStep};

  function discovery(){
    const dock=byId('libraryDiscovery'),toggle=byId('libraryDiscoveryToggle');
    const showing=()=>dock.matches(':popover-open');
    const dismiss=(restore=false)=>{
      if(showing())dock.hidePopover();
      if(restore&&toggle.getClientRects().length)toggle.focus({preventScroll:true});
    };
    toggle.prepend(document.createRange().createContextualFragment(glyph('M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4m-7 3v4')));
    toggle.title='收藏、每日推荐、电台、听歌足迹、智能歌单和曲库体检';
    toggle.popoverTargetElement=dock;
    dock.querySelector('.discovery-close').onclick=()=>dismiss(true);
    dock.addEventListener('toggle',()=>{
      toggle.setAttribute('aria-expanded',String(showing()));
      if(!showing())return;
      BrowseMenu.follow(dock,toggle,{width:610,edge:24},dismiss);
      if(toggle.matches(':focus-visible'))dock.querySelector('.quick-card')?.focus({preventScroll:true});
    });
    dock.addEventListener('keydown',event=>{
      if(event.key==='Escape'){
        event.stopPropagation();event.preventDefault();dismiss(true);return;
      }
      const active=event.target.closest('.quick-card');
      if(!active||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return;
      const group=active.closest('.quick-cards'),items=BrowseMenu.buttons(group);
      if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
        event.stopPropagation();event.preventDefault();
        const next=Array.from(dock.querySelectorAll('.quick-cards')).find(g=>g!==group);
        const other=BrowseMenu.buttons(next);
        other[Math.min(items.indexOf(active),other.length-1)]?.focus();
      }else if(['Home','End','ArrowUp','ArrowDown'].includes(event.key))BrowseMenu.step(event,items);
    });
    dock.addEventListener('click',event=>{if(event.target.closest('.quick-card,#versionNotice button:not(:last-child)'))dismiss();});
    document.addEventListener('ripple:before-view',event=>{if(event.detail.view!=='library')dismiss();});
    for(const id of ['effectPanel','commandCenter','shortcutOverlay']){
      const overlay=byId(id);
      if(overlay)new MutationObserver(()=>{if(showing()&&overlay.matches('.open,.show'))dismiss();})
        .observe(overlay,{attributes:true,attributeFilter:['class']});
    }
  }

  const libraryHint=byId('librarySearch').placeholder;
  function syncFilters(){
    const field=byId('librarySearch'),reset=byId('libraryResetFilters'),searching=!!field.value.trim();
    const active=state.libraryFacet!=='tracks'||state.librarySource!=='all'||!!state.libraryGroup;
    reset.hidden=!active||!!state.libraryGroup&&state.librarySource==='all'&&!searching;
    const text=searching?'在全部歌曲中查找':'清除筛选';
    if(reset.textContent!==text)reset.textContent=text;
    const placeholder=active?'在当前筛选中查找':libraryHint;
    if(field.placeholder!==placeholder)field.placeholder=placeholder;
    const more=byId('libraryFacet').querySelector('.cc-facets');
    const current=more.querySelector('.active'),anchor=more.querySelector('summary');
    const label=current?.textContent||'更多';
    if(anchor.textContent!==label)anchor.textContent=label;
    more.toggleAttribute('data-filtered',!!current);
    anchor.setAttribute('aria-label','更多分类'+(current?' · '+label:''));
    const source=byId('librarySource'),summary=source.previousElementSibling;
    const title=(source.querySelector('.active')?.textContent||'全部来源')+' ▾';
    if(summary.textContent!==title)summary.textContent=title;
  }

  function library(){
    const view=byId('libraryView'),field=byId('librarySearch'),tabs=byId('libraryFacet');
    const tools=view.querySelector('.library-tools'),bar=view.querySelector('.library-result-toolbar');
    const play=byId('libraryPlayAll');
    function placePlay(){
      const holder=view.dataset.browse==='list'?bar:tools;
      if(play.parentElement!==holder)holder.append(play);
    }
    new MutationObserver(placePlay).observe(view,{attributes:true,attributeFilter:['data-browse']});
    placePlay();
    discovery();
    BrowseMenu.attach(tabs.querySelector('.cc-facets'),{width:182});
    BrowseMenu.attach(view.querySelector('.source-dropdown'),{width:316,columns:2});
    tabs.addEventListener('keydown',event=>{
      if(!event.target.matches('#libraryFacet > button,#libraryFacet .cc-facets:not([open]) > summary'))return;
      if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
        BrowseMenu.step(event,[...tabs.querySelectorAll(':scope > button:enabled,:scope > details > summary')]);
      }
    });
    field.setAttribute('aria-keyshortcuts','Control+K Control+F');
    field.closest('.library-search').insertAdjacentHTML('afterbegin',magnifier);
    const reset=byId('libraryResetFilters');
    function resetScope() {
      if(view.dataset.browse!=='list')RoomExperience.browse('library','list');
      select({source:'all',facet:'tracks'});
    }
    reset.onclick = () => { resetScope(); field.focus({preventScroll:true}); };
    byId('libraryGroupBack').addEventListener('click',back);
    byId('libraryGroupBack').addEventListener('keydown',event=>{
      if(event.key==='ArrowDown'&&!event.isComposing&&!event.altKey){
        event.preventDefault();event.stopPropagation();
        const list=byId('trackList'),bounds=list.getBoundingClientRect();
        const row=[...list.querySelectorAll('.track-row')].find(row=>row.getBoundingClientRect().bottom>bounds.top+8);
        if(row)focusListItem(row);
      }
    });
    byId('libraryFacet').addEventListener('click',event=>{
      const btn=event.target.closest('[data-library-facet]');
      if(!btn)return;
      if(view.dataset.browse!=='list')RoomExperience.browse('library','list');
      select({facet:btn.dataset.libraryFacet});
    });
    byId('librarySource').addEventListener('click',event=>{
      const btn=event.target.closest('[data-library-source]');
      if(btn)select({source:btn.dataset.librarySource});
    });
    let privateQuery=false;
    field.addEventListener('input',()=>{
      privateQuery=ExperienceTools.privateMode();
      syncFilters();
    });
    document.addEventListener('ripple:privacy-changed',event=>{
      positions.clear();
      // Finder seeds its next query from this field. Discard a private
      // search on exit without moving focus from the privacy control.
      if(event.detail?.enabled!==false||!privateQuery)return;
      privateQuery=false;
      if(!field.value)return;
      field.value='';
      syncFilters();
      renderTrackList();
    });
    syncFilters();

    function returnToList(){FeatureStudios.close(undefined,false);}
    // The unified result action owns this route, including keyboard activation.
    window.LibraryNavigation.searchAll=query=>{
      returnToList();window.LyricLibrary?.close();
      privateQuery=ExperienceTools.privateMode();
      field.value=query;resetScope();field.focus({preventScroll:true});
      // switchView restores the whole page on the next frame. A Finder
      // handoff has a more specific location, including its search terms.
      const list=byId('trackList'),top=list.scrollTop,key=state.libraryRenderKey;
      requestAnimationFrame(()=>{
        if(state.activeView==='library'&&document.activeElement===field&&
            state.libraryRenderKey===key&&field.value===query)list.scrollTop=top;
      });
    };
    field.addEventListener('focus',returnToList);
    return returnToList;
  }

  window.addEventListener('DOMContentLoaded', () => {
    const returnToList = library();
    const browseFind=byId('browseFind'), playerFind=byId('duetFind');
    for(const button of [browseFind,playerFind]){
      if(!button)continue;
      button.title='全局搜索 · 本地音乐和歌单优先（Ctrl + Shift + F）';
      button.setAttribute('aria-keyshortcuts','Control+Shift+F');
    }
    document.addEventListener('keydown',event => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey ||
          !(event.ctrlKey || event.metaKey) || !['f','k'].includes(event.key.toLowerCase()) ||
          document.querySelector('dialog:modal,select:open,[popover]:popover-open:not(#moteLayer,#windowExitSurface)') ||
          window.SurfaceSystem?.activeModal()) return;
      const find = event.key.toLowerCase() === 'f';
      const globalFind=state.activeView==='player'?playerFind:browseFind;
      if (find && event.shiftKey && globalFind) {
        event.preventDefault();
        if(!event.repeat)globalFind.click();
        return;
      }
      if (state.activeView === 'player') return;
      if (find && state.activeView === 'mine') {
        event.preventDefault();
        PlaylistWorkspace.focusSearch();
      } else if (!find || state.activeView === 'library') {
        returnToList();
      }
    });
  },{once:true});
})();

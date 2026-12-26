/* Dispose input, preview and selection with one scene browser. Only the
   registry is needed by non-UI consumers. */
(function (root) {
  'use strict';
  const {items,byId,categories,validate,currentId,stageItems}=root.SceneRegistry;
  let attributes, hero, art, title, kind, grid, panel, section, timer=0, candidate=null, preview=null, shown='',current='';
  const cards=new Map();
  let match=null,matchHint;
  // Browsing changes the sample only. Confirming in the dialog is the
  // single entry point from the full gallery to the immersive player.
  let recent=[], detail, shelf, count, filter, chosen, origin;
  const key='ripple-scene-history';
  // Keep the original interaction filter and make the kind of input
  // discoverable. A deliberate drag is distinct from passive parallax.
  const gestures={
    '轻点':new Set(['sleeve_exhibit','sand_garden','metal_tide','rain_court','glass_chimes','paper_hill','night_radio',
      'cyber','nebula','galaxy','shockwave','aurora','silk','lightsea','lunar','sanctum','orrery','singularity','argent',
      'magnetar','dusk_beacon','alpine_frost','bamboo_dawn','tidal','reeds']),
    '拖动':new Set(['sleeve_exhibit','metal_tide','sand_garden','bamboo_dawn','dusk_beacon','reeds','aurora','silk',
      'nebula','tidal','fogged_car','rain_platform','neon_alley','city_lights','cyber','chronograph','rain_court',
      'glass_chimes','paper_hill','night_radio','sun_gate']),
    '指针经过':new Set(['sleeve_exhibit','metal_tide','sand_garden','ferro_tide','forest_glow','glass_chimes',
      'chronograph','hanabi','pixelport','murmuration','giltwood','marquee'])
  };
  const quiet=new Set(['sun_gate','rain_court','night_radio','forest_glow','reeds','bamboo_dawn','dusk_beacon','lunar','fogged_car','alpine_frost','aurora','sanctum','lightsea','silk']);
  const vivid=new Set(['ferro_tide','shockwave','metal_tide','sand_garden','pixelport','city_lights','hanabi','cyber','marquee','magnetar','singularity']);
  const notes={
    hanabi:'在江面或夜空中移动指针，带动一阵风吹过烟火。',pixelport:'慢慢移动指针，屋顶的猫会转头看你。',
    giltwood:'移向金云与远山，查看纸面金箔的受光变化。',murmuration:'划过飞鸟聚集的地方，鸟群会从两边绕开。',
    chronograph:'拖动指针，观察表盘的倾角和镜面反光。',marquee:'左右移动指针，将追光灯引向舞台两侧。',
    sleeve_exhibit:'移过封面，纸面会随手势受光。点击查看歌曲介绍，左右滑动切歌。',
    metal_tide:'移动指针拨动鳞片，按住 Shift 拖出连续的波纹。直接拖动环看雕塑。',
    sand_garden:'轻点拨砂，按住 Shift 拖出一道沙痕。直接拖动环看，按 Home 回正。',
    rain_platform:'在雨幕中拖动，转向站台两旁的灯光。',neon_alley:'拖动镜头，沿两侧的橱窗看向巷口。',
    city_lights:'拖动环看街区，滚动鼠标拉近或推远。',fogged_car:'在玻璃上拖动，擦开水雾。',reeds:'点击或拖动，让风穿过苇丛。',bamboo_dawn:'轻拖小径旁的空白处，竹枝随风摆动。',
    dusk_beacon:'轻点或划过海面，看光纹从指尖向远处散开。',alpine_frost:'轻点山谷，在云海中打开一道缝隙。',
    cyber:'点击引出一圈圈光波。切到自由镜头后，拖动环看，滚轮缩放。',tidal:'拖动海面激起涟漪。',
    aurora:'轻拖天空，拨动极光。',nebula:'轻拖星云，让尘埃透出微光。',galaxy:'点击旋臂，点亮一圈星尘。',
    silk:'轻轻划过绸面，留下柔软的褶皱。',shockwave:'点击日珥，让弧光从指尖向外展开。',
    lightsea:'轻点水面，抬起一波发光的浪。',lunar:'点击远处，唤起月下的潮纹。',sanctum:'点击穹顶，观察回光。',
    orrery:'轻点环体，看高光沿边缘游走。',singularity:'轻点弯折盘缘，牵动星光。',argent:'轻触银箔，牵动周围银珠。',
    magnetar:'轻点磁星，激起一阵局部的磁光。'
  };
  const interaction=item=>item.gesture||notes[item.id]||'进入沉浸后，在画面快调里调整音乐响应和光影。';
  const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
  function action(label,fn,cls){
    const b=make('button',cls,label);
    b.type='button';b.addEventListener('click',fn);return b;
  }
  function order(){
    // Match visual, screen reader and tab order. Retain focus on moved nodes.
    const score=card=>{
      const i=recent.indexOf(card.dataset.scene);
      card.dataset.recent=String(i>=0);
      return (state.sceneFavorites.has(card.dataset.scene)?0:16)+(i<0?10:i);
    };
    const sorted=[...cards.values()].map(card=>[card,score(card)]).sort((a,b)=>a[1]-b[1]);
    const focused=grid.contains(document.activeElement)?document.activeElement:null;
    sorted.forEach(([card],index)=>{
      const next=grid.children[index];
      if(next===card)return;
      if(grid.moveBefore)grid.moveBefore(card,next);
      else grid.insertBefore(card,next);
    });
    if(focused&&document.activeElement!==focused)focused.focus({preventScroll:true});
  }
  function remember(id){
    if(!byId.has(id)||recent[0]===id||window.ExperienceTools?.privateMode())return;
    recent=[id,...recent.filter(s=>s!==id)].slice(0,8);
    try{localStorage.setItem(key,JSON.stringify(recent));}catch{}
    order();
  }
  function detailStar(){
    const on=state.sceneFavorites.has(chosen.id);
    const b=detail.querySelector('.save-scene');
    b.textContent=on?'取消收藏':'收藏';
    b.setAttribute('aria-pressed',String(on));
  }
  async function enter(){
    const item=chosen;
    if(!item)return;
    detail.close();closePanel();
    await activate(item);
  }
  let selection=0;
  function canApply(){
    if(MusicSpace.view!=='single')return false;
    return MusicSpace.mode==='immersive'||MusicSpace.mode==='lyrics'&&ListeningStudio.sceneAllowed();
  }
  function changeBackground(item){
    const before=state.scene;
    if(before!==item.id){
      const scope=ListeningStudio.quickRead().local.scene,mode=MusicSpace.mode;
      setScene(item.id);
      root.EditSession?.record('scene.'+mode,'切换至'+item.name,()=>{
        setScene(before);remember(before);
      },()=>state.scene===item.id&&MusicSpace.mode===mode&&MusicSpace.view==='single'&&ListeningStudio.quickRead().local.scene===scope);
    }
    remember(item.id);
  }
  async function activate(item){
    if(!item||!byId.has(item.id))return;
    const token=++selection;
    if(state.activeView!=='player')switchView('player');
    const mode=canApply()?MusicSpace.mode:'immersive';
    if(!canApply())await ListeningDesign.go('immersive');
    // An earlier transition cannot commit a stale selection after a later click.
    if(token!==selection||state.activeView!=='player'||MusicSpace.mode!==mode||!canApply())return;
    if(!ListeningStudio.sceneAllowed()){
      const prefs=ListeningStudio.inspect().prefs;
      ListeningStudio.set('sceneModes',{...prefs.sceneModes,immersive:true});ListeningStudio.set('scenePolicy','custom');
    }
    changeBackground(item);
  }
  function step(id){
    const item=byId.get(id);
    if(!item||state.activeView!=='player'||MusicSpace.view!=='single')return;
    ++selection;
    stopPreview();
    if(MusicSpace.mode==='immersive'){
      changeBackground(item);
    }else if(MusicSpace.mode==='stage'&&item.stageVariant&&byId.has(ListeningStudio.selectedScenicStage())){
      void ListeningStudio.chooseScenicStage(id);
    }
  }
  function show(id,button){
    chosen=byId.get(id);
    if(!chosen)return;
    origin=button;
    clearTimeout(timer);timer=0;
    detail.querySelector('img').src=chosen.preview;
    detail.querySelector('h3').textContent=chosen.name;
    detail.querySelector('.scene-description').textContent=chosen.description+' · '+(chosen.musicDetail||chosen.category);
    detail.querySelector('.scene-gesture').textContent=interaction(chosen);
    detail.querySelector('.choose-scene').textContent=state.activeView==='player'&&canApply()?'应用场景':'进入沉浸';
    detailStar();detail.showModal();
  }
  function mountDetail(){
    detail=make('dialog','landscape-detail');detail.setAttribute('aria-label','场景详情');
    const row=make('div','scene-actions'),picture=make('img');picture.alt='';
    row.append(action('返回选景',()=>detail.close()),action('收藏',()=>{
      toggleFavorite(chosen.id,false);detailStar();
    },'save-scene'),action('进入沉浸',enter,'choose-scene'));
    detail.append(picture,make('h3'),make('p','scene-description'),make('p','scene-gesture'),row);
    panel.append(detail);
    detail.onclose=()=>{
      if(!panel.classList.contains('open'))return;
      const focus=origin?.getClientRects().length?origin:$('#sceneSearch');
      focus.focus({preventScroll:true});
      if(grid.contains(focus))focus.scrollIntoView({block:'nearest'});
    };
    detail.onkeydown=e=>e.stopPropagation();
    grid.addEventListener('click',e=>{
      const b=e.target.closest('button.scene');
      if(b)show(b.dataset.scene,b);
    });
  }
  function mountShelf(bar){
    const opts=make('select','scene-tempo');
    opts.setAttribute('aria-label','按动感筛选');opts.id='sceneTempo';
    for(const v of ['全部动感','静谧','流动','强节奏','可互动',...Object.keys(gestures)])opts.add(new Option(v,v));
    opts.onchange=filterScenes;
    const actionRow=make('div','scene-exhibit-actions');
    const expand=action('查看详情',()=>show(hero.dataset.preview,expand),'scene-enlarge');
    actionRow.append($('#sceneFavoriteToggle'),expand);
    hero.append(actionRow);
    count=make('span','scene-count');
    const filters=make('div','scene-filters');bar.before(filters);filters.append(bar,count);
    $('.scene-curation').prepend(opts);
    filter=$('#sceneFavoritesFilter');filter.setAttribute('aria-describedby','sceneCurationHint');
    shelf=make('div','scene-shelf');grid.before(shelf);shelf.append(hero,grid);
    shelf.addEventListener('pointerleave',()=>{
      if(!detail.open&&!shelf.querySelector(':focus-visible'))stopPreview();
    });
    shelf.addEventListener('focusout',e=>{
      if(!detail.open&&!shelf.contains(e.relatedTarget)&&!shelf.matches(':hover'))stopPreview();
    });
    grid.addEventListener('keydown',GalleryGrid.move);
    mountDetail();
    try{
      const list=JSON.parse(localStorage.getItem(key));
      if(Array.isArray(list))recent=[...new Set(list.filter(id=>byId.has(id)))].slice(0,8);
    }catch{}
    order();
    const observer=new MutationObserver(()=>remember(currentId()));
    observer.observe(document.body,{attributes:true,attributeFilter:['data-scene','data-studio-stage']});
    const search=$('#sceneSearch');search.placeholder='搜索场景、景物或题材';
    search.addEventListener('input',filterScenes);
    $('#sceneSearchClear').onclick=()=>{search.value='';filterScenes();search.focus()};
    $('#sceneFavoriteToggle').onclick=()=>toggleFavorite(favoriteId(),true);
    filter.onclick=()=>{state.sceneFavoritesOnly=!state.sceneFavoritesOnly;syncCuration()};
  }
  function filterScenes(){
    if(!grid)return;
    const query=GalleryGrid.clean($('#sceneSearch').value);
    const terms=query.split(/\s+/u).filter(Boolean);
    const category=$('#sceneCategories')?.dataset.category||'全部';
    const tempo=$('#sceneTempo')?.value;
    let visible=0,last=null;
    for(const [id,button] of cards){
      const item=byId.get(id);
      const rhythm=!tempo||tempo==='全部动感'||tempo===button.dataset.rhythm||
        (tempo==='可互动'?button.dataset.interactive==='true':gestures[tempo]?.has(id));
      const match=rhythm&&(category==='全部'||item.category===category)&&terms.every(term=>button.dataset.search.includes(term));
      button.hidden=!match||state.sceneFavoritesOnly&&!state.sceneFavorites.has(id);
      if(!button.hidden){visible++;last=button;}
    }
    searchMatch(query&&visible===1?last:null);
    count.textContent=visible+' 景';
    const empty=$('#sceneSearchEmpty');
    empty.hidden=visible>0;
    if(!visible)empty.textContent=state.sceneFavoritesOnly&&!state.sceneFavorites.size?'还没有收藏的场景。点「显示全部」挑选喜欢的画面。':'没有匹配的场景，试试其他关键词或筛选条件。';
    $('#sceneSearchClear').hidden=!query;
    grid.classList.toggle('searching',!!query);
  }
  let favoritesKey='';
  function syncCuration(){
    sync();syncSceneDirectorControls();syncFavorite();
    const favs=JSON.stringify([...state.sceneFavorites].filter(id=>byId.has(id)));
    const only=state.sceneFavoritesOnly?'1':'0';
    if(favoritesKey!==favs+only){
      favoritesKey=favs+only;
      state.sceneFavorites=new Set(JSON.parse(favs));
      for(const [id,card] of cards)card.classList.toggle('favorite',state.sceneFavorites.has(id));
      order();
      filter.setAttribute('aria-pressed',String(state.sceneFavoritesOnly));
      filter.textContent=state.sceneFavoritesOnly?'显示全部':'只看收藏';
      $('#sceneCurationHint').textContent='已收藏 '+state.sceneFavorites.size+' 个场景，收藏和最近使用的场景优先显示';
      for(const [k,v] of [['ripple-scene-favorites',favs],['ripple-scene-favorites-only',only]]){
        try{if(localStorage.getItem(k)!==v)localStorage.setItem(k,v);}catch{}
      }
      filterScenes();
    }
    root.SceneLibrary?.sync();
  }
  function toggleFavorite(id,announce){
    if(!byId.has(id))return;
    if(state.sceneFavorites.has(id))state.sceneFavorites.delete(id);
    else state.sceneFavorites.add(id);
    syncCuration();
    if(announce)toast(state.sceneFavorites.has(id)?'已收藏场景 · '+byId.get(id).name:'已取消场景收藏');
  }
  function visible(){
    // The settings router hides inactive sections before notifying observers.
    // Only query layout when this section can actually present its preview.
    return !document.hidden&&panel?.classList.contains('open')&&!panel.hasAttribute('data-directory')&&
      !section.matches('[hidden],.panel-section-hidden,.settings-pane-hidden')&&hero.getClientRects().length>0;
  }
  // Images are local but decoding can finish out of order. Retire the
  // last complete frame only once its replacement is ready, in both editors.
  const retiring=new WeakMap();
  function paintPoster(node,item){
    if(node.getAttribute('src')===item.preview)return;
    const last=retiring.get(node);
    let previous=last;
    if(node.complete&&node.naturalWidth&&motionAllowed()){
      last?.remove();
      previous=node.cloneNode();
      previous.removeAttribute('id');
      previous.setAttribute('aria-hidden','true');
      node.after(previous);retiring.set(node,previous);
    }
    node.hidden=false;
    node.src=item.preview;
    if(!previous)return;
    const src=node.src;
    const done=()=>{
      if(src!==node.src||previous!==retiring.get(node))return;
      previous.remove();
      retiring.delete(node);
    };
    node.decode().then(()=>{
      if(src!==node.src||previous!==retiring.get(node))return;
      if(!motionAllowed()||!node.isConnected){done();return;}
      const fade=previous.animate([{opacity:1},{opacity:0}],{duration:215,easing:'ease-out'});
      fade.onfinish=fade.oncancel=done;
    },done);
  }
  function present(item){
    if(!item)return;
    if(shown!==item.id){
      shown=item.id;
      title.textContent=item.name;
      hero.querySelector('.scene-music-detail').textContent=item.musicDetail||item.description;
      hero.querySelector('.scene-note').textContent=interaction(item);
      hero.dataset.preview=item.id;
      paintPoster(art,item);
    }
    const audition=item.id!==currentId();
    const caption=audition?'预览':MusicSpace.mode==='stage'&&item.stageVariant?'场景舞台':'动态背景';
    if(kind.textContent!==caption)kind.textContent=caption;
  }
  function favoriteId(){return preview||match?.dataset.scene||currentId();}
  function syncFavorite(){
    const id=favoriteId(),button=$('#sceneFavoriteToggle');
    if(!button)return;
    const favorite=state.sceneFavorites.has(id);
    const subject=id!==currentId()?'预览':'当前';
    const text=(favorite?'已收藏':'收藏')+subject;
    const name=byId.get(id)?.name||'当前场景';
    if(button.getAttribute('aria-label')!==text+' · '+name){
      button.setAttribute('aria-pressed',String(favorite));
      button.innerHTML='<span aria-hidden="true">'+(favorite?'★':'☆')+'</span> '+text;
      button.title=(favorite?'取消收藏':'收藏')+' · '+name;
      button.setAttribute('aria-label',text+' · '+name);
    }
  }
  // A single filtered card is a browsing target. The active scene, its
  // renderer and listening preferences change only on explicit activation.
  function searchMatch(card){
    if(!hero)return;
    if(match!==card){
      match?.removeAttribute('data-search-match');
      match=card;
      match?.setAttribute('data-search-match','');
      grid.scrollTop=0;
      if(match)anticipate(match.dataset.scene,90,match);
    }
    syncFavorite();
    const item=byId.get(match?.dataset.scene);
    const hint=item?item.name+(item.id===currentId()?'，当前场景':'，按回车查看详情'):'';
    if(matchHint.textContent!==hint)matchHint.textContent=hint;
    stopPreview();
  }
  function stopPreview(){
    clearTimeout(timer);timer=0;candidate=null;preview=null;
    if(!hero)return;
    syncFavorite();
    if(visible())present(byId.get(favoriteId()));
  }
  function showPreview(button,delay){
    clearTimeout(timer);timer=0;
    if(!visible()||button.hidden)return;
    candidate=button;
    const show=()=>{
      timer=0;
      if(!visible()||button.hidden||candidate!==button)return;
      preview=button.dataset.scene;
      present(byId.get(preview));
      syncFavorite();
    };
    if(delay)timer=setTimeout(show,delay);else show();
  }
  function release(card){
    if(candidate!==card)return;
    // A card hands its picture to the adjacent actions. Cancel pending loads
    // while crossing the gutter and restore when leaving the whole shelf.
    candidate=null;clearTimeout(timer);timer=0;
  }
  // Follow real menu intent before allocating a shader. Traversing the
  // grid only warms the last hovered card, never all the entries at once.
  let prepTimer=0,recitalTimer=0,entered=false;
  function anticipate(id,delay=80,card=null){
    clearTimeout(prepTimer);
    const procedural=byId.get(id)?.renderer==='immersive',narrative=root.NarrativeScenes?.supported(id);
    if(!id||document.hidden||!byId.has(id)||!procedural&&!narrative&&!root.SceneCinema?.supported(id))return;
    const origin=currentId();
    if(origin===id)return;
    // A cold link can outlive the initial hover. Keep only the latest
    // intent while that link finishes, without competing with the active draw.
    const deadline=performance.now()+1800;
    function warm(){
      prepTimer=0;
      if(card&&(card.hidden||!visible()||(candidate||match)!==card))return;
      if(document.hidden||state.activeView!=='player'||!state.intensity||state.wallpaperLayerMode==='wallpaper')return;
      if(currentId()!==origin||performance.now()>deadline)return;
      if(root.SceneCinema.pending(state.scene)){
        prepTimer=setTimeout(warm,100);
        return;
      }
      if(narrative)root.NarrativeScenes.prime(id);
      else if(procedural)root.ImmersiveScenes.prepare(id,state.viewportWidth,state.viewportHeight,sceneEffectsLevel());
      else root.SceneCinema.prepare(id);
    }
    prepTimer=setTimeout(warm,delay);
  }
  function prepareRecital(){
    if(entered||recitalTimer)return;
    recitalTimer=setTimeout(()=>{
      recitalTimer=0;
      if(document.hidden||state.activeView!=='player'||document.body.dataset.singleMode!=='immersive')return;
      entered=true;
      root.requestIdleCallback(()=>{if(!document.hidden&&state.activeView==='player')root.LyricScenes?.prepareMenu();},{timeout:800});
    },385);
  }
  function installSteps(){
    const menu=document.getElementById('spaceMenu');
    if(!menu||document.getElementById('sceneSteps'))return;
    const steps=document.createElement('div');
    steps.id='sceneSteps';steps.hidden=true;steps.setAttribute('role','group');steps.setAttribute('aria-label','切换场景');
    for(const direction of [-1,1]){
      const arrow=document.createElement('button');
      arrow.type='button';arrow.dataset.step=String(direction);
      arrow.innerHTML='<svg class="ui-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
      const onIntent=()=>{
        anticipate(arrow.dataset.destination,28);
        if(root.LyricScenes?.has(arrow.dataset.destination))root.LyricScenes.prepareMenu();
      };
      arrow.addEventListener('pointerenter',onIntent);
      arrow.addEventListener('focus',onIntent);
      arrow.addEventListener('click',()=>{
        const target=arrow.dataset.destination;
        if(byId.has(target))applySceneFromBrowser(target);
      });
      steps.append(arrow);
    }
    menu.after(steps);
  }
  function syncSteps(){
    const steps=document.getElementById('sceneSteps');
    if(!steps)return;
    const label=document.getElementById('spaceMenuLabel');
    const stage=root.ListeningStudio?.selectedScenicStage?.();
    const immersive=document.body.dataset.singleMode==='immersive';
    const id=currentId();
    const show=state.activeView==='player'&&document.body.dataset.playbackView==='single'&&(byId.has(stage)||immersive&&root.ListeningStudio?.sceneAllowed()&&state.wallpaperLayerMode!=='wallpaper')&&byId.has(id);
    if(show&&immersive)prepareRecital();
    if(steps.hidden!==!show)steps.hidden=!show;
    if(!show)return;
    const list=immersive?items:stageItems;
    const item=byId.get(id),index=list.indexOf(item);
    if(label&&label.textContent!==item.name)label.textContent=item.name;
    const route=immersive?'immersive':'stage';
    if(steps.dataset.current===id&&steps.dataset.route===route)return;
    const previous=steps.dataset.route===route?list.findIndex(entry=>entry.id===steps.dataset.current):-1;
    steps.dataset.route=route;
    steps.dataset.current=id;
    for(const button of steps.children){
      const dir=Number(button.dataset.step);
      const to=list[(index+dir+list.length)%list.length];
      button.dataset.destination=to.id;
      if(show&&previous===(index-dir+list.length)%list.length)anticipate(to.id,340);
      button.setAttribute('aria-label',button.title=(dir<0?'上一景':'下一景')+' · '+to.name);
    }
  }
  function sync(){
    if(!hero)return false;
    const id=currentId();
    syncSteps();
    const changed=id!==current;
    if(changed){
      const before=cards.get(current),after=cards.get(id);
      before?.classList.remove('active');before?.setAttribute('aria-pressed','false');
      after?.classList.add('active');after?.setAttribute('aria-pressed','true');
      current=id;
      $('#sceneHint').textContent=byId.has(id)?root.SceneRegistry.labels[id]:'当前场景';
      const note=$('#musicGlowNote'),item=byId.get(id);
      if(note&&item)note.textContent=item.name+'　'+item.musicDetail;
    }
    if(visible())present(byId.get(favoriteId()));
    return changed;
  }
  function observeBrowser(){
    if(!visible())stopPreview();else sync();
  }
  function mount(themes,atmospheres,presets,tunes) {
    const issues=validate(items,themes,atmospheres,presets,tunes,root.ExpansionCatalog.retiredScenes);
    if(issues.length)throw Error(issues.join('; '));
    grid=$('.scene-grid');grid.replaceChildren();
    panel=$('#effectPanel');section=grid.closest('.scenes');
    for(const item of items) {
      const card=document.createElement('button');card.type='button';card.className='scene';card.dataset.scene=item.id;card.dataset.keywords=item.words;card.dataset.category=item.category;
      card.setAttribute('aria-pressed','false');
      card.setAttribute('aria-haspopup','dialog');
      card.setAttribute('aria-label',item.name+' · '+item.description+'，查看详情');
      card.dataset.rhythm=quiet.has(item.id)?'静谧':vivid.has(item.id)?'强节奏':'流动';
      const inputs=Object.keys(gestures).filter(k=>gestures[k].has(item.id));
      if(inputs.length)card.dataset.interactive='true';
      card.dataset.search=GalleryGrid.clean([item.name,item.description,item.words,item.category,...inputs,item.stageVariant?'动态背景 场景舞台 歌词':'动态背景',item.id]
        .join(' '));
      const plate=document.createElement('i');plate.className='scene-preview registry-preview';plate.setAttribute('aria-hidden','true');
      const img=document.createElement('img');img.src=item.preview;img.alt='';img.loading='lazy';plate.append(img);
      const name=document.createElement('span');name.textContent=item.name;const description=document.createElement('small');description.textContent=item.description;
      card.append(plate,name,description);grid.append(card);cards.set(item.id,card);
      card.addEventListener('pointermove',event=>{
        if(candidate===card||event.pointerType==='touch'||detail.open)return;
        if(root.LyricScenes?.has(card.dataset.scene))root.LyricScenes.prepareMenu();
        anticipate(card.dataset.scene,112,card);
        showPreview(card,145);
      });
      card.addEventListener('pointerleave',()=>{if(!card.matches(':focus-visible'))release(card);});
      card.addEventListener('focus',()=>{if(card.matches(':focus-visible')){anticipate(card.dataset.scene,80,card);showPreview(card,0);}});
      card.addEventListener('blur',()=>release(card));
    }
    for(const button of $$('[data-ambient-preset]')) {
      const preset=presets[button.dataset.ambientPreset];if(!preset)continue;
      button.querySelector('span').textContent=preset.label;
      button.querySelector('small').textContent=`${byId.get(preset.scene).name} × ${atmospheres[preset.atmosphere].split(' · ')[0]}`;
    }
    const bar=document.createElement('div');bar.id='sceneCategories';bar.className='scene-categories';bar.setAttribute('aria-label','场景分类');
    for(const category of categories){const button=document.createElement('button');button.type='button';button.dataset.sceneCategory=category;button.textContent=category;button.setAttribute('aria-pressed',String(category==='全部'));
      button.addEventListener('click',()=>{stopPreview();bar.dataset.category=category;for(const b of bar.children)b.setAttribute('aria-pressed',String(b===button));filterScenes();grid.scrollTop=0;});bar.append(button);}
    const tools=document.createElement('div');tools.className='scene-browser-tools';
    $('.scene-curation').before(tools);tools.append($('.scene-search'),$('.scene-curation'));
    bar.dataset.category='全部';tools.after(bar);
    hero=document.createElement('figure');hero.className='scene-exhibit';hero.setAttribute('aria-label','场景预览');
    hero.innerHTML='<div class="scene-exhibit-image"><img alt="" decoding="async"></div><figcaption><strong></strong><span></span><small class="scene-music-detail"></small><small class="scene-note"></small></figcaption>';
    art=hero.querySelector('img');title=hero.querySelector('strong');kind=hero.querySelector('figcaption span');
    art.addEventListener('error',()=>{art.hidden=true;});
    mountShelf(bar);
    const search=$('#sceneSearch');
    matchHint=document.createElement('span');matchHint.id='sceneMatchHint';
    matchHint.setAttribute('role','status');search.after(matchHint);
    search.setAttribute('aria-describedby',matchHint.id);
    search.addEventListener('keydown',event=>{
      if(!match||match.hidden||event.isComposing||event.keyCode===229||event.repeat||
          event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
          !['Enter','ArrowDown'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();
      if(event.key==='ArrowDown')match.focus();
      else match.click();
    });
    filterScenes();
    attributes=new MutationObserver(observeBrowser);
    attributes.observe(panel,{attributes:true,attributeFilter:['class','data-settings-destination','data-directory']});
    attributes.observe(section,{attributes:true,attributeFilter:['class','hidden','open']});
    document.addEventListener('visibilitychange',observeBrowser);window.addEventListener('beforeunload',stopPreview);
  }
  root.SceneBrowser={mount,activate,canApply,step,paintPoster,stopPreview,sync,syncCuration,syncFavorite,anticipate,installSteps,syncSteps,
    inspect:()=>({count:items.length,preview,match:match?.dataset.scene||null,pending:!!timer,raf:0})};
})(typeof window==='object'?window:globalThis);

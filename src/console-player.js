/* Player mode and scene navigation, responsive controls and sleeve feedback.
   Keep the mode/scene state in the existing listening and stage controllers. */
(()=>{
  'use strict';
  // Keep all six destinations and their shortcuts owned by ListeningShell.
  // The extra branch is a collection of stages, not a seventh play mode.
  function groupModes(menu){
    const list=menu.querySelector(':scope > .studio-choice-grid');
    if(!list||list.hasAttribute('data-paired')||menu.dataset.kind!=='spaces')return;
    const rows=[...list.querySelectorAll('.studio-option:not([data-branch])')];
    if(rows.length!==6)return;
    list.dataset.paired='';
    menu.setAttribute('aria-label','界面模式');
    menu.querySelector('header strong').textContent='界面模式';
    const notes=['封面与歌词','场景与字幕','逐句阅读','动态歌词','黑胶唱机','浏览队列'];
    rows.forEach((row,i)=>{
      if(i%2===0){
        const label=document.createElement('h3');
        label.textContent=['听歌','看词','选歌'][i/2];row.before(label);
      }
      row.querySelector('small').textContent=notes[i];
      if(i===3){
        // Returning through the mode list should preserve a scenic stage,
        // just like the direct tab. Only explicit stage choices replace it.
        if(document.body.dataset.playerShell==='stage'){
          row.setAttribute('aria-pressed','true');
          row.querySelector('.option-mark').textContent='✓';
        }
        row.onclick=()=>{
          ListeningStudio.closeMenu();
          document.getElementById('spaceMenu').focus({preventScroll:true});
          void ListeningDesign.go('stage');
        };
      }
    });
    const branch=list.querySelector('[data-branch]');
    if(branch)branch.querySelector('strong').textContent='歌词舞台 · 场景精选';
  }

  function modeNavigation(){
    const by=id=>document.getElementById(id),body=document.body;
    const modes=by('duetModes'),spaces=by('spaceMenu'),menu=by('studioMenu');
    if(!modes||!spaces||!menu)return;
    spaces.title='切换界面模式 · Alt + 1 至 6';
    spaces.setAttribute('aria-label','切换界面模式');
    menu.addEventListener('beforetoggle',e=>{if(e.newState==='open')groupModes(menu)});
    // The existing scene branch replaces the list when going back.
    new MutationObserver(()=>{
      if(menu.dataset.kind==='spaces'&&!menu.hidden)groupModes(menu);
    }).observe(menu,{childList:true});
    // The studio also handles keys at document capture for its other menus.
    window.addEventListener('keydown',e=>{
      if(menu.hidden||menu.dataset.kind!=='spaces'||!menu.contains(e.target))return;
      if(e.altKey&&e.key==='4'&&!e.ctrlKey&&!e.metaKey&&!e.isComposing){
        e.preventDefault();e.stopPropagation();ListeningStudio.closeMenu();
        spaces.focus({preventScroll:true});
        void ListeningDesign.go('stage');return;
      }
      const list=e.target.closest('[data-paired]');
      if(!list||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
      const items=[...list.querySelectorAll('.studio-option')],i=items.indexOf(e.target);
      if(i<0)return;
      const next={ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i===6?4:i<2?6:i-2,ArrowDown:i===6?0:Math.min(6,i+2)}[e.key];
      if(next===undefined||i===6&&e.key==='ArrowRight'||next<0)return;
      e.preventDefault();e.stopPropagation();items[next].focus();
    },true);

    // Pick the contents of the current mode without repeating route logic.
    // Only the explicit entry button in the standard preview can change mode.
    const button=document.createElement('button');
    button.type='button';button.id='playerLooks';button.hidden=true;
    button.setAttribute('aria-haspopup','dialog');
    button.setAttribute('aria-expanded','false');
    button.setAttribute('aria-controls','lookPicker');
    button.innerHTML='<span></span><i class="button-chevron" aria-hidden="true"></i>';
    const backdrop=button.cloneNode(true);
    backdrop.id='readingLooks';backdrop.firstElementChild.textContent='换景';
    spaces.after(button,backdrop);
    const picker=document.createElement('section');
    picker.id='lookPicker';picker.popover='auto';
    picker.setAttribute('role','dialog');picker.setAttribute('aria-labelledby','lookTitle');
    picker.innerHTML='<header><strong id="lookTitle"></strong><output></output><small></small>'+
      '<button type="button" aria-label="关闭选择">×</button></header>'+
      '<div class="look-filter"><input type="search" placeholder="搜索名称" aria-label="搜索名称">'+
      '<select aria-label="筛选分类"></select></div><div class="look-list"></div>'+
      '<p hidden>没有匹配项，试试其他名称或分类。</p>';
    body.append(picker);
    const search=picker.querySelector('input'),filter=picker.querySelector('select');
    const grid=picker.querySelector('.look-list'),count=picker.querySelector('output');
    const close=picker.querySelector('header button');
    const opened=()=>picker.matches(':popover-open');
    let mode,items=[],active,kind,invoker=button;
    function dismiss(restore=true){
      if(!opened())return;
      picker.hidePopover();
      if(restore&&!invoker.hidden)invoker.focus({preventScroll:true});
    }
    function sync(){
      const current=body.dataset.playerShell;
      if(current!==mode||body.classList.contains('panel-open')||state.sceneViewing)dismiss(false);
      mode=current;
      const name={standard:'预览场景',immersive:'换景',stage:'换舞台',lyrics:'版式'}[mode];
      button.hidden=!name;
      const scenic=mode==='lyrics'&&SceneBrowser.canApply();
      if(backdrop.hidden===scenic)backdrop.hidden=!scenic;
      if(scenic){
        const scene=SceneRegistry.byId.get(state.scene)?.name;
        const title='更换阅读背景'+(scene?' · '+scene:'');
        if(backdrop.title!==title){backdrop.title=title;backdrop.setAttribute('aria-label',title)}
      }else if(invoker===backdrop)dismiss(false);
      if(!name)return;
      const label=button.firstElementChild;
      if(label.textContent!==name)label.textContent=name;
      const now=mode==='stage'?StageCatalog.find(body.dataset.studioStage)?.label:
        mode==='lyrics'?ReadingLayout.labels[MusicSpace.style]:SceneRegistry.byId.get(state.scene)?.name;
      const title=name+(now?' · '+now:'');
      if(button.title!==title){button.title=title;button.setAttribute('aria-label',title)}
      if(opened())syncSelection();
    }
    new MutationObserver(sync).observe(body,{attributes:true,attributeFilter:[
      'data-player-shell','data-scene','data-studio-stage','data-lyric-style','class'
    ]});
    sync();
    const titles={standard:'预览沉浸场景',immersive:'沉浸场景',stage:'歌词舞台',lyrics:'阅读版式'};
    function source(){
      filter.replaceChildren();filter.add(new Option('全部',''));
      kind=mode;
      if(mode==='stage'){
        for(const g of StageCatalog.groups)if(g.id!=='all')filter.add(new Option(g.label,g.id));
        items=StageCatalog.stages.map(s=>({id:s.id,label:s.label,group:s.group,
          detail:s.detail,image:'assets/stage-previews/'+s.id+'.jpg'}));
      }else if(mode==='lyrics'&&invoker!==backdrop){
        items=ReadingLayout.modes.map(([id,label,detail])=>({id,label,detail}));
        // A scenic reading layout may change its backdrop independently.
        if(SceneBrowser.canApply()){
          filter.options[0].textContent='阅读版式';filter.add(new Option('背景场景','background'));
        }
      }else{
        if(state.sceneFavorites?.size)filter.add(new Option('已收藏','favorites'));
        for(const category of SceneRegistry.categories.slice(1))filter.add(new Option(category,category));
        items=scenes();
      }
      filter.hidden=filter.options.length===1;
    }
    function scenes(){
      return SceneRegistry.items.map(s=>({id:s.id,label:s.name,group:s.category,
        detail:s.description,keywords:s.words,image:s.preview}));
    }
    function choose(item){
      if(!opened()||mode!==body.dataset.playerShell||state.activeView!=='player')return;
      const preview=mode==='standard';
      dismiss(!preview);
      if(preview){PlayerTuning.open('visual',by('duetTuneVisual'),item.id);return}
      if(kind==='lyrics')ListeningStudio.setReadingStyle(item.id);
      else if(kind==='stage'){
        const saved=ListeningStudio.captureSelection();
        if(saved.active===item.id)return;
        ListeningStudio.set('stageStyle',item.id);
        EditSession.record('stageStyle','切换至'+item.label,()=>ListeningStudio.restoreSelection(saved),
          ()=>body.dataset.playerShell==='stage'&&saved.generation===state.trackSelectionGeneration&&
            ListeningStudio.quickRead().style===item.id);
      }else if(SceneBrowser.canApply())void SceneBrowser.activate(SceneRegistry.byId.get(item.id));
    }
    // A mode transition may finish after the user has opened the list.
    // Update the marker in place. Follow it only if it still owns focus,
    // leaving an in-progress search, category or arrow selection intact.
    function syncSelection(reset=false){
      const id=kind==='stage'?body.dataset.studioStage||ListeningStudio.quickRead().style:
        kind==='lyrics'?MusicSpace.style:state.scene;
      if(!reset&&id===active)return;
      active=id;
      const label=kind==='background'?SceneRegistry.byId.get(id)?.name:items.find(item=>item.id===id)?.label;
      picker.querySelector('small').textContent=label&&mode!=='standard'?'当前 · '+label:'';
      const previous=grid.querySelector('[aria-pressed=true]');
      const current=[...grid.children].find(tile=>tile.dataset.look===id);
      previous?.setAttribute('aria-pressed','false');
      current?.setAttribute('aria-pressed','true');
      if(reset){
        const start=current||grid.firstElementChild;
        if(start)start.tabIndex=0;
      }else if(previous===document.activeElement&&current)current.focus();
    }
    function render(){
      const background=mode==='lyrics'&&filter.value==='background';
      kind=background||invoker===backdrop?'background':mode;
      by('lookTitle').textContent=kind==='background'?'阅读背景':titles[mode];
      const query=search.value.trim().toLowerCase();
      const data=(background?scenes():items).filter(item=>{
        if(filter.value&&!background&&(filter.value==='favorites'?!state.sceneFavorites.has(item.id):item.group!==filter.value))return false;
        return !query||[item.label,item.detail,item.keywords,item.id].join(' ').toLowerCase().includes(query);
      });
      count.textContent=data.length+' 项';
      picker.querySelector('p').hidden=!!data.length;
      grid.dataset.kind=kind;grid.replaceChildren();
      for(const item of data){
        const tile=document.createElement('button');tile.type='button';tile.dataset.look=item.id;
        tile.tabIndex=-1;
        tile.setAttribute('aria-pressed','false');
        tile.title=item.detail||item.label;
        if(item.image){
          const img=new Image();img.alt='';img.loading='lazy';img.decoding='async';
          img.src=item.image;tile.append(img);
        }
        const caption=document.createElement('span');caption.textContent=item.label;tile.append(caption);
        tile.onclick=()=>choose(item);
        grid.append(tile);
      }
      syncSelection(true);
      grid.scrollTop=0;
    }
    grid.onfocusin=e=>{
      const previous=grid.querySelector('[tabindex="0"]');
      if(previous)previous.tabIndex=-1;
      e.target.tabIndex=0;
    };
    function place(){
      if(!opened())return;
      const r=invoker.getBoundingClientRect(),bar=document.querySelector('#playerView .transport').getBoundingClientRect();
      const top=Math.ceil(r.bottom+8);
      picker.style.top=top+'px';
      picker.style.left=Math.max(12,Math.min(innerWidth-picker.offsetWidth-12,r.left-20))+'px';
      const space=Math.max(180,Math.floor((bar.height?bar.top:innerHeight)-top-10));
      picker.style.maxHeight=space+'px';
      // A partial first row looks like unattached captions under the search
      // field. Fit complete rows even when opening on a late selection.
      if(grid.children.length>3&&grid.scrollHeight>grid.clientHeight){
        const row=grid.children[0].offsetHeight;
        const stride=grid.children[3].offsetTop-grid.children[0].offsetTop;
        if(stride>0&&grid.clientHeight>row){
          const tail=(grid.clientHeight-row)%stride;
          picker.style.maxHeight=(space-tail)+'px';
        }
      }
      const focused=document.activeElement;
      if(grid.contains(focused))focused.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    function open(target=button){
      if(target.hidden)return;
      if(opened()){
        if(target===invoker){dismiss();return}
        dismiss(false);
      }
      invoker=target;
      if(menu.matches(':popover-open'))ListeningStudio.closeMenu();
      noteUserActivity();
      search.value='';source();render();
      picker.showPopover({source:invoker});place();
      const selected=grid.querySelector('[aria-pressed=true]')||grid.firstElementChild;
      selected?.focus({preventScroll:true});
      selected?.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    // Tell the browser this is the invoker so a second click does not
    // light-dismiss the popup on pointerup and immediately reopen it.
    for(const control of [button,backdrop]){
      control.popoverTargetElement=picker;
      control.onclick=e=>{e.preventDefault();open(control)};
    }
    picker.addEventListener('beforetoggle',e=>{
      invoker.setAttribute('aria-expanded',String(e.newState==='open'));
      if(e.newState==='closed'){grid.replaceChildren();items=[]}
    });
    window.addEventListener('resize',place);
    document.addEventListener('ripple:before-view',e=>{
      if(e.detail.view!=='player')dismiss(false);
    });
    close.onclick=()=>dismiss();
    search.oninput=render;
    filter.onchange=()=>{render();place()};
    picker.addEventListener('keydown',e=>{
      if(e.isComposing||filter.matches(':open'))return;
      if(e.key==='Escape'){e.stopPropagation();e.preventDefault();dismiss();return}
      if(e.key==='Tab'){e.stopPropagation();trapOverlayFocus(e,picker);return}
      // A tile goes away with its popup. Use the real destination tab so
      // leaving Reading also records a focus target that still exists.
      if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&/^[1-6]$/.test(e.key)&&!e.code.startsWith('Numpad')){
        const tab=modes.querySelectorAll('[data-duet]')[Number(e.key)-1];
        if(!tab||tab.disabled)return;
        e.preventDefault();e.stopPropagation();
        dismiss(false);
        tab.focus({preventScroll:true});
        if(tab.dataset.duet!==mode)tab.click();
        return;
      }
      if(e.key==='/'&&grid.contains(e.target)&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
        e.preventDefault();e.stopPropagation();search.focus();return;
      }
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      e.stopPropagation();
      if(e.target===filter)return;
      if(e.target===search){
        if(e.key==='ArrowDown'||e.key==='Enter'){
          e.preventDefault();
          if(e.key==='Enter')grid.firstElementChild?.click();else grid.firstElementChild?.focus();
        }
        return;
      }
      const cells=[...grid.children],i=cells.indexOf(e.target);
      if(i<0)return;
      const at={ArrowRight:i+1,ArrowLeft:i-1,ArrowDown:i+3,ArrowUp:i-3,Home:0,End:cells.length-1}[e.key];
      if(at===undefined)return;
      e.preventDefault();
      if(at<0&&e.key==='ArrowUp')search.focus();
      else cells[Math.max(0,Math.min(at,cells.length-1))]?.focus();
    });
    // An outside press dismisses the menu before click. Consume that one
    // click on the active Stage tab without also invoking its return action.
    let stageDismiss=null;
    modes.addEventListener('pointerdown',e=>{
      stageDismiss=e.button===0&&mode==='stage'&&e.target.closest('[data-duet=stage]')&&
        (opened()||menu.matches('[data-kind=spaces]:popover-open'))?e.pointerId:null;
    },true);
    modes.addEventListener('click',e=>{
      const tab=e.target.closest('[data-duet=stage]');
      if(stageDismiss===null||stageDismiss!==e.pointerId||!tab||mode!=='stage')return;
      stageDismiss=null;
      e.stopPropagation();
      dismiss(false);
      if(menu.matches('[data-kind=spaces]:popover-open'))ListeningStudio.closeMenu();
      tab.focus({preventScroll:true});
    },true);
    // Keyboard traversal through Reading must remain on the strip. Normal
    // pointer and Alt+3 entry still put the cursor in the scrolling lyrics.
    modes.addEventListener('click',e=>{
      const tab=e.target.closest('[data-duet=lyrics]');
      if(e.detail||!tab||tab!==document.activeElement)return;
      requestAnimationFrame(()=>{
        if(body.dataset.playerShell==='lyrics'&&document.activeElement===by('lyricStageBody'))
          tab.focus({preventScroll:true});
      });
    });
    // An arrow on a menu button belongs to that menu. Do not let it
    // fall through to the player's volume or lyric scrolling shortcuts.
    function openWithArrow(e){
      if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
      if(e.key!=='ArrowDown'&&(e.key!=='ArrowUp'||e.currentTarget===modes))return;
      const target=e.currentTarget===spaces||button.hidden?spaces:e.currentTarget===backdrop?backdrop:button;
      e.preventDefault();e.stopPropagation();
      if(e.repeat||target.getAttribute('aria-expanded')==='true')return;
      if(target===spaces)spaces.click();else open(target);
    }
    for(const control of [modes,spaces,button,backdrop])control.addEventListener('keydown',openWithArrow);
  }
  function fitModes(){
    const tabs=document.getElementById('duetModes');
    const start=document.querySelector('#playerView .room-toolbar');
    const end=document.querySelector('#playerView .mode-header .header-actions');
    if(!start||!end||!tabs)return;
    const header=end.closest('.mode-header'),body=document.body;
    function offset(node,property,value) {
      const px=Math.round(value)+'px';
      if(node.style.getPropertyValue(property)!==px)node.style.setProperty(property,px);
    }
    // The room chooser and sound controls both change width by mode. Keep
    // equal space for them on each side so the current mode stays centred.
    const measure=()=>{
      if(document.body.dataset.view!=='player'||!end.offsetWidth)return;
      // Use unshifted positions. Measuring the already docked groups would
      // feed their own alignment into the next calculation and shrink the tabs.
      const left=start.offsetLeft+start.offsetWidth;
      const right=innerWidth-header.offsetLeft-end.offsetLeft;
      // Reserve a 6 px buffer on compact headers. At the minimum native
      // width this still leaves all six 40 px targets beside the scene arrows.
      const pad=innerWidth<900?6:11;
      const available=Math.floor(innerWidth-left-right-pad*2);
      const centered=innerWidth-2*Math.max(left,right)-pad*2;
      const count=Math.max(1,tabs.childElementCount);
      const icon=centered>=count*78+3*(count-1)+6;
      const width=centered>=count*40+16?centered:available;
      const slot=Math.floor((width-6-(icon?3:2)*(count-1))/count);
      tabs.toggleAttribute('data-icons',icon);
      tabs.toggleAttribute('data-tight',slot<34);
      if(slot>0&&tabs.style.getPropertyValue('--mode-slot')!==slot+'px')
        tabs.style.setProperty('--mode-slot',slot+'px');
      const edge=(innerWidth-tabs.offsetWidth)/2-pad;
      const shift=Math.max(left-edge,Math.min(0,edge-right));
      offset(tabs,'--mode-offset',shift);
      const menu=body.dataset.menuDock,tools=body.dataset.statusDock;
      offset(start,'--menu-x',Math.max(0,edge+shift-left)*(menu==='right'?1:menu==='center'?.5:0));
      offset(header,'--tools-x',Math.min(0,right-edge+shift)*(tools==='left'?1:tools==='center'?.5:0));
    };
    new MutationObserver(measure).observe(body,{attributes:true,attributeFilter:['data-menu-dock','data-status-dock']});
    const watch=new ResizeObserver(measure);
    for(const node of [start,end,document.documentElement])watch.observe(node);
    // ResizeObserver runs after layout and before the next paint. A second
    // measurement on each mode mutation forced the same work twice.
    measure();
  }
  function install(){
    modeNavigation();
    fitModes();
    const cover=document.getElementById('coverWrap'),body=document.body;
    if(!cover)return;
    const light=document.createElement('span');
    light.className='sleeve-light';
    light.setAttribute('aria-hidden','true');
    cover.append(light);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let frame=0,x=0,y=0;
    const available=()=>!document.hidden&&body.dataset.playerShell==='standard'&&
      body.dataset.view==='player'&&!body.matches('.comfort-motion,.reduced-motion,.panel-open,[data-motion-style=calm]')&&
      !reduced.matches;
    function off(){
      cancelAnimationFrame(frame);frame=0;
      light.removeAttribute('data-lit');
    }
    function draw(){
      frame=0;
      if(!available())return off();
      const box=cover.getBoundingClientRect();
      if(!box.width||!box.height)return off();
      const value=v=>Math.round(100*Math.min(1,Math.max(0,v)))+'%';
      light.style.setProperty('--touch-u',value((x-box.left)/box.width));
      light.style.setProperty('--touch-v',value((y-box.top)/box.height));
      light.toggleAttribute('data-lit',true);
    }
    cover.addEventListener('pointermove',event=>{
      if(event.buttons||!available())return off();
      x=event.clientX;y=event.clientY;
      if(!frame)frame=requestAnimationFrame(draw);
    },{passive:true});
    for(const event of ['pointerdown','pointerleave','pointercancel','lostpointercapture'])cover.addEventListener(event,off,{passive:true});
    window.addEventListener('blur',off);
    document.addEventListener('visibilitychange',off);
    reduced.addEventListener('change',off);
    new MutationObserver(()=>{if(!available())off()}).observe(body,{attributes:true,attributeFilter:['data-view','data-player-shell','class']});
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})();

/* Fast settings and local song actions. Popovers use the browser top layer. */
(() => {
  'use strict';
  const PIN_KEY = 'ripple-settings-pins', RECENT_KEY = 'ripple-settings-recent';
  let ready = false, panel, header, finder, search, results, finderButton, catalog = [];
  let pins = [], recent = [], resizeFrame = 0;
  const glyph = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';
  const shown = element => element?.matches(':popover-open');
  const button = (label, className) => { const node = document.createElement('button'); node.type = 'button'; node.className = className; node.textContent = label; return node; };
  const studioId='listening:#studioSettings',resumeKey='ripple-settings-resume';
  const pageKey=SettingsCatalog.taskId;
  const baseId=key=>key.split('|')[0];
  const studioPage=key=>key.split('|')[1];
  function canonical(raw){
    if(typeof raw!=='string')return '';
    const id=UiLayout.resolveDestination(baseId(raw)),name=studioPage(raw);
    return catalog.some(entry=>entry.id===id)?pageKey(id,name?.slice(0,24)):'';
  }
  const bounded=(raw,limit)=>[...new Set(Array.isArray(raw)?raw.map(canonical).filter(Boolean):[])].slice(0,limit);
  function read(key,fallback,limit){
    try{
      const raw=localStorage.getItem(key),ids=bounded(raw===null?fallback:JSON.parse(raw),limit);
      // Upgrade the legacy lone studio pin without discarding the user's other shortcuts.
      if(key===PIN_KEY){
        const old=localStorage.getItem('ripple-pinned-studio-page');
        if(old)return bounded(ids.map(id=>pageKey(id,old.slice(0,24))),limit);
      }
      return ids;
    }catch{return bounded(fallback,limit);}
  }
  function resolveEntry(key,available){
    const entry=available.find(item=>item.id===baseId(key));
    if(!entry)return;
    const page=studioPage(key);
    if(!page)return entry;
    // Incompatible tasks remain pinned while browsing another listening mode.
    if(!window.ListeningStudio?.ready||!ListeningStudio.sections().includes(page))return;
    return {...entry,studio:page,label:page};
  }
  function rememberExit(){
    if(window.ExperienceTools?.privateMode())return;
    try{
      if(panel.hasAttribute('data-directory')){localStorage.removeItem(resumeKey);return;}
      const id=panel.dataset.settingsCategory+':'+panel.dataset.settingsDestination;
      const page=window.SettingsPage?.studioSection;
      // Leaving private mode just before dismissal must not reveal the
      // editor that was opened in private browsing on the next launch.
      if(canonical(id)&&baseId(recent[0]||'')===id)localStorage.setItem(resumeKey,pageKey(id,page));
    }catch{}
  }
  function resume(origin){
    let entry;
    if(!window.ExperienceTools?.privateMode()){
      try{entry=resolveEntry(canonical(localStorage.getItem(resumeKey)),UiLayout.catalog());}catch{}
    }
    if(!entry||entry.page){UiLayout.openHome(origin);return;}
    panel.dataset.resuming='true';
    if(entry.studio){origin?.focus({preventScroll:true});ListeningStudio.openMenu(entry.studio,true,origin);}
    else UiLayout.openDestination(entry.id,{origin});
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); window.AdvancedListening?.saveSnapshot(); return true; }
    catch { toast('快捷设置未能保存，请释放存储空间后重试'); return false; }
  }
  function positionFinder() {
    const bounds=panel.getBoundingClientRect(),anchor=finderButton.getBoundingClientRect();
    const width=Math.min(484,bounds.width-28);
    SurfaceGeometry.place(finder,{...anchor.toJSON(),right:Math.min(bounds.right-14,panel.dataset.settingsRail==='left'?anchor.left+width:bounds.right-14)},{width});
  }
  function isPinned(id,studio){return pins.includes(pageKey(id,studio));}
  function togglePin(id,studio) {
    const key=pageKey(id,studio),exists=pins.includes(key);
    if(!exists&&pins.length>=8){toast('已固定 8 项，取消一项后可继续添加');return;}
    const next=exists?pins.filter(value=>value!==key):[...pins,key];
    if(!save(PIN_KEY,next))return;
    try{localStorage.removeItem('ripple-pinned-studio-page');}catch{}
    const offset=results.scrollTop;
    pins=next;
    window.SettingsPage?.syncMark();
    if(finder.parentElement!==panel&&!shown(finder))return;
    renderFinder();
    results.scrollTop=offset;
    const updated=[...results.querySelectorAll('.finder-pin')].find(node=>node.dataset.destination===id&&(node.dataset.studio||'')===(studio||''));
    (updated||search).focus({preventScroll:true});
  }
  function remember(id,studio) {
    if(window.ExperienceTools?.privateMode())return;
    if(id===studioId&&!studio)studio=window.SettingsPage?.studioSection;
    const key=pageKey(id,studio);
    if(recent[0]===key)return;
    const next=bounded([key,...recent],6);
    if(save(RECENT_KEY,next))recent=next;
  }
  const shortcutIcons={
    '.sound-lab-setting':'M3 10v4m4-8v12m5-15v18m5-13v8m4-6v4',
    '#soundFieldPage':'M8 8a6 6 0 0 0 0 8m8 0a6 6 0 0 0 0-8M5 5a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14M12 10v4',
    '#soundEffectsPage':'M8 17V6l12-3v11M8 10l12-3M8 17a3 3 0 1 1-3-3h3M20 14a3 3 0 1 1-3-3h3',
    '#blindOpen':'M6 3v18m12-18v18M2 8h8m4 8h8M4 12h4m8-1h4',
    '#audioFxSwitch':'M12 3v9M6 6a9 9 0 1 0 12 0',
    '.noise-setting':'M3 8q3-4 6 0t6 0 6 0M3 13q3-4 6 0t6 0 6 0M3 18q3-4 6 0t6 0 6 0',
    '#stageOutputSettings':'M3 4h18v13H3zM8 21h8M12 17v4M7 8h3v3H7z',
    '#spaceSettings':'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
    '#stageLibrary':'M3 5h18M7 5l2 5-4 3-2-8m14 0-2 5 4 3 2-8M5 13l4 7M19 13l-4 7M4 20h16',
    '.desktop-lyrics-setting':'M3 5h18v14H3zM7 11h10m-10 4h4m3 0h3',
    '#entryLayoutSettings':'M3 4h18v16H3zM3 9h18M10 9v11',
    '#nightVisualSettings':'M19 15a9 9 0 0 1-10-12 9 9 0 1 0 10 12ZM17 3v6m-3-3h6',
    '.preset-setting':'m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
    '.director-setting':'M3 6h12v12H3zM15 10l6-4v12l-6-4',
    '.personal-atmospheres-setting':'M5 4h14v17l-7-5-7 5z',
    '.experience-settings':'M9 17V6l10-2v10M9 17a3 3 0 1 1-3-3h3M19 14a3 3 0 1 1-3-3h3',
    '.themes':'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M7.5 12a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0',
    '.visual-basics-setting':'M2 12h5l3-8 4 16 3-8h5',
    '.atmosphere-setting':'M5 6h1m7-2h1m5 5h1M9 13h1m6 5h1M4 19h1M14 9h1',
    '.tune-setting':'M4 7h6m4 0h6M4 17h9m4 0h3M10 5v4h4V5zM13 15v4h4v-4z',
    '#chooseWallpaper':'M3 6h7l2 2h9v11H3zM12 11v5m-2.5-2.5h5',
    '.wallpaper-engine-setting':'M2 4h20v13H2zM7 21h10M12 17v4M10 8l5 3-5 3Z',
    '.privacy-shortcut-setting':'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2',
    '.storage-layout-setting':'M6 4h12l3 10v6H3v-6zM3 14h18M7 17h1',
    '.advanced-track-setting':'M12 3v12M7 10l5 5 5-5M3 16v4h18v-4',
    '.performance-card':'M3 18a10 10 0 1 1 18 0M12 15l5-6M5 14h1M12 6v2M7 9l1 1M18 14h1',
    '.integration-setting':'M3 4h18v13H3zM8 21h8M12 17v4',
    '.remote-control-setting':'M6 2h12v20H6zM11 18h2',
    '.backup-setting':'M4 8a9 9 0 1 1 0 8M4 3v5h5M12 8v5l3 2',
    '#listeningGuideSetting':'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1zM12 6v14',
    '.eq-setting':'M5 5v4m0 4v6m7-14v8m0 4v2m7-14v2m0 4v8M3 9h4v4H3zM10 13h4v4h-4zM17 7h4v4h-4z',
    '#listeningTools':'M7 4h10l-3-3m3 3-3 3M17 20H7l3 3m-3-3 3-3M4 7v10M20 7v10',
    '#studioSettings':'M4 19 10 4h1l6 15M6 14h9M17 6h5m-2.5 0v8',
    '.material-layout-setting':'M12 3a9 9 0 1 0 0 18c4 0 0-5 4-5h2c5 0 4-13-6-13zM7 10h.2M11 7h.2M16 9h.2M8 15h.2'
  };
  const quickOptions=PlaybackPreferences.rows;
  const studioFind=SettingsCatalog.studioSearch;
  const pvInputs={'舞台光照':'pvLamp','随词聚光':'pvFocus','字粒与微尘':'stageParticle','歌词字幅':'pvImpact','镜头幅度':'cameraStrength','镜头节奏':'cameraPace'};

  function studioMatch(query) {
    if (!window.ListeningStudio?.ready) return;
    const sections=ListeningStudio.sections();
    const lamp=Object.keys(pvInputs).find(name=>name.includes(query));
    const match=studioFind.find(([name,terms])=>sections.includes(name) &&
      (name.includes(query)||terms.split(' ').includes(query)||(name==='舞台镜头'&&lamp)));
    if(!match)return;
    const control=lamp&&match[0]==='舞台镜头'&&ListeningStudio.inspect().prefs.stageStyle==='pv'?pvInputs[lamp]:null;
    return {studio:match[0],control,label:control?lamp:match[0]};
  }
  function visit(entry, go) {
    const directory=finder.parentElement===panel;
    dismiss(false);
    if(entry.studio) {
      ListeningStudio.openMenu(entry.studio,true,directory?go:finderButton);
      if(entry.control)requestAnimationFrame(()=>{
        const input=document.getElementById('pv-control-'+entry.control);
        if (input?.getClientRects().length) {
          input.focus({preventScroll:true});
          input.scrollIntoView({block:'nearest'});
        }
      });
    } else UiLayout.openDestination(entry.id,{focusFrom:directory?go:finderButton,focus:entry.focus});
  }
  function group(title,host=results) {
    const box=document.createElement('section');
    box.className='finder-group';
    const label=document.createElement('h3');label.className='workflow-group';label.textContent=title;
    box.append(label);host.append(box);
    return box;
  }
  function addFinderGroup(title,entries,host=results) {
    if (!entries.length) return;
    const box=group(title,host),directory=finder.parentElement===panel;
    for(const entry of entries) {
      const row=document.createElement('div');row.className='finder-row';
      const go=button('', 'finder-go');go.dataset.destination=entry.id;
      if(entry.studio)go.dataset.studio=entry.studio;
      const main=document.createElement('strong');main.textContent=entry.label;
      const caption=document.createElement('small');
      caption.textContent=entry.studio?(entry.control?'舞台镜头 · 调整滑杆':'歌词与舞台 · 直接调整'):
        directory?entry.detail||entry.category:entry.category;
      if(directory) {
        const icon=shortcutIcon(entry);
        if(icon)go.append(icon);
      }
      go.append(main,caption);
      if(entry.unavailable){go.disabled=true;go.title='此模式下暂不可用，可取消固定';}
      else go.addEventListener('click',()=>visit(entry,go));
      const pinned=isPinned(entry.id,entry.studio);
      const pin=button('', 'finder-pin');pin.dataset.destination=entry.id;
      if(entry.studio)pin.dataset.studio=entry.studio;
      pin.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.9 6.4.8-4.7 4.6 1.2 6.4-5.7-3.1-5.7 3.1 1.2-6.4-4.7-4.6 6.4-.8Z"/></svg>';
      pin.title=(pinned?'取消固定':'固定到首页')+' · '+entry.label;
      pin.setAttribute('aria-label',(pinned?'取消收藏':'收藏')+entry.label);
      pin.setAttribute('aria-pressed',String(pinned));
      pin.addEventListener('click',()=>togglePin(entry.id,entry.studio));
      row.append(go);
      if(!entry.control)row.append(pin);
      else row.classList.add('finder-deep');
      box.append(row);
    }
  }
  function quickGroup(host,items) {
    const box=group('播放习惯',host);box.classList.add('desk-switches');
    for(const [id,key,title,subtitle] of items) {
      const node=button('', 'finder-switch');
      const label=document.createElement('strong');label.textContent=title;
      const hint=document.createElement('small');hint.textContent=subtitle;
      const knob=document.createElement('i');knob.setAttribute('aria-hidden','true');
      node.append(label,hint,knob);
      node.dataset.quickToggle=id;
      node.setAttribute('role','switch');
      const sync=()=>node.setAttribute('aria-checked',String(!!state[key]));
      sync();
      node.onclick=()=>PlaybackPreferences.set(key,!state[key]);
      box.append(node);
    }
  }
  let shelf='pinned';
  function swatch(b,value,title) {
    b.dataset.finishChoice=value;
    b.classList.add('finish-sample');
    const sample=document.createElement('span');sample.className='finish-study';
    sample.setAttribute('aria-hidden','true');
    sample.innerHTML='<i></i><i></i><i></i>';
    const name=document.createElement('span');name.textContent=title;
    b.replaceChildren(sample,name);
  }
  function topDestinations(){
    const group=document.createElement('section');
    group.className='listening-actions';
    group.setAttribute('aria-label','常用操作');
    const sections=window.ListeningStudio?.ready?ListeningStudio.sections():[];
    const lyric=sections.includes('歌词字体')?'歌词字体':sections[0];
    const active=window.ListeningStudio?.ready?ListeningStudio.quickRead():null;
    const scene=window.SceneRegistry?.byId.get(SceneRegistry.currentId());
    const stage=active&&window.StageCatalog?.find(active.style);
    const selection=active&&LYRIC_FONTS[active.font];
    const eq=EqualizerCore.presets[state.eqPreset]?.label||'自定义';
    const actions=[
      ['改歌词','listening.studio',selection?selection.label+' · '+active.size+'%':'字体与排布','type'],
      ['选舞台','listening.stages',stage?.label||'舞台与演出','stage'],
      ['换场景','visual.scenes',scene?.name||'动态场景','scene'],
      ['调声音','audio.goals',eq+' · 人声、低音与空间','sound']
    ];
    for(const [title,route,text,key] of actions){
      const item=SettingsCatalog.get(route);
      if(!item)continue;
      const b=button('','listen-action');
      b.dataset.direct=item.id;b.dataset.symbol=key;
      b.innerHTML='<i aria-hidden="true"></i><strong></strong><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
      b.querySelector('strong').textContent=title;
      b.querySelector('span').textContent=text;
      const art=b.firstChild;
      if(key==='type'){
        art.textContent='Aa';
        art.style.fontFamily=selection?.family||'var(--finish-serif)';
      }
      if(key==='scene'&&scene?.preview)art.style.backgroundImage='url('+JSON.stringify(scene.preview)+')';
      if(key==='stage'&&stage)art.style.backgroundImage='url("assets/stage-previews/'+stage.id+'.jpg")';
      if(key==='sound'){
        const bars=state.eqGains.map((v,i)=>{
          const x=8+i*5,y=22-Number(v)*.95-Math.sin(i*.85)*3;
          return '<path d="M'+x+' 8V36" opacity=".4"/><path d="M'+x+' '+(y-2)+'v4" stroke-width="3"/>';
        });
        art.innerHTML='<svg viewBox="0 0 62 44" fill="none" stroke="currentColor" stroke-linecap="round">'+bars.join('')+'</svg>';
      }
      b.onclick=()=>visit({...item,studio:item.id===studioId?lyric:undefined},b);
      group.append(b);
    }
    results.append(group);
    const daily=document.createElement('section');
    daily.className='desk-daily';
    const material=document.createElement('div');
    material.className='daily-material';material.setAttribute('role','group');
    material.setAttribute('aria-label','界面材质');
    const label=document.createElement('h3');label.textContent='界面材质';daily.append(label,material);
    for(const [id,name]of Object.entries(VisualControls.materials)){
      const b=button(name,'daily-choice');b.dataset.material=id;
      b.setAttribute('aria-pressed',String(VisualControls.read('material')===id));
      b.onclick=()=>VisualControls.set('material',id);material.append(b);
    }
    quickGroup(daily,quickOptions);
    results.append(daily);
  }
  function renderLanding(byIds) {
    topDestinations();
    const tools=document.createElement('section');
    tools.className='desk-shelf';
    const tabs=document.createElement('div');
    tabs.className='desk-view-tabs';
    tabs.setAttribute('role','group');tabs.setAttribute('aria-label','快捷入口');
    for(const [id,text] of [['pinned','已固定'],['recent','最近使用']]){
      const b=button(text,'desk-view');
      b.dataset.shelf=id;b.setAttribute('aria-pressed',String(shelf===id));
      b.onclick=()=>{
        const offset=results.scrollTop;
        shelf=id;renderFinder();
        results.scrollTop=offset;
        results.querySelector('[data-shelf="'+id+'"]').focus({preventScroll:true});
      };
      tabs.append(b);
    }
    tools.append(tabs);results.append(tools);
    const hidden=shelf==='recent'&&window.ExperienceTools?.privateMode();
    const items=hidden?[]:byIds(shelf==='recent'?recent:pins);
    if(shelf==='pinned'&&items.length<pins.length){
      const reveal=button('其他模式 '+(pins.length-items.length)+' 项','desk-hidden-tasks');
      reveal.onclick=()=>{
        reveal.remove();
        const hidden=pins.filter(key=>!items.some(item=>pageKey(item.id,item.studio)===key));
        const missing=hidden.map(key=>{const entry=catalog.find(item=>item.id===baseId(key));return {...entry,studio:studioPage(key),label:studioPage(key)||entry.label,unavailable:true};});
        addFinderGroup('请切到适用模式后打开',missing,tools);
      };
      tabs.append(reveal);
    }
    if(items.length)addFinderGroup(shelf==='recent'?'最近使用':'已固定',items,tools);
    else {
      const empty=document.createElement('p');empty.className='finder-placeholder';
      empty.textContent=hidden?'私密听歌期间不记录使用历史':shelf==='recent'?'打开过的设置会在这里显示':'点击设置标题旁的星标，将它固定到这里';
      tools.append(empty);
    }

  }
  function renderFinder() {
    results.replaceChildren();
    const directory=finder.parentElement===panel;
    const query=search.value.trim().toLocaleLowerCase();
    const available=UiLayout.catalog();
    const byIds=ids=>ids.map(id=>resolveEntry(id,available)).filter(Boolean);
    results.dataset.page=query?'search':directory?'home':'popup';
    if(query) {
      const terms=query.split(/\s+/);
      const exact=studioMatch(query.replace(/^(?:歌词舞台|舞台|歌词)\s+/,''));
      const matches=available.map(entry=>SettingsCatalog.locate(entry,query)).filter(entry=>{
        const text=[entry.label,entry.category,entry.keywords,entry.detail].join(' ').toLocaleLowerCase();
        return terms.every(term=>text.includes(term));
      }).sort((a,b)=>Number(b.label.includes(query))-Number(a.label.includes(query)));
      if(exact) {
        const entry=available.find(item=>item.selector==='#studioSettings');
        if(entry){
          if(matches.includes(entry))matches.splice(matches.indexOf(entry),1);
          matches.unshift({...entry,...exact});
        }
      }
      const switches=quickOptions.filter(([, ,label,description])=>terms.every(term=>(label+description).includes(term)));
      if(switches.length)quickGroup(results,switches);
      addFinderGroup('找到 '+matches.length+' 个设置',matches);
      if(!matches.length&&!switches.length) {
        const empty=document.createElement('p');empty.className='workflow-empty';
        empty.textContent='没有找到设置，试试“歌词”“EQ”或“缓存”';results.append(empty);
      }
    } else if(directory)renderLanding(byIds);
    else {
      addFinderGroup('已固定',byIds(pins));
      const recentItems=window.ExperienceTools?.privateMode()?[]:byIds(recent.filter(id=>!pins.includes(id)));
      addFinderGroup('最近使用',recentItems);
      for(const tab of NavCore.tabs)addFinderGroup(NavCore.groups[tab],available.filter(item=>item.tab===tab&&!pins.includes(item.id)&&!recentItems.includes(item)));
    }
    finder.querySelector('.finder-hint').textContent='已固定 '+pins.length+'/8　 ·　↑↓ 选择　 ·　Enter 打开　 ·　Esc 返回';
  }
  // Only move the search field when crossing a layout breakpoint. A user's
  // active query and selection survive a live resize and the way back home.
  function placeSearch(){
    const rail=document.getElementById('railSearch');
    if(!finder||!rail)return;
    const left=panel.dataset.settingsRail==='left',home=finder.parentElement===panel;
    const actions=header.querySelector('.panel-title-actions');
    const target=left?rail:home?actions.parentElement:actions;
    const node=home?search.parentElement:finderButton;
    if(node.parentElement===target)return;
    const before=left?null:home?actions:document.getElementById('closePanel');
    if(target.moveBefore&&target.isConnected&&node.isConnected)target.moveBefore(node,before);
    else {
      const focus=node.contains(document.activeElement)?document.activeElement:null;
      target.insertBefore(node,before);
      focus?.focus({preventScroll:true});
    }
    if(shown(finder))positionFinder();
  }
  function openFinder() {
    if (finder.parentElement===panel) { search.focus({preventScroll:true}); search.select(); return; }
    search.value = ''; renderFinder(); finder.showPopover(); positionFinder(); finderButton.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => search.focus({ preventScroll: true }));
  }
  // The directory and the in-task search borrow the exact same picker.
  function showDirectory(saved) {
    dismiss(false);
    finder.removeAttribute('popover');
    finder.classList.remove('workflow-popover');
    finder.setAttribute('role','region');
    for (const prop of ['top','left','width','max-height']) finder.style.removeProperty(prop);
    header.after(finder);
    search.parentElement.prepend(finderButton);
    finderButton.removeAttribute('aria-haspopup');
    finderButton.setAttribute('aria-label','聚焦设置搜索');
    const line=search.parentElement;
    placeSearch();
    line.addEventListener('keydown',finderKey);
    shelf=saved?.shelf||'pinned';
    search.value = saved?.query || '';
    renderFinder();
    results.scrollTop = saved?.top || 0;
    const row = [...results.querySelectorAll('.finder-go')].find(node=>node.dataset.destination===saved?.target&&node.dataset.studio===saved?.studio);
    const direct=[...results.querySelectorAll('[data-direct]')].find(node=>node.dataset.direct===saved?.direct);
    (row || direct || search).focus({preventScroll:true});
  }
  function directoryState(target=document.activeElement) {
    return {query:search.value,top:results.scrollTop,target:target?.dataset.destination,
      studio:target?.dataset.studio,direct:target?.dataset.direct,shelf};
  }
  function leaveDirectory(target) {
    if(finder.parentElement!==panel) return null;
    const snapshot=directoryState(target);
    const line=search.parentElement;
    line.removeEventListener('keydown',finderKey);
    finder.prepend(line);
    finder.setAttribute('popover','auto');
    finder.classList.add('workflow-popover');
    finder.setAttribute('role','dialog');
    finderButton.setAttribute('aria-haspopup','dialog');
    finderButton.setAttribute('aria-label',finderButton.title);
    header.append(finder);
    placeSearch();
    return snapshot;
  }
  function dismiss(restoreFocus = true) {
    if (shown(finder)) { finder.hidePopover(); if (restoreFocus) finderButton.focus({ preventScroll: true }); }
    SongMenu.dismiss(restoreFocus);
  }
  function focusChoice(node) {
    if(!node)return;
    node.focus({preventScroll:true});
    const item=node.getBoundingClientRect(),bounds=results.getBoundingClientRect();
    const margin=5;
    if(item.top<bounds.top+margin)results.scrollTop-=bounds.top+margin-item.top;
    else if(item.bottom>bounds.bottom-margin)results.scrollTop+=item.bottom-bounds.bottom+margin;
  }
  function finderKey(event) {
    if(event.isComposing||event.keyCode===229||event.altKey||event.ctrlKey||event.metaKey)return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation();
      if (finder.parentElement!==panel) dismiss();
      else if (search.value) { search.value=''; renderFinder(); results.scrollTop=0;search.focus(); }
      else UiLayout.back();
      return;
    }
    const target=event.target;
    // Left/right moves within one group. Only activation changes the material.
    const group=target.closest('.daily-material,.desk-view-tabs');
    if(group&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){
      const choices=[...group.querySelectorAll('button:enabled')];
      const index=choices.indexOf(target);
      if(index<0)return;
      event.preventDefault();event.stopPropagation();
      focusChoice(choices[(index+(event.key==='ArrowRight'?1:-1)+choices.length)%choices.length]);
      return;
    }
    if(!['Tab','Enter','ArrowDown','ArrowUp'].includes(event.key))return;
    const rows=[...results.querySelectorAll('.listen-action,.daily-choice[aria-pressed=true],.finder-switch,.desk-view[aria-pressed=true],.desk-hidden-tasks,.finder-go:enabled')];
    if(target===search&&event.key==='Tab'&&!event.shiftKey&&rows.length){
      event.preventDefault();event.stopPropagation();focusChoice(rows[0]);return;
    }
    if((event.key==='ArrowDown'||event.key==='ArrowUp')&&rows.length){
      event.preventDefault();event.stopPropagation();
      const origin=target.matches('.finder-pin')?target.closest('.finder-row').querySelector('.finder-go'):
        target.matches('.daily-choice,.desk-view')?group.querySelector('[aria-pressed=true]'):target;
      const index=rows.indexOf(origin),step=event.key==='ArrowDown'?1:-1;
      const next=index<0?(step>0?0:rows.length-1):(index+step+rows.length)%rows.length;
      focusChoice(rows[next]);
    }else if(event.key==='Enter'){
      const action=target===search?(search.value.trim()?rows[0]:null):target.closest('button');
      if(action&&!action.disabled){event.preventDefault();event.stopPropagation();action.click();}
    }
  }
  function shortcutIcon(entry) {
    const icon=header.querySelector('[data-panel-tab="'+entry.tab+'"] svg')?.cloneNode(true);
    const path=shortcutIcons[entry.selector];
    if(path)icon?.querySelector('path')?.setAttribute('d',path);
    return icon;
  }
  function install(settingsPanel, settingsHeader) {
    if (ready) return; ready = true; panel = settingsPanel; header = settingsHeader; catalog = UiLayout.catalog({all:true});
    for(const b of panel.querySelectorAll('#finishSwitch [data-skin]'))swatch(b,b.dataset.skin,b.textContent);
    pins = read(PIN_KEY, ['audio:.eq-setting','interface:#listeningTools','visual:.scenes'],8); recent = read(RECENT_KEY,[],6);
    finderButton = button('', 'icon-button settings-search-toggle'); finderButton.id='settingsSearchToggle'; finderButton.innerHTML=glyph; finderButton.title='查找与收藏设置'; finderButton.setAttribute('aria-label',finderButton.title); finderButton.setAttribute('aria-haspopup','dialog'); finderButton.setAttribute('aria-controls','settingsFinder'); finderButton.setAttribute('aria-expanded','false'); header.querySelector('.panel-title-actions').insertBefore(finderButton,document.getElementById('closePanel'));
    finder = document.createElement('div'); finder.id='settingsFinder'; finder.className='workflow-popover settings-finder'; finder.setAttribute('popover','auto'); finder.setAttribute('role','dialog'); finder.setAttribute('aria-label','查找与收藏设置');
    finder.innerHTML='<div class="finder-search" role="search"><span aria-hidden="true">'+glyph+'</span><input type="search" maxlength="80" placeholder="搜索设置" aria-label="查找设置" aria-controls="settingsSearchResults" autocomplete="off" id="settingsSearch" /></div><div class="finder-results" id="settingsSearchResults"></div><p class="finder-hint"></p>';
    header.append(finder); search=finder.querySelector('input'); results=finder.querySelector('.finder-results'); finderButton.addEventListener('click',()=>shown(finder)?dismiss():openFinder()); search.addEventListener('input',()=>{renderFinder();results.scrollTop=0;}); finder.addEventListener('keydown',finderKey); finder.addEventListener('toggle',()=>finderButton.setAttribute('aria-expanded',String(shown(finder))));
    window.addEventListener('resize',()=>{if(resizeFrame)return;resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;if(shown(finder))positionFinder();});});
  }
  window.UiWorkflow = { install, shortcutIcon, placeSearch, remember, isPinned, rememberExit, resume, dismiss, showDirectory, leaveDirectory, pinTask:togglePin, categoryChanged:()=>{if(shown(finder))dismiss(false);}, menuOpen:()=>shown(finder)||SongMenu.visible(), inspect:()=>({pins:pins.map(baseId),recent:recent.map(baseId),pinnedTasks:[...pins],catalog:catalog.length,finderOpen:shown(finder),songMenuOpen:SongMenu.visible()}) };
})();

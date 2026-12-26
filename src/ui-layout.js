/* Settings navigation shares the existing controls and persistence. */
(() => {
  'use strict';
  let panel, header, home, currentTab = 'visual', targets = [], scrollFrame = 0, destinationFrame = 0, travelFrame = 0;
  let remembered, directory, requestedSection;
  // Only links inside the editor add a return step. Switching categories
  // replaces the page. A route stack lives only for this sheet's lifetime.
  let trail=[];
  const inPrivate=()=>!!window.ExperienceTools?.privateMode();
  try { remembered=JSON.parse(localStorage.getItem('ripple-settings-sections'))||{}; } catch { remembered={}; }
  const definitions=SettingsCatalog.sections;
  if (!remembered || typeof remembered !== 'object' || Array.isArray(remembered)) remembered = {};
  for (const [tab, selector] of Object.entries({...remembered})) {
    const canonical=NavCore.destination(tab+':'+selector).split(':')[0];
    if (canonical!==tab && !remembered[canonical]) remembered[canonical]=selector;
  }
  const sectionFor = selector => {
    const element = panel.querySelector(selector);
    if (!element || selector==='.narrative-settings'&&element.hidden) return null;
    let node = element;
    while (node.parentElement && node.parentElement !== panel) node = node.parentElement;
    return node.parentElement === panel ? node : null;
  };
  function activateSection(node){
    let section=node;while(section?.parentElement&&section.parentElement!==panel)section=section.parentElement;
    if(!section||section.parentElement!==panel||!section.dataset.panelSection)return;
    panel.querySelectorAll(':scope > [data-panel-section]').forEach(n=>n.classList.toggle('settings-pane-hidden',n.dataset.panelSection===currentTab&&n!==section));
    if(section.tagName==='DETAILS')section.open=true;
    if(panel.classList.contains('open'))section.scrollTop=0;
    const active=targets.find(t=>t.node===section);
    panel.dataset.sectionLabel=active?.label||'';
    panel.dataset.settingsDestination=active?.selector||'';
    if (panel.classList.contains('open') && !panel.hasAttribute('data-directory')) syncTask();
    if(active&&!inPrivate()&&remembered[currentTab]!==active.selector){
      remembered[currentTab]=active.selector;
      localStorage.setItem('ripple-settings-sections',JSON.stringify(remembered));
    }
    window.ListeningStudio?.syncNavigation();
  }
  function group(title, className, tab, selectors) {
    const nodes = [...new Set(selectors.map(sectionFor).filter(Boolean))];
    if (!nodes.length) return;
    const details = document.createElement('details');
    details.className = `setting settings-detail ${className}`;
    details.dataset.panelSection = tab;
    const summary = document.createElement('summary'); summary.textContent = title;
    details.append(summary); nodes[0].before(details);
    for (const node of nodes) { node.classList.remove('panel-section-hidden'); node.removeAttribute('data-panel-section'); details.append(node); }
  }
  function updateScroll() {
    scrollFrame = 0;
    home.disabled = (SettingsPage.scrollArea()?.scrollTop||0) < 24;
  }
  function measureHeader([entry]) {
    // Read the observer's final layout. An eager read here used to force a
    // second layout of the hidden settings subtree before every opening.
    const height=entry.borderBoxSize?.[0]?.blockSize??header.offsetHeight;
    if(!height)return;
    const offset=Math.ceil(height)+12+'px';
    if(panel.style.getPropertyValue('--ui-settings-offset')!==offset)panel.style.setProperty('--ui-settings-offset',offset);
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll);
  }
  function tabChanged(tab) {
    if (!panel) return;
    cancelNavigation();
    currentTab = NavCore.tab(tab); targets = [];
    for (const [label, selector] of definitions[currentTab]) {
      const node = sectionFor(selector); if (!node) continue;
      targets.push({node,label,selector});
    }
    panel.dataset.settingsCategory = currentTab;
    const target=targets.find(item=>item.selector===requestedSection)||
      targets.find(item=>item.selector===remembered[currentTab])||targets[0];
    if(target)activateSection(target.node);
    window.UiWorkflow?.categoryChanged();
    if(panel.classList.contains('open')&&!scrollFrame)scrollFrame=requestAnimationFrame(updateScroll);
  }
  function refreshTargets() {
    // The scenic controls mount on first use and disappear again when leaving
    // a scenic lyric stage. Reopening the same tab must update its jump list.
    if(currentTab!=='visual') return;
    const scenic='.narrative-settings';
    if(!!sectionFor(scenic)!==targets.some(entry=>entry.selector===scenic)) tabChanged(currentTab);
  }
  function reveal(nodeOrSelector, { focus = false, selected = false } = {}) {
    if (!panel) return;
    const node = typeof nodeOrSelector === 'string' ? panel.querySelector(nodeOrSelector) : nodeOrSelector;
    if (!node) return;
    if(selected)syncTask();
    else activateSection(node);
    for (let ancestor = node; ancestor && ancestor !== panel; ancestor = ancestor.parentElement) {
      if (ancestor.tagName === 'DETAILS') ancestor.open = true;
    }
    const scroller=SettingsPage.scrollArea();
    const offset=node===scroller?0:scroller.scrollTop+node.getBoundingClientRect().top-scroller.getBoundingClientRect().top-12;
    if(node===scroller){stopTravel();scroller.scrollTop=0;}
    else travelTo(Math.max(0,offset));
    if (focus) node.querySelector('button,input,select,summary')?.focus({ preventScroll: true });
    updateScroll();
    if(node.id==='studioSettings')window.NavUI?.ensureStudio();
  }
  function stopTravel() { cancelAnimationFrame(travelFrame); travelFrame = 0; }
  function travelTo(value) {
    stopTravel();
    const owner=SettingsPage.scrollArea();
    const start=owner.scrollTop,target=Math.min(value,owner.scrollHeight-owner.clientHeight);
    if (!motionAllowed() || document.hidden || Math.abs(target - start) < 2) { owner.scrollTop = target; updateScroll(); return; }
    const born = performance.now(), duration = UiMotion.timing('menu');
    const tick = now => {
      travelFrame = 0;
      if (!panel.classList.contains('open') || !motionAllowed() || document.hidden) { owner.scrollTop = target; return; }
      const progress = Math.min(1, (now - born) / duration);
      owner.scrollTop = start + (target - start) * (1 - Math.pow(1 - progress, 3));
      if (progress < 1) travelFrame = requestAnimationFrame(tick); else updateScroll();
    };
    travelFrame = requestAnimationFrame(tick);
  }
  function install(settingsPanel) {
    if (panel) return;
    panel = settingsPanel;
    const library = document.createElement('section');
    library.id = 'stageLibrary';
    library.className = 'setting';
    library.dataset.panelSection = 'listening';
    library.setAttribute('aria-label', '舞台库');
    panel.append(library);
    // Recommended combinations and individual themes are separate destinations.
    const themes = panel.querySelector('.themes'), firstLabel = themes?.querySelector(':scope > label');
    const presets = firstLabel?.nextElementSibling;
    if (presets?.querySelector('[data-ambient-preset]')) {
      const section = document.createElement('div'); section.className = 'setting preset-setting'; section.dataset.panelSection = 'visual';
      themes.before(section); section.append(firstLabel, presets);
    }
    group('音乐与光影联动', 'visual-basics-setting', 'visual', ['#musicGlow', '#intensity', '#response', '#glow', '#density', '#hue']);
    const appearance=themes?.querySelector('.appearance-setting');
    if(appearance){appearance.classList.add('setting');themes.before(appearance);}
    group('外观与动效', 'material-layout-setting', 'visual', ['#materialSwitch', '#materialLevelSwitch', '#matStrength', '.appearance-setting', '#finishSwitch', '#motionStyleSwitch', '#spatialDepth']);
    group('通用字形与基础缩放', 'lyric-layout-setting', 'listening', ['.lyric-font-setting', '#lyricScaleImmersive', '#lyricScaleLite']);
    if(!panel.querySelector('#studioSettings')){const placeholder=document.createElement('section');placeholder.id='studioSettings';placeholder.dataset.panelSection='listening';panel.append(placeholder);}
    const lyricLayout=panel.querySelector('.lyric-layout-setting');
    if(lyricLayout){delete lyricLayout.dataset.panelSection;lyricLayout.classList.add('studio-inline-settings');lyricLayout.hidden=true;panel.querySelector('#studioSettings').append(lyricLayout);}
    for(const [category,entries]of Object.entries(definitions))for(const [,selector]of entries){const node=sectionFor(selector);if(node)node.dataset.panelSection=category;}
    for(const node of panel.querySelectorAll(':scope > [data-panel-section]'))node.dataset.panelSection=NavCore.tab(node.dataset.panelSection);
    // Reorder complete sections, keeping all existing nodes and event owners.
    const ordered = [];
    for (const destinations of Object.values(definitions)) for (const [, selector] of destinations) {
      const node = sectionFor(selector); if (node && !ordered.includes(node)) ordered.push(node);
    }
    for (const node of ordered) panel.append(node);
    const autosave = panel.querySelector('.autosave'); if (autosave) panel.append(autosave);
    header = document.createElement('div'); header.className = 'panel-navigation';
    panel.prepend(header);
    header.append(panel.querySelector('.panel-title'), panel.querySelector('#panelTabs'));
    const actions = document.createElement('div'); actions.className = 'panel-title-actions';
    home = document.createElement('button'); home.type = 'button'; home.className = 'icon-button settings-home';
    home.innerHTML='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14M12 21V8m-6 6 6-6 6 6"/></svg>'; home.title = '回到本页顶部'; home.setAttribute('aria-label', home.title);
    home.addEventListener('click', () => {
      travelTo(0);
      const target=header.querySelector('#settingsSteps [aria-current]')||header.querySelector('#settingsHomeLink');
      target?.focus({preventScroll:true});
    });
    actions.append(home, panel.querySelector('#closePanel')); header.querySelector('.panel-title').append(actions);
    new ResizeObserver(measureHeader).observe(header,{box:'border-box'});
    panel.addEventListener('scroll', () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll); }, { passive: true,capture:true });
    for (const event of ['wheel', 'touchstart', 'pointerdown']) panel.addEventListener(event, stopTravel, { passive: true });
    panel.addEventListener('keydown', event => { if (['PageUp','PageDown','Home','End','ArrowUp','ArrowDown'].includes(event.key)) stopTravel(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopTravel(); });
    panel.addEventListener('toggle', () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll); }, true);
    document.querySelectorAll('[data-popover-close]').forEach(button => button.addEventListener('click', event => {
      event.stopPropagation();
      const target = document.getElementById(button.dataset.popoverClose);
      if (target) target.hidden = true;
      document.getElementById(button.dataset.returnFocus)?.focus({ preventScroll: true });
    }));
    window.UiWorkflow?.install(panel, header);
    SettingsQuick.install(panel);
    SettingsPage.install(panel,header);
    window.UiTransportMenus?.install();
  }
  const categories = NavCore.groups;
  function catalog({all=false}={}){
    return SettingsCatalog.available(all?null:sectionFor);
  }
  const resolveDestination=SettingsCatalog.resolve;
  let releaseLibrary;
  function releaseStage() {
    releaseLibrary?.();
    releaseLibrary = null;
  }
  function leavePanel() {
    if(panel.classList.contains('open')&&(directory||panel.hasAttribute('data-directory')||panel.dataset.resuming))window.UiWorkflow?.rememberExit();
    delete panel.dataset.resuming;
    delete panel.dataset.returning;
    trail=[];
    releaseStage();
    leaveDirectory();
    directory=null;
    SettingsPage.close();
  }
  function syncTask() {
    const active = panel.dataset.settingsDestination;
    if (active !== '#stageLibrary') releaseStage();
    else if (!releaseLibrary && window.StageBrowser?.mount) {
      const host = panel.querySelector('#stageLibrary');
      releaseLibrary = StageBrowser.mount(host) || (() => host.replaceChildren());
    }
    if (active === '.eq-setting') SettingsQuick.syncDevice();
    SettingsPage.show(active);
  }
  function resumePanel() {
    syncTask();
    window.NavUI?.ensureStudio();
  }
  function openSound(entry, origin, source) {
    if(!panel.classList.contains('open')){
      void SoundLab.open({page:entry.page,onReturn(){
        if(origin?.isConnected&&origin.getClientRects().length)origin.focus({preventScroll:true});
      }});
      return;
    }
    // Keep the real editor, scroll owner, preview and quick route in place.
    // Native modal focus blocks background controls until the lab returns.
    const area=SettingsPage.scrollArea(),offset=area.scrollTop;
    const step=source?.dataset.step;
    const target=source||document.activeElement;
    void SoundLab.open({page:entry.page,returnLabel:'返回设置',workspace:true,onReturn(){
      if(!panel.classList.contains('open'))return;
      const fallback=header.querySelector('#settingsSteps [aria-current]')||header.querySelector('#settingsHomeLink');
      const button=step?[...header.querySelectorAll('[data-step]')].find(n=>n.dataset.step===step):target;
      const control=button?.isConnected&&button.getClientRects().length&&!button.disabled?button:fallback;
      if(area.isConnected)area.scrollTop=offset;
      control?.focus({preventScroll:true});
    }});
  }
  function openDestination(id, {origin = document.activeElement, focus, focusFrom, scroll, remember = true, returning = false} = {}) {
    const destination = resolveDestination(id);
    const entry = catalog().find(item => item.id === destination);
    if (!entry) return false;
    UiMotion.stopWorkspace();
    cancelNavigation();
    if (entry.page) {
      openSound(entry, origin, focusFrom || origin);
      if (remember) window.UiWorkflow?.remember(entry.id);
      return true;
    }
    if(returning)panel.dataset.returning='';
    else delete panel.dataset.returning;
    if(remember&&panel.classList.contains('open')&&!panel.hasAttribute('data-directory')){
      const sheet=SettingsPage.scrollArea();
      const previous=resolveDestination(currentTab+':'+panel.dataset.settingsDestination);
      if(previous&&previous!==destination&&focusFrom&&sheet!==panel&&sheet?.contains(focusFrom)){
        trail.push({id:previous,focus:focusFrom,scroll:sheet.scrollTop});
      }else if(previous!==destination)trail=[];
    }
    leaveDirectory(focusFrom || origin);
    if (entry.selector === '#studioSettings' && /:(#captionSettings|\.lyric-layout-setting)$/.test(id) && ListeningStudio.ready) {
      ListeningStudio.openMenu('歌词排布',true);
      return true;
    }
    requestedSection = entry.selector;
    try { openPanel(entry.tab,{origin,destination}); }
    finally { requestedSection = null; }
    destinationFrame = requestAnimationFrame(() => {
      destinationFrame = 0;
      if (currentTab !== entry.tab || !panel.classList.contains('open')) return;
      const section = sectionFor(entry.selector);
      if (!section) return;
      const target = typeof focus === 'string' ? section.querySelector(focus) : focus;
      const field=entry.key==='visual.entry'&&section.contains(target)?target.closest('.personal-field,label'):null;
      // A tab change has already selected the right group. Hydrate it once,
      // without tearing down its title, buttons or focus after first paint.
      const selected=panel.dataset.settingsDestination===entry.selector&&
        !section.matches('.settings-pane-hidden,.panel-section-hidden');
      reveal(field||section,{selected});
      const control = target?.isConnected && target.getClientRects().length ? target :
        section.querySelector('#eqPresets .active, #sceneSearch, #materialSwitch [aria-pressed="true"], [data-menu-key][aria-pressed="true"]') ||
        [...section.querySelectorAll('button:enabled,input:enabled,select:enabled,summary')].find(el=>el.getClientRects().length);
      if (Number.isFinite(scroll)) { stopTravel(); SettingsPage.scrollArea().scrollTop = scroll; }
      const fallback=header.querySelector('#settingsSteps [aria-current]')||header.querySelector('#settingsBack');
      (control?.getClientRects().length?control:fallback)?.focus({preventScroll:true});
      if (remember) window.UiWorkflow?.remember(entry.id);
    });
    return true;
  }
  function leaveDirectory(source) {
    if (!panel.hasAttribute('data-directory')) return;
    directory=UiWorkflow.leaveDirectory(source);
    panel.removeAttribute('data-directory');
    markCategory(currentTab);
    header.querySelector('#settingsHomeLink').removeAttribute('aria-current');
    header.querySelector('#panelSectionTitle').textContent=categories[currentTab];
  }
  function markCategory(tab) {
    for(const button of header.querySelectorAll('[data-panel-tab]')) {
      const value=button.dataset.panelTab;
      button.classList.toggle('active',value===tab);
      button.setAttribute('aria-selected',String(value===tab));
      button.tabIndex=value===(tab||NavCore.tabs[0])?0:-1;
    }
  }
  // Category clicks open one useful editor straight away. They never open a
  // second portal or select a previously visited destructive operation.
  const firstTask={
    audio:'.listening-goals',listening:'#studioSettings',visual:'.material-layout-setting',
    playback:'.advanced-audio-setting',account:'.account-card',tools:'.toggles-setting'
  };
  function selectTab(tab) {
    if(!panel.classList.contains('open'))return;
    const button=header.querySelector('[data-panel-tab="'+tab+'"]');
    if(tab==='listening'&&window.ListeningStudio?.ready){
      const labels=ListeningStudio.sections();
      const section=['歌词排布','场景歌词','歌词字体','舞台镜头'].find(label=>labels.includes(label));
      ListeningStudio.openMenu(section,true,button);
    }else openDestination(tab+':'+firstTask[tab],{focusFrom:button});
    // Keep arrow-key traversal in the rail after async section hydration.
    requestAnimationFrame(()=>{
      if(panel.dataset.settingsRail==='left'&&state.panelTab===tab&&!panel.hasAttribute('data-directory')){
        button?.focus({preventScroll:true});
        SettingsPage.alignRoute();
      }
    });
  }
  function openHome(origin,saved) {
    UiMotion.stopWorkspace();
    cancelNavigation();
    releaseStage();
    if (window.ListeningStudio?.ready && ListeningStudio.inspect().menuOpen) ListeningStudio.closeMenu(true);
    panel.setAttribute('data-directory','');
    delete panel.dataset.returning;
    directory=null;trail=[];
    if(!panel.classList.contains('open'))openPanel(state.panelTab,{origin,destination:'directory'});
    header.querySelector('#settingsHomeLink').setAttribute('aria-current','page');
    markCategory();
    header.querySelector('#panelSectionTitle').textContent='常用设置';
    panel.scrollTop=0;
    SettingsPage.show('');
    UiWorkflow.showDirectory(saved);
    if(!scrollFrame)scrollFrame=requestAnimationFrame(updateScroll);
  }
  function back({button=false}={}) {
    if (SettingsQuick.dismiss(true)) return true;
    if (!panel.classList.contains('open')) return false;
    if(panel.dataset.settingsDestination==='#stageLibrary'&&StageBrowser.back(document.getElementById('stageLibrary')))return true;
    while(trail.length){
      const step=trail.pop();
      if(openDestination(step.id,{focus:step.focus,scroll:step.scroll,remember:false,returning:true}))return true;
    }
    if(EditSession.pending){
      const saved=EditSession.take();
      if(saved.kind!=='eq'&&state.activeView==='player'){
        UiMotion.transferWorkspace(document.getElementById('playerTuning'),panel,false,()=>{
          closePanel(false);
          PlayerTuning.resume(saved);
        });
      }else{
        closePanel();
        if(state.activeView==='player')SettingsQuick.resume(saved);
      }
      return true;
    }
    if(directory||button&&!panel.hasAttribute('data-directory')){
      openHome(panelReturnFocus,directory);return true;
    }
    closePanel();
    return true;
  }
  function cancelNavigation() { cancelAnimationFrame(destinationFrame); destinationFrame = 0; stopTravel(); }
  window.UiLayout = { install, tabChanged, refreshTargets, selectTab, reveal, catalog, resolveDestination, openDestination, openHome, back, leavePanel, resumePanel,
    openQuick: (...args) => SettingsQuick.open(...args), toggleStageQuick: () => SettingsQuick.toggleStage(),
    cancelNavigation, inspect: () => ({ category: currentTab, destinations: targets.map(target => target.label), headerHeight: header?.offsetHeight || 0, traveling: !!travelFrame }) };
})();

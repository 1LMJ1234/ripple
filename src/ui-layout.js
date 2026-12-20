/* Settings navigation shares the existing controls and persistence. */
(() => {
  'use strict';
  let panel, header, navigation, home, sectionMenu,sectionLabel,currentTab = 'visual', targets = [], scrollFrame = 0, destinationFrame = 0, travelFrame = 0;
  let remembered;
  try { remembered=JSON.parse(localStorage.getItem('ripple-settings-sections'))||{}; } catch { remembered={}; }
  const definitions = {
    audio: [['声音实验室','.sound-lab-setting'],['连续播放','.advanced-audio-setting'],['音效','#audioFxSwitch'],['均衡器','.eq-setting'],['白噪音','.noise-setting'],['听歌工具','#listeningTools']],
    visual: [['推荐方案','.preset-setting'],['场景浏览','.scenes'],['智能场景导演','.director-setting'],['场景灯色','.themes'],['当前场景','.narrative-settings'],['环境粒子','.atmosphere-setting'],['外观与材质','.material-layout-setting'],['进场与布局','#entryLayoutSettings'],['我的氛围','.personal-atmospheres-setting'],['自选壁纸','#chooseWallpaper'],['壁纸项目','.wallpaper-engine-setting'],['基础响应','.visual-basics-setting'],['效果微调','.tune-setting']],
    listening: [['排布与演出','#studioSettings'],['空间与交互','#spaceSettings']],
    tools: [['系统集成','.integration-setting'],['手机遥控','.remote-control-setting'],['桌面歌词','.desktop-lyrics-setting'],['使用介绍','#listeningGuideSetting'],['体验开关','.toggles-setting'],['存储','.storage-layout-setting'],['备份','.backup-setting'],['性能','.performance-card'],['匹配离线','.advanced-track-setting'],['单曲隐私','.experience-settings']],
    account: [['平台账号','.account-card'],['私密听歌','.privacy-shortcut-setting']]
  };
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
    panel.scrollTop=0;
    for(const t of targets){
      const active=t.node===section;
      t.button.classList.toggle('active',active);
      t.button.setAttribute('aria-pressed',String(active));
      if(active)t.button.setAttribute('aria-current','location');
      else t.button.removeAttribute('aria-current');
    }
    const active=targets.find(t=>t.node===section);
    panel.dataset.sectionLabel=active?.button.textContent||'';
    panel.dataset.settingsDestination=active?.selector||'';
    if(active&&remembered[currentTab]!==active.selector){
      remembered[currentTab]=active.selector;
      localStorage.setItem('ripple-settings-sections',JSON.stringify(remembered));
    }
    if(sectionLabel)sectionLabel.textContent=panel.dataset.sectionLabel||'选择设置项目';
    closeSectionMenu();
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
    home.disabled = panel.scrollTop < 24;
  }
  function closeSectionMenu(returnFocus=false) {
    if(!sectionMenu)return;
    navigation.hidePopover();
    sectionMenu.open=false;
    if(returnFocus)sectionLabel.focus({preventScroll:true});
  }
  function measureHeader() {
    if (!panel || !header) return;
    panel.style.setProperty('--ui-settings-offset', `${Math.ceil(header.getBoundingClientRect().height) + 12}px`);
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll);
  }
  function tabChanged(tab) {
    if (!panel) return;
    cancelNavigation();
    currentTab = NavCore.tab(tab); targets = []; navigation.replaceChildren();
    for (const [label, selector] of definitions[currentTab]) {
      const node = sectionFor(selector); if (!node) continue;
      const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
      button.addEventListener('click', () => {
        sectionLabel.focus({preventScroll:true});
        reveal(node);
        window.UiWorkflow?.remember(`${currentTab}:${selector}`);
      });
      navigation.append(button); targets.push({ node, button,selector });
    }
    panel.dataset.settingsCategory = currentTab;
    const target=targets.find(item=>item.selector===remembered[currentTab])||targets[0];
    if(target)activateSection(target.node);
    measureHeader();
    window.UiWorkflow?.categoryChanged();
    requestAnimationFrame(updateScroll);
  }
  function reveal(nodeOrSelector, { focus = false } = {}) {
    if (!panel) return;
    const node = typeof nodeOrSelector === 'string' ? panel.querySelector(nodeOrSelector) : nodeOrSelector;
    if (!node) return;
    activateSection(node);
    for (let ancestor = node; ancestor && ancestor !== panel; ancestor = ancestor.parentElement) {
      if (ancestor.tagName === 'DETAILS') ancestor.open = true;
    }
    const headerHeight = header.getBoundingClientRect().height;
    const distance = node.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    travelTo(Math.max(0, panel.scrollTop + distance - headerHeight - 12));
    if (focus) node.querySelector('button,input,select,summary')?.focus({ preventScroll: true });
    updateScroll();
    if(node.id==='studioSettings')window.NavUI?.ensureStudio();
  }
  function stopTravel() { cancelAnimationFrame(travelFrame); travelFrame = 0; }
  function travelTo(value) {
    stopTravel();
    const start = panel.scrollTop, target = Math.min(value, panel.scrollHeight - panel.clientHeight);
    if (!motionAllowed() || document.hidden || Math.abs(target - start) < 2) { panel.scrollTop = target; updateScroll(); return; }
    const born = performance.now(), duration = UiMotion.timing('menu');
    const tick = now => {
      travelFrame = 0;
      if (!panel.classList.contains('open') || !motionAllowed() || document.hidden) { panel.scrollTop = target; return; }
      const progress = Math.min(1, (now - born) / duration);
      panel.scrollTop = start + (target - start) * (1 - Math.pow(1 - progress, 3));
      if (progress < 1) travelFrame = requestAnimationFrame(tick); else updateScroll();
    };
    travelFrame = requestAnimationFrame(tick);
  }
  function install(settingsPanel) {
    if (panel) return;
    panel = settingsPanel;
    // Recommended combinations and individual themes are separate destinations.
    const themes = panel.querySelector('.themes'), firstLabel = themes?.querySelector(':scope > label');
    const presets = firstLabel?.nextElementSibling;
    if (presets?.querySelector('[data-ambient-preset]')) {
      const section = document.createElement('div'); section.className = 'setting preset-setting'; section.dataset.panelSection = 'visual';
      themes.before(section); section.append(firstLabel, presets);
    }
    group('基础音乐响应', 'visual-basics-setting', 'visual', ['#musicGlow', '#intensity', '#response', '#glow', '#density', '#hue']);
    const appearance=themes?.querySelector('.appearance-setting');
    if(appearance){appearance.classList.add('setting');themes.before(appearance);}
    group('外观、材质与动效', 'material-layout-setting', 'visual', ['.appearance-setting', '#materialSwitch', '#materialLevelSwitch', '#motionStyleSwitch', '#matStrength', '#spatialDepth']);
    group('通用字形与基础缩放', 'lyric-layout-setting', 'listening', ['.lyric-font-setting', '#lyricScaleImmersive', '#lyricScaleLite']);
    group('缓存与离线管理', 'storage-layout-setting', 'tools', ['.cache-setting', '#managedCacheTools']);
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
    home.textContent = '↑'; home.title = '回到本分类顶部'; home.setAttribute('aria-label', home.title);
    home.addEventListener('click', () => {
      if(targets[0])activateSection(targets[0].node);
      travelTo(0);
      if(currentTab==='listening'){
        window.NavUI?.ensureStudio();
        header.querySelector('#studioSectionTabs [aria-pressed="true"]')?.focus({preventScroll:true});
      }else sectionLabel?.focus({preventScroll:true});
    });
    actions.append(home, panel.querySelector('#closePanel')); header.querySelector('.panel-title').append(actions);
    navigation = document.createElement('nav'); navigation.className = 'settings-jump-nav'; navigation.id='settingsSectionList';
    navigation.setAttribute('aria-label', '定位当前设置分类');
    sectionMenu=document.createElement('details');sectionMenu.className='room-submenu settings-destinations';sectionMenu.id='settingsDestinations';
    sectionLabel=document.createElement('summary');sectionLabel.textContent='选择设置项目';sectionLabel.setAttribute('aria-label','选择设置项目');
    sectionLabel.setAttribute('aria-controls',navigation.id);
    navigation.setAttribute('popover','auto');sectionMenu.append(sectionLabel,navigation);header.append(sectionMenu);
    const positionSectionMenu=()=>{
      if(!navigation.matches(':popover-open'))return;
      const anchor=sectionLabel.getBoundingClientRect();
      if(!panel.classList.contains('open')||!anchor.width){closeSectionMenu();return;}
      SurfaceGeometry.place(navigation,anchor,{width:anchor.width});
    };
    function focusSection(button){
      button.focus({preventScroll:true});
      const {top,bottom}=button.getBoundingClientRect(),bounds=navigation.getBoundingClientRect();
      if(top<bounds.top+6)navigation.scrollTop+=top-bounds.top-6;
      else if(bottom>bounds.bottom-6)navigation.scrollTop+=bottom-bounds.bottom+6;
    }
    sectionMenu.addEventListener('toggle',()=>{
      if(!sectionMenu.open||!panel.classList.contains('open')||!targets.length){closeSectionMenu();return;}
      navigation.showPopover({source:sectionLabel});
      positionSectionMenu();
      navigation.scrollTop=0;
      focusSection(targets.find(t=>t.button.classList.contains('active'))?.button||targets[0].button);
    });
    navigation.addEventListener('beforetoggle',event=>{
      if(event.newState==='closed')sectionMenu.open=false;
      sectionLabel.setAttribute('aria-expanded',String(event.newState==='open'));
    });
    window.addEventListener('resize',positionSectionMenu,{passive:true});
    // Wrapped section links change height with the category and window size.
    // Keep browser focus scrolling below the actual sticky header.
    new ResizeObserver(measureHeader).observe(header);
    sectionMenu.addEventListener('keydown', event => {
      if(!navigation.matches(':popover-open')||event.altKey||event.ctrlKey||event.metaKey)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeSectionMenu(true);return;}
      const buttons = targets.map(target => target.button);
      const index = buttons.indexOf(document.activeElement);
      if (index < 0 || !['ArrowLeft', 'ArrowRight','ArrowUp','ArrowDown', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const columns=getComputedStyle(navigation).gridTemplateColumns.split(' ').length;
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[event.key];
      const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.max(0,Math.min(index+step,buttons.length-1));
      focusSection(buttons[next]);
    });
    panel.addEventListener('scroll', () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll); }, { passive: true });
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
    window.UiTransportMenus?.install();
  }
  const categories = {listening:'歌词与舞台',visual:'画面',audio:'声音',tools:'工具与集成',account:'账号'};
  const aliases = { '.eq-setting': 'eq equalizer 均衡 音质', '#listeningTools': 'ab loop 歌词 校准 循环', '.noise-setting': 'noise 睡眠 白噪音', '.scenes': 'scene 动态 3d 风景', '.material-layout-setting': '景深 透视 对焦 视差', '.storage-layout-setting': 'cache 缓存 清理 离线', '.backup-setting': 'backup 导入 导出 恢复', '.performance-card': 'fps 性能 帧率', '.lyric-layout-setting': 'lyrics 字号 字体 桌面', '.account-card': 'login 登录 网易云 qq 酷狗' };
  function catalog() { return Object.entries(definitions).flatMap(([tab, entries]) => entries.filter(([,selector]) => sectionFor(selector)).map(([label,selector]) => ({ id: `${tab}:${selector}`, label, selector, tab, category: categories[tab], keywords: aliases[selector] || '' }))); }
  function openDestination(id) {
    const destination=NavCore.destination(id);
    if(['listening:#captionSettings','listening:.lyric-layout-setting'].includes(destination)&&ListeningStudio.ready){
      ListeningStudio.openMenu('歌词排布');return true;
    }
    const entry = catalog().find(item => item.id === destination); if (!entry) return false;
    cancelAnimationFrame(destinationFrame); openPanel(entry.tab);
    destinationFrame = requestAnimationFrame(() => { destinationFrame = 0; if (currentTab !== entry.tab || !panel.classList.contains('open')) return; reveal(entry.selector, { focus: true }); window.UiWorkflow?.remember(entry.id); });
    return true;
  }
  function cancelNavigation() { cancelAnimationFrame(destinationFrame); destinationFrame = 0; stopTravel(); closeSectionMenu(); }
  window.UiLayout = { install, tabChanged, reveal, catalog, openDestination, cancelNavigation, inspect: () => ({ category: currentTab, destinations: targets.map(target => target.button.textContent), headerHeight: header?.offsetHeight || 0, traveling: !!travelFrame }) };
})();

/* The full page keeps the existing setting nodes, event owners and audio path. */
(() => {
  'use strict';
  const get = id => document.getElementById(id);
  const layoutKey='ripple-settings-layout';
  let choice='page', lastLayout='', split=false, offset, dragging, editorWidth=0;
  const modes=['page','side','float'];
  try {
    const saved=localStorage.getItem(layoutKey);
    if(modes.includes(saved)) choice=saved;
  } catch { /* Keep working if a read-only profile has no preference store. */ }
  let panel, preview, drawer, undo, current, timer, staged, expanded, materials;
  // Only the outer presentation depends on viewport size. Column decisions use
  // the sheet's inner width, including the space taken by a permanent scrollbar.
  function measureLayout(open=panel.classList.contains('open')) {
    if(open&&panel.hasAttribute('data-lab-host'))return;
    const constrained=(choice==='side' && innerWidth<950) || (choice==='float' && innerWidth<790);
    const mode=constrained ? 'page' : choice;
    if(panel.dataset.settingsLayout!==mode) {
      document.body.dataset.settingsLayout=panel.dataset.settingsLayout=mode;
      offset=null;
    }
    const picker=get('settingsLayout');
    picker.title='设置布局 · '+picker.selectedOptions[0].textContent+
      (choice===mode ? (mode==='float'?'，可拖动标题移动':'') : '，当前窗口较窄，暂用完整页');
    picker.value=choice;
    positionFloat();
    // Establish flex layout before the first open. An inert sheet measures
    // zero. Switching from block to flex during its display transition would
    // temporarily measure the entire editor as the scroll viewport.
    if(!panel.dataset.settingsRail)panel.dataset.settingsRail='top';
    const width=panel.clientWidth;
    if(!width)return;
    const height=panel.clientHeight;
    const space=open&&mode==='side'?panel.offsetWidth+24:0;
    const rail=width>=845;
    const side=rail?Math.min(238,Math.max(207,Math.round(width*.184))):0;
    const inset=rail?Math.round(Math.min(46,width*.038)):Math.min(24,Math.max(15,Math.round(width*.037)));
    const available=width-side-inset*2;
    split=rail && height>=718;
    editorWidth=available;
    const set=(key,value)=>{
      if(panel.dataset[key]!==value)panel.dataset[key]=value;
    };
    set('settingsRail',rail?'left':'top');
    UiWorkflow.placeSearch();
    set('settingsSize',width<468?'tiny':width<740?'small':'large');
    set('previewPlacement',split?'rail':'inline');
    panel.toggleAttribute('data-rail-player',rail&&height>=560);
    // The live material sample belongs next to its controls. Move the one
    // canvas to the rail or inline slot for other routes, without remounting.
    if(preview){
      const nav=get('settingsRail');
      if(current==='.material-layout-setting')materials.place();
      else if(split&&preview.parentNode!==nav)nav.append(preview);
      else if(!split&&preview.previousElementSibling!==top)top.after(preview);
    }
    const px=(name,v)=>{
      if(panel.style.getPropertyValue(name)!==v+'px')panel.style.setProperty(name,v+'px');
    };
    px('--desk-side',side);
    px('--desk-inset',inset);
    px('--preview-width',0);
    get('panelTabs').setAttribute('aria-orientation',rail?'vertical':'horizontal');
    if(open) {updatePreview();updateRoute();}
    reportLayout(mode,space,open);
  }
  function reportLayout(mode,space,open){
    const key=mode+'/'+space+'/'+open;
    if(lastLayout!==key) {
      lastLayout=key;
      const style=document.body.style;
      if(style.getPropertyValue('--settings-side-space')!==space+'px')style.setProperty('--settings-side-space',space+'px');
      window.dispatchEvent(new CustomEvent('ripple-settings-layout',{detail:{layout:mode,space,open}}));
    }
  }
  let steps,top,mark,routeKey='',activeStudio='';
  let flyout,anchor;
  function alignRoute(){
    const active=steps?.querySelector('[aria-current]');
    if(active)steps.scrollLeft=Math.max(0,active.offsetLeft+active.offsetWidth/2-steps.clientWidth/2);
  }
  let leaf='';
  function scrollArea(){
    if(!panel)return null;
    if(panel.hasAttribute('data-directory'))return get('settingsSearchResults')||panel;
    return panel.querySelector(':scope > [data-panel-section]:not(.panel-section-hidden,.settings-pane-hidden,[hidden])')||panel;
  }
  function transition(){
    const home=panel.hasAttribute('data-directory');
    if(!home&&!current)return;
    const serial=home?'home':SettingsCatalog.keyFor(current)+(current==='#studioSettings'?'/'+leaf:'');
    const node=home?null:scrollArea();
    UiMotion.settings(panel,serial,node);
  }
  function studioChanged(name,path){
    leaf=path||name;
    activeStudio=name;
    const amount=get('studioSettings')?.querySelector('.entry-amount');
    if(amount)amount.hidden=name!=='歌词出现';
    if(current==='#studioSettings'&&panel&&!panel.hasAttribute('data-directory')){
      syncMark();updateRoute();updatePreview();transition();
    }
  }
  function choose(it,from){
    flyout?.hidePopover();
    if(it.studio)ListeningStudio.openMenu(it.studio,true,from);
    else UiLayout.openDestination(it.id,{focusFrom:from});
  }
  function showGroup(items,b){
    if(!flyout){
      flyout=document.createElement('div');flyout.id='settingsGroup';flyout.popover='auto';
      flyout.setAttribute('role','group');panel.append(flyout);
      flyout.addEventListener('toggle',e=>anchor?.setAttribute('aria-expanded',String(e.newState==='open')));
      flyout.onkeydown=e=>{
        const i=[...flyout.children].indexOf(document.activeElement);
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();flyout.hidePopover();anchor?.focus();return}
        if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        const n=flyout.childElementCount;
        flyout.children[e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowDown'?1:-1)+n)%n].focus();
      };
    }
    const open=flyout.matches(':popover-open');
    if(open){flyout.hidePopover();anchor?.setAttribute('aria-expanded','false');if(anchor===b)return}
    anchor=b;flyout.setAttribute('aria-label',b.textContent+'设置');
    flyout.replaceChildren(...items.map(it=>{
      const btn=document.createElement('button');btn.type='button';
      btn.textContent=it.label;btn.dataset.step=it.id;
      if(it.active)btn.setAttribute('aria-current','page');
      btn.onclick=()=>choose(it,b);return btn;
    }));
    flyout.showPopover();b.setAttribute('aria-expanded','true');
    SurfaceGeometry.place(flyout,b.getBoundingClientRect(),{width:206,height:Math.min(items.length*44+20,350)});
    (flyout.querySelector('[aria-current]')||flyout.firstChild).focus({preventScroll:true});
  }
  function updateRoute(){
    if(!panel||!steps)return;
    const tab=panel.dataset.settingsCategory||state.panelTab;
    const active=!!current&&!panel.hasAttribute('data-directory');
    steps.hidden=!active;
    if(!active){flyout?.hidePopover();routeKey='';return}
    const labels=tab==='listening'&&window.ListeningStudio?.ready?ListeningStudio.sections():[];
    const targets=UiLayout.catalog().filter(it=>it.tab===tab&&it.selector!=='#studioSettings');
    const key=[tab,current,activeStudio,...labels,...targets.map(it=>it.id)].join('|');
    const selected=targets.find(it=>it.selector===current);
    const title=get('panelSectionTitle');
    const name=current==='#studioSettings'?(activeStudio||'歌词'):selected?.label||panel.dataset.sectionLabel||NavCore.groups[tab];
    if(title.textContent!==name)title.textContent=name;
    if(key===routeKey)return;
    routeKey=key;flyout?.hidePopover();
    const defs=SettingsCatalog.groups(tab,targets,labels);
    const focused=steps.contains(document.activeElement);
    steps.replaceChildren();
    for(const {title,items:members} of defs){
      const items=members.map(item=>({...item,active:item.studio
        ?current==='#studioSettings'&&item.studio===activeStudio:item.selector===current}));
      const b=document.createElement('button');b.type='button';b.textContent=title;
      const hit=items.find(it=>it.active);
      if(hit)b.setAttribute('aria-current','page');
      b.dataset.step=(hit||items[0]).id;
      if(items.length>1){b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls','settingsGroup')}
      b.onclick=()=>items.length===1?choose(items[0],b):showGroup(items,b);
      steps.append(b);
    }
    if(focused)(steps.querySelector('[aria-current]')||steps.firstChild)?.focus({preventScroll:true});
    requestAnimationFrame(alignRoute);
  }
  function positionFloat() {
    if(!offset || panel.dataset.settingsLayout!=='float') {
      panel.style.removeProperty('--float-x');
      panel.style.removeProperty('--float-y');
      return;
    }
    const bound=(v,limit)=>Math.max(8,Math.min(limit-8,v));
    panel.style.setProperty('--float-x',bound(offset.x,innerWidth-panel.offsetWidth)+'px');
    panel.style.setProperty('--float-y',bound(offset.y,innerHeight-panel.offsetHeight)+'px');
  }
  function installLayout(title) {
    const actions=title.querySelector('.panel-title-actions');
    const picker=document.createElement('select');
    picker.id='settingsLayout';
    picker.setAttribute('aria-label','设置布局');
    ['完整页','边栏','浮窗'].forEach((label,i)=>picker.add(new Option(label,modes[i])));
    picker.value=choice;
    actions.insertBefore(picker,get('closePanel'));
    picker.onchange=()=>{
      choice=picker.value;
      try { localStorage.setItem(layoutKey,choice); } catch { /* Session only. */ }
      measureLayout();
    };
    // Do not reparent the active setting. Its event handlers, keyboard focus,
    // undo snapshot, and comparison surfaces must survive presentation changes.
    title.addEventListener('pointerdown',event=>{
      if(panel.dataset.settingsLayout!=='float' || event.button!==0 ||
          event.target.closest('button,input,select,summary,a'))return;
      const box=panel.getBoundingClientRect();
      dragging={x:event.clientX-box.left,y:event.clientY-box.top,id:event.pointerId};
      title.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    title.addEventListener('pointermove',event=>{
      if(dragging?.id!==event.pointerId)return;
      offset={x:event.clientX-dragging.x,y:event.clientY-dragging.y};
      positionFloat();
    });
    title.addEventListener('lostpointercapture',()=>{dragging=null;});
    // Observe the border box, never the content width changed by opening the preview.
    let pending=0;
    const scheduleLayout=()=>{
      if(pending||!panel.classList.contains('open'))return;
      pending=requestAnimationFrame(()=>{
        pending=0;
        if(panel.classList.contains('open'))measureLayout();
      });
    };
    new ResizeObserver(scheduleLayout).observe(panel,{box:'border-box'});
    window.addEventListener('resize',scheduleLayout,{passive:true});
    measureLayout(false);
  }
  function install(root,header) {
    panel=root;top=header;
    panel.addEventListener('scroll',()=>{
      panel.toggleAttribute('data-content-scrolled',scrollArea().scrollTop>2);
    },{passive:true,capture:true});
    const title=header.querySelector('.panel-title');
    title.insertAdjacentHTML('afterbegin','<button class="icon-button" type="button" id="settingsBack" title="返回" aria-label="返回"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7"/></svg></button>');
    const nav=document.createElement('div');
    nav.id='settingsRail';
    nav.innerHTML='<button type="button" id="settingsHomeLink"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10l8-7 8 7v10h-6v-6h-4v6H4z"/></svg>常用设置</button>';
    nav.insertAdjacentHTML('afterbegin','<div class="desk-brand"><svg viewBox="0 0 32 28" aria-hidden="true"><ellipse cx="16" cy="18" rx="14" ry="7"/><ellipse cx="16" cy="13" rx="10" ry="5"/><ellipse cx="16" cy="8" rx="6" ry="3"/></svg><span>Ripple</span></div><div id="railSearch"></div>');
    nav.append(get('panelTabs'));
    steps=document.createElement('div');
    steps.id='settingsSteps';steps.hidden=true;steps.setAttribute('role','group');
    header.append(steps);
    steps.setAttribute('aria-label','设置项目');
    steps.onkeydown=e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing||!['ArrowLeft','ArrowRight'].includes(e.key))return;
      const i=[...steps.children].indexOf(document.activeElement),n=steps.childElementCount;
      if(i<0||!n)return;
      e.preventDefault();e.stopPropagation();steps.children[(i+(e.key==='ArrowLeft'?-1:1)+n)%n].focus();
    };
    header.prepend(nav);
    const paths={
      audio:'M3 14v-3a9 9 0 0 1 18 0v3M3 13h4v7H5q-2 0-2-2zm18 0h-4v7h2q2 0 2-2z',
      listening:'M4 5h16M4 10h10M4 15h7m9-4v7a3 2.5 0 1 1-2-2.3l2 .3',
      visual:'M4 4h16v16H4ZM4 17l5-6 4 4 3-4 4 6M15 8h.5',
      playback:'M4 5v14M9 5v14m5-13 7 6-7 6z',
      account:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm-12 12a8 6 0 0 1 16 0',
      tools:'M4 7h5m5 0h6M4 17h8m5 0h3M9 7a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0zm3 10a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0z'
    };
    for (const tab of nav.querySelectorAll('[data-panel-tab]')) tab.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[tab.dataset.panelTab]+'"/></svg>');
    header.querySelector('.panel-title-actions').insertAdjacentHTML('afterbegin',
      '<button id="settingsUndo" type="button" disabled>撤销</button><button type="button" id="settingsPreviewToggle" aria-controls="settingsPreview" hidden>预览</button>');
    header.insertAdjacentHTML('beforeend',
      '<aside id="settingsPreview" hidden aria-label="正在播放的画面"><p>正在播放</p><div class="settings-picture"><canvas width="480" height="288" aria-hidden="true"></canvas><i aria-hidden="true"></i><strong></strong></div><small></small><div class="preview-palette" hidden aria-hidden="true"><span></span><span></span><span></span></div></aside>'+
      '<div id="settingsPlayback" role="group" aria-label="设置页播放控制">'+
        '<div><strong></strong></div><div class="settings-play-controls">'+
        '<button type="button" data-action="previous" aria-label="上一首"></button><button type="button" data-action="play" aria-label="播放"></button>'+
        '<button type="button" data-action="next" aria-label="下一首"></button></div>'+
        '</div>');
    preview=get('settingsPreview');
    materials=MaterialPreview.create(preview);
    drawer=get('settingsPreviewToggle');
    undo=get('settingsUndo');
    get('settingsHomeLink').onclick=()=>UiLayout.openHome();
    get('settingsBack').onclick=()=>UiLayout.back({button:true});
    get('privacyDestination').onclick=e=>UiLayout.openDestination('account:.privacy-shortcut-setting',{focusFrom:e.currentTarget});
    for (const b of get('settingsPlayback').querySelectorAll('[data-action]')) {
      if (b.dataset.action!=='play') b.append(get(b.dataset.action).querySelector('svg').cloneNode(true));
      b.onclick=()=>runTransportControl(b.dataset.action);
    }
    drawer.onclick=()=>{expanded=drawer.getAttribute('aria-expanded')!=='true';updatePreview();};
    installLayout(title);
    mark=document.createElement('button');
    mark.type='button';mark.id='settingsPinTask';
    mark.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m12 3 2.8 5.9 6.4.8-4.7 4.6 1.2 6.4-5.7-3.1-5.7 3.1 1.2-6.4-4.7-4.6 6.4-.8Z"/></svg>';
    mark.onclick=()=>{UiWorkflow.pinTask(state.panelTab+':'+current,current==='#studioSettings'?activeStudio:null);syncMark();};
    title.querySelector('.settings-heading').append(mark);
    panel.addEventListener('keydown',event=>{
      if(!event.defaultPrevented&&!event.isComposing&&(event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='f'){
        event.preventDefault();event.stopPropagation();
        if(panel.hasAttribute('data-directory')||get('settingsFinder').matches(':popover-open')){
          get('settingsSearch').focus();get('settingsSearch').select();
        }else get('settingsSearchToggle').click();
        return;
      }
      if(event.altKey && !event.ctrlKey && !event.metaKey && !event.isComposing && event.key==='ArrowLeft' && !event.defaultPrevented) {
        event.preventDefault();event.stopPropagation();UiLayout.back({button:true});
      }
    });
    for(const name of ['pointerdown','keydown','focusin']) panel.addEventListener(name,prepareUndo,true);
    for(const name of ['input','change','click']) panel.addEventListener(name,armUndo);
    EditSession.subscribe(()=>{
      const change=EditSession.peek();
      undo.disabled=!change;
      undo.title=change?.label?'撤销 · '+change.label:'撤销';
      undo.setAttribute('aria-label',undo.title);
    });
    undo.onclick=()=>EditSession.undo();
  }
  function prepareUndo(event) {
    const node=event.target.closest('button,input,select');
    if (!node || !node.closest('[data-panel-section]') || node.closest('#stageLibrary')) return;
    if(EditSession.restoring||node.matches('[data-visual-key],#materialSwitch *,#materialLevelSwitch *,#musicGlowChoices *,[data-edit-owner]')){
      staged=null;return;
    }
    if(node.matches('input[type="range"],input[type="checkbox"],select') &&
      !node.closest('.remote-control-setting,.integration-setting,.backup-setting,.storage-layout-setting')) {
      const check=node.type==='checkbox', value=check?node.checked:node.value;
      staged={node,restore(){
        if(!node.isConnected||node.disabled)return;
        if(check){if(node.checked!==value)node.click();return;}
        node.value=value;
        node.dispatchEvent(new Event('input',{bubbles:true}));
        node.dispatchEvent(new Event('change',{bubbles:true}));
      }};
    } else staged=null;
  }
  function armUndo(event) {
    if (EditSession.restoring || !staged || event.target.closest('button,input,select')!==staged.node) return;
    if(event.type==='click')return;
    if(staged.changed&&!staged.changed())return;
    if(event.type==='input'&&staged.node.type==='range')return;
    const {node,restore}=staged;
    staged=null;
    EditSession.record('control.'+(node.id||node.name),node.getAttribute('aria-label')||'本次设置',restore,
      ()=>node.isConnected&&!node.disabled);
  }
  let lastFontSample='';
  function syncPlayback() {
    if(!panel?.classList.contains('open'))return;
    if(current==='#studioSettings')LyricComposer.sync();
    if(current==='#studioSettings'&&activeStudio==='歌词字体'){
      const text=state.lyrics[state.lyricIndex]?.text?.trim()||state.tracks[state.current]?.title||'雨落 Dusk';
      if(lastFontSample!==text){
        lastFontSample=text;
        for(const node of panel.querySelectorAll('#lyricFontSwitch .lyric-font-sample')){
          node.textContent=text;
          node.title=text;
        }
      }
    }
    const bar=get('settingsPlayback'),song=state.tracks[state.current],button=bar.querySelector('[data-action=play]');
    const put=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
    put(bar.querySelector('strong'),song?.title||'未选择歌曲');
    const symbol=state.playing?'pause':'play';
    if(button.dataset.symbol!==symbol){
      button.dataset.symbol=symbol;
      button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(state.playing?'M6 4h4v16H6zm8 0h4v16h-4z':'M7 4v16l13-8Z')+'"/></svg>';
    }
    button.setAttribute('aria-label',state.playing?'暂停':'播放');
    for(const b of bar.querySelectorAll('[data-action]'))if(b!==button)b.disabled=state.tracks.length===0;
  }
  // A single preview canvas samples the running player. Keep the caption
  // in sync with the selected control without duplicating the stage renderer.
  function describePreview(picture,foreground,base){
    const field=current==='.atmosphere-setting',palette=current==='.themes';
    const key=[current,foreground,state.material,state.matStrength,state.theme,state.atmosphere,base].join('|');
    if(preview.dataset.sample===key)return;
    preview.dataset.sample=key;
    picture.toggleAttribute('data-sleeve',foreground);
    const caption=preview.querySelector('small');
    let label=base;
    if(palette||field){
      const swatch=panel.querySelector(palette?'.theme-grid button.active span':'.atmosphere-switch button.active span');
      if(swatch)label=(palette?'场景灯色 · ':'环境粒子 · ')+swatch.textContent;
    }
    caption.textContent=label;
    const strip=preview.querySelector('.preview-palette'),colors=THEMES[state.theme];
    strip.hidden=!colors||!palette;
    if(!strip.hidden){
      [colors.accent,colors.accent2,colors.highlight].forEach((c,i)=>strip.children[i].style.backgroundColor=c||'transparent');
    }
  }
  function drawPreview() {
    if(preview.hidden || document.hidden)return;
    const canvas=preview.querySelector('canvas'),ctx=canvas.getContext('2d');
    const daily=get('dailyLight'), standard=!daily.hidden && daily.width>1;
    const pv=get('pvStageField');
    const liveStage=document.body.dataset.singleMode==='stage' && document.body.dataset.studioStage==='pv' &&
      pv?.width>1 && pv.height>1 && !pv.hidden;
    const gain=window.NightVisual?.brightness ?? 1;
    const picture=preview.querySelector('.settings-picture');
    picture.style.setProperty('--preview-light',String(gain));
    const image=preview.querySelector('i'),song=state.tracks[state.current];
    const foreground=!liveStage && (standard || document.body.dataset.singleMode!=='immersive' && !document.body.classList.contains('narrative-active'));
    image.hidden=!foreground||!song;
    if(!image.hidden) image.style.backgroundImage='url('+JSON.stringify(RecordArt.artwork(song))+')';
    ctx.clearRect(0,0,canvas.width,canvas.height);
    // Sample the existing PV rendering directly. No extra stage, clock or player.
    const proof=liveStage&&window.PVStage?.editorProof?.();
    const sources=proof?[proof]:liveStage?[pv,get('pvStageBridge')]:standard?[daily]:
      [get('monolithVisualizer'),get('cyberVisualizer'),get('visualizer'),get('rainVisualizer')];
    for(const source of sources) {
      if(!source?.width||source.hidden||source!==proof&&!source.getClientRects().length)continue;
      ctx.globalAlpha=source===proof?1:Number(getComputedStyle(source).opacity);
      if(!ctx.globalAlpha||!source.height) continue;
      const scale=liveStage?Math.min(canvas.width/source.width,canvas.height/source.height):
        Math.max(canvas.width/source.width,canvas.height/source.height);
      const w=source.width*scale,h=source.height*scale;
      ctx.drawImage(source,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
    }
    const text=state.lyrics[state.lyricIndex]?.text || get('miniLyric')?.querySelector('.active')?.textContent;
    const studying=current==='.material-layout-setting';
    const line=preview.querySelector('strong'),value=foreground||studying?text||song?.title||'Ripple':'';
    if(line.textContent!==value)line.textContent=value;
    describePreview(picture,foreground,liveStage?'PV · 舞台实况':standard?'光潮 · 当前曲目':foreground?'当前封面与歌词':
      document.querySelector('.scene.active span')?.textContent||'当前场景');
    if(studying)materials.paint();
  }
  function updatePreview() {
    const embedded=current==='#studioSettings'&&['歌词字体','歌词排布','歌词出现','排演预览'].includes(activeStudio);
    const allowed=state.activeView==='player' && !embedded && current &&
      ['.material-layout-setting','.themes','.visual-basics-setting','.atmosphere-setting','.tune-setting','.narrative-settings','#nightVisualSettings','#studioSettings'].includes(current);
    const type=current==='#studioSettings'&&['歌词字体','歌词排布'].includes(leaf);
    const expandedProof=type&&(split?(expanded??true):expanded===true);
    LyricComposer.preview(leaf,expandedProof);
    drawer.hidden=!allowed&&!type;
    const visible=allowed&&(split?(expanded??true):expanded===true);
    preview.hidden=!visible;
    if(!visible)materials.clear();
    const changed=panel.hasAttribute('data-settings-preview')!==!!visible;
    panel.toggleAttribute('data-settings-preview',!!visible);
    if(changed&&document.body.dataset.studioStage==='pv')scheduleRenderTick();
    const shown=visible||expandedProof;
    drawer.setAttribute('aria-expanded',String(shown));
    const label=shown&&panel.dataset.settingsRail==='left'?'收起预览':'预览';
    const action=shown?'收起预览':'展开预览';
    if(drawer.title!==action){drawer.title=action;drawer.setAttribute('aria-label',action);}
    if(drawer.textContent!==label)drawer.textContent=label;
    const editor=editorWidth;
    const density=editor<390?'tight':editor<605?'medium':'roomy';
    if(panel.dataset.editorWidth!==density)panel.dataset.editorWidth=density;
    if(visible){
      drawPreview();
      if(!timer)timer=setInterval(drawPreview,220);
    }else if(timer){clearInterval(timer);timer=0}
  }
  function syncMark(){
    if(!mark)return;
    mark.hidden=!current;
    if(!current)return;
    const saved=UiWorkflow.isPinned(state.panelTab+':'+current,current==='#studioSettings'?activeStudio:null);
    mark.title=(saved?'取消固定':'固定到常用设置')+' · '+(current==='#studioSettings'&&activeStudio||panel.dataset.sectionLabel);
    mark.setAttribute('aria-pressed',String(saved));
    mark.setAttribute('aria-label',mark.title);
  }
  function show(selector) {
    if(['.material-layout-setting','.visual-basics-setting'].includes(selector))VisualControls.reflect();
    if(selector!==current){
      materials.clear();
      panel.removeAttribute('data-content-scrolled');
      staged=null;
      current=selector;
    }
    measureLayout();
    window.StageOutput?.showPage(selector==='#stageOutputSettings');
    transition();
    syncMark();
    syncPlayback();
  }
  function hostDialog(dialog){
    // The native modal uses the current sheet as its only glass background.
    // offset* reads final geometry even while the shell is still moving.
    let active=true,resized=false,endFlight;
    const left=panel.offsetLeft;
    const align=()=>{
      if(!active)return;
      for(const [key,v] of Object.entries({left:panel.offsetLeft,top:panel.offsetTop,width:panel.offsetWidth,height:panel.offsetHeight})){
        const name='--workspace-'+key;
        if(dialog.style.getPropertyValue(name)!==v+'px')dialog.style.setProperty(name,v+'px');
      }
    };
    const side=panel.dataset.settingsLayout==='side';
    if(!side)align();
    panel.setAttribute('data-lab-host','');
    if(side)align();
    const extension=side?left-panel.offsetLeft:0;
    const reposition=()=>{resized=true;align();};
    const size=new ResizeObserver(align);
    size.observe(panel,{box:'border-box'});
    window.addEventListener('resize',reposition);
    return {
      present(){endFlight=UiMotion.presentSheet(panel,dialog,extension);},
      release(){
        active=false;endFlight?.();
        size.disconnect();
        window.removeEventListener('resize',reposition);
        panel.removeAttribute('data-lab-host');
        if(panel.classList.contains('open')){
          if(resized)measureLayout();
          UiMotion.content(scrollArea(),-1);
        }
      }
    };
  }
  function close() {
    window.StageOutput?.showPage(false);
    UiMotion.settings(panel);
    get('settingsBack').title='返回';delete panel.dataset.fromTuning;
    clearInterval(timer);timer=0;expanded=null;flyout?.hidePopover();
    current=staged=null;routeKey='';
    materials?.clear();LyricComposer.close();
    if (preview) preview.hidden=true;
    panel?.removeAttribute('data-settings-preview');
    if(panel)reportLayout(panel.dataset.settingsLayout,0,false);
  }
  window.SettingsPage={install,show,close,hostDialog,scrollArea,syncPlayback,get studioSection(){return activeStudio;},studioChanged,alignRoute,syncMark};
})();

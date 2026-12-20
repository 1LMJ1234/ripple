(() => {
  'use strict';
  // Keep the original controls and their event owners; compose them around the
  // user's task rather than creating a second set of playback or library state.
  function composeLibrary(){
    const library=document.getElementById('libraryView');
    const header=library.querySelector('.library-header'),tools=header.querySelector('.library-tools');
    const actions=document.createElement('div');actions.className='page-title-actions';
    actions.append(document.getElementById('libraryAdd'));header.append(actions);
    tools.classList.add('workspace-tools');header.after(tools);
    document.getElementById('libraryCheckup').title='曲库体检 · 查找重复与缺失信息';
    const dock=library.querySelector('.personal-dock'),toggle=dock.querySelector('.dock-toggle');
    dock.id='libraryDiscovery';dock.classList.remove('dock-collapsed');
    dock.setAttribute('popover','auto');dock.setAttribute('role','dialog');dock.setAttribute('aria-label','收藏与听歌工具');
    toggle.textContent='收藏与工具';toggle.id='libraryDiscoveryToggle';toggle.classList.add('secondary-button');
    toggle.setAttribute('aria-controls',dock.id);toggle.setAttribute('aria-haspopup','dialog');toggle.setAttribute('aria-expanded','false');
    tools.insertBefore(toggle,tools.querySelector('.browse-switch'));
    dock.querySelector('.personal-dock-title strong').textContent='收藏与听歌工具';
    const close=document.createElement('button');close.type='button';close.className='icon-button discovery-close';close.textContent='×';close.setAttribute('aria-label','关闭收藏与听歌工具');
    dock.querySelector('.personal-dock-title').append(close);
    const position=()=>{if(!dock.matches(':popover-open'))return;SurfaceGeometry.place(dock,toggle.getBoundingClientRect(),{width:610,edge:24});};
    toggle.onclick=()=>{if(dock.matches(':popover-open'))dock.hidePopover();else{dock.showPopover();position();}};
    close.onclick=()=>{dock.hidePopover();toggle.focus({preventScroll:true});};
    dock.addEventListener('toggle',()=>toggle.setAttribute('aria-expanded',String(dock.matches(':popover-open'))));
    dock.addEventListener('click',event=>{if(event.target.closest('.quick-card'))dock.hidePopover();});
    window.addEventListener('resize',position,{passive:true});
    new MutationObserver(()=>{toggle.hidden=dock.hidden;if(dock.hidden&&dock.matches(':popover-open'))dock.hidePopover();}).observe(dock,{attributes:true,attributeFilter:['hidden']});
    new MutationObserver(()=>{if(document.body.dataset.view!=='library'&&dock.matches(':popover-open'))dock.hidePopover();}).observe(document.body,{attributes:true,attributeFilter:['data-view']});
    for(const id of ['effectPanel','commandCenter','shortcutOverlay']){const overlay=document.getElementById(id);if(overlay)new MutationObserver(()=>{if(overlay.matches('.open,.show')&&dock.matches(':popover-open'))dock.hidePopover();}).observe(overlay,{attributes:true,attributeFilter:['class']});}
  }
  function composePlaylists(){
    const home=document.getElementById('mineHome');
    const refresh=()=>{for(const section of home.querySelectorAll(':scope > .mine-platform')){const grid=section.querySelector('.playlist-grid');const value=grid?.querySelector('.playlist-card,.local-playlist-card')?'collection':'connection';if(section.dataset.content!==value)section.dataset.content=value;}};
    new MutationObserver(refresh).observe(home,{childList:true,subtree:true});refresh();
    const actions=document.querySelector('.local-playlist-actions');
    if(actions){const menu=document.createElement('details');menu.className='playlist-create-menu';const label=document.createElement('summary');label.textContent='＋ 新建或导入';actions.before(menu);menu.append(label,actions);label.addEventListener('click',()=>requestAnimationFrame(()=>{if(menu.open)document.getElementById('localPlaylistName').focus({preventScroll:true});}));}
  }
  function install(){
    const quick=document.querySelector('.settings-quick');if(quick){const menu=document.createElement('details');menu.className='interface-shortcuts';menu.id='interfaceShortcuts';const label=document.createElement('summary');label.textContent='快捷开关 · 桌面、播放与隐私';quick.before(menu);menu.append(label,quick);}
    const tools=document.createElement('details');tools.id='desktopTools';tools.className='desktop-tools';
    const summary=document.createElement('summary');summary.textContent='桌面与设备';tools.append(summary);
    const list=document.createElement('div');list.className='desktop-tool-list';
    for(const [key,label,run]of [
      ['lyrics','桌面歌词',()=>document.getElementById('desktopLyricsToggle').click()],
      ['mini','迷你播放器',()=>IntegrationUI.toggleMini()],
      ['remote','手机遥控',()=>UiLayout.openDestination('tools:.remote-control-setting')]
    ]){const b=document.createElement('button');b.type='button';b.id='desktop-tool-'+key;b.textContent=label;b.onclick=()=>{tools.open=false;Promise.resolve(run()).catch(()=>toast('暂时无法打开，请稍后重试'));};list.append(b);}
    tools.append(list);document.querySelector('.sidebar-actions').append(tools);
    const sidebar=document.querySelector('aside.sidebar'),actions=document.querySelector('.sidebar-actions');
    const manage=document.createElement('details');manage.className='music-management';manage.id='musicManagement';
    const manageLabel=document.createElement('summary');manageLabel.textContent='音乐管理';
    const imports=document.createElement('div');imports.className='management-actions';manage.append(manageLabel,imports);
    for(const id of ['addFiles','addFolder'])imports.append(document.getElementById(id));
    actions.prepend(manage);
    const studio=sidebar.querySelector('.studio-sidebar');
    if(studio){
      const group=document.createElement('details');group.id='listeningToolsDock';group.className='listening-tools-dock';const label=document.createElement('summary');label.textContent='聆听设计';group.append(label,studio);studio.querySelector(':scope > small')?.remove();sidebar.firstElementChild.after(group);
      const workshop=document.getElementById('creativeOpen');if(workshop){const icon=workshop.firstElementChild;workshop.append(icon);icon.classList.add('studio-sidebar-icon');workshop.firstElementChild.classList.add('studio-sidebar-label');studio.append(workshop);}
      let choice=null;try{choice=localStorage.getItem('ripple-listening-tools-open');}catch{}
      const adapt=()=>{group.open=choice===null?innerHeight>=820:choice==='1';};adapt();window.addEventListener('resize',adapt,{passive:true});
      label.addEventListener('click',()=>{choice=group.open?'0':'1';try{localStorage.setItem('ripple-listening-tools-open',choice);}catch{}});
    }
    sidebar.querySelector('.eyebrow').textContent='音乐空间';
    for(const [id,path] of [
      ['listeningToolsDock','M4 14v-2a8 8 0 1 1 16 0v2M4 13h4v7H6a2 2 0 0 1-2-2zm16 0h-4v7h2a2 2 0 0 0 2-2z'],
      ['musicManagement','M3 6h11M3 11h11M3 16h6m8-5v10m-5-5h10'],
      ['desktopTools','M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm7 13v3m-4 0h8']
    ]){
      const heading=sidebar.querySelector('#'+id+'>summary');
      if(!heading)continue;
      heading.title=heading.textContent;
      heading.insertAdjacentHTML('afterbegin','<svg class="ui-glyph nav-tool-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>');
    }
    const material=document.querySelector('.material-layout-setting');
    if(material){const setting=document.createElement('section');setting.className='optical-detail-setting';const label=document.createElement('label');label.textContent='交互光感密度';const choices=document.createElement('div');choices.id='particleDetailSwitch';choices.className='optical-detail-switch';choices.setAttribute('role','group');choices.setAttribute('aria-label','交互光感密度');
      for(const[key,title]of [['light','轻盈'],['rich','丰富'],['full','饱满']]){const button=document.createElement('button');button.type='button';button.dataset.particleDetail=key;button.textContent=title;button.setAttribute('aria-pressed',String(ParticleMotes.inspect().detail===key));button.onclick=()=>{ParticleMotes.setDetail(key);choices.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));ParticleMotes.burstAt(button,'theme',{count:28});};choices.append(button);}
      const help=document.createElement('small');help.textContent='细光尘、流动光丝与亮点共享数量预算；舒适模式或系统减少动态时停用。';setting.append(label,choices,help);material.append(setting);
    }
    const section=document.createElement('section');section.id='spaceSettings';section.className='setting';section.dataset.panelSection='listening';
    section.innerHTML='<h3>队列拼贴</h3><label class="setting-choice" for="collageOutcome"><span>选歌后</span></label>';
    section.querySelector('.setting-choice').append(document.getElementById('collageOutcome'));
    const follow=document.getElementById('collageFollow').closest('label');
    follow.classList.add('setting-choice');section.append(follow);
    section.classList.toggle('panel-section-hidden',state.panelTab!=='listening');
    document.getElementById('effectPanel').append(section);
    if(window.UiLayout)UiLayout.tabChanged(state.panelTab);
    let last=0;
    document.addEventListener('toggle',event=>{
      const node=event.target;
      if(!(node instanceof HTMLDetailsElement)||!node.open||node.querySelector(':scope > [popover]')||performance.now()-last<140)return;
      last=performance.now();ParticleMotes.burstAt(node.querySelector('summary'),'view',{count:18});
    },true);
    document.addEventListener('click',event=>{const node=event.target.closest('.track-row,.online-row,.scene-card,.theme,.sleeve,.queue-poster,.browse-poster');if(!node||event.target.closest('button,input,summary')||performance.now()-last<90)return;last=performance.now();ParticleMotes.burst(event.clientX,event.clientY,'track',{count:24});});
    composeLibrary();composePlaylists();
    window.InterfaceShell={inspect:()=>({desktopTools:!!tools.isConnected,spaceSettings:!!section.isConnected,composition:'task-first',discoveryOpen:document.getElementById('libraryDiscovery').matches(':popover-open')})};
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})();

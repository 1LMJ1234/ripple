(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  let version='',sourceMenu,ensuringStudio=false;
  function ensureStudio(){
    const section=$('#studioSettings');
    if(ensuringStudio||!ListeningStudio.ready||state.panelTab!=='listening'||section.classList.contains('settings-pane-hidden')||ListeningStudio.inspect().menuOpen)return;
    ensuringStudio=true;try{ListeningStudio.openMenu();}finally{ensuringStudio=false;}
  }
  const commands=[['sleep-mode','睡前模式','定时 白噪音 夜间 睡觉'],['listening-stats','听歌足迹','收听统计 报告'],['smart-playlists','智能歌单','规则 筛选'],['library-checkup','曲库体检','重复 缺封面'],['lyric-workshop','歌词工坊','打点 编辑歌词'],['remote-control','手机遥控','二维码 局域网'],['system-integration','系统集成','托盘 迷你播放器']];
  function command(id){
    const triggers={'listening-stats':'#quickStats','smart-playlists':'#quickSmart','library-checkup':'#libraryCheckup'};
    if(triggers[id]){switchView('library');$(triggers[id])?.click();return true;}
    if(id==='sleep-mode'){SleepMode?.toggle();return true;}
    if(id==='lyric-workshop'){$('#lyricEditorOpen')?.click();return true;}
    if(id==='remote-control'||id==='system-integration'){UiLayout.openDestination('tools:'+(id==='remote-control'?'.remote-control-setting':'.integration-setting'));return true;}
    return false;
  }
  function sync(){
    const privacy=$('#accountPrivateQuick'),isPrivate=$('#privateListening').checked;
    privacy.setAttribute('aria-pressed',String(isPrivate));privacy.textContent=isPrivate?'关闭私密听歌':'开启私密听歌';
    const selected=$('#librarySource .active');if(selected&&sourceMenu)sourceMenu.querySelector('summary').textContent=selected.textContent+' ▾';
  }
  function notice(){
    const kind=NavCore.announcement(version,localStorage.getItem('ripple-seen-version'));
    if(!kind)return;
    const card=document.createElement('section');card.id='versionNotice';card.className='version-notice';card.setAttribute('aria-label','本次更新');
    const title=document.createElement('strong');title.textContent=kind==='welcome'?'欢迎来到 Ripple':'本次更新 · '+version;
    const copy=document.createElement('p');copy.textContent=kind==='welcome'?'导入音乐 · 挑选歌词舞台 · 调整个人听感':'按钮随触点亮起，切歌和收藏各有自己的光迹。';
    const go=document.createElement('button');go.type='button';go.className='secondary-button';go.textContent='看看设置';
    go.onclick=()=>kind==='welcome'?openPanel('audio'):UiLayout.openDestination('visual:.material-layout-setting');
    const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','关闭本次更新');close.onclick=()=>{try{localStorage.setItem('ripple-seen-version',version);card.remove();}catch{toast('更新提示暂时无法保存关闭状态');}};
    card.append(title,copy,go,close);$('.personal-dock').before(card);
  }
  function library(){
    const dock=$('.personal-dock'),cards=dock.querySelector('.quick-cards');
    for(const[label,ids]of [['听歌',['quickMine','quickDaily','quickLiked','quickAiRadio']],['工具',['quickStats','quickSmart']]]){
      const group=document.createElement('section');group.className='dock-group';const heading=document.createElement('h3');heading.textContent=label;const grid=document.createElement('div');grid.className='quick-cards';for(const id of ids)grid.append($('#'+id));group.append(heading,grid);dock.append(group);
      if(label==='工具'){const check=document.createElement('button');check.type='button';check.className='quick-card glass';check.innerHTML='<i aria-hidden="true">✓</i><span><strong>曲库体检</strong><small>查找重复与缺失信息</small></span>';check.onclick=()=>$('#libraryCheckup').click();grid.append(check);}
    }
    cards.remove();
    // 音乐坞默认折叠为一行，把纵向空间让给歌曲列表；状态记住用户选择。
    const titleRow=dock.querySelector('.personal-dock-title');
    const collapsed=localStorage.getItem('ripple-dock-collapsed')??'1';
    const toggle=document.createElement('button');toggle.type='button';toggle.className='dock-toggle';toggle.setAttribute('aria-expanded',String(collapsed!=='1'));toggle.setAttribute('aria-controls','personalDockGroups');
    const applyToggle=()=>{const c=dock.classList.contains('dock-collapsed');toggle.textContent=c?'展开 ▾':'收起 ▴';toggle.setAttribute('aria-expanded',String(!c));};
    toggle.onclick=()=>{const c=dock.classList.toggle('dock-collapsed');try{localStorage.setItem('ripple-dock-collapsed',c?'1':'0');}catch{}applyToggle();};
    titleRow.append(toggle);
    dock.classList.toggle('dock-collapsed',collapsed==='1');
    const groups=document.createElement('div');groups.id='personalDockGroups';dock.querySelectorAll('.dock-group').forEach(g=>groups.append(g));dock.append(groups);
    applyToggle();
    const tools=$('#libraryView .library-tools');
    const browse=tools.querySelector('.browse-switch > .room-submenu'),filters=tools.querySelector('.room-submenu:has(.library-explorer)');
    if(browse&&filters){
      const explorer=$('.library-explorer');$('#libraryList').before(explorer);
      const sort=$('.library-sort-controls');sort.addEventListener('click',event=>event.stopPropagation());const heading=document.createElement('p');heading.className='eyebrow';heading.textContent='排序';browse.querySelector('.room-submenu-body').append(heading,sort);browse.querySelector('summary').textContent='视图 ▾';filters.parentElement.remove();
      browse.addEventListener('click',e=>{if(e.target.closest('[data-browse-choice]'))browse.open=false;});
    }
    const source=$('#librarySource');sourceMenu=document.createElement('details');sourceMenu.className='room-submenu source-dropdown';const summary=document.createElement('summary');summary.textContent='全部来源 ▾';source.before(sourceMenu);sourceMenu.append(summary,source);
    source.addEventListener('click',e=>{if(e.target.closest('button'))sourceMenu.open=false;});
    new MutationObserver(sync).observe(source,{subtree:true,attributes:true,attributeFilter:['class']});
  }
  function init(){
    $('#sidebarSettings').onclick=()=>openPanel();
    const fallback=document.createElement('button');fallback.id='globalSettings';fallback.type='button';fallback.className='secondary-button';fallback.textContent='设置';fallback.setAttribute('aria-label','打开设置');fallback.title='打开设置 · 移动鼠标可唤回其他控制';fallback.onclick=()=>openPanel();document.body.append(fallback);
    $('#accountPrivateQuick').onclick=()=>$('#privateListening').click();
    for(const[id,label,keywords]of commands){const button=document.createElement('button');button.type='button';button.dataset.command=id;button.dataset.keywords=keywords;button.id='command-'+id;button.setAttribute('role','option');button.setAttribute('aria-selected','false');button.tabIndex=-1;const text=document.createElement('strong');text.textContent=label;button.append(text);$('#commandList').append(button);}
    library();NavTerms.apply();
    const lift=node=>{if(node.matches?.('.scene-card,.theme,.ambient-preset-grid button,.playlist-card,.quick-card,.platform-connect-card'))node.classList.add('lift-hover');for(const child of node.querySelectorAll?.('.scene-card,.theme,.ambient-preset-grid button,.playlist-card,.quick-card,.platform-connect-card')||[])child.classList.add('lift-hover');};lift(document.body);
    for(const selector of ['#mineView','#onlineView'])new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1)lift(node);}).observe($(selector),{childList:true,subtree:true});
    new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class','data-single-mode','data-room-mode']});
    new MutationObserver(sync).observe($('#privateQuick'),{childList:true,attributes:true,attributeFilter:['aria-pressed'],subtree:true});
    document.addEventListener('change',()=>queueMicrotask(sync));document.addEventListener('click',()=>queueMicrotask(sync));document.addEventListener('ripple:integration',sync);
    void ripple.appVersion().then(value=>{version=value;notice();}).catch(()=>{});sync();
  }
  window.NavUI={command,sync,ensureStudio};document.addEventListener('DOMContentLoaded',init,{once:true});
})();

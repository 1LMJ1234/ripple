/* Playback chrome is independent of the six MusicSpace routes and audio state. */
(() => {
  'use strict';
  const body = document.body;
  const byId = id => document.getElementById(id);
  const gate = byId('duetNav'), rail = byId('mainNavigation');
  const modes = byId('duetModes');
  const modeButtons = [...modes.querySelectorAll('button')];
  for (const [key, label, name] of [
    ['lyrics','阅读','歌词阅读'], ['stage','舞台','歌词舞台'],
    ['vinyl','唱片','唱片室'], ['collage','拼贴','队列拼贴']
  ]) {
    const button = key==='stage' ? byId('lyricToggle') : document.createElement('button');
    button.classList.remove('icon-button');
    button.type = 'button';
    button.dataset.duet = key;
    button.textContent = label;
    const shortcut = 'Alt+' + (modeButtons.length + 1);
    button.title = name + ' (' + shortcut + (key==='stage'?' · F 切换':'') + ')';
    button.setAttribute('aria-label', name);
    button.setAttribute('aria-keyshortcuts', key==='stage'?shortcut+' F':shortcut);
    modes.append(button);
    modeButtons.push(button);
  }
  modes.setAttribute('aria-label','播放模式，方向键切换');
  const symbols={
    standard:'M3 5h18v14H3zM11 5v14m3-9h4m-4 4h2',
    immersive:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M4 16l5-6 4 4 3-3 4 5',
    lyrics:'M4 4h16M4 10h12M4 16h7m8-4v7a2.5 2 0 1 1-2-2l2 .2',
    stage:'M3 4h18l-4 7-3-2 2-5M5 4l3 6-3 2-2-8M9 13l-5 7m11-7 5 7M3 20h18',
    vinyl:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M6 11a6 6 0 0 1 5-5m7 7a6 6 0 0 1-5 5',
    collage:'M3 4h7v7H3zM14 4h7v4h-7zM3 15h7v5H3zM14 12h7v8h-7z'
  };
  for(const b of modeButtons){
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
    const path=document.createElementNS(icon.namespaceURI,'path');
    path.setAttribute('d',symbols[b.dataset.duet]);icon.append(path);b.prepend(icon);
  }
  const tools=document.querySelector('.titlebar-tools');
  const toolsHome=document.createComment('Window actions');
  tools.before(toolsHome);
  const hasNav = () => body.classList.contains('duet-navigation');
  const face = document.createElement('div');
  face.id = 'sleeveTarget';
  face.setAttribute('role','button');
  face.tabIndex = 0;
  face.hidden = true;
  face.setAttribute('aria-label','专辑封面，轻点查看歌曲，滑动切歌，长按切换模式');
  face.title = '点击查看歌曲介绍 · 左右切歌 · 长按切换模式';
  body.append(face);
  let installed = false;
  function settleNavigation(){
    if(!hasNav()||!installed||rail.matches(':hover')||rail.querySelector(':focus-visible,select:open')||
       document.querySelector('dialog:modal,[popover]:popover-open:not(#moteLayer,#windowExitSurface)'))return;
    navigation(false,false,true);
  }
  function navigation(show, focus = false, idle = false) {
    if (show === hasNav()) return;
    if(show){
      // Only a drawer that the listener actually opened gets an exit effect.
      // A returning page used the same element as a persistent side rail.
      rail.setAttribute('data-as-drawer','');
      rail.append(tools);
    }else toolsHome.after(tools);
    body.classList.toggle('duet-navigation', show);
    gate.setAttribute('aria-expanded', String(show));
    gate.setAttribute('aria-label', show ? '收起导航与工具' : '展开导航与工具');
    if (focus) (show ? rail.querySelector('button.active') : gate)?.focus({preventScroll:true});
    if (show) window.UiMotion?.updateIndicator?.(true);
    if(body.hasAttribute('data-player-shell')&&!body.classList.contains('panel-open')){
      const transitions=rail.getAnimations().filter(fx=>['opacity','visibility','transform'].includes(fx.transitionProperty));
      window.UiMotion?.alignLayout(...transitions);
    }
    if (installed&&!idle)noteUserActivity();
  }
  function syncModeButtons(room, index){
    for(const b of modeButtons){
      const selected=b.dataset.duet===room;
      if(b.getAttribute('aria-pressed')!==String(selected))b.setAttribute('aria-pressed',String(selected));
    }
    // Updating tabIndex on the focused button can force a full style pass.
    // Resolve the final roving stop after layout and before the next paint.
    requestAnimationFrame(()=>{
      if(body.dataset.playerShell!==room)return;
      const focused=document.activeElement;
      for(const b of modeButtons){
        const tab=b===modeButtons[index]?'0':'-1';
        if(b.getAttribute('tabindex')!==tab)b.setAttribute('tabindex',tab);
      }
      if(modes.contains(focused)||focused===byId('closeLyricStage')){
        modeButtons[index].focus({preventScroll:true});
      }
    });
  }
  function sync(){
    const d = body.dataset;
    const room = d.playbackView === 'collage' ? 'collage' : d.singleMode;
    const index = modeButtons.findIndex(b => b.dataset.duet === room);
    const shell = d.view === 'player' && index >= 0;
    const active = shell && (room === 'standard' || room === 'immersive');
    if (!shell) {
      delete d.playerShell;
      rail.removeAttribute('data-as-drawer');
    }
    else if (d.playerShell !== room) {
      d.playerShell = room;
      modes.style.setProperty('--room-index', index);
      syncModeButtons(room,index);
    }
    if (!active || d.singleMode !== 'immersive' || d.scene !== 'sleeve_exhibit') cover(null);
    if (!shell || body.classList.contains('panel-open')) navigation(false);
    if (active) {
      if (d.listen !== d.singleMode) d.listen = d.singleMode;
    } else if (d.listen) delete d.listen;
    pin();
  }
  function pin(){
    if (!installed) return;
    const keep = !state.autoHide, control = byId('duetPin');
    if(control.getAttribute('aria-pressed')===String(keep)&&control.hasAttribute('aria-label'))return;
    control.setAttribute('aria-pressed',String(keep));
    control.title = keep ? '恢复自动隐藏控件' : '固定播放控件';
    control.setAttribute('aria-label',control.title);
  }
  // Reserve the full caption width before measuring the new room. The
  // invisible handle stays unfocusable until the projection is known.
  function reserveSleeve(){
    body.classList.add('sleeve-in-room');
  }
  function coverMoving(){
    return face.classList.contains('motion-artwork-muted')&&window.UiMotion?.artworkInFlight();
  }
  // The canvas owns the sleeve pixels. This focusable hit area follows its projected face.
  function cover(corners){
    const active = corners && body.dataset.singleMode === 'immersive' && body.dataset.playbackView === 'single'
      && body.dataset.view === 'player' && body.dataset.scene === 'sleeve_exhibit' && !state.sceneViewing;
    if(!active){
      if(!face.hidden)face.hidden=true;
      body.classList.toggle('sleeve-in-room',false);
      return;
    }
    const [a,b,c,d]=corners;
    const x = p => p.x ?? p[0], y = p => p.y ?? p[1];
    const sx=(x(b)-x(a)+x(c)-x(d))/200, sy=(y(b)-y(a)+y(c)-y(d))/200;
    const tx=(x(d)-x(a)+x(c)-x(b))/200, ty=(y(d)-y(a)+y(c)-y(b))/200;
    const matrix='matrix('+[sx,sy,tx,ty,x(a),y(a)].map(n=>n.toFixed(4)).join(',')+')';
    if (face._projection !== matrix) {face.style.transform=matrix;face._projection=matrix}
    if(face.hidden){face.hidden=false;body.classList.add('sleeve-in-room')}
  }
  let angleKey='';
  const lyric=byId('focusLyric');
  function pose(yaw,tilt,lift){
    const x=Math.max(-4,Math.min(4,Math.round(tilt*120)/10));
    const y=Math.max(-6,Math.min(6,Math.round(-yaw*95)/10));
    const rise=Math.round(-lift*20)/10;
    const key=x+'/'+y+'/'+rise;
    if(angleKey===key)return;
    angleKey=key;
    lyric.style.setProperty('--exhibit-turn',y+'deg');
    lyric.style.setProperty('--exhibit-tilt',x+'deg');
    lyric.style.setProperty('--exhibit-lift',rise+'px');
  }
  // InterfaceShell creates the disclosures on document readiness. Keep their
  // native event owners and scroll just this group, leaving both ends reachable.
  window.addEventListener('DOMContentLoaded', () => {
    const groups = rail.querySelector('.sidebar-actions');
    const design = byId('listeningToolsDock');
    if (design) groups.prepend(design);
    groups.addEventListener('toggle', event => {
      const section = event.target;
      if (!section.open || !section.matches('details') || !section.contains(document.activeElement)) return;
      const frame = groups.getBoundingClientRect(), bounds = section.getBoundingClientRect();
      if (bounds.bottom > frame.bottom) {
        groups.scrollTop += Math.min(bounds.top - frame.top, bounds.bottom - frame.bottom) + 1;
      }
    }, true);
  }, {once:true});
  function setupTuning(){
    const settings=byId('openPanel');
    // A single visual language for settings, type and layers. Keep the
    // controls as native buttons so popovers can return keyboard focus.
    settings.innerHTML='<svg class="ui-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="m9.7 3 .6-1h3.4l.6 1 .5 1.8 1.8 1 2.1-.4 1 .5 1.7 3-.3 1-1.6 1.5v1.9l1.6 1.5.3 1-1.7 2.9-1 .5-2.1-.4-1.8 1-.5 1.7-.6.5h-3.4l-.6-.5-.5-1.7-1.8-1-2.1.4-1-.5-1.7-2.9.3-1 1.6-1.5v-1.9L2.9 9.9l-.3-1 1.7-3 1-.5 2.1.4 1.8-1Z"/><circle cx="12" cy="12.3" r="3.4"/></svg>';
    const group=document.createElement('div');
    group.id='duetTuning';
    group.setAttribute('role','group');
    group.setAttribute('aria-label','播放快调');
    for(const [type,id,label,description,path] of [
      ['lyrics','duetTuneLyrics','歌词','字体、出现方式、舞台与镜头','M4 8V5h16v3M12 5v14m-3 0h6'],
      ['visual','duetTuneVisual','画面','场景、材质与动效','m3 7 9-4 9 4-9 4ZM3 12l9 4 9-4M3 17l9 4 9-4']
    ]){
      const button=document.createElement('button');
      button.id=id;
      button.type='button';
      button.className='icon-button';
      button.title=label+'快调 · '+description;
      button.setAttribute('aria-haspopup','dialog');
      button.setAttribute('aria-label',label+'快调');
      button.innerHTML='<svg class="ui-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>'+label;
      if(type==='visual')window.PlayerTuning.prepareVisual(button);
      button.onclick=()=>{
        navigation(false);
        noteUserActivity();
        window.PlayerTuning.open(type,button);
      };
      group.append(button);
    }
    settings.before(group);
  }
  function switchMode(button){
    navigation(false);
    noteUserActivity();
    const target=button.dataset.duet;
    if (state.lyricStage && target!=='lyrics') state.lyricStageReturnFocus=button;
    // The stage button already owns the renderer’s F / return action.
    if (target==='stage') return;
    void ListeningDesign.go(target);
  }
  function install(){
    if(installed)return;
    const controls = document.querySelector('.transport-utilities');
    const pinButton = document.createElement('button');
    pinButton.type='button';pinButton.className='control small';pinButton.id='duetPin';
    pinButton.innerHTML='<svg class="ui-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12l-2 3v5l3 4H5l3-4V7ZM12 16v5"/></svg>';
    controls.append(pinButton);
    pinButton.onclick=()=>PlaybackPreferences.set('autoHide',!state.autoHide);
    byId('spaceMenu').setAttribute('aria-label','音乐空间，切换六种播放视图和场景舞台');
    byId('spaceMenu').title='音乐空间 · 标准、沉浸、歌词、舞台、唱片、拼贴';
    const library = byId('roomBack');
    library.title='打开本地曲库';
    library.innerHTML='<svg viewBox="0 0 24 24" class="ui-glyph" aria-hidden="true"><path d="M4 5v14M8.5 5v14M13 5v14m3-14 4 14"/></svg><span>音乐库</span>';
    library.setAttribute('aria-label','打开本地曲库');
    byId('duetNav').title='导航 · 曲库、在线音乐、歌单与工具';
    for(const id of ['likeButton','previous','play','next','queueButton','volumeMute']){
      const el=byId(id);
      const syncLabel=()=>{el.title=el.getAttribute('aria-label')||el.title};
      syncLabel();new MutationObserver(syncLabel).observe(el,{attributes:true,attributeFilter:['aria-label']});
    }
    installed=true;
    const mark = gate.querySelector('svg').cloneNode(true);
    document.querySelector('.titlebar .brand-mark').append(mark);
    gate.onclick=e=>navigation(!hasNav(),!e.detail);
    setupTuning();
    modeButtons.forEach(button=>button.addEventListener('click',()=>switchMode(button),true));
    modes.addEventListener('keydown',event=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing)return;
      const i=modeButtons.indexOf(event.target),n=modeButtons.length;
      const next={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[event.key];
      if(i<0||next===undefined)return;
      event.preventDefault();
      event.stopPropagation();
      if(event.repeat||next===i)return;
      modeButtons[next].focus({preventScroll:true});
      modeButtons[next].click();
    });
    // A rail changes the usable stage width. Keep a target under the pointer
    // until its click (or drag) finishes, including the projected album face.
    // Test outside clicks against the menu that was already open at capture.
    // Closing a sheet can reopen this menu and focus its original button
    // during the same click. Let that event finish without dismissing it.
    const outside=new WeakSet();
    document.addEventListener('click',e=>{
      if(hasNav()&&!e.target.closest('#duetNav,.sidebar,.titlebar-tools,.room-toolbar,#nightMenu,.transport,[popover],#lyricStage,#vinylRoom,#collageTools'))outside.add(e);
    },true);
    document.addEventListener('click',e=>{
      if(outside.has(e)&&hasNav())navigation(false);
    });
    rail.addEventListener('keydown',e=>{
      if(!hasNav()||e.altKey||e.ctrlKey||e.metaKey||e.isComposing||e.target.matches('input,select,textarea'))return;
      const summary=e.target.closest('summary');
      if(summary&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){
        e.preventDefault();e.stopPropagation();
        if(summary.parentNode.open!==(e.key==='ArrowRight'))summary.click();
        return;
      }
      const grid=!body.classList.contains('nav-rail')&&e.target.closest('nav');
      if(grid&&['ArrowLeft','ArrowRight'].includes(e.key)){
        const entries=[...grid.querySelectorAll('button.nav-item:enabled')],index=entries.indexOf(e.target);
        if(index>=0){
          e.preventDefault();e.stopPropagation();
          entries[(index+(e.key==='ArrowLeft'?-1:1)+entries.length)%entries.length]?.focus();
        }
        return;
      }
      if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
      const group=e.target.closest('nav,.sidebar-actions,.titlebar-tools,.navigation-history,#sidebarSettings')?rail:null;
      if(!group)return;
      const items=[...group.querySelectorAll('button:enabled,summary')].filter(b=>b.getClientRects().length&&
        b.checkVisibility({visibilityProperty:true})&&(b.matches('summary')||!b.closest('details:not([open])')));
      // The DOM also supports the persistent rail. Traverse the open
      // player's menu in visual row order without moving its controls.
      if(!body.classList.contains('nav-rail')){
        const positions=new Map(items.map(b=>[b,b.getBoundingClientRect()]));
        items.sort((a,b)=>{const x=positions.get(a),y=positions.get(b);return Math.abs(x.top-y.top)<6?x.left-y.left:x.top-y.top});
      }
      const i=items.indexOf(e.target),n=items.length;
      if(i<0)return;
      e.preventDefault();e.stopPropagation();
      items[e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowDown'?1:-1)+n)%n].focus();
    },true);
    rail.addEventListener('click',e=>{
      if(e.target.closest('.nav-item,#sidebarSettings,#pageBack,#pageForward'))navigation(false);
    });
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&hasNav()&&!document.querySelector('dialog:modal,[popover]:popover-open:not(#moteLayer)')&&!window.SurfaceSystem?.activeModal()){
        e.preventDefault();e.stopPropagation();navigation(false,true);
      }
    },true);
    new MutationObserver(sync).observe(body, {attributes:true,attributeFilter:['data-view','data-single-mode','data-playback-view','data-scene']});
    byId('coverWrap').title=face.title;
    bindCoverGestures(face,(x,y)=>window.ExhibitScenes?.slide(x,y));
    sync();
    updateAdaptivePlayerLayout();
  }
  window.ListeningShell={sync,install,cover,reserveSleeve,coverMoving,pin,navigation,settleNavigation,hasNav,pose};

})();

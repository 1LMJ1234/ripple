/* Keyboard and pointer entry points share the same action names, routes and
   key legend. Search text and local music results live only in the open sheet. */
(() => {
  'use strict';
  const by=id=>document.getElementById(id);
  const make=(tag,text)=>{
    const node=document.createElement(tag);
    if(text!=null)node.textContent=text;
    return node;
  };
  const shortcuts=[
    ['常用',[
      ['toggle-play','播放或暂停','Space'],['change','上一首 / 下一首','← / →'],
      ['level','调高 / 调低音量','+ / −'],['mute','静音或恢复音量','M'],['like','收藏或取消收藏','L'],
      ['desktop-lyrics','显示或隐藏桌面歌词','D'],['stage-quick','歌词舞台与快调','F']
    ]],
    ['页面与搜索',[
      ['commands','打开或关闭操作中心','Ctrl Shift P'],['library-search','搜索本地曲库','Ctrl K'],
      ['find','查找当前内容','Ctrl F','曲库、在线、歌单、队列或歌词'],
      ['find-all','从曲库、在线或歌单搜索全部','Ctrl Shift F'],
      ['page-back','返回上一页','Alt ←'],['page-forward','前进一页','Alt →'],
      ['settings-listen','打开聆听设置','Ctrl ,'],['guide','显示或关闭快捷键表','?'],
      ['tab','下一个 / 上一个控件','Tab / Shift Tab'],['dismiss','退出当前层或清空搜索','Esc']
    ]],
    ['播放模式',[
      ['standard','标准','Alt 1'],['immersive','沉浸','Alt 2'],['reading','歌词阅读','Alt 3'],
      ['stage','歌词舞台','Alt 4'],['record','唱片室','Alt 5'],['collage','队列拼贴','Alt 6'],
      ['arrows','调节音量，阅读时滚动歌词','↑ / ↓'],['scroll','阅读时翻页','PageUp / PageDown'],
      ['scroll-end','阅读时前往首句或末句','Home / End'],
      ['jump','在歌词查找中从此句播放','Ctrl Enter']
    ]],
    ['队列与拼贴',[
      ['poster-move','移动选歌','← ↑ ↓ →','封面墙或队列拼贴'],
      ['poster-find','筛选队列拼贴','/','也可以直接输入歌名，Esc 清除'],
      ['poster-play','播放选中歌曲','Enter'],['move','移动队列中的歌曲','Alt ↑ / Alt ↓'],
      ['remove','移除队列中选中的一首','Delete'],
      ['undo','撤销队列操作','Ctrl Z'],['redo','重做队列操作','Ctrl Y / Ctrl Shift Z']
    ]],
    ['歌词工坊',[
      ['stamp','给当前歌词打点','Space'],['undo-stamp','撤销打点','Ctrl Z']
    ]]
  ];
  const legend=new Map(shortcuts.flatMap(([,keys])=>keys.map(([id,,key])=>[id,key])));
  const iconPaths={
    player:'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18M10 8l6 4-6 4Z',
    library:'M4 4v16m5-16v16m4-15 4-1 4 15-4 1Z',
    online:'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18M3 12h18M12 3Q4 12 12 21Q20 12 12 3',
    mine:'M3 5h13M3 10h10M3 15h6M16 17V9l5-1v3l-5 1M16 17a3 2.6 0 1 0 0 .1',
    queue:'M3 6h18M3 12h9M3 18h9M16 10l6 4-6 4z',
    tune:'M4 8h4m5 0h7M4 16h7m5 0h4M8 8a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M11 16a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
    track:'M8 17V6l12-3v11M8 10l12-3M8 17a3 3 0 1 1-3-3h3M20 14a3 3 0 1 1-3-3h3',
    left:'M4 12h16M10 6l-6 6 6 6',right:'M4 12h16m-6-6 6 6-6 6',
    clock:'M5 6a9 9 0 1 1-2 8M5 2v5h5M12 7v5l3 2',
    add:'M12 4v16M4 12h16',next:'M9 5l7 7-7 7',
    size:'M3 5h18v14H3ZM12 11h6v5h-6z',
    night:'M19 15A9 9 0 0 1 9 3a9 9 0 1 0 10 12ZM17 3v6m-3-3h6',
    type:'M4 8V5h16v3M12 5v14m-3 0h6',
    art:'m3 7 9-4 9 4-9 4-9-4ZM3 12l9 4 9-4M3 17l9 4 9-4',
    stats:'M4 20v-6m5 6V4m6 16V8m5 12V2',
    heart:'M12 20C10 18 3 14 3 9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 5-7 9-9 11Z',
    speaker:'M3 10h4l5-5v14l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14',
    search:'M10 17a7 7 0 1 0 0-14 7 7 0 1 0 0 14ZM15 15l6 6'
  };
  function glyph(name){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',iconPaths[name]||iconPaths.player);
    svg.append(path);
    return svg;
  }

  const groups=[
    ['常用',[
      ['queue','播放队列','queue','接下来播放 下一首 up next 待播 历史'],
      ['tune-lyrics','歌词快调','type','改歌词 排布 字体'],
      ['tune-visual','画面快调','art','换场景 封面大小 外观 材质 画面'],
      ['settings','全部设置','tune','声音与视觉设置 场景 音效 eq 主题 主页'],
      ['toggle-play','播放或暂停','player','play pause'],
      ['continue','继续上次聆听','clock','继续播放 断点 恢复 resume']
    ]],
    ['浏览',[
      ['player','正在播放','player','打开正在播放 player 返回'],
      ['library','本地曲库','library','音乐库 打开本地曲库 搜索 library'],
      ['online','在线音乐','online','搜索在线音乐 网易云 qq 酷狗'],
      ['mine','我的歌单','mine','打开我的歌单 收藏 playlist'],
      ['page-back','返回上一页','left','导航 back'],
      ['page-forward','前进一页','right','下一页 导航 forward']
    ]],
    ['播放与桌面',[
      ['lyrics','切换歌词舞台','type','沉浸 lyric 打开歌词舞台'],
      ['desktop-lyrics','切换桌面歌词','size','悬浮 置顶 desktop'],
      ['mini-player','迷你播放器','size','桌面 小窗 mini'],
      ['like','收藏或取消收藏','heart','喜欢'],
      ['mute','静音或恢复音量','speaker','mute'],
      ['sleep-mode','睡前模式','night','定时 白噪音 夜间 睡觉'],
      ['creative-studio','氛围工坊','art','桌面 壁纸 创作 海报 画笺 导出'],
      ['lyric-workshop','歌词工坊','type','打点 编辑歌词']
    ]],
    ['曲库工具',[
      ['import','导入音乐文件','add','音频 文件夹 import'],
      ['radio','音乐电台','speaker','推荐 智能 radio'],
      ['listening-stats','听歌足迹','stats','收听统计 报告'],
      ['smart-playlists','智能歌单','mine','规则 筛选'],
      ['library-checkup','曲库体检','search','重复 缺封面']
    ]]
  ];
  const settingsAliases={
    'audio.lab':['sound-lab','声音 环绕 5.1 设备 听感 低音 夜间 立体声 空间 卡拉OK 人声'],
    'visual.saved':['personal-atmospheres','我的 氛围 方案 场景 保存 对比 atmosphere'],
    'tools.remote':['remote-control','二维码 局域网'],
    'tools.integration':['system-integration','托盘 迷你播放器'],
    'tools.backup':['backup-settings','备份或恢复设置 backup']
  };
  function choices(){
    const list=[];
    for(const [group,rows] of groups)for(const [id,title,icon,keywords] of rows){
      list.push({id,title,icon,keywords,group,scope:'run'});
    }
    for(const entry of UiLayout.catalog()){
      const [id,extra]=settingsAliases[entry.key]||['destination:'+entry.id,''];
      const group=entry.category||'设置';
      if(entry.key==='listening.studio'&&window.ListeningStudio?.ready){
        const sections=ListeningStudio.sections();
        for(const [name,keywords] of SettingsCatalog.studioSearch){
          if(!sections.includes(name))continue;
          list.push({id:'studio:'+name,entry,group,scope:'edit',title:name,keywords,detail:group});
        }
      }
      list.push({id,entry,group,scope:'edit',title:entry.label,detail:entry.detail,
        keywords:[entry.keywords,entry.group,extra].join(' ')});
    }
    return list;
  }

  // Keep only six local matches. The outer index belongs to the library:
  // spelling changes, alternate spacing and title updates use its invalidation.
  function songs(terms){
    const matches=[[],[],[]],limit=6;
    for(const track of state.tracks){
      if(!LibrarySearch.matches(indexedLibraryText(track),terms))continue;
      const name=LibrarySearch.fold(track.title);
      const rank=!terms.length||name.startsWith(terms[0])?0:LibrarySearch.matches(name,terms)?1:2;
      if(matches[rank].length<limit)matches[rank].push(track);
      if(matches[0].length===limit)break;
    }
    return matches.flat().slice(0,limit).map((track,i)=>({
      id:'track:'+i,trackId:track.id,scope:'track',group:'本地歌曲',icon:'track',
      title:track.title||'未命名歌曲',detail:[track.artist,track.album].filter(Boolean).join(' · ')||'本地音乐'
    }));
  }
  function rank(item,terms){
    if(!terms.length)return 0;
    const title=LibrarySearch.fold(item.title);
    if(title===terms.join(''))return 0;
    if(LibrarySearch.matches(title,terms))return title.startsWith(terms[0])?1:2;
    const text=LibrarySearch.text([item.title,item.keywords,item.detail,item.group]);
    return LibrarySearch.matches(text,terms)?3:Infinity;
  }

  let center,guideSheet,input,list,scope,selected,inventory=[],matches=new Map(),rows=[];
  function select(index,scroll=true){
    const mark=(row,value)=>{
      row?.classList.toggle('selected',value);
      row?.setAttribute('aria-selected',String(value));
    };
    mark(rows[selected],false);
    selected=index;
    const row=rows[index];
    mark(row,true);
    if(row){
      input.setAttribute('aria-activedescendant',row.id);
      if(scroll)row.scrollIntoView({block:'nearest',behavior:'instant'});
    }else input.removeAttribute('aria-activedescendant');
  }
  function keyCaps(value){
    const holder=make('span');
    holder.className='key-caps';
    for(const word of value.split(' '))holder.append(word==='/'?make('span','/'):make('kbd',word));
    return holder;
  }
  function option(item){
    const row=make('button');
    row.type='button';row.tabIndex=-1;
    row.id='command-option-'+rows.length;
    row.dataset.command=item.id;
    row.setAttribute('role','option');
    row.setAttribute('aria-selected','false');
    const copy=make('span');
    copy.append(make('strong',item.title));
    if(item.detail)copy.append(make('small',item.detail));
    const icon=item.entry?UiWorkflow.shortcutIcon(item.entry):null;
    row.append(icon||glyph(item.icon),copy);
    if(legend.has(item.id))row.append(keyCaps(legend.get(item.id)));
    else if(item.scope==='track')row.append(make('small','播放'));
    else row.append(glyph('next'));
    rows.push(row);matches.set(item.id,item);
    return row;
  }

  function filter(){
    if(!center.visible())return;
    const query=input.value.trim(),terms=LibrarySearch.terms(query);
    const found=scope==='track'?[]:inventory
      .filter(item=>scope==='all'||scope===item.scope)
      .map(item=>{
        const entry=item.entry&&SettingsCatalog.locate(item.entry,query);
        if(entry?.focus)item={...item,entry,title:entry.label,detail:entry.detail,keywords:entry.keywords};
        return {item,order:rank(item,terms)};
      }).filter(hit=>isFinite(hit.order));
    if((scope==='track'||scope==='all'&&terms.length) && (terms.length||!query)){
      for(const item of songs(terms))found.push({item,order:rank(item,terms)});
    }
    // Sort whole groups by their best match, then their rows. A title match
    // must precede a keyword hit even if its source appeared last on startup.
    const buckets=new Map();
    for(const {item} of found.sort((a,b)=>a.order-b.order)){
      if(!buckets.has(item.group))buckets.set(item.group,[]);
      buckets.get(item.group).push(item);
    }
    rows=[];matches.clear();
    const fragment=document.createDocumentFragment();
    for(const [name,items] of buckets){
      const host=make('div'),heading=make('p',name);
      host.setAttribute('role','group');
      heading.id='command-group-'+rows.length;
      heading.className='command-group';
      host.setAttribute('aria-labelledby',heading.id);
      heading.setAttribute('role','presentation');
      host.append(heading,...items.map(option));
      fragment.append(host);
    }
    list.replaceChildren(fragment);
    list.scrollTop=0;
    by('commandClear').hidden=!input.value;
    by('commandEmpty').hidden=!!rows.length;
    by('commandEmpty').textContent=scope==='track'?(query?'本地曲库没有匹配的歌曲':'曲库中还没有歌曲'):
      '没有匹配的结果，试试“歌词字体”或“均衡器”';
    by('commandResultCount').textContent=scope==='track'&&!query?'本地歌曲':rows.length+' 项';
    select(0,false);
  }
  function choose(next){
    scope=next;
    for(const b of by('commandScope').querySelectorAll('button')){
      b.setAttribute('aria-pressed',String(b.dataset.scope===scope));
    }
    filter();
    center.placeFocus();
  }
  function commandKey(e){
    if(e.isComposing||e.keyCode===229||e.defaultPrevented)return;
    if(e.key==='Escape'){
      e.preventDefault();e.stopPropagation();center.close();return;
    }
    if(!rows.length||e.ctrlKey||e.altKey||e.shiftKey||e.metaKey)return;
    if(e.key==='Enter'){
      e.preventDefault();
      if(!e.repeat)run(rows[selected].dataset.command);
      return;
    }
    const length=rows.length;
    let next=selected;
    if(e.key==='ArrowUp')next=(selected+length-1)%length;
    else if(e.key==='ArrowDown')next=(selected+1)%length;
    else if(e.key==='PageUp'||e.key==='PageDown'){
      const page=Math.max(1,Math.floor(list.clientHeight/rows[selected].offsetHeight)-1);
      next=Math.min(length-1,Math.max(0,selected+page*(e.key==='PageUp'?-1:1)));
    }else if(!input.value&&e.key==='Home')next=0;
    else if(!input.value&&e.key==='End')next=length-1;
    else return;
    e.preventDefault();
    select(next);
  }
  function tune(type){
    if(state.activeView!=='player')switchView('player');
    window.ListeningShell?.navigation(false);
    noteUserActivity();
    PlayerTuning.open(type,by(type==='visual'?'duetTuneVisual':'duetTuneLyrics'));
  }
  function studio(page){
    switchView('library');
    FeatureStudios.visit(page);
  }
  const actions={
    player:()=>switchView('player'),library:()=>switchView('library'),mine:()=>switchView('mine'),online:()=>switchView('online'),
    'page-back':()=>UiNavigation.move(-1),'page-forward':()=>UiNavigation.move(1),
    'tune-lyrics':()=>tune('lyrics'),'tune-visual':()=>tune('visual'),
    'toggle-play':()=>togglePlay(),continue:()=>continueLastListeningSession(),queue:()=>openPlayQueue(),
    lyrics:()=>toggleLyricStage(),'desktop-lyrics':()=>toggleDesktopLyrics(),
    like:()=>toggleLike(),mute:()=>toggleMute(),
    'creative-studio':()=>CreativeStudio.open(),'sound-lab':()=>SoundLab.open(),
    'mini-player':()=>window.IntegrationUI?.toggleMini(),settings:origin=>UiLayout.openHome(origin),
    'personal-atmospheres':origin=>UiLayout.openDestination('visual.saved',{origin,focus:'#personalAtmosphereName'}),
    'backup-settings':origin=>UiLayout.openDestination('tools.backup',{origin}),
    'remote-control':origin=>UiLayout.openDestination('tools.remote',{origin}),
    'system-integration':origin=>UiLayout.openDestination('tools.integration',{origin}),
    'listening-stats':()=>studio('statsStudio'),'smart-playlists':()=>studio('smartStudio'),
    'library-checkup':()=>studio('checkupStudio'),'sleep-mode':()=>window.SleepMode?.toggle(),
    'lyric-workshop':()=>window.LyricWorkshop.open(),
    import:()=>importFiles(),radio:()=>{switchView('library');openAiRadio()}
  };
  const inPlace=new Set(['toggle-play','desktop-lyrics','like','mute','mini-player']);
  function run(id){
    if(!id)return;
    let origin=center.origin||by('commandCenterButton');
    const item=matches.get(id);
    guideSheet.close();
    if(id.startsWith('track:')){
      if(!center.visible()||item?.trackId==null)return;
      if(!state.tracks.some(t=>t.id===item.trackId)){
        filter();toast('歌曲已移出曲库，已更新搜索结果');center.placeFocus();return;
      }
    }
    center.close();
    if(!inPlace.has(id)){
      // Esc simply returns to the suspended control. Only an accepted
      // destination may dismiss the underlying editor or drawer.
      if(by('trackDetailOverlay').classList.contains('show'))closeTrackDetail();
      if(by('queueDrawer').classList.contains('open'))closePlayQueue();
      if(by('effectPanel').classList.contains('open')&&!item?.entry&&!id.startsWith('destination:'))closePanel();
      if(!origin?.isConnected||origin.closest('[inert]'))origin=document.activeElement;
    }
    if(id.startsWith('track:')){
      const index=state.tracks.findIndex(t=>t.id===item.trackId);
      if(index>=0){selectTrack(index,true);switchView('player')}
    }else if(id.startsWith('destination:')){
      if(!UiLayout.openDestination(id.slice('destination:'.length),{origin,focus:item?.entry?.focus}))toast('此设置在当前模式下不可用');
    }else if(id.startsWith('studio:')){
      const name=id.slice(7);
      if(ListeningStudio.sections().includes(name))ListeningStudio.openMenu(name,true,origin);
      else toast('此设置在当前模式下不可用');
    }else if(Object.hasOwn(actions,id))void actions[id](origin);
  }

  function drawKeys(){
    const query=by('shortcutFilter').value.trim().toLowerCase().replace(/\s/g,'');
    const table=by('shortcutKeys').querySelector('table');
    table.querySelectorAll('tbody').forEach(group=>group.remove());
    for(const [title,bindings] of shortcuts){
      const body=make('tbody');
      for(const [,label,value,hint] of bindings){
        const combo=value.replace(/\s/g,'').toLowerCase();
        const text=[title,label,hint,combo,combo.replace(/−/g,'-'),combo.replace(/space/g,'空格')].join(' ').toLowerCase();
        if(query&&!text.includes(query)&&!(query.length>1&&combo.includes(query.replace(/\+/g,''))))continue;
        const row=make('tr'),copy=make('td',label),keys=make('td');
        if(hint)copy.append(make('small',hint));
        keys.append(keyCaps(value));
        row.append(copy,keys);body.append(row);
      }
      if(!body.children.length)continue;
      const head=make('tr'),cell=make('th',title);
      cell.scope='rowgroup';cell.colSpan=2;
      head.append(cell);body.prepend(head);table.append(body);
    }
    by('noKeys').hidden=!!table.tBodies.length;
    by('shortcutKeys').scrollTop=0;
  }
  function guide(){
    if(guideSheet.visible())return;
    const origin=document.activeElement;
    window.SurfaceSystem?.dismissPopovers();
    guideSheet.open(origin,()=>{by('shortcutFilter').value='';drawKeys()});
  }
  function toggleGuide(){if(guideSheet.visible())guideSheet.close();else guide()}
  function open(){
    if(guideSheet.visible())guideSheet.close();
    if(center.visible()){center.placeFocus();return;}
    const origin=document.activeElement;
    window.SurfaceSystem?.dismissPopovers();
    center.open(origin,()=>{
      inventory=choices();
      input.value='';
      input.setAttribute('aria-expanded','true');
      choose('all');
    });
  }
  function purge(){
    input.value='';
    input.removeAttribute('aria-activedescendant');
    matches.clear();rows=[];inventory=[];
    list.replaceChildren();
  }
  function init(){
    input=by('commandSearch');list=by('commandList');
    center=ToolDialog.create('commandCenter',{
      closeButton:'#commandClose',first:'#commandSearch',fallback:'#commandCenterButton',bodyClass:'command-open',
      onClose(){
        input.setAttribute('aria-expanded','false');
        setTimeout(()=>{if(!center.visible())purge()},220);
      }
    });
    guideSheet=ToolDialog.create('shortcutOverlay',{
      closeButton:'#shortcutGuideClose',fallback:'#shortcutGuideButton',bodyClass:'shortcut-open'
    });
    by('commandCenterButton').addEventListener('click',open);
    by('commandKeys').addEventListener('click',guide);
    by('shortcutGuideButton').addEventListener('click',toggleGuide);
    by('shortcutFilter').addEventListener('input',drawKeys);
    by('shortcutFilter').addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!e.isComposing&&e.keyCode!==229){
        e.preventDefault();guideSheet.close();
      }
    });
    by('commandClear').addEventListener('click',()=>{input.value='';choose(scope)});
    by('commandScope').addEventListener('click',e=>{
      const button=e.target.closest('[data-scope]');
      if(button)choose(button.dataset.scope);
    });
    list.addEventListener('click',e=>run(e.target.closest('[data-command]')?.dataset.command));
    input.addEventListener('keydown',commandKey);
    input.addEventListener('input',e=>{if(!e.isComposing)filter()});
    input.addEventListener('compositionend',filter);
    document.addEventListener('ripple:privacy-changed',()=>{
      if(center.visible()){input.value='';choose('all')}else purge();
      if(guideSheet.visible()){by('shortcutFilter').value='';drawKeys()}
    });
  }
  window.PlayerCommands=Object.freeze({init,open,close:options=>center.close(options),filter,run,guide,
    dismissGuide:()=>guideSheet.close(),toggleGuide});
})();

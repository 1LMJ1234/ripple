/* An explicit pick is the only action that can contact a newly added provider. */
window.SourceBrowser=(()=>{
  'use strict';
  const C=window.SourceCatalog;
  const labels={mix:'一起搜',...C.byKey('label')};
  const mosaic={audius:['#ae5297','#372471'],archive:['#c88654','#633323'],radio:['#118582','#125078'],podcast:['#846fce','#3b2f81'],
    studio:['#789aac','#25394a'],direct:['#3d8e91','#105676'],feeds:['#ac7c43','#953d36'],webdav:['#4984b0','#204b77'],jellyfin:['#9856bb','#214b91'],
    navidrome:['#44977e','#195966'],netease:['#f76a5d','#ae292d'],qq:['#52b77e','#118763'],kugou:['#59baff','#2659da'],jamendo:['#ed8669','#924653']};
  const samples={
    commons:['贝多芬','肖邦','莫扎特','巴赫','德彪西'],openverse:['氛围','爵士','钢琴','吉他','电子'],
    audius:['ambient','lofi','piano','electronic','jazz'],archive:['Chopin','Bach','Beethoven','Debussy','Mozart'],
    podcast:['故事FM','声东击西','日谈公园','99% Invisible','Planet Money'],
    radio:['精选','中文','古典','爵士','氛围','钢琴','电子'],jamendo:['piano','jazz','classical','ambient']
  };
  const intro={
    netease:['网易云音乐','可直接搜索。连接账号后，按账号权限播放。'],
    qq:['QQ 音乐','可直接搜索。连接账号后，按账号权限播放。'],
    kugou:['酷狗音乐','可直接搜索，播放需要连接酷狗账号。'],
    navidrome:['我的音乐库','搜索自己的曲库，关键词仅发给你的服务器。'],
    audius:['听见独立音乐人','发现创作者允许公开播放的歌曲。'],
    archive:['留声与钢琴','寻找 Internet Archive 标注为公共领域或 CC0 的录音。'],
    commons:['听一场古典演奏','从维基共享查找公开的音乐录音，含作品与授权信息。'],
    openverse:['独立音乐人的作品','通过 Openverse 检索开放授权的音乐。Ripple 未经 Openverse 背书或认证。'],
    podcast:['落座，听个故事','按单集查找，喜欢的节目可以添加到 RSS 订阅。'],
    radio:['调到此刻','直连精选电台，或从 Radio Browser 搜索全球直播。'],
    jamendo:['独立创作','利用个人 Client ID 收听 Jamendo 音乐。']
  };
  const groups=[
    ['spoken','电台与播客','收听直播或订阅节目','radio'],
    ['private','私人曲库','连接家庭服务器或网盘','webdav'],
    ['music','其他音乐','独立音乐和公开录音','archive']
  ];
  let ready=false,profile={connected:{},saved:[]},activeFeed='',panel='',revision=0,busy=false,submitting=false;
  const escapes=s=>escapeHtml(String(s||''));
  const saved=id=>profile.saved.filter(e=>e.platform===id);
  const connected=id=>id==='navidrome'?NavidromeAccount.connected:C.get(id)?.saved?saved(id).length>0:!!profile.connected[id];
  const browsable=id=>id==='studio'||(['feeds','direct','jellyfin','webdav'].includes(id)&&connected(id));
  const folder=id=>id==='feeds'?activeFeed:'';
  function icon(id,index=0){
    const [a,b]=mosaic[id]||['#8c97a5','#465461'];
    const shape={
      audius:'<path d="M4 21 15 6l11 15H4Zm6-2 5-7 5 7Z" fill-rule="evenodd"/>',
      archive:'<path d="m4 10 11-6 11 6H4Zm1 14h20M7 13v8m5-8v8m6-8v8m5-8v8"/>',
      studio:'<path d="M6 13Q11 2 16 12T26 12M4 17Q9 7 14 17T24 17M3 21Q8 12 13 21T23 21"/>',
      radio:'<circle cx="15" cy="15" r="2.4" fill="currentColor"/><path d="M10 10a7 7 0 0 0 0 10m10-10a7 7 0 0 1 0 10M7 7a11 11 0 0 0 0 16M23 7a11 11 0 0 1 0 16"/>',
      podcast:'<rect x="11" y="4" width="8" height="14" rx="4"/><path d="M7 13a8 8 0 0 0 16 0m-8 8v5m-4 0h8"/>',
      feeds:'<circle cx="7" cy="23" r="1.4" fill="currentColor"/><path d="M6 6a18 18 0 0 1 18 18M6 12a12 12 0 0 1 12 12M6 18a6 6 0 0 1 6 6"/>',
      direct:'<path d="M11 10 14 7a6 6 0 0 1 9 9l-3 3M10 11l-3 3a6 6 0 0 0 9 9l3-3M11 19l8-8"/>',
      portal:'<circle cx="15" cy="15" r="11"/><path d="M4 15h22M15 4q-10 11 0 22 10-11 0-22Z"/>',
      webdav:'<path d="M5 11h20v12H5zm0 0 3-6h14l3 6M9 17h7m5 0h.2"/>',
      jellyfin:'<path d="M6 23Q6 14 15 4q9 10 9 19a26 26 0 0 1-18 0Z"/><path d="M12 19q1-4 3-6 2 2 3 6Z" fill="currentColor"/>'
    }[id];
    return '<i aria-hidden="true" class="source-icon" style="--a:'+a+';--b:'+b+';--i:'+index+'">'+(shape?
      '<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">'+shape+'</svg>':C.get(id)?.glyph||'♪')+'</i>';
  }
  function quick(key,term,label){
    return '<button type="button" data-pick="'+key+'" data-query="'+escapes(term)+'">'+escapes(label||term)+'</button>';
  }
  // DailyPicks falls back to an online chart when its local pool is empty.
  // Don't mount that fallback on startup, tab changes or source switches.
  function hasRecommendations(){
    return state.tracks.some(t=>t?.id&&t.title&&!t.live&&!t.sourceUnavailable&&!state.radioBlocked.has(t.id)&&
      (!t.source||t.source==='local'||(navigator.onLine&&C.mixed.includes(t.source))||
        (t.offlineAudio&&!['studio','podcast','feeds','radio','direct','webdav','jellyfin','navidrome'].includes(t.source))));
  }
  function drawHome({openChart=false}={}){
    const id=state.onlineSource;
    const box=$('#sourceHome'),isConnected=connected(id);
    // Returning to a loaded chart should keep its page and its local results.
    const shelf=id==='mix'&&box.querySelector('.picks')&&DailyPicks.inspect();
    const keepChart=shelf&&(shelf.pending||(shelf.tab!=='picks'&&shelf.count&&shelf.privacy===ExperienceTools.privateMode()));
    const welcome=id==='mix'&&!openChart&&!keepChart&&!hasRecommendations();
    const key=JSON.stringify([id,isConnected,profile.connected[id]||'',folder(id),saved(id).length,welcome]);
    if(box.dataset.signature===key)return;
    box.dataset.signature=key;
    DailyPicks.leave();
    SourceLight.reset();
    const notes=intro[id]||[labels[id],C.get(id)?.info||''];
    const cfg=C.get(id);
    // The short recommendation strip gets its light and ripples directly
    // from SourceLight. Keep the swept beam for the full panorama.
    const lantern=id==='mix'&&!welcome?'':'<span class="feature-glow"></span><span class="feature-beam"></span><span class="feature-glints"></span>';
    const trial='<button type="button" class="source-feature" data-original aria-label="播放 Ripple 原创试听曲 潮光手记">'+
      '<span class="feature-scene" aria-hidden="true">'+lantern+'</span>'+
      '<canvas class="feature-water" aria-hidden="true"></canvas>'+
      '<span class="feature-copy"><small>RIPPLE ORIGINAL</small><strong>潮光手记</strong><span>声场试听　·　00:54　·　FLAC</span></span>'+
      '<span class="feature-play"><svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.8Q4 1 5.7 2L14 7q1.7 1 0 2l-8.3 5Q4 15 4 13Z"/></svg> 播放原声</span></button>';
    if(welcome){
      box.innerHTML='<div class="source-showcase source-welcome">'+trial+
        '<section class="source-taster"><h3>今天想听什么？</h3>'+
        '<p>还没有可推荐的歌曲。先听一首本机原声，或在线找歌。</p>'+
        '<div><button type="button" data-focus-search>搜索音乐</button>'+
        '<button type="button" data-open-chart>查看网易云热歌榜</button></div>'+
        '<div class="source-suggestions"><span>点歌名一起搜</span>'+['晴天','茉莉花','喜欢你','夜曲'].map(q=>quick('mix',q)).join('')+'</div></section></div>';
      box.querySelector('[data-open-chart]').addEventListener('click',()=>{
        drawHome({openChart:true});
        resize();
        const button=box.querySelector('[data-shelf="hot"]');
        button.focus({preventScroll:true});
        // Private and offline sessions skip the automatic fallback. Let the
        // shelf handle the explicit action, including its normal offline hint.
        const shelf=DailyPicks.inspect();
        if(!shelf.pending&&shelf.tab!=='hot')button.click();
      });
    }else if(id==='mix'){
      DailyPicks.mount(box,trial);
    }else{
      const setup=cfg?.setup||id==='navidrome';
      const manage='<button type="button" data-manage="'+id+'">'+(isConnected?'管理音源':cfg.saved?'添加地址':'连接音源')+'</button>';
      let actions=setup&&!isConnected?manage:(samples[id]||[]).map(q=>quick(id,q)).join('');
      if(!actions)actions=browsable(id)?quick(id,'','浏览曲库'):'<button type="button" data-focus-search>输入关键词</button>';
      if(setup&&isConnected)actions+=manage;
      if(cfg.account&&id!=='navidrome')actions+='<button type="button" data-official="'+id+'">账号与权限</button>';
      box.innerHTML='<div class="source-showcase">'+trial+'<section class="source-taster">'+icon(id)+'<h3>'+notes[0]+'</h3><p>'+notes[1]+'</p><div>'+actions+'</div></section></div>';
    }
  }
  function sync(){
    if(!ready)return;
    const id=state.onlineSource,cfg=C.get(id);
    const choice=$('#sourceChoices');
    const keys=id==='mix'||C.mixed.includes(id)?['mix',...C.mixed]:['mix',id];
    if(choice.dataset.keys!==keys.join(',')){
      choice.innerHTML=keys.map(key=>'<button type="button" data-pick="'+key+'"><span>'+labels[key]+'</span><small hidden></small></button>').join('');
      choice.dataset.keys=keys.join(',');
    }
    scopes();
    MusicSearch.syncScopes();
    $('#sourceSummary').textContent=id==='mix'?'同时搜索三个平台':labels[id]+(cfg.private?' · 私人曲库':cfg.local?' · 离线可听':'');
    OnlineWorkspace.field();
    const manager=$('#sourceManage');
    manager.hidden=!(cfg?.setup||id==='navidrome');
    manager.textContent=id==='feeds'?'切换订阅':connected(id)?'管理':'添加';
    $('#onlineView').dataset.source=id;
    sectionChanged(OnlineWorkspace.section());
  }
  let layoutFrame=0;
  function sectionChanged(next){
    if(!ready)return;
    cancelAnimationFrame(layoutFrame);layoutFrame=0;
    $('#sourceHomeButton').hidden=next!=='discover'||state.onlineSource==='mix';
    if(next!=='discover'||state.activeView!=='online'){DailyPicks.leave();return;}
    drawHome();
    // The destination is still being mounted. Read the actual shelf width
    // once all navigation writes have settled, before restoring its scroll.
    layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;resize()});
  }
  function scopes(session=null,source=''){
    const choice=$('#sourceChoices');
    if(!choice)return;
    choice.setAttribute('aria-label',session?'按平台筛选本次结果':'常用音源');
    for(const button of choice.querySelectorAll(':scope > button[data-pick]')){
      const id=button.dataset.pick,active=id===(source||state.onlineSource);
      const counter=button.querySelector('small'),show=!!session&&id!=='mix';
      const problem=show&&session.errors[id],busy=show&&session.pending.has(id);
      const count=show?session.groups[id]?.length||0:0;
      const title=id==='mix'?(session?'显示全部平台':'同时搜索 '+C.mixed.map(k=>labels[k]).join('、')):
        !session?C.get(id)?.hint:labels[id]+' · '+(busy?'搜索中':problem||count+' 条结果');
      const caption=show?(busy?'…':problem?'!':String(count)):'';
      if(counter.textContent!==caption)counter.textContent=caption;
      counter.hidden=!show;
      button.classList.toggle('unavailable',!!problem);
      button.title=title||labels[id];
      button.setAttribute('aria-pressed',String(active));
      button.setAttribute('aria-label',show?title:labels[id]);
    }
  }
  function pick(id,query,feed){
    if(id==='all')id='mix';
    if(id==='navidrome'&&!connected(id))return openNavidromeDialog();
    if(C.get(id)?.setup&&!connected(id))return show(id);
    if(id==='feeds')activeFeed=feed||activeFeed||saved('feeds')[0]?.id||'';
    const input=$('#onlineSearch');
    input.value='';
    if(id==='mix'&&query===undefined)state.onlineChart='';
    const promise=selectOnlineSource(id,{query:query||''});
    if(!query&&!browsable(id)){
      // Picking a category opens its introduction. A source switch beside
      // the search box stays in the composer, including an empty query.
      if(query===undefined)OnlineWorkspace.select('discover');
      else OnlineWorkspace.select('search',{focus:true});
    }
    return promise;
  }
  async function refresh(){
    const request=++revision;
    const data=await window.ripple.catalogStatus().catch(()=>null);
    if(data?.ok&&revision===request){
      profile=data;
      if(!saved('feeds').some(e=>e.id===activeFeed))activeFeed=saved('feeds')[0]?.id||'';
      sync();
    }
    return profile;
  }
  async function original({stay=false}={}){
    if(!profile.original)await refresh();
    if(!profile.original)return toast('本机原声暂时不可用');
    await playOnlineTrack(profile.original,null,{stay});
  }
  function recover(query,failures){
    const current=state.onlineSource;
    if(C.has(current)&&!state.onlineRows.length&&!failures[current]){
      const area=$('#onlineStatus');
      area.textContent=area.textContent.replace(/^没有找到匹配的歌曲/,C.emptyHint(current,!!query));
    }
    if(!query||current!=='all'&&!C.publicSearch.includes(current))return;
    const affected=C.publicSearch.filter(key=>(key===current||current==='all')&&failures[key]);
    if(!affected.length)return;
    const area=$('#onlineStatus'),info=document.createElement('span'),buttons=document.createElement('span');
    info.className='source-result-summary';
    info.textContent=area.textContent;
    info.title=affected.map(key=>labels[key]+' · '+failures[key]).join('\n');
    buttons.className='source-external';
    for(const id of affected){
      const button=document.createElement('button');
      button.type='button';
      button.textContent=labels[id]+'官网 ↗';
      button.title='在浏览器用 '+labels[id]+' 搜索「'+query+'」';
      button.addEventListener('click',async()=>{
        if(!button.isConnected||state.onlineSource!==current)return;
        const ok=await window.ripple.catalogPortal(id,query).catch(()=>false);
        if(!ok)toast('暂时无法打开浏览器');
      });
      buttons.append(button);
    }
    area.replaceChildren(info,buttons);
  }
  function hint(item){
    const text=C.searchHint(item,state.authFlow.statuses[item.platform]);
    return '<span data-source-hint>'+(text?' · '+escapes(text):'')+'</span>';
  }
  // Never make a song lookup block the result list. A cover belongs to the
  // platform and ID, not to the position the row used to occupy.
  const artRequests=new WeakSet();
  function thumbnail(item,size=160){
    if(!item.coverUrl)return RecordArt.artwork({id:item.platform+':'+item.id});
    return item.platform==='netease'&&/^https:\/\/[a-z0-9-]+\.music\.126\.net\/[^?#]+$/i.test(item.coverUrl)
      ?item.coverUrl+'?param='+size+'y'+size:item.coverUrl;
  }
  function showCovers(items){
    const changed=new Set(items);
    state.onlineRows.forEach((item,i)=>{
      if(!changed.has(item))return;
      const image=document.querySelector('#onlineList [data-online="'+i+'"] img.online-cover');
      if(!image)return;
      const src=thumbnail(item);
      if(image.getAttribute('src')===src)return;
      delete image.dataset.fallback;image.src=src;
    });
    if(changed.size)window.RoomExperience?.refreshGallery('online');
  }
  function coverReady(track){
    if(!C.mixed.includes(track.source)||!/^https?:\/\//i.test(track.coverSourceUrl||''))return;
    const item=state.onlineRows.find(x=>x.platform===track.source&&x.id===track.onlineId);
    if(item&&item.coverUrl!==track.coverSourceUrl){
      item.coverUrl=track.coverSourceUrl;showCovers([item]);
    }
  }
  function hydrate(rows){
    if(!navigator.onLine||!['mix','netease'].includes(state.onlineSource)||!window.ripple.netDetail)return;
    const missing=rows.filter(t=>t.platform==='netease'&&!t.coverUrl&&/^\d{1,15}$/.test(t.id)&&!artRequests.has(t)).slice(0,12);
    if(!missing.length)return;
    const seq=state.onlineSeq,epoch=cacheEpoch('online');
    const current=()=>seq===state.onlineSeq&&isCacheEpochCurrent('online',epoch);
    missing.forEach(t=>artRequests.add(t));
    setTimeout(async()=>{
      if(!current()||!navigator.onLine)return;
      const reply=await window.ripple.netDetail({ids:missing.map(t=>String(t.id))}).catch(()=>null);
      if(!current()||!reply?.covers)return;
      const found=missing.filter(t=>!t.coverUrl&&reply.covers[t.id]);
      for(const item of found)item.coverUrl=reply.covers[item.id];
      showCovers(found);
    },100);
  }
  function extra(item){
    const album=escapes(item.album||'—');
    if(!item.canSubscribe&&!(C.isAdapter(item.platform)&&item.pageUrl))return album;
    return '<span class="source-row-tools">'+(item.canSubscribe?'<button type="button" data-episode title="订阅这个节目">＋ 订阅</button>':'<span>'+album+'</span>')+
      (item.pageUrl?'<button type="button" data-origin title="在浏览器查看原始发布页" aria-label="查看原始发布页">↗</button>':'')+'</span>';
  }
  async function rowAction(item,button){
    if(button.hasAttribute('data-origin')){
      const ok=await window.ripple.catalogOrigin(item.platform,item.id).catch(()=>false);
      if(!ok)toast('原始页面暂时不可用');
      return;
    }
    if(submitting)return;
    submitting=true;
    button.disabled=true;
    button.textContent='连接中';
    try {
      const data=await window.ripple.catalogConfigure({platform:'feeds',episodeId:item.id});
      if(!data?.ok)throw Error(data?.error||'未找到公开订阅地址');
      revision++;profile=data;activeFeed=data.selected;
      button.textContent='已订阅';
      sync();
      toast('已订阅「'+(saved('feeds')[0]?.title||item.artist)+'」，可在更多音源中收听');
    }catch(error){
      button.disabled=false;button.textContent='＋ 订阅';toast(error.message||'无法订阅，请重试');
    }finally{submitting=false;}
  }
  function menu(){
    const summary=(name,hint,glyph)=>'<summary>'+icon(glyph)+'<span><b>'+name+'</b><small>'+hint+'</small></span></summary>';
    const active=C.mixed.includes(state.onlineSource)?'':C.get(state.onlineSource)?.group;
    return '<div class="source-filter">'+
      '<input id="sourceFilter" type="text" autocomplete="off" spellcheck="false" maxlength="80" aria-label="筛选更多音源" aria-keyshortcuts="Control+f" placeholder="按名称或类型筛选音源">'+
      '<small id="sourceFilterCount" role="status"></small><button type="button" data-clear-filter hidden>清除筛选</button></div>'+
      '<p id="sourceFilterEmpty" hidden>没有匹配的音源。试试「播客」或「私人曲库」。</p>'+
      groups.map(([group,name,hint,glyph])=>{
      const list=Object.entries(C.sources).filter(([key,v])=>v.group===group&&!v.local&&!C.mixed.includes(key));
      const linked=list.filter(([id])=>connected(id)).map(([,v])=>v.label);
      return '<details name="source-family" data-family="'+group+'"'+(active===group?' open':'')+'>'+
        summary(name,linked.length?'已连接 · '+linked.join('、'):hint,glyph)+'<div class="source-grid source-grid-'+group+'">'+
        list.map(([key,v],i)=>{
        const on=connected(key);
        const sub=on?(v.saved?'已保存 '+saved(key).length+' 项':profile.connected[key]||'已连接'):v.info||'自托管音乐库';
        const action=key==='navidrome'?(on?'选择':'连接'):on?'管理':v.setup?'添加':'›';
        return '<button type="button" class="source-tile" data-tile="'+key+'" aria-pressed="'+(state.onlineSource===key)+'">'+icon(key,i)+
          '<span><b>'+v.label+'</b><small>'+escapes(sub)+'</small></span><em>'+action+'</em></button>';
      }).join('')+'</div></details>';
    }).join('')+
      '<details name="source-family" data-family="portals" class="source-portals">'+summary('在浏览器打开','在平台官网搜索和播放','portal')+
      '<form id="sourcePortalForm" autocomplete="off"><input aria-label="在官网搜索的内容" name="term" placeholder="输入作品或歌手" maxlength="150" required>'+
      Object.entries(C.portals).map(([key,v])=>'<button type="submit" value="'+key+'">'+v.label+' ↗</button>').join('')+'</form></details>';
  }
  // This filter is deliberately local. It never shares a draft with the
  // online composer or the form that opens a provider's own website.
  function filterMenu(value){
    const body=$('#sourcePanel'),query=value.trim().toLowerCase();
    const filtering=!!query,wasFiltering=body.hasAttribute('data-filtering');
    if(filtering&&!wasFiltering)originFamily=body.querySelector('details[open]')?.dataset.family||'';
    body.toggleAttribute('data-filtering',filtering);
    let count=0;
    for(const group of body.querySelectorAll('details')){
      const family=group.querySelector('summary b').textContent;
      let matches=0;
      for(const button of group.querySelectorAll('button')){
        const id=button.dataset.tile||button.value;
        const info=C.get(id)?.info||'';
        const text=[family,id,button.textContent,info].join(' ').toLowerCase();
        button.hidden=!text.includes(query);
        if(!button.hidden)matches++;
      }
      count+=matches;
      group.hidden=!matches;
      // A search can show matches in several groups simultaneously.
      if(filtering){
        group.removeAttribute('name');
        group.open=!!matches;
      }else if(wasFiltering){
        group.open=group.dataset.family===originFamily;
        group.name='source-family';
      }
    }
    $('#sourceFilterCount').textContent=filtering?count+' 项':'';
    $('[data-clear-filter]').hidden=!value;
    $('#sourceFilterEmpty').hidden=!!count;
    body.scrollTop=0;
  }
  function clearFilter(){
    const field=$('#sourceFilter');
    field.value='';filterMenu('');field.focus();
  }
  function navigate(event){
    if(event.isComposing||event.keyCode===229||event.defaultPrevented||event.altKey||event.metaKey||event.shiftKey)return;
    const node=event.target,key=event.key,filter=$('#sourceFilter');
    let next;
    if(event.ctrlKey){
      if(!filter||key.toLowerCase()!=='f')return;
      next=filter;filter.select();
    }else if(node.closest('#sourceChoices')){
      const choices=Array.from($('#sourceChoices').children),at=choices.indexOf(node);
      next=choices[{ArrowLeft:(at+choices.length-1)%choices.length,ArrowRight:(at+1)%choices.length,Home:0,End:choices.length-1}[key]];
    }else if(!filter)return;
    else if(key==='Escape'&&filter.value&&!node.closest('#sourcePortalForm')){
      clearFilter();next=filter;
    }else if(node===filter&&(key==='ArrowDown'||key==='Enter')){
      next=$('#sourcePanel details[open]:not([hidden]) :is([data-tile]:not([hidden]),input)')||
        $('#sourcePanel details:not([hidden]) summary');
    }else if(node.matches('summary')){
      const group=node.parentElement;
      const choices=Array.from(document.querySelectorAll('#sourcePanel details:not([hidden]) summary'));
      const at=choices.indexOf(node);
      if(key==='ArrowRight'){
        group.open=true;next=group.querySelector('[data-tile]:not([hidden]),input');
      }else if(key==='ArrowLeft'){
        group.open=false;next=node;
      }else next=choices[{ArrowUp:(at+choices.length-1)%choices.length,ArrowDown:(at+1)%choices.length,Home:0,End:choices.length-1}[key]];
    }else if(node.matches('[data-tile]')&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(key)){
      const grid=node.parentElement,choices=Array.from(grid.querySelectorAll('button:not([hidden])'));
      const at=choices.indexOf(node),columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const index={ArrowLeft:at-1,ArrowRight:at+1,ArrowUp:at-columns,ArrowDown:at+columns,Home:0,End:choices.length-1}[key];
      next=index<0?grid.closest('details').querySelector('summary'):choices[Math.min(index,choices.length-1)];
    }
    if(next){event.preventDefault();event.stopPropagation();next.focus();}
  }
  let portalRequest=0;
  async function openPortal(form,button,term){
    const request=++portalRequest;
    if(!term.trim()){message('请先输入作品或歌手。');form.elements.term.focus();return;}
    if(!button||button.hidden)return;
    message('');
    const ok=await window.ripple.catalogPortal(button.value,term).catch(()=>false);
    if(!ok&&request===portalRequest&&form.isConnected&&$('#sourceDialog').open){
      message('未能打开'+C.portals[button.value].label+'，请检查默认浏览器后重试。');
    }
  }
  function input(name,title,placeholder,type='text',len=2048,required=true){
    return '<label>'+title+'<input name="'+name+'" type="'+type+'" placeholder="'+placeholder+'" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="'+len+'" '+(required?'required':'')+'></label>';
  }
  let deviceRequest=0;
  function controls(){
    return '<section class="source-settings"><p>用官方应用或浏览器播放一首歌，再在这里遥控。支持哪些按钮取决于播放器。声音由原应用输出，Ripple 的声场设置只处理本机播放链路。</p>'+
      '<div class="source-system-top"><button data-devices type="button">查看系统播放器</button><small>按需读取应用名称和播放状态</small></div>'+
      '<div id="sourceDevices" aria-live="polite"></div></section>';
  }
  async function devices(action='list',key=''){
    const area=$('#sourceDevices');
    if(!area||area.getAttribute('aria-busy')==='true')return;
    const stamp=++deviceRequest;
    area.setAttribute('aria-busy','true');
    message(action==='list'?'正在读取 Windows 媒体会话…':'正在请求播放器响应…');
    const reply=await window.ripple.catalogPlayers(action,key).catch(()=>({ok:false,error:'无法连接 Windows 媒体服务'}));
    if(stamp!==deviceRequest||!area.isConnected||!$('#sourceDialog').open)return;
    area.removeAttribute('aria-busy');
    if(!reply?.ok)message(reply?.error||'系统未接受操作');else{
      message('');
      if(action==='play'&&!audio.paused){setPlaybackIntent(false);audio.pause();toast('已暂停 Ripple');}
    }
    if(!Array.isArray(reply?.rows))return;
    $('#sourcePanel [data-devices]').textContent='刷新播放器';
    area.innerHTML=reply.rows.map(item=>{
      const control=(command,label)=>'<button type="button" data-control="'+command+'" data-system-key="'+escapes(item.key)+'"'+
        (item[command]?'':' disabled')+'>'+label+'</button>';
      return '<div class="source-device"><div><b>'+escapes(item.name)+'</b><small>'+
        (item.duplicate?'存在多个会话，请只保留一个':item.playing?'正在播放':'未在播放')+'</small></div>'+
        (item.duplicate?'':control('prev','上一首')+(item.playing?control('pause','暂停'):control('play','播放'))+control('next','下一首'))+'</div>';
    }).join('')||'<p>暂时没有可控制的会话。在其他应用播放后，再点刷新。</p>';
  }
  function settings(id){
    const config=C.get(id),isSaved=config.saved;
    const items=saved(id);
    let form='',summary='',action='验证并连接';
    if(config.saved){
      const rss=id==='feeds';
      summary=rss?'填写公开播客的 RSS 或 Atom 地址。你也可以在播客搜索结果中一键订阅。':'填写公网 MP3、AAC、FLAC、M4A、Ogg 直链，直播也支持公开的 HLS（M3U8，AAC 音轨）。';
      form=input('url',rss?'订阅地址':'音频地址',rss?'https://example.org/show.xml':'https://example.org/live.mp3','url',8192)+
        input('title','显示名称（可选）',rss?'自动读取节目名':'默认显示网站名称','text',90,false)+
        (!rss?'<label class="source-check"><input type="checkbox" name="live" checked> 按直播播放</label>':'');
      action=rss?'验证并订阅':'验证并添加';
    }else if(id==='jamendo'){
      summary='填写在 Jamendo 开发者中心申请的个人 Client ID，用于搜索和在线播放。';
      form=input('client','Client ID','个人应用标识','password',96);
    }else{
      summary=id==='webdav'?'填写 WebDAV 音乐文件夹的完整路径，推荐使用应用专用密码。每次最多浏览 16 个目录，显示 100 首。':'填写 Jellyfin 服务根地址，使用拥有音乐访问权限的账号。连接成功后仅保存访问令牌。';
      form=input('server',id==='webdav'?'文件夹地址':'服务器地址',id==='webdav'?'https://cloud.example.org/dav/Music/':'https://media.example.org/','url')+
        '<div class="source-pair">'+input('username','用户名','账号','text',180)+input('password','密码','密码或应用专用密码','password',1024)+'</div>'+
        '<small>公网使用 HTTPS，局域网也可填写本地 IP 地址。</small>';
    }
    const current=connected(id);
    return '<section class="source-settings">'+(current?'<div class="source-saved">'+
      (isSaved?items:[{title:profile.connected[id],id:''}]).map(item=>
        '<div><button type="button" data-browse-saved="'+item.id+'"><span>'+escapes(item.title)+'</span><small>'+
        (isSaved?(id==='feeds'?'查看单集':item.live?'直播':'单曲'):'浏览曲库')+' ›</small></button>'+
        '<button type="button" data-forget="'+item.id+'">'+(isSaved?'移除':'断开')+'</button></div>').join('')+'</div>':'')+
      '<form id="sourceSetup" autocomplete="off"><h3>'+(isSaved?'添加'+(id==='feeds'?'订阅':'地址'):current?'更换连接':'添加连接')+'</h3><p>'+summary+'</p>'+
      form+'<div class="source-submit"><small>'+(profile.locked?'系统加密不可用，无法保存连接。':'连接凭据和订阅地址经系统加密后保存在此设备。')+'</small>'+
      '<button type="submit" '+(profile.locked?'disabled':'')+'>'+action+'</button></div></form></section>';
  }
  function message(text){
    const node=$('#sourceMessage');
    node.hidden=!text;
    node.textContent=text||'';
  }
  function setBusy(next){
    busy=next;
    const form=$('#sourcePanel');
    form.setAttribute('aria-busy',String(busy));
    form.inert=busy;
    $('#sourceBack').disabled=$('#sourceClose').disabled=busy;
  }
  let originTile='',originScroll=0,originFilter='',originFamily='';
  function show(id='',family=''){
    if(busy)return;
    const dialog=$('#sourceDialog');
    if(id==='navidrome'){openNavidromeDialog();return;}
    deviceRequest++;
    const changing=dialog.open,back=changing&&!id&&panel;
    if(!changing){originTile='';originScroll=0;originFilter='';originFamily='';}
    else if(!panel&&id){
      originTile=id;originScroll=$('#sourcePanel').scrollTop;
      originFilter=$('#sourceFilter').value;
      if(!originFilter.trim())originFamily=$('#sourcePanel details[open]')?.dataset.family||'';
    }
    panel=C.get(id)?.setup||id==='system'?id:'';
    const body=$('#sourcePanel');
    $('#sourceBack').hidden=!panel;
    $('#sourceTrial').hidden=$('#sourceSystem').hidden=!!panel;
    $('#sourceDialogTitle').textContent=panel==='system'?'系统播放器':panel?labels[panel]:'更多音源';
    $('#sourceKicker').textContent=panel?'我的连接':'RIPPLE  /  SOURCES';
    body.removeAttribute('data-filtering');
    body.innerHTML=panel==='system'?controls():panel?settings(panel):menu();
    dialog.dataset.page=panel?'setup':'browse';
    body.scrollTop=0;
    message('');
    if(!changing)dialog.showModal();
    else UiMotion.content(body,back?-1:1);
    let focus;
    if(panel)focus=body.querySelector('[data-browse-saved],input,[data-devices]');
    else if(back&&originTile){
      for(const group of body.querySelectorAll('details'))group.open=group.dataset.family===originFamily;
      if(originFilter){
        $('#sourceFilter').value=originFilter;
        filterMenu(originFilter);
      }
      focus=body.querySelector('[data-tile="'+CSS.escape(originTile)+'"]:not([hidden])')||$('#sourceSystem');
      const group=focus.closest('details');
      if(group)group.open=true;
      body.scrollTop=originScroll;
    }else if(family){
      const group=body.querySelector('[data-family="'+CSS.escape(family)+'"]');
      if(group){group.open=true;focus=group.querySelector('summary');}
    }
    if(!focus)focus=$('#sourceFilter')||$('#sourceClose');
    focus.focus({preventScroll:true});
    if(body.contains(focus))focus.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  async function update(input,remove=false){
    if(busy)return;
    const id=panel;
    setBusy(true);
    message(remove?'正在更新连接…':'正在验证音源…');
    try {
      const data=await (remove?window.ripple.catalogDisconnect(id,input):window.ripple.catalogConfigure({platform:id,...input}));
      if(!data?.ok)throw Error(data?.error||'连接失败，请检查地址');
      revision++;profile=data;
      if(id==='feeds')activeFeed=data.selected||saved('feeds')[0]?.id||'';
      sync();setBusy(false);message('');
      if(remove){
        if(state.onlineSource===id)void pick(connected(id)?id:'mix');
        show(id);message(C.get(id)?.saved?'已移除。':'已断开。');
      }else{
        $('#sourceDialog').close();
        void pick(id,undefined,data.selected);
        toast(C.get(id)?.saved?'已保存并验证':'已连接 '+labels[id]);
      }
    }catch(error){
      setBusy(false);
      message(error.message||(remove?'未能更新连接，请重试。':'连接失败，请检查地址。'));
      const retry=remove?$('#sourcePanel [data-confirm]'):($('#sourceSetup [type=password]')||$('#sourceSetup input'));
      retry?.focus();
    }finally{setBusy(false);}
  }
  function choose(event){
    const target=event.target.closest('button');
    if(!target||busy)return;
    const d=target.dataset,dialog=$('#sourceDialog');
    if(target.hasAttribute('data-clear-filter'))return clearFilter();
    if(target.hasAttribute('data-system'))return show('system');
    if(target.hasAttribute('data-devices'))return void devices();
    if(d.control)return void devices(d.control,d.systemKey);
    if(d.tile){
      const id=d.tile;
      if(C.get(id).setup||id==='navidrome'&&!connected(id))return show(id);
      dialog.close();
      if(id==='studio')void original();else void pick(id);
    }else if(d.browseSaved!==undefined){
      const savedId=d.browseSaved,id=panel;
      dialog.close();
      if(id==='direct'){
        void pick(id,saved(id).find(e=>e.id===savedId)?.title||'');
      }else void pick(id,'',savedId);
    }else if(d.forget!==undefined){
      if(d.confirm){void update(d.forget,true);return;}
      target.textContent='再次点击确认';target.dataset.confirm='1';
      setTimeout(()=>{if(target.isConnected){delete target.dataset.confirm;target.textContent=C.get(panel)?.saved?'移除':'断开';}},3800);
    }else if(d.pick!==undefined){
      if(target.closest('#sourceChoices')&&MusicSearch.filterSource(d.pick))return;
      // Reuse a domestic search term only on an explicit platform click.
      // Home, subscriptions, radio and private library searches stay separate.
      const carry=(d.pick==='mix'||C.mixed.includes(d.pick))&&target.closest('#sourceChoices')&&
        (state.onlineSource==='mix'||C.mixed.includes(state.onlineSource));
      void pick(d.pick,carry?$('#onlineSearch').value.trim():target.closest('#sourceChoices')?'':d.query);
    }else if(d.manage!==undefined){
      show(d.manage);
    }else if(target.hasAttribute('data-original')){
      if(dialog.open)dialog.close();
      void original();
    }else if(d.official)void connectPlatform(d.official);
    else if(target.hasAttribute('data-focus-search'))OnlineWorkspace.focusSearch();
  }
  function resize(){
    if(state.activeView!=='online'||$('#sourceHome').hidden)return;
    if(state.onlineSource==='mix')DailyPicks.refresh();
    const hero=$('#sourceHome .feature-scene');
    if(!hero||!hero.offsetHeight)return;
    const h=hero.offsetHeight,w=hero.offsetWidth,scaled=Math.max(h,w*900/1440);
    const panorama=!!hero.closest('.panorama,.pick-original');
    const crop=panorama?Math.min(.39,(246/900*scaled-h*.16)/Math.max(1,scaled-h)):.51;
    hero.style.setProperty('--crop',crop*100+'%');
    hero.style.setProperty('--lamp-y',(h*crop+scaled*(246/900-crop)).toFixed(2)+'px');
    SourceLight.resize(hero.nextElementSibling,w,h,scaled,crop);
  }
  function init(){
    if(ready)return;
    ready=true;
    const changes=new ResizeObserver(resize);
    changes.observe($('#sourceHome'));
    const dialog=$('#sourceDialog');
    OnlineWorkspace.init();
    $('#sourceLibrary').addEventListener('click',()=>show());
    $('#sourceManage').addEventListener('click',()=>show(state.onlineSource));
    $('#sourceBack').addEventListener('click',()=>show());
    $('#sourceClose').addEventListener('click',()=>dialog.close());
    $('#sourceHomeButton').addEventListener('click',()=>void pick('mix'));
    $('#sourceHome').addEventListener('click',choose);
    SourceLight.init($('#sourceHome'));
    $('#sourceChoices').addEventListener('click',choose);
    dialog.addEventListener('click',choose);
    $('#sourceChoices').addEventListener('keydown',navigate);
    dialog.addEventListener('keydown',navigate,true);
    dialog.addEventListener('input',event=>{
      if(panel)return;
      portalRequest++;message('');
      if(event.target.id==='sourceFilter')filterMenu(event.target.value);
    });
    dialog.addEventListener('cancel',e=>{
      if(busy||panel&&originTile)e.preventDefault();
      if(!busy&&panel&&originTile)show();
    });
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      originFilter='';
      $('#sourcePanel').replaceChildren();
    });
    dialog.addEventListener('submit',e=>{
      e.preventDefault();
      if(busy)return;
      const form=e.target;
      const fields=Object.fromEntries(new FormData(form));
      if(form.id==='sourcePortalForm'){
        const button=e.submitter&&!e.submitter.hidden?e.submitter:form.querySelector('button:not([hidden])');
        void openPortal(form,button,fields.term);
        return;
      }
      if(form.id!=='sourceSetup')return;
      for(const field of form.querySelectorAll('input[type=password]'))field.value='';
      void update({...fields,live:fields.live==='on'});
    });
    sync();
    void refresh();
  }
  function terminology(track) {
    if(track.live)return {title:'电台',artist:'地区与语言',titleAction:'搜索电台',artistAction:'搜索同类电台',eyebrow:'ON AIR'};
    if(['podcast','feeds'].includes(track.source))return {title:'单集',artist:'节目',titleAction:'搜索单集',artistAction:'搜索节目',eyebrow:'PODCAST'};
    return {title:'歌曲',artist:'歌手',titleAction:'搜索同名歌曲',artistAction:'搜索歌手作品',eyebrow:'SONG PROFILE'};
  }
  function detail(track,source,genres) {
    const names=terminology(track),live=!!track.live,spoken=names.title==='单集';
    const name=live?'电台':spoken?'节目':'歌曲';
    $('#trackDetailOverlay .track-detail-header span').textContent=name+'详情';
    $('#trackDetailClose').setAttribute('aria-label','关闭'+name+'介绍');
    $('#trackDetailSource').textContent=source;
    $('#trackDetailSearchTitle').textContent=names.titleAction;
    $('#trackDetailSearchArtist').textContent=names.artistAction;
    $('#trackDetailSearchArtist').hidden=live;
    $('#trackDetailOfficial').textContent='打开官方'+name+'页';
    $('#bookmarkEmpty').textContent=spoken?'在想重听的地方添加书签。':'保存前奏、副歌或演奏片段，无歌词也可使用。';
    const summary=$('#trackDetailSummary');
    summary.hidden=!live&&!spoken&&track.source!=='studio';
    if(live){
      summary.textContent='直播跟随电台的播出时间。暂停会断开连接，再次播放时回到当前直播。';
      return [['内容',track.album||'直播'],['地区与语言',track.artist||'电台未提供']];
    }
    if(spoken){
      summary.textContent='在单曲页可以回退 15 秒、前进 30 秒。想留下某段对话，可以在这里添加书签。';
      const result=[['节目',track.artist||'未署名'],['单集来源',track.source==='feeds'?'订阅地址':'播客目录']];
      if(/^\d{4}-\d\d-\d\d$/.test(track.album))result.push(['发布日期',track.album]);
      return result;
    }
    const album=track.album||'未知专辑';
    summary.textContent=track.source==='studio'?'Ripple 原创器乐小品。可在声音设置中用同一段音乐对比耳机和音箱。':'';
    return [['专辑',album],['歌曲类型',genres.join(' / ')],['发行年份',track.year||'未知']];
  }
  return {terminology,detail,init,sync,scopes,sectionChanged,folder,show,original,extra,hint,recover,rowAction,browsable,pick,hydrate,thumbnail,coverReady};
})();

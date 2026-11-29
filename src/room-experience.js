/* Shared browsing and an independent lyric performance, using the real engine. */
(() => {
  'use strict';
  let ready=false,transitionTask=null,transitionSerial=0;
  let qrGeneration=0,qrTimer=0,qrBusy=false;
  const galleries=new Map();
  function transition(change){
    const ticket=++transitionSerial;transitionTask?.skipTransition();transitionTask=null;
    const commit=()=>{if(ticket===transitionSerial)change();};
    if(!motionAllowed()||document.hidden||typeof document.startViewTransition!=='function'){commit();return;}
    // 有 UiMotion 时走全局唯一入口（保证同一时刻只有一个过场）；没有时保持原生兜底。
    const hub=window.UiMotion?.viewTransition;
    transitionTask=hub?hub(commit):document.startViewTransition(commit);
    const task=transitionTask;if(!task){commit();return;}
    task.ready.catch(()=>{});task.finished.catch(()=>{}).finally(()=>{if(transitionTask===task)transitionTask=null;});
  }
  function stageFrame(sample){window.ListeningStudio?.stageFrame(sample);}
  function source(scope){
    if(scope==='sheet'){const index=new Map(state.tracks.map((t,i)=>[t.id,i]));return sheetRows.map(t=>({track:t,index:index.get(t.id),key:(t.platform?t.platform+':':'')+t.id,remote:Boolean(t.platform)}));}
    if(scope==='library')return libraryRows().map(e=>({...e,key:e.track.id}));
    if(scope==='online')return state.onlineRows.map(t=>({track:t,key:t.platform+':'+t.id,remote:true}));
    if(!$('#mineDetail').hidden)return state.mineDetailRows.map(t=>({track:t,key:t.platform+':'+t.id,remote:true}));
    return Object.entries(state.mine).flatMap(([platform,info])=>info?.logged?(info.playlists||[]).map(list=>({key:platform+':'+String(info.uin||info.userId||'')+':'+list.id,track:{id:list.id,title:list.name,artist:PLATFORM_LABELS[platform]+' · '+list.count+' 首',coverUrl:list.cover},open:()=>openMinePlaylist(platform,list)})):[]);
  }
  function layout(g){
    const width=g.host.clientWidth;
    if(g.mode==='collage')return ListeningEngine.wallLayout(g.rows.length,width);
    const cols=Math.max(1,Math.floor(width/210)),size=(width-32-(cols-1)*18)/cols;
    return g.rows.map((e,i)=>({x:16+(i%cols)*(size+18),y:16+Math.floor(i/cols)*(size+82),width:size,height:size+64}));
  }
  function select(g,key,instance='',commit=false){g.selected=key;g.selectedInstance=instance;if(commit||!key){g.activated=key||'';g.activatedInstance=instance||'';}paint(g);}
  async function play(g,e,button){
    if(g.busy)return;
    if(e.open){e.open();return;}
    g.busy=true;button?.setAttribute('aria-busy','true');
    const outcome=localStorage.getItem('ripple-collage-outcome')||'stay';
    try{
      const id=e.remote?e.track.platform+':'+e.track.id:e.track.id;
      if(state.tracks[state.current]?.id===id){const playing=audio.paused;setPlaybackIntent(playing);if(playing)await playAudio();else audio.pause();}
      else if(e.remote)await playOnlineTrack(e.track,null,{stay:true});
      else selectTrack(e.index,true);
      const expected=e.remote?e.track.platform+':'+e.track.id:e.track.id;
      if(outcome!=='stay'&&state.tracks[state.current]?.id===expected){if(window.ListeningDesign)await ListeningDesign.go(outcome);else{MusicSpace.setView('single');MusicSpace.setMode(outcome);}}
    }finally{g.busy=false;button?.removeAttribute('aria-busy');paint(g);}
  }
  function make(g,e,instance=e.key){
    const card=document.createElement('article');card.className='browse-poster';card.tabIndex=0;card.dataset.key=e.key;card.dataset.instance=instance;
    card.innerHTML='<img alt="" draggable="false"><div class="browse-copy"><small></small><h3></h3><p></p><p class="browse-lyric" hidden></p><button type="button"></button></div>';
    card.querySelector('img').addEventListener('error',()=>{const item=g.rows.find(e=>e.key===card.dataset.key);if(item)card.querySelector('img').src=RecordArt.artwork({...item.track,coverUrl:''});});
    card.addEventListener('pointermove',event=>{if(g.mode!=='collage'||g.drag)return;const p={x:event.clientX,y:event.clientY};if(g.pointer&&Math.hypot(p.x-g.pointer.x,p.y-g.pointer.y)<2)return;g.pointer=p;const box=g.host.getBoundingClientRect(),x=p.x-box.x-g.camera.x,y=p.y-box.y-g.camera.y,r=[...g.nodes.values()].filter(n=>n.classList.contains('expanded')&&n.dataset.instance===g.selectedInstance).map(n=>n._wallRect).find(q=>x>q.x-q.width*.24-16&&x<q.x+q.width*1.24+16&&y>q.y-q.height*.24-16&&y<q.y+q.height*1.24+16);if(r&&x>r.x-r.width*.24-16&&x<r.x+r.width*1.24+16&&y>r.y-r.height*.24-16&&y<r.y+r.height*1.24+16){clearTimeout(g.hover);g.hoverKey='';return;}if(g.hoverKey===card.dataset.key)return;clearTimeout(g.hover);g.hoverKey=card.dataset.key;g.hover=setTimeout(()=>{if(!g.drag&&g.hoverKey===card.dataset.key)select(g,card.dataset.key,card.dataset.instance);},140);});
    card.addEventListener('click',event=>{if(g.suppress){g.suppress=false;return;}const item=g.rows.find(e=>e.key===card.dataset.key);if(!item)return;if(event.target.closest('button')||g.mode==='grid')play(g,item,event.target);else select(g,card.dataset.key,card.dataset.instance,true);});
    card.addEventListener('keydown',event=>{
      if(event.target!==card)return;
      const at=g.rows.findIndex(e=>e.key===card.dataset.key);
      if(event.key==='Enter'){event.preventDefault();event.stopPropagation();if(MusicSpace.sameInstance(card.dataset.key,card.dataset.instance,g.activated,g.activatedInstance)||event.shiftKey)play(g,g.rows[at],card.querySelector('button'));else select(g,card.dataset.key,card.dataset.instance,true);}
      else if(event.key==='Escape'){event.preventDefault();select(g,'');}
      else if(event.key.startsWith('Arrow')){event.preventDefault();event.stopPropagation();const r=g.rects[at],horizontal=['ArrowLeft','ArrowRight'].includes(event.key),sign=['ArrowRight','ArrowDown'].includes(event.key)?1:-1;
        const target=g.rects.map((q,i)=>({i,dx:q.x+q.width/2-r.x-r.width/2,dy:q.y+q.height/2-r.y-r.height/2})).filter(q=>(horizontal?q.dx:q.dy)*sign>10).sort((a,b)=>(Math.abs(horizontal?a.dx:a.dy)+2*Math.abs(horizontal?a.dy:a.dx))-(Math.abs(horizontal?b.dx:b.dy)+2*Math.abs(horizontal?b.dy:b.dx)))[0];
        if(target){const item=g.rows[target.i];if(g.mode==='collage'){const q=g.rects[target.i];g.camera={x:g.host.clientWidth/2-q.x-q.width/2,y:g.host.clientHeight/2-q.y-q.height/2};}else g.host.scrollTop=Math.max(0,g.rects[target.i].y-g.host.clientHeight/3);select(g,item.key);[...g.nodes.values()].find(n=>n.dataset.key===item.key)?.focus({preventScroll:true});}}
    });g.world.append(card);g.nodes.set(instance,card);return card;
  }
  function paint(g){
    if(g.mode==='list'||(g.scope==='sheet'?$('#librarySheet').hidden||!$('#libraryView').classList.contains('active'):!g.view.classList.contains('active')))return;
    const top=g.host.scrollTop,height=g.host.clientHeight,keep=new Set();if(!g.field)g.field=ListeningEngine.spatialIndex(g.rects,320,g.mode==='collage'?0:20);const width=g.host.clientWidth;
    const worldHeight=Math.max(g.field.height,height)+24+'px';if(g.world.style.height!==worldHeight)g.world.style.height=worldHeight;
    const visible=g.mode==='collage'?(g.rows.length===1?g.rects.map(r=>({...r,tile:'0:0'})):g.field.periodic({x:-g.camera.x-180,y:-g.camera.y-180,width:width+360,height:height+360})):g.field.query({x:0,y:top-160,width,height:height+320}).map(i=>({...g.rects[i],index:i,tile:'0:0'}));
    visible.sort((a,b)=>Math.hypot(a.x+g.camera.x-width/2,a.y+g.camera.y-height/2)-Math.hypot(b.x+g.camera.x-width/2,b.y+g.camera.y-height/2));
    if(g.mode!=='collage'&&g.selected&&!visible.some(r=>g.rows[r.index].key+'@'+r.tile===g.selectedInstance)){const r=visible.find(r=>g.rows[r.index].key===g.selected);g.selectedInstance=r?g.selected+'@'+r.tile:'';}
    visible.slice(0,100).forEach(r=>{const i=r.index,e=g.rows[i],instance=e.key+'@'+r.tile;keep.add(instance);const card=g.nodes.get(instance)||make(g,e,instance),old=card._previousRect;card._wallRect=r;
      const geometry=[r.x,r.y,r.width,r.height].join('|'),changed=card.dataset.geometry&&card.dataset.geometry!==geometry;card.dataset.geometry=geometry;card._previousRect={...r};Object.assign(card.style,{left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'});
      if(changed&&old&&motionAllowed()&&!g.drag){card.getAnimations().forEach(a=>a.cancel());card.animate([{transform:`translate(${old.x-r.x}px,${old.y-r.y}px) scale(${old.width/r.width},${old.height/r.height})`},{transform:'none'}],{duration:340,easing:'cubic-bezier(.2,.8,.2,1)'});}
      card.style.setProperty('--poster-lift',ListeningEngine.posterLift(r,{width,height}));const expanded=e.key===g.selected&&instance===g.selectedInstance;card.classList.toggle('expanded',expanded);card.classList.toggle('current',e.key===state.tracks[state.current]?.id);card.setAttribute('aria-expanded',String(expanded));card.setAttribute('aria-label',e.track.title+'，'+e.track.artist);
      const image=card.querySelector('img'),key=e.track.id+':'+(e.track.coverUrl||'');if(image.dataset.cover!==key){image.dataset.cover=key;image.src=RecordArt.artwork(e.track);}
      card.querySelector('small').textContent=String(i+1).padStart(2,'0')+(e.open?' · 歌单':' · '+(e.remote?PLATFORM_LABELS[e.track.platform]:'本地'));
      card.querySelector('h3').textContent=e.track.title;card.querySelector('p').textContent=e.track.artist;const b=card.querySelector('button');b.textContent=e.open?'打开歌单 ↗':card.classList.contains('current')?(audio.paused?'继续播放':'暂停播放'):'播放这首 ↗';b.hidden=g.mode==='collage'&&!expanded;card.querySelector('.browse-lyric').hidden=!expanded||!card.classList.contains('current');
    });for(const[key,n]of g.nodes)if(!keep.has(key)){n.getAnimations().forEach(a=>a.cancel());n.remove();g.nodes.delete(key);}
    if(g.mode==='collage')g.world.style.transform=`translate3d(${g.camera.x}px,${g.camera.y}px,0)`;else g.world.style.transform='';g.empty.hidden=g.rows.length>0;
  }
  function refreshGallery(scope){const g=galleries.get(scope);if(!g||g.host.hidden||!g.view.getClientRects().length)return;const rows=source(scope),signature=rows.map(e=>e.key+':'+e.track.title+':'+e.track.coverUrl).join('|');if(g.signature!==signature){g.signature=signature;g.rows=rows;g.nodes.forEach(n=>n.remove());g.nodes.clear();g.rects=layout(g);g.field=ListeningEngine.spatialIndex(g.rects,320,g.mode==='collage'?0:20);}paint(g);}
  function browse(scope,mode){const g=galleries.get(scope);if(!g)return;g.mode=['list','grid','collage'].includes(mode)?mode:'list';g.view.dataset.browse=g.mode;g.host.hidden=g.mode==='list';g.host.dataset.field=g.mode;localStorage.setItem('ripple-browse-'+scope,g.mode);g.controls.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.browseChoice===g.mode)));g.rows=source(scope);g.rects=layout(g);g.field=ListeningEngine.spatialIndex(g.rects,320,g.mode==='collage'?0:20);paint(g);}
  function installGallery(scope){
    const view=scope==='sheet'?$('#librarySheet'):$('#'+scope+'View'),controls=document.createElement('div');controls.className='browse-switch';controls.setAttribute('role','group');controls.setAttribute('aria-label','浏览布局');
    controls.innerHTML=[['list','列表'],['grid','网格'],['collage','拼贴']].map(([key,name])=>`<button type="button" data-browse-choice="${key}">${name}</button>`).join('');
    (scope==='sheet'?view.querySelector('.playlist-detail-head'):(view.querySelector('.library-tools')||view.querySelector('.library-header')||view)).append(controls);
    const host=document.createElement('section');host.className='browse-gallery';host.setAttribute('aria-label',scope==='mine'?'我的歌单拼贴':scope==='online'?'在线结果拼贴':'本地曲库拼贴');host.innerHTML='<div class="browse-world"></div><p class="browse-empty">'+(scope==='library'?'导入音乐，让你的封面在这里展开。':scope==='mine'?'连接账号，收藏的歌单会出现在这里。':'搜索一首歌，让封面在这里展开。')+'<button type="button">'+(scope==='library'?'导入音乐':scope==='mine'?'连接账号':'开始搜索')+'</button></p>';view.append(host);host.querySelector('.browse-empty button').onclick=()=>scope==='library'?$('#addFiles').click():scope==='mine'?openPanel('account'):$('#onlineSearch').focus();
    const g={scope,view,controls,host,world:host.firstElementChild,empty:host.lastElementChild,mode:'list',rows:[],rects:[],nodes:new Map(),selected:'',activated:'',activatedInstance:'',hover:0,signature:'',drag:null,camera:{x:16,y:16},field:null,paintAt:{x:Infinity,y:Infinity},panRaf:0,velocity:{x:0,y:0},panTarget:null};galleries.set(scope,g);
    controls.addEventListener('click',e=>{const b=e.target.closest('button');if(b)transition(()=>browse(scope,b.dataset.browseChoice));});
    host.addEventListener('scroll',()=>{if(g.mode!=='collage'&&!g.paintRaf)g.paintRaf=requestAnimationFrame(()=>{g.paintRaf=0;paint(g);});},{passive:true});
    function pan(now){g.panRaf=0;if((g.scope==='sheet'?$('#librarySheet').hidden||!$('#libraryView').classList.contains('active'):!g.view.classList.contains('active'))||document.hidden){g.velocity={x:0,y:0};g.panTarget=null;return;}const dt=Math.min(32,now-(g.panAt||now-16));g.panAt=now;
      if(g.panTarget){const a=g.drag?.moved?1:1-Math.exp(-dt/65);g.camera.x+=(g.panTarget.x-g.camera.x)*a;g.camera.y+=(g.panTarget.y-g.camera.y)*a;if(Math.hypot(g.camera.x-g.panTarget.x,g.camera.y-g.panTarget.y)<.4){g.camera={...g.panTarget};g.panTarget=null;}}
      else if(!g.drag&&Math.hypot(g.velocity.x,g.velocity.y)>.15){g.camera.x+=g.velocity.x*dt/16;g.camera.y+=g.velocity.y*dt/16;const d=Math.exp(-dt/125);g.velocity.x*=d;g.velocity.y*=d;}
      g.world.style.transform='translate3d('+g.camera.x+'px,'+g.camera.y+'px,0)';
      if(Math.hypot(g.camera.x-g.paintAt.x,g.camera.y-g.paintAt.y)>64){paint(g);g.paintAt={...g.camera};}
      if(g.panTarget||Math.hypot(g.velocity.x,g.velocity.y)>.15)g.panRaf=requestAnimationFrame(pan);else{g.panAt=0;paint(g);}
    }
    function panTo(p){g.panTarget=p;if(!g.panRaf)g.panRaf=requestAnimationFrame(pan);}
    host.addEventListener('wheel',e=>{if(g.mode!=='collage')return;e.preventDefault();clearTimeout(g.hover);g.velocity={x:0,y:0};const base=g.panTarget||g.camera,u=e.deltaMode===1?16:e.deltaMode===2?host.clientHeight:1;panTo({x:base.x-e.deltaX*u,y:base.y-e.deltaY*u});},{passive:false});
    host.addEventListener('pointerdown',e=>{if(e.button||e.target.closest('button'))return;clearTimeout(g.hover);g.suppress=false;g.panTarget=null;g.velocity={x:0,y:0};g.drag={id:e.pointerId,x:e.clientX,y:e.clientY,top:host.scrollTop,camera:{...g.camera},last:{x:e.clientX,y:e.clientY,time:performance.now()},moved:false};});
    host.addEventListener('pointermove',e=>{if(!g.drag||g.drag.id!==e.pointerId)return;const dx=e.clientX-g.drag.x,dy=e.clientY-g.drag.y;if(Math.hypot(dx,dy)>7){g.drag.moved=true;host.setPointerCapture(e.pointerId);if(g.mode==='collage'){const now=performance.now(),d=Math.max(8,now-g.drag.last.time);g.velocity={x:Math.max(-24,Math.min(24,(e.clientX-g.drag.last.x)/d*16)),y:Math.max(-24,Math.min(24,(e.clientY-g.drag.last.y)/d*16))};g.drag.last={x:e.clientX,y:e.clientY,time:now};panTo({x:g.drag.camera.x+dx,y:g.drag.camera.y+dy});}else host.scrollTop=g.drag.top-dy;}});
    host.addEventListener('pointerup',()=>{g.suppress=Boolean(g.drag?.moved);g.drag=null;if(g.mode==='collage'&&!g.panRaf)g.panRaf=requestAnimationFrame(pan);});host.addEventListener('pointercancel',()=>{g.suppress=true;g.drag=null;g.panTarget=null;g.velocity={x:0,y:0};});
    new ResizeObserver(()=>{g.rects=layout(g);g.field=ListeningEngine.spatialIndex(g.rects,320,g.mode==='collage'?0:20);paint(g);}).observe(host);browse(scope,localStorage.getItem('ripple-browse-'+scope)||'list');
  }
  function sync(){if(!ready)return;const info=MusicSpace.inspect(),active=info.view==='single'&&info.mode==='stage'&&state.activeView==='player';$('#performanceStage').hidden=!active;stageFrame();for(const scope of galleries.keys())refreshGallery(scope);window.ListeningDesign?.sync();}
  function submenu(container,label){
    const details=document.createElement('details');details.className='room-submenu';
    const summary=document.createElement('summary');summary.textContent=label+' ▾';
    const body=document.createElement('div');body.className='room-submenu-body';
    while(container.firstChild)body.append(container.firstChild);
    details.append(summary,body);container.append(details);
    if(container.classList.contains('browse-switch')){
      // Keep event ownership and tab order, but escape the content's clip.
      body.setAttribute('popover','manual');body.classList.add('browse-menu-popover');
      const position=()=>{
        if(!details.open||!body.matches(':popover-open'))return;
        if(view?.getAttribute('aria-hidden')==='true'||!summary.getClientRects().length){details.open=false;body.hidePopover();return;}
        SurfaceGeometry.place(body,summary.getBoundingClientRect(),{width:280});
      };
      details.addEventListener('toggle',()=>{if(details.open&&summary.getClientRects().length){body.showPopover();position();}else{details.open=false;body.hidePopover();}});
      const view=container.closest('.view');if(view)new MutationObserver(position).observe(view,{attributes:true,attributeFilter:['class','hidden','aria-hidden']});
      window.addEventListener('resize',position,{passive:true});
      document.addEventListener('scroll',position,{passive:true,capture:true});
      body.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();details.open=false;summary.focus();}});
    }
    return details;
  }
  function closeQR(){++qrGeneration;clearTimeout(qrTimer);qrTimer=0;qrBusy=false;$('#qqNativeDialog').close();void ripple.qqQrCancel();}
  async function startQR(){
    const generation=++qrGeneration;clearTimeout(qrTimer);const dialog=$('#qqNativeDialog');if(!dialog.open)dialog.showModal();qrBusy=true;$('#qqNativeImage').hidden=true;$('#qqNativeMessage').textContent='正在向 QQ 音乐申请二维码…';
    const result=await ripple.qqQrStart();if(generation!==qrGeneration)return;qrBusy=false;
    if(result.error||!/^data:image\/(png|jpeg|svg\+xml);|^https:\/\//.test(result.image||'')){$('#qqNativeMessage').textContent=result.error||'二维码暂时无法获取，请重试或使用网页登录';return;}
    $('#qqNativeImage').src=result.image;$('#qqNativeImage').hidden=false;$('#qqNativeMessage').textContent=result.message;qrTimer=setTimeout(()=>pollQR(generation),2200);
  }
  async function pollQR(generation){
    if(generation!==qrGeneration||!$('#qqNativeDialog').open)return;
    if(document.hidden){qrTimer=setTimeout(()=>pollQR(generation),2200);return;}
    const result=await ripple.qqQrCheck();if(generation!==qrGeneration)return;
    $('#qqNativeMessage').textContent=result.message;
    if(result.code===803){closeQR();await checkPlatformLogin('qq');await loadMyPlaylists(true);toast('QQ 音乐扫码账号已连接');}
    else if([801,802].includes(result.code))qrTimer=setTimeout(()=>pollQR(generation),2200);
  }
  function init(){
    if(ready)return;ready=true;
    document.addEventListener('pointerdown',e=>{
      document.querySelectorAll('.room-submenu[open]').forEach(menu=>{
        if(menu.querySelector(':scope > .optical-menu')||menu.contains(e.target))return;
        if(e.target.closest('#librarySortMenu')&&menu.querySelector('#librarySort'))return;
        menu.open=false;
      });
    });
    const stage=document.createElement('section');stage.id='performanceStage';stage.hidden=true;stage.setAttribute('aria-label','歌词舞台');stage.innerHTML='<div class="performance-meta"><small>LYRIC PERFORMANCE</small><h2 id="performanceTitle"></h2><p id="performanceArtist"></p></div><div class="performance-poem"><p id="performancePrevious"></p><div id="performanceLine"></div><p id="performanceTranslation"></p><button id="performanceNext" title="跳到下一句"></button></div><div class="performance-footer"><span>音乐在继续 · F 返回</span><button id="performanceRead">阅读全部歌词</button><button id="performanceExit">离开舞台</button></div>';$('#playerView').append(stage);
    const planes=document.createElement('div');planes.className='performance-planes';planes.setAttribute('aria-hidden','true');planes.innerHTML='<span id="performanceEcho"></span><div id="performanceDots">'+Array.from({length:6},()=>'<i></i>').join('')+'</div>';stage.prepend(planes);
    $('#lyricStage').setAttribute('aria-label','歌词阅读');$('#closeLyricStage').setAttribute('aria-label','关闭歌词阅读');$('#lyricStage .lyric-stage-hint').textContent='阅读歌词 · 点击任意句从此播放';
    for(const scope of ['library','online','mine','sheet'])installGallery(scope);
    for(const g of galleries.values()){const menu=submenu(g.controls,'浏览布局');g.controls.addEventListener('click',e=>{if(e.target.closest('button'))menu.open=false;});}
    const compactMenu=(view,label,nodes)=>{const holder=document.createElement('div');holder.className='secondary-options';for(const n of nodes.filter(Boolean))holder.append(n);view.querySelector('.library-tools').append(holder);return submenu(holder,label);};
    const filters=compactMenu($('#libraryView'),'分类与筛选',[$('.library-explorer'),$('.library-sort-controls')]);filters.addEventListener('click',e=>{if(e.target.closest('[data-library-facet],[data-library-source]'))filters.open=false;});
    compactMenu($('#onlineView'),'音源与账号',[$('#platformConnectGrid'),$('.online-control-bar')]);
    const discover=compactMenu($('#onlineView'),'热门与历史',[$('#chartChips'),$('#onlineSearchMemory')]);discover.addEventListener('click',e=>{if(e.target.closest('[data-chart]'))discover.open=false;});
    new MutationObserver(()=>refreshGallery('mine')).observe($('#mineDetail'),{attributes:true,attributeFilter:['hidden']});
    new MutationObserver(()=>{const g=galleries.get('library'),open=!$('#librarySheet').hidden;g.host.hidden=open||g.mode==='list';g.view.dataset.browse=open?'list':g.mode;refreshGallery(open?'sheet':'library');}).observe($('#librarySheet'),{attributes:true,attributeFilter:['hidden']});
    for(const name of ['renderTrackList','renderOnlineResults','renderMinePlatform','renderMinePlaylistTracks','renderSheetTracks']){const original=window[name];if(typeof original==='function')window[name]=function(...args){const result=original(...args);sync();return result;};}
    const oldView=switchView;switchView=function(...args){const result=oldView(...args);sync();return result;};
    const ambient=document.createElement('canvas');ambient.id='roomAtmosphere';ambient.setAttribute('aria-hidden','true');document.body.append(ambient);
    const qr=document.createElement('dialog');qr.id='qqNativeDialog';qr.setAttribute('aria-labelledby','qqNativeTitle');qr.innerHTML='<button type="button" id="qqNativeClose" aria-label="关闭 QQ 扫码">×</button><small>QQ MUSIC</small><h2 id="qqNativeTitle">连接你的音乐</h2><p>使用微信扫码，在手机确认 QQ 音乐授权。</p><img id="qqNativeImage" alt="QQ 音乐微信登录二维码" hidden><p id="qqNativeMessage" role="status"></p><div><button type="button" id="qqNativeRetry">刷新二维码</button><button type="button" id="qqNativeWeb">使用官方网页登录</button></div>';document.body.append(qr);
    $('#qqNativeClose').onclick=closeQR;qr.addEventListener('cancel',e=>{e.preventDefault();closeQR();});$('#qqNativeRetry').onclick=()=>{if(!qrBusy)void startQR();};$('#qqNativeWeb').onclick=()=>{closeQR();void ripple.authStart('qq').then(info=>{updateAccountRow('qq',info);renderAuthFlow('qq',info);});};
    const oldConnect=connectPlatform;connectPlatform=function(platform){if(platform==='qq')return startQR();return oldConnect(platform);};
    document.addEventListener('visibilitychange',()=>{if(document.hidden){transitionTask?.skipTransition();for(const g of galleries.values()){clearTimeout(g.hover);cancelAnimationFrame(g.panRaf);cancelAnimationFrame(g.paintRaf);g.panRaf=0;g.paintRaf=0;g.velocity={x:0,y:0};g.panTarget=null;}}});
    window.ListeningDesign?.init();sync();
  }
  window.RoomExperience={init,sync,transition,stageFrame,browse,refreshGallery,startQR,closeQR,inspect:()=>({ready,transition:Boolean(transitionTask),qrPolling:Boolean(qrTimer),galleries:[...galleries.values()].map(g=>({scope:g.scope,mode:g.mode,entries:g.rows.length,nodes:g.nodes.size,camera:{...g.camera},panRaf:g.panRaf,buckets:g.field?.buckets}))})};
})();

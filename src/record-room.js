/* Record presentation is a projection of the existing library and engine. */
(() => {
  'use strict';
  // Printed sleeves are local to the presentation. Never replace a track's
  // real cover URL or write generated data back to the library.
  const palettes=[
    ['#e7dcc5','#1b4042','#bf573b','#e6a868'],
    ['#efddcf','#363652','#bb6465','#de9671'],
    ['#dee5df','#284865','#6899a4','#eda45d'],
    ['#ece2ba','#374635','#728359','#ce6338'],
    ['#e8dfcc','#29343a','#5d7983','#dc7143'],
    ['#e5dacb','#43273f','#965666','#dea765'],
    ['#e6e0d6','#2a3952','#435e99','#de8665']
  ];
  const sleeves=new Map();
  function artwork(track={}) {
    if(track.coverUrl)return track.coverUrl;
    const key=String(track.id||track.title||'ripple');
    if(sleeves.has(key))return sleeves.get(key);
    let seed=2166136261;
    for(let i=0;i<key.length;i++)seed=Math.imul(seed^key.charCodeAt(i),16777619)>>>0;
    const [paper,ink,accent,light]=palettes[seed%palettes.length];
    const x=90+(seed>>>8)%141,y=91+(seed>>>17)%59,r=44+(seed>>>24)%28;
    const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
    let print;
    switch((seed>>>4)%4){
      case 0:{
        const tide=(seed>>>11)%84;
        const swell=`M-8 0C82 ${tide-110} 188 ${100-tide} 328 -8`;
        print=`<circle cx="${x}" cy="${y}" r="${r}" fill="url(#sun)"/>
          <path d="${swell}V150H-8Z" transform="translate(0 180)" fill="${accent}"/>
          <path d="M0 217Q98 149 187 216T360 186V320H0Z" fill="${ink}"/>
          <g stroke="${paper}" stroke-width=".9" opacity=".6" fill="none">${repeat(11,i=>`<path d="${swell}" transform="translate(0 ${203+i*7})"/>`)}</g>`;
        break;
      }
      case 1:
        print=`<path d="M0 165L320 62V320H0Z" fill="${ink}"/>
          <g transform="rotate(-18 160 160)">
            <circle cx="160" cy="160" r="100" fill="${accent}"/>
            <circle cx="160" cy="160" r="66" fill="${ink}"/>
            <circle cx="${x}" cy="145" r="32" fill="url(#sun)"/>
            <g transform="translate(160 160)" fill="none" stroke="${paper}" stroke-width="1.2" opacity=".86">
              ${repeat(12,i=>`<ellipse rx="${105+i*3}" ry="${20+i*3}" transform="rotate(${i*4-19})"/>`)}
            </g>
          </g>`;
        break;
      case 2:
        print=`<circle cx="${x}" cy="${y}" r="${r+17}" fill="url(#sun)"/>
          <path d="M0 229L118 101L239 247L320 178V320H0Z" fill="${accent}"/>
          <path d="M0 182L93 245L246 124L320 215V320H0Z" fill="${ink}"/>
          <g stroke="${paper}" opacity=".75" stroke-width="1.1" fill="none">
            ${repeat(10,i=>`<path d="M${25+i*13} 270L246 ${140+i*7}L334 ${243+i*5}"/>`)}
          </g>`;
        break;
      default:
        print=`<path d="M54 320V158A106 106 0 0 1 266 158V320Z" fill="${ink}"/>
          <circle cx="160" cy="153" r="${r+19}" fill="url(#sun)"/>
          <path d="M54 163Q165 ${y-27} 266 187V320H54Z" fill="${accent}"/>
          <g stroke="${paper}" opacity=".7" stroke-width="1.2" fill="none">${repeat(12,i=>`<ellipse cx="${140+(x%36)}" cy="208" rx="${11+i*9}" ry="${2+i*3}"/>`)}</g>`;
    }
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" width="640" height="640">
      <defs>
        <linearGradient id="sun" x2=".2" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${accent}"/></linearGradient>
        <linearGradient id="paper" x2=".8" y2="1"><stop stop-color="#fff" stop-opacity=".23"/><stop offset=".52" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="${ink}" stop-opacity=".12"/></linearGradient>
      </defs>
      <rect width="320" height="320" fill="${paper}"/>${print}
      <rect width="320" height="320" fill="url(#paper)"/>
      <text x="21" y="31" font-family="sans-serif" font-size="10" font-weight="bold" letter-spacing="4" fill="${ink}">RIPPLE</text>
      <g fill="none" stroke="${ink}" stroke-width="1.1">${repeat(3,i=>`<circle cx="${274+i*8}" cy="27" r="6"/>`)}</g>
    </svg>`;
    const url='data:image/svg+xml;base64,'+btoa(svg);
    if(sleeves.size>=128)sleeves.delete(sleeves.keys().next().value);
    sleeves.set(key,url);
    return url;
  }
  const current=()=>state.tracks[state.current];
  const accountId=info=>String(info?.uin||info?.userId||info?.uid||info?.accountId||'');
  const accountIdentity=info=>String(info?.generation||0)+':'+accountId(info);
  const esc=s=>escapeHtml(String(s||''));
  let records=[],picked='',filter='albums',query='',page=0,catalogKey='',phase='idle',generation=0,timers=[],drag=null,request=0,operation='',initialized=false,activeRecord='';
  const loaded=new Map();
  const searchable=text=>String(text||'').normalize('NFKC').trim().toLocaleLowerCase();
  function matchingAlbums(){
    const words=query.split(/\s+/).filter(Boolean);
    return records.filter(r=>{
      if(r.kind!==filter)return false;
      if(!words.length)return true;
      const head=searchable(r.name+' '+r.artist);
      if(words.every(t=>head.includes(t)))return true;
      return r.items.some(({track})=>{
        const song=searchable(track.title+' '+track.artist);
        return words.every(t=>head.includes(t)||song.includes(t));
      });
    });
  }
  function motion(){return !state.comfortMotion&&!document.body.classList.contains('reduced-motion')&&!matchMedia('(prefers-reduced-motion: reduce)').matches;}
  function status(text){$('#rackStatus').textContent=text;$('#pickedStatus').textContent=$('#pickedRecord').hidden?'':text;}
  function cancelAnimation(){++generation;timers.forEach(clearTimeout);timers=[];document.querySelectorAll('.record-flight').forEach(n=>{n.getAnimations().forEach(a=>a.cancel());n.remove();});phase=current()?'ready':'idle';if(initialized){$('#vinylRoom').dataset.phase=phase;$('#vinylRoom').classList.remove('record-exchanging');$('#outgoingRecord').replaceChildren();}}
  function later(ms,fn){const ticket=generation;const timer=setTimeout(()=>{timers=timers.filter(t=>t!==timer);if(ticket===generation)fn();},ms);timers.push(timer);}
  function setPhase(value){phase=value;$('#vinylRoom').dataset.phase=value;}
  function animateSelection(oldTrack,newTrack,identity) {
    if(!initialized)return;
    const oldIdentity=activeRecord||recordForTrack(oldTrack);const sameCollection=records.find(r=>r.key===activeRecord)?.items.some(i=>i.track.id===newTrack?.id);activeRecord=identity||(sameCollection?activeRecord:recordForTrack(newTrack));
    const changed=oldTrack?.id!==newTrack?.id;if(!changed){refresh();return;}
    cancelAnimation();
    if(!motion()||$('#vinylRoom').hidden||document.hidden){refresh();return;}
    const changeRecord=Boolean(oldTrack&&oldIdentity!==activeRecord);
    $('#vinylRoom').classList.toggle('record-exchanging',changeRecord||!oldTrack);
    if(changeRecord){const clone=$('#spinningRecord').cloneNode(true);clone.removeAttribute('id');clone.querySelector('image')?.setAttribute('href',artwork(oldTrack));clone.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));clone.style.animation='none';$('#outgoingRecord').replaceChildren(clone);}
    setPhase('lifting');status(changeRecord?'抬针 · 更换唱片':'抬针 · 定位曲目');
    if(changeRecord){later(140,()=>setPhase('removing'));later(350,()=>{setPhase('inserting');status('唱片就位');});}
    else if(!oldTrack){setPhase('inserting');}
    later(changeRecord?660:220,()=>{setPhase('settling');status('落针 · '+(newTrack?.title||''));});
    later(changeRecord?940:460,()=>{setPhase('ready');$('#vinylRoom').classList.remove('record-exchanging');$('#outgoingRecord').replaceChildren();status('拖动唱针定位，点封套选歌');window.MusicSpace?.refresh();});
  }
  function recordForTrack(t){return t?(t.album?'album:'+t.artist+':'+t.album:'track:'+t.id):'';}
  function catalog(){
    const rows=state.tracks.map((track,index)=>({track,index})),byId=new Map(rows.map(r=>[r.track.id,r]));
    const albums=new Map();for(const row of rows){const key=recordForTrack(row.track);if(!albums.has(key))albums.set(key,{key,name:row.track.album||row.track.title,artist:row.track.artist,kind:'albums',items:[],cover:row.track});albums.get(key).items.push(row);}
    const result=[...albums.values()];
    const queueId=slot=>typeof slot==='string'?slot:slot?.trackId;
    const queue=[...new Set([current()?.id,...state.playQueue.map(queueId)])].map(id=>id&&byId.get(id)).filter(Boolean);
    if(queue.length)result.unshift({key:'queue',name:'正在听的队列',artist:'当前歌曲与待播曲目',kind:'playlists',items:queue,cover:queue[0].track});
    const liked=rows.filter(r=>state.liked.has(r.track.id));if(liked.length)result.unshift({key:'liked',name:'我喜欢的音乐',artist:'你的收藏',kind:'playlists',items:liked,cover:liked[0].track});
    for(const platform of ['netease','qq','kugou'])for(const list of state.mine?.[platform]?.playlists||[]){
      const account=accountIdentity(state.mine[platform]);
      const key='remote:'+platform+':'+account+':'+list.id;
      result.push({key,name:list.name,artist:PLATFORM_LABELS[platform]+' · 歌单',kind:'playlists',items:loaded.get(key)||[],count:list.count,cover:{id:key,coverUrl:list.cover},remote:{platform,list,account}});
    }
    return result;
  }
  function syncArtwork(){
    if(!initialized)return;
    const label=$('#vinylLabel'),image=artwork(current()),cover=$('#deckAlbumArt');
    if(cover.getAttribute('src')!==image)cover.setAttribute('src',image);
    $('#deckAlbum').disabled=!current();
    if(label.getAttribute('href')!==image)label.setAttribute('href',image);
  }
  function refresh(){
    if(!initialized)return;
    records=catalog();
    // An account change cannot retain another account's loaded records.
    const keys=new Set(records.map(r=>r.key));for(const key of loaded.keys())if(!keys.has(key))loaded.delete(key);
    if(picked&&!keys.has(picked)){picked='';++request;if(operation)void ripple.netTaskCancel?.(operation).catch(()=>{});operation='';}
    const next=JSON.stringify(records.map(r=>[r.key,r.name,r.cover.coverUrl,r.items.map(i=>i.track.id)]))+':'+filter+':'+query+':'+page+':'+picked;
    if(next!==catalogKey){catalogKey=next;renderShelf();renderPicked();}
    const t=current();$('#vinylTitle').textContent=t?.title||'给音乐，一点留白。';$('#vinylArtist').textContent=t?[t.artist,t.album].filter(Boolean).join(' / '):'从唱片架取一张唱片，放到唱盘上';$('#vinylTitle').title=$('#vinylTitle').textContent;$('#vinylArtist').title=$('#vinylArtist').textContent;
    syncArtwork();$('#vinylRoom').classList.toggle('has-record',Boolean(t));
    $('#vinylPlay').textContent=audio.paused?'播放':'暂停';$('#vinylPlay').disabled=!t;
    $('#recordShelf').querySelectorAll('.sleeve').forEach(b=>{const r=records.find(r=>r.key===b.dataset.record),playing=r?.items.some(i=>i.track.id===t?.id);b.classList.toggle('on-deck',Boolean(playing));});
  }
  function renderShelf(){
    const matches=matchingAlbums();
    page=Math.min(page,Math.max(0,Math.ceil(matches.length/24)-1));const visible=matches.slice(page*24,page*24+24),shelf=$('#recordShelf'),scroll=$('.rack-scroll');const y=scroll.scrollTop;shelf.replaceChildren();
    for(const record of visible){
      const button=document.createElement('button');button.type='button';button.className='sleeve';button.dataset.record=record.key;button.setAttribute('aria-label',`${record.name}，${record.items.length||record.count||0} 首，取出查看曲目`);button.setAttribute('aria-pressed',String(record.key===picked));
      button.innerHTML=`<span class="sleeve-cover"><img alt="" draggable="false" src="${esc(artwork(record.cover))}"/><span class="sleeve-number">${String(matches.indexOf(record)+1).padStart(2,'0')}</span></span><strong>${esc(record.name)}</strong><small>${esc(record.artist)} · ${record.items.length||record.count||0} 首</small>`;
      const image=button.querySelector('img');image.addEventListener('error',()=>{image.src=artwork({...record.cover,coverUrl:''});},{once:true});
      button.addEventListener('click',()=>pick(record.key));
      button.addEventListener('pointerdown',e=>startDrag(e,record,button));shelf.append(button);
    }
    scroll.scrollTop=y;
    $('#rackCount').textContent=`${matches.length} 张${filter==='albums'?'专辑':'歌单'} · ${page+1} / ${Math.max(1,Math.ceil(matches.length/24))}`;
    $('#rackPrev').disabled=page===0;$('#rackNext').disabled=(page+1)*24>=matches.length;
    $('#rackEmpty').hidden=Boolean(matches.length);$('#rackEmpty').textContent=query?'没有匹配的唱片':filter==='playlists'?'收藏歌曲或载入平台歌单后，会出现在这里。':'导入音乐后，专辑会成为架上的唱片。';
  }
  let openingButton='';
  function putAway(){
    if(!picked)return;
    const origin=picked,was=openingButton;
    picked='';++request;catalogKey='';openingButton='';
    if(operation)void ripple.netTaskCancel?.(operation).catch(()=>{});
    operation='';refresh();
    const shelf=[...$('#recordShelf').querySelectorAll('.sleeve')].find(b=>b.dataset.record===origin);
    const trigger=was==='deckAlbum'?$('#deckAlbum'):was==='rackSearch'?$('#rackSearch'):shelf;
    (trigger||$('#rackSearch')).focus?.({preventScroll:true});
  }
  async function pick(key,opener){
    const record=records.find(r=>r.key===key);if(!record)return;
    openingButton=opener||document.activeElement?.id||'';
    picked=key;
    ++request;if(operation)void ripple.netTaskCancel?.(operation).catch(()=>{});operation='';catalogKey='';refresh();
    $('#pickedClose').focus?.({preventScroll:true});
    if(!record.remote||loaded.has(key))return;
    const ticket=request,{platform,list,account}=record.remote,epoch=cacheEpoch('online');const owner=accountId(state.mine?.[platform]),cacheKey=owner?`rack:${platform}:${owner}:${list.id}`:'';
    operation='rack:'+Date.now()+':'+ticket;status('正在载入 '+record.name+'…');
    const result=navigator.onLine?await ripple.playlistTracks({...list,platform,operationId:operation}).catch(()=>null):null;
    const cached=result&&!result.error||!cacheKey?null:await ripple.cacheGet?.('online',cacheKey).catch(()=>null);
    const active=state.mine?.[platform],identity=accountIdentity(active);
    if(ticket!==request||picked!==key||identity!==account)return;
    operation='';const data=result&&!result.error?result:cached?.result;
    if(!data?.tracks?.length){status(!navigator.onLine?'当前离线，这张歌单没有本机快照':result?.error||'歌单暂无法载入，请在“我的音乐”重新验证账号');return;}
    if(result&&!result.error&&cacheKey)void runScopedCacheMutation('online',epoch,()=>ripple.cacheSet?.('online',cacheKey,{result:{name:record.name,tracks:data.tracks.slice(0,500)},cachedAt:Date.now()})).catch(()=>{});
    // Browsing does not select a song. Register actual provider IDs only.
    const items=data.tracks.map(item=>{const fresh=queuedTrackFromOnline({...item,platform:item.platform||platform}),existing=state.tracks.find(t=>t.id===fresh.id);const index=existing?state.tracks.indexOf(existing):appendTrackRecord(fresh);return index<0?null:{track:state.tracks[index],index};}).filter(Boolean);
    loaded.set(key,items);persistLibrary();catalogKey='';refresh();status(result&&!result.error?'已载入曲目，选择一首放上唱盘':'使用本机歌单快照，在线音源仍需网络');
  }
  function renderPicked(){
    const record=records.find(r=>r.key===picked),panel=$('#pickedRecord');panel.hidden=!record;
    if(!record)return;
    $('#pickedArt').src=artwork(record.cover);$('#pickedName').textContent=record.name;$('#pickedName').title=record.name;$('#pickedMeta').textContent=record.artist;
    const first=record.items.find(i=>!i.track.sourceUnavailable);$('#recordLoad').disabled=!first;$('#recordLoad').textContent=first?'放上唱盘':'暂无可播放曲目';
    const later=following(record),next=$('#recordNext');
    next.hidden=!later.length;
    next.title='保留原队列，在当前歌曲之后插入 '+later.length+' 首';
    $('#pickedStatus').textContent='';
    const list=$('#recordTracks'),head=searchable(record.name+' '+record.artist);
    const terms=query.split(/\s+/).filter(word=>word&&!head.includes(word));
    let hit=null;
    list.replaceChildren();$('.picked-copy').scrollTop=0;
    for(const[itemNo,item]of record.items.entries()){
      const b=document.createElement('button');b.type='button';b.disabled=Boolean(item.track.sourceUnavailable);b.innerHTML=`<span>${String(itemNo+1).padStart(2,'0')}</span><strong>${esc(item.track.title)}</strong><small>${esc(item.track.sourceNotice||item.track.artist)}</small>`;
      if(terms.length){
        const song=searchable(item.track.title+' '+item.track.artist);
        if(terms.every(word=>song.includes(word))){b.classList.toggle('rack-match',true);hit??=b;}
      }
      if(item.track.id===current()?.id)b.setAttribute('aria-current','true');
      b.addEventListener('click',()=>load(record,item));list.append(b);
    }
    hit?.scrollIntoView?.({block:'nearest'});
  }
  function following(record){
    if(!record||record.key==='queue')return [];
    return record.items.filter(i=>!i.track.sourceUnavailable&&i.track.id!==current()?.id).map(i=>i.track.id);
  }
  function cueNext(){
    const album=records.find(r=>r.key===picked),ids=following(album);
    if(!ids.length)return;
    // Do not truncate the listener's existing queue, even for a long playlist.
    if(state.playQueue.length+ids.length>MAX_PLAY_QUEUE_TRACKS){
      status('队列剩余位置不够，请先移除一些待播曲目');return;
    }
    replacePlayQueue([...ids,...state.playQueue]);
    putAway();
    status('已将 '+ids.length+' 首排在待播队列开头');
  }
  function load(record,item=record.items.find(i=>!i.track.sourceUnavailable)){
    if(!item)return status('这张唱片暂时没有可播放的曲目');
    const index=state.tracks.findIndex(t=>t.id===item.track.id);if(index<0)return;
    const rest=record.items.slice(record.items.indexOf(item)+1).filter(i=>!i.track.sourceUnavailable).map(i=>i.track.id);
    const prior=current(),identity=record.key;activeRecord=activeRecord||recordForTrack(prior);
    const origin=(!$('#pickedRecord').hidden?$('#pickedArt'):document.querySelector(`.sleeve[data-record="${CSS.escape(record.key)}"] img`))?.getBoundingClientRect();
    // Audio commits immediately. Decorative transitions never schedule audio.
    if(prior?.id===item.track.id){activeRecord=identity;setPlaybackIntent(true);void playAudio();}
    else{window.__rippleLoadingRecord=identity;try{selectTrack(index,true);}finally{window.__rippleLoadingRecord='';}}
    if(record.key!=='queue')replacePlayQueue(rest);
    picked='';++request;catalogKey='';refresh();
    if(origin&&motion()){
      const projected=window.RecordPlayer3D?.projectDisc(),matrix=$('#turntable').getScreenCTM();
      const target=projected||(matrix?new DOMPoint(270,240).matrixTransform(matrix):null);if(!target)return;
      const flight=document.createElement('img');flight.className='record-flight';flight.alt='';flight.src=artwork(record.cover);
      Object.assign(flight.style,{left:origin.x+'px',top:origin.y+'px',width:origin.width+'px',height:origin.height+'px'});document.body.append(flight);
      const dx=target.x-origin.x-origin.width/2,dy=target.y-origin.y-origin.height/2;
      const animation=flight.animate([{transform:'translate(0,0) rotate(-3deg)',opacity:1},{transform:`translate(${dx*.75}px,${dy*.75}px) rotate(9deg) scale(.82)`,opacity:.95,offset:.7},{transform:`translate(${dx}px,${dy}px) rotate(12deg) scale(.45)`,opacity:0}],{duration:420,easing:'cubic-bezier(.22,.65,.25,1)',fill:'forwards'});
      animation.finished.then(()=>flight.remove()).catch(()=>flight.remove());
    }
  }
  function startDrag(e,record,button){
    if(e.button!==0||!record.items.some(i=>!i.track.sourceUnavailable))return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,record,button,moved:false};
    const move=event=>{
      if(!drag||event.pointerId!==drag.id)return;
      if(!drag.moved&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>8){drag.moved=true;button.setPointerCapture(drag.id);const ghost=document.createElement('div');ghost.id='recordGhost';ghost.innerHTML=`<img src="${esc(artwork(record.cover))}" alt=""/><span>放到唱盘上</span>`;document.body.append(ghost);$('#vinylRoom').classList.add('record-dragging');}
      if(drag.moved){event.preventDefault();Object.assign($('#recordGhost').style,{left:event.clientX+'px',top:event.clientY+'px'});const r=$('#turntableSurface').getBoundingClientRect(),inside=event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom;$('#vinylRoom').classList.toggle('drop-ready',inside);}
    };
    const finish=event=>{
      if(!drag||event.pointerId!==drag.id)return;const moved=drag.moved,inside=$('#vinylRoom').classList.contains('drop-ready');
      if(moved){button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();},{once:true,capture:true});if(event.type==='pointerup'&&inside){picked=record.key;load(record);}else status('已放回唱片架');}
      cleanup();
    };
    const cleanup=()=>{button.removeEventListener('pointermove',move);button.removeEventListener('pointerup',finish);button.removeEventListener('pointercancel',finish);$('#recordGhost')?.remove();$('#vinylRoom').classList.remove('record-dragging','drop-ready');drag=null;};
    drag.cancel=cleanup;button.addEventListener('pointermove',move);button.addEventListener('pointerup',finish);button.addEventListener('pointercancel',finish);
  }
  function markup(){
    const grooves=Array.from({length:48},(_,i)=>`<circle cx="270" cy="240" r="${181-i*2.5}" fill="none" stroke="${i%4?'#343737':'#4b4f4d'}" stroke-width="${i%4?.45:.7}" opacity=".16"/>`).join('');
    return `<header class="record-room-heading"><h1>唱片室</h1></header>
    <aside class="record-shelf"><div class="rack-heading"><h2>唱片架</h2><select id="rackFilter" aria-label="唱片架来源"><option value="albums">专辑</option><option value="playlists">歌单与收藏</option></select></div><input id="rackSearch" type="search" maxlength="160" placeholder="搜歌名、专辑或歌手" aria-label="搜索唱片架"/><div class="rack-scroll"><div id="recordShelf"></div><p id="rackEmpty" hidden></p></div><div class="rack-pagination"><small id="rackCount"></small><button type="button" id="rackPrev" aria-label="上一页唱片">‹</button><button type="button" id="rackNext" aria-label="下一页唱片">›</button></div></aside>
    <div class="turntable-stage"><div class="now-record"><button id="deckAlbum" type="button" title="查看正在播放的唱片" aria-label="查看正在播放的唱片" aria-controls="pickedRecord" disabled><img id="deckAlbumArt" alt=""/></button><div class="deck-description"><h2 id="vinylTitle"></h2><p id="vinylArtist"></p></div></div>
    <div id="turntableSurface"><svg id="turntable" viewBox="0 0 640 480" aria-label="黑胶唱机"><defs>
      <linearGradient id="chassis" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="#e4e6e1"/><stop offset=".28" stop-color="#d2d6cf"/><stop offset=".5" stop-color="#f0f1eb"/><stop offset="1" stop-color="#b9c0b7"/></linearGradient>
      <linearGradient id="rim" x2="1" y2=".2"><stop stop-color="#5a635c"/><stop offset=".22" stop-color="#e5e8df"/><stop offset=".6" stop-color="#8e9990"/><stop offset=".85" stop-color="#eef0e9"/><stop offset="1" stop-color="#59635b"/></linearGradient>
      <linearGradient id="armMetal" x2="1"><stop stop-color="#65746a"/><stop offset=".4" stop-color="#f2f4ef"/><stop offset=".65" stop-color="#f9faf7"/><stop offset="1" stop-color="#8c9a90"/></linearGradient>
      <radialGradient id="vinylSheen"><stop stop-color="#272d29"/><stop offset=".45" stop-color="#151a17"/><stop offset=".8" stop-color="#1f2421"/><stop offset="1" stop-color="#090e0b"/></radialGradient>
      <filter id="discShadow" x="-25%" y="-25%" width="150%" height="160%"><feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#17231b" flood-opacity=".27"/></filter>
      <filter id="armShadow" x="-80%" y="-30%" width="300%" height="200%"><feDropShadow dx="3" dy="4" stdDeviation="2" flood-opacity=".22"/></filter>
      <clipPath id="labelClip"><circle cx="270" cy="240" r="184"/></clipPath><pattern id="brushed" width="5" height="3" patternUnits="userSpaceOnUse"><path d="M0 .5 H5" stroke="#fff" stroke-opacity=".10" stroke-width=".5"/></pattern>
    </defs>
    <rect x="52" y="430" width="64" height="22" rx="8" fill="#313c34"/><rect x="516" y="430" width="64" height="22" rx="8" fill="#313c34"/>
    <rect id="deckBase" x="28" y="31" width="584" height="408" rx="15" fill="#839083"/><rect id="deckBody" x="28" y="23" width="584" height="408" rx="15" fill="url(#chassis)" stroke="#b0b9af"/><rect x="29" y="24" width="582" height="406" rx="14" fill="url(#brushed)"/><path d="M44 24H596" stroke="#fff" stroke-opacity=".65"/><path d="M30 26V410" stroke="#fff" stroke-opacity=".25"/><path d="M32 425H602" stroke="#171e1b" stroke-opacity=".2" stroke-width="2"/>
    <g fill="#9ca69b" stroke="#727e72" stroke-width=".5"><circle cx="44" cy="39" r="3"/><circle cx="596" cy="39" r="3"/><circle cx="44" cy="416" r="3"/><circle cx="596" cy="416" r="3"/></g>
    <circle cx="270" cy="240" r="195" fill="#546056"/><circle cx="270" cy="239" r="192" fill="url(#rim)"/><circle cx="270" cy="240" r="188" fill="#101b14"/>
    <g id="recordCarrier" filter="url(#discShadow)"><g id="spinningRecord"><circle cx="270" cy="240" r="186" fill="url(#vinylSheen)"/><image id="vinylLabel" x="86" y="56" width="368" height="368" preserveAspectRatio="xMidYMid slice" clip-path="url(#labelClip)"/>${grooves}<path d="M145 110 A181 181 0 0 1 370 91 L337 134 A127 127 0 0 0 182 153Z M149 368 A177 177 0 0 0 369 387 L341 343 A127 127 0 0 1 181 325Z" fill="#a5b6a8" opacity=".065"/><circle cx="270" cy="240" r="10" fill="#eee5ce"/><circle cx="270" cy="240" r="4" fill="#17231b"/></g></g>
    <g id="vinylInlay" pointer-events="none" transform="translate(270 240)">
      <defs><linearGradient id="grooveFoil" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#a6efeb"/><stop offset=".48" stop-color="#c3e4ff"/><stop offset=".52" stop-color="#facfc6"/><stop offset="1" stop-color="#ffdf9b"/></linearGradient></defs>
      <circle r="182" fill="none" stroke="url(#grooveFoil)" stroke-width="1.25" stroke-opacity=".85"/>
      <circle r="169" fill="none" stroke="url(#grooveFoil)" stroke-width="23" stroke-dasharray=".9 4.12" stroke-opacity=".24"/>
      <circle r="36" fill="none" stroke="#ffdda1" stroke-width="1" stroke-opacity=".76"/>
    </g>
    <g id="deckLeds" pointer-events="none" transform="translate(496 296)">
      <rect width="78" height="24" rx="4" fill="#131917" stroke="#fff" stroke-opacity=".3"/>
      ${Array.from({length:12},(_,i)=>'<rect x="'+(5+i*5.8)+'" width="3.5" height="15" rx="1.2" y="-15" transform="translate(0 19) scale(1 .05)" fill="'+(i<7?'#8be8d6':'#ffd489')+'"/>').join('')}
    </g>
    <g id="outgoingRecord" pointer-events="none"></g><circle cx="270" cy="240" r="3" fill="url(#rim)"/>
    <text class="deck-inscription" x="496" y="337" font-family="Georgia,serif" font-size="22" letter-spacing="4" fill="#35453b">ripple</text><text class="deck-inscription" x="497" y="355" font-family="sans-serif" font-size="6" letter-spacing="2" fill="#59695c">DIRECT DRIVE / RP—01</text>
    <g transform="translate(76 390)"><circle r="19" fill="#9eaa9e"/><circle r="17" fill="url(#rim)" stroke="#899687"/><circle r="12" fill="#dfe5da" stroke="#9eaa99"/><path d="M0 -7V0" stroke="#5b6b5b" stroke-width="1.5"/><circle r="6" fill="none" stroke="#5b6b5b" stroke-width="1.1"/><circle cx="31" cy="0" r="2.5" fill="#b3b797"/></g>
    <rect x="500" y="381" width="68" height="24" rx="3" fill="#c1c9bc" stroke="#9aaa98"/><rect x="502" y="383" width="31" height="20" rx="2" fill="#e8ebe0"/><text x="509" y="397" font-family="sans-serif" font-size="8" fill="#4a5d4b">33⅓</text><text x="543" y="397" font-family="sans-serif" font-size="8" fill="#687766">45</text>
    <path d="M559 117 V288" stroke="#91a18e" stroke-width="3"/><rect x="550" y="260" width="18" height="7" rx="3" fill="#778b77"/>
    <circle cx="510" cy="70" r="30" fill="#a8b4a7" stroke="#8d9e8b"/><circle cx="510" cy="70" r="23" fill="url(#rim)"/><circle cx="510" cy="70" r="17" fill="#d2dace" stroke="#7e907c"/>
    <g id="tonearmAssembly" filter="url(#armShadow)" pointer-events="none"><rect x="-14" y="-46" width="28" height="28" rx="4" fill="url(#armMetal)" stroke="#81917f"/><path d="M-10 -39 H10 M-10 -35 H10 M-10 -31 H10" stroke="#93a18f"/><path d="M0 -20 V38 Q0 142 4 186 L0 260" fill="none" stroke="#637761" stroke-width="9" stroke-linecap="round"/><path d="M0 -20 V38 Q0 142 4 186 L0 260" fill="none" stroke="url(#armMetal)" stroke-width="6" stroke-linecap="round"/><path d="M-1 12V155" stroke="#fff" stroke-opacity=".75" stroke-width="1"/><rect x="-10" y="251" width="20" height="30" rx="3" fill="#485e46" stroke="#879a7f"/><path d="M-5 256V268 M0 256V268 M5 256V268" stroke="#b0bfa3" stroke-width="2"/><rect x="-6" y="276" width="12" height="7" rx="1" fill="#bf9b61"/><path d="M-10 253 H-25 V264" fill="none" stroke="#71856b" stroke-width="3"/><circle cy="280" r="2" fill="#e6e8da"/></g>
    <line id="tonearm" x1="510" y1="70" x2="430" y2="200" stroke="none"/><circle id="stylusSvg" cx="430" cy="200" r="23" fill="transparent" pointer-events="none"/>
    </svg><button id="stylus" type="button" class="needle-hit" role="slider" aria-label="拖动唱针调整播放位置" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-disabled="true"></button></div><div class="deck-caption"><output id="needleTime"></output><button type="button" id="vinylPlay">播放</button></div><p class="needle-help">拖针定位 · 松手定位 · ← → 微调 · Esc 取消</p><p id="rackStatus" role="status" aria-live="polite">点封套查看，拖到唱盘播放</p></div>
    <section id="pickedRecord" hidden aria-label="抽出的唱片"><button type="button" id="pickedClose" aria-label="放回唱片架">×</button><div class="picked-jacket"><img id="pickedArt" alt="选中唱片封套" draggable="false"/></div><div class="picked-copy"><small>SELECTED RECORD</small><h2 id="pickedName"></h2><p id="pickedMeta"></p><div class="record-actions"><button type="button" id="recordLoad">放上唱盘</button><button type="button" id="recordNext">接着听这张</button></div><p id="pickedStatus" role="status"></p><div id="recordTracks" aria-label="唱片曲目"></div></div></section>`;
  }
  function init(room){
    room.innerHTML=markup();initialized=true;room.dataset.phase='ready';
    const resetRack=()=>{$('.rack-scroll').scrollTop=0;};
    $('#rackFilter').addEventListener('change',e=>{filter=e.target.value;page=0;resetRack();refresh();});
    $('#rackSearch').addEventListener('input',e=>{query=searchable(e.target.value);page=0;resetRack();refresh();});
    $('#rackSearch').addEventListener('keydown',e=>{
      if(e.isComposing||e.key!=='Enter'||!query)return;
      const first=$('#recordShelf .sleeve');if(!first)return;
      e.preventDefault();void pick(first.dataset.record,'rackSearch');
    });
    $('#recordNext').addEventListener('click',cueNext);
    $('#deckAlbum').addEventListener('click',()=>{if(current())void pick(recordForTrack(current()),'deckAlbum');});
    $('#deckAlbumArt').addEventListener('error',()=>{const img=$('#deckAlbumArt'),fallback=artwork({...current(),coverUrl:''});if(img.src!==fallback)img.src=fallback;});
    $('#rackPrev').addEventListener('click',()=>{page--;resetRack();refresh();});$('#rackNext').addEventListener('click',()=>{page++;resetRack();refresh();});
    $('#recordLoad').addEventListener('click',()=>{const record=records.find(r=>r.key===picked);if(record)load(record);});$('#pickedClose').addEventListener('click',putAway);
    $('.record-shelf').append($('#rackStatus'));
    $('#vinylPlay').addEventListener('click',()=>$('#play').click());
    $('#pickedArt').addEventListener('error',()=>{const record=records.find(r=>r.key===picked);if(record)$('#pickedArt').src=artwork({...record.cover,coverUrl:''});});
    $('#vinylLabel').addEventListener('error',()=>$('#vinylLabel').setAttribute('href',artwork({...current(),coverUrl:''})));
    for(const e of ['play','pause','loadedmetadata','error'])audio.addEventListener(e,refresh);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing){drag?.cancel();if(picked&&!$('#vinylRoom').hidden)putAway();}});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){drag?.cancel();cancelAnimation();}});
  }
  function arm(progress){
    const parked=['lifting','removing','inserting'].includes(phase),q=RecordGeometry.needle(progress);
    $('#tonearmAssembly').setAttribute('transform',`translate(510 70) rotate(${parked?-12:q.angle*180/Math.PI-90})`);
    $('#stylus').style.pointerEvents=parked?'none':'';
    $('#vinylRoom').classList.toggle('needle-preview',window.MusicSpace?.inspect().preview!==null);
    return q;
  }
  function leave(){drag?.cancel();cancelAnimation();++request;if(operation)void ripple.netTaskCancel?.(operation).catch(()=>{});operation='';if(initialized)status('点封套查看，拖到唱盘播放');}
  window.RecordArt={artwork};window.RecordRoom={init,refresh,syncArtwork,animateSelection,arm,leave,inspect:()=>({phase,generation,picked,activeRecord,recordCount:records.length,pendingTimers:timers.length,dragging:Boolean(drag),request})};
})();

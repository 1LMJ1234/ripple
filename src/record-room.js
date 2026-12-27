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
    // The corner imprint stays outside the inscribed circle when the
    // same generated sleeve is cropped into a label or picture disc.
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" width="640" height="640">
      <defs>
        <linearGradient id="sun" x2=".2" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${accent}"/></linearGradient>
        <linearGradient id="paper" x2=".8" y2="1"><stop stop-color="#fff" stop-opacity=".23"/><stop offset=".52" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="${ink}" stop-opacity=".12"/></linearGradient>
      </defs>
      <rect width="320" height="320" fill="${paper}"/>${print}
      <rect width="320" height="320" fill="url(#paper)"/>
      <text x="21" y="31" font-family="sans-serif" font-size="10" font-weight="bold" textLength="40" lengthAdjust="spacing" fill="${ink}">RIPPLE</text>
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
  let records=[],picked='',filter='albums',query='',page=0,catalogKey='',phase='idle',generation=0,drag=null,request=0,operation='',initialized=false,activeRecord='';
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
  // One monotonic exchange clock feeds the SVG, camera and cartridge.
  // The audio engine changes track immediately. No phase owns a timer.
  let cue=null,lastProgress=0;
  function cancelAnimation(){
    ++generation;cue=null;
    document.querySelectorAll('.record-flight').forEach(n=>{n.getAnimations().forEach(a=>a.cancel());n.remove();});
    phase=current()?'ready':'idle';
    if(!initialized)return;
    const room=$('#vinylRoom');
    room.dataset.phase=phase;room.classList.remove('record-exchanging');
    $('#outgoingRecord').replaceChildren();$('#outgoingRecord').setAttribute('transform','translate(0 0)');
    $('#recordCarrier').setAttribute('transform','translate(0 0)');
    $('#stylus').style.pointerEvents='';
    window.RecordPlayer3D?.requestFinish();
  }
  function setPhase(value){
    phase=value;$('#vinylRoom').dataset.phase=value;
    if(value==='lifting')status(cue.exchange?'抬针 · 更换唱片':'抬针 · 定位曲目');
    if(value==='inserting')status('放入新唱片');
    if(value==='settling')status('落针 · '+(current()?.title||''));
  }
  function advance(now){
    if(!cue)return;
    const t=RecordGeometry.timings;
    while(cue&&now-cue.start>=t[phase]){
      cue.start+=t[phase];
      if(phase==='lifting')setPhase(cue.exchange?'removing':'settling');
      else if(phase==='removing')setPhase('inserting');
      else if(phase==='inserting')setPhase('settling');
      else{
        cancelAnimation();status('拖动唱针定位，点封套选歌');
        window.MusicSpace?.frame?.();
      }
    }
  }
  function pose(progress,now=performance.now()){
    const {exchangePose,deck,yaw}=RecordGeometry;
    const goal=current()?yaw(progress):deck.park;
    if(!cue)return {lift:current()?0:deck.restLift,park:0,x:0,y:0,yaw:goal};
    const t=Math.max(0,now-cue.start);
    const p=exchangePose(phase,t,cue.exchange);
    if(phase==='lifting'){
      p.lift+=cue.lift*(1-p.lift);
      const a=Math.min(1,Math.max(0,(t-105)/171));
      const blend=a*a*(3-2*a);
      p.yaw=cue.from+((cue.exchange?deck.park:goal)-cue.from)*blend;
    }else p.yaw=goal+(deck.park-goal)*p.park;
    return p;
  }
  function animateSelection(oldTrack,newTrack,identity) {
    if(!initialized)return;
    const oldIdentity=activeRecord||recordForTrack(oldTrack);
    const sameCollection=records.find(r=>r.key===activeRecord)?.items.some(i=>i.track.id===newTrack?.id);
    activeRecord=identity||(sameCollection?activeRecord:recordForTrack(newTrack));
    if(oldTrack?.id===newTrack?.id){refresh();return;}
    const room=$('#vinylRoom');
    if(!motion()||room.hidden||document.hidden){cancelAnimation();refresh();return;}
    const now=performance.now(),t=RecordGeometry.timings;
    // Repeated skips before the new disc is seen only replace the destination.
    if(cue?.exchange&&(phase==='lifting'||phase==='removing')){
      window.RecordPlayer3D?.requestFinish();return;
    }
    const prior=pose(lastProgress,now);
    const reverse=cue?.exchange&&phase==='inserting';
    const start=reverse?now-t.removing*(1-Math.min(1,Math.max(0,(now-cue.start)/t.inserting))):now;
    cancelAnimation();
    const exchange=!oldTrack||oldIdentity!==activeRecord||reverse;
    cue={exchange,start,from:prior.yaw,lift:prior.lift};
    room.classList.toggle('record-exchanging',exchange);
    if(exchange&&oldTrack){
      // Keep the stationary lacquer reflection separate from the spinning
      // label, including during braking and an interrupted insertion.
      const carrier=$('#recordCarrier').cloneNode(true);
      const copy=carrier.querySelector('#spinningRecord');
      copy.removeAttribute('id');copy.querySelector('image')?.setAttribute('href',artwork(oldTrack));
      copy.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
      copy.style.animation='none';copy.style.transformOrigin='270px 240px';
      copy.style.transform=getComputedStyle($('#spinningRecord')).transform;
      $('#outgoingRecord').replaceChildren(...carrier.children);
    }
    setPhase(!oldTrack?'inserting':reverse?'removing':'lifting');
    window.RecordPlayer3D?.requestFinish();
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
    const glyph=$('.deck-transport-glyph');
    if(glyph)glyph.setAttribute('d',audio.paused?'M-3 -5L5 0L-3 5Z':'M-4 -5H-1V5H-4ZM1 -5H4V5H1Z');
    $('#vinylPlay').textContent=audio.paused?'播放':'暂停';$('#vinylPlay').disabled=!t;
    $('#recordShelf').querySelectorAll('.sleeve').forEach(b=>{const r=records.find(r=>r.key===b.dataset.record),playing=r?.items.some(i=>i.track.id===t?.id);b.classList.toggle('on-deck',Boolean(playing));});
  }
  function renderShelf(){
    drag?.cancel();
    const matches=matchingAlbums();
    page=Math.min(page,Math.max(0,Math.ceil(matches.length/24)-1));const visible=matches.slice(page*24,page*24+24),shelf=$('#recordShelf'),scroll=$('.rack-scroll');const y=scroll.scrollTop;shelf.replaceChildren();
    for(const record of visible){
      const button=document.createElement('button');button.type='button';button.className='sleeve';button.dataset.record=record.key;button.setAttribute('aria-label',`${record.name}，${record.items.length||record.count||0} 首，取出查看曲目`);button.setAttribute('aria-pressed',String(record.key===picked));
      button.innerHTML=`<span class="sleeve-cover"><img alt="" draggable="false" src="${esc(artwork(record.cover))}"/><span class="sleeve-number">${String(matches.indexOf(record)+1).padStart(2,'0')}</span></span><strong>${esc(record.name)}</strong><small>${esc(record.artist)} · ${record.items.length||record.count||0} 首</small>`;
      const image=button.querySelector('img');image.addEventListener('error',()=>{image.src=artwork({...record.cover,coverUrl:''});},{once:true});
      button.addEventListener('click',event=>{
        if(event.detail&&draggedSleeves.delete(button))return;
        return pick(record.key);
      });
      button.addEventListener('pointerdown',e=>startDrag(e,record,button));shelf.append(button);
    }
    scroll.scrollTop=y;
    $('#rackTotal').textContent=String(matches.length);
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
    $('#pickedType').textContent=(record.kind==='albums'?'专辑':'歌单')+' · '+(record.items.length||record.count||0)+' 首';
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
  // A fast move can cross the entire shelf in one pointer sample. Capture
  // on press, before the threshold, and decide the drop at the release point.
  const draggedSleeves=new WeakSet();
  function startDrag(e,record,button){
    if(e.button!==0||!e.isPrimary||drag)return;
    draggedSleeves.delete(button);
    if(!record.items.some(i=>!i.track.sourceUnavailable))return;
    const room=$('#vinylRoom'),surface=$('#turntableSurface');
    const owner=new AbortController(),options={signal:owner.signal};
    const id=e.pointerId,x=e.clientX,y=e.clientY;
    let ghost,caption;
    function inside(event){
      const r=surface.getBoundingClientRect();
      return r.width>0&&r.height>0&&event.clientX>=r.left&&event.clientX<=r.right&&
        event.clientY>=r.top&&event.clientY<=r.bottom;
    }
    function clear(){
      owner.abort();
      if(button.hasPointerCapture(id))button.releasePointerCapture(id);
      ghost?.remove();
      room.classList.remove('record-dragging','drop-ready');
      drag=null;
    }
    function cancel(){
      draggedSleeves.add(button);
      clear();
      if(ghost)status('已放回唱片架');
    }
    function move(event){
      if(event.pointerId!==id)return;
      if(!ghost){
        if(Math.hypot(event.clientX-x,event.clientY-y)<=8)return;
        draggedSleeves.add(button);
        ghost=document.createElement('div');
        ghost.id='recordGhost';
        ghost.setAttribute('aria-hidden','true');
        const image=document.createElement('img');
        image.alt='';image.src=artwork(record.cover);
        caption=document.createElement('span');
        ghost.append(image,caption);document.body.append(ghost);
        room.classList.add('record-dragging');
        status('拖到唱盘上 · Esc 取消');
      }
      event.preventDefault();
      const ready=inside(event);
      room.classList.toggle('drop-ready',ready);
      if(ghost.hasAttribute('data-ready')!==ready||!caption.textContent){
        ghost.toggleAttribute('data-ready',ready);
        caption.textContent=ready?'松开放上唱盘':'拖到唱盘上';
      }
      ghost.style.transform='translate3d('+event.clientX+'px,'+event.clientY+'px,0)';
    }
    function finish(event){
      if(event.pointerId!==id)return;
      if(!ghost){clear();return;}
      if(!inside(event)){cancel();return;}
      clear();
      picked=record.key;
      load(record);
    }
    button.setPointerCapture(id);
    drag={cancel};
    button.addEventListener('pointermove',move,options);
    button.addEventListener('pointerup',finish,options);
    for(const type of ['pointercancel','lostpointercapture']){
      button.addEventListener(type,event=>{if(event.pointerId===id)cancel();},options);
    }
    window.addEventListener('blur',cancel,options);
  }
  function bindDrawing(){
    const svg=$('#turntable'),fader=$('#deckFader');
    svg.addEventListener('click',event=>{
      const action=event.target.closest('[data-deck-action]')?.dataset.deckAction;
      if(action&&['play','previous','next'].includes(action))$('#'+action)?.click();
    });
    $('#tonearmAssembly').addEventListener('pointerdown',event=>{
      if(cue||event.button!==0)return;
      event.preventDefault();event.stopPropagation();
      $('#stylus').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:event.pointerId,
        pointerType:event.pointerType,button:0,buttons:1,clientX:event.clientX,clientY:event.clientY}));
    });
    let grab=null;
    function position(event){
      const matrix=svg.getScreenCTM();
      if(!matrix)return null;
      const {C,deck}=RecordGeometry;
      const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
      return deck.recordZ+(p.y-C.y)*deck.unit;
    }
    function update(event){
      const z=position(event);
      if(z==null||!grab)return;
      const v=RecordGeometry.faderVolume(z-grab.offset);
      if(v!==state.volume)setVolume(v,false);
    }
    fader.addEventListener('pointerdown',event=>{
      if(event.button!==0||grab)return;
      const z=position(event);
      if(z==null)return;
      event.preventDefault();event.stopPropagation();
      const offset=z-RecordGeometry.volumeZ(state.volume);
      const cap=Math.abs(offset)<.009;
      grab={id:event.pointerId,y:event.clientY,cap,offset:cap?offset:0,moved:false};
      fader.setPointerCapture(event.pointerId);
    });
    fader.addEventListener('pointermove',event=>{
      if(grab?.id!==event.pointerId)return;
      if(Math.abs(event.clientY-grab.y)>3)grab.moved=true;
      if(grab.moved)update(event);
    });
    fader.addEventListener('pointerup',event=>{
      if(grab?.id!==event.pointerId)return;
      if(!grab.moved&&grab.cap)toggleMute();else update(event);
      grab=null;
    });
    for(const event of ['pointercancel','lostpointercapture']){
      fader.addEventListener(event,()=>{grab=null;});
    }
  }
  function markup(){
    const tube='M0 18V64C0 106 9 127 18 153S24 203 9 251';
    const scaleMarks=Array.from({length:21},(_,i)=>'M558 '+(420.65-i*7.828)+'h-'+(i%5?6:12)).join('');
    const grooves=Array.from({length:48},(_,i)=>`<circle cx="270" cy="240" r="${181-i*2.5}" fill="none" stroke="${i%4?'#343737':'#4b4f4d'}" stroke-width="${i%4?.45:.7}" opacity=".16"/>`).join('');
    return `<aside class="record-shelf"><div class="rack-heading"><h2>唱片架<small id="rackTotal"></small></h2><select id="rackFilter" aria-label="唱片架来源"><option value="albums">专辑</option><option value="playlists">歌单与收藏</option></select></div><input id="rackSearch" type="search" maxlength="160" placeholder="搜歌名、专辑或歌手" aria-label="搜索唱片架"/><div class="rack-scroll"><div id="recordShelf"></div><p id="rackEmpty" hidden></p></div><div class="rack-pagination"><small id="rackCount"></small><button type="button" id="rackPrev" aria-label="上一页唱片">‹</button><button type="button" id="rackNext" aria-label="下一页唱片">›</button></div></aside>
    <div class="turntable-stage"><div class="now-record"><button id="deckAlbum" type="button" title="查看正在播放的唱片" aria-label="查看正在播放的唱片" aria-controls="pickedRecord" disabled><img id="deckAlbumArt" alt=""/></button><div class="deck-description"><h2 id="vinylTitle"></h2><p id="vinylArtist"></p></div></div>
    <div id="turntableSurface"><svg id="turntable" viewBox="0 0 640 480" aria-label="黑胶唱机"><defs>
      <linearGradient id="chassis" x1="0" y1="0" x2=".94" y2=".62"><stop stop-color="#46464b"/><stop offset=".28" stop-color="#303036"/><stop offset=".72" stop-color="#3a3b40"/><stop offset="1" stop-color="#222326"/></linearGradient>
      <linearGradient id="rim" x2=".96" y2=".3"><stop stop-color="#313032"/><stop offset=".22" stop-color="#edebea"/><stop offset=".56" stop-color="#676567"/><stop offset=".84" stop-color="#f2f3f7"/><stop offset="1" stop-color="#47474d"/></linearGradient>
      <linearGradient id="armMetal" x2="0" y2="1"><stop stop-color="#57575c"/><stop offset=".21" stop-color="#edecea"/><stop offset=".4" stop-color="#9d9ca1"/><stop offset=".75" stop-color="#58585d"/><stop offset=".9" stop-color="#c4c3c3"/><stop offset="1" stop-color="#36363c"/></linearGradient>
      <radialGradient id="vinylSheen"><stop stop-color="#16161a"/><stop offset=".45" stop-color="#101014"/><stop offset=".94" stop-color="#17171b"/><stop offset="1" stop-color="#060609"/></radialGradient>
      <linearGradient id="waxLight" x1="0" y1="0" x2=".82" y2="1"><stop offset=".27" stop-color="white" stop-opacity="0"/><stop offset=".47" stop-color="#ffe9cd" stop-opacity=".13"/><stop offset=".498" stop-color="#f4f5fc" stop-opacity=".21"/><stop offset=".55" stop-color="#e8ecff" stop-opacity=".1"/><stop offset=".72" stop-color="white" stop-opacity="0"/></linearGradient>
      <radialGradient id="rubyLamp"><stop stop-color="#fff7ed"/><stop offset=".32" stop-color="#ff452c"/><stop offset=".52" stop-color="#f31105" stop-opacity=".36"/><stop offset="1" stop-color="#ee1c03" stop-opacity="0"/></radialGradient>
      <filter id="discShadow" x="-16%" y="-16%" width="132%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#0a080b" flood-opacity=".57"/></filter>
      <filter id="armShadow" x="-80%" y="-18%" width="300%" height="150%"><feDropShadow dx="6" dy="10" stdDeviation="3" flood-opacity=".44"/></filter>
      <clipPath id="labelClip"><circle cx="270" cy="240" r="61"/></clipPath>
      <clipPath id="pressingBore"><path clip-rule="evenodd" d="M84 240a186 186 0 1 0 372 0a186 186 0 1 0-372 0ZM266.5 240a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0Z"/></clipPath>
      <pattern id="brushed" width="5" height="4" patternUnits="userSpaceOnUse"><path d="M0 .5H3M4 2h1M2 3h1" stroke="#eee" stroke-opacity=".045" stroke-width=".56"/></pattern>
    </defs>
    <rect id="deckBase" x="28" y="15" width="586" height="451" rx="14" fill="#161619" filter="url(#discShadow)"/>
    <rect id="deckBody" x="28" y="8" width="586" height="452" rx="14" fill="url(#chassis)" stroke="url(#rim)"/>
    <rect x="29" y="9" width="584" height="450" rx="13" fill="url(#brushed)"/>
    <g fill="#202124" stroke="#626265" stroke-width=".6">
      <circle cx="47" cy="27" r="3"/><circle cx="594" cy="27" r="3"/><circle cx="47" cy="442" r="3"/><circle cx="594" cy="442" r="3"/>
    </g>
    <circle cx="270" cy="240" r="199" fill="#131416" stroke="url(#rim)" stroke-width="2" filter="url(#discShadow)"/>
    <g fill="none" stroke="url(#rim)" stroke-linecap="round" stroke-width="1.6">
      <circle cx="270" cy="240" r="196" stroke-dasharray=".98 6.35"/>
      <circle cx="270" cy="240" r="193.2" stroke-dasharray=".98 6.25" stroke-dashoffset="3.51"/>
      <circle cx="270" cy="240" r="190.4" stroke-dasharray=".98 6.14"/>
    </g>
    <circle cx="270" cy="240" r="188" fill="#111114" stroke="url(#rim)" stroke-width=".6"/>
    <g transform="translate(71 410)" data-deck-action="play"><title>播放或暂停</title>
      <circle r="20" fill="#141416"/><circle r="17.3" fill="url(#rim)" stroke="#adadaf"/><path d="M0 -10V0M-4 -5A7 7 0 1 0 4 -5" stroke="#262629" fill="none" stroke-width="1.65"/>
    </g>
    <circle cx="102" cy="410" r="6" fill="url(#rubyLamp)"/>
    <circle id="deckSpindle" cx="270" cy="240" r="3.2" fill="url(#rim)" stroke="#47474c" stroke-width=".6"/>
    <g id="recordCarrier" pointer-events="none">
      <g id="spinningRecord" clip-path="url(#pressingBore)">
        <circle cx="270" cy="240" r="186" fill="url(#vinylSheen)"/>
        <image id="vinylLabel" x="209" y="179" width="122" height="122" preserveAspectRatio="xMidYMid slice" clip-path="url(#labelClip)"/>
        ${grooves}
        <g fill="none" stroke="#020305" stroke-opacity=".6"><circle cx="270" cy="240" r="80"/><circle cx="270" cy="240" r="116"/><circle cx="270" cy="240" r="151"/></g>
      </g>
      <circle cx="270" cy="240" r="124" fill="none" stroke="url(#waxLight)" stroke-width="121"/>
      <circle cx="270" cy="240" r="62" fill="none" stroke="#09090b" stroke-width="1.1"/>
      <circle cx="270" cy="240" r="5.6" fill="none" stroke="url(#rim)" stroke-width=".7"/>
    </g>
    <g id="vinylInlay" pointer-events="none" transform="translate(270 240)">
      <circle r="183" fill="none" stroke="#d7e3f3" stroke-width="1" stroke-opacity=".45"/>
      <circle r="130" fill="none" stroke="#aca083" stroke-width="104" stroke-dasharray=".8 75" stroke-opacity=".085"/>
    </g>
    <g id="outgoingRecord" pointer-events="none"></g>
    <g id="deckLeds" pointer-events="none" transform="translate(411 418) scale(1.32 .74)">
      <rect width="78" height="24" rx="4" fill="#17171d" stroke="#fff" stroke-opacity=".13"/>
      ${Array.from({length:12},(_,i)=>'<rect x="'+(5+i*5.8)+'" width="3.5" height="15" rx="1.2" y="-15" transform="translate(0 19) scale(1 .05)" fill="'+(i<7?'#8be8d6':'#ffd489')+'"/>').join('')}
    </g>
    <g fill="#28282c" stroke="url(#rim)" stroke-width="1.1">
      <g transform="translate(121.5 438)" data-deck-action="previous"><title>上一首</title><circle r="11"/><path d="M3 -4L-3 0L3 4ZM-4 -4V4" fill="#e7e7ec" stroke="#e7e7ec"/></g>
      <g transform="translate(157.6 438)" data-deck-action="play"><title>播放或暂停</title><circle r="13"/><path class="deck-transport-glyph" d="M-3 -5L5 0L-3 5Z" fill="#e7e7ec" stroke="none"/></g>
      <g transform="translate(193.7 438)" data-deck-action="next"><title>下一首</title><circle r="11"/><path d="M-3 -4L3 0L-3 4ZM4 -4V4" fill="#e7e7ec" stroke="#e7e7ec"/></g>
    </g>
    <g id="deckFader"><title>拖动推子调节音量，点击推子静音</title>
      <rect x="560" y="246" width="36" height="192" rx="4" fill="#232327" stroke="#55555b"/>
      <rect x="575" y="255" width="6" height="174" rx="2" fill="#0d0d0f" stroke="#49494d"/>
      <path d="${scaleMarks}" stroke="#c0bfc0" stroke-width=".9"/>
      <g id="deckVolumeCap">
        <rect x="-15.5" y="-7.5" width="31" height="15" rx="2" fill="url(#armMetal)" stroke="#77777e"/>
        <path d="M-15 0H15" stroke="#1c1b1e"/>
      </g>
    </g>
    <circle cx="510" cy="70" r="29" fill="#151518" stroke="#242427" stroke-width="4"/>
    <circle cx="510" cy="70" r="25" fill="url(#rim)" stroke="#313137"/>
    <circle cx="510" cy="70" r="21" fill="#313136" stroke="#131316" stroke-width="2"/>
    <circle cx="555" cy="70" r="8" fill="url(#rim)" stroke="#202024"/>
    <path d="M555 64V70" stroke="#33333a" stroke-width="2"/>
    <g transform="translate(545 274)"><circle r="10" fill="#101012"/><rect x="-10" y="-4" width="20" height="8" rx="3" fill="url(#armMetal)"/></g>
    <g id="tonearmAssembly" filter="url(#armShadow)">
      <title>拖动唱臂预览位置，松开后跳播</title>
      <rect x="-5" y="-63" width="10" height="50" fill="url(#rim)"/>
      <rect x="-18" y="-60" width="36" height="28" rx="4" fill="url(#rim)" stroke="#39393b"/>
      <path d="M-18 -55H18M-18 -51H18M-18 -47H18M-18 -43H18M-18 -39H18" stroke="#2e2e33" stroke-opacity=".7"/>
      <rect x="-16" y="-35" width="32" height="6" rx="1" fill="#222226"/>
      <path d="M0 -29V30" stroke="#a7a7aa" stroke-width="10"/>
      <rect x="-21" y="-13" width="42" height="26" rx="6" fill="url(#armMetal)"/>
      <rect x="-13" y="-15" width="26" height="30" rx="5" fill="#404045" stroke="#18181b"/>
      <circle r="8" fill="url(#rim)"/><path d="M-4 -2L4 2" stroke="#33333a" stroke-width="2"/>
      <g fill="none" stroke-linecap="round">
        <path d="${tube}" stroke="#16161a" stroke-width="10.7"/>
        <path d="${tube}" stroke="#a09fa3" stroke-width="9.5"/>
        <path d="${tube}" stroke="#fffffe" stroke-opacity=".81" stroke-width="3.2" transform="translate(-1.9 0)"/>
        <path d="${tube}" stroke="#25252a" stroke-opacity=".41" stroke-width="1.5" transform="translate(2.7 0)"/>
      </g>
      <rect x="-7" y="16" width="14" height="12" rx="1" fill="url(#rim)"/>
      <g transform="translate(0 280) rotate(17.76)">
        <rect x="-6" y="-37" width="12" height="18" rx="1" fill="url(#rim)"/>
        <path d="M-6 -34H6M-6 -31H6M-6 -25H6" stroke="#434348"/>
        <path d="M9 -17Q22 -17 22 -12V-4" stroke="#c4c4c8" fill="none" stroke-width="2"/>
        <rect x="-7.5" y="-5" width="15" height="13" rx="1" fill="#c39c6a"/>
        <rect x="-10" y="-27" width="20" height="34" rx="3" fill="#26262a" stroke="#1a1a1e"/>
        <path d="M-4 -21V-7M4 -21V-7" stroke="#0b0b0d" stroke-width="3.5" stroke-linecap="round"/>
        <circle cx="-5" cy="-3" r="2.1" fill="url(#rim)"/><circle cx="5" cy="-3" r="2.1" fill="url(#rim)"/>
      </g>
    </g>
    <line id="tonearm" x1="510" y1="70" x2="430" y2="200" stroke="none"/><circle id="stylusSvg" cx="430" cy="200" r="23" fill="transparent" pointer-events="none"/>
    </svg><button id="stylus" type="button" class="needle-hit" role="slider" aria-label="拖动唱针调整播放位置" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-disabled="true"></button></div><div class="deck-caption"><output id="needleTime"></output><button type="button" id="vinylPlay">播放</button></div><p class="needle-help">拖针定位 · 松手定位 · ← → 微调 · Esc 取消</p><p id="rackStatus" role="status" aria-live="polite">点封套查看，拖到唱盘播放</p></div>
    <section id="pickedRecord" hidden aria-label="抽出的唱片"><button type="button" id="pickedClose" aria-label="放回唱片架">×</button><div class="picked-jacket"><img id="pickedArt" alt="选中唱片封套" draggable="false"/></div><div class="picked-copy"><small id="pickedType"></small><h2 id="pickedName"></h2><p id="pickedMeta"></p><div class="record-actions"><button type="button" id="recordLoad">放上唱盘</button><button type="button" id="recordNext">接着听这张</button></div><p id="pickedStatus" role="status"></p><div id="recordTracks" aria-label="唱片曲目"></div></div></section>`;
  }
  function init(room){
    room.innerHTML=markup();bindDrawing();initialized=true;room.dataset.phase='ready';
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
    document.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||e.isComposing)return;
      if(drag){e.preventDefault();e.stopPropagation();drag.cancel();}
      else if(picked&&!room.hidden)putAway();
    });
    document.addEventListener('visibilitychange',()=>{if(document.hidden){drag?.cancel();cancelAnimation();}});
  }
  function arm(progress){
    lastProgress=progress;
    const p=pose(progress),q=RecordGeometry.needle(progress);
    $('#tonearmAssembly').setAttribute('transform','translate(510 70) rotate('+(-p.yaw*180/Math.PI)+')');
    if(cue?.exchange){
      const moving=phase==='removing'?'#outgoingRecord':'#recordCarrier';
      const {unit,spindleClearance}=RecordGeometry.deck;
      // Keep the centre hole aligned until the pressing clears the crown.
      const rise=Math.max(0,p.y-spindleClearance);
      $(moving).setAttribute('transform','translate('+(p.x/unit)+' '+(-rise/unit*.44)+')');
    }
    $('#stylus').style.pointerEvents=cue?'none':'';
    $('#vinylRoom').classList.toggle('needle-preview',window.MusicSpace?.inspect().preview!==null);
    updateFader();
    return q;
  }
  function updateFader(){
    const cap=$('#deckVolumeCap');
    if(!cap)return;
    const {volumeZ,C,deck}=RecordGeometry;
    const transform='translate(578 '+(C.y+(volumeZ(state.volume)-deck.recordZ)/deck.unit)+')';
    if(cap.getAttribute('transform')!==transform)cap.setAttribute('transform',transform);
  }
  function leave(){drag?.cancel();cancelAnimation();++request;if(operation)void ripple.netTaskCancel?.(operation).catch(()=>{});operation='';if(initialized)status('点封套查看，拖到唱盘播放');}
  window.RecordArt={artwork};window.RecordRoom={init,refresh,syncArtwork,animateSelection,advance,pose,arm,updateFader,leave,get cueActive(){return Boolean(cue);},inspect:()=>({phase,generation,picked,activeRecord,recordCount:records.length,pendingTimers:0,changing:Boolean(cue),exchanging:Boolean(cue?.exchange),dragging:Boolean(drag),request})};
})();

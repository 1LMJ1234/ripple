// Daily ordering stays in memory. No listening history, private-server metadata
// or recommendation candidates are transmitted to an external recommender.
(function(root){
  'use strict';
  const localDay=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const norm=v=>String(v||'').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
  const songKey=t=>norm(t.artist)+'\0'+norm(t.title);
  function eligible(t,blocked,offline){
    return typeof t?.id==='string'&&t.id.trim()&&typeof t.title==='string'&&t.title.trim()&&!t.live&&!t.sourceUnavailable&&!blocked.has(t.id)
      &&(!t.source||t.source==='local'||t.offlineAudio||!offline&&['netease','qq','kugou'].includes(t.source))
      &&!['studio','podcast','feeds','radio','direct','webdav','jellyfin','navidrome'].includes(t.source);
  }
  function order(tracks,{day,liked,recent,blocked,offline,privateMode,penalty,random}){
    const history=new Map(),ids=new Set(),pool=[];
    // Most recent first. An older duplicate must not erase the recent-play penalty.
    if(!privateMode&&Array.isArray(recent))for(let i=Math.min(60,recent.length)-1;i>=0;i--)history.set(recent[i],i);
    for(const t of tracks){
      if(!eligible(t,blocked,offline)||ids.has(t.id))continue;
      ids.add(t.id);pool.push(t);
    }
    const artists=new Map();
    if(!privateMode)for(const t of pool){
      const a=norm(t.artist);
      if(a&&(liked.has(t.id)||history.has(t.id)))artists.set(a,(artists.get(a)||0)+(liked.has(t.id)?2:1));
    }
    const seen=new Set(),singers=new Set(),unique=[],repeat=[];
    const scored=pool.map(t=>{
      const i=history.get(t.id),a=norm(t.artist),love=!privateMode&&liked.has(t.id);
      const affinity=Math.min(1,(artists.get(a)||0)*.25);
      // Favour familiarity, leave room for deep cuts, discourage immediate repeats.
      const bias=privateMode?0:affinity*.23+(love?.2:0)+(i===undefined?.13:i<8?-.47:.04)-Math.min(.8,penalty(t)/65);
      const score=random(t,day)+bias+((t.offlineAudio||t.path) ? .03 : 0);
      return {t,a,score};
    }).sort((a,b)=>b.score-a.score||(a.t.id<b.t.id?-1:a.t.id>b.t.id?1:0));
    for(const {t,a} of scored){
      const key=songKey(t);
      if(seen.has(key))continue;
      seen.add(key);
      if(a&&singers.has(a))repeat.push(t);
      else{unique.push(t);singers.add(a);}
    }
    return unique.concat(repeat).slice(0,90);
  }
  if(typeof module==='object'&&module.exports){module.exports={localDay,order};return;}
  const tabs={picks:'为你',hot:'热歌',fresh:'新歌',rising:'飙升',cloud:'网易云日推'};
  const charts={hot:'3778678',fresh:'3779629',rising:'19723756',cloud:'daily'};
  const headings={picks:'每日推荐',hot:'热歌榜',fresh:'新歌榜',rising:'飙升榜',cloud:'网易云日推'};
  const e=s=>escapeHtml(String(s??''));
  const icon=path=>'<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
  const play=icon('<path fill="currentColor" stroke="none" d="M5 4.8Q5 2.2 7.4 3.6L20 10.8Q22.1 12 20 13.2L7.4 20.4Q5 21.8 5 19.2Z"/>');
  const pause=icon('<path stroke-width="4.25" d="M8 5v14m8-14v14"/>');
  const add=icon('<path d="M3 6h12M3 11h9M3 16h6m8-4v9m-4.5-4.5h9"/>');
  const next=icon('<path d="M4 12a8 8 0 0 1 14-5l2 2m0-5v5h-5M20 12a8 8 0 0 1-14 5l-2-2m0 5v-5h5"/>');
  const labels={netease:'网易云',qq:'QQ 音乐',kugou:'酷狗'};
  let host,deck,list,empty,title,more,all,note,detail;
  let tab='picks',pool=[],shown=[],page=0,per=9,requested='',sequence=0,operation='',pending=false;
  let lastState='',local=null,resume=false,privacy=false,lastDay='',timer=0;
  const memory=new Map();
  const active=()=>!!host?.isConnected&&state.activeView==='online'&&state.onlineSource==='mix'&&!$('#sourceHome').hidden;
  function cancel(){
    if(operation)void ripple.netTaskCancel(operation).catch(()=>{});
    sequence++;operation='';pending=false;
    clearTimeout(timer);timer=0;
    list?.querySelectorAll("[aria-busy]").forEach(b=>b.removeAttribute("aria-busy"));
  }
  function leave(){
    if(local)local.recheck=true;
    if(pending||tab==='cloud')resume=true;
    cancel();requested='';
    if(tab==='cloud'){pool=[];shown=[];deck?.replaceChildren();showDetail(null);}
  }
  function mount(box,trial){
    cancel();
    box.innerHTML='<section class="picks" aria-label="歌曲推荐">'+
      '<header class="pick-head"><div class="pick-heading"><h2></h2><span></span></div>'+
      '<div class="pick-tabs" role="group" aria-label="推荐来源">'+Object.entries(tabs).map(([key,label])=>'<button type="button" data-shelf="'+key+'">'+label+'</button>').join('')+'</div>'+
      '<div class="pick-actions"><button type="button" data-turn>'+next+'换一批</button><button type="button" data-group title="先听这组歌曲，原队列保留在后面">'+play+'播放这组</button></div></header>'+
      '<div class="pick-deck"></div><div class="pick-empty" hidden></div>'+
      '<div class="pick-note" role="status"></div><div class="pick-detail" aria-hidden="true" hidden></div></section><div class="source-showcase pick-original">'+trial+'</div>';
    host=box.querySelector('.picks');deck=host.querySelector('.pick-deck');title=host.querySelector('h2');
    empty=host.querySelector('.pick-empty');list=host.querySelector('.pick-tabs');
    note=host.querySelector('.pick-note');detail=host.querySelector('.pick-detail');
    more=host.querySelector('[data-turn]');all=host.querySelector('[data-group]');
    host.addEventListener('click',action);
    deck.addEventListener('focusin',event=>showDetail(event.target));
    deck.addEventListener('focusout',()=>showDetail(null));
    host.addEventListener('error',evt=>{
      const img=evt.target;
      if(img.tagName!=='IMG'||!img.dataset.fallback)return;
      const fallback=RecordArt.artwork({id:img.dataset.fallback});delete img.dataset.fallback;img.src=fallback;
      if(img.closest('.pick-hero'))img.closest('.pick-hero').style.removeProperty('--sleeve');
    },true);
    // A high-rate pointer should not measure, paint and reflow every sample.
    let lightFrame=0,focus=null,x=0,y=0;
    const paintLight=()=>{
      lightFrame=0;
      if(!focus?.isConnected||!active()||!motionAllowed())return;
      const r=focus.getBoundingClientRect();
      if(!r.width||!r.height)return;
      const horizontal=Math.max(0,Math.min(1,(x-r.x)/r.width));
      focus.style.setProperty('--mx',(horizontal*100).toFixed(1)+'%');
      focus.style.setProperty('--my',((y-r.y)/r.height*100).toFixed(1)+'%');
    };
    host.addEventListener('pointermove',ev=>{
      if(ev.pointerType==='touch'||!motionAllowed())return;
      focus=ev.target.closest('.pick-hero,.pick-row');
      x=ev.clientX;y=ev.clientY;
      if(focus&&!lightFrame)lightFrame=requestAnimationFrame(paintLight);
    },{passive:true});
    host.addEventListener('pointerleave',()=>{focus=null;});
    tab='picks';resume=true;page=0;pool=[];shown=[];requested='';
  }
  // :focus stops matching while the window is inactive, even if the keyboard
  // target survives a move to another display.
  const focusedControl=()=>deck.contains(document.activeElement)?document.activeElement.closest('button'):null;
  function showDetail(control){
    const button=control?.closest('article')?.querySelector('[data-listen]');
    const text=button?.title||'';
    detail.textContent=text;
    detail.hidden=!text;
    note.hidden=!!text;
  }
  function refreshAccess(){
    // Metadata may arrive while the shelf is hidden behind search results.
    lastState='';
    sync();
  }
  function sync(){
    if(!active())return;
    const current=state.tracks[state.current]?.id||'';
    const key=current+'|'+state.playing;
    if(key===lastState)return;
    lastState=key;
    deck.querySelectorAll('[data-listen]').forEach((button,i)=>{
      const item=shown[i];if(!item)return;
      const selected=current===item.id,playing=selected&&state.playing;
      const row=button.closest('article');
      if(row.classList.contains('playing')!==playing)button.querySelector('.pick-toggle').innerHTML=playing?pause:play;
      row.classList.toggle('picked',selected);
      row.classList.toggle('playing',playing);
      if(selected)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
      const access=MusicSearch.trackAccess(item);
      const clip=access?.type==='clip';
      // The library's duration may be left over from an earlier preview.
      const seconds=access ? access.duration || (!clip && item.catalogDuration) : item.duration;
      const time=Number.isFinite(+seconds)&&+seconds>0?formatTime(+seconds):'';
      const badge=button.querySelector('.pick-preview');
      badge.dataset.range=access?.type||'';
      badge.textContent=clip&&time?'试听 '+time:access?.label||'';
      button.querySelector('time').textContent=clip?'':time;
      const source=item.offlineAudio?'已下载':labels[item.source]||'本地';
      const summary=[item.title,item.artist||'未知歌手',item.album,source,badge.textContent].filter(Boolean).join(' · ');
      button.title=summary;
      button.setAttribute('aria-label',(playing?'暂停 ':'播放 ')+summary);
      row.querySelector('[data-next]').setAttribute('aria-label','下一首播放 '+summary);
    });
    showDetail(focusedControl());
  }
  function render(){
    title.textContent=headings[tab];
    const date=localDay(new Date()).slice(5).replace('-',' / ');
    title.nextElementSibling.textContent=tab==='picks'?date:'网易云';
    for(const b of list.children)b.setAttribute('aria-pressed',String(b.dataset.shelf===tab));
    const size=Math.min(per,pool.length);
    if(page>=pool.length)page=0;
    if(tab==='picks'&&local)local.page=page;
    shown=pool.slice(page,page+size);
    more.disabled=pool.length<=per||pending;all.disabled=!shown.length||pending;
    deck.hidden=!shown.length;empty.hidden=!!shown.length;
    deck.dataset.count=String(shown.length);
    if(!shown.length){
      const terms=['晴天','茉莉花','喜欢你','夜曲'];
      empty.innerHTML='<strong>暂无可推荐的歌曲</strong><div>'+terms.map(q=>'<button type="button" data-find="'+q+'">'+q+'</button>').join('')+'</div>';
    }
    const card=(t,i)=>{
      const name=e(t.title),artist=e(t.artist||'未知歌手'),id=e(t.id);
      const src=t.source==='netease'&&t.coverUrl?SourceBrowser.thumbnail({platform:t.source,id:t.id,coverUrl:t.coverUrl},i?160:512):RecordArt.artwork(t);
      const source=t.offlineAudio?'已下载':labels[t.source]||'本地';
      const number=String(page+i+1).padStart(2,'0');
      const picture='<img draggable="false" alt="" src="'+e(src)+'" data-fallback="'+id+'">';
      const tag='<span class="pick-title"><strong>'+name+'</strong><small><span class="pick-preview"></span>'+artist+'</small></span>';
      return '<article class="'+(i?'pick-row':'pick-hero')+'"><button type="button" data-listen="'+i+'" data-track-id="'+id+'">'+
        (i?'<span class="pick-index">'+number+'</span><span class="pick-thumb">'+picture+'<i class="pick-toggle">'+play+'</i></span>'+tag+'<time></time>':
        '<span class="pick-print"><i></i>'+picture+'</span><span class="pick-origin">'+source+'<time></time></span>'+tag+'<i class="pick-toggle">'+play+'</i>')+
        '</button><button type="button" data-next="'+i+'" title="下一首播放">'+add+'</button></article>';
    };
    deck.innerHTML=shown.length?card(shown[0],0)+'<div class="pick-songs">'+shown.slice(1).map((t,i)=>card(t,i+1)).join('')+'</div>':'';
    for(const picture of deck.querySelectorAll('img')){
      if(!picture.complete){
        const placeholder=RecordArt.artwork({id:picture.dataset.fallback});
        picture.classList.add('pick-wait');
        const surface=picture.parentNode;
        surface.style.setProperty('--print', 'url('+JSON.stringify(placeholder)+')');
        picture.addEventListener('load',()=>{picture.classList.remove('pick-wait');surface.style.removeProperty('--print');},{once:true});
      }
    }
    const hero=deck.querySelector('.pick-hero');
    if(hero){
      const img=hero.querySelector('img');
      hero.style.setProperty('--sleeve','url('+JSON.stringify(RecordArt.artwork({id:shown[0].id}))+')');
      const apply=()=>hero.style.setProperty('--sleeve','url('+JSON.stringify(img.src)+')');
      if(img.complete&&img.naturalWidth)apply();else img.addEventListener('load',apply,{once:true});
    }
    note.textContent=pending?'正在读取网易云歌曲…':tab==='picks'?(pool.length?(privacy?'仅使用曲库歌曲':'根据曲库、收藏与最近播放在本机挑选')+' · '+(page+1)+'–'+(page+shown.length)+' / '+pool.length:'导入本地歌曲后，在这里查看每日推荐。也可以点歌名搜索，或试听下方原声。'):'网易云 · '+(page+1)+'–'+(page+shown.length)+' / '+pool.length+' · 实际可听版本以平台为准';
    refreshAccess();
    if(motionAllowed()&&shown.length){
      const rows=deck.querySelectorAll('article');
      rows.forEach((row,i)=>row.animate([{opacity:.35,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:330,delay:i*17,fill:'backwards',easing:'cubic-bezier(.18,.8,.21,1)'}));
    }
  }
  function sameMembers(a,b){
    if(a.size!==b.size)return false;
    for(const id of a)if(!b.has(id))return false;
    return true;
  }
  // Keep one in-memory local shelf across chart visits. Playback can update
  // history and append a stream without moving the group under the pointer.
  function localChanged(){
    const {tracks,liked,radioBlocked,libraryRevision}=state;
    if(local.library!==tracks||tracks.length<local.snapshot.length||local.online!==navigator.onLine||
      !sameMembers(local.blocked,radioBlocked)||!privacy&&!sameMembers(local.liked,liked))return true;
    if(local.pool.some(t=>!eligible(t,radioBlocked,!navigator.onLine)))return true;
    if(local.recheck||local.revision!==libraryRevision){
      if(local.snapshot.some((t,i)=>tracks[i]!==t))return true;
      local.revision=libraryRevision;local.recheck=false;
    }
    if(tracks.length>local.snapshot.length){
      const added=tracks.slice(local.snapshot.length);
      if(!local.pool.length||added.some(t=>t&&(!t.source||t.source==='local'||t.offlineAudio)))return true;
      local.snapshot.push(...added);
    }
    return false;
  }
  function chooseLocal(){
    cancel();tab='picks';page=0;
    pool=order(state.tracks,{day:lastDay,liked:state.liked,recent:state.recentTracks,blocked:state.radioBlocked,
      offline:!navigator.onLine,privateMode:privacy,penalty:t=>ExperienceTools.feedbackPenalty(t),random:stableTrackNoise});
    local={pool,page,library:state.tracks,snapshot:state.tracks.slice(),revision:state.libraryRevision,
      liked:privacy?null:new Set(state.liked),blocked:new Set(state.radioBlocked),online:navigator.onLine};
    render();
  }
  async function fetchSet(name){
    if(pending&&requested===name)return;
    cancel();requested=name;scheduleDay();
    const cache=memory.get(name);
    if(!navigator.onLine){note.textContent='当前离线，联网后可查看网易云歌曲';more.disabled=pool.length<=per;all.disabled=!shown.length;return;}
    if(cache&&cache.day===lastDay&&name!=='cloud'){
      tab=name;pool=cache.pool;page=0;render();return;
    }
    const seq=++sequence;
    operation='picks:'+Date.now()+':'+seq;pending=true;
    note.textContent='正在读取'+headings[name]+'…';more.disabled=all.disabled=true;
    list.querySelector('[data-shelf="'+name+'"]').setAttribute('aria-busy','true');
    const res=await ripple.playlistTracks({platform:'netease',id:charts[name],operationId:operation}).catch(()=>null);
    if(seq!==sequence||!active())return;
    operation='';pending=false;
    list.querySelectorAll("[aria-busy]").forEach(b=>b.removeAttribute("aria-busy"));
    const ids=new Set();
    const tracks=(res?.tracks||[]).filter(t=>{
      if(t?.platform!=='netease'||!t.id||!t.title||ids.has(t.id))return false;
      ids.add(t.id);return true;
    }).map(t=>({...queuedTrackFromOnline(t),remote:t}));
    if(!tracks.length){
      render();
      note.textContent=name==='cloud'?'日推暂不可用，请在「账号与音质」确认网易云登录状态':'暂时没有收到榜单，稍后可以重试';
      return;
    }
    if(!privacy&&name!=='cloud')memory.set(name,{day:lastDay,pool:tracks});
    tab=name;pool=tracks;page=0;render();
  }
  function scheduleDay(){
    if(timer||!active())return;
    const now=new Date(),midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
    timer=setTimeout(()=>{
      timer=0;
      if(localDay(new Date())!==lastDay)refresh();else scheduleDay();
    },Math.min(60000,midnight-now));
  }
  function refresh(force=false){
    if(!active()||document.body.classList.contains('app-booting'))return;
    const day=localDay(new Date()),priv=ExperienceTools.privateMode();
    const n=host.clientWidth<880?5:9;
    const resize=per!==n,returning=resume;per=n;resume=false;
    if(force||!local||day!==lastDay||priv!==privacy||((returning||tab==='picks')&&localChanged())){
      if(priv!==privacy)memory.clear();
      privacy=priv;lastDay=day;
      chooseLocal();
    }else if(returning){
      cancel();tab='picks';pool=local.pool;page=Math.floor(local.page/per)*per;
      render();
    }else if(resize){
      // Keep the visible collection in reach when moving between monitors.
      const focused=focusedControl();
      const pos=Number(focused?.dataset.listen??focused?.dataset.next??0);
      const index=page+pos;
      page=Math.floor(index/per)*per;
      render();
      if(focused){
        const control=focused.hasAttribute('data-next')?'next':'listen';
        deck.querySelector('[data-'+control+'="'+(index-page)+'"]')?.focus({preventScroll:true});
      }
    }
    else sync();
    scheduleDay();
  }
  async function action(ev){
    const b=ev.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.shelf){
      if(b.dataset.shelf==='picks'){resume=true;refresh();}else void fetchSet(b.dataset.shelf);
      return;
    }
    if(b.dataset.find)return void SourceBrowser.pick('mix',b.dataset.find);
    if(b.hasAttribute('data-turn')){
      page+=per;if(page>=pool.length)page=0;render();return;
    }
    const group=b.hasAttribute('data-group');
    const t=shown[group?0:Number(b.dataset.listen??b.dataset.next)];
    if(!t)return;
    const index=state.tracks.findIndex(x=>x?.id===t.id);
    if(!t.remote&&!eligible(state.tracks[index],state.radioBlocked,!navigator.onLine))return refresh(true);
    if(b.dataset.next!==undefined){
      if(t.remote)return queueOnlineNext(t.remote);
      if(index>=0&&enqueueTrackNext(state.tracks[index]))toast('下一首播放「'+t.title+'」');
      return;
    }
    if(!group&&state.current===index&&index>=0){await togglePlay();sync();return;}
    const batch=group?shown.slice(1):[];
    if(t.remote){
      const ok=await playOnlineTrack(t.remote,b,{stay:true});
      if(!ok)return;
    }
    else if(index>=0)selectTrack(index,true);
    else return refresh(true);
    if(state.tracks[state.current]?.id!==t.id)return;
    if(batch.length){
      const slots=[],available=MAX_PLAY_QUEUE_TRACKS-state.playQueue.length;
      const lookup=new Set(state.tracks.filter(x=>x&&!x.sourceUnavailable).map(x=>x.id));
      let added=false;
      for(const song of batch){
        if(slots.length>=available)break;
        if(!song.remote&&!eligible(song,state.radioBlocked,!navigator.onLine))continue;
        if(!lookup.has(song.id)&&song.remote&&appendTrackRecord(queuedTrackFromOnline(song.remote))>=0){
          lookup.add(song.id);added=true;
        }
        if(lookup.has(song.id))slots.push({trackId:song.id});
      }
      if(added)persistLibrary();
      if(slots.length){
        state.playQueue=slots.concat(state.playQueue);persistPlayQueue();
        toast('接着听这组中的 '+slots.length+' 首，原队列保留在后面');
      }else toast('没有可加入的位置，原队列已保留');
    }
    sync();
  }
  root.DailyPicks={mount,refresh,sync,refreshAccess,leave,inspect:()=>({tab,day:lastDay,count:pool.length,shown:shown.length,per,page,pending,privacy})};
})(typeof window==='object'?window:globalThis);

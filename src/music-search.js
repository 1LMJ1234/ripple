/* One public query, progressively populated. Playback still belongs to the
   standard transport. No hidden streams or speculative metadata checks. */
function createMusicSearch(ripple){
  'use strict';
  const M=MusicSearchCore,C=SourceCatalog;
  const runner=M.create({request:payload=>ripple.netSearch(payload),cancel:id=>ripple.netTaskCancel(id)});
  const observations=new Map();
  const labels={catalog:'整曲源',full:'已核整曲',pending:'核时长',uncertain:'时长有差异',unlisted:'未标时长',clip:'试听',login:'需登录',restricted:'权限受限',failed:'未能播放',spoken:'音频资料'};
  const help={catalog:'来源提供整段录音，播放时再核对时长',full:'本次音频时长与曲目标注相符',
    pending:'暂未确认。点击只读取时长，不打断播放',uncertain:'音频时长与曲目标注不符',unlisted:'没有曲库标注的时长可供比较',
    clip:'来源提供试听或当前音频明显短于曲目标注',login:'需连接自己的账号，权限由平台决定',
    restricted:'平台未开放当前内容，可选择其他版本',failed:'上次未能播放，点击歌曲可重试',spoken:'发音、朗读或访谈类录音，不计入整曲'};
  let view=null,probe=null,batch=null,playing=null,serial=0,flushTimer=0,expiryTimer=0;
  const key=item=>M.identity(item)+'|'+state.audioQuality;
  function observation(item){
    const id=key(item);
    // A two-minute probe is only evidence about a past request. The media
    // element can still identify the exact recording it has loaded, even
    // through a long pause. Never lend that evidence to a different stream.
    if(playing?.key===id&&playing.selection===state.trackSelectionGeneration&&
        audio.currentSrc===playing.src&&audio.readyState>0&&!audio.error)return playing;
    const value=observations.get(id);
    return value&&value.until>Date.now()?value:null;
  }
  const kind=item=>M.access(item,state.authFlow.statuses[item.platform],observation(item));
  const version=item=>C.get(item.platform).label+' · '+(item.artist||'未知艺人')+'《'+item.title+'》';
  function badgeInfo(item){
    const value=observation(item);
    const type=M.access(item,state.authFlow.statuses[item.platform],value);
    if(!type)return null;
    if(type==='pending'){
      const active=probe?.key===key(item);
      return {type,title:active?'点击取消':help.pending,caption:active?'核对中…':labels.pending,
        action:(active?'取消核对':'核对时长')+' · '+version(item)};
    }
    const description=value?.duration?'实际 '+formatTime(value.duration)+' · ':'';
    const caption=type==='clip'&&value?.duration?'试听 '+formatTime(value.duration):labels[type];
    return {type,title:description+help[type],caption};
  }
  function badge(item,info=badgeInfo(item)){
    if(!info)return '';
    const {type,title,caption,action}=info;
    if(type==='login'&&C.mixed.includes(item.platform))return '<button type="button" data-access="login" data-result-login aria-label="连接'+C.get(item.platform).label+'账号 · '+escapeHtml(version(item))+'" title="连接自己的'+C.get(item.platform).label+'账号">'+caption+'</button>';
    if(action)return '<button type="button" data-access="pending" data-check-duration aria-label="'+escapeHtml(action)+'" title="'+title+'">'+caption+'</button>';
    return '<span data-access="'+type+'" title="'+title+'">'+caption+'</span>';
  }
  // A result has exactly the same actions in list, grid and collage. Keep
  // buttons stable while the wall pans, the artwork arrives or a probe runs.
  function poster(slot,item){
    const info=badgeInfo(item);
    if(!info){
      if(!slot.hidden){slot.hidden=true;slot.replaceChildren();slot._markup='';}
      return '';
    }
    const markup=badge(item,info);
    if(slot._markup!==markup){
      const focused=slot.contains(document.activeElement);
      slot.hidden=false;slot.innerHTML=markup;slot._markup=markup;
      if(focused)(slot.querySelector('button')||slot.closest('article')).focus({preventScroll:true});
    }
    return info.caption;
  }
  function action(target,item){
    if(target.closest('[data-check-duration]')){void check(item);return true;}
    if(target.closest('[data-result-login]')&&C.mixed.includes(item.platform)){
      void connectPlatform(item.platform);return true;
    }
    return false;
  }
  function updateBadges(){
    window.DailyPicks?.refreshAccess?.();
    for(const node of document.querySelectorAll('#onlineList [data-access]')){
      const row=node.closest('[data-online]');
      const item=state.onlineRows[Number(row?.dataset.online)];
      if(!item)continue;
      const info=badgeInfo(item);
      if(!info)continue;
      // Avoid replacing unrelated buttons under a pointer or keyboard focus
      // when just one row resolves or an old observation expires.
      if(node.dataset.access===info.type){
        if(node.textContent!==info.caption)node.textContent=info.caption;
        if(node.title!==info.title&&!node.hasAttribute('data-result-login'))node.title=info.title;
        if(info.action&&node.getAttribute('aria-label')!==info.action)node.setAttribute('aria-label',info.action);
        continue;
      }
      const focused=document.activeElement===node;
      node.outerHTML=badge(item,info);
      if(focused)(row.querySelector('[data-check-duration],[data-result-login]')||row).focus({preventScroll:true});
    }
    if(view)paint(true);
    else window.RoomExperience?.refreshGallery('online');
  }
  function scheduleExpiry(){
    if(expiryTimer)clearTimeout(expiryTimer);
    expiryTimer=0;
    let next=Infinity;
    for(const o of observations.values())next=Math.min(next,o.until);
    if(next<Infinity)expiryTimer=setTimeout(()=>{
      expiryTimer=0;
      const now=Date.now();
      for(const [id,o] of observations)if(o.until<=now)observations.delete(id);
      updateBadges();scheduleExpiry();
    },Math.max(10,next-Date.now()+1));
  }
  function record(item,value){
    if(!C.trackCatalogs.includes(item.platform))return;
    const id=key(item);
    observations.delete(id);
    if(observations.size>=300)observations.delete(observations.keys().next().value);
    observations.set(id,{...value,until:Date.now()+(value.failed?30000:120000)});
    scheduleExpiry();updateBadges();
  }
  const itemFor=track=>({platform:track.source,id:track.onlineId||String(track.id).slice(track.source.length+1),
    title:track.title,duration:track.catalogDuration,preview:track.catalogPreview,live:track.live});
  function trackAccess(track){
    if(!C.mixed.includes(track.source)||track.live)return null;
    const item=itemFor(track);
    // A saved download and a current streaming entitlement can differ.
    if(track.offlineAudio)return item.preview?{type:'clip',label:labels.clip}:null;
    const value=observation(item);
    const type=M.access(item,state.authFlow.statuses[item.platform],value);
    return {type,label:type==='pending'?'待核':labels[type],duration:value?.duration};
  }
  function failed(item,error,quality=item?.streamPreference){
    if(!item||item.offlineAudio||error?.canceled||error?.offline||quality&&quality!==state.audioQuality)return;
    record(item.platform?item:itemFor(item),{failed:true,code:error?.code});
  }
  function decoded(track,duration){
    const item=itemFor(track),value={duration,preview:track.preview===true||track.catalogPreview===true};
    if(!track.offlineAudio&&Number.isFinite(duration)&&duration>0&&(!track.streamPreference||track.streamPreference===state.audioQuality)){
      if(track===state.tracks[state.current]&&audio.currentSrc&&C.trackCatalogs.includes(item.platform)){
        playing={...value,key:key(item),selection:state.trackSelectionGeneration,src:audio.currentSrc};
      }
      record(item,value);
    }
    return M.access(item,state.authFlow.statuses[item.platform],value);
  }
  function releasePlayback(){
    if(!playing)return;
    const id=playing.key;
    playing=null;
    if(!(observations.get(id)?.until>Date.now()))updateBadges();
  }
  function resetChecks(){
    if(view){view.attempts.clear();view.receipt=null;}
    playing=null;cancelCheck();observations.clear();scheduleExpiry();updateBadges();
  }
  function cancelCheck(){
    if(view&&(batch||probe))view.receipt=null;
    batch=null;
    releaseProbe();
  }
  function releaseProbe(){
    const old=probe;
    if(!old)return;
    probe=null;
    clearTimeout(old.timer);
    old.abort();
    old.release?.();
    if(!old.resolved)void ripple.netStreamCancel(old.id,'superseded').catch(()=>{});
    updateBadges();
  }
  // For an explicit user check only. Ask the current provider for a direct
  // stream, never start playback, never insert it into the listening history.
  async function check(item,group=null){
    const same=probe?.key===key(item);
    if(!group)cancelCheck();
    else if(batch!==group)return;
    if(same||!C.publicSearch.includes(item.platform)||kind(item)!=='pending')return;
    const v=view,job={item,key:key(item),id:'duration:'+Date.now()+':'+(++serial)};
    // Bound each item independently. Cancellation must also release a hung
    // provider promise. Only an explicit cancellation stops the whole batch.
    const stopped=new Promise(resolve=>{job.abort=()=>resolve(null);});
    job.timer=setTimeout(job.abort,11000);
    if(v)v.receipt=null;
    probe=job;updateBadges();
    try{
      const result=await Promise.race([ripple.netStream({...item,quality:state.audioQuality},job.id),stopped]);
      if(probe!==job)return;
      job.resolved=result!=null;
      if(!result?.url){
        if(M.restricted(result?.code))failed(item,result);
        if(!v)toast(result?.error||'平台未提供时长，可点歌曲试播');
        return;
      }
      const audio=new Audio();
      audio.preload='metadata';audio.muted=true;
      const metadata=new Promise(resolve=>{
        audio.onloadedmetadata=()=>resolve(audio.duration);
        audio.onerror=()=>resolve(0);
        job.release=()=>{
          audio.onloadedmetadata=audio.onerror=null;
          audio.removeAttribute('src');audio.load();resolve(0);
        };
        audio.src=makeStreamProxyUrl(result.url);
      });
      const duration=await Promise.race([metadata,stopped]);
      if(probe!==job)return;
      if(!Number.isFinite(duration)||duration<=0){if(!v)toast('无法读取时长，播放后再确认');return;}
      record(item,{duration,preview:result.preview===true});
      if(!v)toast(labels[kind(item)]+' · 实际 '+formatTime(duration)+(item.duration?' / 标注 '+formatTime(item.duration):''));
    }catch{if(probe===job&&!v)toast('核对未完成，可点歌曲试播');}
    finally{
      if(probe===job){
        if(v&&view===v&&key(item)===job.key){
          v.attempts.set(M.identity(item),++v.sequence);
          const entry={item,value:observation(item)};
          if(group)group.entries.push(entry);
          else v.receipt=[entry];
        }
        releaseProbe();
      }
    }
  }
  // Freeze the selection at the click, even if later services arrive.
  // Each request completes or releases its element before the next one begins.
  async function checkTop(v){
    if(view!==v)return;
    if(batch){cancelCheck();paint(true);return;}
    if(probe||!v.targets?.length)return;
    const group=batch={items:v.targets,index:0,entries:[]};
    for(const item of group.items){
      if(batch!==group||view!==v)return;
      group.index++;
      await check(item,group);
    }
    if(batch!==group||view!==v)return;
    v.receipt=group.entries;batch=null;paint(true);
  }
  // Match the exact item and observation, including negative replies. Do
  // not attach an old receipt to another performance of the same song.
  function checkNote(v,subset){
    if(probe)return {type:'busy',text:'正在核对 · '+version(probe.item)};
    if(!v.receipt?.length)return null;
    const entries=v.receipt.filter(e=>subset.includes(e.item)&&observation(e.item)===e.value);
    if(!entries.length)return null;
    const order=['full','clip','uncertain','unlisted','login','restricted','pending','failed'];
    const matches=type=>entries.filter(e=>kind(e.item)===type);
    const types=order.filter(t=>matches(t).length);
    if(!types.length)return null;
    const type=types.includes(v.filter)?v.filter:types[0];
    const [first,...others]=matches(type);
    const label=t=>t==='pending'?'未能核对':labels[t];
    const actual=first.value?.duration;
    const detail=actual?' · '+formatTime(actual):'';
    const rest=types.filter(t=>t!==type).map(t=>matches(t).length+' 首'+label(t));
    if(others.length)rest.unshift('另有 '+others.length+' 首'+label(type));
    if(type==='login')rest.push('点「需登录」连接账号');
    if(type==='pending')rest.push('可重试或点歌曲试播');
    const text=[label(type),version(first.item)+detail,...rest].join('  ·  ');
    const title=entries.map(({item,value})=>label(kind(item))+' · '+version(item)+
      (value?.duration?' · 实际 '+formatTime(value.duration)+(item.duration?' / 标注 '+formatTime(item.duration):''):'')).join('\n');
    return {type,text,title};
  }
  function syncScopes(){
    if(view?.session&&state.onlineSource==='mix')SourceBrowser.scopes(view.session,view.source);
  }
  function filterSource(id){
    if(!view?.session||state.onlineSource!=='mix'||(id!=='mix'&&!C.mixed.includes(id)))return false;
    const filter=id==='mix'?'':id;
    if(filter!==view.source){
      cancelCheck();
      view.source=filter;view.receipt=null;paint(false,true);
    }
    return true;
  }
  function stop(){
    runner.stop();clearTimeout(flushTimer);flushTimer=0;
    if(view)SourceBrowser.scopes();
    view=null;cancelCheck();
    const status=$('#onlineStatus');
    if(status?.hasAttribute('data-mixed')){
      status.removeAttribute('data-mixed');status.replaceChildren();
    }
  }
  function controls(){
    const status=$('#onlineStatus');
    status.classList.remove('error');status.setAttribute('data-mixed','');
    status.innerHTML='<div class="mixed-filters" role="group" aria-label="按播放范围筛选">'+
      '<button type="button" data-result-filter="any">全部</button>'+
      '<button type="button" data-result-filter="full" title="实际音频时长与平台标注相符">已核整曲</button>'+
      '<button type="button" data-result-filter="clip">试听</button></div>'+
      '<button type="button" class="mixed-state"></button>'+
      '<button type="button" class="mixed-check" title="逐首读取前几项待核对的时长，保持当前播放" hidden></button>'+
      '<div class="mixed-note"></div>';
    const v=view;
    v.status=status;v.message=status.querySelector('.mixed-state');
    v.check=status.querySelector('.mixed-check');v.note=status.querySelector('.mixed-note');
    v.check.onclick=()=>void checkTop(v);
    for(const b of status.querySelectorAll('[data-result-filter]'))b.onclick=()=>{
      if(v.filter===b.dataset.resultFilter)return;
      cancelCheck();v.filter=b.dataset.resultFilter;v.receipt=null;paint(false,true);
    };
    v.message.onclick=()=>{
      if(view===v&&!state.onlineLoading&&Object.keys(v.session.errors).length)void fetchResults(v,v.session.query,v.session);
    };
  }
  function paint(keepOrder=false,reset=false){
    const v=view;
    if(!v?.session||state.onlineSeq!==v.seq||state.onlineSource!=='mix')return;
    const s=v.session,pending=s.pending.size,failed=Object.keys(s.errors);
    const ordered=M.order(s.groups,s.query,kind);
    const subset=ordered.filter(item=>!v.source||v.source===item.platform);
    const counts={any:subset.length,full:0,clip:0,pending:0,login:0};
    for(const item of subset){
      const type=kind(item);
      if(M.full(type))counts.full++;
      else if(type==='clip'||type==='pending'||type==='login')counts[type]++;
    }
    for(const b of v.status.querySelectorAll('[data-result-filter]')){
      const id=b.dataset.resultFilter;
      b.textContent=({any:'全部',full:'已核整曲',clip:'试听'})[id]+' '+counts[id];
      b.setAttribute('aria-pressed',String(v.filter===id));
    }
    const list=$('#onlineList');
    const filtered=subset.filter(item=>v.filter==='any'||(v.filter==='full'?M.full(kind(item)):kind(item)==='clip'));
    syncScopes();
    const message=pending?'还有 '+pending+' 家搜索中':failed.length?'重试 '+(failed.length===1?C.get(failed[0]).label:failed.length+' 家'):'已搜 '+C.mixed.length+' 家';
    v.message.disabled=!!pending||!failed.length;
    v.message.textContent=message;v.message.classList.toggle('busy',pending>0);
    v.message.title=failed.map(k=>C.get(k).label+' · '+s.errors[k]).join('\n')||s.query;
    const hint=v.filter!=='any'&&!filtered.length&&counts.pending?'还有 '+counts.pending+' 首待核对，可以直接在这里核对时长。':
      v.filter==='clip'?'平台标注的试听，或实际音频明显短于歌曲时长。':
      v.filter==='full'?'实际音频时长与平台标注相符。':
      counts.pending?'点「核时长」可查整曲或试听，当前歌曲会继续播放。':
      counts.login?'点「需登录」连接自己的账号，能否播放由平台决定。':
      counts.full?'已核整曲的实际时长与平台标注相符。':
      pending?'正在查询各家曲库…':counts.clip?'点「试听」只看可试听的片段。':'可切换平台或修改关键词。';
    const note=checkNote(v,subset);
    const fallback=v.source&&s.errors[v.source]?'平台暂未返回结果，可以重试或切换平台。':s.notes[v.source]||hint;
    const text=note?.text||fallback;
    if(v.note.textContent!==text)v.note.textContent=text;
    v.note.dataset.kind=note?.type||'hint';
    v.note.toggleAttribute('data-default-hint',!note&&v.filter==='any'&&fallback===hint);
    if(!pending&&!failed.length)v.message.title=hint;
    v.note.title=[note?.title||text,...Object.entries(s.notes).map(([k,n])=>C.get(k).label+' · '+n)].join('\n');
    const gallery=$('#onlineView .browse-gallery:not([hidden])');
    const protect=!reset&&(keepOrder||(gallery?
      gallery.scrollTop>1||gallery.querySelector('.browse-poster:is(:hover,:focus-within,.expanded)'):
      list.scrollTop>1||list.querySelector('.online-row:hover,.online-row:focus-within,.online-row.loading')));
    const ids=new Set(filtered.map(M.identity));
    let rows=filtered;
    if(protect){
      const before=state.onlineRows.filter(item=>ids.has(M.identity(item)));
      const existing=new Set(before.map(M.identity));
      rows=before.concat(filtered.filter(item=>!existing.has(M.identity(item))));
    }
    rows=rows.slice(0,ListBatchCore.MAX);
    const plan=M.planChecks(v.filter==='any'?rows:subset,kind,v.attempts);
    v.targets=plan.items;
    const hideCheck=!batch&&(!v.targets.length||v.filter!=='any'&&rows.length>0);
    if(hideCheck&&document.activeElement===v.check)v.status.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    v.check.hidden=hideCheck;
    v.check.disabled=!!probe&&!batch;
    const command=plan.retry?'重新核对':plan.advanced?'再核对':v.filter==='any'?'核对前':'核对待定';
    v.check.textContent=batch?'取消核对 '+batch.index+'/'+batch.items.length:command+' '+v.targets.length+' 首';
    v.check.title=batch?'结束本次核对，保留已核结果':
      (plan.retry?'重新读取未能确认的时长':'依次核对以下版本，跳过已核歌曲')+'，当前歌曲继续播放\n'+v.targets.map(version).join('\n');
    const previous=state.onlineRows;
    const same=!reset&&previous.length>0&&previous.length<=rows.length&&previous.every((r,i)=>r===rows[i]);
    state.onlineRows=rows;
    if(!same){
      list.replaceChildren();state.onlineRenderLimit=0;list.scrollTop=0;
    }
    if(rows.length){
      clearListBusy('#onlineList');
      if(!same||state.onlineRenderLimit<rows.length&&!list.querySelector('#onlineMore'))appendOnlineResults(true);
      const more=list.querySelector('#onlineMore');
      if(more)more.textContent='加载更多 · 已显示 '+state.onlineRenderLimit+' / '+rows.length;
      if(!v.animated){v.animated=true;UiMotion.rows(list);}
      if(!v.remembered){v.remembered=true;rememberSearch('online',s.query);}
    }else if(pending&&!v.source&&!v.filterChanged){
      renderListSkeleton('#onlineList',5);
    }else{
      clearListBusy('#onlineList');
      const empty=document.createElement('p');empty.className='mixed-empty';
      empty.textContent=pending?'还在搜索…':v.source&&s.errors[v.source]?'这家曲库暂时无法连接，换一家试试。':
        v.filter!=='any'?(v.targets.length?'还有歌曲未确认时长，核对后会在这里显示符合条件的结果。':'当前筛选没有结果，可切回「全部」。'):failed.length===C.mixed.length?'曲库暂时无法连接，请检查网络后重试。':'没有找到匹配的录音，试试歌名或艺人。';
      list.append(empty);
    }
    if(reset){v.filterChanged=true;if(gallery)gallery.scrollTop=0;}
    window.RoomExperience?.refreshGallery('online');
  }
  async function fetchResults(v,query,retry){
    state.onlineLoading=true;
    await runner.run(query,'mix:'+Date.now()+':'+v.seq,s=>{
      if(view!==v||state.onlineSeq!==v.seq)return;
      v.session=s;
      clearTimeout(flushTimer);
      if(!s.pending.size||s.pending.size===C.mixed.length)paint();
      else flushTimer=setTimeout(()=>paint(),75);
    },retry);
    if(view===v&&state.onlineSeq===v.seq)state.onlineLoading=false;
  }
  function search(query,seq){
    state.searchOperationId='';state.onlineRows=[];state.onlineRenderLimit=0;
    const v=view={seq,source:'',filter:'any',session:null,attempts:new Map(),sequence:0,receipt:null};
    controls();
    return fetchResults(v,query);
  }
  return {search,stop,badge,poster,action,check,cancelCheck,resetChecks,decoded,failed,releasePlayback,syncScopes,filterSource,trackAccess,
    description:item=>labels[kind(item)]||''};
}
window.MusicSearch=createMusicSearch(window.ripple);

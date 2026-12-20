(function(root){
  'use strict';
  const C=typeof module==='object'&&module.exports?require('./source-catalog'):root.SourceCatalog;
  const normalize=value=>String(value??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
  const identity=item=>item.platform+':'+item.id;
  const restricted=code=>['LOGIN_REQUIRED','AUTH_UNVERIFIED'].includes(code)?'login':
    ['VIP_REQUIRED','REGION_BLOCKED','COPYRIGHT','PERMISSION_DENIED'].includes(code)?'restricted':'';
  const knownClip=/\b(?:preview|teaser|excerpt)\b|试听(?:版|片段)?|片段版/i;
  const spoken=/\b(?:pronunciation|spoken word|spoken wikipedia|audiobook|audio book|interview|lecture|language lesson)\b|发音示范|有声书|有声读物|朗读版/i;
  const reference=item=>['commons','archive'].includes(item.platform)&&spoken.test(item.title+' '+(item.album||''));
  // A catalogue offering a full recording is a different claim than an
  // actual decoded stream matching its duration. No inference from bitrate.
  function access(item,auth={},observed){
    const platform=item.platform;
    if(item.live||!C.trackCatalogs.includes(platform))return null;
    if(observed?.failed)return restricted(observed.code)||'failed';
    if(reference(item))return 'spoken';
    const actual=observed?.duration,total=Number(item.duration);
    const explicit=item.preview===true||observed?.preview===true||knownClip.test(item.title);
    const valid=Number.isFinite(actual)&&actual>0;
    if(explicit||C.isExcerpt(platform,total,actual))return 'clip';
    if(valid&&!(Number.isFinite(total)&&total>0))return 'unlisted';
    if(valid&&total>0&&Math.abs(total-actual)<=Math.max(2,total*.02))return 'full';
    if(valid)return 'uncertain';
    if(platform==='kugou'&&!auth?.logged&&!auth?.credentialPresent)return 'login';
    return C.openMusic.includes(platform)?'catalog':'pending';
  }
  const full=kind=>kind==='full'||kind==='catalog';
  // The order on screen stays fixed. Try untouched recordings first. A
  // provider that never answers must not consume all future batch slots.
  function planChecks(items,kind,attempts){
    const waiting=items.filter(t=>kind(t)==='pending');
    const fresh=waiting.filter(t=>!attempts.has(identity(t)));
    const retry=waiting.length>0&&!fresh.length;
    const next=retry?waiting.sort((a,b)=>attempts.get(identity(a))-attempts.get(identity(b))):fresh;
    const advanced=items.some(t=>attempts.has(identity(t)));
    return {items:next.slice(0,3),retry,advanced};
  }
  function order(groups,query,kind){
    const seen=new Set(),items=[],term=normalize(query),alternate=normalize(C.openTerm(term));
    const terms=term===alternate?[term]:[term,alternate];
    for(const id of C.trackCatalogs){
      const rows=groups[id]||[];
      for(let index=0;index<rows.length;index++){
        const item=rows[index];
        if(!item?.id||item.platform!==id||seen.has(identity(item)))continue;
        seen.add(identity(item));
        const title=normalize(item.title),artist=normalize(item.artist);
        let match=10;
        for(const q of terms){
          if(title===q)match=0;
          else if(artist===q)match=Math.min(match,1);
          else if(title.startsWith(q+' ')||title.startsWith(q+'-')||artist.endsWith(' '+q)&&!/[\/、,;&]/.test(artist))match=Math.min(match,2);
          else if(title.includes(q)||artist.includes(q))match=Math.min(match,5);
        }
        if(match&&/\b(?:in the style of|tribute to|type beat|remix|style)\b/i.test(title)&&!title.startsWith(term))match+=6;
        const access=kind(item);
        const rank=({full:0,catalog:1,pending:2,uncertain:2,clip:3,login:4,restricted:5,failed:5,spoken:6})[access]??2;
        // Let every service surface a top hit before one catalogue can fill
        // the entire first screen. An exact title always gets priority.
        const tier=access==='spoken'?5:rank>=3?rank-1:match===0?0:1;
        items.push({item,tier,match,score:match+rank+Math.min(23,index*2),index});
      }
    }
    // Exact titles stay ahead of looser matches. Let comparable top hits
    // from other providers share the first screen before showing repeats.
    items.sort((a,b)=>a.tier-b.tier||a.score-b.score||a.index-b.index);
    const first=[],tail=[],providers=new Set();
    for(const entry of items){
      const id=entry.item.platform;
      if(entry.tier<=1&&!providers.has(id)&&entry.match<=10&&entry.score<=items[0].score+10){
        providers.add(id);first.push(entry);
      }else tail.push(entry);
    }
    return first.concat(tail).sort((a,b)=>a.tier-b.tier).map(r=>r.item);
  }
  // Each provider has a sender-owned operation ID in the existing main-process
  // task manager. Aborting cancels the real requests and invalidates late replies.
  function create({request,cancel}){
    let active=null;
    function stop(){
      const prior=active;
      active=null;
      if(prior)for(const id of prior.pending.values())void Promise.resolve(cancel(id)).catch(()=>{});
    }
    async function run(text,id,change,previous=null){
      stop();
      const query=String(text||'').trim().slice(0,150).toWellFormed();
      if(!query)return;
      const retry=previous?.query===query?previous:null;
      const providers=C.mixed.filter(k=>!retry||retry.errors[k]);
      const session={query,groups:{...retry?.groups},errors:{},notes:{...retry?.notes},
        pending:new Map(providers.map(k=>[k,id+':'+k]))};
      active=session;
      change(session);
      await Promise.all([...session.pending].map(async ([source,operationId])=>{
        let result;
        try{result=await request({query,source,operationId});}
        catch{result={error:'连接失败'};}
        if(active!==session)return;
        const error=result?.errors?.[source]||result?.error;
        const rows=Array.isArray(result?.[source])?result[source]:[];
        session.groups[source]=rows.filter(r=>r?.platform===source);
        if(error)session.errors[source]=String(error).slice(0,160);
        if(result?.notice)session.notes[source]=result.notice;
        session.pending.delete(source);
        change(session);
      }));
      if(active===session)active=null;
    }
    return {run,stop};
  }
  const api={create,access,order,identity,full,restricted,planChecks};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MusicSearchCore=api;
})(globalThis);

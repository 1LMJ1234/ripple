'use strict';
// Optional public playback test. Uses the real transport, without seeking,
// speed changes, storing recordings or signing into a service.
module.exports=async({evaluate:ev,wait,report,assert,click,capture})=>{
  const pair=process.env.RIPPLE_TEST_FOLK==='1';
  const term=pair?'茉莉花':'贝多芬';
  const artists={netease:'儿歌大全',qq:'儿歌多多'};
  await ev("delete navigator.onLine;audio.loop=false;state.playMode='sequence';state.volume=55;applyMasterGain();switchView('online');SourceBrowser.pick('mix')");
  await wait(500);
  await ev("$('#onlineSearch').value="+JSON.stringify(term)+";handleOnlineInput()");
  await click('#searchSubmit');
  async function until(expr,budget=18000){
    const now=Date.now();
    do{if(await ev(expr))return true;await wait(140);}while(Date.now()-now<budget);
    return false;
  }
  assert(await until("!state.onlineLoading&&state.onlineSource==='mix'&&state.onlineRows.length>0",29000),'public search complete');
  report.runs=[];report.skipped=[];
  report.search=await ev(`({counts:Object.fromEntries(SourceCatalog.mixed.map(k=>[k,state.onlineRows.filter(t=>t.platform===k).length])),
    notes:document.querySelector('.mixed-note')?.title,errors:document.querySelector('.mixed-state')?.title})`);
  assert(Object.keys(report.search.counts).join()==='netease,qq,kugou'&&Object.values(report.search.counts).filter(n=>n>0).length>=2,'domestic scope returns results from multiple platforms');
  if(pair){
    await ev("Appearance.set('light');applyMaterial('frosted')");
    await wait(1150);
    assert(await ev("!$('.mixed-check').hidden"),'duration batch available');
    await click('.mixed-check');
    assert(await until("!$('.mixed-check').textContent.includes('取消')",42000),'combined checks settle before playing');
    await wait(880);
    report.comparison=await ev(`(()=>{
      const rect=node=>{const r=node.getBoundingClientRect();return [r.x-3,r.y-3,r.width+6,r.height+6].map(Math.round)};
      const entries=[...document.querySelectorAll('#onlineList [data-online]')].map(row=>{
        const t=state.onlineRows[Number(row.dataset.online)];
        const badge=row.querySelector('[data-access=full]');
        return {source:t.platform,artist:t.artist,title:t.title,verified:MusicSearch.description(t),bounds:rect(row),badge:badge&&rect(badge)};
      });
      const summary=$('.mixed-note');
      return {items:entries.filter(t=>t.badge),label:summary.textContent,details:summary.title,
        filter:rect($('#onlineStatus [data-result-filter=full]')),summary:rect(summary)};
    })()`);
    const matches=report.comparison.items.filter(v=>v.title===term&&v.artist===artists[v.source]&&v.verified==='已核整曲');
    console.log('Pair',report.comparison.label,matches.map(v=>[v.source,v.artist]));
    assert(new Set(matches.map(v=>v.source)).size===2&&matches.every(v=>report.comparison.details.includes(v.artist)),
      'one search and one batch identify both verified artists');
    await capture('two-versions');
  }
  const sources=pair?['netease','qq']:(process.env.RIPPLE_SAMPLE_SOURCES?.split(',')||['netease']);
  const fingerprint=()=>ev('JSON.stringify([state.volume,state.eqGains,SoundLab.inspect().prefs])');
  const selection=pair?await fingerprint():null;
  // Open catalogues are opt-in separate requests, never automatic fallbacks.
  const extra={commons:'肖邦',openverse:'氛围',audius:'ambient',archive:'Chopin'};
  const queue=sources.map(src=>({src,query:term,mixed:pair||src==='netease'})).sort((a,b)=>Number(b.mixed)-Number(a.mixed));
  for(const {src,query,mixed} of queue){
    if(!['netease','commons','openverse','audius','archive'].includes(src)&&!(pair&&src==='qq'))throw Error('Unexpected source');
    if(pair&&await ev("state.activeView==='player'")){
      await click('.nav-item[data-view="online"]');await wait(950);
    }
    if(!mixed)await ev("SourceBrowser.pick('"+src+"','"+query+"')");
    // The opt-in pair clicks two specific versions from one query. Its QQ
    // recording is shorter than the lifetime of a standalone probe.
    const scope=pair?`r.artist===${JSON.stringify(artists[src])}&&r.title===${JSON.stringify(term)}&&r.duration>90`:'r.duration>=125';
    const hits=await ev(`state.onlineRows.filter(r=>r.platform==='${src}'&&${scope}&&r.duration<=330&&!r.preview&&['核时长','整曲源','已核整曲'].includes(MusicSearch.description(r))).map(r=>({id:r.id,duration:r.duration,title:r.title,artist:r.artist,index:state.onlineRows.indexOf(r)}))`);
    if(pair)assert(hits.length>0,'exact artist available for '+src+' from the same mixed results');
    let used=false;
    for(const hit of hits.slice(0,3)){
      await ev(`(async()=>{
        const item=state.onlineRows.find(t=>t.platform==='${src}'&&t.id===${JSON.stringify(hit.id)});
        const job=window.__run={item,stalls:0,peak:[0,0,0,0],count:0,maxGap:0,first:null,end:null,
          seeking:0,errors:0,start:0,last:0,seen:0,speed:true,tag:'',initial:'',late:'',playing:false};
        const match=()=>{const t=state.tracks[state.current];return t?.source===item.platform&&t.onlineId===item.id};
        const meter=new Uint8Array(state.analyser.frequencyBinCount);
        const end=()=>{
          if(!match())return;
          job.end=audio.currentTime;job.elapsed=(performance.now()-job.start)/1e3;
        };
        const seeking=()=>{if(match()&&job.playing)job.seeking++};
        const waiting=()=>{if(match()&&job.playing)job.stalls++};
        const error=()=>{if(match())job.errors++};
        const onplay=()=>{
          if(!match()||job.playing)return;
          job.playing=true;job.first=audio.currentTime;job.start=performance.now();
          job.initial=MusicSearch.description(item);
          job.duration=audio.duration;
        };
        const events={playing:onplay,ended:end,seeking,waiting,error};
        for(const [type,handler] of Object.entries(events))audio.addEventListener(type,handler,true);
        const timer=setInterval(()=>{
          if(!job.playing||!match()||job.end!==null)return;
          job.count++;
          const t=audio.currentTime;
          job.speed=job.speed&&audio.playbackRate===1;
          if(t>job.seen){
            const now=performance.now();
            job.maxGap=Math.max(job.maxGap,now-(job.last||job.start));
            job.last=now;job.seen=t;
          }
          const n=Math.min(3,Math.floor(4*t/job.duration));
          state.analyser.getByteFrequencyData(meter);
          job.peak[n]=Math.max(job.peak[n],...meter);
          job.tag=$('#sourceLabel').textContent;
          if(t>Math.min(121,job.duration-1.5))job.late=MusicSearch.description(item);
        },250);
        job.close=()=>{
          clearInterval(timer);
          for(const [type,handler] of Object.entries(events))audio.removeEventListener(type,handler,true);
          setPlaybackIntent(false);audio.pause();
          const {item,close,start,last,...data}=job;delete window.__run;
          return data;
        };
        if(!${pair})await playOnlineTrack(item,null,{stay:true});
      })()`);
      if(pair){
        await ev(`document.querySelector('#onlineList [data-online="${hit.index}"]')?.scrollIntoView({block:'nearest',behavior:'instant'})`);
        await click('#onlineList [data-online="'+hit.index+'"] .track-name');
      }
      if(!await until('__run.playing&&__run.seen>.25||__run.errors',14500)||
        !await ev("__run.initial==='已核整曲'&&!__run.errors")){
        const run=await ev('__run.close()');
        report.skipped.push({src,title:hit.title,initial:run.initial,errors:run.errors});
        continue;
      }
      console.log(src+' started '+hit.title+' '+hit.duration);
      if(pair){
        await wait(1750);
        const playback=await ev(`(()=>{const track=state.tracks[state.current];return {
          platform:track.source,artist:document.querySelector('#trackArtist').textContent,
          title:track.title,source:document.querySelector('#sourceLabel').textContent,
          internal:audio.currentSrc.startsWith('stream://audio/v2/'),view:state.activeView,
          sameSelection:track.onlineId===__run.item.id,query:document.querySelector('#onlineSearch').value
        };})()`);
        report.players??=[];report.players.push(playback);await capture('player-'+src);
        assert(playback.internal&&playback.platform===src&&playback.artist===hit.artist&&playback.title===hit.title&&
          playback.sameSelection&&playback.view==='player'&&playback.query===term,'player identifies the selected version of '+term+' from '+src);
        assert(await fingerprint()===selection,'version choice preserves the room, tone, EQ and volume');
      }
      const time=Date.now();
      let printed=0;
      while(Date.now()-time<hit.duration*1000+45000){
        const p=await ev('[__run.end,__run.errors,__run.seen,__run.late]');
        if(p[0]!==null||p[1])break;
        if(p[2]>printed+30){console.log(src+' '+p[2].toFixed(1)+' '+p[3]);printed=p[2];}
        await wait(1000);
      }
      const run=await ev('__run.close()');
      report.runs.push({src,query,mixed,title:hit.title,artist:hit.artist,listed:hit.duration,...run});
      console.log(src+' '+JSON.stringify(run));
      used=true;break;
    }
    if(!used)report.skipped.push({src,reason:pair?'No verified match for selected artist':'No confirmed recording of 125 to 330 seconds in the first three candidates'});
    if(!used&&!mixed&&extra[src]&&query==='贝多芬')queue.push({src,query:extra[src],mixed:false});
  }
  assert(report.runs.length===sources.length,'a confirmed stream from each selected provider');
  if(sources.includes('netease'))assert(report.runs.some(r=>r.mixed&&r.src==='netease'),'domestic recording selected from the default mixed results');
  for(const r of report.runs){
    assert(r.first>=0&&r.first<1&&r.speed&&!r.errors&&!r.seeking,r.src+' starts at the beginning and keeps its actual speed');
    assert(r.peak.every(x=>x>4)&&r.seen>r.duration-2,r.src+' decodes non-silent audio during all four quarters');
    assert(r.end!==null&&Math.abs(r.end-r.duration)<.2&&r.elapsed>r.duration-1.5&&r.elapsed<r.duration+30,r.src+' reaches the natural end without an early stop');
    assert(r.tag.startsWith('整曲'),r.src+' retains the player label through the end');
    assert(r.initial==='已核整曲'&&r.late===r.initial,r.src+(r.duration>=122.5?' retains the verified search badge across the expiry of a two-minute probe':' retains the verified search badge until the final seconds'));
    if(pair)assert(!r.stalls&&Math.abs(r.listed-r.duration)<=Math.max(2,r.listed*.02),r.src+' plays through the matching duration without waiting');
  }
  report.boundaries.push('Public search. Entries marked mixed=false came from a separate query. Normal speed, muted output. Peak FFT byte by quarter. No service account, physical output or retained recording.');
};

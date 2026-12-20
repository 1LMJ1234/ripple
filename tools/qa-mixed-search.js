'use strict';
// Simulated provider timings and real local FLAC metadata, without a network.
// Check for stale rows and accidental selection as slower services answer.
module.exports=async({evaluate,assert,capture,wait,report,click,key,call})=>{
  const legibility=async name=>{
    if(process.env.RIPPLE_LABEL_CONTRAST==='1')await require('./qa-label-contrast.cjs')({evaluate,call,wait,assert,report},name);
  };
  const until=async(test,label,timeout=5300)=>{
    const started=Date.now();
    while(!await evaluate(test)&&Date.now()-started<timeout)await wait(55);
    assert(await evaluate(test),label);
  };
  await evaluate(`(async()=>{
    const original=(await ripple.catalogStatus()).original;
    const studio=await ripple.netStream(original,'qa:studio');
    const hud=window.__searchQA={queries:[],canceled:[],probes:0,aborted:[],tried:[]};
    window.MusicSearch=createMusicSearch({
      netSearch:({source,operationId,query})=>new Promise(resolve=>{
        hud.queries.push({source,operationId,query});
        const rows=Array.from({length:source==='netease'?2:1},(_,index)=>({
          platform:source,id:source+index,title:query+' · '+(index?'夜曲':'风中的岛屿'),
          artist:index?'某乐团':'Ripple 测试演奏',album:'合成数据 · 时长检查',
          duration:source==='netease'&&index===0?210:54,preview:source==='qq'
        }));
        const value=source==='qq'&&hud.queries.length<=3?{errors:{[source]:'暂时不可用'}}:{[source]:rows};
        if(query==='过期')setTimeout(()=>resolve(value),920);
        else setTimeout(()=>resolve(value),source==='netease'?90:source==='kugou'?1350:350);
      }),
      netTaskCancel:id=>{hud.canceled.push(id);return Promise.resolve({ok:true});},
      netStream:async(item,id)=>{
        hud.probes++;hud.tried.push(item.platform+':'+item.id);
        if(hud.hangOnce){hud.hangOnce=false;return new Promise(()=>{});}
        if(hud.failure)return {code:hud.failure,error:'模拟权限状态'};
        if(hud.delay)await new Promise(r=>setTimeout(r,hud.delay));
        return {...studio,operationId:id};
      },
      netStreamCancel:async id=>{hud.aborted.push(id);return {ok:true};}
    });
    Appearance.set('dark');applyMaterial('liquid');switchView('online');SourceBrowser.pick('mix');
    setPlaybackIntent(true);await playAudio();audio.loop=true;
  })()`);
  await wait(420);
  await evaluate(`$('#onlineSearch').value='潮汐';handleOnlineInput()`);
  await wait(490);
  assert(await evaluate('__searchQA.queries.length===0'),'typing does not broadcast an incomplete search');
  await click('#searchSubmit');
  await until('state.onlineRows.length>=2&&state.onlineLoading','first service usable before last');
  await evaluate("window.__firstHit=document.querySelector('[data-online]');__firstHit.focus()");
  await until('!state.onlineLoading','all providers settled');
  assert(await evaluate('__firstHit===document.activeElement&&__firstHit.isConnected&&state.onlineRows[0].platform==="netease"'),'pending results never move the focused song');
  assert(await evaluate('__searchQA.queries.map(r=>r.source).join()==="netease,qq,kugou"&&__searchQA.probes===0'),'only the three selected services, no automatic streams');
  assert(await evaluate('document.querySelector(".mixed-state").textContent.includes("重试 QQ")'),'partial failure visible');
  await click('.mixed-state');
  await until('!state.onlineLoading&&state.onlineRows.length===4','retry recovered the missing service');
  assert(await evaluate('__searchQA.queries.length===4&&__searchQA.queries.at(-1).source==="qq"'),'retry only contacts the failed service');
  assert(await evaluate(`$('.mixed-check').textContent==='核对前 2 首'&&$('.mixed-check').title.includes('某乐团')&&
    $('[data-check-duration]').getAttribute('aria-label').includes('网易云 · Ripple 测试演奏')`),'the next recordings and their artists are identifiable before checking');
  await evaluate("window.__songBefore=[state.tracks[state.current].id,state.playQueue.length,state.volume];window.__otherCheck=document.querySelectorAll('[data-check-duration]')[1]");
  await click('[data-check-duration]');
  await until('document.querySelectorAll("#onlineList [data-access=clip]").length===2','54 seconds against 210 is a clip, independent of the explicit preview');
  assert(await evaluate(`$('.mixed-check').textContent==='再核对 1 首'&&$('.mixed-note').dataset.kind==='clip'&&
    $('.mixed-note').textContent.includes('Ripple 测试演奏')&&$('.mixed-note').title.includes('标注 03:30')`),'a single check identifies the exact excerpt and advances to the next song');
  assert(await evaluate("__otherCheck.isConnected&&__otherCheck===document.querySelector('[data-check-duration]')"),
    'a duration response keeps the next button in place for a second check');
  assert(await evaluate(`(()=>{
    const item=state.onlineRows.find(t=>t.preview===true);
    const queued=queuedTrackFromOnline(item);
    return queued.catalogPreview===true&&MusicSearch.decoded(queued,54)==='clip';
  })()`),'a catalogue preview survives queue insertion even when the decoded length matches');
  await click('[data-check-duration]');
  await until('!!document.querySelector("#onlineList [data-access=full]")','54 seconds against 54 is a verified duration');
  assert(await evaluate(`$('.mixed-note').textContent.includes('网易云 · 某乐团《潮汐 · 夜曲》')&&$('.mixed-note').dataset.kind==='full'`),'inline confirmation identifies the exact matching recording');
  assert(await evaluate('!audio.paused&&__searchQA.probes===2&&JSON.stringify(__songBefore)===JSON.stringify([state.tracks[state.current].id,state.playQueue.length,state.volume])'),'duration checking does not affect the main song, queue or volume');
  report.pins=await evaluate(`(()=>{
    const bounds=selector=>{
      const box=document.querySelector(selector)?.getBoundingClientRect();
      return box&&[box.left-4,box.top-4,box.width+8,box.height+8].map(Math.round);
    };
    return {full:bounds('#onlineList [data-access=full]'),clip:bounds('#onlineList [data-access=clip]'),login:bounds('#onlineList [data-access=login]'),filters:bounds('.mixed-filters')};
  })()`);
  await wait(280);
  assert(await evaluate(`(()=>{
    const tint=kind=>getComputedStyle($('#onlineList [data-access='+kind+']').closest('.online-row'),'::before');
    return +tint('full').opacity>.9&&tint('full').boxShadow!=='none'&&+tint('clip').opacity===0;
  })()`),'verified duration is visible on the matching row alone');
  await capture('checked');
  await legibility('dark-list');
  await evaluate('window.__saveConnect=connectPlatform;connectPlatform=id=>{__searchQA.account=id}');
  await click('[data-result-login]');
  assert(await evaluate('__searchQA.account==="kugou"&&__searchQA.probes===2&&!audio.paused'),'login badge reaches the correct provider without interrupting playback');
  await evaluate('connectPlatform=__saveConnect');
  await click('[data-result-filter=full]');
  assert(await evaluate(`$('.mixed-note').dataset.kind==='hint'`),'changing filters clears the previous version summary');
  assert(await evaluate('state.onlineRows.length===1&&state.onlineRows.every(t=>MusicSearch.description(t)==="已核整曲")'),'filter only includes matching durations');
  await click('[data-result-filter=clip]');
  assert(await evaluate('state.onlineRows.length===2&&state.onlineRows.every(t=>MusicSearch.description(t)==="试听")'),'excerpt filter works with both forms of evidence');
  await evaluate("Appearance.set('light');applyMaterial('frosted');");
  await wait(420);await capture('excerpt');
  await click('#sourceChoices [data-pick=qq]');
  assert(await evaluate("state.onlineRows.length===1&&state.onlineRows[0].platform==='qq'"),'source and access filters compose');
  await click('#sourceChoices [data-pick=mix]');
  assert(await evaluate('__searchQA.queries.length===4&&state.onlineRows.length===2'),'both filters operate on existing results, without extra lookups');
  await click('[data-result-filter=any]');
  await evaluate("MusicSearch.resetChecks();__searchQA.delay=400");
  await click('.mixed-check');await wait(90);
  await click('.mixed-check');await wait(450);
  assert(await evaluate('__searchQA.probes===3&&document.querySelectorAll("[data-check-duration]").length===2'),'cancel stops the batch and ignores its in-flight result');
  assert(await evaluate(`$('.mixed-note').dataset.kind==='hint'&&$('.mixed-check').textContent==='核对前 2 首'`),'a canceled check leaves no stale progress or outcome');
  await evaluate("__searchQA.delay=0");
  await click('.mixed-check');
  await until('__searchQA.probes===5&&document.querySelectorAll("#onlineList [data-access=clip]").length===2&&!!document.querySelector("#onlineList [data-access=full]")','explicit batch checks only unknowns');
  assert(await evaluate('!audio.paused&&JSON.stringify(__songBefore)===JSON.stringify([state.tracks[state.current].id,state.playQueue.length,state.volume])'),'batch check preserves playback, queue and volume');
  assert(await evaluate(`$('.mixed-note').textContent.includes('某乐团')&&$('.mixed-note').textContent.includes('1 首试听')&&
    $('.mixed-note').title.includes('Ripple 测试演奏')`),'the full version takes priority and the other results remain inspectable');
  await legibility('light-list');
  const browse=async mode=>{
    await click('#onlineView .browse-switch summary');
    await until("!!document.querySelector('#onlineView .browse-menu-popover:popover-open')",'layout menu opens for '+mode);
    await wait(250);
    await click('#onlineView [data-browse-choice='+mode+']');
    await until("$('#onlineView').dataset.browse==='"+mode+"'",mode+' selected');
    await wait(780);
  };
  await browse('grid');
  report.gallery=[];
  async function galleryFit(mode){
    const geo=await evaluate(`(()=>{
      const b=$('#onlineStatus [data-result-filter=clip]'),r=b.getBoundingClientRect(),status=$('#onlineStatus').getBoundingClientRect();
      const wall=$('#onlineView .browse-gallery').getBoundingClientRect();
      const raised=$('#onlineView .browse-poster.expanded');
      const inset=raised&&[raised,raised.querySelector('.browse-copy button'),raised.querySelector('.poster-source')].map(n=>{
        const b=n.getBoundingClientRect();
        return b.height?Math.min(b.x-wall.x,b.y-wall.y,wall.right-b.right,wall.bottom-b.bottom):-1;
      });
      const badges=[...document.querySelectorAll('#onlineView .poster-source')].filter(el=>el.offsetWidth);
      const sleeves=[...document.querySelectorAll('#onlineView .browse-poster')].map(p=>{
        const art=p.querySelector('img').getBoundingClientRect(),name=p.querySelector('h3').getBoundingClientRect(),artist=p.querySelector('p').getBoundingClientRect();
        return {top:art.y-wall.y,edge:art.width,square:Math.abs(art.width-art.height),name:name.width,artist:artist.width,clearance:wall.bottom-artist.bottom};
      }).filter(r=>r.top>=0&&r.top<30);
      return {mode:$('#onlineView').dataset.browse,top:wall.y,height:wall.height,spacing:wall.y-status.bottom,inset,
        sleeves,
        reachable:r.width&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),
        badges:badges.map(e=>e.dataset.platform+':'+e.innerText),clipped:badges.some(b=>b.scrollWidth>b.clientWidth+1)};
    })()`);
    report.gallery.push(geo);await capture('search-'+mode);
    assert(geo.height>=150&&geo.spacing>=-1&&geo.reachable&&!geo.clipped,'filters and cover controls stay reachable in '+mode);
    return geo;
  }
  const grid=await galleryFit('grid');
  await legibility('light-grid');
  assert(grid.sleeves.length>=2&&grid.sleeves.every(s=>s.edge>=148&&s.square<=2&&s.name>100&&s.artist>100&&s.clearance>1),
    'a full row of square covers, titles and artists is visible above the mini player');
  assert(grid.badges.length===4&&grid.badges.some(n=>n.includes('已核整曲'))&&grid.badges.some(n=>n.includes('试听'))&&grid.badges.some(n=>n.includes('需登录')),'grid sleeves show platform and duration evidence');
  await evaluate('MusicSearch.resetChecks()');
  await click('#onlineView .browse-gallery [data-check-duration]');
  await until('__searchQA.probes===6&&!document.querySelector("#onlineView .poster-source [data-access=pending]")?.textContent.includes("核对中")','one explicit lookup from the grid');
  await evaluate('MusicSearch.resetChecks()');
  await click('[data-result-filter=full]');
  assert(await evaluate('!state.onlineRows.length&&!$(".mixed-check").hidden&&!$("#onlineView .browse-empty").hidden'),'a zero-count filter still provides an explicit check');
  assert(await evaluate(`(()=>{
    const r=$('#onlineView .browse-empty').getBoundingClientRect(),g=$('#onlineView .browse-gallery').getBoundingClientRect();
    return r.top>=g.top&&r.bottom<=g.bottom;
  })()`),'the empty hint is visible within the grid instead of below a hidden wall');
  await click('.mixed-check');
  await until('state.onlineRows.length===1&&!!document.querySelector("#onlineView .poster-source [data-access=full]")&&__searchQA.probes===8','checked songs enter the selected view');
  await click('[data-result-filter=clip]');
  await browse('collage');
  await evaluate(`(()=>{
    const g=$('#onlineView .browse-gallery').getBoundingClientRect();
    const poster=document.elementFromPoint(g.x+g.width/2,g.y+g.height/2)?.closest('.browse-poster')||$('#onlineView .browse-poster');
    poster.focus({preventScroll:true});poster.click();
  })()`);
  await wait(590);
  const collage=await galleryFit('collage');
  assert(collage.inset?.every(n=>n>=2),'the entire raised poster, access badge and play action fit above the mini player');
  await click('[data-result-filter=full]');await wait(380);
  assert(await evaluate(`(()=>{
    const g=$('#onlineView .browse-gallery').getBoundingClientRect(),p=$('#onlineView .browse-poster').getBoundingClientRect();
    return document.querySelectorAll('#onlineView .browse-poster').length===1&&Math.abs(p.x+p.width/2-(g.x+g.width/2))<2&&p.height<=g.height;
  })()`),'one remaining album is centered and fits');
  await click('[data-result-filter=clip]');
  assert(collage.badges.some(n=>n.includes('试听'))&&await evaluate('state.onlineRows.length===2&&__searchQA.queries.length===4&&!audio.paused&&JSON.stringify(__songBefore)===JSON.stringify([state.tracks[state.current].id,state.playQueue.length,state.volume])'),'collage retains scope, access label and playback');
  await browse('list');
  await click('[data-result-filter=any]');
  await evaluate("void SourceBrowser.pick('mix','过期')");
  await wait(115);
  await evaluate("void SourceBrowser.pick('mix','保留')");
  await until('!state.onlineLoading&&state.onlineRows.length===4','replacement query complete');
  assert(await evaluate('__searchQA.canceled.length===3&&state.onlineRows.every(t=>t.title.startsWith("保留"))'),'all old tasks canceled and late results ignored');
  const metrics=await evaluate(`[...document.querySelectorAll('#onlineList .online-row')].map(n=>{
    const r=n.getBoundingClientRect(),name=n.querySelector('.track-name').getBoundingClientRect();
    return [r.width,name.width,n.scrollWidth-n.clientWidth,n.querySelector('[data-access]').getBoundingClientRect().width];
  })`);
  report.rows=metrics;
  assert(metrics.length===4&&metrics.every(x=>x[1]>115&&x[2]<=1&&x[3]>24),'long titles and playback labels retain visible space');
  await evaluate("void SourceBrowser.pick('mix','过期')");
  await wait(80);await evaluate("SourceBrowser.pick('netease')");
  await wait(980);
  assert(await evaluate("state.onlineSource==='netease'&&!state.onlineRows.length&&!$('#onlineSearch').value&&!$('#sourceHome').hidden"),'changing the search scope clears pending results');
  await evaluate("$('#onlineSearch').value='新关键词';MusicSearch.resetChecks()");
  await click('#sourceChoices [data-pick=mix]');
  await until("!state.onlineLoading&&state.onlineRows.length===4&&state.onlineRows.every(t=>t.title.startsWith('新关键词'))",'explicit mixed search carries a public music term');
  await evaluate("__searchQA.failure='LOGIN_REQUIRED'");
  await click('[data-check-duration]');
  await until('document.querySelectorAll("#onlineList [data-access=login]").length===2','a login response is shown separately from playback failure');
  await evaluate("__searchQA.failure='COPYRIGHT'");
  await click('[data-check-duration]');
  await until('!!document.querySelector("#onlineList [data-access=restricted]")','restricted media is not labeled as a preview or a complete track');
  await evaluate("MusicSearch.resetChecks();__searchQA.failure='';__searchQA.delay=520");
  await click('[data-check-duration]');
  await evaluate("document.querySelector('#audioQualitySwitch [data-audio-quality]:not([aria-pressed=true])').click()");
  await wait(610);
  assert(await evaluate("document.querySelectorAll('#onlineList [data-check-duration]').length===2&&!$('#onlineList').innerText.includes('核对中')"),'changing quality cancels late duration evidence');
  assert(await evaluate(`(()=>{
    const t=state.onlineRows.find(r=>r.platform==='netease');
    const kind=MusicSearch.decoded({source:t.platform,onlineId:t.id,catalogDuration:210,title:t.title,streamPreference:'older'},54);
    return kind==='clip'&&MusicSearch.description(t)==='核时长';
  })()`),'cached audio from a different quality cannot verify the selected stream');
  assert(await evaluate(`(()=>{
    const t=state.onlineRows.find(r=>r.platform==='netease');
    const previous={source:t.platform,onlineId:t.id,title:t.title,streamPreference:'older'};
    MusicSearch.failed(previous,{code:'VIP_REQUIRED'});
    const before=MusicSearch.description(t);
    MusicSearch.failed(previous,{code:'VIP_REQUIRED'},state.audioQuality);
    return before==='核时长'&&MusicSearch.description(t)==='权限受限';
  })()`),'a fresh stream failure describes the requested quality even if the cached track used another');
  await evaluate(`MusicSearch.resetChecks();__searchQA.delay=0;__searchQA.aborted=[];__searchQA.tried=[];__searchQA.hangOnce=true`);
  await click('.mixed-check');
  await until("$('.mixed-note').dataset.kind==='busy'&&$('.mixed-check').textContent==='取消核对 1/2'",'active item has a cancel action');
  await until("$('.mixed-check').textContent==='重新核对 1 首'&&__searchQA.tried.length===2",'a silent provider cannot starve the next request',16000);
  assert(await evaluate(`__searchQA.aborted.length===1&&__searchQA.tried[0]!==__searchQA.tried[1]&&
    $('.mixed-note').textContent.includes('1 首未能核对')&&!audio.paused`),'only the timed-out probe is released, with no false duration claim');
  await evaluate(`state.onlineRows.find(t=>MusicSearch.description(t)==='核时长').artist='<b>测试</b>'+('超长署名'.repeat(38))`);
  await click('.mixed-check');
  await until("$('.mixed-check').hidden&&__searchQA.tried.length===3",'an unresolved recording can be retried');
  assert(await evaluate(`__searchQA.tried[0]===__searchQA.tried[2]&&!$('.mixed-note b')&&$('.mixed-note').title.includes('<b>测试</b>')&&
    $('.mixed-note').scrollWidth>$('.mixed-note').clientWidth&&$('#onlineStatus').scrollWidth<=$('#onlineStatus').clientWidth+1`),'escaped artist names are readable in the tooltip without moving controls');
  if(process.env.RIPPLE_CHECK_ACCESS_TTL==='1'){
    // Advance the read clock only within a synchronous assertion. The media
    // clock, network state, timers and real account storage remain untouched.
    report.evidence=await evaluate(`(()=>{
      const tracks=state.onlineRows.filter(t=>t.platform==='netease');
      const current=()=>tracks.map(t=>MusicSearch.description(t));
      const at=Date.now(),now=Date.now;
      const prior=state.authFlow.statuses.netease||{logged:false,phase:'idle'};
      const row=tracks.find(t=>t.duration===54),other=tracks.find(t=>t!==row);
      const before=current();
      MusicSearch.failed(other,{code:'LOGIN_REQUIRED'});
      const failure=current();
      let midway,expired;
      try{
        Date.now=()=>at+35000;midway=current();
        Date.now=()=>at+125000;expired=current();
      }finally{Date.now=now;}
      try{
        updateAccountRow('netease',prior);
        updateAccountRow('netease',{...prior,logged:!prior.logged});
        return {before,failure,midway,expired,after:current(),note:$('.mixed-note').dataset.kind,
          command:$('.mixed-check').textContent,playing:!audio.paused,select:state.tracks[state.current].source};
      }finally{updateAccountRow('netease',prior);}
    })()`);
    const e=report.evidence;
    assert(e.before.includes('已核整曲')&&e.before.some(v=>v.startsWith('试听'))&&e.failure.includes('需登录'),'controlled rows begin with separate clip, full and denied evidence');
    assert(e.midway.includes('核时长')&&e.midway.includes('已核整曲'),'at simulated 35 s only the denial is no longer current');
    assert(e.expired.length===2&&e.expired.every(v=>v==='核时长'),'at simulated 125 s neither previous probe verifies an unplayed track');
    assert(e.after.every(v=>v==='核时长')&&e.note==='hint'&&e.playing&&e.command==='核对前 2 首','changing the account status removes both badges and the previous summary without stopping playback');
    report.boundaries.push('The media ran normally. Only synchronous wall-clock reads and the test renderer account view were simulated.');
  }
  await evaluate("selectOnlineSource('navidrome',{empty:true});$('#onlineSearch').value='私人标题';window.__queriesBefore=__searchQA.queries.length");
  await click('#sourceChoices [data-pick=mix]');
  await wait(600);
  assert(await evaluate("!$('#onlineSearch').value&&!state.onlineRows.length&&__searchQA.queries.length===__queriesBefore"),'private queries never carry into mixed search');
  report.boundaries.push('Provider responses are fixtures. The duration check uses the actual built-in FLAC over the normal local media protocol.');
};

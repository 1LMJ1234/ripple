'use strict';

// Opt in explicitly. Uses a temporary profile, normal catalogue requests and
// a muted system output. No accounts and no audio files are saved.
module.exports=async({evaluate,assert,capture,wait,report,click})=>{
  const read=()=>evaluate(`(()=>{
    const m=state.tracks[state.current],a=state.analyser,b=new Uint8Array(a.frequencyBinCount);
    a.getByteFrequencyData(b);
    return {src:m.source,title:m.title,id:m.onlineId,time:audio.currentTime,ready:audio.readyState,
      paused:audio.paused,error:audio.error?.message||($('#playError').classList.contains('show')?$('#playErrorText').textContent:''),
      bins:Math.max(...b),quality:m.streamQuality,origin:audio.currentSrc.split('/').slice(0,4).join('/'),
      seekDisabled:$('#seek').disabled && $('#miniSeek').disabled,live:m.live,duration:$('#miniDuration').textContent};
  })()`);
  await evaluate(`delete navigator.onLine;state.volume=60;applyMasterGain();audio.loop=false;state.autoHide=false;
    state.playMode='one';Appearance.set('dark');applyMaterial('liquid');switchView('online');`);
  report.catalogue=[];
  const failures=[];
  const lookup=async(src,term)=>{
    const started=Date.now();
    await evaluate('SourceBrowser.pick('+JSON.stringify(src)+','+JSON.stringify(term)+')');
    const list=await evaluate('({count:state.onlineRows.length,info:$("#onlineStatus").textContent})');
    if(!list.count)throw Error(list.info);
    return {...list,ms:Date.now()-started};
  };
  const play=async(src,list)=>{
    const started=Date.now();
    const index=await evaluate(`Math.max(0,state.onlineRows.findIndex(t=>${src==='archive'?'/nocturne|prélude|prelude|polonaise/i.test(t.title)':src==='radio'?'t.title.includes("中国之声")':'true'}))`);
    await evaluate('playOnlineTrack(state.onlineRows['+index+'],null,{stay:true})');
    let current,peak=0,startTime=null,startMs=0,firstMs,probes=0;
    for(let i=0;i<48;i++){
      await wait(250);current=await read();probes++;
      if(current.src!==src||current.error)break;
      if(!current.paused&&current.ready>=2&&current.time>0){
        if(startTime===null){startTime=current.time;startMs=Date.now();}
        peak=Math.max(peak,current.bins);
        if(!firstMs&&peak>2)firstMs=Date.now()-started;
        if(peak>2&&current.time-startTime>=(src==='radio'?23:1.52))break;
        if(src==='radio'&&peak>2&&Date.now()-startMs<25500)i=0;
      }
    }
    const entry={source:src,list,current,peak,firstMs,probes,advanced:current.time-(startTime||0)};
    console.log(JSON.stringify(entry));report.catalogue.push(entry);
    if(current.src!==src||current.error||current.ready<2||current.paused||peak<=2||entry.advanced<1.1)
      throw Error(current.error||'No decoded audio signal from '+src);
    assert(current.origin==='stream://catalog/audio','browser sees only an opaque local '+src+' media URL');
    assert(current.src===src&&peak>2&&entry.advanced>=1.1,src+' advances and its analyser receives non-silent audio');
    if(src==='podcast'){
      await click('#miniPlayerOpen');await wait(540);
      assert(await evaluate('$("#episodeActions").getClientRects().length>0&&!$("#episodeForward").disabled&&$("#airBand").hidden'), 'a live podcast result exposes the skip controls');
      await capture('episode-player');
      await evaluate('switchView("online")');await wait(460);
    }
    if(src==='radio'){
      assert(current.live&&current.seekDisabled&&current.duration==='直播','radio is explicitly live, without seek or replay position');
      assert(entry.advanced>=22,'radio remains active across segment boundaries');
      const signal=await evaluate('LiveSignal.inspect()');
      report.signal=signal;
      assert(signal.stream&&signal.painted>=3&&signal.peak>0,'signal history contains actual decoded broadcast energy');
      assert(await evaluate('audio.playbackRate===1&&$("#playbackRate").disabled&&$("#listeningToolsButton").disabled'),'rate and loop controls are suspended during live playback');
      assert(await evaluate('!MusicSpace.seek(1)&&!ListeningTools.canSeek(1)&&!SegmentBookmarks.add({startSeconds:1,label:"unreachable"})'),'needle, bookmark and loop operations reject live data');
      await capture('radio-on-air');
      await click('#miniPlayerOpen');await wait(580);await capture('radio-player');
      assert(await evaluate('$("#airBand").getClientRects().length>0&&$("#airStatus").textContent==="正在直播"&&$("#airClock").textContent.length===8&&!$("#miniLyric").getClientRects().length'), 'live status replaces the generic lyrics message');
      await evaluate('openTrackDetail()');await wait(380);
      assert(await evaluate('$("#trackDetailSource").textContent.includes("ON AIR")&&!$("#bookmarkListSection").getClientRects().length'),'station detail omits unavailable bookmarks');
      await capture('radio-detail');
      await evaluate('closeTrackDetail()');await wait(395);
      await click('#play');
      for(let i=0;i<22&&!await evaluate('audio.paused&&!audio.getAttribute("src")');i++)await wait(80);
      assert(await evaluate('audio.paused&&!audio.getAttribute("src")'),'pause releases the station socket and buffered segments');
      await click('#play');
      for(let i=0;i<80&&!await evaluate('!audio.paused&&audio.currentTime>.16');i++)await wait(240);
      assert(await evaluate('!audio.paused&&audio.currentTime>.16&&audio.currentTime<6&&state.tracks[state.current].live'),'same station restarts at the current broadcast');
      await click('#dailySound');await wait(440);
      await click('#soundReference');await wait(620);
      assert(await evaluate('SoundReference.active()&&SoundReference.elapsed()>.12&&audio.paused&&!audio.getAttribute("src")'),'audition releases a live station while the FLAC plays');
      await click('#soundReference');
      for(let i=0;i<75&&!await evaluate('!audio.paused&&audio.currentTime>.18');i++)await wait(260);
      assert(await evaluate('!SoundReference.active()&&state.tracks[state.current]?.onlineId==='+JSON.stringify(current.id)+'&&!audio.paused&&audio.currentTime>.15&&audio.currentTime<6'),'ending the audition reconnects the original station at the live edge');
      await click('#soundLabClose');await wait(410);
      await evaluate('selectTrack(0,false,{deferEnrichment:true})');await wait(440);
      assert(await evaluate('audio.playbackRate===1.25&&!$("#playbackRate").disabled&&!$("#listeningToolsButton").disabled&&!LiveSignal.inspect().stream'),'previous speed returns without a lingering radio state');
    }
  };
  for(const [src,term] of [['audius','ambient'],['archive','Chopin'],['podcast','故事FM'],['feeds',''],['radio','中文']]){
    try{
      if(src==='feeds'){
        const b='#onlineList button[data-episode]';
        if(!await evaluate('Boolean(document.querySelector('+JSON.stringify(b)+'))'))throw Error('no subscription target');
        await click(b);
        for(let i=0;i<80;i++){if(await evaluate('(async()=>!!(await ripple.catalogStatus()).saved.length)()'))break;await wait(245);}
        if(!await evaluate('(async()=>!!(await ripple.catalogStatus()).saved.length)()'))throw Error('failed to resolve feed');
        assert(true,'the podcast directory episode can be added as a real RSS subscription');
      }
      const list=await lookup(src,term);
      if(src==='podcast'){await wait(490);await capture('podcast');}
      if(src==='feeds')assert(list.count>0,'subscribed episodes list populated');
      if(src==='radio')await evaluate('PlaybackRate.cycle()');
      await play(src,list);
    }catch(error){
      failures.push([src,error.message]);console.log(src,error.message);
    }
  }
  await evaluate('selectTrack(0,false);SourceBrowser.pick("all");');
  await wait(450);
  report.failures=failures;
  assert(!failures.length,failures.length?JSON.stringify(failures):'all online source checks passed');
};

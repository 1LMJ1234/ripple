'use strict';

// Explicit online check. Use a muted QA profile and sample the live analyser.
// Loading a station list or opening a URL alone does not count as playback.
module.exports=async({evaluate,assert,wait,report,capture,click})=>{
  await evaluate(`delete navigator.onLine;state.volume=60;applyMasterGain();audio.loop=false;
    state.playMode="one";Appearance.set("dark");switchView("online");
    SourceBrowser.pick("mix")`);
  await wait(420);
  await click('#sourceLibrary');await wait(420);
  await click('[data-family=spoken] summary');await wait(400);
  await click('[data-tile=radio]');await wait(240);
  await click('#sourceHome [data-query="精选"]');
  for(let i=0;i<32&&!await evaluate('state.onlineSource==="radio"&&!state.onlineLoading&&state.onlineRows.length===5');i++)await wait(85);
  await wait(200);
  const rows=await evaluate('state.onlineRows.map(({id,title})=>({id,title}))');
  report.radio=[];
  assert(rows.length===5,'featured list contains five stations');
  for(const [index,row] of rows.entries()){
    const start=Date.now();
    await evaluate('playOnlineTrack(state.onlineRows['+index+'],null,{stay:true})');
    let first,peak=0,last={},frames=0;
    for(let i=0;i<74;i++){
      await wait(225);
      last=await evaluate(`(()=>{
        const m=state.tracks[state.current],a=state.analyser,b=new Uint8Array(a.frequencyBinCount);
        a.getByteFrequencyData(b);
        return {id:m.onlineId,source:m.source,live:m.live,quality:m.streamQuality,time:audio.currentTime,
          ready:audio.readyState,paused:audio.paused,error:audio.error?.message||($('#playError').classList.contains('show')?$('#playErrorText').textContent:''),
          peak:Math.max(...b),quiet:LiveSignal.inspect().quiet,lowSeconds:LiveSignal.inspect().lowSeconds,
          alternative:!$('#airBrowse').hidden,origin:audio.currentSrc.split('/').slice(0,4).join('/')};
      })()`);
      if(last.id!==row.id||last.error)break;
      if(last.ready<2||last.paused||last.time<.1)continue;
      if(last.peak>2){
        first??=Date.now()-start;
        peak=Math.max(last.peak,peak);
        frames++;
      }
      if(frames>4&&last.time>2.1)break;
    }
    const ok=last.live&&last.source==='radio'&&last.id===row.id&&last.origin==='stream://catalog/audio'&&
      !last.error&&!last.paused&&last.time>2&&peak>2&&frames>4;
    const item={...row,ok,first,peak,frames,last};
    if(!ok&&last.quiet&&last.alternative)report.boundaries.push(row.title+' returned continuous low-level audio. Alternative station action visible. No sustained signal measured.');
    console.log(JSON.stringify(item));report.radio.push(item);
    if(index===2)await capture('featured-playing');
    await evaluate('setPlaybackIntent(false);audio.pause()');
    await wait(210);
  }
  await evaluate('selectTrack(0,false,{deferEnrichment:true})');
  for(const item of report.radio)assert(item.ok,item.title+' decodes a sustained signal ('+(item.last.error||item.peak)+')');
};

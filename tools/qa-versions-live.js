'use strict';
// Deliberate opt-in. Only two public song titles. Check at most three
// durations per search. Do not sign in or keep any provider audio.
module.exports=async({evaluate:ev,assert,report,click,wait,capture})=>{
  async function until(expr,limit=20000){
    for(const start=Date.now();Date.now()-start<limit;){
      if(await ev(expr))return true;
      await wait(130);
    }
    return false;
  }
  await ev(`(async()=>{
    delete navigator.onLine;
    setPlaybackIntent(true);audio.loop=true;await playAudio();
    Appearance.set('dark');applyMaterial('liquid');switchView('online');SourceBrowser.pick('mix');
  })()`);
  await wait(620);
  const baseline=await ev('JSON.stringify([state.tracks[state.current].id,state.trackSelectionGeneration,state.playQueue,state.volume])');
  report.titles=[];
  for(const [index,title] of ['晴天','海阔天空'].entries()){
    await ev("$('#onlineSearch').value="+JSON.stringify(title)+";handleOnlineInput()");
    const start=Date.now();
    await click('#searchSubmit');
    assert(await until("state.onlineSource==='mix'&&!state.onlineLoading&&state.onlineRows.length>0"),title+' receives results');
    const query={title,elapsed:Date.now()-start};
    report.titles.push(query);
    await wait(1240);
    const data=await ev(`(()=>{
      const hits=state.onlineRows,describe=t=>({id:t.platform+':'+t.id,from:t.platform,title:t.title,artist:t.artist,access:MusicSearch.description(t)});
      const all=hits.map(describe);
      const sources=Object.fromEntries(['netease','qq','kugou'].map(name=>[name,all.filter(r=>r.from===name).length]));
      return {size:all.length,sources,first:all.slice(0,6),batch:all.filter(r=>r.access==='核时长').slice(0,3),
        ids:all.map(t=>t.id),overflow:$('#onlineList').scrollWidth-$('#onlineList').clientWidth};
    })()`);
    assert(Object.values(data.sources).reduce((n,v)=>n+v,0)===data.size&&Object.values(data.sources).filter(Boolean).length>=2,title+' stays in the domestic scope');
    assert(new Set(data.ids).size===data.size&&data.overflow<=1,title+' keeps unique results and fits the window');
    query.sources=data.sources;query.first=data.first;
    if(data.batch.length){
      await click('.mixed-check');
      assert(await until("!$('.mixed-check').textContent.includes('取消')",38200),title+' duration checks settle');
      await wait(540);
      const rows=await ev('state.onlineRows.map(t=>[t.platform+":"+t.id,MusicSearch.description(t)])');
      const after=new Map(rows);
      query.batch=data.batch.map(t=>({...t,after:after.get(t.id)}));
      assert(query.batch.every(t=>!!t.after),title+' keeps checked versions in the results');
      query.receipt=await ev(`(()=>{const n=$('.mixed-note'),b=$('.mixed-check'),r=n.getBoundingClientRect();
        return {text:n.textContent,details:n.title,kind:n.dataset.kind,next:b.hidden?'':b.textContent,
          bounds:[r.x,r.y,r.width,r.height].map(Math.round)};
      })()`);
      const full=query.batch.find(t=>t.after==='已核整曲');
      assert(!full||query.receipt.kind==='full'&&query.receipt.text.includes(full.artist)&&query.receipt.text.includes(full.title),title+' identifies the actual artist of a duration match');
      assert(!query.receipt.next||/^(再核对|重新核对)/.test(query.receipt.next),title+' next action reflects completed checks');
      assert(query.batch.every(t=>query.receipt.details.includes(t.artist)&&query.receipt.details.includes(t.title)),title+' keeps the artist of each checked version in the receipt');
      assert(await ev('!audio.paused&&JSON.stringify([state.tracks[state.current].id,state.trackSelectionGeneration,state.playQueue,state.volume])')===baseline,title+' preserves the active local recording, queue and volume');
    }
    await capture('title-'+(index+1));
    console.log(title,query.sources,query.batch?.map(t=>[t.from,t.title,t.after]));
    await click('#sourceChoices [data-pick=kugou]');
    assert(await ev("state.onlineRows.every(t=>t.platform==='kugou')")&&await ev('state.onlineRows.length')===data.sources.kugou,title+' supports filtering by Kugou');
    await click('#sourceChoices [data-pick=mix]');
    assert(await ev('state.onlineRows.length')===data.size,title+' restores the combined view');
  }
  report.boundaries.push('Public guest results and duration checks only. Platform access varies. Playback continuity tested with a looping local WAV.');
};

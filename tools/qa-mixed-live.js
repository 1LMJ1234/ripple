'use strict';
// Opt-in. Only sends public music terms to the selected catalogues.
// The inspector reads decoded energy on a muted output, never session secrets.
module.exports=async({evaluate,assert,capture,wait,report,click})=>{
  async function until(condition,ms=14000){
    const start=Date.now();
    while(Date.now()-start<ms){
      if(await evaluate(condition))return true;
      await wait(120);
    }
    return false;
  }
  await evaluate("delete navigator.onLine;audio.loop=false;state.volume=55;applyMasterGain();Appearance.set('dark');applyMaterial('liquid');switchView('online');SourceBrowser.pick('mix')");
  await wait(550);
  report.query=process.env.RIPPLE_TEST_FOLK==='1'?'茉莉花':'贝多芬';
  await evaluate("$('#onlineSearch').value="+JSON.stringify(report.query)+";handleOnlineInput()");
  const begin=Date.now();
  await click('#searchSubmit');
  assert(await until("state.onlineRows.length>0",16000),'at least one catalogue answered');
  report.firstResultMs=Date.now()-begin;
  assert(await until('!state.onlineLoading',16000),'all public lookups settle independently');
  report.allSettledMs=Date.now()-begin;
  report.search=await evaluate(`(()=>({counts:Object.fromEntries(SourceCatalog.mixed.map(id=>[id,state.onlineRows.filter(x=>x.platform===id).length])),
    errors:document.querySelector('.mixed-state')?.title,scope:state.onlineSource,
    notes:document.querySelector('.mixed-note')?.title,rows:state.onlineRows.length,
    layout:[document.querySelector('#onlineList').scrollWidth,document.querySelector('#onlineList').clientWidth]}))()`);
  console.log(JSON.stringify(report.search));
  assert(Object.keys(report.search.counts).join()==='netease,qq,kugou'&&Object.values(report.search.counts).reduce((a,b)=>a+b,0)===report.search.rows,'only the three requested domestic platforms appear');
  assert(report.search.scope==='mix'&&Object.values(report.search.counts).filter(x=>x>0).length>=2,'one query retrieves several public music catalogues');
  assert(report.search.layout[0]<=report.search.layout[1]+2,'results fit in list');
  await until("state.onlineRows.some(t=>t.platform==='netease'&&t.coverUrl)",5200);
  await wait(550);
  report.covers=await evaluate(`(()=>{
    const rows=state.onlineRows.filter(r=>r.platform==='netease');
    const visible=[...document.querySelectorAll('#onlineList [data-online]')].filter(row=>row.getBoundingClientRect().bottom<$('#onlineList').getBoundingClientRect().bottom);
    const loaded=visible.filter(row=>{const img=row.querySelector('img');return img.complete&&img.naturalWidth>0&&/^https:/.test(img.src)&&!img.dataset.fallback;});
    return {netease:rows.filter(t=>t.coverUrl).length,total:rows.length,visible:visible.length,loaded:loaded.length};
  })()`);
  console.log('covers',JSON.stringify(report.covers));
  if(report.covers.total&&!report.covers.netease)report.boundaries.push('NetEase cover metadata unavailable, procedural art used.');
  report.pins=await evaluate(`(()=>{
    const bounds=selector=>{
      const node=document.querySelector(selector);if(!node)return null;
      const r=node.getBoundingClientRect();
      if(!r.width||r.bottom>$('#onlineList').getBoundingClientRect().bottom)return null;
      return [r.left-5,r.top-4,r.width+10,r.height+8].map(Math.round);
    };
    return {mixed:bounds('#sourceChoices [data-pick=mix]'),source:bounds('#sourceChoices [data-pick=netease]'),check:bounds('[data-check-duration]'),batch:bounds('.mixed-check')};
  })()`);
  await capture('all');
  report.firstScreen=await evaluate("state.onlineRows.slice(0,5).map(t=>({title:t.title,platform:t.platform,access:MusicSearch.description(t)}))");
  await evaluate("RoomExperience.browse('online','grid')");
  await wait(1200);
  report.poster=await evaluate(`(()=>{
    const cards=[...document.querySelectorAll('#onlineView .browse-poster')],g=$('#onlineView .browse-gallery').getBoundingClientRect();
    const screen=cards.filter(n=>{const r=n.getBoundingClientRect();return r.bottom>g.top&&r.top<g.bottom});
    const covers=screen.filter(n=>{const im=n.querySelector('img');return im.complete&&im.naturalWidth>0&&/^https:/.test(im.src)});
    return {drawn:cards.length,visible:screen.length,covers:covers.length,tagged:screen.filter(n=>n.querySelector('.poster-source:not([hidden])')).length};
  })()`);
  assert(report.poster.visible>=2&&report.poster.tagged===report.poster.visible,'real album art and fallback covers retain the source and playback badges');
  await capture('albums');
  await evaluate("RoomExperience.browse('online','list')");
  await wait(300);
  await click('[data-result-filter=full]');
  assert(await evaluate("state.onlineRows.length===0"),'unconfirmed guest results never appear as verified tracks');
  await click('[data-result-filter=any]');
  report.guest=await evaluate(`(async()=>{
    const before=state.tracks[state.current]?.id,queue=state.playQueue.length;
    const hits=state.onlineRows.filter(row=>MusicSearch.description(row)==='核时长'&&row.duration>60&&row.platform==='netease').slice(0,3);
    const tries=[];
    for(const hit of hits){
      await MusicSearch.check(hit);tries.push(MusicSearch.description(hit));
      if(tries.at(-1)!=='已核整曲')continue;
      return {platform:hit.platform,index:state.onlineRows.indexOf(hit),title:hit.title,artist:hit.artist,listed:hit.duration,result:tries.at(-1),tries,
        unchanged:before===state.tracks[state.current]?.id&&queue===state.playQueue.length};
    }
    return {tries};
  })()`);
  assert(report.guest.unchanged&&report.guest.result==='已核整曲','guest duration verified without changing selection or queue');
  if(report.guest?.result==='已核整曲'){
    const i=report.guest.index;
    await evaluate("playOnlineTrack(state.onlineRows["+i+"],null,{stay:true})");
    const matches="state.tracks[state.current]?.onlineId===state.onlineRows["+i+"].id&&audio.readyState>=2&&!audio.paused";
    if(await until(matches+"&&audio.currentTime>.6",12000)){
      await evaluate('audio.currentTime=32');
      const continued=await until(matches+"&&!audio.seeking&&audio.currentTime>33",12000);
      report.guest.decoded=await evaluate(`(()=>{const fft=new Uint8Array(state.analyser.frequencyBinCount);state.analyser.getByteFrequencyData(fft);
        return {peak:Math.max(...fft),time:audio.currentTime,duration:audio.duration,label:$('#sourceLabel').textContent};})()`);
      assert(continued&&report.guest.decoded.peak>2&&report.guest.decoded.label.startsWith('整曲'),'guest stream previously checked for length plays and seeks inside Ripple');
      await evaluate('setPlaybackIntent(false);audio.pause()');
      await wait(2250);await capture('guest');
    }else throw Error('Guest metadata loaded but audio playback could not be confirmed.');
  }
  await click('[data-result-filter=full]');
  assert(await evaluate('state.onlineRows.length===1&&MusicSearch.description(state.onlineRows[0])==="已核整曲"'),'full filter now contains the verified song');
  await evaluate("Appearance.set('light');applyMaterial('frosted')");
  await wait(480);await capture('confirmed');
  await click('[data-result-filter=any]');
  report.access=await evaluate(`(async()=>{
    const rows=state.onlineRows,output={};
    for(const id of ['qq','kugou']){
      const hit=rows.find(row=>row.platform===id&&row.duration>60);
      if(!hit)continue;
      const before=MusicSearch.description(hit);
      if(before==='核时长')await MusicSearch.check(hit);
      output[id]={title:hit.title,artist:hit.artist,before,after:MusicSearch.description(hit)};
    }
    return output;
  })()`);
  if(report.access.kugou)assert(report.access.kugou.after==='需登录','guest Kugou remains an explicit login request');
  console.log('access',JSON.stringify(report.access));
  if(report.access.qq&&['已核整曲','试听'].includes(report.access.qq.after)){
    const hit=await evaluate("state.onlineRows.findIndex(x=>x.platform==='qq'&&x.duration>60)");
    await evaluate("playOnlineTrack(state.onlineRows["+hit+"],null,{stay:true})");
    const ready=await until("state.tracks[state.current]?.source==='qq'&&!audio.paused&&audio.currentTime>.7",14000);
    if(ready)report.access.qq.decoded=await evaluate(`(()=>{
      const fft=new Uint8Array(state.analyser.frequencyBinCount);state.analyser.getByteFrequencyData(fft);
      return {peak:Math.max(...fft),time:audio.currentTime,duration:audio.duration,label:$('#sourceLabel').textContent};
    })()`);
    await evaluate('setPlaybackIntent(false);audio.pause()');
    assert(ready&&report.access.qq.decoded.peak>2,'QQ guest access is usable through the Ripple transport');
  }
  await wait(350);await capture('access');
  report.boundaries.push('Domestic search and a guest track decoded over a muted output. No paid account or physical audio device. Search results and entitlements can change.');
  if(process.env.RIPPLE_STANDALONE_LIVE!=='1')return;
  report.playback=[];
  async function play(src,query){
    if(!await evaluate("state.onlineRows.some(t=>t.platform==='"+src+"')")){
      await evaluate("SourceBrowser.pick('"+src+"','"+query+"')");
    }
    const list=await evaluate("state.onlineRows.map((r,i)=>({src:r.platform,i,title:r.title,duration:r.duration,album:r.album})).filter(e=>e.src==='"+src+"'&&e.duration>45)");
    const issues=[];
    for(const entry of list.slice(0,3)){
      const before=Date.now();
      await evaluate("playOnlineTrack(state.onlineRows["+entry.i+"],null,{stay:true})");
      const match="state.tracks[state.current]?.source==='"+src+"'&&state.tracks[state.current].onlineId===state.onlineRows["+entry.i+"]?.id&&!audio.paused&&audio.readyState>=2";
      if(!await until(match+'&&audio.currentTime>.45',8500)){issues.push('start '+entry.i);continue;}
      const offset=Math.min(entry.duration*.37,38);
      await evaluate("audio.currentTime="+offset);
      if(!await until(match+"&&!audio.seeking&&audio.currentTime>"+(offset+.8),12000)){issues.push('seek '+entry.i);continue;}
      const data=await evaluate(`(()=>{const a=state.analyser,fft=new Uint8Array(a.frequencyBinCount);a.getByteFrequencyData(fft);
        const t=state.tracks[state.current];return {peak:Math.max(...fft),duration:audio.duration,time:audio.currentTime,
          title:t.title,quality:t.streamQuality,checked:MusicSearch.description(state.onlineRows[${entry.i}]),
          label:document.querySelector('#sourceLabel').textContent,internal:audio.currentSrc.startsWith("stream://catalog/audio/")};})()`);
      if(data.peak<3){issues.push('silence '+entry.i);continue;}
      report.playback.push({src,entry,data,ms:Date.now()-before,issues});
      assert(data.internal&&data.time>offset+.8&&data.peak>2,src+' decodes non-silent audio and seeks to a later section');
      assert(data.checked==='已核整曲'&&Math.abs(data.duration-entry.duration)<Math.max(2,entry.duration*.02),src+' decoded and catalogue lengths agree');
      assert(data.label.startsWith('整曲'),src+' the player retains the length indication');
      await evaluate('setPlaybackIntent(false);audio.pause()');
      return;
    }
    throw Error('No playable sample '+src+' '+JSON.stringify({tries:issues,n:list.length,info:await evaluate("document.querySelector('#onlineStatus').textContent.slice(0,180)")}));
  }
  await play('commons','肖邦');
  await wait(430);await capture('commons');
  await evaluate("SourceBrowser.pick('openverse','氛围')");
  await play('openverse','钢琴');
  await capture('openverse');
  report.boundaries.push('Explicit additional queries to Commons and Openverse. These sources are not included in the domestic search.');
};

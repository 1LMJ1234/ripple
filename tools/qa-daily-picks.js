'use strict';
// Uses isolated local WAV records for layout and queue behaviour. Live charts
// use the actual provider via the same controls as a desktop click.
module.exports=async({evaluate:ev,assert,capture,wait,report,click,mode,connection})=>{
  const until=async(expr,ms=9500)=>{
    const end=Date.now()+ms;do{if(await ev(expr))return true;await wait(100);}while(Date.now()<end);
    return false;
  };
  await ev("EntryMotion.finished.then(()=>true)");await wait(140);
  if(mode==='picks-live'){
    await ev("delete navigator.onLine;switchView('online');SourceBrowser.pick('mix')");await wait(430);
    report.sources={};
    for(const tab of ['hot','fresh','rising']){
      await click('[data-shelf='+tab+']');
      assert(await until('!DailyPicks.inspect().pending',18000),'request settled for '+tab);
      const r=report.sources[tab]=await ev("({...DailyPicks.inspect(),note:$('.pick-note').textContent,first:$('.pick-hero strong')?.textContent})");
      assert(r.tab===tab&&r.count>=5,'public chart rendered '+tab);
      await until("[...document.querySelectorAll('.pick-deck img')].every(img=>img.complete&&img.naturalWidth>0)",5250);
      await wait(470);await capture(tab);
    }
    await click('[data-shelf=cloud]');
    await until('!DailyPicks.inspect().pending',18000);
    report.cloud=await ev("({tab:DailyPicks.inspect().tab,notice:$('.pick-note').textContent})");
    assert(report.cloud.tab==='cloud'||report.cloud.notice.includes('账号'),'daily picks resolve or offer account guidance');
    if(report.cloud.tab==='cloud'){
      await wait(950);await capture('cloud');await click('[data-shelf=picks]');await wait(280);
      assert(await ev("DailyPicks.inspect().tab==='picks'&&$('.pick-note').textContent.includes('在本机')"),'returning from account daily picks restores local ordering');
    }
    return;
  }
  await ev(`(()=>{
    Appearance.set('dark');applyMaterial('liquid');
    const names=['雾中的来信','今晚去看海','山河入梦','遥远的灯塔','白日焰火','四月天','月亮邮差','小星球','与你同游','回到雪原','城南的海','路过人间','深夜列车','白露','恰好遇见','浮光掠影','远帆','窗外月光','纸飞机','暮色里的花','水与火','漫游'];
    const artists=['林沐','苍穹乐队','小满','廖屿','西窗','晚风','陈遥','黄木','南城','若诗','海滩与白鸟'];
    window.__tracks=state.tracks.slice();
    state.tracks=state.tracks.concat(names.map((title,i)=>({...__tracks[i%2],id:'daily-sample-'+i,artist:artists[i%artists.length],title,album:'本地校准样本',userConfirmed:true})));
    state.liked=new Set(['daily-sample-0','daily-sample-6']);state.recentTracks=['daily-sample-4'];
    state.radioBlocked.add('daily-sample-5');state.playQueue=[{trackId:__tracks[1].id}];
    switchView('online');SourceBrowser.pick('mix');
  })()`);
  await wait(740);
  const layout=`(()=>{const h=$('#sourceHome'),r=h.getBoundingClientRect(),buttons=Array.from(h.querySelectorAll('.picks button')).filter(x=>x.getClientRects().length);
    return {info:DailyPicks.inspect(),width:r.width,height:r.height,extra:h.scrollWidth-h.clientWidth,
      hidden:buttons.filter(b=>{const a=b.getBoundingClientRect();return a.right>r.right+1||a.left<r.left-1||!a.width||!a.height}).map(b=>b.getAttribute('aria-label')),
      first:$('.pick-hero strong')?.textContent,all:$$('.picks [data-listen]').map(b=>b.title),
      bottom:$('.pick-deck').getBoundingClientRect().bottom-r.bottom};})()`;
  report.initial=await ev(layout);
  assert(report.initial.info.shown>=5&&!report.initial.hidden.length&&report.initial.extra<=1,'daily collection fits and is actionable');
  assert(report.initial.all.length===report.initial.info.shown,'one native control per suggestion');
  assert(await ev('state.playQueue.length===1&&audio.paused'),'recommendations never replace the queue or autoplay');
  await capture('home');
  await click('[data-turn]');await wait(600);
  const second=await ev(layout);
  assert(!second.all.some(s=>report.initial.all.includes(s)),'successive pages do not repeat songs');
  await ev("Appearance.set('light');applyMaterial('frosted')");await wait(610);await capture('paper');
  await click('[data-next="1"]');
  assert(await ev("state.playQueue.length===2&&state.playQueue.at(-1).trackId===__tracks[1].id&&audio.paused"),'queue next leaves the old queue intact');
  await click('[data-group]');
  assert(await until('state.playing&&!audio.paused&&audio.currentTime>.12'),'group starts playback');
  assert(await ev("state.playQueue.length===DailyPicks.inspect().shown+1&&state.playQueue.at(-1).trackId===__tracks[1].id&&state.activeView==='online'"),'batch precedes the saved queue');
  await click('[data-listen="0"]');assert(await until("audio.paused"),'playing cover pauses in place');
  await click('[data-listen="1"]');assert(await until('!audio.paused'),'second item plays');
  assert(await ev(`(()=>{
    const row=$('.pick-row [data-listen]'),page=DailyPicks.inspect().page;
    const recent=state.recentTracks;
    state.recentTracks=[row.dataset.trackId,...recent];
    state.tracks.push(queuedTrackFromOnline({platform:'qq',id:'received',title:'新入库的在线曲目'}));
    DailyPicks.refresh();
    state.recentTracks=recent;
    return page>0&&DailyPicks.inspect().page===page&&row.isConnected&&row.dataset.trackId===state.tracks[state.current].id;
  })()`),'recent playback and an online addition preserve the selected page and recording');
  await click('[data-shelf=hot]');assert(await ev("$('.pick-note').textContent.includes('离线')&&!audio.paused"),'offline handling retains playback');
  await ev("ExperienceTools.setPrivate(true,false)");await wait(410);
  assert(await ev("DailyPicks.inspect().privacy&&$('.pick-note').textContent.includes('仅使用曲库')"),'private session excludes habits');
  await ev("setPlaybackIntent(false);audio.pause();state.tracks=[];state.current=-1;DailyPicks.refresh(true)");await wait(460);
  assert(await ev("!$('.pick-empty').hidden&&!!$('.pick-empty [data-find]')&&$('.source-feature').isConnected"),'no made-up recommendations in empty offline library');
  await capture('empty');
  report.access=await ev(`(()=>{
    window.__pickNetwork=Object.getOwnPropertyDescriptor(navigator,'onLine');
    const title='窗外的夜色和远处的一盏灯（冬季巡演 Live 现场版）';
    const item={platform:'netease',id:'sample"&',title,artist:'原唱',duration:210};
    const song=queuedTrackFromOnline(item);
    const other=queuedTrackFromOnline({...item,platform:'qq',artist:'翻唱'});
    const local={...__tracks[0],title,artist:'本地录音'};
    state.tracks=[song,other,local];
    Object.defineProperty(navigator,'onLine',{configurable:true,value:true});
    DailyPicks.refresh(true);
    const find=track=>$$('.picks [data-listen]').find(b=>b.dataset.trackId===track.id);
    const button=find(song),badge=track=>find(track).querySelector('.pick-preview').textContent;
    const before=badge(song);
    button.focus();
    const kind=MusicSearch.decoded({...song,preview:true},54);
    renderSourceLabel(song,kind,54);
    return {before,range:badge(song),other:badge(other),local:badge(local),
      search:MusicSearch.description(item),player:$('#sourceLabel').textContent,
      listen:button.getAttribute('aria-label'),next:button.nextElementSibling.getAttribute('aria-label'),
      focused:document.activeElement===button&&button.isConnected,
      detail:!$('.pick-detail').hidden&&$('.pick-detail').textContent.includes(title),
      width:$('#sourceHome').scrollWidth-$('#sourceHome').clientWidth};
  })()`);
  const access=report.access;
  assert(access.before==='待核'&&access.range==='试听 00:54'&&access.search==='试听'&&access.player.includes('试听片段 00:54'),'decoded preview overrides an unmarked catalogue on the shelf, search and player');
  assert(access.other==='待核'&&!access.local,'a same-title cover and a local recording keep separate availability');
  assert(access.focused&&access.detail&&access.width<=1&&[access.listen,access.next].every(s=>s.includes(access.range)),'range updates preserve focus, full title, layout and spoken actions');
  await wait(495);await capture('preview');
  assert(await ev(`(()=>{
    const song=state.tracks[0];
    const row=$$('.picks [data-listen]').find(b=>b.dataset.trackId===song.id);
    const range=()=>row.querySelector('.pick-preview').textContent;
    const quality=state.audioQuality;
    state.audioQuality='qa-alternative';
    MusicSearch.resetChecks();
    MusicSearch.decoded({...song,streamPreference:quality,preview:true},54);
    const stale=range();
    state.audioQuality=quality;
    MusicSearch.decoded(song,210);
    const full=range();
    MusicSearch.resetChecks();
    Object.defineProperty(navigator,'onLine',window.__pickNetwork);
    delete window.__pickNetwork;
    return stale==='待核'&&full==='已核整曲'&&range()==='待核';
  })()`),'a stale quality cannot verify the new stream and an account reset clears earlier evidence');

  // Return while the cover is still in flight. A rebuild must preserve the
  // precise recording and its position, even with duplicate display titles.
  await ev(`(()=>{
    state.tracks=__tracks.concat(Array.from({length:30},(_,i)=>({
      ...__tracks[i%2],id:'return:"'+i,title:'同名歌曲',artist:'歌手'+i
    })));
    state.libraryRevision++;
    switchView('library');
  })()`);
  await wait(550);
  const target='#trackList .track-row[data-index="22"]';
  await ev(`$('${target}').scrollIntoView({block:'center'})`);
  await wait(360);
  const before=await ev(`({id:$('${target}').dataset.trackId,scroll:$('#trackList').scrollTop,
    top:$('${target}').getBoundingClientRect().top})`);
  await click(target+' .track-name');
  await wait(160);
  assert(before.scroll>0&&await ev(`state.activeView==='player'&&state.tracks[state.current]?.id===${JSON.stringify(before.id)}`),
    'the scrolled library row opens the intended recording');
  await ev('state.libraryRevision++');
  for(const type of ['keyDown','keyUp'])await connection.call('Input.dispatchKeyEvent',
    {type,key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37,modifiers:1});
  await wait(650);
  const after=await ev(`({view:state.activeView,id:document.activeElement.dataset.trackId,
    scroll:$('#trackList').scrollTop,top:document.activeElement.getBoundingClientRect().top,
    ghost:!!$('.motion-artwork,.motion-artwork-muted')})`);
  report.libraryReturn={before,after};
  assert(after.view==='library'&&after.id===before.id&&!after.ghost&&
    Math.abs(after.scroll-before.scroll)<2&&Math.abs(after.top-before.top)<2,
    'Alt+Left restores the same library row, focus and position without a leftover cover');
  report.boundaries.push('Recommendation range uses simulated decoded metadata and the player label renderer, without a live service.');
  report.boundaries.push('Fictional song labels on two WAV calibration tracks. No user library or account.');
};

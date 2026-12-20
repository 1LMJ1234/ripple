'use strict';
// Uses isolated local WAV records for layout and queue behaviour. Live charts
// use the actual provider via the same controls as a desktop click.
module.exports=async({evaluate:ev,assert,capture,wait,report,click,mode})=>{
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
  await click('[data-shelf=hot]');assert(await ev("$('.pick-note').textContent.includes('离线')&&!audio.paused"),'offline handling retains playback');
  await ev("ExperienceTools.setPrivate(true,false)");await wait(410);
  assert(await ev("DailyPicks.inspect().privacy&&$('.pick-note').textContent.includes('仅使用曲库')"),'private session excludes habits');
  await ev("setPlaybackIntent(false);audio.pause();state.tracks=[];state.current=-1;DailyPicks.refresh(true)");await wait(460);
  assert(await ev("!$('.pick-empty').hidden&&!!$('.pick-empty [data-find]')&&$('.source-feature').isConnected"),'no made-up recommendations in empty offline library');
  await capture('empty');
  report.boundaries.push('Fictional song labels on two WAV calibration tracks. No user library or account.');
};

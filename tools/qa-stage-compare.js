'use strict';
module.exports=async({evaluate,assert,capture,wait,report,seek,click,key})=>{
  const ev=evaluate;
  const until=async(expr,limit=7000)=>{
    const start=Date.now();
    while(Date.now()-start<limit){if(await ev(expr))return true;await wait(65);}
    return false;
  };
  const select=async(i,style)=>ev(`(()=>{const n=document.querySelectorAll('.stage-choice')[${i}];n.value='${style}';n.dispatchEvent(new Event('change'));})()`);
  const action=name=>click('[data-stage-action="'+name+'"]');
  await ev('EntryMotion.finished.then(()=>true)');
  await seek(2.1);
  await wait(420);
  await ev(`(async()=>{
    closePanel();ListeningStudio.set('stageStyle','pv');
    setLyrics([{t:0,text:'主歌'},{t:1.5,text:'灯火穿过回声',trans:'The lights return',
      words:[{text:'灯火',startTime:1.5,endTime:2.3},{text:'穿过回声',startTime:2.4,endTime:4}]},
      {t:4.8,text:'还有哪些故事'},{t:7.5,text:'余音'}],'');
    await ListeningDesign.go('immersive');
    window.__comp=()=>[...document.querySelectorAll('.stage-view-frame')].map(n=>n.contentWindow?.StageView?.inspect());
    window.__storage=()=>JSON.parse(localStorage.getItem('ripple-listening-studio-v1'));
    window.__gain=key=>document.querySelector('[data-stage-gain="'+key+'"]');
    window.__change=(key,n)=>{const v=__gain(key);v.value=n;v.dispatchEvent(new Event('input',{bubbles:true}));};
  })()`);
  await key('f','KeyF',70);
  assert(await until('document.querySelector("#quickStageBody") && __comp()[0]?.ready'),'F opens a real stage in the quick preview');
  await capture('stage-quick');
  await ev("window.__baseline=JSON.stringify(__storage().stageTuning);__change('camera',0);__change('light',55)");
  assert(await ev("ListeningStudio.tuningFor().camera===0&&ListeningStudio.tuningFor().light===.55&&ListeningStudio.tuningFor().particles===1&&ListeningStudio.tuningFor().motion===1&&ListeningStudio.stageSnapshot().tuning.camera===1"),'independent draft stays off the projection');
  await action('reset');
  assert(await ev("Object.values(ListeningStudio.tuningFor()).every(v=>v===1)"),'restore resets just this audition');
  await ev("__change('particles',25)");
  const comparison=async()=>{
    assert(await until("!!document.querySelector('#stageLibrary [data-stage-action=comparison]')?.getClientRects().length&&!document.querySelector('#quickSettings').matches(':popover-open')"),'the stage library opens without a second quick panel');
    await wait(360);
    await action('comparison');
  };
  await action('library');
  await comparison();
  assert(await until("document.querySelector('.stage-comparison')&&__comp().every(t=>t?.ready)&&__comp().length>0"),'library replaces quick view cleanly');
  assert(await ev("ListeningStudio.tuningFor().particles===1&&JSON.stringify(__storage().stageTuning)===__baseline"),'unconfirmed draft was discarded');
  await select(0,'folio_still');
  await select(1,'marquee');
  const right="__comp().some(t=>t?.style==='marquee'&&t.ready&&t.index===1)";
  await wait(520);report.first=await ev("({status:__comp(),lines:state.lyrics.length,time:audio.currentTime})");
  assert(await until(right),'the illustrated stage uses the current track and line');
  report.comparison=await ev("({views:__comp(),width:document.querySelector('.stage-view-grid').clientWidth,mode:innerWidth})");
  const compact=report.comparison.width<650;
  assert(await ev(`__comp().length===${compact?1:2}&&__comp().every(t=>t.ready&&t.time===__comp()[0].time)&&document.querySelectorAll('audio').length===1&&[...document.querySelectorAll('.stage-view-frame')].every(n=>!n.contentDocument.querySelector('audio,video')&&!n.contentWindow.ripple)`),'shared tick, isolated pages and one audio path');
  await capture('stage-library');
  await action('side-0');
  assert(await until("__comp().some(t=>t?.style==='folio_still'&&t.ready&&t.time==="+report.comparison.views[0].time+")"),'switch side preserves the instant in a small window');
  if(await ev("document.querySelector('[data-stage-action=hold]').getAttribute('aria-pressed')==='false'"))await action('hold');
  await seek(5.1);
  assert(await until('__comp().every(t=>t?.index===1)'),'pinned frame survives a player seek');
  await action('hold');
  assert(await until('__comp().every(t=>t?.index===2)'),'resume follows the live seek');
  await action('swap');
  assert(await until("document.querySelectorAll('.stage-choice')[1].value==='folio_still'"),'sides and their drafts swap together');
  await action('repeat');
  const at=await ev('audio.currentTime');await wait(260);
  assert(await ev("Math.abs(audio.currentTime-"+at+")<.03&&__comp().every(t=>t.time>4.8&&t.time<7.5)"),'replay is visual only');
  await action('cancel');
  assert(await until("!__comp().length&&ListeningStudio.inspect().prefs.stageStyle==='pv'"),'cancel releases all frame hosts and preserves stage');
  await ev("UiLayout.openDestination('listening:#stageLibrary')");
  await comparison();
  assert(await until("__comp().some(t=>t?.ready)"),'comparison opens from the full library');
  report.feature=[];
  for(const id of ['longtake','arena_live','glass_type','movable_type','darkroom','facade']){
    if(!await ev("StageCatalog.find('"+id+"')!==null"))continue;
    await select(1,id);
    assert(await until(`[...document.querySelectorAll('.stage-view-frame')].some(n=>n.contentWindow.StageView?.inspect()?.style==='${id}'&&n.contentWindow.StageView.inspect().ready&&n.contentDocument.querySelector('.feature-stage:not([hidden])'))`),'real preview for '+id);
    report.feature.push(id);
  }
  await select(1,'marquee');await wait(150);
  await ev("document.querySelector('.stage-comparison .stage-scope input').checked=true;__change('light',60)");
  await action('apply-1');
  assert(await until("!__comp().length&&ListeningStudio.inspect().prefs.stageStyle==='marquee'&&__storage().stageStyle==='pv'&&__storage().songStages[state.tracks[state.current].id].tuning.light===.6"),'song-only applies without editing the main stage preference');
  assert(await ev("!window.__nextErrors?.length"),'no async errors');
};

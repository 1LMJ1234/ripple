'use strict';
module.exports=async({evaluate:ev,assert,report,wait,seek})=>{
  await ev('EntryMotion.finished.then(()=>true)');
  await seek(2.25);await wait(500);
  await ev("ListeningDesign.go('stage').then(()=>true)");
  const list=await ev('StageCatalog.list().map(v=>v.id)');
  const key='ripple-listening-studio-v1';
  const apply=async(id,gain,song)=>ev(`(()=>{
    const ok=ListeningStudio.commitStage('${id}',{motion:${gain},light:.96},${song});
    const stored=JSON.parse(localStorage.getItem('${key}')),trackId=state.tracks[state.current].id;
    const style=ListeningStudio.inspect().prefs.stageStyle;
    const entry=${song}?stored.songStages?.[trackId]:{style:stored.stageStyle,tuning:stored.stageTuning[style]};
    return ok&&style==='${id}'&&entry?.style===style&&entry?.tuning?.motion===${gain}&&ListeningStudio.tuningFor(style).motion===${gain};
  })()`);
  report.roundTrip=[];
  for(const [i,id] of list.entries()){
    const gain=.5+i/100;
    const global=await apply(id,gain,false);
    await wait(145);
    const song=await apply(id,.9,true);
    const restore=await apply(id,gain,false);
    const seen=await ev("document.body.dataset.studioStage");
    report.roundTrip.push({id,seen,global,song,restore});
    assert(global&&song&&restore&&seen===id,'persistent and song-only tuning round trip '+id);
  }
  assert(report.roundTrip.length===55&&new Set(list).size===55,'all choices entered and replaced');
  await ev('ListeningDesign.back();true');await wait(700);
  assert(await ev("!(state.activeView==='player'&&MusicSpace.mode==='stage'&&MusicSpace.view==='single')"),'last stage can exit');
};
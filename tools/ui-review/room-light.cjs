'use strict';
module.exports=async({theme,go,runJS,e,wait,test,snap,report,home,close})=>{
  const frames=report.lighting={};
  async function inspect(id,includeToolbar=true){
    await wait(460);
    const state=await runJS(()=>{
      const d=document.body.dataset;
      const rig=d.singleMode==='stage'?SceneMaterials.stageRig(d.studioStage,StageCatalog.find(d.studioStage).group):SceneMaterials.rig(d.scene);
      const style=el=>['--room-key','--room-bounce','--room-light-x','--room-light-angle','--surface-light','--key-face','--tool-face','--optical-fill','--control-height','background-color'].map(v=>getComputedStyle(el).getPropertyValue(v));
      const buttons=['#duetModes','#mainNavigation','#playerView .transport','#play','#cover','#effectPanel','#playerTuning','#queueDrawer','#performanceStage'];
      const surfaces={};
      for(const sel of buttons){
        const el=document.querySelector(sel);
        if(el)surfaces[sel]=style(el);
      }
      return {rig,mode:d.singleMode,stage:d.studioStage,shell:d.stageShell,surfaces,lighting:d.roomLighting};
    });
    frames[id]=state;
    if(includeToolbar){
      for(const k of ['#duetModes','#mainNavigation','#playerView .transport','#play','#effectPanel','#playerTuning','#queueDrawer']){
        const row=state.surfaces[k];
        if(!row)continue;
        test(k+' primary and reflected sources '+id,row[0]===state.rig.key&&row[1]===state.rig.bounce&&row[3]===state.rig.angle+'deg');
      }
    }
    console.log(id,state.stage,state.shell,state.lighting);
    await snap(id,55);
  }
  await theme('light','liquid');await go('immersive');await inspect('immersive');
  await e("PlayerTuning.open('lyrics',document.querySelector('#duetTuneLyrics'))");await inspect('quick');
  await e('PlayerTuning.close()');await wait(430);await home();await inspect('desk');await close();
  await theme('dark','liquid');await go('stage');await wait(580);
  for(const [id,shell] of [
    ['piano_action','regular'],['tide_reef','regular'],['signal_valley','regular'],['silk_veil','regular'],
    ['lyric_paper','book'],['lyric_book','book'],['bound_book','book'],
    ['giltwood','picture'],['pixelport','picture'],['pv','pv'],['aurora','aurora']
  ]){
    await runJS(v=>ListeningStudio.set('stageStyle',v),id);
    await wait(520);
    await inspect(id);
    test('shell '+id,frames[id].shell===shell&&frames[id].stage===id);
  }
};
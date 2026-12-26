'use strict';
module.exports=async({evaluate:ev,assert,capture,wait,report,seek})=>{
  const ids=['longtake','arena_live','glass_type','movable_type','darkroom','facade'];
  const catalog=await ev('StageCatalog.list().map(v=>v.id)');
  assert(catalog.length===55&&new Set(catalog).size===55&&ids.every(id=>catalog.includes(id)),'all six authored stages registered once');
  await ev('EntryMotion.finished.then(()=>true)');
  await seek(2.25);await wait(600);
  await ev(`(async()=>{
    closePanel();state.lyricTrans=true;await ListeningDesign.go('immersive');await ListeningDesign.go('stage');await new Promise(r=>setTimeout(r,400));
    setLyrics([{t:0,text:'潮汐仍在往复'},{t:1.24,text:'灯火穿过潮湿的夜',trans:'Light through the mist',
      words:[{text:'灯火',startTime:1.24,endTime:2},{text:'穿过潮湿的夜',startTime:2,endTime:4.18}]},
      {t:4.8,text:'如果唱到最后一句'},{t:7.5,text:'等一阵风来'}],'');
    ListeningStudio.lyricsChanged();
  })()`);
  await wait(640);
  for(const id of ids){
    await ev(`ListeningStudio.set('stageStyle','${id}');true`);
    await wait(570);
    const label=await ev(`document.querySelector('#performanceStage>.feature-stage[data-feature="${id}"]')?.getAttribute('aria-label')`);
    assert(label&&label.includes('灯火'),'live lyric and timing '+id+' '+label);
    await capture(id+'-live');
  }
  const checks=await ev(`(()=>{
    const host=document.createElement('div');host.style.cssText='width:512px;height:320px;position:absolute;left:-1200px';document.body.append(host);
    const layer=FeatureStage.create(),lines=[{t:0,text:'潮汐'},{t:2,text:'短句 A & B 一句足够长的歌词，跨过所有转角楼梯与灯光，唱到故事的尽头',trans:'A long translated line with an ending.'},{t:16,text:'重来'}];
    const result=[];
    for(const style of ${JSON.stringify(ids)}){
      const cue={lines,index:1,time:3,revision:1,generation:1,section:'singing',track:{title:'歌名'}};
      const paint=()=>layer.surface.querySelector('canvas').toDataURL();
      const opts={score:{crest:.92,story:{encore:1}},tuning:{light:0},translation:true,quality:0,paused:true};
      layer.render(host,style,cue,opts);const first=paint(),text=layer.surface.getAttribute('aria-label');
      layer.render(host,style,cue,opts);const same=first===paint();
      layer.render(host,style,{...cue,section:'interlude',time:11},opts);
      const rest=layer.surface.getAttribute('aria-label')==='间奏'&&first!==paint();
      layer.render(host,style,{...cue,seek:1,seeking:true,index:0,time:.4},{...opts,reduced:true});
      const moved=layer.surface.getAttribute('aria-label').startsWith('潮汐');
      layer.render(host,style,{...cue,lines:[],section:'instrumental',generation:2},opts);
      result.push({style,same,rest,moved,long:text.includes('尽头')&&text.includes('ending.'),empty:layer.surface.getAttribute('aria-label')==='歌名'});
    }
    layer.destroy();host.remove();return result;
  })()`);
  report.featureStages=checks;
  for(const {style,...checks} of report.featureStages)assert(Object.values(checks).every(Boolean),'paused, low quality, long captions, interlude, reduced seek and pure music '+style);
  await ev(`for(const style of ${JSON.stringify(ids)})ListeningStudio.set('stageStyle',style);true`);
  await wait(750);
  assert(await ev("document.querySelectorAll('#performanceStage>.feature-stage').length===1&&!!document.querySelector('[data-feature=facade]')"),'last rapid choice owns the only layer');
};
'use strict';
// Test the real visualizer canvas before a new frame can conceal a resize.
// A tiny separate probe keeps readbacks off the player's rendering context.
function switchQuality() {
  const probe=document.createElement('canvas');
  probe.width=72;probe.height=40;
  const g=probe.getContext('2d',{willReadFrequently:true});
  function sample(){
    g.globalCompositeOperation='copy';g.drawImage(canvas,0,0,72,40);
    const d=g.getImageData(0,0,72,40).data;
    let lights=0,opaque=0;
    for(let i=0;i<d.length;i+=4){lights+=d[i]+d[i+1]+d[i+2];opaque+=d[i+3];}
    return {mean:Math.round(lights/(3*72*40)),alpha:Math.round(opaque/(72*40)),width:canvas.width};
  }
  const result=[];
  for(const detail of [1,0,1,2]){
    const before=sample();
    applySceneQuality({detail,effects:detail});
    const pending=sample();
    draw(performance.now(),true);
    const after=sample();
    result.push({detail,before,pending,after,target:Math.floor(innerWidth*Math.min(devicePixelRatio,QUALITY_PROFILES[detail].dpr))});
  }
  return result;
}
module.exports=async({evaluate:ev,assert,wait,seek,capture,report})=>{
  await ev(`(async()=>{await EntryMotion.finished;Appearance.set('dark');setQuality('ultra',false);
    await ListeningDesign.go('stage');setPlaybackIntent(false);audio.pause();
    setLyrics([{t:0,text:'一盏灯穿过雨幕'},{t:6.8,text:'潮声越过礁石'}],'');})()`);
  await seek(4.45);
  report.stability={};
  for(const id of ['city_lights','fogged_car','rain_platform','neon_alley']){
    await ev("ListeningStudio.chooseScenicStage('"+id+"')");
    let ready=false;
    for(let i=0;i<180&&!ready;i++){
      await wait(100);
      ready=await ev("NarrativeScenes.frameReady('"+id+"')&&!SceneTransitions.status().snapshot&&!NarrativeScenes.inspect().error");
    }
    assert(ready,id+' ready');
    await wait(500);
    const samples=await ev('('+switchQuality.toString()+')()');
    const blanks=samples.filter(s=>!s.pending.alpha||!s.pending.mean).length;
    report.stability[id]={samples,blanks};
    console.log(id,'blank transitions',blanks,'of',samples.length);
    await wait(380);await capture(id);
    if(id==='fogged_car'){
      for(const [v,n] of [[0,'clear'],[1.5,'dense'],[2,'frost']]){
        await ev("NarrativeScenes.setParam('fog',"+v+");true");
        await wait(260);await capture(n);
      }
    }
    if(id==='rain_platform'||id==='neon_alley'){
      report.stability[id].camera=await ev("NarrativeScenes.settings."+id+".platformView");
    }
  }
  for(const [id,r] of Object.entries(report.stability)){
    assert(r.blanks===0&&r.samples.every(s=>s.after.mean>0&&s.after.width===s.target&&s.before.alpha>0),id+' holds the last frame through all detail changes');
    if(r.camera)assert(r.camera==='arc',id+' opens with a curved path');
  }
};

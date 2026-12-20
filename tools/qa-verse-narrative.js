'use strict';
// Probe the actual stage synchronously. The live player cannot insert a
// different cue between the final stroke and the next line's first frame.
function sample(id) {
  const target=document.createElement('canvas'),ctx=target.getContext('2d');
  target.width=1100;target.height=730;
  const lines=[{t:0,text:'听见雨声'},{t:3,text:'路灯照见星河'},{t:7,text:'晨光'}];
  let now=performance.now();
  function tick(time,reduced=false) {
    const lyrics=NarrativeCore.snapshot(lines,time,'narrative-probe',1);
    NarrativeScenes.render(ctx,id,{
      now:now+=20,width:target.width,height:target.height,lyrics,reduced,
      paused:false,analysed:true,crest:.84,story:{travel:.6,encore:0,lead:1,wake:.4},
      groove:{low:.1,mid:.2,high:.08}
    });
    const q=NarrativeScenes.inspect(),pen=q.handwriting;
    if(q.error||q.active!==id||q.renderer!=='three')throw Error(id+' '+(q.error||q.renderer));
    return {
      count:q.scenicLight?.signs??q.scenicLight?.guides??q.water?.pools,
      blend:q.boardHandoff??q.scenicLight?.cueBlend,
      pen:pen&&{progress:pen.progress,segments:pen.segments,ordered:pen.ordered,authored:pen.authored}
    };
  }
  const fog=id==='fogged_car';
  const mid=fog?tick(.93):null;
  const first=tick(2.91),next=tick(3.02),active=tick(4.54),still=tick(4.54,true);
  return {first,next,active,still,mid,replay:fog?tick(.93):null};
}

module.exports=async({ev,assert,report,wait})=>{
  const result=report.verseNarrative={};
  await ev("setQuality('ultra',false);true");
  for(const id of ['rain_platform','neon_alley','city_lights','fogged_car']){
    await ev(`(async()=>{
      showSceneOnly(false);
      await ListeningStudio.chooseScenicStage('${id}');
      showSceneOnly(true);
      if('${id}'==='fogged_car')await NarrativeHandwriting.load();
    })()`);
    const until=Date.now()+20000;
    let ready=false;
    do {
      await wait(140);
      ready=await ev(`NarrativeScenes.frameReady('${id}')&&!SceneTransitions.status().snapshot
        &&!audio.seeking&&!NarrativeScenes.inspect().error`);
    }while(!ready&&Date.now()<until);
    assert(ready,id+' completed native scene handoff');
    const r=result[id]=await ev(`(${sample})('${id}')`);
    assert(r.first.count>0&&r.active.count>0&&r.still.count===0,id+' anchored particles clear in reduced motion');
    if(id==='fogged_car'){
      const pen=r.mid.pen;
      assert(pen.segments>4&&pen.ordered+pen.authored>=4&&pen.progress>0&&pen.progress<r.first.pen.progress,
        'handwritten or ordered glyph paths advance with the cue');
      assert(r.next.count>=r.first.count,'wet beads survive into the next line');
      assert(Math.abs(pen.progress-r.replay.pen.progress)<.001,'seeking rebuilds the same partial stroke');
    }else{
      const city=id==='city_lights';
      assert(city?r.first.count!==r.next.count&&r.next.count<=288:r.first.count===16&&r.next.count===24,
        id+' recomputes bounded anchors from the next glyphs');
      assert(r.next.blend>=0&&r.next.blend<.15&&r.active.blend>.99,id+' blends old and new masks at the cue boundary');
    }
  }
};

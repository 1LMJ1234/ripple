'use strict';
// Probe the actual stage synchronously. The live player cannot insert a
// different cue between the final stroke and the next line's first frame.
function sample(id) {
  const target=document.createElement('canvas'),ctx=target.getContext('2d');
  target.width=1100;target.height=730;
  const lines=[
    {t:0,text:'听见雨声',trans:'Raindrops'},{t:3,text:'路灯照见星河',trans:'Starlight'},
    {t:7,text:'光'},{t:7.32,text:'晨光'}
  ];
  let now=performance.now();
  function tick(time,reduced=false,paused=false) {
    const lyrics=NarrativeCore.snapshot(lines,time,'narrative-probe',1);
    NarrativeScenes.render(ctx,id,{
      now:now+=20,width:target.width,height:target.height,lyrics,reduced,
      paused,analysed:true,crest:.84,story:{travel:.6,encore:0,lead:1,wake:.4},
      groove:{low:.1,mid:.2,high:.08}
    });
    const q=NarrativeScenes.inspect(),pen=q.handwriting;
    if(q.error||q.active!==id||q.renderer!=='three')throw Error(id+' '+(q.error||q.renderer));
    return {
      count:q.scenicLight?.signs??q.scenicLight?.guides??q.water?.pools,
      blend:q.boardHandoff??q.scenicLight?.cueBlend,
      subtitle:document.querySelector('.narrative-cue-outgoing')?.style.opacity,
      pen:pen&&{progress:pen.progress,segments:pen.segments,ordered:pen.ordered,authored:pen.authored}
    };
  }
  const fog=id==='fogged_car';
  const mid=fog?tick(.93):null;
  const first=tick(2.91),next=tick(3.02),paused=tick(3.02,false,true),resumed=tick(3.02);
  const later=tick(3.12),active=tick(4.54),still=tick(4.54,true);
  const result={first,next,paused,resumed,later,active,still,mid};
  if(fog){
    result.replay=tick(.93);
    const prefs=NarrativeScenes.settings[id],writing=prefs.fogWriting;
    const paint=NarrativeHandwriting.paint;
    try{
      prefs.fogWriting='breathe';
      result.short=tick(7.318);
      // Inspect the actual outgoing stroke passed to the painter, before
      // opacity falloff. A fixed 380 ms delay would erase the entire line.
      NarrativeHandwriting.paint=(context,frame,...args)=>{
        if(!result.outgoing)result.outgoing={complete:frame.complete,total:frame.segments.length};
        paint(context,frame,...args);
      };
      tick(7.33);
    }finally{
      prefs.fogWriting=writing;
      NarrativeHandwriting.paint=paint;
    }
  }
  return result;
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
      assert(+r.next.subtitle>0&&r.paused.subtitle===r.next.subtitle&&r.resumed.subtitle===r.next.subtitle,
        'translation keeps its exact handoff on pause and resume');
      assert(r.short.pen.progress===1&&r.outgoing?.total===r.short.pen.segments&&r.outgoing.complete===r.outgoing.total,
        'a short breathed line keeps all finished strokes on the glass');
    }else{
      const city=id==='city_lights';
      assert(city?r.first.count!==r.next.count&&r.next.count<=288:r.first.count===16&&r.next.count===24,
        id+' recomputes bounded anchors from the next glyphs');
      assert(r.next.blend>=0&&r.next.blend<.15&&r.active.blend>.99,id+' blends old and new masks at the cue boundary');
      assert(r.paused.blend===r.next.blend&&r.resumed.blend===r.next.blend&&r.later.blend>r.resumed.blend,
        id+' keeps the cue blend at paused media time and advances on resume');
    }
  }
};

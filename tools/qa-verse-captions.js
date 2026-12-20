'use strict';
// Same forced word and playhead as in the recital proofs. Keep the live
// audio playing but hold only the lyric sample and the material score.
module.exports=async({ev,assert,report,capture,wait})=>{
  const ids=await ev(`(()=>{
    showSceneOnly(false);
    state.autoHide=false;
    const lines=[{t:0,text:'海风越过远山',trans:'Across the hills',words:[
      {text:'海',startTime:0,endTime:.43},{text:'风',startTime:.49,endTime:.9},
      {text:'越',startTime:1.24,endTime:1.69},{text:'过',startTime:1.69,endTime:3.2},
      {text:'远',startTime:3.2,endTime:3.64},{text:'山',startTime:3.64,endTime:4.4}]},
      {t:85,text:'暮色落在指尖'}];
    setLyrics(lines);state.lyricTrans=true;state.lyricIndex=-2;updateLyricsDisplay(2.56,0);
    const native=ListeningStudio.frame,draw=SceneVerse.frame,active=window.__verse={time:2.56,k:.9,quiet:false};
    ListeningStudio.frame=()=>native({time:active.time,index:0});
    SceneVerse.frame=(node,spans,id,cue,next,t,rev,score,q)=>draw(node,spans,id,cue,next,t,rev,
      {crest:active.k,story:{lead:active.k,wake:active.k*.8},groove:{low:.13,mid:.24,high:.36}},q||active.quiet);
    active.read=(time,k=active.k,quiet=false)=>{
      Object.assign(active,{time,k,quiet});ListeningStudio.frame();
      const c=document.querySelector('.verse-particles'),m=document.querySelector('#focusLyricMain');
      const s=c?.getBoundingClientRect(),b=m.getBoundingClientRect();
      const v=SceneVerse.inspect();
      return {...v,shift:s?[s.left-parseFloat(c.style.marginLeft)-b.left,s.top-parseFloat(c.style.marginTop)-b.top]:null,
        width:b.width,wrap:m.scrollWidth<=m.clientWidth+3,shown:getComputedStyle(m.parentNode).visibility,
        ink:[...m.querySelectorAll('.lyric-unit')].map(x=>getComputedStyle(x).transform).join('/'),
        hidden:!c||c.hidden,playing:!audio.paused};
    };
    return Object.keys(SceneVerseScore.profiles);
  })()`);
  const result=report.verseCaptions={};
  for(const id of ids){
    await ev(`(()=>{const item=SceneRegistry.byId.get('${id}');applyTheme(item.theme,false);
      setScene(item.id,false,false);setAtmosphere(item.atmosphere,false,false);
      __verse.read(2.56,.9);requestVisualPreview();return true})()`);
    await wait(690);
    const limit=Date.now()+11000;
    while(await ev('SceneTransitions.status().snapshot')&&Date.now()<limit)await wait(95);
    const data=await ev(`(()=>{
      const q=__verse.read,rest=q(1.03,0),a=q(2.56,0),back=q(0,.9),b=q(2.56,.9);
      return {rest:rest.voice,verse:a.seeds,rewind:back.seeds,changed:a.ink!==b.ink,...b};
    })()`);
    result[id]=data;
    console.log(id,data.seeds,data.shift,data.voice,data.rewind,data.wrap);
    assert(data.id===id&&data.timed&&data.playing&&data.voice>.6&&data.rest===0&&data.rewind===0,'word timing, rests and seek in '+id);
    assert(data.active&&data.seeds>0&&data.changed&&data.shown==='visible'&&data.shift.every(x=>Math.abs(x)<2)&&data.wrap,'aligned, voiced particles and distinct refrain motion in '+id);
    await capture('verse-'+id);
    const stop=await ev(`(()=>{const q=__verse.read;const a=q(2.56,.9,true);q(2.56,.9);return a.hidden&&!a.active})()`);
    assert(stop,'reduced motion removes live surface in '+id);
  }
  assert(new Set(Object.values(result).map(x=>x.ink)).size===18&&new Set(Object.values(result).map(x=>x.particle)).size===18,'18 different glyph and particle choreographies');
};

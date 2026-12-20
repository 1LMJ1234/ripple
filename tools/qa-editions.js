'use strict';
module.exports=async({evaluate:ev,assert,wait,seek,capture,report})=>{
  const song=require('../src/assets/audio/tidal-notes.json');
  await ev(`(async()=>{
    await EntryMotion.finished; Appearance.set('dark');applyMaterial('liquid');
    await SourceBrowser.original();await ListeningDesign.go('immersive');
    setScene('singularity');audio.loop=true;setPlaybackIntent(true);await playAudio();
  })()`);
  async function waitForScene(id){
    const start=Date.now();
    while(Date.now()-start<12000){
      const {active,error}=await ev("(({active,error})=>({active,error}))(SceneCinema.inspect())");
      if(error)throw Error(id+' shader: '+error);
      if(active===id)return;
      await wait(90);
    }
    throw Error(id+' first frame timed out');
  }
  await waitForScene('singularity');
  await seek(18);
  await wait(530);
  report.impact=await ev(`(async()=>{
    const times=[],gaps=[];
    let last=performance.now(),end=last+4800,age=2;
    while(last<end){
      await new Promise(r=>requestAnimationFrame(r));
      const now=performance.now(),g=ScenePulse.value.gravity;
      gaps.push(now-last);
      if(g[1]&&g[0]<age)times.push([+audio.currentTime.toFixed(3),+g[1].toFixed(2)]);
      age=g[1]?g[0]:2;last=now;
    }
    gaps.sort((a,b)=>a-b);
    return {times,view:state.activeView,selected:state.scene,enabled:ListeningStudio.sceneAllowed(),intensity:state.intensity,gl:SceneCinema.inspect(),frames:gaps.length,p95:gaps[Math.floor(.95*gaps.length)],scene:SceneCinema.inspect().active,error:SceneCinema.inspect().error};
  })()`);
  await capture('gravity');
  assert(report.impact.scene==='singularity'&&!report.impact.error&&report.impact.frames>25,'lens paints while playing');
  assert(report.impact.times.length>0&&report.impact.times.every(([t,s],i,a)=>s>0&&(!i||t-a[i-1][0]>.2)),'real audio produces discrete waves');
  await ev("applyMaterial('frosted');setScene('argent');true");
  await waitForScene('argent');await wait(1020);await capture('silver');
  assert(await ev("SceneCinema.inspect().active==='argent'&&!SceneCinema.inspect().error"),'silver field paints');
  await ev("setPlaybackIntent(false);audio.pause();ListeningDesign.go('stage')");
  const lines=song.map(({text},i)=>({text,t:.12+i*.76}));
  report.editions={};
  for(const id of ['folio_contact','folio_arcade','folio_cut']){
    await ev("ListeningStudio.chooseScenicStage('"+id+"')");
    await wait(460);
    const frames=[];
    for(const i of [5,2]){
      await seek(lines[i].t+.42);
      await ev("setLyrics("+JSON.stringify(lines)+",'');requestVisualPreview();true");
      await wait(390);
      const f=await ev(`(()=>{
        const body=document.querySelector('.folio-stage[data-layout="${id}"]:not([hidden]) .folio-lines');
        const a=body?.querySelector('[data-role=current] .folio-line'),r=a?.getBoundingClientRect();
        return {text:a?.textContent,shown:r&&r.left>=0&&r.top>=0&&r.bottom<=innerHeight&&r.right<=innerWidth+1&&r.width>0,
          art:body?.querySelector('.folio-sleeve img')?.naturalWidth,
          lines:body?.querySelectorAll('.folio-flourish path').length,progress:body?.style.getPropertyValue('--line-travel')};
      })()`);
      frames.push(f);console.log(id,JSON.stringify(f));
      if(i===5)await capture(id);
      assert(f.shown&&f.text===lines[i].text,id+' lyric visible at '+i);
      assert(id==='folio_contact'?f.art>0:id==='folio_arcade'?f.lines===7:+f.progress>0&&+f.progress<1,id+' composition follows seek '+i);
    }
    report.editions[id]=frames;
  }
};

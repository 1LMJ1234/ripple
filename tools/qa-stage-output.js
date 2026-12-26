'use strict';
module.exports=async({evaluate:ev,assert,capture,wait,report,seek,click})=>{
  const read=()=>ev(`(()=>{const s=StageOutput.inspect(),t=ListeningStudio.stageTick();return {active:s.active,health:s.health,time:t.time,generation:t.generation,seek:t.seek,playing:!audio.paused,at:t.at,paused:t.paused,token:s.token,view:state.activeView,rate:t.rate}})()`);
  const until=async(fn,ms=5500)=>{const start=Date.now();let s;do{s=await read();if(fn(s))return s;await wait(65);}while(Date.now()-start<ms);throw Error('Output timed out '+JSON.stringify(s));};
  await ev('EntryMotion.finished.then(()=>true)');
  await ev(`(async()=>{await SourceBrowser.original();setPlaybackIntent(true);await playAudio();ListeningStudio.set('stageStyle','glass_type');await StageOutput.open()})()`);
  await wait(700);
  assert(await ev(`StageOutput.inspect().targets.some(d=>d.current)&&$('#projectionView iframe').contentWindow.StageView.inspect().ready`),'physical displays enumerated and silent preview ready');
  await ev(`$('#projectionScreen').value='preview';$('#projectionScreen').onchange();true`);
  await capture('output');
  await click('#projectionStart');
  const opened=await until(s=>s.active&&s.health?.ready&&s.health.style==='glass_type');
  assert(opened.health.audio===0&&opened.playing&&!opened.health.error,'independent projection has no audio or video sources');
  await ev("ListeningStudio.previewTuning({light:0});switchView('library');true");
  assert(await ev('ListeningStudio.stageSnapshot().tuning.light!==0'),'uncommitted preview tuning is not sent to projection');
  await ev('ListeningStudio.previewTuning(null);true');
  const offsets=[],frames=[];let last=-1,frame95=0;
  for(let i=0;i<40;i++){
    const s=await read(),v=s.health;
    if(v.seq!==last&&s.at-v.at<420&&v.generation===s.generation&&!s.paused){
      offsets.push(Math.abs(1000*(s.time-v.time)-(s.at-v.at)*s.rate));
      frames.push(v.interval);frame95=v.frame95;last=v.seq;
    }
    await wait(82);
  }
  const percentile=a=>a.sort((a,b)=>a-b)[Math.max(0,Math.ceil(a.length*.95)-1)];
  report.preview={samples:offsets.length,p95:percentile(offsets),sampledFrame95:percentile(frames),frame95,size:[opened.health.width,opened.health.height]};
  assert(offsets.length>=6&&report.preview.p95<80&&(await read()).view==='library','window preview stays within 80 ms on the library page');
  const start=Date.now();await ev("audio.currentTime=23;true");
  const jumped=await until(s=>s.health.time>=22.97&&Math.abs(s.time-s.health.time)<.35&&s.seek===s.health.seek);
  report.preview.seekPollMs=Date.now()-start;
  assert(report.preview.seekPollMs<=300,'seek settles in 300 ms');
  await ev("setPlaybackIntent(false);audio.pause();true");await wait(410);
  const one=await read();await wait(350);
  const two=await read();assert(!two.playing&&Math.abs(one.health.time-two.health.time)<.025,'pause holds the other wall clock');
  await ev("ListeningStudio.set('stageStyle','longtake');setPlaybackIntent(true);playAudio()");
  await until(s=>s.health?.style==='longtake'&&s.health.ready&&s.playing);
  await ev('StageOutput.stop()');const done=await until(s=>!s.active);
  assert(done.playing&&done.generation===jumped.generation,'closing projection preserves main transport');
};
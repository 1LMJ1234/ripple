'use strict';
module.exports=async({evaluate:ev,assert,capture,wait,report,click,key})=>{
  await ev(`(async()=>{await EntryMotion.finished;await SourceBrowser.original();setPlaybackIntent(true);await playAudio();SoundLab.chooseDevice('headphones',true);SoundLab.chooseRoom('natural');SoundLab.flush();await SoundLab.open({page:'blind'})})()`);
  const read=()=>ev(`(()=>({prefs:SoundLab.inspect().prefs,store:localStorage.getItem('ripple-sound-lab'),time:audio.currentTime,paused:audio.paused,track:state.current,tracks:state.tracks.length,eq:state.eqGains,volume:state.volume,loop:ListeningTools.status(),room:SoundLab.inspect().graph.room,active:BlindListening.active(),note:$('#blindNote').textContent}))()`);
  const stable=s=>JSON.stringify([s.prefs,s.store,s.track,s.tracks,s.eq,s.volume,s.loop]);
  async function ready(){
    for(let i=0;i<100;i++){
      if(await ev("!$('#blindTrial').hidden"))return;
      await wait(100);
    }
    throw Error((await read()).note);
  }
  const initial=await read();await capture('setup');
  await ev("$('#blindSource').value='sample';$('#blindSource').onchange();true");
  await click('#blindStartButton');await ready();await wait(400);
  const a=await read();assert(a.paused&&a.active&&stable(a)===stable(initial),'original media is paused without changing the selection, EQ or history');
  assert(a.note.includes('已估算匹配'),'same-excerpt loudness estimation on the reference');
  await click('[data-blind="1"]');const b=await read();
  assert(a.room!==b.room&&stable(a)===stable(b),'A and B change the graph without changing saved preferences');
  await capture('trial');await click('[data-blind=dry]');
  assert(await ev('!SoundLab.visual().active'),'reference bypasses space');
  await click('#blindReplay');await click('[data-vote="-1"]');
  assert(await ev("$('#blindSave').hidden&&$('#blindAnswer').textContent.includes('没有')"),'no preference is a valid choice');
  await click('#blindExit');await wait(350);
  const after=await read();assert(!after.paused&&!after.active&&stable(after)===stable(initial),'cancel restores original playback and saved state');
  await click('#blindOpen');
  await ev("$('#blindOne').value='cinema';$('#blindTwo').value='stage';true");await click('#blindStartButton');await ready();
  await click('#blindA');const chosen=(await read()).room;await click('[data-vote="0"]');await click('#blindSave');await wait(240);
  const final=await read();assert(!final.paused&&final.room===chosen&&final.prefs.device==='headphones','reveal and save applies the voted room to this device only');
  await click('#blindOpen');await click('#blindStartButton');await ready();
  await ev("navigator.mediaDevices.dispatchEvent(new Event('devicechange'));true");await wait(320);
  const last=await read();assert(!last.active&&!last.paused&&stable(last)===stable(final),'device interrupt restores and resumes safely');
  await ev("ListeningTools.setSegment(3,8,state.tracks[state.current].id);true");await wait(280);
  const loop=await read();
  await click('#blindOpen');
  assert(await ev("$('#blindSource').value==='segment'&&Number($('#blindStart').value)===3&&Number($('#blindLength').value)===5"),'existing loop offered with both endpoints');
  await click('#blindStartButton');await ready();await key('Tab','Tab',9);
  assert(await ev("$('#blindListening').contains(document.activeElement)"),'Tab stays in the topmost dialog');
  await key('Escape','Escape',27);await wait(300);
  assert(await ev("!$('#blindListening').open&&SoundLab.inspect().opened"),'Esc closes only the audition');
  const keep=await read();
  assert(keep.loop.enabled&&keep.loop.a===loop.loop.a&&keep.loop.b===loop.loop.b&&!keep.paused,'restores pre-existing segment');
  await click('#blindOpen');await click('#blindStartButton');await ready();
  const target=await ev("(()=>{const i=state.tracks.findIndex((item,k)=>k!==state.current);if(i>=0)selectTrack(i,false,{deferEnrichment:true});return i;})()");
  await wait(420);const changed=await read();
  assert(target>=0&&changed.track===target&&changed.paused&&!changed.active,'a new track selection cancels the audition without reviving the held song');
  report.compare={a:a.room,b:b.room,reference:a.note,chosen,current:b.time,after:after.time};
};
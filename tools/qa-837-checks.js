'use strict';
exports.run=async({evaluate,click,capture,assert,wait,report})=>{
 await evaluate('CreativeStudio.close();SoundLab.close();closePanel();MusicSpace.setView("single");MusicSpace.setMode("standard");state.queueTab="upnext";state.queueQuery="";replacePlayQueue(state.tracks.slice(1,5).map(t=>t.id));queueEdits.reset(state.playQueue);openPlayQueue();');await wait(350);
 const before=await evaluate('({ids:[...state.playQueue],current:state.current,paused:audio.paused})');
 assert(before.ids.length>=2,'Queue edit fixture has multiple tracks');
 await evaluate('moveQueueItem(state.playQueue[0],1);');
 await click('#queueUndo');assert(await evaluate(`JSON.stringify(state.playQueue)===${JSON.stringify(JSON.stringify(before.ids))}`),'Undo restores exact reordered queue');
 await click('#queueRedo');assert(await evaluate('state.playQueue[0]!=='+JSON.stringify(before.ids[0])),'Redo reapplies order');
 await click('.queue-row-remove');await click('#queueClear');await click('#queueUndo');
 assert(await evaluate('state.playQueue.length')===before.ids.length-1,'Undo clear restores remaining queue');
 await click('#queueUndo');assert(await evaluate('state.playQueue.length')===before.ids.length,'Undo removal restores removed track');
 assert(await evaluate('state.current')===before.current&&await evaluate('audio.paused')===before.paused,'Queue recovery leaves current playback unchanged');
 await evaluate('filterPlayQueue("no such fixture");');await click('#queueRedo');assert(await evaluate('state.playQueue.length')===before.ids.length-1,'Filtered queue recovery changes complete queue');
 await evaluate('filterPlayQueue("");');
 for(const theme of ['light','dark']){
  await evaluate(`Appearance.set(${JSON.stringify(theme)});`);await capture('837-queue-'+theme);
  assert(await evaluate('(()=>{const list=document.querySelector("#queueList").getBoundingClientRect(),actions=document.querySelector("#queueEditActions").getBoundingClientRect(),footer=document.querySelector("#queueDrawer footer").getBoundingClientRect();return actions.bottom<=list.top&&list.bottom<=footer.top+1&&footer.bottom<=innerHeight&&list.height>60;})()'),'Queue controls and list fit '+theme);
  if(theme==='light') assert(await evaluate('getComputedStyle(document.querySelector(".queue-tabs")).backgroundColor===getComputedStyle(document.querySelector(".queue-search")).backgroundColor'),'Warm queue tabs use the shared light surface');
 }
 await click('#queueTabHistory');assert(await evaluate('document.querySelector("#queueEditActions").hidden'),'History tab hides irrelevant edit actions');await click('#queueTabUpNext');
 await evaluate('dequeueNextTrackIndex();');assert(await evaluate('document.querySelector("#queueUndo").disabled&&document.querySelector("#queueRedo").disabled'),'Playback consumption resets stale queue recovery');
 await evaluate('replacePlayQueue(state.tracks.slice(1,4).map(t=>t.id));selectTrack(state.current,false);renderPlayQueue();');assert(await evaluate('queueEdits.inspect().undo===0'),'Track selection resets previous session edits');
 await evaluate('closePlayQueue();');report.queue837={recovery:true,playbackPreserved:true};
};
exports.restart=async({evaluate,assert})=>{
 assert(await evaluate('queueEdits.inspect().undo===0&&queueEdits.inspect().redo===0'),'Restart begins with no stale queue edit history');
};

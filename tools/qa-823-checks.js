'use strict';
module.exports=async({evaluate,call,click,capture,assert,wait,report})=>{
  // The real importer schedules local enrichment at an idle deadline (3.5 s).
  // Let it finish before replacing its result with presentation-only fixtures.
  await wait(3700);
  await evaluate('ListeningStudio.closeMenu();audio.pause();setPlaybackIntent(false);setFocusHidden(false);state.autoHide=false;ListeningStudio.set("fontSize",120);ListeningStudio.set("alignment","layout");ListeningStudio.set("cameraStrength",.65);await ListeningDesign.go("lyrics");setLyrics(Array.from({length:40},(_,i)=>({t:i*2,text:"Listen to the light · 让旋律穿过留白 "+i,trans:"光从文字之间轻轻流过 "+i})),"");MusicSpace.seek(4.4);');
  report.reading823=[];
  for(const theme of ['light','dark'])for(const style of ['parallel','folio','cascade']){
    await evaluate(`Appearance.set('${theme}');MusicSpace.setStyle('${style}');ListeningStudio.resume();ListeningStudio.frame();`);await wait(520);
    const info=await evaluate('(()=>{const body=document.querySelector("#lyricStageBody"),n=document.querySelector("#lyricLines .active"),r=n.getBoundingClientRect(),b=body.getBoundingClientRect(),text=n.querySelector(".studio-line"),t=n.querySelector(".lyric-trans");return{style:MusicSpace.inspect().style,scrollable:body.scrollHeight>body.clientHeight,left:r.left,right:r.right,bodyLeft:b.left,bodyRight:b.right,text:text.textContent,translation:t?.textContent,columns:getComputedStyle(n).gridTemplateColumns,number:n.dataset.lineNumber,horizontal:body.scrollWidth<=body.clientWidth+1}})()');
    assert(info.style===style&&info.scrollable&&info.horizontal&&info.text.includes('Listen')&&info.translation&&info.number==='03','New reading layout retains original, translation, line identity and native scroll '+theme+' '+style,info);
    report.reading823.push({theme,...info});await capture('823-reading-'+theme+'-'+style);
  }
  await evaluate('ListeningStudio.openMenu("歌词排版");');await click('.studio-option');
  assert(await evaluate('document.querySelectorAll("#studioMenu .studio-option").length===11&&document.querySelectorAll(".reading-layout-preview").length===11'),'Reader offers eleven independent typography layouts with previews');await capture('823-layout-menu');await evaluate('ListeningStudio.closeMenu();');
  await evaluate('ListeningStudio.set("appearanceScope","mode");ListeningStudio.set("appearance",{...ListeningStudio.inspect().prefs.appearance,lyrics:"characters"});MusicSpace.seek(.05);ListeningStudio.frame();window.__partial823=document.querySelector("#lyricLines .active .studio-line");MusicSpace.seek(4.4);ListeningStudio.frame();');
  assert(await evaluate('!window.__partial823.querySelector(".lyric-unit")&&window.__partial823.textContent===state.lyrics[0].text'),'Seeking away from an entering lyric restores the complete inactive reading line');
  await evaluate('ListeningStudio.set("appearance",{...ListeningStudio.inspect().prefs.appearance,lyrics:"normal"});');
  for(const theme of ['light','dark'])for(const style of ['panorama','constellation']){
    await evaluate(`Appearance.set('${theme}');await ListeningDesign.go('stage');ListeningStudio.set('stageStyle','${style}');ListeningStudio.set('cameraPace',1.1);MusicSpace.seek(3.999);RoomExperience.stageFrame();window.__camera823=ListeningStudio.inspect().camera;window.__node823=document.querySelector('.camera-line[data-line="2"]');MusicSpace.seek(4.001);RoomExperience.stageFrame();`);
    const info=await evaluate('({before:window.__camera823,after:ListeningStudio.inspect().camera,retained:window.__node823===document.querySelector(".camera-line[data-line=\\"2\\"]"),text:document.querySelector("#performanceLine").textContent})');
    assert(info.retained&&info.after.nodes<=5&&Math.hypot(info.before.x-info.after.x,info.before.y-info.after.y)<7,'New spatial stage keeps persistent nodes through the lyric boundary '+theme+' '+style,info);
    await evaluate('MusicSpace.seek(4.9);RoomExperience.stageFrame();window.__pose823=document.querySelector("#cameraWorld").style.transform;MusicSpace.seek(.2);RoomExperience.stageFrame();MusicSpace.seek(4.9);RoomExperience.stageFrame();');
    assert(await evaluate('window.__pose823===document.querySelector("#cameraWorld").style.transform'),'New camera seeking reproduces identical pose '+style);
    await capture('823-stage-'+theme+'-'+style);
  }
  report.cameraPerformance823=[];
  for(const style of ['panorama','constellation']){
    await evaluate(`ListeningStudio.set('stageStyle','${style}');MusicSpace.seek(.5);RoomExperience.stageFrame();setFrameRateLimit(60);setPlaybackIntent(true);playAudio();`);
    const sample=await evaluate('(async()=>{const calls=[],poses=[],original=RoomExperience.stageFrame;RoomExperience.stageFrame=function(...a){const result=original(...a);calls.push(performance.now());const p=ListeningStudio.inspect().camera;poses.push({x:p.x,y:p.y,index:p.index,nodes:p.nodes});return result;};try{await new Promise(r=>setTimeout(r,2200));}finally{RoomExperience.stageFrame=original;}const intervals=calls.slice(1).map((t,i)=>t-calls[i]).sort((a,b)=>a-b);return{count:calls.length,p95:intervals[Math.floor(intervals.length*.95)],indices:[...new Set(poses.map(p=>p.index))],nodes:Math.max(...poses.map(p=>p.nodes)),jump:Math.max(...poses.slice(1).map((p,i)=>Math.hypot(p.x-poses[i].x,p.y-poses[i].y)))}})()');
    assert(sample.count>=80&&sample.p95<40&&sample.indices.length>=2&&sample.nodes<=5&&sample.jump<report.conditions[0]*.3,'Real playback keeps the new spatial camera continuous at its frame budget '+style,sample);report.cameraPerformance823.push({style,...sample});await evaluate('audio.pause();setPlaybackIntent(false);');
  }
  await evaluate('ListeningStudio.set("stageStyle","kinetic");ListeningStudio.set("cameraPace",.65);await ListeningDesign.go("collage");window.__tracks823=state.tracks;window.__current823=state.current;window.__queue823=[...state.playQueue];state.tracks=Array.from({length:5000},(_,i)=>({...window.__tracks823[0],id:"find-"+i,title:i%100===0?"Moonlit 夜曲 "+i:"Archive "+i,artist:i%100===0?"林间":"声音",album:"月光唱片"}));state.current=0;replacePlayQueue(state.tracks.slice(1).map(t=>t.id));MusicSpace.refresh();MusicSpace.focusCurrent(true);window.__queueBefore823=JSON.stringify(state.playQueue);window.__wallHome823=MusicSpace.inspect().camera;document.activeElement?.blur();');
  // Type with native Chromium input; filtering must never become a transport shortcut.
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'M',code:'KeyM',text:'M'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'M',code:'KeyM'});
  await call('Input.insertText',{text:'oonlit 林间'});await wait(260);
  let result=await evaluate('({query:MusicSpace.inspect().query,entries:MusicSpace.inspect().entries,total:MusicSpace.inspect().unfilteredCount,nodes:MusicSpace.inspect().nodes,untouched:window.__queueBefore823===JSON.stringify(state.playQueue),focus:document.activeElement.id})');
  assert(result.entries===50&&result.total===5000&&result.nodes<=100&&result.untouched&&result.focus==='collageSearch','Direct typing filters 5000 entries without mutating playback queue',result);
  assert(await evaluate('(()=>{const v=document.querySelector("#collageViewport"),c=MusicSpace.inspect().camera,rs=[...document.querySelectorAll(".queue-poster")].map(n=>n._wallRect);for(let y=15;y<v.clientHeight;y+=53)for(let x=15;x<v.clientWidth;x+=53)if(!rs.some(r=>x-c.x>=r.x&&x-c.x<=r.x+r.width&&y-c.y>=r.y&&y-c.y<=r.y+r.height))return false;return true;})()'),'Filtered queue fills the viewport including incomplete-row seams');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter'});await wait(160);
  assert(await evaluate('document.activeElement.matches(".queue-poster")&&document.querySelectorAll(".queue-poster.expanded").length===1'),'Enter hands search focus to exactly one selected physical poster');await capture('823-filtered-wall');
  assert(await evaluate('(()=>{const n=document.querySelector(".queue-poster.expanded"),r=n.getBoundingClientRect();return [...n.querySelectorAll("h3,.poster-details button:not([hidden])")].every(e=>{const q=e.getBoundingClientRect();return q.left>=r.left-1&&q.right<=r.right+1&&q.top>=r.top-1&&q.bottom<=r.bottom+1;});})()'),'Expanded title and play/lyrics buttons remain inside their cover');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});
  assert(await evaluate('MusicSpace.inspect().query===""&&MusicSpace.inspect().entries===5000&&JSON.stringify(MusicSpace.inspect().camera)===JSON.stringify(window.__wallHome823)&&window.__queueBefore823===JSON.stringify(state.playQueue)'),'Escape restores original wall position and unchanged queue');
  await click('#collageSearch');await evaluate('window.__search823=document.querySelector("#collageSearch");window.__search823.dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true}));window.__search823.value="夜";window.__search823.dispatchEvent(new Event("input",{bubbles:true}));');await wait(180);
  assert(await evaluate('MusicSpace.inspect().query===""'),'IME composition holds the previously committed wall');
  await evaluate('window.__search823.value="夜曲";window.__search823.dispatchEvent(new CompositionEvent("compositionend",{bubbles:true}));');await wait(180);
  assert(await evaluate('MusicSpace.inspect().query==="夜曲"&&MusicSpace.inspect().entries===50'),'IME commit applies the completed Chinese query');
  await evaluate('MusicSpace.filter("not-a-matching-song");');
  assert(await evaluate('MusicSpace.inspect().entries===0&&MusicSpace.inspect().nodes===0&&!document.querySelector("#collageEmpty").hidden'),'No-result search has an actionable empty state and no orphaned posters');
  await click('#collageClearSearch');assert(await evaluate('MusicSpace.inspect().entries===5000&&MusicSpace.inspect().query===""'),'Clear control restores all entries');
  const mutations=await evaluate('(async()=>{let writes=0;const observer=new MutationObserver(items=>{writes+=items.filter(i=>i.target!==document.querySelector("#collageWorld")).length;});observer.observe(document.querySelector("#collageWorld"),{subtree:true,attributes:true,childList:true,characterData:true});for(let i=0;i<5;i++)MusicSpace.refresh();await Promise.resolve();observer.disconnect();return writes;})()');
  assert(mutations===0,'Unchanged visible posters produce zero metadata or geometry DOM mutations across repeated refreshes',{mutations});
  await evaluate('MusicSpace.filter("Archive 1299");document.querySelector("#collageOutcome").value="stay";document.querySelector("#collageOutcome").dispatchEvent(new Event("change",{bubbles:true}));');
  await click('.queue-poster');await click('.queue-poster.expanded [data-poster-play]');await wait(240);
  assert(await evaluate('state.tracks[state.current].id==="find-1299"&&MusicSpace.inspect().view==="collage"&&MusicSpace.inspect().query==="Archive 1299"'),'Filtered poster plays its real track index and retains the filtered wall');
  await evaluate('audio.pause();setPlaybackIntent(false);MusicSpace.filter("");');
  await evaluate('state.tracks=window.__tracks823;state.current=window.__current823;replacePlayQueue(window.__queue823);MusicSpace.refresh();MusicSpace.focusCurrent(true);await ListeningDesign.go("lyrics");MusicSpace.setStyle("reading");ListeningStudio.set("fontSize",120);');
};

'use strict';
module.exports=async({evaluate,call,click,capture,assert,wait,report})=>{
 const key=async(key,code,vk)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:vk});await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk});await wait(160);};
 await evaluate('state.autoHide=false;state.comfortMotion=false;switchView("player",{transition:false});selectTrack(0,false,{deferEnrichment:true});setPlaybackIntent(false);audio.pause();setLyrics([{t:0,text:"一张唱片，一段慢下来的时间"},{t:2,text:"让每一句歌词都有自己的位置"},{t:5,text:"风从唱片架之间经过"}],"");MusicSpace.seek(3);');
 await evaluate('ListeningDesign.go("collage")');
 const wall=await evaluate('(()=>{const r=document.querySelector("#collageViewport").getBoundingClientRect();return{x:r.x,right:r.right,y:r.y,bottom:r.bottom,sidebar:getComputedStyle(document.querySelector(".sidebar")).pointerEvents}})()');
 assert(wall.x>=0&&wall.right<=report.conditions[0]+1&&wall.bottom<report.conditions[1]-65&&wall.y>60&&wall.sidebar==='none','Collage stays between the tool row and transport',wall);
 assert(await evaluate('getComputedStyle(document.querySelector("#focusLyric")).display==="none"'),'Full-window wall has no leftover immersive lyric overlay');
 const point=await evaluate('(()=>{const e=document.querySelector(".queue-poster.current"),r=e.getBoundingClientRect();window.__neighbours=[...document.querySelectorAll(".queue-poster")].filter(n=>n!==e).map(n=>({id:n.dataset.entry,left:n.style.left,top:n.style.top}));return{id:e.dataset.entry,x:r.x+r.width/2,y:r.y+r.height/3}})()');
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x-30,y:point.y});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y});await wait(500);
 assert(await evaluate(`MusicSpace.inspect().selected===${JSON.stringify(point.id)}`),'Hover selects a cover after its short dwell');
 for(let i=0;i<12;i++){await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x+(i%3)-1,y:point.y+(i%2)});await wait(25);}
 await wait(400);
 assert(await evaluate(`MusicSpace.inspect().selected===${JSON.stringify(point.id)}&&window.__neighbours.every(q=>{const n=document.querySelector('[data-entry="'+q.id+'"]');return n&&n.style.left===q.left&&n.style.top===q.top})`),'Pointer jitter retains the enlarged cover and leaves neighbours fixed');
 await capture('spatial-full-wall');
 await evaluate('window.__journeyEngine=state.playbackEngine;window.__journeyClock=MusicSpace.clock();void ListeningDesign.go("stage")');await wait(140);
 const handoff=await evaluate('document.getAnimations().map(a=>({name:a.animationName||a.effect?.pseudoElement||"",state:a.playState,duration:a.effect?.getTiming().duration,frames:a.effect?.getKeyframes().map(k=>({width:k.width,height:k.height,transform:k.transform}))})).filter(a=>a.name.includes("record-hero"))');
 assert(handoff.some(a=>a.state==='running'),'Continuous handoff actually animates the shared song cover in the native window',handoff);report.coverHandoff=handoff;await capture('spatial-cover-handoff',0);await wait(700);
 assert(await evaluate('MusicSpace.inspect().mode==="stage"&&!state.lyricStage&&!document.querySelector("#performanceStage").hidden'),'Wall enters its independent lyric stage');
 await capture('spatial-stage');await click('#performanceExit');await wait(800);
 assert(await evaluate('MusicSpace.inspect().view==="collage"&&!ListeningDesign.inspect().journey&&state.playbackEngine===window.__journeyEngine&&Math.abs(MusicSpace.clock()-window.__journeyClock)<.1'),'Stage exit returns to the wall with the same paused media engine and position');
 await click('#collageImmersive');await wait(800);await click('#immersiveChoose');await wait(800);
 assert(await evaluate('MusicSpace.inspect().view==="collage"&&!ListeningDesign.inspect().journey'),'Immersive choose-song action continuously returns to the wall');
 await evaluate('ListeningDesign.go("lyrics")');
 await evaluate('setLyrics([{t:0,text:"一张唱片，一段慢下来的时间"},{t:2,text:"让每一句歌词都有自己的位置"},{t:5,text:"风从唱片架之间经过"}],"");MusicSpace.seek(3);updateLyricsDisplay();');
 const styles=[];
 for(const style of ['reading','poetry','performance']){
  await click('#readingStyleMenu > summary');await click('[data-reading-style="'+style+'"]');
  styles.push(await evaluate('(()=>{const s=getComputedStyle(document.querySelector("#lyricStage .lyric-line.active"));return{font:s.fontSize,family:s.fontFamily,align:s.textAlign,weight:s.fontWeight}})()'));
  await capture('spatial-reading-'+style);
 }
 assert(styles[0].align==='left'&&styles[1].align==='center'&&styles[0].family!==styles[1].family&&parseFloat(styles[2].font)>parseFloat(styles[0].font),'Reading, poetry and performance have distinct usable text layouts',styles);
 await click('#closeLyricStage');
 assert(await evaluate('document.getAnimations().some(a=>(a.animationName||"").includes("record-hero")&&a.playState==="running")'),'Reading close icon preserves its cover during the exit transition');await capture('spatial-reading-exit',0);await wait(750);
 assert(await evaluate('MusicSpace.inspect().view==="collage"&&!state.lyricStage'),'Reading close restores the route it was entered from');await evaluate('ListeningDesign.go("lyrics")');
 await click('#readingBackToWall');await wait(800);assert(await evaluate('MusicSpace.inspect().view==="collage"&&!state.lyricStage'),'Reading has its own return to the music wall');
 await evaluate('ListeningDesign.go("stage");ListeningDesign.go("lyrics");ListeningDesign.go("vinyl")');await wait(1000);
 assert(await evaluate('MusicSpace.inspect().mode==="vinyl"&&!ListeningDesign.inspect().journey&&!document.querySelector("[data-journey-hero]")'),'Interrupted journeys converge to the latest mode and release their cover snapshots');
 const deck=await evaluate('(()=>{const r=document.querySelector("#deckModel").getBoundingClientRect(),bar=document.querySelector(".transport").getBoundingClientRect();return{left:r.left,right:r.right,bottom:r.bottom,top:r.top,width:r.width,height:r.height,bar:{left:bar.left,right:bar.right,top:bar.top,bottom:bar.bottom,width:bar.width,height:bar.height},controls:["play","previous","next","volume"].map(id=>{const e=document.getElementById(id),q=e.getBoundingClientRect();return{id,left:q.left,right:q.right,top:q.top,bottom:q.bottom,count:document.querySelectorAll("#"+id).length,mounted:!!e.closest(".transport")}})}})()');
 assert(deck.controls.every(c=>c.mounted&&c.count===1&&c.left>=deck.bar.left-1&&c.right<=deck.bar.right+1&&c.top>=deck.bar.top-1&&c.bottom<=deck.bar.bottom+1),'Real playback controls fit on the shared transport and have no duplicate IDs',deck);
 assert(deck.bottom<=deck.bar.top+1&&deck.bar.height<150&&deck.bar.width>300,'Transport is below the machine',deck);
 if(report.conditions[0]<1000){const jacket=await evaluate('(()=>{const e=document.querySelector(".sleeve strong"),r=e.getBoundingClientRect();return{height:r.height,width:r.width,fullTitle:e.textContent,accessible:e.closest("button").getAttribute("aria-label")}})()');assert(jacket.height<30&&jacket.width>70&&jacket.accessible.includes(jacket.fullTitle),'Compact shelf title remains a horizontal line with its full accessible name',jacket);}
 await click('#play');assert(await evaluate('!audio.paused'),'Machine power button plays the real local audio');await click('#play');assert(await evaluate('audio.paused'),'Machine power button pauses the same audio');
 await evaluate('window.__deckVolume=state.volume');await click('#volume');assert(await evaluate('state.volume!==window.__deckVolume'),'Machine volume slider updates the actual shared player gain');
 assert(await evaluate('[...["playMode","transportFx","noiseQuick","sleepTimer","listeningToolsButton"]].every(id=>document.getElementById(id).closest(".transport")&&document.getElementById(id).getClientRects().length)'),'Playback mode and sound functions are directly accessible from the shared controls');await capture('spatial-record-room');
 await evaluate('ListeningDesign.go("immersive")');
 assert(await evaluate('document.querySelector("#play").closest(".transport")!==null&&!ListeningDesign.inspect().deckMounted'),'Leaving the machine restores its original live playback controls');
 await evaluate('document.activeElement?.blur();state.autoHide=true;state.lastMouseMove=performance.now()-10000;updateFocusVisibility();window.__quietVolume=state.volume;');await wait(650);await key('+','Equal',187);
 assert(await evaluate('!state.focusHidden&&state.volume>window.__quietVolume'),'Immersive keyboard volume changes also wake the controls');
 await evaluate('state.lastMouseMove=performance.now()-10000;updateFocusVisibility();window.__quietTrack=state.current');await key('ArrowRight','ArrowRight',39);
 assert(await evaluate('!state.focusHidden&&state.current!==window.__quietTrack'),'Immersive keyboard track change wakes the controls');
 await evaluate('state.autoHide=false;setFocusHidden(false);ListeningDesign.go("collage")');
 await click('#glassMenu > summary');await click('[data-glass-choice="liquid"]');const liquid=await evaluate('getComputedStyle(document.querySelector("#spaceMenu > summary")).backdropFilter');
 await click('[data-glass-choice="frosted"]');const frosted=await evaluate('getComputedStyle(document.querySelector("#spaceMenu > summary")).backdropFilter');assert(liquid!==frosted&&liquid.includes('blur')&&frosted.includes('blur'),'Liquid and frosted material menus produce distinct real optical surfaces',{liquid,frosted});
 await evaluate('document.querySelectorAll(".room-submenu[open]").forEach(n=>n.open=false);applyMaterial("default");window.__panTracks=state.tracks;window.__panQueue=[...state.playQueue];state.tracks=[...state.tracks,...Array.from({length:5000-state.tracks.length},(_,i)=>({...state.tracks[i%state.tracks.length],id:"pan-stress-"+i,title:"海报墙压力素材 "+i}))];replacePlayQueue(state.tracks.filter(t=>t.id!==state.tracks[state.current].id).map(t=>t.id));MusicSpace.clearSelection();MusicSpace.focusCurrent(true);');
 await wait(500);await capture('spatial-wall-populated');
 await evaluate('window.__readRects=HTMLElement.prototype.getBoundingClientRect;window.__posterReads=0;HTMLElement.prototype.getBoundingClientRect=function(){if(this.classList.contains("queue-poster"))window.__posterReads++;return window.__readRects.call(this)};window.__panClock=MusicSpace.clock();window.__panTrack=state.current;window.__panFrames=[];window.__panPrevious=performance.now();window.__panSampling=true;window.__panSample=()=>{if(!window.__panSampling)return;const now=performance.now();window.__panFrames.push(now-window.__panPrevious);window.__panPrevious=now;requestAnimationFrame(window.__panSample)};requestAnimationFrame(window.__panSample);');
 const start={x:report.conditions[0]*.57,y:report.conditions[1]*.45};
 try{
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...start});
  for(let i=1;i<=36;i++){await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:start.x-i*4,y:start.y-i*2});await wait(8);}
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:start.x-144,y:start.y-72});await wait(1500);
  const pan=await evaluate('(()=>{window.__panSampling=false;const frames=window.__panFrames.sort((a,b)=>a-b),s=MusicSpace.inspect();return{reads:window.__posterReads,wallRaf:s.wallRaf,current:state.current,original:window.__panTrack,entries:s.entries,nodes:s.nodes,frames:frames.length,p95FrameMs:frames[Math.floor(frames.length*.95)],synthetic:true}})()');assert(pan.reads===0&&pan.wallRaf===0&&pan.current===pan.original&&pan.entries===5000&&pan.nodes<=100,'5000-entry native dragging avoids poster remeasurement, settles inertia and preserves the actual song',pan);report.spatialPan=pan;
 }finally{await evaluate('window.__panSampling=false;HTMLElement.prototype.getBoundingClientRect=window.__readRects;delete window.__readRects;state.tracks=window.__panTracks;replacePlayQueue(window.__panQueue);delete window.__panTracks;delete window.__panQueue;MusicSpace.focusCurrent(true);');}
};

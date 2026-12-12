'use strict';
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');

exports.run=async(api)=>{
 const {evaluate,click,call,capture,assert,wait,report,root}=api;
 const until=async(expression,name,timeout=6500)=>{
  const began=Date.now();let value;
  do{value=await evaluate(expression);if(value){assert(true,name);return value;}await wait(75);}while(Date.now()-began<timeout);
  assert(false,name,{last:value,detail:await evaluate('({mode:MusicSpace.inspect().mode,deck:window.RecordPlayer3D?.inspect?.(),current:state.current,paused:audio.paused,duration:audio.duration})')});
 };
 const key=async(name,code,number)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key:name,code,windowsVirtualKeyCode:number});await call('Input.dispatchKeyEvent',{type:'keyUp',key:name,code,windowsVirtualKeyCode:number});};
 const point=async(selector)=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 const drag=async(from,to,{release=true,steps=9}={})=>{
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:from.x,y:from.y});
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x:from.x,y:from.y});
  for(let i=1;i<=steps;i++){const mix=i/steps;await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:from.x+(to.x-from.x)*mix,y:from.y+(to.y-from.y)*mix});await wait(12);}
  if(release)await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:to.x,y:to.y});
 };
 await wait(1100);
 const files=['tone.wav','calibration-second.wav'].map(file=>path.join(root,'tools/fixtures/audio',file));
 const covers=['cover-a.svg','cover-b.svg'].map(file=>'data:image/svg+xml;base64,'+fs.readFileSync(path.join(root,'tools/fixtures/covers',file)).toString('base64'));
 const lyrics=[{t:0,text:'这是一张原创测试唱片'},{t:2,text:'唱针跟随真实播放时间'},{t:4,text:'封面与音乐留在同一个空间'},{t:6,text:'切换视角仍然继续聆听'}];
 await evaluate(`(async()=>{
  state.tracks=await ripple.importAudioPaths(${JSON.stringify(files)});
  for(const [index,track]of state.tracks.entries()){
   track.userConfirmed=true;track.title=index?'海岸回声 · 原创测试音频':'暖光留声 · 原创测试音频';track.album=index?'海岸回声 · 测试专辑':'暖光留声 · 测试专辑';track.coverUrl=${JSON.stringify(covers)}[index];
   await ripple.cacheSet('offline','manual-lyric:'+track.id,{lrc:LyricEditorCore.serializeLrc(${JSON.stringify(lyrics)}),source:'manual',savedAt:Date.now()});
  }
  state.playMode='loop';replacePlayQueue([]);selectTrack(0,false,{deferEnrichment:true});setVolume(0);audio.loop=true;setLyrics(${JSON.stringify(lyrics)},'');window.qa3dFixtureCovers=${JSON.stringify(covers)};window.qa3dAudio=audio;window.qa3dEngine=state.playbackEngine;MusicSpace.setView('single');MusicSpace.setMode('vinyl');MusicSpace.refresh();
 })()`);
 await until('window.RecordPlayer3D?.ready && RecordPlayer3D.inspect().active && Number.isFinite(audio.duration)&&audio.duration>0','Real 3D deck and local WAV are ready',10000);
 await until('RecordPlayer3D.inspect().coverSource===window.qa3dFixtureCovers[0]&&RecordPlayer3D.inspect().coverReady','Actual local cover is loaded into 3D record');
 const initial=await evaluate('({deck:RecordPlayer3D.inspect(),audio:audio.currentSrc,duration:audio.duration})');report.turntableInitial=initial;
 assert(initial.deck.model.meshes>=100&&initial.deck.model.triangles>10000&&initial.deck.pixels>10000&&initial.deck.dpr>0&&initial.deck.dpr<=2,'Deck uses bounded real 3D geometry and drawing buffer',initial.deck);
 assert(await evaluate('audio===window.qa3dAudio&&state.playbackEngine===window.qa3dEngine'),'3D deck shares the existing audio element and playback engine');
 if(await evaluate('innerHeight<=700')){
  await evaluate('switchView("library");renderTrackList();');await wait(650);
  const dock=await evaluate('(()=>{const e=document.querySelector(".dock-toggle"),r=e.getBoundingClientRect();return{height:r.height,y:r.y,bottom:r.bottom,viewport:innerHeight,parentDisplay:getComputedStyle(e.parentElement).display,hiddenParent:e.closest("[hidden]")?.id,classes:e.parentElement.className};})()');
  assert(dock.height>=20&&dock.y>=0&&dock.bottom<dock.viewport&&dock.parentDisplay!=='none','8.42.4 short-window dock toggle stays visible',dock);
  await click('.dock-toggle');await click('.dock-toggle');await click('.source-dropdown > summary');
  const source=await evaluate('Array.from(document.querySelectorAll("#librarySource [data-library-source]")).map(e=>{const r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{label:e.textContent,visible:r.width>0&&r.height>0,hit:h===e||e.contains(h),top:r.top,bottom:r.bottom,target:h?.outerHTML.slice(0,200)};})');await capture('compat-source-dropdown',0);
  assert(source.length===5&&source.every(e=>e.visible&&e.hit),'8.42.4 all five source options stay above the song list',source);await click('#librarySource [data-library-source="local"]');await evaluate('switchView("player");MusicSpace.setMode("vinyl");');await wait(550);
 }
 for(const theme of ['light','dark']){
  await evaluate(`Appearance.set(${JSON.stringify(theme)});MusicSpace.seek(audio.duration*.28);RecordPlayer3D.resetView('hero');`);await wait(600);
  assert(await evaluate(`RecordPlayer3D.inspect().theme===${JSON.stringify(theme)}&&RecordPlayer3D.inspect().active&&!RecordPlayer3D.inspect().error`),'3D materials follow '+theme+' appearance');
  const rect=await evaluate(`(()=>{const canvas=document.getElementById('turntable3dCanvas'),r=canvas.getBoundingClientRect();return{width:r.width,height:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom,pixelWidth:canvas.width,pixelHeight:canvas.height,viewport:[innerWidth,innerHeight]};})()`);
  assert(rect.width>250&&rect.height>160&&rect.left>=-1&&rect.right<=rect.viewport[0]+1&&rect.bottom<=rect.viewport[1]+1&&rect.pixelWidth>0&&rect.pixelHeight>0,'3D viewport fits native window '+theme,rect);
  const consoleFit=await evaluate('(()=>{const c=document.querySelector(".deck-console").getBoundingClientRect(),m=document.getElementById("deckModel").getBoundingClientRect();return{console:[c.x,c.y,c.right,c.bottom],model:[m.x,m.y,m.right,m.bottom],inside:c.x>=m.x-2&&c.right<=m.right+2&&c.bottom<=innerHeight};})()');
  assert(consoleFit.inside,'Playback console stays within 3D model layout '+theme,consoleFit);
  await capture('3d-'+theme+'-hero');
  for(const [view,id]of [['top','deck3dTop'],['front','deck3dFront'],['hero','deck3dHero']]){
   await click('#'+id);await wait(650);
   const camera=await evaluate('RecordPlayer3D.inspect().camera');
   assert(Array.isArray(camera)&&camera.length===3&&camera.every(Number.isFinite),'Native '+view+' camera settles on a finite view '+theme,camera);
   if(view==='top')await capture('3d-'+theme+'-top');
  }
  // Orbit while paused: the interaction must not rely on a running media clock.
  await evaluate('handlePlaybackCommand("pause");RecordPlayer3D.resetView("hero");');await wait(650);
  const before=await evaluate('RecordPlayer3D.inspect().camera');
  const blank=await evaluate(`(()=>{const canvas=document.getElementById('turntable3dCanvas'),r=canvas.getBoundingClientRect();for(const [u,v]of [[.5,.13],[.23,.18],[.75,.15]]){const x=r.x+r.width*u,y=r.y+r.height*v,h=document.elementFromPoint(x,y);if(h===canvas)return{x,y};}throw Error('No unobscured orbit surface');})()`);
  await drag(blank,{x:blank.x+65,y:blank.y+25});await wait(650);
  const after=await evaluate('RecordPlayer3D.inspect().camera');
  assert(after.some((value,index)=>Math.abs(value-before[index])>.01)&&await evaluate('audio.paused'),'Native orbit changes camera while music is paused '+theme,{before,after});
  await evaluate('RecordPlayer3D.resetView("hero");');await wait(650);
  for(const progress of [0,.5,.9]){
   const target=await evaluate(`RecordPlayer3D.needlePoint(${progress})`),start=await point('#stylus');
   const inverse=await evaluate(`RecordPlayer3D.progressAtScreen(${target.x},${target.y})`);
   assert(Number.isFinite(inverse)&&Math.abs(inverse-progress)<.025,'3D needle projection has a stable inverse '+theme+' '+progress,{target,inverse});
   await drag(start,target,{release:false});
   assert(await evaluate(`MusicSpace.inspect().preview!==null&&Math.abs(MusicSpace.inspect().preview-${progress})<.035`),'Native needle drag previews valid media position '+theme+' '+progress,await evaluate('({space:MusicSpace.inspect(),deck:RecordPlayer3D.inspect()})'));
   await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:target.x,y:target.y});await wait(150);
   assert(await evaluate(`audio.paused&&Math.abs(MusicSpace.clock()/audio.duration-${progress})<.045&&MusicSpace.inspect().preview===null`),'Needle release seeks the actual paused media '+theme+' '+progress);
  }
  await evaluate('MusicSpace.seek(audio.duration*.2);');await wait(100);
  const saved=await evaluate('MusicSpace.clock()'),start=await point('#stylus'),target=await evaluate('RecordPlayer3D.needlePoint(.8)');
  await drag(start,target,{release:false});await key('Escape','Escape',27);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:target.x,y:target.y});await wait(100);
  assert(await evaluate(`audio.paused&&MusicSpace.inspect().preview===null&&Math.abs(MusicSpace.clock()-${saved})<.12`),'Escape cancels native needle seek '+theme);
  await evaluate('document.getElementById("stylus").focus();');await key('Home','Home',36);await wait(90);
  assert(await evaluate('MusicSpace.clock()<.15'),'Focused needle Home seeks start '+theme);
  await key('End','End',35);await wait(90);
  assert(await evaluate('MusicSpace.clock()/audio.duration>.96'),'Focused needle End seeks end '+theme);
  await evaluate('MusicSpace.seek(1);');
 }
 // Deck buttons retain the existing playback command path, including track changes.
 for(const [action,expect]of [['play','!audio.paused'],['power','audio.paused']]){
  const p=await evaluate(`RecordPlayer3D.controlPoint(${JSON.stringify(action)})`);
  assert(await evaluate(`document.elementFromPoint(${p.x},${p.y})?.id==='turntable3dCanvas'`),'Physical '+action+' button is visible on the 3D mesh',p);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x:p.x,y:p.y});await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:p.x,y:p.y});await until(expect,'Physical 3D '+action+' controls actual playback');
 }
 const knob=await evaluate('RecordPlayer3D.controlPoint("volume")');await drag(knob,{x:knob.x,y:knob.y-30});assert(await evaluate('audio.paused&&state.volume>10'),'Physical 3D volume knob changes existing volume while paused');await evaluate('setVolume(0);');
 await click('#play');await until('!audio.paused','Native deck play starts actual music');
 await evaluate('window.qa3dContext=state.audioContext;');
 const beforeClock=await evaluate('MusicSpace.clock()');await wait(300);
 assert(await evaluate(`MusicSpace.clock()>${beforeClock}&&audio===window.qa3dAudio`),'Real media clock advances under 3D platter');
 await click('#play');await until('audio.paused','Native deck play pauses actual music');
 const playPoint=await point('#deckPrimary #play'),offDeck={x:18,y:72};
 await drag(playPoint,offDeck,{release:false,steps:3});
 assert(await evaluate('document.querySelector("#deckPrimary #play").dataset.surfacePress==="outside"'),'Dragging away releases the visual pressure while the button is held');
 await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...offDeck});
 assert(await evaluate('audio.paused&&!SurfaceSystem.inspect().pressed'),'Releasing outside never toggles playback');
 await evaluate('document.querySelector("#deckOptions > summary").focus()');
 await key(' ','Space',32);
 await until('document.querySelector("#deckOptionsBody").matches(":popover-open")&&audio.paused','Keyboard Space opens the deck menu without toggling playback');
 await key('ArrowDown','ArrowDown',40);
 assert(await evaluate('document.activeElement===document.querySelector("#deckOptionsBody button:not(:disabled)")'),'Keyboard navigation enters the open menu at its first item');
 await key('Escape','Escape',27);
 await until('!document.querySelector("#deckOptionsBody").matches(":popover-open")&&document.activeElement.matches("#deckOptions > summary")','Escape restores focus to the deck menu button');
 await click('#next');await until('state.current===1','Native deck next changes real track');await evaluate('audio.loop=true;handlePlaybackCommand("pause");');
 await until('RecordPlayer3D.inspect().coverSource===window.qa3dFixtureCovers[1]&&RecordPlayer3D.inspect().coverReady','Next song updates actual 3D cover');
 await click('#previous');await until('state.current===0','Native deck previous restores real track');await evaluate('audio.loop=true;handlePlaybackCommand("pause");');
 await until('RecordPlayer3D.inspect().coverSource===window.qa3dFixtureCovers[0]&&RecordPlayer3D.inspect().coverReady','Previous song restores actual 3D cover');
 assert(await evaluate('audio===window.qa3dAudio&&state.audioContext===window.qa3dContext'),'3D track changes preserve original media and shared audio context');
 // Broken artwork must settle to an explicit safe fallback instead of a black disc.
 await evaluate(`window.qa3dCover=state.tracks[0].coverUrl;state.tracks[0].coverUrl=${JSON.stringify(pathToFileURL(path.join(root,'tools/fixtures/covers/qa-missing-cover.svg')).href)};MusicSpace.refresh();`);
 await until("RecordPlayer3D.inspect().coverKey.endsWith(state.tracks[0].coverUrl)&&RecordPlayer3D.inspect().coverSource!==window.qa3dFixtureCovers[0]&&RecordPlayer3D.inspect().coverSource.startsWith('data:image/svg+xml')&&RecordPlayer3D.inspect().coverReady",'Broken cover shows explicit original procedural fallback',6000);await capture('3d-artwork-fallback');
 await evaluate('state.tracks[0].coverUrl=window.qa3dCover;MusicSpace.refresh();');await until('RecordPlayer3D.inspect().coverSource===window.qa3dFixtureCovers[0]&&RecordPlayer3D.inspect().coverReady','Real cover can recover after a broken image');
 // Picking and physically dropping shelf records use the projected 3D platter.
 await evaluate(`(()=>{const key='album:'+state.tracks[1].artist+':'+state.tracks[1].album,e=[...document.querySelectorAll('.sleeve')].find(n=>n.dataset.record===key);if(!e)throw Error('Missing second fixture album');e.id='qaShelfSecond';})()`);
 await click('#qaShelfSecond');
 assert(await evaluate('state.current===0&&audio.paused&&!document.getElementById("pickedRecord").hidden'),'Taking a jacket previews it without interrupting the current record');
 await click('#recordLoad');await until('state.current===1&&!audio.paused','Jacket load plays the actual selected track');
 await wait(1100);
 assert(await evaluate('RecordRoom.inspect().phase==="ready"&&RecordRoom.inspect().pendingTimers===0&&!document.querySelector(".record-flight")'),'3D album exchange finishes without temporary animation resources');
 await evaluate('handlePlaybackCommand("pause");RecordPlayer3D.resetView("hero");');await wait(550);
 const shelfDrag=await evaluate(`(()=>{const key='album:'+state.tracks[0].artist+':'+state.tracks[0].album,e=[...document.querySelectorAll('.sleeve')].find(n=>n.dataset.record===key);e.scrollIntoView({block:'nearest'});const r=e.querySelector('img').getBoundingClientRect(),target=RecordPlayer3D.projectDisc();return{from:{x:r.x+r.width/2,y:r.y+r.height/2},to:{x:target.x,y:target.y}};})()`);
 await drag(shelfDrag.from,shelfDrag.to,{release:false});
 assert(await evaluate('RecordRoom.inspect().dragging&&document.getElementById("vinylRoom").classList.contains("drop-ready")&&!!document.getElementById("recordGhost")'),'Native shelf drag reaches the real projected 3D platter');
 await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...shelfDrag.to});
 await until('state.current===0&&!audio.paused','Dropping a jacket commits actual audio and a 3D record exchange');await capture('3d-record-exchange',80);await wait(1100);
 assert(await evaluate('RecordRoom.inspect().phase==="ready"&&RecordRoom.inspect().pendingTimers===0&&!document.getElementById("recordGhost")'),'Native drop releases jacket and exchange resources');
 await evaluate('handlePlaybackCommand("pause");audio.loop=true;');
 await wait(900);const paused=await evaluate('RecordPlayer3D.inspect()');await wait(280);
 assert(await evaluate(`RecordPlayer3D.inspect().recordAngle===${paused.recordAngle}&&RecordPlayer3D.inspect().renderedFrames===${paused.renderedFrames}`),'Paused deck stops disc motion and redundant rendering');
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await evaluate('handlePlaybackCommand("play");RecordPlayer3D.resetView("top");');await wait(250);
 assert(await evaluate('!audio.paused&&RecordPlayer3D.inspect().recordAngle===0&&!RecordPlayer3D.inspect().cameraFlight'),'Reduced motion keeps real audio and removes decorative rotation and camera travel');
 await call('Emulation.setEmulatedMedia',{features:[]});await evaluate('handlePlaybackCommand("pause");RecordPlayer3D.resetView("hero");');await wait(700);
 await until('!RecordPlayer3D.inspect().morphing','The camera settles before the recovery check');
 const cameraBeforeLoss=await evaluate('RecordPlayer3D.inspect().camera');
 const canLose=await evaluate('(()=>{window.qa3dLostContext=document.getElementById("turntable3dCanvas").getContext("webgl2").getExtension("WEBGL_lose_context");return !!window.qa3dLostContext;})()');
 if(canLose){await evaluate('window.qa3dLostContext.loseContext();');await until('!RecordPlayer3D.ready&&!!RecordPlayer3D.inspect().error','Context loss activates safe flat-deck fallback');await evaluate('MusicSpace.setMode("immersive");MusicSpace.setMode("vinyl");');
  assert(await evaluate('!RecordPlayer3D.ready&&!document.getElementById("turntableSurface").classList.contains("three-ready")&&getComputedStyle(document.getElementById("turntable")).opacity!=="0"'),'Mode changes preserve usable fallback while GPU context is unavailable');
  await evaluate('window.qa3dLostContext.restoreContext();');await until('RecordPlayer3D.ready&&!RecordPlayer3D.inspect().error','Actual WebGL context restores a usable 3D deck',12000);await until('RecordPlayer3D.inspect().coverReady','Context restoration reloads current album texture');
  await until('!RecordPlayer3D.inspect().morphing','The recovered camera settles');
  const cameraAfterLoss=await evaluate('RecordPlayer3D.inspect().camera');
  assert(cameraAfterLoss.every((n,i)=>Math.abs(n-cameraBeforeLoss[i])<.001),'Context restoration preserves the last camera');
  await evaluate('window.qa3dLostContext.loseContext()');
  await until('!!RecordPlayer3D.inspect().error&&RecordPlayer3D.mode==="2d"','A second interruption exposes the flat controls');
  await click('#deckView2d');
  await evaluate('window.qa3dLostContext.restoreContext()');
  await until('!RecordPlayer3D.inspect().error&&!document.getElementById("deckView3d").disabled','Context recovery re-enables the 3D option');
  assert(await evaluate('RecordPlayer3D.mode==="2d"&&!RecordPlayer3D.inspect().loading&&audio===qa3dAudio&&audio.paused'),
    'An explicit 2D choice during fallback survives recovery without changing playback');
  await click('#deckView3d');
  await until('RecordPlayer3D.ready&&RecordPlayer3D.inspect().coverReady&&!RecordPlayer3D.inspect().morphing','The user can restore 3D with the original artwork',12000);
 }
 const scope=await evaluate('({frames:RecordPlayer3D.inspect().renderedFrames,view:MusicSpace.inspect().mode})');
 await evaluate('MusicSpace.setMode("immersive");');await wait(850);
 const outside=await evaluate('RecordPlayer3D.inspect()');await wait(350);
 assert(!outside.active&&await evaluate(`RecordPlayer3D.inspect().renderedFrames===${outside.renderedFrames}`),'Leaving vinyl stops every 3D render',outside);
 await evaluate('for(let i=0;i<6;i++)MusicSpace.setMode(i%2?"vinyl":"immersive");');await wait(750);
 assert(await evaluate('RecordPlayer3D.inspect().active&&RecordPlayer3D.inspect().ready&&!RecordPlayer3D.inspect().error'),'Rapid mode changes converge to a usable 3D deck');
 await evaluate('handlePlaybackCommand("play");audio.loop=true;');await wait(600);
 report.turntableFrames=await evaluate('(async()=>{const samples=[];let before=performance.now();for(let i=0;i<45;i++){await new Promise(requestAnimationFrame);const now=performance.now();samples.push(now-before);before=now;}samples.sort((a,b)=>a-b);return{p95Ms:samples[Math.floor(samples.length*.95)],maxMs:samples.at(-1),deck:RecordPlayer3D.inspect()};})()');
 assert(await evaluate(`!audio.paused&&RecordPlayer3D.inspect().renderedFrames>${scope.frames}`),'Shared frame loop renders rotating deck during actual playback');
 await capture('3d-playing');
 await evaluate('handlePlaybackCommand("pause");Appearance.set("dark");MusicSpace.setMode("immersive");');
};

exports.restart=async({evaluate,assert,wait})=>{
 assert(await evaluate('Appearance.preference==="dark"'),'3D theme selection survives native restart');
 await evaluate('MusicSpace.setView("single");MusicSpace.setMode("vinyl");');
 let ready=false;for(let i=0;i<100;i++){ready=await evaluate('window.RecordPlayer3D?.ready&&RecordPlayer3D.inspect().active&&!RecordPlayer3D.inspect().error');if(ready)break;await wait(75);}
 assert(ready,'3D renderer loads again after a clean app restart');
 assert(await evaluate('RecordPlayer3D.inspect().model.meshes>=100'),'Restart rebuilds bounded full 3D geometry');
};

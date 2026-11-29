'use strict';
exports.run=async(api)=>{
 const {evaluate,click,call,capture,assert,wait,report}=api;
 await require('./qa-841-checks').run(api);
 const choose=async label=>{const index=await evaluate(`Array.from(document.querySelectorAll('#studioMenu .studio-option')).findIndex(e=>e.querySelector('strong').textContent===${JSON.stringify(label)})`);assert(index>=0,'Stage menu offers '+label);await click('#studioMenu .studio-option:nth-child('+(index+1)+')');};
 const transitionHit=await evaluate('(async()=>{const art=document.getElementById("stageRecordArt");art.style.viewTransitionName="record-hero";const task=document.startViewTransition(()=>{document.body.dataset.qaTransition="active";});let finished=false;task.finished.then(()=>{finished=true;art.style.viewTransitionName="";});await task.ready;const e=document.getElementById("sidebarSettings"),r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{hit:hit===e||e.contains(hit),tag:hit?.tagName,running:!finished,snapshotPointer:getComputedStyle(document.documentElement,"::view-transition").pointerEvents,rootName:getComputedStyle(document.documentElement).viewTransitionName};})()');
 assert(transitionHit.hit&&transitionHit.running&&transitionHit.snapshotPointer==='none','Live controls remain reachable during root snapshot animation',transitionHit);await wait(550);
 await evaluate('handlePlaybackCommand("pause");MusicSpace.seek(2.27);setLyrics(window.qaStageLyrics,"");ListeningStudio.set("globalAppearance","normal");');
 for(const theme of ['light','dark']){
  await evaluate(`Appearance.set(${JSON.stringify(theme)});`);
  for(const [style,label]of [['prism','棱光航道'],['halo','回声环幕'],['letterpress','折页剧场']]){
   await click('#stageDesign');await choose('舞台构图');await choose(label);
   assert(await evaluate(`document.activeElement?.querySelector('strong')?.textContent===${JSON.stringify(label)}&&document.activeElement.isConnected`),'Stage choice retains keyboard focus '+style);
   await evaluate('ListeningStudio.closeMenu();ListeningStudio.stageFrame();');await wait(800);await capture(theme+'-'+style);
   const data=await evaluate('({stage:PrismStage.inspect(),camera:ListeningStudio.inspect().camera,text:document.getElementById("performanceLine")?.textContent,scene:ListeningStudio.sceneAllowed(),lines:state.lyrics.length})');
   assert(data.stage.active&&data.stage.style===style&&data.stage.pixels>1&&data.stage.pixels<=2400000,'Single bounded stage backdrop '+style+' '+theme,data.stage);
   assert(data.lines===20&&!data.scene&&data.camera.nodes<=5&&await evaluate('window.qaStageLyrics.some(l=>l.text===document.getElementById("performanceLine")?.textContent)'),'Actual lyric clock drives new stage '+style+' '+theme,data);
   const stable=await evaluate('({painted:PrismStage.inspect().painted,transform:document.getElementById("cameraWorld").style.transform})');await wait(260);
   assert(await evaluate(`PrismStage.inspect().painted===${stable.painted}&&document.getElementById('cameraWorld').style.transform===${JSON.stringify(stable.transform)}`),'Paused stage stops ambient redraw '+style+' '+theme);
  }
 }
 // Filters retain the full catalogue, while options stay scoped to the current stage.
 await click('#stageDesign');
 assert(await evaluate('![...document.querySelectorAll("#studioMenu .studio-option strong")].some(n=>n.textContent==="歌曲氛围")'),'Fixed-palette stages hide inapplicable mood setting');
 await choose('舞台构图');await click('[data-stage-group="intimate"]');
 assert(await evaluate('document.activeElement.dataset.stageGroup==="intimate"&&document.querySelectorAll("#studioMenu .studio-option").length===StageCatalog.list("intimate").length'),'Filter retains focus and presents one category');
 await choose('聊天框舞台');
 const scrollBefore=await evaluate('document.querySelector("#studioMenu .studio-menu-list").scrollTop');
 await choose('静谧诗页');assert(await evaluate(`Math.abs(document.querySelector('#studioMenu .studio-menu-list').scrollTop-${scrollBefore})<3&&document.activeElement.dataset.menuKey==='option-静谧诗页'`),'Selecting an option preserves list position and focus');
 await click('[data-stage-group="all"]');assert(await evaluate('document.querySelectorAll("#studioMenu .studio-option").length===StageCatalog.stages.length'),'All original and new stages remain available');
 await evaluate('ListeningStudio.closeMenu();ListeningStudio.set("stageStyle","chat");MusicSpace.seek(5.3);ListeningStudio.stageFrame();document.getElementById("chatMessages").focus();window.qaVolumeBefore=state.volume;');
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'PageUp',code:'PageUp',windowsVirtualKeyCode:33});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'PageUp',code:'PageUp',windowsVirtualKeyCode:33});
 assert(await evaluate('!ListeningStudio.inspect().chatFollow&&state.volume===window.qaVolumeBefore'),'Focused chat keyboard scroll does not change volume');
 await click('#chatFollow');await wait(650);
 const point=await evaluate('(()=>{const r=document.getElementById("chatMessages").getBoundingClientRect();return{x:r.x+r.width*.45,y:r.y+r.height*.55,time:audio.currentTime};})()');
 await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x:point.x,y:point.y});
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',buttons:1,x:point.x,y:point.y+50});
 await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:point.x,y:point.y+50});
 assert(await evaluate(`!ListeningStudio.inspect().chatFollow&&Math.abs(audio.currentTime-${point.time})<.1`),'Dragging chat pauses follow without seeking the song');
 await evaluate('ListeningStudio.set("stageStyle","prism");');await wait(800);
 await evaluate('ListeningStudio.set("stageStyle","halo");');await wait(100);
 const continuity=await evaluate('(()=>{ListeningStudio.stageFrame();const before=PrismStage.inspect().weights;ListeningStudio.set("stageStyle","letterpress");return{before,after:PrismStage.inspect().weights};})()');
 assert(Math.max(...[...new Set([...Object.keys(continuity.before),...Object.keys(continuity.after)])].map(k=>Math.abs((continuity.before[k]||0)-(continuity.after[k]||0))))<.025,'Interrupted backdrop blend starts from displayed mixture',continuity);
 await wait(800);assert(await evaluate('!PrismStage.inspect().transitioning&&PrismStage.inspect().style==="letterpress"'),'Paused rapid backdrop changes settle at last stage');
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await evaluate('ListeningStudio.set("stageStyle","halo");ListeningStudio.stageFrame();');await wait(150);
 assert(await evaluate('PrismStage.inspect().reduced&&!PrismStage.inspect().transitioning&&ListeningStudio.inspect().camera.scale===1'),'Reduced motion removes backdrop drift and camera movement');await capture('reduced-halo');
 await call('Emulation.setEmulatedMedia',{features:[]});
 await evaluate('for(const v of ["library","online","mine","player"])switchView(v);');await wait(800);
 const marker=await evaluate('(()=>{const a=document.querySelector(".sidebar nav .nav-item.active").getBoundingClientRect(),b=document.querySelector(".nav-active-track").getBoundingClientRect();return{x:Math.abs(a.x-b.x),y:Math.abs(a.y-b.y),w:Math.abs(a.width-b.width),h:Math.abs(a.height-b.height),transform:getComputedStyle(document.querySelector(".nav-active-track")).transform};})()');
 assert([marker.x,marker.y,marker.w,marker.h].every(n=>n<1.5),'Rapid navigation marker settles on selected button',marker);
 const playBox=await evaluate('(()=>{const r=document.getElementById("play").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height};})()');
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:playBox.x,y:playBox.y});await wait(250);
 await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x:playBox.x,y:playBox.y});await wait(220);
 const press=await evaluate(`(()=>{const r=document.getElementById('play').getBoundingClientRect();return{x:r.width/${playBox.width},y:r.height/${playBox.height}};})()`);
 assert(press.x>.94&&press.x<.99&&Math.abs(press.x-press.y)<.01,'Play button uses one coherent press scale',press);
 await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:playBox.x,y:playBox.y});await evaluate('handlePlaybackCommand("pause");');
 await evaluate('MusicSpace.setMode("immersive");ListeningStudio.sync();');
 assert(await evaluate('!PrismStage.inspect().active&&PrismStage.inspect().pixels===1&&!PrismStage.animating()'),'Leaving new stages releases backing pixels and scheduling');
 await evaluate('MusicSpace.setMode("stage");ListeningStudio.set("stageStyle","prism");handlePlaybackCommand("play");');await wait(700);
 const previous=await evaluate('PrismStage.inspect().painted');await wait(220);assert(await evaluate(`!audio.paused&&PrismStage.inspect().painted>${previous}`),'Real music playback animates the new stage');
 report.newStageFrames=await evaluate('(async()=>{const samples=[];let before=performance.now();for(let i=0;i<60;i++){await new Promise(requestAnimationFrame);const n=performance.now();samples.push(n-before);before=n;}samples.sort((a,b)=>a-b);return{p95Ms:samples[Math.floor(samples.length*.95)],maxMs:samples.at(-1),stage:PrismStage.inspect()};})()');
 await capture('playing-prism');
};
exports.restart=async({evaluate,assert})=>{assert(await evaluate('ListeningStudio.inspect().prefs.stageStyle==="prism"'),'New stage selection persists on restart');assert(await evaluate('UiMotion.timing("mode")===360'),'Shared motion profile survives restart');};

'use strict';
const path=require('node:path');
exports.run=async({evaluate,click,call,capture,assert,wait,report,root})=>{
 await wait(1100);
 const text=['光落在旋律之间','听见一页温柔','向着海面慢慢走','把回声留给此刻','每一句都有新的方向','夜色轻轻抱住灯火','风在窗外说着晚安','音乐把我们留在这里','让小小的光亮起来','这一刻我们继续听'];
 const lyrics=Array.from({length:20},(_,i)=>({t:i*.35,text:text[i%text.length],trans:'Original QA lyric '+i}));
 await evaluate(`(async()=>{state.tracks=await ripple.importAudioPaths(${JSON.stringify([path.join(root,'tools/fixtures/audio/tone.wav')])});state.tracks[0].userConfirmed=true;await ripple.cacheSet('offline','manual-lyric:'+state.tracks[0].id,{lrc:LyricEditorCore.serializeLrc(${JSON.stringify(lyrics)}),source:'manual',savedAt:Date.now()});selectTrack(0,true,{deferEnrichment:true});setVolume(0);state.playMode='loop';audio.loop=true;await playAudio();window.qaStageLyrics=${JSON.stringify(lyrics)};setLyrics(window.qaStageLyrics,"");MusicSpace.setMode('stage');ListeningStudio.set('globalAppearance','highlight');ListeningStudio.set('appearanceScope','all');})()`);
 const choose=async label=>{const index=await evaluate(`Array.from(document.querySelectorAll('#studioMenu .studio-option')).findIndex(e=>e.querySelector('strong').textContent===${JSON.stringify(label)})`);assert(index>=0,'Stage design includes '+label,await evaluate('({mode:MusicSpace.inspect().mode,path:ListeningStudio.inspect().menuPath,labels:[...document.querySelectorAll("#studioMenu .studio-option strong")].map(e=>e.textContent),panel:document.querySelector("#studioMenu").hidden})'));await click('#studioMenu .studio-option:nth-child('+(index+1)+')');};
 for(const theme of ['light','dark']){
  await evaluate(`Appearance.set(${JSON.stringify(theme)});`);
  for(const [style,label]of [['spotlight','聚光独白'],['duet','双岸回声'],['wave','潮汐字浪']]){
   await click('#stageDesign');
   if(await evaluate('ListeningStudio.inspect().menuPath.at(-1)!=="舞台构图"'))await choose('舞台构图');
   await choose(label);await evaluate('ListeningStudio.closeMenu();setLyrics(window.qaStageLyrics,"");MusicSpace.seek(2.1);');await wait(600);await capture(theme+'-'+style);
   assert(await evaluate(`ListeningStudio.inspect().prefs.stageStyle===${JSON.stringify(style)}&&!ListeningStudio.sceneAllowed()&&state.lyrics.length===20&&window.qaStageLyrics.some(l=>l.text===document.getElementById('performanceLine').textContent)`),'New stage displays real media lyrics '+style+' '+theme,await evaluate('({style:ListeningStudio.inspect().prefs.stageStyle,lines:state.lyrics.length,text:document.getElementById("performanceLine")?.textContent,scene:ListeningStudio.sceneAllowed(),clock:MusicSpace.clock()})'));
   assert(await evaluate('document.querySelectorAll("#cameraWorld .camera-line").length<=5'),'Stage keeps bounded neighboring lines '+style+' '+theme);
   if(style==='wave')assert(await evaluate('!!document.querySelector(".camera-text[data-composition=wave] .lyric-unit")'),'Wave stage uses actual curved glyph layout');
  }
 }
 await evaluate('handlePlaybackCommand("pause");');await wait(250);
 for(const style of ['duet','wave','spotlight','wave','duet'])await evaluate(`ListeningStudio.set('stageStyle',${JSON.stringify(style)});`);
 await wait(1100);assert(await evaluate('!audio.paused===false&&ListeningStudio.inspect().prefs.stageStyle==="duet"&&!ListeningStudio.inspect().camera.retargeting'),'Paused rapid stage retarget settles at latest composition');
 await evaluate('MusicSpace.seek(5.3);ListeningStudio.stageFrame();');
 assert(await evaluate('ListeningStudio.inspect().camera.nodes<=5&&Number.isFinite(ListeningStudio.inspect().camera.x)'),'Seeking retargets finite camera without old line accumulation');
 for(const profile of ['calm','fluid','vivid']){
  await evaluate(`applyMotionStyle(${JSON.stringify(profile)},false);switchView('library');switchView('online');switchView('mine');switchView('player');`);await wait(650);
  assert(await evaluate(`state.motionStyle===${JSON.stringify(profile)}&&getComputedStyle(document.documentElement).getPropertyValue('--motion-mode').trim()===UiMotion.timing('mode')+'ms'`),'Shared CSS and JS timing follows '+profile);
  assert(await evaluate('UiMotion.status().active===0&&!document.querySelector(".motion-outgoing,.motion-mode-outgoing,.motion-artwork")'),'Profile page transitions leave no stale surfaces '+profile);
 }
 await evaluate('applyMotionStyle("fluid",false);MusicSpace.setMode("stage");ListeningStudio.set("stageStyle","chat");MusicSpace.seek(5.3);ListeningStudio.stageFrame();');await wait(650);
 await evaluate('document.getElementById("chatMessages").dispatchEvent(new WheelEvent("wheel",{deltaY:-80,bubbles:true}));');
 assert(await evaluate('!ListeningStudio.inspect().chatFollow&&!ListeningStudio.inspect().chatScrolling&&!document.getElementById("chatFollow").hidden'),'Manual chat browsing cancels automatic scroll');
 await click('#chatFollow');await wait(650);assert(await evaluate('ListeningStudio.inspect().chatFollow&&!ListeningStudio.inspect().chatScrolling'),'Return to latest finishes one smooth chat scroll');await capture('chat-follow');
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await evaluate('ListeningStudio.set("stageStyle","wave");MusicSpace.seek(3);ListeningStudio.stageFrame();UiMotion.focusText("减少动态仍可阅读","同步歌词");');await wait(150);
 assert(await evaluate('UiMotion.status().active===0&&ListeningStudio.inspect().camera.scale===1'),'Reduced motion preserves lyrics with a fixed stage camera');await capture('reduced-wave');
 await call('Emulation.setEmulatedMedia',{features:[]});
 await evaluate('for(let i=0;i<12;i++)RoomExperience.transition(()=>MusicSpace.setMode(i%2?"stage":"immersive"));');await wait(800);
 assert(await evaluate('MusicSpace.inspect().mode==="stage"&&!RoomExperience.inspect().transition'),'Rapid full-view changes commit only last route');
 await evaluate('ListeningStudio.set("stageStyle","pv");');
 await wait(240);
 assert(await evaluate('PVStage.inspect().active&&getComputedStyle(document.getElementById("performanceStage")).backgroundImage==="none"'),'PV lyrics share the room background');
 await evaluate('ListeningStudio.chooseScenicStage("rain_platform");');
 const slider=await evaluate(`(async()=>{
   let input;
   for(let attempt=0;!input&&attempt<80;attempt++){
     input=document.getElementById('scene-field-brightness');
     if(!input)await new Promise(r=>setTimeout(r,80));
   }
   if(!input)return null;
   const before=NarrativeScenes.settings.rain_platform.brightness;
   input.value=before>.8?'0.65':'1.2';
   input.dispatchEvent(new Event('input',{bubbles:true}));
   const live=NarrativeScenes.settings.rain_platform.brightness;
   await new Promise(r=>setTimeout(r,260));
   return {before,live,wanted:input.valueAsNumber,same:input===document.getElementById(input.id),
     saved:JSON.parse(localStorage.getItem('ripple-narrative-v1'))?.rain_platform?.brightness};
 })()`);
 assert(slider&&slider.before!==slider.live&&slider.live===slider.wanted&&slider.live===slider.saved&&slider.same,
  'Paused scene brightness applies during input and persists without replacing the active slider',slider);
 await evaluate('handlePlaybackCommand("play");ListeningStudio.set("stageStyle","spotlight");');await wait(500);assert(await evaluate('!audio.paused&&state.volume===0'),'Animation and stage work preserves actual music playback');
 report.frames=await evaluate('(async()=>{const samples=[];let before=performance.now();for(let i=0;i<30;i++){await new Promise(requestAnimationFrame);const n=performance.now();samples.push(n-before);before=n;}samples.sort((a,b)=>a-b);return{p95Ms:samples[Math.floor(samples.length*.95)],maxMs:samples.at(-1)};})()');
};
exports.restart=async({evaluate,assert})=>{assert(await evaluate('ListeningStudio.inspect().prefs.stageStyle==="spotlight"'),'New stage preference survives restart');assert(await evaluate('document.documentElement.style.getPropertyValue("--motion-mode")==="360ms"'),'Shared motion preference restores at startup');};

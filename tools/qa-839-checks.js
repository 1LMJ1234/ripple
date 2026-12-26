'use strict';
const fs=require('node:fs'),path=require('node:path'),asar=require('@electron/asar');
const expectedVersion=process.env.RIPPLE_QA_SOURCE_ROOT?JSON.parse(fs.readFileSync(path.join(process.env.RIPPLE_QA_SOURCE_ROOT,'package.json'),'utf8')).version:require('../package.json').version;
exports.run=async({evaluate,click,call,capture,assert,wait,report,out,root})=>{
 await wait(1100);
 assert(await evaluate('!!window.NavUI&&document.querySelectorAll("#panelTabs [data-panel-tab]").length===6'),'Six categories mount with navigation controls');
 const fixture=path.join(root,'tools/fixtures/audio/tone.wav');
 await evaluate(`(async()=>{state.tracks=await ripple.importAudioPaths(${JSON.stringify([fixture])});for(const track of state.tracks)track.userConfirmed=true;selectTrack(0,false,{deferEnrichment:true});renderTrackList();})()`);
 await evaluate('(async()=>{state.volume=0;applyMasterGain();audio.loop=true;setPlaybackIntent(true);await playAudio();})()');
 const trackBefore=await evaluate('state.tracks[state.current].id');
 const old=asar.extractFile(path.join(root,'dist/release-8.38.0/win-unpacked/resources/app.asar'),'src/index.html').toString(),start=old.indexOf('id="effectPanel"'),end=old.indexOf('</aside>',start);
 const ids=[...old.slice(start,end).matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 const missing=await evaluate(`(${JSON.stringify(ids)}).filter(id=>!document.getElementById(id))`);assert(!missing.length,'Every original 8.38 settings control remains mounted',missing);report.preservedControls=ids.length;
 await evaluate('state.mine.loaded=true;');
 for(const theme of ['light','dark']){
  await evaluate(`Appearance.set(${JSON.stringify(theme)});`);
  for(const view of ['player','library','online','mine']){
   await evaluate(`switchView(${JSON.stringify(view)});`);await wait(260);await click('#sidebarSettings');assert(await evaluate('document.querySelector("#effectPanel").classList.contains("open")'),'Persistent settings opens from '+view+' '+theme);await evaluate('closePanel();');assert(await evaluate('document.activeElement.id==="sidebarSettings"'),'Closing returns keyboard focus to original settings entry '+view+' '+theme);await capture(theme+'-'+view);
  }
  await evaluate('switchView("player");MusicSpace.setMode("stage");');await wait(350);await click('#sidebarSettings');assert(await evaluate('document.querySelector("#effectPanel").classList.contains("open")'),'Settings remains reachable in lyric stage '+theme);
  for(const tab of ['audio','listening','visual','playback','account','tools']){
   if(await evaluate('!document.querySelector("#panelTabs").getClientRects().length'))await click('#settingsBack');
   assert(await evaluate('document.querySelector("#panelTabs").scrollWidth<=document.querySelector("#panelTabs").clientWidth+2'),'Six categories fit panel width '+tab+' '+theme);
   await click(`#panelTabs [data-panel-tab="${tab}"]`);await wait(250);await capture(theme+'-settings-'+tab);
   assert(await evaluate(`state.panelTab===${JSON.stringify(tab)}&&UiLayout.inspect().destinations.length>0`),'Category has destinations '+tab+' '+theme);
   const destinations=await evaluate('UiLayout.catalog().filter(d=>d.tab===state.panelTab).map(d=>d.id)');
   for(const id of destinations){
    assert(await evaluate(`UiLayout.openDestination(${JSON.stringify(id)})`),'Reach settings '+id);await wait(180);
    assert(await evaluate(`!!document.querySelector(${JSON.stringify(id.slice(id.indexOf(':')+1))})?.getClientRects().length`),'Destination has visible content '+id);
    if(await evaluate('!!document.querySelector("#blindListening[open]")'))await evaluate('BlindListening.stop()');
    if(await evaluate('!!document.querySelector("#soundLab[open]")')){await click('#soundLabClose');await wait(220);}
   }
   await wait(220);
  }
  await evaluate('closePanel();MusicSpace.setMode("standard");switchView("library");');
 }
 assert(await evaluate('UiLayout.openDestination("interface:.backup-setting")'),'Legacy backup destination migrates');await wait(200);assert(await evaluate('state.panelTab==="tools"'),'Migrated destination uses tools');
 await evaluate('UiLayout.openDestination("interface:.lyric-layout-setting");');await wait(200);assert(await evaluate('state.panelTab==="listening"'),'Legacy lyrics destination migrates');
 await evaluate('UiLayout.openDestination("account:.privacy-shortcut-setting");');await wait(220);await click('#accountPrivateQuick');assert(await evaluate('document.querySelector("#privateListening").checked&&document.querySelector("[data-quick-setting=private]").getAttribute("aria-pressed")==="true"'),'Privacy shortcut shares existing setting');await click('[data-quick-setting="private"]');assert(await evaluate('!document.querySelector("#privateListening").checked'),'Quick privacy returns original state');
 await click('[data-quick-setting="words"]');assert(await evaluate('ListeningStudio.inspect().prefs.globalAppearance==="words"&&ListeningStudio.inspect().prefs.appearanceScope==="all"'),'Word coloring applies across modes');await click('[data-quick-setting="words"]');
 await click('[data-quick-setting="tray"]');assert(await evaluate('document.querySelector("#closeToTrayToggle").checked'),'Tray shortcut configures real integration');await click('[data-quick-setting="tray"]');
 await click('[data-quick-setting="mini"]');assert(await evaluate('localStorage.getItem("ripple-mini-player")==="1"'),'Mini player shortcut opens native window');await click('[data-quick-setting="mini"]');
 await click('[data-quick-setting="desktop"]');await wait(220);assert(await evaluate('state.desktopLyrics.visible'),'Desktop lyric shortcut opens native lyrics');await click('[data-quick-setting="desktop"]');
 await click('[data-quick-setting="stage"]');await wait(800);assert(await evaluate('MusicSpace.inspect().mode==="stage"&&!document.querySelector("#effectPanel").classList.contains("open")'),'Stage quick switch closes settings and enters real stage');
 await click('#sidebarSettings');await click('[data-quick-setting="stage"]');await wait(300);assert(await evaluate('MusicSpace.inspect().mode!=="stage"'),'Stage quick switch returns to listening mode');
 await evaluate('switchView("player");MusicSpace.setView("collage");');await wait(300);await click('#globalSettings');await evaluate('closePanel();');assert(await evaluate('document.activeElement.id==="globalSettings"'),'Hidden sidebar has a working settings fallback with keyboard return');await evaluate('MusicSpace.setView("single");MusicSpace.setMode("standard");');
 await evaluate('closePanel();switchView("library");');
 assert(await evaluate('document.querySelector("#versionNotice")!==null'),'First install displays dismissible update card');await click('#versionNotice button[aria-label]');assert(await evaluate(`localStorage.getItem("ripple-seen-version")===${JSON.stringify(expectedVersion)}&&!document.querySelector("#versionNotice")`),'Dismissal records current version');
 assert(await evaluate('[...document.querySelectorAll("#libraryView .library-tools summary")].some(n=>n.textContent.includes("视图"))&&![...document.querySelectorAll("#libraryView .library-tools summary")].some(n=>n.textContent.includes("分类与筛选"))'),'Library has one combined view menu');
 for(const layout of ['grid','collage','list']){
  await click(`#libraryView .browse-switch [data-browse-choice="${layout}"]`);await wait(350);await capture('library-'+layout);
  if(layout!=='list')assert(await evaluate('(()=>{const gallery=document.querySelector("#libraryView > .browse-gallery").getBoundingClientRect(),filter=document.querySelector(".library-explorer").getBoundingClientRect();return gallery.top>=filter.bottom&&gallery.height>=280;})()'),'Gallery keeps filters reachable '+layout);
 }
 await click('#librarySort');await click('#librarySortMenu [data-order="title"]');assert(await evaluate('state.libraryOrder.key==="title"'),'Merged view menu retains real library sorting');
 // The outer combined view menu remains open after its nested sort popover closes.
 if(await evaluate('!!document.querySelector("#libraryView .library-tools details[open]")'))await click('#libraryView .library-tools details[open] > summary');
 assert(await evaluate('document.querySelector("#libraryList .library-card").getBoundingClientRect().height>=180'),'Narrow library retains useful track list height');
 await click('.source-dropdown > summary');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});assert(await evaluate('!document.querySelector(".source-dropdown").open'),'Source menu supports Escape through existing menu system');
 await click('.source-dropdown > summary');await click('#librarySource [data-library-source="local"]');assert(await evaluate('state.librarySource==="local"&&document.querySelector(".source-dropdown summary").textContent.includes("本地")'),'Source dropdown preserves filter behavior');
 for(const command of ['listening-stats','smart-playlists','library-checkup']){await evaluate(`executeCommand(${JSON.stringify(command)});`);assert(await evaluate('!document.querySelector("#'+({'listening-stats':'statsStudio','smart-playlists':'smartStudio','library-checkup':'checkupStudio'}[command])+'").hidden'),'Command opens '+command);await evaluate('FeatureStudios.close(document.querySelector("#'+({'listening-stats':'statsStudio','smart-playlists':'smartStudio','library-checkup':'checkupStudio'}[command])+'"));');}
 await evaluate('for(let i=0;i<20;i++)switchView(["player","library","online","mine"][i%4]);switchView("library");');await wait(500);assert(await evaluate('UiMotion.status().active===0&&!document.querySelector(".motion-outgoing")'),'Rapid page changes settle without stale outgoing pages');
 await evaluate('switchView("player");MusicSpace.setMode("immersive");UiMotion.focusText("第一句","译文");UiMotion.focusText("最后一句","最后译文");');await wait(300);assert(await evaluate('document.querySelector("#focusLyricMain").textContent==="最后一句"&&!document.querySelector(".focus-line-outgoing")'),'Rapid focus line retargeting keeps latest text and releases old DOM');
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await evaluate('UiMotion.focusText("减少动态","同步");switchView("library");');assert(await evaluate('UiMotion.status().active===0&&!document.querySelector(".focus-line-outgoing")'),'Reduced motion updates correct state without animation');await call('Emulation.setEmulatedMedia',{features:[]});
 await capture('final-library');report.destinations=await evaluate('UiLayout.catalog()');
 report.focusBudget=await evaluate('(()=>{switchView("player");MusicSpace.setMode("immersive");const samples=[];for(let i=0;i<30;i++){const t=performance.now();UiMotion.focusText("镜头连续切句 "+i,"翻译 "+i);samples.push(performance.now()-t);}return{maxMs:Math.max(...samples),meanMs:samples.reduce((a,b)=>a+b)/samples.length,ghosts:document.querySelectorAll(".focus-line-outgoing").length};})()');
 assert(report.focusBudget.ghosts<=1,'Rapid lyric updates retain at most one outgoing line',report.focusBudget);
 const settleMs=await evaluate('Math.max(UiMotion.timing("mode"),UiMotion.timing("artwork"),UiMotion.timing("lyric"))+60');
 await wait(settleMs);assert(await evaluate('UiMotion.status().active===0'),'Finite transitions leave no active UI animations',{deadlineMs:settleMs,status:await evaluate('UiMotion.status()'),animations:await evaluate('document.getAnimations().map(a=>({target:a.effect?.target?.id||a.effect?.target?.className,state:a.playState,time:a.currentTime,duration:a.effect?.getTiming().duration}))')});
 report.presentationFrames=await evaluate('(async()=>{const samples=[],tasks=[];const observer=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(e=>e.duration)));observer.observe({entryTypes:["longtask"]});let previous=performance.now();try{for(let i=0;i<30;i++){if(i%8===0)UiMotion.focusText("连续镜头字幕 "+i,"同一媒体时钟");await new Promise(r=>requestAnimationFrame(r));const now=performance.now();samples.push(now-previous);previous=now;}await new Promise(r=>setTimeout(r,60));}finally{observer.disconnect();}samples.sort((a,b)=>a-b);return{p95FrameMs:samples[Math.floor(samples.length*.95)],maxFrameMs:samples.at(-1),longTasksOver50ms:tasks.length,maxLongTaskMs:Math.max(0,...tasks)};})()');
 await wait(300);assert(await evaluate('UiMotion.status().active===0'),'Measured lyric transitions settle after frame sampling');
 assert(await evaluate('state.tracks[state.current].id')===trackBefore&&await evaluate('!audio.paused&&state.volume===0'),'Navigation, shortcuts and motion keep actual music playing');
};
exports.restart=async({evaluate,assert})=>{assert(await evaluate(`localStorage.getItem("ripple-seen-version")===${JSON.stringify(expectedVersion)}&&!document.querySelector("#versionNotice")`),'Dismissed update card stays closed after native restart');};

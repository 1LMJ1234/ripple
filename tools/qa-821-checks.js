'use strict';
module.exports=async({evaluate,call,click,capture,assert,wait,report})=>{
  await evaluate('ListeningStudio.closeMenu();setPlaybackIntent(false);audio.pause();state.autoHide=false;setFocusHidden(false);');
  // Reproduce the one-song screenshot, then stress visual instances of two songs.
  await evaluate('window.__821queue=[...state.playQueue];replacePlayQueue([]);await ListeningDesign.go("collage");MusicSpace.focusCurrent(true);');
  const point=await evaluate('(()=>{const r=document.querySelector(".queue-poster").getBoundingClientRect();return{x:r.x+r.width*.5,y:r.y+r.height*.5}})()');
  // Enter beyond the intentional 24 px post-flight hover lock, then return.
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x-80,y:point.y});await call('Input.dispatchMouseEvent',{type:'mouseMoved',...point});await wait(420);
  await capture('821-single-queue');
  assert(await evaluate('document.querySelectorAll(".queue-poster").length===1&&document.querySelectorAll(".queue-poster.expanded").length===1'),'A one-song queue never repeats an entire wall of playback controls',await evaluate('({space:MusicSpace.inspect(),expanded:document.querySelectorAll(".queue-poster.expanded").length,hit:document.elementFromPoint('+point.x+','+point.y+')?.outerHTML.slice(0,200)})'));
  assert(await evaluate('(()=>{const r=document.querySelector(".queue-poster.expanded").getBoundingClientRect(),b=document.querySelector(".queue-poster.expanded [data-poster-play]").getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&Math.abs(r.left+r.width/2-innerWidth/2)<2&&b.left>=0&&b.right<=innerWidth})()'),'A single cover centres independently of the previous periodic wall camera');
  assert(await evaluate('getComputedStyle(document.querySelector("#focusLyric")).display==="none"'),'The collage hides the old immersive caption outside the selected cover');
  await evaluate('replacePlayQueue([state.tracks.find(t=>t.id!==state.tracks[state.current].id).id]);MusicSpace.focusCurrent(true);');
  const p=await evaluate('(()=>{const r=document.querySelector(".queue-poster.current").getBoundingClientRect();return{x:r.x+r.width*.5,y:r.y+r.height*.4}})()');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x-30,y:p.y});await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await wait(400);
  assert(await evaluate('document.querySelectorAll(".queue-poster.expanded").length<=1&&[...document.querySelectorAll(".queue-poster:not(.expanded)")].every(n=>n.querySelector(".poster-details").hidden)'),'Only the physical selected poster expands, even when its song has periodic copies');
  assert(await evaluate('[...document.querySelectorAll(".queue-poster:not(.expanded)")].every(n=>getComputedStyle(n).borderTopWidth==="0px"&&getComputedStyle(n).borderRadius==="0px")'),'Neighbouring queue covers tessellate without frames or gaps');
  await capture('821-seamless-queue');await evaluate('replacePlayQueue(window.__821queue);delete window.__821queue;');
  await evaluate('ListeningStudio.openMenu("spaces");');
  assert(await evaluate('document.querySelectorAll("#studioMenu .studio-option").length===6&&!document.querySelector("#effectPanel").classList.contains("open")'),'Music-space entry contains only six listening destinations');await capture('821-space-picker');await evaluate('ListeningStudio.closeMenu();');
  const lines=[{t:0,text:'葡萄成熟时 — 陈奕迅 (Eason Chan)'},{t:4,text:'风越过山海，光留在你的声音里'},{t:7,text:'听见下一句话'}];
  await evaluate(`await ListeningDesign.go('immersive');setLyrics(${JSON.stringify(lines)},'');ListeningStudio.set('appearanceScope','all');ListeningStudio.set('globalAppearance','characters');MusicSpace.seek(.5);updateLyricsDisplay();ListeningStudio.frame();`);
  assert(await evaluate('(()=>{const n=document.querySelector("#focusLyricMain"),r=n.getBoundingClientRect();return n.textContent==="葡萄成熟时 — 陈奕迅 (Eason Chan)"&&r.width>r.height*3&&[...n.children].every(s=>getComputedStyle(s).display==="inline")&&[...n.children].some(s=>Number(s.style.opacity)<1)})()'),'Title, artist and Latin text reveal horizontally without per-character line breaks');
  await capture('821-horizontal-reveal');
  await evaluate('ListeningStudio.set("globalAppearance","highlight");MusicSpace.seek(.3);ListeningStudio.frame();');
  assert(await evaluate('(()=>{const s=[...document.querySelector("#focusLyricMain").children];return s.some(n=>n.style.textShadow!=="none")&&s.some(n=>Number(n.style.opacity)===0)})()'),'Highlight is staggered per character with a transient glow');
  await evaluate('MusicSpace.seek(3.8);ListeningStudio.frame();');
  assert(await evaluate('[...document.querySelector("#focusLyricMain").children].every(n=>n.style.opacity==="1"&&n.style.textShadow==="none")'),'The highlight dissipates after entry instead of remaining on the whole line');
  await evaluate('ListeningStudio.set("globalAppearance","characters");MusicSpace.seek(4.5);updateLyricsDisplay();ListeningStudio.frame();');
  assert(await evaluate('document.querySelector("#focusLyricMain").textContent==="风越过山海，光留在你的声音里"'),'Changing lyric lines clears old reveal spans');
  await evaluate('ListeningStudio.set("globalAppearance","normal");await ListeningDesign.go("lyrics");MusicSpace.setStyle("fan");MusicSpace.seek(4.2);updateLyricsDisplay();ListeningStudio.resume();ListeningStudio.frame();');await wait(550);
  assert(await evaluate('MusicSpace.inspect().style==="fan"&&new Set([...document.querySelectorAll(".lyric-line")].map(n=>n.style.getPropertyValue("--fan-angle"))).size>1'),'Fan lyrics have an actual arc while retaining the scroll container');await capture('821-fan-reading');
  await evaluate('ListeningStudio.openMenu("歌词排版");');
  assert(await evaluate('document.querySelector("#effectPanel").classList.contains("open")&&document.querySelector("#studioMenu").closest("#effectPanel")&&state.panelTab==="listening"'),'Reading typography lives in the right settings drawer');await capture('821-reading-settings');await evaluate('ListeningStudio.closeMenu();');
  const typography=[];
  for(const style of ['reading','poetry','performance','compact','centered','manuscript','fan','editorial']){
    await evaluate(`MusicSpace.setStyle(${JSON.stringify(style)});ListeningStudio.frame();`);
    typography.push(await evaluate('(()=>{const e=document.querySelector(".lyric-line.active"),s=getComputedStyle(e);return{mode:MusicSpace.inspect().style,font:s.fontSize,family:s.fontFamily,align:s.textAlign,padding:s.paddingTop,border:s.borderLeftWidth}})()'));
  }
  assert(new Set(typography.map(s=>s.mode)).size===8&&new Set(typography.map(s=>s.family+s.align+s.padding+s.border)).size>=7,'All eight reading layouts have distinct visible typographic identities',typography);
  await evaluate('switchView("library",{transition:false});ListeningStudio.openMenu("选歌与切换");');
  assert(await evaluate('![...document.querySelectorAll("#studioMenu strong")].some(n=>["聚焦正在播放","切歌自动聚焦"].includes(n.textContent))'),'Library settings hide controls owned only by the queue camera');
  await evaluate('ListeningStudio.closeMenu();switchView("player",{transition:false});ListeningStudio.openMenu("选歌与切换");');
  await evaluate('ListeningStudio.closeMenu();await ListeningDesign.go("collage");ListeningStudio.openMenu("选歌与切换");');
  await click('#studioMenu .studio-option');
  const destination=await evaluate('[...document.querySelectorAll("#studioMenu .studio-option")].findIndex(n=>n.querySelector("strong").textContent==="沉浸")');
  await click('#studioMenu .studio-option:nth-child('+(destination+1)+')');
  assert(await evaluate('document.querySelector("#collageOutcome").value==="immersive"&&localStorage.getItem("ripple-collage-outcome")==="immersive"'),'Immersive destination persists a valid select value');
  await evaluate('ListeningStudio.closeMenu();document.querySelector("#collageOutcome").value="stay";document.querySelector("#collageOutcome").dispatchEvent(new Event("change"));');
  await evaluate('await ListeningDesign.go("vinyl");ListeningStudio.openMenu();');
  assert(await evaluate('![...document.querySelectorAll("#studioMenu strong")].some(n=>["歌词排版","舞台镜头"].includes(n.textContent))'),'Vinyl mode hides reading and camera settings that do not affect it');await evaluate('ListeningStudio.closeMenu();');
  let deckLight,deckDark;report.stage821=[];
  for(const theme of ['light','dark']){
    await evaluate(`Appearance.set(${JSON.stringify(theme)});`);const deck=await evaluate('getComputedStyle(document.querySelector("#chassis stop")).stopColor');if(theme==='light')deckLight=deck;else deckDark=deck;
    await evaluate('openPanel("visual");UiLayout.reveal(".scenes");');await wait(220);
    const palette=await evaluate('(()=>{const p=document.querySelector("#effectPanel"),s=document.querySelector(".scenes"),cards=[...s.querySelectorAll(".scene")];return{theme:document.documentElement.dataset.theme,panel:getComputedStyle(p).backgroundColor,section:getComputedStyle(s).backgroundColor,text:cards.map(n=>getComputedStyle(n.querySelector("span")||n).color),visible:[...p.querySelectorAll(":scope > [data-panel-section]")].filter(n=>n.getClientRects().length).length}})()');
    assert(palette.visible===1&&palette.text.every(c=>c!=='rgba(0, 0, 0, 0)'),'The right drawer displays one themed subsection at a time '+theme,palette);await capture('821-'+theme+'-scene-settings');await evaluate('closePanel();await ListeningDesign.go("stage");');
    for(const style of ['kinetic','orbit','ribbon','horizon','dusk','poem','cinema','chat']){
      await evaluate(`ListeningStudio.set('stageStyle',${JSON.stringify(style)});MusicSpace.seek(4.8);RoomExperience.stageFrame();`);await wait(130);
      const shot=await evaluate('(()=>{const s=document.querySelector("#performanceStage").getBoundingClientRect(),n=document.querySelector(ListeningStudio.inspect().prefs.stageStyle==="chat"?"#chatStage":"#performanceLine"),r=n.getBoundingClientRect();return{style:ListeningStudio.inspect().prefs.stageStyle,stage:{x:s.x,y:s.y,width:s.width,height:s.height},line:{left:r.left,right:r.right,top:r.top,bottom:r.bottom},transform:getComputedStyle(document.querySelector("#cameraWorld")).transform,border:getComputedStyle(document.querySelector("#chatStage")).borderTopWidth}})()');
      assert(shot.stage.width>0&&shot.stage.height>0&&shot.line.left>=shot.stage.x-12&&shot.line.right<=shot.stage.x+shot.stage.width+12&&shot.line.top>=shot.stage.y-12&&shot.line.bottom<=shot.stage.y+shot.stage.height+12,'Camera content fits safe margins '+theme+' '+style,shot);
      if(style==='chat')assert(shot.border==='0px','Chat atmosphere has no outer panel boundary '+theme);
      report.stage821.push({theme,...shot});await capture('821-'+theme+'-'+style);
    }
  }
  assert(deckLight!==deckDark,'The actual SVG chassis changes between champagne and graphite with the theme',{deckLight,deckDark});
  await evaluate('ListeningStudio.set("stageStyle","kinetic");MusicSpace.seek(4.8);RoomExperience.stageFrame();window.__cameraPose=document.querySelector("#cameraWorld").style.cssText+document.querySelector("#performanceStage").style.cssText;');await wait(240);await evaluate('RoomExperience.stageFrame();');
  assert(await evaluate('window.__cameraPose===document.querySelector("#cameraWorld").style.cssText+document.querySelector("#performanceStage").style.cssText'),'Paused 3D camera remains fixed to the real song clock');
  await evaluate('ListeningStudio.set("cameraStrength",0);RoomExperience.stageFrame();');
  assert(await evaluate('document.querySelector("#performanceStage").style.getPropertyValue("--camera-yaw")==="0deg"'),'Static camera setting really disables the camera orbit');
  await evaluate('ListeningStudio.set("cameraStrength",.65);showStreamLoading("下一首音源",state.tracks.find(t=>t.id!==state.tracks[state.current].id));');
  assert(await evaluate('document.querySelector("#streamLoadingArt").src===RecordArt.artwork(state.tracks.find(t=>t.id!==state.tracks[state.current].id))'),'Pending-source artwork belongs to the requested next song');
  await wait(250);
  await click('#streamLoadingCancel');
  await evaluate('showStreamLoading("测试音源 · 正在接入");');await wait(150);
  assert(await evaluate('document.querySelector("#streamLoading").getAttribute("aria-busy")==="true"&&document.querySelector("#streamLoadingArt").src===RecordArt.artwork(state.tracks[state.current])'),'Audio-source loading uses the current cover and the real pending-operation state');await capture('821-source-loading');await click('#streamLoadingCancel');
  assert(await evaluate('!document.querySelector("#streamLoading").classList.contains("show")&&!state.activeStreamOperationId'),'Native loading cancellation still clears the actual request');
  await evaluate('ListeningStudio.set("appearanceScope","mode");ListeningStudio.set("fontSize",120);MusicSpace.setStyle("reading");');
};

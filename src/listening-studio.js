/* Listening preferences, lyric camera and keyboard ownership. No extra audio. */
(() => {
  'use strict';
  const key='ripple-listening-studio-v1';
  let saved;try{saved=JSON.parse(localStorage.getItem(key)||'{}');}catch{saved={};}
  const prefs={lyricHierarchy:'even',scenePolicy:'immersive',sceneModes:{},appearance:{},fontSize:100,lineSpace:100,alignment:'layout',translation:true,stageStyle:'aurora',auroraPalette:'cover',stageImpact:1.15,cameraShot:'follow',stageMood:'manual',pvImpact:1,pvStyle:'script',...saved};
  if(!prefs.appearanceScope&&!Object.keys(prefs.appearance||{}).length){prefs.appearanceScope='all';prefs.globalAppearance=saved?'words':'veil';}
  if(prefs.stageStyle==='narrative')prefs.stageStyle='city_lights';
  if(!StageCatalog.find(prefs.stageStyle))prefs.stageStyle='aurora';
  prefs.stagePool=StageCatalog.normalizePool(prefs.stagePool);
  let activeStageStyle=prefs.stageStyle, stageTrackGeneration=-1, stageTrackId, songStage=null;
  const stageStyle=()=>activeStageStyle;
  const songProfiles=()=>prefs.songStages&&typeof prefs.songStages==='object'&&!Array.isArray(prefs.songStages)?prefs.songStages:{};
  const currentTrackId=()=>state.tracks[state.current]?.id;
  function savedSongStage(){
    const id=currentTrackId(),profiles=songProfiles();
    const saved=id&&Object.hasOwn(profiles,id)?profiles[id]:null;
    if(!saved||!StageCatalog.find(saved.style))return null;
    const companions=LyricPresentation.companionLayouts.some(([key])=>key===saved.companions)?saved.companions:undefined;
    const subtitleLayout=LyricPresentation.hasSceneSubtitleLayout(saved.subtitleLayout)
      ?saved.subtitleLayout:undefined;
    return {style:saved.style,companions,subtitleLayout,
      subtitlePreview:typeof saved.subtitlePreview==='boolean'?saved.subtitlePreview:undefined,
      translation:typeof saved.translation==='boolean'?saved.translation:undefined,
      subtitleSimultaneous:typeof saved.subtitleSimultaneous==='boolean'?saved.subtitleSimultaneous:undefined};
  }
  function stageCompanions(style=stageStyle()){
    const layout=(songStage?.style===style&&songStage.companions)||modeLyrics('stage',style).companions;
    return LyricPresentation.companionLayouts.some(([id])=>id===layout)?layout:'translation';
  }
  function sceneCaptionPrefs(id){
    if(mode()!=='stage'||songStage?.style!==id)return {};
    return Object.fromEntries(['subtitleLayout','subtitlePreview','translation','subtitleSimultaneous']
      .filter(key=>songStage[key]!==undefined).map(key=>[key,songStage[key]]));
  }
  function editSceneCaption(id,key,value){
    if(mode()!=='stage'||songStage?.style!==id||!['subtitleLayout','subtitlePreview','translation','subtitleSimultaneous'].includes(key))return false;
    songStage={...songStage,[key]:value};
    return true;
  }
  function rememberSongStage(remove=false){
    const id=currentTrackId();
    if(!id)return;
    const style=stageStyle(),scene=NarrativeScenes.settings[style];
    const profile={style,companions:stageCompanions(),...scene&&{
      subtitleLayout:scene.subtitleLayout,subtitlePreview:scene.subtitlePreview,translation:scene.translation,
      subtitleSimultaneous:scene.subtitleSimultaneous,...sceneCaptionPrefs(style)
    }};
    const entries=Object.entries(songProfiles()).filter(([key])=>key!==id);
    if(!remove)entries.push([id,profile]);
    prefs.songStages=Object.fromEntries(entries.slice(-256));
    songStage=remove?null:profile;
    persist();
    renderMenu();
    scheduleRenderTick();
    toast(remove?'已取消记住本曲演出':'已记住本曲演出');
  }
  function syncSongStage(refresh=false){
    const generation=state.trackSelectionGeneration;
    if(!refresh&&generation===stageTrackGeneration)return false;
    stageTrackGeneration=generation;
    const id=currentTrackId();
    if(!refresh&&stageTrackId===id)return false;
    stageTrackId=id;
    songStage=savedSongStage();
    const automatic=prefs.stageShuffle===true&&id&&!songStage
      ?StageCatalog.drawFromPool(prefs.stagePool,stageStyle()):null;
    const style=songStage?.style||automatic||prefs.stageStyle;
    if(style===stageStyle())return false;
    set('stageStyle',style,true);
    return true;
  }
  const paths=new Map(Object.entries(saved?.menuPaths||{}));
  let ready=false,lastLine=-2,follow=true,scrollDrag=null,readingScroll=null,stageKey='',chatKey='',effectKey='',lastLayout='',menuPath=[],panel=null,sectionTabs=null,menuKind='settings',menuStamp='',fanKey='';
  const stageNodes=new Map();let sceneKey='',lyricRevision=0,cameraPose=null;
  const decorationCache=new WeakMap();
  let stagePreview=null,folioStage=LyricLayoutStage.create(),folioOptions=null;
  const pvCaptionInventories=new WeakMap(),pvCaptionFrames=new WeakMap();
  let transportPreviewing=false;
  const directionMixer=StageDirection.retarget();
  let cameraTrack=-1,cameraHasLyrics=false,cameraOutgoing=null,cameraEntrance=null,cameraSeek=false,moodRevision=-1,songMood=StageDirection.mood([]);
  let readingDecoration=null,echo=null,readingSeek=false,chatScroll=null,chatFollow=true,chatDrag=null,stageGroup='all';
  let readingFind=null;
  const isBookStyle=id=>['bound_book','lyric_book','lyric_paper'].includes(id);
  const book=()=>isBookStyle(stageStyle());
  const isScenicStyle=id=>StageCatalog.find(id)?.group==='scenic';
  const independent=()=>book()||LyricScenes.has(stageStyle())||LyricLayoutStage.has(stageStyle())||['aurora','pv','spotlight','duet','wave','prism','halo','letterpress'].includes(stageStyle());
  const mode=()=>state.activeView!=='player'?state.activeView:MusicSpace.view==='collage'?'collage':MusicSpace.mode;
  const settingsMode=()=>state.lyricStage&&state.activeView==='player'?'lyrics':mode();
  const route=()=>MusicSpace;
  const persist=()=>localStorage.setItem(key,JSON.stringify(prefs));
  const reduced=()=>!motionAllowed()||document.hidden;
  const escape=s=>escapeHtml(String(s||''));
  const lyricSettingsKey=(id,style=stageStyle())=>id==='stage'&&(isBookStyle(style)||LyricLayoutStage.has(style))?style:id;
  const modeLyrics=(id=mode(),style=stageStyle())=>prefs.modeLyrics?.[lyricSettingsKey(id,style)]||{};
  const modeFont=(id=mode())=>LYRIC_FONTS[modeLyrics(id).font]?.family;
  const fontWeight=id=>[400,500,600,700].includes(modeLyrics(id).weight)?modeLyrics(id).weight:null;
  function typography(root,id){
    const family=modeFont(id),weight=fontWeight(id);
    root.style.setProperty('--mode-lyric-family',family||'initial');
    root.style.setProperty('--mode-lyric-weight',weight||'');
    root.toggleAttribute('data-mode-lyric-font',Boolean(family));
    root.toggleAttribute('data-mode-lyric-weight',Boolean(weight));
    if(family)LyricPresentation.fontVersion(family);
  }
  const fontSize=(id=mode())=>modeLyrics(id).size??(['lyrics','stage'].includes(id)?prefs.fontSize:100);
  const hierarchy=(id=mode())=>modeLyrics(id).hierarchy??prefs.lyricHierarchy;
  const sharedAppearance=()=>prefs.appearanceScope==='all'?(prefs.globalAppearance||'normal'):'normal';
  const handoffStyle=()=>['glide','cut'].includes(prefs.lyricHandoff)?prefs.lyricHandoff:'overlap';
  const appearance=(id=mode(),style=stageStyle())=>modeLyrics(id,style).appearance||(id==='stage'&&LyricLayoutStage.defaultMotion(style))||(prefs.appearanceScope==='all'?(prefs.globalAppearance||'normal'):(prefs.appearance[id]||(id==='stage'&&['aurora','pv'].includes(style)?'highlight':'normal')));
  function setModeLyric(name,value){
    const id=settingsMode(),options={...modeLyrics(id),[name]:value};
    set('modeLyrics',{...prefs.modeLyrics,[lyricSettingsKey(id)]:options});
  }
  const selectedScenicStage=()=>mode()==='stage'&&isScenicStyle(stageStyle())?stageStyle():null;
  const scenicStage=()=>NarrativeCore.ids.includes(selectedScenicStage())?selectedScenicStage():null;
  const supportsBackdrop=id=>['standard','immersive','lyrics','vinyl','collage'].includes(id) ||
    id==='stage'&&(LyricLayoutStage.has(stageStyle())||!independent()&&!scenicStage());
  const backdropStyle=id=>modeLyrics(id).backdrop||'cover';
  function scenePalette(){
    const choice=backdropStyle(state.lyricStage?'lyrics':mode());
    return choice==='off'?null:DailyLight.colorsFor(state.tracks[state.current],THEMES[state.theme]||THEMES.aurora,choice==='cover');
  }
  function backgroundFrame({time,index},now,wallpaperOnly,sceneOwnsBackground){
    const id=state.lyricStage?'lyrics':mode(), choice=backdropStyle(id);
    const native=id==='immersive'&&sceneAllowed()&&NarrativeCore.ids.includes(state.scene);
    DailyLight.frame(ready&&id==='standard'&&state.mode==='lite'&&state.activeView==='player'&&!wallpaperOnly&&!state.wallpaper&&
      !sceneOwnsBackground&&!sceneAllowed()&&choice!=='off',now,state.tracks[state.current],choice,prefs.dailyLight,THEMES[state.theme]||THEMES.aurora);
    if (!ready||document.hidden||id!=='lyrics'&&(wallpaperOnly||native||sceneOwnsBackground)||choice==='off'||!supportsBackdrop(id)) {
      LyricBackdrop.frame(null);
      return;
    }
    const host=id==='lyrics'?$('#lyricStageBg'):$('#playerView');
    const track=state.tracks[state.current], line=state.lyrics[index];
    const length=line?ListeningEngine.cuePacing(line,state.lyrics[index+1]).duration:0;
    const age=line?Math.max(0,time-line.t):1;
    const fade=Math.min(.68,length*.46);
    const arrival=fade>=.1?Math.sin(Math.PI*Math.min(1,age/fade)):0;
    LyricBackdrop.frame(host,id==='stage'&&stageStyle()==='folio_voice'?'ink':id,choice==='cover'?track?.coverUrl||'':'',THEMES[state.theme]||THEMES.aurora,now,
      {time,arrival,quiet:reduced(),lightTheme:Appearance.resolved==='light',energy:state.playing?ScenePulse.material().energy:0,
        field:SoundLab.visual(),passage:state.visualFeatures?.passage});
  }
  const sceneSettings=()=>scenicStage()||(mode()==='immersive'&&document.body.classList.contains('narrative-active')&&state.scene===$('#sceneLyricOptions')?.dataset.scene?state.scene:null);
  function sceneAllowed(){if(window.CreativeStudio?.sceneRequested())return true;const m=mode();if(scenicStage())return true;if(m==='stage'&&independent())return false;return prefs.scenePolicy==='all'||prefs.scenePolicy==='immersive'&&m==='immersive'||prefs.scenePolicy==='custom'&&prefs.sceneModes[m]===true;}
  function animating(){
    if(state.lyricStage&&follow&&(readingScroll||echo&&!echo.settled))return true;
    const onStage=state.activeView==='player'&&mode()==='stage';
    if(onStage&&state.draggingSeek)return true;
    if(onStage&&stageStyle()==='pv')return PVStage.animating()||!audio.paused&&!reduced();
    return !!chatScroll||AuroraStage.animating()||PrismStage.animating()||onStage&&directionMixer.active
      ||!audio.paused&&state.activeView==='player'&&(onStage||appearance()!=='normal');
  }
  function set(name,value,fromSong=false,entering=false){
    if(name==='stageStyle'&&!StageCatalog.find(value))return;
    const stage=$('#performanceStage');
    const swap=name==='stageStyle'&&stageStyle()!==value&&stage&&!stage.hidden&&state.activeView==='player';
    const pictureSwap=swap&&LyricScenes.has(stageStyle())&&LyricScenes.has(value);
    const enabled=swap&&!reduced();
    if(pictureSwap)SceneTransitions.cancelStage();
    else if(swap){
      const layer=folioStage,options=folioOptions;
      const source=options&&LyricLayoutStage.has(stageStyle())&&layer.surface?{
        node:layer.surface,dispose:layer.destroy,
        paint:cue=>layer.render(stage,{...options,...cue,seeking:true},decorate)
      }:null;
      if(SceneTransitions.prepareStage(stage,enabled&&!book()&&!isBookStyle(value),source))folioStage=LyricLayoutStage.create();
      if(NarrativeCore.ids.includes(stageStyle())||NarrativeCore.ids.includes(value)){
        SceneTransitions.prepare([$('#monolithVisualizer'),$('#cyberVisualizer'),$('#visualizer')],enabled&&state.wallpaperLayerMode!=='wallpaper');
      }
    }
    if(name==='stageStyle'){
      activeStageStyle=value;
      if(!fromSong){
        stageTrackGeneration=state.trackSelectionGeneration;
        stageTrackId=currentTrackId();
        if(songStage?.style!==value)songStage=null;
        if(!isScenicStyle(value))prefs.regularStage=value;
      }
    }
    if(!fromSong){prefs[name]=value;persist();}
    state.lastDraw=0;state.nextRenderAt=0;scheduleRenderTick();
    effectKey='';stageKey='';chatKey='';
    // go() commits and synchronizes the target in one layout. Avoid a full
    // refresh of the outgoing space just before its snapshot is taken.
    if(entering)return;
    // Illustrated stages share routing, font controls and the transport.
    // Publish the latest selection, then make one layout at the next media frame.
    if(pictureSwap){
      document.body.dataset.studioStage=value;
      stage.dataset.studioStyle=value;
      const label=$('#spaceMenuLabel');
      if(label)label.textContent=StageCatalog.find(value).label;
      if(SceneRegistry.sync()){
        if($('#effectPanel').classList.contains('open'))syncSceneCuration();
        else {SceneRegistry.syncFavorite();syncSceneDirectorControls();}
      }
      if(panel&&!panel.hidden){
        if(menuKind==='spaces'&&menuPath.at(-1)==='场景舞台'){
          for(const row of panel.querySelectorAll('.studio-option[data-direction-preview]')){
            const selected=row.dataset.directionPreview===value;
            row.setAttribute('aria-pressed',String(selected));
            row.querySelector('.option-mark').textContent=selected?'✓':'';
          }
          menuStamp='';
        }else renderMenu();
      }
      return;
    }
    sync();frame();stageFrame();
    if(swap){
      const family=modeFont('stage');
      const scenic=NarrativeCore.ids.includes(value);
      SceneTransitions.startStage(stage,enabled,()=>{
        if(scenic)return state.wallpaperLayerMode==='wallpaper'||NarrativeScenes.frameReady(value);
        if(LyricLayoutStage.has(value)&&folioStage.surface?.dataset.layout!==value)return false;
        return !family||LyricPresentation.fontVersion(family)>0;
      });
    }
  }
  function sync(){
    if(!ready)return;
    if(mode()!=='stage')chatScroll=null;
    document.body.dataset.scenePolicy=prefs.scenePolicy;document.body.classList.toggle('studio-scene-off',!sceneAllowed());
    document.body.dataset.lyricAppearance=appearance();document.body.dataset.studioStage=stageStyle();
    document.body.style.setProperty('--studio-mode-lyric-scale',fontSize()/100);
    const root=$('#lyricStage');root.style.setProperty('--reading-size',fontSize('lyrics')/100);root.style.setProperty('--reading-space',prefs.lineSpace/100);root.dataset.align=prefs.alignment;
    $('#readingFollow').hidden=follow;$('#readingFollow').textContent='回到当前句';
    const policy=$('#scenePolicySelect');
    if(policy){policy.value=prefs.scenePolicy;$('#scenePolicyModes').hidden=prefs.scenePolicy!=='custom';}
    const spaceLabel=$('#spaceMenuLabel');
    if(spaceLabel){
      const name=route().view==='collage'?'拼贴空间':StageCatalog.find(selectedScenicStage())?.label||
        (mode()==='immersive'&&sceneAllowed()&&state.wallpaperLayerMode!=='wallpaper'?window.SceneRegistry?.byId.get(state.scene)?.name:null)||'音乐空间';
      if(spaceLabel.textContent!==name)spaceLabel.textContent=name;
    }
    window.SceneRegistry?.syncSteps?.();
    const m=mode();for(const id of ['lyricScaleImmersive','lyricScaleLite'])$('#'+id)?.closest('.setting')?.removeAttribute('hidden');
    typography(document.body,m);
    typography(root,'lyrics');
    const typographyMode=settingsMode();
    $('#modeLyricTypeface').hidden=Boolean(sceneSettings());
    $('#modeLyricFont').value=modeFont(typographyMode)?modeLyrics(typographyMode).font:'shared';
    $('#modeLyricWeight').value=fontWeight(typographyMode)||'';
    $('.lyric-font-setting')?.removeAttribute('hidden');
    $('#performanceStage').dataset.studioStyle=stageStyle();
    if(window.SceneRegistry?.sync())syncSceneCuration();
    AuroraStage.sync(m==='stage'&&stageStyle()==='aurora',reduced());
    PVStage.sync(m==='stage'&&stageStyle()==='pv',reduced());
    LyricScenes.sync($('#performanceStage'),m==='stage'?stageStyle():null);
    PrismStage.sync(m==='stage'&&['prism','halo','letterpress'].includes(stageStyle()),reduced());
    $('#pvStageCaption').hidden=m!=='stage'||stageStyle()!=='pv';
    const destination=$('#collageDestination');if(destination){destination.hidden=mode()!=='collage';destination.textContent='选歌后 · '+({stay:'留在拼贴',standard:'标准',immersive:'沉浸',stage:'歌词舞台',lyrics:'歌词阅读',vinyl:'唱片室'}[localStorage.getItem('ripple-collage-outcome')||'stay']||'留在拼贴')+' ›';}
    $('#chatStage').hidden=stageStyle()!=='chat';
    const folio=LyricLayoutStage.has(stageStyle());
    if(m!=='stage'||!folio)folioStage.hide();
    const poem=$('#performanceStage .performance-poem');
    if(m!=='stage'||!book())BookStage.hide();
    poem.hidden=book()||folio||LyricScenes.has(stageStyle())||['chat','pv'].includes(stageStyle())||NarrativeCore.ids.includes(stageStyle());
    if(m!=='stage'||poem.hidden)resetCamera();
    $('#performanceStage .performance-planes').hidden=(book()||folio||LyricScenes.has(stageStyle())||['chat','pv'].includes(stageStyle())||NarrativeCore.ids.includes(stageStyle()));
    if(panel&&!panel.hidden)renderMenu();
  }
  function leave(keepScenePicker=false){
    chatScroll=null;chatDrag=null;readingScroll=null;lastLayout='';scrollDrag=null;
    resetCamera();SceneTransitions.cancelStage();
    if(keepScenePicker&&menuKind==='spaces'&&panel?.matches(':popover-open'))return;
    if(panel){if(panel.matches(':popover-open'))panel.hidePopover();panel.hidden=true;}
    menuPath=[];
  }
  function lyricsChanged(){chatFollow=true;chatScroll=null;lastLine=-2;echo=null;readingScroll=null;stageKey='';chatKey='';effectKey='';lyricRevision++;follow=!readingFind?.opened;readingFind?.lyricsChanged();document.querySelectorAll('[data-effect-stamp]').forEach(n=>delete n.dataset.effectStamp);}
  function resume(){readingFind?.close({focus:false,restore:false});follow=true;lastLine=-2;sync();readingFrame(true);}
  function pauseFollow(){follow=false;readingScroll=null;sync();}
  function readingTarget(body, lines, cue, anchor = .5) {
    const center = lines.offsetTop + cue.offsetTop + cue.offsetHeight / 2;
    return Math.max(0, Math.min(body.scrollHeight - body.clientHeight, center - body.clientHeight * anchor));
  }
  function createReadingFind(){
    const body=$('#lyricStageBody'),lines=$('#lyricLines'),panel=$('#lyricFind'),input=$('#lyricFindInput');
    const openButton=$('#lyricFindOpen'),previousButton=$('#lyricFindPrevious'),nextButton=$('#lyricFindNext'),playButton=$('#lyricFindPlay');
    const status=$('#lyricFindStatus'),matchText=$('#lyricFindMatch');
    const fields=[['text','原文'],['trans','译文'],['romanization','罗马音']];
    const fold=text=>LibrarySearch.fold(text).normalize('NFKD').replace(/\p{M}/gu,'');
    let source=null,generation=-1,indexed=[],hits=[],selection=-1,highlighted=null,wasFollowing=true,lastQuery='';
    function clearHighlight(){
      highlighted?.removeAttribute('data-find-current');
      highlighted=null;
    }
    function showHit(animate=false){
      const hit=hits[selection],row=hit&&lines.children[hit.index];
      clearHighlight();
      const selected=Boolean(row);
      const controls=hits.length>1;
      previousButton.disabled=nextButton.disabled=!controls;
      playButton.disabled=!selected;
      matchText.hidden=!selected;
      if(!selected){
        status.textContent=lastQuery?'没有匹配的歌词':source?.length?'':'暂无歌词';
        matchText.textContent='';
        return;
      }
      const target=Math.max(0,source[hit.index].t+ListeningTools.offset()/1000);
      status.textContent=`${selection+1} / ${hits.length} · ${formatTime(target)} · ${hit.label}`;
      matchText.textContent=hit.text;
      highlighted=row;
      row.dataset.findCurrent='';
      const anchor=Math.min(.82,.5+(panel.offsetHeight+10)/(2*Math.max(1,body.clientHeight)));
      body.scrollTo({top:readingTarget(body,lines,row,anchor),behavior:animate&&!reduced()?'smooth':'instant'});
    }
    function refresh(){
      if(panel.hidden||!state.lyricStage)return;
      if(generation!==state.trackSelectionGeneration){
        if(generation!==-1)input.value='';
        generation=state.trackSelectionGeneration;
      }
      const query=fold(input.value);
      if(source===state.lyrics&&query===lastQuery)return;
      if(source!==state.lyrics){
        source=state.lyrics;
        indexed=source.map(line=>fields.map(([field,label])=>({label,text:line[field],searchable:fold(line[field])})));
      }
      const previous=lastQuery===query?hits[selection]?.index:undefined;
      lastQuery=query;
      hits=[];
      if(query)for(const [index,entries] of indexed.entries()){
        const match=entries.find(entry=>entry.searchable.includes(query));
        if(match)hits.push({index,label:match.label,text:match.text});
      }
      const found=hits.findIndex(hit=>hit.index>=(previous??state.lyricIndex));
      selection=hits.length?Math.max(0,found):-1;
      showHit();
    }
    function move(direction){
      if(hits.length<2)return;
      selection=(selection+direction+hits.length)%hits.length;
      showHit(true);
    }
    function open(){
      if(!state.lyricStage)return;
      if(panel.hidden){
        wasFollowing=follow;
        panel.hidden=false;
        openButton.setAttribute('aria-expanded','true');
        pauseFollow();
        refresh();
      }
      input.focus({preventScroll:true});
      input.select();
    }
    function close({focus=true,restore=true}={}){
      if(panel.hidden)return;
      const searchHeight=panel.offsetHeight;
      clearHighlight();
      input.value='';
      source=null;indexed=[];hits=[];selection=-1;generation=-1;lastQuery='';
      panel.hidden=true;
      openButton.setAttribute('aria-expanded','false');
      if(restore&&wasFollowing){
        if(state.lyricStage)resume();
        else follow=true;
      }
      else if(restore&&state.lyricStage)body.scrollTop=Math.max(0,body.scrollTop-searchHeight);
      if(focus&&state.lyricStage)openButton.focus({preventScroll:true});
    }
    function play(){
      if(generation!==state.trackSelectionGeneration||source!==state.lyrics){refresh();return;}
      const hit=hits[selection];
      const track=currentTrackId();
      if(!hit||!track)return;
      const startSeconds=Math.max(0,source[hit.index].t+ListeningTools.offset()/1000);
      if(!ListeningTools.canSeek(startSeconds)){
        toast('当前音源暂时不能定位歌词');
        return;
      }
      if(window.SegmentBookmarks.play({trackId:track,startSeconds},true)){
        window.ParticleMotes?.lyricCue(highlighted?.querySelector('.studio-line'));
        close({restore:false});
        resume();
      }
    }
    openButton.onclick=()=>panel.hidden?open():close();
    previousButton.onclick=()=>move(-1);
    nextButton.onclick=()=>move(1);
    playButton.onclick=play;
    $('#lyricFindClose').onclick=()=>close();
    input.addEventListener('input',event=>{if(!event.isComposing)refresh();});
    input.addEventListener('compositionend',refresh);
    input.addEventListener('keydown',event=>{
      if(event.isComposing||event.keyCode===229||event.key!=='Enter')return;
      event.preventDefault();
      event.stopPropagation();
      if(event.ctrlKey||event.metaKey)play();
      else move(event.shiftKey?-1:1);
    });
    return {open,close,get opened(){return !panel.hidden;},lyricsChanged:()=>{if(!panel.hidden)queueMicrotask(refresh);}};
  }
  function readingFrame(force=false,sample){
    if(!state.lyricStage){readingScroll=null;lastLayout='';return;}
    const style=MusicSpace.style,time=sample?.time??MusicSpace.clock()-ListeningTools.offset()/1000;
    const body=$('#lyricStageBody'),lines=$('#lyricLines'),index=sample?.index??lyricIndexAt(time),layout=[style,fontSize('lyrics'),prefs.lineSpace,prefs.alignment,innerWidth,innerHeight].join('|');
    const seeking=audio.seeking||readingSeek,quiet=audio.paused||reduced();
    const changed=index!==lastLine||force||lastLayout!==layout||seeking;
    const continuous=!quiet&&!force&&!seeking&&lastLayout===layout&&lastLine>=0&&index===lastLine+1&&follow;
    const line=state.lyrics[index],next=state.lyrics[index+1];
    readingSeek=false;
    if(lines.style.transform!=='none')lines.style.transform='none';
    if(style==='echo'){
      if(changed){
        const active=lines.children[Math.max(0,index)];
        if(!active)return;
        readingScroll=null;
        echo?.previous?.removeAttribute('data-echo-previous');
        const previous=lines.children[index-1];
        if(previous)previous.dataset.echoPrevious='';
        const target=readingTarget(body,lines,active,.48);
        echo={previous,target,from:continuous?body.scrollTop:target,snap:!continuous,settled:false};
        lastLine=index;lastLayout=layout;
      }
      if(!echo||echo.settled)return;
      const motion=line?ListeningEngine.echoMotion(line,next,time,quiet||echo.snap)
        :{progress:1,echo:1,light:0};
      if(follow)body.scrollTop=echo.from+(echo.target-echo.from)*motion.progress;
      lines.style.setProperty('--echo-falloff',motion.echo.toFixed(3));
      lines.style.setProperty('--echo-focus',motion.light.toFixed(3));
      lines.style.setProperty('--echo-sweep',motion.progress.toFixed(3));
      echo.settled=motion.progress===1;
      return;
    }
    echo?.previous?.removeAttribute('data-echo-previous');echo=null;
    if(!follow)return;
    if(changed){
      const active=lines.children[Math.max(0,index)];
      readingScroll=null;
      lastLayout=layout;lastLine=index;
      if(!active)return;
      const from=body.scrollTop,target=readingTarget(body,lines,active);
      const pacing=ListeningEngine.cuePacing(line,next);
      const span=Math.min(.32,UiMotion.timing('artwork')/1000)*audio.playbackRate;
      const duration=Math.min(span,pacing.duration*.48);
      if(continuous&&line&&!pacing.instant&&duration>0&&Math.abs(target-from)>1){
        readingScroll={from,target,start:line.t,duration};
      }else{
        body.scrollTop=target;
      }
    }
    if(!readingScroll)return;
    const {from,target,start,duration}=readingScroll;
    const progress=quiet?1:Math.max(0,Math.min(1,(time-start)/duration));
    body.scrollTop=from+(target-from)*(1-(1-progress)**3);
    if(progress===1)readingScroll=null;
  }
  function decorate(node,line,time,next,previewKind,layoutStyle){
    if(!node||!line)return;
    const id=node.closest('#lyricStage')?'lyrics':mode(),kind=previewKind??appearance(id),scale=previewKind?'even':hierarchy(id),quiet=reduced(),aurora=!previewKind&&id==='stage'&&stageStyle()==='aurora',stamp=[state.tracks[state.current]?.id,line.t,line.text,kind,aurora,scale,layoutStyle].join('|'),cached=decorationCache.get(node);
    if(node.dataset.effectStamp===stamp&&cached?.stamp===stamp&&cached.words===line.words&&cached.next===next?.t&&cached.quiet===quiet&&cached.children===node.childElementCount&&(time===cached.time||cached.settled&&time>=cached.time))return;
    const base=ListeningEngine.reveal(line,time,next,kind,quiet),f=aurora&&kind==='highlight'&&!ListeningEngine.cuePacing(line,next).compact?{...base,...AuroraStage.glyphs(line,time,next,quiet)}:base;
    const sweeping=kind==='words'&&f.wordProgress.length>0;
    let spans=cached?.spans;
    if(!spans||node.dataset.effectStamp!==stamp||cached.children!==node.childElementCount||kind==='words'&&(cached.words!==line.words||cached.next!==next?.t)){
      node.dataset.effectStamp=stamp;
      const tokens=f.tokens;
      const focus=scale==='focus'?NarrativePen.emphasisFor(line.text):null;
      let offset=0;
      spans=ListeningEngine.mountInk(node,{tokens,groups:f.groups},'lyric-unit',(span,token)=>{
        const end=offset+Array.from(token).length;
        if(focus&&end>focus.offset&&offset<focus.offset+focus.count)span.classList.add('lyric-focus-unit');
        if(sweeping&&/\p{L}/u.test(token))span.dataset.sweepDir=ListeningEngine.textDirection(token);
        offset=end;
      });
      if(f.groups&&(scale==='focus'||['folio_voice','folio_frames'].includes(layoutStyle))){
        const roles=ListeningEngine.phraseRoles(ListeningEngine.inkPlan(line,next,'phrase'));
        [...node.children].forEach((outline,index)=>{if(roles[index]!=='plain')outline.dataset.phraseRole=roles[index];});
      }
    }
    if(cached?.spans!==spans){
      node.dir=f.direction||ListeningEngine.textDirection(line.text);
      LyricPresentation.tagLanguage(node,line.text);
      node.dataset.reveal=kind;
      node.style.setProperty('--lyric-foreground',node.closest('.queue-poster,.browse-poster')?'#fff':'var(--text-primary)');
    }
    if(node.dataset.timing!==f.label)node.dataset.timing=f.label;
    node.style.setProperty('--lyric-light',sweeping?f.wordProgress.reduce((s,n)=>s+n,0)/f.wordProgress.length:f.progress);
    spans.forEach((span,i)=>{
      const q=f.states[i]||{alpha:1,blur:0,y:0,glow:0},reveal=['characters','words','highlight','rise','mist'].includes(kind)&&!sweeping;
      if(kind==='ripple'){
        ListeningEngine.paintRipple(span,q);
        return;
      }
      if(ListeningEngine.isInk(kind)){
        const readable=layoutStyle==='folio_frames'?{...q,alpha:.56+.44*q.alpha,blur:q.blur*.56,y:q.y*.64}:q;
        ListeningEngine.paintInk(span,readable);
        return;
      }
      span.style.opacity=reveal?String(aurora?.18+.82*q.alpha:q.alpha):'1';span.style.filter=reveal?`blur(${(q.blur*(kind==='mist'?2:1)).toFixed(2)}px)`:'none';span.style.textShadow=q.glow>0?(aurora?`0 0 ${4+q.glow*13}px color-mix(in srgb,var(--aurora-a) ${Math.round(q.glow*65)}%,transparent),0 0 ${12+q.glow*22}px color-mix(in srgb,var(--aurora-b) ${Math.round(q.glow*40)}%,transparent)`:`0 0 ${5+q.glow*15}px rgba(var(--accent-rgb),${q.glow.toFixed(3)}),0 0 ${15+q.glow*20}px rgba(var(--accent-rgb),${(q.glow*.4).toFixed(3)})`):'none';
      span.style.translate=kind==='rise'?`0 ${q.y}px`:'none';span.style.color=kind==='highlight'?`color-mix(in srgb,${aurora?'var(--aurora-a)':'var(--accent)'} ${Math.round(q.glow*(aurora?24:100))}%,var(--lyric-foreground))`:'';
      if(sweeping)ListeningEngine.paintSweep(span,f.wordProgress[i]);
    });
    if(kind==='fade')node.style.opacity=.25+.75*f.entrance;else node.style.opacity='';
    decorationCache.set(node,{stamp,quiet,time,words:line.words,next:next?.t,children:node.childElementCount,spans,settled:f.entrance===1&&f.states.every(s=>s.alpha===1&&s.glow===0)&&(!sweeping||f.wordProgress.every(p=>p>=1))});
  }
  function frame(sample){
    if(!ready)return;
    const time=sample?.time??MusicSpace.clock()-ListeningTools.offset()/1000,index=sample?.index??lyricIndexAt(time),line=state.lyrics[index],next=state.lyrics[index+1];
    const deck=$('#deckLyric'),m=line?mode():'',hideDeck=m!=='vinyl';
    if(deck.hidden!==hideDeck)deck.hidden=hideDeck;
    if(m!=='immersive')SceneVerse.clear();
    if(line){
      if(m==='immersive'){
        const main=$('#focusLyricMain');
        decorate(main,line,time,next);
        const quiet=reduced()||state.sceneViewing||state.draggingSeek||state.intensity<=0||!sceneAllowed()||
          state.wallpaperLayerMode==='wallpaper'||state.musicGlow<=0;
        SceneVerse.frame(main,decorationCache.get(main)?.spans,state.scene,line,next,time,
          state.trackSelectionGeneration+':'+lyricContentRevision+':'+lyricSeekRevision,ScenePulse.material(),quiet);
        // 下一句的淡影：不参与逐字高亮，只在换句时换文字，避免每帧写 DOM。
        const ghost=$('#focusLyricNext'),text=next?.text||'';
        if(ghost&&ghost.dataset.text!==text){ghost.dataset.text=text;ghost.textContent=text;}
      }
      if(m==='standard'){
        let node=$('#miniLyric .studio-line');if(!node){node=document.createElement('span');node.className='studio-line';const trans=$('#miniLyric .ml-trans');$('#miniLyric').replaceChildren(node);if(trans)$('#miniLyric').append(trans);}
        decorate(node,line,time,next);
      }
      if(state.lyricStage){const active=$('#lyricLines .lyric-line.active');if(active){let text=active.querySelector('.studio-line');if(!text){text=document.createElement('span');text.className='studio-line';while(active.firstChild&&!(active.firstChild.nodeType===1))active.firstChild.remove();active.prepend(text);}if(readingDecoration?.node!==text){if(readingDecoration?.node.isConnected){readingDecoration.node.textContent=readingDecoration.text;delete readingDecoration.node.dataset.effectStamp;readingDecoration.node.style.opacity='';}readingDecoration={node:text,text:line.text};}decorate(text,line,time,next);}}
      if(m==='vinyl')decorate(deck,line,time,next);
      if(m==='collage'){const n=$('.queue-poster.expanded.current .poster-lyric');if(n)decorate(n,line,time,next);}
      for(const n of document.querySelectorAll('.view.active .browse-poster.expanded.current .browse-lyric'))decorate(n,line,time,next);
    }
    // Measure the cue after its lyric effect has updated the text and wrapping.
    readingFrame(false,{time,index});fanFrame(index);
    stagePreview?.follow({time,index});
  }
  function fanFrame(index){
    if(!state.lyricStage||MusicSpace.style!=='fan'){fanKey='';return;}
    const stamp=index+'|'+follow+'|'+state.lyrics.length;
    if(stamp===fanKey)return;fanKey=stamp;
    $('#lyricLines').querySelectorAll('.lyric-line').forEach((n,i)=>{const d=Math.max(-5,Math.min(5,i-index));n.style.setProperty('--fan-angle',follow?d*5+'deg':'0deg');n.style.setProperty('--fan-indent',follow?Math.abs(d)*14+'px':'0px');});
  }
  const lyricSectionLabels=Object.freeze({prelude:'前奏',interlude:'间奏',outro:'尾奏',instrumental:'纯音乐'});
  function stageLyricSection(lines,index,time,mediaEnd,{authored=false,instrumental=false}={}){
    const next=lines[index+1];
    const tail=authored?PVStage.authoredTail(lines,index):ListeningEngine.cueTail(lines,index);
    const section=instrumental?'instrumental':authored&&lines[index]&&!tail?'singing':
      LyricPresentation.lyricSection(tail,next,time,mediaEnd);
    return {section,restWeight:LyricPresentation.lyricRestWeight(section,tail,next,time)};
  }
  const pvCaptionLabels={translation:'译文',romanization:'罗马音',next:'下一句'};
  function pvCaptionSpace(lines,layout,translate){
    let inventory=pvCaptionInventories.get(lines);
    if(!inventory){
      const available={},upcoming=lines.find(line=>line.t>lines[0]?.t);
      let paired=ListeningEngine.vocalOverlaps(lines).pairs.size>0;
      for(const [index,line] of lines.entries()){
        if(typeof line.trans==='string'&&line.trans.trim())available.trans=line.trans;
        if(typeof line.romanization==='string'&&line.romanization.trim())available.romanization=line.romanization;
        const previous=lines[index-1];
        if(!paired&&previous?.t===line.t&&previous.text?.trim()&&line.text?.trim()&&previous.text.trim()!==line.text.trim())paired=true;
      }
      inventory={available,upcoming,paired};
      pvCaptionInventories.set(lines,inventory);
    }
    const {available,upcoming,paired}=inventory;
    const slots=LyricPresentation.companionRows(layout,available,upcoming,translate);
    return {rows:slots.length,narrow:slots.length+(paired?slots.filter(slot=>slot.role!=='next').length:0)};
  }
  function paintPvCaptions(caption,cue,voiceIndices,{generation,layout,translate,paused,seeking}){
    const {lines,index,time,revision,seek,quiet,section}=cue;
    const line=lines[index],next=lines[index+1],sectionLabel=lyricSectionLabels[section]||'';
    const voices=voiceIndices.map(i=>lines[i]);
    const primary=caption.querySelector('p'),band=caption.querySelector('.pv-companions');
    const previous=pvCaptionFrames.get(caption);
    let handoff=previous?.handoff;
    const style=handoffStyle();
    const key=[generation,revision,index,voiceIndices.join(','),sectionLabel,layout,translate,prefs.pvFitLyrics,style].join('|');
    if(caption.dataset.key!==key){
      caption.dataset.key=key;
      primary.textContent=sectionLabel||voices.map(voice=>voice.text).join('\n');
      caption.dataset.primary=line&&!sectionLabel&&prefs.pvFitLyrics!==false?'assistive':'visible';
      const upcoming=line&&(!next||next.t-line.t>=.24)?next:null;
      const rows=sectionLabel?[]:LyricPresentation.stageCaptionRows(layout,voices,upcoming,translate);
      const space=sectionLabel&&prefs.pvFitLyrics===false?{rows:0,narrow:0}:pvCaptionSpace(lines,layout,translate);
      const lanes=voices.length>1?ListeningEngine.vocalOverlaps(lines).lanes:null;
      caption.toggleAttribute('data-rest-reserve',Boolean(sectionLabel&&space.rows&&prefs.pvFitLyrics!==false));
      band.style.setProperty('--pv-caption-rows',String(space.rows));
      band.style.setProperty('--pv-caption-narrow-rows',String(space.narrow));
      band.toggleAttribute('data-paired',voices.length>1);
      band.toggleAttribute('data-multiple',space.rows>1);
      band.replaceChildren(...rows.map(({role,cells})=>{
        const row=document.createElement('small');
        row.dataset.role=role;
        row.setAttribute('role','group');
        row.setAttribute('aria-label',pvCaptionLabels[role]);
        for(const [index,{voice,text}] of cells.entries()){
          if(index)row.append('\n');
          const cell=document.createElement('span');
          cell.dir='auto';cell.dataset.voice=String(voice);
          cell.dataset.lane=String(lanes?.get(voiceIndices[voice])??voice);
          LyricPresentation.tagLanguage(cell,text);
          cell.textContent=text;
          row.append(cell);
        }
        return row;
      }));
      const fromRest=previous?.section&&lyricSectionLabels[previous.section];
      const natural=rows.length&&line&&!paused&&!quiet&&!seeking&&previous?.generation===generation&&previous.revision===revision&&previous.seek===seek
        &&previous.layout===layout&&previous.index<index&&lines[previous.index+1]?.t===line.t&&time>=previous.time&&time-previous.time<.22;
      const lastStart=fromRest&&line?line.t-.75:lines[previous?.index]?.t;
      handoff=natural?LyricPresentation.handoffTiming(line.t,next?.t??line.t+4,lastStart,style):null;
    }
    const age=line?time-line.t:Infinity;
    if(quiet||seeking||previous?.seek!==seek||age>=handoff?.enter)handoff=null;
    if(handoff?.enter){
      const frame=LyricPresentation.handoffFrame(handoff,age);
      band.style.opacity=frame?String(frame.inOpacity):'';
      band.style.translate=frame?`${frame.inX*.45}px ${frame.inY*.45}px`:'';
    }else if(band.style.opacity){band.style.opacity='';band.style.translate='';}
    pvCaptionFrames.set(caption,{generation,revision,seek,index,time,layout,section,handoff});
  }
  function stageLighting(){
    const response=state.response/100;
    const score=ScenePulse.material();
    const energy=audio.paused?0:Math.min(1,score.swell*(1-response)+score.energy*response);
    return {response,energy,level:state.intensity/78,glow:state.glow/100,density:effectiveVisualDensity()/100,
      hue:state.hue,depth:state.spatialDepth/100};
  }
  function pvPresentation(draft={}){
    const options=modeLyrics('stage','pv');
    return {...stageLighting(),light:Appearance.resolved==='light',effectsOff:state.intensity<=0,
      detail:draft.stageParticle??prefs.stageParticle??1,
      focus:draft.pvFocus??prefs.pvFocus??1,
      strength:draft.cameraStrength??prefs.cameraStrength??.65,pace:draft.cameraPace??prefs.cameraPace??.65,
      impact:draft.pvImpact??prefs.pvImpact??1,lamp:draft.pvLamp??(Number.isFinite(prefs.pvLamp)?prefs.pvLamp:1),
      fontScale:(options.size??prefs.fontSize)/100,fontFamily:LYRIC_FONTS[options.font]?.family||LYRIC_FONTS[state.lyricFont]?.family,
      variant:draft.pvStyle??prefs.pvStyle,appearance:appearance('stage','pv'),fitLyrics:prefs.pvFitLyrics,handoff:handoffStyle()};
  }
  function stageFrame(sample){
    if(!ready)return;
    const stage=$('#performanceStage');
    if(stage.hidden||state.activeView!=='player'){
      if(transportPreviewing){transportPreviewing=false;stage.removeAttribute('data-seek-preview');}
      if(cameraTrack!==-1)resetCamera();
      BookStage.hide();
      LyricScenes.hide();
      SceneTransitions.cancelStage();
      return;
    }
    if(syncSongStage())return;
    const offset=sample?.offset??ListeningTools.offset();
    const ambientTime=sample?.time??MusicSpace.clock()-offset/1000;
    const preview=PlaybackTimeline.lyricPreview(offset);
    const seeking=audio.seeking||Boolean(preview)||transportPreviewing;
    if(Boolean(preview)!==transportPreviewing){
      transportPreviewing=Boolean(preview);
      stage.toggleAttribute('data-seek-preview',transportPreviewing);
      if(transportPreviewing)SceneTransitions.cancelStage();
    }
    const time=preview?.time??ambientTime,index=preview?.index??sample?.index??lyricIndexAt(time);
    const line=state.lyrics[index],next=state.lyrics[index+1],track=state.tracks[state.current],style=stageStyle();
    const pv=style==='pv';
    const mediaEnd=audio.duration-offset/1000;
    const instrumental=!state.lyrics.length&&state.lyricEmptyReason==='pure';
    const {section,restWeight}=stageLyricSection(state.lyrics,index,time,mediaEnd,{authored:pv||style==='folio_ensemble',instrumental});
    const sectionLabel=lyricSectionLabels[section]||'';
    const voiceIndices=pv?ListeningEngine.vocalIndices(state.lyrics,index,time):[];
    const pvText=pv?voiceIndices.map(i=>state.lyrics[i].text).join('\n'):'';
    const cue={index,lines:state.lyrics,revision:lyricRevision,track,time,section,restWeight,quiet:reduced(),
      seeking,seek:lyricSeekRevision,emptyText:(LYRIC_EMPTY_COPY[state.lyricEmptyReason]||LYRIC_EMPTY_COPY.empty)[0]};
    SceneTransitions.updateStageCue(`${state.trackSelectionGeneration}:${lyricRevision}:${lyricSeekRevision}:${index}:${section}:${voiceIndices.join(',')}`,
      sectionLabel||pvText?{text:sectionLabel||pvText}:line,cue);
    if(stage.dataset.lyricSection!==section)stage.dataset.lyricSection=section;
    if(LyricScenes.has(style)){
      stage.dataset.style='kinetic';
      LyricScenes.frame(stage,style,cue,{scale:fontSize()/100,face:modeFont('stage'),weight:fontWeight('stage'),
        translation:prefs.translation&&state.lyricTrans,reduced:reduced(),paused:!state.playing,score:ScenePulse.material()});
      return;
    }
    LyricScenes.hide();
    if(book()){
      stage.dataset.style='kinetic';
      stage.dataset.studioStyle=style;
      const paper = modeLyrics('stage');
      BookStage.render(stage,{style,index,time,track,orientation:paper.orientation==='vertical'?'vertical':'horizontal',lines:state.lyrics,revision:lyricRevision,seek:lyricSeekRevision,
        generation:state.trackSelectionGeneration,offset,scale:fontSize()/100,
        translation:prefs.translation&&state.lyricTrans,typeface:modeFont('stage'),weight:fontWeight('stage'),quiet:reduced()||seeking,
        focus:style!=='bound_book'&&paper.paperFocus!==false,spotlight:paper.spotlight!==false,
        turn:paper.turn!==false,empty:(LYRIC_EMPTY_COPY[state.lyricEmptyReason]||LYRIC_EMPTY_COPY.empty)[0]});
      return;
    }
    if(moodRevision!==lyricRevision){songMood=StageDirection.mood(state.lyrics);moodRevision=lyricRevision;}
    const mood=prefs.stageMood==='lyrics'?songMood.id:'manual';
    if(stage.dataset.mood!==mood)stage.dataset.mood=mood;
    stage.style.setProperty('--direction-hue-a',songMood.hues[0]);stage.style.setProperty('--direction-hue-b',songMood.hues[1]);
    const stamp=[track?.id,index,line?.text,line?.trans,style,section,innerWidth,innerHeight,state.lyricEmptyReason,appearance()].join('|');
    if(stamp!==stageKey){
      stageKey=stamp;stage.dataset.style=style==='poem'?'poem':'kinetic';stage.dataset.shot=String(Math.max(0,index)%3);stage.dataset.studioStyle=style;
      $('#chatStage .chat-header strong').textContent=track?.title||'与旋律对话';
      $('#stageSection').textContent=sectionLabel||(line?String(index+1).padStart(2,'0')+' / '+String(state.lyrics.length).padStart(2,'0'):'');
    }
    if(NarrativeCore.ids.includes(style))return;
    if(LyricLayoutStage.has(style)){
      folioOptions={id:style,size:fontSize(),translation:prefs.translation&&state.lyricTrans,companions:stageCompanions(),
        entrance:modeLyrics('stage').appearance,paint:modeLyrics('stage').paint,
        family:modeFont('stage'),weight:fontWeight('stage'),
        artwork:style==='folio_contact'?(track?.coverUrl||$('#stageRecordArt').getAttribute('src')||''):style==='folio_ensemble'?$('#stageRecordArt').getAttribute('src'):''};
      folioStage.render(stage,{...folioOptions,...cue},decorate);
      return;
    }
    if(style!=='chat')chatScroll=null;
    if(style==='chat'){chatFrame(index,time,seeking);return;}
    if(pv){
      const playback={generation:state.trackSelectionGeneration,paused:audio.paused,seeking:cameraSeek||seeking};
      const ambientRest=preview?stageLyricSection(state.lyrics,ListeningEngine.indexAt(state.lyrics,ambientTime),ambientTime,mediaEnd,
        {authored:true,instrumental}).restWeight:restWeight;
      paintPvCaptions($('#pvStageCaption'),cue,voiceIndices,{...playback,layout:stageCompanions(),translate:prefs.translation&&state.lyricTrans});
      PVStage.render({...pvPresentation(),...playback,time,ambientTime,ambientRest,ambientPreview:!!preview,track:track?.id||'',
        revision:lyricRevision,seek:lyricSeekRevision,lines:state.lyrics,emptyText:cue.emptyText,hidden:document.hidden,
        reduced:cue.quiet,section,rest:restWeight,fps:targetRenderFps()});
      cameraSeek=false;
      return;
    }
    cameraFrame(index,time,stage,seeking);
    if(['prism','halo','letterpress','aurora'].includes(style)){
      const lighting=stageLighting(),environment={...lighting,detail:(prefs.stageParticle??1)*lighting.density,time:ambientTime,index,
        reduced:reduced(),paused:audio.paused,hidden:document.hidden,light:Appearance.resolved==='light',style};
      if(style==='aurora'){
        AuroraStage.render({...environment,now:performance.now(),palette:prefs.stageMood==='lyrics'?songMood.palette:prefs.auroraPalette,
          impact:prefs.stageImpact,balance:ScenePulse.material().air-ScenePulse.material().bass,
          track:track?.id||'',fps:Math.min(60,targetRenderFps()),artKey:(track?.id||'')+'\n'+($('#stageRecordArt').getAttribute('src')||''),
          image:$('#stageRecordArt'),stage,timed:$('#performanceLine')?.dataset.timing==='逐词同步'});
      }else PrismStage.frame({...environment,travel:cameraPose?.travel||0});
    }
    stage.style.setProperty('--stage-pan',(reduced()?0:Math.sin(ambientTime*.19)*8)+'%');stage.style.setProperty('--stage-turn',(reduced()?0:Math.sin(ambientTime*.13)*12)+'deg');stage.style.setProperty('--stage-bloom',String(reduced()?.2:.32));
    stage.classList.toggle('stage-paused',audio.paused||reduced());
    const progress=line?Math.max(0,Math.min(1,(time-line.t)/Math.max(.001,ListeningEngine.cuePacing(line,next).duration))):0;
    $('#performanceDots').querySelectorAll('i').forEach((n,i)=>n.classList.toggle('filled',progress>(i+1)/6));
  }
  function clearCameraTransition(){
    if(cameraOutgoing){
      cameraOutgoing.animation.onfinish=null;
      cameraOutgoing.animation.cancel();
      cameraOutgoing.copy.remove();
      cameraOutgoing=null;
    }
    if(cameraEntrance){cameraEntrance.cancel();cameraEntrance=null;}
  }
  function resetCamera(){
    clearCameraTransition();
    directionMixer.reset();
    cameraTrack=-1;
    cameraSeek=false;
    if(cameraPose)cameraPose.retargeting=false;
  }
  function retainCameraFrame(world,direction){
    if(world.style.visibility==='hidden'||!world.childElementCount)return;
    const opacity=cameraEntrance?Number(getComputedStyle(world).opacity):1;
    if(cameraOutgoing&&Number(getComputedStyle(cameraOutgoing.copy).opacity)>opacity){
      cameraEntrance?.cancel();
      cameraEntrance=null;
      return;
    }
    clearCameraTransition();
    const copy=world.cloneNode(true);
    copy.removeAttribute('id');
    for(const node of copy.querySelectorAll('[id]'))node.removeAttribute('id');
    copy.className='camera-world-outgoing';
    copy.setAttribute('aria-hidden','true');
    copy.inert=true;
    world.before(copy);
    const animation=copy.animate([{opacity,translate:'0 0'},{opacity:0,translate:`${-direction*14}px -6px`}],{
      duration:390,easing:'cubic-bezier(.33,.02,.24,1)'
    });
    cameraOutgoing={copy,animation};
    animation.onfinish=()=>{if(cameraOutgoing?.animation===animation){copy.remove();cameraOutgoing=null;}};
  }
  function cameraFrame(index,time,stage,snapping=false){
    const world=$('#cameraWorld'),width=stage.clientWidth,height=Math.max(80,stage.clientHeight-138),style=stageStyle(),strength=prefs.cameraStrength??.65,now=performance.now(),quiet=reduced();
    const track=state.trackSelectionGeneration,hadCamera=cameraTrack!==-1,trackChanged=hadCamera&&cameraTrack!==track;
    const identity=track+'|'+lyricRevision,fresh=sceneKey!==identity,hasLyrics=state.lyrics.length>0;
    const still=quiet||strength===0,seek=!trackChanged&&(snapping||cameraSeek);
    cameraTrack=track;
    cameraSeek=false;
    if(still||seek)clearCameraTransition();
    const frames=state.lyrics;
    const shot=prefs.cameraShot||'follow',poseKey=[style,strength,width,height,shot,prefs.cameraPace].join('|');
    const target=StageDirection.camera(frames,time,width,height,style,strength,quiet,prefs.cameraPace??.65,shot);
    if(fresh){
      if(hadCamera&&!still&&!seek){
        const dx=cameraPose.x-target.x,dy=cameraPose.y-target.y,direction=Math.sign(dx)||1;
        if(trackChanged&&cameraHasLyrics)retainCameraFrame(world,direction);
        // Anchor the incoming shot near the new composition even if the
        // outgoing camera had travelled far through the previous song.
        if(trackChanged||!cameraHasLyrics&&hasLyrics){
          const x=target.x+(Math.abs(dx)<4?direction*width*.055:Math.max(-width*.21,Math.min(width*.21,dx)));
          const y=target.y+Math.max(-height*.18,Math.min(height*.18,dy));
          directionMixer.step({...target,x,y},'',now,false,true);
        }
        if(cameraOutgoing&&hasLyrics&&index>=0){
          cameraEntrance?.cancel();
          const entrance=world.animate([{opacity:.28},{opacity:1}],{duration:300,easing:'ease-out'});
          cameraEntrance=entrance;
          entrance.onfinish=()=>{if(cameraEntrance===entrance)cameraEntrance=null;};
        }
      }
      sceneKey=identity;cameraHasLyrics=hasLyrics;stageNodes.clear();world.replaceChildren();
    }
    const prelude=$('#stagePrelude'),showPrelude=index<0||!hasLyrics;
    if(showPrelude){
      const status=hasLyrics?'前奏，静静聆听。':(LYRIC_EMPTY_COPY[state.lyricEmptyReason]||LYRIC_EMPTY_COPY.empty)[0];
      if(prelude.textContent!==status)prelude.textContent=status;
    }
    if(prelude.hidden===showPrelude)prelude.hidden=!showPrelude;
    const visibility=showPrelude?'hidden':'visible';
    if(world.style.visibility!==visibility)world.style.visibility=visibility;
    const pose=directionMixer.step(target,identity+'|'+poseKey,now,still,seek),at=Math.max(0,index),keep=new Set();
    const aperture=state.spatialDepth/100;
    const designed=['scatter','stairs','dial','wave'].includes(style);
    const showTranslation=prefs.translation&&state.lyricTrans,font=modeFont()||LYRIC_FONTS[state.lyricFont]?.family;
    const fitKey=[style,width,height,fontSize(),appearance(),showTranslation,font,fontWeight('stage'),LyricPresentation.fontVersion(font)].join('|');
    for(let i=Math.max(0,at-2);i<=Math.min(frames.length-1,at+2);i++){
      keep.add(i);let item=stageNodes.get(i);const l=frames[i],anchor=ListeningEngine.stageAnchor(i,width,height,style,strength);
      if(!item){
        const node=document.createElement('div');node.className='camera-line';node.dataset.line=String(i);node.dataset.side=i%2?'right':'left';
        const text=document.createElement('div');text.className='camera-text';text.textContent=l.text;
        const trans=document.createElement('small');trans.className='camera-translation';
        node.append(text,trans);world.append(node);item={node,text,trans,words:[],mixer:StageDirection.retarget()};stageNodes.set(i,item);
      }
      const a=item.mixer.step({...anchor,scale:1},poseKey,now,still,seek||fresh);
      const css=item.node.style;
      if(item.x!==a.x){item.x=a.x;css.left=a.x+'px';}
      if(item.y!==a.y){item.y=a.y;css.top=a.y+'px';}
      const plane=SpatialOptics.lyricPlane(i,pose,aperture);
      const x=(a.x-pose.x)*(plane.scale-1),y=(a.y-pose.y)*(plane.scale-1);
      const projection=`translate3d(calc(-50% + ${x.toFixed(2)}px),calc(-50% + ${y.toFixed(2)}px),0) rotate(${a.angle.toFixed(3)}deg) scale(${plane.scale.toFixed(4)})`;
      if(item.projection!==projection){item.projection=projection;css.transform=projection;}
      const translation=showTranslation?l.trans||'':'';
      if(item.translation!==translation){item.translation=translation;item.trans.textContent=translation;}
      if(item.fitKey!==fitKey){
        item.fitKey=fitKey;item.text.style.height='';item.text.removeAttribute('data-composition');item.text.replaceChildren();item.text.textContent=l.text;delete item.text.dataset.effectStamp;
        const maxHeight=height*(style==='aurora'?.34:.29);let font=Math.min(style==='horizon'?48:style==='aurora'?108:82,width*(style==='horizon'?.038:style==='aurora'?.075:.055));font*=fontSize()/100;
        item.text.style.fontSize=Math.max(22,font)+'px';
        for(let n=0;n<5&&(item.text.scrollHeight>maxHeight||item.text.scrollWidth>item.text.clientWidth+1);n++){font=Math.max(17,font*Math.min(.9,maxHeight/item.text.scrollHeight)*.97);item.text.style.fontSize=font+'px';}
        item.flowFont=item.text.style.fontSize;
        item.words=[];
        if(l.words?.length&&l.words.map(w=>w.text).join('')===l.text){
          item.text.replaceChildren();for(const w of l.words){const s=document.createElement('span');s.textContent=w.text;item.text.append(s);}
          item.words=[...item.text.children].map((n,j)=>({...l.words[j],x:n.offsetLeft+n.offsetWidth/2-item.text.clientWidth/2,y:n.offsetTop+n.offsetHeight/2-item.text.clientHeight/2}));
        }
      }
      const current=i===at;
      if(item.current!==current){
        item.current=current;item.node.classList.toggle('current',current);
        item.node.setAttribute('aria-hidden',String(!current));
        if(current)item.text.id='performanceLine';else if(item.text.id)item.text.removeAttribute('id');
      }
      const dist=style==='panorama'?Math.hypot((a.x-pose.x)/(width*.92),(a.y-pose.y)/height):Math.hypot((a.x-pose.x)/width,(a.y-pose.y)/(height*(style==='constellation'?.8:designed?.74:.52)));
      const alpha=style==='aurora'||designed?Math.max(0,1-dist*.88)**2:Math.max(0,1-dist)*.88+.12;
      const opacity=dist>1.6?0:Math.round(alpha*(1-plane.blur/24)*1000)/1000;
      if(item.opacity!==opacity){item.opacity=opacity;css.opacity=String(opacity);}
      const blur=Math.round(Math.max(plane.blur,aperture===0&&pose.shot==='focus'&&!quiet?Math.min(7,dist*pose.focus*7):0)*4)/4;
      const filter=blur>0?`blur(${blur}px)`:'none';
      if(css.filter!==filter)css.filter=filter;
    }
    for(const[i,item]of stageNodes)if(!keep.has(i)){item.node.remove();stageNodes.delete(i);}
    if(index>=0)for(const[i,item]of stageNodes)if(i<=at||style==='aurora'||designed){
      decorate(item.text,frames[i],time,frames[i+1]);
      if(designed&&item.text.children.length<=84){
        const nodes=[...item.text.children],stamp=[style,nodes.length,width,height].join('|');
        if(item.composition!==stamp||![style,'flow'].includes(nodes[0]?.dataset.composed)){
          item.composition=stamp;item.text.dataset.composition=style;
          const columns=Math.min(style==='stairs'?8:14,nodes.length),rows=Math.ceil(nodes.length/Math.max(1,columns)),w=item.text.clientWidth;
          const widest=Math.max(1,...nodes.map(n=>ListeningEngine.units(n.textContent).length));
          // Long timed words keep readable prose instead of shrinking to tiny cells.
          if(widest>3||w/(columns+2)*.8/widest<16){
            item.text.removeAttribute('data-composition');item.text.style.height='';item.text.style.fontSize=item.flowFont;
            nodes.forEach(n=>{n.dataset.composed='flow';n.style.left='';n.style.top='';n.style.transform='';});
            continue;
          }
          const font=Math.max(12,Math.min(72,w/(columns+2)*.8/widest,height*.5/(rows+1)*.7)*Math.min(1.25,fontSize()/100));
          const h=Math.min(height*.6,Math.max(font*2.5,(rows+1)*font*1.7));item.text.style.fontSize=font+'px';item.text.style.height=h+'px';
          StageDirection.glyphs(nodes.length,style,w,h,i).forEach((p,j)=>{const n=nodes[j];n.dataset.composed=style;n.style.left=p.x+'px';n.style.top=p.y+'px';n.style.transform='translate(-50%,-50%) rotate('+p.angle+'deg)';});
        }
      }
    }
    const fromFocus=designed?{x:0,y:0}:ListeningEngine.semanticFocus(stageNodes.get(pose.from)?.words,time),toFocus=designed?{x:0,y:0}:ListeningEngine.semanticFocus(stageNodes.get(pose.to)?.words,time);
    const focus={x:fromFocus.x+(toFocus.x-fromFocus.x)*pose.mix,y:fromFocus.y+(toFocus.y-fromFocus.y)*pose.mix},tracking=quiet||strength===0?0:Math.min(1,strength)*.12;
    const x=pose.x+Math.max(-width*.12,Math.min(width*.12,focus.x))*tracking,y=pose.y+Math.max(-height*.1,Math.min(height*.1,focus.y))*tracking;
    const movement=style==='aurora'?AuroraStage.cameraMotion(time,prefs.stageImpact,quiet||strength===0):{x:0,y:0,roll:0,scale:1};
    const zoom=pose.scale*movement.scale;
    const transform='translate3d('+(width/2+movement.x*width)+'px,'+(height/2+movement.y*height)+'px,0) scale('+zoom+') rotate('+(-pose.angle+movement.roll)+'deg) translate3d('+(-x)+'px,'+(-y)+'px,0)';
    if(cameraPose?.transform!==transform){world.style.transform=transform;}
    stage.style.setProperty('--dial-angle',(quiet?0:time*3)+'deg');if(stage.dataset.cameraShot!==pose.shot)stage.dataset.cameraShot=pose.shot;
    stage.style.setProperty('--camera-yaw','0deg');stage.style.setProperty('--camera-roll',pose.angle+'deg');stage.style.setProperty('--stage-enter',1);
    cameraPose={...pose,x,y,nodes:stageNodes.size,movement,zoom,transform,retargeting:directionMixer.active};
  }
  function pauseChatFollow(){chatScroll=null;chatFollow=false;$('#chatFollow').hidden=false;}
  function chatFrame(index,time,snapping=false){
    const host=$('#chatMessages'),messages=ListeningEngine.chat(state.lyrics,index,time,reduced()||snapping),track=state.tracks[state.current],art=RecordArt.artwork(track||{}),stamp=JSON.stringify(messages.map(m=>[m.index,m.text,m.typing]))+'|'+art;
    let changed=false;
    if(chatKey!==stamp){chatKey=stamp;changed=true;const keep=new Set(messages.map(m=>String(m.index)));for(const n of [...host.children])if(!keep.has(n.dataset.line))n.remove();
      for(const m of messages){let n=host.querySelector('[data-line="'+m.index+'"]');if(!n){n=document.createElement('div');n.dataset.line=m.index;n.innerHTML='<img alt=""><div><small></small><p></p><span></span></div>';host.append(n);}n.className='chat-message '+(m.own?'own':'peer')+(m.index===index?' current':'')+(m.typing?' typing':'');const avatar=n.querySelector('img');avatar.hidden=m.own;if(avatar.dataset.art!==art){avatar.dataset.art=art;avatar.src=art;avatar.alt=track?.artist||'歌手';}n.querySelector('small').textContent=m.own?'我':track?.artist||'音乐';const p=n.querySelector('p');if(p.dataset.text!==m.text||p.dataset.typing!==String(m.typing)){p.dataset.text=m.text;p.dataset.typing=String(m.typing);p.textContent=m.text;delete p.dataset.effectStamp;if(m.typing){const caret=document.createElement('i');caret.className='typing-caret';caret.setAttribute('aria-label','正在输入');p.append(caret);}}n.querySelector('div>span').textContent=m.typing?'正在输入…':m.own?'已发送':'已送达';}
      $('#chatPrelude').hidden=messages.length>0;
    }
    const f=messages.at(-1);if(f){const n=host.lastElementChild;n.style.setProperty('--arrival',f.arrival);host.style.setProperty('--chat-focus',f.arrival);if(f.delivered&&state.lyrics[index])decorate(n.querySelector('p'),state.lyrics[index],time,state.lyrics[index+1]);if(changed&&chatFollow){const to=Math.max(0,host.scrollHeight-host.clientHeight);if(Math.abs(to-(chatScroll?.to??host.scrollTop))>1)chatScroll={from:host.scrollTop,to,began:performance.now()};}}
    if(chatScroll){const p=reduced()||snapping?1:Math.min(1,(performance.now()-chatScroll.began)/UiMotion.timing('artwork'));host.scrollTop=chatScroll.from+(chatScroll.to-chatScroll.from)*(1-Math.pow(1-p,3));if(p>=1)chatScroll=null;}
    $('#chatFollow').hidden=chatFollow;
  }
  const labels={echo:'回声',ripple:'水波接字',reading:'阅读',poetry:'诗页',performance:'演出',compact:'紧凑',centered:'居中',manuscript:'手稿',fan:'扇形',editorial:'杂志',parallel:'双语对照',folio:'编号诗笺',cascade:'交错叙事',panorama:'横移长镜',constellation:'星轨漫游',normal:'普通出现',highlight:'高光出现',characters:'逐字入场',words:'逐词入场 / 同步',fade:'柔和浮现',rise:'浮升入场',mist:'雾散入场',kinetic:'镜头字幕',poem:'静谧诗页',cinema:'纸上镜头',orbit:'环绕镜头',ribbon:'流动诗带',horizon:'远景留白',dusk:'暮色帷幕',chat:'聊天框舞台'};
  function action(label,fn,selected=false,detail=''){return {label,fn,selected,detail};}
  function page(label,children,detail=''){return {label,children,detail};}
  const lyricProfiles={
    standard:['标准播放','设置播放页封面旁的歌词。',['ripple','words','fade','normal','highlight']],
    immersive:['沉浸模式','设置画面里的字幕位置、封面与文字衬托。',['ripple','fade','rise','mist','words','normal']],
    lyrics:['歌词阅读','设置整首歌的阅读版式和当前句的表现。',['ripple','words','highlight','fade','normal']],
    stage:['歌词舞台','设置文字的层次、字号和演出节奏。',['rise','characters','highlight','mist','words','fade','normal']],
    vinyl:['唱片室','设置唱机旁的单句歌词。',['ripple','normal','fade','words','highlight']],
    collage:['队列拼贴','设置展开封面上的歌词。',['ripple','fade','words','normal','highlight']]
  };
  const lyricProfile=id=>lyricProfiles[id]||['封面浏览','设置展开封面上的歌词。',['fade','words','normal']];
  const entranceLabel=kind=>({veil:'随唱浮现',phrase:'词组浮现'})[kind]||labels[kind]||labels.normal;
  const entranceDetails={
    ripple:'整句保持可读，光纹沿字行依次抬起，有逐词时间时随唱词起伏',
    veil:'字迹由虚到实，有逐词时间时贴合唱词',
    phrase:'词组一起浮起，组内字迹随唱词依次显影',
    rise:'整句轻轻向上进入',characters:'字素依次由模糊变清晰',highlight:'逐字亮起，余光缓缓消退',
    mist:'文字从薄雾中显影',words:'有逐词时间时同步扫亮',fade:'整句柔和渐显',normal:'切句时立即显示'
  };
  function chooseScenicStage(id){
    const keepScenePicker=prefs.keepScenePicker!==false;
    if(!keepScenePicker)closeMenu();
    set('stageStyle',id,false,LyricScenes.has(id)&&mode()!=='stage');
    return ListeningDesign.go('stage',{keepScenePicker});
  }
  function menuTree(kind=menuKind){
    const id=settingsMode(),chosen=modeLyrics(id),folio=id==='stage'&&LyricLayoutStage.has(stageStyle());
    const songOptions=page('本曲演出',()=>[
      action('记住本曲舞台和字幕',()=>rememberSongStage(),Boolean(savedSongStage())),
      ...(savedSongStage()?[action('取消记忆',()=>rememberSongStage(true),false)]:[])
    ],savedSongStage()?'下次播放自动恢复':'只在歌词舞台内自动恢复');
    const shuffle=page('随机排演',()=>[
      action('按歌曲轮换',()=>{
        prefs.stageShuffle=prefs.stageShuffle!==true;
        persist();
        syncSongStage(true);
        renderMenu();
      },prefs.stageShuffle===true,'本曲记忆优先，同一首歌内保持样式'),
      ...(prefs.stageShuffle&&prefs.stagePool.length>1&&currentTrackId()&&!savedSongStage()
        ?[action('为本曲换一种',()=>{syncSongStage(true);renderMenu();},false)]:[]),
      ...StageCatalog.groups.filter(group=>group.id!=='all').map(group=>{
        const candidates=StageCatalog.list(group.id);
        return page(group.label,()=>candidates.map(({id,label,detail})=>action(label,()=>{
          prefs.stagePool=prefs.stagePool.includes(id)?prefs.stagePool.filter(value=>value!==id):[...prefs.stagePool,id];
          persist();
          renderMenu();
        },prefs.stagePool.includes(id),detail)),candidates.filter(({id})=>prefs.stagePool.includes(id)).length+' 个已加入');
      })
    ],prefs.stagePool.length?'候选样式 '+prefs.stagePool.length+' 种':'候选池为空时沿用常用舞台');
    const read=page('歌词排布',()=>[
      ...(id==='lyrics'?[page('阅读版式',()=>['echo','reading','poetry','performance','compact','centered','manuscript','fan','editorial','parallel','folio','cascade'].map(s=>action(labels[s],()=>{MusicSpace.setStyle(s);lastLine=-2;sync();renderMenu();},route().style===s,({echo:'当前句聚焦，前一句随音乐渐退',parallel:'原文与译文并列 · 窄窗口自动上下排列',folio:'章节编号 · 衬线正文 · 细线分节',cascade:'左右交错 · 对话般阅读节奏'})[s]||''))),
      page('行间距',()=>[80,100,125,150].map(n=>action(({80:'紧凑',100:'自然',125:'舒展',150:'宽松'})[n],()=>set('lineSpace',n),prefs.lineSpace===n))),
      page('对齐',()=>[['layout','随版式'],['left','左对齐'],['center','居中'],['right','右对齐']].map(([v,l])=>action(l,()=>set('alignment',v),prefs.alignment===v))),
      action('回到当前句',resume,follow,'手动滚动后自动跟随暂停')]:[]),
      ...(id==='immersive'?[]:[page('歌词字号',()=>[85,100,120,140].map(n=>action(n+'%',()=>setModeLyric('size',n),fontSize(id)===n)),fontSize(id)+'%')]),
      ...(id==='standard'?[page('光潮',()=>[['full','随音乐流动','低音带动起伏，轻点激起光粒，按住拖出双色光痕'],['still','静止','保留封面色彩，停止波动'],['off','关闭','只保留歌词背景']].map(([value,label,tip])=>
        action(label,()=>set('dailyLight',value),(prefs.dailyLight||'full')===value,tip)),'开启歌词背景后可见，场景与壁纸优先')]:[]),
      ...(supportsBackdrop(id)?[page('歌词背景',()=>[['cover','封面晕染'],['theme','主题微光'],['off','关闭晕染']].map(([value,label])=>
        action(label,()=>setModeLyric('backdrop',value),backdropStyle(id)===value)))]:[]),
      ...(id==='stage'&&stageStyle()==='pv'?[action('防止文字重叠',()=>set('pvFitLyrics',prefs.pvFitLyrics===false),prefs.pvFitLyrics!==false,
        '按字形自动留白，长句按词组换行，切句时两行各有空间')]:[]),
      ...(folio||id==='stage'&&stageStyle()==='pv'?[page('副歌词组合',()=>LyricPresentation.companionLayouts.map(([value,label])=>
        action(label,()=>{
          if(songStage){
            songStage={...songStage,companions:value};
            stageFrame();renderMenu();
          }else setModeLyric('companions',value);
        },stageCompanions()===value)),
        LyricPresentation.companionLayouts.find(([value])=>value===stageCompanions())[1])]:[]),
      page('主词大小',()=>[['even','自然大小'],['focus','放大主词']].map(([v,l])=>action(l,()=>setModeLyric('hierarchy',v),hierarchy(id)===v)),hierarchy(id)==='focus'?'放大主词':'自然大小'),
      ...(['standard','lyrics','stage'].includes(id)?[action('显示译文 · 共用',()=>{prefs.translation=!prefs.translation;state.lyricTrans=prefs.translation;persist();setLyrics(state.lyrics);sync();renderMenu();},prefs.translation)]:[])
    ]);
    const appear=page('歌词出现',()=>[
      action(folio?'使用版式默认':'跟随共用样式',()=>setModeLyric('appearance',undefined),!chosen.appearance,folio?'恢复当前版式的入场方式':'跟随下方设定的共用动效'),
      ...['veil','phrase',...lyricProfile(id)[2]].map(v=>action(entranceLabel(v),()=>setModeLyric('appearance',v),chosen.appearance===v,entranceDetails[v])),
      ...(['standard','immersive'].includes(id)||id==='stage'&&stageStyle()==='pv'?[page('相邻歌词切换',()=>[
        ['overlap','交叠淡入'],['glide','沿读向掠入'],['cut','立即切句']
      ].map(([value,label])=>action(label,()=>{set('lyricHandoff',value);syncDesktopLyrics(true);},handoffStyle()===value)), id==='stage'?'主歌词与底部字幕同步切换':'主播放器与桌面舞台、丝带共用')]:[]),
      page('共用入场样式',()=>['veil','phrase','words','fade','rise','normal'].map(v=>action(entranceLabel(v),()=>{prefs.appearanceScope='all';set('globalAppearance',v);syncDesktopLyrics(true);},sharedAppearance()===v,entranceDetails[v])), '当前 · '+entranceLabel(sharedAppearance()))
    ]);
    const stage=page('舞台镜头',()=>[
      ...(['aurora','prism','halo','letterpress','pv'].includes(stageStyle())?[
        action('灯光与粒子',()=>{closeMenu();UiLayout.openDestination('visual:.visual-basics-setting');},false,'拖动滑条时预览光效、粒子密度和色相')
      ]:[]),
      page('舞台构图',()=>StageCatalog.list(stageGroup).filter(s=>s.group!=='scenic').map(s=>({...action(s.label,()=>set('stageStyle',s.id),stageStyle()===s.id,s.detail),preview:{type:'layout',value:s.id}})),'按光影、文字与对话筛选 · 保留原有舞台'),
      ...(stageStyle()==='folio_paint'?[page('字印入场路径',()=>[['auto','轮换'],['left','左侧滑入'],['right','右侧滑入'],['up','上方落下'],['down','下方升起'],['swing','回摆'],['stamp','盖印']].map(([value,label])=>action(label,()=>setModeLyric('paint',value),(chosen.paint||'auto')===value)),'由歌曲时间推进，倒拖时复现同一姿态')]:[]),
      ...(['aurora','prism','halo','letterpress'].includes(stageStyle())?[page('舞台粒子细节',()=>[[0,'关闭'],[.6,'轻盈'],[1,'细腻'],[1.5,'丰富']].map(([v,l])=>action(l,()=>set('stageParticle',v),(prefs.stageParticle??1)===v,'独立于背景粒子；暂停时停驻，减少动态时静止')),'微光、光丝与折射细节，沿连续风场运动')]:[]),
      ...(!scenicStage()&&!LyricLayoutStage.has(stageStyle())&&!['chat','poem','pv'].includes(stageStyle())?[page('切句运镜',()=>[['follow','连续跟随','在相邻歌词之间平滑移动'],['dolly','纵深推拉','先拉远再靠近下一句 · 电影纵深'],['sweep','横向掠镜','侧向掠过 · 随歌词轻轻回转'],['arc','弧线环游','沿弧形绕行 · 空间转向'],['focus','焦点交接','先后景深交替 · 清晰焦点交给下一句'],['auto','自动编舞','按句长、标点与句序组合镜头']].map(([v,l,d])=>({...action(l,()=>set('cameraShot',v),prefs.cameraShot===v,d),preview:{type:'shot',value:v}})),'选择切句路径，构图保持独立')]:[]),
      ...(!folio&&!scenicStage()&&!['chat','pv','prism','halo','letterpress'].includes(stageStyle())?[page('歌曲氛围',()=>[action('手动设计',()=>set('stageMood','manual'),prefs.stageMood==='manual','保留你选择的舞台颜色'),action('跟随歌词意象',()=>set('stageMood','lyrics'),prefs.stageMood==='lyrics','本地分析歌词意象 · 当前：'+songMood.label+'；不发送歌词')])]:[]),
      ...(stageStyle()==='aurora'&&prefs.stageMood!=='lyrics'?[page('舞台配色',()=>[['cover','跟随封面'],['boreal','青绿与玫紫'],['sunset','落日与海蓝'],['iris','鸢尾与琥珀']].map(([v,l])=>action(l,()=>set('auroraPalette',v),prefs.auroraPalette===v,'颜色缓慢交融，保留文字的清晰区域')))]:[]),
      ...(stageStyle()==='pv'?[page('PV 风格',()=>pvVariants.map(([v,l,h])=>({...action(l,()=>set('pvStyle',v),prefs.pvStyle===v,h),preview:{type:'layout',value:'pv-'+v}})),'选择文字构图与镜头风格')]:[]),
      ...(stageStyle()==='aurora'?[page('演出强度',()=>[[.4,'舒缓'],[1.15,'现场'],[1.7,'爆发']].map(([v,l])=>action(l,()=>set('stageImpact',v),prefs.stageImpact===v,'调节空间流速与镜头运动；重音响应使用真实歌曲信号')))]:[]),
      ...(!folio&&!scenicStage()&&!['chat','poem','pv'].includes(stageStyle())?[page('镜头节奏',()=>[[.35,'利落'],[.65,'自然'],[1.1,'绵长']].map(([v,l])=>action(l,()=>set('cameraPace',v),(prefs.cameraPace??.65)===v,'随歌曲时间推进，短句自动缩短过渡'))),page('镜头幅度',()=>[[0,'静止'],[.65,'舒缓'],[1.3,'舒展']].map(([v,l])=>action(l,()=>set('cameraStrength',v),(prefs.cameraStrength??.65)===v)))]:[])
    ]);
    const spaces=page('聆听空间',()=>[['standard','标准','封面与歌词，清晰掌控播放'],['immersive','沉浸','让场景铺开，字幕自然融入'],['lyrics','歌词阅读','自由滚动，选择适合的排版'],['stage','歌词舞台','文字与镜头，跟随音乐演出'],['vinyl','唱片室','挑选唱片，放片落针'],['collage','队列拼贴','在封面之间浏览和选择']].map(([v,l,d])=>action(l,()=>{closeMenu();if(v==='stage'&&isScenicStyle(stageStyle()))set('stageStyle',StageCatalog.find(prefs.regularStage)&&!isScenicStyle(prefs.regularStage)?prefs.regularStage:'aurora');void ListeningDesign.go(v);},mode()===v&&(v!=='stage'||!selectedScenicStage()),d)));
    const collage=page('拼贴氛围',()=>{
      const p=MusicSpace.inspect().atmosphere;
      const change=patch=>{MusicSpace.setAtmosphere(patch);renderMenu();};
      return [action('清晰原图',()=>change({mode:'off'}),p.mode==='off','封面墙保持原来的清晰度'),action('中心模糊',()=>change({mode:'center'}),p.mode==='center','中心清晰，向四周渐模糊。移动指针即可改变焦点'),...(p.mode==='center'?[
        page('模糊强度',()=>[[8,'轻柔'],[16,'自然'],[24,'浓郁']].map(([value,label])=>action(label,()=>change({strength:value}),MusicSpace.inspect().atmosphere.strength===value))),
        page('清晰范围',()=>[[40,'集中'],[60,'自然'],[80,'宽阔']].map(([value,label])=>action(label,()=>change({spread:value}),MusicSpace.inspect().atmosphere.spread===value)))
      ]:[])];
    });
    if(kind==='spaces')return [...spaces.children(),page('场景舞台',()=>StageCatalog.list('scenic').map(item=>({...action(item.label,()=>chooseScenicStage(item.id),mode()==='stage'&&stageStyle()===item.id,item.detail),preview:{type:isBookStyle(item.id)?'book':'scene',value:item.id}})),'飞鸟、机械月相、追光与城市夜景')];
    const m=mode();
    const previewPage=m==='stage'?[page('排演预览',()=>[]),shuffle]:[];
    const fonts=page('歌词字体',()=>[]);
    if(id==='stage'&&book())return [...(currentTrackId()?[songOptions]:[]),...previewPage,page(stageStyle()==='lyric_paper'?'报纸排版':'书页排版',()=>[
      ...(stageStyle()==='lyric_book'?[page('阅读方向',()=>[['horizontal','横排'],['vertical','竖排']].map(([v,l])=>action(l,()=>setModeLyric('orientation',v),(chosen.orientation||'horizontal')===v)),chosen.orientation==='vertical'?'竖排':'横排')]:[]),
      page('纸面字号',()=>[85,100,120,140].map(n=>action(n+'%',()=>setModeLyric('size',n),fontSize(id)===n)),fontSize(id)+'%'),
      ...(stageStyle()!=='bound_book'?[
        action('聚焦歌词',()=>setModeLyric('paperFocus',chosen.paperFocus===false),chosen.paperFocus!==false),
        action('聚焦灯光',()=>setModeLyric('spotlight',chosen.spotlight===false),chosen.spotlight!==false)
      ]:[]),
      action(stageStyle()==='lyric_paper'?'换版动效':'翻页动效',()=>setModeLyric('turn',chosen.turn===false),chosen.turn!==false),
      action('显示译文 · 共用',()=>{prefs.translation=!prefs.translation;state.lyricTrans=prefs.translation;persist();setLyrics(state.lyrics);sync();renderMenu();},prefs.translation)
    ]),fonts];
    if(sceneSettings())return [page('场景歌词',()=>[]),fonts,...previewPage,...(m==='stage'&&currentTrackId()?[songOptions]:[])];
    return [...(m==='stage'&&currentTrackId()?[songOptions]:[]),read,fonts,...previewPage,...(folio&&stageStyle()==='folio_still'?[]:[appear]),...(m==='stage'?[stage]:[]),...(m==='collage'?[collage]:[])];
  }
  function syncNavigation(roots){
    if(!sectionTabs||state.panelTab!=='listening')return;
    const effectPanel=$('#effectPanel'),inSpace=effectPanel.dataset.settingsDestination==='#spaceSettings';
    const labels=(roots||menuTree('settings')).map(root=>root.label);
    labels.push('空间与交互');
    const active=inSpace?'空间与交互':labels.includes(menuPath[0])?menuPath[0]:labels[0];
    if(sectionTabs.dataset.labels!==labels.join('|')){
      sectionTabs.dataset.labels=labels.join('|');
      const focused=document.activeElement.closest('#studioSectionTabs button')?.textContent;
      sectionTabs.replaceChildren(...labels.map(label=>{
        const button=document.createElement('button');
        button.type='button';button.textContent=label;button.dataset.menuKey='category-'+label;
        button.onclick=()=>{
          if(label==='空间与交互'){UiLayout.reveal('#spaceSettings');return;}
          if(inStudio()){menuPath=[label];renderMenu();effectPanel.scrollTop=0;}
          else openMenu(label);
        };
        return button;
      }));
      if(focused)[...sectionTabs.children].find(b=>b.textContent===focused)?.focus({preventScroll:true});
    }
    for(const button of sectionTabs.children)button.setAttribute('aria-pressed',String(button.textContent===active));
  }
  function inStudio(){
    return menuKind==='settings'&&!panel.hidden&&$('#effectPanel').dataset.settingsDestination==='#studioSettings';
  }
  function positionMenu(){if(menuKind==='spaces'&&!panel.hidden&&panel.matches(':popover-open'))SurfaceGeometry.place(panel,$('#spaceMenu').getBoundingClientRect(),{width:menuPath[0]==='场景舞台'?456:380,height:480,ceiling:64});}
  function openMenu(section=null,resetPath=false){
    document.querySelectorAll('.room-submenu[open]').forEach(node=>node.open=false);
    if(panel.matches(':popover-open'))panel.hidePopover();
    panel.removeAttribute('popover');
    for(const name of ['left','top','width','max-height'])panel.style.removeProperty(name);
    menuKind=section==='spaces'?'spaces':'settings';
    const previous=paths.get(mode())||[];
    menuPath=menuKind==='spaces'?[]:section&&(resetPath||previous[0]!==section)?[section]:[...previous];
    menuStamp='';panel.dataset.kind=menuKind;panel.hidden=false;
    if(menuKind==='settings'){
      $('#studioSettings').prepend(panel);
      panel.setAttribute('role','group');
      UiLayout.openDestination('listening:#studioSettings');
    }else{
      document.body.append(panel);
      if($('#effectPanel').classList.contains('open'))closePanel();
      panel.setAttribute('role','dialog');
      panel.setAttribute('popover','manual');
    }
    panel.hidden=false;renderMenu();
    if(menuKind==='spaces'){panel.showPopover();positionMenu();}
    requestAnimationFrame(()=>{
      const first=panel.querySelector('.studio-option')||(inStudio()?sectionTabs.querySelector('[aria-pressed="true"]'):null);
      first?.focus({preventScroll:true});
    });
  }
  function openAtmosphere(){UiLayout.openDestination(scenicStage()?'visual:.narrative-settings':'visual:.scenes');}
  function closeMenu(keepPanel=false){clearStagePreview();if(panel.matches(':popover-open'))panel.hidePopover();panel.hidden=true;menuPath=[];if(!keepPanel&&menuKind==='settings'&&$('#effectPanel').classList.contains('open')&&state.panelTab==='listening')closePanel();}
  function appearancePreview(kind){
    const card=document.createElement('section');card.className='studio-reveal-preview';
    card.innerHTML='<div><span>入场预览</span><p></p></div><button type="button">播放预览</button>';
    const sample=card.querySelector('p'),button=card.querySelector('button');
    const line={t:0,text:'雨后的灯慢慢亮起',words:[
      {text:'雨后的灯',startTime:0,endTime:.9},{text:'慢慢亮起',startTime:1.05,endTime:2.1}
    ]};
    const next={t:2.8};let frame=0;
    decorate(sample,line,2.8,next,kind);
    button.onclick=()=>{
      cancelAnimationFrame(frame);
      const start=performance.now();
      const draw=now=>{
        if(!card.isConnected||panel.hidden||document.hidden)return;
        const time=reduced()?2.8:Math.min(2.8,(now-start)/1000);
        decorate(sample,line,time,next,kind);
        if(time<2.8)frame=requestAnimationFrame(draw);
      };
      draw(start);
    };
    return card;
  }

  const pvVariants=[['stanzas','叠句排版','按词组断行 · 大小字和随唱光尘'],['script','金轨大字','横竖交错 · 大小字与金色轨迹'],
    ['floating','浮字远景','淡化旧句 · 衬线字与前后景'],['scatter','散字心象','散字错落 · 金色逐字聚焦'],['flow','流光字幕','字间流动 · 彩色高光与几何远景']];
  const rehearsalSample=[
    {t:.20,text:'雨落在车窗，灯火还醒着',trans:'Rain on the window, lights still awake.',romanization:'yǔ luò zài chē chuāng',words:[
      {text:'雨落在车窗，',startTime:.20,endTime:1.15},{text:'灯火还醒着',startTime:1.35,endTime:2.35}
    ]},
    {t:2.6,text:'等',trans:'Wait.'},
    {t:2.69,text:'听',trans:'Listen.'},
    {t:2.86,text:'把这段光留在唱片里',trans:'Keep this bit of light on the record.',romanization:'bǎ zhè duàn guāng liú zài chàng piàn lǐ'},
    {t:5.65,text:'Now the station falls quiet',trans:'此刻站台安静了。'}
  ];
  const rehearsalEnsemble=[
    {t:.20,text:'我在远处听见回声',trans:'An echo reaches me from afar.',
      words:[{text:'我在远处',startTime:.20,endTime:.9},{text:'听见回声',startTime:1.15,endTime:2.25}]},
    ...rehearsalSample
  ];
  const rehearsalFrames=[
    ...rehearsalSample.slice(0,-1),
    {...rehearsalSample.at(-1),words:[{text:'Now the station falls quiet',startTime:5.65,endTime:7.1}]},
    {t:13.3,text:'风穿过空廊，回声落进留白。',trans:'Wind crosses the hall, leaving room for the echo.',
      words:[{text:'风穿过空廊，',startTime:13.3,endTime:14.2},{text:'回声落进留白。',startTime:14.55,endTime:15.5}]}
  ];
  const rehearsalPv=[rehearsalFrames[0],{t:1.15,text:'我循着光听见你',trans:'I hear you through the light.',romanization:'wǒ xún zhe guāng tīng jiàn nǐ',
    words:[{text:'我循着光',startTime:1.15,endTime:1.85},{text:'听见你',startTime:1.92,endTime:2.5}]},...rehearsalFrames.slice(1),
    {t:15.95,text:'让光停留',trans:'Let the light linger.',words:[
      {text:'让',startTime:15.95,endTime:16.25},{text:'光',startTime:16.30,endTime:18.55},
      {text:'停',startTime:18.63,endTime:18.94},{text:'留',startTime:18.98,endTime:19.78}
    ]}];
  function clearStagePreview(){stagePreview?.destroy();stagePreview=null;}
  const pvFields=[
    {key:'pvLamp',label:'舞台光照',min:0,max:150,fallback:100},
    {key:'pvFocus',label:'随词聚光',min:0,max:150,fallback:100},
    {key:'stageParticle',label:'字粒与微尘',min:0,max:150,fallback:100},
    {key:'pvImpact',label:'歌词字幅',min:60,max:140,fallback:100},
    {key:'cameraStrength',label:'镜头幅度',min:0,max:130,fallback:65},
    {key:'cameraPace',label:'镜头节奏',min:20,max:120,fallback:65}
  ];
  function syncPvRange(input,output){
    output.value=input.value+'%';
    if(input.getAttribute('aria-valuetext')!==output.value)input.setAttribute('aria-valuetext',output.value);
    syncRange(input);
  }
  function setPvRange(input,output,field,values){
    input.min=field.min;
    input.max=field.max;
    input.step=5;
    input.value=Math.round((values[field.key]??field.fallback/100)*100);
    input.setAttribute('aria-label',field.label);
    syncPvRange(input,output);
  }
  function createPvControls(){
    const controls=document.createElement('div');
    controls.className='pv-tuning';
    controls.setAttribute('role','group');
    controls.setAttribute('aria-label','PV 实时微调');
    const hint=document.createElement('p');
    hint.className='setting-note';
    hint.textContent='聚光跟随逐词高亮，普通歌词照亮主字。聚光和字粒可分别调到 0%。舒适动效下仅保留静止微尘。';
    controls.append(hint);
    for(const field of pvFields){
      const {key,label}=field;
      const row=document.createElement('div'),id='pv-control-'+key;
      row.innerHTML='<label for="'+id+'"><span>'+label+'</span><output for="'+id+'"></output></label>';
      const output=row.querySelector('output'),input=document.createElement('input');
      Object.assign(input,{id,type:'range'});
      setPvRange(input,output,field,prefs);
      input.oninput=()=>{
        prefs[key]=input.valueAsNumber/100;
        syncPvRange(input,output);
        requestVisualPreview();
      };
      input.onchange=persist;
      row.append(input);
      controls.append(row);
    }
    return controls;
  }
  function createStagePreview(){
    const card=document.createElement('section');
    card.className='studio-stage-preview';
    card.setAttribute('aria-label','歌词排演预览');
    card.innerHTML='<div class="studio-preview-selectors"><label>排演样式<select aria-label="排演样式"></select></label>'
      +'<label class="studio-preview-pv-options" hidden>PV 风格<select aria-label="排演 PV 风格"></select></label></div>'
      +'<div class="studio-preview-switches"><div class="studio-preview-sources" role="group" aria-label="预览来源">'
      +'<button type="button" data-preview-source="sample">样本</button><button type="button" data-preview-source="live">当前曲</button></div>'
      +'<div class="studio-preview-cues" role="group" aria-label="样本片段" hidden>'
      +'<button type="button" data-preview-cue="1.65">错时合唱</button><button type="button" data-preview-cue="9.4">间奏</button>'
      +'<button type="button" data-preview-action="sustain" title="播放一段逐字长音样本，不改变当前歌曲">试长音</button>'
      +'<button type="button" data-preview-action="shot" hidden>试换句</button></div></div>'
      +'<div class="studio-preview-view"></div>'
      +'<div class="studio-preview-tuning" id="rehearsalPvTuning" hidden>'
      +'<select aria-label="选择微调项目"></select><input type="range" id="rehearsalPvRange"><output for="rehearsalPvRange"></output></div>'
      +'<div class="studio-preview-controls"><input type="range" min="0" max="7.8" step=".01" value="0" aria-label="样本进度">'
      +'<button type="button" data-preview-action="play">播放样本</button>'
      +'<button type="button" data-preview-action="tune" aria-controls="rehearsalPvTuning" aria-expanded="false">微调</button>'
      +'<button type="button" data-preview-action="compare" aria-pressed="false">对照已保存</button>'
      +'<button type="button" data-preview-action="apply">应用到舞台</button></div>';
    const choice=card.querySelector('select'),view=card.querySelector('.studio-preview-view'),variants=card.querySelector('.studio-preview-pv-options');
    const variant=variants.querySelector('select'),cues=card.querySelector('.studio-preview-cues');
    const sourceButtons=[...card.querySelectorAll('[data-preview-source]')];
    const seek=card.querySelector('input[aria-label="样本进度"]');
    const play=card.querySelector('[data-preview-action=play]'),apply=card.querySelector('[data-preview-action=apply]');
    const adjust=card.querySelector('[data-preview-action=tune]'),compare=card.querySelector('[data-preview-action=compare]');
    const shot=card.querySelector('[data-preview-action=shot]');
    const sustain=card.querySelector('[data-preview-action=sustain]');
    const tuning=card.querySelector('.studio-preview-tuning'),fieldChoice=tuning.querySelector('select');
    const range=tuning.querySelector('input'),level=tuning.querySelector('output');
    choice.add(new Option(StageCatalog.find('pv').label,'pv'));
    for(const {id,label} of StageCatalog.list('folio'))choice.add(new Option(label,id));
    for(const [id,label] of pvVariants)variant.add(new Option(label,id));
    for(const field of pvFields)fieldChoice.add(new Option(field.label,field.key));
    variant.value=pvVariants.some(([id])=>id===prefs.pvStyle)?prefs.pvStyle:'script';
    choice.value=stageStyle()==='pv'||LyricLayoutStage.has(stageStyle())?stageStyle():'folio_glow';
    const layout=LyricLayoutStage.create();
    const duration=()=>['pv','folio_frames'].includes(choice.value)?20:7.8;
    let source='sample',time=.55,start=0,last=0,animation=0,revision=0,playing=false,pv=null,pvCaption=null,repaint=null;
    let draft={},adjusting=false,comparing=false,tuningFrame=false;
    const tuningField=()=>pvFields[fieldChoice.selectedIndex];
    const draftChanged=()=>variant.value!==prefs.pvStyle||Object.keys(draft).length>0;
    function syncAdjustment(){
      range.disabled=comparing;
      setPvRange(range,level,tuningField(),comparing?prefs:{...prefs,...draft});
    }
    seek.value=String(time);
    function syncControls(){
      const isPv=choice.value==='pv',editing=isPv&&adjusting,changed=isPv&&draftChanged();
      seek.max=String(duration());
      syncRange(seek);
      for(const button of sourceButtons)button.setAttribute('aria-pressed',String(button.dataset.previewSource===source));
      play.hidden=source==='live';
      seek.hidden=play.hidden||editing;
      variants.hidden=adjust.hidden=!isPv;
      cues.hidden=!isPv||play.hidden;
      tuning.hidden=!editing;
      shot.hidden=!editing||!tuningField().key.startsWith('camera');
      sustain.hidden=!shot.hidden;
      card.toggleAttribute('data-adjusting',editing);
      adjust.setAttribute('aria-expanded',String(editing));
      compare.hidden=!changed;
      compare.setAttribute('aria-pressed',String(comparing));
      play.textContent=playing?'暂停样本':time>=duration()?'重播样本':'播放样本';
      apply.disabled=stageStyle()===choice.value&&!changed;
    }
    function requestDraw(){
      if(!repaint)repaint=UiMotion.requestFrame(()=>{repaint=null;draw();});
    }
    function disposePv(){
      repaint?.();repaint=null;
      tuningFrame=false;
      pv?.destroy();pv=null;
      pvCaption?.remove();pvCaption=null;
      delete view.dataset.pvPreview;
    }
    function drawPv(cue,{live,clock,preview,ambientRest}){
      if(!pv){
        pvCaption=document.createElement('div');
        pvCaption.className='pv-rehearsal-caption';
        pvCaption.innerHTML='<p dir="auto"></p><div class="pv-companions"></div>';
        view.append(pvCaption);
        pv=PVStage.createPreview(requestDraw);pv.mount(view);
        pv.sync(true,true);
      }
      const {lines,index,time,section,restWeight}=cue;
      const presentation=pvPresentation(comparing?undefined:{...draft,pvStyle:variant.value});
      view.dataset.pvPreview=presentation.light?'light':'dark';
      const playback={paused:live?audio.paused:!playing,seeking:live&&(audio.seeking||!!preview),
        generation:live?state.trackSelectionGeneration:0};
      const voices=ListeningEngine.vocalIndices(lines,index,time);
      paintPvCaptions(pvCaption,cue,voices,{...playback,layout:stageCompanions('pv'),translate:!live||prefs.translation&&state.lyricTrans});
      pv.render({...presentation,...playback,interactive:tuningFrame,time,lines,revision:cue.revision,seek:cue.seek,
        reduced:cue.quiet,ambientTime:clock,ambientRest,ambientPreview:!!preview,section,rest:restWeight,track:live?state.tracks[state.current]?.id:'sample',
        emptyText:live?'当前歌曲暂无歌词':'',fps:30});
      tuningFrame=false;
      if(pv.animating())requestDraw();
    }
    function draw(sample){
      if(!card.isConnected||panel.hidden||document.hidden)return;
      const id=choice.value,options=modeLyrics('stage',id);
      const isPv=id==='pv';
      const live=source==='live';
      const lines=live?state.lyrics:isPv?rehearsalPv:id==='folio_frames'?rehearsalFrames:id==='folio_ensemble'?rehearsalEnsemble:rehearsalSample;
      const offset=ListeningTools.offset(),ambient=live?(sample?.time??MusicSpace.clock()-offset/1000):time;
      const preview=live?PlaybackTimeline.lyricPreview(offset):null;
      const clock=preview?.time??ambient,index=ListeningEngine.indexAt(lines,clock);
      const mediaEnd=live?audio.duration-offset/1000:duration();
      const sectionOptions={authored:isPv,instrumental:!lines.length&&live&&state.lyricEmptyReason==='pure'};
      const {section,restWeight}=stageLyricSection(lines,index,clock,mediaEnd,sectionOptions);
      const cue={lines,index,time:clock,revision:live?lyricRevision:0,section,restWeight,
        quiet:reduced(),seek:live?lyricSeekRevision:revision};
      if(isPv){
        const ambientRest=preview?stageLyricSection(lines,ListeningEngine.indexAt(lines,ambient),ambient,mediaEnd,sectionOptions).restWeight:restWeight;
        drawPv(cue,{live,clock:ambient,preview,ambientRest});
        return;
      }
      layout.render(view,{id,...cue,
        artwork:id==='folio_contact'?(live&&state.tracks[state.current]?.coverUrl||'assets/beacon-evening.jpg'):'',
        track:live?state.tracks[state.current]:null,translation:live?prefs.translation&&state.lyricTrans:true,
        companions:live&&id===stageStyle()?stageCompanions():options.companions||'translation',emptyText:live?'当前歌曲暂无歌词':'',
        entrance:options.appearance,size:options.size??100,
        seeking:live&&(audio.seeking||!!preview),paint:options.paint,
        family:LYRIC_FONTS[options.font]?.family,weight:options.weight},decorate);
    }
    function stopSample(){
      cancelAnimationFrame(animation);
      animation=0;
      playing=false;
      syncControls();
    }
    function tick(now){
      animation=0;
      if(!card.isConnected||panel.hidden||document.hidden){stopSample();return;}
      if(now-last>=32){
        last=now;
        time=Math.min(duration(),(now-start)/1000);
        seek.value=String(time);
        syncRange(seek);
        draw();
      }
      if(time<duration())animation=requestAnimationFrame(tick);
      else stopSample();
    }
    function playSample(){
      if(time>=duration()){time=0;revision++;}
      start=performance.now()-time*1000;
      last=0;
      playing=true;
      syncControls();
      animation=requestAnimationFrame(tick);
    }
    play.onclick=()=>playing?stopSample():playSample();
    function jump(target){
      time=target;
      seek.value=String(time);
      revision++;
      if(playing)start=performance.now()-time*1000;
      draw();
      syncControls();
    }
    seek.oninput=()=>jump(Number(seek.value));
    for(const button of cues.querySelectorAll('[data-preview-cue]'))button.onclick=()=>jump(Number(button.dataset.previewCue));
    shot.onclick=()=>{jump(5.12);if(!playing)playSample();};
    sustain.onclick=()=>{jump(rehearsalPv.at(-1).t-.18);if(!playing)playSample();};
    for(const button of sourceButtons)button.onclick=()=>{
      if(source===button.dataset.previewSource)return;
      stopSample();
      source=button.dataset.previewSource;
      revision++;
      layout.hide();
      disposePv();
      syncControls();
      draw();
    };
    choice.onchange=()=>{
      time=Math.min(time,duration());
      seek.value=String(time);
      if(playing)start=performance.now()-time*1000;
      comparing=false;
      syncAdjustment();
      layout.hide();disposePv();syncControls();draw();
    };
    adjust.onclick=()=>{
      adjusting=!adjusting;
      syncAdjustment();syncControls();
    };
    fieldChoice.onchange=()=>{syncAdjustment();syncControls();};
    range.oninput=()=>{
      const field=tuningField(),value=range.valueAsNumber/100;
      if(value===(prefs[field.key]??field.fallback/100))delete draft[field.key];
      else draft[field.key]=value;
      syncPvRange(range,level);syncControls();
      tuningFrame=true;requestDraw();
    };
    variant.onchange=()=>{
      comparing=false;
      syncAdjustment();syncControls();draw();
    };
    compare.onclick=()=>{
      comparing=!comparing;
      syncAdjustment();syncControls();
      tuningFrame=true;requestDraw();
    };
    apply.onclick=()=>{
      if(choice.value==='pv'){
        Object.assign(prefs,draft,{pvStyle:variant.value});
        draft={};comparing=false;
        syncAdjustment();
      }
      set('stageStyle',choice.value);
      syncControls();
    };
    syncAdjustment();syncControls();
    return {card,draw,follow:sample=>{if(source==='live')draw(sample);},suspend:()=>{stopSample();repaint?.();repaint=null;pv?.suspend();},
      inspect:()=>({source,time,playing,pv:pv?.inspect()||null}),
      destroy:()=>{stopSample();disposePv();layout.destroy();card.remove();}};
  }

  function renderMenu(){
    if(!panel||panel.hidden)return;
    const roots=menuTree();if(menuKind==='settings'&&(!menuPath.length||!roots.some(i=>i.label===menuPath[0]&&i.children)))menuPath=roots.find(i=>i.children)?[roots.find(i=>i.children).label]:[];
    let items=roots,title=menuKind==='spaces'?'选择音乐空间':'聆听设计';for(const part of menuPath){const node=items.find(i=>i.label===part);if(!node?.children){menuPath=menuPath.slice(0,1);items=roots.find(i=>i.label===menuPath[0])?.children()||roots;title=menuPath[0]||title;break;}title=node.label;items=node.children();}
    // Playback refreshes must not unmount a focused or pressed menu item.
    if(menuKind==='settings'&&menuPath.length&&paths.get(mode())?.join('/')!==menuPath.join('/')){paths.set(mode(),[...menuPath]);prefs.menuPaths=Object.fromEntries(paths);persist();}
    const isLayout=menuKind==='settings'&&menuPath.join('/')==='歌词排布';
    const isFont=menuKind==='settings'&&menuPath[0]==='歌词字体';
    const isScene=menuKind==='settings'&&menuPath[0]==='场景歌词';
    const studio=$('#studioSettings'),id=settingsMode();studio.dataset.lyricLayout=String(isLayout);
    const sceneId=isScene?(scenicStage()||sceneSettings()):null;
    const sceneReady=!!sceneId&&$('#sceneLyricOptions')?.dataset.scene===sceneId;
    for(const section of studio.querySelectorAll(':scope > .studio-inline-settings')){
      if(section.id==='sceneLyricOptions')section.hidden=!sceneReady;
      else if(section.id==='captionSettings')section.hidden=!isLayout||id!=='immersive';
      else {
        section.hidden=!isFont&&(!isLayout||!['standard','immersive'].includes(id));
        if(section.classList.contains('lyric-layout-setting')){
          section.dataset.fontOnly=String(isFont);
          const summary=section.querySelector(':scope > summary'),title=isFont?'共用歌词与字幕字体':'通用基础字号';
          if(summary.textContent!==title)summary.textContent=title;
          if(isFont)section.open=true;
        }
      }
    }
    panel.classList.toggle('scene-settings-ready',!!sceneReady);
    if(menuKind==='settings')syncNavigation(roots);
    const stamp=JSON.stringify([menuKind,menuPath,id,sceneReady,items.map(i=>[i.label,i.detail,i.selected,!!i.children])]);if(menuStamp===stamp)return;menuStamp=stamp;
    if(menuKind==='spaces'&&(title==='场景舞台'||!menuPath.length))LyricScenes.prepareMenu();
    const focused=panel.contains(document.activeElement)?document.activeElement.dataset.menuKey:null,path=menuPath.join('/'),scroll=panel.dataset.path===path?panel.querySelector('.studio-menu-list')?.scrollTop||0:0;panel.dataset.path=path;
    clearStagePreview();
    panel.replaceChildren();const head=document.createElement('header');head.innerHTML='<button type="button" aria-label="返回上级">←</button><div><strong>'+escape(title)+'</strong></div><button type="button" aria-label="关闭空间菜单">×</button>';panel.append(head);
    head.firstElementChild.dataset.menuKey='back';head.lastElementChild.dataset.menuKey='close';
    const backDepth=menuKind==='spaces'?0:1;head.firstElementChild.disabled=menuPath.length<=backDepth;head.firstElementChild.onclick=()=>{if(menuPath.length>backDepth){menuPath.pop();renderMenu();}};head.lastElementChild.onclick=()=>closeMenu();
    if(menuKind==='settings'){head.lastElementChild.hidden=true;head.hidden=menuPath.length<=1;}
    if(isScene){
      if(!sceneReady){const status=document.createElement('p');status.className='studio-mode-intro';status.setAttribute('role','status');status.textContent='正在载入'+(StageCatalog.find(sceneId)?.label||'当前场景')+'的歌词选项…';panel.append(status);}
      return;
    }
    if(isFont)return;
    if(path==='舞台镜头'&&stageStyle()==='pv')panel.append(createPvControls());
    if(path==='排演预览'){
      stagePreview=createStagePreview();
      panel.append(stagePreview.card);
      stagePreview.draw();
      return;
    }
    if(menuKind==='settings'&&menuPath.length===1&&['歌词排布','歌词出现'].includes(menuPath[0])){
      const [name,copy]=lyricProfile(settingsMode()),intro=document.createElement('div');
      intro.className='studio-mode-intro';intro.innerHTML='<h3>'+escape(name)+'</h3><p>'+escape(menuPath[0]==='歌词出现'?'所选出场方式只用于这个模式。':copy)+'</p>';
      panel.append(intro);
    }
    if(path==='舞台镜头/舞台构图'){
      const filters=document.createElement('div');filters.className='stage-library-filters';filters.setAttribute('role','group');filters.setAttribute('aria-label','筛选舞台构图');
      for(const group of StageCatalog.groups.filter(group=>group.id!=='scenic')){const b=document.createElement('button');b.type='button';b.textContent=group.label;b.dataset.menuKey='group-'+group.id;b.dataset.stageGroup=group.id;b.setAttribute('aria-pressed',String(stageGroup===group.id));b.onclick=()=>{stageGroup=group.id;renderMenu();};filters.append(b);}panel.append(filters);
    }
    if(menuKind==='settings'&&menuPath[0]==='歌词出现')panel.append(appearancePreview(menuPath.length===1?appearance(id):sharedAppearance()));
    const list=document.createElement('div');list.className='studio-menu-list';panel.append(list);
    if(path==='歌词出现'||menuKind==='spaces'&&!path)list.classList.add('studio-choice-grid');
    const scenePicker=menuKind==='spaces'&&path==='场景舞台';
    if(scenePicker)list.classList.add('scene-picker-grid');
    for(const item of items){const b=document.createElement('button');b.type='button';b.className='studio-option';b.dataset.menuKey='option-'+item.label;if(item.label==='光谱剧场')b.dataset.stagePreview='aurora';b.innerHTML='<span><strong>'+escape(item.label)+'</strong>'+(item.detail?'<small>'+escape(item.detail)+'</small>':'')+'</span><span class="option-mark" aria-hidden="true">'+(item.children?'›':item.selected?'✓':'')+'</span>';if(!item.children)b.setAttribute('aria-pressed',String(!!item.selected));if(item.preview){b.dataset.directionPreview=item.preview.value;const preview=document.createElement('span');preview.className='direction-preview';preview.setAttribute('aria-hidden','true');preview.innerHTML=item.preview.type==='shot'?'<svg viewBox="0 0 180 48"><path d="M10 34 Q90 -10 170 34"/><circle cx="26" cy="24" r="4"/><circle cx="150" cy="24" r="6"/></svg>':'<i>听见</i><i>一页</i><i>回声</i>';if(item.preview.type==='book'){preview.classList.add('book-menu-preview');preview.replaceChildren();}else if(item.preview.type==='scene'){const image=document.createElement('img');image.alt='';image.src=SceneRegistry.byId.get(item.preview.value)?.preview||'assets/scene-previews/'+item.preview.value+'.png';preview.classList.add('scenic-preview');preview.replaceChildren(image);}b.prepend(preview);list.classList.add('studio-direction-options');}b.onclick=()=>{if(item.children){menuPath.push(item.label);renderMenu();panel.querySelector('.studio-option')?.focus({preventScroll:true});}else item.fn();};list.append(b);}
    if(menuPath.join('/')==='歌词排布/阅读版式'){
      list.classList.add('reading-layout-options');
      for(const b of list.children){const layout=Object.keys(labels).find(k=>labels[k]===b.querySelector('strong').textContent);b.dataset.layout=layout;const preview=document.createElement('span');preview.className='reading-layout-preview';preview.setAttribute('aria-hidden','true');preview.innerHTML='<i>光落在旋律之间</i><i>听见一页温柔</i><i>留白，也有回声</i>';b.prepend(preview);}
    }
    if(scenePicker){
      const actions=document.createElement('footer');
      actions.className='scene-picker-actions';
      const label=document.createElement('label'), keep=document.createElement('input');
      keep.type='checkbox';
      keep.checked=prefs.keepScenePicker!==false;
      keep.dataset.menuKey='keep-scenes-open';
      keep.onchange=()=>{prefs.keepScenePicker=keep.checked;persist();};
      label.append(keep,'选择后保持打开');
      const done=document.createElement('button');
      done.type='button';
      done.dataset.menuKey='scene-picker-done';
      done.textContent='完成';
      done.onclick=()=>{closeMenu();$('#spaceMenu').focus({preventScroll:true});};
      actions.append(label,done);
      panel.append(actions);
    }
    list.scrollTop=scroll;
    if(motionAllowed()&&!scenePicker){list.animate([{opacity:.45,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:180,easing:'cubic-bezier(.2,.7,.2,1)'});}
    positionMenu();
    if(focused){const next=[...panel.querySelectorAll('[data-menu-key]')].find(n=>n.dataset.menuKey===focused);(next||list.querySelector('button')||head.lastElementChild).focus({preventScroll:true});}
  }
  function keyboard(e){
    if(e.defaultPrevented)return true;if(e.isComposing||e.keyCode===229)return true;
    const menuVisible=!panel.hidden&&(menuKind==='spaces'?panel.matches(':popover-open'):panel.getClientRects().length);
    const editable=e.target?.closest?.('input,textarea,select,[contenteditable="true"],[role="slider"]');
    if(menuVisible&&(menuKind==='spaces'||panel.contains(document.activeElement))){
      if(editable&&e.key!=='Escape')return false;
      if(e.key==='Escape'||e.key==='ArrowLeft'){
        e.preventDefault();e.stopPropagation();
        if(e.key==='Escape'&&menuKind==='spaces'){closeMenu();$('#spaceMenu').focus({preventScroll:true});}
        else if(menuPath.length>(menuKind==='spaces'?0:1)){menuPath.pop();renderMenu();}
        else if(e.key==='Escape')closeMenu();
        return true;
      }
      if(e.key==='ArrowRight'&&document.activeElement?.classList.contains('studio-option')&&document.activeElement.querySelector('.option-mark')?.textContent==='›'){e.preventDefault();document.activeElement.click();return true;}
      if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const nodes=[...panel.querySelectorAll('button')].filter(n=>!n.disabled&&n.getClientRects().length),at=nodes.indexOf(document.activeElement),index=e.key==='Home'?0:e.key==='End'?nodes.length-1:(at+(e.key==='ArrowDown'?1:-1)+nodes.length)%nodes.length;nodes[index]?.focus();return true;}
      if(e.key==='Tab'&&menuKind==='spaces'){trapOverlayFocus(e,panel);return true;}
      if(menuKind==='spaces')return true;
    }
    const ctrl=e.ctrlKey||e.metaKey;
    if(state.activeView==='player'&&!$('#effectPanel')?.classList.contains('open')){
      if(state.lyricStage&&readingFind?.opened&&e.key==='Escape'){
        e.preventDefault();readingFind.close();return true;
      }
      if(ctrl&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='f'&&(state.lyricStage||mode()==='stage')){
        e.preventDefault();
        if(state.lyricStage)readingFind?.open();
        else void ListeningDesign.readLyrics(true);
        return true;
      }
    }
    if(editable||e.target?.closest?.('.room-submenu[open],dialog[open]'))return false;
    if(e.target?.closest?.('.queue-poster,.browse-poster')&&['Enter','Escape','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return true;
    if($('#effectPanel')?.classList.contains('open')||$('#queueDrawer')?.classList.contains('open')||$('#commandCenter')?.classList.contains('show')||$('#shortcutOverlay')?.classList.contains('show'))return false;
    const alt=e.altKey;
    if(alt&&/^[1-6]$/.test(e.key)){e.preventDefault();void ListeningDesign.go(['standard','immersive','lyrics','stage','vinyl','collage'][Number(e.key)-1]);return true;}
    if(mode()==='collage'&&!alt&&!ctrl&&(e.key==='/'||e.key.length===1&&/[^\s]/u.test(e.key)&&!['+','=','-','_','?'].includes(e.key))){e.preventDefault();MusicSpace.find(e.key==='/'?'':e.key);return true;}
    if(ctrl&&e.key===','){e.preventDefault();openMenu();return true;}
    if(ctrl&&(['k','f'].includes(e.key.toLowerCase())||e.shiftKey&&e.key.toLowerCase()==='p'))return false;
    if(alt&&['ArrowLeft','ArrowRight'].includes(e.key))return false;
    if(ctrl||alt||e.shiftKey&&!['+','_','?'].includes(e.key))return true;
    if(e.target?.closest?.('button,summary')&&['Enter',' '].includes(e.key))return false;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&!(e.ctrlKey||e.altKey||e.metaKey)){
      const collage=route().view==='collage'&&state.activeView==='player',gallery=document.querySelector('.view.active[data-browse="collage"] .browse-gallery:not([hidden])')||document.querySelector('#librarySheet:not([hidden])[data-browse="collage"] .browse-gallery');
      const card=collage?($('.queue-poster.expanded')||$('.queue-poster.current')||$('.queue-poster')):gallery?.querySelector('.browse-poster.expanded,.browse-poster.current,.browse-poster');
      if(card){e.preventDefault();card.focus({preventScroll:true});card.dispatchEvent(new KeyboardEvent('keydown',{key:e.key,bubbles:true}));return true;}
    }
    if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End'].includes(e.key)){
      if(mode()==='stage'&&stageStyle()==='chat'&&e.target?.closest?.('#chatMessages')){e.preventDefault();pauseChatFollow();const b=$('#chatMessages');b.scrollTo({top:e.key==='Home'?0:e.key==='End'?b.scrollHeight:b.scrollTop+(e.key==='ArrowUp'?-56:e.key==='ArrowDown'?56:e.key==='PageUp'?-b.clientHeight*.8:b.clientHeight*.8),behavior:reduced()?'instant':'smooth'});return true;}
      if(state.lyricStage){e.preventDefault();pauseFollow();const b=$('#lyricStageBody');b.scrollTo({top:e.key==='Home'?0:e.key==='End'?b.scrollHeight:b.scrollTop+(e.key==='ArrowUp'?-56:e.key==='ArrowDown'?56:e.key==='PageUp'?-b.clientHeight*.8:b.clientHeight*.8),behavior:reduced()?'instant':'smooth'});return true;}
      if(route().view==='collage'){e.preventDefault();const card=$('.queue-poster.current')||$('.queue-poster');card?.focus({preventScroll:true});if(card)card.dispatchEvent(new KeyboardEvent('keydown',{key:e.key,bubbles:true}));return true;}
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();setVolume(state.volume+(e.key==='ArrowUp'?5:-5),true);return true;}
    }
    // Lyrics own scrolling but share playback; range controls retain native keys.
    if(e.code==='Space'||['ArrowLeft','ArrowRight','+','=','-','_','m','f','l'].includes(e.key.toLowerCase())){
      e.preventDefault();if(e.repeat&&!['+','=','-','_'].includes(e.key))return true;
      if(e.code==='Space')togglePlay();else if(e.key==='ArrowRight')changeTrack(1);else if(e.key==='ArrowLeft')changeTrack(-1);else if(['+','='].includes(e.key))setVolume(state.volume+5,true);else if(['-','_'].includes(e.key))setVolume(state.volume-5,true);else if(e.key.toLowerCase()==='m')toggleMute();else if(e.key.toLowerCase()==='l')toggleLike();else if(e.key.toLowerCase()==='f')toggleLyricStage();return true;
    }
    return false;
  }
  function init(){
    if(ready)return;ready=true;
    audio.addEventListener('seeking',()=>{cameraSeek=true;readingSeek=true;state.nextRenderAt=0;scheduleRenderTick();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)resetCamera();});
    if(Object.prototype.hasOwnProperty.call(saved,'translation'))state.lyricTrans=prefs.translation;else prefs.translation=state.lyricTrans;
    panel=document.createElement('section');panel.id='studioMenu';panel.hidden=true;panel.setAttribute('aria-label','聆听设置');document.body.append(panel);
    sectionTabs=document.createElement('nav');sectionTabs.id='studioSectionTabs';sectionTabs.setAttribute('aria-label','歌词与舞台分类');$('.panel-navigation').append(sectionTabs);syncNavigation();
    window.addEventListener('resize',positionMenu,{passive:true});
    const spaceButton=$('#spaceMenu');
    spaceButton.onclick=()=>panel.matches(':popover-open')?closeMenu():openMenu('spaces');
    panel.addEventListener('toggle',()=>spaceButton.setAttribute('aria-expanded',String(panel.matches(':popover-open'))));
    $('#readingStyleMenu').onclick=()=>openMenu('歌词排布');
    readingFind=createReadingFind();
    const followButton=document.createElement('button');followButton.id='readingFollow';followButton.type='button';followButton.className='glass';followButton.onclick=resume;$('#lyricStage').append(followButton);
    const designButton=document.createElement('button');designButton.id='stageDesign';designButton.textContent='舞台设计';designButton.onclick=()=>book()?openMenu('书页排版',true):openMenu('舞台镜头');$('.performance-footer').prepend(designButton);
    const chat=document.createElement('section');chat.id='chatStage';chat.hidden=true;chat.setAttribute('aria-label','聊天歌词舞台');chat.innerHTML='<div class="chat-header"><span class="chat-online"></span><strong>与旋律对话</strong><small>歌词消息 · 跟随歌曲进度</small><button id="chatFollow" type="button" hidden>回到最新</button></div><div id="chatMessages"></div><p id="chatPrelude">前奏里，等待第一条消息。</p>';$('#performanceStage').append(chat);
    const messages=$('#chatMessages');messages.tabIndex=0;messages.setAttribute('aria-label','滚动浏览歌词消息');
    messages.addEventListener('wheel',pauseChatFollow,{passive:true});
    messages.addEventListener('pointerdown',e=>{if(e.button)return;chatDrag={id:e.pointerId,y:e.clientY,top:messages.scrollTop,moved:false};});
    messages.addEventListener('pointermove',e=>{if(!chatDrag||e.pointerId!==chatDrag.id)return;if(e.pointerType==='mouse'&&!(e.buttons&1)){chatDrag=null;return;}const dy=e.clientY-chatDrag.y;if(Math.abs(dy)>7){if(!chatDrag.moved)pauseChatFollow();chatDrag.moved=true;if(e.pointerType==='mouse'){if(!messages.hasPointerCapture(e.pointerId))messages.setPointerCapture(e.pointerId);messages.scrollTop=chatDrag.top-dy;}}});
    messages.addEventListener('click',e=>{if(chatDrag?.moved){e.preventDefault();e.stopImmediatePropagation();}},true);
    const endChatDrag=()=>{const d=chatDrag;setTimeout(()=>{if(chatDrag===d)chatDrag=null;},0);};window.addEventListener('pointerup',endChatDrag);window.addEventListener('pointercancel',endChatDrag);window.addEventListener('blur',()=>{chatDrag=null;});
    $('#chatFollow').onclick=()=>{chatFollow=true;chatKey='';stageFrame();};
    const world=document.createElement('div');world.id='cameraWorld';const poem=$('.performance-poem');poem.prepend(world);const prelude=document.createElement('p');prelude.id='stagePrelude';prelude.setAttribute('role','status');prelude.hidden=true;poem.append(prelude);$('#performanceLine').remove();for(const id of ['performancePrevious','performanceTranslation','performanceNext'])$('#'+id).hidden=true;
    AuroraStage.mount($('#playerView'));
    PrismStage.init($('#performanceStage'));
    const pvCaption=document.createElement('div');pvCaption.id='pvStageCaption';pvCaption.hidden=true;pvCaption.innerHTML='<p dir="auto"></p><div class="pv-companions"></div>';$('#performanceStage').append(pvCaption);
    PVStage.mount($('#playerView'));
    const actions=$('.performance-footer');actions.setAttribute('aria-label','舞台操作');actions.setAttribute('role','group');
    const icons={stageDesign:['<path d="M4 7h16M4 17h16M8 4v6m8 4v6"/>','设计舞台'],performanceRead:['<path d="M8 6h12M8 12h12M8 18h8M4 6h.01M4 12h.01M4 18h.01"/>','全部歌词'],performanceExit:['<path d="M9 6l-6 6 6 6M3 12h12a5 5 0 0 1 5 5v2"/>','离开舞台']};
    for(const[id,[icon,label]]of Object.entries(icons)){const b=$('#'+id);b.type='button';b.title=label;b.setAttribute('aria-label',label);b.innerHTML='<span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+icon+'</svg></span><span>'+label+'</span>';}
    $('.room-toolbar').append($('#immersiveChoose'));
    const destination=document.createElement('button');destination.id='collageDestination';destination.type='button';destination.onclick=()=>UiLayout.openDestination('listening:#spaceSettings');$('.room-toolbar').append(destination);
    $('#collageOutcome').addEventListener('change',sync);
    const settings=$('#studioSettings');
    $('#modeLyricFont').addEventListener('change',event=>setModeLyric('font',event.target.value==='shared'?undefined:event.target.value));
    $('#modeLyricWeight').addEventListener('change',event=>setModeLyric('weight',Number(event.target.value)||undefined));
    const tab=$('#panelTabs [data-panel-tab="listening"]');tab.onclick=()=>{openMenu();};
    const scenePolicy=document.createElement('section');scenePolicy.className='studio-scene-policy';
    scenePolicy.innerHTML='<label>动态背景运行范围<select id="scenePolicySelect"><option value="immersive">仅沉浸空间</option><option value="all">所有空间</option><option value="off">全部关闭</option><option value="custom">自选空间</option></select></label><div id="scenePolicyModes" class="pref-choices"></div>';
    const policy=scenePolicy.querySelector('select');policy.onchange=()=>set('scenePolicy',policy.value);
    const modes=scenePolicy.querySelector('#scenePolicyModes');
    for(const [id,label]of [['standard','标准'],['immersive','沉浸'],['lyrics','歌词阅读'],['stage','歌词舞台'],['vinyl','唱片室'],['collage','队列拼贴'],['library','本地曲库'],['online','在线音乐'],['mine','我的歌单']]){
      const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-pressed',String(prefs.sceneModes[id]===true));
      b.onclick=()=>{prefs.sceneModes[id]=!prefs.sceneModes[id];b.setAttribute('aria-pressed',String(prefs.sceneModes[id]));set('scenePolicy','custom');};modes.append(b);
    }
    $('#effectPanel .scenes')?.prepend(scenePolicy);
    const lyric=document.createElement('div');lyric.id='deckLyric';lyric.hidden=true;lyric.setAttribute('aria-label','唱片歌词');$('.turntable-stage').append(lyric);
    const sidebar=document.createElement('div');sidebar.className='studio-sidebar';sidebar.innerHTML='<small>聆听设计</small><button type="button" aria-label="歌词与舞台设置" title="歌词与舞台设置"><span class="studio-sidebar-label">歌词与舞台</span><span class="studio-sidebar-icon">♫</span></button><button type="button" aria-label="场景与氛围设置" title="场景与氛围设置"><span class="studio-sidebar-label">场景与氛围</span><span class="studio-sidebar-icon">✧</span></button>';$('aside.sidebar')?.append(sidebar);if(!sidebar.isConnected)$('.sidebar')?.append(sidebar);sidebar.children[1].onclick=()=>openMenu(sceneSettings()?'场景歌词':'歌词排布');sidebar.children[2].id='studioAtmosphereButton';sidebar.children[2].onclick=openAtmosphere;
    document.addEventListener('visibilitychange',()=>{if(document.hidden){stagePreview?.suspend();chatScroll=null;chatDrag=null;readingScroll=null;lastLayout='';}});
    const body=$('#lyricStageBody');body.tabIndex=0;body.setAttribute('aria-label','滚动浏览歌词');
    body.addEventListener('wheel',pauseFollow,{passive:true});body.addEventListener('pointerdown',e=>{if(e.button||e.target.closest('button,#lyricFind'))return;scrollDrag={id:e.pointerId,y:e.clientY,top:body.scrollTop,moved:false};});
    body.addEventListener('pointermove',e=>{if(!scrollDrag||e.pointerId!==scrollDrag.id)return;const dy=e.clientY-scrollDrag.y;if(Math.abs(dy)>7){if(!scrollDrag.moved)pauseFollow();scrollDrag.moved=true;body.setPointerCapture(e.pointerId);body.scrollTop=scrollDrag.top-dy;}});
    body.addEventListener('click',e=>{if(scrollDrag?.moved){e.preventDefault();e.stopImmediatePropagation();}},true);
    body.addEventListener('pointerup',()=>{const d=scrollDrag;setTimeout(()=>{if(scrollDrag===d)scrollDrag=null;},0);});body.addEventListener('pointercancel',()=>scrollDrag=null);
    $('#chatMessages').addEventListener('click',event=>{
      const row=event.target.closest('[data-line]'),line=row&&state.lyrics[Number(row.dataset.line)];
      if(line&&MusicSpace.seek(line.t+ListeningTools.offset()/1000))window.ParticleMotes?.lyricCue(row);
    });
    document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!e.target.closest('#effectPanel,#spaceMenu,#readingStyleMenu,.studio-sidebar,#stageDesign'))closeMenu();});
    document.addEventListener('keydown',e=>{
      if(!panel.hidden&&(panel.contains(e.target)||e.key==='Escape')&&keyboard(e))e.stopPropagation();
    },true);
    $('#panelTabs').addEventListener('click',e=>{const tab=e.target.closest('[data-panel-tab]');if(tab&&tab.dataset.panelTab!=='listening')closeMenu(true);},true);
    const originalClose=closePanel;closePanel=function(...args){clearStagePreview();if(panel.matches(':popover-open'))panel.hidePopover();panel.hidden=true;menuPath=[];return originalClose(...args);};
    const oldSync=ListeningDesign.sync;ListeningDesign.sync=function(...args){const r=oldSync(...args);sync();return r;};
    const oldView=switchView;switchView=function(...args){leave();const result=oldView(...args);sync();return result;};
    const shortcuts=$('#shortcutOverlay');if(shortcuts){const block=document.createElement('p');block.className='studio-shortcut-note';block.textContent='聆听快捷键：Alt+1…6 切换空间；Ctrl+, 聆听设置；↑↓ 音量；←→ 切歌。歌词舞台与阅读中 Ctrl+F 查找歌词；歌词阅读中 ↑↓ / PageUp / PageDown 滚动；封面墙中方向键选歌；队列墙直接输入筛选，空格播放 / 暂停，Esc 清除筛选。输入框与滑块优先使用自身按键。';shortcuts.append(block);}
    sync();frame();
  }
  function refreshSceneSettings(){
    if(ready&&menuKind==='settings'&&!panel.hidden)renderMenu();
    else syncNavigation();
  }
  window.ListeningStudio={init,sync,frame,backgroundFrame,stageFrame,sceneAllowed,scenePalette,animating,keyboard,leave,lyricsChanged,
    browseLight:()=>backdropStyle('standard')==='off'?'off':prefs.dailyLight||'full',
    browsePalette:()=>DailyLight.colorsFor(state.tracks[state.current],THEMES[state.theme]||THEMES.aurora,backdropStyle('standard')==='cover'),
    openLyricFind:()=>readingFind?.open(),closeLyricFind:()=>readingFind?.close({focus:false}),
    openMenu,closeMenu,resume,pauseFollow,set,chooseScenicStage,scenicStage,selectedScenicStage,sharedAppearance,handoffStyle,syncNavigation,refreshSceneSettings,decorate,sceneCaptionPrefs,editSceneCaption,get ready(){return ready;},inspect:()=>({ready,mode:mode(),sceneAllowed:sceneAllowed(),prefs:{...JSON.parse(JSON.stringify(prefs)),stageStyle:stageStyle()},follow,readingScrolling:!!readingScroll,stageKey,camera:cameraPose,chatScrolling:!!chatScroll,chatFollow,menuPath:[...menuPath],menuOpen:panel&&!panel.hidden,rehearsal:stagePreview?.inspect()||null})};
})();

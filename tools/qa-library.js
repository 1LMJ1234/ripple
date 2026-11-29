(async()=>{
 const checks=[],samples={},rendererErrors=[];
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const assert=(pass,message)=>{if(!pass)throw Error(message);checks.push(message);};
 const onError=e=>rendererErrors.push(e.message||String(e.reason));
 window.addEventListener('error',onError);window.addEventListener('unhandledrejection',onError);
 const input=document.getElementById('librarySearch'),list=document.getElementById('trackList');
 const key=(node,key,extra={})=>node.dispatchEvent(new KeyboardEvent('keydown',{key,code:key,bubbles:true,cancelable:true,...extra}));
 const query=async value=>{input.value=value;input.dispatchEvent(new InputEvent('input',{bubbles:true}));await wait(160);};
 try{
  Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});
  const [song]=await ripple.importAudioPaths([window.__qaAudioDirectory+'gapless-a.wav']);
  assert(!!song,'real WAV imports');await ripple.matchSelect({trackId:song.id,pure:true});song.userConfirmed=true;
  state.tracks=[song,...Array.from({length:500},(_,i)=>({...song,id:'library-fixture:'+i,title:i===450?'夜航（Live ２０２６）':'合成曲目 '+i,artist:i===450?'Ripple Artist':'歌手 '+i,album:i===450?'海边 Session':'合成专辑'}))];
  state.libraryRevision++;state.libraryFacet='tracks';state.librarySource='all';state.libraryGroup='';state.libraryOrder={key:'default',direction:'asc'};state.libraryRenderLimit=120;
  document.getElementById('emptyState').classList.add('hidden');document.getElementById('libraryCount').textContent='501 首';
  state.current=-1;selectTrack(0,false,{deferEnrichment:true});state.volume=0;ensureAudioAnalysis();applyMasterGain();audio.loop=true;setPlaybackIntent(true);await playAudio();
  const identity={id:state.tracks[state.current].id,src:audio.currentSrc,generation:state.trackSelectionGeneration};
  state.playQueue=[state.tracks[7].id,state.tracks[10].id];const queue=JSON.stringify(state.playQueue);
  state.autoHide=false;state.comfortMotion=false;syncComfortMotion();UiTransportMenus.dismiss(false);closePanel();closePlayQueue();switchView('library',{transition:false});await wait(400);renderTrackList();
  assert(list.querySelectorAll('.track-row').length===120,'initial library remains bounded to 120 rows');
  for(const value of ['Artist 夜航','ＬＩＶＥ 2026','session ripple']){
   await query(value);assert(libraryRows().length===1&&Number(list.querySelector('.track-row').dataset.index)===451,'complete-library multi-term lookup: '+value);
  }
  assert(document.getElementById('libraryPlayAll').textContent.includes('搜索结果'),'play action identifies its search scope');
  assert(!document.getElementById('librarySearchClear').hidden,'query exposes clear control');
  input.value='Artist 夜航';input.dispatchEvent(new InputEvent('input',{bubbles:true}));
  input.focus();key(input,'ArrowDown');
  assert(document.activeElement?.dataset.index==='451'&&!list.hasAttribute('aria-busy'),'Down Arrow opens the first result even before the search debounce expires');
  const clearRect=document.getElementById('librarySearchClear').getBoundingClientRect();assert(clearRect.width>=32&&clearRect.height>=32,'clear action has a usable 32 px target');
  assert(input.getBoundingClientRect().width>=60,'search retains a usable text width');
  input.focus();key(input,'Escape');await wait(140);
  assert(!input.value&&document.activeElement===input&&libraryRows().length===501,'first Escape clears results and retains input focus');
  assert(!list.hasAttribute('aria-busy'),'clearing cancels pending busy state');
  key(input,'Escape');assert(document.activeElement!==input,'second Escape leaves empty search');
  await query('不存在的曲目');assert(list.textContent.includes('没有找到匹配')&&document.getElementById('libraryPlayAll').disabled,'empty results explain search failure and disable play');
  document.getElementById('librarySearchClear').click();assert(!input.value&&document.activeElement===input,'clear button restores the full list and search focus');
  const before=state.libraryRenderKey;
  input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));input.value='夜';input.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));await wait(150);
  assert(state.libraryRenderKey===before&&list.querySelectorAll('.track-row').length===120,'composition fixture does not repeatedly rebuild the list');
  input.value='夜航';input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'夜航'}));await wait(160);
  assert(libraryRows().length===1,'composition commit applies the completed search');
  clearLibrarySearch();
  document.getElementById('libraryLoadMore').focus();document.getElementById('libraryLoadMore').click();
  assert(list.querySelectorAll('.track-row').length===240&&document.activeElement.dataset.index==='120','loading more songs focuses the first added row');
  state.libraryFacet='artists';state.libraryRenderLimit=120;renderTrackList();
  const beforeGroups=list.querySelectorAll('.library-group-card').length;
  document.getElementById('libraryLoadMore').click();
  assert(document.activeElement===list.querySelectorAll('.library-group-card')[beforeGroups],'loading artist groups also retains useful focus');
  state.libraryFacet='tracks';state.libraryRenderLimit=120;renderTrackList();
  await query('Live');key(input,'f',{ctrlKey:true});
  assert(document.activeElement===input&&input.selectionStart===0&&input.selectionEnd===input.value.length,'Ctrl+F selects the current library query');
  state.onlineChart='library-qa';switchView('online',{transition:false});const online=document.getElementById('onlineSearch');online.value='example';key(document.body,'f',{ctrlKey:true});
  assert(state.activeView==='online'&&document.activeElement===online&&online.selectionEnd===online.value.length,'Ctrl+F stays in online search');
  key(online,'k',{ctrlKey:true,isComposing:true});assert(state.activeView==='online','composing keyboard input cannot trigger global navigation');
  key(online,'k',{ctrlKey:true});assert(state.activeView==='library'&&document.activeElement===input,'Ctrl+K still opens local library search');
  assert(state.tracks[state.current].id===identity.id&&audio.currentSrc===identity.src&&state.trackSelectionGeneration===identity.generation&&!audio.paused,'searching and pagination preserve actual playing media');
  assert(JSON.stringify(state.playQueue)===queue,'searching leaves the playback queue untouched');
  await query('artist 夜航');
  const row=list.querySelector('.track-row'),rect=row.getBoundingClientRect();
  assert(rect.left>=0&&rect.right<=innerWidth+1,'result row stays inside the viewport');
  samples.search={count:libraryRows().length,rendered:list.querySelectorAll('.track-row').length,width:innerWidth,height:innerHeight,dpr:devicePixelRatio};
  assert(getComputedStyle(document.getElementById('emptyState')).display==='none','populated fixture does not display the empty-library notice');
  const originalSort=LibraryOrder.sort;
  let sortCalls=0;
  LibraryOrder.sort=(...args)=>{sortCalls++;return originalSort(...args);};
  try {
    state.libraryOrder={key:'title',direction:'asc'};renderTrackList();
    await query('合成');await query('Ripple');await query('2026');
    assert(sortCalls===1,'successive searches reuse the current sort order');
  } finally { LibraryOrder.sort=originalSort; }
  state.libraryOrder={key:'default',direction:'asc'};clearLibrarySearch();
  const oldRow=list.querySelector('[data-index="0"]'),nextRow=list.querySelector('[data-index="1"]');
  assert(!!oldRow.querySelector('.playing-bars'),'the current song shows the playing indicator');
  selectTrack(1,false,{deferEnrichment:true});
  assert(list.querySelector('[data-index="1"]')===nextRow&&nextRow.getAttribute('aria-current')==='true'
    &&!!nextRow.querySelector('.playing-bars')&&oldRow.querySelector('.track-index').textContent==='01',
    'switching the selected song moves the indicator and restores the old number without replacing rows');
  assert(!rendererErrors.length,'no renderer errors');
  return {ok:true,checks,samples,rendererErrors,conditions:{native:true,syntheticMetadataCount:500,composition:'synthetic DOM composition events; system IME candidate window not tested'}};
 }catch(error){return {ok:false,checks,samples,rendererErrors,error:error.stack};}
 finally{audio.loop=false;window.removeEventListener('error',onError);window.removeEventListener('unhandledrejection',onError);}
})()

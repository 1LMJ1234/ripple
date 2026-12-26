'use strict';
// Exercise the mounted controls and actual decoded sound in an isolated, muted process.
module.exports=async({evaluate:ev,assert,capture,wait,report,click,key,mode,connection})=>{
  const fallback=mode==='vinyl-fallback';
  const until=async(exp,ms=11000)=>{
    const start=Date.now();
    while(Date.now()-start<ms){if(await ev(exp))return true;await wait(95);}
    return false;
  };
  await ev(`(async()=>{
    await EntryMotion.finished;await ListeningDesign.go('standard');
    Appearance.set('dark');applyMaterial('liquid');state.intensity=93;ensureAudioAnalysis();setVolume(76);
    for(const [i,t] of state.tracks.entries()){
      t.album='清晨的信';t.artist='Ripple';t.title=i?'春的轮廓':'潮汐之间';
    }
    // Two unplayed album entries. The third title shares the second calibration
    // file, but has a distinct library identity.
    state.tracks.push({...state.tracks[1],id:'test-third-take',title:'在海边'});
    state.autoHide=false;
    const track = state.tracks[0];
    const saved = await ripple.cacheSet('offline', 'manual-lyric:' + track.id, {
      lrc: '[00:00.00]沿着海岸等晚风\\n[00:04.00]星光回到窗前', source: 'manual'
    });
    if (!saved) throw Error('Cannot save isolated lyric fixture');
    await loadTrackLyrics(track);
    setPlaybackIntent(true);await playAudio();await ListeningDesign.go('vinyl');
  })()`);
  report.audio={fixtures:'Two local calibration WAVs in the same fixture album.',gain:76,mutedOutput:true};
  assert(await until("state.current===0&&!audio.paused&&audio.readyState>=2"),'local calibration signal runs on the shared engine');
  assert(await until(fallback?"RecordPlayer3D.mode==='2d'&&!RecordPlayer3D.ready":"RecordPlayer3D.ready&&!RecordPlayer3D.inspect().morphing"),'deck has settled on the requested renderer');
  await wait(700);
  await ev("MusicSpace.seek(1.25)");
  assert(await until("!$('#deckLyric').hidden&&$('#deckLyric').textContent.includes('沿着海岸等晚风')"),'lyric text appears on the turntable');
  const m=report.geometry=await ev(`(()=>{
    const boxes=Object.fromEntries(['#vinylRoom','.record-shelf','.turntable-stage','.now-record','#deckModel','#turntableSurface','.controls-row','.transport','#deckLyric'].map(id=>{
      const el=$(id),{x,y,width,height,bottom,right}=el.getBoundingClientRect();
      return [id,{x,y,width,height,bottom,right}];
    }));
    const blocked=['#deckAlbum','#rackFilter','#rackSearch','#previous','#play','#next','#volume','#stylus','#deckView2d','#transportFx','#noiseQuick','#sleepTimer','#playMode','#listeningToolsButton','#duetPin','#openPanel','#spaceMenu'].filter(id=>{
      const el=$(id),target=el.closest('#transportPalette')?$('#transportMore'):el;
      const b=target.getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
      return !b.width||!b.height||!target.contains(hit);
    });
    return {boxes,blocked,mode:RecordPlayer3D.mode,inside:Object.values(boxes).every(b=>b.x>=0&&b.y>=0&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1)};
  })()`);
  const boxes=m.boxes;
  assert(m.inside&&!m.blocked.length,'all mounted controls have unoccluded hit targets');
  assert(boxes['#deckLyric'].height>=30&&boxes['#deckLyric'].bottom<=boxes['#turntableSurface'].y,'the lyric has reserved height');
  assert(boxes['#turntableSurface'].width>315&&boxes['#turntableSurface'].height>=213&&boxes['#turntableSurface'].bottom<=boxes['.transport'].y&&boxes['.record-shelf'].bottom<=boxes['.transport'].y,'deck and sleeve shelf clear the shared transport');
  const a=report.sound=await ev(`(async()=>{
    const bars=new Set(),warm=[],cool=[];
    for(let i=0;i<14;i++){
      const m=RecordPlayer3D.inspect().meters;
      bars.add(m.bands.map(b=>Math.round(b*50)).join(','));
      warm.push(m.warm);cool.push(m.cool);
      await new Promise(r=>setTimeout(r,86));
    }
    return {samples:bars.size,warm:Math.max(...warm),cool:Math.max(...cool),led:$('#deckLeds rect[transform]').getAttribute('transform')};
  })()`);
  assert(a.samples>4&&a.warm>0&&a.cool>0,'both lights and twelve bands follow decoded sound');
  await capture('vinyl-night');
  await click('#play');
  assert(await until('audio.paused&&RecordPlayer3D.inspect().meters.bands.every(b=>b===0)'), 'pause releases all lamps');
  // The turntable uses the same live controls as the other five rooms.
  for(const [trigger,menu] of [['transportFx','quickSettings'],['noiseQuick','noiseMenu'],['listeningToolsButton','abMenu'],['sleepTimer','sleepMenu']]){
    const folded=await ev("!!document.getElementById('"+trigger+"').closest('#transportPalette')");
    if(folded){await click('#transportMore');await wait(360);}
    await click('#'+trigger);await wait(380);
    const shown=await ev("(()=>{const n=document.getElementById('"+menu+"'),r=n.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight+1&&getComputedStyle(n).visibility==='visible'})()");
    assert(shown&&await ev('audio.paused&&MusicSpace.mode==="vinyl"'),'The shared '+menu+' opens on the paused record');
    await key('Escape','Escape',27);await wait(325);
    assert(await ev("!document.getElementById('"+menu+"').getClientRects().length"),'Escape closes '+menu);
    if(await ev("$('#transportPalette').matches(':popover-open')")){await key('Escape','Escape',27);await wait(340);}
  }
  await click('#deckAlbum');
  assert(await ev("!$('#pickedRecord').hidden&&$('#pickedName').textContent===state.tracks[state.current].album"),'album cover opens the playing record');
  await key('Escape','Escape',27);
  assert(await ev("$('#pickedRecord').hidden&&document.activeElement===$('#deckAlbum')"),'Escape returns to the same album button');
  await ev("replacePlayQueue([state.tracks[0].id]);window.__priorSlot=JSON.stringify(state.playQueue[0]);window.__priorClock=MusicSpace.clock()");
  await click('#rackSearch');await connection.call('Input.insertText',{text:'轮廓'});
  assert(await until("$('#recordShelf .sleeve strong')?.textContent==='清晨的信'&&document.querySelectorAll('#recordShelf .sleeve').length===1"),'song title finds its containing sleeve');
  await key('Enter','Enter',13);await wait(300);
  assert(await ev("!$('#pickedRecord').hidden&&$('#recordTracks').children.length===3&&$('#recordTracks .rack-match strong')?.textContent==='春的轮廓'"),'Enter opens the matching record');
  await capture('vinyl-sleeve');
  await click('#recordNext');
  assert(await ev("state.playQueue.length===3&&state.playQueue[0].trackId===state.tracks[1].id&&state.playQueue[1].trackId===state.tracks[2].id&&JSON.stringify(state.playQueue[2])===__priorSlot"),'queue insert preserves prior entry identity and order');
  assert(await ev("audio.paused&&Math.abs(MusicSpace.clock()-__priorClock)<.1&&document.activeElement===$('#rackSearch')"),'insertion leaves playback paused at the original position');
  await ev("$('#rackSearch').value='';$('#rackSearch').dispatchEvent(new Event('input'));Appearance.set('light')");
  if(!fallback)await click('#deckView2d');await wait(740);
  await click('#play');
  assert(await until("RecordPlayer3D.mode==='2d'&&RecordPlayer3D.inspect().meters.bands.some(v=>v>.05)"),'flat deck also responds to audio');
  assert(await ev("$('#rackStatus').textContent.includes('2 首排在待播队列开头')"),'queue confirmation stays in the rack without covering transport');
  await capture('vinyl-paper');
  await ev('state.comfortMotion=true;syncComfortMotion()');
  assert(await until("RecordPlayer3D.inspect().meters.bands.every(v=>v===0)&&!audio.paused"),'reduced motion leaves audio untouched');
  await ev("state.comfortMotion=false;syncComfortMotion();ListeningDesign.go('standard')");await wait(720);
  assert(await ev("!RecordPlayer3D.inspect().active&&!audio.paused&&document.querySelectorAll('#play').length===1"),'the player retains a single transport without interruption');
};

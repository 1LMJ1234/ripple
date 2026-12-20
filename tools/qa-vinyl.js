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
    await SourceBrowser.original();await ListeningDesign.go('vinyl');
  })()`);
  report.audio={fixtures:'Bundled recording. The local fixture album has two labelled WAV tracks.',gain:76,mutedOutput:true};
  assert(await until("state.tracks[state.current]?.source==='studio'&&!audio.paused&&audio.readyState>=2"),'studio audio runs on the original engine');
  assert(await until(fallback?"RecordPlayer3D.mode==='2d'&&!RecordPlayer3D.ready":"RecordPlayer3D.ready&&!RecordPlayer3D.inspect().morphing"),'deck has settled on the requested renderer');
  await wait(700);
  await ev("MusicSpace.seek(17.5)");
  assert(await until("!$('#deckLyric').hidden&&$('#deckLyric').textContent.length>0"),'lyric text appears on the turntable');
  const m=report.geometry=await ev(`(()=>{
    const boxes=Object.fromEntries(['#vinylRoom','.record-shelf','.turntable-stage','.now-record','#deckModel','#turntableSurface','.deck-console','.transport','#deckLyric'].map(id=>{
      const el=$(id),{x,y,width,height,bottom,right}=el.getBoundingClientRect();
      return [id,{x,y,width,height,bottom,right}];
    }));
    const blocked=['#deckAlbum','#rackFilter','#rackSearch','#previous','#play','#next','#volume','#stylus','#deckView2d','#deckOptions>summary'].filter(id=>{
      const el=$(id),b=el.getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
      return !el.contains(hit);
    });
    return {boxes,blocked,mode:RecordPlayer3D.mode,inside:Object.values(boxes).every(b=>b.x>=0&&b.y>=0&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1)};
  })()`);
  const boxes=m.boxes;
  assert(m.inside&&!m.blocked.length,'all mounted controls have unoccluded hit targets');
  assert(boxes['#deckLyric'].height>=30&&boxes['#deckLyric'].bottom<=boxes['#turntableSurface'].y,'the lyric has reserved height');
  assert(boxes['#turntableSurface'].width>315&&boxes['#turntableSurface'].height>=213&&boxes['.deck-console'].bottom<boxes['.transport'].y,'large deck and separate progress controls');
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
  await click('#deckAlbum');
  assert(await ev("!$('#pickedRecord').hidden&&$('#pickedName').textContent===state.tracks[state.current].album"),'album cover opens the playing record');
  await key('Escape','Escape',27);
  assert(await ev("$('#pickedRecord').hidden&&document.activeElement===$('#deckAlbum')"),'Escape returns to the same album button');
  await ev("replacePlayQueue([state.tracks[0].id]);window.__priorSlot=JSON.stringify(state.playQueue[0]);window.__priorClock=MusicSpace.clock()");
  await click('#rackSearch');await connection.call('Input.insertText',{text:'轮廓'});
  assert(await until("$('#recordShelf .sleeve strong')?.textContent==='清晨的信'&&document.querySelectorAll('#recordShelf .sleeve').length===1"),'song title finds its containing sleeve');
  await key('Enter','Enter',13);await wait(300);
  assert(await ev("!$('#pickedRecord').hidden&&$('#recordTracks').children.length===2&&$('#recordTracks .rack-match strong')?.textContent==='春的轮廓'"),'Enter opens the matching record');
  await capture('vinyl-sleeve');
  await click('#recordNext');
  assert(await ev("state.playQueue.length===3&&state.playQueue[0].trackId===state.tracks[0].id&&state.playQueue[1].trackId===state.tracks[1].id&&JSON.stringify(state.playQueue[2])===__priorSlot"),'queue insert preserves prior entry identity and order');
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
  assert(await ev("!RecordPlayer3D.inspect().active&&!audio.paused&&document.querySelectorAll('#play').length===1"),'player controls reunite without interruption');
};

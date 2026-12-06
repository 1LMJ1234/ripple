'use strict';

module.exports = async ({ evaluate, call, assert, capture, wait, report, seek, click, key }) => {
  const audit = report.collageCamera = {};
  async function until(expression, limit = 5000) {
    const deadline = Date.now() + limit;
    do {
      const result = await evaluate(expression);
      if (result) return result;
      await wait(25);
    } while (Date.now() < deadline);
    return null;
  }
  const focus = () => evaluate('window.__cameraFocus()');
  const settled = () => until('MusicSpace.inspect().wallRaf === 0');
  const paused = () => evaluate('setPlaybackIntent(false);audio.pause()');
  const camera = () => evaluate('MusicSpace.inspect().camera');
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const rememberQueue = () => evaluate(`(() => {
    window.__cameraQueue=structuredClone(state.playQueue);
    window.__cameraGeneration=state.trackSelectionGeneration;
  })()`);
  const matchesHead = (index=0) => evaluate(`(() => {
    const expected=__cameraQueue[${index}];
    return state.trackSelectionGeneration===__cameraGeneration+1
      && state.tracks[state.current].id===expected.trackId
      && MusicSpace.inspect().playingEntryId===expected.queueEntryId
      && JSON.stringify(state.playQueue)===JSON.stringify(__cameraQueue.filter((_,i)=>i!==${index}));
  })()`);
  async function wheel(deltaX,deltaY) {
    const point=await evaluate(`(() => {
      const rect=$('#collageViewport').getBoundingClientRect();
      return {x:Math.round(rect.x+rect.width*.68),y:Math.round(rect.y+rect.height*.46)};
    })()`);
    await call('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX,deltaY});
  }

  await evaluate(`(async () => {
    await EntryMotion.finished;
    Appearance.set('gallery');
    state.comfortMotion=false;
    syncComfortMotion();
    state.playbackEngine?.configure({gapless:false,crossfadeSeconds:0,normalization:false});
    window.__cameraTransitions=[];
    const engine=state.playbackEngine,commit=engine.options.commitTrack;
    engine.options.commitTrack=function(song,transition){
      const at=performance.now();
      const accepted=commit.call(this,song,transition);
      if(accepted)window.__cameraTransitions.push({trackId:song.id,transition,at});
      return accepted;
    };
    const [song, other]=state.tracks;
    song.title='夜行唱片';
    song.artist='合成音频 A';
    song.coverUrl='assets/scene-previews/reeds.png';
    other.title='窗边的回声';
    other.artist='合成音频 B';
    other.coverUrl='assets/scene-previews/mirror-tide.png';
    replacePlayQueue(Array.from({length:30},(_,i)=>i%2?other.id:song.id));
    await ListeningDesign.go('collage');
    MusicSpace.focusCurrent(true);
    MusicSpace.clearSelection();
    MusicSpace.setAtmosphere({mode:'center'});
    window.__cameraFocus=()=>{
      const card=document.activeElement?.closest('.queue-poster'),r=card?._wallRect;
      return r?{entry:card.dataset.entry,instance:card.dataset.instance,x:r.x,y:r.y,width:r.width,height:r.height}:null;
    };
    window.__cameraFocusHead=()=>{
      const wall=MusicSpace.inspect(),id=MusicSpace.instanceIdFor(wall.playingEntryId,'0:0');
      [...document.querySelectorAll('.queue-poster.current')].find(card=>card.dataset.instance===id)?.focus({preventScroll:true});
    };
    window.__cameraFocusHead();
  })()`);
  assert(await until('!!window.__cameraFocus()'), 'the real head poster takes focus');
  audit.seam = { before: await focus() };
  await key('ArrowLeft','ArrowLeft',37);
  await settled();
  audit.seam.after = await focus();
  if(audit.seam.after?.instance!==audit.seam.before.instance){
    assert(await until(`(() => {
      const wall=MusicSpace.inspect(),r=document.activeElement?._wallRect,b=wall.blurFocus;
      return wall.followSuspended && wall.activatedEntry==='' && wall.selected==='' && r && b && !wall.blurRaf &&
        Math.hypot(b.x-r.x-r.width/2-wall.camera.x,b.y-r.y-r.height/2-wall.camera.y)<.55;
    })()`), 'the keyboard focus takes the focal light without expanding a poster');
  }
  await capture('01-keyboard-across-seam');

  if (await evaluate('MusicSpace.inspect().followSuspended')) await click('#collageFocus');
  await settled();
  await evaluate(`(() => {
    document.activeElement?.blur();
    window.__cameraQueue=structuredClone(state.playQueue);
    window.__cameraGeneration=state.trackSelectionGeneration;
    window.__cameraHead=MusicSpace.inspect().playingEntryId;
    audio.loop=false;
  })()`);
  await seek(await evaluate('Math.max(0,audio.duration-.5)'));
  await evaluate('setPlaybackIntent(true);void playAudio()');
  assert(await until('state.trackSelectionGeneration === __cameraGeneration+1 && !audio.paused && audio.currentTime<1.3'),
    'natural end starts the next occurrence of the same song from the beginning');
  await settled();
  audit.natural = await evaluate(`(() => {
    const wall=MusicSpace.inspect();
    return { prior:__cameraHead, expected:__cameraQueue[0], actual:wall.playingEntryId, time:audio.currentTime,
      remaining:JSON.stringify(state.playQueue)===JSON.stringify(__cameraQueue.slice(1)),
      current:state.tracks[state.current].id,
      signaled:[...document.querySelectorAll('.queue-poster[aria-current=true]')].map(card=>card.dataset.entry) };
  })()`);
  await paused();
  await wait(420);
  await capture('02-repeated-slot-head');
  assert(audit.seam.after?.instance!==audit.seam.before.instance &&
    Math.abs((audit.seam.after?.x??Infinity)-audit.seam.before.x+audit.seam.before.width)<1 &&
    audit.seam.after?.y===audit.seam.before.y,'left moves to the adjacent visible copy across the wall seam');
  assert(audit.natural.remaining && audit.natural.prior!==audit.natural.actual &&
    audit.natural.actual===audit.natural.expected.queueEntryId && audit.natural.current===audit.natural.expected.trackId &&
    audit.natural.signaled.length>0 && audit.natural.signaled.every(id=>id===audit.natural.actual),
    'the consumed slot becomes the only current poster identity');

  assert(await evaluate(`(() => {
    const mark=$('#collageNowMark'),card=$('.queue-poster[aria-current=true]');
    const a=mark.getBoundingClientRect(),b=card.getBoundingClientRect();
    return !mark.hidden&&mark.textContent==='已暂停夜行唱片'&&card.dataset.entry===MusicSpace.inspect().playingEntryId&&
      Math.abs(a.bottom-b.bottom)<7&&a.left>=b.left&&
      Number(getComputedStyle(mark).zIndex)>Number(getComputedStyle($('#collageCenterBlur')).zIndex);
  })()`), 'one readable playing-head plaque stays above the blur sampler');

  const beforeWheel=await camera();
  await wheel(285,685);
  assert(await until('MusicSpace.inspect().followSuspended && !MusicSpace.inspect().wallRaf'),'manual browse settles and suspends automatic following');
  const explored=await camera();
  assert(distance(explored,beforeWheel)>300 && await evaluate(`$('#collageFocus').hasAttribute('data-follow-paused') &&
    $('#collageFollowState').textContent==='跟随已暂停'`),'the return control shows why the camera is staying here');
  await rememberQueue();
  await click('#next');
  assert(await matchesHead(),'the transport Next preserves the consumed slot on the wall');
  await paused();
  assert(distance(explored,await camera())<.5,'a transport advance leaves the browsed camera in place');
  await evaluate("ListeningDesign.go('stage')");
  await evaluate("ListeningDesign.go('collage')");
  assert(distance(explored,await camera())<.5,'the collage restores its explored position after a visit to the lyric stage');
  await click('#collageFocus');
  assert(await settled() && await evaluate(`(() => {
    const card=$('.queue-poster[aria-current=true]'),v=$('#collageViewport').getBoundingClientRect(),r=card?.getBoundingClientRect();
    return !MusicSpace.inspect().followSuspended && !$('#collageFollowState').textContent &&
      r && Math.abs(r.left+r.width/2-v.left-v.width/2)<2;
  })()`), 'return resumes following and centers the new head');
  await capture('03-return-to-playing');

  await evaluate("MusicSpace.filter('窗边');");
  assert(await evaluate(`MusicSpace.inspect().query==='窗边' &&
    $('#collageFollowState').textContent==='跟随已暂停'`),'a search holds its own camera and marks following paused');
  await click('#collageFocus');
  assert(await settled() && await evaluate(`!MusicSpace.inspect().query&&!$('#collageSearch').value &&
    $('.queue-poster[aria-current=true]')?.dataset.entry===MusicSpace.inspect().playingEntryId`),
    'return clears a filter and locates the exact playing slot');

  await rememberQueue();
  await click('#collageManage');
  await click('#queueList .queue-row:nth-child(3) .queue-row-play');
  assert(await matchesHead(2),'playing a queue drawer row transfers its slot identity to the wall');
  await paused();

  await evaluate(`(() => {
    const [song,other]=state.tracks;
    selectTrack(0,false,{deferEnrichment:true});
    replacePlayQueue([other.id,other.id,song.id]);
    state.playbackEngine.configure({gapless:true,crossfadeSeconds:0,normalization:false});
  })()`);
  assert(await until('audio.readyState>=2'),'the local PCM handoff has playable input');
  await seek(await evaluate('Math.max(0,audio.duration-2.5)'));
  await rememberQueue();
  await evaluate('setPlaybackIntent(true);void playAudio()');
  assert(await until('state.playbackEngine.bufferState?.next?.track.id===__cameraQueue[0].trackId'),'the actual gapless engine schedules the following local source');
  assert(await until('state.trackSelectionGeneration===__cameraGeneration+1 && state.playbackEngine.bufferState?.track.id===__cameraQueue[0].trackId') &&
    await matchesHead() && await evaluate("__cameraTransitions.at(-1)?.transition==='gapless'"),
    'a gapless promotion consumes and displays the correct repeated slot');
  audit.gapless = await evaluate('state.playbackEngine.inspect()');
  await paused();

  await evaluate(`(() => {
    const [song,other]=state.tracks;
    selectTrack(0,false,{deferEnrichment:true});
    replacePlayQueue([other.id,other.id,song.id]);
    state.playbackEngine.configure({gapless:false,crossfadeSeconds:1,normalization:false});
  })()`);
  assert(await until('audio.readyState>=2'),'the crossfade has a loaded local source');
  await seek(await evaluate('Math.max(0,audio.duration-2)'));
  await rememberQueue();
  await evaluate('setPlaybackIntent(true);void playAudio()');
  assert(await until('state.playbackEngine.fade?.track.id===__cameraQueue[0].trackId'),'a real crossfade starts on the queued source');
  const advanced=await until('state.trackSelectionGeneration===__cameraGeneration+1');
  audit.crossfade = await evaluate('state.playbackEngine.inspect()');
  audit.transitions = await evaluate('__cameraTransitions');
  assert(advanced && await matchesHead() &&
    await evaluate("__cameraTransitions.at(-1)?.transition==='crossfade'"),
    'the crossfade promotes the first duplicate slot and retains the next copy');
  audit.overlap=await until(`(() => {
    if(audio.paused||state.playbackEngine.pendingPromotion)return null;
    return audio.currentTime-(performance.now()-__cameraTransitions.at(-1).at)/1000;
  })()`);
  assert(audit.overlap>.35,'the promoted source continues past the part already heard during the crossfade');
  await paused();

  await evaluate(`(() => {
    state.playbackEngine.configure({gapless:false,crossfadeSeconds:0,normalization:false});
    replacePlayQueue(Array.from({length:4999},(_,i)=>state.tracks[i%2].id));
    MusicSpace.focusCurrent(true);
  })()`);
  await wheel(500,12400);
  assert(await settled() && await evaluate('MusicSpace.inspect().followSuspended'), 'the long queue allows an independent browsing position');
  const away=await camera();
  await click('#collageFocus');
  const approaching=await camera();
  audit.longReturn={away,approaching,distance:distance(away,approaching)};
  assert(audit.longReturn.distance>8000,'long-distance return reframes before the short camera approach');
  assert(await settled() && await evaluate(`MusicSpace.inspect().entries===5000 && MusicSpace.inspect().nodes<=100 &&
    $('.queue-poster[aria-current=true]')?.dataset.entry===MusicSpace.inspect().playingEntryId`),
    'the full 5000-slot queue settles with a bounded number of live posters');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await wheel(350,840);
  assert(await until('MusicSpace.inspect().followSuspended'),'reduced motion keeps browsing functionality');
  await click('#collageFocus');
  assert(await evaluate(`!MusicSpace.inspect().wallRaf && !$('#collageWorld').getAnimations().length &&
    $('.queue-poster[aria-current=true]')?.dataset.entry===MusicSpace.inspect().playingEntryId`),
    'reduced motion returns immediately with no lingering camera or reveal animation');
};

'use strict';

module.exports=async ({evaluate,call,assert,capture,wait,report,seek})=>{
  const a={t:.48,text:'先听风声',trans:'Listen to the wind.',words:[
    {text:'先听',startTime:.48,endTime:.88},{text:'风声',startTime:.93,endTime:1.94}
  ]};
  const b={t:2.55,text:'追随远处的光',trans:'Follow the distant light.',words:[
    {text:'追随',startTime:2.55,endTime:3.1},{text:'远处的光',startTime:3.21,endTime:4.42}
  ]};
  const c={t:5.5,text:'回声停在窗边',trans:'The echo rests by the window.',words:[
    {text:'回声',startTime:5.5,endTime:6.06},{text:'停在窗边',startTime:6.08,endTime:7.45}
  ]};
  async function until(expression,limit=4000){
    for(const start=Date.now();Date.now()-start<limit;){
      const value=await evaluate(expression);
      if(value)return value;
      await wait(16);
    }
    return null;
  }
  const mouse=(type,point,buttons=0)=>call('Input.dispatchMouseEvent',{
    type,...point,button:type==='mouseMoved'&&!buttons?'none':'left',buttons,clickCount:type==='mouseMoved'?0:1
  });
  async function key(key,code,windowsVirtualKeyCode){
    await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode});
  }
  async function point(selector,time){
    return evaluate(`(()=>{const input=$(${JSON.stringify(selector)}),r=input.getBoundingClientRect();
      const thumb=parseFloat(getComputedStyle(input).getPropertyValue('--range-thumb-size'))||0;
      const x=r.left+thumb/2+(r.width-thumb)*(${time}/audio.duration),y=r.y+r.height/2;
      return {x,y,hit:document.elementFromPoint(x,y)===input};})()`);
  }
  async function hold(selector,from,to){
    const first=await point(selector,from),last=await point(selector,to);
    assert(first.hit&&last.hit,'the visible range owns both physical pointer targets');
    await mouse('mouseMoved',{x:first.x,y:first.y});
    await mouse('mousePressed',{x:first.x,y:first.y},1);
    await mouse('mouseMoved',{x:last.x,y:last.y},1);
    return {x:last.x,y:last.y};
  }
  const pvLine="$('#pvStageCaption p').textContent",card="$('#seekPreview')",stage="$('#performanceStage')";
  const counts="[__heldSeeks,Number(audio.currentTime.toFixed(3))]";
  const identity=()=>evaluate('JSON.stringify([state.tracks[state.current]?.id,state.trackSelectionGeneration,audio.currentSrc,state.playQueue])');
  await evaluate(`(async()=>{await EntryMotion.finished;await ListeningDesign.go('stage');Appearance.set('dark');
    ListeningStudio.set('stageStyle','pv');ListeningStudio.set('pvFitLyrics',true);ListeningStudio.set('globalAppearance','words');
    ListeningStudio.set('appearanceScope','all');setLyrics(${JSON.stringify([a,b,c])},'');
    window.__heldSeeks=0;audio.addEventListener('seeking',()=>__heldSeeks++);})()`);
  await seek(.88);
  assert(await until(`${pvLine}===${JSON.stringify(a.text)}&&!SceneTransitions.status().stageCopy&&!PVStage.inspect().transitioning`),'initial lyric and transitions settle at the actual paused position');
  const original=await identity(),before=await evaluate(counts);
  const hover=await point('#seek',6.45);
  await mouse('mouseMoved',{x:hover.x,y:hover.y});
  assert(await until(`!${card}.hidden&&${card}.querySelector('p').textContent===${JSON.stringify(c.text)}&&${pvLine}===${JSON.stringify(a.text)}`),
    'hover previews the target lyric without replacing the actual stage');
  assert(await evaluate(`[...${card}.querySelectorAll('.seek-preview-word')].some(n=>{const p=parseFloat(n.style.getPropertyValue('--sung'));return p>0&&p<100;})`),
    'the floating readout shows the authored word progress');
  const cardBox=await evaluate(`(()=>{const r=${card}.getBoundingClientRect(),a=$('#seek').getBoundingClientRect();return [r.left,r.right,r.bottom,a.top,innerWidth]})()`);
  assert(cardBox[0]>=11&&cardBox[1]<=cardBox[4]-11&&cardBox[2]<=cardBox[3]-9,'preview follows the slider while staying within the native window');

  let held=await hold('#seek',.88,6.45);
  try{
    assert(await until(`${stage}.hasAttribute('data-seek-preview')&&PVStage.inspect().index===2&&${pvLine}===${JSON.stringify(c.text)}&&PVStage.inspect().wordProgress?.progress>0`),
      'PV previews the target cue and real current word while the pointer is held');
    const audit=report.heldSeek={};
    audit.during=await evaluate(`(()=>{const p=PVStage.inspect(),node=${card};return {progress:p.wordProgress,glints:p.glints,trails:p.trails,
      badge:node.hasAttribute('data-stage-badge'),subtitleGap:node.getBoundingClientRect().top-$('#pvStageCaption').getBoundingClientRect().bottom,
      position:audio.currentTime,actualIndex:state.lyricIndex,tick:$('#seek').style.getPropertyValue('--seek-live'),seeks:__heldSeeks};})()`);
    assert(audit.during.badge&&audit.during.subtitleGap>=3,'the compact timestamp leaves the stage subtitles clear');
    assert(audit.during.glints===0&&audit.during.trails===0&&audit.during.actualIndex===0&&audit.during.seeks===before[0]
      &&Math.abs(audit.during.position-before[1])<.03&&Math.abs(parseFloat(audit.during.tick)-11)<1,
    'dragging keeps audio, actual lyric state, and playhead marker at the source position');
    await capture('01-held-seek-PV');
    const earlier=await point('#seek',3.63);held={x:earlier.x,y:earlier.y};
    await mouse('mouseMoved',held,1);
    audit.dragLight=await until('ParticleMotes.inspect().range',160);
    assert(audit.dragLight?.kind==='timeline'&&Math.abs(audit.dragLight.x-held.x)<4&&audit.dragLight.extent<=76,
      'slider caustic follows the visible thumb on reversal');
    assert(await until(`${pvLine}===${JSON.stringify(b.text)}&&PVStage.inspect().index===1&&__heldSeeks===${before[0]}`),
      'a held reversal changes the preview without seeking');
    await key('Escape','Escape',27);
    assert(await until(`${pvLine}===${JSON.stringify(a.text)}&&!state.draggingSeek&&${card}.hidden&&!$('#seek').hasAttribute('data-seek-hold')`),
      'Escape clears the preview and restores the real lyric');
    const ignored=await point('#seek',6.2);held={x:ignored.x,y:ignored.y};
    await mouse('mouseMoved',held,1);
    assert(await evaluate("!ParticleMotes.inspect().range&&!$('#seek').hasAttribute('data-range-drag')"),'Escape cancels the thumb light through release');
  }finally{await mouse('mouseReleased',held);}
  await wait(180);
  assert(JSON.stringify(await evaluate(counts))===JSON.stringify(before),'releasing after Escape sends no seek');

  held=await hold('#seek',.88,6.45);
  await mouse('mouseReleased',held);
  assert(await until(`__heldSeeks===${before[0]+1}&&!audio.seeking&&Math.abs(audio.currentTime-6.45)<.10&&audio.paused&&${pvLine}===${JSON.stringify(c.text)}`),
    'release commits one accurate native seek and preserves pause');
  await wait(180);
  assert((await evaluate(counts))[0]===before[0]+1&&await identity()===original,'one drag never changes the song, source, or queue');

  await seek(.92);
  const liveStart=await evaluate(counts);
  await evaluate('setPlaybackIntent(true);playAudio()');
  held=await hold('#seek',1.0,6.45);
  try{
    assert(await until(`audio.currentTime>1.25&&audio.currentTime<2.5&&!audio.paused&&__heldSeeks===${liveStart[0]}&&${pvLine}===${JSON.stringify(c.text)}`),
      'audio continues at its own time while the held stage previews another lyric');
    await key('Escape','Escape',27);
    assert(await until(`${pvLine}===${JSON.stringify(a.text)}&&!audio.paused&&!state.draggingSeek`),'cancelling a live preview resumes the actual stage without pausing');
  }finally{await mouse('mouseReleased',held);}
  await evaluate('setPlaybackIntent(false);audio.pause()');

  await evaluate("ListeningStudio.set('stageStyle','folio_glow')");
  await seek(.9);
  const folio="$('#performanceStage .folio-stage [aria-current=true] .folio-line')?.textContent";
  assert(await until(`${folio}===${JSON.stringify(a.text)}&&!SceneTransitions.status().stageCopy`),'the text layout is ready at the actual cue');
  const count=await evaluate('__heldSeeks');
  held=await hold('#seek',.9,3.62);
  try{
    assert(await until(`${folio}===${JSON.stringify(b.text)}&&__heldSeeks===${count}`),'the same held sample previews a text layout');
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    assert(await until(`${folio}===${JSON.stringify(b.text)}&&!SceneTransitions.status().stageCopy`),'reduced motion retains the target cue without a copied stage');
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',...held,button:'left',buttons:1});
    await evaluate("$('#seek').dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:1}));");
    assert(await until(`${folio}===${JSON.stringify(a.text)}&&!state.draggingSeek`),'pointer cancellation restores the current lyric');
  }finally{await mouse('mouseReleased',held);}
  await call('Emulation.setEmulatedMedia',{features:[]});

  await evaluate("switchView('library',{transition:false})");
  assert(await until("$('#miniSeek').getBoundingClientRect().width>10"),'mini transport is available outside the player');
  held=await hold('#miniSeek',.9,3.62);
  try{
    assert(await until(`${card}.hasAttribute('data-held')&&${card}.querySelector('p').textContent===${JSON.stringify(b.text)}&&__heldSeeks===${count}`),
      'mini transport has the same provisional lyric card and no interim seek');
    await capture('02-held-seek-mini');
  }finally{await mouse('mouseReleased',held);}
  assert(await until(`__heldSeeks===${count+1}&&!audio.seeking&&Math.abs(audio.currentTime-3.62)<.10&&audio.paused`),'mini transport also submits exactly once');
  await evaluate("$('#miniSeek').focus()");
  await key('Home','Home',36);
  assert(await until(`__heldSeeks===${count+2}&&audio.currentTime<.08`),'keyboard seeking keeps its native immediate behavior');
  assert(await identity()===original,'layout and transport tests keep the actual selection and queue identity');
  const switching=await evaluate('({generation:state.trackSelectionGeneration,id:state.tracks[1].id,queue:JSON.stringify(state.playQueue)})');
  held=await hold('#miniSeek',.05,6.55);
  await evaluate('selectTrack(1,false,{deferEnrichment:true})');
  await mouse('mouseReleased',held);
  assert(await until(`state.trackSelectionGeneration===${switching.generation+1}&&state.tracks[state.current].id===${JSON.stringify(switching.id)}
    &&audio.readyState>=1&&audio.currentTime<.15&&audio.paused&&!state.draggingSeek&&${card}.hidden
    &&JSON.stringify(state.playQueue)===${JSON.stringify(switching.queue)}`),'a new track discards the pending seek and retains its own start position');
};

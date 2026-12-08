'use strict';

module.exports=async ({evaluate,call,assert,report,wait,capture,click,seek})=>{
  const get=expression=>evaluate('ListeningStudio.inspect().rehearsal'+expression);
  async function until(expression){
    for(let count=0;count<140;count++){
      const result=await evaluate(expression);
      if(result)return result;
      await wait(24);
    }
    return null;
  }
  const choose=(label,value)=>evaluate(`(()=>{const select=document.querySelector('select[aria-label="'+${JSON.stringify(label)}+'"]');
    select.value=${JSON.stringify(value)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await evaluate(`(async()=>{await EntryMotion.finished;await ListeningDesign.go('stage');
    ListeningStudio.set('stageStyle','pv');ListeningStudio.set('pvStyle','script');ListeningStudio.set('lyricHandoff','glide');
    ListeningStudio.set('pvFitLyrics',true);state.lyricTrans=true;
    setLyrics([{t:.25,text:'灯火越过这一页',trans:'The light crosses this page.',words:[
      {text:'灯火越过',startTime:.25,endTime:.85},{text:'这一页',startTime:1.1,endTime:2.2}]},
      {t:3.8,text:'光落在窗边',trans:'Light falls by the window.'}],'');
    ListeningStudio.openMenu('排演预览',true);
  })()`);
  await wait(350);
  report.rehearsal=await evaluate(`(()=>{const select=$('.studio-stage-preview select');
    return {chosen:select?.value,styles:[...select?.options||[]].map(option=>option.value)};})()`);
  await capture('01-rehearsal');
  assert(report.rehearsal.chosen==='pv','rehearsal opens with the current PV composition');
  await seek(.56);
  assert(await until('ListeningStudio.inspect().rehearsal?.pv?.painted>0 && $("#pvStageField").width>$(".pv-rehearsal-field").width'),
    'the compact PV box and the main stage have separate raster surfaces');
  assert(await until("ListeningStudio.inspect().rehearsal?.pv?.handoff==='glide' && PVStage.inspect().handoff==='glide'"),
    'the audition and live PV renderers share the selected lyric handoff');
  const snapshot=()=>evaluate('JSON.stringify([state.trackSelectionGeneration,audio.src,audio.currentTime,state.playQueue])');
  const original=await snapshot();
  await click('[data-preview-cue="1.65"]');
  assert(await until(`ListeningStudio.inspect().rehearsal?.pv?.shots?.length===2 &&
    document.querySelectorAll('.pv-rehearsal-caption [data-role=translation] [data-voice]').length===2`),
    'the sample chorus displays two independently timed voices and translations');
  assert(await until(`(()=>{const panel=$('.studio-preview-view'),rect=panel.getBoundingClientRect(),x=rect.left+rect.width/2;
    return [rect.top+4,rect.bottom-4].every(y=>panel.contains(document.elementFromPoint(x,y)));})()`),
    'previewing a cue leaves the entire lyric canvas visible');
  report.rehearsal.duet=await get('.pv.shots');
  assert(await snapshot()===original,'cue jumps use the isolated sample clock and leave playback in place');
  await capture('02-rehearsal-duet');
  await click('[data-preview-cue="9.4"]');
  assert(await until(`ListeningStudio.inspect().rehearsal?.pv?.section==='interlude' && $('.pv-rehearsal-caption p').textContent==='间奏'`),
    'the sample interlude leaves the reading area clear');
  await click('[data-preview-action="play"]');
  assert(await until('ListeningStudio.inspect().rehearsal?.time>9.54 && ListeningStudio.inspect().rehearsal?.playing'),
    'sample playback advances independently');
  await click('[data-preview-action="play"]');
  const paused=await get('.time');
  await wait(150);
  assert(await get('.time')===paused&&await snapshot()===original,'stopping the sample keeps both clocks stationary');
  await click('[data-preview-source="live"]');
  assert(await until(`$('.pv-rehearsal-caption p')?.textContent==='灯火越过这一页' &&
    !!$('.studio-preview-controls input[hidden]')`),'current song draws its own cue without exposing the sample seek control');
  await seek(1.35);
  assert(await until('ListeningStudio.inspect().rehearsal?.pv?.voiceProgress?.some(word=>word.progress>0&&word.progress<1)'),
    'the live audition advances through the media-timed word sweep');
  await choose('排演 PV 风格','stanzas');
  assert(await until(`ListeningStudio.inspect().rehearsal?.pv?.variant==='stanzas' && PVStage.inspect().variant==='script'`),
    'trying another composition preserves the real stage until Apply');
  const beforeApply=await snapshot();
  await click('[data-preview-action="apply"]');
  assert(await until(`PVStage.inspect().variant==='stanzas' && ListeningStudio.inspect().prefs.pvStyle==='stanzas'`) &&
    await snapshot()===beforeApply,'Apply changes the composition while preserving media and queue');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await click('[data-preview-source="sample"]');
  await click('[data-preview-cue="1.65"]');
  assert(await until('ListeningStudio.inspect().rehearsal?.pv?.tuning?.motion===0 && !ListeningStudio.inspect().rehearsal?.pv?.transitioning'),
    'the rehearsal respects reduced motion');
  await choose('排演样式','folio_glow');
  assert(await until('!$(".pv-rehearsal-field") && !!$(".studio-preview-view .folio-stage")'),
    'returning to a Folio composition releases the temporary PV surface');
  await choose('排演样式','pv');
  await click('[data-preview-action="play"]');
  await evaluate('ListeningStudio.closeMenu()');
  assert(await until('!ListeningStudio.inspect().rehearsal && !$(".pv-rehearsal-field") && PVStage.inspect().active'),
    'closing an active rehearsal disposes the sample and keeps the main renderer alive');
};

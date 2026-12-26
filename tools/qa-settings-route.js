'use strict';
// Run with the isolated native desktop harness, two local WAV files and muted output.
module.exports=async({evaluate:ev,report,click,capture,wait,assert,connection})=>{
  const key=async(key,code,windowsVirtualKeyCode,modifiers=0)=>{
    for(const type of ['keyDown','keyUp'])await connection.call('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode,modifiers});
    await wait(210);
  };
  const esc=()=>key('Escape','Escape',27);
  const until=async expr=>{
    const end=Date.now()+3500;
    do{if(await ev(expr))return true;await wait(80);}while(Date.now()<end);
    return false;
  };
  await ev("EntryMotion.finished.then(()=>true)");
  await ev("ListeningDesign.go('standard').then(()=>true)");
  await ev("setPlaybackIntent(true);audio.loop=true;playAudio().then(()=>true)");
  await wait(460);
  const read=()=>ev(`(()=>{
    const p=$('#effectPanel'),q=$('#quickSettings'),active=document.activeElement;
    return {panel:p.classList.contains('open'),section:p.dataset.settingsDestination,
      focus:active.id||active.dataset.eq||active.dataset.page,
      eq:state.eqPreset,gains:state.eqGains.slice(),device:SoundLab.inspect().prefs.device,
      bands:$$(q.matches(':popover-open')?'#quickEqBands input':'#eqBands input').length,quick:q.matches(':popover-open')&&q.dataset.task,
      playing:!audio.paused,track:state.tracks[state.current]?.id,time:audio.currentTime,
      width:q.scrollWidth-q.clientWidth,visible:!!$(q.matches(':popover-open')?'#quickEqPresets':'#eqPresets').getClientRects().length};
  })()`);
  const initial=await read();
  await ev("UiLayout.openDestination('audio:.noise-setting')");
  await wait(380);
  assert(await ev("!!$('.noise-setting').getClientRects().length&&!$('.eq-setting').getClientRects().length"),'white noise is the previous visible section');
  await click('#closePanel');await wait(300);
  await click('#transportFx');await wait(250);
  const quick=report.quick=await read();
  await capture('eq-quick');
  assert(!quick.panel&&quick.quick==='eq'&&quick.visible&&quick.bands===10&&quick.width<=1&&quick.device===initial.device,'EQ opens in one click using the shared ten bands and tuning device');
  await click('#quickSettings [data-eq=vocal]');
  assert((await read()).eq==='vocal','quick preset uses the live EQ');
  await click('#quickRestore');
  const undone=await read();
  assert(undone.eq===initial.eq&&JSON.stringify(undone.gains)===JSON.stringify(initial.gains),'restore retrieves the original EQ exactly');
  await click('#quickSettings [data-eq=warm]');
  await click('#quickFull');await wait(400);
  const full=report.full=await read();
  await capture('eq-full');
  assert(full.panel&&!full.quick&&full.section==='.eq-setting'&&full.focus==='warm'&&full.eq==='warm'&&full.bands===10&&full.visible&&full.device===initial.device,'full EQ retains the recording, exact preset focus and actual controls');
  await click('.eq-links [data-page=soundFieldPage]');await wait(310);
  const hosted=await until("!!$('#soundLab[open][data-in-workspace]')&&!$('#soundFieldPage').hidden&&!!$('#effectPanel.open[data-lab-host]')&&$$('dialog[open]').length===1");
  if(!hosted){
    await capture('field-failure');
    report.fieldFailure=await ev("({panel:$('#effectPanel').classList.contains('open'),owner:$('#effectPanel').hasAttribute('data-lab-host'),workspace:$('#soundLab').hasAttribute('data-in-workspace'),field:!$('#soundFieldPage').hidden,dialogs:$$('dialog[open]').map(d=>d.id),focus:document.activeElement.id||document.activeElement.tagName})");
  }
  assert(hosted,
    'sound field uses the current settings surface with one modal owner');
  await click('#soundLabClose');await wait(390);
  const fromLab=report.fromLab=await read();
  assert(fromLab.panel&&fromLab.section==='.eq-setting'&&fromLab.focus==='soundFieldPage','return from the laboratory restores the source control');
  await esc();
  assert((await read()).quick==='eq'&&(await read()).focus==='quickFull','Escape restores the original quick editor');
  await esc();
  assert((await read()).focus==='transportFx','Escape restores original EQ trigger');
  await click('#transportFx');await esc();
  const after=await read();
  assert(after.focus==='transportFx'&&!after.quick&&!after.panel&&after.playing&&after.track===initial.track&&after.time!==initial.time&&
    await ev("$$('#effectPanel #eqBands input').length===10"),'quick dismissal leaves playback running with an independent complete editor');
  const revealNav=async()=>{
    if(await ev("!!document.body.dataset.listen&&!ListeningShell.hasNav()")){
      await click('#duetNav');await wait(300);
    }
  };
  await revealNav();
  await click('#sidebarSettings');await wait(300);
  await click('#settingsSearchToggle');
  assert(await ev("UiWorkflow.inspect().pins.includes('playback:#listeningTools')"),'legacy interface pin resolves after startup');
  await click('.finder-go[data-destination="audio:.eq-setting"]');await wait(310);
  assert((await read()).focus==='warm','pinned EQ and the quick sheet target the same preset');
  await click('#settingsSearchToggle');
  await connection.call('Input.insertText',{text:'人声远'});await wait(150);
  await key('Enter','Enter',13);
  assert(await ev("$('#soundLab').open&&!$('#soundFieldPage').hidden"),'user search wording resolves to spatial audio');
  await click('#soundLabClose');await wait(370);
  assert((await read()).focus==='settingsSearchToggle','return to the visible settings search control');
  await click('#closePanel');await wait(300);
  report.returnFromSettings=await ev("({focus:document.activeElement.id,origin:panelReturnFocus?.id,nav:ListeningShell.hasNav(),shown:getComputedStyle($('#sidebarSettings')).visibility})");
  assert((await read()).focus==='sidebarSettings','nested routes retain the outer settings origin');
  await ev("ExperienceTools.setPrivate(true,false)");
  const before=await ev("localStorage.getItem('ripple-settings-recent')");
  await ev("UiLayout.openDestination('interface:.backup-setting')");await wait(420);
  assert(await ev("!!$('.backup-setting').getClientRects().length")&&await ev("localStorage.getItem('ripple-settings-recent')")===before,'a migrated route works in private mode without updating recents');
  await ev("closePanel();ExperienceTools.setPrivate(false,false)");await wait(300);
  await revealNav();
  await click('#commandCenterButton');
  await connection.call('Input.insertText',{text:'均衡器'});await wait(180);
  await key('Enter','Enter',13);await wait(320);
  assert((await read()).focus==='warm','command center reveals the active preset');
  await esc();
  assert((await read()).focus==='commandCenterButton','command center retains a visible return target');
  await ev("UiLayout.openDestination('listening:#stageOutputSettings')");await wait(420);
  assert(await ev("!!$('#stageOutputOpen').getClientRects().length"),'secondary display has a direct route');
  await ev('closePanel()');await wait(380);
  await key('f','KeyF',70);
  assert(await until("MusicSpace.mode==='stage'&&$('#quickSettings').matches(':popover-open')&&!!$('#quickStageBody')"),'F opens the stage and one quick host');
  await wait(290);await capture('stage-quick');
  {
    await click('#quickStageBody [data-stage-action=library]');await wait(470);
    assert(await ev("!!$('#stageLibrary').getClientRects().length&&!$('#quickSettings').matches(':popover-open')&&$('#stageLibrary').children.length>0"),'stage quick settings and library are mutually exclusive');
    await capture('stage-library');
    await click('#closePanel');
  }
  assert(await ev("state.activeView==='player'&&MusicSpace.mode==='stage'&&!audio.paused"),'closing tools preserves the stage and playback');
};

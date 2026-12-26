'use strict';
// Native runner supplies an isolated profile, two local tracks and muted output.
module.exports=async({evaluate:ev,report,click,capture,wait,assert,connection,key})=>{
  const until=async(expr,limit=3500)=>{
    const end=Date.now()+limit;
    do{if(await ev(expr))return true;await wait(80);}while(Date.now()<end);
    return false;
  };
  const escape=()=>key('Escape','Escape',27);
  const home=()=>ev("!!$('#effectPanel.open[data-directory]')&&!!$('#settingsSearch').getClientRects().length");
  const enter=()=>key('Enter','Enter',13);
  const search=async text=>{
    await ev("$('#settingsSearch').focus();$('#settingsSearch').select()");
    await connection.call('Input.insertText',{text});await wait(70);
  };
  const route=async id=>{
    assert(await ev('UiLayout.openDestination('+JSON.stringify(id)+')'),'open '+id);
    await wait(185);
  };
  const inspect=()=>ev(`(()=>{
    const panel=$('#effectPanel'),tabs=$('#panelTabs'),bar=$('#settingsPlayback'),buttons=[...tabs.querySelectorAll('[role=tab]')];
    const active=[...panel.querySelectorAll(':scope > [data-panel-section]')].filter(n=>n.getClientRects().length);
    const rect=bar.getBoundingClientRect(),play=bar.querySelector('[data-action=play]').getBoundingClientRect();
    return {active:active.map(n=>n.id||n.className),tag:panel.dataset.settingsDestination,tab:state.panelTab,focus:document.activeElement.id,
      preview:!!$('#settingsPreview').getClientRects().length,overflow:panel.scrollWidth-panel.clientWidth,
      buttonWidths:buttons.map(n=>n.scrollWidth-n.clientWidth),rail:!!tabs.getClientRects().length,
      bar:rect.bottom<=innerHeight+1&&!!document.elementFromPoint(play.x+play.width/2,play.y+play.height/2)?.closest('#settingsPlayback'),
      current:state.tracks[state.current].id,playing:!audio.paused};
  })()`);
  await ev("EntryMotion.finished.then(()=>true)");
  await ev("ListeningDesign.go('standard').then(()=>true)");
  await ev("setPlaybackIntent(true);audio.loop=true;playAudio().then(()=>true)");
  await wait(430);
  const width=await ev('innerWidth'),compact=width<=940;
  const initial=await inspect();
  assert(await ev("$$('#panelTabs [data-panel-tab]').length===6&&NavCore.tabs.every(tab=>!!document.querySelector('[data-panel-tab='+tab+']'))"),'six navigation categories and keyboard tabs');
  const aliases={
    'audio:#listeningTools':'playback:#listeningTools','tools:.desktop-lyrics-setting':'listening:.desktop-lyrics-setting',
    'interface:.lyric-layout-setting':'listening:#studioSettings','interface:.backup-setting':'tools:.backup-setting',
    'environment:.scenes':'visual:.scenes','tools:.storage-layout-setting':'playback:.storage-layout-setting',
    'interface:#privateListening':'account:.privacy-shortcut-setting','audio:.eq-setting':'audio:.eq-setting'
  };
  for(const [old,id] of Object.entries(aliases))assert(await ev('UiLayout.resolveDestination('+JSON.stringify(old)+')')===id,'migrate '+old);
  const revealNav=async()=>{
    if(await ev("!!document.body.dataset.listen&&!ListeningShell.hasNav()")){
      await click('#duetNav');await wait(300);
    }
  };
  report.views={};
  for(const theme of ['light','dark']){
    await ev("Appearance.set('"+theme+"')");
    await revealNav();
    await click('#sidebarSettings');await wait(290);
    const shot=await inspect();
    assert(await home()&&shot.focus==='settingsSearch'&&shot.active.length===0&&shot.bar&&shot.rail&&shot.overflow<=1&&Math.max(...shot.buttonWidths)<=1,'directory with six visible categories, search, playback and no duplicate task in '+theme);
    assert(await ev("$('#settingsFinder').textContent.includes('已固定')&&$('#settingsFinder').textContent.includes('最近使用')"),'pin and history sections are present');
    await until("!$('#toast').classList.contains('show')");
    await capture(theme+'-home');
    await key('Tab','Tab',9);
    assert(await ev("document.activeElement.matches('.listen-action[data-symbol=type]')"),'Tab reaches the first task on the directory');
    assert(await ev("$$('.listening-actions [data-direct]').length===4 && !!$('.daily-choice[aria-pressed=true]')"),'four direct tasks and the current material are accessible from home');
    for(const id of ['stage','scene','sound']){
      await key('ArrowDown','ArrowDown',40);
      assert(await ev('document.activeElement.dataset.symbol')===id,'keyboard reaches the task '+id);
    }
    await key('ArrowDown','ArrowDown',40);
    assert(await ev("document.activeElement.matches('.daily-choice[aria-pressed=true]')"),'the current material follows the four tasks');
    const saved=await ev('state.material');
    await key('ArrowRight','ArrowRight',39);
    assert(await ev("document.activeElement.dataset.material!==state.material")&&saved===await ev('state.material'),'arrow navigation leaves the preference intact');
    await search('设备');
    await key('ArrowDown','ArrowDown',40);
    assert(await ev("document.activeElement.matches('.finder-go')"),'arrow reaches first search result');
    await key('ArrowDown','ArrowDown',40);
    assert(await ev("document.activeElement===$$('.finder-go')[1]"),'arrow moves to next result');
    await search('副屏');await enter();await wait(260);
    assert((await inspect()).focus===await ev("$('#projectionReveal').hidden?'stageOutputOpen':'projectionReveal'"),'search focuses the first available projection control');
    await click('#stageOutputOpen');await wait(250);
    assert(await ev("$('#projectionDialog').open&&$('#projectionView iframe')!==null"),'settings launches the live secondary display dialog');
    await click('#projectionDialog header button');await wait(190);
    assert((await inspect()).focus==='stageOutputOpen','projection closes into its source');
    await click('#settingsBack');await wait(180);
    assert(await home()&&await ev("$('#settingsSearch').value==='副屏'&&document.activeElement.dataset.destination==='listening:#stageOutputSettings'"),'back restores the query and row');
    await escape();
    assert(await home()&&await ev("!$('#settingsSearch').value"),'Escape clears the search only');
    await search('歌词太亮');await enter();
    assert(await until("$$('#stageLibrary .stage-browser-grid [data-style]').length===55"),'lyric wording opens the complete stage library');
    assert(await ev("!$('#stageLibrary .stage-comparison')"),'comparison is optional');
    await click('#stageLibrary [data-stage-action=comparison]');
    assert(await until("!!$('#stageLibrary .stage-comparison')"),'on-demand stage comparison');
    await wait(250);await capture(theme+'-library');
    assert(await ev("!$('#settingsPreview').getClientRects().length"),'comparison has no competing preview');
    await escape();await wait(300);
    assert(await ev("!$('#stageLibrary .stage-comparison')&&!!$('#stageLibrary .stage-browser-grid').getClientRects().length"),'closing comparison returns to the same library');
    await escape();await wait(340);
    assert(await home()&&await ev("!$('#stageLibrary iframe')"),'return releases all library frames');
    await search('盲听');await enter();
    assert(await until("!!$('#blindListening:modal')&&!!$('#soundLab:modal')&&!!$('#effectPanel.open[data-lab-host]')"),'blind audition opens from the directory');
    await escape();await wait(180);
    assert(await ev("!$('#blindListening').open&&$('#soundLab').open&&document.activeElement.id==='blindOpen'"),'closing only the audition restores focus in the sound lab');
    await click('#soundLabClose');await wait(455);
    assert(await home()&&await ev("$('#settingsSearch').value==='盲听'"),'closing sound lab restores directory search');
    await search('均衡器');await enter();await wait(210);
    const groups=await ev("$$('#settingsSteps button').map(b=>[b.dataset.step,b.hasAttribute('aria-expanded')])");
    assert(groups.length>0&&groups.length<=5,'no more than five short audio groups');
    const reached=new Set();
    for(const [id,group] of groups){
      if(!group){reached.add(id);continue;}
      const selector='#settingsSteps button[data-step="'+id+'"]';
      await click(selector);await wait(290);
      const members=await ev(`(()=>{
        const menu=$('#settingsGroup');
        if(!menu.matches(':popover-open')||menu.scrollWidth>menu.clientWidth+1)return [];
        return [...menu.children].map(b=>{
          const r=b.getBoundingClientRect();
          return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))?b.dataset.step:null;
        });
      })()`);
      assert(members.length>=2&&members.every(Boolean),'all choices are reachable in '+id);
      for(const member of members)reached.add(member);
      await escape();await wait(235);
      assert(await ev("!!$('#effectPanel.open')&&!$('#settingsGroup').matches(':popover-open')&&!!$('.eq-setting').getClientRects().length&&document.activeElement.dataset.step==="+JSON.stringify(id)),'Escape returns to '+id+' without leaving EQ');
    }
    const available=await ev("UiLayout.catalog().filter(e=>e.tab==='audio').map(e=>e.id)");
    assert(available.every(id=>reached.has(id))&&available.length===reached.size,'the grouped actions cover all current audio destinations');
    const current=await ev("state.eqPreset");
    await click(current==='warm'?'#eqPresets [data-eq=vocal]':'#eqPresets [data-eq=warm]');
    assert(current!==await ev('state.eqPreset'),'preset changes immediately from the full page');
    await click('#settingsUndo');
    assert(current===await ev('state.eqPreset'),'undo restores the original preset');
    await click('#settingsPlayback [data-action=play]');await wait(200);
    assert(await ev("audio.paused&&!!$('#effectPanel.open')"),'playback is available without leaving settings');
    await click('#settingsPlayback [data-action=play]');await wait(200);
    assert(await ev("!audio.paused&&!!$('#effectPanel.open')"),'settings playback resumes the same player');
    await click('#settingsBack');await wait(180);
    await search('夜间画面');await enter();await wait(260);
    const info=report.views[theme]=await inspect();
    assert(info.tag==='#nightVisualSettings'&&info.preview===!compact&&info.rail===!compact&&info.bar&&info.overflow<=1,'responsive layout controls the rail and preview');
    await until("!$('#toast').classList.contains('show')");
    await capture(theme+'-night');
    await click('#settingsPreviewToggle');await wait(120);
    assert((await inspect()).preview===compact,'preview toggle changes layout on demand');
    if(compact)await click('#settingsPreviewToggle');
    await click('#settingsBack');await wait(200);
    await search('私密听歌');await enter();await wait(240);
    await click('#accountPrivateQuick');
    assert(await ev("ExperienceTools.privateMode()&&$('#privateListening').checked&&$('#accountPrivateQuick').getAttribute('aria-pressed')==='true'"),'private mode and saved control are synchronized');
    const history=await ev("localStorage.getItem('ripple-settings-recent')");
    await route('tools:.storage-layout-setting');
    assert(!(await inspect()).preview&&history===await ev("localStorage.getItem('ripple-settings-recent')"),'storage has no empty preview and private mode writes no history');
    await ev('ExperienceTools.setPrivate(false,false)');
    await click('#closePanel');await wait(510);
    assert(await ev("document.activeElement.id==='sidebarSettings'"),'close restores original settings entry');
  }
  await ev('if(!state.comfortMotion)$("#toggleComfort").click()');
  await revealNav();
  await click('#sidebarSettings');await wait(200);
  await click('[data-panel-tab="playback"]');await wait(210);
  assert((await inspect()).tab==='playback'&&!await home()&&await ev("!!$('.advanced-audio-setting').getClientRects().length"),'one click reaches playback controls without a directory');
  if(!compact) {
    await key('ArrowDown','ArrowDown',40);
    assert((await inspect()).tab==='account','vertical rail supports Down');
  }
  if(compact){
    assert(await ev("document.activeElement.matches('.advanced-audio-setting .expert-switch button')"),'narrow layout starts in the playback view selector');
    await key('Tab','Tab',9);
    assert(await ev("document.activeElement.matches('.expert-switch button:last-child')"),'Tab in the ordinary/professional selector was not canceled');
    await key('ArrowLeft','ArrowLeft',37);
    assert(await ev("document.activeElement.matches('.expert-switch button:first-child')"),'unmodified Left still changes choice focus');
  }
  report.returnFrom=await inspect();
  for (const type of ['keyDown','keyUp']) await connection.call('Input.dispatchKeyEvent',{type,key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37,modifiers:1});
  await wait(210);
  report.returnTo=await inspect();
  assert(await home(),'keyboard Back returns to the directory under comfort motion');
  report.destinations=[];
  const routes=await ev("UiLayout.catalog().filter(item=>!item.page).map(item=>item.id)");
  for(const id of routes){
    await route(id);
    const detail=await inspect(), selector=id.slice(id.indexOf(':')+1);
    report.destinations.push({id,...detail});
    assert(detail.tag===selector&&detail.active.length===1&&detail.bar&&detail.overflow<=1&&detail.current===initial.current&&
      await ev("!!document.querySelector("+JSON.stringify(selector)+").getClientRects().length"),'single live task without horizontal overflow for '+id);
  }
  for(const selector of ['#soundFieldPage','#soundPersonalPage','#soundEffectsPage']){
    await route('audio:'+selector);
    assert(await ev("!!$('#soundLab:modal')&&!!$('#effectPanel.open[data-lab-host]')&&!$('"+selector+"').hidden"),'single laboratory panel opens '+selector);
    await click('#soundLabClose');
    assert(await until("!!$('#effectPanel.open:not([data-lab-host])')&&!$('#soundLab:modal')"),'laboratory returns to settings');
  }
  await route('visual:.scenes');
  await click('#closePanel');
  await ev("ListeningStudio.chooseScenicStage('rain_platform').then(()=>true)");
  assert(await until("!!$('.narrative-settings')&&!$('.narrative-settings').hidden",7000),'a narrative stage adds its context-only settings');
  await route('visual:.narrative-settings');
  const narrative=report.narrative=await inspect();
  assert(narrative.tag==='.narrative-settings'&&narrative.active.length===1&&narrative.bar&&narrative.overflow<=1,'context-only settings revive inside the current category');
  await click('#closePanel');await wait(200);
  assert(await ev('state.comfortMotion&&__nextErrors.length===0&&document.querySelectorAll("audio").length===1'),'no extra player, leaked errors or motion preference loss');
};

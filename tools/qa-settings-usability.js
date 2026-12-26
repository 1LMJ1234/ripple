'use strict';

// PowerShell: $env:RIPPLE_NATIVE_QA='background'
// node tools/run-next-stage-qa.js node_modules/electron/dist/electron.exe work/settings-check small settings-usability
// The shared runner uses a separate profile, local WAV fixtures and muted output.
module.exports=async({evaluate:ev,connection,click,key,assert,capture,report,wait})=>{
  const expect=async(expression,message)=>{
    const end=Date.now()+3600;
    while(Date.now()<end) {
      if(await ev(expression)){assert(true,message);return;}
      await wait(60);
    }
    report.lastView=await ev("({panel:{...$('#effectPanel').dataset},focus:document.activeElement.id||document.activeElement.dataset.destination,query:$('#settingsSearch').value})");
    await capture('settings-failure');
    assert(false,message);
  };
  const escape=()=>key('Escape','Escape',27);
  const home="!!$('#effectPanel.open[data-directory] #settingsSearch')&&!!$('#settingsSearch').getClientRects().length";
  const camera="!!$('#effectPanel.open:not([data-directory]) #pv-control-pvImpact')&&!!$('#pv-control-pvImpact').getClientRects().length";
  // Change the remembered studio page so a search cannot pass by reopening the last task.
  const leaveCamera=async()=>{
    await click('#settingsSteps [data-step^="listening:#studioSettings|歌词"]');
    await click('#settingsGroup [data-step$="|歌词字体"]');
    await expect("SettingsPage.studioSection==='歌词字体'&&!!$('#modeLyricFont')?.getClientRects().length",'The font tab opens the current mode’s live editor');
  };
  const openHome=async()=>{
    await click('#openPanel');
    await expect(home+"&&document.activeElement.id==='settingsSearch'",'Opening settings from the stage focuses the directory search');
    await wait(270);
  };

  // Reproduce the wide-type PV case. Monitor interruptions, since pausing and
  // immediately resuming would pass a simple !audio.paused assertion.
  await ev("EntryMotion.finished.then(()=>true)");
  report.theme=report.conditions.actual[2]>1?'dark':'light';
  await ev("Appearance.set("+JSON.stringify(report.theme)+")");
  await ev("ListeningStudio.set('stageStyle','pv');ListeningStudio.set('pvImpact',1.4);ListeningDesign.go('stage').then(()=>true)");
  await ev("setLyrics([{t:0,text:'微光落在唱片边缘'},{t:2,text:'水面上的回声缓缓散开'}],'');setPlaybackIntent(true);audio.loop=true;playAudio().then(()=>true)");
  await expect("MusicSpace.mode==='stage'&&!audio.paused&&audio.currentTime>0",'PV stage and local audio are running');
  await wait(500);
  await ev(`(()=>{
    const audit=window.__settingsAudit={player:audio,source:audio.currentSrc,track:state.tracks[state.current].id,
      volume:state.volume,interruptions:[],ticks:0};
    for(const type of ['pause','emptied','loadstart','ended','error'])audio.addEventListener(type,()=>audit.interruptions.push(type));
    audio.addEventListener('timeupdate',()=>audit.ticks++);
  })()`);
  report.playback=[];
  const checkPlayback=async reason=>{
    const sample=await ev(`(()=>{
      const a=__settingsAudit;
      return {same:audio===a.player&&audio.currentSrc===a.source&&state.tracks[state.current].id===a.track&&
        state.volume===a.volume&&document.querySelectorAll('audio').length===1,
        running:!audio.paused&&MusicSpace.mode==='stage',ticks:a.ticks,interruptions:a.interruptions};
    })()`);
    const last=report.playback.at(-1)?.ticks??0;
    report.playback.push({reason,...sample});
    assert(sample.same&&sample.running&&sample.ticks>last&&!sample.interruptions.length,'Continuous playback through '+reason);
  };

  // Inspect what can actually be edited, not just whether the outer panel fits.
  report.editors=[];
  const inspectEditor=async label=>{
    await wait(360);
    const result=await ev(`(()=>{
      const p=$('#effectPanel'),editor=$('#studioSettings'),preview=$('#settingsPreview'),tuning=editor.querySelector('.pv-tuning');
      const rect=node=>node.getBoundingClientRect(),box=rect(tuning),picture=rect(preview);
      const tabs=$$('#settingsSteps button');
      const clipped=tabs.filter(node=>{
        const text=new Range();text.selectNodeContents(node);
        return !rect(node).width||node.scrollWidth>node.clientWidth+1||
          text.getBoundingClientRect().height>1.8*parseFloat(getComputedStyle(node).fontSize);
      });
      const ranges=[...tuning.querySelectorAll('input[type=range]')];
      const outside=ranges.some(node=>rect(node).left<rect(p).left-1||rect(node).right>rect(p).right+1);
      const play=rect($('#settingsPlayback [data-action=play]'));
      return {rail:p.dataset.settingsRail,single:!!$('#settingsSteps [aria-current=page]')&&!$('#settingsRail #settingsSteps'),
        titleExtra:$('#panelSectionTitle').scrollWidth-$('#panelSectionTitle').clientWidth,active:SettingsPage.studioSection,layout:p.dataset.settingsLayout,choice:$('#settingsLayout').value,width:p.clientWidth,editor:editor.clientWidth,
        tuning:tuning.clientWidth,sliders:ranges.map(n=>n.clientWidth),outside,overflow:Math.max(...[p,editor,tuning].map(n=>n.scrollWidth-n.clientWidth)),
        tabs:tabs.length,clipped:clipped.map(n=>n.textContent),preview:!!picture.width,
        overlap:picture.width>0&&Math.min(box.right,picture.right)-Math.max(box.left,picture.left)>1&&
          Math.min(box.bottom,picture.bottom)-Math.max(box.top,picture.top)>1,
        controls:!!document.elementFromPoint(play.x+play.width/2,play.y+play.height/2)?.closest('#settingsPlayback'),
        impact:$('#pv-control-pvImpact').valueAsNumber};
    })()`);
    report.editors.push({label,...result});
    await capture('editor-'+label);
    assert(result.active==='舞台镜头'&&result.rail===(result.width>=845?'left':'top')&&result.single,
      label+' places camera controls in the correct rail for the actual panel width');
    assert(result.editor>=336&&result.tuning>=300&&result.overflow<=2&&!result.outside&&!result.overlap,
      label+' keeps a usable editor separate from preview');
    assert(result.titleExtra<=1&&result.tabs>0&&result.tabs<=5&&!result.clipped.length&&result.sliders.length===6&&Math.min(...result.sliders)>=150&&result.controls,
      label+' keeps Chinese tabs horizontal, all six ranges usable and the player reachable');
    assert(result.impact===140,label+' keeps the 140% lyric size');
    return result;
  };
  await click('#stageDesign');
  await expect(camera,'Stage design opens the real PV camera controls');
  const initial=await inspectEditor('page');
  await click('#settingsPreviewToggle');
  const flipped=await inspectEditor('toggle');
  assert(initial.preview!==flipped.preview,'Preview toggle changes the visible preview');
  if(!flipped.preview)await click('#settingsPreviewToggle');
  for(const [choice,stroke,code] of [['side','ArrowDown',40],['float','ArrowDown',40],['page','Home',36]]){
    for(let i=0;i<32&&!(await ev("document.activeElement.id==='settingsLayout'"));i++)await key('Tab','Tab',9);
    assert(await ev("document.activeElement.id==='settingsLayout'"),'Layout selector reached by Tab');
    // A base-select field opens its top layer before keyboard navigation.
    // Commit explicitly, exactly as for the lyric picker.
    const picker=await ev("getComputedStyle($('#settingsLayout')).appearance==='base-select'");
    if(picker){
      await key('ArrowDown','ArrowDown',40);
      await expect("$('#settingsLayout').matches(':open')",'Layout dropdown opens from keyboard');
    }
    await key(stroke,stroke,code);
    if(picker)await key('Enter','Enter',13);
    const frame=await inspectEditor(choice+'-preview');
    const expected=(choice==='side'&&report.conditions.actual[0]<950)||(choice==='float'&&report.conditions.actual[0]<790)?'page':choice;
    assert(frame.choice===choice&&frame.layout===expected&&frame.preview,'Layout '+choice+' retains the editor and expanded preview');
  }
  await leaveCamera();
  await click('#closePanel');
  await expect("!$('#effectPanel.open')&&document.activeElement.id==='stageDesign'",'Closing restores stage design focus');
  await checkPlayback('preview and layout changes');

  await openHome();
  await capture('settings-home');
  const navigation=report.navigation=await ev(`(()=>{
    const panel=$('#effectPanel'),tabs=[...document.querySelectorAll('#panelTabs [data-panel-tab]')];
    const controls=[...tabs,$('#settingsLayout'),$('#settingsSearch'),$('#closePanel')];
    const missed=controls.filter(n=>{
      const r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return !(hit&&n.contains(hit))||n.scrollWidth>n.clientWidth+2;
    });
    return {tabs:tabs.length,rail:panel.dataset.settingsRail,overflow:panel.scrollWidth-panel.clientWidth,
      missed:missed.map(n=>n.id||n.dataset.panelTab)};
  })()`);
  assert(navigation.tabs===6&&navigation.overflow<=2&&!navigation.missed.length,
    'Home categories, layout, search and close controls fit and remain reachable');
  await key('Tab','Tab',9);
  navigation.next=await ev("document.activeElement.id||document.activeElement.className");
  assert(await ev("$('#effectPanel').contains(document.activeElement)&&document.activeElement!==$('#settingsSearch')&&!!document.activeElement.getClientRects().length"),
    'Tab leaves search for a visible control inside settings');
  await click('#settingsSearch');
  const translation=await ev('!!state.lyricTrans');
  const toggleSync="$('#toggleTrans').getAttribute('aria-pressed')===String(state.lyricTrans)&&$('[data-quick-toggle=toggleTrans]').getAttribute('aria-checked')===String(state.lyricTrans)";
  await connection.call('Input.insertText',{text:'歌词翻译'});
  await expect("!!$('#settingsFinder [data-quick-toggle=toggleTrans]')",'The translation switch is searchable');
  await key('Enter','Enter',13);
  await expect(home+'&&state.lyricTrans!=='+translation+'&&'+toggleSync,'Enter applies the switch directly and synchronizes its source');
  await click('#settingsFinder [data-quick-toggle=toggleTrans]');
  await expect('state.lyricTrans==='+translation+'&&'+toggleSync,'Click restores the original translation state');
  await escape();
  await expect(home+"&&!$('#settingsSearch').value",'A cleared search exposes the directory');
  const wide=navigation.rail==='left',destination=wide?'listening:#studioSettings':'listening:#stageOutputSettings';
  const saved='.finder-go[data-destination="'+destination+'"]';
  const star='.finder-pin[data-destination="'+destination+'"]';
  const isPinned='UiWorkflow.inspect().pins.includes('+JSON.stringify(destination)+')';
  if(!wide){
    await connection.call('Input.insertText',{text:'副屏'});
    await click(star);
    await expect(home+'&&'+isPinned,'Narrow search results can pin the secondary display');
    await escape();
    await expect(home+"&&!$('#settingsSearch').value",'The pin survives clearing the query');
  }
  await click('#panelTabs [data-panel-tab=listening]');
  await expect("SettingsPage.studioSection==='歌词排布'&&!!$('#layout-size')?.getClientRects().length&&!!$('#panelTabs [data-panel-tab=listening][aria-selected=true]')",'Category opens usable lyric settings directly');
  await wait(310);
  await click('#settingsSteps [data-step$="|舞台镜头"]');
  await click('#settingsGroup [data-step$="|舞台镜头"]');
  await expect(camera,'The camera group opens PV controls from lyric layout');
  await expect("!$('#toast').classList.contains('show')",'The switch notification clears');
  await wait(250);
  await capture('settings-listening');
  assert(await ev("!!$('#settingsSteps [aria-current=page]')&&!$('#settingsRail #settingsSteps')&&$$('#settingsSteps button').length<=5"),'Only primary categories use the main rail and the editor has at most five groups');
  if(wide){
    await click('#settingsPinTask');
    await expect(camera+'&&'+isPinned+"&&$('#settingsPinTask').getAttribute('aria-pressed')==='true'",'The heading pins the current task while preserving the editor');
    assert(await ev("UiWorkflow.inspect().pinnedTasks.includes('listening:#studioSettings|舞台镜头')"),'The exact camera page is stored');
  }
  await leaveCamera();
  await click('#settingsBack');
  await expect(home+"&&!!$('#settingsFinder .desk-shelf [data-shelf=pinned][aria-pressed=true]')",'One Back from editing returns to pinned settings');
  await expect("!!document.querySelector("+JSON.stringify('.desk-shelf '+saved)+")",'The correct pinned task appears on home');
  if(wide){
    await click(saved);
    await expect(camera,'The pinned camera reopens the exact editor, independently of the last studio tab');
    await click('#settingsBack');await expect(home,'One Back from a pinned camera returns to home');
  }
  // A hidden star can still accept synthetic clicks. Hover the result first and
  // require a visible icon before testing removal with the native pointer.
  const point=await ev(`(()=>{
    const n=document.querySelector(${JSON.stringify(saved)});
    n.scrollIntoView({block:'nearest'});
    const r=n.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};
  })()`);
  await connection.call('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
  await expect("parseFloat(getComputedStyle(document.querySelector("+JSON.stringify(star)+")).opacity)>.5",'Hover reveals the home pin control');
  await click(star);
  await expect('!'+isPinned+'&&!document.querySelector('+JSON.stringify(saved)+')','Unpinning removes the shortcut from home');
  await escape();
  await expect("!$('#effectPanel.open')&&document.activeElement.id==='openPanel'",'Escape from home restores the settings opener');
  await checkPlayback('one-click category access, pinning and return');

  await openHome();
  for(const query of ['舞台镜头','随词聚光']){
    await connection.call('Input.insertText',{text:query});
    await expect("!!$('#settingsFinder .finder-go')&&$('#settingsSearch').value==="+JSON.stringify(query),'Search accepts '+query);
    if(query==='舞台镜头'){
      await key('ArrowDown','ArrowDown',40);
      assert(await ev("document.activeElement.matches('.finder-go')"),'Down selects a search result');
    }
    await key('Enter','Enter',13);
    await expect(camera,query+' opens the camera editor directly');
    if(query==='随词聚光'){
      await expect("document.activeElement.id==='pv-control-pvFocus'",'The named range receives keyboard focus');
      await wait(250);
      await capture('settings-focus');
      assert(await ev("(()=>{const n=document.activeElement,r=n.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===n})()"),'Focused spotlight is visible and reachable');
      const before=await ev("$('#pv-control-pvFocus').valueAsNumber");
      const delta=before===150?-5:5;
      if(delta>0)await key('ArrowRight','ArrowRight',39);
      else await key('ArrowLeft','ArrowLeft',37);
      await expect("Math.round(ListeningStudio.inspect().prefs.pvFocus*100)==="+(before+delta)+"&&!$('#settingsUndo').disabled",'Arrow adjusts the focused spotlight and enables undo');
      await click('#settingsUndo');
      await expect("$('#pv-control-pvFocus').valueAsNumber==="+before+"&&Math.round(ListeningStudio.inspect().prefs.pvFocus*100)==="+before,'Undo restores both displayed and applied spotlight');
    }else await leaveCamera();
    await escape();
    await expect(home+"&&$('#settingsSearch').value==="+JSON.stringify(query),'Escape restores '+query+' in the directory');
    await escape();
    await expect(home+"&&!$('#settingsSearch').value&&document.activeElement.id==='settingsSearch'",'Escape clears only the query');
  }
  await escape();
  await expect("!$('#effectPanel.open')&&document.activeElement.id==='openPanel'",'Keyboard-only dismissal returns to the player');
  await checkPlayback('search, keyboard editing and undo');
  assert(!report.uncaught?.length&&await ev('!__nextErrors.length'),'No uncaught renderer failures');
};

'use strict';

// Real local test tracks only. Search and view changes must never reroute the audio.
module.exports=async({evaluate:ev,connection,assert,capture,wait,click,key,report})=>{
  const until=async(expr,limit=4500)=>{
    const end=Date.now()+limit;
    do{if(await ev(expr))return true;await wait(65)}while(Date.now()<end);
    throw Error('Timed out waiting for '+expr);
  };
  const go=async mode=>{await ev('ListeningDesign.go('+JSON.stringify(mode)+')');await wait(410)};
  const press=async n=>{
    for(const type of ['keyDown','keyUp'])await connection.call('Input.dispatchKeyEvent',{type,key:String(n),code:'Digit'+n,windowsVirtualKeyCode:48+n,modifiers:1});
    await wait(800);
  };
  const geometry=async()=>{
    const g=await ev(`(()=>{
      const nodes=[...document.querySelectorAll('.transport .controls-row button,.transport #volume,#duetNav,#duetModes button,#roomBack,#spaceMenu,#sceneSteps button,.mode-header .icon-button')];
      const boxes=nodes.map(n=>({name:n.id||n.dataset.duet||n.dataset.step,r:n.getBoundingClientRect(),visible:getComputedStyle(n).visibility==='visible'})).filter(o=>o.visible&&o.r.width);
      const errors=[];
      for(const [i,{name,r}] of boxes.entries()){
        if(r.left<0||r.right>innerWidth+1||r.bottom>innerHeight+1)errors.push(name+' outside');
        for(const o of boxes.slice(i+1)){
          if(Math.min(o.r.right,r.right)-Math.max(o.r.left,r.left)>2&&Math.min(o.r.bottom,r.bottom)-Math.max(o.r.top,r.top)>2)errors.push(name+' over '+o.name);
        }
      }
      const p=document.getElementById('play').getBoundingClientRect();
      return {errors,buttons:boxes.length,offCenter:Math.abs((p.x+p.width/2)-innerWidth/2)};
    })()`);
    (report.controls||=[]).push(g);
    assert(!g.errors.length&&g.buttons>=16&&g.offCenter<2,'All transport and header targets fit, play stays centered '+JSON.stringify(g));
  };
  await ev("Appearance.set('light');state.focusHideHintShown=true;state.autoHide=true;syncToggleButtons();applyAmbientPreset('reeds',{announce:false});");
  await go('standard');await geometry();
  assert(await ev("state.mode==='lite' && getComputedStyle(document.querySelector('.track-copy')).visibility==='visible' && +getComputedStyle(document.querySelector('.track-copy')).opacity > .95"),'Standard title and metadata are visible');
  await capture('day');
  await click('#duetFind');
  await ev("const finderInput=document.querySelector('#musicFinder input');finderInput.value='tone';finderInput.dispatchEvent(new Event('input'))");
  await wait(260);
  assert(await ev("document.querySelector('#musicFinder').open && !!document.querySelector('.finder-results button') && state.activeView==='player' && !document.getElementById('onlineSearch').value"),'Local results without going online');
  await key('Escape','Escape',27);await until("!document.getElementById('musicFinder').open");
  await click('#duetNav');await wait(380);
  await click('.sidebar [data-view=library]');await wait(650);
  assert(await ev("state.activeView==='library'&&!document.body.dataset.listen&&getComputedStyle(document.querySelector('.sidebar')).visibility==='visible'"),'Browsing restores permanent navigation');
  await click('.sidebar [data-view=player]');await wait(650);
  await click('#play');await until('!audio.paused && state.playing');
  const identity=()=>ev('JSON.stringify([audio.src,state.current,state.currentQueueEntryId,state.volume,state.material,state.playMode])');
  const before=await identity();
  await until("state.focusHidden",5700);
  await wait(490);
  assert(await ev("getComputedStyle(document.querySelector('.transport')).visibility==='hidden'&&getComputedStyle(document.querySelector('#duetNav')).visibility==='hidden'&&getComputedStyle(document.querySelector('#coverWrap')).visibility==='visible'"),'Standard listening settles');
  await connection.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:144,y:192});
  await until("!state.focusHidden");await wait(390);await click('#duetPin');
  assert(await ev("!state.autoHide"),'Pin keeps controls available');
  const origin=await ev("(()=>{const r=document.getElementById('coverWrap').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  for(const type of ['mousePressed','mouseReleased']){
    await connection.call('Input.dispatchMouseEvent',{type,...origin,button:'left',clickCount:1});await wait(750);
  }
  await until("document.body.dataset.listen==='immersive'");
  assert(await ev("!document.querySelector('#trackDetailOverlay.show')&&!audio.paused"),'Long press changes space without opening detail or pausing');
  await geometry();await capture('immersive');
  await click('#spaceMenu');await wait(300);
  assert(await ev("document.querySelector('#studioMenu').matches(':popover-open')"),'Space selector opens');
  await key('Escape','Escape',27);
  for(const [i,mode] of ['standard','immersive','lyrics','stage','vinyl','collage'].entries()){
    await press(i+1);
    assert(await ev(mode==='collage'?"MusicSpace.view==='collage'":"MusicSpace.view==='single'&&MusicSpace.mode==='"+mode+"'"),'Alt+'+(i+1)+' '+mode);
    await geometry();
    const room=await ev(`(()=>{
      const body=document.body, active=body.dataset.playerShell;
      const main={lyrics:'#lyricStageBody',stage:'#performanceStage',vinyl:'.record-shelf',collage:'#collageViewport'}[active];
      const hit=id=>{
        const node=document.getElementById(id),box=node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
      };
      const surface=main&&document.querySelector(main).getBoundingClientRect();
      const dock=document.querySelector('.transport').getBoundingClientRect();
      const safe=document.querySelector('#stageInkBounds')?.getBoundingClientRect();
      const stageFills=active==='stage'&&Math.abs(surface.x)<1&&Math.abs(surface.y)<1&&
        Math.abs(surface.right-innerWidth)<1&&Math.abs(surface.bottom-innerHeight)<1;
      return {active,tab:document.querySelector('#duetModes [aria-pressed=true]')?.dataset.duet,
        usable:['duetNav','duetFind','spaceMenu','openPanel','play','duetPin'].every(hit),
        clear:active==='stage'?stageFills&&safe?.width>0&&safe?.height>0&&safe.bottom<=dock.top+1:!surface||surface.bottom<=dock.top+1,
        tucked:getComputedStyle(document.getElementById('mainNavigation')).visibility==='hidden'};
    })()`);
    assert(room.active===mode&&room.tab===mode&&room.usable&&room.clear&&room.tucked,
      'Shared controls and clear content in '+mode+' '+JSON.stringify(room));
    if(i>=2)await capture('room-'+mode);
  }
  await press(2);await wait(460);
  assert(before===await identity(),'Same media, settings, queue entry and volume across six spaces');
  await ev("applyAmbientPreset('sleeve_exhibit',{announce:false})");
  await until("!document.getElementById('sleeveTarget').hidden");await wait(820);
  assert(await ev("getComputedStyle(document.getElementById('coverWrap')).visibility==='hidden'"),'Single visible sleeve');
  await click('#sleeveTarget');await until("document.querySelector('#trackDetailOverlay.show')!==null");
  await ev("closeTrackDetail()");await wait(420);
  await go('standard');await click('#openPanel');await wait(610);
  for(const layout of ['side','float','page']){
    await ev("(()=>{const p=document.getElementById('settingsLayout');p.value='"+layout+"';p.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await wait(510);
    assert(await ev("(()=>{const p=document.getElementById('effectPanel');return p.clientWidth>300&&p.scrollWidth<=p.clientWidth+2})()"),'Settings fit '+layout);
  }
  await ev("closePanel()");
  await wait(580);
  assert(await ev("!document.querySelector('[data-skin=classic]')&&document.querySelectorAll('#finishSwitch [data-skin]').length===4"),'Only the four current finishes are offered');
  for (const finish of ['clear','paper','metal','silk']) {
    await ev("document.querySelector('[data-skin="+finish+"]').click()");
    await wait(100);
    assert(await ev("document.body.dataset.finish==='"+finish+"'&&!!document.body.dataset.listen&&localStorage.getItem('ripple-listening-finish')==='"+finish+"'"),'Current layout stays active in '+finish);
  }
  await ev("document.querySelector('[data-skin=silk]').click();state.comfortMotion=true;syncComfortMotion()");
  await go('immersive');await geometry();
  assert(await ev("!window.__nextErrors.length")&&!report.uncaught?.length,'No renderer failures');
};

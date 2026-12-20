'use strict';
module.exports=async({evaluate:ev,assert,wait,click,capture,report,key})=>{
  await ev(`(async()=>{
    await EntryMotion.finished;Appearance.set('dark');applyMaterial('liquid');
    await SourceBrowser.original();await ListeningDesign.go('immersive');
    setScene('singularity');state.autoHide=false;audio.loop=true;
    setPlaybackIntent(true);await playAudio();
  })()`);
  const until=async(q,ms=11000)=>{const start=Date.now();while(Date.now()-start<ms){if(await ev(q))return true;await wait(80);}return false;};
  const info=()=>ev(`(()=>{
    const pos=s=>{const el=document.querySelector(s);if(!el)return null;const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round);};
    const ids=['.sidebar','.navigation-history','#foldSidebar','.nav-item','#listeningToolsDock summary','#sidebarSettings','.window-song','#roomBack','#spaceMenu','#sceneSteps','#immersiveChoose','#sceneView','.transport','#focusLyric'];
    const label=$('#spaceMenuLabel').textContent;
    const sky=SceneCinema.inspect();
    return {rect:ids.map(pos),rail:document.body.classList.contains('nav-rail'),label,
      site:state.activeView,selected:state.scene,current:SceneRegistry.currentId(),visible:sky.active,
      artist:$('.window-song').textContent,title:state.tracks[state.current]?.title,
      class:document.body.className,mode:document.body.dataset.singleMode};
  })()`);
  await until("SceneCinema.inspect().active==='singularity'");
  await wait(450);report.expanded=await info();await capture('opened');
  const check=s=>{
    const [sidebar,history,toggle,main,tools,settings,song,room,menu,steps,choose,view]=s.rect;
    assert(toggle[2]>=26&&toggle[0]>=sidebar[0]&&toggle[0]+toggle[2]<=sidebar[0]+sidebar[2]+1,'navigation control reachable');
    assert(steps[2]>=54&&steps[0]>=menu[0]+menu[2]-1&&steps[0]+steps[2]<=view[0]+1,'scene tools separated');
    assert(!choose[2]||choose[0]>=steps[0]+steps[2]-1||choose[1]>=steps[1]+steps[3]-1,'scene stepper clear of album wall');
    assert(song[1]>0&&song[1]+song[3]<53&&s.artist.includes(s.title),'now playing title fits inside title bar');
    assert(s.label==='引力光井'&&s.visible==='singularity','scene name matches the drawn material');
  };
  check(report.expanded);
  await click('#foldSidebar');await wait(530);report.rail=await info();await capture('rail');
  check(report.rail);
  assert(report.rail.rail&&report.rail.rect[0][2]<=76,'narrow sidebar');
  const initial=await ev('state.trackSelectionGeneration');
  await click('#sceneSteps button:last-child');
  assert(await until("SceneCinema.inspect().active==='argent'&&$('#spaceMenuLabel').textContent==='流银织幕'"),'step forward');
  await wait(670);await capture('silver');await click('#sceneSteps button:first-child');
  assert(await until("SceneCinema.inspect().active==='singularity'"),'step back');
  assert(await ev('state.playing&&state.trackSelectionGeneration==='+initial),'scene stepping keeps music running');
  await click('#listeningToolsDock>summary');await wait(300);
  assert(await ev("!document.body.classList.contains('nav-rail')&&$('#listeningToolsDock').open"),'collapsed tool opens in full sidebar');
  await click('#foldSidebar');await wait(300);
  await click('.nav-item[data-view="library"]');await wait(740);await capture('library');
  assert(await ev("state.activeView==='library'&&document.body.classList.contains('nav-rail')"),'narrow sidebar retained on library');
  await click('#pageBack');await wait(760);
  assert(await ev("state.activeView==='player'&&document.body.classList.contains('nav-rail')"),'history navigation still works');
  await ev("Appearance.set('light');applyMaterial('frosted');setScene('lightsea');true");
  await until("SceneCinema.inspect().active==='lightsea'");
  await wait(670);report.day=await info();await capture('day');
  assert(await ev("Number(getComputedStyle($('#visualizer')).opacity)>.9&&SceneCinema.inspect().active==='lightsea'"),'light window retains scene exposure');
  await ev("setFocusHidden(true);true");await wait(710);await capture('focus');
  assert(await ev("document.body.classList.contains('focus-hide') && getComputedStyle($('#globalSettings')).opacity==='0'"),'hidden chrome has no floating settings');
  await ev("setFocusHidden(false);true");await wait(360);
  report.focusBefore=await ev("(()=>{const b=$('#foldSidebar');b.focus();return [b===document.activeElement,b.getAttribute('aria-expanded'),getComputedStyle(b).visibility]})()");
  await key(' ','Space',32);await wait(340);
  report.focusAfter=await ev("[document.activeElement?.id,$('#foldSidebar').getAttribute('aria-expanded')]");
  assert(await ev("!document.body.classList.contains('nav-rail')&&$('#foldSidebar').getAttribute('aria-expanded')==='true'"),'keyboard restores navigation');
  await ev("ListeningDesign.go('stage')");await wait(510);
  assert(await ev("$('#sceneSteps').hidden"),'stepper hidden for lyric-only view');
  await ev("ListeningStudio.chooseScenicStage('marquee')");
  await wait(730);
  assert(await ev("!$('#sceneSteps').hidden&&$('#sceneSteps').dataset.current==='marquee'"),'recital navigation matches stage');
  await click('#sceneSteps button:last-child');
  assert(await until("SceneRegistry.currentId()==='cyber'&&$('#spaceMenuLabel').textContent==='频域拓扑'"),'recital to background');
  await wait(730);await click('#sceneSteps button:first-child');
  assert(await until("SceneRegistry.currentId()==='marquee'&&$('#spaceMenuLabel').textContent==='追光剧院'"),'background to recital');
  await wait(670);await capture('theatre');
  report.theatre=await info();
  report.surfaces=await ev(`['#spaceMenu','#sceneView','#lyricToggle','#openPanel'].map(id=>[id,getComputedStyle($(id)).backgroundColor])`);
  assert(report.surfaces.every(([,fill])=>{const value=fill.match(/[.\d]+/g)?.map(Number);return value?.[0]>210&&(value[3]??1)>.72;}),'light controls have a readable backing on the theatre curtains');
  report.illustrations={};
  for(const id of ['hanabi','pixelport','giltwood']){
    await ev("ListeningStudio.chooseScenicStage('"+id+"')");
    assert(await until("LyricScenes.inspect().active==='"+id+"'&&!!LyricScenes.inspect().frame"),'illustration ready '+id);
    await wait(600);await capture(id);
    const sample=await ev(`(()=>{
      const host=document.querySelector('#performanceStage');
      const text='穿过雨后的街灯，I can hear the stars tonight';
      const cue={time:5.3,index:0,section:'singing',revision:'long-line-test',
        lines:[{text,trans:'在远处的天空听见夜晚的声音',t:2},{text:'第二句',t:9}]};
      const options={scale:1.2,translation:true,score:ScenePulse.material(),paused:true};
      LyricScenes.frame(host,'${id}',cue,options);
      const picture=host.querySelector('.song-picture:not([hidden])');
      const caption=picture.querySelector('.picture-caption');
      const line=picture.querySelector('.picture-line');
      const rect=caption.getBoundingClientRect(),stage=picture.getBoundingClientRect();
      const fits=rect.left>=stage.left&&rect.right<=stage.right&&rect.top>=stage.top&&
        rect.bottom<=stage.bottom&&line.scrollWidth<=Math.ceil(rect.width)+1;
      const bounds={x:rect.x,y:rect.y,w:rect.width,h:rect.height,scroll:line.scrollWidth,
        stage:[stage.x,stage.y,stage.width,stage.height],
        overhang:Array.from(line.children).map(x=>x.getBoundingClientRect().right-rect.right).filter(x=>x>0)};
      const translated=caption.querySelector('.picture-extra').textContent;
      const correct=line.textContent===text&&translated===cue.lines[0].trans;
      LyricScenes.frame(host,'${id}',cue,{...options,reduced:true});
      return {fits,correct,bounds,reduced:LyricScenes.inspect().frame.reduced&&!line.hasAttribute('data-tiles'),
        size:getComputedStyle(caption).fontSize,paused:audio.paused};
    })()`);
    report.illustrations[id]=sample;
    assert(sample.fits&&sample.correct,'long mixed lyrics and translations fit '+id);
    assert(sample.reduced&&!sample.paused,'still type and playback in '+id);
  }
};

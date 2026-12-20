'use strict';
module.exports=async({evaluate,assert,capture,wait,report,click,call,seek,fallback})=>{
  const sample=()=>evaluate('DailyLight.inspect()');
  const ready=async(expr,desc,ms=3500)=>{
    const start=Date.now();
    while(!await evaluate(expr)&&Date.now()-start<ms)await wait(60);
    assert(await evaluate(expr),desc);
  };
  await evaluate("audio.loop=true;state.volume=50;applyMasterGain();Appearance.set('dark');applyMaterial('liquid');setPlaybackIntent(true);playAudio()");
  await ready('DailyLight.inspect().active&&DailyLight.inspect().source==="cover"&&DailyLight.inspect().animated','the normal startup opens a responsive standard player');
  await wait(1100);
  report.before=await sample();
  assert(report.before.kind===(fallback?'2d':'webgl2')&&!report.before.error,'selected renderer is ready without exceptions');
  assert(report.before.pixels<=1640000&&report.before.pixels>100000,'backing store remains within pixel budget');
  await ready("DailyLight.inspect().traceFrames>3&&DailyLight.inspect().tracePeak>.1",'local instrumental audio drives a real spectral trace');
  report.instrumental=await evaluate(`(()=>{
    const canvas=$('#miniLyric .instrumental-trace canvas'),r=canvas.getBoundingClientRect();
    const {width:w,height:h}=canvas,pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
    let pixelsOffAxis=0;
    for(let i=3;i<pixels.length;i+=4)if(pixels[i]>12&&Math.abs(Math.floor(i/4/w)-h/2)>3)pixelsOffAxis++;
    return {width:r.width,gap:$('.transport').getBoundingClientRect().top-r.bottom,pixelsOffAxis,media:audio.currentTime};
  })()`);
  assert(report.instrumental.width>90&&report.instrumental.gap>8&&report.instrumental.pixelsOffAxis>35,'instrumental contour fits the text area and clears playback');
  await capture('instrumental');
  await click('#dailyLightToggle');await wait(310);
  const stillFrames=await evaluate("DailyLight.inspect().traceFrames");
  await wait(280);
  assert(await evaluate("DailyLight.inspect().traceFrames==="+stillFrames+"&&!$('#miniLyric .instrumental-trace').offsetWidth&&!!$('#miniLyric .instrumental-note').offsetWidth"),'still mode also stops the trace and restores readable status');
  await click('#dailyLightToggle');await wait(160);await click('#dailyLightToggle');await wait(220);
  await evaluate('SourceBrowser.original()');
  await ready('state.tracks[state.current]?.source==="studio"&&state.lyrics.length>6&&audio.currentTime>.22','original recording and synced lyrics are playing');
  await seek(3.6);
  await wait(1200);
  assert(await evaluate("!$('#miniLyric .instrumental-trace')&&!!$('#miniLyric .studio-line')"),'timed lyrics reclaim the full line on track change');
  const layout=()=>evaluate(`(()=>{
    const bounds=s=>document.querySelector(s).getBoundingClientRect();
    const title=bounds('#trackTitle'),bar=bounds('.transport'),label=bounds('#miniLyric'),cover=bounds('#coverWrap');
    const left=Math.max(...[...document.querySelectorAll('.room-toolbar>*')].map(n=>n.getBoundingClientRect().right));
    const first=bounds('#dailySound'),end=bounds('#openPanel');
    return {title:document.querySelector('#trackTitle').innerText,width:title.width,opacity:getComputedStyle(document.querySelector('.track-copy')).opacity,
      padding:bar.y-label.bottom,gutter:title.x-cover.right,actions:first.x-left,end:end.right,canReach:end.right<=innerWidth};
  })()`);
  report.layout=await layout();
  const l=report.layout;
  assert(l.width>48&&l.title.includes('潮光手记')&&l.opacity>.92,'standard playback displays its track title');
  assert(l.padding>12&&l.gutter>2,'lyrics and album text clear the player bar and the cover');
  assert(l.actions>=0&&l.canReach,'header controls remain separate and usable');
  report.dark=await sample();
  assert(report.dark.source==='cover'&&report.dark.palette.some((n,i)=>Math.abs(n-report.before.palette[i])>.17),'color follows an actual artwork change');
  assert(Math.max(...report.dark.levels)>.02&&report.dark.time>report.before.time,'decoded music excites the mesh');
  const disc=()=>evaluate(`(()=>{
    const icon=$('.nav-item[data-view=player] .ui-glyph'),css=getComputedStyle(icon);
    return {color:css.color,spin:icon.getAnimations().some(a=>a.animationName==='nav-disc-turn'&&a.playState==='running')};
  })()`);
  report.disc={night:await disc()};
  assert(report.disc.night.spin,'navigation record turns only during active playback with full motion');
  await capture('daily');
  const point=await evaluate(`(()=>{const {x,y,width,height}=document.querySelector('.player-stage').getBoundingClientRect();
    return {x:x+width*.64,y:y+height*(DailyLight.inspect().base-.079)}})()`);
  const mouse=(type,opts={})=>call('Input.dispatchMouseEvent',{type,...point,...opts});
  await mouse('mouseMoved');await mouse('mousePressed',{button:'left',buttons:1,clickCount:1});
  await mouse('mouseReleased',{button:'left',clickCount:1});
  await wait(76);
  report.press=await sample();
  assert(report.press.presses>report.dark.presses&&report.press.taps[2]>0,'native tap deforms the stream and activates a bounded burst');
  await capture('tide');
  const rect=await evaluate("(()=>{const {x,y,width,height}=document.querySelector('.player-stage').getBoundingClientRect();return {x,y,width,height}})()");
  const stroke=(i)=>({x:rect.x+(.25+.59*i/28)*rect.width,
    y:rect.y+(report.press.base-.103+.043*Math.sin(i*.252))*rect.height});
  const startTrack=await evaluate('state.trackSelectionGeneration');
  await mouse('mousePressed',{...stroke(0),button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=28;i++){
    await wait(16);await mouse('mouseMoved',{...stroke(i),button:'left',buttons:1});
  }
  await mouse('mouseReleased',{...stroke(28),button:'left',clickCount:1});
  await wait(34);
  report.stroke=await sample();
  assert(report.stroke.trail>16&&report.stroke.trail<=(fallback?160:320)&&report.stroke.presses===report.press.presses+1,
    'dragging traces a bounded stroke without repeated tap bursts');
  assert(await evaluate('state.trackSelectionGeneration==='+startTrack+'&&!audio.paused'),'stroke preserves the playing track');
  if(!fallback)assert(await evaluate("$('#dailyLight').getContext('webgl2').getError()===0"),'stroke and surface draw without GL errors');
  await capture('stroke');
  const count0=(await sample()).frames,begin=Date.now();
  await wait(1540);
  const count1=(await sample()).frames;
  report.visibleHz=(count1-count0)*1000/(Date.now()-begin);
  assert(count1>count0+6,'draws continue while playing');
  assert(!(await sample()).trail,'drag particles expire while music continues');
  await call('Emulation.setTouchEmulationEnabled',{enabled:true});
  const touch=(type,i)=>call('Input.dispatchTouchEvent',{type,touchPoints:i===undefined?[]:[{...stroke(i),id:1}]});
  try{
    await touch('touchStart',10);
    for(let i=11;i<=20;i++){await wait(22);await touch('touchMove',i);}
    await touch('touchEnd');
    await ready('DailyLight.inspect().trail>8','touch input can also leave a light trail');
  }finally{
    await call('Emulation.setTouchEmulationEnabled',{enabled:false});
  }
  await click('#dailyLightToggle');
  await ready('DailyLight.inspect().quiet&&!DailyLight.animating()','quiet option holds a still frame');
  await wait(200);
  const still=await sample();await wait(400);
  await mouse('mousePressed',{button:'left',buttons:1,clickCount:1});
  await mouse('mouseMoved',{...stroke(24),button:'left',buttons:1});
  await mouse('mouseReleased',{...stroke(24),button:'left',clickCount:1});
  assert(!(await sample()).trail&&(await sample()).presses===still.presses,'quiet motion clears the trail and ignores taps and drags');
  assert(still.frames===(await sample()).frames,'no GPU updates while the surface is still');
  assert(!(await disc()).spin,'the quiet setting stops the sidebar record');
  await click('#dailyLightToggle');
  await ready('!DailyLight.inspect().active&&DailyLight.inspect().pixels===1','off releases the backing store');
  await click('#dailyLightToggle');
  await ready('DailyLight.inspect().active&&DailyLight.animating()','one more tap restores the full experience');
  await evaluate("Appearance.set('light');applyMaterial('frosted')");
  await wait(950);
  await capture('daily-light');
  assert((await sample()).day,'daylight switches to tinted linework');
  report.disc.day=await disc();
  assert(report.disc.day.spin&&report.disc.day.color!==report.disc.night.color&&report.disc.day.color!=='rgb(232, 238, 255)',
    'playing record uses the current palette in daylight');
  await evaluate("setPlaybackIntent(false);audio.pause()");
  await wait(1550);
  const paused=await sample();await wait(350);
  const idle=await sample();
  assert(!idle.animated&&idle.time===paused.time&&paused.frames===idle.frames,'paused surface settles without a separate render loop');
  assert(!(await disc()).spin,'pausing playback holds the record angle');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await evaluate('setPlaybackIntent(true);playAudio()');
  await ready('DailyLight.inspect().quiet&&!DailyLight.animating()','OS reduced motion overrides the user animation preset');
  assert(!(await disc()).spin,'OS reduced motion also disables record rotation');
  await call('Emulation.setEmulatedMedia',{features:[]});
  await ready('DailyLight.animating()','motion resumes from the same player clock');
  await evaluate("ListeningDesign.go('immersive')");
  await ready('!DailyLight.inspect().active&&DailyLight.inspect().pixels===1','scene renderer has exclusive ownership in immersive mode');
  await wait(750);
  await evaluate("ListeningDesign.go('standard')");
  await ready('DailyLight.inspect().active&&DailyLight.inspect().source==="cover"','the cover wash and folded surface recover on return');
  await wait(750);
  await evaluate('switchView("library")');
  await ready('!DailyLight.inspect().active','the library suspends player drawing');
  await evaluate('switchView("player")');
  await ready('DailyLight.inspect().active','returning to playback resumes the same session');
  if(!fallback){
    await evaluate("document.querySelector('#dailyLight').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()");
    await ready('DailyLight.inspect().kind==="2d"','WebGL loss has an immediate 2D path');
    const b=(await sample()).frames;await wait(380);
    assert((await sample()).frames>b+1&&await evaluate('!audio.paused'),'software surface and playback continue after context loss');
  }
};

'use strict';
const measureRooms=require('./space-meter');
module.exports=async({evaluate,assert,capture,wait,report,click,key})=>{
  const get=()=>evaluate(`(()=>{
    const {prefs:p,graph:g}=SoundLab.inspect();
    const selected=Array.from(document.querySelectorAll('[data-room][aria-pressed=true]')).map(b=>b.dataset.room);
    return {p,selected,graph:g,field:SoundLab.visual(),label:$('#dailySound span').textContent,
      eq:state.eqGains,fx:state.audioFx,volume:state.volume,now:audio.currentTime,paused:audio.paused,id:state.tracks[state.current].id};
  })()`);
  await evaluate("setPlaybackIntent(true);playAudio();audio.loop=true;Appearance.set('dark');applyMaterial('liquid')");
  await wait(680);
  await click('#dailySound');
  await click('[data-tune=headphones]');
  await evaluate("SoundLab.set({warmth:24,bass:35,clarity:22,softness:18,balance:-7,left:[.5,1,0,0,-1,-.5],right:[1,0,0,1.5,0,0]})");
  const tone=s=>JSON.stringify([s.eq,s.volume,s.fx,s.id,...['warmth','bass','clarity','softness','balance','left','right','device'].map(k=>s.p[k])]);
  const start=await get();
  assert(await evaluate('Object.isFrozen(SoundLab.visual())'),'read-only room projection');
  for(const [name,label] of Object.entries({natural:'自然',stage:'现场',cinema:'影院'})){
    await click('[data-room='+name+']');
    await wait(130);
    const s=report[name]=await get();
    assert(s.selected.length===1&&s.selected[0]===name&&s.label===label,'current '+name+' space is shown in both player and dialog');
    assert(tone(s)===tone(start)&&!s.paused,'manual tone, per-ear profile, track and gain survive '+name);
    assert(s.graph.mode==='headphones'&&s.graph.panners===2&&s.graph.room===name&&s.graph.cross>0,'headphone graph matches '+name);
  }
  assert(report.cinema.graph.created===report.natural.graph.created&&report.cinema.graph.nodes<90,'all three rooms reuse the headphone graph');
  await capture('cinema');
  await click('[data-sound-audition="4"]');
  await wait(90);
  const lit=i=>evaluate(`(()=>{
    const line=$('#soundLab .sound-audition-trail path'),light=$('#soundLab .sound-audition-trail');
    const point=line.getPointAtLength(0),p=$('#soundLab [data-sound-meter="${i}"]').transform.baseVal[0].matrix;
    return light.getAttribute('opacity')==='1'&&!!$('#soundLab [data-sound-audition="${i}"][data-audible]')&&
      document.querySelectorAll('#soundLab [data-audible]').length===1&&Math.hypot(point.x-p.e,point.y-p.f)<.015&&
      line.getAnimations().length===1&&SoundLab.inspect().graph.audition;
  })()`);
  assert(await lit(4),'the active rear right test and its path start at the same virtual channel');
  await click('[data-sound-audition="3"]');
  await wait(64);
  assert(await lit(3),'rapid audition moves the only illuminated button and path to the rear left');
  await capture('rear-left');
  await wait(670);
  assert(await evaluate("!SoundLab.inspect().graph.audition&&!$('#soundLab [data-audible]')&&$('#soundLab .sound-audition-trail').getAttribute('opacity')==='0'&&!audio.paused"),'audition clears after the sound without pausing the song');
  const layout=await evaluate(`(()=>{
    const room=document.querySelector('.sound-room-choices'),boxes=Array.from(room.children).map(c=>c.getBoundingClientRect());
    return {width:room.scrollWidth-room.clientWidth,gap:boxes[1].left-boxes[0].right,
      text:Array.from(room.querySelectorAll('small,b')).map(n=>n.scrollWidth-n.clientWidth)};
  })()`);
  report.layout=layout;
  assert(layout.width<=1&&layout.gap>=2&&layout.text.every(n=>n<=1),'scene cards have separate hit areas and unclipped text');
  await evaluate("for(let i=0;i<12;i++)SoundLab.chooseRoom(i%2?'stage':'natural');SoundLab.compare()");
  const previous=await get();
  assert(previous.selected[0]==='natural'&&previous.graph.created===report.cinema.graph.created,'rapid changes update one graph and compare the last two choices');
  await evaluate("SoundLab.compare();const d=document.querySelector('[data-sound=diffusion]');d.value='17';d.dispatchEvent(new Event('input',{bubbles:true}))");
  const custom=await get();
  assert(custom.graph.diffusion===.17&&custom.field.diffusion===.17&&custom.selected.length===0,'manual diffusion cancels shortcut highlighting');
  await evaluate("SoundLab.chooseRoom('cinema');SoundLab.set({mono:true})");
  assert(await evaluate("!SoundLab.visual().active&&SoundLab.inspect().graph.panners===0&&[...document.querySelectorAll('[data-room]')].every(e=>e.disabled)"),'mono removes rear processing and disables shortcuts');
  await evaluate("SoundLab.set({mono:false})");
  await click('[data-tune=speakers]');
  await click('[data-room=stage]');
  await wait(260);
  const speaker=await get();
  assert(speaker.graph.mode==='speakers'&&!speaker.graph.panners&&!speaker.graph.cross&&speaker.graph.rear>0,'speakers use neither headphone crossfeed nor HRTF');
  await capture('stage');
  await click('[data-tune=headphones]');
  const hp=await get();
  assert(hp.selected[0]==='cinema'&&tone(hp)===tone(start),'the original personal profile and cinema space come back together');
  await click('#soundLabToggle');
  assert(await evaluate('!SoundLab.visual().active&&!SoundLab.inspect().graph.nodes'),'bypass retires the processing branch');
  await click('#soundLabToggle');
  await click('[data-tune=speakers]');
  await wait(350);
  assert((await get()).selected[0]==='stage','speaker space retained independently after bypass');
  assert(await evaluate(`(()=>{const saved=JSON.parse(localStorage.getItem('ripple-sound-per-device-v1'));
    return saved.headphones.diffusion===88&&saved.speakers.diffusion===54;})()`),'per-device diffusion persisted');
  await click('#soundLabClose');
  const beforeQuick=await get();
  const beforeSave=await evaluate("localStorage.getItem('ripple-sound-per-device-v1')");
  await click('#dailyRoomToggle');
  await wait(310);
  assert(await evaluate("$('#dailyRooms').matches(':popover-open')&&document.activeElement.dataset.spaceChoice==='stage'"),'quick choices open at the current setting');
  await key('ArrowRight','ArrowRight',39);
  assert(await evaluate("document.activeElement.dataset.spaceChoice==='cinema'&&SoundLab.inspect().graph.room==='stage'"),'keyboard navigation moves focus without changing the sound');
  await click('[data-space-choice=cinema]');
  await wait(470);
  const afterQuick=await get();
  assert(afterQuick.graph.room==='cinema'&&tone(afterQuick)===tone(beforeQuick),'quick switch changes the active room while preserving tone and volume');
  assert(JSON.stringify(afterQuick.p)===JSON.stringify(beforeQuick.p)&&await evaluate(
    "localStorage.getItem('ripple-sound-per-device-v1')")===(beforeSave),
    'audition never overwrites the active profile or device memories');
  await capture('picker');
  report.picker=await evaluate(`(()=>{const box=$('#dailyRooms'),r=box.getBoundingClientRect(),t=$('#trackTitle').getBoundingClientRect();
    return {compact:box.dataset.compact,margin:t.top-r.bottom,inBounds:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,
      clear:r.bottom<=t.top||r.left>=t.right,overflow:box.scrollWidth-box.clientWidth};})()`);
  assert(report.picker.inBounds&&report.picker.clear&&report.picker.overflow<=1,'quick choices stay clear of the song title and window edges');
  await click('[data-space-choice=natural]');
  await click('#dailyRooms [data-restore]');
  const restored=await get();
  assert(JSON.stringify(restored.p)===JSON.stringify(beforeQuick.p)&&restored.graph.room===beforeQuick.graph.room,
    'one restore retrieves exact on-entry settings and active signal across several choices');
  await click('#dailyRoomToggle');
  assert(await evaluate("!$('#dailyRooms').matches(':popover-open')"),'quick room toggle dismisses the comparison');
  await click('#dailyRoomToggle');
  await click('[data-space-choice=dry]');
  assert(await evaluate("!SoundLab.visual().active&&!audio.paused"),'dry comparison temporarily bypasses spatial processing');
  await key('Escape','Escape',27);
  assert(await evaluate("!$('#dailyRooms').matches(':popover-open')&&document.activeElement.id==='dailyRoomToggle'"),'Escape returns focus to the quick trigger');
  assert((await get()).graph.room===beforeQuick.graph.room&&await evaluate("localStorage.getItem('ripple-sound-per-device-v1')")===beforeSave,
    'Escape restores the previous active graph without writing the comparison');
  await click('#dailyRoomToggle');
  await click('[data-space-choice=natural]');
  await click('#dailyRooms [data-apply-room]');
  await wait(370);
  const applied=await get();
  assert(applied.graph.room==='natural'&&applied.selected[0]==='natural'&&tone(applied)===tone(beforeQuick)&&await evaluate(
    "(()=>{const p=JSON.parse(localStorage.getItem('ripple-sound-per-device-v1'));return p.speakers.diffusion===18&&p.headphones.diffusion===88})()"),
    'explicit apply stores only this device and leaves personal tone unchanged');
  await evaluate('setPlaybackIntent(false);audio.pause()');
  const rates=[44100,48000,88200,96000,176400,192000];
  report.sweeps=await evaluate('('+measureRooms.toString()+')('+JSON.stringify(rates)+')');
  const groups=report.sweeps.rows;
  assert(groups.length===rates.length*10,'two outputs and five settings rendered at six rates from 44.1 to 192 kHz');
  for(const rate of rates)for(const device of ['headphones','speakers']){
    const [dry,near,stage,cinema]=groups.filter(v=>v.rate===rate&&v.device===device);
    const fields=[near,stage,cinema];
    const tag=device+' '+rate;
    assert([...dry.mono,...dry.side].every(v=>v===0),tag+' bypass is level neutral');
    assert(fields.every(s=>s.mono.every((db,i)=>Math.abs(db-near.mono[i])<.01&&Math.abs(db)<.4)),tag+' mid gain across 25 frequencies is independent of space');
    assert(fields.every(s=>s.power.every(v=>Math.abs(v)<.4)),tag+' total power of a centre tone stays within 0.4 dB');
    const voice=report.sweeps.hz.indexOf(1000);
    assert(near.lateral[voice]< -26&&stage.lateral[voice]-near.lateral[voice]>10&&cinema.lateral[voice]-stage.lateral[voice]>2,
      tag+' 1 kHz centre-only source gains distinct lateral reflections in each space');
    assert(fields.every(s=>s.side.every(v=>Number.isFinite(v)&&Math.abs(v)<3)&&s.limits.high<3&&s.limits.low> -3),tag+' 25 steady tones and 513 side impulse bins stay in a bounded gain range');
    assert(fields.every(s=>s.tail< -65),tag+' no strong reflection remains at 26 ms');
    assert(stage.deltaFromPrevious> -34&&cinema.deltaFromPrevious> -34,tag+' each spatial switch produces a distinct side signal');
  }
  report.boundaries.push('Browser Web Audio graph and digital signals only. No physical device or room measurement.');
};

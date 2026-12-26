'use strict';
module.exports=async({evaluate:ev,report,click,capture,wait,assert,key,connection})=>{
  const core=require('../src/night-visual');
  const stamp=(day,hour,minute=0)=>+new Date(2026,11,day,hour,minute);
  const prefs=core.normalize({automatic:true,start:'22:00',end:'07:00'});
  const override={active:false,until:stamp(11,7)};
  const start=core.schedule(stamp(10,22),prefs), end=core.schedule(stamp(11,7),prefs);
  assert(start.active && start.next===stamp(11,7) && !end.active && end.next===stamp(11,22),'cross-midnight schedule includes start and excludes end');
  assert(core.resolve(stamp(11,1),prefs,override).active===false && core.resolve(stamp(12,1),prefs,override).active,'sleeping across both boundaries clears next-switch override');
  assert(!core.resolve(stamp(12,1),prefs,{...override,until:null}).active,'session override survives any number of boundaries');
  const same={...prefs,start:'14:10',end:'17:30'};
  assert(core.schedule(stamp(10,14,10),same).active && core.schedule(stamp(10,18),same).next===stamp(11,14,10),'daytime window takes effect at the selected minute');
  assert(!core.normalize({automatic:true,start:'00:00',end:'00:00'}).automatic && !core.normalize({automatic:true,start:'26:00',end:'07:00'}).automatic,'invalid schedules stay off');
  const status=()=>ev('NightVisual.inspect()');
  const preserved=()=>ev(`JSON.stringify([state.volume,state.muted,state.eqPreset,state.eqGains,
    SoundLab.inspect().prefs,state.sleep,state.intensity,state.glow,state.density,state.spatialDepth])`);
  const change=(selector,value)=>ev(`(()=>{const el=$( ${JSON.stringify(selector)} );el.value=${JSON.stringify(value)};
    el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const fakeWake=stamp=>ev(`(()=>{const old=Date.now;try{Date.now=()=>${stamp};window.dispatchEvent(new Event('focus'));return NightVisual.inspect();}
    finally{Date.now=old;}})()`);
  await ev("EntryMotion.finished.then(()=>true)");
  await ev("ListeningDesign.go('standard').then(()=>true)");
  await ev("setPlaybackIntent(true);audio.loop=true;playAudio().then(()=>true)");
  await wait(420);
  await ev("setSleepTimer('90')");
  const initial=report.initial=await status(),before=await preserved();
  assert(!initial.active&&!initial.prefs.automatic&&initial.brightness===1&&initial.camera===1&&initial.particles===1,'default has no automatic dimming');
  await click('#nightQuick');
  await wait(180);
  await capture('night-quick');
  assert(await ev("document.activeElement.matches('#nightMenu [data-night-toggle]')"),'quick action has keyboard focus');
  await click('#nightMenu [data-night-toggle]');
  const middle=report.middle=await status();
  assert(middle.brightness<1&&middle.brightness>initial.prefs.brightness/100&&middle.camera<1&&middle.camera>initial.prefs.camera/100,'brightness and camera ease to the requested values');
  await wait(970);
  const night=report.night=await status();
  assert(night.active&&night.temporary?.until===null&&night.brightness===.65&&night.particles===.5,'manual night lasts until exit by default');
  await capture('night-preview');
  assert(await ev(`Number(getComputedStyle($('#nightShade')).opacity)>.34&&
    getComputedStyle($('#dailyLight')).filter.includes('brightness(0.65)')&&
    getComputedStyle($('#focusLyric')).filter.indexOf('brightness')<0&&
    getComputedStyle($('.transport')).filter.indexOf('brightness')<0`),'scene and daily glow dim below the unfiltered controls and lyric surface');
  await click('#nightMore');await wait(400);
  assert(await ev("$('#effectPanel.open')?.dataset.settingsDestination==='#nightVisualSettings'&&$('#nightAutomatic')===document.activeElement"),'full page opens and focuses the correct control');
  await change('#nightBrightness',57);await change('#nightParticles',43);await change('#nightCamera',0);
  await wait(960);
  await capture('night-settings');
  const tuned=report.tuned=await status();
  assert(tuned.brightness===.57&&tuned.camera===0&&tuned.particles===.43,'three independently adjustable night levels');
  await ev('if(!state.comfortMotion)$("#toggleComfort").click()');
  assert(await ev('state.comfortMotion && Math.abs(effectiveSceneDensity()-state.density*.7*.43)<1e-7'),'comfort motion and night density compose once');
  await change('#nightEnd','22:00');
  assert(await ev("!$('#nightWarning').hidden&&NightVisual.inspect().prefs.end==='07:00'"),'equal endpoints retain the last valid settings');
  await change('#nightEnd','07:00');await click('#nightAutomatic');await wait(120);
  assert((await status()).prefs.automatic,'schedule switch is enabled explicitly');
  const late=await fakeWake(stamp(10,23)),early=await fakeWake(stamp(11,8));
  assert(late.active&&!early.active&&early.next===stamp(11,22),'focus after sleep recomputes the applicable local window');
  await ev("NightVisual.refresh()");
  await click('#nightVisualSettings [data-night-toggle]');
  const temp=await status();
  assert(temp.temporary?.until===temp.next,'temporary mode names the next scheduled event');
  const afterWake=await fakeWake(temp.next+24*3600*1000+5000);
  assert(!afterWake.temporary,'missed event expires even when the local hour repeats');
  await ev("NightVisual.refresh()");
  await click('#nightAutomatic');await wait(1050);
  const day=report.day=await status();
  assert(!day.active&&day.brightness===1&&day.particles===1&&day.camera===1&&
    await ev("!$('#playerView').hasAttribute('data-night-light')&&Number(getComputedStyle($('#nightShade')).opacity)===0"),'daytime values and unfiltered surfaces are restored');
  assert(before===await preserved()&&await ev("!audio.paused&&state.sleep.mode==='time'"),'volume, EQ, device preferences, daytime tuning, timer and playback are preserved');
  await key('Escape','Escape',27);
  assert(await ev("document.activeElement.id==='nightQuick'"),'close restores the opening control');
  await click('#nightQuick');await key('Escape','Escape',27);
  assert(await ev("document.activeElement.id==='nightQuick'&&!$('#nightMenu').matches(':popover-open')"),'Escape dismisses quick menu and restores focus');
  await click('#nightQuick');await click('#nightMenu [data-night-toggle]');
  assert(await ev("NightVisual.inspect().active&&__nextErrors.length===0"),'no unhandled renderer errors');
  await connection.call('Page.reload',{ignoreCache:true});
  await wait(700);
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
    if(await ev("document.readyState==='complete'&&!!window.NightVisual&&!document.body.classList.contains('app-booting')").catch(()=>false))break;
    await wait(160);
  }
  const reopened=report.reopened=await status();
  assert(!reopened.active&&!reopened.temporary&&reopened.brightness===1&&reopened.prefs.brightness===57&&reopened.prefs.camera===0&&reopened.prefs.particles===43,'on reload only saved controls are restored, never a temporary override');
};

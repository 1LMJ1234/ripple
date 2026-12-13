'use strict';

module.exports = async ({evaluate,call,assert,capture,wait,report,seek,out}) => {
  const fs=require('node:fs'),path=require('node:path');
  const pv='PVStage.inspect()';
  async function until(expression, limit=4000) {
    for(const start=Date.now();Date.now()-start<limit;) {
      const value=await evaluate(expression);
      if(value)return value;
      await wait(15);
    }
    return null;
  }
  const cues=[
    {t:0,text:'Wait for the light',trans:'等光落下来。',words:[
      {text:'Wait ',startTime:0,endTime:.44},{text:'for ',startTime:.5,endTime:.8},
      {text:'the ',startTime:.81,endTime:1.04},{text:'light',startTime:1.27,endTime:2.55}
    ]},
    {t:4.34,text:'回声沿窗慢慢落下',trans:'The echo falls by the window.',words:[
      {text:'回声',startTime:4.34,endTime:4.6},{text:'沿窗',startTime:4.7,endTime:5.1},
      {text:'慢慢落下',startTime:5.19,endTime:6}
    ]},
    {t:7.07,text:'远处尚有余光'}
  ];
  const identity=()=>evaluate('JSON.stringify([state.tracks[state.current]?.id,state.trackSelectionGeneration,audio.currentSrc,audio.playbackRate,state.playQueue])');
  const audit=report.pvLight={};
  await evaluate(`(async()=>{await EntryMotion.finished;await ListeningDesign.go('stage');
    Appearance.set('dark');ListeningStudio.set('stageStyle','pv');ListeningStudio.set('globalAppearance','words');
    ListeningStudio.set('appearanceScope','all');ListeningStudio.set('pvFitLyrics',true);
    ListeningStudio.set('cameraStrength',0);ListeningStudio.set('stageParticle',1);
    setFrameRateLimit(60,false);setLyrics(${JSON.stringify(cues)},'');})()`);
  const original=await identity();
  await seek(.96);
  audit.resting=await until(`(()=>{const v=${pv};return v.dustLayers?.every(n=>n>0)&&v.tuning.motion===0?v:null;})()`);
  assert(audit.resting && audit.resting.dust<=43,'three atmospheric depths remain visible with the lyric camera fixed');
  await capture('01-PV-layers-at-rest');

  await evaluate('setPlaybackIntent(true);playAudio()');
  audit.accent=await until(`(()=>{const v=${pv};return v.glints>=3?{count:v.glints,track:state.tracks[state.current].id,
    time:audio.currentTime,motion:v.tuning.motion,active:v.wordProgress?.text,glow:v.keyAlpha}:null;})()`);
  assert(audit.accent?.count<=8&&audit.accent?.count>0&&audit.accent.time>=1.27&&audit.accent.motion===0&&audit.accent.active==='light',
    'a real held word earns one small local accent even when the camera is fixed');
  async function captureCurrent(name){
    const screenshot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(screenshot.data,'base64'));
    report.screenshots.push(name+'.png');
  }
  await until('audio.currentTime>=1.41',300);
  await captureCurrent('02-PV-timed-word');
  audit.ink=await until(`(()=>{const v=${pv};return v.inkParticles>3?{count:v.inkParticles,reads:v.maskReads}:null})()`,550);
  assert(audit.ink?.count<=112&&audit.ink.reads<=2,'the swept word sheds particles from its live outline within the frame budget');
  await captureCurrent('02b-PV-ink');
  audit.tail=await until(`(()=>{const v=${pv};return v.trails>0&&audio.currentTime>4.26?{count:v.trails,time:audio.currentTime,index:v.index}:null;})()`);
  assert(audit.tail?.count>0&&audit.tail?.count<=3&&audit.tail.time<4.34,'the authored gap lights a short path before the next cue');
  await captureCurrent('03-PV-tail-in-gap');
  assert(await until(`audio.currentTime>4.6&&${pv}.trails===0`),'the tail is gone once the next lyric has focus');

  await evaluate('setPlaybackIntent(false);audio.pause();');
  await seek(1.65);
  assert(await until(`${pv}.inkParticles===0&&${pv}.wordProgress?.text==='light'&&${pv}.trails===0&&${pv}.glints===0`),'seeking restores the active sweep without replaying accents');
  const frozen=await evaluate(`({position:${pv}.wordProgress.progress,painted:${pv}.painted})`);
  await wait(210);
  assert(await evaluate(`${pv}.wordProgress.progress===${frozen.position}&&${pv}.painted===${frozen.painted}`),'a paused cue keeps its exact light position without repainting');
  await evaluate('ListeningStudio.set("stageParticle",0);');
  assert(await until(`${pv}.dust===0&&${pv}.inkParticles===0&&${pv}.glints===0&&${pv}.trails===0&&${pv}.keyAlpha>0`),'zero particles leaves the independent lamp active');
  await evaluate('ListeningStudio.set("stageParticle",1);Appearance.set("light");');
  assert(await until(`${pv}.light&&${pv}.dust>0&&${pv}.wordProgress?.text==='light'`),'the light palette preserves the same sweep and restores the layered dust');
  await capture('04-PV-paper-light');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await seek(1.9);
  assert(await until(`${pv}.dust>0&&${pv}.glints===0&&${pv}.trails===0&&${pv}.tuning.motion===0&&${pv}.inkParticles===0&&${pv}.wordProgress.progress>${frozen.position}`),
    'reduced motion keeps the timed reading and static dust');
  await call('Emulation.setEmulatedMedia',{features:[]});
  await evaluate('Appearance.set("dark");state.glow=0;');
  await seek(6.72);
  assert(await until(`${pv}.tuning.glow===0&&${pv}.dust>0&&${pv}.glints===0`),'zero bloom preserves the cores without replaying the seek');
  await evaluate('setPlaybackIntent(true);playAudio()');
  audit.line=await until(`(()=>{const p=${pv};return p.accentVoice===2&&p.glints>0?{count:p.glints,time:audio.currentTime}:null})()`);
  assert(audit.line&&audit.line.time>=7.07&&audit.line.count<=4,'a line-timed cue emits a small accent even with bloom at zero');
  assert(await until(`audio.currentTime>=7.2&&${pv}.accentVoice===2&&${pv}.glints>0`,400),
    'the active glint survives caption reflow and remains on the new lyric');
  await captureCurrent('05-PV-line-onset');
  assert(await until(`${pv}.inkParticles>0`,320),'a plain line also has a visible outline emitter without invented word timings');
  await captureCurrent('06b-PV-line-ink');
  assert(await until(`audio.currentTime>7.65&&${pv}.glints===0`),'the line accent retires without retriggering');
  assert(await identity()===original,'the whole PV light interaction keeps the same media selection and queue');
};

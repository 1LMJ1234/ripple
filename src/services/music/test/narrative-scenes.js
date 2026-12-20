'use strict';
const assert=require('node:assert/strict'),N=require('../../../narrative-core');
const lines=[{t:1,text:'风经过山湖',trans:'Across the lake'},{t:7,text:'夜色在城市中亮起'},{t:7.3,text:'短句'}];
for(const time of [-1,1,2,4,4.2,9]){const s=N.snapshot(lines,time,'a',1);assert.equal(s.index,lines.filter(l=>l.t<=time).length-1);for(const id of N.ids){const r=N.rhythm(id,s);assert(r.units.every(n=>Number.isFinite(n)&&n>=0&&n<=1));assert.equal(N.rhythm(id,s,true).alpha,1);}}
const s=N.snapshot(lines,1.2);assert(N.rhythm('city_lights',s).alpha>N.rhythm('fogged_car',s).alpha,'city lights arrive faster than condensation');
const timed=N.snapshot([{t:0,text:'你好',words:[{text:'你',startTime:0,endTime:1},{text:'好',startTime:1,endTime:2}]}],.5);assert(N.rhythm('city_lights',timed).timed);assert.deepEqual(N.rhythm('city_lights',timed).wordProgress,[.5,0]);
const a=N.snapshot(lines,7.1),b=N.snapshot(lines,1.2);assert.notEqual(a.key,b.key);assert.deepEqual(N.rhythm('fogged_car',b),N.rhythm('fogged_car',N.snapshot(lines,1.2)),'seek reconstructs directly from media time');
assert.deepEqual(new Set(N.ids),new Set(['fogged_car','city_lights','rain_platform','neon_alley']));
const drop={phase:0,cycle:10,distance:60};
const pinned=N.glassBead(4,drop),sliding=N.glassBead(7,drop),film=N.glassBead(8,drop);
assert.deepEqual(pinned,{distance:0,stretch:0,bead:1,trail:0});
assert(sliding.bead>0&&sliding.distance>0&&sliding.distance<drop.distance&&sliding.trail>0);
assert.equal(film.bead,0);
assert(film.trail>N.glassBead(9.6,drop).trail);
assert.deepEqual(N.glassBead(17,drop),sliding,'glass motion stays deterministic across frame rates');
const glass={left:0,top:0,right:300,bottom:200};
const trace={left:90,top:75,right:185,bottom:130};
assert.deepEqual(N.spaceBesideTrace({left:160,top:100,right:230,bottom:155},trace,glass),{x:37,y:0},'new writing moves to the closest free space');
assert.deepEqual(N.spaceBesideTrace({left:20,top:100,right:65,bottom:155},trace,glass),{x:0,y:0},'separate writing keeps its original composition');
assert.deepEqual(N.spaceBesideTrace({left:12,top:20,right:288,bottom:175},trace,glass),{x:0,y:0},'oversize writing falls back to the authored position');
const reflectionFrame=(time,quality=0,options={})=>({sceneKey:'initial',motionKey:String(time),quality,time,...options});
const firstReflection=reflectionFrame(0);
assert(N.shouldUpdateWetReflection(null,firstReflection));
assert(!N.shouldUpdateWetReflection(firstReflection,reflectionFrame(0,0,{immediate:true})),'an unchanged paused frame reuses the reflection');
assert(!N.shouldUpdateWetReflection(firstReflection,reflectionFrame(.02)),'rain can move between reflection samples');
assert(N.shouldUpdateWetReflection(firstReflection,reflectionFrame(.02,0,{sceneKey:'seek'})),'a new cue can refresh inside the current slot');
assert(N.shouldUpdateWetReflection(firstReflection,reflectionFrame(.02,0,{immediate:true})),'camera movement and paused changes can refresh inside the current slot');
assert(N.shouldUpdateWetReflection(firstReflection,reflectionFrame(0,1)),'a quality change refreshes the new render target');
for(const [quality,budget] of [[0,20],[1,30],[2,60]]){
  let previous,updates=0;
  for(let frame=0;frame<120;frame++){
    const next=reflectionFrame(frame/60,quality);
    if(N.shouldUpdateWetReflection(previous,next)){previous=next;updates++;}
  }
  assert.equal(updates,budget*2,'reflection cadence at quality '+quality);
}
assert.equal(N.signHandoffLight(0),1);
assert.equal(N.signHandoffLight(.5),.78);
assert.equal(N.signHandoffLight(1),1);
const score={playing:true,fastEnergy:.13,onset:.5,onsetConfidence:.8,silence:.05};
assert(N.musicLight(score,1,true)>.1);
assert(N.musicLight(score,.5,true)<N.musicLight(score,1,true));
assert.equal(N.musicLight({...score,silence:1},1,true),0);
assert.equal(N.musicLight({...score,playing:false},1,true),0);
assert.equal(N.musicLight(score,1,false),0);
assert.equal(N.musicLight({...score,fastEnergy:.01,onset:0},1,true),0);
const fastAttack={...score,fastEnergy:.19,slowEnergy:.05,onset:0};
assert(N.musicLight(fastAttack,1,true,.15)<N.musicLight(fastAttack,1,true,.9));
assert.equal(N.weatherCoverage(0),0);
assert.equal(N.weatherCoverage(.65),.65);
assert.equal(N.weatherCoverage(2),1);
assert(N.weatherCoverage(1.8)>N.weatherCoverage(1.4));
assert.equal(N.traceCondensation('singing',9,2,2,false),0);
assert.equal(N.traceCondensation('interlude',2.8,2,2,false),0);
assert(N.traceCondensation('interlude',3.8,2,2,false)>=.5);
assert.equal(N.traceCondensation('interlude',11.98,2,2,false),1,'trace stays fogged until lyrics return');
assert.equal(N.traceCondensation('outro',2.8,2,2,true),1);
assert.equal(N.traceCondensation('outro',7,NaN,2,true),0,'unreliable ends cannot fade a trace');
const presentation=require('../../../lyric-presentation');
const multilingual={t:0,text:'雨落 cafe\u0301',trans:'Rain falls',romanization:'yǔ luò'};
assert.deepEqual(presentation.companionRows('current-translation-reading',multilingual,null).map(row=>row.role),['translation','romanization']);
assert.deepEqual(presentation.companionRows('current-translation-reading',multilingual,null,false).map(row=>row.role),['romanization']);
assert.deepEqual(presentation.companionRows('triple',multilingual,{text:'下一句'},true,true).map(row=>row.role),['translation']);
const duet=[{text:'The lantern',trans:'灯',romanization:'The lantern'},
  {text:'雨落',trans:'雨落下来',romanization:'yǔ luò'}];
assert.deepEqual(presentation.stageCaptionRows('current-translation-reading',duet,null),[
  {role:'translation',cells:[{voice:0,text:'灯'},{voice:1,text:'雨落下来'}]},
  {role:'romanization',cells:[{voice:1,text:'yǔ luò'}]}
]);
assert.deepEqual(presentation.stageCaptionRows('triple',duet,{text:'  雨落下来  '}).map(row=>row.role),['translation']);
assert.deepEqual(presentation.stageCaptionRows('triple',duet,{text:'回声'},false),[{role:'next',cells:[{voice:0,text:'回声'}]}]);
assert.deepEqual(presentation.stageCaptionRows('off',duet,{text:'回声'}),[]);
assert.deepEqual(presentation.stageCaptionRows('triple',[],{text:'回声'}),[]);
assert.deepEqual(presentation.subtitleRows('reading-translation-next',{romanization:'ao',translation:'blue',next:'next'}),['romanization','translation','next']);
assert.equal(presentation.lyricSection(null,multilingual,-1),'prelude');
assert.equal(presentation.lyricSection(multilingual,{t:14},10),'singing');
assert.equal(presentation.lyricSection({...multilingual,words:[{endTime:3}]},{t:14},4),'interlude');
assert.equal(presentation.lyricSection({...multilingual,words:[{endTime:3}]},{t:14},3.3),'singing');
const early={t:2,text:'答唱'},main={t:2,text:'主唱'};
assert.equal(N.snapshot([early,main,{t:5,text:'次句'}],2.2).simultaneous,'答唱');
assert.equal(N.snapshot([early,main,{t:5,text:'次句'}],5.2).simultaneous,'');
const tail={...multilingual,words:[{endTime:5}]};
assert.equal(presentation.lyricSection(tail,null,6.3,10),'outro');
assert.equal(presentation.lyricSection(tail,null,6.3,8),'singing');
assert.equal(presentation.lyricSection(multilingual,null,9,12),'singing');
assert.equal(presentation.lyricRestWeight('interlude',tail,{t:14},5.8),0);
assert.equal(presentation.lyricRestWeight('interlude',tail,{t:14},8),1);
assert(presentation.lyricRestWeight('interlude',tail,{t:14},13.8)<.5);
assert.equal(presentation.lyricRestWeight('outro',tail,null,8),1);
console.log('[PASS] narrative media snapshots, distinct rhythms, short lines, real word timing and reversible seek');

// Use the production preferences loader with a disposable localStorage.
// Existing profiles should acquire the chosen look once. A subsequent
// explicit selection, camera pose and handwriting preferences must survive.
const preferences=(city,car={})=>{
  const store=JSON.stringify({city_lights:city,fogged_car:car});
  const window={addEventListener(){}};
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../../../narrative-engine'),'utf8'),{
    window,NarrativeCore:N,LyricPresentation:presentation,
    localStorage:{getItem:key=>key==='ripple-narrative-v1'?store:null,setItem:()=>{}}
  });
  return window.NarrativeScenes.settings;
};
const fresh=preferences().city_lights;
assert.deepEqual([fresh.day,fresh.cityPalette,fresh.cityInk],['night','umber','ivory']);
for(const prior of [{cityInk:'pearl'},{cityInk:'pearl',cityPalette:'violet'}]){
  const old=preferences({...prior,day:'night',_initialized:true,cityTilt:37,cityCameraStyle:'manual',cityYaw:27,musicLight:.4},{fogSize:130});
  const city=old.city_lights;
  assert.deepEqual([city.day,city.cityPalette,city.cityInk,city.cityTilt,city.cityYaw,city.musicLight],['night','umber','ivory',37,27,.4]);
  assert.equal(old.fogged_car.fogSize,130);
  const again=preferences({...city,day:'sunset',cityPalette:'teal',cityInk:'moon'}).city_lights;
  assert.deepEqual([again.day,again.cityPalette,again.cityInk],['sunset','teal','moon']);
}
console.log('[PASS] new and inherited city profiles open in umber with ivory ink, later choices and camera stay intact');

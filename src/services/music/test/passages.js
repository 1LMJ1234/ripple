'use strict';
const assert=require('node:assert/strict');
const Features=require('../../../audio-visual-features');
const Rooms=require('../../../sound-lab-core');
const Memory=require('../../../sound-memory-core');
const Narrative=require('../../../narrative-core');
const pass=s=>console.log('[PASS] '+s);

function trace(rate=60,sr=48000){
  const e=Features.create(),spectrum=new Uint8Array(1024);
  const frame={trackId:'one',generation:1,playing:true,timeSeconds:0,sampleRate:sr,dtSeconds:1/rate,spectrum};
  const samples=[];
  function play(seconds,base,extra=0){
    spectrum.fill(base);
    if(extra)spectrum.fill(extra,18,139);
    for(let i=0;i<Math.round(rate*seconds);i++){
      frame.timeSeconds+=1/rate;
      const {passage}=e.update(frame);
      samples.push({...passage,t:frame.timeSeconds});
    }
    return e.value.passage;
  }
  return {play,frame,e,samples};
}
for(const fps of [15,24,30,60,120,144]){
  for(const hz of [44100,48000,96000]){
    const {play,samples}=trace(fps,hz);
    assert.equal(play(5,46).sequence,0);
    assert.equal(play(4.8,156).sequence,1);
    assert.equal(play(6,52).sequence,2);
    const upswing=samples.find(s=>s.sequence===1),down=samples.find(s=>s.sequence===2);
    assert(upswing.direction===1&&upswing.t>5.18&&upswing.t<5.7);
    assert(down.direction===-1&&down.t>9.95&&down.t<10.55);
    assert(samples.some(s=>s.sequence===1&&s.lift>.96));
    assert.equal(samples.at(-1).lift,0);
    assert(samples.every(s=>['contrast','lift','phase','strength'].every(k=>s[k]>=0&&s[k]<=1)));
  }
}
pass('Section changes follow the media clock at six display and three audio rates, with smooth bounded rise and release');
{
  // A narrow pulse at exactly 10 Hz is not an ongoing change in the texture.
  for(const phase of [0,5,10,19]){
    const {play}=trace(200);
    play(5,55);
    for(let i=0;i<40;i++){
      play(phase/200,55);play(.005,222);play((19-phase)/200,55);
    }
    assert.equal(play(.4,55).sequence,0);
    assert.equal(play(1.2,177).sequence,1);
  }
}
pass('A periodic impulse does not masquerade as a sustained change when aligned to the detector window');
{
  const {play,frame,e}=trace();
  assert.equal(play(5,38).sequence,0);
  play(.06,245);
  assert.equal(play(5,38).sequence,0,'no event from a single drum hit');
  assert.equal(play(1,38,220).sequence,1,'timbre can change even with unchanged background');
  frame.timeSeconds+=14;
  assert.equal(play(.15,181).sequence,0);
  play(5,110);
  frame.timeSeconds-=6;
  assert.equal(play(.25,0).sequence,0);
  assert.equal(play(10,0).lift,0);
  play(4.5,67);
  assert.equal(play(1,191).sequence,1);
  frame.playing=false;
  assert.equal(play(1,0).lift,0);
  frame.playing=true;
  play(5,73);play(1,228);
  frame.generation++;
  assert.equal(play(.25,70).sequence,0);
  play(4,124);play(.75,24);
  e.suspend();
  assert.equal(e.value.passage.sequence,0);
  frame.timeSeconds=NaN;
  assert.equal(play(1,130).lift,0);
  const signal={playing:true,fastEnergy:.102,slowEnergy:.092};
  const base=Narrative.musicLight(signal,.95,true);
  const crest=Narrative.musicLight({...signal,passage:{lift:.88}},.95,true);
  assert(crest>base&&crest<=1);
  assert.equal(Narrative.musicLight({...signal,passage:{lift:1}},.95,false),0);
}
pass('Silence, impulses, seeks, pauses, track changes and suspended scenes never replay a previous arrival');
{
  const f=Object.values(Rooms.rooms).map(v=>v.field);
  assert.equal(f.length,3);
  const base=Rooms.normalize({device:'headphones',enabled:true,surround:true,detail:50,warmth:27,clarity:7,bass:12});
  for(const [name,v] of Object.entries(Rooms.rooms)){
    const p={...base,...v.field};
    assert.equal(Rooms.roomFor(p),name);
    assert.equal(Rooms.roomFor({...p,diffusion:0}),'custom');
    const a=Rooms.plan(p,48000),b=Rooms.plan(p,192000);
    assert.equal(a.rear,b.rear*4);
    assert.equal(a.space,b.space*4);
    assert.equal(a.mid,b.mid);
    assert.deepEqual(a.tone,Rooms.plan(base).tone);
    assert.deepEqual(Rooms.plan({...p,device:'speakers'},48000),Rooms.plan({...p,device:'speakers'},96000));
    assert.equal(Memory.effectSnapshot(p).diffusion,v.field.diffusion);
    for(const flag of [{enabled:false},{mono:true},{surround:false},{intensity:0}]){
      const disabled=Rooms.plan({...p,...flag});
      assert(!disabled.spatial&&!disabled.rear&&!disabled.cross&&!disabled.hrtf);
    }
  }
  const old=Memory.normalize({tracks:[{id:'prior',effects:{surround:true,width:67}}]});
  assert.equal(old.tracks[0].effects.diffusion,Rooms.defaults.diffusion);
  assert.equal(old.tracks[0].effects.width,67);
}
pass('Three spatial recipes share one tone path, compensate high-rate headphone reflections and retain older per-song settings');

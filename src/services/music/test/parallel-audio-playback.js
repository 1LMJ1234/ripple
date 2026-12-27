'use strict';
// Synthetic media clock. Same adapter order as AdvancedListening.commitTrack.
const assert = require('node:assert/strict');
const {attach} = require('../../../playback-engine');
class Media extends EventTarget {
  currentTime = 0; readyState = 4; duration = 3; paused = false; playbackRate = 1; plays = 0;
  load() {}
  removeAttribute(name) { delete this[name]; }
  pause() { this.paused = true; }
  async play() { this.plays++; this.paused = false; }
  send(type) { this.dispatchEvent(new Event(type)); }
  seek(value) { this.currentTime = value; this.send('seeking'); this.send('seeked'); }
}
function param() {
  return {value:1, cancelScheduledValues() {}, setTargetAtTime(v) { this.value = v; },
    setValueAtTime(v) { this.value = v; }, setValueCurveAtTime(v) { this.curve = v; }};
}
const node = () => ({gain:param(), connect() {}, disconnect() { this.disconnected = true; },
  start(at, offset) { this.startAt = at; this.offset = offset; }, stop() { this.stopped = true; }});
const flush = () => new Promise(resolve => setImmediate(resolve));
const round = n => Math.round(n * 1e6) / 1e6;
function setup(settings) {
  const tracks = Array.from({length:6}, (_,i) => ({id:String(i), album:'A', artist:'P', path:i+'.wav', url:'blob:'+i}));
  const sources = [], commits = [];
  const context = {currentTime:1, state:'running', createGain:node, createMediaElementSource:node,
    createBufferSource() { const src = node(); sources.push(src); return src; }};
  const audio = new Media();
  let at = 0;
  const engine = attach({audio,context,source:node(),inputNode:{},getTrack:()=>tracks[at],getNextTrack:()=>tracks[at+1],
    canAdvance:()=>true, commitTrack(track, transition) {
      at++; commits.push(track.id);
      engine.selected(track,{transition}); return true;
    }});
  clearInterval(engine.timer);
  Object.assign(engine.settings,settings);
  for (const t of tracks) engine.buffers.set(t.id,{duration:3,length:144000,numberOfChannels:2});
  return {engine,context,audio,commits,sources,select(i) { at=i; engine.selected(tracks[i]); }};
}
async function probe() {
  const results = {};
  const album = {albumFlow:true};
  async function run(settings, perform) {
    const test = setup(settings);
    try { await test.engine.prepareNext(); await perform(test); }
    finally { test.engine.destroy(); }
  }
  await run(album, ({engine:e,audio:a,context:c,sources}) => {
    c.currentTime += .2;
    for (let i=0;i<30;i++) a.seek(.1+i*.06);
    const src=e.bufferState.source;
    results.scrub = {sourcesStillConnected:sources.filter(n=>!n.disconnected).length,
      silenceMs:round(1000*(src.startAt-c.currentTime)), firstSample:round(src.offset), wanted:round(a.currentTime)};
    a.seek(2.93);
    results.tailGain = e.primaryGain.gain.value + (e.bufferState?.gain.gain.value || 0);
  });
  await run(album, ({engine:e,audio:a,context:c}) => {
    c.currentTime += .5;
    a.pause(); a.send('pause'); a.seek(.825);
    const paused=e.clock(); c.currentTime+=4;
    assert.equal(e.clock(),paused);
    a.play(); a.send('play');
    results.resume = {silenceMs:round(1000*(e.bufferState.at-c.currentTime)),
      skippedMs:round(1000*(e.bufferState.source.offset-paused))};
    a.pause(); a.send('pause'); a.seek(2.94); a.play(); a.send('play');
    results.tailResumeGain = e.primaryGain.gain.value + (e.bufferState?.gain.gain.value || 0);
  });
  await run(album, async ({engine:e,context:c,audio:a,commits}) => {
    const boundaries=[];
    for(let i=0;i<4;i++){
      boundaries.push(e.inspect().gaplessBoundary.differenceMs);
      c.currentTime=e.bufferState.next.at+.005;
      e.tick();await flush();
    }
    results.boundaries=boundaries;
    results.commits=commits;
    results.shadowPlayCalls=a.plays;
    a.seek(1.6);
    results.seekAfterCommit=round(e.clock());
    e.pauseBuffers(); e.resumeBuffers();
    a.playbackRate=1.25;e.setRate();
    results.rateChange={pcm:!!e.bufferState, gain:e.primaryGain.gain.value, secondary:e.secondary.playbackRate};
  });
  await run(album, async ({engine:e,context:c,audio:a}) => {
    a.readyState=0;c.currentTime=e.bufferState.next.at;e.tick();
    a.seek(1.25);a.send('loadedmetadata');await flush();
    results.lateMetadataPosition=round(e.clock());
    results.waiters=e.metadataWaiters.size;
  });
  const fade={crossfadeSeconds:1};
  await run(fade, async ({engine:e,audio:a,context:c})=>{
    a.currentTime=2; await e.startFade(1);
    const outgoing=e.primaryGain.gain.curve, incoming=e.secondaryGain.gain.curve;
    results.fade={outgoingStart:round(outgoing[0]),incomingEnd:round(incoming.at(-1)),
      maxSum:round(Math.max(...outgoing.map((v,i)=>v+incoming[i])))};
    c.currentTime+=.4;a.currentTime=2.4;a.playbackRate=1.25;e.setRate();
    results.retime=round(e.fade.seconds);
    a.seek(.2);
    results.cancelled=!e.fade && e.secondary.paused;
  });
  await run(fade, async ({engine:e,audio:a,select})=>{
    a.currentTime=2;await e.startFade(1);e.finishFade();await flush();
    a.seek(1.3);
    results.seekDuringHandoff={pending:!!e.pendingPromotion, secondaryPlaying:!e.secondary.paused};
    select(5);await flush();
    results.leftoverURL=!!e.secondary.src;
  });
  await run(fade, async ({engine:e,audio:a,select})=>{
    a.currentTime=2;await e.startFade(1);
    a.readyState=0;e.finishFade();
    for(let i=0;i<30;i++) select(i%6);
    results.staleWaiters=e.metadataWaiters.size;
    a.send('loadedmetadata');await flush();
    results.outdatedStarts=a.plays;
  });
  return results;
}
const previous = global.Audio;
global.Audio=Media;
probe().then(r=>{
  console.log(JSON.stringify(r,null,2));
  assert.deepEqual(r.scrub,{sourcesStillConnected:2,silenceMs:0,firstSample:1.84,wanted:1.84});
  assert.equal(r.tailGain,1);assert.equal(r.tailResumeGain,1);
  assert.deepEqual(r.resume,{silenceMs:0,skippedMs:0});
  assert.deepEqual(r.boundaries,[0,0,0,0]);assert.deepEqual(r.commits,['1','2','3','4']);
  assert.equal(r.shadowPlayCalls,4);
  assert.equal(r.seekAfterCommit,1.6);assert.equal(r.lateMetadataPosition,1.25);
  assert.deepEqual(r.rateChange,{pcm:false,gain:1,secondary:1.25});
  assert.equal(r.fade.outgoingStart,1);assert.equal(r.fade.incomingEnd,1);
  assert.ok(r.fade.maxSum<=1.000001);
  assert.equal(r.retime,.48);assert.ok(r.cancelled);
  assert.deepEqual(r.seekDuringHandoff,{pending:false,secondaryPlaying:false});
  assert.equal(r.leftoverURL,false);
  assert.equal(r.staleWaiters+r.waiters+r.outdatedStarts,0);
}).catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>{global.Audio=previous;});

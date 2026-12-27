'use strict';
// No media device, real time or network. Explicitly drive queued metadata,
// playback rejection, PCM disposal and the gap between load() and play().
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = fs.readFileSync(path.join(__dirname, '../../../playback-engine.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

class Media extends EventTarget {
  currentTime = 1; duration = 2; playbackRate = 1; readyState = 4;
  paused = true; ended = false; plays = 0;
  load() { this.currentTime = 0; this.paused = true; this.readyState = 0; }
  metadata() { this.readyState = 4; this.dispatchEvent(new Event('loadedmetadata')); }
  removeAttribute(name) { delete this[name]; }
  pause() { this.paused = true; } // Calling pause() while paused emits no event.
  async play() { this.plays++; this.paused = false; }
}
function node() {
  return {
    gain:{value:1, setValueAtTime(v){this.value=v;}, setTargetAtTime(v){this.value=v;},
      cancelScheduledValues(){}, cancelAndHoldAtTime(){}, setValueCurveAtTime(){}, linearRampToValueAtTime(){}},
    connections:new Set(),
    connect(other) { this.connections.add(other); return other; },
    disconnect(other) { if (other) this.connections.delete(other); else this.connections.clear(); },
    start(at, offset) { this.at=at; this.offset=offset; },
    stop(at=0) { this.stopped=at; }
  };
}
async function setup(settings) {
  const pending = new Set();
  const schedule = fn => { pending.add(fn); return fn; }, cancel = fn => pending.delete(fn);
  const env = {Audio:Media, setInterval:schedule, clearInterval:cancel, setTimeout:schedule, clearTimeout:cancel};
  vm.runInNewContext(code, env);
  const sources=[], commits=[], source=node(), audio=new Media();
  audio.paused=false;
  const tracks=Array.from({length:4}, (_,i)=>({id:String(i),path:i+'.wav',url:'blob:'+i}));
  const context={currentTime:1,state:'running',createGain:node,createMediaElementSource:node,
    createBufferSource() { const s=node(); sources.push(s); return s; }};
  const state={index:0,allowed:true};
  const e=env.PlaybackEngine.attach({audio,context,source,inputNode:node(),
    canAdvance:()=>state.allowed, getTrack:()=>tracks[state.index], getNextTrack:()=>tracks[state.index+1],
    commitTrack(track,transition) {
      state.index=tracks.indexOf(track); commits.push(track.id);
      audio.load(); e.selected(track,{transition}); return true;
    }});
  Object.assign(e.settings,settings);
  for(const track of tracks)e.buffers.set(track.id,{duration:2,length:96000,numberOfChannels:2});
  await e.prepareNext();
  return {e,env,context,state,tracks,pending,source,sources,audio,commits};
}
const pcm={gapless:true}, fade={crossfadeSeconds:1};
async function probe() {
  const result={};
  {
    const {e,tracks}=await setup(pcm);
    tracks[0].replayGain={gainDb:0,peak:.6};
    tracks[1].replayGain={gainDb:-12,peak:.6};
    const original=e.bufferState.next.at;
    e.configure({...pcm,normalization:true});
    await e.prepareNext();
    result.nextGain=e.bufferState.next.gain.gain.value;
    result.boundaryShift=e.bufferState.next.at-original;
    e.configure(pcm);
    await e.prepareNext();
    result.restoredGain=e.bufferState.next.gain.gain.value;
    e.destroy();
  }
  {
    const {e,context,state}=await setup(fade);
    e.secondary.metadata();
    e.secondary.play=async function(){ this.plays++; throw Error('synthetic rejection'); };
    for(let i=0;i<18;i++){ context.currentTime+=.04; e.audio.currentTime+=.04; e.tick(); await flush(); }
    result.failedAttempts=e.secondary.plays;
    result.failedGain=e.primaryGain.gain.value;
    state.index=1; e.selected(e.options.getTrack()); await flush();
    result.retryNewTrack=e.prepared?.track.id;
    e.destroy();
  }
  for (const mode of ['fade','pcm']) for (const tickFirst of [true,false]) {
    const {e,context,state,audio,commits}=await setup(mode==='fade'?fade:pcm);
    if(mode==='fade'){ e.secondary.metadata(); await e.startFade(1); e.finishFade(); }
    else { context.currentTime=e.bufferState.next.at+.01; e.tick(); }
    assert.deepEqual(commits,['1']);
    // load() already paused the primary. A subsequent explicit pause may
    // run before or after the queued metadata task, without a pause event.
    state.allowed=false; audio.pause();
    if(tickFirst)e.tick();
    audio.metadata(); await flush(); e.tick();
    result[mode+(tickFirst?'Tick':'Metadata')]={
      resumes:audio.plays, secondaryActive:!e.secondary.paused,
      pcmActive:!!e.bufferState&&!e.bufferState.paused, waiting:e.metadataWaiters.size
    };
    e.destroy();
  }
  {
    const {e,state,context,sources,source,pending}=await setup(pcm);
    state.allowed=false; e.tick(); // AB loop blocks automatic advance only.
    result.loopStillPlaying=!e.bufferState?.paused && !e.audio.paused;
    state.allowed=true; e.tick(); await e.prepareNext();
    for(let i=0;i<12;i++) {
      context.currentTime+=.13;
      e.audio.currentTime=.1+i*.04;
      e.audio.dispatchEvent(new Event('seeking'));
    }
    e.destroy();
    result.cleanup={bytes:e.residentBytes(), connected:source.connections.has(e.primaryGain),
      liveSources:sources.filter(s=>s.connections.size).length, pending:pending.size};
  }
  {
    // Asynchronous cache writes can outlive either the selection or the
    // graph. Their completion must not retune or report an obsolete owner.
    const {e,env,tracks,pending}=await setup({});
    let complete, worker, reports=0;
    env.Worker=class {
      constructor(){ worker=this; }
      postMessage(data){ this.token=data.token; }
      terminate(){ this.closed=true; }
    };
    env.ripple={loudnessGet:async()=>null,loudnessSet:()=>new Promise(done=>{complete=done;})};
    e.options.onStatus=()=>{reports++;};
    e.settings.normalization=true;
    e.buffers.set('0',{sampleRate:48000,numberOfChannels:1,getChannelData:()=>new Float32Array(128)});
    await e.loadLoudness(tracks[0]);
    const done=worker.onmessage({data:{token:worker.token,ok:true,data:{gainDb:-14,peak:.5}}});
    assert.ok(worker.closed);
    e.destroy();
    const before=reports;
    complete(); await done;
    result.lateReports=reports-before;
    assert.equal(pending.size,0);
  }
  return result;
}
probe().then(result=>{
  console.log(JSON.stringify(result,null,2));
  assert.ok(Math.abs(result.nextGain-10**(-12/20))<1e-6);
  assert.equal(result.boundaryShift,0);
  assert.equal(result.restoredGain,1);
  assert.equal(result.failedAttempts,1);
  assert.equal(result.failedGain,1);
  assert.equal(result.retryNewTrack,'2');
  for(const name of ['fadeTick','fadeMetadata','pcmTick','pcmMetadata']) {
    assert.deepEqual(result[name], {resumes:0,secondaryActive:false,pcmActive:false,waiting:0}, name);
  }
  assert.equal(result.loopStillPlaying,true);
  assert.equal(result.lateReports,0);
  assert.deepEqual(result.cleanup,{bytes:0,connected:false,liveSources:0,pending:0});
}).catch(err=>{console.error(err);process.exitCode=1;});

'use strict';
const assert=require('node:assert/strict');
const core=require('../../../ambient-core');
const {transitionPlan,albumPair}=require('../../../playback-engine');

const narrow=core.normalize({layers:[
  {id:'__proto__',volume:92},{id:'brook',volume:200,swell:-63},{id:'brook'},
  {id:'bells',swell:42,muted:true},{id:'pink'},{id:'rain'},{id:'ocean'}
],levels:{mix:54,solo:14}});
assert.equal(narrow.layers.length,4);
assert.deepEqual(narrow.layers.map(l=>l.id),['brook','bells','pink','rain']);
assert.equal(narrow.layers[0].volume,100);
assert.equal(narrow.layers[0].swell,0);
assert.equal(narrow.layers[1].muted,true);
assert.equal(core.normalize(null,'cafe',45).levels.solo,45);
assert.equal(core.normalize(null,'cafe',45).layers[0].id,'cafe');
assert.equal(core.normalize(null,'missing',45).layers[0].id,'pink');
assert.equal(core.saved([{...narrow,name:'山溪'},{...narrow,name:'山溪 '},null]).length,1);
assert.deepEqual(core.saved([{...narrow,name:'山溪'}])[0],{...narrow,name:'山溪'});
assert.throws(()=>core.render('constructor'),/Unknown/);

const signatures=new Set();
for(const id of core.order) {
  const {frames,rate,channels}=core.render(id,1298321);
  assert.equal(channels.length,2);
  assert.ok(frames>rate*5);
  let energy=0,peak=0,diff=0,join=0;
  for(const c of channels){
    assert.equal(c.length,frames);
    let dc=0;
    for(let i=0;i<c.length;i++){
      const v=c[i];
      peak=Math.max(peak,Math.abs(v));
      energy+=v*v;
      dc+=v;
      if(i)diff+=(v-c[i-1])**2;
    }
    join=Math.max(join,Math.abs(c[0]-c.at(-1)));
    assert.ok(Math.abs(dc/frames)<.001,id+' DC');
  }
  assert.ok(peak<=.751&&peak>.02,id+' finite bounded stereo output');
  const rms=Math.sqrt(energy/(2*frames));
  assert.ok(rms>.01&&rms<.25,id+' has audible signal with headroom');
  assert.ok(join<6*Math.sqrt(diff/(2*frames)),id+' smooth wrap');
  assert.notDeepEqual(channels[0].subarray(0,15),channels[1].subarray(0,15));
  signatures.add([frames,rms.toFixed(4)].join(':'));
}
assert.equal(signatures.size,22);

const title='暮色来信', one={id:'a',artist:'x',album:title,path:'A/01.wav',url:'file:01'},
  two={id:'b',artist:'y',album:title,path:'A/02.wav',url:'file:02'},other={...two,album:'远港'};
const config={crossfadeSeconds:4,albumFlow:true};
assert.ok(albumPair(one,two));
assert.ok(!albumPair(one,{...two,path:'B/02.wav'}));
assert.ok(!albumPair({...one,album:'未知专辑'},{...two,album:'未知专辑'}));
assert.equal(transitionPlan(one,two,config).mode,'pcm');
assert.equal(transitionPlan(one,two,{...config,albumFlow:false}).mode,'fade');
assert.equal(transitionPlan(one,two,config,{ordered:false}).mode,'fade');
assert.equal(transitionPlan(one,two,config,{rate:1.5}).mode,'ordinary');
assert.equal(transitionPlan(one,other,config,{rate:1.5}).mode,'fade');
assert.equal(transitionPlan(one,other,{...config,gapless:true}).mode,'pcm');
assert.equal(transitionPlan(one,{...two,path:'',artist:one.artist},config).mode,'ordinary');
for(const track of [null,one,{...two,live:true},{...two,sourceUnavailable:true}])
  assert.equal(transitionPlan(one,track,config).mode,'ordinary');
assert.equal(transitionPlan(one,two,config,{blocked:'A/B'}).reason,'A/B');
console.log('[PASS] All 22 generated stereo layers, level isolation, transitions, album boundaries and rate-aware scheduling');

// Same album and same explicit order, independent of global library layout.
// The play-next override travels with that occurrence through undo and reload.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../..',name+'.js'),'utf8');
function actualQueue() {
  const Queue=require('../../../queue-view'),History=require('../../../queue-history');
  const host={}, tracks=[one,{...other,id:'x'},two];
  const state={tracks,current:0,playMode:'sequence',playQueue:Queue.normalizeSlots(['gone','b'])};
  const config={albumFlow:true,gapless:false,crossfadeSeconds:4};
  vm.runInNewContext(read('advanced-listening-ui'),{window:host,state,localStorage:{getItem:()=>JSON.stringify(config)},
    PlaybackEngine:require('../../../playback-engine'),audio:{playbackRate:1}});
  const app=host.AdvancedListening,reason=()=>app.handoff(app.nextTrack());
  assert.equal(app.nextTrack().id,'b');assert.match(reason(),/同专辑/);
  const history=History.create(state.playQueue);
  state.playQueue=Queue.normalizeSlots([{trackId:'b',playNext:true},...state.playQueue]);
  history.record(state.playQueue);
  const [inserted,missing,original]=state.playQueue;
  assert.notEqual(inserted.queueEntryId,original.queueEntryId);
  assert.equal(inserted.playNext,true);assert.equal(original.playNext,undefined);
  assert.match(reason(),/交叠 4 秒/);
  state.playQueue=history.step('undo');assert.match(reason(),/同专辑/);
  state.playQueue=Queue.normalizeSlots(JSON.parse(JSON.stringify(history.step('redo'))));
  assert.equal(state.playQueue[0].playNext,true);assert.match(reason(),/交叠 4 秒/);
  state.playQueue=Queue.reorder(state.playQueue,original.queueEntryId,inserted.queueEntryId).items;
  assert.equal(state.playQueue[0].queueEntryId,original.queueEntryId);assert.match(reason(),/同专辑/);
  state.playQueue=[missing];assert.match(reason(),/交叠 4 秒/);
  state.tracks.splice(1,1);assert.match(reason(),/同专辑/);
  state.playMode='shuffle';assert.match(reason(),/交叠 4 秒/);
  state.playMode='one';assert.match(reason(),/同曲/);
}
actualQueue();

function sleepSession(exit, running=false) {
  const gains=[3,1,2,0,2,3,2,5,2,3], state={sleep:{mode:'off',endAt:0},eqGains:[...gains],
    eqPreset:'custom',noiseMode:'solo',noiseVolume:47,noisePreset:'brook',noiseEnabled:running,tracks:[],current:-1};
  const noop=()=>{}, saved=new Map(), node={addEventListener:noop,querySelectorAll:()=>[],insertAdjacentHTML:noop,
    querySelector:()=>node,setAttribute:noop,classList:{toggle:noop,remove:noop}};
  const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
  const host=new EventTarget(),audio=Object.assign(new EventTarget(),{paused:true,pause(){this.paused=true;}});
  const document=Object.assign(new EventTarget(),{getElementById:()=>node,body:node,querySelectorAll:()=>[]});
  let starts=0,close,closes=0;
  host.ripple={windowAction:()=>{closes++;assert.equal(state.noiseEnabled,false);assert.equal(state.eqPreset,'custom');}};
  const runtime={window:host,state,document,localStorage:storage,toast:noop,AmbientCore:core,
    setTimeout:(fn,ms)=>{if(ms===550)close=fn;return 42;},clearTimeout:noop,setPlaybackIntent:noop,audio};
  runtime.Equalizer=require('../../../equalizer-core').create(state,storage,{finish:noop},noop);
  vm.createContext(runtime);
  for(const [file,id] of [['ambient-mixer','AmbientMixer'],['listening-timer','ListeningTimer'],['sleep-mode','SleepMode']]){
    vm.runInContext(read(file),runtime);runtime[id]=host[id];
  }
  const mixer=runtime.AmbientMixer,timer=runtime.ListeningTimer;
  runtime.setNoisePreset=mixer.preset;runtime.setNoiseMode=mixer.setMode;
  runtime.startNoise=()=>{starts++;state.noiseEnabled=true;};runtime.setSleepTimer=timer.set;
  state.noiseEnabled=false;
  mixer.apply({layers:[core.item('brook',81,40),{...core.item('bells',26,62),muted:true}],levels:{mix:23,solo:47}});
  state.noiseEnabled=running;
  const original=JSON.stringify(mixer.snapshot());
  storage.setItem('ripple-eq-preset','custom');storage.setItem('ripple-eq-gains',JSON.stringify(gains));
  const before=()=>JSON.stringify([...saved].filter(([k])=>k!=='ripple-sleep-timer'));
  const prefs=before();
  timer.set('count',{count:3});const previous=JSON.stringify(state.sleep);
  host.SleepMode.toggle();
  assert.equal(host.SleepMode.inspect().on,true);
  assert.equal(state.eqPreset,'sleep');assert.equal(state.noiseMode,'mix');
  assert.equal(state.sleep.mode,'time');assert.equal(state.noiseEnabled,true);
  assert.equal(before(),prefs,'night overrides have no persistent writes');
  assert.equal(storage.getItem('ripple-sleep-timer'),previous);
  if(exit==='automatic' || exit==='music') {
    if(exit==='music')state.sleep.scope='music';
    timer.finish();assert.equal(state.sleep.mode,'off');assert.equal(storage.getItem('ripple-sleep-timer'),null);
    if(exit==='music') {
      assert.equal(close,undefined);assert.equal(state.noiseEnabled,true);
      assert.equal(state.noisePreset,running?'brook':'rain');mixer.stop();
    } else {
      assert.equal(state.noiseEnabled,false);assert.equal(typeof close,'function');close();assert.equal(closes,1);
    }
  } else if(exit==='manual') {
    host.SleepMode.toggle();assert.equal(JSON.stringify(state.sleep),previous);
    assert.equal(state.noiseEnabled,running);
  } else {
    host.dispatchEvent(new Event('pagehide'));
    assert.equal(storage.getItem('ripple-sleep-timer'),previous);
    assert.equal(state.noiseEnabled,false);
  }
  assert.equal(JSON.stringify(mixer.snapshot()),original);
  assert.equal(state.eqPreset,'custom');assert.deepEqual([...state.eqGains],gains);
  assert.equal(before(),prefs);assert.equal(state.noiseMode,'solo');assert.equal(state.noiseVolume,47);
  assert.equal(host.SleepMode.inspect().on,false);assert.equal(starts,running?0:1,'no restart on timer expiry');
}
for(const running of [false,true]) for(const kind of ['manual','automatic','music','pagehide']) sleepSession(kind,running);
console.log('[PASS] Album queue order, manual play-next undo, transient sleep EQ, layered mixes and timer exits');

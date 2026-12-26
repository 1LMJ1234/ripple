'use strict';
const assert=require('node:assert/strict');
const {localDay,order}=require('../../../daily-picks');
const {create}=require('../../../scene-pulse');
const pass=s=>console.log('[PASS] '+s);
assert.equal(localDay(new Date(2026,11,9,23,55)),'2026-12-09');
const random=(t,salt)=>{let seed=2166136261;for(const a of t.id+'|'+salt)seed=Math.imul(seed^a.charCodeAt(0),16777619);return (seed>>>0)%10000/10000;};
const options={day:'2026-12-19',liked:new Set(['id35']),recent:['id3'],blocked:new Set(['id27']),offline:true,privateMode:false,penalty:()=>0,random};
const items=Array.from({length:1484},(_,i)=>({id:'id'+i,artist:'artist'+i%45,title:'song'+i}));
const a=order(items,options);
assert.equal(a.length,90);assert.equal(new Set(a.slice(0,10).map(t=>t.artist)).size,10);
assert.deepEqual(a,order(items,options));assert.notDeepEqual(a,order(items,{...options,day:'2026-12-20'}));
assert(!a.some(t=>t.id==='id27'));assert.equal(items[3].id,'id3');
pass('stable local day, 1484 songs, varied first nine and no source mutation');
const pool=[items[0],{...items[0],id:'copy',title:'ＳＯＮＧ０ '},{...items[2],source:'netease'},{...items[4],source:'qq',offlineAudio:true},
  {...items[5],source:'feeds'}, {...items[6],source:'radio',live:true},{...items[7],sourceUnavailable:true},{...items[8],source:'webdav'},items[27]];
assert.equal(order(pool,options).length,2);
assert.equal(order(pool,{...options,offline:false}).length,3);
assert.equal(order(pool,{...options,privateMode:true,penalty:()=>{throw Error('private feedback')}}).length,2);
pass('version deduplication, offline and unavailable sources, private listening');
const core=create(),features={generation:3,trackId:'p',playing:true,timeSeconds:1};
const wave=new Float32Array(2048),db=new Float32Array(1024);
const step=t=>{features.timeSeconds=t;return core.sample(db,wave,48000,features);};
wave.fill(.013);
for(const [hz,key] of [[70,'bass'],[550,'voice'],[7800,'air']]){
  core.reset();db.fill(-Infinity);db[Math.round(hz*2048/48000)]=-25;
  for(let j=0;j<72;j++)step(1+j/60);
  assert(core.value[key]>.22,key);
  assert(!('hit' in core.value||'wave' in core.value||'waveStrength' in core.value));
  assert(['air','bass','voice'].every(k=>k===key||core.value[k]<.001));
}
pass('independent tonal responses with no pulse or wave event');
db.fill(-90);wave.fill(.003);core.reset();
for(let j=0;j<120;j++)step(j/60);
const start=core.value.swell;
db.fill(-41);wave.fill(.22);
const first=step(2).voice;
assert(first>0&&first<.035,'no direct flash on a level step');
let last=first;
for(let j=1;j<=90;j++){
  const current=step(2+j/60).voice;
  assert(Math.abs(current-last)<.06);last=current;
}
assert(last>.65&&core.value.swell>start+.28);
assert.equal(step(.1).voice<.035,true);
assert(step(7).swell<.04);
features.playing=false;assert.equal(step(7.1).swell,0);
assert(!core.value.bands.some(Boolean));
pass('smooth local materials rise with sustained energy and reset on discontinuities');
features.playing=true;
const run=fps=>{
  core.reset();
  for(let i=0;i<=fps*3;i++){
    const note=i>=fps&&i<fps*2;
    db.fill(note?-42:-90);wave.fill(note?.16:0);step(i/fps);
  }
  return [core.value.voice,core.value.swell];
};
const slow=run(24),fast=run(120);
assert(slow.every((x,i)=>Math.abs(x-fast[i])<.025));
pass('envelopes follow media time across frame rates');

// Stress the path with a 24 dB level change at 120 BPM. With equal spectral
// balance, motion should settle to a constant speed instead of pumping.
function exercise(mode,createScore=create){
  const score=createScore(),trace=[];
  const samples=new Float32Array(2048),bins=new Float32Array(1024);
  for(let i=0;i<900;i++){
    const accent=i%30<6;
    bins.fill(-Infinity);
    const loud=mode==='gain'&&accent;
    samples.fill(loud?.16:.010095);
    if(mode==='kick'){
      bins[3]=accent?-16:-58;bins[24]=-36;bins[322]=-43;
    }else if(mode==='switch'){
      bins[i<450?3:322]=-41;
    }else{
      const d=loud?24:0;
      bins[3]=-48+d;bins[24]=-55+d;bins[322]=-65+d;
    }
    const s=score.sample(bins,samples,48000,{trackId:'x',generation:1,playing:true,timeSeconds:i/60,onset:accent?1:0});
    trace.push([s.bass,s.voice,s.air,s.energy,s.swell]);
  }
  return trace;
}
const width=trace=>trace[0].map((_,i)=>Math.max(...trace.map(row=>row[i]))-Math.min(...trace.map(row=>row[i])));
const gain=width(exercise('gain').slice(660));
const kick=width(exercise('kick').slice(660));
const change=exercise('switch');

assert(gain.every(x=>x<.001),'same timbre at 120 BPM never modulates all material axes');
assert(kick.every(x=>x<.025),'repeated kick remains below 2.5 percent travel on each axis');
assert(change[449][0]>.6&&change[449][2]<.01&&change.at(-1)[2]>.6&&change.at(-1)[0]<.01);
pass('24 dB common gain rejected while sustained changes in register redirect the scene');
// Keep the midrange fixed while the low and high parts exchange levels.
// The gain accents continue through the change in instrumentation.
for(const fps of [24,60,120]){
  const score=create();
  const read=(i,playing=true)=>score.sample(db,wave,48000,{...features,playing,timeSeconds:i/fps}).groove;
  for(let i=0;i<=1.5*fps;i++){
    const swap=i>fps,d=i%(fps/2)<fps/8?24:0;
    wave.fill(.01*10**(d/20));
    db.fill(-83+d);
    db.fill((swap?-77:-47)+d,1,9);
    db.fill(-38+d,9,107);
    db.fill((swap?-47:-77)+d,107,683);
    const {low,mid,high}=read(i);
    assert(Math.abs(mid)<1e-5,'fixed register stays still');
    if(!swap)assert(Math.max(Math.abs(low),Math.abs(high))<1e-5,'common gain produces no groove');
    if(i===fps+1)assert(Math.max(Math.abs(low),Math.abs(high))<.05,'no first-frame jump');
  }
  const {low,high}=score.value.groove;
  assert(low<-.65&&high>.85,'opposing changes reach separate layers within half a second');
  assert.deepEqual(read(1.5*fps,false),{low:0,mid:0,high:0});
  assert.deepEqual(read(1.5*fps+1),{low:0,mid:0,high:0});
}
pass('groove rejects common gain, follows timbre smoothly and resets on pause at 24 to 120 fps');
// Within one register the average and maximum remain identical, but a
// moving partial must change the material pose and the corresponding ridge.
for(const fps of [24,60,120]){
  const score=create(),signal=new Float32Array(2048).fill(.04);
  const swap=(t,reverse)=>{
    const spectrum=new Float32Array(1024).fill(-74);
    spectrum[3]=-28;spectrum[150]=-28;
    spectrum[reverse?72:12]=-31;
    return score.sample(spectrum,signal,48000,{playing:true,trackId:'sweep',generation:2,timeSeconds:t});
  };
  for(let i=0;i<=fps;i++)swap(i/fps,false);
  for(let i=1;i<=fps/2;i++)swap(1+i/fps,true);
  const {groove:g,relief:r}=score.value;
  assert(g.mid>.42&&Math.abs(g.low)<.001&&Math.abs(g.high)<.001,'an ascending voice bends one register');
  assert(r[3]<-.45&&r[7]>.45,'opposing contours in adjacent parts of the terrain');
  assert.equal(swap(10,true).groove.mid,0,'seek clears the previous motion');
}
pass('equal-level changes within a register move its contours without lifting other layers');
const vm=require('node:vm'),fs=require('node:fs');
const loadBrowser=name=>{const scope={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../../../'+name),'utf8'),scope);return scope.window;};
const reg=require('../../../scene-registry').build(loadBrowser('scene-catalog').ExpansionCatalog.items);
assert.equal(reg.length,38);
assert.equal(new Set(reg.map(x=>x.musicDetail)).size,reg.length);
assert(reg.every(x=>x.musicDetail?.length>12));
pass('each immersive scene explains a different musical movement');
const api=loadBrowser('scene-pulse').ScenePulse;
const analyser={frequencyBinCount:1024,fftSize:2048,
  getFloatFrequencyData(a){a.fill(-Infinity);a[3]=-28;},
  getFloatTimeDomainData(a){a.fill(.012);}
};
for(let j=0;j<120;j++)api.update(analyser,48000,{...features,timeSeconds:j/60},true,1,.68);
assert(api.axis('bass')>.5&&api.column(1/11)>.6&&api.column(1)===0);
api.update(analyser,48000,features,true,0,.68);
assert.equal(api.axis('bass'),0);
for(let i=0;i<64;i++)assert.equal(api.column(i/63),0);
pass('all sixty-four columns and Canvas axes release together on opt-out');

function sequence(fps,mode){
  const score=create(),trace=[];
  for(let j=0;j<25*fps;j++){
    const t=j/fps,strong=t>=6&&t<19;
    wave.fill(mode==='beat'?(t%.5<.10?.16:.01):mode==='level'&&strong?.08:.01);
    db.fill(mode==='colour'&&!strong?-110:-50);db[8]=-50;
    if(mode==='beat'&&t>11&&t<11.14)wave.fill(.35);
    trace.push(score.sample(db,wave,48000,{...features,timeSeconds:t}).crest);
  }
  return trace;
}
for(const fps of [15,24,60,120]){
  const trace=sequence(fps,'level');
  assert.equal(Math.max(...trace.slice(0,6*fps)),0);
  assert(Math.min(...trace.slice(9*fps,19*fps))>.99);
  assert(trace.slice(1,19*fps).every((v,i)=>v>=trace[i]));
  assert(trace.slice(19*fps).every((v,i)=>v<=trace[i+19*fps-1]));
  assert.equal(trace.at(-1),0);
  assert.equal(Math.max(...sequence(fps,'beat')),0);
}
pass('a held chorus opens and releases once at 15 to 120 fps while beats and a transient leave it shut');
assert(Math.min(...sequence(60,'colour').slice(600,1100))>.99);
pass('a fuller arrangement opens the scene at constant RMS');
{
  const {refrains}=require('../../../scene-pulse');
  const lines=['想回家。','快回家','过桥去','等一等','想回家','快回家！'].map((text,i)=>({t:i*4,text}));
  assert.deepEqual(refrains(lines.slice(0,-1)),[]);
  assert.deepEqual(refrains(lines),[[0,8],[16,24]]);
  assert.deepEqual(refrains(lines.map(({t,text})=>({t:t/3,text}))),[]);
}
pass('only spaced pairs of timed lyric lines mark returning sections');
{
  const score=create();
  wave.fill(.015);db.fill(-46);
  const play=(t,refrain)=>score.sample(db,wave,48000,{...features,timeSeconds:t,refrain}).crest;
  for(let i=0;i<30*60;i++){
    const value=play(52+i/60,i<7*60);
    if(i===5*60)assert(value>.8);
    if(i>=12*60)assert.equal(value,0);
  }
}
pass('starting directly inside a refrain returns to the verse even at constant loudness');
{
  const source={...analyser,getFloatTimeDomainData(buffer){buffer.fill(.08);}};
  const update=(t,overrides={},strength=1)=>api.update(source,48000,{...features,timeSeconds:t,...overrides},true,strength,.68);
  const pause={playing:false,holdScene:true};
  for(let i=0;i<300;i++)update(i/60,{refrain:true});
  const open=api.material().crest;
  assert(open>.8);
  update(5,pause);assert.equal(api.material().crest,open);
  update(5);assert.equal(api.material().crest,open);
  update(5,{...pause,generation:42});assert.equal(api.material().crest,0);
  for(let i=0;i<300;i++)update(i/60,{refrain:true});
  update(22);assert.equal(api.material().crest,0);
  for(let i=0;i<300;i++)update(i/60,{refrain:true});
  update(5,pause,0);assert.equal(api.material().crest,0);
}
pass('pause holds the same composition while seek, replacement and opt-out clear it');

// Two returns at the same level must leave different objects on screen.
for(const fps of [15,24,60,120]){
  const score=create();
  const sample=(t,generation=5)=>{
    const open=t>=6&&t<16||t>=24&&t<35;
    wave.fill(.018);db.fill(open?-45:-108);db[6]=-45;
    const s=score.sample(db,wave,48000,{playing:true,trackId:'two',generation,timeSeconds:t});
    return {...s.story,crest:s.crest};
  };
  const trace=Array.from({length:fps*37},(_,j)=>sample(j/fps));
  const at=t=>trace[t*fps];
  assert.equal(at(5).travel,0);
  assert(at(14).travel>.98&&at(14).encore===0&&at(14).crest>.8);
  assert(at(21).travel===1&&at(21).wake>.12&&at(21).crest===0);
  assert(at(34).travel===1&&at(34).encore>.98&&at(34).crest>.8);
  assert(trace.every((v,j)=>!j||v.travel>=trace[j-1].travel&&v.encore>=trace[j-1].encore));
  const restored=sample(14);
  assert(restored.travel>.98&&restored.encore===0&&restored.crest>.8);
  assert(sample(34).encore>.98);
  assert.equal(sample(.1).encore,0);
  assert.equal(sample(14,6).travel,0);
}
pass('two complete passages leave distinct objects and revisiting a heard time restores both position and light');
{
  let gain=.01;
  const src={...analyser,getFloatTimeDomainData(buffer){buffer.fill(gain);}};
  const draw=(t,flags={},strength=.5)=>api.update(src,48000,{...features,timeSeconds:t,...flags},true,strength,.68);
  for(let i=0;i<=16*60;i++){gain=i>=6*60?.08:.01;draw(i/60);}
  assert.equal(api.material().story.travel,1);
  const previous={...api.material().story};
  draw(16,{playing:false,holdScene:true});
  assert.deepEqual({...api.material().story},previous);
  api.update(src,48000,{...features,playing:false,seeking:true},false,.5,.68);
  draw(15);
  assert.equal(api.material().story.travel,1);
  draw(15.1,{},0);
  assert(Object.values(api.material().story).every(v=>v===0));
}
pass('a gentle setting still completes the crossing, a pause holds it and zero strength clears every path');
{
  const signal=create();
  for(let i=0;i<1440;i++){
    const loud=i%30<6;
    wave.fill(loud?.16:.01);db.fill(loud?-21:-45);
    const {story}=signal.sample(db,wave,48000,{...features,timeSeconds:i/60});
    assert.equal(story.travel+story.encore+story.wake,0);
  }
}
pass('no automatic departure or trail from a constant 120 BPM level pattern');

{
  const motion=require('../../../lyric-choreography');
  const line={t:1,text:'江上',words:[
    {text:'江',startTime:1,endTime:1.25},{text:'上',startTime:1.7,endTime:2.1}
  ]};
  const p=motion.plan(line,{t:4}),silent={low:0,mid:0,high:0,crest:0};
  const music={low:.7,mid:-.4,high:.25,crest:.9};
  assert(p.timed);
  assert.deepEqual([.75,1.125,1.26,1.69,2.2,1.125].map(t=>motion.phase(p,t)),[0,.5,1,1,2,.5]);
  const poses=new Set();
  for(const id of Object.keys(motion.names)){
    const sample=(score,still=false)=>motion.pose(motion.at(id,p,1.85,score,still),1);
    const a=sample(music);
    poses.add(JSON.stringify(a));
    assert.notDeepEqual(a,sample(silent));
    assert.deepEqual(a,sample(music));
    assert.deepEqual(sample(music,true),sample(silent,true));
    for(const q of [p,motion.plan(line,{t:1}),motion.plan({t:5,text:'A 梦 👩‍🎤 مرحبا'}),motion.plan({t:2,text:'雨'.repeat(150)})]){
      for(const t of [q.left,q.left+.08,q.left+.75,q.left+q.duration]){
        const f=motion.at(id,q,t,music,false);
        q.items.forEach((_,i)=>assert(Object.values(motion.pose(f,i)).every(Number.isFinite)));
      }
    }
  }
  assert.equal(poses.size,6);
  const call=text=>motion.motif(motion.plan({text,t:5},{t:9}));
  assert.equal(call('沿着星光走').name,'star');
  assert.equal(call('聽雨').name,'rain');
  assert.equal(call('我愛你').name,'heart');
  assert.equal(call('Goodnight moon').name,'sleep');
  assert.equal(call('brainstorm'),null);
  assert.equal(motion.motif(motion.plan({t:4,text:'夜空的星',words:[
    {text:'夜空的',startTime:4,endTime:6},{text:'星',startTime:6,endTime:7}
  ]},{t:8})).left,6);
}
pass('six media-driven lyric poses respect word gaps, seeks, mixed scripts and reduced motion');

{
  const detector=create(),signal=new Float32Array(1024),pcm=new Float32Array(2048).fill(.08);
  const read=(t,low,bed,id='beat')=>{
    signal.fill(bed);for(let i=1;i<=5;i++)signal[i]=low;
    return Array.from(detector.sample(signal,pcm,48000,{trackId:id,generation:4,timeSeconds:t,playing:true}).gravity);
  };
  assert.deepEqual(read(1,-57,-52),[0,0,0,0]);
  assert.equal(read(1.025,-48,-43)[1],0,'broadband gain step');
  for(let i=1;i<30;i++)read(1.025+i/60,-48,-43);
  const hit=read(1.55,-17,-43);assert(hit[1]>.5&&hit[0]===0);
  assert.deepEqual(read(1.55,-17,-43),hit,'same media time holds strain');
  let a;for(let i=1;i<=27;i++)a=read(1.55+i/60,-17,-43);
  assert(a[0]>.44&&a[3]===0,'long bass cannot retrigger');
  for(let i=1;i<=18;i++)read(2+i/60,-49,-43);
  a=read(2.33,-23,-43);assert(a[1]>.5&&a[3]>.5&&a[2]>.7);
  assert.deepEqual(read(6,-17,-43),[0,0,0,0],'seek clears waves');
  assert.deepEqual(read(6.02,-12,-52,'replacement'),[0,0,0,0],'track change clears waves');
  pass('gravity uses media time, ignores common gain, holds long notes and clears on discontinuities');
}

{
  const motion=require('../../../lyric-choreography');
  const {refrainEnvelope}=require('../../../scene-pulse');
  const p=motion.plan({t:5,text:'江上月',words:[
    {text:'江',startTime:5,endTime:5.3},
    {text:'上',startTime:5.62,endTime:7.2},
    {text:'月',startTime:7.2,endTime:7.61}
  ]},{t:8});
  assert.equal(motion.voicing(p,5.4),0);
  assert.equal(motion.voicing(p,7.72),0);
  assert(motion.voicing(p,6.9)>.6&&motion.voicing(p,5.16)>.85);
  assert.deepEqual(p.events.map(x=>x.i),[0,1,2]);
  assert.equal(p.events[1].hold,1);
  assert(motion.plan({t:0,text:'A , 星'},{t:4}).events.every(e=>e.i!==1));
  assert.equal(motion.plan({t:5,text:'快速'},{t:5.16}).events.length,0);
  pass('illustrated syllables respect breaths and rests and fast lines suppress releases');
  const parts=[[6,10],[20,24]];
  assert.deepEqual([1,4,7,9,12,17,21,27].map(t=>refrainEnvelope(parts,t)),[0,0,1,1,0,0,1,0]);
  const near=refrainEnvelope(parts,5.68);
  assert(near>0&&near<1);
  assert.equal(motion.passage({}),0);
  assert(motion.passage({reprise:1})<.7);
  const lifted=motion.passage({crest:.84,story:{lead:1,wake:.32}});
  assert(lifted>.84&&lifted<=1);
  for(let n=0;n<100;n++){
    const a=motion.passage({crest:n/100}),b=motion.passage({crest:(n+1)/100});
    assert(a<=b&&b-a<.02);
  }
  for(const id of ['hanabi','pixelport','giltwood']){
    const opts={low:.2,mid:.13,high:-.2,crest:.84,lift:lifted};
    const a=motion.at(id,p,6.12,opts,false),b=motion.at(id,p,6.12,{...opts,lift:0},false);
    assert.equal(a.front,b.front);assert.equal(a.cursor,b.cursor);
    assert.notDeepEqual(motion.pose(a,1),motion.pose(b,1));
    assert.equal(motion.at(id,p,6.12,opts,true).voice,0);
  }
  pass('phrase lift anticipates the refrain, rolls out smoothly and never retimes the lyric');
}

// Drive the real six-stage handoff. Isolate the departing particles by
// leaving the next line empty, then compare their drawing commands.
{
  const choreography=require('../../../lyric-choreography');
  const script=new vm.Script(fs.readFileSync(require.resolve('../../../lyric-scenes'),'utf8'));
  const lines=[{t:0,text:'灯',words:[{text:'灯',startTime:1.44,endTime:1.99}]},{t:2,text:''}];
  function stage(id){
    const calls=[];
    const ctx=new Proxy({createRadialGradient:()=>({addColorStop(){}})},{
      get:(target,name)=>target[name]||((...args)=>calls.push([name,...args]))
    });
    const node=()=>({style:{setProperty(){}},dataset:{},setAttribute(){},removeAttribute(){},
      toggleAttribute(){},replaceChildren(){},append(){},clientWidth:800,clientHeight:500,offsetHeight:40,
      scrollWidth:80,getBoundingClientRect:()=>({left:0,top:0,width:800,height:500})});
    const canvas={getContext:()=>ctx};
    const caption={...node(),children:[node(),node(),node(),node()]};
    const safe={...node(),firstChild:caption};
    const group={...node(),firstChild:canvas,lastChild:safe};
    const document={body:{classList:{contains:()=>true}},createElement:tag=>tag==='div'?group:tag==='canvas'?canvas:node()};
    const window={LyricChoreography:choreography,addEventListener(){}};
    window[id[0].toUpperCase()+id.slice(1)+'Art']={draw(){},framing:(w,h,lift)=>({x:w/2,y:h/2,scale:1+lift})};
    script.runInNewContext({window,document,clearTimeout,performance,devicePixelRatio:1,
      getComputedStyle:()=>({}),matchMedia:()=>({matches:true}),StageCatalog:{find:()=>({label:id})}});
    return (time,crest,overrides={})=>{
      calls.length=0;
      const cue={lines,track:{id:'fixture'},index:time<2?0:1,section:'singing',time,revision:1,seek:0,...overrides};
      window.LyricScenes.frame({prepend(){}},id,cue,{scale:1,score:{crest,groove:{low:0,mid:0,high:0}}});
      return {seeds:window.LyricScenes.inspect().frame.seeds||0,calls:calls.slice()};
    };
  }
  for(const id of Object.keys(choreography.names)){
    const draw=stage(id);
    assert(draw(1.94,.4).seeds>0,id+' active syllable');
    const tail=draw(2.01,0);
    assert(tail.seeds>0,id+' carries the last syllable');
    const swell=stage(id);
    swell(1.94,.4);
    assert.deepEqual(swell(2.01,1),tail,id+' outgoing path ignores the new chorus');
    assert.equal(draw(2.01,0,{seeking:true}).seeds,0,id+' seek at the same time');
    assert.equal(swell(2.02,1,{seek:1}).seeds,0,id+' seek between two renders');
    const early=stage(id);
    early(1.71,.4);
    assert.equal(early(2.01,1).seeds,0,id+' no late release from a missed syllable');
    const rest=stage(id);
    rest(1.94,.4);
    assert(rest(1.99,.4,{section:'interlude'}).seeds>0,id+' a rest can start on the same line');
    const split=[{t:0,text:'حبيبي',words:[
      {text:'حبي',startTime:0,endTime:.15},{text:'بي',startTime:1.2,endTime:1.5}
    ]},{t:2,text:''}];
    assert.equal(stage(id)(.85,.8,{lines:split}).seeds,0,id+' no particle launch in a joined word’s silent interval');
  }
  const rapid=[{t:0,text:'一二三四五六七八'},{t:1.2,text:''}];
  const sparks=stage('hanabi');
  assert.equal(sparks(1.05,.8,{lines:rapid}).seeds,3);
  assert.equal(sparks(1.16,.8,{lines:rapid}).seeds,4,'the short phrase keeps its last firework');
  pass('six lyric stages preserve emitted paths across a new chorus and discard them on either kind of seek');
}

{
  const signal=new Float32Array(1024),pcm=new Float32Array(2048).fill(.08);
  const detector=create();
  const stroke=(t,bass,trackId='train')=>{
    signal.fill(-43);signal.fill(bass,1,6);
    return detector.sample(signal,pcm,48000,{trackId,generation:8,timeSeconds:t,playing:true});
  };
  let kicks=0;
  const times=[];
  for(let i=0;i<720;i++){
    const t=i/60;
    const {well,gravity}=stroke(t,i%20>=4&&i%20<9?-16:-45);
    if(gravity[1]&&gravity[0]===0)kicks++;
    if(well[1]&&well[0]===0)times.push(t);
  }
  assert(kicks>=30&&times.length>=4&&times.length<=6);
  assert(times.every((t,i)=>!i||t-times[i-1]>=2.2));
  assert.deepEqual(Array.from(stroke(19,-18).well),[0,0]);
  for(let i=1;i<=300;i++){
    assert.equal(stroke(19+i/60,i%20<5?-39:-44).well[1],0,'soft kicks stay in the local material');
  }
  for(let i=1;i<=22;i++)stroke(24+i/60,-44);
  assert(stroke(24.4,-14).well[1]>.5);
  assert.deepEqual(Array.from(stroke(24.41,-13,'next').well),[0,0]);
  pass('one lens crossing per accent group with a quiet tail ('+times.length+' waves, '+kicks+' bass hits in 12s)');
}
{
  const verse=require('../../../scene-verse-score');
  const lyrics=require('../../../lyric-choreography');
  const line=lyrics.plan({t:4,text:'夜色与我',words:[
    {text:'夜色',startTime:4,endTime:5},{text:'与我',startTime:5.5,endTime:7}
  ]},{t:8});
  const poses=new Set(),particles=new Set();
  for(const [id,profile] of Object.entries(verse.profiles)){
    particles.add(profile[1]);
    const song={groove:{low:.32,mid:.17,high:.48},crest:.93,story:{lead:.96,travel:.85,encore:.74,wake:.12}};
    const run=(time,m,still=false)=>{
      const sample=verse.score(id,line,time,m,still);
      return Array.from({length:sample.count},(_,i)=>Object.values(verse.pose(id,sample,i))).flat();
    };
    const a=run(4.38,song);
    assert(a.length&&a.every(Number.isFinite),id);
    poses.add(JSON.stringify(a));
    assert.notDeepEqual(a,run(4.38,{groove:song.groove}),id+' passage');
    assert(run(4.38,song,true).every(x=>x===0),id+' reduced');
    assert.deepEqual(run(4.38,song),a,id+' replay');
    assert.equal(verse.score(id,line,5.28,song).voice,0,id+' silent gap');
  }
  assert.deepEqual(reg.map(i=>i.id).sort(),Object.keys(verse.profiles).sort());
  assert.equal(poses.size,38);assert.equal(particles.size,38);
  pass('thirty-eight field scores have distinct poses and particles, deterministic seeks, held gaps and motion reduction');
}

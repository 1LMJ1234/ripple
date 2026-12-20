'use strict';
const assert=require('node:assert/strict'),P=require('../../../pv-stage');
const lines=[{t:0,text:'让每一道光，穿过回声'},{t:2,text:'听见你心中的星海'},{t:4,text:'把夜晚写成会发光的诗'},{t:4.15,text:'快速短句'},{t:4.15,text:'重复时间'},{t:6,text:'Color the silence'}];
const cache=new Map(),get=i=>{if(!cache.has(i))cache.set(i,P.compose(lines[i],lines[i+1],i));return cache.get(i);};
assert(get(0).glyphs.some(g=>g.hero)&&get(0).glyphs.some(g=>!g.hero));assert.equal(get(1).vertical,true);assert.notEqual(get(0).glyphs[0].size,get(0).glyphs.find(g=>g.hero).size);
for(const pace of [.35,.65,1.1])for(const strength of [.65,1.3])for(const t of [0,2,4,4.15,6]){
  const a=P.camera(lines,t-1e-7,get,false,pace,strength),b=P.camera(lines,t+1e-7,get,false,pace,strength);
  assert(Math.hypot(a.x-b.x,a.y-b.y)<.1,'Camera remains continuous at '+t);assert(Math.abs(a.scale-b.scale)<.01);assert.deepEqual(b,P.camera(lines,t+1e-7,get,false,pace,strength));
}
for(const c of cache.values())for(const g of c.glyphs){assert([g.x,g.y,g.size,g.start,g.angle].every(Number.isFinite));assert(g.size>=70&&g.size<=180);}
const unicode=P.compose({t:0,text:'星👩‍🚀海é'},null,1);assert.deepEqual(unicode.glyphs.map(g=>g.text),['星','👩‍🚀','海','é']);
const timed=P.compose({t:0,text:'light comes',words:[{text:'light ',startTime:1,endTime:2},{text:'comes',startTime:3,endTime:5}]},null);assert(timed.timed);assert.equal(timed.glyphs[0].start,1);assert.equal(timed.glyphs[6].start,3);assert.equal(P.state(timed.glyphs[0],.9,'words',false,true).sync,0);
assert.equal(P.compose({t:0,text:'word',words:[{text:'wrong',startTime:0,endTime:2}]},null).timed,false);
const long=P.compose({t:0,text:'长'.repeat(5000)},null);assert.equal(long.glyphs.length,160);assert(long.truncated);
const g=get(0).glyphs[0];assert.equal(P.state(g,-2).alpha,0);assert.equal(P.state(g,10).alpha,1);assert.equal(P.state(g,10).glow,0);assert.equal(P.state(g,.1,'normal').alpha,1);assert.equal(P.state(g,.1,'highlight',true).glow,0);
assert.deepEqual(P.camera(lines,2.5,get,true),P.camera(lines,3.5,get,true));
console.log('[PASS] PV glyph hierarchy, horizontal/vertical composition, Unicode, real-word clocks, deterministic continuous camera, duplicate/rapid lyrics, quiet mode and long-text bounds');

for(const variant of ['script','floating','scatter','flow']){
 const get=i=>P.compose(lines[i],lines[i+1],i,variant);
 assert.equal(get(1).variant,variant);
 for(const t of [2,4,4.15,6]){
  const a=P.camera(lines,t-1e-7,get),b=P.camera(lines,t+1e-7,get);
  assert(Math.hypot(a.x-b.x,a.y-b.y)<.1,variant+' continuous boundary');
 }
 assert.deepEqual(P.camera(lines,2.4,get,true),P.camera(lines,3.3,get,true));
 assert(get(0).glyphs.every(g=>[g.x,g.y,g.size,g.start].every(Number.isFinite)));
}
assert(P.compose(lines[1],lines[2],1,'floating').cy<P.compose(lines[1],lines[2],1,'script').cy);
assert(P.compose(lines[0],lines[1],0,'scatter').glyphs.some(g=>Math.abs(g.y)>150));
console.log('[PASS] Four reference-derived PV styles have distinct geometry, bounded glyphs and continuous media-time camera paths');

const enter=get(0).glyphs[1];
assert(P.state(enter,enter.start+.08,'characters').blur>0);
assert(P.state(enter,enter.start+.08,'mist').blur>P.state(enter,enter.start+.08,'characters').blur);
assert(P.state(enter,enter.start+.08,'rise').y>0);
assert.equal(P.state(enter,enter.start+1,'mist').blur,0);
assert.equal(P.state(enter,enter.start+1,'rise').y,0);
assert.equal(P.state(enter,enter.start+.08,'normal').alpha,1);
const fading=get(0).glyphs.map(g=>P.state(g,.15,'fade').alpha);
assert(fading.every(a=>a===fading[0]),'Whole-line fade shares one clock');
assert.equal(P.state(enter,enter.start+.08,'characters',true).blur,0);
console.log('[PASS] PV supports clear character entry, mist, rise, whole-line fade and reduced-motion overrides');

for(const variant of ['script','floating','scatter','flow']){
 const c=P.compose(lines[0],lines[1],0,variant),h=1e-5;
 for(const n of c.focus.slice(1,-1)){
  const a=P.lineFocus(c,n.t-h),b=P.lineFocus(c,n.t),d=P.lineFocus(c,n.t+h);
  const left=[(b.x-a.x)/h,(b.y-a.y)/h],right=[(d.x-b.x)/h,(d.y-b.y)/h];
  assert(Math.hypot(left[0]-right[0],left[1]-right[1])<.8,variant+' continuous glyph velocity');
  if(variant==='script')assert(Math.hypot(...left)>30,'Tracking no longer stops at every character');
 }
 for(const t of [2,4,4.15,6]){
  const get=i=>P.compose(lines[i],lines[i+1],i,variant);
  const a=P.camera(lines,t-h,get),b=P.camera(lines,t+h,get);
  for(let i=0;i<lines.length;i++)for(const k of ['active','before','after'])assert(Math.abs(P.presence(i,a)[k]-P.presence(i,b)[k])<.002,'Neighbour opacity stays continuous');
 }
}
const same=P.compose({t:0,text:'星光',words:[{text:'星光',startTime:1,endTime:1}]},null);
assert.equal(same.focus.length,1);assert(Number.isFinite(P.lineFocus(same,1).x));
console.log('[PASS] Monotone C1 glyph tracking, merged simultaneous word focus and continuous neighbour opacity across lyric boundaries');

const stanzaLine={t:0,text:'晚风吹过旧街道，灯影落在归途 It’s time to go'};
const stanza=P.compose(stanzaLine,{t:5},0,'stanzas','phrase');
assert(stanza.guides.length>1&&stanza.guides.length<=3);
assert(stanza.glyphs.some(g=>g.hero)&&stanza.glyphs.some(g=>!g.hero));
assert(stanza.glyphs.every(g=>Math.abs(g.x)+g.advance/2<700));
assert(stanza.glyphs.some(g=>g.text==='It’s'));
assert.equal(stanza.glyphs.map(g=>g.text).join(''),stanzaLine.text);
const renderMotes=(time,detail=1)=>{
 const motes=[];P.phraseParticles(stanza.bursts,time,detail,.5,(...mote)=>motes.push(mote));return motes;
};
assert.equal(renderMotes(-.2).length,0);
assert.equal(renderMotes(7).length,0);
assert.equal(renderMotes(.25,0).length,0);
assert(renderMotes(.25).length>0&&renderMotes(.25).length<135);
assert.deepEqual(renderMotes(.25),renderMotes(.25));
assert.equal(P.phraseParticles(stanza.bursts,.25,1,.5,()=>assert.fail(),.25),0,'No old stanza sparks after a seek');
console.log('[PASS] Lyric group wrapping, size hierarchy and deterministic light particles on the media clock');

const safe={width:840,height:540,measure:(text,size)=>({
  x:size*(/^[\x00-\x7f]+$/.test(text)?text.length*.33:.49),y:size*.47,advance:size*.6
})};
const dense=[
  {t:0,text:'雨水越过路口，我们循着路灯的方向向前走，直到云层透出黎明'},
  {t:2,text:'灯影漫过归途，旧站台终于听见风声'},
  {t:2.14,text:'I remember the words we wrote together beside a rain-streaked window'},
  {t:2.28,text:'سنبقى هنا حتى يطلع الفجر'}
];
for(const variant of ['stanzas','script','floating','scatter','flow']){
  const layouts=dense.map((line,i)=>P.compose(line,dense[i+1],i,variant,'phrase',safe));
  for(const [index,c] of layouts.entries()){
    assert.equal(c.glyphs.map(g=>g.text).join(''),dense[index].text);
    assert(c.rowCount>=1);
    const ink=c.glyphs.filter(g=>!g.space);
    for(const [i,a] of ink.entries())for(const b of ink.slice(i+1)){
      const xOverlap=Math.abs(a.x-b.x)<a.rx+b.rx-.01;
      const yOverlap=Math.abs(a.y-b.y)<a.ry+b.ry+17;
      assert(!(xOverlap&&yOverlap),variant+' glyph reach collision on line '+index);
    }
  }
  const get=i=>layouts[i];
  assert(layouts[0].rowCount>1);
  const area={x:128,y:72,width:560,height:224};
  for(const t of [1,1.99,2,2.02,2.139,2.141,2.27,2.29,4]){
    const pose=P.camera(dense,t,get,false,.65,1.3),shots=P.safeShots(pose,get,area,1.4);
    assert(shots.length>=1&&shots.length<=2);
    for(const shot of shots){
      assert(shot.x-shot.width/2>=area.x-.001&&shot.x+shot.width/2<=area.x+area.width+.001);
      assert(shot.y-shot.height/2>=area.y-.001&&shot.y+shot.height/2<=area.y+area.height+.001);
    }
    if(shots.length===2)assert(shots[0].y+shots[0].height/2<shots[1].y-shots[1].height/2);
  }
}
const rtl=P.compose(dense[3],null,3,'script','fade',safe);
assert(rtl.glyphs.some(g=>g.text==='سنبقى'&&g.joined));
assert(rtl.glyphs.filter(g=>!g.space)[0].x>rtl.glyphs.filter(g=>!g.space)[1].x);
console.log('[PASS] All PV variants pack enlarged and rotated glyphs, fit compact viewports and keep rapid transitions in separate bands');

const longNote={t:0,text:'Stay until morning',words:[
  {text:'Stay ',startTime:0,endTime:1.5},
  {text:'until ',startTime:1.5,endTime:2},
  {text:'morning',startTime:2.2,endTime:3}
]};
const scored=P.compose(longNote,{t:5},0,'script','words',safe);
const sung=scored.glyphs.find(g=>g.text==='Stay');
assert.equal(scored.glyphs.map(g=>g.text).join(''),longNote.text);
assert(scored.glyphs.some(g=>g.text==='morning'&&g.hero));
assert.equal(P.state(sung,.75,'words',true).sync,.5,'Reduced motion still sweeps a genuine word');
assert.equal(P.state(sung,.75,'words',false).scale,1,'A held note keeps its shape');
const untimed=P.compose({t:0,text:longNote.text},{t:5},0,'script','words',safe);
assert(untimed.glyphs.every(g=>P.state(g,.02,'words').alpha===1&&P.state(g,.02,'words').sync===null));
const stacked=P.compose(longNote,{t:5},0,'stanzas','words',safe);
assert.equal(P.state(stacked.glyphs.find(g=>g.text==='Stay'),.75,'words',false).sync,.5);
const echo=P.compose({t:0,text:'I love you (I love you)'},{t:5},0,'stanzas','words',safe);
const response=echo.glyphs.filter(g=>g.secondary);
assert.equal(response.map(g=>g.text).join(''),'(I love you)');
assert(echo.glyphs.some(g=>g.hero)&&response.every(g=>!g.hero),'A parenthetical echo sits below the main phrase');

const nextLine={t:5,text:'第二句'};
const adjacent=[{t:0,text:'上一句'},nextLine,{t:5.15,text:'短句'},{t:8,text:'又回来了'}];
assert.deepEqual(P.focusFrames(adjacent,5.01).map(frame=>frame.index),[1],'Quick lines settle immediately');
const handoff=P.focusFrames([{t:0,text:'旧句'},nextLine,{t:7,text:'后来'}],5.027);
assert(handoff[0].index===0&&handoff[1].index===1&&handoff[0].alpha<handoff[1].alpha);
assert.deepEqual(P.focusFrames(adjacent,8.025,.65,0),[{index:3,alpha:1,y:0,scale:1}]);
assert.deepEqual(P.focusFrames([longNote,nextLine],5.02).map(frame=>frame.index),[1],'A silent gap clears the earlier line');

const phrasing=[{t:0,text:'Paper holds the dusk'}, {t:2,text:'Light returns'}, {t:5,text:'The room is still'}];
const overlapEntry=P.focusFrames(phrasing,2.045,.88,1,false,'overlap');
const glideEntry=P.focusFrames(phrasing,2.045,.88,1,false,'glide');
assert(overlapEntry[0].y<0&&overlapEntry[1].y>0&&overlapEntry[1].x===0);
assert(glideEntry[0].x<0&&glideEntry[1].x>0&&glideEntry[1].y===0);
const rtlPhrasing=[phrasing[0],{t:2,text:'يعود النور'},phrasing[2]];
assert(P.focusFrames(rtlPhrasing,2.045,.88,1,false,'glide').at(-1).x<0,'The glide follows the reading direction');
const clear=P.focusFrames(phrasing,2.18,.88,1,false,'glide').at(-1);
assert(clear.alpha===1&&clear.x>0,'The full line becomes readable before the slide completes');
const afterglow=P.focusFrames(phrasing,2.32,.88,1,false,'glide').at(-1);
assert(afterglow.alpha===1&&afterglow.x===0&&afterglow.light>0,'Focus light outlasts the movement on an authored cue frame');
const settled=[{index:1,alpha:1,y:0,scale:1}];
assert.deepEqual(P.focusFrames(phrasing,2.045,.88,1,false,'cut'),settled);
assert.deepEqual(P.focusFrames(phrasing,2.045,.88,1,true,'glide'),settled);
assert.deepEqual(P.focusFrames(phrasing,2.6,.88,1,false,'glide'),settled);
const phraseGeometry=i=>P.compose(phrasing[i],phrasing[i+1],i);
const cutPose=P.camera(phrasing,2.045,phraseGeometry,false,.88,1,'cut');
assert.equal(cutPose.from,cutPose.to,'Cut mode skips the legacy camera handoff as well');
assert(P.camera(phrasing,2.045,phraseGeometry,false,.88,1,'glide').x
  <P.camera(phrasing,2.045,phraseGeometry,false,.88,1,'overlap').x-20,'The full-field camera also follows the reading direction');

const cues=[longNote,nextLine,{t:9,text:'落幕'}],trailInputs={identity:'generation-a',lines:cues,detail:1,energy:.4};
const trail=P.createTrails();
const sample=(time,index,extra)=>trail({...trailInputs,time,index,...extra});
assert.equal(sample(4.80,0),null);
const anticipation=sample(4.92,0);
assert(anticipation.birth<4.92&&anticipation.time===5&&anticipation.count<=3);
const event=sample(5.02,1);
assert.deepEqual(event,anticipation,'One trail continues through the lyric boundary');
assert.deepEqual(sample(5.08,1,{paused:true}),event);
assert.equal(sample(5.08,1,{seeking:true}),null);
assert.equal(sample(4.97,0),null,'Backward seeking does not recreate trails');
assert.equal(sample(5.02,1,{quiet:true}),null);
assert.equal(sample(5.02,1,{identity:'generation-b'}),null);
assert.equal(sample(9.05,2,{identity:'generation-b'}),null,'A large clock jump never replays cues');
for(const fps of [30,60]){
 const sample=P.createTrails();
 let first=null;
 for(let time=4.72;time<5.25;time+=1/fps){
  const event=sample({...trailInputs,time,index:P.indexAt(cues,time)});
  first??=event;
 }
 assert.deepEqual(first,anticipation,'The trail birth belongs to the media clock');
}
console.log('[PASS] Stable whole-word sweep, immediate short lyrics, focal handoff and bounded media-driven trails');

const washCues=[
  {t:1,text:'Light',words:[{text:'Light',startTime:1,endTime:1.6}]},
  {t:3,text:'Echo',words:[{text:'Echo',startTime:3,endTime:3.8}]},
  {t:5,text:'Stay'},{t:5.18,text:'Here'}
];
assert.equal(P.cueWash(washCues,2.7),0,'No light anticipation outside the authored lead');
assert(P.cueWash(washCues,2.94)>0,'Known gap begins the next cue wash before its onset');
assert(Math.abs(P.cueWash(washCues,3-.0001)-P.cueWash(washCues,3+.0001))<.002,'Light is continuous across a cue boundary');
assert.equal(P.cueWash(washCues,3.7),0,'The cue wash returns to the steady light level');
assert.equal(P.cueWash(washCues,5.08),0,'A rapid line does not flash');
assert.equal(P.cueWash([{t:1,text:'Light'},{t:3,text:'Echo'}],2.94),0,'Line-level timing alone does not anticipate the next cue');

// Hollow square mask. Neither the counter nor a solid interior pixel emits.
const mask=new Uint8ClampedArray(18*18*4);
for(let y=2;y<16;y++)for(let x=2;x<16;x++){
  if(x<6||x>=12||y<6||y>=12)mask[4*(18*y+x)+3]=255;
}
const edges=P.outlinePoints(mask,18,18,16);
assert(edges.length>20&&edges.length<=192);
assert(edges.every(p=>[3.5,6.5].includes(Math.max(Math.abs(p.x),Math.abs(p.y))*16)));
const flight=(age,rtl=false)=>{
  const sample=[];
  const n=P.inkFlight(edges,age,.95,23,96,rtl,1,(...args)=>sample.push(args));
  assert.equal(n,sample.length);
  return sample;
};
assert(flight(.29).length>8&&flight(.29).every(f=>f.every(Number.isFinite)));
assert.deepEqual(flight(.4),flight(24/60));
assert.notDeepEqual(flight(.24),flight(.24,true));
assert.deepEqual(flight(1.7),[]);
assert.deepEqual(flight(-1),[]);
assert.equal(P.inkFlight([],.1,1,1,32,false,1,()=>assert.fail()),0);
console.log('[PASS] Ink follows the actual inner and outer glyph edges on the media clock');

{
  const focus=require('../../../pv-focus');
  const E=require('../../../listening-engine');
  const shot={x:450,y:280,zoom:.72,cos:1,sin:0,angle:0,worldX:0,worldY:0};
  const held={t:0,text:'Follow the light',words:[
    {text:'Follow ',startTime:0,endTime:.42},{text:'the ',startTime:.44,endTime:.74},
    {text:'light',startTime:.8,endTime:6.12}
  ]};
  const c=P.compose(held,{t:6.5},0,'script','words',safe);
  const word=c.glyphs.find(g=>g.text==='light');
  const timing=P.inkTiming(word,c);
  const marks=focus.plan(c);
  assert.equal(timing.span,6.12-.8);
  assert.equal(timing.width*word.size,2*focus.halfWidth(word));
  const early=focus.locate(marks,1.6,shot),late=focus.locate(marks,5.35,shot);
  assert(early.x<late.x&&late.text==='light'&&late.progress===P.state(word,5.35).sync);
  assert.equal(late.progress,E.sweepProgress(word.sweep,5.35));
  assert.deepEqual(focus.locate(marks,321/60,shot),late);
  assert.deepEqual(focus.locate(marks,5.35,{...shot,x:225}),{...late,x:late.x-225});
  assert.equal(focus.locate(marks,6.45,shot),null);
  const endEdges=[{x:timing.width*.35,y:0,angle:0}];
  const emit=(age,after,budget)=>P.inkFlight(endEdges,age,timing.span,88,240,false,timing.width,
    (...coords)=>assert(coords.every(Number.isFinite)),{sweep:word.sweep,after,budget});
  assert.equal(emit(4.67,-Infinity,56),56,'A late edge can still emit after the old duration cap');
  assert.equal(emit(4.67,4.67,56),0,'Seeking cannot replay the old part of a long note');
  assert.equal(emit(4.67,4.2,56),56,'Only future stroke events resume inside the held word');
  assert.equal(emit(4.67,-Infinity,0),0);
  const plain=P.compose(held,{t:6.5},0,'script','normal',safe);
  assert.equal(focus.plan(plain).length,1);
  assert.equal(focus.locate(focus.plan(plain),3,shot).progress,null);
  const lrc=focus.plan(P.compose({t:0,text:'窗前的灯'}, {t:4},1,'script','words',safe));
  const line=focus.locate(lrc,.32,shot);
  assert(line.vertical&&!line.sung&&line.progress===null);
  assert.equal(focus.locate(lrc,2.45,shot).x,line.x);
  assert.equal(focus.locate(lrc,2.45,shot).y,line.y);
  assert.deepEqual(focus.plan(P.compose({t:0,text:'快'},{t:.2},0,'flow','words',safe)),[]);
  assert.deepEqual(focus.plan(P.compose({t:0,text:'…'},{t:2},0,'flow','words',safe)),[]);
  const joined={t:0,text:'مرحبا، hello!',words:[
    {text:'مر',startTime:0,endTime:.6},{text:'حبا',startTime:1.5,endTime:2.1},
    {text:'hello',startTime:2.6,endTime:3}
  ]};
  const right=P.compose(joined,{t:4},0,'script','words',safe);
  const arabic=right.glyphs[0],parts=focus.plan(right);
  assert(parts.length===3&&arabic.sweep.parts.length===2&&arabic.rtl);
  assert(focus.locate(parts,.2,shot).x>focus.locate(parts,.5,shot).x);
  assert.equal(focus.locate(parts,1.12,shot),null,'An authored gap inside a joined word dims the beam');
  assert.equal(E.sweepTimeForProgress(arabic.sweep,.4),1.5);
  assert.equal(E.sweepTimeForProgress(arabic.sweep,.4,true),.6);
  const partFlight=age=>P.inkFlight([{x:-.15,y:.2,angle:0}],age,2.1,17,92,true,1,
    ()=>{},{sweep:arabic.sweep});
  assert.equal(partFlight(1.12),0);
  assert(partFlight(1.86)>0,'Second syllable particles follow the shaped word, including its pause');
}
console.log('[PASS] PV spotlight and outline particles share real long notes, RTL syllable gaps and a stationary line-only anchor');
const dustInput={width:900,height:600,time:1.5,detail:2,quiet:false,depth:1,drift:0,
  ink:{x:210,y:240,width:470,height:108},safe:[{x:80,y:105,width:210,height:65}]};
const flow=require('../../../resonance-field').flow;
const flecks=[];
const counts=P.dustFrame(dustInput,flow,(...fleck)=>flecks.push(fleck));
assert(counts.every((count,i)=>count>0&&count<=[22,14,7][i]));
assert(flecks.every(([x,y])=>!(x>80&&x<290&&y>105&&y<170)));
assert(flecks.filter(f=>f[5]!==0).every(([x,y])=>!(x>210&&x<680&&y>240&&y<348)));
const replayedDust=[];
P.dustFrame(dustInput,flow,(...fleck)=>replayedDust.push(fleck));
assert.deepEqual(replayedDust,flecks,'Identical media frames have the same dust positions');
assert.deepEqual(P.dustFrame({...dustInput,detail:0},flow,()=>assert.fail()),[0,0,0]);
const quietDust=[];
P.dustFrame({...dustInput,quiet:true},flow,(...fleck)=>quietDust.push(fleck));
const laterQuietDust=[];
P.dustFrame({...dustInput,quiet:true,time:21,drift:24},flow,(...fleck)=>laterQuietDust.push(fleck));
assert(quietDust.length>0&&quietDust.length<flecks.length,'Reduced motion keeps a lighter static layer');
assert.deepEqual(laterQuietDust,quietDust,'Quiet dust ignores media time and camera movement');

const accent=P.createAccents();
const hit={start:2.2,x:124,y:36,size:62};
const sampleAccent=(time,more)=>accent({time,identity:'track-a',voices:[{index:0,accent:hit}],detail:1.5,energy:.6,...more});
assert.equal(sampleAccent(2.16),null);
const glint=sampleAccent(2.21);
assert(glint.count>0&&glint.count<=8&&glint.at===hit.start);
assert.deepEqual(sampleAccent(2.21,{paused:true}),glint);
assert.equal(sampleAccent(2.21,{seeking:true}),null);
assert.equal(sampleAccent(2.3),null);
assert.equal(sampleAccent(2.19),null);
assert.equal(sampleAccent(2.23,{identity:'track-b'}),null);
assert.equal(sampleAccent(2.37,{identity:'track-b'}),null);
for(const variant of ['script','floating','scatter','flow','stanzas']){
  const voice=P.compose(lines[1],lines[2],1,variant,'words',{width:1100,height:540});
  const marker=P.cueAccent(voice);
  assert.equal(marker.start,lines[1].t,'LRC uses only the real line onset');
  assert.equal(P.cueAccent({...voice,duration:.25}),null);
  const cross=hz=>{
    const sample=P.createAccents();
    const draw=time=>sample({time,voices:[{index:1,accent:marker}],identity:'lrc',detail:1,energy:.4});
    draw(2-1/hz);
    const spark=draw(2+1/hz);
    assert(spark.lineOnly&&spark.count===4);
    assert.equal(draw(2.19),spark);
    return spark;
  };
  assert.deepEqual(cross(30),cross(60));
}
const ensembleAccent=P.createAccents();
const accentInput={identity:'ensemble',voices:[{index:0,accent:hit},{index:1,accent:{...hit,start:2.24}}],detail:1.5,energy:.6};
assert.equal(ensembleAccent({...accentInput,time:2.16}),null);
assert.equal(ensembleAccent({...accentInput,time:2.22}).index,0);
assert.equal(ensembleAccent({...accentInput,time:2.25}).index,0,'Overlapping accents share a single particle budget');
assert.equal(ensembleAccent({...accentInput,time:2.26,voices:accentInput.voices.slice(1)}),null,'Ending a voice retires its accent');
console.log('[PASS] Three bounded dust depths keep the reading area clear; a timed phrase emits once and never replays after a seek or selection');

const harmony=[
  {t:1,text:'Sing with me',words:[{text:'Sing with me',startTime:1.2,endTime:2.2}]},
  {t:1,text:'我也听见',words:[{text:'我也听见',startTime:1.35,endTime:2.8}]},
  {t:1,text:'我也听见'},
  {t:5,text:'A new line'},
  {t:5.14,text:'Short answer'}
];
assert.deepEqual(P.cueVoices(harmony,2),[0,2]);
assert.equal(P.authoredTail(harmony,2),harmony[1]);
assert.deepEqual(P.focusFrames(harmony,.99),[]);
assert.deepEqual(P.focusFrames(harmony,1.025).map(frame=>frame.index),[0,2]);
assert.deepEqual(P.focusFrames(harmony,5.02).map(frame=>frame.index),[3]);
const duetWide=P.cueSlots([0,2],{x:60,y:80,width:860,height:290});
const duetNarrow=P.cueSlots([0,2],{x:60,y:80,width:570,height:195});
assert(duetWide[0].area.x+duetWide[0].area.width<duetWide[1].area.x);
assert(duetNarrow[0].area.y+duetNarrow[0].area.height<duetNarrow[1].area.y);

const mixed=[harmony[0],{t:1,text:'No word timing here'},{t:8,text:'Next'}];
assert.equal(P.authoredTail(mixed,1),null,'An untimed voice cannot certify a common rest');
const mixedTrails=P.createTrails(),frame={index:1,lines:mixed,identity:'duet-seek',detail:1.4,energy:1};
assert.equal(mixedTrails({...frame,time:7.80}),null);
assert.equal(mixedTrails({...frame,time:7.91}),null);
assert.equal(mixedTrails({...frame,time:8.03,index:2}),null);
console.log('[PASS] Simultaneous originals retain distinct reading areas and timing, and only an authored common rest anticipates the next cue');

const staggered=[
  {t:1,text:'Hold the light',words:[{text:'Hold the light',startTime:1,endTime:3.4}]},
  {t:1.8,text:'另一束光',words:[{text:'另一束光',startTime:1.9,endTime:4.4}]},
  {t:6,text:'Now the room is still'}
];
const before=P.focusFrames(staggered,1.50);
const approach=P.focusFrames(staggered,1.71);
assert.equal(before[0].split,0);
assert(approach[0].split>0&&approach[0].split<1);
assert.deepEqual(P.focusFrames(staggered,1.71,.65,1,true),approach,'Seeking keeps the current voice aligned before a duet');
assert.deepEqual(approach.map(frame=>frame.index),[0],'Repositioning never reveals the future voice');
assert.deepEqual(P.focusFrames(staggered,1.80001).map(({index,lane})=>[index,lane]),[[0,0],[1,1]]);
const exit=P.focusFrames(staggered,3.48);
assert(exit[0].alpha>0&&exit[0].alpha<1&&exit[1].split===1);
const returning=P.focusFrames(staggered,3.70);
assert.equal(returning[0].index,1);
assert(returning[0].split>0&&returning[0].split<1);
assert.equal(P.focusFrames(staggered,3.90)[0].split,0);
assert.deepEqual(P.focusFrames(staggered,3.48,.65,1,true).map(frame=>frame.index),[1],'A seek into the fade reads only the currently singing voice');
assert.deepEqual(P.focusFrames(staggered,3.48,.65,0).map(frame=>frame.index),[1],'Reduced motion resolves the same voice without the fade');
assert.equal(P.focusFrames(staggered,1.71,.65,1,false,'cut')[0].split,0,'Cut mode reserves no future duet lane');
assert.deepEqual(P.focusFrames(staggered,1.81,.65,1,false,'cut').map(frame=>frame.index),[0,1],'Cut mode keeps both sounding voices');
assert.equal(P.focusFrames(staggered,3.48,.65,1,false,'cut')[0].split,0,'Cut mode centers the survivor immediately');
assert.equal(P.authoredTail(staggered,1),staggered[1]);
const reverseEnd=[{...staggered[0],words:[{...staggered[0].words[0],endTime:4.9}]},staggered[1],staggered[2]];
assert.equal(P.authoredTail(reverseEnd,1),reverseEnd[0]);
assert.equal(P.focusFrames(reverseEnd,4.7)[0].index,0);
console.log('[PASS] Staggered voices enter in their own lanes, follow both authored endings and settle continuously during playback');

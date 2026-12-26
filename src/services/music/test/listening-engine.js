'use strict';
const assert=require('node:assert/strict'),E=require('../../../listening-engine'),G=require('../../../record-geometry');
const voiced=(t,end,text)=>({t,text,words:[{text,startTime:t,endTime:end}]});
const carrying=[voiced(1,4.6,'Sustain'),voiced(2,2.7,'Answer'),voiced(3,5,'回声'),voiced(6,8,'Ending')];
assert.strictEqual(E.vocalOverlaps(carrying),E.vocalOverlaps(carrying));
assert.deepEqual(E.vocalIndices(carrying,0,1.98),[0]);
assert.deepEqual(E.vocalIndices(carrying,1,2.42),[0,1]);
assert.deepEqual(E.vocalIndices(carrying,1,2.7),[0]);
assert.deepEqual(E.vocalIndices(carrying,2,3.5),[0,2]);
assert.deepEqual(E.vocalIndices(carrying,2,4.75),[2]);
assert.deepEqual(E.vocalIndices(carrying,3,6),[3]);
const noPair=[voiced(1,2.08,'First'),voiced(2,3.2,'Second'),{t:3,text:'Line timing'},
  {...voiced(3.1,4.1,'Invalid text'),words:[{text:'Other',startTime:3.1,endTime:4.1}]}];
assert.equal(E.vocalOverlaps(noPair).pairs.size,0,'A tiny timing overlap, inferred timing, and mismatched words do not create voices');
const spokenPause=[{t:1,text:'Wait here',words:[{text:'Wait',startTime:1,endTime:1.4},{text:'here',startTime:3,endTime:4}]},
  voiced(1.5,2.8,'One voice during the pause')];
assert.equal(E.vocalOverlaps(spokenPause).pairs.size,0,'Words sung entirely during another line’s pause stay solo');
const equalOnset=[voiced(1,5,'Sustain'),voiced(2,4,'Answer'),voiced(2,4.1,'回应')];
assert.deepEqual(E.vocalIndices(equalOnset,2,2.2),[1,2]);
assert.deepEqual(E.vocalIndices([],0,2.5),[]);
const rects=G.layout(5000,-1,1440),field=E.spatialIndex(rects);
for(const b of [{x:0,y:0,width:1440,height:900},{x:130,y:5700,width:700,height:720},{x:-200,y:-50,width:900,height:720}]){
 const expected=rects.map((r,i)=>({r,i})).filter(({r})=>r.x+r.width>=b.x&&r.x<=b.x+b.width&&r.y+r.height>=b.y&&r.y<=b.y+b.height).map(q=>q.i).sort((a,b)=>a-b);
 assert.deepEqual(field.query(b).sort((a,b)=>a-b),expected);
}
for(const x of [-50000,0,80000])for(const y of [-90000,0,120000]){const q=field.periodic({x,y,width:1440,height:900});assert(q.length>0);assert(q.length<100);assert(q.every(r=>r.index>=0&&r.index<5000));assert.equal(new Set(q.map(r=>r.index+'@'+r.tile)).size,q.length);}
const line={t:2,text:'一起听见 music 的回声'},next={t:6,text:'另一句'};
for(const kind of ['normal','highlight','characters','words','fade']){
 const a=E.reveal(line,2.1,next,kind),b=E.reveal(line,3,next,kind);assert.equal(a.tokens.join(''),line.text);assert(b.shown>=a.shown);assert.equal(a.timed,false);assert.equal(E.reveal(line,2.1,next,kind,true).shown,a.tokens.length);
 assert.deepEqual(E.reveal(line,3,next,kind),b);
}
const words={t:0,text:'你好',words:[{text:'你',startTime:0,endTime:1},{text:'好',startTime:1,endTime:2}]};assert.deepEqual(E.reveal(words,.5,{t:3},'words').wordProgress,[.5,0]);assert.equal(E.reveal({...words,words:[{text:'假的',startTime:0,endTime:1}]},.5,{t:3},'words').timed,false);
const spaced={t:0,text:'风经过 · 星辰',words:[{text:'风经过',startTime:0,endTime:1},{text:'星辰',startTime:2,endTime:3}]};
const early=E.reveal(spaced,.48,{t:4},'veil'),late=E.reveal(spaced,2.34,{t:4},'veil');
assert(early.timed&&early.tokens.join('')===spaced.text&&early.states.at(-1).alpha<late.states.at(-1).alpha);
assert(early.states.at(-1).alpha>=.4&&early.states.at(-1).alpha<.55,'Unrevealed letters remain readable');
assert.deepEqual(E.reveal(spaced,.48,{t:4},'veil'),early,'Rewinding produces the same reveal frame');
assert(E.reveal(spaced,.48,{t:4},'veil',true).states.every(s=>s.alpha===1&&s.blur===0&&s.glow===0));
const rtl={t:0,text:'مساءٌ هادئ',words:[{text:'مساءٌ',startTime:0,endTime:1},{text:'هادئ',startTime:1,endTime:2}]};
assert.equal(E.inkPlan(rtl,{t:3}).direction,'rtl');
assert.deepEqual(E.inkPlan(rtl,{t:3}).tokens,['مساءٌ',' ','هادئ']);
assert.equal(E.inkPlan({...spaced,text:'风经过未对齐星辰'},{t:4}).timed,false);
const mixed={t:0,text:'晚风吹过，It’s time.',words:[
 {text:'晚 风',startTime:0,endTime:.7},{text:'吹过',startTime:1,endTime:1.4},
 {text:'It',startTime:2,endTime:2.3},{text:'’s',startTime:2.3,endTime:2.5},
 {text:' time ',startTime:3,endTime:3.8}
]};
const grouped=E.inkPlan(mixed,{t:4},'phrase');
assert.equal(grouped.timed,true);
assert.deepEqual(grouped.groups.map(g=>g.join('')),['晚风','吹过，','It’s',' ','time.']);
assert.equal(grouped.tokens.join(''),mixed.text);
assert(grouped.cues[2].groupStart===grouped.cues[3].groupStart&&grouped.cues[2].start<grouped.cues[3].start);
assert(grouped.cues[4].start<grouped.cues[5].start,'Untimed punctuation follows the preceding phrase');
assert.equal(E.inkPlan(rtl,{t:3},'phrase').tokens[0],'مساءٌ');
assert.equal(E.reveal(line,3,next,'phrase').label,'分组入场');
assert(E.reveal(mixed,.4,{t:4},'phrase',true).states.every(s=>s.alpha===1&&s.y===0&&s.glow===0));
assert.deepEqual(E.reveal(mixed,.7,{t:4},'phrase'),E.reveal(mixed,.7,{t:4},'phrase'));
const clipped={t:2,text:'听见，回声',words:[
 {text:'听见',startTime:2,endTime:2.16},
 {text:'回声',startTime:2.19,endTime:2.5}
]};
for(const kind of ['veil','phrase','characters','highlight','words','fade']){
 const micro=E.reveal(clipped,2,{t:2.08},kind);
 assert.equal(micro.entrance,1);
 assert(micro.states.every(s=>s.alpha===1&&s.blur===0&&s.glow===0));
 for(const cue of [clipped,{t:clipped.t,text:clipped.text}]){
  const nextCue={t:2.2},settled=E.reveal(cue,2.198,nextCue,kind);
  assert.equal(settled.entrance,1);
  assert(settled.states.every(s=>s.alpha===1&&s.blur===0&&s.y===0));
 }
}
assert.equal(E.reveal(words,.5,{t:.2},'words').wordProgress[0],.5,'Visual pacing keeps real word timing');
assert.equal(E.cuePacing({t:3},{t:3}).instant,true);
assert.equal(E.cuePacing({t:3}).compact,false);
const lyrics=Array.from({length:60},(_,i)=>({t:i*3,text:'歌词消息 '+i}));
assert.equal(E.chat(lyrics,1,3.1)[1].typing,true);assert.equal(E.chat(lyrics,1,5)[1].delivered,true);assert.equal(E.chat(lyrics,2,6.01).at(-1).delivered,true);assert.equal(E.chat(lyrics,1,3.1,true)[1].delivered,true);
assert(E.chat(lyrics,59,179).length<=6);assert.deepEqual(E.chat(lyrics,1,3.1),E.chat(lyrics,1,3.1));
console.log('[PASS] Spatial culling matches exhaustive geometry; unlimited periodic field resolves real entries; lyric timing and chat seeking stay deterministic');
const tight=E.wallLayout(5000,1440),tiles=E.spatialIndex(tight,320,0);
assert.equal(tight[1].x,tight[0].x+tight[0].width);assert.equal(tight[6].y,tight[0].height);
assert.equal(tiles.width,1440);assert(E.wallLayout(1,2560)[0].width<=480);
assert(E.wallLayout(2,2560).every(r=>r.width<=320));
assert(Object.isFrozen(E.units('👩‍🎤音乐','characters')));assert.equal(E.units('👩‍🎤音乐','characters').join(''),'👩‍🎤音乐');
const glow=E.reveal({t:0,text:'葡萄成熟时'},.2,{t:4},'highlight');assert(glow.states.some(s=>s.glow>0));assert(glow.states.some(s=>s.alpha===0));
assert(E.reveal({t:0,text:'葡萄成熟时'},3.8,{t:4},'highlight').states.every(s=>s.glow===0&&s.alpha===1));
for(const kind of ['characters','highlight','rise','mist','words'])for(const duration of [.12,.3,1,4]){const f=E.reveal({t:0,text:'Mixed 中英歌词 👩‍🎤'},duration*.99,{t:duration},kind);assert(f.states.every(s=>s.alpha===1));assert.deepEqual(f,E.reveal({t:0,text:'Mixed 中英歌词 👩‍🎤'},duration*.99,{t:duration},kind));}
console.log('[PASS] Seamless cover geometry, bounded single-song presentation, grapheme caching and deterministic staggered glow/clear entry');
for(const style of ['kinetic','orbit','ribbon','horizon','dusk','cinema']){
  for(let i=1;i<lyrics.length-1;i++){
    const t=lyrics[i].t,a=E.stageCamera(lyrics,t-.0001,900,420,style),b=E.stageCamera(lyrics,t+.0001,900,420,style);
    assert(Math.abs(a.x-b.x)<.1&&Math.abs(a.y-b.y)<.1&&Math.abs(a.angle-b.angle)<.01&&Math.abs(a.scale-b.scale)<.001,'Camera is continuous across a lyric boundary');
    assert.deepEqual(E.stageCamera(lyrics,t+.7,900,420,style),E.stageCamera(lyrics,t+.7,900,420,style));
  }
}
const rapid=[{t:0},{t:.1},{t:.2},{t:1}];
const duplicate=[{t:0},{t:1},{t:1},{t:3}];
const dupA=E.stageCamera(duplicate,.99999,900,420),dupB=E.stageCamera(duplicate,1.00001,900,420);
assert(Math.abs(dupA.y-dupB.y)<.2);assert.equal(dupB.index,2);
for(let t=0;t<1;t+=.001){const a=E.stageCamera(rapid,t,900,420),b=E.stageCamera(rapid,t+.001,900,420);assert(Math.abs(a.y-b.y)<20);}
assert.equal(E.stageCamera(lyrics,4,900,420,'kinetic',0).angle,0);
assert.equal(E.stageCamera(lyrics,4,900,420,'kinetic',.65,true).scale,1);
assert.deepEqual(E.semanticFocus([{startTime:0,x:-20,y:0},{startTime:1,x:20,y:8}],.5),{x:0,y:4});
assert.deepEqual(E.semanticFocus([],10),{x:0,y:0});
assert(E.posterLift({width:320,height:320},{width:820,height:360})<=1.02);
for(const height of [200,222,346,590])for(const x of [-175,12,290,575])for(const y of [-170,14,height-6]){
  const size=Math.min(250,height-24),camera={x:3,y:3};
  const p=E.fitPoster({width:size,height:size,x,y},{width:620,height},camera);
  const inset=(p.scale-1)*size/2;
  assert(x+camera.x+p.x-inset>=5&&x+camera.x+p.x+inset+size<=615);
  assert(y+camera.y+p.y-inset>=5&&y+camera.y+p.y+inset+size<=height-5);
}
console.log('[PASS] Raised sleeves retain their title and controls at all four edges of a short viewport');
console.log('[PASS] Continuous lyric-camera boundaries, rapid line timing, deterministic seeking, real-word focus and viewport-safe poster lift');
for(const style of ['panorama','constellation'])for(const pace of [.35,.65,1.1]){
  for(let i=1;i<lyrics.length-1;i++){
    const t=lyrics[i].t,a=E.stageCamera(lyrics,t-.00001,900,420,style,.65,false,pace),b=E.stageCamera(lyrics,t+.00001,900,420,style,.65,false,pace);
    assert(Math.hypot(a.x-b.x,a.y-b.y)<.15,'Spatial camera remains continuous at every boundary');
    assert.deepEqual(b,E.stageCamera(lyrics,t+.00001,900,420,style,.65,false,pace));
    assert.equal(E.stageCamera(lyrics,t,900,420,style,.65,true,pace).scale,1);
  }
}
assert(E.stageAnchor(4,900,420,'panorama').x>E.stageAnchor(3,900,420,'panorama').x);
assert(E.stageAnchor(4,900,420,'constellation').y>E.stageAnchor(3,900,420,'constellation').y);
console.log('[PASS] Horizontal and constellation camera paths, three pacing presets, reduced motion and media-time determinism');
for(const count of [0,1,2,7,50,5000])for(const width of [820,1440,2560]){
  const slots=E.wallLayout(count,width,true),f=E.spatialIndex(slots,320,0);
  if(count<=1){assert.equal(slots.length,count);continue;}
  const area=slots.reduce((sum,r)=>sum+r.width*r.height,0);
  assert(Math.abs(area-f.width*f.height)<.01,'Full rows cover the complete periodic rectangle');
  assert(slots.length>=count&&slots.length-count<Math.ceil(width/260));
}
console.log('[PASS] Incomplete queue rows fill the periodic field without holes; zero and one-song queues retain their identity');
const rippleCue={t:1,text:'灯雨',words:[{text:'灯',startTime:1,endTime:1.4},{text:'雨',startTime:1.5,endTime:2}]};
const rippleNext={t:2.4};
const firstRipple=E.reveal(rippleCue,1.14,rippleNext,'ripple');
const secondRipple=E.reveal(rippleCue,1.65,rippleNext,'ripple');
assert(firstRipple.timed&&firstRipple.states[0].y<-1&&firstRipple.states[1].y===0);
assert(secondRipple.states[1].glow>firstRipple.states[1].glow);
assert.deepEqual(firstRipple,E.reveal(rippleCue,1.14,rippleNext,'ripple'));
assert(E.reveal(rippleCue,1.14,rippleNext,'ripple',true).states.every(s=>s.alpha===1&&Math.abs(s.y)<1e-6));
assert.equal(E.echoMotion(rippleCue,{t:1.15},1.02).progress,1);
assert(E.echoMotion(rippleCue,rippleNext,1.17).light>.1);
assert.equal(E.echoMotion(rippleCue,rippleNext,1.17,true).progress,1);
console.log('[PASS] Timed lyric waves stay readable, replay by media time and settle for reduced motion and short cues');
const P = require('../../../lyric-presentation.js');
const handoff = P.handoffTiming(4, 6, 2, 'glide');
const first = P.handoffFrame(handoff, .02);
const later = P.handoffFrame(handoff, .12);
assert(first.inX>later.inX && first.outOpacity>later.outOpacity && first.inOpacity<later.inOpacity);
assert(first.inOpacity>=.78 && first.outOpacity<.44 && first.outX<0, 'The new lyric takes focus immediately while the previous cue leaves the reading axis');
assert.equal(first.inX,-P.handoffFrame(handoff,.02,-1).inX);
assert.equal(P.handoffFrame(handoff,.33),null);
assert.equal(P.handoffTiming(1,1.08,0).enter,0);
assert.equal(P.handoffTiming(1,2,.94).exit,0);
assert(P.handoffTiming(1,1.15,0).enter<.1);
assert.equal(P.handoffTiming(1,2,0,'cut').enter,0);
const shortText = {t:1,text:'风与灯'};
assert(E.reveal(shortText,7,{t:25},'words').wordProgress.every(value=>value===1));
console.log('[PASS] Cue handoff respects media time, reading direction, adjacent cue duration and long instrumental gaps');

{
  const text='从街角一直走到深蓝色的港湾，等晚霞把最后一班渡船送到对岸';
  const words=Array.from(text,(text,i)=>({text,startTime:i*.2,endTime:(i+1)*.2}));
  const {tokens,ranges}=E.sweepPlan({text,t:0,words},{t:6});
  const before=structuredClone(ranges),widths=tokens.map(()=>1);
  assert.deepEqual(E.lineEnds([],[],0),[]);
  assert.deepEqual(E.lineEnds(ranges,widths,0),tokens.map((_,i)=>i+1));
  assert.deepEqual(E.lineEnds(ranges,widths,14),[14,28]);
  for(let width=8;width<=15;width++){
    let start=0;
    const lines=E.lineEnds(ranges,widths,width).map(end=>{
      const row=tokens.slice(start,end).join('');
      assert(end>start&&end-start<=width);
      start=end;
      return row;
    });
    assert.equal(lines.join(''),text);
    assert(lines.every(line=>!line.startsWith('，')));
    assert(lines.some(line=>line.includes('深蓝色')));
    assert(lines.some(line=>line.includes('最后')));
  }
  const groups=E.readingGroups(tokens);
  assert(groups.some(group=>group.join('')==='港湾，'));
  assert.deepEqual(groups.flat(),tokens);
  assert.deepEqual(ranges,before);
  for(const mixed of [E.units('“微风” 🧑‍🚀  café\u0301', 'characters'),['te','st',' ',' ','آخر',' ','الضوء'],[]]){
    const grouped=E.readingGroups(mixed);
    assert.deepEqual(grouped.flat(),mixed);
    assert(grouped.every(group=>group.length===1||group.every(item=>item.trim())));
  }
  const many=Array.from({length:3000},()=>({text:'a'}));
  assert.equal(E.lineEnds(many,many.map(()=>1),901).at(-1),many.length);
  const sung={t:7,text:'星 河 灯',words:[
    {text:'星',startTime:7.4,endTime:7.9},
    {text:'河',startTime:8.9,endTime:9.15},
    {text:'灯',startTime:9.15,endTime:11.4}
  ]};
  const original=structuredClone(sung);
  const demo=E.previewCue(sung);
  assert.deepEqual(sung,original);
  assert.equal(demo.t,0);
  assert.equal(demo.text,sung.text);
  assert.deepEqual(demo.words.map(item=>item.text),['星','河','灯']);
  const [one,two,last]=demo.words;
  assert.equal(one.startTime,0);
  assert(Math.abs(two.startTime-one.endTime*3)<1e-8);
  assert(Math.abs(last.endTime-2.8*.86)<1e-8);
  const preview=E.sweepPlan(demo,{t:2.8});
  const pause=(one.endTime+two.startTime)/2;
  assert.equal(E.sweepProgress(preview.ranges[0],pause),1);
  assert.equal(E.sweepProgress(preview.ranges.find(w=>w.text==='河'),pause),0);
  for(const plain of [{text},{...sung,text:'别的句子'},{text:'灯',words:[{text:'灯',startTime:1,endTime:1}]}])
    assert.deepEqual(E.previewCue(plain),{t:0,text:plain.text});
  console.log('[PASS] Preview clocks preserve vocal pauses and never manufacture word timestamps');
  console.log('[PASS] Canvas and quick preview keep words together without changing timing or spacing');
}
const singleBlockText = '夜風を聴く  Blue hour، آخر الضوء';
const singleBlock = {t:0,text:singleBlockText,words:[{text:singleBlockText,startTime:.2,endTime:4.2}]};
const wrappedSweep = E.sweepPlan(singleBlock,{t:5});
assert.equal(wrappedSweep.tokens.join(''),singleBlockText);
assert(!wrappedSweep.timed && wrappedSweep.tokens.length>6);
assert(wrappedSweep.tokens.includes('الضوء'));
assert.equal(wrappedSweep.ranges[0].startTime,.2);
assert(Math.abs(wrappedSweep.ranges.at(-1).endTime-4.2)<1e-8);
const midway=wrappedSweep.ranges.map(range=>E.sweepProgress(range,2.2));
assert(midway[0]===1&&midway.at(-1)===0&&midway.every((x,i)=>!i||x<=midway[i-1]));
const timedJoining={t:0,text:'مرحبا، hello!',words:[
  {text:'مر',startTime:0,endTime:.6},{text:'حبا',startTime:1,endTime:1.4},
  {text:'hello',startTime:2,endTime:3}
]};
const joining=E.sweepPlan(timedJoining,{t:4});
assert.equal(joining.tokens.join(''),timedJoining.text);
assert.equal(joining.tokens[0],'مرحبا');
assert.equal(E.sweepProgress(joining.ranges[0],.8),.4,'A provider gap inside a joining word holds the highlights');
assert.equal(E.sweepTimeAt(joining.ranges[0],2,true),.6);
assert.equal(E.sweepTimeAt(joining.ranges[0],2),1);
assert.equal(E.reveal({t:1,text:'极短'},1.03,{t:1.07},'words').wordProgress.every(x=>x===1),true);
console.log('[PASS] Wrapped sweep preserves full text, single block bounds, joining scripts and intra-word pauses');

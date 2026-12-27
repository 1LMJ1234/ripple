'use strict';
// Exercise the real word clock, canvas layout and immersive glyph projection
// without starting Electron or touching a player profile.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ListeningEngine=require('../../../listening-engine');
const LyricChoreography=require('../../../lyric-choreography');
const LyricPresentation=require('../../../lyric-presentation');
const SceneVerseScore=require('../../../scene-verse-score');
let now=10;
const noop=()=>{};
const style={setProperty:noop,removeProperty:noop};
const context={
  save:noop,restore:noop,setTransform:noop,translate:noop,transform:noop,scale:noop,clearRect:noop,
  measureText(text){return {width:parseFloat(this.font.match(/[\d.]+(?=px)/)[0])*[...text].reduce((n,c)=>n+(c.charCodeAt(0)<128?.54:1),0)}},
  fillText:noop,drawImage:noop
};
const W=820,H=620;
const element=()=>({style:{...style},dataset:{},setAttribute:noop,remove:noop,append(child){child.parentNode=this},
  getContext:()=>context,clientWidth:W,clientHeight:H,addEventListener:noop});
const world={
  document:{createElement:element,fonts:{addEventListener:noop},addEventListener:noop,body:{}},
  innerWidth:W,innerHeight:H,devicePixelRatio:1.5,getComputedStyle:()=>({fontSize:'40px'}),
  ResizeObserver:class{disconnect(){}observe(){}},addEventListener:noop,performance:{now:()=>now},
  ListeningEngine,LyricChoreography,LyricPresentation,SceneVerseScore,SceneVerseParticles:{draw:noop}
};
world.window=world;
for(const name of ['scene-verse','immersive-scenes','feature-stage']){
  const file=require.resolve('../../../'+name);
  vm.runInNewContext(fs.readFileSync(file,'utf8'),world,{filename:file});
}
const {SceneVerse,ImmersiveScenes,FeatureStage}=world;
const line={t:0,text:'灯与海',trans:'Light by the sea',words:[
  {text:'灯',startTime:.1,endTime:1.2},{text:'与',startTime:2.6,endTime:3.4},{text:'海',startTime:4.1,endTime:5.9}
]};
const next={t:6,text:'风向'};
const close=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-7,msg+' '+a+' / '+b);
const id='night_radio';
const node={...element(),parentNode:{after:noop},getBoundingClientRect:()=>({left:80,top:320,width:464,height:140})};
// Exercise a break immediately after the first word.
const spans=[...line.text].map((textContent,i)=>({...element(),textContent,offsetParent:node,
  offsetLeft:[314,0,48][i],offsetTop:i===0?0:70,offsetWidth:40,offsetHeight:50}));
ImmersiveScenes.register(()=>({[id]:()=>({draw:noop})}));
function caption(time,revision=1,paused=false,quiet=false){
  now+=16;
  SceneVerse.frame(node,spans,id,line,next,time,revision,{},quiet);
  ImmersiveScenes.render(context,id,{width:W,height:H,now,intensity:1,paused,score:{}});
  return SceneVerse.cue(id);
}
const first=caption(.83);
const gap=caption(1.58);
assert.ok(first.x>.45&&gap.x>.45&&gap.y<.61,'caption stays above the break through the breath');
assert.equal(gap.phase,1);
assert.equal(gap.voice,0);
assert.deepEqual(caption(1.58,1,true),gap);
assert.equal(caption(2.6).phase,0);
const second=caption(2.84);
assert.ok(second.y>.61&&second.x<.15);
assert.equal(caption(3.6).phase,1);
assert.ok(caption(4.47).x>second.x);
const backward=caption(3.13,2,true);
const held=ImmersiveScenes.inspect().cue;
close(held.x,backward.x,'backward seek immediately moves the room light');
close(held.travel,backward.progress,'seek immediately moves the dial accent');
caption(3.13,2,true);
assert.equal(ImmersiveScenes.inspect().cue.hits,held.hits);
// A paused player can reflow onto a different glyph without a clock tick.
spans[1].offsetLeft+=115;
world.devicePixelRatio=1.25;
caption(3.13,2,true);
SceneVerse.frame(node,spans,id,line,next,3.13,2,{},false,2);
ImmersiveScenes.render(context,id,{width:W,height:H,now:now+=16,intensity:1,paused:true,score:{}});
const reflowed=SceneVerse.cue(id);
close(ImmersiveScenes.inspect().cue.x,reflowed.x,'a paused reflow must not interpolate from a stale glyph');
spans[1].offsetLeft-=115;world.devicePixelRatio=1.5;
assert.equal(caption(3.13,2,true,true),null);
assert.equal(SceneVerse.inspect(),null);
ImmersiveScenes.suspend();

const host={...element(),id:'performanceStage'};
const geometry={w:W,h:H,inkW:522,inkH:438,offsetX:-118,offsetY:-26};
let current;
for(const [name,box,y] of [['piano_action',[.8,.42,.102,560],.33],['silk_veil',[.68,.43,.115,580],.488]]){
  FeatureStage.register(name,box,frame=>{
    const ink=[];
    frame.words(frame.h*y,'#fff','#999',item=>ink.push(item));
    current={ink,beat:frame.beat,old:frame.old};
  });
}
function render(layer,id,time,extra={},lines=[line,next]){
  layer.render(host,id,{index:0,time,lines,generation:1,revision:1,seek:0,...extra},
    {scale:1.4,translation:true,paused:!!extra.paused},geometry);
  return current;
}
const piano='piano_action',silk='silk_veil';
const a=FeatureStage.create();
for(const [time,word] of [[.83,0],[1.2,0],[2.599,0],[2.6,1],[3.5,1],[4.1,2],[5.95,2],[2.407,0]]){
  const {ink,beat}=render(a,piano,time);
  close(beat.x*W,ink[word].screenX,'canvas light holds the measured glyph');
  close(beat.phase,ink[word].u,'lyric phase agrees with the timed fill');
  if(beat.phase===1)assert.ok(beat.strength<1e-8);
}
const b=FeatureStage.create();
b.continueFrom(a.pen);
render(b,silk,2.407);
assert.equal(b.pen.position.y,a.pen.position.y);
a.destroy();now+=93;
const mid=render(b,silk,2.5),movingY=b.pen.position.y;
assert.ok(movingY>H*.33+geometry.offsetY&&movingY<H*.488+geometry.offsetY);
const c=FeatureStage.create();
b.holdPosition();
c.continueFrom(b.pen);
const reverse=render(c,piano,2.5);
close(reverse.beat.x,mid.beat.x,'rapid reversal starts at the live word');
close(c.pen.position.y,movingY,'rapid reversal starts at the live baseline');
for(const time of [2.555,2.61,2.665,2.72]){
  now+=55;
  const leaving=render(b,silk,time,{seeking:true});
  const arriving=render(c,piano,time);
  close(b.pen.position.y,movingY,'departure must not drift toward an interrupted target');
  close(c.pen.position.y,movingY,'both layers stay together throughout the dissolve');
  close(leaving.beat.x,arriving.beat.x,'same word in both layers');
  close(arriving.ink[1].u,Math.max(0,(time-2.6)/.8),'the lyric clock still advances');
}
b.destroy();now+=270;
const settled=render(c,piano,2.99,{paused:true});
assert.equal(c.settling,false);
now+=2100;
close(render(c,piano,2.99,{paused:true}).beat.x,settled.beat.x,'wall time does not move paused lyrics');
assert.ok(render(c,piano,4.45).beat.x>settled.beat.x);
const d=FeatureStage.create();
d.continueFrom(c.pen);
render(d,silk,6.1,{index:1,seek:1,seeking:true});
assert.equal(d.settling,false);
assert.equal(d.pen.position.line,next.text);
assert.equal(current.old,'');
assert.equal(render(d,silk,.83,{quiet:true}).beat,null);
assert.equal(render(d,silk,1.58,{section:'instrumental'}).beat,null);
assert.equal(d.pen.position,null);
// A joining script keeps one glyph run through a provider's syllable gap.
// Preserve its partial fill while dropping the active pulse.
const joining={t:0,text:'مرحبا، hello!',words:[
  {text:'مر',startTime:0,endTime:.6},{text:'حبا',startTime:1,endTime:1.4},{text:'hello',startTime:2,endTime:3}
]};
const rtlLines=[joining,{t:4}];
for(const time of [.3,.6,.8,.999,1.15]){
  const {ink,beat}=render(c,piano,time,{},rtlLines);
  const rest=time>=.6&&time<1;
  assert.ok(ink[0].rtl);
  assert.equal(ink[0].active,!rest);
  assert.equal(beat.strength>0,!rest);
  if(rest)close(ink[0].u,.4,'partial fill is held inside the joining word');
}
// A Latin run inside an RTL line keeps its visual order even when
// two time ranges split a word into four individual canvas letters.
const mixed=(text,parts)=>({t:0,text,words:parts.map((text,i)=>({text,startTime:i,endTime:i+.7}))});
const mixedView=FeatureStage.create();
const split=mixed('مرحبا fine',['مرحبا','fi','ne']);
for(const time of [1.1,1.49,1.9,2.1,1.15]){
  const {ink,beat}=render(mixedView,piano,time,{paused:true,seek:4},[split,next]);
  const letters=ink.slice(1);
  assert.equal(letters.map(g=>g.text).join(''),'fine');
  assert.ok(letters.every((g,i)=>!g.rtl&&(!i||g.screenX>letters[i-1].screenX)),
    'split Latin word reads left to right in an Arabic line');
  assert.ok(letters.some(g=>Math.abs(g.screenX-beat.x*W)<1e-6));
}
const arabic=mixed('Blue مرحبا بكم',['Blue','مرحبا','بكم']);
const run=render(mixedView,piano,1.32,{paused:true,seek:5},[arabic,next]).ink;
assert.ok(run[1].rtl&&run[2].rtl&&run[1].screenX>run[2].screenX);
const block=mixed('Blue sky night',['Blue sky','night']);
const units=ListeningEngine.reveal(block,.1,next,'words',false).tokens.map((textContent,i)=>({
  ...element(),textContent,offsetParent:node,offsetLeft:i*55,offsetTop:i>=2?70:0,offsetWidth:50,offsetHeight:52
}));
for(const time of [.374,.42,.398]){
  const {ink,beat}=render(mixedView,piano,time,{paused:true,seek:6},[block,next]);
  close(beat.x*W,ink[0].screenX,'a timed space holds the last ink');
  close(beat.strength,0,'the gap has no vocal impulse');
  SceneVerse.frame(node,units,id,block,next,time,6,{},false);
  const point=SceneVerse.cue(id);
  assert.ok(point&&point.y<.61&&point.voice===0,'the preceding row stays lit through a timed space');
}
SceneVerse.clear();mixedView.destroy();
const longText='从山顶望见远处的灯火，回到渡口听见海浪还在轻轻拍岸';
const words=[...longText].map((text,i)=>({text,startTime:i*.5,endTime:i*.5+.28}));
const longLines=[{t:0,text:longText,words,trans:'The lights are still on across the bay'},{t:words.length*.5}];
const long=render(c,silk,0,{},longLines);
const {type}=c.pen.position;
assert.ok(type.main.length>1&&type.others.length>0);
assert.equal(long.ink.map(item=>item.text).join(''),longText);
const end=type.main[0].items.length;
for(const [time,i] of [[end*.5-.1,end-1],[end*.5,end],[end*.5+.2,end]]){
  const {beat,ink}=render(c,silk,time,{},longLines);
  close(beat.x*W,ink[i].screenX,'follow the real end of a wrapped row and its successor');
}
// A row break may move by just one word between sets. Interpolating
// individual letters would push that word through neighbours in both rows.
const large='从街角一直走到深蓝色的港湾，等晚霞把最后一班渡船送到对岸';
const bilingual=[{t:0,text:large,trans:'Where the last ferry meets the evening light',
  words:[...large].map((text,i)=>({text,startTime:i*.2,endTime:(i+1)*.2}))},{t:6}];
const draw=(view,id)=>view.render(host,id,{index:0,time:2.43,lines:bilingual,generation:2,revision:2,seek:1},
  {scale:1.4,translation:true,paused:true},{...geometry,inkW:350,inkH:401});
const source=FeatureStage.create(),dest=FeatureStage.create();
draw(source,piano);
const breaks=layer=>layer.pen.position.type.main.map(row=>row.items.length);
const oldWrap=breaks(source);
dest.continueFrom(source.pen);
draw(dest,silk);
assert.deepEqual(breaks(dest),oldWrap);
source.destroy();
for(let t=0;t<=216;t+=9){
  if(t)now+=9;
  draw(dest,silk);
  assert.equal(current.ink.map(i=>i.text).join(''),large);
  for(const [i,g] of current.ink.entries()){
    for(const h of current.ink.slice(0,i)){
      assert.ok(Math.abs(g.x-h.x)>=(g.width+h.width)*.49||Math.abs(g.y-h.y)>=g.size*.98,
        'overlapping '+g.text+' / '+h.text+' at '+t+'ms');
    }
  }
}
assert.notDeepEqual(breaks(dest),oldWrap,'fixture must change line wrapping');
dest.destroy();c.destroy();d.destroy();
console.log('[PASS] Wrapped lyric rests, seek lighting, reversal, pause, reduced motion and interlude');

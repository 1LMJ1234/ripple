'use strict';
// Scene-only changes keep the lyric box. Resize, controls, a new cue or
// a different optical plane must invalidate it, including during a pause.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const observers=[],pending=new Map(),handlers={},panes={},built=[],rendered=[];
let serial=0,reads=0,manual=false;
const noop=()=>{},listen=(name,fn)=>{handlers[name]=fn;};
const ctx={clearRect:noop,setTransform:noop};
function element(){
  return {
    children:[],classList:{contains:name=>name==='has-text'},hasAttribute:()=>false,checkVisibility:()=>true,
    style:{setProperty:noop,removeProperty:noop},dataset:{},getContext:()=>ctx,
    setAttribute:noop,after:noop,addEventListener:noop,
    left:140,getBoundingClientRect(){reads++;return {left:this.left,top:200,width:430,height:80,right:this.left+430,bottom:280};}
  };
}
const body={dataset:{scene:'night_radio',playerShell:'immersive',captionCover:'show'}};
const doc={body,createElement:element,addEventListener:listen,fonts:{addEventListener:listen},
  querySelector:()=>element(),getElementById:id=>panes[id]??=element()};
const env={document:doc,innerWidth:1200,innerHeight:800,devicePixelRatio:1.25,
  requestVisualPreview:noop,addEventListener:listen,getComputedStyle:()=>({fontSize:'36px'}),
  requestAnimationFrame(fn){pending.set(++serial,fn);return serial;},cancelAnimationFrame(n){pending.delete(n);},
  ResizeObserver:class{
    constructor(fn){this.changed=fn;this.observations=0;observers.push(this);}
    observe(){this.observations++;}
    disconnect(){}
  },
  LyricChoreography:require('../../../lyric-choreography'),
  SceneVerseScore:require('../../../scene-verse-score'),
  SceneVerseParticles:{draw:noop},LyricParticles:{custom:()=>manual},
  VerseSurface:{clear:noop,build(line,q){built.push({id:line.id,geo:line.geo,q});},render(line){rendered.push(line.id);}}
};
env.window=env;
for(const name of ['immersive-scenes','scene-viewport','scene-verse']){
  const filename=require.resolve('../../../'+name);
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),env,{filename});
}
const {SceneViewport:view,SceneVerse:verse}=env;
const player={scene:'night_radio',viewportWidth:1200,viewportHeight:800,activeView:'player'};
const room=id=>view.read({...player,scene:id});
const radio=room('night_radio'),count=reads;
assert.ok(radio.caption&&radio.sleeve);
assert.equal(room('forest_glow'),radio);
assert.equal(reads,count);
assert.equal(room('sleeve_exhibit').sleeve,null);
const hill=room('paper_hill');
assert.ok(hill.sleeve);
body.dataset.coverPlacement='above';
assert.notEqual(room('paper_hill'),hill);
view.space(0,280);
assert.equal(room('forest_glow').bounds.span,920);
const before=room('night_radio');
panes.focusLyric.left+=30;observers[0].changed();
assert.equal(room('night_radio').caption.x,before.caption.x+30);
assert.equal(view.read({...player,sceneViewing:true}).caption,null);

const node=element(),parent=element();
node.parentNode=parent;
const line={t:0,text:'灯与海',words:[...('灯与海')].map((text,i)=>({text,startTime:2*i,endTime:2*i+1.35}))};
const next={t:6,text:'风'};
let spans=[...line.text].map((textContent,i)=>({...element(),textContent,offsetParent:node,
  offsetLeft:i*40,offsetTop:0,offsetWidth:40,offsetHeight:50}));
const frame=(id,revision=1,quality=2)=>{
  body.dataset.scene=id;
  verse.frame(node,spans,id,line,next,1.08,revision,{},false,quality);
  assert.equal(verse.inspect().id,id);
  assert.equal(built.at(-1).id,id);
  assert.equal(rendered.at(-1),id);
  assert.equal(built.at(-1).q,quality);
  return built.at(-1).geo;
};
function flush(){for(const [k,fn] of pending){pending.delete(k);fn();}}
const g=frame('night_radio'),start=reads;
assert.equal(frame('forest_glow'),g,'change paint but retain measured cells');
assert.equal(reads,start);
assert.equal(observers[1].observations,2,'same nodes should not cause another initial observer callback');
const transition={target:parent,propertyName:'left'};
handlers.transitionrun({...transition,type:'transitionrun'});
const origin=verse.cue('forest_glow').x,oldCount=built.length;
node.left+=72;
assert.ok(Math.abs(verse.cue('forest_glow').x-origin-72/env.innerWidth)<1e-6);
assert.equal(built.length,oldCount,'moving the box must not rebuild the texture');
handlers.transitioncancel({...transition,type:'transitioncancel'});
node.left-=43;
assert.ok(Math.abs(verse.cue('forest_glow').x-origin-29/env.innerWidth)<1e-6);
flush();
const endReads=reads;
verse.cue('forest_glow');
assert.equal(reads,endReads,'no layout read once the move settles');
const n=built.length;
observers[1].changed();
body.dataset.scene='paper_hill';
flush();
assert.equal(built.length,n,'skip pending reflow belonging to a different scene');
node.left=310;
const moved=frame('paper_hill');
assert.notEqual(moved,g);
assert.equal(moved.left,310);
assert.ok(verse.cue('paper_hill').x>.25);
manual=true;
assert.equal(frame('night_radio'),moved);
assert.equal(verse.inspect().seeds,0);
const quality=frame('forest_glow',1,1);
assert.notEqual(quality,moved);
const seek=frame('night_radio',2,1);
assert.notEqual(seek,quality);
env.devicePixelRatio=2;
assert.equal(frame('paper_hill',2,1).dpr,1.75);
const last=built.at(-1).geo;
spans=[...spans];
assert.notEqual(frame('forest_glow',2,1),last);
node.left=18;
handlers['ripple:player-type']();flush();
assert.equal(built.at(-1).geo.left,18);
// A seek may clear the verse while the controls keep moving.
handlers.transitionrun({...transition,type:'transitionrun'});
verse.clear();
parent.getAnimations=()=>[{transitionProperty:'left',effect:{target:parent},playState:'running'}];
frame('forest_glow',3,1);
const anchor=verse.cue('forest_glow').x;
node.left+=63;
assert.ok(Math.abs(verse.cue('forest_glow').x-anchor-63/env.innerWidth)<1e-6,
  'an in-flight transition survives a seek');
handlers.transitionend({...transition,type:'transitionend'});flush();
parent.hasAttribute=k=>k==='data-overlong';
node.left-=58;
handlers.scroll({target:parent});flush();
assert.ok(Math.abs(verse.cue('forest_glow').x-anchor-5/env.innerWidth)<1e-6,'scrolling an overlong caption moves the anchor');
const steady=reads;
verse.cue('forest_glow');
assert.equal(reads,steady,'a stationary overflow caption needs no additional reads');
// A very short cue does not need glyph geometry. The next full verse
// still needs to discover a transition that started before reattachment.
verse.clear();
const quick={t:-.135,text:'灯'};
assert.ok(env.LyricChoreography.plan(quick,line).simple);
verse.frame(node,[spans[0]],'forest_glow',quick,line,-.03,4,{},false,1);
frame('forest_glow',4,1);
const transferred=verse.cue('forest_glow').x;
node.left+=47;
assert.ok(Math.abs(verse.cue('forest_glow').x-transferred-47/env.innerWidth)<1e-6,
  'defer transition discovery across a short first cue');
handlers.resize();verse.clear();flush();
assert.equal(verse.inspect(),null);
console.log('[PASS] Scene caption and viewport geometry, reflection refresh, seek, DPR and queued resize');

'use strict';
// Exercise the native gesture/clock controller without a compositor. Direct
// input and real-time decays may run even when the media clock is stopped.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const listeners=new Map();
let now=0,capture,contacts=0,cancels=0,draws=0,lyrics=null;
const host={
  addEventListener(name,fn){listeners.set(name,fn)},
  setPointerCapture(id){capture=id},
  hasPointerCapture(id){return capture===id},
  releasePointerCapture(id){assert.equal(capture,id);capture=null},
};
const c={canvas:{width:1480},save(){},restore(){},scale(){},drawImage(){}};
const world={
  window:{...host,SceneVerse:{cue:()=>lyrics}},
  innerWidth:1480,innerHeight:860,performance:{now:()=>now},
  document:{createElement(){return {getContext:()=>c}}}
};
vm.runInNewContext(fs.readFileSync(require.resolve('../../../immersive-scenes'),'utf8'),world);
const api=world.window.ImmersiveScenes;
api.install(host,()=>false,()=>{});
api.register(()=>Object.fromEntries(api.ids.map(id=>[id,()=>({
  draw(){draws++},
  interact(){contacts++},
  letGo(t,cancel){if(cancel)cancels++}
})])));
function send(type,x=240){
  listeners.get('pointer'+type)({pointerId:4,clientX:x,clientY:340,button:0,isPrimary:true,isTrusted:true,target:{}});
}
for(const id of api.ids){
  function frame(opts={},step=16){
    now+=step;
    assert.equal(api.render(c,id,{now,width:1480,height:860,intensity:1,score:{},...opts}),true);
    return api.inspect();
  }
  const pause={paused:true},quiet={reduced:true,interactionAllowed:false};
  const a=frame(),b=frame();
  assert(b.time>a.time&&!b.cue.live&&b.cue.hits===0);
  frame(pause);send('move');send('down');send('move',620);
  const touch=frame(pause);
  assert(touch.time===b.time&&touch.pressure>0&&capture===4);
  const first=frame(quiet),oldDraws=draws,n=contacts;
  assert(first.pressure===0&&first.time===touch.time&&capture===null);
  send('move',730);send('up',730);send('down',580);send('move',290);send('up',290);
  const still=frame(quiet,1700);
  assert(still.strokes===touch.strokes&&draws===oldDraws&&contacts===n);
  assert.equal(frame({reduced:true},2000).time,touch.time);
  assert.equal(frame({},2300).time,touch.time);
  const resume=frame();
  assert(Math.abs(resume.time-touch.time-.016)<1e-8);
  lyrics={x:.4,y:.7,progress:.6,phase:.4,voice:.74,ink:1};
  const sung=frame();
  assert(sung.cue.live&&sung.cue.hits===1);
  lyrics=null;
  for(let j=0;j<60;j++)frame();
  const instrumental=frame();
  assert(!instrumental.cue.live&&instrumental.cue.hits===1&&instrumental.cue.level===0);
  api.suspend();
}
assert.equal(cancels,api.ids.length);
console.log('[PASS] Seven sets keep their clock on pause and discard hidden input during reduced motion');

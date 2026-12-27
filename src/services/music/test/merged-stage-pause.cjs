'use strict';
// Exercise the production projector subscription with an isolated synthetic clock.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const src=path.resolve(__dirname,'../../..');
const model=require(path.join(src,'stage-view-model.js'));
const frames=[],health=[],listeners={},pending=new Map();
let deliver,now=0,serial=0,seq=0,ready=true,moving=false;
const page={
  innerWidth:880,innerHeight:526,devicePixelRatio:1,
  performance:{timeOrigin:1e6,now:()=>now},
  document:{
    hidden:false,querySelector:()=>null,querySelectorAll:()=>[],
    addEventListener:(event,cb)=>{listeners[event]=cb;}
  },
  addEventListener:(event,cb)=>{listeners[event]=cb;},
  requestAnimationFrame:cb=>{pending.set(++serial,cb);return serial;},
  cancelAnimationFrame:id=>pending.delete(id),
  ListeningStudio:{animating:()=>moving},
  StageViewModel:model,
  StageView:{
    configure:spec=>!!spec.style,
    frame:tick=>{frames.push(tick);return ready&&!page.document.hidden;},
    inspect:()=>({ready,frames:frames.length,time:frames.at(-1)?.time})
  },
  stageProjector:{subscribe:cb=>{deliver=cb;},report:value=>health.push(value)}
};
page.window=page;
vm.runInNewContext(fs.readFileSync(path.join(src,'stage-present.js'),'utf8'),page);
const flush=()=>{
  const work=Array.from(pending.values());
  pending.clear();
  for(const run of work)run();
};
const base={time:2,rate:1,seek:0,generation:2,revision:1,paused:true,seeking:false,
  score:model.score({energy:.2,groove:{mid:.1},story:{travel:.2}}),
  surtitles:model.caption({position:'top',size:115,mode:'translation'})};
const config={style:'silk_veil',generation:2,revision:1,visual:{qualityLevel:1},tuning:{particles:1}};
const issue=(patch={},snapshot=null,token=1)=>{
  now+=55;
  const tick=structuredClone({...base,at:1e6+now,seq:++seq,...patch});
  deliver({snapshot,tick,token});
};
function check(delta,label,patch={},snapshot=null,token=1){
  const prev=frames.length;
  issue(patch,snapshot,token);flush();
  assert.equal(frames.length-prev,delta,label);
}
check(1,'initial paused frame',{},config);
for(let i=0;i<28;i++){issue();flush();}
const repeats=frames.length-1;
console.log('28 paused heartbeats, extra frames:',repeats);
assert.equal(repeats,0);
assert.equal(pending.size,0);
assert.ok(health.at(-1).seq>=seq-3,'health reports follow latest accepted heartbeat');
check(0,'stale sequence ignored after suppressed frames',{seq:seq-1,time:12});
check(0,'wrong session ignored',{time:7},null,2);
check(0,'stale revision ignored',{revision:0,time:7},{...config,revision:0});
check(1,'same revision, changed stage',{}, {...config,style:'tide_reef'});
check(1,'same media time, changed text',{}, {...config,lines:[{t:0,text:'Synthetic'}]});
base.surtitles.size=160;
check(1,'font size');
base.surtitles.inset=12;
check(1,'safe inset');
base.surtitles.position='middle';
check(1,'caption position');
delete base.surtitles;
check(1,'automatic captions');
base.score.story.travel=.3;
check(1,'nested score');
check(0,'identical score');
base.seek++;
check(1,'seek revision');
base.time=4;
check(1,'new media position');
check(1,'seek start',{seeking:true});
check(1,'seek settled');
page.innerWidth=1024;
check(1,'width');
page.innerHeight=640;
check(1,'height');
page.devicePixelRatio=1.5;
check(1,'screen scale');
moving=true;check(1,'active transition');
moving=false;check(0,'transition settled');
ready=false;base.time=5;
check(1,'waiting for a resource');
ready=true;
check(1,'resource ready');
check(0,'stable after load');
page.document.hidden=true;
listeners.visibilitychange();
page.document.hidden=false;
listeners.visibilitychange();
flush();
assert.equal(frames.at(-1).seq,seq,'presentation restored when visible');
issue({time:7});issue({time:8});flush();
assert.equal(frames.at(-1).time,8,'latest packet wins while queued');
check(1,'resume',{paused:false});
assert.equal(pending.size,1);
now+=80;flush();
assert.ok(Math.abs(frames.at(-1).time-5.08)<1e-6,'media time interpolates on resume');
check(1,'pause again');
check(0,'second idle heartbeat');
issue({paused:false});
listeners.pagehide();
assert.equal(pending.size,0);
console.log('Projector pause, caption, viewport, seek, wake and resume checks passed.');

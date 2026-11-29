'use strict';
const assert=require('node:assert/strict'),A=require('../../../aurora-stage'),E=require('../../../listening-engine');
for(const t of [0,.01,5,200])for(const detail of [0,.6,1,1.5]){
  const field=A.streaks(t,.8,detail);assert.equal(field.length,Math.round(96*detail));assert.deepEqual(field,A.streaks(t,.8,detail));
  assert(field.every(p=>[p.x,p.y,p.fromX,p.fromY,p.width,p.alpha].every(Number.isFinite)&&p.alpha>=0&&p.alpha<=1));
}
const entryLines=[{t:0,text:'start'},{t:4,text:'next'}],begin=4-.65;
const poseA=E.stageCamera(entryLines,begin,1440,900),poseB=E.stageCamera(entryLines,begin+.001,1440,900);
assert(Math.hypot(poseB.x-poseA.x,poseB.y-poseA.y)<.0001,'camera begins with zero acceleration rather than a sudden push');
// Cover colour sampling ignores transparent, black and near-white pixels.
assert(Math.abs(A.dominant(new Uint8Array([255,0,0,255,0,0,0,255,255,255,255,255,0,255,0,0]),'x'))<.01);
assert.equal(A.dominant(new Uint8Array([0,0,0,255]),'same'),A.dominant([], 'same'));
for(const name of ['cover','boreal','sunset','iris'])for(const h of [0,120,270,359]){
  const palette=A.palette(name,h);assert.equal(palette.length,3);assert(palette.flat().every(x=>Number.isInteger(x)&&x>=0&&x<=255));assert(new Set(palette.map(c=>c.join(','))).size===3);
}
// One second of palette smoothing must not depend on the monitor refresh rate.
const smoothAt=fps=>{let value=0;for(let i=0;i<fps;i++)value=A.follow(value,1,1/fps,1.4);return value;};
assert(Math.abs(smoothAt(30)-smoothAt(144))<1e-10);
const l={t:2,text:'你👩‍🎤é听 music'},n={t:6};
for(const t of [1,2,2.1,3,5.99]){const f=A.glyphs(l,t,n);assert.equal(f.states.map(s=>s.text).join(''),l.text);assert(f.states.some(s=>s.text==='👩‍🎤'));assert(f.states.some(s=>s.text==='é'));assert(f.states.every(s=>s.alpha>=0&&s.alpha<=1&&s.glow>=0&&s.glow<=1));assert.deepEqual(f,A.glyphs(l,t,n));assert.equal(f.timed,false);}
assert(A.glyphs(l,5.99,n).states.every(s=>s.alpha===1&&s.glow===0));assert(A.glyphs(l,2.01,n,true).states.every(s=>s.alpha===1&&s.glow===0));
// Real word times retain multi-code-point graphemes and never reveal future words.
const timed={t:0,text:'👩‍🎤你好 world',words:[{text:'👩‍🎤你',startTime:0,endTime:1},{text:'好 ',startTime:1,endTime:2},{text:'world',startTime:2,endTime:4}]};
const f=A.glyphs(timed,1.5,{t:5});assert(f.timed);assert(f.states.filter(s=>['👩‍🎤','你','好',' '].includes(s.text)).every(s=>s.alpha===1));assert(f.states.filter(s=>/[world]/.test(s.text)).every(s=>s.alpha===0));
assert.equal(A.glyphs({...timed,words:[{text:'wrong',startTime:0,endTime:1}]},1,{t:5}).timed,false);
for(const duration of [.08,.12,.3,1,4])assert(A.glyphs({t:0,text:'中 English 👩‍🎤'},duration*.99,{t:duration}).states.every(s=>s.alpha===1));
// The camera remains spatially continuous, including rapid and duplicate lines.
for(const lines of [Array.from({length:60},(_,i)=>({t:i*3})),[{t:0},{t:.1},{t:.1},{t:.3},{t:1}]])for(const strength of [0,.65,1.3])for(const pace of [.35,.65,1.1])for(let i=1;i<lines.length;i++){
  const t=lines[i].t,a=E.stageCamera(lines,t-.000001,900,420,'aurora',strength,false,pace),b=E.stageCamera(lines,t+.000001,900,420,'aurora',strength,false,pace);
  if(strength)assert(Math.hypot(a.x-b.x,a.y-b.y)<.1);assert.deepEqual(b,E.stageCamera(lines,t+.000001,900,420,'aurora',strength,false,pace));
}
for(const t of [0,1,20,1e5])for(const e of [0,.5,1]){const mesh=A.ribbonMesh(t,e);assert.equal(mesh.length,784);assert(mesh.every(f=>Number.isFinite(f.z)&&f.points.every(p=>Math.abs(p.x)<3&&Math.abs(p.y)<3&&Number.isFinite(p.z))));for(let i=1;i<mesh.length;i++)assert(mesh[i].z<=mesh[i-1].z);}
const m0=A.ribbonMesh(0),m1=A.ribbonMesh(1);assert(Math.abs(m0[0].points[0].x-m1[0].points[0].x)>.01,'Sculpture visibly evolves within a second');
assert.deepEqual(A.cameraMotion(4,1,true),{x:0,y:0,roll:0,scale:1});assert.deepEqual(A.cameraMotion(4),A.cameraMotion(4));
const d=A.createDynamics(),base={dt:.016,time:0,track:'a',energy:.1,onset:.8,sequence:0,impact:1.15};d.step(base);let motion=d.step({...base,time:.016,sequence:1});assert.equal(motion.waves.length,1);assert(motion.pulse>0);assert.equal(d.step({...base,time:.032,sequence:1}).waves.length,1,'One onset cannot retrigger each frame');
for(let i=2;i<20;i++)assert(d.step({...base,time:i*.016,sequence:i}).waves.length<=4);
const held=d.step({...base,time:.32,paused:true});assert.deepEqual(d.step({...base,time:.32,paused:true}),held);assert.equal(d.step({...base,time:9,paused:true}).waves.length,0,'Seeking clears stale beat waves');assert.equal(d.step({...base,time:9,reduced:true}).pulse,0);

console.log('[PASS] Aurora cover sampling, bounded palettes, refresh-independent blending, Unicode/real-word reveal, rapid continuous camera, folded 3D mesh, real-onset deduplication and reduced motion');

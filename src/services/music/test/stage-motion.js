'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const E=require('../../../listening-engine'),D=require('../../../stage-direction'),M=require('../../../ui-motion');
const lines=Array.from({length:12},(_,i)=>({t:i*2,text:'歌词 '+i}));
for(const style of ['spotlight','duet','wave']){
 for(const time of [0,1.99,2,2.01,6,11,20]){
  const p=D.camera(lines,time,1000,600,style,.65,false,.65,'arc');
  assert(['x','y','angle','scale'].every(key=>Number.isFinite(p[key])));
  assert.deepEqual(p,D.camera(lines,time,1000,600,style,.65,false,.65,'arc'));
 }
 const a=D.camera(lines,4-1e-6,1000,600,style),b=D.camera(lines,4+1e-6,1000,600,style);
 assert(Math.hypot(a.x-b.x,a.y-b.y)<.01,'Media boundary stays continuous: '+style);
 const quiet=D.camera(lines,4.2,1000,600,style,.65,true);assert.equal(quiet.from,quiet.to);assert.equal(quiet.scale,1);
}
assert(E.stageAnchor(0,1000,600,'duet').x<0&&E.stageAnchor(1,1000,600,'duet').x>0);
const wave=D.glyphs(18,'wave',800,200,1);assert.equal(wave.length,18);assert(wave.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.angle)<=9));
assert.deepEqual(D.glyphs(0,'wave',800,200),[]);
for(const style of ['calm','fluid','vivid','invalid','__proto__','constructor',null]){const p=M.motionProfile(style);for(const key of ['hover','menu','exit','page','lyric','mode','artwork','scene'])assert(p[key]>0&&p[key]<=520);}
assert(M.motionProfile('calm').travel<M.motionProfile('vivid').travel);
const animations=[],element={animate(frames,options){const animation={frames,options,cancel(){}};animations.push(animation);return animation;}};
let cleaned=0;const animator=M.createAnimator(()=>({opacity:'.48',transform:'translateY(3px)'}));
animator.animate(element,{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'},200,()=>cleaned++,'rows');
const next=animator.animate(element,{opacity:0},{opacity:1,transform:'none'},200,()=>cleaned++,'rows',[{opacity:0,transform:'translateY(8px)',offset:0},{opacity:1,transform:'none',offset:1}]);
assert.equal(next.frames[0].opacity,'.48');assert.equal(next.frames[0].transform,'translateY(3px)');assert.equal(cleaned,1);
next.oncancel();assert.equal(animator.status().active,0);assert.equal(cleaned,2);
const tasks=[],commits=[],sandbox={window:{},motionAllowed:()=>true,document:{hidden:false,startViewTransition(callback){const task={callback,ready:Promise.resolve(),finished:Promise.resolve(),skipTransition(){this.skipped=true;}};tasks.push(task);return task;}}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../../room-experience.js'),'utf8'),sandbox);
for(let i=0;i<30;i++)sandbox.window.RoomExperience.transition(()=>commits.push(i));
tasks.slice().reverse().forEach(task=>task.callback());assert.deepEqual(commits,[29]);assert(tasks.slice(0,-1).every(task=>task.skipped));
console.log('[PASS] Three stage compositions, continuous media boundaries, motion profiles, custom-frame retargeting, external cancel cleanup and latest transition intent');

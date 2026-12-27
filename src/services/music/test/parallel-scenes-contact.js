'use strict';
// Use the real stage listener and a projected row, including a pointerup
// whose coordinates differ from the final pointermove.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const dynamics=require('../../../stage-dynamics');
let now=0,captured=null;
const events=new Map(),on=(name,fn)=>events.set(name,fn);
const host={
  addEventListener:on,
  setPointerCapture(id){captured=id;},
  hasPointerCapture(id){return id===captured;},
  releasePointerCapture(id){assert.equal(id,captured);captured=null;}
};
const world={window:{addEventListener:on},document:{addEventListener:on,hidden:false},
  performance:{now:()=>now},innerWidth:1200,innerHeight:840,StageDynamics:dynamics};
const file=require.resolve('../../../stage-contact');
vm.runInNewContext(fs.readFileSync(file,'utf8'),world,{filename:file});
const gesture=world.window.StageContact;
gesture.install(host,()=>false,()=>{});
function send(action,x,y,pointerId=8){
  const type='pointer'+action;
  events.get(type)({type,clientX:x*1200,clientY:y*840,pointerId,isPrimary:true,button:0,isTrusted:true,target:{}});
}
let stage='piano_action';
const sample=(extra={})=>gesture.sample(stage,{generation:4,seek:5,...extra},{motion:1});
const row=Array.from({length:12},(_,id)=>({id,x:.14+id*.06,felt:.16+id*.06,pitch:.06,top:.44,center:.6,bottom:.71}));
sample();gesture.keys(row);
send('down',.16,.17);
assert.equal(captured,null,'empty space cannot hit a key');
send('down',.16,.6);
assert.equal(captured,8);
now+=102;
send('move',.52,.6);
let strikes=sample().notes;
assert.equal(strikes.length,7,'sparse drag covers all crossed keys');
assert.ok(strikes.every((s,i)=>s.key===i&&(!i||s.seconds<strikes[i-1].seconds)));
gesture.keys(row.map(key=>({...key,id:key.id+20})));
assert.deepEqual(sample().notes,strikes,'camera motion cannot retarget a held note');
send('cancel',.52,.6,9);
assert.equal(gesture.inspect().down,true,'another pointer cannot cancel the drag');
sample({seek:6});
assert.equal(captured,null,'seeking releases capture');
assert.equal(gesture.active(),false);
// An idle hold cannot make subsequent crossings look two seconds old.
sample();gesture.keys(row);
send('down',.16,.6);
now+=2000;send('move',.52,.6);now+=85;
strikes=sample().notes.filter(s=>dynamics.strike(s.seconds-.085,1).lift>0);
assert.equal(strikes.length,6,'new notes still ring after a long hold');
assert.ok(strikes.every((s,i)=>s.key===i+1),'the held key does not hit twice');
send('cancel',.52,.6);
stage='tide_reef';sample();
send('down',.5,.19);
assert.equal(captured,null,'sky does not disturb the horizon');
send('down',.4,.512);
assert.equal(dynamics.pool(.4,.512,.1,1.6).y,.512);
assert.equal(sample().ripples.length,1);
now+=250;send('move',.5,.24);
assert.equal(sample().wet,false);
assert.equal(sample().ripples.length,1);
now+=200;send('move',.61,.74);
assert.equal(sample().wet,true);
now+=100;send('up',.69,.81);
const released=sample();
assert.equal(released.ripples.length,3);
assert.equal(released.x,.69);
assert.equal(released.y,.81);
now+=1231;assert.equal(sample(),null);
send('down',.38,.63);
now+=520;send('move',.38,.37);
now+=1070;send('move',.38,.63);
assert.equal(sample().ripples.at(-1).seconds,0,'returning to the same pool needs a new impact');
send('cancel',.38,.63);sample();
send('down',.44,.508);
now+=18;send('move',.468,.492);
now+=18;send('move',.503,.508);
assert.deepEqual(Array.from(sample().points,p=>p.y>=dynamics.waterline),[true,false,true],
  'preserve the break in the wake across both sides of the waterline');
assert.equal(sample().ripples.length,1,'a tiny bounce cannot produce a shower');
send('cancel',.503,.508);
for(const energy of [0,.3,.8,1]){
  const duration=(.21+.25*energy)/.98;
  const at=u=>dynamics.drop(.74,duration*u,energy,.7);
  assert.equal(at(0).height,0);
  assert.ok(at(.5).height>at(.25).height);
  assert.ok(Math.abs(at(.2).height-at(.8).height)<1e-9);
  assert.ok(at(.99).alpha<.01);
  assert.equal(at(1),null,'particle retired at impact');
}
stage='silk_veil';sample();
send('down',.83,.5);
now+=75;send('move',.71,.55);
now+=28;send('up',.68,.57);
assert.ok(sample().vx<0);
assert.equal(sample().x,.68);
// Vary only the sampling rate for the same 96 ms pull. A final
// one-pixel jitter after a long hold cannot revive the old velocity.
function drag(steps,hold=0){
  send('down',.82,.51);
  for(let i=1;i<=steps;i++){
    now+=96/steps;
    send('move',.82-i*.096/steps,.51+i*.048/steps);
  }
  now+=hold;
  send('up',.82-.096+(hold?1/1200:0),.51+.048);
  return sample();
}
const coarse=drag(3),fine=drag(16),held=drag(16,670);
assert.ok(Math.abs(coarse.vx-fine.vx)<.012,'sampling bias '+coarse.vx+' vs '+fine.vx);
assert.ok(Math.abs(coarse.vy-fine.vy)<.012,'vertical sampling bias');
assert.ok(Math.abs(held.vx)<.01,'stale velocity after a hold: '+held.vx);
assert.equal(sample({quiet:true}),null);
send('down',.81,.57);
assert.equal(gesture.active(),false,'reduced motion ignores re-entry');
console.log('[PASS] Projected keys, sparse drag, capture, waterline, droplet lifetime and final release');

'use strict';
// Device enumeration can precede sinkchange. Check bypass without polling or
// requesting input and without relying on a second event from the OS.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const A=require('../../../room-acoustics'),C=require('../../../room-correction');
const listeners=new EventTarget(),mediaDevices=new EventTarget(),doc=new EventTarget();
const history=[],stored=new Map(),changes=[];
const localStorage={getItem:key=>stored.get(key)||null,setItem(key,value){history.push(key);stored.set(key,value);}};
const context=Object.assign(new EventTarget(),{sinkId:'',sampleRate:48000});
const graph={output:{connect(){}},configure(plan,dry){this.active=!!plan;this.dry=dry;},inspect(){return {active:this.active,dry:this.dry};}};
const window=Object.assign(listeners,{ripple:{roomMic(){assert.fail('Unexpected permission request');}}});
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../../room-audio.js'),'utf8'),{
  document:doc,navigator:{mediaDevices},window,state:{},audio:new EventTarget(),localStorage,
  RoomAcoustics:A,RoomCorrection:{...C,create:()=>graph},AbortController,CustomEvent,setTimeout,clearTimeout
});
const route=(id,label)=>['default',id].map(deviceId=>({kind:'audiooutput',deviceId,groupId:id,
  label:deviceId==='default'?'Default':label}));
const desk=route('desk','Speakers'),phones=route('buds','Headphones');
const room=window.RoomAudio;
room.connect(context,{});
const speakers={device:'speakers',intensity:51,bass:3},headphones={device:'headphones',intensity:77,bass:23};
const before=JSON.stringify([speakers,headphones]);
room.configure(headphones);
room.stageDevice({prefs:speakers,effective:()=>speakers,monitor:on=>changes.push(on),commit(){assert.fail('unexpected commit');}});
room.outputsChanged(desk);
const bands=A.frequencies.map(()=>0);
const result={rate:48000,correction:bands,measured:bands,unstable:bands.map(()=>false),delay:[0,0],trim:[0,0],
  positions:[{arrival:0,level:0,channels:[{bands},{bands}]}],lateRatio:0};
const record={id:'mock',seat:'seat',selected:'voice',binding:room.describe().binding,result,profiles:A.proposals(result)};
assert.equal(record.binding,'speakers:desk');
for(const id of ['voice','live','cinema','neutral','only','dry','current']){
  room.preview(record,id);assert.equal(room.describe().graph.active,!['dry','current'].includes(id));
  assert.equal(room.describe().graph.dry,id==='dry');
}
room.cancel();room.stageDevice(null);
assert.equal(room.describe().type,'headphones');
assert.equal(history.length,0);
assert.equal(changes.at(-1),false);
room.configure(speakers);room.outputsChanged(desk);room.confirm(record);
assert.equal(room.describe().enabled,true);
room.bypass();assert.equal(room.describe().enabled,false);
room.revert();assert.equal(room.describe().enabled,true);
const count=history.length;
const snapshot=()=>{const s=room.describe();return {binding:s.binding,phones:s.phones,active:s.graph.active,preview:s.preview};};
room.preview(record,'live');room.outputsChanged(phones);
const whilePreview=snapshot();
room.cancel();
room.outputsChanged(phones);const onPhones=snapshot();
room.outputsChanged(desk);const back=snapshot();
room.outputsChanged([]);const missing=snapshot();
room.outputsChanged(desk);room.preview(record,'voice');room.outputsChanged(route('studio','Speakers'));
const switched=snapshot();
// The fixed endpoint disappearing must be idempotent. The UI may refresh
// enumeration on device events. Never restart such a loop.
mediaDevices.enumerateDevices=async()=>desk;
context.sinkId='desk';room.deviceChanged();
room.outputsChanged(desk);
let notifications=0;
doc.addEventListener('ripple:room',e=>{if(e.detail.type==='device')notifications++;});
for(let i=0;i<5;i++)room.outputsChanged(route('studio','Speakers'));
const detached=snapshot();
assert.equal(notifications,1);
assert.throws(()=>room.preview(record,'voice'),/device/);
assert.throws(()=>room.confirm(record),/device/);
room.outputsChanged(desk);
const attached=snapshot();
assert.ok(!detached.active && attached.active);
room.configure(headphones);
const restored=snapshot();
const writes=history.length-count;
console.log(JSON.stringify({whilePreview,onPhones,back,missing,switched,detached,attached,restored,writes},null,2));
assert.ok(!whilePreview.active && !whilePreview.preview && whilePreview.phones);
assert.ok(!onPhones.active && onPhones.phones);
assert.ok(back.active&&!back.phones);
assert.ok(!missing.active && missing.binding.endsWith(':unidentified'));
assert.ok(!switched.active && !switched.preview && switched.binding==='speakers:studio');
assert.ok(!restored.active && !writes);
assert.equal(JSON.stringify([speakers,headphones]),before);

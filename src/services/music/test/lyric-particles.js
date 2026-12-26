'use strict';
const assert=require('node:assert/strict');
const {defaults,resolve,paint,kinds,directions,timing,dom,clear}=require('../../../lyric-particles');
assert.equal(resolve(null),defaults);
assert.deepEqual(resolve({kind:'?',life:Infinity,density:NaN,direction:'x'}),defaults);
const draft={kind:'dew',direction:'out',size:-13,life:2425,density:143};
const a=resolve(draft);
assert.deepEqual(a,{kind:'dew',direction:'out',size:50,life:1600,density:145});
assert.ok(Object.isFrozen(a));
assert.equal(resolve(a),a);assert.equal(resolve({...draft}),a);
draft.life=0;assert.equal(resolve(draft).life,200);
const words={ranges:[{startTime:4.1},{startTime:5.25},{startTime:6}],timed:true,start:4,duration:3};
assert.equal(timing(words,1,3),5.25);
assert.equal(timing(words,3,6),5.25);
assert.ok(Math.abs(timing({...words,timed:false},2,3)-4.69)<1e-12);
function context(log){
  const stack=[];
  return new Proxy({globalAlpha:.68,save(){stack.push(this.globalAlpha)},restore(){this.globalAlpha=stack.pop()}},{
    get(obj,k){
      if(k in obj)return obj[k];
      return (...args)=>{
        for(const v of args)if(typeof v==='number')assert.ok(Number.isFinite(v),k);
        if(log)log.push([k,...args]);
        if(k.endsWith('Gradient'))return {addColorStop(){}};
      };
    }
  });
}
let trials=0;
for(const [kind] of kinds)for(const [direction] of directions)for(const q of [0,1,2]){
  const opt=resolve({kind,direction,density:180,size:200});
  const list=[];
  const c=context(list);
  for(const age of [-1,1,2,NaN,null])assert.equal(paint(c,42,38,opt,age,-5,false,q),0);
  const n=paint(c,42,38,opt,.36,290,true,q,1.8);
  assert.ok(n<=32);
  if(['off','auto'].includes(kind))assert.equal(n,0);
  else assert.ok(n>0);
  assert.equal(c.globalAlpha,.68);
  const replay=[];paint(context(replay),42,38,opt,.36,290,true,q,1.8);
  assert.deepEqual(list,replay);trials++;
}
let count=0;
const host={ownerDocument:{createElement(tag){
  assert.equal(tag,'canvas');count++;
  const c=context();
  return {parentElement:null,setAttribute(){},getContext(){return c},remove(){
    assert.equal(this.parentElement.canvas,this);
    this.parentElement.canvas=this.parentElement=null;
  }};
}}};
const spans=Array.from({length:80},()=>({
  textContent:'山',marked:false,canvas:null,
  setAttribute(){this.marked=true},removeAttribute(){this.marked=false},
  append(layer){assert.equal(this.canvas,null);layer.parentElement=this;this.canvas=layer}
}));
const wordPlan={start:0,duration:16,timed:true,ranges:spans.map((_,i)=>({startTime:i*.063}))};
const opt=resolve({kind:'silk',life:800});
for(const t of [.14,.27,.56,.67,1.37,1.48,2.34,4.37,4.13,.83]){
  assert.ok(dom(host,spans,wordPlan,t,opt));
  let active=0;
  for(const s of spans){assert.equal(s.marked,!!s.canvas);if(s.canvas)active++}
  assert.ok(active<=11&&active>0);assert.ok(count<=11);
}
assert.equal(dom(host,spans,wordPlan,10,opt),false);
assert.ok(spans.every(s=>!s.marked&&!s.canvas));
dom(host,spans,wordPlan,.41,opt,0);assert.equal(spans.filter(s=>s.canvas).length,4);
clear(host);assert.ok(spans.every(s=>!s.marked&&!s.canvas));
console.log('lyric particles passed',trials,'variants, 11 live surfaces maximum');

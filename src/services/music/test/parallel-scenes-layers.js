'use strict';
// Opaque full-frame canvases with a compositor alpha and a controlled frame clock.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync(require.resolve('../../../scene-transitions'),'utf8');
function run(seq,framesPerStep=1,alpha=.83){
 const frames=new Set(),handlers={},timers=new Map(),tape=[],disposed=new Set(),made=new Set();
 let id=0,now=0;
 function node(name='',feature){
   const elem={className:name,children:[],style:{},dataset:{feature},parentNode:null,hidden:false,
    setAttribute(){},get lastElementChild(){return this.children.at(-1)},
    append(child){child.remove();child.parentNode=this;this.children.push(child)},
    remove(){const p=this.parentNode;if(p){p.children.splice(p.children.indexOf(this),1);this.parentNode=null}},
    querySelector(selector){
      if(selector.includes('.feature-stage'))return this.children.find(n=>n.classList.contains('feature-stage')&&!n.hidden)||null;
      return null;
    },
    animate(){return {finished:new Promise(()=>{}),cancel(){},pause(){}}},
   };
   elem.classList={contains:name=>elem.className.split(' ').includes(name),add(name){if(!this.contains(name))elem.className+=' '+name}};
   return elem;
 }
 const host={addEventListener(k,fn){handlers[k]=fn}};
 const document={...host,createElement:()=>node()};
 const window={...host,UiMotion:{requestFrame(f){frames.add(f);return ()=>frames.delete(f)},timing(){return 280}},
   setTimeout(fn,delay){timers.set(++id,{fn,ts:now+delay});return id},clearTimeout(i){timers.delete(i)}};
 vm.runInNewContext(src,{document,window,performance:{now:()=>now},getComputedStyle(node){return {opacity:node.style.opacity??1}}});
 const api=window.SceneTransitions,stage=node('stage');
 function mount(value){const sheet=node('feature-stage',value);made.add(sheet);stage.append(sheet);return sheet}
 let current=mount(seq[0]);
 for(const dest of seq.slice(1)){
   const old=current; const before=stage.lastElementChild; if(before.className==='stage-layout-copy')before.style.opacity=String(alpha);
   const on=api.prepareStage(stage,true,{node:old,destination:dest,paint(){assert.ok(!disposed.has(old))},
     dispose(){assert.ok(!disposed.has(old));disposed.add(old);old.remove()}});
   assert.ok(on);current=mount(dest);api.startStage(stage,true,()=>true);
   for(let i=0;i<framesPerStep;i++){
     now+=16;for(const f of [...frames]){frames.delete(f);f(now)}
   }
   api.updateStageCue(dest,{text:dest},{time:now});
   const cover=stage.lastElementChild;
   assert.equal(cover.className,'stage-layout-copy');
   const layers=cover.children.map(n=>[n.dataset.feature,+n.style.opacity]);
   const visible=layers.filter(([,opacity])=>opacity>0).at(-1)?.[0]||dest;
   tape.push({to:dest,layers,visible,live:api.status().stageLiveLayers,frames:frames.size,timers:timers.size});
   assert.ok(frames.size<=1&&timers.size<=1&&api.status().stageLiveLayers<=2);
 }
 handlers.resize();api.cancel();
 assert.equal(disposed.size,made.size-1);
 assert.equal(api.status().stageLiveLayers,0);
 assert.equal(api.status().stageCopy,false);
 assert.equal(api.status().stageWaiting,false);
 assert.equal(frames.size+timers.size,0);
 return {seq,framesPerStep,tape,disposed:disposed.size,liveAfterCancel:api.status().stageLiveLayers};
}
// Composite the old opacity group from the top down. The new renderer
// is visible only where the departure group leaves room for it.
function visible(step,alpha=1) {
  const weights={};
  let left=alpha;
  for(const [feature,opacity] of [...step.layers].reverse()){
    assert.ok(opacity>=0 && opacity<=1);
    const amount=left*opacity;
    weights[feature]=(weights[feature]||0)+amount;
    left-=amount;
  }
  weights[step.to]=(weights[step.to]||0)+1-alpha+left;
  return weights;
}
for(const seq of ['ABCD','ABCA','ABCB','ABAB']){
  for(const alpha of [1,.95,.83,.75,.5,.31,.1,0]){
    const {tape}=run(seq,1,alpha);
    const before=visible(tape[1],alpha),after=visible(tape[2]);
    const top=Object.keys(before).sort((a,b)=>before[b]-before[a])[0];
    const label=seq+' at '+alpha+' on '+top;
    if(before[top]>.5)assert.ok(after[top]>=.5,label);
    if(seq!=='ABCD'){
      // On a reversal all three shares fit in two old layers plus the
      // new floor. The old floor must not be rendered twice.
      for(const id of Object.keys(before))
        assert.ok(Math.abs(before[id]-(after[id]||0))<.036,label+' '+id);
      assert.ok(!tape[2].layers.some(([id])=>id===tape[2].to));
    }
  }
}
console.log('[PASS] 32 interrupted concert handoffs, group opacity, reverse and disposal');

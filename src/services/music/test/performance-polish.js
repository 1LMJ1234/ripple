'use strict';
const assert=require('node:assert/strict');
const B=require('../../../list-batch-core'),{createLoader}=require('../../../deferred-modules'),L=require('../../../lyric-editor-core');
assert.deepEqual(B.page(420),{start:0,end:120,total:420,remaining:300});
assert.deepEqual(B.page(420,120),{start:120,end:180,total:420,remaining:240});
assert.equal(B.page(420,420).remaining,0);
assert.equal(B.page(1e9).total,B.MAX);
for(const bad of [NaN,Infinity,-8,undefined,'30'])assert.equal(B.page(bad).total,0);
const covered=[];let shown=0;while(shown<423){const p=B.page(423,shown);for(let i=p.start;i<p.end;i++)covered.push(i);shown=p.end;}
assert.deepEqual(covered,Array.from({length:423},(_,i)=>i));
assert.deepEqual(B.page(423,120),B.page(423,120));
const original=[{t:7,text:'第一句'},{t:null,text:'第二句'}],stamped=L.stamp(original,0,12),undone=L.undoStamp(stamped,1,original[0].t);
assert.equal(undone[0].t,7);assert.equal(stamped[0].t,12);assert.equal(L.undoStamp(L.stamp(original,1,14),2)[1].t,null);
assert.equal(L.undoStamp(stamped,0),stamped);assert.equal(L.undoStamp(stamped,8),stamped);
(async()=>{
 const calls=[],loader=createLoader({creative:['core','ui'],other:['core','other']},async file=>{calls.push(file);});
 const first=loader.load('creative');assert.equal(loader.load('creative'),first);await first;await loader.load('other');
 assert.deepEqual(calls,['core','ui','other']);assert.deepEqual(loader.inspect().pending,[]);
 let failed=true;const retryCalls=[],retry=createLoader({test:['core','ui']},async file=>{retryCalls.push(file);if(file==='ui'&&failed)throw Error('temporary');});
 await assert.rejects(retry.load('test'));failed=false;await retry.load('test');assert.deepEqual(retryCalls,['core','ui','ui']);
 await assert.rejects(retry.load('__proto__'));assert.deepEqual(retry.inspect().loaded,['test']);
 console.log('[PASS] Bounded list batches, ordered coalesced local modules, retry, and exact lyric stamp undo');
})().catch(error=>{console.error(error);process.exitCode=1;});

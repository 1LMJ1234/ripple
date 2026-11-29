'use strict';
const assert=require('node:assert/strict'),G=require('../../../surface-geometry');
for(const width of [320,560,1024,2560])for(const height of [480,620,1440])for(const edge of [12,16])for(const x of [0,width*.5,width-24])for(const y of [20,height*.5,height-24])for(const preferred of ['above','below']){
  const r=G.fit({left:x,right:x+24,top:y,bottom:y+24},{width:600,height:388},{width,height},{edge,preferred});
  assert(r.left>=edge&&r.top>=edge);assert(r.left+r.width<=width-edge+.001);assert(r.top+r.maxHeight<=height-edge+.001);assert(r.maxHeight>0);
}
assert.equal(G.fit({right:500,top:450,bottom:480},{width:200,height:200},{width:600,height:500}).placement,'above');
console.log('[PASS] Shared floating surfaces fit corners, short windows and narrow viewports without losing their anchor');

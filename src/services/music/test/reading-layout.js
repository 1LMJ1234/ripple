'use strict';
const assert=require('node:assert/strict');
const reader=require('../../../reading-layout.js');
const layouts=reader.modes.map(([id])=>id);
assert.equal(new Set(layouts).size,18);
assert.equal(layouts.filter(reader.full).length,6);
assert.equal(layouts.filter(reader.scenic).length,3);
assert.equal(reader.stamp(59.999),'00:59');
assert.equal(reader.stamp(60.15,2),'01:00.15');
assert.equal(reader.stamp(-.1),'00:00');
for(const layout of layouts.filter(reader.projected)){
  for(const [width,height] of [[340,167],[740,282],[1024,402],[2560,978]]){
    const dims=[32,96,524,240,75,124,62,34,99,62,30].map((h,i)=>({w:Math.min(width*.76,186+i*47),h}));
    for(let at=0;at<dims.length;at++){
      const rows=reader.arrange(layout,dims,at,width,height);
      const current=rows[at],axis=layout==='longroll'?'x':'y';
      // The vertical mask fades out the first and last five percent.
      const margin=axis==='y'?height*.05:0;
      assert(current.y-current.h*current.size*.5>=margin);
      assert(current.y+current.h*current.size*.5<=height-margin);
      assert.equal(current.opacity,1);
      const visible=rows.filter(r=>r.opacity>0).sort((a,b)=>a[axis]-b[axis]);
      for(let i=1;i<visible.length;i++){
        const a=visible[i-1],b=visible[i];
        assert(a[axis]+a.span*.5 < b[axis]-b.span*.5);
      }
    }
  }
}
console.log('Reading layouts verified');

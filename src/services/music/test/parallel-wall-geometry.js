'use strict';
const assert = require('node:assert/strict');
const wall = require('../../../queue-wall.js');
const close = (a, b) => assert.ok(Math.abs(a-b) < 1e-6, a + ' != ' + b);

const song = {id:'same'};
const slots = Array.from({length:5003}, (_, i) => ({trackId:song.id, queueEntryId:'slot-'+i}));
const tracks = new Map([[song.id, song]]);
const {all} = wall.project(slots, tracks, song, 'slot-0');
assert.deepEqual(all.map(e => e.queueEntryId), slots.map(s => s.queueEntryId));
assert.deepEqual(wall.project(slots.slice(0,1), tracks, song, 'slot-0'), {all:[],waiting:0});

for (const ordered of [true,false]) {
  const empty = wall.create(0,680,300,ordered);
  assert.deepEqual([empty.width, empty.height, empty.buckets], [0,0,0]);
  assert.equal(empty.nearest(0,{x:0,y:0}), null);
  assert.deepEqual(empty.nearby({x:0,y:0}), []);

  for (const [count,w,h] of [[9,899,420],[9,900,420],[10,920,419],[10,920,420]]) {
    const f = wall.create(count,w,h,ordered);
    assert.equal(f.finite, true);
    assert.equal(f.cols, ordered ? 6 : 5);
  }
  for (const [w,h] of [[360,39],[360,47],[470,89],[580,90],[580,219],[580,220],[430,540],[1216,514]]) {
    for (const count of [1,2,3,4,5,6]) {
      const f = wall.create(count,w,h,ordered);
      const tiles = f.nearby({x:0,y:0},1e4);
      assert.deepEqual(tiles.map(r=>r.index).sort((a,b)=>a-b), Array.from({length:count},(_,i)=>i));
      close(Math.max(...tiles.map(r=>r.y+r.height)), f.height);
      for (const r of tiles) {
        assert.ok(r.x>=0 && r.x+r.width<=w+1e-6);
        assert.ok(r.height<=h && r.height-r.footer-r.gap>0);
        if (h<220) {
          assert.equal(r.footer,0);
          assert.ok(r.width >= (h<90 ? 176 : 145));
        } else close(r.height-r.footer,r.width);
      }
    }
  }
}
for (const [count,w,h] of [[3,430,540],[8,1216,514]]) {
  assert.ok(wall.create(count,w,h,false).height<=h, 'avoid a scroll for a nearly fitting row');
}

// Compare actual slot, repeat and within-tile offset under the centre. A song
// id alone cannot distinguish any of the 5003 occurrences in this fixture.
function hit(f,c,w,h) {
  const x=w/2-c.x, y=h/2-c.y;
  const r=f.nearby(c).find(t=>t.x<=x && t.x+t.width>x && t.y<=y && t.y+t.height>y);
  assert.ok(r);
  return {index:r.index,repeat:r.tile,u:(x-r.x)/r.width,v:(y-r.y)/r.height};
}
const free=wall.create(all.length,1290,600,false);
for (const [x,y] of [[-1260.5625,-3520.33],[3027.5,301000.5],[-2842.5,-396445.75]]) {
  const camera={x,y};
  free.constrain(camera);
  const saved={...camera};
  assert.deepEqual(JSON.parse(JSON.stringify(saved)),{x,y});
  const before=hit(free,camera,1290,600);
  for (const [w,h] of [[620,360],[360,39],[891,499],[1920,1080],[1290,600]]) {
    const f=wall.create(all.length,w,h,false);
    f.constrain(camera,true);
    const once={...camera};
    f.constrain(camera);
    assert.deepEqual(camera,once);
    const after=hit(f,camera,w,h);
    assert.equal(all[after.index].queueEntryId,all[before.index].queueEntryId);
    assert.equal(after.repeat,before.repeat);
    close(after.u,before.u);
    close(after.v,before.v);
  }
  close(camera.x,x);
  close(camera.y,y);
  const changed={...saved};
  wall.create(all.length-1,620,360,false).constrain(changed);
  assert.equal(changed.x,x);
  assert.equal(changed.y,y);
  wall.create(all.length,1290,600,true).constrain(camera);
  const resized=wall.create(all.length,620,360,false);
  resized.constrain(saved);
  assert.equal(hit(resized,saved,620,360).index,before.index);
}

// Only the free wall fills the tail. Resizing to an exactly divisible grid
// may remove the filler but must keep its underlying slot.
const source=wall.create(5000,1290,600,false);
const filler=source.tile(source.cols-1,source.rows-1);
assert.ok(filler.index>=5000);
const c={x:645-filler.x-filler.width/2,y:300-filler.y-filler.height/2};
source.constrain(c);
assert.equal(source.nearest(filler.index%5000,c,true).index,filler.index);
const dest=wall.create(5000,620,360,false);
dest.constrain(c);
assert.equal(hit(dest,c,620,360).index,filler.index%5000);

for (const [w,h] of [[360,39],[1360,660],[3101,390],[3700,1916]]) {
  const f=wall.create(100000,w,h,false);
  for (const camera of [{x:0,y:0},{x:-2707.5,y:10088.75}]) {
    const visible=f.nearby(camera);
    assert.ok(visible.length>0 && f.nearby(camera,92).length<150);
    let area=0;
    for (const r of visible) {
      const left=r.x+camera.x,top=r.y+camera.y;
      const dx=Math.min(w,left+r.width)-Math.max(0,left);
      const dy=Math.min(h,top+r.height)-Math.max(0,top);
      assert.ok(dx>0 && dy>0,'no edge-only cells');
      area+=dx*dy;
    }
    close(area,w*h);
  }
  const grid=wall.create(100000,w,h,true);
  const end={x:1e8,y:-1e8};
  grid.constrain(end);
  assert.ok(grid.nearby(end).some(r=>r.index===99999));
  close(grid.height+end.y,h);
}
console.log('[PASS] Queue wall slots, viewport bounds, free-wall zoom and restore');

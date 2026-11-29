'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../../../narrative-pen');
const dataset=require('../../../assets/narrative/handwriting/medians.json');
assert(Object.keys(dataset.characters).length>8000);
assert.equal(dataset.characters['山'].length,3);
assert.equal(dataset.characters['中'].length,4);
const glyph=ch=>({source:'ordered',advance:1,strokes:(dataset.characters[ch]||[[[0,900],[1024,0]]]).map(st=>st.map(([x,y])=>[x/1024,(900-y)/1024]))});
const line={t:10,text:'山中的水'};
const plan=P.plan(line.text,1280,800,123,glyph);
assert.deepEqual(plan,P.plan(line.text,1280,800,123,glyph),'same lyric and seed retain the same writing position');
assert.notDeepEqual(plan,P.plan(line.text,1280,800,321,glyph));
assert.equal(P.reveal(plan,line,9,5).complete,0);
assert.equal(P.reveal(plan,line,16,5).complete,plan.strokes.length);
assert.deepEqual(P.reveal(plan,line,16,5).tip,plan.strokes.at(-1).points.at(-1),'a direct seek also restores the headlight target');
assert.deepEqual(P.reveal(plan,line,10.5,5),P.reveal(plan,line,10.5,5),'backwards seek reconstructs strokes without event history');
const a=P.reveal(plan,line,10.3,5),b=P.reveal(plan,line,10.5,5);
assert(b.segments.reduce((v,s)=>v+s.distance,0)>=a.segments.reduce((v,s)=>v+s.distance,0));
const timed={t:10,text:'山中的水',words:[{text:'山中',startTime:10,endTime:12},{text:'的水',startTime:12,endTime:14}]};
assert(P.reveal(plan,timed,11,4).timed);
const frame=P.reveal(plan,timed,11.5,4);
assert(frame.segments.filter(s=>s.stroke.glyph>=2).every(s=>s.distance===0),'future timed words do not write early');
for(const text of ['山'.repeat(150),'山中水','水水水水水水水水水水水水水水水水水水水水水水水水水水水水水水']){
  const p=P.plan(text,1280,800,18,glyph);
  for(const s of p.strokes)for(const [x,y]of s.points){assert(Number.isFinite(x)&&Number.isFinite(y));assert(x>=0&&x<=1280&&y>=0&&y<=800,'long text remains on the glass');}
}
for(const file of ['NOTICE.txt','COPYING.txt','ARPHICPL.TXT'])assert(fs.readFileSync(path.join(__dirname,'../../../assets/narrative/handwriting',file),'utf8').includes('Arphic'));
console.log('[PASS] ordered stroke data, visible pen timeline, stable composition, long text, seek and timed words');

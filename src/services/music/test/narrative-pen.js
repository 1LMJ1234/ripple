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


{
  const text='雾窗手写',options={finger:true,font:'finger'};
  const written=P.plan(text,1180,780,739,glyph,options);
  const original=P.plan(text,1180,780,739,glyph,{finger:true,font:'shared'});
  assert(original.strokes.every(s=>!s.contact),'shared type retains its original medians');
  assert.deepEqual(written,P.plan(text,1180,780,739,glyph,options));
  assert.equal(written.strokes.length,Array.from(text).reduce((n,ch)=>n+dataset.characters[ch].length,0));
  let bend=false;
  for(const s of written.strokes){
    const c=s.contact;
    assert(c.length>=5&&c.length<=49);
    assert(c.every(p=>Object.values(p).every(Number.isFinite)&&p.radius>0));
    assert.equal(c[0].elapsed,0);
    assert.equal(c.at(-1).elapsed,1);
    assert.equal(c.at(-1).d,s.length);
    for(let i=1;i<c.length;i++){
      assert(c[i].elapsed>c[i-1].elapsed&&c[i].d>c[i-1].d);
      bend||=Math.abs(c[i].elapsed-i/(c.length-1))>.013;
    }
    assert(c.at(-1).radius<c[Math.floor(c.length*.49)].radius,'release tapers each finger stroke');
    assert(c[0].radius<c[Math.floor(c.length*.49)].radius,'pressure builds after first contact');
  }
  assert(bend,'the tip takes more time to turn through corners');
  const lyric={t:11,text};
  const at=t=>P.reveal(written,lyric,t,4.56);
  assert(at(12.32).complete<written.strokes.length,'long strokes are visible on an untimed line');
  assert.equal(at(14.47).complete,written.strokes.length,'reader gets at least 24 percent of the line after writing');
  const synced={...lyric,words:[{startTime:11,text:'雾',endTime:12},{startTime:14,text:'窗手写',endTime:15}]};
  const held=P.reveal(written,synced,13,4.56);
  assert(held.timed&&held.segments.filter(s=>s.stroke.glyph>0).every(s=>s.progress===0),'a gap in word timing overrides natural motion');
  const saved=at(13.2);at(15.1);at(11.6);
  assert.deepEqual(at(13.2),saved,'scrubbing backward reconstructs the same finger trace');
  assert.deepEqual(at(16).tip,written.strokes.at(-1).points.at(-1));
  console.log('[PASS] finger pressure, taper, natural corner timing and seek reconstruction');
}

{
  const hand=require('../../../narrative-handwriting');
  const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const punctuation='.,!?。！？、，…：:《》’“”()「」+♡';
  const get=ch=>dataset.characters[ch]?glyph(ch):hand.penGlyph(ch,'finger');
  const options={finger:true,font:'finger'};
  for(const ch of letters+punctuation){
    const value=get(ch);
    assert.equal(value.source,'hand');
    assert(value.strokes.length&&value.advance>0);
    assert(value.strokes.every(points=>points.length>1&&points.flat().every(Number.isFinite)));
  }
  const mixed=P.plan('雨，5:20! I miss you.',896,560,61,get,options);
  assert(mixed.strokes.every(s=>s.contact?.length>=5)&&mixed.glyphs.every(g=>g.source==='space'||g.start<g.end));
  for(const ch of 'ij:!？')assert.equal(get(ch).strokes.length,2,ch+' retains the separate dot');
  assert.equal(get('…').strokes.length,3);
  const cue={t:1,text:'5:20',words:[{text:'5',startTime:1,endTime:2},{text:':20',startTime:3,endTime:4}]};
  const clock=P.plan(cue.text,896,560,12,get,options);
  assert(P.reveal(clock,cue,2.3,4).segments.filter(s=>s.stroke.glyph>0).every(s=>s.distance===0));
  const wrapped=P.plan('雾里见你。',336,540,12,get,{...options,size:48});
  const firstY=i=>wrapped.strokes.find(s=>s.glyph===i).points[0][1];
  assert.equal(wrapped.rows,2);
  assert(firstY(3)>firstY(2)+30&&Math.abs(firstY(4)-firstY(3))<41,'the stop stays on the same line as 你');
  assert.deepEqual(wrapped.glyphs.map(g=>g.textIndex),[0,1,2,3,4]);
  console.log('[PASS] Handwritten words, numbers, punctuation, line breaking and timed pauses');
}

{
  const vm=require('node:vm');
  const source=fs.readFileSync(path.resolve(__dirname,'../../../narrative-engine.js'),'utf8');
  const restore=fogged_car=>{
    const window={addEventListener(){}};
    const localStorage={getItem:key=>key==='ripple-narrative-v1'?JSON.stringify({fogged_car}):null};
    vm.runInNewContext(source,{window,localStorage,NarrativeCore:require('../../../narrative-core'),
      LyricPresentation:require('../../../lyric-presentation')});
    return window.NarrativeScenes.settings.fogged_car;
  };
  const old={fogFont:'shared',fontPreferencesVersion:1,fogWriting:'write',location:'coast',weather:.46};
  for(const previous of [undefined,{},old,{...old,fogWriting:'breathe'},{fogFont:'finger'}]){
    const prefs=restore(previous);
    assert.equal(prefs.fogFont,'finger');
    assert.equal(prefs.fontPreferencesVersion,2);
  }
  assert.equal(restore(old).location,'coast');
  assert.equal(restore(old).weather,.46);
  for(const font of ['wenkai','runningInk','font:modern','brush','sans','serif','mono']){
    assert.equal(restore({...old,fogFont:font}).fogFont,font);
  }
  assert.equal(restore({...old,fogWriting:'appear'}).fogFont,'shared');
  const changed={...restore(old),fogFont:'shared'};
  assert.equal(restore(changed).fogFont,'shared');
  console.log('[PASS] Glass font defaults migrate once and preserve explicit type, appearance and weather choices');
}

{
  const pane={left:0,top:0,width:900,height:600},samples=[],contact={};
  const emit=(x,p=.5)=>P.wipePoint(samples,contact,{clientX:x,clientY:230,timeStamp:x*4,pointerType:'pen',pressure:p},pane,5.2);
  assert(emit(110));assert(!emit(110.6),'ignore subpixel jitter');
  for(let x=115;x<180;x+=5)emit(x,.16);
  const soft=samples.at(-1).radius;
  for(let x=180;x<240;x+=5)emit(x,1);
  assert(samples.at(-1).radius>soft,'stylus pressure widens the trace');
  assert(!emit(-1));assert(emit(201)&&samples.at(-1).start,'reentering starts a new path');
  for(let i=0;i<1050;i++)emit(i%2?202:511);
  assert.equal(samples.length,P.traceLimit);
  assert(samples.every(p=>Number.isFinite(p.radius)&&p.radius>0&&p.radius<22));
  console.log('[PASS] Pressure sensitive glass traces cull jitter, respect edge exits, and cap retained samples');
}

'use strict';
const assert=require('node:assert/strict');
const search=require('../../../library-search');
const {locations}=require('../../../library-navigation');
const {nextIndex}=require('../../../browse-menu');
const shelf=locations(2);
assert.deepEqual(shelf.begin('songs',0),{top:0,limit:120});
assert.equal(shelf.begin('songs',()=>assert.fail('same list must not force layout'),240),null,'refresh preserves a live list');
assert.deepEqual(shelf.begin('albums',()=>8723.5,240),{top:0,limit:120});
assert.deepEqual(shelf.begin('songs',1743,50),{top:8723.5,limit:240});
assert.deepEqual(shelf.begin('albums',null,120),{top:1743,limit:120},'hidden viewport cannot erase saved scroll');
assert.deepEqual(shelf.begin('songs',1640,80),{top:8723.5,limit:240});
shelf.begin('artist',1818,130);shelf.begin('filter',43,160);
assert.deepEqual(shelf.begin('albums',55,140),{top:0,limit:120},'evict oldest');
shelf.clear();
assert.deepEqual(shelf.begin('artist',1200,800),{top:0,limit:120},'forget private keys');
assert.equal(nextIndex('ArrowUp',0,4),3);
assert.equal(nextIndex('ArrowDown',3,4),0);
assert.equal(nextIndex('Home',2,5),0);
assert.equal(nextIndex('End',2,5),4);
assert.equal(nextIndex('ArrowDown',1,6,2),3);
assert.equal(nextIndex('ArrowRight',5,6,2),5);
assert.equal(nextIndex('ArrowLeft',83,84,7,'column'),76);
assert.equal(nextIndex('ArrowUp',83,84,7,'column'),82);
assert.equal(nextIndex('Escape',1,4),-1);
assert.equal(nextIndex('End',0,0),-1);
const indexed=search.text(['夜航（Live ２０２６）','Ripple Artist','海边 / Session','Ambient']);
for(const query of ['Artist 夜航','ＬＩＶＥ 2026','session ambient','夜航（Live','ripple ARTIST'])assert(search.matches(indexed,search.terms(query)),query);
for(const query of ['live 2025','artist 不存在','夜航ripple'])assert(!search.matches(indexed,search.terms(query)),query);
assert.deepEqual(search.terms('  Live　live   ＬＩＶＥ '),['live']);
assert.deepEqual(search.terms(' / （） '),[]);
assert(search.matches(search.text(['AC/DC','Björk']),search.terms('acdc björk')));
assert(!search.matches(search.text(['abc','def']),search.terms('cde')),'terms cannot span unrelated metadata fields');
assert.equal(search.text([null,undefined]),'\u0001');
assert(search.matches(search.text(['Night 🌙','C++']),search.terms('🌙 c++')),'symbols remain searchable');
assert(!search.matches(search.text(['Day ☀']),search.terms('🌙')),'symbol-only queries do not become empty queries');
const {ranked}=require('../../../music-finder');
const sample=['山间暮色','未见','暮色列车','暮色','暮色的第一颗星','晚间暮色'].map((title,i)=>({
  title:search.fold(title),i,keys:search.text([title,i===1?'暮色':'旅人'])
}));
assert.deepEqual(ranked(sample,'暮色',search).map(o=>o.i),[3,2,4,0,5,1]);
assert.deepEqual(ranked(sample,'暮色 旅人',search).map(o=>o.i),[0,2,3,4,5]);
assert.deepEqual(ranked(sample,'',search),sample);
assert.deepEqual(ranked(sample,'光年',search),[]);
const tracks=Array.from({length:5000},(_,i)=>search.text([`曲目 ${i}`,`歌手 ${i%7}`,i===4510?'现场 Live 2026':'Studio']));
assert.deepEqual(tracks.map((text,i)=>search.matches(text,search.terms('live 歌手 2026'))?i:-1).filter(i=>i>=0),[4510]);
console.log('[PASS] library search: independent terms, version labels, NFKC, punctuation, field boundaries and all 5000 entries');

(async () => {
  const core=require('../../../lyric-library-core'), parser=require('../../../lyric-editor-core');
  const local={id:'a', local:true}, online={id:'qq:93', platform:'qq', remote:'93'};
  const records={ 'manual-lyric:a':{lrc:'[00:04.15]车站'}, 'local-match:a':{lrc:'[00:01]错版'} };
  const readers={
    offline:key=>records[key],
    confirmed:()=>({pure:true}),
    cached:key=>key==='qq-93'?{lrc:'[00:01]缓存'}:null
  };
  const [manual,cache,foreign,swapped]=await core.readBatch([local,online,{...online,platform:'navidrome'},{...online,id:'qq:94'}],readers);
  assert.equal(manual.origin,'manual');
  assert.equal(cache.origin,'cache');
  assert.equal(foreign,null);
  assert.equal(swapped,null);
  delete records['manual-lyric:a'];
  assert.deepEqual(await core.readBatch([local],readers),[null],'confirmed instrumental blocks automatic matches');
  assert.equal((await core.readBatch([local],{...readers,confirmed:()=>({lrc:'[00:02]已核对'})}))[0].origin,'confirmed');
  assert.equal((await core.readBatch([local],{...readers,confirmed:()=>null}))[0].origin,'matched');
  for (const flags of [{allowIndex:false},{expiresAt:10},{expired:true}]) {
    assert.deepEqual(await core.readBatch([online],{...readers,cached:()=>({lrc:'不允许',...flags})}),[null]);
  }
  await assert.rejects(core.readBatch(Array(core.BATCH+1).fill(local),readers));
  assert.equal(core.fold('ＮIGHT — Train！'), 'nighttrain');
  const [timed] = core.parse({lrc:'[00:03]备选',ylrc:'[1240,500](1240,500,0)火车'},parser);
  assert.equal(timed.text,'火车');
  assert.equal(core.start(timed,-200),1.04);
  assert.equal(core.start(timed,-3000),0);
  assert.equal(core.start(core.parse({lrc:'[ar:歌手]\n只有文本'},parser)[0],500),null);
  const tracks=Array.from({length:5000},(_,i)=>({id:'track-'+i,title:'重名',path:'fixture'}));
  let reads=0,hitCount=0;
  const index=new core.Index(batch=>{
    reads+=batch.length;
    assert.ok(batch.length<=core.BATCH);
    assert(!JSON.stringify(batch).includes('私人'));
    return batch.map(({id})=>id==='track-4022'?{lrc:'[00:04]私人，车站\n[00:06]私人车站'}:null);
  },parser);
  const options={current:()=>true,pause:()=>new Promise(resolve=>setImmediate(resolve)),publish:hits=>hitCount+=hits.length};
  await index.scan(tracks,'私人车站',options);
  assert.equal(reads,5000);
  assert.equal(hitCount,2);
  await index.scan(tracks,'车站',options);
  assert.equal(hitCount,4);
  assert.equal(reads,5000);
  index.invalidate('track-4022');
  await index.scan(tracks,'车站',options);
  assert.equal(reads,5001);
  tracks.splice(4022,1);
  await index.scan(tracks,'车站',options);
  assert.equal(hitCount,6);
  assert.equal(index.records.size,4999);
  let resume;
  const stale = new core.Index(()=>new Promise(resolve=>{resume=resolve;}),parser);
  const task=stale.scan(tracks,'车站',options);
  stale.invalidate();
  resume([{lrc:'[00:01]车站'}]);
  await task;
  assert.equal(stale.records.size,0,'stale async documents cannot repopulate a cleared index');
  assert.equal(hitCount,6);
  console.log('[PASS] lyric library: 5000 tracks, incremental reads, cancellation, permissions, priority, contexts and time offsets');
})().catch(error=>{console.error(error);process.exitCode=1;});

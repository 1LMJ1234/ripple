'use strict';
const assert=require('node:assert/strict');
const C=require('../../../source-catalog');
const M=require('../../../music-search-core');
const {createOpenSearch,lookup}=require('../source-open');
const {statusError}=require('../source-transport');
const pass=text=>console.log('[PASS] '+text);
const song=(platform,id='451',title='潮光手记')=>({platform,id,title,artist:'Ripple',duration:210});
function badges(){
  const t=song('netease');
  assert.equal(M.access(t),'pending');
  assert.equal(M.access(t,{},{failed:true,code:'LOGIN_REQUIRED'}),'login');
  for(const code of ['COPYRIGHT','VIP_REQUIRED','PERMISSION_DENIED','REGION_BLOCKED'])
    assert.equal(M.access(t,{},{failed:true,code}),'restricted');
  for(const duration of [209.99,212,206])assert.equal(M.access(t,{}, {duration}),'full');
  for(const duration of [30,52,94])assert.equal(M.access(t,{}, {duration}),'clip');
  for(const duration of [160,199,308])assert.equal(M.access(t,{}, {duration}),'uncertain');
  assert.equal(M.access(t,{}, {duration:Infinity}),'pending');
  for(const duration of [undefined,null,0,Infinity,'?'])
    assert.equal(M.access({...t,duration},{},{duration:210}),'unlisted');
  assert.equal(M.access(t,{},{duration:210,preview:true}),'clip');
  assert.equal(M.access({...t,preview:true},{},{duration:210}),'clip');
  assert.equal(M.access(song('qq','9','Foo (preview)')),'clip');
  assert.equal(M.access(song('kugou')),'login');
  assert.equal(M.access(song('kugou'),{logged:true}),'pending');
  for(const platform of C.openMusic){
    const item=song(platform);
    assert.equal(M.access(item),'catalog');
    assert.equal(M.access(item,{},{failed:true}),'failed');
    assert.equal(M.access(item,{},{duration:31}),'clip');
  }
  for(const k of Object.keys(C.sources)){
    if(!C.trackCatalogs.includes(k))assert.equal(M.access(song(k)),null);
  }
  assert.equal(M.access({...t,live:true}),null);
  const all=Object.fromEntries(C.trackCatalogs.map(k=>[k,[song(k),song(k),song(k,'10','其他作品')]]));
  all.qq.push(song('radio'));
  all.netease.push(null);
  const ordered=M.order(all,' 潮光手记 ',x=>M.access(x));
  assert.equal(ordered.length,C.trackCatalogs.length*2);
  assert.equal(new Set(ordered.slice(0,6).map(x=>x.platform)).size,6);
  assert.equal(ordered.at(-1).platform,'kugou');
  const versions={
    netease:['暮色','暮色 (Live)','暮色 (钢琴)','暮色 - 独奏'].map((title,i)=>song('netease',String(i),title)),
    qq:[song('qq','a','合辑中的暮色')],kugou:[song('kugou','b','暮色')]
  };
  assert.deepEqual(M.order(versions,'暮色',M.access).map(t=>t.platform),['netease','qq','netease','netease','netease','kugou']);
  versions.netease.push(song('netease','final','暮色'));
  assert.deepEqual(M.order(versions,'暮色',M.access).slice(0,3).map(t=>t.id),['0','final','a']);
  assert.deepEqual(M.order(versions,'暮色',()=> 'pending').slice(0,3).map(t=>t.id),['0','b','final']);
  pass('Comparable sources share the first screen without displacing exact titles or promoting unavailable versions');
  const same=[song('qq','1'),song('netease','1'),song('netease','2'),song('qq','3'),song('qq','4')];
  const attempts=new Map(),kind=t=>t.id==='3'?'login':'pending';
  assert.deepEqual(M.planChecks(same,kind,attempts),{items:[same[0],same[1],same[2]],retry:false,advanced:false});
  for(const [i,t] of same.slice(0,3).entries())attempts.set(M.identity(t),i);
  assert.deepEqual(M.planChecks(same,kind,attempts),{items:[same[4]],retry:false,advanced:true});
  assert.deepEqual(M.planChecks([song('qq','99')],kind,attempts),{items:[song('qq','99')],retry:false,advanced:false});
  attempts.set('qq:4',3);attempts.set('qq:1',4);
  assert.deepEqual(M.planChecks(same,kind,attempts),{items:[same[1],same[2],same[4]],retry:true,advanced:true});
  assert.deepEqual(same.map(M.identity),['qq:1','netease:1','netease:2','qq:3','qq:4']);
  pass('Duration batches advance per recording, skip unavailable entries and rotate failed requests without moving songs');
  assert(M.full('catalog')&&M.full('full')&&!M.full('pending')&&!M.full('clip'));
  const words=song('archive','b','Beethoven German Pronunciation');
  const symphony=song('commons','c','Ludwig van Beethoven - Symphonie 5');
  const style=song('audius','a','Passion I (Beethoven style)');
  const works=M.order({archive:[words],commons:[symphony],audius:[style]},'贝多芬',M.access);
  assert.deepEqual(works,[symphony,style,words]);
  assert.equal(M.access(words,{}, {duration:210}),'spoken');
  assert(!M.full(M.access(words)));
  assert.equal(M.access(song('audius','regular','The Interview')),'catalog');
  pass('Duration evidence keeps samples, public catalogues, unverified tracks, login and mismatched files distinct');
}
function loadedTrack(){
  // Exercise the renderer with a deterministic clock, including the expiry
  // task itself. A metadata probe must expire, a loaded track must not.
  const vm=require('node:vm'),fs=require('node:fs');
  const item=song('netease'),track={source:item.platform,onlineId:item.id,title:item.title,catalogDuration:item.duration};
  const other={...item,id:'252'},copy={...track,onlineId:other.id};
  const state={tracks:[track],current:0,audioQuality:'standard',trackSelectionGeneration:7,authFlow:{statuses:{}}};
  const audio={currentSrc:'stream://fixture/first',readyState:4,error:null,paused:true};
  let now=0,pending;
  const window={};
  const env={window,MusicSearchCore:M,SourceCatalog:C,state,audio,
    document:{querySelectorAll:()=>[]},Date:{now:()=>now},
    setTimeout:f=>{pending=f;return 1;},clearTimeout:()=>{pending=null;}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../../../music-search'),'utf8'),env);
  const search=window.MusicSearch;
  assert.equal(search.decoded({...track,catalogDuration:undefined,duration:54},54),'unlisted');
  assert.equal(search.decoded(track,210),'full');
  assert.equal(search.decoded(copy,210),'full');
  assert.equal(search.description(other),'已核整曲');
  now+=121000;pending();
  assert.equal(search.description(other),'核时长');
  assert.equal(search.description(item),'已核整曲');
  audio.currentSrc='stream://fixture/second';
  assert.equal(search.description(item),'核时长');
  audio.currentSrc='stream://fixture/first';
  state.trackSelectionGeneration++;
  assert.equal(search.description(item),'核时长');
  track.catalogPreview=true;
  assert.equal(search.decoded(track,210),'clip');
  now+=121000;pending();
  assert.equal(search.description(item),'试听');
  search.releasePlayback();
  assert.equal(search.description(item),'核时长');
  track.catalogPreview=false;
  search.decoded(track,210);
  state.audioQuality='lossless';
  assert.equal(search.description(item),'核时长');
  state.audioQuality='standard';
  search.resetChecks();
  assert.equal(search.description(item),'核时长');
  pass('A loaded stream retains its verified duration past two minutes, while other probes expire and stream, quality and account changes invalidate evidence');
}
async function races(){
  assert.deepEqual(C.mixed,['netease','qq','kugou']);
  assert(C.openMusic.every(id=>!C.mixed.includes(id)&&C.trackCatalogs.includes(id)));
  const stops=[],calls=[],old=[];
  const final={};
  let failure=true;
  const runner=M.create({
    request({query,source,operationId}){
      assert(C.mixed.includes(source)&&!C.isPrivate(source)&&!C.get(source)?.setup);
      calls.push({query,source,operationId});
      if(query==='stale')return new Promise(resolve=>old.push(()=>resolve({[source]:[song(source,'stale')]})));
      if(failure&&source==='qq')throw Error('offline');
      return Promise.resolve({[source]:[song(source),song('private')],notice:source==='kugou'?'notice':''});
    },
    cancel(id){stops.push(id);return Promise.resolve();}
  });
  let oldCount=0;
  const unanswered=runner.run('stale','a',()=>oldCount++);
  await runner.run('live','b',s=>{final.live=s;});
  old.forEach(fn=>fn());await unanswered;
  assert.equal(oldCount,1);
  assert.equal(stops.length,3);
  assert.equal(new Set(calls.map(r=>r.operationId)).size,6);
  assert.deepEqual(Object.keys(final.live.errors),['qq']);
  assert.equal(final.live.groups.netease.length,1);
  assert.equal(final.live.notes.kugou,'notice');
  failure=false;
  await runner.run('live','c',s=>{final.retry=s;},final.live);
  assert.equal(calls.length,7);
  assert.equal(calls.at(-1).source,'qq');
  assert.equal(final.retry.groups.netease,final.live.groups.netease);
  assert.equal(final.retry.groups.qq[0].platform,'qq');
  assert.equal(final.retry.notes.kugou,'notice');
  assert.deepEqual(final.retry.errors,{});
  await runner.run('    ','d',()=>assert.fail('empty query'));
  assert.equal(calls.length,7);
  pass('Public searches cancel every outstanding request, suppress late data, preserve successful results and retry only missing sources');
}
function wikimedia(){
  const info={url:'https://upload.wikimedia.org/test.ogg',descriptionurl:'https://commons.wikimedia.org/wiki/File:Test.ogg',
    mime:'audio/ogg',duration:197.02,extmetadata:{LicenseShortName:{value:'CC BY-SA 4.0'},Artist:{value:'<span>J. Doe &amp; Co</span>'}}};
  return {ns:6,pageid:771,title:'File:Chopin_Test.ogg',imageinfo:[info]};
}
async function commons(){
  const valid=wikimedia(),invalid=[
    {mime:'text/plain'},{url:'https://unlisted.example/a'},{url:'http://upload.wikimedia.org/test.ogg'},
    {duration:0},{duration:NaN},{duration:9000},{descriptionurl:'https://example.net/'},
    {extmetadata:{LicenseShortName:{value:'CC BY 4.0'}}},
    {extmetadata:{LicenseShortName:{value:'all rights reserved'},Artist:{value:'name'}}}
  ].map(x=>({...valid,imageinfo:[{...valid.imageinfo[0],...x}]}));
  const calls=[];
  const search=createOpenSearch({async json(raw){
    const req=new URL(raw).searchParams;
    calls.push(req);
    if(calls.length===1)return {error:{code:'cirrussearch-too-busy-error'}};
    return {query:{pages:[valid,...invalid,{},null]}};
  }});
  const result=await search('commons','肖邦');
  assert.equal(result.rows.length,1);
  assert.equal(result.rows[0].title,'Chopin Test');
  assert.equal(result.rows[0].artist,'J. Doe & Co');
  assert.match(result.rows[0].album,/CC BY-SA/);
  assert.match(result.notice,/繁忙/);
  assert.equal(calls[0].get('gsrsearch'),'filetype:audio Chopin');
  assert(!calls[1].has('generator')&&calls[1].has('pageids'));
  await search('commons','Chopin');
  assert.equal(calls.length,2,'public in-memory hit');
  for(const code of [401,403,404,429,451]){
    let count=0;
    const bad=createOpenSearch({json:async()=>{count++;throw statusError(code);}});
    await assert.rejects(bad('commons','贝多芬'),{status:code});
    assert.equal(count,1);
  }
  const c=new AbortController();c.abort();
  await assert.rejects(search('commons','肖邦',c.signal),{name:'AbortError'});
  await assert.rejects(search('constructor','肖邦'));
  assert.equal(lookup('夜空中的星'),'夜空中的星');
  pass('Commons validates audio type, licence, author, page, duration and host, honors cancellation and never retries a rate or access denial');
}
async function verse(){
  const good={id:'786cdfeb-90fe-445c-b834-6af938bd5837',title:'Ensemble',creator:'A. Name',category:'music',
    license:'by',license_version:'4.0',duration:125100,url:'https://prod-1.storage.jamendo.com/demo'};
  const results=[good,...[{mature:true},{is_sensitive:true},{creator:''},{license:'by-nc'},
    {category:'sound_effect'},{id:'wrong'},{duration:9000},{url:'https://audio.example/test'},
    {url:'https://prod-1.storage.jamendo.com:9000/test'}].map(row=>({...good,...row}))];
  const search=createOpenSearch({json:async url=>{
    assert.equal(new URL(url).searchParams.get('q'),'ambient');return {results};
  }});
  const {rows}=await search('openverse','氛围');
  assert.equal(rows.length,1);
  assert.equal(rows[0].duration,125.1);
  assert.equal(rows[0].pageUrl,'https://openverse.org/audio/'+good.id);
  assert.equal(rows[0].album,'Openverse · CC BY 4.0');
  pass('Openverse restricts music results to recognized media hosts and supported licences, preserves origin and converts duration units');
}
async function artwork(){
  const calls=[];
  const provider=require('../netease').createNeteaseProvider({http:{
    fetchJson:async(url,options)=>{
      calls.push(new URL(url));
      assert(!options.headers.Cookie);
      return {songs:[
        {id:8,album:{picUrl:'http://p1.music.126.net/cover.jpg'}},
        {id:9,album:{picUrl:'https://p1.music.126.net.other.net/cover.jpg'}},
        {id:12,album:{picUrl:'https://p1.music.126.net/other.jpg'}},
        {id:4,al:{picUrl:'https://p2.music.126.net/al.jpg'}}
      ]};
    }
  }});
  const result=await provider.detail({ids:['4','8','4','9']});
  assert.deepEqual(result.covers,{'8':'https://p1.music.126.net/cover.jpg','4':'https://p2.music.126.net/al.jpg'});
  assert.deepEqual(JSON.parse(calls[0].searchParams.get('ids')),[4,8,9]);
  assert.equal((await provider.detail({id:'8'})).picUrl,result.covers['8']);
  assert.deepEqual((await provider.detail({ids:['8']})).covers,{'8':result.covers['8']});
  for(const ids of [['4,8'],Array(13).fill('1'),['__proto__'],['8',32]])await assert.rejects(provider.detail({ids}));
  assert.equal(calls.length,1);
  pass('Search artwork batches and reuses only the requested public album covers without trusting arbitrary image hosts');
}
(async()=>{badges();loadedTrack();await races();await commons();await verse();await artwork();})().catch(err=>{console.error(err);process.exitCode=1;});

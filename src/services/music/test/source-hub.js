'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const C=require('../../../source-catalog');
const {createSourceHub}=require('../source-hub');
const {createMusicService}=require('..');
const {createTransport,endpoint,publicIP,discard,bytes,statusError}=require('../source-transport');
const {episodes,webdav,seconds}=require('../source-documents');
const {inferMime,rangeOf}=require('../source-streams');
const {parsePlaylist,extractAAC,openLive}=require('../source-hls');
const {createWindowsMedia}=require('../windows-media');
const {startServer}=require('./source-fixture');

function testCrypto(){
  const key=crypto.randomBytes(32);
  return {isEncryptionAvailable:()=>true,
    encryptString:s=>{
      const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);
      const ciphertext=Buffer.concat([c.update(s,'utf8'),c.final()]);
      return Buffer.concat([iv,c.getAuthTag(),ciphertext]);
    },
    decryptString:b=>{
      const d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
      d.setAuthTag(b.subarray(12,28));
      return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8');
    }
  };
}
const get=(url,range)=>new Request(url,{headers:range?{Range:range}:{}});
const binary=async res=>Buffer.from(await res.arrayBuffer());
const pass=message=>console.log('[PASS] '+message);

async function testStations(){
  const {stationSearch}=require('../source-public');
  let count=0;
  const err=status=>({json:async()=>{count++;throw statusError(status);}});
  const presets=await stationSearch(err(503),'精选');
  assert.equal(count,0);assert.equal(presets.rows.length,5);
  assert.ok(presets.rows.every(row=>row.live&&!row.duration&&row.lines.every(l=>l.url.startsWith('https://'))));
  const fallback=await stationSearch(err(503),'中文');
  assert.equal(fallback.rows.length,3);
  assert.equal(fallback.rows[0].lines.length,2);
  assert.match(fallback.notice,/暂时不可用/);
  const classic=await stationSearch({json:async()=>[]},'古典');
  assert.deepEqual(classic.rows.map(r=>r.title),['Radio Swiss Classic']);
  assert.match(classic.notice,/暂无结果/);
  await assert.rejects(stationSearch(err(503),'unknown radio'),{status:503});
  for(const status of [401,403,429,451]){
    count=0;
    await assert.rejects(stationSearch(err(status),'爵士'),{status});
    assert.equal(count,1);
  }
  const stop=new AbortController();
  await assert.rejects(stationSearch({json:async()=>{stop.abort();throw statusError(503);}},'国内',stop.signal),{name:'AbortError'});
  await assert.rejects(stationSearch(err(503),'精选',stop.signal),{name:'AbortError'});
  pass('Radio presets bypass directory lookup only on request or a matched transient failure, respecting access and aborts');
}
async function validateInput(){
  for(const key of ['__proto__','constructor','unknown','toString',[],{},null]) {
    assert.equal(C.has(key),false);assert.equal(C.isAdapter(key),false);assert.equal(C.destination(key,'abc'),'');
  }
  assert.deepEqual(C.publicSearch,['netease','qq','kugou']);
  for(const key of ['jellyfin','webdav','navidrome','direct','feeds'])assert.ok(C.isPrivate(key));
  for(const id of Object.keys(C.portals)){
    assert.ok(C.destination(id,'a'.repeat(149)+'😀').endsWith('%EF%BF%BD'));
    const target=new URL(C.destination(id,'世界 / ? & #'));
    assert.equal(target.protocol,'https:');assert.equal(target.hash,'');
    assert.ok(target.href.includes('%E4%B8%96'));
  }
  for(const [id,host] of [['netease','music.163.com'],['qq','y.qq.com'],['kugou','www.kugou.com']]){
    const link=new URL(C.destination(id,'风 & # 二'));
    assert.equal(link.protocol,'https:');assert.equal(link.hostname,host);
    assert(link.href.includes('%26%20%23'));assert.equal(C.destination(id,'   '),'');
  }
  assert(C.isExcerpt('qq',220,30));
  for(const args of [['podcast',2740,30],['netease',221,218],['netease',0,12],['qq',100,Infinity]])assert(!C.isExcerpt(...args));
  assert.equal(C.searchHint({platform:'kugou',qualities:['lossless']},{}),'登录后播放');
  assert.equal(C.searchHint({platform:'kugou',qualities:['lossless']},{logged:true}),'最高无损');
  assert.equal(!!C.get('studio').local,true);
  for(const ip of ['0.0.0.0','127.0.0.3','10.1.1.1','192.168.0.55','169.254.169.254','192.0.2.5','10.11.23.1','172.31.0.7',
    '::','::1','::ffff:127.0.0.1','fe80::1','fc00::2','2001:db8::5','198.18.0.1','224.0.0.1','100.64.1.8'])assert.equal(publicIP(ip),false,ip);
  for(const raw of ['file:///C:/Music','javascript:alert(1)','https://abc:pass@example.org','http://127.0.0.1','http://[::1]','https://a.local',
    'http://2130706433','http://a.internal/path','https://foo.lan','http://0x7f000001','http://198.19.0.1'])assert.throws(()=>endpoint(raw));
  assert.throws(()=>endpoint('http://music.example.org',{server:true}));
  assert.throws(()=>endpoint('https://cloud.example.org/drive/?token=x',{server:true}));
  assert.ok(endpoint('http://192.168.1.9:8096/local',{server:true}).href.endsWith('/local/'));
  assert.ok(endpoint('https://a.example.org/feed#part').href.endsWith('/feed'));
  assert.throws(()=>rangeOf('bytes=0-1,2-3'));
  assert.equal(rangeOf('bytes=23-'),'bytes=23-');
  assert.equal(inferMime(Buffer.from('<html>bad</html>'),'audio/mpeg'),'');
  assert.equal(inferMime(Buffer.from('fLaC'),'application/octet-stream'),'audio/flac');
  assert.equal(inferMime(Buffer.from('OggS'),'application/octet-stream'),'audio/ogg');
  await assert.rejects(()=>bytes(new Response('12345'),4));
  pass('Catalogue keys, fixed portal origins, network address gates, byte ranges and media signatures');

  const feed=episodes('<?xml version="1.0"?><rss><channel><title>雨 &amp; 雾</title>'+
    '<item><title><![CDATA[<first>]]></title><itunes:duration>01:13:47</itunes:duration><enclosure url="../take.mp3" type="audio/mpeg"/></item>'+
    '<item><title>duplicate</title><enclosure url="/take.mp3"/></item><item><title>bad</title><enclosure url="file://host/path"/></item>'+
    '<item><title>private</title><enclosure url="http://127.0.0.1/private"/></item></channel></rss>','https://radio.example.org/a/feed');
  assert.equal(feed.title,'雨 & 雾');assert.equal(feed.tracks.length,1);assert.equal(feed.tracks[0].duration,4427);
  const atom=episodes('<feed><title>Radio</title><entry><title>First</title><link rel="enclosure" type="audio/aac" href="track.aac"/></entry></feed>','https://feed.example.org/rss');
  assert.equal(atom.tracks[0].media,'https://feed.example.org/track.aac');
  for(const xml of ['<!DOCTYPE rss><rss/>','<rss><title>&oops;</title></rss>','<rss>'+'<n>'.repeat(55),'<html/>'])assert.throws(()=>episodes(xml,'https://example.org'));
  assert.throws(()=>webdav('<rss/>','https://example.org/'));
  assert.equal(seconds('3:26.4'),206.4);assert.equal(seconds('-8'),0);
  pass('Bounded RSS and Atom, malformed XML, duplicate enclosures, untrusted paths and durations');

  const url='https://radio.example.org/live.m3u8';
  const plain='#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:33\n#EXTINF:6.0,\npart1.aac\n#EXTINF:6.0,\npart2.aac';
  const index=parsePlaylist(plain,url);
  assert.equal(index.segments[0].seq,33);assert.equal(index.segments[1].url,'https://radio.example.org/part2.aac');
  assert.equal(parsePlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=96000\nlow.m3u8\n',url).next,'https://radio.example.org/low.m3u8');
  for(const line of ['#EXT-X-ENDLIST','#EXT-X-KEY:METHOD=AES-128,URI="key"','#EXT-X-MAP:URI="init"','#EXT-X-BYTERANGE:16@1']){
    assert.throws(()=>parsePlaylist(plain+'\n'+line,url));
  }
  assert.throws(()=>parsePlaylist(plain.replace('part1.aac','http://localhost/aac'),url));
  assert.throws(()=>extractAAC(Buffer.from('This is not a sample')));
  const adts=Buffer.from([0xff,0xf1,0x50,0x80,0x01,0x1f,0xfc,0x11]);
  let requests=0;
  const player=await openLive({request:async u=>{requests++;return new Response(u===url?plain:adts);}},url);
  const reader=player.body.getReader();
  assert.deepEqual(Buffer.from((await reader.read()).value),adts);
  await reader.cancel();
  assert.equal(requests,2);
  pass('HLS AAC, segment scoping, unsupported playlists, cancellation without speculative downloads');

  let manifest=0,part=0;
  const resilient=await openLive({request:async u=>{
    if(u===url){if(!manifest++)throw statusError(503);return new Response(plain);}
    if(!part++)throw statusError(404);
    return new Response(adts);
  }},url);
  assert.equal(manifest,2);assert.equal(part,2);
  await resilient.body.cancel();
  for(const status of [401,403,410,429,500]){
    let attempts=0;
    await assert.rejects(()=>openLive({request:async u=>{
      if(u===url)return new Response(plain);
      attempts++;
      throw statusError(status);
    }},url),e=>e.status===status);
    assert.equal(attempts,status===500?2:1);
  }
  const stop=new AbortController();
  let tries=0;
  await assert.rejects(()=>openLive({request:async()=>{
    tries++;setTimeout(()=>stop.abort(),20);throw statusError(503);
  }},url,stop.signal),{name:'AbortError'});
  assert.equal(tries,1);
  pass('HLS retries transient playlist and segment failures once, honors cancellation and stops on authorization or rate limits');
}
async function withVault(fn) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ripple-sources-test-'));
  const file=path.join(dir,'test.bin');
  const safeStorage=testCrypto();
  try{await fn({file,safeStorage,dir});}
  finally{
    if(fs.existsSync(file))fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
}
async function privateTest({file,safeStorage}){
  const server=await startServer();
  let hub=createSourceHub({file,safeStorage});
  try{
    const jelly=server.credentials('jellyfin'),drive=server.credentials('webdav');
    await assert.rejects(hub.configure({...jelly,password:'wrong'}),/账号/);
    await assert.rejects(hub.configure({...drive,server:server.base+'redirect/'}),/跳转/);
    assert.equal(server.log.some(row=>row.command.includes('destination')),false);
    assert.deepEqual(hub.status().connected,{});
    await hub.configure(jelly);
    await hub.configure(drive);
    const safe=async rows=>{
      for(const phrase of [server.password,server.token,jelly.username,server.base,'/drive/','/jelly/']){
        assert.ok(!JSON.stringify(rows).includes(phrase),phrase);
        assert.ok(!fs.readFileSync(file).includes(Buffer.from(phrase)));
      }
    };
    await safe(hub.status());
    for(const platform of ['webdav','jellyfin']){
      const term=platform==='webdav'?'钢琴':'月照';
      const {rows}=await hub.search(platform,term);
      assert.equal(rows.length,1);
      const [track]=rows;
      await safe(rows);
      assert.equal(track.title,platform==='jellyfin'?'月照海岸':'Evening light');
      const prepared=await hub.stream(track);
      assert.equal(prepared.remembered,true);await safe(prepared);
      const audio=await hub.proxy(get(prepared.url,'bytes=0-'));
      assert.equal(audio.status,206);
      assert.deepEqual(await binary(audio),server.tone);
      const slice=await hub.proxy(get(prepared.url,'bytes=310-327'));
      assert.equal(slice.headers.get('content-range'),'bytes 310-327/'+server.tone.length);
      assert.deepEqual(await binary(slice),server.tone.subarray(310,328));
      if(track.coverUrl)assert.deepEqual(await binary(await hub.proxy(get(track.coverUrl))),server.picture);
      const other=prepared.url.replace(platform,platform==='webdav'?'jellyfin':'webdav');
      assert.equal((await hub.proxy(get(other))).status,404);
      assert.equal((await hub.proxy(new Request(prepared.url,{method:'POST'}))).status,404);
      hub.dispose();hub=createSourceHub({file,safeStorage});
      assert.equal((await hub.stream(track)).url,prepared.url);
      await assert.rejects(hub.configure({...server.credentials(platform),password:'bad'}));
      assert.ok(hub.status().connected[platform]);
      await hub.disconnect(platform);
      assert.equal((await hub.proxy(get(prepared.url))).status,404);
      await assert.rejects(hub.stream(track),/已失效/);
    }
    assert.deepEqual(hub.status().connected,{});
    assert.ok(server.log.some(x=>x.search==='月照'));
    assert.ok(server.log.every(x=>x.auth));
    const copy=fs.readFileSync(file);
    const locked=createSourceHub({file,safeStorage:testCrypto()});
    assert.ok(locked.status().locked);
    await assert.rejects(locked.configure(drive),/无法解开/);
    assert.deepEqual(fs.readFileSync(file),copy);
    locked.dispose();
    pass('Real local Jellyfin & WebDAV fixtures: login, token, Basic, scoped scans, streams, seek, logout, encrypted restart and rejection');
  }finally{hub.dispose();await server.close();}
}

async function publicTest({file,safeStorage,dir}){
  const calls=[];
  const tiny=Buffer.from('ID3'+'.'.repeat(1024));
  const page='https://media.example.org/song.mp3?signature=demo-sign-xyz';
  const personal='https://stream.example.org/demo.mp3?key=secret-only-here';
  const count=url=>calls.filter(r=>r.url===url).length;
  const gateway=async function(raw,options={}){
    const u=new URL(raw),url=u.href;
    calls.push({url,signal:options.signal,method:options.method||'GET',range:options.headers?.Range});
    const json=body=>new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
    if(u.pathname==='/v1/tracks/search') {
      if(u.searchParams.get('query')==='cancel')return new Promise((_,no)=>{
        options.signal.addEventListener('abort',()=>no(options.signal.reason),{once:true});
      });
      const data={title:'Test',artist:'name',user:{name:'Artist'},id:'ok1',access:{stream:true},duration:90,permalink:'/example/name'};
      return json({data:[data,{...data,id:'denied',access:{stream:false}},{...data,id:'gated',is_stream_gated:true},
        {...data,id:'removed',is_delete:true},{...data,id:'private',is_unlisted:true},{...data,id:'unavailable',is_available:false}]});
    }
    if(u.pathname==='/v1/tracks/ok1/stream'&&u.host==='api.audius.co')throw Error('simulated transient failure '+page);
    if(u.pathname==='/v1/tracks/ok1/stream'||url===page||url===personal||u.pathname==='/download/item/take.mp3'){
      return new Response(tiny,{headers:{'Content-Type':'audio/mpeg','Content-Length':String(tiny.length)}});
    }
    if(u.pathname==='/advancedsearch.php'){
      const licenseurl='https://creativecommons.org/publicdomain/mark/1.0/';
      return json({response:{docs:[{identifier:'item',licenseurl},{identifier:'restricted',licenseurl},{identifier:'unknown',licenseurl:'https://creativecommons.org/licenses/by/4.0/'}]}});
    }
    if(u.pathname.startsWith('/metadata/')){
      return json({metadata:{'access-restricted-item':String(u.pathname.includes('restricted'))},
        files:[{name:'take.mp3',title:'song',artist:'artist',length:'12'},{name:'no.mp3',private:true,length:'120'},{name:'../no.mp3',length:'120'}]});
    }
    if(u.pathname==='/search')return json({results:[{trackName:'First',collectionName:'show',trackId:131,collectionId:1515,episodeUrl:page,trackTimeMillis:123000},
      {trackName:'Bad',episodeUrl:'http://127.0.0.1/admin'}]});
    if(u.pathname==='/lookup')return json({results:[{feedUrl:'https://radio.example.org/rss?auth=only-vault'}]});
    if(u.pathname==='/rss')return new Response('<rss><channel><title>Podcast</title><item><title>First</title><enclosure type="audio/mpeg" url="'+page+'"/></item></channel></rss>');
    if(u.pathname==='/v3.0/tracks/')return json({headers:{status:u.searchParams.get('client_id')==='personalId123'?'success':'fail'},
      results:[{id:15,name:'First',artist_name:'Artist',audio:page,duration:200,shareurl:'https://www.jamendo.com/track/15'}]});
    if(u.pathname==='/json/stations/search'){
      const item={name:'Station',homepage:'https://radio.example.org',stationuuid:'72984955-1b47-4095-abfe-3afdd31d957e',lastcheckok:1,codec:'MP3',countrycode:'CN',languagecodes:'zh',tags:'news,talk',url:'https://audio.example.org/unavailable.mp3'};
      return json([item,{...item,stationuuid:'72394955-1b47-4095-abfe-3afdd31d957e',url:page},{...item,lastcheckok:0},{...item,url:'https://127.0.0.1/audio'}]);
    }
    if(u.pathname==='/bad.mp3')return new Response('<html>not an audio stream</html>',{headers:{'Content-Type':'audio/mpeg'}});
    throw new Error('provider exception '+personal);
  };
  const transport=createTransport(gateway);
  const hub=createSourceHub({file,safeStorage,transport});
  const denied=()=>{throw Error('Unexpected fallback to another service');};
  const service=createMusicService({catalog:hub,cacheDir:dir,getCookies:denied,cookieHeaderFor:denied,fetchImpl:denied});
  try{
    const pending=new AbortController();
    const search=service.search({source:'audius',query:'cancel'},{signal:pending.signal});
    pending.abort();
    await assert.rejects(search,{name:'AbortError'});
    assert.deepEqual((await service.search({source:'jellyfin',query:'local secret'})).jellyfin,[]);
    assert.ok(!calls.some(c=>decodeURIComponent(c.url).includes('secret')));
    const first=hub.status().original;
    const studio=await service.search({source:'studio'});
    assert.deepEqual(studio.studio,[first]);
    assert.ok((await service.lyric(first)).lrc.startsWith('[00:00.'));
    const local=await service.stream(first);
    assert.equal((await binary(await hub.proxy(get(local.url,'bytes=0-3')))).toString(),'fLaC');
    assert.equal((await hub.proxy(get(local.url,'bytes=99999999-'))).status,416);
    assert.equal((await binary(await hub.proxy(get(local.url,'bytes=-5')))).length,5);
    assert.equal((await hub.proxy(get(first.coverUrl))).headers.get('content-type'),'image/jpeg');
    assert.equal((await service.cover(first.coverUrl)).url,first.coverUrl);
    pass('Offline original, embedded word timing, image proxy, valid and invalid seeks');

    const saved=await hub.configure({platform:'direct',url:personal,live:false,title:'Mine'});
    assert.equal(saved.saved.length,1);
    await assert.rejects(hub.configure({platform:'direct',url:'https://media.example.org/bad.mp3'}),/可解码/);
    await assert.rejects(hub.configure({platform:'direct',url:'https://unknown.example.org/'}),e=>!e.message.includes('secret-only'));
    assert.equal(hub.status().saved.length,1);
    await assert.rejects(hub.configure({platform:'jamendo',client:'invalidId'}),/未授权/);
    await hub.configure({platform:'jamendo',client:'personalId123'});
    const toForget=[];
    for(const key of ['audius','archive','radio','jamendo','direct','podcast','feeds']){
      const result=await service.search({source:key,query:key==='direct'||key==='feeds'?'':'example'});
      assert.equal(result[key].length,1,key+' '+JSON.stringify(result.errors));
      const row=result[key][0];
      assert.ok(!JSON.stringify(row).includes('signature='));
      assert.ok(!JSON.stringify(row).includes('secret-only'));
      assert.ok(/^[a-f0-9]{32}$/.test(row.id));
      assert.equal(hub.origin(key,[row.id]),'');
      assert.equal((await service.lyric(row)).lrc,'');
      if(key==='audius')assert.equal(hub.origin(key,row.id),'https://audius.co/example/name');
      if(key==='radio'){
        assert.equal(row.artist,'中国 · 中文');
        assert.equal(row.album,'新闻、谈话');
      }
      if(key==='podcast'){
        assert.ok(row.canSubscribe);
        const subscribed=await hub.configure({platform:'feeds',episodeId:row.id});
        assert.ok(!JSON.stringify(subscribed).includes('only-vault'));
      }
      const old=calls.length;
      assert.ok((await service.stream(row,{preflight:true})).skipped);
      assert.equal(old,calls.length);
      const resolved=await service.stream(row);
      assert.ok(resolved.remembered);
      assert.equal(resolved.url,'stream://catalog/audio/'+key+'/'+row.id);
      const requests=calls.length,first=count(page);
      const data=await hub.proxy(get(resolved.url,'bytes=0-'));
      assert.equal(data.status,200,key);
      assert.deepEqual(await binary(data),tiny);
      assert.equal(calls.length,requests,'reuse the authenticated and inspected response');
      assert.equal(count(page),first);
      if(row.live)assert.equal(data.headers.has('Content-Length'),false);
      assert.ok(hub.pin(key,row.id));
      if(C.isPrivate(key))toForget.push([key,resolved.url]);
    }
    assert.ok(calls.some(c=>c.url.includes('discoveryprovider.audius.co/v1/tracks/ok1/stream')));
    assert.ok(calls.filter(r=>r.url.includes('/v3.0/tracks/')).length>=4);
    assert.ok(!calls.some(c=>c.url.endsWith('/metadata/unknown')));
    assert.equal((await service.stream({platform:'radio',id:'untrusted'})).code,'NOT_FOUND');
    // A second station or feed must never cut off an unrelated live reader.
    for(const platform of ['direct','feeds']){
      const keep=hub.status().saved.find(e=>e.platform===platform);
      const record=(await hub.search(platform,'',{folder:keep.id})).rows[0];
      const ready=await hub.stream(record);
      const original=calls.at(-1);
      const media=original.url;
      assert.ok(!original.signal.aborted);
      const alternate=await hub.configure(platform==='direct'
        ?{platform,url:page,title:'Second',live:true}
        :{platform,url:'https://radio.example.org/rss?show=two'});
      assert.ok(!original.signal.aborted);
      await hub.disconnect(platform,alternate.selected);
      assert.ok(!original.signal.aborted);
      const before=count(media);
      assert.deepEqual(await binary(await hub.proxy(get(ready.url,'bytes=0-'))),tiny);
      assert.equal(count(media),before,'an unrelated removal retains the first inspected connection');
      const retest=await hub.stream(record);
      const current=calls.at(-1);
      await hub.disconnect(platform,keep.id);
      assert.ok(current.signal.aborted,'the removed entry stops its own reader');
      assert.equal((await hub.proxy(get(retest.url))).status,404);
    }
    pass('Independent feed and direct lifetimes, reused sockets, targeted revocation and stale link rejection');
    for(const entry of hub.status().saved)await hub.disconnect(entry.platform,entry.id);
    for(const [,url] of toForget)assert.equal((await hub.proxy(get(url))).status,404);
    for(const secret of ['secret-only-here','only-vault','personalId123','demo-sign-xyz'])assert.ok(!fs.readFileSync(file).includes(secret));
    pass('7 adapters: playback rights, directory filters, per-station retry, subscription validation, queue, encryption and cancellation');
  }finally{hub.dispose();}
}
async function windowsTest(){
  let time=0,called=0;
  const key='b'.repeat(64);
  const api=createWindowsMedia({platform:'win32',clock:()=>time,run:async action=>{
    called++;
    return {ok:true,rows:[{key,name:'Spotify.exe',state:action==='pause'?'Paused':'Playing',count:1,play:action==='pause',pause:action!=='pause'},
      {key:'a'.repeat(64),name:'browser.exe',state:'Paused',count:2,play:true}]};
  }});
  for(const action of ['pause','open','stop'])assert.equal((await api.request(action,key)).ok,false);
  assert.equal(called,0);
  const devices=await api.request('list');
  assert.equal(devices.rows[0].name,'Spotify');
  assert.equal(devices.rows[1].duplicate,true);
  assert.ok(!(await api.request('play','a'.repeat(64))).ok);
  assert.ok(!(await api.request('next',key)).ok);
  assert.ok((await api.request('pause',key)).ok);
  time=120001;
  assert.ok(!(await api.request('play',key)).ok);
  assert.equal(called,2);
  pass('Windows transport controls require a recent, unique session supporting that command');
}
(async()=>{
  await validateInput();
  await testStations();
  await withVault(privateTest);
  await withVault(publicTest);
  await windowsTest();
})().catch(error=>{console.error(error);process.exitCode=1;});


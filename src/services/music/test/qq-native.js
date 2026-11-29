'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createQQNative}=require('../../qq-native');
const {createQQProvider}=require('../qq');
const response=data=>new Response(JSON.stringify(data));
(async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'ripple-native-test-')),encrypted=[];
 const storage={isEncryptionAvailable:()=>true,encryptString:s=>{encrypted.push(s);return Buffer.from('sealed:'+s);},decryptString:b=>b.toString().slice(7)};
 let pending=null,calls=[];
 const handleRequest=async request=>{const url=new URL(request.url);calls.push({route:url.pathname,cookie:request.headers.get('cookie')});
  if(url.pathname==='/login/qr/key')return response({data:{unikey:'qr-fixture'}});
  if(url.pathname==='/login/qr/create')return response({data:{qrimg:'data:image/png;base64,fixture'}});
  if(url.pathname==='/login/qr/check')return pending?pending:response({code:803,cookie:'qqmusic_session=sealed-fixture'});
  if(url.pathname==='/login/status')return response({data:{profile:{str_musicid:'123456',nickname:'Native fixture'}}});
  if(url.pathname==='/user/playlist')return response({playlist:[{tid:10,dirId:1,dirName:'私有歌单',songNum:1}]});
  if(url.pathname==='/user/playlist-detail')return response({songs:[{mid:'song1',name:'真实接口结构',singer:[{name:'歌手'}]}],more:false});
  if(url.pathname.startsWith('/getMusicPlay/'))return response({data:{playUrl:'https://dl.stream.qqmusic.qq.com/fixture.mp3'}});
  return response({code:200});
 };
 try{
  const bridge=createQQNative({directory,safeStorage:storage,handleRequest});assert.equal(await bridge.status(),null);await bridge.start();assert.equal((await bridge.check()).code,803);assert(bridge.hasSession());assert.equal((await bridge.status()).uin,'123456');assert(encrypted.length>0);
  const resumed=createQQNative({directory,safeStorage:storage,handleRequest});assert.equal((await resumed.status()).logged,true);assert(calls.some(c=>c.cookie==='qqmusic_session=sealed-fixture'));
  const provider=createQQProvider({qqNative:resumed,http:{},getCookies:async()=>[]});const lists=await provider.myPlaylists();assert(lists.logged&&lists.playlists.some(p=>p.id==='10'));assert.equal((await provider.playlistTracks({id:'10',tid:'10'})).tracks[0].title,'真实接口结构');assert.equal((await provider.stream({id:'song1'})).via,'account');
  await bridge.start();let release;pending=new Promise(resolve=>release=resolve);const late=bridge.check();await new Promise(r=>setImmediate(r));await bridge.logout();release(response({code:803,cookie:'qqmusic_session=must-not-return'}));await assert.rejects(late,/变更/);assert.equal(bridge.hasSession(),false);
  const final=createQQNative({directory,safeStorage:storage,handleRequest});assert.equal(final.hasSession(),false);
  const {handleRequest:real}=require('@yakult-green-tea/qq-music-api/serverless');const channels=await (await real(new Request('https://ripple.test/login/channels'),{QQ_SESSION_SECRET:'a'.repeat(64)})).json();assert(channels.data.channels.includes('wechat'));assert(!channels.data.channels.includes('qq'));
  console.log('QQ_NATIVE_OK encrypted restart / cancellation and logout races / provider identity / private playlists / authorized stream / no HTTP listener');
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});

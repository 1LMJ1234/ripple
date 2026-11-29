'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {normalize}=require('../../../playback-command-core'),{createRemoteControlServer}=require('../../../remote-control-server');
const { positionAt, publish, project, current } = require('../../../playback-clock');
assert.deepEqual(normalize('toggle'),{action:'toggle'});assert.deepEqual(normalize({action:'next'}),{action:'next'});
for(const bad of [null,[],{},'bad',{action:'seek',value:Infinity},{action:'volume',value:'40'},{action:'mute',value:1}])assert.equal(normalize(bad),null);
assert.deepEqual(normalize({action:'mute',value:false}),{action:'mute',value:false});assert.equal(normalize({action:'volume',value:500}).value,100);assert.equal(normalize({action:'seek',value:-5}).value,0);
const fast = { position: 2, duration: 8, updatedAt: 1000, playing: true, clockRunning: true, rate: 2 };
assert.equal(positionAt(fast, 2000), 4);
assert.equal(positionAt({ ...fast, rate: .75 }, 2000), 2.75);
assert.equal(positionAt({ ...fast, clockRunning: false }, 2000), 2, 'buffering freezes the clock while playback is active');
assert.equal(positionAt(fast, 5000), 8, 'a projected position cannot exceed the duration');
assert.equal(positionAt(fast, 900), 2, 'a backward wall-clock adjustment cannot rewind the position');
assert.equal(positionAt({ position: 2, updatedAt: 1000, playing: true }, 1500), 2.5, 'legacy snapshots retain ordinary speed');
publish(fast);
assert.equal(project(2000), 4, 'the published snapshot is the only clock');
assert.equal(current().rate, 2);
publish({ ...fast, clockRunning: false });
assert.equal(project(4000), 2, 'a published pause does not grow a second clock');
function request(port,route,body){return new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port,path:route,method:body===undefined?'GET':'POST'},res=>{let text='';res.on('data',b=>text+=b);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(text)}));});req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));});}
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ripple-control-test-')),configPath=path.join(dir,'remote.json'),calls=[];let accept=true;
 const server=createRemoteControlServer({configPath,pagePath:path.join(__dirname,'../../../remote-page.html'),onCommand:cmd=>{calls.push(cmd);return accept;}});
 try{
  const first=server.start();assert.equal(server.start(),first);assert.equal(await first,true);
  const status=server.status(),token=new URL(status.url).hash.slice(4);assert(status.enabled&&status.port>0);
  assert.equal((await request(status.port,'/api/cmd?tk=wrong',{action:'toggle'})).status,403);
  for(const action of ['toggle','next','prev'])assert.equal((await request(status.port,'/api/cmd?tk='+token,{action})).status,200);
  assert.deepEqual(calls.slice(0,3).map(c=>c.action),['toggle','next','prev']);
  assert.equal((await request(status.port,'/api/cmd?tk='+token,{action:'mute',value:true})).status,200);assert.equal(calls.at(-1).value,true);
  assert.equal((await request(status.port,'/api/cmd?tk='+token,{action:'volume',value:'bad'})).status,400);
  accept=false;assert.equal((await request(status.port,'/api/cmd?tk='+token,{action:'next'})).status,503);
  server.setSnapshot({title:'测试音乐',playing:false,position:3,duration:8,muted:true});const snapshot=await request(status.port,'/api/state?tk='+token);assert.equal(snapshot.body.position,3);assert(snapshot.body.muted);
  server.setSnapshot({ ...fast, clockRunning: false });
  const waiting = (await request(status.port,'/api/state?tk='+token)).body;
  assert.equal(waiting.playing, true);
  assert.equal(waiting.clockRunning, false);
  assert.equal(waiting.position, 2);
  assert.equal(waiting.rate, 2);
  await server.stop();assert(!server.status().enabled);assert.equal(await server.start(),true);assert(server.status().port>0);
 }finally{await server.stop();if(path.dirname(dir)!==path.resolve(os.tmpdir()))throw Error('Temporary test path escaped');fs.rmSync(dir,{recursive:true,force:true});}
 console.log('[PASS] Playback commands, HTTP dispatch, companion clock rates and buffering, and server restart');
})().catch(e=>{console.error(e);process.exitCode=1;});

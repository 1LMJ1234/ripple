'use strict';
const path=require('node:path'),fs=require('node:fs'),http=require('node:http');
function request(port,route,body){return new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port,path:route,method:body===undefined?'GET':'POST'},res=>{let text='';res.on('data',b=>text+=b);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(text)}));});req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));});}
async function attach(port,suffix,errors){
 let page;for(let i=0;i<60;i++){page=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(p=>p.url.endsWith(suffix));if(page)break;await new Promise(r=>setTimeout(r,100));}if(!page)throw Error('Missing native window '+suffix);
 const ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});let id=0;const pending=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
 const call=(method,params={})=>new Promise((resolve,reject)=>{const next=++id;pending.set(next,{resolve,reject,timer:setTimeout(()=>{pending.delete(next);reject(Error('Native window timed out '+method));},12000)});ws.send(JSON.stringify({id:next,method,params}));});
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 await call('Runtime.enable');return{call,evaluate,close:()=>ws.close()};
}
exports.run=async({evaluate,click,assert,wait,report,out,root,port})=>{
 await wait(1000);const windows=[];
 const until=async(test,label)=>{for(let i=0;i<60;i++){if(await evaluate(test)){assert(true,label);return;}await wait(100);}assert(false,label);};
 const nativeClick=async(client,selector)=>{const point=await client.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),s=getComputedStyle(e);return{x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height,bottom:r.bottom,valid:!e.disabled&&r.width>0&&r.bottom<=innerHeight,region:s.webkitAppRegion};})()`);assert(point.valid,'Native control fits and is enabled '+selector,point);await client.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y});await client.call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:point.x,y:point.y});await client.call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:point.x,y:point.y});await wait(200);};
 const photo=async(client,name)=>{const shot=await client.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(shot.data,'base64'));report.screenshots.push(name+'.png');};
 try{
  const files=['tone.wav','calibration-second.wav'].map(f=>path.join(root,'tools/fixtures/audio',f));
  await evaluate(`(async()=>{state.tracks=await ripple.importAudioPaths(${JSON.stringify(files)});for(const track of state.tracks)track.userConfirmed=true;state.playMode='loop';replacePlayQueue([]);selectTrack(0,true,{deferEnrichment:true});state.volume=0;applyMasterGain();audio.loop=true;await playAudio();})()`);
  await until('!audio.paused&&Number.isFinite(audio.duration)','Real synthetic music is playing');
  const remote=await evaluate('ripple.remoteControlEnable()');assert(remote.enabled&&remote.port>0,'LAN service returns a ready listening port');
  const token=new URL(remote.url).hash.slice(4),send=cmd=>request(remote.port,'/api/cmd?tk='+token,cmd);
  assert((await request(remote.port,'/api/cmd?tk=wrong',{action:'toggle'})).status===403,'Remote rejects wrong token');
  assert((await send({action:'toggle'})).status===200,'Phone HTTP pause accepted');await until('audio.paused&&!state.playbackWanted','Phone HTTP reaches actual pause');
  const pausedAt=await evaluate('MusicSpace.clock()');await wait(250);assert(Math.abs(await evaluate('MusicSpace.clock()')-pausedAt)<.08,'Paused media clock stays still');
  await send({action:'toggle'});await until('!audio.paused','Phone resumes actual playback');
  await send({action:'next'});await until('state.current===1&&!audio.paused','Phone next loads second real file');await evaluate('audio.loop=true;');
  await send({action:'prev'});await until('state.current===0&&!audio.paused','Phone previous loads first real file');await evaluate('audio.loop=true;');
  await send({action:'volume',value:18});await until('state.volume===18','Phone changes actual player volume');await send({action:'mute',value:true});await until('state.muted','Phone mute preserves boolean command');
  await send({action:'seek',value:3});await until('MusicSpace.clock()>=2.9&&MusicSpace.clock()<5','Phone seeks real media clock');await send({action:'toggle'});await until('audio.paused','Phone pauses after seek');await wait(200);
  const snap=await request(remote.port,'/api/state?tk='+token);assert(!snap.body.playing&&snap.body.muted&&snap.body.volume===18,'Phone receives refreshed paused state');
  await evaluate('setVolume(0);');
  await evaluate('IntegrationUI.toggleMini()');const mini=await attach(port,'mini-player.html',report.errors);windows.push(mini);await wait(600);
  assert(await mini.evaluate('document.querySelector("#title").textContent!=="尚未播放"'),'Mini window receives actual track snapshot');
  await nativeClick(mini,'#toggle');await until('!audio.paused','Native mini play button reaches player');
  await nativeClick(mini,'#toggle');await until('audio.paused','Native mini pause button reaches player');
  await nativeClick(mini,'#next');await until('state.current===1&&!audio.paused','Native mini next changes actual song');await evaluate('audio.loop=true;');
  await nativeClick(mini,'#prev');await until('state.current===0&&!audio.paused','Native mini previous changes actual song');await evaluate('audio.loop=true;');
  await mini.evaluate('document.querySelector("#seek").value=500;document.querySelector("#seek").dispatchEvent(new Event("change",{bubbles:true}));');await until('MusicSpace.clock()>3.8&&MusicSpace.clock()<6','Mini seek uses original playback path');
  for(const theme of ['light','dark']){await evaluate(`Appearance.set(${JSON.stringify(theme)});`);await wait(350);await photo(mini,'mini-'+theme);assert(await mini.evaluate('(()=>{const card=document.querySelector(".card"),controls=document.querySelector(".controls");return controls.getBoundingClientRect().bottom<=innerHeight&&card.scrollWidth<=card.clientWidth+1;})()'),'Mini controls fit with '+theme+' theme');}
  await nativeClick(mini,'#close');await until('document.querySelector("#miniPlayerToggle").getAttribute("aria-pressed")==="false"&&localStorage.getItem("ripple-mini-player")==="0"','Closing mini updates original setting and quick switch');
  await evaluate('ripple.desktopLyricsToggle(true)');const desktop=await attach(port,'desktop-lyrics.html',report.errors);windows.push(desktop);
  await evaluate('setLyrics([{t:0,text:"歌词融入桌面",trans:"没有矩形底板"},{t:6,text:"音乐仍在继续"}],"");syncDesktopLyrics(true);');await wait(400);
  assert(await desktop.evaluate('document.body.dataset.surface==="clear"&&getComputedStyle(document.querySelector(".drag-surface")).backgroundColor==="rgba(0, 0, 0, 0)"&&getComputedStyle(document.querySelector(".lyric-shell")).backgroundColor==="rgba(0, 0, 0, 0)"'),'Desktop lyrics default has no rectangular background layers');
  assert(await desktop.evaluate('document.querySelector("#mainLine").textContent!=="让声音开始呼吸"'),'Desktop window receives live lyric text');
  await photo(desktop,'desktop-clear-locked');
  await evaluate('ripple.desktopLyricsLock(false)');await desktop.evaluate('document.querySelector("#desktopPlay").focus();');await nativeClick(desktop,'#desktopPlay');await until('audio.paused','Desktop lyric pause reaches actual music');await nativeClick(desktop,'#desktopPlay');await until('!audio.paused','Desktop lyric resumes actual music');
  await nativeClick(desktop,'[data-action="surface"]');assert(await desktop.evaluate('document.body.dataset.surface==="panel"'),'Desktop toolbar enables optional plate');await photo(desktop,'desktop-panel');
  await nativeClick(desktop,'[data-action="surface"]');await photo(desktop,'desktop-clear');assert(await desktop.evaluate('document.body.dataset.surface==="clear"'),'Desktop toolbar restores transparent lyrics');
  await evaluate('ripple.desktopLyricsLock(true)');await wait(250);assert(await desktop.evaluate('document.querySelector("#lyricShell").classList.contains("locked")'),'Transparent lyric lock state still follows native pass-through');
  await evaluate('(async()=>{await ripple.desktopLyricsToggle(false);await ripple.remoteControlDisable();})()');assert(!(await evaluate('ripple.remoteControlStatus()')).enabled,'Remote service stops cleanly');
  report.integrationFixes={phone:true,mini:true,desktop:true};
 }finally{for(const client of windows)client.close();}
};
exports.restart=async({evaluate,assert})=>{
 const status=await evaluate('ripple.remoteControlStatus()');assert(!status.enabled,'Remote disabled preference survives restart');
 assert(!(await evaluate('ripple.miniPlayerStatus()')).open,'Closed mini window does not reopen after restart');
 const desktop=await evaluate('(async()=>{const s=await ripple.desktopLyricsToggle(true);await ripple.desktopLyricsToggle(false);return s;})()');assert(desktop.surface==='clear','Transparent lyric preference survives native restart');
};

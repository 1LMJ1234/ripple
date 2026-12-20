'use strict';
// Decode a local WAV through the real media element and analyser. The system
// output and master gain are both muted throughout the check.
module.exports=async({evaluate:ev,wait,assert,capture,click,report})=>{
  const until=async(expr,text,timeout=7500)=>{
    const start=Date.now();
    while(!await ev(expr)&&Date.now()-start<timeout)await wait(100);
    assert(!!await ev(expr),text);
  };
  await ev(`(async()=>{
    const hz=16000,n=hz*26,data=new ArrayBuffer(44+n*2),dv=new DataView(data);
    const write=(pos,str)=>{for(let i=0;i<str.length;i++)dv.setUint8(pos+i,str.charCodeAt(i));};
    write(0,'RIFF');dv.setUint32(4,36+n*2,true);write(8,'WAVEfmt ');
    dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);
    dv.setUint32(24,hz,true);dv.setUint32(28,hz*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);
    write(36,'data');dv.setUint32(40,n*2,true);
    for(let i=0;i<n;i++){
      const t=i/hz,level=t<1.8||t>=21?6800:1;
      dv.setInt16(44+i*2,Math.round(Math.sin(Math.PI*2*440*t)*level),true);
    }
    const url=URL.createObjectURL(new Blob([data],{type:'audio/wav'}));
    const track=state.tracks[state.current];
    window.__airTest={url,id:track.id,queue:state.playQueue.length,volume:state.volume};
    Object.assign(track,{title:'海上来信',artist:'本机信号测试',album:'直播',live:true,source:'radio',url});
    $('#trackTitle').textContent=track.title;$('#trackArtist').textContent=track.artist;$('#trackAlbum').textContent=track.album;
    syncTransportAvailability();renderSourceLabel(track);setLyrics([]);
    Appearance.set('dark');applyMaterial('liquid');audio.loop=false;audio.src=url;
    await state.audioContext.resume();setPlaybackIntent(true);await audio.play();
  })()`);
  await until("state.playing&&!audio.paused&&audio.currentTime>.48&&LiveSignal.inspect().peak>.1",'muted output still has a live analyser signal');
  assert(await ev('state.volume===0&&LiveSignal.inspect().lowSeconds===0&&$("#airBrowse").hidden'),'user mute alone is not a station outage');
  await until('LiveSignal.inspect().lowSeconds>1.2','a real quiet interval is measured on the media clock');
  await ev('audio.currentTime=4.25');
  await wait(300);
  assert(await ev('!LiveSignal.inspect().quiet&&LiveSignal.inspect().lowSeconds<.95'),'seeking discards stale low readings');
  await until('audio.currentTime>12.5','media clock advances in quiet programme',13000);
  assert(await ev('$("#airBrowse").hidden&&!LiveSignal.inspect().quiet&&$("#airStatus").textContent==="正在直播"'),'short quiet passages do not prompt a retune');
  await until('LiveSignal.inspect().quiet&&!$("#airBrowse").hidden','sustained silence offers a manual switch');
  report.onset=await ev('({at:audio.currentTime,...LiveSignal.inspect(),label:$("#airStatus").textContent,bar:$("#duration").textContent,mini:$("#miniDuration").textContent})');
  const start=report.onset;
  assert(start.at>=16.2&&start.at<19&&start.label==='暂时无声'&&start.bar==='无声'&&start.mini==='无声','both players indicate near silence after 12 continuous seconds');
  await capture('quiet');
  await click('#airBrowse');
  await until('state.activeView==="online"&&state.onlineSource==="radio"&&state.onlineRows.length===5','manual action opens curated radio');
  assert(await ev('__airTest.id===state.tracks[state.current].id&&!audio.paused&&__airTest.queue===state.playQueue.length&&__airTest.volume===state.volume'),'browsing keeps the current live stream, volume and queue untouched');
  await wait(330);await capture('switch');
  await until('audio.currentTime>21.2&&!LiveSignal.inspect().quiet','the original station recovers from a fresh signal',8300);
  assert(await ev('!document.body.classList.contains("stream-quiet")&&$("#airBrowse").hidden&&$("#miniDuration").textContent==="直播"'),'the hint clears and the live indicator returns without user intervention');
  await ev('setPlaybackIntent(false);audio.pause();selectTrack(1,false,{deferEnrichment:true});URL.revokeObjectURL(__airTest.url)');
  await until('!LiveSignal.inspect().stream&&$("#airBand").hidden&&audio.readyState>=1&&!$("#seek").disabled&&!$("#miniSeek").disabled','local metadata restores both seek controls after live playback');
  report.boundaries.push('Locally generated 440 Hz and low-level PCM passage. Muted output, no external station or account involved.');
};

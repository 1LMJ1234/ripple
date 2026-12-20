'use strict';
// Two live in-app dissolves, one per theme. Play each take at half speed.
// Capture only the app's content, never the desktop or system audio.
const fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
module.exports=async({evaluate:ev,assert,connection,wait,report,out,seek})=>{
  const movie=path.join(out,'dissolve.mp4');
  const call=(...args)=>connection.call(...args);
  const ffmpeg=process.env.RIPPLE_FFMPEG||'ffmpeg.exe';
  const [w,h]=await ev(`(async()=>{
    await EntryMotion.finished;await ListeningDesign.go('standard');
    setQuality('ultra',false);Appearance.set('dark');applyMaterial('liquid');
    state.intensity=94;ensureAudioAnalysis();setVolume(62);
    SoundLab.chooseDevice('headphones');SoundLab.chooseRoom('stage');
    await SourceBrowser.original();await ListeningDesign.go('standard');
    return [innerWidth,innerHeight];
  })()`);
  for(let n=0;n<90&&!await ev("state.tracks[state.current]?.source==='studio'&&audio.readyState>=2&&!audio.paused&&DailyLight.inspect().source==='cover'");n++)await wait(85);
  assert(await ev("state.tracks[state.current]?.source==='studio'&&!audio.paused&&DailyLight.inspect().source==='cover'"),'original and cover are playing');
  report.interfacePainting=await ev('ripple.interfaceRendering()');
  const images=[];
  await call('Page.enable');
  connection.ws.addEventListener('message',ev=>{
    if(!ev.data.includes('"Page.screencastFrame"'))return;
    const {method,params}=JSON.parse(ev.data);
    if(method!=='Page.screencastFrame')return;
    call('Page.screencastFrameAck',{sessionId:params.sessionId}).catch(()=>{});
    images.push({time:params.metadata.timestamp,bytes:Buffer.from(params.data,'base64')});
  });
  report.takes=[];
  const stream=[];
  for(const theme of ['dark','light']){
    await ev(`Appearance.set('${theme}');applyMaterial('${theme==='dark'?'liquid':'frosted'}');true`);
    // Rehearse each view before filming. The usual exit-motion suite
    // checks first use, keyboard cancellation and real process lifetime.
    await wait(650);await ev("WindowMotion.previewExit()");
    await wait(375);
    assert(await ev("!WindowMotion.inspect().pending&&!$('#windowExitSurface')"),theme+' prior preview has fully reset');
    await seek(28);await wait(1600);
    const before=await ev('[state.trackSelectionGeneration,MusicSpace.clock(),SoundLab.inspect().graph.room]');
    images.length=0;
    await call('Page.startScreencast',{format:'jpeg',quality:97,maxWidth:w,maxHeight:h,everyNthFrame:1});
    await wait(1060);
    const start=await ev(`(()=>{
      const t=(performance.timeOrigin+performance.now())/1000;
      window.__dissolveEnd=0;
      WindowMotion.exit('close').then(()=>window.__dissolveEnd=(performance.timeOrigin+performance.now())/1000);
      return t;
    })()`);
    await wait(245);
    const particles=await ev('ParticleMotes.inspect()');
    assert(particles.families.exit>50&&particles.paintedMotes>35&&particles.additive===(theme==='dark'),theme+' live exit particles are drawing in the theme');
    await wait(765);
    const ms=await ev('Math.round((__dissolveEnd-'+start+')*1000)');
    assert(ms>580&&ms<890&&await ev('WindowMotion.inspect().opacity>.99'),theme+' reaches the final veil');
    await call('Page.stopScreencast');await wait(110);
    await ev("WindowMotion.reset();true");
    const after=await ev('[state.trackSelectionGeneration,MusicSpace.clock(),SoundLab.inspect().graph.room]');
    assert(before[0]===after[0]&&before[2]===after[2]&&after[1]>before[1]+1,theme+' does not change playback or space');
    images.sort((a,b)=>a.time-b.time);
    const active=images.filter(i=>i.time>=start&&i.time<start+.69);
    const gaps=active.slice(1).map((f,i)=>(f.time-active[i].time)*1000).sort((a,b)=>a-b);
    const take={theme,ms,motes:particles.families.exit,activeFrames:active.length,first:images[0].time-start,
      last:images.at(-1).time-start,p95:gaps[Math.floor(gaps.length*.95)],longest:gaps.at(-1)};
    report.takes.push(take);
    assert(take.first<-.7&&take.last>.65&&take.activeFrames>=18,theme+' recorded through the final particle sweep');
    for(let i=0,j=0;i<90;i++){
      const t=start-.7+i/60;
      while(j+1<images.length&&images[j].time+images[j+1].time<=2*t)j++;
      if(i===59){
        const name='dissolve-'+theme+'.jpg';
        fs.writeFileSync(path.join(out,name),images[j].bytes);report.screenshots.push(name);
      }
      stream.push(images[j].bytes);
    }
  }
  const graph='[0:v]format=yuv420p,split=2[a][b];[a]trim=end_frame=90,setpts=PTS-STARTPTS,fade=t=out:st=2.76:d=0.24[x];'+
    '[b]trim=start_frame=90,setpts=PTS-STARTPTS,fade=t=in:st=0:d=0.40[y];[x][y]concat=n=2:v=1:a=0[out]';
  const ff=spawn(ffmpeg,['-v','error','-n','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','pipe:0',
    '-filter_complex',graph,'-map','[out]','-an','-r','30','-c:v','libx264','-threads','4','-crf','16','-preset','fast','-movflags','+faststart',movie],
    {windowsHide:true,stdio:['pipe','ignore','inherit']});
  const done=once(ff,'close');
  for(const image of stream)if(!ff.stdin.write(image))await once(ff.stdin,'drain');
  ff.stdin.end();
  assert((await done)[0]===0&&fs.statSync(movie).size>100000,'six-second silent comparison exported');
  report.boundaries.push('Each theme previewed once before capture. Each take holds the app exit veil briefly before resetting. Native images sampled at half speed with a fade between themes. Actual process exits tested separately.');
};

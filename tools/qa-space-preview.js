'use strict';
// One uninterrupted take of the packaged player, including the post-limiter
// output. Input is the bundled composition. No screen, mic or system audio.
const path=require('node:path'),fs=require('node:fs');
const {execFileSync,spawn}=require('node:child_process');
const {once}=require('node:events');
function match(mix,reference,sr,at,expected,margin){
  // Align on the centre waveform. Its shape survives room switches.
  const first=Math.round(sr*at),n=Math.round(sr*.22);
  const lo=Math.max(0,Math.round((expected-margin)*sr)),hi=Math.min(mix.length-n,Math.round((expected+margin)*sr));
  let best=0,offset=lo;
  const search=(a,b,step,stride)=>{
    for(let i=a;i<=b;i+=step){
      let dot=0,x=0,y=0;
      for(let j=0;j<n;j+=stride){
        const p=reference[first+j],q=mix[i+j];
        x+=p*p;y+=q*q;dot+=p*q;
      }
      const coefficient=dot/Math.max(1,Math.sqrt(x*y));
      if(coefficient>best){best=coefficient;offset=i;}
    }
  };
  search(lo,hi,4,11);
  best=0;search(Math.max(lo,offset-8),Math.min(hi,offset+8),1,1);
  return {at,score:+best.toFixed(5),delay:offset-first};
}
function center(pcm){
  const view=new Int16Array(pcm.buffer,pcm.byteOffset,pcm.length/2),out=new Int32Array(view.length/2);
  for(let i=0;i<out.length;i++)out[i]=view[2*i]+view[2*i+1];
  return out;
}
module.exports=async({evaluate:ev,connection,assert,wait,report,root,out,click,seek,lightReel=false})=>{
  const ffmpeg=process.env.RIPPLE_FFMPEG||'ffmpeg.exe',score=path.join(root,'src/assets/audio/tidal-notes.flac');
  const drawings=lightReel&&process.env.RIPPLE_ART_REEL==='1';
  const recital=drawings||lightReel&&process.env.RIPPLE_RECITAL_REEL==='1';
  const acts=drawings?['hanabi','pixelport','giltwood']:['chronograph','marquee','murmuration'];
  const rain=lightReel&&!recital&&process.env.RIPPLE_RAIN_REEL==='1';
  const journey=['city_lights','fogged_car','rain_platform','neon_alley'];
  const fog=lightReel&&!recital&&!rain&&process.env.RIPPLE_FOG_ONLY==='1';
  const beacon=lightReel&&!rain&&!fog&&process.env.RIPPLE_BEACON_ONLY==='1';
  const full=recital||rain||fog||beacon||(lightReel&&process.env.RIPPLE_CITY_OPENING==='only');
  const featured=recital?acts[0]:fog?'fogged_car':beacon?'dusk_beacon':'city_lights';
  const movie=path.join(out,'preview.mp4'),start=full?2:22,duration=full?48:24,lead=full?1.94:1.3;
  // The city is the most expensive scene to build. Optionally start the
  // take there once geometry is loaded, keeping its full live performance.
  const lens=lightReel&&!full&&process.env.RIPPLE_WELL_REEL==='1';
  const cityFirst=full||lightReel&&process.env.RIPPLE_CITY_OPENING==='1';
  const call=(...args)=>connection.call(...args);
  const until=async s=>{
    for(let i=0;i<145;i++){if(await ev(s))return;await wait(55);}
    throw Error('Could not reach '+s);
  };
  await ev(`(async()=>{
    await EntryMotion.finished;await ListeningDesign.go('standard');
    setQuality('ultra',false);Appearance.set('dark');applyMaterial('liquid');
    const style=document.createElement('style');
    style.textContent='.toast,html[data-theme] body.scene-observing #endSceneView{visibility:hidden!important}';
    document.head.append(style);
    state.intensity=93;ensureAudioAnalysis();setVolume(76);
    SoundLab.chooseDevice('headphones');SoundLab.chooseRoom('natural');
    await SourceBrowser.original();await ListeningDesign.go('standard');
  })()`);
  await until("state.tracks[state.current]?.source==='studio'&&audio.readyState>=2&&DailyLight.inspect().animated&&DailyLight.inspect().source==='cover'");
  // Rehearse the same controls once without streaming screenshots. Record
  // first-use paint gaps separately from the JPEG capture below.
  await wait(640);
  await ev(`(()=>{
    const stats=window.__rehearsal={name:'picker',gaps:[],last:performance.now()};
    requestAnimationFrame(function sample(){
      const now=performance.now();
      stats.gaps.push([stats.name,+(now-stats.last).toFixed(1)]);
      stats.last=now;
      if(window.__rehearsal)requestAnimationFrame(sample);
    });
  })()`);
  await click('#dailyRoomToggle');await wait(540);await click('#dailyRoomToggle');await wait(310);
  await ev("__rehearsal.name='lab'");
  await click('#dailySound');await wait(730);await click('#soundLabClose');await wait(500);
  await ev("__rehearsal.name='paper';Appearance.set('light');applyMaterial('frosted');true");
  await wait(880);
  await ev(`(()=>{
    __rehearsal.name='coast';Appearance.set('dark');applyMaterial('liquid');
    applyAmbientPreset('dusk_beacon',{announce:false,persist:false});return true;
  })()`);
  await wait(700);
  await ev("ListeningDesign.go('immersive')");
  await until("NextScenes.inspect().active==='dusk_beacon'&&NextScenes.inspect().webgl&&!SceneTransitions.status().snapshot");
  await wait(850);
  report.rehearsal=await ev(`(()=>{
    const {gaps}=window.__rehearsal;
    delete window.__rehearsal;
    return Object.fromEntries(['picker','lab','paper','coast'].map(k=>{
      const v=gaps.filter(x=>x[0]===k).map(x=>x[1]).sort((a,b)=>a-b);
      return [k,{samples:v.length,p95:v[Math.floor(.95*v.length)],max:v.at(-1)}];
    }));
  })()`);
  await ev("ListeningDesign.go('standard')");
  await until("state.tracks[state.current]?.source==='studio'&&DailyLight.inspect().animated&&DailyLight.inspect().source==='cover'");
  report.boundaries.push('Controls, themes and coast were opened once before recording. Rehearsal timings are main-thread RAF intervals with no screencast.');
  await ev('setPlaybackIntent(false);audio.pause();true');
  const switchScene=async id=>{
    if(recital){
      if(id==='marquee')assert(await ev("MarqueeArt.ready()===4"),'stage plates ready before the first theatre cue');
      await ev("ListeningStudio.chooseScenicStage('"+id+"')");
      await until("LyricScenes.inspect().active==='"+id+"'&&LyricScenes.inspect().width>0");
    }else if(rain||id==='city_lights'||id==='fogged_car'){
      // Remain in observation mode across the four native stages. The
      // normal player transition retains the last view until its successor
      // is ready. Never expose playback chrome or replace the live camera.
      await ev(`${rain?'':'showSceneOnly(false);'}ListeningStudio.chooseScenicStage('${id}')`);
      const geography=id==='city_lights'?"NarrativeScenes.inspect().geography==='ready'&&":"";
      await until(`${geography}NarrativeScenes.frameReady('${id}')&&!NarrativeScenes.inspect().error`);
    }else{
      await ev(`(async()=>{
        const scene=SceneRegistry.byId.get('${id}');
        applyTheme(scene.theme,false);setScene(scene.id,false,false);setAtmosphere(scene.atmosphere,false,false);
        if(MusicSpace.mode!=='immersive')await ListeningDesign.go('immersive');
        requestVisualPreview();
      })()`);
    }
    await until("canViewScene()&&!SceneTransitions.status().snapshot");
    await ev('showSceneOnly(true);true');
  };
  if(lightReel){
    await ev("state.intensity=78;state.musicGlow=100;true");
    await switchScene(lens?'singularity':cityFirst?featured:'aurora');await wait(800);
    if(beacon)await until("NextScenes.inspect().active==='dusk_beacon'&&NextScenes.inspect().webgl&&!SceneTransitions.status().snapshot");
    if(lens)await until("SceneCinema.inspect().active==='singularity'&&!SceneCinema.inspect().error");
    else if(!cityFirst)await until("SceneCinema.inspect().active==='aurora'&&!SceneCinema.inspect().error");
  }
  await seek(start-lead);
  await wait(860);
  const [width,height,rate]=await ev('[innerWidth,innerHeight,state.audioContext.sampleRate]');
  await call('Page.enable');
  report.interfacePainting=await ev('ripple.interfaceRendering()');
  const frames=[],offsets=[],rooms=[];
  connection.ws.addEventListener('message',e=>{
    if(!e.data.includes('"Page.screencastFrame"'))return;
    const msg=JSON.parse(e.data);if(msg.method!=='Page.screencastFrame')return;
    const {sessionId,metadata,data}=msg.params;
    call('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    frames.push({time:metadata.timestamp,bytes:Buffer.from(data,'base64')});
  });
  const pointer=(type,x,y)=>call('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:type==='mouseMoved'?0:1});
  const drag=async(seconds,at)=>{
    const now=performance.now();
    await pointer('mousePressed',...at(0));
    for(;;){
      await wait(14);const t=Math.min(1,(performance.now()-now)/(seconds*1000));
      await pointer('mouseMoved',...at(t));if(t>=1)break;
    }
    await pointer('mouseReleased',...at(1));
  };
  const tap=async(x,y)=>{await pointer('mousePressed',x,y);await wait(63);await pointer('mouseReleased',x,y);};
  const wall=Date.now();
  const gate=async sec=>{
    while(Date.now()-wall<duration*1000+16000){
      const [clock,t,playing]=await ev('[Date.now()/1000,MusicSpace.clock(),!audio.paused]');
      if(playing&&t>=start-.8)offsets.push(clock-t);
      if(t>=start+sec)return;
      await wait(25);
    }
    throw Error('Stalled before '+sec);
  };
  const checkRoom=async name=>{
    const state=await ev('[SoundLab.inspect().graph.room,MusicSpace.clock()]');
    assert(state[0]===name,'live '+name+' space');rooms.push(state);
  };
  // A test-only tap with a silent output. It is disconnected before export.
  await ev(`(()=>{
    const a=state.audioContext,c=window.__tap={chunks:[],node:a.createScriptProcessor(4096,2,2)};
    const telemetry=window.__previewGaps={sections:[],last:0,long:[],raf:[],t0:performance.now()};
    if(${rain||recital||lens})telemetry.journey={frames:0,controls:0,uncovered:0,waves:[]};
    new PerformanceObserver(list=>{for(const e of list.getEntries())telemetry.long.push([e.startTime,e.duration]);}).observe({entryTypes:['longtask']});
    requestAnimationFrame(function sample(t){
      const j=telemetry.journey;
      if(j){
        j.frames++;
        if(!state.sceneViewing||!document.body.classList.contains('scene-observing'))j.controls++;
        if(${lens}){
          if(SceneCinema.inspect().active!=='singularity')j.uncovered++;
          const [age,power]=ScenePulse.value.well,at=MusicSpace.clock()-age;
          if(power>0&&at>=${start}&&(!j.waves.length||at-j.waves.at(-1)>.8))j.waves.push(+at.toFixed(3));
        }else if(${recital}){
          const stage=LyricScenes.inspect();
          if(!stage.frame&&!stage.transition)j.uncovered++;
        }else if(!NarrativeScenes.frameReady(document.body.dataset.studioStage)&&!SceneTransitions.status().snapshot)j.uncovered++;
      }
      if(telemetry.last&&t-telemetry.last>45)telemetry.raf.push([telemetry.last,t-telemetry.last]);
      telemetry.last=t;
      const time=MusicSpace.clock(),crest=ScenePulse.material().crest,prev=telemetry.sections.at(-1);
      if(!prev||Math.abs(time-prev[0])>.2||Math.abs(crest-prev[1])>.04)
        telemetry.sections.push([+time.toFixed(3),+crest.toFixed(4),...Object.values(ScenePulse.material().story).map(v=>+v.toFixed(4))]);
      if(window.__tap)requestAnimationFrame(sample);
    });
    c.node.onaudioprocess=e=>{
      const l=e.inputBuffer.getChannelData(0),r=e.inputBuffer.getChannelData(1),p=new Int16Array(l.length*2);
      for(let j=0;j<l.length;j++){p[j*2]=Math.round(l[j]*32767);p[j*2+1]=Math.round(r[j]*32767);}
      c.chunks.push(btoa(String.fromCharCode(...new Uint8Array(p.buffer))));
    };
    state.peakGuard.output.connect(c.node);c.node.connect(a.destination);
    setPlaybackIntent(true);return playAudio();
  })()`);
  await gate(-.38);await checkRoom('natural');
  await call('Page.startScreencast',{format:'jpeg',quality:95,maxWidth:width,maxHeight:height,everyNthFrame:1});
  if(lightReel){
    report.cues=[];
    const program=lens?[0,4,8,12,16,20].map(t=>[t,'singularity']):rain?journey.flatMap((id,i)=>[0,4,8].map(t=>[i*12+t,id])):
      recital?[0,4,8,12,16,20,24,28,32,36,40,44].map(t=>[t,acts[Math.floor(t/16)]]):full?[0,7,11,14,17,21,25,29,32,37,41,44].map(t=>[t,featured]):cityFirst?[[0,'city_lights'],[7.4,'dusk_beacon'],[12.6,'galaxy'],[17.9,'shockwave']]:
      [[0,'aurora'],[5.25,'galaxy'],[10.6,'dusk_beacon'],[16.7,'city_lights']];
    for(const [when,id] of program){
      if(when){await gate(when);if(!full&&!lens||recital&&when%16===0||rain&&when%12===0)await switchScene(id);}
      await gate(when+2.2);
      const sample=await ev("({t:MusicSpace.clock(),scene:LyricScenes.inspect().active||NarrativeScenes.inspect().active||state.scene,strength:ScenePulse.inspect().amount,crest:ScenePulse.material().crest,section:ScenePulse.inspect().section,story:ScenePulse.material().story,playing:state.playing})");
      report.cues.push(sample);
      assert(sample.playing&&sample.scene===id&&sample.strength===1,'normal light response in '+id);
      if(rain)assert(await ev(`state.sceneViewing&&NarrativeScenes.frameReady('${id}')&&!NarrativeScenes.inspect().error&&!SceneTransitions.status().snapshot`),'live observation of '+id+' at '+when+'s');
      if(fog)assert(await ev("NarrativeScenes.frameReady('fogged_car')&&!NarrativeScenes.inspect().error"),'live fog glass at '+when+'s');
    }
    await gate(duration-.55);await checkRoom('natural');
  }else{
    const [x,y,w,h,b]=await ev(`(()=>{const r=$('.player-stage').getBoundingClientRect();
      return [r.x,r.y,r.width,r.height,DailyLight.inspect().base]})()`);
    await gate(.65);await tap(x+w*.67,y+h*(b-.1));
    await gate(1.62);await drag(1.12,t=>[x+w*(.19+.65*t),y+h*(b-.104+.057*Math.sin(8.7*t))]);
    assert(await ev('DailyLight.inspect().trail>0'),'player trail is active');
    await gate(3.45);await click('#dailyRoomToggle');
    await gate(4.32);await click('[data-space-choice=stage]');await checkRoom('stage');
    await gate(4.85);
    report.roomPins=await ev(`['#dailyRooms [role=group]','#dailyRooms [data-restore]'].map(q=>{
      const {x,y,width,height}=document.querySelector(q).getBoundingClientRect();
      return [x-4,y-4,width+8,height+8].map(Math.round);
    })`);
    await gate(5.32);await click('#dailyRoomToggle');
    await gate(6.38);await click('#dailySound');
    await gate(7.66);await click('[data-room=cinema]');await checkRoom('cinema');
    await gate(9.54);await click('#soundLabClose');
    await gate(10.96);await ev("Appearance.set('light');applyMaterial('frosted');true");
    await gate(12.1);await drag(1.19,t=>[x+w*(.84-.54*t),y+h*(b-.12-.24*(1-t)**3+.054*Math.sin(8*t))]);
    await gate(14.28);report.arrival=await ev('({...state.visualFeatures.passage})');
    // Pick the intended scene first, so entering immersive goes straight to
    // the coast without showing the previous scene between the two views.
    await gate(14.98);await ev(`(()=>{
      Appearance.set('dark');applyMaterial('liquid');
      applyAmbientPreset('dusk_beacon',{announce:false,persist:false});return true;
    })()`);
    await gate(15.68);await ev(`(async()=>{
      await ListeningDesign.go('immersive');requestVisualPreview();
    })()`);
    await until("NextScenes.inspect().active==='dusk_beacon'&&NextScenes.inspect().webgl&&!SceneTransitions.status().snapshot");
    await ev('showSceneOnly(true);true');
    await gate(18.78);await tap(width*.32,height*.84);
    await gate(19.92);await drag(1.57,t=>[width*(.18+.65*t),height*(.79+.048*Math.sin(8*t))]);
    assert(await ev('BeaconScene.inspect().links>0'),'seawater responds to the gesture');
    await gate(22.02);await tap(width*.58,height*.85);
    await gate(23.25);await ev("WindowMotion.exit('close');true");
    await gate(23.51);assert(await ev('ParticleMotes.inspect().families.exit>0'),'closing particles depart from the live UI');
  }
  await gate(duration+.24);
  await call('Page.stopScreencast');await wait(172);
  const chunks=await ev(`(()=>{
    setPlaybackIntent(false);audio.pause();const c=window.__tap;
    state.peakGuard.output.disconnect(c.node);c.node.disconnect();c.node.onaudioprocess=null;
    delete window.__tap;return c.chunks;
  })()`);
  const pcm=Buffer.concat(chunks.map(v=>Buffer.from(v,'base64')));
  const ref=execFileSync(ffmpeg,['-v','error','-i',score,'-ar',String(rate),'-ac','2','-f','s16le','pipe:1'],
    {windowsHide:true,maxBuffer:64*1024*1024});
  const signal=center(pcm),original=center(ref);
  const sync=(full?[.9,7.6,15.3,25.8,36.54,46.65]:[.45,4.85,8.55,13.91,18.62,23.3]).map(t=>match(signal,original,rate,t+start,t+lead,.73));
  const baseSample=start*rate+sync.map(s=>s.delay).sort((a,b)=>a-b)[2];
  report.audio={rate,rooms,source:'Ripple original, stereo output after the limiter',sync,baseSample};
  assert(sync.every(s=>s.score>.9&&Math.abs(start*rate+s.delay-baseSample)<rate*.023),'actual processed audio stays aligned at six points');
  assert(baseSample>0&&baseSample+duration*rate<=signal.length,'the full audio take is available');
  const stem=path.join(out,'post-limiter.pcm');
  fs.writeFileSync(stem,pcm.subarray(baseSample*4,(baseSample+duration*rate)*4));
  offsets.sort((a,b)=>a-b);frames.sort((a,b)=>a.time-b.time);
  const base=offsets[Math.floor(offsets.length/2)]+start;
  const d=await ev('({...__previewGaps,origin:performance.timeOrigin})');
  if(rain||recital||lens){
    report.journey=d.journey;
    assert(d.journey.frames>0&&!d.journey.controls&&!d.journey.uncovered,'scenic stages retain an image and hide playback controls between cuts');
  }
  const profile=points=>points.map(([start,ms])=>[+((d.origin+start)/1000-base).toFixed(3),Math.round(ms)]);
  report.sectionTimeline=d.sections;
  report.latency={longTasks:profile(d.long),rafGaps:profile(d.raf),
    frames:frames.slice(1).map((f,i)=>[+(frames[i].time-base).toFixed(3),Math.round(1000*(f.time-frames[i].time))]).filter(x=>x[1]>=55)};
  const intervals=frames.slice(1).map((frame,i)=>1000*(frame.time-frames[i].time)).sort((a,b)=>a-b);
  report.capture={frames:frames.length,p95:intervals[Math.floor(intervals.length*.95)],longest:intervals.at(-1),
    first:frames[0].time-base,last:frames.at(-1).time-base,seconds:duration};
  assert(frames.length>duration*23&&frames[0].time<base+.055&&frames.at(-1).time>base+duration-.1,'full native frame sequence is present');
  const ff=spawn(ffmpeg,['-v','error','-n','-f','image2pipe','-framerate','60','-vcodec','mjpeg','-i','pipe:0',
    '-f','s16le','-ar',String(rate),'-ac','2','-i',stem,'-t',String(duration),'-vf','format=yuv420p',
    '-c:v','libx264','-crf','16','-preset','fast','-threads','5','-af','afade=t=in:st=0:d=0.22,afade=t=out:st='+(duration-1.4)+':d=1.4',
    '-c:a','aac','-b:a','256k','-movflags','+faststart',movie],{windowsHide:true,stdio:['pipe','ignore','inherit']});
  const done=once(ff,'close'),samples=drawings?new Map([[351,'fireworks'],[742,'docks'],[1388,'pixel'],[1720,'rooftop'],[2274,'crane'],[2602,'leaf']]):recital?new Map([[355,"gears"],[1249,"curtain"],[1630,"light"],[2602,"birds"]]):fog?new Map([[305,'mist'],[998,'glass'],[1365,'street'],[2725,'window']]):beacon?new Map([[305,'moon'],[998,'boat'],[1365,'wake'],[2725,'shore']]):full?new Map([[305,'lights'],[998,'glass'],[1365,'river'],[2250,'windows']]):cityFirst?new Map([[218,'lights'],[665,'sea'],[955,'galaxy'],[1278,'star']]):lightReel?new Map([[180,'aurora'],[470,'galaxy'],[871,'sea'],[1299,'lights']]):new Map([[140,'tide'],[297,'stage'],[520,'cinema'],[856,'day'],[1250,'sea'],[1418,'exit']]);
  if(rain){
    samples.clear();
    journey.forEach((id,i)=>samples.set((12*i+7)*60,id));
  }
  for(let i=0,j=0;i<duration*60;i++){
    const timestamp=base+i/60;
    while(j+1<frames.length&&frames[j].time+frames[j+1].time<=timestamp*2)j++;
    if(samples.has(i)){
      const file=samples.get(i)+'.jpg';
      fs.writeFileSync(path.join(out,file),frames[j].bytes);report.screenshots.push(file);
    }
    if(!ff.stdin.write(frames[j].bytes))await once(ff.stdin,'drain');
  }
  ff.stdin.end();
  assert((await done)[0]===0&&fs.statSync(movie).size>100000,duration+' seconds of synchronized MP4');
  report.boundaries.push('Original composition only, internal stereo capture. Cursor and toasts hidden. Native frames sampled on a 60 Hz MP4 timeline.');
};

'use strict';
// Record the isolated Ripple renderer only. Match screencast timestamps to
// playback time and pipe the selected frames to FFmpeg, without a frame dump.
const path=require('node:path'),fs=require('node:fs'),{spawn}=require('node:child_process');
const {once}=require('node:events');

module.exports=async({evaluate:ev,connection,assert,wait,report,root,out,click,seek})=>{
  const encoder=process.env.RIPPLE_FFMPEG||'ffmpeg.exe';
  const score=path.join(root,'src/assets/audio/tidal-notes.flac');
  const movie=path.join(out,'preview.mp4');
  const [width,height]=await ev('[innerWidth,innerHeight]');
  const call=(...args)=>connection.call(...args);
  const until=async predicate=>{
    for(let j=0;j<220;j++){if(await ev(predicate))return;await wait(40);}
    throw Error('Preview did not settle: '+predicate);
  };
  await ev(`(async()=>{
    await EntryMotion.finished;await ListeningDesign.go('standard');
    setQuality('ultra',false);Appearance.set('dark');applyMaterial('liquid');
    ensureAudioAnalysis();setVolume(68);syncVolumeUi();state.intensity=95;
    const style=document.createElement('style');
    style.textContent='.toast,html[data-theme] body.scene-observing #endSceneView{visibility:hidden!important}';
    document.head.append(style);await SourceBrowser.original();
  })()`);
  await until("state.tracks[state.current]?.source==='studio'&&audio.readyState>=2&&state.lyrics.length===16");
  await ev("ListeningDesign.go('standard')");
  await until("DailyLight.inspect().active&&DailyLight.inspect().animated");
  report.audio={score:'潮光手记',start:6,seconds:24,source:'original FLAC, not a capture of the sound processor'};
  report.boundaries.push('Isolated native renderer. Toast, cursor and exit hint omitted. Nearest frame at 60 Hz.');
  const clips=report.clips=[];
  let frames=null;
  await call('Page.enable');
  connection.ws.addEventListener('message',event=>{
    if(!event.data.includes('"Page.screencastFrame"'))return;
    const msg=JSON.parse(event.data);
    if(msg.method!=='Page.screencastFrame')return;
    const {sessionId,metadata,data}=msg.params;
    call('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    if(frames)frames.push({time:metadata.timestamp,bytes:Buffer.from(data,'base64')});
  });
  const pointer=(type,x,y)=>call('Input.dispatchMouseEvent',{type,x,y,button:'left',
    buttons:type==='mouseReleased'?0:1,clickCount:type==='mouseMoved'?0:1});
  const drag=async(seconds,at)=>{
    const start=performance.now();
    await pointer('mousePressed',...at(0));
    for(;;){
      await wait(12);
      const t=Math.min(1,(performance.now()-start)/(seconds*1000));
      await pointer('mouseMoved',...at(t));
      if(t===1)break;
    }
    await pointer('mouseReleased',...at(1));
  };
  const tap=async p=>{await pointer('mousePressed',...p);await wait(72);await pointer('mouseReleased',...p);};
  const output=[];
  for(const id of ['daily','sound','bamboo_dawn','dusk_beacon']){
    const start=6+6*clips.length;
    await ev('setPlaybackIntent(false);audio.pause();showSceneOnly(false);true');
    await seek(start-1);
    if(id==='sound'){
      await click('#dailySound');await click('[data-tune=headphones]');
      await click('[data-sound-tab=effects]');await click('[data-sound-preset=cinema]');
      await click('[data-sound-tab=field]');
    }else if(id!=='daily'){
      if(await ev('SoundLab.inspect().opened'))await click('#soundLabClose');
      await ev(`(async()=>{await ListeningDesign.go('immersive');
        applyAmbientPreset('${id}',{announce:false,persist:false});requestVisualPreview()})()`);
      await until(`NextScenes.inspect().active==='${id}'&&NextScenes.inspect().webgl&&!SceneTransitions.status().snapshot`);
      await ev('showSceneOnly(true);true');
      assert(await ev('state.sceneViewing'),'unobstructed scene '+id);
    }
    await wait(770);
    const offsets=[],wall=Date.now();
    const gate=async sec=>{
      while(Date.now()-wall<14500){
        const [clock,at]=await ev('[Date.now()/1000,audio.currentTime]');
        if(at>start-.62)offsets.push(clock-at);
        if(at>=start+sec)return;
        await wait(22);
      }
      throw Error('Playback stalled in '+id);
    };
    await ev('setPlaybackIntent(true);playAudio()');await gate(-.36);
    frames=[];
    await call('Page.startScreencast',{format:'jpeg',quality:95,maxWidth:width,maxHeight:height,everyNthFrame:1});
    if(id==='daily'){
      const [x,y,w,h,b]=await ev(`(()=>{const r=$('.player-stage').getBoundingClientRect();
        return [r.x,r.y,r.width,r.height,DailyLight.inspect().base]})()`);
      await gate(.55);await tap([x+w*.63,y+h*(b-.1)]);
      await gate(1.65);
      const pathAt=t=>[x+w*(.25+.59*t),y+h*(b-.103+.052*Math.sin(8.1*t))];
      report.start=await ev('document.elementFromPoint('+pathAt(0).join(',')+').outerHTML.slice(0,100)');
      await drag(1.25,pathAt);
      report.daily=await ev('DailyLight.inspect()');
      assert(await ev('DailyLight.inspect().trail>0'),'visible trace in the standard player');
      await gate(3.64);
      await drag(.94,t=>[x+w*(.91-.42*t),y+h*(b-.11-.28*(1-t)**3+.048*Math.sin(8*t))]);
    }else if(id==='sound'){
      const [sx,sy,x,y]=await ev(`(()=>{const s=$('.sound-field');s.scrollIntoView({block:'nearest',behavior:'instant'});
        const m=s.getScreenCTM();return [m.a,m.d,m.e,m.f]})()`);
      await gate(.52);await drag(1.9,t=>[x+sx*(300+102*Math.sin(t*5.4)),y+sy*(152-84*Math.sin(t*2.25))]);
      const edited=await ev('SoundLab.inspect().prefs.yaw');
      await gate(3.13);await click('#soundCompare');
      assert(await ev('SoundLab.inspect().prefs.yaw')!==edited,'compare returns to the original angle');
      await gate(4.55);await click('#soundCompare');
      assert(await ev('SoundLab.inspect().prefs.yaw')===edited,'compare restores the complete drag');
    }else if(id==='bamboo_dawn'){
      const point=await ev(`(()=>{const f=nextSceneFrame(performance.now(),1);
        for(const x of [.60,.68,.75,.54])for(const y of [.63,.60,.56,.52])
          if(BambooCore.pickGround(x,y,f.width/f.height)&&!f.safeRects.some(r=>x*f.width>=r.x&&x*f.width<=r.right&&y*f.height>=r.y&&y*f.height<=r.bottom))
            return [x*f.width,y*f.height];})()`);
      assert(point,'visible path for a grove gesture');
      const [x,y]=point;
      await gate(.83);await drag(.36,t=>[x+34*(1-t),y]);
      assert(await ev('!!BambooScene.inspect().gust'),'a leftward drag stirs the grove');
      await gate(3.41);await drag(.36,t=>[x-34*(1-t),y]);
    }else{
      await gate(.53);await tap([width*.35,height*.83]);
      await gate(1.76);await drag(1.45,t=>[width*(.17+.58*t),height*(.765+.054*Math.sin(8.4*t))]);
      assert(await ev('BeaconScene.inspect().links>0'),'a connected trail crosses the sea');
      await gate(3.91);await tap([width*.57,height*.84]);
      await gate(5.24);await ev("WindowMotion.exit('close');true");
      await gate(5.49);
      assert(await ev("ParticleMotes.inspect().families.exit>0"),'live window dissipates over the closing shot');
    }
    await gate(6.22);await call('Page.stopScreencast');await wait(130);
    const shot=frames;frames=null;
    offsets.sort((a,b)=>a-b);shot.sort((a,b)=>a.time-b.time);
    const base=offsets[Math.floor(offsets.length/2)]+start;
    assert(shot.length>90&&shot[0].time<base+.08&&shot.at(-1).time>base+5.9,'recorded full clip '+id);
    clips.push({id,start,frames:shot.length,first:shot[0].time-base,last:shot.at(-1).time-base});
    for(let i=0,j=0;i<360;i++){
      const t=base+i/60;
      while(j+1<shot.length&&shot[j].time+shot[j+1].time<=2*t)j++;
      output.push(shot[j].bytes);
    }
    fs.writeFileSync(path.join(out,id+'.jpg'),output.at(-201));
    report.screenshots.push(id+'.jpg');
    if(id==='dusk_beacon'){
      fs.writeFileSync(path.join(out,'exit.jpg'),output.at(-29));
      report.screenshots.push('exit.jpg');
    }
  }
  await ev('setPlaybackIntent(false);audio.pause();true');
  const ff=spawn(encoder,['-v','error','-n','-f','image2pipe','-framerate','60','-vcodec','mjpeg','-i','pipe:0',
    '-ss','6','-i',score,'-t','24','-vf','format=yuv420p','-c:v','libx264','-crf','17','-preset','fast','-threads','5',
    '-af','afade=t=in:st=0:d=0.22,afade=t=out:st=22.7:d=1.3','-c:a','aac','-b:a','192k','-movflags','+faststart',movie],
    {windowsHide:true,stdio:['pipe','ignore','inherit']});
  const done=once(ff,'close');
  for(const b of output)if(!ff.stdin.write(b))await once(ff.stdin,'drain');
  ff.stdin.end();
  assert((await done)[0]===0&&fs.statSync(movie).size>100000,'synchronized local MP4 created');
};

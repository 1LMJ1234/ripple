'use strict';
const fs=require('node:fs'),path=require('node:path');

// Run inside the player, with no screenshot, CDP round-trip or pixel readback
// inside the timed windows. The first rAF is scheduled *before* selection so
// synchronous construction and any long frame during handoff remain visible.
async function switchTiming(){
  const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())));
  const ms=n=>Math.round(n*100)/100;
  const measure=async id=>{
    const prepared=[ChronographArt.prepared?.(),MarqueeArt.prepared?.(),HanabiArt.prepared(),GiltwoodArt.prepared()];
    const from=LyricScenes.inspect().active||MusicSpace.mode;
    const times=[await frame()],start=times[0],songStart=audio.currentTime;
    let running=true,firstVisible;
    const sample=()=>{
      if(!running)return;
      const now=performance.now();
      times.push(now);
      if(firstVisible===undefined){
        const s=LyricScenes.inspect();
        if(s.active===id&&s.frame&&s.width>0)firstVisible=now-start;
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    let sync,returned;
    try{
      const call=performance.now(),done=ListeningStudio.chooseScenicStage(id);
      sync=performance.now()-call;
      await done;
      returned=performance.now()-call;
      const end=Math.max(start+700,performance.now()+160);
      while(times.at(-1)<end)await frame();
    }finally{running=false;}
    const gaps=times.slice(1).map((t,i)=>t-times[i]);
    const sorted=[...gaps].sort((a,b)=>a-b);
    return {prepared,from,id,syncMs:ms(sync),resolvedMs:ms(returned),
      firstReadyRafMs:firstVisible===undefined?null:ms(firstVisible),
      rafMs:gaps.map(ms),p95Ms:ms(sorted[Math.ceil(sorted.length*.95)-1]),
      longestMs:ms(sorted.at(-1)),over50:gaps.filter(x=>x>50).length,
      active:LyricScenes.inspect().active,playing:!audio.paused&&audio.currentTime>songStart};
  };
  const result={entry:await measure('murmuration'),first:[],repeat:[]};
  for(const round of [result.first,result.repeat])
    for(const id of ['chronograph','marquee','hanabi','pixelport','giltwood','murmuration'])round.push(await measure(id));

  // Interrupt the preceding transition before it finishes. Wait for stale
  // work to finish as well, otherwise an old selection can win after the test.
  const pending=[];
  for(const id of ['hanabi','pixelport','giltwood','chronograph','murmuration','marquee']){
    pending.push(ListeningStudio.chooseScenicStage(id));
    await frame();
  }
  await Promise.all(pending);
  await new Promise(resolve=>setTimeout(resolve,750));
  result.rapid={selected:ListeningStudio.selectedScenicStage(),active:LyricScenes.inspect().active,
    playing:!audio.paused};
  return result;
}

// Executed in the renderer. The test canvas shares neither pixels nor the
// transport of the live stage. Only the requested score inputs change.
function measure(id){
  const stage=LyricScenes.inspect(),width=stage.width,height=stage.height;
  const canvas=document.createElement('canvas'),probe=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  probe.width=198;probe.height=128;
  const ctx=canvas.getContext('2d',{alpha:false}),g=probe.getContext('2d',{willReadFrequently:true});
  const shots={};
  function render(crest,low=0,mid=0,high=0,name){
    ctx.clearRect(0,0,width,height);
    const lead=name==='chorus'||name==='encore'?1:name==='build'?.64:0;
    const wake=name==='wake'?.8:0;
    const lift=LyricChoreography.passage({crest,lead,wake});
    LyricScenes.paint(ctx,width,height,id,{t:15.42,low,mid,high,crest,progress:.52,index:5,reduced:false,energy:.48,
      ...(['hanabi','pixelport','giltwood'].includes(id)?{lead,wake,lift}:null)});
    g.drawImage(canvas,0,0,198,128);
    if(name)shots[name]=canvas.toDataURL('image/webp',.945).split(',')[1];
    return g.getImageData(0,0,198,128).data;
  }
  function compare(a,b){
    let drift=0,changed=0,marked=0;
    for(let i=0;i<a.length;i+=4){
      const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
      drift+=d;changed+=Number(d>3);marked+=Number(d>12);
    }
    return {drift:4*drift/a.length,changed:4*changed/a.length,marked:4*marked/a.length};
  }
  const verse=render(0,0,0,0,'verse');
  const build=render(.31,.24,.16,-.12,'build');
  const chorus=render(.84,0,0,0,'chorus');
  const wake=render(.11,-.16,-.22,.25,'wake');
  const encore=render(.84,.43,-.39,.55,'encore');
  const register={low:compare(verse,render(0,.56)),mid:compare(verse,render(0,0,.56)),high:compare(verse,render(0,0,0,.56))};
  const pair=compare(verse,chorus);
  pair.repeat=compare(verse,render(0)).drift;
  return {shots,register,pair,sequence:{lead:compare(verse,build),trace:compare(verse,wake),return:compare(chorus,encore)}};
}

// This comparison drives the same DOM and stage renderer as playback, but
// freezes the lyric and media clock. The live recording uses no such hooks.
async function compareLyricShots(id,ev,wait,capture,assert){
  await ev(`(()=>{
    const native=LyricScenes.frame;
    const line={t:13.92,text:'潮声越过礁石',words:[
      {text:'潮声',startTime:13.92,endTime:14.54},
      {text:'越',startTime:14.69,endTime:15.04},
      {text:'过',startTime:15.04,endTime:16.42},
      {text:'礁石',startTime:16.42,endTime:17.17}
    ]};
    const lines=[line,{t:17.29,text:'星光漫过堤岸'}];
    window.__verseShot=(time,crest,revision,seeking=true)=>{
      const cue={lines,section:'singing',time,revision,seeking,index:time>=17.29?1:0};
      const again=revision===17,lead=revision===15,wake=revision===16;
      const score={energy:.48,crest,groove:again?{low:.43,mid:-.39,high:.55}:{low:0,mid:0,high:0},
        story:{lead:lead?.69:crest,wake:wake?.85:crest*.51,encore:again?.92:0}};
      native(document.getElementById('performanceStage'),'${id}',cue,{score,scale:1,paused:false});
      return LyricScenes.inspect().frame;
    };
    window.__resumeShot=()=>{LyricScenes.frame=native;delete window.__verseShot;delete window.__resumeShot;};
    LyricScenes.frame=()=>{};
    return true;
  })()`);
  try{
    const test=await ev(`(()=>{
      const wait=__verseShot(14.6,0,10);
      const held=__verseShot(15.73,.84,11);
      const late=__verseShot(17.12,.84,11,false);
      const next=__verseShot(17.31,.84,11,false);
      const rewind=__verseShot(13.92,.84,12);
      return {gap:wait.voice,held:held.voice,launch:held.seeds,carry:next.seeds,rewind:rewind.seeds};
    })()`);
    assert(test.gap===0&&test.held>0&&test.launch>0,id+' respects the word gap and sustained syllable');
    assert(test.carry>0&&test.rewind===0,id+' particles continue on a line change and clear on a seek');
    for(const [name,crest,rev] of [['verse',0,13],['build',.38,15],['chorus',.84,14],['wake',.13,16],['encore',1,17]]){
      const a=await ev('__verseShot(15.56,'+crest+','+rev+')');
      const peak=crest>.8;
      assert((peak?a.lift>.84:crest?a.lift>0&&a.lift<.84:a.lift===0)&&a.voice>.5&&a.seeds>0,id+' illustrated '+name+' at the identical vowel');
      await wait(115);await capture(id+'-lyric-'+name);
      test[name]=a;
    }
    return test;
  }finally{await ev('__resumeShot();true');}
}

module.exports=async({evaluate:ev,wait,report,assert,capture,seek,out})=>{
  const audioPrefs='JSON.stringify([state.volume,audio.volume,audio.muted,state.eqGains,state.audioFx,SoundLab.inspect().prefs])';
  const before=await ev(`({time:audio.currentTime,style:ListeningStudio.inspect().prefs.stageStyle,viewing:state.sceneViewing,
    comfort:state.comfortMotion,paused:audio.paused,sound:${audioPrefs}})`);
  const motions={hanabi:'cinders',pixelport:'keycaps',giltwood:'brush',murmuration:'wings',chronograph:'escapement',marquee:'footlights'};
  report.performances={};
  assert(await ev('MarqueeArt.ready()===4'),'four packaged theatre textures decoded before the first cue');
  const inspect=`(()=>{
    const s=LyricScenes.inspect(),line=document.querySelector('.song-picture:not([hidden]) .picture-line');
    const r=line?.getBoundingClientRect();
    return {...s,playing:!audio.paused,time:audio.currentTime,visible:!!(r&&r.width>0&&r.height>0&&
      r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1&&
      line.textContent.trim()&&line.textContent===s.text&&line.checkVisibility({opacityProperty:true,visibilityProperty:true}))};
  })()`;
  try{
    await ev('showSceneOnly(false);true');
    await seek(12.12);
    const timing=report.switching=await ev(`(${switchTiming.toString()})()`);
    for(const [key,list] of [['entry',[timing.entry]],['first',timing.first],['repeat',timing.repeat]]){
      assert(list.every(s=>s.playing&&s.active===s.id&&s.firstReadyRafMs!==null&&s.rafMs.length>1),
        'song and stage advance throughout '+key+' selection');
      console.log('switch',key,list.map(s=>s.id+' sync '+s.syncMs+' ms, longest rAF '+s.longestMs+' ms').join(' / '));
    }
    assert(timing.rapid.selected==='marquee'&&timing.rapid.active==='marquee'&&timing.rapid.playing,
      'rapid selection keeps the last stage after earlier transitions settle');
    report.illustratedTiming={};
    for(const id of Object.keys(motions)){
      await ev(`(async()=>{showSceneOnly(false);await ListeningStudio.chooseScenicStage('${id}');return true;})()`);
      await seek(18.05);
      const deadline=Date.now()+11000;
      let first;
      do{await wait(130);first=await ev(inspect);}while((first.active!==id||!first.visible||!first.frame)&&Date.now()<deadline);
      assert(first.active===id&&first.visible&&first.frame?.index>=0,'scenic lyrics visible in '+id);
      assert(first.motion===motions[id],'scene-specific lyric motion '+motions[id]+' in '+id);
      await wait(930);
      const current=await ev(inspect);
      assert(current.active===id&&current.visible&&current.playing&&current.time>first.time&&current.painted>first.painted+1,
        'live scenic lyric frames advance in '+id);
      await capture('stage-'+id);
      await ev('showSceneOnly(true);true');await wait(420);
      assert(await ev("state.sceneViewing&&document.querySelector('.song-picture').clientWidth>=innerWidth*.97&&document.querySelector('.song-picture').clientHeight>=innerHeight*.96"),'edge-to-edge lyric scenery '+id);
      await capture('wide-'+id);
      report.illustratedTiming[id]=await compareLyricShots(id,ev,wait,capture,assert);
      await ev('showSceneOnly(false);true');await wait(420);
      const {shots,...sample}=await ev(`(${measure.toString()})('${id}')`);
      report.performances[id]={...sample,first,current,frames:current.painted-first.painted};
      for(const name of ['verse','build','chorus','wake','encore']){
        const image=Buffer.from(shots[name],'base64');
        if(image.toString('ascii',8,12)!=='WEBP')throw Error('WebP encoding failed for '+id);
        fs.writeFileSync(path.join(out,id+'-'+name+'.webp'),image);
      }
      assert(sample.pair.drift>Math.max(['hanabi','pixelport','giltwood'].includes(id)?1:.1,2*sample.pair.repeat)&&sample.pair.changed>.001,'fixed time, different passage in '+id);
      for(const [band,d] of Object.entries(sample.register)){
        assert(d.drift>Math.max(.0001,2*sample.pair.repeat)&&d.changed>0,'isolated '+band+' motion in '+id);
      }
      console.log('stage',id,current.painted-first.painted,sample.pair.drift.toFixed(3));
    }
    await ev('setPlaybackIntent(false);audio.pause();true');
    await wait(320);
    const held=await ev(inspect);
    await wait(380);
    const still=await ev(inspect);
    assert(!held.playing&&!still.playing&&still.visible&&still.text===held.text&&
      held.frame?.t===still.frame?.t&&held.frame?.progress===still.frame?.progress,
      'pause holds lyric time, text and sung progress');
    await seek(42.4);
    const deadline=Date.now()+2600;
    let jumped;
    do{await wait(90);jumped=await ev(inspect);}while((!jumped.visible||jumped.text!=='让光停留')&&Date.now()<deadline);
    assert(!jumped.playing&&jumped.visible&&jumped.text==='让光停留'&&jumped.frame?.index!==held.frame?.index,
      'paused seek resolves the authored lyric at the destination');
    await ev('(async()=>{setPlaybackIntent(true);await playAudio();state.comfortMotion=true;return true;})()');
    await wait(450);
    const quiet=await ev(inspect);
    assert(quiet.playing&&quiet.time>jumped.time&&quiet.visible&&quiet.frame?.reduced&&
      ['low','mid','high','crest'].every(k=>quiet.frame[k]===0),
      'comfortable motion keeps readable lyrics and suppresses stage modulation');
    await ev('state.comfortMotion=false;true');await wait(350);
    assert(await ev('!LyricScenes.inspect().frame.reduced&&ScenePulse.inspect().enabled&&!audio.paused'),
      'motion resumes in place with the same song');
    assert(await ev(audioPrefs)===before.sound,'scene selection, seek and reduced motion preserve volume, EQ and sound profile');
  }finally{
    await ev(`state.comfortMotion=${!!before.comfort};true`);
    await ev(`(async()=>{ListeningStudio.set('stageStyle',${JSON.stringify(before.style)});await ListeningDesign.go('immersive');showSceneOnly(${!!before.viewing});return true;})()`);
    await seek(before.time);
    if(await ev('audio.paused')!==before.paused)await ev(before.paused?'setPlaybackIntent(false);audio.pause();true':'(async()=>{setPlaybackIntent(true);await playAudio();return true;})()');
  }
};

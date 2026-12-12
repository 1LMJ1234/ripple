'use strict';

// Run with two real local imports in the isolated next-stage QA profile.
module.exports=async({evaluate,assert,capture,wait,report})=>{
  const audit=report.continuity={};
  const go=mode=>evaluate(`ListeningDesign.go('${mode}')`);
  const delta=(a,b)=>a&&b?Math.max(...['x','y','width','height'].map(k=>Math.abs(a[k]-b[k]))):Infinity;
  const until=async(expression,limit=4000)=>{
    for(const start=Date.now();Date.now()-start<limit;){
      const value=await evaluate(expression);
      if(value)return value;
      await wait(25);
    }
    throw Error('Timed out waiting for '+expression);
  };
  const resume=async mode=>{await evaluate('__resumeArt()');await go(mode);};
  const identity=()=>evaluate('JSON.stringify([state.tracks[state.current].id,state.currentQueueEntryId,state.trackSelectionGeneration,audio.src,state.playQueue])');
  await evaluate(`(async()=>{
    await EntryMotion.finished;
    Appearance.set('gallery');state.comfortMotion=false;syncComfortMotion();
    await ListeningDesign.go('standard');
    window.__rect=node=>{
      if(!node)return null;
      const {x,y,width,height}=node.getBoundingClientRect();return {x,y,width,height};
    };
    window.__coverState=()=>{
      const copy=$('.motion-artwork'),anim=copy?.getAnimations()[0];
      const surface=ListeningDesign.artworkSurface(),target=surface?.node;
      const image=copy?.querySelector('.motion-artwork-face'),grooves=copy?.querySelector('.motion-artwork-pressing');
      const transform=image&&getComputedStyle(image).transform;
      const matrix=new DOMMatrixReadOnly(transform&&transform!=='none'?transform:undefined);
      return {angle:Math.atan2(matrix.b,matrix.a),grooves:grooves&&Number(getComputedStyle(grooves).opacity),
        rotation:surface?.discAngle,box:__rect(copy),opacity:copy&&Number(getComputedStyle(copy).opacity),target:surface?.rect||__rect(target),
        frames:anim?.effect.getKeyframes().length,image:image?.getAttribute('src')===RecordArt.artwork(state.tracks[state.current]),
        owner:target?.id||target?.parentElement?.dataset.instance||'',muted:target?.classList.contains('motion-artwork-muted'),
        count:document.querySelectorAll('.motion-artwork').length};
    };
    window.__controls=()=>Object.fromEntries(['.transport','#play','#likeButton','#next','#currentTime','#duration','#seek','#volumeMute','#volume','#volumeValue','#queueButton'].map(id=>[id,__rect($(id))]));
    window.__takeAnimations=()=>['.motion-artwork','.transport','.deck-console'].flatMap(id=>$(id)?.getAnimations({subtree:true})||[])
      .filter(a=>a.constructor.name==='Animation'&&a.effect.getTiming().iterations===1);
    window.__freezeArt=progress=>{
      for(const animation of __takeAnimations()){
        animation.pause();animation.currentTime=progress*animation.effect.getTiming().duration;
      }
      return __coverState();
    };
    window.__resumeArt=()=>{for(const anim of __takeAnimations())if(anim.playState==='paused')anim.play();};
    window.__artMatches=()=>{
      const track=state.tracks[state.current],img=RecordArt.artwork(track);
      return {original:!!track.coverUrl,
        reader:$('#readingRecordArt').getAttribute('src')===img,stage:$('#stageRecordArt').getAttribute('src')===img,
        vinyl:$('#vinylLabel').getAttribute('href')===img,
        player:$('#cover .cover-art').style.backgroundImage.includes(img),mini:$('#miniPlayerCover').style.backgroundImage.includes(img)};
    };
    replacePlayQueue([state.tracks[1].id,state.tracks[1].id,state.tracks[0].id]);
  })()`);
  audit.fallback=await evaluate('__artMatches()');
  const consistent=a=>a.reader&&a.stage&&a.vinyl&&a.player&&a.mini;
  assert(!audit.fallback.original&&consistent(audit.fallback),'one local sleeve spans the player, mini player, reader, stage and record');
  await capture('01-player');
  const expand=async()=>{
    await go('collage');
    await until('MusicSpace.inspect().wallRaf===0');
    await evaluate(`(()=>{
      const target=$('#collageOutcome');target.value='standard';target.dispatchEvent(new Event('change'));
      const viewport=$('#collageViewport').getBoundingClientRect();
      const cards=Array.from(document.querySelectorAll('.queue-poster')).filter(c=>state.playQueue.some(slot=>slot.trackId===state.tracks[1].id&&slot.queueEntryId===c.dataset.entry));
      const distance=c=>{const r=__rect(c);return Math.hypot(r.x+r.width/2-(viewport.left+viewport.width*.5),r.y+r.height/2-(viewport.top+viewport.height*.5))};
      cards.sort((a,b)=>distance(a)-distance(b))[0].click();
    })()`);
    await until('MusicSpace.inspect().wallRaf===0');
    await wait(320);
  };
  const activate=key=>evaluate(`(()=>{
    const card=$('.queue-poster.expanded:not(.current)'),art=card.querySelector('.poster-art');
    const picked={controls:__controls(),from:__rect(art),entry:card.dataset.entry,instance:card.dataset.instance,
      prior:__rect(ListeningDesign.artworkSurface()?.node),track:state.tracks[state.current].id};
    const expected=state.playQueue.filter(slot=>slot.queueEntryId!==picked.entry);
    if(${key})card.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    else card.querySelector('[data-poster-play]').click();
    return {...picked,chosen:state.currentQueueEntryId,sameTrack:state.tracks[state.current].id===picked.track,
      queue:JSON.stringify(expected)===JSON.stringify(state.playQueue),start:__coverState(),dockStart:__controls(),
      mid:__freezeArt(.48),dockMid:__controls()};
  })()`);
  await expand();await capture('02-confirmed-poster');
  const p=audit.pick=await activate(false);
  assert(!p.sameTrack&&p.chosen===p.entry&&p.queue,'playing one of two equal queued tracks consumes only that slot');
  assert(delta(p.from,p.prior)>5&&delta(p.from,p.start.box)<1,'the exact expanded poster supplies the origin, even while the old head is mounted');
  assert(p.start.image&&p.mid.image&&p.mid.count===1&&p.mid.muted&&p.mid.frames>=20,'the activated picture stays on one moving layer');
  await capture('03-poster-flight');await resume('standard');
  await evaluate("setPlaybackIntent(false);audio.pause();setLyrics([{t:0,text:'晨光透过雾里的车窗'},{t:4,text:'一圈圈波纹落进你手心'}],'')");
  const media=await identity();
  const dockTo=audit.dockTo=await evaluate('__controls()');
  const visible=Object.keys(dockTo).filter(k=>dockTo[k].width&&p.controls[k].width);
  const originError=audit.originError=Object.fromEntries(visible.map(k=>[k,delta(p.controls[k],p.dockStart[k])]));
  assert(visible.includes('#play')&&visible.includes('#seek')&&Math.max(...Object.values(originError))<3,'the dock, controls, time and seek rail begin at their displayed coordinates');
  const aligned=visible.every(k=>{
    const a=p.controls[k],b=dockTo[k],actual=p.dockMid[k],expected={};
    for(const prop in a)expected[prop]=a[prop]+(b[prop]-a[prop])*.470016;
    return delta(expected,actual)<3;
  });
  assert(aligned,'the complete transport follows the same clock without double scaling');
  await capture('04-player-destination');
  audit.reader=await evaluate(`(()=>{ListeningDesign.go('lyrics');return __freezeArt(.5)})()`);
  assert(audit.reader.image&&audit.reader.count===1,'reading mode carries the same picture across the theme change');
  await capture('05-into-reader');await resume('lyrics');await capture('06-lyrics-page');
  await evaluate("RecordPlayer3D.setMode('2d',{animate:false})");
  const readerVisible=await evaluate("!!$('#readingRecordArt').getClientRects().length");
  if(!readerVisible)await go('standard');
  audit.disc=await evaluate(`(()=>{ListeningDesign.go('vinyl');return __freezeArt(.9)})()`);
  assert(audit.disc.grooves>.9&&audit.disc.muted&&audit.disc.image,'the label, spindle and grooves arrive before the real platter becomes visible');
  await capture('07-landing');await resume('vinyl');
  audit.plate=await evaluate(`(()=>{
    const animation=$('#spinningRecord').getAnimations()[0];
    animation.pause();animation.currentTime=animation.effect.getTiming().duration*.29;
    return __coverState();
  })()`);
  assert(delta(audit.disc.target,audit.plate.target)<1.5,'the real platter stays under the landing point after lyric layout and the console reflow');
  await capture('08-rotated-vinyl');
  audit.leave=await evaluate(`(()=>{
    ListeningDesign.go('standard');
    const start=__freezeArt(0);return {start,early:__freezeArt(.08)};
  })()`);
  const initial=audit.leave.start;
  assert(Math.abs(audit.plate.rotation-1.822)<.01&&Math.abs(initial.angle-audit.plate.rotation)<.002&&delta(audit.plate.target,initial.box)<1,'leaving a paused record preserves the platter angle and actual bounds');
  await capture('09-leave');await resume('standard');
  audit.back=await evaluate(`(()=>{ListeningDesign.go('vinyl');return __freezeArt(.5)})()`);
  await capture('10-into-deck');await resume('vinyl');
  audit.reversal=await evaluate(`(()=>{
    ListeningDesign.go('standard');
    const copy=$('.motion-artwork'),before=__freezeArt(.45),controls=__controls();
    ListeningDesign.go('vinyl');
    return {before,controls,after:__freezeArt(0),returned:__controls(),same:copy===$('.motion-artwork')};
  })()`);
  const r=audit.reversal;
  assert(r.same&&delta(r.before.box,r.after.box)<1&&Math.abs(r.before.grooves-r.after.grooves)<.01&&Math.abs(r.before.angle-r.after.angle)<.01,
    'reversing carries the same layer, label angle and groove intensity');
  assert(delta(r.controls['#play'],r.returned['#play'])<2&&delta(r.controls['.transport'],r.returned['.transport'])<2,'reversing keeps the real play button and its dock anchored');
  await resume('vinyl');
  audit.before3d=await evaluate(`(()=>{
    const spin=$('#spinningRecord').getAnimations()[0];spin.pause();
    spin.currentTime=spin.effect.getTiming().duration*.29;
    const angle=__coverState().rotation;RecordPlayer3D.setMode('3d');return angle;
  })()`);
  await until('RecordPlayer3D.inspect().error||RecordPlayer3D.inspect().ready&&!RecordPlayer3D.inspect().morphing&&RecordPlayer3D.inspect().coverReady',12000);
  audit.webgl=await evaluate("RecordPlayer3D.inspect().error||'ready'");
  audit.after3d=await evaluate('RecordPlayer3D.inspect().recordAngle');
  audit.original=await evaluate(`(()=>{
    // Emulate an asynchronously arriving non-square cover on the same track.
    const canvas=document.createElement('canvas');canvas.width=360;canvas.height=240;
    const ctx=canvas.getContext('2d'),g=ctx.createLinearGradient(0,0,360,240);
    g.addColorStop(0,'#244b52');g.addColorStop(1,'#dca558');ctx.fillStyle=g;ctx.fillRect(0,0,360,240);
    ctx.strokeStyle='#fbefd6';ctx.lineWidth=2;
    for(let i=0;i<12;i++){ctx.beginPath();ctx.ellipse(180,120,40+i*6,15+i*4,.4,0,2*Math.PI);ctx.stroke();}
    const track=state.tracks[state.current];track.coverUrl=canvas.toDataURL();applyCover(track);
    return __artMatches();
  })()`);
  assert(audit.original.original&&consistent(audit.original),'real art wins on every surface when it becomes available after selection');
  if(audit.webgl==='ready'){
    assert(await until('RecordPlayer3D.inspect().coverSource===state.tracks[state.current].coverUrl'),'the 3D texture updates without a track change');
    await wait(180);await capture('11-3d-label');
    await evaluate("RecordPlayer3D.setMode('2d')");
    await until('!RecordPlayer3D.inspect().morphing');
    audit.return2d=await evaluate('__coverState().rotation');
    const drift=audit.before3d+audit.after3d;
    assert(Math.abs(Math.atan2(Math.sin(drift),Math.cos(drift)))<.01&&Math.abs(audit.before3d-audit.return2d)<.01,
      'switching a paused record through 2D, 3D and back preserves its printed angle');
    await evaluate("RecordPlayer3D.setMode('3d')");
    await until('RecordPlayer3D.inspect().ready&&!RecordPlayer3D.inspect().morphing');
    audit.projected=await evaluate(`(()=>{
      const before=__coverState();ListeningDesign.go('standard');return {before,start:__freezeArt(0),mid:__freezeArt(.45)};
    })()`);
    const v=audit.projected;
    assert(v.start.image&&delta(v.before.target,v.start.box)<1&&Math.abs(v.before.rotation-v.start.angle)<.01,'the 3D camera projection supplies the departure bounds and label angle');
    await capture('12-projected-return');await resume('standard');
  }else await go('standard');
  assert(await identity()===media,'space changes preserve the playback source, selection and queue slots');
  await expand();
  assert(await identity()===media,'confirming another copy of the current track does not start it');
  const duplicate=audit.duplicate=await activate(true);
  assert(duplicate.sameTrack&&duplicate.entry!==p.entry&&duplicate.chosen===duplicate.entry&&duplicate.queue,'Enter consumes the confirmed duplicate of the playing track and preserves all remaining slots');
  assert(delta(duplicate.from,duplicate.start.box)<1&&duplicate.mid.image,'the activated duplicate starts from its own tile with the real cover');
  await capture('13-repeat-entry');await resume('standard');
  await evaluate(`setPlaybackIntent(false);audio.pause();ListeningStudio.set('stageStyle','pv');
    setLyrics([{t:0,text:'光落在唱片上'},{t:4,text:'风从远处吹来'}],'')`);
  const pvMedia=await identity();
  const pv=audit.pv=await evaluate(`(()=>{
    ListeningDesign.go('stage');
    const start=__freezeArt(0),mid=__freezeArt(.34);
    return {start,mid,active:!$('#pvStageField').hidden,muted:$('#pvStageField').classList.contains('motion-artwork-muted')};
  })()`);
  assert(pv.active&&!pv.muted&&pv.mid.image&&pv.mid.opacity>.2&&pv.mid.opacity<.8&&pv.mid.box.width<pv.start.box.width,
    'entering PV draws the moving sleeve inward without hiding the lyric field');
  await capture('14-pv-arrival');await resume('stage');
  const pvBack=audit.pvBack=await evaluate(`(()=>{
    const focus=__coverState().target;
    ListeningDesign.go('standard');
    const start=__freezeArt(0),copy=$('.motion-artwork'),mid=__freezeArt(.39);
    ListeningDesign.go('stage');
    return {focus,start,mid,reversed:__freezeArt(0),same:copy===$('.motion-artwork'),late:__freezeArt(.8)};
  })()`);
  assert(delta(pvBack.focus,pvBack.start.box)<1&&pvBack.start.opacity===0&&pvBack.mid.opacity>.2&&pvBack.mid.opacity<.8,
    'leaving PV opens the sleeve from the same soft focal point');
  assert(pvBack.same&&delta(pvBack.mid.box,pvBack.reversed.box)<1&&Math.abs(pvBack.mid.opacity-pvBack.reversed.opacity)<.01&&pvBack.late.opacity<.01,
    'a rapid PV reversal retains the visible bounds and opacity, then clears the lyrics');
  await resume('stage');await capture('15-pv-settled');await go('standard');
  assert(await identity()===pvMedia,'PV stage transitions never replace the selected audio or duplicate its queue slot');
  await evaluate('state.comfortMotion=true;syncComfortMotion()');
  await go('vinyl');await go('standard');
  audit.final=await evaluate('__coverState()');
  assert(await evaluate(`!document.querySelector('.motion-artwork,.motion-artwork-muted,.motion-artwork-pressing')&&!UiMotion.status().artwork
    &&!RecordPlayer3D.inspect().artworkInTransit&&!ParticleMotes.inspect().artworkTrail`),'reduced motion keeps no copies, hidden surfaces, trails or deck holds');
};

'use strict';
module.exports=async({evaluate:ev,assert,click,key,wait,seek,report,capture,call})=>{
  const until=async(expression,label,ms=5200)=>{
    const t=Date.now();
    while(Date.now()-t<ms){
      if(await ev(expression))return assert(true,label);
      await wait(62);
    }
    throw Error(label+' '+JSON.stringify(await ev("({status:BrowsePlayer.inspect(),time:audio.currentTime,track:state.current,view:state.activeView,paused:audio.paused,caption:$('#miniCueText').textContent,motion:motionAllowed(),errors:window.__nextErrors})")));
  };
  report.boundaries.push('The main player and browse controls share one playback clock. Real gain is measured upstream of Electron output mute.');
  await ev(`(async()=>{
    await EntryMotion.finished;
    Appearance.set('dark');applyMaterial('liquid');
    setVolume(62);
    window.__dockAudio=()=>JSON.stringify({current:state.current,id:state.tracks[state.current]?.id,
      gen:state.trackSelectionGeneration,src:audio.currentSrc,queue:state.playQueue,
      eq:state.eqGains,tone:state.audioFx,prefs:SoundLab.inspect().prefs});
    window.__dockMedia=audio;
    switchView('online');SourceBrowser.pick('mix');
    setPlaybackIntent(true);
    await playAudio();
    audio.loop=true;
  })()`);
  await until('BrowsePlayer.inspect().frames>5&&BrowsePlayer.inspect().peak>1&&BrowsePlayer.inspect().source==="cover"','a real instrumental signal and its artwork tint reach the online player');
  const layout=async()=>ev(`(()=>{
    const selectors=['#miniPlayerOpen','#miniCue','.mini-player-actions','.mini-player-timeline','.mini-volume'];
    const boxes=selectors.map(id=>{
      const node=$(id),r=node.getBoundingClientRect();
      return {id,l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height};
    });
    const host=$('#miniPlayer'),bar=host.getBoundingClientRect();
    const controls=['#miniPlayerOpen','#miniCue','#miniPrevious','#miniPlay','#miniNext','#miniQueue','#miniVolumeMute','#miniVolume','#miniSeek'];
    return {boxes,theme:Appearance.resolved,ribbon:$('#miniRibbon').getBoundingClientRect().width,
      width:innerWidth,height:innerHeight,barHeight:bar.height,
      timeWidth:$('#miniSeek').getBoundingClientRect().width,
      volumeWidth:$('#miniVolume').getBoundingClientRect().width,caption:$('#miniCueText').textContent,
      overflow:host.scrollWidth-host.clientWidth,
      inside:boxes.every(r=>r.w>0&&r.h>0&&r.t>=bar.top&&r.l>=bar.left&&r.r<=bar.right&&r.b<=bar.bottom),
      overlap:boxes.some((a,i)=>boxes.slice(i+1).some(b=>Math.min(a.r,b.r)>Math.max(a.l,b.l)+.6&&Math.min(a.b,b.b)>Math.max(a.t,b.t)+.6)),
      hit:controls.filter(id=>{
        const button=$(id),r=button.getBoundingClientRect(),node=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return !(node===button||button.contains(node))||button.disabled;
      })};
  })()`);
  const healthy=(s,name)=>{
    assert(s.inside&&!s.overlap&&s.overflow<=1,name+' controls fit in the existing footprint');
    assert(s.hit.length===0&&s.timeWidth>148&&s.volumeWidth>=64,name+' native pointer targets and usable range widths');
  };
  report.instrumental=await layout();healthy(report.instrumental,'instrumental');
  assert(report.instrumental.ribbon>90&&report.instrumental.caption==='时间轴','instrumental light carries one discoverable timeline affordance');
  await capture('instrumental');
  await ev('window.__beforeAudio=__dockAudio()');
  // Trigger each actual input, including master gain ramp and keyboard ownership.
  const shared=async(value,mute)=>ev(`(()=>{
    const v=${value},m=${mute},gain=state.masterGain?.gain.value;
    return ['volume','miniVolume'].every(name=>Number($('#'+name).value)===v&&Number($('#'+name+'Value').textContent)===v&&
      $('#'+name+'Mute').getAttribute('aria-pressed')===String(m)&&$('#'+name).getAttribute('aria-valuetext').includes(v+'%'))&&
      state.muted===m&&state.volume===v&&Math.abs(gain-(m?0:v/100))<.004;
  })()`);
  await click('#miniVolumeMute');await wait(190);
  assert(await shared(62,true),'mute affects the actual gain and both controls without losing the stored value');
  await click('#miniVolumeMute');await wait(190);
  assert(await shared(62,false),'unmuting returns to the retained level');
  await ev("$('#miniVolume').focus()");
  await key('ArrowRight','ArrowRight',39);
  assert(await shared(63,false),'arrow key adjusts volume instead of changing track');
  await key('Home','Home',36);assert(await shared(0,false),'Home reaches the volume floor');
  await key('End','End',35);assert(await shared(100,false),'End reaches the volume ceiling');
  const mouse=(type,point,buttons)=>call('Input.dispatchMouseEvent',{type,...point,button:'left',buttons,clickCount:1});
  const target=async fraction=>ev(`(()=>{
    const n=$('#miniVolume'),r=n.getBoundingClientRect(),size=parseFloat(getComputedStyle(n).getPropertyValue('--range-thumb-size'));
    return {x:r.x+size/2+(r.width-size)*${fraction},y:r.y+r.height/2};
  })()`);
  const a=await target(.87),b=await target(.31);
  await mouse('mousePressed',a,1);await mouse('mouseMoved',b,1);await mouse('mouseReleased',b,0);
  await wait(170);
  const value=await ev('state.volume');
  assert(Math.abs(value-31)<=2&&await shared(value,false),'physical volume drag updates the shared master and outputs');
  await ev("handlePlaybackCommand({action:'volume',value:56})");await wait(205);
  assert(await shared(56,false),'the remote volume route updates both visible and off-page controls');
  assert(await ev('window.__dockMedia===audio&&__beforeAudio===__dockAudio()&&!audio.paused'),'volume never replaces the source, queue, tone or spatial parameters');
  await ev("SourceBrowser.original({stay:true})");
  await until("state.activeView==='online'&&state.tracks[state.current]?.source==='studio'&&state.lyrics.length>8&&!audio.paused&&!$('#miniCue').disabled",'the bundled FLAC plays in place with its own cues');
  await wait(490);
  assert(await ev("!$('#toast').classList.contains('show')||$('#toast').getBoundingClientRect().bottom+4<$('#miniPlayer').getBoundingClientRect().top"),'playback notices stay clear of the seek bar, caption and volume');
  await until("!$('#toast').classList.contains('show')",'the automatic playback notice retires');
  await ev("document.activeElement?.blur()");
  await seek(18.41);
  await until("$('#miniCueText').textContent==='潮声越过礁石'&&BrowsePlayer.inspect().words>2&&BrowsePlayer.inspect().source==='cover'",'the active timed lyric shares the current media position and sleeve');
  await wait(315);
  report.words=await layout();
  healthy(report.words,'timed lyric');
  await capture('line');
  await ev("window.__beforeAudio=__dockAudio();setPlaybackIntent(false);audio.pause()");
  await seek(18.33);
  await until("!BrowsePlayer.inspect().moving&&$('#miniCueText').textContent==='潮声越过礁石'",'pause stops the spectrum without losing the actual lyric');
  report.paused=await ev(`(()=>{
    const ink=[...$('#miniCueText').querySelectorAll('.seek-preview-word')];
    return {frames:BrowsePlayer.inspect().frames,ink:ink.map(n=>n.style.getPropertyValue('--sung'))};
  })()`);
  await wait(250);
  assert(await ev("BrowsePlayer.inspect().frames==="+report.paused.frames),'paused spectrum stays asleep');
  assert(report.paused.ink.some(n=>parseFloat(n)>0)&&report.paused.ink.at(-1)==='0.0%','sub-word fill follows the authored time while paused');
  await click('#miniCue');
  await until("$('#playbackTimelineMenu').matches(':popover-open')&&$('#miniCue').getAttribute('aria-expanded')==='true'",'the cue opens the shared timeline over the online view');
  await wait(350);
  report.timeline=await ev(`(()=>{
    const box=$('#playbackTimelineMenu').getBoundingClientRect(),dock=$('#miniPlayer').getBoundingClientRect();
    return {top:box.top,bottom:box.bottom,left:box.left,right:box.right,window:innerWidth,barTop:dock.top,
      trigger:UiTransportMenus.inspect().find(e=>e.id==='playbackTimelineMenu')?.trigger,
      current:$('#playbackTimelineLine').textContent};
  })()`);
  const p=report.timeline;
  assert(p.top>=60&&p.bottom<p.barTop&&p.left>0&&p.right<p.window&&p.current==='潮声越过礁石'&&p.trigger==='miniCue','the timeline clears the playback bar and stays in the viewport');
  await capture('timeline');
  await click('#playbackTimelineSearch');
  await call('Input.insertText',{text:'极光'});
  await until("$('#playbackTimelineRows').children.length===1&&$('#playbackTimelineRows button')?.textContent.includes('极光')",'find a lyric without changing the song search');
  await key('ArrowDown','ArrowDown',40);
  assert(await ev("document.activeElement===$('#playbackTimelineRows button')"),'the down arrow focuses the matching row');
  // A native HTML button activates on the Enter character. CDP keyDown
  // without a text field emits only the raw physical key on Windows.
  const enter={key:'Enter',code:'Enter',windowsVirtualKeyCode:13};
  await call('Input.dispatchKeyEvent',{type:'keyDown',...enter,text:'\r'});
  await call('Input.dispatchKeyEvent',{type:'keyUp',...enter});
  await until("Math.abs(audio.currentTime-39)<.1&&$('#miniCueText').textContent==='极光落入湖中'&&audio.paused",'keyboard selects the correct line without resuming a paused song');
  await click('#playbackTimelineReturn');
  await until("Math.abs(audio.currentTime-18.33)<.12&&$('#miniCueText').textContent==='潮声越过礁石'&&audio.paused",'return to the precise pre-jump timestamp');
  await click('#playbackTimelineLoop');
  await until("ListeningTools.looping()&&!audio.paused&&$('#miniCue').hasAttribute('data-loop')&&$('#playbackTimelineLoop').textContent==='停止循环'&&$('#miniLoopStatus').textContent==='循环中'",'starting a phrase loop shows its state and provides a way out on the same screen');
  const loop=await ev("ListeningTools.status()");
  assert(Math.abs(loop.a-17.88)<.02&&Math.abs(loop.b-21.36)<.02,'the loop follows the actual author timings of the playing phrase');
  await ev("audio.currentTime=ListeningTools.status().b-.24");
  await until("!audio.seeking&&audio.currentTime>=17.87&&audio.currentTime<19.8&&ListeningTools.looping()", 'the media clock actually returns to the active phrase');
  await click('#playbackTimelineLoop');
  await until("!ListeningTools.looping()&&!audio.paused&&!$('#miniCue').hasAttribute('data-loop')&&!$('#miniLoopStatus').textContent&&$('#playbackTimelineLoop').textContent==='循环这句'",'stopping the phrase loop keeps playing from the current position');
  await ev("setPlaybackIntent(false);audio.pause()");
  await seek(18.33);
  await click('#playbackTimelineSave');
  await until("SegmentBookmarks.list().some(mark=>Math.abs(mark.startSeconds-18.33)<.12)",'save the exact position as a bookmark while browsing');
  await key('Escape','Escape',27);
  assert(await ev("document.activeElement===$('#miniCue')&&$('#playbackTimelineMenu').hidden&&$('#miniCue').getAttribute('aria-expanded')==='false'"),'Escape restores focus to mini cue in the original search page');
  await click('#miniCue');await wait(200);
  await click('#playbackTimelineMenu [data-popover-close]');
  assert(await ev("document.activeElement===$('#miniCue')&&$('#playbackTimelineMenu').hidden"),'timeline close button returns to the mini trigger too');
  await ev("Appearance.set('light');applyMaterial('frosted');switchView('library')");
  await wait(660);
  await click('#miniPlay');
  await until("!audio.paused&&BrowsePlayer.inspect().day&&BrowsePlayer.inspect().peak>1&&state.activeView==='library'",'light theme follows unpaused real audio in the local library');
  await wait(325);
  await capture('library');
  await ev(`(()=>{
    const t=state.tracks[state.current];
    window.__dockCopy={title:t.title,artist:t.artist,album:t.album,lines:state.lyrics};
    t.title='关于一间开向山海的房子 · A Room Overlooking the Sea / Live in Shanghai 2026';
    t.album='潮汐邮局 · Live Listening Sessions';t.artist='听海的人 / The Long Night Ensemble';
    setLyrics([{t:.01,text:'从有灯塔的渡口去山的另一边，听夜色里缓慢靠岸的最后一班船'}],'');
    syncMiniPlayer();
  })()`);
  await wait(415);
  report.overflow=await layout();
  healthy(report.overflow,'long artist, title and lyric');
  assert(await ev("$('#miniPlayerOpen').title.includes('Live in Shanghai')&&$('#miniCue').title.includes('最后一班船')"),'the complete track and line remain available on hover');
  await capture('long-line');
  await ev(`(()=>{
    const {lines,...copy}=__dockCopy;
    Object.assign(state.tracks[state.current],copy);setLyrics(lines,'');syncMiniPlayer();
    ListeningStudio.set('dailyLight','still');
  })()`);
  await until("!BrowsePlayer.inspect().moving&&!$('#miniRibbon').offsetWidth&&$('#miniCueText').offsetWidth>10",'still mode retains a readable lyric without animating');
  await ev("ListeningStudio.set('dailyLight','off')");
  await until("!$('#miniPlayer').style.getPropertyValue('--mini-key')&&!BrowsePlayer.inspect().moving",'switching light off removes the album tint');
  await ev("ListeningStudio.set('dailyLight','full')");
  await until("BrowsePlayer.inspect().moving&&!!$('#miniRibbon').offsetWidth",'light resumes with unchanged sound');
  assert(await ev("__beforeAudio===__dockAudio()&&state.volume===56&&!state.muted"),'search, cue navigation, bookmarking and lighting preserve the actual queue and sound');
  await click('#miniPlayerOpen');
  await until("state.activeView==='player'&&$('#miniPlayer').hidden&&BrowsePlayer.inspect().generation===-1",'returning to the song releases browse-only work');
  await wait(720);
  await click('#currentTime');await wait(210);
  assert(await ev("$('#playbackTimelineMenu').matches(':popover-open')&&$('#currentTime').getAttribute('aria-expanded')==='true'&&$('#miniCue').getAttribute('aria-expanded')==='false'"),'the same timeline still belongs to the full player');
  await key('Escape','Escape',27);
  assert(await ev("document.activeElement===$('#currentTime')&&__beforeAudio===__dockAudio()"),'Escape restores the full player and keeps its playback session');
  await ev("switchView('library',{transition:false});selectTrack(state.current,false,{deferEnrichment:true,startFromBeginning:true})");
  await until(`!audio.hasAttribute('src')&&['#seek','#miniSeek'].every(id=>$(id).disabled&&$(id).value==='0'&&$(id).getAttribute('aria-valuetext')==='00:00')
    &&$('#miniCurrentTime').textContent==='00:00'&&$('#currentTime').textContent==='00:00'&&$('#miniCue').disabled&&$('#currentTime').disabled`,'both clocks and seek controls clear while the next source is unresolved');
  await ev("selectTrack(1,false,{deferEnrichment:true,startFromBeginning:true})");
  await until(`audio.readyState>0&&['#seek','#miniSeek','#currentTime','#miniCue'].every(id=>!$(id).disabled)
    &&$('#miniDuration').textContent==='00:08'&&$('#duration').textContent==='00:08'&&Number($('#miniSeek').value)===0&&audio.paused`,'the next local source restores the right duration and enabled controls without playing');
  await ev("delete window.__dockCopy;delete window.__beforeAudio;delete window.__dockAudio;delete window.__dockMedia");
};

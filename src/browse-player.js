/* The cross-page player uses the main playback clock. No second analyser,
   scheduler or independent lyric cursor. The live tuner owns its own signal. */
(()=>{
  'use strict';
  const get=id=>document.getElementById(id);
  const host=get('miniPlayer'),cue=get('miniCue'),caption=get('miniCueText'),canvas=get('miniRibbon');
  const trace=new Float32Array(64);
  let pen=null,last=0,frames=0,peak=0,generation=-1;
  let ink=null,entrance=null,moving=false,shade=null,day=null,source='';
  const title='打开歌曲时间轴，查歌词和书签';

  function clear(){
    if(generation===-1)return;
    entrance?.cancel();
    entrance=ink=shade=day=null;
    moving=false;
    last=peak=0;
    generation=-1;
    trace.fill(0);
    if(pen)pen.clearRect(0,0,canvas.width,canvas.height);
    caption.textContent='';
    caption.removeAttribute('lang');
    cue.title=title;
    host.removeAttribute('data-voice');
    host.removeAttribute('data-light');
    host.style.removeProperty('--mini-key');
    host.style.removeProperty('--mini-foil');
    source='';
  }

  function showLine(sample,motion){
    const {index,time}=sample,lines=state.lyrics;
    if(ink&&ink.lines===lines&&ink.index===index&&ink.time===time&&ink.motion===motion)return;
    const voice=ListeningEngine.vocalIndices(lines,index,time).at(-1)??index;
    const line=lines[voice];
    const next=line&&lines[lyricIndexAt(line.t)+1];
    const label=line?.text?.trim()||((lines.length&&index<0)?'前奏':'');
    // A blank interval still offers the timeline, including instrumental
    // recordings, podcast positions and the listener's own bookmarks.
    if(!ink||ink.line!==line||ink.label!==label||ink.next!==next||ink.motion!==motion){
      const arriving=motion&&ink?.line&&state.playing&&label&&line!==ink.line;
      entrance?.cancel();entrance=null;
      const text=label||'时间轴';
      host.toggleAttribute('data-voice',!!label);
      cue.title=label?label+' · '+title:title;
      LyricPresentation.tagLanguage(caption,text);
      const plan=motion&&line?.words?.length&&label?ListeningEngine.sweepPlan(line,next):null;
      let spans=[];
      if(plan?.timed){
        spans=ListeningEngine.mountInk(caption,plan,'seek-preview-word',(span,token)=>{
          span.dataset.sweepDir=ListeningEngine.textDirection(token);
        });
      }else caption.textContent=text;
      ink={line,label,next,motion,spans,plan};
      if(arriving)entrance=caption.animate([
        {opacity:.64,translate:'0 3px'},{opacity:1,translate:'0 0'}
      ],{duration:UiMotion.timing('lyric'),easing:'cubic-bezier(.22,.72,.22,1)'});
    }
    ink.lines=lines;ink.index=index;ink.time=time;
    for(let i=0;i<ink.spans.length;i++){
      ListeningEngine.paintSweep(ink.spans[i],ListeningEngine.sweepProgress(ink.plan.ranges[i],time));
    }
  }

  function frame(now,sample){
    const track=state.tracks[state.current];
    if(host.hidden||!track||track.live||document.hidden){clear();return;}
    if(generation!==state.trackSelectionGeneration){
      clear();generation=state.trackSelectionGeneration;
    }
    const option=ListeningStudio.browseLight();
    const motion=option==='full'&&motionAllowed();
    const playing=motion&&state.playing;
    const light=option==='off'?'off':playing?'playing':'still';
    if(host.dataset.light!==light)host.dataset.light=light;
    showLine(sample,motion);
    moving=!!playing;
    if(!moving&&last){last=peak=0;trace.fill(0);pen?.clearRect(0,0,canvas.width,canvas.height);}
    if(option==='off'){
      if(shade){
        host.style.removeProperty('--mini-key');host.style.removeProperty('--mini-foil');
        shade=day=null;source='';
      }
      return;
    }
    // The cover may finish loading while paused. The shared palette cache
    // reads its pixels just once. Repaint the glass only on a colour change.
    const swatch=ListeningStudio.browsePalette();
    const pale=Appearance.resolved==='light';
    if(swatch!==shade||day!==pale){
      shade=swatch;day=pale;source=swatch.cover?'cover':'theme';
      const rgb=index=>swatch.colors.slice(index,index+3).map(c=>Math.round(c*255)).join(' ');
      host.style.setProperty('--mini-key',rgb(0));
      host.style.setProperty('--mini-foil',rgb(3));
    }
    if(!moving||last&&now-last<31)return;
    if(!pen){
      canvas.width=640;canvas.height=108;
      pen=canvas.getContext('2d');
      if(!pen)return;
    }
    const elapsed=last?Math.max(.001,Math.min(.09,(now-last)/1000)):.032;
    last=now;
    updateColumns(trace,elapsed,false);
    const field=SoundLab.visual();
    peak=SpectrumLine.paint(pen,trace,shade.colors,day,state.visualFeatures?.passage?.lift||0,field);
    frames++;
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
  window.BrowsePlayer={frame,animating:()=>moving,inspect:()=>({
    generation,frames,moving,peak,source,day,words:ink?.spans.length||0
  })};
})();

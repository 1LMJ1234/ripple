/* Visual-only page. Both the inline comparison and the detached performance
 * use the production studio renderer. There is no media element or app boot. */
'use strict';
const $=selector=>document.querySelector(selector);
// Projection has no pointer tracking. Supply the neutral camera offset to
// keep the glass shader’s texture coordinates finite in previews.
const state={activeView:'player',current:-1,tracks:[],lyrics:[],qualityLevel:0,focusHidden:true,visualFeatures:null,parallaxX:0,parallaxY:0};
const audio={paused:true,seeking:false,duration:0};
const Appearance={resolved:'dark'};
const MusicSpace={view:'single',mode:'stage'};
const LYRIC_FONTS={},LYRIC_EMPTY_COPY={empty:['暂无歌词']};
const ScenePulse={value:{},material:()=>ScenePulse.value};
const RecordArt={artwork:track=>track?.coverUrl||'assets/beacon-evening.jpg'};
const effectiveVisualDensity=()=>state.density;
const sceneEffectsLevel=()=>state.qualityLevel;
const motionAllowed=()=>!state.reduced;
const sharedLyricTypeface=id=>LYRIC_FONTS[id?.startsWith('font:')?id.slice(5):state.lyricFont]||LYRIC_FONTS.modern;
const lyricIndexAt=time=>ListeningEngine.indexAt(state.lyrics,time);
const targetRenderFps=()=>StageView.preview?24:60;
let lyricSeekRevision=0;
const requestVisualPreview=()=>StageView.redraw();
const scheduleRenderTick=requestVisualPreview;

window.StageView=(()=>{
  const preview=window.parent!==window;
  const player=$('#playerView'),art=$('#stageRecordArt'),canvas=$('#visualizer');
  const stats={ready:false,style:'',index:-1,time:0,generation:-1,revision:-1,seek:-1,error:'',frames:0};
  let snapshot,tick,raf=0,disposed=false;
  addEventListener('error',e=>{if(e.message)stats.error=e.message;});
  addEventListener('unhandledrejection',e=>{stats.error=String(e.reason?.message||e.reason);});
  // Keep every cue and word boundary available to the stage camera and lights.
  // In custom subtitle mode the detached caption owns the ink, so the canvas
  // receives spacing in place of letters. The host and its lines are untouched.
  const stageSpacing=value=>String(value||'').replace(/[!-~]/g,'\u2002').replace(/[^\s]/gu,'\u3000');
  function unlettered(line){
    return {...line,text:stageSpacing(line.text),trans:'',romanization:'',
      words:line.words?.map(word=>({...word,text:stageSpacing(word.text)}))};
  }
  function configure(config){
    if(disposed||!StageCatalog.find(config?.style)||!Array.isArray(config.lines))return false;
    if(snapshot&&snapshot.style!==config.style){
      if(NarrativeScenes.supported(snapshot.style))NarrativeScenes.deactivate();
      LyricBackdrop.frame(null);
    }
    if(snapshot?.style==='pv'&&config.independentCaption!==snapshot.independentCaption)PVStage.sync(false,true);
    const changed=!snapshot||config.generation!==snapshot.generation||config.revision!==snapshot.revision;
    if(changed)tick=null;
    snapshot=config;captionKey='';
    const {generation,revision,style,theme,visual,track,lines,fonts,emptyText,instrumental,narrative}=config;
    Object.assign(stats,{generation,revision,style,ready:false,error:''});
    Object.assign(state,visual,{tracks:track?[{...track,id:String(generation)}]:[],current:track?0:-1,
      trackSelectionGeneration:generation,lyrics:config.independentCaption?lines.map(unlettered):lines,
      lyricEmptyReason:instrumental?'pure':'empty'});
    if(preview)state.qualityLevel=0;
    LYRIC_EMPTY_COPY.pure=LYRIC_EMPTY_COPY.empty=[emptyText];
    audio.duration=config.duration;
    Object.assign(LYRIC_FONTS,fonts);
    document.documentElement.dataset.theme=Appearance.resolved=theme.resolved;
    document.body.classList.toggle('reduced-motion',state.reduced);
    document.body.style.setProperty('--view-light',Math.max(.6,Math.min(1,visual.brightness??1)));
    for(const [key,value] of Object.entries({'accent':theme.accent,'accent-2':theme.accent2,'accent-rgb':theme.rgb,
        'lyric-font-family':fonts[state.lyricFont]?.family,'subtitle-font-family':fonts[state.subtitleFont]?.family})){
      if(value)document.body.style.setProperty('--'+key,value);
    }
    const url=track?.coverUrl||'';
    if((art.getAttribute('src')||'')!==url){
      if(url)art.src=url;
      else art.removeAttribute('src');
    }
    canvas.hidden=!NarrativeScenes.supported(style);
    if(!canvas.hidden)Object.assign(NarrativeScenes.settings[style],narrative);
    // Invalidate stage-local cue caches on a source change even while paused.
    // Keep the transport revision untouched so the incoming clock still matches.
    ListeningStudio.configureView(config.independentCaption?{...config,revision:-1-config.revision}:config);
    return true;
  }
  function renderNarrative(time,index,now){
    const {generation,style,offset,duration,emptyText}=snapshot;
    const width=player.clientWidth,height=player.clientHeight;
    if(!width||!height)return false;
    const ratio=preview?1:Math.min(devicePixelRatio||1,Math.sqrt(2400000/(width*height)));
    if(canvas.width!==Math.round(width*ratio))canvas.width=Math.round(width*ratio);
    if(canvas.height!==Math.round(height*ratio))canvas.height=Math.round(height*ratio);
    const c=canvas.getContext('2d'),pulse=ScenePulse.value;
    c.setTransform(ratio,0,0,ratio,0,0);
    NarrativeScenes.render(c,style,{now,width,height,color:null,reduced:state.reduced,paused:audio.paused,
      analysed:!!pulse.energy,mediaDuration:duration-offset/1000,pulse,story:pulse.story,crest:pulse.crest,
      lyrics:NarrativeCore.snapshot(state.lyrics,time,String(generation),[generation,snapshot.revision,lyricSeekRevision].join(':'),index),
      empty:emptyText});
    return NarrativeScenes.frameReady(style);
  }
  // A separate accessibility caption never touches the art direction or the host's
  // typography. Re-measure once per cue, resize or font load, never per score tick.
  const subtitles=document.createElement('div');
  subtitles.id='projectionSubtitles';subtitles.hidden=true;
  subtitles.innerHTML='<div dir="auto"></div><div dir="auto"></div>';
  document.body.append(subtitles);
  let captionKey='';
  function fitCaption(index,settings){
    const cue=snapshot.lines[index];
    if(!settings||!cue?.text){
      if(!subtitles.hidden){
        subtitles.hidden=true;captionKey='';
        document.body.removeAttribute('data-surtitles');
      }
      return;
    }
    const {mode,position,size,inset}=settings;
    const key=[index,mode,position,size,inset,innerWidth,innerHeight].join('|');
    if(key===captionKey)return;
    captionKey=key;
    const companion=snapshot.prefs.modeLyrics[snapshot.style]?.companions;
    const second=mode==='romanization'||mode==='same'&&companion==='reading'?cue.romanization:
      mode==='translation'||mode==='same'&&state.lyricTrans&&companion!=='off'?cue.trans:'';
    subtitles.firstElementChild.textContent=cue.text;
    subtitles.lastElementChild.textContent=second||'';
    subtitles.hidden=false;
    document.body.dataset.surtitles=position;
    subtitles.style.setProperty('--inset',inset+'%');
    const height=innerHeight*(1-inset/50);
    const maximum=Math.max(1,Math.round(Math.min(innerWidth*.086,innerHeight*.068)*size/100));
    function fits(value){
      subtitles.style.fontSize=value+'px';
      const width=subtitles.clientWidth+1;
      return subtitles.offsetHeight<=height&&subtitles.firstElementChild.scrollWidth<=width&&subtitles.lastElementChild.scrollWidth<=width;
    }
    if(!fits(maximum)){
      let low=1,high=maximum;
      while(low<high){
        const mid=Math.ceil((low+high)/2);
        if(fits(mid))low=mid;else high=mid-1;
      }
      subtitles.style.fontSize=low+'px';
    }
    const overlaps=position==='middle'||subtitles.offsetHeight>innerHeight*(.37-inset/100);
    subtitles.classList.toggle('overlap',overlaps);
  }
  function frame(sample){
    if(disposed||!StageViewModel.accepts(snapshot,sample)||document.hidden)return false;
    tick=sample;
    try{
      const {time,paused,seeking,seek,score}=sample;
      const {style,prefs,track,theme,offset}=snapshot;
      lyricSeekRevision=seek;
      ScenePulse.value=score;
      audio.paused=paused;audio.seeking=seeking;state.playing=!paused;
      const now=performance.now(),index=lyricIndexAt(time);
      const options=prefs.modeLyrics[style],backdrop=options?.backdrop||'cover';
      if(canvas.hidden&&backdrop!=='off'&&(!ListeningStudio.independent()||LyricLayoutStage.has(style))){
        LyricBackdrop.frame(player,style==='folio_voice'?'ink':'stage',backdrop==='cover'?track?.coverUrl||'':'',theme,now,
          {time,arrival:0,quiet:state.reduced,lightTheme:theme.resolved==='light',energy:score.energy||0});
      }else LyricBackdrop.frame(null);
      ListeningStudio.stageFrame({time,index,offset});
      fitCaption(index,sample.surtitles);
      const ready=canvas.hidden||renderNarrative(time,index,now);
      Object.assign(stats,{time,seek,index,ready,frames:stats.frames+1});
      return ready;
    }catch(error){
      stats.error=String(error.stack||error);
      stats.ready=false;
      return false;
    }
  }
  function redraw(){
    if(!disposed&&!raf&&tick)raf=requestAnimationFrame(()=>{raf=0;if(tick)frame(tick);});
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    if(raf)cancelAnimationFrame(raf);
    tick=null;snapshot=null;
    window.ListeningStudio?.releaseView();
    canvas.width=canvas.height=1;
    stats.ready=false;
  }
  art.addEventListener('load',redraw);
  addEventListener('resize',redraw);
  const refit=()=>{captionKey='';redraw();};
  addEventListener('lyricfontready',refit);
  document.fonts?.addEventListener('loadingdone',refit);
  addEventListener('pagehide',dispose,{once:true});
  return {preview,configure,frame,redraw,dispose,inspect:()=>({...stats})};
})();

const shell = document.querySelector('#lyricShell');
const mainLine = document.querySelector('#mainLine');
const transLine = document.querySelector('#transLine');
const nextLine = document.querySelector('#nextLine');
const nextTransLine = document.querySelector('#nextTransLine');
const outgoingLine = document.querySelector('#outgoingLine');
const track = document.querySelector('#track');
const artist = document.querySelector('#artist');
const source = document.querySelector('#source');
const desktopPlay = document.querySelector('#desktopPlay');
const lockedPlay = document.querySelector('#desktopLockedPlay');
const surface = shell.querySelector('.drag-surface');
const trackInfo = surface.querySelector('.track-line');
const lockedControls = document.querySelector('#desktopLockedControls');
const lockedMedia = lockedControls.querySelector('.locked-media');
let lineStamp='', lyricUnits=[], desktopLine=null, desktopLineStamp='';
let inkFrame=0, inkLine, inkNext;
let fitFrame=0,fitStamp='';
let previousCue=null,desktopHandoff=null,handoffFrame=0,quiet=false,snapEntryKey=null;
const hasCueLayers=form=>form==='stage'||form==='ribbon';
const motionClock=payload=>payload.clockRunning??payload.playing;
const isPlainEntry=motion=>['fade','rise','mist'].includes(motion);

// Only at the minimum type size can a single cue still exceed the window.
// Reveal whole rows on the media clock, including when paused or seeking.
const wordWindow=.32;
let pagedLine=null,pageTimer=0;
function followLongCue(){
  clearTimeout(pageTimer);
  if(!pagedLine||!previousCue||document.hidden||pagedLine.node!==mainLine||previousCue.preview)return;
  const {node,rows,visible,lineHeight,starts}=pagedLine;
  const {time:sample,t,end,received,rate}=previousCue;
  // Extrapolate only as far as our last word-paint sample, or one ordinary
  // subtitle update. A stalled player must not turn the pages indefinitely.
  const horizon=starts.length?wordWindow:.78;
  const elapsed=Math.min(horizon,Math.max(0,performance.now()-received)/1000);
  const time=sample+elapsed*rate;
  const progress=end>t?Math.max(0,Math.min(1,(time-t)/(end-t))):0;
  const page=starts.length?Math.max(0,starts.findLastIndex(start=>start<=time)):Math.floor(progress*rows/visible);
  const first=Math.min(rows-visible,page*visible);
  if(first!==pagedLine.first){
    pagedLine.first=first;
    node.scrollTop=first*lineHeight;
  }
  if(!rate||first===rows-visible)return;
  const next=starts.length?starts.find((start,i)=>i>page&&start>time):t+(page+1)*visible*(end-t)/rows;
  if(next>time&&next<=sample+horizon*rate){
    pageTimer=setTimeout(followLongCue,Math.ceil((next-time)*1000/rate));
  }
}

// Fade and rise use one span, mist one span per grapheme. Map authored
// word offsets to their rendered rows without splitting or retiming either.
function plainPageStarts(starts,visible,lineHeight){
  const {ranges}=ListeningEngine.sweepPlan(desktopLine,{t:previousCue.end});
  const range=document.createRange();
  let index=0,offset=0,top;
  for(const word of ranges){
    if(!word.text.trim())continue;
    while(index<lyricUnits.length&&offset+lyricUnits[index].textContent.length<=word.at){
      offset+=lyricUnits[index++].textContent.length;
    }
    const text=lyricUnits[index]?.firstChild;
    if(!text)break;
    range.setStart(text,word.at-offset);
    range.setEnd(text,Math.min(text.length,word.end-offset));
    const rect=range.getClientRects()[0];
    if(!rect)continue;
    top??=rect.top;
    const row=Math.round((rect.top-top)/lineHeight);
    starts[Math.floor(row/visible)]??=word.startTime;
  }
}

// Fit the whole group, including line margins. Do not reserve space for
// translations or track metadata that this particular form does not show.
function fitLyrics(){
  fitFrame=0;
  if(document.hidden||!surface.clientHeight)return;
  if(pagedLine){
    clearTimeout(pageTimer);
    pagedLine.node.style.maxHeight='';
    pagedLine.node.scrollTop=0;
    pagedLine=null;
  }
  const lines=[mainLine,transLine,nextLine,nextTransLine];
  for(const node of lines){
    node.style.fontSize='';node.style.display='';
    node.removeAttribute('data-lyric-wrap');
  }
  const style=getComputedStyle(surface),{form}=document.documentElement.dataset;
  const padding=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);
  const metadata=form==='card'&&trackInfo.offsetHeight?trackInfo.offsetHeight+parseFloat(style.rowGap||0):0;
  const budget=Math.max(16,surface.clientHeight-padding-metadata-3);
  const container=mainLine.parentElement;
  const active=lines.filter(node=>node.textContent&&node.offsetWidth);
  if(!active.length)return;
  const primary=active[0];
  const sizes=active.map(node=>{
    const base=parseFloat(getComputedStyle(node).fontSize);
    const min=Math.min(base,node===primary?12:node===nextLine?11:9);
    return {node,base,min};
  });
  const fits=()=>container.offsetHeight<=budget+1&&
    active.every(node=>node.scrollWidth<=node.clientWidth+1);
  function scale(amount){
    for(const {node,base,min} of sizes)node.style.fontSize=(min+(base-min)*amount)+'px';
  }
  for(const node of active)node.toggleAttribute('data-lyric-wrap',form!=='line'&&budget>46);
  if(!fits()){
    scale(0);
    // Prioritise the current line over optional companions only if even the
    // smallest sizes cannot fit in this native window.
    if(!fits())primary.setAttribute('data-lyric-wrap','');
    for(const node of [nextTransLine,nextLine,transLine]){
      if(fits())break;
      if(node!==primary&&active.includes(node))node.style.display='none';
    }
    if(!fits()){
      const css=getComputedStyle(primary),lineHeight=parseFloat(css.lineHeight);
      const inset=parseFloat(css.paddingTop)+parseFloat(css.paddingBottom);
      const room=budget-(container.offsetHeight-primary.offsetHeight)-inset;
      const visible=Math.max(1,Math.floor(room/lineHeight));
      const rows=Math.max(visible,Math.round((primary.scrollHeight-inset)/lineHeight));
      // Cache the first word of each actual wrapped page. Uneven word
      // timings must not make the overlay skip ahead of the sung syllable.
      const starts=[];
      if(primary===mainLine&&isPlainEntry(mainLine.dataset.entrance)&&desktopLine.words?.length){
        plainPageStarts(starts,visible,lineHeight);
      }else if(primary===mainLine&&lyricUnits.length>1){
        const motion=mainLine.dataset.entrance,next={t:previousCue.end};
        const sweep=motion==='words'||(motion==='still'&&desktopLine.words?.length);
        const ink=motion==='ripple'||ListeningEngine.isInk(motion);
        const ranges=sweep?ListeningEngine.sweepPlan(desktopLine,next).ranges:null;
        const plan=ink?ListeningEngine.inkPlan(desktopLine,next,motion):null;
        if(ranges||plan?.timed){
          const top=lyricUnits[0].offsetTop;
          lyricUnits.forEach((span,i)=>{
            if(!span.textContent.trim())return;
            const row=Math.round((span.offsetTop-top)/lineHeight);
            starts[Math.floor(row/visible)]??=ranges?ranges[i].startTime:plan.cues[i].start;
          });
        }
      }
      primary.style.maxHeight=(visible*lineHeight+inset)+'px';
      pagedLine={node:primary,rows,visible,lineHeight,starts};
      followLongCue();
    }else{
      let low=0,high=1;
      for(let i=0;i<7;i++){
        const mid=(low+high)/2;
        scale(mid);
        if(fits())low=mid;
        else high=mid;
      }
      scale(low);
    }
  }
  // Apply the motion to the final geometry in the very same frame.
  const settle=layoutMove;layoutMove=null;settle?.();
}
let layoutMove=null;
function scheduleLyricFit(){
  if(!fitFrame)fitFrame=requestAnimationFrame(fitLyrics);
}
const fitObserver=new ResizeObserver(scheduleLyricFit);
fitObserver.observe(surface);
new MutationObserver(scheduleLyricFit).observe(shell,{attributes:true,attributeFilter:['class']});
document.fonts.addEventListener('loadingdone',scheduleLyricFit);
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){scheduleLyricFit();return;}
  clearTimeout(pageTimer);
  cancelAnimationFrame(inkFrame);
  inkFrame=0;
  resetDesktopHandoff();
});

function resetDesktopHandoff(){
  cancelAnimationFrame(handoffFrame);
  handoffFrame=0;
  desktopHandoff=null;
  LyricPresentation.paintHandoff(shell,outgoingLine,null);
}

function handoffLine(payload,motion){
  const current={key:payload.lineKey,track:payload.trackKey,generation:payload.selectionGeneration,index:payload.lineIndex,revision:payload.seekRevision,
    t:payload.lineStart,end:payload.lineEnd,time:Number(payload.time)||0,text:payload.line,presentation:payload.presentation,
    received:performance.now(),rate:motionClock(payload)?Number(payload.rate)||1:0,preview:payload.groupPreview};
  const prior=previousCue;
  previousCue=current;
  if(!prior||document.hidden||!hasCueLayers(document.documentElement.dataset.form)||motion==='still'||current.revision!==prior.revision
    ||current.track!==prior.track||current.generation!==prior.generation||current.presentation!==prior.presentation||!current.text){
    resetDesktopHandoff();
    return;
  }
  const style=payload.handoff||'overlap';
  if(current.key!==prior.key){
    resetDesktopHandoff();
    if(!motionClock(payload)||current.index!==prior.index+1||!prior.text||current.time<prior.time||current.time-current.t>.18)return;
    const timing=LyricPresentation.handoffTiming(current.t,payload.lineEnd,prior.t,style);
    if(!timing.enter)return;
    const computed=getComputedStyle(mainLine);
    outgoingLine.textContent=prior.text;
    outgoingLine.dir=mainLine.dir;
    outgoingLine.style.fontSize=computed.fontSize;
    outgoingLine.style.whiteSpace=computed.whiteSpace;
    outgoingLine.style.maxBlockSize=mainLine.clientHeight+'px';
    desktopHandoff={timing,style,start:current.t,direction:ListeningEngine.textDirection(current.text)==='rtl'?-1:1};
  }
  if(!desktopHandoff||desktopHandoff.style!==style){resetDesktopHandoff();return;}
  cancelAnimationFrame(handoffFrame);
  const {received,rate}=current;
  const tick=now=>{
    handoffFrame=0;
    const age=current.time+Math.max(0,now-received)/1000*rate-desktopHandoff.start;
    const frame=LyricPresentation.handoffFrame(desktopHandoff.timing,age,desktopHandoff.direction);
    LyricPresentation.paintHandoff(shell,outgoingLine,frame);
    if(!frame)resetDesktopHandoff();
    else if(motionClock(payload)&&!document.hidden)handoffFrame=requestAnimationFrame(tick);
  };
  tick(received);
  if(current.key!==prior.key&&!outgoingLine.hidden)outgoingLine.scrollTop=mainLine.scrollTop;
}

function presentLyric(payload){
  cancelAnimationFrame(inkFrame);
  inkFrame=0;
  const text=payload.line||(payload.title?'♪':'让声音开始呼吸');
  const clockKey=JSON.stringify([text,payload.lineStart,payload.words]);
  if(desktopLineStamp!==clockKey){
    desktopLine={text,t:payload.lineStart,words:payload.words};
    desktopLineStamp=clockKey;
  }
  const line=desktopLine;
  const next={t:payload.lineEnd},pacing=ListeningEngine.cuePacing(line,next);
  const motion=quiet||pacing.instant?'still':payload.entrance==='step'?'veil':payload.entrance||'still';
  if (payload.seekRevision !== previousCue?.revision || payload.selectionGeneration !== previousCue?.generation) {
    snapEntryKey=payload.lineKey;
  } else if (snapEntryKey!==payload.lineKey) {
    snapEntryKey=null;
  }
  handoffLine(payload,motion);
  const rippleMotion=motion==='ripple';
  const usesInk=rippleMotion||ListeningEngine.isInk(motion);
  const plainEntry=isPlainEntry(motion);
  const sweep=motion==='words'&&payload.line?ListeningEngine.sweepPlan(line,next):null;
  // Reduced motion still needs the same word boundaries for long cues.
  const timedText=motion==='still'&&payload.line&&line.words?.length?ListeningEngine.sweepPlan(line,next):sweep;
  const stamp=JSON.stringify([payload.lineKey,text,motion,usesInk||timedText?desktopLineStamp:null,payload.lineEnd]);
  if(stamp!==lineStamp){
    lineStamp=stamp;
    mainLine.dataset.entrance=motion;
    mainLine.dir=ListeningEngine.textDirection(text);
    LyricPresentation.tagLanguage(mainLine,text);
    if(usesInk){
      inkLine=line;inkNext=next;
      lyricUnits=ListeningEngine.mountInk(mainLine,ListeningEngine.inkPlan(inkLine,inkNext,motion),'desktop-lyric-unit');
    }else{
      const tokens=motion==='mist'?ListeningEngine.units(text):timedText?.tokens||[text];
      lyricUnits=ListeningEngine.mountInk(mainLine,{tokens},'',(span,token)=>{
        if(sweep&&/\p{L}/u.test(token))span.dataset.sweepDir=ListeningEngine.textDirection(token);
      });
    }
  }
  if((sweep||usesInk||plainEntry)&&payload.line){
    const {received:origin,time,rate}=previousCue;
    const running=rate>0;
    const step=payload.entrance==='step';
    const tick=now=>{
      inkFrame=0;
      const elapsed=Math.max(0,(now-origin)/1000);
      const at=time+(plainEntry?elapsed:Math.min(elapsed,wordWindow))*rate;
      if(sweep){
        lyricUnits.forEach((span,index)=>ListeningEngine.paintSweep(span,ListeningEngine.sweepProgress(sweep.ranges[index],at)));
        if(running&&elapsed<wordWindow&&!document.hidden&&at<sweep.ranges.at(-1)?.endTime)inkFrame=requestAnimationFrame(tick);
        return;
      }
      if(plainEntry){
        const duration=Math.min(.34,pacing.duration*.61);
        const snap=snapEntryKey===payload.lineKey||shell.hasAttribute('data-lyric-handoff');
        let moving=false;
        for (const [index, span] of lyricUnits.entries()) {
          const delay=motion==='mist'&&!pacing.compact?Math.min(duration*.56,index*.014):0;
          const p=snap?1:Math.max(0,Math.min(1,(at-line.t-delay)/Math.max(.01,duration-delay)));
          const lift=(1-p)**3;
          span.style.opacity=(1-lift*.64).toFixed(3);
          span.style.setProperty('--desktop-entry-y',`${motion==='fade'?0:lift*6}px`);
          span.style.setProperty('--desktop-entry-blur',`${motion==='mist'?lift*2:0}px`);
          moving ||= p<1;
        }
        if(running&&moving&&elapsed<.54&&!document.hidden)inkFrame=requestAnimationFrame(tick);
        return;
      }
      const frame=ListeningEngine.reveal(inkLine,at,inkNext,motion);
      lyricUnits.forEach((span,i)=>{
        const ink=frame.states[i];
        if(rippleMotion)ListeningEngine.paintRipple(span,ink);
        else ListeningEngine.paintInk(span,step?{...ink,alpha:.42+ink.alpha*.58,blur:ink.blur*.28,y:ink.y*.7,edge:true}:ink);
      });
      if(running&&elapsed<wordWindow&&!document.hidden&&frame.states.some(s=>s.alpha<1||s.glow>0))inkFrame=requestAnimationFrame(tick);
    };
    tick(origin);
  }
}

function applyPayload(payload = {}) {
  CompanionFinish.apply(payload);
  document.body.toggleAttribute('data-fully-clear',payload.tools===false);
  document.body.dataset.surface=payload.surface==='panel'?'panel':'clear';
  quiet=Boolean(payload.reduced)||matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.body.toggleAttribute('data-quiet',quiet);
  if(quiet){resetDesktopHandoff();window.ParticleMotes?.clear();CompanionMotion.clear();layoutMove=null;}
  const layout=payload.subtitleLayout||'auto';
  document.documentElement.dataset.subtitleLayout=layout;
  let translation,upcoming,upcomingTranslation;
  if(layout==='groups'){
    const groups=LyricPresentation.desktopGroups(payload.desktopGroups,
      {original:payload.line,translation:payload.translation,romanization:payload.romanization},
      {original:payload.nextLine,translation:payload.nextTranslation,romanization:payload.nextRomanization},payload.subtitlePreview);
    const main=groups.current.primary,usesOriginal=main?.role==='original'&&!groups.preview;
    mainLine.dataset.content=main?.role||'';
    const entrance=groups.preview?'still':usesOriginal||payload.entrance==='still'?payload.entrance:'fade';
    presentLyric({...payload,line:main?.text||'',entrance,groupPreview:groups.preview,words:usesOriginal?payload.words:undefined,
      presentation:layout+'|'+main?.role+'|'+groups.preview});
    translation=groups.current.companion?.text;
    upcoming=groups.next?.primary?.text;
    upcomingTranslation=groups.next?.companion?.text;
    document.documentElement.removeAttribute('data-subtitle-preview');
  }else{
    delete mainLine.dataset.content;
    presentLyric({...payload,presentation:layout});
    const rows=LyricPresentation.subtitleRows(layout==='auto'?'triple':layout,
      {current:payload.line,translation:payload.translation,next:payload.nextLine,
        romanization:payload.romanization,nextTranslation:payload.nextLine?payload.nextTranslation:''},payload.subtitlePreview);
    document.documentElement.toggleAttribute('data-subtitle-preview',Boolean(payload.subtitlePreview)&&!rows.includes('current')&&rows.includes('next'));
    translation=rows.includes('romanization')?payload.romanization:rows.includes('translation')?payload.translation:'';
    upcoming=layout==='auto'||rows.includes('next')?payload.nextLine:'';
    upcomingTranslation=rows.includes('nextTranslation')?payload.nextTranslation:'';
  }
  for(const [node,value] of [[transLine,translation],[nextLine,upcoming],[nextTransLine,upcomingTranslation]]){
    const text=value||'';
    if(node.textContent!==text){
      node.textContent=text;
      node.dir=ListeningEngine.textDirection(text);
      LyricPresentation.tagLanguage(node,text);
    }
  }
  for(const [node,text] of [[track,payload.title||'等待播放'],[artist,payload.artist||'导入音乐后，歌词会显示在这里'],[source,payload.source||'RIPPLE']]){
    if(node.textContent!==text)node.textContent=text;
  }
  lockedMedia.hidden=!payload.title;
  for(const button of [desktopPlay,lockedPlay]){
    const label=payload.playing?'暂停':'播放';
    button.toggleAttribute('data-playing',Boolean(payload.playing));
    button.title=label;
    button.setAttribute('aria-label',label);
  }
  document.documentElement.style.setProperty('--accent', payload.accent || '#8fb7ff');
  document.documentElement.style.setProperty('--accent-2', payload.accent2 || '#c17dff');
  if (payload.accentRgb) document.documentElement.style.setProperty('--accent-rgb', payload.accentRgb);
  if (payload.lyricFont) document.documentElement.style.setProperty('--lyric-font-family', payload.lyricFont);
  document.documentElement.style.setProperty('--subtitle-font-family', payload.subtitleFont || '');
  const lyricScale = Math.max(.7, Math.min(1.8, Number(payload.lyricScale) || 1));
  document.documentElement.style.setProperty('--desktop-lyric-scale', String(lyricScale));
  document.documentElement.style.setProperty('--desktop-main-size', `${Math.round(43 * lyricScale)}px`);
  document.documentElement.style.setProperty('--desktop-trans-size', `${Math.round(15 * lyricScale)}px`);
  document.body.dataset.lyricFont = payload.lyricFontStyle || 'modern';
  const pageClock=isPlainEntry(mainLine.dataset.entrance)&&desktopLine.words?.length?desktopLineStamp:null;
  const layoutKey=JSON.stringify([lineStamp,pageClock,layout,translation,upcoming,upcomingTranslation,lyricScale,payload.lyricFont,payload.lyricFontStyle,payload.subtitleFont,document.body.dataset.surface]);
  if(fitStamp!==layoutKey){clearTimeout(pageTimer);fitStamp=layoutKey;scheduleLyricFit();}
  else if(pagedLine)followLongCue();
  const progress = Math.max(0, Math.min(100, Number(payload.progress) || 0));
  document.documentElement.style.setProperty('--progress', `${progress}%`);
}

window.ripple?.onDesktopLyrics?.(applyPayload);
let keyboardLockAction='';
window.ripple?.onDesktopLyricsLock?.(locked=>{
  shell.classList.toggle('locked',Boolean(locked));
  // The control IPC can resolve before the lock event makes the new button
  // visible. Transfer keyboard focus only once the actual state has arrived.
  if(keyboardLockAction===(locked?'lock':'unlock')){
    // Full click-through has no focusable button until an external unlock.
    if(locked&&document.body.hasAttribute('data-fully-clear')){keyboardLockAction='unlock';return;}
    shell.querySelector(locked?'[data-action=unlock]':'[data-action=lock]').focus({preventScroll:true});
  }
  keyboardLockAction='';
});

const formLabels={stage:'透明舞台',stack:'双行',line:'单行',card:'卡片',ribbon:'错落',cinema:'字幕'};
const FORMS=Object.keys(formLabels);
const formNow=()=>{try{const saved=localStorage.getItem('ripple-desktop-lyric-form');return FORMS.includes(saved)?saved:'stage';}catch{return 'stage';}};
const applyForm=form=>{
  if(document.documentElement.dataset.form&&document.documentElement.dataset.form!==form){
    layoutMove=CompanionMotion.capture('.lyrics,.track-line,.progress');
  }
  document.documentElement.dataset.form=form;
  const button=document.querySelector('[data-action="form"]');
  button.textContent=formLabels[form];
  button.title='切换歌词版式 · 当前为'+button.textContent;
  resetDesktopHandoff();
  scheduleLyricFit();
};
applyForm(formNow());
if(window.parent!==window){
  document.body.dataset.preview='true';
  window.showTrial=payload=>{
    if(FORMS.includes(payload.form)&&document.documentElement.dataset.form!==payload.form)applyForm(payload.form);
    applyPayload(payload);
  };
}
addEventListener('storage',e=>{
  if(e.key==='ripple-desktop-lyric-form'&&FORMS.includes(e.newValue))applyForm(e.newValue);
});
document.querySelector('[data-action="form"]').addEventListener('click', (event) => {
  event.stopImmediatePropagation();
  const next = FORMS[(FORMS.indexOf(document.documentElement.dataset.form) + 1) % FORMS.length];
  applyForm(next);
  try { localStorage.setItem('ripple-desktop-lyric-form', next); } catch {}
}, true);

const glyphs={
  previous:'<path d="M6 5v14m12-13L9 12l9 6z"/>',
  play:'<path class="desktop-icon-play" d="m9 5 10 7-10 7z"/><path class="desktop-icon-pause" d="M9 5v14m6-14v14"/>',
  next:'<path d="M18 5v14M6 6l9 6-9 6z"/>',
  resize:'<path d="M10 5H5v5m9-5h5v5M5 14v5h5m9-5v5h-5"/>',
  surface:'<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M6 15 15 6"/>',
  lock:'<rect x="6" y="10" width="12" height="10" rx="2"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>',
  unlock:'<rect x="6" y="10" width="12" height="10" rx="2"/><path d="M9 10V7a3 3 0 0 1 6 0"/>',
  close:'<path d="m7 7 10 10M17 7 7 17"/>'
};
document.querySelectorAll('[data-action]').forEach((button) => {
  if(button.title&&!button.hasAttribute('aria-label'))button.setAttribute('aria-label',button.title);
  const icon=glyphs[button.dataset.action];
  if(icon)button.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
  // Pointer feedback is already dispatched by window-motion.js.
  button.addEventListener('click', event=>{
    const action=button.dataset.action;
    if(action==='form')return;
    if(action==='lock'||action==='unlock')keyboardLockAction=event.detail===0?action:'';
    window.ripple.desktopLyricsControl(action);
  });
});
window.ripple?.onDesktopLyricsHotspot?.(active=>{
  lockedControls.classList.toggle('hotspot-active',Boolean(active));
  const focus=document.activeElement;
  if(!active&&lockedControls.contains(focus)&&!focus.matches(':focus-visible'))focus.blur();
});

let reportedHotspot='';
function reportHotspot(){
  const bounds=lockedControls.getBoundingClientRect();
  if(!bounds.width||!bounds.height)return;
  const box={right:innerWidth-bounds.right,top:bounds.top,width:bounds.width,height:bounds.height};
  const stamp=JSON.stringify(box);
  if(stamp===reportedHotspot)return;
  reportedHotspot=stamp;
  window.ripple?.desktopLyricsHotspotBounds?.(box);
}
new ResizeObserver(reportHotspot).observe(lockedControls);
window.addEventListener('resize',reportHotspot,{passive:true});

window.ripple?.desktopLyricsStatus?.().then((status) => {
  document.body.toggleAttribute('data-fully-clear',status?.tools===false);
  shell.classList.toggle('locked', Boolean(status?.locked));
  document.body.dataset.surface=status?.surface==='panel'?'panel':'clear';
});

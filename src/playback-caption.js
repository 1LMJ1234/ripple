/* The current cue, translation and next line share a measured column.
   Only the live line receives a ceiling. No change to a saved size. */
(()=>{
  'use strict';
  function fit(holder,line,fits){
    if(holder.hasAttribute('data-overlong')){
      holder.removeAttribute('data-overlong');
      holder.scrollTop=0;
      holder.removeAttribute('tabindex');
    }
    line.style.removeProperty('--line-ceiling');
    if(fits())return;
    let hi=Math.floor(parseFloat(getComputedStyle(line).fontSize)*2),lo=Math.min(28,hi);
    const size=n=>line.style.setProperty('--line-ceiling',n*.5+'px');
    while(hi>lo){
      const middle=Math.ceil((lo+hi)/2);
      size(middle);
      if(fits())lo=middle;else hi=middle-1;
    }
    size(lo);
    if(!fits()){
      holder.setAttribute('data-overlong','');
      holder.tabIndex=0;
    }
  }
  function immersive(){
    const el=id=>document.getElementById(id);
    const body=document.body,holder=el('focusLyric'),line=el('focusLyricMain'),cover=el('coverWrap');
    const translation=el('focusLyricTrans'),next=el('focusLyricNext');
    let frame=0,version=0,last='';
    const measure=()=>{
      frame=0;
      if(document.hidden||body.dataset.playerShell!=='immersive'||!holder.clientWidth)return;
      const style=getComputedStyle(holder);
      const key=[version,holder.clientWidth,style.maxHeight,translation.offsetHeight,next.offsetHeight,
        style.getPropertyValue('--caption-scale'),style.getPropertyValue('--lyric-scale'),
        style.getPropertyValue('--caption-leading'),style.getPropertyValue('--lyric-line-factor'),
        style.getPropertyValue('--lyric-fine-space'),innerHeight,innerWidth].join('/');
      if(last===key)return;
      last=key;
      // The incoming words and the outgoing cue can temporarily enlarge
      // scrollHeight. Only use the three in-flow boxes for fitting. An
      // entrance animation must never persist as the size of a short line.
      const bottomInset=parseFloat(style.paddingBottom)||0;
      const visible=[line,translation,next].filter(node=>node.offsetHeight);
      fit(holder,line,()=>{
        const bottom=holder.clientHeight-bottomInset+1;
        return visible.every(node=>node.offsetTop+node.offsetHeight<=bottom&&
          node.offsetWidth<=holder.clientWidth+1);
      });
    };
    const schedule=()=>{
      if(!frame&&body.dataset.playerShell==='immersive')frame=requestAnimationFrame(measure);
    };
    const refresh=()=>{version++;schedule()};
    const resize=new ResizeObserver(entries=>{
      for(const entry of entries)if(entry.target===holder){
        const height=Math.ceil(entry.borderBoxSize?.[0]?.blockSize??holder.offsetHeight);
        if(cover.style.getPropertyValue('--caption-height')!==height+'px'){
          cover.style.setProperty('--caption-height',height+'px');
        }
      }
      schedule();
    });
    for(const node of [holder,translation,next])resize.observe(node,{box:'border-box'});
    // Observe cue replacement, never style changes on individual words.
    const changed=new MutationObserver(refresh);
    for(const node of [line,translation,next])changed.observe(node,{childList:true});
    new MutationObserver(refresh).observe(body,{attributes:true,attributeFilter:[
      'data-player-shell','data-mode-lyric-font','data-mode-lyric-weight','data-caption-layout',
      'data-caption-cover','data-cover-placement','data-scene','data-caption-align','data-caption-translation','data-caption-next','data-cover-size'
    ]});
    window.addEventListener('resize',schedule);
    window.addEventListener('lyricfontready',refresh);
    document.addEventListener('visibilitychange',schedule);
    document.addEventListener('ripple:player-type',refresh);
    el('lyricScaleImmersive').addEventListener('input',refresh);
    schedule();
  }
  function install(imprint){
    immersive();
    const holder=document.getElementById('miniLyric'),copy=holder.closest('.track-copy');
    const after=document.getElementById('miniLyricNext');
    const source=document.getElementById('sourceLabel'),body=document.body;
    let generation=0,frame=0,lastLine=null,lastKey='';
    const occupied=node=>{
      if(!node?.offsetHeight)return 0;
      const style=getComputedStyle(node);
      return node.offsetHeight+parseFloat(style.marginTop)+parseFloat(style.marginBottom);
    };
    function compose(){
      frame=0;
      if(document.hidden||body.dataset.playerShell!=='standard')return;
      const line=holder.querySelector(':scope > .studio-line');
      const height=imprint.offsetHeight;
      if(height&&copy.style.getPropertyValue('--imprint-height')!==height+'px'){
        copy.style.setProperty('--imprint-height',height+'px');
      }
      if(!line||!holder.classList.contains('show')||!copy.clientWidth)return;
      const style=getComputedStyle(copy),type=getComputedStyle(holder);
      const available=copy.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)
        - occupied(source)-occupied(after)-occupied(holder.querySelector(':scope > .ml-trans'))-4;
      if(available<1)return;
      const key=[generation,available,copy.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),
        type.fontSize,type.getPropertyValue('--studio-mode-lyric-scale'),type.getPropertyValue('--lyric-line-factor'),
        type.getPropertyValue('--lyric-fine-space'),body.dataset.modeLyricFont,body.dataset.modeLyricWeight].join('/');
      if(line===lastLine&&key===lastKey)return;
      lastLine=line;lastKey=key;
      fit(holder,line,()=>line.offsetHeight<=available&&line.scrollWidth<=line.clientWidth+1);
    }
    function schedule(){
      if(!frame&&body.dataset.playerShell==='standard')frame=requestAnimationFrame(compose);
    }
    function refresh(){generation++;schedule();}
    // Observe content and layout boundaries, never the per-word paint loop.
    const reflow=new ResizeObserver(schedule);
    for(const node of [copy,source,after,imprint,holder])reflow.observe(node);
    new MutationObserver(schedule).observe(holder,{childList:true});
    new MutationObserver(schedule).observe(body,{attributes:true,attributeFilter:[
      'data-player-shell','data-mode-lyric-font','data-mode-lyric-weight','data-caption-next','data-player-compact'
    ]});
    window.addEventListener('lyricfontready',refresh);
    document.addEventListener('visibilitychange',schedule);
    window.addEventListener('ripple-settings-layout',schedule);
    document.addEventListener('ripple:view-changed',schedule);
    document.getElementById('lyricScaleLite').addEventListener('input',schedule);
    document.addEventListener('ripple:player-type',schedule);
    schedule();
    // A player reframe needs the final wrap and line height before it
    // captures its destination. Normal lyric changes still batch in rAF.
    return function prepareLayout(){
      if(frame)cancelAnimationFrame(frame);
      compose();
    };
  }
  window.PlaybackCaption={install};
})();

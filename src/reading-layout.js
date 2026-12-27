/* All reading layouts use the same line elements and timing as the player.
   Only a short neighbourhood participates in spatial layout; the remaining
   rows stay available for search and direct navigation. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ReadingLayout=api;
})(typeof window==='object'?window:globalThis,()=>{
  'use strict';
  const modes = Object.freeze([
    ['echo','回声','当前句聚焦，前一句随音乐渐退'],
    ['reading','阅读'],['poetry','诗页'],['performance','演出'],['compact','紧凑'],
    ['centered','居中'],['manuscript','手稿'],['fan','扇形'],['editorial','杂志'],
    ['parallel','双语对照','原文与译文并列，窄窗上下排列'],
    ['folio','编号诗笺','章节编号与衬线正文'],['cascade','交错叙事','左右交错排布'],
    ['lightfield','光色居中','封面光色流动，前后句向两端淡出'],
    ['panes','左景右词','按行连读，窄窗上景下词'],
    ['longroll','横向长卷','下一句从右侧移入'],
    ['prose','段落连读','整段留在原位，逐句亮起'],
    ['depthway','景深回廊','下一句从远处靠近'],
    ['turnscale','唱盘刻度','上下拖动左侧唱盘，按句定位']
  ].map(Object.freeze));
  const labels=Object.freeze(Object.fromEntries(modes.map(([id,label])=>[id,label])));
  const full=id=>['lightfield','panes','longroll','prose','depthway','turnscale'].includes(id);
  const scenic=id=>['panes','longroll','depthway'].includes(id);
  const projected=id=>full(id)&&id!=='prose';
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const stamp=(seconds,decimals=0)=>{
    if(!Number.isFinite(seconds))return '';
    const unit=10**decimals;
    const ticks=Math.max(0,Math.floor(seconds*unit+1e-8));
    const t=Math.floor(ticks/unit);
    const sub=decimals?'.'+String(ticks%unit).padStart(decimals,'0'):'';
    return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')+sub;
  };

  // Size after actual line breaking, including any visible translations.
  // Keep the active line within the toolbar-safe area; sacrifice neighbours
  // before sacrificing the current sentence. Coordinates are viewport-local.
  function arrange(layout,dims,at,width,height) {
    if(!dims[at]||width<=0||height<=0)return [];
    const horizontal=layout==='longroll', depth=layout==='depthway', dial=layout==='turnscale';
    const desired=height*(horizontal?.69:depth?.65:.5);
    const gap=horizontal?Math.min(width*.065,88):height*(depth?.054:dial?.041:.047);
    const radius=height*(horizontal?.415:.44);
    const rows=dims.map(({w,h},i)=>{
      const d=i-at, n=Math.abs(d);
      const shrink=n===0?1:horizontal?(width/height<1.2?.63:.56):depth?1/(1+n*.43):n===1?.82:n===2?.735:.675;
      const size=Math.min(shrink,(radius*2)/Math.max(1,h));
      return {d,w,h,size,span:(horizontal?w:h)*size,x:0,y:0,
        opacity:n===0?1:horizontal?(n===1?.62:0):depth&&d<0?0:[1,.75,.5,.32,.21,.12,.06][n]||0};
    });
    const current=rows[at],half=current.h*current.size/2;
    const centre=clamp(desired,height*(horizontal?.04:.06)+half,height*(horizontal?.875:.94)-half);
    for(const dir of [-1,1]){
      let shift=0;
      for(let i=at+dir;i>=0&&i<rows.length;i+=dir){
        const r=rows[i], distance=Math.abs(r.d);
        const margin=depth?gap/Math.pow(1.18,distance-1):gap;
        shift+=dir*((r.span+rows[i-dir].span)*.5+margin);
        if(horizontal)r.x=shift;
        else r.y=depth?-shift:shift;
      }
    }
    for(const r of rows){
      r.y+=centre;
      if(!r.d)continue;
      if(horizontal) {
        const shown=width*.5-Math.abs(r.x)+r.span*.5;
        if(shown<Math.min(r.span*.4,width*.15))r.opacity=0;
      }else{
        // Keep single fragments of a preceding translation out of the
        // toolbar fade. The long roll intentionally hints at adjacent cues.
        const visible=Math.min(height,r.y+r.span/2)-Math.max(0,r.y-r.span/2);
        if(visible<r.span*.68||depth&&r.y-r.span/2<height*.02)r.opacity=0;
      }
    }
    return rows;
  }

  function dialGraphic(node){
    const svg='http://www.w3.org/2000/svg';
    const create=(parent,tag,attrs)=>{
      const e=document.createElementNS(svg,tag);
      for(const [key,val] of Object.entries(attrs))e.setAttribute(key,val);
      parent.append(e);return e;
    };
    const disc=create(node,'svg',{'aria-hidden':true,viewBox:'0 0 173 400',preserveAspectRatio:'xMaxYMid slice'});
    const defs=create(disc,'defs',{});
    const metal=create(defs,'linearGradient',{id:'readMetal',x1:0,y1:0,x2:.5,y2:1});
    for(const [offset,col]of [[0,'#161819'],[.29,'#31302d'],[.4,'#141618'],[.7,'#090d0d'],[.83,'#373b3b'],[1,'#101110']])create(metal,'stop',{offset,'stop-color':col});
    const label=create(defs,'radialGradient',{id:'readCopper'});
    for(const [offset,col]of [[0,'#c68f50'],[.75,'#765036'],[1,'#3f281e']])create(label,'stop',{offset,'stop-color':col});
    const circle=(parent,r,fill,stroke,alpha,weight)=>create(parent,'circle',{cx:0,cy:200,r,fill,stroke,'stroke-opacity':alpha,'stroke-width':weight});
    circle(disc,151,'url(#readMetal)','#ecd6ad',.48,.72);
    circle(disc,148,'none','#eff3f3',.34,.51);
    for(let r=34;r<114;r+=2)circle(disc,r,'none','#fffbd1',.12,.44);
    circle(disc,33,'url(#readCopper)','#fae3c1',.23,.5);
    circle(disc,30,'none','#fae3c1',.54,.5);
    circle(disc,4,'#ebe0d5','none',0,0);
    const ticks=create(disc,'g',{class:'reading-scale-marks'});
    const paths=['','',''];
    for(let i=0;i<360;i++){
      const a=i*Math.PI/180,type=i%12===0?0:i%3===0?1:2;
      const point=r=>(r*Math.cos(a)).toFixed(2)+' '+(200+r*Math.sin(a)).toFixed(2);
      paths[type]+='M'+point([118,132,138][type])+'L'+point(145);
    }
    paths.forEach((d,i)=>create(ticks,'path',{d,stroke:['#ffd497','#ffe5c4','#d0dedb'][i],'stroke-opacity':[.97,.58,.37][i],'stroke-width':i?.58:1.2}));
    create(disc,'path',{d:'M105 200H171',stroke:'#faaf6c','stroke-width':1.5});
    create(disc,'circle',{cx:151,cy:200,r:3.4,fill:'#ffbf88',stroke:'#3c3023','stroke-width':.8});
    return ticks;
  }

  function create(stage,body,lines,events,play) {
    let style='', previous=null, at=0, drag=null, wheel=0,lastWheel=0;
    let moving=[], total=0, precision=0, ticks;
    const dial=document.createElement('div');
    dial.id='readingDial';dial.hidden=true;
    dial.setAttribute('role','slider');dial.setAttribute('aria-label','按时间选句');
    dial.setAttribute('aria-orientation','vertical');
    dial.tabIndex=0;
    const score=document.createElement('div');
    score.id='readingTicks';score.setAttribute('aria-hidden','true');
    score.hidden=true;
    body.append(dial,score);
    const pin=i=>clamp(i,0,Math.max(0,lines.childElementCount-1));
    const current=()=>pin(state.lyricIndex);
    // Measure real wrapped lines (including optional translation/phonetics).
    // Reflow very tall cues at the column's full width first. Scaling the
    // original box down alone makes long text a narrow, blurry vertical strip.
    // Resolve all visible cues together, only at cue changes or when resized.
    const fitted=new Set();
    function clearFit(row){
      if(!fitted.delete(row))return;
      row.style.removeProperty('--read-fit');
      row.removeAttribute('data-prose-block');
    }
    function clearFits(){
      for(const row of fitted)clearFit(row);
    }
    function fitRows(rows,limit,prose=false){
      if(limit<=1)return;
      for(const row of rows)clearFit(row);
      let oversized=rows.filter(row=>row.offsetHeight>limit);
      if(prose)for(const row of oversized){
        row.setAttribute('data-prose-block','');
        fitted.add(row);
      }
      // Area scales roughly with the square of type size. A second pass is
      // sometimes needed for a single leftover word or a short last line.
      const passes=projected(style)?2:5;
      for(let pass=0;oversized.length&&pass<passes;pass++){
        const changes=[];
        for(const row of oversized){
          const height=row.offsetHeight;
          if(height<=limit+1)continue;
          const scale=Number(row.style.getPropertyValue('--read-fit')||1);
          const next=scale*Math.min(.968,Math.pow(limit/height,.54));
          changes.push([row,Math.max(.12,next)]);
        }
        for(const [row,scale] of changes){
          row.style.setProperty('--read-fit',scale.toFixed(4));
          fitted.add(row);
        }
        oversized=changes.map(([row])=>row);
      }
    }
    function reset(){
      clearFits();
      previous=null;
      drag=null;wheel=0;lastWheel=0;
      for(const row of moving)resetRow(row);
      moving=[];
      total=lines.childElementCount;
      // Adjacent sub-second cues need distinct labels on the time scale.
      precision=0;
      for(let i=1;i<total;i++){
        const delta=state.lyrics[i].t-state.lyrics[i-1].t;
        if(delta>0&&delta<1)precision=Math.max(precision,delta<.1?2:1);
      }
      score.replaceChildren();
      const ticks=Math.min(total,21);
      for(let i=0;i<ticks;i++)score.append(document.createElement('i'));
      at=current();
      dial.setAttribute('aria-valuemin',1);
      dial.setAttribute('aria-valuemax',Math.max(1,total));
      updateAccessories();
    }
    function resetRow(row){
      clearFit(row);
      delete row.dataset.readingNear;
      delete row.dataset.readingAnchor;
      row.style.removeProperty('--reading-pose');
      row.style.removeProperty('--reading-alpha');
      row.style.removeProperty('--reading-k');
      row.style.removeProperty('--reading-z');
      delete row.dataset.readingOut;
      delete row.dataset.readingTime;
    }
    function updateAccessories(){
      dial.hidden=style!=='turnscale'||!total;
      if(!dial.hidden&&!ticks)ticks=dialGraphic(dial);
      score.hidden=!['lightfield','panes','longroll'].includes(style)||total<=1;
    }
    function mounted(){
      return projected(style)&&state.lyricStage;
    }
    function change(next,manualIndex){
      if(style===next)return;
      const index=events.following()?current():(manualIndex??anchor().index);
      clearFits();
      for (const row of moving)resetRow(row);
      moving=[];style=next;at=pin(index);previous=null;
      if(full(next))stage.dataset.readingLayout=next;
      else delete stage.dataset.readingLayout;
      stage.toggleAttribute('data-reading-spatial',projected(next));
      body.removeAttribute('data-tall-cue');
      body.scrollTop=0;
      updateAccessories();
      if(!state.lyricStage)return;
      if(projected(next))place(at);
      else if(!events.following())scrollCue(at,true);
      if(!events.reduced()&&body.clientWidth)UiMotion.content(body);
    }
    function anchor(preferred){
      if(mounted()||!lines.childElementCount)return {index:at};
      const rect=body.getBoundingClientRect(),centre=rect.top+rect.height/2;
      // Search the natural list instead of scanning a whole lyric transcript.
      let lo=0,hi=lines.childElementCount-1;
      while(lo<hi){
        const n=(lo+hi)>>1;
        if(lines.children[n].getBoundingClientRect().bottom<centre)lo=n+1;
        else hi=n;
      }
      // Several consecutive prose cues can share one baseline. Keep the
      // previously selected one as long as it still crosses the centre.
      if(style==='prose'&&preferred>lo){
        const prior=lines.children[preferred]?.getBoundingClientRect();
        if(prior&&prior.top<=centre&&prior.bottom>=centre)lo=preferred;
      }
      const row=lines.children[lo].getBoundingClientRect();
      // Keep the same point within the line, even if a smaller font collapses
      // several wrapped lines into one while the viewport stays the same.
      return {index:lo, fraction:(centre-row.top)/Math.max(1,row.height)};
    }
    function restore(saved){
      if(!saved)return;
      if(mounted())return place(saved.index,false);
      const row=lines.children[saved.index];if(!row)return;
      const r=body.getBoundingClientRect(),c=row.getBoundingClientRect();
      const delta=c.top+c.height*(saved.fraction??.5)-(r.top+r.height/2);
      body.scrollTo({top:body.scrollTop+delta,behavior:'instant'});
    }
    function fitScrollCue(row,height){
      if(style==='prose')return fitRows([row],height*.84,true);
      // Match the scroll mask. Echo centres at 48% and performance scales
      // the active line by 1.04, so neither can use the whole centre band.
      const room=height-2*Math.min(22,height*.06);
      const limit=style==='echo'?room-height*.04:style==='performance'?room/1.04:room;
      fitRows([row],limit);
    }
    function scrollCue(index,force=false,animate=false){
      const el=lines.children[pin(index)];
      if(!el)return;
      const frame=body.getBoundingClientRect(),pad=frame.height*.075;
      fitScrollCue(el,body.clientHeight);
      const ink=el.getBoundingClientRect();
      if(!force&&ink.top>=frame.top+pad&&ink.bottom<=frame.bottom-pad)return;
      const delta=ink.top-frame.top+(ink.height-frame.height)/2;
      body.scrollTo({top:Math.max(0,body.scrollTop+delta),behavior:animate&&!events.reduced()?'smooth':'instant'});
    }
    function show(index,smooth=false){
      if(mounted())place(index,smooth);
      else scrollCue(index,true,smooth);
    }
    function place(index,animate=false){
      if(!total||!mounted())return;
      at=pin(index);
      const horizontal=style==='longroll',depth=style==='depthway';
      const radius=horizontal?2:6;
      const first=Math.max(0,at-radius),last=Math.min(total-1,at+radius);
      const visible=[];
      for(let i=first;i<=last;i++)visible.push(lines.children[i]);
      for(const old of moving)if(!visible.includes(old))resetRow(old);
      moving=visible;
      const smooth=animate&&!events.reduced()&&previous!==null&&Math.abs(previous-at)<3;
      if(!smooth)stage.setAttribute('data-reading-snap','');
      else {
        const seconds=events.following()?state.lyrics[at+1]?.t-state.lyrics[at].t:1;
        const ms=seconds>0?Math.min(440,seconds*580/(audio.playbackRate||1)):380;
        body.style.setProperty('--read-motion',Math.round(ms)+'ms');
      }
      const offset=ListeningTools.offset()/1000;
      for(const [j,row] of visible.entries()){
        row.dataset.readingNear='';
        row.toggleAttribute('data-reading-anchor',j+first===at);
        if(style==='turnscale')row.dataset.readingTime=stamp(state.lyrics[first+j].t+offset,precision);
      }
      const w=body.clientWidth,h=body.clientHeight;
      if(!w||!h){stage.removeAttribute('data-reading-snap');return;}
      fitRows(visible,h*(horizontal?.82:.90));
      const dims=visible.map(row=>({w:row.offsetWidth,h:row.offsetHeight}));
      const slots=arrange(style,dims,at-first,w,h);
      const current=slots[at-first];
      body.toggleAttribute('data-tall-cue',horizontal&&current.h*current.size>h*.49);
      slots.forEach(({d,size,x,y,opacity},i)=>{
        const row=visible[i],css=row.style;
        const posX=horizontal?'calc(-50% + '+x.toFixed(2)+'px)':'0px';
        const z=depth&&d>0?-d*.43*w:0;
        const perspective=1/(1-z/w);
        const posY=depth?h*.65+(y-h*.65)/perspective:y;
        css.setProperty('--reading-k',size);
        css.setProperty('--reading-alpha',opacity);
        css.setProperty('--reading-z',String(12-Math.abs(d)));
        css.setProperty('--reading-pose','translate3d('+posX+',calc(-50% + '+posY.toFixed(2)+'px),'+z.toFixed(2)+'px) scale('+(size/perspective).toFixed(4)+') rotateX('+(depth&&d>0?7:0)+'deg)');
        row.toggleAttribute('data-reading-out',opacity===0);
      });
      if(!dial.hidden){
        const time=stamp(state.lyrics[at].t+offset,precision);
        dial.setAttribute('aria-valuenow',at+1);
        dial.setAttribute('aria-valuetext',time+' '+state.lyrics[at].text);
        ticks.style.transform='rotate('+(-at*12)+'deg)';
      }
      if(!score.hidden){
        const position=Math.round(at*(score.childElementCount-1)/Math.max(1,total-1));
        for(const [i,node] of Array.from(score.children).entries())node.classList.toggle('is-current',i===position);
      }
      previous=at;
      if(!smooth){
        body.getBoundingClientRect();
        stage.removeAttribute('data-reading-snap');
      }
    }
    function frame(index,changed,continuous){
      // Fit the actual three-layer cue before the standard scrolling reader
      // measures its centre. Keep the saved type size for every normal line.
      if(!full(style)){
        if(changed&&events.following()){
          const row=lines.children[pin(index)];
          if(row)fitScrollCue(row,body.clientHeight);
        }
        return false;
      }
      if(changed){
        if(mounted())place(events.following()?index:at,continuous);
        else if(events.following())scrollCue(index,false,continuous);
      }
      return true;
    }
    function move(amount,animate=true){
      if(!mounted()||!total)return false;
      const next=pin(at+amount);
      if(next!==at){events.pause();place(next,animate)}
      return true;
    }
    function wheelMove(event){
      if(!mounted()||event.ctrlKey)return;
      event.preventDefault();
      if(event.timeStamp-lastWheel>180)wheel=0;
      lastWheel=event.timeStamp;
      wheel+=(Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY)*(event.deltaMode===0?1:32);
      if(Math.abs(wheel)>36){move(Math.sign(wheel));wheel=0}
    }
    function handleKey(event){
      if(!mounted()||!total)return false;
      const onDial=event.target===dial;
      if(!onDial&&event.target?.closest?.('input,textarea,select,[contenteditable]'))return false;
      if(event.key==='Enter'&&event.target===body&&!events.following()){
        event.preventDefault();play(at);return true;
      }
      const steps={Home:-Infinity,End:Infinity,PageUp:-4,PageDown:4,ArrowUp:onDial?1:-1,ArrowDown:onDial?-1:1};
      if(onDial){steps.ArrowLeft=-1;steps.ArrowRight=1}
      if(!Object.hasOwn(steps,event.key))return false;
      event.preventDefault();
      if(onDial)play(pin(at+steps[event.key]));
      else move(steps[event.key]);
      return true;
    }
    dial.addEventListener('keydown',event=>{
      if(event.altKey||event.ctrlKey||event.metaKey)return;
      if(handleKey(event))event.stopPropagation();
    });
    dial.addEventListener('pointerdown',event=>{
      if(event.button!==0||!event.isPrimary||!total)return;
      event.stopPropagation();
      const height=dial.clientHeight;
      drag={id:event.pointerId,at,y:event.clientY,step:Math.max(30,height/6),following:events.following()};
      dial.setPointerCapture(event.pointerId);
    });
    dial.addEventListener('pointermove',event=>{
      if(!drag||drag.id!==event.pointerId)return;
      const next=pin(drag.at+Math.round((drag.y-event.clientY)/drag.step));
      if(next!==at){events.pause();place(next,false)}
    });
    function release(event){
      if(!drag||drag.id!==event.pointerId)return;
      const prior=drag;drag=null;
      if(event.type==='pointerup'&&prior.at!==at&&play(at))return;
      if(prior.following&&!events.following())events.resume();
      else place(prior.at,false);
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'])dial.addEventListener(type,release);
    body.addEventListener('wheel',wheelMove,{passive:false});
    function stop(){drag=null;previous=null}
    return {reset,clearFits,change,frame,show,anchor,restore,move,handleKey,stop,
      get spatial(){return mounted()}, get selected(){return at}, get horizontal(){return style==='longroll'}, get inverted(){return style==='depthway'}};
  }
  return {modes,labels,full,scenic,projected,arrange,stamp,create};
});

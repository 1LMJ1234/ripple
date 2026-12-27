/* Caption foliage, spray, sparks and starlight. Reuse the player's existing
   text, companion layout and accessibility tree, including any custom reveal. */
(() => {
  'use strict';
  const {profiles,pose,score}=SceneVerseScore;
  const clamp=x=>Math.max(0,Math.min(1,x));
  let line=null,canvas,ctx,observer,dirty=true,carry=[],last=0,lastSeeds=0,material;
  let reflow=0;
  const moving=new Set();
  const anchorProperties=['left','right','bottom','transform'];
  function trackCaption(event){
    if(event.target!==line?.parent||!anchorProperties.includes(event.propertyName))return;
    if(event.type==='transitionrun')moving.add(event.propertyName);
    else{moving.delete(event.propertyName);invalidate();}
  }
  function trackScroll(event){
    if(event.target!==line?.parent||line.plan.simple)return;
    line.originMoved=true;
    window.requestVisualPreview?.();
  }
  function invalidate(){
    dirty=true;
    // Paused audio has no time ticks. A moving toolbar can finish moving
    // after the last paint. Refresh the anchor once the layout settles.
    if(reflow||!line||line.plan.simple)return;
    reflow=requestAnimationFrame(()=>{
      reflow=0;
      if(!dirty||!line||!material||line.plan.simple||material.id!==line.id)return;
      // A queued resize can arrive after the user chose another room but
      // before its first draw. Never rebuild the old room's reflection.
      const selected=document.body?.dataset?.scene;
      if(selected&&selected!==line.id)return;
      if(measure()){follow(material);window.VerseSurface?.render(line,material,last,line.gain);}
    });
  }
  function clear(){
    if(!line)return;
    window.CaptionLight?.clear();
    window.VerseSurface?.clear();
    material=null;
    if(reflow){cancelAnimationFrame(reflow);reflow=0;}
    delete line.node.dataset.verse;
    line.node.style.removeProperty('--verse-hue');
    observer?.disconnect();
    if(canvas){canvas.hidden=true;ctx.clearRect(0,0,canvas.width,canvas.height);}
    moving.clear();line=null;carry=[];lastSeeds=0;
  }
  function start(node,spans,id,cue,next,revision,time,quality){
    const plan=LyricChoreography.plan(cue,next),profile=profiles[id];
    // Procedural rooms change the ink and lighting but share the same
    // caption box. Keep measured cells only for the exact same DOM cue.
    const parent=node.parentNode,observe=line?.node!==node||line.parent!==parent;
    const rooms=window.ImmersiveScenes?.ids;
    const reuse=!observe&&!dirty&&!line.originMoved&&id!==line.id&&rooms?.includes(id)&&rooms.includes(line.id)&&
      line.spans===spans&&line.cue===cue&&line.next===next&&line.revision===revision&&line.quality===quality&&
      line.text===cue.text&&line.source===cue.words&&line.geo?.screenW===innerWidth&&
      line.geo.screenH===innerHeight&&line.geo.dpr===Math.min(devicePixelRatio,1.75);
    const continuous=line&&revision===line.revision&&id===line.id&&line.next===cue
      &&time>=last&&time-last<.42&&line.geo;
    if(continuous){
      // Keep the previous *positions*, never its nodes or text. A particle
      // released by the final word finishes without jumping to the next line.
      const {left,top,em}=line.geo;
      const prior=line.live.filter(e=>e.at<=time).map(e=>({...e,
        screenX:left+em*e.x,screenY:top+em*e.y,em}));
      carry=carry.concat(prior).filter(e=>time-e.at<profile[4]).slice(-8);
    }else carry=[];
    if(plan.simple){window.CaptionLight?.clear();delete node.dataset.verse;node.style.removeProperty('--verse-hue');}
    else{node.dataset.verse=id;node.style.setProperty('--verse-hue',profile[2]);}
    let offset=0,index=0;
    const units=spans.map(span=>{
      while(index<plan.items.length-1&&offset>=plan.items[index].end)index++;
      const text=span.textContent,at=offset;offset+=text.length;
      return {span,index,blank:!text.trim(),at,end:offset};
    });
    // A sweep may split one displayed word into several timed pieces,
    // or one timed word into several visual glyphs. Map UTF-16 ranges once.
    const indices=plan.items.map(item=>{
      const pivot=item.at+(item.end-item.at)*.52;
      return units.findIndex(v=>pivot>=v.at&&pivot<v.end);
    });
    const notes=plan.events.map(event=>{
      const tail=id==='sand_garden'&&event===plan.events.at(-1);
      return {...event,at:tail?Math.max(event.at,event.tail-.075):event.at,
        cell:indices[event.i]};
    }).filter(note=>note.cell>=0);
    material=null;
    if(plan.simple)window.VerseSurface?.clear();
    line={id,cue,next,revision,plan,node,parent,spans,profile,units,indices,notes,live:[],source:cue.words,text:cue.text,
      geo:reuse?line.geo:null,quality,checkMotion:observe||line?.checkMotion};
    if(!canvas){
      canvas=document.createElement('canvas');
      canvas.className='verse-particles';canvas.setAttribute('aria-hidden','true');
      node.parentNode.after(canvas);ctx=canvas.getContext('2d');
      observer=new ResizeObserver(invalidate);
      document.fonts.addEventListener('loadingdone',invalidate);
      window.addEventListener('resize',()=>{carry=[];invalidate();},{passive:true});
      document.addEventListener('ripple:player-type',invalidate);
      document.addEventListener('scroll',trackScroll,{capture:true,passive:true});
      for(const type of ['transitionrun','transitioncancel','transitionend'])
        document.addEventListener(type,trackCaption);
    }
    // Re-observing the same nodes creates another initial notification
    // even when the caption did not resize.
    if(observe){moving.clear();observer.disconnect();observer.observe(node);observer.observe(parent);}
    dirty=!reuse;
    if(reuse)window.VerseSurface?.build(line,line.quality);
  }
  function measure(){
    const {node,units}=line;
    const em=parseFloat(getComputedStyle(node).fontSize)||26;
    const m=node.getBoundingClientRect();
    if(!m.width||!m.height){canvas.hidden=true;line.pointer=null;window.VerseSurface?.clear();return false;}
    // Seeking can clear the verse between transitionrun and transitionend.
    // Check only when attaching to a box, after layout has been measured.
    if(line.checkMotion){
      line.checkMotion=false;
      for(const effect of line.parent.getAnimations?.()||[]){
        if(effect.playState==='running'&&anchorProperties.includes(effect.transitionProperty))
          moving.add(effect.transitionProperty);
      }
    }
    line.originMoved=false;
    const dpr=Math.min(devicePixelRatio,1.75),pad=Math.ceil(em*4);
    // Only expand the margins if a previous line was longer or wrapped.
    // Keep CSS-pixel origins through reflow. Drop stale coordinates on zoom.
    carry=carry.filter(seed=>Math.abs(seed.em-em)<.5);
    let x=pad,y=pad,right=pad,bottom=Math.ceil(pad*.48);
    for(const seed of carry){
      seed.x=(seed.screenX-m.left)/em;
      seed.y=(seed.screenY-m.top)/em;
      x=Math.max(x,Math.ceil(pad-seed.x*em));
      y=Math.max(y,Math.ceil(pad-seed.y*em));
      right=Math.max(right,Math.ceil(seed.x*em+pad-m.width));
      bottom=Math.max(bottom,Math.ceil(seed.y*em+pad*.48-m.height));
    }
    const W=Math.ceil(m.width+x+right),H=Math.ceil(m.height+y+bottom);
    // Offsets are stable under the per-character transforms. Read the
    // entire line once, before writing any poses or resizing the canvas.
    const cells=units.map(({span})=>{
      let dx=0,dy=0;
      for(let v=span;v&&v!==node;v=v.offsetParent){dx+=v.offsetLeft;dy+=v.offsetTop;}
      const w=span.offsetWidth,h=span.offsetHeight;
      return {x:dx+w*.5,y:dy+h*.5,w,h};
    });
    const px=Math.ceil(W*dpr),py=Math.ceil(H*dpr);
    if(canvas.width!==px||canvas.height!==py){
      canvas.width=px;canvas.height=py;
    }
    Object.assign(canvas.style,{width:W+'px',height:H+'px',marginLeft:-x+'px',marginTop:-y+'px'});
    // ResizeObserver also fires after first layout. Keep the sampled strength
    // and trajectory of particles that have already left the word.
    if(line.geo)for(const seed of line.live){
      const old=line.geo.cells[seed.cell],fresh=cells[seed.cell];
      seed.x+=fresh.x/em-old.x/line.geo.em;
      seed.y+=fresh.y/em-old.y/line.geo.em;
    }
    line.geo={em,dpr,cells,x,y,left:m.left,top:m.top,width:m.width,height:m.height,
      screenW:Math.max(1,innerWidth),screenH:Math.max(1,innerHeight)};
    line.pointer=null;
    window.VerseSurface?.build(line,line.quality);
    dirty=false;
    return true;
  }
  // Geometry only. No lyric text or DOM references are exposed to a scene.
  function follow(s){
    const g=line.geo;
    let index=Math.min(s.count-1,Math.floor(s.front));
    // An integer front also represents a breath between timed words. Do
    // not light the next word (possibly on another row) before its onset.
    if(line.plan.timed&&index>0&&last<line.plan.items[index].startTime)index--;
    const space=!line.plan.items[index].text.trim();
    while(index>0&&!line.plan.items[index].text.trim())index--;
    const n=line.indices[index],cell=g.cells[n];
    if(!cell||line.units[n].blank){line.pointer=null;return;}
    const p=pose(line.id,s,index),phase=clamp(s.front-index);
    line.pointer={
      x:clamp((g.left+cell.x+p.x*g.em)/g.screenW),
      y:clamp((g.top+cell.y+p.y*g.em)/g.screenH),
      anchorX:g.left/g.screenW,anchorY:g.top/g.screenH,
      width:clamp(cell.w/g.screenW),height:clamp(Math.min(g.em,cell.h)/g.screenH),
      progress:clamp(s.front/Math.max(1,s.count)),phase,voice:space?0:clamp(s.voice),revision:line.revision,
      ink:clamp((1-s.travel)*(1-s.exit)*s.strength)
    };
  }
  function cue(id){
    if(!line||line.id!==id||!material?.strength||!line.pointer)return null;
    // During a toolbar move the CSS anchor carries the particles, but
    // canvas instruments use viewport coordinates. Follow just the box
    // origin at draw time, even with a paused clock and no lyric tick.
    if(moving.size||(dirty&&reflow)||line.originMoved){
      const g=line.geo,box=line.node.getBoundingClientRect();
      if(!box.width||!box.height)return null;
      line.originMoved=false;
      if(g.left!==box.left||g.top!==box.top){
        g.left=box.left;g.top=box.top;follow(material);
      }
    }
    return line.pointer;
  }
  function release(time,music){
    const {notes,profile,plan,id,geo,live}=line;
    const ttl=profile[4];
    for(const note of notes){
      const age=time-note.at;
      if(age<0)break;
      if(age>ttl||live.some(v=>v.i===note.i))continue;
      const {x,y}=geo.cells[note.cell],s=score(id,plan,note.at,music),p=pose(id,s,note.i);
      live.push({i:note.i,cell:note.cell,at:note.at,x:x/geo.em+p.x,y:y/geo.em+p.y,k:s.lift,h:note.hold,
        encore:clamp(music.story?.encore||0)*s.lift,salt:note.i*2.39996+plan.left*.547});
    }
    while(live.length&&time-live[0].at>ttl)live.shift();
    while(carry.length&&time-carry[0].at>ttl)carry.shift();
  }
  function paint(time,music){
    const {geo:g,id,profile,live}=line;
    const [,,light,shade,ttl]=profile;
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.lineCap='round';lastSeeds=0;
    const unit=g.dpr*g.em;
    for(const list of [carry,live])for(const seed of list){
      const {x,y,k,h}=seed;
      ctx.setTransform(unit,0,0,unit,x*unit+g.x*g.dpr,y*unit+g.y*g.dpr);
      const age=time-seed.at;
      const count=id==='sand_garden'?1+Number(k>.53):(id==='bamboo_dawn'||id==='reeds'?1:2)+Math.floor(2.5*k+h);
      for(let i=0;i<count;i++){
        const delay=i*(.082+.07*h);
        const a=(age-delay)/(ttl-delay);
        if(a<0||a>=1)continue;
        const rand=.5+.5*Math.sin(seed.salt+i*17.21);
        const alpha=clamp(a*11)*clamp((1-a)*2.28)*(.74+.21*k);
        ctx.globalAlpha=alpha;
        SceneVerseParticles.draw(ctx,id,a,k,h,i,rand,light,shade,seed.encore);
        lastSeeds++;
      }
    }
    if(canvas.hidden!==!lastSeeds)canvas.hidden=!lastSeeds;
  }
  function frame(node,spans,id,cue,next,time,revision,music,quiet,quality=1,gain=1){
    if(quiet||!profiles[id]||!cue?.text||!spans?.length||spans.length>108||!Number.isFinite(time)){
      clear();return;
    }
    if(!line||line.spans!==spans||line.id!==id||line.cue!==cue||line.next!==next||
      line.source!==cue.words||line.text!==cue.text||line.revision!==revision){
      start(node,spans,id,cue,next,revision,time,quality);
    }
    if(line.plan.simple){canvas.hidden=true;lastSeeds=0;material=null;carry=[];last=time;return;}
    if(line.quality!==quality){line.quality=quality;dirty=true;}
    line.gain=gain;
    if(dirty&&!measure())return;
    if(time<last-.025||time-last>.48){carry=[];line.live=[];}
    last=time;
    const s=material=score(id,line.plan,time,music);
    if(!s.strength){canvas.hidden=true;lastSeeds=0;return;}
    follow(s);
    window.CaptionLight?.frame(node,s,music,time,revision);
    for(const cell of line.units){
      if(cell.blank)continue;
      const p=pose(id,s,cell.index);
      const transform='translate('+p.x.toFixed(3)+'em,'+p.y.toFixed(3)+'em) rotate('+p.turn.toFixed(1)+'deg) skewX('+p.skew.toFixed(1)+'deg) scale('+(1+p.z).toFixed(3)+','+((1+p.z)*Math.cos(p.angle*Math.PI/180)).toFixed(3)+')';
      const mix=Math.round(100*p.ink);
      if(cell.transform!==transform){cell.span.style.setProperty('--verse-pose',transform);cell.transform=transform;}
      if(cell.mix!==mix){cell.span.style.setProperty('--verse-ink',mix+'%');cell.mix=mix;}
    }
    // Manual particles replace only the scene's word-edge effects. Keep
    // timing, relief, light and the pose of every glyph on the original cue.
    if(window.LyricParticles?.custom?.()===true){
      if(!canvas.hidden)canvas.hidden=true;
      lastSeeds=0;carry=[];line.live.length=0;
    }else{
      release(time,music);paint(time,music);
    }
    // Drawing the reflection can flush styles in Chromium. Apply the
    // caption light and all glyph poses in the same pass before it.
    window.VerseSurface?.render(line,s,time,gain);
  }
  const inspect=()=>line&&({id:line.id,effect:line.profile[0],particle:line.profile[1],
    voice:material?.voice,lift:material?.lift,live:line.live.length,seeds:lastSeeds,carry:carry.length,
    timed:line.plan.timed,active:!canvas.hidden,em:line.geo?.em,first:line.live[0]});
  window.SceneVerse={frame,clear,inspect,cue};
})();

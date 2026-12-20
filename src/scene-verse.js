/* Caption foliage, spray, sparks and starlight. Reuse the player's existing
   text, companion layout and accessibility tree, including any custom reveal. */
(() => {
  'use strict';
  const {profiles,pose,score}=SceneVerseScore;
  const clamp=x=>Math.max(0,Math.min(1,x));
  let line=null,canvas,ctx,observer,dirty=true,carry=[],last=0,lastSeeds=0,material;
  const invalidate=()=>{dirty=true;};
  function clear(){
    if(!line)return;
    delete line.node.dataset.verse;
    line.node.style.removeProperty('--verse-hue');
    observer?.disconnect();
    if(canvas){canvas.hidden=true;ctx.clearRect(0,0,canvas.width,canvas.height);}
    line=null;carry=[];lastSeeds=0;material=null;
  }
  function start(node,spans,id,cue,next,revision,time){
    const plan=LyricChoreography.plan(cue,next),profile=profiles[id];
    const continuous=line&&revision===line.revision&&id===line.id&&line.next===cue
      &&time>=last&&time-last<.42&&line.geo;
    if(continuous){
      // Keep the previous *positions*, never its nodes or text. A particle
      // released by the final word finishes without jumping to the next line.
      carry=carry.concat(line.live.filter(e=>e.at<=time)).filter(e=>time-e.at<profile[4]).slice(-8);
    }else carry=[];
    if(plan.simple){delete node.dataset.verse;node.style.removeProperty('--verse-hue');}
    else{node.dataset.verse=id;node.style.setProperty('--verse-hue',profile[2]);}
    let offset=0,index=0;
    const units=spans.map(span=>{
      while(index<plan.items.length-1&&offset>=plan.items[index].end)index++;
      const text=span.textContent,at=offset;offset+=text.length;
      return {span,index,blank:!text.trim(),at,end:offset};
    });
    const notes=plan.events.map(event=>{
      const item=plan.items[event.i],pivot=item.at+(item.end-item.at)*.52;
      return {...event,cell:units.findIndex(v=>pivot>=v.at&&pivot<v.end)};
    }).filter(note=>note.cell>=0);
    line={id,cue,next,revision,plan,node,spans,profile,units,notes,live:[],source:cue.words,text:cue.text};
    if(!canvas){
      canvas=document.createElement('canvas');
      canvas.className='verse-particles';canvas.setAttribute('aria-hidden','true');
      node.parentNode.after(canvas);ctx=canvas.getContext('2d');
      observer=new ResizeObserver(invalidate);
      document.fonts.addEventListener('loadingdone',invalidate);
      window.addEventListener('resize',invalidate,{passive:true});
    }
    observer.disconnect();observer.observe(node);dirty=true;
  }
  function measure(){
    const {node,units}=line;
    const em=parseFloat(getComputedStyle(node).fontSize)||26;
    const m=node.getBoundingClientRect();
    if(!m.width||!m.height){canvas.hidden=true;return false;}
    const dpr=Math.min(devicePixelRatio,1.75),pad=Math.ceil(em*4);
    const W=Math.ceil(m.width+pad*2),H=Math.ceil(m.height+pad*1.48);
    const x=pad,y=pad;
    // Offsets are stable under the per-character transforms. Read the
    // entire line once, before writing any poses or resizing the canvas.
    const cells=units.map(({span})=>{
      let dx=0,dy=0;
      for(let v=span;v&&v!==node;v=v.offsetParent){dx+=v.offsetLeft;dy+=v.offsetTop;}
      return {x:dx+span.offsetWidth*.5,y:dy+span.offsetHeight*.5};
    });
    const px=Math.ceil(W*dpr),py=Math.ceil(H*dpr);
    if(canvas.width!==px||canvas.height!==py){
      canvas.width=px;canvas.height=py;
      Object.assign(canvas.style,{width:W+'px',height:H+'px',marginLeft:-x+'px',marginTop:-y+'px'});
      if(line.geo)carry=[];
    }
    line.geo={em,dpr,cells,x,y};
    line.live=[];dirty=false;
    return true;
  }
  function release(time,music){
    const {notes,profile,plan,id,geo,live}=line;
    const ttl=profile[4];
    for(const note of notes){
      const age=time-note.at;
      if(age<0)break;
      if(age>ttl||live.some(v=>v.i===note.i))continue;
      const {x,y}=geo.cells[note.cell],s=score(id,plan,note.at,music),p=pose(id,s,note.i);
      live.push({i:note.i,at:note.at,x:x/geo.em+p.x,y:y/geo.em+p.y,k:s.lift,h:note.hold,
        salt:note.i*2.39996+plan.left*.547});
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
      const count=(id==='bamboo_dawn'||id==='reeds'?1:2)+Math.floor(2.5*k+h);
      for(let i=0;i<count;i++){
        const delay=i*(.082+.07*h);
        const a=(age-delay)/(ttl-delay);
        if(a<0||a>=1)continue;
        const rand=.5+.5*Math.sin(seed.salt+i*17.21);
        const alpha=clamp(a*11)*clamp((1-a)*2.28)*(.74+.21*k);
        ctx.globalAlpha=alpha;
        SceneVerseParticles.draw(ctx,id,a,k,h,i,rand,light,shade);
        lastSeeds++;
      }
    }
    canvas.hidden=!lastSeeds;
  }
  function frame(node,spans,id,cue,next,time,revision,music,quiet){
    if(quiet||!profiles[id]||!cue?.text||!spans?.length||spans.length>108||!Number.isFinite(time)){
      clear();return;
    }
    if(!line||line.spans!==spans||line.id!==id||line.cue!==cue||line.next!==next||
      line.source!==cue.words||line.text!==cue.text||line.revision!==revision){
      start(node,spans,id,cue,next,revision,time);
    }
    if(line.plan.simple){canvas.hidden=true;lastSeeds=0;material=null;carry=[];last=time;return;}
    if(dirty&&!measure())return;
    if(time<last-.025||time-last>.48){carry=[];line.live=[];}
    last=time;
    const s=material=score(id,line.plan,time,music);
    if(!s.strength){canvas.hidden=true;lastSeeds=0;return;}
    for(const cell of line.units){
      if(cell.blank)continue;
      const p=pose(id,s,cell.index);
      const transform='translate('+p.x.toFixed(3)+'em,'+p.y.toFixed(3)+'em) rotate('+p.turn.toFixed(1)+'deg) skewX('+p.skew.toFixed(1)+'deg) scale('+(1+p.z).toFixed(3)+','+((1+p.z)*Math.cos(p.angle*Math.PI/180)).toFixed(3)+')';
      const mix=Math.round(100*p.ink);
      if(cell.transform!==transform){cell.span.style.setProperty('--verse-pose',transform);cell.transform=transform;}
      if(cell.mix!==mix){cell.span.style.setProperty('--verse-ink',mix+'%');cell.mix=mix;}
    }
    release(time,music);paint(time,music);
  }
  const inspect=()=>line&&({id:line.id,effect:line.profile[0],particle:line.profile[1],
    voice:material?.voice,lift:material?.lift,live:line.live.length,seeds:lastSeeds,carry:carry.length,
    timed:line.plan.timed,active:!canvas.hidden,em:line.geo?.em,first:line.live[0]});
  window.SceneVerse={frame,clear,inspect};
})();

/* The media clock owns every glyph, reflection and cue. The compositor only
 * animates the handoff between two complete frames on a change of scene. */
(function(root){
  'use strict';
  const art={hanabi:root.HanabiArt,pixelport:root.PixelportArt,giltwood:root.GiltwoodArt,chronograph:root.ChronographArt,marquee:root.MarqueeArt,murmuration:root.MurmurationArt};
  const motion=root.LyricChoreography;
  const has=id=>Object.hasOwn(art,id);
  const clamp=x=>Math.min(1,Math.max(0,x||0));
  const ratioFor=(w,h)=>Math.min(devicePixelRatio||1,root.StageView?.preview?1:2,Math.sqrt(2304000/(w*h)));
  const mix=(a,b,k)=>a+(b-a)*k;
  const slots=[];
  let current,old,fade,painted=0,release=0,warmSize='';
  // The canvases are transparent to input. Sample only the empty player
  // surface, once per media frame, without taking over the transport.
  function steer(event){
    const s=current;
    if(!s?.ready||s.frame?.reduced||event.isPrimary===false||event.button>0)return;
    if(!(event.target.closest?.('#playerView')||document.body.classList.contains('scene-observing'))||
      event.target.closest?.('button,input,select,a,textarea,[role=button],[contenteditable],.transport,.room-toolbar,.stage-tools,[role=dialog],dialog'))return;
    s.pointer={x:event.clientX,y:event.clientY,weight:event.type==='pointerdown'||event.buttons===1?1:.55};
  }
  root.addEventListener('pointermove',steer,{passive:true});
  root.addEventListener('pointerdown',steer,{passive:true});
  function steerFrame(s,time,reset){
    if(reset){s.pointer=s.steer=null;return null;}
    const p=s.pointer;
    s.pointer=null;
    if(p){
      const box=s.group.getBoundingClientRect();
      const x=(p.x-box.left)/box.width,y=(p.y-box.top)/box.height;
      if(x>=0&&x<=1&&y>=0&&y<=1){
        const v=s.steer||{x,y,strength:0};
        v.tx=x;v.ty=y;v.weight=Math.max(v.strength,p.weight);v.since=time;s.steer=v;
      }
    }
    const v=s.steer;
    if(!v)return null;
    const dt=Math.min(.09,Math.max(0,time-s.time));
    const ease=1-Math.exp(-dt*11);
    v.x+=(v.tx-v.x)*ease;v.y+=(v.ty-v.y)*ease;
    v.strength+=(v.weight*Math.exp(-Math.max(0,time-v.since-.24)*2.8)-v.strength)*ease;
    if(time-v.since>2.6)s.steer=null;
    return v;
  }
  function make(host){
    const group=document.createElement('div');
    group.className='song-picture';group.hidden=true;
    group.innerHTML='<canvas aria-hidden="true"></canvas><div class="picture-safe"><div class="picture-caption"><div aria-hidden="true" class="picture-before"></div><div dir="auto" class="picture-line"></div><div dir="auto" class="picture-extra"></div><div aria-hidden="true" class="picture-after"></div></div></div>';
    const canvas=group.firstChild,area=group.lastChild,caption=area.firstChild;
    const ctx=canvas.getContext('2d',{alpha:false});
    const [before,line,extra,after]=caption.children;
    host.prepend(group);
    const slot={group,canvas,ctx,area,caption,line,before,extra,after};
    slots.push(slot);return slot;
  }
  function retire(){
    const a=fade;fade=null;
    if(old){old.group.hidden=true;old.group.style.zIndex='';old=null;}
    a?.cancel();
  }
  function free(){
    if(current)return;
    stopPrime();primed.clear();
    for(const s of slots){
      s.group.remove();s.canvas.width=s.canvas.height=1;
      s.reflection=null;s.layout=null;s.tail=null;
    }
    slots.length=0;
    // An illustrated backdrop can stay on screen after its lyric stage
    // has retired. Defer only that plate until it is no longer in use.
    const ambient=root.ImmersiveScenes?.inspect()?.id;
    for(const [id,layer] of Object.entries(art))if(id!==ambient)layer.dispose();
    warmSize='';release=has(ambient)?setTimeout(free,10000):0;
  }
  function hide(){
    if(!current)return;
    stopPrime();
    retire();current.group.hidden=true;current=null;
    warmSize='';
    clearTimeout(release);
    release=setTimeout(free,7000);
  }
  // Decode only while a stage is on screen or a stage chooser has intent.
  // Let the renderer see the typefaces before it measures the first line.
  let facesRequested=false,primeJob=0,primed=new Set();
  const illustrated=new Set(['hanabi','pixelport','giltwood']);
  function primeFaces(){
    if(facesRequested||!document.fonts)return;
    facesRequested=true;
    for(const name of ['"Ripple Night Mono"','"Ripple Paper Serif"','"KaiTi"','"SimSun"','"Microsoft YaHei UI"']){
      document.fonts.load('500 42px '+name,'山水夜色 Ripple').then(fonts=>{
        if(fonts.length&&illustrated.has(current?.id))current.stamp='';
      }).catch(()=>{});
    }
  }
  function stopPrime(){
    if(primeJob)cancelIdleCallback(primeJob);
    primeJob=0;
  }
  // Worker completion and the very first GPU use of a bitmap are different
  // costs. Submit one small, unobserved draw per idle slot, with no readback.
  function primeDraw(w,h){
    if(!root.requestIdleCallback||primeJob)return;
    const queue=['chronograph','murmuration','marquee','pixelport','giltwood','hanabi'].filter(id=>id!==current?.id&&!primed.has(id));
    if(!queue.length)return;
    const until=performance.now()+2200;
    const tick=deadline=>{
      primeJob=0;
      if(document.hidden||performance.now()>until)return;
      if(deadline.timeRemaining()>3){
        const i=queue.findIndex(id=>art[id].prepared?.());
        if(i>=0){
          const id=queue.splice(i,1)[0];
          if(id!==current?.id&&!primed.has(id)){
            const tile=document.createElement('canvas');
            tile.width=320;tile.height=Math.max(1,Math.round(320*h/w));
            const c=tile.getContext('2d',{alpha:false});
            c.scale(tile.width/w,tile.height/h);
            const f={low:0,mid:0,high:0,progress:0,crest:0,lead:0,wake:0,encore:0,t:1.3,index:0,energy:0,voice:0};
            paint(c,w,h,id,f);
            // A detached canvas can defer every operation until a caller
            // consumes its pixels. Resolve a snapshot and drop it without
            // ever reading pixels or retaining a hidden full-screen layer.
            if(root.createImageBitmap)root.createImageBitmap(tile).then(image=>image.close(),()=>{});
            primed.add(id);
          }
        }
      }
      if(queue.length)primeJob=requestIdleCallback(tick);
    };
    primeJob=requestIdleCallback(tick);
  }
  function prepareSize(){
    const plain=document.body.classList.contains('scene-observing')||document.body.classList.contains('focus-hide');
    if(plain)return [innerWidth,innerHeight];
    const css=getComputedStyle(document.body);
    const length=key=>parseFloat(css.getPropertyValue(key))||0;
    return [Math.max(1,innerWidth-length('--ui-sidebar-width')),Math.max(1,innerHeight-length('--ui-header-height'))];
  }
  function prepareMenu(){
    if(current||document.hidden)return;
    const [w,h]=prepareSize(),ratio=ratioFor(w,h);
    primeFaces();
    art.hanabi.prefetch(w,h,ratio);art.giltwood.prefetch();art.pixelport.prefetch(w,h);
    art.chronograph.warm(w,h,ratio);
    art.marquee.warm(w,h,ratio);
    art.murmuration.warm(w,h,ratio);
    primeDraw(w,h);
    clearTimeout(release);
    release=setTimeout(free,10000);
  }
  function preheat(w,h,ratio){
    const tag=w+'x'+h+'@'+ratio;
    if(root.StageView||warmSize===tag||!root.requestIdleCallback)return;
    warmSize=tag;
    // Decoding is asynchronous. Start it immediately, even on a high-refresh
    // display where idle callbacks often have less than 3 ms left.
    if(current.id!=='hanabi')art.hanabi.prefetch(w,h,ratio);
    if(current.id!=='giltwood')art.giltwood.prefetch();
    if(current.id!=='pixelport')art.pixelport.prefetch(w,h);
    if(current.id!=='chronograph')art.chronograph.warm(w,h,ratio);
    if(current.id!=='marquee')art.marquee.warm(w,h,ratio);
    if(current.id!=='murmuration')art.murmuration.warm(w,h,ratio);
    primeFaces();primeDraw(w,h);
  }
  function sync(host,id){
    if(!has(id)){hide();return;}
    if(current?.id===id)return;
    clearTimeout(release);
    // If a second selection arrives before the first paint, keep the
    // last visible layer. Never retain a chain of old canvases.
    if(current?.ready){
      // During a rapid scrub the outgoing stage may still be almost fully
      // opaque. Keep it instead of flashing the just-selected middle frame.
      if(old&&fade&&(fade.currentTime||0)<65){
        const a=fade;fade=null;a.cancel();
      }else{retire();old=current;}
    }
    if(old){
      old.group.setAttribute('aria-hidden','true');
      old.group.style.zIndex='2';
    }
    const s=current=slots.find(item=>item!==old)||make(host);
    s.selected=performance.now();s.id=id;s.ready=false;s.frame=null;s.stamp='';s.layout=null;s.time=NaN;s.pointer=s.steer=null;s.tail=null;s.suppressEntry=null;
    const g=s.group;
    if(g!==host.firstElementChild)host.prepend(g);
    g.hidden=false;g.removeAttribute('aria-hidden');
    g.dataset.sceneArt=id;
    g.setAttribute('aria-label',StageCatalog.find(id).label);
  }
  function reveal(s,immediate){
    s.ready=true;
    if(!old)return;
    if(immediate){retire();return;}
    const a=fade=old.group.animate([{opacity:1},{opacity:0}],{
      duration:225,easing:'cubic-bezier(.33,0,.3,1)',fill:'both'});
    a.onfinish=()=>{if(a===fade)retire();};
  }
  function paint(c,w,h,id,f){
    c.save();try{art[id].draw(c,w,h,f);}finally{c.restore();}
  }
  function measure(s,cue,options,w,h,txt,sub,plan){
    const {id,line,caption,before,after,extra}=s;
    const prev=s.layout;
    s.tail=null;
    // Keep only particles already in flight. A new chorus must not launch
    // missed syllables or pull the last line's sparks onto a different arc.
    if(prev?.events&&prev.track===cue.track?.id&&prev.rev===cue.revision&&
      (cue.index===prev.index+1||cue.index===prev.index&&!plan)&&
      prev.width===w&&prev.height===h&&cue.time>=s.time&&cue.time-s.time<.36){
      const events=prev.events.filter(e=>e.at<=s.time&&cue.time<e.at+e.life);
      if(events.length)s.tail={events,lift:s.frame.lift,start:s.time};
    }
    const dial=id==='chronograph',wings=id==='murmuration';
    const controls=!document.body.classList.contains('scene-observing')&&
      !document.body.classList.contains('focus-hide')&&document.querySelector('#playerView .transport');
    const reserved=controls?clamp((controls.offsetHeight+27)/h):0;
    const inset=Math.min(.174,Math.max(0,reserved-.154));
    const center=id==='hanabi'?42-32*inset:wings?63-48*inset:dial?48-26*inset:
      id==='marquee'?46.5-19*inset:null;
    caption.style.top=inset>0&&center!==null?center+'%':'';
    caption.hidden=!txt;
    line.replaceChildren();line.setAttribute('aria-label',txt);
    extra.textContent=sub||'';extra.hidden=!sub;
    const neighbours=dial&&!!plan&&h>=420&&w>=610&&reserved<.29;
    before.textContent=neighbours?cue.lines[cue.index-1]?.text||'':'';
    after.textContent=neighbours?cue.lines[cue.index+1]?.text||'':'';
    caption.style.fontFamily=options.face||'';
    line.style.fontWeight=options.weight||'';
    const tokens=plan?plan.items.map(item=>item.text):[txt];
    const split=plan&&!plan.simple&&tokens.length<=100&&tokens.join('')===txt;
    const parts=split?tokens:[txt];
    const pieces=parts.map(token=>{
      const span=document.createElement('span');
      span.textContent=token;span.setAttribute('aria-hidden','true');
      if(!token.trim())span.className='picture-space';
      line.append(span);
      return {span,transform:'',ink:-1,shine:-1,opacity:-1};
    });
    // Give words and closing punctuation a single line-break opportunity.
    // Each span keeps its original progression and individual light sample.
    if(split&&root.ListeningEngine?.readingGroups){
      let index=0;
      const groups=ListeningEngine.readingGroups(parts);
      for(const group of groups){
        const word=pieces.slice(index,index+group.length).map(p=>p.span);
        index+=group.length;
        if(group.length<2||group.length>8)continue;
        const wrap=document.createElement('bdi');
        wrap.className='picture-phrase';
        word[0].before(wrap);wrap.append(...word);
      }
    }
    const isIllustration=illustrated.has(id);
    const available=s.area.clientWidth||w;
    // On a narrow stage share the free column vertically. Keep the horizon
    // and performers below the lyrics, even with the quick editor pinned.
    const overhead=available<=555&&(id==='giltwood'||id==='pixelport');
    const crowded=(id==='giltwood'||id==='pixelport')&&available<w*.85;
    const tall=Math.min(h*.112,available*(isIllustration?.051:dial?.055:wings?.051:.067));
    const limit=h*(wings?.245:dial?.295:isIllustration?.27:.34);
    let size=Math.max(15,tall*options.scale);
    caption.style.setProperty('--flow',plan?.rtl?'270deg':'90deg');
    for(let pass=0;pass<7;pass++){
      caption.style.fontSize=size+'px';
      if(!txt||size<=13)break;
      const height=caption.offsetHeight,overflow=line.scrollWidth/Math.max(1,caption.clientWidth);
      if(height<=limit&&overflow<=1.005)break;
      size=Math.max(13,size*Math.min(.9,.97/overflow,Math.sqrt(limit/height)));
    }
    if(overhead){
      const clearance=controls?Math.min(84,h*.143):h*.055;
      const desired=h*(id==='giltwood'?.296:.311);
      caption.style.top=Math.max(desired,clearance+caption.offsetHeight*.5)+'px';
    }
    const box=s.group.getBoundingClientRect();
    const sx=w/Math.max(1,box.width),sy=h/Math.max(1,box.height);
    for(const p of pieces){
      const r=p.span.getBoundingClientRect();
      p.x=(r.left+r.width*.5-box.left)*sx;
      p.y=(r.top+r.height*.5-box.top)*sy;p.width=r.width*sx;
    }
    s.reflection=null;
    if(id==='marquee'&&txt&&plan&&!options.reduced){
      const bounds=line.getBoundingClientRect(),layer=document.createElement('canvas');
      layer.width=Math.ceil(bounds.width*sx+24);layer.height=Math.ceil(bounds.height*sy+8);
      const g=layer.getContext('2d'),style=getComputedStyle(line);
      g.font=style.fontWeight+' '+size+'px '+style.fontFamily;g.textBaseline='middle';
      g.textAlign='center';g.fillStyle='#ffe6ab';
      for(const p of pieces)g.fillText(p.span.textContent,p.x-(bounds.left-box.left)*sx+12,p.y-(bounds.top-box.top)*sy+4);
      s.reflection={layer,center:(bounds.left+bounds.width*.5-box.left)*sx};
    }
    const pixel=id==='pixelport'&&split&&!options.reduced?pixelType(line,pieces,size):null;
    line.toggleAttribute('data-tiles',!!pixel);
    const bounds=(overhead||crowded)&&txt?caption.getBoundingClientRect():null;
    const shade=bounds?{x:(bounds.left+bounds.width*.5-box.left)*sx,y:(bounds.top+bounds.height*.5-box.top)*sy,
      rx:Math.max(72,bounds.width*sx*.84),ry:Math.max(h*.20,bounds.height*sy*.95),overhead}:null;
    s.layout={width:w,height:h,text:txt,size,split,pieces,plan,pixel,inset,shade,overhead,
      index:cue.index,track:cue.track?.id,rev:cue.revision,
      motif:id==='pixelport'?motion.motif(plan):null};
    if(split&&!options.reduced&&!plan.compact)s.layout.events=anchors(s.layout,id);
  }
  // Quantize the font chosen by the listener, never the whole scene. Build
  // one two-colour sprite sheet per line, usable at either Windows DPI.
  function pixelType(line,pieces,size){
    if(size<23||matchMedia('(forced-colors: active)').matches)return null;
    const css=getComputedStyle(line),cell=22,k=cell/size;
    const widths=pieces.map(p=>Math.ceil(p.width*k)+6);
    const width=widths.reduce((a,b)=>a+b,0),height=34;
    if(width>2400)return null;
    const atlas=document.createElement('canvas');
    atlas.width=width;atlas.height=height*3;
    const ctx=atlas.getContext('2d',{willReadFrequently:true});
    ctx.font=css.fontWeight+' '+cell+'px '+css.fontFamily;
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='white';
    let left=0;
    for(const [i,p] of pieces.entries()){
      p.sprite={left,width:widths[i]};
      ctx.fillText(p.span.textContent,left+widths[i]*.5,height*.5,Math.max(1,widths[i]-4));
      left+=widths[i];
    }
    const bitmap=ctx.getImageData(0,0,width,height),base=bitmap.data.slice();
    // Keep a second coverage step at the edge of complicated ideographs.
    [[190,217,245],[255,235,163],[23,28,61]].forEach((rgb,n)=>{
      const data=bitmap.data;
      for(let j=3;j<data.length;j+=4){
        const a=base[j];if(!a)continue;
        data[j-3]=rgb[0];data[j-2]=rgb[1];data[j-1]=rgb[2];
        data[j]=a<44?0:a<105?150:255;
      }
      ctx.putImageData(bitmap,0,n*height);
    });
    return {atlas,height,cell};
  }
  function keycaps(ctx,pose,layout,frame){
    const {atlas,height,cell}=layout.pixel;
    const unit=pose.size/cell;
    ctx.imageSmoothingEnabled=false;
    for(const p of layout.pieces){
      if(!p.span.textContent.trim())continue;
      const {left,width}=p.sprite;
      const v=p.pose,scale=v.scale*unit;
      const x=Math.round(p.x/unit-width/2)*unit-width*(v.scale-1)*unit*.5;
      const y=Math.round(p.y/ unit-height*v.scale/2+v.y*cell)*unit;
      ctx.globalAlpha=v.opacity;
      if(p.entry){
        ctx.save();
        ctx.translate(p.x,p.y);
        root.StageEntrance.onCanvas(ctx,p.entry,cell,p.width,frame?.tuning?.light??1,!frame?.lyricDust||frame.lyricDust.kind==='auto'?frame?.tuning?.particles??1:0);
        ctx.translate(-p.x,-p.y);
      }
      const part=(row,l,w,dy=0)=>{
        if(w>0)ctx.drawImage(atlas,left+l,height*row,w,height,x+l*scale,y+dy,w*scale,height*scale);
      };
      const lit=Math.round(width*v.fill);
      part(2,0,width,2*unit);part(2,0,width,unit);
      part(1,0,lit);part(0,lit,width-lit);
      if(p.entry)ctx.restore();

    }
  }
  // Release from a fixed position on the syllable. Keep only numeric anchors
  // for the outgoing line. No DOM, raster or free-running emitter survives it.
  function anchors(layout,id){
    const {pieces,plan,size}=layout;
    const list=[];
    for(const e of plan.events){
      const part=pieces[e.i],dir=plan.rtl?-1:1;
      const at=e.at,px=part.x+part.width*.07*dir;
      const u=pieces.length>1?e.i/(pieces.length-1):.5;
      const py=part.y+size*(id==='giltwood'?.65:id==='pixelport'?-.59:id==='murmuration'?-.86:
        id==='marquee'?.48:id==='chronograph'?(u<.5?-.58:.56):-.51);
      const seed=(e.i+1)*3.713+e.onset*1.973;
      const life=id==='pixelport'?.65:id==='giltwood'?1.33:id==='murmuration'?1.89:id==='chronograph'?.79:
        id==='marquee'?1.32:1.16;
      const anchor={at,px,py,seed,size,life,hold:e.hold,u,w:layout.width,h:layout.height};
      const parts=plan.items[e.i].parts;
      const voiced=t=>t<e.tail&&(!parts||parts.some(part=>t>=part.startTime&&t<part.endTime));
      if(voiced(at))list.push(anchor);
      if(e.hold>.45&&at+.45<e.tail&&voiced(at+.41)){
        list.push({...anchor,at:at+.41,px:px+dir*part.width*.24,seed:seed+1.86,size:size*.85,life:life*.84});
      }
    }
    list.sort((a,b)=>a.at-b.at);
    // Keep the final firework of a rapid phrase, leaving room between launches.
    if(id==='hanabi'&&plan.duration<1.5){
      let next=Infinity;
      for(let i=list.length-1;i>=0;i--){
        if(next-list[i].at<.2)list.splice(i,1);
        else next=list[i].at;
      }
    }
    return list;
  }
  function skyFire(c,e,v,k,mixIn){
    const {px,py,size,seed,hold}=e;
    const k2=k*k;
    c.lineCap='round';
    for(let j=0;j<12;j++){
      const amount=j<4?1:k2;
      if(amount<.012)continue;
      const a=seed+j*2.4,wind=Math.sin(a),energy=.68+.32*Math.cos(5.41*a);
      const u=(v-j*.009)/(.79+.24*energy);
      if(u<=0||u>=1)continue;
      const z=1-(1-u)*(1-u);
      const reach=(.64+.76*k+.35*hold)*energy;
      const x=px+size*(.22*wind+z*(.35+.5*wind)*reach+u*u*.38);
      const y=py-size*(z*reach*1.42-.57*u*u);
      const r=Math.max(.8,size*(.009+.015*energy));
      const alpha=amount*mixIn*clamp(u*11)*(1-u*u);
      const shell=j%3===0;
      c.globalAlpha=.76*alpha;
      c.strokeStyle=shell?'#ffb971':'#ea883e';c.lineWidth=r;
      c.beginPath();c.moveTo(x,y);
      c.lineTo(x-r*(1+wind),y+r*(3.7-5.2*u));c.stroke();
      c.globalAlpha=alpha;c.fillStyle=shell?'#fffbdf':'#ffd183';
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
      if(shell){
        c.globalAlpha=alpha*.095;c.fillStyle='#ff9636';
        c.beginPath();c.arc(x,y,r*3.14,0,Math.PI*2);c.fill();
      }
    }
  }
  function bitStar(c,e,v,k,mixIn){
    const u=Math.max(1,Math.round(e.size/24)),b=Math.sin(v*Math.PI);
    // A tiny 4-point sprite breaks into two satellite pixels, on the same
    // grid as the skyline and the glyph masks. No blur or subpixel shimmer.
    const x=Math.round(e.px/u)+Math.round((Math.sin(e.seed)*6+2)*v);
    const y=Math.round(e.py/u)-Math.round((8+7*k+3*e.hold)*v*(1.55-.55*v));
    c.globalAlpha=mixIn*b;
    c.fillStyle=e.seed%2>1?'#ffe781':'#a8f6fc';
    const d=1+Math.round(b*(.42+1.14*k));
    c.fillRect(x*u,(y-d)*u,u,(2*d+1)*u);c.fillRect((x-d)*u,y*u,(2*d+1)*u,u);
    c.fillStyle='#fffde4';c.fillRect(x*u,y*u,u,u);
    c.globalAlpha=mixIn*k*b;
    for(const side of [-1,1]){
      c.fillStyle=side===1?'#79edf4':'#ffba93';
      c.fillRect((x+side*Math.round(7*v))*u,(y+Math.round((5+side*2)*v))*u,u,2*u);
    }
  }
  function foil(c,e,v,k,mixIn){
    for(let j=0;j<7;j++){
      const a=e.seed+j*2.4,u=(v-j*.019)*1.17;
      if(u<=0||u>=1)continue;
      const wind=.66+.32*Math.cos(a);
      const x=e.px+e.size*((1.05+k*1.35)*wind*u+.21*Math.sin(a+u*4.2));
      const y=e.py+e.size*(.12*Math.sin(4.5*u+a)+(.23+.48*k)*Math.sin(a)*u+u*u*.56);
      const turn=4.1*u+a,r=e.size*(.018+.026*wind),dx=r*Math.cos(turn),dy=.67*r*Math.sin(turn);
      const face=.16+.84*Math.abs(Math.sin(a+5*u));
      c.globalAlpha=Math.sin(Math.PI*u)*mixIn*(j<2?.94:k)*(.51+.47*face);
      c.fillStyle=u>.18&&face>.82?'#fff1b7':'#ddaa55';
      c.beginPath();c.moveTo(x-dx,y-dy);c.lineTo(x-dy*face,y+dx*face);
      c.lineTo(x+dx,y+dy);c.lineTo(x+dy*face,y-dx*face);c.closePath();c.fill();
    }
  }
  function scatter(c,id,events,time,lift,amount,density=1){
    if(!events||amount<=0||density<=0)return 0;
    const draw=id==='hanabi'?skyFire:id==='giltwood'?foil:id==='chronograph'?filings:
      id==='marquee'?dust:id==='murmuration'?fledglings:bitStar;
    if(id==='hanabi')c.globalCompositeOperation='lighter';
    let n=0;
    for(const e of events){
      if(e.at>time)break;
      const v=(time-e.at)/e.life;
      if(v>=1)continue;
      const sample=Math.abs(Math.sin(e.seed*11.74));
      if(density<1&&sample>density)continue;
      draw(c,e,v,lift,amount);n++;
      if(density>1&&sample<density-1){
        draw(c,{...e,seed:e.seed+1.38,px:e.px+e.size*.13},v,lift,amount*.68);n++;
      }
    }
    c.globalAlpha=1;c.globalCompositeOperation='source-over';
    return n;
  }
  function goldLeaf(ctx,pose,layout){
    const {size,m}=pose,dir=layout.plan.rtl?-1:1;
    // A tapered brush with a dry, split edge follows the local baseline.
    // Re-start after a line wrap, without drawing across the translation.
    for(const [i,p] of layout.pieces.entries()){
      const v=p.pose;
      if(!v.fill||!p.span.textContent.trim())continue;
      const x=p.x+size*v.x-dir*p.width*.5,y=p.y+size*(.625+v.y*.52);
      const dx=p.width*v.fill*dir,bow=Math.sin(i*2.44)*size*.043;
      const width=Math.max(.92,size*(.017+.014*v.focus+.014*m.lift));
      ctx.globalAlpha=(.58+.34*v.focus)*(1-m.exit);
      ctx.fillStyle='#e9ba65';ctx.beginPath();ctx.moveTo(x,y);
      ctx.quadraticCurveTo(x+dx*.55,y+bow-width,x+dx,y);
      ctx.quadraticCurveTo(x+dx*.46,y+bow+width,x,y);ctx.fill();
      ctx.fillStyle='#ffedb5';ctx.globalAlpha*=.84;
      ctx.fillRect(x+dx*.25,y+.4*bow+width*.84,dx*.71,Math.max(.65,width*.27));
    }
    ctx.globalAlpha=1;
  }
  function focus(layout,cursor){
    const parts=layout.pieces;
    const a=Math.min(Math.floor(cursor),parts.length-1),b=Math.min(a+1,parts.length-1);
    const crossed=Math.abs(parts[a].y-parts[b].y)>.6*layout.size;
    const k=crossed?Number(cursor-a>=.5):clamp(cursor-a);
    return {x:mix(parts[a].x,parts[b].x,k),y:mix(parts[a].y,parts[b].y,k)};
  }
  function compose(s,f,time,still){
    const {plan,pieces,split,width:w,height:h,size}=s.layout;
    if(!plan||!split)return null;
    const m=motion.at(s.id,plan,time,f,still);
    const point=focus(s.layout,m.cursor);
    const fixed=still||plan.simple;
    if(!fixed){
      f.voice=m.voice;
      f.focus=clamp(point.x/w);f.focusY=clamp(point.y/h);
    }
    for(let i=0;i<pieces.length;i++){
      const p=pieces[i],v=motion.pose(m,i),style=p.span.style;
      p.pose=v;
      const move=f.tuning?.motion??1;
      v.x*=move;v.y*=move;v.turn*=move;v.pitch*=move;v.scale=1+(v.scale-1)*move;
      p.entry=!fixed&&f.entrance?root.StageEntrance.motion(f.entrance,time-plan.left,plan.duration,i,pieces.length,move):null;
      if(s.layout.pixel)continue;
      if(!fixed){
        const crest=m.lift,hold=m.hold*v.focus;
        if(s.id==='murmuration'){
          const u=pieces.length===1?.5:i/(pieces.length-1);
          v.y-=.19*crest*Math.sin(Math.PI*u)+.11*hold;
          v.turn+=crest*(u-.5)*5;
          v.scale+=.044*hold+.034*crest;
        }else if(s.id==='chronograph'){
          const catchUp=v.fill*(1-v.fill)*4;
          v.pitch+=catchUp*(12+6*crest)*m.strength;
          v.y-=.042*hold;
          v.scale+=.034*hold;
        }else if(s.id==='marquee'){
          v.y-=(.08*hold+.057*crest*v.focus)*move;
          v.scale+=(.032*crest+.025*hold)*move;
        }
      }
      const transform=fixed?'none':'translate3d('+v.x.toFixed(3)+'em,'+v.y.toFixed(3)+'em,0) rotate('+v.turn.toFixed(1)+'deg) rotateX('+v.pitch.toFixed(1)+'deg) scale('+v.scale.toFixed(3)+')';
      if(p.entry){
        root.StageEntrance.dom(style,p.entry,f.tuning?.light??1,transform);
        p.transform=null;p.opacity=-1;
      }else if(p.transform!==transform){
        if(p.transform===null)style.textShadow='';
        style.transform=p.transform=transform;
      }
      const ink=fixed?100:Math.round(v.fill*100);
      const shine=Math.round(v.focus*24*(f.tuning?.light??1)*(s.layout.events?(.25+.7*m.voice+.14*m.lift):1));
      const opacity=Math.round(v.opacity*100);
      if(p.ink!==ink){style.setProperty('--sung',ink+'%');p.ink=ink;}
      if(p.shine!==shine){style.setProperty('--carry',String(shine/24));p.shine=shine;}
      if(p.entry)style.opacity=String(p.entry.alpha*v.opacity);
      else if(p.opacity!==opacity){style.opacity=String(opacity/100);p.opacity=opacity;}
    }
    if(s.id==='chronograph'){
      const step=(m.travel*.65-m.exit*.45)*m.strength;
      s.before.style.transform='translateY('+step.toFixed(3)+'em) rotate(-4deg)';
      s.after.style.transform='translateY('+step.toFixed(3)+'em) rotate(4deg)';
    }
    return {m,point,size};
  }
  // The dial is concentric with the watch case, with one raised gold tooth
  // per syllable. A mechanical return advances once as each syllable lands.
  function dial(c,w,h,m){
    const {x,y,scale:k}=art.chronograph.framing(w,h,m.lift),r=k*543;
    c.translate(x,y);
    const n=Math.min(22,Math.max(4,m.count)),arc=.48,step=2*arc/(n-1);
    const index=m.cursor/Math.max(1,m.count-1)*(n-1);
    c.rotate(arc+.004*m.mid*m.voice);
    c.strokeStyle='#f5ce864a';c.lineWidth=1;
    c.beginPath();c.arc(0,0,r,Math.PI-arc*2,Math.PI+arc*2);c.stroke();
    for(let i=0;i<n;i++){
      c.save();c.rotate(-i*step);
      const at=1-Math.min(1,Math.abs(index-i));
      c.lineWidth=(2.2+at*(2+1.7*m.voice))*k;
      c.strokeStyle=i<=index+.18?'#ffd489':'#ccb9937a';
      c.beginPath();c.moveTo(-r+4*k,0);c.lineTo(-r-(12+at*(13+6*m.hold)+6*m.low*m.voice)*k,0);c.stroke();c.restore();
    }
    c.rotate(-index*step);
    const tip=-r-39*k;
    const light=c.createRadialGradient(tip,0,0,tip,0,17*k);
    light.addColorStop(0,'#ffbb5399');light.addColorStop(1,'#ffbb5300');
    c.fillStyle=light;c.fillRect(tip-17*k,-17*k,34*k,34*k);
    c.fillStyle='#ffe6aa';
    c.beginPath();c.moveTo(tip+7*k,0);c.lineTo(tip,-5*k);c.lineTo(tip-7*k,0);c.lineTo(tip,5*k);c.fill();
  }
  function fledglings(c,e,v,k,amount){
    // Each flight starts at the original word position, so even on a
    // line wrap birds already in flight cannot jump to the new baseline.
    for(let i=0;i<6;i++){
      const u=(v-.038*i)*1.21;
      if(u<=0||u>=1)continue;
      const a=e.seed+i*2.41,curve=Math.sin(a),spread=Math.sin(u*Math.PI);
      const destination=e.w*(.42+.12*curve+.24*k+.11*e.u);
      const x=mix(e.px,destination,u*u)+e.size*spread*(.45+.62*Math.cos(a));
      const y=mix(e.py,e.h*(.3+.063*Math.cos(a)),1-(1-u)**1.5)+e.size*.21*curve*spread;
      const dx=Math.max(1.4,e.size*(.046+.036*spread+.029*e.hold)*(1+.26*k));
      const flap=dx*(.19+.79*Math.sin(u*13+a)),bank=dx*.45*curve;
      c.fillStyle=i%3?'#fce8bb':'#dbf1ff';
      c.globalAlpha=amount*clamp(u*12)*clamp(2.1-2.1*u)*(i<2?.84:.82*k);
      c.beginPath();c.moveTo(x-dx,y-flap-bank);
      c.quadraticCurveTo(x-dx*.34,y-dx*.4,x,y);
      c.quadraticCurveTo(x+dx*.45,y-dx*.44,x+dx,y-flap+bank);
      c.lineTo(x,y+.25*dx);c.fill();
    }
  }
  function filings(c,e,v,k,amount){
    // Brass shavings on the outside of the case land at the exact notch
    // the syllable released. A sustained note sends a second, finer train.
    const dial=art.chronograph.framing(e.w,e.h,k);
    const angle=.48-e.u*.96,r=551*dial.scale,dir=e.u<.5?-1:1;
    const tx=dial.x-r*Math.cos(angle),ty=dial.y-r*Math.sin(angle);
    for(let j=0;j<6;j++){
      const u=(v-.044*j)*1.28;
      if(u<0||u>=1)continue;
      const warp=Math.sin(j*2.41+e.seed),bow=Math.sin(u*Math.PI);
      const q=u*u*(2-u);
      const x=mix(e.px,tx,q),y=mix(e.py,ty,q)+dir*bow*e.size*(.41+.35*warp);
      const size=Math.max(.78,e.size*(.018+.023*bow+.006*e.hold));
      c.fillStyle=j%3?'#f4b159':'#fff2b0';
      c.globalAlpha=amount*clamp(u*7)*clamp((1-u)*8)*(j<2?.8:k*.68);
      c.translate(x,y);c.rotate(u*4.7+warp);
      c.fillRect(-size,-size*.45,size*2,size*.9);
      c.rotate(-u*4.7-warp);c.translate(-x,-y);
    }
  }
  function dust(c,e,v,k,amount){
    // A warm filament sheds motes into the follow spot. Their descent
    // stops at the polished floor, above the heads of the audience.
    for(let j=0;j<9;j++){
      const u=(v-j*.02)*1.21;
      if(u<0||u>=1)continue;
      const a=e.seed+j*2.4,d=Math.sin(a),turn=Math.cos(a+u*7.8);
      const x=e.px+e.size*(d*(.22+u*(.49+.65*k))+.09*turn);
      const y=mix(e.py,e.h*.762,u*u)-e.size*(.13+.09*k)*Math.sin(u*Math.PI)*(1+Math.cos(a));
      const r=e.size*(.012+.01*Math.abs(turn)+.005*k);
      c.fillStyle=j%3?'#ffdb8f':'#fffae8';
      c.globalAlpha=amount*clamp(12*u)*(1-u*u)*(j<3?.77:.72*k)*(.6+.4*turn);
      c.beginPath();c.ellipse(x,y,r,.4*r+.8*r*Math.abs(turn),a,0,Math.PI*2);c.fill();
    }
  }
  function footlights(c,w,h,pose,reflection){
    const {layer,center=w*.5}=reflection||{};
    const {point,size,m,light:gain=1}=pose;
    const floorX=pose.floor?.x??point.x;
    // Use the actual laid-out text, flipped at the proscenium. The moving
    // reflection occupies the floor only; upper strokes never veil a word.
    const y=.754*h;
    c.globalCompositeOperation='lighter';
    const light=c.createRadialGradient(point.x,point.y,0,point.x,point.y,size*1.62);
    light.addColorStop(0,'#ffd28a21');light.addColorStop(1,'#ffc35f00');
    c.globalAlpha=clamp((.28+.72*m.voice)*gain);
    c.fillStyle=light;c.fillRect(point.x-2*size,point.y-2*size,4*size,4*size);
    if(!layer)return;
    const factor=Math.min(.45,h*.109/layer.height);
    c.translate(center,y+layer.height*factor);
    c.scale(1,-factor);
    c.globalAlpha=(.068+.126*m.lift)*gain;
    c.drawImage(layer,-layer.width*.5,0);
    // The moving pool picks out only the reversed letterforms beneath the
    // active words. It cannot spill sideways across the audience.
    c.save();
    const x=floorX-center,window=size*(.76+.42*m.lift);
    c.beginPath();c.rect(x-window,0,2*window,layer.height);c.clip();
    c.globalAlpha=(.08*m.voice+.062*m.hold)*gain;
    c.drawImage(layer,-layer.width*.5,0);
    c.restore();
    // Only the illuminated strip of polished floor catches the word twice.
    const px=floorX-center,py=layer.height*.48;
    const pool=c.createRadialGradient(px,py,0,px,py,size*1.23);
    pool.addColorStop(0,'#ffdcaac4');pool.addColorStop(1,'#ffbe7900');
    c.globalAlpha=(.027+.078*m.voice)*(1-m.exit)*gain;
    c.fillStyle=pool;c.fillRect(px-1.23*size,py-1.23*size,2.46*size,2.46*size);
  }
  function frame(host,id,cue,options){
    sync(host,id);
    const s=current,w=s.group.clientWidth,h=s.group.clientHeight;
    if(!w||!h||document.hidden)return;
    const {score,reduced,scale,face,weight,tuning}=options;
    const particleAmount=tuning?.particles??1,lightAmount=tuning?.light??1;
    const dust=options.lyricDust;
    const automatic=!dust||dust.kind==='auto';
    const changes=[tuning?.motion,lightAmount,particleAmount,options.entrance,dust?.kind,dust?.size,dust?.density,dust?.life,dust?.direction].join('|');
    if(old&&(cue.seeking||old.seek!==cue.seek))retire();
    // When the previous complete picture is still visible let worker output
    // arrive before falling back to an expensive synchronous reconstruction.
    if(!s.ready&&old&&!options.paused&&!cue.seeking&&!reduced&&
       !art[id].prepared()&&performance.now()-s.selected<96){
      const layer=art[id];
      (layer.prefetch||layer.warm)(w,h,ratioFor(w,h));
      return;
    }
    const {index,time,lines,track,section,seeking}=cue;
    const entry=lines[index],next=lines[index+1];
    const singing=!!entry?.text&&section==='singing';
    const intro=!singing&&(!lines.length||index<0);
    const txt=singing?entry.text:intro?track?.title||'':'';
    const sub=singing?(options.translation?entry.trans:''):intro?track?.artist:'';
    const ratio=ratioFor(w,h);
    const stamp=[id,track?.id,cue.revision,index,txt,sub,w,h,s.area.offsetLeft,s.area.clientWidth,
      document.body.classList.contains('focus-hide'),face,scale,weight,reduced,ratio].join('|');
    const changed=s.stamp!==stamp;
    // A seek may begin and end between animation frames, even at the
    // same timestamp. Invalidate motion without remeasuring the text.
    const seekChanged=s.ready&&(cue.seek!==s.seek||!!seeking!==s.seeking);
    if(!changed&&!seekChanged&&s.controls===changes&&(time===s.time||reduced||options.paused&&!seeking&&Math.abs(time-s.time)<.04))return;
    if(changed){
      s.stamp=stamp;
      measure(s,cue,options,w,h,txt,sub,singing?motion.plan(entry,next):null);
      preheat(w,h,ratio);
    }
    const {plan}=s.layout;
    const width=Math.round(w*ratio),height=Math.round(h*ratio),ctx=s.ctx;
    if(s.canvas.width!==width||s.canvas.height!==height){s.canvas.width=width;s.canvas.height=height;}
    ctx.setTransform(width/w,0,0,height/h,0,0);
    const g=score.groove,story=reduced?null:score.story;
    const cut=reduced||seeking||seekChanged||time<s.time||time-s.time>.55;
    const interaction=steerFrame(s,time,cut||options.paused||!Number.isFinite(s.time));
    const f={t:reduced?0:Math.max(0,time||0),index:Math.max(0,index),reduced,
      progress:!plan||reduced?0:clamp((time-plan.left)/Math.max(.001,plan.duration)),
      low:reduced?0:g.low,mid:reduced?0:g.mid,high:reduced?0:g.high,
      lead:clamp(story?.lead),encore:clamp(story?.encore),wake:clamp(story?.wake),interaction,
      crest:reduced?0:clamp(score.crest),energy:reduced?0:clamp(score.energy)};
    s.controls=changes;f.tuning=tuning;f.lyricDust=dust;
    if(cut)s.suppressEntry=index;
    else if(s.suppressEntry!==index)s.suppressEntry=null;
    f.entrance=s.suppressEntry===index?null:root.StageEntrance?.match(options.entrance,id);
    f.inset=s.layout.inset;f.voice=0;f.overhead=s.layout.overhead;
    f.lift=reduced?0:motion.passage(score);
    if(cut)s.tail=null;
    const symbol=s.layout.motif;
    if(!reduced&&symbol&&time>=symbol.left&&time<symbol.right){
      f.symbol=symbol.name;f.symbolTime=(time-symbol.left)/(symbol.right-symbol.left);
    }
    const pose=compose(s,f,time,reduced);
    if(id==='marquee'&&pose){
      const delta=time-s.time;
      if(changed||cut||!s.floorFocus||!Number.isFinite(delta))s.floorFocus={...pose.point};
      else{
        // The projector finds the sung word first. The broad patch on
        // the boards follows in playback seconds and freezes on pause.
        const ease=1-Math.exp(-Math.max(0,delta)*10);
        s.floorFocus.x+=ease*(pose.point.x-s.floorFocus.x);
      }
      pose.floor=s.floorFocus;pose.light=lightAmount;
    }
    paint(ctx,w,h,id,f);
    const shade=s.layout.shade;
    if(shade){
      const {x,y,rx,ry}=shade;
      ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
      const haze=ctx.createRadialGradient(0,0,.08,0,0,1);
      const tint=id==='pixelport'?'#141235':'#04141e';
      haze.addColorStop(0,tint+'a8');haze.addColorStop(.55,tint+'84');haze.addColorStop(1,tint+'00');
      ctx.fillStyle=haze;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    if(!automatic)s.tail=null;
    if(!reduced&&automatic&&(pose||s.tail)){
      ctx.save();
      f.seeds=0;
      if(s.tail){
        const remaining=1-clamp((f.t-s.tail.start)/.8);
        const fade=remaining*remaining*(3-2*remaining);
        f.seeds=scatter(ctx,id,s.tail.events,f.t,s.tail.lift,fade,particleAmount);
        if(!f.seeds)s.tail=null;
      }
      if(pose)f.seeds+=scatter(ctx,id,s.layout.events,f.t,f.lift,pose.m.strength,particleAmount);
      ctx.restore();
    }
    if(pose&&!reduced){
      ctx.save();
      if(id==='chronograph')dial(ctx,w,h,{...pose.m,lift:f.lift});
      else if(id==='marquee')footlights(ctx,w,h,pose,s.reflection);
      else if(id==='giltwood')goldLeaf(ctx,pose,s.layout);
      else if(s.layout.pixel)keycaps(ctx,pose,s.layout,f);
      ctx.restore();
    }
    if(pose&&singing&&!reduced&&!seeking&&particleAmount>0&&tuning?.motion!==0&&root.LyricParticles?.manual(dust)){
      const {pieces,size}=s.layout;
      const clock=root.ListeningEngine.sweepPlan(entry,next);
      const rtl=clock.direction==='rtl';
      for(let i=0;i<pieces.length;i++){
        const age=(time-root.LyricParticles.timing(clock,i,pieces.length))*1000/dust.life;
        const g=pieces[i];
        if(age<0||age>=1||!g.span.textContent.trim())continue;
        ctx.save();ctx.translate(g.x+g.pose.x*size,g.y+g.pose.y*size);
        root.LyricParticles.paint(ctx,size,g.width,dust,age,i,rtl,options.quality,particleAmount);
        ctx.restore();
      }
    }
    s.time=time;s.frame=f;s.seek=cue.seek;s.seeking=!!seeking;painted++;
    primed.add(id);
    if(!s.ready)reveal(s,reduced||seeking);
    else if(reduced&&old)retire();
  }
  function inspect(){
    const s=current,box=s?.layout;
    return {active:s?.id||'',primed:Array.from(primed),painted,motion:motion.names[s?.id],width:box?.width,height:box?.height,
      text:box?.text,frame:s?.ready?s.frame:null,layers:slots.length,transition:!!old,timed:box?.plan?.timed};
  }
  root.addEventListener('lyricfontready',()=>{if(current)current.stamp='';});
  root.LyricScenes={has,sync,hide,frame,paint,inspect,prepareMenu};
})(window);

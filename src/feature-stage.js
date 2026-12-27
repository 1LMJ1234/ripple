/* Illustrated camera and print stages. Instances belong to a view or to an outgoing
   transition. Media time is their only clock, including the particles. */
window.FeatureStage=(()=>{
  'use strict';
  const scenes=new Map(),fields=['motion','camera','light','particles'];
  const clamp=x=>Math.max(0,Math.min(1,x));
  const smooth=x=>(x=clamp(x),x*x*(3-2*x));
  const noise=n=>{const x=Math.sin(n*57.37+18.6)*43758.5453;return x-Math.floor(x);};
  function brushes(c,w,h){
    function rect(color,x=0,y=0,a=w,b=h){c.fillStyle=color;c.fillRect(x,y,a,b);}
    function grad(x,y,X,Y,...colors){
      const g=c.createLinearGradient(x,y,X,Y);
      colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
    }
    function glow(x,y,r,color,opacity=1,aspect=1){
      if(opacity<=0||r<=0)return;
      c.save();c.translate(x,y);c.scale(1,aspect);c.globalAlpha*=clamp(opacity);
      const g=c.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');
      rect(g,-r,-r,2*r,2*r);c.restore();
    }
    function path(points){c.beginPath();c.moveTo(points[0],points[1]);for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);}
    function poly(color,...points){path(points);c.closePath();c.fillStyle=color;c.fill();}
    function line(color,d,...points){path(points);c.lineWidth=d;c.strokeStyle=color;c.stroke();}
    function dot(x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();}
    return {rect,grad,glow,poly,line,dot};
  }
  // Canvas paints timed tokens separately. Preserve the reading order
  // of an opposite-direction run, including spaces inside the run, while
  // retaining the logical token indices used by the clock and the hammers.
  function positionRuns(items,rtl){
    let start=-1,last=-1;
    function finish(){
      if(start<0)return;
      const edge=items[start].x+items[last].x+items[last].w;
      for(let i=start;i<=last;i++){
        const item=items[i];
        item.x=edge-item.x-item.w;
        item.rtl=!rtl;
      }
      start=-1;
    }
    for(let i=0;i<items.length;i++){
      const text=items[i].token.text;
      if(!/[\p{L}\p{N}]/u.test(text))continue;
      if((ListeningEngine.textDirection(text)==='rtl')===rtl){finish();continue;}
      if(start<0)start=i;
      last=i;
    }
    finish();
  }
  // Layout, including measurement of actual font glyphs, is cached across frames.
  function layout(c,plan,rows,o,w,h,box){
    const width=w*box[0],height=h*box[1],face=o.face||'"Microsoft YaHei UI",sans-serif';
    function wrap(tokens,size,weight){
      const font=weight+' '+size+'px '+face;c.font=font;
      const advances=tokens.map(token=>c.measureText(token.text).width);
      const lines=[];
      let i=0;
      for(const end of ListeningEngine.lineEnds(tokens,advances,width)){
        const row={width:0,items:[],font,size};
        for(;i<end;i++){
          row.items.push({token:tokens[i],w:advances[i],x:row.width});
          row.width+=advances[i];
        }
        lines.push(row);
      }
      return lines;
    }
    let main,others,total,paired=false,size=Math.min(h*(box[2]||.132),w*.079)*Math.min(1.65,o.scale||1);
    for(let n=0;n<16;n++){
      main=wrap(plan.ranges,size,o.weight||box[3]||650);
      const minSub=Math.min(14,h*.032),sub=Math.max(minSub,size*.414);
      others=rows.flatMap(({text})=>{
        // A slightly narrower translation can keep the last two words with
        // the rest of the phrase. Longer text still wraps, with a size floor.
        c.font='480 '+sub+'px '+face;
        const fit=width/Math.max(1,c.measureText(text).width);
        const px=fit<1&&fit>.79?Math.max(minSub,sub*fit*.987):sub;
        return wrap(ListeningEngine.units(text,'words').map(text=>({text})),px,480);
      });
      total=main.length*size*1.25+others.reduce((n,row)=>n+row.size*1.41,0);
      if(total<=height&&[...main,...others].every(l=>l.width<=width)){
        // Let two nearly equal clauses meet at a real pause. Only borrow
        // a little scale from a crowded third line, and remeasure the face.
        if(!paired&&main.length===3&&n<15){
          const span=main.reduce((sum,row)=>sum+row.width,0);
          let left=0,needed=Infinity;
          for(const row of main)for(const item of row.items){
            left+=item.w;
            if(/[，。；！？,;!?]$/u.test(item.token.text)&&Math.abs(left/span-.5)<.1)
              needed=Math.min(needed,Math.max(left,span-left));
          }
          const fit=width/needed;
          if(fit>=.78&&fit<1&&size*fit>=Math.min(22,h*.054)){
            size*=fit*.992;paired=true;continue;
          }
        }
        break;
      }
      if(size<10||n===15)break;
      size*=.88;
    }
    if(ListeningEngine.joinsLetters(plan.text))
      for(const row of main)positionRuns(row.items,plan.direction==='rtl');
    return {main,others,total,size,fit:Math.min(1,height/total,...[...main,...others].map(l=>width/Math.max(1,l.width)))};
  }
  // Both canvases must print the SAME cue at the same coordinates until
  // the departure dissolves. Keep just the measured type, never a reference
  // to the old renderer. Then ease the letters to their own lines. Heights
  // and line breaks can differ (narrow views, translated or RTL lyrics).
  function interpolateType(a,b,progress){
    if(progress<=0)return a;
    if(progress>=1)return b;
    const blend=(x,y)=>x+(y-x)*progress;
    // A glyph that changes rows would travel diagonally through the words
    // on both lines. Keep each layout intact and rewrap once at a matching
    // type size. Both halves stay within their own measured bounds.
    const sameWrap=(left,right)=>left.length===right.length&&
      left.every((row,i)=>row.items.length===right[i].items.length);
    if(!sameWrap(a.main,b.main)||!sameWrap(a.others,b.others)){
      const smaller=Math.min(a.size*a.fit,b.size*b.fit);
      const block=progress<.5?a:b,towardMiddle=1-Math.abs(progress*2-1);
      return {...block,fit:block.fit+(smaller/block.size-block.fit)*towardMiddle};
    }
    const ratio=a.size/b.size;
    const fit=blend(a.fit*ratio,b.fit);
    const map=(old,now)=>blend(old*a.fit,now*b.fit)/fit;
    let start=-a.total*.5,end=-b.total*.5;
    const positions=[];
    for(const row of a.main){
      for(const item of row.items)positions.push([item.at??item.x+item.w*.5-row.width*.5,item.baseline??start+row.size*.67]);
      start+=row.size*1.25;
    }
    let index=0;
    const main=b.main.map(row=>{
      const items=row.items.map(item=>{
        const [x,y]=positions[index++]||[0,0];
        return {...item,at:map(x,item.x+item.w*.5-row.width*.5),baseline:map(y,end+row.size*.67)};
      });
      end+=row.size*1.25;
      return {...row,items};
    });
    const others=b.others.map((row,i)=>{
      const prior=a.others[i];
      const baseline=end+row.size*.72;
      end+=row.size*1.41;
      if(!prior)return {...row,baseline,opacity:progress};
      const previous=prior.baseline??start+prior.size*.72;
      start+=prior.size*1.41;
      return {...row,baseline:map(previous,baseline)};
    });
    return {...b,main,others,fit};
  }
  function create(){
    let pen={position:null,released:null},transfer=null;
    let root,c,canvas,cache,measureKey,img,pending,source='',epoch=0,prev,priorSeek,lastTime,hideOld,readingAlpha=1,lastFrame=0;
    function discard(){
      epoch++;img=null;source='';if(pending){pending.onload=pending.onerror=null;pending=null;}
    }
    function art(track,generation){
      const url=track?.coverUrl||'',key=[generation,track?.id,url].join('|');
      if(key===source)return img;
      discard();source=key;const k=epoch;
      if(url){
        const image=pending=new Image();image.decoding='async';
        image.onload=()=>{if(k===epoch){img=image;pending=null;if(prev)render(...prev);}};
        image.onerror=()=>{if(k===epoch)pending=null;};image.src=url;
      }
      return null;
    }
    // A departing live stage keeps its own dimensions and safe area. During
    // a concert-to-concert handoff the incoming renderer can reuse those
    // dimensions once and then resume following the live control edges.
    let geometry;
    function render(host,id,cue,o={},fixed){
      const scene=scenes.get(id);if(!scene)return hide();
      // A new concert inherits measured stage bounds. Rasterize its first
      // cue before insertion so setting canvas.font cannot force the updated
      // window to resolve thousands of unrelated UI styles synchronously.
      const pendingMount=!root&&fixed?.w>0&&fixed.h>0;
      if(!root){
        root=document.createElement('div');root.className='feature-stage';root.setAttribute('role','img');
        canvas=document.createElement('canvas');root.append(canvas);if(!pendingMount)host.append(root);
        c=canvas.getContext('2d',{alpha:false});
      }
      root.hidden=false;
      if(root.dataset.feature!==id){
        scenes.get(root.dataset.feature)?.release?.(c);
        root.dataset.feature=id;
      }
      const w=fixed?.w||root.clientWidth,h=fixed?.h||root.clientHeight;
      if(!w||!h){transfer=null;pen.position=null;return;}
      const q=o.quality??2,r=Math.min(window.devicePixelRatio||1,[1,1.35,2][q]||1,Math.sqrt(3300000/(w*h)));
      if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){
        canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);
      }
      c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
      const reduced=o.reduced||cue.quiet,g=o.tuning||{},s=o.score||{},story=s.story||{};
      const motion=reduced?0:g.motion??1,camera=reduced?0:g.camera??1,light=g.light??1;
      const particles=(g.particles??1)*[.32,.6,1][q];
      const {lines=[],index,time=0,section='singing'}=cue;
      const sung=section==='singing'&&lines[index],line=sung||(!lines.length?{text:cue.track?.title||cue.emptyText||'',t:0}:null);
      const next=lines[index+1],plan=line&&ListeningEngine.sweepPlan(line,next);
      // No stale transfer may keep a rendering loop alive in an interlude.
      const lastInk=pen.position;
      pen.position=null;
      if(!line||!plan||reduced)transfer=null;
      const seek=priorSeek!==cue.seek||prev?.[2].generation!==cue.generation||cue.seeking||time<lastTime;
      if(seek){priorSeek=cue.seek;hideOld=index;}
      else if(hideOld!==index)hideOld=undefined;
      lastTime=time;prev=[host,id,cue,o];
      // The editor has its own caption proof. Keep the room lit behind the
      // translucent sheet without printing a second cue beneath the controls.
      const now=performance.now(),alpha=o.behindEditor?.09:1;
      const ease=reduced||!lastFrame?1:1-Math.exp(-Math.max(0,now-lastFrame)/67);
      readingAlpha+=ease*(alpha-readingAlpha);lastFrame=now;
      const rows=sung?LyricPresentation.companionRows(o.companions||'translation',line,next,o.translation):[];
      // Rasterize the room to the viewport. Only ink avoids visible tools.
      // The stage preview and projector do not share desktop chrome.
      const before=geometry;
      if(fixed)geometry=fixed;
      else{
        const area=host.id==='performanceStage'&&host.querySelector?.('#stageInkBounds');
        const idle=!!area&&document.body.classList.contains('focus-hide');
        const safe=area?.offsetWidth>0&&area.offsetHeight>0;
        const inkW=safe?area.offsetWidth:w,inkH=safe?area.offsetHeight:h;
        const offsetX=safe?area.offsetLeft+(inkW-w)/2:0;
        const offsetY=safe?area.offsetTop+(inkH-h)/2:0;
        if(!geometry||geometry.w!==w||geometry.h!==h||geometry.inkW!==inkW||geometry.inkH!==inkH||
          geometry.offsetX!==offsetX||geometry.offsetY!==offsetY||geometry.idle!==idle)
          geometry={w,h,inkW,inkH,offsetX,offsetY,idle};
      }
      const {inkW,inkH,offsetX,offsetY}=geometry;
      // The toolbars change both the gutters and height in one layout pass.
      // Start at the last ink actually drawn, even if a wake reverses a hide.
      // Resizing or docking must still respect the new boundaries immediately.
      if(before&&before!==geometry&&!fixed&&host.id==='performanceStage'){
        if(before.w===w&&before.h===h&&typeof before.idle==='boolean'&&before.idle!==geometry.idle&&
           !seek&&motion>0&&!o.behindEditor&&lastInk&&(!transfer||transfer.released!=null))
          transfer={position:lastInk,released:now,controls:true};
        else if(transfer?.controls)transfer=null;
      }
      const key=[id,inkW,inkH,cue.generation,cue.revision,index,line?.text,...rows.map(r=>r.text),o.scale,o.face,o.weight,LyricPresentation.fontVersion?.(o.face)].join('|');
      if(measureKey!==key){
        root.setAttribute('aria-label',[line?.text,...rows.map(r=>r.text)].filter(Boolean).join(' · ')||cue.emptyText||'间奏');
        measureKey=key;cache=plan?layout(c,plan,rows,o,inkW,inkH,scene.box):null;
      }
      // The lights, keys and reflected type follow the same printed letters.
      // Media time remains the sole source of karaoke and particle timings.
      const last=transfer?.position;
      const amount=transfer?.released==null?0:smooth((now-transfer.released)/216);
      if(!last||!cache||reduced||cue.seeking&&!fixed||amount>=1||last.w!==w||last.h!==h||
         last.generation!==cue.generation||last.revision!==cue.revision||last.index!==index||
         last.line!==line?.text||last.seek!==cue.seek)transfer=null;
      const type=transfer?interpolateType(last.type,cache,amount):cache;
      const glide=(value,target)=>transfer?value+(target-value)*amount:target;
      const center=glide(last?.x,w*.5+offsetX);
      const t=reduced?0:time,m=motion?t:0,cam=camera?t:0;
      const p=reduced?0:LyricChoreography.passage(s),again=p*clamp(story.encore||s.reprise||0);
      const rest=line?0:1,progress=plan?clamp((time-plan.start)/plan.duration):0;
      const entry=motion&&sung&&!seek&&window.StageEntrance?.match(o.entrance,id,plan?.duration);
      const dust=o.lyricDust;
      const glitter=sung&&!cue.seeking&&!plan?.instant&&motion>0&&particles>0&&window.LyricParticles?.manual(dust);
      const b=brushes(c,w,h);
      // Follow the actual wrapped word. Inter-word rests must not turn into a
      // free-running light sweep. Camera travel does not own lyric time.
      // A shaped word can contain several syllables separated by silence.
      // Keep its partial fill but stop the light and relief during the rest.
      const voicing=token=>!token.parts||token.parts.some(part=>time>=part.startTime&&time<part.endTime);
      let beat=null;
      if(sung&&cache&&plan.timed&&motion>0&&plan.ranges.length){
        const front=LyricChoreography.phase({items:plan.ranges},time);
        let n=Math.min(plan.ranges.length-1,Math.floor(front));
        if(n>0&&time<plan.ranges[n].startTime)n--;
        // A multi-word provider block can allocate time to the space.
        // Let the clock advance, but leave the highlight on visible ink.
        while(n>0&&!plan.ranges[n].text.trim())n--;
        let index=n;
        for(const row of type.main){
          if(index>=row.items.length){index-=row.items.length;continue;}
          const item=row.items[index],signed=plan.direction==='rtl'?-1:1;
          const origin=(item.at??item.x+item.w*.5-row.width*.5)*signed*type.fit;
          beat={x:clamp((center+origin)/w),phase:clamp(front-n),
            progress:front/plan.ranges.length,strength:front<n+1&&item.token.text.trim()&&voicing(item.token)?clamp(Math.sin(Math.PI*(front-n))):0};
          break;
        }
      }
      if(id==='piano_action'&&beat){
        const strikes=beat.strikes=[],sign=plan.direction==='rtl'?-1:1;
        for(const row of type.main)for(const item of row.items){
          const age=time-item.token.startTime;
          if(age<-.088||age>.71||!/[\p{L}\p{N}]/u.test(item.token.text))continue;
          const x=clamp((center+(item.at??item.x+item.w*.5-row.width*.5)*sign*type.fit)/w);
          strikes.push({x,age});
        }
      }
      const hand=motion>0&&!cue.seeking&&host.id==='performanceStage'&&!o.behindEditor?o.contact:null;
      // Night mode only dims the set. Keep type and its local contrast intact.
      const brightness=window.NightVisual?.brightness??(window.StageView?state.brightness:1)??1;
      let dimmed=false;
      function dimSet(){
        if(dimmed||brightness>=1)return;
        dimmed=true;c.save();c.globalAlpha=1-Math.max(id==='movable_type'?.72:.42,brightness);
        c.shadowBlur=0;b.rect('#050710');c.restore();
      }
      // Mirror only the primary ink, using the same row widths and bidi
      // order as the active line. Never reflect a translation or a rest.
      function mirrorInk(ctx,tint){
        ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.direction=plan.direction==='rtl'?'rtl':'ltr';
        ctx.shadowColor=tint;ctx.shadowBlur=4;
        let distance=0;
        for(let i=cache.main.length-1;i>=0;i--){
          const row=cache.main[i];
          ctx.font=row.font;
          const baseline=-distance-row.size*.64;
          const ink=ctx.createLinearGradient(0,baseline+row.size*.55,0,baseline-row.size*.53);
          ink.addColorStop(0,tint);ink.addColorStop(1,'transparent');ctx.fillStyle=ink;
          ctx.fillText(row.items.map(item=>item.token.text).join(''),0,baseline,row.width);
          distance+=row.size*1.25;ctx.globalAlpha*=.45;
        }
      }
      function reflection(x,y,tint,shear,opacity,water=false){
        if(!cache||!sung||!light||opacity<=0||!cache.main.length)return;
        c.save();c.globalAlpha=readingAlpha*clamp(light*opacity);
        const scale=type.size*type.fit/(cache.size*cache.fit);
        if(!water){
          // The mirror plane belongs to the room. The spot may move across
          // it, but cannot drag the letters or lift the floor with the HUD.
          c.translate(center+(x-w*.5),y);c.transform(1,0,shear,-.40,0,0);
          c.scale(cache.fit*scale,cache.fit*scale);mirrorInk(c,tint);
          c.restore();return;
        }
        // Ink is rasterised once per cue. Divide the resulting reflection
        // into short wave facets. The surface belongs to the world, not
        // the lyric safe area: opening controls cannot lift it into the sky.
        if(!cache.pool){
          const image=document.createElement('canvas');
          image.width=Math.ceil(Math.max(...cache.main.map(row=>row.width))*cache.fit+28);
          image.height=Math.ceil(cache.main.reduce((s,row)=>s+row.size*.5,0)*cache.fit+6);
          const g=image.getContext('2d');g.translate(image.width/2,0);
          g.scale(cache.fit,-.4*cache.fit);mirrorInk(g,tint);
          cache.pool=image;
        }
        const image=cache.pool,left=center+(x-w*.5)-image.width*scale/2;
        const top=Math.max(.532*h,y+offsetY);
        const stride=q===0?4:q===1?3:2;
        const sweep=hand?.wet&&StageDynamics.pool(hand.x,hand.y,0,w/h);
        for(let j=0;j<image.height;j+=stride){
          const dz=Math.min(stride,image.height-j),v=j/image.height;
          const chop=Math.sin(m*2.7-j*.37)+.65*Math.sin(m*2.02+j*.79);
          const shift=(chop*(1.6+v*5.3)-j*shear)*motion;
          const worldY=top+j*scale;
          const bend=sweep?Math.exp(-(((worldY-h*sweep.y)/(.12*h))**2))*hand.strength:0;
          c.globalAlpha=readingAlpha*clamp(light*opacity*(.83+.16*chop));
          const step=bend>.02?Math.ceil(image.width/7):image.width;
          for(let i=0;i<image.width;i+=step){
            const dx=Math.min(step,image.width-i);
            const worldX=left+i*scale;
            const d=bend?Math.hypot((worldX+dx*.5*scale-w*hand.x)/h,(worldY-h*sweep.y)*4/h):0;
            const contact=bend?9*bend*Math.exp(-d*5)*Math.sin(34*d-13*hand.seconds):0;
            c.drawImage(image,i,j,dx,dz,worldX+shift+contact,worldY,dx*scale,dz*scale+.15);
          }
        }
        c.restore();
      }
      function words(y,color,sub,paint,origin=w/2,lean=0){
        dimSet();
        if(!cache)return;
        const position={x:glide(last?.x,origin+offsetX),y:glide(last?.y,y+offsetY),
          lean:glide(last?.lean,lean),w,h,line:line?.text,index,type,
          generation:cue.generation,revision:cue.revision,seek:cue.seek};
        pen.position=position;
        c.save();c.globalAlpha*=readingAlpha;c.translate(position.x,position.y);
        c.transform(1,position.lean,0,1,0,0);c.scale(type.fit,type.fit);c.textAlign='center';c.textBaseline='middle';
        let top=-type.total/2,ordinal=0,rowIndex=0;
        for(const row of type.main){
          c.font=row.font;c.direction=plan.direction==='rtl'?'rtl':'ltr';
          const base=top+row.size*.67;
          for(const {token,w:a,x,at,baseline=base,rtl=c.direction==='rtl'} of row.items){
            const X=(at??x+a/2-row.width/2)*(c.direction==='rtl'?-1:1);
            const u=plan.timed?ListeningEngine.sweepProgress(token,time):progress;
            const active=plan.timed?u>0&&u<1&&voicing(token):true;
            const ix=ordinal++;
            const fx=entry&&StageEntrance.motion(entry,time-line.t,plan.duration,ix,plan.ranges.length,motion,rowIndex,type.main.length,c.direction==='rtl');
            // Transform a letter's relief, ink and glints together. A glass
            // character may have nine paint passes but only one entrance.
            if(fx){
              c.save();c.translate(X,baseline);
              StageEntrance.onCanvas(c,fx,row.size,a,light,!dust||dust.kind==='auto'?particles:0,token.text);
              c.translate(-X,-baseline);
            }
            const fill=(ink=color,dx=0,dy=0)=>{c.fillStyle=ink;c.fillText(token.text,X+dx,baseline+dy);};
            if(paint&&token.text.trim())paint({x:X,y:baseline,size:row.size,width:a,active,u,fill,text:token.text,timed:plan.timed,rtl,screenX:position.x+X*type.fit});
            else fill();
            if(glitter&&token.text.trim()){
              const age=(time-LyricParticles.timing(plan,ix,plan.ranges.length))*1000/dust.life;
              if(age>=0&&age<1){
                c.save();c.shadowColor='transparent';c.translate(X,baseline);
                LyricParticles.paint(c,row.size,a,dust,age,ix,rtl,q,g.particles??1);
                c.restore();
              }
            }
            if(fx)c.restore();
          }
          top+=row.size*1.25;rowIndex++;
        }
        for(const row of type.others){
          c.font=row.font;c.fillStyle=sub;
          const alpha=c.globalAlpha;c.globalAlpha*=row.opacity??1;
          c.fillText(row.items.map(i=>i.token.text).join(''),0,row.baseline??top+row.size*.72);c.globalAlpha=alpha;
          top+=row.size*1.41;
        }
        c.restore();
      }
      const inkHeight=cache?cache.total*cache.fit:0;
      const old=hideOld!==index&&!reduced&&sung&&index>0&&lines[index-1]&&time-lines[index-1].t<10?lines[index-1].text:'';
      if(id!=='darkroom'&&source)discard();
      c.save();
      try{
        scene.paint({c,w,h,q,x:w/2,y:h/2,t,m,cam,p,again,motion,camera,light,particles,rest,progress,old,beat,hand,
          mainStage:host.id==='performanceStage'&&!window.StageView&&(pendingMount||root.parentNode===host),
          score:reduced?{}:s,art:()=>art(cue.track,cue.generation),words,inkHeight,inkW,inkH,offsetX,offsetY,reflection,noise,clamp,smooth,...b});
        dimSet();
      }finally{c.restore();}
      if(!pen.position)transfer=null;
      if(pendingMount)host.append(root);
    }
    function hide(){
      transfer=null;
      if(!root)return;
      pen.released=performance.now();pen={position:null,released:null};
      scenes.get(root.dataset.feature)?.release?.(c);
      prev=null;discard();root.remove();root=canvas=c=cache=measureKey=geometry=null;
    }
    return {render,hide,destroy:hide,continueFrom(source){transfer=source;},
      // A second switch can interrupt the glide from an even older set.
      // Anchor this departing layout to what was actually printed. Its word
      // fill still uses live media time until the surface is released.
      holdPosition(){if(transfer&&pen.position)transfer={position:pen.position,released:null};},
      get pen(){return pen;},get settling(){return !!transfer;},get surface(){return root;},get geometry(){return geometry;}};
  }
  return {register:(id,box,paint,controls=fields,release)=>scenes.set(id,{box,paint,controls,release}),
    has:id=>scenes.has(id),controls:id=>scenes.get(id)?.controls||[],create};
})();
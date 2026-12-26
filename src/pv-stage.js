/* Ripple's original typographic PV renderer. One media clock, one bounded canvas. */
(function(root){
  'use strict';
  const E=typeof module!=='undefined'?require('./listening-engine'):root.ListeningEngine;
  const entranceFX=typeof module!=='undefined'?require('./stage-entrance'):root.StageEntrance;
  const typography=typeof module!=='undefined'?require('./lyric-presentation'):root.LyricPresentation;
  const focusOptics=typeof module!=='undefined'?require('./pv-focus'):root.PVFocus;
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(n)?n:a));
  const smooth=n=>{n=clamp(n);return n*n*(3-2*n);};
  const mix=(a,b,p)=>a+(b-a)*p;
  const hash=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
  function indexAt(lines,time){let a=0,b=lines.length;while(a<b){const m=(a+b)>>>1;if(lines[m].t<=time)a=m+1;else b=m;}return a-1;}
  function arrangeStanzas(groups,glyphs,index,cy){
    let offset=0;
    const blocks=[];
    for(const group of groups){
      const units=glyphs.slice(offset,offset+group.length);
      if(!units.length)break;
      offset+=group.length;
      blocks.push({units,width:units.reduce((sum,g)=>sum+g.advance,0)});
    }
    const total=blocks.reduce((sum,block)=>sum+block.width,0);
    const rowLimit=Math.min(3,Math.max(1,Math.ceil(total/680)));
    const rows=[];
    let row={blocks:[],width:0},used=0;
    for(const block of blocks){
      const target=(total-used)/(rowLimit-rows.length);
      if(rows.length+1<rowLimit&&row.blocks.length&&row.width+block.width>target&&
        Math.abs(row.width-target)<Math.abs(row.width+block.width-target)&&!block.units.every(g=>g.space)){
        rows.push(row);used+=row.width;row={blocks:[],width:0};
      }
      row.blocks.push(block);row.width+=block.width;
    }
    if(row.blocks.length)rows.push(row);
    const lead=rows.length>1&&index%3===1?rows.length-1:0;
    const bursts=[],guides=[];
    let extent=0;
    rows.forEach((line,i)=>{
      const factor=Math.min(i===lead?1.28:.77,1060/line.width);
      const width=line.width*factor,shift=(index%2?-1:1)*(i-lead)*53;
      const y=cy+(i-(rows.length-1)/2)*128;
      let x=shift-width*.5;
      extent=Math.max(extent,width+Math.abs(shift)*2);
      guides.push({x,y:y+(i===lead?82:54),width,lead:i===lead});
      for(const block of line.blocks){
        const start=x;
        for(const glyph of block.units){
          glyph.size*=factor;glyph.advance*=factor;
          glyph.x=x+glyph.advance*.5;glyph.y=y;glyph.angle=0;glyph.hero=i===lead;
          x+=glyph.advance;
        }
        const g=block.units[0];
        if(!g.space)bursts.push({time:g.groupStart??g.start,x:(start+x)*.5,y:y+g.size*.43,seed:index*397+bursts.length*17});
      }
    });
    bursts.sort((a,b)=>a.time-b.time);
    return {extent,guides,bursts};
  }
  function phraseParticles(bursts,time,detail,energy,visit,after=-Infinity){
    if(detail<=0)return 0;
    let count=0,emitters=0;
    for(let i=bursts.length-1;i>=0&&emitters<5;i--){
      const b=bursts[i],age=time-b.time;
      if(age<0)continue;
      if(age>.92||b.time<=after)break;
      emitters++;
      const density=Math.round(clamp(detail,0,1.5)*(10+energy*7));
      for(let j=0;j<density;j++){
        const seed=b.seed+j*3.31,life=.45+hash(seed+3)*.47;
        const a=(age-hash(seed+4)*.11)/life;
        if(a<=0||a>=1)continue;
        const angle=hash(seed+6)*Math.PI*1.48+.75;
        const travel=(28+hash(seed+1)*86)*(1-(1-a)**2.3);
        const x=b.x+Math.cos(angle)*travel+a*a*19;
        const y=b.y+Math.sin(angle)*travel+a*a*41;
        const alpha=smooth(a*8)*(1-smooth((a-.24)/.76))*(.42+hash(seed+7)*.45);
        visit(x,y,alpha,1+hash(seed+2)*2.6,j%4===0,angle);
        count++;
      }
    }
    return count;
  }
  function lyricRows(glyphs,phrases,limit){
    const rows=[],breakAt=new Set();
    let start=0,offset=0,end=0,row=[],used=0;
    function append(group){
      breakAt.add(group[0]);
      const width=group.reduce((sum,g)=>sum+g.step,0);
      if(row.length&&used+width>limit&&!group.every(g=>g.space)){rows.push(row);row=[];used=0;}
      row.push(...group);used+=width;
    }
    for(const phrase of phrases){
      end+=phrase.length;
      let next=start,width=0;
      while(next<glyphs.length&&offset<end){
        offset+=glyphs[next].text.length;width+=glyphs[next++].step;
      }
      if(next===start)continue;
      const group=glyphs.slice(start,next);start=next;
      if(width>limit&&group.length>1)group.forEach(g=>append([g]));
      else append(group);
    }
    if(start<glyphs.length)glyphs.slice(start).forEach(g=>append([g]));
    if(row.length)rows.push(row);
    // Even out CJK runs, preserving phrase, word and timing boundaries.
    // Without this pass a long first line often leaves one orphan glyph.
    const visible=rows.filter(row=>row.some(g=>!g.space));
    const widths=visible.map(line=>line.reduce((sum,g)=>sum+g.step,0));
    for(let i=visible.length-1;i>0;i--){
      const left=visible[i-1],right=visible[i];
      while(left.length>1){
        let first=left.length-1,step=left[first].step;
        while(first>0&&!breakAt.has(left[first]))step+=left[--first].step;
        if(!first||!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(left[first].text)||
           /^\p{P}/u.test(right[0].text)||widths[i]+step>limit||
           widths[i-1]-widths[i]<=step)break;
        right.unshift(...left.splice(first));
        widths[i-1]-=step;widths[i]+=step;
      }
    }
    return visible;
  }
  function fitComposition(glyphs,phrases,variant,index,vertical,rtl,cx,cy,layout){
    const stanza=variant==='stanzas',radians=Math.PI/180;
    const angleFor=(g,i)=>stanza?0:variant==='scatter'?Math.sin(i*1.5+index)*9:variant==='flow'?Math.sin(i*.36+index)*5:g.hero?Math.sin(i+index)*4:0;
    glyphs.forEach((g,i)=>{
      const m=layout.measure?.(g.text,g.size),angle=angleFor(g,i),c=Math.cos(angle*radians),s=Math.abs(Math.sin(angle*radians));
      const halfWidth=m?.x??g.advance*.48,halfHeight=m?.y??g.size*.51;
      g.angle=angle;
      // The reveal may grow the leading glyph and move its baseline.
      g.rx=(halfWidth*c+halfHeight*s)*1.10+2;
      g.ry=(halfWidth*s+halfHeight*c)*1.10+2;
      g.step=g.space?m?.advance??g.advance:2*(vertical?g.ry:g.rx)+Math.max(vertical?24:4,g.size*.055);
    });
    const inline=vertical?layout.height:layout.width,block=vertical?layout.width:layout.height;
    const totalAdvance=glyphs.reduce((sum,g)=>sum+g.step,0);
    const typicalBand=variant==='script'?164:136;
    const balanced=Math.sqrt(totalAdvance*typicalBand*inline/Math.max(1,block));
    const limit=!stanza&&totalAdvance<=inline*1.24?totalAdvance:clamp(balanced,inline*(stanza?.72:.90),inline*2.15);
    const aside=stanza?glyphs.findIndex(g=>g.secondary):-1;
    const rows=aside>0?[
      ...lyricRows(glyphs.slice(0,aside),phrases,limit),glyphs.slice(aside)
    ]:lyricRows(glyphs,phrases,limit);
    const lead=aside<0&&rows.length>1&&index%3===1?rows.length-1:0;
    const bands=rows.map((row,i)=>{
      const scale=stanza?(i===lead?1.24:.77):1;
      let step=0,reach=0;
      row.forEach(g=>{
        g.size*=scale;g.rx*=scale;g.ry*=scale;g.step*=scale;
        step+=g.step;
        if(!g.space)reach=Math.max(reach,vertical?g.rx:g.ry);
      });
      const wobble=variant==='scatter'?18:variant==='flow'?13:stanza?0:8;
      return{row,step,reach,wobble,span:(reach+wobble+24)*2,lead:i===lead};
    });
    const total=bands.reduce((sum,b)=>sum+b.span,0);
    let cross=-total/2;
    const bursts=[],guides=[];
    const box={left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity};
    for(const [rowIndex,{row,step,reach,wobble,span,lead:isLead}] of bands.entries()){
      const offset=stanza?(rowIndex-lead)*(index%2?-22:22):0;
      let along=-step/2+offset,groupStart=null;
      for(const [j,g] of row.entries()){
        const direction=rtl&&!vertical?-1:1;
        const main=(along+g.step/2)*direction;
        const flank=cross+span/2+Math.sin(j*.71+index)*wobble;
        g.x=cx+(vertical?flank:main);g.y=cy+(vertical?main:flank);
        if(stanza)g.hero=isLead;
        along+=g.step;
        if(g.space)continue;
        box.left=Math.min(box.left,g.x-g.rx);box.right=Math.max(box.right,g.x+g.rx);
        box.top=Math.min(box.top,g.y-g.ry-20);box.bottom=Math.max(box.bottom,g.y+g.ry+20);
        if(stanza&&groupStart!==g.groupStart){
          groupStart=g.groupStart;
          bursts.push({time:g.groupStart??g.start,x:g.x,y:g.y+g.ry,seed:index*397+bursts.length*17});
        }
      }
      if(stanza)guides.push({x:cx-step/2+offset*(rtl?-1:1),y:cy+cross+span/2+reach+10,width:step,lead:isLead});
      cross+=span;
    }
    const hasInk=Number.isFinite(box.left);
    const bounds=hasInk?box:{left:cx-1,right:cx+1,top:cy-1,bottom:cy+1};
    if(stanza)bursts.sort((a,b)=>a.time-b.time);
    return {bounds,extent:Math.max(bounds.right-bounds.left,bounds.bottom-bounds.top),
      rowCount:rows.length,...(stanza?{bursts,guides}:{})};
  }
  function compose(line,next,index=0,variant='script',appearance,layout){
    const stanzas=variant==='stanzas';
    const text=String(line?.text||''),shaped=!!layout&&E.textDirection(text)==='rtl';
    const aside=layout&&text.match(/\s+([（(][^()（）]+[）)])\s*$/u);
    const asideStart=aside&&text.slice(0,aside.index).trim()?text.indexOf(aside[1],aside.index):Infinity;
    const sweep=layout&&(!stanzas&&appearance!=='phrase'||readableAppearance(appearance))?E.sweepPlan(line,next):null;
    const ink=!sweep&&(stanzas||shaped||E.isInk(appearance))?E.inkPlan(line,next,stanzas||shaped?'phrase':appearance):null;
    const all=sweep?.tokens||ink?.tokens||E.units(text);
    // The measured path must include the last word, even beyond 160 tokens.
    const tokens=layout?all:all.slice(0,160);
    const duration=Math.max(.1,(next?.t??line.t+5)-line.t),rtl=(sweep?.direction||ink?.direction)==='rtl';
    const vertical=!layout?.horizontal&&!rtl&&variant==='script'&&index%4===1&&(layout?!/\p{Script=Latin}{2}/u.test(text):appearance!=='phrase'||!tokens.some(token=>/[A-Za-z]{2}/.test(token)));
    const tilt=variant==='script'?(index%4===2?-8:index%4===3?7:0):variant==='scatter'?Math.sin(index)*7:0;
    const heroStart=Math.max(0,Math.floor(tokens.length*.46)-1),heroCount=Math.min(3,Math.max(1,Math.ceil(tokens.length*.15)));
    const timed=sweep?.timed??ink?.timed??!!(line.words?.length&&line.words.every(w=>Number.isFinite(w.startTime)&&Number.isFinite(w.endTime)&&w.endTime>=w.startTime)&&line.words.map(w=>w.text).join('')===text);
    const times=[];if(!sweep&&!ink&&timed)for(const w of line.words){const units=E.units(w.text);units.forEach((_,i)=>times.push({start:w.startTime+(w.endTime-w.startTime)*i/Math.max(1,units.length),end:w.startTime+(w.endTime-w.startTime)*(i+1)/Math.max(1,units.length)}));}
    let lead=-1,leadScore=-Infinity;
    if(sweep)tokens.forEach((token,i)=>{
      if(sweep.ranges[i].at>=asideStart)return;
      const length=E.units(token).filter(char=>/[\p{L}\p{N}]/u.test(char)).length;
      const score=Math.min(6,length)-Math.abs(i/Math.max(1,tokens.length-1)-.54);
      if(length&&score>leadScore){lead=i;leadScore=score;}
    });
    const readable=!!sweep&&readableAppearance(appearance);
    let cursor=0,offset=0;
    const glyphs=tokens.map((text,i)=>{
      const hero=sweep?i===lead:i>=heroStart&&i<heroStart+heroCount;
      const space=/^\s+$/u.test(text),latin=/^[\x00-\x7f]+$/u.test(text);
      const secondary=offset>=asideStart;
      offset+=text.length;
      const base=variant==='script'?(hero?(sweep?112:174):76):variant==='scatter'?(hero?126:88):variant==='flow'||stanzas?96:78;
      const size=base*(secondary&&!stanzas?.83:1);
      const letters=ink||sweep?E.units(text).length:1,joined=letters>1;
      const advance=space?size*.42:vertical?size*1.06:size*(joined?Math.max(.65,letters*.59):latin?.66:1.06),pos=cursor+advance/2;cursor+=advance;
      const range=sweep?.ranges[i];
      const entrance=line.t+i/Math.max(1,tokens.length)*Math.min(3,duration*.72);
      const start=range?(timed?range.startTime:readable?line.t:entrance):ink?.cues[i].start??times[i]?.start??entrance;
      return {text,order:i,hero,size,pos,advance,lineStart:line.t,start,end:range?.endTime??times[i]?.end??null,
        inkDuration:ink?.cues[i].duration,groupStart:ink?.cues[i].groupStart,joined,space,rtl,
        secondary,readable,sweep:readable&&timed&&appearance!=='normal'&&/[\p{L}\p{N}\p{M}]/u.test(text)?range:null};
    });
    const cx=stanzas?0:Math.sin(index*.91)*(variant==='script'?1050:variant==='floating'?280:500),cy=index*(variant==='floating'?230:variant==='script'?980:640);
    const r=tilt*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
    for(let i=0;i<glyphs.length;i++){
      const g=glyphs[i],u=(g.pos-cursor/2)*(rtl?-1:1),x=vertical?Math.sin(i*.32)*11:u,y=vertical?u:variant==='scatter'?u*.48+Math.sin(i*.85+index)*60:variant==='flow'?Math.sin(i*.4+index)*26:Math.sin(i*.42+index)*14;
      g.x=cx+x*c-y*s;g.y=cy+x*s+y*c;g.angle=tilt+(g.hero?Math.sin(i+index)*4:0);
    }
    const composition=layout?fitComposition(glyphs,ink?.groups?.map(group=>group.join(''))||E.units(text,'words'),variant,index,vertical,rtl,cx,cy,layout):
      stanzas?arrangeStanzas(ink.groups,glyphs,index,cy):{extent:cursor};
    if(stanzas&&rtl&&!layout){
      for(const glyph of glyphs)glyph.x*=-1;
      for(const event of composition.bursts)event.x*=-1;
      for(const guide of composition.guides)guide.x=-guide.x-guide.width;
    }
    const focus=[];
    for(const g of glyphs){
      const t=Math.max(focus.at(-1)?.t??-Infinity,g.start),last=focus.at(-1);
      if(last&&last.t===t){last.count++;for(const k of ['x','y','scale'])last[k]+=((k==='scale'?1+(g.hero?.15:0):g[k])-last[k])/last.count;}
      else focus.push({t,x:g.x,y:g.y,scale:1+(g.hero?.15:0),count:1});
    }
    // Equal word onsets share a focus; original reveal timestamps remain intact.
    for(let i=0;i<focus.length;i++)for(const k of ['x','y','scale']){
      if(i===0||i===focus.length-1){focus[i]['v'+k]=0;continue;}
      const a=focus[i-1],b=focus[i],c=focus[i+1],left=(b[k]-a[k])/(b.t-a.t),right=(c[k]-b[k])/(c.t-b.t);
      focus[i]['v'+k]=left*right<=0?0:2*left*right/(left+right);
    }
    return {index,text,glyphs,focus,vertical,variant,cx,cy,angle:tilt,duration,timed,truncated:tokens.join('')!==text,...composition};
  }
  function lineFocus(composition,time,quiet=false){
    const g=composition.glyphs;if(!g.length)return{x:composition.cx,y:composition.cy,scale:1,angle:0};
    if(quiet)return{x:composition.cx,y:composition.cy,scale:Math.min(.82,1000/Math.max(1000,composition.extent)),angle:composition.angle};
    const nodes=composition.focus;let i=0;while(i+1<nodes.length&&nodes[i+1].t<=time)i++;
    const a=nodes[i],b=nodes[i+1]||a,dt=b.t-a.t,p=dt>0?clamp((time-a.t)/dt):0;
    const curve=k=>dt>0?(2*p*p*p-3*p*p+1)*a[k]+(p*p*p-2*p*p+p)*dt*a['v'+k]+(-2*p*p*p+3*p*p)*b[k]+(p*p*p-p*p)*dt*b['v'+k]:a[k];
    const factor=({floating:.2,scatter:.38,flow:.55,stanzas:.085})[composition.variant]??1;
    return{x:mix(composition.cx,curve('x'),factor),y:mix(composition.cy,curve('y'),factor),scale:composition.variant==='script'?curve('scale'):.95,angle:composition.angle*.38};
  }
  function camera(lines,time,get,quiet=false,pace=.65,strength=.65,handoff='overlap'){
    const i=indexAt(lines,time),index=Math.max(0,i),current=get(index);
    if(!current)return{x:0,y:0,scale:1,angle:0,index:-1,from:0,to:0,mix:0};
    const still=quiet||strength===0;if(still)return{...lineFocus(current,time,true),index:i,from:index,to:index,mix:0};
    let boundary=index;
    const previous=n=>{let k=n-1;while(k>=0&&lines[k].t===lines[n].t)k--;return k;};
    const following=n=>{let k=n+1;while(k+1<lines.length&&lines[k+1].t===lines[k].t)k++;return k;};
    const window=n=>{
      if(handoff==='cut')return 0;
      const before=previous(n),after=following(n);
      return Math.min(clamp(pace,.2,1.2)*.65,before>=0?(lines[n].t-lines[before].t)*.22:0,after<lines.length?(lines[after].t-lines[n].t)*.22:1);
    };
    const after=following(index);if(after<lines.length&&time>=lines[after].t-window(after))boundary=after;
    const before=previous(boundary),w=window(boundary);
    let pose=lineFocus(current,time),from=index,to=index,p=0;
    if(before>=0&&w>0&&time<=lines[boundary].t+w&&time>=lines[boundary].t-w){
      const a=lineFocus(get(before),time),b=lineFocus(get(boundary),time);p=smooth((time-lines[boundary].t+w)/(2*w));from=before;to=boundary;
      pose={x:mix(a.x,b.x,p),y:mix(a.y,b.y,p),angle:mix(a.angle,b.angle,p),scale:mix(a.scale,b.scale,p)*(1-Math.sin(Math.PI*p)**2*.36)};
      if(handoff==='glide'){
        const direction=E.textDirection(lines[boundary].text)==='rtl'?-1:1;
        pose.x-=direction*Math.sin(Math.PI*p)**2*120*clamp(strength,0,1.3);
      }
    }
    const amp=clamp(strength,0,1.3);pose.angle*=amp;
    pose.x+=Math.sin(time*.71)*9*amp;pose.y+=Math.sin(time*.53)*7*amp;
    return{...pose,index:i,from,to,mix:p};
  }
  function state(g,time,appearance='highlight',quiet=false,timed=false){
    if(g.readable){
      const sync=g.sweep?E.sweepProgress(g.sweep,time):null;
      return {alpha:1,glow:!quiet&&sync>0&&sync<1?Math.sin(sync*Math.PI):0,blur:0,y:0,scale:1,sync};
    }
    if(E.isInk(appearance)){
      const ink=E.inkEnvelope(time-g.start,g.inkDuration??.32,quiet,appearance==='phrase'&&g.groupStart!==undefined?time-g.groupStart:null);
      return {...ink,y:ink.y*2.5,scale:1,sync:null};
    }
    const elapsed=time-(appearance==='fade'?g.lineStart:g.start),alpha=quiet||appearance==='normal'?1:smooth(elapsed/(appearance==='fade'?.65:.24)),glow=quiet?0:smooth(elapsed/.1)*(1-smooth((elapsed-.14)/.66));
    const shining=appearance==='highlight'||appearance==='words';return{alpha,glow:shining?glow:0,blur:quiet?0:(appearance==='mist'?7:appearance==='characters'?4:0)*(1-alpha),y:quiet||appearance!=='rise'?0:(1-alpha)*18,scale:quiet||!shining?1:1+(g.hero?.1:.045)*glow,sync:timed&&g.end!==null?clamp(elapsed/Math.max(.001,g.end-g.start)):null};
  }
  function presence(index,pose){
    const p=pose.from===pose.to?0:pose.mix,from=pose.from,to=pose.to;
    return {active:(index===from?1-p:0)+(index===to?p:0),before:(index<from?1-p:0)+(index<to?p:0),after:(index>from?1-p:0)+(index>to?p:0)};
  }
  function safeShots(pose,get,area,zoom){
    const {x,y,width,height}=area,mix=pose.mix;
    const split=pose.from!==pose.to&&mix>0&&mix<1;
    const gap=split?Math.sin(Math.PI*mix)*14:0;
    const horizontal=width>height*2.8,axis=horizontal?width:height;
    const slots=split?[[pose.from,0,(axis-gap)*(1-mix)],
      [pose.to,(axis-gap)*(1-mix)+gap,(axis-gap)*mix]]:
      [[mix>=1?pose.to:pose.from,0,axis]];
    const angle=-pose.angle*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
    return slots.filter(([, ,size])=>size>=1).map(([index,offset,size])=>{
      const {left,right,top:upper,bottom}=get(index).bounds;
      const w=right-left,hh=bottom-upper;
      const reachX=w*Math.abs(cos)+hh*Math.abs(sin),reachY=w*Math.abs(sin)+hh*Math.abs(cos);
      const slotWidth=horizontal?size:width,slotHeight=horizontal?height:size;
      const fit=Math.min(zoom,slotWidth/reachX,slotHeight/reachY);
      const drift=clamp((get(index).cx-pose.x)*fit,-24,24);
      const slack=Math.max(0,(slotWidth-reachX*fit)/2);
      return {index,x:x+(horizontal?offset:0)+slotWidth/2+clamp(drift,-slack,slack),
        y:y+(horizontal?0:offset)+slotHeight/2,zoom:fit,angle,cos,sin,
        worldX:(left+right)/2,worldY:(upper+bottom)/2,width:reachX*fit,height:reachY*fit};
    });
  }
  // Canvas, stage and live controls are in viewport coordinates. Intersect
  // them once, even if CSS has already made space for the settings panel.
  function readingRect(r,bounds,{sidebar,panel,actions,transport,caption}={}){
    const pad=Math.min(16,Math.min(r.width,bounds.right-bounds.left)*.022,Math.min(r.height,bounds.bottom-bounds.top)*.03);
    const left=clamp(Math.max(r.left,bounds.left,sidebar?.right??-Infinity)-r.left+pad,0,r.width);
    const right=clamp(Math.min(r.right,bounds.right,panel?.left??Infinity)-r.left-pad,left,r.width);
    const top=clamp(Math.max(r.top,bounds.top,actions?.height?actions.bottom:-Infinity)-r.top+pad,0,r.height);
    const bottom=clamp(Math.min(r.bottom,bounds.bottom,caption?.height?caption.top:Infinity,transport?.height?transport.top:Infinity)-r.top-pad,top,r.height);
    return {x:left,y:top,width:right-left,height:bottom-top};
  }
  function constrainCamera(pose,composition,area,zoom){
    // Follow the moving focus until the first or last glyph reaches a margin.
    // Rotation must be applied before computing the available travel.
    const shot=safeShots({...pose,from:composition.index,to:composition.index,mix:0,x:composition.cx},
      ()=>composition,area,zoom*pose.scale)[0];
    if(!shot)return null;
    const dx=shot.worldX-pose.x,dy=shot.worldY-pose.y;
    const slackX=Math.max(0,(area.width-shot.width)*.5),slackY=Math.max(0,(area.height-shot.height)*.5);
    shot.x+=clamp((dx*shot.cos-dy*shot.sin)*shot.zoom,-slackX,slackX);
    shot.y+=clamp((dx*shot.sin+dy*shot.cos)*shot.zoom,-slackY,slackY);
    return shot;
  }
  function readableAppearance(appearance){
    return !!entranceFX?.match(appearance)||['veil','highlight','words','normal'].includes(appearance);
  }
  function previousCue(lines,index){
    let previous=index-1;
    while(previous>=0&&lines[previous].t===lines[index].t)previous--;
    return previous;
  }
  function cueVoices(lines,index){
    return lines[index]?[...E.cuePeers(lines,index,1),index]:[];
  }
  function duetColumns(area){
    const height=area.height-2*Math.min(area.height*.17,48);
    return area.width>=665&&area.width>=height*1.65;
  }
  function cueSlots(voices,area){
    const sideBySide=duetColumns(area);
    const margin=voices.length>1&&!sideBySide?0.085:0.17;
    const room=Math.min(area.height*margin,48);
    const readingArea={...area,y:area.y+room,height:area.height-2*room};
    if(voices.length<2)return voices.map(index=>({index,area:readingArea}));
    const {x,y,width:availableWidth,height:availableHeight}=readingArea;
    const gap=sideBySide?Math.min(32,availableWidth*.034):Math.min(24,availableHeight*.10);
    const width=sideBySide?(availableWidth-gap)/2:availableWidth,height=sideBySide?availableHeight:(availableHeight-gap)/2;
    return voices.map((index,i)=>({index,area:{x:x+(sideBySide?i*(width+gap):0),
      y:y+(sideBySide?0:i*(height+gap)),width,height}}));
  }
  function nextCue(lines,index){
    return indexAt(lines,lines[index].t)+1;
  }
  function authoredTail(lines,index){
    const cue=lines[index];if(!cue)return null;
    const pair=E.vocalOverlaps(lines).pairs.get(index);
    if(pair)return lines[pair.survivor];
    if(lines[index-1]?.t!==cue.t){
      const end=cue.words?.at(-1)?.endTime;
      return Number.isFinite(end)&&end>=cue.t?cue:null;
    }
    const voices=new Map();
    for(let i=index;i>=0&&lines[i].t===cue.t;i--){
      const line=lines[i],text=line.text?.trim();if(!text)continue;
      const end=line.words?.at(-1)?.endTime,known=voices.get(text);
      if(Number.isFinite(end)&&end>=cue.t){
        if(!known||end>known.words.at(-1).endTime)voices.set(text,line);
      }else if(!voices.has(text))voices.set(text,null);
    }
    let tail=null;
    for(const line of voices.values()){
      if(!line)return null;
      if(!tail||line.words.at(-1).endTime>tail.words.at(-1).endTime)tail=line;
    }
    return tail;
  }
  function overlapFrames(lines,index,time,motion,anticipate){
    const {pairs,lanes}=E.vocalOverlaps(lines);
    if(!pairs.size)return null;
    const pair=pairs.get(index),next=nextCue(lines,index),start=lines[next]?.t;
    const upcoming=lines[next]&&pairs.get(nextCue(lines,next)-1);
    // Seeking settles opacity, but the current voice must still be at the
    // position it would occupy just before its partner enters.
    const open=anticipate?smooth((time-(start-.24))/.24):0;
    const shot=(index,split,alpha=1)=>({index,split,lane:lanes.get(index),alpha,y:0,scale:1});
    if(!pair)return upcoming?.peer===index?[shot(index,open)]:null;
    if(time<pair.until){
      const alpha=motion?.82+.18*smooth((time-lines[index].t)/.16):1;
      return [shot(pair.peer,1),shot(index,1,alpha)];
    }
    const age=time-pair.until,fade=.16;
    const close=motion?1-smooth((age-fade)/.28):0;
    const split=upcoming?.peer===pair.survivor?Math.max(open,close):close;
    const kept=shot(pair.survivor,split);
    if(!motion||age>=fade)return [kept];
    const retired=pair.survivor===index?pair.peer:index;
    return [shot(retired,1,1-smooth(age/fade)),kept];
  }
  function focusFrames(lines,time,pace=.65,motion=1,settled=false,handoff='overlap'){
    const index=indexAt(lines,time);
    if(index<0)return [];
    const movement=settled||handoff==='cut'?0:motion;
    const overlap=overlapFrames(lines,index,time,movement,motion&&handoff!=='cut');
    if(overlap)return overlap;
    const voices=cueVoices(lines,index);
    const line=lines[index],age=time-line.t,span=E.cuePacing(line,lines[index+1]).duration;
    if(!movement||span<.24)return voices.map(index=>({index,alpha:1,y:0,scale:1}));
    const previous=previousCue(lines,index);
    const timing=typography.handoffTiming(line.t,line.t+span,lines[previous]?.t??line.t-.75,handoff);
    const enter=Math.min(timing.enter,clamp(pace,.2,1.2)*.32,span*.44);
    if(!enter)return voices.map(index=>({index,alpha:1,y:0,scale:1}));
    const exit=Math.min(timing.exit,enter,.14);
    const direction=timing.axis==='x'&&E.textDirection(line.text)==='rtl'?-1:1;
    const frame=typography.handoffFrame({...timing,enter,exit},age,direction);
    // The letters become readable first. The light can linger after they settle.
    const clarityTime=enter*.54,lightEnd=Math.min(enter+.145,span*.64);
    const light=span>=.55?smooth(age/clarityTime)*(1-smooth((age-clarityTime)/(lightEnd-clarityTime))):0;
    if(!frame&&!light)return voices.map(index=>({index,alpha:1,y:0,scale:1}));
    const travel=movement*(timing.axis==='x'?2.1:1.6);
    const lead=voices.map(index=>({index,alpha:.84+.16*smooth(age/clarityTime),scale:1,light,
      x:(frame?.inX??0)*travel,y:(frame?.inY??0)*travel}));
    if(!frame?.outOpacity||voices.length>1||previous<0||cueVoices(lines,previous).length>1||E.vocalOverlaps(lines).pairs.has(previous)
      ||E.cuePacing(lines[previous],line).duration<.3)return lead;
    const priorEnd=authoredTail(lines,previous)?.words?.at(-1)?.endTime;
    if(Number.isFinite(priorEnd)&&line.t-priorEnd>.55)return lead;
    return [{index:previous,alpha:frame.outOpacity*.54,x:frame.outX*travel,y:frame.outY*travel*1.65,
      scale:1-.035*smooth(age/exit)},...lead];
  }
  function cueWash(lines,time){
    const current=indexAt(lines,time);
    const upcoming=current<0?0:nextCue(lines,current);
    const pairs=E.vocalOverlaps(lines).pairs;
    function washAt(index){
      const line=lines[index];
      if(!line||pairs.has(index))return 0;
      const next=lines[nextCue(lines,index)];
      const span=next?next.t-line.t:.7;
      if(span<.54)return 0;
      const end=authoredTail(lines,previousCue(lines,index))?.words?.at(-1)?.endTime;
      const gap=line.t-end,lead=gap>.35?Math.min(.18,gap*.23):0;
      const age=time-line.t+lead,rise=.17+lead,fall=Math.min(.44,span-.17);
      if(age<0||age>=rise+fall)return 0;
      return age<rise?smooth(age/rise):1-smooth((age-rise)/fall);
    }
    const next=lines[upcoming];
    const voice=pairs.get(current)?.peer??current;
    return Math.max(washAt(voice),next?washAt(indexAt(lines,next.t)):0);
  }
  function createTrails(){
    let previous=null,beat=null;
    return ({time,index,lines,identity,paused,quiet,seeking,detail,energy})=>{
      const last=previous;
      previous={time,index,identity};
      if(!last||last.identity!==identity||seeking||quiet||time<last.time||time-last.time>.22||detail<=0){
        beat=null;return null;
      }
      if(!paused&&last.index>=0&&lines[last.index+1]){
        const from=lines[last.index],next=indexAt(lines,lines[last.index+1].t);
        const line=lines[next],end=authoredTail(lines,last.index)?.words?.at(-1).endTime;
        const credible=Number.isFinite(end)||cueVoices(lines,last.index).length===1;
        if(credible&&line.t>from.t&&E.cuePacing(line,lines[next+1]).duration>.55){
          const gap=line.t-(end??from.t);
          // Only a known vocal gap can give the light a head start.
          const lead=Number.isFinite(end)&&gap>.32?Math.min(.15,gap*.26):0;
          const birth=line.t-lead;
          const crossed=last.time<birth&&time>=birth&&index<=next;
          if(crossed&&(lead||gap>4.2&&energy>.28)&&(!beat||line.t-beat.time>1)){
            beat={time:line.t,birth,index:next,count:Math.round(clamp(detail*1.45+energy,1,3))};
          }
        }
      }
      return beat&&time-beat.time<=.19?beat:null;
    };
  }
  const dustLayers=Object.freeze([
    {count:22,speed:.32,parallax:.24,radius:3.2,alpha:.36,texture:1},
    {count:14,speed:.59,parallax:.52,radius:2.4,alpha:.76,texture:2},
    {count:7,speed:.91,parallax:1,radius:6.4,alpha:.32,texture:0}
  ]);
  function clearance(x,y,rect,falloff=24){
    if(!rect)return 1;
    return smooth(Math.max(rect.x-x,x-rect.x-rect.width,rect.y-y,y-rect.y-rect.height)/falloff);
  }
  function dustFrame({width,height,time,detail,quiet,depth,drift,ink,safe},flow,visit){
    if(!(detail>0))return [0,0,0];
    const point={},counts=[0,0,0],readingAreas=Array.isArray(ink)?ink:ink?[ink]:[];
    const density=clamp(detail*.78)*(quiet?.48:1);
    // Keep the core legible when the backing canvas is downsampled on a large display.
    const scale=clamp(Math.sqrt(width*height/950000),.86,1.75);
    const clock=quiet?0:time,parallax=quiet?0:drift;
    for(const [layer,tier] of dustLayers.entries()){
      const coverage=tier.count*density;
      for(let i=0;i<Math.ceil(coverage);i++){
        const index=i+layer*41;
        flow(index,clock*tier.speed,point);
        // A slow undertow and a faster curling near plane share the media clock.
        const phase=index*2.39996+clock*(.51+tier.speed*1.32);
        const orbit=quiet?0:scale*tier.parallax*(14+depth*18);
        const x=width*point.x+parallax*tier.parallax*depth+orbit*Math.cos(phase);
        const y=height*point.y+(layer-1)*5*depth+orbit*.72*Math.sin(phase*1.27);
        const outside=smooth(Math.min(x,width-x,y,height-y)/28);
        const distance=readingAreas.reduce((weight,rect)=>Math.min(weight,clearance(x,y,rect,35)),1);
        const reading=tier.parallax>.3?distance:.25+.75*distance;
        let opacity=outside*reading*point.twinkle*tier.alpha*clamp(coverage-i)*(quiet?.72:1);
        for(const rect of safe)opacity*=clearance(x,y,rect,22);
        if(opacity<.009)continue;
        counts[layer]++;
        visit(x,y,scale*tier.radius*(.52+point.size*.43),opacity,tier.texture,layer,index);
      }
    }
    return counts;
  }
  function cueAccent(voice,overlap=false){
    // Only the line onset is known for LRC. Never invent a sung word time.
    if(voice.duration<=(voice.timed?.48:1.1)&&!overlap)return null;
    const readable=g=>!g.space&&!g.secondary&&/[\p{L}\p{N}]/u.test(g.text);
    const g=voice.glyphs.find(g=>g.hero&&readable(g))||voice.glyphs.find(readable);
    if(!g)return null;
    return {...g,vertical:voice.vertical,start:voice.timed?g.start:g.lineStart,lineOnly:!voice.timed};
  }
  function createAccents(){
    let previous=null,event=null;
    return ({time,identity,voices,paused,reduced,seeking,detail,energy})=>{
      const last=previous;
      previous={time,identity};
      if(!last||last.identity!==identity||seeking||reduced||time<last.time||time-last.time>.22||detail<=0){
        event=null;return null;
      }
      if(event&&(!voices.some(voice=>voice.index===event.index)||time-event.at>=.54))event=null;
      if(!event&&!paused){
        const hit=voices.find(({accent})=>accent&&last.time<accent.start&&time>=accent.start);
        if(hit){
          const {index,accent}=hit;
          event={index,at:accent.start,lineOnly:!!accent.lineOnly,count:Math.round(clamp(2+detail*4+energy*2,2,accent.lineOnly?4:8))};
        }
      }
      return event;
    };
  }
  // Sample ink, including counters inside letters. Coordinates stay in ems so
  // resizes, camera travel and duets all use the live glyph transform.
  function outlinePoints(rgba,w,h,em){
    const edges=[];
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const a=(y*w+x)*4+3;
      if(rgba[a]<100)continue;
      const dx=rgba[a-4]-rgba[a+4],dy=rgba[a-4*w]-rgba[a+4*w];
      if(Math.abs(dx)+Math.abs(dy)<96)continue;
      edges.push({x:(x+.5-w/2)/em,y:(y+.5-h/2)/em,angle:Math.atan2(dy,dx)});
    }
    if(edges.length<=192)return edges;
    return Array.from({length:192},(_,i)=>edges[Math.floor(i*edges.length/192)]);
  }
  function inkFlight(points,age,span,seed,count,rtl,sweepWidth,visit,options={}){
    if(!points.length||age<0||age>span+.72)return 0;
    const {sweep,after=-Infinity,budget=count}=options;
    let drawn=0;
    for(let j=0;j<count&&drawn<budget;j++){
      const id=seed+j*13.53,edge=points[Math.floor(hash(id+5)*points.length)];
      const u=sweepWidth?clamp(.5+(rtl?-1:1)*edge.x/sweepWidth):hash(id+1);
      const gather=j%4===3;
      const birth=sweep?.parts?E.sweepTimeForProgress(sweep,u)-sweep.startTime:u*span;
      const life=gather?.31:.47+hash(id+2)*.24;
      if(birth-(gather?life:0)<after)continue;
      const k=(age-birth)/life;
      if(gather?(k<=-1||k>=0):(k<=0||k>=1))continue;
      const angle=edge.angle+(hash(id+3)-.5)*1.16;
      const reach=.33+hash(id+4)*.88;
      const progress=Math.abs(k),turn=(rtl?-1:1)*(gather?-1:1);
      const drift=progress*(2-progress)*reach,arc=progress*(1-progress)*1.37;
      const x=edge.x+Math.cos(angle)*drift+arc*turn;
      const y=edge.y+Math.sin(angle)*drift*.75-progress*progress*.58;
      const alpha=smooth(progress/.07)*(1-smooth((progress-.38)/.62))*smooth(age/.095);
      const tail=clamp(progress+(gather?.13:-.115));
      const tx=edge.x+Math.cos(angle)*tail*(2-tail)*reach+tail*(1-tail)*1.37*turn;
      const ty=edge.y+Math.sin(angle)*tail*(2-tail)*reach*.75-tail*tail*.58;
      visit(x,y,alpha,.76+hash(id+7)*1.38,j,tx,ty);
      drawn++;
    }
    return drawn;
  }
  function inkTiming(g,c){
    const start=c.timed||!g.readable?g.start:g.lineStart;
    const span=c.timed?Math.max(.001,(g.end??start+.4)-start):clamp(c.duration*.56,.28,1.64);
    const width=c.timed?focusOptics.halfWidth(g)*2/g.size:0;
    return {start,span,width};
  }
  const api={readingRect,constrainCamera,outlinePoints,inkFlight,inkTiming,compose,lineFocus,camera,state,indexAt,presence,phraseParticles,safeShots,focusFrames,cueVoices,cueSlots,authoredTail,cueWash,createTrails,createAccents,cueAccent,dustFrame};
  if(typeof module!=='undefined'){module.exports=api;return;}
  function createRenderer({requestDraw,preview=false}){
    let canvas,ctx,stage,caption,transport,actions,measureCtx,bridge,bridgeFade,backing,backingKey='',active=false,fade=null,dirty=true,observer,painted=0,lastPaint=-Infinity,lastKey='',costMs=0,stats={},cacheLight=null;
    let bridgeDeadline=0,fadeDeadline=0;
    let lastTrack=null,hadLyrics=false,lastSeek=null,lockedCue='',ambientPoseX=0;
    let inkAfter=Infinity,inkClock=null,inkKey='';
    let sampleTrails=createTrails(),sampleAccents=createAccents(),burstAfter=Infinity;
    let lampTextures=null,lampKey='';
    let viewport=null,layoutReads=0,textureBytes=0,rasterizedTotal=0,rasterizedFrame=0,baseBuilds=0,bridgeCopies=0,warmPending=false,presentationKey='';
    const editorialFont="Georgia,'Songti SC','SimSun',serif";
    let lyricTypeface=editorialFont, loadedTypeface='';
    function fontCss(variant,size){
      const weight=variant==='stanzas'?400:variant==='floating'||variant==='scatter'?600:750;
      return weight+' '+size+'px '+lyricTypeface;
    }
    const maxTextureBytes=preview?3072000:24576000;
    const optics=focusOptics.createPainter();
    const layouts=new Map(),sprites=new Map(),measurements=new Map();
    function measureInk(text,size,variant){
      let metric=measurements.get(text);
      if(!metric){
        measureCtx??=document.createElement('canvas').getContext('2d');
        measureCtx.font=fontCss(variant,96);measureCtx.textBaseline='middle';measureCtx.textAlign='center';
        measureCtx.direction=E.textDirection(text);
        const m=measureCtx.measureText(text);
        metric={x:Math.max(m.width*.48,Math.abs(m.actualBoundingBoxLeft||0),Math.abs(m.actualBoundingBoxRight||0)),
          y:Math.max(32,Math.abs(m.actualBoundingBoxAscent||0),Math.abs(m.actualBoundingBoxDescent||0)),advance:m.width};
        measurements.set(text,metric);
        if(measurements.size>640)measurements.delete(measurements.keys().next().value);
      }
      return{x:metric.x*size/96,y:metric.y*size/96,advance:metric.advance*size/96};
    }
    function measureViewport(){
      const r=canvas.getBoundingClientRect();
      const local=preview||root.StageView;
      const hidden=!local&&document.body.classList.contains('focus-hide');
      const usable=!local&&stage.querySelector('#stageInkBounds')?.getBoundingClientRect();
      const bounds=usable?.width&&usable.height?usable:stage.getBoundingClientRect();
      const onscreen=node=>{
        if(!node||node.hidden)return null;
        const box=node.getBoundingClientRect();
        if(!box.width||!box.height||box.bottom<=r.top||box.top>=r.bottom||box.right<=r.left||box.left>=r.right)return null;
        const style=getComputedStyle(node);
        return style.visibility==='hidden'||style.display==='none'?null:box;
      };
      const panel=!local&&onscreen(document.querySelector('#effectPanel.open[data-settings-layout="side"]'));
      const sidebar=!local&&!hidden&&onscreen(document.querySelector('.sidebar'));
      const captionBox=onscreen(caption),actionBox=hidden?null:onscreen(actions),transportBox=hidden?null:onscreen(transport);
      const area=readingRect(r,bounds,{panel:panel||null,sidebar:sidebar||null,actions:actionBox,transport:transportBox,caption:captionBox});
      const safe=[captionBox,actionBox,transportBox].filter(box=>box?.width>1&&box.height>1)
        .map(box=>({x:box.left-r.left-5,y:box.top-r.top-4,width:box.width+10,height:box.height+8}));
      layoutReads++;
      return{width:r.width,height:r.height,area,safe};
    }
    let modeObserver;
    function refreshArea(){
      viewport=null;dirty=true;
      if(active)requestDraw();
    }
    function mount(container){
      if(canvas)return;
      stage=preview?container:container.querySelector('#performanceStage');
      caption=stage.querySelector(preview?'.pv-rehearsal-caption':'#pvStageCaption');
      transport=preview?null:container.querySelector('.transport');
      actions=preview?null:stage.querySelector('.performance-footer');
      canvas=document.createElement('canvas');bridge=document.createElement('canvas');
      for(const [node,id] of [[canvas,'Field'],[bridge,'Bridge']]){
        if(preview)node.className='pv-rehearsal-'+id.toLowerCase();else node.id='pvStage'+id;
        node.hidden=true;node.setAttribute('aria-hidden','true');
      }
      container.prepend(canvas,bridge);ctx=canvas.getContext('2d',{alpha:false});
      backing=document.createElement('canvas');
      observer=new ResizeObserver(refreshArea);
      for(const node of [canvas,stage,caption,transport,actions])if(node)observer.observe(node);
      if(!preview&&!root.StageView){
        for(const node of document.querySelectorAll('.sidebar,#effectPanel,#stageInkBounds'))observer.observe(node);
        modeObserver=new MutationObserver(changes=>{
          if(!active)return;
          const toggles=['focus-hide','panel-open','lite','sidebar-folded'];
          if(changes.some(record=>record.attributeName!=='class'||toggles.some(name=>document.body.classList.contains(name)!==(record.oldValue||'').split(/\s+/).includes(name))))refreshArea();
        });
        modeObserver.observe(document.body,{attributes:true,attributeFilter:['class','data-tune-side','data-tune-dock','data-tune-float','data-stage-mixer'],attributeOldValue:true});
        root.addEventListener('ripple-settings-layout',refreshArea);
        root.addEventListener('resize',refreshArea);
      }
    }
    function suspend(){clearBridge();settleFade();clearCueEffects();}
    function destroy(){
      if(!canvas)return;
      observer.disconnect();modeObserver?.disconnect();modeObserver=null;
      root.removeEventListener('ripple-settings-layout',refreshArea);
      root.removeEventListener('resize',refreshArea);sync(false,true);
      canvas.width=canvas.height=bridge.width=bridge.height=1;
      canvas.remove();bridge.remove();
      canvas=bridge=backing=ctx=measureCtx=stage=caption=transport=actions=observer=null;
    }
    function clearBridge(){
      clearTimeout(bridgeDeadline);bridgeDeadline=0;
      bridgeFade?.cancel();bridgeFade=null;
      if(bridge&&!bridge.hidden){bridge.hidden=true;bridge.width=bridge.height=1;}
    }
    function settleFade(){
      clearTimeout(fadeDeadline);fadeDeadline=0;
      fade?.cancel();fade=null;
      if(canvas)canvas.hidden=!active;
    }
    function clearCueEffects(){inkClock=null;inkAfter=Infinity;sampleTrails=createTrails();sampleAccents=createAccents();burstAfter=Infinity;}
    function captureBridge(reduced){
      if(reduced||!canvas.width||!stats.key)return clearBridge();
      let image=canvas;
      if(bridgeFade&&!bridge.hidden){
        image=document.createElement('canvas');image.width=canvas.width;image.height=canvas.height;
        const composite=image.getContext('2d');composite.drawImage(canvas,0,0);
        composite.globalAlpha=Number(getComputedStyle(bridge).opacity);
        composite.drawImage(bridge,0,0,image.width,image.height);
      }
      clearBridge();bridge.width=image.width;bridge.height=image.height;
      bridge.getContext('2d').drawImage(image,0,0);bridge.hidden=false;bridgeCopies++;
      if(image!==canvas)image.width=image.height=1;
      const duration=root.UiMotion?.timing('lyric')??230;
      const animation=bridge.animate([{opacity:.64},{opacity:0}],{duration,easing:'cubic-bezier(.22,1,.36,1)'});
      bridgeFade=animation;
      const finish=()=>{if(bridgeFade===animation)clearBridge();};
      bridgeDeadline=setTimeout(finish,duration+100);
      animation.finished.then(finish,finish);
    }
    function release(entry){for(const c of [...Object.values(entry.images),...entry.soft.values()])c.width=c.height=1;textureBytes-=entry.bytes;}
    function clearSprites(){outlines.clear();stencil=null;for(const entry of sprites.values())release(entry);sprites.clear();textureBytes=0;}
    function trim(){while(textureBytes>maxTextureBytes||sprites.size>80){const key=sprites.keys().next().value;release(sprites.get(key));sprites.delete(key);}}
    function sync(on,reduced=false){
      on=!!on;
      if(on===active){if(reduced&&fade)settleFade();if(reduced&&bridgeFade)clearBridge();return;}
      active=on;if(!canvas)return;
      viewport=null;
      const opacity=canvas.hidden?0:Number(getComputedStyle(canvas).opacity);
      settleFade();canvas.style.opacity=on?'1':'0';
      if(!reduced){
        canvas.hidden=false;
        const duration=root.UiMotion?.timing('mode')??360;
        const animation=canvas.animate([{opacity},{opacity:on?1:0}],{duration,easing:'cubic-bezier(.22,1,.36,1)'});
        fade=animation;
        const finish=()=>{if(fade===animation)settleFade();};
        fadeDeadline=setTimeout(finish,duration+100);
        animation.finished.then(finish,finish);
      }
      dirty=true;lastPaint=-Infinity;warmPending=on;
      if(!on){dropProof();layouts.clear();measurements.clear();clearSprites();releaseLamps();clearBridge();clearCueEffects();backing.width=backing.height=1;backingKey='';lastKey='';presentationKey='';lastTrack=null;hadLyrics=false;lastSeek=null;lockedCue='';ambientPoseX=0;stats={};}
    }
    function sprite(text,light,variant,create=true){
      const found=sprites.get(text);if(found){sprites.delete(text);sprites.set(text,found);return found;}
      if(!create||rasterizedFrame>=2)return null;rasterizedFrame++;rasterizedTotal++;
      const result={images:{},soft:new Map(),bytes:3*160*160*4};
      for(const kind of ['body','hero','outline']){
        const c=document.createElement('canvas');c.width=c.height=160;const x=c.getContext('2d');x.font=fontCss(variant,96);x.textAlign='center';x.textBaseline='middle';
        const gold=light?'#8a6818':'#f2d35b',white=light?'#262a28':'#f5effa',classic=variant==='script',accent=variant==='flow'?(hash(text.codePointAt(0))>.48?'#f7dc57':'#dab0df'):gold;
        if(kind==='outline'){x.strokeStyle=gold;x.lineWidth=.7;x.strokeText(text,80,82);}
        else{
          if(kind==='hero'&&!light&&classic){x.globalAlpha=.48;x.fillStyle='#6acbcc';x.fillText(text,77,83);x.fillStyle='#dc779d';x.fillText(text,83,81);x.globalAlpha=1;}
          x.fillStyle=classic?(kind==='body'?gold:white):(kind==='hero'?(light?'#8a6818':accent):white);x.shadowColor=classic?(kind==='body'?gold:light?'#8a683950':'#f0c9ff'):(light?'#8a683950':accent);x.shadowBlur=variant==='stanzas'?2:kind==='hero'?(light?5:12):6;x.fillText(text,80,82);
        }
        result.images[kind]=c;
      }
      sprites.set(text,result);textureBytes+=result.bytes;trim();return result;
    }
    function paintTexture(entry,kind,box,blur){
      const source=entry.images[kind];if(blur<.02){ctx.drawImage(source,-box/2,-box/2,box,box);return;}
      const levels=[0,2,4,7],value=clamp(blur*96/(box*96/160),0,7);let i=0;while(i<2&&levels[i+1]<value)i++;
      const a=levels[i],b=levels[i+1],p=(value-a)/(b-a),opacity=ctx.globalAlpha;
      for(const [level,weight]of [[a,1-p],[b,p]]){
        if(weight<.01)continue;let image=source;
        if(level){const key=kind+'|'+level;if(!entry.soft.has(key)&&rasterizedFrame<2){
          rasterizedFrame++;rasterizedTotal++;const c=document.createElement('canvas');c.width=c.height=160;const x=c.getContext('2d');x.filter='blur('+level+'px)';x.drawImage(source,0,0);entry.soft.set(key,c);entry.bytes+=160*160*4;textureBytes+=160*160*4;trim();
        }image=entry.soft.get(key);}
        ctx.globalAlpha=opacity*weight;
        if(image)ctx.drawImage(image,-box/2,-box/2,box,box);
        else {warmPending=true;ctx.globalAlpha/=9;for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)ctx.drawImage(source,-box/2+x*blur*.6,-box/2+y*blur*.6,box,box);}
      }
      ctx.globalAlpha=opacity;
    }
    function releaseLamps(){
      optics.release();
      for(const texture of lampTextures??[])texture.width=texture.height=1;
      lampTextures=null;lampKey='';
    }
    function lamps(tone,hue,light){
      const key=[tone,hue,light].join('|');
      if(key===lampKey)return lampTextures;
      lampTextures??=Array.from({length:5},()=>document.createElement('canvas'));
      const colors=[[tone+hue,62,light?57:52],[212+hue,43,light?54:42],[tone+hue+7,58,light?36:76]];
      for(const [i,texture] of lampTextures.entries()){
        const dust=i>=2,size=dust?32:128,r=size/2;
        texture.width=texture.height=size;
        const paint=texture.getContext('2d');
        const radial=paint.createRadialGradient(r,r,0,r,r,r);
        const [h,s,l]=colors[dust?i-2:i];
        const brightness=dust?(light?30:87):l;
        const stops=dust?[[0,1],[.25,.9],[.45,.52],[.72,.13],[1,0]]:[[0,1],[.22,.75],[.51,.27],[.77,.042],[1,0]];
        for(const [stop,alpha] of stops){
          radial.addColorStop(stop,`hsla(${h},${s}%,${brightness}%,${alpha})`);
        }
        paint.fillStyle=radial;paint.fillRect(0,0,size,size);
      }
      lampKey=key;
      return lampTextures;
    }
    function wash(texture,x,y,width,height,angle,opacity){
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=opacity;
      ctx.drawImage(texture,-width*.5,-height*.5,width,height);ctx.restore();
    }
    function backdrop(w,h,p,tuning,area,ink,safe){
      const {light,variant,time}=p,{motion,glow,detail,hue,depth,energy,level,lamp,lampRest,arrival}=tuning;
      const key=[canvas.width,canvas.height,light].join('|');
      if(key!==backingKey){
        backing.width=canvas.width;backing.height=canvas.height;
        const x=backing.getContext('2d'),sx=backing.width/w,sy=backing.height/h;
        x.setTransform(sx,0,0,sy,0,0);
        const ground=x.createLinearGradient(0,0,w*.46,h);
        ground.addColorStop(0,light?'#faf6ee':'#111719');ground.addColorStop(1,light?'#e9e4d9':'#0b0e12');
        x.fillStyle=ground;x.fillRect(0,0,w,h);
        backingKey=key;baseBuilds++;
      }
      ctx.drawImage(backing,0,0,w,h);
      const clock=p.reduced?0:time*(p.movement??1),tone=variant==='flow'?218:variant==='floating'?29:39;
      const textures=lamps(tone,hue,light),drift=clamp(ambientPoseX*.005,-16,16)*motion;
      // Change the key light's source and near/far separation on a
      // sustained lift. The foreground lyric remains inside its measured slot.
      const rise=p.reduced?0:(p.arrangement||0)*(1-lampRest),answer=p.reduced?0:(p.encore||0)*(1-lampRest);
      const keyX=w*(.77+Math.sin(clock*.17)*.032*depth-.12*rise-.31*answer)-drift;
      const keyY=h*(.22+Math.cos(clock*.13)*.036*depth+.09*rise);
      const breath=1-lampRest*.28;
      const keyAlpha=clamp(lamp*breath*clamp(.08+glow*(.23+energy*.11)*level,0,light?.29:.49),0,light?.39:.64);
      // Wash, return light and smaller reflected light fall off independently.
      // The gradients already contain the feather, even on the smallest window.
      wash(textures[1],w*(.32+answer*.23),h*(.70+.07*rise),w*1.26,h*.97,.22+.24*answer,lamp*((light?.11:.22)+depth*.08));
      wash(textures[0],keyX,keyY,w*.94,h*.99,-.41,keyAlpha);
      wash(textures[0],area.x+area.width*.57,area.y+area.height*.56,w*.88,h*.45,-.28,keyAlpha*(.25+depth*.3));
      wash(textures[1],w*.73,h*.91,w*.76,h*.42,-.08,keyAlpha*.42);
      if(arrival>0&&lamp>0&&glow>0){
        const alpha=arrival*glow*Math.min(1,lamp)*Math.min(1,level)*(light?.15:.23);
        wash(textures[0],area.x+area.width*.64-drift,area.y+area.height*.50,w*.78,h*.62,-.3,alpha);
      }
      ctx.save();
      const response=p.reduced?0:energy;
      const layers=dustFrame({width:w,height:h,time:clock,detail,quiet:p.reduced,depth,drift,ink,safe},root.ResonanceField.flow,
        (x,y,radius,opacity,tier,layer,index)=>{
          const texture=textures[tier+2];
          const alpha=clamp(opacity*(1+response*.22+arrival*.36));
          radius*=1+(layer===1?.25:.08)*(arrival+response);
          // Distant haze, sharp middle plane, defocused foreground. Only the
          // soft skirt responds to glow, so the point survives at zero glow.
          if(layer===1&&glow>0){
            const r=radius*(2.4+response*.55);
            ctx.globalAlpha=alpha*.32*glow;
            ctx.drawImage(texture,x-r,y-r,r*2,r*2);
          }
          ctx.globalAlpha=alpha;
          ctx.drawImage(texture,x-radius,y-radius,radius*2,radius*2);
          if(layer===1&&!p.reduced&&index%3===0){
            const angle=index*2.39996+clock*(.51+.59*1.32);
            const length=radius*(2.6+arrival*3+response*2);
            ctx.globalAlpha=alpha*.56;ctx.strokeStyle=light?'#945d28':'#ebd2a0';
            ctx.lineWidth=.96;ctx.beginPath();ctx.moveTo(x,y);
            ctx.lineTo(x+length*Math.sin(angle),y-length*.91*Math.cos(angle*1.27));ctx.stroke();
          }
          if(layer===1&&index%4===1&&radius>1.9&&!p.reduced){
            ctx.globalAlpha=alpha*.64;
            ctx.drawImage(texture,x-radius*2.1,y-.85,radius*4.2,1.7);
            ctx.drawImage(texture,x-.8,y-radius*1.55,1.6,radius*3.1);
          }
        });
      ctx.restore();
      return {dust:layers.reduce((count,layer)=>count+layer,0),layers,keyAlpha};
    }
    function paintTrails(event,time,area,ink,light,hue,glow){
      if(!event||!area.width||!area.height)return 0;
      const age=clamp((time-event.birth)/(event.time+.19-event.birth));
      const opacity=smooth(age*7)*(1-smooth((time-event.time+.025)/.175));
      if(opacity<=0)return 0;
      let visible=0;
      for(let i=0;i<event.count;i++){
        const seed=event.index*31+i*7,side=i%2?-1:1;
        const X=u=>area.x+area.width*(.5+side*(.39-.23*u));
        const Y=u=>area.y+area.height*(.76+(hash(seed)-.5)*.15-.19*u-.13*Math.sin(Math.PI*u));
        let painted=false;
        for(let k=9;k>=0;k--){
          const a=Math.max(0,age-k*.035),b=Math.max(0,a-.038);
          if(a===b)continue;
          const x=X(a),y=Y(a),tail=1-k/10;
          const alpha=opacity*tail**1.75*clearance(x,y,ink,23);
          if(alpha<.008)continue;
          ctx.beginPath();ctx.moveTo(X(b),Y(b));ctx.lineTo(x,y);
          ctx.lineWidth=1.2+tail*2.8;
          ctx.strokeStyle='hsla('+(42+hue)+',66%,'+(light?37:64)+'%,'+(alpha*.22*glow)+')';ctx.stroke();
          ctx.lineWidth=.45+tail*.86;
          ctx.strokeStyle='hsla('+(42+hue)+',77%,'+(light?31:81)+'%,'+(alpha*.79)+')';ctx.stroke();
          painted=true;
        }
        const x=X(age),y=Y(age),head=opacity*clearance(x,y,ink,23);
        if(head>.015){
          wash(lampTextures[2],x,y,13,10,0,head*.86*glow);
          ctx.fillStyle='hsla('+(43+hue)+',73%,'+(light?32:85)+'%,'+(head*.9)+')';
          ctx.beginPath();ctx.arc(x,y,1.2+i*.13,0,Math.PI*2);ctx.fill();
          painted=true;
        }
        if(painted)visible++;
      }
      return visible;
    }
    function paintAccents(event,shot,anchor,time,protectedRects,area,glow,light,weight){
      if(!event||!shot||!anchor||area.width<32||area.height<32)return 0;
      const dx=anchor.x-shot.worldX,dy=anchor.y-shot.worldY;
      const sideways=anchor.vertical&&shot.width>0&&shot.width<area.width*.8;
      const originX=sideways?shot.x+shot.width/2+6:shot.x+(dx*shot.cos-dy*shot.sin)*shot.zoom;
      const center=shot.y+(dx*shot.sin+dy*shot.cos)*shot.zoom;
      const extent=shot.height?shot.height/2:(anchor.ry??anchor.size*.54)*shot.zoom;
      const bottom=(shot.height?shot.y:center)+extent,top=bottom-extent*2;
      // Use free space above the voice when the lower caption rail is close.
      const up=area.y+area.height-bottom<36&&top-area.y>area.y+area.height-bottom;
      const originY=sideways?center:up?top-6:bottom+6,dir=up?-1:1;
      const age=time-event.at,scale=clamp(area.width/860,.72,1.55);
      const side=anchor.rtl?-1:1;
      const strength=weight*(event.lineOnly?.78:1);
      let visible=0;
      ctx.save();
      for(let i=0;i<event.count;i++){
        const seed=event.index*31.7+i*17,life=.39+hash(seed+9)*.09;
        const p=(age-hash(seed+7)*.055)/life;
        if(p<=0||p>=1)continue;
        const travel=1-(1-p)**2.2;
        const along=side*(i%3===2?-1:1)*(21+hash(seed+4)*61)*scale;
        const vx=sideways?(10+hash(seed+5)*36)*scale:along;
        const vy=sideways?along:dir*(8+hash(seed+3)*28)*scale;
        const arc=dir*(8+hash(seed+1)*29)*scale;
        const x=originX+vx*travel,y=originY+vy*travel+arc*p*(1-p);
        const edge=smooth(Math.min(x-area.x,area.x+area.width-x,y-area.y,area.y+area.height-y)/14);
        const clarity=protectedRects.reduce((alpha,rect)=>alpha*clearance(x,y,rect,12),1);
        const opacity=smooth(p*8)*(1-smooth((p-.24)/.76))*(.76+hash(seed+6)*.23)*edge*strength*clarity;
        if(opacity<.012)continue;
        const r=scale*(i===0?5.1:2.4+hash(seed+2)*1.6)*(1-.32*p);
        const texture=lampTextures[i%3===2?3:2];
        const halo=r*3.1;
        ctx.globalAlpha=opacity*glow*.65;
        ctx.drawImage(texture,x-halo,y-halo,halo*2,halo*2);
        if(i%3===0){
          // Sample a short earlier piece of the same arc, independent of frame rate.
          const q=Math.max(0,p-.11),prev=1-(1-q)**2.2;
          ctx.globalAlpha=opacity*.56;ctx.lineWidth=scale*1.15;
          ctx.strokeStyle=light?'#946129':'#ffe2ac';
          ctx.beginPath();ctx.moveTo(originX+vx*prev,originY+vy*prev+arc*q*(1-q));ctx.lineTo(x,y);ctx.stroke();
        }
        ctx.globalAlpha=opacity;
        ctx.drawImage(texture,x-r,y-r,2*r,2*r);
        if(i===0){
          ctx.drawImage(texture,x-2.6*r,y-1,5.2*r,2);
          ctx.drawImage(texture,x-1,y-1.9*r,2,3.8*r);
        }
        visible++;
      }
      ctx.restore();
      return visible;
    }
    // Only the tiny CPU mask is read back. Keep at most two new masks per
    // frame and one bounded cache per stage, never read the PV framebuffer.
    const outlines=new Map();
    let stencil,maskReads=0;
    function contour(g,variant){
      const key=(g.rtl?'r':'l')+g.text;
      if(outlines.has(key))return outlines.get(key);
      if(maskReads>=2)return [];
      maskReads++;
      if(!stencil){
        const surface=document.createElement('canvas');
        surface.width=384;surface.height=80;
        stencil=surface.getContext('2d',{willReadFrequently:true});
      }
      const brush=stencil;
      brush.font=fontCss(variant,48);
      const em=Math.min(48,48*372/Math.max(1,brush.measureText(g.text).width));
      const w=Math.min(384,Math.ceil(brush.measureText(g.text).width*em/48+12));
      brush.clearRect(0,0,w,80);
      brush.font=fontCss(variant,em);brush.textAlign='center';brush.textBaseline='middle';
      brush.direction=g.rtl?'rtl':'ltr';brush.fillText(g.text,w/2,40);
      const points=outlinePoints(brush.getImageData(0,0,w,80).data,w,80,em);
      if(outlines.size>=64)outlines.delete(outlines.keys().next().value);
      outlines.set(key,points);
      return points;
    }
    function paintInk(g,c,shot,size,opacity,p,tuning,variant,budget){
      if(budget<=0||g.secondary||(!c.timed&&!g.hero)||!/[\p{L}\p{N}]/u.test(g.text))return 0;
      const {start,span,width}=inkTiming(g,c);
      const age=p.time-start;
      if((!g.sweep&&start<inkAfter)||start+span<inkAfter||age<0||age>span+.72)return 0;
      const points=contour(g,variant);
      const seed=c.index*91.1+g.pos*.87;
      // Longer vowels need more candidate points, not more simultaneous dots.
      // A fixed prefix keeps the same trajectories when another voice joins.
      const density=c.timed?Math.max(g.hero?88:30,Math.min(240,span*70)):96;
      const count=Math.min(320,Math.ceil(density*tuning.detail));
      const unit=1/shot.zoom;
      const scale=clamp(size*shot.zoom/65,preview?.50:.88,1.52);
      const strength=opacity*clamp(.91+tuning.energy*.22);
      ctx.save();ctx.lineCap='round';ctx.shadowBlur=0;ctx.shadowColor='transparent';
      const matrix=ctx.getTransform(),area=viewport.area;
      ctx.setTransform(ctx.canvas.width/viewport.width,0,0,ctx.canvas.height/viewport.height,0,0);
      ctx.beginPath();ctx.rect(area.x,area.y,area.width,area.height);ctx.clip();
      ctx.setTransform(matrix);
      const drawn=inkFlight(points,age,span,seed,count,g.rtl,width,(x,y,alpha,r,j,tx,ty)=>{
        x*=size;y*=size;
        const radius=r*scale*unit,core=j%4===0;
        ctx.globalAlpha=alpha*strength;
        ctx.fillStyle=j%7===0?(p.light?'#36737a':'#b6e6ee'):(p.light?'#96601d':'#ffdc99');
        ctx.beginPath();ctx.arc(x,y,radius*(core?1:.71),0,Math.PI*2);ctx.fill();
        if(!core)return;
        ctx.globalAlpha=alpha*strength*.66;
        ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=unit;
        ctx.beginPath();ctx.moveTo(x,y);
        ctx.quadraticCurveTo((x+tx*size)*.5+unit,(y+ty*size)*.5,tx*size,ty*size);ctx.stroke();
        if(j%12===0){
          const ray=radius*2.9;
          ctx.globalAlpha=alpha*strength*.86;
          ctx.beginPath();ctx.moveTo(x-ray,y);ctx.lineTo(x+ray,y);
          ctx.moveTo(x,y-ray*.77);ctx.lineTo(x,y+ray*.77);ctx.stroke();
        }
        const halo=radius*(2.5+3*tuning.glow);
        ctx.globalAlpha=alpha*strength*.52*tuning.glow;
        ctx.drawImage(lampTextures[2],x-halo,y-halo,halo*2,halo*2);
      },{sweep:g.sweep,after:inkAfter>start?inkAfter-start:-Infinity,budget});
      ctx.restore();
      return drawn;
    }
    function paintReadableGlyph(g,f,p,variant,brightness){
      const base=p.light?'#62584e':'#c2b8a8';
      const hot=p.light?(g.hero?'#725022':'#302b29'):(g.hero?'#f0cc8f':'#f7efe2');
      ctx.font=fontCss(variant,g.size);ctx.direction=g.rtl?'rtl':'ltr';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillStyle=f.sync===0?base:hot;
      if(f.sync>0&&f.sync<1){
        const half=focusOptics.halfWidth(g),edge=g.rtl?-half:half;
        const sweep=ctx.createLinearGradient(-edge,0,edge,0);
        sweep.addColorStop(clamp(f.sync-.074),hot);
        sweep.addColorStop(clamp(f.sync-.022),p.light?hot:g.hero?'#ffe6b7':'#fff5e7');
        sweep.addColorStop(clamp(f.sync+.036),base);
        ctx.fillStyle=sweep;
      }
      if(f.glow>.01&&brightness>.01&&!p.light){
        ctx.shadowBlur=9+brightness*8;
        ctx.shadowColor='hsla(39,71%,65%,'+(f.glow*brightness*.38)+')';
      }
      ctx.fillText(g.text,0,0);
    }
    // A single time source and layout serve both surfaces. Under a full
    // editor leave room light on the player, and paint type only on a small
    // proof. Restore the main target even on a font or canvas error.
    let proof=null;
    function dropProof(){
      if(proof){proof.width=proof.height=1;proof=null}
    }
    function render(p){
      if(!active||!ctx)return;
      const main=ctx;
      try{renderFrame(p)}finally{ctx=main}
    }
    function renderFrame(p){
      if(p.hidden){clearBridge();return;}
      const began=performance.now();viewport??=measureViewport();
      const {width:w,height:h,area,safe}=viewport;if(w<1||h<1)return;
      const dust=p.lyricDust,autoDust=!dust||dust.kind==='auto';
      const time=p.time,quiet=p.reduced,fixedCamera=quiet||p.strength===0,fit=p.fitLyrics!==false;
      const handoff=p.handoff||'overlap';
      const ambientTime=p.ambientTime??time;
      const rest=quiet?Number(['prelude','interlude','outro','instrumental'].includes(p.section)):clamp(p.rest||0);
      const textStrength=1-(quiet?.32:.68)*rest;
      const variant=['script','floating','scatter','flow','stanzas'].includes(p.variant)?p.variant:'script';
      const entrance=entranceFX?.match(p.appearance,variant);
      const ratio=Math.max(.24,Math.min(w/1600,h/900)),fitWidth=Math.max(1,Math.round(area.width/ratio)),fitHeight=Math.max(1,Math.round(area.height/ratio));
      const track=[p.track,p.generation].join('|');
      const identity=[track,p.revision,variant,p.appearance,fit,fitWidth,fitHeight,duetColumns(area)].join('|');
      const font=p.fontFamily||editorialFont;
      const fontIdentity=font+'|'+LyricPresentation.fontVersion(font);
      if(fontIdentity!==loadedTypeface){
        loadedTypeface=fontIdentity;
        lyricTypeface=font;clearSprites();measurements.clear();layouts.clear();dirty=true;
      }
      if(identity!==lastKey){layouts.clear();lastKey=identity;dirty=true;burstAfter=time;}
      // Continuous controls must show their new frame immediately.
      // The main sheet already has its own lyric preview. Transition the
      // main PV surface to bare room light while keeping the clock, side
      // view, stage preview and any external projection independent.
      const roomOnly=!preview&&!root.StageView&&!!p.behindEditor;
      const showProof=roomOnly&&!!document.getElementById('effectPanel')?.hasAttribute('data-settings-preview');
      if(!showProof)dropProof();
      const presentation=[variant,p.light,p.appearance,fit,roomOnly].join('|');
      const changingTrack=lastTrack!==null&&lastTrack!==track;
      if(quiet||p.seeking&&!changingTrack||stats.key&&p.light!==stats.light)clearBridge();
      else if(changingTrack&&hadLyrics||presentationKey&&presentation!==presentationKey)captureBridge(false);
      lastTrack=track;hadLyrics=p.lines.length>0;
      if(presentation!==presentationKey){presentationKey=presentation;dirty=true;}
      if(cacheLight!==p.light+'|'+variant){clearSprites();measurements.clear();cacheLight=p.light+'|'+variant;dirty=true;}
      const cueIndex=indexAt(p.lines,time);
      const voices=E.vocalIndices(p.lines,cueIndex,time),primary=voices.at(-1)??cueIndex;
      const cueKey=cueIndex+':'+voices.join(',');
      if(p.seeking||lastSeek!==p.seek){
        lockedCue=cueKey;burstAfter=time;
        lastSeek=p.seek;
      }else if(lockedCue!==cueKey)lockedCue='';
      const sweepLive=cueIndex>=0&&readableAppearance(p.appearance)&&p.appearance!=='normal'
        &&voices.some(i=>E.sweepPlan(p.lines[i],p.lines[nextCue(p.lines,i)]).timed);
      const level=clamp(p.level??1,0,1.3),glow=clamp(p.glow??.6);
      const ambientRest=clamp(p.ambientRest??p.rest??0);
      const lampRest=quiet?0:ambientRest;
      const settledSeek=!p.ambientPreview&&(p.seeking||lockedCue===cueKey);
      const arrival=quiet||p.effectsOff||settledSeek?0:cueWash(p.lines,ambientTime);
      const tuning={level,glow,lamp:clamp(p.lamp??1,0,1.5),lampRest,arrival,detail:p.effectsOff?0:clamp((p.detail??1)*(p.density??1)*(1-lampRest*.35),0,2.4),
        focus:quiet||p.effectsOff||p.ambientPreview?0:clamp(p.focus??1,0,1.5),
        hue:p.hue||0,depth:clamp(p.depth??.65),energy:quiet?0:clamp(p.energy),motion:quiet?0:clamp(p.strength,0,1.3)*level};
      if(quiet||!tuning.detail||burstAfter===Infinity||time<burstAfter)burstAfter=time;
      const key=[quiet&&!sweepLive?cueKey:time,!quiet&&p.ambientTime,w,h,area.x,area.y,area.width,area.height,p.light,p.reduced,p.strength,p.pace,
        roomOnly,showProof,p.appearance,p.fontScale,p.impact,handoff,p.section,rest,tuning.level,tuning.glow,tuning.lamp,lampRest,arrival,p.ambientPreview,
        tuning.detail,tuning.focus,tuning.hue,tuning.depth,tuning.energy,p.seek,p.movement,p.arrangement,p.encore,dust?.kind,dust?.direction,dust?.size,dust?.density,dust?.life].join('|');
      if(!dirty&&!warmPending&&stats.key===key)return;
      if(!dirty&&!p.paused&&!p.interactive&&began-lastPaint<1000/Math.max(12,Math.min(60,p.fps||60))-.5)return;
      const d=Math.min(1.5,Math.sqrt(1600000/(w*h))),cw=Math.round(w*d),ch=Math.round(h*d);
      if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;dirty=true;}
      ctx.setTransform(d,0,0,d,0,0);rasterizedFrame=0;warmPending=false;
      if(roomOnly&&!showProof){
        if(!stats.roomOnly||stats.proof)clearCueEffects();
        const atmosphere=backdrop(w,h,{...p,time:ambientTime,variant},tuning,area,[],safe);
        dirty=false;lastPaint=began;painted++;costMs=performance.now()-began;
        stats={key,variant,roomOnly,light:p.light,fit,area,tuning,visible:0,particles:0,inkParticles:0,
          dust:atmosphere.dust,dustLayers:atmosphere.layers,keyAlpha:atmosphere.keyAlpha,width:cw,height:ch};
        return;
      }
      const lines=p.lines.length?p.lines:[{t:0,text:p.emptyText||'让声音，带你向前'}];
      const {lanes}=E.vocalOverlaps(p.lines);
      let pairedSlots;
      const paired=()=>pairedSlots??=cueSlots([0,1],area);
      const groups=new Map();
      const slotsFor=i=>{
        const final=nextCue(lines,i)-1;
        if(!groups.has(final))groups.set(final,cueSlots(cueVoices(lines,final),area));
        return groups.get(final);
      };
      const measure=(text,size)=>measureInk(text,size,variant);
      const get=i=>{
        i=clamp(i,0,lines.length-1);
        if(!layouts.has(i)){
          const slots=slotsFor(i);
          const duet=slots.length>1||lanes.has(i),rect=duet?paired()[0].area:null;
          const layout={width:duet?Math.max(1,Math.round(rect.width/ratio)):fitWidth,
            height:duet?Math.max(1,Math.round(rect.height/ratio)):fitHeight,measure,horizontal:duet||area.width<490||area.height<255};
          const composition=compose(lines[i],lines[nextCue(lines,i)],i,variant,p.appearance,layout);
          composition.accent=cueAccent(composition,lanes.has(i));
          composition.lights=focusOptics.plan(composition);
          layouts.set(i,composition);
        }
        return layouts.get(i);
      };
      const cameraHandoff=fit&&handoff==='glide'?'overlap':handoff;
      const pose=camera(lines,time,get,fixedCamera,p.pace,p.strength,cameraHandoff),index=Math.max(0,pose.index),impact=clamp(p.impact,.6,1.4);
      if(!p.ambientPreview)ambientPoseX=pose.x;
      const current=get(index),currentGlyphs=current.glyphs;
      let focusAt=0;while(focusAt+1<currentGlyphs.length&&currentGlyphs[focusAt+1].start<=time)focusAt++;
      for(const g of currentGlyphs.slice(Math.max(0,focusAt-5),focusAt+7)){if(rasterizedFrame>=2)break;if(!g.readable&&!g.space&&!g.joined&&!sprites.has(g.text))sprite(g.text,p.light,variant);}
      const zoom=ratio*clamp(p.fontScale,.85,1.4)*1.18;
      const amplitude=.84+(impact-.6)*.2;
      const grouped=fit||voices.length>1;
      const focus=grouped?focusFrames(lines,time,p.pace,tuning.motion,lockedCue===cueKey,handoff):null;
      const shots=grouped?focus.flatMap(frame=>{
        if(!area.width||!area.height)return [];
        const c=get(frame.index),t={from:frame.index,to:frame.index,mix:0,x:c.cx,angle:c.angle*.20*tuning.motion};
        let slot=slotsFor(frame.index).find(slot=>slot.index===frame.index)?.area??area;
        if(frame.lane!==undefined){
          const lane=paired()[frame.lane].area;
          slot={x:mix(slot.x,lane.x,frame.split),y:mix(slot.y,lane.y,frame.split),
            width:mix(slot.width,lane.width,frame.split),height:mix(slot.height,lane.height,frame.split)};
        }
        return safeShots(t,get,slot,zoom*frame.scale).map(shot=>{
          // Reserve some width even when the measured text fills the reading area.
          const slackX=Math.max(0,(slot.width-shot.width*amplitude)/2);
          const slackY=Math.max(0,(slot.height-shot.height*amplitude)/2);
          const rise=quiet?0:(p.arrangement||0)*(1-rest),answer=quiet?0:(p.encore||0)*(1-rest);
          const range=Math.min(15+rise*4,slackX);
          const drift=clamp((pose.x-c.cx)*area.width*.000035*tuning.motion*(1-rest),-range,range);
          return {...shot,x:shot.x+clamp(drift+(frame.x??0)+tuning.motion*(answer*22-rise*9),-slackX,slackX),
            y:shot.y+clamp(frame.y-rise*tuning.motion*7,-slackY,slackY),
            zoom:shot.zoom*amplitude,width:shot.width*amplitude,height:shot.height*amplitude,alpha:frame.alpha,light:frame.light??0};
        });
      }):null;
      const fallback=grouped?null:constrainCamera(pose,current,area,zoom*amplitude);
      if(!grouped&&!fallback){backdrop(w,h,{...p,time:ambientTime,variant},tuning,area,[],safe);dirty=true;return;}
      // Retarget both lines during a free-camera handoff. Re-centering just
      // the current line would make the image jump at the timestamp.
      const handoffShots=!grouped&&pose.from!==pose.to?[pose.from,pose.to].map(i=>{
        const shot=i===index?fallback:constrainCamera(pose,get(i),area,zoom*amplitude);
        return {...shot,alpha:i===pose.from?1-pose.mix:pose.mix,light:0};
      }):null;
      const projected=shots??handoffShots;
      const activeShots=projected?.filter(shot=>shot.alpha>.12)??[{...fallback,light:0}];
      const protectedRects=activeShots.map(shot=>({x:shot.x-shot.width/2,y:shot.y-shot.height/2,width:shot.width,height:shot.height}));
      const ink=protectedRects.reduce((box,rect)=>{
        if(!box)return rect;
        const x=Math.min(box.x,rect.x),y=Math.min(box.y,rect.y);
        return {x,y,width:Math.max(box.x+box.width,rect.x+rect.width)-x,height:Math.max(box.y+box.height,rect.y+rect.height)-y};
      },null);
      const atmosphere=backdrop(w,h,{...p,time:ambientTime,variant},tuning,area,protectedRects,safe);
      if(showProof){
        proof??=document.createElement('canvas');
        const fit=Math.min(480/w,288/h);
        const pw=Math.max(1,Math.round(w*fit)),ph=Math.max(1,Math.round(h*fit));
        if(proof.width!==pw||proof.height!==ph){proof.width=pw;proof.height=ph;}
        ctx=proof.getContext('2d',{alpha:false});
        ctx.setTransform(pw/w,0,0,ph/h,0,0);
        ctx.drawImage(canvas,0,0,w,h);
      }
      const spotlights=[];
      if(tuning.focus&&tuning.lamp&&glow&&rest<1){
        for(const i of voices){
          const shot=grouped?shots.find(s=>s.index===i):fallback;
          const spot=focusOptics.locate(get(i).lights,time,shot);
          if(!spot)continue;
          spot.weight*=1-rest;
          const brightness=optics.paint(ctx,spot,area,p.light,tuning,lampTextures[0],voices.length>1);
          if(brightness)spotlights.push({...spot,index:i,brightness});
        }
      }
      let focusLight=0;
      for(const shot of activeShots){
        const alpha=shot.light*tuning.lamp*glow*(1-rest)*(p.light?.16:.30);
        if(alpha<=.004)continue;
        wash(lampTextures[0],shot.x,shot.y,Math.min(area.width*.88,Math.max(160,shot.width*1.74)),
          Math.min(area.height*.94,Math.max(86,shot.height*2.5)),-.16,alpha);
        focusLight=Math.max(focusLight,alpha);
      }
      // A translation appearing or leaving resizes the reading area. Reproject
      // the live anchor, but keep the original cue's birth time and seed.
      const effectKey=[track,p.revision,variant,p.appearance,fit,p.seek].join('|');
      const inkOn=autoDust&&!quiet&&!p.seeking&&!p.ambientPreview&&tuning.detail>0&&p.lines.length>0;
      if(!inkOn||inkClock===null||inkKey!==effectKey||time<inkClock||time-inkClock>.28){
        // A seek settles immediately. Only future onsets can emit again.
        inkAfter=inkOn&&inkClock===null&&time<.04?0:time+.00001;
      }
      inkKey=effectKey;inkClock=time;maskReads=0;
      let inkParticles=0;
      const inkByVoice=[];
      const event=sampleTrails({time,index:cueIndex,lines:p.lines,identity:effectKey,
        paused:p.paused,quiet:quiet||!autoDust,seeking:p.seeking,detail:autoDust?tuning.detail:0,energy:tuning.energy});
      const trails=paintTrails(event,time,area,ink,p.light,tuning.hue,glow);
      // Full-field stanzas already have their own phrase emitters.
      const accentVoices=(fit||variant!=='stanzas')?voices.map(index=>({
        index,accent:get(index).accent
      })):[];
      const accentEvent=sampleAccents({time,voices:accentVoices,identity:effectKey,paused:p.paused,
        reduced:quiet||!autoDust,seeking:p.seeking,detail:autoDust?tuning.detail:0,energy:tuning.energy});
      const accentShot=accentEvent&&(grouped?shots.find(shot=>shot.index===accentEvent.index):fallback);
      const anchor=accentEvent&&get(accentEvent.index).accent;
      const glints=paintAccents(accentEvent,accentShot,anchor,time,protectedRects,area,glow,p.light,1-rest*.75);
      let visible=0,hero=0,particles=0,tracked=null,wordProgress=null;const keep=new Set(),voiceProgress=[];
      const first=Math.max(0,index-2),last=Math.min(lines.length-1,index+2);
      const paintList=projected??Array.from({length:last-first+1},(_,i)=>({...fallback,index:first+i}));
      for(const shot of paintList){
        const i=shot.index;
        const emits=inkOn&&voices.includes(i);
        const voiceBudget=emits?Math.floor(112/voices.length):0;
        let voiceInk=0;
        ctx.save();
        if(!projected&&i!==index){
          ctx.beginPath();ctx.rect(area.x,area.y,area.width,area.height);ctx.clip();
        }
        ctx.translate(shot.x,shot.y);ctx.scale(shot.zoom,shot.zoom);ctx.rotate(shot.angle);ctx.translate(-shot.worldX,-shot.worldY);
        keep.add(i);const c=get(i),weight=projected?{active:shot.alpha,before:0,after:0}:presence(i,pose),ghost=1-weight.active;
        if(variant==='stanzas'&&weight.active>.01){
          ctx.strokeStyle=p.light?'#887457':'#d3af75';ctx.lineWidth=1.2;
          for(const guide of c.guides){
            ctx.globalAlpha=weight.active*(guide.lead?.31:.14)*textStrength;
            ctx.beginPath();ctx.moveTo(guide.x,guide.y);ctx.lineTo(guide.x+Math.min(guide.width,110),guide.y);ctx.stroke();
          }
          if(autoDust&&!fit&&!quiet&&i===index&&!p.seeking)particles+=phraseParticles(c.bursts,time,tuning.detail,tuning.energy,(x,y,alpha,radius,streak,angle)=>{
            ctx.globalAlpha=alpha*weight.active*(1-rest*.85)*(.72+.28*glow);
            ctx.fillStyle=streak?'#f4c984':p.light?'#826542':'#b6d9e8';
            if(streak){
              ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=radius*.62;ctx.lineCap='round';
              ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-Math.cos(angle)*radius*4,y-Math.sin(angle)*radius*4);ctx.stroke();
            }else{
              ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();
            }
          },burstAfter);
        }
        for(const g of c.glyphs){
          if(g.space)continue;
          const floating=!projected&&i!==index&&variant==='floating',gx=floating?c.cx+(g.x-c.cx)*(1+.5*ghost):g.x,gy=g.y;
          const dx=gx-shot.worldX,dy=gy-shot.worldY,sx=shot.x+(dx*shot.cos-dy*shot.sin)*shot.zoom,sy=shot.y+(dx*shot.sin+dy*shot.cos)*shot.zoom,screenSize=Math.max(g.size,g.advance)*shot.zoom*2;
          if(sx<-screenSize||sx>w+screenSize||sy<-screenSize||sy>h+screenSize)continue;
          const f=state(g,time,p.appearance,quiet,c.timed),entryAlpha=['characters','mist','rise','fade','veil','phrase'].includes(p.appearance)?f.alpha:variant==='script'||variant==='floating'?.3+.7*f.alpha:.03+.97*f.alpha;
          const opacity=(weight.before*.28+weight.after*.075+weight.active*entryAlpha)*(g.secondary||variant==='stanzas'&&!g.hero?.80:1)*textStrength;
          if(opacity<.01)continue;
          const liveText=g.readable||g.joined||g.rx>g.size*.83||g.ry>g.size*.83;
          const texture=liveText?null:sprite(g.text,p.light,variant,weight.active>.25),size=g.size*(1+(f.scale-1)*weight.active*(p.movement??1))*(floating?1+.5*ghost:1),box=size*160/96,kind=variant==='script'&&g.hero?'hero':'body';
          ctx.save();ctx.translate(gx,gy+f.y*weight.active*(p.movement??1));ctx.rotate(g.angle*Math.PI/180);ctx.globalAlpha=opacity;
          if(entrance&&!quiet&&!settledSeek&&weight.active>.01){
            const fx=entranceFX.motion(entrance,time-g.lineStart,c.duration,g.order,c.glyphs.length,p.movement??1);
            if(fx){
              ctx.font=fontCss(variant,g.size);ctx.textAlign='center';ctx.textBaseline='middle';ctx.direction=g.rtl?'rtl':'ltr';
              entranceFX.onCanvas(ctx,fx,size,g.rx*1.8,glow*tuning.lamp,autoDust?tuning.detail:0,g.text);
            }
          }
          if(g.readable){
            paintReadableGlyph(g,f,p,variant,glow*weight.active);
            if(f.sync>0&&f.sync<1){
              if(i===primary)wordProgress={text:g.text,progress:f.sync};
              if(voices.includes(i))voiceProgress.push({index:i,text:g.text,progress:f.sync});
            }
          }else if(texture){
            if(!projected&&variant!=='floating'&&ghost>.01){ctx.globalAlpha=opacity*ghost*.65;ctx.drawImage(texture.images.outline,-box,-box,box*2,box*2);}
            ctx.globalAlpha=opacity;paintTexture(texture,kind,box,f.blur*weight.active);
            if(!quiet&&f.glow*weight.active*glow>.01){ctx.globalAlpha=opacity*f.glow*weight.active*glow*.5;ctx.drawImage(texture.images.hero,-box/2,-box/2,box,box);}
          }else{
            // The entry fade covers a bounded cold start; no burst of font rasterization.
            if(!liveText&&weight.active>.25)warmPending=true;
            ctx.font=fontCss(variant,size);ctx.direction=g.rtl?'rtl':'ltr';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=p.light?'#29312d':kind==='hero'?'#f5effa':variant==='script'?'#f2d35b':'#f5effa';ctx.fillText(g.text,0,0);
          }
          if(i===index&&!quiet&&!p.seeking&&!p.ambientPreview&&p.movement!==0&&weight.active>.08&&root.LyricParticles?.manual(dust)){
            const at=c.timed?g.start:g.lineStart+Math.min(.69,c.duration*.3)*g.order/Math.max(1,c.glyphs.length-1);
            ctx.shadowColor='transparent';ctx.globalAlpha=opacity;
            particles+=root.LyricParticles.paint(ctx,size,g.rx*1.8,dust,(time-at)*1000/dust.life,g.order,g.rtl,p.quality,tuning.detail);
          }
          if(autoDust&&voiceInk<voiceBudget&&weight.active>.08){
            // The mask and text share this exact local transform, including rise and tilt.
            voiceInk+=paintInk(g,c,shot,g.readable?g.size:size,opacity,p,tuning,variant,voiceBudget-voiceInk);
          }
          ctx.restore();visible++;if(g.hero)hero++;
          if(i===index&&time>=g.start)tracked={x:sx,y:sy,size:screenSize};
        }
        if(emits){inkParticles+=voiceInk;inkByVoice.push({index:i,count:voiceInk});}
        ctx.restore();
      }
      keep.add(index);keep.add(pose.from);keep.add(pose.to);
      for(const i of layouts.keys())if(!keep.has(i))layouts.delete(i);
      // Warm the next jacket of text within the same shared frame, never another RAF.
      if(!quiet&&!p.paused&&sprites.size<60)for(const g of get(Math.min(lines.length-1,nextCue(lines,index))).glyphs){if(rasterizedFrame>=2)break;if(!g.readable&&!g.space&&!g.joined&&!sprites.has(g.text))sprite(g.text,p.light,variant);}
      dirty=false;lastPaint=began;painted++;costMs=performance.now()-began;
      stats={key,variant,roomOnly,proof:showProof,appearance:p.appearance,font,section:p.section,rest,inkParticles,inkByVoice,spotlights,maskReads,particles:particles+glints+inkParticles,dust:atmosphere.dust,
        dustLayers:atmosphere.layers,keyAlpha:atmosphere.keyAlpha,focusLight,handoff,trails,glints,accentVoice:glints?accentEvent.index:null,
        tuning,wordProgress,voiceProgress,voices,rows:current.rowCount??current.guides?.length,index:pose.index,pose,visible,hero,tracked,
        layouts:layouts.size,timed:current.timed,width:cw,height:ch,light:p.light,fit,area,shots,freeShot:fallback,entrance};
    }
    return {mount,sync,render,suspend,destroy,editorProof:()=>proof,animating:()=>active&&warmPending,inspect:()=>({active,painted,...stats,costMs,sprites:sprites.size,textureBytes,layoutReads,rasterizedFrame,rasterizedTotal,baseBuilds,backingBytes:backing?.width*backing?.height*4||0,bridgeCopies,warmPending,transitioning:!!bridgeFade,ownRaf:false})};
  }
  const stageRenderer=createRenderer({requestDraw:()=>scheduleRenderTick()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stageRenderer.suspend();});
  addEventListener('unload',stageRenderer.destroy,{once:true});
  root.PVStage=Object.assign(api,stageRenderer,{createPreview:requestDraw=>createRenderer({requestDraw,preview:true})});
})(typeof window!=='undefined'?window:globalThis);

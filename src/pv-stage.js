/* Ripple's original typographic PV renderer. One media clock, one bounded canvas. */
(function(root){
  'use strict';
  const E=typeof module!=='undefined'?require('./listening-engine'):root.ListeningEngine;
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
  function phraseParticles(bursts,time,detail,energy,visit){
    if(detail<=0)return 0;
    let count=0,emitters=0;
    for(let i=bursts.length-1;i>=0&&emitters<5;i--){
      const b=bursts[i],age=time-b.time;
      if(age<0)continue;
      if(age>.92)break;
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
    const rows=[];
    let start=0,offset=0,end=0,row=[],used=0;
    function append(group){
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
    return rows.filter(row=>row.some(g=>!g.space));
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
    const tokens=(sweep?.tokens||ink?.tokens||E.units(text)).slice(0,160);
    const duration=Math.max(.1,(next?.t??line.t+5)-line.t),rtl=(sweep?.direction||ink?.direction)==='rtl';
    const vertical=!rtl&&variant==='script'&&index%4===1&&(layout?!/\p{Script=Latin}{2}/u.test(text):appearance!=='phrase'||!tokens.some(token=>/[A-Za-z]{2}/.test(token)));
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
      return {text,hero,size,pos,advance,lineStart:line.t,start,end:range?.endTime??times[i]?.end??null,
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
  function camera(lines,time,get,quiet=false,pace=.65,strength=.65){
    const i=indexAt(lines,time),index=Math.max(0,i),current=get(index);
    if(!current)return{x:0,y:0,scale:1,angle:0,index:-1,from:0,to:0,mix:0};
    const still=quiet||strength===0;if(still)return{...lineFocus(current,time,true),index:i,from:index,to:index,mix:0};
    let boundary=index;
    const previous=n=>{let k=n-1;while(k>=0&&lines[k].t===lines[n].t)k--;return k;};
    const following=n=>{let k=n+1;while(k+1<lines.length&&lines[k+1].t===lines[k].t)k++;return k;};
    const window=n=>{const before=previous(n),after=following(n);return Math.min(clamp(pace,.2,1.2)*.65,before>=0?(lines[n].t-lines[before].t)*.22:0,after<lines.length?(lines[after].t-lines[n].t)*.22:1);};
    const after=following(index);if(after<lines.length&&time>=lines[after].t-window(after))boundary=after;
    const before=previous(boundary),w=window(boundary);
    let pose=lineFocus(current,time),from=index,to=index,p=0;
    if(before>=0&&w>0&&time<=lines[boundary].t+w&&time>=lines[boundary].t-w){
      const a=lineFocus(get(before),time),b=lineFocus(get(boundary),time);p=smooth((time-lines[boundary].t+w)/(2*w));from=before;to=boundary;
      pose={x:mix(a.x,b.x,p),y:mix(a.y,b.y,p),angle:mix(a.angle,b.angle,p),scale:mix(a.scale,b.scale,p)*(1-Math.sin(Math.PI*p)**2*.36)};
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
  function readableAppearance(appearance){
    return ['veil','highlight','words','normal'].includes(appearance);
  }
  function previousCue(lines,index){
    let previous=index-1;
    while(previous>=0&&lines[previous].t===lines[index].t)previous--;
    return previous;
  }
  function focusFrames(lines,time,pace=.65,motion=1){
    const index=indexAt(lines,time);
    if(index<0)return [];
    const line=lines[index],age=time-line.t,span=E.cuePacing(line,lines[index+1]).duration;
    const incoming=Math.min(clamp(pace,.2,1.2)*.32,span*.44);
    if(!motion||span<.24||age>=incoming)return [{index,alpha:1,y:0,scale:1}];
    const progress=smooth(age/incoming),previous=previousCue(lines,index);
    const lead={index,alpha:.64+.36*progress,y:(1-progress)*12*motion,scale:1};
    if(previous<0||E.cuePacing(lines[previous],line).duration<.3)return [lead];
    const priorEnd=E.cueTail(lines,previous)?.words?.at(-1)?.endTime;
    const fade=Math.min(incoming,.13);
    if(age>=fade||Number.isFinite(priorEnd)&&line.t-priorEnd>.55)return [lead];
    const exit=smooth(age/fade);
    return [{index:previous,alpha:(1-exit)*.26,y:-(20+18*exit)*motion,scale:1-.035*exit},lead];
  }
  function createTrails(){
    let previous=null,beat=null;
    return ({time,index,lines,identity,paused,quiet,seeking,detail,energy})=>{
      const last=previous;
      previous={time,index,identity};
      if(!last||last.identity!==identity||seeking||quiet||time<last.time||time-last.time>.22||detail<=0){
        beat=null;return null;
      }
      if(!paused&&last.index>=0){
        const next=last.index+1;
        const line=lines[next],from=E.cueTail(lines,last.index);
        const end=from?.words?.at(-1)?.endTime;
        if(line&&line.t>lines[last.index].t&&E.cuePacing(line,lines[next+1]).duration>.55){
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
  const api={compose,lineFocus,camera,state,indexAt,presence,phraseParticles,safeShots,focusFrames,createTrails};
  if(typeof module!=='undefined'){module.exports=api;return;}
  let canvas,ctx,stage,caption,transport,actions,measureCtx,bridge,bridgeFade,backing,backingKey='',active=false,fade=null,dirty=true,observer,painted=0,lastPaint=-Infinity,lastKey='',costMs=0,stats={},cacheLight=null;
  let bridgeDeadline=0,fadeDeadline=0;
  let lastTrack=null,hadLyrics=false,lastSeek=null,lockedCue=-2;
  const sampleTrails=createTrails();
  let viewport=null,layoutReads=0,textureBytes=0,rasterizedTotal=0,rasterizedFrame=0,baseBuilds=0,bridgeCopies=0,warmPending=false,presentationKey='';
  const editorialFont="Georgia,'Songti SC','SimSun',serif";
  let lyricTypeface=editorialFont, loadedTypeface='';
  function fontCss(variant,size){
    const weight=variant==='stanzas'?400:variant==='floating'||variant==='scatter'?600:750;
    return weight+' '+size+'px '+lyricTypeface;
  }
  const MAX_TEXTURE_BYTES=24576000;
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
    const r=canvas.getBoundingClientRect(),bounds=stage.getBoundingClientRect(),pad=Math.min(16,r.width*.02);
    const captionBox=caption.getBoundingClientRect(),actionBox=actions.getBoundingClientRect(),transportBox=transport.getBoundingClientRect();
    const left=clamp(bounds.left-r.left+pad,0,r.width),right=clamp(bounds.right-r.left-pad,left,r.width);
    const top=clamp(Math.max(bounds.top,actionBox.height?actionBox.bottom:bounds.top)-r.top+pad,0,r.height);
    const bottom=clamp(Math.min(bounds.bottom,captionBox.height?captionBox.top:Infinity,transportBox.height?transportBox.top:Infinity)-r.top-pad,top,r.height);
    const area={x:left,y:top,width:right-left,height:bottom-top};
    layoutReads++;
    return{width:r.width,height:r.height,area};
  }
  function mount(container){
    if(canvas)return;canvas=document.createElement('canvas');canvas.id='pvStageField';canvas.hidden=true;canvas.setAttribute('aria-hidden','true');container.prepend(canvas);ctx=canvas.getContext('2d',{alpha:false});
    stage=container.querySelector('#performanceStage');
    caption=stage.querySelector('#pvStageCaption');
    transport=container.querySelector('.transport');
    actions=stage.querySelector('.performance-footer');
    bridge=document.createElement('canvas');bridge.id='pvStageBridge';bridge.hidden=true;bridge.setAttribute('aria-hidden','true');canvas.after(bridge);
    backing=document.createElement('canvas');
    observer=new ResizeObserver(()=>{viewport=null;dirty=true;if(active)scheduleRenderTick();});
    for(const node of [canvas,stage,caption,transport,actions])observer.observe(node);
    document.addEventListener('visibilitychange',()=>{if(document.hidden){clearBridge();settleFade();}});
    addEventListener('unload',()=>{observer?.disconnect();settleFade();clearBridge();clearSprites();layouts.clear();backing.width=backing.height=1;},{once:true});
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
  function clearSprites(){for(const entry of sprites.values())release(entry);sprites.clear();textureBytes=0;}
  function trim(){while(textureBytes>MAX_TEXTURE_BYTES||sprites.size>80){const key=sprites.keys().next().value;release(sprites.get(key));sprites.delete(key);}}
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
    if(!on){layouts.clear();measurements.clear();clearSprites();clearBridge();backing.width=backing.height=1;backingKey='';lastKey='';presentationKey='';lastTrack=null;hadLyrics=false;lastSeek=null;lockedCue=-2;stats={};}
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
  function backdrop(w,h,p,pose,tuning){
    const {light,variant,time}=p,{motion,glow,detail,hue,depth,energy,level}=tuning;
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
    const clock=time*motion,shade=light?50:59,tone=variant==='flow'?208:variant==='floating'?25:37;
    const lx=w*(.75+Math.sin(clock*.16)*.04*depth),ly=h*(.27+Math.cos(clock*.14)*.04*depth);
    const bloom=Math.min(.34,.045+glow*(.21+energy*.15)*level),r=Math.max(w,h)*.45;
    ctx.save();
    ctx.translate(lx,ly);
    ctx.rotate(-.29);
    ctx.scale(1,.62+depth*.14);
    const lightPool=ctx.createRadialGradient(0,0,0,0,0,r);
    lightPool.addColorStop(0,'hsla('+(tone+hue)+',57%,'+shade+'%,'+bloom+')');
    lightPool.addColorStop(.4,'hsla('+(tone+hue)+',42%,'+shade+'%,'+(bloom*.40)+')');
    lightPool.addColorStop(1,'hsla('+(tone+hue)+',40%,'+shade+'%,0)');
    ctx.fillStyle=lightPool;ctx.fillRect(-r,-r,r*2,r*2);
    ctx.restore();
    const bounce=ctx.createRadialGradient(w*.29,h*.74,0,w*.29,h*.74,w*.46);
    bounce.addColorStop(0,'hsla('+(212+hue)+',28%,'+shade+'%,'+(.065+depth*.06)+')');
    bounce.addColorStop(1,'hsla('+(212+hue)+',28%,'+shade+'%,0)');
    ctx.fillStyle=bounce;ctx.fillRect(0,0,w,h);
    const count=p.reduced?0:Math.min(38,Math.round(23*detail));
    for(let i=0;i<count;i++){
      const dot=root.ResonanceField.flow(i,clock*.66),x=dot.x*w,y=dot.y*h;
      const center=Math.hypot((x/w-.56)*1.6,(y/h-.47)*1.1);
      const alpha=(.065+.18*smooth(center))*dot.twinkle*(.7+glow*.3);
      ctx.fillStyle='hsla('+(i%5===0?tone+hue:212+hue)+',36%,'+(light?35:73)+'%,'+alpha+')';
      ctx.beginPath();ctx.arc(x,y,.43+dot.size*.61,0,Math.PI*2);ctx.fill();
    }
    if(variant!=='stanzas'){
      const sheet=ctx.createLinearGradient(w*.38,h*.74,w*.9,h*.14);
      sheet.addColorStop(0,'transparent');sheet.addColorStop(.57,'hsla('+(tone+hue)+',42%,'+shade+'%,'+(.075*depth)+')');sheet.addColorStop(1,'transparent');
      ctx.strokeStyle=sheet;ctx.lineWidth=1;
      ctx.beginPath();ctx.ellipse(w*.66-clamp(pose.x*.005,-12,12)*motion,h*.4,w*.25,h*.20,-.42,Math.PI*1.25,Math.PI*2.27);ctx.stroke();
    }
    return count;
  }
  function paintTrails(event,time,area,light,hue,glow){
    if(!event||!area.width||!area.height||!glow)return 0;
    const age=clamp((time-event.birth)/(event.time+.19-event.birth));
    const opacity=smooth(age*7)*(1-smooth((time-event.time+.025)/.175));
    if(opacity<=0)return 0;
    for(let i=0;i<event.count;i++){
      const seed=event.index*31+i*7,side=i%2?-1:1;
      const X=u=>area.x+area.width*(.5+side*(.32-.20*u));
      const Y=u=>area.y+area.height*(.69+(hash(seed)-.5)*.21-.25*u-.18*Math.sin(Math.PI*u));
      for(let k=7;k>=0;k--){
        const a=Math.max(0,age-k*.038),b=Math.max(0,a-.043);
        if(a===b)continue;
        ctx.beginPath();ctx.moveTo(X(b),Y(b));ctx.lineTo(X(a),Y(a));ctx.lineWidth=.5+(1-k/8)*1.4;
        ctx.strokeStyle='hsla('+(40+hue)+',68%,'+(light?33:73)+'%,'+(opacity*(1-k/8)**1.7*glow*.6)+')';ctx.stroke();
      }
      ctx.fillStyle='hsla('+(42+hue)+',71%,'+(light?37:78)+'%,'+(opacity*glow*.7)+')';
      ctx.beginPath();ctx.arc(X(age),Y(age),1.6+i*.18,0,Math.PI*2);ctx.fill();
    }
    return event.count;
  }
  function paintReadableGlyph(g,f,p,variant,brightness){
    const base=p.light?'#62584e':'#c2b8a8';
    const hot=p.light?(g.hero?'#725022':'#302b29'):(g.hero?'#f0cc8f':'#f7efe2');
    ctx.font=fontCss(variant,g.size);ctx.direction=g.rtl?'rtl':'ltr';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle=f.sync===0?base:hot;
    if(f.sync>0&&f.sync<1){
      const half=Math.max(3,(g.rx??g.advance*.55)*.9),edge=g.rtl?-half:half;
      const sweep=ctx.createLinearGradient(-edge,0,edge,0);
      sweep.addColorStop(clamp(f.sync-.045),hot);sweep.addColorStop(clamp(f.sync+.045),base);
      ctx.fillStyle=sweep;
    }
    if(f.glow>.01&&brightness>.01&&!p.light){
      ctx.shadowBlur=9+brightness*8;
      ctx.shadowColor='hsla(39,71%,65%,'+(f.glow*brightness*.38)+')';
    }
    ctx.fillText(g.text,0,0);
  }
  function render(p){
    if(!active||!ctx)return;
    if(p.hidden){clearBridge();return;}
    const began=performance.now();viewport??=measureViewport();
    const {width:w,height:h,area}=viewport;if(w<1||h<1)return;
    const time=p.time,quiet=p.reduced||p.strength===0,fit=p.fitLyrics!==false;
    const rest=quiet?Number(['prelude','interlude','outro','instrumental'].includes(p.section)):clamp(p.rest||0);
    const textStrength=1-(quiet?.32:.68)*rest;
    const variant=['script','floating','scatter','flow','stanzas'].includes(p.variant)?p.variant:'script';
    const ratio=Math.min(w/1600,h/900),fitWidth=Math.max(1,Math.round(area.width/ratio)),fitHeight=Math.max(1,Math.round(area.height/ratio));
    const track=[p.track,p.generation].join('|');
    const identity=[track,p.revision,variant,E.isInk(p.appearance)?p.appearance:'standard',fit,fit&&fitWidth,fit&&fitHeight].join('|');
    const font=p.fontFamily||editorialFont;
    const fontIdentity=font+'|'+LyricPresentation.fontVersion(font);
    if(fontIdentity!==loadedTypeface){
      loadedTypeface=fontIdentity;
      lyricTypeface=font;clearSprites();measurements.clear();layouts.clear();dirty=true;
    }
    if(identity!==lastKey){layouts.clear();lastKey=identity;dirty=true;}
    // Continuous controls must show their new frame immediately.
    const presentation=[variant,p.light,p.appearance,fit].join('|');
    const changingTrack=lastTrack!==null&&lastTrack!==track;
    if(quiet||p.seeking&&!changingTrack||stats.key&&p.light!==stats.light)clearBridge();
    else if(changingTrack&&hadLyrics||presentationKey&&presentation!==presentationKey)captureBridge(false);
    lastTrack=track;hadLyrics=p.lines.length>0;
    if(presentation!==presentationKey){presentationKey=presentation;dirty=true;}
    if(cacheLight!==p.light+'|'+variant){clearSprites();measurements.clear();cacheLight=p.light+'|'+variant;dirty=true;}
    const cueIndex=indexAt(p.lines,time);
    if(p.seeking||lastSeek!==p.seek){
      lockedCue=cueIndex;
      lastSeek=p.seek;
    }else if(lockedCue!==cueIndex)lockedCue=-2;
    const sweepLive=fit&&cueIndex>=0&&readableAppearance(p.appearance)&&p.appearance!=='normal'
      &&E.sweepPlan(p.lines[cueIndex],p.lines[cueIndex+1]).timed;
    const level=clamp(p.level??1,0,1.3),glow=clamp(p.glow??.6);
    const tuning={level,glow,detail:clamp((p.detail??1)*(p.density??1)*(1-rest*.35),0,2.4),
      hue:p.hue||0,depth:clamp(p.depth??.65),energy:clamp(p.energy),motion:quiet?0:clamp(p.strength,0,1.3)*level};
    const key=[quiet&&!sweepLive?cueIndex:time,w,h,area.x,area.y,area.width,area.height,p.light,p.reduced,p.strength,p.pace,
      p.appearance,p.fontScale,p.impact,p.section,rest,tuning.level,tuning.glow,tuning.detail,tuning.hue,tuning.depth,tuning.energy,p.seek].join('|');
    if(!dirty&&!warmPending&&stats.key===key)return;
    if(!dirty&&!p.paused&&began-lastPaint<1000/Math.max(12,Math.min(60,p.fps||60))-.5)return;
    const d=Math.min(1.5,Math.sqrt(1600000/(w*h))),cw=Math.round(w*d),ch=Math.round(h*d);
    if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;dirty=true;}
    ctx.setTransform(d,0,0,d,0,0);rasterizedFrame=0;warmPending=false;
    const lines=p.lines.length?p.lines:[{t:0,text:p.emptyText||'让声音，带你向前'}];
    const layout=fit?{width:fitWidth,height:fitHeight,measure:(text,size)=>measureInk(text,size,variant)}:null;
    const get=i=>{i=clamp(i,0,lines.length-1);if(!layouts.has(i))layouts.set(i,compose(lines[i],lines[i+1],i,variant,p.appearance,layout));return layouts.get(i);};
    const pose=camera(lines,time,get,quiet,p.pace,p.strength),index=Math.max(0,pose.index),impact=clamp(p.impact,.6,1.4);
    const currentGlyphs=get(index).glyphs;let focusAt=0;while(focusAt+1<currentGlyphs.length&&currentGlyphs[focusAt+1].start<=time)focusAt++;
    for(const g of currentGlyphs.slice(Math.max(0,focusAt-5),focusAt+7)){if(rasterizedFrame>=2)break;if(!g.readable&&!g.space&&!g.joined&&!sprites.has(g.text))sprite(g.text,p.light,variant);}
    const zoom=ratio*clamp(p.fontScale,.85,1.4)*1.18,angle=-pose.angle*Math.PI/180;
    const amplitude=.84+(impact-.6)*.2;
    const room=Math.min(area.height*.17,48);
    const readingArea={...area,y:area.y+room,height:area.height-2*room};
    const focus=fit?focusFrames(lines,time,p.pace,lockedCue===cueIndex?0:tuning.motion):null;
    const shots=fit?focus.flatMap(frame=>{
      if(!area.width||!area.height)return [];
      const c=get(frame.index),t={from:frame.index,to:frame.index,mix:0,x:c.cx,angle:c.angle*.20*tuning.motion};
      return safeShots(t,get,readingArea,zoom*frame.scale).map(shot=>{
        // Reserve some width even when the measured text fills the reading area.
        const range=Math.min(15,Math.max(0,(readingArea.width-shot.width*amplitude)/2));
        const drift=clamp((pose.x-c.cx)*readingArea.width*.000035*tuning.motion*(1-rest),-range,range);
        return {...shot,x:shot.x+drift,y:shot.y+frame.y,zoom:shot.zoom*amplitude,
          width:shot.width*amplitude,height:shot.height*amplitude,alpha:frame.alpha};
      });
    }):null;
    const fallback={x:w*.55,y:h*.45,zoom:zoom*pose.scale*amplitude,angle,cos:Math.cos(angle),sin:Math.sin(angle),worldX:pose.x,worldY:pose.y};
    const dust=backdrop(w,h,{...p,variant},pose,tuning);
    const event=sampleTrails({time,index:cueIndex,lines:p.lines,identity:identity+'|'+p.seek,
      paused:p.paused,quiet,seeking:p.seeking,detail:tuning.detail,energy:tuning.energy});
    const trails=paintTrails(event,time,area,p.light,tuning.hue,glow);
    let visible=0,hero=0,particles=0,tracked=null,wordProgress=null;const keep=new Set();
    for(let i=Math.max(0,index-2);i<=Math.min(lines.length-1,index+2);i++){
      const shot=shots?shots.find(view=>view.index===i):fallback;if(!shot)continue;
      ctx.save();ctx.translate(shot.x,shot.y);ctx.scale(shot.zoom,shot.zoom);ctx.rotate(shot.angle);ctx.translate(-shot.worldX,-shot.worldY);
      keep.add(i);const c=get(i),weight=shots?{active:shot.alpha,before:0,after:0}:presence(i,pose),ghost=1-weight.active;
      if(variant==='stanzas'&&weight.active>.01){
        ctx.strokeStyle=p.light?'#887457':'#d3af75';ctx.lineWidth=1.2;
        for(const guide of c.guides){
          ctx.globalAlpha=weight.active*(guide.lead?.31:.14)*textStrength;
          ctx.beginPath();ctx.moveTo(guide.x,guide.y);ctx.lineTo(guide.x+Math.min(guide.width,110),guide.y);ctx.stroke();
        }
        if(!quiet&&i===index&&!p.seeking)particles+=phraseParticles(c.bursts,time,tuning.detail,tuning.energy,(x,y,alpha,radius,streak,angle)=>{
          ctx.globalAlpha=alpha*weight.active*(1-rest*.85)*glow;
          ctx.fillStyle=streak?'#f4c984':p.light?'#826542':'#b6d9e8';
          if(streak){
            ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=radius*.62;ctx.lineCap='round';
            ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-Math.cos(angle)*radius*4,y-Math.sin(angle)*radius*4);ctx.stroke();
          }else{
            ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();
          }
        });
      }
      for(const g of c.glyphs){
        if(g.space)continue;
        const floating=!fit&&variant==='floating',gx=floating?c.cx+(g.x-c.cx)*(1+.5*ghost):g.x,gy=g.y;
        const dx=gx-shot.worldX,dy=gy-shot.worldY,sx=shot.x+(dx*shot.cos-dy*shot.sin)*shot.zoom,sy=shot.y+(dx*shot.sin+dy*shot.cos)*shot.zoom,screenSize=Math.max(g.size,g.advance)*shot.zoom*2;
        if(sx<-screenSize||sx>w+screenSize||sy<-screenSize||sy>h+screenSize)continue;
        const f=state(g,time,p.appearance,quiet,c.timed),entrance=['characters','mist','rise','fade','veil','phrase'].includes(p.appearance)?f.alpha:variant==='script'||variant==='floating'?.3+.7*f.alpha:.03+.97*f.alpha;
        const opacity=(weight.before*.28+weight.after*.075+weight.active*entrance)*(g.secondary||variant==='stanzas'&&!g.hero?.80:1)*textStrength;
        if(opacity<.01)continue;
        const liveText=g.readable||g.joined||g.rx>g.size*.83||g.ry>g.size*.83;
        const texture=liveText?null:sprite(g.text,p.light,variant,weight.active>.25),size=g.size*(1+(f.scale-1)*weight.active)*(floating?1+.5*ghost:1),box=size*160/96,kind=variant==='script'&&g.hero?'hero':'body';
        ctx.save();ctx.translate(gx,gy+f.y*weight.active);ctx.rotate(g.angle*Math.PI/180);ctx.globalAlpha=opacity;
        if(g.readable){
          paintReadableGlyph(g,f,p,variant,glow*weight.active);
          if(i===index&&f.sync>0&&f.sync<1)wordProgress={text:g.text,progress:f.sync};
        }else if(texture){
          if(!fit&&variant!=='floating'&&ghost>.01){ctx.globalAlpha=opacity*ghost*.65;ctx.drawImage(texture.images.outline,-box,-box,box*2,box*2);}
          ctx.globalAlpha=opacity;paintTexture(texture,kind,box,f.blur*weight.active);
          if(!quiet&&f.glow*weight.active*glow>.01){ctx.globalAlpha=opacity*f.glow*weight.active*glow*.5;ctx.drawImage(texture.images.hero,-box/2,-box/2,box,box);}
        }else{
          // The entry fade covers a bounded cold start; no burst of font rasterization.
          if(!liveText&&weight.active>.25)warmPending=true;
          ctx.font=fontCss(variant,size);ctx.direction=g.rtl?'rtl':'ltr';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=p.light?'#29312d':kind==='hero'?'#f5effa':variant==='script'?'#f2d35b':'#f5effa';ctx.fillText(g.text,0,0);
        }
        ctx.restore();visible++;if(g.hero)hero++;
        if(i===index&&time>=g.start)tracked={x:sx,y:sy,size:screenSize};
      }
      ctx.restore();
    }
    keep.add(index);keep.add(pose.from);keep.add(pose.to);
    for(const i of layouts.keys())if(!keep.has(i))layouts.delete(i);
    // Warm the next jacket of text within the same shared frame, never another RAF.
    if(!quiet&&!p.paused&&sprites.size<60)for(const g of get(Math.min(lines.length-1,index+1)).glyphs){if(rasterizedFrame>=2)break;if(!g.readable&&!g.space&&!g.joined&&!sprites.has(g.text))sprite(g.text,p.light,variant);}
    dirty=false;lastPaint=began;painted++;costMs=performance.now()-began;
    const current=get(index);
    stats={key,variant,appearance:p.appearance,font,section:p.section,rest,particles,dust,trails,
      tuning,wordProgress,rows:current.rowCount??current.guides?.length,index:pose.index,pose,visible,hero,tracked,
      layouts:layouts.size,timed:current.timed,width:cw,height:ch,light:p.light,fit,area:fit?area:null,shots};
  }
  Object.assign(api,{mount,sync,render,animating:()=>active&&warmPending,inspect:()=>({active,painted,...stats,costMs,sprites:sprites.size,textureBytes,layoutReads,rasterizedFrame,rasterizedTotal,baseBuilds,backingBytes:backing?.width*backing?.height*4||0,bridgeCopies,warmPending,transitioning:!!bridgeFade,ownRaf:false})});root.PVStage=api;
})(typeof window!=='undefined'?window:globalThis);

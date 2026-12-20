/* Ripple's deterministic pen timeline. Geometry is data, time comes from the song. */
(function (root) {
  'use strict';
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : a));
  const random = seed => { let n = seed >>> 0; return () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; }; };
  const seedOf = text => { let n = 2166136261; for (const ch of text) n = Math.imul(n ^ ch.codePointAt(0), 16777619); return n >>> 0; };
  const easing = t => { t = clamp(t); return t * t * (3 - 2 * t); };
  const words = new Intl.Segmenter(undefined,{granularity:'word'});
  const timingCache = new WeakMap();

  function timingFor(line, duration) {
    const cached = timingCache.get(line);
    if (cached && cached.words === line.words && cached.text === line.text && cached.duration === duration) return cached;
    const engine = root.ListeningEngine || require('./listening-engine');
    const sweep = engine.sweepPlan(line, {t:line.t + duration});
    let offset = 0, index = 0;
    const schedules = Array.from(line.text, character => {
      while (index + 1 < sweep.ranges.length && offset >= sweep.ranges[index].end) index++;
      const range = sweep.ranges[index];
      const from = engine.sweepTimeAt(range, offset);
      offset += character.length;
      return {from, to:engine.sweepTimeAt(range, offset, true)};
    });
    const timing = {text:line.text, words:line.words, duration, schedules, end:sweep.ranges.at(-1)?.endTime, timed:sweep.timed};
    timingCache.set(line, timing);
    return timing;
  }

  function emphasisFor(text){
    let offset=0,best=null;
    for(const word of words.segment(text)){
      const count=Array.from(word.segment).length;
      if(word.isWordLike&&count>=2&&(!best||count>best.count)){
        best={offset,count,text:word.segment};
      }
      offset+=count;
    }
    return best?.count===offset?null:best;
  }

  // Keep a stop with the word before it and the opening quote with the
  // first word inside it. Retain the original indices for timed lyrics.
  const closing=/^[，。、！？；：）》〉」』】〕”’….,!?;:)\]]/u;
  const opening=/[（《〈「『【〔“‘(\[]$/u;
  function writingUnits(text){
    const units=[];
    for(const part of text.split(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}，。、！？；：（）《》〈〉「」『』【】〔〕“”‘’…]|\s+)/u)){
      if(!part)continue;
      const last=units.at(-1);
      if(last?.trim()&&part.trim()&&(closing.test(part)||opening.test(last)))units[units.length-1]+=part;
      else units.push(part);
    }
    return units;
  }

  // Short quadratic joins round corners without turning sparse medians into loops.
  function rounded(points) {
    if (points.length < 3) return points.map(p => [...p]);
    const out = [[...points[0]]];
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i - 1], b = points[i], c = points[i + 1];
      const start = [b[0] * .82 + a[0] * .18, b[1] * .82 + a[1] * .18];
      const end = [b[0] * .82 + c[0] * .18, b[1] * .82 + c[1] * .18];
      out.push(start);
      for (let j = 1; j <= 4; j++) { const t = j / 4, u = 1 - t; out.push([u*u*start[0] + 2*u*t*b[0] + t*t*end[0], u*u*start[1] + 2*u*t*b[1] + t*t*end[1]]); }
    }
    out.push([...points.at(-1)]); return out;
  }

  // Sample arc length once. A fingertip bears down after landing, spends
  // longer in a bend and rolls away as it lifts. The same arc-length clock
  // drives the cleared ribbon, the headlight and direct seeks.
  function fingerContact(stroke) {
    const {length,width}=stroke;
    const steps=clamp(Math.ceil(length/Math.max(1,width*.32)),4,48);
    const samples=[];
    let elapsed=0;
    for(let i=0;i<=steps;i++){
      const u=i/steps,d=length*u;
      const [x,y]=point(stroke,d);
      const [ax,ay]=point(stroke,Math.max(0,d-width*.45));
      const [bx,by]=point(stroke,Math.min(length,d+width*.45));
      const inv=1/Math.max(.001,Math.hypot(bx-ax,by-ay));
      const nx=(ay-by)*inv,ny=(bx-ax)*inv;
      const last=samples.at(-1);
      const turn=last?clamp(1-last.nx*nx-last.ny*ny):0;
      if(last)elapsed+=1+turn*4.5;
      const press=.74+.26*easing(u/.17)-.52*easing((u-.71)/.29);
      const angle=.93+.09*Math.abs(nx)+.055*Math.sin(u*5.4+stroke.start);
      const radius=width*.5*press*angle*(1+.22*turn);
      samples.push({x,y,nx,ny,radius,d,elapsed});
    }
    for(const p of samples)p.elapsed/=elapsed;
    return samples;
  }

  function fingerDistance(stroke,fraction){
    const samples=stroke.contact;
    if(!samples||fraction<=0||fraction>=1)return fraction*stroke.length;
    let i=1;
    while(i<samples.length-1&&samples[i].elapsed<fraction)i++;
    const a=samples[i-1],b=samples[i];
    return a.d+(b.d-a.d)*((fraction-a.elapsed)/(b.elapsed-a.elapsed));
  }

  function plan(text, width, height, seed, glyph, options = {}) {
    const rnd = random(seed), chars = Array.from(text), rows = [[]];
    const wordStarts = new Set();
    let wordOffset = 0;
    for (const word of words.segment(text)) {
      if (wordOffset && word.isWordLike) wordStarts.add(wordOffset);
      wordOffset += Array.from(word.segment).length;
    }
    const maxSize=options.finger?92:74;
    const baseSize = options.size ?? Math.min(maxSize, height * .107 * (options.scale ?? 1), chars.length > 60 ? 46 : maxSize);
    const eastAsian=/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{P}\s]+$/u.test(text);
    const vertical=!!options.vertical&&eastAsian;
    const maxWidth = vertical?height*.45:width*.61; let rowWidth = 0, textIndex = 0;
    const tokens = writingUnits(text);
    const emphasis=options.emphasize?emphasisFor(text):null;
    const mixed=!!options.mixed&&eastAsian&&chars.length>=4&&chars.length<=17&&emphasis?.count>=2&&emphasis.count<=3;
    const size=mixed?Math.min(baseSize,width*.74/(chars.length-emphasis.count+2.7),height*.52/(emphasis.count*1.5)):baseSize;
    for (const token of tokens) {
      const letters = Array.from(token).map(ch => {
        const g=glyph(ch),index=textIndex++;
        const accent=emphasis&&index>=emphasis.offset&&index<emphasis.offset+emphasis.count;
        const glyphSize=accent?size*(mixed?1.43:1.29):size;
        return {ch,g,textIndex:index,size:glyphSize,advance:glyphSize*g.advance};
      });
      const tokenWidth = letters.reduce((v, it) => v + it.advance, 0);
      if (rowWidth && rowWidth + tokenWidth > maxWidth) { rows.push([]); rowWidth = 0; }
      for (const it of letters) {
        if (!rowWidth && !it.ch.trim()) continue;
        if (rowWidth && rowWidth + it.advance > maxWidth) { rows.push([]); rowWidth = 0; }
        rows.at(-1).push(it); rowWidth += it.advance;
      }
    }
    // A short lyric belongs to one gesture. Give it up to 15% tighter
    // sizing before breaking its last character onto an empty pane. For
    // longer lines keep the last word with its neighbour where it fits.
    if(options.finger&&eastAsian&&!mixed&&!vertical&&rows.length>1){
      const widthOf=row=>row.reduce((sum,it)=>sum+it.advance,0);
      const finalRow=rows.at(-1),prior=rows.at(-2);
      const total=widthOf(prior)+widthOf(finalRow);
      if(rows.length===2&&options.size===undefined&&total<=maxWidth/.85){
        return plan(text,width,height,seed,glyph,{...options,size:size*maxWidth/total*.998});
      }
      if(finalRow.length===1&&prior.length>=4&&finalRow[0].ch.trim()){
        const split=prior.findLastIndex(it=>wordStarts.has(it.textIndex));
        const take=split>=Math.ceil(prior.length/2)?split:prior.length-1;
        const kept=prior.slice(take);
        if(!closing.test(kept[0].ch)&&!opening.test(prior[take-1].ch)&&widthOf(kept)+widthOf(finalRow)<=maxWidth)
          finalRow.unshift(...prior.splice(take));
      }
    }
    const totalHeight = rows.length * size * 1.42;
    if (rows.length > 4 || totalHeight > height * .53) {
      const ratio = Math.min(.98, 4 / rows.length, height * .53 / totalHeight);
      return plan(text, width, height, seed, glyph, {...options,size:size*ratio});
    }
    const places = options.finger?[[.22,.24],[.32,.48],[.29,.21],[.19,.42]]:[[.24,.25],[.29,.54],[.25,.44],[.27,.31]];
    const slot = options.slot ?? seed % places.length, at = places[((slot % places.length) + places.length) % places.length];
    const y = mixed?height*.23:vertical?height*.19:Math.min(height * at[1], height * .73 - totalHeight);
    let cursor = 0; const strokes = [], glyphs = []; let glyphIndex = 0;
    const x0 = width * (mixed?.19:vertical?.68:at[0]), angle = (rnd() - .5) * .033;
    let right=x0;
    let bottom=y+totalHeight;
    rows.forEach((row, ri) => {
      const indent = ri ? (options.emphasize?ri%2*.55:(rnd()-.25)*.65)*size : 0;
      let x = x0 + indent;
      for (const it of row) {
        if (wordStarts.has(it.textIndex)) cursor += .55;
        let gy = vertical?y+x-x0:y+ri*size*1.42+(size-it.size)*.80;
        let gx = vertical?x0-ri*size*1.42:x;
        if(mixed){
          const relative=it.textIndex-emphasis.offset;
          if(relative<0){
            gx=x0+it.textIndex*size;
          }else if(relative<emphasis.count){
            gx=x0+(emphasis.offset+.65)*size;
            gy=y+relative*it.size*1.03;
          }else{
            gx=x0+(emphasis.offset+2.5+relative-emphasis.count)*size;
            gy=y+size*(emphasis.count===2?1.42:2.55);
          }
          right=Math.max(right,gx+it.size);
          bottom=Math.max(bottom,gy+it.size);
        }
        gy+=(rnd()-.5)*size*.035;
        const scale = 1 + (rnd() - .5) * .065, shear = (rnd() - .5) * .075;
        const start = cursor, count = it.g.strokes.length;
        for (const raw of it.g.strokes) {
          const points = rounded(raw).map(([px, py]) => [gx + (px + (py - .5) * shear) * it.size * scale, gy + py * it.size * scale + (gx - x0) * angle]);
          let length = 0; const cumulative = [0];
          for (let i = 1; i < points.length; i++) { length += Math.hypot(points[i][0] - points[i-1][0], points[i][1] - points[i-1][1]); cumulative.push(length); }
          if (length < .2) continue;
          const weight = Math.sqrt(length / Math.max(1,size)) * .75 + .32;
          const finger=options.finger&&options.font==='finger'&&!options.fontFamily;
          const widthScale=finger?.079:options.finger?.092:.065;
          const stroke={points, cumulative, length, start:cursor, weight, glyph:glyphIndex, width:it.size*widthScale*clamp(Math.sqrt(8/Math.max(1,count)),.58,1)*(.92+rnd()*.16)};
          if(finger&&(it.g.source==='ordered'||it.g.source==='hand'))stroke.contact=fingerContact(stroke);
          strokes.push(stroke);
          cursor += weight + .11; // A lifted finger has a small, visible pause.
        }
        glyphs.push({ch:it.ch, textIndex:it.textIndex, start, end:cursor, source:it.g.source,
          ...(options.fontFamily&&it.ch.trim()?{x:gx,y:gy+(gx-x0)*angle,scale:it.size*scale,shear}:null)});
        cursor += it.ch.trim() ? .16 : .38; x += it.advance; glyphIndex++;
      }
      if(vertical)bottom=Math.max(bottom,y+x-x0);
      else if(!mixed)right=Math.max(right,x);
    });
    return {strokes,glyphs,fingerStrokes:strokes.reduce((n,s)=>n+Number(!!s.contact),0),
      fontFamily:options.fontFamily,length:Math.max(.001,cursor),rows:rows.length,size,slot,vertical,mixed,emphasis:emphasis?.text,
      bounds:{left:vertical?x0-totalHeight+size:x0,top:y,right:vertical?x0+size*1.25:right,bottom}};
  }

  function reveal(plan, line, mediaTime, duration, pace = 1, mode = 'write') {
    const elapsed = mediaTime - (line?.t || 0), time = Math.max(.08, duration);
    // On untimed Chinese lines, give a complex character time to turn
    // through its strokes. Leave a reading pause before the next cue.
    const natural=!!plan.fingerStrokes&&!line?.words?.length&&mode!=='appear';
    const weight=natural?plan.glyphs.length*.102+plan.fingerStrokes*.061:0;
    const writeDuration = Math.min(time*(natural?.76:.86), Math.max(1.1,plan.glyphs.length*.2,weight)*clamp(pace,.4,2));
    const progress = clamp(elapsed / writeDuration);
    const timing = !natural && mode !== 'appear' && line?.text ? timingFor(line, line.words?.length ? time : writeDuration) : null;
    const schedules = timing?.schedules;
    let tip=null,complete=0,activeTip=null;
    const segments=plan.strokes.map(stroke=>{
      let p,endTime=(line?.t||0)+writeDuration*(stroke.start+stroke.weight)/plan.length;
      const g=plan.glyphs[stroke.glyph],schedule=schedules?.[g.textIndex];
      if(schedule) {
        const span=Math.max(.001,schedule.to-schedule.from);
        const gp=clamp((mediaTime-schedule.from)/span);
        p=clamp((g.start+gp*(g.end-g.start)-stroke.start)/stroke.weight);
        endTime=schedule.from+span*(stroke.start+stroke.weight-g.start)/(g.end-g.start);
      }
      else p=clamp((progress*plan.length-stroke.start)/stroke.weight);
      if(mode==='appear')p=elapsed>0?1:0;
      const distance=fingerDistance(stroke,easing(p));
      if(p>=1){complete++;tip=[...stroke.points.at(-1)];}
      if(p>0&&p<1)activeTip=point(stroke,distance);
      return {stroke,distance,progress:p,endTime};
    });
    const age = Math.max(0,Number.isFinite(timing?.end)?mediaTime-timing.end:elapsed-writeDuration);
    return {segments,progress,timed:!!timing?.timed,tip:activeTip||tip,complete,age,mediaTime,alpha:mode==='appear'?easing(progress):1};
  }

  function point(stroke,distance) {
    const {points,cumulative}=stroke; let i=1;
    while(i<cumulative.length-1&&cumulative[i]<distance)i++;
    const a=points[i-1],b=points[i],q=clamp((distance-cumulative[i-1])/Math.max(.001,cumulative[i]-cumulative[i-1]));
    return [a[0]+(b[0]-a[0])*q,a[1]+(b[1]-a[1])*q];
  }
  // Pointer positions are normalized to the glass. Pressure, spacing and
  // tip width are measured in CSS pixels so a narrow pane keeps a round tip.
  const traceLimit=512,traceLife=8.4;
  function wipePoint(list,contact,event,rect,clock,end=false){
    if(!(rect.width>0&&rect.height>0&&Number.isFinite(clock)))return false;
    const x=(event.clientX-rect.left)/rect.width,y=(event.clientY-rect.top)/rect.height;
    if(!(x>=0&&x<=1&&y>=0&&y<=1)){contact.gap=true;return false;}
    const head=list.at(-1),join=!contact.gap&&head?.contact===contact;
    const px=x*rect.width,py=y*rect.height;
    const d=join?Math.hypot(px-head.x*rect.width,py-head.y*rect.height):0;
    if(join&&d<2.1&&!end)return false;
    if(join&&d<1.2&&end){
      list[list.length-1]={...head,lift:true};
      return true;
    }
    const ms=Number(event.timeStamp)||0,dt=join?clamp(ms-head.ms,4,96):16;
    const pressure=event.pointerType==='pen'&&event.pressure>0?clamp(event.pressure):.56;
    const velocity=join?head.velocity*.57+d/dt*.43:0;
    const travel=join?head.travel+d:0;
    const weight=.59+.82*pressure-.24*clamp(velocity/1.18);
    const radius=(weight*(.68+.32*easing(travel/23)))*clamp(rect.height*.014,6,14);
    const mark=!join||Math.floor(travel/56)>Math.floor(head.travel/56);
    list.push({x,y,t:clock,ms,velocity,travel,contact,start:!join,lift:end,mark,
      radius:join?.42*radius+.58*head.radius:radius});
    contact.gap=false;
    if(list.length>traceLimit)list.splice(0,list.length-traceLimit);
    return true;
  }
  function paintWipes(ctx,list,clock,w,h,width,height){
    if(!list.length||!(width>0&&height>0))return;
    ctx.save();ctx.scale(w/width,h/height);
    ctx.strokeStyle='#fff';ctx.fillStyle='#fff';ctx.lineCap='round';ctx.lineJoin='round';
    const paths=new Map();
    for(let i=0;i<list.length;i++){
      const a=list[i],prev=i&&!a.start?list[i-1]:a,b=list[i+1];
      const next=b&&!b.start?b:a;
      const strength=1-easing((clock-a.t-2.3)/(traceLife-2.3));
      if(strength<.005)continue;
      const px=a.x*width,py=a.y*height;
      const widthPx=Math.max(3,Math.round(2*a.radius*(a.lift&&a.travel>5?.62:1)));
      const opacity=Math.round(strength*19)/20;
      if(prev===a&&next===a){
        ctx.globalAlpha=opacity;ctx.beginPath();ctx.arc(px,py,widthPx*.5,0,Math.PI*2);ctx.fill();
        continue;
      }
      const key=widthPx*100+Math.round(opacity*20);
      let path=paths.get(key);
      if(!path){
        path={shape:new Path2D(),opacity,widthPx};
        paths.set(key,path);
      }
      path.shape.moveTo((prev.x*width+px)*.5,(prev.y*height+py)*.5);
      path.shape.quadraticCurveTo(px,py,(px+next.x*width)*.5,(py+next.y*height)*.5);
    }
    for(const {shape,opacity,widthPx} of paths.values()){
      ctx.lineWidth=widthPx;ctx.globalAlpha=opacity;ctx.stroke(shape);
    }
    ctx.restore();
  }

  const api={clamp,seedOf,rounded,plan,reveal,point,emphasisFor,wipePoint,paintWipes,traceLife,traceLimit};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.NarrativePen=api;
})(typeof window==='object'?window:globalThis);

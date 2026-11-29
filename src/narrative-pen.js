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
    const tokens = String(text).match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+|\s+/gu) || [];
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
          const widthScale=options.finger? .092 : .065;
          strokes.push({points, cumulative, length, start:cursor, weight, glyph:glyphIndex, width:it.size*widthScale*clamp(Math.sqrt(8/Math.max(1,count)),.58,1)*(.92+rnd()*.16)});
          cursor += weight + .11; // A lifted finger has a small, visible pause.
        }
        glyphs.push({ch:it.ch, textIndex:it.textIndex, start, end:cursor, source:it.g.source,
          ...(options.fontFamily&&it.ch.trim()?{x:gx,y:gy+(gx-x0)*angle,scale:it.size*scale,shear}:null)});
        cursor += it.ch.trim() ? .16 : .38; x += it.advance; glyphIndex++;
      }
      if(vertical)bottom=Math.max(bottom,y+x-x0);
      else if(!mixed)right=Math.max(right,x);
    });
    return {strokes,glyphs,fontFamily:options.fontFamily,length:Math.max(.001,cursor),rows:rows.length,size,slot,vertical,mixed,emphasis:emphasis?.text,
      bounds:{left:vertical?x0-totalHeight+size:x0,top:y,right:vertical?x0+size*1.25:right,bottom}};
  }

  function reveal(plan, line, mediaTime, duration, pace = 1, mode = 'write') {
    const elapsed = mediaTime - (line?.t || 0), time = Math.max(.08, duration);
    const writeDuration = Math.min(time*.86, Math.max(1.1,plan.glyphs.length*.2)*clamp(pace,.4,2));
    const progress = clamp(elapsed / writeDuration);
    const timing = mode !== 'appear' && line?.text ? timingFor(line, line.words?.length ? time : writeDuration) : null;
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
      const distance=easing(p)*stroke.length;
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
  const api={clamp,seedOf,rounded,plan,reveal,point,emphasisFor};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.NarrativePen=api;
})(typeof window==='object'?window:globalThis);

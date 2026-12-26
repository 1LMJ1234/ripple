/* Presentation math only. The existing media engine remains the single clock. */
(function(root){
  'use strict';
  const clamp=n=>Math.max(0,Math.min(1,n));
  const ease=n=>{n=clamp(n);return n*n*(3-2*n);};
  const cameraEase=n=>{n=clamp(n);return n*n*n*(n*(n*6-15)+10);};
  const unitCache=new Map();
  const inkCache=new WeakMap();
  const overlapCache=new WeakMap();
  const wordSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'word'}):null;
  const glyphSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  const rtlLetter=/[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u;
  function wallLayout(count,width=1440,completeRows=false){
    const columns=Math.max(1,Math.min(count,Math.ceil(width/260))),size=count===1?Math.min(480,width*.7):Math.max(180,Math.min(320,width/columns));
    const slots=completeRows&&count>1?Math.ceil(count/columns)*columns:count;
    return Array.from({length:slots},(_,i)=>({index:i,block:Math.floor(i/columns),x:(i%columns)*size,y:Math.floor(i/columns)*size,width:size,height:size}));
  }
  function spatialIndex(rects,cell=320,padding=20){
    const buckets=new Map();let width=0,height=0;
    rects.forEach((r,i)=>{width=Math.max(width,r.x+r.width);height=Math.max(height,r.y+r.height);for(let y=Math.floor(r.y/cell);y<=Math.floor((r.y+r.height)/cell);y++)for(let x=Math.floor(r.x/cell);x<=Math.floor((r.x+r.width)/cell);x++){const key=x+':'+y;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(i);}});
    width+=padding;height+=padding;
    function query(box){const found=new Set();for(let y=Math.floor(box.y/cell);y<=Math.floor((box.y+box.height)/cell);y++)for(let x=Math.floor(box.x/cell);x<=Math.floor((box.x+box.width)/cell);x++)for(const i of buckets.get(x+':'+y)||[])found.add(i);return [...found].filter(i=>{const r=rects[i];return r.x+r.width>=box.x&&r.x<=box.x+box.width&&r.y+r.height>=box.y&&r.y<=box.y+box.height;});}
    function periodic(box){if(!rects.length)return [];const result=[];for(let y=Math.floor(box.y/height);y<=Math.floor((box.y+box.height)/height);y++)for(let x=Math.floor(box.x/width);x<=Math.floor((box.x+box.width)/width);x++){const dx=x*width,dy=y*height;for(const i of query({...box,x:box.x-dx,y:box.y-dy}))result.push({...rects[i],index:i,x:rects[i].x+dx,y:rects[i].y+dy,tile:x+':'+y});}return result;}
    return {query,periodic,width,height,buckets:buckets.size};
  }
  function units(text,kind='characters'){
    const key=kind+'|'+text;if(unitCache.has(key))return unitCache.get(key);
    const segmenter=kind==='words'?wordSegmenter:glyphSegmenter;
    const result=segmenter?Array.from(segmenter.segment(text),item=>item.segment):kind==='words'?text.split(/(\s+)/u):Array.from(text);
    if(unitCache.size>=128)unitCache.delete(unitCache.keys().next().value);unitCache.set(key,Object.freeze(result));return result;
  }
  function textDirection(text){
    const first=text.match(/\p{L}/u)?.[0];
    return first&&rtlLetter.test(first)?'rtl':'ltr';
  }
  const isInk=kind=>kind==='veil'||kind==='phrase';
  const cjk=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  const closingPunctuation=/^[\p{Pe}\p{Pf}、。！？；，：,.!?;:%]+$/u;
  function indexAt(lines,time){
    let left=0,right=lines.length;
    while(left<right){
      const center=(left+right)>>>1;
      if(lines[center].t<=time)left=center+1;
      else right=center;
    }
    return left-1;
  }
  function cuePeers(lines,index,limit=2){
    const cue=lines[index];
    if(!cue||lines[index-1]?.t!==cue.t)return [];
    const peers=[],seen=new Set([cue.text?.trim()]);
    for(let i=index-1;i>=0&&lines[i].t===cue.t&&peers.length<limit;i--){
      const text=lines[i].text?.trim();
      if(text&&!seen.has(text)){seen.add(text);peers.unshift(i);}
    }
    return peers;
  }
  function cueTail(lines,index){
    const cue=lines[index];
    if(!cue||lines[index-1]?.t!==cue.t)return cue;
    let tail=cue,end=cue.words?.at(-1)?.endTime??-Infinity;
    if(!Number.isFinite(end))end=-Infinity;
    for(let i=index-1;i>=0&&lines[i].t===cue.t;i--){
      const candidate=lines[i].words?.at(-1)?.endTime;
      if(Number.isFinite(candidate)&&candidate>end){tail=lines[i];end=candidate;}
    }
    return tail;
  }
  // Share natural word boundaries between the DOM proof and canvas. Each
  // weight belongs to the space before a token, never to the audio clock.
  function breakWeights(tokens){
    const n=tokens.length;
    const stops=new Set();
    let offset=0;
    for(const word of units(tokens.join(''),'words')){
      offset+=word.length;
      stops.add(offset);
    }
    const penalty=new Float64Array(n+1);
    offset=0;
    for(let i=1;i<n;i++){
      const left=tokens[i-1],right=tokens[i];
      offset+=left.length;
      if(closingPunctuation.test(right)||/[\p{Ps}\p{Pi}]$/u.test(left))penalty[i]=4;
      else if(/^\s/u.test(right))penalty[i]=1.2;
      else if(!stops.has(offset))penalty[i]=.52;
      else if(/[、，。；：？！,.;:!?]$/u.test(left))penalty[i]=-.11;
      else if(/^[的地得了着过吗呢吧啊]/u.test(right)||/[的把被在与和向]$/u.test(left))penalty[i]=.16;
    }
    return penalty;
  }
  function readingGroups(tokens){
    const weights=breakWeights(tokens),groups=[];
    for(let i=0;i<tokens.length;i++){
      const token=tokens[i];
      // Each whitespace span is an independent layout opportunity.
      if(i&&weights[i]>=.5&&token.trim()&&tokens[i-1].trim())groups.at(-1).push(token);
      else groups.push([token]);
    }
    return groups;
  }
  // Return exclusive indices. A break is a layout decision, never a new
  // timing range. Joining scripts, emoji and timed syllables stay intact.
  function lineEnds(tokens,advances,width){
    const n=tokens.length;
    if(!n)return [];
    const prefix=new Float64Array(n+1);
    for(let i=0;i<n;i++)prefix[i+1]=prefix[i]+advances[i];
    if(prefix[n]<=width)return [n];
    const penalty=breakWeights(tokens.map(item=>item.text));
    const cost=new Float64Array(n+1),next=new Uint32Array(n);
    const limit=Math.max(.01,width);
    let end=n;
    for(let i=n-1;i>=0;i--){
      while(end>i+1&&prefix[end]-prefix[i]>limit)end--;
      // A malformed or exceptionally long cue must still have bounded
      // layout work. No cut is permitted inside one measured token.
      const start=Math.max(i+1,end-63);
      let best=Infinity;
      for(let j=end;j>=start;j--){
        const gap=1-(prefix[j]-prefix[i])/limit;
        const score=.72+gap*gap+penalty[j]+cost[j];
        if(score<best){best=score;next[i]=j;}
      }
      cost[i]=best;
    }
    const ends=[];
    for(let i=0;i<n;){i=next[i]||i+1;ends.push(i);}
    return ends;
  }
  function phraseGroups(text,timed){
    const phrases=[];
    let prefix='',offset=0,timingIndex=0,previousTiming=-1;
    for(const segment of units(text,'words')){
      const at=offset;offset+=segment.length;
      while(timingIndex<timed.length-1&&at>=timed[timingIndex].end)timingIndex++;
      if(/^[\p{Ps}\p{Pi}]+$/u.test(segment)){prefix+=segment;continue;}
      const last=phrases.at(-1);
      const adjacentCjk=!prefix&&last&&cjk.test(last)&&cjk.test(segment)&&/^\p{L}+$/u.test(last+segment);
      const sameCue=timed.length&&previousTiming===timingIndex;
      const pair=adjacentCjk&&last.length===1&&segment.length===1&&
        (!timed.length||timed[timingIndex].startTime-timed[previousTiming]?.endTime<.22);
      if(!prefix&&last&&!/^\s+$/u.test(last)&&(closingPunctuation.test(segment)||adjacentCjk&&last.length+segment.length<=4&&(sameCue||pair))){
        phrases[phrases.length-1]+=segment;
      }else{
        phrases.push(prefix+segment);prefix='';
      }
      previousTiming=timingIndex;
    }
    if(prefix)phrases.push(prefix);
    return phrases.map(phrase=>cjk.test(phrase)?units(phrase):[phrase]);
  }
  function timedOffsets(text,words){
    if(!Array.isArray(words)||!words.length)return [];
    let compact='';
    const offsets=[];
    for(const match of text.matchAll(/\S/gu)){
      compact+=match[0];
      for(let i=0;i<match[0].length;i++)offsets.push(match.index+i);
    }
    const timed=[];
    let cursor=0;
    const isGap=value=>!/[\p{L}\p{N}\p{M}]/u.test(value);
    for(const word of words){
      if(typeof word?.text!=='string'||!Number.isFinite(word.startTime)||!Number.isFinite(word.endTime)||word.endTime<word.startTime)return [];
      const token=word.text.replace(/\s/gu,'');
      if(!token)continue;
      const at=compact.indexOf(token,cursor);
      if(at<0||!isGap(compact.slice(cursor,at)))return [];
      cursor=at+token.length;
      if (word.startTime < (timed.at(-1)?.startTime ?? -Infinity)) return [];
      timed.push({at:offsets[at],end:offsets[cursor-1]+1,startTime:word.startTime,endTime:word.endTime});
    }
    return isGap(compact.slice(cursor))?timed:[];
  }
  // A short, silent replay of the selected line. Preserve the provider's
  // relative pace and rests on a separate clock. Plain lines stay untimed.
  function previewCue(line,duration=2.8){
    const text=line?.text||'',cue={text,t:0};
    const ranges=timedOffsets(text,line?.words);
    if(!ranges.length||!Number.isFinite(duration)||duration<=0)return cue;
    const start=ranges[0].startTime;
    const span=ranges.reduce((end,word)=>Math.max(end,word.endTime),start)-start;
    if(!Number.isFinite(span)||span<.001)return cue;
    const scale=duration*.86/span;
    cue.words=ranges.map(word=>({
      text:text.slice(word.at,word.end),
      startTime:(word.startTime-start)*scale,
      endTime:(word.endTime-start)*scale
    }));
    return cue;
  }
  function wordsOverlap(first,second,from,minimum){
    let a=0,b=0,edge=from,duration=0;
    while(a<first.length&&b<second.length){
      const left=first[a],right=second[b];
      const start=Math.max(left.startTime,right.startTime,edge),end=Math.min(left.endTime,right.endTime);
      if(end>start){
        duration+=end-start;
        if(duration>=minimum)return true;
        edge=end;
      }
      if(left.endTime<=right.endTime)a++;
      else b++;
    }
    return false;
  }
  function vocalOverlaps(lines){
    if(overlapCache.has(lines))return overlapCache.get(lines);
    const pairs=new Map(),lanes=new Map(),minimum=.18;
    let previous=[];
    for(let first=0;first<lines.length;){
      const time=lines[first]?.t;
      let index=first;
      while(index+1<lines.length&&lines[index+1]?.t===time)index++;
      first=index+1;
      if(!Number.isFinite(time))continue;
      const line=lines[index];
      previous=previous.filter(voice=>voice.end-time>=minimum);
      // Equal-start groups use their own original voices. Never borrow a third.
      if(cuePeers(lines,index,1).length){previous=[];continue;}
      const text=line.text?.trim();
      if(!text)continue;
      const words=timedOffsets(line.text,line.words);
      if(!words.length)continue;
      const start=Math.max(line.t,words[0].startTime),end=words.at(-1).endTime;
      if(end-start<minimum)continue;
      const peer=previous.filter(voice=>voice.text!==text&&
        Math.min(end,voice.end)-Math.max(start,voice.start)>=minimum&&
        wordsOverlap(voice.words,words,Math.max(start,voice.start),minimum))
        .reduce((latest,voice)=>!latest||voice.index>latest.index?voice:latest,null);
      if(peer){
        const lane=lanes.get(peer.index)??0;
        lanes.set(peer.index,lane);
        lanes.set(index,1-lane);
        pairs.set(index,{peer:peer.index,until:Math.min(peer.end,end),survivor:peer.end>end?peer.index:index});
      }
      // Keep the two longest still-singing candidates across quick interjections.
      if(!previous.some(voice=>voice.text===text&&voice.end>end)){
        previous=previous.filter(voice=>voice.text!==text);
        previous.push({index,start,end,text,words});
        previous.sort((a,b)=>b.end-a.end||b.index-a.index);
        previous.length=Math.min(previous.length,2);
      }
    }
    const plan={pairs,lanes};
    overlapCache.set(lines,plan);
    return plan;
  }
  function vocalIndices(lines,index,time){
    if(!lines[index])return [];
    const pair=vocalOverlaps(lines).pairs.get(index);
    if(pair)return time<pair.until?[pair.peer,index]:[pair.survivor];
    return [...cuePeers(lines,index,1),index];
  }
  function cuePacing(line,next){
    const start=Number.isFinite(line?.t)?line.t:0;
    const duration=Number.isFinite(next?.t)?Math.max(0,next.t-start):6;
    return {duration,compact:duration<.26,instant:duration<.10};
  }
  const sweepCache = new WeakMap();
  function positions(text,at=0){
    const boundaries=[at];
    for(const glyph of units(text))boundaries.push(boundaries.at(-1)+glyph.length);
    return boundaries;
  }
  function positionAlong(boundaries,offset){
    const last=boundaries.length-1;
    if(last<1||offset<=boundaries[0])return 0;
    if(offset>=boundaries[last])return 1;
    let left=0,right=last;
    while(left+1<right){
      const center=(left+right)>>>1;
      if(boundaries[center]<=offset)left=center;
      else right=center;
    }
    return (left+(offset-boundaries[left])/(boundaries[right]-boundaries[left]))/last;
  }
  function sweepPlan(line, next) {
    const text = line.text || '';
    const start = Number.isFinite(line.t) ? line.t : 0;
    const {duration, instant} = cuePacing(line, next);
    const cached = sweepCache.get(line);
    if (cached?.text === text && cached.words === line.words && cached.start === start && cached.duration === duration) return cached;
    const matched = timedOffsets(text, line.words);
    // A lone matched range covers the lyric's words, since timedOffsets already checks both margins.
    const singleBlock = matched.length === 1 && units(text).filter(unit=>/[\p{L}\p{N}]/u.test(unit)).length>1;
    const direction = textDirection(text);
    const ranges = [];
    let offset = 0, splitIndex = 0;
    for (const token of units(text, 'words')) {
      // Joining scripts stay in full words. East Asian text can wrap between graphemes.
      const joining = rtlLetter.test(token);
      while (splitIndex < matched.length && matched[splitIndex].end <= offset) splitIndex++;
      const timedBoundary = !singleBlock && matched[splitIndex]?.end < offset + token.length;
      const breaks = !joining && (cjk.test(token) || token.length > 18 || timedBoundary);
      for (const fragment of breaks ? units(token) : [token]) {
        const end = offset + fragment.length;
        ranges.push({text:fragment, at:offset, end, boundaries:positions(fragment,offset)});
        offset = end;
      }
    }
    const weights = ranges.map(({text}) => /^\s+$/u.test(text) ? .12 :
      /[\p{L}\p{N}\p{M}]/u.test(text) ? units(text).length : .3);
    const weight = weights.reduce((sum, item) => sum + item, 0);
    let head = singleBlock ? matched[0].startTime : start;
    const span = singleBlock ? matched[0].endTime - head : Math.min(duration, Math.max(2.4, 1.1 + weight * .39));
    const timingBounds=matched.map(cue=>positions(text.slice(cue.at,cue.end),cue.at));
    const cueTime=(index,at)=>{
      const cue=matched[index];
      return cue.startTime+(cue.endTime-cue.startTime)*positionAlong(timingBounds[index],at);
    };
    let cueIndex = 0;
    for (const [index, item] of ranges.entries()) {
      if (!matched.length || singleBlock) {
        item.startTime = head;
        head += (weights[index] / weight) * span;
        item.endTime = head;
        continue;
      }
      while (cueIndex + 1 < matched.length && item.at >= matched[cueIndex].end) cueIndex++;
      const firstTime = cueTime(cueIndex,item.at);
      // A provider may time several pieces inside one joining word.
      let tail = cueIndex;
      while (tail + 1 < matched.length && matched[tail + 1].at < item.end) tail++;
      item.startTime = firstTime;
      item.endTime = cueTime(tail,item.end);
      if (tail > cueIndex) {
        item.parts = matched.slice(cueIndex, tail + 1).map((part,index) => {
          const start = Math.max(part.at, item.at), end = Math.min(part.end, item.end);
          return {from:positionAlong(item.boundaries,start),to:positionAlong(item.boundaries,end),
            startTime:cueTime(cueIndex+index,start),endTime:cueTime(cueIndex+index,end)};
        });
      }
    }
    const plan = {text, start, duration, instant, direction, words:line.words,
      timed:matched.length > 0 && !singleBlock, ranges, tokens:ranges.map(item => item.text)};
    sweepCache.set(line, plan);
    return plan;
  }
  function sweepProgress(item, time) {
    if (item.parts) {
      const active = item.parts.find(part => time < part.endTime);
      return active ? active.from + (active.to - active.from) * sweepProgress(active, time) : 1;
    }
    return item.endTime > item.startTime
      ? clamp((time - item.startTime) / (item.endTime - item.startTime))
      : Number(time >= item.startTime);
  }
  function sweepTimeAt(item, offset, endBoundary = false) {
    const fraction = item.boundaries ? positionAlong(item.boundaries,offset)
      : clamp((offset-item.at)/Math.max(1,item.end-item.at));
    return sweepTimeForProgress(item,fraction,endBoundary);
  }
  // A shaped word can have several authored syllables with silence between
  // them. Pixel positions and grapheme boundaries share this inverse clock.
  function sweepTimeForProgress(item, fraction, endBoundary = false) {
    if (!item.parts) return item.startTime + fraction * (item.endTime - item.startTime);
    const part = item.parts.find(part => endBoundary ? fraction <= part.to : fraction < part.to) || item.parts.at(-1);
    const progress = clamp((fraction - part.from) / Math.max(.001, part.to - part.from));
    return part.startTime + progress * (part.endTime - part.startTime);
  }
  function paintSweep(span, progress) {
    const value = (progress * 100).toFixed(1) + '%';
    if (span.style.getPropertyValue('--sung') !== value) span.style.setProperty('--sung', value);
  }
  function inkPlan(line,next,kind='veil'){
    const text=line.text||'',start=line.t||0,{duration,compact}=cuePacing(line,next),end=start+Math.max(.001,duration);
    const style=kind==='phrase'?'phrase':'veil',plans=inkCache.get(line)||{};
    const cached=plans[style];
    if(cached?.text===text&&cached.start===start&&cached.end===end&&cached.words===line.words)return cached;
    const timedWords=timedOffsets(text,line.words),timed=timedWords.length>0;
    const direction=textDirection(text),groups=style==='phrase'?phraseGroups(text,timedWords):null;
    // Keep joining scripts shaped as whole words and keep lyric tokens in logical order.
    const tokens=groups?.flat()||units(text,rtlLetter.test(text)?'words':'characters');
    const window=Math.min(1.6,(end-start)*(compact?.58:.66));
    let offset=0,wordIndex=0;
    const cues=tokens.map((token,i)=>{
      const at=offset;offset+=token.length;
      if(!timed)return {start:start+window*i/Math.max(1,tokens.length-1),duration:Math.min(.37,(end-start)*(compact?.24:.34))};
      while(wordIndex<timedWords.length-1&&at>=timedWords[wordIndex].end)wordIndex++;
      const word=timedWords[wordIndex],span=word.endTime-word.startTime;
      if(style==='phrase'&&closingPunctuation.test(token)&&at<word.at&&wordIndex>0){
        const previous=timedWords[wordIndex-1];
        return {start:Math.max(previous.startTime,previous.endTime-.16),duration:.19};
      }
      const fraction=clamp((at-word.at)/Math.max(1,word.end-word.at));
      const motion=Math.min(.48,Math.max(.16,span*.78));
      return {start:Math.min(end-.025,word.startTime+fraction*Math.max(0,span-motion)),duration:motion,wordStart:word.startTime,wordEnd:word.endTime};
    });
    if(compact&&timed){
      const tail=(end-start)*.18;
      for(const cue of cues){
        cue.start=Math.max(start,Math.min(end-tail*2,cue.start));
        cue.duration=Math.min(cue.duration,end-tail-cue.start);
      }
    }
    if(groups){
      let index=0;
      for(const group of groups){
        const groupStart=cues[index].start;
        for(let i=0;i<group.length;i++)cues[index++].groupStart=groupStart;
      }
    }
    const plan={text,start,end,words:line.words,tokens,groups,direction,cues,timed};
    plans[style]=plan;inkCache.set(line,plans);
    return plan;
  }
  function inkEnvelope(elapsed,duration,reduced=false,groupElapsed=null,tempo=1){
    const p=reduced?1:ease(elapsed/Math.max(.05*tempo,duration));
    const light=reduced?0:ease(elapsed/(.13*tempo))*(1-ease((elapsed/tempo-.14)/.57));
    if(groupElapsed!==null){
      const rise=reduced?1:ease((groupElapsed/tempo+.09)/.38);
      return {alpha:.37+.22*rise+.41*p,blur:1.25*(1-p),y:4.3*(1-rise)+1.2*(1-p),glow:.47*light,edge:true};
    }
    return {alpha:.43+.57*p,blur:1.7*(1-p),y:3.4*(1-p),glow:.38*light};
  }
  function phraseRoles(plan){
    let cursor=0;
    const weights=plan.groups.map(group=>{
      const first=plan.cues[cursor];
      cursor+=group.length;
      const last=plan.cues[cursor-1];
      const text=group.join('');
      const letters=units(text).filter(glyph=>/[\p{L}\p{N}]/u.test(glyph)).length;
      if(!letters)return 0;
      const duration=plan.timed?Math.min(1.4,Math.max(0,(last.wordEnd??last.start+last.duration)-(first.wordStart??first.start))):0;
      return Math.min(letters,7)+duration*3;
    });
    const top=weights.indexOf(Math.max(...weights));
    let partner=-1;
    if(weights.filter(Boolean).length>=4){
      for(let i=0;i<weights.length;i++){
        if(Math.abs(i-top)>2&&weights[i]>=weights[top]*.56&&(partner<0||weights[i]>weights[partner]))partner=i;
      }
    }
    return weights.map((weight,index)=>!weight?'plain':index===top?'lead':index===partner?'accent':'support');
  }
  function mountInk(node,{tokens,groups},className='',decorate){
    const document=node.ownerDocument;
    const spans=tokens.map((token,index)=>{
      const span=document.createElement('span');
      if(className)span.className=className;
      span.textContent=token;decorate?.(span,token,index);
      return span;
    });
    if(groups){
      let index=0;
      node.replaceChildren(...groups.map(group=>{
        const part=spans.slice(index,index+group.length);
        index+=group.length;
        if(/^\s+$/u.test(group.join('')))return part[0];
        const row=document.createElement('span');
        row.className='lyric-phrase';row.append(...part);
        return row;
      }));
    }else node.replaceChildren(...spans);
    return spans;
  }
  function paintInk(span,frame){
    if(!span.hasAttribute('data-ink-glyph')&&span.textContent.trim())span.setAttribute('data-ink-glyph','');
    span.style.opacity=frame.alpha.toFixed(3);
    span.style.filter=frame.blur>.02?`blur(${frame.blur.toFixed(2)}px)`:'';
    span.style.translate=frame.y>.02?`0 ${frame.y.toFixed(2)}px`:'';
    span.style.color=frame.glow>.01?`color-mix(in srgb,var(--accent) ${Math.round(frame.glow*100)}%,currentColor)`:'';
    if(frame.edge)span.style.textShadow=frame.glow>.01?`0 0 5px rgba(var(--accent-rgb),${frame.glow.toFixed(2)})`:'';
  }
  function echoMotion(line, next, time, reduced = false) {
    const { duration, compact } = cuePacing(line, next);
    const progress = reduced || compact ? 1 : ease((time - line.t) / Math.min(.56, duration * .64));
    return { progress, echo: Math.sin(progress * Math.PI / 2), light: Math.sin(progress * Math.PI) };
  }
  function paintRipple(span, frame) {
    if (frame.space) return;
    span.style.opacity=frame.alpha.toFixed(3);
    span.style.setProperty('--lyric-ripple-lift',frame.y.toFixed(2)+'px');
    span.style.setProperty('--lyric-ripple-light',frame.glow.toFixed(3));
  }
  function reveal(line,time,next,kind='normal',reduced=false){
    const pacing=cuePacing(line,next),duration=Math.max(.001,pacing.duration);
    const text=line?.text||'',elapsed=Math.max(0,time-(line?.t||0)),still=reduced||pacing.instant;
    const tempo=pacing.compact?duration/2.5:1;
    if(kind==='ripple'&&line){
      const plan=inkPlan(line,next);
      const states=plan.cues.map((cue,i)=>{
        const length=Math.min(pacing.compact?duration*.42:.46, Math.max(.12,cue.duration*1.45));
        const p=still?1:clamp((time-cue.start)/length);
        const wave=Math.sin(p*Math.PI)**1.5;
        return {alpha:.72+.28*ease(p),blur:0,y:-5*wave,glow:.62*wave,space:/^\s+$/u.test(plan.tokens[i])};
      });
      return {tokens:plan.tokens,states,shown:states.length,entrance:1,progress:clamp(elapsed/duration),
        timed:plan.timed,direction:plan.direction,wordProgress:[],label:plan.timed?'波纹随唱':'波纹入场'};
    }
    if(isInk(kind)&&line){
      const plan=inkPlan(line,next,kind),states=plan.cues.map(cue=>inkEnvelope(time-cue.start,cue.duration,still,cue.groupStart===undefined?null:time-cue.groupStart,tempo));
      return {tokens:plan.tokens,groups:plan.groups,states,shown:states.filter(state=>state.alpha>.5).length,entrance:still?1:ease(elapsed/(.48*tempo)),
        progress:clamp(elapsed/duration),timed:plan.timed,direction:plan.direction,wordProgress:[],
        label:kind==='phrase'?(plan.timed?'分组随唱':'分组入场'):(plan.timed?'逐字随唱':'按句浮现')};
    }
    if (kind === 'words' && line) {
      const plan = sweepPlan(line, next);
      const wordProgress = plan.ranges.map(item => pacing.instant ? 1 : sweepProgress(item, time));
      return {tokens:plan.tokens, states:[], shown:plan.tokens.length, entrance:1, progress:clamp(elapsed/duration),
        timed:plan.timed, wordProgress, direction:plan.direction, label:plan.timed ? '逐词同步' : '逐词估算'};
    }
    const tokens=units(text,rtlLetter.test(text)?'words':'characters'),timed=timedOffsets(text,line?.words).length>0;
    const entrance=still?1:ease(elapsed/(.55*tempo)),progress=clamp(elapsed/duration);
    // Plain LRC has no word clock: character/word reveal is a short entrance,
    // never a claim of synchronized singing or fabricated timestamp data.
    const window=Math.min(2.6,duration*.65),step=window/Math.max(1,tokens.length),states=tokens.map((_,i)=>{
      const start=i*step,p=still||kind==='normal'?1:ease((elapsed-start)/Math.min(.4,Math.max(.04*tempo,duration*.24)));
      return {alpha:p,blur:(1-p)*7,y:(1-p)*7,glow:kind==='highlight'&&!still?p*(1-ease(((elapsed-start)/tempo-.18)/.65)):0};
    });
    const shown=states.filter(s=>s.alpha>0).length;
    return {tokens,states,shown,entrance,progress,timed,wordProgress:[],
      label:timed?'逐词同步':'入场动画'};
  }
  // A persistent lyric world: neighbouring lines coexist and the camera travels
  // between measured compositions. Absolute media time makes seeks repeatable.
  function stageAnchor(index,width,height,style='kinetic',strength=.65){
    const i=Math.max(0,index),s=Math.min(1.3,Math.max(0,strength)),v=i%4;
    if(style==='prism')return {x:(i%2?1:-1)*width*.075*s,y:i*height*.78,angle:(i%2?1:-1)*2*s};
    if(style==='halo')return {x:Math.sin(i*.85)*width*.12*s,y:i*height*.7,angle:0};
    if(style==='letterpress')return {x:(i%2?1:-1)*width*.12*s,y:i*height*.85,angle:0};
    if(style==='duet')return {x:(i%2?1:-1)*width*.24*s,y:i*height*.68,angle:0};
    if(style==='wave')return {x:Math.sin(i*.8)*width*.08*s,y:i*height*.78,angle:Math.cos(i*.8)*2*s};
    if(style==='spotlight')return {x:Math.sin(i*.55)*width*.035*s,y:i*height*.92,angle:0};
    if(style==='aurora')return {x:Math.sin(i*.85)*width*.045*s,y:i*height*.52,angle:Math.sin(i*.7)*.8*s};
    if(style==='panorama')return {x:i*width*.92,y:Math.sin(i*.9)*height*.12*s,angle:0};
    if(style==='constellation')return {x:Math.sin(i*1.35)*width*.32*s,y:i*height*.8,angle:Math.sin(i*.8)*6*s};
    if(style==='scatter')return {x:Math.sin(i*1.23)*width*.2*s,y:i*height*.75,angle:Math.sin(i*1.8)*7*s};
    if(style==='stairs')return {x:i*width*.26*s,y:i*height*.72,angle:0};
    if(style==='dial')return {x:Math.sin(i*.65)*width*.24*s,y:i*height*.74,angle:Math.sin(i*.65)*10*s};
    const x=style==='ribbon'?(v-1.5)*width*.075:style==='orbit'?Math.sin(i*1.7)*width*.12:style==='cinema'?-width*.055:style==='horizon'?0:([-.06,.07,.035,-.04][v])*width;
    const angle=style==='poem'||style==='horizon'||style==='cinema'?0:style==='ribbon'?-5:[-3,3,0,-2][v]*s;
    return {x:x*s,y:i*height*.52,angle};
  }
  function stageCamera(lines,time,width,height,style='kinetic',strength=.65,reduced=false,pace=.65){
    const index=indexAt(lines,time);
    if(index<0)return {...stageAnchor(0,width,height,style,strength),scale:1,index:-1,from:0,to:0,mix:0};
    if(reduced||strength===0||style==='poem')return {...stageAnchor(index,width,height,style,strength),scale:1,index,from:index,to:index,mix:0};
    let from=index,to=index,mix=0;
    // Windows cannot overlap even with rapid/duplicate timestamps. Interpolation
    // spans the boundary, so resolving the next lyric never resets the pose.
    const previous=i=>{let p=i-1;while(p>=0&&lines[p].t===lines[i].t)p--;return p;};
    const following=i=>{let n=i+1;while(n+1<lines.length&&lines[n+1].t===lines[n].t)n++;return n;};
    const travel=Math.max(.2,Math.min(1.2,pace));
    const window=i=>{const p=previous(i),n=following(i);return Math.min(travel,p>=0?Math.max(0,(lines[i].t-lines[p].t)*.24):0,n<lines.length?Math.max(0,(lines[n].t-lines[i].t)*.24):travel);};
    const prior=previous(index),after=following(index);
    if(prior>=0&&time<lines[index].t+window(index)){from=prior;to=index;const w=window(index);mix=w?cameraEase((time-lines[index].t+w)/(2*w)):1;}
    else if(after<lines.length&&time>lines[after].t-window(after)){from=index;to=after;const w=window(after);mix=w?cameraEase((time-lines[after].t+w)/(2*w)):0;}
    const a=stageAnchor(from,width,height,style,strength),b=stageAnchor(to,width,height,style,strength);
    return {x:a.x+(b.x-a.x)*mix,y:a.y+(b.y-a.y)*mix,angle:a.angle+(b.angle-a.angle)*mix,scale:1-Math.sin(Math.PI*mix)*.09*Math.min(1,strength),index,from,to,mix};
  }
  function semanticFocus(words,time){
    if(!words?.length)return {x:0,y:0};
    const valid=words.filter(w=>Number.isFinite(w.startTime)&&Number.isFinite(w.x)&&Number.isFinite(w.y));if(!valid.length)return{x:0,y:0};
    let i=0;while(i+1<valid.length&&valid[i+1].startTime<=time)i++;
    const a=valid[i],b=valid[i+1]||a,p=b===a?0:ease((time-a.startTime)/Math.max(.001,b.startTime-a.startTime));
    return {x:a.x+(b.x-a.x)*p,y:a.y+(b.y-a.y)*p};
  }
  function posterLift(rect,viewport){return Math.max(1,Math.min(1.42,(viewport.height-36)/rect.height,(viewport.width-36)/rect.width));}
  // The camera moves the whole wall. Only translate the raised sleeve, so
  // selecting an edge never sends its transport outside the visible area.
  function fitPoster(rect,viewport,camera){
    const scale=posterLift(rect,viewport);
    function fit(start,size,extent){
      const half=scale*size/2,mid=start+size/2;
      if(half+6>=extent/2)return extent/2-mid;
      return Math.min(extent-half-6,Math.max(half+6,mid))-mid;
    }
    return {scale,x:fit(rect.x+camera.x,rect.width,viewport.width),y:fit(rect.y+camera.y,rect.height,viewport.height)};
  }
  function composeText(text,progress){
    const tokens=units(text,'words');
    return tokens.slice(0,Math.ceil(tokens.length*progress)).join('');
  }
  function chat(lines,index,time,reduced=false){
    const messages=[];
    for(let i=Math.max(0,index-5);i<=index&&i<lines.length;i++){
      const l=lines[i],own=i%2===1,current=i===index,duration=Math.max(.1,(lines[i+1]?.t??l.t+6)-l.t),sendAt=l.t+Math.min(1.8,duration*.48);
      const typing=own&&current&&time<sendAt&&!reduced,progress=typing?clamp((time-l.t)/Math.max(.001,sendAt-l.t)):1;
      messages.push({index:i,own,typing,text:typing?composeText(l.text,progress):l.text,delivered:!typing,arrival:reduced?1:ease((time-(own?sendAt:l.t))/.35)});
    }
    return messages;
  }
  const api={wallLayout,spatialIndex,units,lineEnds,readingGroups,previewCue,indexAt,cuePeers,cueTail,vocalOverlaps,vocalIndices,reveal,isInk,joinsLetters:text=>rtlLetter.test(text),cuePacing,timedOffsets,sweepPlan,sweepProgress,sweepTimeAt,sweepTimeForProgress,paintSweep,inkPlan,inkEnvelope,phraseRoles,mountInk,paintInk,paintRipple,echoMotion,textDirection,stageAnchor,stageCamera,semanticFocus,posterLift,fitPoster,chat};if(typeof module!=='undefined')module.exports=api;else root.ListeningEngine=api;
})(typeof window!=='undefined'?window:globalThis);

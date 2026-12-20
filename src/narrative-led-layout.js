/* Text layout is independent from the GPU and camera. Never truncate a lyric. */
(function(root){
 'use strict';
 const glyphs=new Intl.Segmenter(undefined,{granularity:'grapheme'});
 const closing=/^[，。、！？；：,.!?;:」』）)\]】〉》…]+$/u;
 const opening=/[\p{Ps}\p{Pi}]$/u;
 const engine=()=>root.ListeningEngine || require('./listening-engine');
 const clamp=value=>Math.max(0,Math.min(1,value));
 function rows(ctx,text,width){
  const raw=String(text||'').match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+\s*|\s+/gu)||[];
  const tokens=[];
  for(const token of raw){
   if(tokens.length&&closing.test(token.trim()))tokens[tokens.length-1]+=token;
   else tokens.push(token);
  }
  const lines=[''];
  for(const token of tokens){const units=ctx.measureText(token.trim()).width>width?[...glyphs.segment(token)].map(({segment})=>segment):[token];for(const unit of units){const i=lines.length-1;if(lines[i]&&ctx.measureText((lines[i]+unit).trimEnd()).width>width)lines.push(unit.trimStart());else lines[i]+=unit;}}
  return lines.map(x=>x.trim()).filter(Boolean);
 }
 function boardLayout(ctx,text,width,height,options={}){
  const candidates=[1,2,3].map(maxLines=>layout(ctx,text,width,height,{...options,maxLines}));
  const scores=[1,.96,.88];
  const result=candidates.reduce((best,fit,index)=>{
   const score=fit.pages.length===1?fit.size*scores[index]:0;
   return score>best.score?{fit,score}:best;
  },{fit:candidates[2],score:0}).fit;
  if(result.pages.length===1&&result.pages[0].length>1){
   const {weight=500,family='"Segoe UI","Microsoft YaHei",sans-serif'}=options;
   ctx.font=`${weight} ${result.size}px ${family}`;
   result.pages[0]=balanceRows(ctx,text,width,result.pages[0]);
  }
  return result;
 }
 function balanceRows(ctx,source,width,original){
  const rows=original.slice();
  let cursor=0;
  for(let i=0;i<rows.length-1;i++){
   const start=source.indexOf(rows[i],cursor),tail=source.indexOf(rows[i+1],start+rows[i].length);
   if(start<0||tail<0)return original;
   const pair=source.slice(start,tail+rows[i+1].length);
   const units=engine().units(pair,'words');
   let offset=0,best=Math.abs(ctx.measureText(rows[i]).width-ctx.measureText(rows[i+1]).width);
   for(const unit of units.slice(0,-1)){
    offset+=unit.length;
    const left=pair.slice(0,offset).trim(),right=pair.slice(offset).trim();
    if(!left||!right||opening.test(left)||closing.test(engine().units(right)[0]))continue;
    const a=ctx.measureText(left).width,b=ctx.measureText(right).width,difference=Math.abs(a-b);
    if(a<=width&&b<=width&&difference+.015*width<best){
     rows[i]=left;
     rows[i+1]=right;
     best=difference;
    }
   }
   cursor=start+rows[i].length;
  }
  return rows;
 }
 function boardRows(ctx,fit,page,{width,top,bottom,style,family,weight,source,direction}){
  const rows=fit.pages[page],padding=width*.08;
  let offset=0;
  for(const prior of fit.pages.slice(0,page).flat()){
   const found=source.indexOf(prior,offset);
   if(found>=0)offset=found+prior.length;
  }
  return rows.map((text,i)=>{
   const at=Math.max(offset,source.indexOf(text,offset));
   offset=at+text.length;
   const size=fit.size*(style==='stagger'&&i>0?.82:1);
   const font=`${weight} ${size}px ${family}`;
   ctx.font=font;
   const span=Math.max(1,ctx.measureText(text).width);
   const shift=style==='stagger'?(i%2===0?-1:1)*width*.105:0;
   const left=style==='sign'?padding:Math.max(padding,Math.min(width-padding-span,(width-span)*.5+shift));
   const y=(top+bottom)*.5+(i-(rows.length-1)*.5)*fit.lineHeight;
   return {text,offset:at,font,left,y,width:span,rtl:direction(text)==='rtl'};
  });
 }
 function boardRamp(ctx,row,ranges,start,duration,first,last,anchors,tube=false){
  const a=row.left,b=a+row.width;
  const gradient=ctx.createLinearGradient(row.rtl?b:a,0,row.rtl?a:b,0);
  const segments=[...glyphs.segment(row.text)];
  if(!segments.length){gradient.addColorStop(0,'red');return gradient;}
  let cursor=0;
  for(const {segment,index} of segments){
   const at=row.offset+index;
   while(cursor+1<ranges.length&&at>=ranges[cursor].end)cursor++;
   const range=ranges[cursor];
   const amount=(at-first)/Math.max(1,last-first);
   let from=amount*.83,to=from+.16;
   if(range){
    from=(engine().sweepTimeAt(range,at)-start)/duration;
    to=(engine().sweepTimeAt(range,at+segment.length,true)-start)/duration;
   }
   // On the storefront, current travels along a tube. The station's
   // split flap instead switches the entire printed glyph in one pass.
   const color=at=>`rgb(255,${Math.round(clamp(at)*252)},${Math.round(clamp(to)*252)})`;
   const x0=clamp(ctx.measureText(row.text.slice(0,index)).width/row.width);
   const x1=Math.max(x0,clamp(ctx.measureText(row.text.slice(0,index+segment.length)).width/row.width));
   if(anchors&&x1>x0&&segment.trim()&&anchors.length<96){
     // The same glyph advances and bidi direction as the panel mask.
     // Keep joined scripts intact. Nothing is split into separate draws.
     const x=row.left+row.width*(row.rtl?1-(x0+x1)*.5:(x0+x1)*.5);
     anchors.push({x,y:row.y,span:row.width*(x1-x0),from:clamp(from),to:clamp(to)});
   }
   gradient.addColorStop(x0,color(from));
   gradient.addColorStop(x1,color(tube?from+.69*(to-from):from));
  }
  return gradient;
 }
 function pageStarts(fit,source,ranges,start,duration){
  let offset=0,word=0;
  return fit.pages.map((rows,index)=>{
   const previous=offset;
   for(const row of rows){
    const at=source.indexOf(row,offset);
    if(at>=0)offset=at+row.length;
   }
   if(!index)return 0;
   const first=source.indexOf(rows[0],previous);
   if(!ranges.length||first<0)return index/fit.pages.length*duration;
   while(word+1<ranges.length&&first>=ranges[word].end)word++;
   return Math.max(0,Math.min(duration,engine().sweepTimeAt(ranges[word],first)-start));
  });
 }
 function layout(ctx,text,width,height,{size=100,min=46,maxLines=3,weight=500,family='"Segoe UI","Microsoft YaHei",sans-serif'}={}){
  let lines=[],font=size;
  for(;font>min;font-=4){ctx.font=`${weight} ${font}px ${family}`;lines=rows(ctx,text,width);if(lines.length<=maxLines&&lines.length*font*1.28<=height)break;}
  font=Math.max(min,font);ctx.font=`${weight} ${font}px ${family}`;lines=rows(ctx,text,width);
  const limit=Math.max(1,Math.min(maxLines,Math.floor(height/(font*1.28)))),pages=[];
  for(let i=0;i<lines.length;i+=limit)pages.push(lines.slice(i,i+limit));
  return {size:font,pages:pages.length?pages:[['']],lineHeight:font*1.28};
 }
 function pageAt(count,elapsed,duration){return Math.max(0,Math.min(count-1,Math.floor(Math.max(0,elapsed)/Math.max(.08,duration)*count)));}
 const api={rows,layout,boardLayout,boardRows,boardRamp,pageStarts,pageAt};if(typeof module==='object'&&module.exports)module.exports=api;else root.NarrativeLEDLayout=api;
})(typeof window==='object'?window:globalThis);

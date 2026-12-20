/* Pure presentation: media time determines every lyric reveal, including seeks. */
(function(root){
 'use strict';
 const ledScenes=['rain_platform','neon_alley'];
 const ids=['fogged_car','city_lights',...ledScenes];
 const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(n)?n:a));
 const smooth=n=>{n=clamp(n);return n*n*n*(n*(n*6-15)+10);};
 const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
 function glassBead(time,drop,result={}){
   const age=(time+drop.phase*drop.cycle)%drop.cycle;
   const release=drop.cycle*.54;
   const travel=drop.cycle*.24;
   const slide=clamp((age-release)/travel);
   const distance=drop.distance*slide*slide;
   result.distance=distance;
   result.stretch=slide<1?smooth(slide*2):0;
   result.bead=smooth(age/.65)*(1-smooth((slide-.84)/.16));
   result.trail=smooth(distance/12)*(1-smooth((age-release-travel)/(drop.cycle-release-travel)));
   return result;
 }
 function spaceBesideTrace(box,trace,area,padding=12){
   const left=trace.left-padding,right=trace.right+padding;
   const top=trace.top-padding,bottom=trace.bottom+padding;
   const overlaps=(x,y)=>box.left+x<right&&box.right+x>left&&box.top+y<bottom&&box.bottom+y>top;
   if(!overlaps(0,0))return {x:0,y:0};
   const candidates=[
     {x:left-box.right,y:0},{x:right-box.left,y:0},
     {x:0,y:top-box.bottom},{x:0,y:bottom-box.top}
   ];
   let nearest=null,distance=Infinity;
   for(const {x,y} of candidates){
     if(box.left+x<area.left||box.right+x>area.right||box.top+y<area.top||box.bottom+y>area.bottom)continue;
     const travel=Math.abs(x)+Math.abs(y);
     if(travel<distance){nearest={x,y};distance=travel;}
   }
   return nearest||{x:0,y:0};
 }
 const signHandoffLight=progress=>1-.22*Math.sin(Math.PI*clamp(progress))**2;
 function weatherCoverage(value){
   const amount=clamp(value,0,2);
   return amount<=.65?amount:.65+(amount-.65)*(.35/1.35);
 }
 function musicLight(features,amount,enabled,response=1){
   if(!enabled||!features?.playing)return 0;
   const fast=clamp(features.fastEnergy),slow=clamp(features.slowEnergy??fast);
   const energy=slow+(fast-slow)*clamp(response),rhythm=clamp(features.onset)*clamp(features.onsetConfidence);
   const light=.76*smooth((energy-.018)/.19)+.24*rhythm;
   return clamp(amount)*(1-clamp(features.silence))*(light+.33*(1-light)*clamp(features.passage?.lift));
 }
 function traceCondensation(section,time,end,duration,reduced){
   if(!['interlude','outro'].includes(section)||!Number.isFinite(end))return 0;
   const amount=reduced?1:smooth((time-end-.8)/clamp(duration,.65,2.4));
   return Math.round(amount*24)/24;
 }
 const wetReflectionRates=[20,30];
 function shouldUpdateWetReflection(previous,next){
   if(!previous||previous.quality!==next.quality||previous.sceneKey!==next.sceneKey)return true;
   if(previous.motionKey===next.motionKey)return false;
   const rate=wetReflectionRates[next.quality];
   if(next.immediate||!rate)return true;
   // Absolute time slots give fractional frame cadences without catch-up renders.
   return Math.floor(previous.time*rate+1e-7)!==Math.floor(next.time*rate+1e-7);
 }
 const profiles={rain_platform:{name:'站台灯牌',entrance:.7,tail:.8},fogged_car:{name:'擦雾回潮',entrance:1.7,tail:2.2},city_lights:{name:'街区通电',entrance:1.1,tail:1.3}};
 function simultaneousText(lines,index){
   const engine=root.ListeningEngine||require('./listening-engine');
   return engine.cuePeers(lines,index).map(i=>lines[i].text.trim()).join('\n');
 }
 function snapshot(lines,time,track='',revision=0,index=(root.ListeningEngine||require('./listening-engine')).indexAt(lines,time)){
   const engine=root.ListeningEngine||require('./listening-engine'),line=lines[index],next=lines[index+1];
   return {index,line,tail:engine.cueTail(lines,index),previous:lines[index-1],next,time,track,revision,simultaneous:simultaneousText(lines,index),
     key:track+'|'+revision+'|'+index+'|'+(line?.text||'')+'|'+(line?.trans||''),
     duration:Math.max(.001,(next?.t??((line?.t||0)+6))-(line?.t||0))};
 }
 function rhythm(id,s,reduced=false,pace=1){const p=profiles[id]||profiles.fogged_car,elapsed=s.time-(s.line?.t||0),window=Math.min(p.entrance*clamp(pace,.4,2),s.duration*.36),tokens=Array.from(s.line?.text||'');const timed=s.line?.words?.length&&s.line.words.every(w=>Number.isFinite(w.startTime)&&Number.isFinite(w.endTime))&&s.line.words.map(w=>w.text).join('')===(s.line?.text||'');return{profile:p.name,alpha:reduced?1:smooth(elapsed/Math.max(.05,window)),progress:clamp(elapsed/s.duration),elapsed,window,tokens,timed:!!timed,units:tokens.map((_,i)=>reduced?1:smooth((elapsed-i/Math.max(1,tokens.length)*window*.55)/Math.max(.035,window*.45))),wordProgress:timed?s.line.words.map(w=>clamp((s.time-w.startTime)/Math.max(.001,w.endTime-w.startTime))):[]};}
 function wrap(ctx,text,width,size,maxLines=3){const parts=String(text).match(/\S+\s*|\s+/gu)||[];const chunks=[];for(const p of parts){if(ctx.measureText(p).width>width)chunks.push(...Array.from(p));else chunks.push(p);}const rows=[''];for(const part of chunks){let last=rows.length-1;if(rows[last]&&ctx.measureText(rows[last]+part).width>width){rows.push(part.trimStart());}else rows[last]+=part;}if(rows.length>maxLines&&size>15)return {rows,size:size*.88};return{rows,size};}
 const api={ids,ledScenes,profiles,clamp,smooth,hash,glassBead,spaceBesideTrace,signHandoffLight,weatherCoverage,musicLight,traceCondensation,shouldUpdateWetReflection,snapshot,rhythm,wrap};if(typeof module==='object'&&module.exports)module.exports=api;else root.NarrativeCore=api;
})(typeof window==='object'?window:globalThis);

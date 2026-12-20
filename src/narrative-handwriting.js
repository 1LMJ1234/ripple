/* A glyph centreline, not a rectangular text wipe. All progress uses media time. */
(function(root){
 'use strict';
 const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
 function thin(source,w,h){const a=Uint8Array.from(source),remove=[];let changed=true,passes=0;const at=(x,y)=>a[y*w+x];while(changed&&passes++<80){changed=false;for(let phase=0;phase<2;phase++){remove.length=0;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if(!a[i])continue;const n=[at(x,y-1),at(x+1,y-1),at(x+1,y),at(x+1,y+1),at(x,y+1),at(x-1,y+1),at(x-1,y),at(x-1,y-1)],count=n.reduce((s,v)=>s+v,0);let transitions=0;for(let k=0;k<8;k++)if(!n[k]&&n[(k+1)%8])transitions++;if(count<2||count>6||transitions!==1)continue;if(phase===0?(n[0]*n[2]*n[4]||n[2]*n[4]*n[6]):(n[0]*n[2]*n[6]||n[0]*n[4]*n[6]))continue;remove.push(i);}if(remove.length)changed=true;for(const i of remove)a[i]=0;}}return a;}
 function paths(a,w,h){const seen=new Set(),result=[],neighbors=i=>{
  const x=i%w,y=i/w|0,list=[];
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   if((!dx&&!dy)||x+dx<0||x+dx>=w||y+dy<0||y+dy>=h)continue;
   // Skip redundant diagonals around corners of the one-pixel centreline.
   if(dx&&dy&&(a[i+dx]||a[i+dy*w]))continue;
   const next=i+dy*w+dx;
   if(a[next])list.push(next);
  }
  return list;
 },edge=(a,b)=>a<b?a+':'+b:b+':'+a;
 const starts=[];for(let i=0;i<a.length;i++)if(a[i])starts.push(i);starts.sort((a,b)=>(neighbors(a).length===2)-(neighbors(b).length===2)||a-b);
 for(const start of starts)for(const next of neighbors(start)){if(seen.has(edge(start,next)))continue;const p=[start,next];seen.add(edge(start,next));let prev=start,current=next;for(let n=0;n<a.length;n++){const ns=neighbors(current).filter(k=>k!==prev&&!seen.has(edge(current,k)));if(!ns.length)break;ns.sort((a,b)=>{const v=current-prev;return Math.abs((a-current)-v)-Math.abs((b-current)-v);});const k=ns[0];seen.add(edge(current,k));p.push(k);prev=current;current=k;if(neighbors(current).length!==2)break;}if(p.length>2)result.push(p.map(i=>[i%w,(i/w)|0]));}return result;
 }
 const glyphs=new Map();let strokeData=null,loading=null,revision=0,status='idle';
 function load(){if(loading)return loading;status='loading';loading=fetch('assets/narrative/handwriting/medians.json').then(r=>{if(!r.ok)throw Error('stroke data '+r.status);return r.json();}).then(data=>{if(!data.characters||typeof data.characters!=='object')throw Error('Invalid stroke data');strokeData=data.characters;glyphs.clear();revision++;status='ready';return true;}).catch(()=>{status='fallback';return false;});return loading;}
 const fonts={
  serif:'82px "Times New Roman", SimSun, "Noto Serif CJK SC", serif',
  sans:'82px "Segoe UI", "Microsoft YaHei UI", "Noto Sans CJK SC", sans-serif',
  brush:'82px KaiTi, STKaiti, "Segoe Print", cursive',
  mono:'76px Consolas, DengXian, "Microsoft YaHei UI", monospace',
  runningInk:'76px "Ripple Running Ink", KaiTi, cursive',
  wenkai:'79px "Ripple WenKai", KaiTi, serif'
 };
 const bundledFonts=new Map([['runningInk',false],['wenkai',false]]);
 function fontReady(font){
  if(!bundledFonts.has(font))return true;
  if(bundledFonts.get(font)!==false)return bundledFonts.get(font)==='ready';
  bundledFonts.set(font,'loading');
  document.fonts.load(fonts[font],'雨落 Blue hour').catch(()=>[]).then(()=>{
   bundledFonts.set(font,'ready');
   revision++;
   if(typeof requestVisualPreview==='function')requestVisualPreview();
  });
  return false;
 }
 function glyph(ch,font,family){const key=(family||font)+'|'+ch;if(glyphs.has(key))return glyphs.get(key);const c=document.createElement('canvas');c.width=c.height=104;const g=c.getContext('2d',{willReadFrequently:true});g.fillStyle='#fff';g.font=family?'82px '+family:fonts[font]||(/[\u2e80-\uffff]/u.test(ch)?'82px KaiTi, STKaiti, serif':'76px "Segoe Print", "Comic Sans MS", cursive');g.textBaseline='alphabetic';g.fillText(ch,8,84);const pixels=g.getImageData(0,0,104,104).data,bits=new Uint8Array(104*104);for(let i=0;i<bits.length;i++)bits[i]=pixels[i*4+3]>80?1:0;
 const strokes=paths(thin(bits,104,104),104,104);strokes.sort((a,b)=>(a[0][1]*.7+a[0][0])-(b[0][1]*.7+b[0][0]));for(const p of strokes)if(p[0][0]+p[0][1]>p.at(-1)[0]+p.at(-1)[1])p.reverse();const value={strokes,advance:g.measureText(ch).width};glyphs.set(key,value);if(glyphs.size>256)glyphs.delete(glyphs.keys().next().value);return value;}
 const letter=typeof module==='object'&&module.exports?require('./narrative-letterforms'):root.NarrativeLetter;
 // Preserve explicit typefaces. Only the finger style uses authored paths.
 function penGlyph(ch,font='finger',family){
  const native=font==='finger'&&!family;
  const medians=native?strokeData?.[ch]:null;
  if(medians)return{source:'ordered',advance:1.04,strokes:medians.map(st=>st.map(([x,y])=>[x/1024,(900-y)/1024]))};
  if(!ch.trim())return{source:'space',advance:.38,strokes:[]};
  const hand=native&&letter(ch);
  if(hand)return hand;
  const g=glyph(ch,font,family);return{source:'estimated',advance:Math.max(.28,g.advance/82),strokes:g.strokes.map(st=>st.map(([x,y])=>[(x-8)/82,(y-10)/82]))};
 }
 function penLayout(text,w,h,seed,options){return NarrativePen.plan(text,w,h,seed,ch=>penGlyph(ch,options?.font,options?.fontFamily),options);}
 const ribbons=new WeakMap();
 function fingerPath(stroke,distance){
  const full=distance>=stroke.length,points=stroke.contact;
  if(full&&ribbons.has(stroke))return ribbons.get(stroke);
  const path=new Path2D(),head=points[0];
  path.moveTo(head.x+head.nx*head.radius,head.y+head.ny*head.radius);
  let i=1;
  for(;i<points.length-1&&points[i].d<distance;i++){
   const p=points[i];
   path.lineTo(p.x+p.nx*p.radius,p.y+p.ny*p.radius);
  }
  const a=points[i-1],b=points[i];
  const t=clamp((distance-a.d)/(b.d-a.d)),r=a.radius+(b.radius-a.radius)*t;
  const angle=Math.atan2(a.ny+(b.ny-a.ny)*t,a.nx+(b.nx-a.nx)*t);
  const [x,y]=full?stroke.points.at(-1):NarrativePen.point(stroke,distance);
  path.arc(x,y,r,angle,angle-Math.PI,true);
  for(i--;i>=0;i--){
   const p=points[i];
   path.lineTo(p.x-p.nx*p.radius,p.y-p.ny*p.radius);
  }
  const start=Math.atan2(head.ny,head.nx);
  path.arc(head.x,head.y,head.radius,start+Math.PI,start,true);
  path.closePath();
  if(full)ribbons.set(stroke,path);
  return path;
 }
 function paint(g,frame,alpha=1,softEdge=false,layout){g.save();g.lineCap=g.lineJoin='round';g.strokeStyle='#fff';
  let glyphOpacity;
  if(layout?.fontFamily){
   glyphOpacity=layout.glyphs.map(glyph=>glyph.end>glyph.start?1:Number(frame.progress*layout.length>=glyph.start));
   for(const {stroke,progress,endTime}of frame.segments){
    const amount=progress<1?0:frame.complete===frame.segments.length?1:clamp((frame.mediaTime-endTime)/.045);
    glyphOpacity[stroke.glyph]=Math.min(glyphOpacity[stroke.glyph],amount);
   }
  }
  for(const {stroke,distance}of frame.segments){
   if(distance<=0)continue;
   const opacity=alpha*frame.alpha*(1-(glyphOpacity?.[stroke.glyph]||0));
   if(opacity<=0)continue;
   if(stroke.contact){
    const path=fingerPath(stroke,distance);
    if(softEdge){
     g.globalAlpha=opacity*.24;
     g.lineWidth=stroke.width*.42;g.stroke(path);
    }
    g.fillStyle='#fff';g.globalAlpha=opacity;g.fill(path);
    continue;
   }
   g.beginPath();g.moveTo(...stroke.points[0]);
   for(let i=1;i<stroke.points.length;i++){
    if(stroke.cumulative[i]<=distance)g.lineTo(...stroke.points[i]);
    else{g.lineTo(...NarrativePen.point(stroke,distance));break;}
   }
   if(softEdge){
    g.globalAlpha=opacity*.29;
    g.lineWidth=stroke.width*1.55;g.stroke();
   }
   g.globalAlpha=opacity;
   g.lineWidth=stroke.width;g.stroke();
  }
  if(glyphOpacity){
   g.fillStyle='#fff';g.font='82px '+layout.fontFamily;g.textAlign='left';g.textBaseline='alphabetic';
   for(const [index,{ch,x,y,scale,shear}]of layout.glyphs.entries()){
    const opacity=glyphOpacity[index];
    if(!opacity||!Number.isFinite(x))continue;
    g.save();g.globalAlpha=alpha*frame.alpha*opacity;
    g.transform(scale/82,0,scale*shear/82,scale/82,x-scale*shear*.5,y);
    g.fillText(ch,0,74);g.restore();
   }
  }
  g.restore();
 }
 root.NarrativeHandwriting={thin,paths,layout:penLayout,paint,load,fontReady,revision:()=>revision,status:()=>status,glyphCount:()=>glyphs.size,penGlyph};
 if(typeof module==='object'&&module.exports)module.exports=root.NarrativeHandwriting;
})(typeof window==='object'?window:globalThis);

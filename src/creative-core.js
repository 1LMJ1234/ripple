/* Portable design data. Media files, playback addresses and accounts are never serialized. */
(function(root){
  'use strict';
  const FORMATS={desktop:[1920,1080],wide:[2560,1440],portrait:[1080,1920],square:[1080,1080]};
  // A 2560 × 1440 RGBA canvas can take almost 19 MiB as a base64 PNG.
  const SCHEMA='ripple.creative-project',MAX_IMAGE=20*1024*1024,MAX_FILE=26*1024*1024;
  const defaults={template:'quiet',format:'desktop',tone:'dark',position:'right',font:'serif',title:'留一点空白',subtitle:'给自己，也给此刻。',quote:'',note:'',shade:24,zoom:100,panX:50,panY:50,showCredit:false};
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  function text(value,limit){
    const clean=value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/\r\n?/g,'\n');
    // The fields use UTF-16 maxlength. Never leave half an emoji at that boundary.
    if(clean.length<=limit)return clean;
    return segmenter?clean.slice(0,segmenter.segment(clean).containing(limit).index):clean.slice(0,limit).replace(/[\ud800-\udbff]$/,'');
  }
  const num=(v,min,max,fallback)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback;
  function normalize(raw={}){
    const v={...defaults};
    for(const [key,values]of Object.entries({template:['quiet','lyric','sleeve'],format:Object.keys(FORMATS),tone:['dark','light'],position:['left','center','right'],font:['serif','sans']}))if(values.includes(raw?.[key]))v[key]=raw[key];
    for(const [key,n]of Object.entries({title:90,subtitle:150,quote:240,note:120}))if(typeof raw?.[key]==='string')v[key]=text(raw[key],n);
    for(const [key,min,max]of [['shade',0,80],['zoom',100,180],['panX',0,100],['panY',0,100]])v[key]=num(raw?.[key],min,max,defaults[key]);
    v.showCredit=raw?.showCredit===true;return v;
  }
  function png(value,required=false){
    if(!required&&(value==null||value===''))return '';
    if(typeof value!=='string'||value.length>MAX_IMAGE||(value.length-'data:image/png;base64,'.length)%4!==0||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('画面数据无效或超过大小限制');
    return value;
  }
  function project(raw){
    if(raw?.schema!==SCHEMA||raw?.version!==1)throw Error('这不是受支持的 Ripple 氛围工程');
    if(!raw.design||typeof raw.design!=='object'||Array.isArray(raw.design))throw Error('工程缺少设计数据');
    const date=raw.createdAt;
    const createdAt=typeof date==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(date)&&Number.isFinite(Date.parse(date))?date:'';
    const background=png(raw.background,true),cover=png(raw.cover);
    const result={schema:SCHEMA,version:1,design:normalize(raw.design),background:'',cover:'',createdAt};
    // Images are ASCII. Count only the small metadata object as UTF-8 to match
    // the file reader's byte limit without making a second copy of both images.
    const bytes=new TextEncoder().encode(JSON.stringify(result)).length+background.length+cover.length;
    if(bytes>MAX_FILE)throw Error('氛围工程过大');
    result.background=background;result.cover=cover;
    return result;
  }
  function serialize(raw){return JSON.stringify(project(raw));}
  function crop(sw,sh,w,h,design){
    if(![sw,sh,w,h].every(size=>Number.isFinite(size)&&size>0))throw Error('画面尺寸无效');
    const d=normalize(design),scale=Math.max(w/sw,h/sh)*d.zoom/100,width=Math.min(sw,w/scale),height=Math.min(sh,h/scale);
    return{x:(sw-width)*(d.panX/100),y:(sh-height)*(d.panY/100),width,height};
  }
  function wrap(ctx,value,maxWidth,maxLines,onTruncate){
    const source=value.replace(/\r\n?/g,'\n');
    const units=segmenter?Array.from(segmenter.segment(source),u=>u.segment):Array.from(source);
    const lines=[],fits=s=>ctx.measureText(s).width<=maxWidth;
    let line='',start=0;
    for(let i=0;i<units.length;i++){
      const u=units[i],newline=u==='\n';
      if(!newline&&fits(line+u)){line+=u;continue;}
      if(newline&&i===units.length-1)break;
      if(lines.length===maxLines-1||(!newline&&!fits(u))){
        for(let j=i-1;j>=start&&!fits(line+'…');j--)line=line.slice(0,-units[j].length);
        lines.push(fits('…')?line+'…':'');
        onTruncate?.();return lines;
      }
      lines.push(line);line=newline?'':u;start=newline?i+1:i;
    }
    if(line||!lines.length)lines.push(line);
    return lines;
  }
  function paint(canvas,design,background,cover,previewMax=0){
    const d=normalize(design),[w,h]=FORMATS[d.format],ctx=canvas.getContext('2d'),scale=previewMax>0?Math.min(1,previewMax/Math.max(w,h)):1;
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    ctx.scale(canvas.width/w,canvas.height/h);
    if(!previewMax)ctx.imageSmoothingQuality='high';
    const truncated=[];
    const field=(key,width,limit)=>wrap(ctx,d[key],width,limit,()=>truncated.push(key));
    ctx.fillStyle=d.tone==='dark'?'#171a18':'#f4f1e9';ctx.fillRect(0,0,w,h);
    if(background){const c=crop(background.width,background.height,w,h,d);ctx.drawImage(background,c.x,c.y,c.width,c.height,0,0,w,h);}
    const ink=d.tone==='dark'?'#f4f1e9':'#29312d',base=d.tone==='dark'?'0,0,0':'244,241,233';
    const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,`rgba(${base},${d.shade/180})`);g.addColorStop(1,`rgba(${base},${d.shade/100})`);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    const unit=Math.min(w,h),pad=unit*.085,portrait=h>w,align=d.position==='center'?'center':d.position==='left'?'left':'right',x=align==='center'?w/2:align==='left'?pad:w-pad;
    const font=d.font==='serif'?"Georgia,'Songti SC','SimSun',serif":"'Segoe UI','Microsoft YaHei',sans-serif";
    ctx.fillStyle=ink;ctx.textBaseline='top';ctx.textAlign=align;
    let y=h*(portrait?.55:.60),maxWidth=Math.min(w-pad*2,w*(portrait?.83:.65));
    if(d.template==='sleeve'&&cover){
      const size=unit*.38,cx=align==='center'?w/2-size/2:align==='left'?pad:w-pad-size,cy=portrait?h*.14:pad;
      ctx.save();ctx.shadowColor='#0005';ctx.shadowBlur=unit*.035;ctx.shadowOffsetY=unit*.014;ctx.beginPath();ctx.roundRect(cx,cy,size,size,unit*.018);ctx.clip();const c=crop(cover.width,cover.height,size,size,{zoom:100});ctx.drawImage(cover,c.x,c.y,c.width,c.height,cx,cy,size,size);ctx.restore();
      y=Math.max(y,cy+size+pad*.5);
    }
    ctx.font=`${d.template==='lyric'?400:500} ${unit*(d.template==='lyric'?.052:.058)}px ${font}`;
    const title=d.template==='lyric'&&d.quote?'quote':'title';
    const lines=field(title,maxWidth,d.template==='lyric'?4:2),lineHeight=unit*.081;
    // Reserve the lower safe area for secondary text in every aspect ratio.
    y=Math.min(y,h-pad-lines.length*lineHeight-unit*.12);
    for(const line of lines){ctx.fillText(line,x,y);y+=lineHeight;}
    ctx.globalAlpha=.8;ctx.font=`${unit*.021}px 'Segoe UI','Microsoft YaHei',sans-serif`;
    for(const line of field('subtitle',maxWidth,2)){ctx.fillText(line,x,y+unit*.02);y+=unit*.034;}
    if(d.note){ctx.globalAlpha=.65;ctx.font=`${unit*.017}px 'Segoe UI','Microsoft YaHei',sans-serif`;ctx.fillText(field('note',w-pad*2,1)[0],x,h-pad*.75);}
    if(d.showCredit){ctx.textAlign='left';ctx.globalAlpha=.55;ctx.font=`${unit*.012}px 'Segoe UI',sans-serif`;ctx.fillText('MADE IN RIPPLE',pad,h-pad*.48);}
    ctx.globalAlpha=1;return{width:w,height:h,truncated};
  }
  // Attachments are in-memory references only. They follow undo branches without
  // serializing image objects or duplicating the cover for every keystroke.
  function history(initial,limit=48,attachment=null){
    let values=[{design:normalize(initial),attachment}],cursor=0,lastKey='',lastTime=0;
    function same(a,b){return a.attachment===b.attachment&&JSON.stringify(a.design)===JSON.stringify(b.design);}
    return{
      push(value,key='',now=Date.now(),attachment=values[cursor].attachment){
        const next={design:normalize(value),attachment};
        if(same(next,values[cursor]))return;
        const merge=key&&key===lastKey&&now>=lastTime&&now-lastTime<600&&cursor===values.length-1&&cursor>0;
        values.length=cursor+1;
        if(merge&&same(next,values[cursor-1])){
          values.pop();cursor--;lastKey='';return;
        }
        if(merge)values[cursor]=next;
        else{values.push(next);if(values.length>limit)values.shift();cursor=values.length-1;}
        lastKey=key;lastTime=now;
      },
      move(delta){cursor=Math.max(0,Math.min(values.length-1,cursor+delta));lastKey='';return{...values[cursor].design};},
      attachment:()=>values[cursor].attachment,
      inspect:()=>({undo:cursor,redo:values.length-1-cursor,entries:values.length})
    };
  }
  const api={FORMATS,SCHEMA,MAX_IMAGE,MAX_FILE,defaults,normalize,png,project,serialize,crop,wrap,paint,history};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.CreativeCore=api;
})(typeof window==='object'?window:globalThis);

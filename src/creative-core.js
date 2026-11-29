/* Portable design data. Media files, playback addresses and accounts are never serialized. */
(function(root){
  'use strict';
  const FORMATS={desktop:[1920,1080],wide:[2560,1440],portrait:[1080,1920],square:[1080,1080]};
  const SCHEMA='ripple.creative-project',MAX_IMAGE=12*1024*1024,MAX_FILE=26*1024*1024;
  const defaults={template:'quiet',format:'desktop',tone:'dark',position:'right',font:'serif',title:'留一点空白',subtitle:'给自己，也给此刻。',quote:'',note:'',shade:24,zoom:100,panX:50,panY:50,showCredit:false};
  const text=(v,n)=>typeof v==='string'?v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').slice(0,n):'';
  const num=(v,min,max,fallback)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback;
  function normalize(raw={}){
    const v={...defaults};
    for(const [key,values]of Object.entries({template:['quiet','lyric','sleeve'],format:Object.keys(FORMATS),tone:['dark','light'],position:['left','center','right'],font:['serif','sans']}))if(values.includes(raw?.[key]))v[key]=raw[key];
    for(const [key,n]of Object.entries({title:90,subtitle:150,quote:240,note:120}))if(typeof raw?.[key]==='string')v[key]=text(raw[key],n);
    for(const [key,min,max]of [['shade',0,80],['zoom',100,180],['panX',0,100],['panY',0,100]])v[key]=num(raw?.[key],min,max,defaults[key]);
    v.showCredit=raw?.showCredit===true;return v;
  }
  function png(value,required=false){
    if(!value&&!required)return '';
    if(typeof value!=='string'||value.length>MAX_IMAGE||!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value))throw Error('画面数据无效或超过大小限制');
    return value;
  }
  function project(raw){
    if(raw?.schema!==SCHEMA||raw?.version!==1)throw Error('这不是受支持的 Ripple 氛围工程');
    return{schema:SCHEMA,version:1,design:normalize(raw.design),background:png(raw.background,true),cover:png(raw.cover),createdAt:text(raw.createdAt,40)};
  }
  function serialize(raw){const result=JSON.stringify(project(raw));if(result.length>MAX_FILE)throw Error('氛围工程过大');return result;}
  function crop(sw,sh,w,h,design){
    const d=normalize(design),scale=Math.max(w/sw,h/sh)*d.zoom/100,width=w/scale,height=h/scale;
    return{x:Math.max(0,sw-width)*d.panX/100,y:Math.max(0,sh-height)*d.panY/100,width,height};
  }
  function wrap(ctx,value,maxWidth,maxLines){
    const units=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value)].map(u=>u.segment):Array.from(value);
    const lines=[];let line='';
    for(let i=0;i<units.length;i++){
      const u=units[i];if(u==='\n'||line&&ctx.measureText(line+u).width>maxWidth){lines.push(line);line=u==='\n'?'':u;}else line+=u;
      if(lines.length===maxLines){let last=lines[maxLines-1];while(last&&ctx.measureText(last+'…').width>maxWidth)last=Array.from(last).slice(0,-1).join('');lines[maxLines-1]=last+'…';return lines;}
    }
    if(line||!lines.length)lines.push(line);return lines;
  }
  function paint(canvas,design,background,cover,previewMax=0){
    const d=normalize(design),[w,h]=FORMATS[d.format],ctx=canvas.getContext('2d'),scale=previewMax>0?Math.min(1,previewMax/Math.max(w,h)):1;canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);ctx.scale(scale,scale);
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
    const title=d.template==='lyric'?(d.quote||d.title):d.title,lines=wrap(ctx,title,maxWidth,d.template==='lyric'?4:2),lineHeight=unit*.081;
    // Reserve the lower safe area for secondary text in every aspect ratio.
    y=Math.min(y,h-pad-lines.length*lineHeight-unit*.12);
    for(const line of lines){ctx.fillText(line,x,y);y+=lineHeight;}
    ctx.globalAlpha=.8;ctx.font=`${unit*.021}px 'Segoe UI','Microsoft YaHei',sans-serif`;
    for(const line of wrap(ctx,d.subtitle,maxWidth,2)){ctx.fillText(line,x,y+unit*.02);y+=unit*.034;}
    if(d.note){ctx.globalAlpha=.65;ctx.font=`${unit*.017}px 'Segoe UI','Microsoft YaHei',sans-serif`;ctx.fillText(wrap(ctx,d.note,w-pad*2,1)[0],x,h-pad*.75);}
    if(d.showCredit){ctx.textAlign='left';ctx.globalAlpha=.55;ctx.font=`${unit*.012}px 'Segoe UI',sans-serif`;ctx.fillText('MADE IN RIPPLE',pad,h-pad*.48);}
    ctx.globalAlpha=1;return{width:w,height:h};
  }
  function history(initial,limit=48){
    let values=[normalize(initial)],cursor=0,lastKey='',lastTime=0;
    return{
      push(value,key='',now=Date.now()){
        const next=normalize(value);if(JSON.stringify(next)===JSON.stringify(values[cursor]))return;
        const merge=key&&key===lastKey&&now-lastTime<600&&cursor===values.length-1&&cursor>0;
        values=values.slice(0,cursor+1);if(merge)values[cursor]=next;else{values.push(next);if(values.length>limit)values.shift();cursor=values.length-1;}lastKey=key;lastTime=now;
      },
      move(delta){cursor=Math.max(0,Math.min(values.length-1,cursor+delta));lastKey='';return{...values[cursor]};},
      inspect:()=>({undo:cursor,redo:values.length-1-cursor,entries:values.length})
    };
  }
  const api={FORMATS,SCHEMA,MAX_IMAGE,MAX_FILE,defaults,normalize,png,project,serialize,crop,wrap,paint,history};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.CreativeCore=api;
})(typeof window==='object'?window:globalThis);

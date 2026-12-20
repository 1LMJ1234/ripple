/* The light and the lyric mask use the same media time and local baseline.
   This module owns no clock, layout reads or animation frames. */
(function(root){
  'use strict';
  const E=typeof module!=='undefined'?require('./listening-engine'):root.ListeningEngine;
  const clamp=(v,min=0,max=1)=>Math.min(max,Math.max(min,v));
  const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
  const halfWidth=g=>Math.max(3,(g.rx??g.advance*.55)*.9);
  const visible=g=>!g.space&&!g.secondary&&/[\p{L}\p{N}]/u.test(g.text);

  function plan(composition){
    const {glyphs,duration,timed,vertical}=composition;
    if(duration<.42||!glyphs.length)return [];
    const marks=[];
    if(timed)for(const g of glyphs){
      if(!visible(g)||g.readable&&!g.sweep||!(g.end>g.start))continue;
      if(g.sweep?.parts){
        for(const part of g.sweep.parts){
          if(part.endTime>part.startTime)marks.push({g,start:part.startTime,end:part.endTime,sung:true,vertical});
        }
      }else marks.push({g,start:g.start,end:g.end,sung:true,vertical});
    }
    // Ordinary LRC and the plain-text option have one stationary light.
    // Never use estimated letter entrances as sung word boundaries.
    if(!marks.length){
      const g=glyphs.find(g=>g.hero&&visible(g))||glyphs.find(visible);
      if(g)marks.push({g,start:g.lineStart,end:g.lineStart+duration,sung:false,vertical});
    }
    // Adjacent words hand off in place. At a wrap or after a rest the old
    // beam fades first, so it never sweeps backwards over a whole line.
    for(let i=1;i<marks.length;i++){
      const a=marks[i-1],b=marks[i];
      const cross=vertical?'x':'y';
      if(b.start-a.end<=.12&&Math.abs(a.g[cross]-b.g[cross])<.6*Math.max(a.g.size,b.g.size)){
        a.connectedEnd=b.connectedStart=true;
      }else a.next=b.start;
    }
    return marks;
  }

  function locate(marks,time,shot){
    if(!marks?.length||!shot||!shot.zoom)return null;
    let mark;
    for(const item of marks){
      if(item.start>time)break;
      if(time<item.end+.32)mark=item;
    }
    if(!mark)return null;
    const {g,start,end,sung}=mark,span=end-start,age=time-start;
    const progress=g.sweep?E.sweepProgress(g.sweep,time):sung?clamp(age/Math.max(.001,span)):null;
    const along=g.sweep?(2*progress-1)*halfWidth(g)*(g.rtl?-1:1):0;
    const angle=g.angle*Math.PI/180;
    const dx=g.x+Math.cos(angle)*along-shot.worldX,dy=g.y+Math.sin(angle)*along-shot.worldY;
    const x=shot.x+(dx*shot.cos-dy*shot.sin)*shot.zoom;
    const y=shot.y+(dx*shot.sin+dy*shot.cos)*shot.zoom;
    const attack=mark.connectedStart?1:smooth(age/Math.min(.16,span*.55));
    const release=mark.next===undefined?.32:clamp(mark.next-end,0,.32);
    const lead=release<.12?Math.min(span*.3,.08):0;
    const tail=mark.connectedEnd?1:1-smooth((time-end+lead)/Math.max(.001,release+lead));
    const emphasis=sung?smooth((span-.21)/.42):.72;
    const weight=attack*tail*(.42+.58*emphasis)*(shot.alpha??1);
    return {x,y,em:g.size*shot.zoom,weight,age,span,progress,emphasis,rtl:g.rtl,hero:g.hero,
      text:g.text,angle:angle+shot.angle,vertical:mark.vertical,sung};
  }

  // A feathered fan of rays, built once per palette. The vertical mask makes
  // the beam dissolve into the page before the companion captions.
  function makeBeam(light,hue){
    const image=document.createElement('canvas');
    image.width=256;image.height=384;
    const brush=image.getContext('2d');
    const color='hsla('+(38+hue)+',76%,'+(light?38:74)+'%,';
    brush.translate(128,0);
    for(const [offset,width,alpha] of [[0,76,.34],[-9,31,.34],[24,20,.19],[-40,14,.17],
        [-19,4,.29],[12,6,.20],[36,3,.11],[-27,2,.10],[2,1.5,.08]]){
      brush.save();
      brush.transform(1,0,offset/580,1,offset*.55,0);
      const stripe=brush.createLinearGradient(-width,0,width,0);
      for(const [pos,strength] of [[0,0],[.27,.45],[.5,1],[.73,.45],[1,0]]){
        stripe.addColorStop(pos,color+alpha*strength+')');
      }
      brush.fillStyle=stripe;brush.fillRect(-width,0,width*2,384);brush.restore();
    }
    brush.globalCompositeOperation='destination-in';
    const fade=brush.createLinearGradient(0,0,0,384);
    for(const [position,opacity] of [[0,0],[.24,.47],[.60,1],[.76,.7],[.91,.13],[1,0]]){
      fade.addColorStop(position,'rgba(0,0,0,'+opacity+')');
    }
    brush.fillStyle=fade;brush.fillRect(-128,0,256,384);
    return image;
  }

  function createPainter(){
    let beam,key;
    function release(){
      if(beam)beam.width=beam.height=1;
      beam=key=null;
    }
    function paint(ctx,spot,area,light,tuning,texture,duet){
      const {x,y,em,weight,age,span,emphasis,rtl}=spot;
      const {lamp,glow,focus,hue,level,energy}=tuning;
      const brightness=clamp(weight*lamp*glow*level*focus*(duet?.74:1)*(1+energy*.18),0,1.3);
      if(brightness<.005||em<4||x<area.x||x>area.x+area.width||y<area.y||y>area.y+area.height)return 0;
      const palette=light+'|'+hue;
      if(!beam||key!==palette){release();beam=makeBeam(light,hue);key=palette;}
      const scale=clamp(em,18,132);
      const length=Math.min(area.height*1.55,Math.max(3.8*scale,area.height*.96));
      const width=Math.min(area.width*.74,scale*4.8);
      const sign=rtl?-1:1;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(sign*.52);
      ctx.globalAlpha=clamp(brightness*(light?.32:.58));
      ctx.drawImage(beam,-width*.5,-length*.67,width,length);
      ctx.restore();

      // The reflection stays behind the letters. It has no independent
      // animation on a seek and never underlines successive untimed words.
      ctx.save();ctx.beginPath();ctx.rect(area.x,area.y,area.width,area.height);ctx.clip();
      ctx.translate(x,y);ctx.rotate(spot.angle);
      const radius=Math.min(scale*1.56,area.width*.23);
      ctx.globalAlpha=clamp(brightness*(light?.14:.32));
      ctx.drawImage(texture,-radius,-radius*.91,radius*2,radius*1.82);
      const strength=emphasis*brightness*smooth(age/.20)*(1-smooth((age-span+.08)/.26));
      if(strength>.01){
        const t=age/Math.max(.4,span);
        const size=radius*(.85+.18*Math.sin(t*Math.PI));
        if(spot.vertical)ctx.rotate(-Math.PI*.5);
        ctx.translate(0,scale*.58);ctx.rotate(-sign*.11);
        ctx.globalAlpha=clamp(strength*(light?.33:.66));
        ctx.drawImage(texture,-size*.88,-2.6,size*1.76,5.2);
        ctx.globalAlpha=clamp(strength*.34);
        ctx.drawImage(texture,-size*.9,-scale*.22,size*1.8,scale*.44);
        for(let i=0;i<2;i++){
          const k=(age*.68+i*.5)%1;
          const rx=size*(.46+1.24*k),ry=rx*.15;
          const edge=ctx.createLinearGradient(-rx,0,rx,0);
          const tint='hsla('+(38+hue)+',74%,'+(light?30:79)+'%,';
          edge.addColorStop(0,tint+'0)');edge.addColorStop(.42,tint+'1)');
          edge.addColorStop(.80,tint+'.44)');edge.addColorStop(1,tint+'0)');
          ctx.globalAlpha=clamp(strength*Math.sin(Math.PI*k)**2*.72);
          ctx.lineWidth=clamp(scale*.015,.65,1.35);
          ctx.strokeStyle=edge;ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,.08,Math.PI-.08);ctx.stroke();
        }
      }
      ctx.restore();
      return brightness;
    }
    return {paint,release};
  }

  const api={halfWidth,plan,locate,createPainter};
  if(typeof module!=='undefined')module.exports=api;
  else root.PVFocus=api;
})(typeof window!=='undefined'?window:globalThis);

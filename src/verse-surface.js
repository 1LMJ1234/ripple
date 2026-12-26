/* Reflected light is a shallow band below the final baseline. The DOM owns
   layout, selectable text and the real word sweep. This layer cannot catch a
   pointer, read the scene framebuffer or introduce a second animation clock. */
(() => {
  'use strict';
  const surfaces={
    rain_court:'pool',sun_gate:'tide',ferro_tide:'ferro',glass_chimes:'glass',forest_glow:'brook',
    dusk_beacon:'tide',tidal:'tide',lunar:'tide',lightsea:'tide',city_lights:'pool',hanabi:'pool',
    neon_alley:'street',rain_platform:'street',metal_tide:'ferro',sleeve_exhibit:'glass',
    sand_garden:'sand',sanctum:'glass',argent:'ferro',night_radio:'wood'
  };
  const {min,max,sin,cos,ceil,abs}=Math;
  let layer,ctx,mask,ink,active;
  function clear(){
    if(layer)layer.hidden=true;
    active=null;
  }
  function build(line,q){
    clear();
    const {node,id,units,geo:g,profile}=line,mode=surfaces[id];
    const prefs=document.body.dataset;
    if(!mode||prefs.captionProjection==='off'||prefs.captionReadability==='none'||
       prefs.captionInk!=='auto'||node.parentNode.hasAttribute('data-overlong')||!g?.cells.length)return;
    const em=g.em;
    if(em<17||g.width<12||g.width>g.screenW+1)return;
    let end=0;
    for(let i=0;i<units.length;i++)if(!units[i].blank)end=max(end,g.cells[i].y);
    let left=g.width,right=0;
    const row=[];
    for(let i=0;i<units.length;i++){
      const v=g.cells[i];
      if(units[i].blank||abs(v.y-end)>em*.44||v.h>em*2.1||v.w<1)continue;
      row.push(i);left=min(left,v.x-v.w/2);right=max(right,v.x+v.w/2);
    }
    if(!row.length||right-left<5)return;
    const ground=mode==='sand'||mode==='wood';
    const liquid=['pool','tide','brook','street'].includes(mode);
    const polished=!ground&&!liquid;
    // Protect the translation and the next line with the actual glyph range.
    // A full-width flex child is not necessarily full-width ink.
    const cap=ground?.36:polished?.53:mode==='street'?.64:.81;
    const anchorY=end+em*.57;
    const edge=ceil(.53*em),origin=left-edge,width=ceil(right-left+2*edge);
    const h=ceil(em*cap);
    const protect=[];
    for(const sibling of node.parentNode.children){
      if(sibling===node||!['focusLyricTrans','focusLyricNext'].includes(sibling.id)||
         !sibling.textContent||!sibling.offsetHeight)continue;
      const range=new Range();range.selectNodeContents(sibling);
      for(const box of range.getClientRects()){
        const y=box.top-g.top-anchorY;
        if(y<h+2&&box.bottom>g.top+anchorY){
          protect.push({x:box.left-g.left-origin-5,y:y-3,w:box.width+10,h:box.height+6});
        }
      }
    }
    const dpr=min(q===0?.85:q===1?1.2:1.55,g.dpr,1500/width);
    const W=ceil(width*dpr),H=max(4,ceil(h*dpr));
    if(!layer){
      layer=document.createElement('canvas');
      layer.className='verse-surface';layer.hidden=true;layer.setAttribute('aria-hidden','true');
      node.parentNode.after(layer);ctx=layer.getContext('2d');
      mask=document.createElement('canvas');ink=mask.getContext('2d');
    }
    if(layer.width!==W||layer.height!==H){layer.width=W;layer.height=H;}
    const height=ceil(em*dpr*1.25);
    if(mask.width!==W||mask.height!==height){mask.width=W;mask.height=height;}
    const style=getComputedStyle(node),primary=profile[2],ambient=profile[3];
    ink.setTransform(1,0,0,1,0,0);ink.clearRect(0,0,W,height);
    ink.setTransform(dpr,0,0,-dpr,0,height);
    ink.textBaseline='alphabetic';ink.textAlign='center';ink.direction=node.dir==='rtl'?'rtl':'ltr';
    const paint=ink.createLinearGradient(0,0,0,height/dpr);
    paint.addColorStop(0,ambient);paint.addColorStop(1,primary);
    ink.fillStyle=ground?'#130e0a':paint;
    ink.letterSpacing=style.letterSpacing==='normal'?'0px':style.letterSpacing;
    for(const i of row){
      const v=g.cells[i],span=units[i].span;
      const cs=span.classList.contains('lyric-focus-unit')?getComputedStyle(span):style;
      ink.font=cs.fontStyle+' '+cs.fontWeight+' '+cs.fontSize+' '+cs.fontFamily;
      // Keep shaping intact for joining scripts and ligatures.
      ink.fillText(span.textContent,v.x-origin,em*1.01,v.w*1.07);
    }
    ink.setTransform(1,0,0,1,0,0);
    Object.assign(layer.style,{width:width+'px',height:h+'px',marginLeft:origin+'px',marginTop:anchorY+'px'});
    const fade=ctx.createLinearGradient(0,0,0,H);
    fade.addColorStop(0,'#fff');fade.addColorStop(.37,'#ffffff9e');fade.addColorStop(1,'#ffffff00');
    active={id,mode,q,liquid,polished,ground,protect,origin,W,H,em,dpr,left:g.left,top:g.top,
      baseline:end,primary,ambient,fade,stamp:-Infinity,opacity:0,frame:0,first:row[0]};
  }
  function render(line,s,t,gain=1){
    const a=active;
    if(!a||line.id!==a.id)return;
    const {mode,liquid,ground,polished,W,H,dpr,em,origin,protect}=a;
    const stamp=Math.floor(t*(a.q===0?12:a.q===1?18:25));
    if(a.stamp===stamp)return;
    a.stamp=stamp;
    const e=em*dpr,p=line.pointer,gate=(1-s.travel)*(1-s.exit);
    const g=line.geo,cell=g.cells[line.indices[min(s.count-1,Math.floor(s.front))]];
    const ready=!['characters','rise','mist','highlight'].includes(line.node.dataset.reveal)||
      s.front>=line.units[a.first].index;
    if(gate<.015||gain<=0||!ready){layer.hidden=true;return;}
    layer.hidden=false;
    const power=min(1,max(0,gain))*gate;
    const focus=p&&cell&&abs(cell.y-a.baseline)<em*.44?(p.x*g.screenW-g.left-origin)*dpr:-1;
    const phase=1.6*t+s.low*.26,voice=min(1,s.voice),lift=min(1,s.lift);
    const opacity=power*(ground?.70:mode==='street'?.46:mode==='brook'?.38:mode==='ferro'?.36:polished?.43:.59);
    ctx.clearRect(0,0,W,H);
    // Compress with distance. Each strip bends with the same audio phase,
    // so seeking to a given point also restores its water distortion.
    const bands=ground?1:min(H,a.q===0?7:polished?12:26);
    for(let j=0;j<bands;j++){
      const f=j/bands,k=(j+1)/bands;
      const y=Math.floor(f*H),bottom=Math.floor(k*H);
      let dx=0,dy=0,loss=1;
      if(liquid){
        dx=(sin(phase*1.7+f*21)+.54*sin(phase*2.3-f*58)+.33*cos(f*131-phase))*
          e*(.029+f*.14+lift*.021);
        dy=sin(f*31+phase)*f*.052;
        loss=.84+.13*sin(phase*1.25+f*39)+.09*cos(phase*1.66-f*102);
      }else if(polished){
        dx=e*f*(.055*sin(t+f*8)+.04*s.mid);
        dy=.014*sin(f*16+phase);
      }
      ctx.globalAlpha=min(1,opacity*loss);
      const y0=max(0,(f*(.93+.07*f)+dy)*mask.height);
      const span=min(mask.height-y0,mask.height*(k-f)*1.07);
      if(span>0)ctx.drawImage(mask,0,y0,W,span,dx,y,W,bottom-y);
    }
    if(focus>=0&&voice>.006&&!ground){
      ctx.save();ctx.globalAlpha=power*(.21+.28*voice);
      ctx.globalCompositeOperation='source-atop';
      const r=e*1.18;
      const light=ctx.createLinearGradient(focus-r,0,focus+r,0);
      light.addColorStop(0,'#fff0');light.addColorStop(.48,'#fff');light.addColorStop(1,'#fff0');
      ctx.fillStyle=light;ctx.fillRect(focus-r,0,r*2,H);ctx.restore();
      if(liquid){
        ctx.save();ctx.strokeStyle=a.primary;ctx.lineWidth=max(.6,dpr*.78);
        for(let i=0;i<2;i++){
          const age=(p.phase*.62+i*.46)%1;
          ctx.globalAlpha=(1-age)*power*voice*.54;
          ctx.beginPath();ctx.ellipse(focus,H*(.25+age*.28),e*(.29+age*1.03),e*(.024+age*.083),0,.06,Math.PI*.95);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.globalAlpha=1;ctx.globalCompositeOperation='destination-in';ctx.fillStyle=a.fade;
    ctx.fillRect(0,0,W,H);ctx.globalCompositeOperation='source-over';
    for(const safe of protect)ctx.clearRect(safe.x*dpr,safe.y*dpr,safe.w*dpr,safe.h*dpr);
    a.opacity=opacity;a.frame++;
  }
  function inspect(){
    if(!active||layer.hidden)return null;
    const {id,mode,W,H,opacity,frame,protect}=active;
    return {id,mode,W,H,opacity,frame,protected:protect.length};
  }
  window.VerseSurface={build,render,clear,inspect};
})();

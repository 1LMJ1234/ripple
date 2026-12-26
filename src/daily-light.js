/* 光潮 · a player surface driven by the same clock and analyzer as the scenes. */
(()=>{
  'use strict';
  const modes={full:'流动',still:'静止',off:'关闭'};
  const stage=document.querySelector('#playerView .player-stage');
  const cover=stage.querySelector('#coverWrap'),bar=stage.querySelector('.transport');
  const toggle=document.querySelector('#dailyLightToggle'),copy=stage.querySelector('.track-copy');
  const text=new Float32Array([.35,.57,.84]);
  let canvas=document.querySelector('#dailyLight'),kind='',draw,error='',lastImage,origin,choice,lastTheme;
  let active=false,dirty=true,animated=false,resize=true,quiet=false,option='full',frames=0,presses=0;
  let target=DailyPalette.theme(),source='theme',time=0,last=0,until=0,left=0,top=0,day=false;
  const colors=new WeakMap();
  const palette=new Float32Array(target),pointer=new Float32Array([.5,.5,0,0]);
  const levels=new Float32Array(4),anchor=new Float32Array([.19,.43,.16,0]),taps=new Float32Array(9);
  const space=new Float32Array(4),section=new Float32Array([1,0,0,0]);
  let lastField=null;
  const hand=[.5,.5,0];
  const trail=createDailyTrail(),tapTimes=new Float64Array(3);
  const scene={width:1,height:1,base:.82,day,scale:1,quality:1,quiet,amount:1,time,levels,pointer,anchor,taps,palette,text,trail,space,section};
  const clamp=n=>Math.min(1,Math.max(0,n||0));
  const blend=(x,y,f)=>Math.abs(x-y)<.001?y:x+(y-x)*f;
  // The short instrumental line shares the scene FFT and frame clock. Give it
  // private release values, so leaving this page cannot change another scene.
  const trace=new Float32Array(64);
  let lastTrace=0,traceFrames=0,traceCanvas=null,traceTrack=-1;
  function instrumental(now){
    if(state.lyricEmptyReason!=='pure'||quiet){
      traceCanvas=null;lastTrace=0;return;
    }
    if(!traceCanvas?.isConnected)traceCanvas=copy.querySelector('.instrumental-trace canvas');
    if(!traceCanvas)return;
    if(traceTrack!==state.trackSelectionGeneration||!lastTrace){
      traceTrack=state.trackSelectionGeneration;trace.fill(0);lastTrace=0;
    }
    const elapsed=now-lastTrace;
    if(lastTrace&&elapsed<31)return;
    const pen=traceCanvas.getContext('2d');
    if(!pen)return;
    updateColumns(trace,Math.min(.09,elapsed*.001),false);
    lastTrace=now;traceFrames++;
    SpectrumLine.paint(pen,trace,palette,day,section[1]);
  }
  const rgb=(a,offset=0,brightness=1)=>a.slice(offset,offset+3).map(v=>Math.round(255*v*brightness)).join(' ');
  function wake(){
    if(active){
      dirty=true;state.nextRenderAt=0;scheduleRenderTick();
    }
  }
  // The 2D path uses the same colors, attack, tap timing and height envelope.
  function flat(ctx){
    const spot=document.createElement('canvas');spot.width=spot.height=32;
    const brush=spot.getContext('2d');
    const halo=brush.createRadialGradient(16,16,0,16,16,16);
    halo.addColorStop(0,'white');halo.addColorStop(.19,'rgba(255,255,255,.67)');
    halo.addColorStop(.47,'rgba(255,255,255,.16)');halo.addColorStop(1,'transparent');
    brush.fillStyle=halo;brush.fillRect(0,0,32,32);
    brush.globalCompositeOperation='source-in';
    return ({width:w,height:h,scale:r,base:b,amount,time:t,day})=>{
      ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h);
      const darken=day?.64:1;
      const a='rgb('+rgb(palette,0,darken)+')',b2='rgb('+rgb(palette,3,darken)+')';
      const color=ctx.createLinearGradient(0,0,w,0);
      color.addColorStop(0,a);color.addColorStop(.6,b2);color.addColorStop(1,a);
      const [spread,depth,yaw,mist]=space,[phase,lift,direction]=section;
      const radius=anchor[2]*h;
      ctx.save();
      ctx.translate(anchor[0]*w,anchor[1]*h);
      const arc=ctx.createLinearGradient(-radius*1.35,-radius,radius*1.35,radius);
      arc.addColorStop(0,a);arc.addColorStop(.35,b2);arc.addColorStop(.65,a);arc.addColorStop(1,b2);
      ctx.strokeStyle=ctx.fillStyle=arc;
      for(let i=0;i<3;i++){
        const distance=1.21+i*(.09+depth*.23)+lift*(.23+i*.076);
        const rx=radius*distance*(1+spread*.56),ry=radius*distance*(1-.12*spread+.08*depth);
        const tilt=-.37+.26*i+.21*yaw,angle=t*(.34-i*.058)+i*2.1+lift*.47;
        ctx.save();ctx.rotate(tilt);
        ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,angle,angle+3.97);
        for(const [line,opacity] of [[10,.036],[3,.075],[1,.39]]){
          ctx.lineWidth=line;ctx.globalAlpha=opacity*amount*(1-.19*i+lift*.34);ctx.stroke();
        }
        for(let j=0;j<16;j++){
          const a=angle+3.97-j*.073;
          const d=1+Math.sin(4.568*j)*(.026+mist*.11+lift*.28);
          ctx.globalAlpha=clamp((1-j/16)*amount*.78);
          ctx.beginPath();ctx.arc(rx*d*Math.cos(a),ry*d*Math.sin(a),j?.69:1.8,0,Math.PI*2);ctx.fill();
        }
        ctx.restore();
      }
      if(lift>0){
        for(let i=0;i<66;i++){
          const p=(i%33)/33;
          const a=i*Math.PI+direction*phase*2.4+p*2.04;
          const d=radius*(1.2+phase*(.9+spread+p+mist*.42));
          ctx.globalAlpha=clamp(lift*(.31+.68*p)*amount);
          ctx.beginPath();ctx.arc(d*Math.cos(a),d*Math.sin(a)*(.69+.24*depth),.83+(i%4)*.24,0,Math.PI*2);ctx.fill();
        }
      }
      ctx.restore();
      ctx.strokeStyle=ctx.fillStyle=color;
      for(let i=0;i<32;i++){
        const group=i>>4,v=(i%16)/15;
        ctx.beginPath();
        const lip=i%16===0||i%16===15;
        ctx.globalAlpha=(lip?.48:.115)*amount;
        ctx.lineWidth=lip?1.25:.82;
        for(let j=0;j<=96;j++){
          const x=j/96;
          const p=x*6.28-t*.48+group*1.56;
          const edge=Math.pow(Math.abs(2*x-1),3);
          const offer=Math.exp(-Math.pow((x-pointer[0])*6,2))*pointer[2];
          let y=b-.113+(.031+.056*levels[0]+.028*depth)*Math.sin(p)-edge*(.34+.09*Math.sin(p)+lift*.093)+
            (v-.5)*(.187+edge*.25)*Math.cos(1.6*p+v)+offer*(pointer[1]-b+.11)*.33;
          for(let k=2;k<9;k+=3)if(taps[k]){
            const delta=Math.hypot((x-taps[k-2])*w/h,y-taps[k-1])-.39*taps[k];
            y-=.039*Math.cos(34*delta)*Math.exp(-90*delta*delta)*(1-taps[k]/1.8);
          }
          ctx.lineTo(x*w,y*h);
        }
        ctx.stroke();
        if(lip){
          ctx.lineWidth=8;ctx.globalAlpha=.036*amount;ctx.stroke();
          ctx.lineWidth=20;ctx.globalAlpha=.017*amount;ctx.stroke();
        }
      }
      for(let i=0;i<112;i++){
        const x=(i*.28313+.014*t)%1,y=b-.063-((i*.1381+t*.04)%1)*.56;
        ctx.globalAlpha=(.23+.19*Math.cos(i+t))*amount;
        ctx.beginPath();ctx.arc(x*w,y*h,.52+(i%5)*.26,0,Math.PI*2);ctx.fill();
      }
      ctx.lineWidth=1;
      for(let j=0;j<9;j+=3)if(taps[j+2]>0){
        const life=taps[j+2]/1.8,cx=taps[j]*w,cy=taps[j+1]*h,radius=h*life*.69;
        ctx.beginPath();ctx.globalAlpha=.49*amount*(1-life)**2;
        ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.stroke();
        for(let i=0;i<24;i++){
          const d=radius*(.15+.89*(i*.137%1));
          ctx.globalAlpha=(1-life)*amount*.67;
          ctx.beginPath();ctx.arc(cx+Math.cos(i*2.36)*d,cy+Math.sin(i*2.36)*d,.78+i%3*.48,0,Math.PI*2);ctx.fill();
        }
      }
      if(trail.count){
        const data=trail.data;
        for(const side of [0,1]){
          brush.fillStyle=side?a:b2;
          brush.fillRect(0,0,32,32);
          for(let i=side*5;i<trail.count*5;i+=10){
            const d=data[i+2];
            ctx.globalAlpha=clamp(data[i+3]*amount);
            ctx.drawImage(spot,w*data[i]-d*.5,h*data[i+1]-d*.5,d,d);
          }
        }
      }
      ctx.globalAlpha=1;
      ctx.translate((text[0]+text[2])*w/2,text[1]*h-h*.153);
      ctx.scale((text[2]-text[0])*w*.672,h*.268);
      const shade=ctx.createRadialGradient(0,0,.33,0,0,1.17);
      shade.addColorStop(0,'rgba(0,0,0,.94)');shade.addColorStop(1,'rgba(0,0,0,0)');
      ctx.globalCompositeOperation='destination-out';ctx.fillStyle=shade;
      ctx.fillRect(-1.2,-1.2,2.4,2.4);
      ctx.globalCompositeOperation='source-over';
    };
  }
  function fallback(){
    if(kind==='2d')return;
    const replacement=canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas=replacement;
    kind='2d';draw=flat(canvas.getContext('2d'));resize=true;wake();
  }
  function init(){
    try{
      const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,depth:false,stencil:false,powerPreference:'low-power'});
      if(!gl)return fallback();
      draw=DailySurface.create(gl);
      kind='webgl2';
      canvas.addEventListener('webglcontextlost',fallback,{once:true});
    }catch(e){error=String(e.message).slice(0,280);fallback();}
  }
  function sample(image,base){
    if(!image)return {colors:base,cover:false};
    if(!colors.has(image)){
      try{
        const chip=document.createElement('canvas');chip.width=chip.height=24;
        const ctx=chip.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0,24,24);
        colors.set(image,ctx.getImageData(0,0,24,24).data);
      }catch{colors.set(image,null);}
    }
    const pixels=colors.get(image);
    return pixels?DailyPalette.palette(pixels,base):{colors:base,cover:false};
  }
  // A scene may use the same palette while the daily canvas is unmounted.
  // Do not wake it or sample the image again on each frame.
  let swatch=null;
  function colorsFor(track,theme,fromCover){
    const src=fromCover&&track?RecordArt.artwork(track):'';
    const image=src?LyricBackdrop.artwork(src):null;
    if(!swatch||swatch.theme!==theme||swatch.image!==image||swatch.src!==src){
      swatch={...sample(image,DailyPalette.theme(theme)),src,image,theme};
    }
    return swatch;
  }
  // Share only two resolved colours. The existing decoder/cache owns artwork.
  function tint(track,theme,fromCover=true){
    const {colors}=colorsFor(track,theme,fromCover);
    const style=document.body.style;
    for(const [token,start] of [['--album-key',0],['--album-foil',3]]){
      const value='rgb('+rgb(colors,start)+')';
      if(style.getPropertyValue(token)!==value)style.setProperty(token,value);
    }
  }
  function syncColor(track,theme,fromCover,now){
    const result=colorsFor(track,theme,fromCover),{src,image}=result;
    if(origin===src&&choice===fromCover&&lastImage===image&&lastTheme===theme)return;
    if(origin!==src)anchor[3]=1;
    origin=src;lastImage=image;choice=fromCover;lastTheme=theme;
    target=result.colors;source=result.cover?'cover':'theme';
    if(!frames||quiet)palette.set(target);
    stage.style.setProperty('--daily-key',rgb(target));
    stage.style.setProperty('--daily-foil',rgb(target,3));
    dirty=true;until=now+1270;
  }
  function measure(){
    const a=stage.getBoundingClientRect(),c=cover.getBoundingClientRect(),r=bar.getBoundingClientRect();
    if(!a.width||!a.height)return false;
    const [w,h,scale]=DailyPalette.measure(a.width,a.height,devicePixelRatio,scene.quality,quiet);
    left=a.left;top=a.top;
    scene.width=a.width;scene.height=a.height;scene.scale=scale;
    scene.base=Math.max(.63,Math.min(.89,(r.top-top)/a.height));
    anchor[0]=(c.left-left+c.width*.5)/a.width;
    anchor[1]=(c.top-top+c.height*.5)/a.height;
    anchor[2]=c.width*.5/a.height;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const label=copy.getBoundingClientRect();
    text[0]=(label.left-left)/a.width;
    text[1]=(label.bottom-top)/a.height;
    text[2]=Math.min(.885,(label.right-left)/a.width);
    resize=false;dirty=true;return true;
  }
  let releaseTimer=0;
  function releaseBuffer(){
    clearTimeout(releaseTimer);releaseTimer=0;
    if(active)return;
    if(canvas.width>1)canvas.width=canvas.height=1;
  }
  function hide(browsing=false){
    if(!active){
      if(!browsing&&releaseTimer)releaseBuffer();
      return;
    }
    canvas.hidden=true;stage.removeAttribute('data-tide');active=animated=false;
    traceCanvas=null;lastTrace=0;
    trail.clear();taps.fill(0);hand[2]=pointer[2]=until=last=anchor[3]=0;
    levels.fill(0);section.fill(0);section[0]=1;space.fill(0);lastField=null;
    lastImage=origin=null;
    // Resizing a WebGL drawing buffer may wait for the GPU. Reuse the existing
    // one during a short trip to a list; release on hide or mode change.
    if(browsing)releaseTimer=setTimeout(releaseBuffer,2600);
    else releaseBuffer();
  }
  function frame(enabled,now,track,style,selected,theme){
    option=Object.hasOwn(modes,selected)?selected:'full';
    if(toggle.hidden===!!enabled)toggle.hidden=!enabled;
    if(toggle.dataset.flow!==option){
      toggle.dataset.flow=option;
      const nav=document.querySelector('.nav-item[data-view="player"]');
      if(nav)nav.dataset.flow=option;
      toggle.title='光潮 · '+modes[option]+'，点击切换到'+modes[next()];
      toggle.setAttribute('aria-label',toggle.title);
    }
    if(option==='off'||document.hidden)return hide();
    if(!enabled)return hide(state.activeView!=='player'&&state.mode==='lite');
    if(!active){
      if(releaseTimer){clearTimeout(releaseTimer);releaseTimer=0;}
      active=true;canvas.hidden=false;dirty=resize=true;
      if(!draw)init();
    }
    const still=option==='still'||!motionAllowed(),light=Appearance.resolved==='light';
    const quality=kind==='2d'?.58:state.qualityLevel;
    if(quiet!==still||scene.quality!==quality||day!==light){
      day=scene.day=light;quiet=scene.quiet=still;scene.quality=quality;
      dirty=resize=true;
      if(quiet){trail.clear();taps.fill(0);levels.fill(0);pointer[2]=hand[2]=anchor[3]=0;}
    }
    const amount=quiet?.81:.52+.72*clamp(state.intensity/100);
    if(scene.amount!==amount){scene.amount=amount;dirty=true;}
    const tide=quiet?'still':'full';
    if(stage.dataset.tide!==tide)stage.dataset.tide=tide;
    syncColor(track,theme,style==='cover',now);
    if(resize&&!measure())return;
    const live=!quiet&&state.playing;
    const field=SoundLab.visual();
    if(field!==lastField){
      if(lastField&&!quiet)until=Math.max(until,now+1350);
      lastField=field;dirty=true;
    }
    const dt=last?Math.min(.085,Math.max(.001,(now-last)/1000)):.016;
    last=now;
    if(live)until=Math.max(until,now+820);
    const moving=!quiet&&(live||until>now);
    if(!dirty&&!moving&&!animated)return;
    animated=moving;dirty=false;
    const smooth=moving?1-Math.exp(-dt*4.9):1;
    const impact=field.active?(.44+.56*field.intensity):0;
    space[0]=blend(space[0],field.width*impact,smooth);
    space[1]=blend(space[1],field.depth*impact,smooth);
    space[2]=blend(space[2],field.active?field.yaw:0,smooth);
    space[3]=blend(space[3],field.diffusion*impact,smooth);
    const cue=live&&state.visualFeatures?.passage;
    section[0]=cue?cue.phase:1;
    section[1]=cue?cue.lift:0;
    section[2]=cue?cue.direction*cue.strength:0;
    section[3]=blend(section[3],cue?cue.contrast:0,smooth);
    if(!quiet){
      const features=state.visualFeatures;
      const follow=1-Math.exp(-dt*7.8);
      levels[0]=blend(levels[0],live?clamp(features?.low*.97+features?.onset*.15):0,follow);
      levels[1]=blend(levels[1],live?clamp(features?.fastEnergy*1.8):0,follow);
      levels[2]=blend(levels[2],live?clamp(features?.high*3.8+features?.centroid*.74):0,follow);
      levels[3]=live?Math.max(clamp(features?.onset),levels[3]*Math.exp(-dt*5.2)):0;
      if(live)time+=dt*(.72+.72*levels[1]+.31*levels[3]);
      scene.time=time;
      for(let i=0;i<6;i++)palette[i]=blend(palette[i],target[i],1-Math.exp(-dt*4.7));
      for(let j=0;j<3;j++)pointer[j]=blend(pointer[j],hand[j],follow);
      pointer[3]=state.parallaxX||0;
      anchor[3]=blend(anchor[3],0,1-Math.exp(-dt*3.4));
      hand[2]*=Math.exp(-dt*2.36);
      for(let j=0;j<3;j++)if(taps[3*j+2]){
        const age=Math.max(.001,(now-tapTimes[j])/1000);
        taps[3*j+2]=age>=1.8?0:age;
      }
      trail.sample(now,scene.width,scene.height,levels[2],scene.quality<.8);
    }else palette.set(target);
    if(!moving){
      pointer[2]=0;levels.fill(0);taps.fill(0);anchor[3]=0;palette.set(target);
    }
    instrumental(now);draw(scene);frames++;
  }
  function interact(e){
    if(!active||quiet||document.hidden||!e.isPrimary)return;
    if(e.target.closest('button,input,.transport,[role=dialog],a,select,textarea,.cover-wrap,[contenteditable]')){
      trail.end(e.pointerId);return;
    }
    const now=performance.now(),x=e.clientX-left,y=e.clientY-top;
    hand[0]=clamp((e.clientX-left)/scene.width);
    hand[1]=clamp((e.clientY-top)/scene.height);
    hand[2]=1;
    const tap=e.type==='pointerdown'&&e.button===0;
    until=Math.max(until,now+(tap?1970:1290));
    if(tap){
      if(e.isTrusted)stage.setPointerCapture(e.pointerId);
      trail.begin(e.pointerId,x,y,now);
      tapTimes.copyWithin(1,0,2);tapTimes[0]=now;
      taps.copyWithin(3,0,6);taps[0]=hand[0];taps[1]=hand[1];taps[2]=.001;presses++;
    }else if(e.buttons&1)trail.move(e.pointerId,x,y,now,scene.width,scene.height);
    if(!animated)wake();
  }
  const next=()=>option==='full'?'still':option==='still'?'off':'full';
  toggle.addEventListener('click',()=>ListeningStudio.set('dailyLight',next()));
  for(const event of ['pointermove','pointerdown'])stage.addEventListener(event,interact,{passive:true,capture:true});
  for(const event of ['pointerleave','pointerup','pointercancel','lostpointercapture'])stage.addEventListener(event,e=>trail.end(e.pointerId));
  const observer=new ResizeObserver(()=>{resize=true;wake();});
  [stage,cover,bar,copy].forEach(element=>observer.observe(element));
  stage.addEventListener('transitionend',e=>{
    if(active&&(e.target===cover||e.target===copy||e.target===bar)&&e.propertyName==='transform'){resize=true;wake();}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)hide();else{resize=true;wake();}});
  window.DailyLight={frame,colorsFor,tint,animating:()=>animated,inspect:()=>({active,animated,kind,error,option,quiet,day,source,frames,presses,
    releasePending:!!releaseTimer,time,traceFrames,tracePeak:traceCanvas?Math.max(...trace):0,anchor:[...anchor],base:scene.base,levels:[...levels],palette:[...palette],taps:[...taps],
    space:[...space],section:[...section],trail:trail.count,pixels:canvas.width*canvas.height})};
})();

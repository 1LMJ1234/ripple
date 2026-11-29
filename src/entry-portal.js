(() => {
  'use strict';
  const TAU=Math.PI*2;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const smooth=x=>{const t=clamp(x);return t*t*(3-2*t);};
  const icon=new Image();
  icon.src='assets/ripple-launch-icon.png';
  let latest={active:false,count:0,drawn:0,progress:0},bootPortal=null;
  let nativeVisible=!window.ripple?.onWindowFirstShow;

  function start({duration=1080, density='rich', onComplete, onReveal, hold=false, waitForShell=false, style='portal'}={}){
    const layer=document.createElement('canvas');
    layer.setAttribute('aria-hidden','true');
    Object.assign(layer.style,{position:'fixed',inset:'0',width:'100%',height:'100%',zIndex:'2147483647',pointerEvents:'none'});
    document.body.append(layer);
    const ctx=layer.getContext('2d');
    const w=innerWidth,h=innerHeight;
    const ratio=Math.min(1.5,devicePixelRatio,Math.sqrt(2050000/(w*h)));
    layer.width=Math.round(w*ratio);layer.height=Math.round(h*ratio);
    ctx.scale(ratio,ratio);
    const x=w/2,y=h*.48,base=Math.min(w,h)*.205;
    const reach=Math.hypot(w/2,h*.54)+22;
    const colors=['255,211,143','255,154,73','255,236,203','174,130,254','110,212,255'];
    const sparkColors=colors.map(color=>'rgb('+color+')');
    const halos=colors.map(color=>{
      const sprite=document.createElement('canvas');sprite.width=sprite.height=36;
      const ctx=sprite.getContext('2d'),glow=ctx.createRadialGradient(18,18,0,18,18,18);
      glow.addColorStop(0,'rgba(255,250,236,1)');glow.addColorStop(.14,'rgba('+color+',.87)');
      glow.addColorStop(.40,'rgba('+color+',.21)');glow.addColorStop(1,'rgba('+color+',0)');
      ctx.fillStyle=glow;ctx.fillRect(0,0,36,36);return sprite;
    });
    const sparks=Array.from({length:({light:1510,rich:2420,full:3160})[density]||2420},(_,i)=>({
      offset:Math.random(),angle:Math.random()*TAU,
      force:16+Math.pow(Math.random(),1.8)*188,size:.4+Math.pow(Math.random(),1.9)*3.1,
      color:Math.floor(Math.random()*colors.length),flutter:Math.random()*TAU,
      spin:(Math.random()-.22)*.7,depth:.43+Math.random()*.85,
      glint:i%7===0,stream:i%4===0,arm:i%3
    }));
    const stats={active:true,count:sparks.length,drawn:0,progress:0,firstPaintMs:null,shellReadyMs:null,nativeShowMs:null,firstVisibleFrameMs:null};
    latest=stats;
    let raf=0,started,done=false,revealed=false,releaseFrom=0,releasedAt=null,visibleAt=null;
    const createdAt=performance.now();
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    function reveal(){
      if(done||!waitForShell||stats.shellReadyMs!==null)return;
      stats.shellReadyMs=performance.now();
    }
    function stop(){
      if(done)return;
      done=true;stats.active=false;cancelAnimationFrame(raf);if(!hold)layer.remove();
      removeEventListener('keydown',stop,true);removeEventListener('pointerdown',stop,true);
      reduced.removeEventListener('change',onMotionChanged);
      onComplete?.();
    }
    function onMotionChanged(event){if(event.matches)stop();}
    function frame(now){
      started??=now;
      const visible=!document.hidden&&(!waitForShell||nativeVisible);
      if(visible)visibleAt??=now;
      const age=visibleAt===null?0:Math.max(0,now-visibleAt);
      const arriving=.24+.19*(1-Math.exp(-age/170));
      if(waitForShell&&stats.shellReadyMs!==null&&visible&&releasedAt===null&&age>=48){
        releasedAt=now;
        releaseFrom=arriving;
      }
      const p=waitForShell
        ? releasedAt===null
          ? arriving
          : clamp(releaseFrom+(1-releaseFrom)*(now-releasedAt)/Math.min(410,duration*.46))
        :clamp((now-started)/duration);
      const open=smooth((p-.44)/.56);
      stats.progress=p;stats.drawn=0;
      if(p>=.63&&!revealed){revealed=true;onReveal?.();}
      const assembly=style==='assembly';
      const radius=base*(assembly?.8:1)*smooth(p/.42)+(reach-base)*open;
      const sweep=TAU*clamp((p+.046)/.47);
      const veil=1-smooth((p-.84)/.16);
      ctx.clearRect(0,0,w,h);
      ctx.save();ctx.translate(x,y);
      ctx.beginPath();ctx.arc(0,0,radius,0,TAU);ctx.clip();
      ctx.globalAlpha=smooth((p-.07)/.32)*(1-smooth((p-.54)/.42));
      const darkness=ctx.createRadialGradient(0,0,0,0,0,Math.max(1,radius));
      darkness.addColorStop(0,'#020407');darkness.addColorStop(.79,'#0b1120');darkness.addColorStop(1,'#3c1b1b');
      ctx.fillStyle=darkness;ctx.fillRect(-radius,-radius,radius*2,radius*2);
      if(!assembly&&icon.complete&&icon.naturalWidth){
        const zoom=smooth((p-.21)/.66),size=8+Math.min(w,h)*.35*Math.pow(zoom,2.3);
        ctx.globalAlpha=smooth((p-.2)/.21)*(1-smooth((p-.78)/.22));
        ctx.save();ctx.rotate((1-zoom)*-.13);ctx.scale(.7+zoom*.3,1);
        ctx.drawImage(icon,-size/2,-size/2,size,size);ctx.restore();
      }
      ctx.restore();
      ctx.save();ctx.translate(x,y);ctx.globalCompositeOperation='lighter';ctx.globalAlpha=veil;
      ctx.lineCap='round';
      const weave=smooth((p-.075)/.25)*(1-smooth((p-.69)/.24));
      if(weave>0&&radius>1){
        for(let i=0;i<5;i++){
          const ring=radius*(.63+i*.087),angle=p*(i%2?-4:4)+i*1.61;
          const color=['255,207,133','133,214,247','255,230,179','194,145,255','154,220,255'][i];
          ctx.beginPath();
          ctx.ellipse(0,0,ring,ring*(assembly?.28+i*.09:.41+i*.17),assembly?-.18+i*.24:-.59+i*.58,angle,angle+Math.PI*1.12);
          ctx.strokeStyle='rgb('+color+')';
          ctx.globalAlpha=veil*weave*.12;ctx.lineWidth=12;ctx.stroke();
          ctx.globalAlpha=veil*weave*.71;ctx.lineWidth=i%2?1.25:1.65;ctx.stroke();
        }
        ctx.globalAlpha=veil;
      }
      for(let j=0;j<6;j++){
        const r=radius+Math.sin(p*30+j)*3+j*1.5;
        if(r<=0)continue;
        ctx.beginPath();
        for(let a=0;a<=sweep+.001;a+=.048){
          const theta=a-Math.PI/2;
          const gap=(Math.sin(a*5-p*5)+.5*Math.sin(a*13+j+p*12))*j*.78;
          const u=Math.cos(theta)*(r+gap),v=Math.sin(theta)*(r+gap);
          if(a===0)ctx.moveTo(u,v);else ctx.lineTo(u,v);
        }
        const hue=j===0?'255,237,204':j===4?'130,185,255':'255,136,58';
        ctx.lineWidth=1.4+j*2;ctx.strokeStyle='rgba('+hue+','+(.76/(j+1))*(1-open*.84)+')';ctx.stroke();
      }
      const arrival=smooth(p/.13);
      for(const mote of sparks){
        const drift=(mote.offset+p*(.98+mote.size*.42))%1;
        const a=mote.angle;
        if(a>sweep)continue;
        const spiral=mote.stream?(1-drift)*(1.9+mote.arm*.34):0;
        const angle=a-Math.PI/2+drift*mote.spin+Math.sin(mote.flutter+drift*8)*drift*.16+spiral;
        const distance=mote.stream?radius*(.28+drift*.79)+(drift-.1)*mote.force*.43:radius+(drift-.095)*mote.force*mote.depth;
        const sx=Math.cos(angle)*distance,sy=Math.sin(angle)*distance*(mote.stream?.75+mote.arm*.10:1)+drift*drift*36;
        const length=(.9+drift*mote.force*(mote.stream?.17:.12))*mote.size;
        const pad=length+20;
        if(sx < -x-pad||sx>w-x+pad||sy < -y-pad||sy>h-y+pad)continue;
        stats.drawn++;
        const opacity=(1-drift)*(.27+mote.size*.21)*arrival;
        ctx.globalAlpha=veil*opacity;
        if(mote.glint){
          const glow=(3+mote.size*4.8)*(.78+.22*Math.cos(mote.flutter+p*43));
          ctx.drawImage(halos[mote.color],sx-glow,sy-glow,glow*2,glow*2);
        }
        ctx.strokeStyle=sparkColors[mote.color];
        ctx.lineWidth=mote.size*.69;
        if(mote.size<.83){ctx.fillStyle=ctx.strokeStyle;ctx.fillRect(sx,sy,mote.size,mote.size);continue;}
        ctx.beginPath();ctx.moveTo(sx,sy);
        ctx.quadraticCurveTo(sx-Math.sin(angle)*length*.55,sy+Math.cos(angle)*length*.55,sx-Math.sin(angle)*length,sy+Math.cos(angle)*length+drift*2);
        ctx.stroke();
      }
      ctx.restore();
      if(stats.drawn>0&&stats.firstPaintMs===null)stats.firstPaintMs=now;
      if(visible&&stats.drawn>0&&stats.firstVisibleFrameMs===null)stats.firstVisibleFrameMs=now;
      if(p===1)stop();else raf=requestAnimationFrame(frame);
    }
    addEventListener('keydown',stop,true);addEventListener('pointerdown',stop,true);
    reduced.addEventListener('change',onMotionChanged);
    stop.reveal=reveal;
    if(waitForShell)frame(createdAt);else raf=requestAnimationFrame(frame);
    return stop;
  }

  window.EntryPortal={start,takeBoot:()=>{const portal=bootPortal;bootPortal=null;return portal;},cancelBoot:()=>bootPortal?.(),inspect:()=>({...latest})};
  window.ripple?.onWindowFirstShow?.(()=>{nativeVisible=true;latest.nativeShowMs=performance.now();});
  if(document.getElementById('startupLoader')){
    try{
      const prefs=window.ListeningPrefsCore.normalize(JSON.parse(localStorage.getItem('ripple-personal-listening-v1')||'null'));
      if(['portal','assembly'].includes(prefs.entryStyle)&&!matchMedia('(prefers-reduced-motion: reduce)').matches
        &&localStorage.getItem('ripple-comfort-motion')!=='1'&&localStorage.getItem('ripple-intensity')!=='0'){
        bootPortal=start({duration:prefs.entryPace,density:prefs.entryDensity,waitForShell:true,style:prefs.entryStyle,
          onComplete:()=>{bootPortal=null;}
        });
      }
    }catch{}
  }
  if(location.pathname.endsWith('/entry-portal.html')){
    const query=new URLSearchParams(location.search);
    const duration=Number(query.get('duration'))||1080;
    const launch=()=>start({duration,density:query.get('density'),hold:true,
      onReveal:()=>{document.title='Ripple portal reveal';},
      onComplete:()=>{document.title='Ripple portal complete';}
    });
    if(document.hidden)document.addEventListener('visibilitychange',launch,{once:true});
    else launch();
  }
})();

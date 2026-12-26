(() => {
  'use strict';
  const TAU=Math.PI*2;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const smooth=x=>{const t=clamp(x);return t*t*(3-2*t);};
  let latest={active:false,count:0,drawn:0,progress:0},bootPortal=null;
  let nativeVisible=!window.ripple?.onWindowFirstShow;

  function start({duration=1080, density='rich', onComplete, onReveal, hold=false, waitForShell=false, style='portal'}={}){
    const layer=document.createElement('canvas');
    layer.className='entry-portal-layer';
    layer.setAttribute('aria-hidden','true');
    Object.assign(layer.style,{position:'fixed',inset:'0',width:'100%',height:'100%',zIndex:'2147483647',pointerEvents:'none'});
    document.body.append(layer);
    const loader=document.getElementById('startupLoader');
    loader?.toggleAttribute('data-portal',true);
    const ctx=layer.getContext('2d');
    const w=innerWidth,h=innerHeight;
    const ratio=Math.min(1.5,devicePixelRatio,Math.sqrt(2050000/(w*h)));
    layer.width=Math.round(w*ratio);layer.height=Math.round(h*ratio);
    ctx.scale(ratio,ratio);
    const x=w/2,y=h*.48,base=Math.min(w,h)*.205;
    const reach=Math.hypot(w/2,h*.54)+22;
    const colors=['229,202,159','195,166,128','237,231,214','182,206,206','158,188,204'];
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
      done=true;stats.active=false;cancelAnimationFrame(raf);if(!hold){layer.remove();loader?.toggleAttribute('data-portal',false);}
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
          : clamp(releaseFrom+(1-releaseFrom)*(now-releasedAt)/Math.min(590,duration*.39))
        :clamp((now-started)/duration);
      const open=smooth((p-.44)/.56);
      stats.progress=p;stats.drawn=0;
      if(p>=.63&&!revealed){revealed=true;onReveal?.();}
      const assembly=style==='assembly';
      const radius=base*(assembly?.8:1)*smooth(p/.42)+(reach-base)*open;
      const sweep=TAU*smooth((p+.10)/.43);
      const veil=1-smooth((p-.77)/.23);
      ctx.clearRect(0,0,w,h);
      ctx.save();ctx.translate(x,y);
      ctx.beginPath();ctx.arc(0,0,radius,0,TAU);ctx.clip();
      ctx.globalAlpha=smooth((p-.07)/.32)*(1-smooth((p-.54)/.42));
      const darkness=ctx.createRadialGradient(0,0,0,0,0,Math.max(1,radius));
      darkness.addColorStop(0,'#23282c');darkness.addColorStop(.47,'#171c20');darkness.addColorStop(.97,'#202b31');darkness.addColorStop(1,'#11161c');
      ctx.fillStyle=darkness;ctx.fillRect(-radius,-radius,radius*2,radius*2);
      if(!assembly){
        const zoom=smooth((p-.12)/.5),size=base*(.30+.17*zoom);
        ctx.globalAlpha=smooth((p-.12)/.16)*(1-smooth((p-.48)/.25));
        // Same three ripples as the navigation mark, engraved on the label.
        const label=ctx.createLinearGradient(-size,-size*.6,size,size*.6);
        label.addColorStop(0,'#b29771');label.addColorStop(.5,'#faf1d9');label.addColorStop(1,'#d0ad7a');
        ctx.strokeStyle=label;ctx.lineWidth=Math.max(1.7,size*.042);
        const unit=size/31;
        for(const [dy,rx,ry] of [[4,20,9.2],[-2,14.2,7.2],[-7.6,7.2,4.7]]){
          ctx.beginPath();ctx.ellipse(0,dy*unit,rx*unit,ry*unit,0,0,TAU);ctx.stroke();
        }
        ctx.lineWidth=.85;ctx.globalAlpha*=.38;
        ctx.beginPath();ctx.arc(0,0,size*.97,0,TAU);ctx.stroke();
      }
      ctx.restore();
      ctx.save();ctx.translate(x,y);ctx.globalCompositeOperation='lighter';ctx.globalAlpha=veil;
      ctx.lineCap='round';
      // A narrow moving reflection on the grooves fans out as the shell appears.
      const weave=smooth((p-.07)/.22)*(1-smooth((p-.62)/.28));
      const spin=p*4.4+Math.min(1,age/1800)*.6;
      if(radius>1&&weave>0){
        for(let i=0;i<12;i++){
          const ring=radius*(.65+i*.031),head=spin-Math.PI*.5+i*.037;
          ctx.beginPath();
          ctx.arc(0,0,ring,0,sweep);
          ctx.strokeStyle=sparkColors[i%4===0?2:0];
          ctx.globalAlpha=weave*(i%4===0?.28:.09);
          ctx.lineWidth=.8;ctx.stroke();
          for(let j=0;j<2;j++){
            const a=head+j*Math.PI;
            ctx.beginPath();ctx.arc(0,0,ring,a-.22-i*.015,a+.15);
            ctx.globalAlpha=weave*(i%4===0?.58:.18);ctx.stroke();
          }
        }
        for(let i=0;i<3;i++){
          const a=spin+i*TAU/3,ring=radius*(.89+i*.062);
          const sx=Math.cos(a)*ring,sy=Math.sin(a)*ring;
          ctx.globalAlpha=weave*.52;
          ctx.drawImage(halos[i],sx-25,sy-25,50,50);
          ctx.drawImage(halos[2],sx-39,sy-1.6,78,3.2);
        }
      }
      const gather=smooth((p-.02)/.38);
      const light=document.documentElement.dataset.theme==='light';
      if(light&&p>.52)ctx.globalCompositeOperation='source-over';
      for(const mote of sparks){
        const wing=mote.arm-1;
        const release=smooth((p-.4-mote.offset*.14)/.43);
        const r=radius*(.78+mote.arm*.094)+mote.force*(1-gather)*mote.depth
          +(mote.offset-.5)*(8+release*base*.66)+release*mote.force*.8;
        const angle=mote.angle+spin*(.42+.12*wing)+mote.spin*(1-gather)+release*mote.depth*.67;
        const sx=Math.cos(angle)*r,sy=Math.sin(angle)*r*(assembly?.62+.38*release:1)
          +Math.sin(mote.flutter+spin*2)*(.8+release*18);
        if(sx < -x-30||sx>w-x+30||sy < -y-30||sy>h-y+30)continue;
        stats.drawn++;
        const glint=Math.pow(.5+.5*Math.cos(2*angle-spin*2.7),5);
        const alpha=veil*smooth(p/.16)*(.17+.55*glint)*(.48+.52*mote.depth)*(1-.76*open);
        ctx.globalAlpha=alpha;
        if(mote.glint){
          const glow=3+mote.size*(1.2+glint*2.4);
          ctx.drawImage(halos[mote.color],sx-glow,sy-glow,glow*2,glow*2);
        }
        if(!mote.stream){
          const s=.54+mote.size*.48;
          ctx.fillStyle=light&&release>.28?'#a37540':sparkColors[mote.color];ctx.fillRect(sx,sy,s,s);continue;
        }
        const length=(1+glint*3+release*9)*mote.size;
        const tail=angle+Math.PI/2-release*1.22;
        ctx.strokeStyle=light&&release>.28?'#b17c3d':sparkColors[mote.color];ctx.lineWidth=.48+mote.size*.23;
        ctx.beginPath();ctx.moveTo(sx,sy);
        ctx.lineTo(sx-Math.cos(tail)*length,sy-Math.sin(tail)*length);ctx.stroke();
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

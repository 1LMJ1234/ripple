/* Perspective reeds are projected into the native-resolution player canvas.
   Fixed world seeds, continuous wind phases and bounded plant counts keep
   leaves crisp and motion stable, including the software rendering path. */
(() => {
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number(v)||0));
  const seed=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
  const plants=Array.from({length:494},(_,i)=>{
    const group=Math.floor(i/5),tier=group%7;
    const d=tier===0?2.37+3.26*seed(group*11+7):5.35+Math.pow(seed(group*11+2),1.69)*24.2;
    let x=(seed(group*11+1)-.5)*d*1.68;
    // Keep a glint of open water directly under the sun.
    const position=x*1.18/d/1.52+.55;
    if(Math.abs(position-.665)<.127&&tier!==3)x+=d*(position<.665?-.158:.158);
    return {id:i,x:x+(seed(i*7+1)-.5)*.83,z:5.2-d+(seed(i*7+2)-.5)*.77,
      height:(.81+seed(i*7+3)*.738)*(tier===0?1.17:1),yaw:seed(i*7+4)*Math.PI*2,phase:seed(i*7+5)*6.28,
      tone:seed(i*7+6),lean:(seed(i*9+8)-.29)*.56,priority:seed(i*29+46)};
  }).sort((a,b)=>a.z-b.z);
  let wetland=null,plumes=null;
  function surface(w,h){
    const buffer=typeof OffscreenCanvas==='function'?new OffscreenCanvas(w,h):document.createElement('canvas');
    buffer.width=w;buffer.height=h;
    return buffer;
  }
  const mix=(a,b,t)=>a+(b-a)*t;
  const soften=t=>t*t*(3-2*t);
  const lattice=Float32Array.from({length:8192},(_,i)=>seed(i+1954));
  function value(x,y){
    const u=Math.floor(x),v=Math.floor(y),tx=soften(x-u),ty=soften(y-v),p=u+131*v;
    return mix(mix(lattice[p&8191],lattice[(p+1)&8191],tx),mix(lattice[(p+131)&8191],lattice[(p+132)&8191],tx),ty);
  }
  // Build a low-frequency cloud layer once. The crests, wind lines and
  // reflections below are sampled at the display resolution.
  function atmosphere(ctx,w,h){
    const cols=Math.min(608,Math.round(w)),rows=Math.max(32,Math.round(cols*h/w*.55));
    const clouds=surface(cols,rows),paint=clouds.getContext('2d'),pixel=paint.createImageData(cols,rows);
    for(let j=0,k=0;j<rows;j++)for(let i=0;i<cols;i++,k+=4){
      const u=i/cols,v=j/rows*.55,bank=value(u*3.7+4,v*9.1+7);
      const d=v*20.7+bank*1.59-1.47*u+.72*Math.sin(u*4+v*6);
      const haze=value(u*7.7,d)*.47+value(u*18.5,d*1.86+3)*.29+value(u*47,d*5.1)*.15+value(u*85,d*10.7)*.09;
      const scatter=Math.exp(-Math.abs(u-.665)*3.6-Math.abs(v-.347)*6.3);
      const density=soften(clamp((haze+.26*bank-.43)*2.76,0,1));
      const shelf=Math.cos(v*6.3)*.5+.5;
      const fire=(1-density)*scatter;
      pixel.data[k]=mix(194,20,shelf)+fire*143-density*38+scatter*102;
      pixel.data[k+1]=mix(118,33,shelf)+fire*118-density*21+scatter*68;
      pixel.data[k+2]=mix(117,61,shelf)+fire*53-density*15+scatter*22+haze*27;
      pixel.data[k+3]=255;
    }
    paint.putImageData(pixel,0,0);
    ctx.drawImage(clouds,0,0,w,h*.55);
    clouds.width=clouds.height=1;
  }
  function halo(ctx,x,y,r,stops){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    for(const [t,color] of stops)g.addColorStop(t,color);
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  function background(w,h,q){
    const ratio=Math.min(q?1.25:1,(q?1792:1136)/w,1220/h);
    const width=Math.max(16,Math.round(w*ratio)),height=Math.max(16,Math.round(h*ratio));
    if(wetland?.width===width&&wetland.height===height)return wetland;
    if(typeof OffscreenCanvas!=='function'&&typeof document==='undefined')return null;
    if(wetland)wetland.width=wetland.height=1;
    wetland=surface(width,height);
    const ctx=wetland.getContext('2d',{alpha:false});
    w=width;h=height;
    atmosphere(ctx,w,h);
    const sx=w*.665,sy=h*.332;
    halo(ctx,sx,sy,h*.405,[[0,'#ffe3a6'],[.19,'#ff8d408e'],[.48,'#ff77502a'],[1,'#ff624400']]);
    ctx.fillStyle='#ffffd9';ctx.beginPath();ctx.arc(sx,sy,h*.051,0,Math.PI*2);ctx.fill();
    // Broken ridges with sunlit passes. Nearer ridges occlude the bright
    // waterline and carry a fringe of individual trees.
    for(let layer=0;layer<4;layer++){
      const ridge=ctx.createLinearGradient(0,h*.35,0,h*.545);
      ridge.addColorStop(0,['#754c58','#674753','#473d50','#2e2d3a'][layer]);
      ridge.addColorStop(1,['#f7b789','#efac79','#c98465','#925959'][layer]);
      ctx.fillStyle=ridge;ctx.beginPath();ctx.moveTo(-1,h);
      for(let x=-1;x<=w+1;x++){
        const u=x/w,l=layer*7.1,pass=Math.exp(-Math.abs(u-.665)*7.5);
        const height=.296+layer*.059+.123*pass+.081*value(u*4,l)+.016*value(u*25,l+1)+.009*value(u*73,l)+.003*value(u*204,l+4);
        const hedge=layer>=2?.011*value(u*110,l+5)+.008*seed(344+x+layer):0;
        ctx.lineTo(x,Math.min(.53,height-hedge)*h);
      }
      ctx.lineTo(w+1,h);ctx.closePath();ctx.fill();
    }
    // Meet the ridge mask exactly. A fractional gap showed as a dark
    // horizontal seam through the brightest part of the reflection.
    const horizon=Math.floor(h*.53);
    const lake=ctx.createLinearGradient(0,horizon,0,h);
    lake.addColorStop(0,'#d1866e');lake.addColorStop(.14,'#944960');lake.addColorStop(.46,'#52344c');lake.addColorStop(1,'#12172a');
    ctx.fillStyle=lake;ctx.fillRect(0,horizon,w,h-horizon);
    for(let i=0;i<2600;i++){
      const t=seed(3*i+101)**1.75,x=seed(3*i+102)*w,y=horizon+t*h*.469;
      const glint=Math.exp(-Math.abs(x-sx)/(w*(.032+t*.063)));
      ctx.fillStyle=glint>.34?'#ffde89ab':i%3===0?'#ffb57958':'#3d33424b';
      ctx.fillRect(x,y,(.0024+.044*seed(i*7+.92))*(.22+t)*w,Math.max(.56,h*(.00055+t*.0016)));
    }
    halo(ctx,sx,sy,h*.432,[[0,'#fff7bf76'],[.19,'#ff976162'],[.52,'#ff825f37'],[1,'#ff864200']]);
    const ribbon=ctx.createLinearGradient(0,horizon,0,h);
    ribbon.addColorStop(0,'#ffdc8196');ribbon.addColorStop(.49,'#fa874c72');ribbon.addColorStop(1,'#ec72500b');
    for(let j=0;j<315;j++){
      const z=seed(j+371)*.46,k=seed(5*j+21),y=horizon+z*h;
      ctx.fillStyle=ribbon;ctx.fillRect(sx+(k-.59)*(.045+z*.27)*w,y,w*(.012+.032*k),.94+.52*z);
    }
    // A channel curves out from the sun. Low banks meet the water in several
    // interlocking strips instead of a hard horizontal seam.
    for(const side of [-1,1]){
      for(let tier=0;tier<4;tier++){
        const x0=.665-.043*tier+side*(.038+.146*value(tier,3));
        const y0=.56+tier*.077;
        const edge=side<0?0:w;
        const bank=ctx.createLinearGradient(0,y0*h,0,h);
        bank.addColorStop(0,['#795644','#594235','#392f30','#212226'][tier]);
        bank.addColorStop(1,'#141b20');
        ctx.fillStyle=bank;ctx.beginPath();ctx.moveTo(edge,h);
        for(let j=0;j<=320;j++){
          const t=j/320,x=mix(edge/w,x0,t);
          const y=y0+.026*Math.sin(t*5.8+tier+.7*side)-.017*value(t*14,side+tier*3)-.012*seed(j+tier);
          ctx.lineTo(x*w,y*h);
        }
        ctx.bezierCurveTo((x0-side*.075)*w,(y0+.056)*h,(x0+side*.32)*w,(y0+.076)*h,edge,(y0+.116)*h);
        ctx.lineTo(edge,h);ctx.closePath();ctx.fill();
      }
    }
    // Stationary stems at the waterline form the distance layer; projected
    // stems in front provide the motion.
    for(let band=0;band<6;band++){
      ctx.strokeStyle=['#3b2d32bb','#5b4338aa','#231e27cc','#c3835180','#363128df','#ecc07b61'][band];
      ctx.lineWidth=h*(band===5?.00076:.00129);
      ctx.beginPath();
      for(let i=0;i<920;i++){
        const j=i*5+band*8001,x=seed(j)*w,d=seed(j+1);
        const y=h*(.575+d*.47+.019*value(x/w*14,d*4));
        if(Math.abs(x/w-(.665-d*.181))<.076+d*.14)continue;
        const l=(.012+d*.17)*h*(.32+.68*seed(j+2)),bend=(seed(j+3)-.4)*l*.81;
        ctx.moveTo(x,y);ctx.quadraticCurveTo(x+bend*.25,y-l*.7,x+bend,y-l);
      }
      ctx.stroke();
    }
    return wetland;
  }
  // Each seed head is a tapered fan of soft awns on secondary branches.
  // Draw the fibres only once at high resolution; stems supply orientation.
  function plumeTextures(){
    if(plumes)return plumes;
    if(typeof OffscreenCanvas!=='function'&&typeof document==='undefined')return null;
    plumes=Array.from({length:9},(_,kind)=>{
      const tex=surface(102,252),ctx=tex.getContext('2d'),light=kind%3;
      const center=t=>51+Math.sin(t*3.7+kind)*t*8;
      ctx.strokeStyle=['#79513c','#bc8757','#efbc69'][light];
      ctx.lineWidth=2.7;ctx.beginPath();ctx.moveTo(51,251);
      for(let k=1;k<=16;k++)ctx.lineTo(center(k/16),248-190*k/16);
      ctx.stroke();
      for(let i=0;i<38;i++){
        const n=i*10+kind*103,t=seed(n),x=center(t),y=245-t*187;
        const side=i%2===0?-1:1;
        const extent=(.36+.67*seed(n+1))*Math.sin(t*Math.PI)**.55;
        const lean=(.26+extent*.74)*side*29,l=24+41*seed(n+2);
        ctx.lineWidth=1.2;ctx.strokeStyle=['#c188528f','#f8c677b8','#fff0adcf'][light];
        ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+lean*.6,y-l*.21,x+lean,y-l);ctx.stroke();
        ctx.beginPath();
        for(let j=0;j<27;j++){
          const f=j/27,px=x+lean*f,py=y-l*.82*f;
          const b=(seed(i*221+j)-.5)*16+.22*lean,length=6+14*seed(n+j+5);
          ctx.moveTo(px,py);ctx.quadraticCurveTo(px+b*.6,py-length*.41,px+b,py-length);
        }
        ctx.strokeStyle=['#e7984f78','#ffcf8877','#fffbd884'][light];
        ctx.lineWidth=.75+seed(n+4)*.82;ctx.stroke();
      }
      return tex;
    });
    return plumes;
  }
  function reflect(ctx,c,w,h,warm,low,high){
    ctx.fillStyle='#ffecad';
    const alpha=ctx.globalAlpha;
    for(let i=0;i<135;i++){
      const t=seed(i*4+300)**1.92;
      const dx=(seed(i*4+301)-.5)*(.092+t*.21);
      const turn=c.chop*(1.65+seed(i*4+302)*2.8)+i;
      const x=w*(.665-.027*t+dx+.011*Math.cos(turn*.61+c.cross*t+high*2.1)+.056*t*low);
      const y=h*(.535+.427*t+.0009*Math.sin(turn*.8)+low*.016*t*Math.sin(17*t));
      const phase=.5+.5*Math.cos(turn);
      ctx.globalAlpha=alpha*clamp((.22+.52*phase)*warm*(1-t*.77)*1.17,0,1);
      ctx.fillRect(x,y,w*(.0009+.017*phase*(.25+t)),h*(.00066+.0014*t));
    }
    ctx.globalAlpha=alpha;
  }
  function releasePlates(){
    if(wetland)wetland.width=wetland.height=1;
    if(plumes)for(const p of plumes)p.width=p.height=1;
    plumes=wetland=null;
  }
  let clock={last:null,time:0,flow:0,cross:0,chop:0,bands:[0,0,0,0]},active=false,metrics={plants:0,width:0,height:0};
  function advance(p){
    const dt=clock.last===null?0:clamp((p.now-clock.last)/1000,0,.05);clock.last=p.now;
    if(p.paused&&!p.reduced&&p.musicGlow!==0)return clock;
    const pace=clamp(p.pace??1,0,3)*(p.reduced?.16:1);clock.time+=dt*pace;
    const m=window.ScenePulse?.material?.();
    const forces=m?[m.bass,m.voice,m.air,m.swell]:[0,0,0,0];
    forces.forEach((value,i)=>{
      const target=p.reduced||!pace?0:clamp(value,0,1.5);
      const damp=i===3?.96:i===2?.47:.69;
      clock.bands[i]+=(target-clock.bands[i])*(1-Math.exp(-dt/damp));
    });
    // Three currents, all integrated. Stop the drive without rewinding
    // a leaf, a strand of pollen or the specular trail on the marsh.
    const [bass,voice,air,swell]=p.reduced?[0,0,0,0]:clock.bands;
    clock.flow+=dt*pace*(.32+.93*bass+.45*swell);
    clock.cross+=dt*pace*(.43+1.07*voice+.51*swell);
    clock.chop+=dt*pace*(.29+1.31*air+.29*voice);
    return clock;
  }
  // One reusable coordinate buffer. The leaf outline is projected afresh
  // each frame. Its shape samples and planting angles are fixed in world space.
  const blade=new Float64Array(30);
  const samples=[4,6,9].reduce((out,count)=>{
    out[count]=Array.from({length:count+1},(_,i)=>{
      const t=i/count,s=Math.sin(t*Math.PI);
      return {t,s,taper:Math.pow(s,.75)};
    });
    return out;
  },{});
  function blades(plant,near,far){
    if(plant.leaves)return plant.leaves;
    const count=far?2:near?5:3;
    return plant.leaves=Array.from({length:count},(_,leaf)=>{
      const position=.095+leaf*(near?.14:.205)+seed(plant.id*17+leaf)*.075,angle=plant.yaw+leaf*2.4;
      const side=Math.cos(angle),back=Math.sin(angle);
      return {position,reach:.24+seed(plant.id*13+leaf)*.48,back,direction:.78*side+.22*Math.sign(side)};
    });
  }
  let field=null;
  function foreground(w,h,q){
    const detailed=q>0;
    if(field&&field.w===w&&field.h===h&&field.detailed===detailed)return field.bands;
    const bands=[[],[],[],[]];
    for(let i=0;i<(detailed?1600:740);i++){
      const group=Math.floor(i/5),d=seed(group*5+54);
      const x=seed(group*5+53)*w+(seed(i*7+9)-.5)*w*.024,y=h*(.65+d*.54)+(seed(i*3+7)-.5)*h*.036;
      if(Math.abs(x/w-.35)<.14&&d<.51)continue;
      const length=h*(.035+d*.17)*(.23+seed(i*5+55)*.77);
      if(y-length>h+2)continue;
      bands[i%4].push({x,y,length,depth:5*d,side:8*x/w,lean:(seed(i*3+53)-.44)*.94});
    }
    field={w,h,detailed,bands};
    return bands;
  }
  let painter=null,retireTimer=null;
  function prepare(){
    if(retireTimer!==null){clearTimeout(retireTimer);retireTimer=null;}
    if(!painter&&window.ReedBatch){
      painter=window.ReedBatch.create(surface,halo);
      painter.prepare();
    }
    return painter;
  }
  function retire(){
    retireTimer=null;
    painter?.destroy();painter=null;
    field=null;
    releasePlates();
  }
  function render(ctx,p){
    if(!(p.width>0&&p.height>0&&p.intensity>0))return false;
    const c=advance(p),w=p.width,h=p.height,controls=p.controls||[1,1,1,1];
    const height=clamp(controls[0],.55,1.5),density=clamp(controls[1],.35,1.6),wind=clamp(controls[2],.25,1.7),warm=clamp(controls[3],.35,1.6);
    // Each gust shares its age/envelope across every plant. A short attack
    // prevents a click from instantly displacing stems; comfort mode omits it.
    const gusts=[];
    if(!p.reduced){
      const bursts=p.bursts||[];
      for(let i=Math.max(0,bursts.length-4);i<bursts.length;i++){
        const burst=bursts[i],age=(p.now-burst.born)/1000;
        if(burst.scene!=='reeds'||!Number.isFinite(age)||age<0||age>4)continue;
        const strength=clamp(burst.strength??burst.power??1,0,1);
        if(strength>0)gusts.push({x:(burst.x??w*.5)/w,radius:age*.12,
          amplitude:(1-Math.exp(-age*10))*Math.exp(-age)*.12*strength});
      }
    }
    const focal=h*1.16,eye=1.21;let drawn=0;
    const project=(x,y,z)=>{const d=5.2-z;return {x:w*.55+x*focal/d,y:h*.51-(y-eye+.022*d)*focal/d,d};};
    ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=clamp(p.intensity,0,1);ctx.shadowBlur=0;ctx.filter='none';
    const sunX=w*.665,sunY=h*.332,q=Math.round(clamp(p.quality,0,2));
    const bg=background(w,h,q),tex=plumeTextures();
    const {low=0,mid=0,high=0}=(!p.reduced&&p.pace!==0&&p.musicGlow!==0&&p.groove)||{};
    if(bg){
      ctx.drawImage(bg,0,0,w,h);
      reflect(ctx,c,w,h,warm,low,high);
    }else{ctx.fillStyle='#85615c';ctx.fillRect(0,0,w,h);}
    const keep=[.42,.78,1][q]*(density/1.6);
    const alpha=ctx.globalAlpha;
    const crest=p.reduced||p.pace===0?0:clamp(p.crest??window.ScenePulse?.material?.()?.crest,0,1);
    const story=p.reduced||p.pace===0?null:p.story;
    const travel=story?.travel||0,again=story?.encore||0,wake=story?.wake||0;
    // Side channel branching off the wetland. The same bend is used to
    // place the reflected sky, rooted plants and the turbulent wind front.
    const bend=f=>.648-.131*Math.sin(f*3.62)-.21*f+.0064*Math.sin(21*f);
    const clear=clamp(.25*travel+.75*crest+.45*again+.18*wake,0,1);
    const reach=Math.min(1,.24+.57*travel+.19*again+.18*crest);
    // Taper the inlet at the advancing edge. Use the actual wetted banks for
    // stem occlusion too, otherwise the grass parts over an unlit dry patch.
    const wet=f=>clamp((reach-f)*6.4,0,1);
    const width=f=>(.017+.116*f+.042*again*f+.027*crest)*(.85+.09*Math.sin(f*19)+.059*Math.sin(213*f)+.079*Math.cos(73*f))
      *(.09+.91*wet(f));
    if(clear>0){
      ctx.save();
      const water=ctx.createLinearGradient(0,h*.538,0,h);
      water.addColorStop(0,'#efa97500');water.addColorStop(.09,'#f2a068ad');
      water.addColorStop(.33,'#ae6569');water.addColorStop(.72,'#583850');water.addColorStop(1,'#221d31');
      ctx.fillStyle=water;
      ctx.globalAlpha=clear*alpha*.87;
      ctx.beginPath();
      for(let j=0;j<=320;j++){
        const f=(j<160?j:320-j)*reach/160,u=bend(f)+(j<160?1:-1)*width(f);
        if(j===0)ctx.moveTo(u*w,h*.538);else ctx.lineTo(u*w,h*(.538+.485*f));
      }
      ctx.closePath();ctx.fill();
      // Ripples keep their own position as the tide advances. Broken amber
      // catches run across them as a gust passes or a hand brushes a bank.
      ctx.save();ctx.clip();
      // Let the silhouettes break into water instead of cutting a hard
      // diagonal in the bank. Separate the reflections from their roots.
      ctx.fillStyle='#221d30';
      const dy=Math.max(1,h*.485/175);
      for(let j=0;j<175;j++){
        const f=j/175;
        if(f>reach)break;
        const half=width(f)*w,center=bend(f)*w;
        ctx.globalAlpha=alpha*clear*wet(f)*(.14+.27*seed(41+j));
        for(const sign of [-1,1]){
          const fringe=.08+.32*seed(j+138+sign)+.071*Math.sin(72*f-c.chop+mid);
          ctx.fillRect(center+sign*half,h*(.538+f*.485),-sign*half*fringe,dy+.45);
        }
      }
      for(let j=0;j<208;j++){
        const f=seed(j*5+716),k=seed(j+7)-.5;
        if(f>reach)continue;
        const u=bend(f)+(k*1.65+.24*mid)*width(f);
        const ripple=Math.sin(c.chop+j*.72+f*7+1.53*high);
        let tilt=low*.019;
        for(const field of gusts)tilt+=field.amplitude*Math.exp(-(((Math.abs(u-field.x)-field.radius)/.13)**2));
        const band=.52+.48*Math.sin(c.cross-16*f+4*k+7*tilt);
        const y=h*(.538+f*.484+tilt*f*.34+.002*ripple);
        const catchLight=crest*Math.exp(-(((u-.56+.085*f+.021*ripple)/(.052+.073*f))**2));
        ctx.fillStyle=j%5?'#ffe4a8':'#302438';
        ctx.globalAlpha=wet(f)*clear*alpha*(.31+.23*ripple+.4*catchLight)*(.38+.62*band);
        ctx.fillRect(w*u,y,w*(.008+.015*f)*(.95+.69*ripple),.65+f*1.34);
      }
      ctx.restore();
      // Margin plants interrupt the sky reflection where water meets land.
      for(let i=0;i<294;i++){
        const f=seed(i+190),side=i%2?1:-1,jitter=seed(i*9+23);
        if(f>reach)continue;
        const x=w*(bend(f)+side*width(f)*(.78+.34*jitter));
        const y=h*(.538+.485*f);
        ctx.fillStyle='#372634';ctx.globalAlpha=wet(f)*clear*alpha*(.17+.16*jitter);
        ctx.fillRect(x-side*w*.036*jitter,y,side*w*(.019+.076*jitter),.7+1.3*f);
        ctx.strokeStyle='#42332c';ctx.lineWidth=.55+.89*f;
        const tall=h*(.006+.075*f)*jitter;
        ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x,y-tall*.62,x+side*(.52-jitter)*tall,y-tall);ctx.stroke();
      }
      ctx.restore();
    }
    const groundWind=1.22*wind*(1+crest*1.35),bankFlow=c.flow+.74*low+.31*mid;
    const ground=foreground(w,h,q);
    // A GPU pass writes only to its own surface until finish. If the driver
    // resets mid-frame, repeat just this geometry, using the same clock,
    // gusts and background. Never advance the song or the wind twice.
    const drawPlants=batch=>{
      let mistPlaced=false,opacity=alpha;
      for(const plant of plants){
        if(plant.priority>keep)continue;
        const ph=plant.height*height,rootY=Math.sin(plant.x*.4)*.045;
        const depth=5.2-plant.z;
        if(!mistPlaced&&depth<10){
          if(batch)batch.mist(sunX,sunY,h*.59,opacity);
          else halo(ctx,sunX,sunY,h*.59,[[0,'#ffdf9957'],[.4,'#ffc47734'],[1,'#ffae5b00']]);
          mistPlaced=true;
        }
        const eddy=Math.sin(c.cross*.52-plant.z*.38+plant.x*.23);
        const gust=(Math.sin(plant.x*.52+plant.z*.45-c.flow+eddy*.69)*.15
          +.087*Math.sin(c.cross*1.32-plant.z*.53+plant.x*.61))*wind;
        const base=project(plant.x,rootY,plant.z);
        if(base.x< -h*.37||base.x>w+h*.37)continue;
        let impulse=0;
        for(const field of gusts){
          const dx=base.x/w-field.x;
          impulse+=Math.exp(-(((Math.abs(dx)-field.radius)/.11)**2))*field.amplitude*(dx<0?-1:1);
        }
        const d=clamp((base.y/h-.538)/.485,0,1);
        const offset=base.x/w-bend(d);
        const atBank=clear*wet(d)*clamp(1.36-Math.abs(offset)/(.019+width(d)),0,1);
        // One moving band sweeps downslope; on a later phrase its head
        // starts at the river bend and runs across the opposite bank.
        const cross=again*(.64*base.x/w-.2);
        const position=.18+.66*d+.21*base.x/w;
        const first=clamp(1.67-4.76*Math.abs(position-1.21*travel),0,1);
        const second=clamp(1.67-4.76*Math.abs(position-.34-.82*again+cross),0,1);
        const windBand=crest*mix(first,second,clamp(again*6,0,1));
        const front=crest*(.6+.4*Math.sin(c.flow*.33-plant.x*.43+plant.z*.31));
        const sweep=(.16*crest+.31*front+windBand*(.86-2.03*again)
          +.91*atBank*clamp(offset*74,-1,1))*wind;
        // The two banks move at different angles. Leaf roots and plume
        // bases share the stem curve in both the GPU and software passes.
        const nearWater=clamp(offset*11,-1,1);
        const breeze=wind*(low*(.34+.23*eddy)+mid*(.34*nearWater-.13*eddy));
        const flex=clamp(gust+impulse+plant.lean+sweep+breeze,-1.23,1.23);
        const flutter=Math.sin(c.chop*1.78+plant.phase)*.026,sway=Math.cos(c.cross+plant.phase)*.069;
        const stem=t=>project(plant.x+flex*t*t+flutter*t,rootY+ph*t-.20*flex*flex*t*t,plant.z+sway*t*t);
        const tip=stem(1),middle=stem(.5);
        if(base.d<1.35||tip.x< -h*.23||tip.x>w+h*.23)continue;
        const illumination=Math.exp(-Math.abs(tip.x-sunX)/(w*.35));
        const haze=clamp((base.d-6)/31,0,.63);
        // Wind exposes the sunlit face of each plume at its own angle.
        const tilt=clamp(.49+.94*flex+.42*plant.tone,0,1);
        const rim=.32*tilt*illumination+.39*front;
        // Choose the atlas cell at the planted root. Sway and music
        // change translucency continuously, never swap the fibre pattern.
        const rootLight=warm*(.49+.61*Math.exp(-Math.abs(base.x-sunX)/(w*.35)))*(.53+.79*plant.tone);
        const lit=warm*(.49+.61*illumination+rim)*(.53+.79*plant.tone);
        const r=Math.round(45+lit*105+haze*62),g=Math.round(39+lit*67+haze*44+front*32),b=Math.round(32+lit*17+haze*49+front*65);
        drawn++;
        opacity=alpha*(1-haze*.66)*(1-.97*atBank);
        const stroke=clamp(focal/base.d*.006,.44,3.6);
        if(batch)batch.stalk(base,middle,tip,stroke,r,g,b,opacity);
        else{
          ctx.globalAlpha=opacity;
          ctx.strokeStyle=`rgb(${r},${g},${b})`;
          ctx.lineWidth=stroke;ctx.lineCap='round';
          ctx.beginPath();ctx.moveTo(base.x,base.y);
          ctx.quadraticCurveTo(2*middle.x-(tip.x+base.x)*.5,2*middle.y-(tip.y+base.y)*.5,tip.x,tip.y);ctx.stroke();
        }
        const near=depth<8,far=depth>14;
        const leaves=blades(plant,near,far),segments=far?4:near?9:6,shape=samples[segments];
        const leafBend=(.047+.105*plant.tone)*ph,drop=(.034+plant.tone*.125)*ph;
        for(let leaf=0;leaf<leaves.length;leaf++){
          const bud=leaves[leaf],{position,direction,back}=bud,reach=bud.reach*height;
          const shake=Math.sin(c.chop*2+plant.phase+leaf)*(.028+.051*high);
          const ax=plant.x+flex*position*position+flutter*position;
          const ay=rootY+ph*position-.20*flex*flex*position*position;
          const az=plant.z+sway*position*position;
          let top=Infinity,bottom=-Infinity,left=Infinity,right=-Infinity;
          for(let j=0,k=0;j<=segments;j++,k+=3){
            const {t,s,taper}=shape[j],d=5.2-(az+back*reach*t);
            const x=w*.55+(ax+direction*reach*t+(impulse+.48*gust+.66*sweep+.56*breeze)*t*t)*focal/d;
            const y=h*.51-(ay+leafBend*s-drop*t*t+shake*t-eye+.022*d)*focal/d;
            const thick=taper*focal/d*(.009+plant.tone*.007);
            blade[k]=x;blade[k+1]=y;blade[k+2]=thick;
            top=Math.min(top,y-thick);bottom=Math.max(bottom,y+thick);
            left=Math.min(left,x);right=Math.max(right,x);
          }
          if(top>h+4||bottom< -4||left>w+4||right< -4)continue;
          const leafSun=back>-.25&&rootLight>.45;
          if(batch){
            batch.leaf(blade,segments,rootLight,leafSun,back,far?0:near?.74:.47,opacity);
            continue;
          }
          ctx.fillStyle=leafSun?(rootLight>.67?'#a47034':'#78542d'):back>.27?'#55462b':'#322f26';
          ctx.beginPath();
          ctx.moveTo(blade[0],blade[1]);
          for(let k=3;k<=segments*3;k+=3)ctx.lineTo(blade[k],blade[k+1]-blade[k+2]);
          for(let k=segments*3;k>=0;k-=3)ctx.lineTo(blade[k],blade[k+1]+blade[k+2]);
          ctx.closePath();ctx.fill();
          if(!far){
            ctx.strokeStyle=leafSun?'#ffd77d9b':'#ffb65542';
            ctx.lineWidth=near?.74:.47;ctx.beginPath();
            ctx.moveTo(blade[0],blade[1]);
            for(let k=3;k<=segments*3;k+=3)ctx.lineTo(blade[k],blade[k+1]-blade[k+2]*.74);
            ctx.stroke();
          }
        }
        const end=stem(1.17+plant.tone*.122);
        end.x+=focal/depth*wind*(.11*(wake-crest)*(1-2*again)+.086*high*plant.tone);
        const dx=end.x-tip.x,dy=end.y-tip.y,len=Math.hypot(dx,dy);
        const breadth=clamp(focal/base.d*(.116+plant.tone*.064)*(1+.65*front),1.35,63);
        const tone=plant.id%3*3+Math.min(2,Math.floor(rootLight*2.07));
        const translucency=opacity*clamp(.85+.41*rim+.10*tilt,0,1);
        if(batch)batch.head(tone,tip,dx,dy,len,breadth,translucency);
        else if(tex){
          ctx.save();ctx.globalAlpha=translucency;ctx.translate(tip.x,tip.y);ctx.rotate(Math.atan2(dx,-dy));
          ctx.drawImage(tex[tone],-breadth*.5,-len,breadth,len+1);
          ctx.restore();
        }else{
          ctx.strokeStyle='#ffd178';ctx.lineWidth=breadth*.26;
          ctx.beginPath();ctx.moveTo(tip.x,tip.y);ctx.lineTo(end.x,end.y);ctx.stroke();
        }
      }
      if(batch){
        batch.finish(ctx,w,h,ground,bankFlow,groundWind,alpha);
        return;
      }
      ctx.globalAlpha=alpha;
      // Lower leaves vanish into a shaded foreground, with independent gusts
      // reaching the water's edge before the long stems in the distance.
      const shade=ctx.createLinearGradient(0,h*.67,0,h);
      shade.addColorStop(0,'#120f1700');shade.addColorStop(1,'#10131dce');
      ctx.fillStyle=shade;ctx.fillRect(0,h*.67,w,h*.33);

      for(let tone=0;tone<4;tone++){
        ctx.strokeStyle=['#211f1fd9','#ac6d336b','#3f352ad2','#ffc46d58'][tone];ctx.lineWidth=.52+tone*.32;
        ctx.beginPath();
        for(const stem of ground[tone]){
          const {x,y,length}=stem;
          const bend=(Math.sin(bankFlow-stem.depth-stem.side)*.12*groundWind+stem.lean)*length;
          ctx.moveTo(x,y);ctx.quadraticCurveTo(x+bend*.31,y-length*.86,x+bend,y-length);
        }ctx.stroke();
      }
    };
    let batch=tex?prepare()?.begin(ctx,w,h,q,tex):null;
    if(batch){
      try{drawPlants(batch);}
      catch(error){
        painter.fail(error);
        drawn=0;
        ctx.globalAlpha=alpha;
        batch=null;
      }
    }
    if(!batch)drawPlants(null);
    // Ducks making a shallow V over the far-side marsh. The asymmetry of
    // the two wings follows the wind field, with independent body inertia.
    ctx.save();ctx.lineCap='round';
    for(let i=0;i<11;i++){
      const layer=seed(i+181),dx=i%2===0?-1:1,rise=Math.sin(c.flow*1.82+layer*8);
      // The flock banks on a broad updraft. The whole V leaves the screen
      // before its lead bird re-enters on the far side.
      const x=w*((.71+1.58-c.time*.007%1.58)%1.58-.36+dx*i*(.018+.005*crest));
      const y=h*(.24-i*.007+.028*layer+.011*Math.sin(c.cross*.83+i)-.055*crest+.035*again*dx);
      const wing=h*(.012-.00053*i)*(.74+.29*layer);
      ctx.strokeStyle='#2d1b25';ctx.globalAlpha=alpha*(.77-.022*i);
      ctx.lineWidth=Math.max(.67,.19*wing);ctx.beginPath();
      ctx.moveTo(x-wing,y-rise*wing*.54);ctx.quadraticCurveTo(x-wing*.48,y-wing*.36,x,y);
      ctx.quadraticCurveTo(x+wing*.57,y-wing*.36,x+wing*.91,y-(rise*.54-.11)*wing);ctx.stroke();
    }
    ctx.restore();
    const motes=q?38:18;
    for(let i=0;i<motes*(crest||wake?3:1);i++){
      const x=(seed(i*4+71)*w+c.flow*(6+seed(i+51)*11))%(w+12);
      let y=h*(.32+seed(i*4+72)*.57)+Math.sin(c.cross*1.7+i)*h*.021;
      for(const field of gusts)y-=h*field.amplitude*Math.exp(-(((Math.abs(x/w-field.x)-field.radius)/.16)**2));
      if(i>=motes){
        const span=1.4+seed(i+48)*h*.007;
        const landing=clamp(wake*(1.25-crest),0,1),f=seed(i+100);
        const drift=x+(w*(bend(f)+.08*(seed(i)-.5))-x)*landing;
        const z=mix(y-crest*h*.14,h*(.538+f*.484),landing);
        // Individual tufts turn edge-on, exposing their lit rachis.
        // Fade out before the wind coordinate wraps, even over the inlet.
        const edge=clamp(Math.min(x,w-x)/(.058*w),0,1);
        const turn=.78*Math.sin(c.cross+i)+.27*Math.cos(c.flow*.68+f*19);
        const angle=(-.43+turn)*(1-landing);
        const opacity=alpha*Math.max(crest,.75*wake)*edge;
        ctx.fillStyle='#fff1ce';ctx.globalAlpha=opacity*.68;
        ctx.beginPath();ctx.ellipse(drift,z,span,span*(.13+.13*Math.abs(turn)),angle,0,Math.PI*2);ctx.fill();
        if(span>3){
          const dx=Math.cos(angle)*span,dy=Math.sin(angle)*span;
          ctx.strokeStyle='#ffe4ac';ctx.lineWidth=.58;ctx.globalAlpha=opacity*.76;
          ctx.beginPath();
          ctx.moveTo(drift-dx*1.6,z-dy*1.6);ctx.lineTo(drift+dx,z+dy);
          for(const side of [-1,1]){
            const curl=side*(.35+.18*turn)*(1-landing);
            ctx.moveTo(drift-dx*.68,z-dy*.68);
            ctx.lineTo(drift+dx*.48-dy*curl,z+dy*.48+dx*curl);
          }
          ctx.stroke();
        }
        continue;
      }
      ctx.fillStyle='#ffda86';ctx.globalAlpha=alpha*(.29+.11*Math.sin(c.chop+i));
      ctx.beginPath();ctx.arc(x,y,.51+seed(i*4+73)*1.47,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
    active=true;
    metrics={plants:drawn,plumes:tex?.length||0,plate:bg?[bg.width,bg.height]:null,width:w,height:h,
      backend:batch?'webgl2-ribbons':'native-canvas-projection'};
    return true;
  }
  function suspend(){
    clock.last=null;active=false;
    if(painter&&retireTimer===null)retireTimer=setTimeout(retire,15000);
  }
  function destroy(){
    if(retireTimer!==null)clearTimeout(retireTimer);
    retire();
    active=false;
    for(const plant of plants)plant.leaves=null;
    clock={last:null,time:0,flow:0,cross:0,chop:0,bands:[0,0,0,0]};
    metrics={plants:0,width:0,height:0};
  }
  const inspect=()=>({...metrics,active,time:clock.time,flow:clock.flow,cross:clock.cross,chop:clock.chop,bands:clock.bands.slice(0,3),swell:clock.bands[3],batch:painter?.inspect()||null});
  window.ReedMeadow={prepare,render,suspend,destroy,inspect};
})();

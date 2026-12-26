/* Original Ripple glass compositor: clear traces reveal the exterior, never ink. */
(() => {
  'use strict';
  const plans = new Map(), W = 896, H = 560;
  const backgroundKey='ripple-fog-exterior';
  let plates, urban, custom, backgroundRevision=0;
  const canvas = (w,h) => Object.assign(document.createElement('canvas'),{width:w,height:h});
  // Low passenger-side viewpoint. All street furniture shares a vanishing
  // point and the asphalt samples the same silhouettes as the glass.
  function cityPlate(target){
    const c=target.getContext('2d'),w=target.width,h=target.height;
    const rnd=NarrativeCore.hash,CX=w*.584,CY=h*.602;
    c.save();
    const sky=c.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#071120');sky.addColorStop(.42,'#244158');
    sky.addColorStop(.60,'#dda28a');sky.addColorStop(.69,'#1a2434');sky.addColorStop(1,'#090e1c');
    c.fillStyle=sky;c.fillRect(0,0,w,h);
    const shape=(color,...pts)=>{
      c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
      c.closePath();c.fillStyle=color;c.fill();
    };
    function pool(x,y,radius,color,power){
      const light=c.createRadialGradient(x,y,0,x,y,radius);
      for(const [position,value] of [[0,1],[.11,.84],[.29,.31],[.58,.09],[1,0]])
        light.addColorStop(position,'rgba('+color+','+value*power+')');
      c.fillStyle=light;c.fillRect(x-radius,y-radius,radius*2,radius*2);
    }
    // Broken high-rise silhouettes far beyond the crossing.
    for(let i=0;i<29;i++){
      const x=i*54,y=CY-52-rnd(i*11)*161,xw=34+rnd(i+12)*58;
      c.fillStyle=i%4?'#263342':'#49414b';c.fillRect(x,y,xw,CY-y);
      for(let j=4;j<xw;j+=8)for(let k=y+6;k<CY;k+=12){
        if(rnd(j+k*5)<.64)continue;
        c.fillStyle=rnd(j+k)>.41?'#a58978':'#7591a0';c.fillRect(x+j,k,3,4);
      }
    }
    // Recessed intersection. Overlap the distant silhouettes so no
    // strip of the light sky drops below the end of the street.
    const haze=c.createLinearGradient(0,CY-87,0,CY+26);
    haze.addColorStop(0,'rgba(49,48,60,0)');haze.addColorStop(.64,'#5c4544');
    haze.addColorStop(1,'#1d1a28');c.fillStyle=haze;c.fillRect(0,CY-87,w,122);
    pool(CX-8,CY-19,72,'255,159,97',.34);
    const colors=['246,143,76','105,177,178','255,213,156','211,89,68'];
    for(const side of [-1,1]){
      const xy=(z,y,near=0)=>[CX+side*z*(1-near),CY+y*z];
      const quad=(color,a,b,y0,y1)=>shape(color,xy(a,y0),xy(b,y0),xy(b,y1),xy(a,y1));
      for(let i=0;i<12;i++){
        const z=47*1.32**i,end=z*1.324,seed=i+side*91;
        const top=-.65-rnd(seed+23)*1.82;
        quad(['#101725','#11202d','#1c1c2b','#252334'][i%4],z,end,top,.195);
        for(let floor=-.33;floor>top+.18;floor-=.225){
          for(let j=0;j<5;j++){
            if(rnd(j+seed*4+floor*9)<.6)continue;
            const start=z+j*.063*z;
            quad(rnd(floor+j+seed)>.54?'#8a5938':'#3f5a68',start,start+z*.043,floor,floor-.12);
            quad('#161923',start,start+z*.043,floor-.067,floor-.071);
          }
        }
        const tint=colors[(13+i+side)%4];
        if(i%3)for(let j=0;j<5;j++){
          const x=z*(1+j*.063);
          quad('rgba('+tint+','+(.08+.51*rnd(j+seed))+')',x,x+z*.057,-.142,.141);
          quad('#181520',x,x+z*.057,.026,.039);
          quad('rgb('+tint+')',x,x+z*.06,-.16,-.153);
        }
        quad('#08101c',z,end,-.224,-.16);
        quad('rgba('+tint+',.44)',z,end,-.202,-.179);
        const [px,py]=xy(z,-.24,.083);
        const sw=z*(.043+.054*rnd(seed)),sh=z*(.19+.33*rnd(seed+3));
        // Most shops have pulled down their blinds. Leave just two
        // readable signs above the turn, away from the writing.
        if((i===8&&side<0)||(i===7&&side>0)){
          c.fillStyle='#141623';c.fillRect(px-sw*.58,py-sh-.01*z,sw*1.16,sh+.015*z);
          c.fillStyle='rgb('+tint+')';c.fillRect(px-sw*.5,py-sh,sw,sh);
          c.fillStyle='#40222d';c.font='bold '+sw*.69+'px "Microsoft YaHei"';c.textAlign='center';
          [...['夜航','喫茶','书店','酒场'][i%4]].forEach((ch,j)=>c.fillText(ch,px,py-sh*.87+sw*(j+.78)));
          pool(px,py-sh*.45,.42*z,tint,.28);
        }
        const [lx,ly]=xy(z,.136,.183);
        c.fillStyle='#101420';c.fillRect(lx-.008*z,ly-.66*z,.016*z,.66*z);
        c.fillRect(lx-(side>0?.14:.005)*z,ly-.66*z,.145*z,.014*z);
        pool(lx-side*.13*z,ly-.646*z,.34*z,'255,153,74',.59);
        pool(lx-side*.13*z,ly-.646*z,.064*z,'255,243,198',1);
        quad('#1c242c',z,end,.164,.179);
      }
      for(let j=0;j<3;j++){
        c.strokeStyle='#0e1523';c.lineWidth=2-j*.4;c.beginPath();c.moveTo(CX+650*side,-12+j*45);
        c.quadraticCurveTo(CX+380*side,328+j*27,CX+55*side,CY-50);c.stroke();
      }
    }
    const lamp=(x,y,tint,r)=>{
      pool(x,y,6*r,tint,.33);pool(x,y,2*r,tint,.56);
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle='rgba('+tint+',.86)';c.fill();
    };
    for(let i=0;i<24;i++){
      const x=CX+(rnd(i*3)-.5)*420;
      lamp(x,CY+rnd(i*3+1)*38-16,colors[i%4],2+rnd(i+81)*6);
    }
    const original=canvas(w,h);original.getContext('2d').drawImage(target,0,0);
    // Each puddle reflects the correct side of the street. Car tracks
    // break up the long reflections near the bottom edge.
    for(let y=Math.floor(CY)+12;y<h;y++){
      const f=(y-CY)/(h-CY),half=99+f*1520;
      const offset=f*(Math.sin(y*.94)*2+Math.sin(y*.281)*8+(rnd(y)-.5)*38);
      c.fillStyle='#0a1323';c.fillRect(CX-half,y,half*2,1);
      c.globalAlpha=(.32+.28*rnd(y*.17))*(1.-.67*f);
      c.drawImage(original,CX-half,Math.max(1,CY-f*430+rnd(y)*15),half*2,2,CX-half+offset,y,half*2,1);
      c.globalAlpha=1;
      if(y%6===0){c.fillStyle='#ffc29432';c.fillRect(CX+.47*half,y,28*f,1);}
    }
    for(const side of [-1,1]){
      const tint=side<0?'255,86,48':'255,209,142';
      const x=CX+side*165,y=CY+31;
      for(const off of [-31,31]){
        lamp(x+off,y,tint,side>0?9:7);
        for(let i=0;i<190;i++){
          c.fillStyle='rgba('+tint+','+rnd(i)*.7*(1-i/190)+')';
          c.fillRect(x+off+(rnd(i*7)-.5)*46+side*i*.22,y+19+i,6+rnd(i+8)*19,1.55);
        }
      }
    }
    c.restore();
  }
  function aquariumPlate(target){
    const ctx=target.getContext('2d'),w=target.width,h=target.height;
    const water=ctx.createLinearGradient(0,0,0,h);
    water.addColorStop(0,'#236e82');water.addColorStop(.42,'#123c58');water.addColorStop(1,'#061423');
    ctx.fillStyle=water;ctx.fillRect(0,0,w,h);
    const light=ctx.createRadialGradient(w*.38,0,10,w*.38,0,w*.7);
    light.addColorStop(0,'rgba(105,239,231,.48)');light.addColorStop(1,'rgba(105,239,231,0)');
    ctx.fillStyle=light;ctx.fillRect(0,0,w,h);
    const rand=NarrativeCore.hash;
    for(let layer=0;layer<2;layer++){
      ctx.fillStyle=layer?'#0a2834':'#124154';
      ctx.beginPath();ctx.moveTo(0,h);
      for(let x=0;x<=w+40;x+=40)ctx.lineTo(x,h*(.82+layer*.08+rand(x+layer*7)*.085));
      ctx.lineTo(w,h);ctx.fill();
      for(let i=0;i<48;i++){
        const x=w*rand(i+layer*93),y=h*(.92+layer*.07),length=h*(.05+rand(i+12)**2*.26);
        const lean=(rand(i+61)-.46)*length*.8;
        ctx.fillStyle=layer?'rgba(8,43,48,.83)':'rgba(29,101,96,.48)';
        ctx.beginPath();ctx.moveTo(x-5,y);
        ctx.bezierCurveTo(x-22,y-length*.38,x+lean*.8,y-length*.64,x+lean,y-length);
        ctx.bezierCurveTo(x+lean+21,y-length*.62,x+17,y-length*.40,x+5,y);
        ctx.fill();
      }
    }
  }
  function customBackground(){
    if(custom===undefined){
      custom=null;
      const src=localStorage.getItem(backgroundKey);
      if(src?.startsWith('data:image/jpeg;')){custom=new Image();custom.src=src;}
    }
    return custom;
  }

  async function setBackground(file){
    if(!file){
      localStorage.removeItem(backgroundKey);
      custom=null;
    }else{
      if(file.size>25*1024*1024)throw new Error('图片需小于 25 MB');
      const bitmap=await createImageBitmap(file).catch(()=>{throw new Error('无法读取图片，请选择 JPG、PNG 或 WebP');});
      try{
        const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
        const resized=canvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
        const ctx=resized.getContext('2d',{alpha:false});
        ctx.fillStyle='#111b26';ctx.fillRect(0,0,resized.width,resized.height);
        ctx.drawImage(bitmap,0,0,resized.width,resized.height);
        const src=resized.toDataURL('image/jpeg',.82);
        const next=new Image();next.src=src;await next.decode();
        try{localStorage.setItem(backgroundKey,src);}catch{throw new Error('本地设置空间不足，请换一张较小的图片');}
        custom=next;
      }finally{bitmap.close();}
    }
    backgroundRevision++;
  }

  function waterDrops(){
    let seed=0;
    const random=()=>NarrativeCore.hash(++seed);
    return Array.from({length:344},()=>{
      const x=random(),y=1-random()**1.32,seed=random();
      const size=.82+random()**3*4.1;
      return {x,y,seed,size,phase:random(),cycle:6+random()*11,
        distance:(20+size*15)*(.7+random()*.55),run:size>1.65&&random()<.78};
    });
  }

  function waterStamp(color,shape=0){
    const stamp=canvas(48,48),ctx=stamp.getContext('2d');
    // The bead has a broad lower shoulder and a softly pinned upper edge.
    const upper=8+shape*3;
    ctx.beginPath();
    ctx.moveTo(25+shape*2,upper);
    ctx.bezierCurveTo(15,upper-1,4,19,3,28);
    ctx.bezierCurveTo(2,39,13,46,25,45);
    ctx.bezierCurveTo(38,44,46,35,44,25);
    ctx.bezierCurveTo(42,18,34,upper-1,25+shape*2,upper);
    ctx.clip();
    const profile=ctx.createRadialGradient(24-shape,29,1,24,25,24);
    profile.addColorStop(0,`rgba(${color},1)`);
    profile.addColorStop(.60,`rgba(${color},.74)`);
    profile.addColorStop(.86,`rgba(${color},.30)`);
    profile.addColorStop(1,`rgba(${color},0)`);
    ctx.fillStyle=profile;ctx.fillRect(0,0,48,48);
    return stamp;
  }

  function iceStamp(branching){
    const stamp=canvas(48,48),ctx=stamp.getContext('2d');
    ctx.strokeStyle=ctx.fillStyle='#00ff00';
    if(branching){
      ctx.lineCap='round';ctx.lineWidth=1.8;
      for(let i=0;i<6;i++){
        const length=i===2?12:20;
        ctx.save();ctx.translate(24,24);ctx.rotate(i*Math.PI/3);
        ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-length);
        for(const y of [7,13].filter(y=>y<length)){
          ctx.moveTo(-4,-y-3);ctx.lineTo(0,-y);ctx.lineTo(4,-y-3);
        }
        ctx.stroke();ctx.restore();
      }
    }else{
      ctx.beginPath();ctx.ellipse(24,24,15,13,-.2,0,2*Math.PI);ctx.fill();
      ctx.globalAlpha=.65;
      ctx.beginPath();ctx.ellipse(15,20,7,8,.7,0,2*Math.PI);ctx.ellipse(31,30,8,7,0,0,2*Math.PI);ctx.fill();
    }
    return stamp;
  }

  function flyStamp(){
    const stamp=canvas(48,48),ctx=stamp.getContext('2d');
    const glow=ctx.createRadialGradient(24,24,0,24,24,24);
    glow.addColorStop(0,'#0000ff');
    glow.addColorStop(.13,'rgba(0,0,255,.86)');
    glow.addColorStop(.32,'rgba(0,0,255,.22)');
    glow.addColorStop(1,'rgba(0,0,255,0)');
    ctx.fillStyle=glow;ctx.fillRect(0,0,48,48);
    return stamp;
  }

  function paintWater(G,t,rain,marks,glass,still,opening){
    const {width:w,height:h}=G.wetCanvas,ctx=G.wetContext;
    ctx.clearRect(0,0,w,h);
    ctx.lineCap='round';
    const trailX=(x,seed,distance)=>x+Math.sin(distance*.047+seed*13)*Math.min(4,distance*.13)
      +Math.sin(distance*.12)*Math.min(1.1,distance*.08);
    function trail(x,y,distance,seed,width,alpha,ink){
      ctx.strokeStyle=ink?'#ff8000':'#fff';
      for(let i=0;i<4;i++){
        const a=distance*i/4,b=distance*(i+1)/4;
        ctx.globalAlpha=alpha*(.38+i*.2);
        ctx.lineWidth=Math.max(.65,width*(.42+i*.16));
        ctx.beginPath();
        ctx.moveTo(trailX(x,seed,a),y+a);
        ctx.quadraticCurveTo(trailX(x,seed,(a+b)/2),y+(a+b)/2,trailX(x,seed,b),y+b);
        ctx.stroke();
      }
    }
    function bead(x,y,rx,seed,strength,stretch,stamp){
      const height=rx*(.88+seed*.35+stretch*.68);
      ctx.globalAlpha=strength;
      ctx.drawImage(stamp,x-rx,y-height,rx*2,height*2);
    }
    const amount=NarrativeCore.clamp(rain,0,1.5);
    const coverage=amount<=1?amount:1+(amount-1)*.5;
    const dew=glass==='dew',snow=glass==='snow';
    const count=Math.round((dew?270:snow?50:208)*coverage);
    const pose=G.beadPose;
    let moving=0,trails=0,traceRuns=0;
    const frost=snow?{approaching:0,resting:0,draining:0}:null;
    const fireflies=dew?{visible:0,landed:0}:null;
    for(let i=0;i<count;i++){
      const d=G.wetDrops[i],x=d.x*w,y=d.y*h;
      const strength=(.49+d.seed*.39)*(.68+.32*Math.min(1,amount));
      const stamp=G.waterDropsStamps[Number(d.seed>.54)];
      if(snow){
        const phase=still ? .41 : (t/d.cycle+d.phase)%1;
        const size=1.9+d.size*.68;
        const arrive=NarrativeCore.smooth(phase/.30);
        const thaw=NarrativeCore.smooth((phase-.45)/.30);
        if(thaw<.99){
          const radius=size*(.23+arrive*.77)*(1-thaw*.70);
          const iceX=x+(1-arrive)*(d.seed-.5)*150;
          const iceY=y-(1-arrive)*(55+d.size*14);
          ctx.globalAlpha=strength*arrive*(1-thaw);
          ctx.drawImage(G.iceStamps[Number(d.seed>.58)],iceX-radius,iceY-radius,2*radius,2*radius);
          if(arrive<.99)frost.approaching++;else frost.resting++;
        }
        if(thaw>.01){
          const slide=NarrativeCore.clamp((phase-.64)/.30);
          const distance=(17+d.size*12)*slide*slide;
          const liquid=strength*thaw*(1-NarrativeCore.smooth((phase-.89)/.11));
          if(distance>2)trail(x,y,distance,d.seed,.8+size*.18,liquid*.40,false);
          bead(trailX(x,d.seed,distance),y+distance,.74+size*.29,d.seed,liquid,slide*.70,stamp);
          if(liquid>.02)frost.draining++;
        }
        continue;
      }
      if(dew||still||!d.run){
        const size=dew?(.62+d.size*.37):d.size;
        bead(x,y,size,d.seed,strength,0,stamp);
        continue;
      }
      NarrativeCore.glassBead(t,d,pose);
      if(pose.trail>.012){
        trail(x,y,pose.distance,d.seed,Math.max(1.1,d.size*.62),strength*pose.trail*.47,false);
        trails++;
      }
      if(pose.bead>.012){
        bead(trailX(x,d.seed,pose.distance),y+pose.distance,d.size,d.seed,strength*pose.bead,pose.stretch,stamp);
        if(pose.stretch>.02)moving++;
      }
    }
    if(dew&&!still){
      const flyCount=Math.round(24*coverage);
      for(let i=0;i<flyCount;i++){
        const d=G.wetDrops[G.wetDrops.length-1-i],cycle=8+d.cycle*.66,age=(t+d.phase*cycle)%cycle;
        const phase=age/cycle;
        const landed=phase>=.28&&phase<.77;
        const flight=phase<.28?1-NarrativeCore.smooth(phase/.28):NarrativeCore.smooth((phase-.77)/.23);
        const angle=d.seed*Math.PI*2+Number(phase>=.77)*1.83;
        const turn=age*(1.3+d.size*.31)+i*2.7;
        const x=d.x*w+flight*(Math.cos(angle)*138+Math.sin(turn)*13)+Math.sin(turn*.63)*3;
        const y=d.y*h+flight*(Math.sin(angle)*97+Math.cos(turn*.73)*8)+Math.sin(turn*.45)*2;
        const fade=NarrativeCore.smooth(phase/.10)*(1-NarrativeCore.smooth((phase-.88)/.12));
        const pulse=Math.pow(.5+.5*Math.cos(age*(3+d.seed*2.3)),2.4);
        const radius=(3.6+d.size*.48)*(1+flight*.65);
        ctx.globalAlpha=fade*(.19+pulse*.72)*(1-flight*.42);
        ctx.drawImage(G.flyGlow,x-radius,y-radius,radius*2,radius*2);
        ctx.fillStyle='#00ffff';ctx.globalAlpha=fade*(1-flight)*.38;
        ctx.beginPath();ctx.ellipse(x-.55,y,.84,.37,angle,0,Math.PI*2);ctx.fill();
        if(fade>.15){fireflies.visible++;if(landed)fireflies.landed++;}
      }
    }
    for(const mark of marks){
      const age=mark.age??(t-mark.t);
      const pool=mark.pool?1:0;
      // Surface tension keeps the first drop on the stroke. A larger
      // pool breaks free earlier and travels farther before drying.
      const phase=NarrativeCore.clamp((age-pool*(.16+.28*mark.seed))/(2.8-.52*pool));
      const x=mark.x*w,y=mark.y*h,distance=phase**1.7*(9+mark.seed*28+pool*25);
      const strength=(1-NarrativeCore.smooth((age-2.15)/2.1))*NarrativeCore.smooth(age/.18);
      const melt=snow?1.29:1;
      const radius=(.83+mark.seed*.82+pool*(.76+1.02*opening))*melt;
      if(distance>2){
        trail(x,y,distance,mark.seed,1.15*melt+.47*pool,strength*(.32+.17*pool),true);
        traceRuns++;
      }
      bead(trailX(x,mark.seed,distance),y+distance,radius,mark.seed,strength,phase,G.traceDrop);
      if(pool){
        // Pinned droplets are left behind as the heavy bead drains.
        const fringe=radius*(.37-.17*phase);
        for(const side of [-1,1]){
          bead(x+side*radius*(1.4+mark.seed),y-radius*(.2+mark.seed*side),
            fringe,mark.seed,strength*.84,0,G.traceDrop);
        }
      }
    }
    ctx.globalAlpha=1;
    G.wetTexture.needsUpdate=true;
    G.waterState={beads:count,moving,trails,traceRuns,frost,fireflies,pools:marks.filter(m=>m.pool).length};
  }

  function build(G,initial) {
    const T=G.T;
    G.fogMask=canvas(W,H);
    G.fogPlate=canvas(1536,960);G.fogBlur=canvas(768,480);G.fogGlow=canvas(384,240);
    const texture=(c,color=false)=>{const t=new T.CanvasTexture(c);if(color)t.colorSpace=T.SRGBColorSpace;else{t.generateMipmaps=false;t.minFilter=T.LinearFilter;}G.textures.push(t);return t;};
    const clear=texture(G.fogPlate,true),soft=texture(G.fogBlur,true),glow=texture(G.fogGlow,true);
    G.fogMaskTexture=texture(G.fogMask);G.fogTextures=[clear,soft,glow];
    G.wetCanvas=canvas(640,400);
    G.wetContext=G.wetCanvas.getContext('2d');
    G.waterDropsStamps=[waterStamp('255,255,255'),waterStamp('255,255,255',1)];
    G.traceDrop=waterStamp('255,128,0',1);
    G.iceStamps=[iceStamp(false),iceStamp(true)];
    G.flyGlow=flyStamp();
    G.wetTexture=texture(G.wetCanvas);
    G.wetDrops=waterDrops();G.beadPose={};G.wetStamp='';
    if(!plates){
      const image=url=>{
        const source=new Image();
        source.decoding='async';
        source.addEventListener('load',()=>requestVisualPreview(),{once:true});
        source.src=url;
        return source;
      };
      plates=image('assets/narrative/car-locations-original.png');
      urban=image('assets/narrative/tokyo-street-real.jpg');
    }
    G.fogLocation='';
    const u={plate:{value:clear},soft:{value:soft},glow:{value:glow},writing:{value:G.fogMaskTexture},
      water:{value:G.wetTexture},time:{value:0},fog:{value:.9},beam:{value:.7},spot:{value:.043},lamp:{value:new T.Color('#ffcb92')},
      exposure:{value:1},ambientGlow:{value:1},aspect:{value:1.6},glass:{value:0},moisture:{value:0},drive:{value:0},aquarium:{value:0},windowOnly:{value:0},
      defocus:{value:0},cityTraffic:{value:0},viewOffset:{value:new T.Vector2()},
      journey:{value:new T.Vector4()},groove:{value:new T.Vector3()},crest:{value:0},readingBounds:{value:new T.Vector4()},formerBounds:{value:new T.Vector4()},readingMix:{value:1},formerHold:{value:0},readingHold:{value:1},musicLamp:{value:0},chapterGlow:{value:0},fineWeather:{value:1},
      tip:{value:new T.Vector2(.5,.5)},breathCenter:{value:new T.Vector2(.5,.5)},breath:{value:0},written:{value:0}};
    G.fogUniforms=u;
    G.fogTip=new T.Vector2();
    G.fogMesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:'varying vec2 uvWindow;void main(){uvWindow=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`precision highp float;
      uniform vec4 journey;uniform vec3 groove;
      varying vec2 uvWindow;uniform sampler2D plate,soft,glow,writing,water;
      uniform float time,fog,beam,spot,aspect,breath,written,exposure,ambientGlow,glass,moisture,drive,aquarium,windowOnly,defocus,cityTraffic,readingHold,musicLamp,chapterGlow,fineWeather,crest;uniform vec2 tip,breathCenter,viewOffset;uniform vec3 lamp;uniform vec4 readingBounds,formerBounds;uniform float readingMix,formerHold;
      float hash(vec2 p){vec3 q=fract(p.xyx*vec3(.1013,.1137,.0973));q+=dot(q,q.yzx+19.19);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),b.x),b.y);}
      float squared(float v){return v*v;}
      // Hold the old reading light in place while the next patch develops.
      // Interpolating the rectangles themselves sweeps a stripe across the glass.
      vec2 readingPatch(vec2 p,vec4 bounds){
        vec2 d=abs(p-bounds.xy),fringe=d-bounds.zw;
        vec2 soft=d/(bounds.zw+vec2(.10,.13));
        return step(.001,bounds.z)*vec2(1.-smoothstep(0.,.065,max(fringe.x,fringe.y)),exp(-dot(soft,soft)*.91));
      }
      float ink(vec2 p){vec4 c=texture2D(writing,p);return c.r*c.a;}
      float wet(vec2 p){vec4 drop=texture2D(water,p);return drop.a*drop.r;}
      // The near lane crosses the pane faster than the skyline. Assign
      // stable colours and apertures per lamp so highlights don't flicker.
      vec3 streetLamps(vec2 uv,float scroll,float density){
        vec2 grid=vec2((uv.x+scroll)*14.,(uv.y-.32)*9.);
        vec2 id=floor(grid);
        float seed=hash(id+71.);
        vec2 pin=fract(grid)-vec2(.23+.54*hash(id+16.),.19+.62*hash(id+23.));
        float aperture=.034+.12*seed;
        float r=length(pin*vec2(1.02,1.))/aperture;
        float boundary=max(abs(fract(grid).x-.5),abs(fract(grid).y-.5));
        float halo=exp(-r*r*.32)*(1.-smoothstep(.33,.499,boundary));
        float haloRing=1.-smoothstep(.03,.26,abs(r-.88));
        float disc=1.-smoothstep(.64,1.06,r);
        vec3 tint=seed<.54?vec3(.16,.67,.96):seed<.79?vec3(.98,.22,.11):vec3(1.,.62,.25);
        float band=exp(-abs(uv.y-.37)*9.);
        return tint*band*(disc*.34+haloRing*.16+halo*.28)*(.7+.3*density)
          *smoothstep(.14,.55,hash(id+103.));
      }
      float fallingSnow(vec2 uv,vec2 grid,float speed){
        vec2 q=uv*grid+vec2(time*speed*.24,time*speed);
        vec2 id=floor(q);
        vec2 flake=fract(q)-vec2(.18+.64*hash(id),.18+.64*hash(id+29.));
        return (1.-smoothstep(.025,.10,length(flake)))*step(.65,hash(id+73.));
      }
      vec3 seaLife(vec2 uv){
        float beamX=uv.x+(1.-uv.y)*.34;
        float rays=pow(.5+.5*sin(beamX*33.+sin(time*.52)*.8),5.);
        vec3 color=vec3(.10,.39,.42)*rays*pow(max(0.,uv.y),2.3)*.38;
        vec2 floorLight=uv*vec2(18.,16.);
        float net=sin(floorLight.x+sin(floorLight.y+time*.58))*cos(floorLight.y+cos(floorLight.x-time*.36));
        color+=vec3(.10,.32,.29)*pow(max(0.,net),5.)*(1.-smoothstep(.04,.26,uv.y))*.30;
        vec2 water=uv*vec2(26.,16.)-vec2(time*.19,time*.35);
        vec2 cell=floor(water);
        vec2 bubble=fract(water)-vec2(.2+.6*hash(cell),.2+.6*hash(cell+5.));
        float bubbleRim=1.-smoothstep(.009,.029,abs(length(bubble)-.055));
        color+=vec3(.17,.54,.59)*bubbleRim*step(.84,hash(cell+31.))*.32;
        for(int i=0;i<2;i++){
          float n=float(i);
          vec2 center=vec2(.28+n*.42+sin(time*.23+n*3.)*.085,.53+n*.15+cos(time*.47+n)*.04);
          vec2 q=(uv-center)*vec2(aspect,1.);
          float pulse=.9+.1*sin(time*1.8+n);
          float dome=length(q*vec2(1.,1.72));
          float bell=(1.-smoothstep(.049,.058,dome*pulse))*smoothstep(-.011,.005,q.y);
          float rim=exp(-abs(dome*pulse-.051)*245.)*smoothstep(-.01,.008,q.y);
          float thread=pow(.5+.5*sin((q.x+sin(q.y*65.+time)*.006)*510.),9.);
          thread*=exp(-squared(q.x*37.))*smoothstep(-.10,-.015,q.y)*(1.-smoothstep(-.02,-.006,q.y));
          color+=mix(vec3(.18,.55,.64),vec3(.49,.26,.56),n)*(bell*.18+rim*.37+thread*.19);
        }
        return color;
      }
      void main(){
        vec2 uv=uvWindow;
        float m=ink(uv);
        // Condensation belongs to the physical pane. Interpolate a fixed
        // field rather than reseeding each pixel when the GPU changes scale.
        vec2 pane=uv*vec2(aspect,1.);
        float grain=noise(pane*216.);
        float filmPatch=noise(pane*vec2(6.3,4.7)+vec2(8.,17.));
        // Moisture creeps along the pane while the actual stroke mask stays fixed.
        vec2 glide=vec2(chapterGlow*.22,-musicLamp*.13);
        // Air from the dashboard parts the haze below the writing. The
        // glass texture, hand-drawn mask and exterior remain registered.
        vec2 ventFlow=vec2(groove.y*(uv.x-.5),-.29*groove.x);
        // The lamp and its reflection bend on opposite sides of each bead.
        vec2 lensSlip=vec2(.021*groove.z,.009*groove.x)*( .55+.45*sin(7.4*uv.x+3.2*uv.y));
        glide+=ventFlow*vec2(.61,.72)*(1.-smoothstep(.22,.87,uv.y));
        float hazePattern=.6*noise(uv*vec2(11.,7.)+glide)+.4*noise(uv*vec2(33.,19.)+3.+glide.yx*.6);
        // As a trace ages, mist gathers unevenly from its thin edges inward.
        float trace=smoothstep(.08+noise(uv*vec2(11.,7.))*.13,.77,m);
        vec2 inkEdge=vec2(1.8/896.,-1.8/560.);
        float ridge=ink(uv+inkEdge)-ink(uv-inkEdge);
        vec4 drop=texture2D(water,uv);
        // Soften water glare around measured writing while leaving the drops in motion.
        vec2 patchLight=readingHold*readingPatch(uv,readingBounds);
        if(readingMix<1.)patchLight=mix(formerHold*readingPatch(uv,formerBounds),patchLight,readingMix);
        float reading=patchLight.x;
        float waterClarity=1.-.38*reading;
        float clearDrop=(1.-trace*drop.b*.92)*waterClarity;
        float waterFilmDepth=drop.a*drop.r*clearDrop;
        float ice=glass>1.5?drop.a*(1.-drop.r)*drop.g:0.;
        float dewLight=glass>.5&&glass<1.5?drop.a*(1.-drop.r)*max(0.,drop.b-drop.g)*waterClarity:0.;
        float dewBody=glass>.5&&glass<1.5?drop.a*(1.-drop.r)*drop.g:0.;
        vec2 waterPx=vec2(1./640.,1./400.);
        vec2 slope=vec2(wet(uv+vec2(waterPx.x,0.))-wet(uv-vec2(waterPx.x,0.)),
                        wet(uv+vec2(0.,waterPx.y))-wet(uv-vec2(0.,waterPx.y)))*clearDrop;
        vec2 refract=slope*(.011+waterFilmDepth*.024);
        refract+=slope*vec2(.021*sin(uv.y*7.+chapterGlow),.016*sin(uv.x*11.-musicLamp))*(1.-reading);
        // Condensation does not rewind when the arrangement recedes.
        // A pinned crest of water drags a tapering field of old rivulets.
        float outbound=journey.x,inbound=journey.y,prepare=journey.z,afterglow=journey.w;
        float film=outbound*.65+inbound*.35;
        vec2 cellUV=vec2(uv.x*15.,uv.y);
        vec2 cellKey=vec2(floor(cellUV.x),.86);
        float trackSeed=hash(cellKey);
        float strand=fract(cellUV.x)-.22-.56*trackSeed;
        strand+=.032*sin(uv.y*18.+13.*trackSeed)+.044*sin(uv.y*34.-6.*trackSeed)+.015*sin(uv.y*79.);
        float top=.52+trackSeed*.41;
        float bottom=top-.13*prepare-film*(.66+.48*hash(cellKey+1.));
        float fall=(1.-smoothstep(top-.12,top,uv.y))*smoothstep(bottom-.015,bottom+.009,uv.y);
        // The upper end of a run slowly re-fogs. Let different trails
        // narrow independently instead of clearing identical long strips.
        float tail=1.-smoothstep(.05,.23+.35*trackSeed,uv.y-bottom);
        float runWidth=.052+.041*tail+.02*trackSeed;
        strand+=.086*groove.z*tail*(trackSeed-.49)*sin(9.*uv.y+trackSeed*6.);
        float stream=fall*(1.-smoothstep(.008,runWidth,abs(strand)))*
          (.3+.7*tail)*smoothstep(.01,.38,film)*(1.-reading*.86);
        float bead=1.-smoothstep(.005,.011,length(vec2(strand*aspect/15.,(uv.y-bottom)*.65)));
        bead*=smoothstep(.06,.75,prepare+film)*(1.-reading*.9);
        float cling=clamp(stream+bead,0.,1.)*moisture;
        refract+=vec2(strand*.31,.014*(hazePattern-.26))*cling;
        vec2 crop=min(vec2(aspect/1.6,1.6/aspect),1.);
        vec2 sway=vec2(sin(time*.11)*.009+(uv.y-.5)*sin(time*.46)*.005,cos(time*.18)*.004);
        // The outside view opens towards the second carriageway. The pane,
        // its drops and every stroke stay fixed in front of the moving plate.
        vec2 streetPan=vec2(drive*(1.-.42*crest)+.041*crest,.011*sin(time*.145)-.028*crest);
        vec2 distantUv=(uv-.5)*crop*vec2(mix(.95,.81,cityTraffic),mix(.95,.9,cityTraffic))+.5+sway+viewOffset;
        distantUv.y=clamp(distantUv.y,.008,.992);
        distantUv=clamp(distantUv+cityTraffic*streetPan,vec2(.009),vec2(.991));
        vec3 exterior=vec3(0.),lens=vec3(0.),blurred=vec3(0.),spread=vec3(0.);
        if(windowOnly<.5){
          exterior=texture2D(plate,distantUv).rgb;
          lens=texture2D(plate,distantUv+refract).rgb;
          blurred=texture2D(soft,distantUv).rgb;
          spread=texture2D(glow,distantUv).rgb;
        }
        vec2 puff=(uv-breathCenter)*vec2(aspect,1.);
        float breathShape=exp(-dot(puff,puff)/(.025+.065*breath))*breath*(1.-trace*.95);
        // Condensation is thinner at eye level and deeper beside the
        // cold frame. Use the user's fog setting as optical depth across
        // every exterior, including the transparent wallpaper pane.
        vec2 sight=(uv-vec2(.52,.46))*vec2(1.23,.98);
        float edgeFog=smoothstep(.18,.71,length(sight));
        float condensation=.47+.17*hazePattern+.16*filmPatch+.21*edgeFog;
        float density=1.-exp(-1.56*(fog*condensation+breathShape*.8));
        float highGlass=smoothstep(.46,.95,uv.y+.13*(hazePattern-.5));
        density+=(1.-density)*highGlass*(.43*crest+.22*prepare)*min(1.,fog);
        // Two demister vents open a pair of irregular clearings through the
        // cold pane. Preserve the pen's condensation and the user's wipes.
        vec2 ventPos=vec2(abs(uv.x-.5)-.255,uv.y-.038);
        ventPos.x+=.095*ventPos.y+.056*(hazePattern-.54);
        ventPos+=vec2(ventFlow.x*.15,ventFlow.y*.41)*(1.-reading);
        ventPos.x+=inbound*(.09+.17*ventPos.y)*(2.*smoothstep(.35,.65,uv.x)-1.);
        float reach=length(ventPos*vec2(2.24,.83))+.20*(hazePattern-.54);
        float opened=smoothstep(reach-.11,reach+.14,crest*.99-.17)*smoothstep(0.,.15,crest);
        float residual=(.20*film+.21*afterglow+.17*prepare)*(1.-smoothstep(.16,.45,reach));
        opened*=1.-inbound*(.86-.5*smoothstep(.31,.83,uv.x));
        opened=max(opened,max(residual,.84*cling))*(1.-.96*reading)*(1.-trace);
        // Warm air thins, but never dries, the remaining film. Only a
        // local fingertip or a lyric stroke can cut through this layer.
        float beadEdge=4.*opened*(1.-opened)*(1.-reading)*moisture;
        density*=1.-opened*mix(.49,.265,edgeFog);
        vec2 offset=uv-tip;
        vec2 lit=vec2((offset.x+offset.y*.28)*aspect,offset.y*1.35)/spot;
        float radius=dot(lit,lit);
        float light=exp(-radius*2.4)*beam*written;
        float halo=exp(-radius*2.0)*beam*written;
        vec3 fogTint=glass<.5?vec3(.085,.112,.144):glass<1.5?vec3(.070,.132,.142):vec3(.155,.199,.258);
        vec3 scatter=fogTint*(.045+hazePattern*.055)
          +spread*(.92*ambientGlow)+lamp*halo*(.007+hazePattern*.009)*ambientGlow;
        vec3 mist=mix(blurred*1.45,scatter,density*.55);
        // The cabin reflection grazes the pane while the cooler exterior lights sit behind it.
        float bevel=uv.y+uv.x*(.19+.11*sin(chapterGlow*.57))-.81+.11*sin(musicLamp*.71);
        bevel+=.096*groove.y*(.4+uv.x)+.044*groove.x;
        vec2 cabinOffset=vec2(bevel*5.2,(uv.x-.19-.28*sin(chapterGlow*.49))*2.6);
        float cabinSoft=exp(-dot(cabinOffset,cabinOffset));
        float cabinEdge=exp(-abs(bevel-.092+.053*groove.z)*36.)*(1.-smoothstep(.12,.69,uv.x));
        float grazing=.46+.54*pow(clamp(length((uv-.5)*vec2(1.24,.93)),0.,1.),1.7);
        float cabinLight=(cabinSoft*.65+cabinEdge*.19)*grazing*1.62;
        vec3 cabinBounce=vec3(.17,.075,.027)*cabinLight*1.21*(.30+.70*density)*(1.-windowOnly);
        mist+=cabinBounce*(.81+.19*hazePattern)*(.38+.62*ambientGlow);
        vec3 passingLight=vec3(0.);
        if(cityTraffic>.5){
          // A breath diffuses the distant windows over a soft oval. Keep
          // the cleared area transparent and the hand-drawn mask unlit.
          mist+=vec3(.061,.077,.092)*patchLight.y*density*(.45+.60*hazePattern);
          // Keep the same cars and windows when quality changes.
          vec3 lensFlare=streetLamps((uv-.5)*crop+.5+sway+viewOffset+lensSlip,(time+musicLamp)*.042,density);
          mist+=lensFlare*(.39+.48*ambientGlow)*(1.-.76*reading);
          lens+=lensFlare*.81;
          // Skylight scatters off the unbroken film above the street.
          float skyBounce=smoothstep(.18,.96,uv.y)*(.58+.42*smoothstep(.20,.90,uv.x));
          mist+=vec3(.014,.037,.067)*density*skyBounce*(.76+.24*hazePattern);
          // Two lamps on the near carriageway move faster than the skyline.
          // Condensation broadens their image; a cleared stroke reveals the cores.
          vec2 road=(uv-.5)*crop+.5+(sway+viewOffset)*1.6;
          float pass=fract((time+musicLamp*.82)*.087+.28);
          vec2 q=(road-vec2(mix(-.23,1.23,pass),.31-.055*pass))*vec2(1.6,1.);
          float spacing=.017+.017*pass;
          vec2 pair=vec2(abs(q.x)-spacing,q.y);
          float core=exp(-dot(pair,pair)*9400.);
          float bloom=exp(-dot(pair,pair)*770.);
          float scatterLine=pair.x+.088*groove.z*q.y+.019*(hazePattern-.5);
          float reflection=exp(-abs(scatterLine)*59.-abs(q.y+.066-.044*groove.x)*19.)*(1.-smoothstep(-.046,-.017,q.y));
          float arrival=smoothstep(.04,.18,pass)*(1.-smoothstep(.82,.97,pass));
          float wetRoad=.55+.45*noise(road*vec2(57.,31.)+vec2(0.,time*.24));
          reflection*=wetRoad;
          vec3 headlights=vec3(1.,.72,.40)*beam*arrival;
          exterior+=headlights*(core*.76+bloom*.12+reflection*.29*moisture);
          vec2 bent=q+refract*vec2(1.6,1.);
          bent.x=abs(bent.x)-spacing;
          lens+=headlights*exp(-dot(bent,bent)*2600.)*.62;
          float lampHeight=(q.y-.018)*10.;
          float scatterCone=exp(-abs(q.x)*10.8-lampHeight*lampHeight);
          passingLight=headlights*(scatterCone*density*.19+bloom*(.12+.19*density));
          mist+=passingLight+headlights*reflection*.38*moisture;
        }
        if(cityTraffic>.5){
          vec2 rims=vec2(uv.x-.04*(1.-uv.y),1.-uv.x-.063*uv.y);
          float darkRim=1.-smoothstep(.003,.038,min(rims.x,rims.y));
          float warm=1.-smoothstep(.02,.30,rims.x);
          float edgeRain=smoothstep(.29,.49,abs(uv.x-.5));
          mist=mix(mist,blurred*.46+spread*.72,.39-.21*reading);
          mist*=vec3(.74+.24*warm,.78,.86);
          mist+=vec3(.231,.093,.024)*warm*pow(hazePattern,2.);
          mist=mix(mist,vec3(.008,.012,.023)+spread*.085,darkRim*.91);
          mist+=vec3(.12,.065,.042)*exp(-abs(min(rims.x,rims.y)-.024)*680.)*edgeRain;
        }
        mist+=spread*pow(max(0.,grain-.43),2.)*.25*density*(1.-trace);
        mist+=(grain-.5)*.003*density;
        float frostVeil=0.;
        if(glass>1.5){
          // Crystals cluster at the cold rim. The finger clears them with the fog.
          vec2 cell=uv*vec2(148.,92.);
          vec2 id=floor(cell);
          vec2 offset=fract(cell)-vec2(.3+.4*hash(id),.3+.4*hash(id+17.));
          float melt=fract(time*.11+hash(id+11.));
          float crystal=(1.-smoothstep(.025,.19,abs(offset.x)+abs(offset.y)*.77))*sin(melt*3.14159);
          float rimFrost=smoothstep(.46,.69,length((uv-.5)*vec2(1.,.96))+hazePattern*.17);
          float frost=crystal*step(.64,hash(id+41.))*rimFrost;
          frostVeil=(rimFrost*.13+frost*.40)*moisture;
          mist+=vec3(.37,.54,.73)*(rimFrost*.038+frost*.09)*moisture;
          float flakes=aquarium>.5?0.:fallingSnow(uv,vec2(27.,15.),1.15)*.18;
          if(aquarium<.5&&fineWeather>.5)flakes+=fallingSnow(uv+.137,vec2(52.,31.),.82)*.10;
          exterior+=vec3(.56,.72,.89)*flakes*moisture;
          lens+=vec3(.56,.72,.89)*flakes*moisture;
          mist+=vec3(.51,.66,.82)*flakes*moisture*(1.-density)*.65;
        }
        if(aquarium>.5){
          vec3 sea=seaLife(uv+refract);
          exterior+=sea;
          lens+=sea;
          mist+=sea*(.48-.24*density);
        }
        vec3 clearFilm=mix(exterior,blurred,.23+.16*defocus)*1.10;
        if(cityTraffic>.5){
          vec3 shadow=clearFilm/(1.+clearFilm*13.);
          clearFilm=mix(clearFilm,shadow*.47,reading*.94);
        }
        // Start from the in-focus exterior so reducing the slider also
        // restores detail in quiet passages. A soft oval keeps scattered
        // light behind the pen without a rectangular patch of mist.
        float damp=patchLight.y;
        float veil=clamp(density*(1.27+.07*edgeFog+.15*damp),0.,.985);
        vec3 clean=mix(exterior,blurred,.14+.14*defocus);
        clean+=cabinBounce*.44+spread*.069+passingLight*.34;
        vec3 color=mix(clean,mist,veil);
        if(opened>.001){
          // The lower glass catches passing lamps through the thinner
          // film. Preserve its diffuse component over every reflection.
          vec3 revealed=mix(exterior,lens,.28+.54*waterFilmDepth)*1.09;
          revealed+=spread*.16+cabinBounce*.41;
          if(cityTraffic>.5){
            vec2 streetUV=(uv-.5)*crop+.5+sway+viewOffset+lensSlip;
            vec3 head=streetLamps(streetUV,(time+musicLamp)*.042,.42);
            vec2 reflection=vec2(streetUV.x, .53-streetUV.y*.45);
            reflection.x+=.023*(hazePattern-.52)+.007*(grain-.5)+refract.x;
            reflection+=vec2(.047*groove.z,.041*groove.x)*(1.-smoothstep(.0,.35,streetUV.y));
            vec3 tail=streetLamps(reflection,(time+musicLamp)*.042,1.);
            revealed+=head*.19+tail*.33*(1.-smoothstep(.19,.35,streetUV.y));
            // Focus on the beads. The arcade remains just behind the
            // pane, even after the warm air has cleared the lower glass.
            float fringe=smoothstep(.17,.49,abs(uv.x-.54));
            revealed=mix(revealed,blurred,.186+.318*fringe);
            revealed*=1.-.48*fringe;
          }
          color=mix(color,revealed,opened*(1.-veil)*.73);
          color+=beadEdge*(.005+.019*grain*grain)*mix(lamp,fogTint,.4);
        }
        // Fixed microdroplets belong to the pane. Their scatter follows the
        // lamps behind the glass, but the grain never swims with the street.
        float micro=noise(pane*338.+37.)-.5;
        float frost=density*(.84+.25*edgeFog)*(1.-trace)*(1.-.64*waterFilmDepth);
        float bloomMask=clamp(dot(spread,vec3(.42,.9,.23)),0.,1.);
        // Broad diffusion follows optical depth. Retain the sodium and
        // cyan lamp colours under the milkier, cooler layer at the rim.
        float saturated=clamp((fog-.65)/1.35,0.,1.);
        // The outer pane holds more moisture than the warmed strip near
        // the hand. Scatter follows real street colours and stationary film.
        float edgeWet=smoothstep(.23,.54,max(abs(uv.x-.5),abs(uv.y-.52)));
        float filmDepth=edgeWet*(.55+.45*hazePattern)*(1.-reading*.68);
        float diffusion=frost*(.23+.205*saturated+.115*filmDepth);
        color=mix(color,blurred*.57+spread*.63+fogTint*.28,diffusion);
        vec3 condensate=mix(vec3(.79,.915,1.),vec3(1.,.875,.73),clamp(spread.r*1.8,0.,.64));
        float pearly=.046+.039*saturated+(.021+.014*saturated)*filmPatch+.027*bloomMask;
        color+=condensate*frost*(pearly+.026*filmDepth+(.014+.013*bloomMask)*micro+.008*(grain-.5));
        color+=frost*spread*(.065+.19*filmDepth)*(.58+.42*bloomMask);
        color=mix(color,clearFilm,trace*(.83+.14*density));
        // A crossing vehicle illuminates the lens from alternating sides.
        // Bend each lamp with the local slope and leave the wipe visible.
        float reverse=smoothstep(0.,.12,inbound);
        float route=mix(outbound,inbound,reverse);
        float driveBy=smoothstep(.04,.23,route)*(1.-smoothstep(.86,1.,route));
        float lane=mix(-.18,1.16,route);
        vec2 aim=vec2(mix(lane,1.-lane,reverse),.31+.059*reverse-.04*route);
        vec2 head=(uv-aim)*vec2(aspect,1.);
        head.x=abs(head.x)-.067;
        head+=refract*vec2(aspect,1.)*1.61;
        vec2 split=vec2(abs(head.x)-.022*cling,head.y);
        float bulb=exp(-dot(split,split)*1540.);
        float wide=exp(-dot(head,head)*46.);
        float gleam=split.x+head.y*(.11*groove.y+.064*groove.z)+.019*(hazePattern-.5);
        float shine=exp(-abs(gleam)*36.-abs(head.y+.11-.043*groove.x)*5.7)*(1.-smoothstep(-.1,0.,head.y));
        float edge=exp(-abs(uv.x-aim.x)*3.4)*smoothstep(.04,.83,driveBy);
        vec3 driver=mix(vec3(1.,.51,.185),vec3(.38,.72,1.),reverse);
        vec3 bounce=driver*(driveBy*(bulb*1.15+wide*.27+shine*.51)+edge*(.035+.12*cling+.13*abs(ridge)));
        float through=cityTraffic*beam*(1.-trace*.97)*(1.-reading*.78);
        color+=bounce*through;
        color+=mix(fogTint,lamp,.36)*cling*(.027+.12*max(0.,strand*10.)+.16*bead);
        float relief=abs(ridge)*(.28+.72*smoothstep(.28,.81,abs(ridge)));
        color+=mix(lamp,vec3(.6,.8,1.),reverse)*relief*(.043*prepare+.034*film);
        color=mix(color,lens*.91,waterFilmDepth*(.45-.19*trace));
        color+=cabinBounce*.34*trace;
        float snowOnGlass=ice*(1.-trace*.98);
        vec3 dewColor=mix(vec3(.53,.80,.33),vec3(.95,.59,.24),clamp(spread.r*2.+uv.x*.44,0.,1.));
        color+=snowOnGlass*(vec3(.48,.66,.85)*.51+lamp*light*.19);
        color+=ice*trace*(vec3(.14,.28,.44)*.13+lamp*light*.13);
        color=mix(color,color*.70+vec3(.08,.12,.13)*min(.6,light+spread.b),dewBody*.65);
        color+=dewColor*dewLight*.73;
        float facing=dot(slope,vec2(-.69,.73));
        float glint=pow(max(0.,facing)*1.65,1.8);
        vec3 waterLight=mix(vec3(.43,.66,.89),lamp,clamp(light+cabinLight*.82+passingLight.r,0.,1.));
        color+=(waterLight+passingLight*.91)*glint*(.22+light*.18+waterFilmDepth*.16);
        color*=1.-clamp(-facing*.5,0.,.46);
        // Condensate beads smaller than a water-map pixel stay on the
        // glass as the exterior pans. The same cleared mask removes them.
        if(moisture>0.&&glass<1.5){
          vec2 q=uv*vec2(aspect,1.)*52.;
          vec2 id=floor(q);
          vec2 pin=fract(q)-vec2(.19+.62*hash(id+33.),.19+.62*hash(id+63.));
          float seed=hash(id+152.);
          float amount=smoothstep(.52,.95,seed)*moisture*density*(1.-trace)*(1.-reading*.77);
          float beadRadius=length(pin)/(.83+.19*seed+.12*saturated);
          float edge=1.-smoothstep(.025,.167,beadRadius);
          float sparkle=1.-smoothstep(.01,.092,length(pin+vec2(.031,.046)));
          color=color*(1.-edge*amount*.72)+waterLight*(sparkle*.40+edge*.017)*amount;
        }
        color+=lamp*light*(trace*.083+max(0.,ridge)*.096);
        // The finger pushes a tiny wet rim to the edge of the clear path.
        // A shadow on the opposite lip keeps the stroke transparent.
        float rim=density*(1.-trace*.79)*(.58+.42*grain);
        color+=mix(vec3(.56,.74,.91),waterLight,.39)*max(0.,ridge)*rim*.23;
        color*=1.-.22*rim*max(0.,-ridge);
        // Water displaced by a fingertip forms a narrow meniscus below
        // each real stroke. A moving pen warms it; remaining beads catch
        // the exterior through a colder film after the hand moves on.
        float lowerLip=max(0.,ink(uv+vec2(0.,.0046))-m);
        float retained=smoothstep(.46,.83,grain+.13*filmPatch);
        float edgeWater=lowerLip*density*moisture*(1.-trace);
        float wetLight=.031+.09*crest+.14*light;
        color+=mix(waterLight,lamp,light)*edgeWater*(.17+retained)*wetLight;
        color*=1.-lowerLip*trace*.15;
        // Cold light follows the window bevel. A warmer cabin reflection falls away across the pane.
        float cabin=exp(-squared((uv.x*.11+uv.y-.98)*68.))*(1.-smoothstep(.20,.86,uv.x));
        float streak=exp(-squared((uv.y-.43+uv.x*.18)*9.));
        float leftRim=exp(-uv.x*41.)*smoothstep(.08,.61,uv.y);
        color+=vec3(.070,.045,.025)*cabin+spread*streak*.041+waterLight*leftRim*.083;
        float edgeShade=smoothstep(.0,.064,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
        color*=.71+.29*edgeShade;
        float opacity=1.;
        if(windowOnly>.5){
          float overlayMist=density*(1.-trace*.97);
          opacity=clamp(overlayMist*(.72+.13*saturated)+waterFilmDepth*.23+abs(ridge)*.15+light*trace*.18+frostVeil*(1.-trace)+cabin*.08
            +snowOnGlass*.7+dewLight*.61+dewBody*.36,0.,.88);
          color+=fogTint*(.72+hazePattern*.36)+waterLight*glint*.48+lamp*light*.10;
        }
        gl_FragColor=vec4(max(color*exposure,0.),opacity);
        #include <colorspace_fragment>
      }`}));
    G.world.add(G.fogMesh);
    // The full glass shader is expensive on a cold driver. Link it while
    // the blurred plates and font are prepared, keeping the compositor free
    // to move the previous frame. Without KHR, keep the native draw path.
    if(initial&&G.renderer.extensions?.has('KHR_parallel_shader_compile')){
      G.fogPreparing=true;
      G.renderer.compileAsync(G.world,G.camera).catch(e=>{
        if(!G.disposed)G.fogCompileError=e.message;
      }).finally(()=>{
        if(!G.disposed){G.fogPreparing=false;requestVisualPreview();}
      });
      background(G,initial);
    }
  }
  function background(G,p) {
    if(p.location==='ambient'){G.fogLocation='ambient';G.fogSource=null;return;}
    const chosen=p.location==='custom'?customBackground():null;
    const source=chosen?.naturalWidth?chosen:p.location==='coast'||p.location==='village'?plates:urban;
    const city=p.location==='city',aquarium=p.location==='aquarium',procedural=city||aquarium;
    // Preserve the last usable plate on decode failure. A clean boot can
    // always paint the procedural city, even with a missing imported image.
    if(!procedural&&!source?.naturalWidth){
      if(!G.fogLocation&&source?.complete)background(G,{...p,location:'city'});
      return;
    }
    const key=procedural?p.location:p.location+'|'+source.naturalWidth+'|'+backgroundRevision;
    if(G.fogLocation===key&&(procedural||G.fogSource===source))return;
    G.fogLocation=key;G.fogSource=procedural?null:source;
    const target=G.fogPlate,ctx=target.getContext('2d');
    // Even through a wiped letter, focus stays on the glass rather than the far street.
    if(city)cityPlate(target);
    else if(aquarium)aquariumPlate(target);
    else {
      const index=['city','coast','village'].indexOf(p.location);
      const sw=source===plates?source.naturalWidth/3:source.naturalWidth,sh=source.naturalHeight,sx=source===plates?index*sw:0;
      const scale=Math.max(target.width/sw,target.height/sh);
      ctx.clearRect(0,0,target.width,target.height);
      ctx.filter='blur(2px)';
      ctx.drawImage(source,sx,0,sw,sh,(target.width-sw*scale)/2,(target.height-sh*scale)/2,sw*scale,sh*scale);
      ctx.filter='none';
    }
    for(const [c,blur]of [[G.fogBlur,city?5:13],[G.fogGlow,city?11:18]]){
      const g=c.getContext('2d');
      g.clearRect(0,0,c.width,c.height);
      g.filter='blur('+blur+'px)';
      if(city){
        // Keep the same projection in sharp, frosted and glow samples.
        // Pad the skyline with its neighbours to hide the wrap seam.
        const pad=blur*3,strip=canvas(c.width+pad*2,c.height+pad*2),brush=strip.getContext('2d');
        for(let tile=-1;tile<=1;tile++)brush.drawImage(target,pad+tile*c.width,pad,c.width,c.height);
        brush.drawImage(strip,0,pad,strip.width,1,0,0,strip.width,pad);
        brush.drawImage(strip,0,pad+c.height-1,strip.width,1,0,pad+c.height,strip.width,pad);
        g.drawImage(strip,-pad,-pad);
      }else g.drawImage(target,-24,-24,c.width+48,c.height+48);
      g.filter='none';
    }
    G.fogTextures.forEach(texture=>{
      texture.wrapS=city?G.T.RepeatWrapping:G.T.ClampToEdgeWrapping;
      texture.needsUpdate=true;
    });
  }
  function plan(line,track,index,p){
    if(!line?.text)return null;
    const key=track+'|'+index+'|'+line.text+'|'+NarrativeHandwriting.revision();
    const composition=p.fogComposition;
    const cacheKey=[key,composition,p.fogFont,p.fogFontFamily].join('|');
    if(!plans.has(cacheKey)){
      const span=Array.from(line.text).reduce((sum,ch)=>sum+(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch)?1:ch.trim()?.56:.32),0);
      const uniform=composition==='uniform';
      const scale=uniform?1:1.42-NarrativeCore.clamp((span-4)/20)*.62;
      const slot=uniform?index%2:index%4;
      const layout=ListeningEngine.joinsLetters(line.text)?joinedLayout(line,p,scale,slot):NarrativeHandwriting.layout(line.text,W,H,NarrativePen.seedOf(key),{
        scale,slot,font:p.fogFont,fontFamily:p.fogFontFamily,finger:true,emphasize:!uniform,vertical:composition==='vertical',
        mixed:composition==='mixed'||composition==='varied'&&index%3===1
      });
      if(layout.strokes.length){
        const bounds={left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity};
        for(const stroke of layout.strokes){
          const margin=stroke.width*.75+2;
          for(const [x,y] of stroke.points){
            bounds.left=Math.min(bounds.left,x-margin);
            bounds.right=Math.max(bounds.right,x+margin);
            bounds.top=Math.min(bounds.top,y-margin);
            bounds.bottom=Math.max(bounds.bottom,y+margin);
          }
        }
        layout.bounds=bounds;
        // One reservoir per glyph. Follow its actual lowest contact,
        // not the bounding box of a replacement typeset character.
        const pools=new Map();
        for(let i=0;i<layout.strokes.length;i++){
          const stroke=layout.strokes[i],glyph=stroke.glyph;
          const pool=pools.get(glyph)||{y:-Infinity};
          pool.last=i;
          for(const [x,y] of stroke.points)if(y+stroke.width*.46>pool.y){
            pool.x=x;pool.y=y+stroke.width*.46;
          }
          pools.set(glyph,pool);
        }
        for(const point of pools.values())layout.strokes[point.last].pool=point;
      }
      plans.set(cacheKey,layout);
      if(plans.size>24)plans.delete(plans.keys().next().value);
    }
    return plans.get(cacheKey);
  }
  // Keep joining scripts shaped by the font and clear the glass across each intact row.
  function joinedLayout(line,p,scale,slot){
    const ctx=(joinedLayout.ctx??=canvas(1,1).getContext('2d'));
    const family=p.fogFontFamily||'"Segoe UI",Tahoma,sans-serif';
    const size=Math.min(104,Math.max(28,64*scale)),font='400 '+size+'px '+family;
    ctx.font=font;
    const rows=NarrativeLEDLayout.rows(ctx,line.text,W*.76);
    const leading=Math.min(size*1.18,H*.64/Math.max(1,rows.length));
    let offset=0;
    const shaped=rows.map((text,index)=>{
      const at=Math.max(offset,line.text.indexOf(text,offset)),width=ctx.measureText(text).width;
      offset=at+text.length;
      return {text,at,end:offset,width,x:(W-width)*.5,y:H*.45+(index-(rows.length-1)*.5)*leading,rtl:ListeningEngine.textDirection(text)==='rtl'};
    });
    const width=Math.max(1,...shaped.map(row=>row.width));
    return {joined:shaped,font,size,slot,rows:shaped.length,strokes:[],glyphs:[],fontFamily:family,
      bounds:{left:(W-width)*.5,top:shaped[0]?.y-size||0,right:(W+width)*.5,bottom:(shaped.at(-1)?.y||0)+size*.4}};
  }
  // The outgoing trace uses the same breath interval as its live stroke.
  function penTimeAt(time,duration,mode){
    return mode==='breathe'?time-Math.min(.38,duration*.22):time;
  }
  function penFrame(layout,line,time,duration,pace,mode){
    if(!layout.joined)return NarrativePen.reveal(layout,line,time,duration,pace,mode);
    const sweep=ListeningEngine.sweepPlan(line,{t:line.t+duration});
    const rows=layout.joined.map(row=>{
      const first=sweep.ranges.find(range=>range.end>row.at);
      const last=sweep.ranges.findLast(range=>range.at<row.end);
      const start=first?ListeningEngine.sweepTimeAt(first,row.at):line.t;
      const end=last?ListeningEngine.sweepTimeAt(last,row.end,true):line.t+duration;
      const progress=mode==='appear'?1:NarrativeCore.clamp((time-start)/Math.max(.025,end-start));
      return {...row,progress,end};
    });
    const active=rows.find(row=>row.progress>0&&row.progress<1)||rows.findLast(row=>row.progress>0);
    const tip=active?[active.x+active.width*(active.rtl?1-active.progress:active.progress),active.y-layout.size*.31]:null;
    return {rows,tip,segments:[],complete:0,alpha:rows.every(row=>row.progress>=1)?1:.99,progress:active?.progress||0,
      age:Math.max(0,time-(rows.at(-1)?.end??line.t)),timed:sweep.timed};
  }
  // Scale finished paths about the centre of the phrase. Dragging the size
  // slider cannot change a line break, stroke duration, or the active stroke.
  function place(layout,area,aspect,size){
    const {left,top,right,bottom}=layout.bounds;
    const ratio=aspect/(W/H);
    const width=Math.max(1,right-left),height=Math.max(1,bottom-top);
    const sy=Math.min(size,(area.right-area.left)*W/width*ratio,(area.bottom-area.top)*H/height);
    const sx=sy/ratio;
    const x=NarrativeCore.clamp((left+right-width*sx)*.5,area.left*W,area.right*W-width*sx);
    const y=NarrativeCore.clamp((top+bottom-height*sy)*.5,area.top*H,area.bottom*H-height*sy);
    return {sx,sy,tx:x-left*sx,ty:y-top*sy,bounds:{left:x,top:y,right:x+width*sx,bottom:y+height*sy}};
  }
  function newTracePose(layout,area,aspect,size,previous){
    const pose=place(layout,area,aspect,size);
    if(!previous)return pose;
    const available={left:area.left*W,right:area.right*W,top:area.top*H,bottom:area.bottom*H};
    const {x,y}=NarrativeCore.spaceBesideTrace(pose.bounds,previous.bounds,available);
    const {left,top,right,bottom}=pose.bounds;
    return {...pose,tx:pose.tx+x,ty:pose.ty+y,bounds:{left:left+x,top:top+y,right:right+x,bottom:bottom+y}};
  }
  function paintTrace(ctx,frame,pose,layout){
    ctx.save();
    ctx.transform(pose.sx,0,0,pose.sy,pose.tx,pose.ty);
    if(!frame.rows)NarrativeHandwriting.paint(ctx,frame,1,true,layout);
    else {
      ctx.fillStyle='#fff';
      ctx.font=layout.font;
      ctx.textAlign='left';
      ctx.textBaseline='alphabetic';
      for(const row of frame.rows){
        if(!row.progress)continue;
        const visible=row.width*row.progress;
        ctx.save();
        ctx.beginPath();
        ctx.rect(row.x+(row.rtl?row.width-visible:0)-1,row.y-layout.size-4,visible+2,layout.size*1.45+8);
        ctx.clip();
        ctx.direction=row.rtl?'rtl':'ltr';
        ctx.fillText(row.text,row.x,row.y);
        ctx.restore();
      }
    }
    ctx.restore();
  }
  function update(G,p,t,s,wipes,dt,area) {
    background(G,p);
    const u=G.fogUniforms;u.time.value=s.reduced?0:t;u.fog.value=p.fog;u.beam.value=p.headlight;
    u.spot.value=p.fogSpot/100;u.lamp.value.set(p.color||'#ffcb92').lerp(G.fogWarm??=new G.T.Color('#ffcb92'),.24);
    u.glass.value=p.fogGlass==='dew'?1:p.fogGlass==='snow'?2:0;
    u.moisture.value=NarrativeCore.weatherCoverage(p.weather);
    const flow=s.flow;
    u.drive.value=p.location==='city'?Math.sin((u.time.value+flow.road*.74)*.106)*.061:0;
    u.cityTraffic.value=Number(p.location==='city');
    u.aquarium.value=Number(p.location==='aquarium');
    u.windowOnly.value=Number(p.location==='ambient');
    u.defocus.value=p.spatialDepth||0;
    const drift=s.reduced?0:u.defocus.value;
    u.viewOffset.value.set(-state.parallaxX*drift*.037,state.parallaxY*drift*.024);
    u.exposure.value=p.exposure;
    u.ambientGlow.value=p.sceneGlow;
    u.crest.value=s.lift;
    u.groove.value.set(s.groove?.low||0,s.groove?.mid||0,s.groove?.high||0);
    const r=s.story||{};
    u.journey.value.set(r.travel||0,r.encore||0,r.lead||0,r.wake||0);
    u.musicLamp.value=flow.road;
    u.chapterGlow.value=flow.mist;
    u.fineWeather.value=Number((G.effectsQuality??state.qualityLevel)>0);
    if(!s.betweenLyrics&&s.trackTitle&&!s.next&&Number.isFinite(s.mediaDuration)&&s.mediaDuration>2&&s.time>=s.mediaDuration-.65&&s.time-(s.line?.t||0)>1){
      const title=[s.trackTitle,s.trackArtist].filter(Boolean).join(' · ');
      const start=s.mediaDuration-.65;
      s={...s,key:s.key+'|end',index:s.index+1,line:{text:title,t:start},previous:null,next:null,duration:.65};
    }
    const elapsed=s.time-(s.line?.t||0);
    if(p.fogFontFamily?!p.fontVersion:NarrativeHandwriting.status()==='loading'||!NarrativeHandwriting.fontReady(p.fogFont))return;
    const composition=[p.fogComposition,p.fogFont,p.fogFontFamily].join('|');
    const size=p.fogSize/100,aspect=u.aspect.value,areaKey=[area.left,area.top,area.right,area.bottom,aspect,size].join('|');
    const delta=s.time-G.fogMediaTime;
    const jumped=s.seeking||s.track!==G.fogTrack||G.fogRevision!==s.revision||!Number.isFinite(delta)||delta<0||delta>.52;
    const filmKey=[areaKey,composition,p.fogWriting,p.fogGlass].join('|');
    const dripping=!s.reduced&&p.weather>0&&p.fog>.06&&p.fogWriting!=='appear';
    if(jumped||!dripping||G.filmKey!==filmKey){
      G.fogRunoff=[];
    }else if(G.fogCue!==s.index){
      // Preserve only the water, not an old text image. A droplet that
      // has left the letter should finish falling while the next line
      // is written. A seek and a resized pane both start a fresh film.
      G.fogRunoff=G.fogLiveRuns.concat(G.fogRunoff).filter(mark=>s.time-mark.born<4.25).slice(0,36);
    }
    G.filmKey=filmKey;
    if(jumped){
      G.patchStart=null;
      G.fogPlacement=null;
      G.fogPreviousPlacement=null;
    }else if(G.fogCue!==s.index){
      u.formerBounds.value.copy(u.readingBounds.value);
      u.formerHold.value=u.readingHold.value;
      G.patchStart=s.time;
      G.fogPreviousPlacement=G.fogCue+1===s.index&&G.traceCondensation<.98?G.fogPlacement:null;
      G.fogPlacement=null;
    }
    G.fogCue=s.index;
    G.fogTrack=s.track;
    G.fogRevision=s.revision;
    G.fogMediaTime=s.time;
    const instant=s.reduced||s.duration<.10;
    const condensation=NarrativeCore.traceCondensation(s.section,s.time,s.tail?.words?.at(-1)?.endTime,p.fogMemory,s.reduced);
    G.traceCondensation=condensation;
    u.readingHold.value=1-condensation;
    u.readingMix.value=instant||G.patchStart==null?1:NarrativeCore.smooth((s.time-G.patchStart)/Math.min(.57,s.duration*.56));
    const refog=p.fogMemory,previous=G.fogPreviousPlacement;
    const old=previous&&!instant&&s.duration>=.18&&s.line&&elapsed>=0&&elapsed<refog?plan(s.previous,s.track,s.index-1,p):null;
    const oldPose=old?.bounds&&(previous.layout===old&&previous.areaKey===areaKey?previous.pose:place(old,area,aspect,size));
    const current=plan(s.line,s.track,s.index,p);
    if(!current?.bounds)G.fogPlacement=null;
    else if(G.fogPlacement?.layout!==current||G.fogPlacement?.areaKey!==areaKey){
      const pose=newTracePose(current,area,aspect,size,p.fogComposition==='varied'?oldPose:null);
      G.fogPlacement={layout:current,areaKey,pose};
    }
    const currentPose=G.fogPlacement?.pose;
    const bounds=currentPose?.bounds;
    if(bounds)u.readingBounds.value.set((bounds.left+bounds.right)/(2*W),1-(bounds.top+bounds.bottom)/(2*H),
      (bounds.right-bounds.left)/(2*W),(bounds.bottom-bounds.top)/(2*H));
    else u.readingBounds.value.set(0,0,0,0);
    const preload=s.next&&s.track+'|'+s.index+'|'+NarrativeHandwriting.revision()+'|'+composition;
    if(preload&&G.fogPreload!==preload){
      G.fogPreload=preload;
      requestIdleCallback(()=>{if(!G.disposed&&G.fogPreload===preload)plan(s.next,s.track,s.index+1,p);},{timeout:1200});
    }
    const mode=p.fogWriting||'write';
    const penTime=instant?(s.line?.t||0)+s.duration:penTimeAt(s.time,s.duration,mode);
    const frame=currentPose?penFrame(current,s.line,penTime,s.duration,p.pace,instant?'appear':mode):null;
    const tip=frame?.tip;
    if(tip){
      const x=(tip[0]*currentPose.sx+currentPose.tx)/W,y=(tip[1]*currentPose.sy+currentPose.ty)/H;
      // Start at the new line's first contact, even after a silent lead-in.
      const settle=s.reduced||s.paused||!G.fogPlacement.hasTip?1:1-Math.exp(-dt/.043);
      u.tip.value.lerp(G.fogTip.set(x,1-y),settle);
      G.fogPlacement.hasTip=true;
    }
    const penLift=frame?.rows?frame.rows.every(row=>row.progress>=1):frame?.segments.every(segment=>segment.progress>=1);
    const tail=penLift?1-NarrativeCore.smooth(frame.age/.85):1;
    u.written.value=tip?tail*Math.min(1,frame.progress*10+.12)*(1-condensation):0;
    const marks=[];
    if(frame&&dripping){
      for(let i=frame.segments.length-1;i>=0&&marks.length<48;i--){
        const {stroke,progress,endTime}=frame.segments[i],age=penTime-endTime;
        const seed=NarrativeCore.hash(i*4.47+s.index);
        if(progress<1||age<0||age>=4.25)continue;
        if(stroke.pool){
          marks.push({x:(stroke.pool.x*currentPose.sx+currentPose.tx)/W,
            y:(stroke.pool.y*currentPose.sy+currentPose.ty)/H,born:s.time-age,age,seed,pool:true});
          continue;
        }
        if(seed<(p.fogGlass==='snow'?.67:.79))continue;
        const [x,y]=stroke.points.at(-1);
        marks.push({x:(x*currentPose.sx+currentPose.tx)/W,y:((y+stroke.width*.23)*currentPose.sy+currentPose.ty)/H,born:s.time-age,age,seed});
      }
    }
    G.fogLiveRuns=marks.slice();
    for(const mark of G.fogRunoff){
      mark.age=s.time-mark.born;
      if(mark.age<4.25)marks.push(mark);
    }
    // Water collects along the lower edge of a hand-cleared path.
    let wipeRuns=0;
    if(!s.reduced&&p.weather>0&&p.fog>.06){
      for(let i=wipes.length-1;i>=0&&wipeRuns<6;i--){
        const wipe=wipes[i],age=t-wipe.t;
        if(age>=4.25)break;
        if(!wipe.mark&&!wipe.lift)continue;
        marks.push({x:wipe.x,y:wipe.y+wipe.radius/area.height,t:wipe.t,seed:NarrativeCore.hash(wipe.x*113+wipe.y*47)});
        wipeRuns++;
      }
    }
    const waterTime=p.weather>0&&!s.reduced?Math.floor(t*(p.fogGlass==='rain'?30:24)):0;
    const rain=u.moisture.value*p.weatherDensity;
    const wetStamp=waterTime+'|'+p.fogGlass+'|'+rain+'|'+s.reduced+'|'+(marks.length?s.key+'|'+areaKey+'|'+Math.floor(penTime*30)+'|'+Math.round(s.lift*32)+'|'+wipeRuns+'|'+(wipeRuns?Math.floor(t*30):0):'');
    const lastWetWipe=wipeRuns?wipes.at(-1):null;
    if(wetStamp!==G.wetStamp||lastWetWipe!==G.lastWetWipe){
      G.wetStamp=wetStamp;
      G.lastWetWipe=lastWetWipe;
      paintWater(G,s.reduced?0:t,rain,marks,p.fogGlass,s.reduced,s.lift);
      G.waterState.wipeRuns=wipeRuns;
      G.wetUploads=(G.wetUploads||0)+1;
    }
    u.breath.value=mode==='breathe'&&!s.reduced?Math.exp(-Math.pow((elapsed-.25)*3,2.)):0;
    if(currentPose&&u.breath.value>.005){
      const bounds=currentPose.bounds;
      u.breathCenter.value.set((bounds.left+bounds.right)/(2*W),1-(bounds.top+bounds.bottom)/(2*H));
    }
    const a=oldPose?.bounds,b=currentPose?.bounds;
    const overlap=a&&b&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    // Begin at the outgoing stroke's actual strength. Jumping directly
    // to a faint afterimage flashes a whole line at every cue boundary.
    const life=overlap?Math.min(.38,refog,s.duration*.4):refog;
    const settle=oldPose?NarrativeCore.smooth(elapsed/Math.min(.35,life)):1;
    const hold=u.formerHold.value*(255-(overlap?164:133)*settle);
    const oldOpacity=oldPose?Math.round(hold*(1-NarrativeCore.smooth(elapsed/life))):0;
    const moving=frame&&(frame.complete<frame.segments.length||frame.alpha<.999);
    const stamp=[s.key,NarrativeHandwriting.revision(),composition,areaKey,currentPose?.tx,currentPose?.ty,moving&&condensation<1?s.time:'settled',oldOpacity,condensation,p.pace,mode,s.reduced,wipes.length,wipes.length?Math.floor(t*30):0].join('|');
    if(G.fogStamp===stamp&&G.lastWipe===wipes.at(-1))return;
    G.fogStamp=stamp;G.lastWipe=wipes.at(-1);
    const ctx=G.fogMask.getContext('2d');ctx.clearRect(0,0,W,H);
    if(oldOpacity){
      const style=[mode,p.pace,s.revision,s.previous.t,s.line.t,areaKey,oldPose.tx,oldPose.ty].join('|');
      if(G.previousTracePlan!==old||G.previousTraceStyle!==style){
        G.previousTrace??=canvas(W,H);
        const previous=G.previousTrace.getContext('2d');
        previous.clearRect(0,0,W,H);
        G.previousTracePlan=old;
        G.previousTraceStyle=style;
        const duration=Math.max(.001,s.line.t-s.previous.t);
        const oldMode=duration<.10?'appear':mode;
        const oldFrame=penFrame(old,s.previous,penTimeAt(s.line.t,duration,oldMode),duration,p.pace,oldMode);
        paintTrace(previous,oldFrame,oldPose,old);
      }
      ctx.globalAlpha=oldOpacity/255;
      ctx.drawImage(G.previousTrace,0,0);
      ctx.globalAlpha=1;
    }
    if(frame&&condensation<1)paintTrace(ctx,frame,currentPose,current);
    if(condensation>0){
      ctx.globalCompositeOperation='destination-out';
      ctx.fillStyle='rgba(0,0,0,'+condensation+')';
      ctx.fillRect(0,0,W,H);
      ctx.globalCompositeOperation='source-over';
    }
    NarrativePen.paintWipes(ctx,wipes,t,W,H,area.width,area.height);
    ctx.globalAlpha=1;ctx.filter='none';
    G.fogMaskTexture.needsUpdate=true;
    G.fogMaskUploads=(G.fogMaskUploads||0)+1;
    G.handwriting={progress:frame?.progress||0,segments:current?.strokes.length||0,ordered:current?.glyphs.filter(g=>g.source==='ordered').length||0,authored:current?.glyphs.filter(g=>g.source==='hand').length||0,estimated:current?.glyphs.filter(g=>g.source==='estimated').length||0,data:NarrativeHandwriting.status(),uploads:G.fogMaskUploads,timed:frame?.timed||false,spot:u.spot.value,font:p.fogFont,fontFamily:p.fogFontFamily,layout:currentPose&&current?.bounds?{slot:current.slot,rows:current.rows,size:current.size*currentPose.sy,vertical:current.vertical,mixed:current.mixed,emphasis:current.emphasis,bounds:currentPose.bounds}:null,previous:oldOpacity?{opacity:oldOpacity/255,bounds:oldPose.bounds}:null};
  }
  function mountWritingPreview(banner,prefs,sceneTypeface) {
    // Use the same layout, pressure curves, and writer as the live glass.
    // This private rehearsal clock never seeks the track or edits its lyrics.
    const line={text:'雾里见你',t:0},duration=4.6;
    const panel=banner.closest('#effectPanel'),copy=banner.querySelector('div');
    const button=document.createElement('button');
    button.type='button';
    button.className='fog-try';
    button.title='按当前玻璃字形试写「雾里见你」，保留播放进度';
    button.setAttribute('aria-label','试写「雾里见你」');
    button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5v6h6M3.4 10A9 9 0 1 1 5 18"/></svg>试写';
    const sample=document.createElement('canvas');
    sample.setAttribute('role','img');
    sample.setAttribute('aria-label','雾里见你 · 字迹预览');
    sample.width=sample.height=1;
    copy.append(button);
    banner.classList.add('fog-sample');
    banner.append(sample);
    const ctx=sample.getContext('2d'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
    const contrast=matchMedia('(forced-colors: active)');
    const p={...prefs};
    let visible=false,disposed=false,layout=null,started=null,frame=null,painted=-Infinity,seq=0;
    function showing(){
      return !disposed&&visible&&panel?.classList.contains('open')&&!document.hidden&&sample.isConnected;
    }
    function stop(){
      frame?.();frame=null;started=null;
      button.removeAttribute('aria-busy');
    }
    function paint(time){
      const {width:w,height:h}=sample,{left,top,right,bottom}=layout.bounds;
      const width=right-left,height=bottom-top,mode=p.fogWriting;
      const scale=Math.min(w*.89/Math.max(1,width),h*.83/Math.max(1,height),h*(.0047*p.fogSize/100));
      const pose={sx:scale,sy:scale,tx:(w-(right+left)*scale)/2,ty:(h-(bottom+top)*scale)/2};
      const pen=penFrame(layout,line,time-(mode==='breathe'?.38:0),duration,p.pace,mode);
      ctx.clearRect(0,0,w,h);
      paintTrace(ctx,pen,pose,layout);
      ctx.save();
      ctx.globalCompositeOperation='source-in';
      const ink=ctx.createLinearGradient(0,0,w,h);
      ink.addColorStop(0,'#1a2c3e');ink.addColorStop(.55,'#152537');ink.addColorStop(1,'#314356');
      ctx.fillStyle=contrast.matches?'CanvasText':ink;ctx.fillRect(0,0,w,h);
      if(pen.tip&&pen.progress<1&&mode!=='appear'&&!contrast.matches){
        const x=pose.tx+scale*pen.tip[0],y=pose.ty+scale*pen.tip[1];
        const light=ctx.createRadialGradient(x,y,0,x,y,h*.15);
        light.addColorStop(0,'#ffdfa5');light.addColorStop(.46,'#b98b577d');light.addColorStop(1,'#c57e3900');
        ctx.globalCompositeOperation='source-atop';
        ctx.fillStyle=light;ctx.fillRect(0,0,w,h);
      }
      ctx.restore();
      return pen.progress===1;
    }
    function tick(now){
      frame=null;
      if(!showing()||!layout){stop();return;}
      const time=started===null||!motionAllowed()?duration:Math.max(0,(now-started)/1000);
      if(time>=duration||now-painted>=1000/60-.4){
        painted=now;
        if(paint(time)||time>=duration){stop();return;}
      }
      frame=UiMotion.requestFrame(tick);
    }
    function fit(){
      const ratio=Math.min(devicePixelRatio||1,2);
      const w=Math.round(sample.clientWidth*ratio),h=Math.round(sample.clientHeight*ratio);
      if(!w||!h)return false;
      if(sample.width!==w||sample.height!==h){sample.width=w;sample.height=h;}
      return true;
    }
    function request(replay=false){
      stop();
      button.hidden=!motionAllowed();
      if(!layout||!showing()||!fit())return;
      if(replay&&!button.hidden){
        started=performance.now();button.setAttribute('aria-busy','true');
      }
      painted=-Infinity;
      tick(performance.now());
    }
    async function prepare(){
      const ticket=++seq;
      stop();
      if(!showing())return;
      button.hidden=!motionAllowed();
      const family=sceneTypeface(p.fogFont,line.text);
      p.fogFontFamily=family;
      if(family)await document.fonts.load('400 82px '+family,line.text).catch(()=>[]);
      else if(p.fogFont==='finger')await NarrativeHandwriting.load();
      else if(!NarrativeHandwriting.fontReady(p.fogFont))await document.fonts.ready;
      if(ticket!==seq||!showing())return;
      layout=plan(line,'glass-sample',0,p);
      request();
    }
    const resize=new ResizeObserver(()=>{
      if(!showing())return;
      if(started===null)request();
      else fit();
    });
    const visibility=new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      prepare();
    });
    const changed=new MutationObserver(prepare);
    if(panel)changed.observe(panel,{attributes:true,attributeFilter:['aria-hidden']});
    resize.observe(sample);
    visibility.observe(sample);
    document.addEventListener('visibilitychange',prepare);
    reduce.addEventListener('change',prepare);
    contrast.addEventListener('change',prepare);
    button.onclick=()=>request(true);
    return {
      update(key,value){p[key]=value;prepare();},
      dispose(){
        disposed=true;seq++;stop();
        visibility.disconnect();resize.disconnect();changed.disconnect();
        document.removeEventListener('visibilitychange',prepare);
        reduce.removeEventListener('change',prepare);
        contrast.removeEventListener('change',prepare);
        button.onclick=null;
      }
    };
  }
  window.NarrativeFogGlass={build,update,setBackground,mountWritingPreview,hasBackground:()=>!!customBackground()};
})();

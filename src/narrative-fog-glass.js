/* Original Ripple glass compositor: clear traces reveal the exterior, never ink. */
(() => {
  'use strict';
  const plans = new Map(), W = 896, H = 560;
  const backgroundKey='ripple-fog-exterior';
  let plates, urban, custom, backgroundRevision=0;
  const canvas = (w,h) => Object.assign(document.createElement('canvas'),{width:w,height:h});
  function cityPlate(target){
    const c=target.getContext('2d'),w=target.width,h=target.height;
    const sky=c.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#07101e');sky.addColorStop(.62,'#243d52');sky.addColorStop(1,'#08101b');
    c.fillStyle=sky;c.fillRect(0,0,w,h);
    const rnd=NarrativeCore.hash;
    for(let layer=0;layer<2;layer++){
      const columns=layer?14:24,step=w/columns;
      for(let i=0;i<columns;i++){
        const x=i*step+step*.045;
        const seed=i+layer*107,top=h*(.13+rnd(seed+9)*.32),width=step*.91;
        c.fillStyle=layer?'#111c2a':'#203447';c.fillRect(x,top,width,h*.68-top);
        for(let y=top+18;y<h*.61;y+=20)for(let xx=x+10;xx<x+width-6;xx+=14){
          const n=rnd(xx+y*7);
          if(n<.61)continue;
          c.fillStyle=n>.86?'rgba(127,189,213,.43)':'rgba(239,187,122,.34)';
          c.fillRect(xx,y,4,7);
        }
      }
    }
    for(let i=0;i<18;i++){
      const x=i*w/18+18,y=h*(.57+rnd(i+91)*.08);
      const color=i%3===0?'100,197,221':i%3===1?'255,180,100':'238,116,128';
      const radius=18+rnd(i+20)*34;
      const light=c.createRadialGradient(x,y,1,x,y,radius);
      light.addColorStop(0,'rgba('+color+',.95)');light.addColorStop(.18,'rgba('+color+',.7)');light.addColorStop(1,'rgba('+color+',0)');
      for(const offset of [-w,0,w]){
        c.save();c.translate(offset,0);
        c.fillStyle=light;c.fillRect(x-radius,y-radius,radius*2,radius*2);
        // Broken highlights widen towards the near edge of the wet road.
        for(let band=0;band<62;band++){
          const seed=i*71+band,depth=band/62;
          const spread=3+depth*24;
          const shift=(rnd(seed+32)-.5)*spread;
          c.fillStyle='rgba('+color+','+((1-depth)*(.14+.42*rnd(seed+17)))+')';
          c.fillRect(x+shift-spread*.5,h*(.68+depth*.32),spread*(.4+rnd(seed)),1+depth*3);
        }
        c.restore();
      }
    }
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

  function paintWater(G,t,rain,marks,glass,still){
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
      const age=t-mark.t,phase=NarrativeCore.clamp(age/2.8);
      const x=mark.x*w,y=mark.y*h,distance=phase**1.7*(9+mark.seed*28);
      const strength=(1-NarrativeCore.smooth((age-2.15)/2.1))*Math.min(1,age*8);
      const melt=snow?1.29:1;
      if(distance>2){trail(x,y,distance,mark.seed,1.15*melt,strength*.32,true);traceRuns++;}
      bead(trailX(x,mark.seed,distance),y+distance,(.83+mark.seed*.82)*melt,mark.seed,strength,phase,G.traceDrop);
    }
    ctx.globalAlpha=1;
    G.wetTexture.needsUpdate=true;
    G.waterState={beads:count,moving,trails,traceRuns,frost,fireflies};
  }

  function build(G) {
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
    if(!plates){plates=new Image();plates.src='assets/narrative/car-locations-original.png';urban=new Image();urban.src='assets/narrative/tokyo-street-real.jpg';}
    NarrativeHandwriting.load();
    G.fogLocation='';
    const u={plate:{value:clear},soft:{value:soft},glow:{value:glow},writing:{value:G.fogMaskTexture},
      water:{value:G.wetTexture},time:{value:0},fog:{value:.9},beam:{value:.7},spot:{value:.043},lamp:{value:new T.Color('#ffcb92')},
      exposure:{value:1},ambientGlow:{value:1},aspect:{value:1.6},glass:{value:0},moisture:{value:0},drive:{value:0},aquarium:{value:0},windowOnly:{value:0},
      defocus:{value:0},cityTraffic:{value:0},viewOffset:{value:new T.Vector2()},
      readingBounds:{value:new T.Vector4()},readingHold:{value:1},musicLamp:{value:0},chapterGlow:{value:0},fineWeather:{value:1},
      tip:{value:new T.Vector2(.5,.5)},breathCenter:{value:new T.Vector2(.5,.5)},breath:{value:0},written:{value:0}};
    G.fogUniforms=u;
    G.fogTip=new T.Vector2();
    G.fogMesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:'varying vec2 uvWindow;void main(){uvWindow=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`precision highp float;
      varying vec2 uvWindow;uniform sampler2D plate,soft,glow,writing,water;
      uniform float time,fog,beam,spot,aspect,breath,written,exposure,ambientGlow,glass,moisture,drive,aquarium,windowOnly,defocus,cityTraffic,readingHold,musicLamp,chapterGlow,fineWeather;uniform vec2 tip,breathCenter,viewOffset;uniform vec3 lamp;uniform vec4 readingBounds;
      float hash(vec2 p){vec3 q=fract(p.xyx*vec3(.1013,.1137,.0973));q+=dot(q,q.yzx+19.19);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),b.x),b.y);}
      float ink(vec2 p){vec4 c=texture2D(writing,p);return c.r*c.a;}
      float wet(vec2 p){vec4 drop=texture2D(water,p);return drop.a*drop.r;}
      float fallingSnow(vec2 uv,vec2 grid,float speed){
        vec2 q=uv*grid+vec2(time*speed*.24,time*speed);
        vec2 id=floor(q);
        vec2 flake=fract(q)-vec2(.18+.64*hash(id),.18+.64*hash(id+29.));
        return (1.-smoothstep(.025,.10,length(flake)))*step(.65,hash(id+73.));
      }
      vec3 seaLife(vec2 uv){
        float beamX=uv.x+(1.-uv.y)*.34;
        float rays=pow(.5+.5*sin(beamX*33.+sin(time*.52)*.8),5.);
        vec3 color=vec3(.10,.39,.42)*rays*pow(uv.y,2.3)*.38;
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
          thread*=exp(-pow(q.x*37.,2.))*smoothstep(-.10,-.015,q.y)*(1.-smoothstep(-.02,-.006,q.y));
          color+=mix(vec3(.18,.55,.64),vec3(.49,.26,.56),n)*(bell*.18+rim*.37+thread*.19);
        }
        return color;
      }
      void main(){
        vec2 uv=uvWindow;
        float m=ink(uv);
        float grain=hash(floor(uv*vec2(720.,450.)));
        float hazePattern=.6*noise(uv*vec2(11.,7.))+.4*noise(uv*vec2(33.,19.)+3.);
        // As a trace ages, mist gathers unevenly from its thin edges inward.
        float trace=smoothstep(.08+hazePattern*.13,.77,m);
        vec2 inkEdge=vec2(1.8/896.,-1.8/560.);
        float ridge=ink(uv+inkEdge)-ink(uv-inkEdge);
        vec4 drop=texture2D(water,uv);
        // Soften water glare around measured writing while leaving the drops in motion.
        vec2 fromWriting=abs(uv-readingBounds.xy)-readingBounds.zw;
        float reading=readingHold*step(.001,readingBounds.z)*(1.-smoothstep(0.,.035,max(fromWriting.x,fromWriting.y)));
        float waterClarity=1.-.38*reading;
        float clearDrop=(1.-trace*drop.b*.92)*waterClarity;
        float waterFilmDepth=drop.a*drop.r*clearDrop;
        float ice=glass>1.5?drop.a*(1.-drop.r)*drop.g:0.;
        float dewLight=glass>.5&&glass<1.5?drop.a*(1.-drop.r)*max(0.,drop.b-drop.g)*waterClarity:0.;
        float dewBody=glass>.5&&glass<1.5?drop.a*(1.-drop.r)*drop.g:0.;
        vec2 waterPx=vec2(1./640.,1./400.);
        vec2 slope=vec2(wet(uv+vec2(waterPx.x,0.))-wet(uv-vec2(waterPx.x,0.)),
                        wet(uv+vec2(0.,waterPx.y))-wet(uv-vec2(0.,waterPx.y)))*clearDrop;
        vec2 refract=slope*(.009+waterFilmDepth*.019);
        vec2 crop=min(vec2(aspect/1.6,1.6/aspect),1.);
        vec2 sway=vec2(sin(time*.11)*.009+(uv.y-.5)*sin(time*.46)*.005,cos(time*.18)*.004);
        vec2 distantUv=(uv-.5)*crop*vec2(mix(.95,1.,cityTraffic),.95)+.5+sway+viewOffset;
        distantUv.y=clamp(distantUv.y,.008,.992);
        distantUv.x=cityTraffic>.5?distantUv.x+drive:clamp(distantUv.x,.008,.992);
        vec3 exterior=vec3(0.),lens=vec3(0.),blurred=vec3(0.),spread=vec3(0.);
        if(windowOnly<.5){
          exterior=texture2D(plate,distantUv).rgb;
          lens=texture2D(plate,distantUv+refract).rgb;
          blurred=texture2D(soft,distantUv).rgb;
          spread=texture2D(glow,distantUv).rgb;
        }
        vec2 puff=(uv-breathCenter)*vec2(aspect,1.);
        float breathShape=exp(-dot(puff,puff)/(.025+.065*breath))*breath*(1.-trace*.95);
        float edgeFog=pow(abs(uv.x-.5)*2.,2.)*.32+pow(1.-uv.y,3.)*.25;
        float condensation=.31+hazePattern*.72+edgeFog;
        float density=1.-exp(-1.45*(fog*condensation+breathShape*.62));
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
        float bevel=uv.y+uv.x*.19-.81;
        vec2 cabinOffset=vec2(bevel*5.2,(uv.x-.19)*2.6);
        float cabinSoft=exp(-dot(cabinOffset,cabinOffset));
        float cabinEdge=exp(-abs(bevel-.092)*36.)*(1.-smoothstep(.12,.69,uv.x));
        float grazing=.46+.54*pow(clamp(length((uv-.5)*vec2(1.24,.93)),0.,1.),1.7);
        float cabinLight=(cabinSoft*.65+cabinEdge*.19)*grazing*(1.+.74*musicLamp+.95*chapterGlow);
        vec3 cabinBounce=vec3(.17,.075,.027)*cabinLight*(.30+.70*density)*(1.-windowOnly);
        mist+=cabinBounce*(.81+.19*hazePattern)*(.38+.62*ambientGlow);
        vec3 passingLight=vec3(0.);
        if(cityTraffic>.5){
          // Skylight scatters off the unbroken film above the street.
          float skyBounce=smoothstep(.18,.96,uv.y)*(.58+.42*smoothstep(.20,.90,uv.x));
          mist+=vec3(.014,.037,.067)*density*skyBounce*(.76+.24*hazePattern);
          // Two lamps on the near carriageway move faster than the skyline.
          // Condensation broadens their image; a cleared stroke reveals the cores.
          vec2 road=(uv-.5)*crop+.5+(sway+viewOffset)*1.6;
          float pass=fract(time*.087+.28);
          vec2 q=(road-vec2(mix(-.23,1.23,pass),.31-.055*pass))*vec2(1.6,1.);
          float spacing=.017+.017*pass;
          vec2 pair=vec2(abs(q.x)-spacing,q.y);
          float core=exp(-dot(pair,pair)*9400.);
          float bloom=exp(-dot(pair,pair)*770.);
          float reflection=exp(-abs(pair.x)*59.-abs(q.y+.066)*19.)*(1.-smoothstep(-.046,-.017,q.y));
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
          mist+=passingLight+headlights*reflection*.23*moisture;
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
        vec3 color=mix(mist,clearFilm,trace*(.72+.19*density));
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
        vec3 waterLight=mix(vec3(.43,.63,.83),lamp,clamp(light+cabinLight*.82,0.,1.));
        color+=(waterLight+passingLight*.8)*glint*(.078+light*.125+waterFilmDepth*.10);
        color*=1.-max(0.,-facing)*.22;
        color+=lamp*light*(trace*.083+max(0.,ridge)*.096);
        color+=mix(fogTint,spread,.28)*max(0.,ridge)*(.095+.13*density);
        color+=fogTint*max(0.,-ridge)*density*.045;
        // Cold light follows the window bevel. A warmer cabin reflection falls away across the pane.
        float cabin=exp(-pow((uv.x*.11+uv.y-.98)*68.,2.))*(1.-smoothstep(.20,.86,uv.x));
        float streak=exp(-pow((uv.y-.43+uv.x*.18)*9.,2.));
        float leftRim=exp(-uv.x*41.)*smoothstep(.08,.61,uv.y);
        color+=vec3(.070,.045,.025)*cabin+spread*streak*.041+waterLight*leftRim*.083;
        float edgeShade=smoothstep(.0,.064,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
        color*=.71+.29*edgeShade;
        float opacity=1.;
        if(windowOnly>.5){
          float veil=density*(1.-trace*.97);
          opacity=clamp(veil*.65+waterFilmDepth*.23+abs(ridge)*.15+light*trace*.18+frostVeil*(1.-trace)+cabin*.08
            +snowOnGlass*.7+dewLight*.61+dewBody*.36,0.,.88);
          color+=fogTint*(.72+hazePattern*.36)+waterLight*glint*.48+lamp*light*.10;
        }
        gl_FragColor=vec4(max(color*exposure,0.),opacity);
        #include <colorspace_fragment>
      }`}));
    G.world.add(G.fogMesh);
  }
  function background(G,p) {
    if(p.location==='ambient'){G.fogLocation='ambient';G.fogSource=null;return;}
    const chosen=p.location==='custom'?customBackground():null;
    const source=chosen?.naturalWidth?chosen:p.location==='coast'||p.location==='village'?plates:urban;
    const city=p.location==='city',aquarium=p.location==='aquarium',procedural=city||aquarium;
    if(!procedural&&!source?.naturalWidth)return;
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
    for(const [c,blur]of [[G.fogBlur,13],[G.fogGlow,18]]){
      const g=c.getContext('2d');
      g.clearRect(0,0,c.width,c.height);
      g.filter='blur('+blur+'px)';
      if(city){
        const strip=canvas(c.width*3,c.height+2*blur*3),brush=strip.getContext('2d');
        for(let tile=0;tile<3;tile++)brush.drawImage(target,tile*c.width,0,c.width,strip.height);
        g.drawImage(strip,-c.width,-blur*3);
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
    const cacheKey=[key,composition,p.fogFont,p.fogFontFamily,p.fogSize].join('|');
    if(!plans.has(cacheKey)){
      const span=Array.from(line.text).reduce((sum,ch)=>sum+(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch)?1:ch.trim()?.56:.32),0);
      const uniform=composition==='uniform';
      const scale=(uniform?1:1.42-NarrativeCore.clamp((span-4)/20)*.62)*p.fogSize/100;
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
  function place(layout,area,aspect){
    const {left,top,right,bottom}=layout.bounds;
    const ratio=aspect/(W/H);
    const width=Math.max(1,right-left),height=Math.max(1,bottom-top);
    const sy=Math.min(1,(area.right-area.left)*W/width*ratio,(area.bottom-area.top)*H/height);
    const sx=sy/ratio;
    const x=NarrativeCore.clamp((left+right-width*sx)*.5,area.left*W,area.right*W-width*sx);
    const y=NarrativeCore.clamp((top+bottom-height*sy)*.5,area.top*H,area.bottom*H-height*sy);
    return {sx,sy,tx:x-left*sx,ty:y-top*sy,bounds:{left:x,top:y,right:x+width*sx,bottom:y+height*sy}};
  }
  function newTracePose(layout,area,aspect,previous){
    const pose=place(layout,area,aspect);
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
    u.drive.value=p.location==='city'?(u.time.value*.025)%1:0;
    u.cityTraffic.value=Number(p.location==='city');
    u.aquarium.value=Number(p.location==='aquarium');
    u.windowOnly.value=Number(p.location==='ambient');
    u.defocus.value=p.spatialDepth||0;
    const drift=s.reduced?0:u.defocus.value;
    u.viewOffset.value.set(-state.parallaxX*drift*.037,state.parallaxY*drift*.024);
    u.exposure.value=p.exposure;
    u.ambientGlow.value=p.sceneGlow;
    u.musicLamp.value=s.musicLight||0;
    u.chapterGlow.value=(s.directorSpace||0)*p.musicLight;
    u.fineWeather.value=Number((G.effectsQuality??state.qualityLevel)>0);
    if(!s.betweenLyrics&&s.trackTitle&&!s.next&&Number.isFinite(s.mediaDuration)&&s.mediaDuration>2&&s.time>=s.mediaDuration-.65&&s.time-(s.line?.t||0)>1){
      const title=[s.trackTitle,s.trackArtist].filter(Boolean).join(' · ');
      const start=s.mediaDuration-.65;
      s={...s,key:s.key+'|end',index:s.index+1,line:{text:title,t:start},previous:null,next:null,duration:.65};
    }
    const elapsed=s.time-(s.line?.t||0);
    if(p.fogFontFamily?!p.fontVersion:NarrativeHandwriting.status()==='loading'||!NarrativeHandwriting.fontReady(p.fogFont))return;
    const composition=[p.fogComposition,p.fogFont,p.fogFontFamily,p.fogSize].join('|');
    const aspect=u.aspect.value,areaKey=[area.left,area.top,area.right,area.bottom,aspect].join('|');
    const delta=s.time-G.fogMediaTime;
    const jumped=s.seeking||s.track!==G.fogTrack||G.fogRevision!==s.revision||!Number.isFinite(delta)||delta<0||delta>.52;
    if(jumped){
      G.fogPlacement=null;
      G.fogPreviousPlacement=null;
    }else if(G.fogCue!==s.index){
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
    const refog=p.fogMemory,previous=G.fogPreviousPlacement;
    const old=previous&&!instant&&s.duration>=.18&&s.line&&elapsed>=0&&elapsed<refog?plan(s.previous,s.track,s.index-1,p):null;
    const oldPose=old?.bounds&&(previous.layout===old&&previous.areaKey===areaKey?previous.pose:place(old,area,aspect));
    const current=plan(s.line,s.track,s.index,p);
    if(!current?.bounds)G.fogPlacement=null;
    else if(G.fogPlacement?.layout!==current||G.fogPlacement?.areaKey!==areaKey){
      const pose=newTracePose(current,area,aspect,p.fogComposition==='varied'?oldPose:null);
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
    const penTime=instant?(s.line?.t||0)+s.duration:s.time-(mode==='breathe'?Math.min(.38,s.duration*.22):0);
    const frame=currentPose?penFrame(current,s.line,penTime,s.duration,p.pace,instant?'appear':mode):null;
    const tip=frame?.tip;
    if(tip){
      const x=(tip[0]*currentPose.sx+currentPose.tx)/W,y=(tip[1]*currentPose.sy+currentPose.ty)/H;
      const settle=s.reduced||s.paused||jumped?1:1-Math.exp(-dt/.043);
      u.tip.value.lerp(G.fogTip.set(x,1-y),settle);
    }
    const penLift=frame?.rows?frame.rows.every(row=>row.progress>=1):frame?.segments.every(segment=>segment.progress>=1);
    const tail=penLift?1-NarrativeCore.smooth(frame.age/.85):1;
    u.written.value=tip?tail*Math.min(1,frame.progress*10+.12)*(1-condensation):0;
    const marks=[];
    if(frame&&condensation<.85&&mode!=='appear'&&!s.reduced&&p.weather>0&&p.fog>.06){
      for(let i=frame.segments.length-1;i>=0&&marks.length<48;i--){
        const {stroke,progress,endTime}=frame.segments[i],age=penTime-endTime;
        const seed=NarrativeCore.hash(i*4.47+s.index);
        if(progress<1||age<0||age>=4.25||seed<(p.fogGlass==='snow'?.67:.79))continue;
        const [x,y]=stroke.points.at(-1);
        marks.push({x:(x*currentPose.sx+currentPose.tx)/W,y:((y+stroke.width*.23)*currentPose.sy+currentPose.ty)/H,t:t-age,seed});
      }
    }
    // Water collects along the lower edge of a hand-cleared path.
    let wipeRuns=0;
    if(!s.reduced&&p.weather>0&&p.fog>.06){
      for(let i=wipes.length-1;i>=0&&wipeRuns<6;i-=6){
        const wipe=wipes[i],age=t-wipe.t;
        if(age>=4.25)break;
        marks.push({x:wipe.x,y:wipe.y+.013,t:wipe.t,seed:NarrativeCore.hash(wipe.x*113+wipe.y*47)});
        wipeRuns++;
      }
    }
    const waterTime=p.weather>0&&!s.reduced?Math.floor(t*(p.fogGlass==='rain'?30:24)):0;
    const rain=u.moisture.value*p.weatherDensity;
    const wetStamp=waterTime+'|'+p.fogGlass+'|'+rain+'|'+s.reduced+'|'+(marks.length?s.key+'|'+areaKey+'|'+Math.floor(penTime*30)+'|'+wipeRuns+'|'+(wipeRuns?Math.floor(t*30):0):'');
    const lastWetWipe=wipeRuns?wipes.at(-1):null;
    if(wetStamp!==G.wetStamp||lastWetWipe!==G.lastWetWipe){
      G.wetStamp=wetStamp;
      G.lastWetWipe=lastWetWipe;
      paintWater(G,s.reduced?0:t,rain,marks,p.fogGlass,s.reduced);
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
    const oldOpacity=oldPose?Math.round((overlap?116:192)*(1-NarrativeCore.smooth(elapsed/(overlap?Math.min(.32,refog,s.duration*.35):refog)))):0;
    const moving=frame&&(frame.complete<frame.segments.length||frame.alpha<.999);
    const stamp=[s.key,NarrativeHandwriting.revision(),composition,areaKey,currentPose?.tx,currentPose?.ty,moving&&condensation<1?s.time:'settled',oldOpacity,condensation,p.pace,mode,s.reduced,wipes.length,wipes.length?Math.floor(t*30):0].join('|');
    if(G.fogStamp===stamp&&G.lastWipe===wipes.at(-1))return;
    G.fogStamp=stamp;G.lastWipe=wipes.at(-1);
    const ctx=G.fogMask.getContext('2d');ctx.clearRect(0,0,W,H);
    if(oldOpacity){
      const style=[mode,p.pace,s.line.t,s.reduced,areaKey,oldPose.tx,oldPose.ty].join('|');
      if(G.previousTracePlan!==old||G.previousTraceStyle!==style){
        G.previousTrace??=canvas(W,H);
        const previous=G.previousTrace.getContext('2d');
        previous.clearRect(0,0,W,H);
        G.previousTracePlan=old;
        G.previousTraceStyle=style;
        const end=s.line.t;
        const oldFrame=penFrame(old,s.previous,end-(mode==='breathe'&&!s.reduced?.38:0),Math.max(.2,end-s.previous.t),p.pace,s.reduced?'appear':mode);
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
    ctx.strokeStyle='#fff';ctx.lineCap='round';
    for(const wipe of wipes){
      ctx.globalAlpha=(1-NarrativeCore.smooth((t-wipe.t)/6))*.84;
      ctx.lineWidth=26;ctx.beginPath();ctx.moveTo(wipe.fromX*W,wipe.fromY*H);ctx.lineTo(wipe.x*W,wipe.y*H);ctx.stroke();
    }
    ctx.globalAlpha=1;ctx.filter='none';
    G.fogMaskTexture.needsUpdate=true;
    G.fogMaskUploads=(G.fogMaskUploads||0)+1;
    G.handwriting={progress:frame?.progress||0,segments:current?.strokes.length||0,ordered:current?.glyphs.filter(g=>g.source==='ordered').length||0,estimated:current?.glyphs.filter(g=>g.source==='estimated').length||0,data:NarrativeHandwriting.status(),uploads:G.fogMaskUploads,timed:frame?.timed||false,spot:u.spot.value,font:p.fogFont,fontFamily:p.fogFontFamily,layout:currentPose&&current?.bounds?{slot:current.slot,rows:current.rows,size:current.size*currentPose.sy,vertical:current.vertical,mixed:current.mixed,emphasis:current.emphasis,bounds:currentPose.bounds}:null,previous:oldOpacity?{opacity:oldOpacity/255,bounds:oldPose.bounds}:null};
  }
  window.NarrativeFogGlass={build,update,setBackground,hasBackground:()=>!!customBackground()};
})();

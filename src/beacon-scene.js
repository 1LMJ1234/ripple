(function(root){
  'use strict';
  const core=root.BeaconCore,{clamp,random,project}=core;
  const waves=new Float32Array(6*4),strokes=new Float32Array(6*3);
  const inputs={pace:.82,wind:.86,twilight:.52,beam:1,mist:.7,framing:1};
  const wakes=[];
  let gpu=null,poster=null,error=null,active=false,reduced=false,last=null,clock=0,mode='idle',tier=-1;
  let latest=null,lastInput=-Infinity,frameKey='',angle=0,center=.775;
  let fadeStart=null;
  const marine=[.19,.75,.94],surf=new Float32Array([...marine,0]),arc=new Float32Array(4);
  function passage(p,dt){
    const play=!reduced&&p.features?.playing;
    const cue=play&&p.features.passage,field=play&&p.field;
    const wet=field?.active?(.44+.56*field.intensity):0;
    const ease=active?1-Math.exp(-dt*1.9):1;
    // The field steers the reflection footprint. The motor and lamp stay
    // independent of playback. Wind and tide are integrated in NextScenes.
    arc[0]=play?p.material?.swell||0:0;
    arc[1]+=((wet?wet*field.width:0)-arc[1])*ease;
    arc[2]+=((wet?wet*field.depth:0)-arc[2])*ease;
    arc[3]+=((wet?field.yaw:0)-arc[3])*ease;
    const ink=p.swatch?.colors;
    const start=cue&&cue.direction<0?3:0;
    for(let k=0;k<3;k++){
      const base=marine[k],tint=ink?.[start+k]??base;
      surf[k]+=(base*.42+tint*.58-surf[k])*ease;
    }
    surf[3]=cue&&p.material?.energy?cue.lift*p.intensity:0;

  }
  function noisePixels(){
    const r=random(24548),data=new Uint8Array(256*256*4);
    for(let i=0;i<data.length;i++)data[i]=r()*256;
    // Two slope components of each wave share one height field.
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){
      const i=(y*256+x)*4;
      const height=(dx,dy)=>data[(((y+dy)&255)*256+((x+dx)&255))*4];
      data[i+1]=clamp(128+(height(1,0)-height(-1,0))*.65,0,255);
      data[i+2]=clamp(128+(height(0,1)-height(0,-1))*.65,0,255);
    }
    return data;
  }
  function pipeline(gl){
    const {landVertex,landFragment,backgroundVertex,backgroundFragment}=root.BeaconShaders;
    const cleanup=[],parallel=gl.getExtension('KHR_parallel_shader_compile'),start=performance.now();
    let ready=false,waitMs=null,pendingFrames=0;
    function resource(v,dispose){
      if(!v)throw Error('Could not allocate the light station pass');
      cleanup.push(()=>dispose.call(gl,v));
      return v;
    }
    function destroy(){
      if(!gl.isContextLost())for(const dispose of cleanup.reverse())dispose();
      cleanup.length=0;
    }
    function link(vs,fs,extra){
      const p=resource(gl.createProgram(),gl.deleteProgram);
      for(const [type,code]of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
        const shader=gl.createShader(type);
        try{
          gl.shaderSource(shader,code);gl.compileShader(shader);
          gl.attachShader(p,shader);
        }finally{gl.deleteShader(shader);}
      }
      gl.linkProgram(p);
      return {p,extra};
    }
    function resolve(program){
      const {p,extra}=program;
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p)||'Shader link failed');
      for(const key of ['uLens','uLand','uAir','uSea','uGrain',...extra])program[key]=gl.getUniformLocation(p,key);
    }
    try{
      const world=link(backgroundVertex,backgroundFragment,['uMirrorMap','uMoonRise','uWakes[0]','uStrokes[0]','uSurf','uArc','uWind','uCrest','uGroove']);
      const station=link(landVertex,landFragment,['uMirror','uWash']);
      // Both links must be in flight before querying either. Until both
      // complete the player's normal draw loop keeps the poster interactive.
      function complete(){
        if(ready)return true;
        if(parallel&&(!gl.getProgramParameter(world.p,parallel.COMPLETION_STATUS_KHR)
          ||!gl.getProgramParameter(station.p,parallel.COMPLETION_STATUS_KHR))){
          pendingFrames++;return false;
        }
        resolve(world);resolve(station);
        ready=true;waitMs=Math.round(performance.now()-start);
        return true;
      }
      const noise=resource(gl.createTexture(),gl.deleteTexture),mirror=resource(gl.createTexture(),gl.deleteTexture);
      const target=resource(gl.createFramebuffer(),gl.deleteFramebuffer),depth=resource(gl.createRenderbuffer(),gl.deleteRenderbuffer);
      const vao=resource(gl.createVertexArray(),gl.deleteVertexArray),buffer=resource(gl.createBuffer(),gl.deleteBuffer);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,noise);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,noisePixels());
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D,mirror);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D,null);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      for(const [id,size,offset]of [[0,3,0],[1,3,3],[2,3,6],[3,1,9],[4,1,10]]){
        gl.enableVertexAttribArray(id);gl.vertexAttribPointer(id,size,gl.FLOAT,false,44,offset*4);
      }
      gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
      let rw=0,rh=0,count=0,parts=null,points=[],quality=-1,draws=0,frames=0;
      function draw(p,v,level,t){
        if(gl.isContextLost()||!complete())return false;
        const dpr=Math.min(root.devicePixelRatio||1,[1,1.35,1.8][level]);
        const scale=Math.min(dpr,Math.sqrt([420000,980000,1920000][level]/(p.width*p.height)));
        const w=Math.max(2,Math.round(p.width*scale)),h=Math.max(2,Math.round(p.height*scale));
        if(gl.canvas.width!==w||gl.canvas.height!==h){gl.canvas.width=w;gl.canvas.height=h;}
        if(quality!==level){
          const data=core.model(level);
          count=data.vertices.length/data.stride;parts=data.counts;points=data.lights;quality=level;
          gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data.vertices,gl.STATIC_DRAW);
          gl.bindBuffer(gl.ARRAY_BUFFER,null);
        }
        const {deep=0,wind=0,fine=0,bank=0}=p.current||{};
        const use=program=>{
          gl.useProgram(program.p);
          gl.uniform4f(program.uLens,v.aspect,v.focal,v.eye,v.horizon);
          gl.uniform4f(program.uLand,v.shift,v.depth,v.lampX,v.lampY);
          gl.uniform4f(program.uAir,t,p.twilight,p.mist,p.beam*(.58+.42*p.intensity));
          gl.uniform4f(program.uSea,p.wind,deep,fine,h);
          gl.uniform1i(program.uGrain,0);
        };
        gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.disable(gl.SCISSOR_TEST);
        gl.depthMask(true);gl.depthFunc(gl.LESS);gl.clearDepth(1);
        gl.colorMask(true,true,true,true);
        try{
          gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,noise);
          gl.bindFramebuffer(gl.FRAMEBUFFER,target);
          if(rw!==Math.ceil(w*.54)||rh!==Math.ceil(h*.54)){
            rw=Math.ceil(w*.54);rh=Math.ceil(h*.54);
            gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,mirror);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,rw,rh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
            gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,mirror,0);
            gl.bindTexture(gl.TEXTURE_2D,null);
            gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
            gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,rw,rh);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
            gl.bindRenderbuffer(gl.RENDERBUFFER,null);
            if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete mirror target');
          }
          gl.viewport(0,0,rw,rh);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
          gl.bindVertexArray(vao);gl.enable(gl.DEPTH_TEST);
          use(station);
          gl.uniform4f(station.uWash,p.story?.travel||0,p.story?.encore||0,p.crest||0,p.story?.wake||0);
          gl.uniform1f(station.uMirror,-1);
          gl.drawArrays(gl.TRIANGLES,0,count);
          gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);
          gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(null);
          gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
          gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,mirror);
          use(world);
          gl.uniform1i(world.uMirrorMap,1);gl.uniform4fv(world['uWakes[0]'],waves);
          gl.uniform1f(world.uMoonRise,p.moonRise);
          gl.uniform2f(world.uWind,wind,bank);
          gl.uniform1f(world.uCrest,p.crest||0);
          gl.uniform3f(world.uGroove,p.groove?.low||0,p.groove?.mid||0,p.groove?.high||0);
          gl.uniform4fv(world.uSurf,surf);gl.uniform4fv(world.uArc,arc);
          gl.uniform3fv(world['uStrokes[0]'],strokes);
          gl.drawArrays(gl.TRIANGLES,0,3);
          gl.bindVertexArray(vao);gl.enable(gl.DEPTH_TEST);
          use(station);gl.uniform1f(station.uMirror,1);
          gl.drawArrays(gl.TRIANGLES,0,count);
          draws=3;frames++;
          return true;
        }finally{
          gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null);
          gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,null);
          gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,null);
          gl.bindVertexArray(null);gl.useProgram(null);gl.disable(gl.DEPTH_TEST);
        }
      }
      return {gl,draw,destroy,lights:()=>points,stats:()=>({quality,triangles:count/3,...parts,reflected:[rw,rh],draws,frames,programs:2,
        parallel:!!parallel,compiling:!ready,pendingFrames,waitMs})};
    }catch(e){destroy();throw e;}
  }
  let foam=null,amber=null,litPoints=[],foamTime=0,foamLast=null,sparks=0,accepted=0;
  const r=random(6374);
  const gleams=Array.from({length:230},(_,i)=>({
    u:r(),v:r(),z:.34+r()*.66,phase:r()*6.283,speed:.5+r()*.94,gold:i%5===1
  }));
  function sprite(gold){
    const c=document.createElement('canvas');c.width=c.height=64;
    const g=c.getContext('2d'),glow=g.createRadialGradient(32,32,0,32,32,32);
    glow.addColorStop(0,'rgba(255,255,246,1)');
    glow.addColorStop(.082,gold?'rgba(255,225,145,.94)':'rgba(156,255,252,.91)');
    glow.addColorStop(.196,gold?'rgba(255,177,72,.61)':'rgba(52,220,255,.63)');
    glow.addColorStop(.48,gold?'rgba(255,133,35,.21)':'rgba(27,167,233,.18)');
    glow.addColorStop(1,gold?'rgba(255,89,21,0)':'rgba(16,93,205,0)');
    g.fillStyle=glow;g.fillRect(0,0,64,64);return c;
  }
  function quietZone(p,x,y){
    return p.safeRects?.some(s=>x>=s.x&&x<=s.right&&y>=s.y&&y<=s.bottom);
  }
  function renderParticles(ctx,p,local=false){
    sparks=0;
    const dt=foamLast===null?0:clamp((p.now-foamLast)*.001,0,.065);
    foamLast=p.now;
    if(p.reduced||!p.density||!p.intensity)return;
    foamTime+=dt*clamp(p.speed??1,0,2)*(local?p.pace*(1+.56*(p.material?.bass||0)+.81*(p.material?.air||0)):1);
    const size=p.size??1,w=p.width,h=p.height,wind=local?p.wind:.72;

    const level=clamp((p.effectsQuality??p.quality)|0,0,2);
    const count=Math.min(gleams.length,Math.round([44,94,153][level]*p.density));
    const t=foamTime;
    foam??=sprite(false);amber??=sprite(true);
    ctx.save();ctx.globalCompositeOperation='lighter';
    for(let i=0;i<count;i++){
      const k=gleams[i],d=.25+.73*k.v;
      let alpha=Math.pow(Math.max(0,Math.sin(t*k.speed+k.phase)),6),shine=0;
      if(alpha<.017)continue;
      const u=(k.u+t*.0033*d*wind)%1;
      const x=u*w,y=(.573+.405*k.v*k.v+(.0019+.006*d)*wind*Math.sin(t*1.3+k.phase))*h;
      if(local){
        // Reflections stay aligned with their sources instead of forming
        // a horizontal strip that travels towards the camera.
        const offset=(u-(k.gold?latest.v.lampX:.324))*w/h;
        const width=(.036+.104*d)*(1.+arc[1]*.43);
        shine=alpha*.56*Math.exp(-((offset/width)**2))*(.48+.79*k.z);
        alpha=alpha*.29+shine*.62;
      }
      if(alpha<.035)continue;
      if(local&&!core.waterAt(latest.v,u,y/h)||quietZone(p,x,y))continue;
      const a=(2.35+6.7*k.z*d)*size;
      ctx.globalAlpha=clamp(alpha*.46*k.z*p.intensity);
      ctx.drawImage(k.gold?amber:foam,x-1.45*a,y-.69*a,2.90*a,1.38*a);
      if(shine>.005){
        ctx.globalAlpha=clamp(shine*.47);
        ctx.drawImage(surf[0]>.6?amber:foam,x-4.8*a,y-.69*a,9.6*a,1.38*a);
      }
      if(d>.81&&alpha>.54)ctx.drawImage(foam,x-1.89*a,y-.94,3.78*a,1.88);
      sparks++;
    }
    if(local)for(const wave of wakes){
      const m=Math.min(26,Math.ceil([6,12,17][level]*p.density));
      for(let j=0;j<m;j++){
        const k=gleams[(j*29+wave.seed)%gleams.length];
        const along=wave.linked?k.u:0;
        const angle=wave.linked?Math.atan2((wave.y-wave.fromY)*h/wave.squash,(wave.x-wave.fromX)*w)
          +(j%2?1:-1)*(1.4+.28*k.v):j*6.283/m+k.phase*.23+wave.age*.19;
        const radius=h*(wave.radius*(.75+.32*k.z));
        const x=(wave.x+along*(wave.fromX-wave.x))*w+Math.cos(angle)*radius;
        const y=(wave.y+along*(wave.fromY-wave.y))*h+Math.sin(angle)*radius*wave.squash;
        if(!core.waterAt(latest.v,x/w,y/h)||quietZone(p,x,y))continue;
        const a=(2.7+4*k.z)*size;
        ctx.globalAlpha=clamp(wave.strength*(.4+.6*k.z)*p.intensity*(.68+.32*Math.cos(wave.age*7+k.phase)));
        ctx.drawImage(foam,x-a,y-a,a*2,a*2);
        sparks++;
      }
    }
    ctx.restore();
  }
  function prepare(gl){
    if(!poster){poster=new Image();poster.src='assets/beacon-evening.jpg';}
    if(!gl||gl.isContextLost())return false;
    if(gpu?.gl===gl)return true;
    if(error)return false;
    try{gpu=pipeline(gl);return true;}
    catch(e){error=String(e.message||e);return false;}
  }
  function resolveLights(ctx,v,p){
    const {width:w,height:h}=p;
    const x=v.lampX*w,y=v.lampY*h,scale=v.focal*h/v.depth;
    amber??=sprite(true);
    ctx.save();ctx.globalCompositeOperation='lighter';
    const lit=p.beam*(.66+.34*p.intensity)*.84;
    const flare=scale*3.17;
    ctx.globalAlpha=clamp(.79*lit);
    ctx.drawImage(amber,x-flare,y-flare,flare*2,flare*2);
    ctx.globalAlpha=clamp(lit*.66);
    ctx.drawImage(amber,x-flare*2,y-1.6,flare*4,3.2);
    for(const [ox,oy,oz,k]of litPoints){
      const light=project(v,ox,oy,oz);
      ctx.globalAlpha=clamp(.56*k*(.63+.51*p.twilight));
      const s=scale*k*1.63;
      ctx.drawImage(amber,w*light.x-s,h*light.y-s,2*s,2*s);
    }
    ctx.restore();
  }
  function simplified(ctx,p){
    // An offline render of this same model keeps the station visible on
    // systems without WebGL. The light and the wakes stay interactive.
    const {width:w,height:h}=p;
    if(poster.naturalWidth>0)ctx.drawImage(poster,0,0,w,h);
    else{
      const g=ctx.createLinearGradient(0,0,0,h);
      g.addColorStop(0,'#0a1c33');g.addColorStop(.54,'#c7aca3');g.addColorStop(.548,'#455c6b');g.addColorStop(1,'#071421');
      ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    }
    ctx.fillStyle=p.twilight>.52?'#041324':'#ffbe86';
    ctx.globalAlpha=Math.abs(p.twilight-.52)*.43;ctx.fillRect(0,0,w,h);ctx.globalAlpha=1;
    ctx.save();ctx.globalCompositeOperation='lighter';
    if(!reduced&&p.wind>0){
      const low=p.groove?.low||0,mid=p.groove?.mid||0;
      for(let i=0;i<160;i++){
        const d=(i/160)**2,x=w*(.25+d*.11+Math.sin(57.6*i)*(.028+d*.24));
        const y=h*(.55+.46*d+.024*low*d*Math.cos(9*d+clock));
        ctx.globalAlpha=(.11+.72*p.crest)*(.18+.13*Math.sin(clock*1.34+i));
        ctx.fillStyle='#a9bfd4';
        ctx.fillRect(x+w*mid*.049*d,y,w*(.005+.052*d),h*(.001+.003*d));
      }
    }
    for(const wake of wakes){
      ctx.globalAlpha=wake.strength*.6;
      ctx.strokeStyle='#35c6d9';ctx.lineWidth=1.4;
      const x=wake.x*w,y=wake.y*h,r=wake.radius*h;
      ctx.beginPath();
      if(wake.linked){
        const sx=wake.fromX*w,sy=wake.fromY*h;
        const a=Math.atan2((y-sy)/wake.squash,x-sx);
        ctx.ellipse(x,y,r,r*wake.squash,0,a-Math.PI/2,a+Math.PI/2);
        ctx.ellipse(sx,sy,r,r*wake.squash,0,a+Math.PI/2,a+Math.PI*1.5);
        ctx.closePath();
      }else ctx.ellipse(x,y,r,r*wake.squash,0,0,Math.PI*2);
      ctx.stroke();
    }
    ctx.restore();
  }
  function advanceWakes(now){
    waves.fill(0);
    if(reduced||wakes.length===0)return;
    let index=0;
    for(const wake of wakes){
      if(!core.advanceWake(wake,now,latest.v.horizon))continue;
      const j=index*4;
      waves[j]=wake.x;waves[j+1]=wake.y;waves[j+2]=wake.radius;waves[j+3]=wake.strength;
      strokes[index*3]=wake.fromX;strokes[index*3+1]=wake.fromY;strokes[index*3+2]=1/wake.squash;
      wakes[index++]=wake;
    }
    wakes.length=index;
  }
  // Crossing the near channel exposes the port side. The boat then
  // turns away, shrinking with distance while its wash runs up the rocks.
  function crossing(ctx,v,p){
    if(!p.story||reduced)return;
    const {travel:a,encore:b,lead,wake}=p.story;
    if(!(a>0||lead>0||b>0))return;
    const w=p.width,h=p.height,side=v.lampX>.5?1:-1;
    const channel=clamp(side>0?v.lampX:1-v.lampX,.62,.83);
    const u=1.11-(1.11-channel+.067)*a-.42*b-.017*lead;
    const y=(v.horizon+.222-.035*a-.123*b)*h;
    const scale=Math.min(h/720,w/1090)*(.902-.137*a-.262*b);
    const lit=clamp(1.15-Math.abs(u-channel)*5)*p.beam;
    const shine=clamp(.53*lit+.72*b);
    const t=clock;
    ctx.save();
    ctx.translate((side===1?u:1-u)*w,y);
    ctx.scale(-side*scale*(1-.25*b),scale);
    // One broad swell lifts the hull and bends the wake, leaving the
    // reflected cabin directly below its source as it moves offshore.
    const heave=(p.groove?.low||0)*p.wind;
    const cross=(p.groove?.mid||0)*p.wind;
    const shimmer=(p.groove?.high||0)*p.wind;
    const roll=(Math.sin(t*1.8)*.012*p.wind+.061*heave+.017*cross);
    ctx.translate(0,-7.5*heave);
    // Kelvin wake. Separate the two branches and scatter the foam
    // along them. No time-dependent emission or animation on the beat.
    const tail=(.32+.68*a)*(.74+.26*wake);
    // The stern has already left the lamp by the second pass. Light only
    // the section of the trailing wake actually crossing its reflection.
    const trailScale=scale*(1-.25*b)/w;
    const reach=.035+.041*wake;
    const afterglow=clamp(.65*wake+.35*b)*clamp(p.beam);
    for(let j=0;j<152;j++){
      const z=(j+.5)/152,edge=j%2?1:-1,breakup=Math.sin(j*23.85+t*.64);
      const x=-68-z*(370+240*b),dy=z*(edge*(35+13*heave)+19+60*b+31*cross*Math.sin(4*z-.49*t));
      const underLamp=clamp(1-Math.abs(u-x*trailScale-channel)/reach);
      const glint=underLamp*underLamp*afterglow;
      ctx.fillStyle=edge>0?'#e9d4b5':'#95c5c8';
      ctx.globalAlpha=(1-z)*(.53+.19*breakup)*tail;
      ctx.fillRect(x,dy+breakup*(1+z*7),16+breakup*11,1+z*2);
      ctx.globalAlpha*=.42;
      ctx.fillRect(x+breakup*19,dy+breakup*(13+z*9),12+breakup*7,1.4+z*3);
      if(glint>0){
        ctx.fillStyle='#ffdc98';
        ctx.globalAlpha=(1-z*z)*glint*(.46+.17*breakup);
        ctx.fillRect(x,dy+breakup*(1+z*7),24+breakup*13,1+z*2);
      }
    }
    // Narrow, broken reflection beneath the lit cabin stays attached to it.
    for(let i=0;i<49;i++){
      const d=i/49,k=Math.sin(21.3*i+1.5*t+d*7+1.76*shimmer),q=Math.sin(i*2+t*.79+1.34*cross*d);
      ctx.fillStyle='#071824';ctx.globalAlpha=(1-d)*.66;
      ctx.fillRect(-74+k*(9+21*d),d*43,143+q*12,1.4);
      ctx.fillStyle=i%4===0?'#ff8f51':'#ffe2a3';
      ctx.globalAlpha=(1-d)**1.4*(.33+.44*shine);
      ctx.fillRect(-58+q*46+k*(14+26*d),d*85,15+12*q,1.55);
    }
    ctx.translate(0,Math.sin(t*1.58)*.75*p.wind);ctx.rotate(roll);
    const plate=(ink,...pts)=>{
      ctx.fillStyle=ink;ctx.beginPath();ctx.moveTo(pts[0],pts[1]);
      for(let i=2;i<pts.length;i+=2)ctx.lineTo(pts[i],pts[i+1]);
      ctx.closePath();ctx.fill();
    };
    ctx.globalAlpha=1;
    plate('#081522',-77,-17,49,-15,86,-22,65,-2,-62,0,-75,-7);
    plate('#913e31',-68,-5,71,-8,65,-2,-61,0);
    plate('#849191',-72,-17,47,-16,85,-22,82,-19,49,-13,-72,-14);
    plate('#566671',-66,-16,-61,-29,36,-29,49,-16);
    plate('#d3c4a0',-59,-29,-56,-39,20,-39,25,-29);
    ctx.fillStyle='#172839';ctx.fillRect(-59,-37,82,6);ctx.fillRect(-67,-29,106,3);
    ctx.fillRect(-63,-40,88,2);ctx.fillRect(-42,-52,11,13);
    ctx.fillStyle='#aa5636';ctx.fillRect(-42,-49,11,5);
    ctx.fillStyle='#202633';ctx.fillRect(5,-66,1.5,28);ctx.fillRect(-3,-58,18,1.4);
    ctx.fillRect(54,-38,1,20);ctx.fillRect(-65,-33,1,16);
    ctx.fillStyle='#ffdfa5';
    for(let j=0;j<14;j++){
      ctx.globalAlpha=.52+.2*Math.cos(j*4.7)+.24*shine;
      ctx.fillRect(-58+7*j,-25,4.3,6);
      if(j<10)ctx.fillRect(-53+j*7,-36,4,4);
    }
    // Dark end faces, rails and cabin lights stay in local perspective.
    const reflection=ctx.createLinearGradient(-65,-23,76,-19);
    reflection.addColorStop(0,'#fed5a416');
    reflection.addColorStop(.52,'#ffce7d80');
    reflection.addColorStop(1,'#fcc78711');
    ctx.globalAlpha=shine*.86;plate(reflection,-65,-29,35,-29,47,-16,14,-16,-48,-19);
    ctx.globalAlpha=1;
    plate('#34454a',-72,-16,-73,-26,-61,-29,-60,-16);
    plate('#2e414c',-65,-29,-64,-37,-56,-39,-55,-29);
    plate('#1c3038',-77,-17,-60,-15,-56,-5,-68,-5);
    plate('#273842',38,-14,86,-22,71,-8,47,-8);
    ctx.fillStyle='#bdab8b';ctx.fillRect(-79,-20,14,.7);
    for(let j=0;j<4;j++)ctx.fillRect(-79+j*4,-20,.7,4);
    ctx.strokeStyle='#91a4a9';ctx.lineWidth=.85;
    ctx.beginPath();ctx.moveTo(49,-19);ctx.lineTo(49,-24);
    ctx.lineTo(86,-28);ctx.lineTo(86,-22);ctx.stroke();
    ctx.fillStyle='#ffd680';
    for(let j=0;j<9;j++){ctx.globalAlpha=.38+.25*Math.sin(j*3.4);ctx.fillRect(-51+j*10,-11,2.7,2);}
    for(let i=0;i<100;i++){
      const offset=Math.sin(t*1.6+i*21.67),y=Math.sin(i*.93-t*.65);
      ctx.globalAlpha=.43+.26*offset;ctx.fillStyle=i%5?'#a2c9c9':'#ffda8a';
      ctx.fillRect(59-i*1.57+offset*9,1+y*offset*6+offset*2,6+4*y,.48+.53*y);
    }
    ctx.globalAlpha=.39*shine;ctx.drawImage(amber,-110,-45,194,45);
    ctx.globalAlpha=1;
    for(const [x,z,r] of [[5,-66,7],[-65,-34,8+9*b],[49,-19,8]]){
      ctx.fillStyle=x<0?'#ff7654':'#fff8d5';ctx.fillRect(x-1,z-1,2.4,2.4);
      ctx.globalAlpha=.76;ctx.drawImage(amber,x-r,z-r,r*2,r*2);ctx.globalAlpha=1;
    }
    ctx.restore();
  }
  function render(ctx,input,gl){
    const p={...inputs,...input};
    tier=clamp(p.quality|0,0,2);
    reduced=!!p.reduced||!p.pace;
    const dt=last===null?0:clamp((p.now-last)/1000,0,.065);
    passage(p,dt);
    last=p.now;
    if(reduced){wakes.length=0;angle=0;}
    else{
      clock+=dt*p.pace;
      angle+=(clamp(p.pan||0,-1,1)-angle)*(1-Math.exp(-dt*4.5));
    }
    advanceWakes(performance.now());
    const target=p.tuneAnchor??.775;
    center=reduced||!active||Math.abs(target-center)<.0003?target:center+(target-center)*(1-Math.exp(-dt*8));
    let v=core.view(p.width/p.height,p.framing*1.106,angle,center);
    const key=reduced?[p.width,p.height,tier,p.framing,center,p.twilight,p.mist,p.beam,p.wind,p.intensity,clock,devicePixelRatio].join('|'):'';
    let ok=false;
    if(prepare(gl)){
      try{
        if(mode==='canvas'&&poster.naturalWidth>0)fadeStart=p.now;
        if(reduced||p.captureStill)fadeStart=null;
        const entrance=fadeStart===null?null:core.entry(v,p.now-fadeStart);
        if(entrance?.view===v)fadeStart=null;
        if(entrance)v=entrance.view;
        ok=(key&&frameKey===key&&mode==='webgl')||gpu.draw({...p,reduced,moonRise:entrance?.moonRise??.373},v,tier,clock);
        if(ok){
          if(entrance&&entrance.mix<1){
            simplified(ctx,p);ctx.globalAlpha=entrance.mix;
          }
          ctx.drawImage(gl.canvas,0,0,p.width,p.height);
          ctx.globalAlpha=1;
          litPoints=gpu.lights();mode='webgl';frameKey=key;
        }
      }catch(e){
        gpu.destroy();gpu=null;error=String(e.message||e);
      }
    }
    if(!ok){
      ctx.globalAlpha=1;mode='canvas';frameKey='';litPoints=[];v=core.view(1.6);
      simplified(ctx,p);
    }
    latest={...p,v};
    active=true;
    resolveLights(ctx,v,p);
    crossing(ctx,v,p);
    renderParticles(ctx,latest,true);
  }
  function interact(x,y,now,direction){
    if(!active||reduced||!latest)return false;
    const {v,width:w,height:h}=latest;
    if(!Number.isFinite(x+y)){
      x=.41*w;y=.702*h;
    }
    const u=x/w,t=y/h;
    if(quietZone(latest,x,y)||!core.waterAt(v,u,t)){
      lastInput=-Infinity;return false;
    }
    if(direction&&now-lastInput<39)return false;
    const prev=wakes.at(-1);
    const linked=!!(direction&&prev&&now-lastInput<175&&Math.hypot((u-prev.x)*w/h,t-prev.y)<.19
      &&core.waterAt(v,(u+prev.x)/2,(t+prev.y)/2));
    if(wakes.length===6)wakes.shift();
    lastInput=now;
    wakes.push({x:u,y:t,linked,fromX:linked?prev.x:u,fromY:linked?prev.y:t,
      start:now,small:!!direction,seed:(++accepted*57)%gleams.length});
    return true;
  }
  function release(){
    gpu?.destroy();gpu=null;error=null;frameKey='';fadeStart=null;litPoints=[];
  }
  function suspend(){
    active=false;mode='idle';last=foamLast=null;latest=null;
    arc.fill(0);surf[3]=0;
    frameKey='';wakes.length=0;sparks=0;lastInput=-Infinity;waves.fill(0);
    release();
  }
  function destroy(){
    suspend();litPoints=[];foam=amber=poster=null;clock=foamTime=angle=0;
  }
  root.BeaconScene={prepare,render,renderParticles,interact,release,suspend,destroy,
    inspect:()=>({active,mode,clock,error,reduced,tier,entering:fadeStart!==null,wakes:wakes.length,links:wakes.filter(w=>w.linked).length,accepted,sparks,
      pool:gleams.length,view:latest?.v,surf:[...surf],arc:[...arc],coverTint:!!latest?.swatch?.cover,programs:0,...gpu?.stats()})};
})(window);

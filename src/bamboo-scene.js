(function(root) {
  'use strict';

  const core=root.BambooCore;
  const motion=core.createMotion(), overlay=core.createMotion();
  const cache=[null,null,null], payload=new Float32Array(core.budgets[2]*8);
  const safe=new Float32Array(24);
  const dustSeeds=Array.from({length:14},(_,i)=>[
    core.hash(397+i*97),core.hash(651+i*97),core.hash(827+i*97),core.hash(1327+i*97)
  ]);
  const shaftCenters=[[-4.41,7.24,-12.4],[-6.27,7.55,-15.4]];
  const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,Number.isFinite(n)?n:lo));
  let job=null, idle=0, gpu=null, surface=null, failure='', mode='', frameKey='', latest=null;
  let fallback=null, fallbackKey='', poster=null, geometryBuilt=0;
  const vertex=`#version 300 es
    precision highp float;
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec4 material;
    layout(location=3) in vec4 anchor;
    layout(location=4) in vec4 instancePose;
    layout(location=5) in vec4 instanceLight;
    uniform vec3 uEye,uForward,uRight,uUp,uBands;
    uniform vec2 uLens;
    uniform vec4 uGust;
    uniform float uTime,uPhase,uWind,uLeafDensity;
    uniform bool uFlying,uBackground,uDust;
    out vec3 world,surfaceNormal;
    out vec4 properties;
    out float opacity;
    void main() {
      if(uBackground){
        vec2 screen=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
        world=uEye+(uForward+uRight*screen.x/uLens.x+uUp*screen.y/uLens.y)*67.;
        properties=vec4(0.);
        surfaceNormal=vec3(0.,1.,0.);
        opacity=1.;
        gl_Position=vec4(screen,1.,1.);
        return;
      }
      vec3 p=position,n=normal;
      properties=material;
      opacity=1.;
      if(uFlying){
        float c=cos(instancePose.w),s=sin(instancePose.w);
        float co=cos(instanceLight.x),si=sin(instanceLight.x);
        p.yz=mat2(co,si,-si,co)*p.yz;
        n.yz=mat2(co,si,-si,co)*n.yz;
        p.xz=mat2(c,s,-s,c)*p.xz;
        n.xz=mat2(c,s,-s,c)*n.xz;
        p=p*instanceLight.y+instancePose.xyz;
        if(uDust)properties.x=6.;
        properties.y=instanceLight.w;
        opacity=instanceLight.z;
      }else if(anchor.w>0.){
        float height=clamp((p.y-anchor.z)/anchor.w,0.,1.15);
        float phase=anchor.x*.38+anchor.y*.33;
        float bend=sin(uPhase-phase*.91)*(.095+uBands.x*.44);
        float twitch=sin(uTime*2.02+phase*2.44)*(.016+uBands.y*.16);
        vec2 toGust=anchor.xy-uGust.xy;
        float gust=uGust.z*exp(-dot(toGust,toGust)/10.);
        vec2 force=vec2(bend+twitch+gust*uGust.w*.82,bend*.32-twitch*.48+gust*.19)*uWind;
        p.xz+=force*height*height;
        n.y-=dot(n.xz,force)*height*2./anchor.w;
        if(material.x==2.){
          float tip=sin(uTime*3.04+p.x*.65-p.z*.79+material.y*6.283);
          p.y+=tip*(.03+uBands.y*.075)*uWind;
          opacity=step(material.z,clamp((uLeafDensity-.45)/1.32,0.,1.));
        }
      }
      world=p;
      surfaceNormal=normalize(n);
      vec3 delta=p-uEye;
      float d=dot(delta,uForward);
      gl_Position=vec4(dot(delta,uRight)*uLens.x,dot(delta,uUp)*uLens.y,d*1.007-.356,d);
    }`;
  const fragment=`#version 300 es
    precision highp float;
    in vec3 world,surfaceNormal;
    in vec4 properties;
    in float opacity;
    uniform vec3 uEye,uSun,uBands;
    uniform vec2 uPixels;
    uniform vec4 uSafe[6];
    uniform int uSafeCount;
    uniform float uTime,uDepth,uBeam,uWarmth,uLevel,uDetail;
    uniform bool uFlying,uBackground;
    out vec4 color;
    float hash(vec2 p){
      vec3 v=fract(p.xyx*vec3(.1031,.1073,.11369));v+=dot(v,v.yxz+19.19);
      return fract((v.x+v.y)*v.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    // Intersect a blurred canopy opening with the ray up to the opaque surface.
    float shaft(vec3 ray,float distance,vec3 top,float radius){
      vec3 axis=-uSun,offset=uEye-top;
      float drift=dot(ray,axis),start=dot(offset,axis);
      vec3 a=ray-axis*drift,b=offset-axis*start;
      float quadratic=max(.0001,dot(a,a)),linear=dot(a,b);
      float det=linear*linear-quadratic*(dot(b,b)-radius*radius);
      if(det<=0.)return 0.;
      float span=sqrt(det),near=max(0.,(-linear-span)/quadratic),far=min(distance,(-linear+span)/quadratic);
      if(abs(drift)>.0001){
        float cap=-start/drift,end=(11.-start)/drift;
        near=max(near,min(cap,end));far=min(far,max(cap,end));
      }else if(start<0.||start>11.)return 0.;
      if(far<=near)return 0.;
      vec3 middle=b+a*(near+far)*.5;
      float feather=max(0.,1.-dot(middle,middle)/(radius*radius));
      return (1.-exp(-(far-near)*.33))*feather*feather;
    }
    void main(){
      if(opacity<.009)discard;
      vec3 toEye=uEye-world;
      float distance=length(toEye);
      toEye/=max(distance,.001);
      vec3 key=mix(vec3(.81,.93,.97),vec3(1.46,1.10,.55),uWarmth);
      vec2 opening=(toEye.xy+vec2(.022,-.035))*vec2(3.5,4.0);
      float clearing=exp(-dot(opening,opening));
      float veil=0.;
      if(uBeam>.002){
        veil=shaft(-toEye,distance,vec3(-4.41,7.24,-12.4),1.34);
        if(uDetail>.4)veil+=shaft(-toEye,distance,vec3(-6.27,7.55,-15.4),.83)*.54;
      }
      vec3 rays=key*veil*uBeam*(.211+.019*uBands.z);
      if(uBackground){
        float canopy=1.-smoothstep(-.34,.18,toEye.y);
        vec3 sky=mix(vec3(.019,.043,.041),vec3(.008,.021,.019),canopy);
        sky+=mix(vec3(.011,.043,.043),vec3(.050,.077,.057),clearing)*clearing;
        color=vec4(pow(sky+rays,vec3(.4545)),1.);
        return;
      }
      vec3 n=normalize(surfaceNormal);
      float kind=properties.x,seed=properties.y;
      float farDetail=1.-smoothstep(10.,28.,distance);
      float light=max(0.,dot(n,uSun));
      vec2 dapple=(world.xz-world.y*uSun.xz/uSun.y)*.62;
      float openings=smoothstep(.36,.77,noise(dapple+vec2(.024*uTime,0.))
        * .67+noise(dapple*2.31+vec2(13.,-.013*uTime))*.33);
      float edgeLight=smoothstep(.12,.78,openings+.16);
      float heightLight=smoothstep(.1,4.7,world.y);
      vec3 cold=vec3(.32,.57,.52);
      vec3 base;
      float shine=0., translucence=0.;
      if(kind<.5){
        float d=-world.z,lane=.62*sin(d*.25)-.035*max(0.,d)+.08;
        float pathTone=1.-smoothstep(.72,1.55,abs(world.x-lane));
        float texture=noise(world.xz*1.26)+noise(world.xz*4.0)*.32;
        float grain=(hash(floor(world.xz*50.))-.36)*farDetail*.21*uDetail;
        base=mix(vec3(.033,.067,.026),vec3(.102,.094,.055),pathTone*.78);
        base*=.64+texture*.66+grain;
        light*=1.-properties.w*.81;
        base*=1.-properties.w*.53;
        shine=pow(max(0.,dot(n,normalize(toEye+uSun))),24.)*.081*pathTone*edgeLight;
      }else if(kind<1.5){
        float band=properties.w;
        vec2 fiber=vec2(world.x*33.+world.z*43.,world.y*.40);
        float pattern=(noise(fiber+seed*12.)-.33)*.33*farDetail*uDetail;
        vec3 green=mix(vec3(.034,.080,.017),vec3(.098,.171,.039),seed);
        base=mix(green,vec3(.184,.171,.077),band*.58);
        base*=.79+pattern;
        base*=.67+.33*smoothstep(0.,.68,world.y);
        shine=pow(max(0.,dot(n,normalize(toEye+uSun))),21.)*.099*edgeLight;
      }else if(kind<2.5){
        bool top=dot(n,toEye)>=0.;
        n=top?n:-n;
        light=max(0.,dot(n,uSun));
        vec3 green=mix(vec3(.031,.082,.016),vec3(.086,.187,.036),seed);
        base=top?green:mix(green,vec3(.104,.140,.052),.47);
        base*=.93+(.10*(1.-smoothstep(0.,.14,properties.w)))*farDetail;
        float through=max(0.,dot(-n,uSun))*(.42+.58*heightLight);
        translucence=through*edgeLight*(.096+.098*seed);
        float flash=step(.90,seed)*pow(max(0.,dot(n,normalize(toEye+uSun))),18.);
        shine=flash*uBands.z*.15*edgeLight;
      }else if(kind<3.5){
        float scale= .76+.32*noise(world.xz*3.15+seed*6.);
        float crack=noise(vec2(world.x+world.z*.31,world.z)*9.5);
        float fissure=smoothstep(.64,.87,crack)*farDetail*uDetail;
        float moss=smoothstep(.36,.77,noise(world.xz*7.38))*smoothstep(.1,.9,n.y);
        float pore=(hash(floor(world.xz*73.))-.25)*.19*farDetail*uDetail;
        base=mix(vec3(.064,.070,.064),vec3(.122,.124,.106),seed)*scale*(1.-fissure*.43+pore);
        base=mix(base,vec3(.048,.092,.026),moss*.65);
        vec3 tilted=normalize(n+vec3(noise(world.xz*16.)-.48,0.,crack-.55)*.19*farDetail);
        shine=pow(max(0.,dot(tilted,normalize(toEye+uSun))),26.)*(.20-.11*moss)*edgeLight*properties.w;
      }else if(kind<5.5){
        base=kind<4.5?mix(vec3(.089,.057,.030),vec3(.157,.142,.061),seed):
          mix(vec3(.025,.084,.018),vec3(.080,.158,.036),seed);
        if(kind>4.5)translucence=.11*edgeLight*abs(dot(n,uSun));
      }else{
        base=vec3(.64,.58,.30);
        translucence=.34*uBeam;
      }
      vec3 scattered=base*(cold*.50+(.14+1.06*edgeLight)*light*key)
        +(shine+translucence)*key*vec3(.94,.94,.67);
      float haze=1.-exp(-distance*(.009+.048*uDepth)*smoothstep(3.5,12.,distance));
      vec3 fog=mix(vec3(.028,.069,.066),vec3(.067,.115,.098),clearing);
      vec3 lit=mix(scattered*mix(.74,1.13,uLevel),fog,haze*.92)+rays;
      if(kind>2.5&&kind<3.5)lit+=vec3(.068,.092,.074)*pow(1.-max(0.,dot(n,toEye)),3.)*properties.w;
      float alpha=1.;
      if(uFlying){
        vec2 uv=vec2(gl_FragCoord.x/uPixels.x,1.-gl_FragCoord.y/uPixels.y);
        alpha=opacity;
        for(int i=0;i<6;i++){
          if(i>=uSafeCount)break;
          vec4 r=uSafe[i];
          vec2 gap=min(uv-r.xy,r.zw-uv);
          alpha*=1.-smoothstep(-.013,.005,min(gap.x,gap.y));
        }
      }
      color=vec4(pow(max(lit,vec3(0.)),vec3(.4545)),alpha);
    }`;

  function loadLevel(level) {
    if (cache[level] || job?.level===level) return;
    cancelJob();
    job={level,work:core.meshJob(level)};
    idle=requestIdleCallback(build,{timeout:220});
  }
  function build(deadline) {
    idle=0;
    if(!job)return;
    const start=performance.now();
    let done=job.work.step(2);
    while(!done&&performance.now()-start<2.75&&deadline.timeRemaining()>1.1)done=job.work.step(2);
    if(!done){idle=requestIdleCallback(build,{timeout:120});return;}
    cache[job.level]=job.work.result();
    geometryBuilt++;
    job=null;
    if(latest&&!document.hidden)requestVisualPreview();
  }
  function cancelJob() {
    if (idle) cancelIdleCallback(idle);
    idle=0;
    job=null;
  }
  function compile(gl) {
    const program=gl.createProgram();
    try{
      for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
        const shader=gl.createShader(type);
        gl.shaderSource(shader,source);
        gl.compileShader(shader);
        gl.attachShader(program,shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      return program;
    }catch(error){gl.deleteProgram(program);throw error;}
  }
  function createGpu(gl) {
    const program=compile(gl), completion=gl.getExtension('KHR_parallel_shader_compile');
    let uniforms=null, meshes=null, activeTier=-1, triangles=0, draws=0, instance=null, dust=0;
    const background=gl.createVertexArray();
    function bindMesh() {
      const vao=gl.createVertexArray(), vertex=gl.createBuffer(), index=gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,vertex);
      let offset=0;
      for (const [slot,size] of [[0,3],[1,3],[2,4],[3,4]]){
        gl.enableVertexAttribArray(slot);
        gl.vertexAttribPointer(slot,size,gl.FLOAT,false,56,offset);
        offset+=size*4;
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
      return {vao,vertex,index,count:0,stats:null};
    }
    function upload(mesh,data) {
      gl.bindVertexArray(mesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vertex);
      gl.bufferData(gl.ARRAY_BUFFER,data.vertices,gl.STATIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,data.indices,gl.STATIC_DRAW);
      mesh.count=data.indices.length;
      mesh.stats=data.stats;
    }
    function link() {
      if (uniforms) return true;
      if (completion&&!gl.getProgramParameter(program,completion.COMPLETION_STATUS_KHR))return false;
      if (!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'竹林材质着色器无法链接');
      uniforms={};
      for (const key of ['Eye','Forward','Right','Up','Bands','Lens','Gust','Time','Phase','Wind','LeafDensity','Flying',
        'Sun','Pixels','Safe[0]','SafeCount','Depth','Beam','Warmth','Level','Detail','Background','Dust'])uniforms[key]=gl.getUniformLocation(program,'u'+key);
      meshes=[bindMesh(),bindMesh()];
      upload(meshes[1],core.leafMesh());
      instance=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,instance);
      gl.bufferData(gl.ARRAY_BUFFER,payload.byteLength,gl.DYNAMIC_DRAW);
      for (const [slot,offset] of [[4,0],[5,16]]) {
        gl.enableVertexAttribArray(slot);
        gl.vertexAttribPointer(slot,4,gl.FLOAT,false,32,offset);
        gl.vertexAttribDivisor(slot,1);
      }
      gl.bindVertexArray(null);
      return true;
    }
    function draw(input,frame,leaves) {
      if (!link()) return false;
      const desired=clamp(input.quality,0,2)|0;
      const tier=cache[desired]?desired:activeTier>=0?activeTier:cache.findIndex(Boolean);
      if (tier<0) return false;
      const main=meshes[0], blade=meshes[1];
      if (tier!==activeTier){upload(main,cache[tier]);activeTier=tier;triangles=main.count/3;}
      const scale=Math.min(devicePixelRatio||1,[.91,1.13,1.42][desired],1880/input.width,1180/input.height);
      const w=Math.max(2,Math.round(input.width*scale)),h=Math.max(2,Math.round(input.height*scale));
      if(gl.canvas.width!==w||gl.canvas.height!==h){gl.canvas.width=w;gl.canvas.height=h;}
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.viewport(0,0,w,h);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);
      const u=uniforms,fx=input.effectsQuality??desired;
      const {eye,forward,right,up,focal}=core.view;
      gl.uniform3fv(u.Eye,eye);gl.uniform3fv(u.Forward,forward);gl.uniform3fv(u.Right,right);gl.uniform3fv(u.Up,up);
      gl.uniform3fv(u.Sun,core.sun);
      gl.uniform2f(u.Lens,focal*input.height/input.width,focal);
      gl.uniform2f(u.Pixels,w,h);
      gl.uniform3f(u.Bands,frame.low,frame.mid,frame.high);
      gl.uniform1f(u.Time,frame.time);
      gl.uniform1f(u.Phase,frame.phase);
      gl.uniform1f(u.Wind,input.wind);
      gl.uniform1f(u.LeafDensity,input.foliage);
      gl.uniform1f(u.Depth,input.depth);
      gl.uniform1f(u.Beam,input.beam);
      gl.uniform1f(u.Warmth,input.warmth);
      gl.uniform1f(u.Level,input.intensity);
      gl.uniform1f(u.Detail,[.32,.67,1][fx]);
      const gust=frame.gust;
      gl.uniform4f(u.Gust,gust?.x??0,gust?.z??0,gust?.power??0,gust?.dx??0);
      gl.uniform1i(u.Flying,0);
      gl.uniform1i(u.Background,0);
      gl.uniform1i(u.Dust,0);
      gl.bindVertexArray(main.vao);
      const timer=root.SceneGpuTiming, query=timer?.begin(gl,'竹林 · 林径与斜光');
      draws=2;
      try {
        gl.drawElements(gl.TRIANGLES,main.count,gl.UNSIGNED_INT,0);
        gl.uniform1i(u.Background,1);
        gl.bindVertexArray(background);
        gl.drawArrays(gl.TRIANGLES,0,3);
        gl.uniform1i(u.Background,0);
        dust=input.reduced||input.beam<.03?0:Math.round([5,9,14][fx]*clamp(input.density/1.8));
        if(leaves.length||dust){
          const rects=input.safeRects??[];
          const count=Math.min(6,rects.length);
          for(let i=0;i<count;i++){
            const r=rects[i],offset=i*4;
            safe[offset]=r.x/input.width;safe[offset+1]=r.y/input.height;
            safe[offset+2]=r.right/input.width;safe[offset+3]=r.bottom/input.height;
          }
          gl.uniform4fv(u['Safe[0]'],safe);
          gl.uniform1i(u.SafeCount,count);
          gl.uniform1i(u.Flying,1);
          gl.bindVertexArray(blade.vao);
          gl.bindBuffer(gl.ARRAY_BUFFER,instance);
          gl.enable(gl.BLEND);
          gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          function emit(count,write) {
            let at=0;
            for(let i=0;i<count;i++){write(i,at);at+=8;}
            gl.bufferSubData(gl.ARRAY_BUFFER,0,payload,0,at);
            gl.drawElementsInstanced(gl.TRIANGLES,blade.count,gl.UNSIGNED_INT,0,count);
            draws++;
          }
          if(dust){
            gl.uniform1i(u.Dust,1);
            emit(dust,(i,at)=>{
              const [along,drift,size,flash]=dustSeeds[i], top=shaftCenters[Number(i%5===0&&fx>0)];
              const progress=1.65+along*7.55;
              const tilt=frame.time*(.32+drift*.45)+i*.71;
              payload[at]=top[0]-core.sun[0]*progress+Math.sin(tilt)*.49;
              payload[at+1]=top[1]-core.sun[1]*progress+Math.cos(tilt*.76)*.34;
              payload[at+2]=top[2]-core.sun[2]*progress+Math.sin(tilt*.83)*.33;
              payload[at+3]=tilt;payload[at+4]=.1;
              payload[at+5]=.013+size*.021;
              payload[at+6]=(.15+.28*flash+.28*frame.high*Math.pow(Math.max(0,Math.sin(tilt)),6))*clamp(input.beam);
              payload[at+7]=flash;
            });
            gl.uniform1i(u.Dust,0);
          }
          if(leaves.length)emit(leaves.length,(i,at)=>{
            const leaf=leaves[i];
            payload[at]=leaf.x;payload[at+1]=leaf.y;payload[at+2]=leaf.z;payload[at+3]=leaf.turn;
            payload[at+4]=leaf.tilt;payload[at+5]=leaf.len*input.size;payload[at+6]=leaf.opacity;payload[at+7]=core.hash(leaf.seed+29);
          });
        }
      }finally{
        timer?.end(query);
        gl.depthMask(true);
        gl.depthFunc(gl.LESS);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(null);
      }
      return true;
    }
    return {draw,inspect:()=>({tier:activeTier,triangles,draws,dust,programs:1,...meshes?.[0].stats,canopyLeaves:meshes?.[0]?.stats?.leaves}),
      dispose(){
        if(gl.isContextLost())return;
        for(const mesh of meshes??[]){
          gl.deleteVertexArray(mesh.vao);
          gl.deleteBuffer(mesh.vertex);
          gl.deleteBuffer(mesh.index);
        }
        if(instance)gl.deleteBuffer(instance);
        gl.deleteVertexArray(background);
        gl.deleteProgram(program);
      }};
  }

  function prepare(gl) {
    if (!gl||gl.isContextLost()||failure) return false;
    if (!cache.some(Boolean)) loadLevel(0);
    if (surface!==gl) { release();surface=gl; }
    if (!gpu) {
      try{gpu=createGpu(gl);}catch(error){failure=String(error.message||error);}
    }
    return Boolean(gpu);
  }
  function sky(ctx,w,h) {
    const color=ctx.createLinearGradient(0,0,0,h);
    color.addColorStop(0,'#1e302c');
    color.addColorStop(.46,'#5e7a71');
    color.addColorStop(1,'#1b2923');
    ctx.fillStyle=color;
    ctx.fillRect(0,0,w,h);
  }
  function waitForFrame(ctx,input) {
    poster??=new Image();
    if(!poster.src)poster.src='assets/scene-previews/bamboo_dawn.png';
    if(poster.naturalWidth){
      const scale=Math.max(input.width/poster.width,input.height/poster.height);
      const w=poster.width*scale,h=poster.height*scale;
      ctx.drawImage(poster,(input.width-w)*.5,(input.height-h)*.5,w,h);
    } else sky(ctx,input.width,input.height);
  }
  function fillPolygon(ctx,points,color) {
    ctx.fillStyle=color;ctx.beginPath();
    ctx.moveTo(points[0][0],points[0][1]);
    for(let j=1;j<points.length;j++)ctx.lineTo(points[j][0],points[j][1]);
    ctx.closePath();ctx.fill();
  }
  function paintFallback(ctx,p) {
    const w=p.width,h=p.height,aspect=w/h,light=clamp(.72+p.intensity*.28),project=point=>{
      const v=core.project(point,aspect);
      return [v[0]*w,v[1]*h];
    };
    sky(ctx,w,h);
    for (let d=40;d>-4.4;d-=.65) for(let x=-19;x<19;x+=1.28){
      const shadow=core.hash(Math.floor(d*20)*9481+Math.floor(x*30)), path=clamp(1-Math.abs(x+.64-core.path(d))/1.7);
      const mist=clamp(d/50)*p.depth;
      const gap=Math.exp(-((x+d*.14-1.7)**2)/3.6)*p.beam*24;
      fillPolygon(ctx,[[x,d-.65],[x+1.28,d-.65],[x+1.28,d],[x,d]].map(([a,b])=>project([a,core.ground(a,b),-b])),
        'rgb('+Math.round((35+shadow*16+path*28+mist*45+gap*p.warmth)*light)+','
        +Math.round((50+shadow*15+path*9+mist*52+gap*.69)*light)+','+Math.round((38+path*7+mist*59+gap*.28)*light)+')');
    }
    const items=[...core.forest.slice(0,44),...core.stones].sort((a,b)=>b.d-a.d);
    for (const item of items) {
      const d=item.d, mist=clamp((d-3)/37)*p.depth;
      if(item.rx){
        const top=core.ground(item.x,d)+item.top*.66;
        const shape=Array.from({length:7},(_,i)=>{
          const a=i/7*2*Math.PI,q=.80+core.hash(item.seed+i)*.28;
          return project([item.x+Math.cos(a)*item.rx*q,top,-d+Math.sin(a)*item.rz*q]);
        });
        fillPolygon(ctx,shape,'rgb('+Math.round(78-mist*9)+','+Math.round(83+mist*21)+','+Math.round(72+mist*25)+')');
        continue;
      }
      const y=item.y, base=project([item.x,y,-d]), tip=project(core.culm(item,item.h));
      const width=clamp(item.r*1.61*h/(d+5.6),1,34);
      const fade=(1-mist)*.9;
      const trunk=ctx.createLinearGradient(base[0]-width*.5,0,base[0]+width*.5,0);
      trunk.addColorStop(0,'rgba(109,127,65,'+fade+')');
      trunk.addColorStop(.30,'rgba(79,109,64,'+fade+')');
      trunk.addColorStop(.86,'rgba(37,60,43,'+fade+')');
      trunk.addColorStop(1,'rgba(29,50,38,'+fade+')');
      fillPolygon(ctx,[[base[0]-width*.5,base[1]],[tip[0]-width*.15,tip[1]],[tip[0]+width*.18,tip[1]],[base[0]+width*.5,base[1]]],trunk);
      for(let j=1;j<13;j++){
        const at=j/13, point=project(core.culm(item,item.h*at)), r=width*(.51-.34*at);
        ctx.strokeStyle='rgba(140,148,80,'+fade*.62+')';ctx.lineWidth=Math.max(.45,width*.051);
        ctx.beginPath();ctx.moveTo(point[0]-r,point[1]);ctx.lineTo(point[0]+r,point[1]+.35);ctx.stroke();
      }
      for(const sprig of core.sprouts(item,4)){
        const a=project(sprig.from),b=project(sprig.to),strength=clamp((p.foliage-.45)/1.32);
        ctx.strokeStyle='rgba(80,110,72,'+fade+')';ctx.lineWidth=Math.max(.45,width*.12);
        ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();
        for(let i=0;i<8;i++){
          if(core.hash(sprig.seed+i)>strength)continue;
          const t=.28+i*.085,u=a[0]+(b[0]-a[0])*t,v=a[1]+(b[1]-a[1])*t;
          const direction=i%2?-1:1, len=width*(.75+core.hash(sprig.seed+i+4)*2.83);
          fillPolygon(ctx,[[u,v],[u+len*.41*direction,v-len*.14],[u+len*direction,v+len*.31],
            [u+len*.48*direction,v+len*.24]],'rgba(80,107,62,'+fade+')');
        }
      }
    }
  }
  function drawLeaves2d(ctx,p,leaves) {
    const point=[];
    ctx.save();
    for(const leaf of leaves){
      core.project([leaf.x,leaf.y,leaf.z],p.width/p.height,point);
      const x=point[0]*p.width,y=point[1]*p.height;
      if(point[2]<1||p.safeRects?.some(r=>x>r.x&&x<r.right&&y>r.y&&y<r.bottom))continue;
      const size=leaf.len*p.size*p.height*.81/point[2],width=size*(.12+.10*Math.abs(Math.cos(leaf.tilt)));
      ctx.save();ctx.translate(x,y);ctx.rotate(leaf.turn);
      ctx.globalAlpha=leaf.opacity*p.intensity*.69;
      fillPolygon(ctx,[[-size*.52,0],[-size*.12,-width],[size*.52,width*.16],[0,width]],'#99a46d');
      ctx.strokeStyle='#c5b980';ctx.lineWidth=.35;
      ctx.beginPath();ctx.moveTo(-size*.48,0);ctx.lineTo(size*.45,width*.12);ctx.stroke();ctx.restore();
    }
    ctx.restore();
  }
  function paint(ctx,input,gl) {
    const p={pace:.68,wind:.78,depth:.68,beam:.70,warmth:.71,foliage:1.40,size:1,...input};
    latest=p;
    const frame=motion.step(p), leaves=motion.visible, level=clamp(p.quality,0,2)|0;
    if(prepare(gl)){
      if(cache.some(Boolean)&&!cache[level])loadLevel(level);
      const key=!leaves.length&&(p.reduced||p.pace===0)?[p.width,p.height,devicePixelRatio,p.quality,p.effectsQuality,p.beam,p.depth,p.foliage,p.warmth,p.wind,
        p.intensity,p.density,p.speed,p.size,frame.time,frame.count,frame.low,frame.mid,frame.high,geometryBuilt].join(':'):'';
      try{
        if ((key&&key===frameKey&&mode==='webgl')||gpu.draw(p,frame,leaves)){
          ctx.drawImage(gl.canvas,0,0,p.width,p.height);
          mode='webgl';
          frameKey=key;
          return;
        }
        waitForFrame(ctx,p);mode='loading';return;
      }catch(error){failure=String(error.message||error);}
    }
    cancelJob();
    const key=[p.width,p.height,p.depth,p.foliage,p.beam,p.warmth,p.intensity].join(':');
    if (!fallback||key!==fallbackKey) {
      fallback??=document.createElement('canvas');
      fallback.width=Math.max(2,Math.min(1000,p.width));
      fallback.height=Math.max(2,Math.round(fallback.width*p.height/p.width));
      paintFallback(fallback.getContext('2d'),{...p,width:fallback.width,height:fallback.height});
      fallbackKey=key;
    }
    ctx.drawImage(fallback,0,0,p.width,p.height);
    drawLeaves2d(ctx,p,leaves);
    mode='canvas';
  }
  function interact(x,y,now,direction=1) {
    if(!latest||latest.reduced||!latest.pace)return false;
    const {width,height,safeRects}=latest;
    const hit=(a,b)=>safeRects?.some(r=>a>=r.x&&a<=r.right&&b>=r.y&&b<=r.bottom)
      ?null:core.pickGround(a/width,b/height,width/height);
    let ground=Number.isFinite(x+y)?hit(x,y):null;
    if(!Number.isFinite(x+y))for(const side of [.68,.56,.76,.46]){
      ground=hit(width*side,height*.63);
      if(ground)break;
    }
    return motion.stir(ground,direction,now);
  }
  function renderParticles(ctx,p) {
    overlay.step({...p,pace:.68});
    drawLeaves2d(ctx,{size:1,...p},overlay.visible);
  }
  function suspend() {
    latest=null;
    frameKey='';
    motion.suspend();
    overlay.suspend();
    cancelJob();
    release();
  }
  function release() {
    gpu?.dispose();
    gpu=null;surface=null;failure='';frameKey='';
  }
  function destroy() {
    suspend();
    if(fallback)fallback.width=fallback.height=1;
    fallback=poster=null;fallbackKey='';mode='';cache.fill(null);
  }
  root.BambooScene={prepare,render:paint,renderParticles,interact,suspend,release,destroy,
    frameReady:()=>mode==='webgl'||mode==='canvas'||Boolean(poster?.naturalWidth),
    inspect:()=>({mode,failure,...gpu?.inspect(),clock:motion.info.time,bands:[motion.info.low,motion.info.mid,motion.info.high],
      leaves:motion.info.count,gust:motion.info.gust,pool:core.budgets[2],cache:cache.filter(Boolean).length,pending:Boolean(job),raf:0})};
})(window);

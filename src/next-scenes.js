(function(root){
  'use strict';
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));
  const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
  const mix=(a,b,t)=>a+(b-a)*t;
  function noise(x,z){const a=Math.floor(x),b=Math.floor(z),u=x-a,v=z-b,s=u*u*(3-2*u),t=v*v*(3-2*v);
    return mix(mix(hash(a+b*83),hash(a+1+b*83),s),mix(hash(a+(b+1)*83),hash(a+1+(b+1)*83),s),t);}
  function height(x,z){
    const spine=-29+Math.sin(x*.069)*7+Math.sin(x*.18)*1.7;
    const peaks=9+8*Math.exp(-Math.pow((x-8)/9,2))+5*Math.exp(-Math.pow((x+19)/7,2))+4*Math.exp(-Math.pow((x-27)/7,2));
    const ridge=peaks*Math.exp(-Math.pow((z-spine)/(z>spine?5.2:10.4),2));
    const distant=(13+5*Math.sin(x*.1+1)**2)*Math.exp(-Math.pow((z+65-Math.sin(x*.065)*8)/12,2));
    const near=(2.6+3.5*Math.pow(Math.abs(x)/36,1.3))*Math.exp(-Math.pow((z-5)/13,2));
    const detail=(1-Math.abs(noise(x*.23,z*.17)*2-1))*1.3+(1-Math.abs(noise(x*.66,z*.5)*2-1))*.34;
    const gullies=Math.pow(Math.abs(Math.sin(x*.48+z*.095+noise(x*.2,z*.2))),8)*.85;
    return .3+ridge+distant+near+detail-gullies;
  }
  function mesh(cols,rows,farScale=1){
    // Keep the same samples across the foreground and the main ridge.
    const nearRows=Math.ceil(rows*.54), sourceFar=rows-nearRows;
    const farRows=sourceFar?Math.max(1,Math.round(sourceFar*farScale)):0;
    const gridRows=nearRows+farRows;
    const vertices=new Float32Array((cols+1)*(gridRows+1)*6),indices=new Uint16Array(cols*gridRows*6);let offset=0,k=0;
    for(let j=0;j<=gridRows;j++)for(let i=0;i<=cols;i++){
      const row=j<=nearRows?j:nearRows+(j-nearRows)*sourceFar/farRows;
      const x=-42+i/cols*84,z=12-row/rows*108,y=height(x,z),dx=(height(x+.12,z)-height(x-.12,z))/.24,dz=(height(x,z+.12)-height(x,z-.12))/.24;
      const len=Math.hypot(dx,1,dz);vertices.set([x,y,z,-dx/len,1/len,-dz/len],offset);offset+=6;
    }
    for(let j=0;j<gridRows;j++)for(let i=0;i<cols;i++){const a=j*(cols+1)+i,b=a+cols+1;indices.set([a,b,a+1,a+1,b,b+1],k);k+=6;}
    return{vertices,indices,cols,rows:gridRows};
  }
  // Fixed-resolution wet density ping-pong + a separate dry deposit field.
  // Explicit diffusion <= .12 (four-neighbour stability bound .25). Advection
  // is bounded semi-Lagrangian backtracing, not a full fluid simulation.
  function inkField(w=256,h=144){
    let front=new Float32Array(w*h),back=new Float32Array(w*h);const dry=new Float32Array(w*h),vx=new Float32Array(w*h),vy=new Float32Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;vx[i]=Math.sin(y*.038+x*.017)*.32;vy[i]=Math.cos(x*.041-y*.028)*.24;}
    function inject(nx,ny,r,amount){const px=nx*w,py=ny*h,rx=r*w,ry=r*h;
      for(let y=Math.max(1,Math.floor(py-ry*2));y<Math.min(h-1,py+ry*2);y++)for(let x=Math.max(1,Math.floor(px-rx*2));x<Math.min(w-1,px+rx*2);x++){
        const d=((x-px)/rx)**2+((y-py)/ry)**2;if(d<4)front[y*w+x]=clamp(front[y*w+x]+amount*Math.exp(-d*1.6));
      }
    }
    function step(p){
      const diffusion=clamp(p.diffusion??.08,0,.12),dryRate=clamp(p.dryRate??.01,0,.08),speed=clamp(p.speed??1,0,2);
      back.fill(0);
      for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
        const i=y*w+x,sx=clamp(x-vx[i]*speed,1,w-2),sy=clamp(y-vy[i]*speed,1,h-2),ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy,k=iy*w+ix;
        const adv=mix(mix(front[k],front[k+1],fx),mix(front[k+w],front[k+w+1],fx),fy);
        const lap=(front[i-1]+front[i+1]+front[i-w]+front[i+w]-4*front[i]);
        const density=clamp(adv+lap*diffusion),deposit=density*dryRate;back[i]=density-deposit;dry[i]=clamp(dry[i]+deposit*.6);
      }
      const swap=front;front=back;back=swap;
    }
    return{w,h,step,inject,sample:(x,y)=>front[Math.floor(clamp(y)* (h-1))*w+Math.floor(clamp(x)*(w-1))],
      wet:()=>front,dry,bytes:(front.byteLength+back.byteLength+dry.byteLength+vx.byteLength+vy.byteLength)};
  }
  const core={height,mesh,inkField,hash};
  if(typeof module==='object'&&module.exports){module.exports=core;return;}
  const supportedScenes=['alpine_frost','ink_wash','basalt_ember','bamboo_dawn'];
  let gl=null,gpuCanvas=null,program=null,vertexBuffer=null,indexBuffer=null,indexCount=0,level=-1,failed='',lost=false;
  let active=null,last=null,time=0,ink=null,inkCanvas=null,inkImage=null,paper=null,accumulator=0,inkSteps=0,generation=null,interactionBorn=-1;
  const sceneClocks=new Map();
  let fallbackPlate=null,fallbackKey='',brushPaths=null;
  const uniforms={},crystals=Array.from({length:64},(_,i)=>({x:hash(i+20),y:hash(i+160),z:hash(i+260),phase:hash(i+400)*6.283,alpha:0,age:hash(i+780)*8}));
  const grains=Array.from({length:128},(_,i)=>({x:0,y:0,age:10,life:1.5+hash(i+90)*2,size:.4+hash(i+22)*1.5,alpha:0,seed:i}));
  let crystalLast=null,crystalTime=0,grainCursor=0,grainLastEvent=0,poolTrack='';
  const vertex=`#version 300 es
    precision highp float;in vec3 aPosition,aNormal;uniform vec2 uResolution;uniform float uTime,uRidge;out vec3 vWorld,vNormal;
    void main(){vec3 p=aPosition;p.y*=uRidge;vWorld=p;vNormal=normalize(aNormal/vec3(1.,uRidge,1.));
      vec3 eye=vec3(sin(uTime*.017)*.5,8.3,18.),target=vec3(1.5,8.8,-32.);
      vec3 f=normalize(target-eye),r=normalize(cross(f,vec3(0,1,0))),up=cross(r,f),d=p-eye;
      float z=dot(d,f),far=160.,near=.2;vec3 view=vec3(dot(d,r),dot(d,up),z);
      gl_Position=vec4(view.x*1.72/(uResolution.x/uResolution.y),view.y*1.72,((far+near)/(far-near))*z-2.*far*near/(far-near),z);
    }`;
  const fragment=`#version 300 es
    precision highp float;in vec3 vWorld,vNormal;uniform float uTime,uLow,uMid,uSun,uCloud,uGap;uniform vec2 uClick;out vec4 outColor;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    void main(){vec3 p=vWorld,n=normalize(vNormal),sun=normalize(vec3(-.85+uSun*.6,.28,.55));float nl=max(0.,dot(n,sun));
      float strata=noise(vec2(p.x*.21+p.z*.07,p.y*1.7+p.x*.12));
      float crack=smoothstep(.7,.94,noise(p.xz*1.7+vec2(p.y*.23)));
      float distance=length(p-vec3(0,8.3,18.));float fine=1.-smoothstep(35.,80.,distance);
      vec3 rock=mix(vec3(.09,.12,.18),vec3(.23,.27,.32),strata*.4+noise(p.xz*.25)*.3);rock*=1.-crack*.32*fine;
      float snow=smoothstep(8.3,11.7,p.y+noise(p.xz*.39)*2.1)*smoothstep(.73,.93,n.y+noise(p.xz*.7)*.1);
      vec3 base=mix(rock,vec3(.72,.8,.88),snow);
      float valley=clamp(1.-smoothstep(1.8,9.4,p.y),0.,1.);
      float facing=clamp(dot(n,vec3(.65,.28,-.50)),0.,1.);
      vec3 color=base*(vec3(.17,.25,.40)*(1.-valley*.23)+nl*vec3(1.,.68,.42)*1.23);
      color+=base*vec3(.20,.35,.54)*facing*.22*(1.-nl);
      float grazing=pow(max(0.,dot(n,normalize(sun+normalize(vec3(0,8.3,18.)-p)))),26.);
      color+=vec3(.37,.48,.61)*grazing*.035*(1.-snow);
      float cloudHeight=2.8+uCloud*2.7,cloud=1.-smoothstep(cloudHeight-1.,cloudHeight+1.9,p.y);
      float billow=noise(p.xz*.065+vec2(uTime*(.012+uLow*.012),0.));cloud*=(.63+billow*.25)*smoothstep(8.,25.,-p.z);
      float gap=exp(-pow((p.x-uClick.x*55.+27.5)/9.,2.))*uGap;cloud*=1.-gap*.8;
      vec3 cloudColor=vec3(.32,.41,.52)*(1.+uMid*.06+billow*.13);
      color=mix(color,cloudColor,clamp(cloud,0.,.88));
      float fog=1.-exp(-distance*.006);color=mix(color,vec3(.19,.27,.40),fog);
      color=pow(max(color,vec3(0.)),vec3(1./2.2));outColor=vec4(color,1.);
    }`;
  function contextLost(event){event.preventDefault();lost=true;program=null;vertexBuffer=indexBuffer=null;last=null;level=-1;root.BasaltScene.release();root.BambooScene.release();}
  function contextRestored(){lost=false;failed='';program=null;level=-1;last=null;}
  function ensureSurface(){
    if(!gpuCanvas){gpuCanvas=document.createElement('canvas');gl=gpuCanvas.getContext('webgl2',{alpha:true,antialias:true,depth:true,preserveDrawingBuffer:true});
      if(!gl){failed='WebGL2 不可用，使用简化地形绘制';return null;}gpuCanvas.addEventListener('webglcontextlost',contextLost);gpuCanvas.addEventListener('webglcontextrestored',contextRestored);}
    return lost?null:gl;
  }
  function prepare(scene='alpine_frost'){
    if(scene==='basalt_ember')return root.BasaltScene.prepare(ensureSurface());
    if(scene==='bamboo_dawn')return root.BambooScene.prepare(ensureSurface());
    if(failed||!ensureSurface())return false;
    if(program)return true;
    const shaders=[];
    try{program=gl.createProgram();for(const[type,source]of[[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type);shaders.push(shader);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));gl.attachShader(program,shader);}
      gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      for(const name of ['uResolution','uTime','uRidge','uLow','uMid','uSun','uCloud','uGap','uClick'])uniforms[name]=gl.getUniformLocation(program,name);
      vertexBuffer=gl.createBuffer();indexBuffer=gl.createBuffer();level=-1;return true;
    }catch(error){failed=String(error.message);if(program)gl.deleteProgram(program);program=null;return false;}
    finally{for(const shader of shaders)gl.deleteShader(shader);}
  }
  let farTrimmed=false;
  function loadMesh(q,trimFar){if(level===q&&farTrimmed===trimFar)return;const data=mesh(...[[90,76],[136,112],[188,148]][q],trimFar?.56:1);
    gl.bindBuffer(gl.ARRAY_BUFFER,vertexBuffer);gl.bufferData(gl.ARRAY_BUFFER,data.vertices,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,data.indices,gl.STATIC_DRAW);indexCount=data.indices.length;level=q;farTrimmed=trimFar;}
  function sky(ctx,w,h){const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,'#111c32');g.addColorStop(.46,'#657b98');g.addColorStop(.6,'#ae998a');g.addColorStop(1,'#142337');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);}
  function mountainFallback(ctx,p){
    const key=[p.width,p.height,p.quality,p.ridge,p.sun].join(':');
    if(key!==fallbackKey){if(fallbackPlate)fallbackPlate.width=fallbackPlate.height=1;fallbackPlate=document.createElement('canvas');fallbackPlate.width=p.width;fallbackPlate.height=p.height;drawMountainFallback(fallbackPlate.getContext('2d'),p);fallbackKey=key;}
    ctx.drawImage(fallbackPlate,0,0,p.width,p.height);
  }
  function drawMountainFallback(ctx,p){
    // The same sampled height field, projected in depth order. Coarser material
    // and clouds than the depth-tested WebGL path; fallback is exposed in inspect.
    const w=p.width,h=p.height;sky(ctx,w,h);const step=[1.8,1.3,1][Math.round(clamp(p.quality,0,2))];
    for(let z=-84;z<10;z+=step*1.8)for(let x=-42;x<42;x+=step){
      const points=[[x,z],[x+step,z],[x+step,z+step*1.8],[x,z+step*1.8]].map(([a,b])=>{
        const yy=height(a,b)*(p.ridge||1),d=18-b;return[w*.5+(a-1.5)/d*h*.86,h*.5-(yy-8.3)/d*h*.86];});
      const y=height(x,z),slope=(height(x+.2,z)-height(x-.2,z))/.4,snow=y>9&&Math.abs(slope)<1.8,lit=clamp(.44-slope*.18,.12,.85),fog=clamp((-z-20)/130);
      ctx.fillStyle=snow?`rgb(${120+lit*100-fog*25},${140+lit*95-fog*25},${163+lit*80-fog*15})`:`rgb(${24+lit*66+fog*36},${35+lit*63+fog*36},${56+lit*63+fog*36})`;
      ctx.beginPath();points.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.closePath();ctx.fill();
    }
  }
  function alpine(ctx,p){
    sky(ctx,p.width,p.height);if(!prepare()){mountainFallback(ctx,p);return;}
    try{const q=Math.round(clamp(p.quality,0,2));loadMesh(q,(p.effectsQuality??q)<q);const scale=Math.min(devicePixelRatio||1,[1,1.2,1.5][q],1920/p.width,1200/p.height);
      const w=Math.max(2,Math.round(p.width*scale)),h=Math.max(2,Math.round(p.height*scale));if(gpuCanvas.width!==w||gpuCanvas.height!==h){gpuCanvas.width=w;gpuCanvas.height=h;}
      gl.viewport(0,0,w,h);gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER,vertexBuffer);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);
      for(const[name,offset]of[['aPosition',0],['aNormal',12]]){const at=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,3,gl.FLOAT,false,24,offset);}
      gl.uniform2f(uniforms.uResolution,w,h);gl.uniform1f(uniforms.uTime,time);gl.uniform1f(uniforms.uRidge,p.ridge||1);
      gl.uniform1f(uniforms.uLow,p.features?.low||0);gl.uniform1f(uniforms.uMid,p.features?.mid||0);gl.uniform1f(uniforms.uSun,p.sun??.35);gl.uniform1f(uniforms.uCloud,p.cloud??.8);
      const burst=p.bursts?.filter(e=>e.scene==='alpine_frost').at(-1),age=burst?clamp((p.now-burst.born)/1000,0,5):5;
      gl.uniform1f(uniforms.uGap,burst&&!p.reduced?(1-Math.exp(-age*6))*Math.exp(-age*.9):0);gl.uniform2f(uniforms.uClick,burst?burst.x/p.width:.5,burst?burst.y/p.height:.7);
      const timer=window.SceneGpuTiming,query=timer?.begin(gl,'霜脊山体网格');
      try{gl.drawElements(gl.TRIANGLES,indexCount,gl.UNSIGNED_SHORT,0);}finally{timer?.end(query);}
      ctx.drawImage(gpuCanvas,0,0,p.width,p.height);
    }catch(error){failed=String(error.message);mountainFallback(ctx,p);}
  }
  function prepareInk(){
    if(ink)return;ink=inkField();inkCanvas=document.createElement('canvas');inkCanvas.width=ink.w;inkCanvas.height=ink.h;inkImage=inkCanvas.getContext('2d').createImageData(ink.w,ink.h);
    // Readable composition on the first frame; simulation refines these broad
    // side strokes without clearing them on every transient or track change.
    for(let k=0;k<80;k++){const t=k/79;ink.inject(.245-.035*Math.sin(t*6.283+.6),.15+t*.70,.029,.23);ink.inject(.88-.027*Math.sin(t*6.283+.6),.08+t*.53,.023,.17);
      if(t>.32&&t<.78)ink.inject(.25+(t-.32)*.20,.18+t*.67,.016,.20);}
    paper=document.createElement('canvas');paper.width=1024;paper.height=640;const c=paper.getContext('2d'),image=c.createImageData(1024,640);
    for(let i=0;i<1024*640;i++){
      const x=(i%1024)/1024,y=Math.floor(i/1024)/640;
      const lamp=7*Math.exp(-((x-.17)**2+(y-.14)**2)*3.1),shadow=(x*.64+y*.36)*14;
      const v=hash(i)*9+shadow-lamp;
      image.data.set([240-v,234-v,220-v*.83,255],i*4);
    }
    c.putImageData(image,0,0);
    c.strokeStyle='rgba(130,116,88,.055)';c.lineWidth=.5;
    for(let i=0;i<2300;i++){const x=hash(i+55)*1024,y=hash(i+66)*640;c.beginPath();c.moveTo(x,y);c.lineTo(x+3+hash(i+95)*12,y+hash(i+200)*2-1);c.stroke();}
  }
  function createBrushPaths(){
    const body=new Path2D(),flecks=new Path2D(),breaks=new Path2D();
    const center=t=>-.048*Math.sin(t*6.283+.6)+.004*Math.sin(t*21);
    const width=t=>(.007+.035*Math.sin(t*Math.PI)**.65)*(.88+noise(t*22,2)*.14+hash(Math.floor(t*110)+42)*.025);
    body.moveTo(center(0)-width(0),-.48);
    for(let i=1;i<=120;i++){const t=i/120;body.lineTo(center(t)-width(t),t*.96-.48);}
    for(let i=120;i>=0;i--){const t=i/120;body.lineTo(center(t)+width(t),t*.96-.48);}body.closePath();
    // Two tapered branch streams. Jagged silhouettes are cached once and do
    // not turn into a new gradient or thousands of point objects each frame.
    for(const[sign,start]of[[1,.47],[-1,.72]]){
      for(let side=-1;side<=1;side+=2)for(let k=0;k<=48;k++){
        const t=side<0?k/48:1-k/48,x=center(start)+sign*t*.12,y=start*.96-.48+t*.18;
        const d=(1-t)*(.012+hash(k+188)*.006)*side;if(side<0&&k===0)body.moveTo(x,y+d);else body.lineTo(x,y+d);
      }body.closePath();
    }
    for(let i=0;i<700;i++){const t=hash(i+803),s=hash(i+827)>.5?1:-1,x=center(t)+s*width(t)*(1+hash(i+101)*.4),y=t*.96-.48,size=.0006+hash(i+211)*.0018;flecks.rect(x,y,size,size*.65);}
    for(let i=0;i<140;i++){const t=hash(i+492),x=center(t)+(hash(i+899)-.5)*width(t)*1.55,y=t*.96-.48;breaks.rect(x,y,.0004+hash(i+802)*.0008,.001+hash(i+237)*.009);}
    return{body,flecks,breaks};
  }
  function brush(ctx,w,h,x,y,scale,opacity,dry=false){
    brushPaths ||= createBrushPaths();ctx.save();ctx.translate(x*w,y*h);ctx.scale(scale*w,scale*h);ctx.fillStyle=`rgba(24,28,28,${opacity})`;
    ctx.fill(brushPaths.body);ctx.globalAlpha=.65;ctx.fill(brushPaths.flecks);
    if(dry){ctx.globalAlpha=.36;ctx.fillStyle='#e8dfc9';ctx.fill(brushPaths.breaks);}ctx.restore();
  }
  function inkRender(ctx,p,dt){
    prepareInk();const f=p.features||{},night=(p.paper??0)>.5,w=p.width,h=p.height;
    if(generation!==f.generation){generation=f.generation;grainLastEvent=f.eventSequence||0;interactionBorn=-1;}
    if(p.pace>0){accumulator+=dt*p.pace*(p.reduced?.2:1);let steps=0;
      while(accumulator>=1/30&&steps<2){accumulator-=1/30;steps++;inkSteps++;
        if(f.playing&&inkSteps%12===0){const drift=Math.sin(time*.18);ink.inject(.245+drift*.02,.46+Math.sin(time*.1)*.07,.028,.028*(.3+(f.low||0))*(p.ink||1));}
        ink.step({diffusion:.075*(p.diffusion??.8),dryRate:(f.playing?.004:.02)/(1+(p.wet??1)),speed:f.playing?.24+(f.mid||0)*.4:.035});
      }accumulator=Math.min(accumulator,1/30);
    }
    if(f.playing&&f.eventSequence!==grainLastEvent){grainLastEvent=f.eventSequence;
      if((f.onsetConfidence||0)>.35&&p.pace>0&&!p.reduced)ink.inject(.22+hash(grainLastEvent+42)*.07,.22+hash(grainLastEvent+53)*.49,.012,clamp(f.onset)*.16);
    }
    const burst=p.bursts?.filter(b=>b.scene==='ink_wash').at(-1);
    if(burst&&burst.born!==interactionBorn&&p.pace>0&&!p.reduced){interactionBorn=burst.born;ink.inject(burst.x/w,burst.y/h,.018,.55);}
    if(night){ctx.fillStyle='#181c20';ctx.fillRect(0,0,w,h);ctx.globalAlpha=.055;ctx.drawImage(paper,0,0,w,h);ctx.globalAlpha=1;}
    else ctx.drawImage(paper,0,0,w,h);
    const wet=ink.wet(),dry=ink.dry,pixels=inkImage.data;
    for(let i=0;i<wet.length;i++){const density=clamp((wet[i]*.8+dry[i])*(p.ink??1));pixels[i*4]=night?170:28;pixels[i*4+1]=night?177:30;pixels[i*4+2]=night?174:29;pixels[i*4+3]=Math.min(225,density*255);}
    inkCanvas.getContext('2d').putImageData(inkImage,0,0);ctx.imageSmoothingEnabled=true;ctx.drawImage(inkCanvas,0,0,w,h);
    // High resolution silhouette, wet halo and fixed dry-brush interruptions
    // are composed independently of the small simulation grid.
    if(night)ctx.globalCompositeOperation='screen';
    const width=(.82-(p.space??.6)*.42),breath=p.pace>0?(f.low||0)*.018:0;
    brush(ctx,w,h,.245,.50,(width+breath)*1.25,night?.40:.62,true);brush(ctx,w,h,.88,.34,width*.98,night?.25:.45,true);
    ctx.globalCompositeOperation='source-over';
  }
  function render(ctx,scene,p){
    if(!supportedScenes.includes(scene)||!(p.width>0&&p.height>0))return false;
    if(active!==scene){active=scene;last=null;time=sceneClocks.get(scene)||0;}
    const dt=last===null?0:clamp((p.now-last)/1000,0,.05);last=p.now;time+=dt*clamp(p.pace??.6,0,2)*(p.reduced?.2:1);
    sceneClocks.set(scene,time);
    ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
    if(scene==='alpine_frost')alpine(ctx,p);
    else if(scene==='basalt_ember')root.BasaltScene.render(ctx,p,ensureSurface());
    else if(scene==='bamboo_dawn')root.BambooScene.render(ctx,p,ensureSurface());
    else inkRender(ctx,p,dt);
    ctx.restore();return true;
  }
  function particles(ctx,type,p){
    if(type==='cooling_scales'){root.BasaltScene.renderParticles(ctx,p);return;}
    if(type==='bamboo_leaves'){root.BambooScene.renderParticles(ctx,p);return;}
    const dt=crystalLast===null?0:clamp((p.now-crystalLast)/1000,0,.05);crystalLast=p.now;
    const speed=clamp(p.speed??1,0,2)*(p.reduced?.2:1)*(p.pace===0?0:1);crystalTime+=dt*speed;
    if(poolTrack!==p.features?.trackId){poolTrack=p.features?.trackId;for(const g of grains){g.age=g.life;g.alpha=0;}}
    if(type==='frost_needles'){
      const count=[12,32,64][Math.round(clamp(p.quality,0,2))]*clamp(p.density,0,1)*(p.reduced?.55:1);
      ctx.save();ctx.globalCompositeOperation='source-over';
      for(let i=0;i<crystals.length;i++){const c=crystals[i];c.alpha=window.AudioVisualFeatures.follow(c.alpha,i<count?1:0,dt,.5,.5);if(c.alpha<.01)continue;
        if(speed>0){c.x+=dt*speed*(.003+c.z*.005);c.y-=dt*speed*.006;if(c.x>1.04)c.x=-.04;if(c.y<-.04)c.y=1.04;c.age+=dt*speed;}
        const x=c.x*p.width,y=c.y*p.height;if(p.safeRects?.some(r=>x>r.x&&x<r.right&&y>r.y&&y<r.bottom))continue;
        const edge=clamp(Math.min(c.x,1-c.x,c.y,1-c.y)*15),len=(2+c.z*5)*(p.size??1),angle=c.phase+crystalTime*.08;
        const highlight=Math.pow(Math.max(0,Math.cos(angle+1.3)),18)*(i%7===0?.2+(p.features?.high||0)*.5:.08)*(p.crystal??1);
        ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=c.alpha*edge*(.18+c.z*.18+highlight)*p.intensity;
        ctx.fillStyle='#a9becd';ctx.beginPath();ctx.moveTo(-len,0);ctx.lineTo(-len*.3,-len*.23);ctx.lineTo(len*.8,-len*.14);ctx.lineTo(len,0);ctx.lineTo(len*.3,len*.2);ctx.closePath();ctx.fill();
        ctx.strokeStyle='#edf6ff';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(-len*.8,0);ctx.lineTo(len*.7,0);ctx.stroke();ctx.restore();
      }ctx.restore();
    }else if(type==='ink_granules'){
      // Material effect has no floating fallback on unrelated scenes.
      if(active!=='ink_wash'||!ink)return;
      const budget=[24,64,128][Math.round(clamp(p.quality,0,2))]*clamp(p.density,0,1)*(p.reduced?.6:1);
      if(speed>0&&dt>0&&p.features?.playing){for(let k=0;k<3;k++){
        const i=(grainCursor++)%grains.length,g=grains[i];if(i>=budget||g.age<g.life)continue;
        const x=hash(grainCursor+50),y=hash(grainCursor+83),d=ink.sample(x,y),grad=Math.abs(ink.sample(x+.012,y)-ink.sample(x-.012,y))+Math.abs(ink.sample(x,y+.012)-ink.sample(x,y-.012));
        if(d>.025&&grad>.035){g.x=x;g.y=y;g.age=0;g.alpha=.12+(p.features.high||0)*.24;}
      }}
      ctx.save();ctx.globalCompositeOperation='source-over';ctx.fillStyle=p.paper>.5?'#929990':'#252c2c';
      for(let i=0;i<grains.length;i++){const g=grains[i];if(g.age>=g.life)continue;if(speed>0)g.age+=dt*speed;const x=g.x*p.width,y=g.y*p.height;
        if(p.safeRects?.some(r=>x>r.x&&x<r.right&&y>r.y&&y<r.bottom))continue;
        ctx.globalAlpha=g.alpha*(1-g.age/g.life)*p.intensity*(i<budget?1:Math.exp(-g.age*3));ctx.fillRect(x,y,g.size*(p.size??1),g.size*.7*(p.size??1));
        if(g.age>=g.life&&speed>0)ink.dry[Math.floor(g.y*(ink.h-1))*ink.w+Math.floor(g.x*(ink.w-1))]=clamp(ink.dry[Math.floor(g.y*(ink.h-1))*ink.w+Math.floor(g.x*(ink.w-1))]+.016);
      }ctx.restore();
    }
  }
  function suspend(){last=null;crystalLast=null;accumulator=0;active=null;root.BasaltScene.suspend();root.BambooScene.suspend();}
  function leaveBasalt(){
    if(active!=='basalt_ember')return;
    active=null;last=null;root.BasaltScene.suspend();
  }
  function leaveBamboo(){
    if(active!=='bamboo_dawn')return;
    active=null;last=null;root.BambooScene.suspend();
  }
  function destroy(){root.BasaltScene.destroy();root.BambooScene.destroy();if(gl){if(program)gl.deleteProgram(program);if(vertexBuffer)gl.deleteBuffer(vertexBuffer);if(indexBuffer)gl.deleteBuffer(indexBuffer);}
    if(gpuCanvas){gpuCanvas.removeEventListener('webglcontextlost',contextLost);gpuCanvas.removeEventListener('webglcontextrestored',contextRestored);gpuCanvas.width=gpuCanvas.height=1;}
    gl?.getExtension('WEBGL_lose_context')?.loseContext();gl=gpuCanvas=program=vertexBuffer=indexBuffer=null;ink=inkCanvas=inkImage=paper=null;if(fallbackPlate)fallbackPlate.width=fallbackPlate.height=1;fallbackPlate=null;fallbackKey='';brushPaths=null;sceneClocks.clear();failed='';lost=false;level=-1;suspend();}
  function inspect(){
    const basalt=root.BasaltScene.inspect(),bamboo=root.BambooScene.inspect();
    const valley=active==='basalt_ember',forest=active==='bamboo_dawn',webgl=valley?basalt.mode==='webgl':forest?bamboo.mode==='webgl':!!program;
    const renderMode=active==='ink_wash'?'Canvas 2D 湿墨密度与沉积近似':valley
      ?(webgl?'WebGL 玄武岩与熔岩河床':'Canvas 2D 投影地形')
      :forest?(webgl?'WebGL 竹林与石径网格':'Canvas 2D 竹林投影'):(webgl?'WebGL 高度场网格':'Canvas 2D 简化高度场');
    return {active,time,webgl,lost,renderMode,error:(valley&&(basalt.error||basalt.fallbackReason))||(forest&&bamboo.failure)||failed||null,
      contexts:gl?1:0,programs:Number(Boolean(program))+(basalt.programs||0)+(bamboo.programs||0),
      triangles:valley?basalt.triangles||0:forest?bamboo.triangles||0:indexCount/3,quality:valley?basalt.quality:forest?bamboo.tier:level,
      inkResolution:ink?[ink.w,ink.h]:null,inkBytes:ink?.bytes||0,inkSteps,
      pools:{crystals:crystals.length,grains:grains.length,scales:basalt.pool,bambooLeaves:bamboo.pool},basalt,bamboo,raf:0};
  }
  root.NextScenes={prepare,render,renderParticles:particles,suspend,destroy,leaveBasalt,leaveBamboo,surface:()=>gpuCanvas,
    basaltReady:()=>root.BasaltScene.frameReady(),
    bambooReady:()=>root.BambooScene.frameReady(),
    interact:(x,y,now,direction)=>active==='basalt_ember'?root.BasaltScene.interact(x,y,now):
      active==='bamboo_dawn'&&root.BambooScene.interact(x,y,now,direction),
    supported:s=>supportedScenes.includes(s),inspect,...core};
})(typeof window==='object'?window:globalThis);

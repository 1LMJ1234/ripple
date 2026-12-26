(function(root){
  'use strict';
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));
  const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
  const mix=(a,b,t)=>a+(b-a)*t;
  function noise(x,z){const a=Math.floor(x),b=Math.floor(z),u=x-a,v=z-b,s=u*u*(3-2*u),t=v*v*(3-2*v);
    return mix(mix(hash(a+b*83),hash(a+1+b*83),s),mix(hash(a+(b+1)*83),hash(a+1+(b+1)*83),s),t);}
  // A warped divide with asymmetric cirques. Neighbouring spurs share the
  // same drainage direction instead of forming parallel vertical grooves.
  const bell=x=>Math.exp(-x*x);
  const fold=(x,z)=>1-Math.abs(2*noise(x,z)-1);
  function height(x,z){
    const erosion=noise(x*.12+5.3,z*.083+3.1)-.5;
    const bend=2.13*erosion+.287*Math.sin(z*.51+x*.33);
    const s=x+bend;
    const divide=-27+Math.sin(s*.091)*5.6+3.7*(noise(s*.161,9.32)-.5);
    const dz=z-divide;
    const summit=7.3+12.74*bell((s-9.38)/6.73)+6.11*bell((s+18.3)/8.1)+8.6*bell((s-28.)/5.7)
      +2.08*fold(s*.29,6.7)+1.51*fold(s*.11+2.17,39.);
    const main=summit*Math.exp(-Math.pow(Math.abs(dz)/(dz>0?9.47:12.2),1.22));
    const spurX=s+.38*dz;
    const spur=(1.33+4.32*fold(spurX*.107,dz*.042))*(.62+.63*fold(s*.213,dz*.12));
    const relief=main+spur*bell((dz-6.7)/7.14);
    const distance=(11.5+8.5*fold(s*.065,3.71)+1.21*fold(s*.36,47.7))*bell((z+57-8.27*Math.cos(s*.056))/9.2);
    const foothill=(1.25+4.2*clamp(Math.abs(x)/24))*bell((z-1.68)/8.5);
    const ground=foothill+.46*fold(s*.89,z*.52)+1.28*fold(s*.23,z*.238);
    const strata=fold(s*.44+z*.172,z*.192)+.38*fold(s*.92,z*.63);
    return .46+Math.max(relief,distance,ground)+strata*(.35+.058*main)+.36*erosion;
  }
  function mesh(cols,rows,farScale=1){
    const nearRows=Math.ceil(rows*.54),sourceFar=rows-nearRows;
    const farRows=sourceFar?Math.max(1,Math.round(sourceFar*farScale)):0;
    const gridRows=nearRows+farRows,stride=(cols+1)*6;
    const vertices=new Float32Array(stride*(gridRows+1)),indices=new Uint16Array(cols*gridRows*6);
    const shadow=new Float32Array((cols+1)*(gridRows+1)*2);
    let k=0;
    // Spend vertices in the foreground and under the main peaks. The width
    // expands with depth so the high ridge never ends at a screen edge.
    function sampleRow(row,buffer,offset){
      const z=13-109*Math.pow(row/rows,1.19),d=18-z;
      for(let i=0;i<=cols;i++){
        const x=d*(.03+1.392*(2*i/cols-1));
        buffer[offset]=x;buffer[offset+1]=height(x,z);buffer[offset+2]=z;offset+=6;
      }
    }
    for(let j=0;j<=gridRows;j++){
      const row=j<=nearRows?j:nearRows+(j-nearRows)*sourceFar/farRows;
      sampleRow(row,vertices,j*stride);
    }
    // Keep the original neighbours of the two shared rows for lighting.
    // Dropping distant rows must not make the foreground or skyline flash.
    const seam=farRows===sourceFar?null:new Float32Array(stride*2);
    if(seam){
      sampleRow(nearRows+1,seam,0);
      sampleRow(rows-1,seam,stride);
    }
    // Central differences use the resident samples. The z tangent also
    // changes x on this perspective grid; remove that component first.
    for(let j=0;j<=gridRows;j++)for(let i=0;i<=cols;i++){
      const v=j*stride+6*i,l=i>0?v-6:v,r=i<cols?v+6:v;
      const back=seam&&j===gridRows?seam:vertices,front=seam&&j===nearRows?seam:vertices;
      const a=back===seam?stride+6*i:(j>0?v-stride:v);
      const b=front===seam?6*i:(j<gridRows?v+stride:v);
      const dx=(vertices[r+1]-vertices[l+1])/(vertices[r]-vertices[l]);
      const dz=(back[a+1]-front[b+1]-dx*(back[a]-front[b]))/(back[a+2]-front[b+2]);
      const inv=1/Math.hypot(dx,1,dz);
      vertices[v+3]=-dx*inv;vertices[v+4]=inv;vertices[v+5]=-dz*inv;
      // Store the local horizon on either side in slope units, so moving
      // dawn light can cast ridge shadows without rebuilding the geometry.
      const stepX=(vertices[r]-vertices[l])/(i>0&&i<cols?2:1);
      const index=v/3;
      let west=0,east=0;
      for(let d=1;d<=33;d+=d<5?1:d<15?2:4){
        const invDist=1/(d*stepX);
        if(d<=i)west=Math.max(west,(vertices[v-6*d+1]-vertices[v+1])*invDist);
        if(i+d<=cols)east=Math.max(east,(vertices[v+6*d+1]-vertices[v+1])*invDist);
      }
      shadow[index]=west;shadow[index+1]=east;
      if(j<gridRows&&i<cols){
        const base=v/6,far=base+cols+1;
        indices.set([base,base+1,far,base+1,far+1,far],k);k+=6;
      }
    }
    return{vertices,indices,shadow,cols,rows:gridRows};
  }
  // Software projection of the same height field. Each camera ray runs
  // near to far. Only a ridge above the previous silhouette can cover sky.
  // Store the lit faces separately so moving cloud shadows need no new mesh.
  function alpinePlate({width:w,height:h,sun=.35,ridge=1,cloud=.8,quality=1}) {
    const pixels=new Uint8ClampedArray(w*h*4);
    const light=new Uint8ClampedArray(w*h*4);
    const sunX=.084+.824*sun, sunY=.29+.084*Math.abs(sun-.5);
    const side=(sun*2-1)*2.4;
    const invLight=1/Math.hypot(side,.29,.47);
    const horizon=Math.ceil(h*.70);
    const cols=Math.min(246,Math.ceil(w/4)+6);
    const rows=[55,79,104][quality];
    // A small periodic noise table is independent of viewport and device DPR.
    const field=Float32Array.from({length:4096},(_,i)=>hash(i+741));
    const sample=(x,y)=>{
      const a=Math.floor(x),b=Math.floor(y),t=x-a,v=y-b;
      const left=a&63,right=(a+1)&63,top=(b&63)<<6,base=((b+1)&63)<<6;
      return mix(mix(field[top+left],field[top+right],t),mix(field[base+left],field[base+right],t),v);
    };
    const dists=new Float32Array(rows+1);
    const ground=new Float32Array((cols+1)*(rows+1));
    const exposure=new Float32Array(ground.length);
    const slope=new Float32Array(ground.length);
    const stride=cols+1;
    for(let row=0;row<=rows;row++){
      const d=dists[row]=6+99*Math.pow(row/rows,1.39);
      for(let x=0;x<=cols;x++){
        const screen=(x/cols-.5)*w/h;
        ground[row*stride+x]=height(d*(screen/.86-.094),18-d)*ridge;
      }
    }
    for(let row=0;row<=rows;row++){
      const d=dists[row],front=Math.max(0,row-1),back=Math.min(rows,row+1);
      for(let x=0;x<=cols;x++){
        const i=row*stride+x,k=(x/cols-.5)*w/h/.86-.094;
        const dx=(ground[i+(x<cols?1:0)]-ground[i-(x>0?1:0)])*.86*h*cols/(d*w*(x&&x<cols?2:1));
        const dz=(ground[front*stride+x]-ground[back*stride+x])/(dists[back]-dists[front])+dx*k;
        const ny=slope[i]=1/Math.hypot(dx,1,dz);
        exposure[i]=clamp((.29-dx*side+dz*.47)*ny*invLight);
      }
    }
    for(let x=0;x<w;x++){
      const u=(x+.5)/w,sx=u*cols,ix=Math.floor(sx),f=sx-ix;
      const offset=(u-sunX)*w/h;
      let top=horizon,prevY=h,prevLit=0,prevSlope=0,prevZ=0;
      for(let row=0;row<=rows&&top>0;row++){
        const i=row*stride+ix,a=mix(ground[i],ground[i+1],f);
        const lit=mix(exposure[i],exposure[i+1],f),n=mix(slope[i],slope[i+1],f);
        const sy=h*(.527+.86*(8.3-a)/dists[row]);
        const edge=Math.max(0,Math.round(sy));
        if(edge<top){
          const depth=clamp((dists[row]-28)/81);
          for(let y=edge;y<top;y++){
            const q=clamp((y+.5-sy)/Math.max(.01,prevY-sy));
            const alt=mix(a,prevZ,q),v=(y+.5)/h,world=u*w/h;
            const r=sample(world*26+v*11,v*23);
            const strata=sample(world*41+r*.7,v*12+r*.8);
            const joint=sample(world*134+strata*1.4-v*32+(r-.5)*5.2,v*39+r*2.2);
            const grain=sample(world*327+v*57+strata*3,v*116+joint*.9);
            const relief=(r-.5)*.18+(strata-.5)*.34+(joint-.5)*.34+(grain-.5)*.27;
            const steep=clamp(mix(n,prevSlope,q)+relief);
            const ice=clamp((alt-6.7+relief*4)/4.8)*clamp((steep-.34)*2.35+clamp((alt-13)*.1)*.49);
            const ray=clamp(mix(lit,prevLit,q)+relief*.51);
            const glaze=clamp((alt-8)*.14)*ray;
            const rock=28+18*steep+16*relief+11*ray;
            const value=rock+ice*(51+58*steep+23*ray);
            const vapor=sample(world*8+89,v*39+r+grain*.3);
            const mist=clamp((v-.38-cloud*.095-(vapor-.5)*.125-(r-.5)*.07)*11);
            const bank=clamp(1-Math.abs(v-.56+.085*(cloud-.8)+(vapor-.5)*.11+(r-.5)*.08)*11);
            const fog=clamp((depth*.48+.105+mist*.11+bank*.71*clamp(cloud*1.45))*
              (.58+.42*clamp((dists[row]-19)/22)),0,.92);
            const warm=bell(offset*3.8)*clamp(1.32-v);
            const at=(y*w+x)*4;
            pixels[at]=mix(value*.89+glaze*92,value*.1+145+49*warm+15*vapor,fog);
            pixels[at+1]=mix(value*1.02+6+glaze*38,157+29*warm+17*vapor,fog);
            pixels[at+2]=mix(value+30+glaze*4,181+16*vapor,fog);
            pixels[at+3]=255;
            light[at]=255;light[at+1]=216;light[at+2]=164;
            light[at+3]=Math.round(glaze*(1-fog)*(100+ice*55));
          }
          top=edge;
        }
        prevY=sy;prevLit=lit;prevSlope=n;prevZ=a;
      }
      for(let y=0;y<top;y++){
        const v=y/h,at=(y*w+x)*4,dist=offset*offset+(v-sunY)*(v-sunY);
        const haze=clamp(v*2.55);
        const t=sample(u*4.8,7+v*19+u*1.1);
        const streak=sample(u*13+1.9,19+v*72+u*4.1+t*1.8)*.74+sample(u*76+v*8,v*143+u*7.4)*.26;
        const dusk=clamp((.6*t+.4*streak-.37)*2.36)*cloud;
        const halo=Math.exp(-dist*10)*.69+Math.exp(-dist*233)*.67+clamp((.00049-dist)*9800)*1.4;
        pixels[at]=18+153*haze+136*halo-56*dusk+6*streak;
        pixels[at+1]=47+105*haze+123*halo-48*dusk;
        pixels[at+2]=74+76*haze+86*halo-35*dusk;
        pixels[at+3]=255;
      }
    }
    return {width:w,height:h,pixels,light};
  }
  const core={height,mesh,hash,alpinePlate};
  if(typeof module==='object'&&module.exports){module.exports=core;return;}
  if(typeof document==='undefined'){
    root.onmessage=event=>{
      if(event.data.type==='plate'){
        const data=alpinePlate(event.data.params);
        root.postMessage(data,[data.pixels.buffer,data.light.buffer]);
        return;
      }
      const data=mesh(...event.data);
      root.postMessage(data,[data.vertices.buffer,data.indices.buffer,data.shadow.buffer]);
    };
    return;
  }
  const supportedScenes=['alpine_frost','bamboo_dawn','dusk_beacon'];
  let gl=null,gpuCanvas=null,program=null,vertexBuffer=null,indexBuffer=null,horizonBuffer=null,indexCount=0,level=-1,failed='',lost=false;
  let active=null,last=null,time=0;
  const sceneClocks=new Map();
  // Accumulate displacement once per world (never per pass or particle).
  // A band controls velocity, so removing it cannot snap the surface back.
  const currents=new Map();
  function advanceCurrent(scene,dt,p){
    let current=currents.get(scene);
    if(!current){current={deep:0,wind:0,fine:0,bank:0};currents.set(scene,current);}
    const m=p.material;
    if(!p.reduced&&p.features.playing){
      const step=dt*clamp(p.pace??.6,0,2);
      current.deep+=step*m.bass;
      current.wind+=step*m.voice;
      current.fine+=step*m.air;
      current.bank+=step*m.swell;
    }
    return current;
  }
  const still={bass:0,voice:0,air:0,swell:0,phrase:0,energy:0};
  function materialFrame(p){
    const score=p.reduced||p.pace===0||!p.features?.playing?still:root.ScenePulse?.material?.()||still;
    // Only transport and sustained material controls enter a landscape.
    const {playing,trackId,generation,passage}=p.features||{};
    const features={playing,trackId,generation,passage,low:score.bass,mid:score.voice,high:score.air};
    // The passage signal is already eased on the playback clock. Keep its
    // shape still between notes and through a pause, even as the wind settles.
    const crest=p.reduced||p.pace===0?0:clamp(p.crest??root.ScenePulse?.material?.()?.crest);
    const story=p.reduced||p.pace===0?null:p.story;
    // These are signed offsets, already damped on media time. They do not
    // advance the scene's current, so pause and repeated draws keep the pose.
    const groove=p.reduced||p.pace===0?null:p.groove;
    return {...p,features,material:score,crest,story,groove};
  }
  let fallbackPlate=null,snowPlate=null,fallbackKey='',alpineMirror=null,mirrorWidth=0,mirrorHeight=0;
  const uniforms={},crystals=Array.from({length:64},(_,i)=>({x:hash(i+20),y:hash(i+160),z:hash(i+260),phase:hash(i+400)*6.283,alpha:0,age:hash(i+780)*8}));
  let crystalLast=null,crystalTime=0;
  const vertex=`#version 300 es
    precision highp float;
    in vec3 aPosition,aNormal;
    in vec2 aHorizon;
    uniform vec2 uResolution;
    uniform float uTime,uRidge,uSky;
    uniform vec4 uPath;
    out vec3 vWorld,vNormal;
    out vec2 vHorizon;
    void main(){
      if(uSky>.5){
        vec2 clip=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
        gl_Position=vec4(clip,.99999,1.);
        vWorld=vec3(clip,.0);vNormal=vec3(.0,1.,.0);vHorizon=vec2(.0);return;
      }
      vec3 p=aPosition;
      // The ice has a broad, gently sloping bed and eroded banks. Use
      // one world-space winding line for the mesh and the exposed ice.
      float course=p.x-.24*p.z-1.8-2.62*sin(p.z*.36);
      float bank=(1.-smoothstep(1.43,3.74,abs(course)))*smoothstep(-21.,-10.,p.z);
      p.y=mix(p.y,2.45-.081*p.z+.043*p.y,bank*min(1.,uPath.z*1.54));
      p.y*=uRidge;
      vWorld=p;
      vNormal=normalize(aNormal/vec3(1.,uRidge,1.));
      vHorizon=aHorizon*uRidge;
      vec3 eye=vec3(sin(uTime*.017)*.5,8.3,18.),target=vec3(-4.7,9.86,-32.);
      vec3 f=normalize(target-eye),r=normalize(cross(f,vec3(0,1,0))),up=cross(r,f),d=p-eye;
      float z=dot(d,f),far=178.,near=.2;
      vec3 view=vec3(dot(d,r),dot(d,up),z);
      gl_Position=vec4(view.x*1.72/(uResolution.x/uResolution.y),view.y*1.72,((far+near)/(far-near))*z-2.*far*near/(far-near),z);
    }`;
  const fragment=`#version 300 es
    precision highp float;
    in vec3 vWorld,vNormal;
    in vec2 vHorizon;
    uniform float uTime,uLow,uMid,uSun,uCloud,uGap,uSky,uCrest;
    uniform vec3 uGroove;
    uniform sampler2D uAlpine;
    uniform vec2 uSnow;
    uniform vec4 uPath;
    uniform vec2 uClick,uResolution;
    out vec4 outColor;
    const vec3 sunrise=vec3(1.,.571,.291);
    float sat(float x){return clamp(x,0.,1.);}
    float gauss(float x){return exp(-x*x);}
    float hash(vec2 q){
      vec3 p=fract(q.xyx*vec3(.1031,.11369,.13787));
      p+=dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                 mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    float fbm(vec2 p){
      const mat2 m=mat2(1.79,1.14,-1.14,1.79);
      float f=noise(p)*.535;
      p=m*p-2.3;f+=noise(p)*.266;
      p=m*p+5.1;f+=noise(p)*.132;
      p=m*p;return f+noise(p)*.067;
    }
    vec3 sky(vec2 uv,float gap){
      vec2 delta=uv-vec2(.084+.824*uSun,.71-.084*abs(uSun-.5));
      delta.x*=uResolution.x/uResolution.y;
      float distance=length(delta);
      float time=uTime*.007+uMid*.073+uGroove.y*.083;
      float upper=fbm(uv*vec2(3.54,10.845)+vec2(-time,.412));
      float filaments=fbm(uv*vec2(8.14,41.4)+vec2(time+uSnow.x*.086,.721*upper));
      float clouds=smoothstep(.41,.72,.61*upper+.48*filaments);
      float altitude=smoothstep(.441,1.028,uv.y);
      vec3 base=mix(vec3(.74,.387,.196),vec3(.005,.048,.108),smoothstep(.01,.85,altitude));
      base+=sunrise*(.354*gauss(distance*2.9)+.323*gauss(distance*11.42));
      vec3 shade=mix(vec3(.187,.103,.166),vec3(.017,.039,.108),altitude);
      shade+=sunrise*(.24+.091*filaments)*gauss(distance*2.5)*(1.-clouds*.71);
      // Wind opens a break in the cloud edge, only on the sunward side.
      float clearing=gauss(distance*2.8)*smoothstep(.27,.72,filaments)*.46;
      // The cloud bank breaks along the ridge. Copper backlight catches
      // the broken edges, leaving the zenith and the shaded faces cool.
      float breakUp=smoothstep(.02,.79,uCrest+.42*filaments-.32*upper)*uCrest;
      float rift=breakUp*gauss((delta.x+.13*upper)*1.88)*gauss((delta.y+.07)*4.2);
      float cover=clouds*(.52+.19*uCloud)*(1.-gap)*(1.-clearing)*(1.-.87*rift);
      base+=vec3(.96,.295,.051)*rift*(.29+filaments*.59);
      shade+=vec3(.513,.138,.075)*breakUp*(1.-clouds*.58)*gauss((delta.y+.03)*4.3);
      base=mix(base,shade,cover);
      base+=vec3(1.,.784,.532)*(1.-cover*.78)*(3.19*(1.-smoothstep(.019,.023,distance))+.52*gauss(distance*21.));
      return base;
    }
    vec3 ranges(vec2 uv,float gap){
      vec3 p=vWorld;
      vec3 eye=vec3(sin(uTime*.017)*.5,8.3,18.);
      vec3 view=normalize(eye-p);
      float distance=length(eye-p);
      vec2 st=vec2(p.x+.29*p.z+.075*p.y,.61*p.y-.22*p.z);
      float strata=fbm(st*vec2(.64,.24));
      float split=fbm(st*vec2(2.7,1.28)+3.32*strata);
      float closeUp=1.-smoothstep(35.,85.,distance);
      float stone=fbm(st*vec2(6.9,3.7)+split*.83);
      float crack=gauss((strata+.37*split-.659)*28.);
      float sediment=gauss((split+.21*stone-.42)*32.);
      // Continuous local slopes follow the geological strata. Screen-space
      // finite differences on tiny cracks would reveal 2-by-2 GPU quads.
      vec3 n=normalize(vNormal);
      // The near ridge faces the camera. Sampling its crags only in x/y
      // stretches the texture across horizontal ledges. Blend two outcrops
      // in world space and attenuate fine seams before they become subpixel.
      float nearRidge=smoothstep(-6.,1.8,p.z);
      float ledge=0.,fracture=0.,scree=.5;
      if(nearRidge>.001){
        vec2 bed=vec2(p.x-.25*p.z,p.z*.77+.45*p.y+.19*p.x);
        vec2 cliff=vec2(p.x+.32*p.y-.21*p.z,p.y+.15*p.x-.17*p.z);
        float shelfWeight=smoothstep(.39,.89,n.y);
        float rake=fbm(bed*vec2(1.55,3.13)+strata*1.78);
        float shale=fbm(cliff*vec2(3.7,7.84)+strata*2.76);
        ledge=mix(shale,rake,shelfWeight);
        vec2 chip=bed*vec2(12.,15.5)+vec2(ledge,split)*2.65;
        scree=noise(chip)*.73+.27*noise(cliff*22.3+stone*1.6);
        float seam=abs(ledge+stone*.15+split*.12-.643);
        fracture=(1.-smoothstep(.014,.061,seam))*(.36+.64*scree);
        float tilt=nearRidge*((ledge-.5)*1.02+(scree-.5)*.46);
        n=normalize(n+vec3(tilt,.42*tilt,-.6*tilt));
      }
      float channels=fbm(st*vec2(1.83,.64)+strata*2.1);
      float slope=(channels-.5)*.92+(split-.5)*.78+(stone-.5)*.41*closeUp;
      n=normalize(n+vec3(slope,(split-.5)*.31,.068*crack));
      float frost=6.81+strata*2.73+crack*1.07;
      float coat=smoothstep(frost-1.4,frost+1.22,p.y)*(1.-sediment*.24);
      float deposit=smoothstep(.43,.89,n.y+.45*(split-.5)+.21*(stone-.5));
      float snow=sat(deposit*coat+smoothstep(13.8,19.7,p.y)*.42);
      float shelf=closeUp*sat(.49+split*.78-stone*.48)*(1.-smoothstep(-5.,9.,-p.z));
      float pocket=smoothstep(.605,.886,n.y+.33*(ledge-.5)+.38*(stone-.5)+.17*(scree-.5));
      snow=sat(snow+mix(shelf*(.021+.28*smoothstep(.53,.94,n.y+stone*.36)),
        (.77*pocket+.097*scree)*(.55+.45*split)*(1.-.54*fracture*(1.-.58*pocket)),nearRidge));
      vec3 rock=mix(vec3(.027,.036,.059),vec3(.144,.144,.181),strata*.58+stone*.34);
      rock*=.52+split*.91;
      rock*=1.-.56*crack-.23*sediment;
      rock*=mix(1.,(.61+ledge*.58+scree*.34)*(1.-.67*fracture),nearRidge);
      vec3 base=mix(rock,vec3(.844,.873,.913),snow);
      float side=uSun*2.-1.;
      vec3 sun=normalize(vec3(side*2.4,.29,-.47));
      float horizon=mix(vHorizon.x,vHorizon.y,smoothstep(-.17,.17,side));
      float shade=1.-smoothstep(.173,.661,horizon*abs(side)*2.6);
      float sunward=sat(dot(sun,n));
      float elevation=smoothstep(5.81,16.29,p.y);
      // The high cloud deck casts a broken shadow onto the exposed ridge.
      vec2 projected=p.xz-sun.xz*(p.y-24.)/sun.y;
      float clear=smoothstep(.32,.70,noise(projected*vec2(.084,.12)+vec2(uTime*.026+uSnow.y*.32+uMid*.11,3.79)));
      float crown=smoothstep(11.,16.,p.y+split*2.);
      float lit=sunward*(.091+.909*shade)*(.127+.873*elevation)
        *mix(.81,1.17+.38*crown,clear);
      vec3 ambient=vec3(.113,.178,.312)*(.29+.71*sat(n.y))*(.857+.29*stone);
      vec3 color=base*(ambient*vec3(.54,.84,.74)+sunrise*lit*1.21);
      float fringe=pow(1.-sat(dot(view,n)),2.4)*smoothstep(8.,15.,p.y);
      float crownRim=fringe*shade*(.31+.69*sunward);
      color+=sunrise*crownRim*(.44+1.26*clear+.58*uCrest);
      color*=.68+.36*fbm(st*vec2(2.45,.68)+strata*5.8);
      color=mix(color,vec3(.041,.079,.107),.44*(1.-snow)*(1.-sunward));
      float thaw=smoothstep(.21,.77,uCrest+.46*clear-.32*strata);
      float grazing=shade*sunward*thaw*uCrest;
      color+=vec3(1.,.36,.095)*grazing*(.18+.42*snow+.13*stone)*(.26+.74*elevation);
      // Alpenglow works its way down the actual relief. At the return the
      // low sun grazes the opposite saddle instead of relighting the face.
      float traverse=uv.x-.084-.824*uSun+.36*(uv.y-.69)+.034*uGroove.y;
      float shelfLight=gauss((traverse-.34*uPath.y+.62*uPath.z)*4.1);
      float sunLine=p.y-15.8+7.3*uCrest-.86*strata+.9*uGroove.x;
      float snowCap=smoothstep(-1.2,1.3,sunLine)*(.31+.69*snow);
      vec3 blush=mix(vec3(.72,.174,.086),vec3(.91,.494,.256),clear);
      color+=blush*shelfLight*snowCap*(.082*uPath.x+.33*uCrest)*(.17+.83*shade);
      float ice=pow(sat(dot(normalize(sun+view),n)),43.);
      float facets=smoothstep(.48,.93,stone*.59+scree*.41);
      color+=vec3(.513,.69,.83)*shade*snow*clear*(ice*.57+.32*facets*(.2+sunward));
      color+=vec3(.513,.69,.83)*ice*shade*(.037+.32*snow);
      color+=sunrise*.09*elevation*shade*gauss((sunward-.93)*4.);
      color+=nearRidge*sunrise*pow(sunward,4.)*shade*(.017+.11*snow)*(.5+scree);
      // Local valley fog and the shaded underside are sampled independently.
      float drift=uTime*.016+uLow*.16+uSnow.y*.09;
      // A cross-wind leans the upper spindrift. Lower air pools in the
      // saddle and climbs one slope as it recedes from the opposite side.
      float shelter=sin(p.x*.28+p.z*.12+drift)*.52+.48;
      drift+=uGroove.y*(.41-.17*shelter);
      float cover=fbm(p.xz*vec2(.139,.087)+vec2(drift,2.13));
      float vapour=fbm(p.xz*.366+vec2(-drift*1.43,.657*cover+uSnow.x*.17));
      vec2 air=uv*vec2(6.1,18.6)+vec2(drift,2.81);
      float billow=fbm(air+cover*.39);
      float rolls=fbm(air*2.4+vec2(.14*drift,billow));
      float fogLevel=1.34+uCloud*4.27+billow*3.51+rolls*1.16
        +1.52*(cover-.5)+.93*(vapour-.5);
      float pass=gauss((uv.x-.51+.11*(rolls-.5))*3.);
      fogLevel+=uCrest*(1.36*(1.-pass)-pass*(4.31+1.85*billow));
      fogLevel+=uGroove.x*(2.76*shelter-1.1)+1.2*uGroove.y*(rolls-.5);
      // Sun reaches the pass first. Leeward flurries deposit a new
      // contour that stays behind while the sun reaches the glacier.
      float movingEdge=uv.x+uv.y*.35+.14*(billow-.48)+uGroove.y*.093;
      float shadowBand=gauss((movingEdge-.12-1.36*uPath.x)*4.35);
      color*=1.-.45*shadowBand*uPath.x*nearRidge;
      float snowLine=(1.-smoothstep(1.1,5.6,p.y-5.8-strata))*smoothstep(3.7,7.4,p.y)*uPath.y;
      color+=vec3(.26,.44,.74)*snowLine*deposit*(.52+.48*stone);
      float streaks=fbm(vec2( .48*st.x-uTime*.42-.49*uGroove.z,(st.y+.37*st.x)*1.73-uTime*.21)+vec2(vapour*2.4,stone+vapour*3.2));
      float plume=gauss((p.x-7.+(13.-p.y)*.28-uPath.y*3.1-1.91*uGroove.z)*.24)
        *smoothstep(3.,9.,p.y)*(1.-smoothstep(18.,23.,p.y));
      color=mix(color,vec3(.87,.81,.69),plume*(.124+uPath.w*.37)*streaks*smoothstep(.22,.91,rolls+.38*stone));
      if(uPath.z>0.){
        float stream=p.x-.24*p.z-1.8-2.62*sin(p.z*.36);
        float close=abs(stream+.34*stone+.43*strata-.36+.26*split);
        float bed=smoothstep(-19.,-10.,p.z)*(1.-smoothstep(.54,1.64,close));
        float gorge=gauss(stream*.23)*smoothstep(-25.,-11.,p.z);
        float shaft=smoothstep(-3.,6.,uPath.z*35.-17.-p.z);
        float vein=gauss((stone+.21*split-.56)*22.);
        float rim=smoothstep(.67,1.43,close);
        float exposed=smoothstep(.28,.83,.21*strata+.54*stone+.35*split+.11*stream);
        vec3 frozen=mix(vec3(.028,.087,.171),vec3(.238,.43,.55),
          .34*vein+.38*rim+.45*exposed+.13*strata);
        frozen+=sunrise*shaft*(.087+ice*.41)*(.48+.8*vein+.8*exposed);
        frozen*=.58+.42*smoothstep(-1.3,.57,stream+split-.45);
        color+=sunrise*.25*gorge*uPath.z*shaft*(.11+sunward);
        color=mix(color,frozen,bed*smoothstep(.04,.77,uPath.z));
        fogLevel-=uPath.z*gorge*6.1;
      }
      float shoulder=gauss((p.y-11.1+1.35*strata)*.42)*gauss((p.x-3.1)*.103);
      float edgeGlow=shoulder*smoothstep(.26,.79,streaks+.17*vapour);
      color+=mix(vec3(.14,.261,.36),sunrise,shade)*edgeGlow*uCrest*(.36+.78*sunward);
      float cloud=(1.-smoothstep(fogLevel-1.73,fogLevel+.8,p.y))*smoothstep(1.,12.,-p.z);
      cloud*=smoothstep(.0,.24,uCloud)*(.69+.27*vapour)*(1.-gap*.93);
      vec3 mist=mix(vec3(.084,.104,.193),vec3(.593,.542,.548),smoothstep(.42,1.1,billow+.58*rolls+.16*cover));
      mist+=sunrise*.09*gauss((uv.x-uSun)*4.)*(.48+.92*rolls);
      mist+=uCrest*vec3(.25,.09,.02)*smoothstep(.22,.81,billow)*(.32+.68*pass);
      color=mix(color,mist,sat(cloud));
      color+=vec3(.075,.151,.21)*closeUp*(.051+.128*stone)*sat(.77+n.y*.36)*(1.-.51*nearRidge);
      float haze=1.-exp(-max(0.,distance-24.)*.00781);
      color=mix(color,vec3(.128,.151,.223),haze*.768);
      color+=sunrise*gap*.067;
      return color;
    }
    void main(){
      vec2 uv=gl_FragCoord.xy/uResolution;
      if(uSky>1.5){
        // A second pass samples the actual ridge and storm front.
        float lake=.302;
        float depth=(lake-uv.y)/lake;
        float cut=noise(vec2(uv.x*57.,21.))*.0058;
        if(depth<cut)discard;
        float move=uTime*.093+uSnow.y*.26;
        float fetch=smoothstep(.04,.53,depth);
        float cross=fetch*(uGroove.y*.18+uGroove.x*.41*cos(7.*uv.x-2.*depth+move));
        vec2 station=vec2(uv.x*5.8,3.4/(.12+depth));
        float swell=fbm(station+vec2(move+.56*cross,.53*move+cross));
        float fine=fbm(station*vec2(7.7,4.1)+vec2(uLow*.37+.12*fetch*uGroove.z,uTime*.63+.16*cross));
        float slope=((swell-.5)*.034+(fine-.5)*.046+.079*cross)*(.2+.8*fetch);
        float wave=sin(uv.y*677.+swell*9.+uTime*1.76+fetch*uGroove.z*1.34);
        // A clearing tapped over the water reaches the reflected ridge as
        // an elongated disturbance, clipped by both shores in this pass.
        vec2 touch=(uv-vec2(uClick.x,1.-uClick.y))*vec2(uResolution.x/uResolution.y,3.6);
        float ripple=gauss(length(touch)*4.6)*uGap;
        slope+=.062*ripple*sin(length(touch)*92.-move*11.);
        vec2 sampleAt=vec2(uv.x+slope*.23*depth,lake+.586*depth+slope*(.72+depth)+.0021*wave);
        vec3 reflection=texture(uAlpine,sampleAt).rgb;
        float bed=smoothstep(.0,1.,depth);
        vec3 water=mix(reflection*vec3(.585,.697,.763),vec3(.019,.097,.151),.19+.50*bed);
        float gold=gauss((uv.x-.084-.824*uSun+slope+cross*.126)/( .039+.073*depth));
        water+=gold*sunrise*(.14+.57*smoothstep(.60,.88,fine+.18*wave))*(.58+.42*uCrest);
        water+=vec3(.77,.89,.94)*ripple*(.13+.23*wave);
        float fire=smoothstep(.56,.83,fine+.154*wave+.053*uGroove.z);
        water+=vec3(1.,.469,.235)*gold*fire*fetch*(.24*uCrest+.21*uPath.w);
        float filigree=gauss((fine+.33*swell-.68)*57.);
        float drift=uv.x+.057*sin(depth*6.6)+slope;
        float floe=smoothstep(.38,.54,abs(drift-.49)+.15*swell+.13*depth);
        float thaw=gauss((drift-.59)*4.2)*uPath.z;
        float plate=smoothstep(.62,.75,.34*bed+.28*floe+.67*fine);
        water=mix(water,vec3(.27,.442,.54),floe*(.31*filigree+.54*plate));
        water+=thaw*vec3(.126,.298,.339)*(.25+.55*filigree+.56*plate);
        float margin=gauss((abs(drift-.48)-.42+.093*swell+.13*depth)*26.);
        float luminous=smoothstep(.05,.84,uCrest+.15*uPath.w);
        water+=vec3(.18,.42,.56)*margin*luminous*(.21+.72*filigree+.19*fire);
        // Granite cliffs descend from the near shore. Firs stand on the rim.
        float distance=abs(uv.x-.401);
        float promontory=smoothstep(.218,.575,distance);
        float ledge=fbm(vec2(uv.x*28.,5.));
        float shore=1.057-promontory*(.44+.38*ledge)-.118*ledge;
        float cells=uv.x*38.;
        float treeID=floor(cells);
        float seed=hash(vec2(treeID,3.));
        float grass=fract(cells)-.5+.15*(seed-.5);
        float treeLine=.086+.24*seed+.114*hash(vec2(treeID,9.));
        float forest=smoothstep(.23,.58,distance)*treeLine;
        float rim=depth-shore;
        if(rim>-.54){
          vec2 face=vec2(uv.x*61.+depth*2.,depth*13.);
          float rough=fbm(face*2.71);
          float flake=noise(face*7.8);
          float above=clamp(-rim/(.019+forest),.0,1.);
          float branches=fract(above*7.8+seed*3.+abs(grass)*1.79+.69*flake);
          float radius=(.87-.44*branches+.25*flake)*(.51-.48*above);
          bool fir=abs(grass)<radius&&rim>-forest;
          if(rim>=.0||fir){
            vec3 pine=mix(vec3(.018,.042,.069),vec3(.162,.253,.257),rough*rough);
            pine+=vec3(.51,.39,.26)*max(0.,.4-grass)*smoothstep(.72,.96,flake)*rough;
            float strata=fbm(face+rough*.48);
            vec3 stone=mix(vec3(.024,.061,.088),vec3(.248,.307,.349),strata*rough*1.5);
            stone+=vec3(.39,.56,.63)*smoothstep(.56,.746,strata+.081*flake)*rough;
            water=mix(pine,stone,smoothstep(.0,.038,rim+rough*.09-.063));
          }
        }
        outColor=vec4(water,1.);return;
      }
      vec2 pt=uv-vec2(uClick.x,1.-uClick.y);
      pt.x*=uResolution.x/uResolution.y;
      float gap=gauss(length(pt*vec2(3.73,5.27)))*uGap;
      vec3 c=uSky>.5?sky(uv,gap):ranges(uv,gap);
      // Wind-blown diamond dust is concentrated in the sunlit saddle.
      // Include it in the first pass so the lake mirrors the same plume.
      if(uv.y>.31&&uv.y<.98){
        float glint=smoothstep(.04,.88,uCrest+.19*uPath.w);
        vec2 q=vec2(uv.x*uResolution.x/uResolution.y,uv.y);
        q-=vec2(.027,-.013)*uTime+vec2(.036*uGroove.z,.014*uGroove.x);
        q.x+=.026*sin(q.y*19.+uTime*.37);
        vec2 cell=floor(q*18.);
        float id=hash(cell+54.);
        vec2 point=fract(q*18.)-.5+.28*vec2(sin(id*73.+uTime*.33),cos(id*56.+uTime*.48));
        float radius=max(12./uResolution.y,.021+.026*id);
        float chip=gauss(length(point*vec2(.75,1.))/radius);
        float backlight=gauss((uv.y-.58-.12*sin(8.*uv.x+.44)-.066*glint)*5.3);
        float drift=smoothstep(.33,.53,uv.y)*(1.-smoothstep(.81,.96,uv.y));
        float dust=chip*smoothstep(.56,.98,id)*backlight*drift;
        c+=mix(vec3(.39,.65,1.),sunrise,id)*dust*(.12+.92*glint);
      }
      c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),.0,1.);
      outColor=vec4(pow(c,vec3(.4545)),1.);
    }`;
  function contextLost(event){event.preventDefault();lost=true;alpineMirror=null;mirrorWidth=mirrorHeight=0;program=null;vertexBuffer=indexBuffer=horizonBuffer=null;last=null;level=-1;root.BambooScene.release();root.BeaconScene.release();}
  function contextRestored(){pausePlate();lost=false;failed='';program=null;level=-1;last=null;}
  function ensureSurface(){
    if(!gpuCanvas){gpuCanvas=document.createElement('canvas');gl=gpuCanvas.getContext('webgl2',{alpha:true,antialias:true,depth:true,preserveDrawingBuffer:true});
      if(!gl){failed='WebGL2 不可用，使用简化地形绘制';return null;}gpuCanvas.addEventListener('webglcontextlost',contextLost);gpuCanvas.addEventListener('webglcontextrestored',contextRestored);}
    return lost?null:gl;
  }
  function prepare(scene='alpine_frost'){
    if(scene==='bamboo_dawn')return root.BambooScene.prepare(ensureSurface());
    if(scene==='dusk_beacon')return root.BeaconScene.prepare(ensureSurface());
    if(failed||!ensureSurface())return false;
    if(program)return true;
    const shaders=[];
    try{program=gl.createProgram();for(const[type,source]of[[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type);shaders.push(shader);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));gl.attachShader(program,shader);}
      gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      for(const name of ['uResolution','uTime','uRidge','uLow','uMid','uSnow','uPath','uAlpine','uCrest','uGroove','uSun','uCloud','uGap','uClick','uSky'])uniforms[name]=gl.getUniformLocation(program,name);
      vertexBuffer=gl.createBuffer();indexBuffer=gl.createBuffer();horizonBuffer=gl.createBuffer();level=-1;return true;
    }catch(error){failed=String(error.message);if(program)gl.deleteProgram(program);program=null;return false;}
    finally{for(const shader of shaders)gl.deleteShader(shader);}
  }
  let farTrimmed=false,terrainJob=null,noWorker=false;
  const terrainCache=new Map();
  const dimensions=[[104,85],[170,139],[246,196]];
  function keep(key,data){
    terrainCache.set(key,data);
    if(terrainCache.size>2)terrainCache.delete(terrainCache.keys().next().value);
  }
  function stopMesh(){
    if(terrainJob)terrainJob.worker.terminate();
    terrainJob=null;
  }
  function generateMesh(key,params){
    if(terrainCache.has(key)||terrainJob?.key===key)return;
    stopMesh();
    if(noWorker||typeof Worker!=='function'){keep(key,mesh(...params));return;}
    try{
      const worker=new Worker('next-scenes.js');
      terrainJob={key,worker};
      worker.onmessage=event=>{
        if(terrainJob?.worker!==worker)return;
        keep(key,event.data);stopMesh();
      };
      worker.onerror=event=>{
        event.preventDefault();if(terrainJob?.worker!==worker)return;
        noWorker=true;stopMesh();
      };
      worker.postMessage(params);
    }catch(_){stopMesh();noWorker=true;keep(key,mesh(...params));}
  }
  function loadMesh(q,trimFar){
    const key=q*2+Number(trimFar);
    if(terrainJob&&terrainJob.key!==key)stopMesh();
    if(level===q&&farTrimmed===trimFar)return;
    generateMesh(key,[...dimensions[q],trimFar?.56:1]);
    const loaded=terrainCache.get(key);
    if(!loaded&&level!==-1)return;
    const data=loaded||mesh(53,41);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER,vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,data.vertices,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,data.indices,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER,horizonBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,data.shadow,gl.STATIC_DRAW);
    indexCount=data.indices.length;level=loaded?q:-2;farTrimmed=trimFar;
  }
  function sky(ctx,w,h){const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,'#111c32');g.addColorStop(.46,'#657b98');g.addColorStop(.6,'#ae998a');g.addColorStop(1,'#142337');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);}
  let plateJob=null, plateUnavailable=false;
  function stopPlate() {
    if(plateJob)plateJob.worker.terminate();
    plateJob=null;
  }
  function acceptPlate(data) {
    const {width,height,pixels,light}=data;
    if(!fallbackPlate){
      fallbackPlate=document.createElement('canvas');
      snowPlate=document.createElement('canvas');
    }
    for(const [canvas,layer] of [[fallbackPlate,pixels],[snowPlate,light]]){
      canvas.width=width;
      canvas.height=height;
      canvas.getContext('2d').putImageData(new ImageData(layer,width,height),0,0);
    }
  }
  function reducedPlate(params,maxWidth,maxHeight){
    const scale=Math.min(1,maxWidth/params.width,maxHeight/params.height);
    return alpinePlate({...params,quality:0,width:Math.max(2,Math.round(params.width*scale)),
      height:Math.max(2,Math.round(params.height*scale))});
  }
  function updatePlate(p){
    const quality=Math.round(clamp(p.quality,0,2));
    const scale=Math.min(1,[776,1100,1480][quality]/p.width,[520,720,872][quality]/p.height);
    const width=Math.max(2,Math.round(p.width*scale)),height=Math.max(2,Math.round(p.height*scale));
    const key=[width,height,quality,p.ridge,p.sun,p.cloud].join(':');
    if(key===fallbackKey)return;
    fallbackKey=key;
    const params={width,height,quality,sun:p.sun,ridge:p.ridge,cloud:p.cloud};
    if(plateUnavailable||typeof Worker!=='function'){
      acceptPlate(reducedPlate(params,524,340));
      return;
    }
    // The first low-resolution view costs one small plate. Camera edits
    // retain the previous frame and coalesce to one pending worker message.
    if(!fallbackPlate)acceptPlate(reducedPlate(params,246,150));
    if(plateJob){
      plateJob.next={params,key};
      return;
    }
    try{
      const worker=new Worker('next-scenes.js');
      const job=plateJob={worker,key,next:null};
      worker.onmessage=event=>{
        if(plateJob!==job)return;
        if(job.key===fallbackKey)acceptPlate(event.data);
        if(job.next&&job.key!==fallbackKey){
          job.key=job.next.key;
          worker.postMessage({type:'plate',params:job.next.params});
          job.next=null;
        }else stopPlate();
      };
      worker.onerror=event=>{
        if(plateJob!==job)return;
        event.preventDefault();
        stopPlate();
        plateUnavailable=true;
        fallbackKey='';
      };
      worker.postMessage({type:'plate',params});
    }catch{
      stopPlate();
      plateUnavailable=true;
      fallbackKey='';
    }
  }
  function pausePlate(){
    if(plateJob)fallbackKey='';
    stopPlate();
  }
  function cloudOpening(p){
    const burst=p.bursts?.filter(e=>e.scene==='alpine_frost').at(-1);
    if(!burst||p.reduced)return null;
    const age=clamp((p.now-burst.born)/1000,0,5);
    if(age>=5)return null;
    return {x:burst.x/p.width,y:burst.y/p.height,gain:(1-Math.exp(-age*6))*Math.exp(-age*.9)};
  }
  function mountainFallback(ctx,p){
    updatePlate(p);
    const sx=fallbackPlate.width/p.width;
    const sy=fallbackPlate.height/p.height;
    ctx.drawImage(fallbackPlate,0,0,p.width,p.height);
    const gap=cloudOpening(p);
    if(gap){
      const x=gap.x*p.width,y=gap.y*p.height;
      const shaft=ctx.createRadialGradient(x,y,0,x,y,p.height*(.19+.16*gap.gain));
      shaft.addColorStop(0,'rgba(255,238,192,.41)');
      shaft.addColorStop(.54,'rgba(255,227,184,.16)');
      shaft.addColorStop(1,'rgba(255,215,157,0)');
      ctx.save();ctx.globalAlpha=gap.gain;ctx.fillStyle=shaft;
      ctx.fillRect(0,0,p.width,p.height*.698);ctx.restore();
    }
    // Moving gaps cross the cached, occlusion-tested sunlit faces only.
    const step=Math.ceil(p.width/48),sweep=time*.038+p.current.wind*.27+p.current.bank*.52+.33*(p.groove?.mid||0);
    for(let x=0;x<p.width;x+=step){
      const width=Math.min(p.width-x,step);
      ctx.globalAlpha=clamp(.18+.59*noise(5*x/p.width+sweep,2.1)+.52*p.crest*bell((x/p.width-.51)*2.72));
      ctx.globalAlpha=clamp(ctx.globalAlpha+.21*(p.story?.travel||0)*bell((x/p.width-.66)*6));
      ctx.drawImage(snowPlate,x*sx,0,width*sx,snowPlate.height,x,0,width,p.height);
    }
    if(p.story?.encore){
      ctx.save();ctx.globalAlpha=.76*p.story.encore;ctx.lineCap='round';
      for(let z=-16;z<11;z+=.17){
        const k=p.height*.86/(18-z),x=p.width*.5+k*(.24*z+.3+2.62*Math.sin(z*.36));
        const y=p.height*.5+k*(8.3-(2.45-.081*z)*(p.ridge||1));
        ctx.strokeStyle=z<21*p.story.encore-14?'#ffddab':'#70acc7';
        ctx.lineWidth=.16*k;
        ctx.beginPath();ctx.moveTo(x-k,y);ctx.lineTo(x+k,y);ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha=1;
    // Mirror the cached ridge in shallow strips for the software renderer.
    const w=p.width,h=p.height,horizon=h*.698,rows=Math.max(2,Math.ceil(.302*h/47));
    ctx.save();ctx.translate(0,horizon);ctx.scale(1,-1);
    ctx.fillStyle='#083444';ctx.fillRect(0,-h*.302,w,h*.302);
    for(let below=0;below<h-horizon;below+=rows){
      const phase=time*.74+below*.29+(p.groove?.high||0),drift=(Math.sin(phase)+1.62*(p.groove?.low||0))*Math.min(6,below*.03);
      const top=Math.max(0,horizon-(below+rows)*1.82-drift);
      ctx.globalAlpha=.57-.84*below/h;
      ctx.drawImage(fallbackPlate,0,top*sy,fallbackPlate.width,rows*1.82*sy,-6+drift,-below-rows,w+12,rows);
      ctx.globalAlpha=.13+.18*(p.story?.encore||0)+.33*p.crest;
      ctx.fillStyle=below>h*.14?'#63ceeb':'#ffd694';
      const rippleWidth=w*(.016+.067*hash(below));
      ctx.fillRect(w*(.084+.824*(p.sun??.35))+drift*8-rippleWidth/2,-below-rows,rippleWidth,.83);
    }
    ctx.restore();
  }
  function alpine(ctx,p){
    sky(ctx,p.width,p.height);if(!prepare()){mountainFallback(ctx,p);return;}
    try{const q=Math.round(clamp(p.quality,0,2));loadMesh(q,(p.effectsQuality??q)<q);const scale=Math.min(devicePixelRatio||1,[1,1.2,1.5][q],1920/p.width,1200/p.height);
      const w=Math.max(2,Math.round(p.width*scale)),h=Math.max(2,Math.round(p.height*scale));if(gpuCanvas.width!==w||gpuCanvas.height!==h){gpuCanvas.width=w;gpuCanvas.height=h;}
      gl.bindVertexArray(null);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.depthMask(true);gl.viewport(0,0,w,h);gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER,vertexBuffer);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);
      for(const[name,offset]of[['aPosition',0],['aNormal',12]]){const at=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,3,gl.FLOAT,false,24,offset);}
      const horizon=gl.getAttribLocation(program,'aHorizon');
      gl.bindBuffer(gl.ARRAY_BUFFER,horizonBuffer);gl.enableVertexAttribArray(horizon);gl.vertexAttribPointer(horizon,2,gl.FLOAT,false,8,0);
      gl.uniform2f(uniforms.uResolution,w,h);gl.uniform1f(uniforms.uTime,time);gl.uniform1f(uniforms.uRidge,p.ridge||1);
      gl.uniform1f(uniforms.uLow,p.current.deep);gl.uniform1f(uniforms.uMid,p.current.wind);
      gl.uniform2f(uniforms.uSnow,p.current.fine,p.current.bank);
      gl.uniform4f(uniforms.uPath,p.story?.lead||0,p.story?.travel||0,p.story?.encore||0,p.story?.wake||0);
      gl.uniform3f(uniforms.uGroove,p.groove?.low||0,p.groove?.mid||0,p.groove?.high||0);
      gl.uniform1f(uniforms.uCrest,p.crest);gl.uniform1f(uniforms.uSun,p.sun??.35);gl.uniform1f(uniforms.uCloud,p.cloud??.8);
      const gap=cloudOpening(p);
      gl.uniform1f(uniforms.uGap,gap?.gain||0);gl.uniform2f(uniforms.uClick,gap?.x??.5,gap?.y??.7);
      const timer=window.SceneGpuTiming,query=timer?.begin(gl,'霜脊山体网格');
      try{
        gl.activeTexture(gl.TEXTURE3);gl.uniform1i(uniforms.uAlpine,3);
        alpineMirror??=gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D,alpineMirror);
        if(mirrorWidth!==w||mirrorHeight!==h){
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
          mirrorWidth=w;mirrorHeight=h;
        }
        gl.uniform1f(uniforms.uSky,1);gl.drawArrays(gl.TRIANGLES,0,3);
        gl.uniform1f(uniforms.uSky,0);gl.drawElements(gl.TRIANGLES,indexCount,gl.UNSIGNED_SHORT,0);
        gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,w,Math.ceil(h*.302));
        gl.uniform1f(uniforms.uSky,2);gl.drawArrays(gl.TRIANGLES,0,3);
      }finally{gl.disable(gl.SCISSOR_TEST);gl.activeTexture(gl.TEXTURE0);timer?.end(query);}
      ctx.drawImage(gpuCanvas,0,0,p.width,p.height);
    }catch(error){failed=String(error.message);mountainFallback(ctx,p);}
  }
  function render(ctx,scene,p){
    if(!supportedScenes.includes(scene)||!(p.width>0&&p.height>0))return false;
    if(active!==scene){pausePlate();active=scene;last=null;time=sceneClocks.get(scene)||0;}
    const dt=last===null?0:clamp((p.now-last)/1000,0,.05);last=p.now;time+=dt*clamp(p.pace??.6,0,2)*(p.reduced?.2:1);
    sceneClocks.set(scene,time);
    p=materialFrame(p);
    p.current=advanceCurrent(scene,dt,p);
    ctx.save();
    try {
      ctx.globalCompositeOperation='source-over';
      ctx.globalAlpha=1;
      if(scene==='alpine_frost')alpine(ctx,p);
      else if(scene==='bamboo_dawn')root.BambooScene.render(ctx,p,ensureSurface());
      else if(scene==='dusk_beacon')root.BeaconScene.render(ctx,p,ensureSurface());
    } finally {
      ctx.restore();
    }
    return true;
  }
  function particles(ctx,type,p){
    p=materialFrame(p);
    if(type==='bamboo_leaves'){root.BambooScene.renderParticles(ctx,p);return;}
    if(type==='tide_glints'){root.BeaconScene.renderParticles(ctx,p);return;}
    const dt=crystalLast===null?0:clamp((p.now-crystalLast)/1000,0,.05);crystalLast=p.now;
    const speed=clamp(p.speed??1,0,2)*(p.reduced?.2:1)*(p.pace===0?0:1);crystalTime+=dt*speed;
    if(type==='frost_needles'){
      const count=[12,32,64][Math.round(clamp(p.quality,0,2))]*clamp(p.density,0,1)*(p.reduced?.55:1);
      ctx.save();ctx.globalCompositeOperation='source-over';
      for(let i=0;i<crystals.length;i++){const c=crystals[i];c.alpha=window.AudioVisualFeatures.follow(c.alpha,i<count?1:0,dt,.5,.5);if(c.alpha<.01)continue;
        if(speed>0){c.x+=dt*speed*(.003+c.z*.005+.024*p.material.voice*c.z);c.y-=dt*speed*(.006+.019*p.material.air*c.z);if(c.x>1.04)c.x=-.04;if(c.y<-.04)c.y=1.04;c.age+=dt*speed;}
        const x=c.x*p.width,y=c.y*p.height;if(p.safeRects?.some(r=>x>r.x&&x<r.right&&y>r.y&&y<r.bottom))continue;
        const edge=clamp(Math.min(c.x,1-c.x,c.y,1-c.y)*15),len=(2+c.z*5)*(p.size??1),angle=c.phase+crystalTime*.08;
        const highlight=Math.pow(Math.max(0,Math.cos(angle+1.3)),18)*(i%7===0?.36:.08)*(p.crystal??1);
        ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=c.alpha*edge*(.18+c.z*.18+highlight)*p.intensity;
        ctx.fillStyle='#a9becd';ctx.beginPath();ctx.moveTo(-len,0);ctx.lineTo(-len*.3,-len*.23);ctx.lineTo(len*.8,-len*.14);ctx.lineTo(len,0);ctx.lineTo(len*.3,len*.2);ctx.closePath();ctx.fill();
        ctx.strokeStyle='#edf6ff';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(-len*.8,0);ctx.lineTo(len*.7,0);ctx.stroke();ctx.restore();
      }ctx.restore();
    }
  }
  function suspend(){pausePlate();last=null;crystalLast=null;active=null;root.BambooScene.suspend();root.BeaconScene.suspend();}
  function leaveBeacon(){
    if(active!=='dusk_beacon')return;
    active=null;last=null;root.BeaconScene.suspend();
  }
  function leaveBamboo(){
    if(active!=='bamboo_dawn')return;
    active=null;last=null;root.BambooScene.suspend();
  }
  function destroy(){stopMesh();terrainCache.clear();root.BambooScene.destroy();root.BeaconScene.destroy();if(gl){if(program)gl.deleteProgram(program);if(vertexBuffer)gl.deleteBuffer(vertexBuffer);if(indexBuffer)gl.deleteBuffer(indexBuffer);if(horizonBuffer)gl.deleteBuffer(horizonBuffer);}
    if(gpuCanvas){gpuCanvas.removeEventListener('webglcontextlost',contextLost);gpuCanvas.removeEventListener('webglcontextrestored',contextRestored);gpuCanvas.width=gpuCanvas.height=1;}
    if(alpineMirror&&gl&&!gl.isContextLost())gl.deleteTexture(alpineMirror);
    alpineMirror=null;mirrorWidth=mirrorHeight=0;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();gl=gpuCanvas=program=vertexBuffer=indexBuffer=horizonBuffer=null;if(fallbackPlate)fallbackPlate.width=fallbackPlate.height=1;if(snowPlate)snowPlate.width=snowPlate.height=1;fallbackPlate=snowPlate=null;fallbackKey='';sceneClocks.clear();currents.clear();failed='';lost=false;level=-1;suspend();}
  function inspect(){
    const bamboo=root.BambooScene.inspect(),beacon=root.BeaconScene.inspect();
    const coast=active==='dusk_beacon',forest=active==='bamboo_dawn';
    const webgl=coast?beacon.mode==='webgl':forest?bamboo.mode==='webgl':!!program;
    const renderMode=coast?(webgl?'WebGL 灯塔、礁岩与镜像反射':'Canvas 2D 暮屿灯塔与光纹')
      :forest?(webgl?'WebGL 竹林与石径网格':'Canvas 2D 竹林投影'):(webgl?'WebGL 高度场网格':'Canvas 2D 简化高度场');
    return {active,time,current:currents.has(active)?{...currents.get(active)}:null,webgl,lost,renderMode,error:(coast&&beacon.error)||(forest&&bamboo.failure)||failed||null,
      contexts:gl?1:0,programs:Number(Boolean(program))+(bamboo.programs||0)+beacon.programs,
      triangles:coast?beacon.triangles||0:forest?bamboo.triangles||0:indexCount/3,
      quality:coast?beacon.tier:forest?bamboo.tier:level,beacon,
      terrainWorker:!!terrainJob,terrainCache:terrainCache.size,softwareWorker:!!plateJob,
      softwareSize:fallbackPlate?[fallbackPlate.width,fallbackPlate.height]:null,
      pools:{crystals:crystals.length,bambooLeaves:bamboo.pool},bamboo,raf:0};
  }
  root.NextScenes={prepare,render,renderParticles:particles,suspend,destroy,leaveBamboo,leaveBeacon,surface:()=>gpuCanvas,
    alpineReady:()=> (failed || lost) ? !plateJob : (!terrainJob && level >= 0),
    bambooReady:()=>root.BambooScene.frameReady(),
    interact:(x,y,now,direction)=>active==='dusk_beacon'?root.BeaconScene.interact(x,y,now,direction):
      active==='bamboo_dawn'&&root.BambooScene.interact(x,y,now,direction),
    supported:s=>supportedScenes.includes(s),inspect,...core};
})(typeof window==='object'?window:globalThis);

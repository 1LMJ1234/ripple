(function(root) {
  'use strict';

  const core=root.BambooCore;
  const motion=core.createMotion(), overlay=core.createMotion();
  const cache=[null,null,null], payload=new Float32Array(core.budgets[2]*8);
  const safe=new Float32Array(24);
  const dustSeeds=Array.from({length:core.budgets[2]},(_,i)=>[
    core.hash(397+i*97),core.hash(651+i*97),core.hash(827+i*97),core.hash(1327+i*97)
  ]);
  const landings=core.stones.filter(r=>r.pave&&r.d>-.8).slice(0,5);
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
    uniform vec3 uEye,uForward,uRight,uUp,uBands,uGroove;
    uniform vec2 uLens;
    uniform vec4 uGust,uOpening;
    uniform bool uCast;
    uniform vec3 uSun;
    uniform float uTime,uPhase,uWind,uLeafDensity,uCrest;
    uniform bool uFlying,uBackground,uDust;
    out vec3 world,surfaceNormal;
    out vec4 properties;
    out float opacity;
    void main() {
      if(uBackground){
        vec2 screen=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
        world=uEye+(uForward+uRight*(screen.x-.21)/uLens.x+uUp*(screen.y+.11)/uLens.y)*67.;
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
        float eddy=sin(phase*.82+uBands.y*.7-uTime*.34);
        float bend=sin(uPhase+uBands.x*.93-phase*.91+eddy*.71)*.24;
        float twitch=sin(uTime*1.76+phase*2.44+uBands.y*1.4)*.083;
        vec2 toGust=anchor.xy-uGust.xy;
        float gust=uGust.z*exp(-dot(toGust,toGust)/10.);
        vec2 force=vec2(bend+twitch+gust*uGust.w*.82,bend*.32-twitch*.48+gust*.19)*uWind;
        // Open a corridor at crown height. Roots stay fixed in the soil.
        float outward=tanh((anchor.x+.26)*.78);
        float fan=uOpening.y*(1.-uOpening.z)-uOpening.z;
        force+=uCrest*vec2(outward*(1.28+.36*eddy),-.45)*uWind;
        force.x+=(1.49*fan+.72*(uOpening.x-uOpening.w))*uWind;
        p.y+=max(0.,outward*fan)*.63*height*height*uWind;
        // The stalk bends around its root. The broad front reaches the
        // high canopy first. The same vertices cast the ground shadow.
        float draft=uGroove.x*(.74+.39*eddy);
        float hinge=uGroove.y*sin(phase*.52+.86*eddy);
        force+=vec2(.85*draft+.47*hinge,.28*hinge-.37*draft)*uWind;
        p.xz+=force*height*height;
        n.y-=dot(n.xz,force)*height*2./anchor.w;
        if(material.x>=2.&&material.x<2.5){
          float fraction=(material.x-2.)*4.;
          float tip=sin(uTime*2.61+uBands.z*3.2+p.x*.65-p.z*.79+material.y*6.283);
          p.y+=(tip*.071+uGroove.z*.20*cos(phase+material.y*1.32))*uWind*fraction*fraction;
          opacity=step(material.z,clamp((uLeafDensity-.45)/1.32,0.,1.));
        }
      }
      world=p;
      surfaceNormal=normalize(n);
      if(uCast){
        vec2 s=p.xz-p.y*uSun.xz/uSun.y;
        gl_Position=vec4((s+vec2(0.,6.))/9.,(p.y-12.)/10.8,1.);
        if(material.x<1.||material.x>2.5)gl_Position=vec4(-2.,-2.,0.,1.);
        return;
      }
      vec3 delta=p-uEye;
      float d=dot(delta,uForward);
      gl_Position=vec4(dot(delta,uRight)*uLens.x+d*.21,dot(delta,uUp)*uLens.y-d*.11,d*1.007-.356,d);
    }`;
  const fragment=`#version 300 es
    precision highp float;
    in vec3 world,surfaceNormal;
    in vec4 properties;
    in float opacity;
    uniform vec3 uEye,uSun,uBands,uGroove;
    uniform vec2 uPixels;
    uniform vec4 uSafe[6];
    uniform int uSafeCount;
    uniform float uTime,uDepth,uBeam,uWarmth,uLevel,uDetail,uCanopy,uWind,uCrest;
    uniform bool uFlying,uBackground,uCast;
    uniform vec4 uOpening;
    uniform vec2 uLean;
    uniform sampler2D uShadow;
    out vec4 color;
    float hash(vec2 p){
      vec3 v=fract(p.xyx*vec3(.1031,.1073,.11369));v+=dot(v,v.yxz+19.19);
      return fract((v.x+v.y)*v.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    float field(vec2 p){
      return .548*noise(p)+.287*noise(p*2.19+4.65)+.165*noise(p*4.46-8.97);
    }
    float fall(float x){return exp(-x*x);}
    vec3 undergrowth(vec3 ray,vec3 key,float clear){
      vec2 p=vec2(atan(ray.x,-ray.z),ray.y);
      float tilt=field(p*vec2(4.,11.)+vec2(4.1,0.));
      float gap=fall((p.x+.082)*3.93)*fall((p.y-.113)*4.41);
      vec3 air=mix(vec3(.003,.016,.017),vec3(.083,.171,.152),tilt);
      air+=key*(.153+.154*tilt)*gap;
      for(int i=0;i<3;i++){
        float k=float(i);
        float x=(p.x+p.y*.041*sin(p.x*31.+k*41.1))*(93.-18.*k)+19.7*k;
        vec2 cell=vec2(floor(x),k*5.67);
        float seed=hash(cell);
        float w=abs(fract(x)-.13-.72*seed);
        float stem=1.-smoothstep(.018+.038*seed,.123+.045*seed,w);
        float canopy=field(p*vec2(24.,37.)+k*5.42);
        float shadow=stem*smoothstep(.27,.78,seed)+.88*smoothstep(.44,.79,canopy+p.y*.17);
        air=mix(air,vec3(.002,.012,.009),clamp(shadow*(.29+.145*k)*(1.-.88*gap),0.,.87));
      }
      float haze=fall(p.y*11.);
      air+=vec3(.031,.059,.048)*(.51+.42*clear)*haze;
      return air;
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
      if(uCast){color=vec4(1.);return;}
      vec3 toEye=uEye-world;
      float distance=length(toEye);
      toEye/=max(distance,.001);
      vec3 key=mix(vec3(.81,.93,.97),vec3(1.46,1.10,.55),uWarmth);
      vec2 opening=(toEye.xy+vec2(.022,-.035))*vec2(3.5,4.0);
      float clearing=exp(-dot(opening,opening));
      float veil=0.;
      if(uBeam>.002){
        // Lateral leaf motion moves each gap in the canopy independently.
        float lean=uLean.x,crossBend=uLean.y;
        vec3 gapTravel=vec3(-1.2*uOpening.y-1.62*uOpening.z,0.,4.23*uOpening.y-11.68*uOpening.z);
        veil=shaft(-toEye,distance,vec3(-4.41+lean+uCrest*.83,7.24,-12.4+crossBend)+gapTravel,1.43+.46*uCrest);
        if(uCrest>.001){
          veil+=uCrest*.84*shaft(-toEye,distance,vec3(-8.01+crossBend,7.42,-11.36-lean)+gapTravel*.57,1.16);
          veil+=uCrest*.74*shaft(-toEye,distance,vec3(-2.37-crossBend,7.91,-14.52+lean)+gapTravel*.86,1.38);
        }
        if(uDetail>.4){
          veil+=shaft(-toEye,distance,vec3(-6.27+crossBend,7.55,-15.4-lean),.91)*.52;
          veil+=shaft(-toEye,distance,vec3(-3.03-crossBend,7.45,-10.37+lean*.46),.44)*.42;
          veil+=shaft(-toEye,distance,vec3(-6.83,7.46,-10.56),.72)*.32;
          veil+=shaft(-toEye,distance,vec3(-4.36,7.53,-12.48),.49)*.67;
        }
      }
      float fringe=field(vec2(toEye.x+toEye.y*.68,toEye.y*.12)*67.+uTime*.047+uBands.z*.34);
      // Soft veils of warm pollen sit inside each light shaft. The path
      // through the canopy stays shaded between them.
      float splitLine=fall((fringe-.56)*9.);
      float door=smoothstep(.08,.93,uCrest+.13*uOpening.w);
      vec3 rays=key*veil*uBeam*(.289+.14*door)*(.73+.53*fringe);
      rays+=vec3(1.,.779,.416)*uBeam*veil*splitLine*.083*door;
      if(uBackground){
        vec3 sky=undergrowth(-toEye,key,clearing);
        color=vec4(pow(sky+rays,vec3(.4545)),1.);
        return;
      }
      vec3 n=normalize(surfaceNormal);
      float kind=properties.x,seed=properties.y;
      float farDetail=1.-smoothstep(10.,28.,distance);
      float light=max(0.,dot(n,uSun));
      vec2 dapple=(world.xz-world.y*uSun.xz/uSun.y)*.62;
      dapple+=uWind*vec2(.23*uGroove.x+.12*uGroove.z,.18*uGroove.y);
      float openings=smoothstep(.36,.77,noise(dapple+vec2(.024*uTime+.21*uBands.x,.063*uCanopy))
        * .67+noise(dapple*2.31+vec2(13.+.25*uBands.y,-.013*uTime))*.33);
      float sieve=field(dapple*4.38+vec2(.037*uTime+.44*uBands.z+.22*uGroove.z*uWind,1.73));
      float pathlight=uCrest*fall((world.x-world.y*uSun.x/uSun.y+.5-uWind*(.79*uGroove.x+.48*uGroove.y))*.25)*uBeam;
      float canopy=max(uOpening.y,uOpening.x);
      float pool=fall((world.z+5.1-3.69*uOpening.y+10.8*uOpening.z)*.25);
      pathlight*=mix(1.,.14+1.49*pool,canopy);
      float aperture=.092*sieve+.056*openings+pathlight*(.22+.79*sieve+.37*openings);
      aperture+=door*pool*uBeam*.087*openings;
      // The air gap and its impression on a wet culm share the same sun
      // vector. The illuminated strip travels across the curved bark.
      vec3 source=vec3(-4.41+uLean.x+.83*uCrest-1.2*uOpening.y-1.62*uOpening.z,
                       7.24,-12.4+uLean.y+4.23*uOpening.y-11.68*uOpening.z);
      vec3 reach=world-source;
      float along=dot(-uSun,reach);
      vec3 axis=reach+along*uSun;
      float poolLight=exp(-dot(axis,axis)*.44)*smoothstep(.0,.81,along)*(1.-smoothstep(9.,11.,along));
      float dappled=uBeam*poolLight*(.39+.61*sieve);
      aperture+=.32*dappled;
      key+=vec3(.48,.13,.018)*pathlight;
      float edgeLight=smoothstep(.23,.81,openings+.062+.24*sieve+aperture);
      float portal=fall((world.x+.51)*.481)*fall((world.z+5.8)*.19);
      edgeLight=mix(edgeLight,1.,.28*portal);
      float dew=pow(max(.0,dot(n,toEye)),.42);
      float heightLight=smoothstep(.1,4.7,world.y);
      vec3 cold=vec3(.32,.57,.52);
      vec3 base;
      float shine=0., translucence=0.;
      if(kind<.5){
        float d=-world.z,lane=.62*sin(d*.25)-.035*max(0.,d)+.08;
        float pathTone=1.-smoothstep(.72,1.55,abs(world.x-lane));
        float texture=noise(world.xz*1.26)+noise(world.xz*4.0)*.32;
        float grain=(hash(floor(world.xz*67.))-.36)*farDetail*.29*uDetail;
        float turf=field(world.xz*12.+4.32*texture);
        base=mix(vec3(.028,.078,.021),vec3(.093,.073,.038),pathTone*.85);
        base*=.317+texture*.53+grain+.74*turf;
        light*=1.-properties.w*.81;
        light*=1.-properties.y*.86;
        base*=1.-properties.w*.63;
        base+=vec3(.082,.169,.017)*pow(turf,4.)*edgeLight*(1.-pathTone);
        shine=pow(max(0.,dot(n,normalize(toEye+uSun))),24.)*.081*pathTone*edgeLight;
      }else if(kind<1.5){
        float band=properties.w;
        vec2 fiber=vec2(world.x*33.+world.z*43.,world.y*.40);
        float pattern=(noise(fiber+seed*12.)-.33)*.33*farDetail*uDetail;
        vec3 green=mix(vec3(.034,.098,.024),vec3(.128,.231,.061),seed);
        float wax=fall((band-.71)*6.);
        float fibre=field(fiber*vec2(1.86,2.4)+vec2(seed*3.71,9.84));
        base=mix(green,vec3(.22,.206,.081),band*.72);
        base*=.48+pattern+.71*fibre+.18*wax;
        base*=.25+.75*smoothstep(.03,.98,world.y);
        float edge=pow(1.-max(.0,dot(n,toEye)),3.);
        base+=vec3(.18,.26,.09)*edge*edgeLight*(.42+.43*fibre);
        shine=pow(max(0.,dot(n,normalize(toEye+uSun))),21.)*.099*edgeLight;
        shine+=(.024+.19*edgeLight)*wax*dew;
      }else if(kind<2.5){
        bool top=dot(n,toEye)>=0.;
        n=top?n:-n;
        light=max(0.,dot(n,uSun));
        vec3 green=mix(vec3(.031,.082,.016),vec3(.086,.187,.036),seed);
        base=top?green:mix(green,vec3(.104,.140,.052),.47);
        float vein=1.-smoothstep(0.,.091,properties.w);
        float ribs=sin(97.*(kind-2.)+5.4*properties.w);
        base*=.95+(.44*vein+.086*ribs)*farDetail;
        float through=max(0.,dot(-n,uSun))*(.42+.58*heightLight);
        translucence=through*edgeLight*(.121+.171*seed)*(.74+.26*properties.w)*1.19;
        float flash=step(.90,seed)*pow(max(0.,dot(n,normalize(toEye+uSun))),18.);
        shine=flash*.081*edgeLight;
      }else if(kind<3.5){
        float scale= .76+.32*noise(world.xz*3.15+seed*6.);
        float crack=noise(vec2(world.x+world.z*.31,world.z)*9.5);
        float fissure=smoothstep(.64,.87,crack)*farDetail*uDetail;
        float moss=smoothstep(.36,.77,noise(world.xz*7.38))*smoothstep(.1,.9,n.y);
        float pore=(hash(floor(world.xz*93.))-.25)*.33*farDetail*uDetail;
        base=mix(vec3(.064,.070,.064),vec3(.122,.124,.106),seed)*scale*(1.-fissure*.43+pore);
        float seam=fall((field(world.xz*4.66+crack*.14)-.54)*45.);
        base=mix(base,vec3(.048,.119,.021),moss*.81)*(.98-.44*seam);
        vec3 tilted=normalize(n+vec3(noise(world.xz*16.)-.48,0.,crack-.55)*.19*farDetail);
        shine=pow(max(0.,dot(tilted,normalize(toEye+uSun))),39.)*(.46-.24*moss)*edgeLight*properties.w;
        shine+=.073*fall((abs(n.y)-.732)*14.)*light*edgeLight;
      }else if(kind<5.5){
        base=kind<4.5?mix(vec3(.089,.057,.030),vec3(.157,.142,.061),seed):
          mix(vec3(.025,.084,.018),vec3(.080,.158,.036),seed);
        if(kind>4.5)translucence=.11*edgeLight*abs(dot(n,uSun));
      }else{
        base=vec3(.64,.58,.30);
        translucence=.34*uBeam;
      }
      vec3 scattered=base*(cold*.338+(.127+1.85*edgeLight)*light*key)
        +(shine+translucence)*key*vec3(.94,.94,.67);
      if(canopy>0.&&(kind<.5||(kind>2.5&&kind<3.5))){
        // Render the moving bamboo and leaf mesh from the sun. Receivers
        // use the identical projection on stone faces and on the path.
        vec2 s=(world.xz-world.y*uSun.xz/uSun.y+vec2(0.,6.))/18.+.5;
        float shade=texture(uShadow,s).r;
        float fade=1.-smoothstep(.44,.5,max(abs(s.x-.5),abs(s.y-.5)));
        float sunlit=canopy*fade*(.52+.48*uCrest);
        float reflected=fall((world.x+.46+uOpening.z*.81)*.56)*pool;
        scattered*=1.-.67*shade*sunlit;
        scattered+=key*reflected*sunlit*(1.-.92*shade)*(.13+.22*light)*uBeam;
        if(kind>2.5)scattered+=key*shine*.8*uOpening.w*(1.-shade);
      }
      float haze=1.-exp(-distance*(.009+.048*uDepth)*smoothstep(3.5,12.,distance));
      vec3 fog=mix(vec3(.013,.049,.073),vec3(.155,.205,.172),clearing);
      fog+=key*.087*portal;
      haze*=1.-.67*uCrest*clearing;
      fog+=vec3(.05,.053,.024)*uCrest*fall((world.y-3.)*.21);
      scattered+=key*dappled*(.037+.19*light+.071*dew)*(.32+.68*edgeLight);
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
      lit=clamp(lit,vec3(0.),vec3(4.));
      lit=lit*(1.25+.42*lit)/(1.+lit);
      color=vec4(pow(lit,vec3(.453)),alpha);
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
    let screen=null,shadows=null;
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
        'Sun','Pixels','Safe[0]','SafeCount','Depth','Beam','Warmth','Level','Canopy','Crest','Groove','Detail','Opening','Lean','Cast','Shadow','Background','Dust'])uniforms[key]=gl.getUniformLocation(program,'u'+key);
      screen=gl.createFramebuffer();shadows=gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,shadows);
      gl.texStorage2D(gl.TEXTURE_2D,1,gl.R8,896,896);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER,screen);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,shadows,0);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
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
      gl.uniform2f(u.Lens,1.18*focal*input.height/input.width,1.18*focal);
      gl.uniform2f(u.Pixels,w,h);
      const {deep=0,wind=0,fine=0,bank=0}=input.current||{};
      gl.uniform3f(u.Bands,deep,wind,fine);
      gl.uniform1f(u.Time,frame.time);
      gl.uniform1f(u.Phase,frame.phase);
      gl.uniform1f(u.Wind,input.wind);
      gl.uniform1f(u.LeafDensity,input.foliage);
      gl.uniform1f(u.Depth,input.depth);
      gl.uniform1f(u.Beam,input.beam);
      gl.uniform1f(u.Canopy,bank);
      gl.uniform1f(u.Crest,input.crest||0);
      const {low=0,mid=0,high=0}=input.groove||{};
      gl.uniform3f(u.Groove,low,mid,high);
      const {lead=0,travel=0,encore=0,wake=0}=input.story||{};
      gl.uniform4f(u.Opening,lead,travel,encore,wake);
      const lean=(.46*Math.sin(bank*.91+deep*.48+frame.time*.34)+.79*low+.48*mid)*input.wind;
      const bend=(.32*Math.sin(wind*1.19+frame.time*.53-.83)+.63*mid-.36*low)*input.wind;
      gl.uniform2f(u.Lean,lean,bend);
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
        gl.activeTexture(gl.TEXTURE0);gl.uniform1i(u.Shadow,0);
        if(lead>0||travel>0){
          gl.bindTexture(gl.TEXTURE_2D,null);
          gl.bindFramebuffer(gl.FRAMEBUFFER,screen);
          gl.viewport(0,0,896,896);gl.clear(gl.COLOR_BUFFER_BIT);
          gl.uniform1i(u.Cast,1);
          gl.drawElements(gl.TRIANGLES,main.count,gl.UNSIGNED_INT,0);draws++;
          gl.bindFramebuffer(gl.FRAMEBUFFER,null);
          gl.viewport(0,0,w,h);
        }
        gl.uniform1i(u.Cast,0);gl.bindTexture(gl.TEXTURE_2D,shadows);
        gl.drawElements(gl.TRIANGLES,main.count,gl.UNSIGNED_INT,0);
        gl.uniform1i(u.Background,1);
        gl.bindVertexArray(background);
        gl.drawArrays(gl.TRIANGLES,0,3);
        gl.uniform1i(u.Background,0);
        dust=input.reduced||input.beam<.03?0:Math.min(core.budgets[2],Math.round([10,26,48][fx]*clamp(input.density/1.8)));
        if(leaves.length||dust||travel>0){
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
            const shaftCenters=[
              [-4.41+lean+.83*(input.crest||0)-1.2*travel-1.62*encore,7.24,-12.4+bend+4.23*travel-11.68*encore],
              [-6.27+bend,7.55,-15.4-lean],
              [-8.01+bend-.684*travel-.923*encore,7.42,-11.36-lean+2.41*travel-6.66*encore],
              [-2.37-bend-1.032*travel-1.39*encore,7.91,-14.52+lean+3.64*travel-10.04*encore]
            ];
            emit(dust,(i,at)=>{
              const [along,drift,size,flash]=dustSeeds[i];
              const source=i%3===2?2+(i%2):Number(i%5===0&&fx>0),top=shaftCenters[source];
              const open=clamp((input.crest||0)*1.27-.08);
              const progress=1.65+along*7.55;
              const tilt=(frame.time+fine*.94)*(.32+drift*.45)+i*.71;
              payload[at]=top[0]-core.sun[0]*progress+Math.sin(tilt)*.49+mid*.22;
              payload[at+1]=top[1]-core.sun[1]*progress+Math.cos(tilt*.76+high*.71)*.34+low*.13;
              payload[at+2]=top[2]-core.sun[2]*progress+Math.sin(tilt*.83)*.33;
              payload[at+3]=tilt;payload[at+4]=.1;
              payload[at+5]=(.021+size*.033)*(.89+.29*open);
              payload[at+6]=(.16+.37*flash+.16*Math.pow(Math.max(0,Math.sin(tilt)),6))*
                clamp(input.beam)*(source>=2?open:.72+.28*open);
              payload[at+7]=flash;
            });
            gl.uniform1i(u.Dust,0);
          }
          // The canopy opens in the refrain. Leaves shed in alternating
          // depths, gathering in the lee of the wet stones before fading.
          if(input.crest>.04&&!input.reduced&&input.density>0)emit(10, (i,at)=>{
            const [seed,drift,size]=dustSeeds[i+6];
            const phase=(seed+frame.time*(.094+.037*size))%1;
            const d=1.56+drift*8.12;
            const arc=Math.sin(phase*Math.PI);
            const sweep=Math.sin(phase*7.1+seed*14.1+mid*.38);
            const x=(size-.5)*6+1.18*(1-phase)*sweep+.38*arc*mid;
            payload[at]=x;
            payload[at+1]=core.ground(x,d)+.21+(1-phase)*6.71+arc*(.35*sweep+.19*low);
            payload[at+2]=-d+.62*arc*Math.cos(phase*7+size);
            payload[at+3]=4.2*seed+phase*6.77;
            payload[at+4]=.93*sweep+high*.21;
            payload[at+5]=(.13+.168*size)*input.size;
            payload[at+6]=arc*clamp(input.density)*clamp((input.crest-.04)*1.35);
            payload[at+7]=.73+.26*seed;
          });
          if(travel>0)emit(5,(i,at)=>{
            const stone=landings[i],f=clamp((travel-.24-i*.048)*1.94),air=1-f;
            const curl=Math.sin(f*8+i*2.78);
            payload[at]=stone.x+.072*curl+air*(curl*1.23-.55);
            payload[at+1]=core.ground(stone.x,stone.d)+stone.top+.022+air*3.81;
            payload[at+2]=-stone.d+.82*air*Math.sin(f*6+i);
            payload[at+3]=i*2.78+air*5;
            payload[at+4]=air*1.2*curl;
            payload[at+5]=.255+i*.013;
            payload[at+6]=f;payload[at+7]=.98;
          });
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
        if(screen)gl.deleteFramebuffer(screen);
        if(shadows)gl.deleteTexture(shadows);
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
  // Give the software view the same morning light as the mesh. Project
  // paths and shadows through the existing camera so picking stays aligned.
  function gardenLight(ctx,w,h,p){
    if(!p.beam&&!p.depth)return;
    ctx.save();
    ctx.scale(w,h);
    const mist=ctx.createRadialGradient(.44,.44,.01,.45,.38,.56);
    mist.addColorStop(0,'rgba(231,224,170,'+(.26*p.beam+.16*p.depth)+')');
    mist.addColorStop(.52,'rgba(159,182,159,'+.13*p.depth+')');
    mist.addColorStop(1,'rgba(116,153,152,0)');
    ctx.fillStyle=mist;ctx.fillRect(0,0,1,1);
    ctx.globalCompositeOperation='screen';
    for(let i=0;i<10;i++){
      const x=.13+.3*core.hash(i+188),span=.016+.084*core.hash(20*i+8);
      ctx.save();
      ctx.transform(1,0,.18+x*.37,1,x,0);
      const beam=ctx.createLinearGradient(0,0,span,0);
      beam.addColorStop(0,'rgba(255,238,198,0)');
      beam.addColorStop(.28,'rgba(255,239,185,'+(.033+.036*p.warmth)*p.beam+')');
      beam.addColorStop(.69,'rgba(245,233,183,'+.04*p.beam+')');
      beam.addColorStop(1,'rgba(219,231,178,0)');
      ctx.fillStyle=beam;
      ctx.fillRect(0,0,span,1);
      ctx.restore();
    }
    ctx.restore();
  }
  function gardenFloor(ctx,point,p,h){
    // Low radial shadows stay attached to the trunks and project away
    // from the opening in the canopy.
    for(const cane of core.forest){
      if(cane.d>15)continue;
      const x=cane.x,d=cane.d;
      const end=x+2.1,far=d-1.72;
      const shadow=ctx.createLinearGradient(...point(x,d),...point(end,far));
      shadow.addColorStop(0,'rgba(3,19,15,.53)');
      shadow.addColorStop(1,'rgba(5,23,16,0)');
      fillPolygon(ctx,[point(x-cane.r,d),point(x+cane.r,d),point(end+.34,far),point(end-.34,far)],shadow);
    }
    // Small leaf clusters are stable across pauses and resolution changes.
    ctx.lineCap='round';
    for(let i=0;i<860;i++){
      const seed=i*47,d=core.hash(seed)**1.46*17-3.65;
      const side=i%2?1:-1,x=core.path(d)+side*(core.pathWidth(d)*.89+core.hash(seed+3)*8.31);
      const a=point(x,d),size=h*(.016+core.hash(seed+1)*.085)/(d+5.6);
      if(a[0]<0||a[0]>ctx.canvas.width||a[1]>h+size)continue;
      const glint=p.beam*Math.max(0,Math.sin(x*2.42+d*.98)+.1)*core.hash(seed+2);
      ctx.strokeStyle=glint>.43?'rgba(192,178,92,.48)':i%3?'rgba(109,131,61,.46)':'rgba(13,32,15,.66)';
      ctx.lineWidth=Math.max(.45,size*.13);
      ctx.beginPath();
      for(let j=-1;j<=1;j++){
        ctx.moveTo(...a);ctx.lineTo(a[0]+size*(j*.69+.1),a[1]-size*(.5+core.hash(seed+4+j)));
      }
      ctx.stroke();
    }
    ctx.lineCap='butt';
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
    const point=(x,d)=>project([x,core.ground(x,d),-d]);
    gardenFloor(ctx,point,p,h);
    const tier=Math.round(clamp(p.quality,0,2));
    const items=[...core.forest.slice(0,[44,86,128][tier]),...core.stones].sort((a,b)=>b.d-a.d);
    let haze=false;
    for (const item of items) {
      const d=item.d, mist=clamp((d-3)/37)*p.depth;
      if(!haze&&d<6.65){gardenLight(ctx,w,h,p);haze=true;}
      if(item.rx){
        const top=core.ground(item.x,d)+item.top*.66;
        const shape=Array.from({length:7},(_,i)=>{
          const a=i/7*2*Math.PI,q=.80+core.hash(item.seed+i)*.28;
          return project([item.x+Math.cos(a)*item.rx*q,top,-d+Math.sin(a)*item.rz*q]);
        });
        const cy=point(item.x,d)[1],lip=Math.max(.6,h*item.top*.55/(d+5.6));
        fillPolygon(ctx,shape.map(([x,y])=>[x+lip*.42,y+lip]),'rgba(12,24,18,.72)');
        const face=ctx.createLinearGradient(0,cy-lip*2.2,0,cy+.02*h);
        const sheen=clamp(.35+Math.sin(item.x*2+d*.78)*.33+core.hash(item.seed)*.36)*p.beam;
        face.addColorStop(0,'rgb('+(88+sheen*81)+','+(94+sheen*74)+','+(80+sheen*51)+')');
        face.addColorStop(1,'rgb('+(41+mist*20)+','+(50+mist*29)+','+(47+mist*24)+')');
        fillPolygon(ctx,shape,face);
        continue;
      }
      const y=item.y, base=project([item.x,y,-d]), tip=project(core.culm(item,item.h));
      const width=clamp(item.r*1.61*h/(d+5.6),1,34);
      const fade=clamp(1-mist*.91)*.96;
      const tilt=(tip[0]-base[0])/Math.max(1,base[1]-tip[1]);
      const trunk=ctx.createLinearGradient(base[0]-width*.5,base[1]-tilt*width*.5,
        base[0]+width*.5,base[1]+tilt*width*.5);
      trunk.addColorStop(0,'rgba(139,144,83,'+fade+')');
      trunk.addColorStop(.12,'rgba(98,121,64,'+fade+')');
      trunk.addColorStop(.43,'rgba(52,80,53,'+fade+')');
      trunk.addColorStop(.86,'rgba(18,39,32,'+fade+')');
      trunk.addColorStop(1,'rgba(44,67,47,'+fade+')');
      const left=[],right=[];
      for(let j=0;j<=13;j++){
        const at=j/13, pos=project(core.culm(item,item.h*at)), r=width*(.51-.34*at);
        left.push([pos[0]-r,pos[1]]);right.push([pos[0]+r,pos[1]+.35]);
      }
      fillPolygon(ctx,left.concat(right.slice().reverse()),trunk);
      for(let j=1;j<13;j++){
        ctx.lineWidth=Math.max(.48,width*.07);
        ctx.strokeStyle='rgba(7,26,16,'+fade*.65+')';
        ctx.beginPath();ctx.moveTo(...left[j]);ctx.lineTo(...right[j]);ctx.stroke();
        ctx.lineWidth=Math.max(.48,width*.041);
        ctx.strokeStyle='rgba(185,180,99,'+fade*.61+')';
        ctx.beginPath();ctx.moveTo(left[j][0],left[j][1]-1.1);ctx.lineTo(right[j][0],right[j][1]-1.1);ctx.stroke();
      }
      for(const sprig of core.sprouts(item,d>18?3:4+tier)){
        const a=project(sprig.from),b=project(sprig.to),strength=clamp((p.foliage-.45)/1.32);
        ctx.strokeStyle='rgba(80,110,72,'+fade+')';ctx.lineWidth=Math.max(.45,width*.12);
        ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();
        for(let i=0;i<8;i++){
          if(core.hash(sprig.seed+i)>strength)continue;
          const t=.28+i*.085,u=a[0]+(b[0]-a[0])*t,v=a[1]+(b[1]-a[1])*t;
          const direction=i%2?-1:1, len=width*(.75+core.hash(sprig.seed+i+4)*2.83);
          const rise=.13+.72*core.hash(sprig.seed+24+i);
          ctx.fillStyle=i%3?'rgba(46,77,43,'+fade+')':'rgba(114,138,73,'+fade+')';
          ctx.beginPath();ctx.moveTo(u,v);
          ctx.quadraticCurveTo(u+direction*len*.65,v-len*.31,u+direction*len,v+len*rise);
          ctx.quadraticCurveTo(u+direction*len*.65,v+len*.15,u,v);ctx.fill();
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
      const backlit=Math.abs(Math.cos(leaf.tilt));
      ctx.globalAlpha=clamp(leaf.opacity*p.intensity*(.69+.27*backlit));
      fillPolygon(ctx,[[-size*.52,0],[-size*.12,-width],[size*.52,width*.16],[0,width]],'#99a46d');
      ctx.strokeStyle='#c5b980';ctx.lineWidth=.35;
      ctx.beginPath();ctx.moveTo(-size*.48,0);ctx.lineTo(size*.45,width*.12);ctx.stroke();ctx.restore();
    }
    ctx.restore();
  }
  // Near culms frame the path, beyond the camera's near clipping plane.
  function closeCulms(ctx,p,frame) {
    const wind=p.reduced?0:p.wind, time=frame.time||0, H=p.height/780;
    const {low=0,mid=0,high=0}=p.groove||{};
    const bend=wind*((p.story?.travel||0)*.18-(p.story?.encore||0)*.43+.38*(p.crest||0)+.152*low+.104*mid);
    function cane(x,tilt,radius,side,origin){
      ctx.save();ctx.translate(x,p.height);ctx.scale(H*side,H);
      ctx.rotate(tilt+side*.011*bend+.003*wind*Math.sin(time*.83));
      const r=radius;
      const g=ctx.createLinearGradient(-r,0,r,0);
      for(const [f,c] of [[0,'#243e35'],[.07,'#1c352f'],[.39,'#102b26'],[.72,'#172e22'],[.9,'#394d29'],[.975,'#75834a'],[1,'#b8a863']])g.addColorStop(f,c);
      ctx.fillStyle=g;ctx.fillRect(-r,-910,r*2,990);
      for(let i=0;i<r*1.6;i++){
        ctx.fillStyle=i%3?'#00160c16':'#bca8570d';
        ctx.fillRect(-r+2*r*(i*.617%1),-900+113*Math.sin(i),.4+i%4*.22,999);
      }
      for(let y=origin,i=0;y>-900;y-=r*6.8-i*2,i++){
        ctx.fillStyle='#091b19';ctx.fillRect(-r-1,y-3,2*r+2,5);
        ctx.fillStyle='#a6ad7055';ctx.fillRect(-r,y,2*r,1.4);
        if((i%3)!==1)continue;
        ctx.save();ctx.translate(r*.89,y);ctx.scale(r/25,r/25);
        ctx.rotate(-.49+.19*Math.sin(i*2)+bend*side+.033*wind*Math.sin(time*.91+i));
        ctx.fillStyle='#183326';ctx.beginPath();ctx.moveTo(-4,-4);
        ctx.quadraticCurveTo(90,-8,198,20);ctx.quadraticCurveTo(88,-4,-4,3);ctx.fill();
        for(let j=0;j<16;j++) {
          const a=j*10+31;
          ctx.save();ctx.translate(a,.00082*a*a-.07*a-2);
          ctx.rotate((j%2?.71:-.37)+Math.sin(j*4.45+i)*.72+.055*wind*Math.sin(time*.76+j)+.24*wind*high*Math.cos(j*.38+i));
          const length=49+19*Math.cos(j+i*.44);
          ctx.fillStyle=['#112c24','#263e22','#384c27','#14291d','#506031'][j%5];
          ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(length*.43,-13,length,10);
          ctx.quadraticCurveTo(length*.41,0,0,0);ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
      ctx.restore();
    }
    cane(p.width*.001,.111,30,1,-68);
    cane(p.width*.994,.052,22,-1,-98);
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
          ctx.drawImage(gl.canvas,0,0,p.width,p.height);closeCulms(ctx,p,frame);
          mode='webgl';
          frameKey=key;
          return;
        }
        waitForFrame(ctx,p);mode='loading';return;
      }catch(error){failure=String(error.message||error);}
    }
    cancelJob();
    const key=[p.width,p.height,level,p.depth,p.foliage,p.beam,p.warmth,p.intensity].join(':');
    if (!fallback||key!==fallbackKey) {
      fallback??=document.createElement('canvas');
      fallback.width=Math.max(2,Math.min(1000,p.width));
      fallback.height=Math.max(2,Math.round(fallback.width*p.height/p.width));
      paintFallback(fallback.getContext('2d'),{...p,width:fallback.width,height:fallback.height});
      fallbackKey=key;
    }
    ctx.drawImage(fallback,0,0,p.width,p.height);
    if(p.crest>0){
      ctx.save();
      ctx.scale(p.width,p.height);
      const offset=(p.story?.travel||0)*.12-(p.story?.encore||0)*.27+(p.groove?.mid||0)*.074;
      const light=ctx.createLinearGradient(.16+offset,0,.89+offset,.27);
      for(const [x,a] of [[0,0],[.24,.18],[.29,.03],[.44,.35],[.65,.08],[.73,.2],[1,0]])
        light.addColorStop(x,`rgba(255,235,154,${a*p.crest*p.beam})`);
      ctx.fillStyle=light;ctx.fillRect(0,0,1,1);ctx.restore();
    }
    if(p.story?.travel)drawLeaves2d(ctx,p,landings.map((r,i)=>{
      const f=clamp((p.story.travel-.24-i*.048)*1.94);
      return {x:r.x+Math.sin(f*8+i)*(1-f),y:core.ground(r.x,r.d)+r.top+(1-f)*3.81,
        z:-r.d,len:.25,tilt:0,turn:2.78*i+5*(1-f),opacity:f};
    }));
    drawLeaves2d(ctx,p,leaves);closeCulms(ctx,p,frame);
    mode='canvas';
  }
  function interact(x,y,now,direction=1) {
    if(!latest||latest.reduced||!latest.pace)return false;
    const {width,height,safeRects}=latest;
    const hit=(a,b)=>safeRects?.some(r=>a>=r.x&&a<=r.right&&b>=r.y&&b<=r.bottom)
      ?null:core.pickGround(mode==='webgl'?(a/width-.605)/1.18+.5:a/width,mode==='webgl'?(b/height-.555)/1.18+.5:b/height,width/height);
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

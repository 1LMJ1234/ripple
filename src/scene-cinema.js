/* Cinematic scenes share a bounded WebGL surface and the player's clock.
   Analytic surfaces and distance fields provide actual normals and occlusion.
   The gravitational lens is an artistic approximation, not a physical solver. */
(() => {
  'use strict';
  const codes = { orrery:3, singularity:4, lightsea:5 };
  const fields=window.SceneFields;
  const names=[...Object.keys(codes),...(fields?.ids()||[])];
  const clamp = (v,a,b) => Math.max(a,Math.min(b,Number(v)||0));
  const vertex = `#version 300 es
    precision highp float;
    void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
  const fragment = `#version 300 es
    precision highp float;
    #define SCENE_ID MODE
    uniform vec2 uResolution;
    uniform vec3 uAccent,uMotion,uKeyColor,uBounceColor;
    uniform vec4 uRig;
    // Smoothed bass, middle, treble and passage. These control local
    // materials and motion only. Exposure is independent of the music.
    uniform vec4 uMusic;
    uniform vec4 uGravity; // media age and weight for the two last bass attacks
    // Signed changes in the spectral balance, filtered at media time.
    // Each material decides where the low, middle and high accents land.
    uniform vec3 uGroove;
    uniform float uCrest;
    // Lead-in, first passage, returning theme, delayed material response.
    // Travel and encore can remain nonzero after a passage resolves.
    uniform vec4 uStory;
    uniform vec4 uControls;
    uniform vec4 uWaves[4];
    uniform int uWaveCount;
    uniform int uShadowSteps,uRingCount,uReefCount,uSeaSteps,uNormalSamples;
    uniform int uReedCount,uRidgeCount,uBeadCount,uSkySamples,uRippleBands,uGullCount;
    uniform float uTime,uIntensity,uImpulse,uQuality,uExposure;
    out vec4 outColor;
    const float PI=3.14159265359;
    float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    uniform highp sampler2D uGrain;
    float noise(vec3 p){
      vec3 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      vec2 address=cell.xy+cell.z*vec2(37.,17.)+f.xy+.5;
      vec2 layer=textureLod(uGrain,address/512.,0.).gb;
      return mix(layer.x,layer.y,f.z);
    }
    float fbm(vec3 p){return noise(p)*.57+noise(p*2.03)*.28+noise(p*4.13)*.15;}
    mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
    float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
    float capsule(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,v=b-a;return length(q-v*clamp(dot(q,v)/dot(v,v),0.,1.))-r;}
    float ellipsoid(vec3 p,vec3 r){float k0=length(p/r),k1=length(p/(r*r));return k0*(k0-1.)/max(k1,.0001);}
    vec2 nearest(vec2 a,vec2 b){return a.x<b.x?a:b;}
    float waveAt(vec2 point,float speed){float sum=0.;for(int i=0;i<uWaveCount;i++){if(uWaves[i].w<=0.)continue;float age=uWaves[i].z,d=length(point-uWaves[i].xy);sum+=exp(-pow((d-age*speed)/.055,2.))*exp(-age*1.7)*(1.-exp(-age*10.))*uWaves[i].w;}return min(.8,sum);}
    vec3 camera(vec2 uv,vec3 eye,vec3 target,float focal){vec3 z=normalize(target-eye),x=normalize(cross(z,vec3(0,1,0))),y=cross(x,z);return normalize(x*uv.x+y*uv.y+z*focal);}
    `;
  // Compile only the active world. Parsing the other two large shaders on
  // every cold link also delayed the first frame on lower-power GPUs.
  const coast=`
    vec3 seaSun(){
      float drift=.17*uStory.y-.41*uStory.z;
      return normalize(vec3((uRig.x-.5)*2.1+drift,.12+(.5-uRig.y)*.21+.14*uCrest,-1.));
    }
    vec3 coastalSky(vec3 d,float spread){
        vec3 horizon=vec3(.51,.188,.116),zenith=vec3(.009,.023,.078);
        vec3 color=mix(horizon,zenith,smoothstep(-.1,.53,d.y));
        vec3 sun=seaSun();
        float delta=length(d-sun);
        vec3 gold=mix(vec3(1.,.53,.17),uKeyColor,.62);
        color+=gold*(.163*fall(delta*1.52)+.359*fall(delta*5.7));
        // Low clouds catch the lower rim of the grazing sun. Reflect the
        // same formations in the sea to avoid a second, unrelated horizon.
        vec2 cloudUV=vec2(d.x/max(.29,.6+d.y),d.y);
        cloudUV+=vec2(uMotion.y*.011+.27*uMusic.w*d.y,0.);
        cloudUV+=uCrest*vec2(.61*d.x*d.y,.077*fall(delta*2.3)-.089);
        cloudUV+=vec2(.16*uStory.x-.52*uStory.z,.06*uStory.w);
        if(d.y>.015&&spread==0.){
          for(int i=0;i<uWaveCount;i++){
            if(uWaves[i].w<=0.)continue;
            vec2 offset=touchDelta(i)*vec2(3.4,8.7);
            float age=uWaves[i].z;
            float gust=fall(length(offset))*uWaves[i].w*(1.-exp(-age*6.))*exp(-age*1.36);
            cloudUV+=vec2(-.34,.046*sin(offset.x*2.4))*gust;
          }
        }
        float layer=fractal(cloudUV*vec2(1.76,11.6)+vec2(.61,3.13));
        float wisps=fractal(cloudUV*vec2(3.7,27.)+vec2(.72,-uTime*.009+layer*(.72+.41*uMusic.y)));
        float vapor=.66*layer+.37*wisps;
        float fog=fall((d.y-.116)*3.7);
        float cloud=smoothstep(.289,.74,vapor-.052)*smoothstep(.0,.16,d.y);
        cloud*=1.-.93*uCrest*fall(delta*3.8);
        float edge=fall((vapor-.492)*12.)*smoothstep(.015,.14,d.y);
        vec3 shade=mix(vec3(.109,.039,.048),vec3(.015,.013,.046),smoothstep(.0,.48,d.y));
        shade+=gold*(.079*edge+.16*fall(delta*2.6))*(1.-cloud*.44);
        color=mix(color,shade,cloud*.91);
        // The overcast breaks around the moving sun. Reflected sky
        // shares the exact angular penumbra of these shafts.
        vec2 away=d.xy-sun.xy;
        float angle=away.x/max(.064,abs(away.y)+.044);
        float opening=value2(vec2(angle*3.1+.62*uStory.y-.075*uMotion.y,9.67));
        float shafts=smoothstep(.04,.18,-away.y)*fall(angle*.77)*(1.-cloud);
        float openingStage=smoothstep(.13,.81,uCrest+.18*uStory.w);
        color+=gold*shafts*sq(opening)*(.017+.26*openingStage+.057*uStory.w);
        color+=vec3(.27,.091,.068)*fall((vapor-.423)*9.)*fog*openingStage;
        // Gulls riding the updraft over the bright water. Different
        // wingspans, inclinations and phases avoid a mechanical row.
        if(d.y>.014&&d.y<.43&&d.x<.36&&spread==0.){
          for(int j=0;j<uGullCount;j++){
            float k=float(j),seed=seed2(vec2(31.7,k));
            float bank=.4*sin(.21*uTime+seed*7.);
            float scale=.016+.032*seed;
            vec2 site=vec2(-.288+.084*k+.119*sin(.087*uTime+.32*k),
              .058+.065*seed+.026*cos(.24*uTime+k)+(.068+.099*seed)*openingStage);
            vec2 p=(d.xy-site)/scale;
            float taper=sat(1.-abs(p.x));
            float lift=.26+.286*sin(1.24*uTime+9.6*seed);
            float edge=p.y-bank*p.x-lift*sin(abs(p.x)*2.11)+.189*sq(p.x);
            float shape=fall(edge/(.127*taper+.031))*smoothstep(0.,.24,taper);
            color=mix(color,vec3(.051,.029,.036),shape*smoothstep(.035+.106*k,.43+.13*k,openingStage));
          }
        }
        color+=gold*.253*edge*fog*fall(delta*1.79);
        color+=vec3(1.,.68,.336)*(.57*fall(delta*14.)+3.6*(1.-smoothstep(.031-spread*.33,.034+spread*.67,delta)))*(1.-.65*cloud);
        color+=vec3(.25,.077,.043)*fall(d.y*29.);
        // Two overlapping folded headlands belong to the sky model.
        // They are occluded and mirrored by the same wave normals.
        if(d.y<.36){
          float cape=abs(d.x+.31);
          float tip=smoothstep(.15,.63,cape);
          float jag=fractal(vec2(d.x*11.73+.17,21.37));
          float cliff=tip*(.034+.18*jag+.038*value2(vec2(d.x*66.,.81)));
          float ridge=1.-smoothstep(cliff-.002-spread,cliff+.001+spread,d.y);
          vec3 shore=mix(vec3(.057,.033,.071),vec3(.411,.176,.123),fall(delta*2.91));
          float strata=fractal(vec2(d.x*31.+d.y*8.,d.y*14.21));
          shore+=vec3(.048,.027,.012)*strata;
          // Let a shelf of warm vapour separate the far ridge from the near one.
          shore+=gold*vec3(.108,.054,.038)*fall(d.y*15.)*(.48+.63*strata);
          color=mix(color,shore,.79*ridge*smoothstep(.0,.008+spread,cliff));
          float spur=cliff*.67+.038*tip*strata-.032;
          vec3 promontory=vec3(.015,.018,.041)*(.83+.46*strata);
          promontory+=vec3(.033,.018,.019)*fall(d.y*34.)*(.57+.78*strata);
          color=mix(color,promontory,.96*(1.-smoothstep(spur-.002-spread,spur+.002+spread,d.y)));
          color+=gold*.126*fall((d.y-.012)*73.)*fall(delta*3.26);
        }
        return color;
    }
  `;
  const instrument=`
    vec3 studio(vec3 d){
      vec3 base=mix(vec3(.008,.018,.041),vec3(.17,.23,.36),smoothstep(-.15,.85,d.y));
      float grille=fract(3.91*d.x+.61*d.z);
      float lamp=fall((d.y+.17+.27*d.z)*8.);
      base+=vec3(1.12,.47,.21)*lamp*(.085+.61*fall((grille-.47)*6.));
      float left=exp(-pow((d.x+.57)/.22,2.)-pow((d.y-.48)/.72,2.))*smoothstep(.15,.6,d.z);
      float right=exp(-pow((d.x-.52)/.16,2.)-pow((d.y-.24)/.65,2.))*smoothstep(.1,.65,d.z);
      return base+mix(uKeyColor,uAccent,.14)*left*1.6+uBounceColor*right*.83;
    }
    const vec3 antique=vec3(.83,.44,.136);
    const vec3 platinum=vec3(.68,.79,.88);
    uniform vec4 uOrbits[3];
    uniform int uMarchSteps;
    uniform vec3 uSatellite;
    vec3 localPoint(vec3 centre,float id){
      vec3 q=centre;
      // Each ring pivots about a separate axis. Apply the rotation in
      // model space to preserve contact, the inlay and cast shadows.
      vec4 a=uOrbits[int(id)];
      q.xy=mat2(a.x,-a.y,a.y,a.x)*q.xy;
      q.yz=mat2(a.z,-a.w,a.w,a.z)*q.yz;
      return q;
    }
    float orbitRadius(float id){return .83+id*.218;}
    vec3 heart(){return vec3(0,1.62+sin(uTime*.11)*.018,0);}
    vec2 model(vec3 p){
      // Each independently rotating ring carries its own meridian, inlaid
      // scale and opposing bearing caps. The rings float freely in space.
      vec3 center=p-heart();
      float sphere=length(center);
      vec2 hit=vec2(sphere-.283,5.);
      // Include the moon in the distance field, including shadow rays.
      hit=nearest(hit,vec2(length(center-uSatellite)-.089,9.));
      if(sphere<.681)return nearest(hit,vec2(.75-sphere,5.));
      for(int i=0;i<uRingCount;i++){
        float id=float(i);
        vec3 q=localPoint(center,id);
        float radius=orbitRadius(id);
        vec2 section=vec2(length(q.xz)-radius,q.y);
        vec2 b=abs(section)-vec2(.037,.041);
        float d=length(max(b,0.))+min(max(b.x,b.y),0.)-.0125;
        // Small relief at a rim catches light at grazing angles.
        d=min(d,length(vec2(section.x-.046,abs(section.y)-.031))-.009);
        hit=nearest(hit,vec2(d,id+2.));
        vec3 bearing=vec3(q.x,q.y,abs(q.z)-radius);
        float cap=length(bearing)-.077;
        hit=nearest(hit,vec2(cap,6.+id));
      }
      return hit;
    }
    // Use the exact gradient of the hit surface. The old tetrahedron
    // approximation marched all three gimbals four more times per hit.
    vec3 normalAt(vec3 p,float id){
      vec3 centre=p-heart();
      if(id==5.)return normalize(centre);
      if(id==9.)return normalize(centre-uSatellite);
      float band=id>=6.?id-6.:id-2.;
      vec3 q=localPoint(centre,band);
      float radius=orbitRadius(band);
      vec3 n;
      if(id>=6.)n=normalize(q-vec3(0.,0.,sign(q.z)*radius));
      else{
        vec2 uv=vec2(length(q.xz)-radius,q.y);
        vec2 box=uv-clamp(uv,vec2(-.037,-.041),vec2(.037,.041));
        vec2 rim=uv-vec2(.046,sign(uv.y)*.031);
        vec2 normal=length(rim)+.0035<length(box)?rim:box;
        if(dot(normal,normal)<1e-10)normal=vec2(0.,1.);
        vec2 radial=normal.x*normalize(q.xz);
        n=normalize(vec3(radial.x,normal.y,radial.y));
      }
      vec4 a=uOrbits[int(band)];
      n.yz=mat2(a.z,a.w,-a.w,a.z)*n.yz;
      n.xy=mat2(a.x,a.y,-a.y,a.x)*n.xy;
      return n;
    }
    float shadow(vec3 p,vec3 l){
      float shade=1.,t=.026;
      for(int i=0;i<uShadowSteps;i++){
        float d=model(p+l*t).x;
        shade=min(shade,10.*d/t);
        if(d<.003)break;
        t+=clamp(d,.027,.255);
      }
      return sat(shade);
    }
    vec3 surface(vec3 p,vec3 n,vec3 view,float id){
      vec3 center=p-heart();
      vec3 light=normalize(vec3(-.54+.41*uMusic.w,.81,.911));
      float nv=sat(dot(n,view)),nl=sat(dot(n,light));
      float fresnel=pow(1.-nv,4.);
      vec3 ref=reflect(-view,n);
      vec3 ambient=studio(ref);
      ambient+=uKeyColor*(.94*fall((ref.y-.62)*8.)+.57*fall((ref.x+.3)*31.));
      ambient+=uBounceColor*(.23*fall((ref.y+.47)*19.)+.72*fall((ref.x-.8)*14.));
      float visibility=.43+.57*shadow(p+n*.008,light);
      float shine=pow(sat(dot(n,normalize(light+view))),92.);
      vec3 base=antique;
      vec3 emission=vec3(.0);
      if(id<4.5){
        float band=id-2.;
        vec3 q=localPoint(center,band);
        float a=atan(q.z,q.x)/TAU+.5;
        float r=length(q.xz)-orbitRadius(band);
        float v=abs(q.y)>.044?abs(r):abs(q.y);
        float major=1.-smoothstep(.017,.043,abs(fract(a*12.+.5)-.5));
        float shortMark=1.-smoothstep(.04,.16,abs(fract(a*72.+.5)-.5));
        float ticks=shortMark*smoothstep(.011,.027,v)+major*(1.-smoothstep(.036,.044,v));
        if(uQuality<.5)ticks=major;
        float track=fall((v-.031)*390.);
        // Each brass rail has its own inlay, illuminated on the side
        // facing the globe and reflected back into the polished groove.
        float angle=TAU*a*2.+uMotion[int(band)]+band*2.1+uMusic[int(band)]*2.43+uGroove[int(band)]*1.89;
        // Move a glint along successive engraved graduations, never the frame.
        float hand=angle*.5-2.6*uStory.y-2.*uStory.z;
        float glint=fall(sin(hand)*10.)*(.15+.79*uCrest+uImpulse);
        float inlayLight=.11+.58*sq(.5+.5*sin(angle))+glint;
        emission+=uKeyColor*glint*(.4+.52*ticks);
        float grooves=sin((r+q.y)*432.);
        vec3 shell=id==3.?antique:id==4.?platinum:vec3(.204,.297,.421);
        vec3 inlay=id==3.?vec3(.024,.033,.044):antique;
        base=mix(shell,inlay,sat(.59*ticks+.57*track))*(.947+.043*grooves);
        float orient=abs(fract(a*4.+.5)-.5);
        float slot=fall(orient*56.)*fall(v*63.);
        emission+=vec3(1.,.64,.28)*((.039+.18*inlayLight)*ticks+.49*slot);
        emission+=mix(platinum,antique,.5*band)*(.38*track+.051)*inlayLight;
        emission+=platinum*.069*fall(v*643.)*sat(.71+.52*sin(a*132.));
      }else if(id==9.){
        base=mix(platinum,antique,.57+.41*sin(41.*n.y));
        emission+=vec3(.96,.38,.09)*(.129+.56*fresnel+.31*fall(n.y*16.));
      }else if(id==5.){
        // Longitude and latitude etched into a blue enamel globe.
        vec3 q=normalize(center);
        q.xz=rot(uMotion.y*.36+.62*uMusic.y+.34*uGroove.y)*q.xz;
        vec2 sphere=vec2(atan(q.z,q.x),asin(clamp(q.y,-1.,1.)))/PI;
        vec2 lines=abs(fract(sphere*vec2(8.,8.)+.5)-.5);
        float grid=fall(min(lines.x,lines.y)*21.);
        float marble=fbm(q*3.6);
        vec3 enamel=mix(vec3(.003,.039,.14),vec3(.003,.34,.41),smoothstep(.31,.63,marble));
        float coast=fall((marble-.48)*58.);
        base=mix(enamel+platinum*pow(marble,6.),antique,sat(.52*grid+.61*coast));
        emission+=vec3(.124,.467,.713)*(fresnel+.16*marble);
        emission+=vec3(.93,.47,.19)*coast*.171;
        emission+=antique*.29*grid;
        emission+=platinum*.047*marble*(1.-grid);
        emission+=vec3(.052,.173,.174)*marble*nl;
      }else{
        vec3 q=localPoint(center,id-6.);
        float dotTop=abs(q.y)/.077;
        float bezel=fall((dotTop-.663)*13.);
        if(dotTop>.718)base=vec3(.056,.107,.21);
        else if(dotTop<.32)base=platinum;
        emission+=antique*bezel*.19;
      }
      float ao=clamp(model(p+n*.038).x/.038,.41,1.);
      vec3 color=base*(.017+.08*nl+.39*fresnel+ambient*.96+shine*1.21);
      float inFocus=smoothstep(-.87,.48,dot(center,normalize(view)));
      color=color*ao*visibility+emission;
      color=mix(vec3(.009,.016,.027)+color*.53,color,inFocus);
      color+=platinum*.22*pow(sat(dot(n,normalize(vec3(.61,-.12,.35)))),15.);
      return color*(uControls.z*(1.04+.38*uImpulse));
    }
    vec3 vault(vec2 uv){
      // Lacquer beyond the focus plane. Keep the transit engravings out
      // of the silhouette and let only the key-facing arc catch the light.
      float r=length(uv);
      float light=fall(length(uv-vec2(-.23,.54))*1.36);
      vec3 color=vec3(.0014,.0041,.012);
      color+=vec3(.016,.041,.073)*light;
      color+=vec3(.061,.023,.009)*fall(length(uv-vec2(.41,.28))*1.91);
      color+=stars(uv*.89,.41)*.17;
      float angle=atan(uv.y,uv.x)/TAU+.058*uStory.y-.123*uStory.z;
      float side=fall(length(uv-vec2(.19,.59))*1.69);
      float moonShadow=fall(length(uv-.52*uSatellite.xy-vec2(.08,-.12))*7.41);
      vec2 grainUV=rot(.24)*uv;
      float grain=fractal(grainUV*vec2(7.3,8.2));
      vec3 lacquer=vec3(.003,.014,.027)+vec3(.037,.093,.109)*light;
      color+=lacquer*(.24+.25*grain);
      color+=platinum*.033*fall((r-.907)*101.)*light;
      color+=antique*(.118*fall((r-.86)*94.)+.064*fall((r-.871)*88.))*side;
      float tick=abs(fract(angle*84.)-.5);
      color+=antique*fall(tick*6.)*.123*fall((r-.817)*32.)*side;
      float root=.764+.18*cos(angle*TAU-.29);
      float meridian=cos(angle*TAU*6.);
      float petal=fall((r-.653-.088*meridian)*74.);
      float points=length(vec2(.42*sin(6.*TAU*angle),r-root));
      float engraving=fall((r-.746-.044*meridian)*129.)*smoothstep(.09,.38,tick);
      color+=(.19+.81*side)*uCrest*(antique*petal*.074+platinum*fall(points*36.)*.34+engraving*antique*.29);
      return color*(1.-.63*moonShadow);
    }
    vec3 solids(vec2 uv){
      float aspect=clamp(uResolution.x/uResolution.y,.81,1.9);
      uv-=vec2(.284*aspect-uFrame.z*.64,-.038);
      uv*=max(.714,.82/max(.74,aspect))+.013*sin(uTime*.05);
      uv=rot(.29-.094*uStory.x+.19*uStory.z)*uv;
      vec3 eye=vec3(1.55,1.9,3.6);
      vec3 ray=camera(uv,eye,vec3(0,1.62,0),1.81);
      float eyeDistance=length(heart()-eye);
      float closest=length(cross(ray,heart()-eye));
      vec3 color=vault(uv);
      if(closest>1.38)return color;
      float t=eyeDistance-1.4,materialId=-1.;
      for(int i=0;i<uMarchSteps;i++){
        vec3 p=eye+ray*t;
        vec2 hit=model(p);
        if(hit.x<max(.0013,t*.00042)){materialId=hit.y;break;}
        t+=max(.0024,hit.x*.877);
        if(t>eyeDistance+1.41)break;
      }
      if(materialId<0.)return color;
      vec3 point=eye+ray*t;
      return surface(point,normalAt(point,materialId),-ray,materialId);
    }
  `;
  const ocean=`
    float water(vec2 p){
      vec2 world=p;p*=clamp(uControls.y,.65,1.4);
      vec2 current=vec2(sin(p.y*1.7+uMotion.y*.2),cos(p.x*1.3-uMotion.y*.17));
      p+=current*vec2(.157+.081*uMusic.x,.159+.079*uMusic.y);
      // Keep distant waves registered to the horizon while the new swell
      // crosses the previous one. A rotating water plane slides at infinity.
      float distanceToEye=length(world-vec2(0.,4.4));
      p=rot((.37*uCrest-.58*uStory.z)/(1.+.0028*sq(distanceToEye)))*p;
      // A rising roller bends the reflected cape. Advance one face of
      // the swell instead of sliding or brightening the entire water plane.
      float run=p.x*.54+p.y*.39+uMotion.x*.38;
      float bend=uGroove.x*fall((world.y+.36*world.x-1.1)*.34);
      float broad=sin(run+.523*bend)*.084;
      broad+=.064*bend*sin(p.y*1.14-.38*p.x+uMotion.x*.73);
      broad+=uCrest*(.103*sin(-p.x*.33+p.y*1.14+uMotion.x*.53)+.036*cos(p.x*1.91-p.y*.63));
      // A long swell presents two mirrored faces. As the crossing swell
      // joins them, the nearly planar portion catches an unbroken sun path.
      float facet=.71*p.y+.23*p.x+.38*uMotion.x+.63*uStory.w+.376*uGroove.y;
      float facet2=.61*p.y-.32*p.x+.38*uMotion.x-.78;
      float crestFace=mix(sin(facet),sin(facet2),uStory.z);
      broad=mix(broad,.145*crestFace,.54*uStory.y);
      broad+=sin(-p.x*.84+p.y*.71-uMotion.x*.29)*.041+sin(p.x*1.66+p.y*.21+uMotion.x*.43)*.023;
      // Crossed wave trains break up long parallel ridges. Fine waves lose
      // amplitude with distance before they become subpixel shimmer.
      float ripple=0.,frequency=3.2,amplitude=.0123;
      float footprint=distanceToEye*distanceToEye/uResolution.y;
      vec2 direction=normalize(vec2(.78,.63));
      for(int band=0;band<uRippleBands;band++){
        float bandWeight=1.-smoothstep(.39,2.3,frequency*footprint);
        if(bandWeight<=0.)break;
        float phase=dot(p,direction)*frequency+uMotion.z*(.64+float(band)*.19);
        phase+=dot(current,direction)*(1.12*uMusic.z+.355*uGroove.z);
        phase+=sin(dot(p,direction.yx)*.74-uMotion.y*.12)*1.3;
        ripple+=sin(phase)*amplitude*bandWeight/(1.+distanceToEye*frequency*.011);
        direction=rot(1.19)*direction;frequency*=1.83;amplitude*=.47;
      }
      vec2 cap=p+vec2(sin(p.y*.93-uMotion.x*.13),cos(p.x*.71+uMotion.x*.11))*.72;
      float fine=value2(cap*10.+vec2(-uMotion.z*.34,uTime*.13))-.5;
      ripple+=fine*.0041*(1.-smoothstep(.028,.24,footprint));
      float smoothFace=fall(crestFace*2.8)*uStory.y;
      return (broad+ripple*(1.-.83*smoothFace))*(1.-smoothstep(9.,32.,distanceToEye));
    }
    vec3 strandline(vec3 seaColor,vec2 uv,vec2 world,vec3 sunlight,float height){
      if(uv.y>-.19)return seaColor;
      vec2 p=uv;
      float tr=uStory.y,ret=uStory.z;
      float low=fractal(world*vec2(.84,1.21)+uTime*.018);
      float rough=value2(p*vec2(83.,174.)+.17*low);
      float pebble=value2(p*vec2(318.,446.));
      float tide=.062*sin(.43*uTime+.847*low)+.066*uStory.x-.097*uCrest-.059*uStory.w;
      float line=-.736-.12*p.x+.051*sin(4.27*p.x+.38*tr)+.088*(low-.43)+tide;
      float runup=fall((p.x+.12)*1.07)*(.63+.37*sin(5.*p.x+.38*tr));
      line-=.086*uGroove.x*runup+.046*uGroove.y*fall((p.x-.56)*3.6);
      float range=p.y-line;
      float slope=range+.024*rough+.011*pebble+.016*fractal(p*vec2(23.,74.)+tide);
      float dry=1.-smoothstep(-.01,.006,slope);
      float wet=fall((range+.076)*6.8);
      float slopeLight=fall((p.x+.63-.36*tr+.31*ret+.19*rough-.13*uGroove.z)*2.71);
      float trough=fall((range+.203+.069*low)*24.);
      vec3 sand=mix(vec3(.019,.012,.021),vec3(.129,.047,.027),.16+.61*low);
      sand*=.48+.19*rough+.076*pebble;
      sand+=vec3(.092,.083,.113)*wet*(.27+.24*rough);
      sand+=vec3(.049,.046,.072)*wet*fall((range+.043)*31.)*(.33+.18*pebble);
      sand+=sunlight*slopeLight*(.069+.297*wet+.125*trough)*(.63+.47*pebble);
      float fringe=fractal(world*5.82+vec2(.11*uTime,.71*low));
      float seaFoam=fall((slope-.022)*31.)*smoothstep(.32,.69,fringe+.19*pebble);
      seaFoam+=fall(slope*123.)*(.27+.34*rough);
      // The second breaker leaves separated lace on the retreating swash.
      float remnant=slope-.095-.036*low-.022*sin(11.*p.x+uMotion.x);
      seaFoam+=fall(remnant*64.)*smoothstep(.34,.72,fringe+.13*rough)*(.13+.59*uStory.w);
      // The second breaker catches capillary spray and lifts a turquoise
      // fringe in the shallow water before it lands on the same slope.
      float lift=smoothstep(.05,.84,uCrest+.32*uStory.w);
      float band=slope-.176-.079*cos(4.8*p.x+.36*uMotion.x)-.026*sin(16.7*p.x+uMotion.x);
      float lip=fall((band-.034*(rough-.37))*29.);
      float sweep=smoothstep(.14,.46,fringe+.17*pebble)*fall(p.x*.76);
      seaColor+=vec3(.021,.156,.181)*lift*fall((band-.027)*13.)*sweep;
      seaFoam+=lift*lip*sweep*(.25+.76*rough);
      float beads=fall((band+.032*pebble+.02-.053*rough)*15.)*smoothstep(.624,.924,pebble);
      seaFoam+=beads*lift*(.39+.48*sweep);
      vec3 c=mix(seaColor,sand,dry);
      c+=vec3(.68,.69,.65)*seaFoam*(.21+.25*pebble);
      // Scattered basalt breaks the swash. Each rock has a flat wet foot,
      // an illuminated crest and a rough reflection beneath it.
      for(int i=0;i<uReefCount;i++){
        float k=float(i);
        float seed=seed2(vec2(k,39.8));
        // Two uneven reefs flanking the open reflection path.
        float x=i==0?-1.47:i==1?-1.18:i==2?-1.025:i==3?.578:i==4?.971:1.374;
        float y=i==0?-.654:i==1?-.578:i==2?-.541:i==3?-.633:i==4?-.817:-.726;
        float w=i==0?.388:i==1?.205:i==2?.075:i==3?.113:i==4?.254:.417;
        vec2 q=(uv-vec2(x,y))/w;
        float chip=value2(q*vec2(7.,3.8)+k);
        float grit=value2(q*vec2(17.,14.)+k);
        float face=q.y+.025*grit+.071*chip;
        float slopeX=q.x-.37*max(.0,q.y);
        float top=max(.0,min(.29+seed*.19+.118*slopeX,.79-abs(slopeX-.16)));
        top+=.078*(grit-.52)+.182*(chip-.45)+.069*cos(11.*slopeX+4.6*seed);
        top*=1.-smoothstep(.77,.993,abs(slopeX));
        float rock=1.-smoothstep(.79+.081*chip,1.03,abs(slopeX)+.31*max(.0,-face));
        float rim=fall((face-top)*28.);
        float base=q.y+.113*height-.036*sq(slopeX)+.014*grit;
        vec3 black=vec3(.006,.007,.015)*(.57+.53*low);
        black+=vec3(.117,.086,.129)*sq(sat(top-.06))*(.14+.54*pebble);
        black+=sunlight*(.21*rim+.035*chip)*sat(.52-.39*slopeX)*(.43+.25*grit);
        black+=vec3(.042,.072,.101)*sq(chip)*smoothstep(.09,.45,face);
        float shadow=fall((slopeX+.14*rough)*1.49)*fall((base+.072)*3.57);
        c*=1.-.69*shadow;
        c=mix(c,black,rock*(1.-smoothstep(top-.018,top+.022,face))*smoothstep(-.031,.036,base));
        vec3 lip=mix(sunlight*.027,vec3(.054,.083,.092),smoothstep(-.028,.064,slope));
        c+=lip*rock*fall((base+.021+.035*(rough-.5))*34.)*(.27+.91*rough)*smoothstep(.0,.15,top);
      }
      return c;
    }
    vec3 seaNormal(vec2 uv,vec3 eye,vec3 ray,out vec3 p,out float t,out float tap,out vec2 micro){
      float bound=(.32+.124*uCrest)*clamp(uControls.x,.2,2.);
      float stretch=eye.y/-ray.y;
      // Fade out unresolved displacement before the distant-plane cutoff.
      float depth=uControls.x*(1.-smoothstep(22.,32.,stretch))/(1.+.0021*sq(stretch));
      t=stretch;p=eye+ray*t;
      if(stretch<32.){
        // Secant correction on a bounded height field keeps the near
        // reflection continuous, even across sub-pixel changes in camera tilt.
        float a=(eye.y-bound)/(-ray.y),b=(eye.y+bound)/(-ray.y);
        float above=bound,below=bound;
        for(int i=0;i<uSeaSteps;i++){
          t=mix(a,b,clamp(above/max(.00001,above+below),.06,.94));
          p=eye+ray*t;
          float gap=p.y-water(p.xz)*depth;
          if(abs(gap)<.0001)break;
          if(gap>0.){a=t;above=gap;}else{b=t;below=-gap;}
        }
      }
      vec2 e=vec2(.011+.27*t*t/uResolution.y,0);
      vec3 n=vec3(0,1,0);
      if(stretch<32.){
        // Keep a single copy of the wave field for all four normal samples.
        vec2 slope=vec2(0.);
        for(int i=0;i<uNormalSamples;i++){
          vec2 axis=i<2?vec2(1.,0.):vec2(0.,1.);
          vec2 direction=(i%2==0)?axis:-axis;
          slope+=direction*water(p.xz-direction*e.x);
        }
        n=normalize(vec3(slope.x*depth,2.*e.x,slope.y*depth));
      }
      vec2 wake=vec2(0.);
      for(int i=0;i<uWaveCount;i++){
        if(uWaves[i].w<=0.)continue;
        vec2 touch=touchDelta(i)*vec2(1.,1.9);
        float age=uWaves[i].z,radius=length(touch),front=(radius-.39*age)/(.031+.036*age);
        wake+=touch/max(.001,radius)*sin(5.*front)*fall(front)*uWaves[i].w*(1.-exp(-age*18.))*exp(-1.41*age);
      }
      tap=length(wake);
      vec2 fineNoise=p.xz*vec2(26.,52.)+vec2(uTime*.53,uTime*.64);
      micro=vec2(value2(fineNoise),value2(fineNoise+19.))-.5;
      vec2 fleck=micro*.047*(1.-smoothstep(.014,.127,t*t/uResolution.y))+.124*wake;
      vec2 ripples=vec2(value2(uv*vec2(17.,168.)+uMotion.z*.43),value2(uv*vec2(11.,129.)-uMotion.z*.57))-.5;
      ripples+=.44*(vec2(value2(uv*vec2(41.,247.)-uMotion.x*.51),value2(uv*vec2(22.,201.)+uMotion.x*.61))-.5);
      fleck+=ripples*.056*smoothstep(6.,18.,t)*(1.-smoothstep(44.,178.,t));
      return normalize(n+vec3(fleck.x,0.,fleck.y));
    }
    vec3 sea(vec2 uv){
      uv.x+=uFrame.z+.059;
      uv.y-=.054;
      vec3 eye=vec3(0,1.48,4.4),ray=camera(uv,eye,vec3(0,.25,-6.),1.5);
      bool aboveWater=ray.y>=-.004;
      vec3 p,n,reflected=ray;
      float t=0.,tap;
      vec2 micro;
      if(!aboveWater){
        n=seaNormal(uv,eye,ray,p,t,tap,micro);
        reflected=reflect(ray,n);
      }
      // Direct and reflected views share one compiled sky, including
      // the silhouettes at the horizon. Only water needs a second ray.
      float distanceBlur=smoothstep(5.,26.,t);
      float horizonWeight=.22*smoothstep(15.,55.,t)+.78*smoothstep(37.,245.,t);
      vec3 horizon=vec3(0.),reflection=vec3(0.);
      // Near water only needs the reflected ray. Far away the reflected
      // sky converges to the horizon, so skip the unused sample there too.
      for(int i=0;i<uSkySamples;i++){
        if(i==0&&horizonWeight>=1.)continue;
        if(i==1&&horizonWeight<=0.)break;
        vec3 direction=i==0?reflected:vec3(ray.x,.002,ray.z);
        float blur=i==0?.029+.054*distanceBlur:.032*(1.-smoothstep(49.,206.,t));
        vec3 sky=coastalSky(direction,aboveWater?0.:blur);
        if(aboveWater)return sky;
        if(i==0)reflection=sky;else horizon=sky;
      }
      vec3 sun=seaSun();
      float grazing=sat(1.-dot(n,-ray));
      float fresnel=.02+.98*pow(grazing,5.);
      vec3 body=mix(vec3(.003,.018,.028),vec3(.010,.044,.051),smoothstep(-.08,.15,p.y));
      vec3 lee=mix(vec3(.016,.021,.037),vec3(.131,.066,.054),fall((ray.x-sun.x)*2.7));
      vec3 environment=mix(lee,reflection,smoothstep(-.103,.105,reflected.y));
      vec3 color=mix(body,environment,fresnel*.79+.08);
      float spec=pow(sat(dot(reflected,sun)),mix(653.,219.,smoothstep(12.,80.,t)));
      color+=uKeyColor*tap*(.047+.25*max(0.,micro.y));
      color+=uKeyColor*spec*2.33;
      color+=uBounceColor*pow(max(0.,n.y),12.)*.017*(1.-fresnel);
      float crest=smoothstep(.024,.143,p.y)*sq(grazing);
      color+=vec3(.022,.117,.128)*crest*(.68+.67*uMusic.x);
      float surf=fractal(p.xz*vec2(3.2,5.8)+uMotion.x*.41);
      float spill=smoothstep(.139,.198,p.y+.068*(surf-.48))*(.12+.67*smoothstep(.31,.71,surf));
      // Transmitted light under each windward crest. Break the rim into
      // capillaries in the trough, while retaining the distant silhouette.
      float incidence=sat(dot(-ray,sun)*.5+.5);
      float lip=smoothstep(.048,.135,p.y)*smoothstep(-.16,.49,n.z);
      float clear=fall((p.y-.109)*12.)*(1.-fresnel);
      color+=vec3(.016,.146,.164)*lip*clear*(.26+.46*uStory.y+.58*uCrest+.52*surf);
      color+=mix(vec3(.48,.56,.55),vec3(.92,.658,.392),incidence)*spill*
        (.19+.68*uCrest+.21*uStory.w)*(.54+.79*surf);
      float line=fall((p.y-.098+micro.x*.016)*23.);
      color+=uKeyColor*.047*line*pow(sat(1.-n.y+.73),6.);
      color=mix(color,horizon,horizonWeight);
      return strandline(color,uv,p.xz,vec3(1.,.46,.209),p.y);
    }
  `;
  const lens=`
    // A uniform bound keeps ANGLE from expanding the accretion integrator
    // into 96 separate blocks during the first link on a fresh profile.
    uniform int uLensSteps;
    // Strain acts on rays before tracing the lens. A travelling pair of
    // compression and rarefaction fronts bends the original star field.
    vec2 strain(vec2 kick,vec2 p){
      if(kick.y<=0.)return vec2(0.);
      float t=kick.x;
      float envelope=kick.y*smoothstep(0.,.24,t)*(1.-smoothstep(.56,1.8,t));
      // A tilted tidal shear. Let the dust carry two unequal lobes of the
      // same disturbance. The shadow is stable and no circular line is added.
      vec2 d=p/max(length(p),.001);
      vec2 axis=rot(.32-.63*t)*d;
      float shear=axis.x*axis.x-axis.y*axis.y;
      float r=length(p)*(1.+.095*shear);
      float x=(r-.24-t*(.733-.119*t))/(.084+.056*t);
      float packet=fall(x)*(.19+.81*shear*shear);
      return envelope*packet*vec2(x*shear,1.+.24*d.x);
    }
    vec3 singularity(vec2 uv){
      // As the disc precesses the near arc exposes its far side.
      float aspect=clamp(uResolution.x/uResolution.y,.78,1.93);
      // Keep the shadow off the left rail and above the lower caption on
      // narrow windows. In observation mode an open star field remains.
      float narrow=1.-smoothstep(1.20,1.96,aspect);
      uv+=vec2((.294-.12*narrow)*aspect-.78*narrow*uFrame.z,-.042-.48*uFrame.z);
      uv=rot(.191+uFrame.x*.043-.36*uCrest-.14*uStory.x+.53*uStory.z)*uv;
      uv*=.615+.052*narrow-.018*uStory.y+.21*narrow*uFrame.z;
      vec2 front=strain(uGravity.xy,uv);
      float lensRadius=length(uv);
      vec2 radialDir=uv/max(.001,lensRadius);
      float contact=pressure(.54);
      uv-=(radialDir+vec2(-radialDir.y,radialDir.x)*.22)*(.026*front.x+.039*contact)*smoothstep(.25,.416,lensRadius);
      uv.y+=.005*front.x*radialDir.x*smoothstep(.24,.41,lensRadius);
      vec3 eye=vec3(0,.96+.17*uFrame.y,5.6),ray=camera(uv,eye,vec3(0,0,0),1.97);
      float incline=clamp(.097*uCrest-.045*uStory.w+.052*uStory.y-.193*uStory.z,-.126,.132);
      eye.yz=rot(incline)*eye.yz;
      ray.yz=rot(incline)*ray.yz;
      vec3 p=eye;
      vec3 emission=vec3(0);bool captured=false;float trans=1.;
      float closest=length(cross(eye,ray));
      float glow=uControls.z*.91;
      vec3 cool=vec3(.24,.46,.92);
      vec3 warm=vec3(1.,.382,.107);
      float rip=pressure(.36)+.18*front.y;
      for(int i=0;i<uLensSteps;i++){
        float r=length(p);if(r>5.8&&i>36)break;if(r<.49){captured=true;break;}
        if(r>.70&&r<2.24&&abs(p.y)<.16){
          // Differential transport carries matter along the spiral. The hole
          // and its gravitational lens remain stationary throughout.
          float layerY=p.y-.041*uGroove.x*p.x*(1.-smoothstep(1.25,2.19,r));
          float density=exp(-abs(layerY)/(.022+r*.025))*(1.-smoothstep(1.68,2.24,r));
          density*=1.-smoothstep(.083,.16,abs(p.y));
          float filaments=.4+.6*noise(vec3(p.x*11.+uMotion.y*.07,p.z*11.,r*7.+uMusic.x*p.x));
          emission+=vec3(.46,.154,.055)*density*filaments*.054*trans;
          float tide=atan(p.z,p.x)-uMotion.y*.13+.54*uStory.w+.34*uGroove.y;
          float band=sin(31.*r+3.*tide+filaments);
          emission+=vec3(.84,.51,.23)*density*trans*(.046+.116*pow(sat(.5+.5*band),9.));
        }
        vec3 next=p+ray*.11;
        if(p.y*next.y<=0.){
          vec3 crossing=mix(p,next,clamp(p.y/(p.y-next.y),0.,1.));float radius=length(crossing.xz);
          if(radius>.66&&radius<2.14){
            float angle=atan(crossing.z,crossing.x),temperature=pow(clamp((2.14-radius)/1.48,0.,1.),.9);
            float flow=angle-uMotion.y*(.12+.55/pow(radius,1.5));
            flow+=.34*temperature*uMusic.w+.14*uMusic.y*sin(3.*angle-radius*4.);
            flow+=.38*uGroove.y*(1.-temperature)+.14*uGroove.x*sin(2.*angle-radius*3.);
            float turbulence=fbm(vec3(cos(flow)*radius*5.,sin(flow)*radius*5.,radius*11.));
            float phase=radius*91.+turbulence*19.+sin(flow*5.+radius*3.)*2.7;
            // Intersections occur at different steps in adjacent pixels.
            // Derivatives here were undefined in diverging control flow.
            float footprint=(.61*2./uResolution.y)*(5.6/1.97)*194.;
            footprint*=inversesqrt(.084+ray.y*ray.y);
            float thread=.65+.35*pow(.5+.5*sin(phase),3.)*(1.-smoothstep(.75,2.5,footprint));
            float plasma=value2(vec2(radius*46.,radius*7.9+sin(flow*3.)*(2.7+.92*uMusic.z)));
            float fluid=.147+1.12*smoothstep(.20,.78,turbulence+.068*plasma)*(.69+.54*plasma);
            float doppler=.77+.46*clamp(dot(ray,normalize(vec3(-crossing.z,0,crossing.x))),-1.,1.);
            float fade=smoothstep(.66,.77,radius)*(1.-smoothstep(1.72,2.14,radius));
            vec3 heat=mix(vec3(.16,.033,.021),vec3(1.61,1.17,.626),pow(temperature,1.32));
            float blueShift=smoothstep(.38,1.1,doppler)*smoothstep(.26,.95,temperature);
            heat=mix(heat,vec3(1.13,1.57,2.02),.74*blueShift);
            // Trace the very same hot stream at every intersection of
            // the bent ray with the disc, including higher-order images.
            float winding=flow-.73-1.53*uStory.y-2.11*uStory.z-.79*uGroove.z;
            float lane=radius-1.37+.21*sin(winding*2.+.81)+.136*uGroove.x*cos(winding*3.);
            float stream=fall(lane*11.)*fall(sin(winding*.5)*(5.-2.8*uStory.z));
            heat+=vec3(1.49,1.37,.94)*stream*(.50+uStory.y);
            heat*=.69+.44*doppler+.288*rip;
            emission+=heat*thread*fluid*fade*(.265+doppler*.76)*trans*uControls.z*(1.11+uImpulse*.24);
            emission+=vec3(.22,.29,.36)*pow(temperature,4.)*.102*fade*trans;
            trans*=1.-.76*fade;
          }
        }
        ray=normalize(ray-next*(.021/max(r*r*r,.070)));p=next;
      }
      // Use the bent ray to look up distant stars. Points on the inner
      // edge stretch into arcs, while the event horizon stays opaque.
      // Shoulder in linear light leaves amber and blue in the bright stream.
      vec3 color=emission*.595/(1.+.106*max(emission.r,max(emission.g,emission.b)));
      if(!captured){
        vec2 farPoint=ray.xy*(2.1+.19*ray.z)+vec2(1.57,-.078);
        float cloud=fractal(farPoint*2.1+vec2(0.,4.9));
        float fog=fall((farPoint.y-.36*farPoint.x+.37)*2.7);
        vec3 galaxy=stars(farPoint,1.07)*(.31+.74*fog);
        galaxy+=mix(cool,warm,cloud)*sq(cloud)*(.027+.16*fog);
        vec2 stripe=rot(.384)*farPoint;
        float warp=fractal(stripe*3.9+cloud*2.12);
        float dust=fractal(stripe*vec2(9.,27.)+warp*2.3);
        float track=stripe.y+.18*cloud+.12*warp-.017;
        float arch=fall(track*2.71);
        float gleam=fall((track+.014*dust)*7.3);
        galaxy+=mix(vec3(.064,.21,.51),vec3(.93,.369,.121),smoothstep(.34,.72,cloud))
          *(.104*arch+.42*gleam)*warp*sq(dust);
        galaxy+=starsAt(stripe,66.,.61,.89)*arch*(.21+dust);
        galaxy*=exp(-1.81*fall((track+.071)*22.)*dust);
        galaxy+=vec3(.002,.006,.019)*(.61+.96*cloud);
        // Only the intervening dust and lensed starlight catch the wave.
        float grains=value2(uv*vec2(186.,154.)+farPoint*5.);
        float medium=.31+.69*fractal(uv*5.+vec2(1.7,1.));
        vec3 scatter=mix(vec3(.11,.27,.54),vec3(.94,.52,.205),.5+.5*radialDir.x);
        galaxy+=scatter*front.y*medium*(.032+.23*pow(grains,7.))*(.34+.66*abs(radialDir.y));
        // Accretion drag bends the path of the escaping stardust. Only
        // crossing the moving wave draws out the long blue filaments.
        float swept=fall((track+.04*warp-.09*uCrest)*18.)*arch;
        galaxy+=scatter*swept*(.024+.19*uCrest+.27*front.y)*sq(dust);
        galaxy*=1.+front.y*(.29+.87*grains);
        color+=galaxy*trans;
      }
      float diameter=length(uv);
      float radial=abs(uv.y)/max(.0001,diameter);
      // Glancing dust on the photon shell reveals the direction of spin.
      float shell=fall((diameter-.262)*11.4);
      float arc=fall((diameter-.268)*67.)*.14+shell*.073;
      vec2 wind=rot(.28*uMotion.y+1.18*uStory.y-.84*uStory.z)*radialDir;
      float trail=fall((wind.y-.36)*2.8)*smoothstep(-.32,.79,wind.x);
      color+=mix(warm,cool,.5+.39*radialDir.x)*arc*trail*glow*(.73+.92*front.y);
      float edge=fall(uv.y*6.3)*smoothstep(.192,.302,diameter)*fall(diameter*1.52);
      float streak=fall(uv.y*58.)*fall((abs(uv.x)-.74)*2.4)*(1.-.89*uCrest);
      float pole=fall(uv.x*17.)*fall(uv.y*1.92)*smoothstep(.231,.46,abs(uv.y));
      color+=cool*pole*(.085+.035*sin(uv.y*17.-uMotion.y+uMusic.z));
      float collimated=fall((uv.x+.04*sin(uv.y*5.)+.109*uGroove.z*uv.y)*8.)*smoothstep(.22,.51,abs(uv.y));
      color+=cool*uCrest*collimated*(.042+.13*value2(uv*vec2(63.,9.)+uMotion.y*.24));
      color+=warm*(.036*shell*radial+.233*edge+.072*streak)*glow;
      color+=cool*.103*edge*smoothstep(-.06,.69,uv.x);
      float photon=fall((closest-.70)/.011);
      color+=uKeyColor*.47*photon*(.21+uImpulse*.28)*glow;
      color+=cool*fall((closest-.746)*203.)*.088*smoothstep(-.52,.64,ray.x)*glow;
      color+=uBounceColor*.008*trans*pow(max(0.,dot(ray,normalize(vec3(.6,.22,-1.)))),10.);
      return color;
    }
  `;
  const bodies={orrery:instrument,lightsea:coast+ocean,singularity:lens};
  const display=`
    vec3 sceneColor(vec2 uv){
      vec3 color;
      #if SCENE_ID == 5
        color=sea(uv);
      #elif SCENE_ID == 4
        color=singularity(uv);
      #else
        color=solids(uv);
      #endif
      return color;
    }
    void main(){
      vec2 uv=(gl_FragCoord.xy*2.-uResolution)/uResolution.y;uv.x-=uFrame.z;
      uv+=uFrame.xy*.027;
      vec3 color;
      #if SCENE_ID == 3 || SCENE_ID == 4
        vec2 jitter=vec2(.45,.30)/uResolution.y;
        #if SCENE_ID == 4
          float framed=clamp(uResolution.x/uResolution.y,.78,1.93);
          float narrow=1.-smoothstep(1.20,1.96,framed);
          vec2 focus=uv+vec2((.294-.12*narrow)*framed-.78*narrow*uFrame.z,-.042-.48*uFrame.z);
          float focusRadius=uQuality>=1.?.45:.25;
        #else
          vec2 focus=uv;
          float focusRadius=uQuality>=1.?.58:.26;
        #endif
        // One call site for the large ray programs. Two off-axis samples
        // inside the subject, one central sample in the surrounding sky.
        int taps=dot(focus,focus)<focusRadius?2:1;
        color=vec3(0.);
        for(int i=0;i<taps;i++){
          vec2 sampleAt=uv+float(i*2+1-taps)*jitter;
          color+=sceneColor(sampleAt);
        }
        color/=float(taps);
      #else
        color=sceneColor(uv);
      #endif
      color*=mix(.85,1.2,clamp(uExposure,0.,1.));
      // Filmic exposure preserves bright reflections and warm sky highlights.
      color=clamp((color*(2.51*color+.03))/(color*(2.43*color+.59)+.14),0.,1.);
      color=pow(color,vec3(1./2.2));
      vec2 screen=gl_FragCoord.xy/uResolution;float vignette=1.-.19*pow(length((screen-.5)*vec2(1.,.8)),1.5);
      outColor=vec4(clamp(color*vignette*uIntensity+(seed2(gl_FragCoord.xy)-.5)/255.,0.,1.),1.);
    }`;
  let canvas,gl,vao,parallel=null,ready=false,lastError=null,active=null;
  const programs=new Map(),clocks=new Map(),failed=new Set(),waves=new Float32Array(16);
  // One repeatable 1 MiB atlas per GL context. The R channel holds the
  // terrain grid, GB holds two neighbouring slices of drifting cloud noise.
  // Interpolation is done in the sampler, leaving the large shaders compact.
  let atlas=null;
  function noiseAtlas(){
    if(atlas)return;
    const tex=gl.createTexture();if(!tex)return;
    const tile=new Uint8Array(512*512*4);
    const fract=x=>x-Math.floor(x),f=Math.fround;
    let seed=0x73a3c1;
    for(let j=0;j<512;j++){
      const y=j>255?j-512:j,b=fract(f(y*f(.11369)));
      for(let i=0;i<512;i++){
        const x=i>255?i-512:i,a=fract(f(x*f(.1031))),c=fract(f(x*f(.13787)));
        const d=f(a*(b+33.33)+b*(c+33.33)+c*(a+33.33));
        const offset=4*(512*j+i);
        tile[offset]=Math.round(255*fract(f(f(f(a+d)+f(b+d))*f(c+d))));
        seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
        tile[offset+1]=seed>>>24;
        tile[4*(((j-17)&511)*512+((i-37)&511))+2]=seed>>>24;
        tile[offset+3]=255;
      }
    }
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,512,512,0,gl.RGBA,gl.UNSIGNED_BYTE,tile);
    atlas=tex;
  }
  const lost=event=>{atlas=null;event.preventDefault();ready=false;programs.clear();failed.clear();vao=null;suspend();};
  const restored=()=>{vao=gl.createVertexArray();parallel=gl.getExtension('KHR_parallel_shader_compile');failed.clear();ready=true;suspend();};
  function releaseEntry(entry){gl.deleteProgram(entry.program);for(const shader of entry.shaders||[])gl.deleteShader(shader);}
  function releasePrograms(){if(gl)for(const entry of programs.values())releaseEntry(entry);programs.clear();}
  function init(){
    if(canvas)return ready;
    canvas=document.createElement('canvas');
    gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    if(!gl){lastError='WebGL2 unavailable';return false;}
    parallel=gl.getExtension('KHR_parallel_shader_compile');
    vao=gl.createVertexArray();gl.bindVertexArray(vao);ready=true;
    canvas.addEventListener('webglcontextlost',lost);
    canvas.addEventListener('webglcontextrestored',restored);
    return true;
  }
  function compile(scene){
    if(programs.has(scene)){const entry=programs.get(scene);if(active!==scene){programs.delete(scene);programs.set(scene,entry);}return resolve(entry);}
    noiseAtlas();
    const shaders=[],program=gl.createProgram();
    try{
      const pixelSource=fragment.replace('MODE',String(codes[scene]??-1))+(fields?.get(scene)?fields.source(scene):(fields?.library||"")+bodies[scene]+display);
      for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,pixelSource]] ){
        const shader=gl.createShader(type);shaders.push(shader);gl.shaderSource(shader,source);gl.compileShader(shader);
        gl.attachShader(program,shader);
      }
      gl.linkProgram(program);
      // KHR can return "pending" until the GPU process actually receives
      // the commands. A hidden staging canvas does not present on its own.
      if(parallel)gl.flush?.();
      const entry={program,uniforms:null,shaders};programs.set(scene,entry);
      while(programs.size>3){const key=[...programs.keys()].find(id=>id!==active&&id!==scene);releaseEntry(programs.get(key));programs.delete(key);}
      return resolve(entry);
    }catch(error){programs.delete(scene);releaseEntry({program,shaders});throw error;}
  }
  // Driver compilers can expand nested constant loops into thousands of
  // instructions. Pin the original sample counts once per linked program.
  const sampleCounts={
    uLensSteps:96,uMarchSteps:76,uRingCount:3,uShadowSteps:9,
    uReefCount:6,uSeaSteps:8,uNormalSamples:4,
    uReedCount:18,uRidgeCount:4,uBeadCount:10,uSkySamples:2,uRippleBands:4,uGullCount:5
  };
  function resolve(entry){
    if(entry.uniforms)return entry;
    if(parallel&&!gl.getProgramParameter(entry.program,parallel.COMPLETION_STATUS_KHR))return null;
    if(!gl.getProgramParameter(entry.program,gl.LINK_STATUS))throw Error(entry.shaders.map(s=>gl.getShaderInfoLog(s)).filter(Boolean).join(' ')||gl.getProgramInfoLog(entry.program)||'Cinematic shader link failed');
    const uniforms={};for(const name of ['uResolution','uMotion','uControls','uTime','uIntensity','uImpulse','uQuality','uAccent','uExposure','uKeyColor','uBounceColor','uRig','uMusic','uGroove','uCrest','uGravity','uWaveCount','uStory','uOrbits[0]','uSatellite','uWaves[0]','uFrame'])uniforms[name]=gl.getUniformLocation(entry.program,name);
    gl.useProgram(entry.program);
    for(const [name,count] of Object.entries(sampleCounts)){
      const location=gl.getUniformLocation(entry.program,name);
      if(location!==null)gl.uniform1i(location,count);
    }
    entry.uniforms=uniforms;for(const shader of entry.shaders){
      gl.detachShader?.(entry.program,shader);
      gl.deleteShader(shader);
    }
    entry.shaders=[];return entry;
  }
  function prepare(scene){if(!names.includes(scene)||!init()||!parallel||failed.has(scene))return false;try{return !!compile(scene);}catch(error){lastError=String(error.message||error);const entry=programs.get(scene);if(entry){releaseEntry(entry);programs.delete(scene);}failed.add(scene);return false;}}
  function advance(scene,p){
    let c=clocks.get(scene);if(!c){c={last:null,time:0,bands:[0,0,0],motion:[0,0,0]};clocks.set(scene,c);}
    const dt=c.last===null?0:clamp((p.now-c.last)/1000,0,.05);c.last=p.now;
    const offset=p.centered?0:.19;
    c.offset=c.offset===undefined||p.reduced?offset:c.offset+(offset-c.offset)*(1-Math.exp(-dt*7));
    const pace=p.paused?0:clamp(p.pace??1,0,3)*(p.reduced?.16:1);c.time+=dt*pace;
    const music=p.music===undefined?window.ScenePulse?.value:p.music;
    const strength=p.reduced?0:clamp(p.musicGlow,0,1.5);
    const depth=music?strength:0;
    const score=c.score||(c.score=new Float32Array(4));
    const story=c.story||(c.story=new Float32Array(4));
    const groove=c.groove||(c.groove=new Float32Array(3));
    if(!depth)groove.fill(0);
    else if(!p.paused){
      // ScenePulse has already applied the selected response strength.
      groove[0]=clamp(p.groove?.low,-1,1);
      groove[1]=clamp(p.groove?.mid,-1,1);
      groove[2]=clamp(p.groove?.high,-1,1);
    }
    if(!strength)story.fill(0);
    else if(p.story){
      story[0]=clamp(p.story.lead,0,1);
      story[1]=clamp(p.story.travel,0,1);
      story[2]=clamp(p.story.encore,0,1);
      story[3]=clamp(p.story.wake,0,1);
    }else if(!p.paused)story.fill(0);
    // Hold the geometry and spectrum together while paused. Turning
    // response off or enabling comfortable motion always clears both.
    if(p.paused&&strength>0)return c;
    // The arrangement travels independently of the three rate clocks.
    c.crest=clamp(Math.max(depth*clamp(music?.crest,0,1),.61*clamp(p.reprise,0,1)),0,1);
    score[0]=depth*clamp(music?.bass,0,1);
    score[1]=depth*clamp(music?.voice,0,1);
    score[2]=depth*clamp(music?.air,0,1);
    score[3]=depth*clamp(music?.swell,0,1);
    // Integrate rate changes so a note can carry the material forward
    // without displacing the entire texture or reversing the world clock.
    for(let i=0;i<3;i++){
      const target=score[i]*(.83+.19*i)+.22*score[3];
      const tau=.81+.24*i;
      if(!strength)c.bands[i]=0;
      else c.bands[i]+=(target-c.bands[i])*(1-Math.exp(-dt/tau));
      c.motion[i]+=dt*pace*(.43+c.bands[i]);
    }
    return c;
  }
  // Compute each meridian once per frame, outside every distance query.
  const orbits=new Float32Array(12);
  const ease=x=>x*x*(3-2*x);
  function orbitPose(u,c){
    const [lead,travel,encore,wake]=c.story,crest=c.crest||0;
    const lock=ease(clamp((travel-.35)/.46,0,1))*(1-ease(clamp((travel-.82)/.18,0,1)));
    for(let i=0;i<3;i++){
      let a=-c.motion[i]*(.09+i*.025)-i*.91+(i-1.33)*.88*crest+.27*lead+(i-1)*.91*encore;
      let b=-.47-i*.83-Math.sin(c.time*.08+i)*.035+Math.cos(i*2.51)*.89*crest+.41*wake-.84*Math.cos(2.16*i)*encore;
      // The outer and inner gimbals lean in opposite directions. Keep their
      // registration during the alignment and let the globe turn on inside.
      a+=(.23-.071*i)*c.groove[i];
      b+=(i===1?-.171:.156)*c.groove[(i+1)%3];
      a-=lock*Math.atan2(Math.sin(a-.4),Math.cos(a-.4));
      b+=lock*(-.86-b);
      const j=i*4;
      orbits[j]=Math.cos(a);orbits[j+1]=Math.sin(a);
      orbits[j+2]=Math.cos(b);orbits[j+3]=Math.sin(b);
    }
    const phase=c.time*.198+1.61*travel+2.37*encore+1.09*crest;
    gl.uniform4fv(u['uOrbits[0]'],orbits);
    gl.uniform3f(u.uSatellite,.484*Math.cos(phase)+.067,.22*Math.sin(phase-.52),.39*Math.sin(phase));
  }
  function render(ctx,scene,p){
    if(!names.includes(scene)||!(p.width>0&&p.height>0&&p.intensity>0))return false;
    if(!init()||failed.has(scene))return false;
    try{
      const entry=compile(scene);if(!entry)return false;
      const c=advance(scene,p),q=Math.round(clamp(p.quality,0,2));
      const maxWidth=[900,1440,1920][q]*clamp(p.detail??1,.65,1.2),scale=Math.min(clamp(window.devicePixelRatio||1,1,[1,1.35,1.6][q]),maxWidth/Math.max(1,p.width),[620,960,1200][q]/Math.max(1,p.height));
      const w=Math.max(2,Math.round(p.width*scale)),h=Math.max(2,Math.round(p.height*scale));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      gl.viewport(0,0,w,h);gl.useProgram(entry.program);gl.bindVertexArray(vao);
      const u=entry.uniforms;gl.uniform2f(u.uResolution,w,h);gl.uniform3fv(u.uMotion,c.motion);gl.uniform4fv(u.uControls,p.controls||[1,1,1,.5]);
      if(u.uMusic)gl.uniform4fv(u.uMusic,c.score);
      if(u.uGravity){
        const g=scene==='singularity'?p.music?.well:p.music?.gravity,depth=p.reduced?0:clamp(p.musicGlow,0,1.5);
        gl.uniform4f(u.uGravity,g?.[0]||0,(g?.[1]||0)*depth,g?.[2]||0,(g?.[3]||0)*depth);
      }
      if(u.uCrest)gl.uniform1f(u.uCrest,c.crest||0);
      if(scene==='orrery')orbitPose(u,c);
      if(u.uStory)gl.uniform4fv(u.uStory,c.story);
      if(u.uGroove)gl.uniform3fv(u.uGroove,c.groove);
      if(u.uFrame)gl.uniform3f(u.uFrame,p.reduced?0:p.tiltX||0,p.reduced?0:p.tiltY||0,c.offset);
      const rig=window.SceneMaterials.rig(scene);
      gl.uniform4f(u.uRig,rig.x,rig.y,rig.shadow,rig.spread);
      gl.uniform3f(u.uKeyColor,rig.keyRGB[0]/255,rig.keyRGB[1]/255,rig.keyRGB[2]/255);
      gl.uniform3f(u.uBounceColor,rig.bounceRGB[0]/255,rig.bounceRGB[1]/255,rig.bounceRGB[2]/255);
      waves.fill(0);let index=0,impulse=0;
      for(const burst of (p.bursts||[]).slice(-4)){
        const age=(p.now-burst.born)/1000;
        if(burst.scene!==scene||!Number.isFinite(age)||age<0||age>4||p.reduced)continue;
        const strength=clamp(burst.strength??burst.power??1,0,1);
        waves.set([clamp(burst.x/Math.max(1,p.width),0,1),clamp(burst.y/Math.max(1,p.height),0,1),age,strength],index*4);index++;
        // The same bounded finger gesture can heat a filament in the disc.
        impulse=Math.max(impulse,(1-Math.exp(-age*10))*Math.exp(-age*1.7)*strength);
      }
      gl.uniform1i(u.uWaveCount,index/4);
      gl.uniform4fv(u['uWaves[0]'],waves);
      gl.uniform3fv(u.uAccent,p.accent||[.65,.75,.9]);gl.uniform1f(u.uExposure,clamp(p.exposure??.5,0,1));
      gl.uniform1f(u.uTime,c.time);gl.uniform1f(u.uIntensity,clamp(p.intensity,0,1));gl.uniform1f(u.uQuality,p.effectsQuality??q);
      gl.uniform1f(u.uImpulse,impulse);
      const timer=window.SceneGpuTiming,query=timer?.begin(gl,'场景着色');
      try{gl.drawArrays(gl.TRIANGLES,0,3);}finally{timer?.end(query);}
      ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.drawImage(canvas,0,0,p.width,p.height);ctx.restore();active=scene;lastError=null;return true;
    }catch(error){lastError=String(error.message||error);const entry=programs.get(scene);if(entry){releaseEntry(entry);programs.delete(scene);}failed.add(scene);return false;}
  }
  function suspend(keep){
    for(const c of clocks.values())c.last=null;
    active=null;
    // A rapid theme + scene change can supersede a program still linking.
    // The player will never poll it again. Retain the finished LRU entries.
    for(const [scene,entry] of programs){
      if(entry.uniforms||scene===keep)continue;
      releaseEntry(entry);
      programs.delete(scene);
    }
  }
  function destroy(){releasePrograms();if(atlas)gl.deleteTexture(atlas);atlas=null;if(gl&&vao)gl.deleteVertexArray(vao);if(canvas){canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('webglcontextrestored',restored);canvas.width=1;canvas.height=1;}gl?.getExtension('WEBGL_lose_context')?.loseContext();clocks.clear();failed.clear();vao=null;ready=false;canvas=null;gl=null;parallel=null;active=null;}
  const pending=scene=>programs.has(scene)&&!programs.get(scene).uniforms;
  window.SceneCinema={prepare,render,suspend,destroy,pending,supported:scene=>names.includes(scene),inspect:()=>({ready,active,error:lastError,parallel:!!parallel,programs:programs.size,pending:[...programs.values()].filter(entry=>!entry.uniforms).length,width:canvas?.width||0,height:canvas?.height||0,clocks:[...clocks].map(([scene,c])=>({scene,time:c.time,crest:c.crest||0,story:Array.from(c.story),bands:c.bands.slice(),motion:c.motion.slice(),music:Array.from(c.score),groove:Array.from(c.groove)}))})};
})();

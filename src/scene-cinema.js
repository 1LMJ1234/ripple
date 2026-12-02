/* Four cinematic scenes share a bounded WebGL surface and the player's clock.
   Analytic surfaces and distance fields provide actual normals and occlusion.
   The gravitational lens is an artistic approximation, not a physical solver. */
(() => {
  'use strict';
  const codes = { eclipse:2, orrery:3, singularity:4, lightsea:5 };
  const names = Object.keys(codes);
  const clamp = (v,a,b) => Math.max(a,Math.min(b,Number(v)||0));
  const vertex = `#version 300 es
    precision highp float;
    void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
  const fragment = `#version 300 es
    precision highp float;
    #define SCENE_ID MODE
    uniform vec2 uResolution;
    uniform vec3 uBands,uAccent,uMotion,uKeyColor,uBounceColor;
    uniform vec4 uRig;
    uniform vec4 uControls;
    uniform vec4 uWaves[4];
    uniform float uTime,uIntensity,uImpulse,uQuality,uExposure;
    out vec4 outColor;
    const float PI=3.14159265359;
    float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
    float fbm(vec3 p){return noise(p)*.57+noise(p*2.03)*.28+noise(p*4.13)*.15;}
    mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
    float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
    float capsule(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,v=b-a;return length(q-v*clamp(dot(q,v)/dot(v,v),0.,1.))-r;}
    float ellipsoid(vec3 p,vec3 r){float k0=length(p/r),k1=length(p/(r*r));return k0*(k0-1.)/max(k1,.0001);}
    vec2 nearest(vec2 a,vec2 b){return a.x<b.x?a:b;}
    float waveAt(vec2 point,float speed){float sum=0.;for(int i=0;i<4;i++){if(uWaves[i].w<=0.)continue;float age=uWaves[i].z,d=length(point-uWaves[i].xy);sum+=exp(-pow((d-age*speed)/.055,2.))*exp(-age*1.7)*(1.-exp(-age*10.))*uWaves[i].w;}return min(.8,sum);}
    vec3 camera(vec2 uv,vec3 eye,vec3 target,float focal){vec3 z=normalize(target-eye),x=normalize(cross(z,vec3(0,1,0))),y=cross(x,z);return normalize(x*uv.x+y*uv.y+z*focal);}
    vec3 seaSun(){return normalize(vec3((uRig.x-.5)*2.1,.12+(.5-uRig.y)*.21,-1.));}
    vec3 sky(vec3 d){
      #if SCENE_ID == 0 || SCENE_ID == 5
        vec3 horizon=vec3(.21,.105,.063),zenith=vec3(.023,.031,.075);
        vec3 color=mix(horizon,zenith,smoothstep(-.02,.65,d.y));
        color=mix(color,color*vec3(1.08,.88,.66),clamp(uControls.w-.5,0.,1.)*.18);
        vec3 sun=seaSun();float s=max(0.,dot(d,sun));
        color+=uKeyColor*pow(s,24.)*.26;
        color+=mix(vec3(1.,.72,.36),uKeyColor,.55)*pow(s,2800.)*1.8;
        vec2 cloudUV=d.xz/max(.12,d.y+.24);
        float cloud=fbm(vec3(cloudUV*.62+vec2(uMotion.y*.014,0.),1.7));
        float veil=smoothstep(.51,.74,cloud)*smoothstep(.02,.23,d.y)*(1.-smoothstep(.35,.72,d.y));
        color=mix(color,vec3(.060,.058,.076)+vec3(.16,.080,.030)*pow(s,6.),veil*.44);
        return color;
      #elif SCENE_ID == 1 || SCENE_ID == 3
        vec3 color=mix(vec3(.008,.013,.020),vec3(.026,.037,.055),exp(-pow((d.y+.12)/.42,2.)));
        color+=vec3(.025,.017,.009)*exp(-pow((d.x-.5)/.7,2.)-pow((d.y-.1)/.5,2.));
        return color;
      #else
        vec3 color=mix(vec3(.016,.022,.037),vec3(.002,.003,.009),smoothstep(-.2,.7,d.y));
        vec3 cell=floor(d*420.);float star=step(.9987,hash(cell));
        color+=vec3(.32,.38,.49)*star*pow(max(0.,1.-length(fract(d*420.)-.5)),6.);
        return color;
      #endif
    }
    vec3 studio(vec3 d){
      vec3 base=mix(vec3(.018,.025,.035),vec3(.10,.13,.17),smoothstep(-.15,.85,d.y));
      float left=exp(-pow((d.x+.57)/.22,2.)-pow((d.y-.48)/.72,2.))*smoothstep(.15,.6,d.z);
      float right=exp(-pow((d.x-.52)/.16,2.)-pow((d.y-.24)/.65,2.))*smoothstep(.1,.65,d.z);
      return base+mix(uKeyColor,uAccent,.14)*left*1.6+uBounceColor*right*.83;
    }
    vec2 model(vec3 p){
      #if SCENE_ID == 3
        // Freestanding rings in open space: no ground, pedestal or supports.
        vec2 hit=vec2(1e4,0.);
        vec3 center=p-vec3(0,1.62+sin(uTime*.11)*.018,0);
        hit=nearest(hit,vec2(length(center)-.095,2.));
        for(int i=0;i<3;i++){
          vec3 q=center;float id=float(i);
          q.xy=rot(-uTime*(.09+id*.025)-id*.91)*q.xy;
          q.yz=rot(-.47-id*.83-sin(uTime*.08+id)*.035)*q.yz;
          vec2 section=vec2(length(q.xz)-(.90+id*.18+uBands.x*.018),q.y);
          vec2 b=abs(section)-vec2(.037,.029);
          float d=length(max(b,0.))+min(max(b.x,b.y),0.)-.014;
          hit=nearest(hit,vec2(d,i==1?3.:2.));
        }
        return hit;
      #else
        return vec2(1e4,0.);
      #endif
    }
    vec3 normalAt(vec3 p){vec2 e=vec2(.0015,0);return normalize(vec3(model(p+e.xyy).x-model(p-e.xyy).x,model(p+e.yxy).x-model(p-e.yxy).x,model(p+e.yyx).x-model(p-e.yyx).x));}
    float shadow(vec3 p,vec3 l){float visibility=1.,t=.035;for(int i=0;i<18;i++){float d=model(p+l*t).x;visibility=min(visibility,9.*d/t);t+=clamp(d,.025,.18);if(d<.002||t>2.9)break;}return clamp(visibility,.12,1.);}
    vec3 surface(vec3 p,vec3 n,vec3 view,float id){
      vec3 l=normalize(vec3(-.6,.82,1.1)),base=vec3(.014,.019,.027);float rough=.89,metal=0.;
      if(id==1.){base=vec3(.055,.063,.076);rough=.67;}
      if(id==2.){base=vec3(.54,.61,.68);rough=.24;metal=.95;}
      if(id==3.){base=vec3(.53,.35,.15);rough=.31;metal=.95;}
      #if SCENE_ID == 0
        l=normalize(vec3(-.6,.30,-1.));
        if(id==0.)base=vec3(.055,.075,.045);
        if(id==4.)base=vec3(.17,.20,.075);
        if(id==5.)base=vec3(.51,.33,.16);
        if(id==6.)base=vec3(.095,.16,.066);
        rough=.86;
      #endif
      float nv=max(0.,dot(n,view)),nl=max(0.,dot(n,l));
      float spec=pow(max(0.,dot(n,normalize(l+view))),mix(8.,170.,1.-rough));
      vec3 f0=mix(vec3(.04),base,metal),f=f0+(1.-f0)*pow(1.-nv,5.);
      float bounce=max(0.,dot(n,normalize(vec3(.58,.26,-.48))));
      vec3 color=base*(1.-metal)*(uBounceColor*(.12+bounce*.13)+uKeyColor*nl*.84);
      vec3 reflection=studio(reflect(-view,n));
      color+=reflection*f*(.68+.32*(1.-rough))*(id==0.?.15:1.)+spec*f*(id==0.?.12:2.);
      color+=base*.025;
      if(metal>.5)color*=clamp(uControls.z,.35,1.7)*(1.+uBands.z*.035);
      if(metal>.5)color+=vec3(.10,.14,.17)*waveAt(vec2(.60+p.x/6.,.55-p.y/6.),.24);
      #if SCENE_ID == 0
        float transmission=pow(max(0.,dot(-n,l)),2.);
        color=base*(.18+nl*.86)+vec3(.39,.19,.058)*transmission*.42;
        if(id==5.)color*=.84+.16*noise(p*95.);
        color=mix(color,sky(-view),1.-exp(-length(p-vec3(0,1.45,5.))* .070));
      #else
        float occlusion=clamp(model(p+n*.04).x/.04,.3,1.);
        color*=occlusion*mix(1.-uRig.z,1.,shadow(p+n*.008,l));
        if(id==0.)color+=studio(reflect(-view,n))*.006*exp(-abs(p.x)*.12);
        if(id==2.)color*=.97+.03*sin(p.y*360.)*(1.-smoothstep(.7,2.4,fwidth(p.y*360.)));
        color=mix(color,vec3(.010,.017,.027),1.-exp(-length(p)*.022));
      #endif
      return color;
    }
    vec3 solids(vec2 uv){
      #if SCENE_ID == 0
        vec3 eye=vec3(.23,1.48,5.4),target=vec3(0,1.33,-3.5);
        vec3 ray=camera(uv,eye,target,1.55);float t=.08,maxT=25.;
      #elif SCENE_ID == 1
        vec3 eye=vec3(1.05,1.80,4.3),target=vec3(0,1.48,0);
        vec3 ray=camera(uv,eye,target,1.7);float t=.1,maxT=16.;
      #else
        vec3 eye=vec3(1.55,1.9,3.6),target=vec3(0,1.62,0);
        vec3 ray=camera(uv,eye,target,1.65);float t=.1,maxT=16.;
      #endif
      vec2 hit=vec2(0);bool found=false;
      for(int i=0;i<96;i++){
        #if SCENE_ID == 0
          if(i>=72)break;
        #endif
        vec3 p=eye+ray*t;hit=model(p);float epsilon=max(.0012,t*.00035);
        if(hit.x<epsilon){found=true;break;}
        #if SCENE_ID == 0
          t+=clamp(hit.x*.68,.003,.30);
        #else
          t+=max(.003,hit.x*.75);
        #endif
        if(t>maxT)break;
      }
      if(!found)return sky(ray);
      vec3 p=eye+ray*t,n=normalAt(p);
      vec3 color=surface(p,n,-ray,hit.y);
      #if SCENE_ID != 0
        color=mix(color,sky(ray),1.-exp(-max(0.,t-5.)*.17));
      #endif
      return color;
    }
    float water(vec2 p){
      vec2 world=p;p*=clamp(uControls.y,.65,1.4);p+=vec2(sin(p.y*1.7+uMotion.y*.2),cos(p.x*1.3-uMotion.y*.17))*(.13+uBands.x*.08);
      float broad=sin(p.x*.54+p.y*.39+uMotion.x*.38)*(.042+uBands.x*.082);
      broad+=sin(-p.x*.84+p.y*.71-uMotion.x*.29)*(.024+uBands.x*.035)+sin(p.x*1.66+p.y*.21+uMotion.x*.43)*(.014+uBands.x*.018);
      // Crossed wave trains break up long parallel ridges. Fine waves lose
      // amplitude with distance before they become subpixel shimmer.
      float ripple=0.,frequency=3.2,amplitude=.005+uBands.z*.013;
      vec2 direction=normalize(vec2(.78,.63));
      for(int band=0;band<4;band++){
        if(length(world)>18.&&band>=2+int(uQuality))break;
        float phase=dot(p,direction)*frequency+uMotion.z*(.64+float(band)*.19);
        phase+=sin(dot(p,direction.yx)*.74-uMotion.y*.12)*1.3;
        ripple+=sin(phase)*amplitude/(1.+length(world)*frequency*.008);
        direction=rot(1.19)*direction;frequency*=1.83;amplitude*=.47;
      }
      vec2 cap=p+vec2(sin(p.y*.93-uMotion.x*.13),cos(p.x*.71+uMotion.x*.11))*.72;
      float fine=noise(vec3(cap*9.,uMotion.z*.22))-.5;
      ripple+=fine*(.002+uBands.z*.005)/(1.+length(world)*.16);
      return broad+ripple+waveAt(vec2(.5+world.x*.05,.6+world.y*.022),.18)*.026;
    }
    vec3 sea(vec2 uv){
      vec3 eye=vec3(0,1.48,4.4),ray=camera(uv,eye,vec3(0,.25,-6.),1.5);
      if(ray.y>=-.008)return sky(ray);
      float bound=.32*clamp(uControls.x,.2,2.);
      float a=max(0.,(eye.y-bound)/(-ray.y)),b=min(210.,(eye.y+bound)/(-ray.y));
      float t=(a+b)*.5;vec3 p;
      for(int i=0;i<13;i++){t=(a+b)*.5;p=eye+ray*t;if(p.y>water(p.xz)*uControls.x)a=t;else b=t;}p=eye+ray*t;
      vec2 e=vec2(.008,0);vec3 n=normalize(vec3((water(p.xz-e)-water(p.xz+e))*uControls.x,.016,(water(p.xz-e.yx)-water(p.xz+e.yx))*uControls.x));
      vec3 reflected=reflect(ray,n),sun=seaSun();
      float fresnel=.02+.98*pow(1.-max(0.,dot(n,-ray)),5.);
      vec3 body=mix(vec3(.003,.018,.028),vec3(.010,.044,.051),smoothstep(-.08,.15,p.y));
      vec3 color=mix(body,sky(reflected),fresnel*.79+.08);
      float spec=pow(max(0.,dot(reflected,sun)),mix(520.,220.,smoothstep(12.,80.,t)));
      color+=uKeyColor*spec*(1.35+uBands.z*.55);
      color+=uBounceColor*pow(max(0.,n.y),12.)*.017*(1.-fresnel);
      float crest=smoothstep(.035,.17,water(p.xz))*pow(1.-max(0.,dot(n,-ray)),2.);
      color+=vec3(.018,.073,.073)*crest*(.65+uBands.x*.5);
      return mix(color,sky(ray),1.-exp(-max(0.,t-24.)*.008));
    }
    float lunarRelief(vec3 n){
      float height=fbm(n*18.)*.012+noise(n*65.)*.0015;
      for(int i=0;i<9;i++){
        float id=float(i);vec3 center=normalize(vec3(hash(vec3(id,3,1))-.5,hash(vec3(id,8,2))-.5,.18+hash(vec3(id,2,6))));
        float radius=.09+hash(vec3(id,4,7))*.17,d=length(n-center)/radius;
        height-=.016*(1.-smoothstep(.12,.86,d));height+=.008*exp(-pow((d-.95)/.14,2.));
      }
      return height;
    }
    float ridge(float x,float layer){
      return -.135-layer*.065+.052*(1.-abs(2.*noise(vec3(x*5.4+layer*3.,layer,1.))-1.))
        +.023*noise(vec3(x*17.+layer*9.,2,3))+.007*noise(vec3(x*54.+layer,3,4));
    }
    float lunarGround(vec2 p){
      return -.92+.24*sin(p.x*.21+p.y*.13)
        +noise(vec3(p*.17,3.))*.64+noise(vec3(p*.53,7.))*.23;
    }
    vec3 eclipse(vec2 uv){
      vec3 eye=vec3(0,1.5,5.),ray=camera(uv,eye,vec3(0,1.55,0),1.7),center=vec3(.62,2.13,-1.2);
      const float radius=.40;
      vec3 offset=eye-center;float b=dot(offset,ray),c=dot(offset,offset)-radius*radius,disc=b*b-c;
      vec3 color=sky(ray);float closest=length(offset+ray*max(0.,-b));
      color+=vec3(.12,.14,.19)*exp(-abs(closest-radius)*17.)*.055*uControls.y*(1.+uImpulse*2.6);
      if(disc>0.){
        float t=-b-sqrt(disc);vec3 p=eye+ray*t,n=normalize(p-center);
        float elevation=lunarRelief(n);
        vec3 gradient=vec3(lunarRelief(normalize(n+vec3(.006,0,0))),lunarRelief(normalize(n+vec3(0,.006,0))),lunarRelief(normalize(n+vec3(0,0,.006))))-elevation;
        n=normalize(n-(gradient-n*dot(gradient,n))*32.);
        float lit=max(0.,dot(n,normalize(vec3(-1.6,.5,-.65))));
        float maria=smoothstep(.38,.62,fbm(n*4.5));
        float texture=.42+fbm((p-center)*24.)*.18+maria*.16+elevation*.9;
        color=uKeyColor*.45*texture*lit+uBounceColor*.025*(.45+.55*max(0.,n.y));
        color+=vec3(.055,.068,.086)*uImpulse*pow(1.-max(0.,dot(n,-ray)),3.)*max(.18,lit);
      }
      // Music passes through the environment; lunar size stays fixed.
      vec2 cloudPoint=vec2(ray.x*3.8+uMotion.y*.028,ray.y*8.8-uMotion.y*.010);
      float cloud=uQuality<1.?noise(vec3(cloudPoint,.3)):fbm(vec3(cloudPoint,.3));
      float veil=smoothstep(.46,.73,cloud)*exp(-pow((ray.y-.04)/.15,2.));
      color=mix(color,vec3(.048,.056,.072),veil*(.36+uBands.y*.31)*uControls.z);
      float distant=ridge(ray.x,0.),near=ridge(ray.x,2.);
      for(int layer=0;layer<3;layer++){
        float id=float(layer),height=ridge(ray.x,id);
        if(ray.y<height){
          float slope=(ridge(ray.x+.003,id)-height)/.003;
          float valley=abs(noise(vec3(ray.x*32.+id*7.,ray.y*18.,id))*2.-1.);
          vec3 rockPoint=vec3(ray.x*95.+valley*3.,ray.y*61.,id);
          float detail=layer==2||uQuality>=1.?fbm(rockPoint):noise(rockPoint);
          vec3 stone=mix(vec3(.024,.035,.050),vec3(.005,.010,.016),id*.45);
          color=stone*(.48+detail*.46+valley*.24+max(0.,-slope)*.19);
          color+=vec3(.020,.031,.045)*exp(-max(0.,height-ray.y)*48.)*(.24+max(0.,-slope)*.2);
        }
      }
      // A bounded height field gives the foreground actual depth and normals;
      // distant silhouettes remain inexpensive and blend into atmospheric fog.
      if(ray.y<-.09){
        float groundT=2.,groundBlend=0.;bool groundHit=false;vec3 groundPoint;
        for(int step=0;step<40;step++){
          groundPoint=eye+ray*groundT;
          float gap=groundPoint.y-lunarGround(groundPoint.xz);
          if(gap<.004+groundT*.0003){groundHit=true;groundBlend=1.-smoothstep(27.,39.,float(step));break;}
          groundT+=clamp(gap*.72,.018,3.);if(groundT>50.)break;
        }
        if(groundHit){
          vec2 e=vec2(.035,0.);
          vec3 n=normalize(vec3(lunarGround(groundPoint.xz-e)-lunarGround(groundPoint.xz+e),.07,
            lunarGround(groundPoint.xz-e.yx)-lunarGround(groundPoint.xz+e.yx)));
          float face=max(0.,dot(n,normalize(vec3(-.6,.35,-.7))));
          float rock=fbm(groundPoint*3.4);
          vec3 earth=vec3(.012,.021,.031)*(.40+face*.95)*(.65+rock*.55);
          earth+=vec3(.012,.022,.030)*pow(max(0.,1.-dot(n,-ray)),3.)*(.3+uBands.z*.18);
          color=mix(color,mix(earth,color,smoothstep(16.,38.,groundT)),groundBlend*smoothstep(.09,.20,-ray.y));
        }
      }
      float fog=exp(-pow((ray.y-near-.023)/.025,2.))*(.16+uBands.x*.30)*uControls.z;
      fog*=.6+.4*noise(vec3(ray.x*13.+uMotion.x*.035,ray.y*45.,2.));
      color+=vec3(.045,.065,.080)*fog;
      color+=vec3(.025,.033,.045)*uBands.z*exp(-pow((ray.y-distant)/.023,2.));
      return color;
    }
    vec3 singularity(vec2 uv){
      vec3 eye=vec3(0,.80,5.6),ray=camera(uv,eye,vec3(0,0,0),1.85),p=eye;
      vec3 emission=vec3(0);bool captured=false;float trans=1.;
      float closest=length(cross(eye,ray));
      for(int i=0;i<96;i++){
        float r=length(p);if(r<.49){captured=true;break;}
        if(r>.70&&r<2.24&&abs(p.y)<.16){
          float density=exp(-abs(p.y)/(.022+r*.014))*(1.-smoothstep(1.68,2.24,r));
          float filaments=.4+.6*noise(vec3(p.x*11.+uMotion.y*.07,p.z*11.,r*7.));
          emission+=vec3(.25,.098,.032)*density*filaments*.035*trans*(1.+uBands.x*.18);
        }
        vec3 next=p+ray*.11;
        if(p.y*next.y<=0.){
          vec3 crossing=mix(p,next,clamp(p.y/(p.y-next.y),0.,1.));float radius=length(crossing.xz);
          if(radius>.66&&radius<2.14){
            float angle=atan(crossing.z,crossing.x),temperature=pow(clamp((2.14-radius)/1.48,0.,1.),.9);
            float flow=angle-uMotion.y*(.12+.55/pow(radius,1.5));
            float turbulence=fbm(vec3(cos(flow)*radius*5.,sin(flow)*radius*5.,radius*11.));
            float phase=radius*91.+turbulence*19.+sin(flow*5.+radius*3.)*2.7;
            float thread=.65+.35*pow(.5+.5*sin(phase),3.)*(1.-smoothstep(.75,2.5,fwidth(phase)));
            float fluid=.22+1.03*smoothstep(.20,.78,turbulence);
            float doppler=.77+.46*clamp(dot(ray,normalize(vec3(-crossing.z,0,crossing.x))),-1.,1.);
            float fade=smoothstep(.66,.77,radius)*(1.-smoothstep(1.72,2.14,radius));
            vec3 heat=mix(vec3(.26,.068,.017),vec3(1.36,1.04,.66),pow(temperature,1.45));
            emission+=heat*thread*fluid*fade*(.32+doppler*.82)*trans*uControls.z*(1.+uBands.x*.24+uImpulse*.24);
            emission+=vec3(.22,.29,.36)*pow(temperature,4.)*uBands.z*.22*fade*trans;
            trans*=.38;
          }
        }
        ray=normalize(ray-next*(.021/max(r*r*r,.070)));p=next;
      }
      vec3 color=emission+(captured?vec3(0):sky(ray)*.55)*trans;
      float photon=exp(-pow((closest-.70)/.011,2.));
      color+=uKeyColor*.22*photon*(.17+uBands.z*.15+uImpulse*.28)*uControls.z;
      color+=uBounceColor*.008*trans*pow(max(0.,dot(ray,normalize(vec3(.6,.22,-1.)))),10.);
      return color;
    }
    vec3 sceneColor(vec2 uv){
      vec3 color;
      #if SCENE_ID == 5
        color=sea(uv);
      #elif SCENE_ID == 2
        color=eclipse(uv);
      #elif SCENE_ID == 4
        color=singularity(uv);
      #else
        color=solids(uv);
      #endif
      return color;
    }
    void main(){
      vec2 uv=(gl_FragCoord.xy*2.-uResolution)/uResolution.y;uv.x-=.24;
      vec3 color;
      #if SCENE_ID == 1 || SCENE_ID == 2 || SCENE_ID == 3 || SCENE_ID == 4
        vec2 jitter=vec2(.45,.30)/uResolution.y;
        float focusRadius=uQuality>=1.?.92:.27;
        if(uQuality>=2.||dot(uv,uv)<focusRadius)color=(sceneColor(uv-jitter)+sceneColor(uv+jitter))*.5;
        else color=sceneColor(uv);
      #else
        color=sceneColor(uv);
      #endif
      color*=mix(.85,1.2,clamp(uExposure,0.,1.));
      // Filmic exposure preserves bright reflections and warm sky highlights.
      color=clamp((color*(2.51*color+.03))/(color*(2.43*color+.59)+.14),0.,1.);
      color=pow(color,vec3(1./2.2));
      vec2 screen=gl_FragCoord.xy/uResolution;float vignette=1.-.19*pow(length((screen-.5)*vec2(1.,.8)),1.5);
      outColor=vec4(color*vignette*uIntensity,1.);
    }`;
  let canvas,gl,vao,parallel=null,ready=false,lastError=null,active=null;
  const programs=new Map(),clocks=new Map(),failed=new Set(),waves=new Float32Array(16);
  const lost=event=>{event.preventDefault();ready=false;programs.clear();failed.clear();vao=null;suspend();};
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
    if(programs.has(scene)){const entry=programs.get(scene);programs.delete(scene);programs.set(scene,entry);return resolve(entry);}
    const shaders=[],program=gl.createProgram();
    try{
      for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment.replace('MODE',String(codes[scene]))]] ){
        const shader=gl.createShader(type);shaders.push(shader);gl.shaderSource(shader,source);gl.compileShader(shader);
        if(!parallel&&!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));gl.attachShader(program,shader);
      }
      gl.linkProgram(program);
      const entry={program,uniforms:null,shaders};programs.set(scene,entry);
      while(programs.size>3){const key=programs.keys().next().value;releaseEntry(programs.get(key));programs.delete(key);}
      return resolve(entry);
    }catch(error){programs.delete(scene);releaseEntry({program,shaders});throw error;}
  }
  function resolve(entry){
    if(entry.uniforms)return entry;
    if(parallel&&!gl.getProgramParameter(entry.program,parallel.COMPLETION_STATUS_KHR))return null;
    if(!gl.getProgramParameter(entry.program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(entry.program)||'Cinematic shader link failed');
    const uniforms={};for(const name of ['uResolution','uMotion','uBands','uControls','uTime','uIntensity','uImpulse','uQuality','uAccent','uExposure','uKeyColor','uBounceColor','uRig','uWaves[0]'])uniforms[name]=gl.getUniformLocation(entry.program,name);
    entry.uniforms=uniforms;for(const shader of entry.shaders)gl.deleteShader(shader);entry.shaders=[];return entry;
  }
  function prepare(scene){if(!names.includes(scene)||!init()||!parallel||failed.has(scene))return false;try{return !!compile(scene);}catch(error){lastError=String(error.message||error);const entry=programs.get(scene);if(entry){releaseEntry(entry);programs.delete(scene);}failed.add(scene);return false;}}
  function advance(scene,p){
    let c=clocks.get(scene);if(!c){c={last:null,time:0,bands:[0,0,0],motion:[0,0,0]};clocks.set(scene,c);}
    const dt=c.last===null?0:clamp((p.now-c.last)/1000,0,.05);c.last=p.now;
    const pace=clamp(p.pace??1,0,3)*(p.reduced?.16:1);c.time+=dt*pace;
    [p.low,p.mid,p.high].forEach((value,i)=>{const target=clamp(value,0,1)*(p.reduced?.1:1);const tau=target>c.bands[i]?[.10,.08,.045][i]:[.50,.35,.18][i];c.bands[i]+=(target-c.bands[i])*(1-Math.exp(-dt/tau));c.motion[i]+=dt*pace*(.40+c.bands[i]*[.72,.86,1.12][i]);});
    return c;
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
      const u=entry.uniforms;gl.uniform2f(u.uResolution,w,h);gl.uniform3fv(u.uBands,c.bands);gl.uniform3fv(u.uMotion,c.motion);gl.uniform4fv(u.uControls,p.controls||[1,1,1,.5]);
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
        // The same bounded, smoothly attacked envelope lights only the moon's
        // rim or accretion material, preserving their geometry and audio motion.
        impulse=Math.max(impulse,(1-Math.exp(-age*10))*Math.exp(-age*1.7)*strength);
      }
      gl.uniform4fv(u['uWaves[0]'],waves);
      gl.uniform3fv(u.uAccent,p.accent||[.65,.75,.9]);gl.uniform1f(u.uExposure,clamp(p.exposure??.5,0,1));
      gl.uniform1f(u.uTime,c.time);gl.uniform1f(u.uIntensity,clamp(p.intensity,0,1));gl.uniform1f(u.uQuality,p.effectsQuality??q);
      gl.uniform1f(u.uImpulse,impulse);
      const timer=window.SceneGpuTiming,query=timer?.begin(gl,'场景着色');
      try{gl.drawArrays(gl.TRIANGLES,0,3);}finally{timer?.end(query);}
      ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.drawImage(canvas,0,0,p.width,p.height);ctx.restore();active=scene;lastError=null;return true;
    }catch(error){lastError=String(error.message||error);const entry=programs.get(scene);if(entry){releaseEntry(entry);programs.delete(scene);}failed.add(scene);return false;}
  }
  function suspend(){for(const c of clocks.values())c.last=null;active=null;}
  function destroy(){releasePrograms();if(gl&&vao)gl.deleteVertexArray(vao);if(canvas){canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('webglcontextrestored',restored);canvas.width=1;canvas.height=1;}gl?.getExtension('WEBGL_lose_context')?.loseContext();clocks.clear();failed.clear();vao=null;ready=false;canvas=null;gl=null;parallel=null;active=null;}
  window.SceneCinema={prepare,render,suspend,destroy,supported:scene=>names.includes(scene),inspect:()=>({ready,active,error:lastError,parallel:!!parallel,programs:programs.size,pending:[...programs.values()].filter(entry=>!entry.uniforms).length,width:canvas?.width||0,height:canvas?.height||0,clocks:[...clocks].map(([scene,c])=>({scene,time:c.time,bands:c.bands.slice(),motion:c.motion.slice()}))})};
})();

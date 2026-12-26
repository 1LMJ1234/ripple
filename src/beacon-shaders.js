/* One reflected mesh pass and one forward pass. No screen capture and no second WebGL context. */
(function(root){
  'use strict';
  const uniforms=`precision highp float;
    uniform vec4 uLens;          // aspect, focal length, eye height, horizon
    uniform vec4 uLand;          // shift, distance, beacon x, beacon y
    uniform vec4 uAir;           // clock, dusk, mist, light
    uniform vec4 uSea;           // wind, integrated drift and chop, scaled pixels per height
    uniform sampler2D uGrain;
    const float pi=3.14159265;
    float sq(float x){return x*x;}
    float sat(float x){return clamp(x,0.,1.);}
    float noise(vec2 p){return textureLod(uGrain,(p+.5)/256.,0.).r;}
    float grain(vec2 p){return textureLod(uGrain,(p+.5)/256.,0.).a-.5;}
    float ridge(vec2 p){
      return noise(p)*.51+noise(p*2.14+19.)*.275+noise(p*4.3-7.)*.14+noise(p*9.)*.075;
    }
    float lamp(){
      return uAir.w*.83;
    }`;
  const landVertex=`#version 300 es
    ${uniforms}
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNormal;
    layout(location=2) in vec3 aColor;
    layout(location=3) in float aSurface;
    layout(location=4) in float aOcclusion;
    uniform float uMirror;
    out vec3 P,N,C;
    flat out int kind;
    void main(){
      P=aPos;
      N=aNormal;
      C=aColor*aOcclusion;
      kind=int(aSurface+.5);
      float depth=uLand.y+P.z;
      vec2 clip=vec2((P.x+uLand.x)/uLens.x,(uMirror*aPos.y-uLens.z))*uLens.y*2.;
      clip.y+=(1.-2.*uLens.w)*depth;
      gl_Position=vec4(clip,depth-9.,depth);
    }`;
  const landFragment=`#version 300 es
    ${uniforms}
    in vec3 P,N,C;
    flat in int kind;
    uniform vec4 uWash;
    out vec4 pixel;
    void main(){
      if(P.y<0.)discard;
      vec3 V=normalize(vec3(-uLand.x,uLens.z,-uLand.y)-P);
      vec3 n=normalize(N);
      if(dot(n,V)<0.)n=-n;
      vec3 L=normalize(vec3(-.89,.35,.21));
      float sun=max(0.,dot(n,L));
      float bounce=.5+.5*n.y;
      float fresnel=pow(1.-sat(dot(n,V)),4.);
      vec3 warm=mix(vec3(.94,.69,.51),vec3(.46,.55,.71),sat(.45+.55*uAir.y));
      vec3 color=C*(vec3(.185,.248,.355)+bounce*vec3(.18,.237,.272)+warm*sun*.77);
      vec2 uv=P.xz+P.y*vec2(.47,1.17);
      float weather=ridge(uv*2.2)-.5;
      if(kind==0||kind==7){
        vec2 layers=vec2(P.x*.81-P.z*.34,P.y+.23*P.x+.07*P.z);
        float bands=noise(layers*vec2(1.,11.));
        float fissures=noise(layers*vec2(5.,39.));
        float damp=1.-smoothstep(.08,.79,P.y+weather*.3);
        color*=.72+weather*.98+bands*.39+fissures*.31;
        color*=.62+.38*smoothstep(0.,3.4,P.y);
        color+=vec3(.16,.149,.133)*smoothstep(.56,.96,n.y)*(.35+bands*.38)*(.42+.58*sun);
        color+=vec3(.22,.155,.086)*sat(1.-abs(P.y-4.42)*1.74)*exp(-.08*P.x*P.x)*bounce;
        color+=vec3(.12,.20,.25)*damp*(bounce*.47+fresnel*.48);
        if(kind==7){
          float shade=smoothstep(.0,1.25,abs(P.z+.15*P.x)-1.15);
          color*=mix(.53,1.,max(shade,1.-step(.0,P.x)));
          color+=vec3(.084,.063,.024)*ridge(P.xz*10.);
        }
        // The ferry wake reaches the rocks after the boat has crossed.
        float wash=smoothstep(.61,1.,uWash.x);
        float exposure=exp(-sq((P.x-2.3+5.6*uWash.y)*.218));
        float shelf=.11+.39*exposure+.21*weather+.16*bands;
        float highWater=wash*shelf*(.27+.52*uWash.z+.49*uWash.w);
        float wet=wash*(1.-smoothstep(.05,.77,P.y-highWater));
        float trim=exp(-sq((P.y-highWater)*9.7))*wash*exposure;
        float gloss=pow(max(0.,dot(n,normalize(V+L))),5.);
        // The draining stain is dark. Only a broken lip of foam at
        // exposed feet of the rocks can catch the moving beacon light.
        color=color*(1.-wet*.39)+wet*(.11+.86*gloss+.21*bands)
          *mix(vec3(.085,.158,.199),vec3(.261,.234,.185),uWash.y*exposure);
        color+=trim*vec3(.25,.34,.41)*(.34+.49*fissures)*(.32+.68*uWash.w);
        if(P.y<.36){
          float breaker=sin(P.x*1.48+uAir.x*2.36+P.z*.84)*.09+weather*.20;
          color+=vec3(.39,.56,.602)*(.2+.50*bands+.45*fissures)*(1.-smoothstep(.0,max(.035,.185+breaker*.75),P.y));
        }
      }else if(kind==1){
        float y=P.y+.06*weather;
        float weathering=noise(vec2(P.x+P.z*.31,P.y*.063)*17.);
        float edge=step(0.,P.y-8.)*(1.-smoothstep(.94,1.,fract(y*2.5)));
        color*=.91+.085*weathering+.12*weather+.039*edge;
        if(y>13.71)color*=.5+.5*(1.-smoothstep(13.68,14.29,y));
        if(y<7.)color*=.69+.31*smoothstep(4.82,6.2,y);
        float rim=pow(sat(dot(n,normalize(vec3(-.74,.21,.71)))),1.6);
        color=color*vec3(.84,.91,.965)+vec3(.33,.395,.44)*rim*(.6+.4*weathering);
        color+=vec3(.62,.24,.034)*lamp()*exp(-sq((P.y-14.5)*1.34))*(.17+.55*sun);
      }else if(kind==2){
        color+=vec3(.25,.26,.27)*(pow(max(0.,dot(n,normalize(L+V))),23.)+.32*fresnel);
      }else if(kind==3){
        color=C*(1.05+.16*uAir.y)*(.83+.17*lamp());
      }else if(kind==4){
        color*=.87+weather*.23+.12*smoothstep(.15,.9,fract(P.x*7.-P.y));
        color+=warm*(.12*fresnel+bounce*.07);
      }else if(kind==5){
        float facing=max(0.,dot(n,V));
        float lens=pow(facing,7.)*(.78+.22*cos(32.*P.y));
        color=mix(color+vec3(.16,.18,.19)*bounce,vec3(1.48,1.03,.49),sat((.32+1.22*lens)*lamp()));
      }
      float distanceHaze=uAir.z*.12*smoothstep(-8.,6.,P.z);
      color=mix(color,vec3(.57,.58,.63),distanceHaze);
      vec3 d=P-vec3(0.,16.06,0.);
      color+=vec3(.99,.578,.233)*lamp()*(.42/(1.+dot(d,d)*.59)+.22*exp(-sq(length(d)*.22)));
      color=mix(color,vec3(.14,.205,.285),.063*(1.-smoothstep(.0,1.2,P.y)));
      pixel=vec4(color,1.);
    }`;
  const backgroundVertex=`#version 300 es
    precision highp float;
    out vec2 coords;
    void main(){
      vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(p*2.-1.,0.,1.);
      coords=vec2(p.x,1.-p.y);
    }`;
  const backgroundFragment=`#version 300 es
    ${uniforms}
    uniform sampler2D uMirrorMap;
    uniform float uMoonRise;
    uniform vec4 uWakes[6];  // x, y, radius, amplitude in screen heights
    uniform vec3 uStrokes[6]; // previous contact and inverse projected height
    uniform float uCrest;
    uniform vec3 uGroove;
    uniform vec2 uWind;      // cloud advection and deep current
    uniform vec4 uSurf;       // cover reflection and musical envelope
    uniform vec4 uArc;        // musical density, width, depth and listener direction
    in vec2 coords;
    out vec4 pixel;
    float fractal(vec2 p){
      float v=ridge(p)*.944;
      v+=noise(p*15.32-4.)*.035;
      v+=noise(p*32.5+3.)*.021;
      return v;
    }
    vec3 sky(vec2 uv,bool reflected){
      float t=uAir.x;
      float night=uAir.y;
      float rise=max(0.,uLens.w-uv.y);
      vec2 v=vec2(uv.x*uLens.x,rise);
      // Clear evening above the inversion layer. The moon keeps its
      // place while wind opens a gap in the clouds, revealing the sea.
      float moonX=min(.324,uLand.z-.133);
      vec2 lunar=vec2((uv.x-moonX)*uLens.x,rise-uMoonRise);
      float d=length(lunar);
      float glow=exp(-d*8.6);
      vec3 haze=mix(vec3(.677,.572,.569),vec3(.288,.361,.477),night);
      vec3 zenith=mix(vec3(.119,.194,.309),vec3(.039,.082,.173),night);
      vec3 c=mix(zenith,haze,exp(-rise*5.31));
      c+=vec3(.085,.112,.143)*exp(-sq((rise-.256)*5.17))*.63;
      c+=vec3(.18,.086,.058)*exp(-sq((rise-.051)*18.))*exp(-sq((uv.x-.59)*2.98))*(1.-.73*night);
      vec3 silver=vec3(.71,.84,.991);
      c+=silver*(.077*glow+.156*exp(-d*26.));
      if(!reflected&&rise>.193){
        // A fixed angular sky, with few, softly resolved stars above haze.
        vec2 lattice=vec2(v.x,rise)*29.;
        vec2 seed=floor(lattice);
        vec2 pos=(fract(lattice)-.5)*.032;
        pos+=vec2(noise(seed),noise(seed+12.))*.021-.0105;
        float mag=pow(noise(seed-4.),7.);
        float size=.00037+.00113*mag;
        float glint=exp(-dot(pos,pos)/(size*size));
        c+=silver*glint*mag*smoothstep(.19,.365,rise)*.58;
        // Earthshine on a thin waxing crescent, with a soft halo at the limb.
        float cut=length(lunar-vec2(.015,.012));
        float phase=smoothstep(.035,.039,cut);
        float disk=1.-smoothstep(.0327-1.38/uSea.w,.0327+1.38/uSea.w,d);
        c=mix(c,mix(c*.85+vec3(.012,.02,.032),vec3(.849,.852,.798),phase),disk);
        c+=silver*.078*exp(-abs(d-.034)*140.)*phase;
      }
      // Wind slants two sheets of stratus in opposite directions. Their
      // shaded bases form contours above the headlands, leaving the centre clear.
      float drift=.013*t+.096*uWind.x+.045*uGroove.y*uSea.x;
      vec2 layer=vec2(v.x*2.06+drift,rise*18.6+v.x*1.33-uWind.y*.19);
      layer.y+=.71*ridge(layer*.48+4.5);
      float upper=fractal(layer);
      float low=fractal(vec2(v.x*4.34-drift*.72,rise*43.-v.x*3.68+upper*2.18));
      float sheet=.68*upper+.32*low;
      float body=smoothstep(.36,.735,sheet);
      float edge=exp(-sq((sheet-.468)*11.2));
      float aperture=uCrest*exp(-sq((uv.x-.425+.098*(low-.5))*2.65));
      float density=body*exp(-sq((rise-.145)*5.88))*(.65+.31*uAir.z);
      density*=1.-aperture*.91;
      vec3 cloud=mix(vec3(.188,.232,.312),vec3(.056,.112,.201),night);
      cloud+=vec3(.197,.147,.127)*edge*(1.-night*.64)*exp(-rise*6.1);
      c=mix(c,cloud,density*.79);
      c+=silver*edge*(.016+.071*glow)*smoothstep(.006,.12,rise);
      c+=vec3(.05,.079,.107)*aperture*exp(-sq((rise-.162)*7.26));
      // Shafts fan out from the crescent as the deck breaks. Keep the
      // moon fixed and use the same sky for the reflected headland.
      float fallY=uMoonRise-rise;
      float fan=(uv.x-moonX)*uLens.x-.33*fallY+.035*uGroove.y;
      float spread=.032+.33*max(fallY,0.);
      float opening=aperture*smoothstep(.021,.184,fallY)*(1.-density*.85);
      float streak=exp(-sq(fan/spread))+.52*exp(-sq((fan-.155*fallY)*3.7/spread))
                   +.48*exp(-sq((fan+.42*fallY)*4.2/spread));
      c+=silver*(.098+.016*low)*opening*streak;
      c+=silver*opening*.051*exp(-sq((fan+.11*fallY)/(.06+spread)))*(.42+.58*low);
      c+=vec3(.124,.092,.068)*smoothstep(.44,.76,low)*exp(-sq((rise-.068)*26.));
      if(rise<.193){
        // Three overlapping capes, separated by a thin pearl mist.
        float left=1.-smoothstep(.0,.612,uv.x);
        float right=smoothstep(.66,1.17,uv.x);
        float q=v.x;
        float farH=(.014+.11*left+.072*right)*(.437+.743*fractal(vec2(q*5.14,19.)));
        float midH=(.097*left+.051*right)*(.3+.94*fractal(vec2(q*7.4,7.)));
        float nearH=(.067*(1.-smoothstep(.06,.418,uv.x))+.05*right)*(.4+.81*fractal(vec2(q*8.1,32.)));
        float mist=.16*uAir.z*(1.-.75*aperture);
        c=mix(c,mix(vec3(.242,.306,.401),c,.26+mist),1.-smoothstep(farH-.001,farH+.001,rise));
        c=mix(c,mix(vec3(.116,.182,.262),c,.23+mist),1.-smoothstep(midH-.001,midH+.001,rise));
        c=mix(c,mix(vec3(.041,.093,.152),c,.19+mist),1.-smoothstep(nearH-.001,nearH+.001,rise));
        float cell=q*201.,id=floor(cell);
        float amp=noise(vec2(id,51.));
        float dy=noise(vec2(id,112.))*.005;
        float spot=fract(cell)-.20-.60*noise(vec2(id,28.));
        float harbor=.54*smoothstep(.27,.79,amp)*step(.34,noise(vec2(floor(q*29.),121.)));
        float window=sq(spot*5.1)+sq((rise-.0013-dy)*940.);
        c+=mix(vec3(1.,.48,.17),vec3(.81,.79,.66),dy*164.)*harbor*(exp(-window)+.13*exp(-window*.18))*smoothstep(.003,.025,midH);
      }
      return c;
    }
    // The near wave normals come from three independently advected slopes.
    // Pixel footprint reduces high frequencies towards the horizon.
    vec2 slope(vec2 p,float lod){
      return textureLod(uGrain,p/256.,lod).gb*2.-1.;
    }
    vec3 ocean(vec2 uv){
      float h=max(.00023,uv.y-uLens.w);
      float time=uAir.x+uSea.y*.86+uWind.y*.45;
      float chop=uAir.x+uSea.z*1.35;
      float z=uLens.y*uLens.z/h;
      vec2 at=vec2((uv.x-.5)*uLens.x*z/uLens.y,z);
      vec2 world=at*vec2(.62,1.22);
      float mip=max(0.,log2(z/h/uSea.w));
      float breeze=uSea.x*1.08;
      // Deep swell and capillary detail have separate musical drives.
      // Warp the reflection rays themselves using the water normal.
      vec2 n=slope(world*.91+time*vec2(.23,.59),max(0.,mip-.6))*.35;
      n+=slope(world*2.47+time*vec2(-.74,1.29),mip+1.)*.27;
      n+=slope(world*7.14-chop*vec2(1.11,2.47),mip+2.25)*.23;
      n+=slope(world*17.18+chop*vec2(2.57,5.12),mip+3.70)*.095;
      n+=vec2(.07,.12)*sin(at.x*.72+at.y*2.1+time*1.42)+vec2(.059,.046)*cos(at.x*1.62-at.y*.91+time*1.82);
      vec2 smallWaves=slope(world*vec2(6.4,14.9)+vec2(2.3,4.2)*chop,max(0.,mip+2.40));
      n+=smallWaves*.19;
      // A cross-current overturns the sunlit crests and leaves lace-like
      // foam in their troughs. Suppress steep normals at the far plane.
      // Oblique swells deform in perspective. The shoal and the channel
      // have different depths, so the crest cannot sweep the entire screen.
      float lee=smoothstep(.024,.285,h);
      float angle=world.y*.39+world.x*.24+time*.54+1.67*n.x;
      float tongue=sin(angle*.54+world.x*.32+time*.26);
      float driver=lee*(uGroove.x*(.82+.38*tongue)+uGroove.y*.49*sin(angle*.38));
      float swell=sin(angle+driver*1.71);
      n+=vec2(.08*tongue,.14)*driver*cos(angle+.84*driver);
      n+=smallWaves*lee*(.22*uGroove.z+.09*uGroove.y);
      float reef=length((at-vec2(uLand.x-5.,uLand.y-12.))*vec2(.45,.43));
      float shallows=(1.-smoothstep(1.3,5.8,reef));
      float breaker=(.09+.24*uCrest+.38*shallows)*smoothstep(.042,.26,h)*uSea.x;
      n+=breaker*(vec2(.134,.39)*swell+.28*smallWaves);
      n*=smoothstep(.0,.066,h)*breeze;
      n.y+=sin(uv.y*380.+sin(uv.x*134.+time)+time*1.3)*breeze*.036;
      float trail=0.;
      for(int i=0;i<6;i++){
        if(uWakes[i].w<=0.)continue;
        vec2 metric=vec2(uLens.x,uStrokes[i].z);
        vec2 delta=(uv-uWakes[i].xy)*metric;
        // A tap has no span. During a drag the wave expands continuously
        // from the segment rather than a chain of isolated drops.
        vec2 span=(uStrokes[i].xy-uWakes[i].xy)*metric;
        float along=sat(dot(delta,span)/max(.000001,dot(span,span)));
        delta-=along*span;
        float radius=uWakes[i].z;
        float r=length(delta);
        float s=(r-radius)*134.+n.y*.75;
        float ring=exp(-s*s*.34)*uWakes[i].w;
        float edge=exp(-sq((s+2.45)*.59))*uWakes[i].w;
        n+=delta/max(.0003,r)*(.57*ring-.27*edge);
        trail+=(ring+edge*.38)*(1.-.34*along);
      }
      float light=sat(.435+.92*n.y+.21*n.x);
      float rippled=smoothstep(.5,.97,light);
      float depth=smoothstep(.0,.41,h);
      vec2 ray=uv+vec2(n.x*.052,n.y*.105)*(.25+1.43*depth);
      vec3 reflectedSky=sky(vec2(ray.x,uLens.w-h*(.58+.61*light)),true);
      float fine=noise(at*vec2(4.3,13.2)+vec2(chop*1.53,chop*4.67));
      float small=smoothstep(.38,.66,fine)*smoothstep(.10,.39,h)*breeze;
      vec3 body=mix(vec3(.089,.171,.241),vec3(.017,.058,.109),depth);
      float facing=.114+.17*rippled+.484*exp(-h*20.)+.026*small;
      vec3 color=mix(body,reflectedSky,facing);
      float moonX=min(.324,uLand.z-.133);
      float moon=exp(-sq((ray.x-moonX)*5.1));
      float path=exp(-sq((ray.x-moonX+.023*n.x)*uLens.x/(.033+.34*h)));
      color+=vec3(.19,.278,.362)*moon*pow(light,5.)*exp(-h*4.21);
      color+=vec3(.187,.233,.276)*path*(.42+.58*uCrest)*(1.-.43*depth)*(.19+.85*rippled)*(.55+fine);
      // Four taps soften the mirror without blurring nearby crests.
      float blur=(.00065+depth*.0052);
      vec2 tc=vec2(ray.x,1.-ray.y);
      vec4 r=texture(uMirrorMap,tc+vec2(blur,.0))+texture(uMirrorMap,tc-vec2(blur,.0))
            +texture(uMirrorMap,tc+vec2(.0,blur))+texture(uMirrorMap,tc-vec2(.0,blur));
      r*=.25;
      // More small waves lie between the observer and steeper rays.
      // Their scattering dissolves the solid silhouette into the deep water.
      float scatter=1.-smoothstep(.205,.491,h)*.86;
      color=mix(color,body*.61+r.rgb*(.39+.24*scatter),r.a*(.88-.26*rippled)*scatter);
      float below=h-uLens.y*uLens.z/uLand.y;
      float span=(.012+.17*max(.0,below))*(1.21+.17*uArc.y);
      float beacon=exp(-sq((ray.x-uLand.z+.07*n.x)*uLens.x/span))*smoothstep(.012,.12,below);
      color+=vec3(1.,.638,.27)*beacon*lamp()*(.028+pow(light,3.37)*.86);
      float night=smoothstep(.0,.5,uAir.y);
      float lunar=exp(-sq((ray.x-moonX+.096*n.x+.092*driver*h)*uLens.x/(.011+.29*h)));
      color+=vec3(.58,.75,.86)*pow(light,3.2)*lunar*(.14+.21*night)*(.35+.65*uCrest);
      color+=vec3(.048,.084,.117)*pow(light,7.)*depth;
      color+=vec3(.032,.064,.086)*smoothstep(.61,.96,light)*small;
      color+=vec3(.25,.43,.55)*pow(max(0.,1.-h*18.),2.)*.13;
      color+=vec3(.08,.58,.66)*trail*(.22+.87*light);
      // Only water facing an actual source receives the artwork tint.
      // Stereo placement adjusts specular spread, never the light's path.
      float crest=smoothstep(.42,.96,light)*(.16+.84*fine);
      float split=clamp(.52+.24*uArc.w,.15,.85);
      float highlight=mix(lunar,beacon,split)+.095*moon*(1.-depth);
      color+=uSurf.rgb*highlight*crest*.16
             *(.76+.41*uArc.z*depth)*(1.-r.a*.76);
      float whitewater=smoothstep(.47,.94,.61*swell+.54*fine+.46*smallWaves.y);
      float surfZone=smoothstep(.16,.69,shallows)*(.55+.45*swell);
      vec3 foam=mix(vec3(.24,.46,.45),vec3(.68,.78,.72),light);
      color+=foam*surfZone*.15*(.27+.73*smoothstep(.36,.71,fine+.21*n.y));
      color+=breaker*foam*whitewater*(1.-r.a*.91)*(.34+.66*fine);
      float chopLine=exp(-sq((swell-.72+.18*smallWaves.y)*5.7));
      float glint=(.21*path+.18*beacon+.055*shallows)*(.22+.78*fine);
      color+=foam*chopLine*glint*(1.-r.a)*lee*breeze;
      // A shoal catches the moon in successive bands. The low register
      // rolls the facet normals, treble combs the capillary reflections.
      float grazing=exp(-sq((ray.x-moonX-.11*h+driver*h*.16)*uLens.x/(.024+.49*h)));
      float facet=smoothstep(.54,.89,light+.21*smallWaves.y+.15*uGroove.z*smallWaves.x);
      float shoal=lee*grazing*(1.-r.a)*(.35+.65*whitewater)*(.33+.67*fine);
      color+=vec3(.47,.694,.866)*shoal*facet*uCrest*(.48+.37*night);
      color+=vec3(.37,.68,.73)*trail*whitewater*(.32+.26*fine)*(1.-r.a);
      // Plankton follows the crest that has just broken. The capillary
      // texture advects the bright tips with the swell, not the playhead.
      float tide=smoothstep(.09,.84,uCrest)*lee*(1.-r.a)*sat(breeze);
      float band=tide*(.25+.72*path+.37*beacon)*(.26+.73*whitewater);
      float sparkle=smoothstep(.64,.87,fine+.19*n.y);
      color+=vec3(.024,.297,.316)*band*chopLine*(.5+sparkle);
      color+=vec3(.251,.703,.758)*band*pow(light,4.)*sparkle;
      color+=body*max(n.y,0.)*.18;
      return color;
    }
    vec3 lightInMist(vec2 uv){
      vec2 r=(uv-uLand.zw)*vec2(uLens.x,1.);
      float phase=uAir.x*.49+.18;
      float a=cos(phase),reach=abs(a)*.73+.135;
      float len=abs(r.x);
      float tilt=.048+.075*sin(phase);
      // The lamp motor stays independent. Airborne spray skims across
      // the tip of the beam only, leaving the lamp attachment unchanged.
      float veil=.031*uGroove.y*len*sin(11.*r.x+uAir.x*.33);
      float y=(r.y-tilt*r.x+veil)/(.006+len*.099);
      float falloff=exp(-sq(len/reach)*1.8)*(.33+.67*smoothstep(-.1,.1,-r.x*a));
      float air=.40+.6*ridge(vec2(r.x*5.+uAir.x*.08+uWind.x*.38+uGroove.y*.29,r.y*14.));
      float salt=smoothstep(.14,.59,len)*uCrest;
      float volume=(.63*exp(-y*y*.83)+.26*exp(-y*y*.32)+.11*exp(-sq((y+.45)*6.)))*falloff;
      volume+=salt*.64*exp(-sq((y-.24)*.93))*falloff;
      // The passing beam illuminates suspended salt spray. The drops
      // have their own continuous wind path even when the beam is away.
      if(volume>.01&&len>.016){
        vec2 q=(r+vec2(.021,.014)*uAir.x)*vec2(46.,58.);
        q.y+=.31*sin(.42*q.x+uAir.x*.81)+.23*uGroove.z;
        float id=noise(floor(q)+32.17);
        vec2 p=fract(q)-.5+.23*vec2(sin(id*47.),cos(id*91.));
        float radius=clamp(35./uSea.w,.043,.105);
        float speck=exp(-dot(p,p)/sq(radius))*smoothstep(.49,.91,id);
        volume+=volume*speck*(.34+2.05*uCrest)*smoothstep(.016,.124,len);
      }
      float halo=.147*exp(-length(r)*12.)+.38*exp(-length(r)*39.);
      return lamp()*vec3(1.,.697,.343)*(volume*(.29+uAir.z*.34)*air+halo*1.41);
    }
    void main(){
      vec3 c;
      if(coords.y<uLens.w){
        c=sky(coords,false)+lightInMist(coords);
      }else{
        c=ocean(coords);
      }
      vec2 centered=coords*2.-1.;
      c*=1.-.132*dot(centered,centered);
      c+=grain(gl_FragCoord.xy)*.013;
      pixel=vec4(max(c,vec3(0.)),1.);
    }`;
  root.BeaconShaders={landVertex,landFragment,backgroundVertex,backgroundFragment};
})(window);

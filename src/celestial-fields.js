/* Celestial landscapes. Positions are in viewport half-heights. All four
   skies share the same metric for refraction and the diffraction of starlight.
   Render only one atmospheric rim, on the side facing the key light. */
'use strict';
(() => {
const heavens=`
  float framing(){return clamp(uResolution.x/uResolution.y,.72,1.91);}
  vec3 pearlStar(vec2 q,vec3 tint,float scale){
    vec2 a=q/max(scale,.01);
    float d=length(a);
    float core=fall(d*173.)*2.+.47*fall(d*52.)+.085*fall(d*13.);
    // Subpixel diffraction lines keep their energy as they cross a pixel.
    float pixel=1.36/(max(.01,scale)*uResolution.y);
    float w=sqrt(sq(1./740.)+sq(pixel)),h=sqrt(sq(1./590.)+sq(pixel));
    float crossLight=fall(a.y/w)*fall(a.x*9.)/(740.*w)+.37*fall(a.x/h)*fall(a.y*18.)/(590.*h);
    return tint*(core+.43*crossLight);
  }
  vec3 crescent(vec3 sky,vec2 p,float radius,vec2 source,vec3 tint,float haze){
    vec2 q=p/radius;
    float r=length(q);
    if(r>1.48)return sky;
    vec2 toward=source/max(.001,length(source));
    float side=sat(dot(toward,q/max(.001,r)));
    float atm=sq(side)*haze;
    float edge=(r-1.)*radius;
    float pix=1.36/uResolution.y;
    if(edge>pix)return sky+tint*atm*(.107*fall((r-1.)*21.)+.029*fall((r-1.)*6.));
    vec3 n=vec3(q,sqrt(max(0.,1.-r*r)));
    float grazing=dot(n,vec3(toward*.77,-.79));
    float diffuse=smoothstep(-.04,.59,grazing);
    vec3 atlas=n;
    atlas.xz=rot(uTime*.021)*atlas.xz;
    float terrain=fbm(atlas*8.7)+.24*noise(atlas*47.);
    float detail=fbm(atlas*29.+3.71*terrain);
    float crack=fall((terrain-.53+.12*detail)*25.);
    vec3 surface=vec3(.0016,.0018,.0041)*(.31+1.17*terrain);
    surface+=vec3(.006,.013,.023)*(.51+.62*detail)*(1.-n.z);
    surface+=tint*diffuse*(.013+.103*sq(detail)+.051*terrain+.049*crack);
    // Keep the atmospheric crescent pointed toward the actual light source.
    float limb=min(1.,r);
    surface+=tint*atm*(.043*pow(limb,14.)+.39*pow(limb,83.));
    surface+=tint*fall((grazing-.045)*13.)*atm*.044*(.43+.93*terrain);
    float outline=fall(edge/max(pix,.007*radius));
    return mix(surface,sky,smoothstep(-pix,pix,edge))+tint*outline*atm*.62;
  }
`;
window.SceneFields.add("galaxy","spin",["dust"],heavens+`
  // Look obliquely through a barred spiral, a warm stellar bulge, a cool
  // nursery and foreground extinction. The two sides of the disc differ
  // in opacity, angular speed and foreshortening.
  vec3 shade(vec2 uv){
    float aspect=framing();
    vec2 origin=vec2(.356*aspect-uFrame.z*.62,.127)+uFrame.xy*.037;
    vec2 view=uv-origin;
    float tr=uStory.y,ret=uStory.z;
    float inclination=.51+.193*uCrest+.084*tr-.17*ret;
    vec2 disc=rot(.293+.047*uStory.x+.117*tr-.39*ret)*view;
    disc.y/=inclination;
    disc/=1.+.106*clamp(disc.y,-1.,1.);
    float r=max(.013,length(disc));
    float theta=atan(disc.y,disc.x);
    float orbit=uMotion.x*.053/(.41+r);
    vec2 plane=rot(orbit)*disc;
    float twist=3.33*log(.28+r)-.39*uStory.w+.33*tr+.45*ret*smoothstep(.37,1.5,r);
    vec2 curl=rot(twist+orbit)*disc;
    vec2 warp=vec2(fractal(curl*1.79+7.37),fractal(curl*2.28-6.75))-.46;
    curl+=warp*(.138+.043*uMusic.y);
    float billow=fractal(curl*4.8+23.45);
    float filament=fractal(curl*17.7+billow*.82-13.);
    float grain=fractal(curl*49.+warp*5.7);
    float a=theta-orbit-twist+billow*.68+warp.x*.71+.127*uMusic.x;
    float arm=fall((sin(a)+.097*(filament-.52))*3.28);
    // The warm bar and the foreground planets stay fixed. The secondary
    // arm shears around the bar while the dust lane flexes across one lobe.
    float shear=smoothstep(.13,.78,r)*fall((r-.84)*1.1);
    // Differential rotation catches a new stream in the outside arm.
    float eddy=.29*uCrest*shear*sin(theta-1.83*tr-.44*uMotion.y);
    float winding=.267*uGroove.y*shear+eddy+.11*pressure(.41)*shear;
    float branch=fall(sin(a+.58+warp.y*.42+.2*uStory.y+winding)*6.4);
    float red=fall(sin(2.*a-1.07)*9.7)*sq(grain);
    float lane=fall(sin(a-.39+.16*billow+.23*uGroove.x*shear)*6.2);
    float oval=length(view*vec2(.8,1.18));
    vec3 c=vec3(.0021,.0037,.012)+vec3(.021,.027,.063)*fall(oval*.79);
    c+=stars(uv*.89,.94)*.69;
    vec3 periwinkle=vec3(.19,.41,1.17),copper=vec3(1.16,.484,.136);
    vec3 warm=vec3(1.12,.77,.491);
    float taper=exp(-r*.81)*(1.-smoothstep(1.51,2.16,r+warp.x*.53));
    float roughness=.24+.61*filament+1.93*grain*grain;
    vec3 dust=mix(warm,periwinkle,smoothstep(.125,1.18,r+.32*warp.y));
    float haze=.043+.086*billow+.156*branch+.241*arm;
    vec3 sheet=dust*haze*roughness;
    sheet+=vec3(.93,.139,.241)*red*(.94+.86*arm)*(.44+.52*filament);
    sheet+=vec3(.42,.58,1.12)*sq(arm)*pow(sat(1.26*filament),4.)*.49;
    float knots=.056+4.9*sq(arm)+.76*branch+.7*billow;
    vec2 starArm=rot(.46*eddy+.019*shear*uGroove.z)*plane;
    float seams=fall(sin(a-.49+.17*warp.x+winding)*14.)*shear;
    sheet+=copper*seams*(.17+1.35*sq(grain))*(.09+.86*uCrest+.26*ret);
    sheet+=starsAt(starArm,73.,.42,.44)*(knots+seams*2.9);
    sheet+=starsAt(plane*1.2+7.28,27.,.42,.75)*(.26+.65*arm)*(.62+.49*uMusic.z);
    if(uQuality>.5)sheet+=starsAt(plane,158.,.81,.123)*knots;
    // Same asymmetric group of young stars, carried behind an actual lane.
    float phase=.74+uMotion.y*.047+1.69*tr+2.27*ret;
    vec2 nursery=rot(phase+.112*uGroove.z)*disc-vec2(.77,0.);
    float cluster=fall(length(nursery*vec2(6.,3.18)));
    sheet+=cluster*(periwinkle*(.118+.29*filament)+starsAt(nursery,32.,.79,3.61));
    sheet+=pearlStar(nursery,vec3(.66,.86,1.4),1.72);
    sheet+=pearlStar(nursery-vec2(-.037,.053),periwinkle*.84,1.2);
    sheet+=pearlStar(nursery-vec2(.042,.084),warm,.83);
    sheet*=exp(-vec3(1.24,1.65,2.25)*lane*(.3+billow+.89*grain));
    c+=sheet*taper*uControls.x;
    // Compact unresolved population surrounded by a wider golden bar.
    float bulge=length(rot(-.33)*disc*vec2(.88,1.32));
    c+=copper*(.25*fall(oval*1.88)+.46*fall(bulge*3.27));
    c+=warm*(1.2*fall(oval*6.67)+2.39*fall(oval*18.));
    float transit=disc.y+.26*disc.x+.067*sin(5.1*disc.x)+.053*(billow-.5)
      +.27-.42*tr+.59*ret+.03*uStory.w;
    transit+=.145*uGroove.x*fall((disc.x+.43)*.86)*cos(2.47*disc.x+.9);
    float physical=fractal(vec2(disc.x*5.6,uMotion.y*.052+transit*17.)+.7*grain);
    // The passing lane casts a penumbra over the spiral; an adjacent
    // filament catches bar light at a different depth behind the dust.
    float backlit=transit+.072+.023*sin(5.*disc.x+.08*uMotion.y);
    float brass=fall(backlit*29.)*sq(physical)*fall((disc.x-.18)*1.1);
    c+=mix(copper,warm,.31)*brass*(.12+.62*uCrest+.16*uStory.w);
    c*=exp(-vec3(.17,.26,.37)*fall(transit*4.07)*physical);
    float smoke=fall(transit*9.4)*smoothstep(.11,.75,physical+.09*filament);
    c*=exp(-vec3(1.47,2.42,3.48)*smoke);
    c+=copper*.14*grain*fall((transit-.079)*31.)*taper;
    c+=pressure(.22)*(.05+arm*.29)*dust*taper;
    // The small body trails the rising arm and clears the right edge on
    // narrow layouts, rather than following the galaxy as a fixed decal.
    // A narrow cluster of young stars is carried round the returning arm.
    float seam=disc.y+.31*disc.x+.087*sin(3.34*disc.x+.18*uMotion.x)+.33-.47*uCrest;
    float bridge=fall(seam*9.)*fall((disc.x-.43)*1.19);
    c+=uCrest*bridge*(vec3(.042,.105,.162)*sq(grain)+
      starsAt(vec2(disc.x+.061*uMotion.x,seam),35.,.61,.94));
    float transitAngle=.32*tr+.46*ret+.086*sin(.22*uMotion.x)+.23*uCrest;
    vec2 path=rot(transitAngle)*vec2(.49,-.41);
    vec2 satellite=view-path*vec2(min(1.,aspect*.87),1.);
    c=crescent(c,satellite,.077,-path,vec3(1.,.71,.43),.41);
    vec2 nearBody=uv-vec2(-.57*aspect-uFrame.z-.083*tr+.11*ret,-1.56-.04*uStory.w);
    return crescent(c,nearBody,.968,vec2(.63,.89),vec3(.57,.72,1.14),.73);
  }
`);
window.SceneFields.add("nebula","drift",["points","breath"],heavens+`
  // Backlit spires are sampled from the sky out to the observer. The
  // orange edge faces the source. Dust behind it obscures the far stars.
  vec3 shade(vec2 uv){
    vec2 origin=vec2(-.32*framing()-uFrame.z,.238)-uFrame.xy*.026;
    vec2 ray=uv-origin;
    vec2 root=rot(-.29)*ray;
    float dist=length(ray*vec2(.86,.97));
    float tr=uStory.y,ret=uStory.z;
    vec2 drift=vec2(.021*uMotion.y,-.018*uMotion.x);
    vec2 warp=vec2(fractal(root*1.97+drift),fractal(root*1.71+6.4-drift.yx))-.5;
    vec2 q=root+warp*.44+.21*vec2(warp.y,-warp.x)*uMusic.x;
    float mist=fractal(q*4.6+drift),veil=fractal(q*8.6+2.7*warp-2.17);
    float gate=fall(dist*.67);
    vec3 amber=vec3(1.13,.41,.132),cyan=vec3(.044,.527,.66);
    vec3 sky=vec3(.002,.004,.012)+vec3(.022,.036,.121)*gate;
    float shape=fall((q.x-.54*q.y+.21*mist+.42*uStory.z-.152*uGroove.z)*1.19);
    sky+=cyan*gate*(.097+.94*sq(mist))*(.22+veil)*shape;
    sky+=mix(amber,vec3(.58,.125,.14),veil)*(.11+.29*veil)*fall(dist*1.23);
    sky+=vec3(.91,.67,.37)*(.32*fall(dist*3.1)+.54*fall(dist*8.3));
    sky+=stars(uv,.86*uControls.x)*(1.-.29*shape);
    sky+=starsAt(uv*1.7,44.,uControls.x*.55,.55)*gate*shape;
    sky+=pearlStar(ray,vec3(1.4,1.09,.63),2.11);
    sky+=pearlStar(ray+vec2(.095,-.074),vec3(.53,.95,1.4),1.01);
    sky+=pearlStar(ray-vec2(-.23,-.13),vec3(.67,.73,1.17),1.19);
    float hand=pressure(.27);
    for(int i=0;i<3;i++){
      float f=float(i);
      vec2 p=root;
      float side=i==1?1.:-1.;
      p.x=side*p.x;
      p+=vec2(.036*f*uFrame.x,-.025*f*uFrame.y);
      p.x+=.27*sin(.81*root.y+1.31*f)+.12*sin(root.y*3.3+f*2.78);
      p.x-=.27*f-.038+.144*tr-.23*ret*side;
      p.x-=.39*uCrest*(.48+.56*fall(root.y-.45*f));
      p.y+=.33*uStory.w*side-.27*uStory.z+.071*uStory.x*f;
      // Parallax through three dust layers. The long tendril bends around
      // its base, the nearer cloud draws across the distant stars.
      float crown=fall((root.y+.48-.47*f)*1.62);
      p.x+=crown*dot(uGroove,i==0?vec3(.117,.0,.0):
        (i==1?vec3(.0,-.17,.0):vec3(-.121,.0,.063)));
      p.y+=.048*uGroove.y*side*fall(root.x*1.14);
      float draught=crown*fall((p.x+.15)*1.65)*(.12*uStory.x+.22*uCrest+.12*pressure(.38));
      p.xy+=draught*vec2(sin(p.y*4.+f*.61),side*.55);
      sky+=vec3(.98,.62,.31)*starsAt(p*.68+f,32.,.65,.91)*draught;
      // Distant spire, nearer finger and a broken dense ridge.
      vec2 dis=vec2(fractal(p*2.1+drift+f*19.23),fractal(p*1.73+drift.yx+f*6.76))-.48;
      p+=dis*(.25+uControls.y*(.13*uMusic.y+.21*veil));
      float coat=fractal(p*vec2(4.61,3.74)+f*7.8+drift);
      float soot=fractal(p*vec2(17.6,10.4)+coat*2.5+f*4.1);
      float grain=fractal(p*45.+soot*1.12+vec2(uMotion.z*.018,f));
      float column=p.x+.47*(coat-.45)+.21*(soot-.45)+.061*(grain-.51);
      column+=.28*max(.0,-p.y-.42);
      column-=.45*max(.0,p.y+.27+f*.15);
      float rim=fall(column*26.),fringe=fall((column+.031)*13.);
      float wisps=fall((column+.159+.114*coat+.076*uGroove.z*dis.y)*13.);
      sky=mix(sky,vec3(.012,.024,.058)+cyan*.18*soot,wisps*.68*sq(veil));
      float opacity=smoothstep(-.016,.071,column);
      float luminous=gate*(.49+.61*veil+.69*hand);
      vec3 ash=mix(vec3(.006,.011,.024),vec3(.035,.012,.019),soot);
      ash*=.26+.81*coat+.29*grain;
      ash+=cyan*.065*pow(sat(1.25*soot),3.2)*grain;
      sky=mix(sky,ash,opacity*(.92+.035*f));
      sky+=mix(amber,vec3(1.,.75,.32),coat)*
        (.066*fringe+.87*rim*sq(grain)+.177*fall((column+.012)*103.))*luminous;
      sky+=vec3(.23,.19,.58)*fall((column-.09)*22.)*.113*soot;
      sky+=cyan*.041*sq(soot)*fall((column-.123)*6.7)*gate;
    }
    sky+=starsAt(uv+.91,12.,.079*uControls.x,.62);
    // The parting column uncovers a blue nursery beyond the foreground moon.
    vec2 slit=uv-vec2(.32+.34*uCrest,.37-.24*uCrest);
    float aperture=fall((slit.y-.44*slit.x)*3.3)*fall(slit.x*1.43);
    sky+=sq(uCrest)*aperture*(vec3(.014,.077,.16)*fractal(slit*5.8+q)+starsAt(slit,25.,.46,.63));
    vec2 moonCentre=vec2(-.03-.079*tr+.174*ret+.23*uCrest,-.52+.15*uStory.w+.19*uCrest);
    sky=crescent(sky,ray-moonCentre,.159,-moonCentre,vec3(.94,.75,.51),.87);
    vec2 horizon=uv-vec2(-.86*framing()-uFrame.z-.08*ret,-1.32+.04*tr);
    return crescent(sky,horizon,.795,vec2(.52,.71),vec3(.33,.81,1.24),.79);
  }
`);
window.SceneFields.add("shockwave",null,["life","core"],heavens+`
  // One large limb fills the lower right. A single family of anchored
  // field lines winds along the hot surface and shears to leeward.
  vec3 shade(vec2 uv){
    float tr=uStory.y,ret=uStory.z;
    float pace=1./max(.38,uControls.x);
    float t=(uMotion.y*.082+.019*uTime)*pace;
    float radius=.97+.23*sqrt(uControls.y);
    vec2 origin=vec2(.713*framing()-uFrame.z*.59,-.97)+uFrame.xy*.029;
    vec2 p=uv-origin;
    float r=max(.0001,length(p));
    float d=r-radius;
    vec2 n=p/r;
    vec3 orange=vec3(1.25,.244,.049);
    vec3 amber=vec3(1.36,.604,.239);
    vec3 c=vec3(.004,.0013,.008)+stars(uv+.17,.58)*.77;
    vec2 hot=rot(-.11*t)*n;
    float cells=fractal(hot*8.1+.73*r);
    float spicule=fractal(hot*78.+cells+1.1*d);
    float rays=value2(hot*137.+.38*t);
    float haze=exp(-max(.0,d)*(2.97-1.48*cells));
    c+=vec3(.36,.047,.017)*haze*(.064+.37*sq(cells)+.18*rays);
    c+=orange*(.11+.64*spicule)*fall(d*(16.-8.*rays));
    c+=amber*fall((d-.031*spicule)*77.)*(.28+sq(cells)*1.82);
    c+=vec3(1.27,.38,.073)*fall(d*309.);
    float gust=pressure(.44);
    if(d>-.01){
      // The first foot is fixed to the photosphere. Flux rises from the
      // second across a slanted, turbulent sheet, leaving a thin strand.
      float lon=atan(n.y,n.x)-2.16;
      float up=max(0.,d);
      float flareHeight=.245+.234*uCrest+.126*tr+.07*uStory.w+.174*ret;
      // Pin both feet to the limb. Wind bends the apex and advects a
      // warmer knot up a single branch, leaving the disc at constant size.
      flareHeight*=1.+.286*uGroove.x;
      // Bend the top of tall flares away from the edge of the composition.
      float clearance=max(.29,.81-origin.y-radius);
      flareHeight=min(.68*clearance,flareHeight)+.32*clearance*
        (1.-exp(-max(.0,flareHeight-.68*clearance)/(.32*clearance)));
      float j=up/flareHeight;
      float shear=.27*j*j-.35*ret*j-.062*uStory.x+.109*j*uGroove.y;
      // Plasma thrown off the limb travels up one footpoint, then rains back.
      float launch=uGravity.x*.88;
      float loft=uGravity.y*fall((j-.98*launch)*5.2)*smoothstep(.0,.19,launch)*(1.-smoothstep(.73,1.18,launch));
      shear+=.083*loft*sin(1.79*j);
      float x=lon+shear+.023*sin(j*8.+t+.7*uMusic.y);
      float foot=.327+.197*ret+.114*tr;
      float along=(x-.14+.5*foot)/foot;
      float path=1.-4.*along*along;
      vec2 sheet=vec2(along,j);
      float twist=fractal(sheet*vec2(6.,2.)+vec2(-t*.26,t*.68));
      float density=fractal(sheet*vec2(12.,8.)+twist*2.-t);
      float phase=j-path+.12*(twist-.53)+.069*(density-.46);
      float fuel=fractal(vec2(phase*9.,along*2.4-t-.33*uMusic.x));
      float hotKnot=fall((along+.22*sin(t*1.14)-.218*uGroove.z)*7.8)*fall(phase*16.);
      float plume=fall(phase*2.81)*smoothstep(.12,.77,fuel+.18*density);
      float broken=fractal(vec2(phase*74.,t-along*10.)+twist*.4);
      float filaments=fall((broken-.58)*14.);
      float edge=fall(phase*24.)+.37*fall((phase-.21)*41.);
      float bright=.41+1.38*sq(density)+.46*uMusic.z*filaments;
      c+=orange*bright*(plume*(.41+1.18*filaments)+edge*.27);
      float spindrift=fall((phase-.24-.12*twist)*9.)*smoothstep(.01,.21,j);
      float sparks=starsAt(sheet*vec2(1.14,.52)+vec2(.094*t,-.117*t),51.,.64,.82).r;
      c+=amber*(spindrift*sparks*(.32+1.87*uCrest)+loft*plume*(.42+.53*filaments));
      // A second, finer return loop splits off from the main filament.
      float loopPhase=phase-.31*sq(uCrest)*sin(3.14159*sat(j))+.024*twist;
      c+=mix(orange,amber,.45)*uCrest*fall(loopPhase*13.)*
        (.19+.33*broken+.51*filaments)*smoothstep(.04,.29,j);
      c+=amber*hotKnot*(.39+.73*filaments);
      c+=amber*(.076+.45*sq(fuel))*filaments*fall(phase*5.)*(.83+gust);
      float vapour=fractal(vec2(lon*16.+up*8.,up*11.-t*1.57));
      c+=orange*sq(vapour)*fall((lon+.56*up)*2.21)*exp(-3.28*up)*(.33+.6*spicule);
      c+=vec3(.91,.23,.07)*haze*sq(vapour)*sq(cells)*.22;
    }else{
      vec2 m=p/radius;
      vec3 pos=vec3(m,sqrt(max(.0,1.-dot(m,m))));
      pos.xz=rot(t*.18+.054*tr)*pos.xz;
      float rough=fbm(pos*5.26+.1*t);
      float fibre=fbm(pos*28.+rough*2.63);
      float boil=fbm(pos*79.+fibre*2.4-t*.2);
      float spots=fall((rough+.22*fibre-.63)*7.);
      float granules=fall((boil-.47)*18.);
      float radiance=(.42+.61*rough)*(.24+1.37*sq(fibre)+.17*granules);
      vec3 core=mix(vec3(.317,.039,.018),vec3(1.89,.619,.15),sat(radiance-.24*spots));
      float limbDarkening=.466+.474*sat(pos.z);
      c=core*(.61+.57*boil)*limbDarkening+orange*.36*fall(d*22.)+amber*gust*.41;
    }
    vec2 planet=vec2(.219*framing()-uFrame.z*.72-.14*tr+.32*ret,.085-.127*tr-.22*ret);
    c=crescent(c,uv-planet,.138,origin-planet,vec3(1.16,.53,.17),1.25);
    return c;
  }
`);
window.SceneFields.add("magnetar","pace",["detail","glow"],heavens+`
  // A grazing view of an oblique dipole. Charged matter streams along
  // r=L sin²(theta), seen in a series of non-coplanar magnetic sheets.
  vec3 shade(vec2 uv){
    float tr=uStory.y,ret=uStory.z;
    float t=uMotion.z*.33;
    vec2 origin=vec2(-.368*framing()-uFrame.z,-.21)+.055*uFrame.xy;
    float angle=.47+.16*uStory.x-.57*ret+.032*sin(.29*t)+.22*uCrest;
    vec2 p=rot(angle)*(uv-origin);
    float r=length(p),r0=.399;
    float bright=uControls.y*(.96+.79*pressure(.39));
    vec3 blue=vec3(.113,.33,.72),green=vec3(.167,.716,.68);
    vec3 white=vec3(.89,.97,1.28),violet=vec3(.472,.317,.624);
    vec3 c=vec3(.0012,.0038,.012)+stars(uv*1.03,.42);
    vec2 q=p+vec2(.31*sin(.73*p.y+1.46),.09*sin(1.93*p.x+t*.17));
    float dust=fractal(q*2.48+18.13);
    float smoke=fractal(q*vec2(5.,12.)+dust*.67);
    float cloud=fall((q.y+.34*q.x-.48+.52*dust)*2.74);
    c+=mix(violet,blue,smoothstep(-.46,.74,p.y))*(.032+.23*sq(dust))*cloud*smoke;
    float ridge=fall((r-r0)*3.3);
    c+=blue*.086*ridge;
    c+=vec3(.29,.116,.06)*fall(length(p+vec2(.52,-.43))*1.84)*(.21+.42*smoke);
    float jetLine=p.x+.057*p.y*sin(5.8*p.y-.79*t)+.21*uCrest*abs(p.y);
    // Let the plasma lean only after clearing the crust.
    float lift=smoothstep(r0,1.24,r);
    jetLine+=.168*uGroove.y*lift*sin(3.8*p.y-.64*t);
    float jetWidth=.016+.071*abs(p.y);
    float matter=fractal(vec2(p.x*22.,abs(p.y)*3.7-t));
    float polar=fall(jetLine/jetWidth)*(1.21+matter)+.28*fall(jetLine/(jetWidth*3.));
    c+=mix(green,blue,smoothstep(.0,.5,p.y))*polar*bright*sq(matter)*.74;
    c+=white*fall(jetLine*84.)*exp(-abs(p.y))*bright*.31;
    for(int i=0;i<4;i++){
      float layer=float(i);
      float tilt=(layer-1.4)*(.061+.147*uCrest)+.064*cos(t*.26+layer)+.114*uMusic.x;
      vec2 v=rot(tilt)*p;
      v.x/=.38+.19*layer;
      float l=length(v);
      float k=v.x/max(.001,l);
      float flux=l/max(.023,k*k);
      float side=sign(v.x);
      float arc=atan(v.y,abs(v.x)+.0001);
      float spread=.24+.28*tr+.31*layer+.32*uCrest+.18*uStory.w-.26*ret*side;
      // Shear along the arc instead of expanding all the loops radially.
      // Outer strands bend more than anchored field lines at the poles.
      float bow=sin(3.2*arc+.93*layer)*smoothstep(.34,.84,l);
      spread+=.175*uGroove.x*bow*side+.071*uGroove.y*layer*k;
      float channel=(flux-spread)*(.65+.19*layer)*4.83*uControls.x;
      channel+=.18*sin(t*.4+4.1*arc+layer)*k;
      float aa=fwidth(channel);
      float field=exp(-sq((flux-spread)*3.73))*smoothstep(.28,.44,l);
      field*=1.-smoothstep(.26,1.13,aa);
      float ns=seed2(vec2(floor(channel),layer));
      float filament=abs(fract(channel)-.5);
      float particle=fract(t*(.32+.41*ns)+side*arc*1.46+ns*73.+.22*uMusic.y+.154*uGroove.z*side);
      float surge=fall((particle-.53)*26.)+.31*fall((particle-.4)*7.);
      // Thicker bundles break into pairs of counter-streaming ions.
      float partner=fract(ns*137.-side*arc*2.78+t*(.34+.24*ns));
      surge+=uCrest*fall((partner-.48)*21.)*smoothstep(.16,.81,ns)*1.26;
      float train=fall((arc*side+.87-uGravity.x*1.77+.19*layer)*6.)*uGravity.y;
      surge+=train*(.83+1.12*ns)*smoothstep(.03,.19,uGravity.x)*(1.-smoothstep(.87,1.4,uGravity.x));
      // The nearest lines resolve into hot threads. Far surfaces fade
      // into a pearly, asymmetric veil above the broad magnetic poles.
      float focus=smoothstep(.27,.82,ns)*(.29+.56*sq(layer/3.));
      float thread=fall(filament/(.022+.61*aa))+.121*fall(6.*filament);
      float effluent=.45+.44*smoke+.21*cos(5.*arc+1.89*t);
      float plume=fall((channel-.47+.48*dust)*1.94)*effluent;
      field*=mix(.47,1.,smoothstep(-.78,.17,p.y));
      vec3 tint=mix(green,violet,smoothstep(-1.,.83,p.y+.17*layer));
      c+=(tint*(.04+.28*plume+.68*thread*focus)+white*thread*surge*.24)*field*bright;
    }
    if(r<r0){
      vec2 s=p/r0;
      vec3 n=vec3(s,sqrt(max(0.,1.-dot(s,s))));
      vec3 crust=n;crust.xz=rot(.59*t)*crust.xz;
      float plume=fbm(crust*5.7-.11*t),mineral=fbm(crust*19.+2.18*plume);
      float vein=fall((plume+.34*mineral-.64)*21.);
      float footprint=abs(crust.y+.093*ret*crust.x+.054*(mineral-.53));
      float aurora=fall((footprint-.71-.086*uStory.w+.113*uGroove.z*crust.x)*17.9);
      float sun=sat(dot(n,normalize(vec3(-.45,.86,-.07))));
      vec3 rock=mix(vec3(.002,.015,.032),blue*.48,plume*sun);
      rock+=green*vein*mineral*(.059+.34*sun);
      rock+=green*aurora*(.21+.63*tr)*mineral;
      rock+=white*(.09+.48*sun)*pow(1.-n.z,2.1);
      rock+=white*pow(abs(n.y),25.)*3.;
      c=mix(c,rock*bright,1.-smoothstep(.974,1.,r/r0));
    }
    c+=white*bright*(.54*fall((r-r0)*129.)+.103*fall((r-r0)*32.));
    vec2 moon=vec2(-.72*framing()-uFrame.z+.17*tr+.03*ret,-1.19+.062*uStory.w);
    return crescent(c,uv-moon,.612,origin-moon,vec3(.36,1.11,.77),.73);
  }
`);
})();

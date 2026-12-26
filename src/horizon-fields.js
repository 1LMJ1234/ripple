'use strict';
(() => {
// The tree crowns, silhouettes, house, and their reflection share one horizon.
const north=`
  float fir(vec2 p,float width,float id){
    float col=floor(p.x/width);
    float f=seed2(vec2(col,id)),h=width*(1.2+2.57*f);
    vec2 q=vec2(fract(p.x/width)-.5,(p.y-.31*width*seed2(vec2(col,13.4)))/h);
    float g=fract(q.y*8.+f+.73*abs(q.x));
    float bough=.53*(1.-q.y)*(.59+.42*g)+.091*value2(q*39.);
    return smoothstep(-.02,.04,bough-abs(q.x))*step(0.,q.y)*step(q.y,1.);
  }
  vec3 cabin(vec2 p,vec3 c){
    vec2 q=(p-vec2(-.62,-.222))*6.6;
    float x=q.x,y=q.y;
    float apron=fall(x*.93)*fall(y*1.7);
    vec3 light=vec3(1.,.39,.079);
    c+=light*(.067+.15*uStory.w)*apron;
    if(abs(x)>1.9||y<-.27||y>1.48)return c;
    float roof=.84-abs(x+.26)*.84;
    float side=y-.46-.095*(x-.18);
    vec3 tile=vec3(.038,.077,.113);
    if(x>.14&&x<.72&&side<.0&&y>0.){
      c=vec3(.011,.008,.006)*(.57+.3*sin(y*155.));
      vec2 windowAt=vec2(fract((x-.18)*6.5),y-.24);
      if(abs(windowAt.x-.5)<.29&&abs(windowAt.y)<.108&&x>.19&&x<.69)
        c=light*mix(.095,.98,smoothstep(.08,.73,uStory.z+.16+windowAt.x*.21))*smoothstep(.0,.09,abs(windowAt.y+.02)+.012);
    }
    if(x>-.7&&x<=.18&&y>-.025&&y<roof){
      c=vec3(.041,.011,.004)*(.69+.23*sin(y*112.));
      if(abs(x+.26)<.215&&y>.088&&y<.6){
        c=light*(.89+.38*uCrest)*(.34+.66*smoothstep(.012,.02,abs(y-.38))*smoothstep(.009,.026,abs(x+.26)));
      }
    }
    if(abs(x+.26)<.524&&abs(y-roof)<.054)c=tile*(x<-.26?.66:1.44);
    if(x>-.264&&x<.81&&y>max(.392+.112*x,roof)&&y<.89+.101*x&&y<1.245-.905*x)c=tile*(1.11+.093*sin(x*87.));
    if(x>.262&&x<.34&&y>.82&&y<1.12)c=vec3(.009,.012,.018);
    c+=light*.34*fall((x+.28)*2.94)*fall((y-.31)*3.06);
    return c;
  }
  vec3 fjord(vec2 p){
    float t=.08*uTime+uMotion.y*.14;
    vec3 c=mix(vec3(.056,.137,.191),vec3(.002,.004,.025),smoothstep(-.3,.79,p.y));
    c+=stars(p,1.)*.57;
    float fold=uStory.y,arc=uStory.z;
    for(int j=0;j<4;j++){
      float i=float(j);
      float x=p.x+.09*cos(i+t*.51)+i*.41-.48*fold+.59*arc;
      float y=.24+.13*i+(.13+.077*uControls.x)*sin(1.61*x+t*.52+i*.76+.69*uStory.x)
             +.071*sin(x*4.+t-.71*i)+.034*sin(x*6.3+1.5*i+t*.44)+.22*uCrest*cos(2.*x+i)-.17*arc;
      y+=.151*uGroove.x*sin(x*1.72+i*.63)+.088*uGroove.y*cos(x*2.47-.72*i);
      float v=p.y-y;
      float f=x-v*.22+uGroove.z*(.031+.05*v)*sin(x*3.4+i);
      float filament=value2(vec2(46.*f+t,12.*i+.34*t));
      float fine=value2(vec2(148.*f-t+uMotion.z,8.+i));
      float drift=.5+.47*sin(2.2*x-i+t*.17);
      float sheet=(.14+.56*filament+.3*fine)*exp(-max(.0,v)*(4.3+5.31*filament))*
        smoothstep(-.042,.026,v)*(.3+.7*drift);
      vec3 jade=mix(vec3(.072,.557,.436),vec3(.175,.329,.724),smoothstep(.0,.44,v));
      jade=mix(jade,vec3(.41,.12,.66),smoothstep(.162,.51,v+.178*arc+.11*sin(i*3.)));
      float fan=fall((x-.92+fold*1.36+uGroove.y*.31-.57*arc)*1.21);
      float comb=value2(vec2(58.*f+uMotion.z*.23,i+9.));
      float curtain=fan*smoothstep(-.022,.046,v)*exp(-max(v,0.)*(4.2+5.*comb));
      c+=mix(jade,vec3(.36,.21,.53),smoothstep(.06,.36,v))*
        curtain*comb*(.06+.65*uCrest+.22*uStory.w);
      c+=jade*(sheet*.519+.083*fall(v*6.)*drift)*(.65+.34*uMusic.z+.28*fold);
      float fringe=fall((v-.032)*31.)*sq(comb)*(.24+.47*fan+.29*arc);
      c+=vec3(.112,.396,.204)*fringe*(.37+.59*uCrest)*drift;
      // The rising curtain unfurls a folded violet hem with slender green
      // striae below it. The reflected fjord uses these same coordinates.
      float foldLight=smoothstep(.07,.87,uCrest+.18*uStory.w-.039*i);
      float strand=v-.084-.113*filament-.032*fine+.023*uGroove.z;
      float loom=fan*foldLight*drift;
      c+=vec3(.188,.084,.354)*loom*fall((strand-.078)*5.6)*(.21+comb);
      c+=vec3(.112,.53,.299)*loom*fall((v-.015+.023*fine)*46.)*(.23+sq(filament));
    }
    for(int i=0;i<3;i++){
      float k=float(i);
      vec2 x=vec2(p.x+.047*k*uFrame.x,7.+7.12*k);
      float y=-.13+.42*fractal(x*2.)+.18*abs(x.x)-.157*k-.28*fall((x.x+.48)*1.57);
      float g=p.y-y;
      if(g<.0){
        float edge=fractal(vec2(x.x*12.+g*3.,g*3.46+14.*k));
        vec3 rock=mix(vec3(.004,.012,.024),vec3(.128,.24,.285),.57*smoothstep(.4,.76,edge+g+.064));
        vec3 shadow=rock*(1.-.254*k)+vec3(.009,.033,.048)*(1.-.5*k);
        shadow+=vec3(.029,.097,.088)*fall(g*49.)*sat(edge*1.6)*(.38+.52*fold);
        c=mix(c,shadow,smoothstep(.0,2.1/uResolution.y,-g));
      }
    }
    float bank=-.172+.04*cos(p.x*3.12+.4)+.06*fractal(vec2(4.*p.x,5.));
    float tree=max(fir(p-vec2(0,bank-.027),.058,8.),fir(p-vec2(.34,bank-.063),.073,9.))*(.46+.54*smoothstep(.22,1.2,abs(p.x+.6)));
    if(p.y<bank||tree>.01)c=mix(c,vec3(.0025,.009,.014),max(tree,step(p.y,bank)));
    float snow=-.198+.056*cos(p.x*3.+1.76)+.012*value2(vec2(p.x*29.,2.));
    if(p.y<snow)c=mix(vec3(.009,.023,.047),vec3(.067,.114,.141),smoothstep(-.28,snow,p.y));
    c=cabin(p,c);
    // Broken highlights travel sideways over the snow outside the cabin.
    float skirt=smoothstep(.0,.031,snow-p.y)*fall((p.y+.229)*23.);
    c+=skirt*vec3(.039,.139,.151)*uCrest*fall((p.x-.83+.62*fold)*1.03);
    // Chimney smoke curls to leeward, leaving the ridge and stars still.
    float up=(p.y+.07)*3.46;
    if(up>0.&&up<1.){
      float trail=p.x+.575+up*(.14+.085*uGroove.y)+.049*sin(7.*up-t*2.)*up;
      float wake=fall(trail/(.009+.075*up))*(1.-up)*smoothstep(0.,.21,up);
      c+=vec3(.117,.142,.163)*wake*(.26+.45*value2(vec2(32.*p.x,up*6.-t*1.8)));
    }
    return c;
  }
`;
window.SceneFields.add("aurora","flow",["amp"],north+`
  float flurry(vec2 p,float cells,float speed){
    vec2 q=p+vec2(-.024,.072)*uTime*speed;
    q.x-=.067*uStory.x*speed;
    q.x+=.047*sin(2.8*q.y+uTime*.36+speed)+.032*uGroove.y*speed;
    q*=cells;
    vec2 id=floor(q);
    float s=seed2(id);
    vec2 x=fract(q)-.5+.26*vec2(cos(s*91.+uTime*.53),sin(s*137.+.19*uTime));
    float rad=max(.76*cells/uResolution.y,.017+s*.012);
    return fall(length(x*vec2(1.,.86))/rad)*smoothstep(.74,.98,s);
  }
  vec3 shade(vec2 uv){
    vec2 p=uv+uFrame.xy*.037;
    float h=-.269,depth=h-p.y;
    float sweep=smoothstep(.03,.87,uCrest+.21*uStory.w);
    float lane=fall((p.x+.65-.33*p.y+.31*uStory.x)*1.31);
    float motes=flurry(p,11.,.67)*(.048+.34*sweep);
    if(uQuality>.5)motes+=flurry(p+.67,5.9,1.47)*(.088+.31*sweep);
    vec3 dust=motes*mix(vec3(.57,.88,1.),vec3(1.,.66,.31),lane*fall((p.y+.17)*5.))
             *(.38+.62*lane+.21*uGroove.z);
    if(depth<.0)return fjord(p)+dust;
    float wave=fractal(vec2(p.x*9.+uMotion.x,p.y*178.+uTime*.43+1.7*uGroove.z))-.5;
    vec2 r=vec2(p.x,-p.y+2.*h)+vec2(.067,.065)*wave*(.52+depth*3.)+.1*pressure(.54);
    vec3 c=fjord(r)*(.29+.19*wave)+vec3(.004,.013,.026);
    c+=vec3(.57,.163,.033)*fall((p.x+.65)*9.)*smoothstep(.15,.37,wave)*fall(depth*2.72);
    float ledge=-.97+.22*sin(uv.x*1.82-1.)+.17*fractal(vec2(p.x*3.,22.*p.y));
    if(p.y<ledge)c=vec3(.019,.047,.073)*(.68+.47*wave);
    float bough=fir(p-vec2(.16,-1.16),.235,24.);
    return mix(c,vec3(.001,.004,.008),bough*smoothstep(1.,1.26,abs(p.x)))+dust;
  }
`);

window.SceneFields.add("lunar",null,["tide","cloud","moon"],`
  vec3 moonlit(vec2 p,vec2 m,float blur){
    vec2 q=p-m;
    float r=length(q);
    float spread=fall(r*1.77);
    vec3 ink=mix(vec3(.163,.086,.082),vec3(.005,.014,.048),smoothstep(-.3,.8,p.y));
    vec3 moon=vec3(.984,.678,.398);
    if(blur<.002)ink+=stars(p+.13,.57)*.52;
    ink+=moon*(.139*spread+.071*fall(r*3.14));
    float size=.184+.019*uControls.z;
    if(r<size+blur){
      // Continuous spherical limb with a warmer near edge and cool maria.
      vec2 local=q/max(.001,size);
      float height=sqrt(max(0.,1.-dot(local,local)));
      float grain=fractal(q*14.+vec2(height*.31,0.))*.5+fractal(q*4.7)*.5;
      float rough=fractal(q*41.+height*.37);
      vec3 basalt=mix(moon,vec3(.726,.632,.606),.43*smoothstep(.41,.67,grain));
      vec3 disc=basalt*(1.54-.84*smoothstep(.32,.67,grain)-.26*rough);
      disc*=.72+.28*height-.094*local.x+.037*local.y;
      disc+=vec3(.16,.128,.081)*fall((r-size+.005)*147.);
      ink=mix(ink,disc*uControls.z,smoothstep(-blur,.006+blur,size-r));
    }
    vec2 cx=vec2(p.x*1.4+.056*uMotion.y+.021*uTime+.97*uStory.y+.71*uStory.z,p.y*14.6);
    cx.x+=.19*uGroove.y+.08*uGroove.x*cos(cx.y*.37);
    for(int i=0;i<uWaveCount;i++){
      if(uWaves[i].w<=0.)continue;
      vec2 offset=touchDelta(i)*vec2(3.8,8.4);
      float age=uWaves[i].z;
      float breeze=fall(length(offset))*uWaves[i].w*(1.-exp(-age*7.))*exp(-age*1.2);
      cx+=breeze*vec2(-1.82,.62*sin(2.42*offset.x));
    }
    float cloud=smoothstep(.47,.91,fractal(cx+fractal(cx*.48)*.83));
    float rimCloud=cloud*(1.-cloud);
    ink=mix(ink,vec3(.061,.054,.083)+moon*.24*fall(r*2.61),sat(cloud*uControls.y)*.75);
    ink+=moon*rimCloud*.42*fall((r-size)*4.5)*sat(uControls.y)*(.47+.51*uCrest);
    for(int i=0;i<uRidgeCount;i++){
      float j=float(i);
      float x=p.x+.018*j*uFrame.x;
      float y=-.14-.072*j+(.56-.061*j)*fractal(vec2(x*2.38,j*12.53+1.5));
      y-=.22*fall((x-.45)*1.65);
      y+=.42*smoothstep(.67,1.84,abs(x))+.015*value2(vec2(112.*x,j));
      float d=y-p.y;
      float aa=1.41/uResolution.y+blur;
      if(d>-aa){
        // Each outcrop occludes only its own slice of the valley mist.
        // The light follows the elevation of the vapour across the valley.
        float slope=fractal(vec2(x*11.1+3.4*p.y,j*7.3+p.y*3.6));
        float fog=fall((p.y+.182+.043*j+.053*slope+.039*uStory.w)*7.1);
        float rim=fall(d*81.)*fall(r*1.71);
        vec3 ridge=mix(vec3(.070,.041,.070),vec3(.003,.006,.017),j*.32);
        ridge+=vec3(.135,.063,.039)*fall(r*2.21)*(.87-.246*j);
        ridge+=vec3(.016,.012,.019)*slope*(1.-j*.18);
        float bankMist=value2(vec2(3.72*x+.49*j+.037*uMotion.y-.48*uStory.y,27.*p.y));
        float lift=fall((p.y+.138+.061*j+.076*bankMist-.098*uCrest+.073*uStory.z)*14.);
        ridge+=vec3(.057,.035,.041)*fog*(1.-j*.216);
        ridge+=vec3(.083,.054,.053)*lift*sq(bankMist)*(.95-.26*j)*(.42+.77*spread);
        ridge+=moon*rim*.068/(1.+169.*blur);
        ink=mix(ink,ridge,smoothstep(-aa,aa,d));
      }
    }
    return ink;
  }
  vec3 shade(vec2 uv){
    vec2 p=uv+.048*uFrame.xy;
    vec2 m=vec2((.68-.42*uStory.y-.56*uStory.z)*min(1.,uResolution.x/uResolution.y*.76),.29+.13*uCrest+.07*uStory.w);
    // The distant bank recedes towards the middle of the valley.
    float bank=-.258-.044*smoothstep(.36,1.82,abs(p.x-.29))-.012*value2(vec2(p.x*6.8,91.));
    float y=bank-p.y;
    // Mirror the sample coordinate first so the sky and its reflection
    // share one copy of the terrain, moon and mist shader.
    float dock=p.x+.559;
    float swell=0.,depth=0.,lane=0.,touch=0.,rip=0.,shadow=0.;
    vec2 sampleAt=p;
    if(y>=0.){
      // The longer, oblique swell carries the bass. Short transverse
      // capillaries break up its reflection without moving the shoreline.
      swell=sin(17.*y-1.14*uMotion.x-2.73*p.x+.93*uGroove.x);
      depth=smoothstep(0.,.51,y);
      float lateral=(p.x-m.x)*(.86+.22*depth);
      lane=lateral+.137*y*swell*(.37+uMusic.x)+.14*y*uGroove.x*cos(13.*y+p.x);
      float eddy=value2(p*vec2(4.,18.)+uMotion.x*.31)-.5;
      for(int i=0;i<uWaveCount;i++){
        if(uWaves[i].w<=0.)continue;
        float age=uWaves[i].z;
        vec2 delta=touchDelta(i)*vec2(1.,1.83);
        float front=(length(delta)-.38*age+.013*eddy)/(.029+.031*age);
        touch+=fall(front)*sin(5.4*front)*uWaves[i].w*(1.-exp(-age*18.))*exp(-age*1.36);
      }
      touch*=smoothstep(.0,.113,y);
      vec2 h=vec2(p.x*5.36,log(1.+1.38*max(.0,-p.y-.248))*90.-uTime*.79-uMotion.x);
      h.y+=1.6*uGroove.z*cos(5.*y+p.x)+1.87*swell+.84*sin(3.7*p.x+uMotion.y*.47)+1.48*touch;
      rip=value2(h+value2(h*.31)*.73)-.5;
      rip+=(value2(h*vec2(2.1,1.84)+7.28)-.5)*.38;
      shadow=value2(h*.41+.49)-.5;
      float tilt=.31*rip+.17*shadow+.37*touch;
      vec2 shift=vec2(.33*tilt+.023*swell,tilt+.061*swell);
      sampleAt=vec2(p.x,y+bank)+shift*(.29+.91*depth)*uControls.x;
    }
    vec3 c=moonlit(sampleAt,m,y<0.?0.:.014+.106*depth);
    if(y<0.){
      float lights=fall((dock+.083)*162.)+.61*fall((dock-.056)*229.)+.85*fall((dock+.062)*197.);
      float halo=fall((dock+.074)*22.)+.48*fall((dock-.058)*34.);
      c+=vec3(1.,.48,.157)*(lights*fall((y+.013)*292.)+.044*halo*fall((y+.013)*34.));
    }else{
      c=c*vec3(.17,.229,.331)*(.96-.48*depth)+vec3(.003,.008,.022);
      float pathWidth=.077+.251*y+.135*uCrest*(.49+y)+.045*uStory.w;
      float streak=(lane+.17*y*rip+.048*touch)/pathWidth;
      float beads=smoothstep(.053,.44,rip+.19*shadow+.39*touch);
      float flakes=smoothstep(.21,.44,rip+.106*shadow)*fall((streak+.19*swell)*2.31);
      float blaze=fall(streak)*(.079+beads*(.72+.23*uMusic.z));
      blaze+=flakes*(.43+.37*uCrest)*(.49+depth);
      float fringe=fall(streak*.48)*(.134+.126*depth)*smoothstep(-.12,.57,rip+.31*swell);
      c+=vec3(1.,.56,.261)*(blaze+fringe)*(.47+.62*uControls.z)*smoothstep(-.009,.103,y);
      c+=vec3(.154,.152,.216)*max(.0,touch)*(.14+.96*beads);
      c+=vec3(.039,.021,.032)*fall(y*42.)*(.66+.72*shadow);
      // A few cabin windows and the interrupted tails of their reflections.
      float tails=fall((dock+.078+.025*rip)*37.)+.42*fall((dock-.058+.022*shadow)*51.);
      c+=vec3(1.,.53,.24)*.091*tails*fall(y*12.)*(.54+.82*rip);
      float cove=abs(p.x+.085);
      float beach=.98-.397*cove+.058*sin(5.*p.x+.87+uStory.y*1.6)+.092*uCrest-.083*uStory.z;
      float s=y-beach+.033*shadow-.082*uGroove.x*sin(p.x*2.4+.45);
      float stones=fractal(vec2(13.*p.x,43.*p.y));
      c=mix(c,vec3(.004,.006,.013)*(.73+stones*.62),smoothstep(-.01,.012,s+.07*(stones-.5)));
      c+=vec3(.128,.095,.081)*fall(s*85.)*(.26+.68*fall(streak*.76))*(.68+shadow);
    }
    // A single sail clears the lee of the left headland. The traveller's
    // hull stays anchored to the waterline as the sail takes the wind.
    float rising=smoothstep(.05,.90,uCrest+.23*uStory.w);
    float sailX=-.63+.36*sin(uTime*.046)+.064*uStory.y;
    vec2 s=vec2(p.x-sailX,.133-y+.004*sin(uTime*.77));
    if(abs(s.x)<.39&&abs(s.y)<.24){
      float wind=.44+.51*rising+.083*uGroove.y;
      float ripple=value2(p*vec2(29.,288.)-uTime*.56);
      vec2 hull=vec2(s.x,s.y);
      if(hull.y<0.)hull=vec2(s.x+.04*(ripple-.5),-s.y*1.11+.023*(ripple-.59));
      float h=hull.y;
      float yard=hull.x+.038*h;
      float pocket=sat((h-.037)/.158);
      float cloth=min(h-.035-.097*yard,.195-h);
      float edge=.099*wind*pow(1.-pocket,.78);
      float fullness=.012*sin(PI*pocket);
      float sheet=smoothstep(.0,.004,min(cloth,min(yard-.006+fullness,edge-yard+fullness)));
      float aft=min(h-.039+.11*yard,.166-h);
      float jib=smoothstep(.0,.003,min(aft,min(-yard-.009,yard+.057*wind*(1.-pocket))));
      float mast=fall(yard*395.)*smoothstep(.008,.024,h)*(1.-smoothstep(.195,.213,h));
      float wood=smoothstep(.0,.006,h)*smoothstep(.001,.007,.019+.264*sq(hull.x)-h)
                *smoothstep(.0,.009,.108-abs(hull.x)+.75*h);
      float flutter=.41*fall((yard-.87*edge)*86.)+.087*cos((h-.12*yard)*146.)
             -.19*fall((yard-.019)*86.);
      vec3 litCloth=vec3(.41,.252,.169)*(.43+.68*rising+flutter);
      float dim=s.y<.0?.45*ripple:.96;
      float lamp=fall(length((hull-vec2(-.049,.028))*vec2(82.,136.)));
      float wash=fall((s.y+.008+.036*abs(s.x)+.013*(ripple-.41))*162.);
      vec3 boat=mix(mix(c,litCloth*vec3(.51,.48,.55),jib),litCloth,sheet);
      float trim=fall((h-.017-.264*sq(hull.x))*349.)*fall(hull.x*10.);
      boat=mix(boat,vec3(.003,.004,.009),max(wood,mast));
      boat+=vec3(.41,.191,.071)*trim;
      boat+=vec3(1.,.56,.163)*(lamp+.091*fall(length(hull-vec2(-.049,.028))*27.));
      c=mix(c,boat,dim*(.13+.87*rising));
      c+=vec3(.38,.287,.222)*wash*fall((s.x+.117)*8.)*rising*ripple;
    }
    // Wind lifts the first fireflies from the banks. Coordinates in the
    // moving field are continuous, including through a cell boundary.
    if(p.y<-.095&&abs(p.x)>.47){
      vec2 q=(p-vec2(.026,.021)*uTime)*vec2(7.2,8.7);
      vec2 cell=floor(q);float seed=seed2(cell+3.);
      vec2 r=fract(q)-.5+.25*vec2(sin(seed*41.+uTime*.74),cos(seed*29.+uTime*.51));
      float gleam=fall(length(r)*35.)+.089*fall(length(r)*7.83);
      float shore=fall((p.y+.78-.198*abs(p.x)-.17*rising)*6.)*smoothstep(.51,1.2,abs(p.x))*(1.-smoothstep(-.21,-.096,p.y));
      c+=vec3(1.,.61,.19)*gleam*shore*smoothstep(.53,.91,seed)*(.071+.67*rising);
    }
    // Backlit reeds at two depths frame the moon without a second skyline.
    if((p.x<-.44||p.x>.78)&&p.y<-.08){
      float left=p.x<0.?1.:-1.;
      for(int j=0;j<uReedCount;j++){
        float f=float(j),rand=seed2(vec2(f,left));
        float x=-1.54+rand*.46-(left<0.?.33:0.);
        float h=.24+.52*seed2(vec2(f,3.+left));
        float height=(p.y+1.)/h;
        float wind=.078*sin(uTime*.32+.6*uMotion.y+f*.63)-.134*uStory.x+.114*uGroove.y+.048*uGroove.z*rand;
        float pos=left*p.x-x-(.054+.232*rand)*height-wind*height*height;
        float tip=height-1.;
        float blade=1.-smoothstep(.0,.0045,abs(pos));
        float amount=length(vec2(pos,tip*.131))+.007*value2(p*217.);
        float tassel=1.-smoothstep(.011,.022,amount);
        // Each leaf starts on the curved stem and narrows towards its tip.
        float shoot=sat((tip+.68)*2.36),sprig=sat((tip+.82)*2.81);
        float leaf=fall((pos-.173*shoot*(1.24-.24*shoot))*111.)*sin(PI*shoot);
        leaf+=.87*fall((pos+.129*sprig)*137.)*sin(PI*sprig);
        vec3 reed=vec3(.004,.003,.008)+vec3(.096,.057,.029)*fall((amount-.015)*197.)*sat(.31+pos*42.)*rand;
        c=mix(c,reed,sat(max(blade*(1.-step(0.,tip)),max(tassel,leaf)))*.93);
      }
    }
    return c;
  }
`);
})();

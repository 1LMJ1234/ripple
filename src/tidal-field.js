/* Tide station. Analytic pier intersections keep railing contacts and
   wood grain locked to the same perspective at every platform size. */
'use strict';
window.SceneFields.add('tidal','pace',['wave','reflection','platform','mist'],`
  const float horizon=.107;
  const vec3 lamp=vec3(1.,.432,.12);
  const vec3 steel=vec3(.26,.42,.56);
  const vec3 paint=vec3(.43,.57,.64);
  const vec3 slate=vec3(.008,.019,.031);
  const vec3 rust=vec3(.38,.086,.021);
  const vec2 sun=vec2(-.419,.187);
  float weather(vec2 uv){
    float t=uTime*.018+uMotion.y*.013;
    float front=fractal(uv*vec2(1.8,7.8)+vec2(t+.36*uMusic.w*uv.y,6.));
    float wisp=fractal(uv*vec2(4.,23.)+vec2(-t+.86*uMusic.z*(front-.5),1.34*front));
    return smoothstep(.28,.82,.66*front+.41*wisp-.043);
  }
  vec3 skyline(vec2 uv,float ripple){
    float h=uv.y-horizon;
    // Storm fronts converge above the headland, leaving a break
    // around the sun. The wave train below turns into whitecaps.
    float squall=smoothstep(.07,.53,h+.149*sin(3.6*uv.x)-.24*uStory.z);
    float returnBank=.46*uStory.y-.83*uStory.z;
    // Wind shears the falling rain beneath the cloud, never the headland.
    float wind=.167*uGroove.y+.073*uGroove.z;
    float cloud=weather(uv+vec2(.17,-.081)*uCrest*squall+
      vec2(.16*uStory.x-.41*uStory.z,.063*uStory.y)*squall);
    cloud=mix(cloud,smoothstep(.19,.84,cloud+.43*squall),uCrest);
    float sunDist=length(uv-sun);
    vec3 sky=mix(vec3(.279,.162,.157),vec3(.003,.009,.034),smoothstep(-.09,.59,h));
    vec3 sunset=vec3(1.,.473,.23);
    sky+=sunset*(.118*fall(h*7.)+.19*fall(sunDist*2.7));
    vec3 storm=mix(vec3(.029,.039,.073),vec3(.006,.016,.037),smoothstep(.031,.61,h));
    storm+=sunset*.30*fall(sunDist*1.87)*(1.-cloud);
    sky=mix(sky,storm,.82*cloud);
    float gap=fall((uv.x-sun.x-.26*h)*2.56)*fall((h-.16)*5.);
    sky+=sunset*uCrest*gap*(.34+.19*cloud);
    sky*=1.-.26*cloud*uCrest*squall;
    sky+=sunset*(3.*(1.-smoothstep(.040,.047,sunDist))+.5*fall(sunDist*7.))*(1.-cloud*.86);
    // The leading edge of the storm travels inland. Slanted, overlapping
    // rain shafts obscure the cape before a second bank reaches the pier.
    float bankDetail=fractal(uv*vec2(2.12,6.84)+vec2(.031*uTime+returnBank,2.61));
    float scarf=fractal(uv*vec2(9.83,29.6)+vec2(.071*uTime+bankDetail+returnBank,bankDetail*1.47));
    float layer=h-.113-.092*uv.x-.196*bankDetail-.064*scarf+.12*uCrest;
    float deckCloud=smoothstep(-.027,.042,layer);
    vec3 underside=vec3(.009,.021,.047)*(.33+.89*bankDetail+.73*scarf);
    underside+=vec3(.051,.113,.19)*sq(bankDetail)*sq(scarf);
    sky=mix(sky,underside,deckCloud*.91);
    sky+=sunset*fall(layer*29.)*.19*fall(sunDist*2.17)*sq(scarf);
    float slant=uv.x-.57*uv.y+.29*uStory.z*uv.y+.032*uTime+returnBank+wind*h;
    float curtain=value2(vec2(slant*7.3,h*.42));
    float streak=value2(vec2(slant*259.,h*8.7+.21*uTime));
    float rain=fall((slant-.032*uTime+.93)*1.57)*sq(curtain)*(1.-smoothstep(-.13,.16,layer));
    sky=mix(sky,vec3(.024,.041,.092),rain*(.63+.34*streak));
    sky+=vec3(.123,.157,.229)*streak*rain*.38;
    // Sunlight escapes through the ragged cloud base onto the squall.
    // Shafts shear with the middle register and stop behind the headland.
    float slot=uv.x-sun.x+.68*h-.29*uStory.y+.47*uStory.z+.073*wind;
    float lift=.29*uStory.x+.68*uCrest+.31*uStory.w;
    float sunVeil=fall(slot*3.85)*(.41+.59*curtain)+.37*fall((slot-.07)*20.);
    sky+=sunset*lift*sunVeil*(.19+.12*scarf)*fall(h*5.3)*(1.-deckCloud);
    if(h>.42)return sky;
    float x=uv.x;
    float ridge=(fractal(vec2(x*3.8+2.,31.))+.05)*.27*sat(abs(x+.21)*.85-.06);
    float point=(fractal(vec2(x*6.2+3.,71.))+.16)*.154*fall((x+.741)*3.11);
    float low=fractal(vec2(x*12.9,31.4));
    float coast=point+low*.027;
    ridge+=.193*smoothstep(.31,1.54,abs(x+.49))*fractal(vec2(x*7.14,1.12))+.023*value2(vec2(x*34.,4.));
    sky=mix(sky,vec3(.074,.112,.16),.84*(1.-smoothstep(.0,.005,h-ridge)));
    sky=mix(sky,vec3(.031,.069,.099)*(.56+.82*low),1.-smoothstep(.0,.003,h-coast));
    // Lighthouse on the outer headland. Lantern, taper and roof share an axis.
    vec2 b=uv-vec2(-.79,horizon+.208);
    float w=.014-b.y*.043;
    if(abs(b.x)<w&&b.y<0.&&b.y>-.146&&h>coast-.018){
      sky=mix(vec3(.095,.116,.134),vec3(.31,.304,.25),smoothstep(.0,w,b.x));
      if(abs(b.y+.053)<.016)sky*=vec3(.68,.19,.14);
    }
    if(abs(b.x)<.014&&abs(b.y+.097)<.007&&b.x<.004&&b.x>-.003)sky=slate;
    float rock=.081+.004*low-.41*abs(b.x)+.015*value2(vec2(104.*b.x,1.));
    if(h<rock&&abs(b.x)<.149){
      sky=mix(sky,vec3(.027,.048,.066)*(.42+low),1.-smoothstep(.0,.009,h-rock));
      if(abs(b.x)<.031&&h>.075)sky=vec3(.058,.072,.079);
    }
    float head=max(abs(b.x)-.025,abs(b.y+.004)-.005);
    float cap=max(abs(b.x)+.84*(b.y-.017)-.021,.017-b.y);
    if(min(head,cap)<.001)sky=slate;
    if(abs(b.x)<.012&&b.y>.0&&b.y<.019)sky=lamp*1.36;
    vec2 l=b-vec2(0.,.009);
    float sweep=.041+.079*sin(uMotion.y*.43+.57*uMusic.y);
    float ray=fall((l.y-l.x*sweep)/(.004+.067*abs(l.x)))*fall(l.x*2.3)*smoothstep(0.,.081,l.x);
    float lens=.94+ripple;
    sky+=lamp*(.28*ray+2.6*fall(length(l)*81.)+.176*fall(length(l)*22.))*lens;
    sky+=vec3(.38,.169,.064)*fall((uv.y-horizon-.035)*36.)*fall((uv.x+.37)*4.1);
    float lowFog=(.18+.23*value2(uv*vec2(3.6,67.)+vec2(uTime*.018,1.)))*uControls.w;
    sky=mix(sky,vec3(.178,.264,.326),sat(lowFog*fall(h*14.)));
    return sky;
  }
  vec3 waves(vec2 uv,float ripple){
    float d=horizon-uv.y;
    float t=uTime*.32+uMotion.x*.24;
    vec2 q=vec2(uv.x*1.72,1.)/(.041+d);
    float depth=smoothstep(.027,.93,d);
    float energy=uControls.x*1.04;
    q.x+=.36*uMusic.x*sin(q.y*1.83+t*.5);
    q=rot(.245*uCrest-.39*uStory.z)*q;
    q.y+=uCrest*.077*sin(q.x*4.+t);
    // The approaching front has a sheltered patch behind the pier.
    // Displace the low-frequency wave field, not the fine grains of spray.
    float swellLine=.079*uGroove.x*depth*fall((uv.x+.29)*1.41);
    q.y+=swellLine*cos(1.9*q.x+t);
    float a=fractal(q*vec2(1.35,5.7)+vec2(t*.66,-t*.9));
    float b=fractal(q*vec2(4.3,19.4)+vec2(3.6*a-t*.49,t*1.64));
    // At the horizon one pixel covers many crests. Fade their variance
    // continuously before they turn into single-pixel white noise.
    float resolve=(d+.041)*(d+.041)*uResolution.y;
    a=mix(.49,a,smoothstep(7.,51.,resolve));
    b=mix(.49,b,smoothstep(28.,154.,resolve));
    float ripples=value2(uv*vec2(17.,135.)+vec2(t*1.13,t*.86+b*.4));
    float c=value2(uv*vec2(54.,325.)+vec2(.76*t,1.49*t+ripples*(.82+1.13*uMusic.z)));
    float swell=sin(q.y*5.1+4.3*a+t+.73*q.x)*.139;
    float crest=energy*(.58*(a-.5)+.38*(b-.5)+.17*(c-.5)+.29*(ripples-.5)+swell*.38)+ripple*.39;
    crest+=uCrest*.13*sin(q.y*8.2+t*1.68+2.1*a);
    float shine=sat(.37+1.26*crest);
    float surf=pow(shine,5.)*smoothstep(.15,.55,c);
    float chop=fall((crest-.362)*14.)*.52+surf;
    vec3 sea=mix(vec3(.06,.112,.178),vec3(.003,.019,.031),sqrt(depth));
    sea*=.42+1.23*shine;
    float shift=(b-.5)*.12*d+.089*uGroove.y*depth*sin(7.7*d+t);
    float path=fall((uv.x-sun.x+shift)/(.055+.34*d));
    vec3 sunCol=vec3(1.,.69,.44);
    sea+=sunCol*path*(chop*1.49+.061+shine*.23)*uControls.y;
    sea+=vec3(.057,.084,.134)*fall(d*16.)*.47;
    sea+=vec3(.36,.61,.73)*(.067*shine+.21*surf+.035*chop)*uControls.y;
    sea+=lamp*fall((uv.x+.79+shift)/(.023+.086*d))*.67*surf;
    float edge=fall((ripples-.775+c*.08)*27.)*smoothstep(.331,.72,b);
    sea+=vec3(.14,.26,.36)*edge*(.17+.72*shine);
    float foam=smoothstep(.2,.43,crest+.11*b)*(.17+.7*edge+.37*c);
    sea+=uCrest*vec3(.56,.79,.85)*foam*smoothstep(.04,.35,d);
    // Following sea: the breaker's ridge moves through the deck first,
    // before the foam fan reaches the piles and splits into streaks.
    float roll=d-.14-.58*uStory.w+.117*uv.x*(1.-2.*uStory.z)+.083*(a-.31);
    roll-=.133*uGroove.x*fall((uv.x+.42)*1.3);
    float lip=fall(roll*21.)*smoothstep(.24,.77,c+.14*b);
    sea+=vec3(.54,.74,.78)*(.32*lip+.09*fall(roll*8.)*edge)*uStory.y;
    float curl=fall((roll+.042+.057*crest)*17.)*smoothstep(.09,.21,d);
    float lace=smoothstep(.39,.82,.49*c+.37*a+.31*ripples+.11*uGroove.z);
    sea+=vec3(.28,.53,.59)*curl*lace*(.64*uCrest+.41*uStory.w);
    sea+=vec3(.53,.69,.72)*ripple*lace*(.16+.37*depth);
    sea+=uKeyColor*fall(d*44.)*.094*uControls.w;
    sea+=vec3(.26,.57,.76)*ripple*(.064+.58*surf);
    // Deep basalt shelf breaks the combers close to the observer. The
    // sunward wet strata have narrow grazing reflections above the waterline.
    float rockFace=fractal(uv*vec2(8.2,11.3)+.41*value2(uv*vec2(34.,32.)));
    float ledge=d-.78-.35*uv.x+.19*(rockFace-.48)+.058*uGroove.x;
    float reef=smoothstep(.005,.019,ledge)*smoothstep(.54,.93,-uv.x+.18*rockFace);
    float wet=fall((ledge-.039)*12.7);
    vec3 basalt=mix(vec3(.002,.006,.012),vec3(.036,.067,.099),sq(rockFace));
    basalt+=sunCol*wet*.083*sq(rockFace);
    sea=mix(sea,basalt,reef);
    sea+=paint*fall((ledge+.042-.038*a)*19.)*smoothstep(.34,.96,-uv.x)*
      (.16+.81*c)*(.18+.68*uStory.w);
    return sea;
  }
  // All dimensions are in metres. Distances are compared in view space,
  // so the far rail, the cabin, the planks and the near rail occlude in turn.
  const vec2 deck=vec2(1.62,2.3);
  const float top=.86;
  const vec3 origin=vec3(-2.67,2.56,-6.61);
  float bevel(float a,float k){return pow(sat(1.-abs(a)),k);}
  // One lamp supplies the cabin, its spill on the wet planks and the
  // fragments of its reflection visible through the gaps in the pier.
  const float lampPower=1.46;
  float lampFall(vec3 p){return lampPower/(.56+sq(length((p-vec3(.2,2.24,-.28))*1.32)));}
  vec3 wood(vec2 pos){
    vec2 planks=vec2(pos.x/.195,pos.y/1.16);
    float id=seed2(vec2(floor(planks.x),7.));
    float seam=abs(fract(planks.x)-.5);
    float grain=fractal(vec2(pos.x*58.,pos.y*3.7)+8.71*id);
    vec3 col=vec3(.093,.128,.142)*(.66+.59*id+.44*grain);
    col*=1.-.71*smoothstep(.414,.499,seam);
    col*=1.-.28*smoothstep(.48,.5,abs(fract(planks.y+id)-.5));
    vec2 shadePos=pos+vec2(.32,-.2);
    float shadow=max(abs(shadePos.x-.56)-.79,abs(shadePos.y-.55)-.98);
    col*=.31+.69*smoothstep(-.31,.09,shadow);
    float puddle=value2(pos*vec2(7.,2.2));
    col=mix(col,col*.74+.085*paint,smoothstep(.27,.66,puddle));
    // On the exposed boards the water sheet travels in from the edge.
    // Only the wet grain carries the fractured reflection of the cabin.
    float sheet=uCrest*.64+uStory.w*.42+.11*uGroove.x-.47*(pos.y+.97);
    float wet=smoothstep(.32,.82,puddle+sheet-.24*grain);
    float streak=fall((pos.x-.32-.45*pos.y+.13*(grain-.5))*2.7);
    col*=1.-.31*wet;
    col+=lamp*streak*wet*(.08+.26*grain)*(.67+.33*puddle);
    col+=lamp*lampPower*.35*fall((pos.x-.25+grain*.11)*3.3)*smoothstep(-2.43,-.39,pos.y)*(.39+.82*grain);
    float railShadow=fall((pos.x+1.26)*39.)+.78*fall((pos.x+1.44)*43.);
    col*=1.-.43*railShadow;
    float edge=min(deck.x-abs(pos.x),deck.y-abs(pos.y));
    col+=vec3(.43,.28,.11)*fall((edge-.21)*32.);
    col+=paint*.26*fall(edge*22.);
    return col;
  }
  void deckHit(vec3 eye,vec3 ray,inout vec4 hit){
    float t=(top-eye.y)/ray.y;
    vec3 p=eye+t*ray;
    if(t>.0&&t<hit.w&&all(lessThan(abs(p.xz),deck)))hit=vec4(wood(p.xz),t);
  }
  void pierEdge(vec3 eye,vec3 ray,bool isLong,float side,inout vec4 hit){
    float depth=isLong?deck.x:deck.y;
    float width=isLong?deck.y:deck.x;
    float t=(side*depth-(isLong?eye.x:eye.z))/(isLong?ray.x:ray.z);
    if(t<=0.||t>hit.w)return;
    vec3 p=eye+t*ray;
    float x=isLong?p.z:p.x,y=p.y-top;
    if(abs(x)>width+.043||y>1.048||p.y<.0)return;
    float pitch=width/(isLong?3.:2.);
    float cell=(x+width)/pitch;
    float post=(fract(cell+.5)-.5)*pitch;
    float thickness=max(.024,1.55*t/uResolution.y);
    vec3 col;
    float light=isLong?.86:.44;
    if(y<-.193){
      float pole=abs(abs(x)-width+.19);
      float crossBar=abs((width-abs(x))*.81-.82-y);
      if(isLong&&side<0.&&x<0.)return;
      if(pole<.107){
        col=steel*(.039+.18*bevel(pole/.107-.23,2.));
        if(p.y>.36&&p.y<.416)col*=.2;
      }else if(crossBar<.066&&p.y>.117)col=slate*.84;
      else return;
    }else if(y<.0){
      col=steel*(.18+.18*step(-.064,y)+.62*fall((y+.023)*136.));
      col*=.61+.46*value2(vec2(x*55.,y*23.));
      if(abs(post)<.071&&y<-.052)col=slate*1.4;
      if(abs(y+.11)<.034&&abs(post)<.025)col=paint*.7;
    }else{
      float hand=abs(y-.995);
      float gap=abs(fract(cell)-.5);
      float cable=abs(y-.512+.076*(1.-4.*sq(gap)));
      float distance=min(abs(post)*.92,hand);
      if(distance<thickness){
        float highlight=bevel((post+.007)/thickness,2.);
        col=steel*(.14+.65*highlight+.91*bevel((y-1.006)/thickness,2.));
        if(y<.19||abs(y-.78)<.062)col=rust*(.56+.64*highlight);
      }else if(cable<thickness*.46)col=steel*.35;
      else return;
    }
    if(!isLong&&side<0.){
      float fender=abs(abs(x)-1.43);
      if(fender<.109&&abs(y+.19)<.42){
        col=slate*(.13+1.46*bevel(fender/.1-.21,1.4));
        if(y>.082&&y<.147)col=paint*.6;
      }
    }
    hit=vec4(col*light+lamp*.043*lampFall(p),t);
  }
  void roofLip(vec3 eye,vec3 ray,vec3 centre,vec3 dims,inout vec4 hit){
    vec3 front=(centre-sign(ray)*dims-eye)/ray;
    vec3 back=(centre+sign(ray)*dims-eye)/ray;
    float t=max(front.x,max(front.y,front.z));
    if(t<=0.||t>=hit.w||t>min(back.x,min(back.y,back.z)))return;
    vec3 p=eye+t*ray-centre;
    vec3 mat=steel*(front.x>=t?.156:.078);
    if(front.y>=t)mat=steel*(.135+.38*fall((fract(p.x*5.3)-.5)*7.));
    mat+=paint*.24*fall((p.y-.047)*109.);
    if(front.z>=t)mat+=lamp*fall((p.x+.34)*17.)*.79;
    hit=vec4(mat,t);
  }
  void cabin(vec3 eye,vec3 ray,inout vec4 hit){
    const vec3 centre=vec3(.59,1.58,.64);
    const vec3 size=vec3(.724,.72,.815);
    vec3 front=(centre-sign(ray)*size-eye)/ray;
    vec3 back=(centre+sign(ray)*size-eye)/ray;
    float t=max(front.x,max(front.y,front.z));
    float exitT=min(back.x,min(back.y,back.z));
    if(t<=exitT&&t<hit.w&&t>.0){
      vec3 p=eye+t*ray-centre;
      bool side=front.x>=t;
      float x=side?p.z:p.x;
      float y=p.y;
      float warm=lampFall(p+centre);
      vec3 mat=paint*(.265+.208*fall((fract(x*8.)-.52)*7.))*(side?.73:.38);
      mat+=lamp*warm*.099;
      if(abs(y+.39)<.121)mat=rust*(.43+.61*warm);
      if(abs(x)>(side?.761:.665)||y<-.568)mat=steel*.087;
      float seamNoise=value2(vec2(x*17.,y*78.));
      mat*=.54+.46*seamNoise;
      if(abs(y+.32)<.007||abs(y+.47)<.009)mat+=rust*.57;
      if(abs(x)<.556&&abs(y-.164)<.309){
        float edge=max(abs(x)-.493,abs(y-.164)-.255);
        float pane=abs(fract(x*3.+.5)-.5);
        mat=slate*.62;
        if(edge<.0&&pane<.459){
          float blinds=smoothstep(.17,.82,fract(y*11.+.47*uMusic.y));
          float inside=.86+.14*cos(floor(x*3.+.5));
          mat=lamp*lampPower*(.53+.36*blinds+.19*warm)*inside*(side?1.:.76);
          float latch=step(.021,abs(y-.185));
          mat*=.29+.71*latch;
          mat+=steel*fall((x-y*.5)*3.)*.18;
          mat+=lamp*fall((x+.18)*11.)*fall((y-.32)*16.);
          float cable=fall((y-.39+.063*cos(x*5.))*146.);
          mat*=1.-.76*cable;
        }
        if(abs(edge-.039)<.014)mat=paint*.78;
      }
      hit=vec4(mat,t);
    }
    roofLip(eye,ray,centre+vec3(0.,.726,0.),size*vec3(1.17,.095,1.18),hit);
  }
  void equipment(vec3 eye,vec3 ray,inout vec4 hit){
    float t=(1.42-eye.z)/ray.z;
    vec2 a=(eye+ray*t).xy-vec2(-.856,top);
    // Segmented cloth windsock attached just below the anemometer.
    // The stitched mouth stays on its swivel. The free end rises and
    // flicks before the sailcloth unrolls to its full length in the refrain.
    float reach=.704+.47*uStory.x+.14*uStory.w+.19*uGroove.y;
    float xFlag=(-a.x-.032)/reach;
    if(xFlag>=0.&&xFlag<1.&&t<hit.w){
      float seam=2.61-(.64-.55*uStory.x)*xFlag*xFlag;
      seam+=xFlag*(.065+.054*uStory.w)*sin(xFlag*5.6-uTime*2.82)-.27*uStory.z*xFlag;
      seam+=xFlag*(.35*uGroove.y+.183*uGroove.z*sin(5.*xFlag-uTime*2.82));
      float along=(a.y-seam)/(.132-.071*xFlag);
      if(abs(along)<1.){
        float stripe=step(.45,fract(2.84*xFlag));
        vec3 cloth=mix(vec3(.71,.129,.036),vec3(.82,.84,.79),stripe);
        float shading=.32+.39*sqrt(max(.0,1.-along*along))+.21*along;
        hit=vec4(cloth*shading,t);
      }
    }
    if(abs(a.x)<.57&&a.y>=0.&&a.y<3.77&&t<hit.w){
      float x=a.x,y=a.y;
      float rotor=cos(uTime*.83+uMotion.z*1.54);
      float width=max(.04,1.33*t/uResolution.y);
      float d=abs(x);
      float shoe=abs(d-.38+.24*y);
      float crossBeam=abs(y-3.127);
      float indicator=max(abs(y-3.51)-.032,d-.386*abs(rotor));
      float cup=length(vec2(d-.376*abs(rotor),y-3.55));
      if((d<width&&y<3.61)||(shoe<.034&&y<1.56)||(crossBeam<.032&&d<.39)||indicator<.0||cup<.078){
        vec3 mat=paint*(.13+.7*bevel((x+.013)/width,1.));
        if(y<1.56||cup<.078)mat=steel*.23;
        if(abs(y-2.91)<.153)mat=rust*.93;
        hit=vec4(mat,t);
      }
      if(abs(d-.351)<.054&&abs(y-3.224)<.091)
        hit=vec4(x<.0?lamp*2.1:paint*1.1,t);
    }
    // Lifebuoy hangs slightly forward of the top cable, in front of the deck.
    t=(-deck.y-.058-eye.z)/ray.z;
    vec2 g=(eye+ray*t).xy-vec2(-.821,1.47);
    float r=length(g),ring=abs(r-.283);
    float strap=abs(abs(g.x)-.184);
    if(t<hit.w&&strap<.026&&g.y>.252&&g.y<.424)hit=vec4(paint*.46,t);
    if(t<hit.w&&ring<.076){
      float radial=(r-.283)/.076;
      float n=sqrt(max(0.,1.-radial*radial));
      vec3 surface=min(abs(g.x),abs(g.y))<.057?paint:vec3(.89,.132,.024);
      float f=.21+.558*n+.366*radial*(g.y-g.x)/r;
      hit=vec4(surface*f+vec3(.148)*fall((radial+.34)*6.2),t);
    }
  }
  vec3 shade(vec2 uv){
    uv.x+=uFrame.z*.56;
    float rip=pressure(.282);
    vec2 skyPt=uv-vec2(.026,.011)*uFrame.xy;
    float below=horizon-skyPt.y;
    vec3 c=below<0.?skyline(skyPt,rip):waves(skyPt,rip);
    float zoom=uControls.z*min(1.,uResolution.x/uResolution.y*.77);
    float focal=1.72*zoom;
    uv.x-=.063;
    vec2 anchor=vec2(.715,-.276);
    vec2 point=uv-anchor*(1.-zoom);
    vec3 eye=origin+vec3(.18*uFrame.x,.12*uFrame.y,.044*sin(uTime*.39));
    vec3 ray=vec3((point-vec2(0.,horizon))/focal,1.);
    float rainBand=uv.x+(.48+.071*uGroove.z)*uv.y+.47*uTime+.074*uStory.x;
    float mist=value2(vec2(rainBand*234.,uv.y*14.+uTime*9.1));
    vec3 spray=vec3(.061,.114,.149)*pow(mist,12.)*(.26+.47*uCrest);
    if(ray.x<.016||ray.x>1.13||ray.y>.31||ray.y<-.82)return c+spray;
    if(abs(ray.y)<.0001)ray.y=.0001;
    vec4 hit=vec4(.0,.0,.0,100.);
    deckHit(eye,ray,hit);
    cabin(eye,ray,hit);
    for(int i=0;i<2;i++){
      float side=i==0?-1.:1.;
      pierEdge(eye,ray,true,side,hit);
      pierEdge(eye,ray,false,side,hit);
    }
    equipment(eye,ray,hit);
    if(hit.w<99.){
      vec3 pos=eye+hit.w*ray;
      c=mix(hit.rgb,vec3(.084,.123,.166),uControls.w*.043*sat((hit.w-4.)*.17));
      float contact=fall(pos.y*11.);
      c+=vec3(.133,.228,.31)*contact;
      if(pos.y<.47)c*=1.-.28*uStory.y*(1.-smoothstep(.17,.21,pos.y));
      float weatherSide=smoothstep(-.94,1.44,pos.x);
      c*=1.-.22*weatherSide;
      c+=vec3(.049,.091,.154)*fall((pos.y-.843)*21.)*sq(value2(uv*119.));
    }else if(ray.y<-.11){
      // Discontinuous reflections break up around the three visible piles.
      vec3 pos=eye-ray*eye.y/ray.y;
      float x=pos.x+.23*(value2(uv*vec2(24.,164.)+uTime*.28)-.5);
      float d=max(abs(x)-2.13,pos.z-2.29);
      float cover=1.-smoothstep(-.3,.59,d);
      c*=1.-.56*cover;
      float grain=value2(uv*vec2(41.,229.)-uMotion.z*.37);
      float shaft=fall((ray.x-.473+grain*.049-.026*uGroove.z*grain)*21.);
      c+=lamp*lampPower*pow(grain,4.)*.28*shaft*cover*uControls.y;
      float distance=length(vec2(abs(x)-1.44,abs(pos.z)-2.28));
      c+=paint*fall((distance-.23-.19*grain)*9.)*grain*.30;
      float side=mix(.15,1.,smoothstep(-1.1,1.1,(1.-2.*uStory.z)*x));
      float split=abs(abs(x)-1.44)-.12-(.22+.075*uGroove.x)*max(0.,-pos.z-2.29)-.13*grain;
      c+=paint*fall(split*6.1)*grain*uStory.w*side*smoothstep(.08,1.93,-pos.z);
    }
    // Ballistic spray in the plane of each forward pile. The camera,
    // lens and depth test are shared with the rail and platform above.
    float run=smoothstep(.045,.83,uCrest+.23*uStory.w);
    float atPile=(-2.36-eye.z)/ray.z;
    vec2 local=(eye+ray*atPile).xy;
    if(run>.005&&local.y>-.22&&local.y<1.84&&atPile<hit.w&&abs(abs(local.x)-1.45)<1.64){
      float side=sign(local.x);
      float dx=(abs(local.x)-1.45);
      float x=dx+.11*sin(1.81*uTime+.7*side);
      float curl=.09+.061*sin(.83*uTime+side)+.038*uGroove.x;
      float fan=local.y-curl-.31*run+.35*abs(x+.19)+.23*x;
      vec2 flow=local*vec2(22.,19.)-vec2(.84,3.11)*uTime;
      float fog=value2(flow);
      float grit=value2(vec2(flow.x+flow.y,flow.x-flow.y)*2.21+1.73*fog);
      float mist=fall((fan+.24*(fog-.54)+.083*(grit-.5))*4.76)*fall((x+.025)*1.69);
      c+=paint*mist*run*(.19+.34*fog+.83*sq(grit));
      if(abs(dx)<1.41&&local.y>curl-.084&&local.y<curl+run*(.89+.54*run)+.066){
        for(int j=0;j<26;j++){
          float k=float(j),s=seed2(vec2(k,side*2.51));
          float age=fract(.43*uTime+seed2(vec2(k,side)));
          float carry=(s-.53)*2.35;
          vec2 drop=vec2(.083+age*(carry+.14*uGroove.y),
            4.*age*(1.-age)*(.18+.54*run+.69*seed2(vec2(4.,k)))*run+curl);
          vec2 r=vec2(dx,local.y)-drop;
          float size=max(.0042+.010*s,1.49*atPile/(uResolution.y*focal));
          float speck=fall(length(r*vec2(1.,.78))/size);
          c+=mix(paint,vec3(.88,.72,.51),s)*speck*run*sin(age*PI)*(.38+.29*s);
        }
      }
    }
    vec2 glow=(vec2(.231,2.256)-eye.xy)/(-.304-eye.z);
    vec2 signal=(vec2(-1.207,top+3.21)-eye.xy)/(1.42-eye.z);
    float beacon=.63;
    c+=lamp*(.141*lampPower*fall(length(ray.xy-glow)*10.)+beacon*.39*fall(length(ray.xy-signal)*54.));
    return c+spray;
  }
`);

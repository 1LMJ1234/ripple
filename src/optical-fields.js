'use strict';
// Surface normals drive both lighting and material response.
(() => {
window.SceneFields.add("silk","flow",["amp"],`
  // Each swath has a free edge and a continuous undulating height underneath.
  // The weave follows the tangent of the same pleats as the glancing light.
  vec3 shade(vec2 uv){
    float t=uTime*.13+.107*uMotion.y;
    float opening=uStory.y,turn=uStory.z,crest=uCrest;
    mat2 bias=rot(-.34+.32*turn+.056*sin(t*.52));
    vec2 p=bias*(uv-.058*uFrame.xy);
    // A touch tugs a broader area along the bias of the cloth. Tension
    // relaxes first across the weave, then along the longer warp fibres.
    float touch=0.;
    for(int i=0;i<4;i++){
      if(uWaves[i].w<=0.)continue;
      float age=uWaves[i].z;
      vec2 d=bias*touchDelta(i);
      float tug=uWaves[i].w*(1.-exp(-age*13.))*exp(-age*1.66);
      touch+=tug*exp(-9.*sq(d.x+.42*d.y)-3.3*sq(d.y-.07*age));
    }
    touch=1.-exp(-touch*1.76);
    p-=vec2(.18,.196)*touch;
    // A narrow bias carries the travelling sheen around the fold, while the
    // weave keeps its own direction under a touch or a rising phrase.
    float x=p.x;
    float shaft=1.21*x-.57*p.y+1.11-.19*sin(t*.56)
                -1.56*opening+.81*turn-.23*touch;
    float fullness=.56+.37*uControls.x+.129*uMusic.x;
    vec3 c=vec3(.008,.0011,.005)+vec3(.084,.016,.013)*fall(length(p-vec2(-.53,.9))*.95);
    for(int i=0;i<3;i++){
      float j=float(i),sw=(i==1?-1.:1.);
      float cycle=t*.67+j*2.15;
      float hem=1.45-.89*j+.53*fullness*sin(x*1.52+cycle)+.105*cos(x*3.31+t*.57+j);
      hem+=.28*uGroove.x*sin(1.6*x+.86*j)+.126*uGroove.y*cos(x*3.04-1.07*j);
      hem+=.20*opening*sin(x*1.53+j)+.112*uStory.x*cos(2.*x+.71*j)+.31*sw*crest-.45*turn*cos(x*1.93+j*1.46);
      hem+=.16*uStory.w*cos(x*1.9-.68*t)+.09*sw*touch;
      float v=hem-p.y;
      float u=x-.42*v+.224*fullness*sin(v*1.8+cycle)*cos(x*1.1-t*.49);
      u+=.21*sin(.98*x-1.4*v+.41*cycle)+.04*cos(.94*x+3.1*v-.8*t)-touch*.043;
      float f=6.3*u+1.04*sin(2.86*u+cycle)+.92*sin(v*1.41+t*.76)+1.25*opening-.91*turn;
      f+=.79*uGroove.y*cos(v*1.34+j)+.26*uMusic.y*sin(1.2*x+j)+.21*uGroove.z*sin(2.2*u-j);
      float a=sin(f),b=cos(f*.49+.6*cycle);
      float ridge=.68*cos(f*.92+.32*sin(f*1.41))+.23*sin(f*1.86+.37*cycle);
      float z=(.113*ridge+.143*b+.034*a)*fullness;
      z+=.13*sin(1.61*u-.81*v+.34*t)+.035*fall(11.*v);
      z+=.027*uGroove.z*cos(4.1*u-2.4*v+1.2*t);
      vec3 n=normalize(vec3(-dFdx(z),-dFdy(z),2./uResolution.y));
      vec2 tangent=normalize(vec2(dFdy(u),-dFdx(u))+vec2(.0000001,0));
      float aa=clamp(fwidth(v),.0001,.055);
      float thread=u*444.+sin(u*13.4+v*1.6);
      float fade=1.-smoothstep(.92,2.94,fwidth(thread));
      if(v<-.53)continue;
      vec3 eye=normalize(vec3(-.46,.33,.82));
      float folded=dot(n,eye);
      float nap=dot(tangent,normalize(vec2(-.61,.72)));
      float back=fall((folded-.28)*3.5)*(.28+.72*sq(nap));
      float satin=fall((folded-.92)*7.6)*(.37+.63*sq(nap));
      float occlusion=.31+.65*sat(.39+.42*ridge+.54*b+.33*a);
      vec3 dye=mix(vec3(.018,.0009,.006),vec3(.293,.007,.021),sat(.36+.36*folded+.27*b+.23*a));
      vec3 surface=dye*occlusion*occlusion;
      surface+=vec3(.392,.091,.063)*back*occlusion*(.4+.53*sq(b));
      surface+=vec3(.81,.217,.159)*satin*occlusion*occlusion*(.13+.69*sat(.31+.42*ridge+.42*b));
      surface+=vec3(.242,.023,.021)*(.15+.85*sq(b))*fall(7.2*v);
      surface+=vec3(.89,.426,.17)*(.08+.42*satin+.27*back)*fall(68.*v);
      surface+=vec3(1.,.59,.34)*.39*fall((folded-.945)*37.)*sat(ridge+.26)*sat(.64+nap*.6);
      surface+=vec3(.021,.002,.017)*(.5+.5*b);
      float yarn=.5+.5*sin(thread);
      float warp=fade*(yarn-.5);
      surface*=.99+.087*warp;
      float luster=fall((shaft-.18*b+.14*j)*1.36)*sq(occlusion);
      // A grazing reflection resolves into fine warp glints near the hem.
      float grazing=fall((folded-.69)*5.6)*(.47+.53*sq(nap));
      surface+=vec3(.86,.407,.225)*luster*(.046+.34*grazing+.11*satin)*
        (.72+.31*crest+.29*warp);
      float hemEdge=fall((v-.027)*min(173.,.82/aa))*(.55+.37*sin(5.1*u+t));
      surface+=vec3(.69,.235,.129)*hemEdge*luster*(.62+.49*warp);
      // A line of embroidery rolls around each fold with the light.
      float running=u*11.2+.7*j+.6*t;
      float seamOffset=v-.051-.007*sin(running*6.);
      float braid=fall(seamOffset*min(275.,.72/aa))*smoothstep(-.47,.58,cos(running*9.));
      surface+=vec3(.71,.399,.178)*braid*luster*sq(crest)*(.72+.42*nap);
      surface*=1.-.17*fall((v-.016)*112.);
      float caress=.67*ridge+.52*a+.36*b+.09*folded;
      float silk=.72*fall((caress-.62)*3.95)+.14*fall((caress-.44)*9.);
      silk+=.28*uMusic.z*fall((caress-.465)*17.)*fall((v-.55)*1.6);
      surface+=vec3(.78,.246,.146)*silk*sq(occlusion)*(.42+.51*sq(nap));
      float selfShadow=1.-.69*fall(5.2*v)*(.68-.31*ridge);
      c=mix(c*selfShadow,surface,smoothstep(-aa*.65,aa*.65,v));
    }
    return c;
  }
`);
window.SceneFields.add("argent","pace",["detail","glow"],`
  // A seamless volume. The foil is a stretched liquid torus with variable
  // cross section. Its visible side is the positive root of z^2 = thickness.
  // A critical note opens the centre and tilts the crown; the lower lip lags.
  vec3 studio(vec3 n,float detail,float focus){
    vec3 r=reflect(vec3(0,0,-1),n);
    float h=r.y-.19*r.x+.14*r.z;
    vec3 room=mix(vec3(.006,.009,.02),vec3(.16,.209,.25),smoothstep(-.13,.8,h));
    float bright=.41+.36*r.z+.152*r.x;
    float a=h-.57-.071*sq(r.x);
    room+=vec3(.87,.95,1.)*(.84*fall(a*4.6)+1.7*fall((a+.16)*27.)*detail)*bright;
    room+=vec3(.42,.55,.76)*(.49*fall((h+.63)*6.8)+.87*fall((h+.45)*29.)*detail);
    float b=r.x-.27*r.y+.16*r.z+.69;
    room+=vec3(1.,.63,.36)*(.46*fall(b*5.)+1.12*fall((b-.09)*23.))*(.26+.82*focus);
    room+=vec3(.94,.88,.77)*(.69*fall((r.x-.83+r.y*.39)*13.));
    room+=vec3(.78,.47,.36)*(.32*fall((h+.12)*8.)+.74*fall((h+.13)*34.)*detail)*(1.-smoothstep(-.71,.03,r.x));
    return room;
  }
  vec3 shade(vec2 uv){
    float t=uTime*.105+.083*uMotion.y;
    float crest=uCrest,travel=uStory.y,encore=uStory.z;
    float touch=pressure(.37);
    // The finger draws the edge in over a wide contact patch, even when
    // the hit falls just outside the visible metal.
    vec2 pull=vec2(0.);
    for(int i=0;i<4;i++){
      if(uWaves[i].w<=0.)continue;
      float age=uWaves[i].z;
      vec2 d=touchDelta(i);
      pull+=d*uWaves[i].w*(1.-exp(-age*9.))*exp(-age*1.56-dot(d,d)*5.);
    }
    // Preserve negative space around the meniscus when the player is
    // narrow. Keep perspective, normals and drifting droplets together.
    float aspect=uResolution.x/uResolution.y;
    float fit=1.+.28*(1.-smoothstep(1.12,1.89,aspect))+.063*crest;
    float rail=uFrame.z*(1.-smoothstep(1.22,1.81,aspect));
    fit+=.81*rail;
    vec2 framing=vec2(-.027+.57*rail,.109+.41*uFrame.z);
    vec2 p=rot(.23+.09*sin(t*.56)+.094*travel-.61*encore+.19*crest)*
      ((uv-framing)*fit+.56*pull+.05*uFrame.xy);
    p.y+=.037*sin(p.x*2.8+t*.67+travel)+.029*sin(p.x*5.1+t*1.1)*uGroove.x;
    vec2 q=p/vec2(1.035+.20*crest+.06*travel,.419+.082*encore+.072*uStory.w);
    q.x+=.13*cos(2.1*q.y+.72*t)+.087*uGroove.y*sin(2.8*q.y+.51*t);
    q.y+=.31*sin(2.95*q.x-t*.48+.74)+touch*.097;
    q.y*=1.+(.78-.73*crest+.11*uMusic.x)*fall((q.x-.21*sin(t*1.32))*1.96);
    vec2 dir=q/max(.0001,length(q));
    float a=atan(dir.y,dir.x+1e-6);
    float swing=sin(2.*a-t*1.02+.32*travel);
    float curl=cos(3.*a-.86*t+.73);
    float edge=.824+.063*swing+.038*curl;
    float scale=.482+.096*curl+.074*sin(a+t*.43)+.056*uGroove.x*cos(2.*a+t*.74)-.129*uStory.x;
    float thickness=scale*scale-sq(length(q)-edge);
    float depth=.119*curl+.129*sin(a+t*.86)+.065*swing;
    float fold=4.7*q.x+2.43*q.y+t+1.23*sin(2.04*q.y+t*.68)+uStory.w;
    depth+=.051*sin(fold)+.008*uControls.x*sin(fold*2.18+t*1.4+q.y);
    depth+=.032*uGroove.y*sin(4.1*q.y+t)+.017*uGroove.z*sin(6.5*q.x-t)+.047*touch;
    // Differentiate before taking the square root to keep the silhouette
    // continuous all the way to a grazing view, even at fractional coverage.
    float z=sqrt(max(0.,thickness));
    vec2 da=vec2(-dir.y,dir.x)/max(.04,length(q));
    float ds=2.*cos(2.*a-t*1.02+.32*travel),dc=-3.*sin(3.*a-.86*t+.73);
    float dEdge=.063*ds+.038*dc;
    float dScale=.096*dc+.074*cos(a+t*.43)-.112*uGroove.x*sin(2.*a+t*.74);
    vec2 dThick=2.*(scale*dScale*da-(length(q)-edge)*(dir-dEdge*da));
    vec2 dFold=vec2(4.7,2.43+2.5092*cos(2.04*q.y+t*.68));
    vec2 dDepth=(.119*dc+.129*cos(a+t*.86)+.065*ds)*da+.051*cos(fold)*dFold;
    dDepth+=.008*uControls.x*cos(fold*2.18+t*1.4+q.y)*(2.18*dFold+vec2(0,1));
    dDepth+=vec2(.1105*uGroove.z*cos(6.5*q.x-t),.1312*uGroove.y*cos(4.1*q.y+t));
    vec2 grad=2.*z*dDepth+.47*dThick;
    vec2 dz=vec2(dot(grad,dFdx(q)),dot(grad,dFdy(q)))+.094*z*vec2(dFdx(touch),dFdy(touch));
    vec3 n=normalize(vec3(-dz,z*fit*4./uResolution.y+1e-8));
    float coverage=smoothstep(-.66,.66,thickness/max(.00001,fwidth(thickness)));
    vec2 key=vec2(.71,.51)+.12*uFrame.xy;
    vec3 sky=vec3(.003,.005,.012)+vec3(.019,.041,.071)*fall(length(uv-key)*1.2);
    sky+=vec3(.061,.029,.019)*fall(length(uv+vec2(1.01,.21))*1.58);
    sky+=vec3(.031,.055,.087)*fall((length(q)-edge)*2.05);
    // Thin crescents occupy fewer pixels; broaden their reflected strips.
    float detail=(.54+.43*uControls.x)*smoothstep(.0,.22,z);
    detail*=1.-smoothstep(.062,.39,length(grad)*length(fwidth(q))/max(.014,z*z));
    float focus=.42+.26*curl+.47*uMusic.z+.15*uGroove.z;
    vec3 surface=studio(n,detail,focus)*(.36+.64*uControls.y);
    surface*=.58+.42*smoothstep(-.37,.24,depth);
    surface+=mix(vec3(.14,.19,.28),vec3(.62,.56,.48),n.y*.5+.5)*pow(max(0.,1.-n.z),3.);
    // Shade the inner bending lip and let the opposite wall cast back a
    // cool ribbon of light. Both travel with the local normal, not the frame.
    float inner=1.-smoothstep(.45,1.16,length(q));
    float facing=sat(-dot(n.xy,dir));
    float contact=fall((length(q)-edge+scale-.056)*5.73);
    surface*=1.-.41*inner*contact*(.51+.49*facing);
    surface+=vec3(.065,.112,.194)*inner*sq(facing)*(.5+.54*crest);
    vec3 r=reflect(vec3(0,0,-1),n);
    float strip=r.y+.33*r.x-.18*r.z+.24*sin(.49*t)+.46*travel-.35*encore;
    float pass=fall((q.x+.75-1.38*travel+.74*encore+.17*q.y)*1.5);
    surface+=mix(vec3(.247,.441,.68),vec3(1.,.62,.36),smoothstep(-.2,.7,r.x))*
      pass*(.33*fall(strip*7.)+.58*detail*fall((strip+.095)*43.))*(.18+.46*uControls.y);
    sky*=1.-.38*inner*contact;
    vec3 c=mix(sky,surface,coverage);
    // Silver beads separate from the meniscus along oblique trajectories.
    // They pass behind or in front of the foil at their own depth.
    float px=fit*2./uResolution.y;
    for(int i=0;i<uBeadCount;i++){
      float f=float(i),id=seed2(vec2(f,32.71));
      float phi=f*2.39996+t*(.21+.16*id)+.31*uStory.x+.17*uGroove.z;
      float id2=seed2(vec2(f,4.93));
      float drift=smoothstep(.07,.89,travel+.44*id2-.22);
      float d=.71+.78*id2+.162*uMusic.z+.079*uGroove.z;
      d+=.29*drift-.19*uStory.w+.22*encore*id;
      vec2 centre=vec2(1.294*cos(phi),.594*sin(phi)+.16*sin(t+f*.42))*d;
      // Heavy beads follow the meniscus; light droplets peel off first.
      centre.y+=.19*encore*cos(2.*phi)+.18*crest*sin(phi+f)*(1.-id);
      centre.x+=.17*crest*cos(phi)*(.37+id);
      float radius=.014+.053*id*id*id;
      vec2 delta=p-centre;
      float dist=length(delta);
      if(dist>radius*2.8+px)continue;
      vec2 axis=delta/radius;
      vec3 bn=normalize(vec3(axis,sqrt(max(0.,1.-dot(axis,axis)))));
      vec3 bead=studio(bn,.43,focus)*(.25+.37*uControls.y);
      bead+=mix(vec3(.19,.35,.58),vec3(.83,.55,.28),id)*(.06+.62*fall((dist/radius-.89)*8.));
      float above=mix(1.-coverage,1.,smoothstep(-.37,.37,cos(phi+t*.64)));
      float occlusion=fall(length(delta+vec2(.45,.37)*radius)/(1.24*radius));
      c*=1.-.44*occlusion*coverage*above;
      c+=vec3(.05,.07,.12)*fall(dist/radius)*above;
      bead+=vec3(.78,.914,1.)*fall(length(axis-vec2(.38,.51))*7.1);
      c=mix(c,bead,above*(1.-smoothstep(radius-px,radius+px,dist)));
    }
    return c;
  }
`);
})();

(() => {
  'use strict';

  const header = `#version 300 es
    precision highp float;`;

  const fullscreen = `${header}
    out vec2 vUv;
    void main() {
      vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      vUv = corner;
      // Sky uses the far plane. The heat composite writes its own depth.
      gl_Position = vec4(corner * 2. - 1., 1., 1.);
    }`;

  const noise = `
    float hash(vec2 p) {
      vec3 q = fract(p.xyx * .1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f*f*(3.-2.*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+1.), f.x), f.y);
    }
    float folds(vec2 p) {
      return noise(p) * .58 + noise(mat2(1.7, .67, -.67, 1.7)*p+3.1) * .29 + noise(p*4.2-1.8) * .13;
    }
    vec3 displayColor(vec3 linear) {
      return pow(max(vec3(0.), 1.-exp(-max(vec3(0.),linear))), vec3(1./2.2));
    }`;

  const channel = `
    float center(float d) { return 1.15 + 4.3*sin(d*.132+.78) + 2.1*sin(d*.059+2.1) + d*.025; }
    float widthAt(float d) { return 2.13 + .46*sin(d*.149+1.7) + .29*sin(d*.325-.6) + .11*sin(d*.87) + .055*sin(d*2.37+.8); }
    float lavaHeight(float d) { return -.48 + .021*d + .11*sin(d*.155); }`;

  const sky = `${header}
    in vec2 vUv;
    uniform float uTime, uAspect, uCrest;
    layout(location=0) out vec4 frag;
    layout(location=1) out vec4 plume;
    ${noise}
    void main() {
      float horizon = exp(-abs(vUv.y-.556)*7.2);
      vec2 q=vec2(vUv.x*uAspect*4.8,vUv.y*12.7+vUv.x*.71);
      q+=vec2(uTime*.011,-uTime*.008);
      float billow=folds(q*.59);
      float ash=folds(q+vec2(billow*2.,billow*.67));
      float rim=folds(q*2.5+vec2(2.5,billow*2.9));
      float plumeLight=exp(-abs(vUv.x-.55)*4.5)*horizon;
      float smoke=smoothstep(.35,.73,ash*.63+.29*billow+.22*rim);
      vec3 color=mix(vec3(.004,.007,.018),vec3(.048,.050,.088),.18+smoke*.63);
      color+=vec3(.46,.083,.026)*plumeLight*(.87-.59*smoke);
      color+=vec3(.66,.145,.024)*uCrest*(.16+smoke)*(.19+billow)*sqrt(max(0.,plumeLight));
      color+=vec3(.14,.063,.049)*horizon*(1.18-rim)*pow(1.-abs(smoke-.48),3.);
      // The far caldera is cut away on its left flank. The emerging
      // cascade catches the side of an otherwise occluded ash column.
      vec2 pit=vec2((vUv.x-.555)*uAspect,vUv.y-.806);
      float draft=pit.x-.18*pit.y+.04*(billow-.64)+.015*(rim-.5);
      float smokeColumn=exp(-abs(draft)/(max(.0,pit.y)*.81+.023));
      float smokeAir=smoothstep(-.036,.07,pit.y)*smokeColumn;
      color=mix(color,vec3(.008,.005,.011),smokeAir*(.54+.46*ash));
      color+=vec3(1.93,.194,.016)*exp(-length(pit)*14.)*(.21+.79*uCrest)*(.68+rim*.34);
      float ridge=folds(vec2(pit.x*72.,11.))- .5;
      float cone=pit.y+.68*max(0.,abs(pit.x+.017)-.056)+ridge*.052;
      if(cone<.0) {
        float crease=pit.x/(.19-pit.y)+.034*ridge;
        float channel=folds(vec2(crease*24.,pit.y*27.));
        float rib=folds(vec2(crease*68.,pit.y*44.));
        vec3 basalt=vec3(.052,.033,.051)*(.36+.64*channel*channel+.7*rib);
        float lava=1.-smoothstep(.005,.09,abs(crease+.16*channel-.114));
        lava+=.54*(1.-smoothstep(.002,.035,abs(crease+.23*rib+.14)));
        float vent=exp(38.*cone-13.*abs(pit.x));
        basalt+=vec3(1.31,.168,.016)*(.23+1.52*uCrest)*(.41+rib)*(.78*lava+vent);
        color=mix(basalt,color,clamp(.21+abs(cone)*.91,.0,.68));
      }
      frag = vec4(displayColor(color),1.);
      plume = vec4(0.,1.,0.,1.);
    }`;

  const camera = `
    uniform vec3 uEye, uForward, uRight, uUp;
    uniform vec2 uLens;
    vec4 toClip(vec3 point) {
      vec3 delta = point-uEye;
      float z = dot(delta,uForward), n = .22, f = 155.;
      return vec4(dot(delta,uRight)*uLens.x, dot(delta,uUp)*uLens.y,
        ((f+n)/(f-n))*z-2.*f*n/(f-n), z);
    }`;

  const landscapeVertex = `${header}
    layout(location=0) in vec3 aPosition;
    layout(location=1) in vec3 aNormal;
    layout(location=2) in float aContact;
    out vec3 vWorld, vNormal;
    out float vContact;
    uniform float uRiver;
    uniform vec4 uFork;
    ${channel}
    ${camera}
    void main() {
      vWorld = aPosition;
      vNormal = aNormal;
      vContact = aContact;
      // The raft rises through the river mesh. Derive a new facet normal
      // in the fragment stage and invalidate the depth attachment on motion.
      float depth=-aPosition.z;
      if(uRiver>.5){
        vec2 delta=vec2(aPosition.x-center(depth),.46*(depth-5.4));
        float face=max(abs(delta.x),.53*abs(delta.x)+.86*abs(delta.y));
        vWorld.y+=uFork.y*(1.-smoothstep(.56,1.22,face))*(1.46-.26*delta.x-.24*delta.y);
      } else {
        float offset=aPosition.x-center(depth);
        float outer=smoothstep(1.13,6.74,abs(offset)-widthAt(depth));
        float pillar=sin(depth*.713+aPosition.x*.86)+.48*sin(depth*2.17+aPosition.x*1.53);
        float comb=smoothstep(-.97,.74,pillar);
        float height=max(.0,aPosition.y-lavaHeight(depth));
        float buttress=outer*(1.-smoothstep(20.,53.,depth));
        vWorld.y+=height*buttress*(offset<0.?(.21+.53*comb):(-.38+.31*comb));
        vWorld.x-=sign(offset)*buttress*comb*min(1.62,.26*height);
      }
      gl_Position = toClip(vWorld);
    }`;

  const landscape = `${header}
    in vec3 vWorld, vNormal;
    in float vContact;
    uniform vec3 uEye;
    uniform float uRiver, uFine, uFlow, uCrust, uSeams, uShear, uIntensity, uCrest;
    uniform vec3 uPulse;
    uniform vec2 uFurnace;
    uniform vec4 uFork;
    layout(location=0) out vec4 frag;
    layout(location=1) out vec4 plume;
    ${noise}
    ${channel}

    float pulseAt(float d, float x) {
      float age = uPulse.z;
      // A touch exposes hot rock locally, without projecting a ring.
      float front = (d-uPulse.x)/(1.+age*.76);
      float envelope = smoothstep(0.,.15,age)*(1.-smoothstep(1.15,2.6,age));
      return envelope*exp(-front*front*.48 - abs(x-uPulse.y)*.52);
    }

    // Nearest plates in advected material coordinates. The rough gap opens
    // between neighbours, including around corners of chipped islands.
    vec3 fissures(vec2 p){
      vec2 box=floor(p),cell=fract(p);
      float first=5.,second=5.,age=0.;
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec2 offset=vec2(float(x),float(y)),id=box+offset;
        vec2 r=offset+.115+.77*vec2(hash(id),hash(id+vec2(19.,-4.)))-cell;
        float dist=dot(r,r);
        if(dist<first){
          second=first;first=dist;age=hash(id+vec2(8.,21.));
        }else second=min(second,dist);
      }
      return vec3(sqrt(second)-sqrt(first),age,sqrt(first));
    }

    vec4 melt(vec3 p, vec3 eye, float d, float across, float distance, float heatDrive, float pulse) {
      float edge=abs(across)/widthAt(d);
      // A bounded shear keeps the bank from stretching into stripes after
      // several minutes of playback. All surface noise travels with the flow.
      float slip=smoothstep(.4,1.,edge)*(.46+.29*sin(uFlow*.8+d*.53+uShear*.98));
      vec2 uv=vec2(across*1.36+.13*sin(uShear*.81+d*.62),d*.90+uFlow-slip);
      float compression=folds(uv*vec2(.92,.39));
      float braid=fract(uv.x*1.04+1.6*compression+sin(uv.y*.66)*.37)-.5;
      float groove=1.-smoothstep(.031,.198,abs(braid));
      vec2 warp=vec2(compression,folds(uv*.71+vec2(3.1,1.74)))-.5;
      float ripple=noise(uv*5.9+warp*2.+vec2(.0,uFurnace.y*.76));
      vec2 q=uv+warp*.93+vec2(.19*sin(uv.y*.69),.16*sin(uv.x*2.1))+.107*(ripple-.5);
      float fault=across+.38*sin(d*.92+warp.y)+warp.x;
      float downstream=smoothstep(1.3,5.3,d);
      float island=1.-smoothstep(1.7,5.7,abs(d-5.4));
      float molten=uFork.y*island;
      // A fresh fissure first slides aside. On return the two branches
      // reunite below the outcrop, following the edge of the older crust.
      float join=smoothstep(0.,1.,uFork.z*1.81)*(1.-downstream);
      fault+=.87*uFork.x*(1.-island)*sin(d*.64);
      q.x+=uFork.x*.63*tanh(fault*4.);
      q.x-=molten*1.84*tanh(across*2.59);
      float gorge=abs(across+.25*warp.x)-1.41*island;
      float split=uCrest*(1.-smoothstep(.16,1.38,abs(fault)));
      split=mix(split,1.-smoothstep(.04,.78,abs(gorge)),max(molten,join));
      q.x+=uCrest*(.24*warp.x+.51*tanh(fault*2.));
      vec3 plate=fissures(q*vec2(1.28,.91)+.083*groove);
      float fine=(1.-smoothstep(12.,54.,distance))*uFine;
      float slag=noise(uv*17.1+warp*3.7);
      float pore=noise(q*32.4+.73);
      float grain=(ripple-.51)*.46+(slag-.5)*.31+(pore-.5)*.23;
      float dross=.31*split+.077*uCrest+(.51-compression)*.69+(.72-uCrust)*.43-.20*smoothstep(.72,1.,edge);
      float crack=plate.x+.24*grain*fine+.032*compression;
      // Thermal expansion follows the fractured plates already in flow.
      float width=max(.004,.056+dross*.52+.047*(.32+.72*compression));
      float hot=1.-smoothstep(width*.28,width+.053+min(.12,fwidth(crack)*.51),crack);
      float divide=exp(-max(.0,crack)*8.);
      float roil=smoothstep(.02,.32,dross+grain*.26-.10*plate.y);
      float heat=(.62*hot+.23*divide+.82*roil)*(.84+.21*ripple+.07*pore);
      heat+=.52*groove*(.48+.52*compression)*(.24+.88*split);
      heat+=.47*smoothstep(.74,.87,slag+.34*grain)*smoothstep(.20,.47,plate.z)*fine;
      heat=clamp(heat*(1.-.46*smoothstep(.79,1.06,edge))
             +heatDrive*(.135*divide+.21*hot+.13*roil)+pulse*(.24+.18*hot),0.,1.);
      float chilled=uFork.y*(.54+.46*uFork.z)*(1.-uCrest*.54);
      float frozen=chilled*(1.-smoothstep(.14,.93,abs(gorge+.79)));
      heat*=1.-.93*frozen;
      heat+=uFork.z*.31*island*smoothstep(.31,.67,slag)*smoothstep(.46,.92,edge);
      heat=clamp(heat+join*.46*(1.-smoothstep(.13,.97,abs(gorge))),0.,1.);
      float crinkle=clamp(.15+plate.y*.49+.82*grain+.23*plate.z,.01,1.);
      vec3 crust=mix(vec3(.0025,.003,.006),vec3(.032,.030,.042),crinkle*crinkle);
      crust+=vec3(.17,.024,.006)*(.21+abs(grain))*divide;
      vec3 fire=vec3(1.76,.109,.002)*pow(heat,1.27)+vec3(3.1,1.45,.20)*pow(heat,3.8);
      fire+=vec3(.70,.12,.008)*pulse*(.17+.78*abs(grain));
      float glowMask=smoothstep(.26,.87,heat)*(1.-smoothstep(23.,85.,distance)*.72);
      vec3 surface=crust+fire*uIntensity;
      float rise=p.y-lavaHeight(d);
      if(rise>.02){
        float stone=smoothstep(.02,.19,rise);
        vec3 face=normalize(cross(dFdx(p),dFdy(p)));
        float top=.5+.5*face.y;
        float rim=pow(1.-smoothstep(.13,.94,rise),2.);
        vec3 dark=vec3(.047,.048,.093)*top*top*(.54+.41*pore+.34*slag);
        dark+=vec3(.91,.094,.011)*(.37+.53*slag+divide*.61)*rim;
        surface=mix(surface,dark,stone);
        glowMask*=1.-stone*.91;
      }
      return vec4(surface,glowMask);
    }

    vec3 basalt(vec3 p, vec3 normal, vec3 eye, float d, float across, float distance, float heatDrive, float pulse) {
      vec3 facet=normalize(cross(dFdx(p),dFdy(p)));
      vec3 n=normalize(mix(normal,facet,.58));
      float detail = (1.-smoothstep(19.,91.,distance)) * uFine;
      vec2 shelf = vec2(p.x*.69+p.z*.27,p.y*1.09+p.z*.53-p.x*.19);
      float broad = folds(shelf*.56);
      float grain = noise(shelf*4.6+9.7);
      float beds = fract(p.y*1.73 + noise(p.xz*.26)*.81);
      float bedding = smoothstep(.09,.28,beds) * (1.-smoothstep(.39,.73,beds));
      vec2 joints = vec2(p.x*.73+p.z*.21,p.z*.71-p.y*.24);
      joints += vec2(folds(joints*.57+vec2(0.,8.)),folds(joints*.51+vec2(5.,2.)))*1.8;
      float line = abs(fract(joints.x+.38*cos(joints.y*2.2))-.5);
      float broken = smoothstep(.41,.66,noise(p.xz*.83+p.y*.67));
      float cracks = (1.-smoothstep(.012,.038+fwidth(line)*.43,line))*broken*detail;
      float pits = smoothstep(.64,.82,noise(shelf*14.4+vec2(p.z*.87,0.)))*detail;
      float flecks = noise(shelf*21.3-p.z*.4)*detail;
      vec3 stone = mix(vec3(.005,.007,.016), vec3(.069,.080,.106), clamp(broad*.75+grain*.29+flecks*.32-.24,0.,1.));
      stone *= (1.-cracks*.6)*(1.-pits*.47)*(1.-bedding*.24*detail);
      vec3 facets=vec3(noise(shelf*3.12),noise(p.xz*2.2+p.y*.47),noise(shelf*1.98+18.));
      vec3 jointsFine=fissures(vec2(p.x*1.03+p.z*.87,p.y*.34+p.z*.064)+.26*broad);
      float cut=1.-smoothstep(.0,.093,jointsFine.x);
      float basaltFace=.41+.8*jointsFine.y;
      stone*=mix(1.,basaltFace*(1.-.69*cut),detail);
      n=normalize(n+detail*(.59+.47*pits)*(facets-.5)+vec3(.16,.28,-.14)*cut);
      vec3 skyDir = normalize(vec3(-.57,.66,-.28));
      float directional = max(0.,dot(n,skyDir));
      float roughReflection = pow(max(0.,dot(n,normalize(skyDir+eye))),8.+broad*8.)*(.26+.74*detail);
      vec3 darkFace = vec3(.26,.31,.40)*(.69+.31*max(0.,n.y));
      vec3 color = stone * (darkFace + directional*vec3(.75,.84,1.03))*(.52+.48*vContact);
      color += roughReflection*vec3(.009,.014,.023)*(1.-cracks);

      float lateral = max(0., abs(across)-widthAt(d));
      float rise = max(0., p.y-lavaHeight(d));
      float falloff = length(vec2(lateral,rise*.83));
      float spill = (1.-smoothstep(2.4,12.,falloff))/(1.+falloff*falloff*.47);
      float bankX = center(d) + sign(across)*min(abs(across),widthAt(d)*.65);
      vec3 fromLava = normalize(vec3(bankX-p.x,lavaHeight(d)+.44-p.y,.58));
      float receiver = .14 + .86*max(0.,dot(n,fromLava));
      float embers = smoothstep(.43,.73,folds(vec2(d*.56 + uFlow*.18,broad*3.7)));
      float warmth = (.69 + embers*(.18+.48*heatDrive) + pulse*.55)*spill*receiver;
      float wet=pow(max(0.,dot(n,normalize(fromLava+eye))),13.)*grain*detail;
      float glint=pow(max(0.,1.-abs(dot(n,eye))),3.)*directional*(.16+.84*broad);
      color+=vec3(.044,.062,.083)*glint;
      color+=vec3(.84,.119,.016)*warmth*(.26+broad*.78+.38*flecks+wet*1.85)*(.45+.55*vContact)*(1.-.7*cracks)*uIntensity;
      float thinCrack = cracks*widthAt(d)/(2.+lateral*11.) * smoothstep(.36,.74,embers) * spill;
      float front = uCrest*smoothstep(-1.,1.,uCrest*(2.9+4.6*broad+grain)-falloff);
      float shelfFire=exp(-abs(d-5.4)*.26)*exp(-.45*falloff);
      color+=shelfFire*vec3(1.31,.27,.051)*receiver*(.36+grain)
          *(uFork.y*.63+uFork.z*1.42+uFork.w*.36)*uIntensity;
      color+=front*vec3(.93,.143,.016)*(.18*receiver+.79*exp(-line*36.)*uSeams*smoothstep(.24,.58,embers))*uIntensity;
      color += vec3(.92,.14,.017)*thinCrack*uSeams*(1.+1.58*heatDrive+.75*pulse)*uIntensity;
      return color;
    }

    void main() {
      vec3 p = vWorld, eye = normalize(uEye-p);
      float distance = length(uEye-p), d = -p.z, across = p.x-center(d);
      float heatDrive = uSeams*noise(vec2(d*.51+uFlow*.43,across*.24+uShear*.27));
      float pulse = pulseAt(d,p.x), mask = 0.;
      vec3 result;
      if (uRiver > .5) {
        vec4 lava = melt(p,eye,d,across,distance,heatDrive,pulse);
        result = lava.rgb;
        mask = lava.a;
      } else {
        result = basalt(p, vNormal, eye, d, across, distance, heatDrive, pulse);
      }
      float air = 1.-exp(-distance*.0072);
      float blanket = exp(-max(0.,p.y-1.)*.37) * smoothstep(12.,53.,distance);
      float veil=folds(p.xz*.18+vec2(uFlow*.027+uFurnace.x*.16,p.y*.33-uFurnace.y*.087));
      float vapor=exp(-abs(across)*.123-max(0.,p.y-lavaHeight(d)-.6)*.55);
      vec3 fog=mix(vec3(.029,.030,.056),vec3(.080,.047,.055),blanket);
      fog+=vec3(.32,.052,.015)*vapor*(.38+veil)*uIntensity*1.21;
      result+=vec3(.139,.028,.004)*vapor*veil*veil*smoothstep(6.,19.,distance)*uIntensity;
      result = mix(result, fog, clamp(air*.83+blanket*.17,0.,.86));
      frag = vec4(displayColor(result),1.);
      plume = vec4(mask,distance/155.,0.,1.);
    }`;

  const composite = `${header}
    in vec2 vUv;
    uniform sampler2D uColor, uHeatMask, uDepth;
    uniform float uHeat, uTime, uAspect;
    out vec4 frag;
    ${noise}
    void main() {
      vec2 uv = vUv;
      float currentDepth = texture(uHeatMask,uv).g;
      vec2 base = texture(uHeatMask,uv-vec2(0.,.013)).rg;
      vec2 middle = texture(uHeatMask,uv-vec2(0.,.033)).rg;
      vec2 top = texture(uHeatMask,uv-vec2(0.,.062)).rg;
      float amount = max(base.r*smoothstep(-.028,.01,currentDepth-base.g),
        max(middle.r*smoothstep(-.028,.01,currentDepth-middle.g)*.71,top.r*smoothstep(-.02,.015,currentDepth-top.g)*.34));
      vec2 shifted = uv;
      if (amount > 0.) {
        float curl = sin(uv.y*135. - uTime*1.9 + noise(vec2(uv.x*29.,uv.y*16. - uTime*.12))*6.0);
        float yWave = sin(uv.x*74.+uv.y*43.-uTime*.69);
        shifted += vec2(curl*.0027/max(.7,uAspect),yWave*.0014)*amount*uHeat;
      }
      frag = texture(uColor, clamp(shifted,vec2(.001),vec2(.999)));
      gl_FragDepth = texture(uDepth,uv).r;
    }`;

  const flakeVertex = `${header}
    layout(location=0) in vec3 aPosition;
    layout(location=1) in vec3 aNormal;
    layout(location=2) in float aHotSide;
    layout(location=3) in vec3 aOffset;
    layout(location=4) in vec3 aPose;
    layout(location=5) in vec3 aHeat;
    out vec3 vNormal, vWorld, vHeat;
    out float vSide;
    ${camera}
    vec3 tilt(vec3 value) {
      float s = sin(aPose.x), c = cos(aPose.x), st = sin(aPose.y), ct = cos(aPose.y);
      value.yz = mat2(ct,st,-st,ct)*value.yz;
      value.xz = mat2(c,s,-s,c)*value.xz;
      return value;
    }
    void main() {
      vSide = aHotSide;
      vHeat = aHeat;
      vNormal = tilt(aNormal);
      vWorld = aOffset+tilt(aPosition)*aPose.z;
      gl_Position = toClip(vWorld);
    }`;

  const flake = `${header}
    in vec3 vNormal, vWorld, vHeat;
    in float vSide;
    out vec4 frag;
    ${noise}
    void main() {
      float blur = noise(vWorld.xz*37. + vWorld.y*11.);
      float facingLight = max(0.,dot(normalize(vNormal),normalize(vec3(-.43,.64,.32))));
      float heat = vHeat.r*(.18+.82*vSide) * (.79+.21*facingLight);
      float red = pow(heat,1.8)*1.12 * (.61+blur*.39);
      vec3 rock = mix(vec3(.019,.020,.028),vec3(.067,.058,.067),facingLight)*(.68+.32*vHeat.b);
      frag = vec4(displayColor(rock+red*vec3(1.48,.42,.078)+heat*vec3(.10,.013,.007)),vHeat.g);
    }`;

  window.BasaltShaders = { fullscreen, sky, landscapeVertex, landscape, composite, flakeVertex, flake };
})();

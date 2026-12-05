(() => {
  'use strict';

  const header = `#version 300 es
    precision highp float;`;

  const fullscreen = `${header}
    out vec2 vUv;
    void main() {
      vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      vUv = corner;
      gl_Position = vec4(corner * 2. - 1., 0., 1.);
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
    uniform float uTime, uAspect;
    layout(location=0) out vec4 frag;
    layout(location=1) out vec4 plume;
    ${noise}
    void main() {
      float horizon = pow(max(0., 1.-abs(vUv.y-.545)*2.8), 2.);
      vec2 q = vec2(vUv.x*uAspect*3.2, vUv.y*9.3+vUv.x*.4);
      float banks = folds(q + vec2(uTime*.008,0.));
      float streak = smoothstep(.40,.78,banks) * (.3+.7*horizon);
      float afterglow = exp(-pow((vUv.x-.62)*2.85,2.)) * horizon;
      vec3 color = mix(vec3(.007,.011,.024),vec3(.019,.024,.042),horizon);
      color += vec3(.034,.021,.028)*afterglow + vec3(.015,.020,.032)*streak;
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
    ${camera}
    void main() {
      vWorld = aPosition;
      vNormal = aNormal;
      vContact = aContact;
      gl_Position = toClip(aPosition);
    }`;

  const landscape = `${header}
    in vec3 vWorld, vNormal;
    in float vContact;
    uniform vec3 uEye;
    uniform float uRiver, uFine, uFlow, uCrust, uSeams, uMusicMid, uIntensity;
    uniform vec3 uPulse;
    layout(location=0) out vec4 frag;
    layout(location=1) out vec4 plume;
    ${noise}
    ${channel}

    float pulseAt(float d, float x) {
      float age = uPulse.z;
      float front = abs(d-uPulse.x) - age*4.1;
      float envelope = smoothstep(0.,.15,age)*(1.-smoothstep(1.15,2.6,age));
      return envelope*exp(-front*front*.48 - abs(x-uPulse.y)*.12);
    }

    vec4 melt(vec3 p, vec3 eye, float d, float across, float distance, float beat, float pulse) {
      float edge = abs(across)/widthAt(d);
      float sliding = mix(1.,.26,smoothstep(.54,1.,edge));
      vec2 uv = vec2(across*1.24, d*.83 + uFlow*sliding);
      float bunch = folds(uv*vec2(.84,.45) + vec2(.57*sin(uv.y*.12),0.));
      float ropy = sin(uv.y*2.45 + uv.x*.67 + bunch*8.4 + sin(uv.x*2.1)*.84);
      float ribs = abs(fract(uv.y*.31+uv.x*.073+bunch*.93)-.5);
      float crossCut = abs(fract(uv.x*.42+uv.y*.081+noise(uv*.41)*.69)-.5);
      float line = min(ribs,crossCut*.79);
      float aa = max(.009, fwidth(line)*.76);
      float seam = 1.-smoothstep(.021,.071+aa,line);
      float rolling = noise(uv*vec2(1.28,.71)+vec2(3.1,0.));
      float clots = bunch*.69+rolling*.31 + edge*.125 + (uCrust-.72)*.33;
      float plate = smoothstep(.41,.60,clots);
      float skin = clamp(plate*.91 + smoothstep(.76,1.03,edge)*.82,0.,1.);
      float cool = 1.-smoothstep(.83,1.06,edge)*.55;
      float film = .12 + .14*ropy + .12*rolling;
      float molten = pow(1.-skin,1.38)*(.23+.63*bunch) + seam*(.19+.33*rolling)*(1.-skin*.17);
      float heat = clamp((molten+film*.12*(1.-skin))*cool + beat*seam*.16 + pulse*(.115+seam*.16), 0., 1.);
      vec3 shell = mix(vec3(.010,.011,.016), vec3(.038,.036,.046), clamp(rolling*.77+ropy*.17,0.,1.));
      shell += vec3(.034,.028,.037)*pow(max(0.,dot(normalize(vec3(ropy*.18,1.,.04)),eye)), 3.)*skin;
      vec3 incandescence = pow(heat,1.36)*vec3(.94,.125,.013) + pow(heat,3.5)*vec3(2.5,1.18,.15);
      incandescence += (beat*.10 + pulse*.22)*seam*vec3(1.,.45,.08);
      float glowMask = smoothstep(.23,.86,heat) * (1.-smoothstep(23.,85.,distance)*.78);
      return vec4(shell + incandescence * uIntensity, glowMask);
    }

    vec3 basalt(vec3 p, vec3 normal, vec3 eye, float d, float across, float distance, float beat, float pulse) {
      vec3 n = normalize(normal);
      float detail = (1.-smoothstep(19.,91.,distance)) * uFine;
      vec2 shelf = vec2(p.x*.45+p.z*.13,p.y*1.48+p.z*.22);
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
      vec3 stone = mix(vec3(.014,.019,.030), vec3(.060,.066,.081), clamp(broad*.78+grain*.18+flecks*.18,0.,1.));
      stone *= (1.-cracks*.31)*(1.-pits*.35)*(1.-bedding*.24*detail);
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
      float receiver = .21 + .79*max(0.,dot(n,fromLava));
      float embers = smoothstep(.43,.73,folds(vec2(d*.56 + uFlow*.18,broad*3.7)));
      float warmth = (.87 + embers*.18 + beat*.25 + pulse*.55)*spill*receiver;
      color += vec3(.27,.081,.022)*warmth*(.58+broad*.46)*(.63+.37*vContact)*uIntensity;
      float thinCrack = cracks*widthAt(d)/(2.+lateral*11.) * smoothstep(.36,.74,embers) * spill;
      color += vec3(.245,.048,.012)*thinCrack*uSeams*(1.+1.3*beat+.75*pulse)*uIntensity;
      return color;
    }

    void main() {
      vec3 p = vWorld, eye = normalize(uEye-p);
      float distance = length(uEye-p), d = -p.z, across = p.x-center(d);
      float beat = pow(.5+.5*sin(d*.50+uFlow*.79),7.)*uMusicMid*uSeams;
      float pulse = pulseAt(d,p.x), mask = 0.;
      vec3 result;
      if (uRiver > .5) {
        vec4 lava = melt(p,eye,d,across,distance,beat,pulse);
        result = lava.rgb;
        mask = lava.a;
      } else {
        result = basalt(p, vNormal, eye, d, across, distance, beat, pulse);
      }
      float air = 1.-exp(-distance*.0072);
      float blanket = exp(-max(0.,p.y-1.)*.37) * smoothstep(12.,53.,distance);
      vec3 fog = mix(vec3(.013,.019,.034),vec3(.029,.028,.042),blanket);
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
      float curl = sin(uv.y*135. - uTime*1.9 + noise(vec2(uv.x*29.,uv.y*16. - uTime*.12))*6.0);
      float yWave = sin(uv.x*74.+uv.y*43.-uTime*.69);
      vec2 shifted = clamp(uv + vec2(curl*.0027/max(.7,uAspect),yWave*.0014)*amount*uHeat,vec2(.001),vec2(.999));
      frag = texture(uColor, shifted);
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
    uniform float uHigh;
    out vec4 frag;
    ${noise}
    void main() {
      float blur = noise(vWorld.xz*37. + vWorld.y*11.);
      float facingLight = max(0.,dot(normalize(vNormal),normalize(vec3(-.43,.64,.32))));
      float heat = vHeat.r*(.18+.82*vSide) * (.79+.21*facingLight);
      float red = pow(heat,1.8)*(1.+uHigh*.32) * (.61+blur*.39);
      vec3 rock = mix(vec3(.019,.020,.028),vec3(.067,.058,.067),facingLight)*(.68+.32*vHeat.b);
      frag = vec4(displayColor(rock+red*vec3(1.48,.42,.078)+heat*vec3(.10,.013,.007)),vHeat.g);
    }`;

  window.BasaltShaders = { fullscreen, sky, landscapeVertex, landscape, composite, flakeVertex, flake };
})();

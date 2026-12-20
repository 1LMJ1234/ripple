/* 光潮 | Project a folded surface edge-on, then illuminate its curves and suspended grains.
 * Only an active stroke uploads extra vertices. Folds, taps and distant flecks are procedural.
 */
(() => {
  'use strict';
  const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 aStroke;
layout(location=1) in float aTone;
uniform vec4 uView;             // aspect, y at transport, device pixel ratio, elapsed
uniform vec4 uSound;            // bass, body, treble, transient
uniform vec4 uHand;             // x y force parallax
uniform vec4 uSpace;            // width, depth, yaw, diffusion after bypass
uniform vec4 uSection;          // progress, swell, signed force, local spectral contrast
uniform vec4 uPose;             // cover x y, left radius in y units, entrance
uniform vec4 uMesh;             // steps, layers per fold, dots, render pass
uniform vec3 uTouch[3];         // tap x y age
out vec4 vUV;
out vec3 vPos;
out float vFlash;
const float tau=6.28318530718;
float hash(float n){return fract(sin(n*29.13+7.1)*15473.5156);}
float sq(float n){return n*n;}
float waveImpulse(vec2 p){
  float y=0.;
  for(int i=0;i<3;i++){
    vec3 touch=uTouch[i];
    if(touch.z>0.&&touch.z<1.8){
      float d=distance(p*vec2(uView.x,1.),touch.xy*vec2(uView.x,1.));
      float crest=d-.45*touch.z;
      y+=cos(crest*37.)*exp(-sq(crest)*81.)*sq(1.-touch.z/1.8);
    }
  }
  return y;
}
vec3 fold(float x,float v,float layer){
  float t=uView.w*.64, edge=1.-smoothstep(-.17,.14,x);
  float p=x*6.3-t+layer*(.87+.39*uSpace.y)+uSpace.z*.74;
  float open=smoothstep(.6,1.14,x)+edge;
  float base=uView.y-.106-.033*layer;
  // A smooth rise behind the record and a different, more distant return at far right.
  float bank=exp(-sq((x-uPose.x+.17)*4.7));
  float y=base-bank*(.177+.058*sin(.8*t+layer))
              +sin(p+layer*2.3)*(.043+uSound.x*.048)
              +sin(2.07*p+1.47*t)*(.017+.01*uSound.y)
              -open*(.33+.076*cos(t*.67+layer));
  float roll=2.17*p+t*.69+1.21*layer+.4*sin(t*.88+layer);
  float beam=(.09+.047*cos(p+.48*t)+open*.17)*(.97+.30*uSound.x+.21*uSpace.x+.15*uSection.w);
  float tilt=roll*.56+.65*v+.23*cos(roll*1.19+v);
  y+=v*beam*(.31+.76*cos(tilt));
  float z=.16*sin(roll*.52-t*.53)+beam*v*sin(tilt)+layer*.082;
  x+=(x-uPose.x)*.045*z+sin(roll*.56-v)*v*.022+uHand.w*z*.025;
  y+=.12*z*(y-.46)+.006*sin(34.*x-2.*t+v)*(uSound.y+uSound.w);
  y-=.029*uPose.w*exp(-sq((x-uPose.x-uPose.w*.4)*3.5));
  float front=x-mix(uPose.x,1.21,uSection.x);
  float swell=uSection.y*exp(-sq(front*4.1));
  y-=swell*(.081+.073*uSpace.y)*sign(uSection.z);
  x+=.061*z*(uSpace.x+uSpace.z);
  vec2 delta=(uHand.xy-vec2(x,y))*vec2(uView.x,1.);
  float influence=exp(-21.*dot(delta,delta))*uHand.z;
  y+=delta.y*influence*.86;
  x+=delta.x*influence*.25;
  float echo=waveImpulse(vec2(x,y));
  vFlash=abs(echo)+influence*.44+swell*.87;
  y-=echo*.043;
  return vec3(x,y,z);
}
// Elliptic slices of a lens at the cover plane. The off-axis projection
// follows the listener. Keep the orbit and the point highlights co-located.
vec3 orbit(float a,float band,float r){
  float turn=-.37+.26*band+.21*uSpace.z+.06*sin(uView.w*.31+band);
  float distance=1.21+band*(.09+.23*uSpace.y)+uSection.y*(.23+.076*band);
  vec2 n=vec2(cos(a),sin(a));
  vec2 delta=n*(distance+r+.015*uSound.x)*vec2(1.+.56*uSpace.x,1.-.12*uSpace.x+.08*uSpace.y);
  float z=sin(a+turn)*(.23+.64*uSpace.y);
  delta=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*delta;
  delta.x+=uSpace.z*(.18+.34*z)+.23*uHand.w*z;
  delta.y+=cos(a*3.+uView.w*.53+band)*(.013+.035*uSpace.w);
  vec2 at=uPose.xy+delta*uPose.z*vec2(1./uView.x,1.);
  vec2 hand=(at-uHand.xy)*vec2(uView.x,1.);
  vFlash=uHand.z*exp(-24.*dot(hand,hand));
  at+=hand*.14*vFlash;
  return vec3(at,z);
}
void main(){
  float t=uView.w;
  if(uMesh.w>4.5){
    float id=float(gl_VertexID);
    float seed=hash(id+.06),f=hash(id+20.),size=hash(id+101.);
    float band=mod(id,3.);
    float theta=t*(.34-.058*band)+2.1*band+.47*uSection.y;
    float a=theta+3.97-seed*1.88;
    float r=(f-.5)*(.035+.13*uSpace.w)*seed;
    float fade=(1.-seed)*(.41+.31*cos(7.*seed+t+band));
    if(id<3.){a=theta+3.97;r=0.;size=1.32;fade=.94;}
    if(id>=72.){
      float arc=mod(id,2.)*tau*.5+seed*1.95;
      a=arc+sign(uSection.z)*uSection.x*(1.52+f);
      r=uSection.x*(.63+seed+.57*uSpace.w+f*.71);
      fade=uSection.y*(.35+.57*f);
    }
    vPos=orbit(a,band,r);
    vUV=vec4(f,seed,size,fade+.26*vFlash);
    gl_PointSize=min(40.,uView.z*(3.+size*size*10.)*(1.+.42*uSection.y));
  }else if(uMesh.w>3.5){
    float band=float(gl_InstanceID);
    float u=float(gl_VertexID/2)/uMesh.x;
    float v=float(gl_VertexID%2)*2.-1.;
    float a=t*(.34-.058*band)+2.1*band+.47*uSection.y+u*3.97;
    vPos=orbit(a,band,v*.154);
    vUV=vec4(u,v,band,a);
  }else if(uMesh.w>2.5){
    vPos=vec3(aStroke.xy,0.);
    vFlash=0.;
    vUV=vec4(aTone,0.,0.,aStroke.w);
    gl_PointSize=min(56.,aStroke.z*uView.z);
  } else if (uMesh.w<.5) {
    float layer=floor(float(gl_InstanceID)/uMesh.y);
    float v=(mod(float(gl_InstanceID),uMesh.y)+float(gl_VertexID%2))/uMesh.y;
    float u=float(gl_VertexID/2)/uMesh.x;
    vPos=fold(u*1.44-.22,v*2.-1.,layer);
    vUV=vec4(u,v,layer,0.);
  } else if(uMesh.w>1.5) {
    vec3 touch=uTouch[gl_InstanceID];
    float u=float(gl_VertexID/2)/144.;
    float side=float(gl_VertexID%2);
    float f=min(1.,touch.z/1.25);
    float radius=.43*f*(1.44-.44*f);
    float angle=u*tau;
    vec2 normal=vec2(cos(angle),sin(angle));
    radius+=(side-.5)*(.019+.025*f)+f*.009*cos(angle*6.+t);
    vPos=vec3(touch.xy+normal*vec2(1./uView.x,1.)*radius,0.);
    vFlash=0.;
    vUV=vec4(u,side,angle,touch.z>0.?sq(1.-f):0.);
  } else {
    float id=float(gl_VertexID), seed=hash(id+9.), a=hash(id+.01), b=hash(id+151.);
    float size=1.0+4.0*pow(b,4.);
    float flicker=.56+.44*sin(t*(.65+b*1.5)+seed*tau);
    float fade=.16+flicker*.64;
    if(id<uMesh.z){
      float x=fract(seed+t*(.012+.024*b))*1.28-.14;
      vPos=fold(x,a*2.-1.,floor(b*2.96));
      // Airborne flecks drift away from the seam at different speeds and depths.
      float height=fract(.11+t*(.018+.034*a)+a*5.97);
      if(a>.39){
        vPos.y-=height*height*(.34+seed*.36);
        vPos.x+=sin(t*.53+id)*.019*height;
        fade*=sin(height*3.141593)*.79;
      }
      size*=1.+.4*uSound.z+uSound.w*.52;
      fade+=vFlash*.52;
    } else {
      vec3 touch=uTouch[int(floor((id-uMesh.z)/48.))];
      float life=touch.z/(.69+.94*b);
      float angle=seed*tau;
      vec2 offset=vec2(cos(angle)/uView.x,sin(angle));
      vPos=vec3(touch.xy+offset*(.02+.39*(1.-exp(-life*2.)))*(.18+.82*a),b);
      vPos.y+=.086*life*(life-.57);
      vFlash=1.;
      size*=1.65;
      fade=life>0.?max(0.,1.-life):0.;
    }
    gl_PointSize=min(38.,size*3.8*uView.z);
    vUV=vec4(a,seed,b,fade);
  }
  gl_Position=vec4(vPos.xy*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
  const fragment = `#version 300 es
precision highp float;
uniform vec4 uView;
uniform vec4 uSound;
uniform vec4 uMesh;
uniform vec4 uPose;
uniform vec4 uTint;             // daylight, quiet, intensity, text left
uniform vec4 uSection;
uniform vec2 uCopy;             // text bottom and right
uniform vec3 uKey;
uniform vec3 uFoil;
in vec4 vUV;
in vec3 vPos;
in float vFlash;
out vec4 outColor;
float sq(float v){return v*v;}
float line(float x,float w){return 1.-smoothstep(0.,w,abs(x));}
void main(){
  float t=uView.w,x=vPos.x,y=vPos.y;
  float day=uTint.x;
  // Leave a quiet pocket for the title, artist and translated lyric.
  float column=smoothstep(uTint.w-.054,uTint.w+.005,x)*(1.-smoothstep(uCopy.y-.05,uCopy.y+.033,x));
  float pocket=1.-column*.955*(1.-smoothstep(uCopy.x-.012,uCopy.x+.11,y));
  float veil=pocket*(1.-smoothstep(uView.y+.01,1.06,y)*.86)*smoothstep(.01,.24,y);
  float hue=.5+.44*cos(6.*x+t*.39+vUV.z*1.43+vUV.y*1.35);
  vec3 ink=mix(uKey,uFoil,smoothstep(.36,.97,hue));
  vec3 shine=mix(vec3(1.),ink,.32+.35*day);
  float alpha;
  vec3 rgb;
  if(uMesh.w>4.5){
    vec2 p=gl_PointCoord-.5;
    float d=dot(p,p);
    float star=exp(-90.*d)+.33*exp(-15.*d);
    if(vUV.z>1.)star+=.35*exp(-74.*min(abs(p.x),abs(p.y)))*max(0.,1.-d*4.);
    alpha=star*vUV.w;
    rgb=mix(shine,ink,day*.76)*(1.-day*.44);
  }else if(uMesh.w>3.5){
    float v=vUV.y,u=vUV.x,layer=vUV.z;
    float aa=clamp(fwidth(v),.015,.29);
    float ray=pow(.5+.5*sin(vUV.w*2.55-t*.77+layer),4.);
    float edge=line(v,aa*1.36+.015);
    float fringe=line(v+.12+.16*ray,aa+.017);
    float halo=exp(-v*v*5.4);
    float flare=smoothstep(.62,1.,u);
    float energy=.42+.45*ray+.53*flare+.45*uSection.y+vFlash*.56;
    float attenuate=smoothstep(.0,.36,u)*(1.-layer*.18);
    alpha=(edge*.73+fringe*.32*ray+.108*halo+.093*halo*ray)*energy*attenuate;
    vec3 mineral=mix(uKey,uFoil,.5+.5*cos(1.77*vUV.w+layer+v*2.1));
    rgb=mix(mineral,vec3(1.),(.13+.51*edge+.29*flare)*(1.-day*.88))*(1.-day*.44);
  }else if(uMesh.w>2.5){
    vec2 p=gl_PointCoord-.5;
    float d2=dot(p,p);
    float hot=exp(-119.*d2);
    vec3 pigment=mix(uKey,uFoil,vUV.x);
    alpha=(hot+.59*exp(-23.*d2))*vUV.w;
    rgb=mix(pigment,vec3(1.),hot*.78*(1.-day))*(1.-day*.54);
  }else if(uMesh.w<.5){
    vec3 n=normalize(cross(dFdx(vPos),dFdy(vPos)));
    vec3 h=normalize(vec3(.19*sin(t*.45),.68,1.0));
    float spec=pow(abs(dot(n,h)),17.);
    float rim=pow(1.-abs(n.z),2.);
    float v=vUV.y,layer=vUV.z;
    float edge=min(v,1.-v);
    float aa=clamp(fwidth(v),.001,.3);
    float lip=line(edge,aa*1.35+.003);
    float glow=exp(-edge*20.);
    float warp=.026*cos(9.*x-t+v*4.+layer);
    float threads=(v+warp)*19.;
    float filament=line(fract(threads)-.5,.1)*(1.-smoothstep(.18,.83,aa*19.));
    float pulse=cos(15.*x-t*1.43+3.2*v+layer)*.5+.5;
    float streak=pow(pulse,6.)*(.49+.51*spec);
    float detail=filament*(.3+.7*glow)*(.14+.22*pulse)+lip*(.41+.32*pulse)+glow*.17;
    float caustic=exp(-sq((v-.27-.19*cos(11.*x-t+layer))*11.))*streak;
    float scattered=spec*(.06+.14*streak)+.11*rim+.095*glow+.16*caustic;
    alpha=(.058+scattered+detail+.074*vFlash)*(.79+.31*uSound.y+.22*uSound.w);
    alpha*=mix(1.,.55,layer*.5);
    float brightness=clamp(.06+.4*lip+.28*spec+.17*rim+streak*.47+vFlash*.33,0.,1.);
    rgb=mix(ink*(.88-day*.32),shine,brightness*(1.-day*.57));
  }else if(uMesh.w>1.5) {
    float glint=.5+.5*cos(5.*vUV.z+2.*t);
    float crest=exp(-sq((vUV.y-.58)*19.));
    alpha=(.3*exp(-sq((vUV.y-.5)*3.))+.56*crest)*vUV.w*(.23+glint);
    rgb=mix(ink,shine,crest*.91)*(1.-day*.43);
    veil=max(veil,pocket*.75);
  }else{
    vec2 p=gl_PointCoord-.5;
    float d=length(p)*2.;
    float star=exp(-48.*d*d)+.26*exp(-5.*d*d);
    if(vUV.z>.88) star+=.38*exp(-60.*min(abs(p.x),abs(p.y)))*max(0.,1.-d);
    alpha=star*vUV.w*(1.15+uSound.z);
    rgb=mix(shine,ink,.24)*(1.02-day*.46);
  }
  alpha=clamp(alpha*veil*uTint.z*mix(1.,.57,uTint.y),0.,.94);
  outColor=vec4(rgb*alpha,alpha);
}`;
  function create(gl){
    const program=gl.createProgram();
    const compile=(kind,source)=>{
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      const error=gl.getShaderParameter(shader,gl.COMPILE_STATUS)?'':gl.getShaderInfoLog(shader)||'compile';
      if(!error)gl.attachShader(program,shader);
      gl.deleteShader(shader);
      if(error)throw Error(error);
    };
    try{
      compile(gl.VERTEX_SHADER,vertex);
      compile(gl.FRAGMENT_SHADER,fragment);
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'link');
    }catch(error){
      gl.deleteProgram(program);
      throw error;
    }
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    const stroke=gl.createVertexArray(),particles=gl.createBuffer();
    gl.bindVertexArray(stroke);
    gl.bindBuffer(gl.ARRAY_BUFFER,particles);
    gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,20,0);
    gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,1,gl.FLOAT,false,20,16);
    gl.bindVertexArray(null);
    const [view,sound,hand,pose,mesh,touch,tint,key,foil,copy,room,cue]=['View','Sound','Hand','Pose','Mesh','Touch[0]','Tint','Key','Foil','Copy','Space','Section'].map(name=>gl.getUniformLocation(program,'u'+name));
    return ({width,height,base,scale,time,levels,pointer,anchor,taps,day,quiet,amount,palette,quality,text,trail,space,section})=>{
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(view,width/height,base,scale,time);
      gl.uniform4fv(sound,levels);
      gl.uniform4fv(room,space);
      gl.uniform4fv(cue,section);
      gl.uniform4fv(hand,pointer);
      gl.uniform4fv(pose,anchor);
      gl.uniform3fv(touch,taps);
      gl.uniform4f(tint,+day,+quiet,amount,text[0]);
      gl.uniform2f(copy,text[1],text[2]);
      gl.uniform3fv(key,palette,0,3);
      gl.uniform3fv(foil,palette,3,3);
      const steps=quality<.8?144:214,bands=quality<.8?13:22,grains=quality<.8?182:384;
      gl.uniform4f(mesh,steps,bands,grains,4);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,(steps+1)*2,3);
      gl.uniform4f(mesh,steps,bands,grains,5);
      gl.drawArrays(gl.POINTS,0,section[1]>.001?(quality<.8?144:232):72);
      gl.uniform4f(mesh,steps,bands,grains,0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,(steps+1)*2,bands*3);
      if(taps[2]>0){
        gl.uniform4f(mesh,steps,bands,grains,2);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,290,3);
      }
      gl.uniform4f(mesh,steps,bands,grains,1);
      gl.drawArrays(gl.POINTS,0,grains+(taps[2]>0?144:0));
      if(trail.count){
        gl.bindVertexArray(stroke);
        gl.bufferData(gl.ARRAY_BUFFER,trail.data,gl.STREAM_DRAW,0,trail.count*5);
        gl.uniform4f(mesh,steps,bands,grains,3);
        gl.drawArrays(gl.POINTS,0,trail.count);
        gl.bindVertexArray(null);
      }
    };
  }
  window.DailySurface={create};
})();

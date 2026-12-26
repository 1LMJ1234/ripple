/* Field scenes share one WebGL surface, one LRU and the host audio clock.
   No field owns a timer or reads back a frame. Colours are linear radiance. */
(() => {
  'use strict';
  const fields=new Map();
  const library=`
    uniform float uSpectrum[64];
    uniform vec3 uFrame;
    const float TAU=6.28318530718;
    float sat(float f){return clamp(f,0.,1.);}
    float sq(float a){return a*a;}
    float fall(float d){return exp(-d*d);}
    float smoothLine(float d,float w){
      return 1.-smoothstep(w*.17,w+1.35/uResolution.y,abs(d));
    }
    float seed2(vec2 q){vec3 p=fract(q.xyx*vec3(.1031,.11369,.13787));
      p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    float value2(vec2 p){
      vec2 u=fract(p);u=u*u*(3.-2.*u);
      return textureLod(uGrain,(floor(p)+u+.5)/512.,0.).r;
    }
    const mat2 octave=mat2(1.61,1.24,-1.24,1.61);
    float fractal(vec2 p){
      float sum=value2(p)*.55;
      p=octave*p+13.27;sum+=value2(p)*.268;
      p=octave*p-7.56;sum+=value2(p)*.131;
      if(uQuality>.5)sum+=value2(octave*p+11.62)*.064;
      return sum;
    }
    // Antialiased pin lights with separate diffraction tails. The stars
    // stay in world coordinates, independent of the current render scale.
    vec3 starsAt(vec2 p,float cells,float abundance,float gain){
      vec2 cell=floor(p*cells);
      float f=seed2(cell+12.73);
      if(f>abundance)return vec3(0.);
      vec2 delta=fract(p*cells)-.16-.68*vec2(seed2(cell),seed2(cell+81.));
      float power=seed2(cell+33.);
      float width=max(.011+power*power*.042,.68*cells*2./uResolution.y);
      float distance=length(delta)/width;
      vec3 tint=mix(vec3(.43,.68,1.),vec3(1.,.78,.54),seed2(cell+77.));
      float point=fall(distance)*(.21+2.48*pow(power,6.))+.11*fall(distance*.28)*power;
      if(power>.925&&cells<27.){
        vec2 q=abs(delta);
        point+=.31*exp(-min(q.x,q.y)*155.-max(q.x,q.y)*12.);
      }
      return gain*tint*point*(.87+.13*cos(2.*uMotion.z+f*33.));
    }
    vec3 stars(vec2 p,float amount){
      vec3 sparse=starsAt(p,17.,.15*amount,.73);
      if(uQuality>.5)sparse+=starsAt(p+19.37,46.,.082*amount,.36);
      return sparse;
    }
    vec2 touchDelta(int i){
      vec2 q=gl_FragCoord.xy/uResolution-vec2(uWaves[i].x,1.-uWaves[i].y);
      return q*vec2(uResolution.x/uResolution.y,1.);
    }
    float pressure(float speed){
      float result=0.;
      for(int i=0;i<uWaveCount;i++){
        if(uWaves[i].w<=0.)continue;
        float age=uWaves[i].z,r=length(touchDelta(i));
        result+=fall((r-age*speed)/(.014+age*.029))*uWaves[i].w*(1.-exp(-age*19.))*exp(-age*1.48);
      }
      return min(1.,result);
    }
  `;
  const output=`
    void main(){
      vec2 screen=gl_FragCoord.xy/uResolution;
      vec2 uv=(2.*screen-1.)*vec2(uResolution.x/uResolution.y,1.);
      uv.x-=uFrame.z;
      vec3 c=max(vec3(0.),shade(uv));
      c*=mix(.68,1.27,clamp(uExposure,0.,1.));
      c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
      float vignette=1.-.27*dot(screen-.5,screen-.5);
      c=pow(c,vec3(.454545))*vignette;
      // Half a display step breaks up banding without temporal shimmer.
      c+=(seed2(gl_FragCoord.xy)-.5)/255.;
      outColor=vec4(max(c,vec3(0.))*uIntensity,1.);
    }
  `;
  window.SceneFields={
    add(id,speed,knobs,glsl){
      if(fields.has(id)||knobs.length>4)throw Error('Bad scene definition '+id);
      fields.set(id,{speed,knobs,glsl});
    },
    ids:()=>[...fields.keys()],
    library,
    get:id=>fields.get(id),
    source:id=>library+fields.get(id).glsl+output
  };
})();

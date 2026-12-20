/* Celestial Hall. One longitudinal coordinate system for masonry, stained
   glass, cast light and the mirrored floor. No independent animation clock. */
(() => {
  'use strict';
  const floorY=-4.35,first=5.5,span=8.2,bays=8;
  const apse=first-bays*span;
  const materials=Object.freeze({shaft:0,block:3,floor:2,inlay:4,brass:7,lantern:11,glass:8,rose:9,vault:10,skylight:12});
  function build(place,quality){
    const {shaft,block,floor,inlay,brass,lantern,glass,rose,vault,skylight}=materials;
    const length=21-apse,mid=(21+apse)*.5;
    place(0,floorY-.35,mid,38,.7,length,floor,.137);
    place(0,5.65,apse-.48,37,20,.92,rose,.83);
    function arch(count,rx,ry,z,thick,width,mat,seed,topGlass=false){
      for(let s=0;s<count;s++){
        const a=s*Math.PI/count,b=(s+1)*Math.PI/count;
        const x=rx*Math.cos(a),y=6.2+ry*Math.sin(a);
        const dx=rx*Math.cos(b)-x,dy=6.2+ry*Math.sin(b)-y;
        const tangent=Math.atan2(dy,dx);
        const type=topGlass && Math.abs((a+b)*.5-Math.PI*.5)<.144 ? skylight:mat;
        place(x+dx*.5,y+dy*.5,z,Math.hypot(dx,dy)+Math.min(.149,thick*.35),
          thick,width,type,seed+.011*s,0,0,tangent);
      }
    }
    // Continuous barrel vault closes behind the ribs. Longitudinal soffits
    // meet its lower spring line on each side of the nave.
    arch([15,23,33][quality],10.89,8.69,mid,.44,length,vault,.18,true);
    for(const side of [-1,1]){
      place(side*14.42,6.43,mid,7.5,.32,length,block,.2,side);
      place(side*17.94,.955,mid,.56,10.61,length,glass,.6,side);
      place(side*10.63,6.06,mid,1.8,.69,length,block,.26,side);
      place(side*10.04,5.76,mid,.73,.096,length,brass,.32,side);
      for(const x of [4.76,4.93,8.98])place(side*x,floorY+.004,mid,.052,.018,length,inlay,.47,side);
    }
    for(let i=0;i<=bays;i++){
      const z=first-i*span,id=.34+i*.07;
      // Suspended glass above the aisle. The brass stem terminates at the vault.
      const segments=Math.max(10,[14,21,29][quality]-2*Math.floor(i/2));
      arch(segments,10.57,8.275,z,.563,.82,block,id);
      if(quality>0&&i<(quality===1?3:6))arch(segments,10.24,7.96,z,.112,.53,brass,id);
      place(0,14.237,z,1.26,.65,1.344,brass,id);
      for(const side of [-1,1]){
        const x=side*10.59;
        if(i<7){
          const px=side*7.24,h=4.7+.34*i;
          place(px,(h+12.11)*.5,z,.051,12.11-h,.051,brass,id,side);
          place(px,h-.82,z,.264,1.64,.264,lantern,id,side);
          for(const y of [h,h-1.64])place(px,y,z,.407,.126,.407,brass,id,side);
        }
        const set=(height,w,h,d,mat,variation=0)=>place(x,height,z,w,h,d,mat,id+variation,side);
        set(-4.041,2.91,.618,2.83,block);
        set(-3.552,2.38,.363,2.34,block,.13);
        set(-3.271,2.04,.235,2.02,brass,.16);
        set(1.054,1.68,8.46,1.727,shaft,.21);
        set(5.23,2.02,.18,1.998,brass,.25);
        set(5.51,2.44,.392,2.47,block,.31);
        set(5.874,2.885,.338,2.722,block,.33);
        if(i<5&&quality>0){
          for(const direction of [-1,1]){
            place(x+direction*.76,1.025,z+.744,.24,8.22,.34,block,id,side);
          }
        }
        // Amber glazing sits above a cantilever and between two metal caps.
        place(side*9.41,-.325,z,1.26,.218,.721,block,id,side);
        place(side*9.018,.727,z,.28,1.791,.364,lantern,id,side);
        for(const y of [-.149,1.638])place(side*9.018,y,z,.554,.169,.611,brass,id,side);
        place(side*17.04,.995,z,1.43,10.77,1.21,block,id,side);
      }
    }
    for(let i=0;i<4;i++){
      place(0,floorY+.155+i*.31,apse+4.48-i*.64,15.51-i*1.76,.31,8.96-i*1.28,block,.62+.03*i);
    }
    for(const side of [-1,1]){
      place(side*7.321,4.88,apse+.19,1.27,18.28,1.12,block,.631,side);
      place(side*6.67,4.88,apse+.4,.136,18.12,.478,brass,.631,side);
    }
  }
  // The glass and airborne particles use the same window-space transform.
  const shafts=`
    vec2 westLight(){
      vec2 grad=vec2(.29+.086*sin(uSunPath.x),.23+.145*sin(uSunPath.y));
      // Angled glass throwing different parts of a rosette down the nave.
      grad+=vec2(.086,-.19)*uCrest+vec2(-.075,.21)*uStory.z+vec2(.018,-.08)*uStory.x;
      grad+=vec2(.032*uGroove.y,.058*uGroove.x);
      return grad;
    }
    vec2 eastLight(){
      return vec2(.38-.09*uCrest+.146*uStory.z,-.27+.07*sin(uSunPath.z)-.16*uStory.z);
    }
  `;
  const shader=`
    ${shafts}
    uniform float uDepthScale,uReflecting,uPolish;
    uniform sampler2D uMirror;
    uniform vec2 uViewport;
    const vec3 amberGlass=vec3(1.,.526,.236);
    const vec3 skylight=vec3(.885,.709,.495);
    const vec3 fresco=vec3(.157,.133,.127);
    float unit(float x){return clamp(x,0.,1.);}
    float halo(float x){return exp(-x*x);}
    float cellNoise(vec2 uv){
      vec2 cell=floor(uv),f=fract(uv);
      f=f*f*(3.-2.*f);
      return mix(mix(hash21(cell),hash21(cell+vec2(1,0)),f.x),
                 mix(hash21(cell+vec2(0,1)),hash21(cell+1.),f.x),f.y);
    }
    float vein(vec2 p){
      p=mat2(.61,-.795,.795,.61)*p;
      float a=cellNoise(p*.71);
      float b=cellNoise(2.56*p+2.4*a);
      float c=cellNoise(8.13*p+.74*b);
      float s=.61*a+.284*b+.119*c;
      return .07*a+.64*halo((s-.417)*53.)+.37*halo((s-.564)*92.);
    }
    float crossJoint(vec2 p){
      vec2 dist=abs(fract(p)-.5);
      float width=max(.0026,min(.031,fwidth(p.x)+fwidth(p.y)));
      return 1.-smoothstep(.001,.005+width,min(dist.x,dist.y));
    }
    // Lead tracery is evaluated in window space and remains continuous
    // through any camera or vault adjustment.
    vec3 roseWindow(vec2 p,vec3 stone){
      p=(p-vec2(0.,5.29))/5.913;
      float r=length(p),a=atan(p.y,p.x);
      if(r>1.16)return stone;
      float ray=cos(a*12.);
      float dahlia=cos(a*24.+1.47*uGroove.z);
      float petal=abs(1.32*r-.826)-.221-.161*ray;
      float lead=halo(petal*63.);
      float band=abs(fract(r*5.+.82)-.5);
      float framework=halo((r-.918)*74.)+halo((r-.301)*98.);
      vec3 jewel=mix(skylight,amberGlass,smoothstep(.46,.79,cos(a*6.)*.58+.53));
      // Lead stays fixed. The blue-green enamel filters the warm sun
      // one petal at a time, following the angle of the moving source.
      float caustic=.5+.5*cos(6.*a-4.2*uStory.y+6.7*uStory.z+.7*uGroove.y);
      float enamel=smoothstep(.31,.86,caustic)*smoothstep(.25,.43,r);
      vec3 glass=mix(jewel,vec3(.085,.421,.50),.27+.22*dahlia+.42*enamel);
      float gem=pow(unit(.45+.45*ray),2.)+.14;
      vec3 color=glass*(.62+1.28*gem)*(.77+.23*cos(r*65.));
      color*=.25+.75*smoothstep(.01,.073,band);
      color*=.074+.926*unit(1.-lead-framework);
      color*=mix(.63,1.12,caustic);
      color+=amberGlass*(1.54*halo((r-.988)*78.)+.94*halo((r-.338)*69.));
      color+=vec3(1.,.8,.49)*2.43*halo(r*6.);
      color=mix(color,stone,smoothstep(.995,1.034,r));
      color+=amberGlass*.46*halo((r-1.063)*61.);
      return color;
    }
    vec3 arcadeWindow(float bay,float height,vec3 stone){
      vec2 q=vec2(bay*4.1,height-.64);
      float pane=floor((q.x+1.05)/2.1);
      q.x-=pane*2.1;
      q.y+=abs(pane)*.74;
      float arch=max(abs(q.x)-.89,max(-q.y-2.76,length(vec2(q.x,max(0.,q.y-3.07)))-.9));
      if(arch>.07)return stone;
      float filigree=crossJoint(vec2(q.x*.83+q.y*.79,q.x*.83-q.y*.79));
      vec3 glass=mix(skylight,vec3(.59,.82,.97),.59+.32*sin(q.y*2.3+2.1*pane));
      glass=mix(glass,amberGlass,.69*smoothstep(.61,.82,sin(q.y*3.69+q.x*1.8)));
      vec3 lit=glass*(.295+.86*halo((q.y-1.41)*.52))*(1.-.73*filigree);
      lit*=.35+.65*smoothstep(.0,.12,abs(sin(q.y*1.9+.13)));
      return mix(lit,stone,smoothstep(-.076,.0,arch))+amberGlass*.083*halo(arch*23.);
    }
    float bayOffset(float z){return (fract((z-5.5)/8.2+.5)-.5)*8.2;}
    vec3 hall(vec3 n,vec3 view,float distanceToEye){
      vec3 p=vec3(vWorld.xy,vWorld.z/uDepthScale);
      float bay=bayOffset(p.z);
      float columnDistance=length(vec2(abs(p.x)-10.59,bay));
      float lampDistance=length(vec3(abs(p.x)-9.018,max(0.,abs(p.y-.735)-.73),bay));
      // The same oblique window ray intersects the air, column and floor.
      vec2 grad=westLight();
      vec2 paneHit=p.yz+grad*(p.x+17.6);
      float casement=bayOffset(paneHit.y+4.1);
      float projection=halo((paneHit.x-3.17)*.82)*halo(casement*.66);
      float facing=unit(dot(n,normalize(vec3(-.81,.43+grad.x,.16+grad.y))));
      float height=unit((p.y+4.35)/16.);
      float rim=pow(1.-unit(dot(n,view)),3.);
      float light=clamp(uIntensity,.0,1.46)*.945;
      vec3 tint=mix(fresco,uCold,.076);
      vec3 sky=mix(skylight,uCold,.103);
      vec3 warm=mix(amberGlass,uAccent,.118);
      float ceiling=halo((abs(p.x)-4.)*.14);
      vec2 st=abs(n.x)>.65?p.zy:abs(n.y)>.72?p.xz:p.xy;
      float grain=cellNoise(st*6.31);
      float patina=.85+.18*grain+.22*cellNoise(st*.68);
      float hairline=vein(st*1.47)*uDetail;
      float ao=.39+.61*smoothstep(-4.45,-2.56,p.y);
      float lan=1./(1.+lampDistance*lampDistance*1.67);
      float highlight=pow(unit(dot(n,normalize(vec3(.31+.1*sin(uSunPath.z),.77,-.63)+view))),35.);
      float gutter=.23+.77*halo((abs(bay)-3.75)*.58);
      vec3 stone=tint*patina*(.041+.227*facing+.11*height+.18*rim+.058*hairline)*ao;
      stone+=sky*.079*highlight;
      vec3 color=stone;
      if(typeMask(0.)>.5){
        float flute=sin((vLocal.x+vLocal.z)*27.);
        color*=.89+.136*flute*uDetail;
        float seam=abs(abs(p.y-1.07)-3.82);
        color+=warm*halo(seam*28.)*.144;
        color+=sky*pow(.5+.5*flute,7.)*(.041+.096*projection)*height;
      }else if(typeMask(2.)>.5&&n.y>.5){
        vec2 tile=p.xz*vec2(.369,.245)+vec2(.0,.137);
        float cut=crossJoint(tile);
        float pool=halo((abs(p.x)-5.9)*.368)*gutter;
        float shadow=halo(columnDistance*.38);
        vec3 spec=vec3(.0);
        if(uPolish>.5 && uReflecting<.5){
          vec2 sampleAt=gl_FragCoord.xy/uViewport;
          float blur=1.+smoothstep(13.,43.,distanceToEye);
          sampleAt+=vec2(grain-.5,.42*hairline)*blur*.0022;
          vec2 e=vec2(1.21,2.17)*blur/uViewport;
          spec=texture(uMirror,sampleAt).rgb*.4;
          spec+=texture(uMirror,sampleAt+e).rgb*.2;
          spec+=texture(uMirror,sampleAt-e).rgb*.2;
          spec+=texture(uMirror,sampleAt+vec2(.0,e.y*.79)).rgb*.2;
          spec=spec*spec*1.47;
        }
        float center=halo(p.x*.19);
        color=vec3(.017,.028,.049)*patina*(.77+.14*center+.32*hairline);
        color+=sky*(.074*pool+.034*center);
        color+=warm*.14*halo((abs(p.x)-8.41)*.83)*halo(bay*.422);
        color*=1.-.76*shadow;
        color+=spec*(.237+.47*rim)*(.91+.17*patina);
        color*=1.-.68*cut;
        color+=sky*.022*halo((abs(p.x)-4.84)*4.9);
        if(uRipple.z>=.0){
          float delta=length(vWorld.xz-uRipple.xy)-uRipple.z*10.7;
          float ripple=halo(delta/(.29+.16*uRipple.z))*exp(-uRipple.z*.875)*uRipple.w;
          color+=warm*ripple*.54;
        }
        color+=warm*.063*halo((abs(p.x)-8.41)*.78)*halo(bay*.39);
      }else if(typeMask(4.)+typeMask(7.)>.5){
        color=warm*(.118+.52*facing+.76*rim+.92*highlight)*1.23;
        color*=.83+.26*grain;
        // Travel along the brass inlay in depth, returning in the facing
        // aisle on the next refrain. Reflection uses the same world point.
        float front=mix(-58.,9.,uStory.y)+2.1*uGroove.x;
        float rail=halo((p.z-front)*.193)*smoothstep(.0,.5,uStory.y)
            +halo((p.z-10.+71.*uStory.z)*.196)*smoothstep(.0,.34,uStory.z);
        color+=warm*rail*(.18+.78*rim)*(.61+.39*grain);
      }else if(typeMask(8.)>.5){
        color=arcadeWindow(bayOffset(p.z+4.1)/4.1,p.y,stone);
      }else if(typeMask(9.)>.5){
        color=roseWindow(p.xy,stone)*1.05;
      }else if(typeMask(10.)>.5){
        float theta=atan(p.y-6.2,p.x);
        float panels=crossJoint(vec2(theta*4.21,p.z*.46));
        color=stone*(.92-.41*panels);
        color+=sky*(.10+.062*halo(casement*.57))*ceiling*gutter;
      }else if(typeMask(11.)>.5){
        color=warm*(1.25+.56*halo((p.y-.72)*1.9));
        color*=.41+.59*smoothstep(.02,.081,abs(sin(p.y*5.4+.91)));
      }else if(typeMask(12.)>.5){
        float panels=crossJoint(vec2(p.x*1.96,p.z*1.21));
        color=sky*(.391+.426*gutter)*(1.-.7*panels);
      }else{
        color*=.91+.14*hairline;
      }
      if(uCrest>.001){
        // The leadwork and its projected petals stay registered in world
        // space, including the specular pass for the polished stone.
        float bayOpen=smoothstep(.0,.7,uCrest-.18*smoothstep(0.,46.,-p.z));
        vec2 pane=vec2((abs(p.x)-5.7)*.22,casement*.26);
        float a=atan(pane.y,pane.x),r=length(pane);
        float lace=cos(8.*a+.18*sin(3.*a)+.78*uGroove.z);
        float petal=.64+.25*lace;
        float edge=halo((r-petal)*26.);
        float glass=(1.-smoothstep(petal-.032,petal+.024,r))*(1.-.83*edge);
        vec3 gold=vec3(.94,.55,.211),blue=vec3(.104,.235,.254);
        vec3 hue=mix(blue,gold,smoothstep(-.5,.7,cos(4.*a)));
        float sideLit=halo((p.y-2.1+casement*.65)*.29);
        color+=bayOpen*(typeMask(2.)*(hue*(.09+.29*glass)*halo(r*.95)+edge*warm*.155)
            +typeMask(0.)*sideLit*(.11+.08*facing)*mix(sky,gold,.65));
        if(typeMask(8.)+typeMask(9.)>.5)
          color=mix(color,color*mix(vec3(.52,.86,1.1),vec3(1.33,.96,.73),.5+.5*sin(p.y*1.6+p.x*.85)),bayOpen);
        if(typeMask(10.)>.5){
          float inlay=halo((abs(bay)-3.74)*4.)+.6*halo((abs(p.x)-4.4)*7.);
          color+=gold*(.29*inlay+.064*height)*bayOpen;
        }
      }
      // Cast a pair of windows on the actual surfaces. A ray from the
      // window to the floor can be blocked by a pier in this or the next bay.
      if(uStory.x+uStory.y>.001 && (typeMask(2.)+typeMask(0.)+typeMask(4.)>.5)){
        for(int side=0;side<2;side++){
          float mirror=side==0?1.:-1.;
          float panel=side==0?uStory.y:uStory.z;
          float aperture=side==0?uStory.x:uStory.z;
          vec2 incline=vec2(.325+.151*panel,.20*mirror-.22*panel);
          float dist=17.6+mirror*p.x;
          incline+=vec2(.046*uGroove.y,.082*uGroove.x*mirror);
          vec2 hit=p.yz+incline*dist;
          vec2 flower=vec2((hit.x-3.17)*.39,bayOffset(hit.y+4.1)*.307);
          float r=length(flower),a=atan(flower.y,flower.x+.0001);
          float petals=.72+.148*cos(8.*a);
          float tracery=abs(sin(4.*a))*r;
          float bars=smoothstep(.008,.043,tracery)*smoothstep(.008,.037,abs(r-petals));
          float disc=1.-smoothstep(.88,.94,r);
          float radius=abs(bayOffset(p.z+incline.y*(p.x*mirror+10.59)));
          float direct=mix(smoothstep(.59,.96,radius),1.,max(typeMask(0.),1.-smoothstep(6.,7.2,dist)));
          vec3 paneColor=mix(vec3(.053,.266,.315),vec3(1.,.5,.139),
            smoothstep(.035,.16,sin(3.*a+mirror)*.37+cos(9.*r)));
          float pool=direct*(disc*(.12+.86*bars)+.135*halo(r*1.16));
          float follow=(.30*aperture+.23*panel+.36*uStory.w*panel)*(.9-.45*hairline);
          color+=paneColor*pool*follow;
        }
      }
      color+=warm*lan*.36;
      color+=sky*.26*projection*(.32+.68*facing)*(.58+.42*halo((abs(casement)-.6)*5.));
      color+=sky*.047*gutter*height;
      float glow=halo((p.z+60.)*.11)*halo(p.x*.168);
      color+=warm*glow*.081;
      float fog=1.-exp(-max(.0,distanceToEye-12.)*.012);
      color=mix(color,vec3(.085,.062,.056),fog*.61);
      // Each narrow sunbeam is a bundle of parallel rays through a real
      // window. Integrate only up to the first visible surface on this ray.
      if(uReflecting<.5){
        float shaft=.0;
        vec3 eye=vec3(uCamera.xy,uCamera.z/uDepthScale);
        vec2 a=eye.yz+grad*(eye.x+17.6);
        vec2 line=p.yz+grad*(p.x+17.6)-a;
        float denom=max(.0001,dot(line,line));
        for(int i=0;i<4;i++){
          vec2 origin=vec2(3.17,1.4-8.2*float(i));
          float f=dot(origin-a,line)/denom;
          vec2 offset=a+line*f-origin;
          float contact=smoothstep(.0,.14,f)*smoothstep(-.067,.089,1.-f);
          float lightX=mix(eye.x,p.x,unit(f));
          float reach=halo((lightX+7.6)*.061);
          float pane=.49+.36*halo((offset.x+.5)*4.)+.34*halo((offset.x-.41)*5.);
          float scatter=halo(offset.x*.97)*halo(offset.y*.68)*pane;
          // Each mullion casts its own thin seam through the dust.
          float opening=smoothstep(.024,.84,uCrest+.16*uStory.x-.05*float(i));
          float grille=halo((abs(offset.y)-.39)*9.)+.52*halo((abs(offset.x)-.49)*8.);
          shaft+=scatter*contact*reach*(.87+.44*opening+.37*opening*grille);
        }
        // Shape the light in the air as well as on the stone. The back
        // window otherwise vanishes in white as four shafts overlap.
        float inward=halo((p.z+60.)*.22)*halo((p.y-5.29)*.125)*halo(p.x*.17);
        color+=sky*shaft*(.224-.184*inward);
        if(uCrest>.001){
          // Fan through the opposite arcade. Clip each ray to the visible
          // surface so the lit aisle is interrupted by the stone columns.
          vec2 g=eastLight();
          vec2 start=eye.yz+g*(17.6-eye.x),ray=p.yz+g*(17.6-p.x)-start;
          for(int i=0;i<4;i++){
            vec2 origin=vec2(3.17,1.4-8.2*float(i));
            float f=dot(origin-start,ray)/max(.0001,dot(ray,ray));
            vec2 off=start+f*ray-origin;
            float mask=smoothstep(0.,.12,f)*(1.-smoothstep(.91,1.06,f));
            float panes=.43+.57*halo((abs(off.x)-.47)*5.);
            color+=mask*smoothstep(.12,.88,uCrest)*halo(off.x*.94)*halo(off.y*.69)*panes*
              mix(vec3(.243,.131,.057),vec3(.056,.141,.249),smoothstep(-.6,.56,off.y));
          }
        }
      }
      float bright=typeMask(11.)+.6*typeMask(12.)+.64*typeMask(8.)+typeMask(9.);
      color*=.112+.93*light;
      // Contrast is applied before tone mapping, preserving the clear lamp
      // cores while leaving the unlit side of each stone pier cool.
      color*=mix(vec3(.52,.6,.78),vec3(1.,1.,1.),unit(lan*1.6+bright));
      color*=1.+bright*.45;
      color=max(vec3(0.),color);
      color=clamp((color*(2.51*color+.03))/(color*(2.43*color+.59)+.14),0.,1.);
      return pow(max(color,vec3(0.)),vec3(.52));
    }
  `;
  // A mirrored camera clips at the same floor as the real one. Copy just the
  // lower-resolution viewport before clearing it for the main draw. No extra
  // framebuffer, render context or CPU readback is needed.
  function mirrorView(view){
    const v=new Float32Array(view);
    for(let row=0;row<3;row++){
      v[4+row]=-view[4+row];
      v[12+row]=view[12+row]+2*floorY*view[4+row];
    }
    return v;
  }
  class Floor {
    constructor(gl){
      this.gl=gl;
      this.texture=gl.createTexture();
      this.width=this.height=0;
      gl.bindTexture(gl.TEXTURE_2D,this.texture);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    }
    draw({width,height,view,camera,uniforms,quality,render}){
      const gl=this.gl;
      const scale=Math.min(quality===2?.42:.29,760/width,480/height);
      const w=Math.max(2,Math.floor(width*scale)),h=Math.max(2,Math.floor(height*scale));
      gl.bindTexture(gl.TEXTURE_2D,this.texture);
      if(w!==this.width||h!==this.height){
        this.width=w;this.height=h;
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      }
      gl.viewport(0,0,w,h);
      gl.uniform1f(uniforms.uReflecting,1);
      gl.uniformMatrix4fv(uniforms.uView,false,mirrorView(view));
      gl.uniform3f(uniforms.uCamera,camera[0],2*floorY-camera[1],camera[2]);
      try{
        render();
        gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);
      }finally{
        gl.viewport(0,0,width,height);
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.uniform1f(uniforms.uReflecting,0);
        gl.uniformMatrix4fv(uniforms.uView,false,view);
        gl.uniform3fv(uniforms.uCamera,camera);
      }
    }
    destroy(){
      if(this.texture)this.gl.deleteTexture(this.texture);
      this.texture=null;
      this.width=this.height=0;
    }
  }
  function floorPoint(u,v,view,projection,eye,depth){
    const a=(2*u-1)/projection[0],b=(1-2*v)/projection[5];
    const dir=i=>view[i]*a+view[i+1]*b-view[i+2];
    const distance=(eye[1]-floorY)/Math.max(.01,-dir(4));
    // A tap on the rose window sends a pulse outwards from the altar.
    const bound=(eye[2]-(apse+6.4)*depth)/Math.max(.001,-dir(8));
    const t=Math.min(distance,bound);
    const x=eye[0]+t*dir(0),z=eye[2]+t*dir(8);
    return [Math.max(-16.9,Math.min(16.9,x)),z];
  }
  const api={build,materials,mirrorView,floorPoint,Floor,shader,shafts,apse,span,floorY};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.Sanctum=api;
})();

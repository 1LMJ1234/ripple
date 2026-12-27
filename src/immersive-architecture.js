(function(root){
  'use strict';
  root.ImmersiveScenes.register(function({physics,clamp,mix,curve,fade,fract,seeded,hash,field,noise,pixels,colors,
      lineFill,down,across,radial,rect,roundBox,oval,path,shape,stroke,shine,plate,grain,glint,cast}){
    const {sin,cos,pow,abs,sqrt,hypot,min,max,round,floor,ceil,exp,atan2,PI}=Math,TWO=PI*2;
    // The gate consists of two independent, lit basalt leaves. Ripples sample
    // the already-composed upper scene, never the caption or UI layers.
    let air;
    const stone=pixels(384,384,(d,i,x,y)=>{
      const a=x/59+.48*field(x/59,y/115),b=y/116;
      const cracks=abs(field(a,b)+.18*field(3*a,4*b)+.06*field(x/4,y/6)-.55);
      const v=noise(x/17,y/24)*27+field(a,b)*16+7*hash(i)-12
        +7*field(x/1.6,y/3.2)-21*exp(-cracks*74)+10*exp(-abs(cracks-.038)*53);
      d[i]=v;d[i+1]=v+.8;d[i+2]=v*1.07+2;
    });
    const skyClouds=pixels(512,312,(d,i,x,y)=>{
      const value=70+noise(x/117,y/9+2*field(x/64,y/45))*118+hash(i)*39;
      d[i]=value;d[i+1]=value*.88;d[i+2]=value*.77;
    });
    function drift(){
      if(!air)air=plate(684,240,(c,w,h)=>{
        const rng=seeded(34);
        for(let i=0;i<128;i++){
          const x=(rng()-.5)*w*.65+w/2,m=(x-w/2)/w;
          const y=h*(.55+m*m*.86+(rng()-.5)*.26);
          const z=(.25+.75*rng())*(1-m*m*5);
          shine(c,x,y,52+45*z,'#c6b5ac13',.4+.39*rng());
        }
      });
      return air;
    }
    function masonry(w,h,sign){
      return plate(w,h,(c)=>{
        const rng=seeded(sign>0?4857:231);
        const edge=84;
        c.fillStyle='#18171a';c.fillRect(0,0,w,h);
        for(let right=w-edge;right>-20;){
          const span=85+rng()*180;
          for(let y=-rng()*300;y<h;){
            const high=250+rng()*510;
            const tilt=rng()*25;
            c.save();
            shape(c,[right-span+1,y+tilt,right-1,y,right-1,y+high-1,right-span+1,y+high+tilt-1],'#101015');
            c.clip();
            c.translate(right,y);
            c.scale(-1,1);
            const tex=c.createPattern(stone(),'repeat');
            rect(c,0,0,span,high+tilt,tex);
            rect(c,0,0,span,high+tilt,across(c,0,span,'#00000090','#1c1b2124','#00000055'));
            c.globalAlpha=.28+.34*rng();
            stroke(c,[2,0,2,high],'#776057',1.6);
            for(let i=0;i<34;i++){
              const x=span*rng(),v=rng()*high;
              stroke(c,[x,v,x-.9+rng()*1.8,v+30+90*rng()],rng()<.5?'#85726945':'#120f1782',rng()*1.4);
            }
            c.restore();
            y+=high;
          }
          right-=span;
        }
        for(let j=0;j<9;j++){
          const x=w-edge+edge*pow(j/9,.72),x1=w-edge+edge*pow((j+1)/9,.72);
          c.save();c.translate(x,0);
          rect(c,0,0,x1-x+1,h,c.createPattern(stone(),'repeat'));
          rect(c,0,0,x1-x+1,h,across(c,0,x1-x,'#251714d2','#532c1f78','#341910ad'));
          for(let y=rng()*100;y<h;y+=60+rng()*210){
            const offset=(1-y/h)*.7*(x1-x);
            stroke(c,[0,y-offset,x1-x,y],'#100e13cf',1.8);
          }
          for(let n=0;n<160;n++){
            const y=rng()*h;
            rect(c,rng()*(x1-x),y,rng()*1.8,rng()*4+.25,'#ff955421');
          }
          rect(c,0,0,j===0?2:1,h,j===0?'#cf6a3aa2':'#ec7c3769');
          c.restore();
        }
        rect(c,w-edge,0,edge,h,down(c,0,h,'#300e0017','#88301938','#22171bac'));
        rect(c,w-1.2,0,1.2,h,'#ffc7847f');
        rect(c,0,0,w,h,across(c,0,w,'#09080c87','#241c1916','#150e1106'));
        grain(c,0,0,w,h,.35);
      });
    }
    function sunGate(w,h){
      const x=w*.5,base=round(h*.683),radius=min(h*.304,w*.313);
      const leaf=w*.51+88;
      const left=masonry(leaf,base,-1),right=masonry(leaf,base,1);
      const upper=plate(w,base,()=>{}),scene=upper.getContext("2d");
      const clouds=skyClouds();
      const mist=drift(),stepPaint=stone();
      function sky(c,cx,cy,rad,t,energy){
        const tone=clamp(energy)*.48;
        rect(c,0,0,w,base+1,down(c,0,base,'#301d27','#983d2e','#4b2d2d','#574244'));
        shine(c,cx,cy,rad*1.69,'#ff601bbd');
        shine(c,cx,cy,rad*1.15,'#ffa042d7');
        c.save();c.beginPath();c.arc(cx,cy,rad,0,TWO);c.clip();
        const hot=down(c,cy-rad,2*rad,'#ffad44','#ff8d31','#f14b1b','#c5371e','#71302b');
        rect(c,cx-rad,cy-rad,2*rad,2*rad,hot);
        c.globalCompositeOperation='overlay';c.globalAlpha=.36;
        const drift=t*.0012;
        c.drawImage(clouds,(.29+.14*sin(drift))*512,0,258,312,cx-rad,cy-rad,rad*2,rad*2);
        c.restore();
        c.save();c.globalAlpha=.18+tone*.16;
        shine(c,cx,cy-rad*.7,rad*1.2,'#ffd16aab');c.restore();
        rect(c,0,base*.42,w,base*.58,down(c,base*.42,base*.58,'#4a222300','#5b373c4a','#695057ba'));
      }
      function ripples(c,t,z,opening,verse,solar,q){
        const rows=q===0?71:q===1?107:137,sea=h-base,offset={};
        rect(c,0,base,w,sea,'#19161b');
        c.save();c.translate(0,base);c.scale(1,-1);
        c.globalAlpha=.90;
        for(let i=0;i<rows;i++){
          const y=sea*i/rows,band=sea/rows;
          const {dx,dy}=physics.surface(y,sea,t,.93+.22*z,offset);
          const sample=clamp(base-y-band+dy,0,base-band);
          const edge=abs(dx);
          c.drawImage(upper,0,sample,w,band,dx-edge,-y-band,w+2*edge,band+.30);
          // Only strips with line of sight through the stone aperture receive
          // direct specular light. The side walls remain in shade.
          const chord=solar.r**2-(sample-solar.y)**2;
          if(chord>0&&offset.shine>.59){
            const half=min(opening,sqrt(chord));
            c.globalAlpha=.17*offset.shine;
            const l=solar.x-half+dx,r=solar.x+half+dx;
            rect(c,l,-y-band,r-l,band,across(c,l,r-l,'#ffc77b00','#ffc779ae','#ffe5ad','#ffc77b00'));
            c.globalAlpha=.90;
          }
        }
        c.restore();
        rect(c,0,base,w,sea,down(c,base,sea,'#b69a8339','#2a20232a','#170f1949','#09080fe1'));
        shine(c,x,base+13,opening*1.73,'#e1652992',.44);
        c.save();c.globalCompositeOperation='screen';
        const rng=seeded(7894);
        for(let i=0;i<(q===0?95:244);i++){
          const u=rng(),frac=(u+t*.015) % 1,depth=frac*frac,yy=base+depth*sea;
          const side=(rng()-.5)*2,xx=x+side*(opening+180*depth);
          const length=(9+rng()*55)*(depth+.18);
          c.globalAlpha=(1-depth*.4)*(.12+.1*cos(t*1.8+i*133))*clamp(1.2-abs(side));
          stroke(c,[xx-length,yy,xx,yy+depth*.53,xx+length*.7,yy-.2],'#ff9a50',.6+1.35*depth);
        }
        c.restore();
        function plank(p){return base+sea*1.88/max(.6,p);}
        const walk=z*1.25;
        for(let i=23;i>=0;i--){
          const k=i+1.46-walk,y=plank(k),far=plank(k+1),front=y-(y-far)*.14;
          const wide=min(w*.21,h*.282),a=wide*(front-base)/sea,b=wide*(far-base)/sea;
          if(far>=h)continue;
          const lip=min(13,(front-far)*.27);
          oval(c,x+2,front+lip,a*1.04,max(1,lip*1.37),'#110911a2');
          rect(c,x-a,front-.7,a*2,lip+1.25,down(c,front,lip,'#26171a','#09090e'));
          c.save();
          shape(c,[x-b,far,x+b,far,x+a,front,x-a,front],'#17181e');c.clip();
          c.translate(x-a,far);c.scale(1,.3);
          rect(c,0,0,a*2,4*(front-far),c.createPattern(stepPaint,'repeat'));c.restore();
          // Map each sung syllable onto a real tread, along the vanishing line.
          const wave=verse.level*exp(-pow((i-.5-verse.travel*14)*.83,2));
          const warmth=clamp(.4+.27*cos(i*.12+t*.38)+.69*wave);
          c.save();c.globalAlpha=warmth;
          shape(c,[x-b,far,x+b,far,x+a,front,x-a,front],
            across(c,x-a,2*a,'#6a341a60','#f1883ad2','#7b441c74'));
          c.restore();
          stroke(c,[x-b,far,x+b,far],'#ff995ca0',.7);
          if(wave>.035){
            c.save();c.globalAlpha=wave;
            shine(c,x+2*a*(verse.x-.5),far,a*.95,'#ffb64ee0',.19);
            stroke(c,[x-b,far,x+b,far],'#ffe4ac',1.02+.94*wave);c.restore();
          }
          stroke(c,[x-a,front,x+a,front],'#170d1190',1);
          for(let n=0;n<15;n++){
            const m=hash(i*9+n),t=hash(i*221+n),ww=mix(a,b,t);
            rect(c,x+(m-.5)*ww,mix(front,far,t),ww*.16,1,'#ffb67718');
          }
        }
      }
      return {draw(c,r){
        const dst=c;c=scene;
        const {time:t,hand,crest,bass,cue}=r;const z=hand.pressure;
        const shift=(hand.x-.5)*hand.strength*12;
        const cy=min(base-radius-26,h*.328)+20*(1-crest)-z*12;
        const gap=radius*(.706+.22*crest+.046*sin(t*.23)+.17*z+.043*cue.bow);
        const solar={x:x+shift*.33,y:cy,r:radius*(1+.058*z)};
        sky(c,solar.x,solar.y,solar.r,t,crest);
        c.drawImage(left,x+shift-gap-leaf,0,leaf,base+.38);
        c.save();c.translate(x+shift+gap,0);c.scale(-1,1);
        c.drawImage(right,-leaf,0,leaf,base+.38);c.restore();
        for(const sign of [-1,1]){
          const edge=x+shift+sign*gap;
          shine(c,edge,cy*.8,112,'#ff793326',2.05);
          shine(c,edge,base-7,92,'#fa8a443a',.42);
          if(cue.level>.01){
            c.save();c.globalAlpha=cue.level*(.56+sign*(cue.x-.5));
            shine(c,edge,base-(base-74)*cue.travel,89,'#ffac4be3',1.76);c.restore();
          }
        }
        c=dst;c.drawImage(upper,0,0,w,base+1);
        ripples(c,t,z,gap,cue,solar,r.quality);
        c.save();c.globalAlpha=.23+clamp(bass)*.11;c.globalCompositeOperation='screen';
        for(let i=0;i<6;i++){
          const sign=i%2?1:-1,off=gap+w*.117*floor(i/2)+54*sin(i*1.7+t*.1);
          const ww=w*.44+145;
          c.drawImage(mist,x+off*sign-ww*.5,base-162-32*cos(i+t*.15),ww,248+62*sin(i*2.2+t*.17));
        }
        c.restore();
        shine(c,x,base-10,radius*2,'#ffbd7d44',.06);
        for(let i=0;i<47*r.detail;i++){
          const y=h*fract(hash(65*i)-.016*t);
          const xx=(i%2?1:-1)*(gap+hash(i*37)*w*.32);
          oval(c,x+xx+12*cos(i+t*.7),y,.6+hash(i*91),.67,i%2?'#ffb5725c':'#f1d4b05c');
        }
        rect(c,0,0,w,h,radial(c,x,cy,h*.97,'#05070b00','#1c090804','#04080eb5'));
      }};
    }

    // A displaced sheet, evaluated in world coordinates. Derivatives of the
    // same surface give continuous normals between each magnetic peak.
    const ferroVertex=`#version 300 es
    precision highp float;
    layout(location=0) in vec2 sheet;
    uniform bool beads;
    uniform vec4 drops[16];
    uniform vec4 note; // glyph x, position in line, voice, attack
    uniform vec4 flow; // seconds, bass, passage, aspect
    uniform vec4 hand; // world x,z, strength, sharpness
    uniform float mirror;
    out vec3 normal;
    out vec3 eye;
    out vec3 spot;
    const vec3 origin=vec3(0.,1.44,5.3);
    vec4 projectPoint(vec3 pos){
      vec3 rel=pos-origin;
      float depth=-.9798*rel.z-.2*rel.y;
      float lens=3.26*min(1.,flow.w*.91+.22);
      return vec4(lens*rel.x/flow.w,(.9798*rel.y-.2*rel.z)*lens,1.0588*depth-.8235,depth);
    }
    void main(){
      if(beads){
        // Actual sphere geometry in the same depth buffer as the liquid.
        // The sheet can hide a bead or its image below the contact plane.
        int n=gl_VertexID/6,k=gl_VertexID%6;
        float u=float(n%18+((k==1||k==2||k==4)?1:0))*6.28318530718/18.;
        float v=float(n/18+((k==2||k==4||k==5)?1:0))*3.14159265359/12.;
        normal=vec3(cos(u)*sin(v),cos(v),sin(u)*sin(v));
        vec4 drop=drops[gl_InstanceID];
        vec3 original=drop.xyz+normal*drop.w;
        eye=origin-original;
        spot=original*vec3(1.,mirror,1.);
        gl_Position=projectPoint(spot);
        return;
      }
      float t=flow.x;
      vec2 p=sheet;
      vec2 grid=p/vec2(.759,.62);
      float sum=0.;vec2 grad=vec2(0.);
      vec2 cell=floor(grid+.5);
      for(int iz=-1;iz<=1;iz++){
        float j=cell.y+float(iz);
        float phase=mod(j,2.);
        float column=floor(grid.x+.5-phase*.5)+phase*.5;
        for(int ix=-1;ix<=1;ix++){
          float i=column+float(ix);
          float seed=fract(sin(17.41*i+3.2*j)*4137.521);
          float wave=.5+.5*cos(.88*t+1.33*i-j*1.5+seed*.94);
          vec2 site=vec2(i*.759,j*.62)+vec2(.052*sin(t*.61+j*2.7),.056*cos(t*.47+i*2.13));
          float ridge=exp(-.185*pow(abs(site.x+.41+.47*sin(t*.48)),2.)-.37*site.y*site.y);
          float main=exp(-1.83*dot(site+vec2(.74,0.),site+vec2(.74,0.)));
          float delta=dot(site-hand.xy,site-hand.xy);
          float touch=hand.z*exp(-1.85*delta);
          site+=.24*touch*(hand.xy-site);
          float height=(.25+.49*seed+.15*wave+.37*flow.y+.18*flow.z)*ridge;
          height+=main*(.31+.2*wave)+.62*touch;
          // The neighboring peaks feed the raised center of the field.
          height=max(.004,height-.075*hand.z*exp(-.73*delta));
          // A passing attraction field lifts actual tips and their reflections.
          vec2 diff=site-vec2(note.x,.6*note.y-.3);
          height+=.44*note.w*exp(-2.1*dot(diff,diff));
          height*=max(.23,hand.w);
          vec2 d=p-site;
          float rad=length(vec3(d,.026));
          float power=4.11+hand.w*.48;
          float weight=height*exp(-(rad-.026)*power);
          sum+=weight;grad-=d*(power*weight/rad);
        }
      }
      float wave=sin(4.*p.y+1.7*t)*.018+sin(p.x*2.+p.y*3.1+t)*.015;
      grad+=vec2(.03*cos(p.x*2.+p.y*3.1+t),.072*cos(4.*p.y+1.7*t)+.046*cos(p.x*2.+p.y*3.1+t));
      float x=clamp((p.y-1.07)/.56,0.,1.);
      float taper=1.-x*x*(3.-2.*x);
      float wet=sum+wave+.038;
      grad*=taper;
      grad.y-=wet*x*(1.-x)*10.714;
      vec3 pos=vec3(p.x,wet*taper*mirror,p.y);
      gl_Position=projectPoint(pos);
      normal=vec3(-grad.x,1.,-grad.y);eye=origin-vec3(p.x,sum+wave+.03,p.y);
      spot=pos;
    }`;
    const ferroFragment=`#version 300 es
    precision highp float;
    in vec3 normal;
    in vec3 eye;
    in vec3 spot;
    uniform vec4 flow;
    uniform float mirror;
    uniform float shine;
    uniform bool beads;
    uniform vec4 note;
    out vec4 color;
    float band(float d,float width){
      float sum=width+.36*fwidth(d);
      return width/sum*exp(-abs(d)/sum);
    }
    void main(){
      vec3 n=normalize(normal),v=normalize(eye);
      float nv=clamp(dot(n,v),0.,1.);
      vec3 r=reflect(-v,n);
      float edge=1.-nv;
      float f=pow(edge,3.);
      float t=.39*flow.x;
      float top=band(r.y-.05+.15*r.x+.12*sin(t)*r.z,.017);
      float soft=band(r.y+.18+.2*r.x,.054);
      float side=band(r.x+.46+.31*r.z,.017)*smoothstep(-.4,.36,r.y);
      float key=band(r.y+.34*r.x-.59-.07*cos(t),.012)*smoothstep(.01,.55,r.x);
      float floor=band(r.y+.36,.019)*smoothstep(-.45,.51,r.x);
      vec3 bright=vec3(1.,.74,.46),back=vec3(1.,.84,.65),cool=vec3(.69,.78,.9);
      vec3 enamel=vec3(.006,.005,.004)+smoothstep(-.55,.86,r.y)*vec3(.013,.013,.019);
      vec3 spec=back*(top*2.15+soft*.18)+bright*(3.3*key+floor*.63)+cool*side*1.23;
      spec+=bright*(.96*band(r.z+.6,.038)*smoothstep(.1,.9,-r.x));
      spec+=f*(1.45*bright+.26*cool);
      spec+=.044*pow(abs(r.z),3.)*vec3(.86,.94,1.);
      if(beads){
        // The lamp is shared with the ridges, but its angular width broadens
        // on a small convex drop. A cool fill separates its shadow edge.
        float emitter=max(0.,dot(r,normalize(vec3(-.47,.71,.53))));
        spec+=bright*(1.84*pow(emitter,16.)+.26*max(0.,r.y))+cool*.31*band(r.x-.65,.127);
      }
      float lit=smoothstep(.006,.29,abs(spot.y));
      float phoneme=note.z*(1.-smoothstep(.02,.74,abs(spot.x-note.x)));
      vec3 pigment=enamel+spec*(.27+.94*lit)*shine;
      pigment+=vec3(.95,.43,.12)*shine*phoneme*(f+.15*soft+.19*lit);
      float far=1.-smoothstep(1.23,3.,-spot.z);
      float grazing=1.-.42*smoothstep(.95,1.64,spot.z);
      float width=1.-smoothstep(2.75,4.4,abs(spot.x));
      if(spot.z>1.64)discard;
      if(mirror<0.)pigment*=vec3(.55,.54,.51)*(1.-smoothstep(0.,1.22,-spot.y));
      vec3 c=mix(vec3(.02,.017,.018),1.-exp(-pigment*1.26),width*far*grazing);
      color=vec4(c,1.);
    }`;
    let graphics=null;
    function ferroProgram(){
      if(graphics&&!graphics.gl.isContextLost())return graphics;
      const surface=document.createElement('canvas');
      const gl=surface.getContext('webgl2',{alpha:false,antialias:true,depth:true,preserveDrawingBuffer:false,powerPreference:'low-power'});
      if(!gl)return null;
      function compile(type,code){
        const s=gl.createShader(type);gl.shaderSource(s,code);
        gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
        return s;
      }
      const p=gl.createProgram();
      for(const shader of [compile(gl.VERTEX_SHADER,ferroVertex),compile(gl.FRAGMENT_SHADER,ferroFragment)]){
        gl.attachShader(p,shader);gl.deleteShader(shader);
      }
      gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
      const loc=s=>gl.getUniformLocation(p,s);
      const flow=loc('flow'),note=loc('note'),hand=loc('hand'),mirror=loc('mirror'),brightness=loc('shine');
      const beads=loc('beads'),positions=loc('drops[0]');
      const grid=gl.createBuffer(),index=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,grid);gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(p);
      let last=-1,count=0;
      function density(q){
        if(q===last)return;
        const n=[140,254,368][q]||254,m=round(n*.49);
        const positions=new Float32Array((n+1)*(m+1)*2);
        const elements=new Uint32Array(2*m*(n+2));
        let u=0,v=0;
        for(let row=0;row<=m;row++){
          for(let x=0;x<=n;x++){
            const a=(x/n-.5)*2;
            positions[u++]=a*(3.87+.72*a*a);positions[u++]=mix(-3.1,1.73,row/m);
            if(row<m){
              const k=row*(n+1)+x;
              if(!x)elements[v++]=k;
              elements[v++]=k;elements[v++]=k+n+1;
              if(x===n)elements[v++]=k+n+1;
            }
          }
        }
        gl.bufferData(gl.ARRAY_BUFFER,positions,gl.STATIC_DRAW);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,elements,gl.STATIC_DRAW);
        count=v;last=q;
      }
      function paint(c,w,h,q,r,f,field,coords,live){
        if(gl.isContextLost())return false;
        const factor=min(c.canvas.width/w,[882,1260,1830][q]/w,1310/h);
        const rw=max(2,round(w*factor)),rh=max(2,round(h*factor));
        if(surface.width!==rw||surface.height!==rh){
          surface.width=rw;surface.height=rh;gl.viewport(0,0,rw,rh);
        }
        density(q);
        gl.clearColor(.02,.017,.018,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        const finger=r.hand;
        gl.uniform4f(flow,r.time,r.bass*.85,r.crest,w/h);
        gl.uniform4f(hand,(finger.x-.5)*w/h*3.34,clamp((finger.y-.48)*3.68,-1.1,1.54),field,f.swell??1);
        gl.uniform4f(note,(r.cue.x-.5)*w/h*3.34,r.cue.travel,r.cue.level,r.cue.bow);
        gl.uniform1f(brightness,r.light);
        if(live)gl.uniform4fv(positions,coords);
        for(let pass=-1;pass<=1;pass+=2){
          if(pass===1)gl.clear(gl.DEPTH_BUFFER_BIT);
          gl.uniform1f(mirror,pass);
          gl.uniform1i(beads,0);
          gl.drawElements(gl.TRIANGLE_STRIP,count,gl.UNSIGNED_INT,0);
          if(live){
            gl.uniform1i(beads,1);
            gl.drawArraysInstanced(gl.TRIANGLES,0,6*18*12,live);
          }
        }
        c.drawImage(surface,0,0,w,h);
        return true;
      }
      graphics={gl,paint};
      return graphics;
    }
    function metalDrop(c,x,y,r){
      const grad=radial(c,x-r*.19,y-r*.15,r*1.19,'#0b0908','#1b1512','#66472e','#f5be81');
      oval(c,x,y,r,r,grad,0,'#ffe0b595',.8);
      c.save();c.beginPath();c.arc(x,y,r,0,TWO);c.clip();
      c.translate(x,y);c.rotate(-.39);
      oval(c,0,r*.75,r*1.19,r*.21,down(c,r*.52,r*.46,'#7d4514','#ffdd99','#5d4027'));
      oval(c,0,r*.89,r*.76,r*.13,'#150f0e');
      oval(c,-.37*r,-.77*r,r*.36,.071*r,'#fff3d9',-.29);
      oval(c,.65*r,-.51*r,.035*r,.25*r,'#afc1d6',-.44);
      c.restore();
    }
    function fallback(c,w,h,r,f,field){
      rect(c,0,0,w,h,down(c,0,h,'#15100d','#080707','#312017','#080607'));
      const scale=min(w/1080,1.3);
      for(let j=0;j<4;j++){
        const y=h*(.51+j*.074),step=118*scale;
        for(let i=0;i<=ceil(w/step)+1;i++){
          const x=step*(i-.5+.5*(j%2));
          const wake=field*exp(-pow((x/w-r.hand.x)*5,2));
          const accent=exp(-pow((x/w-r.cue.x)*6,2))*r.cue.level;
          const height=h*(f.swell??1)*(.03+.11*accent+(.21+.17*r.bass)*exp(-pow((x/w-.42)*3,2))*(.48+.5*hash(i+j*50)+.16*sin(r.time+i))+.22*wake)*(1-j*.14);
          const polygon=[];
          for(let k=-32;k<=32;k++){
            const px=k/32;
            polygon.push(x+px*step*.92,y-height*exp(-4.9*(sqrt(px*px+.00086)-.03)));
          }
          const paint=across(c,x-step*.91,step*1.82,'#251209','#48311b','#201a17','#917156','#f4ba79','#302621','#040405','#dae4ea','#694222','#0d0908','#23190c');
          shape(c,[...polygon,x+step,y+31,x-step,y+31],paint);
          c.globalAlpha=clamp(.19+.56*r.light+.36*accent);
          stroke(c,polygon,'#ffe1bc',1.6+accent);stroke(c,[x-step*.66,y+2,x+step*.44,y-1],'#c0865880',1.2);
          c.globalAlpha=1;
        }
      }
    }
    function ferroTide(w,h){
      let shader=null;
      try{shader=ferroProgram();}catch(e){console.warn('Ferro surface unavailable',e.message);}
      const field={x:0,v:0};
      const count=16;
      const drops=Array.from({length:count},(_,i)=>{
        const u=[.41,.61,.68,.76,.26,.86,.14,.56,.34][i%9],period=1.72+hash(i+310)*1.2;
        return {x:(u-.5)*w/h*3.10,z:.27+.78*hash(i+33),period,start:hash(213+i)*period,
          drift:.115*(hash(i+70)-.5),height:(i<4?1.12:.55)*(.75+.31*hash(i+42)),
          r:(i?.014+hash(453+i)*.024:.061)*min(1,w/1100)};
      });
      let live=0,gpu=false;
      const coords=new Float32Array(4*count);
      return {draw(c,r,f){
        const hand=r.hand;
        const target=f.reduced?0:hand.down?1:hand.power===.75?.82*exp(-max(0,f.now-hand.touched-99)/233):0;
        physics.approach(field,target,r.dt,hand.down?15:10.5);
        if(f.reduced)field.x=field.v=0;
        live=0;
        for(let i=0;i<min(count,round(12*r.detail));i++){
          const d=physics.toss(drops[i],r.time,r.bass+.57*r.crest);
          if(d.radius<.002)continue;
          const j=4*live++;
          coords[j]=d.u;coords[j+1]=d.y+.045;coords[j+2]=d.z;coords[j+3]=d.radius;
        }
        gpu=!!shader?.paint(c,w,h,r.quality,r,f,field.x,coords,live);
        if(!gpu){
          fallback(c,w,h,r,f,field.x);
          for(let i=0;i<live;i++){
            const j=i*4,scale=h*1.63/(5.3-coords[j+2]);
            const x=w*.5+scale*coords[j],y=h*.59-scale*coords[j+1];
            if(y<h*.513)metalDrop(c,x,y,coords[j+3]*scale);
          }
        }
        shine(c,w*.23,h*.024,w*.43,'#cf742118',.64);
        shine(c,w*.37,h*.36,w*.48,'#c9862c12',.54);
        rect(c,0,0,w,h,radial(c,w*.42,h*.46,max(h*.77,w*.61),'#070b1200','#0a0b0e00','#03040794'));
      },inspect:()=>({gpu,live,field:field.x,velocity:field.v})};
    }


    // A bank of pendulums. Nearest-neighbour coupling lets the player's
    // stroke travel in either direction after the pointer has already left.
    function glassChimes(w,h){
      const floorY=544,seed=seeded(30615),random=seeded(531),col=.091*w;
      const room=plate(w,h,c=>{
        rect(c,0,0,w,h,down(c,0,h,'#101317','#393632','#1d2326'));
        shine(c,w*.33,239,w*.53,'#ffd89725');
        for(let i=0;i<w/172;i++){
          const x=col+i*172;
          rect(c,x,0,172,floorY,'rgba(0,0,0,'+seed()*.19+')');
          stroke(c,[x,0,x,floorY],'#01050c70');
          rect(c,x+1,0,1,floorY,'#bab5a520');
          for(let j=0;j<4;j++){
            const y=56+j*172-i*4;
            stroke(c,[x,y,x+172,y-4],'#00051486');
            for(const k of [11,161])oval(c,x+k,y+14,1.6,1.6,'#02030777');
          }
        }
        const door=w*.85;
        shape(c,[door,333,w,314,w,floorY,door,floorY],across(c,door,w-door,'#000204','#14120f'));
        rect(c,w*.881,339,1,floorY-339,'#69553d44');
        for(let j=0;j<18;j++){
          const x=col+seed()*42,y=-56+seed()*139,m=seed()*.14,half=seed()*30;
          shape(c,[x,y,x,y+half,w*.76,644+half,w*.76,644],
            lineFill(c,x,y,w*.64,553,'rgba(255,247,232,'+m+')','#ffe5b904'));
        }
        rect(c,0,0,col,579,across(c,0,col,'#151515','#282922','#3f3c30'));
        shine(c,col*.58,495,78,'#f4c49140',1.69);
        shine(c,col+29,96,220,'#ffe7cc3c',.81);
        const color=down(c,floorY,h-floorY,'#131917','#282729','#443d35','#161819');
        rect(c,col,floorY,w-col,h-floorY,color);
        shape(c,[0,577,col,floorY,col,h,0,h],color);
        shine(c,w*.23,586,w*.45,'#ffe2b95c',.125);
        shine(c,w*.19,696,w*.11,'#ffd59751',1.22);
        for(let i=-10;i<16;i++)stroke(c,[w*.35+42*i,floorY,w*.26+358*i,h],'#0408125c',1.2);
        for(const y of [558,581,626,721]){
          const x=max(0,col-(y-floorY)*col/33);
          stroke(c,[x,y,w,y],'#00071470');
          stroke(c,[x,y+.95,w,y+.95],'#cdbfa82c');
        }
        for(let i=0;i<2600;i++){
          const x=seed()*w,y=floorY+seed()*(h-floorY);
          rect(c,x,y,1+seed()*64,.3+seed()*1.3,seed()>.5?'#fffff60b':'#01060810');
        }
        shine(c,col+11,10,w*.45,'#c2e7ff38',.78);
        grain(c,0,0,w,h,.11);
      });
      const lens=plate(99,558,c=>{
        rect(c,2,3,94,551,across(c,0,99,'#ffffffb3','#7c847b61','#32526b80','#86e4ff2d','#e4a65840','#fffbd4dc'));
        rect(c,7,7,84,543,down(c,0,558,'#ffe8c160','#261e1300','#389bfa62','#ffc96888','#ffddb3ad'));
        const front=across(c,0,99,'#ffddaf',[.035,'#fff9e9'],[.07,'#2a323a7b'],[.13,'#58bdffad'],
          [.17,'#defbfb8b'],[.29,'#2c565141'],[.5,'#0d233f29'],[.76,'#66463633'],[.85,'#ffe8b9bb'],
          [.92,'#8b846bb7'],[.955,'#ffe0a2'],'#fffdfa');
        rect(c,1,4,97,550,front);
        shape(c,[5,4,16,13,84,13,94,4,78,2,19,2],'#fff5cdcc');
        shape(c,[5,553,16,542,79,542,93,553,81,556,17,556],'#ffd7a6');
        shape(c,[8,71,89,14,91,26,11,238],'#fff9cd4c');
        shape(c,[6,393,92,218,76,303,8,493],'#3bd6ff4f');
        shape(c,[19,543,23,502,74,341,48,513],'#ffe9bbcc');
        stroke(c,[16,12,15,544,78,544,78,10],'#ffe9c9aa',2);
        rect(c,19,9,2,535,'#256ae4aa');
        rect(c,88,6,3,544,'#fff8d7');
      });
      // A narrow, pre-dispersed light sheet is swept on the floor in the
      // same phase as each rod, instead of blurring the whole installation.
      const spectrum=plate(344,42,c=>{
        rect(c,0,0,344,42,across(c,0,344,'#507dff00','#579cff','#22dff1','#e9ffff','#fff3bb','#ffb720','#ff4c1700'));
        c.globalCompositeOperation='destination-in';
        rect(c,0,0,344,42,down(c,0,42,'#00000000','#00000021','#000','#00000013','#00000000'));
        c.globalCompositeOperation='lighter';
        shine(c,164,21,100,'#fff4dfa7',.018);
      });
      const count=round(clamp(w/22,27,61)),spacing=w*.787/count;
      const rods=Array.from({length:count},(_,i)=>{
        const f=(i+.55)/count,x=w*(.162+.791*f);
        const depth=(i%3+.18+.65*random())/3,height=93+102*random(),width=min(21,spacing*(.54+.38*depth));
        const y=385+98*cos((f-.17)*4.47)-61*f+30*(random()-.5);
        return physics.hang({i,x,y,width,height,depth,angle:0,velocity:0,phase:random()*6.28});
      });
      const ordered=rods.slice().sort((a,b)=>a.depth-b.depth);
      let last=-1,when=-1e9,impulses=0;
      return {
        inspect:()=>({impulses,count,maxAngle:max(...rods.map(q=>abs(q.angle))),
          maxVelocity:max(...rods.map(q=>abs(q.velocity))),fixedX:rods[0].x}),
        interact(r,kind,x,y,now){
          const target=round(((x-.162)/.791)*count-.55),rod=rods[target];
          // Interpolate only along one unbroken path through the rods.
          if(kind==='down')last=-1;
          if(!rod||y*h>rod.y+56){last=-1;return;}
          if(last===target&&(kind==='drag'||now-when<450))return;
          const sign=target>=last?1:-1;
          const power=kind==='move'?.34:1;
          rod.velocity=clamp(rod.velocity+sign*power*.47,-1.15,1.15);
          if(last>=0&&last!==target&&now-when<115){
            for(let j=last+sign;j!==target&&j>=0&&j<count;j+=sign)rods[j].velocity+=sign*power*.25;
          }
          last=target;when=now;impulses++;
        },
        letGo(){last=-1;},
        endHover(){last=-1;},
        draw(c,r,f){
          const t=r.time;
          c.drawImage(room,0,0,w,h);
          // Excite the actual rod above the word. Adjacent rods inherit its
          // displacement through the physical coupling term below.
          for(const rod of rods){
            const d=(rod.i+.5-r.cue.travel*count)*.78;
            rod.lit=r.cue.level*exp(-d*d);
            rod.pluck=rod.lit*(.5-r.cue.phase)*4.1;
          }
          const wind=!f.paused||r.hand.down?(.083+r.bass*.54)*r.speed:0;
          if(f.paused&&!r.hand.down)for(const rod of rods)rod.pluck=0;
          physics.suspend(rods,r.dt,t,wind,f.reduced);
          // A shadow and its colored caustic follow the same moving lower end.
          for(const rod of ordered){
            const base=floorY+24+rod.depth*51,tip=rod.x+sin(rod.angle)*rod.tip;
            oval(c,tip+13,base,rod.width*1.46,4.2+rod.depth*2,'#10090a35');
          }
          c.save();c.globalCompositeOperation='lighter';
          for(const rod of rods){
            const {angle,x,y,height,width,i,depth,phase}=rod;
            const bend=sin(angle)*rod.tip,lit=(.57+.43*sin(t*1.18+phase+angle*31));
            const cap=x+bend,base=floorY+24+depth*51;
            c.globalAlpha=clamp(.135*r.light*(.36+lit));
            c.save();c.translate(x,base*2);c.scale(1,-1);c.rotate(-angle);
            c.drawImage(lens,-width*.5,rod.top,width,height);c.restore();
            c.globalAlpha=clamp((.075+lit*.22+r.air*.16+.54*rod.lit)*r.light);
            cast(c,cap,base+64*angle,.087+depth*.04+angle*.27,()=>{
              const range=clamp(w*.157,130,330)*(.68+depth*.58);
              c.drawImage(spectrum,-.55*range,-6,range,10+depth*13);
            });
          }
          c.restore();
          for(const rod of ordered){
            const {angle,x,y,height,width,i,depth,phase}=rod;
            cast(c,x,0,-angle,()=>{
              const top=rod.top;
              stroke(c,[0,-10,0,top],down(c,0,top,'#7a79735b','#aea38bbb','#ede1bbc7'),.48+depth*.53);
              roundBox(c,-1.75,top-5,3.5,7,1,'#b5a18f','#f9d19e',.62);
              c.drawImage(lens,-width/2,top,width,height);
              const lit=clamp(r.light*(.17+.59*pow(.5+.5*cos(t*1.4+i*.36+angle*43),6)+4*abs(angle)+.27*r.air+.52*rod.lit));
              c.save();c.globalCompositeOperation='lighter';
              c.globalAlpha=lit;
              shine(c,-width*.16,top+height*.77,width*1.4,i%3?'#ffbd606a':'#89d4ff6b',3.8);
              rect(c,-width*.34,top+height*.52,1.4,height*.45,'#fff5c4');
              c.restore();
              if(rod.lit>.023){
                c.save();c.globalAlpha=clamp(rod.lit*r.light);
                shine(c,0,top+height*(1-r.cue.phase),width*2.6,'#abe2ff99',.73);c.restore();
              }
              if(lit>.44)glint(c,-width*.42,top+height*(i%2?1:.022),19+depth*14,(lit-.44)*1.77);
            });
          }
          const motes=floor(r.detail*86);
          for(let i=0;i<motes;i++){
            const x=fract(hash(56+i)+t*.008)*w*.6,y=fract(hash(954+i)+t*.033)*h*.72;
            if(x*449/w>y||x/w*900<y-60)continue;
            oval(c,x,y,.36+.82*hash(i),.62,'#f8efc078');
          }
        }
      };
    }

    return {sun_gate:sunGate,ferro_tide:ferroTide,glass_chimes:glassChimes};
  });
})(window);

/* Three installations rendered on the player's own canvas. The exhibition
   uses an orthographic lens. Project the same 3D geometry for drawing and
   hit testing, including when hardware acceleration is unavailable. */
(function(root){
  'use strict';
  const ids=['sleeve_exhibit','metal_tide','sand_garden'];
  const supported=id=>ids.includes(id);
  const {sin,cos,PI,exp,hypot,abs,max,min,floor}=Math, tau=PI*2;
  const clamp=(x,a=0,b=1)=>max(a,min(b,x));
  const mix=(a,b,t)=>a+(b-a)*t;
  function hash(i){const n=sin(i*71.897+233.16)*41031.93;return n-floor(n);}
  function camera(x,y,scale,yaw,pitch){
    const a=cos(yaw),b=sin(yaw),c=cos(pitch),d=sin(pitch);
    return (u,v,w=0)=>[x+scale*(a*u-b*w),y+scale*(d*(b*u+a*w)-c*v)];
  }
  function uv(face,x,y){
    if(!face)return null;
    const [a,b,,d]=face,u=b[0]-a[0],v=b[1]-a[1],p=d[0]-a[0],q=d[1]-a[1];
    const det=u*q-v*p;
    if(abs(det)<.01)return null;
    const i=((x-a[0])*q-(y-a[1])*p)/det,j=((y-a[1])*u-(x-a[0])*v)/det;
    return i>=0&&i<=1&&j>=0&&j<=1?[i,j]:null;
  }
  function layer(w,h,draw,options){
    const tile=document.createElement('canvas');
    tile.width=w;tile.height=h;
    draw(tile.getContext('2d',options),w,h);
    return tile;
  }
  function ramp(c,x,y,u,v,...colors){
    const gradient=c.createLinearGradient(x,y,u,v);
    colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
    return gradient;
  }
  function haze(c,x,y,w,h,color){
    c.save();c.translate(x,y);c.scale(w,h);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);g.addColorStop(1,'transparent');
    c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
  }
  function path(c,p){
    c.beginPath();c.moveTo(...p[0]);
    for(let i=1;i<p.length;i++)c.lineTo(...p[i]);
  }
  function line(c,a,b,color,width=1){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();
  }
  function poly(c,points,color,edge,width=1){
    path(c,points);c.closePath();c.fillStyle=color;c.fill();
    if(edge){c.strokeStyle=edge;c.lineWidth=width;c.stroke();}
  }
  function mount(c,[a,b,,d],size=1){
    c.transform((b[0]-a[0])/size,(b[1]-a[1])/size,(d[0]-a[0])/size,(d[1]-a[1])/size,...a);
  }
  function disc(c,x,y,r,color){
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
  }
  function bristle(c,w,h,count,alpha){
    c.save();c.globalAlpha=alpha;
    for(let i=0;i<count;i++){
      c.fillStyle=i%2?'#fff':'#0a0b0e';
      c.fillRect(hash(i)*w,hash(i+count)*h,1+hash(i+17)*w*.07,.66);
    }
    c.restore();
  }
  let active=null;
  // A hover is a light, local impulse. It never captures a pointer or
  // steals a click, swipe, scroll, or control from the player.
  // Keep a few travelling wavefronts in the sculpture's surface coordinates
  // so a second touch does not erase the response to an earlier one.
  function contact(s,hit){
    if(s.id===ids[1]&&s.touch&&hit&&hit.at-s.touch.at>43){
      s.ripples.push(s.touch);
      if(s.ripples.length>3)s.ripples.shift();
    }
    s.touch=hit;
  }
  function graze(event){
    const s=active;
    if(!s||s.calm||s.still&&s.id!==ids[0]||s.drag||event.buttons||event.pointerType==='touch'||
       event.target.closest?.('button:not(#sleeveTarget), input, select, textarea, a, [role=slider], [contenteditable], .cover-wrap, .transport, .mode-header, .lyric-area, .track-copy, .lyric-container, #focusLyric, #collageViewport, #vinylRoom')||
       (root.ListeningStudio?.ready&&!root.ListeningStudio.sceneAllowed())||
       root.ListeningStudio?.scenicStage?.())return;
    const now=performance.now(),x=event.clientX,y=event.clientY;
    if(s.id===ids[0]){
      s.cursor={x:clamp(x/Math.max(1,root.innerWidth)),y:clamp(y/Math.max(1,root.innerHeight)),at:now};
      return;
    }
    if(s.touch&&now-s.touch.at<(s.touch.soft?96:1250))return;
    if(s.touch?.soft&&hypot(x-s.touch.x,y-s.touch.y)<12)return;
    const hit=hitPoint(s,x,y);
    if(hit)contact(s,{u:hit[0],v:hit[1],x,y,at:now,soft:true});
  }
  function suspend(){
    if(!active)return;
    if(active.image)active.image.onload=active.image.onerror=null;
    active.host?.removeEventListener('pointermove',graze);
    active=null;
  }
  function enter(id,track){
    suspend();
    const host=root.document?.getElementById('playerView');
    host?.addEventListener('pointermove',graze,{passive:true});
    return active={host,id,track,last:null,time:0,yaw:0,tilt:0,angle:0,aim:0,
      pitch:0,touch:null,drag:null,target:null,frames:0,media:null,ripples:[],
      hover:0,lookX:.5,lookY:.5,note:0,wordX:.5,wordP:0,
      motion:[0,0,0],lastSound:null,stats:{}};
  }
  function impactEnvelope(music,disabled){
    const attack=music?.gravity;
    if(disabled||!attack)return 0;
    let peak=0;
    for(let n=0;n<4;n+=2){
      const age=attack[n],strength=attack[n+1];
      if(strength>0&&age>=0&&age<1.5)peak=max(peak,strength*(1-exp(-age*31))*exp(-age*3.7));
    }
    return clamp(peak*1.48);
  }
  function framing(id,f){
    const {width:w,height:h}=f;
    // Fit above the live lyric and controls, then use the full space in
    // scene-only view. The host caches these bounds on layout changes.
    const cap=f.caption,full=f.centered||!cap,cover=f.cover;
    // The subject belongs to the exposed space, independently of how long
    // the current lyric is. Swapping sides moves the camera with the tools.
    const span=f.bounds?.span??w;
    const x=(f.bounds?.left??0)+span*.5;
    let available=full?h:clamp(cap.y,h*.27,h*.96);
    // Use the actual location of the artwork. The centred cover moves when
    // the user swaps sides, and is absent if they switched it off.
    if(!f.centered&&cover&&id===ids[1]&&cover.right>x-span*.25&&cover.x<x+span*.25)
      available=min(available,cover.y);
    const top=full?0:min(88,available*.34);
    const y=top+(available-top)*(full?.485:.475);
    const scale=min((available-top)/5.85,span/8.6);
    return {w,h,x,y,scale,full};
  }
  function move(s,f){
    const now=f.now,dt=s.last==null?0:clamp((now-s.last)/1000,0,.05);
    s.last=now;
    // requestAnimationFrame may carry a timestamp just before the input
    // dispatched during that frame. Keep the contact until its first paint.
    if(s.touch&&now-s.touch.at>(s.touch.soft?1120:2000))s.touch=null;
    const calm=!!f.reduced,paused=!!f.paused;
    s.still=calm||paused;s.calm=calm;
    const cue=calm||f.musicOff||f.centered?null:root.SceneVerse?.cue?.(s.id);
    const gain=calm?1:1-exp(-dt*12);
    s.note=mix(s.note,cue?cue.ink*cue.voice:0,gain);
    if(cue){
      s.wordX=mix(s.wordX,cue.x,gain);
      s.wordP=mix(s.wordP,cue.progress,gain);
    }
    if(s.id===ids[0]){
      const live=s.cursor&&!calm&&now-s.cursor.at<860;
      s.hover=mix(s.hover,live?1:0,calm?1:1-exp(-dt*5.6));
      if(live){
        s.lookX=mix(s.lookX,s.cursor.x,gain);s.lookY=mix(s.lookY,s.cursor.y,gain);
      }
    }
    if(calm)s.ripples.length=0;
    else while(s.ripples.length&&now-s.ripples[0].at>1510)s.ripples.shift();
    if(s.still&&s.touch?.soft)s.touch=null;
    const rate=clamp(f.pace??1,0,2);
    const step=calm||paused?0:dt*rate;
    // Direct contact has a real-time decay even when the song is paused
    // or the user has set the migration speed to zero.
    const interactionStep=calm?0:dt;
    const cameraGain=root.NightVisual?.camera??1;
    const particles=clamp(root.NightVisual?.particles??1);
    const settle=calm?1:1-exp(-dt*(s.drag?22:7));
    s.yaw=mix(s.yaw,s.angle+s.aim,settle);
    s.tilt=mix(s.tilt,s.pitch,settle);
    s.time+=step;
    if(!s.lastSound||!paused||calm||f.musicOff){
      const pulse=impactEnvelope(f.music,calm||f.musicOff);
      const quiet=calm||f.musicOff,story=quiet?{}:(f.story||{}),groove=quiet?{}:(f.groove||{});
      s.lastSound={pulse,rise:quiet?0:clamp(f.crest||0),travel:story.travel||0,lead:story.lead||0,
        encore:story.encore||0,wake:story.wake||0,low:groove.low||0,mid:groove.mid||0,high:groove.high||0};
    }
    const m=s.lastSound;
    if(step&&f.music&&!f.musicOff){
      s.motion[0]+=step*(f.music.bass||0);
      s.motion[1]+=step*(f.music.voice||0);
      s.motion[2]+=step*(f.music.air||0);
    }
    // The original onset detector exposes both the latest and previous
    // impact. Coupled attack/release keeps tightly spaced kicks continuous.
    const pressure=clamp(.65*m.pulse+.28*max(0,m.low)+.22*m.rise);
    if(calm||f.musicOff)s.lift=s.trace=0;
    else{
      s.lift=mix(s.lift??0,pressure,1-exp(-step*(pressure>(s.lift||0)?13:3.8)));
      s.trace=mix(s.trace??0,s.lift,1-exp(-step*1.75));
    }
    const target=framing(s.id,f);
    const {w,h,full}=target;
    const previous=s.composition;
    if(previous&&!calm&&w===previous.w&&h===previous.h){
      const gain=1-exp(-dt*12);
      for(const k of ['x','y','scale']){
        if(Math.abs(previous[k]-target[k])>.32)target[k]=mix(previous[k],target[k],gain);
      }
    }
    s.composition=target;
    const {x,y,scale}=target;
    // Keep the words on the same camera as the installation without moving
    // their readable bounds. Camera coordinates are in radians.
    f.captionPose?.(calm?0:s.yaw+.055*cameraGain*sin(s.time*.16),calm?0:s.tilt,calm?0:s.lift);
    const instant=calm||!s.touch?null:{...s.touch,age:max(0,now-s.touch.at)/1000};
    if(instant?.soft)instant.age*=1.65;
    return {...m,now,interactionStep,blend:calm?1:1-exp(-dt*8),lift:s.lift,trace:s.trace,w,h,x,y,scale,step,t:calm?0:s.time,cameraGain:calm?0:cameraGain,particles,calm,
      instant,full,detail:Math.round(clamp(f.quality??1,0,2)),power:clamp(f.intensity??1,.15,1.35)};
  }
  // Sample only a tiny CPU surface when a new cover arrives. Low-frequency
  // colours and a soft light centroid survive even a black-and-white sleeve.
  function daylight(data,n){
    const zones=Array.from({length:4},()=>[0,0,0,0]);
    let bx=0,by=0,weight=0;
    for(let row=0;row<n;row++)for(let col=0;col<n;col++){
      const i=(row*n+col)*4,a=data[i+3]/255;
      if(!a)continue;
      const r=data[i],g=data[i+1],b=data[i+2],x=(col+.5)/n,y=(row+.5)/n;
      const luma=(r*.24+g*.68+b*.08)/255,sat=(max(r,g,b)-min(r,g,b))/125;
      const light=a*luma**8;
      bx+=x*light;by+=y*light;weight+=light;
      const weights=[(1-x)**3,(x*x*x),(1-y)**3,y*y*y];
      for(let j=0;j<zones.length;j++){
        const z=zones[j],w=a*(.05+weights[j])*(.15+sat+luma*.51);
        z[0]+=r*w;z[1]+=g*w;z[2]+=b*w;z[3]+=w;
      }
    }
    const [left,right,sky,ground]=zones.map(z=>z.slice(0,3).map((v,i)=>floor(clamp(v/(z[3]||1)*1.13+18+i*2,23,244))).join(','));
    return {left,right,sky,ground,x:weight?bx/weight:.55,y:weight?by/weight:.33};
  }
  const amber={left:'156,96,73',right:'74,108,132',sky:'128,117,122',ground:'115,90,76',x:.55,y:.33};
  function room(c,s,p){
    const {w,h,y,scale:k,t,detail}=p;
    const metal=s.id===ids[1],ambient=s.palette||amber;
    const horizon=clamp((y+k*(metal?1.96:1.44))/h,.45,.77);
    const key=w+':'+h+':'+detail+':'+Math.round(horizon*h);
    if(s.bgKey!==key||s.lightSource!==ambient){
      const W=Math.ceil(min(w,detail?1216:864,Math.sqrt(920000*w/h)));
      const H=max(1,Math.round(W*h/w));
      s.oldRoom=!metal&&s.bgKey===key&&s.lightSource!==ambient?s.bg:null;
      s.roomAlpha=0;
      s.bgKey=key;s.lightSource=ambient;
      s.bg=layer(W,H,g=>{
        const floor=H*horizon;
        g.fillStyle=metal?ramp(g,0,0,W,H,'#0d1820','#182d3a','#060e16'):
          ramp(g,0,0,0,H,'#0b111d','#192131','#111822','#070e16');
        g.fillRect(0,0,W,H);
        if(metal){
          haze(g,W*.435,H*.26,W*.53,H*.79,'#6695a885');
          haze(g,W*.54,H*.47,W*.42,H*.65,'#2b66847a');
          for(let j=-4;j<=4;j++){
            const a=W*(.5+j*.152),dx=W*.152;
            g.fillStyle=ramp(g,a,0,a+dx,0,'#0a1d2331','#06131b00','#01162020');g.fillRect(a,0,dx,floor);
            line(g,[a,0],[a,floor],'#cef3ff14',.9);
          }
          g.fillStyle=ramp(g,0,H*.18,0,floor,'transparent','#0a1c2b25','#071118cb');
          g.fillRect(0,0,W,floor);
          g.fillStyle=ramp(g,0,floor,0,H,'#12242f','#0c1921','#060c12');g.fillRect(0,floor,W,H-floor);
          haze(g,W*.53,floor,W*.51,H*.17,'#4f83934a');
          // The gallery has a cool slit window and a narrower tungsten
          // return. The floor sees both at a shallow grazing angle.
          for(const [u,color] of [[.196,'138,205,244'],[.804,'252,162,93']]){
            const X=W*u;
            g.save();g.translate(X,0);
            g.fillStyle=ramp(g,-W*.042,0,W*.042,0,'transparent','rgba('+color+',.059)','transparent');
            g.fillRect(-.042*W,0,W*.084,floor);
            g.fillStyle=ramp(g,0,0,0,H,'transparent','rgba('+color+',.17)','rgba('+color+',.39)','rgba('+color+',.045)','transparent');
            g.fillRect(-.67,0,1.34,floor);
            g.transform(1,0,(u-.5)*.22,1,0,floor);
            g.fillStyle=ramp(g,0,0,0,H-floor,'rgba('+color+',.21)','rgba('+color+',.022)','transparent');
            g.fillRect(-1,0,2,H-floor);
            g.restore();
          }
          for(let i=0;i<145;i++){
            const z=hash(i+494)**2,px=hash(i+81)*W,py=floor+(H-floor)*z;
            g.fillStyle=i%4?'#e4f3ff0a':'#01080d2a';
            g.fillRect(px,py,W*(.006+.074*z),.56);
          }
        }else{
          if(s.wash){
            // Enlarge only the spatial colour field. No second readable
            // cover or portrait can appear on either wall.
            g.globalAlpha=.86;
            g.drawImage(s.wash,0,0,W,floor+H*.13);
            g.globalAlpha=1;
          }
          // Diffuse light from each edge continues into the surrounding room.
          haze(g,W*.52,H*.14,W*.77,H*.6,'rgba('+ambient.sky+',.64)');
          haze(g,W*.17,H*.43,W*.6,H*.48,'rgba('+ambient.left+',.69)');
          haze(g,W*.88,H*.38,W*.57,H*.53,'rgba('+ambient.right+',.62)');
          g.fillStyle=ramp(g,0,0,0,floor,'#030612a7','#03061213','#07101900','#0c132045');g.fillRect(0,0,W,floor);
          // A single large oblique skylight with deep, feathered jambs.
          for(let j=0;j<2;j++){
            g.save();g.transform(1,0,-.43,1,W*(.13+j*.63),0);
            g.fillStyle=ramp(g,0,0,W*.26,0,'#00030b00','#03081c44','#05081700');
            g.fillRect(0,0,W*.26,floor);
            g.restore();
          }
          // The skylight is seen through glazing in front of a distant
          // wash of reflected cover colour. The mullions recede to the floor.
          for(const sign of [-1,1]){
            const X=sign===1?W:0,inset=W*.158*sign;
            poly(g,[[X,0],[X-inset,H*.098],[X-inset,floor],[X,H]],
              ramp(g,X,0,X-inset,0,'#0309197d','#06122542','#02051100'));
            line(g,[X,0],[X-inset,H*.098],'#b5cbdd24',.75);
            line(g,[X-inset,H*.098],[X-inset,floor],'#e0ebf126',1);
            line(g,[X-inset,floor],[X,H],'#f4eff439',1);
            // Sample the outermost vertical strip, stretched in perspective.
            // The two walls inherit different colours without cloning the art.
            if(s.wash){
              const strip=sign===1?45:0;
              path(g,[[X,0],[X-inset,H*.098],[X-inset,floor],[X,H]]);
              g.save();g.clip();
              g.globalAlpha=.31;
              g.drawImage(s.wash,strip,0,3,48,min(X,X-inset),0,abs(inset),H*.87);
              g.globalAlpha=1;
              g.fillStyle=ramp(g,0,0,0,H*.45,'#0207138f','#03051120','transparent');
              g.fillRect(min(X,X-inset),0,abs(inset),H*.45);
              g.restore();
            }
            for(let j=0;j<6;j++){
              const z=j/6,d=z*(1.6-.6*z),x=X-inset*d;
              const edge=inset*(.011-.006*d),a=H*.098*d,b=H+(floor-H)*d;
              g.fillStyle=ramp(g,x,a,x-edge,a,'#0304119c','#342e3652','#f9e9c957');
              g.fillRect(x,a,-edge,b-a);
              line(g,[x,a],[x,b],'#e6ebfc21',.8);
            }
            line(g,[X-inset,floor],[W*.5,floor-H*.04],'#ddeaf926',.9);
          }
          const horizon=floor-H*.087;
          g.fillStyle=ramp(g,0,horizon,0,H,'#0b182100','#192735a8','#0c141fe8','#050c16');
          g.fillRect(0,horizon,W,H-horizon);
          haze(g,W*.55,floor,W*.83,H*.24,'rgba('+ambient.ground+',.27)');
          if(s.wash){
            g.save();g.translate(0,H);g.scale(1,-1);
            g.globalAlpha=.28;g.drawImage(s.wash,0,21,48,27,0,0,W,H-floor);g.restore();
          }
          for(let i=0;i<590;i++){
            const d=hash(i+35);
            g.fillStyle=i%3?'#accdea0c':'#ffffff15';
            g.fillRect(W*hash(i),floor+(H-floor)*d*d,W*(.002+.045*hash(i+7)*d),.6);
          }
        }
        bristle(g,W,H,Math.round(W*1.1),.015);
      });
    }
    if(s.oldRoom){
      s.roomAlpha=mix(s.roomAlpha,1,p.blend);
      if(s.roomAlpha<.994){
        c.drawImage(s.oldRoom,0,0,w,h);c.globalAlpha=s.roomAlpha;
      }else s.oldRoom=null;
    }
    c.drawImage(s.bg,0,0,w,h);
    c.globalAlpha=1;
    if(!p.calm){
      c.fillStyle='rgba(253,244,226,.28)';
      for(let i=0;i<58*p.particles;i++){
        const px=hash(i)*w+9*sin(i*3.1+t*.2),py=h*(hash(i+19)+.06*sin(i+t*.34));
        c.fillRect(px,py,1.3,1.3);
      }
    }
  }
  // A broad light falloff belongs to the floor. It never follows the four
  // sides of the caption like an opaque UI panel.
  function captionShade(c,f,p){
    if(!f.caption||p.full)return;
    const {x,y,right,bottom}=f.caption;
    haze(c,(x+right)*.5,(y+bottom)*.5,max((right-x)*.86,p.w*.35),max(p.h*.15,(bottom-y)*1.55),'#030813b3');
  }
  function loadSleeve(s,f){
    const track=f.track||{},source=track.coverUrl||'';
    if(s.image&&s.source===source)return;
    if(s.image)s.image.onload=s.image.onerror=null;
    s.source=source;
    // Keep one drawable sleeve until the new image is decoded. Replacing it
    // by a placeholder on every skip caused a dark flash on local albums.
    const image=s.image=new Image(),key=track.id;
    const fallback=root.RecordArt.artwork({id:key,title:track.title});
    const valid=()=>s===active&&s.image===image&&key===s.track&&(!f.isCurrent||f.isCurrent());
    image.onload=()=>{
      if(!valid())return;
      // Fit instead of cropping, even on a non-square local sleeve.
      const iw=image.naturalWidth,ih=image.naturalHeight;
      const edge=768,fit=edge/max(1,iw,ih);
      const print=layer(edge,edge,g=>{
        g.fillStyle='#13161d';g.fillRect(0,0,edge,edge);
        if(iw!==ih){
          g.globalAlpha=.28;
          g.drawImage(layer(10,10,ctx=>ctx.drawImage(image,0,0,10,10),{willReadFrequently:true}),0,0,edge,edge);
          g.globalAlpha=1;
        }
        g.drawImage(image,(edge-iw*fit)*.5,(edge-ih*fit)*.5,iw*fit,ih*fit);
      },{willReadFrequently:true});
      try{
        // CPU-only swatch. A GPU readback here waits for the entire previous
        // scene's render queue, even though we need only 144 sample pixels.
        const swatch=layer(12,12,g=>g.drawImage(image,0,0,12,12),{willReadFrequently:true});
        const data=swatch.getContext('2d').getImageData(0,0,12,12).data;
        s.print=print;
        s.palette=daylight(data,12);
        s.wash=layer(48,48,g=>{
          g.drawImage(swatch,0,0,48,48);
          g.globalCompositeOperation='screen';
          g.drawImage(swatch,0,0,48,48);
        });
        s.reflection=layer(192,96,g=>{
          g.translate(0,96);g.scale(.25,-.25);
          g.drawImage(s.print,0,384,768,384,0,0,768,384);
          g.globalCompositeOperation='destination-in';
          g.fillStyle=ramp(g,0,384,0,0,'#ffffff95','#ffffff4b','#ffffff13','transparent');
          g.fillRect(0,0,768,384);
        },{willReadFrequently:true});
      }catch{
        // Unreadable images would taint the transition surface.
        if(image.src!==fallback){image.src=fallback;return;}
        s.print=s.reflection=s.wash=null;s.palette=amber;
      }
      root.requestVisualPreview?.();
    };
    image.onerror=()=>{
      if(!valid())return;
      if(image.src!==fallback){image.src=fallback;return;}
      s.print=s.reflection=s.wash=null;s.palette=amber;
      root.requestVisualPreview?.();
    };
    if(/^https?:/i.test(source))image.crossOrigin='anonymous';
    image.src=root.RecordArt.artwork(track);
  }
  function paintShaft(tone){
    return layer(144,72,(g,w,h)=>{
      const channels=tone.split(',').map(Number),image=g.createImageData(w,h),pixels=image.data;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const d=x/w,slope=(y/h-.5)*2/(.02+d);
        const energy=(1-d)*(.33*exp(-slope*slope*3)+.14*exp(-slope*slope*16));
        const j=(y*w+x)*4;
        pixels[j]=channels[0];pixels[j+1]=channels[1];pixels[j+2]=channels[2];pixels[j+3]=energy*255;
      }
      g.putImageData(image,0,0);
    },{willReadFrequently:true});
  }
  function shaft(c,source,radius,angle,beam,strength){
    c.save();c.translate(source[0],source[1]);c.rotate(angle);
    c.globalAlpha=clamp(strength);c.drawImage(beam,0,-radius*.28,radius,radius*.56);c.restore();
  }
  // The pressing shares the sleeve's projection, including the narrow exposed
  // crescent used for hit testing. Etched bands are baked once on entry.
  function pressing(){
    return layer(512,512,g=>{
      g.translate(256,256);
      disc(g,0,0,255,'#0c1118');
      const cone=g.createConicGradient(0,0,0);
      for(const [stop,color] of [[0,'#131922'],[.075,'#252b38'],[.124,'#485462'],
        [.147,'#202734'],[.33,'#080c10'],[.61,'#212733'],[.79,'#161920'],
        [.904,'#4c5051'],[.924,'#868276'],[.95,'#26292f'],[1,'#131922']])cone.addColorStop(stop,color);
      disc(g,0,0,252,cone);
      for(let i=0;i<80;i++){
        const r=95+i*1.89;
        g.beginPath();g.arc(0,0,r,0,tau);
        g.strokeStyle=i%16?'#01061762':'#080e1acd';
        g.lineWidth=i%16?.86:2.1;g.stroke();
      }
      g.beginPath();g.arc(0,0,251,0,tau);
      g.strokeStyle=ramp(g,170,-182,163,218,'#ffedc6cf','#c8dcfa33','#ffffff88');
      g.lineWidth=2.4;g.stroke();
    });
  }
  function sleeveProjection(s,f,p,reach){
    const {x,y,scale:k,rise,encore,mid,t,cameraGain}=p;
    const yaw=.047+s.yaw+s.slideX*.0022+cameraGain*(sin(t*.16)*.063+.15*encore-.078*rise+.032*mid);
    const pitch=clamp(.068+s.tilt+cameraGain*(.020*sin(t*.25)+.03*rise),-.19,.26);
    const size=k*(f.framing??1)*(p.full?1.05:1.20);
    const draw=clamp(-s.yaw*1.83+.44*reach+.16*p.lift);
    const extension=.55+.83*draw;
    const P=camera(x-.24*extension*size+s.slideX,y+s.slideY,size,yaw,pitch);
    const radius=1.92;
    const face=z=>[P(-radius,radius,z),P(radius,radius,z),P(radius,-radius,z),P(-radius,-radius,z)];
    return {yaw,pitch,size,extension,P,radius,face};
  }
  // Project the first frame without painting, decoding or advancing its clock.
  // This is also the destination when a user reverses a flight mid-transition.
  function sleeveFace(f){
    const s=active?.id===ids[0]?active:null;
    if(s?.target)return s.target;
    const idle={yaw:0,tilt:0,slideX:0,slideY:0};
    const p={...framing(ids[0],f),rise:0,encore:0,mid:0,t:0,cameraGain:0,lift:0};
    return sleeveProjection(idle,f,p,0).face(0);
  }
  function sleeve(c,s,f,p){
    const {scale:k,rise,lead,travel,wake,low,mid,high,t,cameraGain}=p;
    const reach=clamp((f.reveal??1)*(.44*rise+.27*travel+.18*lead+.13*wake+.13*p.trace));
    const drag=s.swipe||[0,0],gain=s.swipe?1:p.calm?1:1-exp(-p.interactionStep*18);
    s.slideX=mix(s.slideX||0,drag[0],gain);s.slideY=mix(s.slideY||0,drag[1],gain);
    if(abs(s.slideX)<.05)s.slideX=0;
    if(abs(s.slideY)<.05)s.slideY=0;
    const {yaw,pitch,size,extension,P,radius,face}=sleeveProjection(s,f,p,reach);
    const tone=s.palette||amber;
    const light=clamp(f.beam??1,0,1.4)*(.81+.17*p.power);
    if(s.beams?.tone!==tone)s.beams={tone,left:paintShaft(tone.left),right:paintShaft(tone.right)};
    const front=s.target=face(0),back=face(-.075);
    const source=P((tone.x-.5)*radius*2,(.5-tone.y)*radius*2);
    const angle=.085*sin(t*.154)+cameraGain*(.115*mid-.20*reach+
      .18*s.hover*(s.lookY-.5)+.06*s.note*(s.wordX-.5));
    const radiusLight=p.w*(.67+.12*reach);
    haze(c,...source,size*(4.8+reach),size*(2.43+.56*reach),'rgba('+tone.sky+','+(.62*light)+')');
    shaft(c,source,radiusLight,angle,s.beams.right,.87*light);
    shaft(c,source,radiusLight,PI+angle*.78,s.beams.left,.92*light);
    // The cover is the light source. Glazing slides in parallax and the
    // far reflection runs at a different speed from the paper edge.
    c.save();c.globalCompositeOperation='screen';
    for(const side of [-1,1]){
      const wall=side<0?tone.left:tone.right;
      const inset=p.w*(.158+.023*side*s.yaw+.005*cameraGain*sin(t*.48));
      const jamb=side<0?inset:p.w-inset;
      const sy=clamp(source[1]+side*size*.24*sin(t*.2),p.h*.10,p.h*.62);
      haze(c,jamb,sy,inset*.55,size*1.47,'rgba('+wall+','+(.24+.16*reach+.29*s.hover*clamp(.5+side*(s.lookX-.5))+.09*s.note)*light+')');
      c.fillStyle=ramp(c,0,sy-size*1.83,0,sy+size*1.83,'transparent','rgba('+tone.sky+','+.7*light+')','transparent');
      c.fillRect(jamb,sy-size*1.83,1.25,size*3.66);
      const edge=side<0?front[3]:front[2];
      for(let i=1;i<=36;i++){
        const u=hash(i+side*13),v=hash(i+624);
        const py=mix(edge[1],p.h,v*v);
        const px=mix(edge[0],side<0?0:p.w,u)+k*.17*sin(i+t*.61);
        c.fillStyle='rgba('+wall+','+clamp((.12+.085*sin(i*.39+t*1.7)+.053*low)*light)+')';
        c.fillRect(px,py,side*size*(.025+.31*v),.48+v*.71);
      }
    }
    c.restore();
    const foot=P(0,-radius,0),pad=k*(2.7+.64*reach);
    haze(c,...foot,pad*1.7,k*.69,'rgba('+tone.ground+','+(.62*light)+')');
    haze(c,...foot,pad,k*.22,'#02050da8');
    // Reflect only the bottom edge in the shallow water under the sleeve.
    if(s.reflection){
      const [a,b]=[front[3],front[2]];
      c.save();
      c.transform((b[0]-a[0])/192,(b[1]-a[1])/192,0,size*.015,a[0],a[1]);
      c.globalAlpha=.83*light;
      for(let v=0;v<96;v+=2){
        const ripple=v*(.035+.023*low)*(sin(v*.72+t*1.1)+.69*cos(v*1.55-t*.33));
        c.drawImage(s.reflection,0,v,192,2,ripple,v,192,2.1);
      }
      c.restore();
    }
    const r=1.84,z=-.048;
    s.platter??=pressing();
    const vinyl=s.vinyl=[P(extension-r,r,z),P(extension+r,r,z),P(extension+r,-r,z),P(extension-r,-r,z)];
    c.save();mount(c,vinyl,512);
    c.translate(256,256);
    c.save();c.rotate(.38*yaw-.17*pitch+.095*reach);
    c.drawImage(s.platter,-256,-256);c.restore();
    // A coloured grazing reflection connects the cut rim to this cover's
    // actual light field. A soft contact penumbra sits under the paper lip.
    c.beginPath();c.arc(0,0,253,0,tau);c.clip();
    const seam=(radius-extension)*256/r;
    c.fillStyle=ramp(c,seam,0,255,0,'#010614cc','#080b1100',
      'rgba('+tone.right+','+clamp(.17*light)+')');
    c.fillRect(seam-22,-256,294-seam,512);c.restore();
    // The aperture projects a taper onto the rippled foreground. Its
    // spread depends on the record extension and the illuminated edge.
    c.save();c.globalCompositeOperation='screen';
    for(const d of [-1,1]){
      const corner=d<0?front[3]:front[2],x0=corner[0],y0=corner[1];
      const color=d<0?tone.left:tone.right;
      const u=x0+d*(p.w*.30+size*reach*.6);
      c.fillStyle=ramp(c,x0,y0,u,p.h,'rgba('+color+','+.22*light+')','rgba('+color+','+.07*light+')','transparent');
      poly(c,[[x0,y0],[x0+d*size*.28,y0-2],[u+d*p.w*.15,p.h],[u,p.h]],c.fillStyle);
      line(c,[x0,y0],[u,p.h],'rgba('+color+','+.21*light+')',.9);
    }
    c.restore();
    // The live projection and the moving DOM print share a single face.
    // Keep the light, vinyl and floor during the approach.
    if(f.coverMoving)return;
    const edge=yaw>0?1:0;
    const lip=pitch>=0?0:3,tip=pitch>=0?1:2;
    poly(c,[front[lip],front[tip],back[tip],back[lip]],
      ramp(c,...front[lip],...back[lip],'#fff5d6','#ab9374','#403532'),'#fff1c958',.65);
    poly(c,[front[edge],back[edge],back[3-edge],front[3-edge]],
      ramp(c,...front[edge],...back[edge],'#efe1c6','#6d6153','#241f1b','#caba9a'),'#1b1714',.7);
    line(c,back[edge],back[3-edge],'#e8d5ae',1.1);
    c.save();mount(c,front,768);
    if(s.print)c.drawImage(s.print,0,0);
    else{
      c.fillStyle='#262b34';c.fillRect(0,0,768,768);
      disc(c,384,384,190,'#514b43');disc(c,384,384,137,'#272833');
    }
    c.fillStyle=ramp(c,0,0,18,0,'#06060643','#ffffff26','#16151724','transparent');c.fillRect(0,0,18,768);
    c.strokeStyle='#ffedd978';c.lineWidth=1.65;c.strokeRect(1,1,766,766);
    const natural=225+215*sin(t*.27)+60*mid+75*high+215*reach-4*s.slideX;
    const shine=mix(natural,clamp((s.lookX-.5)*2.4+.5)*845-55,s.hover*.83)+s.note*(s.wordP-.5)*107;
    c.globalAlpha=light*(.11+.079*s.hover);
    c.fillStyle=ramp(c,shine-310,0,shine+92,160,'transparent','#fce6d221','#ffe6c1','#fef4dd29','transparent');
    c.fillRect(0,0,768,768);c.restore();
    // A confined shaft of light follows the actual colour centroid.
    haze(c,...source,size*.57,size*.48,'rgba(252,226,184,'+(.045*light)+')');
    s.stats={cover:!!s.print,reveal:reach,beam:source,extension,slide:s.slideX,hover:s.hover};
  }
  // A coated scale's cool face and warm underside share one set of
  // pre-lit textures. Only the local normal, tint and pose change per frame.
  const sw=54,sh=42,grades=56;
  function scaleStock(){
    return layer(sw*grades,sh*3,g=>{
      for(let family=0;family<3;family++)for(let i=0;i<grades;i++){
        const level=i/(grades-1),bronze=family*.5;
        const metal=(value,spec=0)=>{
          const l=level*value;
          const r=7+l*(204+70*bronze)+spec*240;
          const v=16+l*(234-40*bronze)+spec*247;
          const b=22+l*(249-134*bronze)+spec*253;
          return 'rgb('+floor(r)+','+floor(v)+','+floor(b)+')';
        };
        g.save();g.translate(sw*i,sh*family);
        g.beginPath();g.moveTo(2,12);g.bezierCurveTo(11,2,27,-2,41,9);
        g.quadraticCurveTo(49,15,52,20);g.bezierCurveTo(43,30,34,41,18,39);
        g.bezierCurveTo(6,38,-1,26,2,12);g.closePath();
        g.lineJoin='round';g.strokeStyle='#03090ff2';g.lineWidth=3;g.stroke();
        g.fillStyle=ramp(g,15,5,34,38,metal(.41),metal(.98,.044),
          metal(1.28,.088),metal(.89),metal(.50),metal(.38,.037));g.fill();
        g.clip();
        g.fillStyle=metal(.78,.021);g.beginPath();g.moveTo(4,11);
        g.quadraticCurveTo(29,12,52,20);g.quadraticCurveTo(22,17,4,11);g.fill();
        // Fine directional striations are baked into the atlas, so they
        // remain attached to each rotating plate.
        for(let streak=0;streak<8;streak++){
          const y=7+streak*3.1;
          g.strokeStyle=streak%2?'#fffaf532':'#08141c25';
          g.lineWidth=.52;
          g.beginPath();g.moveTo(0,y-4);g.quadraticCurveTo(25,y,52,y+1.6);g.stroke();
        }
        g.strokeStyle=metal(1,.10);g.lineWidth=1.12;
        g.beginPath();g.moveTo(7,12);g.quadraticCurveTo(26,18,51,20);g.stroke();
        g.strokeStyle=metal(.85,.23);g.lineWidth=1.75;
        g.beginPath();g.moveTo(2,12);g.bezierCurveTo(11,2,27,-2,41,9);g.quadraticCurveTo(49,15,52,20);g.stroke();
        // A rolled lower edge has a dark core and a reflected lower lip.
        // Both are part of the stock, never drawn per-instance.
        g.strokeStyle=metal(.22,.012);g.lineWidth=6;
        g.beginPath();g.moveTo(52,20);g.bezierCurveTo(43,30,34,41,18,39);g.stroke();
        g.strokeStyle=metal(.65,.14);g.lineWidth=1.95;
        g.beginPath();g.moveTo(52,20);g.bezierCurveTo(43,30,34,41,18,39);g.stroke();
        g.restore();
      }
    });
  }
  function shell(cols,rows){
    const points=[];
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const u=(i+(j%2)*.5)*tau/cols,v=j*tau/rows;
      points.push({u,v,co:cos(u),si:sin(u),radius:.91+.085*sin(3*u+.35)+.07*sin(2*u-1),
        thickness:.334+.082*cos(2*u-.39)+.048*sin(3*u-.72),
        drift:.05*sin(2*u),bend:.305*sin(2*u+.81)+.19*cos(3*u-.41),
        grain:hash(i+j*cols)-.5,ix:i/cols,iy:j/rows,
        before:j*cols+((i+cols-1)%cols),after:j*cols+((i+1)%cols),
        near:((j+rows-1)%rows)*cols+i,far:((j+1)%rows)*cols+i});
    }
    return {points,order:[],tiles:new Float32Array(cols*rows*8)};
  }
  function tide(c,s,f,p){
    const {x,y,scale:k,rise,encore,travel,mid,high,t,instant,detail,cameraGain}=p;
    const cols=[30,40,48][detail],rows=detail===0?12:16;
    const H=k*(p.full?4.40:4.79)*(f.framing??1);
    const a=t*.245+s.motion[0]*.115;
    const yaw=.32+s.yaw+cameraGain*(.13*sin(a*1.12)-.21*encore+.056*mid);
    const tilt=.22+s.tilt*1.46+cameraGain*(.15*sin(a*.86)+.057*rise);
    const roll=-.48+.13*cos(a*.83)+.14*travel;
    // Delayed compression redistributes mass around the loop as the
    // attack travels. Local folds keep their spacing as the body flexes.
    const flex=clamp(f.swell??1,0,1.6)*clamp(.6*p.lift+.4*p.trace);
    const ca=cos(tilt),sa=sin(tilt),cb=cos(yaw),sb=sin(yaw),cc=cos(roll),sc=sin(roll);
    const wave=clamp(f.swell??1,0,1.6),bronze=clamp(f.bronze??.83,0,1.5);
    s.stock??=scaleStock();
    if(s.shell?.points.length!==cols*rows)s.shell=shell(cols,rows);
    const {points,order,tiles}=s.shell;
    order.length=0;
    // Stagger adjacent rows. The two central differences then sample
    // precisely opposite neighbours, including at both seams of the torus.
    let left=9,right=-9,top=9,base=-9;
    for(const q of points){
      const {u,v,co,si,radius}=q;
      const twist=v+u+.32*sin(3*u+a*.38)+a*.29;
      const turn=2*u-a*1.17,fold=3*u+a*.64;
      const surge=flex*(.62+.38*sin(turn));
      const width=q.thickness*(1+.12*cos(2*twist+3*u+a*.39)+.19*surge);
      const r=width*(.95+.19*cos(turn))*cos(twist);
      const arc=radius+.068*sin(fold)+surge*.104;
      const X=(arc*1.10+r)*co+q.drift;
      const Y=(arc*.83+r)*si-.16*co+.084*sin(turn);
      const Z=q.bend+.22*cos(turn)+surge*.12*sin(fold)+width*(1.21-.19*cos(turn))*sin(twist);
      const xp=X*cb+Z*sb,zt=Z*cb-X*sb,yp=Y*ca-zt*sa;
      q.x=xp*cc-yp*sc;q.y=yp*cc+xp*sc;q.z=Y*sa+zt*ca;
      left=min(left,q.x);right=max(right,q.x);top=min(top,q.y);base=max(base,q.y);
    }
    const scale=min(H/(base-top+.40),k*7.36/(right-left+.62)),tx=x-scale*(left+right)*.5;
    const ty=y-scale*(top+base)*.5+H*.012*sin(a*2.8);
    const lightAngle=.53+.08*sin(a*.58)+.07*high,lx=cos(lightAngle),ly=sin(lightAngle);
    const fronts=s.ripples.map(q=>({...q,age:max(0,p.now-q.at)*(q.soft?.00165:.001)})).filter(q=>q.age<1.50);
    if(instant&&instant.age<1.50)fronts.push(instant);
    // The leading edge tips quickly, then yields to the trailing row. The
    // existing low-pass envelope suppresses chatter between adjacent beats.
    const attack=wave*max(0,p.lift-p.trace),settling=wave*max(0,p.trace-p.lift);
    let near=0,group=0;
    const bell=z=>exp(-z*z);
    for(const q of points){
      const L=points[q.before],R=points[q.after],D=points[q.near],E=points[q.far];
      const ax=(R.x-L.x)*.5,ay=(R.y-L.y)*.5,az=(R.z-L.z)*.5;
      const bx=(E.x-D.x)*.5,by=(E.y-D.y)*.5,bz=(E.z-D.z)*.5;
      let nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
      const nl=hypot(nx,ny,nz)||1;nx/=nl;ny/=nl;nz/=nl;
      let stir=0;
      for(const front of fronts){
        // Geodesic distance around both loops, so contact crosses seams.
        let u=abs(q.ix-front.u),v=abs(q.iy-front.v);
        const d=hypot(min(u,1-u)*5.8,min(v,1-v)*2.1);
        stir+=(front.soft?.36:.83)*bell((d-front.age*1.9)*3.05)*(1-front.age/1.50);
      }
      if(stir>.025)near++;
      stir=clamp(stir);
      const hinge=s.note*bell((q.ix-s.wordP)*7.4);
      const sweep=.5+.5*cos(3*q.u+q.v-a*2.83-1.8*p.trace);
      const open=clamp(.035+wave*(.025*sweep+p.lift*(.28+.70*sweep)+
        p.trace*(.105+.16*(1-sweep)))+attack*(.19+.37*sweep)+settling*.21*(1-sweep)+stir+.19*hinge,0,1.08);
      group+=open;
      if(nz<-.34-open*.48)continue;
      // Rotate each tip about its root. The face normal turns in the
      // opposite direction and exposes the copper underneath.
      const len=hypot(ax,ay,az)||.001,bend=sin(open)*len,turn=cos(open),inv=sin(open)/len;
      const x1=nx*turn-ax*inv,y1=ny*turn-ay*inv,z1=nz*turn-az*inv;
      const z=q.z+nz*bend*.57,zoom=scale/(1-z*.086);
      q.depth=z;q.px=tx+(q.x+nx*bend*.57)*zoom;q.py=ty+(q.y+ny*bend*.57)*zoom;
      q.ax=(ax*turn+bend*nx)*zoom*1.80;q.ay=(ay*turn+bend*ny)*zoom*1.80;
      q.bx=bx*zoom*1.39;q.by=by*zoom*1.39;
      const l=x1*lx+y1*ly,j=y1*lx-x1*ly;
      const lambert=max(0,-.48*x1-.78*y1+.42*z1);
      const key=bell((j+.49+.12*l)*6.6)*(.38+.62*max(0,z1));
      const rim=bell((l-.72-.21*j)*11),sky=bell((j+.84)*17);
      const exposure=(.125+.34*lambert+.55*key+.52*rim+.55*sky+.12*q.grain+.23*bell((j-.44)*10))*(.84+z*.18);
      const under=clamp(-z1*6);
      const rimLight=clamp((open-.13)*1.6)*max(0,1-abs(z1)*2.6);
      const strip=bell((j+.18+.27*l-.085*sin(a))*19);
      const luma=mix(exposure,.13,under)+.25*stir+.31*rimLight+.33*strip*max(0,z1);
      const warm=clamp((-.56-cos(q.u+q.v)+.12*q.grain+.46*(bronze-.83)+.20*open+.13*stir+.18*hinge)*2.2);
      q.family=Math.round(2*clamp(bronze*1.21*max(warm,under,rimLight)));
      q.index=Math.round(clamp(luma,.048,1)*(grades-1));
      q.drawFrame=s.frames;order.push(q);
    }
    order.sort((a,b)=>a.depth-b.depth);
    const foot=y+.568*H;
    // Diffuse reflection on the brushed floor follows each visible
    // glint's horizontal position, projected height and depth.
    c.save();c.globalCompositeOperation='screen';
    for(let j=0;j<order.length;j+=detail?3:5){
      const q=order[j];
      if(q.index<24)continue;
      const dx=(q.px-x)*.963,dy=(foot-q.py)*.111,power=(q.index-24)/32;
      const py=foot+dy*.52+H*q.depth*.012;
      const width=H*(.023+.061*power);
      c.globalAlpha=.038*power*(1.2-.33*q.depth);
      c.fillStyle=q.family?'#ffe0a1':'#a3dfff';
      c.fillRect(x+dx-width*.5,py,width,max(1,H*.005));
    }
    c.restore();
    // A recessed pool of light separates the floor from the hanging body.
    haze(c,x-H*.34,y-H*.17,H*.53,H*.65,'#93dfff33');
    haze(c,x+H*.39,y+H*.19,H*.58,H*.58,'rgba(229,133,68,'+(.085+.091*flex)+')');
    haze(c,x,foot,H*1.07,H*.158,'#64abc34a');
    c.save();
    c.translate(x,foot);c.scale(1,.117);
    c.beginPath();c.arc(0,0,H*.68,0,tau);c.lineWidth=1.9;
    c.strokeStyle=ramp(c,-H*.68,0,H*.68,0,'#a8e0ff61','#66838439','#ffd39659');c.stroke();
    c.restore();
    haze(c,x,foot,H*.61,H*.084,'#00050bf1');
    haze(c,x,foot-H*.012,H*.27,H*.031,'#02060bd9');
    haze(c,x+H*.21,foot,H*.12,H*.025,'#c6935741');
    // Dark, recessed backing follows the centreline beneath the hinges,
    // keeping the links visible as the outer scales lift.
    c.beginPath();
    for(let i=0;i<=cols;i++){
      const idx=i%cols;
      let u=0,v=0;
      for(let j=0;j<rows;j++){
        const pt=points[j*cols+idx];
        u+=pt.x;v+=pt.y;
      }
      const dx=tx+u*scale/rows,dy=ty+v*scale/rows;
      if(!i)c.moveTo(dx,dy);else c.lineTo(dx,dy);
    }
    c.closePath();c.strokeStyle=ramp(c,x-H*.37,y-H*.36,x+H*.27,y+H*.36,
      '#0c161e','#201c1a','#0d1a22','#32261c','#0e1921');
    c.lineWidth=scale*.408;c.lineJoin='round';c.stroke();
    let i=0,distance=Infinity;
    s.target=[[x-H*.56,y-H*.5],[x+H*.56,y-H*.5],[x+H*.56,y+H*.50],[x-H*.56,y+H*.50]];
    for(const q of order){
      const {ax,ay,bx,by,px,py}=q,ox=px-(ax+bx)*.5,oy=py-(ay+by)*.5;
      // Store the same affine basis used by the painter for reverse picking.
      tiles[i]=ox;tiles[i+1]=oy;tiles[i+2]=ax;tiles[i+3]=ay;tiles[i+4]=bx;tiles[i+5]=by;
      tiles[i+6]=q.ix;tiles[i+7]=q.iy;
      const metric=(px-x+H*.27)**2+(py-y)**2;
      if(metric<distance){distance=metric;s.centerTile=i;}
      c.save();c.transform(ax/sw,ay/sw,bx/sh,by/sh,ox,oy);
      c.drawImage(s.stock,q.index*sw,q.family*sh,sw,sh,0,0,sw,sh);c.restore();
      i+=8;
    }
    // Use the actual front-facing metal for a few sharp glints. Their
    // weight rises continuously into a highlight rather than flashing.
    if(!p.calm)for(let j=0;j<points.length;j+=7){
      const q=points[j];
      if(q.drawFrame!==s.frames||q.depth<.1||q.index<47)continue;
      const alpha=(q.index-46)/10*clamp(q.depth*1.7)*p.particles;
      haze(c,q.px,q.py,H*.049,H*.009,'rgba(255,243,212,'+alpha*.34+')');
    }
    s.tiles=tiles.subarray(0,i);
    haze(c,x-H*.22,y-H*.39,H*.49,H*.33,'#b9e3fa15');
    haze(c,x+H*.14,y+H*.08,H*.28,H*.25,'rgba(220,141,76,'+(.02+.083*p.lift)+')');
    s.stats={plates:points.length,contact:near,waves:fronts.length,angle:group/points.length,opening:p.lift};
  }
  // Standing-wave table in plate coordinates. Grains accelerate towards
  // the nodal curves and retain velocity as the vibration modes change.
  const side=96,stride=side+1;
  // At grazing incidence a small patch of a Chladni field appears as
  // nearly parallel, uneven furrows. Keep the modes coherent at both
  // boundaries while their internal nodes migrate under the lens.
  const lanes=8;
  function mode(offset,sign){
    const wave=new Float32Array(stride*stride);
    for(let j=0;j<=side;j++)for(let i=0;i<=side;i++){
      const x=i/side,z=j/side;
      const delta=sin(PI*z)*(.71*sin(x*10.4+z*4.3+offset)+.35*sin(x*17-z*14+offset));
      wave[j*stride+i]=sin(PI*lanes*z+delta+offset*.27*sign*sin(z*PI));
    }
    return wave;
  }
  function bed(count){
    const points=new Float32Array(count*4),offset=new Float32Array(count);
    for(let i=0;i<points.length;i+=4){
      points[i]=hash(i);points[i+1]=hash(i+1);
      // Different grain sizes settle across a band around each node.
      offset[i/4]=(hash(i+2)+hash(i+3)-1)*(i%56?.23:1.35);
    }
    return {points,count,offset,waves:[mode(0,1),mode(1.98,-1),mode(3.68,1)],
      field:new Float32Array(stride*stride),fresh:true};
  }
  function simulate(b,p,depth){
    const {rise,lead,travel,encore,wake,low,mid,high,instant,step,t}=p;
    const pulse=instant&&instant.age<1.8?instant:null;
    if(!step&&!b.fresh&&!pulse&&!p.settling)return false;
    const {points:pts,offset,waves:[near,cross,returning],field:v}=b;
    const q=clamp(.79*rise+.16*lead+.08*travel+.13*mid+.06*sin(t*.34)+.17*(p.lift||0));
    const r=.69*encore+.18*wake+.12*high;
    for(let i=0;i<v.length;i++)v[i]=mix(near[i],cross[i],q)+returning[i]*r;
    const amount=clamp((.97+low*.34)*depth,.12,1.64);
    const steps=b.fresh?6:clamp(Math.ceil(step*64),1,3);
    const dt=b.fresh?1:clamp((step||(p.interactionStep??1/60))*60/steps,0,1);
    const damping=.67**dt;
    let displacement=0;
    for(let n=0;n<steps;n++){
      for(let i=0;i<pts.length;i+=4){
        const x=pts[i],y=pts[i+1];
        const col=min(side-1,floor(x*side)),row=min(side-1,floor(y*side)),j=col+stride*row;
        const fx=x*side-col,fy=y*side-row;
        const a=v[j+1]-v[j],d=v[j+stride]-v[j],bend=v[j+stride+1]-v[j+stride]-a;
        const u=2*(a+fy*bend),w=2*(d+fx*bend);
        const level=v[j]+fx*a+fy*d+fx*fy*bend-offset[i/4];
        const z=-.0034*amount*level/(.073+u*u+w*w);
        let ax=z*u,ay=z*w;
        if(pulse){
          const dx=x-pulse.u,dy=y-pulse.v,d=Math.sqrt(dx*dx+dy*dy);
          const ring=d-pulse.age*.46;
          if(abs(ring)<.22){
            const push=(pulse.soft?.0014:.0027)*exp(-290*ring*ring)*(1-pulse.age/1.8)/max(.018,d);
            ax+=dx*push;ay+=dy*push;
          }
        }
        const vx=pts[i+2]=clamp(pts[i+2]*damping+ax*dt,-.012,.012);
        const vy=pts[i+3]=clamp(pts[i+3]*damping+ay*dt,-.012,.012);
        pts[i]=clamp(x+vx*dt,.006,.994);pts[i+1]=clamp(y+vy*dt,.006,.994);
        displacement+=abs(vx)+abs(vy);
      }
    }
    b.fresh=false;b.shift=displacement/(b.count*steps);
    return true;
  }
  const sandWidths=[656,856,1032],sandPixels=[256000,445000,624000],surfaceRates=[23,28,36];
  function sandFilm(w,h,detail){
    const W=max(1,floor(min(w,sandWidths[detail],Math.sqrt(sandPixels[detail]*w/h))));
    const H=max(1,Math.round(W*h/w));
    const surface=layer(W,H,()=>{},{willReadFrequently:true}),g=surface.getContext('2d');
    const image=g.createImageData(W,H);
    const grit=new Float32Array(65536),colour=new Uint32Array(512),profile=new Float32Array(512);
    const shade=new Uint32Array(image.data.buffer);
    let seed=31891;
    // A stable, sub-pixel grain structure. Never re-seed highlights per beat.
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<grit.length;i++){
      const a=rand(),b=rand();
      grit[i]=.18+1.21*a+.65*b*b*b*b+(a>.974&&b>.49?1.21:0);
    }
    for(let j=0;j<512;j++){
      const z=j/512;
      // One long slope with grazing light, a narrow lee shadow and a
      // secondary ridge. Give sand between crests visible fine texture.
      profile[j]=.068+.48*exp(-z*4.9)+.38*exp(-z*19)+.34*exp((z-1)*14)+.078*exp(-((z-.29)**2)*46);
    }
    return {W,H,g,image,surface,grit,colour,profile,shade,
      ridges:new Float32Array((W+1)*(lanes+1)),strength:new Float32Array(W+1)};
  }
  function sandColour(film,tint){
    if(film.tint===tint)return;
    film.tint=tint;
    for(let i=0;i<512;i++){
      const e=i/281,k=min(e,1.35);
      const r=8+floor(246*min(1,e*(.95+.35*tint)));
      const g=9+floor(237*min(1,e*(.70+.21*k)));
      const b=12+floor(217*min(1,e*(.57-.28*tint+.29*k)));
      film.colour[i]=(255<<24)|(b<<16)|(g<<8)|r;
    }
  }
  function sandHeight(film,x,z){
    const off=floor(x*film.W)*(lanes+1);
    const d=min(lanes-.001,z*lanes),j=floor(d),r=film.ridges;
    return mix(r[off+j],r[off+j+1],d-j);
  }
  function sandDepth(film,u,v){
    const off=floor(u*film.W)*(lanes+1),r=film.ridges;
    if(v<r[off]||v>r[off+lanes])return null;
    for(let i=0;i<lanes;i++){
      const a=r[off+i],b=r[off+i+1];
      if(v<=b)return (i+(v-a)/(b-a))/lanes;
    }
    return 1;
  }
  // A moving finger pushes material out of the trough and builds a lip.
  // Sample its footprint on the physical bed before the lens projects it.
  // Joining successive contact points prevents a fast stroke from leaving
  // a string of isolated dents. Pressure is bounded even on a second pass.
  const subLanes=32, rakeSamples=lanes*subLanes;
  function rakeColumn(buffer,weight,u,trails){
    let marked=false;
    for(const t of trails){
      if(u<t.left||u>t.right)continue;
      if(!marked){buffer.fill(0);weight.fill(0);marked=true;}
      const x=(u-t.u)*t.sx;
      for(let i=t.lo;i<=t.hi;i++){
        const y=(i/rakeSamples-t.v)*t.sy;
        const k=t.joint?clamp((x*t.dx+y*t.dy)*t.inv):0;
        const dx=x-k*t.dx,dy=y-k*t.dy,d=dx*dx+dy*dy;
        if(d>=1.69)continue;
        const influence=(1.69-d)*t.force;
        if(influence<=weight[i])continue;
        weight[i]=influence;
        const dent=max(0,1-d/.87),rim=max(0,1-abs(d-1.03)/.66);
        const lit=clamp(.51-.35*dx+.52*dy);
        const relief=t.force*(rim*rim*(.14+.86*lit)-.86*dent*dent);
        buffer[i]=relief;
      }
    }
    return marked;
  }
  function rememberContact(film,instant,now){
    const trails=film.trails??=[];
    while(trails.length&&now-trails[0].at>3600)trails.shift();
    if(instant&&film.contactAt!==instant.at){
      film.contactAt=instant.at;
      const {u,v,soft}=instant,last=trails.at(-1);
      const width=(soft?.019:.030)*(.78+.47*v);
      const sx=1/width,sy=.47/width;
      const joint=!!last&&now-last.at<177&&last.soft===soft&&hypot(u-last.u,v-last.v)<.135;
      const a=joint?last.u:u,b=joint?last.v:v,dx=(a-u)*sx,dy=(b-v)*sy;
      trails.push({u,v,at:now,soft,gain:soft?.31:1,joint,sx,sy,dx,dy,inv:1/max(.0001,dx*dx+dy*dy),
        left:min(a,u)-1.3/sx,right:max(a,u)+1.3/sx,
        lo:max(0,floor((min(b,v)-1.3/sy)*rakeSamples)),
        hi:min(rakeSamples,Math.ceil((max(b,v)+1.3/sy)*rakeSamples))});
      if(trails.length>12)trails.shift();
    }
    for(const t of trails)t.force=t.gain*(1-(now-t.at)/3600)**1.65;
    return trails;
  }
  function exposeSand(film,p,s,f){
    const {W,H,image,ridges,strength,grit,profile,shade,colour}=film;
    const {h,y,scale:k,rise,encore,travel,trace,lift,t,mid,low,instant}=p;
    const light=.4+.075*sin(t*.22)+.064*mid+.09*encore+s.yaw*.26;
    const zoom=clamp(f.framing??1,.78,1.08),base=y/h+.026+s.tilt*.31,scale=k/h;
    const reach=1.02+.11*zoom+.08*s.tilt;
    const flow=.28*t+.33*s.motion[0]+s.yaw*1.21;
    const pattern=clamp(f.pattern??1,0,1.4);
    const focus=clamp(.89-.1*lift-.052*low,.74,1.05);
    const crest=base-scale*(.86+.17*rise+.19*lift);
    // Store displacement in bed coordinates. Repeated pointer contacts
    // leave distinct, slowly filling hollows instead of one transient ring.
    const trails=rememberContact(film,instant,p.now);
    const rake=film.rake??=new Float32Array(rakeSamples+1);
    const weight=film.pressure??=new Float32Array(rakeSamples+1);
    const pulse=instant&&instant.age<1.8?instant:null;
    for(let i=0;i<=W;i++){
      const u=i/W,q=(u-.5)/zoom+.5+s.yaw*.24;
      const lip=.59*sin(q*5.42+.48+flow*.25)-.28*sin(q*10.64+flow*.36)+.12*sin(q*18.1-flow*.22);
      const v=clamp(crest+scale*(lip-.81*(q-.43)+.14*travel+.041*mid),.098,.73);
      const off=i*(lanes+1);
      const disturbed=trails.length&&rakeColumn(rake,weight,u,trails);
      const exposure=.17+1.21*exp(-((u-light)**2)*15)+.48*exp(-((u-.72)**2)*34)+.61*s.note*exp(-((u-s.wordX)**2)*71);
      strength[i]=exposure;
      const ripple=.048*sin(19*q+flow*.15)+.028*sin(57*q)+.016*sin(100*q);
      for(let j=0;j<=lanes;j++){
        const root=j/lanes,depth=root*(.27+.78*root);
        const sway=sin(q*8.6+flow+root*6.3)+.38*sin(q*18.8-flow*.62-root*4.7);
        const crestMove=.13*pattern*(.62+.38*rise)*sway+.14*trace+.026*low;
        const delta=depth*(1-v)*reach*(1+.12*sin(q*11+2.35*root)+.095*sin(q*6-root*5)+.073*sway);
        const ridge=sin(q*9+root*11+flow*.48)+.46*cos(q*18+root*7-flow*.3);
        // Adjacent modes partially converge, then open out at a different
        // rate. Grain trajectories and the inverse picking map use these
        // same heights, including at a raked crest.
        const shear=sin(q*12.8+root*9.42+flow*.26)-.52*sin(q*22-root*10+flow*.37);
        const fold=sin(root*PI)*(.015+.011*pattern+.024*trace)*shear;
        let point=v+delta+(j?.023+.019*root:.006)*(ripple+crestMove)+.016*ridge*root+fold;
        let shift=0;
        for(const trail of trails){
          const dx=(u-trail.u)*11,dz=(root-trail.v)*6,dist=dx*dx+dz*dz;
          if(dist<6)shift+=.031*trail.force*(1-dist*1.6)*exp(-dist*1.45);
        }
        point+=clamp(shift,-.022,.038);
        if(pulse){
          const dx=u-pulse.u,dz=root-pulse.v;
          const dist=Math.sqrt(dx*dx+dz*dz)-pulse.age*.40;
          point-=.011*exp(-dist*dist*180)*(1-pulse.age/1.8);
        }
        ridges[off+j]=j?max(point,ridges[off+j-1]+.009):point;
      }
      if(i===W)break;
      let py=0;
      const top=ridges[off]*H;
      const near=min(H,Math.ceil(top));
      const spread=H*.026;
      for(;py<near;py++){
        const j=py*W+i,v=(top-py)/spread;
        const l=.019+.018*grit[j&65535]+.033*exposure+.61*exposure/(1+v*v*6)+.13*exposure/(1+v*v*.035);
        shade[j]=colour[min(511,floor(l*189))];
      }
      for(let lane=0;lane<lanes&&py<H;lane++){
        const lo=H*ridges[off+lane],hi=H*ridges[off+lane+1],end=min(H,Math.ceil(hi));
        const step=512/max(.01,hi-lo);
        const fringe=.86+.22*cos(lane*1.71+q*13.5-flow*.36)+.13*sin(q*31.5+lane*2.54);
        const gain=(273+51*lift)*exposure*fringe*(1+.27*sin(11*q+lane*1.3+flow*.72))/(1+lane*.22);
        const grainAmount=clamp(1.24-.032*lane*lane,.31,1);
        for(;py<end;py++){
          const j=py*W+i,grain=grit[j&65535],g=mix(.93,grain,grainAmount);
          const v=clamp(floor((py-lo+(grain-.94)*focus)*step),0,511);
          let l=6+.15*gain*(1-grainAmount)+gain*profile[v]*g;
          if(disturbed){
            const depth=lane*subLanes+clamp((py-lo)*step/512)*subLanes;
            const at=min(rakeSamples-1,floor(depth)),pressure=mix(rake[at],rake[at+1],depth-at);
            // Small grains catch light on the side facing the source. The
            // opposite side is in shadow even where it crosses a crest.
            if(pressure<0)l*=1+pressure;
            else l+=pressure*(74+53*exposure)*grain;
          }
          shade[j]=colour[min(511,floor(l))];
        }
      }
    }
    film.g.putImageData(image,0,0);
    film.focus=light;
  }
  function sparkle(s,p,b,visible){
    const film=s.film,{W,H}=film;
    if(!film.dust){
      const cv=layer(W,H,()=>{},{willReadFrequently:true}),ctx=cv.getContext('2d');
      film.dust={cv,ctx,img:ctx.createImageData(W,H)};
    }
    const {cv,ctx,img}=film.dust;
    const px=img.data,pts=b.points,hasTrail=!!b.deposits;
    b.deposits??=new Float32Array(b.count*2);
    const marks=b.deposits;
    const hold=hasTrail?1-exp(-(p.step||p.interactionStep)*.72):1;
    px.fill(0);
    for(let i=0;i<visible;i++){
      const u=pts[4*i],z=pts[4*i+1],x=u*(W-2),col=floor(x);
      const y=sandHeight(film,u,z)*(H-2),row=floor(y);
      const d=2*i;
      // A faint deposit is advected slowly towards the newly settled node.
      // It lives on the sand, so changing the lens also moves old marks.
      marks[d]=mix(marks[d],u,hold);
      marks[d+1]=mix(marks[d+1],z,hold);
      if(row>=H-1||row<0)continue;
      const a=x-col,bias=y-row;
      const intensity=clamp(.33+film.strength[col]*.64)*max(.2,1-z*.86);
      for(let j=0;j<4;j++){
        const k=((row+(j>>1))*W+col+(j&1))*4;
        const density=(j&1?a:1-a)*(j>1?bias:1-bias);
        px[k]=255;px[k+1]=201;px[k+2]=132;
        px[k+3]+=density*intensity*(i%7?191:255);
      }
      if(i%3===0)continue;
      const markY=floor(sandHeight(film,marks[d],marks[d+1])*(H-1));
      if(markY>=H||markY<0)continue;
      const k=(markY*W+floor(marks[d]*(W-1)))*4;
      px[k]=231;px[k+1]=157;px[k+2]=87;px[k+3]+=87*intensity;
    }
    ctx.putImageData(img,0,0);
    return cv;
  }
  // Resolve a sparse subset of the same grains near the lens. Each uses its
  // own mass, flight and final dent on the moving bed, not a screen-space
  // trail. Gravity and damping scale with elapsed playback time.
  function nearSand(c,s,p,b,visible){
    if(!visible)return 0;
    const {w,h,lift,trace,instant,calm,detail}=p;
    const step=p.step||((instant||p.settling)?p.interactionStep:0);
    const film=s.film,pts=b.points,stride=detail===0?63:29;
    const count=Math.ceil(visible/stride);
    if(!b.gravel){
      const stones=Math.ceil(b.count/stride);
      b.gravel=new Float32Array(stones*5);
      for(let j=0;j<stones;j++)b.gravel[j*5+3]=hash(j+517);
      b.facet=layer(32,32,g=>{
        disc(g,16,16,15,'#5e4635');
        disc(g,15,15,14,ramp(g,9,2,20,28,'#fff6d6','#f5bc77','#aa7456','#5d4231'));
        poly(g,[[3,16],[8,5],[18,2],[15,11]],'#fff5d2ca');
      });
    }
    const grains=b.gravel,attack=max(0,lift-trace),scale=clamp(h/700,.66,1.5);
    let airborne=0;
    const pulse=instant&&instant.age<1.5?instant:null;
    c.save();
    for(let j=0;j<count;j++){
      const i=j*4*stride,k=j*5;
      const u=pts[i],z=pts[i+1];
      if(z<.115||z>.69)continue;
      const y=sandHeight(film,u,z);
      if(y>1.08)continue;
      const mass=grains[k+3];
      let altitude=grains[k],speed=grains[k+1],dent=grains[k+2];
      if(calm)altitude=speed=dent=0;
      else if(step){
        let impact=0;
        if(pulse){
          const r=hypot(u-pulse.u,z-pulse.v)-pulse.age*.4;
          impact=max(0,1-abs(r)*11)*(1-pulse.age/1.5);
        }
        const force=max(impact,p.step?attack*1.52:0);
        const cooldown=grains[k+4]-step;
        grains[k+4]=cooldown;
        if(!altitude&&!speed&&cooldown<=0&&force>.064+mass*.42){
          speed=(.19+.56*min(1,force))*(1-.55*mass);
          grains[k+4]=.35+.52*mass;
        }
        dent*=max(0,1-step*1.75);
        if(altitude||speed){
          altitude+=step*(speed-1.53*step);speed-=3.06*step;
          if(altitude<=0){
            altitude=0;
            if(speed<-.18)dent=clamp(-speed*1.5);
            speed=speed<-.31?-speed*.27:0;
          }
        }
      }
      grains[k]=altitude;grains[k+1]=speed;grains[k+2]=dent;
      if(altitude>0)airborne++;
      const x=u*w,ground=y*h;
      const size=scale*(1.51+mass*3.62)*(1+z*.67);
      const light=clamp(film.strength[floor(u*film.W)]*(1.13-z*.88));
      // The cast shadow stays on the surface as the grain separates from it.
      c.globalAlpha=clamp((.19+.54*dent)*light);
      c.fillStyle='#21130d';
      c.fillRect(x-size*.36,ground,size*(1.48+dent),size*.48);
      if(dent>.08){
        c.globalAlpha=light*dent*.54;c.fillStyle='#ffe3a4';
        c.fillRect(x-size*.78,ground+size*.5,size*1.64,.85*scale);
      }
      c.globalAlpha=light*clamp(.58+.22*mass+altitude*7);
      c.drawImage(b.facet,x-size*.5+altitude*h*(.26-mass*.54),ground-size*.70-altitude*h,size,size);
    }
    c.restore();
    return airborne;
  }
  // The same contact releases a finite number of grains from below the
  // surface. They decelerate on impact, then blend into the displaced rim.
  function scatterSand(c,s,p,density){
    const film=s.film;
    if(!film.trails?.length||!density)return;
    const scale=clamp(p.h/780,.70,1.6);
    c.save();
    for(const t of film.trails){
      const age=(p.now-t.at)*.001;
      if(age>1.25)continue;
      const seed=floor(t.at);
      const grains=(t.soft?11:t.joint?32:62)*density;
      for(let i=0;i<grains;i++){
        const n=seed+5*i,phi=tau*hash(n),mass=hash(n+1);
        const time=(.17+.29*hash(n+2))*(t.soft?.69:1);
        const phase=clamp(age/time),range=(.78+.56*hash(n+3))*(.13+.87*phase);
        const u=t.u+cos(phi)*range/t.sx,z=t.v+sin(phi)*range/t.sy;
        if(u<=0||u>=1||z<0||z>=1)continue;
        const x=u*p.w,floorY=sandHeight(film,u,z)*p.h;
        const lift=phase*(1-phase)*time*time*1.85*p.h;
        const y=floorY-lift,r=(.72+mass*1.42)*scale;
        const light=clamp(film.strength[floor(u*film.W)]*.87+.13);
        const falloff=clamp((1.25-age)*1.42)*light;
        c.globalAlpha=clamp(falloff*(.49+mass*.19)/(1+lift*.39));
        c.fillStyle='#210d06';c.fillRect(x-r*.4+lift*.46,floorY,r*1.65,r*.91);
        c.globalAlpha=clamp(falloff*(.62+lift*.019));
        c.fillStyle=i%3?'#f9bd76':'#ffe9bd';c.fillRect(x-r*.5,y-r,r,r*.91);
      }
    }
    c.restore();
  }
  function sand(c,s,f,p){
    const {y,w,h,instant,t,lift,trace,detail,mid}=p;
    const tint=clamp(f.warmth??.88,.15,1.50);
    const count=[7200,13000,17500][detail];
    if(s.bed?.count!==count)s.bed=bed(count);
    const b=s.bed,key=w+':'+h+':'+detail;
    if(s.filmKey!==key){
      const {trails,contactAt}=s.film||{};
      s.film={...sandFilm(w,h,detail),trails,contactAt};s.filmKey=key;
    }
    const film=s.film;
    if(p.calm)film.trails=null;
    const density=clamp(f.grains??1,.2,1);
    const visible=floor(count*density*p.particles);
    p.settling=!p.calm&&!!film.trails?.length;
    const moved=simulate(b,p,f.pattern??1);
    // Cache the optical surface between depth updates. Moving grains and
    // the sound envelope still run on the player's animation clock.
    if(!film.dust||film.tint!==tint||film.yaw!==s.yaw||film.tilt!==s.tilt||
       film.y!==y||film.zoom!==f.framing||film.pattern!==f.pattern||film.calm!==p.calm||
       (moved&&f.now-film.at>=1000/surfaceRates[detail])){
      sandColour(film,tint);exposeSand(film,p,s,f);
      Object.assign(film,{yaw:s.yaw,tilt:s.tilt,y,at:f.now,zoom:f.framing,pattern:f.pattern,calm:p.calm});
    }
    c.drawImage(film.surface,0,0,w,h);
    const edge=sandHeight(film,film.focus,0);
    haze(c,film.focus*w,edge*h,w*.38,h*.33,'rgba(246,165,82,'+(.086+.043*trace)+')');
    c.save();c.globalCompositeOperation='screen';
    const dots=moved||b.active!==visible||!film.dust||film.at===f.now?sparkle(s,p,b,visible):film.dust.cv;
    b.active=visible;
    c.globalAlpha=.62;c.drawImage(dots,0,0,w,h);c.globalAlpha=1;
    // The leading particles have a resolved ballistic arc. Wind carries
    // fine grains horizontally; heavier grains land close to the same lip.
    const gain=.09+.89*lift+.56*trace+.11*max(0,p.high);
    const scale=clamp(h/730,.54,1.6);
    const pts=b.points;
    // Defocused sparks behind the focal plane catch only grazing light.
    for(let i=0;i<104*density*p.particles;i++){
      const u=hash(i+311),phase=(t*(.12+.16*hash(i+53))+hash(i+511))%1;
      const v=sandHeight(film,u,0)-.017-(.13+.12*gain)*phase*hash(i+313);
      const r=scale*(1.1+9*hash(i+317)**3);
      c.globalAlpha=clamp(.20*film.strength[floor(u*film.W)]*sin(phase*PI));
      haze(c,u*w,v*h,r,r,'#ffd893');
    }
    for(let i=0;i<visible;i+=4){
      const u=pts[i*4],z=pts[i*4+1];
      if(z>.41)continue;
      const phase=t*(.33+.10*(i%6))+i*.41267;
      const a=phase-floor(phase),arc=4*a*(1-a);
      const y0=sandHeight(film,u,z);
      let force=gain;
      if(instant){
        const r=hypot(u-instant.u,z-instant.v)-instant.age*.40;
        force+=exp(-r*r*230)*clamp(1-instant.age/1.6)*1.2;
      }
      const weight=clamp(1.1-z*2.1)*film.strength[floor(u*film.W)];
      const dy=arc*force*weight*(.023+.187*(i%17/17)**3);
      const px=w*(u+dy*(.12+.17*mid)),py=h*(y0-dy);
      const r=scale*(.71+1.46*(i%11/11)**2);
      c.fillStyle=i%3?'#f8bc74':'#ffdfaf';
      c.globalAlpha=clamp(weight*(.51+.37*arc));
      c.fillRect(px,py,r,r*.93);
      if(i%29===0&&dy>.019)haze(c,px,py,r*4,r*4,'#f8c27f55');
    }
    c.restore();
    const airborne=nearSand(c,s,p,b,visible);
    scatterSand(c,s,p,density*p.particles);
    const le=sandHeight(film,.1,0),ri=sandHeight(film,.9,0);
    s.target=[[0,le*h],[w,ri*h],[w,h],[0,h]];
    s.stats={grains:visible,airborne,deposits:film.trails?.length||0,shift:b.shift,angle:s.yaw,pitch:s.tilt,impact:lift,tail:trace};
  }
  function render(c,id,f){
    if(!supported(id)||!(f?.width>0&&f.height>0))return false;
    const track=f.track?.id;
    const s=active?.id===id?active:enter(id,track);
    if(s.track!==track){
      // A new pressing replaces only its picture. Leave the viewer's
      // position, glass, metal stock and sand bed intact between songs.
      if(s.image)s.image.onload=s.image.onerror=null;
      s.track=track;s.image=null;s.lastSound=null;s.touch=null;s.contact=null;s.ripples.length=0;s.note=0;
    }
    if(id===ids[0])loadSleeve(s,f);
    const p=move(s,f);
    c.save();
    try{
      // The host may leave additive blending enabled for light trails.
      // A paper sleeve, a folded scale and a sand grain must occlude the
      // objects behind them, including on the shared player canvas.
      c.globalCompositeOperation='source-over';
      c.globalAlpha=1;
      if(id!==ids[2])room(c,s,p);
      if(id===ids[0])sleeve(c,s,f,p);
      else if(id===ids[1])tide(c,s,f,p);
      else sand(c,s,f,p);
      if(s.contact&&p.calm&&s.target){
        const [u,v]=s.contact,[a,b,,d]=s.target;
        const x=s.contact[2]??(a[0]+(b[0]-a[0])*u+(d[0]-a[0])*v);
        const y=s.contact[3]??(a[1]+(b[1]-a[1])*u+(d[1]-a[1])*v);
        disc(c,x,y,8,'#1b1a1dcc');disc(c,x,y,5,'#f1d095');disc(c,x,y,2.5,'#8d653b');
      }else if(!p.calm)s.contact=null;
      captionShade(c,f,p);
    }finally{c.restore();}
    s.frames++;
    return true;
  }
  function pickScale(t,x,y){
    for(let i=t.length-8;i>=0;i-=8){
      const u=t[i+2],v=t[i+3],p=t[i+4],q=t[i+5],det=u*q-v*p;
      if(abs(det)<.01)continue;
      const dx=x-t[i],dy=y-t[i+1];
      const a=(dx*q-dy*p)/det,b=(dy*u-dx*v)/det;
      if(((a-.5)/.48)**2+((b-.5)/.46)**2<=1)return [t[i+6],t[i+7],x,y];
    }
    return null;
  }
  function hitPoint(s,x,y){
    let point=x==null?[.5,.5]:s.tiles?pickScale(s.tiles,x,y):uv(s.target,x,y);
    if(!point&&s.vinyl){
      const disk=uv(s.vinyl,x,y);
      if(disk&&(disk[0]-.5)**2+(disk[1]-.5)**2<.246)point=disk;
    }
    if(s.film&&x!=null){
      if(x<0||x>s.target[1][0]||y<0||y>s.target[2][1])return false;
      const u=clamp(x/s.target[1][0]),z=sandDepth(s.film,u,y/s.target[2][1]);
      point=z==null?null:[u,z,x,y];
    }
    return point;
  }
  function interact(id,x,y,at,reduced=false){
    const s=active;
    if(!s||s.id!==id)return false;
    const point=hitPoint(s,x,y);
    if(!point)return false;
    if(id===ids[0]){
      s.aim=0;s.angle=s.angle<-.1?.18:-.49;
    }else{
      contact(s,reduced?null:{u:point[0],v:point[1],at});
      s.contact=reduced?point:null;
    }
    return true;
  }
  function drag(id,dx,dy,finish=false,cancel=false){
    const s=active;
    if(!s||s.id!==id)return false;
    if(!s.drag)s.drag={aim:s.aim,pitch:s.pitch};
    s.aim=clamp(s.drag.aim+dx*.0035,-.48,.52);
    s.pitch=id===ids[2]?clamp(s.drag.pitch+dy*.002,-.25,.24):clamp(s.drag.pitch+dy*.001,-.11,.13);
    if(finish||cancel){
      if(cancel){s.aim=s.drag.aim;s.pitch=s.drag.pitch;}
      s.drag=null;
    }
    return true;
  }
  function slide(dx,dy){
    if(active?.id!==ids[0])return;
    active.swipe=dx||dy?[clamp(dx*.36,-62,62),clamp(dy*.16,-16,16)]:null;
    root.requestVisualPreview?.();
  }
  function reset(){
    if(!active)return false;
    active.swipe=null;active.ripples.length=0;active.cursor=null;active.hover=0;
    Object.assign(active,{aim:0,angle:0,pitch:0,drag:null,touch:null,contact:null});
    if(active.film){active.film.trails=null;active.film.yaw=null;}
    return true;
  }
  function inspect(){
    const s=active;
    const q=s?.tiles,i=s?.centerTile;
    const scaleCenter=q?[q[i]+(q[i+2]+q[i+4])*.5,q[i+1]+(q[i+3]+q[i+5])*.5]:null;
    return s?{id:s.id,track:s.track,time:s.time,frames:s.frames,motion:s.motion.slice(),face:s.target,
      scaleCenter,yaw:s.yaw,tilt:s.tilt,drag:!!s.drag,touch:!!s.touch,marker:!!s.contact,...s.stats}:{id:'',frames:0};
  }
  const coverFace=()=>active?.id===ids[0]?active.target:null;
  const api={supported,render,suspend,interact,drag,slide,reset,inspect,coverFace,sleeveFace,roomBackdrop:()=>active?.id===ids[0]?active.bg:null};
  if(typeof module==='object'&&module.exports)module.exports={...api,ids,camera,uv,bed,simulate,daylight,impactEnvelope,shell,sandDepth,sandHeight};
  else root.ExhibitScenes=api;
})(typeof window==='object'?window:globalThis);

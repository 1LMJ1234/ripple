/* Gold-leaf screen. The three painted passes slide apart around the sun;
 * the crane's pinions and drifting scraps are functions of the audio clock. */
(function(root){
  'use strict';
  const {sin,cos,PI,min,max}=Math;
  const W=1500,H=900,ink='#0a1722';
  const clip=x=>min(1,max(0,x||0));
  const mix=(x,y,k)=>x+(y-x)*k;
  function random(seed){
    return ()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
  }
  function ramp(g,...stops){
    stops.forEach((v,i)=>g.addColorStop(i/(stops.length-1),v));return g;
  }
  function colour(c,x,y,w,h,...stops){return ramp(c.createLinearGradient(x,y,x+w,y+h),...stops);}
  // Crane profiles are shared by every depth plane of the flock.
  const outlines=new Map();
  function path(c,d,tone,line,width){
    let p=d;
    if(typeof d==='string'){
      p=outlines.get(d);
      if(!p){p=new Path2D(d);outlines.set(d,p);}
    }
    if(tone){c.fillStyle=tone;c.fill(p);}
    if(line){c.lineWidth=width;c.strokeStyle=line;c.stroke(p);}
  }
  function oval(c,x,y,w,h,color,angle=0){
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,angle,0,2*PI);c.fill();
  }
  function layer(w,h,fn){
    const el=typeof document==='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');el.width=w;el.height=h;
    fn(el.getContext('2d',{willReadFrequently:typeof document==='undefined'}));return el;
  }
  function silk(){
    const rng=random(6281);
    return layer(314,314,c=>{
      const grid=c.createImageData(314,314);
      for(let i=0;i<grid.data.length;i+=4){
        const n=(rng()+rng()-1)*21,light=n>0;
        grid.data[i]=light?255:15;grid.data[i+1]=light?223:14;
        grid.data[i+2]=light?160:45;grid.data[i+3]=Math.abs(n);
      }
      c.putImageData(grid,0,0);
      for(let i=0;i<480;i++){
        c.fillStyle=i%2?'#d5e2d606':'#02082d0b';
        c.fillRect(rng()*314,rng()*314,rng()*20,.65);
      }
    });
  }
  // Dry-brush flecks at the broken edges of metallic pigment.
  function flakes(c,rng,x,y,w,h,count){
    for(let i=0;i<count;i++){
      const dx=(rng()+rng()-1)*w,dy=(rng()+rng()-1)*h;
      const s=.45+Math.pow(rng(),4)*3.4;
      c.fillStyle=i%5?'#d3a85496':'#fee497d8';
      c.fillRect(x+dx,y+dy,s,s*(.4+rng()*.65));
    }
  }
  function sky(){
    return layer(W,H,c=>{
      c.fillStyle=colour(c,0,0,-80,780,'#091825','#173441','#205063','#307075','#b7985b');
      c.fillRect(0,0,W,H);
      c.fillStyle=ramp(c.createRadialGradient(1030,371,30,1030,371,794),'#06152e9e','#11192c65','#12223a00');
      c.fillRect(0,0,W,H);
      const rng=random(733);
      for(let i=0;i<130;i++){
        const x=rng()*W,y=rng()*H;
        c.fillStyle=ramp(c.createRadialGradient(x,y,0,x,y,160),i%3?'#01142b17':'#50998d1a','#06141b00');
        c.fillRect(x-160,y-160,320,320);
      }
      flakes(c,rng,176,193,260,169,710);
      flakes(c,rng,1361,117,270,110,370);
      flakes(c,rng,525,580,675,110,660);
      const stamp=new Path2D();
      for(let i=1;i<7;i++){
        stamp.moveTo(W*i/6-1,0);stamp.lineTo(W*i/6-1,H);
      }
      path(c,stamp,null,'#af8b4e18',1);
      for(let i=0;i<280;i++){
        c.fillStyle='#b5c6ba0a';c.fillRect(rng()*W,rng()*H,1+rng()*190,.5+rng()*1.7);
      }
    });
  }
  function disc(){
    return layer(496,496,c=>{
      const rng=random(136);c.translate(248,248);
      const p=new Path2D();p.arc(0,0,232,0,2*PI);
      path(c,p,colour(c,5,-237,-45,524,'#9c2926','#d74b33','#f5974b'),'#e7bc74',1.4);
      c.save();c.clip(p);
      for(let i=0;i<1200;i++){
        c.fillStyle=i%3?'#5f172018':'#fec17834';
        c.fillRect(rng()*480-240,rng()*480-240,2+Math.pow(rng(),4)*48,rng()*1.7);
      }
      flakes(c,rng,112,170,220,102,600);
      c.restore();
      c.beginPath();c.arc(0,0,240,2.9,4.95);c.strokeStyle='#e8c990ad';c.lineWidth=.85;c.stroke();
    });
  }
  const hills=[
    [478,534,512,586,621,572,528,557,546,489,417],
    [553,535,688,644,601,665,643,625,522,557,490],
    [631,739,721,699,742,727,650,694,671,574,642],
    [590,620,719,770,841,782,754,796,753,752,673]
  ];
  const tones=[
    ['#51837e','#9a9065','#d4ad6b'],['#29575a','#1d3d47','#8c8b63'],
    ['#1c4549','#102932','#2a5250'],['#122c32','#0b1c29','#071721']
  ];
  function mountain(n){
    // Tight bounds include the maximum 33 px per-plane displacement,
    // low-band motion, and the peaks of the engraved contour noise.
    const rng=random(603+n),top=min(...hills[n])-30;
    const bottom=H+Math.ceil(33*max(0,1.47-n))+11;
    const edge=new Path2D(),ridge=[];
    const canvas=layer(1900,bottom-top,c=>{
      c.translate(200,-top);
      const knots=hills[n],foothills=new Path2D();
      for(let i=-60;i<=440;i++){
        const p=i/40,k=Math.max(0,Math.min(9,Math.floor(p))),f=clip(p-k);
        const x=i*3.75,y=mix(knots[k],knots[k+1],f*f*(3-2*f))+
          sin(k+x*.049)*6+sin(x*.116+k)*2.5+sin(x*.01+2*n)*13+rng()*2;
        edge.lineTo(x,y);ridge.push({x,y});foothills.lineTo(x,y);
      }
      foothills.lineTo(1700,1030);foothills.lineTo(-200,1030);foothills.closePath();
      path(c,foothills,colour(c,0,445+n*69,-30,245,...tones[n]));
      c.save();c.clip(foothills);
      // Concentric engraved contours and ink drag in the shadow of each crest.
      for(let d=1;d<=20;d++){
        const p=new Path2D();
        for(let i=0;i<ridge.length;i+=3){
          const {x,y}=ridge[i];p.lineTo(x+d*2.5,y+5+d*5.8+d*d*.12+(4+d)*sin(.018*x-.09*d));
        }
        path(c,p,null,n===1?'#c8cc9b32':'#e3bd752a',.95);
      }
      for(let i=0;i<520;i++){
        const {x,y}=ridge[Math.floor(rng()*ridge.length)],len=10+rng()*82;
        const p=new Path2D();p.moveTo(x,y);p.lineTo(x-33-rng()*25,y+len);p.lineTo(x-3,y+17);p.closePath();
        path(c,p,i%3?'#1017290c':'#e6c2860d');
      }
      for(let i=0;i<5;i++){
        const {x,y}=ridge[60+Math.floor(rng()*400)];flakes(c,rng,x,y+3,155,50,250);
      }
      c.restore();path(c,edge,null,n%2?'#e4c078b5':'#efdb947d',1.25);
    });
    return typeof document==='undefined'?{canvas,top,ridge}:{canvas,top,edge};
  }
  // Long, hand-laid kasumi clouds built as merged foil strips.
  function sash(seed,base){
    const rng=random(seed);
    return layer(850,160,c=>{
      const g=colour(c,0,0,834,100,'#91633f','#f6ce78','#a87941','#edd586','#956935');
      const p=new Path2D();
      for(const [x,y,w,h] of base)p.roundRect(x,y,w,h,h*.5);
      path(c,p,g);c.save();c.clip(p);
      for(let i=0;i<2150;i++){
        c.fillStyle=i%3?'#563b192d':'#fff1ae68';
        c.fillRect(rng()*850,rng()*160,1+rng()*3,rng()*2);
      }
      for(let i=0;i<13;i++){
        c.fillStyle='#47351e3b';c.fillRect(i*72,0,.9,160);
      }
      c.restore();
      for(const [x,y,w] of base){c.fillStyle='#fbe1a1b3';c.fillRect(x+9,y,w-18,.84);}
      flakes(c,rng,531,73,266,75,345);
    });
  }
  // Dawn spreads along the silk underneath the pigment. The illumination
  // follows the disc, leaving the right-hand inscription in cool shadow.
  function dawn(){
    return layer(540,380,c=>{
      c.scale(1,.82);
      c.fillStyle=ramp(c.createRadialGradient(228,265,27,228,265,269),
        '#ffac4ba4','#f39a4d85','#d4735455','#82485927','#82595b00');
      c.fillRect(0,0,540,470);
      const rng=random(1089);
      for(let i=0;i<72;i++){
        const x=rng()*469,y=130+rng()*238;
        c.fillStyle=colour(c,x,y,21,0,'#ffc98500','#ffdd7c36','#ffac5300');
        c.fillRect(x,y,21,.35+rng()*.6);
      }
    });
  }
  // A planar wash and broken horizontal brush marks in the lower pass.
  // The left and right banks are masked by the nearer mountain plates.
  function river(){
    return layer(1152,192,c=>{
      const rng=random(870);
      c.fillStyle=colour(c,0,0,0,140,'#f8c874','#aa925d','#446666','#204454');
      c.fillRect(0,0,1152,192);
      c.fillStyle=colour(c,0,0,1152,0,'#20475a26','#ffe798bb','#20475a26','#284f43b7','#264f59');
      c.fillRect(0,0,1152,192);
      for(let i=0;i<1530;i++){
        const v=rng()**1.6,x=rng()*1152;
        c.fillStyle=i%3?'#11313f47':'#ffe98482';
        c.fillRect(x,v*191,1+rng()*(4+v*95),.4+v*1.6);
      }
      for(let i=0;i<470;i++){
        const v=rng()**1.5,x=266+v*68+(rng()-rng())*(83+142*v);
        c.fillStyle=i%2?'#fff5afbb':'#ffdd8285';
        c.fillRect(x,157*v,4+rng()*(15+60*v),.75+v*1.5);
      }
      c.globalCompositeOperation='destination-in';
      c.fillStyle=colour(c,0,0,1152,0,'#0000','#000','#000','#000','#0000');
      c.fillRect(0,0,1152,192);
    });
  }
  function ripples(c,left,top,t,light,voice,wind){
    c.save();c.translate(left,top);
    c.globalAlpha=light;
    c.drawImage(screen.river,0,0);
    // Short, staggered facets travel toward the viewer. Each one is
    // already dimmed by the time it reaches the edge of the reflection.
    c.fillStyle='#fff9db';
    for(let j=0;j<36;j++){
      const u=(j*.618+t*(.15+.025*cos(j)))%1;
      const d=(.69*sin(j*1.93)+.31*cos(j*1.126));
      const x=266+u*68+d*(73+95*u)+11*sin(2.3*t+j)+wind*8;
      c.globalAlpha=light*sin(u*PI)*(.35+.26*voice);
      c.fillRect(x,2+138*u*u,(9+u*52)*(1-.74*Math.abs(d)),.68+u*1.4);
    }
    c.restore();
  }
  function wing(c,height,slant,shadow){
    c.save();c.transform(1,0,slant,height,9,shadow?-4:0);
    c.imageSmoothingQuality='medium';c.drawImage(shadow?screen.farWing:screen.nearWing,-162,-214,218,242);c.restore();
  }
  function pinions(shadow){
    return layer(436,484,c=>{
      c.scale(2,2);c.translate(162,214);
      paintWing(c,shadow);
    });
  }
  function paintWing(c,shadow){
    const tone=shadow?'#cabfa1':'#faf0cf',tip=shadow?'#867b66':'#d9b977';
    const coat=colour(c,-50,-190,0,194,tip,tone,shadow?'#ad926d':'#e4ce97');
    // Flight feathers fan out from the wrist. The long secondaries hang
    // black behind the white leading edge of the red-crowned crane.
    for(let i=0;i<13;i++){
      const f=i/12;
      const x=-152+122*f+9*sin(f*PI), y=-21-180*f*f;
      const rootX=-36+58*f,rootY=-22-71*f;
      const p=new Path2D();
      p.moveTo(rootX+11,rootY);
      p.bezierCurveTo(rootX-8,rootY-24,x+30,y+4,x,y);
      p.bezierCurveTo(x+8,y+18,rootX-63,rootY+43,rootX-4,rootY+31);
      p.closePath();
      const dark=i<6;
      path(c,p,dark?(i%2?'#13212b':'#0c1822'):coat,dark?'#8c856b':'#b89455',.84);
      const shaft=new Path2D();shaft.moveTo(rootX-4,rootY+10);
      shaft.quadraticCurveTo(rootX-29,rootY-5,x+5,y+4);
      path(c,shaft,null,dark?'#d8caa750':'#88755277',.65);
    }
    path(c,'M-51 6 C-64 -23 -57 -55 -30 -82 Q-3 -110 -3 -148 C27 -123 39 -72 19 -19 Q12 11 -51 6Z',coat,'#e4c57c',1);
    for(let i=0;i<14;i++){
      const p=new Path2D(),x=7+i*.9,y=-1-i*6;
      p.moveTo(x,y);
      p.quadraticCurveTo(x-28,y-4,x-64+i*3,y-19-i*.7);
      path(c,p,null,shadow?'#83765282':'#be965e82',1.3);
    }
  }
  function crane(c,x,y,scale,angle,stroke){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(scale,scale);
    // Black legs trail behind the downy tail, with tucked toes.
    path(c,'M-22 5L-110 6L-187 2L-173 0 M-187 2l13 4 M-22 12L-119 13L-174 10L-161 8 M-174 10l13 4',null,'#0b1825',3.5);
    path(c,'M-22 5L-109 5L-186 1M-30 11L-174 9',null,'#ead395',.68);
    wing(c,.62+.36*stroke,.08+.105*stroke,true);
    const white=colour(c,-80,-27,3,49,'#fcf6d6','#fbefd0','#d2ac6f');
    path(c,'M-85 1 C-71 3 -53 -10 -22 -19 C2 -26 37 -18 56 -13 L56 7 C28 13 14 25 -11 22 C-33 21 -45 9 -85 13 L-73 8Z',white,'#dcca96',.78);
    path(c,'M23 -18 C60 -13 95 4 117 -18 Q126 -28 143 -16 L146 -7 Q139 -1 127 -3 C99 17 74 8 35 16 Q46 11 48 7 Q40 -7 23 -18Z',ink,'#d3b877',1.1);
    path(c,'M26 -19 C60 -17 92 0 116 -19 Q125 -28 139 -21 L142 -18 Q129 -20 119 -13 C85 4 60 -13 34 -9Z','#fff3d6');
    path(c,'M119 -21 Q127 -29 141 -21 L137 -17 Q130 -21 119 -18Z','#e23e25');
    path(c,'M139 -16L193 -12L141 -7Z','#ecc278');
    path(c,'M141 -12L193 -12L145 -9Z','#805633');
    oval(c,135,-13,2.4,2.4,'#f8de98');oval(c,135,-13,1.2,1.2,'#211b13');
    // Near wing keeps its sweep, but rolls around the shoulder.
    wing(c,-.54+.38*stroke,.025-.153*stroke,false);
    c.restore();
  }
  function bough(){
    return layer(785,416,c=>{
      const rng=random(123);
      function tuft(x,y,scale){
        c.save();c.translate(x,y);c.scale(scale,scale);
        const twigs=new Path2D(),tips=new Path2D();
        for(let i=0;i<90;i++){
          const a=-.23-rng()*2.72,r=14+18*rng(),ux=cos(a),uy=sin(a);
          twigs.moveTo(0,0);twigs.quadraticCurveTo(ux*19,uy*12,ux*r*1.45,uy*r*.89);
          tips.moveTo(ux*r*1.19,uy*r*.77);tips.lineTo(ux*r*1.49,uy*r*.96);
        }
        path(c,twigs,null,'#071c26',1.9);
        path(c,tips,null,rng()>.6?'#d7b070ac':'#5474649a',.85);
        c.restore();
      }
      path(c,'M-15 314 Q27 279 48 204 Q56 150 116 164 C177 181 191 105 233 92 Q281 89 325 117 Q353 136 393 108 Q371 148 322 138 C246 107 220 124 197 170 Q159 224 102 219 Q86 298 18 401 L-10 434Z','#091c24','#977346',1.8);
      for(let i=0;i<15;i++){
        const p=new Path2D();p.moveTo(0,310+i*6.2);p.bezierCurveTo(84,233,30+i*3.5,151+i*4,115,170+i*3);
        p.bezierCurveTo(196,185+i*3,194+i*4,51+i*2,303,111+i);
        path(c,p,null,i%2?'#604934':'#243438',1.5);
      }
      // The long limbs fork from the same bough. Give the lower stem
      // a continuous taper so the needle pads never float on their own.
      path(c,'M158 169 C205 91 221 88 278 127 C320 155 365 119 416 80 Q386 139 337 147 Q289 156 247 133 Q230 131 189 180Z','#091c24','#946940',1.45);
      path(c,'M205 129 C238 132 277 173 322 175 C371 178 414 156 476 154 C408 164 362 197 292 193 C235 188 222 159 186 157Z','#081d26','#946940',1.1);
      path(c,'M302 181 C349 194 373 165 418 163 M208 147 C246 167 251 184 310 184 M208 144 Q265 143 307 186',null,'#946940',.78);
      const branches=[
        [178,159,119,115,113,68,9],[243,117,315,67,359,58,9],[339,126,395,93,455,67,10],
        [253,168,291,214,375,188,9],[296,182,355,225,479,237,7],
        [60,207,58,139,14,125,8],[178,146,185,77,239,44,6],[82,256,114,258,172,286,8],
        [357,135,415,181,540,131,5],[112,178,79,103,47,102,4]
      ];
      for(const [ax,ay,mx,my,bx,by,r] of branches){
        const arm=new Path2D();arm.moveTo(ax,ay);arm.quadraticCurveTo(mx,my,bx,by);
        arm.quadraticCurveTo(mx+4,my+r*.7,ax,ay+r);arm.closePath();
        path(c,arm,'#0c1920','#886641',1);
        for(let j=0;j<22;j++){
          const dx=(rng()-.5)*144,dy=-32*rng()+.004*dx*dx;
          const stem=new Path2D();stem.moveTo(bx,by);stem.quadraticCurveTo(bx+.7*dx,by+8,bx+dx,by+dy);
          path(c,stem,null,'#091720',1.85);
          tuft(bx+dx,by+dy,.41+.46*rng());
        }
      }
    });
  }
  let screen;
  function warm(){
    if(screen)return;
    screen={sky:sky(),dawn:dawn(),river:river(),disc:disc(),grain:silk(),nearWing:pinions(false),farWing:pinions(true),hills:hills.map((_,i)=>mountain(i)),pine:bough(),
      upper:sash(22,[[20,23,274,7],[120,37,251,11],[259,41,208,24],[399,59,271,10],[463,62,134,16],[311,75,223,15],[129,85,211,24],[241,113,318,4],[570,103,222,5]]),
      lower:sash(34,[[304,34,404,5],[29,54,369,7],[109,58,237,14],[225,67,452,30],[442,94,331,12],[543,101,304,17],[55,113,406,4],[302,91,174,17]])};
  }
  let worker;
  function stop(){worker?.terminate();worker=null;}
  function dispose(){stop();screen=null;outlines.clear();}
  function prefetch(){
    if(screen||worker||!root.OffscreenCanvas||!root.Worker)return;
    try{
      const job=worker=new Worker('giltwood-art.js');
      job.onerror=()=>{if(worker===job)stop();};
      job.onmessage=({data})=>{
        if(job===worker&&!screen){
          const restore=pixels=>layer(pixels.width,pixels.height,c=>c.putImageData(pixels,0,0));
          // Restoring every bitmap in one turn can cost a whole display
          // frame. Publish the set atomically, yielding between large plates.
          const plates=data.screen,keys=Object.keys(plates).filter(k=>k!=='hills');
          let i=0;
          const resume=()=>{
            if(job!==worker)return;
            if(screen){stop();return;}
            const until=performance.now()+2.6;
            try{
              while(keys.length||i<plates.hills.length){
                if(keys.length){
                  const key=keys.pop();plates[key]=restore(plates[key]);
                }else{
                  const hill=plates.hills[i++];
                  hill.canvas=restore(hill.canvas);
                  hill.edge=new Path2D();
                  for(const p of hill.ridge)hill.edge.lineTo(p.x,p.y);
                  delete hill.ridge;
                }
                if(performance.now()>until){setTimeout(resume,0);return;}
              }
              screen=plates;
            }catch{ /* draw() can still reconstruct the original layers. */ }
            stop();
          };
          resume();
        }else if(job===worker)stop();
      };
      job.postMessage(1);
    }catch{stop();}
  }
  // Small folded slips of leaf peel from a bank, roll in the updraft,
  // narrow to an edge and settle again. Position and phase share no line
  // index, so a new lyric or a seek cannot scatter an existing spray.
  const chips=(()=>{
    const rng=random(455);
    return Array.from({length:78},(_,i)=>({
      at:rng(),phase:rng()*PI*2,span:rng(),z:rng()**2,fly:.014+rng()*.016,near:i%4===0
    }));
  })();
  function scatter(c,t,open,wind,high,voice,near){
    for(const p of chips){
      if(p.near!==near)continue;
      const u=(p.at+t*p.fly)%1;
      const arc=sin(PI*u),curl=t*.69+p.phase;
      const x=u*W+wind*19*arc,ray=sin(u*PI*2+.18*t);
      const y=(near?743:601)+ray*(near?57:28)+(p.span-.5)*124+18*cos(curl)
        -open*arc*(near?183:115)-high*(8+22*p.z);
      const roll=cos(curl*1.91+.85*ray);
      const w=(near?3.25:1.5)*(1+1.5*p.z)*(.81+open*.45),h=w*(.18+.62*Math.abs(roll));
      const dx=w*(.55*sin(curl)+.17*high),dy=.31*w*cos(curl*1.3);
      c.globalAlpha=arc*(.18+.54*open+.14*voice)*(.47+.45*p.z);
      c.fillStyle=roll<0?'#e2a049':'#ffeb9c';
      c.beginPath();c.moveTo(x-w*.5,y);c.lineTo(x+w*.5,y+dy);
      c.lineTo(x+dx+w*.31,y+h+dy);c.lineTo(x+dx-w*.52,y+h);c.fill();
      if(near){
        c.fillStyle=roll<0?'#ebc674':'#fff8d9';
        c.beginPath();c.moveTo(x-w*.5,y);c.lineTo(x+w*.5,y+dy);
        c.lineTo(x+dx-w*.52,y+h);c.fill();
      }
    }
    c.globalAlpha=1;
  }
  const formation=[[654,135,.171],[762,113,.195],[818,174,.236],[903,105,.156],[961,206,.187],[1097,145,.258]];
  const spread=v=>{const k=clip(v);return k*k*(3-2*k);};
  function draw(c,w,h,f){
    warm();
    const s=screen;
    const t=f.reduced?0:(f.t||0),section=clip(f.lift??(clip(f.crest)*1.12+clip(f.lead)*.14+clip(f.encore)*.22));
    const open=f.reduced ? .55 : mix(section,spread(section),.46),voice=f.reduced?0:clip(f.voice);
    const pass=spread((open-.08)/.81),peak=spread((open-.38)/.59);
    const low=f.reduced?0:f.low||0,high=f.reduced?0:f.high||0,mid=f.reduced?0:f.mid||0;
    const pointer=f.reduced?null:f.interaction;
    const px=(pointer?.x-.5||0)*(pointer?.strength||0);
    const py=(pointer?.y-.5||0)*(pointer?.strength||0);
    const ratio=h/w*W/H;
    const fit=min(1,1/ratio);
    const song=f.reduced ? .5 : clip(f.progress);
    const wind=cos(t*.14)+high*.87+px*1.6;
    const slide=42*pass+43*low+px*65;
    c.save();c.scale(w/W,h/H);
    c.drawImage(s.sky,0,0);
    const x=347+52*open+9*sin(t*.08)+px*12-81*clip((ratio-.87)/.36),y=(f.overhead?521-49*open:471-164*open)-(f.reduced ? 0 : clip(f.wake)*19)+py*12;
    const size=(362+104*open)*fit;
    c.globalAlpha=.13+.83*pass;
    c.drawImage(s.dawn,x-620*ratio*fit,y-477,1469*ratio*fit,1035);
    c.globalAlpha=1;
    c.drawImage(s.disc,x-size*ratio/2,y-size/2,size*ratio,size);
    c.drawImage(s.upper,-362-154*pass+wind*25,227+mid*25-pass*79);
    c.save();c.translate(W,0);c.scale(-1,1);
    c.drawImage(s.upper,-517+122*peak-wind*25,40+9*wind-33*pass);
    c.restore();
    for(let i=0;i<4;i++){
      const {canvas,top,edge}=s.hills[i];
      const dx=sin(t*.076+i*2.1)*13+(i%2?-1:1)*slide*(.45+i*.25);
      const dy=(i-1.47)*pass*33+7*low;
      c.drawImage(canvas,dx-200,top+dy);
      if(i!==3){
        // One glint follows the inking direction of the lyric. Its edges
        // pass entirely outside the sheet before the next line begins.
        const u=(W+1180)*song-555-148*(i-1)+51*mid;
        const light=colour(c,u-350,0,700,60,'#ffc46500','#ffe8a1','#ffe08700');
        c.save();c.translate(dx,dy);
        c.globalAlpha=.27+open*.56+voice*.12;
        path(c,edge,null,light,1.4+2*open);
        c.restore();
      }
      if(i===0)c.drawImage(s.lower,-456-pass*163+wind*27,404+mid*18+pass*66);
      if(i===1){
        if(pass>0){
          ripples(c,x-265,700-74*pass+6*low,t,pass,voice,wind);
        }
        c.save();c.translate(W,0);c.scale(-1,1);
        c.drawImage(s.lower,-499+pass*274+wind*42,532+17*low-77*pass);c.restore();
        scatter(c,t,open,wind,high,voice,false);
      }
      if(i===2)c.drawImage(s.upper,230-343*pass-54*mid,641+wind*9+74*pass);
    }
    c.drawImage(s.pine,-58-open*158+px*51,541+open*57+py*22);
    c.save();c.translate(W+80,0);c.scale(-.84,.84);c.drawImage(s.pine,-104-108*open+wind*9,864);c.restore();
    const phase=t*1.26+sin(t*.54)*.27+mid*.33;
    // A low formation rises over the sun. The trailing birds catch the
    // light later than their leaders, with room below for two long lines.
    if(open>.02){
      c.save();
      for(let i=0;i<formation.length;i++){
        const arrival=spread((open-.035-i*.083)/.52);
        if(!arrival)continue;
        const [fx,fy,depth]=formation[i];
        const bx=fx+41*sin(.148*t+i*.28)+19*mid-(1-arrival)*(65+10*i);
        const by=fy+17*cos(t*.28+i*.67)+(1-arrival)*28;
        c.globalAlpha=arrival*(.42+depth*2);
        c.save();c.translate(bx,by);c.scale(ratio*fit,fit);
        crane(c,0,0,depth,-.195+.123*sin(.42*t+i),sin(phase+2.33*i));c.restore();
      }
      c.restore();
    }
    c.save();
    c.translate(x-69+open*57+14*mid+13*sin(.32*t),y-45+19*open+11*sin(.38*t)+12*mid);
    c.scale(ratio*fit,fit);
    crane(c,0,0,.74+open*.32,-.24-.1*open+.048*sin(t*.43)+.13*py,sin(phase));
    c.restore();
    c.save();
    c.translate(x+104+14*open+wind*15,y+42+46*open+14*cos(t*.42)+21*mid);
    c.scale(ratio*fit,fit);
    crane(c,0,0,.35+.16*open,-.14+.1*sin(t*.23),sin(phase+2));c.restore();
    scatter(c,t,open,wind,high,voice,true);
    c.restore();
    c.save();
    s.weave??=c.createPattern(s.grain,'repeat');
    c.fillStyle=s.weave;c.fillRect(0,0,w,h);c.restore();
  }
  if(typeof document==='undefined'){
    root.onmessage=()=>{
      warm();
      const plates=[];
      function move(obj,key){
        const layer=obj[key];
        const plate=layer.getContext('2d').getImageData(0,0,layer.width,layer.height);
        obj[key]=plate;plates.push(plate.data.buffer);
      }
      for(const key of Object.keys(screen))if(key!=='hills')move(screen,key);
      for(const hill of screen.hills)move(hill,'canvas');
      root.postMessage({screen},plates);
    };
  }else root.GiltwoodArt={draw,warm,prefetch,prepared:()=>!!screen,dispose};
})(globalThis);


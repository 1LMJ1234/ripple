/* 花火渡口. Project spherical sprays onto a lakeside sky. Each spark falls
   along a closed-form drag trajectory, so a seek needs no simulation replay. */
(() => {
  'use strict';
  const {PI,cos,sin,exp,min,max,pow}=Math,TAU=PI*2;
  const river=.699, sat=x=>min(1,max(0,x)), lerp=(a,b,k)=>a+(b-a)*k;
  const ease=x=>{x=sat(x);return x*x*(3-2*x);};
  const rng=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
  let cache,worker;
  function sheet(w,h){
    const a=document.createElement('canvas');
    a.width=Math.ceil(w);a.height=Math.ceil(h);
    return a;
  }
  function wash(c,x,y,w,h,color){
    c.save();c.translate(x,y);c.scale(w,h);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
  }
  function slope(c,y,end,...stops){
    const g=c.createLinearGradient(0,y,0,end);
    stops.forEach((color,i)=>g.addColorStop(i/(stops.length-1),color));
    return g;
  }
  function line(c,x,y,u,v,color,s){
    c.strokeStyle=color;c.lineWidth=s;
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
  }
  function bank(c,w,h){
    const rand=rng(714),water=river*h;
    c.fillStyle=slope(c,0,water,'#060c1c','#101f38','#233e62','#516b88','#e9aa8b');
    c.fillRect(0,0,w,water+2);
    wash(c,w*.29,h*.446,w*.36,h*.26,'#04153499');
    for(let i=0;i<680;i++){
      const x=rand()*w,y=rand()*water,size=.33+rand()**6*1.5;
      c.globalAlpha=(.14+rand()*.72)*(1-y/water);
      c.fillStyle=i%4?'#cceaff':'#fff1db';c.fillRect(x,y,size,size);
    }
    c.globalAlpha=1;
    for(let i=0;i<76;i++){
      const x=rand(),y=.27+.19*sin(x*6.4+1)+.24*rand();
      wash(c,x*w,y*h,w*(.08+rand()*.18),h*(.007+rand()*.04),i%3?'#99b7ef0f':'#778cbe17');
    }
    const mx=.264*w,my=.227*h,m=h*.021;
    wash(c,mx,my,m*6,m*6,'#f3f1dc26');wash(c,mx,my,m*1.7,m*1.7,'#fffce082');
    c.beginPath();c.arc(mx,my,m,.39,4.68);
    c.bezierCurveTo(mx-m*.49,my+.14*m,mx+.32*m,my+.51*m,mx+m*cos(.39),my+m*sin(.39));
    c.fillStyle='#ffffeb';c.fill();
    // Mist gathers in the gap between the two slopes.
    for(let n=0;n<4;n++){
      const peak=(x)=>.59+.028*n+.011*sin(x*29-n*1.4)
        -(.94-.13*n)*(.164*Math.pow(Math.abs(x-.48)*2,2)+.032*cos(x*12+n));
      const values=new Float32Array(1025);values[0]=peak(0);values[1024]=peak(1);
      function split(l,r,a){
        if(r-l<=1)return;
        const i=(l+r)>>1;
        values[i]=(values[l]+values[r])*.5+peak(i/1024)-(peak(l/1024)+peak(r/1024))*.5+(rand()-.5)*a;
        split(l,i,a*.64);split(i,r,a*.64);
      }
      split(0,1024,.053);
      c.beginPath();c.moveTo(0,water+3);
      for(let i=0;i<1025;i++)c.lineTo(w*i/1024,values[i]*h);
      c.lineTo(w,water+3);c.closePath();
      c.fillStyle=slope(c,.48*h,water,['#415881','#27385a','#1a2948','#0c182f'][n],
        ['#b78684','#755f72','#36405e','#1d263a'][n]);c.fill();
      if(n>=2){
        for(let i=0;i<440;i++){
          const j=rand()*1023|0,x=j/1024*w,y=lerp(water,values[j]*h,rand()*.84);
          c.fillStyle=rand()<.8?'#ffaa64a3':'#ffdbacbf';
          c.fillRect(x,y,.5+rand()*1.8,.45+rand()*.9);
        }
      }
    }
    function tier(x,b,s){
      const r=.38*s;
      c.fillStyle='#101627';c.fillRect(x-s*.84,b-r,s*1.68,r+1);
      const light=rand()>.18;
      for(let j=-6;j<=6;j++){
        c.fillStyle=light&&rand()>.18?(rand()>.7?'#ffe4a9':'#ff994f'):'#593838';
        c.fillRect(x+j*s*.12,b-r*.86,s*.078,r*.6);
      }
      c.fillStyle='#070f22';c.beginPath();c.moveTo(x-s,b-r*1.34);
      c.quadraticCurveTo(x-s*.54,b-r*1.17,x-s*.24,b-r*2);
      c.lineTo(x+s*.24,b-r*2);c.quadraticCurveTo(x+s*.54,b-r*1.17,x+s,b-r*1.34);
      c.quadraticCurveTo(x+s*.93,b-r,x,b-r*.97);
      c.quadraticCurveTo(x-s*.93,b-r,x-s,b-r*1.34);c.fill();
      line(c,x-s*.85,b-r*1.06,x+s*.85,b-r*1.06,'#e79349be',max(.6,s*.024));
      if(light)wash(c,x,b-r*.64,s*1.4,r*1.9,'#ff723531');
    }
    for(let i=0;i<2;i++){
      for(let x=0;x<1;){
        const s=h*(.008+rand()*.021),hill=Math.pow(2*Math.abs(x-.48),2);
        const y=water-(i?.03:.096)*h*hill*(.45+rand()*.55);
        c.fillStyle='#08132a';c.fillRect(w*x-s*.85,y-1,1.7*s,water-y+3);
        const levels=1+(rand()*3|0);
        for(let k=0;k<levels;k++)tier(w*x,y-k*s*.52,s*(1-.05*k));
        x+=s*(1.17+.53*rand())/w;
      }
    }
    function pagoda(x,y,s){
      const top=y-s*3.52;
      c.fillStyle='#0a1423';
      c.fillRect(x-s*.4,y-s*3.21,s*.8,water-y+s*3.23);
      line(c,x,top,x,top-s*.96,'#0c101b',s*.047);
      for(let i=0;i<6;i++){
        const a=s*(.113-.013*i);
        line(c,x-a,top-s*(.07+.097*i),x+a,top-s*(.07+.097*i),'#0d1523',s*.042);
      }
      line(c,x-s*.62,top+s*.42,x,top+s*.03,'#0a1423',s*.14);
      line(c,x+s*.62,top+s*.42,x,top+s*.03,'#0a1423',s*.14);
      for(let i=0;i<5;i++)tier(x,y-s*i*.746,s*(1-.085*i));
      wash(c,x,y-s,2.25*s,2.4*s,'#ffa05b29');
    }
    pagoda(.163*w,.646*h,.038*h);pagoda(.915*w,.636*h,.026*h);
    // A low stone causeway leads the eye across the bay.
    c.fillStyle='#050c1b';c.fillRect(0,water-4,w,7);
    for(let i=0;i<160;i++){
      const x=rand()*w,size=(1+rand())*h*.0011;
      c.fillStyle=i%7?'#ffbc6e':'#d6e9fc';c.fillRect(x,water-6,size*1.65,size);
      if(i%3===0)wash(c,x,water-5,h*.012,h*.011,'#ff843e8f');
    }
    wash(c,.16*w,water,.23*w,.11*h,'#ff804035');
    wash(c,.85*w,water,.18*w,.1*h,'#ed903d24');
  }
  function prepare(w,h,ratio){
    const width=Math.round(w*ratio),height=Math.round(h*ratio);
    if(cache?.w===width&&cache.h===height)return cache;
    const sky=sheet(width,height*river+2);
    // Keep the painted waterfront intact while resizing the window.
    const land=cache?.land||sheet(width,height*river+2);
    if(!cache)bank(land.getContext('2d'),width,height);
    const r=rng(449),waves=[];
    for(let i=0;i<470;i++){
      const z=r();
      waves.push({y:river+z*(1-river),x:r(),l:(.001+r()*.027)*(.34+z),p:r()*TAU});
    }
    const seeds=[];
    for(let i=0;i<148;i++){
      const theta=i*2.399963,z=r()*2-1,scale=(.72+r()*.42)*Math.sqrt(1-z*z);
      seeds.push({x:cos(theta)*scale,y:sin(theta)*scale,life:.7+.3*r(),p:r()*TAU});
    }
    cache={w:width,h:height,land,sky,waves,seeds,dx:new Float32Array(148),dy:new Float32Array(148)};
    return cache;
  }
  // Drag slows the initial shell, gravity turns the tips down and the
  // wind shears the tail. Rasterise each trail from dim smoke to a hot tip.
  function fire(c,w,h,f,seeds,x,y,size,age,power,tint,tip,variant,count,willow){
    if(power<.002||age>1.01)return;
    const hand=f.interaction;
    const breeze=hand?hand.strength*(hand.x-x)*.52:0;
    const drift=.067*sin(f.t*.82+variant)+.145*f.mid+breeze;
    const radius=size*min(h,w*.75),cx=x*w,cy=y*h;
    if(age<0){
      const q=sat(1+age*5),base=river*h;
      if(!q)return;
      const u=base-(base-cy)*q*(1.75-.75*q),v=cx+(1-q)*radius*.42;
      c.globalAlpha=power*q;
      const color=c.createLinearGradient(v,u,v,base);
      color.addColorStop(0,tip);color.addColorStop(.21,tint+'69');color.addColorStop(1,tint+'00');
      line(c,v,u,cx+radius*.42,base,color,max(1,h*.0015));
      wash(c,v,u,9,12,tint);c.globalAlpha=1;return;
    }
    const k=age,decay=sat((1-k)*(3.05+1.55*willow)),span=1-exp(-3.65*k);
    const opacity=decay*power*ease(k*12);
    // Carry the rocket's white center through the handoff to the shell.
    if(k<.115){
      c.globalAlpha=power*(1-ease(k/.115));
      wash(c,cx,cy,9+60*k,12+45*k,tint);
    }
    const fog=radius*(.14+.97*span);
    c.globalAlpha=opacity;
    wash(c,cx+drift*radius*k,cy+k*k*.32*radius,fog*1.43,fog*1.37,tint+'42');
    wash(c,cx,cy,fog*.49,fog*.45,tip+'2b');
    const air=.082*f.high,angle=variant*.854;
    c.save();c.translate(cx,cy);
    const swirl=.084*f.mid+angle;
    const ca=cos(swirl),sa=sin(swirl);
    // Cache the rotated directions once per burst. Each segment is batched.
    const dirX=cache.dx,dirY=cache.dy;
    for(let i=0;i<count;i++){
      const p=seeds[i];
      // The gold shell has a wider crown. Its uppermost sparks decelerate
      // before leaving a curtain of falling embers on the lower arcs.
      dirX[i]=(p.x*ca-p.y*sa)*(1+air+.15*willow);
      dirY[i]=((p.y*ca+p.x*sa)*(1-.27*willow)-.148*willow)*(1+f.low*.13);
    }
    const n=6,step=min(k,.33+.29*k+willow*.216)/n;
    const start=k-n*step;
    const reach=t=>1-exp(-3.65*t);
    const fall=t=>t*t*(.66+.67*willow);
    const shore=.661*h-cy;
    function stroke(color){
      if(radius*(fall(k)+1.1)<shore-.144*h)return color;
      // The last falling filaments are swallowed by the haze over the
      // mountains, so no line can end abruptly at the edge of the lake.
      const g=c.createLinearGradient(0,shore-.144*h,0,shore);
      g.addColorStop(0,color);g.addColorStop(1,color+'00');
      return g;
    }
    const flame=stroke(tint),white=stroke(tip);
    c.lineCap='round';
    const s=max(.61,min(1.8,h/790));
    for(let j=0;j<n;j++){
      const a=start+j*step,b=a+step,m=(a+b)*.5;
      const u=reach(a)*radius,v=reach(b)*radius;
      const bend=(2*reach(m)-(reach(a)+reach(b))*.5)*radius;
      const z0=radius*fall(a),z1=radius*fall(b),zm=radius*(2*fall(m)-.5*(fall(a)+fall(b)));
      const x0=radius*a*drift,x1=radius*b*drift,xm=radius*m*drift;
      c.beginPath();
      for(let i=0;i<count;i++){
        const dx=dirX[i],dy=dirY[i];
        c.moveTo(dx*u+x0,dy*u+z0);
        c.quadraticCurveTo(dx*bend+xm,dy*bend+zm,dx*v+x1,dy*v+z1);
      }
      c.globalAlpha=opacity*(.052+(.65+.23*willow)*(j/n)**2);
      c.strokeStyle=j===5?white:flame;c.lineWidth=s*(.49+(j/n)*.99);c.stroke();
      c.globalAlpha=opacity*(.02+(.071+.07*willow)*(j/n)**2);
      c.strokeStyle=flame;c.lineWidth=s*(1.37+j*.58);c.stroke();
    }
    // Stroke gradients are batched above. Use a scalar on the sparks so
    // that drawing hundreds of tiny rectangles keeps the solid fill path.
    c.fillStyle=tip;
    for(let i=0;i<count;i++){
      const p=seeds[i],fade=opacity*sat((p.life+.061*willow-k)*5);
      if(fade<.003)continue;
      const u=dirX[i]*span*radius+drift*k*radius,v=(dirY[i]*span+fall(k))*radius;
      const d=s*(1.25+.37*willow+.74*cos(k*13+p.p));
      if(v<shore){
        c.globalAlpha=fade*sat((shore-v)/(.144*h));
        c.fillRect(u-d*.59,v-d*.59,d*1.18,d*1.18);
        if(i%6===0)wash(c,u,v,5*s,5*s,tint+'99');
      }
      const b=k*(.67-.23*willow);
      for(let j=0;j<3;j++){
        const t=b+(j+.27*sin(i*3.6+j))*(k-b)/3;
        // Separate smaller fragments retain wind and lose speed as they cool.
        const dust=(k-t)*willow;
        const reachAt=reach(t),y=(dirY[i]*reachAt+fall(t)+dust*dust*(.36+.27*cos(i+j)))*radius;
        if(y>=shore)continue;
        c.globalAlpha=fade*(.23+.19*j)*sat((shore-y)/(.144*h));
        c.fillRect((dirX[i]*reachAt+t*drift+dust*.084*sin(3*p.p+j))*radius,y,d*.72,d*.72);
      }
    }
    c.restore();c.globalAlpha=1;
  }

  // The shore barges send up narrow tracer fans. Their arcs begin at the
  // waterline and fall back into it. Sampling this same canvas for the lake
  // keeps the falling points and their reflections together through a seek.
  function fountains(c,w,h,f,amount){
    if(amount<.002)return;
    const {t,mid,low}=f;
    const scale=min(w*.68,h),base=river*h-4;
    c.save();c.lineCap='round';
    for(let i=0;i<4;i++){
      const x=w*(.564+i*.123),stage=t/3.63-i*.112+2.36;
      const seed=Math.floor(stage),phase=stage-seed;
      if(phase>.83)continue;
      c.globalAlpha=amount*.68*ease(phase*12)*ease((.73-phase)*4);
      wash(c,x,base,scale*.099,scale*.132,'#ff76409b');
      c.strokeStyle=i%2?'#ffbb76':'#ffe1a0';
      c.fillStyle='#fff1d5';
      for(let j=-4;j<=4;j++){
        const r=sin(i*15+seed*6.2+j*53.6),u=(phase-.012*(4-j)-.03*r)*1.51;
        if(u<=0||u>=1)continue;
        const dx=scale*(j*.031+mid*.016+.006*r);
        const dy=scale*(.102+.012*r+low*.009-.01*Math.abs(j))*(.7+.3*amount);
        const v=max(0,u-.35),x1=x+dx*u,y1=base-dy*4*u*(1-u);
        const alpha=amount*ease(u*9)*ease((1-u)*3);
        c.lineWidth=max(.62,h*.001);
        c.globalAlpha=.69*alpha;
        c.beginPath();c.moveTo(x+dx*v,base-dy*4*v*(1-v));
        c.quadraticCurveTo(x+.5*dx*(v+u),base-2*dy*(v+u-2*v*u),x1,y1);c.stroke();
        c.globalAlpha=alpha;
        c.fillRect(x1,y1,1.6*c.lineWidth,1.6*c.lineWidth);
      }
    }
    c.restore();
  }

  function boat(c,x,y,size){
    c.save();c.translate(x,y);c.scale(size,size);
    c.fillStyle='#040b16';c.beginPath();c.moveTo(-1,-.22);c.quadraticCurveTo(-.36,-.08,1,-.2);
    c.quadraticCurveTo(.86,-.04,.7,0);c.lineTo(-.73,.01);c.closePath();c.fill();
    line(c,-.74,-.132,.86,-.17,'#875239',.009);
    for(const n of [-.54,.35])line(c,n,-.13,n,-.49,'#130f18',.023);
    const canvas=slope(c,-.66,-.39,'#786153','#221e25','#090d19');
    c.fillStyle=canvas;c.beginPath();c.moveTo(-.68,-.38);
    c.bezierCurveTo(-.61,-.68,-.52,-.57,-.17,-.596);
    c.bezierCurveTo(.29,-.62,.4,-.65,.5,-.4);c.closePath();c.fill();
    line(c,-.64,-.426,.46,-.446,'#8d7254',.008);
    c.fillStyle='#060d18';c.fillRect(-.6,-.42,.25,.27);
    line(c,-.82,-.17,-.84,-.69,'#100e15',.021);
    line(c,-.89,-.67,-.64,-.67,'#0b1020',.014);
    const lx=-.7,ly=-.55;
    line(c,lx,-.68,lx,ly,'#100e15',.008);
    wash(c,lx,ly,.6,.62,'#ff6e292e');wash(c,lx,ly,.215,.22,'#ff7234b0');
    c.fillStyle='#ff9839';c.beginPath();c.ellipse(lx,ly,.049,.081,0,0,TAU);c.fill();
    wash(c,lx,ly,.048,.08,'#fffbd7');
    c.fillStyle='#080f1b';c.fillRect(.019,-.42,.026,.259);
    c.fillRect(-.082,-.37,.19,.011);
    line(c,-.29,-.55,-.33,-.427,'#87735c',.007);
    line(c,.16,-.56,.23,-.428,'#87735c',.007);
    line(c,.66,-.27,1.04,.108,'#090d18',.019);
    c.restore();
  }

  // Paper lights drift out of the lee of the pagoda in small groups.
  function riverLights(c,w,h,t,chorus,voice,high){
    c.save();
    for(let i=0;i<18;i++){
      const group=Math.floor(i/3),p=i*4.71;
      const flow=(.683*group+.024*(i%3)+.008*t+.019*sin(p*7.13))%1;
      const far=sat(.48+.39*sin(group*4.6)+.067*(i%3)+.04*sin(.31*t+p));
      const alpha=ease(flow*7)*ease((1-flow)*5)*(.27+.65*ease((chorus+.38*cos(i*2.4))/.89));
      if(alpha<.004)continue;
      const x=w*(.122+.546*flow);
      const y=h*(.728+.102*far+.0016*sin(p+t*.71));
      const s=max(.88,h*(.0016+.0019*far)),warm=.83+.09*sin(p+t)+voice*.08;
      c.globalAlpha=alpha*warm;
      wash(c,x,y-s*.35,s*4.6,s*4.2,'#ff642e99');
      c.fillStyle='#ff783b';c.fillRect(x-s,y-s*1.56,s*2,s*1.44);
      c.fillStyle='#ffebae';c.fillRect(x-s*.66,y-s*1.44,s*1.25,s);
      c.fillStyle='#371627';c.fillRect(x-s*1.16,y-s*.12,s*2.32,.53*s);
      for(let j=0;j<7;j++){
        const flicker=sin(i*23+j*11+t*1.87+high*.68);
        c.globalAlpha=alpha*(.6-.067*j)*(.82+.18*flicker);
        c.fillStyle=j%3?'#ff9c47':'#ffeb9c';
        c.fillRect(x+s*(-.96+flicker*.78),y+s*(.86+.74*j),s*(2.12+.7*flicker),s*.38);
      }
    }
    c.restore();
  }

  function draw(c,w,h,frame){
    const ratio=min(2,Math.sqrt(1850000/(w*h)),Math.abs(c.getTransform().a)||1);
    const art=prepare(w,h,ratio),sky=art.sky.getContext('2d');
    const f=frame.reduced?{t:1.94,crest:.42,mid:0,high:0,low:0,progress:.45}:frame;
    const {t,low,mid,high,progress=0,crest=0,lead=0,wake=0,encore=0,interaction}=f;
    const chorus=sat(f.lift??(crest+.2*lead+.26*wake)),hand=interaction?.strength||0;
    const rise=ease((chorus-.05)/.53),highPoint=ease((chorus-.28)/.57);
    sky.setTransform(1,0,0,1,0,0);sky.drawImage(art.land,0,0,art.sky.width,art.sky.height);
    sky.setTransform(art.w/w,0,0,art.h/h,0,0);
    sky.globalCompositeOperation='lighter';
    // Stagger the launches. The secondary, very distant shells only open
    // with the arrangement, leaving the near left sky clear for the lyric.
    const cycle=t/4.76;
    function shell(pos,x,y,r,a,tint,tip,i,n,willow=0){
      const phase=cycle+pos;
      const age=(phase-Math.floor(phase))*1.2-.2;
      const seed=Math.floor(phase);
      const ux=x+.029*sin(1.92*seed+i)+.011*mid;
      const uy=y+.035*cos(1.452*seed+i)-low*.014;
      fire(sky,w,h,f,art.seeds,ux,uy,r,age,a,tint,tip,i+seed,n,willow);
    }
    if(chorus>.002){
      sky.globalAlpha=chorus;
      wash(sky,.748*w,.365*h,w*.365,h*.464,'#d650511f');
      wash(sky,.726*w,.61*h,w*.289,h*.144,'#ff793442');
      sky.globalAlpha=1;
    }
    fountains(sky,w,h,f,highPoint);
    shell(.83,.621,.234,.129+.113*chorus,rise*.84,'#67b4ed','#daf4ff',3,92,.76*highPoint);
    shell(.567,.868,.381,.087+.069*chorus,.32+.48*rise,'#ff533b','#ffbe90',1,56);
    shell(.20,.64,.423,.078+.044*chorus,.125+.51*rise,'#dd526d','#ffcab0',2,48);
    shell(.026,.858,.185,.109+.039*chorus,.81*highPoint,'#7cbcf6','#cffbf8',5,67);
    if(encore>0) shell(.71,.552,.294,.094,.78*encore,'#ee86bf','#fff4df',4,61);
    shell(.374,.762,.301,.139+.166*chorus,.885+.115*rise,'#ff872f','#ffe298',0,134,highPoint);
    sky.globalCompositeOperation='source-over';
    // Frame the waterline above a two-row dock. Move the sky, shoreline and
    // their reflection together. The extra foreground is water, not a crop
    // of the boat or a vertically squeezed moon.
    const lift=min(.107,max(0,(frame.inset||0)-.04))*h;
    const water=h*river,bottom=h+lift;
    c.save();c.translate(0,-lift);
    c.drawImage(art.sky,0,0,w,art.sky.height*h/art.h);
    c.fillStyle=slope(c,water,bottom,'#122139','#162843','#060f1e');c.fillRect(0,water,w,bottom-water);
    // Rippling slices of the live sky. Depth changes both the width of the
    // reflected shell and the compression of its vertical rise.
    const bands=112,depth=art.h*.61;
    let y=0;
    for(let i=0;i<bands;i++){
      const z=(i+1)/bands,d=z*(.39+.61*z);
      const a=sin(6.3*i+sin(i*5)+t*1.35),b=sin(2.7*i+t*1.81),p=sin(9.32*i+t*.8);
      const sway=.004+d*.026;
      const twist=d+.019*(a+p)*(.28+z)+sway*low;
      const sy=min(art.sky.height-1,max(0,river*art.h-depth*twist));
      c.globalAlpha=(.49+(.14+.19*highPoint)*z)*(.74+.22*b);
      c.drawImage(art.sky,0,sy,art.w,min(art.sky.height-sy,1+z*3),
        w*(-.04+sway*(.59*a+.41*b)),water+y*(bottom-water),w*1.08,(d-y)*(bottom-water)+.4);
      y=d;
    }
    c.globalAlpha=1;
    // Distant shop windows draw loose vertical ribbons on the water.
    for(let i=0;i<art.waves.length;i++){
      const a=art.waves[i],z=(a.y-river)/(1-river);
      const centre=i%4===0?.92:i%4===1?.09:i%4===2?.163:.82;
      const offset=.056*(a.x-.5)*(1+z)+.006*sin(t*1.35+a.p+low*.8);
      c.globalAlpha=(1-z)**4*(.48+.28*sin(a.p+t*.86));
      c.fillStyle=i%2?'#ff974c':'#ffdf9f';
      c.fillRect(w*(centre+offset),h*(river+.156*z),w*a.l*.39,max(1,.0012*h));
    }
    c.globalAlpha=1;
    for(const a of art.waves){
      const gleam=.5+.5*sin(t*1.3+a.p);
      const near=ease((.23-Math.abs(a.x-.741))/.155);
      c.fillStyle=near?'#fff1c1':'#99d8ff';
      c.globalAlpha=(.036+.039*chorus+.161*near*highPoint*gleam)*gleam;
      c.fillRect(w*(a.x+.006*gleam),h*(a.y+.001*low),w*a.l,.5+a.l*26);
    }
    c.globalAlpha=1;
    riverLights(c,w,h,t,chorus,sat(f.voice||0),high);
    const x=w*(.777+.029*sin(t*.15)+.01*mid+.033*hand),size=h*.115;
    const yBoat=h*(.819-min(.064,(frame.inset||0)-lift/h)+.002*cos(t*1.31)+low*.008);
    for(let i=0;i<27;i++){
      const z=i/27,wave=sin(i*1.7+t*2.4);
      const extent=(z>.32?.56:.86)+.098*wave;
      c.globalAlpha=(1-z)*.88;c.fillStyle='#050b16';
      c.fillRect(x-size*extent,yBoat+size*.36*z,size*(2*extent+.08*wave),size*.014);
    }
    for(let i=0;i<26;i++){
      const z=i/26,drift=sin(1.45*t+i*5+4*high);
      c.fillStyle=i%3?'#ffac4f':'#fff1aa';
      c.globalAlpha=(1-z)*(.6+.32*drift);
      c.fillRect(x+size*(-.79+.12*drift),yBoat+z*size,size*(.15+.093*drift),.9+.27*drift);
    }
    c.globalAlpha=1;
    wash(c,x,yBoat,size*1.4,size*.11,'#050919db');
    boat(c,x,yBoat,size);
    // Floating paper lanterns climb slowly on the breeze above the town.
    for(let i=0;i<41;i++){
      const seed=sin(i*637.26),u=(.51+.49*seed+t*(.016+.01*cos(i*527.24)))%1;
      const flow=sin(i*263.1),hot=sat(chorus*2+flow+.05);
      const x0=(i%3?.732+.29*flow:.17+.235*flow)+.038*sin(t*.39+i)+.022*mid;
      const clear=sat((Math.abs(x0-.355)-.204)*12);
      const y0=.683-u*(.059+.121*hot+.093*chorus)*(.54+.46*clear)+.011*high*seed;
      const dx=interaction?x0-interaction.x:0,dy=interaction?y0-interaction.y:0;
      const gust=hand*Math.exp(-11*(dx*dx+dy*dy));
      const X=w*(x0+gust*(dx-dy)*.52),Y=h*(y0+gust*(dy+dx)*.53);
      const scale=h*(.0015+.0022*hot+.0005*sin(progress*TAU+i)+.00046*(f.voice||0)*hot);
      c.globalAlpha=sat(u*14)*sat((1-u)*5)*(.37+.57*hot);
      wash(c,X,Y,scale*4.4,scale*4.4,'#ff73385b');
      c.fillStyle='#ff9a52';c.fillRect(X-scale*.45,Y-scale*.5,scale*.9,scale*1.17);
      c.fillStyle='#fff2af';c.fillRect(X-scale*.32,Y,scale*.65,scale*.56);
    }
    c.restore();
  }
  if(typeof document==='undefined'){
    self.onmessage=({data:[w,h]})=>{
      const sheet=new OffscreenCanvas(w,Math.ceil(h*river+2));
      const brush=sheet.getContext('2d',{willReadFrequently:true});
      bank(brush,w,h);
      const pixels=brush.getImageData(0,0,w,sheet.height);
      self.postMessage(pixels,[pixels.data.buffer]);
    };
    return;
  }
  function stop(){worker?.terminate();worker=null;}
  function prefetch(w,h,ratio=1){
    if(cache||worker||!window.OffscreenCanvas||!window.Worker||!w||!h)return;
    const k=min(2,ratio,Math.sqrt(1850000/(w*h)));
    try{
      const job=worker=new Worker('hanabi-art.js');
      job.onerror=()=>{if(job===worker)stop();};
      job.onmessage=({data})=>{
        if(job===worker&&!cache){
          const land=sheet(data.width,data.height);
          land.getContext('2d').putImageData(data,0,0);
          cache={land};
        }
        if(job===worker)stop();
      };
      job.postMessage([Math.round(w*k),Math.round(h*k)]);
    }catch{stop();}
  }
  window.HanabiArt={draw,prefetch,prepared:()=>!!cache,
    warm(w,h,ratio=1){if(w>0&&h>0)prepare(w,h,min(2,ratio,Math.sqrt(1850000/(w*h))));},
    dispose(){stop();cache=null;}};
})();

/* Projected scenery for the fifteen camera-led type stages. The main cue
   stays in the DOM so that timing, shaping and text selection remain shared
   with the reader. The field is sampled from media time; it has no timer. */
(function(root) {
  'use strict';
  const {sin,cos,PI,min,max,abs,sqrt,pow}=Math;
  const tau=PI*2;
  const clamp=(a,b=0,c=1)=>max(b,min(c,a));
  const cycle=x=>x-Math.floor(x);
  const random=i=>cycle(sin(i*47.125+5.84)*27335.6);
  const themes={
    spotlight:[212,38],duet:[191,14],wave:[199,174],scatter:[249,26],
    stairs:[208,36],dial:[25,39],kinetic:[217,167],orbit:[222,36],
    ribbon:[328,32],horizon:[194,37],dusk:[338,25],poem:[31,46],
    cinema:[207,29],panorama:[184,25],constellation:[237,189]
  };
  const supports=id=>Object.hasOwn(themes,id);
  const fields=Object.keys(themes);
  // Return the same particle on both sides of a seek. Time wraps only when
  // its envelope is dark. Seeking never queues a burst of expired points.
  function mote(i,t,depth=1) {
    const z=.16+.84*random(i+17);
    const life=9+random(i+4)*13;
    const phase=cycle(random(i+11)+t/life);
    return {x:random(i)+sin(phase*tau+i)*.028*z*depth,
      y:cycle(random(i+61)+.23)-phase*.19*z*depth+.1,
      z,alpha:sin(phase*PI)**2,life};
  }
  function raster(width,height,quality,pixelRatio=1){
    const level=clamp(Math.floor(quality||0),0,2);
    const k=min(pixelRatio,[1,1.18,1.5][level],sqrt([650000,1300000,2500000][level]/max(width*height,1)));
    return [max(1,Math.round(width*k)),max(1,Math.round(height*k))];
  }
  function painter(ctx,v){
    const {w,h,x,y,light,primary,secondary,power,depth,particles,time:t}=v;
    const shade=(hue,l,opacity=1,sat=56)=>'hsl('+hue+' '+sat+'% '+l+'% / '+clamp(opacity)+')';
    const lit=(opacity,hue=secondary,l=light?34:88)=>shade(hue,l,opacity*power);
    const wash=(opacity,hue=primary)=>shade(hue,light?29:9,opacity);
    const gradient=(x,y,X,Y,stops)=>{
      const g=ctx.createLinearGradient(x,y,X,Y);
      for(const [at,color] of stops)g.addColorStop(at,color);
      return g;
    };
    function halo(u,r,rx,ry,color,angle=0){
      if(rx<.01||ry<.01)return;
      ctx.save();ctx.translate(u,r);ctx.rotate(angle);ctx.scale(rx,ry);
      const g=ctx.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,color);g.addColorStop(1,'transparent');
      ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    function stroke(color,width=1){
      ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
    }
    function path(points){
      ctx.beginPath();ctx.moveTo(...points[0]);
      for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
    }
    function shape(points,color){
      path(points);ctx.closePath();ctx.fillStyle=color;ctx.fill();
    }
    function ellipse(u,r,rx,ry,angle,color,line=0){
      ctx.beginPath();ctx.ellipse(u,r,rx,ry,angle,0,tau);
      if(line)stroke(color,line);
      else {ctx.fillStyle=color;ctx.fill()}
    }
    function point(a,b,r,color,glare=0){
      if(glare){
        ctx.save();
        ctx.globalAlpha*=light?.16:.6;
        const radius=r*glare*(light?.68:1);
        halo(a,b,radius,radius,color);
        ctx.restore();
      }
      ellipse(a,b,r,r,0,color);
    }
    function dust(hue=secondary,n=63,opening=1){
      const count=Math.floor(min(200,n*particles));
      for(let i=0;i<count;i++){
        const p=mote(i,t,depth);
        const u=w*p.x+(p.z-.5)*v.moveX;
        const r=h*p.y+(p.z-.5)*v.moveY;
        const attenuation=clamp((abs(u-x)/w+abs(r-y)/h)*1.9,.09,1);
        const a=p.alpha*(.24+.44*p.z)*attenuation;
        if(a<.03)continue;
        const size=(.48+1.86*p.z**4)*opening;
        point(u,r,size,lit(a,hue),p.z>.88&&i%5===0?5:0);
      }
    }
    return {...v,c:ctx,lit,wash,shade,gradient,halo,stroke,path,shape,ellipse,dust,point};
  }
  function theatre(p) {
    const {c,w,h,x,y,primary,secondary,time:t,halo,lit,wash,shape,gradient,light,energy,rise,dust}=p;
    const lamp=x+w*(.18+.042*sin(t*.19)),floor=.785*h;
    const width=w*(.24+.045*rise);
    const beam=lit(.19+.06*energy,secondary,light?52:83);
    const edge=gradient(lamp,0,x,floor,[[0,beam],[.72,lit(.02)],[1,lit(.075)]]);
    for(let i=0;i<12;i++){
      const k=width*(.32+.06*i);
      c.globalAlpha=.135-i*.006;
      shape([[lamp-10,-6],[lamp+10,-6],[x+k,floor],[x-k,floor]],edge);
    }
    c.globalAlpha=1;
    halo(lamp,.035*h,.17*w,.22*h,lit(.45));
    halo(x,floor,.315*w,.052*h,lit(.19+.16*energy));
    c.fillStyle=gradient(x,floor,x,h,[[0,wash(.0)],[1,wash(.56)]]);
    c.fillRect(0,floor,w,h-floor);
    for(let i=0;i<4;i++){
      halo(x+sin(i*7+t*.11)*.29*w,y+cos(i*31+t*.18)*h*.35,w*.38,h*.105,
        lit(.055,primary),-.24+i*.07);
    }
    dust(secondary,75);
  }
  function curtain(p) {
    const {c,w,h,x,primary,secondary,time:t,gradient,lit,shade,light,halo,dust,rise,energy}=p;
    // Blended silk folds share a vanishing point and move together at the hem.
    const opening=.45+.093*rise;
    halo(x,.76*h,w*.54,h*.65,shade(secondary,light?64:47,.35));
    for(const side of [-1,1]){
      const end=side===1?w:0;
      const span=abs(x-end);
      c.save();c.translate(end,0);c.scale(-side,1);
      for(let i=17;i>=0;i--){
        const u=i/18;
        const drift=.024*sin(t*.42+u*5)+.012*energy;
        const a=span*u*(1-opening*.73);
        const b=span*u*(1-opening+drift);
        const r=span*(.028+.011*sin(i*4)**2);
        const g=gradient(0,0,r*1.4,0,[
          [0,shade(primary,light?63:12,light?.32:.46,light?23:44)],
          [.34,lit(light?.23:.17,secondary,light?81:56)],
          [.81,shade(primary,light?73:23,.27,light?27:51)],
          [1,shade(primary,light?82:17,.09,30)]
        ]);
        c.save();c.transform(1,0,(b-a)/h,1,a,0);
        c.fillStyle=g;c.fillRect(0,0,1.4*r,h);c.restore();
      }
      c.restore();
    }
    halo(x,.81*h,w*.58,h*.17,lit(.21,secondary,light?73:77));
    dust(secondary,38);
  }
  function ribbon(p){
    const {c,w,h,primary,secondary,time:t,lit,shade,gradient,light,dust,energy,depth,rise}=p;
    // Sample two edges of a twisting band. Strands share the same surface,
    // including its back-facing, cooler side.
    for(let k=0;k<3;k++){
      const height=k===1?.16:.83;
      const phase=t*.21+k*1.21;
      const strip=(s,f)=>{
        const dist=.106+.026*rise+.015*energy;
        const a=(s*.76+.1)*tau+phase;
        const tilt=sin(a*.75+k);
        const x=w*(s+.026*f*cos(a)*depth);
        const y=h*(height+sin(a)*.109+sin(a*1.71)*.018+(f-.5)*tilt*dist+(k===2?.078:0));
        return [x,y];
      };
      const samples=Array.from({length:69},(_,i)=>i/60-.065);
      const paint=gradient(0,0,w,h*.12,[[0,lit(.13,secondary)],[.25,lit(.4,primary)],[.54,shade(primary,light?64:18,.19)],[.84,lit(.27,secondary)],[1,lit(.09)]]);
      for(let j=0;j<=12;j++){
        const f=j/12;
        p.path(samples.map(s=>strip(s,f)));
        p.stroke(paint,j===0||j===12?1.8:.64);
      }
      c.beginPath();
      for(const s of samples)c.lineTo(...strip(s,0));
      for(let i=samples.length-1;i>=0;i--)c.lineTo(...strip(samples[i],1));
      c.closePath();c.fillStyle=paint;c.globalAlpha=.46;c.fill();c.globalAlpha=1;
    }
    dust(secondary,42);
  }
  function tides(p){
    const {c,w,h,x,primary,secondary,time:t,gradient,lit,shade,dust,rise,energy,light,moveX}=p;
    // A band of a trochoidal wave has horizontal as well as vertical motion.
    const wave=(u,k)=>{
      const a=u*7.5+t*.61-k*.021;
      return [u*w-w*.024*cos(a)+moveX*.28,h*(.72+k*.0038+(.054+.019*rise)*sin(a)+(.028+.01*energy)*sin(u*11-t*.45+k*.037))];
    };
    const steps=Array.from({length:88},(_,i)=>i/72-.09);
    for(let k=0;k<=66;k++){
      p.path(steps.map(u=>wave(u,k)));
      if(k%11===0){
        c.lineTo(w*1.1,h);c.lineTo(-w*.1,h);c.closePath();
        c.fillStyle=gradient(x,h*.66,x,h,[[0,shade(secondary,light?78:47,.1)],[1,shade(primary,light?55:8,.34)]]);
        c.fill();p.path(steps.map(u=>wave(u,k)));
      }
      p.stroke(lit((k%11?.17:.34)*(.63+.37*cos(k*.27)),k%22<11?secondary:primary),k%11?.65:1.3);
    }
    dust(secondary,59);
  }
  function distance(p){
    const {id,c,w,h,time:t,light,primary,secondary,lit,shade,gradient,halo,dust,depth,energy,rise,moveX}=p;
    const duet=id==='duet',far=id==='horizon';
    const horizon=far?.78:duet?.74:.68;
    const sunX=w*(far?.74:.245)+moveX*.23;
    const sunY=(horizon-(far?.062:.104))*h;
    const radius=h*(far?.021:.049);
    if(!duet){
      halo(sunX,sunY,w*.43,h*.39,shade(secondary,light?72:57,.36));
      halo(sunX,sunY,.18*w,.12*h,lit(.23,secondary,light?70:74));
      p.ellipse(sunX,sunY,radius,radius,0,lit(.83,secondary,light?66:87));
      for(let i=0;i<26;i++){
        const u=w*cycle(random(i+64)+t*(.0008+.00035*(i%8)));
        const y=h*(horizon-.35*random(i+13));
        halo(u,y,w*.086,h*(.002+i%3*.0016),lit(.09,secondary));
      }
    }else{
      for(let side=0;side<2;side++){
        halo(w*(side?.93:.07),h*.48,w*.42,h*.45,
          shade(side?secondary:primary,light?64:43,.38+.11*sin(t*.5+side*PI)));
      }
    }
    const layers=far?4:6;
    for(let i=0;i<layers;i++){
      const z=i/(layers-1);
      const drift=moveX*z/w+(far||duet?.0008:t*.0039)*(.2+z*z)*depth;
      const points=Array.from({length:221},(_,j)=>{
        const u=j/220,s=drift+u;
        const wave=sin(s*9+i*14.27)*.44+sin(s*17+i*19.3)*.24+sin(s*38+i*1.8)*.105+
          sin(s*72+i)*.046+sin(s*164+i*8)*.025+sin(s*345+i*1.57)*.012;
        const bank=(duet?.42:.15)*pow(2*abs(u-.5),2.6);
        return [u*w,(horizon-(far?.043:.095)*wave-bank+z*.22+.01*rise)*h];
      });
      const a=shade(primary,light?70-z*36:26-17*z,.48+.31*z,32);
      const b=duet?shade(secondary,light?60-z*26:32-20*z,.72,46):shade(primary,light?58:10,.69,23);
      p.shape([...points,[w,h],[0,h]],gradient(0,h*horizon,duet?w:0,h,[[0,a],[1,b]]));
      if(i<4){
        p.path(points);p.stroke(lit(.22-.035*i,secondary),.9);
        halo(sunX,h*(horizon+.036*i),w*.5,h*.048,lit(.11+.025*energy,secondary));
      }
    }
    if(!duet){
      const floor=h*(horizon+.065);
      c.fillStyle=gradient(0,floor,0,h,[[0,shade(primary,light?72:26,.84,26)],[1,shade(primary,light?63:9,.92,48)]]);
      c.fillRect(0,floor,w,h-floor);
      for(let i=0;i<138;i++){
        const u=random(i+16),a=sin(i*6.27+t*.82)*.5+.5;
        const xc=sunX+(random(i+28)-.5)*w*(.054+.12*u);
        c.fillStyle=lit(.34*a*(1-u),secondary,light?95:77);
        c.fillRect(xc,floor+(h-floor)*u,w*(.001+.021*random(i+37)),.6+u*1.2);
      }
    }
    dust(secondary,duet?91:24,.7);
  }
  function terrace(p){
    const {w,h,x,y,c,primary,secondary,lit,wash,gradient,time:t,depth,energy,dust,moveX,rise}=p;
    const count=16,vanish=x+w*.12;
    for(let i=0;i<count;i++){
      const d=cycle(i/count+.008*t);
      const z=1/(1+5*d);
      const r=h*(.68+.38*z);
      const span=w*(.12+.96*z);
      const center=vanish-w*(.52-z)*.62+moveX*z*depth;
      const glow=pow(.5+.5*sin(i*.68+t*.81),4);
      const left=center-span/2,right=center+span/2;
      const tilt=-.21*h*z,drop=h*(.008+.058*z);
      const a=[left,r],b=[right,r+tilt],d1=[right+w*.115*z,r+tilt+h*.037*z],d2=[left+w*.115*z,r+h*.037*z];
      c.save();c.globalAlpha=clamp(13*min(d,1-d))*(.44+.46*z);
      p.shape([a,b,d1,d2],gradient(left,r,right,r+tilt,[[0,lit(.16,primary)],[.46,lit(.42+.22*rise,secondary)],[1,lit(.05,primary)]]));
      p.shape([d2,d1,[d1[0],d1[1]+drop],[d2[0],d2[1]+drop]],wash(.8));
      p.path([a,b,d1,d2]);p.stroke(lit(.17+glow*(.57+energy*.12)),1+z);
      c.restore();
    }
    p.halo(vanish,y+h*.11,w*.45,h*.25,lit(.13));
    dust(secondary,44);
  }
  function instrument(p){
    const {c,id,x,y,w,h,time:t,primary,secondary,lit,gradient,ellipse,halo,light,dust,rise,energy,depth,moveX}=p;
    const dial=id==='dial',radius=min(.41*w,(dial?.432:.408)*h);
    const sweep=dial?.052*t:.12*t;
    c.save();c.translate(x+moveX*.28,y);
    const rings=dial?6:4;
    for(let i=0;i<rings;i++){
      const r=radius*(dial?1-i*.034:.93+i*.13);
      const tilt=dial?1:.59+.19*sin(i*1.8+t*.097);
      const a=dial?0:.59*i-.88+.1*sin(t*.085);
      const g=gradient(-r,0,r,0,[[0,lit(.64,secondary)],[.33,lit(.1,primary)],[.56,lit(.08,secondary)],[.89,lit(.58,secondary)],[1,lit(.09,primary)]]);
      ellipse(0,0,r,r*tilt,a,g,i%3===0?1.9:.79);
      if(!dial){
        const u=sweep*(i%2?-1:1)+i*2.1;
        const z=sin(u)*depth;
        const X=r*(cos(u)*cos(a)-sin(u)*sin(a)*tilt),Y=r*(cos(u)*sin(a)+sin(u)*cos(a)*tilt);
        const size=max(2.1,r*(.012+.009*i)*(1+.28*z+.16*rise));
        const sphere=c.createRadialGradient(X-size*.41,Y-size*.51,0,X,Y,size);
        sphere.addColorStop(0,lit(1,secondary,light?97:96));sphere.addColorStop(.59,lit(.91,i%2?secondary:primary,light?64:41));
        sphere.addColorStop(.96,p.wash(.85));sphere.addColorStop(1,lit(.77));
        halo(X,Y,size*5,size*5,lit(.18+.08*energy));ellipse(X,Y,size,size,0,sphere);
      }
    }
    if(dial){
      for(let i=0;i<144;i++){
        const a=i*tau/144-sweep;
        const k=i%12===0?.925:i%3===0?.96:.978;
        p.path([[radius*k*sin(a),-radius*k*cos(a)],[radius*sin(a),-radius*cos(a)]]);
        p.stroke(lit(i%12===0?.83:.29),i%12===0?2.1:.87);
      }
      for(let i=0;i<12;i++){
        const a=i*tau/12-sweep;
        p.point(radius*.893*sin(a),-radius*.893*cos(a),2,lit(.5));
      }
      const a=t*.067+PI*.342;
      halo(radius*cos(a),radius*sin(a),radius*.28,radius*.27,lit(.34+.11*energy));
      p.point(radius*cos(a),radius*sin(a),max(2.3,radius*.011),lit(.93),6);
    }
    c.restore();
    dust(secondary,55);
  }
  function stars(p){
    const {c,w,h,x,y,id,lit,time:t,primary,secondary,depth,halo,point,particles,moveX,moveY,rise}=p;
    const constellation=id==='constellation';
    const n=Math.floor(116*particles);
    for(let k=0;k<5;k++){
      const X=x+w*.54*cos(k*.62+t*.015+1.11);
      const Y=y+h*.38*sin(k*1.6+t*.012+2.2);
      halo(X,Y,w*.37,h*.128,lit(.11,k%2?secondary:primary),-.29);
    }
    c.save();
    const focus=min(w,h);
    const count=constellation?6:3;
    for(let i=0;i<count;i++){
      const z=i/(count-1),a=(z-.5)*.29+.07*sin(t*.038+i);
      const R=focus*(.386+.168*z+.05*rise);
      p.ellipse(x,y,R*1.47,R*.87,a,lit(.15-.067*z,i%2?secondary:primary),.76);
    }
    for(let i=0;i<n;i++){
      const q=mote(i,t,depth),z=q.z;
      const a=random(i+97)*tau+t*(.009+.024*z)*depth;
      const r=focus*(.36+.39*random(i+37));
      const u=(constellation?x+r*1.4*cos(a):q.x*w)+moveX*z;
      const v=(constellation?y+r*.83*sin(a):q.y*h)+moveY*z;
      const a1=(.24+.54*q.alpha)*min(1,abs(u-x)/w+abs(v-y)/h+.29);
      point(u,v,.71+1.65*z**4,lit(a1,secondary),z>.86?5:0);
    }
    if(constellation){
      for(let k=0;k<3;k++){
        const orbit=[];
        for(let i=0;i<8;i++){
          const a=t*.0158+tau*k/3+i*.098+1.6;
          const r=focus*(.385+.065*random(i+12*k)+.016*sin(i+t*.16));
          const u=x+r*1.49*cos(a),v=y+r*.81*sin(a);
          orbit.push([u,v]);
          point(u,v,1.8+random(i+3)*1.38,lit(.77),6);
        }
        p.path(orbit);p.stroke(lit(.33),.82);
      }
    }
    c.restore();
  }
  function print(p) {
    const {c,id,x,y,w,h,primary,secondary,lit,wash,halo,gradient,dust,time:t,depth,moveX,light}=p;
    if(id==='poem'){
      // A still printed margin. Leaves move in the pool of light, not the text.
      const dx=min(w*.12,116);
      for(const i of [0,4]){
        p.path([[dx+i,h*.18],[dx+i,h*.83]]);
        p.stroke(lit(.31,secondary),i?.65:1.35);
      }
      halo(w*.78,.27*h,w*.45,h*.52,lit(.13,secondary));
      for(let i=0;i<14;i++){
        const a=PI*.55+sin(i)*.64+.021*sin(i+t*.31);
        const u=w*(.88+cos(i*14.5)*.1),v=h*(.16+.11*sin(i*23));
        halo(u,v,w*.024,w*.092,wash(light?.084:.19),a);
      }
      for(let i=0;i<78;i++){
        const u=w*random(i+33),v=h*random(i);
        p.path([[u,v],[u+random(i+7)*18,v+1.1]]);p.stroke(lit(.091),.75);
      }
      dust(secondary,33,.74);return;
    }
    const film=id==='cinema';
    const count=film?11:7;
    c.save();c.translate(x+moveX*.38,y);c.rotate(film?-.44:.35);
    for(let i=-count;i<=count;i++){
      const k=cycle((i+count)/(2*count+1)+t*(film?.0028:.0095)*depth);
      const u=(k-.5)*w*1.7;
      const span=w*(film?.052:.091);
      const strength=.26*pow(abs(2*k-1),.85)+.023;
      const g=gradient(u,0,u+span,0,[[0,lit(strength,film?secondary:primary)],[.04,lit(strength*.79)],[.86,lit(.01)],[1,wash(.08)]]);
      c.fillStyle=g;c.fillRect(u,-h*1.32,span,2.64*h);
    }
    c.restore();
    halo(w*.77,.22*h,w*.45,.305*h,lit(.19,film?secondary:primary),-.48);
    if(film){
      c.fillStyle=wash(.27);
      for(let i=0;i<18;i++){
        const v=cycle(i/18+t*.009)*h;
        c.fillRect(.028*w,v,w*.009,h*.025);
        c.fillRect(.963*w,v,w*.009,h*.025);
      }
    }else{
      for(let k=0;k<3;k++){
        const dx=w*(.093+.015*k),dy=h*(.234+.048*k);
        const r=min(w,h)*.062;
        p.path([[dx,dy+r],[dx,dy],[dx+r,dy]]);
        p.stroke(lit(.36-.095*k),1);
        p.path([[w-dx,h-dy-r],[w-dx,h-dy],[w-dx-r,h-dy]]);
        p.stroke(lit(.36-.095*k),1);
      }
    }
    dust(secondary,film?67:36);
  }
  const renderers={
    spotlight:theatre,dusk:curtain,ribbon,wave:tides,horizon:distance,duet:distance,panorama:distance,
    stairs:terrace,orbit:instrument,dial:instrument,constellation:stars,scatter:stars,
    cinema:print,kinetic:print,poem:print
  };
  function create(){
    let layer=null,current=null,retired=null,last='',key='',frames=0;
    function drop(){
      if(!retired)return;
      const {canvas,motion}=retired;
      retired=null;motion.cancel();canvas.remove();canvas.width=canvas.height=1;
    }
    function release(){
      drop();
      if(!current)return;
      current.remove();current.width=current.height=1;
      current=layer=null;last=key='';
    }
    function make(host,id,quiet){
      const canvas=document.createElement('canvas');
      canvas.setAttribute('aria-hidden','true');
      canvas.id='typeStageField';
      if(current){
        drop();current.removeAttribute('id');
        if(!quiet&&current.animate){
          const motion=current.animate([{opacity:1},{opacity:0}],{duration:390,easing:'cubic-bezier(.25,.45,.26,1)',fill:'forwards'});
          retired={canvas:current,motion};
          motion.onfinish=()=>{if(retired?.motion===motion)drop()};
        }else{
          current.remove();current.width=current.height=1;
        }
      }
      host.prepend(canvas);current=canvas;layer=canvas.getContext('2d');last=id;key='';
    }
    function render(host,id,o){
      if(!supports(id)||!host||o.off||o.level<=0||o.lightGain<=0){release();return}
      if(last!==id||current?.parentNode!==host)make(host,id,o.reduced);
      if(o.reduced)drop();
      const w=host.clientWidth,h=host.clientHeight;
      if(!w||!h)return;
      const [width,height]=raster(w,h,o.quality,root.devicePixelRatio||1);
      const still=o.reduced||!o.motion;
      const rate=[24,36,60][o.quality]||30;
      const t=still?0:Math.round(o.time*rate)/rate*o.motion;
      const energy=still?0:clamp(o.energy||0),rise=still?0:clamp(o.rise||0);
      const {x,y}=o.center;
      const next=[id,w,h,x,y,width,height,o.theme,o.hue,o.mood,o.level,o.glow,o.lightGain,o.particles,
        t,energy.toFixed(2),rise.toFixed(2),o.depth,o.camera,o.travel.toFixed(2),o.behind].join('/');
      if(next===key)return;
      if(current.width!==width||current.height!==height){current.width=width;current.height=height}
      key=next;frames++;
      const c=layer;
      const primary=themes[id][0]+o.hue*.13;
      const secondary=themes[id][1]+o.hue*.12;
      const light=o.theme==='light';
      const power=clamp(o.level*(.73+.34*o.glow)*o.lightGain,0,1.6);
      const depth=clamp(o.depth,0,1.45);
      const movement=still?0:depth*o.camera;
      const moveX=movement*w*(.02*sin(.23*t)+.011*sin(o.travel*.77));
      const moveY=movement*h*(.024*cos(.19*t)+.007*cos(o.travel*.61));
      const particles=still?0:clamp(o.particles,0,1.8)*[.42,.78,1][o.quality];
      const p=painter(c,{id,x,y,w,h,energy,rise,time:t,depth,moveX,moveY,
        power,particles,light,primary,secondary});
      c.save();
      c.setTransform(width/w,0,0,height/h,0,0);c.clearRect(0,0,w,h);
      const tint=clamp(power*(o.behind?.41:.68));
      c.fillStyle=p.gradient(0,0,w,h,[[0,p.shade(primary,light?87:12,tint,41)],
        [.59,p.shade(primary,light?93:8,tint*.89,34)],[1,p.shade(secondary,light?83:17,tint*.88,43)]]);
      c.fillRect(0,0,w,h);
      if(o.mood){
        p.halo(w*.31,.16*h,w*.68,h*.66,p.lit(.19,o.mood[0],light?74:63));
        p.halo(w*.78,.68*h,w*.59,h*.48,p.lit(.16,o.mood[1],light?72:55));
      }
      renderers[id](p);
      p.halo(x,y,min(w*.52,1.12*h),h*.49,p.shade(primary,light?97:5,o.behind?.17:.36,29));
      c.restore();
      // A separately chosen scene and its controls remain visible through the field.
      current.style.opacity=String(clamp(o.lightGain)*(o.behind?.34:1));
    }
    const inspect=()=>({id:last,frames,retiring:!!retired,bytes:[current,retired?.canvas].reduce((n,c)=>n+(c?c.width*c.height*4:0),0)});
    return {render,release,inspect};
  }
  const api={fields,supports,raster,mote,create};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.TypeStageField={...api,...create()};
})(typeof window==='object'?window:globalThis);

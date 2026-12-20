/* A flock seen across a high lake. The same individual birds form both the
   streaming flock and the outline which emerges in a sustained passage. */
(() => {
  'use strict';
  const {sin,cos,pow,PI}=Math, TAU=2*PI;
  const mix=(a,b,f)=>a+(b-a)*f;
  const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
  function sequence(seed) {
    return () => (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  }
  function gradient(g,stops){
    for(const [at,colour] of stops)g.addColorStop(at,colour);
    return g;
  }
  function haze(c,x,y,w,h,tint){
    c.save(); c.translate(x,y); c.scale(w,h);
    c.fillStyle=gradient(c.createRadialGradient(0,0,0,0,0,1),[[0,tint],[1,'transparent']]);
    c.fillRect(-1,-1,2,2); c.restore();
  }
  const lake=.844, moon=.805;
  let backdrop,flock,worker;
  const inWorker=typeof document==='undefined';
  const sheet=(w,h)=>{
    if(inWorker)return new OffscreenCanvas(w,h);
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;return canvas;
  };
  function paintLake(w,h){
    const canvas=sheet(w,h);
    const c=canvas.getContext('2d',{alpha:false,willReadFrequently:inWorker}),rand=sequence(938),r=()=>rand()-.5;
    c.fillStyle=gradient(c.createLinearGradient(0,0,0,h),[
      [0,'#060f23'],[.23,'#12264b'],[.43,'#303c69'],[.64,'#635379'],
      [.81,'#d08378'],[lake,'#a86665'],[.864,'#4f475d'],[1,'#101d33']]);
    c.fillRect(0,0,w,h);
    haze(c,.64*w,.24*h,.51*w,.37*h,'#5e77bf92');
    haze(c,.32*w,.29*h,.47*w,.31*h,'#6667957c');
    const cloud=sequence(702);
    for(let i=0;i<42;i++){
      const x=cloud(),y=.35-.22*x+.055*sin(6.4*x)+.12*(cloud()-.5);
      haze(c,w*x,h*y,w*(.04+.15*cloud()),h*(.024+.092*cloud()),i%3?'#96adec1e':'#e8cae02d');
    }
    haze(c,.82*w,.754*h,.4*w,.29*h,'#ffbf7ed4');
    // Long strands of light catching the undersides of cirrus.
    for(let i=0;i<74;i++){
      const x=rand()*w,y=(.48+rand()*.293)*h,s=(.046+.18*rand())*w;
      for(let k=0;k<5;k++) haze(c,x+r()*s,y+r()*.019*h,s*(.2+rand()),h*(.003+.012*rand()),i%3?'#ffb9931c':'#311e441a');
    }
    for(let i=0;i<620;i++){
      const x=w*rand(),y=h*rand()*.557;
      c.fillStyle=i%5?'#c7e0ff':'#ffe6ba';c.globalAlpha=.06+.52*rand();
      c.fillRect(x,y,.45+rand()*.97,.45+rand()*.97);
    }
    c.globalAlpha=1;
    const ridge=(knots,tint,rough)=>{
      const values=new Float32Array(w+1);
      const divide=(l,r,y1,y2,amp)=>{
        if(r-l<2){values[l]=y1;values[r]=y2;return;}
        const m=(l+r)>>1,ym=(y1+y2)*.5+(rand()-.5)*amp;
        divide(l,m,y1,ym,amp*.635);divide(m,r,ym,y2,amp*.635);
      };
      for(let i=1;i<knots.length;i++){
        const [x,y]=knots[i-1],[u,v]=knots[i];
        divide(Math.round(x*w),Math.round(u*w),y*h,v*h,rough*h);
      }
      c.fillStyle=tint;c.beginPath();c.moveTo(0,lake*h);
      for(let i=0;i<=w;i++)c.lineTo(i,values[i]);
      c.lineTo(w,h*lake);c.fill();
    };
    ridge([[0,.43],[.27,.55],[.45,.47],[.57,.604],[.644,.526],[.75,.673],[.79,.657],[.825,.696],[.918,.56],[1,.57]],'#483e60',.091);
    haze(c,.823*w,.745*h,.305*w,.195*h,'#f8a18ac0');
    ridge([[0,.41],[.17,.538],[.35,.55],[.48,.633],[.55,.59],[.64,.65],[.727,.696],[.78,.745],[.859,.706],[.998,.576],[1,.58]],'#302e4e',.066);
    haze(c,.74*w,.793*h,.38*w,h*.12,'#d5928595');
    ridge([[0,.509],[.226,.59],[.333,.54],[.45,.666],[.57,.71],[.72,.78],[.8,.804],[.85,.782],[1,.64]],'#171e38',.044);
    haze(c,.735*w,.814*h,w*.37,h*.066,'#e1a5897c');
    ridge([[0,.59],[.25,.731],[.36,.685],[.45,.74],[.55,.765],[.74,.829],[.835,.836],[1,.745]],'#0b1529',.036);
    const y0=Math.floor(h*lake);
    // Reflect the actual skyline with small lateral refractions.
    // Read the mirror source just once. Sampling the destination canvas
    // for each row forces a copy-on-write barrier on accelerated canvases.
    const mirror=sheet(w,h-y0);
    mirror.getContext('2d',{alpha:false,willReadFrequently:inWorker}).drawImage(canvas,0,2*y0-h,w,h-y0,0,0,w,h-y0);
    c.globalAlpha=.62;
    for(let y=y0;y<h;y++){
      const dy=y-y0,pad=2+dy*.18;
      c.drawImage(mirror,pad+r()*pad*1.96,h-y-1,Math.max(1,w-2*pad),1,0,y,w,1);
    }
    c.globalAlpha=1;
    mirror.width=mirror.height=1;
    haze(c,moon*w,.86*h,.22*w,.15*h,'#efab814e');
    for(let i=0;i<3900;i++){
      const v=rand(),x=w*(i%3?rand():moon+r()*(.06+v*.25)),s=rand()*(.003+.027*v)*w;
      const glint= Math.abs(x/w-moon)<(.007+.049*v)*rand();
      c.fillStyle=glint?'#ffd5a4':i%2?'#c6c4de':'#070f20';
      c.globalAlpha=glint?(.15+.48*rand())*(1-v):rand()*.115;
      c.fillRect(x,h*(lake+v*(1-lake)),s,rand()*(.5+v));
    }
    c.globalAlpha=1;
    for(let i=0;i<190;i++){
      const x=.33+rand()*.65;
      const y=.838-Math.abs(x-.803)*.04-rand()*.007;
      const size=.23+rand()*1.2;
      c.fillStyle='#ffd8a7';c.globalAlpha=.16+rand()*.65;
      c.fillRect(w*x,h*y,size,size);
      if(i%7===0)haze(c,w*x,h*y,size*6,size*5,'#ffab6d99');
    }
    c.globalAlpha=1;
    const shade=gradient(c.createLinearGradient(w*.1,0,w*.84,0),[[0,'#05112bf4'],[.5,'#05112baf'],[1,'#05112b00']]);
    c.fillStyle=shade;
    c.globalAlpha=.4;c.fillRect(0,0,w,h);
    c.globalAlpha=1;haze(c,w*.31,h*.64,.52*w,.34*h,'#061126a8');
    return canvas;
  }
  function seedFlock(){
    const rand=sequence(83907),jitter=()=>rand()+rand()+rand()-1.5;
    const layers=Array.from({length:6},()=>[]);
    for(let i=0;i<4000;i++){
      const u=rand(),v=rand()*2-1,phase=rand()*TAU;
      const strays=i>3480,spread=strays?1.9:.16;
      let x=.273+.63*u,y=.296-.099*u+.022*sin(PI*u);
      // Tail stock, curved back, taper under the rostrum.
      const depth=.008+.086*pow(u,1.14)*pow(1-u,.32)*2.34;
      const bottom=depth*(.94+.28*sin(u*PI));
      y+=v*(v<0?depth:bottom);
      let pale=v>.46||v<-.86;
      if(i<470){
        const side=i%2?1:-1;
        x=.282-.134*u+v*.025*sin(u*PI);
        y=.296+side*(.111*pow(u,1.85)+v*.034*sin(PI*u));
        pale=side>0;
      }else if(i<825){
        x=.733-.184*u+v*.039*sin(PI*u);
        y=.284+.249*u-.061*u*u+v*.021*sin(PI*u);
        pale=true;
      }else if(i<1390){
        y+=((v<0?-depth:bottom)*(1-Math.abs(v)))*.96;
        pale=v>0;
      }
      const depthId=rand(),layer=depthId<.21?0:depthId<.64?1:2;
      const tint=rand()<(pale?.77:.21)?3:0;
      const s=(x-.135)/.8;
      const near=strays&&i%16===0;
      layers[layer+tint].push({x:x+.015*jitter()*spread,y:y+.036*jitter()*spread,
        s:s+jitter()*.019,z:jitter(),r:jitter()*(strays?1.4:.71),p:phase,
        lift:(1-s)*(1-s),width:strays?1:.44,near,
        rim:i>=825&&i<1390,
        size:(.74+1.49*rand())*(.57+layer*.38)*(near?3.85:strays?1.22:1),phase:rand()*TAU});
    }
    return layers;
  }
  if(inWorker){
    self.onmessage=({data:[w,h]})=>{
      const lake=paintLake(w,h).getContext('2d').getImageData(0,0,w,h);
      self.postMessage(lake,[lake.data.buffer]);
    };
    return;
  }
  let queued=0;
  function dimensions(w,h,ratio){
    const d=Math.min(1.7,1920/w,1440/h,ratio||1);
    return [Math.max(1,Math.round(w*d)),Math.max(1,Math.round(h*d))];
  }
  function cancel(){
    worker?.terminate();worker=null;
    if(!queued)return;
    if(window.cancelIdleCallback)window.cancelIdleCallback(queued);
    else clearTimeout(queued);
    queued=0;
  }
  function warm(w,h,ratio=1){
    if(!(w>0&&h>0&&ratio>0))return;
    const [W,H]=dimensions(w,h,ratio);
    if(!flock&&!queued){
      const seed=()=>{queued=0;flock??=seedFlock();};
      queued=window.requestIdleCallback?window.requestIdleCallback(seed,{timeout:350}):setTimeout(seed,16);
    }
    if(worker||backdrop||!window.Worker||!window.OffscreenCanvas)return;
    // Hundreds of haze gradients and thousands of wavelets are a single
    // immutable plate. Never force the previous scene to wait for them.
    try{
      const task=worker=new Worker('murmuration-art.js');
      const stop=()=>{if(task===worker){worker=null;task.terminate();}};
      task.onerror=stop;
      task.onmessage=({data})=>{
        if(task===worker&&!backdrop){
          const image=sheet(data.width,data.height);
          image.getContext('2d',{alpha:false}).putImageData(data,0,0);
          backdrop=image;
        }
        stop();
      };
      task.postMessage([W,H]);
    }catch{worker?.terminate();worker=null;}
  }
  // Keep the heavenly body round regardless of the plate's aspect ratio.
  // The terminator moves along the same orbit as the illuminated wing edges.
  function moonrise(c,w,h,open,after){
    const x=moon*w,y=(.58-open*.041)*h,r=h*(.024+.021*open);
    const angle=-.876-.21*after,shift=.55+open*1.43,cut=Math.acos(shift*.5);
    haze(c,x,y,r*6.2,r*6.2,'#ffbf8c65');
    haze(c,x,y,r*2,r*2,'#ffac7b65');
    if(open){
      c.save();
      c.globalAlpha=.64*open;
      haze(c,x,y,r*8,r*.53,'#ffd5978a');
      haze(c,x,h*.87,.19*w,h*.12,'#f5b1818a');
      c.restore();
    }
    c.fillStyle='#ffeacc';c.beginPath();
    c.arc(x,y,r,angle+cut,angle+TAU-cut);
    c.arc(x+r*shift*cos(angle),y+r*shift*sin(angle),r,angle+PI+cut,angle+PI-cut,true);
    c.fill();
  }
  function draw(ctx,w,h,f){
    if(!(w>0&&h>0))return;
    if(queued||worker)cancel();
    // The low-resolution warm-up pass and a resized window share one plate.
    // Keep a fixed sky across measuring passes, never re-seed the ridges.
    if(!backdrop)backdrop=paintLake(...dimensions(w,h,ctx.getTransform().a));
    if(!flock)flock=seedFlock();
    ctx.save();ctx.drawImage(backdrop,0,0,w,h);
    const t=f.reduced?0:f.t,low=f.low||0,mid=f.mid||0,high=f.high||0;
    const a=clamp((f.lift??f.crest)*1.11),open=a*a*(3-2*a);
    const lead=f.lead||0,encore=f.encore||0,wake=f.wake||0;
    const hand=f.interaction;
    const colours=['#192240ab','#080e22d9','#040b1b','#d7e2ffac','#ffce9fe8','#ffeccf'];
    const span=clamp(w/h,.82,2.28),vertical=clamp(span/1.58,.62,1.13);
    const scale=clamp(.45+w/1590,.55,1.65);
    const scaleT=t*.47,skyPhase=t*.56+mid;
    // Raking light walks across the flock. The same six batches are drawn
    // regardless of the passage, only the sunward wing faces change hue.
    const shaft=.76-.39*lead+.24*encore+.062*sin(t*.22)+.037*high;
    const raking=ctx.createLinearGradient(w*(shaft-.24),0,w*(shaft+.24),-.09*h);
    colours[5]=gradient(raking,[[0,'#f4c79b'],[.47,'#fffbed'],[1,'#b3cafa']]);
    moonrise(ctx,w,h,open,encore);
    if(open){
      ctx.globalAlpha=.87*open;
      haze(ctx,.69*w,.19*h,.49*w,.29*h,'#b1d3ec8c');
      haze(ctx,.29*w,.32*h,.34*w,.18*h,'#db987157');
      haze(ctx,.835*w,.762*h,.25*w,.147*h,'#ed985957');
      ctx.globalAlpha=1;
    }
    if(lead||wake){
      ctx.globalAlpha=.25*lead+.29*wake;
      haze(ctx,w*shaft,.31*h,.27*w,.19*h,'#ffe0ac6b');
      ctx.globalAlpha=1;
    }
    // The reflection breaks where two trains of wavelets cross.
    ctx.fillStyle='#fee1ad5a';
    for(let i=0;i<87;i++){
      const y=(i*.116)%1;
      const x=moon+(.024+.056*wake)*cos(i*1.98)+(.006+y*.018)*sin(i*3+t*1.5+high*1.8);
      const width=(1+cos(t*1.37+i*.4+low*1.2))*(.0037+.0072*open)*w;
      ctx.fillRect(w*x,(lake+.01+.121*y)*h,width,.7+.65*open);
    }
    for(let layer=0;layer<flock.length;layer++){
      ctx.fillStyle=colours[layer];ctx.beginPath();
      for(const b of flock[layer]){
        const wave=sin(b.s*6.92+t*.413+low*.88),turn=cos(b.s*12.6-t*.53+mid);
        const stream=sin(b.s*9.6-t*.77+high*.79);
        const x0=.049+.92*b.s+.04*wave+b.r*.039*turn;
        const y0=.312+.085*wave+.044*turn+b.r*(.066+.047*stream)+b.z*.029*wave;
        const roll=sin(skyPhase-b.s*5.2);
        let x=mix(x0,b.x+.023*roll+.024*mid*(b.z+.4),open);
        let y=mix(y0,b.y+.059*roll*b.lift+low*.042*(.9-b.s)-.029*mid*b.s,open);
        // On the return the pod banks upwards. A hand parts just the
        // nearby birds in an eddy, then each rejoins its own flight path.
        y+=.049*lead*(.5-b.s)+.17*encore*(.5-b.s)*(.46+.54*open);
        if(hand){
          const dx=(x-hand.x)*span,dy=.27+vertical*(y-.27)-hand.y;
          const influence=1-10.5*(dx*dx+dy*dy);
          if(influence>0){
            const push=hand.strength*influence*influence;
            x+=(dx-.51*dy)*push/span;
            y+=(dy+.51*dx)*push/vertical;
          }
        }
        const twist=sin(scaleT+t*b.z*.095+b.p);
        const X=w*(x+b.width*twist*(.013+.018*high*b.z));
        const height=.27+vertical*(y-.27+b.width*(.016*cos(t*.58+b.p)+.026*high*b.z)+(.043-.022*open)*low*stream);
        // The flock banks above the lyric baseline, even at full strength.
        const Y=h*(height>.425?.425+.068*Math.tanh((height-.425)/.068):
          height<.104?.104+.081*Math.tanh((height-.104)/.081):height);
        const size=b.size*scale*(1+open*(b.rim?.62:.15));
        const wing=sin(b.phase+t*(6.9+b.z*1.1));
        const dy=size*(wing*.6-.2),lean=size*(.31*turn+.32*roll+.36*twist);
        ctx.moveTo(X-size,Y+dy-lean);
        if(!b.near){
          ctx.lineTo(X,Y-size*.24);
          ctx.lineTo(X+size,Y+dy+lean);
          ctx.lineTo(X,Y+size*.31);
        }else{
          ctx.quadraticCurveTo(X-size*.34,Y+dy*.38-lean*.42-size*.35,X,Y-size*.07);
          ctx.quadraticCurveTo(X+size*.5,Y+dy*.48+lean*.42-size*.45,X+size,Y+dy+lean);
          ctx.lineTo(X+size*.46,Y+dy*.55+lean*.51);
          ctx.lineTo(X,Y+size*.18);
          ctx.lineTo(X-size*.44,Y+dy*.5-lean*.44);
        }
      }
      ctx.fill();
    }
    ctx.restore();
  }
  window.MurmurationArt={draw,warm,prepared:()=>!!backdrop&&!!flock,dispose(){cancel();backdrop=flock=null;}};
})();

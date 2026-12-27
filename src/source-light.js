/* Light on the discovery page follows the lighthouse photograph. All motion
   uses the player's frame clock, and is idle between interactions and songs. */
window.SourceLight=(()=>{
  'use strict';
  const waves=[];
  const tau=Math.PI*2;
  let observer=null,inView=true;
  let layer=null,g=null,w=0,h=0,sea=0,shore=0,lampY=0,last=0,painted=false;
  let px=0,py=0,over=false,strength=0,fired=0,energy=0,focus=0,count=0;
  function reset(){
    if(g&&painted)g.clearRect(0,0,w,h);
    waves.length=0;last=fired=energy=strength=focus=0;painted=over=false;
  }
  function resize(node,width,height,scaled,crop){
    if(!node||!width||!height){reset();return;}
    const ratio=Math.min(1.75,devicePixelRatio,Math.sqrt(1750000/(width*height)));
    if(layer===node&&w===width&&h===height&&node.width===Math.round(width*ratio))return;
    if(layer!==node){
      observer?.disconnect();
      observer?.observe(node);
      inView=true;
    }
    reset();layer=node;w=width;h=height;
    sea=(h-scaled)*crop+scaled*490/900;
    shore=(h-scaled)*crop+scaled*613/900;
    lampY=(h-scaled)*crop+scaled*246/900;
    layer.width=Math.round(width*ratio);layer.height=Math.round(height*ratio);
    g=layer.getContext('2d');
    if(g)g.setTransform(layer.width/w,0,0,layer.height/h,0,0);
  }
  function touch(event){
    // Delegation covers the entire shelf, but the water on the compact
    // original strip occupies just part of the button.
    if(!g||!inView||!layer.parentElement?.contains(event.target)||!motionAllowed()){over=false;return;}
    const rect=layer.getBoundingClientRect();
    const x=event.clientX-rect.left,y=event.clientY-rect.top;
    if(x<0||x>=rect.width||y<0||y>=rect.height){over=false;return;}
    over=true;px=x*w/rect.width;py=y*h/rect.height;
    const now=performance.now(),press=event.type==='pointerdown';
    if(!press&&now-fired<125)return;
    const ground=px>w*.6&&px<w*.977?shore:sea;
    if(py<ground+2)return;
    const prior=waves.at(-1);
    if(!press&&prior&&Math.hypot(px-prior.x,py-prior.y)<19)return;
    fired=now;
    if(waves.length>=9)waves.shift();
    waves.push({time:now,x:px,y:py,depth:Math.max(.08,(py-sea)/(h-sea)),strong:press});
  }
  function init(box){
    // The original can be below the fold even when discovery is visible.
    if(typeof IntersectionObserver==='function'){
      observer=new IntersectionObserver(entries=>{
        for(const entry of entries)if(entry.target===layer){
          inView=entry.isIntersecting;
          if(!inView)reset();
        }
      });
      if(layer)observer.observe(layer);
    }
    for(const name of ['pointermove','pointerdown'])box.addEventListener(name,touch,{passive:true});
    for(const name of ['pointerleave','pointercancel','scroll'])box.addEventListener(name,()=>{over=false;},{passive:true});
    box.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')over=false;});
    document.addEventListener('visibilitychange',reset);
  }
  function flare(x,y,size,opacity,hot){
    if(opacity<.005)return;
    const glow=g.createRadialGradient(x,y,0,x,y,size);
    glow.addColorStop(0,hot?'#ffdb92':'#bdeeff');
    glow.addColorStop(.18,hot?'#ffc3789d':'#bdeaff73');
    glow.addColorStop(1,hot?'#ffac4500':'#96eaff00');
    g.fillStyle=glow;g.globalAlpha=opacity;g.fillRect(x-size,y-size,size*2,size*2);
  }
  function wave(e,t,power){
    const amp=(1-t)**1.65*power*(e.strong?1:.7);
    const size=(1-(1-t)**2)*Math.min(148,w*.19)*(.45+.72*e.depth);
    const tilt=.08+.15*e.depth;
    g.strokeStyle='#bceaff';g.lineWidth=1;
    for(let k=0;k<3;k++){
      const r=size-k*9;
      if(r<2)break;
      const angle=t*.7+k*1.45;
      g.globalAlpha=amp*(1-k*.26);
      g.beginPath();
      g.ellipse(e.x,e.y,r,r*tilt,0,angle,angle+1.7);
      g.ellipse(e.x,e.y,r,r*tilt,0,angle+1.7,angle+2.45);
      g.stroke();
      g.globalAlpha*=.36;g.beginPath();g.ellipse(e.x,e.y,r,r*tilt,0,0,tau);g.stroke();
    }
    g.fillStyle='#ffe5ba';
    for(let i=0;i<16;i++){
      const a=i*2.4,r=size*(.7+.24*Math.sin(i*41));
      const x=e.x+Math.cos(a)*r;
      const y=e.y+Math.sin(a)*r*tilt-Math.sin(Math.min(1,t*2.2)*Math.PI)*(5+i%6*1.5);
      g.globalAlpha=amp*(.64+.32*Math.cos(i+t*11));
      g.fillRect(x,y,1.4+i%4*.43,1.05);
    }
    flare(e.x,e.y,13+size*.25,.22*amp,true);
  }
  function frame(now,visible){
    if(!g)return;
    if(!visible||!inView||document.hidden||!motionAllowed()){
      if(painted||over||waves.length)reset();
      return;
    }
    const live=state.playing&&!audio.paused;
    if(!live&&!over&&!painted&&!waves.length)return;
    if(!over&&!waves.length&&now-last<32)return;
    const dt=last?Math.max(.001,Math.min(.08,(now-last)/1000)):.016;
    last=now;
    g.clearRect(0,0,w,h);
    const f=state.visualFeatures;
    const target=live?Math.min(1,.16+.59*(f?.low||0)+.45*(f?.passage?.lift||0)):0;
    energy+=(target-energy)*(1-Math.exp(-dt*5.2));
    strength+=((over?1:0)-strength)*(1-Math.exp(-dt*7));
    if(!over&&strength<.008&&energy<.006&&!waves.length){reset();return;}
    const power=Math.min(1,state.intensity/80);
    const space=SoundLab.visual();
    const spread=(space.active?space.width*space.intensity:0);
    focus+=(spread-focus)*(1-Math.exp(-dt*3.5));
    painted=true;count++;
    const lamp=w*.7755,lit=Math.max(0,1-Math.hypot(px-lamp,py-lampY)/155);
    flare(lamp,lampY,66+energy*52,(energy*.43+lit*strength*.42)*power,true);
    if(strength>.008)flare(px,py,Math.min(115,w*.17),power*strength*.13,py<sea);
    if(shore<h){
      const time=now*.001,level=power*(strength*.53+energy*.83);
      g.fillStyle='#ffdda3';
      for(let i=0;i<50;i++){
        const z=(i+.5)/50,x=lamp+(6+z*21)*(1+focus*.56)*Math.sin(i*34+time*.68);
        const y=shore+(h-shore)*z;
        const shine=Math.max(0,Math.sin(time*1.73+i*13.48));
        g.globalAlpha=level*shine*shine*(.96-z*.58);
        g.fillRect(x,y,(.6+shine*shine)*(1+z*6),.7+z*.7);
      }
    }
    for(let i=waves.length-1;i>=0;i--){
      const e=waves[i],t=Math.max(0,(now-e.time)/1280);
      if(t>=1)waves.splice(i,1);else wave(e,t,power);
    }
    g.globalAlpha=1;
  }
  return {init,resize,reset,frame,inspect:()=>({painted,count,waves:waves.length,w,h,sea,shore,lampY,energy,focus})};
})();

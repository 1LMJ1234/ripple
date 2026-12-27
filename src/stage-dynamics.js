/* Local geometry for illustrated concert sets. Distances are in units of
   a key head or a viewport. Audio time drives the score. Gesture ages use
   real seconds even if the audio transport is paused. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.StageDynamics=api;
})(typeof window==='object'?window:globalThis,()=>{
  'use strict';
  const {abs,exp,sin,cos,sqrt,max,min,PI,hypot}=Math;
  const unit=x=>max(0,min(1,x));
  const ease=x=>(x=unit(x),x*x*(3-2*x));
  // One key accelerates, strikes, rebounds, is checked, then settles. Press
  // and hold cannot pin the felt to a string or retrigger the action.
  function stroke(seconds){
    if(seconds<=-.088||seconds>=.401)return 0;
    if(seconds<0)return (1+seconds/.088)**1.7;
    if(seconds<.118)return .22+.78*(1-seconds/.118)**2;
    const t=seconds-.118;
    return (.22+.084*sin(36*t)*exp(-17*t))*(1-ease(t/.283));
  }
  function ring(seconds){
    if(seconds<=0||seconds>=.71)return 0;
    return sin(seconds*2*PI*12)*exp(-7.1*seconds)*(1-ease((seconds-.43)/.28));
  }
  // Velocity controls the attack, rebound and ring. A sympathetic key
  // can move a little, but a string is only excited by a complete strike.
  function strike(age,force,motion=1,step=0,sympathetic=false){
    if(!(motion>0&&force>0)||age<-.114||age>.71)return {lift:0,ring:0};
    const energy=unit(force),strength=unit(motion);
    const hit=energy>=.72&&!sympathetic;
    if(!hit)return {lift:.63*energy*strength*stroke(age),ring:0};
    const rate=.78+.22*energy;
    const contact=age>=0&&age<max(.014,min(.052,step));
    const at=contact?0:age*rate;
    const value=stroke(at);
    const rebound=at<=.118?1:.83+.17*energy;
    return {lift:value*rebound,ring:contact?0:energy*strength*ring(age)};
  }
  // An orthographic oblique view of the shank's rotation plane. The two
  // basis vectors remain orthonormal in 3D. Positive Y points downscreen.
  const roll=-.18,az=.318,el=.49;
  const forward=[sin(az)*cos(roll)+cos(az)*sin(el)*sin(roll),
    sin(az)*sin(roll)-cos(az)*sin(el)*cos(roll),cos(az)*cos(el)];
  const up=[sin(roll)*cos(el),-cos(roll)*cos(el),-sin(el)];
  const hit=.075,travel=.245,reach=4.48,felt=1.33;
  const cr=cos(hit)*reach-sin(hit)*felt,cu=sin(hit)*reach+cos(hit)*felt;
  const pivot=forward.map((v,j)=>-v*cr-up[j]*cu);
  function hammer(x,y,depth,amount){
    const angle=hit-travel*(1-unit(amount)),a=cos(angle),b=sin(angle);
    const sx=forward[0]*a+up[0]*b,sy=forward[1]*a+up[1]*b,sz=forward[2]*a+up[2]*b;
    const nx=up[0]*a-forward[0]*b,ny=up[1]*a-forward[1]*b;
    const rootX=x+depth*pivot[0],rootY=y+depth*pivot[1];
    const hx=rootX+depth*reach*sx,hy=rootY+depth*reach*sy;
    return {rootX,rootY,hx,hy,shankZ:depth*reach*sz,length:depth*reach,
      tipX:hx+depth*felt*nx,tipY:hy+depth*felt*ny,
      turn:Math.atan2(nx,-ny),scaleY:felt*hypot(nx,ny)/1.095};
  }
  // Pick one key along the projected path from its string to the centre
  // of the felt. The keys on the far end have a narrower pitch.
  function keyAt(keys,x,y){
    let best=.61,id=null;
    for(const key of keys){
      if(y<key.top||y>key.bottom)continue;
      const u=unit((y-key.top)/(key.center-key.top));
      const d=abs(x-(key.x+(key.felt-key.x)*u))/key.pitch;
      if(d<best){best=d;id=key.id;}
    }
    return id;
  }
  // A travelling pulse on a shallow plane, seen at a grazing angle. The
  // horizon and near shore have different apparent scales.
  const waterline=.502;
  function pool(x,y,seconds,ratio){
    seconds=max(0,seconds);
    const t=unit(seconds/1.23),v=unit((y-.514)/.46),origin=max(waterline,min(1,y));
    const perspective=.39+.68*v;
    const r=(.013+.318*seconds)*perspective;
    return {x:unit(x),y:origin,rx:r/max(.2,ratio),ry:r*(.087+.173*v),
      alpha:(1-ease((t-.055)/.945))*exp(-seconds*1.35)};
  }
  // Drops share downward acceleration. Faster drops stay aloft longer.
  // The projected foot and its reflection meet again at the water surface.
  function drop(y,time,energy,bearing){
    const depth=unit((y-waterline)/(1-waterline)),z=.44+.67*depth;
    const speed=.21+.25*unit(energy),life=speed/.98;
    if(time<0||time>=life)return null;
    const range=time*z*(.11+.14*unit(energy));
    return {dx:range*cos(bearing),dy:range*sin(bearing)*(.087+.173*depth),
      height:z*time*(speed-.98*time),alpha:1-ease((time/life-.78)/.22)};
  }
  // A horizontal pull is carried by low modes of a freely hanging hem.
  // The term in v vanishes exactly at the rail. Continued movement at a
  // release depends on the finger's velocity rather than the next frame.
  function cloth(side,layer,v,hand){
    if(!hand||v<=0||!hand.strength)return 0;
    const startX=hand.fromX??hand.x-hand.dx;
    const startY=unit(hand.fromY??(Number.isFinite(hand.y)?hand.y-hand.dy:.62));
    const heldSide=startX<.5?-1:1;
    const z=unit(v),d=.72+.14*layer;
    const proximity=.58+.42*exp(-((z-startY)**2)*7);
    // Local +x always points inward, even for a mirrored curtain. Freeze
    // the grasp at pointerdown, including when a drag crosses the centre.
    const pull=-heldSide*hand.dx;
    const attenuation=side===heldSide?1:pull<0?.11:0;
    if(!attenuation)return 0;
    const deflect=max(-.19,min(.24,pull*.94));
    const t=hand.age*1.23,velocity=max(-1.25,min(1.25,-heldSide*(hand.vx||0)));
    const w=8.1+layer*.73,drag=3.75;
    const modal=(deflect*cos(w*t)+(velocity+drag*deflect)*sin(w*t)/w)*exp(-drag*t);
    const tap=.012*sin(11*hand.seconds-4*(z-startY))*exp(-4*hand.seconds);
    const ripple=(.16*deflect+.021*abs(hand.dy))*sin(9*hand.seconds-5*z)*exp(-3*t);
    return (modal+ripple+tap)*d*attenuation*proximity*sin(z*PI*.5)*hand.strength;
  }
  // A headland channels the front. Convergence, shallow-water slowing and
  // a dissipating foam line are resolved before projection onto the screen.
  function shoal(k){
    k=unit(k);
    const deep=1.22*k-.22*k*k;
    return {distance:deep*deep,height:(.012+.045*deep)*(1-.35*ease((k-.75)/.25)),
      dissipate:sin(PI*k)**.72};
  }
  return {stroke,ring,strike,hammer,keyAt,waterline,pool,drop,cloth,shoal};
});

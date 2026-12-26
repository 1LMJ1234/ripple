'use strict';
// Evaluated inside the application's Chromium runtime. No physical output.
// Exercise both common signal and pure side signal, then a one-sided click.
// Hold back the initial part of each window so filter settling isn't read as gain.
module.exports=async function measureRooms(rates=[44100,48000,96000],devices=['headphones','speakers']){
  const C=window.SoundLabCore;
  const hz=[50,80,100,125,160,200,250,315,400,500,630,800,1000,1250,1600,2000,2500,3150,4000,5000,6300,8000,10000,12500,16000];
  const db=x=>+(10*Math.log10(Math.max(1e-15,x))).toFixed(4);
  const rms=(l,r,i,j)=>{
    let x=0;
    while(i<j){x+=l[i]*l[i]+r[i]*r[i];i++;}
    if(!Number.isFinite(x))throw Error('Non-finite power in offline output');
    return x;
  };
  // Distinguish centre gain from stereo output power. Complementary
  // reflections can spread a centre-panned voice without changing L+R.
  const component=(l,r,i,j,sign)=>{
    let power=0;
    while(i<j){power+=.5*(l[i]+sign*r[i])**2;i++;}
    return power;
  };
  const rows=[];
  // The headphone panner's phase response depends on the context rate.
  // Probe between the steady sine tones with a side-only impulse response.
  function bandLimits(l,r,at,rate){
    let low=Infinity,high=-Infinity,lowHz=0,highHz=0;
    const last=Math.min(18000,rate*.49);
    for(let k=0;k<=512;k++){
      const f=30*Math.pow(last/30,k/512),pole=2*Math.cos(2*Math.PI*f/rate);
      let ll=0,lr=0,rl=0,rr=0;
      for(let i=at;i<l.length;i++){
        const a=l[i]+pole*ll-lr,b=r[i]+pole*rl-rr;
        lr=ll;ll=a;rr=rl;rl=b;
      }
      const level=db((ll**2+lr**2-pole*ll*lr+rl**2+rr**2-pole*rl*rr)/.125);
      if(level<low){low=level;lowHz=Math.round(f);}
      if(level>high){high=level;highHz=Math.round(f);}
    }
    return {low,lowHz,high,highHz};
  }
  for(const rate of rates){
    const step=Math.round(rate*.1),cut=step*hz.length,frames=cut*2+step*2;
    const source=new AudioBuffer({length:frames,numberOfChannels:2,sampleRate:rate});
    const x=source.getChannelData(0),y=source.getChannelData(1);
    for(let i=0;i<cut;i++){
      const value=.12*Math.sin(2*Math.PI*Math.min(rate*.49,hz[Math.floor(i/step)])*(i%step)/rate);
      x[i]=y[i]=x[cut+i]=value;
      y[cut+i]=-value;
    }
    const click=2*cut+Math.round(rate*.02);
    x[click]=.25;
    const opposite=click+step;
    x[opposite]=.25;y[opposite]=-.25;
    for(const device of devices){
      let previous=null;
      for(const name of ['dry','natural','stage','cinema','preset']){
        const context=new OfflineAudioContext(2,frames,rate);
        const input=context.createBufferSource();
        input.buffer=source;
        const graph=C.create(context);
        graph.configure({enabled:name!=='dry',surround:true,device,...(name==='preset'?C.preset('cinema'):C.rooms[name]?.field)});
        input.connect(graph.input);graph.output.connect(context.destination);
        input.start();
        const output=await context.startRendering();
        const l=output.getChannelData(0),r=output.getChannelData(1);
        const {nodes,trimDb,panners,cross,rear}=graph.inspect();
        graph.dispose();input.disconnect();
        const sweep=(start,sign=0)=>hz.map((_,n)=>{
          const i=start+n*step+Math.round(step*.5),j=start+(n+1)*step;
          return db((sign?component(l,r,i,j,sign):rms(l,r,i,j))/rms(x,y,i,j));
        });
        const mono=sweep(0,1),power=sweep(0),lateral=sweep(0,-1),side=sweep(cut);
        const tail=db(rms(l,r,click+Math.ceil(rate*.026),opposite)/.0625);
        const limits=bandLimits(l,r,opposite,rate);
        const reflection=db(rms(l,r,click+Math.ceil(rate*.001),click+Math.ceil(rate*.02))/.0625);
        // Only the second impulse is pure L-R. Keep its rear arrivals
        // separate from the delayed centre spill in the one-sided click.
        const at=ms=>opposite+Math.ceil(rate*ms/1000);
        const ambience={near:db(rms(l,r,at(1),at(7))/.125),far:db(rms(l,r,at(7),at(22))/.125),
          fold:db(component(l,r,opposite,l.length,1)/.125),tail:db(rms(l,r,at(26),l.length)/.125)};
        let difference=null;
        if(previous){
          let delta=0;
          for(let i=cut;i<2*cut;i++)delta+=(l[i]-previous.l[i])**2+(r[i]-previous.r[i])**2;
          difference=db(delta/rms(x,y,cut,2*cut));
        }
        previous={l,r};
        rows.push({name,device,rate,mono,power,lateral,side,tail,reflection,ambience,limits,deltaFromPrevious:difference,nodes,trimDb,panners,cross,rear,
          ...(rate*.49<hz.at(-1)?{frequencies:hz.map(h=>Math.min(rate*.49,h))}:{})});
      }
    }
  }
  // Interrupt the front left and the 70 Hz probe near a crest, on exact
  // Chromium render quanta. Switching to front right isolates the old tail.
  const auditions=[];
  const rate=48000,peak=x=>x.reduce((v,sample)=>Math.max(v,Math.abs(sample)),0);
  for(const [name,channel,blocks] of [['switch',0,53],['stop',5,63],['immediate',0,0]]){
    const cut=blocks*128,replace=name==='switch';
    const context=new OfflineAudioContext(2,cut+rate*.08,rate);
    const graph=C.create(context);
    graph.configure({enabled:true,surround:true,device:'speakers'});
    graph.output.connect(context.destination);
    graph.audition(channel);
    const boundary=context.suspend((cut+.1)/rate),rendering=context.startRendering();
    await boundary;
    if(replace)graph.audition(2);else graph.stopAudition();
    const active=graph.inspect().audition;
    await context.resume();
    const output=await rendering;
    const held=graph.inspect().audition;
    graph.dispose();
    const l=output.getChannelData(0),r=output.getChannelData(1);
    const before=cut?Math.abs(l[cut-1]):0;
    let step=0;
    for(let i=Math.max(1,cut);i<l.length;i++)step=Math.max(step,Math.abs(l[i]-l[i-1]));
    const residual=peak(l.subarray(cut?cut+rate*.015:0));
    const following=peak(r.subarray(cut+rate*.04));
    if(!(active===replace&&held===replace&&(!cut||before>.035)&&step<.005&&
         residual<.00001&&(replace?following>.035:following<.00001)))throw Error('Discontinuous audition: '+name);
    auditions.push({name,rate,cut,before,step,residual,following});
  }
  return {hz,rows,auditions};
};

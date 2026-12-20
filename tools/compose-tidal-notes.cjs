// Original instrumental arrangement and synthesis used by Ripple. Deterministic 48 kHz stereo PCM.
(()=>{
  'use strict';
  const path=require('node:path'),fs=require('node:fs'),out=path.resolve(process.argv[2]||"artifacts/audio-reference");
  fs.mkdirSync(out,{recursive:true});
  const sr=48000,beat=.75,n=sr*57,tau=Math.PI*2;
  let seed=71318;
  const noise=()=>((seed=(1664525*seed+1013904223)>>>0)/2147483648-1);
  const L=new Float32Array(n),R=new Float32Array(n),wet=new Float32Array(n);
  const freq=midi=>440*Math.pow(2,(midi-69)/12);
  const hull=(t,d)=>Math.max(0,Math.min(1,(d-t)*4));
  function add(sec,duration,pan,amount,space,fn){
    const start=Math.round(sr*sec),end=Math.min(n,start+Math.round(duration*sr));
    const a=amount*Math.cos((pan+1)*.7854),b=amount*Math.sin((pan+1)*.7854);
    for(let i=start;i<end;i++){
      const sample=fn((i-start)/sr)*hull((i-start)/sr,duration);
      L[i]+=a*sample;R[i]+=b*sample;wet[i]+=sample*amount*space;
    }
  }
  function felt(at,note,gain,pan=0){
    const f=freq(note)*tau,tone=(note-60)/24;
    const d=4.8-tone*1.17;
    let key=0;
    add(at,d,pan,gain,.61,t=>{
      const angle=t*f,a=1-Math.exp(-t*175);
      key+=.2*(noise()-key);
      const c=.67*Math.sin(angle)+.327*Math.sin(angle*1.0017+.06)+.14*Math.sin(angle*.9997-.1);
      const s=.33*Math.sin(angle*2.001+.05)*Math.exp(-t*.94)+.129*Math.sin(angle*3.005)*Math.exp(-t*2.65)
        +.074*Math.sin(angle*4.011)*Math.exp(-t*6.6)+.026*Math.sin(angle*6.028)*Math.exp(-t*12.6);
      return a*((c+s)*Math.exp(-t*(1.02+tone*.31))+.109*key*Math.exp(-t*69));
    })
  }
  function bowl(at,note,volume,pan){
    const f=tau*freq(note);
    add(at,3.84,pan,volume,.94,t=>{const a=t*f;
      return (1-Math.exp(-t*45))*Math.exp(-t*1.4)*(Math.sin(a)+.15*Math.sin(2.71*a)*Math.exp(-t*2.15)+.5*Math.sin(.9981*a+.4))
    })
  }
  function pad(at,midi,gain,pan){
    const f=tau*freq(midi);
    const shift=1.0016+.00065*noise();
    const phase=noise()*3;
    add(at,4.61,pan,gain,.43,t=>{
      const a=t*f,vib=Math.sin(t*4+phase)*.206;
      const envelope=Math.sin(Math.min(1,t/1.5)*Math.PI*.5)*Math.min(1,Math.max(0,(4.57-t)/2.17));
      return envelope*(Math.sin(a+vib)+.47*Math.sin(a*shift-vib+1.1)+.33*Math.cos(.998*a+phase)+.095*Math.sin(a*2.00072+.87));
    })
  }
  function kick(at,gain){
    add(at,.63,0,gain,.076,t=>(1-Math.exp(-t*340))*Math.exp(-t*10.1)*(Math.sin(tau*(49*t+1.27*(1-Math.exp(-56*t))))+.046*noise()*Math.exp(-240*t)));
  }
  function brush(at,gain,pan,swish=false){
    let lo=0,md=0;
    add(at,swish?.52:.31,pan,gain,.3,t=>{
      const input=noise();
      lo+=.3*(input-lo);md+=.67*(input-md);
      return ((md-lo)*1.63+.18*input)*Math.exp(-t*(swish?13.6:28))*(1-Math.exp(-t*82));
    });
  }
  function pulse(at,root,gain){
    const f=tau*freq(root);
    add(at,2.88,0,gain,.08,t=>(Math.sin(f*t)+.23*Math.sin(f*t*2)+.11*Math.sin(f*t*3))*Math.min(1,t/.085)*Math.exp(-.68*t))
  }
  // Original 18-bar instrumental, recorded at the same rate as the film.
  const changes=[
    [32,51,55,60,63],[39,51,55,58,65],[36,48,55,58,63],[34,50,53,60,65],
    [32,51,55,60,63],[31,51,55,58,65],[36,51,55,58,63],[34,53,56,60,62],
    [29,48,53,56,63],[31,50,53,58,62],[32,48,51,55,60],[34,53,56,60,65],
    [32,48,55,58,63],[31,51,55,58,65],[36,51,55,58,62],[34,50,53,60,65],
    [32,51,55,60,63],[39,51,55,58,65]
  ];
  const motif=[
    [[.2,70],[1,67],[2.53,63],[3.42,65]],
    [[0,67],[1.54,70],[2.48,65]],
    [[0,63],[.97,62],[1.44,60],[2.48,67],[3.46,70]],
    [[0,65],[2.04,62],[2.97,58]],
    [[0,63],[1.48,70],[2.44,72],[3.51,70]],
    [[.02,67],[1,65],[1.5,63],[2.5,70],[3.52,74]],
    [[0,75],[1.51,70],[2.51,67]],
    [[0,65],[.92,60],[1.52,62],[3.02,65]],
    [[0,68],[1.02,67],[1.49,65],[2.55,63],[3.44,60]],
    [[0,62],[.98,63],[2.01,70],[3.53,67]],
    [[0,72],[1.58,70],[2.52,67],[3.55,65]],
    [[0,65],[.98,67],[1.96,70],[2.96,74]],
    [[0,75],[1.48,72],[2.45,70],[3.5,67]],
    [[0,70],[.99,65],[1.53,67],[2.49,70],[3.52,74]],
    [[0,75],[1,74],[1.49,72],[2.46,70],[3.4,67]],
    [[0,65],[1.5,62],[3,58]],
    [[0,63],[.97,67],[2.5,70],[3.4,65]],
    [[0,63]]
  ];
  changes.forEach(([root,...harmony],bar)=>{
    const start=bar*beat*4+.02,power=bar<4?.69:bar<8?.86:bar<16?1:bar===16?.74:.46;
    for(const [j,m] of harmony.entries()){
      pad(start+j*.032,m,.043*power,[-.74,.38,-.19,.76][j]);
      if(bar>=4&&bar<=15&&j!==2)pad(start+j*.05+.04,m+12,.013*power,[.57,-.56,.38,-.3][j]);
    }
    pulse(start,root,bar>3?.18*power:.11);
    felt(start,root+12,.145*power,-.13);
    for(const [j,m] of [0,2,1,3].entries()){
      if(bar<17||!j)felt(start+beat*(.53+.93*j)+.01*noise(),harmony[m],(.06+.017*noise())*power,j%2?.32:-.47);
    }
    for(const [t,m] of motif[bar]){
      const v=.179*(.99+.084*noise())*(t<.3?1.09:.86);
      felt(start+t*beat,m,v,.06+noise()*.08);
      if(t<.3||m>=74)bowl(start+t*beat+.016,m+12,v*.158,noise()*.6);
    }
    if(bar>=4&&bar<16){
      kick(start,.31*power);kick(start+2*beat,.23*power);
      if(bar%4===2)kick(start+2.72*beat,.12*power);
      for(const t of [1,3]){
        brush(start+t*beat+.021,.078*power,-.23,true);
        add(start+t*beat+.018,.32,.2,.065*power,.47,t=>Math.exp(-t*27)*(Math.sin(t*1457)+.73*Math.sin(t*775)+.47*noise()));
      }
      for(let i=0;i<8;i++)brush(start+beat*(.5*i+.024)+.009*noise(),(.031+.013*(i%2))*power,i%3===1?.47:-.45);
    }
  });
  for(let j=0;j<2;j++){
    let s=0,sea=0;const phase=j*2.03;
    add(0,55,j?-.89:.89,.017,.15,t=>{
      const x=noise();s+=.107*(x-s);sea+=.006*(s-sea);
      return (s-sea)*(.75+.18*Math.sin(t*.96)+.16*Math.sin(t*1.98+phase))*(.9+.14*Math.sin(t*.27+phase));
    })
  }
  // Decorrelated early returns, filtered stereo tails and a quiet eighth-note echo.
  for(let k=0;k<8;k++){
    let z=0;
    const len=[1423,1673,1907,2137,2531,2909,3457,3907][k],buf=new Float32Array(len);
    let at=0;
    const l=.086*(k%2?1:-.64),r=.086*([-1,1,1,-1,1,-1,1,1][k]);
    for(let i=0;i<n;i++){
      const tap=buf[at];z+=.21*(tap-z);
      buf[at]=wet[i]+(.716+.003*k)*z;
      L[i]+=z*l;R[i]+=z*r;
      if(++at===len)at=0;
    }
  }
  let pk=0,sum=0;
  for(let i=0;i<n;i++){
    if(i>18000)L[i]+=.102*wet[i-18000];
    if(i>27000)R[i]+=.083*wet[i-27000];
    const taper=Math.min(1,i/(sr*.033))*Math.min(1,Math.max(0,(54*sr-i)/(sr*2.36)));
    L[i]=Math.tanh(L[i]*1.74)*taper;R[i]=Math.tanh(R[i]*1.74)*taper;
    sum+=L[i]*L[i]+R[i]*R[i];pk=Math.max(pk,Math.abs(L[i]),Math.abs(R[i]));
  }
  const file=Buffer.alloc(44+4*sr*54);file.write('RIFF',0);file.writeUInt32LE(file.length-8,4);
  file.write('WAVEfmt ',8);file.writeUInt32LE(16,16);file.writeUInt16LE(1,20);file.writeUInt16LE(2,22);
  file.writeUInt32LE(sr,24);file.writeUInt32LE(4*sr,28);file.writeUInt16LE(4,32);file.writeUInt16LE(16,34);
  file.write('data',36);file.writeUInt32LE(file.length-44,40);
  const gain=.837/pk;
  for(let i=0;i<54*sr;i++){
    file.writeInt16LE(Math.round(L[i]*32767*gain),44+4*i);file.writeInt16LE(Math.round(R[i]*32767*gain),46+4*i);
  }
  fs.writeFileSync(path.join(out,'潮光手记.wav'),file);
  console.log({length:54,peak:pk*gain,rms:Math.sqrt(sum/(2*54*sr))*gain})
})()

/* Stereo environment generator. Rendering runs once per selected sound in
   ambient-worker.js, never inside the music graph or animation loop. */
(function(root) {
  'use strict';
  const names = Object.freeze({
    white:'白噪音',pink:'粉红噪音',brown:'棕噪音',rain:'细雨',ocean:'海浪',fire:'篝火',
    thunder:'远雷雨夜',forest:'森林晨雾',night:'夏夜虫鸣',fan:'柔和风扇',train:'夜行列车',cafe:'雨天咖啡馆',
    brook:'山溪',bamboo:'竹林风',glass:'雨打玻璃',eaves:'屋檐滴水',pages:'轻翻书页',clock:'钟摆',
    cabin:'机舱',port:'远港',snow:'雪地脚步',bells:'庭院风铃'
  });
  const cutoff = Object.freeze({
    white:15000,pink:12500,brown:4800,rain:10500,ocean:3600,fire:7800,
    thunder:7200,forest:9600,night:8200,fan:4200,train:5200,cafe:6800,
    brook:9500,bamboo:8200,glass:9500,eaves:7600,pages:9500,clock:5400,
    cabin:4400,port:4200,snow:7600,bells:8300
  });
  const order=Object.keys(names), rate=32000, limit=4, TAU=2*Math.PI;
  const valid=id=>typeof id==='string'&&Object.hasOwn(names,id);
  const bounded=(v,fallback=0)=>Math.round(Number.isFinite(v)?Math.min(100,Math.max(0,v)):fallback);
  const item=(id='pink',volume=100,swell=12)=>({id,volume,muted:false,swell});
  function normalize(value, fallbackId, fallbackVolume) {
    const layers=[], seen=new Set();
    if(Array.isArray(value?.layers))for(const layer of value.layers) {
      if (!valid(layer?.id)||seen.has(layer.id)) continue;
      seen.add(layer.id);
      layers.push({id:layer.id,volume:bounded(layer.volume,65),swell:bounded(layer.swell,12),muted:layer.muted===true});
      if(layers.length===limit)break;
    }
    if(!layers.length) layers.push(item(valid(fallbackId)?fallbackId:'pink'));
    const def=bounded(fallbackVolume,28);
    const levels={mix:bounded(value?.levels?.mix,def),solo:bounded(value?.levels?.solo,def)};
    return {layers,levels};
  }
  function saved(value) {
    const rows=[];
    if(Array.isArray(value))for(const row of value){
      if(typeof row?.name!=='string'||!row.name.trim()||!row.layers?.length)continue;
      const name=row.name.trim().slice(0,28);
      if(rows.some(existing=>existing.name===name))continue;
      rows.push({name,...normalize(row)});
      if(rows.length===24)break;
    }
    return rows;
  }
  function render(id,seed=1) {
    if (!valid(id)) throw Error('Unknown ambience');
    // Different loop periods keep layers from retriggering in lockstep.
    const seconds=({clock:12,bells:19.2,pages:16.7,port:18.3,snow:15.1,eaves:14.6,
      thunder:16.2,white:5.2,brown:6.2,pink:5.8})[id] || (9.75+(order.indexOf(id)*.739)%4.3);
    const n=Math.round(rate*seconds), blend=Math.round(.27*rate), count=n+blend;
    const left=new Float32Array(count),right=new Float32Array(count);
    let state=(Math.imul(seed|0,16807)+Math.imul(order.indexOf(id)+1,412291))|0;
    function random() {
      state=Math.imul(state,1664525)+1013904223|0;
      return (state>>>0)/4294967296;
    }
    const noise=()=>2*random()-1, between=(a,b)=>a+(b-a)*random();
    function event(time,duration,pan,level,fn) {
      const start=Math.round(time*rate), length=Math.min(Math.round(duration*rate),count-start);
      const l=level*Math.sqrt(1-pan),r=level*Math.sqrt(1+pan);
      for(let j=0;j<length;j++){
        const v=fn(j/rate,j/length,j);
        left[start+j]+=v*l;right[start+j]+=v*r;
      }
    }
    function each(min,max,fn,start=.24) {
      for(let t=start,k=0;t<seconds-.05;t+=between(min,max),k++)fn(t,k);
    }
    function partial(time,hz,decay,amp,pan,chirp=0,attack=.004) {
      event(time,6*decay,pan,amp,t=>Math.min(1,t/attack)*Math.exp(-t/decay)*
        Math.sin(TAU*(hz*t+chirp*decay*(1-Math.exp(-t/decay)))));
    }
    function burst(time,width,level,pan,cut=.45) {
      let low=0;
      event(time,width,pan,level,(t,a)=>{
        low+=cut*(noise()-low);
        return low*Math.sin(a*Math.PI)**2;
      });
    }
    // Independent pressure and fine texture on each side. Identifiable
    // transients below are panned mono sources, so cues have a position.
    for(const [channel,data] of [left,right].entries()){
      let brown=0,p0=0,p1=0,p2=0,low=0,mist=0,room=0,last=0,drop=0,crack=0;
      const pan=channel*.75;
      for(let i=0;i<count;i++){
        const t=i/rate,w=noise();
        p0=.99765*p0+w*.099046;p1=.963*p1+w*.296516;p2=.57*p2+w*1.052691;
        const pink=(p0+p1+p2+w*.1848)*.16;
        brown=.995*brown+w*.028;
        low+=(w-low)*.055;mist+=(w-mist)*.009;room+=(w-room)*.0025;
        let sample;
        switch(id) {
          case 'white': sample=w*.32;break;
          case 'pink': sample=pink*.76;break;
          case 'brown': sample=brown*.79;break;
          case 'rain':
            if(random()<.001) drop=between(.3,.7);
            drop*=.978;sample=w*(.18+drop*.36)+pink*.38;break;
          case 'ocean': sample=(brown*.62+low*.22)*(.38+.26*Math.sin(t*1.2+pan)+.09*Math.sin(t*2.1));break;
          case 'fire':
            if(random()<.00049)crack=between(.52,.88);
            crack*=.948; sample=pink*.28+brown*.18+crack*w;break;
          case 'thunder':sample=w*.12+pink*.26+room*(1.1+.54*Math.cos(t*.85+pan));break;
          case 'forest':sample=pink*.26+mist*(.15+.13*Math.sin(t*.7+pan));break;
          case 'night':sample=brown*.2+pink*.12+.06*Math.sin(t*4350*TAU)*Math.max(0,Math.sin(t*18.5+pan*2))**10;break;
          case 'fan':sample=low*.36+pink*.2+.055*Math.sin(t*54*TAU+pan*.45)+.018*Math.sin(t*108*TAU);break;
          case 'train':sample=brown*.48+low*.18+(.16*w+.065)*Math.max(0,Math.sin(t*3.15*TAU))**26;break;
          case 'cafe':sample=pink*.2+mist*.4+brown*.19;break;
          case 'brook':sample=(pink*.32+low*.39+(w-last)*.023)*(.86+.14*Math.sin(4*t+pan));break;
          case 'bamboo':sample=(mist*.38+pink*.17)*(.8+.23*Math.sin(.95*t+.4*pan)+.11*Math.sin(2.2*t));break;
          case 'glass':sample=pink*.24+low*.19+w*.035;break;
          case 'eaves':sample=mist*.19+pink*.13+low*.055;break;
          case 'pages':sample=mist*.24+pink*.072;break;
          case 'clock':sample=mist*.2+pink*.036;break;
          case 'cabin':sample=room*1.47+brown*.16+low*.24+pink*.135+
            .024*Math.sin(t*83.7*TAU+.31*pan)+.017*Math.sin(t*167.38*TAU+.32*Math.sin(.57*t));break;
          case 'port':sample=(mist*.46+brown*.105+pink*.09)*(.86+.21*Math.sin(t*1.43+pan));break;
          case 'snow':sample=pink*.087+mist*(.31+.12*Math.sin(.83*t));break;
          case 'bells':sample=pink*.073+low*.077+mist*.21;break;
        }
        data[i]=sample;last=w;
      }
    }
    switch(id) {
      case 'thunder':
        each(6.4,9.8,t=>{
          const pan=between(-.55,.55);
          for(let k=0;k<6;k++)burst(t+between(0,1.8),between(.55,2.7),between(.72,1.4),pan,.009);
        });break;
      case 'forest':
        each(1.8,3.9,t=>{
          const pan=noise()*.8,f=between(1300,2500);
          partial(t,f,.072,.04,pan,380,.025);partial(t+.16,f+260,.058,.031,pan,-430,.019);
        });break;
      case 'cafe':
        each(.3,2.3,t=>{
          const pan=noise()*.85,f=between(780,2450);
          burst(t,.06,.09,pan);partial(t+.014,f,.023,.032,pan);partial(t+.023,f*1.74,.016,.016,pan);
        });break;
      case 'brook':
        each(.012,.078,t=>{
          const pan=.84*noise(),f=between(550,2450);
          partial(t,f,between(.012,.044),between(.018,.072),pan,-f*.63);
        });break;
      case 'bamboo':
        each(.12,.94,t=>{
          const pan=noise()*.91;
          burst(t,between(.16,.76),between(.025,.075),pan,.68);
          if(random()<.23){
            const hz=between(310,620);
            partial(t+.12,hz,.042,.047,pan);partial(t+.124,hz*2.72,.019,.034,pan);
            burst(t+.116,.017,.104,pan);
          }
        });break;
      case 'glass':
        each(.022,.17,t=>{
          const pan=noise()*.82,f=between(290,610),level=between(.032,.11);
          burst(t,.017,level*1.3,pan,.75);
          partial(t+.004,f,.025,level,pan,98);partial(t+.004,f*2.98,.014,level*.36,pan);
        });break;
      case 'eaves':
        each(.25,.91,t=>{
          const pan=noise()*.57,f=between(620,1050);
          burst(t,.03,.132,pan,.38);
          partial(t+.006,f,.058,.094,pan,-f*.52);
          partial(t+.058,f*1.71,.031,.04,pan,-f*.82);
          partial(t+.095,f*.71,.037,.04,-pan,-f*.24);
        });break;
      case 'pages':
        each(2.8,5.9,t=>{
          const pan=noise()*.4;
          burst(t,.18,.08,pan-.24,.85);
          for(let j=0;j<12;j++)burst(t+.18+j*.027,between(.05,.16),between(.033,.107),pan-.3+j*.047,between(.21,.96));
          burst(t+.53,.1,.18,pan+.27,.11);
        },.67);break;
      case 'clock':
        each(1,1,(t,k)=>{
          const pan=k%2?.22:-.22, f=k%2?945:815;
          burst(t,.018,.09,pan,.69);partial(t+.005,f,.014,.085,pan);
          partial(t+.02,f*.52,.021,.045,pan);
        },.5);break;
      case 'port':
        each(.8,2.8,t=>burst(t,between(.6,1.8),.076,noise()*.88,.6));
        for(const hz of [134.4,172.2,266.7])event(4.55,2.1,-.31,.015,(t,a)=>
          Math.sin(TAU*t*hz)*Math.sin(Math.PI*a)**.68);
        break;
      case 'snow':
        each(.7,1.13,(t,k)=>{
          const pan=k%2?.33:-.33;
          burst(t,.23,.43,pan,.022);
          for(let j=0;j<18;j++)burst(t+between(0,.32),between(.012,.091),between(.03,.11),pan+noise()*.22,.74);
          burst(t+.3,.26,.07,pan,.41);
        });break;
      case 'bells':
        each(2.1,5.5,t=>{
          const pan=noise()*.65,hz=between(568,1110);
          burst(t,.013,.031,pan);
          for(const [ratio,g,decay] of [[1,.041,.84],[2.713,.031,.38],[4.26,.013,.19],[6.34,.008,.12]])
            partial(t,hz*ratio,decay,g,pan,0,.01);
        },.75);break;
    }
    // Zero DC, join each loop with an equal-power overlap, then limit the
    // peak of the stereo pair together so panning is unaffected.
    let peak=0;
    for(const data of [left,right]){
      let dc=0;
      for(let i=0;i<count;i++) {
        dc+=(data[i]-dc)*.0031;data[i]-=dc;
      }
      for(let j=0;j<blend;j++) {
        const a=Math.PI*.5*j/blend;
        data[j]=Math.cos(a)*data[n+j]+Math.sin(a)*data[j];
      }
      for(let i=0;i<n;i++)peak=Math.max(peak,Math.abs(data[i]));
    }
    const trim=Math.min(1,.75/Math.max(.001,peak));
    const channels=[left,right].map(data=>{
      if(trim<1)for(let i=0;i<n;i++)data[i]*=trim;
      return data.subarray(0,n);
    });
    return {channels,rate,frames:n};
  }
  const api=Object.freeze({names,cutoff,order:Object.freeze(order),limit,valid,item,normalize,saved,render});
  if(typeof module==='object'&&module.exports)module.exports=api;else root.AmbientCore=api;
})(globalThis);

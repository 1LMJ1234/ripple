(function(root) {
  'use strict';
  const bands = [250, 500, 1000, 2000, 4000, 8000];
  const clamp = (v, a, b, d = 0) => Number.isFinite(Number(v)) ? Math.max(a, Math.min(b, Number(v))) : d;
  const devices = {neutral:[0,0,0], headphones:[-1,0,-1], speakers:[-1,0,0], laptop:[-3,1.5,-1], bluetooth:[-1,1,-1]};
  const defaults = {enabled:false, surround:false, intensity:75, depth:50, width:60, center:50, sub:50, yaw:0,
    ambience:0, spread:0, bass:0, clarity:0, warmth:0, night:0, vocalReduce:0, vocalFocus:0,
    device:'neutral', detail:0, balance:0, left:bands.map(()=>0), right:bands.map(()=>0), mono:false};
  const effectKeys = ['surround','intensity','depth','width','center','sub','yaw','ambience','spread','bass','clarity','warmth','night','vocalReduce','vocalFocus'];
  const positions = [{id:'FL',label:'前左',angle:-30},{id:'C',label:'中置',angle:0},{id:'FR',label:'前右',angle:30},
    {id:'SL',label:'后左',angle:-110},{id:'SR',label:'后右',angle:110},{id:'LFE',label:'低频',angle:180}];
  const presets = {
    studio:{label:'近场录音室',description:'稳定位像 · 轻度空间',surround:true,intensity:45,depth:25,width:45,clarity:15},
    cinema:{label:'私人影院',description:'宽阔包围 · 低频厚度',surround:true,intensity:90,depth:70,width:75,sub:70,bass:30,ambience:30},
    hall:{label:'音乐厅',description:'舒展反射 · 纵深空间',surround:true,intensity:80,depth:65,width:65,ambience:65,warmth:15},
    vocal:{label:'人声特写',description:'中置聚焦 · 减少掩蔽',surround:true,intensity:55,depth:20,width:40,center:80,clarity:40},
    night:{label:'深夜轻听',description:'收敛响度起伏 · 柔和低频',night:75,clarity:20,warmth:10},
    electronic:{label:'电子脉冲',description:'低频节奏 · 明亮细节',surround:true,intensity:70,depth:45,width:80,bass:55,clarity:30,spread:20},
    acoustic:{label:'原声木色',description:'温润音色 · 自然距离',warmth:45,ambience:20,clarity:10},
    open:{label:'开阔立体声',description:'保留中心 · 拉开两侧',spread:65,clarity:20,ambience:10}
  };
  function normalize(v = {}) {
    const p = {...defaults, enabled:v?.enabled===true, surround:v?.surround===true, mono:v?.mono===true,
      device:Object.hasOwn(devices,v?.device)?v.device:'neutral', balance:clamp(v?.balance,-100,100), yaw:clamp(v?.yaw,-90,90),
      left:bands.map((_,i)=>clamp(v?.left?.[i],-6,6)), right:bands.map((_,i)=>clamp(v?.right?.[i],-6,6))};
    for (const key of ['intensity','depth','width','center','sub','ambience','spread','bass','clarity','warmth','night','detail','vocalReduce','vocalFocus'])
      p[key] = clamp(v?.[key],0,100,defaults[key]);
    return p;
  }
  function preset(id) {
    if (!Object.hasOwn(presets,id)) return null;
    const raw = {...defaults, ...presets[id]};
    return Object.fromEntries(effectKeys.map(key=>[key,raw[key]]));
  }
  // Front stays in front and surrounds stay behind. UI and HRTF share this geometry.
  function geometry(raw) {
    const p=normalize(raw), front=18+p.width*.32, rear=100+p.width*.35;
    return [-front,0,front,-rear,rear,180].map((angle,i)=>{
      const a=angle*Math.PI/180;
      return {...positions[i],angle,x:Math.sin(a),z:-Math.cos(a)};
    });
  }
  function metrics(l,r) {
    let ll=0,rr=0,lr=0,peak=0;const n=Math.min(l.length,r.length);
    for(let i=0;i<n;i++){ll+=l[i]*l[i];rr+=r[i]*r[i];lr+=l[i]*r[i];peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]));}
    return {left:Math.sqrt(ll/(n||1)),right:Math.sqrt(rr/(n||1)),correlation:ll*rr>1e-14?clamp(lr/Math.sqrt(ll*rr),-1,1):0,peak};
  }
  // 人声矩阵：减弱抑制共同（中置）分量，突出增强共同分量；侧向分量仅被突出轻微收缩。
  function vocalMatrix(reduce, focus) {
    const k=clamp(reduce,0,100)/100*.95, vf=clamp(focus,0,100)/100*.8;
    const same=((1+vf)*(1-k)+1-vf/2)/2, cross=((1+vf)*(1-k)-(1-vf/2))/2;
    return {same, cross, active:k>0||vf>0};
  }
  function create(context) {
    const entry=context.createGain(),output=context.createGain(),dry=context.createGain();
    entry.connect(dry);dry.connect(output);
    let bank=null,timer=0,prefs=normalize(),disposed=false,created=0,probe=null;
    function value(param,v) {
      if(typeof context.startRendering==='function') param.value=v;
      else {param.cancelScheduledValues(context.currentTime);param.setTargetAtTime(v,context.currentTime,.035);}
    }
    function stopAudition() {
      if(!probe)return;const old=probe;probe=null;
      try{old.source.stop();}catch{}old.source.disconnect();old.envelope.disconnect();
    }
    function build() {
      const nodes=[],keep=n=>(nodes.push(n),n);
      const gain=v=>{const n=keep(context.createGain());n.gain.value=v;return n;};
      const filter=(type,freq)=>{const n=keep(context.createBiquadFilter());n.type=type;n.frequency.value=freq;n.Q.value=.72;return n;};
      const input=gain(1),stereo=gain(1),virtual=gain(0),mix=gain(1),split=keep(context.createChannelSplitter(2)),
        merge=keep(context.createChannelMerger(2)),master=gain(1);
      input.channelCount=2;input.channelCountMode='explicit';input.channelInterpretation='speakers';
      input.connect(stereo);stereo.connect(mix);input.connect(split);virtual.connect(mix);
      function matrix(a,b) {
        const n=gain(1);
        for(const [side,level] of [[0,a],[1,b]])if(level){const g=gain(level);split.connect(g,side);g.connect(n);}
        return n;
      }
      // Gentle common content keeps mono recordings audible in the rear channels.
      const sources=[matrix(.65,0),matrix(.15,.15),matrix(0,.65),matrix(.18,-.14),matrix(-.14,.18),matrix(.06,.06)];
      const rms=[],rearGains=[],panners=[],levels=[];
      for(let i=0;i<6;i++) {
        let tail=sources[i];
        if(i===1){const hp=filter('highpass',120);tail.connect(hp);tail=hp;}
        if(i===3||i===4){const hp=filter('highpass',200),delay=keep(context.createDelay(.08));delay.delayTime.value=i===3?.012:.019;tail.connect(hp);hp.connect(delay);tail=delay;}
        if(i===5){const low=filter('lowpass',120);tail.connect(low);tail=low;}
        const level=gain(1);tail.connect(level);tail=level;levels.push(level);if(i===3||i===4)rearGains.push(level);
        const a=keep(context.createAnalyser());a.fftSize=256;tail.connect(a);rms.push(a);tail=a;
        if(i<5){const p=keep(context.createPanner());p.panningModel='HRTF';p.distanceModel='inverse';p.rolloffFactor=0;tail.connect(p);panners.push(p);tail=p;}
        tail.connect(virtual);
      }
      // Mid/side widening preserves the mono centre.
      const sideSplit=keep(context.createChannelSplitter(2)),sideMerge=keep(context.createChannelMerger(2));mix.connect(sideSplit);
      const widthGains=[];
      for(const [from,to] of [[0,0],[1,1],[0,1],[1,0]]){const g=gain(0);sideSplit.connect(g,from);g.connect(sideMerge,0,to);widthGains.push(g);}
      // 人声减弱（卡拉OK）与 人声突出：同一组 Mid/Side 矩阵同时支持两个方向。
      // out.L = same·L + cross·R；减弱时抑制共同分量，突出时增强共同分量。
      const vocSplit=keep(context.createChannelSplitter(2)),vocMerge=keep(context.createChannelMerger(2)),vocOut=gain(1);
      const vocDry=gain(1),vocWet=gain(0),vocGains=[];
      for(const [from,to] of [[0,0],[1,1],[0,1],[1,0]]){const g=gain(0);vocSplit.connect(g,from);g.connect(vocMerge,0,to);vocGains.push(g);}
      sideMerge.connect(vocSplit);sideMerge.connect(vocDry);vocMerge.connect(vocWet);vocWet.connect(vocOut);vocDry.connect(vocOut);
      const roomDry=gain(1),roomWet=gain(0),roomSum=gain(1);vocOut.connect(roomDry);roomDry.connect(roomSum);
      // Damped feed-forward reflections, finite tail and no feedback loop.
      const roomSplit=keep(context.createChannelSplitter(2)),roomMerge=keep(context.createChannelMerger(2));vocOut.connect(roomSplit);
      [.023,.037,.053,.071].forEach((seconds,i)=>{const d=keep(context.createDelay(.1)),lp=filter('lowpass',4200-i*500),g=gain([.36,.29,.21,.14][i]);d.delayTime.value=seconds;roomSplit.connect(d,i%2);d.connect(lp);lp.connect(g);g.connect(roomMerge,0,i<2?i%2:1-i%2);});
      roomMerge.connect(roomWet);roomWet.connect(roomSum);
      const tone=[filter('lowshelf',180),filter('peaking',2200),filter('highshelf',7000)],warmth=filter('peaking',450);warmth.Q.value=.65;
      let tail=roomSum;for(const n of [...tone,warmth]){tail.connect(n);tail=n;}
      const compressor=keep(context.createDynamicsCompressor()),nightDry=gain(1),nightWet=gain(0),nightSum=gain(1);
      compressor.attack.value=.008;compressor.release.value=.22;compressor.knee.value=16;
      tail.connect(nightDry);nightDry.connect(nightSum);tail.connect(compressor);compressor.connect(nightWet);nightWet.connect(nightSum);
      const ears=keep(context.createChannelSplitter(2));nightSum.connect(ears);const eq=[],earGains=[];
      for(let side=0;side<2;side++) {
        let t=ears;const chain=[];
        for(let i=0;i<bands.length;i++){const n=filter(i===0?'lowshelf':i===bands.length-1?'highshelf':'peaking',bands[i]);if(t===ears)t.connect(n,side);else t.connect(n);chain.push(n);t=n;}
        const g=gain(1);t.connect(g);g.connect(merge,0,side);earGains.push(g);eq.push(chain);
      }
      const mono=gain(0),normal=gain(1);mono.channelCount=1;mono.channelCountMode='explicit';mono.channelInterpretation='speakers';
      merge.connect(normal);merge.connect(mono);normal.connect(master);mono.connect(master);master.connect(output);entry.connect(input);created++;
      return {nodes,input,stereo,virtual,sources,rms,levels,rearGains,panners,widthGains,vocDry,vocWet,vocGains,roomDry,roomWet,tone,warmth,compressor,nightDry,nightWet,eq,earGains,master,mono,normal};
    }
    function release(){stopAudition();if(!bank)return;try{entry.disconnect(bank.input);}catch{}for(const n of bank.nodes)try{n.disconnect();}catch{}bank=null;}
    function configure(raw) {
      if(disposed)return;prefs=normalize(raw);clearTimeout(timer);timer=0;
      if(prefs.enabled) {
        if(!prefs.surround||prefs.intensity===0)stopAudition();
        bank||=build();const b=bank,p=devices[prefs.device],a=prefs.ambience/100,n=prefs.night/100;
        const tone=[p[0]+prefs.bass*.05-n*3,p[1]+prefs.clarity*.035,p[2]+prefs.detail*.025+prefs.clarity*.015-prefs.warmth*.018];
        const boost=Math.max(prefs.left.reduce((s,v)=>s+Math.max(0,v),0),prefs.right.reduce((s,v)=>s+Math.max(0,v),0))+
          tone.reduce((s,v)=>s+Math.max(0,v),0)+prefs.warmth*.025+20*Math.log10(1+prefs.spread/100*.65)+20*Math.log10(1+a*.25)+n*2+prefs.vocalReduce*.015;
        value(dry.gain,0);value(b.master.gain,Math.pow(10,-boost/20)*.88);
        const wet=prefs.surround?prefs.intensity/100:0;
        value(b.stereo.gain,1-wet);value(b.virtual.gain,.85*wet);
        value(b.levels[1].gain,.4+prefs.center*.012);value(b.levels[5].gain,prefs.sub/50);
        b.rearGains.forEach(g=>value(g.gain,prefs.depth/50));
        geometry(prefs).slice(0,5).forEach((pos,i)=>{const angle=(pos.angle-prefs.yaw)*Math.PI/180;value(b.panners[i].positionX,Math.sin(angle));value(b.panners[i].positionZ,-Math.cos(angle));});
        const side=prefs.spread/100*.65;b.widthGains.forEach((g,i)=>value(g.gain,i<2?1+side/2:-side/2));
        value(b.roomDry.gain,1-a*.25);value(b.roomWet.gain,a*.5);
        const vocal=vocalMatrix(prefs.vocalReduce,prefs.vocalFocus);
        value(b.vocDry.gain,vocal.active?0:1);value(b.vocWet.gain,vocal.active?1:0);
        if(vocal.active)b.vocGains.forEach((g,i)=>value(g.gain,i<2?vocal.same:vocal.cross));
        b.tone.forEach((f,i)=>value(f.gain,tone[i]));value(b.warmth.gain,prefs.warmth*.025);
        value(b.compressor.threshold,-12-n*18);value(b.compressor.ratio,1+n*9);
        value(b.nightDry.gain,n>0?0:1);value(b.nightWet.gain,n>0?Math.pow(10,n*2/20):0);
        b.eq.forEach((chain,side)=>chain.forEach((f,i)=>value(f.gain,(side?prefs.right:prefs.left)[i])));
        value(b.earGains[0].gain,prefs.balance>0?1-prefs.balance/100:1);value(b.earGains[1].gain,prefs.balance<0?1+prefs.balance/100:1);
        value(b.mono.gain,prefs.mono?1:0);value(b.normal.gain,prefs.mono?0:1);
      } else {
        stopAudition();value(dry.gain,1);
        if(bank){value(bank.master.gain,0);if(typeof context.startRendering==='function')release();else timer=setTimeout(()=>{timer=0;if(!prefs.enabled)release();},250);}
      }
      return normalize(prefs);
    }
    function audition(index) {
      if(disposed||!bank||!prefs.enabled||!prefs.surround||!Number.isInteger(index)||index<0||index>5)return false;
      stopAudition();const source=context.createBufferSource(),envelope=context.createGain(),length=Math.round(context.sampleRate*.6),buffer=context.createBuffer(1,length,context.sampleRate),data=buffer.getChannelData(0);
      // Quiet 600 ms burst with a fade at both ends, never an ongoing test oscillator.
      for(let i=0;i<length;i++)data[i]=.05*Math.sin(2*Math.PI*(index===5?70:440)*i/context.sampleRate);
      source.buffer=buffer;source.connect(envelope);envelope.connect(bank.sources[index]);
      const now=context.currentTime;envelope.gain.setValueAtTime(0,now);envelope.gain.linearRampToValueAtTime(1,now+.035);envelope.gain.setValueAtTime(1,now+.45);envelope.gain.linearRampToValueAtTime(0,now+.6);
      const active={source,envelope};probe=active;source.onended=()=>{source.disconnect();envelope.disconnect();if(probe===active)probe=null;};source.start();return true;
    }
    return {input:entry,output,configure,audition,stopAudition,meters:()=>bank?.rms||[],
      inspect:()=>({prefs:normalize(prefs),geometry:geometry(prefs),nodes:bank?.nodes.length||0,panners:bank?.panners.length||0,created,releaseTimer:!!timer,audition:!!probe}),
      dispose(){disposed=true;clearTimeout(timer);timer=0;release();entry.disconnect();dry.disconnect();output.disconnect();}};
  }
  const api={defaults,bands,positions,devices,effectKeys,presets,preset,geometry,normalize,metrics,vocalMatrix,create};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SoundLabCore=api;
})(typeof window==='object'?window:globalThis);

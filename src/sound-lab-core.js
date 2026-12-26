(function(root) {
  'use strict';
  const toneSteps={impact:.05,air:.054};
  const bands = [250, 500, 1000, 2000, 4000, 8000];
  const clamp = (v, a, b, d = 0) => Number.isFinite(Number(v)) ? Math.max(a, Math.min(b, Number(v))) : d;
  const devices = {neutral:[0,0,0], headphones:[0,.15,-.15], speakers:[0,0,0], laptop:[-2,.65,-.25], bluetooth:[-.35,.3,-.15]};
  // Relative sends only. Keep the original mid, per-ear EQ and master
  // gain separate from the reflected centre and the recorded side signal.
  const roomSends = {
    neutral:    {centre:1,   rear:.255, reflection:.121},
    headphones: {centre:.36, rear:.205, reflection:.088},
    speakers:   {centre:.22, rear:.140, reflection:.084},
    laptop:     {centre:.18, rear:.115, reflection:.074}
  };
  // Device tuning is deliberately outside effectKeys. Swapping a song preset
  // must not enable the treatment or copy a headphone calibration to speakers.
  const separationDefaults = Object.freeze({separation:false,frontFocus:76,instrumentSpace:68,bassAnchor:62});
  function separationPlan(p, wet, phones) {
    if (!p.separation || !wet || !(p.frontFocus || p.instrumentSpace || p.bassAnchor)) return null;
    const scale = Math.sqrt(wet) / 100;
    const focus = p.frontFocus * scale, space = p.instrumentSpace * scale;
    const anchor = p.bassAnchor * scale;
    return {
      // Keep the direct centre stable. Only remove some low-mid masking;
      // don't turn the vocal gain up or feed additional copies to the sides.
      body: -1.15 * focus, sideBody: -.55 * focus, duck: -1.85 * focus,
      wall: 1 - .59 * focus, follow: -.91 * focus,
      bass: -10.5 * anchor,
      // Redistribute energy towards earlier L−R cues, away from delayed
      // copies. Preserve the existing room angles and headphones' HRTF.
      lateral: .85 * space * (1 - p.spread / 100),
      rear: 1 + space * (phones ? .85 : .67),
      diffuse: 1 - .42 * space, return: 1 - .73 * space
    };
  }
  const defaults = {...separationDefaults,enabled:false, surround:false, intensity:68, depth:44, width:60, center:50, sub:50, yaw:0,
    ambience:0, diffusion:55, envelope:80, spread:0, impact:0, air:0, bass:0, clarity:0, warmth:0, night:0, vocalReduce:0, vocalFocus:0,
    device:'neutral', detail:0, crossfeed:45, softness:0, levelMatch:true, balance:0, left:bands.map(()=>0), right:bands.map(()=>0), mono:false};
  const effectKeys = ['surround','intensity','depth','width','center','sub','yaw','ambience','diffusion','envelope','impact','air','spread','bass','clarity','warmth','night','vocalReduce','vocalFocus','softness'];
  // Spatial recipes are orthogonal to tone, individual ear EQ and playback gain.
  // Derive selection from the settings so edits, older profiles and undo agree.
  const rooms={
    natural:{label:'自然',note:'近场 · 人声凝聚',field:{intensity:34,width:36,depth:16,diffusion:18}},
    stage:{label:'现场',note:'开阔 · 两侧舒展',field:{intensity:72,width:88,depth:49,diffusion:54}},
    cinema:{label:'影院',note:'纵深 · 后侧环绕',field:{intensity:94,width:72,depth:93,diffusion:88}}
  };
  const roomKeys=Object.keys(rooms.natural.field);
  function roomFor(p){
    return Object.keys(rooms).find(id=>roomKeys.every(k=>rooms[id].field[k]===p[k]))||'custom';
  }
  const positions = [{id:'FL',label:'前左',angle:-30},{id:'C',label:'中置',angle:0},{id:'FR',label:'前右',angle:30},
    {id:'SL',label:'后左',angle:-110},{id:'SR',label:'后右',angle:110},{id:'LFE',label:'低频',angle:180}];
  const presets = {
    studio:{label:'近场录音室',description:'稳定位像 · 轻度空间',surround:true,intensity:45,depth:25,width:45,clarity:15},
    cinema:{label:'私人影院',description:'宽阔包围 · 低频厚度',surround:true,intensity:88,depth:78,width:82,sub:67,bass:21,ambience:22,diffusion:88},
    hall:{label:'音乐厅',description:'舒展反射 · 纵深空间',surround:true,intensity:77,depth:75,width:68,ambience:46,warmth:14},
    vocal:{label:'人声特写',description:'中置聚焦 · 减少掩蔽',surround:true,intensity:55,depth:20,width:40,center:80,clarity:40},
    night:{label:'深夜轻听',description:'收敛响度起伏 · 柔和低频',night:75,clarity:20,warmth:10},
    electronic:{label:'电子脉冲',description:'低频节奏 · 明亮细节',surround:true,intensity:70,depth:45,width:80,bass:55,clarity:30,spread:20},
    acoustic:{label:'原声木色',description:'温润音色 · 自然距离',warmth:45,ambience:20,clarity:10},
    open:{label:'开阔立体声',description:'保留中心 · 拉开两侧',spread:65,clarity:20,ambience:10},
    air:{label:'天际漫游',description:'向外延展 · 声像轻盈',surround:true,intensity:91,depth:82,width:89,ambience:33,spread:16,clarity:12},
    calm:{label:'久听舒缓',description:'柔化齿音 · 保留人声',surround:true,intensity:46,width:50,depth:26,softness:56,warmth:8,center:57},
    unplugged:{label:'木吉他现场',description:'弦音清晰 · 短反射',surround:true,intensity:62,depth:42,width:63,clarity:25,warmth:18,ambience:16},
    speech:{label:'对白清晰',description:'贴近中间 · 轻柔动态',clarity:35,softness:28,vocalFocus:16,night:23},
    velvet:{label:'丝绒女声',description:'贴耳气声 · 柔和齿音',surround:true,intensity:36,width:38,depth:22,center:77,vocalFocus:18,softness:70,air:41,warmth:25},
    deep:{label:'醇厚男声',description:'加强胸腔共鸣 · 低频收紧',surround:true,intensity:53,width:50,depth:32,center:72,vocalFocus:12,warmth:86,clarity:32,impact:-33,air:-18},
    club:{label:'地下舞池',description:'重拍下潜 · 低鼓靠前',surround:true,intensity:78,width:76,depth:39,sub:64,bass:26,impact:86,clarity:25,air:22},
    garage:{label:'车库摇滚',description:'电吉他靠前 · 凸显军鼓',surround:true,intensity:90,width:95,depth:30,clarity:93,impact:47,warmth:27,air:-23},
    blue:{label:'蓝调小馆',description:'低音提琴 · 温暖铜管',surround:true,intensity:68,width:62,depth:46,warmth:80,softness:41,bass:33,air:-50},
    strings:{label:'弦乐浮光',description:'铺开弦群 · 琴弓细节',surround:true,intensity:87,width:92,depth:61,air:62,clarity:27,impact:-40,diffusion:68},
    vault:{label:'穹顶回廊',description:'远处合唱 · 深邃包围',surround:true,intensity:100,width:80,depth:99,diffusion:96,envelope:100,ambience:76,air:24,softness:32},
    surroundSeat:{label:'环场前排',description:'近处主唱 · 环绕和声',surround:true,intensity:100,width:87,depth:87,center:61,diffusion:83,envelope:100,ambience:24,clarity:12,softness:23},
    chamber:{label:'室内弦乐',description:'贴近琴箱 · 分开弦部',surround:true,intensity:77,width:86,depth:37,diffusion:31,envelope:67,warmth:39,air:32,impact:-17},
    ocean:{label:'深海电子',description:'低鼓下潜 · 远处合成器',surround:true,intensity:98,width:82,depth:91,diffusion:97,envelope:91,impact:68,sub:56,softness:38,air:23},
    radio:{label:'午夜电台',description:'小声近听 · 温暖旁白',night:39,vocalFocus:22,softness:53,impact:-12,warmth:42,air:-29},
    piano:{label:'三角钢琴',description:'左手厚实 · 泛音清亮',surround:true,intensity:70,width:78,depth:56,diffusion:45,envelope:57,impact:-24,bass:16,warmth:21,clarity:21,air:46},
    liveBand:{label:'屋顶乐队',description:'左右吉他 · 清脆鼓边',surround:true,intensity:89,width:93,depth:52,diffusion:62,envelope:84,center:56,clarity:44,impact:37,air:12,softness:29},
    tape:{label:'旧磁带',description:'收窄声像 · 暗暖高频',surround:true,intensity:67,width:19,depth:10,warmth:94,air:-86,softness:48,impact:-53,envelope:0}
  };
  function normalize(v = {}) {
    const p = {...defaults, separation:v?.separation===true,enabled:v?.enabled===true, surround:v?.surround===true, mono:v?.mono===true, levelMatch:v?.levelMatch!==false,
      device:Object.hasOwn(devices,v?.device)?v.device:'neutral', balance:clamp(v?.balance,-100,100), yaw:clamp(v?.yaw,-90,90),
      left:bands.map((_,i)=>clamp(v?.left?.[i],-6,6)), right:bands.map((_,i)=>clamp(v?.right?.[i],-6,6))};
    for (const key of ['frontFocus','instrumentSpace','bassAnchor','intensity','depth','width','center','sub','ambience','diffusion','envelope','spread','bass','clarity','warmth','night','detail','vocalReduce','vocalFocus','softness','crossfeed'])
      p[key] = clamp(v?.[key],0,100,defaults[key]);
    for (const key of ['impact','air']) p[key]=clamp(v?.[key],-100,100);
    return p;
  }
  function preset(id) {
    if (!Object.hasOwn(presets,id)) return null;
    const raw = {...defaults, ...presets[id]};
    return Object.fromEntries(effectKeys.map(key=>[key,raw[key]]));
  }
  // Front stays in front and surrounds stay behind. The rear HRTF pair and the diagram share these angles.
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
  const legacyProfiles = {spatial:'air', wide:'open', live:'unplugged', cinema:'cinema', concert:'hall'};
  function route(raw, fx) {
    const p = normalize(raw);
    const current = p.enabled && p.surround && p.intensity > 0;
    const exclusive = current && ['bath','dream'].includes(fx);
    const legacy = Object.hasOwn(legacyProfiles,fx) ? legacyProfiles[fx] : '';
    if (!legacy || current) return {prefs:p, exclusive, replaced:current && !!legacy};
    // Old space presets enter the same circuit. Never add a second room
    // to an active sound field, and never erase the user's saved choices.
    const field = preset(legacy);
    const base = p.enabled ? p : {...defaults, device:p.device, crossfeed:p.crossfeed};
    const space = Object.fromEntries(['surround','intensity','width','depth','center','sub','ambience','diffusion','spread'].map(k=>[k,field[k]]));
    return {prefs:normalize({...base,...(p.enabled ? space : field),enabled:true,separation:false}),exclusive:false,replaced:false,legacy};
  }
  const gainOf = db => Math.pow(10, db / 20);
  const dbOf = x => 20 * Math.log10(Math.max(1e-6, x));
  function plan(raw, rate=48000) {
    const p = normalize(raw), device = devices[p.device];
    const phones = ['headphones','bluetooth'].includes(p.device);
    const speakers = ['speakers','laptop'].includes(p.device);
    const sends=roomSends[phones?'headphones':p.device];
    const wet = p.enabled && p.surround && !p.mono ? p.intensity / 100 : 0;
    const spatial = wet > 0;
    // Measured with Chromium's HRTF panner from 32 through 192 kHz. Its
    // resampled rear impulse builds up gain above 48 kHz. Compensate both
    // feeds into that panner, leaving the front and speaker buses untouched.
    const rearScale=spatial&&phones&&rate>48000?48000/rate:1;
    const room = p.enabled && !p.mono ? p.ambience / 100 : 0;
    const night = p.enabled ? p.night / 100 : 0;
    const vocal = vocalMatrix(p.vocalReduce, p.vocalFocus);
    const depth = p.depth / 100, width = p.width / 100;
    const mid = (vocal.same + vocal.cross) * gainOf(wet * (p.center - 50) * .03);
    const side = vocal.same - vocal.cross;
    // Roll off widening as the rear contribution rises. Otherwise the side
    // shelf and binaural image both amplify the same upper midrange.
    const lateral=(width-.56)*wet;
    const shelf = lateral < 0 ? Math.max(-2.45,lateral*22) : lateral*7.15*(1-.60*depth**2);
    const expand = 3.1 * p.spread / 100 + shelf;
    // Narrow mixes get two quiet, opposite-polarity arrivals. The two
    // cancel on fold-down. Only recorded L-R feeds the rear field.
    const layers=separationPlan(p,wet,phones);
    const amount=wet*(p.envelope/100)**.62*.345*sends.centre*(layers?.wall??1);
    const early=amount*width*(1-depth**2), late=amount*depth**2;
    const tone = [
      ['lowshelf', 145, device[0] + p.bass * .043 - night * 2.3],
      ['peaking', 2150, device[1] + p.clarity * .026, .87],
      ['highshelf', 7100, device[2] + p.detail * .024 + p.clarity * .011 - p.warmth * .021],
      ['peaking', 420, p.warmth * .018, .66],
      ['peaking', 5800, -p.softness * .033, .92],
      ['peaking', 68, p.impact * toneSteps.impact, 1.22],
      ['highshelf', 10000, p.air * toneSteps.air]
    ];
    const ears = [p.left,p.right].map(levels => bands.map((freq,i) =>
      [i === 0 ? 'lowshelf' : i === bands.length-1 ? 'highshelf' : 'peaking', freq, levels[i], 1.12]));
    return {
      phones,speakers,spatial,mode:!spatial?'stereo':phones?'headphones':speakers?'speakers':'natural',
      mid,side,tone,ears,night,expand,early,late,subDb:wet * (p.sub-50) * .046,
      // Loudspeakers already interact in the room. Their side channel stays
      // dry in the bass, with no headphone crossfeed and no HRTF simulation.
      hrtf:spatial && phones, cross:phones ? wet*p.crossfeed*.0026*(1-.67*width) : 0,
      layers, rear:rearScale*wet*depth*sends.rear*(layers?.rear??1),
      space:rearScale*Math.max(room*(phones?.099:.116),wet*depth*p.diffusion/100*sends.reflection*(layers?.return??1)),
      yaw:wet*p.yaw, diffusion:p.diffusion/100*(layers?.diffuse??1),
      rearAngle:geometry(p)[4].angle, width, depth
    };
  }
  const eqFrequencies = [31,62,125,250,500,1000,2000,4000,8000,16000];
  function eqFilters(levels) {
    return eqFrequencies.map((f,i)=>[i===0?'lowshelf':i===9?'highshelf':'peaking',f,clamp(levels?.[i],-12,12),1.08]);
  }
  // Read the same RBJ filters Chromium will process at the actual device rate.
  // Adding positive band values grossly overstates the gain of a series EQ.
  function responseMeter(context) {
    const probe = context.createBiquadFilter();
    const rate = context.sampleRate;
    const frequencies = new Float32Array(129);
    const magnitude = new Float32Array(frequencies.length), phase = new Float32Array(frequencies.length);
    const power = new Float64Array(frequencies.length);
    const weights = new Float64Array(frequencies.length);
    let sum = 0;
    for (let i = 0; i < frequencies.length; i++) {
      const f = 16 * Math.pow(Math.min(21000,rate*.495)/16,i/(frequencies.length-1));
      frequencies[i] = f;
      weights[i] = Math.min(1, (f/145)**1.3, (7200/f)**1.6);
      sum += weights[i];
    }
    function add(filters) {
      for(const [type,frequency,db,q=.72] of filters) {
        if (!db && !['highpass','lowpass'].includes(type)) continue;
        probe.type=type;
        probe.frequency.value = Math.min(frequency, rate*.49);
        probe.gain.value=db;
        probe.Q.value=q;
        probe.getFrequencyResponse(frequencies,magnitude,phase);
        for(let i=0;i<power.length;i++) power[i]*=magnitude[i]*magnitude[i];
      }
    }
    return function measure(p, f, upstream = []) {
      power.fill(1);
      add(upstream);
      if (p.enabled) add(f.tone);
      const common = power.slice();
      const mid = p.enabled ? f.mid : 1;
      const low = p.enabled ? gainOf(Math.max(0,f.subDb)) : 1;
      let peak=0, average=0;
      for (let ch=0;ch<2;ch++){
        power.set(common);
        if (p.enabled) add(f.ears[ch]);
        for (let i=0;i<power.length;i++) {
          const x = Number.isFinite(power[i]) ? power[i] : 1;
          peak=Math.max(peak,x*Math.max(1,mid*mid)*(frequencies[i]<130?low*low:1));
          average+=x*weights[i]/(2*sum);
        }
      }
      const peakDb=Math.max(0,10*Math.log10(Math.max(1,peak)));
      const averageDb=10*Math.log10(Math.max(1e-12,average));
      // The peak guard takes short transients. Volume matching only attenuates,
      // so the quiet parts of a record never trigger automatic amplification.
      const sideReserve = f.layers ? f.layers.lateral * .36 + (f.layers.rear-1) * f.rear : 0;
      const trimDb = sideReserve + Math.max(0, peakDb - 3, p.levelMatch ? averageDb + Math.max(0,dbOf(mid))*.68 : 0);
      return {peakDb,averageDb,trimDb,remainingDb:Math.max(0,peakDb+sideReserve-trimDb)};
    };
  }
  function create(context) {
    const entry=context.createGain(), sum=context.createGain(), dry=context.createGain(), output=context.createGain();
    entry.connect(dry).connect(sum).connect(output);
    const offline = typeof context.startRendering === 'function';
    const measure = responseMeter(context);
    let bank=null, retired=null, timer=0, prefs=normalize(), field=plan(prefs), disposed=false, created=0, probe=null;
    let response = {peakDb:0,averageDb:0,trimDb:0,remainingDb:0};
    function value(param, v, init=false, glide=.023) {
      if(offline || init){ param.value=v; return; }
      const t=context.currentTime;
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
      else param.cancelScheduledValues(t);
      param.setTargetAtTime(v,t,glide);
    }
    const auditions=new Set(), attack=.035, fadeAt=.45, duration=.6;
    function releaseAudition(active) {
      active.source.onended=null;
      active.source.disconnect();
      active.envelope.disconnect();
      auditions.delete(active);
      if(probe===active)probe=null;
    }
    function stopAudition() {
      if(!probe)return;
      const old=probe; probe=null;
      const now=context.currentTime, end=now+.012, age=now-old.start;
      if(end>=old.start+duration)return; // The natural release finishes sooner.
      // Anchor to the scheduled envelope. Before the first audio block
      // gain.value can still be 1, even if the probe has emitted nothing.
      const gain=old.envelope.gain;
      const level=Math.min(1,age/attack,(duration-age)/(duration-fadeAt));
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level,now);
      gain.linearRampToValueAtTime(0,end);
      old.source.stop(end);
    }
    function build(hrtf,speakers) {
      const nodes=[], keep=n=>(nodes.push(n),n);
      const gain=v=>{const n=keep(context.createGain());n.gain.value=v;return n;};
      const filter=(type,freq,db=0,q=.72)=>{
        const n=keep(context.createBiquadFilter());
        n.type=type; n.frequency.value=Math.min(freq, context.sampleRate*.49);
        n.Q.value=q; n.gain.value=db;
        return n;
      };
      const delay=t=>{const d=keep(context.createDelay(.02));d.delayTime.value=t;return d;};
      function feed(from,to,level=1,out=0,input=0) {
        const n=gain(level); from.connect(n,out); n.connect(to,0,input); return n;
      }
      const input=gain(1), master=gain(0), split=keep(context.createChannelSplitter(2));
      input.channelCount=2;input.channelCountMode='explicit';input.channelInterpretation='speakers';
      input.connect(split);
      const mid=gain(1), side=gain(1);
      // Let the stereo downmix form (L+R)/2. Only the inverted right
      // leg needs a separate gain, the side bus applies its own half.
      mid.channelCount=1;mid.channelCountMode='explicit';mid.channelInterpretation='speakers';
      input.connect(mid);split.connect(side,0);feed(split,side,-1,1);
      const sources=positions.map(()=>gain(1));
      const rms=sources.map(s=>{const meter=keep(context.createAnalyser());meter.fftSize=256;s.connect(meter);return meter;});
      const [fl,c,fr,sl,sr,sub]=sources;
      // Analyse only the presence band. A fast, smoothed estimate of
      // |mid| − 0.67 |side| follows centred phrases, ignoring hard-panned
      // instruments. The control signal is not mixed into the audio.
      let layers, frontMid=mid, frontSide=side, wallMid=mid;
      if (field.layers) {
        function shape(curve) {
          const n=keep(context.createWaveShaper());
          n.curve=Float32Array.from({length:1025},(_,i)=>curve(i/512-1));
          return n;
        }
        function detector(source) {
          return source.connect(filter('bandpass',1620,0,.56)).connect(shape(Math.abs));
        }
        const energy=detector(mid).connect(filter('lowpass',10,0,-7));
        feed(detector(side),energy,-.67);
        const envelope=energy.connect(shape(x=>x>0?x/(x+.024):0)).connect(filter('lowpass',16,0,-7));
        const focus=filter('peaking',2050,0,.82);
        const body=filter('peaking',345,0,.81);
        const bass=filter('lowshelf',124);
        const lateral=filter('highshelf',4800);
        const wall=gain(1);
        const duck=gain(0), follow=gain(0);
        envelope.connect(duck).connect(focus.gain);
        envelope.connect(follow).connect(wall.gain);
        frontMid=mid.connect(body);
        frontSide=side.connect(bass).connect(focus).connect(lateral);
        wallMid=mid.connect(wall);
        layers={body,bass,lateral,focus,duck,follow};
      }
      const subShelf=filter('lowshelf',100);
      frontMid.connect(subShelf).connect(c);
      c.connect(fl); c.connect(fr);
      // The sub meter is a tap only. Adding a delayed low-pass copy to the
      // original signal would shift the phase around the crossover.
      c.connect(filter('lowpass',110,0,-3)).connect(sub);
      const width=filter('highshelf',235), directSide=gain(1);
      frontSide.connect(width).connect(directSide);
      const bleed=feed(frontSide.connect(filter('lowpass',655,0,-3)).connect(delay(.00025)),directSide,0);
      // Opposite polarity on the two front channels means these taps
      // create width while the dry vocal is still in the middle. Change
      // the tap gains, never the delays, to avoid pitch sweeps on drag.
      const walls=wallMid.connect(filter('highpass',245,0,-3)).connect(filter('lowpass',6350,0,-3));
      // A second, fixed phase path disperses the near wall over the
      // presence band. On speakers keep the first lateral arrival shorter.
      const sideWall=walls.connect(filter('allpass',hrtf?840:1230,0,.59));
      const early=feed(sideWall.connect(delay(hrtf?.0053:.0038)),directSide,0);
      const late=feed(walls.connect(filter('allpass',590,0,.63)).connect(filter('allpass',2460,0,.78)).connect(delay(hrtf?.0161:.0113)),directSide,0);
      directSide.connect(fl); feed(directSide,fr,-1);
      const panL=gain(1),panR=gain(1),front=keep(context.createChannelMerger(2));
      fl.connect(panL).connect(front,0,0);
      fr.connect(panR).connect(front,0,1);
      const mix=gain(1); front.connect(mix);

      // Rear information comes exclusively from L-R. Reflections are short,
      // attenuated, band-limited and have no feedback path.
      // The dry low end never passes this filter. Speakers already
      // radiate into a room, so send less low midrange to their rear pair.
      const band=frontSide.connect(filter('highpass',hrtf?345:speakers?415:215,0,-4)).connect(filter('lowpass',5900,0,-3));
      // Keep the direct mid and bass out of the room. Two short all-pass
      // chains redistribute phase independently on the left and right.
      // Their short reflections have different arrival times and no feedback.
      // Tone auditions still enter immediately before the output panners.
      const focused=gain(0), diffuse=gain(0), reflections=gain(0);
      band.connect(focused);band.connect(diffuse);band.connect(reflections);
      // The same in-phase side signal used to arrive at the front and
      // the rear together. Separate the rear arrival without moving the
      // original centre or introducing a feedback tail.
      const rearL=focused.connect(filter('allpass',895,0,.64)).connect(delay(hrtf?.0034:.0022));
      const rearR=focused.connect(filter('allpass',1540,0,.64)).connect(delay(hrtf?.0048:.0033));
      rearL.connect(sl);feed(rearR,sr,-1);
      // Keep the diffuse image behind the focused pair. A single fixed
      // delay before the two diffusers preserves pitch while depth changes.
      const distant=hrtf||speakers?diffuse.connect(delay(hrtf?.011:.0075)):diffuse;
      function wall(target,sign,frequencies,arrival){
        let path=distant;
        for(const f of frequencies)path=path.connect(filter('allpass',f,0,.71));
        const bus=sign===1?target:gain(sign);
        path.connect(bus);reflections.connect(delay(arrival)).connect(bus);
        if(bus!==target)bus.connect(target);
      }
      wall(sl,1,[360,1260,3800],hrtf?.0094:.0059);
      wall(sr,-1,[620,2110,5190],hrtf?.0132:.0087);
      const panners = [sl,sr].map(s=>{
        const p=keep(hrtf ? context.createPanner() : context.createStereoPanner());
        if(hrtf){p.panningModel='HRTF';p.distanceModel='inverse';p.rolloffFactor=0;}
        s.connect(p).connect(mix);
        return p;
      });
      const tone = field.tone.map(args=>filter(...args));
      let tail=mix;
      for(const n of tone) tail=tail.connect(n);
      const ears=keep(context.createChannelSplitter(2));
      const nightDry=feed(tail,ears,1);
      const compressor=keep(context.createDynamicsCompressor());
      compressor.attack.value=.012; compressor.release.value=.24; compressor.knee.value=12;
      const nightWet=feed(tail.connect(compressor),ears,0);
      const merge=keep(context.createChannelMerger(2));
      const earGains=[], eq=field.ears.map((specs,i)=>{
        const filters=specs.map(args=>filter(...args));
        // Each branch handles one ear. Declare it before the first render
        // quantum: implicit channel negotiation can mute the right ear
        // for the first 128 frames in Chromium.
        filters[0].channelCount=1;
        filters[0].channelCountMode='explicit';
        ears.connect(filters[0],i);
        for(let j=1;j<filters.length;j++)filters[j-1].connect(filters[j]);
        earGains.push(feed(filters.at(-1),merge,1,0,i));
        return filters;
      });
      const mono=gain(0),normal=gain(1);
      mono.channelCount=1;mono.channelCountMode='explicit';mono.channelInterpretation='speakers';
      merge.connect(normal).connect(master); merge.connect(mono).connect(master);
      master.connect(sum); entry.connect(input);
      created++;
      return {nodes,input,master,hrtf,speakers,layers,mid,side,panL,panR,subShelf,width,bleed,early,late,focused,diffuse,reflections,rms,
        audition:[fl,c,fr,sl,sr,c],panners,tone,eq,earGains,mono,normal,nightDry,nightWet,compressor};
    }
    function release(b){
      if(!b)return;
      try{entry.disconnect(b.input);}catch{}
      for(const n of b.nodes)try{n.disconnect();}catch{}
    }
    function retire(){
      stopAudition();
      if(!bank)return;
      if(retired) {clearTimeout(timer);release(retired);retired=null;}
      const b=bank; bank=null;
      if(offline){release(b);return;}
      value(b.master.gain,0);
      retired=b;
      timer=setTimeout(()=>{timer=0;release(retired);retired=null;},210);
    }
    function configure(raw, upstream=[]) {
      if(disposed)return;
      prefs=normalize(raw); field=plan(prefs,context.sampleRate);
      const f=field, p=prefs;
      response=measure(p,f,upstream);
      value(output.gain,gainOf(-response.trimDb),false,.018);
      const matches=b=>b && f.hrtf===b.hrtf && f.speakers===b.speakers && !!f.layers===!!b.layers;
      // Rapid A/B toggles can return to a still-fading branch. Resume that
      // branch in place instead of discarding its tail or restarting HRTF.
      if (!p.enabled || !matches(bank)) {
        const reuse=p.enabled && matches(retired) ? retired : null;
        if(reuse){clearTimeout(timer);retired=null;timer=0;}
        retire();
        if(reuse){bank=reuse;value(bank.master.gain,1);}
      }
      value(dry.gain,p.enabled?0:1);
      if (!p.enabled)return normalize(p);
      if (!f.spatial)stopAudition();
      const init=!bank;
      bank ||= build(f.hrtf,f.speakers);
      const b=bank;
      const set=(param,v)=>value(param,v,init);
      set(b.mid.gain,f.mid); set(b.side.gain,.5*f.side);
      if (b.layers) {
        const l=b.layers, shape=f.layers;
        set(l.body.gain,shape.body);set(l.bass.gain,shape.bass);
        set(l.focus.gain,shape.sideBody);set(l.duck.gain,shape.duck);
        set(l.follow.gain,shape.follow);set(l.lateral.gain,shape.lateral);
      }
      set(b.subShelf.gain,f.subDb);
      set(b.early.gain,f.early);set(b.late.gain,f.late);
      set(b.width.gain,f.expand);set(b.bleed.gain,-f.cross);
      set(b.focused.gain,f.rear*(1-f.diffusion));set(b.diffuse.gain,f.rear*f.diffusion);
      set(b.reflections.gain,f.space);
      const turn=Math.sin(f.yaw*Math.PI/180);
      set(b.panL.gain,1+Math.min(0,turn)*.25);
      set(b.panR.gain,1-Math.max(0,turn)*.25);
      b.panners.forEach((node,i)=>{
        const a=((i===0?-1:1)*f.rearAngle-f.yaw)*Math.PI/180;
        if(b.hrtf){set(node.positionX,Math.sin(a));set(node.positionZ,-Math.cos(a));}
        else set(node.pan,Math.sin(a));
      });
      b.tone.forEach((n,i)=>set(n.gain,f.tone[i][2]));
      b.eq.forEach((chain,j)=>chain.forEach((n,i)=>set(n.gain,f.ears[j][i][2])));
      set(b.compressor.threshold,-13-f.night*16);set(b.compressor.ratio,1+f.night*6);
      set(b.nightDry.gain,f.night>0?0:1);
      set(b.nightWet.gain,f.night>0?gainOf(-f.night*3):0);
      set(b.earGains[0].gain,p.balance>0?1-p.balance/100:1);
      set(b.earGains[1].gain,p.balance<0?1+p.balance/100:1);
      set(b.mono.gain,p.mono?1:0); set(b.normal.gain,p.mono?0:1);
      if(init)value(b.master.gain,1);
      return normalize(p);
    }
    function audition(index) {
      if(disposed||!bank||!field.spatial||!Number.isInteger(index)||index<0||index>5)return false;
      stopAudition();
      const source=context.createBufferSource(), envelope=context.createGain();
      const length=Math.round(context.sampleRate*duration);
      const buffer=context.createBuffer(1,length,context.sampleRate),data=buffer.getChannelData(0);
      for(let i=0;i<length;i++){
        const phase=2*Math.PI*i/context.sampleRate;
        data[i]=index===5?.045*Math.sin(phase*70):.032*Math.sin(phase*440)+.012*Math.sin(phase*880)+.006*Math.sin(phase*1870);
      }
      source.buffer=buffer;source.connect(envelope).connect(bank.audition[index]);
      const now=context.currentTime;
      envelope.gain.setValueAtTime(0,now);envelope.gain.linearRampToValueAtTime(1,now+attack);
      envelope.gain.setValueAtTime(1,now+fadeAt);envelope.gain.linearRampToValueAtTime(0,now+duration);
      const active={source,envelope,start:now};probe=active;
      auditions.add(active);
      source.onended=()=>releaseAudition(active);
      source.start(now);return true;
    }
    return {input:entry,output,configure,audition,stopAudition,meters:()=>bank?.rms||[],
      inspect:()=>({prefs:normalize(prefs),geometry:geometry(prefs),nodes:bank?.nodes.length||0,
        panners:bank?.hrtf?2:0,mode:field.mode,layers:field.layers&&{...field.layers},cross:field.cross,rear:field.rear,early:field.early,late:field.late,room:roomFor(prefs),diffusion:field.diffusion,
        ...response,created,releaseTimer:!!timer,audition:!!probe}),
      dispose(){disposed=true;clearTimeout(timer);timer=0;
        for(const active of auditions){
          try{active.source.stop();}catch{}
          releaseAudition(active);
        }
        release(bank);release(retired);
        bank=retired=null;entry.disconnect();dry.disconnect();sum.disconnect();output.disconnect();}
    };
  }
  const api={defaults,separationDefaults,bands,toneSteps,positions,devices,effectKeys,rooms,roomFor,presets,preset,geometry,normalize,metrics,
    vocalMatrix,legacyProfiles,route,plan,eqFrequencies,eqFilters,responseMeter,create};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SoundLabCore=api;
})(typeof window==='object'?window:globalThis);

/* One bounded canvas, driven by the existing presentation clock. No audio or RAF. */
(function(root){
  'use strict';
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(n)?n:a));
  const smooth=n=>{n=clamp(n);return n*n*(3-2*n);};
  const follow=(a,b,dt,tau)=>a+(b-a)*(1-Math.exp(-clamp(dt,0,.1)/tau));
  const hash=s=>Array.from(String(s)).reduce((n,c)=>(Math.imul(n,31)+c.codePointAt(0))>>>0,17);
  const segmentsCache=new Map();
  const field=typeof module!=='undefined'&&module.exports?require('./resonance-field'):root.ResonanceField;
  function streaks(time=0,energy=0,detail=1){
    const result=[],t=Number.isFinite(time)?time:0,count=Math.min(field.seeds.length,Math.round(96*clamp(detail,0,2.1)));
    for(let i=0;i<count;i++){
      const s=field.seeds[i],z=((s.z+t*(.055+s.rate*.075))%1+1)%1,angle=s.phase+Math.sin(t*.17+s.phase*1.9)*.19;
      const p=z*z,tail=Math.max(0,z-.012-s.z*.019)**2,dx=Math.cos(angle)*.88,dy=Math.sin(angle),curl=Math.sin(t*.11+s.phase)*.025;
      const flow=field.flow(i,t),alpha=Math.sin(z*Math.PI)**1.6*(.2+clamp(energy)*.24)*flow.twinkle;
      result.push({x:.56+dx*p+curl,y:.49+dy*p,fromX:.56+dx*tail+curl,fromY:.49+dy*tail,width:.55+z*(.8+s.z),alpha,color:i%3,glint:i%13===0&&z>.35});
    }return result;
  }
  function rgb(h,s,l){
    h=((h%360)+360)%360/360;
    const f=n=>{const k=(n+h*12)%12;return Math.round(255*(l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1))));};
    return [f(0),f(8),f(4)];
  }
  function dominant(pixels,seed=''){
    const bins=Array.from({length:24},()=>({weight:0,hue:0}));
    for(let i=0;i+3<pixels.length;i+=4){
      const r=pixels[i]/255,g=pixels[i+1]/255,b=pixels[i+2]/255,max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
      if(pixels[i+3]<128||d<.12||l<.12||l>.88)continue;
      let h=(max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4)*60;
      const weight=d*(1-Math.abs(l-.5));const bin=bins[Math.floor(h/15)%24];bin.weight+=weight;bin.hue+=h*weight;
    }
    const best=bins.reduce((a,b)=>a.weight>=b.weight?a:b);
    return best.weight?best.hue/best.weight:hash(seed)%360;
  }
  function palette(name='cover',hue=270,shift=0){
    const h={boreal:168,sunset:22,iris:265}[name]??hue;
    const hues={boreal:[168,220,306],sunset:[22,328,198],iris:[265,323,43]}[name]||[h,h+70,h+190];
    return [rgb(hues[0]+shift,.82,.58),rgb(hues[1]+shift,.87,.61),rgb(hues[2]+shift,.8,.6)];
  }
  function glyphs(line,time,next,reduced=false){
    const text=line?.text||'';let segments=segmentsCache.get(text);
    if(!segments){segments=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)].map(x=>x.segment):Array.from(text);if(segmentsCache.size>=128)segmentsCache.delete(segmentsCache.keys().next().value);segmentsCache.set(text,segments);}
    const timed=Array.isArray(line?.words)&&line.words.length>0&&line.words.map(w=>w.text).join('')===text&&line.words.every(w=>Number.isFinite(w.startTime)&&Number.isFinite(w.endTime)&&w.endTime>=w.startTime);
    const duration=Math.max(.08,(next?.t??((line?.t||0)+6))-(line?.t||0));
    let word=0,offset=0;
    const states=segments.map((text,i)=>{
      let start=(line?.t||0)+i/Math.max(1,segments.length)*Math.min(1.65,duration*.48),span=Math.min(.42,duration*.22);
      if(timed){
        while(word+1<line.words.length&&offset>=line.words[word].text.length){offset-=line.words[word].text.length;word++;}
        const w=line.words[word];start=w.startTime;span=Math.min(.42,Math.max(.08,w.endTime-w.startTime));offset+=text.length;
      }
      const p=reduced?1:smooth((time-start)/Math.max(.015,span)),glow=reduced?0:p*(1-smooth((time-start-span-.12)/.85));
      return {text,alpha:p,blur:(1-p)*5,y:(1-p)*5,glow};
    });
    return {states,timed:!!timed,label:timed?'逐词同步':'入场动画'};
  }
  // A folded spectral ribbon in real 3D, projected into one bounded canvas.
  function ribbonLight(target,normal){
    const [x,y,z]=normal,len=Math.hypot(x,y,z)||1;
    const key=Math.abs((-.40*x-.51*y+.74*z)/len);
    const bounce=Math.abs((.76*x+.21*y-.61*z)/len);
    const rim=Math.pow(1-Math.min(1,Math.abs(z/len)),3);
    target.shade=.22+key*.58+bounce*.13;
    target.specular=Math.pow(key,21)*.58+rim*.12;
  }
  // Fixed tessellation makes cost independent of window size and song length.
  function ribbonMesh(time=0,drive=0){
    const faces=[],rows=[],nu=112,nv=7,t=Number.isFinite(time)?time:0,e=clamp(drive);
    const ax=.65+Math.sin(t*.39)*.38,ay=.38+Math.sin(t*.31+.5)*.42,az=Math.sin(t*.23)*.32;
    const cx=Math.cos(ax),sx=Math.sin(ax),cy=Math.cos(ay),sy=Math.sin(ay),cz=Math.cos(az),sz=Math.sin(az);
    for(let i=0;i<=nu;i++){
      const u=i/nu*Math.PI*2,cu=Math.cos(u),su=Math.sin(u),twist=u*1.5+t*.26,radius=1.05+Math.sin(u*3+t*.43)*(.07+e*.04),row=[];
      for(let j=0;j<=nv;j++){
        const v=(j/nv-.5)*(.62+e*.13),r=radius+v*Math.cos(twist);
        const x=r*cu,y=r*su,z=v*Math.sin(twist)+Math.sin(u*2+t*.41)*.24;
        const y1=y*cx-z*sx,z1=y*sx+z*cx,x2=x*cy+z1*sy,z2=-x*sy+z1*cy;
        const x3=x2*cz-y1*sz,y3=x2*sz+y1*cz,p=3.3/(3.3+z2);
        row.push({x:x3*p,y:y3*p,z:z2,raw:[x3,y3,z2]});
      }rows.push(row);
    }
    for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){
      const a=rows[Math.max(0,i-1)][j].raw,b=rows[Math.min(nu,i+1)][j].raw,c=rows[i][Math.max(0,j-1)].raw,d=rows[i][Math.min(nv,j+1)].raw;
      const u=b.map((v,k)=>v-a[k]),v=d.map((v,k)=>v-c[k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      ribbonLight(rows[i][j],n);rows[i][j].tone=i/nu;
    }
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
      const points=[rows[i][j],rows[i+1][j],rows[i+1][j+1],rows[i][j+1]],a=points[0].raw,b=points[1].raw,c=points[3].raw;
      const u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      const face={points,z:points.reduce((s,p)=>s+p.z,0)/4,tone:i/nu,edge:j===0||j===nv-1};
      ribbonLight(face,n);faces.push(face);
    }
    return faces.sort((a,b)=>b.z-a.z);
  }
  function cameraMotion(time=0,impact=1.15,reduced=false){
    const s=reduced?0:clamp(impact,0,1.7),t=Number.isFinite(time)?time:0;
    if(!s)return{x:0,y:0,roll:0,scale:1};
    return {x:Math.sin(t*.73)*.015*s,y:Math.sin(t*.91+.4)*.014*s,roll:Math.sin(t*.59)*1.15*s,scale:1+(Math.sin(t*.83)*.014+.02)*s};
  }
  function createDynamics(){
    let level=0,pulse=0,phase=0,event=-1,track='',clock=null;const waves=[];
    function reset(){pulse=0;waves.length=0;event=-1;clock=null;}
    function step(p){
      const dt=clamp(p.dt,0,.1),impact=clamp(p.impact??1.15,.35,1.7);
      const jumped=clock!==null&&Math.abs((p.time||0)-clock)>Math.max(.4,dt*4);
      if(track!==p.track||jumped){reset();track=p.track;level=0;}
      clock=p.time||0;
      if(p.reduced){reset();level=0;return{level,pulse,phase:0,waves:[],impact};}
      if(!p.paused){
        level=follow(level,clamp(Math.sqrt(clamp(p.energy))*2.1),dt,.55);
        phase+=dt*(.8+level*.8)*(.65+impact*.3);
        pulse*=Math.exp(-dt/.28);
        for(const w of waves)w.age+=dt;
        while(waves.length&&waves[0].age>1.2)waves.shift();
        if(p.sequence!==undefined&&event!==p.sequence){
          if(event>=0&&p.sequence>event&&p.onset>.02){pulse=Math.max(pulse,clamp(p.onset));if(waves.length===4)waves.shift();waves.push({age:0,power:clamp(p.onset)});}
          event=p.sequence;
        }
      }
      return {level,pulse,phase,waves:waves.map(w=>({...w})),impact};
    }
    return {step,reset};
  }
  const api={clamp,follow,dominant,palette,glyphs,ribbonMesh,cameraMotion,createDynamics,streaks};
  if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
  let canvas,ctx,meshCanvas,gl,gpu,observer,fade,meshFade,dirty=true,active=false,blending=false,last=0,lastPaint=-Infinity,painted=0,hue=270,artKey='',artSource='fallback',sampleKey='',colors=null,target=null,paletteKey='',lastLight=null,lastReduced=null,lastImpact=null,lastDetail=null,motion={level:0,pulse:0,phase:0,waves:[],impact:1.15},faceCount=0;
  let lastLighting='';
  const vertices=new Float32Array(112*7*6*6);
  const dynamics=createDynamics();
  const css=c=>`rgb(${c.map(Math.round).join(',')})`;
  const rgba=(c,a)=>`rgba(${c.map(Math.round).join(',')},${clamp(a)})`;
  function initGPU(){
    try{
      gl=meshCanvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:false});if(!gl)return;
      const shaders=[];for(const[type,source]of [[gl.VERTEX_SHADER,'attribute vec2 position;attribute vec4 color;varying vec4 pigment;void main(){gl_Position=vec4(position,0.,1.);pigment=color;}'],[gl.FRAGMENT_SHADER,'precision mediump float;varying vec4 pigment;uniform vec2 resolution;void main(){vec2 p=gl_FragCoord.xy/resolution;float aperture=1.-smoothstep(.05,.25,length((p-vec2(.56,.51))*vec2(resolution.x/resolution.y,1.)));gl_FragColor=vec4(pigment.rgb,pigment.a*(1.-aperture*.35));}']]){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('Stage shader compilation');shaders.push(s);}
      const program=gl.createProgram();shaders.forEach(s=>gl.attachShader(program,s));gl.linkProgram(program);shaders.forEach(s=>gl.deleteShader(s));if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Stage shader link');
      gpu={program,buffer:gl.createBuffer(),position:gl.getAttribLocation(program,'position'),color:gl.getAttribLocation(program,'color'),resolution:gl.getUniformLocation(program,'resolution')};
    }catch{gl=null;gpu=null;}
    dirty=true;
  }
  function pigment(p,time,light){
    const hue=p.tone*3+time*.16,k=Math.floor(hue)%3,q=hue-Math.floor(hue),shade=light?.66+p.shade*.25:p.shade;
    return colors[k].map((v,j)=>{v+=(colors[(k+1)%3][j]-v)*q;return clamp(v*shade+(255-v)*p.specular,0,255);});
  }
  function drawGPU(faces,t,light,w,h,cx,cy,size){
    let n=0;for(const f of faces)for(const i of [0,1,2,0,2,3]){const p=f.points[i],color=pigment(p,t,light);vertices[n++]=(cx+p.x*size)/w*2-1;vertices[n++]=1-(cy+p.y*size*.82)/h*2;for(const c of color)vertices[n++]=c/255;vertices[n++]=light?.9:.96;}
    if(meshCanvas.width!==w||meshCanvas.height!==h){meshCanvas.width=w;meshCanvas.height=h;}
    gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(gpu.program);gl.bindBuffer(gl.ARRAY_BUFFER,gpu.buffer);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(gpu.position);gl.vertexAttribPointer(gpu.position,2,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(gpu.color);gl.vertexAttribPointer(gpu.color,4,gl.FLOAT,false,24,8);gl.uniform2f(gpu.resolution,w,h);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.drawArrays(gl.TRIANGLES,0,n/6);
  }
  function mount(host){
    if(canvas)return;
    canvas=document.createElement('canvas');canvas.id='auroraStageField';canvas.hidden=true;canvas.setAttribute('aria-hidden','true');host.prepend(canvas);ctx=canvas.getContext('2d',{alpha:false});
    meshCanvas=document.createElement('canvas');meshCanvas.id='spectrumMesh';meshCanvas.hidden=true;meshCanvas.setAttribute('aria-hidden','true');canvas.after(meshCanvas);initGPU();
    meshCanvas.addEventListener('webglcontextlost',e=>{e.preventDefault();gpu=null;gl=null;dirty=true;});meshCanvas.addEventListener('webglcontextrestored',initGPU);
    observer=new ResizeObserver(()=>{dirty=true;});observer.observe(host);
    const image=document.querySelector('#stageRecordArt');image?.addEventListener('load',()=>{sampleKey='';dirty=true;});
    addEventListener('ripple:appearance',()=>{dirty=true;});
    addEventListener('unload',()=>{observer?.disconnect();fade?.cancel();meshFade?.cancel();if(gl&&gpu){gl.deleteBuffer(gpu.buffer);gl.deleteProgram(gpu.program);}gpu=null;gl=null;},{once:true});
  }
  function sync(on,reduced=false){
    on=!!on;if(active===on){if(reduced&&(fade||meshFade)){fade?.cancel();meshFade?.cancel();fade=meshFade=null;canvas.hidden=meshCanvas.hidden=!active;canvas.style.opacity=meshCanvas.style.opacity=active?'1':'0';}return;}
    const opacity=canvas?.hidden?0:Number(getComputedStyle(canvas).opacity);fade?.cancel();meshFade?.cancel();active=on;
    if(!canvas)return;
    canvas.hidden=meshCanvas.hidden=false;canvas.style.opacity=meshCanvas.style.opacity=on?'1':'0';
    if(reduced){canvas.hidden=meshCanvas.hidden=!on;}else{
      const task=canvas.animate([{opacity},{opacity:on?1:0}],{duration:480,easing:'cubic-bezier(.22,1,.36,1)'});fade=task;
      meshFade=meshCanvas.animate([{opacity},{opacity:on?1:0}],{duration:480,easing:'cubic-bezier(.22,1,.36,1)'});
      const meshTask=meshFade;meshTask.finished.then(()=>{if(meshFade===meshTask)meshFade=null;}).catch(()=>{});
      task.finished.then(()=>{if(fade===task){fade=null;canvas.hidden=meshCanvas.hidden=!active;}}).catch(()=>{});
    }
    if(!active){last=0;lastPaint=-Infinity;}else dirty=true;
  }
  function sample(image,key){
    if(artKey!==key){artKey=key;hue=hash(key)%360;artSource='fallback';sampleKey='';}
    if(!image?.complete||!image.naturalWidth||image.getAttribute('src')!==key.split('\n').at(-1)||sampleKey===key)return;
    sampleKey=key;
    try{const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(image,0,0,32,32);hue=dominant(x.getImageData(0,0,32,32).data,key);artSource='cover';}catch{artSource='fallback';}
  }
  function render(p){
    if(!active||!canvas||!ctx||p.hidden)return;
    const now=p.now,dt=last?clamp((now-last)/1000,0,.1):0;last=now;
    const light=p.light,reduced=!!p.reduced,paused=!!p.paused;
    sample(p.image,p.artKey||'');
    const shift=p.hue||0,pk=[p.palette||'cover',hue,shift].join('|');
    if(pk!==paletteKey){paletteKey=pk;target=palette(p.palette,hue,shift);dirty=true;}
    if(!colors)colors=target.map(c=>[...c]);
    const settling=colors.some((c,i)=>c.some((v,j)=>Math.abs(v-target[i][j])>.35));
    blending=settling&&!reduced;
    colors=colors.map((c,i)=>c.map((v,j)=>reduced?target[i][j]:follow(v,target[i][j],dt,1.4)));
    const level=clamp(p.level??1,0,1.3),glow=clamp(p.glow??.6);
    const lighting=level+'|'+glow;
    motion=dynamics.step({dt,energy:p.energy||0,onset:p.onset||0,sequence:p.sequence,track:p.track||'',time:p.time||0,paused,reduced,impact:(p.impact??1.15)*level});
    const impact=motion.impact,energy=motion.level,pulse=motion.pulse;
    const detail=clamp(p.detail??1,0,2.1),change=dirty||lastLight!==light||lastReduced!==reduced||lastImpact!==impact||lastDetail!==detail||lastLighting!==lighting;
    if(!change&&(reduced||paused&&!settling||now-lastPaint<1000/(p.fps||60)-1))return;
    const begin=performance.now();
    if(dirty){const w=canvas.clientWidth,h=canvas.clientHeight,scale=Math.min(1.25,Math.sqrt(1000000/Math.max(1,w*h)));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));dirty=false;}
    lastLight=light;lastReduced=reduced;lastImpact=impact;lastDetail=detail;lastLighting=lighting;lastPaint=now;
    const w=canvas.width,h=canvas.height,t=reduced?1.4:motion.phase,cx=w*.56,cy=h*.49,size=Math.min(w*.36,h*.52)*(1+pulse*.045*impact);
    ctx.globalCompositeOperation='source-over';ctx.fillStyle=light?'#f4f1e9':'#080b16';ctx.fillRect(0,0,w,h);
    // Saturated light lives around the sculpture, leaving an open lyric aperture.
    for(let i=0;i<3;i++){
      const x=w*(.12+i*.39+Math.sin(t*.42+i*2)*.13),y=h*(.5+Math.cos(t*.36+i*2.4)*.35),r=Math.max(w,h)*.59;
      const lit=(.38+glow)*(.56+.44*level),g=ctx.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,rgba(colors[i],(light?.36:.43)*lit));g.addColorStop(.38,rgba(colors[i],(light?.15:.13)*lit));g.addColorStop(1,rgba(colors[i],0));ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    }
    // Depth streaks travel towards the viewer. They are decorative, not fake beats.
    for(const dot of streaks(t,energy,detail)){
      const x=dot.x*w,y=dot.y*h;
      ctx.beginPath();ctx.moveTo(dot.fromX*w,dot.fromY*h);ctx.lineTo(x,y);ctx.lineWidth=dot.width;ctx.strokeStyle=rgba(colors[dot.color],dot.alpha);ctx.stroke();
      if(dot.glint){ctx.beginPath();ctx.moveTo(x-2.5,y);ctx.lineTo(x+2.5,y);ctx.moveTo(x,y-2.5);ctx.lineTo(x,y+2.5);ctx.strokeStyle=rgba(colors[dot.color],dot.alpha*.7);ctx.lineWidth=.7;ctx.stroke();}
    }
    const halo=ctx.createRadialGradient(cx,cy,size*.45,cx,cy,size*1.55);halo.addColorStop(0,rgba(colors[0],0));halo.addColorStop(.36,rgba(colors[0],(light?.05:.14)*glow*1.6));halo.addColorStop(.62,rgba(colors[1],(light?.1:.12)*glow*1.6));halo.addColorStop(1,rgba(colors[1],0));ctx.fillStyle=halo;ctx.fillRect(0,0,w,h);
    const faces=ribbonMesh(t,energy);faceCount=faces.length;
    if(gl&&gpu)drawGPU(faces,t,light,w,h,cx,cy,size);
    else for(const f of faces){
      const hue=f.tone*3+t*.16,k=Math.floor(hue)%3,q=hue-Math.floor(hue),color=colors[k].map((v,j)=>v+(colors[(k+1)%3][j]-v)*q),shine=f.specular;
      const shade=light?.66+f.shade*.25:f.shade;
      const lit=color.map(v=>clamp(v*shade+(255-v)*shine,0,255));
      ctx.beginPath();f.points.forEach((p,i)=>{const x=cx+p.x*size,y=cy+p.y*size*.82;(i?ctx.lineTo:ctx.moveTo).call(ctx,x,y);});ctx.closePath();
      ctx.fillStyle=rgba(lit,light?.88:.95);ctx.fill();
      // Hairline joins prevent transparent tessellation seams; edge highlights
      // trace the folds instead of applying a costly blur to every face.
      ctx.strokeStyle=rgba(lit,.6);ctx.lineWidth=.7;ctx.stroke();
      if(f.edge&&shine>.15){ctx.strokeStyle=rgba([235,244,255],shine*.48);ctx.lineWidth=1.15;ctx.stroke();}
    }
    // Actual detected onsets launch bounded expanding light waves, never a flash.
    for(const wave of motion.waves){
      const life=wave.age/1.2,r=size*(.25+life*1.65),a=(1-life)**2*wave.power*.48*impact*glow;
      ctx.beginPath();ctx.ellipse(cx,cy,r,r*.72,Math.sin(t*.2)*.2,0,Math.PI*2);ctx.strokeStyle=rgba(colors[1],a);ctx.lineWidth=(2+wave.power*5)*(1-life);ctx.stroke();
    }
    // A local veil protects only the words, not the whole colourful scene.
    const safe=ctx.createRadialGradient(cx,cy,h*.045,cx,cy,size*.85);
    safe.addColorStop(0,light?'rgba(244,241,233,.94)':'rgba(8,11,22,.9)');safe.addColorStop(.45,light?'rgba(244,241,233,.65)':'rgba(8,11,22,.55)');safe.addColorStop(1,light?'rgba(244,241,233,0)':'rgba(8,11,22,0)');ctx.fillStyle=safe;ctx.fillRect(0,0,w,h);
    const stage=p.stage;if(stage){stage.style.setProperty('--aurora-a',css(colors[0]));stage.style.setProperty('--aurora-b',css(colors[1]));stage.style.setProperty('--aurora-c',css(colors[2]));stage.dataset.auroraTiming=p.timed?'words':'entrance';}
    painted++;api.costMs=performance.now()-begin;
  }
  Object.assign(api,{mount,sync,render,animating:()=>active&&blending,inspect:()=>({active,painted,blending,width:canvas?.width||0,height:canvas?.height||0,energy:motion.level,pulse:motion.pulse,phase:motion.phase,faces:faceCount,renderer:gl&&gpu?'webgl':'canvas',waves:motion.waves.length,impact:motion.impact,artSource,palette:paletteKey,colors:colors?.map(c=>[...c]),costMs:api.costMs||0,ownRaf:false})});
  root.AuroraStage=api;
})(typeof window!=='undefined'?window:globalThis);

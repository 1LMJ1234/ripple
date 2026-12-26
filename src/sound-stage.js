(() => {
  'use strict';
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const motion=()=>typeof motionAllowed==='function'&&motionAllowed();
  // Share the acoustic silhouette between the compact player and the lab.
  function roomMark(key){
    const stage=key==='stage',cinema=key==='cinema';
    const ring=(i)=>{
      const r=i/6,rx=(stage?9:6)+r*(stage?26:cinema?19:16),ry=(cinema?5:3)+r*(cinema?14:stage?7:9);
      const y=cinema?23:stage?22:24+r*2;
      const turn=(cinema?14:stage?-4:0)*(2*r-1);
      return '<ellipse cx="38" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" opacity="'+(.86-r*.63)+'" transform="rotate('+turn+' 38 23)"/>';
    };
    return '<svg class="sound-room-mark" viewBox="0 0 76 46" fill="none" stroke="currentColor" stroke-width="1.1" aria-hidden="true">'+
      Array.from({length:7},(_,i)=>ring(i)).join('')+
      (stage?'<path d="M5 23Q21 7 38 22T71 23" opacity=".64"/>':cinema?'<ellipse cx="38" cy="23" rx="32" ry="7" transform="rotate(-24 38 23)" opacity=".58"/>':'')+
      '<circle cx="38" cy="23" r="2.4" fill="currentColor"/></svg>';
  }
  function drawPresets(dialog){
    const svgNs='http://www.w3.org/2000/svg';
    const palette=['#cb7a97','#eb8837','#7f86da','#8871cd','#4895c1','#b37e57','#b37d65','#3f9cae','#4b8a99','#cb6540',
      '#b56796','#658bc7','#a87441','#429c9c','#488a8b','#8f7ccd','#6979dd','#368bbd','#349781','#7186d0','#bb87a6','#e2ad70','#64b6c4','#8d8bdc','#bd795a','#7698cc'];
    for(const [index,b] of [...dialog.querySelectorAll('[data-sound-preset]')].entries()){
      const svg=document.createElementNS(svgNs,'svg');
      svg.setAttribute('viewBox','0 0 130 64');svg.classList.add('sound-preset-mark');svg.setAttribute('aria-hidden','true');
      b.style.setProperty('--tint',palette[index]);
      const p=SoundLabCore.preset(b.dataset.soundPreset);
      for(let i=0;i<12;i++){
        const path=document.createElementNS(svgNs,'path');
        const freq=1.4+p.depth/92+p.clarity/38+index*.14;
        let line='M0 32';
        for(let x=0;x<=64;x++){
          const f=x/64,span=Math.sin(Math.PI*f);
          const phase=f*freq*Math.PI-i*(.11+p.width/490)+index*.35;
          const amp=6+p.intensity*.075+p.spread*.08+p.ambience*.09+Math.abs(p.impact)*.07;
          const y=32+span*(Math.sin(phase)*amp+Math.sin(phase*1.8)*4+i*1.5-8);
          line+=' L'+(2*x)+' '+y.toFixed(2);
        }
        path.setAttribute('d',line);path.setAttribute('opacity',String(.18+i*.047));svg.append(path);
      }
      b.append(svg);
    }
  }
  function mount(dialog,get,set) {
    drawPresets(dialog);
    const svg=dialog.querySelector('.sound-field'),room=svg.parentElement;
    const hint=room.querySelector('.sound-drag-note'),hintText=hint.textContent;
    const orbits=svg.querySelector('.sound-orbits'),spokes=svg.querySelector('.sound-spokes');
    const element=(name,parent,attrs)=>{
      const n=document.createElementNS(svg.namespaceURI,name);
      for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value);
      parent.append(n);
      return n;
    };
    const defs=svg.querySelector('defs');
    const halo=element('radialGradient',defs,{id:'soundCenterHalo'});
    element('stop',halo,{offset:0,'stop-color':'currentColor','stop-opacity':.88});
    element('stop',halo,{offset:1,'stop-color':'currentColor','stop-opacity':0});
    const ribbon=element('linearGradient',defs,{id:'soundRibbon',gradientUnits:'userSpaceOnUse',x1:168,x2:460,y1:0,y2:0});
    for(const [offset,color] of [[0,'var(--space-tint)'],[.48,'var(--space-ink)'],[1,'var(--space-tint)']]){
      element('stop',ribbon,{offset,'stop-color':color});
    }
    const waves=Array.from({length:15},(_,i)=>element('ellipse',orbits,
      {cx:300,cy:155,rx:64+i*11,ry:36+i*5.8,stroke:'url(#soundOrbit)',opacity:.18}));
    const wings=element('g',orbits,{class:'sound-channel-waves'});
    const signals=[-1,1].map(sign=>{
      const group=element('g',wings,{transform:'translate(300 155) scale('+sign+' 1)'});
      return Array.from({length:7},(_,i)=>element('path',group,{
        stroke:'url(#soundRibbon)','stroke-width':i===0?2.1:1.1,opacity:i===0?.94:.41-i*.036
      }));
    });
    // Both wings use the live front-channel signal. Secondary lines follow the
    // same samples with small offsets, all within the existing meter frames.
    function waveforms(t,values,buffers){
      for(let ch=0;ch<2;ch++){
        const samples=buffers?.[ch*2],level=values[ch*2];
        for(let j=0;j<signals[ch].length;j++){
          let d='M168 0';
          for(let x=1;x<=52;x++){
            const f=x/52,window=Math.sin(f*Math.PI);
            const sample=samples?samples[(x*2+j*5)%256]:0;
            const signal=Math.tanh(sample*5)*24;
            const drift=(9+j*2.2+level*21)*Math.sin(f*(7+j*.52)+t*1.8+ch*.6+.22*j);
            const y=window*(drift+signal*(j===0?1:.52));
            d+=' L'+(168+x*5.6).toFixed(1)+' '+y.toFixed(1);
          }
          signals[ch][j].setAttribute('d',d);
        }
      }
    }
    const rays=Array.from({length:6},()=>element('path',spokes,{d:'M300 155',opacity:.18}));
    const centerGlow=element('ellipse',spokes,{fill:'url(#soundCenterHalo)',stroke:'none',rx:36,ry:26});
    const motes=Array.from({length:36},(_,i)=>element('circle',spokes,{r:i%4===0?1.7:.8,opacity:0}));
    const meters=[...svg.querySelectorAll('[data-sound-meter]')];
    // At narrow angles the rear pair sits just below the two waveform traces.
    // Put both captions below each dot so the signal never passes through text.
    const captions=[[-24,35],[-21,35],[-24,35],[35,56],[35,56],[35,-21]];
    meters.forEach((meter,i)=>{
      meter.querySelector('text').setAttribute('y',captions[i][0]);
      meter.querySelector('[data-sound-value]').setAttribute('y',captions[i][1]);
    });
    // Two virtual side walls. Their shape follows the actual tap gains,
    // and the light passing through them follows the centre-channel meter.
    const walls=[-1,1].map(sign=>{
      const g=element('g',spokes,{transform:'translate(300 155) scale('+sign+' 1)'});
      const base=element('path',g,{fill:'none',stroke:'currentColor','stroke-width':1.5});
      const trail=element('path',g,{fill:'none',stroke:'currentColor','stroke-width':3.2,
        'stroke-linecap':'round','stroke-dasharray':'.17 .83',pathLength:1});
      return {g,base,trail};
    });
    let width=1,height=1;
    const points=[],still=new Float32Array(6);
    let enabled=false,drag=null,mark='';
    const buttons=[...dialog.querySelectorAll('[data-sound-audition]')];
    const ping=element('g',spokes,{'class':'sound-audition-trail','aria-hidden':true,opacity:0});
    const disc=element('ellipse',ping,{rx:23,ry:19,fill:'url(#soundCenterHalo)',stroke:'none'});
    const ring=element('ellipse',ping,{rx:19,ry:16,fill:'none',stroke:'currentColor','stroke-width':1.7});
    const trace=element('path',ping,{fill:'none',stroke:'currentColor',pathLength:1,
      'stroke-width':3.5,'stroke-dasharray':'.18 1','stroke-linecap':'round'});
    let audible=-1;
    function positionPing(){
      const p=points[audible];if(!p)return;
      for(const node of [disc,ring]){node.setAttribute('cx',p.x);node.setAttribute('cy',p.y);}
      trace.setAttribute('d','M'+p.x+' '+p.y+' L300 155');
    }
    function clearPulse(){
      if(audible<0)return;
      for(const n of [ping,ring,trace,meters[audible].querySelector('circle')])n.getAnimations().forEach(animation=>animation.cancel());
      buttons[audible].removeAttribute('data-audible');
      ping.setAttribute('opacity','0');audible=-1;
    }
    function pulse(i){
      const node=meters[i]?.querySelector('circle');
      if(!node||!buttons[i])return;
      clearPulse();audible=i;buttons[i].setAttribute('data-audible','');
      positionPing();ping.setAttribute('opacity','1');
      if(!motion()){
        trace.setAttribute('opacity','0');return;
      }
      trace.setAttribute('opacity','1');
      trace.animate([{strokeDashoffset:'.2',opacity:.35},{opacity:1,offset:.36},{strokeDashoffset:'-1',opacity:.1}],
        {duration:550,fill:'forwards',easing:'cubic-bezier(.2,.6,.4,1)'});
      ring.animate([{transform:'scale(.5)',opacity:0},{opacity:1,offset:.17},{transform:'scale(1.75)',opacity:0}],
        {duration:590,fill:'forwards'});
      ping.animate([{opacity:.72},{opacity:1,offset:.22},{opacity:0}],{duration:620,fill:'forwards'});
      node.animate([{transform:'scale(1)'},{transform:'scale(1.85)',offset:.24},{transform:'scale(1)'}],
        {duration:570,easing:'cubic-bezier(.2,.75,.25,1)'});
    }
    function sync(geometry,prefs,active){
      enabled=active;
      room.classList.toggle('is-active',active);
      if(room.dataset.device!==prefs.device)room.dataset.device=prefs.device;
      const id=[prefs.width,prefs.depth,prefs.intensity,prefs.envelope,prefs.yaw,prefs.device,prefs.separation,prefs.frontFocus,prefs.instrumentSpace,active].join('|');
      if(mark===id)return;
      mark=id;
      const {early,late}=SoundLabCore.plan(prefs),mix=early+late;
      const spread=early*2.5,wrap=late*2.7;
      width=.8+prefs.width*.0027;
      height=.8+prefs.depth*.0026;
      const curve='M14 -80 Q'+(142+spread*118)+' -56 '+(95+spread*80)+' 12 Q'+(68+wrap*62)+' '+(55+wrap*74)+' 20 28';
      for(const {g,base,trail} of walls){
        g.setAttribute('opacity',active?Math.min(.97,mix*4):0);
        base.setAttribute('d',curve);trail.setAttribute('d',curve);
        base.setAttribute('opacity',.36);
      }
      geometry.forEach((p,i)=>{
        const x=300+p.x*180,y=155+p.z*112;
        points[i]={x,y};
        rays[i].setAttribute('d','M300 155L'+x+' '+y);
      });
      if(active)positionPing();else clearPulse();
      centerGlow.setAttribute('cx',points[1].x);
      centerGlow.setAttribute('cy',points[1].y);
      room.style.setProperty('--field-x',(50+prefs.yaw*.29)+'%');
      room.style.setProperty('--field-y',(72-prefs.depth*.45)+'%');
      if(drag)readout(prefs);
      paint(0,still);
    }
    function readout(prefs){
      hint.textContent='朝向 '+(prefs.yaw>0?'+':'')+prefs.yaw+'°\n纵深 '+prefs.depth+'%';
    }
    function paint(time,levels,buffers){
      if(points.length<6)return;
      const moving=enabled&&motion();
      const t=moving?time*.001:0;
      const energy=moving?(levels[0]+levels[2])*.5:0;
      const bass=moving?levels[5]:0;
      for(const {trail} of walls){
        trail.setAttribute('opacity',moving?Math.min(1,levels[1]*1.4):0);
        if(moving)trail.setAttribute('stroke-dashoffset',(-t%1).toFixed(3));
      }
      centerGlow.setAttribute('opacity',enabled?.32+(moving?levels[1]*.54:0):0);
      if(!time||moving)waveforms(t,levels,moving?buffers:null);
      for(let i=0;i<waves.length;i++){
        const phase=i*.42-t*2.1;
        const turn=Math.sin(phase)*(.8+energy*4.5)+i*.6-4.5;
        const size=1+.016*Math.sin(phase*2)+(bass*.046+energy*.037)*(1+Math.sin(phase));
        waves[i].setAttribute('transform','translate(300 155) rotate('+turn.toFixed(2)+') scale('+(size*width).toFixed(3)+' '+(size*height).toFixed(3)+') translate(-300 -155)');
        waves[i].setAttribute('opacity',(.07+.16*(.5+.5*Math.sin(phase+1))+energy*.18).toFixed(2));
      }
      for(let i=0;i<6;i++)rays[i].setAttribute('opacity',String(.11+levels[i]*.43));
      for(let i=0;i<motes.length;i++){
        const j=i%6,node=motes[i],p=points[j],speed=1.05+(i%7)*.13;
        const q=(i*.618+t*speed*.4)%1, envelope=Math.sin(Math.PI*q);
        const x=p.x+(300-p.x)*q+Math.sin(i+t*2)*envelope*7;
        const y=p.y+(155-p.y)*q+Math.cos(i+t)*envelope*4;
        node.setAttribute('cx',x.toFixed(2));node.setAttribute('cy',y.toFixed(2));
        node.setAttribute('opacity',moving?(envelope*(.17+levels[j]*.81)).toFixed(2):'0');
      }
    }
    function move(e) {
      if(drag?.id!==e.pointerId)return;
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      const x=clamp(Math.round((p.x-300)*.45),-90,90);
      const depth=clamp(Math.round((267-p.y)/2.24),0,100);
      if (x!==get().yaw || depth!==get().depth)set({yaw:x,depth},true,drag);
    }
    svg.addEventListener('pointerdown',e=>{
      if(!enabled||e.button!==0||!e.isPrimary||drag)return;
      drag={id:e.pointerId,yaw:get().yaw,depth:get().depth};
      svg.setPointerCapture(e.pointerId);
      room.classList.add('is-dragging');
      readout(get());
      move(e);
    });
    svg.addEventListener('pointermove',move);
    function end(e){
      if(e.pointerId!==drag?.id)return;
      const old=drag;drag=null;
      room.classList.remove('is-dragging');
      hint.textContent=hintText;
      if(e.type==='pointercancel')set({yaw:old.yaw,depth:old.depth},false,old);
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(type,end);
    svg.addEventListener('dblclick',()=>{if(enabled)set({yaw:0,depth:50});});
    return {sync,paint,pulse,clearPulse};
  }
  window.SoundStage={mount,roomMark};
})();

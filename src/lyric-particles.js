/* A lyric particle is sampled from the same cue as its glyph. No free-running
   animation, audio analyser, or timer survives a pause, seek or song change. */
(function(root){
  'use strict';
  const kinds=[['auto','跟随场景'],['off','关闭'],['dew','水珠'],['sand','细砂'],['paper','纸屑'],['gold','金箔'],['glow','萤光'],['silk','短光丝']];
  const directions=[['natural','自然'],['up','上浮'],['down','下落'],['forward','沿读向'],['out','向两侧']];
  const specs={
    density:{label:'密度',min:10,max:180,step:5,unit:'%'},
    size:{label:'大小',min:50,max:200,step:5,unit:'%'},
    life:{label:'寿命',min:200,max:1600,step:50,unit:' ms'}
  };
  const defaults=Object.freeze({kind:'auto',density:85,size:100,life:800,direction:'natural'});
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const includes=(pairs,k)=>pairs.some(([name])=>name===k);
  const pool=new Map(),normalized=new WeakSet([defaults]);
  const limits=Object.entries(specs);
  function resolve(record){
    if(!record||typeof record!=='object')return defaults;
    if(normalized.has(record))return record;
    const kind=includes(kinds,record.kind)?record.kind:'auto';
    const direction=includes(directions,record.direction)?record.direction:'natural';
    const out={kind,direction};
    for(const [k,{min,max,step}] of limits){
      out[k]=Number.isFinite(record[k])?clamp(Math.round(record[k]/step)*step,min,max):defaults[k];
    }
    const str=[out.kind,out.direction,out.density,out.size,out.life].join('.');
    if(pool.has(str))return pool.get(str);
    if(pool.size>=72)pool.delete(pool.keys().next().value);
    pool.set(str,Object.freeze(out));normalized.add(out);
    return out;
  }
  const custom=()=>!!root.ListeningStudio?.ready&&root.ListeningStudio.particlesFor?.()?.kind!=='auto';
  const manual=opt=>!!opt&&opt.kind!=='auto'&&opt.kind!=='off';
  const {min,max,PI,sin,cos,sqrt}=Math;
  const scale=[.42,.72,1];
  // Rain, flecks, and foil use a different, stable constellation for each
  // word. Sample it once so a backward seek gives exactly the same trails.
  const samples=Array.from({length:257},(_,i)=>{
    const a=sin((i+.09)*87.313)*15924.913;
    return a-Math.floor(a);
  });
  const rnd=i=>samples[i%257];
  const colors={
    paper:['#f9ebd7','#ebac9a','#fff7e8','#b2dede'],
    sand:['#f1bd72','#e9c189','#ffe8b1','#bc8a43'],
    gold:['#fff4ac','#e4a23a','#ffe6a0','#b27018'],
    silk:['#9deafe','#fff3c1','#d5cbff','#b2e8ff']
  };
  function point(c,x,y,r,color){
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,2*PI);c.fill();
  }
  function spark(c,x,y,r,opacity){
    c.save();c.translate(x,y);c.globalAlpha*=opacity;
    c.fillStyle='#fff9ce';
    c.beginPath();c.moveTo(0,-r);c.lineTo(.19*r,-.18*r);c.lineTo(.84*r,0);c.lineTo(.19*r,.18*r);
    c.lineTo(0,r);c.lineTo(-.19*r,.18*r);c.lineTo(-.84*r,0);c.lineTo(-.19*r,-.18*r);c.closePath();c.fill();
    c.restore();
  }
  // Coordinates are relative to the ink centre, independent of screen DPI.
  function paint(c,em,width,opt,t,index=0,rtl=false,q=2,gain=1){
    if(!Number.isFinite(t)||t<0||t>=1||!(em>0&&em<Infinity)||!Number.isFinite(width)||!(gain>0))return 0;
    opt=resolve(opt);
    if(!manual(opt))return 0;
    index=Number.isSafeInteger(index)&&index>=0?index%257:0;
    const {kind,direction}=opt;
    const sand=kind==='sand',dew=kind==='dew',silk=kind==='silk',glow=kind==='glow',foil=kind==='gold';
    const count=min(32,Math.ceil((sand?21:glow?6:silk?5:9)*(scale[q]||1)*opt.density*.01*clamp(gain,0,1.5)));
    const spread=min(width/em,1.8),flow=rtl?-1:1;
    const base=clamp(em*.038,1.1,4.8)*opt.size/100;
    const alpha=c.globalAlpha;
    c.save();
    let drawn=0;
    for(let j=0;j<count;j++){
      const seed=index*87+j*7;
      const a=rnd(seed),b=rnd(seed+1),d=rnd(seed+2),h=rnd(seed+3),spin=rnd(seed+4),wind=rnd(seed+5);
      const onset=.235*a;
      const v=(t-onset)/(.69+.31*d-onset);
      if(v<=0||v>=1)continue;
      const r=base*(.58+.89*wind)*(sand?.54:1);
      const k=1-(1-v)**2,pulse=sin(PI*v);
      const side=b<.5?-1:1;
      let x=(b-.5)*spread*.92,y=(h-.5)*.6;
      let dx=(b-.5)*(.47+.92*a)*k,dy=-(.43+.69*spin)*k;
      if(dew)dy+=v*v*(1.14+.38*h);
      if(sand){dx*=1.26;dy=-(.21+.57*wind)*pulse+.56*v*v}
      if(glow){dx+=sin(v*5.5+h*6)*.21*k;dy*=1.21}
      if(silk){dx=(.46+.56*h)*k*flow;dy*=.72}
      if(foil||kind==='paper'){dx+=.13*sin(v*7+6*d)*k;dy=-(.34+.32*d)*pulse+v*v*(.23+.55*wind)}
      if(direction==='up')dy=-(.52+.72*spin)*k;
      if(direction==='down')dy=(.4+.84*spin)*v*v;
      if(direction==='out'){dx=side*(.46+.8*d)*k;dy=(wind-.5)*.93*k}
      if(direction==='forward'){dx=(.57+.72*spin)*k*flow;dy=(h-.72)*.68*pulse}
      x=(x+dx)*em;y=(y+dy)*em;
      const opacity=clamp(v*8)*clamp((1-v)*2.55)*(.71+.29*a);
      c.globalAlpha=alpha*opacity;
      if(dew){
        const radius=r*1.23;
        const g=c.createRadialGradient(x-r*.35,y-r*.45,.1,x,y,radius);
        g.addColorStop(0,'#e7fbffdf');g.addColorStop(.52,'#5896b364');g.addColorStop(1,'#91e3ffc4');
        point(c,x,y,radius,g);point(c,x-r*.36,y-r*.44,r*.42,'#ffffff');
      }else if(sand){
        point(c,x,y,r,colors.sand[j%4]);
        if(j%6===1)point(c,x+.05*em,y,r*.53,'#ffeecb');
      }else if(glow){
        const g=c.createRadialGradient(x,y,0,x,y,r*4);
        g.addColorStop(0,'#d2ffa1e6');g.addColorStop(.45,'#cafd6954');g.addColorStop(1,'#97ef5900');
        c.globalAlpha*=.7+.3*sin(v*8+spin*10);
        point(c,x,y,r*4,g);point(c,x,y,r,'#ffffbc');
      }else if(silk){
        const length=em*pulse*(.17+.35*spin)/(Math.hypot(dx,dy)||1);
        const tx=x-dx*length,ty=y-dy*length;
        const g=c.createLinearGradient(tx,ty,x,y);
        g.addColorStop(0,colors.silk[j%4]+'00');g.addColorStop(.64,colors.silk[j%4]);g.addColorStop(1,'#fffff4');
        c.lineWidth=max(.6,.59*r);c.lineCap='round';c.strokeStyle=g;
        c.beginPath();c.moveTo(tx,ty);c.quadraticCurveTo((tx+x)*.5,(ty+y)*.5-r*2,x,y);c.stroke();
      }else{
        const angle=PI*(spin*2+v*(1.7+d)),tilt=cos(angle);
        c.save();c.translate(x,y);c.rotate(angle*.8);
        c.scale(.3+.7*Math.abs(tilt),1);
        c.fillStyle=colors[kind][j%4];c.fillRect(-1.1*r,-.98*r,r*2.2,r*1.96);
        c.fillStyle=tilt>0?'#ffffffc0':'#55361252';c.fillRect(-.98*r,-.98*r,r,1.75*r);
        c.restore();
        if(foil&&tilt>.8)spark(c,x,y,r*2.4,clamp((tilt-.8)*5));
      }
      drawn++;
    }
    c.restore();
    return drawn;
  }
  function timing(plan,index,count){
    const range=plan.ranges[index];
    const exact=count===plan.ranges.length;
    if(plan.timed&&range&&exact)return range.startTime;
    if(plan.timed){
      const part=plan.ranges[Math.floor(index*plan.ranges.length/count)];
      if(part)return part.startTime;
    }
    // Untimed text gets a short reveal, never a fabricated singing highlight.
    return plan.start+min(.69,plan.duration*.3)*(index/max(1,count-1));
  }
  const instances=new WeakMap();
  function detach(layer){
    const target=layer.parentElement;
    if(!target)return;
    target.removeAttribute('data-lyric-sparks');layer.remove();
  }
  function clear(host){
    const group=instances.get(host);
    if(!group)return;
    for(const layer of group.layers)detach(layer);
    instances.delete(host);
  }
  function dom(host,spans,plan,time,opt,q=2,gain=1){
    if(!host)return false;
    if(!manual(opt)||!plan||!Number.isFinite(time)||!(gain>0)||plan.instant||time<plan.start||time>plan.start+plan.duration){
      clear(host);return false;
    }
    let group=instances.get(host);
    const lifetime=opt.life/1000;
    const maxActive=q===0?4:q===1?7:11;
    const unit=q===0?34:q===1?46:62;
    let used=0,pending=false;
    const stride=max(1,Math.ceil(spans.length/110));
    for(let i=0;i<spans.length;i+=stride){
      const age=(time-timing(plan,i,spans.length))/lifetime;
      if(age<1)pending=true;
      const target=spans[i];
      if(!(age>=0&&age<1)||!target?.textContent?.trim())continue;
      if(!group){
        group={layers:[],targets:[],ages:[],indices:[]};
        instances.set(host,group);
      }
      group.targets[used]=target;group.ages[used]=age;group.indices[used]=i;
      if(++used>=maxActive)break;
    }
    if(!group)return pending;
    const {layers,targets,ages,indices}=group;
    targets.length=ages.length=indices.length=used;
    // Detach only expired layers BEFORE moving new ones. Reassigning in
    // index order used to clear the ownership marker of a surviving glyph.
    for(const layer of layers){
      if(layer.parentElement&&!targets.includes(layer.parentElement))detach(layer);
    }
    const edge=unit*4;
    for(let j=0;j<used;j++){
      const target=targets[j];
      let layer=layers.find(node=>node.parentElement===target);
      if(!layer){
        layer=layers.find(node=>!node.parentElement);
        if(!layer){
          layer=host.ownerDocument.createElement('canvas');
          layer.setAttribute('aria-hidden','true');layer.className='lyric-sparks';
          layers.push(layer);
        }
        target.setAttribute('data-lyric-sparks','');target.append(layer);
      }
      if(layer.width!==edge||layer.height!==edge)layer.width=layer.height=edge;
      const c=layer.getContext('2d');
      if(!c)continue;
      c.setTransform(1,0,0,1,edge/2,edge/2);c.clearRect(-edge/2,-edge/2,edge,edge);
      paint(c,unit,unit*min(1.7,target.textContent.length),opt,ages[j],indices[j],plan.direction==='rtl',q,gain);
    }
    // Keep a bounded spare pool across sparse words of the same cue only.
    if(!pending)clear(host);
    return pending;
  }
  const api={kinds,directions,specs,defaults,manual,resolve,custom,timing,paint,dom,clear};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.LyricParticles=api;
})(typeof window==='object'?window:globalThis);

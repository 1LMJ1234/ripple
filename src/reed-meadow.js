/* Perspective reeds are projected into the native-resolution player canvas.
   Fixed world seeds, continuous wind phases and bounded plant counts keep
   leaves crisp and motion stable, including the software rendering path. */
(() => {
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number(v)||0));
  const seed=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
  const plants=Array.from({length:420},(_,i)=>{
    const group=Math.floor(i/6),distance=4.1+Math.pow(seed(group*11+2),.72)*29;
    return {id:i,x:(seed(group*11+1)-.5)*distance*1.38+(seed(i*7+1)-.5)*.72,z:5.2-distance+(seed(i*7+2)-.5)*1.3,
      height:.94+seed(i*7+3)*.77,yaw:seed(i*7+4)*Math.PI*2,phase:seed(i*7+5)*6.28,tone:seed(i*7+6),lean:(seed(i*9+8)-.5)*.27};
  }).sort((a,b)=>a.z-b.z);
  let clock={last:null,time:0,flow:0,bands:[0,0,0]},active=false,metrics={plants:0,width:0,height:0};
  function advance(p){
    const dt=clock.last===null?0:clamp((p.now-clock.last)/1000,0,.05);clock.last=p.now;
    const pace=clamp(p.pace??1,0,3)*(p.reduced?.16:1);clock.time+=dt*pace;
    [p.low,p.mid,p.high].forEach((value,i)=>{const target=clamp(value,0,1)*(p.reduced?.1:1);clock.bands[i]+=(target-clock.bands[i])*(1-Math.exp(-dt/(target>clock.bands[i]?.13:.48)));});
    clock.flow+=dt*pace*(.32+clock.bands[1]*.56);return clock;
  }
  function render(ctx,p){
    if(!(p.width>0&&p.height>0&&p.intensity>0))return false;
    const c=advance(p),w=p.width,h=p.height,controls=p.controls||[1,1,1,1];
    const height=clamp(controls[0],.55,1.5),density=clamp(controls[1],.35,1.6),wind=clamp(controls[2],.25,1.7),warm=clamp(controls[3],.35,1.6);
    // Each gust shares its age/envelope across every plant. A short attack
    // prevents a click from instantly displacing stems; comfort mode omits it.
    const gusts=[];
    if(!p.reduced){
      const bursts=p.bursts||[];
      for(let i=Math.max(0,bursts.length-4);i<bursts.length;i++){
        const burst=bursts[i],age=(p.now-burst.born)/1000;
        if(burst.scene!=='reeds'||!Number.isFinite(age)||age<0||age>4)continue;
        const strength=clamp(burst.strength??burst.power??1,0,1);
        if(strength>0)gusts.push({x:(burst.x??w*.5)/w,radius:age*.12,
          amplitude:(1-Math.exp(-age*10))*Math.exp(-age)*.12*strength});
      }
    }
    const focal=h*1.18,eye=1.43;let drawn=0;
    const project=(x,y,z)=>{const d=5.2-z;return {x:w*.55+x*focal/d,y:h*.51-(y-eye+.022*d)*focal/d,d};};
    ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=clamp(p.intensity,0,1);ctx.shadowBlur=0;ctx.filter='none';
    const sky=ctx.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#101c2c');sky.addColorStop(.30,'#494857');sky.addColorStop(.56,'#b18a78');sky.addColorStop(1,'#252f2a');ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    const sunX=w*.23,sunY=h*.405,glow=ctx.createRadialGradient(sunX,sunY,0,sunX,sunY,h*.43);
    glow.addColorStop(0,`rgba(255,207,150,${.38+warm*.11+c.bands[2]*.035})`);
    glow.addColorStop(.26,'rgba(251,181,126,.16)');
    glow.addColorStop(1,'rgba(255,179,121,0)');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    for(let layer=0;layer<4;layer++){
      const y=h*(.21+layer*.071),cloud=ctx.createLinearGradient(0,y-h*.014,0,y+h*.025);
      cloud.addColorStop(0,'rgba(53,54,68,0)');cloud.addColorStop(.48,`rgba(72,66,76,${.08+layer*.022})`);cloud.addColorStop(1,'rgba(72,66,76,0)');
      ctx.fillStyle=cloud;ctx.beginPath();ctx.moveTo(-10,y);
      for(let x=-10;x<=w+30;x+=24)ctx.lineTo(x,y+Math.sin(x/w*6.1+layer+c.flow*.018)*h*.012);
      ctx.lineTo(w+30,y+h*.028);ctx.lineTo(-10,y+h*.028);ctx.closePath();ctx.fill();
    }
    ctx.fillStyle='#ffdbab';ctx.beginPath();ctx.arc(sunX,sunY,h*.0115,0,Math.PI*2);ctx.fill();
    for(let layer=0;layer<4;layer++){
      const bank=ctx.createLinearGradient(0,h*(.47+layer*.045),0,h*(.66+layer*.055));bank.addColorStop(0,['#82757a','#655f69','#444c4b','#334239'][layer]);bank.addColorStop(1,['#655f68','#4b5157','#303e36','#182b23'][layer]);ctx.fillStyle=bank;ctx.beginPath();ctx.moveTo(0,h);
      for(let x=0;x<=w+12;x+=12){const y=h*(.48+layer*.045)+Math.sin(x/w*5.7+layer*1.3)*h*.020+Math.cos(x/w*17+layer)*h*.004+Math.sin(x/w*41+layer)*h*.0015;ctx.lineTo(x,y);}
      ctx.lineTo(w,h);ctx.closePath();ctx.fill();
    }
    ctx.lineWidth=.55;for(let i=0;i<380;i++){const x=seed(i*9+33)*w,y=h*(.64+seed(i*9+34)*.055),length=3+seed(i*9+35)*h*.018;ctx.strokeStyle=i%3?'rgba(109,107,71,.34)':'rgba(183,154,108,.29)';ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x-2,y-length*.5,x+1,y-length);ctx.stroke();}
    const ground=ctx.createLinearGradient(0,h*.62,0,h);ground.addColorStop(0,'rgba(28,43,34,0)');ground.addColorStop(1,'#0c1917');ctx.fillStyle=ground;ctx.fillRect(0,h*.62,w,h*.38);
    const q=Math.round(clamp(p.quality,0,2)),limit=Math.round([180,300,420][q]*Math.min(1,density/1.25));
    const selection=plants.length/Math.max(1,limit);let mistPlaced=false;
    for(let index=0;index<plants.length;index++){
      if(Math.floor(index/selection)===Math.floor((index-1)/selection))continue;
      const plant=plants[index],ph=plant.height*height,rootY=Math.sin(plant.x*.4)*.045;
      if(!mistPlaced&&5.2-plant.z<11){const mist=ctx.createLinearGradient(0,h*.50,0,h*.75);mist.addColorStop(0,'rgba(189,151,116,0)');mist.addColorStop(.48,`rgba(188,146,106,${.08+c.bands[0]*.045})`);mist.addColorStop(1,'rgba(188,146,106,0)');ctx.fillStyle=mist;ctx.fillRect(0,h*.50,w,h*.25);mistPlaced=true;}
      const gust=Math.sin(plant.x*.41+plant.z*.23-c.flow)*(.10+c.bands[0]*.15)*wind;
      let impulse=0;for(const gust of gusts){const dx=plant.x*.055+.55-gust.x;impulse+=Math.exp(-Math.pow((Math.abs(dx)-gust.radius)/.12,2))*gust.amplitude;}
      const stem=t=>project(plant.x+(gust+impulse+plant.lean)*t*t+Math.sin(c.flow*1.6+plant.phase)*.018*t,rootY+ph*t,plant.z+Math.cos(c.flow+plant.phase)*.018*t*t);
      const base=stem(0),tip=stem(1);if(base.d<1.35||tip.x< -h*.25||tip.x>w+h*.25)continue;
      const illumination=.55+.45*Math.exp(-Math.pow((tip.x-sunX)/(w*.42),2));
      drawn++;const haze=clamp((base.d-7)/33,0,.68),r=Math.round(63+plant.tone*30+haze*32+illumination*28),g=Math.round(69+plant.tone*18+haze*20+illumination*17),b=Math.round(39+plant.tone*19+haze*46);
      ctx.strokeStyle=`rgb(${r},${g},${b})`;ctx.lineWidth=clamp(focal/base.d*.008,.45,3.3);ctx.lineCap='round';ctx.beginPath();ctx.moveTo(base.x,base.y);
      for(let segment=1;segment<=9;segment++){const point=stem(segment/9);ctx.lineTo(point.x,point.y);}ctx.stroke();
      for(let leaf=0;leaf<(base.d>12?2:4);leaf++){
        const position=.16+leaf*.18+seed(plant.id*17+leaf)*.06,sign=(leaf%2?1:-1),angle=plant.yaw+leaf*2.4;
        const reach=(.31+seed(plant.id*13+leaf)*.35)*height,direction=Math.cos(angle)*sign;
        const points=[],segments=base.d>12?4:8;for(let j=0;j<=segments;j++){
          const t=j/segments,root=position+Math.sin(t*Math.PI)*(.065+plant.tone*.045)-t*t*(.08+plant.tone*.035);
          const flutter=Math.sin(c.flow*2+plant.phase+leaf)*(.011+c.bands[2]*.018)*t;
          const center=project(plant.x+(gust+impulse+plant.lean)*position*position+direction*reach*t,rootY+ph*root+flutter,plant.z+Math.sin(angle)*reach*t);
          points.push({x:center.x,y:center.y,width:Math.pow(Math.sin(Math.PI*t),.8)*focal/base.d*(.011+plant.tone*.005)});
        }
        const backlit=Math.sin(angle)>.2;const leafColor=backlit?`rgba(${145+haze*12},${119+haze*7},${65+haze*28},.91)`:`rgba(${55+haze*41},${71+haze*28},${43+haze*43},.98)`;const center=points[Math.floor(segments/2)],leafShade=ctx.createLinearGradient(center.x,center.y-center.width,center.x,center.y+center.width);leafShade.addColorStop(0,leafColor);leafShade.addColorStop(.48,backlit?'#75683e':'#344638');leafShade.addColorStop(.55,backlit?'#ad8e53':'#6c7950');leafShade.addColorStop(1,leafColor);ctx.fillStyle=leafShade;
        ctx.beginPath();points.forEach((point,j)=>j?ctx.lineTo(point.x,point.y-point.width):ctx.moveTo(point.x,point.y));
        for(let j=points.length-1;j>=0;j--)ctx.lineTo(points[j].x,points[j].y+points[j].width);ctx.closePath();ctx.fill();
        if(base.d<9){ctx.strokeStyle=`rgba(224,192,131,${.22+illumination*.19})`;ctx.lineWidth=.55;ctx.beginPath();points.forEach((point,j)=>j?ctx.lineTo(point.x,point.y):ctx.moveTo(point.x,point.y));ctx.stroke();}
      }
      const end=stem(1.17+plant.tone*.065),dx=end.x-tip.x,dy=end.y-tip.y,len=Math.hypot(dx,dy),nx=-dy/Math.max(1,len),ny=dx/Math.max(1,len),radius=clamp(focal/base.d*(.028+plant.tone*.016),.7,8);
      const plume=ctx.createLinearGradient(tip.x,tip.y,end.x,end.y);plume.addColorStop(0,`rgba(164,128,86,${.82-haze*.1})`);plume.addColorStop(.55,`rgba(224,193,147,${.85-haze*.1})`);plume.addColorStop(1,'rgba(231,206,169,.4)');
      ctx.globalAlpha=clamp(p.intensity,0,1)*.70;ctx.fillStyle=plume;ctx.beginPath();ctx.moveTo(tip.x,tip.y);ctx.bezierCurveTo(tip.x+dx*.28+nx*radius,tip.y+dy*.28+ny*radius,end.x+nx*radius*.5,end.y+ny*radius*.5,end.x,end.y);ctx.bezierCurveTo(end.x-nx*radius*.5,end.y-ny*radius*.5,tip.x+dx*.28-nx*radius,tip.y+dy*.28-ny*radius,tip.x,tip.y);ctx.fill();
      ctx.globalAlpha=clamp(p.intensity,0,1);ctx.strokeStyle=`rgba(250,215,171,${.18+illumination*.20+warm*.14-haze*.17})`;ctx.lineWidth=.55;
      if(base.d>12)continue;
      const hairs=base.d<9?17:9;for(let j=1;j<hairs;j++){
        const t=(j+seed(j*7+plant.id)*.55)/hairs,x=tip.x+dx*t,y=tip.y+dy*t,spread=radius*Math.pow(Math.sin(Math.PI*t),.7)*(.85+seed(j+plant.id)*.85);
        ctx.beginPath();ctx.moveTo(x-nx*spread+dx*(.04+seed(j+plant.id)*.03),y-ny*spread+dy*(.04+seed(j+plant.id)*.03));ctx.quadraticCurveTo(x,y,x+nx*spread+dx*.055,y+ny*spread+dy*.055);ctx.stroke();if(base.d<10){for(let strand=1;strand<4;strand++){const extent=spread*(.7+seed(j*11+strand+plant.id)*.6),rise=.035+strand*.012;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+nx*extent*.6+dx*rise,y+ny*extent*.6+dy*rise,x+nx*extent+dx*(rise+.025),y+ny*extent+dy*(rise+.025));ctx.stroke();}}
      }
    }
    // Batched undergrowth adds a continuous field without a draw call for each
    // blade. Shared local gust phases keep adjacent blades moving together.
    for(let tone=0;tone<3;tone++){
      ctx.strokeStyle=['rgba(64,83,55,.45)','rgba(114,112,64,.34)','rgba(182,152,101,.24)'][tone];ctx.lineWidth=.55+tone*.17;ctx.beginPath();
      for(let i=tone;i<1200;i+=3){
        const group=Math.floor(i/5),depth=seed(group*5+54),x=seed(group*5+53)*w+(seed(i*7+9)-.5)*w*.018,y=h*(.61+depth*.48)+(seed(i*3+7)-.5)*h*.018;
        const length=h*(.004+depth*.046)*(.25+seed(i*5+55)*.75),bend=Math.sin(c.flow+depth*4+x/w*3)*length*(.15+c.bands[0]*.1);
        ctx.moveTo(x,y);ctx.quadraticCurveTo(x+bend,y-length*.65,x+bend*1.8+(seed(i+2)-.5)*length*.42,y-length);
      }ctx.stroke();
    }
    for(let i=0;i<16;i++){const x=(seed(i*4+71)*w+c.flow*(2+seed(i+51)*3))%(w+12),y=h*(.36+seed(i*4+72)*.47)+Math.sin(c.flow*.6+i)*h*.008;ctx.fillStyle=`rgba(242,203,140,${.12+c.bands[2]*.12})`;ctx.beginPath();ctx.arc(x,y,.45+seed(i*4+73)*.55,0,Math.PI*2);ctx.fill();}
    ctx.restore();active=true;metrics={plants:drawn,width:w,height:h,backend:'native-canvas-projection'};return true;
  }
  function suspend(){clock.last=null;active=false;}
  function destroy(){suspend();clock={last:null,time:0,flow:0,bands:[0,0,0]};metrics={plants:0,width:0,height:0};}
  window.ReedMeadow={render,suspend,destroy,inspect:()=>({...metrics,active,time:clock.time,flow:clock.flow,bands:clock.bands.slice()})};
})();

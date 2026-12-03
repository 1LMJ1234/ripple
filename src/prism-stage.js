/* Original media-clock scenery. The camera owns the lyrics; this canvas owns only light and geometry. */
(function(root){
  'use strict';
  const STYLES=Object.freeze(['prism','halo','letterpress']),MAX_PIXELS=2400000;
  const field=typeof module!=='undefined'&&module.exports?require('./resonance-field'):root.ResonanceField;
  const optics=typeof module!=='undefined'&&module.exports?require('./spatial-optics'):root.SpatialOptics;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,Number.isFinite(Number(n))?Number(n):a));
  const mix=(a,b,t)=>a+(b-a)*t;
  const modulo=(n,m)=>((n%m)+m)%m;
  const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  function normalizeFrame(input={}){
    const quiet=!!input.reduced||!!input.hidden;
    return{style:STYLES.includes(input.style)?input.style:'prism',width:clamp(input.width,64,4096),height:clamp(input.height,64,3072),time:quiet?0:clamp(input.time,0,864000),index:Math.floor(clamp(input.index,0,500000)),energy:quiet?0:clamp(input.energy,0,1),detail:clamp(input.detail??1,0,1.5),depth:clamp(input.depth,0,1),travel:quiet?0:clamp(input.travel,0,1),reduced:!!input.reduced,paused:!!input.paused,hidden:!!input.hidden,light:!!input.light,
      level:clamp(input.level??1,0,1.3),glow:clamp(input.glow??.6,0,1),hue:clamp(input.hue,0,360)};
  }
  function backingSize(width,height,dpr=1){
    width=clamp(width,1,4096);height=clamp(height,1,3072);
    const ratio=Math.min(clamp(dpr,1,1.5),Math.sqrt(MAX_PIXELS/(width*height)));
    return{width:Math.max(1,Math.floor(width*ratio)),height:Math.max(1,Math.floor(height*ratio)),ratio};
  }
  function camera(width,height,time){
    const lens=Math.min(width,height)*.94;
    const yaw=Math.sin(time*.19)*.075,cos=Math.cos(yaw),sin=Math.sin(yaw);
    const x0=width*.5,y0=height*(.48+Math.sin(time*.13)*.018);
    return {lens,project(x,y,z){
      const depth=Math.max(.8,z*cos-x*sin),scale=lens/depth;
      return [x0+(x*cos+z*sin)*scale,y0+y*scale,depth];
    }};
  }
  function compose(input={}){
    const f=normalizeFrame(input),{width:w,height:h,time:t,energy:e,style}=f,lines=[],arcs=[],polygons=[],dots=[];
    const focus=({prism:5.7,halo:3.72,letterpress:2.52})[style]+f.travel*.45*f.depth;
    const line=(points,color,alpha,width=1)=>lines.push({points,color,alpha,width});
    const {lens,project}=camera(w,h,t);
    const span=w/lens,vertical=h/lens;
    const dot=([x,y,depth],color,r,alpha)=>dots.push({x,y,depth,color,r,alpha});
    if(style==='prism'){
      const travel=modulo(t*.115,1),floor=vertical*.84,edge=span*1.19;
      for(const side of [-1,1]){
        for(let i=0;i<5;i++){
          const x=side*edge*(.72+i*.065),y=vertical*(i-2)*.41;
          line([project(x,y,1.6),project(x,y*.77,6.5),project(x,y*.46,16)],i%3,.16+e*.12,1+i*.13);
        }
        const near=project(side*edge,-floor,1.45),far=project(side*edge,-floor,13);
        polygons.push({points:[near,far,project(side*edge,floor,13),project(side*edge,floor,1.45)],
          color:side<0?0:1,alpha:.13+e*.055});
      }
      // Far gates close together in screen space. Near gates fade before wrapping.
      for(let i=0;i<14;i++){
        const p=modulo(i/14+travel,1),z=mix(15,1.28,p),fade=smooth(p*4.4)*(1-smooth((p-.78)/.22));
        const points=[project(-edge,floor*.36,z),project(-edge*.76,floor,z),project(edge*.76,floor,z),project(edge,floor*.36,z)];
        line(points,i%3,fade*(.11+e*.17),.62+1.8/z);
        if(i%2===0)dot(points[i%4?2:1],i%3,1+3.2/z,fade*.58);
      }
    }else if(style==='halo'){
      const orbit=(angle,radius,tilt,bearing,z)=>{
        const x=Math.cos(angle)*radius,y=Math.sin(angle)*radius,lean=y*Math.cos(tilt);
        return project(x*Math.cos(bearing)-lean*Math.sin(bearing),x*Math.sin(bearing)+lean*Math.cos(bearing),z+y*Math.sin(tilt));
      };
      for(let i=0;i<8;i++){
        const r=.54+i*.154,z=3.28+(i%2)*.42,tilt=.88+(i%3)*.18+Math.sin(t*.12+i)*.045;
        const bearing=(i-3.5)*.18+Math.sin(t*.14)*.12,rotation=t*(i%2?.065:-.046)+i*.79;
        const point=angle=>orbit(angle,r,tilt,bearing,z);
        const sweep=Math.PI*(i%3?1.48:1.86);
        arcs.push({points:Array.from({length:37},(_,n)=>point(rotation+n/36*sweep)),
          color:i%3,alpha:.18+(i%3===0?.16:0)+e*.11,width:i%3===0?1.8:1.05});
        const mark=point(rotation+sweep*.71),front=clamp((4.15-mark[2])*.48,0,1);
        dot(mark,i%3,1+3*front,.18+front*(.38+e*.28));
      }
      for(let i=0;i<24;i++){
        const a=i*Math.PI/12+t*.047,r=1.67,z=3.7,bearing=.16,tilt=.91;
        const from=orbit(a,r,tilt,bearing,z),to=orbit(a,r+(i%4===0?.058:.023),tilt,bearing,z);
        line([from,to],i%3,(i%4===0?.38:.21)/Math.max(1,from[2]-1),.8);
      }
    }else{
      // Paint the rear sheets first. Each one pivots on the crease shared by its faces.
      for(let i=2;i>=0;i--)for(const side of [-1,1]){
        const z=1.75+i*.61,x=side*span*(.62+i*.12),y=(i-1)*vertical*.19,extent=vertical*(.86+i*.18);
        const angle=.82+i*.13+Math.sin(t*.23+i*.72)*.20,length=span*(.58+i*.12);
        const endX=x+side*length*Math.cos(angle),endZ=z-length*.52*Math.sin(angle);
        const ridgeA=project(x,y-extent,z),ridgeB=project(x,y+extent,z);
        const frontA=project(endX,y-extent*.74,endZ),frontB=project(endX,y+extent*.91,endZ);
        const rearA=project(x+side*length*.18,y-extent*.86,z+length*.53),rearB=project(x+side*length*.18,y+extent*.72,z+length*.53);
        polygons.push({points:[rearA,ridgeA,ridgeB,rearB],color:i%3,alpha:.075+e*.035});
        polygons.push({points:[frontA,ridgeA,ridgeB,frontB],color:i%3,alpha:.18-i*.025+e*.064});
        line([ridgeA,ridgeB],i%3,.26-i*.045+e*.1,1.35-i*.22);
        line([frontA,ridgeA,rearA],i%3,.12+e*.04,.74);
        const q=.5+Math.sin(t*.58+i*1.26+side*.38)*.40;
        dot(project(x,mix(y-extent,y+extent,q),z),i%3,1+2.25/z,.42+e*.18);
      }
    }
    const dustCount=Math.min(64-lines.length-arcs.length-polygons.length-dots.length,Math.round(12*f.detail));
    for(let i=0;i<dustCount;i++){
      const p=field.flow(i*7,t);
      if(f.depth>0){
        const z=1.3+(i*7%13)*.79;
        const point=project((p.x-.5)*span*4.7,(p.y-.48)*vertical*4,z);
        dot(point,i%3,.68+p.size*.5+1.65/z,(.24+e*.12)*p.twinkle);
      }else dots.push({x:p.x*w,y:p.y*h,r:.7+p.size*.55,color:i%3,alpha:(.26+e*.12)*p.twinkle});
    }
    if(f.depth>0)dots.sort((a,b)=>b.depth-a.depth);
    return{...f,focus,lines,arcs,polygons,dots};
  }
  function shouldPaint(previous,next,force=false){
    if(next.hidden)return false;
    if(force||!previous)return true;
    return ['style','width','height','time','index','energy','detail','depth','travel','reduced','light','level','glow','hue'].some(key=>previous[key]!==next[key]);
  }
  function transitionWeights(from,to,elapsed,duration=380){
    to=STYLES.includes(to)?to:'prism';const p=smooth(clamp(elapsed,0,10000)/clamp(duration,1,2000)),weights={};
    let sum=0;for(const style of STYLES)sum+=clamp(from?.[style],0,1);
    for(const style of STYLES){const weight=(sum?clamp(from?.[style],0,1)/sum:style===to?1:0)*(1-p)+(style===to?p:0);if(weight>1e-7)weights[style]=weight;}
    return weights;
  }
  const core=Object.freeze({styles:STYLES,normalizeFrame,backingSize,compose,shouldPaint,transitionWeights,MAX_PIXELS});
  if(typeof module!=='undefined'&&module.exports){module.exports=core;return;}
  let canvas=null,ctx=null,host=null,observer=null,active=false,dirty=true,viewport=null,previous=null,blend=null,lastActive=null,painted=0,costMs=0,themeKey='',colors=[],weights={},paintedPrimitives=0,defocused=0;
  function init(target){
    if(canvas||!target)return;host=target;canvas=document.createElement('canvas');canvas.id='prismStageField';canvas.hidden=true;canvas.setAttribute('aria-hidden','true');host.prepend(canvas);ctx=canvas.getContext('2d',{alpha:true});
    observer=new ResizeObserver(entries=>{const rect=entries[0].contentRect;if(rect.width>0&&rect.height>0){viewport={width:rect.width,height:rect.height};dirty=true;}});observer.observe(canvas);
    addEventListener('unload',()=>{observer?.disconnect();if(canvas)canvas.width=canvas.height=1;blend=null;previous=null;},{once:true});
  }
  function sync(on,reduced=false){
    on=!!on;if(active===on)return;active=on;if(!canvas)return;
    canvas.hidden=!on;dirty=true;previous=null;blend=null;lastActive=null;weights={};paintedPrimitives=defocused=0;
    if(!on){canvas.width=canvas.height=1;ctx?.clearRect(0,0,1,1);themeKey='';}
  }
  function palette(light,style){
    const key=light+'|'+style;if(key===themeKey)return;
    themeKey=key;
    // Decorative light has its own hue; paper, text and control materials retain their semantic theme.
    colors=style==='letterpress'?(light?['126,83,44','96,111,119','158,113,75']:['226,180,116','151,197,206','207,161,183']):style==='halo'?(light?['109,91,145','47,117,128','157,103,61']:['188,156,246','106,208,215','243,197,120']):(light?['41,119,144','112,78,155','162,78,127']:['87,207,235','169,135,255','249,128,200']);
  }
  const rgba=(color,alpha)=>'rgba('+colors[color%3]+','+clamp(alpha,0,1)+')';

  function paintEdge(color,alpha,width,radius){
    if(radius>.56){
      // Expand the light footprint without filtering the whole Canvas surface.
      defocused++;
      for(const [offset,weight] of [[2,.11],[1,.23]]){
        ctx.strokeStyle=rgba(color,alpha*weight/(1+radius*.17));ctx.lineWidth=width+radius*offset;ctx.stroke();
      }
      alpha/=1+radius*.42;
    }
    ctx.strokeStyle=rgba(color,alpha);ctx.lineWidth=width;ctx.stroke();
  }

  function paintGeometry(layout,opacity){
    if(opacity<.002)return;
    ctx.save();ctx.globalAlpha=opacity*(.22+.78*Math.min(1,layout.level));ctx.lineCap='round';ctx.lineJoin='round';
    const rig=root.SceneMaterials.stageRig(layout.style);
    const litAt=point=>.62+.56*Math.exp(-((point[0]/layout.width-rig.x)**2+(point[1]/layout.height-rig.y)**2)*4.4);
    for(const p of layout.polygons){
      const [outer,seam]=p.points;
      const light=ctx.createLinearGradient(outer[0],outer[1],seam[0],seam[1]);
      light.addColorStop(0,rgba(p.color,p.alpha*.40*litAt(outer)));
      light.addColorStop(.62,rgba(p.color,p.alpha*.21));
      light.addColorStop(1,rgba(p.color,p.alpha*1.08*litAt(seam)));
      ctx.beginPath();p.points.forEach((v,i)=>i?ctx.lineTo(v[0],v[1]):ctx.moveTo(v[0],v[1]));
      ctx.closePath();ctx.fillStyle=light;ctx.fill();
    }
    const blur=z=>optics.defocus(z,layout.focus,layout.depth*6*layout.glow/.6,.105);
    for(const l of layout.lines){
      ctx.beginPath();l.points.forEach((v,i)=>i?ctx.lineTo(v[0],v[1]):ctx.moveTo(v[0],v[1]));
      const depth=l.points.reduce((sum,p)=>sum+p[2],0)/l.points.length;
      paintEdge(l.color,l.alpha*litAt(l.points[0]),l.width,blur(depth));
    }
    for(const a of layout.arcs){
      for(let start=0;start<a.points.length-1;start+=6){
        const first=a.points[start],previous=a.points[Math.max(0,start-1)],end=Math.min(start+6,a.points.length-1);
        const depth=(first[2]+a.points[end][2])*.5,strength=clamp((4.85-depth)/2.6,.17,1);
        ctx.beginPath();ctx.moveTo((first[0]+previous[0])*.5,(first[1]+previous[1])*.5);
        for(let i=start;i<end;i++){
          const [x,y]=a.points[i],next=a.points[i+1];
          ctx.quadraticCurveTo(x,y,(x+next[0])*.5,(y+next[1])*.5);
        }
        if(end===a.points.length-1)ctx.lineTo(a.points[end][0],a.points[end][1]);
        paintEdge(a.color,a.alpha*strength*litAt(first),a.width*(.60+strength*.57),blur(depth));
      }
    }
    for(const d of layout.dots){
      const radius=d.depth?blur(d.depth):0, footprint=d.r+radius*1.8;
      ctx.beginPath();ctx.arc(d.x,d.y,footprint,0,Math.PI*2);
      if(radius>.5){
        defocused++;
        const light=ctx.createRadialGradient(d.x,d.y,0,d.x,d.y,footprint);
        light.addColorStop(0,rgba(d.color,d.alpha/(1+radius*.42)));
        light.addColorStop(.58,rgba(d.color,d.alpha*.14));
        light.addColorStop(1,rgba(d.color,0));ctx.fillStyle=light;
      }else ctx.fillStyle=rgba(d.color,d.alpha);
      ctx.fill();
    }
    ctx.restore();
  }
  function frame(input={}){
    if(!active||!canvas||!ctx)return;
    if(input.hidden||document.hidden){lastActive={paused:true,reduced:true};return;}
    if(!viewport){const box=canvas.getBoundingClientRect();if(box.width<1||box.height<1)return;viewport={width:box.width,height:box.height};}
    let next=normalizeFrame({...input,...viewport});
    // Media time is the only ambient clock. Pausing retains the last visible energy and pose.
    if(next.paused&&previous)next={...next,energy:previous.energy};
    const now=performance.now(),changed=previous&&previous.style!==next.style;
    if(changed&&!next.reduced){blend={from:{...weights},to:next.style,began:now,duration:root.UiMotion?.timing?.('scene')||380};}else if(next.reduced)blend=null;
    lastActive=next;
    if(!shouldPaint(previous,next,dirty)&&!blend)return;
    if(previous?.hue!==next.hue)canvas.style.filter=next.hue?'hue-rotate('+next.hue+'deg)':'';
    const start=performance.now(),backing=backingSize(next.width,next.height,devicePixelRatio);
    if(canvas.width!==backing.width||canvas.height!==backing.height){canvas.width=backing.width;canvas.height=backing.height;}
    ctx.setTransform(canvas.width/next.width,0,0,canvas.height/next.height,0,0);ctx.clearRect(0,0,next.width,next.height);
    weights=blend?currentWeights(now):{[next.style]:1};if(blend&&now-blend.began>=blend.duration)blend=null;
    paintedPrimitives=defocused=0;for(const style of STYLES){const opacity=weights[style]||0;if(opacity<.002)continue;const layout=compose({...next,style});palette(next.light,style);paintGeometry(layout,opacity);paintedPrimitives+=layout.lines.length+layout.arcs.length+layout.polygons.length+layout.dots.length;}
    previous=next;dirty=false;painted++;costMs=performance.now()-start;
  }
  function currentWeights(now=performance.now()){return blend?transitionWeights(blend.from,blend.to,now-blend.began,blend.duration):{...weights};}
  function animating(){return active&&!document.hidden&&(!!blend||!!lastActive&&!lastActive.paused&&!lastActive.reduced);}
  function inspect(){return{active,style:previous?.style||null,canvasCount:canvas?1:0,pixels:canvas?canvas.width*canvas.height:0,painted,costMs,transitioning:!!blend,paused:!!lastActive?.paused,reduced:!!lastActive?.reduced,depth:previous?.depth||0,defocused,weights:{...weights},primitives:paintedPrimitives};}
  root.PrismStage={init,sync,frame,animating,inspect};
})(typeof window!=='undefined'?window:globalThis);

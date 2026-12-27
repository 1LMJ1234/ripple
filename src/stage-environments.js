/* The four sets share the audio clock and the caption layout in FeatureStage.
   Only immutable scenery can be shared across canvases, never words or album art. */
(()=>{
  'use strict';
  const {sin,cos,exp,PI,max,min,pow,abs,floor}=Math, tau=2*PI;
  const cache=new WeakMap();
  const clamp=v=>max(0,min(1,v));
  const step=v=>{const x=clamp(v);return x*x*(3-2*x)};
  const rand=n=>{const v=sin(n*133.347+17.22)*47615.93;return v-floor(v)};
  const mix=(a,b,p)=>a+(b-a)*p;
  function hill(u,k){
    const i=floor(u);
    return mix(rand(i+k),rand(i+1+k),step(u-i))-.5;
  }
  function relief(u,seed){
    return hill(5*u,seed)*.64+hill(13*u,seed+37)*.36+hill(39*u,seed+15)*.17+
      hill(98*u,seed+51)*.055+hill(214*u,seed+47)*.024+hill(493*u,seed+81)*.008;
  }
  function paint(c,x,y,a,b,...stops){
    const g=c.createLinearGradient(x,y,a,b);
    stops.forEach((v,i)=>g.addColorStop(i/(stops.length-1),v));return g;
  }
  function spot(c,x,y,r,hex,alpha=1,aspect=1){
    if(alpha<.002||r<=0)return;
    c.save();c.translate(x,y);c.scale(1,aspect);c.globalAlpha*=clamp(alpha);
    const g=c.createRadialGradient(0,0,0,0,0,r);
    g.addColorStop(0,hex);g.addColorStop(1,hex+'00');
    c.fillStyle=g;c.fillRect(-r,-r,2*r,2*r);c.restore();
  }
  function stroke(c,style,width,...v){
    c.strokeStyle=style;c.lineWidth=width;c.beginPath();c.moveTo(v[0],v[1]);
    for(let i=2;i<v.length;i+=2)c.lineTo(v[i],v[i+1]);c.stroke();
  }
  function circ(c,x,y,r,fill){
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=fill;c.fill();
  }
  function block(c,x,y,a,b,r,fill){
    c.beginPath();c.roundRect(x,y,a,b,r);c.fillStyle=fill;c.fill();
  }
  // Static textures have no lyrics, gestures or album data. Build at most
  // one adjacent set off the playback thread. The live camera, performers
  // and reflections always use the current cue on the foreground canvas.
  const staticLayers={
    grand:{wood:pianoBed},
    reef:{sky:seaSky,rocks:(c,w,h)=>reef(c,w,h,false),rim:(c,w,h)=>reef(c,w,h,true)},
    ridge:{back:highlands,ridge6:(c,w,h)=>alpine(c,w,h,6),ridge7:(c,w,h)=>alpine(c,w,h,7)}
  };
  const vessels={piano_action:'grand',tide_reef:'reef',signal_valley:'ridge'};
  const neighbor={grand:'reef',reef:'ridge'};
  const plateScale=(w,h,q)=>min(q?1.2:.75,Math.sqrt((q===2?2300000:1240000)/(w*h)));
  function texture(id,key,w,h,q,offscreen){
    const scale=plateScale(w,h,q);
    const W=Math.ceil(w*scale),H=Math.ceil(h*scale);
    const layer=offscreen?new OffscreenCanvas(W,H):document.createElement('canvas');
    if(!offscreen){layer.width=W;layer.height=H}
    const ctx=layer.getContext('2d',offscreen?{willReadFrequently:true}:{});ctx.scale(W/w,H/h);
    staticLayers[id][key](ctx,w,h);
    // The drawing worker exits after submission. Transfer pixel buffers,
    // never a GPU mailbox whose creating context is about to disappear.
    return offscreen?ctx.getImageData(0,0,W,H):layer;
  }
  if(typeof document==='undefined'&&typeof self==='object'){
    self.onmessage=({data:{id,w,h,q}})=>{
      if(!Object.hasOwn(staticLayers,id)||!(w>0&&h>0))return;
      const layers={};
      for(const key of Object.keys(staticLayers[id]))layers[key]=texture(id,key,w,h,q,true);
      self.postMessage(layers,Object.values(layers).map(image=>image.data.buffer));
    };
    return;
  }
  // Reversing a dissolve can put the same set on two live canvases. Share
  // immutable plates, never the gesture, wave buffers or playback clock.
  // One resolution per set, seven sheets total, each capped by plateScale.
  const recent=new Map();
  const matches=(set,id,w,h,q)=>set?.id===id&&set.w===w&&set.h===h&&set.q===q;
  function closeUnused(set){
    if(set.users||recent.get(set.id)===set)return;
    for(const image of Object.values(set.layers))image.close?.();
  }
  function forget(id){
    const set=recent.get(id);
    if(!set)return;
    clearTimeout(set.timer);recent.delete(id);closeUnused(set);
  }
  function remember(set){
    if(recent.get(set.id)!==set){forget(set.id);recent.set(set.id,set);}
    clearTimeout(set.timer);
    set.timer=setTimeout(()=>forget(set.id),8000);
  }
  function reset(){
    drop();
    for(const id of recent.keys())forget(id);
  }
  let next=null;
  function drop(){
    if(!next)return;
    if(next.layers)for(const image of Object.values(next.layers))image.close();
    next.worker?.terminate();clearTimeout(next.timer);next=null;
  }
  function prepare(id,w,h,q,delay){
    if(!id||!window.Worker||!window.OffscreenCanvas||!window.createImageBitmap||!q||document.hidden||!(w>0&&h>0))return;
    if(matches(next,id,w,h,q)||matches(recent.get(id),id,w,h,q))return;
    drop();
    const job=next={id,w,h,q};
    job.timer=setTimeout(()=>{
      if(next!==job)return;
      if(document.hidden||document.body.dataset.view!=='player')return drop();
      try{
        const worker=job.worker=new Worker('stage-environments.js');
        worker.onmessage=async({data})=>{
          if(next!==job)return;
          worker.terminate();job.worker=null;
          const layers={};
          try{
            for(const [key,value] of Object.entries(data)){
              layers[key]=await createImageBitmap(value);
              if(next!==job){
                for(const image of Object.values(layers))image.close();
                return;
              }
            }
            job.layers=layers;
            clearTimeout(job.timer);job.timer=setTimeout(drop,30000);
            // Paused playback may not have another scheduled frame.
            if(job.refresh)requestAnimationFrame(()=>{
              if(next===job&&!document.hidden&&document.body.dataset.view==='player'&&
                  vessels[document.body.dataset.studioStage]===id)window.ListeningStudio?.stageFrame();
            });
          }catch{
            for(const image of Object.values(layers))image.close();
            if(next===job)drop();
          }
        };
        worker.onerror=()=>{if(next===job)drop()};
        worker.postMessage({id,w,h,q});
        job.timer=setTimeout(drop,3500);
      }catch{drop()}
    },delay);
  }
  if(typeof document==='object'){
    document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
    window.addEventListener('pagehide',reset);
    document.addEventListener('ripple:view-changed',reset);
    const preview=e=>{
      const button=e.target.closest?.('button.qt-stage,button[data-stage-action=select]');
      if(!button)return;
      const id=vessels[button.dataset.style||button.dataset.tool];
      if(id&&typeof state!=='undefined'&&id!==vessels[document.body.dataset.studioStage])
        prepare(id,innerWidth,innerHeight,state.qualityLevel,105);
    };
    document.addEventListener('focusin',preview);
    document.addEventListener('pointerover',preview,{passive:true});
  }
  function releasePlates(map){
    if(!map?.plate)return;
    map.plate.users--;
    closeUnused(map.plate);
    map.plate=null;
  }
  function release(c){
    releasePlates(cache.get(c));
    cache.delete(c);
  }
  function bed(f,id,key){
    const {w,h,c,q}=f;
    let map=cache.get(c);
    const fresh=!map||map.id!==id||map.w!==w||map.h!==h;
    if(fresh){
      releasePlates(map);
      map={id,w,h,q};cache.set(c,map);
    }
    if(fresh||q>map.q){
      const onStage=f.mainStage&&vessels[document.body.dataset.studioStage]===id;
      const saved=onStage&&recent.get(id),fits=matches(next,id,w,h,q);
      if(matches(saved,id,w,h,q)){
        releasePlates(map);
        map.plate=saved;saved.users++;map.q=q;
      }else if(fits&&next.layers&&onStage){
        releasePlates(map);
        map.plate={id,w,h,q,layers:next.layers,users:1};
        map.q=q;next.layers=null;drop();
      }else if(!fresh&&onStage){
        // Keep the last complete set while resolving a larger backing
        // store. Never lower an existing plate or restart on each frame.
        if(plateScale(w,h,q)<=plateScale(w,h,map.q)){
          map.q=q;
        }else if(map.target!==q){
          map.target=q;
          prepare(id,w,h,q,120);
          if(next?.id===id&&next.w===w&&next.h===h&&next.q===q)next.refresh=true;
        }else if(!fits&&!document.hidden){
          // If a worker failed or was displaced by a hover, upgrade once
          // on the visible renderer. Preserve geometry and contact state.
          releasePlates(map);
          map.q=q;
        }
      }
      map.plate??={id,w,h,q:map.q,layers:{},users:1};
      if(onStage&&map.q===q){
        if(next?.id===id)drop();
        if(q&&map.plate.q===q)remember(map.plate);
        else forget(id);
        if(!next&&neighbor[id]&&q>=1)prepare(neighbor[id],w,h,q,180);
      }
    }
    return map.plate.layers[key]??=texture(id,key,w,h,map.q,false);
  }
  function shade({c,w,h},color='#05050b',alpha=.45){
    const g=c.createRadialGradient(w*.5,h*.45,min(w,h)*.18,w*.5,h*.46,Math.hypot(w,h)*.56);
    g.addColorStop(0,color+'00');g.addColorStop(.62,color+'0a');g.addColorStop(1,color);
    c.save();c.globalAlpha*=alpha;c.fillStyle=g;c.fillRect(0,0,w,h);c.restore();
  }
  function flecks(f,color,gate=1,top=.1,deep=.95){
    const {c,m,w,h,light,particles}=f;
    if(!particles||!light)return;
    const n=Math.ceil(54*particles*gate);
    c.save();c.fillStyle=color;
    for(let i=0;i<n;i++){
      const size=.35+rand(i+2.61)**5*2.2;
      const z=(rand(i+7.15)+m*(.024+.024*rand(i+35.7)))%1;
      const x=w*(rand(i+.212)+.021*sin(i+m*.25)),y=h*mix(deep,top,z);
      c.globalAlpha=.52*clamp(light)*sin(PI*z)**2*(.63+.37*sin(m*1.3+i));
      c.beginPath();c.arc(x,y,size,0,tau);c.fill();
    }
    c.restore();
  }
  function captionY({h,inkHeight,inkH},place){
    const limit=max(0,(inkH-inkHeight)*.5-min(h*.024,16));
    return h*.5+max(-limit,min(limit,(place-.5)*inkH));
  }
  function caption(f,place,on,accent,sub,shadow,amount=.8){
    const {c,w,light,words}=f;
    const y=captionY(f,place);
    words(y,on,sub,({fill,x,y,size,width,u,active,timed,rtl,screenX})=>{
      const near=f.hand?f.hand.strength*exp(-(((screenX/w-f.hand.x)/.098)**2)):0;
      let ink=!timed||u<=0?on:accent;
      if(timed&&u>0&&u<1){
        const a=(rtl?-1:1)*width*.5;
        ink=c.createLinearGradient(x-a,y,x+a,y);
        ink.addColorStop(0,accent);ink.addColorStop(u,accent);
        ink.addColorStop(u,on);ink.addColorStop(1,on);
      }
      c.save();c.shadowColor=shadow;c.shadowBlur=min(12,size*.115);c.shadowOffsetY=2;
      fill(ink);
      const pulse=timed&&active?sin(PI*u):0;
      if(pulse||near>.002){
        c.shadowColor=accent;c.shadowBlur=min(22,size*(.17+.065*near));c.shadowOffsetY=0;
        c.globalAlpha*=clamp(amount*light*(pulse*.68+.42*near));fill('#fffbed');
      }
      c.restore();
    },w*.5);
    return y;
  }

  // Grand action viewed from the bass end. Each damper and felt hammer
  // uses the projection of its own note. The shanks swing from fixed pins.
  function pianoBed(c,w,h){
    c.fillStyle=paint(c,0,0,w*.38,h,'#0e090a','#2c1711','#57311c','#1f1210','#060509');
    c.fillRect(0,0,w,h);
    spot(c,w*.83,-h*.08,w*.59,'#f59945',.68,.76);
    c.save();c.translate(w*.49,h*.58);c.rotate(-.153);
    for(let i=-3;i<14;i++){
      const y=h*(i*.043-.57);
      c.fillStyle=paint(c,0,y,0,y+h*.04,'#251815','#744226','#301c13','#140d0c');
      c.fillRect(-w,y,w*2,h*.047);
    }
    for(let i=0;i<64;i++){
      const u=i/63,tx=w*(u*1.52-.87),b=w*(u*2.43-1.9);
      const tw=h*.004*(1-.74*u);
      stroke(c,'#120808',tw+2,b,h*.46,tx,-h*.72);
      stroke(c,paint(c,b,h*.51,tx,-h*.7,'#9d6133','#e1ad68','#4b2b1f','#ffc187','#82552e'),tw,b,h*.46,tx,-h*.72);
      stroke(c,'#fff0cf74',max(.3,tw*.32),b-1,h*.46,tx-1,-h*.72);
    }
    c.restore();
    // Lid reflection falls off rapidly out of focus above the hammer line.
    c.fillStyle=paint(c,0,0,0,h*.64,'#150c09b0','#110a0aee','#100a0add','#27130b8e','#1f0d0900');
    c.fillRect(0,0,w,h*.7);
    for(let i=0;i<29;i++){
      const x=rand(i+14)*w,y=h*rand(i+.32)*.25;
      const r=h*(.002+.03*rand(i+8.2));
      circ(c,x,y,r,'#ffcb8b0e');spot(c,x,y,r*1.8,'#ffbb6d',.1);
    }
    spot(c,.16*w,.04*h,w*.26,'#a85322',.25);
    c.fillStyle=paint(c,0,h*.54,0,h,'#07040700','#0b0606cc','#060508');
    c.fillRect(0,h*.54,w,h*.46);
  }
  function grand(f){
    const {w,h,c,cam,camera,light,score,m,motion,progress,rest,p,again}=f;
    const bass=clamp(score.bass||0),air=clamp(score.air||0);
    const slide=(sin(cam*.24)*.035+p*.024+.014*again)*camera;
    const action=1+.16*p+.1*again;
    const focus=motion?(f.beat?.x??(progress*.7+.16)):.51;
    c.drawImage(bed(f,'grand','wood'),-w*(.05+slide*.37),-h*.05,w*1.10,h*1.1);
    const clock=cache.get(c);
    const audioStep=max(0,m-(clock.mediaTime??m));
    const fingerStep=f.hand?max(0,f.hand.seconds-(clock.gestureTime??0)):0;
    clock.mediaTime=m;clock.gestureTime=f.hand?.seconds;
    const rail=u=>h*(.675-.215*u-.05*camera*rest+.018*sin(cam*.29)*camera);
    c.save();c.lineCap='round';
    for(let j=0;j<4;j++){
      const u0=-.12,u1=1.14;
      const y0=rail(u0)-h*(.098+.012*j),y1=rail(u1)-h*(.044+.0052*j);
      const g=paint(c,0,0,w,0,'#402212','#dca469','#563425','#db9d4c','#ffda96','#73412a');
      stroke(c,'#150908',h*.008,u0*w,y0+1,u1*w,y1+1);
      stroke(c,g,h*.0035,u0*w,y0,u1*w,y1);
      stroke(c,'#ffdda870',.75,u0*w,y0-.8,u1*w,y1-.8);
    }
    const notes=max(12,min(38,Math.round(w/h*15)));
    const keys=f.mainStage?(clock.keys??=[]):null;
    let count=0;
    for(let i=notes+6;i>=-4;i--){
      const t=(i/notes)+slide, u=(1.59*t)/(1+.59*t);
      if(u<-.17||u>1.17)continue;
      const d=1.59/(1+.59*t)**2,b=w/notes*d,X=u*w,Y=rail(u);
      const depth=(1.18-.58*u)*min(w*.078,h*.139);
      const ctr=rest ? .76 : focus;
      const distance=exp(-(((u-ctr)/.096)**2));
      const contact=Y-h*(.091-.047*u);
      const period=.82+rand(i+71)*1.05;
      const local=((m+i*.9248+rand(i)*.8)%period+period)%period-.12;
      // Syllables and touches launch strokes. The string and the felt share
      // a single contact point, including in a paused or oblique view.
      let lift=0,ring=0;
      const play=(age,amount,step=audioStep,sympathetic=false)=>{
        const response=StageDynamics.strike(age,amount,motion,step,sympathetic);
        lift=max(lift,response.lift);ring+=response.ring;
      };
      if(!f.beat)play(local,(.49+.52*distance+.32*bass)*action);
      for(const mark of f.beat?.strikes||[]){
        const delta=abs((u-mark.x)*w)/b;
        if(delta<=.52)play(mark.age,1);
        else if(delta>2.5&&delta<3.55)play(mark.age-.018,.5+.27*air,audioStep,true);
      }
      if(f.hand?.notes)for(const mark of f.hand.notes){
        if(mark.key===i)play(mark.seconds-.085,1,fingerStep);
      }
      lift=clamp(lift);
      const {rootX,rootY,hx,hy,tipX,tipY,turn,scaleY}=StageDynamics.hammer(X,contact,depth,lift);
      if(keys){
        const key=keys[count++]??={};
        key.id=i;key.x=u;key.pitch=b/w;
        key.felt=(tipX-sin(turn)*depth*.43*scaleY)/w;
        key.top=contact/h-.018;
        key.center=(tipY+cos(turn)*depth*.43*scaleY)/h;
        key.bottom=(contact+depth*2.18)/h+.016;
      }
      const gleam=clamp((.29+lift*.38+distance*.47)*light);
      const flicker=clamp(abs(ring));
      const angle=(.26-.085*u);
      for(const a of (u<.21?[-1.7,1.7]:[-2.45,0,2.45])){
        const at=X+a*min(1.2,depth/92),throwX=ring*min(1.32,h*.0015);
        c.globalAlpha=.46+.44*flicker;c.beginPath();
        c.moveTo(at+angle*contact,0);
        c.quadraticCurveTo(at+angle*.48*contact+throwX*.51,contact*.52,at+throwX,contact);
        c.lineTo(at-angle*depth*.56,contact+depth*.56);
        c.lineWidth=u<.21?1.19:.72;c.strokeStyle=u<.21?'#efa15d':'#ffcfa4';c.stroke();
        c.globalAlpha=1;
      }
      if(flicker>.03)spot(c,X,contact,b*.88,'#ffc05f',flicker*.52*light,.15);
      // Back checks and walnut rails, seen through the moving row.
      stroke(c,'#0b0706',b*.52,X,Y+depth*.8,X-b*.3,Y+depth*4.7);
      stroke(c,'#955733',b*.18,X+b*.22,Y+depth*.4,X-b*.1,Y+depth*4.8);
      stroke(c,'#e1aa69',b*.036,X+b*.32,Y+depth*.4,X-b*.05,Y+depth*4.8);
      stroke(c,'#160b07',b*.3,rootX,rootY,hx,hy);
      stroke(c,paint(c,hx-b*.1,0,hx+b*.2,0,'#5c2a15','#e3a760','#6b3518'),b*.19,rootX,rootY,hx,hy);
      c.save();c.translate(tipX,tipY);c.rotate(turn);c.scale(1,scaleY);c.translate(0,.55*depth);
      const size=min(b*.91,depth*.71);
      block(c,-size*.38,-depth*.18,.76*size,.97*depth,size*.18,paint(c,-size*.38,0,size*.35,0,'#2c160f','#9d5928','#f1c487','#83411f','#321508'));
      block(c,-size*.47,-depth*.36,size*.94,depth*.65,size*.33,paint(c,-size*.47,0,size*.45,0,'#4d1213','#d64227','#82171c','#2b0b0a'));
      block(c,-size*.49,-depth*.55,size*.98,depth*.73,size*.4,paint(c,-size*.5,0,size*.46,depth*.1,'#624329','#c39860','#f4d8a5','#c4965c','#583319'));
      block(c,-size*.45,-depth*.52,size*.9,depth*.62,size*.33,paint(c,0,-depth*.52,0,depth*.15,'#fff0cdad','#ffc78b26','#34170c70'));
      // Directional nap follows the felt, with a compressed, brighter crown.
      c.save();c.beginPath();c.roundRect(-size*.49,-depth*.55,size*.98,depth*.73,size*.39);c.clip();
      c.globalAlpha=.29;const nap=f.q===0?4:12;
      for(let j=0;j<nap;j++){
        const start=size*(rand(i*17+j)-.5),y=depth*(rand(i*7.13-j)*.68-.55);
        stroke(c,j%2?'#ffeed5':'#654128',.65,start,y,start+size*.036,y+depth*.032);
      }
      c.restore();
      if(gleam>.1)spot(c,0,-depth*.47,depth*.72,'#ffc16a',gleam*.36,.78);
      c.restore();
      const radius=b*.17;
      circ(c,rootX,rootY,radius,'#190c05');circ(c,rootX,rootY,radius*.77,'#be8c4d');
      stroke(c,'#392314',max(.8,radius*.3),rootX-radius*.5,rootY+1,rootX+radius*.5,rootY-1);
      if(lift>.35)spot(c,X,contact,depth*.92,'#ffcc7d',light*lift*.38,.23);
    }
    c.restore();
    if(keys){keys.length=count;window.StageContact?.keys(keys);}
    spot(c,w*(.82+slide),h*.16,h*.75,'#ed973a',(.24+.08*p+.07*bass)*light);
    f.rect(f.grad(0,h*.63,0,h,'#0d081000','#12090c49','#060405e3'),0,h*.63,w,h*.37);
    shade(f,'#0d0503',.71);flecks(f,'#ffcd84',1.32,.04,.78);
    caption(f,.33,'#fff0d9','#ffce7e','#efd1ab','#271004');
  }

  // A changing grazing angle separates the dark flanks of the waves from
  // the specular band. The moon and its highlights share the same bearing.
  function seaSky(c,w,h){
    c.fillStyle=paint(c,0,0,0,h*.54,'#070f24','#133253','#285974','#4b7c8d','#eea68c');
    c.fillRect(0,0,w,h);
    const mx=(.713+.052)*w/1.104,my=.182*h,r=.044*min(w,h);
    spot(c,mx,my,h*.42,'#b7f5fe',.24);
    spot(c,mx,my,r*2.3,'#eeffff',.34);
    c.beginPath();c.ellipse(mx,my,r*1.02/1.104,r,0,0,tau);c.fillStyle='#e2fdff';c.fill();
    for(let i=0;i<390;i++){
      const u=rand(i+63.1),v=rand(i+407.32)*.42;
      c.globalAlpha=.43*rand(i+.3)*(1-v*1.76);
      circ(c,u*w,v*h,.23+.85*rand(i+421),'#ffffff');
    }
    c.globalAlpha=1;
    for(let n=0;n<13;n++){
      const y=h*(.034+rand(n+3)*.42),a=rand(n+2.4)*w;
      spot(c,a,y,w*(.13+rand(n+5)*.37),'#f8e7ce',.044+rand(n+1.3)*.084,.024);
    }
    for(let j=0;j<3;j++){
      c.beginPath();c.moveTo(-1,h);
      for(let i=0;i<=600;i++){
        const u=i/600;
        const v=(1-step((u-.08)/.43))*.15+step((u-.6)/.33)*.097;
        c.lineTo(u*w,h*(.513+.025*j-(v+.013)*(1+relief(u,17*j+58)*1.5)));
      }
      c.lineTo(w,h);c.closePath();c.fillStyle=['#4b6374','#284458','#102736'][j];c.fill();
    }
    spot(c,.59*w,h*.49,w*.32,'#ffa783',.59,.037);
  }
  function reef(c,w,h,near){
    // Polygonal basalt with cool side light, wet edges and narrow fissures.
    const seed=near?164:9;
    for(let i=0;i<42;i++){
      const u=rand(seed+i+21),v=i/42;
      const X=(i%2?w*(1-u*.36):w*u*.28);
      const scale=.65+.46*v;
      const Y=h*(near?.81+v*.25:.53+v*.22);
      const a=w*(.026+.12*rand(i+seed))*scale*(near?.86:.47);
      const b=h*(.034+.13*rand(i+seed+.32))*scale*(near?.94:.35);
      const slope=rand(seed+i+.14)*.48;
      const outline=[[-1,.1],[-.91,-.31],[-.43,-.95+slope],[-.12,-1],[.63,-.75],[.78,-.6],[1,.08],[.12,.18]];
      // A dark, foreshortened reflection shares the foot of each stone.
      // Leave gaps between the slivers of light at its waterline.
      const lean=(rand(seed+i*.48)-.5)*.35;
      const foot=Y+b*.123;
      spot(c,X,foot,a*1.48,'#010d19',.63,max(.047,.219*b/a));
      c.save();c.translate(X,foot);
      c.scale(i%3?a:-a,-b*.58);c.rotate(-lean*.6);
      c.beginPath();
      outline.forEach(([x,y])=>c.lineTo(x,y-.05));c.closePath();
      c.fillStyle=paint(c,0,.13,0,-1.02,'#06172dcc','#12324668','#20344300');
      c.fill();c.restore();
      if(!near)for(let l=0;l<7;l++){
        const u=rand(seed+i*.924+l*13)-.5;
        const dx=a*u*2.12,dy=b*(.17*rand(53.6*i+l)+.095);
        stroke(c,l%3===1?'#50768150':'#b8e3ea90',.48+scale*.56,X+dx,foot+dy,X+dx+a*.18,foot+dy-.18);
      }
      c.save();c.translate(X,Y);c.scale(i%3?a:-a,b);c.rotate(lean);
      const gradient=paint(c,.16,-1,-.17,.1,near?'#28424f':'#274d5f','#081621','#030a14');
      c.beginPath();outline.forEach(([x,y])=>c.lineTo(x,y));c.closePath();c.fillStyle=gradient;c.fill();
      c.clip();
      for(let j=0;j<7;j++){
        const z=rand(i+j*11.1)-.5;
        c.fillStyle=['#b8e6f524','#010d197e','#29778110','#00061372'][j%4];
        c.beginPath();c.moveTo(z*2,-1.22);c.lineTo(z*1.56-.28,.17);c.lineTo(z-.25,-.43);c.fill();
      }
      c.fillStyle='#aecfe422';c.beginPath();c.moveTo(-1,-1);c.lineTo(1,-1);c.lineTo(.63,-.7);
      c.lineTo(-.31,-.72+slope);c.lineTo(-1,-.26);c.fill();
      stroke(c,'#b6e1e467',1.3/b,-.91,-.31,-.43,-.95+slope,-.12,-1,.63,-.75);
      c.restore();
    }
  }
  // Two refracted ridges travel out from each true impulse. At the grazing
  // angle most of a crest is unlit, so draw glints and a broken wake.
  function waterTouch(f){
    const {c,w,h,hand,light}=f;
    if(!hand||!light)return;
    const marks=hand.ripples,tip=StageDynamics.pool(hand.x,hand.y,0,w/h);
    c.save();c.lineCap='round';
    c.beginPath();c.rect(0,StageDynamics.waterline*h,w,h);c.clip();
    if(hand.wet)spot(c,tip.x*w,tip.y*h,h*.142,'#91ede3',.27*hand.strength*light,.22);
    for(const side of [-1,1]){
      let last;
      for(const p of hand.points){
        if(p.y<StageDynamics.waterline||p.seconds>.55){last=null;continue;}
        const x=p.x*w,y=p.y*h+side*h*(.003+.028*p.seconds);
        if(last){
          c.globalAlpha=clamp(hand.strength*(.55-p.seconds)*light*.6);
          stroke(c,side<0?'#d2fffa':'#77bccc',max(.7,h*.0023),last.x,last.y,x,y);
        }
        last={x,y};
      }
    }
    for(const pt of marks){
      // A short luminous crown and ballistic spray at the actual water
      // contact. Paint before both basalt passes, including its reflection.
      if(pt.seconds<.47){
        const seed=pt.x*189+pt.y*43,glow=hand.strength*light;
        const hit=glow*exp(-pt.seconds*9);
        c.globalAlpha=1;
        spot(c,pt.x*w,pt.y*h,h*.061,'#c1fffe',hit*.86,.21);
        spot(c,pt.x*w,pt.y*h,h*.027,'#ffffff',hit,.12);
        const count=min(24,Math.ceil(16*f.particles));
        for(let i=0;i<count;i++){
          const k=rand(seed+i),angle=2.4*i+seed;
          const d=StageDynamics.drop(pt.y,pt.seconds,k,angle);
          if(!d)continue;
          const x=pt.x*w+h*d.dx,base=pt.y*h+h*d.dy,dy=d.height*h;
          const size=max(.65,h*(.00065+.0012*k));
          c.globalAlpha=clamp(glow*d.alpha*.41);
          stroke(c,'#9cffff',size,x-1.7*size,base+dy*.32,x+size,base+dy*.32);
          c.globalAlpha=clamp(glow*d.alpha*(.57+.43*k));
          circ(c,x,base-dy,size,'#e5fffc');
        }
      }
      for(let j=0;j<2;j++){
        const age=pt.seconds-j*.113;
        if(age<=0||age>=1.23)continue;
        const wave=StageDynamics.pool(pt.x,pt.y,age,w/h);
        const alpha=hand.strength*light*wave.alpha*min(1,age*17);
        if(alpha<.012)continue;
        const radX=wave.rx*w,radY=wave.ry*h;
        for(let wing=0;wing<4;wing++){
          const theta=.32+wing*PI*.5+.22*sin(pt.x*20+wing+j);
          c.globalAlpha=clamp(alpha*(.84-.35*j)*(wing%2?.92:.54));
          c.lineWidth=max(.55,h*.002*(1-age/1.23));
          c.strokeStyle=wing<2?'#defcfa':'#72b8c8';
          c.beginPath();
          for(let n=0;n<=23;n++){
            const a=theta+n*.045;
            const r=1+.021*sin(a*9+7*pt.x+age*2)+.014*sin(15*a-5*age);
            const x=wave.x*w+radX*cos(a)*r;
            const y=wave.y*h+radY*sin(a)*r+min(1,4*age)*.72*sin(a*16+age*3);
            if(!n)c.moveTo(x,y);else c.lineTo(x,y);
          }
          c.stroke();
        }
      }
    }
    c.restore();
  }
  // Wave-space colour ramp, from the penumbra behind a breaking crest
  // through its bright rim to diffuse water in front. Reuse a small band
  // of pixels per wave rather than blurring the stage at display scale.
  function waveLight(c,shape,w,h,fade,light){
    const {front,curl,n}=shape;
    // Keep the small bands across automatic quality changes. Quality tunes
    // the independent glints and spray, leaving the crest continuous.
    const scale=min(.8,Math.sqrt(800000/(w*h)));
    if(!shape.sheet){
      const W=Math.ceil(w*scale),H=Math.ceil(h*.36*scale)+12;
      const sheet=document.createElement('canvas');
      sheet.width=W;sheet.height=H;
      const context=sheet.getContext('2d'),image=context.createImageData(W,H);
      const pixels=new Uint32Array(image.data.buffer),ramp=new Uint32Array(513);
      for(let i=0;i<ramp.length;i++){
        const t=(i-160)/96;
        const lip=exp(-t*t*9.5),wash=exp(-((t-.45)**2)*1.16);
        const undertow=exp(-((t-1.36)**2)*.84);
        const alpha=clamp(.59*lip+.31*wash+.26*undertow);
        const r=9+55*wash+139*lip,g=42+109*wash+104*lip,b=63+105*wash+92*lip;
        ramp[i]=Math.round(r)|(min(255,g)<<8)|(min(255,b)<<16)|(Math.round(255*alpha)<<24);
      }
      Object.assign(shape,{sheet,context,image,pixels,ramp});
    }
    const {sheet,context,image,pixels,ramp}=shape,{width:W,height:H}=image;
    let lo=h,hi=0;
    for(let i=0;i<=n;i++){
      lo=min(lo,front[i]-1.7*curl[i]);hi=max(hi,front[i]+3.7*curl[i]);
    }
    lo=floor(lo*scale)-1;
    const used=min(H,Math.ceil(hi*scale)-lo+2);
    pixels.fill(0,0,used*W);
    for(let i=0;i<W;i++){
      const u=(i+.5)*n/W,k=floor(u),t=u-k;
      const at=mix(front[k],front[k+1],t)*scale-lo;
      const width=mix(curl[k],curl[k+1],t)*scale;
      const start=max(0,floor(at-width*1.67)),end=min(used,Math.ceil(at+width*3.67));
      const step=96/max(.5,width);
      let color=160+(start+.5-at)*step;
      for(let j=start;j<end;j++,color+=step)pixels[j*W+i]=ramp[color|0]||0;
    }
    context.putImageData(image,0,0,0,0,W,used);
    c.globalAlpha=fade*clamp(.78+.19*light);
    c.drawImage(sheet,0,0,W,used,0,lo/scale,w,used/scale);
  }
  // Resolve each wavefront once. The illuminated lip, the translucent
  // face, the foam patches and the spray all use this same surface.
  function breaker(f,j,k,tide,amp,mx){
    const {c,h,w,m,particles,light}=f;
    const wave=StageDynamics.shoal(k),fade=wave.dissipate;
    if(fade<.001)return;
    const phase=m*.43+j*2.08,high=.532+.395*wave.distance+tide*k;
    const height=h*wave.height*fade*(1+.56*amp);
    const n=min(248,max(104,Math.ceil(w/5)));
    const map=cache.get(c);
    const bank=map.breakers??=[];
    let shape=bank[j];
    if(shape?.n!==n){
      shape=bank[j]={n,rock:new Float32Array(n+1),noise:new Float32Array(n+1),
        front:new Float32Array(n+1),run:new Float32Array(n+1),curl:new Float32Array(n+1)};
      for(let i=0;i<=n;i++){
        shape.rock[i]=relief(i/n,32+j);
        shape.noise[i]=rand(417*j+i);
      }
    }
    const {front,run,curl,rock,noise}=shape;
    const dx=w/n;
    for(let i=0;i<=n;i++){
      const u=i/n;
      const swell=.54*sin(9*u+phase)+.38*cos(23*u-phase*.45)+rock[i];
      const lip=step(.43+.39*sin(19*u+phase)+.24*sin(51*u-phase*.55)+.48*rock[i]);
      front[i]=max(h*.507,h*(high+.047*abs(u-.5))+height*(swell+.052*sin(i*.9+m*.85)));
      // The crest breaks in sections as it shoals. Only the steepest
      // sections leave a thick, turbulent patch of white water.
      run[i]=.084+.88*lip;
      curl[i]=height*(.062+run[i]*(.223+.088*noise[i]))+.64;
    }
    c.save();
    waveLight(c,shape,w,h,fade,light);
    // Short light facets are wider under the moon. Break up the foam
    // before it reaches a headland instead of tracing parallel strokes.
    c.lineCap='round';c.strokeStyle='#dcfffd';
    for(let pass=0;pass<3;pass++){
      c.beginPath();
      for(let i=0;i<n;i++){
        const u=i/n;
        const moon=1-step(abs(i*dx-mx)/(.16*w));
        const portion=run[i]*(.93+.18*sin(u*32+phase*1.13))+.19*moon-.09*pass;
        const extent=step((portion-noise[(i+33*pass)%n])*7);
        if(extent<.02)continue;
        const t=.96*pass*noise[(i+7)%n];
        const off=t*curl[i]-.25;
        c.moveTo(i*dx,front[i]+off);
        c.lineTo((i+(.3+.8*portion)*extent)*dx,mix(front[i],front[i+1]+sin(i+phase)*.68,extent)+off);
      }
      c.lineWidth=(.58+.9*k)*(pass===0?1:.76);
      c.globalAlpha=clamp(fade*(.45-.079*pass)*(.55+.45*light));
      c.stroke();
    }
    // Particles have stable birth sites and a finite flight. The projection
    // rises under an impulse and falls back to the moving water surface.
    c.fillStyle='#e4fffb';
    for(let i=0;i<280*particles;i++){
      const u=rand(i+37*j+.5),a=floor(u*n),b=u*n-a;
      const strength=mix(run[a],run[a+1],b);
      if(strength<.12)continue;
      const z=rand(i+25.72),life=.29+z*.58;
      const age=(m/life+rand(i+233.31))%1;
      const flight=4*age*(1-age);
      const y=mix(front[a],front[a+1],b)-height*flight*strength*(.12+.63*z*z);
      const x=u*w+age*height*(rand(i+762)-.5)*.64;
      const size=.54+(.52+1.46*k)*rand(i+155);
      c.globalAlpha=clamp(fade*flight*(.23+.56*strength)*(.66+.34*light));
      c.fillRect(x,y,size,size*(.52+.58*z));
    }
    c.restore();
  }
  function tide(f){
    const {c,w,h,m,light,cam,camera,motion,p,score,q,again}=f;
    // A touch makes a local wake. Neither the entire sea level nor the
    // basalt shelf rises when a finger crosses the water.
    const tide=motion*(.019*sin(m*.65)+.013*(score.bass||0))+.045*p;
    // Keep the lunar disc and its glints on the same vertical plane even at full pan.
    const pan=max(-.049,min(.049,camera*(sin(cam*.145)*.024+again*.018))),mx=(.713+pan)*w;
    const horizon=h*StageDynamics.waterline;
    const sky=bed(f,'reef','sky');
    c.drawImage(sky,w*(pan-.052),-h*.01,w*1.104,h*1.02);
    f.rect(f.grad(0,horizon,0,h,'#d59b82','#285e73','#143d55','#0a2b40','#071623'),0,horizon,w,h-horizon);
    spot(c,mx,horizon+h*.09,h*.42,'#bbebfb',.28*light,.63);
    const amp=clamp((score.bass||0)*.74+p*.6+again*.25);
    const count=[66,96,148][q]||130;
    for(let k=1;k<=count;k++){
      const v=k/count,depth=v*v;
      const y=horizon+h*.504*depth;
      const phase=m*(.8+.06*v)*motion;
      const a=w*(.012+.078*depth);
      for(let n=0;n<12;n++){
        const seed=k*12+n;
        const x=w*rand(seed+.21)+a*.67*sin(seed*.77+phase);
        const dd=abs((x-mx)/w),r=pow(max(0,1-dd/(.072+.24*v)),4);
        const flicker=.5+.5*cos(k*.37+phase*1.52+rand(seed+204)*5);
        const weight=(.21+flicker*.79);
        c.globalAlpha=clamp(weight*(.05+.19*rand(seed+.114)+r*.61*light));
        const len=a*(.34+rand(seed+5.1)*1.71)*weight;
        const delta=(.47+3.5*depth)*sin(.9*k+phase-.7*n);
        const thick=max(.46,(.54+1.83*depth)*weight);
        c.fillStyle=r>.34?'#deffff':n%2?'#7bb9ce':'#001225';
        c.beginPath();c.ellipse(x,y+delta,len*.52,thick*.54,.03*sin(phase+k+n*.235),0,tau);c.fill();
      }
    }
    c.globalAlpha=1;
    for(let j=0;j<3;j++)breaker(f,j,(max(0,m)*.106*motion+j/3)%1,tide,amp,mx);
    if(f.beat)spot(c,f.beat.x*w,h*.57,h*.145,'#affffa',.42*light*f.beat.strength,.22);
    spot(c,w*.5,h*.37,w*.42,'#062437',.45,.4);
    const y=captionY(f,.346);
    f.reflection(w/2,y+f.inkHeight*.52,'#bfefff',.055*sin(m),.51,true);
    waterTouch(f);
    // Opaque rock faces occlude every water pass, including touch glints.
    // Place the stable singing line last when a portrait layout is tight.
    c.drawImage(bed(f,'reef','rocks'),w*(pan*1.4-.073),0,w*1.146,h);
    c.drawImage(bed(f,'reef','rim'),w*(pan*2.2-.111),0,w*1.222,h*1.021);
    caption(f,.346,'#f1fbff','#a6fff5','#e1fafb','#00142b');
    shade(f,'#010f20',.58);
  }

  function mountain(u,k){
    const d=abs(u-.53);
    const sway=.05*sin(u*8+k*3.65);
    const gap=1-step((d-.035)/.5);
    const pitch=relief(u+.41*k,41+35*k);
    return .21+k*.055+gap*(.15+.04*k)+sway+pitch*(.23+.03*k)-.13*d;
  }
  function pine(c,x,y,d,lean){
    c.moveTo(x-d*.09,y+d*.07);
    for(let k=0;k<4;k++){
      c.lineTo(x+d*(-.38+.065*k+lean*k*.18),y-d*(.084+.205*k));
      c.lineTo(x+d*(-.11+.02*k+lean*k*.18),y-d*(.275+.178*k));
    }
    c.lineTo(x+lean*d,y-d);
    for(let k=3;k>=0;k--){
      c.lineTo(x+d*(.11-.02*k+lean*k*.18),y-d*(.275+.178*k));
      c.lineTo(x+d*(.38-.065*k+lean*k*.18),y-d*(.084+.205*k));
    }
    c.lineTo(x+d*.09,y+d*.07);c.closePath();
  }
  function alpine(c,w,h,k){
    const sky=['#d48672','#b16762','#955967','#704457','#49354c','#302d42','#1c2032','#101a29'];
    const haze=['#f9b795','#ffc198','#ed9985','#d88577','#a86c67','#724655','#462f42','#1c1e30'];
    // Sample one silhouette per layer. Clip sunlight only to the bare ridge,
    // never to thousands of tiny tree edges. One path per tint keeps the first
    // frame cheap even in software rendering.
    const n=1380,heights=new Float32Array(n+1);
    c.beginPath();c.moveTo(0,h);
    for(let j=0;j<=n;j++){
      heights[j]=mountain(j/n,k)*h;
      c.lineTo(w*j/n,heights[j]);
    }
    c.lineTo(w,h);c.closePath();
    const fill=paint(c,0,h*(.16+k*.055),0,h*(.45+k*.085),sky[k],sky[k],haze[k]);
    c.fillStyle=fill;c.fill();
    c.save();c.clip();
    const groups=Array.from({length:6},()=>new Path2D());
    for(let j=0;j<n-6;j+=3){
      const u=j/n,v=heights[j],a=min(.043,(heights[j+6]-v)*.0034);
      if(a<=.0035)continue;
      const path=groups[min(5,Math.round(a/.007)-1)];
      path.moveTo(w*u,v);path.lineTo(w*(u+.008),v);
      path.lineTo(w*(u+.074*relief(u,193+k)),v+.135*h);path.closePath();
    }
    groups.forEach((g,j)=>{c.fillStyle='rgba(255,188,127,'+(.007*(j+1))+')';c.fill(g)});
    c.restore();
    if(k>=3){
      const trees=670-k*48;
      for(let i=0;i<trees;i++){
        if(i%64===0)c.beginPath();
        const u=rand(i+k*201);
        pine(c,w*u,heights[Math.round(u*n)]+h*.004,(.002+.035*(k-3)**2/16)*h*(.38+rand(i+5.1)),(rand(i+8)-.5)*.29);
        if(i%64===63||i===trees-1)c.fill();
      }
    }
  }
  function highlands(c,w,h){
    c.fillStyle=paint(c,0,0,0,h*.68,'#413550','#99536a','#ef876d','#ffa86d','#ffd499','#e48261');
    c.fillRect(0,0,w,h);
    spot(c,.35*w,.237*h,h*.5,'#ffb460',.78);
    circ(c,.348*w,.243*h,h*.067,'#ffe6aa');
    for(let i=0;i<37;i++){
      const u=rand(i+52.2),v=rand(i+89.73);
      spot(c,w*u,h*(v*.34+.04),w*(.06+.32*rand(i+114)),'#ffdd9d',.07+.13*rand(i+87),.004+.044*rand(i+7));
    }
    for(let j=0;j<5;j++)alpine(c,w,h,j);
    spot(c,w*.5,h*.61,w*.44,'#fb9c72',.44,.17);
    alpine(c,w,h,5);
  }
  function tower(f,x,y,H,pulse,site){
    const {c,light}=f,W=H*.058,strokeColor='#161c2a';
    for(let i=-1;i<=1;i+=2){
      // End each stay a little below its own ridge. The pines and ridge
      // are composited over it, including when the camera zooms.
      const u=site.u+i*H*.45/site.width,Y=f.h*(mountain(u,site.k)+.01);
      for(const v of [.32,.57,.81])stroke(c,'#251a2caa',.69,x,y-H*v,x+i*H*.45,Y);
    }
    const cx=(j,k)=>x+j*W*(.2+.8*(1-k/14)**1.6);
    for(let j=0;j<14;j++){
      const a=y-j*H/14,b=y-(j+1)*H/14;
      const L=cx(-1,j),R=cx(1,j),lp=cx(-1,j+1),rp=cx(1,j+1);
      const color=j%4<2?strokeColor:'#542d32';
      stroke(c,color,max(1,W*.093),L,a,lp,b,rp,b,R,a);
      stroke(c,'#241e2c',.74,L,a,rp,b);stroke(c,'#241e2c',.66,R,a,lp,b);
      stroke(c,'#ffb85d9c',.6,lp+.8,b,L+.8,a);
      if(j===10||j===13){
        c.fillStyle='#1e1e29';c.fillRect(x-W*.8,b,W*1.6,2);
        for(const side of [-1,1])c.fillRect(x+W*.69*side,b-H*.066,2,H*.083);
      }
    }
    stroke(c,'#22182a',1.3,x,y-H,x,y-H*1.15);
    for(const k of [1.15,.76,.51]){
      const Y=y-H*k;
      spot(c,x,Y,(.125+.064*site.echo)*H,'#ff470e',pulse*.72*light);
      if(site.echo>.01)spot(c,x,Y,.14*H,'#ffce82',site.echo*.88*light,.085);
      circ(c,x,Y,.92+1.6*pulse,'#ff9566');
      circ(c,x,Y,.6+pulse,'#ffffd6');
    }
  }
  function valley(f){
    const {w,h,c,m,camera,cam,light,particles,p,again,score,motion,progress,rest}=f;
    const hand=f.hand;
    const drift=(.026*sin(.174*cam)+p*.014+(hand?hand.dx*hand.strength*.038:0))*camera;
    const open=(.032*p+.048*again+.014*rest)*camera;
    const power=clamp(.24+(score.voice||0)*.48+(score.swell||0)*.28);
    const back=bed(f,'ridge','back'),map=cache.get(c);
    const bx=w*(drift*.25-.025),by=-h*(.02+.22*open);
    c.drawImage(back,bx,by,w*1.05,h*1.05);

    // Build each hamlet once in the same coordinates as the painted slopes.
    // Layer 4 shares the background sheet with layer 5. The nearer ridges
    // are painted separately and naturally mask buildings and their glow.
    if(!map.valley){
      const row=[[],[],[]],nodes=[];
      function mast(k,u,H,z){
        const site={k,u,H:H*h,z,v:mountain(u,k)+.022};
        nodes.push(site);return site;
      }
      const left=mast(7,.236,.24,0),right=mast(6,.793,.163,1);
      const stops=[[7,.253],[6,.229],[5,.241],[5,.276],[5,.334],[5,.379],[5,.46],[5,.495],
        [4,.517],[4,.544],[4,.59],[4,.637],[5,.717],[5,.751],[6,.758],[7,.738]];
      for(let j=0;j<stops.length;j++){
        const [k,x]=stops[j];
        const n=4+floor(4*rand(j+89));
        for(let i=0;i<n;i++){
          const seed=j*37+i,delta=(rand(seed+.72)-.5)*.043;
          const u=x+delta;
          const v=mountain(u,k)+.021+rand(seed+7)*.048;
          if(v>.985||k===4&&v>mountain(u,5)-.018)continue;
          const z=(j+1+delta*11)/(stops.length+1);
          const r=max(.91,min(1.43,h/835))*(.93+.39*rand(seed+4.2))*(1+(k-4)*.37);
          const node={k,u,v,z,r,trim:rand(seed+.1)};
          nodes.push(node);row[max(0,k-5)].push(node);
        }
      }
      map.valley={left,right,row,nodes};
    }
    const view=map.valley,{nodes,row,left,right}=view;
    for(const site of [left,right]){
      const a=site.k-5,scale=1+.194*a-open;
      site.width=w*scale;site.start=w*(.5-.5*scale+drift*a*.57);
    }
    for(const node of nodes){
      const plane=node.k===6?right:node.k===7?left:null;
      node.x=plane?plane.start+plane.width*node.u:bx+node.u*w*1.05;
      node.y=plane?h*node.v:by+node.v*h*1.05;
    }

    // Compare the pointer with the visible mast segment or the projected
    // window. A touch above the sky line must not turn on a distant lamp.
    if(!hand)view.contact=null;
    else{
      const x=hand.x*w,y=hand.y*h,t=hand.seconds;
      let touch=view.contact;
      if(!touch||t<touch.time||hand.fromX!==touch.fromX||hand.fromY!==touch.fromY){
        touch=view.contact={fromX:hand.fromX,fromY:hand.fromY,waves:[],node:null};
      }
      touch.time=t;
      if(touch.x==null||abs(x-touch.x)+abs(y-touch.y)>3){
        let best=1,hit=null;
        for(const node of nodes){
          const Y=node.H?max(node.y-1.15*node.H,min(node.y-.022*h,y)):node.y;
          const r=node.H?max(24,min(w*.056,h*.09)):max(31,min(w*.068,h*.114));
          const d=((node.x-x)**2+(Y-y)**2)/(r*r);
          if(d>=best)continue;
          // Test visibility only for potential hits, never read back the canvas.
          const behind=site=>Y>=h*mountain((node.x-site.start)/site.width,site.k);
          if((node.k<6&&behind(right))||(node.k<7&&behind(left)))continue;
          best=d;hit=node;
        }
        if(hit&&(!touch.node||abs(hit.z-touch.node.z)>.018)&&
            (!touch.waves.length||t-touch.waves.at(-1).start>.048)){
          touch.waves.push({z:hit.z,start:t});
          if(touch.waves.length>5)touch.waves.shift();
        }
        touch.node=hit;touch.x=x;touch.y=y;
      }
    }
    const contact=view.contact,pulse=rest?(m*.16)%1:(f.beat?.progress??progress);
    for(const node of nodes){
      let echo=0;
      if(contact){
        const active=contact.node;
        if(active){
          const norm=h*.063;
          echo=hand.strength*exp(-(((node.x-active.x)**2+(node.y-active.y)**2)/(norm*norm)));
        }
        for(const wave of contact.waves){
          // Propagate both ways from the struck lamp. Gesture time keeps
          // the response alive when playback is paused.
          const delay=hand.seconds-wave.start-.74*abs(node.z-wave.z);
          if(delay>0&&delay<.52)echo=max(echo,step(delay/.041)*exp(-5.9*delay)*clamp(2*hand.strength));
        }
      }
      node.echo=echo;
    }

    function homes(group){
      for(const lamp of group){
        const {x,y,z,r,trim,echo}=lamp;
        const sung=motion*exp(-(((z-pulse)*6)**2));
        const hot=clamp(power*.53+.76*sung+echo);
        const a=clamp((.42+.42*hot+.4*echo)*(.63+.37*trim)*light);
        // The dark roof, lit window and warm light on the ground share
        // one footing. The highlight travels along the existing path.
        if(r>.92){
          c.fillStyle=lamp.k===7?'#0d1120':lamp.k===4?'#46243194':'#20182aa8';
          c.fillRect(x-1.36*r,y-.86*r,r*3,r*1.6);
          c.beginPath();c.moveTo(x-1.8*r,y-.75*r);c.lineTo(x-r*.57,y-1.82*r);
          c.lineTo(x+.94*r,y-1.82*r);c.lineTo(x+r*2,y-.72*r);c.fill();
          if(r>1.68)c.fillRect(x+.52*r,y-2.2*r,r*.45,.91*r);
        }
        if(hot>.24)spot(c,x,y,r*(4+hot*2+echo*6),'#ff913f',a*(hot*.52+echo*.27),.78);
        c.globalAlpha=a;
        c.fillStyle=echo>.27?'#fff9d8':trim>.62?'#fff3c7':'#ffc380';
        c.fillRect(x-r*.71,y-r*.53,max(1,r*.86),max(1,r*.96));
        if(r>1.17)c.fillRect(x+r*.63,y-r*.53,r*.57,r*.8);
        c.globalAlpha=1;
        if(echo>.08)spot(c,x,y+r*.72,r*6.5,'#ffd384',a*echo*.83,.27);
      }
    }
    homes(row[0]);
    for(const site of [right,left]){
      const strength=motion*(.5+.5*cos(2.47*m+(site.k===7?0:-1.6)))**6;
      const sung=f.beat?f.beat.strength*exp(-(((f.beat.x-site.x/w)/.34)**2)):0;
      tower(f,site.x,site.y,site.H,clamp(.18+.57*strength+.95*site.echo+.47*sung),site);
      c.drawImage(bed(f,'ridge','ridge'+site.k),site.start,0,site.width,h);
      homes(row[site.k-5]);
      if(site.k===6)spot(c,w*.63,h*.75,.61*w,'#b56d70',.3,.13);
    }
    // Low clouds pass in front of the nearest relay, without obscuring the lyric.
    for(let i=0;i<5;i++)spot(c,w*(.12+.21*i+.04*sin(m*.115+i)),h*(.86+sin(i*31)*.049),w*.43,'#aa92a7',.074,.07);
    for(let i=0;i<min(13,12*particles);i++){
      const z=rand(245+i),phase=(m*.032+i/54+.53)%1,tilt=sin(phase*PI*2+i*.31)*.31;
      const wing=sin(12*m+i*.7+z*.4)*(.45+.39*sin(.93*m+i*.71));
      const X=(phase*1.4-.2)*w,Y=h*(.176+.02*z+abs(i-5)*.0065+sin(phase*tau+i*.13)*.041);
      const b=h*(.0023+.0036*z);
      c.save();c.translate(X,Y);c.rotate(tilt);c.lineWidth=.62+.75*z;c.strokeStyle='#372736b4';
      c.beginPath();c.moveTo(-b,b*wing);
      c.quadraticCurveTo(-b*.43,-b*.5,0,0);c.quadraticCurveTo(b*.45,-b*.5,b,b*wing);
      c.stroke();c.restore();
    }
    shade(f,'#0d0d23',.55);
    spot(c,w*.48,h*.609,h*.51,'#171734',.52,.4);
    caption(f,.586,'#ffead8','#ffd591','#fff0da','#190d24');
  }

  // The cloth surface is integrated across a sequence of ribbons. Folds
  // are fixed to the overhead rail; only the free hem catches the draft.
  const dye=[
    [[22,6,21],[138,24,38],[232,101,62]],
    [[26,3,15],[170,22,41],[251,111,62]],
    [[36,3,15],[223,74,53],[255,214,145]],
  ];
  // One scanline crosses many folds. Invert the two monotonically curved
  // seams once per output height, then sample a woven strip along the 24
  // live guide threads. This avoids 1,600 full-height antialiased vector
  // paths per frame, while the tieback, hem and fold normals can all bend.
  const segments=24,samples=segments*32;
  function acquireFabric(f,side,layer){
    const {c,w,h,q}=f;
    let map=cache.get(c);
    if(!map||map.id!=='cloth'||map.w!==w||map.h!==h||map.q!==q){
      releasePlates(map);
      map={id:'cloth',w,h,q,guides:[]};cache.set(c,map);
    }
    const key=(side+1)*3+layer;
    if(map[key])return map[key];
    const sheet=document.createElement('canvas');
    const r=min([.52,.74,1][q]||.7,Math.sqrt([305000,590000,1050000][q]/(w*h))||1);
    const W=sheet.width=Math.ceil(w*r*[.57,.48,.38][layer]),H=sheet.height=Math.ceil(h*r);
    const ctx=sheet.getContext('2d'),image=ctx.createImageData(W,H);
    const pixels=new Uint32Array(image.data.buffer),ramp=new Uint32Array(samples+1);
    // The three layers share the rail and gather height on each side.
    const field={sheet,ctx,image,pixels,ramp,W,H,r,extent:new Int32Array(H)};
    map[key]=field;
    const guides=map.guides[side+1];
    if(guides){field.rows=guides;return field}
    const rows=field.rows=map.guides[side+1]=new Float32Array(H*5),tie=.62+.043*side;
    for(let j=0;j<H;j++){
      const y=(j+.5)/H,lower=y>tie,[a,b,d,e]=lower?[tie,tie*1.14,.89,1]:[0,.23,tie*.86,tie];
      let lo=0,hi=1;
      for(let i=0;i<13;i++){
        const t=(lo+hi)*.5,v=1-t;
        if(v*v*v*a+3*v*v*t*b+3*v*t*t*d+t*t*t*e<y)lo=t;else hi=t;
      }
      const t=(lo+hi)*.5,v=1-t;
      rows[j*5]=lower?3:0;
      rows[j*5+1]=r*v*v*v;rows[j*5+2]=r*3*v*v*t;
      rows[j*5+3]=r*3*v*t*t;rows[j*5+4]=r*t*t*t;
    }
    return field;
  }
  function clothRows(field,threads){
    const {ctx,image,pixels,ramp,rows,W,H,extent}=field;
    let dirty=0;
    for(let j=0,base=0;j<H;j++,base+=W){
      const k=j*5,b=rows[k],u=rows[k+1],v=rows[k+2],p=rows[k+3],r=rows[k+4];
      let x=0,left=0;
      for(let i=1;i<=segments;i++){
        const thread=threads[i];
        const right=thread[b]*u+thread[b+1]*v+thread[b+2]*p+thread[b+3]*r;
        if(right<=left)continue;
        const end=min(W,(right+.5)|0),stride=32/(right-left);
        let ix=(i-1)*32+(x+.5-left)*stride;
        for(;x<end;x++,ix+=stride)pixels[base+x]=ramp[ix|0];
        left=right;
      }
      dirty=max(dirty,x,extent[j]);
      if(x<extent[j])pixels.fill(0,base+x,base+extent[j]);
      extent[j]=x;
    }
    if(dirty)ctx.putImageData(image,0,0,0,0,dirty,H);
  }
  function veil(f,side,layer,opening){
    const {c,w,h,cam,m,camera,score,light,q}=f;
    const depth=[.22,.58,1][layer];
    const offset=side*2.4+layer*.8;
    const phase=m*.49+offset;
    const swing=StageDynamics.cloth(side,layer,1,f.hand);
    const knotSpring=StageDynamics.cloth(side,layer,.62+.043*side,f.hand);
    const wind=sin(phase)*.08*depth+(score.air||0)*.017;
    const rail=[.33,.265,.195][layer]*w;
    // Each rod stays fixed overhead. A pull first moves the tieback,
    // then an underdamped wave drifts into the free hem.
    const breadth=rail*(1.28+.086*side);
    const X=rail+(-opening*(.084+layer*.009)+side*.01*camera*cos(cam*.37))*w;
    const neck=.68+wind*.43;
    const chroma=dye[layer];
    const field=acquireFabric(f,side,layer);
    const depthY=(.62+.043*side)*h;
    // Along a single thread the shading stays continuous from rail to hem.
    // Interpolate the outline with a common tangent at the tieback.
    function strand(u){
      const drift=.048*sin(phase+u*8.2)*depth;
      const room=field.W/field.r-2;
      // A tieback never passes through its support. Give the hem more
      // freedom but keep its outer seam inside the fabric raster.
      const haunch=max(.04*w,min(room,X*(1.38+drift+wind)+w*swing*.81));
      const hem=max(0,min(room,u*haunch+.044*X*sin(u*12+phase)));
      const knot=u*max(.034*w,min(room,X*(neck+.036*sin(u*9+phase))+w*knotSpring));
      return [u*breadth,breadth*u*.87+drift*X,knot+drift*X,knot,
        knot-drift*X,hem*.8-drift*X,hem];
    }
    c.save();if(side===1){c.translate(w,0);c.scale(-1,1)}
    const count=layer===2?5:layer===1?7:10;
    const gleam=clamp(light*.65+.15);
    c.globalAlpha=layer===2?.55:.995;
    const signature=[phase,swing,knotSpring,opening,wind,X,gleam].join('/');
    if(field.signature!==signature){
      const threads=Array.from({length:segments+1},(_,i)=>strand(i/segments));
      const [dyeLow,dyeBody,dyeBright]=chroma;
      for(let i=0;i<=samples;i++){
        const u=i/samples;
        const fold=(u*count+.174*sin(5.7*u+offset)+.083*sin(u*14+phase)+.031*cos(23*u+offset))*tau;
        const v=pow(.5+.5*sin(fold),1.36);
        const glint=pow(.5+.5*sin(fold+.76),12)*gleam;
        const value=clamp((.83*v+.12*sin(fold*2.01)+.14)*(.58+.38*u)+glint*.09);
        let color=0xff000000;
        for(let j=0;j<3;j++){
          const tone=mix(mix(dyeLow[j],dyeBody[j],value),dyeBright[j],glint*.65);
          color|=Math.round(tone)<<(j*8);
        }
        field.ramp[i]=color;
      }
      clothRows(field,threads);
      field.signature=signature;
    }
    c.drawImage(field.sheet,0,0,field.W/field.r,h);
    const a=strand(1);
    if(layer){
      c.beginPath();c.moveTo(a[0],0);
      c.bezierCurveTo(a[1],h*.23,a[2],depthY*.86,a[3],depthY);
      c.bezierCurveTo(a[4],depthY*1.14,a[5],h*.89,a[6],h);
      c.strokeStyle=layer===2?'#ffe1adce':'#fb975a94';c.lineWidth=layer===2?1.7:1;c.stroke();
      spot(c,a[3],depthY,h*.135,'#ff9958',gleam*.32,.58);
    }
    c.restore();
  }
  // One small radiance texture in lamp space. Fanning a warm beam through
  // dust softens the penumbra with distance. Aim by shearing the projection
  // below the rig; the luminaire and floor perspective keep their anchors.
  let shaft;
  function stageLamp(c,start,end,H,radius,power){
    if(power<.002)return;
    if(!shaft){
      const t=document.createElement('canvas');
      t.width=144;t.height=192;
      const ctx=t.getContext('2d'),image=ctx.createImageData(t.width,t.height);
      for(let j=0,p=0;j<t.height;j++){
        const z=(j+.5)/t.height;
        const taper=.028+z;
        const flux=(1-step((z-.47)/.62))*.89/(1+z*(2.6+1.7*z));
        for(let i=0;i<t.width;i++){
          const u=((i+.5)*2/t.width-1)/taper,a=abs(u);
          const edge=1-step((a-.33+.14*z)/(.41+.18*z));
          const scatter=.15*(1-step(a))+.85*edge;
          const core=1-a*.37+.06*cos(u*29)+.017*sin(u*61);
          image.data[p++]=255;image.data[p++]=221-37*z;
          image.data[p++]=169-51*z;image.data[p++]=255*flux*scatter*core;
        }
      }
      ctx.putImageData(image,0,0);shaft=t;
    }
    c.save();c.globalAlpha=clamp(power);c.translate(start,0);
    c.transform(1,0,(end-start)/H,1,0,0);
    c.drawImage(shaft,-radius,0,2*radius,H);
    c.restore();
    spot(c,start,0,H*.23,'#ffd1a2',.55*power);
  }
  function wings(f){
    const {c,w,h,cam,camera,light,score,m,motion,progress,rest,p,again,particles}=f;
    const breath=sin(m*.51)*.16;
    const opening=clamp(.18+.42*p+.16*again+rest*.18+motion*(breath+.16*(score.voice||0)));
    f.rect(f.grad(0,0,0,h,'#250c1d','#55142c','#45101e','#270a19','#0f0916'));
    for(let i=0;i<46;i++){
      const X=i*w/45,span=w/45;
      f.rect(f.grad(X,0,X+span,0,'#15081465','#da404017','#1205137e'),X,0,span+.4,h*.836);
    }
    const axis=w*(.51+camera*sin(cam*.2)*.036);
    const x=axis+(f.hand?(f.hand.x-.5)*f.hand.strength*.36*w:0);
    const H=h*(.84+.017*camera*sin(cam*.121));
    spot(c,x,H,h*.76,'#fe623b',.31*light,1.18);
    const wash=clamp(light*(.75+.09*opening+.085*(score.voice||0)));
    const aim=dir=>x-dir*w*(.099+.024*opening+.047*camera*sin(cam*.37+.77*dir));
    for(const dir of [-1,1]){
      const source=axis+dir*w*.201;
      const target=aim(dir);
      stageLamp(c,source,target,H,w*.262,wash*(dir===1?.86:1));
    }
    f.rect(f.grad(0,H,0,h,'#180a12','#69292b','#270d1b','#120811'),0,H,w,h-H);
    for(const dir of [-1,1]){
      const target=aim(dir);
      spot(c,target,H+h*.022,w*.17,'#ffb270',.36*wash,.081);
    }
    for(let i=0;i<=45;i++){
      const X=i*w/45;const u=rand(i+12);
      stroke(c,'#ff92632f',.45,axis+(X-axis)*.7,H,X,h);
      if(i%3===1){
        const j=axis+(X-axis)*.7,shine=(.1+.17*opening+.06*u)*light;
        spot(c,j,H,h*.044,'#ffbd65',shine,2);
        c.globalAlpha=clamp(.18+light*.77);
        circ(c,j,H,1.5+u,'#ffd68a');
        c.globalAlpha=1;
      }
    }
    spot(c,x,H,w*.32,'#ffb88b',(.16+.17*opening)*light,.075);
    if(f.beat)spot(c,f.beat.x*w,H,h*.245,'#ffc178',(.13+.46*f.beat.strength)*light,.19);
    for(let n=0;n<2;n++)for(const side of [-1,1])veil(f,side,n,opening);
    // A loose upper drape catches sidelight. At the gathered waist the
    // velvet darkens, then the footlights pick out the lower folds.
    f.rect(f.grad(0,0,0,h,'#13051495','#46071302','#2f091513','#0c03106c','#3d0c1312','#0e04133e'));
    spot(c,x,h*.47,w*.41,'#180410',.78,.45);
    flecks(f,'#ffd5a6',1.52,.06,.86);
    f.reflection(w/2,H,'#ffc58f',.034,.14);
    // At rest even a wide hem sits behind the projected words. A tug can
    // carry a translucent fold briefly through the light. Use the same
    // animated seam; it must never leave a dim column over docked lyrics.
    for(const side of [-1,1])veil(f,side,2,opening);
    const anchor=captionY(f,.488)+f.offsetY;
    if(f.inkHeight>0){
      const radius=f.inkW*.49;
      spot(c,w*.5+f.offsetX,anchor,radius,'#1b0511',.40,min(1,(f.inkHeight*.86+h*.09)/radius));
    }
    shade(f,'#0c0309',.57);
    caption(f,.488,'#ffe1bb','#fff9ec','#f9cebc','#3b0912',.92);
    if(f.hand&&f.inkHeight>0){
      const side=f.hand.fromX<.5?-1:1;
      const lift=Math.abs(StageDynamics.cloth(side,2,.62+.043*side,f.hand));
      if(lift>.001){
        const cover=acquireFabric(f,side,2);
        c.save();c.globalAlpha=min(.14,lift*2.7);
        if(side===1){c.translate(w,0);c.scale(-1,1)}
        c.drawImage(cover.sheet,0,0,cover.W/cover.r,h);
        c.restore();
      }
    }
  }
  FeatureStage.register('piano_action',[.8,.42,.102,560],grand,undefined,release);
  FeatureStage.register('tide_reef',[.82,.40,.105,540],tide,undefined,release);
  FeatureStage.register('signal_valley',[.80,.38,.098,540],valley,undefined,release);
  FeatureStage.register('silk_veil',[.68,.43,.115,580],wings,undefined,release);
})();

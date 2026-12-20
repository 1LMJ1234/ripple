/* The ink landscape has a dry fibre layer, two depth plates, a live wet
   field and a few moving silhouettes. The plates are sampled once per paper
   colour, never regenerated for a playback or camera tick. */
(() => {
  'use strict';
  const W=1600,H=1000,TAU=Math.PI*2;
  function surface(w,h){
    if(typeof document==='undefined')return new OffscreenCanvas(w,h);
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;
  }
  const clamp=n=>Math.min(1,Math.max(0,n));
  function random(seed){
    let state=seed>>>0;
    return ()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  }
  const mix=(a,b,t)=>a+(b-a)*t;
  const bell=x=>Math.exp(-x*x);
  function terrain(night){
    const rand=random(17109);
    const ink=night?'191,207,207':'27,37,38';
    const tone=a=>'rgba('+ink+','+clamp(a)+')';
    const newLayer=()=>{
      const c=surface(W,H);
      const pen=c.getContext('2d',{willReadFrequently:true});pen.lineCap=pen.lineJoin='round';return pen;
    };
    const far=newLayer(),near=newLayer();
    // Midpoint subdivision gives the same outcrop a broken outline at
    // several scales. Strokes following a face use these identical samples.
    function profile(nodes,roughness){
      const out=new Float32Array(W+1);
      const split=(a,y,b,z)=>{
        out[a]=y;out[b]=z;
        if(b-a<=1)return;
        const i=(a+b)>>1;
        const h=mix(y,z,(i-a)/(b-a))+(rand()-.5)*roughness*Math.pow(b-a,.703);
        split(a,y,i,h);split(i,h,b,z);
      };
      for(let i=1;i<nodes.length;i++)split(nodes[i-1][0],nodes[i-1][1],nodes[i][0],nodes[i][1]);
      return out;
    }
    function mark(c,x,y,X,Y,r,a,bend=0){
      if(a<.005)return;
      c.beginPath();c.moveTo(x,y);c.quadraticCurveTo((x+X)*.5+bend,(y+Y)*.5,X,Y);
      c.lineWidth=r;c.strokeStyle=tone(a);c.stroke();
    }
    function pine(c,x,y,h,lean,depth){
      c.save();c.translate(x,y);c.scale(h/100,h/100);
      const body=new Path2D();
      body.moveTo(-3,0);body.bezierCurveTo(-7,-32,lean-15,-56,lean,-96);
      body.bezierCurveTo(lean-10,-58,2,-33,3,0);body.closePath();
      c.fillStyle=tone(depth*.97);c.fill(body);
      for(let n=0;n<12;n++){
        const t=.29+.71*n/12,sign=n%2?1:-1;
        const sx=-4.7*Math.sin(t*3.47)+t*lean-2.6,sy=-t*97;
        const dx=sign*(13+(1-t)*(24+rand()*46)),dy=-6-rand()*17;
        mark(c,sx,sy,sx+dx,sy+dy,2.13*(1.36-t),depth,sign*6);
        const length=Math.abs(dx)*.84;
        for(let j=0;j<Math.ceil(length*.93);j++){
          const u=rand()-.5;
          const bx=sx+dx+u*length*1.61,by=sy+dy+8*u*u-7*rand();
          c.fillStyle=tone((.28+rand()*.57)*depth);
          c.beginPath();c.ellipse(bx,by,2+rand()*6,1.1+rand()*2.4,rand()*.53-.31,0,TAU);c.fill();
        }
      }
      c.restore();
    }
    function mass(c,nodes,sink,alpha,roughness,detail){
      const edge=profile(nodes,roughness);
      const left=nodes[0][0],right=nodes.at(-1)[0];
      const top=Math.min(...nodes.map(a=>a[1]));
      c.save();
      const path=new Path2D();path.moveTo(left,sink);
      for(let x=left;x<=right;x++)path.lineTo(x,edge[x]);
      path.lineTo(right,sink);path.closePath();
      c.clip(path);
      const wash=c.createLinearGradient(0,top,0,sink);
      wash.addColorStop(0,tone(alpha*.85));wash.addColorStop(.26,tone(alpha*.692));
      wash.addColorStop(.56,tone(alpha*.36));wash.addColorStop(.94,tone(alpha*.023));wash.addColorStop(1,tone(0));
      c.fillStyle=wash;c.fillRect(left,top-80,right-left,sink-top+82);
      // Vertical texture gathers below cliffs, leaving the exposed facets
      // pale. Each stroke has its own lift, split and dry broken end.
      const slope=(x,d)=>edge[Math.min(right,x+d)]-edge[Math.max(left,x-d)];
      for(let i=0;i<(right-left)*detail*.95;i++){
        const x=Math.floor(mix(left,right,rand())),y=edge[x];
        if(y>=sink)continue;
        const wall=clamp(.56-slope(x,10)*.018);
        const strength=alpha*(.28+wall*.98)*clamp((sink-y)/(sink-top));
        const h=(sink-y)*(.13+.78*rand());
        const dx=35*Math.sin(x*.012)+12*Math.sin(x*.059)+rand()*13;
        let lastX=x,lastY=y;
        for(let j=1;j<=9;j++){
          const t=j/9,X=x+dx*t+Math.sin(t*9.9+x*.053)*t*5.5+(rand()-.5)*1.21;
          const Y=y+t*h;
          const pigment=strength*(1-t)**1.4;
          if(rand()>.141)mark(c,lastX,lastY,X,Y,.48+rand()*2.91,pigment*(.07+.32*rand()),rand()*3-1.5);
          if(j<4&&rand()<.32)mark(c,lastX,lastY,X,Y,5+rand()*9,pigment*.045);
          lastX=X;lastY=Y;
        }
      }
      for(let i=0;i<detail*(right-left)*2.31;i++){
        const x=Math.floor(mix(left,right,rand())),t=rand()**1.67;
        const y=mix(edge[x],sink,t);
        if(y>=sink)continue;
        const h=(.7+rand()**3*38)*(1-t);
        mark(c,x,y,x+h*.21,y+h,.4+rand()*1.3,alpha*rand()*.344*(1-t));
      }
      c.restore();
      for(let x=left+1;x<right-2;x++){
        const fade=clamp((sink-edge[x])/(sink-top));
        if(rand()<.66)mark(c,x,edge[x],x+2,edge[x+2],.4+rand()*1.15,alpha*.72*fade);
        if(detail>.62&&edge[x]<sink-43&&Math.abs(slope(x,5))<11&&rand()<.22){
          const h=(2.7+rand()*13.1)*detail;
          mark(c,x,edge[x]+1,x+rand()*3-2,edge[x]-h,1,alpha*fade);
          for(let k=0;k<5;k++){
            const v=k/5,w=(1-v)*h*.32;
            mark(c,x-w,edge[x]-h*v,x+w,edge[x]-h*v-2,1.2,alpha*.74*fade);
          }
        }
      }
      return edge;
    }
    // A horizontal handscroll. Blank paper above the ferry is water vapour;
    // a dark promontory on the left fixes the eye before the land recedes.
    mass(far,[[0,165],[159,256],[325,173],[416,246],[489,413],[539,331],[640,385],[739,472],[842,402],[947,536],[1144,608],[1600,613]],692,.119,1.32,.75);
    mass(far,[[0,375],[171,271],[355,332],[421,396],[499,234],[536,309],[594,516],[677,482],[761,576],[834,542],[956,616],[1150,667]],713,.193,1.98,.88);
    mass(far,[[746,671],[991,605],[1124,651],[1206,519],[1251,555],[1365,396],[1514,574],[1600,304]],738,.177,1.83,.94);
    mass(far,[[0,390],[170,345],[334,399],[474,476],[520,453],[593,611],[696,633],[835,679]],748,.31,1.54,1.01);
    mass(far,[[1020,696],[1163,629],[1272,647],[1410,506],[1536,582],[1600,503]],758,.357,1.67,.9);
    for(let i=0;i<1270;i++){
      const x=rand()*W,y=666+rand()**1.52*287;
      const reach=.36+.64*bell((y-718)*.021);
      mark(far,x,y,x+1.57+rand()**3*94,y+rand()*.99,.35+rand()*.93,rand()*.125*reach);
    }
    const upper=mass(near,[[0,-48],[96,23],[143,100],[197,47],[227,185],[245,198],[262,285],[316,258],[338,433],[382,456],[394,566],[441,593],[512,713],[641,776]],803,.73,2.03,1.38);
    for(const x of [277,283,315,335,363,391,426])pine(near,x,upper[x]+8,29+rand()*38,rand()*81-18,.73);
    const foot=mass(near,[[0,357],[138,313],[163,390],[218,466],[228,558],[288,592],[313,628],[370,621],[415,614],[455,633],[493,756],[626,815],[732,875]],921,.86,1.27,1.47);
    const cliff=mass(near,[[0,464],[133,523],[149,637],[234,683],[278,782],[318,743],[361,794],[437,866],[467,944],[598,964],[737,1116]],1100,.97,2.21,1.94);
    const isle=mass(near,[[1160,779],[1211,771],[1323,725],[1412,713],[1496,652],[1558,676],[1600,593]],809,.648,1.47,1.29);
    mass(near,[[964,1066],[1155,969],[1290,933],[1372,852],[1511,823],[1600,753]],1135,.73,2.76,1.86);
    for(let i=0;i<24;i++){
      const x=1300+Math.floor(rand()*299);
      pine(near,x,isle[x]+7,11+rand()**2*76,-rand()*37,.55+rand()*.26);
    }
    // Layer in a rocky ford, with broken reflections under its banks.
    for(let i=0;i<390;i++){
      const dx=rand()**1.27,sign=i%2?1:-1;
      const x=sign<0?424+dx*268:1420-dx*268;
      const y=792+(sign<0?59:15)*dx+rand()*10;
      const d=(1-dx)**1.6;
      mark(near,x,y,x+48*rand(),y+rand()*1.86,.54+d*3.87,d*rand()*.27);
      mark(near,x,y+8+rand()*28,x-25*rand(),y+10+rand()*26,.42+rand(),d*rand()*.068);
    }
    // Dwelling in the pine shade. Two curved eaves, columns, balustrade
    // and a rise of steps are washed into the same cliff plate.
    near.save();near.translate(395,Math.min(foot[390],foot[410])-3);
    for(let i=0;i<12;i++)mark(near,-58+i*2,i,59-i,i*.86,2.4,.42);
    for(const x of [-39,-21,17,38])mark(near,x,0,x,-39,3.2,.92);
    for(let x=-37;x<=34;x+=7)mark(near,x,-3,x,-13,.87,.76);
    mark(near,-48,-12,46,-12,1.72,.87);
    function eave(y,w){
      near.beginPath();near.moveTo(-w,y-9);
      near.quadraticCurveTo(-w*.43,y+3,-7,y-23);near.lineTo(7,y-23);
      near.quadraticCurveTo(w*.48,y+3,w,y-9);
      near.quadraticCurveTo(w*.68,y+8,0,y+4);
      near.quadraticCurveTo(-w*.75,y+8,-w,y-9);
      near.fillStyle=tone(.89);near.fill();
      mark(near,-w,y-10,-8,y-23,1.32,.82,-5);
      mark(near,w,y-10,8,y-23,1.33,.84,5);
    }
    eave(-39,68);eave(-57,50);mark(near,0,-75,0,-90,2.3,.76);
    near.restore();
    pine(near,259,foot[259]+9,151,24,.9);
    pine(near,102,cliff[102]+31,235,75,.94);
    pine(near,208,cliff[208]+27,182,46,.91);
    pine(near,191,cliff[191]+21,146,12,.93);
    for(let i=0;i<17;i++){
      const x=35+Math.floor(rand()*287);pine(near,x,cliff[x]+9,14+rand()*51,rand()*63,.71);
    }
    // A strand of outlying karst spires appears between the cloud layers.
    const ridge=newLayer();
    mass(ridge,[[229,377],[374,218],[551,288],[687,180],[704,213],[747,199],[787,368],[808,382],[824,463],[906,434],[1022,567],[1280,598]],649,.254,1.68,1.13);
    mass(ridge,[[934,549],[1076,471],[1153,501],[1213,419],[1321,338],[1441,461],[1522,227],[1600,208]],673,.234,2.27,.77);
    return {far:far.canvas,near:near.canvas,ridge:ridge.canvas,night,tone};
  }
  function fibrePaper(){
    const rand=random(8977);
    const sheet=surface(1024,640),c=sheet.getContext('2d',{willReadFrequently:true});
    const image=c.createImageData(1024,640);
    for(let i=0;i<1024*640;i++){
      const x=(i%1024)/1024,y=Math.floor(i/1024)/640;
      const lamp=7*Math.exp(-((x-.17)**2+(y-.14)**2)*3.1),shadow=(x*.64+y*.36)*14;
      const v=rand()*16+shadow-lamp+3*Math.sin(x*976+2*Math.sin(y*7))+3.9*bell((x-.221)*133);
      image.data.set([242-v,236-v,222-v*.83,255],i*4);
    }
    c.putImageData(image,0,0);
    c.strokeStyle='rgba(130,116,88,.055)';c.lineWidth=.5;
    for(let i=0;i<2300;i++){
      const x=rand()*1024,y=rand()*640;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+3+rand()*12,y+rand()*2-1);c.stroke();
    }
    return sheet;
  }
  function pigmentDisc(night){
    const rand=random(9381),disc=surface(192,192);
    const p=disc.getContext('2d',{willReadFrequently:true}),colors=night?['#f0ddab','#b6915c']:['#ca4c2e','#b53923'];
    const color=p.createLinearGradient(92,184,102,9);
    color.addColorStop(0,colors[0]);color.addColorStop(1,colors[1]);
    p.fillStyle=color;p.beginPath();
    for(let i=0;i<560;i++){
      const a=i/560*TAU,r=91+.57*rand()+.39*Math.cos(a*13.);
      p.lineTo(96+Math.cos(a)*r,96+Math.sin(a)*r);
    }
    p.closePath();p.fill();
    p.globalCompositeOperation='destination-out';
    for(let i=0;i<6270;i++){
      p.globalAlpha=.19*rand();
      p.fillRect(rand()*192,rand()*192,rand()*3.4,rand()*2.2);
    }
    for(let i=0;i<23;i++){
      p.globalAlpha=.26*rand();
      p.fillRect(rand()*170,rand()*66+122,8+rand()*97,.86+rand()*.91);
    }
    return disc;
  }
  function generate(){
    const {far,near,ridge}=terrain(false);
    return {far,near,ridge,paper:fibrePaper(),sun:pigmentDisc(false),moon:pigmentDisc(true)};
  }
  if(typeof document==='undefined'){
    self.onmessage=()=>{
      const source=generate();
      // The worker may terminate before a texture-backed ImageBitmap is
      // presented in Electron. Transfer ownership of the CPU pixels once.
      const result=Object.fromEntries(Object.entries(source).map(([k,c])=>{
        const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height);
        return [k,pixels];
      }));
      self.postMessage(result,Object.values(result).map(p=>p.data.buffer));
    };
    return;
  }
  let worker=null,layers=null,tinted=null,failed=false;
  function prepare(){
    if(layers||worker)return;
    const fallback=()=>{failed=true;worker?.terminate();worker=null;layers=generate();};
    if(failed||typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'){fallback();return;}
    try{
      const task=new Worker('ink-landscape.js');
      worker=task;
      task.onmessage=event=>{
        if(worker!==task)return;
        if(!event.data.paper?.data[3]){fallback();return;}
        layers=Object.fromEntries(Object.entries(event.data).map(([k,pixels])=>{
          const image=surface(pixels.width,pixels.height);
          image.getContext('2d').putImageData(pixels,0,0);
          return [k,image];
        }));
        task.terminate();worker=null;
      };
      task.onerror=e=>{e.preventDefault();if(worker===task)fallback();};
      task.postMessage('render');
    }catch(_){fallback();}
  }
  function release(){
    worker?.terminate();worker=null;
    for(const record of [layers,tinted])if(record)for(const c of Object.values(record)){
      if(c.close)c.close();else c.width=c.height=1;
    }
    layers=tinted=null;
  }
  function tint(source){
    const out=surface(W,H),c=out.getContext('2d');
    c.drawImage(source,0,0);c.globalCompositeOperation='source-in';
    c.fillStyle='#a3bfc5';c.fillRect(0,0,W,H);return out;
  }
  function paper(c,w,h,night){
    prepare();
    if(!layers||night){
      c.fillStyle=night?'#0d151e':'#eee8db';c.fillRect(0,0,w,h);
    }
    if(!layers)return;
    c.save();
    if(night)c.globalAlpha=.069;
    c.drawImage(layers.paper,0,0,w,h);
    c.globalAlpha=night?.86:.83;
    const size=h*.139;
    c.drawImage(night?layers.moon:layers.sun,w*.724-size*.5,h*.319-size*.5,size,size);
    c.restore();
  }
  function boat(c,x,y,tone){
    c.save();c.translate(x,y);
    c.fillStyle=tone(.96);
    c.beginPath();c.moveTo(-43,-6);c.quadraticCurveTo(-8,1,41,-8);
    c.lineTo(28,2);c.quadraticCurveTo(-1,5,-29,2);c.fill();
    c.beginPath();c.moveTo(10,-3);c.lineTo(13,-20);c.lineTo(18,-21);c.lineTo(23,-4);c.fill();
    c.beginPath();c.arc(15,-23,3.1,0,TAU);c.fill();
    c.beginPath();c.moveTo(7,-23);c.lineTo(15,-29);c.lineTo(24,-23);c.fill();
    c.strokeStyle=tone(.82);c.lineWidth=1.4;c.beginPath();
    c.moveTo(14,-17);c.lineTo(7,-11);c.lineTo(3,-13);c.moveTo(26,11);c.lineTo(-5,-28);c.stroke();
    c.fillStyle=tone(.8);c.beginPath();c.moveTo(-32,-3);c.quadraticCurveTo(-20,-24,-2,-4);c.fill();
    c.strokeStyle=tone(.23);c.lineWidth=.92;
    for(let i=0;i<12;i++){
      const dx=Math.sin(i*2.78)*11;
      c.beginPath();c.moveTo(-36+dx+i*2,5+i*1.89);c.lineTo(31+dx-i,6+i*1.87);c.stroke();
    }
    c.restore();
  }
  // The bridge develops in the wash left by the skiff. Separate washes
  // build the abutments, stone arches, deck, parapet and broken reflection.
  function crossing(c,tone,x,y,scale,amount){
    c.save();c.translate(x,y);c.scale(scale,scale);
    const deck=x=>-11-42*Math.exp(-((x/116)**2));
    c.lineCap='round';
    // Let both parapets disappear into dry-brushed shoals and willow stems.
    for(const side of [-1,1]){
      c.save();c.scale(side,1);c.globalAlpha=amount;
      for(let j=0;j<74;j++){
        const f=j/74,x=211+f*193,k=Math.sin(j*4.23+side),bank=Math.exp(-((f-.31)**2)*8);
        c.fillStyle=tone(.052+.032*k);
        c.fillRect(x,3,5+k*1.8,-bank*(21+7*k));
        c.fillStyle=tone(.063);
        c.fillRect(x+k*4,3,9+4*k,bank*(9+3*k));
        if(j%2===0&&f<.75){
          c.strokeStyle=tone(.34*(1-f));c.lineWidth=.8;
          c.beginPath();c.moveTo(x,-bank*6);
          c.quadraticCurveTo(x+k*2,-bank*18,x+k*8,-bank*(33+12*k));c.stroke();
        }
      }
      c.restore();
    }
    for(const [a,b,h] of [[-243,-147,10],[-147,-81,21],[-81,81,41],[81,147,21],[147,243,10]]){
      const m=.5*(a+b),radius=.5*(b-a);
      c.globalAlpha=.79*clamp(amount*1.54-Math.abs(m)/414);
      c.fillStyle=tone(.42);
      c.beginPath();c.moveTo(a,0);c.lineTo(a,deck(a));
      for(let i=0;i<=12;i++){
        const x=a+(b-a)*i/12;
        c.lineTo(x,deck(x));
      }
      c.lineTo(b,0);c.lineTo(b-5,0);
      c.bezierCurveTo(b-5,-h*1.29,a+5,-h*1.29,a+5,0);c.fill();
      c.strokeStyle=tone(.69);c.lineWidth=2.3;c.stroke();
      for(let j=0;j<20;j++){
        const q=.05*j,d=(15*j+1)%13-6;
        const x=m+radius*Math.sqrt(1-q*q);
        c.strokeStyle=tone(.20-.14*q);
        c.beginPath();c.moveTo(x+d,h*q*.74);c.lineTo(x+10+d,h*q*.74);c.stroke();
        c.beginPath();c.moveTo(2*m-x+d,h*q*.75);c.lineTo(2*m-x-12+d,h*q*.75);c.stroke();
      }
    }
    c.globalAlpha=.77*clamp((amount-.19)*1.65);
    c.strokeStyle=tone(.68);c.lineWidth=1.62;
    for(let j=-16;j<=16;j++){
      const x=j*14,z=deck(x);
      c.beginPath();c.moveTo(x,z);c.lineTo(x,z-9);c.stroke();
      c.fillStyle=tone(.68);c.fillRect(x-1.52,z-10,3.04,3);
      if(j<16){c.beginPath();c.moveTo(x,z-6);c.lineTo(x+14,deck(x+14)-6);c.stroke();}
    }
    c.restore();
  }
  function paint(c,{width:w,height:h,space=.6,ink=1,paper=0,reduced=false,current,crest=0,story},time){
    const night=paper>.5;
    if(!layers)return;
    if(night&&!tinted)tinted={far:tint(layers.far),near:tint(layers.near),ridge:tint(layers.ridge)};
    c.save();
    const {far,near,ridge}=night?tinted:layers;
    const tone=a=>'rgba('+(night?'186,207,209':'27,37,38')+','+clamp(a)+')';
    const {deep=0,wind=0,fine=0,bank=0}=current||{};
    const s=h/H,blank=clamp((space-.5)*4);
    // The painted mountain layers keep their pigment. The current acts on
    // wet ink, the skiff and each bird's course, never on paper exposure.
    if(crest>0){
      // As the mist clears, a band of peaks emerges above the outer shore.
      // Across the water, short horizontal strokes interrupt its reflection.
      c.globalAlpha=clamp(crest*(.82+.13*ink));
      c.drawImage(ridge,0,0,w,h);
      c.save();c.translate(0,h*1.40);c.scale(1,-.92);
      const drift=(wind+.37*deep)*.56;
      for(let j=0;j<48;j++){
        const y=.477+j*.0051;
        c.globalAlpha=crest*(.49+.25*Math.sin(21.9*j+drift))*(.3+.7*j/48);
        const dx=(Math.sin(j*7.21+drift)+.65*Math.cos(j*1.64-drift))*.011*w;
        c.drawImage(far,0,H*y,W,H*.0037,dx,h*y,w,h*.0037);
      }
      c.restore();
    }
    c.globalAlpha=clamp(.61+ink*.24-blank*.18);
    c.drawImage(far,0,0,w,h);
    c.globalAlpha=clamp(.83+ink*.18-blank*.19);
    const extra=w*blank*.149;
    c.drawImage(near,-extra,0,w+2*extra,h);
    const t=reduced?0:time;
    const mud=pa=>tone(pa*(night?.78:1));
    c.save();c.scale(s,s);
    const drift=t*.68+deep*.94;
    const travel=story?.travel||0,again=story?.encore||0,wake=story?.wake||0;
    const x=w/s*(.678+.029*Math.sin(t*.053+wind*.14)-.132*travel-.08*again);
    const y=H*(.778+.0027*Math.cos(drift)+.056*travel-.032*again);
    if(travel>0){
      // Split a brush stroke along each side of the wake. Length, bleed
      // and the last dark edge persist on the fibre after the sail falls.
      c.save();c.globalAlpha=clamp(2*travel);
      const len=w/s*(.161*travel+.108*again);
      for(let j=0;j<103;j++){
        const f=j/103,g=Math.sin(12.79*j+Math.cos(j*2.4));
        const z=y-31*f+again*8*f+(j%2?1:-1)*f*(38+16*wake+g*7)+g*2.1;
        c.fillStyle=tone((.22+.09*g)*(1-.82*f));
        c.fillRect(x+20+f*len,z,g*13+20,1+.67*g);
        c.fillStyle=tone(.063*(1-f));
        c.fillRect(x+20+f*len,z-2,12+10*g,5+.63*g);
      }
      c.restore();
    }
    if(again>0)crossing(c,mud,w/s*.555,H*.748,Math.min(1,w/s/1430),again);
    c.translate(x,y);c.rotate(.015*Math.sin(drift));
    const canvasHeight=Math.max(crest,.17*travel);
    if(canvasHeight>0){
      // The mast and the pleated junk sail rise from the boat's own deck.
      c.save();c.translate(-18,-6);c.scale(1,canvasHeight);
      c.strokeStyle=mud(.92);c.lineWidth=1.35;c.beginPath();c.moveTo(0,3);c.lineTo(-2,-87);c.stroke();
      c.fillStyle=night?'#dec197':'#a03a26';c.globalAlpha=.86;
      c.beginPath();c.moveTo(-2,-81);c.quadraticCurveTo(-39,-59,-28,-17);
      c.lineTo(6,-13);c.quadraticCurveTo(1,-46,-2,-81);c.fill();
      c.strokeStyle=mud(.72);c.lineWidth=.94;
      for(let j=1;j<6;j++){
        const q=j/6;
        c.beginPath();c.moveTo(-2-74*q+48*q*q,-81+44*q+20*q*q);
        c.lineTo(-2+8*q,-81+68*q);c.stroke();
      }
      c.restore();
    }
    boat(c,0,0,mud);
    c.restore();
    c.translate(w*(.544+.071*Math.sin(t*.041+wind*.17)),h*(.174+.035*Math.cos(t*.069+bank*.21)));c.scale(s,s);
    for(let i=0;i<7;i++){
      const k=i%2===0?1:-1;
      const x=(38-i*22+k*5)*(1+crest*.87)+6*Math.cos(bank*.34-i*.54+t*.16);
      const y=i*8*k+9*Math.sin(i*97.3+t*.37+deep*.5);
      const a=1.34+i*.172,wing=3+7*Math.sin(t*2.75+fine*(1.8+.11*i)+i*2.48);
      c.strokeStyle=mud(.91-i*.083);c.lineWidth=1.79-i*.139;
      c.beginPath();c.moveTo(x-16/a,y-wing/a);c.quadraticCurveTo(x-5/a,y-4/a,x,y);
      c.quadraticCurveTo(x+4/a,y-6/a,x+16/a,y-1.22*wing/a);c.stroke();
    }
    c.restore();
  }
  window.InkLandscape={paint,prepare,paper,release,ready:()=>!!layers,inspect:()=>({ready:!!layers,thread:!!worker,fallback:failed})};
})();

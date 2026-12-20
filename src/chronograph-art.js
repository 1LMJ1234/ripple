// The tide escapement. All dimensions are in dial units (outside diameter 1000).
(function(root){
  'use strict';
  const tau=2*Math.PI,cos=Math.cos,sin=Math.sin;
  const gold=['#45291b','#c7894a','#ffe7ad','#9d6033','#603a28','#e8ae6b','#fff1bd','#98532d','#412623'];
  const steel=['#121d2e','#36465a','#677480','#1f2c3a','#101929','#475463','#27313d','#131927'];
  const dark='#090e18',ivory='#ffdaa1';
  let cache,atlas,ready=false,warming,bitmap,glass;
  // One transparent sheet preserves the brushed plate, teeth, star disc and
  // bevels at the renderer's original maximum density. Moving parts still
  // pivot independently. The coordinates are also used by the bake path.
  const density=1.6, sheetWidth=2848, sheetHeight=2536;
  function sheet(image){
    const zoom=(image.naturalWidth||image.width)/sheetWidth;
    const tile=(x,y,d,s=density)=>({canvas:image,x:x*zoom,y:y*zoom,d,px:Math.ceil(d*s)*zoom});
    let x=4;
    const wheels=gears.map(([,,n])=>{
      const layer=tile(x,2132,n*4.4+22);
      x+=layer.px/zoom+8;return layer;
    });
    return {atlas:true,wheels,base:tile(4,4,1012),bridge:tile(1632,4,754),
      dust:tile(1632,1217,1570,.58),moon:tile(2550,1217,150),sky:tile(4,1632,246)};
  }
  function requestSheet(){
    if(atlas||typeof Image==='undefined')return;
    atlas=new Image();
    atlas.decoding='async';
    atlas.src='assets/chronograph/escapement.png';
    atlas.decode().then(()=>{
      ready=atlas.naturalWidth===sheetWidth&&atlas.naturalHeight===sheetHeight;
    }).catch(()=>{}); // retain procedural rendering when artwork is missing
  }
  function warm(w,h,ratio=1){
    if(!(w>0&&h>0&&ratio>0))return;
    requestSheet();
    if(warming||!atlas)return;
    // Decoding the blob runs off the rendering thread. Rasterizing an
    // HTMLImageElement here can still block the previous stage's playback.
    // Keep headroom for fullscreen while limiting texture uploads on smaller
    // windows. Both sheet dimensions are multiples of eight.
    const zoom=Math.min(1,Math.max(.625,Math.ceil(Math.min(w/1480,h/842)*ratio*1.2/density*8)/8));
    const width=sheetWidth*zoom,height=sheetHeight*zoom;
    if(bitmap?.width>=width)return;
    const job=warming=fetch(atlas.src).then(r=>r.blob()).then(blob=>root.createImageBitmap(blob,
      {resizeWidth:width,resizeHeight:height,resizeQuality:'high'})).then(image=>{
      if(job!==warming||image.width!==width||image.height!==height){image.close();return;}
      bitmap?.close();bitmap=image;cache=sheet(image);glass??=optics();
    }).catch(()=>{}).finally(()=>{if(job===warming)warming=null;});
  }
  // Rebuild the plate in Chromium with ChronographArt.bake(). The source
  // functions below remain usable on their own without the generated image.
  function bake(){
    const out=document.createElement('canvas');out.width=sheetWidth;out.height=sheetHeight;
    const ctx=out.getContext('2d'),src=build(density),dst=sheet(out);
    for(const key of ['base','bridge','sky','moon','dust'])ctx.drawImage(src[key].canvas,dst[key].x,dst[key].y);
    src.wheels.forEach(({canvas},i)=>ctx.drawImage(canvas,dst.wheels[i].x,dst.wheels[i].y));
    return out;
  }
  function gradient(g,p){
    p.forEach((x,i)=>g.addColorStop(i/(p.length-1),x));return g;
  }
  function radial(c,x,y,r,p){return gradient(c.createRadialGradient(x,y,0,x,y,r),p);}
  function metal(c,r,p=gold){return gradient(c.createLinearGradient(-r,-r*.64,r,r*.64),p);}
  function disk(c,x,y,r,fill,line,width=1){
    c.beginPath();c.arc(x,y,r,0,tau);
    if(fill){c.fillStyle=fill;c.fill()}
    if(line){c.strokeStyle=line;c.lineWidth=width;c.stroke()}
  }
  function line(c,x,y,a,b,col,n=1){
    c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.strokeStyle=col;c.lineWidth=n;c.stroke();
  }
  function rng(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
  function ticks(c,r,count,step,size,p){
    c.save();c.strokeStyle=p;
    for(let i=0;i<count;i++){
      const major=i%step===0;
      line(c,0,-r,0,-r+(major?size:size*.42),p,major?2.2:1);
      c.rotate(tau/count);
    }
    c.restore();
  }
  function stud(c,x,y,r,jewel=false){
    c.save();c.translate(x,y);
    disk(c,0,2,r+3,'#03050ace');disk(c,0,0,r,metal(c,r),dark,1.4);
    disk(c,0,0,r*.72,dark,'#fff6c577');
    disk(c,0,0,r*.56,jewel?radial(c,-r*.21,-r*.22,r*.8,['#fff4e1','#f6796f','#860c1b','#2e0815','#ce3840']):metal(c,r,steel));
    if(!jewel){c.rotate((x*.23+y*.007)%tau);line(c,-r*.51,1,r*.51,1,'#a0a7a7',2);line(c,-r*.51,0,r*.51,0,'#080e19',2.8)}
    c.restore();
  }
  // Recessed wheels of one tooth pitch. Cutouts stay transparent all the
  // way through the wheel so the shafts below can be seen through them.

  // Start at the centre and mesh each child tooth with a gap on the parent.
  const gears=[[0,0,40,-1,0]];
  function mesh(parent,n,a){
    const [x,y,k,sign,phase]=gears[parent],radius=(k+n)*2.2;
    const gap=.5-(a-phase)*k/tau;
    gears.push([x+cos(a)*radius,y+sin(a)*radius,n,-sign,(a+Math.PI-gap*tau/n)%(tau/n)]);
  }
  mesh(0,48,3.05);mesh(1,34,-1.68);mesh(0,51,1.80);mesh(3,37,-.065);
  mesh(4,48,-1.225);mesh(5,32,-1.51);mesh(1,18,1.81);
  function wheel(c,x,y,n,s){
    const r=n*2.2,a=tau/n;
    c.save();c.translate(x,y);
    c.beginPath();
    for(let i=0;i<n;i++){
      for(const [offset,depth] of [[-.32,-4.7],[-.145,3.9],[.145,3.9],[.32,-4.7]]){
        const b=(i+offset)*a;c.lineTo((r+depth)*cos(b),(r+depth)*sin(b));
      }
    }
    c.closePath();
    for(let i=0;i<6;i++){
      const b=i*tau/6;c.moveTo(r*.79*cos(b+.075),r*.79*sin(b+.075));
      c.arc(0,0,r*.79,b+.075,b+.97);
      c.arc(0,0,r*.25,b+.82,b+.23,true);c.closePath();
    }
    c.translate(0,4);c.fillStyle='#181114';c.fill('evenodd');c.translate(0,-4);
    c.fillStyle=metal(c,r,s>0?gold:['#44322b','#a67245','#c7a374','#5e3a26','#c0925b','#7e532c']);
    c.fill('evenodd');c.strokeStyle='#ffd9a280';c.lineWidth=.9;c.stroke();
    disk(c,0,0,r*.875,null,'#251819',1.45);disk(c,0,0,r*.848,null,'#fff4c580');

    for(let i=0;i<9;i++)disk(c,0,0,r*(.797+i*.013),null,i%2?'#33190357':'#fff0c266',.55);
    c.rotate(tau/12);
    for(let i=0;i<6;i++){
      line(c,0,r*.26,0,r*.81,'#3e211c6d',1.3);
      line(c,1,r*.26,1,r*.81,'#fff0cc63',.9);
      c.rotate(tau/6);
    }
    disk(c,0,0,r*.21,metal(c,r*.21,steel),ivory);
    c.restore();
  }
  function build(res){
    function surface(d,paint,density=res){
      const canvas=document.createElement('canvas'),px=Math.ceil(density*d);
      canvas.width=canvas.height=px;
      const c=canvas.getContext('2d');c.translate(px/2,px/2);c.scale(px/d,px/d);
      paint(c);return {canvas,d};
    }
    const base=surface(1012,c=>{
      const rand=rng(72);
      disk(c,0,0,500,metal(c,495),dark,2);
      disk(c,0,0,492,null,dark,3);
      ticks(c,490,640,8,12,'#1e1415aa');
      disk(c,0,0,477,metal(c,-456),ivory,1.5);
      disk(c,0,0,469,'#090e16','#4b2a12',2.8);
      disk(c,0,0,463,metal(c,468,steel),ivory);
      disk(c,0,0,455,radial(c,35,90,565,['#101825','#070b10','#09111d','#29394a']),'#050910',5);
      c.save();
      for(let i=0;i<850;i++){
        const r=rand()*445;
        c.beginPath();c.arc(0,0,r,0,rand()*1.4);c.strokeStyle=rand()<.6?'#e9eaff10':'#01040d34';c.lineWidth=.7;c.stroke();c.rotate(1.36);
      }
      c.restore();
      ticks(c,450,300,5,15,'#f7ce94');
      disk(c,0,0,429,null,'#ba8f62');
      c.font='30px Georgia,serif';c.textAlign='center';c.textBaseline='middle';
      for(const numeral of 'XII I II III IV V VI VII VIII IX X XI'.split(' ')){
        c.fillStyle=gradient(c.createLinearGradient(0,-416,0,-389),['#936130','#ffe8b6','#fff7e1','#b18751']);c.fillText(numeral,0,-403);
        disk(c,0,-442,4,ivory,'#9e6033');
        c.rotate(tau/12);
      }
      disk(c,0,0,377,metal(c,-355),'#eaca85');
      disk(c,0,0,369,'#040714',dark,2);
      disk(c,0,0,364,null,metal(c,292),2);
      ticks(c,358,180,15,12,'#c28c53');
      disk(c,0,0,341,radial(c,0,0,350,['#03040b','#101a23','#080b11']),metal(c,320),3);
      for(let i=0;i<680;i++){
        const a=rand()*tau,r=rand()*329;
        disk(c,cos(a)*r,sin(a)*r,1+rand()*4,null,'#9f715131',.8);
      }
      for(const [x,y,n] of gears){
        disk(c,x,y,n*2.28,'#01030a','#5b4032',4);
        disk(c,x,y,n*1.64,null,'#7f675f88',1.7);
        disk(c,x,y,n*.88,'#111822','#d09d6066',1.6);
      }
    });
    const wheels=gears.map(([x,y,n,s])=>surface(n*4.4+22,c=>wheel(c,0,0,n,s)));
    const bridge=surface(754,c=>{
      // Split bridges follow wheel clearances and cast their shadows beneath the bevel.
      const paths=['M-322 -93 Q-301 -70 -254 -118 Q-228 -152 -235 -217 Q-204 -252 -157 -274 C-132 -191 -147 -135 -172 -99 Q-215 -34 -169 13 L-43 153 Q-17 177 3 148 L166 3 Q206 -32 219 -112 L245 -228 Q277 -205 298 -151 L255 -76 Q232 -44 232 2 Q236 35 204 40 Q174 43 151 70 L-38 209 Q-66 237 -83 204 Q-96 171 -141 130 L-226 45 Q-282 -23 -337 -18 Z',
        'M-151 295 Q-79 254 5 280 Q99 294 111 182 Q117 145 146 162 Q170 175 179 210 L210 256 Q103 354 -83 325 Z'];
      for(const data of paths){
        const p=new Path2D(data);c.save();c.translate(0,10);c.fillStyle='#030409c9';c.shadowColor='#02030a';c.shadowBlur=14*res;c.fill(p);c.restore();
        c.fillStyle=metal(c,324,steel);c.fill(p);c.lineWidth=5;c.strokeStyle=metal(c,-290);c.stroke(p);
        c.save();c.clip(p);

        c.lineWidth=13;c.strokeStyle='#0b182766';c.stroke(p);
        c.lineWidth=9;c.strokeStyle='#eefbff42';c.stroke(p);
        c.lineWidth=7;c.strokeStyle='#09111a7e';c.stroke(p);
        c.lineWidth=4;c.strokeStyle=metal(c,-275);c.stroke(p);
        const rand=rng(4182);
        for(let i=-700;i<680;i+=1.13)line(c,i,-340,i+420,340,rand()<.54?'#cdedff17':'#06040724',.75);
        c.restore();
      }
      for(const [x,y,n] of gears){disk(c,x,y,n*.4,null,'#01061194',3);stud(c,x,y,n*.33,true)}
      for(const [x,y] of [[-301,-49],[-222,-52],[251,-157],[146,218],[-47,300]])stud(c,x,y,12);
      for(let i=0;i<8;i++){c.rotate(tau/8);stud(c,0,363,9)}
      disk(c,0,-174,140,'#080913',metal(c,161),7);
      disk(c,0,-174,134,null,'#edc680',1);
      c.translate(0,-174);ticks(c,130,118,5,8,'#efb975');
    });
    const sky=surface(246,c=>{
      disk(c,0,0,122,radial(c,-19,-20,163,['#425879','#122641','#040916']),'#d6a76d',2);
      const rand=rng(87);
      for(let i=0;i<125;i++){
        const a=rand()*tau,r=Math.sqrt(rand())*117,x=r*cos(a),y=r*sin(a);
        disk(c,x,y,.4+rand()**3*1.5,'#ffe3b2');
        if(i%12===0){line(c,x-3,y,x+3,y,ivory);line(c,x,y-5,x,y+5,ivory)}
      }
    });
    const moon=surface(150,c=>{
      disk(c,0,0,72,radial(c,-36,-37,121,['#fff6d5','#fbe4b2','#ca9b62','#755033']),'#f5d09b',1.9);
      const rand=rng(652);
      for(let i=0;i<520;i++){
        const a=rand()*tau,r=Math.sqrt(rand())*65;
        disk(c,r*cos(a),r*sin(a),.5+rand()**4*6,rand()<.68?'#8f52211c':'#fffee63d');
      }
    });
    const dust=surface(1570,c=>{
      const rand=rng(175);
      for(let i=0;i<430;i++){
        const x=(rand()-.5)*1570,y=(rand()-.5)*1570;
        const r=.47+rand()**3*2.5;
        c.globalAlpha=.03+rand()**2*.36;
        disk(c,x,y,r,'#f5ca93');
        if(r>2.6)disk(c,x,y,12,radial(c,x,y,12,['#ffd98c99','#ffd98c00']));
      }
    },.58);
    return {res,base,wheels,bridge,sky,moon,dust};
  }
  function stamp(c,layer,x=0,y=0,a=0){
    const {d,px,canvas}=layer;c.save();c.translate(x,y);c.rotate(a);
    if(px)c.drawImage(canvas,layer.x,layer.y,px,px,-d/2,-d/2,d,d);
    else c.drawImage(canvas,-d/2,-d/2,d,d);
    c.restore();
  }
  function hand(c,angle,length,b){
    c.save();c.rotate(angle);
    c.beginPath();c.moveTo(0,-length);c.lineTo(b,-length*.59);c.lineTo(b*.37,-50);c.lineTo(b*.4,50);c.lineTo(0,68);c.lineTo(-b*.4,50);c.lineTo(-b*.37,-50);c.lineTo(-b,-length*.59);c.closePath();
    c.strokeStyle='#000712cc';c.lineWidth=9;c.stroke();
    c.fillStyle=metal(c,b*12,steel);c.fill();c.strokeStyle=metal(c,b*14);c.lineWidth=3.2;c.stroke();
    line(c,0,-length+17,0,-55,ivory,1.6);c.restore();
  }
  // The lyric escapement and the face use the very same focal length.
  // A long musical rise reveals the winding crown, not just brighter gold.
  function framing(w,h,rise=0){
    const initial=Math.min(w/1480,h/842),left=Math.min(.869*w,.549*w+initial*492);
    const travel=rise*rise*(3-2*rise),wide=Math.min(w/2170,h/1260);
    return {x:left+(.747*w-left)*travel,y:h*(.517+.014*travel),
      scale:initial+(wide-initial)*travel,travel};
  }
  function crown(c){
    c.save();
    const bronze=metal(c,54);
    disk(c,0,-82,56,null,'#00030cc0',18);
    disk(c,0,-85,55,null,bronze,11);
    disk(c,0,-85,59,null,'#ffde9c99',1.3);
    disk(c,0,-85,50,null,'#4b301c',1.3);
    c.fillStyle=bronze;c.fillRect(-23,-46,46,51);
    for(let i=-1;i<=1;i++)line(c,-28,-10+5*i,28,-10+5*i,'#391e14',2);
    c.beginPath();c.roundRect(-41,-56,82,36,12);c.fillStyle=metal(c,42);c.fill();
    for(let j=-7;j<=7;j++){
      const a=j/7,x=a*37,pad=6*a*a;
      line(c,x,-55+pad,x,-22-pad,'#290f0fb3',2);
      line(c,x+2,-55+pad,x+2,-22-pad,ivory,1);
    }
    c.restore();
  }
  // Small optical plates keep long gradient ramps and clipped metal edges
  // out of the live path. The major plates use the original authored PNG.
  function optics(){
    function panel(w,h,scale,paint){
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);
      const g=canvas.getContext('2d',{willReadFrequently:true});
      g.scale(canvas.width/w,canvas.height/h);
      paint(g);
      return canvas;
    }
    function glow(colours){
      return panel(128,128,1,g=>{g.fillStyle=radial(g,64,64,64,colours);g.fillRect(0,0,128,128);});
    }
    function pointer(length,size){
      return panel(54,length+90,1.45,g=>{g.translate(27,length+8);hand(g,0,length,size);});
    }
    const casing=panel(1004,1004,.45,g=>{
      g.translate(502,502);
      disk(g,0,0,467,gradient(g.createLinearGradient(-417,-250,261,358),['#cedffe2a','#b4d4ff06','#d0ebff12','#ceedff00','#c2d7ff03','#c0ced812']));
      disk(g,0,0,500,gradient(g.createLinearGradient(-304,-358,97,256),['#6182ad0a','#b4dfff00','#06112214','#05081103','#08080d43','#00050a66']));
    });
    const lens=panel(1000,1000,.38,g=>{
      g.translate(500,500);
      const sheen=radial(g,0,0,475,['#afcde800','#afcde800','#afcde800','#afcde800','#afcde803','#e4f4ff16','#d7eafb00']);
      g.beginPath();g.arc(0,0,469,2.24,4.56);g.quadraticCurveTo(-365,0,469*cos(2.24),469*sin(2.24));g.fillStyle=sheen;g.fill();
      g.strokeStyle='#e1f1ff35';g.lineWidth=1.4;
      g.beginPath();g.arc(0,0,466,2.65,3.67);g.stroke();
    });
    const reflection=panel(300,420,1.25,g=>{
      g.translate(570,210);
      g.strokeStyle=gradient(g.createLinearGradient(0,-126,0,126),
        ['#ffdea100','#ffeab427','#ffebbef2','#fff0bf32','#ffdc9f00']);
      for(const r of [482,461,361]){
        g.lineWidth=r===482?5.6:2.2;
        g.beginPath();g.arc(0,0,r,Math.PI-.38,Math.PI+.38);g.stroke();
      }
      disk(g,-482,0,65,radial(g,-482,0,65,['#ffe8bead','#ffc97436','#faae570a','#fcad5100']));
    });
    return {lens,casing,reflection,hour:pointer(233,14),minute:pointer(336,10),
      pin:panel(64,64,1.65,g=>stud(g,32,32,24,true)),
      key:panel(144,170,1.35,g=>{g.translate(72,150);crown(g);}),
      outer:glow(['#957657cc','#726b6199','#4e51685b','#484b670f','#41445700']),
      shade:glow(['#020406','#02050b','#00020bc4','#01020b00']),
      veil:panel(680,680,.34,g=>disk(g,340,340,339,radial(g,340,340,340,['#00020636','#00020611','#00020629','#0002068e']))),
      bronze:glow(['#ffdc9191','#ffcd7043','#ffbe6100']),
      shadow:panel(166,166,.85,g=>disk(g,83,83,81,radial(g,83,83,81,['#0a1327','#10192b','#101a2c','#14203a','#182137'])))};
  }
  function draw(c,w,h,f){
    if(w<=0||h<=0)return;
    const {x,y,scale:s,travel}=framing(w,h,f.reduced?0:f.lift??f.crest);
    const res=Math.min(1.6,Math.max(.65,Math.ceil(Math.min(w/1480,h/842)*(c.canvas.width/w)*4)/4));
    if(!cache?.atlas&&(!cache||cache.res!==res))cache=ready?sheet(atlas):build(res);
    glass??=optics();
    const {t,low,mid,high,crest}=f;
    const lead=f.lead||0,encore=f.encore||0,wake=f.wake||0;
    const finger=f.interaction,drag=finger?.strength||0;
    const tilt=drag*((finger?.x||0)-.73),lift=drag*((finger?.y||0)-.5);
    c.save();c.fillStyle=radial(c,w*.37,h*.24,w*.8,['#1a2736','#0e1623','#070910','#06070c']);c.fillRect(0,0,w,h);

    c.save();
    c.translate(w*.48,h*.5);c.scale(Math.max(w,h)*.0008,Math.max(w,h)*.0008);
    stamp(c,cache.dust,16*low+57*tilt,10*high+45*lift,sin(t*.03)*.075+.13*encore);
    c.restore();
    c.translate(x,y);c.scale(s,s);
    if(travel){
      c.save();c.globalAlpha*=travel;
      c.drawImage(glass.outer,-890,-1080,1640,1660);
      c.restore();
    }
    c.rotate(-.134+.097*travel);
    c.drawImage(glass.shade,-678,-618,1300,1300);
    c.drawImage(glass.key,-72,-650,144,170);
    stamp(c,cache.base);
    const angle=.038*t+.14*low+.73*crest+.18*lead+.48*encore+.34*tilt+.043*(f.voice||0);
    gears.forEach(([x,y,n,sign,phase],i)=>stamp(c,cache.wheels[i],x,y,phase+angle*sign*40/n));

    c.drawImage(glass.veil,-340,-340,680,680);
    stamp(c,cache.bridge);
    c.save();c.translate(0,-174);
    stamp(c,cache.sky,0,0,-t*.014+high*.11-crest*.8-encore*.59);
    c.translate(6+mid*12,0);stamp(c,cache.moon);
    c.beginPath();c.arc(0,0,72,0,tau);c.clip();
    // The returning passage brings the shadow across the opposite limb.
    const occult=-39-crest*127+low*11+encore*(91+198*crest)-wake*18;
    c.drawImage(glass.shadow,occult-83,-103,166,166);
    c.restore();
    if(travel){
      c.save();c.globalAlpha*=travel;
      c.drawImage(glass.bronze,-190,-364,380,380);
      c.restore();
    }
    c.save();c.rotate(-.82+.064*low-.3*crest);c.drawImage(glass.hour,-27,-241,54,323);c.restore();
    c.save();c.rotate(1.18+.0017*t+.043*mid+.16*crest);c.drawImage(glass.minute,-27,-344,54,426);c.restore();
    c.save();c.rotate((t%60)*tau/60+high*.086+.29*crest);
    line(c,0,92,0,-444,'#e39e55',2.6);
    disk(c,0,86,10,dark,'#ffd9aa',3);disk(c,0,-385,7,'#9f3020',ivory,1.3);c.restore();
    c.drawImage(glass.pin,-32,-32,64,64);
    c.drawImage(glass.casing,-502,-502,1004,1004);
    // Grazing reflection on the curved glass. Restrict it to the outer lip.
    c.save();c.rotate(.42+mid*.082-crest*.23+.28*lift-.21*tilt);
    c.drawImage(glass.lens,-500,-500,1000,1000);c.restore();
    // A moving sliver of window light catches the polished bevels. Project
    // onto their arcs, leaving the dial markings and neighbouring words dark.
    const offset=.39*sin(t*.19)+.61*lead-.83*encore+.27*wake-.92*lift+.16*mid;
    c.save();c.rotate(offset);c.globalCompositeOperation='lighter';
    c.globalAlpha*=.46+.23*crest+.29*drag;
    c.drawImage(glass.reflection,-570,-210,300,420);
    c.restore();
    c.restore();
  }
  root.ChronographArt={draw,warm,bake,framing,prepared:()=>!!bitmap,dispose(){cache=glass=warming=null;bitmap?.close();bitmap=null;}};
  requestSheet();
})(window);


/* 追光剧院. All moving lights and fabric are sampled from the caller's transport.
 * The loom, parquet, auditorium and beam transmission maps are woven once. */
(function(root){
  'use strict';
  const {cos,sin,exp,pow,PI}=Math, W=1600,H=900;
  let plates,preparing,surfaces;
  // Decode the authored plates outside the playback hot path. The actual
  // folds, shadows and lighting still move independently in draw().
  const images={};
  if(!root.__bakeTheatre){
    for(const id of ['drape','beam','back','front']){
      const img=images[id]=new Image();
      img.decoding='async';img.src='assets/marquee/'+id+'.png';
      img.decode().catch(()=>{}); // Missing files use the procedural path.
    }
  }
  const limit=x=>Math.max(0,Math.min(1,x));
  function random(seed){
    let s=seed;
    return ()=>((s=Math.imul(1664525,s)+1013904223>>>0)/4294967296);
  }
  function plate(w,h,paint){
    const canvas=document.createElement('canvas');
    canvas.width=w; canvas.height=h;
    paint(canvas.getContext('2d'),random(w+h));
    return canvas;
  }
  function fill(c,color,x,y,w,h){
    c.fillStyle=color;c.fillRect(x,y,w,h);
  }
  function ramp(g,colors){
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
  }
  function line(c,col,width,...p){
    c.strokeStyle=col;c.lineWidth=width;c.beginPath();c.moveTo(p[0],p[1]);
    if(p.length===8)c.bezierCurveTo(...p.slice(2));
    else c.lineTo(p[2],p[3]);
    c.stroke();
  }
  function oval(c,col,x,y,a,b){
    c.fillStyle=col;c.beginPath();c.ellipse(x,y,a,b,0,0,PI*2);c.fill();
  }
  function haze(c,col,x,y,a,b){
    c.save();c.translate(x,y);c.scale(a,b);
    fill(c,ramp(c.createRadialGradient(0,0,0,0,0,1),[col,col.slice(0,7)+'00']),-1,-1,2,2);
    c.restore();
  }
  function lamp(c,x,y,size){
    haze(c,'#ffac5460',x,y,size*12,size*12);
    haze(c,'#ffbb6aef',x,y,size*4,size*4);
    oval(c,'#fff4ca',x,y,size*.86,size*1.2);
  }
  function floor(c,r){
    // Vanishing point above the rear edge of the stage.
    const floorY=675;
    fill(c,ramp(c.createLinearGradient(0,675,0,900),
      ['#291b16','#38241d','#231714','#140f11','#08070a']),0,floorY,W,H-floorY);
    for(let i=-50;i<=50;i++){
      const x=W/2+i*29;
      const d=97*i;
      line(c,'#09070ac9',1.4,x,675,W/2+d,900);
      line(c,'#ffc59120',1,x+1.5,675,W/2+d+1.5,900);
      for(let j=0;j<55;j++){
        const off=i+r(), y=675+r()*225, len=Math.min(900-y,2+r()*55);
        const start=W*.5+off*(29+68*(y-675)/225);
        line(c,r()<.5?'#09061428':'#f59d5a14',r()*1.9,start,y,start+off*68*len/225,y+len);
      }
    }
    for(let y=678;y<900;y+=5+(y-676)*.19){
      line(c,'#11090885',1,0,y,W,y);line(c,'#f2c69122',1,0,y+1,W,y+1);
    }
    haze(c,'#ffac5e35',800,691,660,146);
    for(let j=0;j<1600;j++){
      const x=r()*W,y=675+r()*162;
      fill(c,r()<.5?'#ffdfae15':'#160d141f',x,y,1+r()*23,r()*1.5);
    }
  }
  function chandelier(c){
    c.save();c.translate(800,-25);
    // Curved brass arms and strings of faceted amber glass.
    for(const side of [-1,1]){
      c.save();c.scale(side,1);
      for(let k=1;k<5;k++){
        const x=20+k*18,y=77-7*k;
        line(c,'#5a3821',3,0,65,x*.65,56,x*.78,y+36,x,y);
        line(c,'#eaca7f',.85,0,65,x*.65,55,x*.78,y+34,x,y);
        for(let j=0;j<=24;j++){
          const t=j/24;
          oval(c,j%3?'#b28c5d':'#ffe1a8',t*x,76+(y-75)*t+12*sin(t*PI),.95,1.65);
        }
        oval(c,'#855129',x,y,6,2);
        fill(c,'#edca8e',x-1,y-11,2,11);
        lamp(c,x,y-13,2.4);
      }
      c.restore();
    }
    for(let i=-26;i<=26;i++){
      const x=i*1.02,y=70+35*pow(1-Math.abs(i)/26,1.4);
      line(c,i%2?'#ad663e':'#f5c07b',.7,x,0,x,y);
      oval(c,i%3?'#f7c786':'#fff9c9',x,y,1.14,2.8);
    }
    for(let i=0;i<3;i++){
      const y=29+i*19;
      oval(c,'#65371e',0,y,34,6);
      oval(c,'#f3d293',0,y-1,33,2);
      for(let j=-5;j<6;j++)lamp(c,6*j,y+2*cos(j*.32),1.1);
    }
    haze(c,'#ffa94550',0,50,170,134);lamp(c,0,104,3.2);c.restore();
  }
  function backdrop(c,r){
    fill(c,ramp(c.createLinearGradient(0,0,0,675),
      ['#100d10','#211a1f','#14141e','#0c0f19','#101422','#211923']),0,0,W,680);
    haze(c,'#532f3d62',800,685,745,320);
    for(let i=0;i<1200;i++){
      const x=r()*W;
      fill(c,'#09081208',x,0,r()*12,675);
    }
    for(let s=0;s<2;s++){
      c.save();if(s){c.translate(W,0);c.scale(-1,1);}
      // The side boxes are revealed behind the drawn velvet at the refrain.
      for(let layer=0;layer<3;layer++){
        const x=195+layer*42;
        fill(c,ramp(c.createLinearGradient(x,0,x+38,0),
          ['#100c10','#42281f','#211319','#0b080c','#2a1714','#0b080c']),x,65,42,610);
        for(let i=0;i<4;i++)line(c,'#ffbb6a30',1,x+i*7,80,x+i*7,675);
      }
      for(let i=0;i<3;i++){
        const y=190+i*189;
        line(c,'#180d10',16,182,y+45,192,y-110,291,y-110,307,y+45);
        line(c,'#9d6443',1.1,182,y+45,192,y-110,291,y-110,307,y+45);
        haze(c,'#d892566e',253,y,135,130);
        for(let j=0;j<4;j++){
          const x=181+j*29;
          line(c,'#b88a51',1.3,x,y-10,x,y+14);
          lamp(c,x,y-12,2.5);
        }
        for(let j=0;j<19;j++){
          const x=161+j*8;
          fill(c,'#0d0b0c',x,y+40,5,39);
          oval(c,'#60452d',x,y+53,2,6);
          line(c,'#9d6f3f',.6,x,y+36,x,y+66);
        }
        fill(c,'#120c0d',156,y+69,159,26);
        for(let j=0;j<7;j++)oval(c,'#875131',171+j*21,y+83,2.4,1.2);
        for(const dy of [38,67,76,79,90])line(c,'#aa7746',1,155,y+dy,315,y+dy);
      }
      haze(c,'#dd996d22',360,656,440,445);
      // A coved gilt cornice with rows of incandescent bulbs.
      for(let j=0;j<5;j++)line(c,['#100b0e','#67432b','#201213','#886043','#37221b'][j],[43,9,6,2,1][j],
        30,147+j*6,340,58+j*6,585,55+j*6,800,55+j*6);
      for(let j=0;j<22;j++){
        const x=138+30*j;
        lamp(c,x,61+.00016*(800-x)**2,1.32);
      }
      for(const x of [492,596]){
        fill(c,'#151215',x-17,92,34,15);
        line(c,'#876440',1.5,x-20,107,x+20,107);
        oval(c,'#0c080b',x,108,18,5);
        oval(c,'#a97136',x,108,11,3.8);
        lamp(c,x,108,x===492?3.5:1.76);
      }
      c.restore();
    }
    haze(c,'#131c3240',800,413,570,308);
    chandelier(c);
    floor(c,r);
    for(let i=0;i<200;i++){
      const x=r()*W,y=120+550*r(),d=.25+r()*.8;
      oval(c,'#eccf933c',x,y,d,d);
    }
  }
  // Use a tie point to compress the nap of the velvet. Folds above the tie
  // fall in long catenaries, then flare out into the hem below the rope.
  function fabric(c,r){
    const width=c.canvas.width,height=c.canvas.height;
    const image=c.createImageData(width,height),data=image.data;
    const edge=y=>319+181*pow(Math.max(0,1-y/556),1.57)+87*pow(Math.max(0,(y-556)/230),1.5);
    for(let y=0;y<799;y++){
      const end=edge(y),d=y/556,v=Math.abs(1-d),bulge=1-.09*exp(-v*v*420);
      const edgeX=end*bulge;
      for(let x=0;x<=edgeX;x++){
        const u=x/edgeX;
        const z=u*13.25+v*(.84*sin(9*u)+.33*sin(15*u))+d*.09*sin(u*37);
        const angle=z*2*PI+.49*sin(z*2.42)+.28*cos(z*1.23);
        const fold=sin(angle)+.25*sin(2*angle+.85)+.1*sin(3*angle+2);
        const sheen=pow(Math.max(0,cos(angle-.63)),4)*(.34+.66*cos(1.55*z)**2);
        const hot=exp(-((1-u)*25))+.12*exp(-v*16);
        const light=(.36+.59*u)*(.72+.26*cos((y-195)*.005))*
          (1-.45*exp(-v*35))*(.66+.32*cos(1.4*z-v*2.4)**2);
        const dye=light*(.54+fold*.46+sheen*.34+hot*.68)*(.82+r()*.34);
        const grain=r()*5;
        if(y>780+8*fold+7*sin(z*.88))continue;
        const i=4*(y*width+x);
        data[i]=16+164*dye+grain;
        data[i+1]=5+9*dye+grain+light*14*sheen+hot*18;
        data[i+2]=11+25*dye+grain+light*10*sheen;
        data[i+3]=Math.round(255*limit(edgeX-x));
      }
    }
    c.putImageData(image,0,0);
    for(let j=0;j<3;j++){
      const off=j*6;
      line(c,'#260e09',6,-10,412+off,104,576+off,250,560+off,297,554+off);
      for(let i=0;i<317;i++){
        const p=i/316,q=1-p,x=-10*q**3+312*p*q*q+750*p*p*q+297*p**3;
        const y=412*q**3+1728*p*q*q+1680*p*p*q+554*p**3+off;
        line(c,i%5===0?'#3a1b0d':i%3===0?'#e3b867':'#875827',1.3,x-1,y+1,x+1,y-2);
      }
    }
    for(let z=0;z<2;z++){
      const x=269-z*16,y=617-z*19;
      line(c,'#70401d',4,294,560,289,577,x-2,y-27,x,y);
      line(c,'#dfab55',1,294,560,289,577,x-2,y-27,x,y);
      for(let j=0;j<92;j++){
        const u=r()-.5;
        line(c,['#321609','#bb8443','#78401a','#ce9751'][j%4],1,x+u*6,y,x+u*19-3,y+49+r()*6);
      }
      oval(c,'#452213',x,y,8,11);
      for(let k=-8;k<=8;k+=2)oval(c,k%4?'#af7e43':'#6c4429',x,y+k,6-Math.abs(k)*.35,1.45);
      oval(c,'#f4d47f',x+2,y-1,1,3);
    }
  }
  function apron(c,r){
    haze(c,'#100912a8',800,977,1190,229);
    for(let j=0;j<3;j++){
      const step=44+j*15;
      for(let x=-34+j*18;x<W+50;x+=step){
        const y=828+j*43-52*pow((x-800)/800,2)+r()*5;
        const w=step*.48;
        const g=ramp(c.createLinearGradient(0,y-18,0,y+27),['#4a231a','#270e13','#130b10','#08070a']);
        c.fillStyle=g;c.beginPath();c.roundRect(x-w,y-17,w*2,83,12);c.fill();
        if(r()<.84){
          const cap=10+j*2+r()*4,head=y-13-r()*18,lean=r()-.5;
          const hair=r()<.55;
          c.save();c.translate(x+lean*11,head);c.rotate(.24*lean);c.scale(cap,cap);
          c.fillStyle='#09080d';c.beginPath();
          c.moveTo(-1.92,3.2);
          c.bezierCurveTo(-1.7,1.04,-.61,1.8,-.47,.88);
          c.bezierCurveTo(-1.26,-.2,-.89,-1.06,.05,-1.06);
          c.bezierCurveTo(.96,-1.08,1.21,-.15,.47,.89);
          c.bezierCurveTo(.78,1.75,1.92,1.01,1.97,3.2);
          c.fill();
          if(hair)oval(c,'#09080d',0,.35,.98,1.52);
          else for(const side of [-1,1])oval(c,'#09080d',.81*side,.21,.13,.29);
          c.beginPath();c.arc(0,0,hair?1.15:1.04,4.04+lean*.7,5.63+lean*.36);
          c.lineWidth=.065;c.strokeStyle='#ffb05b29';c.stroke();
          if(hair&&r()>.43)oval(c,'#09080d',.2,-1.13,.48,.42);
          c.restore();
        }
      }
    }
    fill(c,ramp(c.createLinearGradient(0,761,0,900),['#06060a00','#09070a40','#030307eb']),0,760,W,140);
    fill(c,ramp(c.createRadialGradient(800,431,530,800,431,941),['#10081200','#08050926','#070308e5']),0,0,W,H);
  }
  function filament(c,r){
    // Beam map in emitter space. Its fine rays shear with the projected cone.
    const w=c.canvas.width,h=c.canvas.height;
    const image=c.createImageData(w,h);
    const density=[];
    for(let k=0;k<=w;k++)density.push((.83+.15*r())*(.94+.06*sin(k*.43+sin(k*.12)))*
      pow(1-(2*k/w-1)**2,2.1));
    for(let y=0;y<h;y++){
      const v=y/h,span=.055+v*.945;
      const fade=.42*exp(-6*v)+.103+.124*v*v;
      for(let x=0;x<w;x++){
        const i=(x-w/2)/span+w/2;if(i<=0||i>=w)continue;
        const p=(y*w+x)*4;
        image.data[p]=255;image.data[p+1]=219;image.data[p+2]=164;
        image.data[p+3]=255*fade*density[Math.floor(i)]*(.94+r()*.12);
      }
    }
    c.putImageData(image,0,0);
  }
  function layer(id,width,height,make){
    const image=surfaces?.[id];
    if(image?.width===width&&image.height===height)return image;
    const img=images[id];
    return img?.complete&&img.naturalWidth===width&&img.naturalHeight===height?img:plate(width,height,make);
  }
  function create(){
    const r=random(3457);
    const dust=Array.from({length:320},()=>{
      const u=r(),v=r(),s=r(),k=r(),size=.4+s*s*1.51;
      return {x:193+u*1210,v,pace:.01+.008*s,sin:sin(k*26),cos:cos(k*26),
        rise:13*sin(k*17),drift:45*(.36+s)*cos(k*9),gain:.45+.5*k,size};
    });
    return {back:layer('back',W,H,backdrop),drape:layer('drape',504,804,fabric),front:layer('front',W,H,apron),
      beam:layer("beam",292,600,filament),dust};
  }
  function beam(c,x,end,y,w,strength){
    c.save();
    c.globalAlpha*=strength;
    c.translate(x,108);
    c.transform(1,0,(end-x)/(y-108),1,0,0);
    c.drawImage(plates.beam,-w*.5,0,w,y-108);
    c.restore();
    c.save();
    c.globalAlpha*=strength;
    haze(c,'#fff1b571',end,y,w*.53,21);
    haze(c,'#ffb35245',end,y,w*.77,45);
    haze(c,'#ffdba642',end,y+27,w*.29,51);
    haze(c,'#ffe7b544',x,108,95,90);
    lamp(c,x,108,3);
    c.restore();
  }
  function warm(w,h,ratio=1){
    if(!images.drape||preparing||surfaces||!(w>0&&h>0&&ratio>0))return;
    const job=preparing=Promise.allSettled(Object.values(images).map(async img=>{
      const resource=await fetch(img.src);
      return root.createImageBitmap(await resource.blob());
    })).then(results=>{
      if(preparing!==job||results.some(r=>r.status!=='fulfilled')){
        for(const r of results)r.value?.close();
        return;
      }
      surfaces=Object.fromEntries(Object.keys(images).map((key,i)=>[key,results[i].value]));
      plates=create();
    }).finally(()=>{if(preparing===job)preparing=null;});
  }
  function draw(c,w,h,f){
    if(!(w>0&&h>0))return;
    if(!plates)plates=create();
    const still=f.reduced,t=still?0:f.t,low=still?0:f.low,mid=still?0:f.mid,high=still?0:f.high;
    const a=still ? .2 : limit(f.lift??f.crest),open=a*a*(3-2*a);
    const lead=f.lead||0,encore=f.encore||0,wake=f.wake||0;
    const finger=f.interaction,drag=finger?.strength||0;
    const target=drag*((finger?.x||0)*W-W*.5);
    c.save();c.scale(w/W,h/H);
    const alpha=c.globalAlpha;
    c.drawImage(plates.back,0,0);
    c.globalCompositeOperation='lighter';
    // The first chorus crosses the outside beams. The return opens a fan
    // towards the boxes while the inner pair keeps tracking the singer.
    const throwX=418+734*open-encore*(103+767*open)+74*lead+mid*98;
    const left=throwX+sin(.43*t)*34+target*.28;
    const right=W-(throwX+sin(.43*t+2)*34)+target*.28;
    // Aim the two inner lanterns through the active syllable and let
    // their light land on the floor, never on the caption itself.
    const follow=!still&&Number.isFinite(f.focus);
    const focusX=follow?W*limit(f.focus):0;
    const focusY=Number.isFinite(f.focusY)?Math.max(278,Math.min(595,f.focusY*H)):414;
    const focusDepth=(focusY-108)/578;
    const poolLeft=follow?Math.max(50,Math.min(W-50,596+(focusX-596-16)/focusDepth)):0;
    const poolRight=follow?Math.max(50,Math.min(W-50,1004+(focusX-1004+16)/focusDepth)):0;
    for(let i=0;i<2;i++){
      const offset=sin(.43*t+i*2)*34+mid*98;
      const end=i?right:left;
      beam(c,i?1108:492,end,722+14*sin(t*.26+i)-37*wake,312+61*open+98*encore,.81+.19*open);
      if(follow){
        const pool=(i?poolRight:poolLeft)+offset*.13;
        beam(c,i?1004:596,pool,686,236-48*open,.34+.23*open+.07*(f.voice||0));
      }else beam(c,i?1004:596,i?962+offset:638-offset,686,348,.35);
    }
    if(follow)haze(c,'#ffce791a',focusX,focusY+27,110,60);
    if(open){
      // House lights warm up in rows from the orchestra to the upper boxes
      // as the drapes draw back. Amber spill starts at the brass fittings.
      for(let row=0;row<3;row++){
        const level=limit((open-.18*row)*1.63);
        c.globalAlpha=alpha*level*level*(3-2*level);
        const y=556-row*189;
        for(const x of [239,W-239])haze(c,'#ff994e63',x,y,180,106);
      }
      c.globalAlpha=alpha*open;
      haze(c,'#ffd19851',800,58,260,109);
      for(let j=-5;j<=5;j++){
        const x=800+j*87,y=669+Math.cos(j*1.12+t*.41)*4;
        const weight=limit(open*1.84-Math.abs(j)*.16);
        c.globalAlpha=alpha*weight;
        haze(c,'#ffb74e7a',x,y,41,39);
        oval(c,'#fff1be',x,y,3.5,1.84);
        haze(c,'#ffcc682e',x,y+28,14,51);
      }
      c.globalAlpha=alpha;
    }
    const wind=sin(t*.54)*22,cross=cos(t*.54)*22;
    c.fillStyle='#ffeac0';
    for(const dust of plates.dust){
      const age=(dust.v+t*dust.pace)%1;
      const y=141+age*543+high*dust.rise;
      const x=dust.x+wind*dust.cos+cross*dust.sin+high*dust.drift+target*.091*age;
      const d=(y-108)/612;
      const ray=Math.min(Math.abs(x-492-(left-492)*d),Math.abs(x-1108-(right-1108)*d));
      const envelope=limit(age*(1-age)*20);
      let scatter=.04+(.36+.45*open)*exp(-ray*ray/17100);
      if(follow){
        const depth=(y-108)/578;
        const near=Math.min(Math.abs(x-596-(poolLeft-596)*depth),Math.abs(x-1004-(poolRight-1004)*depth));
        scatter+=.24*exp(-near*near/6500);
      }
      const gain=alpha*envelope*scatter*dust.gain;
      if(gain<.028)continue;
      c.globalAlpha=gain;
      const r=dust.size;
      if(r<.9)c.fillRect(x-r*.8,y-r*.8,1.6*r,1.6*r);
      else {c.beginPath();c.arc(x,y,r,0,PI*2);c.fill();}
    }
    c.globalAlpha=alpha;c.globalCompositeOperation='source-over';
    for(let j=0;j<2;j++){
      c.save();
      c.translate(j?W:0,0);
      c.scale(j?-1:1,1);
      c.translate(18-202*open-27*lead-23*wake+(j?-1:1)*target*.036,0);
      c.transform(1-.075*open+.047*low,0,.021*low+.006*sin(t*.37+j),1,0,0);
      c.drawImage(plates.drape,0,0);
      c.restore();
    }
    c.drawImage(plates.front,0,0);
    c.restore();
  }
  root.MarqueeArt={draw,warm,prepared:()=>!!surfaces,dispose(){
    for(const image of Object.values(surfaces||{}))image.close();
    plates=surfaces=preparing=null;
  },ready:()=>Object.values(images).filter(v=>v.complete&&v.naturalWidth>0).length};
  if(root.__bakeTheatre)root.MarqueeArt.bake=()=>{
    const p=create();
    return Object.fromEntries(['front','back','beam','drape'].map(id=>[id,p[id].toDataURL()]));
  };
})(window);


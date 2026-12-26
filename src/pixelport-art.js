// Rooftop listening post. Every layer, including the cat, lives on the same
// low-resolution pixel grid. Only the final composite is scaled to the stage.
(() => {
  'use strict';
  const {round:R,sin:S,cos:C,floor:F,PI}=Math,H=216;
  const clamp=x=>Math.max(0,Math.min(1,x||0));
  function rise(x,a,b){
    const u=clamp((x-a)/(b-a));
    return u*u*(3-2*u);
  }
  function seeded(seed){
    return ()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  }
  function layer(w,h=H){
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    return canvas.getContext('2d');
  }
  const dot=(c,x,y,col,w=1,h=1)=>{
    c.fillStyle=col;c.fillRect(R(x),R(y),R(w),R(h));
  };
  function stroke(c,x,y,X,Y,col,size=1){
    const n=Math.ceil(Math.max(Math.abs(x-X),Math.abs(y-Y),1));
    c.fillStyle=col;
    for(let i=0;i<=n;i++)c.fillRect(R(x+(X-x)*i/n),R(y+(Y-y)*i/n),size,size);
  }
  function oval(c,x,y,w,h,col){
    c.fillStyle=col;
    for(let j=-h;j<=h;j++){
      const r=R(w*Math.sqrt(1-j*j/((h+.35)*(h+.35))));
      c.fillRect(R(x)-r,R(y)+j,r*2+1,1);
    }
  }
  function bloom(c,x,y,d,col){
    const g=c.createRadialGradient(x,y,0,x,y,d);
    g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');
    dot(c,x-d,y-d,g,d*2,d*2);
  }
  function ramp(c,w,stops){
    const g=c.createLinearGradient(0,0,0,H);
    for(const [at,col] of stops)g.addColorStop(at,col);
    dot(c,0,0,g,w,H);
  }
  // Tall banks of ochre clouds have dark tops and backlit edges.
  function clouds(w,seed,near){
    const c=layer(w+70),rand=seeded(seed);
    for(let i=0;i<33;i++){
      const x=F(rand()*(w+70)),y=near?114+F(rand()*27):19+F(rand()*87);
      if(!near&&x>w*.415&&y>46&&x<w*.95)continue;
      const r=6+rand()*28;
      for(let j=0;j<9;j++){
        const xx=R(x+(rand()-.5)*r*2),k=F(3+rand()*r*.55);
        const h=F(k*(.1+rand()*.46))+1,yy=y+F(rand()*3);
        oval(c,xx,yy-h,k,h,near?'#ffc181':'#f8897c');
        oval(c,xx,yy-h-1,k-1,h,near?'#fb8991':'#a75e90');
        oval(c,xx,yy-h-3,k-2,h,near?'#b9668b':'#565285');
      }
      for(let j=0;j<12;j++)dot(c,x+(rand()-.5)*r*3,y+rand()*7,j%3?'#ffb791aa':'#ffc59b',rand()*6);
    }
    return c.canvas;
  }
  function city(w,level){
    const g=layer(w+40),rnd=seeded(225+level),lights=layer(w+40);
    const col=['#b06180','#5d4678','#302e60','#1a1e41'][level],side=['#eb8e85','#9a6087','#554174','#382d55'][level];
    const lit=['#ffcc8e','#ffc07f','#ea8b82','#ac6480'][level];
    for(let i=0;i<w+40;){
      const width=R((6+rnd()*10)*(1+level*.32));
      const top=R(125+level*18-rnd()**2*16-16*Math.abs(i/w-.52));
      const edge=F(width*(.22+.22*rnd())),east=i>w*.29;
      const left=east?i:i+width-edge;
      dot(g,i,top,col,width,H);dot(g,left,top,side,edge,H);
      dot(g,i,top,lit,width);
      if(rnd()>.32){
        dot(g,i+2,top-3,col,width*.42,3);
        dot(g,i+2,top-3,lit,width*.4);
        const h=4+F(15*rnd());
        dot(g,i+3,top-h,col,1,h);dot(g,i+3,top-h,'#ffbd8b');
      }
      const step=F(rnd()*2+2),bw=rnd()>.68?2:1;
      for(let y=top+2;y<Math.min(H,top+70);y+=step){
        for(let x=i+1;x<i+width-bw;x+=bw+1){
          const r=rnd();
          if(r<.34)dot(g,x,y,r<.08?lit:r<.21?'#ff926384':'#9889bb70',bw);
          else if(r>.74)dot(lights,x,y,r>.92?'#89e4fe':'#ffd382',bw);
        }
      }
      if(level===3&&rnd()>.49){
        dot(g,i+width-2,top+5,'#150f2d',5,13);
        dot(g,i+width-1,top+6,'#f07573',3,11);
        for(let k=0;k<4;k++)dot(g,i+width-1,top+7+k*2,'#ffecc3',1+k%3);
      }
      i+=width;
    }
    const tint=layer(w+40);
    tint.drawImage(g.canvas,0,0);
    tint.globalCompositeOperation='source-in';
    ramp(tint,w+40,[[0,'#11236066'],[.5,'#1f308472'],[1,'#07133ea4']]);
    return [g.canvas,lights.canvas,tint.canvas];
  }
  function launchTower(w){
    const g=layer(w+42),x=F(.883*w)+15;
    g.translate(x,0);
    const dark='#2a2955',iron='#554577',gold='#ffc085';
    for(let j=0;j<7;j++){
      const width=4+j,top=115+j*8;
      stroke(g,-width,top,width+1,top+8,iron);
      stroke(g,width,top,-width-1,top+8,iron);
      dot(g,-width,top,dark,width*2+1);
      dot(g,-width,top,gold);
    }
    for(const u of [-1,1]){
      stroke(g,3*u,108,11*u,171,dark,2);
      stroke(g,3*u-1,108,11*u-1,171,u===-1?gold:iron);
    }
    dot(g,-7,105,dark,15,9);dot(g,-5,102,dark,11,4);
    dot(g,0,89,dark,1,14);dot(g,0,89,'#fff2aa');
    dot(g,-6,106,gold,11,3);dot(g,-6,106,'#fff9d5',6,2);
    for(let i=-4;i<=6;i+=4)dot(g,i,106,iron,1,3);
    dot(g,-8,104,dark,17);dot(g,-8,104,gold,7);
    dot(g,-10,110,dark,21,2);
    bloom(g,-3,107,14,'#ffab7080');
    return g.canvas;
  }
  // The diagonal of the star field continues the slope of the aerial.
  // Its two shelves of blue dust leave a dark channel between them, and
  // curve up above the sung line. The specks are fixed to their shelf.
  function river(w){
    const g=layer(w+24,122),rand=seeded(503);
    const ridge=x=>106-130*x+26*x*x+5*S(x*12);
    g.globalCompositeOperation='lighter';
    for(let i=0;i<48;i++){
      const x=rand()*.84,y=ridge(x)+rand()*19-10;
      bloom(g,w*x+12,y,9+25*rand(),i%3?'#206fd62b':'#9d73e42e');
    }
    for(let i=0;i<w*5;i++){
      const u=rand()*.84,x=w*u+12,d=rand()**1.65*(i%3?-24:15);
      const y=ridge(u)+d+S(u*41)*2+3*S(u*23)+(i%3?-3:1);
      const bright=rand();
      const a=rise(u,0,.28)*(1-rise(u,.64,.84));
      g.globalAlpha=a*(1-Math.abs(d)*.027);
      if(bright>.982)bloom(g,x,y,4,'#99c2ff8a');
      dot(g,x,y,bright>.955?'#afe9ff':bright>.84?'#ffb4d076':'#5999ff4b',bright>.6?1:2);
    }
    return g.canvas;
  }
  function* build(w){
    const sky=layer(w),stars=layer(w),rnd=seeded(9);
    ramp(sky,w,[[0,'#10153d'],[.18,'#303273'],[.4,'#694881'],[.53,'#db6e7a'],[.63,'#ffba85'],[1,'#fc895b']]);
    const x=F(w*.26),y=86;
    bloom(sky,x,y,Math.max(92,w*.345),'#fa687cd1');
    bloom(sky,x,y,67,'#ff9e55');
    bloom(sky,x,y,36,'#ffc482');
    const sun=layer(108,90);
    oval(sun,52,40,21,21,'#ffdc95');
    oval(sun,52,38,21,19,'#fff6bf');
    for(let j=0;j<16;j++)dot(sun,52+rnd()*56-37,46+rnd()*19,'#ffa0799a',7+rnd()*34);
    for(let i=0;i<w*.65;i++){
      const a=rnd()*w,b=rnd()*85;
      dot(sky,a,b,'#ffefcd55');
      if(i%7)dot(stars,a,b,i%3?'#fff1ca':'#76e3ff');
    }
    for(let j=0;j<w*14;j++){
      const a=F(rnd()*w),b=F(rnd()*H*.62);
      if((a+b)%2===0)dot(sky,a,b,'#ffb2b519');
    }
    yield;
    const blue=layer(w);
    ramp(blue,w,[[0,'#050933'],[.30,'#112557f9'],[.45,'#513e8cea'],[.58,'#b3679cc0'],[.7,'#3934a400']]);
    const moon=layer(138,138);
    bloom(moon,69,69,67,'#67ceff9d');
    bloom(moon,69,69,39,'#ffccea94');
    oval(moon,69,69,21,21,'#b2d4ff');
    oval(moon,67,67,19,19,'#e1f4ff');
    oval(moon,61,72,5,3,'#c7e3ff');oval(moon,57,67,2,2,'#c7e3ff');
    oval(moon,74,78,3,2,'#c7e3ff');oval(moon,77,59,1,1,'#c7e3ff');
    const deckLayer=layer(w,H+40);
    deck(deckLayer,w,H);
    const ship=layer(68,40);
    dirigible(ship,34,16);
    yield;
    const cloudsFar=clouds(w,712,false);
    yield;
    const cloudsNear=clouds(w,2,true),buildings=[];
    yield;
    const galaxy=river(w);
    for(let i=0;i<4;i++){
      yield;
      buildings.push(city(w,i));
    }
    return {w,blue:blue.canvas,sky:sky.canvas,stars:stars.canvas,
      ship:ship.canvas,deck:deckLayer.canvas,sun:sun.canvas,moon:moon.canvas,galaxy,
      clouds:[cloudsFar,cloudsNear],buildings,tower:launchTower(w),frame:layer(w)};
  }
  const ink='#171732',gold='#ffc682',orange='#f79152',cream='#fff1c5';
  function ear(c,x,y,flip){
    c.save();c.translate(x,y);c.scale(flip,1);
    for(let j=0;j<14;j++){
      const d=F(j*.95);
      dot(c,0,j,ink,d+5);
      if(j>=2)dot(c,1,j,gold,d+2);
      if(j>=4)dot(c,3,j,'#d16057',d-1);
    }
    c.restore();
  }
  function cat(c,X,Y,f,climb){
    const {t,mid,low,high,progress:p,interaction:hand}=f;
    const voice=clamp(f.voice??(clamp(mid+.28)*S(PI*p)));
    const nod=R(1.25*S(t*1.97)+1.6*low-2*climb+mid*S(PI*2*p)-1.4*voice);
    c.save();c.translate(R(X),R(Y));
    // Tail tip curls over the rim. Wind unrolls the scarf as the music rises.
    for(let pass=0;pass<2;pass++)for(let j=0;j<=18;j++){
      const k=j/18;
      const x=-12-23*S(1.59*k)-14*k*k*S(t*1.1+k*2+mid);
      const y=-5+25*k*k+7*k*S(t*.92+3*k)-10*climb*k;
      if(!pass)oval(c,x,y,4,4,ink);
      else oval(c,x,y,3,3,j>14?cream:j%7>=5?'#be5145':orange);
    }
    oval(c,-2,-12,19,15,ink);oval(c,-2,-12,17,14,'#bf5441');
    oval(c,2,-13,15,14,orange);oval(c,7,-11,9,11,cream);
    oval(c,-11,-6,10,8,ink);oval(c,-11,-6,9,7,'#ce5938');
    oval(c,-9,-8,7,5,orange);
    for(const x of [-4,10]){
      oval(c,x,-2,6,5,ink);oval(c,x,-2,5,4,cream);
      dot(c,x-2,0,'#de9891',1,2);dot(c,x+1,0,'#de9891',1,2);
    }
    for(let j=0;j<40;j++){
      const k=j/40,x=-11-j;
      const y=R(-20+9*k-19*k*climb+k*(3+2*climb)*S(t*2.2-j*.21+high));
      const len=R(6+3*S(k*3.3))-Math.max(0,j-37);
      dot(c,x,y,ink,1,len+2);dot(c,x,y+1,'#c21b51',1,len);
      dot(c,x,y+1,j>32&&j<36?'#ffdd8f':'#fc594c',1,2);
    }
    oval(c,0,-19,16,6,ink);oval(c,0,-19,15,5,'#cf2449');
    oval(c,1,-18,13,2,'#fc594c');
    c.translate(R(hand?(hand.x-.25)*hand.strength*3:0),nod-34);
    // Leather band, little hooked ears, white muzzle.
    oval(c,0,-3,22,18,ink);oval(c,0,-3,21,17,'#5d4e70');oval(c,0,-3,19,16,ink);
    oval(c,19,1,6,10,ink);oval(c,19,1,5,9,'#413859');
    oval(c,0,1,20,15,ink);
    ear(c,-16,-20,1);ear(c,17,-20,-1);
    oval(c,0,1,19,14,'#c8503b');oval(c,3,0,16,14,orange);
    oval(c,5,-2,12,11,gold);oval(c,6,6,13,8,cream);
    for(let i=0;i<3;i++){
      const x=(i-1)*5+4,y=-13+Math.abs(i-1);
      dot(c,x,y,'#e7713d',3,4+(i===1?3:0));dot(c,x,y,'#fff1ab',3);
    }
    // Track the singer's word with the eyes; pointer attention takes
    // precedence and eases back towards the lyric after release.
    const attention=clamp(hand?.strength*1.5);
    const targetX=Number.isFinite(f.focus)?clamp((f.focus-.36)*1.9)*1.75:1;
    const targetY=Number.isFinite(f.focusY)?(f.focusY-.61)*8-climb:-climb*2-p;
    const gaze=R((1-attention)*targetX+attention*((hand?.x??.5)-.32)*3);
    const up=R(Math.max(-3,Math.min(2,targetY))*(1-attention)+attention*((hand?.y??.6)-.6)*5);
    const closed=f.symbol==='sleep'||S(t*1.8)>.987||climb>.66&&S(t*1.33)>.62;
    for(let i=0;i<2;i++){
      const x=i?12:0;
      if(closed){
        dot(c,x-2,1,ink,4,2);dot(c,x-3,2,ink,1,2);dot(c,x+2,2,ink,1,2);
      }else{
        oval(c,x+gaze,1+up,2,3,ink);dot(c,x+gaze,up,cream,2);
      }
      dot(c,x-4,6,'#fa9781',4,2);
    }
    dot(c,6,4,'#762639',3,2);
    dot(c,7,6,ink,1,2);dot(c,5,7,ink,2);dot(c,8,7,ink,2);
    const mouth=R(voice*(2+climb));
    if(mouth){
      dot(c,5,8,'#762639',5,mouth);
      dot(c,6,8+mouth,'#fe8577',3);
    }
    {
      const x=-16;
      oval(c,x,2,7,10,ink);oval(c,x,1,6,9,'#566193');oval(c,x,2,6,8,'#292942');
      oval(c,x,1,4,6,'#e3b468');oval(c,x,1,3,5,'#373c68');
      dot(c,x-1,-1,'#84fff2',2,5);dot(c,x+1,-2,'#84fff2',2,2);
      dot(c,x-3,3,'#84fff2',3,2);
      c.globalAlpha=climb;
      bloom(c,x,1,9,'#34dcff69');
      dot(c,x-5,-5,'#9edcff',3);dot(c,x-6,-4,'#9edcff',1,6);
      dot(c,-15,-19,'#ffeebd',1,6);dot(c,-14,-19,'#fff5bc',3);
      dot(c,14,-19,'#fff5bc',3);dot(c,17,-19,'#cce9ff',1,6);
    }
    c.restore();
  }
  const tokens={
    heart:['.##..##.','########','########','.######.','..####..','...##...'],
    star:['...#...','...#...','..###..','#######','..###..','...#...','...#...'],
    sleep:['#####','...#.','..#..','.#...','#####'],
    rain:['..#..#..#','.##.##.##','.........','.#..#..#.','##.##.##.']
  };
  function thought(c,w,f){
    const icon=tokens[f.symbol],q=f.symbolTime;
    if(!icon)return;
    const x=R(Math.min(w*.275+26+q*6,w*.39-22)),y=R(H*.79-68-q*13);
    const col={heart:'#ff85a6',star:'#fff5a2',sleep:'#a9e3ff',rain:'#83eaff'}[f.symbol];
    c.save();c.globalAlpha=clamp(Math.min(q,1-q)*6);
    for(let layer=0;layer<2;layer++){
      icon.forEach((row,i)=>{
        for(let j=0;j<row.length;j++)if(row[j]==='#'){
          const v=layer?0:1;
          dot(c,x+j*2-v,y+i*2-v,layer?col:'#301d46',2+2*v,2+2*v);
        }
      });
    }
    if(f.symbol==='star')spark(c,x+18,y-4,2);
    c.restore();
  }
  function deck(c,w,h){
    const x=F(.275*w),y=F(h*.79),end=x+41;
    // Deep blue glazed tiles with a hot rim from the setting sun.
    const d='#302951',edge='#ae626e';
    dot(c,0,y,d,end,96);
    dot(c,0,y,edge,end,5);dot(c,0,y,gold,end);
    dot(c,0,y+7,ink,end,2);dot(c,0,y+10,'#513865',end);
    for(let j=0;j<11;j++)for(let k=-1;k<end/30+1;k++){
      const a=k*30+j%2*15;
      dot(c,a,y+12+8*j,ink,28,7);
      dot(c,a,y+12+8*j,'#2d2a50',26,1);
    }
    dot(c,end,y+5,ink,3,89);
    // Perimeter rail and signal cable.
    for(let j=0;j<2;j++){
      for(let i=0;i<w;i++){
        const b=i/(w-1),v=R(6*j-1-b*4+S(b*PI)*15);
        dot(c,i,v,ink,1,1);
      }
    }
    const p=R(w*.09);
    dot(c,p,0,ink,4,y);dot(c,p+4,0,'#803d58',1,y);
    for(let i=0;i<3;i++){
      dot(c,p-7,1+i*6,ink,20,3);
      dot(c,p-5,3+i*6,'#534275',15);
    }
    for(let i=0;i<17;i++)dot(c,p-2,21+i*5,'#4b3860',6,1);
    dot(c,p-4,78,ink,10,20);dot(c,p-3,79,'#3e3358',8,16);
    // Table radio, short aerial and amber tuning scale.
    const a=x-41;
    stroke(c,a-5,y-12,a-9,y-31,ink);
    dot(c,a-13,y-15,ink,24,16);
    dot(c,a-12,y-14,'#70516a',22,13);
    dot(c,a-12,y-14,'#dd8975',22);
    oval(c,a-5,y-7,5,5,ink);oval(c,a-5,y-7,3,3,'#3d3456');
    dot(c,a+2,y-11,ink,7,4);dot(c,a+3,y-10,'#ffcd76',5,2);
    dot(c,a+2,y-5,ink,3,3);dot(c,a+6,y-5,ink,3,3);
  }
  function dirigible(c,x,y){
    c.save();c.translate(R(x),R(y));
    // Gondola suspension, stabilisers and a stitched helium envelope.
    for(let i=-1;i<=1;i+=2)stroke(c,i*8,15,i*16,5,ink);
    for(let i=-14;i<=14;i++)dot(c,-31,i,'#492c59',17-Math.abs(i));
    dot(c,-31,-12,'#f36a52',4,24);
    oval(c,0,0,31,11,ink);oval(c,0,0,30,10,'#975673');
    oval(c,-1,-2,28,8,'#df776c');oval(c,-2,-5,24,5,'#fcac79');
    oval(c,-2,-8,15,2,'#ffe29b');
    for(let i=-2;i<=2;i++){
      const ix=10*i;
      for(let j=-10;j<11;j++){
        const px=ix+R(1.6*i*C(j*.16));
        if((px/30)**2+(j/10.8)**2<=1)dot(c,px,j,'#71355577');
      }
    }
    dot(c,-10,12,ink,22,6);dot(c,-8,18,ink,15,2);
    dot(c,-11,12,'#ef997c',24);
    for(let i=0;i<5;i++)dot(c,-8+i*4,14,'#ffdb9a',2,2);
    dot(c,-16,14,ink,7,2);
    dot(c,-31,-14,'#fff1a8',2);dot(c,24,9,'#fff1a8',2);
    c.restore();
  }
  function flight(c,x,y,t,k,ship){
    c.save();c.translate(R(x),R(y));
    // A string of paper lanterns catches the updraft. At dusk the nearest
    // lantern catches first, followed by those further aft.
    let px=-26,py=1;
    for(let i=0;i<5;i++){
      const q=i/4;
      const x=-37-q*(23+k*26),y=R(3+q*(11-k*17)+S(t*2-i*.76)*(2+q*3));
      c.globalAlpha=.75;
      stroke(c,px,py,x,y,'#422b55');
      c.globalAlpha=.35+.65*rise(k,q*.55,.35+q*.55);
      dot(c,x-2,y,'#dc515e',4,5);dot(c,x-1,y+1,'#ffdc85',2,3);
      bloom(c,x,y+2,7,'#fe966278');
      px=x;py=y;
    }
    c.globalAlpha=1;
    c.drawImage(ship,-34,-16);
    stroke(c,-15+2*S(t*11),14+5*C(t*11),-15-2*S(t*11),14-5*C(t*11),ink,2);
    bloom(c,2,15,8+4*k,'#ffb97d66');
    c.globalAlpha=k;
    bloom(c,0,0,29,'#ff824492');oval(c,0,-3,23,5,'#ffc86351');
    dot(c,-8,13,'#ffeaab',18);
    bloom(c,-30,-12,7,'#fff1a882');
    c.restore();
  }
  function spark(c,x,y,size){
    dot(c,x-size,y,'#ffd795',size*2+1);
    dot(c,x,y-size,'#ffedc7',1,size*2+1);dot(c,x,y,'#fff');
  }
  function lights(c,w,t,f,k){
    const rand=seeded(41);
    for(let j=0;j<44;j++){
      const phase=(rand()+t*(.035+rand()*.07))%1;
      const x=rand()*w+S(j+t*.87)*6;
      const y=177-phase*(40+k*94)+f.low*6;
      const nearCaption=rise(x/w,.35,.46)*rise(y,54,74)*(1-rise(y,94,115));
      const a=clamp((k*1.35-.55*rand()+clamp(f.wake)*.14)*S(PI*phase))*(1-.95*nearCaption);
      if(a<.06)continue;
      c.globalAlpha=a;
      if(j%4===0){
        dot(c,x,y,'#ff7848',3,4);dot(c,x+1,y+1,'#fff2aa',2,3);
        bloom(c,x,y,7,'#ffb85085');
      }else dot(c,x,y,'#ffdd98',2,2);
    }
    c.globalAlpha=1;
    if(f.interaction){
      const {x,y,strength:s}=f.interaction;
      c.globalAlpha=clamp(s*1.4);
      for(let i=0;i<8;i++){
        const a=t*1.3+i*2.4;
        spark(c,w*x+(12+i*3)*C(a),H*y+(7+i*2)*S(a*2),i%3);
      }
      c.globalAlpha=1;
    }
  }
  // Build city blocks in small idle steps. On a fast selection finish only
  // the outstanding steps; never keep a second unfinished city in memory.
  let cache,previous,pending,idle=0;
  const cols=(width,height)=>Math.max(170,Math.min(680,R(width/height*H)));
  function retain(frame){previous=cache;cache=frame;pending=null;}
  function cancel(){
    if(idle)window.cancelIdleCallback(idle);
    idle=0;
  }
  function step(deadline){
    idle=0;
    if(!pending||document.hidden)return;
    const start=performance.now();
    do{
      const result=pending.layers.next();
      if(result.done){retain(result.value);return;}
    }while(deadline.timeRemaining()>2&&performance.now()-start<2);
    idle=window.requestIdleCallback(step);
  }
  function prefetch(width,height){
    if(!width||!height||!window.requestIdleCallback)return;
    const w=cols(width,height);
    if(cache?.w===w||previous?.w===w)return;
    if(pending?.w!==w)pending={w,layers:build(w)};
    if(!idle)idle=window.requestIdleCallback(step);
  }
  function warm(width,height){
    if(!width||!height)return;
    const w=cols(width,height);
    if(cache?.w===w)return;
    if(previous?.w===w){[cache,previous]=[previous,cache];return;}
    cancel();
    const layers=pending?.w===w?pending.layers:build(w);
    let result;
    do{result=layers.next();}while(!result.done);
    retain(result.value);
  }
  const still={t:0,progress:0,low:0,mid:0,high:0,crest:0,lead:0,wake:0,encore:0};
  function draw(ctx,width,height,frame){
    if(width<=0||height<=0)return;
    warm(width,height);
    const {w,sky,stars,clouds,buildings,tower,frame:c}=cache;
    const f=frame?.reduced?still:{...still,...frame};
    const t=f.t,k=clamp(f.lift??(f.crest*.98+f.wake*.31+f.encore*.13+f.lead*.14));
    const dusk=rise(k,.03,.73),night=rise(k,.33,.97);
    const pan=S(t*.19)*3+f.low*2+(f.interaction?(f.interaction.x-.5)*f.interaction.strength*12:0);
    c.drawImage(sky,0,0);
    // Let the sun sink below the roofline before the moon rises so that
    // quiet sustained passages in twilight still read as a single sky.
    const x=F(w*.26),set=rise(k,.08,.59);
    c.globalAlpha=1-rise(k,.38,.57);
    c.drawImage(cache.sun,x-52,44+R(set*54+(frame?.overhead?27*(1-set):0)));
    c.globalAlpha=.27+.06*k;
    c.drawImage(clouds[0],-R(34+24*C(t*.08)-10*k),1);
    c.globalAlpha=.82;
    c.drawImage(clouds[1],-R(33+18*S(t*.13)+f.mid*6),R(3-f.low*3+7*k));
    c.globalAlpha=dusk;
    c.drawImage(cache.blue,0,0);
    if(night){
      c.globalAlpha=night;
      c.drawImage(cache.galaxy,R(-12+S(t*.072)*5+f.high*3),R(15*(1-night)));
      c.globalAlpha=rise(k,.47,.74);
      c.drawImage(cache.moon,x-69,R(51-53*rise(k,.29,.98)));
    }
    c.globalAlpha=clamp(.08+k*.67+f.high*.13);
    c.drawImage(stars,0,0);
    for(let j=0;j<11;j++)spark(c,w*((j*.618+.14)%1),12+(j*13)%52,1+R(.65+.48*C(t+j)+.4*f.high));
    if(night){
      for(let j=0;j<5;j++){
        const q=(j*.723+t*(.19+j*.027))%1;
        const x=(.83-.66*q)*w,y=3+(.64+.065*j)*80*q-j*6;
        c.globalAlpha=clamp(night*S(PI*q));
        stroke(c,x,y,x+26,y-7,'#96cbff9c');stroke(c,x,y,x+8,y-2,'#fff8cc');
        spark(c,x,y,1);
      }
    }
    c.globalAlpha=1;
    flight(c,w*(.61+S(t*.064)*.135+.075*k)+f.mid*6,42+3*C(t*.44)-10*k+2*f.high,t,k,cache.ship);
    for(let i=0;i<4;i++){
      const [block,windows,tint]=buildings[i],px=R(-20+pan*(i*.39+.15)),py=R(k*(4-i)*1.85);
      c.drawImage(block,px,py);
      c.globalAlpha=dusk;c.drawImage(tint,px,py);
      c.globalAlpha=rise(k,i*.15,.47+i*.15)*clamp(.57+i*.11+f.mid*.05);
      c.drawImage(windows,px,py);
      c.globalAlpha=1;
      if(i===1)c.drawImage(tower,R(-15+pan*.62),py);
    }
    lights(c,w,t,f,k);
    // Move the whole rooftop on its own grid, including the notes and
    // the cat's props. The stars and skyline keep their original framing.
    c.save();c.translate(0,-R(H*Math.max(0,(frame.inset||0)-.035)));
    c.drawImage(cache.deck,0,0);
    const a=F(w*.275)-41,y=F(H*.79);
    dot(c,a+5+2*f.low,y-10,'#a13242',1,2);
    c.globalAlpha=.18+k*.82;
    bloom(c,a+6,y-9,9,'#ffa46d50');
    c.globalAlpha=1;
    cat(c,w*.275,H*.79,f,k);
    if(f.symbol)thought(c,w,f);
    // Notes leave the radio along a rising arc as the syllables unfold.
    for(let j=0;j<3;j++){
      const q=(.09+j/3+t*.42)%1;
      const x=.275*w-40+15*q-7*S(PI*q)+3*C(5*q+t),y=.79*H-23-(43+18*k)*q;
      c.globalAlpha=clamp((.58*k+.29*f.mid+.23*f.high+.13*clamp(f.voice))*S(q*PI)*1.65);
      dot(c,x,y,j===1?'#78f4f3':'#ffdda6',1,6);
      dot(c,x,y,j===1?'#78f4f3':'#ffdda6',3,2);
      dot(c,x-2,y+5,j===1?'#78f4f3':'#ffdda6',3,2);
    }
    c.restore();
    ctx.save();ctx.imageSmoothingEnabled=false;
    ctx.drawImage(c.canvas,0,0,width,height);
    ctx.restore();
  }
  window.PixelportArt={warm,draw,prefetch,prepared:()=>!!cache,dispose(){cancel();cache=previous=pending=null;}};
})();


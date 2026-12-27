(function(root){
  'use strict';
  root.ImmersiveScenes.register(function({physics,clamp,mix,curve,fade,fract,seeded,hash,field,noise,pixels,colors,
      lineFill,down,across,radial,rect,roundBox,oval,path,shape,stroke,shine,plate,grain,glint,cast}){
    const {sin,cos,pow,abs,sqrt,hypot,min,max,round,floor,ceil,exp,atan2,PI}=Math,TWO=PI*2;

    function foliage(c,random,x,y,size,lit=0){
      const dark=['#141d11','#1a2815','#2b3515','#384215','#0e180e','#232c16'];
      const shine=['#607023','#99a034','#998425','#42541c','#5a6119','#34441d'];
      for(let j=0;j<8;j++){
        const angle=random()*TWO,length=size*(.38+.87*random()),width=length*(.12+.15*random());
        const u=sin(angle)*length,v=cos(angle)*length*.57+length*.21;
        const a=sin(angle)*width,b=cos(angle)*width;
        const index=floor(random()*dark.length),bright=random()<lit;
        shape(c,[x,y,x+u*.4-b,y+v*.4+a,x+u,y+v,x+u*.61+b,y+v*.63-a],bright?shine[index]:dark[index]);
        if(bright||random()>.86)stroke(c,[x-b*.42,y+a*.42,x+u*.4-b,y+v*.4+a,x+u,y+v],'#fbf6a354',.86);
      }
    }
    function tree(c,random,x,y,angle,l,bark,n){
      const p=x+cos(angle)*l*.45,m=y+sin(angle)*l*.45,
        u=p+cos(angle+random()*.45-.22)*l*.55,v=m+sin(angle+random()*.45-.22)*l*.55;
      c.lineJoin='round';c.lineCap='round';
      stroke(c,[x,y,p,m,u,v],'#0f120b',bark);
      if(bark>4)stroke(c,[x,y-bark*.43,p,m-bark*.43,u,v-bark*.43],'#65572cba',bark*.12);
      if(n>0){
        tree(c,random,u,v,angle-.31+random()*.75,l*.76,bark*.68,n-1);
        tree(c,random,p,m,angle-.51-random()*.48,l*.73,bark*.59,n-1);
        if(n<4)tree(c,random,u,v,angle+.41+random()*.57,l*.68,bark*.52,n-1);
      }else{
        for(let k=0;k<9;k++){
          const dx=(random()-.5)*2*l,dy=(random()-.5)*1.45*l;
          foliage(c,random,u+dx,v+dy,clamp(l*.74,7,18),clamp(.29-.21*dy/l));
        }
      }
    }
    function moss(c,seed,x,y,s,deep){
      const layer=['#0b1009','#1b2908','#3e470e','#53600f','#7e801d','#ac942f'];
      oval(c,x,y,s,s*.5,down(c,y-.52*s,s,'#55592a','#14200c','#0a0f09'));
      for(let j=0;j<max(15,s*1.7);j++){
        const dx=seed()*2-1,dy=-sqrt(1-dx*dx)*.52+seed()*.33;
        const X=x+dx*s,Y=y+dy*s,r=(.023+seed()*.061)*s;
        const light=clamp((-dy+seed()*.34-.22)*2);
        oval(c,X,Y,r,r*.72,layer[floor(light*4)]);
        if(deep){
          for(let k=0;k<9;k++){
            const dX=X+(seed()-.5)*r*1.42,dY=Y+(seed()-.89)*r*1.49;
            stroke(c,[dX,dY,dX+r*(seed()-.5)*.75,dY-r*(.22+seed()*.26)],layer[floor(light*5*seed())],.7+seed()*1.2);
            if(seed()>.89)oval(c,dX,dY-r*.32,.45+seed(),.53,'#ffefb3dd');
          }
        }
      }
    }


    function rainCourt(w,h){
      const horizon=536,seed=seeded(921),center=w*.556,gate=min(163,w*.153),cy=horizon-gate*.81;
      const X=w*.193,L=224;
      function lantern(c,x,y,s){
        c.save();c.translate(x,y);c.scale(s,s);
        stroke(c,[0,-320,0,-46],'#0f0d08',2);
        roundBox(c,-20,-61,40,18,7,'#2b1806','#87531a');
        roundBox(c,-19,43,38,13,7,'#311d0e','#8c531d');
        roundBox(c,-34,-52,68,99,24,across(c,-34,68,'#f17f18','#ffd782','#fff2a0','#ffbf4f','#a6530e'),'#7a4415',3);
        for(let i=1;i<6;i++)stroke(c,[i*11-33,-47,i*11-33,44],'#67330794',1.2);
        for(let j=-41;j<45;j+=5)stroke(c,[-31,j,31,j],'#82390045',.72);
        stroke(c,[0,54,0,76],'#9d421a',2.2);
        shine(c,0,0,122,'#ff8b127a',1.39);
        c.restore();
      }
      function tiles(c,x,y,width,depth,size){
        rect(c,x,y,width,depth,down(c,y,depth,'#1c1e21','#393b32','#0e1011'));
        const count=ceil(width/size);
        for(let i=count;i>=0;i--){
          const a=x+i*size;
          shape(c,[a,y,a+size*.78,y,a+size*1.3,y+depth,a+size*.33,y+depth],across(c,a,size,
            '#131a1d','#474c4d','#292e2d','#131d1e'),'#252724',.62);
          for(let k=0;k<6;k++){
            const b=y+k*depth*.17,d=a+k*size*.061;
            stroke(c,[d,b,d+size*.79,b-1],'#101516',1.7);
            stroke(c,[d,b+1,d+size*.39,b],'#f5fcea9e',.89);
          }
          oval(c,a+size*.78,y+depth,size*.47,size*.46,'#0e1211',0,'#555550',1.5);
          oval(c,a+size*.78,y+depth,size*.36,size*.36,'#232620',0,'#131918',2);
          oval(c,a+size*.7,y+depth-size*.39,size*.24,.9,'#bbc7cb');
        }
      }
      const walls=plate(w,horizon,c=>{
        rect(c,0,0,w,horizon,down(c,0,horizon,'#9daaae','#676b62','#4c462f','#161d0e'));
        for(let i=0;i<w*.184;i++){
          const x=seed()*w,l=seed()*13;
          rect(c,x,0,l,186,across(c,x,l,'#13181080','#3d492e44'));
          foliage(c,seed,x,seed()*132,21,.12);
        }
        rect(c,0,cy-gate,w,gate*2,down(c,cy-gate,gate*2,'#271f19','#40332b','#242628'));
        tiles(c,center-gate,cy-gate*.65,gate*2,gate*.18,gate*.108);
        for(let i=0;i<36;i++){
          const x=center-gate+2*gate*i/36;
          rect(c,x,cy-gate*.35,gate*.041,gate*.91,across(c,x,gate*.04,'#473d32','#201d1b'));
        }
        for(let i=0;i<5;i++){
          const y=cy+gate*(.57+i*.048);
          rect(c,center-gate,y,2*gate,gate*.047,down(c,y,gate*.047,'#877a6a','#302b24','#171814'));
        }
        tree(c,seed,center-gate*.57,horizon,-1.55,gate*.42,8,3);
        lantern(c,center-gate*.2,cy+gate*.4,.31);
        c.save();c.beginPath();c.rect(0,86,w,horizon);c.arc(center,cy,gate,0,TWO);c.clip('evenodd');
        rect(c,0,86,w,horizon,down(c,86,horizon-86,'#181915','#6b655c','#a79c88','#847465','#5c5141','#1a1a11'));
        rect(c,0,80,w,horizon,across(c,0,w,'#403023','#52473e65','#d3d1be44','#60574a73','#423624'));
        for(let i=0;i<590;i++){
          const x=seed()*w;
          rect(c,x,168,seed()*9,seed()*450,'#200e0808');
          const b=horizon-seed()*96;
          rect(c,x,b,2+seed()*9,horizon-b,'#27170b0e');
        }
        for(const [s,color,line] of [[17,'#d2bfa884',2],[11,'#382e20',14],[6,'#716553',8],[2,'#322819',4]])
          oval(c,center,cy,gate+s,gate+s,null,0,color,line);
        c.restore();
        tiles(c,0,114,w,61,24);
        rect(c,0,112,w,8,down(c,112,8,'#b3b7af','#39372d','#151512'));
        const a=w*.332;
        shape(c,[0,-26,a,149,a,horizon,0,horizon+71],across(c,0,a,'#181110','#30251b','#332318','#53473a'));
        for(let i=0;i<6;i++){
          const x=w*(.039+.064*i),y=86+i*14;
          rect(c,x,y,w*.056,horizon-y,down(c,y,horizon-y,'#140d09','#9c5722','#492b14','#0e0e0b'));
          for(let j=0;j<7;j++)rect(c,x+j*w*.008,y,w*.002,horizon-y,'#140b0a');
          rect(c,x,y+144,w*.053,8,'#181009');
        }
        for(let i=0;i<38;i++){
          const x=seed()*w*.33,y=372+seed()*145;
          stroke(c,[x,y,x+27,horizon],'#1c2111',1.7);
          foliage(c,seed,x,y,19,.22);
        }
        for(let i=3;i>=0;i--){
          const x=w*(.341-.096*i),s=9+i*5;
          rect(c,x-s,0,s*2,horizon,across(c,x-s,s*2,'#110908','#251912','#23160f','#5d4331'));
          rect(c,x-s*1.38,horizon-33,s*2.76,36,across(c,x-s*1.4,s*2.8,'#221c17','#423127','#8c7960'));
        }
        shape(c,[0,0,a,0,a,142,0,32],'#110d08');
        for(let i=0;i<5;i++)stroke(c,[0,i*8,a,83+i*15],'#66564688',3);
        tiles(c,0,-51,w,55,37);
        shape(c,[0,29,a,139,a,162,0,64],'#130e07');
        for(let i=0;i<28;i++)oval(c,i*a/28,49+i*3.62,a/53,11,'#191610',0,'#6254449a');
        lantern(c,X,L,.93);
        const right=w*.966;
        tree(c,seed,right,horizon,-1.63,198,45,5);
        tree(c,seed,right,320,-2.47,min(190,w*.14),38,4);
        for(let j=0;j<15;j++){
          const x=j<6?w*(.24+seed()*.15):w*(.72+seed()*.31);
          const v=seed()*44+33;
          moss(c,seed,x,horizon-10,v,false);
          for(let i=0;i<14;i++)foliage(c,seed,x+seed()*v-v*.5,horizon-seed()*v*1.23,13,.18);
        }
        shine(c,center,126,w*.42,'#afc4d132',1.08);
        grain(c,0,0,w,horizon,.13);
      });
      const koi=plate(170,55,c=>{
        shape(c,[138,22,169,5,161,27,169,49,136,31],'#dfac68ac');
        for(const [y,sign] of [[18,-1],[38,1]])shape(c,[35,y,66,y+sign*17,58,y],'#f3d3979c');
        c.beginPath();c.moveTo(6,27);c.bezierCurveTo(7,9,44,3,103,18);
        c.lineTo(147,26);c.bezierCurveTo(92,34,15,61,6,27);
        c.fillStyle=down(c,7,40,'#805131','#fbcd89','#ebddac','#7d5b3c');c.fill();c.clip();
        for(const [x,y,u,v] of [[16,30,8,7],[39,22,14,12],[74,32,16,12],[103,19,12,8]]){
          oval(c,x,y,u,v,'#ce480f',x*.7);
        }
        oval(c,14,16,2.5,2,'#190e09');
        oval(c,14,38,2.5,2,'#190e09');
      });
      const school=[[.77,.79,.71,-.19],[.88,.86,.82,-.18],[.37,.84,.54,.21],[.64,.7,.47,.28]]
        .map(([x,y,s,angle],i)=>({x,y,s,heading:PI+angle,atX:x,atY:y,
          dx:0,dy:0,surge:0,speed:18+2*i,phase:i*1.72,beat:i*1.45}));
      const rain=plate(4,76,c=>rect(c,1,0,1.6,76,down(c,0,76,'#ffffed00','#fffffa5a','#f9f6e0be')));
      const rings=plate(214,66,c=>{
        for(let j=0;j<4;j++){
          oval(c,107,33,101-j*9,29-j*3,null,0,j%2?'#0b1614ba':'#deeff5d8',j?1.14:2);
        }
      });
      // Every streak carries its own impact time and position. Rain on the
      // timber landing cannot generate a reflection ring under the deck.
      const samples=Array.from({length:ceil((w*.51+188)*1.78*1.6)},(_,i)=>{
        const d=hash(i+518),x=hash(i+48)*w;
        const stop=horizon+5+d*(h-horizon-6);
        const origin=x<w*.33?51+110*x/(w*.33):-47;
        const drop=physics.shower(x,origin,stop,d,hash(i*917+19),-15-6*d);
        drop.stroke=10+31*d;drop.index=i;
        drop.waterHit=x>w*.242||stop>horizon+115-x/(w*.242)*81;
        drop.sample={};return drop;
      });
      const surface={};
      let evades=0,lastWake=-1000,lastNote=0,ringCount=0,falling=0;
      const echoes=[];
      return {
        inspect:()=>({evades,ringCount,falling}),
        interact(r,kind,x,y,now){
          if(kind==='move'||y<.45||kind==='drag'&&now-lastWake<87)return;
          lastWake=now;
          for(const k of school){
            const dx=(k.atX??k.x)-x,dy=(k.atY??k.y)-max(y,.65);
            if(hypot(dx,dy)>.33)continue;
            const distance=max(5,hypot(dx*w,dy*h));
            k.dx=dx*w/distance;k.dy=dy*h/distance;
            k.surge=1;evades++;
          }
        },
        draw(c,r,f){
          const t=r.time;
          c.drawImage(walls,0,0);
          const tempo=r.bass*.4+r.crest*.17;
          // Release at most four reflected rings into the same pond. Their
          // centers use the actual glyph positions, including wrapped lyrics.
          if(f.reduced||f.musicOff||f.focus)echoes.length=0;
          if(lastNote!==r.cue.hits){
            const p=r.cue.p;
            echoes.push({x:w*r.cue.x,y:max(horizon+39,min(h-25,r.cue.y*h-25)),at:f.now,p});
            if(echoes.length>4)echoes.shift();
            lastNote=r.cue.hits;
          }
          const lit=clamp(r.light*(.58+tempo+.08*sin(3*t)+.23*r.cue.level),0,1.3);
          c.save();c.globalAlpha=clamp(lit);
          shine(c,X,L,142,'#ff9e1475');shine(c,X,L,48,'#ffefb784',1.34);c.restore();
          const pitch=r.quality===0?4:2,sea=h-horizon;
          // Mirror the whole courtyard beneath its actual waterline. Waves
          // become broader toward the camera and vanish at the far shore.
          c.save();c.translate(0,horizon);c.scale(1,-1);
          for(let j=0;j<sea;j+=pitch){
            const step=min(pitch,sea-j);
            const {dx,dy}=physics.surface(j,sea,t,.8+tempo*.94,surface);
            const sy=clamp(horizon-j-step+dy,0,horizon-step);
            c.drawImage(walls,0,sy,w,step,dx-abs(dx),-j-step,w+abs(dx)*2,step+.45);
          }
          c.restore();
          rect(c,0,horizon,w,h-horizon,down(c,horizon,h-horizon,'#10171565','#14231faa','#0a1411d9'));
          for(const k of school){
            const dt=f.reduced||f.paused&&!r.hand.down&&f.now-r.hand.touched>2200?0:r.dt;
            const size=k.s*min(1,w/1024);
            const left=63*size,right=w-left,top=horizon+60*size,bottom=h-57*size;
            const x=k.atX*w,y=k.atY*h;
            // Steering seeks the next bend of a loop, with a short escape
            // impulse and bank avoidance. A koi always moves nose first.
            const path=t*(.152+.137*k.s)+k.phase;
            let vx=w*(k.x-.147*sin(path))-x+k.dx*k.surge*442;
            let vy=k.y*h-y+45*cos(path)+k.dy*k.surge*279;
            vx+=max(0,left+77-x)*5-max(0,x+77-right)*5;
            vy+=max(0,top+46-y)*7-max(0,y+46-bottom)*7;
            for(const other of school){
              if(other===k)continue;
              const a=x-other.atX*w,b=y-other.atY*h,d=hypot(a,b);
              if(d<111*size){
                vx+=a*2;vy+=b*1.7;
              }
            }
            const swivel=atan2(vy,vx)-k.heading;
            const turn=dt*(1.06+1.64*k.surge);
            k.heading+=clamp(atan2(sin(swivel),cos(swivel)),-turn,turn);
            k.surge*=exp(-dt*1.75);
            const target=(16+13*k.s)*r.speed+102*k.surge;
            k.speed+= (target-k.speed)*(1-exp(-dt*5.7));
            const mag=dt*k.speed;
            k.atX=clamp(x+cos(k.heading)*mag,left,right)/w;
            k.atY=clamp(y+sin(k.heading)*mag*.75,top,bottom)/h;
            k.beat+=dt*(.8*r.speed+k.speed*.15);
            cast(c,k.atX*w,k.atY*h,k.heading-PI,()=>{
              c.globalAlpha=.47+.11*k.surge;
              for(let j=0;j<14;j++)c.drawImage(koi,j*12,0,13,55,(12*j-72)*size,
                -28*size+size*(.36+j*j*.071)*sin(k.beat-j*.31),13*size,55*size);
            });
          }
          shine(c,X,horizon+168,83,'#f696202a',1.63);
          for(let j=0;j<154;j++){
            const d=hash(53+j),x=X+(hash(195+j)-.5)*(43+73*d)+sin(3*t+j)*6;
            const y=horizon+d*(h-horizon);
            c.globalAlpha=clamp(lit*1.3)*clamp(.42+.43*sin(2.5*t+j*1.43));
            oval(c,x,y,4+hash(300+j)*19,.95+2.28*d,'#ffb337');
          }
          c.globalAlpha=1;
          const count=min(samples.length,round(r.detail*(w*.51+188)*1.78));
          ringCount=falling=0;
          for(let i=0;i<count;i++){
            const d=samples[i],hit=physics.rain(d,t,d.sample);
            if(hit.splash<0)continue;
            if(!d.waterHit||hit.splash>d.linger)continue;
            ringCount++;
            const age=hit.splash/d.linger;
            const size=(12+d.depth*48)*(1.13*age-.13*age*age);
            if(size>.16){
              c.globalAlpha=clamp((1-age)*(.21+.23*d.depth)*fade(age*13));
              const ratio=.11+d.depth*.189;
              c.drawImage(rings,hit.x-size,hit.y-size*ratio,size*2,size*2*ratio);
            }
            if(hit.splash<.17&&i%3===0){
              // Small splashes leave the same contact point ballistically.
              const dt=hit.splash;
              const height=max(0,dt*(105-618*dt));
              c.globalAlpha=.49*(1-dt/.17);
              for(const sign of [-1,1])
                oval(c,hit.x+sign*44*dt,hit.y-height,.49+1.22*d.depth,1.13,'#efefe9');
            }
          }
          while(echoes.length&&f.now-echoes[0].at>=1240)echoes.shift();
          for(const echo of echoes){
            const age=clamp((f.now-echo.at)/1240);
            const width=(24+103*sqrt(age))*(.74+.23*echo.p);
            c.globalAlpha=clamp((1-age)*r.light);
            c.drawImage(rings,echo.x-width,echo.y-width*.285,width*2,width*.57);
            shine(c,echo.x,echo.y,width,'#ffca76a2',.21);
          }
          if(!f.reduced&&r.gestures.length){
            // The back of a large ring ends at the landing, below the steps.
            c.save();c.beginPath();c.rect(0,horizon,w,h-horizon);c.clip();
            for(const g of r.gestures){
              const age=clamp((f.now-g.when)/2100),scale=206*age;
              c.globalAlpha=1-age;
              c.drawImage(rings,g.x*w-scale,max(g.y*h,horizon+34)-scale*.29,scale*2,scale*.58);
            }
            c.restore();
          }
          c.globalAlpha=1;
          const deck=w*.242;
          shape(c,[0,horizon-36,deck,horizon-9,deck,horizon+34,0,horizon+114],'#181813');
          shape(c,[0,horizon-36,deck,horizon-9,deck,horizon+4,0,horizon+59],down(c,horizon-27,93,'#70513a','#46392e','#a87847'));
          for(let j=0;j<14;j++){
            const x=deck*(1-j/14);
            stroke(c,[x,horizon-8-j*1.9,x,horizon+6+j*4],'#291b0abd',1.45);
          }
          for(let j=0;j<5;j++){
            const x=deck*(1-j/5),s=6+j*2.4,y=horizon+3+j*10;
            rect(c,x-s,y-121,2*s,113,across(c,x-s,2*s,'#140e06','#332211','#65492a'));
            oval(c,x,y-11,s*1.43,6,'#7a6a58');
          }
          stroke(c,[0,horizon-79,deck,horizon-118],'#26180b',17);
          stroke(c,[0,horizon-86,deck,horizon-125],'#b99562',2);
          for(let i=0;i<count;i++){
            const d=samples[i],head=d.sample;
            if(head.splash>=0)continue;
            falling++;
            const span=min(head.y-d.ceiling,d.stroke*head.dy/940);
            if(span<.35)continue;
            c.globalAlpha=(.14+.58*d.depth*d.depth)*fade(head.age*11);
            // Put the leading end of the streak at the computed drop head.
            // The underlying pool appears on the very next contact frame.
            c.drawImage(rain,head.x-.72,head.y-span,.89+d.depth*2.8,span);
          }
          c.globalAlpha=1;
          rect(c,0,0,w,h,radial(c,center,318,w*.73,'#15181800','#0c100826','#0204048c'));
        }
      };
    }


    function forestGlow(w,h){
      const seed=seeded(3939),far=seeded(9182);
      const creek=y=>w*(.742+.055*sin(y*.017)+.18*sin(y*.006+3.76));
      const depth=plate(w,h,c=>{
        rect(c,0,0,w,h,down(c,0,h,'#233224','#081510','#102128','#161f0e'));
        for(let i=0;i<44;i++){
          const x=far()*w,s=6+far()*56;
          stroke(c,[x,343,x-31+far()*80,-5],far()>.73?'#243320':'#0a130e',s);
        }
        for(let i=0;i<490;i++){
          const y=far()*473-110,x=far()*w,l=8+67*far();
          oval(c,x,y,l,l,far()>.72?'#70762c4c':'#030a0499');
          if(i%7===0)oval(c,x,y,l*.54,l*.48,'#a8d8ff30');
        }
        for(let i=0;i<140;i++){
          const x=far()*w,y=280+far()*369;
          const l=41+69*far();
          oval(c,x,y,l,l*.47,down(c,y-l*.47,l*.64,'#36471d','#050c08'));
        }
        for(let y=350;y<760;y+=7){
          const span=w*(.048+.26*pow((y-350)/410,.84));
          const x=creek(y),radius=span*(.73+.45*far());
          oval(c,x,y,radius,17,far()>.65?'#44576b':'#1d3036');
          for(let j=0;j<8;j++){
            const X=x+radius*(far()*2-1),r=far()*14;
            oval(c,X,y,r*1.45,r*.65,far()>.74?'#bdc9da':'#5d7f9e');
          }
        }
      },.19);
      const backdrop=plate(w,h,c=>{
        c.filter='blur(11px)';c.drawImage(depth,-28,-24,w+56,h+48);c.filter='none';
        for(let i=0;i<228;i++){
          const y=far()*220+356,span=.051+.21*(y-356)/220;
          const x=creek(y)+w*(far()-.5)*span*2;
          const rx=far()*16+2;
          c.globalAlpha=far()*.51;
          oval(c,x,y,rx,rx*.64,far()>.25?'#bae1ff':'#ffe0a7',0,'#f5f7ff',.86);
        }
        c.globalAlpha=1;
        for(let j=0;j<84;j++){
          const x=w*(.281+.48*far()),y=254*far()-63,s=6+21*far();
          oval(c,x,y,s,s,far()>.3?'#eef1da11':'#addaff25');
        }
        rect(c,0,0,w,h,across(c,0,w,'#020802ad','#040e064a','#0c120453','#0010049d'));
      });
      const bank=x=>432+309*clamp(x/w)+27*sin(x/w*5.5-.36)+7*sin(x*.049);
      const side=min(1.05,max(.74,w/1190));
      const fungi=[
        [.147,227,61,-.31,.15],[.181,305,136,.39,.19],[.258,158,36,.22,.18],
        [.319,220,78,.48,-.1],[.454,128,36,.36,-.14],[.394,88,43,.29,.12],[.851,91,38,.13,.16],[.936,136,34,.48,-.22]
      ].map(([u,length,r,slope,tilt],i)=>{
        const x=u*w,y=bank(x)-14,len=length*side;
        return {x,y,u:x+slope*len*.52,v:y-len,r:r*side,a:tilt,phase:i*.541};
      });
      function dew(c,x,y,r){
        const color=radial(c,x-r*.32,y-r*.32,r*1.56,'#9cbaccab','#1129156b','#101806a0','#ceebffda');
        oval(c,x,y,r,r,color,0,'#cce6ed75',.82);
        oval(c,x-r*.38,y-r*.49,.31*r,.19*r,'#f5fffeeb',-.62);
        oval(c,x+r*.3,y+r*.54,.18*r,.12*r,'#ffe9a3c2',-.57);
      }
      function leaf(c,x,y,size,angle){
        cast(c,x,y,angle,()=>{
          const l=size,h=size*.313;
          c.beginPath();c.moveTo(0,0);c.bezierCurveTo(.21*l,-h,.7*l,-h,l,0);
          c.bezierCurveTo(.58*l,h,.36*l,.72*h,0,0);
          c.fillStyle=down(c,-h,h*2,'#849790','#243d14','#182801','#091309','#070f04');
          c.fill();c.strokeStyle='#809261';c.lineWidth=.79;c.stroke();
          stroke(c,[0,0,l,0],'#7784429e',1.35);
          for(let i=0;i<7;i++){
            const X=l*(.12+.102*i);
            stroke(c,[X,0,X+l*.158,-sin(i*.36+.43)*h*.62],'#0d250cb9',1);
            dew(c,X+seed()*l*.15,-sin(i*.36+.62)*h*.68,seed()**2*5+1);
          }
        });
      }
      function mushroom(c,k){
        const {x,y,u,v,r,a}=k;
        c.beginPath();c.moveTo(x-r*.081,y+22);c.quadraticCurveTo(u-r*.22,mix(y,v,.61),u-r*.114,v);
        c.lineTo(u+r*.092,v);c.quadraticCurveTo(u-r*.014,mix(y,v,.64),x+r*.082,y+22);c.closePath();
        c.fillStyle=lineFill(c,x,y,u,v,'#473b11','#886933','#bf9458','#fde0a1','#fff4c2');c.fill();
        c.strokeStyle='#f4d18c75';c.lineWidth=1.18;c.stroke();
        cast(c,u,v,a,()=>{
          const d=clamp(.38+(.4-v/h)*.9,.21,.56);
          c.beginPath();
          c.moveTo(-r,0);c.bezierCurveTo(-r*.78,-r*.53,-r*.63,-r*.72,-r*.18,-r*.74);
          c.bezierCurveTo(r*.27,-r*.78,r*.72,-r*.66,r,0);
          c.fillStyle=lineFill(c,-r,-r,r,0,'#2d241d','#67503c','#9b784e','#785438');c.fill();
          c.strokeStyle='#dfceb3';c.lineWidth=1.1;c.stroke();
          for(let j=0;j<23;j++){
            const t=PI+PI*seed(),dx=cos(t)*r,dy=-.759*r*pow(abs(sin(t)),.8);
            dew(c,dx*.89,dy,seed()**2*.034*r+.83);
          }
          // The gills fan out along an elliptical lip, with paired occlusion
          // and transmission strokes. The near side of the stem hides them.
          c.save();c.scale(1,d);
          oval(c,0,0,r,r,radial(c,0,0,r,'#fff4b8','#ffca6e','#edaf5c','#b5814d','#402818'),0,'#e6dbc0',1.58);
          for(let j=0;j<122;j++){
            const angle=j*TWO/122,s=.19+seed()*.21,end=angle+sin(angle*2.8)*.08;
            const a=cos(angle)*r,b=sin(angle)*r;
            const dx=cos(end)*r*s,dy=sin(end)*r*s;
            stroke(c,[a,b,dx,dy],'#3e140c88',r*(.007+.013*seed()));
            stroke(c,[a+r*.012,b,dx,dy],'#ffdf9fd4',r*(.003+.012*seed()));
          }
          for(let j=0;j<64;j++){
            const t=j*TWO/64;
            oval(c,r*.957*cos(t),r*.957*sin(t),r*.022,r*.027,'#fff9e95c');
          }
          c.restore();
          shine(c,0,0,r*.83,'#fff1b7ac',.54);
          shine(c,0,0,r*.28,'#fff6c2ec',.58);
          const tip=-.086+a*.34;
          shape(c,[-r*.104,0,r*(tip-.115),r*d*1.065,r*(tip+.058),r*d*1.03,r*.088,0],
            down(c,0,r*d*1.03,'#fff8ce','#fed693','#f4c987'));
        });
      }
      const close=plate(w,h,c=>{
        const slope=down(c,380,h-380,'#283013','#040a03','#070a04');
        const outline=[-20,h];
        for(let x=-20;x<w+94;x+=27)outline.push(x,bank(x));
        outline.push(w+95,h);shape(c,outline,slope);
        for(let i=0;i<9;i++)leaf(c,w*seed()*.39,-22,63+seed()*110,.6+seed()*1.48);
        for(let i=0;i<13;i++)leaf(c,-11,28+seed()*448,75+seed()*92,-.98+seed()*2.04);
        leaf(c,w*.32,bank(w*.32),134,-.59);
        for(let j=0;j<w/9;j++){
          const x=seed()*w,y=bank(x)+seed()*79;
          moss(c,seed,x,y,17+seed()*57,false);
        }
        for(const k of fungi)mushroom(c,k);
        for(let x=-12;x<w+28;x+=27){
          const y=bank(x)+seed()*29;
          for(let k=0;k<7;k++){
            const l=seed()**2*77+7,X=x-.28*l;
            stroke(c,[x,y,X,y-l],'#575110',.75);
            if(seed()>.58)dew(c,X,y-l,seed()*4.3+1.09);
          }
          moss(c,seed,x,y+24,27+seed()*37,true);
          for(let k=0;k<8;k++)dew(c,x+seed()*34,y+seed()*32,seed()**4*6+.51);
        }
        for(let i=0;i<w/3;i++){
          const x=seed()*w,y=bank(x)+57+seed()*180;
          moss(c,seed,x,y,6+seed()*29,false);
        }
        rect(c,0,362,w,h-362,down(c,370,h-370,'#0b0c0200','#120b0204','#030807e3'));
        for(let j=0;j<207;j++){
          const x=seed()*w,y=bank(x)+97+seed()*153,s=seed()*25+3;
          oval(c,x,y,s,s,seed()<.1?'#b7dfff1f':'#223c0e2a');
        }
        grain(c,0,0,w,h,.063);
      });
      const bug=plate(72,72,c=>{
        shine(c,36,36,35,'#ff9a005a');
        shine(c,36,36,17,'#ffb903b8');
        oval(c,36,36,4,3.5,'#fffabe');
        oval(c,35,35,2,1,'#fff');
      });
      // The bank and the mushroom caps occlude the distant population. Only
      // a few near insects cast moving light on the dew and gills.
      const swarm=()=>Array.from({length:46},(_,i)=>({z:hash(i+66),u:hash(i+718),phase:hash(i+99)*TWO}));
      let flies=swarm(),speed=0,chasing=0;
      return {
        reset(){flies=swarm();speed=chasing=0;},
        inspect:()=>({flySpeed:speed,chasing}),
        draw(c,r,f){
          const t=r.time,n=min(flies.length,round(26*r.detail)),boost=r.hand.strength;
          const running=!f.paused||r.hand.down||f.now-r.hand.touched<2450;
          speed=0;chasing=0;
          for(let i=0;i<n;i++){
            const fly=flies[i],{z,u,phase}=fly;
            const chase=boost*(.36+.57*z);
            const guide=i%4===0?min(1,r.cue.level*1.4):0;
            const dx=mix(w*(u+.046*sin(t*.53+phase)+.026*cos(t*.93+i)),
              r.cue.x*w+(.63+z)*92*cos(t+phase),guide);
            const x=mix(dx,r.hand.x*w+84*cos(phase+t),chase);
            const dy=mix(107+z*467+sin(t*.74+phase)*56+cos(t*1.48+i)*9-r.voice*66,
              r.cue.y*h-77+31*sin(t+phase),guide);
            const y=mix(dy,h*r.hand.y+54*sin(phase-t),chase);
            const attracted=chase>.19||guide>.11;
            if(attracted)chasing++;
            const limit=z>.62?bank(fly.x??x)+22:h;
            if(f.reduced){fly.x=x;fly.y=min(y,limit);fly.vx=fly.vy=0;}
            else physics.fly(fly,x,min(y,limit-20),running?r.dt:0,limit,attracted);
            speed=max(speed,hypot(fly.vx,fly.vy));
            const flicker=pow(.5+.5*sin(t*(1.07+u*1.52)+phase),2);
            fly.light=clamp((.23+.77*flicker)*(.74+.37*r.voice+.33*boost)*r.light);
            fly.size=11+z*z*34+flicker*7;
          }
          const population=near=>{
            c.save();c.globalCompositeOperation='lighter';
            for(let i=0;i<n;i++){
              const {x,y,size,z,light}=flies[i];
              if(near!==(z>.62))continue;
              c.globalAlpha=light;
              c.drawImage(bug,x-size,y-size,2*size,2*size);
            }
            c.restore();
          };
          c.drawImage(backdrop,0,0);
          population(false);
          c.drawImage(close,0,0);
          c.save();c.globalCompositeOperation='lighter';
          for(const k of fungi){
            const sung=r.cue.level*exp(-pow((k.u/w-r.cue.x)*5.2,2));
            const pulse=.54+.20*sin(k.phase+t*1.2)+.17*r.voice+.25*r.crest+.42*sung;
            c.globalAlpha=clamp(r.light*pulse);
            shine(c,k.u,k.v,1.34*k.r,'#ff920054',.77);
            shine(c,k.x,k.y,k.r*.82,'#ffb92932',.38);
            if(sung>.018){
              c.globalAlpha=clamp(r.light*sung);
              shine(c,k.u,k.v,k.r*(1.1+r.cue.phase*.61),'#ffcf4e9a',.76);
            }
          }
          for(let i=0;i<n;i++){
            const b=flies[i];
            if(b.z<=.62)continue;
            const y=bank(b.x),distance=abs(y-b.y);
            if(distance>79)continue;
            c.globalAlpha=b.light/(1+(distance/23)**2);
            shine(c,b.x,y,52,'#c9ed5e7b',.61);
          }
          c.restore();
          population(true);
          rect(c,0,0,w,h,radial(c,w*.43,339,max(540,w*.71),'#00030200','#00030203','#00060496'));
        }
      };
    }

    return {rain_court:rainCourt,forest_glow:forestGlow};
  });
})(window);

(function(root){
  'use strict';
  root.ImmersiveScenes.register(function({physics,clamp,mix,curve,fade,fract,seeded,hash,field,noise,pixels,colors,
      lineFill,down,across,radial,rect,roundBox,oval,path,shape,stroke,shine,plate,grain,glint,cast}){
    const {sin,cos,pow,abs,sqrt,hypot,min,max,round,floor,ceil,exp,atan2,PI}=Math,TWO=PI*2;

    function paperHill(w,h){
      const seed=seeded(5212),s=min(1.12,max(.62,w/1260)),pad=ceil(w*.14),len=w+2*pad;
      const tower=w*.739,face=248,back=plate(len,h,c=>{
        rect(c,0,0,len,h,down(c,0,h,'#192f5d','#7493bf','#23345c'));
        shine(c,tower+pad,face,320,'#ffdaaa26');
        for(let j=0;j<3;j++){
          const base=101+j*104;
          const pts=[0,h];
          for(let x=0;x<len+24;x+=19){
            const y=base-58*sin(x/w*5+1.05*j)+133*field(x*.009,13+j);
            pts.push(x,y);
            if(seed()<.21)shape(c,[x-8,y+21,x,y-27-seed()*17,x+8,y+20],['#344e79','#2b456e','#23385d'][j]);
          }
          pts.push(len,h);shape(c,pts,['#405985','#2b456d','#1b2b51'][j]);
        }
        grain(c,0,0,len,h,.09);
      });
      const windows=[];
      function opening(c,x,y,r,on,layer){
        roundBox(c,x-r,y-r*1.42,r*2,r*2.8,[r,r,1,1],'#433830','#d69e62',.84);
        if(on){
          roundBox(c,x-r+.62,y-r*1.42+1,r*2-1.24,r*2.71,[r*.93,r*.93,1,1],
            down(c,y-r*1.42,r*2.8,'#e9a24a','#fff5b6','#f6af56'));
          shine(c,x,y,r*3.49,'#ffb9474f');
        }
        stroke(c,[x,y-r*1.39,x,y+r*1.33],'#67412d',.98);
        stroke(c,[x-r,y-r*.46,x+r,y-r*.46],'#624121',.75);
        if(layer!==0)windows.push({x,y,r,p:layer,on,phase:seed()*6.28});
      }
      function house(c,x,y,a,b,layer,front=false){
        const side=round(a*(.3+seed()*.31)),roof=a*(.37+seed()*.23),left=x-a*.5;
        const snow=front?'#9f8068':seed()<.54?'#d7b88a':'#a68b74';
        const shadow=front?'#25233b':'#54465a';
        const height=max(44,b);
        const pitch=front?'#0f1934':'#1a2d53';
        const eave=front?'#27385b':'#3b5278';
        // Keep glows on their own paper wall when a nearer house overlaps.
        for(let j=windows.length-1;j>=0;j--){
          const v=windows[j];
          if(layer===v.p&&v.x>left-4&&v.x<x+a*.5+side&&v.y>y-roof)windows.splice(j,1);
        }
        rect(c,x+a*.5-1,y,side+1,height,down(c,y,height,shadow,'#14203b'));
        shape(c,[left,y+height,left,y,x,y-roof,x+a*.5,y,x+a*.5,y+height],
          down(c,y-roof,height+roof,shadow,snow,front?'#181c36':'#504550'));
        shine(c,x,y+a*.37,a*.87,front?'#e6ab6a1c':'#ffb76037');
        const cols=a>97?3:a>55?2:1,r=clamp(a*.236/cols,3,16);
        for(let k=0;k<cols;k++){
          const u=left+a*(k+.5)/cols;
          opening(c,u,y+a*.226,r,seed()>.34,layer);
          if(height>a*.89)opening(c,u,y+a*.71,r,seed()>.36,layer);
        }
        if(side>25)opening(c,x+a*.5+side*.53,y+a*.226,r*.86,seed()>.54,layer);
        shape(c,[left-6,y+3,x,y-roof-3,x+side,y-roof-5,x+side+a*.52+7,y+3,x+a*.5+3,y+6,x,y-roof+6,left+3,y+7],
          lineFill(c,x,y-roof,x+side*.37,y,eave,pitch,'#0d162e'),'#0c122c',1.4);
        stroke(c,[left-5,y+3,x,y-roof-3,x+side,y-roof-5],'#ae9c8a',1.26);
        stroke(c,[x,y-roof+1,x+a*.5+6,y+2,x+side+a*.52+6,y+3],'#7589aa71',1.13);
        for(let j=0;j<11;j++){
          const f=j/11;
          stroke(c,[x+a*.5*f,y-roof*(1-f),x+side+a*.5*f,y-roof*(1-f)-3],'#0a152931',1.25);
        }
      }
      function pine(c,x,y,size){
        const pts=[x,y-size];
        for(const d of [1,-1]){
          for(let k=0;k<11;k++){
            const f=d>0?(k+1)/11:1-k/11;
            pts.push(x+d*(.061+seed()*.059)*size*sin(PI*f*.88),y-size*(1-f));
          }
        }
        shape(c,pts,'#0f1830','#21365a');
      }
      const distant=plate(len,h,c=>{
        c.translate(pad,0);
        for(let j=0;j<3;j++){
          const scale=s*(.61+j*.21);
          for(let x=-pad;x<w+pad+46;){
            const y=258+139*j-(x/w)*151+seed()*82+sin((x/w+.1)*7.9)*32;
            const a=scale*(58+56*seed());
            if(seed()<.4)pine(c,x,y+a*.8,a*1.55);
            house(c,x,y,a,h-y+2,0);
            x+=a*(1.09+seed()*.67);
          }
          rect(c,-pad,0,len,h,'#2743763a');
        }
        grain(c,-pad,0,len,h,.104,true);
      });
      const rise=min(663,w*.456),track=x=>339+(tower-x)/w*rise;
      // Leave enough bridge outside the lens to pull back in a short window.
      const bridgePad=ceil(w*.43),bridgeSpan=w+2*bridgePad;
      const viaduct=plate(bridgeSpan,ceil(h*1.6),c=>{
        c.translate(bridgePad,0);
        const a=106*s,x=tower-a*.5;
        const y=face-.44*a;
        for(let j=0;j<11;j++)pine(c,tower+(.04+seed()*.14)*w,405+seed()*113,s*(161+seed()*168));
        rect(c,x,y,a,580,down(c,y,320,'#96755f','#f5ba73','#544156'));
        rect(c,tower+a*.5,y,33*s,580,down(c,y,350,'#5d514a','#967458','#283655'));
        rect(c,x-5,y-7,a+37*s+10,13,'#8d7059');
        rect(c,x-5,y-7,a+10,5,'#e8bb7b');
        for(let k=0;k<3;k++)opening(c,tower+(k-1)*a*.26,y-a*.155,a*.061,true,0);
        shape(c,[x,y-8,tower,y-141*s,x+a,y-8],across(c,x,a,'#0b1533','#253859','#414e64'));
        shape(c,[x+a,y-8,tower,y-141*s,x+a+32*s,y-8],'#0d1631');
        stroke(c,[tower,y-157*s,tower,y-134*s],'#162039',1.45);
        oval(c,tower,y-153*s,2.1,2.1,'#f3bc61');
        for(let k=0;k<4;k++)opening(c,tower+(k-1.5)*a*.23,face+87*s,a*.061,true,.62);
        const r=34*s;
        shine(c,tower,face,86*s,'#ffba54a0');
        oval(c,tower,face,r,r,'#ffe6af',0,'#694a33',r*.136);
        for(let j=0;j<60;j++){
          const angle=j*TWO/60;
          stroke(c,[tower+cos(angle)*r*.96,face+sin(angle)*r*.96,tower+cos(angle)*r*(j%5?.877:.72),
            face+sin(angle)*r*(j%5?.877:.72)],'#683c23',j%5?.7:1.76);
        }
        for(let x=-67;x<tower-92;){
          const a=(69+seed()*92)*s,y=track(x)+seed()*44-206;
          if(x<w*.32)house(c,x,y,a,h-y+8,.62);
          x+=a*1.31;
        }
        c.save();c.translate(0,track(0));c.transform(1,-rise/w,0,1,0,0);
        rect(c,-bridgePad,0,bridgeSpan,h*1.72,down(c,0,221,'#af876c','#655260','#31304a'));
        for(let j=-8;j<35;j++){
          const x=(j-.385)*95*s;
          roundBox(c,x,31,69*s,1090,[34*s,34*s,0,0],down(c,34,270,'#291c1c','#856049','#242948'),'#efc9967a',2);
        }
        for(const [a,b,fill] of [[-42,3,'#171216'],[-23,2,'#513824'],[-11,8,'#3c241a'],[-3,5,'#ffc678'],[2,5,'#423129']])
          rect(c,-bridgePad,a,bridgeSpan,b,fill);
        c.restore();
        for(let i=-2;i<=7;i++){
          const x=w*(.04+i*.107),y=track(x);
          stroke(c,[x,y-42,x,y-5],'#1d1411',4);
          if(i%2===0){
            const Y=y-112*s;
            stroke(c,[x,Y,x,y-5],'#211814',5*s);
            shape(c,[x-14*s,Y-23*s,x,Y-33*s,x+14*s,Y-23*s,x+8*s,Y,x-8*s,Y],'#fffada','#372016',3);
            shine(c,x,Y-13*s,68*s,'#ffb2429d');
          }
        }
        grain(c,-bridgePad,0,bridgeSpan,h*1.56,.084,true);
      });
      const transport=plate(241,130,c=>{
        roundBox(c,17,63,208,40,6,'#27170e');
        roundBox(c,6,15,222,79,9,down(c,15,79,'#481006','#962e16','#5d1709','#41150a'),'#341710',3);
        for(let i=0;i<7;i++){
          const x=15+30*i;
          roundBox(c,x,23,24,38,3,down(c,26,37,'#955321','#ffe69b','#ffbd44'),'#321909',3);
          rect(c,x+1,34,22,1,'#562a13');
          stroke(c,[x+12,24,x+12,59],'#45301a',1.1);
          rect(c,x+9,43,7,16,'#9262275b');
        }
        for(const y of [63,83,90])rect(c,8,y,218,y===63?3:1.4,'#dbac5d');
        roundBox(c,2,8,229,13,4,down(c,8,13,'#d99450','#57301d','#210f0b'));
        roundBox(c,208,22,19,63,4,'#56210d','#e3a25f');
        rect(c,210,24,13,29,'#fbd777');
        oval(c,223,70,5,6,'#45271a');
        grain(c,0,0,241,130,.097);
      });
      const near=plate(len,h,c=>{
        c.translate(pad,0);
        for(let x=w*.856;x<w+pad;){
          const a=109*s;
          house(c,x,track(x)-23-41*seed(),a,h,1,true);
          x+=a*1.11;
        }
        for(let i=0;i<23;i++){
          const x=w*(.71+seed()*.41);
          pine(c,x,663+seed()*224,(164+seed()*240)*s);
        }
        for(let j=0;j<3;j++){
          for(let x=-pad;x<w+pad;){
            const a=(113+79*seed())*s;
            const y=x<w*.236||x>w*.806?455+seed()*104+j*160:715+137*seed()+j*119;
            if(y<h+75)house(c,x,y,a,h-y+24,1,true);
            x+=a*1.139;
          }
        }
        grain(c,-pad,0,len,h,.112,true);
      });
      const wheel=plate(44,44,c=>{
        oval(c,22,22,17.1,17.1,radial(c,20,19,18,'#704429','#281c1a','#120d0c'),0,'#a27449',1.8);
        for(let j=0;j<7;j++){
          const a=j*TWO/7;
          stroke(c,[22+cos(a)*4,22+sin(a)*4,22+cos(a)*14,22+sin(a)*14],'#936a49',2.3);
        }
        oval(c,22,22,13.7,13.7,null,0,'#835739',1.3);
        oval(c,22,22,5,5,'#bd8d50',0,'#392116',1.3);
        oval(c,22,22,1.8,1.8,'#4b2915');
      });
      const panLimit=pad-9;
      let dx=0,lit=0,ride,zoom;
      function lights(c,r,p,t){
        for(let i=0;i<windows.length;i++){
          const k=windows[i];
          if(k.p!==p)continue;
          const live=r.fixed.has(i),wave=.5+.5*sin(k.phase+t*.52-k.x*.008);
          const distance=abs((p===.62?mix(w*.5,k.x,zoom):k.x)+dx*p-r.cue.x*w);
          const sung=distance<182?r.cue.level*fade(1-distance/182):0;
          if(!k.on&&!live&&wave<.937&&sung<.025)continue;
          c.save();
          c.globalAlpha=live?1:clamp(r.light*(k.on?.17+.19*wave:fade((wave-.94)/.06)*.8)+.22*r.crest+.87*sung);
          if(!k.on)opening(c,k.x,k.y,k.r,true,0);
          shine(c,k.x,k.y,k.r*(live?4.6:3.47),'#ffc455b7');
          c.restore();
        }
      }
      return {
        reset(){dx=lit=0;ride=zoom=undefined;},
        inspect:()=>({pan:dx,lit,ride,zoom}),
        interact(r,kind,x,y){
          if(kind==='drag'){r.view=clamp(r.view+r.dx*w/panLimit,-1,1);return;}
          if(kind!=='down')return;
          let d=48,best=-1;
          for(let i=0;i<windows.length;i++){
            const k=windows[i],a=k.p===.62?zoom:1;
            const distance=hypot(x*w-mix(w*.5,k.x,a)-dx*k.p,y*h-k.y*a);
            if(distance<d){d=distance;best=i;}
          }
          if(best>=0){r.fixed.add(best);lit=r.fixed.size;}
        },
        draw(c,r,f){
          const t=r.time;
          // Keep both pan and damping in fractions of the side margin.
          // Resizing from a wide view must never reveal the ends of a layer.
          const pan=r.hillPan??0;
          r.hillPan=pan+(r.view-pan)*(f.reduced?1:1-exp(-r.dt*11));
          dx=r.hillPan*panLimit;
          c.drawImage(back,dx*.12-pad,0);
          c.drawImage(distant,dx*.29-pad,0);
          const lowerRail=track(.285*w)+34*s;
          const safe=f.focus||!f.caption?.y?h:f.caption.y*h/f.height;
          const fit=clamp((safe-14)/lowerRail,.664,1);
          zoom=mix(zoom??fit,fit,f.reduced?1:1-exp(-r.dt*8));
          c.save();c.translate(w*.5+dx*.62,0);c.scale(zoom,zoom);c.translate(-w*.5,0);
          c.drawImage(viaduct,-bridgePad,0);
          lights(c,r,.62,t);
          cast(c,tower,face,0,()=>{
            for(const [angle,l] of [[t*.011-.81*PI,23],[t*.00091-.36*PI,14],[t*.1047-1.2,29]]){
              stroke(c,[0,0,l*s*cos(angle),l*s*sin(angle)],l===29?'#933321':'#4c2b13',l===29?.84:1.98);
            }
          });
          const scale=s*.89;
          ride=physics.rail(w,rise,tower,t,scale);
          const {x,y,angle,spin,direction,speed}=ride;
          cast(c,x,y,angle,()=>{
            c.scale(scale,scale);
            // The wheel rim touches local y=0. Axle displacement and spin use
            // arc length along the same rail that the viaduct paints.
            oval(c,-7,.3,106,4.8,'#1b0d09ad');
            const moving=clamp(abs(speed)/19);
            const forward=direction>0?1:0;
            shine(c,0,-61,145,'#ff902144');
            c.drawImage(transport,-118,-119);
            for(const axle of [-66,63]){
              cast(c,axle,-18,spin,()=>c.drawImage(wheel,-22,-22));
              stroke(c,[axle-12,-30,axle-6,-18,axle+6,-18,axle+11,-30],'#342217',3.4);
              oval(c,axle,-18,3.2,3.2,'#b3814d',0,'#432417',1);
              stroke(c,[axle-5,-34,axle+4,-34],'#d7a45e',1.1);
              stroke(c,[axle-7,-2,axle+7,-2],'#1a0f0faa',2);
            }
            const lampX=forward?105:-108;
            const glow=86+moving*27;
            oval(c,lampX,-49,5,5,'#fff2bc');
            shine(c,lampX,-49,glow,'#ffe588a6',.7);
            const target=lampX+direction*177;
            shape(c,[lampX,-48,target,-72,target,-4,lampX,-47],lineFill(c,lampX,-48,target,-48,'#fff0a93e','#edac4000'));
            oval(c,-lampX,-44,3,3,'#ff682d');
            shine(c,-lampX,-44,16,'#ff48009c');
            if(r.cue.level>.016){
              c.globalAlpha=clamp(r.light*r.cue.level);
              shine(c,(r.cue.travel-.5)*161,-65,58,'#ffb44be5',.55);
            }
          });
          c.restore();
          c.save();c.translate(dx,0);
          c.drawImage(near,-pad,0);
          lights(c,r,1,t);
          c.restore();
          rect(c,0,0,w,h,radial(c,w*.58,357,w*.76,'#14142000','#14132c0c','#0a0c24a2'));
        }
      };
    }


    function nightRadio(w,h){
      const rand=seeded(357),shade=seeded(7009),scale=min(.963,w/1220);
      // Keep the shaft and window at room depth. Only the instrument and
      // tabletop need to rise to clear a long lyric or slide away from tools.
      let X=0,Y=0,size=scale,knobX=0,knobY=0,raise=0,initiated=false;
      const frame=w*.221;
      const lampX=w*.182,lampY=clamp(513-394*scale,104,233);
      const windowLights=Array.from({length:121},(_,i)=>({
        x:frame+rand()*(w-frame),y:rand()*95+91+(622-394*scale)*.275,
        hue:['#fcad61','#fcdaa4','#eeae6e','#b6cbeb','#a96744'][floor(rand()*5)],
        s:rand()*9+4,alpha:rand()*.56+.27,phase:rand()*6.28
      }));
      const windowPane=plate(w,h,c=>{
        rect(c,0,0,w,h,down(c,0,425,'#0b1326','#1c3252','#0a1220'));
        for(let i=0;i<85;i++){
          const x=rand()*w;
          rect(c,x,125+rand()*134+Y*.39,13+rand()*61,267,rand()>.38?'#131d2c':'#091017');
        }
        grain(c,0,0,w,h,.184);
      });
      function brass(c,x,y,s,rotation=0,mark=true){
        c.save();c.translate(x,y);c.rotate(rotation);c.scale(s,s);
        const rim=c.createConicGradient(.23,0,0);
        colors(rim,['#4c230b','#d08a44','#fde6ae','#5e2c0c','#5b2a0e','#c37629',
          '#fee0a8','#875426','#f8bc6d','#63340e','#4d1b0b','#4c230b']);
        oval(c,-6,7,75,75,'#0b0502');
        oval(c,-5,3,76,76,rim,0,'#572b15',3);
        oval(c,0,0,74,74,rim,0,'#120400',2);
        oval(c,0,0,71,71,rim,0,'#fff0b679',1);
        oval(c,0,0,68,68,rim,0,'#47220e',1.42);
        for(let i=2;i<68;i+=1.56)oval(c,0,0,i,i,null,0,'#10080355',.57);
        for(let i=0;i<84;i++){
          const v=hash(i*9+40)*TWO;
          stroke(c,[0,0,66*cos(v),66*sin(v)],i%2?'#ffe3a81e':'#12040020',.52);
        }
        oval(c,0,0,66,66,'#3b160477');
        if(mark)stroke(c,[0,-66,0,-49],'#371502',4.41);
        if(mark)stroke(c,[.83,-66,.83,-49],'#ffe5a2',1.95);
        c.restore();
      }
      const copper=(c,x,n)=>across(c,x,n,'#251307','#be7a30','#ffe3aa','#814416','#4d250b','#ffd087','#331809');
      function wood(c,x,y,width,height){
        const bands=ceil(height*1.31);
        c.save();c.beginPath();c.rect(x,y,width,height);c.clip();
        for(let j=0;j<bands;j++){
          const Y=y+j*height/bands;
          const angle=shade(),s=height*.013;
          c.beginPath();
          for(let k=0;k<=33;k++){
            const u=k/33,dx=x+u*width;
            const dy=Y+sin(u*9+j*.023)*s+sin(u*21-j*.008)*s*.22+shade()*.84;
            if(k===0)c.moveTo(dx,dy);else c.lineTo(dx,dy);
          }
          c.strokeStyle=angle>.37?'rgba(47,14,0,'+angle*.24+')':'rgba(255,144,44,'+angle*.43+')';
          c.lineWidth=.5+shade()*1.7;c.stroke();
        }
        for(let j=0;j<height*9;j++){
          rect(c,x+width*shade(),y+shade()*height,1+shade()*19,.5+shade(),shade()>.47?'#efa96829':'#10030046');
        }
        grain(c,x,y,width,height,.135);c.restore();
      }
      const stem=max(31,lampX-173*scale);
      const lamp=plate(w,h,c=>{
        rect(c,0,0,frame,h,across(c,0,frame,'#110804','#462718','#1f1006','#180f09'));
        for(let i=0;i<5;i++){
          const x=frame+i*(w-frame)/4,a=max(13,w*.019);
          rect(c,x-a*.5,0,a,538,across(c,x-a*.5,a,'#271815','#0f0a0a','#0a0805'));
        }
        for(const y of [86,412])rect(c,frame,y,w-frame,19,down(c,y,19,'#100b0d','#1e130e','#0d0b0d'));
        rect(c,0,438,w,121,down(c,438,113,'#251812','#46281c','#150d0a','#281408'));
        rect(c,stem-12,0,24,501,copper(c,stem-12,24));
        for(const y of [40,100,275,292]){
          roundBox(c,stem-21,y,42,8,3,copper(c,stem-21,42),'#140800');
        }
        const pivot=lampY-165*scale;
        stroke(c,[stem,86,lampX-27,pivot-17,lampX,pivot+13],'#35200e',23);
        stroke(c,[stem,79,lampX-27,pivot-24,lampX,pivot+7],'#815a2d',4);
        cast(c,lampX,lampY,-.217,()=>{
          c.scale(scale,scale);
          c.beginPath();c.moveTo(-169,0);c.bezierCurveTo(-133,-201,118,-254,169,0);
          c.closePath();c.fillStyle=across(c,-171,342,'#392007','#100704','#3d220e','#100605','#0d0907');
          c.fill();c.strokeStyle='#91511d';c.lineWidth=3;c.stroke();
          oval(c,0,0,171,34,'#c2742e',0,'#efa658',4.22);
          oval(c,0,0,160,26,radial(c,0,0,160,'#fff9c1','#ffbd59','#a75b22'));
          oval(c,0,2,57,20,'#fff6c6');shine(c,0,5,172,'#ff99278c',.47);
        });
        const a=scale*152;
        shape(c,[lampX-a,lampY+37,lampX+a,lampY-31,lampX+489,636,lampX-317,636],
          down(c,lampY,531,'#ff932552','#ffa25100'));
        shine(c,lampX,lampY,236,'#ffb94748',.96);
      });
      const desk=plate(w,h+181,c=>{
        rect(c,0,515,w,506,down(c,515,506,'#140a04','#69341d','#3a1c0e','#160d09'));
        wood(c,0,517,w,504);
        shine(c,lampX,592,421,'#f0772a66',.316);
        shine(c,w*.79,606,341,'#8ebfe748',.19);
        shine(c,w*.41,669,372,'#ff95423e',.343);
        rect(c,stem-12,470,24,113,copper(c,stem-12,24));
        for(const y of [477,492,548,558,577]){
          roundBox(c,stem-21,y,42,8,3,copper(c,stem-21,42),'#140800');
        }
        oval(c,stem,605,91,19,'#120802');
        oval(c,stem,593,90,21,copper(c,stem-90,180));
        oval(c,stem,583,85,18,'#231207');
      });
      const instrument=plate(1032,448,c=>{
        c.save();c.translate(51,27);
        roundBox(c,-36,-5,930,395,57,across(c,-36,930,'#201006','#814012','#432011','#1c0a02'),'#140703',3);
        roundBox(c,0,0,930,390,52,across(c,0,930,'#5e2710','#b75a23','#582409','#441907','#2d1106'),'#371100',4);
        c.save();c.clip();
        wood(c,-3,-3,941,415);
        rect(c,0,0,934,391,down(c,0,392,'#ffc37b58','#ff922200','#1b060118','#0903008d'));
        c.restore();
        roundBox(c,5,4,920,383,49,null,down(c,0,390,'#ffbe76','#5a230e','#270e03','#653219'),3);
        roundBox(c,22,25,886,343,37,null,'#2d0f02',5);
        roundBox(c,25,27,881,338,36,null,'#c57843',1.73);
        roundBox(c,40,39,275,313,22,across(c,40,275,'#733514','#ae6233','#6f3315'),'#1a0702',6);
        c.save();c.clip();
        wood(c,40,39,275,313);
        for(let j=0;j<20;j++)for(let i=0;i<18;i++){
          const x=48+i*15+(j%2)*7.5,y=47+j*15.51;
          oval(c,x,y,5.34,5.34,'#df8d49');
          oval(c,x,y-1,5.05,5.16,'#260a00');
          oval(c,x+.61,y,4.13,4,'#080301');
        }
        c.restore();
        roundBox(c,40,39,275,313,22,null,'#713616',4);
        roundBox(c,335,41,552,142,23,'#110602','#ab6634',2);
        roundBox(c,339,45,543,134,20,null,'#633618',3);
        roundBox(c,350,54,520,117,14,down(c,54,117,'#241205','#4a2810','#241604'),'#502710',3);
        c.save();c.clip();
        shine(c,564,135,225,'#ff800034',.29);
        rect(c,360,93,502,1.67,'#ffc164');rect(c,360,138,502,1.66,'#ffb349');
        for(let j=0;j<=120;j++){
          const x=371+j*4;
          for(const y of [93,138]){
            const l=j%10===0?20:j%5===0?15:7+2*sin(j*.6);
            rect(c,x,y-l,j%10===0?1.47:.86,l,'#fdb758');
          }
          if(j%20===0){
            c.font='10px ui-monospace, monospace';c.fillStyle='#e6b771';c.textAlign='center';
            c.fillText(String(round(88+j/6)),x,69);c.fillText(String(540+j*9),x,155);
          }
        }
        shape(c,[335,114,802,48,912,48,912,68,339,128],'#ffcb7231');c.restore();
        for(let i=0;i<2;i++){
          const x=457+i*139;
          oval(c,x-8,294,48,47,'#100401');
          brass(c,x,285,.571,.75*i-.44);
        }
        oval(c,792,288,88,84,'#1d0902',0,'#9a5d2e',2);
        c.restore();
      });
      const notebook=plate(642,249,c=>{
        // A bookcloth notebook, brass clasp and fountain pen in the foreground.
        cast(c,223,174,-.104,()=>{
          roundBox(c,-221,-31,610,77,17,'#180e07');
          roundBox(c,-221,-23,598,54,11,down(c,-31,77,'#947961','#655241','#34291f'));
          roundBox(c,-217,-120,601,116,13,'#302119','#0c0704',5);
          roundBox(c,85,-66,276,18,8,'#08090a','#5e3927',2);
          rect(c,94,-73,11,30,copper(c,94,11));
          shape(c,[85,-66,38,-58,85,-48],'#db9e55');
        });
      });
      const knob=plate(178,178,c=>brass(c,89,89,1,0,false));
      const scoring=plate(178,178,c=>{
        for(let i=0;i<74;i++){
          const a=i*TWO/74;
          stroke(c,[68*cos(a)+89,68*sin(a)+89,72*cos(a)+89,72*sin(a)+89],'#240f047f',1.01);
        }
        stroke(c,[89,23,89,40],'#371502',4.41);
        stroke(c,[89.83,23,89.83,40],'#ffe5a2',1.95);
      });
      let dial=physics.makeDial(),tuning=dial.x;
      return {
        reset(){
          X=Y=raise=knobX=knobY=0;size=scale;initiated=false;
          dial=physics.makeDial();tuning=dial.x;
        },
        inspect:()=>({tuning,dial:[knobX/w,knobY/h],radius:73*size/h,angle:(tuning-.5)*physics.dialRange,
          velocity:dial.v,held:dial.held,needle:371+480*tuning}),
        interact(r,kind,x,y,when){
          const dx=x*w-knobX,dy=y*h-knobY;
          const distance=hypot(dx,dy);
          if(kind==='down'){
            dial.held=false;
            if(distance<103*size){
              physics.twist(dial,atan2(dy,dx),when*.001,true);
              dial.blind=distance<13*size;
            }else if(y*h>Y+38*size&&y*h<Y+181*size&&x*w>X+335*size&&x*w<X+887*size){
              dial.target=clamp(((x*w-X)/size-371)/480);dial.v=0;
            }
          }
          if(kind!=='drag'||!dial.held)return;
          // Preserve angular continuity across ±π and ignore the dead center.
          if(distance<13*size){dial.blind=true;dial.v=0;return;}
          physics.twist(dial,atan2(dy,dx),when*.001,dial.blind);
          dial.blind=false;
        },
        letGo(when,cancel){physics.release(dial,when*.001,cancel);},
        draw(c,r,f){
          const t=r.time;
          // Rebuilding the cabinet changes its projection, not its station.
          if(!initiated){
            if(r.radioDial){
              dial=r.radioDial;
              dial.blind=dial.held;
            }else r.radioDial=dial;
          }
          tuning=physics.tune(dial,r.dt,f.reduced);
          const row=f.caption&&f.caption.y*h/f.height;
          const landing=f.focus||!row?622:clamp(row-11,448,622);
          const view=f.bounds;
          const span=view?.span?w*view.span/f.width:w;
          const center=(view?.left||0)*w/f.width+span*.498;
          const desired=min(scale,(landing-128)/394,max(span,w*.50)/1070);
          const ease=!initiated||f.reduced?1:1-exp(-r.dt*11);
          initiated=true;
          raise+=(622-landing-raise)*ease;
          size+=(desired-size)*ease;
          X+=(center-469*size-X)*ease;
          Y=622-raise-394*size;
          knobX=X+802*size;knobY=Y+281*size;
          c.drawImage(windowPane,0,0);
          for(const point of windowLights){
            const z=.65+1.71*abs(tuning-point.alpha);
            const radius=point.s*z;
            c.globalAlpha=clamp((.5+.23*sin(point.phase+t*.64)+.17*r.air)*point.alpha*(2.4-z)*r.light);
            oval(c,point.x,point.y,radius,radius,point.hue,0,'#ffe8b997',.81);
          }
          c.globalAlpha=1;
          c.drawImage(lamp,0,0);
          c.drawImage(desk,0,-raise);
          oval(c,X+444*size,616-raise,541*size,36*size,'#070402ca');
          c.drawImage(instrument,X-51*size,Y-27*size,1032*size,448*size);
          // The lamp reflection and contact shadow stay in room space.
          // Only the engraving rotates. A rigid shaft couples the scale to it.
          const angle=(tuning-.5)*physics.dialRange;
          c.drawImage(knob,knobX-89*size,knobY-89*size,178*size,178*size);
          cast(c,knobX,knobY,angle,()=>c.drawImage(scoring,-89*size,-89*size,178*size,178*size));
          c.save();c.translate(X,Y);c.scale(size,size);
          const x=371+tuning*480;
          c.globalCompositeOperation='lighter';c.globalAlpha=clamp(r.light*(.51+.19*r.voice+.23*r.energy));
          shine(c,x,109,190,'#ff74004f',.41);
          shine(c,523,118,174,'#d163004e',.3);
          shine(c,571,139,220,'#ffae3587',.036);
          // A second pool of light creeps along the engraved scale. The knob
          // stays entirely under the user's control and never retunes audio.
          if(r.cue.level>.01){
            const marker=371+480*r.cue.travel;
            c.globalAlpha=clamp(r.light*r.cue.level);
            shine(c,marker,96,112,'#ffa537a8',.55);
            for(let i=-2;i<3;i++){
              const tick=clamp(round((marker-371)/8)+i,0,60);
              rect(c,371+tick*8,86,1.4,(17-abs(i)*4)*(.7+r.cue.bow*.56),'#ffe4a1a2');
            }
          }
          c.globalCompositeOperation='source-over';c.globalAlpha=1;
          rect(c,x-1.72,57,3.48,111,'#f83307');
          rect(c,x-1.5,57,1.11,111,'#ffb15b');
          shine(c,x,122,9,'#ff2a19b9',5.63);c.restore();
          c.drawImage(notebook,w*.116-223*scale,791-174*scale-raise*.43,642*scale,249*scale);
          shine(c,lampX,lampY,152*scale,'#ffbd5c46',.84);
          rect(c,0,0,w,h,radial(c,w*.41,368,max(w*.74,517),'#10060400','#11060614','#05050a94'));
        }
      };
    }

    return {paper_hill:paperHill,night_radio:nightRadio};
  });
})(window);

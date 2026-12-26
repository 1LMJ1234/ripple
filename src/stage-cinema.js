/* Both cameras use explicit vanishing points. The proscenium stays in
   front of the reflected line and behind the live caption. */
(()=>{
  'use strict';
  // Keep rock and foliage in world space through seeks and zooms. The four
  // ridgelines are shared by the stage, thumbnail and second display.
  const ridges=Array.from({length:4},(_,band)=>{
    const N=480;
    const seed=i=>{const n=Math.sin(i*35.1+band*213.6+11)*8403.32;return n-Math.floor(n)};
    const slope=(u,n)=>{
      const x=u*n+band*23,i=Math.floor(x),v=x-i;
      return (seed(i)-.5)*(1-v)+(seed(i+1)-.5)*v;
    };
    const g=new Float32Array(N+1);
    for(let i=0;i<=N;i++){
      const u=i/N;
      g[i]=.086*slope(u,11)+.04*slope(u,26)+.022*slope(u,49)+
        .012*slope(u,121)+.005*slope(u,243)+.002*slope(u,480);
    }
    return g;
  });
  FeatureStage.register('longtake',[.616,.328],f=>{
    const {c,w,h,x,q,m,cam,p,again,camera,light,particles,rest,progress,old,words,noise,rect,grad,glow,line,poly,dot}=f;
    const pan=camera*Math.sin(cam*.139-.4),advance=camera*(.44*p+.20*again+.12*Math.sin(cam*.292-.26));
    const X=x+w*(pan*.035-.025*again*camera),Y=h*(.571-.031*advance);
    const sx=x+w*(.226+.013*pan),sy=Y-h*(.318-.015*advance);
    const sun=Math.min(h,w)*.035;
    // Sky down to the waterline. No letterbox or duplicate viewport padding.
    rect(grad(0,0,0,Y,'#152640','#465472','#b87576','#ffa877','#ffd3a1'));
    glow(sx,sy,h*.40,'#ff994c',.66*light,1.19);
    glow(sx,sy,h*.16,'#ffcf81',.84*light);
    dot(sx,sy,sun,'#ffead1');
    for(let i=0;i<(q?24:10);i++){
      const u=noise(i),a=w*(.05+u*.91+.025*Math.sin(m*.022+i)),b=h*(.11+.27*noise(9*i));
      const len=w*(.013+.14*noise(i+27));
      const cloud=grad(a-len,b,a+len,b,'#ffd09a00','#ffe1b54d','#ffd09a00');
      poly(cloud,a-len,b,a-len*.25,b-h*.003,a,b-h*.002,a+len,b-h*.005,a+len*.12,b+h*.003);
    }
    const haze=['#ac6579','#754f6a','#433952','#20273c'];
    for(const [j,ridge] of ridges.entries()){
      const count=ridge.length-1,shift=w*(.008+j*.012)*pan;
      c.beginPath();c.moveTo(-w*.16,Y);
      for(let i=0;i<=count;i+=q?1:3){
        const u=i/count,crag=Math.abs(u-.645);
        const y=Y-h*(.164-.046*j+.16*crag+ridge[i]+.024*Math.cos(14*u+j*2.7));
        c.lineTo(w*(u*1.32-.16)+shift,y);
      }
      c.lineTo(1.16*w,Y);c.closePath();
      c.fillStyle=grad(0,Y-h*.21,0,Y,haze[j],j<3?'#cf7a78':haze[j]);c.fill();
      if(j<3)glow(sx,Y-h*(.119-j*.041),w*.269,'#ffc680',(.51-j*.078)*light,.23);
    }
    glow(sx,Y,w*.225,'#ff9f52',.59*light,.067);
    // The base plane extends underneath the transport. Each seam is 1/Z
    // from the horizon so distant rows slow down as they recede.
    const F=h-Y;
    rect(grad(0,Y,0,h,'#10162b','#392939','#141e31','#111728'),0,Y-1,w,F+1);
    const glint=(u)=>sx+(sx-X)*.076*u;
    for(let i=0;i<4;i++){
      const radius=w*[.287,.129,.067,.018][i];
      glow(glint(.46),Y+F*.36,radius,i<2?'#fe8758':'#ffce94',light*[.33,.24,.20,.34][i],F/radius);
    }
    c.save();c.globalAlpha=Math.min(.85,light*.72);
    for(let i=0;i<(q?118:51);i++){
      const v=noise(i+54),u=v*v,a=glint(u)+w*(noise(i*3)-.5)*(.084+.062*u);
      const y=Y+F*u,d=(.003+u*.023)*noise(i*2)*w;
      line(i%7?'#ffc19b47':'#ffe0ba96',.55+u,a-d,y,a+d,y);
    }
    c.restore();
    const pitch=w*.178,vanish=Y+h*.004;
    for(let i=-9;i<=9;i++){
      const a=X+pitch*(i+.18+pan*.36+.13*advance);
      line('#100f1b88',1.6,X,vanish,a,h);
      line('#ffd7b324',.85,X,vanish,a+2,h);
    }
    for(let i=1;i<=14;i++){
      const v=1/(i*.53+.25-.23*advance),b=Y+F*v;
      if(v>1)continue;
      line('#090e1cb0',.55+v*1.6,0,b,w,b);
      line('#ffd9b429',.45+v,0,b+v*1.7,w,b+v*1.7);
    }
    // Receding bronze jambs share the floor vanishing point. The nearest
    // occludes only reflected ink. The current line stays clear of the posts.
    const dx=(X-x)*.42;
    if(!rest)f.reflection(x+dx,h*.697,'#ffdaaf',-.14+dx/w,.15);
    for(const side of [-1,1]){
      const arch=w*(.286+.091*advance)+side*w*.014*pan;
      for(let i=0;i<6;i++){
        const z=1/(1-i*(.092+.013*advance)),a=X+side*arch*z;
        if(side*(a-X)>w*.61)break;
        const D=side*w*.042*z,B=Y+h*.081*z*z,T=Y-h*.62*z;
        const rim=grad(a,T,a+D,T,'#ffd08e','#975c45','#231d2c','#101a2b','#303145');
        const inner=grad(a,T,a,B,'#141e38','#1e2131','#60393c','#212339');
        rect(inner,a,T,D,B-T);
        rect(rim,a,T,D*.36,B-T);
        const edge=a+D*.94;
        line('#e7ad775e',1.5,a+D*.4,T,a+D*.4,B);
        line('#efaa698c',1,a+D*.91,T,a+D*.91,B);
        for(let k=0;k<4;k++){
          const y=B-h*(.012+.006*k)*z;
          line('#201f33',h*.003*z,a,y,edge,y);
          line('#d993586e',.7,a,y+h*.001*z,edge,y+h*.001*z);
        }
        const crown=Y-h*.414*z;
        if(crown>0){
          for(let k=0;k<3;k++){
            const y=crown-h*.007*k*z;
            line('#141829',h*.004*z,a,y,edge,y);
            line('#f5c78b93',.9,a,y,edge,y);
          }
        }
        const end=a+(a-X)*.54;
        poly(grad(a,B,a,h,'#111221e6','#0a0f1999'),a,B,a+D,B,end+D*1.5,h,end,h);
        line('#f5b5714d',1,a,B,end,h);
        glow(a,B,w*.049*z,'#ff9854',light*.36,.26);
        glow(a,Y-h*.117,w*.032*z,'#fba662',light*.38,5);
      }
      const gate=X+side*w*(.391+.112*advance+.04*pan*side);
      const edge=gate+side*w*.185;
      rect(grad(gate,0,edge,0,'#85584a','#262335','#0c1222','#151e32'),gate,0,edge-gate,h);
      line('#0d1024',w*.006,gate+side*w*.018,0,gate+side*w*.018,h);
      line('#ffbd82',1.45,gate,0,gate,h);
      glow(gate,sy,w*.062,'#e99162',light*.37,5);
      if(old){
        c.save();c.translate(gate+side*w*.081,h*.46);c.transform(-side*.32,.07,0,1,0,0);
        c.globalAlpha=.11+.1*again;c.fillStyle='#ead1b6';c.font='500 '+h*.042+'px serif';c.textAlign='center';
        c.fillText(old,0,0,w*.53);c.restore();
      }
    }
    // Local atmospheric falloff moves with the actual caption, including
    // when the user docks the editing panel on either side.
    const y=h*.447,lean=dx/w*.52;
    if(!rest){
      const width=w*.47;
      c.save();c.translate(x+dx+f.offsetX,y+f.offsetY);c.scale(width,Math.max(h*.26,f.inkHeight*1.09));
      const shade=c.createRadialGradient(0,0,0,0,0,1);
      shade.addColorStop(0,'#0c1428c7');shade.addColorStop(.45,'#12192ba8');shade.addColorStop(.72,'#0e142569');shade.addColorStop(1,'#0f192700');
      rect(shade,-1,-1,2,2);c.restore();
    }
    for(let i=0;i<72*particles;i++){
      const u=noise(i),a=(u+.009*Math.sin(m*.38+i))*w,v=(noise(i+95)+m*.008)%1;
      const r=(.45+noise(i*9))*Math.sin(Math.PI*v);
      dot(a,h*v,r,u>.55?'#ffdea68c':'#e1f5ff4d');
    }
    if(rest)glow(X,Y,w*.27,'#ffe5ad',.23*light,.15);
    else{
      glow(x+dx+f.offsetX+w*(progress-.5)*.42,y+f.offsetY,h*.117,'#ffd98c',.14*light,.65);
      c.shadowColor='#101826';c.shadowBlur=6;
      words(y,'#fff5e2','#ffe3bd',({fill,active,u})=>{
        fill(active?'#fff8e7':u?'#ffdfb3':'#f6f1e9');
      },x+dx,lean);
    }
  });

  // Cache the static audience in depth bands. Wrist lights use cue time in
  // the foreground so pause, resume and backwards seeks never reseed them.
  const audience=[];
  function seats(noise){
    if(audience.length)return audience;
    for(let band=0;band<4;band++){
      const seats=new Path2D(),count=107-band*15;
      for(let i=0;i<count;i++){
        const key=i+band*107,u=(i+noise(key+1))/count;
        const v=band*.215+.05+noise(key+247)*.112;
        const r=.0034+.0047*v;
        seats.moveTo(u+r,v);
        seats.ellipse(u,v,r,r*6,0,0,Math.PI*2);
        seats.moveTo(u-r*2,v+r*15);
        seats.bezierCurveTo(u-r*2,v+r*2,u+r*2,v+r*2,u+r*2,v+r*15);
        seats.lineTo(u+r*2,1.25);seats.lineTo(u-r*2,1.25);
        seats.closePath();
        if(noise(key+79)<.33){
          const d=noise(key)>.5?1:-1,a=u+d*1.55*r;
          seats.moveTo(u,v+r*7);seats.lineTo(a,v);seats.lineTo(a+d*r*.45,v-r*16);
          seats.lineTo(a+d*r,v-r*16);seats.lineTo(a+d*r,v);seats.lineTo(u+d*r,v+r*9);
          seats.closePath();
        }
      }
      audience.push(seats);
    }
    return audience;
  }
  FeatureStage.register('arena_live',[.575,.291],f=>{
    const {c,w,h,x,q,m,cam,p,again,camera,motion,light,particles,rest,progress,score,words,noise,rect,grad,glow,line,poly,dot,clamp}=f;
    const dolly=camera*(p*.49+again*.36+.17*Math.sin(cam*.206)),yaw=Math.sin(cam*.201)*camera;
    const H=h*(.614-.051*dolly),top=H-h*(.397+.038*dolly);
    const base=H+h*.096,X=x+yaw*w*.018;
    const width=w*(.318+.028*dolly),reach=w*.134;
    const vocals=clamp(score.voice||0),lit=clamp(.61+.21*p+.14*again+.1*vocals);
    const hues=['#79dbff','#b39cff','#ff919c'],blue=hues[0],rose=hues[2];
    const spot=(a,b,end,y,size,tint,power)=>{
      if(!light)return;
      const r=h*.005;
      c.save();c.globalCompositeOperation='lighter';c.globalAlpha=clamp(power*light);
      const beam=grad(a,b,end,y,tint,tint+'70',tint+'03');
      poly(beam,a-r,b,a+r,b,end+size,y,end-size,y);
      c.globalAlpha*=.27;
      poly(beam,a-r,b,a+r,b,end+size*1.7,y,end-size*1.7,y);
      c.restore();
      dot(a,b,r*.77,'#e0ebff');glow(a,b,h*.077,tint,light*.67);
      glow(a,b,h*.053,tint,light*.81,.08);
    };
    rect(grad(0,0,0,h,'#050920','#141936','#2d2153','#06081a'));
    glow(x,H,w*.61,'#4442a0',light*.48,.67);
    // Curved trusses above the balcony. Break the proscenium symmetrically,
    // with deeper violet to the left and reflected amber to the right.
    for(const d of [-1,1]){
      const A=x+d*width,edge=A+d*reach,tint=d<0?blue:rose;
      for(let i=0;i<3;i++){
        const cy=top-h*(.023+i*.059),th=h*.013;
        const row=v=>cy-h*v*v*(.044+.019*i),n=24;
        const arm=(v)=>x+d*v*w*.54;
        c.beginPath();
        for(let j=0;j<n;j++){
          const v=j/n,u=(j+1)/n;
          c.moveTo(arm(v),row(v));c.lineTo(arm((u+v)/2),row(v)+th);c.lineTo(arm(u),row(u));
          c.lineTo(arm(v),row(v));c.moveTo(arm(v),row(v)+th);c.lineTo(arm(u),row(u)+th);
        }
        c.strokeStyle=i?'#333759':'#4f557c';c.lineWidth=Math.max(.6,h*.0016);c.stroke();
        for(let j=0;j<8;j++){
          const u=(j+.3)/8,a=arm(u),b=row(u);
          rect('#070917',a-h*.012,b,h*.024,th*2.3);
          line(i===1?tint:'#807fb3',1.2,a-h*.006,b+th*2.3,a+h*.006,b+th*2.3);
        }
      }
      poly('#080c19',A,top,edge,top-h*.058,edge,H+h*.047,A,H);
      // Wing slats and leaning panels reflect the active section colour.
      for(let i=0;i<21;i++){
        const v=i/21,a=A+d*reach*(.05+v*.93),b=top+h*(.014-v*.062);
        const y=H+h*(.03*v-.025),e=b+(y-b)*(.39+.28*Math.sin(i*.196+m*.39+d)+p*.099);
        line(grad(a,b,a,y,'#343570','#111735','#473963'),w*.004,a,b,a,y);
        line(grad(a,b,a,y,tint+'19',tint+'c3',tint+'22'),w*.0022,a,e-h*.048,a,e+h*(.06+.044*p));
      }
      glow(A+d*reach*.55,(top+H)/2,reach,tint,light*.23,2.4);
      // Two stacks of line array boxes suspended beyond the screen.
      for(let i=0;i<8;i++){
        const a=edge-d*w*.006+Math.pow(i/8,2)*d*w*.011,b=top+h*(.012+i*.022);
        rect('#070b19',a,b,d*w*.023,h*.02);
        line('#596594',.76,a,b,a+d*w*.024,b);
      }
    }
    rect('#050916',x-width,top,2*width,H-top);
    const inset=h*.009;
    rect(grad(0,top,0,H,'#192246','#0f1433','#221d45','#5e467d'),x-width+inset,top+inset,2*(width-inset),H-top-inset);
    for(let i=0;i<7;i++){
      const a=x+width*(i-3)/3.7,depth=.34+.16*Math.sin(i+m*.34);
      glow(a,H-h*.021,h*.19,hues[i%3],light*(.18+depth*.17),depth*1.79);
    }
    for(let i=0;i<61;i++){
      const y=top+inset+i*(H-top-inset)/61;
      line('#9aa5e410',.89,x-width+inset,y,x+width-inset,y);
    }
    glow(x+(progress-.5)*width*1.64,H-h*.023,w*.25,'#7980e9',light*.51,.21);
    // Pool the spill on the apron. Keep the central lettering out of white
    // beams even when the user moves the editor across the screen.
    poly(grad(0,H,0,base,'#232343','#525380','#17182d'),w*.11,H,w*.89,H,w,base,0,base);
    for(let i=-8;i<=8;i++)line('#090f2275',.94,x+w*i*.051,H,x+w*i*.068,base);
    for(const d of [-1,1]){
      for(let i=0;i<6;i++){
        const a=x+d*w*(.071+.067*i),b=top-h*(.019+i%2*.059+.062*((a-x)/w)**2);
        const to=.23+.036*i+motion*(.108*Math.sin(m*.38+i*.51)+p*.086);
        const end=x+d*w*to,tint=i%2?hues[1]:d<0?blue:rose;
        spot(a,b,end,base,w*(.042+.02*p),tint,lit*(.33+.14*rest+.089*Math.sin(i+m*.65)));
        glow(end,H+h*.033,w*.079,tint,light*.28,.25);
      }
    }
    // Kick, toms, cymbals and the footlights in front of the LED panels.
    const foot=H+h*.029,drum=Math.min(h*.024,w*.018);
    glow(x,foot+drum*1.11,4*drum,'#07081c',.89,.097);
    for(const d of [-1,1]){
      const a=x+d*drum*2.5,b=H-h*(d<0?.052:.037);
      line('#131423',1.75,a,b,a,foot+drum*.51,a+d*drum*.59,foot+drum*.79);
      line('#131423',1.75,a,foot+drum*.51,a-d*drum*.54,foot+drum*.81);
      c.beginPath();c.ellipse(a,b,drum*.97,drum*.074,d*.106,0,Math.PI*2);
      c.fillStyle=grad(a-drum,b,a+drum,b,'#855f50','#f8bf91','#6b584c');c.fill();
      const tom=x+d*drum*1.68,y=H+drum*(d<0?-.18:.23),r=drum*(d<0?.61:.68);
      rect(grad(tom-r,y,tom+r,y,'#0c1021','#33304c','#090d18'),tom-r,y,r*2,r*(d<0?.92:1.76));
      line('#928491',1.05,tom-r,y,tom+r,y);
      line('#101224',1.44,tom-r,y,tom-r,foot+drum*.82);
      line('#101224',1.44,tom+r,y,tom+r,foot+drum*.82);
      const mount=x+drum*d*.55;
      c.save();c.translate(mount,H-drum*.52);c.rotate(d*.14);
      rect(grad(-drum*.51,0,drum*.51,0,'#050922','#3a3051','#090d20'),-drum*.51,0,drum,drum*.84);
      line('#ae9aa4',.91,-drum*.51,0,drum*.51,0);c.restore();
    }
    dot(x,foot,drum*1.18,'#0a1022');dot(x,foot,drum,'#665d8d');
    dot(x,foot,drum*.91,'#14152b');dot(x+drum*.49,foot+drum*.28,drum*.2,'#09091b');
    for(let i=-9;i<=9;i++){
      if(Math.abs(i)<2)continue;
      const a=x+w*i*.048,b=H+h*.012,u=h*.017,tint=i<0?blue:rose;
      rect('#080d23',a-u,b,2*u,u*1.1);
      glow(a,b,w*.041,tint,light*(.43+.18*p),.31);
      line('#eaf1ff',.81,a-u*.76,b,a+u*.76,b);
    }
    rect('#080b18',0,base-h*.022,w,h*.031);
    rect(grad(0,base,0,h,'#443462','#0c0d1c'),0,base,w,h-base);
    for(const d of [-1,1]){
      const a=X+d*w*(.348-.041*again);
      glow(a,base,h*.31,d>0?rose:blue,light*.31,.18);
    }
    c.save();c.translate(0,base);c.scale(w,h-base);
    for(const [i,row] of seats(noise).entries()){
      c.fillStyle=['#201936','#161531','#0b0e20','#07081a'][i];c.fill(row);
    }
    c.restore();
    // An audience wave runs from stage to camera on a chorus. Fade individual
    // sticks at the front of the wave instead of blinking them on a threshold.
    for(let i=0;i<660*particles;i++){
      const v=noise(i),a=noise(42+i*3)*w,b=base+(h-base)*v**1.29;
      const r=Math.max(.55,h*(.00086+v*.0018)),seed=noise(i*13+47);
      const reveal=clamp((.46+p*.83+again*.1-v*.07-seed)*5.7);
      if(reveal<=0)continue;
      const wave=Math.sin(m*1.52-v*7+i*.096);
      const y=b-h*(.009+.012*wave),ink=hues[i%3];
      c.save();c.globalAlpha=reveal*clamp(.55+wave*.16+.32*light);
      line(ink,r,a,y,a+Math.sin(m+i)*r*motion,y+3.9*r);
      if(q&&i%7===0)glow(a,y,r*6,ink,light*.43);
      c.restore();
    }
    const front=w*(.126+.037*dolly);
    poly(grad(0,base,0,h,'#262947','#191930','#080d1e'),x-w*.036,base,x+w*.036,base,X+front,h,X-front,h);
    for(let i=0;i<7;i++){
      const v=i*i/49,b=base+(h-base)*v,r=w*.036+(front-w*.036)*v,u=x+(X-x)*v;
      line('#02081c77',1+v,u-r,b,u+r,b);
    }
    for(const d of [-1,1]){
      const a=x+w*.036*d,b=X+front*d;
      line('#03071a',h*.012,a,base,b,h);
      line(d<0?blue:rose,h*.002,a,base,b,h);
      glow(X+d*front,h,h*.21,d<0?blue:rose,light*.26,1.23);
    }
    glow(X,h*.834,h*.21,'#a9befe',light*(.22+.09*vocals),.46);
    f.reflection(x,H+h*.006,'#acdeff',.08,.12);
    if(!rest){
      c.shadowColor='#0a0e26';c.shadowBlur=6;
      words((top+H)/2,'#fbfbff','#c5edff',({fill,active,u})=>fill(active?'#ffffff':u?'#9ceafc':'#e8deff'));
    }
  });
})();
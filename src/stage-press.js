(()=>{
  'use strict';
  FeatureStage.register('glass_type',[.83,.562],f=>{
    const {c,w,h,x,y,m,cam,p,again,motion,camera,light,particles,progress,words,noise,rect,grad,glow,dot}=f;
    // Two lenses extend beyond the frame. Their inner and outer arcs have
    // a common tangent and different curvature; only the lips catch light.
    const drift=Math.sin(cam*.21)*.057*camera,breath=Math.sin(m*.38)*.028*motion;
    const strength=Math.max(0,Math.min(1.3,light));
    const arcScale=Math.min(w,h);
    rect(grad(0,0,w*.83,h,'#071021','#123545','#0c2136','#101c36','#1a3443'));
    glow(w*(.25+drift),h*(.17+breath),w*.56,'#4ddbc4',.54*strength,.57);
    glow(w*(.85-drift),h*.79,w*.49,'#7d93ee',.44*strength,.62);
    glow(w*.54,h*.5,w*.44,'#060d20',.54,.68);
    function lens(side,depth,phase){
      const front=depth===0;
      const tilt=side*(.025*camera*again+.033*Math.sin(cam*.17+phase)*camera);
      const a=.19+drift*side+.035*depth,b=(.34+breath+motion*p*.025)*h;
      const r=(front?1:.86)*strength;
      c.save();
      if(side<0){c.translate(w,h);c.rotate(Math.PI);}
      c.translate(a*w,b);c.rotate(tilt);
      const A=-w*.76,B=w*1.26;
      // A thick cut of optical glass with a tapering seam. The distant
      // colour is carried through the bevel at a different phase.
      const bend=(.73+.12*Math.sin(phase+cam*.24)*camera)*h;
      function arc(k,lift=0){
        c.beginPath();
        c.moveTo(A,bend*(.73-k*.74)+lift);
        c.bezierCurveTo(-.11*w,bend*(.46-k*.27)+lift,.16*w,-bend*(.63-k*.41)+lift,B,-bend*(.24+k*.95)+lift);
      }
      function band(k,lift,paint){
        arc(k,lift);c.lineTo(B,-h*2);c.lineTo(A,-h*2);c.closePath();c.fillStyle=paint;c.fill();
      }
      function rim(k,lift,width,paint){
        arc(k,lift);c.strokeStyle=paint;c.lineWidth=width;c.stroke();
      }
      const u=w*(.19+side*.05+drift+.11*motion*Math.sin(m*.34+phase));
      const ink=side>0?'#a6ffed':'#aecaff', blue=side>0?'#50c7cf':'#6574cf';
      band(0,0,grad(0,-.35*h,w*.34,.26*h,'#09192833',blue+'42','#0b2034c2',ink+'44'));
      band(.19,-h*.044,grad(-.1*w,-h*.3,w*.7,h*.09,'#0321374a',ink+'3f','#0c224199','#4969990d'));
      const gleam=grad(-w*.47,0,u+w*.68,0,blue+'05',ink+'88',ink+'19','#f7ffffd9',ink+'26',blue+'08');
      c.globalAlpha=Math.min(1,.12+.84*r);
      const unit=Math.max(.65,arcScale/860);
      rim(0,-7*unit,13*unit,grad(-w*.24,0,w*.62,0,blue+'08',ink+'29','#03173342',ink+'42',blue+'00'));
      rim(0,0,2.1*unit,gleam);rim(.19,-h*.044,.85*unit,gleam);
      rim(0,-3.2*unit,1.1*unit,grad(-w*.25,0,w*.85,0,'#f4e2a554','#8cfcf71c','#85acff9d','#bda7ff00'));
      rim(0,-14*unit,.8*unit,ink+'48');
      if(front){
        const count=f.q===0?4:11;
        for(let i=1;i<=count;i++){
          const k=i/count;
          c.globalAlpha=Math.min(1,.18*r*(1-k*.78));
          rim(k*.73,-h*.13*k*k,unit*.76,gleam);
        }
      }
      c.globalAlpha=1;
      // Specular image on the cut edge, evaluated at the exact
      // Bézier parameter so the glint cannot drift off the glass.
      const t=.46+.18*motion*Math.sin(m*.45+phase),s=1-t;
      const gx=A*s*s*s-3*s*s*t*.11*w+3*s*t*t*.16*w+B*t*t*t;
      const gy=bend*(.73*s*s*s+3*s*s*t*.46-3*s*t*t*.63-.24*t*t*t);
      const slope=Math.atan2(bend*(-.27*s*s-2.18*s*t+.39*t*t),w*(.65*s*s+.54*s*t+1.10*t*t));
      glow(u,-h*.13,w*.23,ink,.33*r,.26);
      c.translate(gx,gy);c.rotate(slope);
      glow(0,0,w*.19,ink,.28*r,.089);
      glow(0,0,w*.091,'#e8fffa',.7*r,.016);
      glow(0,0,w*.014,'#fafffe',.73*r,.084);
      c.restore();
    }
    lens(1,1,.3);lens(-1,0,3.1);
    // Defocused points drift with the current rather than blinking.
    for(let i=0;i<66*particles;i++){
      const u=noise(i+6),z=noise(i+40),v=(noise(i+71)+m*(.004+z*.004))%1;
      const fade=Math.sin(Math.PI*v);
      c.globalAlpha=Math.min(.75,fade*strength*(.17+z*.52));
      const xx=w*(u+.018*Math.sin(m*.32+z*24)*motion),yy=h*(1-v);
      if(z>.84&&f.q)glow(xx,yy,arcScale*.006,'#aff3ff',.25);
      dot(xx,yy,(.3+z*1.4)*Math.max(.72,arcScale/1080),'#d1faff');
    }
    c.globalAlpha=1;
    glow(x,y,w*.4,'#061629',.38,.5);
    // The same optical axis carries both the letters and their projected
    // reflection. The latter falls away when the translation fills the room.
    const sway=Math.sin(cam*.39)*camera,axis=x+w*.009*sway;
    const lift=h*(.017*motion*Math.sin(m*.53)+.015*p);
    const baseline=y-lift;
    const depth=baseline+f.inkHeight*.5+Math.min(h*.032,26);
    f.reflection(axis,depth,'#8cd5e6',-.16+.09*sway,.26*Math.max(0,1-f.inkHeight/h*2.45));
    words(baseline,'#e4fcf8','#cdf5f3',({size,active,u,fill,x:X,y:Y,width,timed})=>{
      const up=active?Math.sin(Math.PI*u):0;
      const d=size*(.037+.009*p+.023*motion*up),dx=d*(.34-.42*again);
      fill('#03142771',dx*2,d*2.05);
      fill('#1a485e',dx,d);fill('#84b8c4',dx*.55,d*.54);
      fill('#d3fff9',0,-Math.max(.6,size*.009));
      fill(grad(X,Y-size*.52,X+size*.11,Y+size*.48,'#ffffff',active?'#f6ffff':'#c4e6ea','#afdbde','#f7fffc'));
      if(active&&strength){
        const a=X+width*(u-.5);
        glow(a,Y-size*.04,size*(timed?.57:.41),'#ddfff9',.26*strength*up,.88);
      }
    },axis,.022*sway);
    // A narrow convex lip passes in front of the lower field. Project
    // its second surface from the same spline to avoid doubled highlights.
    const scale=arcScale/850;
    c.save();c.translate(w*.5,h*(.86+.025*sway));c.rotate(-.08-.07*sway);
    const u=w*(.16+.21*Math.sin(.32*m)*motion);
    function lip(offset){
      c.beginPath();c.moveTo(-w*.75,h*.31+offset);
      c.bezierCurveTo(-w*.21,-h*.25+offset,w*.09,h*.27+offset,w*.77,-h*.3+offset);
    }
    lip(0);c.lineTo(w,w);c.lineTo(-w,w);c.closePath();
    c.fillStyle=grad(-w*.39,-h*.1,w*.43,h*.17,'#7ad7db07','#14344794','#86c6f359','#17234598');c.fill();
    c.clip();
    glow(u,0,w*.28,'#8fd5f3',.5*strength,.29);
    glow(-u,h*.09,w*.18,'#b4afff',.26*strength,.37);
    for(const [offset,thickness,opacity] of [[0,5,.84],[4,4,.13],[11,1,.58],[18,2,.2]]){
      lip(offset*scale);c.strokeStyle=grad(u-w*.4,0,u+w*.35,0,'#7edddb00','#94e3f6a8','#ffffff','#99a8f259','#7edddb00');
      c.lineWidth=scale*thickness;c.globalAlpha=Math.min(1,opacity*strength);c.stroke();
    }
    c.restore();
  });
  FeatureStage.register('movable_type',[.713,.419],f=>{
    const {c,w,h,x,y,cam,p,again,motion,camera,light,particles,progress,old,words,noise,rect,grad,glow,line,poly}=f;
    const stroke=h*.076,delta=Math.sin(cam*.21)*camera*.22*stroke;
    rect('#241f1d');
    // Upper and lower composing cases, lead sorts, shoulders and nicks.
    const alphabet=Array.from('江月風聲山海雲光雨霧星雁木時水墨詩歌飛林夜');
    c.font='600 '+stroke*.5+'px SimSun,serif';c.textAlign='center';c.textBaseline='middle';
    for(const sign of [-1,1])for(let j=0;j<3;j++){
      const top=y+sign*h*(.277+j*.087+.065*p*motion)-stroke*.45;
      rect('#130f0b',0,top-3,w,stroke+6);
      const metal=grad(0,top,0,top+stroke,'#aca48a','#545b54','#403f39');
      for(let i=-1;i<w/stroke+1;i++){
        const a=i*stroke+delta*sign,idx=Math.floor(noise(i+193*j+sign*12)*alphabet.length);
        if(idx===0)continue;
        rect(metal,a,top,stroke*.9,stroke*.92);
        line('#cabca5',.8,a,top+stroke*.85,a,top,a+stroke*.85,top);
        rect('#25241e',a+.32*stroke,top+stroke*.83,stroke*.32,stroke*.08);
        c.fillStyle='#242522';c.fillText(alphabet[idx],a+stroke*.45,top+stroke*.44);
      }
    }
    const a=w*.086,b=h*.202,H=h*.596,W=w-2*a;
    rect('#110d0c66',a+4,b+6,W,H);
    for(let k=3;k>=0;k--){
      rect(k?'#c2a577':grad(a,b,w-a,h-b,'#d7bd88','#faf1d5','#e3c896'),a-k*1.8,b+k*2,W,H);
      line('#806448',.75,a-k*1.8,b+H+k*2,a+W,b+H+k*2);
    }
    for(let i=0;i<490*particles;i++){
      const u=noise(i+88)*W+a,v=noise(i*71)*H+b;
      line(i%2?'#8c56272a':'#fffbd872',.35+noise(i)*.6,u,v,u+1+noise(i+55)*5,v+noise(i*9)*2);
    }
    for(const side of [-1,1]){
      const u=x+side*(W*.5-23);
      line('#925438',1,u-5,y,u+5,y);line('#925438',1,u,y-5,u,y+5);
      for(let j=0;j<3;j++)line('#95543791',.8,u+3*j,b+16,u+3*j,b+H-16);
    }
    if(old&&again){
      c.save();c.globalAlpha=again*.18;c.fillStyle='#815c42';c.font='600 '+h*.038+'px SimSun,serif';
      c.fillText(old,x,b+h*.046,w*.51);c.restore();
    }
    const roll=x+w*.742*(progress-.5)*motion;
    const cy=b+H*.91;
    rect('#aa8b59',a,cy+5,W,4);
    rect(grad(0,cy-8,0,cy+7,'#23211e','#a99878','#332d29'),roll-39,cy-8,78,16);
    glow(roll,cy-5,w*.18,'#fff2be',light*.65,.18);
    rect('#ad442d',a+W-64,b+17,25,25);c.font='bold 17px SimSun,serif';c.fillStyle='#fbe9c5';c.fillText('印',a+W-51.5,b+29);
    words(y,'#33241e','#5c4334',({x:X,y:Y,width,size,fill,active,u,timed})=>{
      const lift=motion*(active?Math.sin(Math.PI*u):0);
      if(active&&lift>.05){
        const A=X-width*.49,B=Y-size*(.54+lift*.074);
        rect('#684d345c',A+4,B+size*.12,width*.98,size*1.04);
        rect('#61574d',A,B+4,width*.98,size*1.04);
        rect(grad(A,B,A,B+size,'#eed6a6','#b7a57e'),A,B,width*.98,size*1.04);
      }
      fill('#fff3d7',1,1.5);
      const ink=active&&timed?'#862e1d':u||!timed?'#241f1d':'#685747';
      fill(ink,0,-size*.072*lift);
    });
  });
})();
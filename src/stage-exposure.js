(()=>{
  'use strict';
  FeatureStage.register('darkroom',[.665,.32],f=>{
    const {c,w,h,x,y,m,cam,p,again,motion,camera,light,particles,rest,progress,words,art,noise,rect,grad,glow,line,poly,dot}=f;
    const A=.11*w,B=.19*h,W=.78*w,H=.62*h;
    const lift=h*.094*rest*motion,shift=Math.sin(cam*.22)*camera*h*.014;
    const photo=art();
    rect(grad(0,0,w,h,'#370d13','#140e16','#380a12'));
    glow(.08*w,.09*h,h*.49,'#ff5b32',light,.65);
    rect('#260e10',0,h*.115,w,4);
    for(let i=0;i<9;i++){
      const a=(i+.52)*w/9;
      line('#b95839',1,a,0,a,h*.043);
      rect('#9a3927',a-7,h*.039,14,h*.052);
      rect('#ffe9c8',a-w*.034,h*.08,w*.068,h*.087);
      rect(grad(a,0,a+w*.033,0,'#310e11','#a7341c','#65251b'),a-w*.031,h*.084,w*.062,h*.071);
      rect('#431b12',a-4,h*.062,8,h*.025);
    }
    for(let i=0;i<4;i++){
      const gap=(4-i)*.019*h;
      rect(['#783527','#ca7455','#331212','#552121'][i],A-gap,B-gap,W+gap*2,H+gap*2);
    }
    c.save();c.translate(x+shift,y-lift);c.rotate(-.022+.045*again*camera);c.translate(-x,-y);
    if(again){
      c.save();c.translate(x,y);c.rotate(-.093*again);rect('#be835c',-W*.5,-H*.5,W,H);c.restore();
    }
    rect('#e9d7ae',A,B,W,H);
    const border=Math.min(w,h)*.026;
    c.save();c.beginPath();c.rect(A+border,B+border,W-2*border,H-2*border);c.clip();
    rect(grad(0,B,0,B+H,'#71614c','#d4b27b','#593d32','#211822'));
    if(photo){
      const scale=Math.min((W-2*border)/photo.naturalWidth,(H-2*border)/photo.naturalHeight);
      const a=photo.naturalWidth*scale,b=photo.naturalHeight*scale;
      c.globalAlpha=.36+.55*p+.09*progress;c.drawImage(photo,x-a*.5,y-b*.5,a,b);c.globalAlpha=1;
    }else{
      // Still life, a glass bottle, a reel and the shadow of a drying fern.
      const R=h*.153;
      glow(x+w*.14,y-h*.08,h*.31,'#ffdda3',.77);
      const a=x-w*.218,b=y+h*.152;
      poly('#412d28',a-R*.34,b,a-R*.29,b-R,a-R*.13,b-R*1.24,a-R*.13,b-R*1.87,
        a+R*.13,b-R*1.87,a+R*.13,b-R*1.24,a+R*.29,b-R,a+R*.34,b);
      rect('#c9946466',a-R*.21,b-R*.89,R*.09,R*.71);
      for(let j=-1;j<=1;j++){
        const u=a+j*R*.43;
        line('#54352b',1.5,a,b-R*1.5,u,b-R*2.59);
        for(let i=1;i<6;i++){
          const v=a+(u-a)*i/6,z=b-R*(1.53+i*.164),d=i%2?1:-1;
          poly('#47312b',v,z,v+d*R*.13,z-R*.17,v+d*R*.26,z-R*.18,v+d*R*.1,z-R*.04);
        }
      }
      const ax=x+w*.204,ay=y+R*.32;
      dot(ax,ay,R*.82,'#231f23');dot(ax,ay,R*.724,'#b19165');dot(ax,ay,R*.25,'#332a28');
      for(let i=0;i<6;i++)dot(ax+Math.cos(i*1.047)*R*.49,ay+Math.sin(i*1.047)*R*.49,R*.17,'#46362b');
    }
    c.globalAlpha=.35*(1-p);rect('#8e321a');c.globalAlpha=1;
    const water=H*(.19+.75*p*motion+.044*Math.sin(m*.47))+B;
    for(let i=0;i<9;i++){
      const z=water+i*H*.072;
      line('#ffca8235',1.3,A,z,x-w*.17,z+Math.sin(m*.8+i)*7,x+w*.14,z-4,A+W,z+3);
    }
    for(let i=0;i<520*particles;i++){
      const a=A+W*noise(i+92),b=B+H*noise(i*8+1);
      rect(i%2?'#ead5ab4a':'#2a202942',a,b,1.2,1.2);
    }
    rect(grad(0,B,0,B+H,'#1e0c1600','#170e18c7','#160f19d1','#35112033'),A,B,W,H);
    glow(A+W,water,w*.26,'#ef9157',light*.48,.23);
    c.restore();
    line('#cc5741',2,A+W-9,B+H*.68,w*.981,h*.86);
    line('#ff9d76',3,A+W-11,B+H*.71,w*.981,h*.86);
    c.shadowColor='#140b11';c.shadowBlur=5;
    words(y,'#ffeba8','#fff4d7',({u,active,fill,timed})=>{
      fill('#100f1b',2,2);fill(timed&&!u?'#e7d2c4':active?'#fffbe7':'#ffe6be');
    });
  });

  FeatureStage.register('facade',[.712,.319],f=>{
    const {c,w,h,x,m,cam,p,again,motion,camera,light,particles,progress,words,noise,rect,grad,glow,line,poly,dot}=f;
    const floor=.706*h,peak=.089*h,walk=camera*(.025*Math.sin(cam*.33)+.05*again);
    rect(grad(0,0,0,h,'#060f1d','#1e3654','#201f34','#0e1528'));
    for(let i=0;i<62*particles;i++)dot(w*noise(i),h*.36*noise(i+32),.4+noise(i+87),'#fbe3bc8a');
    glow(x,peak,w*.47,'#99adce',.43*light,.42);
    const planes=[];
    for(const sign of [-1,1]){
      const center=x+walk*w;
      const span=w*(.464-sign*walk);
      for(let i=0;i<8;i++){
        const ratio=i/8,A=center+sign*span*ratio,B=A+sign*span/8;
        const top=peak+h*(.19*ratio+.046*Math.sin(i*.8+m*.6)*p*motion+.034);
        const edge=B-sign*w*(.01+.009*p*motion),foot=floor+h*.044*ratio;
        const bright=.5+.5*Math.cos(i*.81-sign*m*.43),lit=light*(.24+.55*bright);
        poly(grad(A,top,edge,foot,sign===-1?'#516681':'#545070','#213148','#374055'),A,top,edge,top+h*.024,edge,foot,A,foot);
        poly('#10182c',edge,top+h*.024,B,top,B,foot-3,edge,foot);
        for(let j=0;j<8;j++)line('#161e3554',1,A,top+j*h*.072,edge,top+j*h*.072+3);
        line('#faa578',1.45,A,foot,A,top,edge,top+h*.024);
        line('#7896b6',2,edge,foot,edge,top+h*.024,B,top);
        glow(A,foot,w*.043,sign>0?'#f79f67':'#74bfee',lit,4.9);
        poly(grad(A,foot,A,h,sign>0?'#ff915753':'#71b3d758','#0c182700'),A,foot,B,foot,B+(B-x)*.34,h,A+(A-x)*.34,h);
        planes.push([Math.min(A,edge),Math.abs(A-edge),false],[Math.min(edge,B),Math.abs(B-edge),true]);
      }
    }
    for(let j=0;j<5;j++){
      const a=w*(.264-j*.028),b=floor+h*(.018+j*.029);
      rect('#293956',a,b,w-2*a,h*.025);
      line('#88bce0',1,a,b,w-a,b);
    }
    // Split each glyph at the actual arrises. At the reading point both
    // projections coincide. Return light changes only on the side faces.
    words(h*.472,'#fff3cc','#deedf8',({x:X,width,size,y:Y,active,fill})=>{
      const left=x+X-width*.56,right=x+X+width*.56;
      fill('#112139',1.5,3);
      fill(active?'#fffce3':'#e7f3ff');
      for(const [a,d,side] of planes){
        if(!side||a>right||a+d<left)continue;
        c.save();c.beginPath();c.rect(a-x,Y-size,d,size*2);c.clip();
        fill(again>.42?'#acdbff':'#ffc18b',0,walk*size*.33);c.restore();
      }
    });
    glow(x+w*(progress-.5)*.62,floor+h*.19,h*.34,'#fac388',light*p*.53,.22);
  });
})();
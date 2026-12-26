/* Short media-time entrances shared by the canvas and DOM stages. */
(function(root){
  'use strict';
  const options=[
    ['stageAuto','随景匹配','灯下掠光，纸上拓印。换舞台时自动匹配'],
    ['stageFocus','电影移焦','由柔和虚焦落入清晰焦面，随后保持静止'],
    ['stageEtch','纸上压印','沿字面斜向铺墨，压出微小的亮边和暗面'],
    ['stageGlass','浮光折射','玻璃边缘的折射合并为主字，余影落在下方'],
    ['stagePulse','节拍分句','每组文字随乐句弹起，落稳后跟随逐词时间'],
    ['stageRay','掠光显影','一束斜光沿读向扫过，亮起的字留下短影'],
    ['stageDust','星屑凝字','零星光点落在字缘，字迹从星屑中聚拢'],
    ['stageDepth','纵深入镜','从舞台深处错落靠近，在同一焦面停稳'],
    ['stagePrint','墨迹拓印','沿词组的笔画轮廓从纸面晕开'],
    ['stageFold','棱镜折页','字面像细玻璃片交错转向光源'],
    ['stageTide','倒影浮升','文字随水纹升起，下方的余影渐渐收拢']
  ];
  // Shared entrances are independent of a particular stage. Keep their IDs
  // separate so an all-modes edit stays global even on a canvas stage.
  const shared=[
    ['gather','字距收拢','两端轻轻向内收，字距回到设定值'],
    ['baseline','沿基线展开','顺着阅读方向起伏，逐个落到基线'],
    ['aperture','由窄到宽','字面从中线展开，左右同时舒展'],
    ['rack','前后景交接','近处的字退后，远处的字靠近，在同一平面停稳'],
    ['unfold','分行揭幕','从首行开始，字面依次向上展开'],
    ['polish','字面擦亮','沿笔画掠过一线微光，不改变字的位置']
  ];
  const catalog=[...options,...shared];
  const keys=new Set(catalog.map(([id])=>id));
  const modes={
    stageDust:['hanabi','murmuration','pixelport','constellation','folio_scatter','arena_live','scatter'],
    stagePrint:['giltwood','movable_type','letterpress','poem','folio_voice','folio_press','folio_paint','folio_rail','stanzas'],
    stageDepth:['longtake','kinetic','panorama','folio_steps','folio_frames','script','orbit'],
    stageFold:['facade','glass_type','prism','chronograph','folio_cut','folio_contact'],
    stageTide:['ribbon','wave','horizon','folio_loop','flow','floating']
  };
  const defaults=new Map(Object.entries(modes).flatMap(([k,ids])=>ids.map(id=>[id,k])));
  for(const [id,key] of Object.entries({piano_action:'stagePulse',tide_reef:'stageTide',signal_valley:'stageDepth',silk_veil:'stageRay',cinema:'stageFocus',longtake:'stageFocus',darkroom:'stageFocus',arena_live:'stagePulse',kinetic:'stagePulse',glass_type:'stageGlass',prism:'stageGlass',bound_book:'stageEtch',letterpress:'stageEtch'}))defaults.set(id,key);
  function match(key,id,duration){
    if(!keys.has(key))return null;
    if(key!=='stageAuto')return key;
    const room=defaults.get(id)||'stageRay';
    // Use the fixed media interval instead of a changing beat estimate.
    if(duration<1.65&&room!=='stagePrint'&&room!=='stageEtch')return 'stagePulse';
    if(duration>5.8&&room==='stageRay')return 'stageDepth';
    return room;
  }
  let scale=1;
  function intensity(value){if(Number.isFinite(value))scale=Math.min(1.4,Math.max(0,value))}
  try{intensity(Number(root.localStorage?.getItem('ripple-entrance-power')??100)/100)}catch{}
  const clamp=x=>Math.min(1,Math.max(0,x));
  // Keep the whole line legible even before its true word clock reaches it.
  // An entrance has its own short window, separate from the karaoke sweep.
  function motion(key,age,duration,i,count,amount=1,row=0,rows=1,rtl=false){
    amount*=scale;
    if(!key||!(amount>0)||!(duration>.44)||age<0)return null;
    const span=Math.min(.92,duration*.45);
    if(age>=span)return null;
    const u=count<2?.5:i/(count-1),sign=i%2?1:-1;
    const centered=Math.abs(u*2-1);
    const line=rows>1?row/(rows-1):0;
    let delay=u*.34,run=.66;
    if(key==='stagePulse')delay=.45*Math.floor(u*4)/4;
    if(key==='stageDepth')delay=centered*.34;
    if(key==='stageRay'||key==='polish'){delay=u*.62;run=.38}
    if(key==='gather'||key==='aperture'){delay=centered*.17;run=.83}
    if(key==='unfold'){delay=rows>1?.39*line:.16*u;run=.61}
    if(key==='baseline'){delay=u*.51;run=.49}
    const v=clamp((age/span-delay)/run);
    if(v===1)return null;
    const z=(1-v)*(1-v)*(1+2*v)*clamp(amount),shine=Math.sin(v*Math.PI)*clamp(amount);
    const m={key,z,shine,x:0,y:0,sx:1,sy:1,shear:0,alpha:1-.57*z,seed:i};
    if(key==='stageFocus'){m.sy=m.sx=1+.055*z;m.y=.058*z}
    if(key==='stageGlass'){
      const edge=2*u-1,focus=Math.sin(Math.PI*v)*z;
      m.shear=edge*.16*z;m.x=-edge*.32*z;m.y=(.19-.32*edge*edge)*z;
      m.sx=1-(.18+.23*edge*edge)*z+.065*focus;m.sy=1-.21*z+.052*focus;
    }
    if(key==='stageEtch'){m.y=-.038*z;m.sy=1+.052*z}
    if(key==='stagePulse'){
      const wave=Math.sin(2.45*Math.PI*v)*z;
      m.y=-wave*.145;m.sx=1+.044*wave;m.sy=1-.075*wave;
    }
    if(key==='stageDepth'){
      const edge=2*u-1,travel=1/(1+z*(.65+.36*Math.abs(edge)));
      m.x=edge*(travel-1)*1.1;m.y=.2*z;m.sx=m.sy=travel;m.shear=-.12*edge*z;
    }
    if(key==='stageFold'){m.sx=1-.68*z;m.shear=sign*.21*z;m.y=-sign*.055*z;}
    if(key==='stageDust'){m.x=sign*.043*z;m.y=.09*z;m.sx=m.sy=1-z*.11;}
    if(key==='stagePrint'){m.sy=1-.048*z;m.y=-.05*z;}
    if(key==='stageTide'){m.y=z*.14;m.x=Math.sin(i*.86)*z*.058;m.sy=1-z*.14;}
    if(key==='gather'){
      m.x=(rtl?-1:1)*(2*u-1)*Math.min(.65,count*.075)*z;m.alpha=1-.47*z;
    }
    if(key==='baseline'){
      m.y=.18*z-.13*shine;m.shear=(rtl?-1:1)*.054*shine;
      m.x=(rtl?-.23:.23)*z;m.sy=1-.085*z;
    }
    if(key==='aperture'){m.sx=1-.78*z;m.sy=1+.06*z;m.alpha=1-.4*z}
    if(key==='rack'){
      const depth=Math.cos(Math.PI*(u+line*.125));
      m.sx=m.sy=1+.24*depth*z;m.y=depth*.14*z;m.alpha=1-.56*z;
    }
    if(key==='unfold'){m.sy=1-.69*z;m.y=.34*z;m.alpha=1-.63*z}
    if(key==='polish'){m.alpha=1-.44*z;m.direction=rtl?-1:1}
    return m;
  }
  const hue={gather:'249,234,206',baseline:'139,218,236',aperture:'221,229,255',
    rack:'206,200,252',unfold:'254,226,183',polish:'255,245,205',stageFocus:'220,233,251',stagePulse:'249,211,157',stageEtch:'240,202,145',stageGlass:'136,212,248',stageDust:'205,229,255',stageTide:'145,204,224',stageFold:'175,222,250',
    stagePrint:'196,144,83',stageDepth:'211,209,249',stageRay:'255,218,155'};
  function onCanvas(c,m,size,width,brightness=1,particles=1,text=''){
    if(!m)return;
    const {key,z,shine,seed}=m;
    const light=clamp(brightness),strength=light*shine;
    c.translate(m.x*size,m.y*size);
    c.transform(m.sx,m.shear,0,m.sy,0,0);
    if(text&&z>.01&&(key==='stageGlass'||key==='stageEtch'||key==='stageFocus')){
      c.save();
      c.globalAlpha*=Math.min(.55,z*.45)*light;
      if(key==='stageGlass'){
        c.fillStyle='#75e8ff';c.fillText(text,size*z*.085,0);
        c.fillStyle='#ebaaca';c.fillText(text,-size*z*.06,1);
        c.scale(1,-.5);c.globalAlpha*=.55;c.fillStyle='#98b6d1';c.fillText(text,0,-size*1.65);
      }else if(key==='stageEtch'){
        c.fillStyle='#382017';c.fillText(text,0,Math.max(1,size*.028*z));
        c.fillStyle='#ffe8ab';c.fillText(text,0,-size*.015*z);
      }else{
        c.fillStyle='#c5d8e9';c.shadowColor='#c7dcfa';c.shadowBlur=Math.min(size*.14*z,11);c.fillText(text,0,0);
      }
      c.restore();
    }
    if((key==='stageDust'||key==='stagePulse')&&strength>.02&&particles>0){
      c.save();c.globalAlpha*=strength*.86;
      c.fillStyle='#faedd1';
      for(let j=0;j<Math.min(10,Math.ceil(particles*(key==='stageDust'?7:3)));j++){
        const theta=(j+seed*6)*2.39996;
        const x=Math.sin(theta)*width*(.26+.28*z);
        const y=Math.cos(theta)*size*(.29+.30*z)-size*.22*(1-z)*z;
        if(j%3===1)c.fillStyle='#bde4fa';else c.fillStyle='#faedd1';
        c.beginPath();c.arc(x,y,size*(.008+.008*(j%3)),0,2*Math.PI);c.fill();
      }
      c.restore();
    }
    if(text&&strength>.01&&(key==='stagePrint'||key==='stageRay'||key==='stageTide'||key==='polish')){
      c.save();
      c.globalAlpha*=strength*.68;
      if(key==='stageTide'){
        c.translate(0,size*.97);c.scale(1,-.65);
        const reflection=c.createLinearGradient(0,size*.59,0,-size*.31);
        reflection.addColorStop(0,'#bde4f198');reflection.addColorStop(1,'#98deef00');
        c.fillStyle=reflection;
      }else{
        const brush=key==='stagePrint',direction=c.direction==='rtl'?-1:1;
        const edge=(.5-z)*width*direction,feather=size*(brush?.11:.21);
        const ink=c.createLinearGradient(edge-feather,0,edge+feather,size*(brush?.04:-.11));
        ink.addColorStop(0,'#ffe9b500');ink.addColorStop(.55,brush?'#bb895d':'#ffedb2');ink.addColorStop(1,'#fec99200');
        c.fillStyle=ink;
        if(brush)c.scale(1.045,1.065);
      }
      c.fillText(text,0,0);
      c.restore();
    }
    c.globalAlpha*=m.alpha;
    if(strength>.01){
      c.shadowColor='rgba('+hue[key]+','+(.67*strength)+')';
      c.shadowBlur=Math.min(12,size*(key==='stageFold'?.036:.105));
      c.shadowOffsetX=key==='stageFold'?z*size*.09:key==='stageRay'?z*size*.05:0;
      c.shadowOffsetY=key==='stageTide'?z*size*.27:0;
    }
  }
  function dom(style,m,glow=1,base=''){
    if(!m){
      if(base)style.transform=base;
      else{style.translate='';style.rotate='';style.scale='';}
      style.textShadow='';style.opacity='';return;
    }
    const {key,z,shine}=m;
    const rgb=hue[key],a=clamp(glow)*shine;
    if(!base){
      // Arc and scatter layouts own transform for positioning.
      style.translate=m.x.toFixed(3)+'em '+m.y.toFixed(3)+'em';
      style.rotate=(m.shear*30).toFixed(2)+'deg';
      style.scale=m.sx.toFixed(3)+' '+m.sy.toFixed(3);
    }else style.transform=base+' translate('+m.x.toFixed(3)+'em,'+m.y.toFixed(3)+'em) matrix('+[m.sx,m.shear,0,m.sy,0,0].map(x=>x.toFixed(3)).join(',')+')';
    style.opacity=m.alpha.toFixed(3);
    const off=key==='stageTide'?'.23em':'.04em',dx=key==='stageFold'?'.11em':key==='stageRay'?'.065em':'0';
    if(key==='stageGlass'){style.textShadow=(.09*z)+'em 0 .018em rgba(112,216,255,'+(.56*a)+'), '+(-.06*z)+'em .03em .02em rgba(242,161,193,'+(.58*a)+'), 0 .16em .18em rgba(78,135,169,'+(.44*a)+')';return}
    if(key==='stageFocus'){style.textShadow='0 0 '+(.18*z)+'em rgba(212,230,255,'+(.68*clamp(glow)*z)+')';return}
    if(key==='stageEtch'){style.textShadow='0 -.022em .012em rgba(255,232,197,'+a+'),0 .035em .017em rgba(41,27,20,'+a+')';return}
    if(key==='polish'&&a>.01){
      const edge=((.5-z)*.25*m.direction).toFixed(3);
      style.textShadow=edge+'em 0 .048em rgba(255,246,193,'+(.74*a)+'), 0 0 .22em rgba(250,223,144,'+(.82*a)+')';
      return;
    }
    if(key==='stageDust'&&a>.01){
      const shadow='rgba('+rgb+','+(.54*a).toFixed(3)+')';
      style.textShadow=[-1,1].map(k=>(k*.22*z)+'em '+(-.17*z)+'em .12em '+shadow).join(',');
      return;
    }
    style.textShadow=a<.01?'':dx+' '+off+' '+(key==='stageFold'?'.03em':'.16em')+' rgba('+rgb+','+(.75*a).toFixed(3)+')';
  }
  const api={options,shared,catalog,match,motion,onCanvas,dom,intensity};
  if(typeof module!=='undefined')module.exports=api;else root.StageEntrance=api;
})(typeof window!=='undefined'?window:globalThis);

/* Coastal observatory. All distances in metres, +Z away from the camera. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.BeaconCore=api;
})(typeof window==='object'?window:globalThis,()=>{
  'use strict';
  const TAU=Math.PI*2;
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
  function smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
  function random(seed){
    return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  }
  const unit=(x,y,z)=>{const m=Math.hypot(x,y,z)||1;return [x/m,y/m,z/m];};
  const colors={
    chalk:[.87,.82,.74], brick:[.64,.215,.135], zinc:[.16,.20,.23],
    lead:[.27,.29,.31], trim:[.96,.87,.70], glass:[.15,.25,.29],
    lamp:[1,.68,.31], stone:[.31,.305,.31], basalt:[.245,.258,.29],
    grass:[.34,.34,.19], pine:[.10,.155,.137]
  };
  const materials={rock:0,plaster:1,metal:2,lit:3,roof:4,glass:5,lens:6,turf:7,needle:8};
  const {rock,plaster,metal,lit,roof,glass,turf,needle}=materials;
  const lampY=16.06;
  const depth=46,eye=4.6,horizon=.546;
  function view(aspect,framing=1,drift=0,center=.775){
    const focal=clamp(Math.min(1.075,aspect*.825)*framing,.68,1.24);
    // Framing changes field of view around the tower instead of translating it off screen.
    const anchor=center+drift*.0045;
    return {focal,eye,horizon,aspect,depth,shift:(anchor-.5)*aspect*depth/focal,
      lampX:anchor,lampY:horizon-(lampY-eye)*focal/depth,
      water:horizon+eye*focal/depth};
  }
  // Match the moon and the lens in the fallback still. Wait until
  // the GPU is fully visible before moving the camera.
  function entry(target,elapsed){
    const mix=smooth(0,190,elapsed),travel=smooth(190,730,elapsed);
    if(travel>=1)return {mix:1,moonRise:.373,view:target};
    const focal=1.075+(target.focal-1.075)*travel;
    const anchor=.775+(target.lampX-.775)*travel;
    return {mix,moonRise:.307+.066*travel,view:{...target,focal,
      shift:(anchor-.5)*target.aspect*depth/focal,
      lampX:anchor,lampY:horizon-(lampY-eye)*focal/depth,
      water:horizon+eye*focal/depth}};
  }
  function project(v,x,y,z){
    const s=v.focal/(z+v.depth);
    return {x:.5+(v.shift+x)*s/v.aspect,y:v.horizon-(y-v.eye)*s};
  }
  function waterAt(v,x,y){
    if(!Number.isFinite(x+y)||x<0||x>1||y<=v.horizon+.012||y>1)return null;
    const z=v.eye*v.focal/(y-v.horizon);
    const u=(x-.5)*v.aspect*z/v.focal-v.shift;
    if(z>v.depth-8&&Math.abs(x-v.lampX)<.335*v.focal/v.aspect)return null;
    return {x:u,z:z-v.depth};
  }
  // The same foreshortening drives the wave normals, foam and 2D path.
  // Sample absolute age so a stalled frame cannot stretch out the wake.
  function advanceWake(wave,now,horizon){
    const age=clamp((now-wave.start)/1500);
    if(age>=1)return false;
    const near=clamp((wave.y-horizon)/(1-horizon));
    wave.age=age;
    wave.squash=.20+.47*Math.sqrt(near);
    wave.radius=(.005+.15*(1-(1-age)**1.39))*(.4+.8*near)*(wave.small?.76:1);
    wave.strength=(1-age)**1.8*(wave.small?.72:1);
    return true;
  }
  function terrain(x,z){
    const r=Math.hypot((x+.22*z)/13.2,z/7.8);
    const broken=.19*Math.sin(x*2.19+z*1.1)+.23*Math.cos(z*3.2-x*.86)+.31*Math.cos(x*1.2+z*.36);
    const shelf=5.23-5.82*Math.pow(smooth(.26,1.03,r),.77);
    return shelf+broken*(.18+.95*smooth(.28,.83,r))-.10*Math.max(0,-x-2);
  }
  function model(tier=2){
    const level=clamp(tier|0,0,2),cols=[43,65,91][level],rows=[23,35,47][level];
    let rand=random(8031);
    const strip=[20,32,48][level];
    // Write straight into the upload buffer. The estimates are capacities,
    // not geometry limits, so adding another piece cannot truncate the mesh.
    let data=new Float32Array(33*[6700,11600,19000][level]),used=0;
    const counts={rocks:0,panes:0,rails:0,lamps:0,trees:0},lights=[];
    function vertex(p,n,c,m,ao){
      if(used+11>data.length){
        const larger=new Float32Array(data.length*2);larger.set(data);data=larger;
      }
      data[used++]=p[0];data[used++]=p[1];data[used++]=p[2];
      data[used++]=n[0];data[used++]=n[1];data[used++]=n[2];
      data[used++]=c[0];data[used++]=c[1];data[used++]=c[2];data[used++]=m;data[used++]=ao;
    }
    function tri(a,b,c,color,mat=rock,ao=1){
      const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
      const n=unit(y*w-z*v,z*u-x*w,x*v-y*u);
      if(n[0]===0&&n[1]===0&&n[2]===0)return;
      vertex(a,n,color,mat,ao);vertex(b,n,color,mat,ao);vertex(c,n,color,mat,ao);
    }
    function quad(a,b,c,d,color,mat,ao){
      tri(a,b,c,color,mat,ao);tri(a,c,d,color,mat,ao);
    }
    function box(x,y,z,sx,sy,sz,color,mat=metal,ao=1){
      const l=x-sx/2,r=x+sx/2,f=z-sz/2,b=z+sz/2,lo=y-sy/2,hi=y+sy/2;
      const p=[l,lo,f],q=[l,hi,f],s=[r,hi,f],t=[r,lo,f],u=[l,lo,b],v=[l,hi,b],w=[r,hi,b],j=[r,lo,b];
      quad(p,q,s,t,color,mat,ao);quad(t,s,w,j,color,mat,ao);
      quad(j,w,v,u,color,mat,ao);quad(u,v,q,p,color,mat,ao);
      quad(q,v,w,s,color,mat,ao);quad(t,j,u,p,color,mat,ao*.75);
    }
    function cone(x,z,lo,hi,low,high,color,mat=metal,segments=strip,ao=1){
      const slope=(low-high)/Math.max(.0001,hi-lo);
      for(let i=0;i<segments;i++){
        const a=i*TAU/segments,b=(i+1)*TAU/segments;
        const ax=Math.cos(a),az=Math.sin(a),bx=Math.cos(b),bz=Math.sin(b);
        const l=[x+ax*low,lo,z+az*low],h=[x+ax*high,hi,z+az*high];
        const m=[x+bx*low,lo,z+bz*low],j=[x+bx*high,hi,z+bz*high];
        if(mat===needle){tri(l,h,m,color,mat,ao);continue;}
        const na=unit(ax,slope,az),nb=unit(bx,slope,bz);
        vertex(l,na,color,mat,ao);vertex(h,na,color,mat,ao);vertex(m,nb,color,mat,ao);
        if(high>0){vertex(m,nb,color,mat,ao);vertex(h,na,color,mat,ao);vertex(j,nb,color,mat,ao);}
      }
    }
    function ledge(y,r,h,color,top=r){
      cone(0,0,y,y+h,r,top,color);
    }
    // Continuous rock bed with rough, irregular silhouettes below the waterline.
    let back;
    for(let j=0;j<=rows;j++){
      const here=[];
      for(let i=0;i<=cols;i++){
        const x=(i/cols-.5)*29+(rand()-.5)*9/cols;
        const z=(j/rows-.5)*18+(rand()-.5)*7/rows;
        const y=terrain(x,z);
        here.push([x,y,z]);
        if(!j||!i)continue;
        const cover=y>3.72;
        quad(back[i-1],here[i-1],here[i],back[i],cover?colors.grass:colors.stone,cover?turf:rock,.78+.22*rand());
      }
      back=here;
    }
    // Split basalt slabs lean together, with darker seams below the weathered tops.
    function slab(x,y,z,rise,radius,heading){
      const n=5+Math.floor(rand()*3),rim=[],foot=[],slope=(rand()-.28)*.54;
      const turn=rand()*TAU,stretch=.36+.66*rand(),lean=rise*(.08+rand()*.4);
      const tint=.69+.51*rand();
      for(let j=0;j<n;j++){
        const a=(j+rand()*.52)*TAU/n+turn,dx=Math.cos(a)*radius*(.70+rand()*.38),dz=Math.sin(a)*radius*stretch;
        rim.push([x+dx+lean,y+rise*(.32+rand()*.51)+dx*slope,z+dz]);
        foot.push([x+dx*1.4,y-rise*1.4-.28,z+dz*1.45]);
      }
      const cap=[x+lean,y+rise*(.66+.36*rand()),z+heading*radius*.11];
      for(let j=0;j<n;j++){
        const k=(j+1)%n;
        quad(foot[j],rim[j],rim[k],foot[k],colors.basalt,rock,tint*(.78+rand()*.2));
        tri(rim[k],rim[j],cap,colors.stone,rock,tint);
      }
      counts.rocks++;
    }
    // Additional tiers add scree without moving the large shoreline silhouettes.
    rand=random(2187);
    for(let i=0;i<[128,290,516][level];i++){
      const a=rand()*Math.PI+.04,r=.40+rand()*.87;
      const x=Math.cos(a)*13.2*r+1.2,z=-Math.sin(a)*7.75*r;
      const y=terrain(x,z),s=i<128?.3+Math.pow(rand(),1.4)*1.53:.07+rand()*(i<290?.63:.34);
      const u=clamp((-x-1.05)/8.25);
      if(y>4.33||y+s*.6<-.16||x<-.8&&x>-9.55&&Math.abs(z+1.35+3.22*u-.68*Math.sin(u*TAU))<.58+s*.45)continue;
      slab(x,Math.max(-.38,y+.05),z,s*(.39+rand()*.65),s*(.58+.62*rand()),1);
    }
    rand=random(901);
    for(const [x,z,h,r] of [[-12,-4,1.3,1.75],[-13.3,-4.5,.9,.9],[-15,-4,.5,.7],[-7,-9,1.1,1.55],
      [-5.3,-9.1,.48,.72],[4,-10,.88,1.52],[-18,2,1.1,1.03],[-18.5,2.3,.48,.96],[12,-7,.7,1.72]]){
      slab(x,-.14,z,h,r,-1);
    }
    // White masonry with an iron belt, rebated windows and two service balconies.
    cone(0,0,4.35,5.51,2.08,1.83,colors.stone,rock);
    cone(0,0,5.5,6,1.78,1.68,colors.lead);
    for(const [a,b,c] of [[6,9.4,colors.chalk],[9.4,11.6,colors.brick],[11.6,14.30,colors.chalk]]){
      const radius=y=>1.64-(y-6)*.066;
      cone(0,0,a,b,radius(a),radius(b),c,plaster);
    }
    ledge(5.97,1.76,.19,colors.trim,1.69);ledge(14.28,1.12,.46,colors.lead,1.68);
    ledge(14.73,1.74,.16,colors.zinc);ledge(14.88,1.74,.08,colors.trim,.94);
    ledge(14.96,1.075,.42,colors.brick,1.01);
    cone(0,0,15.37,16.72,.975,.975,colors.glass,glass,16);
    for(let i=0;i<16;i++){
      const a=i*TAU/16,x=Math.sin(a),z=Math.cos(a);
      box(x*.986,16.045,z*.986,.047,1.40,.047,colors.zinc);
      counts.panes++;
      box(x*1.63,15.365,z*1.63,.038,.88,.038,colors.zinc);
      counts.rails++;
    }
    for(const y of [15.28,15.76])ledge(y,1.651,.042,colors.zinc);
    for(const y of [15.39,16.05,16.64])ledge(y,1.002,.055,colors.lead);
    ledge(16.72,1.26,.13,colors.zinc);
    cone(0,0,16.84,17.50,1.22,.29,colors.brick,roof);
    ledge(17.48,.28,.27,colors.zinc,.22);ledge(17.73,.25,.21,colors.lead,.03);
    ledge(17.87,.029,1.02,colors.zinc,.021);
    for(const y of [7.2,8.6,10.55,12.51,13.81]){
      const r=1.64-(y-6)*.066;
      box(-.32,y,-r+.015,.38,.69,.14,colors.lead);
      box(-.32,y,-r-.065,.23,.5,.04,y===8.6||y===13.81?colors.lamp:colors.glass,y===8.6||y===13.81?lit:metal);
      box(-.32,y-.33,-r-.10,.48,.054,.15,colors.trim);
    }
    // The painted gallery sits above a tiny keeper's house and an annex.
    function house(x,y,z,w,h,d){
      const a=x-w/2,b=x+w/2,l=z-d/2,r=z+d/2,t=y+h;
      box(x,y+h*.5-.38,z,w,h+.76,d,colors.chalk,plaster,.89);
      for(const end of [a,b])tri([end,t,l],[end,t,r],[end,t+.84,z],colors.chalk,plaster);
      quad([a-.22,t-.09,l-.24],[a-.22,t+.88,z],[b+.22,t+.88,z],[b+.22,t-.09,l-.24],colors.brick,roof);
      quad([b+.22,t-.09,r+.24],[b+.22,t+.88,z],[a-.22,t+.88,z],[a-.22,t-.09,r+.24],colors.brick,roof);
      for(let i=0;i<3;i++){
        const u=x+(i-1)*w*.293;
        box(u,y+.66,l-.035,.52,.83,.08,colors.zinc);
        box(u,y+.69,l-.082,.40,.62,.026,i===1?colors.glass:colors.lamp,i===1?metal:lit);
        if(i!==1)lights.push([u,y+.69,l-.082,.83]);
        box(u,y+.69,l-.117,.035,.66,.028,colors.lead);
        box(u,y+.71,l-.118,.42,.034,.026,colors.lead);
      }
      box(x+w*.235,t+.65,z,.39,1.4,.36,colors.lead);
      box(x+w*.235,t+1.35,z,.46,.12,.44,colors.brick);
    }
    house(3.89,4.9,.5,3.88,1.56,2.45);
    house(-2.45,4.89,1.23,2.07,1.08,1.84);
    // A path, safety rail and lamps descend towards the small landing.
    let prev;
    for(let i=0;i<46;i++){
      const u=i/45,x=-1.05-8.25*u,z=-1.35-3.22*u+.68*Math.sin(u*TAU);
      const y=terrain(x,z)+.23;
      box(x,y-.11,z,.32,.24,1.06,colors.stone,rock);
      if(i%3===0){
        const pole=[x,y+.55,z-.48];
        box(x,y+.23,z-.48,.042,.66,.042,colors.zinc);
        if(prev)quad(prev,[prev[0],prev[1]+.038,prev[2]],[x,y+.59,z-.48],pole,colors.lead,metal);
        prev=pole;
      }
      if(i%12===0){
        box(x,y+.63,z-.46,.073,1.26,.073,colors.zinc);
        box(x,y+1.25,z-.46,.18,.25,.18,colors.lamp,lit);counts.lamps++;
        lights.push([x,y+1.25,z-.46,.56]);
      }
    }
    for(let i=0;i<[12,22,32][level];i++){
      const x=5.6+rand()*5.72,z=-1.3+rand()*4,y=terrain(x,z)-.18,h=.73+rand()*2.16;
      if(y<.15)continue;
      box(x,y+h*.32,z,.074,h*.65,.074,colors.zinc);
      for(let j=0;j<4;j++)cone(x+j*.033,z,y+(.14+.158*j)*h,y+(.6+.17*j)*h,h*(.22-j*.031),0,colors.pine,needle,7,.8+j*.09);
      counts.trees++;
    }
    return {vertices:data.subarray(0,used),stride:11,triangles:used/33,counts,lights};
  }
  return {clamp,view,entry,project,waterAt,advanceWake,terrain,model,materials,random,lampY};
});

/* Model details shared by the platform and the bookshop. Every fixed part
   passes through Nightwalk's instancing batches and the wet mirror. */
(() => {
  'use strict';
  const hash=n=>NarrativeCore.hash(n);

  function district({put,standard,steel,rail,emission,pole,street}){
    const facing=standard('#293547',.64,.12);
    facing.customProgramCacheKey=()=>'ripple-district-2';
    facing.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
        varying vec2 localUV;varying vec3 facade;flat varying float faceId;
        varying vec2 wallSize;`)
        .replace('#include <project_vertex>',`#include <project_vertex>
          vec4 start=vec4(0.,0.,0.,1.);
          vec4 local=vec4(position,1.);
          #ifdef USE_INSTANCING
            local=instanceMatrix*local;
            start=instanceMatrix*start;
          #endif
          faceId=floor(start.x*4.+start.z*.75);
          facade=normal;
          vec3 size=2.*abs(local.xyz-start.xyz);
          wallSize=vec2(abs(normal.z)>.5?size.x:size.z,size.y);
          localUV=vec2(abs(normal.z)>.5?position.x:position.z,position.y)+.5;`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        varying vec2 localUV;varying vec3 facade;flat varying float faceId;
        varying vec2 wallSize;
        float blockSeed(vec2 p){
          vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));q+=dot(q,q.yzx+19.19);
          return fract((q.x+q.y)*q.z);
        }`)
        .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
          // Keep the top course whole and change bay width per building.
          float style=blockSeed(vec2(faceId,27.3)),office=step(.46,style);
          float bays=mix(1.89,3.71,style),floors=1.19+.59*blockSeed(vec2(faceId,92.6));
          vec2 grid=localUV*max(vec2(1.),floor(wallSize*vec2(bays,floors)+.5));
          vec2 cell=floor(grid),point=fract(grid),pane=abs(point-.5);
          cell.x+=faceId*16.+sign(facade.x)*53.;
          float storey=blockSeed(vec2(cell.y,faceId));
          float group=blockSeed(floor(cell/vec2(2.+2.*office,1.))+faceId);
          float room=blockSeed(cell);
          vec2 bay=mix(vec2(.31,.265),vec2(.427,.326),office);
          vec2 coverage=1.-smoothstep(bay-.065,bay+.045,pane);
          float windowPane=coverage.x*coverage.y*(1.-abs(facade.y));
          float lit=smoothstep(.54,.78,group*.43+room*.34+storey*.23);
          float mullion=mix(.52,1.,max(office,smoothstep(.025,.07,pane.x)));
          float blind=1.-.72*smoothstep(.46+.39*room,.51+.39*room,point.y);
          float shade=mullion*blind*(.6+.4*smoothstep(.24,.61,point.y));
          float course=1.-smoothstep(.39,.49,pane.y);
          float rib=smoothstep(.44,.496,pane.x)*office;
          diffuseColor.rgb*=(.45+.59*course+.41*rib)*(.5+.79*style);
          diffuseColor.rgb*=1.-.59*windowPane;
          vec3 color=mix(vec3(.26,.55,.97),vec3(1.,.54,.23),
            smoothstep(.33,.69,.45*room+.3*storey+.25*(1.-office)));
          float underSill=smoothstep(.09,.2,point.y)*(1.-smoothstep(.19,.34,point.y));
          float light=lit*(.23+.75*room)*shade+.016+.031*storey;
          totalEmissiveRadiance+=color*(windowPane*light+.047*lit*underSill*coverage.x*(1.-abs(facade.y)));
        `);
    };
    const beacon=emission('#ff5846',1.47);
    const stats={blocks:0,aerials:0,setbacks:0,tanks:0};
    for(let row=0;row<2;row++){
      const n=row?17:19;
      for(let i=0;i<n;i++){
        const key=i+row*31+Number(street)*64;
        const x=(i-(n-1)/2)*(row?5.61:4.34)+hash(key+.5)*.57;
        const z=(street?-13.5:-15.3)-row*11.4-hash(key+1)*4.3;
        const h=(row?5.2:3.27)+(row?9.5:6.45)*hash(key+3);
        const width=(row?4.8:3.12)+.51*hash(key+6);
        const length=3.6+hash(key+5)*1.68;
        put(facing,x,h*.5,z,width,h,length);
        put(steel,x,h+.023,z,width+.08,.081,length+.045);
        let mastBase=h;
        // Stepped crowns interrupt the skyline. The water tanks and access
        // platforms share materials and the pole batch with the station.
        if(hash(key+2.41)>.61){
          const dx=x+width*.087,top=.67+hash(key+.83)*1.45;
          put(facing,dx,h+top*.5,z-.16,width*.73,top,length*.61);
          put(steel,dx,h+top+.027,z-.16,width*.75,.061,length*.63);
          put(rail,dx,h+top+.15,z-.49,.81,.29,.71);
          mastBase+=top;
          stats.setbacks++;
        }else if(hash(key+.22)>.47){
          const tx=x+width*.21,tz=z+.77;
          put(steel,tx,h+.58,tz,.349,.68,.349,pole);
          for(const y of [.27,.62,.923])put(rail,tx,h+y,tz,.367,.036,.367,pole);
          for(const dx of [-.22,.22])put(steel,tx+dx,h+.14,tz,.052,.26,.19);
          stats.tanks++;
        }else{
          put(steel,x+.37,h+.21,z-.65,width*.39,.39,1.13);
        }
        if(!row&&hash(key+.62)>.45){
          const px=x-width*.37,pz=z+length*.5;
          for(let floor=1.62;floor<h-.64;floor+=1.54){
            put(steel,px,floor,pz+.097,.8,.082,.265);
            put(rail,px,floor+.19,pz+.215,.78,.029,.035);
            for(const dx of [-.364,.364])put(steel,px+dx,floor+.11,pz+.215,.041,.214,.035);
          }
        }
        if(hash(key+.74)>.58){
          const y=mastBase+1.32,tx=x-width*.195;
          put(rail,tx,y-.69,z+.12,.028,1.49,.028,pole);
          put(steel,tx,y-.22,z+.12,.55,.024,.024);
          if(h>6.7)put(beacon,tx,y+.037,z+.12,.054,.081,.056);
          stats.aerials++;
        }
        stats.blocks++;
      }
    }
    return stats;
  }

  function instrument(G,diameter,x,y,z,angle=0){
    const {T}=G;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
    const ctx=canvas.getContext('2d');
    ctx.translate(96,96);ctx.fillStyle='#171d2a';ctx.beginPath();ctx.arc(0,0,96,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#ffdda4';ctx.beginPath();ctx.arc(0,0,84,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#241912';
    for(let i=0;i<60;i++){
      const m=i%5===0;
      ctx.fillRect(m?-3:-1,-76,m?6:2,m?16:6);ctx.rotate(Math.PI/30);
    }
    for(const [rotation,length,width]of [[-.12,42,9],[-1.27,59,6]]){
      ctx.save();ctx.rotate(rotation);ctx.fillRect(-width*.5,-length,width,length+7);ctx.restore();
    }
    ctx.fillStyle='#8d3e26';ctx.beginPath();ctx.arc(0,0,6,0,Math.PI*2);ctx.fill();
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;G.textures.push(map);
    const face=new T.Mesh(new T.CircleGeometry(diameter*.5,36),
      new T.MeshBasicMaterial({map,color:'#ffedd6'}));
    face.rotation.y=angle;face.position.set(x,y,z);G.world.add(face);
  }

  function stationSheets(G,put){
    const {T}=G;
    for(let variant=0;variant<2;variant++){
      const paper=document.createElement('canvas');
      paper.width=196;paper.height=256;
      const c=paper.getContext('2d');
      c.fillStyle=variant?'#799aa9':'#b4957b';c.fillRect(0,0,196,256);
      c.fillStyle=variant?'#24424c':'#4b3834';c.fillRect(0,0,196,56);
      c.textAlign='left';c.textBaseline='middle';c.font='600 22px "Microsoft YaHei",sans-serif';
      c.fillStyle='#eae0c5';c.fillText(variant?'02  夜行线':'末班时刻',16,29);
      c.strokeStyle=variant?'#e7be81':'#694136';c.lineWidth=6;
      c.beginPath();c.moveTo(30,82);c.lineTo(30,141);c.lineTo(59,170);c.lineTo(59,222);c.stroke();
      for(let i=0;i<6;i++){
        const x=i<3?30:59,y=81+i*28;
        c.fillStyle='#eee5c6';c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill();
        c.fillStyle='#364453';
        c.fillRect(x+19,y-5,38+hash(i+variant)*32,5);c.fillRect(149,y-5,23,5);
      }
      const map=new T.CanvasTexture(paper);map.colorSpace=T.SRGBColorSpace;
      G.textures.push(map);
      const placard=new T.MeshBasicMaterial({map,color:variant?'#d5e9ff':'#ead1b7'});
      for(let i=-4;i<=4;i++)if((i&1)===variant){
        const px=i*5.1+.7;
        put(placard,px,2.21,-4.608,.882,1.163,.031);
      }
    }
  }
  function cabinet(kit,x,z,y){
    const {put,steel,rail,cool,pole,emission}=kit;
    const {shelf,pack,shade}=kit.stock??=({
      shelf:emission('#79b8d0',.62),shade:emission('#282e40',.16),
      pack:['#c97853','#cbac74','#4b94a5','#a6c4b0'].map(tone=>emission(tone,.82))
    });
    put(steel,x,y+1.02,z,1.02,2.03,.61);
    put(rail,x,y+1.96,z+.31,.94,.037,.043);
    put(shade,x,y+1.44,z+.32,.89,.84,.037);
    for(let row=0;row<3;row++){
      for(let i=0;i<6;i++){
        const px=x-.347+i*.138,py=y+1.186+row*.26;
        const tint=pack[Math.floor(hash(i+row*15+x)*pack.length)];
        put(tint,px,py,z+.355,.047,.164,.047,pole);
        put(rail,px,py+.093,z+.355,.038,.026,.038,pole);
        put(cool,px,py+.017,z+.355,.048,.034,.048,pole);
      }
      put(shelf,x,y+1.056+row*.26,z+.402,.87,.027,.033);
    }
    put(shelf,x+.335,y+.854,z+.316,.147,.12,.014);
    put(rail,x-.11,y+.57,z+.324,.64,.032,.028);
    put(shade,x-.11,y+.48,z+.385,.7,.17,.12);
  }

  function groundContact(G,kit,placements){
    const {T}=G,{put}=kit;
    const cv=document.createElement('canvas');cv.width=cv.height=72;
    const c=cv.getContext('2d'),g=c.createRadialGradient(36,36,0,36,36,36);
    g.addColorStop(0,'#070b13ad');g.addColorStop(.5,'#090e1878');g.addColorStop(1,'#0b101b00');
    c.fillStyle=g;c.fillRect(0,0,72,72);
    const map=new T.CanvasTexture(cv);G.textures.push(map);
    const shade=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false});
    const foot=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
    for(const [x,z,w,d] of placements)put(shade,x,kit.street?.094:.588,z,w,1,d,foot);
  }
  function station(G,kit){
    const {T}=G,{put,steel,stone,wood,rail,glass,cool,amber,roof,masonry,pole,emission}=kit;
    const warm=emission('#dea86f',.54),shadow=emission('#624638',.10);
    const pane=new T.MeshPhysicalMaterial({color:'#90b6bf',roughness:.19,metalness:.19,
      opacity:.18,transparent:true,depthWrite:false});
    // The ticket window looks into a lit recess. Leave the opening clear so
    // the shelves and counter exhibit parallax when switching cameras.
    put(masonry,-8,1.02,-4.48,6,.88,.17);
    put(masonry,-8,3.13,-4.48,6,.56,.17);
    put(masonry,-10.45,2.13,-4.48,1.10,1.55,.17);
    put(masonry,-5.88,2.13,-4.48,1.76,1.55,.17);
    put(warm,-8.33,2.22,-6.23,3.54,1.81,.08);
    for(const dx of [-1.62,1.62])put(wood,-8.33+dx,2.19,-5.37,.075,1.52,1.84);
    for(const y of [1.52,2.12,2.68]){
      put(wood,-8.33,y,-5.91,3.26,.048,.5);
      if(y<2.4)for(let i=0;i<11;i++){
        const h=.13+hash(i+y)*.29;
        put(i%4?shadow:wood,-9.72+i*.14,y+h*.5,-5.73,.105,h,.24);
      }
    }
    put(amber,-8.28,2.82,-5.04,1.89,.054,.19);
    put(shadow,-7.67,1.84,-4.95,.66,.41,.064).rotation.y=.32;
    put(steel,-7.67,1.64,-4.95,.068,.29,.12);
    put(pane,-8.35,2.19,-4.38,3.04,1.32,.025);
    put(steel,-8.35,2.19,-4.35,.046,1.32,.035);
    put(steel,-8.35,2.54,-4.35,3.1,.047,.045);
    for(const x of [-9.88,-9.18,-7.58,-6.82])put(steel,x,2.20,-4.34,.041,1.37,.04);
    for(let k=0;k<5;k++)put(wood,-8.35,2.82-k*.058,-4.40,3.1,.025,.075).rotation.x=.48;
    put(stone,-8.35,1.51,-4.32,3.29,.065,.22);
    put(steel,-6.08,1.81,-4.33,.92,2.37,.14);
    put(glass,-6.08,2.27,-4.245,.55,.61,.031);
    put(rail,-6.34,1.68,-4.20,.13,.045,.036);
    instrument(G,.674,-6.07,3.083,-4.17);
    stationSheets(G,put);
    groundContact(G,kit,[[-3.18,-3.41,3.84,1.47],[8.53,-3.41,3.82,1.47],[13.72,-3.41,3.84,1.47],
      [-8,-4.33,6.56,2.11],[-12.8,-3.94,1.89,1.19],[10.5,-3.94,1.89,1.19],[-2.15,-.77,1.23,.72],[6.65,-.77,1.23,.72]]);
    // Slatted hardwood benches with feet, runners and separate armrests.
    for(const mid of [-3.18,8.53,13.72]){
      for(let i=0;i<5;i++)put(wood,mid,1.026,-3.68+i*.111,2.58,.067,.096);
      for(let i=0;i<3;i++)put(wood,mid,1.21+i*.124,-3.765-i*.015,2.58,.096,.064).rotation.x=-.128;
      for(const dx of [-1.03,1.03]){
        put(steel,mid+dx,.808,-3.44,.076,.441,.32);
        put(rail,mid+dx,.616,-3.44,.124,.063,.56);
        put(steel,mid+dx,1.241,-3.80,.066,.57,.046);
        put(steel,mid+dx,1.176,-3.27,.045,.277,.045);
        put(rail,mid+dx,1.293,-3.513,.073,.046,.52);
      }
    }
    cabinet(kit,-12.8,-3.94,.583);
    cabinet(kit,10.5,-3.94,.583);
    // Downpipes follow the rear columns. Small clips, ridge ribs and rail
    // studs pick up highlights without adding local lights.
    for(const x of [-15.3,-5.1,5.1,15.3]){
      put(steel,x+.17,2.27,-4.63,.071,3.39,.071,pole);
      for(const y of [1.13,2.86,3.64])put(rail,x+.17,y,-4.63,.084,.057,.084,pole);
      put(steel,x+.17,3.92,-2.68,.102,.088,4.02);
      for(let j=0;j<3;j++)put(steel,x+.15+j*.41,3.961,-.693,.043,.19,.042);
    }
    for(let i=-29;i<=29;i++){
      put(roof,i*.71,4.247,-3,.058,.054,4.28);
      if(i%2===0)put(rail,i*.71,.317,-.323,.048,.048,.051);
    }
    for(const x of [-2.15,6.65]){
      put(stone,x,.718,-.77,.36,.24,.33);
      put(rail,x,.84,-.77,.32,.025,.25);
      for(const y of [2.78,4.91])put(rail,x,y,-.527,.062,.062,.037);
    }
    // Light box, cap and corner stanchions on the near lamp.
    put(steel,8,.14,11.48,.184,.39,.184,pole);
    for(const y of [.35,3.82,4.04,4.59])put(rail,8,y,11.48,.115,.042,.115,pole);
    put(steel,8,4.51,11.48,.53,.072,.49);
    put(roof,8,4.60,11.48,.41,.122,.39);
    put(amber,8,4.322,11.48,.316,.294,.31);
    put(steel,8,4.14,11.48,.431,.068,.398);
    for(const a of [-1,1])for(const b of [-1,1])put(steel,8+a*.157,4.34,11.48+b*.157,.023,.324,.022);
  }
  function bookstore(G,kit){
    const {T}=G,{put,steel,stone,rail,pole,emission,standard,wood,roof,cool,amber}=kit;
    const wall=standard('#485465',.71),brick=standard('#7b4937',.83),glazed=standard('#86a2a9',.25,.56);
    const rose=emission('#f3989e',.97),honey=emission('#ffac63',.74);
    const leaf=standard('#335d45',.49),leafTip=standard('#6d8456',.68);
    const z=-5.8;
    // Service pipe and louvred condenser boxes on the side walls.
    const fan=new T.CylinderGeometry(1,1,1,18).rotateZ(Math.PI/2);
    for(const side of [-1,1]){
      const edge=side<0?-5.9:6.4;
      for(const y of [2.23,5.93]){
        const x=edge-side*.23;
        put(wall,x,y,-2.24,.39,.81,1.37);
        put(steel,x-side*.213,y,-2.13,.031,.31,.31,fan);
        for(let j=-4;j<=4;j++)put(glazed,x-side*.244,y+j*.074,-2.23,.046,.025,1.15);
        for(const dz of [-.51,.51])put(steel,x,y-.43,-2.24+dz,.58,.053,.08);
      }
      for(const d of [-4.44,-.72,1.86]){
        const x=edge-side*.083;
        put(steel,x,3.89,d,.081,7.86,.081,pole);
        for(let j=0;j<6;j++)put(glazed,x,.54+j*1.33,d,.104,.047,.104,pole);
      }
      for(const y of [4.2,6,7.5]){
        const x=side<0?-8.2:8.7;
        // Recessed, split sash with a blind and a narrow guard rail.
        put(steel,x,y,2.562,.044,.68,.045);
        for(const dx of [-.736,.736])put(steel,x+dx,y,2.56,.048,.77,.07);
        for(let j=0;j<4;j++)put(steel,x,y+.31-j*.044,2.576,1.51,.017,.042);
        put(glazed,x,y-.19,2.70,1.57,.022,.026);
        for(let j=-4;j<=4;j++)put(steel,x+j*.184,y-.26,2.70,.017,.17,.017);
      }
      if(side>0){
        put(steel,edge-side*.405,6.94,1.22,.85,.078,.078);
        for(const y of [2.52,4.15,5.53,6.93])put(steel,edge-side*.36,y,1.19,.68,.09,.082);
        // The glyphs on the bookshop sign are hand-built strips of neon.
        const x=edge-side*.47;
        put(steel,x,4.92,1.23,.82,2.83,.28);
        const neon=rose;
        for(const dx of [-.354,.354])put(neon,x+dx,4.92,1.388,.022,2.72,.033);
        for(const y of [3.56,6.28])put(neon,x,y,1.388,.728,.024,.033);
        const openBook=4.88;
        for(const dir of [-1,1]){
          put(neon,x+dir*.22,openBook,1.41,.028,.352,.022);
          for(const dy of [-.175,.17])put(neon,x+dir*.108,openBook+dy,1.41,.245,.025,.024).rotation.z=dir*.31;
          put(neon,x+dir*.108,openBook-.25,1.41,.256,.016,.024).rotation.z=dir*.31;
          for(const y of [4.27,5.46])put(neon,x+dir*.1,y,1.41,.093,.018,.026);
        }
        put(neon,x,openBook-.064,1.41,.027,.379,.025);
        const star=(u,y,r)=>{
          put(neon,x+u,y,1.41,r*.77,.027,.021);
          put(neon,x+u,y,1.41,.024,r,.021);
        };
        star(0,5.84,.30);star(.175,5.99,.10);star(-.15,5.69,.13);
        for(let j=-1;j<=1;j++)put(neon,x+j*.127,3.92,1.41,.047,.13+.052*(2-Math.abs(j)),.018).rotation.z=-.14*j;
      }
      // Hanging enamel shades and caged lamps. Cover the cut in the wall at
      // the foot of the stairs with plants of different heights.
      for(const px of [side*3.54,side*5.18]){
        put(steel,px,3.222,-4.03,.024,.38,.024,pole);
        put(steel,px,2.96,-4.03,.176,.111,.176,pole);
        put(honey,px,2.78,-4.03,.113,.271,.113,pole);
        for(let k=0;k<4;k++)put(steel,px,2.647+k*.084,-4.03,.119,.01,.119,pole);
      }
      for(let j=0;j<3;j++){
        const px=side*(4.49+j*.48),pz=-4.21+j*.24,top=.61+.11*j;
        put(brick,px,(.092+top)*.5,pz,.225,top-.092,.225,pole);
        put(wood,px,top,pz,.249,.072,.249,pole);
        for(let k=0;k<11;k++){
          const a=k*2.4,span=.32+hash(17*k+j)*.65;
          const blade=put(k%3?leaf:leafTip,px+Math.cos(a)*span*.24,top+span*.34,pz+Math.sin(a)*span*.23,
            .075+.064*hash(k),span,.032);
          blade.rotation.order='YXZ';blade.rotation.y=-a;blade.rotation.z=-.48-.3*hash(k*.7+j);
        }
      }
    }
    // Full-width display ledge, angled books and a tiled approach.
    for(const mid of [-4.67,-2.42,2.54,4.75]){
      put(wood,mid,1.515,z-.41,1.91,.074,.61);
      for(let j=0;j<5;j++){
        const h=.22+hash(j+mid)*.24;
        const book=put([brick,wall,wood,glazed][j%4],mid-.66+j*.33,1.575+h*.48,z-.264,
          .206,h,.067);
        book.rotation.x=-.19;book.rotation.y=(hash(j+3.77*mid)-.5)*.4;
      }
      put(honey,mid,1.514,z-.096,1.85,.019,.027);
    }
    for(let i=0;i<3;i++)put(stone,.214,.162+i*.208,z+.81-i*.31,1.88,.205,.32);
    for(let j=0;j<16;j++){
      const px=(j-7.5)*.78;
      put(stone,px,.116,-1.08,.762,.051,.46);
      if(j%4===1){
        put(steel,px,.146,-1.08,.61,.012,.32);
        for(let k=0;k<9;k++)put(glazed,px-.256+k*.064,.159,-1.08,.021,.014,.27);
      }
    }
    // Two sagging spans terminate in brackets. Keep the main sightline to
    // the song board clear, including from the low camera.
    for(const j of [0,1]){
      const z=-1.4+.64*j;
      const cable=u=>7.8+j*.32-.67*(1-u*u)+u*.24;
      for(let k=0;k<16;k++){
        const a=k/8-1,b=a+.125,dy=cable(b)-cable(a),width=12.4/16;
        const segment=put(steel,-5.94+(k+.5)*width,(cable(a)+cable(b))*.5,z,Math.hypot(width,dy),.031,.032);
        segment.rotation.z=Math.atan2(dy,width);
      }
    }
    cabinet(kit,-5.26,-2.21,.092);
    groundContact(G,kit,[[.21,-5.01,3.25,1.61],[-5.1,-4.11,2.64,1.24],[5.1,-4.11,2.64,1.24],
      [-5.26,-2.14,1.82,1.36],[0,-5.65,14,1.42]]);
    // Shallow lettered fascia; make the books feel like part of the scene.
    const canvas=document.createElement('canvas');canvas.width=768;canvas.height=128;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#121922';ctx.fillRect(0,0,768,128);
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 70px "Microsoft YaHei",sans-serif';
    ctx.fillStyle='#ffce93';ctx.fillText('深 夜 书 店',384,64);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;G.textures.push(map);
    const sign=new T.Mesh(new T.PlaneGeometry(3.15,.523),new T.MeshBasicMaterial({map}));
    sign.position.set(.225,3.808,z+.136);G.world.add(sign);
  }

  function sky(ctx,tones,mix,color){
    const {blue,late}=tones,w=ctx.canvas.width,h=ctx.canvas.height;
    const gradient=ctx.createLinearGradient(0,0,0,h*.79);
    gradient.addColorStop(0,color.lerpColors(blue.zenith,late.zenith,mix).getStyle());
    gradient.addColorStop(1,color.lerpColors(blue.sky,late.sky,mix).getStyle());
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
    for(let i=0;i<33;i++){
      const x=w*hash(i*4+6.4),y=h*(.07+hash(i*4+6.97)*.44),r=h*(.08+hash(i+14)*.24);
      ctx.save();ctx.translate(x,y);ctx.scale(2.2,.41);
      const bank=ctx.createRadialGradient(0,0,0,0,0,r);
      bank.addColorStop(0,i%4?'#0b162f4c':'#718aaf31');bank.addColorStop(1,'#29384900');
      ctx.fillStyle=bank;ctx.fillRect(-r,-r,r*2,r*2);ctx.restore();
    }
    for(let j=0;j<2;j++){
      const x=w*(j?.75:.21),y=h*.337,r=h*.41;
      const haze=ctx.createRadialGradient(x,y,.1,x,y,r);
      haze.addColorStop(0,j?'#ce728934':'#5897be47');haze.addColorStop(1,'#31537e00');
      ctx.fillStyle=haze;ctx.fillRect(x-r,y-r,r*2,r*2);
    }
  }
  window.NightwalkDistrict={district,station,bookstore,sky};
})();

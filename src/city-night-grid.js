/* Artistic lights for the existing Midtown excerpt. Locations of the light
   strips come from the breaks between blocks in midtown.bin, in metres.
   They do not represent a live traffic feed or surveyed lamp locations. */
(function(root){
  'use strict';
  const heading=29*Math.PI/180,c=Math.cos(heading),s=Math.sin(heading);
  const avenues=[-997,-723,-449,-174,137,292,448,604,759,977];
  const streets=[-1183,-1108,-1034,-955,-870,-786,-708,-629,-551,-472,-394,-315,-237,-159,-80,5,89,168,246,325,403,482,560,645,730,810,889,969,1048,1128];
  const position=(u,v)=>[u*c+v*s,.11,u*s-v*c];
  const chance=n=>{const r=Math.sin(n*39.718+3.855)*45321.764;return r-Math.floor(r);};
  function trafficStrips(){
    const vertices=[],lanes=[],indices=[];
    for(const axis of [0,1]){
      const centers=axis?streets:avenues;
      centers.forEach((offset,i)=>{
        const half=axis?([-870,5,645].includes(offset)?14.4:8.1):[292,604].includes(offset)?10.5:14.3;
        const run=axis?1080:1190,seed=chance(i+axis*53),first=vertices.length/3;
        for(const along of [-run,run])for(const across of [-half,half]){
          vertices.push(...(axis?position(along,offset+across):position(offset+across,along)));
          lanes.push(along,across/half,seed,half);
        }
        indices.push(first,first+1,first+2,first+1,first+3,first+2);
      });
    }
    return {vertices,lanes,indices};
  }
  // An in-circle on a flat triangle is guaranteed to be supported by that
  // face. L-shaped footprints and setbacks cannot leave floating equipment.
  function roofPads(vertices,buildings){
    const pads=[];
    for(let id=0;id<buildings.length;id++){
      const {offset,count,max}=buildings[id];
      if(max[1]<24||chance(id*7)<.37)continue;
      let best=null,radius=2.35;
      for(let j=offset*9;j<(offset+count)*9;j+=27){
        const y=vertices[j+1];
        if(y<max[1]*.76||vertices[j+4]<.997||
           Math.abs(vertices[j+10]-y)>.028||Math.abs(vertices[j+19]-y)>.028)continue;
        const ax=vertices[j],az=vertices[j+2],bx=vertices[j+9],bz=vertices[j+11],cx=vertices[j+18],cz=vertices[j+20];
        const a=Math.hypot(bx-cx,bz-cz),b=Math.hypot(ax-cx,az-cz),d=Math.hypot(ax-bx,az-bz),length=a+b+d;
        const r=Math.abs((bx-ax)*(cz-az)-(bz-az)*(cx-ax))/length;
        if(!(r>radius))continue;
        best={id,j,x:(a*ax+b*bx+d*cx)/length,y,z:(a*az+b*bz+d*cz)/length,r};
        radius=r;
      }
      if(best)pads.push(best);
    }
    return pads.sort((a,b)=>b.y-a.y).slice(0,520);
  }
  function equipment(G,pads){
    const T=G.T,parts=[],radios=[];
    for(const {id,x,y,z,r}of pads){
      const size=Math.min(r,6.6),height=1.35+chance(id+37)*2.65;
      const part=(u,v,h,w,l,d,color)=>parts.push([x+c*u+s*v,y+h,z+s*u-c*v,w,l,d,color]);
      const paint=chance(id)>.58?0x879193:0x717985;
      part(0,0,.225,size*1.53,.52,size*1.03,0x252a35);
      part(0,.04*size,(height+.46)*.5,size*1.26,height-.36,size*.81,paint);
      part(0,.04*size,height+.12,size*1.32,.24,size*.86,0xaab0b5);
      for(const side of [-1,1]){
        part(side*size*.318,0,height+.255,size*.43,.17,size*.54,0x394550);
        part(side*size*.318,0,height+.38,size*.32,.12,size*.36,0x142133);
      }
      if(y>107&&chance(id+922)>.47){
        const mast=3+chance(id*3)*6.2;
        part(0,0,height+mast*.5,.46,mast,.46,0x3f4755);
        part(0,0,height+mast*.78,1.61,.24,.26,0x7d8688);
        radios.push([x,y+height+mast,z]);
      }
    }
    const inst=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
      new T.MeshStandardMaterial({roughness:.69,metalness:.27}),parts.length);
    const model=new T.Object3D(),color=new T.Color();
    model.rotation.y=-heading;
    parts.forEach(([x,y,z,w,h,d,tint],i)=>{
      model.position.set(x,y,z);model.scale.set(w,h,d);model.updateMatrix();
      inst.setMatrixAt(i,model.matrix);inst.setColorAt(i,color.setHex(tint));
    });
    inst.castShadow=inst.receiveShadow=true;
    inst.computeBoundingSphere();G.world.add(inst);
    if(radios.length){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(radios.flat(),3));
      const lamps=new T.PointsMaterial({color:'#ff6035',size:5.5,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
      G.cityMarkers=lamps;G.world.add(new T.Points(geo,lamps));
    }
    return {roofs:pads.length,equipment:parts.length,markers:radios.length};
  }
  // Artistic extension beyond the measured LoD2 excerpt. Work in avenue
  // coordinates. Measured blocks stop inside ±1516 m on this axis, leaving
  // room for a quay on both sides. Do not alter IDs, heights or picking.
  const nearBank=1580,farBank=2410;
  const paletteShader=`
    uniform vec3 cityWindow,cityGlass,cityHorizon,cityZenith;
        uniform float cityCrest;
    uniform vec4 rail;
    uniform vec3 railPosition;`;
  function railHead(phase){
    const t=.5+Math.sin(Math.asin(Math.min(1,Math.max(-1,2*phase-1)))/3);
    return -530+763*t+456*t**4;
  }
  function shoreline(){
    const blocks=[];
    let i=1;
    for(let u=-4704;u<=4704;u+=64){
      if(Math.abs(u)>nearBank-42&&Math.abs(u)<farBank+42)continue;
      for(let v=-4800;v<4800;v+=76){
        const [x,,z]=position(u+12*(chance(i*.43)-.5),v+15*(chance(i*.75)-.5));
        if(Math.abs(x)<1172&&Math.abs(z)<1279)continue;
        if(Math.hypot(x,z)>5080)continue;
        const seed=i++*9;
        if(chance(seed)<(.10+.27*(Math.abs(u)>3660)))continue;
        const river=Math.abs(u)>farBank;
        const peak=.42+.58*Math.pow(.5+.5*Math.cos(v*.0041-u*.0019),2.);
        // Preserve the measured silhouette. Small warehouses and low quay
        // buildings leave sight lines between the river and the real towers.
        const height=river?13+chance(seed+2)*26+256*Math.pow(chance(seed+3),9.3)*peak:
          6+chance(seed+2)*13+24*Math.pow(chance(seed+3),7.3);
        blocks.push([x,z,27+chance(seed+1)*32,height,32+chance(seed+4)*28]);
      }
    }
    return blocks;
  }
  function waterfront(G,projection){
    const T=G.T,lights=G.cityLightUniforms;
    const uniforms={night:lights.night,travel:lights.travel,seconds:lights.traffic,lyricTint:lights.lyricTint,
      sky:{value:G.world.background},...G.lampField};
    const common=`
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec4 travel;
      uniform float night,seconds;
      uniform vec3 sky,lyricTint;
      varying vec3 at;
      float hash(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
      }
      float noise(vec2 q){
        vec2 p=floor(q),f=fract(q);f=f*f*(3.-2.*f);
        return mix(mix(hash(p),hash(p+vec2(1,0)),f.x),mix(hash(p+vec2(0,1)),hash(p+1.),f.x),f.y);
      }
      vec2 street(vec3 p){return vec2(dot(p.xz,vec2(.87462,.48481)),dot(p.xz,vec2(.48481,-.87462)));}
      ${projection}
      vec3 skyline(float dark) {
        return mix(sky*.93+vec3(.10,.074,.056),mix(cityHorizon,cityZenith,.22)*.18,dark);
      }
      vec3 skyRadiance(vec3 dir,float dark) {
        vec2 skyUV=vec2(atan(dir.z,dir.x),asin(dir.y));
        float copper=smoothstep(.128,.47,cityHorizon.r-cityHorizon.b);
        float horizon=exp(-abs(dir.y-.006)*15.7);
        float apricot=exp(-abs(dir.y+.006)*27.);
        vec3 after=mix(cityHorizon*.34,vec3(.58,.224,.136),copper);
        vec3 dusk=mix(cityZenith*.27,vec3(.034,.007,.014),copper);
        vec3 nightSky=mix(dusk,after,.74*horizon);
        nightSky+=after*(.43*apricot+.04*horizon);
        float sideLight=mix(.65,.07,smoothstep(.03,.95,rail.y));
        float gleam=exp(-abs(skyUV.x-sideLight)*3.5);
        nightSky+=after*gleam*(.094+.28*cityCrest)*horizon;
        vec2 q=vec2(skyUV.x*4.8,skyUV.y*33.)-vec2(.054,.008)*(travel.z+.18*travel.w);
        q.y+=1.15*noise(vec2(q.x*.61,1.))+.08*q.x;
        float base=noise(q*.48)*.54+noise(q)*.26+noise(q*2.3)*.15+noise(q*6.)*.05;
        float leaf=smoothstep(.32,.69,base);
        nightSky*=1.-.47*leaf;
        nightSky+=after*(.051+.067*gleam)*smoothstep(.42,.54,base)*(1.-smoothstep(.54,.63,base))*horizon;
        vec3 daylight=sky*(.59+.16*(1.-leaf))+vec3(.36,.18,.096)*horizon;
        return mix(daylight,nightSky,dark);
      }
      vec3 projectLights(vec3 light){
        vec2 line=projectedInk(at);
        return light*(1.-.40*line.y)+line.x*scriptTint(line,lyricTint)*.82;
      }
      void main(){
        #include <logdepthbuf_fragment>
        float dark=smoothstep(.02,.91,night);
      `;
    const end=`
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
    function material(fragment,side=T.FrontSide){
      return new T.ShaderMaterial({side,uniforms,vertexShader:`
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 at;
        flat varying vec3 face;
        flat varying float seed;
        void main(){
          vec4 world=vec4(position,1.);
          face=normal;
          seed=0.;
          #ifdef USE_INSTANCING
            world=instanceMatrix*world;
            seed=instanceMatrix[0][0];
          #endif
          world=modelMatrix*world;
          at=world.xyz;
          gl_Position=projectionMatrix*viewMatrix*world;
          #include <logdepthbuf_vertex>
        }`,fragmentShader:'flat varying vec3 face;flat varying float seed;\n'+common+fragment+end});
    }
    // The local line runs along the quay. The express line crosses
    // open water between the measured city and the opposite shore.
    function span(river) {
      const start=river?-1118:-1180,end=-start;
      const d=river?.071:0,e=river?-Math.sqrt(1.-d*d):1;
      const anchor=position(river?-1622:-1708,-350);
      const direction=position(d,e);
      const line=new T.Group();
      line.position.set(anchor[0],0,anchor[2]);
      line.rotation.y=-Math.atan2(direction[2],direction[0]);G.world.add(line);
      const floor=river?29:15,step=river?124:60;
      const support=[],coach=[];
      function box(x,y,z,w,h,t,angle=0){support.push([x,y,z,w,h,t,angle]);}
      box(0,floor-2,0,2*end,4,river?18:11);
      for(const edge of [-1,1]){
        box(0,floor+.18,edge*2,2*end,.36,.32);
        box(0,floor-.4,edge*(river?9:5.5),2*end,.64,.58);
      }
      for(let x=start;x<=end;x+=step){
        box(x,floor*.5,0,river?8:3,floor,river?13:4);
        box(x,floor-5,0,river?14:7,3,river?18:11);
        for(const side of [-1,1]){
          const z=side*(river?7:5);
          box(x,floor+5,z,1.1,10,1.1);
          if(!river||x+step>end)continue;
          box(x+step*.5,floor+15,z,step,1.25,1.3);
          for(let j=0;j<6;j++){
            const q=step/6;
            box(x+(j+.5)*q,floor+7.5,z,Math.hypot(q,15),1.24,1.2,(j%2?-1:1)*Math.atan2(15,q));
          }
        }
      }
      const fixtures=material(`
        float h=at.y-${floor}.;
        vec3 color=mix(vec3(.19,.16,.16),vec3(.042,.024,.021),dark);
        color+=cityWindow*night*(.02+.12*rail.w)*(1.-smoothstep(.27,.71,abs(h+.4)));
        color+=cityHorizon*(.048+.14*rail.y)*step(10.,h);
        color=projectLights(color);
      `);
      function batch(data,shader){
        const mesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),shader,data.length),o=new T.Object3D();
        data.forEach(([x,y,z,w,h,t,a],i)=>{
          o.position.set(x,y,z);o.rotation.z=a||0;o.scale.set(w,h,t);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);
        });
        mesh.computeBoundingSphere();line.add(mesh);return mesh;
      }
      batch(support,fixtures);
      for(let i=0;i<12;i++){
        coach.push([-13.5-i*27,floor+4.6,0,25,7.2,6],[-13.5-i*27,floor+8.4,0,22,.7,4.4]);
      }
      const train=batch(coach,material(`
        vec2 lane=street(at);
        float offset=${river?'dot(lane-vec2(-1622.,-350.),vec2(.071,-.997476))':'lane.y+350.'};
        float h=at.y-${floor}.;
        float phase=${river?'rail.y':'rail.x'};
        float x=(${river?'railPosition.y':'railPosition.x'})-offset;
        float wall=min(smoothstep(3.,3.6,h),1.-smoothstep(5.96,6.7,h));
        float windowGrid=1.-smoothstep(.21,.34,abs(fract(x/4.5)-.5));
        float car=hash(vec2(floor(x/27.),22.));
        float lights=(.2+.8*railPosition.z)*smoothstep(.015,.13,phase)*(1.-smoothstep(.94,1.,phase));
        vec3 color=mix(vec3(.27,.27,.25),vec3(.042,.02,.019),dark);
        color+=lights*cityWindow*(.006+wall*(.026+(.39+.76*car)*windowGrid)+.03*step(7.8,h));
        color+=lights*cityHorizon*.36*(1.-smoothstep(.18,.58,abs(h-1.93)));
        color+=lights*cityWindow*4.*(1.-smoothstep(1.,4.,x));
        color=projectLights(color);
      `));
      return (phase,x)=>{
        train.visible=phase>0&&phase<1;
        train.position.x=x;
      };
    }
    const inbound=span(false),crossing=span(true);
    G.railway={move:(r,head=G.lampField.railPosition.value)=>{inbound(r.travel||0,head.x);crossing(r.encore||0,head.y);}};
    G.railway.move({});
    // A single clipped sky dome supplies the horizon at low pitch.
    const dome=new T.Mesh(new T.SphereGeometry(6520,56,22),material(`
      vec3 dir=normalize(at-cameraPosition);
      vec3 color=skyRadiance(dir,dark);
      vec2 skyUV=vec2(atan(dir.z,dir.x),asin(dir.y));
      vec2 star=skyUV*245.;
      float stars=smoothstep(.985,.9999,hash(floor(star)))*(1.-smoothstep(.035,.31,length(fract(star)-.5)));
      color+=stars*dark*.036*smoothstep(.042,.20,dir.y);
      vec2 moon=skyUV-vec2(-.002,.248);
      float radius=length(moon);
      float disk=(1.-smoothstep(.0127,.0139,radius))*smoothstep(.014,.015,length(moon-vec2(.006,.005)));
      color+=dark*vec3(1.,.95,.93)*(disk*.89+.062*exp(-radius*68.));
      color=projectLights(color);
    `,T.BackSide));
    // Keep the dome centred on the eye so the far clip plane cannot cut
    // through the opposite sector of the sky during a waterfront flight.
    dome.renderOrder=-1000;dome.material.depthWrite=false;
    G.cityDome=dome;G.world.add(dome);
    const blocks=shoreline();
    const backdrop=new T.InstancedMesh(new T.BoxGeometry(1,1,1),material(`
      vec2 p=street(at);
      vec2 grid=vec2(dot(p,vec2(face.z,face.x)),at.y)/vec2(4.,4.3);
      vec2 aa=fwidth(grid);
      float floorPower=hash(vec2(floor(grid.y),seed));
      float light=hash(vec2(floor(grid.x),floor(grid.y))+seed);
      float distanceFade=smoothstep(3410.,5980.,length(cameraPosition-at));
      vec3 warm=mix(cityWindow,cityGlass,smoothstep(.32,.83,fract(seed)));
      float side=.56+.24*face.x+.19*face.y;
      float squares=fixture(grid,.29)*(1.-abs(face.y));
      float occupancy=mix((.11+.43*floorPower)*smoothstep(.42,.94,light),
        .046+.066*floorPower,smoothstep(.19,1.46,max(aa.x,aa.y)));
      float occlusion=mix(.27,1.,smoothstep(0.,70.,at.y));
      vec3 color=mix(vec3(.28,.32,.39),cityZenith*.18+cityGlass*.019,dark)*side;
      color+=warm*squares*occupancy*night*.44;
      float landing=smoothstep(.42,.82,light*.6+floorPower*.4);
      float spread=smoothstep(.07+.41*fract(seed),.77+.18*fract(seed),cityCrest);
      color+=spread*squares*(.012+.24*landing)*mix(cityHorizon,cityWindow,fract(seed))*night;
      color*=occlusion;
      if(distanceFade>0.)color=mix(color,skyRadiance(normalize(at-cameraPosition),dark),distanceFade);
      color=projectLights(color);
    `),blocks.length);
    const dummy=new T.Object3D();
    dummy.rotation.y=-heading;
    for(let i=0;i<blocks.length;i++){
      const [x,z,w,h,d]=blocks[i];
      dummy.position.set(x,h*.5,z);dummy.scale.set(w,h,d);dummy.updateMatrix();
      backdrop.setMatrixAt(i,dummy.matrix);
    }
    backdrop.computeBoundingSphere();G.world.add(backdrop);
    // Project the far-bank light row onto the river with a reflected
    // view ray. Broken highlights travel along wave crests, never the UI.
    const water=new T.Mesh(new T.PlaneGeometry(13000,13000),material(`
      vec2 p=street(at);
      float u=abs(p.x),v=p.y;
      // Distance on the water plane covered by a pixel. Fade unresolved
      // capillaries before they can strobe in a low, moving camera.
      float footprint=fwidth(u)+.12*fwidth(v);
      if(u<${nearBank}.&&abs(at.x)<1134.&&abs(at.z)<1245.)discard;
      float shore=min(u-${nearBank}.,${farBank}.-u);
      float along=fract(p.y*.027);
      float bank=exp(-abs(shore)*.058);
      float speck=1.-smoothstep(.04,.27,abs(along-.5));
      float streetLamp=.23+.77*hash(vec2(floor(v*.027),sign(p.x)));
      vec3 lamps=cityWindow*(speck*.84+.069)*streetLamp*bank;
      vec3 color=mix(vec3(.125,.132,.14),cityZenith*.13,dark);
      if(shore>0.){
        vec2 look=p-street(cameraPosition);
        float direction=sign(look.x*p.x);
        float distanceToEdge=direction>0.?${farBank}.-u:u-${nearBank}.;
        float ray=v+look.y*distanceToEdge/max(140.,abs(look.x));
        float current=seconds*.31+travel.x*.62+travel.w*.24;
        float wind=seconds*.54+travel.z*1.2+travel.w*.43;
        // Surface normals in the street frame. Long horizontal sweeps
        // break into shorter specular marks as they approach the eye.
        // Current and wind turn the short ripples across the reflected shore.
        // Changing their slope leaves the sky, bridge and lamp powers alone.
        float crossSea=sin(v*.012+u*.028-current*.6);
        float shear=waterWind.x*(.66+.53*crossSea);
        float swell=noise(vec2(u*.26-current+shear,v*.017+.39*waterWind.y));
        float ripple=noise(vec2(u*1.1-wind-.83*waterWind.z,v*.046+.8*swell));
        float wave=noise(vec2(u*2.73+current,v*.143+1.91*ripple));
        float fine=1.-smoothstep(.35,2.7,footprint);
        wave=mix(.5,wave,fine);
        ripple=mix(.5,ripple,.28+.72*(1.-smoothstep(1.,7.,footprint)));
        float caustic=.51*swell+.34*ripple+.15*wave;
        float shimmer=smoothstep(.47,.79,caustic);
        float reach=distanceToEdge*.0024;
        float du=(swell-.5)*42.+(wave-.5)*37.+(ripple-.5)*(39.+65.*reach);
        du+=crossSea*waterWind.y*24.+(wave-.5)*31.*waterWind.z;
        float reflected=(ray+du)*.019;
        float column=floor(reflected);
        float neighbor=column+sign(fract(reflected)-.5);
        float feather=.5*(1.-smoothstep(.0,.26,abs(fract(reflected+.5)-.5)));
        float profile=mix(hash(vec2(column,sign(p.x))),hash(vec2(neighbor,sign(p.x))),feather);
        float broken=pow(.5-.5*cos(reflected*6.283),3.5);
        float laneGlow=pow(profile,2.25)*(.34+.66*broken);
        float hue=mix(hash(vec2(column,1.8)),hash(vec2(neighbor,1.8)),feather);
        vec3 silver=vec3(.19,.25,.35);
        vec3 reflection=mix(silver,cityWindow,smoothstep(.18,.49,hue));
        float building=mix(hash(vec2(floor(column*.27),.53)),hash(vec2(floor(neighbor*.27),.53)),feather);
        float streak=exp(-reach*(.69+2.6*building));
        vec3 skyInk=mix(cityZenith*.126,vec3(.014,.021,.036),.56);
        vec3 band=mix(cityHorizon,silver,smoothstep(-700.,670.,ray));
        vec3 riverSky=mix(sky*.33,skyInk,dark);
        color=riverSky*(.22+.68*caustic)+band*(.006+.016*shimmer);
        float suite=.32+.64*smoothstep(.01,.86,cityCrest)*(.34+.91*building);
        float path=smoothstep(.32,.77,caustic+.032*crossSea);
        float tallThroat=exp(-reach*(.58+1.46*building));
        color+=night*reflection*(laneGlow*streak*(.043+shimmer*.54)*suite
          +(.019+.032*cityCrest)*path*tallThroat*profile*profile);
        color+=night*band*pow(swell,3.)*.009;
        color+=night*mix(cityGlass,cityWindow,profile)*pow(smoothstep(.43,.75,caustic),4.)
          *(.007+.049*pow(building,5.))*streak;
        if(p.x<0.){
          vec2 relative=p-vec2(-1622.,-350.);
          float span=dot(relative,vec2(.071,-.997476));
          float side=dot(relative,vec2(-.997476,-.071));
          float dx=railPosition.y-span;
          float train=smoothstep(-45.,30.,dx)*(1.-smoothstep(295.,369.,dx));
          float gap=smoothstep(.034,.09,abs(fract((span+1118.)/124.+.5)-.5));
          float ribbon=exp(-abs(side-104.+du)*.013);
          color+=cityWindow*gap*ribbon*(.002+train*.25*rail.y+.014*rail.w)*shimmer*night;
          float local=railPosition.x-v-350.;
          float windows=smoothstep(-12.,15.,local)*(1.-smoothstep(308.,355.,local));
          float post=smoothstep(.04,.11,abs(fract((v+1530.)/60.+.5)-.5));
          color+=cityWindow*post*exp(-abs(u-1802.+du)*.009)*
            (.003+windows*.21*smoothstep(.0,.12,rail.x))*shimmer*night;
        }
        // Two opposing ferry routes in river coordinates. Reflections break
        // on the wake. The bow, cabin light and foam travel as a single hull.
        float lane=step(1995.,u),route=mix(1.,-1.,lane);
        float across=abs(u-mix(1818.,2190.,lane));
        float ferry=seconds*(7.+lane*2.)+travel.x*6.+travel.w*4.;
        float alongBoat=mod(v*route-ferry+972.+lane*941.,1620.)-810.;
        float wake=exp(-abs(across+alongBoat*(.27+.056*shear))*.18)*smoothstep(0.,40.,-alongBoat)*(1.-smoothstep(45.,216.,-alongBoat));
        float cabin=1.-smoothstep(.45,1.,length(vec2(across*.34,alongBoat*.18)));
        color=mix(color,cityGlass*.23,wake*(.20+.55*wave));
        color+=night*cityWindow*(cabin*.31+exp(-.038*across-.194*abs(alongBoat))*ripple*.117);
      }
      color+=night*lamps*.21;
      float fade=smoothstep(3500.,5840.,length(cameraPosition-at));
      if(fade>0.)color=mix(color,skyRadiance(normalize(at-cameraPosition),dark),fade);
      color=projectLights(color);
    `));
    water.rotation.x=-Math.PI/2;water.position.y=.015;G.world.add(water);
    return blocks.length;
  }
  function build(G,vertices,buildings,projection){
    const T=G.T,grid=trafficStrips(),geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(grid.vertices,3));
    geo.setAttribute('lane',new T.Float32BufferAttribute(grid.lanes,4));
    geo.setIndex(grid.indices);
    // Light is projected onto the streets. The depth buffer of the real city
    // hides the projection at overpasses, enclosed blocks and towers.
    const streams=new T.ShaderMaterial({
      uniforms:{cityCrest:G.lampField.cityCrest,night:G.cityLightUniforms.night,seconds:G.cityLightUniforms.traffic,travel:G.cityLightUniforms.travel,cityGlass:G.lampField.cityGlass,cityWindow:G.lampField.cityWindow},
      vertexShader:`
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec4 lane;
        varying vec4 vLane;
        flat varying float laneSeed;
        void main(){
          vLane=lane;
          laneSeed=lane.z;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader:`
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float seconds,night;uniform vec4 travel;
        ${paletteShader}
        varying vec4 vLane;
        flat varying float laneSeed;
        float hash(float x){return fract(sin(x*19.183+3.1)*7429.37);}
        void main(){
          #include <logdepthbuf_fragment>
          float x=vLane.x,y=vLane.y,seed=laneSeed,side=sign(y);
          float road=1.-smoothstep(.69,1.,abs(y));
          float curb=abs(abs(y)-.69)*vLane.w;
          float cell=x/31.+seed*7.+.27*side;
          float lamp=abs(fract(cell)-.5)*31.;
          float power=.34+.66*hash(floor(cell)+seed*113.);
          vec3 glow=mix(cityWindow,cityGlass,smoothstep(.31,.91,seed));
          float pool=exp(-(.016*lamp*lamp+.025*curb*curb));
          vec3 light=glow*(.058*road+power*(pool*.197+exp(-.72*(lamp*lamp+curb*curb))*.43));
          float parade=smoothstep(.047+.25*seed,.69+.2*power,cityCrest);
          light+=glow*parade*(power*.45*pool+.18*exp(-1.8*curb)*road);
          float stride=34.+seed*26.;
          float metres=seconds*(5.1+seed*4.9)+travel.x*(6.+seed*9.)+travel.w*(5.-seed*4.);
          float convoy=(x*side-metres)/stride+seed*234.33;
          float along=(fract(convoy)-.5)*stride;
          float occupied=hash(floor(convoy)+side*13.+seed);
          float d=(abs(y)-(.213+.17*occupied))*vLane.w;
          float pixel=clamp(fwidth(x),.38,3.4);
          float head=exp(-abs(along)*.54-.61*d*d/pixel);
          float tail=exp(-abs(along+4.)*.53-.74*d*d/pixel);
          vec3 streak=side>0.?vec3(1.,.89,.65):vec3(1.,.16,.048);
          float beam=exp(-abs(along-5.)*.22-.16*d*d/pixel);
          light+=streak*(head*1.26+tail*.51+beam*.18)*smoothstep(.21,.53,occupied);
          float fade=(1.-smoothstep(.83,1.,abs(y)))*(1.-smoothstep(993.,1080.,abs(x))*.94);
          gl_FragColor=vec4(light*fade*clamp(night,0.,1.35),1.);
        }`,
      transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false
    });
    streams.forceSinglePass=true;
    G.world.add(new T.Mesh(geo,streams));
    const pads=roofPads(vertices,buildings);
    return {...equipment(G,pads),roads:grid.indices.length/6,backdrop:waterfront(G,projection)};
  }
  const kit={build,railHead,roofPads,trafficStrips,shoreline,nearBank,farBank,paletteShader};
  if(typeof module==='object'&&module.exports)module.exports=kit;
  else root.CityNightGrid=kit;
})(typeof window==='object'?window:globalThis);

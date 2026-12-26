/* Last train platform. The sign, lights and their reflections share the same scene. */
(() => {
  'use strict';
  const {clamp,smooth}=NarrativeCore;
  const lamps=[
    [-8,-3.88,'#ffc28c',39],[-1,-1.65,'#ffcb99',32],
    [6.1,-1.65,'#ffc594',32],[16,-1.65,'#adcfff',26],[8,11.48,'#ffd1a0',22]
  ];
  const bookLights=[
    [-4,-4.15,'#8debd7',19],[3,-4.15,'#ffc694',20],[8,-4.15,'#d58acb',24],
    [-6.7,4.45,'#72a7c3',18],[7.2,4.45,'#b798a7',18]
  ];
  const lighting={
    blue:{sky:'#40556b',zenith:'#121627',fog:'#203044',fill:'#acc6dc',bounce:'#76514a',sun:'#adcfea',haze:'#52667a',intensity:.85,density:.023},
    late:{sky:'#3d374d',zenith:'#110f20',fog:'#2c2734',fill:'#9ba7c5',bounce:'#985539',sun:'#af8c78',haze:'#544452',intensity:.68,density:.027}
  };
  const rainCapacity=[430,1050,1800];
  // A single local point cloud per sign, also seen by the wet-street camera.
  // On the platform water slides down the enamel before falling into the
  // station. In the alley warm flecks rise out of the painted tube.
  function signParticles(T,sign,panel){
    const geometry=new T.BufferGeometry();
    const positions=new T.BufferAttribute(new Float32Array(384*3),3).setUsage(T.DynamicDrawUsage);
    const timing=new T.BufferAttribute(new Float32Array(384*2),2).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position',positions);geometry.setAttribute('timing',timing);
    geometry.setDrawRange(0,0);
    const material=new T.ShaderMaterial({
      uniforms:panel.uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`
        attribute vec2 timing;
        uniform float time,street,handoff;
        uniform vec4 phrase;
        uniform vec3 groove;
        varying vec3 tint;
        varying float body,stretch;
        void main(){
          float seed=timing.y;
          float age=time-timing.x*phrase.x-.096*seed;
          float q=clamp(age/(.47+seed*.27+.27*phrase.y),0.,1.);
          float lift=phrase.y;
          vec3 p=position;
          if(street>.5){
            p.x+=q*(seed-.5)*.68+q*.14*sin(4.*q+6.28*seed)+.14*groove.y*q;
            p.y+=q*(.28+.51*lift+.32*seed);
            p.z+=q*(.5+.57*seed);
            tint=mix(vec3(1.,.26,.11),vec3(1.,.83,.35),seed);
            stretch=1.;
          }else{
            float slide=q*q*(1.52+1.31*lift);
            p.x+=sin(3.*q+23.*seed)*.028*q;
            p.y-=slide;
            float detached=max(0.,-1.1-p.y);
            p.z+=detached*.34;
            p.x+=detached*(.07+.15*groove.z);
            tint=mix(vec3(.42,.74,1.),vec3(1.,.78,.36),seed);
            stretch=1.3+q*2.1;
          }
          body=smoothstep(0.,.10,q)*(1.-smoothstep(.44,1.,q))*handoff;
          body*=mix(phrase.w,1.,street)*(.42+.67*lift);
          vec4 mv=modelViewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*mv;
          gl_PointSize=clamp((.12+.077*seed+.045*lift)*phrase.z/max(.1,-mv.z),3.,19.);
        }`,
      fragmentShader:`
        varying vec3 tint;varying float body,stretch;
        void main(){
          vec2 uv=(gl_PointCoord-.5)*vec2(stretch,1.);
          float radius=dot(uv,uv);
          float a=(exp(-radius*55.)+.19*exp(-radius*15.))*body;
          gl_FragColor=vec4(tint,a);
        }`
    });
    const motes=new T.Points(geometry,material);
    motes.frustumCulled=false;sign.add(motes);
    return {motes,load(anchors,height,street){
      let count=0;
      for(const a of anchors){
        for(let k=0;k<4;k++){
          const seed=NarrativeCore.hash(count*3.76+1);
          positions.setXYZ(count,((a.x+a.span*(seed-.5)*.77)/1536-.5)*9.2,
            (.5-(a.y+height*(street?-.33:.33))/480)*2.27,.044);
          timing.setXY(count,a.from+(a.to-a.from)*.18*k,seed);
          count++;
        }
      }
      geometry.setDrawRange(0,count);timing.needsUpdate=positions.needsUpdate=true;
    }};
  }
  function rainfall(G,alley){
    const {T,world}=G,count=rainCapacity.at(-1);
    const positions=new Float32Array(count*6),colors=new Float32Array(count*8);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
    geometry.setAttribute('color',new T.BufferAttribute(colors,4).setUsage(T.DynamicDrawUsage));
    const mesh=new T.LineSegments(geometry,new T.LineBasicMaterial({
      vertexColors:true,transparent:true,opacity:.68,depthWrite:false
    }));
    mesh.frustumCulled=false;mesh.layers.set(1);world.add(mesh);
    const hash=NarrativeCore.hash;
    const drops=Array.from({length:count},(_,i)=>({
      seed:i*17.31+13,x:0,z:0,phase:hash(i*9+1),
      speed:5+hash(i*9+2)*7,drift:0,tail:.023+hash(i*9+3)**1.7*.047,
      phaseWind:hash(i*9+4)*Math.PI*2,roof:i%11===0,cycle:-1
    }));
    const dot=document.createElement('canvas');
    dot.width=dot.height=24;
    const dotCtx=dot.getContext('2d'),profile=dotCtx.createRadialGradient(12,12,0,12,12,12);
    profile.addColorStop(0,'rgba(255,255,255,1)');
    profile.addColorStop(.35,'rgba(255,255,255,.62)');
    profile.addColorStop(1,'rgba(255,255,255,0)');
    dotCtx.fillStyle=profile;dotCtx.fillRect(0,0,24,24);
    const sprite=new T.CanvasTexture(dot);G.textures.push(sprite);
    const splashGeometry=new T.BufferGeometry(),splashPositions=new Float32Array(480*3);
    splashGeometry.setAttribute('position',new T.BufferAttribute(splashPositions,3).setUsage(T.DynamicDrawUsage));
    const splash=new T.Points(splashGeometry,new T.PointsMaterial({
      color:'#d7d2c2',map:sprite,size:.073,transparent:true,opacity:.64,depthWrite:false
    }));
    splash.frustumCulled=false;splash.layers.set(1);world.add(splash);
    return {mesh,positions,colors,drops,splash,splashPositions,alley,lights:alley?bookLights:lamps};
  }

  function updateRain(rain,t,weather,enabled,quality,trainNose,trainLight,crosswind,crest){
    if(rain.time===t&&rain.weather===weather&&rain.enabled===enabled&&rain.quality===quality&&rain.trainNose===trainNose&&rain.trainLight===trainLight&&rain.crest===crest&&rain.crosswind===crosswind)return;
    Object.assign(rain,{time:t,weather,enabled,quality,trainNose,trainLight,crest,crosswind});
    const {mesh,positions,colors,drops,splash,splashPositions}=rain;
    mesh.visible=splash.visible=enabled&&weather>0;
    if(!mesh.visible){rain.count=rain.impacts=rain.lit=0;return;}
    const capacity=rainCapacity[quality]??rainCapacity[1];
    const count=Math.min(capacity,Math.round(capacity*.74*weather));
    const hash=NarrativeCore.hash;
    const wind=NightwalkRain.wind(t)+crosswind;
    let spray=0,lit=0;
    for(let i=0;i<count;i++){
      const d=NightwalkRain.sample(drops[i],t,rain.alley,hash,wind);
      // Wind bends the path but dies out at the splash point.
      const y=d.worldY,z=d.z,fall=(y-d.floor)/(d.roof?(rain.alley?3.27:3.43):11.2);
      const x=d.worldX-crosswind*(1-fall)**2*(d.roof?.17:1)*(d.impact<0?1:0);
      const splashPhase=d.impact>=0;
      const tail=splashPhase?0:d.tail*d.speed*(d.roof?.64:1)*(1+.64*crest);
      // Building walls occlude the falling line, including on the reflection
      // pass. Do not emit a second splash directly under a canopy.
      const sheltered=rain.alley&&Math.abs(x)>5.91&&z<2.57&&z> -6.65&&y<8.44;
      let light=0,warm=0;
      for(let k=0;k<rain.lights.length;k++){
        const [lx,lz]=rain.lights[k],dx=x-lx,dz=z-lz,dy=y-(rain.alley?(k<3?2.62:2.17):(k===4?4.35:3.75));
        if(dy>.1)continue;
        const cone=Math.max(0,1-(dx*dx+dz*dz)/(1.25+dy*dy*.74));
        const value=cone/(1+dy*dy*.53);
        light+=value;warm+=value*(rain.alley?(k===1?1:k>1?.35:.06):k===3?0:1);
      }
      const ahead=x-trainNose;
      if(!sheltered&&!splashPhase&&ahead>0&&ahead<17){
        const across=Math.abs(z-2.38),rise=Math.abs(y-(.88-ahead*.035));
        const beam=trainLight*(1-ahead/17)*Math.max(0,1-Math.hypot(across*.82,rise)/(.75+ahead*.12));
        if(beam>.04){light+=beam*1.5;warm+=beam;lit++;}
      }
      const j=i*6,brightness=sheltered||splashPhase?0:(d.roof?.23:.148)+.095*crest+Math.min(.66,light*(.86+.5*crest));
      positions[j]=x;positions[j+1]=y;positions[j+2]=z;
      positions[j+3]=x-d.slope*tail;positions[j+4]=y+tail;positions[j+5]=z+.04*tail;
      const color=i*8,tint=Math.min(1,warm);
      colors[color]=.28+.60*tint;colors[color+1]=.46+.22*tint;colors[color+2]=.76-.36*tint;colors[color+3]=brightness;
      colors[color+4]=colors[color];colors[color+5]=colors[color+1];colors[color+6]=colors[color+2];colors[color+7]=0;
      if(quality!==0&&!sheltered&&splashPhase&&spray<splashPositions.length){
        spray=NightwalkRain.spray(splashPositions,spray,d,0);
        if(quality===2&&d.impact<.88)spray=NightwalkRain.spray(splashPositions,spray,d,1);
      }
    }
    mesh.geometry.setDrawRange(0,count*2);
    for(const attribute of Object.values(mesh.geometry.attributes)){
      attribute.clearUpdateRanges();
      if(count){attribute.addUpdateRange(0,count*2*attribute.itemSize);attribute.needsUpdate=true;}
    }
    splash.geometry.setDrawRange(0,spray/3);
    if(spray){
      const attribute=splash.geometry.attributes.position;
      attribute.clearUpdateRanges();attribute.addUpdateRange(0,spray);attribute.needsUpdate=true;
    }
    rain.count=count;rain.impacts=spray/3;rain.lit=lit;
  }
  function loadSurfaces(G){
    const {T}=G,loader=new T.TextureLoader(),status={loaded:0,failed:0,uploaded:0,reused:0};
    const mapsToUpload=[];
    const shared=G.surfaceMaps??=new Map();
    function load(name,channel){
      const key=name+'/'+channel;
      if(shared.has(key)){
        const texture=shared.get(key);
        G.textures.push(texture);status.reused++;status.uploaded++;
        return Promise.resolve(texture);
      }
      return new Promise((resolve,reject)=>{
        const texture=loader.load('assets/narrative/nightwalk/'+name+'-'+channel+'.jpg',image=>{
          if(G.disposed){image.dispose();resolve(null);return;}
          // HTMLImageElement.onload only confirms the bytes arrived. Decode
          // ahead of WebGL and let a failed decode fall back to Three.
          const decoded=image.image.decode?.().catch(()=>{});
          mapsToUpload.push({texture:image,decoded,key});
          resolve(image);
        },undefined,reject);
        texture.colorSpace=channel==='diffuse'?T.SRGBColorSpace:T.NoColorSpace;
        texture.wrapS=texture.wrapT=T.RepeatWrapping;
        texture.anisotropy=Math.min(4,G.renderer.capabilities.getMaxAnisotropy());
        G.textures.push(texture);
      });
    }
    const sets=new Map();
    function apply(material,name,tile,color,normalStrength,local=false){
      if(!sets.has(name)){
        sets.set(name,Promise.all([load(name,'diffuse'),load(name,'nor_gl'),load(name,'rough').catch(()=>null)])
          .then(maps=>{status.loaded++;return maps;},()=>{status.failed++;return null;}));
      }
      sets.get(name).then(maps=>{
        if(!maps||G.disposed)return;
        [material.map,material.normalMap,material.roughnessMap]=maps;
        material.normalScale.setScalar(normalStrength);
        material.color.set(color);
        const baseCompile=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
        material.customProgramCacheKey=()=>cacheKey+'|nightwalk-tiling|'+local;
        material.onBeforeCompile=(shader,renderer)=>{
          baseCompile.call(material,shader,renderer);
          shader.uniforms.surfaceTile={value:tile};
          shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float surfaceTile;')
            .replace('#include <uv_vertex>',`#include <uv_vertex>
              vec4 mappedPosition=vec4(position,1.);
              #ifdef USE_INSTANCING
                mappedPosition=instanceMatrix*mappedPosition;
              #endif
              vec3 metricPoint=${local?'mappedPosition.xyz':'(modelMatrix*mappedPosition).xyz'};
              vec3 face=abs(normal);
              vec2 mappedUv=(face.y>.5?metricPoint.xz:face.x>.5?metricPoint.zy:metricPoint.xy)/surfaceTile;
              vMapUv=mappedUv;
              vNormalMapUv=mappedUv;
              #ifdef USE_ROUGHNESSMAP
                vRoughnessMapUv=mappedUv;
              #endif`);
        };
        material.needsUpdate=true;
      });
      return material;
    }
    async function upload(){
      let start=performance.now();
      for(const {texture,decoded,key} of mapsToUpload){
        await decoded;
        if(G.disposed)return;
        if(performance.now()-start>4){
          await new Promise(resolve=>setTimeout(resolve,0));
          if(G.disposed)return;
          start=performance.now();
        }
        G.renderer.initTexture(texture);status.uploaded++;
        if(!key.startsWith('gravel_floor/'))shared.set(key,texture);
      }
      mapsToUpload.length=0;
    }
    return {apply,status,ready:()=>Promise.all(sets.values()),upload};
  }

  function buildAlley(T,put,standard,emission,surfaces,box,world,journey,groove){
    const wall=standard('#293243',.78);
    const trim=standard('#182332',.41,.2);
    const concrete=standard('#51545a',.86);
    const window=emission('#e9a672',.28);
    const mint=emission('#79c6c5',.87);
    const pink=emission('#ec8880',.93);
    const wood=standard('#654c3a',.66);
    const plaster=standard('#af967b',.91);
    const glazing=new T.MeshStandardMaterial({color:'#8bafb7',roughness:.24,metalness:.12,
      transparent:true,opacity:.19,depthWrite:false});
    surfaces.apply(wall,'concrete_wall_009',2.6,'#6b7888',.48);
    surfaces.apply(concrete,'concrete_pavement',1.8,'#74737a',.31);
    surfaces.apply(trim,'blue_metal_plate',2.4,'#728191',.19);
    surfaces.apply(wood,'wood_planks_dirt',2,'#917866',.28);
    surfaces.apply(plaster,'concrete_wall_009',2.1,'#bca186',.26);
    const z=-5.8;
    put(concrete,0,.01,z+1,24,.16,8);
    // The exterior sill and piers leave an opening into a lit, recessed room.
    put(wall,0,.39,z-.24,12.4,.78,.51);
    put(wall,0,3.82,z-.24,12.4,.83,.51);
    for(const x of [-6.02,6.02])put(wall,x,2.07,z-2.03,.42,3.38,4.18);
    put(plaster,0,2.14,z-3.88,11.9,3.6,.26);
    put(wood,0,.68,z-1.96,11.9,.15,3.91);
    put(plaster,0,3.59,z-1.96,11.9,.15,3.91);
    put(trim,0,4.28,z-1.8,13.1,.36,4.7);
    put(pink,0,4.11,z+.55,12.7,.08,.1);
    const frame=[-5.86,-3.60,-1.27,-.52,.95,1.50,3.68,5.86];
    for(const x of frame)put(trim,x,2.04,z+.055,.095,2.62,.17);
    for(const y of [.78,3.35])put(trim,0,y,z+.08,11.8,.072,.17);
    put(trim,-3.185,1.49,z+.08,5.33,.072,.17);
    put(trim,3.405,1.49,z+.08,4.91,.072,.17);
    for(let i=1;i<frame.length;i++){
      const left=frame[i-1],right=frame[i];
      if(left===-.52)continue;
      for(const [y,h] of [[1.13,.61],[2.40,1.76]]){
        put(glazing,(left+right)/2,y,z+.02,right-left-.08,h,.023);
      }
    }
    // Repeated cabinet and book geometry is batched with the other fixed details.
    const books=['#453e4d','#86695b','#504c42','#856855','#58727a'].map(color=>standard(color,.88));
    for(const center of [-3.69,-1.48,1.74,3.95]){
      for(const x of [center-.91,center+.91])put(wood,x,1.79,z-3.23,.085,1.99,.42);
      for(const y of [.86,1.39,1.94,2.49]){
        put(wood,center,y,z-3.23,1.9,.06,.46);
        if(y===2.49)continue;
        let x=center-.79;
        for(let i=0;i<10;i++){
          const seed=17*center+y*30+i,h=.19+NarrativeCore.hash(seed)*.22,w=.075+NarrativeCore.hash(seed+30)*.055;
          put(books[(i+Math.floor(y*5+10*center)+50)%books.length],x,y+h*.5+.03,z-3.02,w,h,.13);
          x+=w+.025;
        }
      }
    }
    const pendant=emission('#ffd6a1',1.2);
    for(const x of [-3.55,0,3.55]){
      put(trim,x,3.36,z-1.42,.026,.42,.026);
      put(trim,x,3.11,z-1.42,.37,.13,.37);
      put(pendant,x,3.035,z-1.42,.26,.026,.26);
    }
    for(const x of [-4.3,-2.6,2.5,4.15]){
      put(wood,x,.93,z+.18,1.10,.12,.42);
      put(trim,x,.49,z+.18,.15,.89,.14);
    }
    const hinge=new T.Group();hinge.position.set(-.475,0,z+.11);world.add(hinge);
    box(hinge,trim,.69,1.12,0,1.38,.68,.10);
    box(hinge,glazing,.69,2.39,0,1.36,1.74,.034);
    for(const x of [.05,1.33])box(hinge,trim,x,2.4,.026,.062,1.79,.08);
    box(hinge,mint,1.18,1.61,.09,.036,.26,.024);
    // Two linen curtains hang behind the glazing. Their top seam is fixed.
    const cloth=new T.ShaderMaterial({
      side:T.DoubleSide,uniforms:{journey,groove},
      vertexShader:`
        uniform vec4 journey; uniform vec3 groove; varying vec3 weave;
        void main(){
          float freeEdge=1.-uv.y;
          float part=journey.y*(.38+.62*journey.z);
          float side=sign(position.x);
          float draft=.38*groove.y+.16*groove.z*side;
          float wave=position.x*18.+freeEdge*(.3+journey.w*1.9+3.8*draft);
          vec3 point=position;
          point.z+=.073*sin(wave)+freeEdge*freeEdge*(part*.68+.77*draft);
          point.x+=freeEdge*freeEdge*(draft+.12*groove.x);
          point.y+=freeEdge*freeEdge*.43*draft*draft;
          point.x+=side*freeEdge*part*.67+freeEdge*.13*journey.w;
          point.y+=freeEdge*part*(.53+.17*cos(wave*.13));
          weave=vec3(.63+.26*cos(wave),uv.y,part);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
        }`,
      fragmentShader:`varying vec3 weave;
        void main(){
          float hem=smoothstep(.029,.052,weave.y);
          vec3 tone=mix(vec3(.145,.053,.029),vec3(1.21,.43,.116),weave.z);
          gl_FragColor=vec4(tone*weave.x*(.5+.5*hem),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    for(const side of [-1,1]){
      const panel=new T.Mesh(new T.PlaneGeometry(1.86,1.72,36,8).translate(side*1.99,0,0),cloth);
      panel.position.set(.21,2.43,z-.98);world.add(panel);
    }
    // The tiled landing and the asphalt share a projection from the doorway.
    const spill=new T.ShaderMaterial({
      uniforms:{journey},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`
        varying vec2 floorPoint;
        void main(){
          vec4 at=modelMatrix*vec4(position,1.);
          floorPoint=at.xz;
          gl_Position=projectionMatrix*viewMatrix*at;
        }`,
      fragmentShader:`
        uniform vec4 journey; varying vec2 floorPoint;
        void main(){
          float depth=floorPoint.y+5.68;
          float part=journey.y*(.46+.54*journey.z);
          float open=journey.x*(.31+.69*journey.z)+part*.36;
          float width=(1.38+.24*depth)*open;
          float x=floorPoint.x-.92+depth*(.315-.39*part);
          float shade=smoothstep(-width-.16,-width+.06,x)*(1.-smoothstep(-.05,.12,x));
          float rough=.77+.23*sin(floorPoint.x*12.1+sin(depth*17.)+sin(depth*46.+floorPoint.x*26.));
          float weight=open*shade*(1.-smoothstep(1.,14.,depth))*rough;
          gl_FragColor=vec4(vec3(1.,.47,.196),weight*.37);
        }`
    });
    for(const [elevation,mid,span] of [[.094,-3.02,4.42],[-.072,3.9,9.36],[.267,-4.99,.30],[.475,-5.3,.30],[.683,-5.61,.30]]){
      const patch=new T.Mesh(new T.PlaneGeometry(12,span),spill);
      patch.rotation.x=-Math.PI/2;patch.position.set(0,elevation,mid);patch.renderOrder=2;world.add(patch);
    }
    put(mint,-4.7,3.72,z+.08,2.1,.12,.07);
    put(pink,4.6,3.72,z+.08,1.65,.10,.07);
    // Arcade walls continue towards the lens. Set each storefront at a
    // different depth and keep the shop window visible at the far end.
    const silk=emission('#f69a5a',.79),tea=emission('#f6ac76',.25);
    const linen=standard('#9e3b2b',.95),ceramic=standard('#294853',.42);
    const metal=standard('#504339',.57,.37);
    const ring=new T.TorusGeometry(.305,.026,7,28).rotateY(Math.PI/2);
    const shade=new T.SphereGeometry(1,14,9);
    const rod=(m,a,b,t)=>{
      const [x,y,z]=a,[X,Y,Z]=b,p=put(m,(x+X)/2,(y+Y)/2,(z+Z)/2,Math.hypot(X-x,Y-y,Z-z),t,t);
      p.quaternion.setFromUnitVectors(new T.Vector3(1,0,0),new T.Vector3(X-x,Y-y,Z-z).normalize());
    };
    for(const sign of [-1,1]){
      const edge=sign<0?5.94:6.34;
      for(let run=0;run<4;run++){
        const mid=4.96+run*4.72;
        const setback=edge-.19*run;
        const tile=(m,d,y,along,depth,height,width)=>put(m,sign*(setback-d),y,mid+along,depth,height,width);
        const warm=(run%2===0)===(sign<0);
        const shop=warm?wood:ceramic,awning=warm?linen:ceramic;
        tile(wall,-1.65,5.33,0,3.22,11.2,4.74);
        tile(shop,.046,1.48,0,.16,3.03,4.69);
        tile(concrete,.49,.029,0,1.25,.186,4.71);
        tile(trim,.19,.42,0,.33,.54,4.59);
        for(let k=0;k<9;k++){
          const along=k*.43-1.81;
          tile(warm?tea:glazing,.157,1.57,along,.03,1.65,.399);
          tile(shop,.213,1.58,along+.21,.074,1.94,.048);
          for(let j=0;j<3;j++){
            tile(shop,.24,1.12+j*.43,along,.045,.055,.43);
            const h=.09+.23*NarrativeCore.hash(mid*9+k*3+j);
            tile(j%2?ceramic:metal,.223,1.13+j*.43+h*.5,along,.069,h,.12);
          }
        }
        tile(awning,.68,2.99,0,1.46,.11,4.66).rotation.z=-sign*.21;
        tile(awning,1.38,2.79,0,.06,.28,4.66);
        tile(trim,1.43,2.94,0,.094,.1,4.67);
        tile(warm?tea:mint,1.19,2.78,0,.028,.021,3.87);
        for(let k=0;k<8;k++)tile(shop,.56,3.86+k*.047,0,1.43,.026,4.59);
        for(let k=0;k<2;k++){
          const y=5.17+k*2.99;
          tile(trim,.12,y,0,.12,1.91,3.64);
          for(let q=-2;q<=2;q++)tile((run+k)%3||q===sign||q===2*sign?glazing:window,.21,y,.672*q,.05,1.57,.62);
          tile(concrete,.42,y-.86,0,1.12,.12,4.39);
          tile(trim,.94,y-.11,0,.061,.061,4.38);
          for(let q=-10;q<=10;q++)tile(trim,.94,y-.461,q*.213,.024,.75,.024);
        }
        tile(trim,.22,4.48,2.12,.13,9.12,.12);
        if(!warm)continue;
        for(const along of run?[1.09]:[-1.55]){
          const px=sign*(setback-1.21),pz=mid+along;
          tile(trim,1.21,2.57,along,.019,.57,.019);
          put(silk,px,2.059,pz,.177,.287,.177,shade);
          for(const dy of [-.24,-.08,.08,.24])tile(wood,1.21,2.059+dy,along,.34,.018,.34);
        }
        // Two narrow wheels, seat, frame, handlebar and kickstand.
        const px=sign*(setback-1.18),pz=mid+.57;
        for(let n=-1;n<=1;n+=2){
          put(trim,px,.443,pz+n*.539,1,1,1,ring);
          rod(metal,[px,.44,pz+n*.54],[px,.86,pz+n*.25],.045);
          rod(metal,[px,.32,pz],[px,.86,pz+n*.25],.041);
          rod(metal,[px,.86,pz+n*.25],[px,1.03,pz+n*.31],.038);
        }
        rod(metal,[px,.86,pz-.25],[px,.86,pz+.25],.036);
        put(trim,px,1.05,pz-.31,.17,.079,.23);
        put(trim,px,1.064,pz+.31,.41,.042,.046);
      }
      for(let i=0;i<26;i++){
        const x=sign*(edge-1.61),d=2.95+i*.58;
        put(trim,x,-.043,d,.30,.034,.566);
        for(let j=0;j<5;j++)put(metal,x,-.021,d-.21+j*.102,.26,.026,.028);
      }
    }
    for(let i=0;i<7;i++){
      const start=-5.52,cy=6.33+(i%3)*.51,v=1.74+i*1.51;
      const wire=q=>[start+11.7*q,cy-(2.6+i*.22)*q*(1-q)+.46*q,v+i*.29*q];
      for(let k=0;k<16;k++)rod(trim,wire(k/16),wire((k+1)/16),k%4?.017:.022);
    }
    for(let i=0;i<10;i++)put(concrete,(i-4.5)*2.3,.12,z+2.3,2.25,.03,.14);
    for(const x of [-8.2,8.7]){
      put(wall,x,4.2,-2,4.6,8.4,9);
      put(trim,x,2.54,3.1,3.1,.18,1.24);
      for(const y of [4.2,6.0,7.5]){
        put(window,x,y,2.52,1.41,.62,.06);
        put(trim,x+.42,y-.4,2.69,.91,.21,.39);
        put(trim,x,y-.38,2.54,1.58,.074,.18);
      }
      put(trim,x,1.18,2.53,4.57,.06,.045);
      put(trim,x+(x<0?1.71:-1.75),2.35,2.56,.11,4.68,.12);
      for(const y of [.43,1.46,2.49,3.52])put(trim,x+(x<0?1.71:-1.75),y,2.61,.17,.033,.07);
    }
    put(trim,0,3.45,z+1.25,12.7,.13,1.49);
    put(pink,0,3.39,z+2.01,12.3,.035,.06);
    for(const x of [-5.35,5.35])put(mint,x,2.52,z+.11,.16,1.52,.08);
    return {x:0,y:5.47,z:z+.25,hinge};
  }

  function stationLampMist(T,world){
    const material=new T.ShaderMaterial({
      uniforms:{wetAir:{value:0},crosswind:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 beamUV;varying vec3 lightColor;
        void main(){
          vec3 foot=instanceMatrix[3].xyz;
          vec2 view=normalize(cameraPosition.xz-foot.xz);
          vec3 right=vec3(view.y,0.,-view.x);
          vec3 point=foot+right*position.x*instanceMatrix[0].x;
          point.y+=uv.y*instanceMatrix[1].y;
          beamUV=uv;lightColor=instanceColor;
          gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
        }`,
      fragmentShader:`uniform float wetAir,crosswind;varying vec2 beamUV;varying vec3 lightColor;
        void main(){
          float fall=1.-beamUV.y;
          float across=(beamUV.x-.5-.26*crosswind*fall*fall)/(.075+.28*fall);
          float shaft=exp(-across*across*1.8-fall*2.4);
          float ends=smoothstep(0.,.045,fall)*smoothstep(0.,.22,beamUV.y);
          gl_FragColor=vec4(lightColor,wetAir*shaft*ends*.23);
        }`
    });
    const mist=new T.InstancedMesh(new T.PlaneGeometry(1,1),material,10);
    const pose=new T.Object3D(),tint=new T.Color();
    for(let i=0;i<mist.count;i++){
      const trackside=i===9;
      pose.position.set(trackside?8:(i-4)*5.1+1,trackside?-.065:.60,trackside?11.48:-1.65);
      pose.scale.set(trackside?4.5:5,trackside?4.43:3.17,1);
      pose.updateMatrix();mist.setMatrixAt(i,pose.matrix);
      mist.setColorAt(i,tint.set(trackside?'#ffcf98':'#ffdfb4'));
    }
    mist.frustumCulled=false;world.add(mist);
    return mist;
  }

  function build(G,kind='rain_platform'){
    // Start disk reads in the same turn as the module import. The mesh
    // builder is synchronous, so the imports can overlap the district.
    const reflectorModule=import('./vendor/Reflector.js');
    const {T,world}=G;
    const street=kind!=='rain_platform';
    // Each circuit opens once, at a different point in the musical section.
    const sectionOpen={value:0},circuits=[],journey={value:new T.Vector4()},groove={value:new T.Vector3()};
    function circuit(light,tint,to,delay){
      circuits.push({light,base:light.color.clone(),tint:new T.Color(tint),from:light.intensity,to,delay});
    }
    const skyCanvas=document.createElement('canvas');skyCanvas.width=384;skyCanvas.height=192;
    const sky=new T.CanvasTexture(skyCanvas);sky.colorSpace=T.SRGBColorSpace;G.textures.push(sky);
    const tones=Object.fromEntries(Object.entries(lighting).map(([key,light])=>[key,Object.fromEntries(
      Object.entries(light).map(([name,value])=>[name,typeof value==='string'?new T.Color(value):value])
    )]));
    world.background=sky;
    world.fog=new T.FogExp2('#293743',.027);
    G.renderer.shadowMap.autoUpdate=false;
    G.sun.shadow.mapSize.set(1024,1024);
    Object.assign(G.sun.shadow.camera,{left:-26,right:26,top:18,bottom:-18,near:.5,far:70});
    G.sun.shadow.camera.updateProjectionMatrix();
    G.sun.shadow.normalBias=.035;
    const standard=(color,roughness=.82,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
    const emission=(color,intensity)=>new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:intensity});
    const steel=standard('#243348',.45,.55),stone=standard('#3b414c',.65),roof=standard('#293142');
    const masonry=standard('#3b414c',.78);
    const ground=standard('#353a43',.73,.06),pale=standard('#ad8951'),wood=standard('#563b39');
    const ballast=street?null:standard('#4c4e51',.96);
    const trackWetness={value:0};
    const headlightSpill={value:new T.Vector2()};
    const boardBounce=street?null:{center:{value:new T.Vector3()},light:{value:new T.Color(0)}};
    ground.customProgramCacheKey=()=>street?'nightwalk-street-wet-bed':'nightwalk-station-wet-bed';
    if(ballast)ballast.customProgramCacheKey=()=>'nightwalk-ballast';
    for(const material of [stone,ground,steel,...(ballast?[ballast]:[])]){
      const receivesHeadlight=!street&&(material===ground||material===ballast);
      const receivesBoard=boardBounce&&(material===stone||material===steel);
      if(receivesBoard)material.customProgramCacheKey=()=>'nightwalk-station-board-bounce';
      material.onBeforeCompile=shader=>{
        shader.uniforms.groove=groove;shader.uniforms.trackWetness=trackWetness;shader.uniforms.sectionOpen=sectionOpen;shader.uniforms.journey=journey;
        shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 surfacePoint;')
          .replace('#include <project_vertex>',`vec4 surfacePosition=vec4(transformed,1.);
            #ifdef USE_INSTANCING
              surfacePosition=instanceMatrix*surfacePosition;
            #endif
            surfacePoint=(modelMatrix*surfacePosition).xyz;
            #include <project_vertex>`);
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
          varying vec3 surfacePoint;
          uniform float trackWetness,sectionOpen;uniform vec4 journey;uniform vec3 groove;
          float textureGrain(vec3 p){
            p=fract(p*.1031);p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);
          }`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          float grain=textureGrain(floor(surfacePoint*23.));
          float wash=sin(surfacePoint.x*1.2+surfacePoint.y*.7)*cos(surfacePoint.z*1.9-surfacePoint.y*.85);
          diffuseColor.rgb*=.91+grain*.17+wash*.068;
          float wet=trackWetness*smoothstep(-.36,.54,wash*.63+grain*.34);
          diffuseColor.rgb*=1.-wet*.18;
          roughnessFactor=clamp((roughnessFactor+grain*.16+wash*.1)*(1.-wet*.44),.13,1.);`);
        if(material===ground){
          const spill=street?`
            float warm=lightPool(vec2(2.8+1.76*groove.y,-3.4+.88*groove.x),vec2(.25,.23));
            float cyan=lightPool(vec2(-6.3+.32*groove.z,1.+1.62*groove.x),vec2(.30,.18));
            float rose=lightPool(vec2(7.-.67*groove.z,1.-1.32*groove.x),vec2(.35,.21));
            vec3 wetPoolLight=warm*vec3(.18,.095,.042)+cyan*vec3(.033,.15,.16)+rose*vec3(.14,.05,.105);
            wetPoolLight+=smoothstep(.07,.8,sectionOpen)*(
              vec3(.014,.091,.094)*lightPool(vec2(-4.,4.),vec2(.24,.095))+
              vec3(.091,.032,.029)*lightPool(vec2(7.,5.),vec2(.25,.106))+
              vec3(.25,.105,.025)*lightPool(vec2(2.3,1.),vec2(.57,.115)));
          `:`
            float warm=lightPool(vec2(8.+1.5*groove.y,11.48-.99*groove.x),vec2(.33,.22));
            warm+=.64*lightPool(vec2(6.1,-.9),vec2(.46,.27));
            float blue=lightPool(vec2(16.,-.5),vec2(.46,.21));
            vec3 wetPoolLight=warm*vec3(.21,.106,.039)+blue*vec3(.048,.11,.18);
            // A wet boarding edge sees the long reflection of a carriage
            // before the camera sees the carriage itself.
            float later=smoothstep(.0,.33,journey.y);
            float road=journey.y>0.?journey.y:journey.x;
            float arrival=-13.+30.*road;
            // Irregular shallow pools catch a few passing windows. A dry
            // strip at the lamp foot breaks the reflection before the lens.
            vec2 slab=surfacePoint.xz;
            vec2 poolUV=slab*vec2(.89,2.09);
            float pools=noiseStone(poolUV)*.68+noiseStone(poolUV*3.12)*.32;
            float column=surfacePoint.x-(.18+.156*groove.y)*(surfacePoint.z-3.)+(.66+.27*groove.z)*(pools-.5);
            float window=smoothstep(.45,.67,pools)*smoothstep(.15,1.,sin((column-arrival)*2.4));
            float warmCar=exp(-.058*abs(column-arrival)-.24*abs(surfacePoint.z-5.1));
            wetPoolLight+=warmCar*(.016+.15*window)*journey.z*mix(vec3(1.,.52,.23),vec3(.17,.51,1.),later);
            float bays=smoothstep(.34,.74,pools);
            wetPoolLight+=smoothstep(.02,.85,sectionOpen)*(
              vec3(.55,.24,.05)*(.062+.135*bays)*lightPool(vec2(6.,4.),vec2(.105,.127))+
              vec3(.06,.23,.51)*lightPool(vec2(16.,5.),vec2(.23,.135)));
          `;
          shader.fragmentShader=shader.fragmentShader.replace('varying vec3 surfacePoint;',`varying vec3 surfacePoint;
            float textureGrain(vec3 p);
            float noiseStone(vec2 p){
              vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
              vec3 d=vec3(cell,7.);
              return mix(mix(textureGrain(d),textureGrain(d+vec3(1.,0.,0.)),f.x),
                mix(textureGrain(d+vec3(0.,1.,0.)),textureGrain(d+vec3(1.,1.,0.)),f.x),f.y);
            }
            float lightPool(vec2 center,vec2 falloff){
              vec2 offset=(surfacePoint.xz-center)*falloff;
              return exp(-dot(offset,offset));
            }`).replace('#include <opaque_fragment>',`
            ${spill}
            outgoingLight+=trackWetness*(1.-smoothstep(-.06,.14,surfacePoint.y))*(.74+.26*wash)*(.64+.36*grain)*wetPoolLight;
            #include <opaque_fragment>`);
        }
        if(receivesHeadlight){
          shader.uniforms.headlightSpill=headlightSpill;
          shader.fragmentShader=shader.fragmentShader
            .replace('#include <common>','#include <common>\nuniform vec2 headlightSpill;')
            .replace('#include <opaque_fragment>',`
              float distanceAhead=surfacePoint.x-headlightSpill.x;
              float beamWidth=.54+.12*max(0.,distanceAhead);
              float across=exp(-pow(abs(surfacePoint.z-2.38)/beamWidth,2.));
              float reach=smoothstep(.3,3.8,distanceAhead)*(1.-smoothstep(7.,19.,distanceAhead));
              float surfaceGlint=(.075+wet*(.18+.34*grain))*(.78+.22*wash);
              outgoingLight+=vec3(1.,.54,.25)*headlightSpill.y*across*reach*surfaceGlint;
              #include <opaque_fragment>`);
        }
        if(receivesBoard){
          shader.uniforms.boardCenter=boardBounce.center;
          shader.uniforms.boardLight=boardBounce.light;
          shader.fragmentShader=shader.fragmentShader
            .replace('#include <common>','#include <common>\nuniform vec3 boardCenter,boardLight;')
            .replace('#include <opaque_fragment>',`
              vec3 fromBoard=surfacePoint-boardCenter;
              float lengthwise=1.-smoothstep(3.1,5.8,abs(fromBoard.x));
              float depth=(fromBoard.z+.22)*1.18;
              float across=exp(-depth*depth);
              float platformTop=1.-smoothstep(.03,.22,abs(surfacePoint.y-.585));
              float platformBounce=lengthwise*across*platformTop*(.28+.72*wet)*(.82+.18*grain);
              float supportEdge=1.-smoothstep(.18,.62,abs(abs(fromBoard.x)-4.4));
              float supportHeight=smoothstep(-2.9,-.35,fromBoard.y)*(1.-smoothstep(1.1,1.53,fromBoard.y));
              float supportBounce=.54*supportEdge*supportHeight*across;
              outgoingLight+=boardLight*(platformBounce+supportBounce);
              #include <opaque_fragment>`);
        }
      };
    }
    const surfaces=loadSurfaces(G);
    surfaces.apply(ground,'asphalt_02',3,'#717986',.41);
    if(!street){
      surfaces.apply(stone,'concrete_pavement',1.8,'#717a88',.46);
      surfaces.apply(masonry,'concrete_wall_009',2.6,'#798797',.48);
      surfaces.apply(roof,'blue_metal_plate',2.5,'#7d8a9d',.24);
      surfaces.apply(ballast,'gravel_floor',2.3,'#687380',.63);
      surfaces.apply(wood,'wood_planks_dirt',1.9,'#62514b',.43);
    }
    const rail=standard('#8a939c',.27,.46);
    const amber=emission('#ffd3a7',1.5),cool=emission('#b5d6f2',.76),glass=emission('#c7a37e',.36);
    const cube=new T.BoxGeometry(1,1,1),pole=new T.CylinderGeometry(1,1,1,8);
    function box(parent,mat,x,y,z,w,h,d,geometry=cube){
      const mesh=new T.Mesh(geometry,mat);
      mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);return mesh;
    }
    const fixed=new T.Group();world.add(fixed);
    const train=new T.Group();world.add(train);
    let trainBeam=null,trainHeadlight=null,cabinWindows=0;
    const put=(m,...args)=>box(fixed,m,...args);
    put(ground,0,-.35,0,96,.55,74).receiveShadow=true;
    const kit={put,steel,stone,wood,rail,glass,cool,amber,roof,masonry,pole,emission,standard,street};
    const district=NightwalkDistrict.district(kit);
    let boardPosition;
    if(street){
      boardPosition=buildAlley(T,put,standard,emission,surfaces,box,world,journey,groove);
      NightwalkDistrict.bookstore(G,kit);
      for(const x of [-3.55,0,3.55]){
        const pendant=new T.PointLight('#ffd5a2',18,7,2);
        pendant.position.set(x,2.98,boardPosition.z-1.67);world.add(pendant);
        circuit(pendant,'#ffad60',55,.18+x*.025);
      }
      for(const [x,color,power] of [[-4,'#8debd7',19],[3,'#ffc694',20],[8,'#d58acb',24]]){
        const lamp=new T.PointLight(color,power,10,2);
        lamp.position.set(x,2.6,boardPosition.z+1.4);world.add(lamp);
        circuit(lamp,x<0?'#6bd8d3':x>6?'#ed8f87':'#ffd096',61,.12+x*.02);
      }
      for(const [x,color] of [[-5.32,'#68c8d7'],[5.73,'#ca7b72']]){
        const wash=new T.PointLight(color,8,8,2);
        wash.position.set(x,2.33,3.71);world.add(wash);
        circuit(wash,x<0?'#58bebe':'#ff9975',19,x<0?0:.23);
      }
      for(const x of [-4.15,4.15]){
        const lower=new T.PointLight(x<0?'#ffc17c':'#90c7e0',9,6.7,2);
        lower.position.set(x,2.38,x<0?6.35:8.24);world.add(lower);
        circuit(lower,x<0?'#ff9959':'#be7391',11,.16);
      }
    }else{
    put(stone,0,.27,-3,43,.63,5.2).receiveShadow=true;
    put(pale,0,.595,-.56,42,.026,.22);
    put(steel,0,.31,-.375,43,.18,.07);
    put(stone,0,.565,-.355,43,.073,.16);
    for(let i=-84;i<=84;i++){
      const x=i*.248;
      for(const z of [-.49,-.62])put(pale,x,.616,z,.031,.021,.031,pole);
    }
    for(let i=-15;i<=15;i++){
      put(steel,i*1.28,.601,-.79,.027,.011,.45);
      put(pale,i*1.28+.64,.598,-1.03,1.18,.012,.034);
      if(i%2===0)put(amber,i*1.28,.40,-.331,.16,.035,.025);
    }
    for(const x of [-12,-6,0,6,12]){
      put(steel,x,.592,-1.44,.62,.024,.21);
      for(let slot=-3;slot<=3;slot++)put(roof,x+slot*.075,.606,-1.44,.029,.006,.163);
    }
    const bedProfile=new T.BoxGeometry(1,1,1),bedVertices=bedProfile.getAttribute('position');
    for(let i=0;i<bedVertices.count;i++){
      if(bedVertices.getY(i)>0)bedVertices.setZ(i,bedVertices.getZ(i)*.73);
    }
    bedProfile.computeVertexNormals();
    put(ballast,0,-.096,2.38,94,.154,4.65,bedProfile).receiveShadow=true;
    const railSeats=[1.55,3.22];
    for(const z of railSeats){
      put(steel,0,.081,z,92,.13,.12);
      put(rail,0,.15,z,92,.021,.069);
    }
    const amberRail=emission('#ba835c',.25);
    for(const z of railSeats){
      put(amberRail,-6,.163,z+.03,101,.007,.015);
      put(rail,-53,.15,z,16,.024,.085);
    }
    // A second platform on the far side carries isolated red signal lamps.
    const signalRed=emission('#ff5039',2.8);
    for(const x of [-24,-38,-49]){
      put(steel,x,1.8,4.25,.092,3.73,.092);
      put(steel,x,3.44,4.25,.31,.82,.42);
      put(signalRed,x+.17,3.54,4.25,.026,.178,.181);
    }
    for(let run=0;run<7;run++){
      const u=-6-6.41*run;
      put(masonry,u,.31,6.28,6.38,.74,2.32);
      put(steel,u,.74,5.19,6.38,.14,.13);
      put(steel,u,2.8,7.15,.14,4.47,.12);
      put(steel,u,4.78,6.41,.12,.118,1.71);
      put(run%2?amber:cool,u,4.688,5.83,.73,.065,.166);
      for(const j of [-2,0,2]){
        put(steel,u+j,1.15,7.31,.055,.90,.075);
        put(rail,u+j,1.55,7.31,2.13,.054,.08);
      }
    }
    for(let row=0;row<2;row++)for(let i=0;i<14;i++){
      const u=-18.5-4.72*i,v=11.64+row*5.6;
      const h=3+NarrativeCore.hash(61+i+row*30)*11;
      put(roof,u,h*.5,v,4.58,h,4.84);
      put(steel,u,h+.2,v,3.1,.41,2.4);
      for(let y=1.7;y<h-.61;y+=1.47)for(let j=0;j<4;j++){
        const chance=NarrativeCore.hash(u+y*2.3+j*1.8);
        put(steel,u+2.3,y,v-1.5+j,.064,.77,.82);
        if(chance>.74){
          const side=v-1.5+j,shade=.47*NarrativeCore.hash(y*2+j);
          put(chance>.89?glass:cool,u+2.34,y-shade*.5,side,.034,.53-shade,.61);
          put(steel,u+2.37,y,side-.052,.038,.61,.054);
          put(steel,u+2.38,y-.16,side,.038,.046,.72);
        }
      }
    }
    // A taut contact wire hangs below a sagging messenger between cantilevers.
    const wire=standard('#373e46',.64,.28);
    function wireSegment(x1,y1,x2,y2,thickness){
      const dx=x2-x1,dy=y2-y1;
      const piece=put(wire,(x1+x2)/2,(y1+y2)/2,2.38,Math.hypot(dx,dy),thickness,thickness);
      piece.rotation.z=Math.atan2(dy,dx);
    }
    const supports=[-61,-43,-25,-7,11,29,47];
    for(const x of supports){
      put(steel,x,3.28,.41,.13,6.56,.16);
      put(stone,x,.22,.41,.39,.54,.44);
      put(steel,x,6.39,1.47,.085,.10,2.27);
      const strut=put(steel,x,5.99,1.18,.065,.071,1.75);
      strut.rotation.x=-.47;
      put(pale,x,6.22,2.38,.15,.27,.15,pole);
      if(x===supports.at(-1))break;
      wireSegment(x,5.32,x+18,5.32,.032);
      let previousHeight=6.10;
      for(let span=1;span<=6;span++){
        const fraction=span/6;
        const height=6.10-1.64*fraction*(1-fraction);
        const at=x+span*3;
        wireSegment(at-3,previousHeight,at,height,.037);
        wireSegment(at,5.32,at,height,.023);
        previousHeight=height;
      }
    }
    for(let i=-66;i<=66;i++){
      const x=i*.68;
      const tie=put(wood,x,-.018,2.38,.25,.115,2.48);
      tie.rotation.y=(NarrativeCore.hash(i+93)-.5)*.022;
      for(const z of railSeats)put(steel,x,.047,z,.145,.02,.27);
    }
    const chips=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),standard('#7c7d80',.87),370);
    const chip=new T.Object3D();
    const chipColors=['#59626a','#665b52','#444d58','#75767c'].map(color=>new T.Color(color));
    for(let i=0;i<chips.count;i++){
      const x=(NarrativeCore.hash(i*4+1)-.5)*70,z=.70+NarrativeCore.hash(i*4+2)*3.35;
      chip.position.set(x,-.017,z);
      chip.rotation.set(i*.73,NarrativeCore.hash(i*4+3)*Math.PI,i*.21);
      const size=.026+.077*NarrativeCore.hash(i*4+4);
      chip.scale.set(size,size*.42,size*.66);chip.updateMatrix();chips.setMatrixAt(i,chip.matrix);
      chips.setColorAt(i,chipColors[i%chipColors.length]);
    }
    world.add(chips);
    for(let i=-4;i<=4;i++){
      const x=i*5.1;
      put(steel,x,2.1,-4.75,.15,3.6,.15);
      put(steel,x,3.91,-3,.13,.16,3.8);
      put(stone,x,.71,-4.75,.38,.24,.38);
      put(rail,x,.845,-4.75,.28,.032,.28);
      const brace=put(steel,x,3.51,-4.32,.075,1.13,.075);
      brace.rotation.x=.76;
      put(steel,x+1,3.823,-1.65,2.02,.064,.18);
      put(amber,x+1,3.78,-1.65,1.9,.056,.09);
      put(steel,x+.7,2.21,-4.65,1.03,1.31,.055);
    }
    put(roof,0,4.12,-3,43,.22,4.4).castShadow=true;
    put(steel,0,4.04,-.8,43,.2,.1);
    put(rail,0,4.165,-.746,43,.035,.055);
    put(steel,0,3.957,-.747,43,.035,.062);
    put(stone,0,4.05,-.735,43,.045,.025);
    put(steel,0,4.28,-3,43,.09,.12);
    for(let i=-8;i<=8;i++){
      const x=i*2.54;
      put(steel,x,3.96,-3.04,.053,.065,4.2);
      put(steel,x,.586,-3,.021,.006,4.78);
    }

    NightwalkDistrict.station(G,kit);
    // Glazed waiting bays on the far side of the canopy.
    const glazing=new T.MeshPhysicalMaterial({
      color:'#7694a0',roughness:.23,metalness:.28,
      transparent:true,opacity:.27,depthWrite:false
    });
    for(const x of [2.9,6.15,12.65,15.9]){
      put(stone,x,.77,-4.66,3.18,.34,.25);
      put(glazing,x,1.91,-4.66,3.1,1.93,.028);
      for(const offset of [-1.56,0,1.56])put(steel,x+offset,1.94,-4.65,.046,2.1,.065);
      for(const y of [.95,1.45,2.94])put(steel,x,y,-4.65,3.14,.046,.065);
      put(rail,x,1.33,-4.634,3.09,.032,.022);
    }

    for(const [x,z,color,strength] of lamps){
      const lamp=new T.SpotLight(color,strength*(x<1?.81:1.26),12,Math.PI*.324,.81,2);
      lamp.position.set(x,z===11.48?4.35:3.74,z);
      lamp.target.position.set(x+.25,.2,z+.28);
      world.add(lamp,lamp.target);
      circuit(lamp,x<0||x>13?'#80cbff':'#ffaf5c',strength*4.7,Math.abs(x-9)*.018);
    }
    put(steel,8,2.2,11.48,.105,4.4,.105,pole);

    const bodywork=surfaces.apply(standard('#49677a',.47,.29),'blue_metal_plate',3.1,'#c6d1d4',.34,true);
    const trainRoof=surfaces.apply(standard('#324658',.58,.21),'blue_metal_plate',2.5,'#8b98a2',.36,true);
    const doorTrim=standard('#202d3b',.5,.28),windowTrim=standard('#1d232b',.5);
    const cabinWall=emission('#d6ae7e',.59),cabinShadow=emission('#93775d',.19);
    const cabinStrip=emission('#f3d4a3',1.28),seats=emission('#4b6d69',.18);
    const darkGlass=emission('#506676',.18);
    // Cool diffuse fill on the unlit side keeps the joints legible when
    // the key light is behind the train.
    bodywork.emissive.set('#334b5b');bodywork.emissiveIntensity=.49;
    trainRoof.emissive.set('#273645');trainRoof.emissiveIntensity=.37;
    const cabinGlass=new T.MeshPhysicalMaterial({
      color:'#9dbccc',metalness:.18,roughness:.18,transparent:true,opacity:.20,depthWrite:false
    });
    const livery=standard('#cc955f',.48,.18),runningLight=emission('#fcd7a4',2.2);
    livery.emissive.set('#895828');livery.emissiveIntensity=.46;
    const trimLight=emission('#b9c8ca',.22),bronze=emission('#d4b87a',.36);
    function carriageShell(width,height,depth,radius){
      const x=width/2-radius,y=height/2-radius,outline=new T.Shape();
      outline.moveTo(-x,-y);outline.lineTo(x,-y);outline.lineTo(x,y);outline.lineTo(-x,y);outline.closePath();
      const mesh=new T.ExtrudeGeometry(outline,{depth:depth-2*radius,bevelEnabled:true,bevelSegments:2,bevelSize:radius,bevelThickness:radius});
      return mesh.translate(0,0,radius-depth/2);
    }
    const carriageLower=carriageShell(9.54,1.08,1.8,.065);
    const carriageUpper=carriageShell(9.54,.35,1.8,.06);
    const carriageRoof=carriageShell(9.14,.26,1.62,.105);
    const wheel=new T.CylinderGeometry(.176,.176,.115,14).rotateX(Math.PI/2);
    const rim=new T.CylinderGeometry(.094,.094,.013,12).rotateX(Math.PI/2);
    const windowCenters=[-3.85,-1.67,-.55,.55,1.67,3.85],doorCenters=[-2.75,2.75];
    const openings=[...windowCenters.map(x=>[x,1.04]),...doorCenters.map(x=>[x,1.18])].sort((a,b)=>a[0]-b[0]);
    for(let i=0;i<3;i++){
      const x=-i*9.8;
      box(train,bodywork,x,.855,2.38,1,1,1,carriageLower);
      box(train,bodywork,x,2.34,2.38,1,1,1,carriageUpper);
      box(train,trainRoof,x,2.58,2.38,1,1,1,carriageRoof);
      box(train,doorTrim,x,.53,2.38,9.52,.34,1.82);
      box(train,doorTrim,x-3.54,2.74,2.38,1.28,.14,1.18);
      box(train,rail,x+.71,2.755,2.38,1.74,.115,1.28);
      for(const dz of [-.48,-.22,.04,.30,.56]){
        box(train,doorTrim,x+.71,2.818,2.38+dz,1.47,.023,.089);
      }
      for(const dx of [-1.46,-1.08])box(train,steel,x+dx,2.59,2.38,.04,.294,1.656);
      for(const dx of [-4.76,4.76])box(train,doorTrim,x+dx,1.78,2.38,.074,.87,1.77);
      if(i>0)box(train,windowTrim,x+4.86,1.35,2.38,.24,1.73,.85);
      for(let vent=0;vent<5;vent++)box(train,rail,x-3.98+vent*.22,2.82,2.38,.055,.014,.94);
      for(const side of [-1,1]){
        const z=2.38+side*.916;
        let edge=-4.76;
        for(const [center,width] of openings){
          const start=center-width/2;
          if(start>edge)box(train,bodywork,x+(edge+start)/2,1.78,z-side*.032,start-edge,.83,.06);
          edge=center+width/2;
        }
        box(train,bodywork,x+(edge+4.76)/2,1.78,z-side*.032,4.76-edge,.83,.06);
        box(train,livery,x,1.12,z,9.48,.071,.024);
        box(train,trimLight,x,1.204,z,9.48,.019,.023);
        box(train,rail,x,1.373,z,9.48,.026,.032);
        box(train,trimLight,x,2.225,z,9.45,.028,.017);
        box(train,rail,x,2.35,z,9.48,.031,.027);
        box(train,rail,x,.79,z,9.31,.022,.024);
        for(const dx of [-4.38,0,4.38])box(train,doorTrim,x+dx,.89,z+side*.024,.33,.13,.015);
        for(const [bay,dx] of windowCenters.entries()){
          const glassZ=z+side*.013,inner=z-side*.42;
          box(train,bodywork,x+dx,1.455,z-side*.03,1.04,.19,.062);
          box(train,cabinWall,x+dx,1.85,inner,1.025,.70,.027);
          box(train,cabinShadow,x+dx,1.624,inner+side*.025,1.02,.23,.04);
          if((bay+i)%5!==0)box(train,cabinStrip,x+dx,2.05,inner+side*.075,.79,.039,.052);
          box(train,bronze,x+dx-.403,1.845,inner+side*.247,.021,.54,.028);
          if((bay+i)%3!==0){
            box(train,doorTrim,x+dx-.12,2.06,inner+side*.155,.018,.18,.024);
            box(train,bronze,x+dx-.12,1.982,inner+side*.155,.093,.03,.029);
          }
          for(const offset of [-.235,.235]){
            box(train,seats,x+dx+offset,1.66,inner+side*.14,.34,.29,.09);
            box(train,doorTrim,x+dx+offset,1.815,inner+side*.14,.32,.034,.092);
          }
          for(const offset of [-.50,.50])box(train,windowTrim,x+dx+offset,1.85,glassZ,.045,.695,.052);
          for(const y of [1.532,2.168])box(train,windowTrim,x+dx,y,glassZ,1.04,.046,.055);
          box(train,cabinGlass,x+dx,1.85,glassZ,.955,.584,.013);
          if(bay%2===0)box(train,windowTrim,x+dx+.25,1.85,glassZ+side*.015,.024,.585,.02);
          cabinWindows++;
        }
        for(const dx of doorCenters){
          box(train,doorTrim,x+dx,1.46,z,1.18,1.96,.046);
          box(train,bodywork,x+dx,1.46,z+side*.027,1.08,1.86,.02);
          for(const panelX of [-.24,.24])box(train,darkGlass,x+dx+panelX,1.91,z+side*.044,.34,.56,.024);
          box(train,windowTrim,x+dx,1.46,z+side*.05,.025,1.86,.016);
          box(train,trimLight,x+dx,.536,z+side*.055,1.16,.043,.049);
          box(train,livery,x+dx,1.12,z+side*.055,1.048,.071,.021);
          box(train,bronze,x+dx,2.32,z+side*.055,.168,.048,.035);
          box(train,rail,x+dx+.1,1.36,z+side*.053,.028,.14,.024);
        }
      }
      for(const dx of [-2.5,2.5]){
        box(train,doorTrim,x+dx,.30,2.38,1.4,.52,1.68);
        for(const wheelOffset of [-.42,.42])for(const side of [-1,1]){
          const wx=x+dx+wheelOffset,wz=2.38+side*.79;
          box(train,doorTrim,wx,.19,wz,1,1,1,wheel);
          box(train,steel,wx,.19,wz+side*.064,1,1,1,rim);
        }
      }
    }
    const nose=carriageShell(.32,2.06,1.8,.127);
    box(train,bodywork,4.80,1.46,2.38,1,1,1,nose);
    box(train,windowTrim,4.95,1.884,2.38,.052,1.08,1.576);
    box(train,livery,4.968,1.124,2.38,.027,.084,1.605);
    box(train,trimLight,4.966,1.214,2.38,.029,.023,1.599);
    box(train,rail,4.951,.664,2.38,.108,.11,1.57);
    box(train,doorTrim,4.99,.497,2.38,.19,.224,.451);
    box(train,steel,5.055,.537,2.38,.163,.105,.64);
    for(const side of [-1,1]){
      const z=2.38+side*.376;
      box(train,darkGlass,4.982,1.791,z,.039,.679,.693).rotation.z=.049;
      const wiper=box(train,windowTrim,5.023,1.604,z,.026,.023,.54);
      wiper.rotation.x=side*.42;
      box(train,rail,5.021,1.54,z-side*.067,.021,.02,.32).rotation.x=side*.66;
      box(train,steel,4.974,.917,2.38+side*.57,.078,.307,.362);
      box(train,trimLight,5.019,.917,2.38+side*.57,.021,.224,.298);
      box(train,runningLight,5.035,.917,2.38+side*.57,.028,.151,.232);
    }
    const label=document.createElement('canvas');label.width=256;label.height=64;
    const pen=label.getContext('2d');
    pen.fillStyle='#141c22';pen.fillRect(0,0,256,64);
    pen.font='bold 47px "Microsoft YaHei",sans-serif';pen.textAlign='center';pen.textBaseline='middle';
    pen.fillStyle='#ffc471';pen.fillText('02  夜行',128,34);
    const routeTexture=new T.CanvasTexture(label);
    routeTexture.colorSpace=T.SRGBColorSpace;G.textures.push(routeTexture);
    const route=new T.MeshBasicMaterial({map:routeTexture});
    box(train,route,4.987,2.281,2.38,.018,.206,.866);
    for(let i=0;i<3;i++)for(const side of [-1,1]){
      box(train,route,-9.8*i+1.38,2.371,2.38+side*.945,.69,.144,.016);
    }
    const headlight=new T.SpotLight('#ffcb98',105,22,Math.PI*.165,.72,1.8);
    headlight.position.set(5.06,.91,2.38);headlight.target.position.set(21,.20,2.38);
    // The light list determines the shader variant for the entire station.
    // Keep both nodes in the world, even while the carriage is outside.
    world.add(headlight,headlight.target);
    trainHeadlight=headlight;
    const beamGeometry=new T.CylinderGeometry(2.3,.10,16,22,1,true);
    beamGeometry.rotateZ(-Math.PI/2-.043);
    const beamMaterial=new T.ShaderMaterial({
      uniforms:{strength:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 cone; varying vec3 n,v;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        cone=uv; n=normalMatrix*normal; v=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader:`uniform float strength; varying vec2 cone; varying vec3 n,v;
      void main(){
        float reach=(1.-smoothstep(.04,.86,cone.y))*smoothstep(0.,.13,cone.y);
        float softEdge=pow(smoothstep(.07,1.,abs(dot(normalize(n),normalize(v)))),2.2);
        gl_FragColor=vec4(vec3(1.,.70,.42),strength*reach*softEdge);
        #include <colorspace_fragment>
      }`
    });
    trainBeam=new T.Mesh(beamGeometry,beamMaterial);trainBeam.position.set(13.0,.55,2.38);
    trainBeam.layers.set(1);train.add(trainBeam);
    const approachLight=new T.PointLight('#aac7dd',15,12,2);approachLight.position.set(-3.6,3.9,6.2);world.add(approachLight);
    }

    const board=document.createElement('canvas');board.width=1536;board.height=480;
    const texture=new T.CanvasTexture(board);
    texture.anisotropy=Math.min(8,G.renderer.capabilities.getMaxAnisotropy());G.textures.push(texture);
    const outgoing=document.createElement('canvas');outgoing.width=board.width;outgoing.height=board.height;
    const outgoingTexture=new T.CanvasTexture(outgoing);
    outgoingTexture.anisotropy=texture.anisotropy;G.textures.push(outgoingTexture);
    const panel=new T.ShaderMaterial({
      uniforms:{ink:{value:texture},outgoing:{value:outgoingTexture},handoff:{value:1},street:{value:Number(street)},progress:{value:1},priorProgress:{value:1},time:{value:0},power:{value:1},inkTint:{value:new T.Color("#f8f2e6")},
        phrase:{value:new T.Vector4()},panelRows:{value:new T.Vector3()},groove},
      vertexShader:`varying vec2 uvPoint; varying vec3 glassRay;
        void main(){
          uvPoint=uv;
          vec4 eye=modelViewMatrix*vec4(position,1.);
          glassRay=reflect(normalize(eye.xyz),normalize(normalMatrix*normal));
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader:`varying vec2 uvPoint;varying vec3 glassRay;uniform sampler2D ink,outgoing;uniform float progress,priorProgress,power,handoff,street;uniform vec3 inkTint;
        uniform vec4 phrase;
        uniform vec3 panelRows;
        vec3 boardInk(vec3 stamp,float clock,float main,float local){
          if(main<.5)return stamp;
          if(panelRows.z<.5&&clock>=1.)return vec3(stamp.r);
          vec2 cue=stamp.gb/max(.004,stamp.r);
          float phase=(clock-cue.x)/max(.012,cue.y-cue.x);
          float advance=phase+local*.54*(1.-street);
          float glow=smoothstep(.02,.27,advance);
          float head=glow*(1.-smoothstep(.48,.98,phase))*panelRows.z;
          float hinge=(1.-smoothstep(.0,.065,abs(advance-.12)))*(1.-street)*panelRows.z;
          vec3 accent=mix(vec3(1.,.5,.12),vec3(1.,.21,.16),street);
          float face=.24+.76*glow;
          return stamp.r*(vec3(face-.19*hinge)+accent*(.54+.98*phrase.y)*head);
        }
        void main(){
          vec2 grid=uvPoint*vec2(370.,114.);
          vec2 aa=fwidth(grid);
          float pixel=1.-.12*smoothstep(.26,.52,length(fract(grid)-.5))*(1.-smoothstep(.24,.68,max(aa.x,aa.y)));
          float line=step(.17,uvPoint.y)*(1.-step(.774,uvPoint.y));
          float cellX=(floor(grid.x)+.5)/370.;
          float x=mix(cellX,uvPoint.x,smoothstep(.24,.85,aa.x));
          vec3 ray=normalize(glassRay);
          float sweep=smoothstep(x-.11,x+.11,handoff*1.24-.12);
          float flip=smoothstep(x-.33,x+.33,handoff*1.7-.35);
          float rowY=uvPoint.y-.4625;
          float row=clamp(floor(rowY/panelRows.y+.5*panelRows.x),0.,panelRows.x-1.);
          float local=rowY/panelRows.y-row+.5*(panelRows.x-1.);
          // A hinged flap passes over each line in the enamel display.
          // Neither the translation nor the route marker is displaced.
          float flap=4.*flip*(1.-flip)*line*(1.-street);
          vec2 point=uvPoint;
          point.y-=flap*.025*(.89+local);
          float edge=1.-smoothstep(.43,.50,abs(local));
          float change=mix(handoff,mix(smoothstep(.19,.81,flip),sweep,street),line);
          vec3 stamp=texture2D(ink,point).rgb;
          vec3 glyph=boardInk(stamp,progress,line,local);
          vec3 previous=boardInk(texture2D(outgoing,uvPoint).rgb,priorProgress,line,local);
          vec3 signal=mix(previous,glyph,change)*inkTint;
          signal*=1.-flap*(.27+.26*edge);
          // Enamel and brass, brushed along the long dimension of the sign.
          float tilt=mix(.165,-.073,street);
          float skyLine=uvPoint.y+tilt*uvPoint.x-.91+.52*ray.y+.27*ray.x;
          float gloss=exp(-abs(skyLine)*6.5);
          float rib=exp(-abs(skyLine+.063)*99.)+.44*exp(-abs(skyLine+.087)*86.);
          float spill=exp(-abs(uvPoint.x-.65+.81*ray.x)*5.)*smoothstep(.44,1.,uvPoint.y);
          vec2 border=min(uvPoint,1.-uvPoint);
          float lip=min(4.*border.x,border.y);
          float trimWidth=max(.0035,.58*fwidth(lip));
          float trim=(1.-smoothstep(.001,.005+trimWidth,abs(lip-.045)))*min(1.,.009/trimWidth);
          vec3 enamel=mix(vec3(.008,.017,.022),vec3(.039,.017,.018),street);
          vec3 glaze=mix(vec3(.66,.85,1.),vec3(1.,.64,.38),street);
          vec3 color=enamel*(.71+.62*uvPoint.y);
          // The roof and upper lamps reflect across the enamel when the
          // camera passes. The gasket casts a narrow shadow just inside.
          color+=glaze*(.021*gloss+.017*rib+.03*spill);
          color*=.46+.54*smoothstep(.0,.036,lip);
          color+=trim*vec3(.53,.28,.104)*(.42+.21*uvPoint.x+.46*spill);
          if(street>.5){
            // The mip chain of this very sign supplies the diffuse light
            // around the glass tubes, including in the pavement reflection.
            vec3 mist=texture2D(ink,uvPoint,1.54).rgb;
            vec2 cue=mist.gb/max(.004,mist.r);
            float hot=smoothstep(cue.x-.018,cue.x+.022,progress)*(1.-smoothstep(cue.y,cue.y+.087,progress));
            float halo=max(0.,mist.r-stamp.r*.68)*line*change;
            color+=vec3(1.,.245,.117)*halo*(.21+.91*hot*panelRows.z)*(.72+.74*phrase.y);
          }else{
            float hinge=1.-smoothstep(.0,.064,abs(local));
            color+=flap*(.29*hinge+.045*edge)*vec3(.94,.68,.47);
          }
          color+=signal*pixel*power;
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const sign=new T.Mesh(new T.PlaneGeometry(9.2,2.27),panel);
    const particles=signParticles(T,sign,panel);
    const {x,y,z}=boardPosition||{x:4.2,y:4.07,z:1.71};
    const faceAngle=street?0:.17;
    const backing=(material,offset,dy,dz,w,h,d)=>{
      const part=put(material,x+offset*Math.cos(faceAngle)+dz*Math.sin(faceAngle),
        y+dy,z-offset*Math.sin(faceAngle)+dz*Math.cos(faceAngle),w,h,d);
      part.rotation.y=faceAngle;
    };
    sign.position.set(x,y,z);sign.rotation.y=faceAngle;world.add(sign);
    if(boardBounce)boardBounce.center.value.copy(sign.position);
    backing(steel,0,0,-.128,9.46,2.46,.20);
    backing(rail,0,1.22,-.01,9.38,.034,.04);
    backing(rail,0,-1.19,.009,9.38,.029,.041);
    for(const side of [-1,1]){
      backing(steel,side*4.66,0,-.012,.085,2.42,.08);
      for(const edge of [-1,1])backing(rail,side*4.665,edge*1.12,.034,.039,.041,.014);
      if(!street){
        // Brackets suspend the board above the ticket hall, clear of rails.
        put(steel,x+side*4.2,4.9,-2.26,.16,2.12,.18);
        put(steel,x+side*4.2,5.67,-.31-side*.35,.16,.15,4.25-side*.7);
        backing(steel,side*4.2,1.35,-.13,.15,.42,.14);
      }
    }
    // Luminaires belong to the reflected world. Follow the existing curve of the
    // overhead service cable, or the edges of the canopy and platform face.
    const pendants=[];
    const fixture=new T.ShaderMaterial({
      uniforms:{sectionOpen},
      vertexShader:`varying float circuitX; varying vec2 shadeUV;
        void main(){
          circuitX=instanceMatrix[3].x;shadeUV=uv;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`uniform float sectionOpen; varying float circuitX; varying vec2 shadeUV;
        void main(){
          float delay=${street?'abs(circuitX+1.)*.063':'abs(circuitX-9.)*.015'};
          float on=smoothstep(delay,delay+.39,sectionOpen);
          ${street?'on=.23+.77*on;':''}
          vec3 tint=${street?'mix(vec3(1.,.12,.054),vec3(1.,.58,.19),step(.43,fract(circuitX*.32)))':
            'mix(vec3(1.,.44,.09),vec3(.35,.68,1.),step(11.,abs(circuitX-6.)))'};
          float shade=1.-pow(abs(shadeUV.y*2.-1.),3.)*.7;
          gl_FragColor=vec4(mix(vec3(.024,.017,.013),tint*shade*1.35,on),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    if(street){
      const globe=new T.SphereGeometry(1,12,8),cable=u=>7.8+.32-.67*(1-u*u)+u*.24;
      for(let k=0;k<16;k+=2){
        const a=k/8-1,x=-5.94+(k+.5)*(12.4/16),y=(cable(a)+cable(a+.125))*.5,z=-.76;
        // One pivot for the flexible cord, metal cap and globe. Keep all
        // three in the normal instancing pass and in the wet mirror.
        const len=.33+.061*Math.cos(k*1.24);
        const pivot={x,y,z,phase:Math.cos(a*2.39),pieces:[]};pendants.push(pivot);
        const suspend=(mat,offset,w,h,d,shape)=>{
          const mesh=put(mat,x,y-offset,z,w,h,d,shape);
          mesh.userData.drop={pivot,offset};
        };
        suspend(steel,len*.5,.022,len,.022);
        suspend(steel,len,.068,.035,.068,pole);
        suspend(fixture,len+.123,.108,.132,.108,globe);
      }
    }else{
      for(let i=-16;i<=16;i++){
        if(i%3===0)put(fixture,i*1.27,4.05,-.705,.98,.049,.033);
        put(fixture,i*1.27,.43,-.38,.28,.041,.044);
      }
    }

    // The wet reflection sees the same station. Batch fixed, repeated parts once.
    for(const group of [fixed,train]){
      const buckets=new Map();
      for(const mesh of group.children){
        if(!mesh.isMesh)continue;
        const key=[mesh.geometry.id,mesh.material.id,mesh.castShadow,mesh.receiveShadow].join('|');
        if(!buckets.has(key))buckets.set(key,[]);
        buckets.get(key).push(mesh);
      }
      for(const batch of buckets.values()){
        if(batch.length<3)continue;
        const first=batch[0],merged=new T.InstancedMesh(first.geometry,first.material,batch.length);
        merged.castShadow=first.castShadow;merged.receiveShadow=first.receiveShadow;
        batch.forEach((mesh,i)=>{
          mesh.updateMatrix();merged.setMatrixAt(i,mesh.matrix);
          const drop=mesh.userData.drop;
          if(drop){
            drop.pivot.pieces.push({mesh,offset:drop.offset,merged,i});
            delete mesh.userData.drop;
          }
        });
        group.remove(...batch);group.add(merged);
      }
    }
    const rain=rainfall(G,street);
    const lampMist=street?null:stationLampMist(T,world);

    // The mirror is rendered at reduced resolution, then softened in the wet surface shader.
    const reflectionReady=reflectorModule.then(({Reflector})=>{
      if(G.disposed)return;
      const base=Reflector.ReflectorShader;
      const shader={
        uniforms:{...base.uniforms,groove:{value:new T.Vector3()},sectionOpen:{value:0},rainTime:{value:0},runoff:{value:new T.Vector3()},wetness:{value:0},brickLight:{value:new T.Color(G.rig.bounce)}},
        vertexShader:base.vertexShader.replace('varying vec4 vUv;',`varying vec4 vUv;
          varying vec2 stoneUV;varying vec3 worldPoint;`).replace('vUv =',`
          stoneUV=position.xy;worldPoint=(modelMatrix*vec4(position,1.)).xyz;
          vUv =`),
        fragmentShader:base.fragmentShader.replace('varying vec4 vUv;',`varying vec4 vUv;
          varying vec2 stoneUV;varying vec3 worldPoint;uniform float rainTime,wetness,sectionOpen;uniform vec3 runoff,groove;uniform vec3 brickLight;
          float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
          float noise(vec2 p){
            vec2 c=floor(p),f=fract(p);f=f*f*(3.-2.*f);
            return mix(mix(hash(c),hash(c+vec2(1,0)),f.x),
                       mix(hash(c+vec2(0,1)),hash(c+1.),f.x),f.y);
          }`).replace('vec4 base = texture2DProj( tDiffuse, vUv );',`
          vec2 p=vUv.xy/vUv.w;
          float grain=noise(stoneUV*3.6);
          // Water runs along the gutter in the alley, across the slope at the platform.
          vec2 run=${street?'vec2(.18*runoff.z,-runoff.x)':'vec2(runoff.x,.08*runoff.z)'};
          // A shallow sheet of runoff crosses each raised stone edge at an
          // angle. Direct light and the true reflected scene share this slope.
          vec2 tilt=${street?'vec2(.41*groove.y,-.63*groove.x)':'vec2(.67*groove.x,.29*groove.y)'};
          vec2 stream=stoneUV*vec2(.46,.92)+run*.28+tilt;
          float lowlands=noise(stoneUV*vec2(.46,.92))*.54+noise(stream)*.20+grain*.26;
          float puddle=smoothstep(.39,.69,lowlands+.235*sectionOpen);
          vec2 cell=floor(stoneUV*1.8),center=vec2(hash(cell),hash(cell+3.))*.6+.2;
          vec2 offset=fract(stoneUV*1.8)-center;
          float age=fract(rainTime*(.6+.43*hash(cell+6.))+hash(cell+1.));
          float ripple=sin((length(offset)-age*.36)*60.)*(1.-age)*smoothstep(.0,.07,age)
            *exp(-abs(length(offset)-age*.36)*30.);
          vec2 uneven=vec2(grain-.5,noise(stoneUV*5.8+13.)-.5);
          vec2 flow=run+tilt*1.24+vec2(.39,-.66)*groove.z*(.4+grain);
          vec2 drag=vec2(noise(stoneUV*vec2(.7,3.9)+flow)-.5,noise(stoneUV*vec2(4.2,.6)+flow.yx)-.5);
          vec2 paving=worldPoint.xz*vec2(1.36,3.2);
          paving.x+=.5*mod(floor(paving.y),2.);
          vec2 basalt=smoothstep(vec2(.012),vec2(.092),abs(fract(paving)-.5));
          float tooth=basalt.x*basalt.y;
          p+=(offset*ripple*.005+uneven*.0032+drag*vec2(.009,.024)*puddle+tilt*vec2(.013,.037)*(grain-.5))*wetness;
          vec2 blur=vec2(.0012,.0081)*mix(2.2,.45,puddle);
          vec3 base=texture2D(tDiffuse,p).rgb*.4;
          base+=(texture2D(tDiffuse,p+blur).rgb+texture2D(tDiffuse,p-blur).rgb)*.22;
          base+=(texture2D(tDiffuse,p+blur*2.).rgb+texture2D(tDiffuse,p-blur*2.).rgb)*.08;
          float fresnel=.045+.955*pow(1.-abs(normalize(cameraPosition-worldPoint).y),4.);
          ${street?`float seams=mix(.59,1.,tooth)*(.72+.28*grain);
            vec2 border=vec2(16.5,12.)-abs(stoneUV);
            float reflectance=mix(.082,.75,puddle);`:`float seams=smoothstep(.017,.069,min(abs(fract(stoneUV.x*.81)-.5),abs(fract(stoneUV.y*.94)-.5)));
            vec2 border=vec2(21.5,2.6)-abs(stoneUV);
            float reflectance=mix(.22,1.25,puddle);`}
          float edge=smoothstep(0.,.52,min(border.x,border.y));
          float mask=clamp(reflectance*seams*wetness*(.065+sqrt(fresnel))*edge,0.,.83);
          vec3 reflected=base*mix(vec3(.81,.89,.97),brickLight,.12)*mix(.83,1.11,puddle);
          // Thin films catch the warm window, darker pooled water holds
          // the cooler sky. Keep the bright shop reflection below clipping.
          reflected+=base*vec3(.12,.09,.045)*(1.-puddle)*smoothstep(.24,.72,grain);
          reflected/=1.+.115*reflected;
        `).replace('vec4( blendOverlay( base.rgb, color ), 1.0 )','vec4(reflected, mask)')
      };
      const mirror=new Reflector(new T.PlaneGeometry(street?33:43,street?24:5.2),{shader,textureWidth:768,textureHeight:384,multisample:0,clipBias:.002});
      mirror.material.transparent=true;
      mirror.material.depthWrite=false;
      mirror.renderOrder=1;
      mirror.rotation.x=-Math.PI/2;mirror.position.set(0,street?-.069:.587,street?8:-3);world.add(mirror);
      mirror.getReflectionCamera(G.camera).layers.disable(1);
      const renderReflection=mirror.onBeforeRender;
      let lastReflection;
      mirror.onBeforeRender=(...args)=>{
        const frame=G.nightwalk.reflectionFrame;
        if(!frame||!NarrativeCore.shouldUpdateWetReflection(lastReflection,frame))return;
        renderReflection.apply(mirror,args);
        lastReflection=frame;
        G.nightwalk.reflectionUpdates++;
      };
      G.nightwalk.mirror=mirror;G.extraDisposers.push(()=>mirror.dispose());
    }).catch(()=>{});

    const gl=G.renderer.getContext();
    const supportedSamples=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES);
    const samples=Math.max(0,...Array.from(supportedSamples||[]).filter(n=>n<=4));
    const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1)});
    const glowTarget=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
    const glowMaterial=new T.ShaderMaterial({
      depthTest:false,depthWrite:false,toneMapped:false,
      uniforms:{picture:{value:target.texture},stepSize:{value:new T.Vector2()},wide:{value:1}},
      vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 v;uniform sampler2D picture;uniform vec2 stepSize;uniform float wide;
      void main(){
        vec3 light=vec3(0.);
        for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){
          if(wide<.5&&(abs(x)>1||abs(y)>1))continue;
          vec3 c=texture2D(picture,v+vec2(float(x),float(y))*stepSize).rgb;
          float peak=max(c.r,max(c.g,c.b));
          light+=c*smoothstep(.47,1.52,peak)*exp(-.5*float(x*x+y*y))/mix(4.898,6.169,wide);
        }
        gl_FragColor=vec4(light,1.);
      }`
    });
    const glowScene=new T.Scene(),glowQuad=new T.Mesh(new T.PlaneGeometry(2,2),glowMaterial);
    glowQuad.frustumCulled=false;glowScene.add(glowQuad);
    const post=new T.ShaderMaterial({
      uniforms:{picture:{value:target.texture},glowMap:{value:glowTarget.texture},depthMap:{value:target.depthTexture},px:{value:new T.Vector2()},focus:{value:26},amount:{value:1},aperture:{value:0},bloom:{value:1},
        viewWorld:{value:G.camera.matrixWorld},viewSlope:{value:new T.Vector2()},mistDensity:{value:0},mistTint:{value:new T.Color()},
        mistLamp:{value:new T.Vector2(street?2.8:8,street?-3.4:11.48)},mistBounce:{value:new T.Color(street?'#9c849f':'#ad8a66')}},
      vertexShader:'varying vec2 pointUV;void main(){pointUV=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`varying vec2 pointUV;uniform sampler2D picture,depthMap,glowMap;uniform vec2 px,viewSlope,mistLamp;uniform float focus,amount,aperture,bloom,mistDensity;
      uniform mat4 viewWorld;uniform vec3 mistTint,mistBounce;
      void main(){
        float z=texture2D(depthMap,pointUV).x;
        float distance=.5*180./(180.-z*(180.-.5));
        float separation=abs(1.-focus/max(distance,.5));
        float physical=min(8.5,max(0.,separation-.085)*9.);
        float blur=amount*mix(min(5.,abs(distance-focus)*.18),physical,aperture);
        vec2 s=px*blur;
        vec3 col=texture2D(picture,pointUV).rgb;
        if(blur>.35){
          // Two interleaved rings give distant point lights a round core.
          vec2 a=s*vec2(.69,.21),b=s*vec2(-.21,.69);
          vec3 inner=texture2D(picture,pointUV+a).rgb+texture2D(picture,pointUV-a).rgb+
            texture2D(picture,pointUV+b).rgb+texture2D(picture,pointUV-b).rgb;
          vec3 outer=texture2D(picture,pointUV+a+b).rgb+texture2D(picture,pointUV-a-b).rgb+
            texture2D(picture,pointUV+a-b).rgb+texture2D(picture,pointUV-a+b).rgb;
          col=col*.24+inner*.124+outer*.066;
        }
        // Integrate an exponential height fog along the same ray that rendered the surface.
        vec3 ray=mat3(viewWorld)*vec3((pointUV*2.-1.)*viewSlope,-1.);
        float travel=min(distance,68.);
        vec3 eye=viewWorld[3].xyz;
        vec3 surface=eye+ray*travel;
        float start=max(0.,eye.y)*.83;
        float span=max(0.,surface.y)*.83-start;
        float density=exp(-start)*(abs(span)>.01?(1.-exp(-span))/span:1.);
        float air=min(.29,1.-exp(-mistDensity*density*travel*length(ray)));
        vec2 lightOffset=(surface.xz-mistLamp)*vec2(.14,.19);
        vec3 airColor=mix(mistTint,mistBounce,exp(-dot(lightOffset,lightOffset))*.48);
        col=mix(col,airColor,air);
        ${street?'':`
          // The isolated platform lamp backlights rain in a small volume.
          // Use the real lamp position so the glow follows the view.
          vec3 lampRay=vec3(mistLamp.x,4.32,mistLamp.y)-eye;
          float nearest=clamp(dot(ray,lampRay)/dot(ray,ray),0.,distance+.35);
          vec3 miss=lampRay-ray*nearest;
          float penumbra=exp(-length(miss)*3.9)*min(1.,mistDensity*16.);
          col+=vec3(.28,.131,.046)*penumbra;
        `}

        vec2 q=(pointUV-.5)*vec2(1.1,.85);
        if(bloom>0.){
          vec2 radius=px*9.;
          vec3 halo=texture2D(glowMap,pointUV).rgb*.22;
          halo+=(texture2D(glowMap,pointUV+vec2(radius.x,0.)).rgb+
                 texture2D(glowMap,pointUV-vec2(radius.x,0.)).rgb+
                 texture2D(glowMap,pointUV+vec2(0.,radius.y)).rgb+
                 texture2D(glowMap,pointUV-vec2(0.,radius.y)).rgb)*.068;
          float core=max(col.r,max(col.g,col.b));
          col+=halo*.75*bloom*(1.-.50*smoothstep(.55,1.6,core));
        }
        gl_FragColor=vec4(col*(1.-smoothstep(.13,.69,length(q))*.52),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    });
    const screen=new T.Scene(),quad=new T.PlaneGeometry(2,2);
    const display=new T.Mesh(quad,post);display.frustumCulled=false;screen.add(display);
    G.extraDisposers.push(()=>{target.dispose();quad.dispose();post.dispose();glowTarget.dispose();glowMaterial.dispose();glowQuad.geometry.dispose();});
    G.camera.far=180;
    G.camera.updateProjectionMatrix();
    G.camera.layers.enable(1);
    G.nightwalk={kind,street,sectionOpen,circuits,journey,groove,pendants,hinge:boardPosition?.hinge,district,board,texture,outgoing,outgoingTexture,panel,particles,sign,train,trainBeam,trainHeadlight,cabinWindows,rain,lampMist,
      sky,skyBrush:skyCanvas.getContext('2d'),skyColor:new T.Color(),tones,trackWetness,headlightSpill,boardBounce,target,samples,glowTarget,glowMaterial,glowScene,post,screen,
      screenCamera:new T.Camera(),key:'',boardRevision:0,reflectionUpdates:0,signView:new T.Vector3(),surfaces:surfaces.status,
      preparing:true};
    G.renderer.shadowMap.needsUpdate=true;

    // Compile the final textured variants, including cars outside the first
    // view. Without this pass Three blocks again as each type of window enters.
    const scene=G.nightwalk;
    Promise.all([surfaces.ready(),reflectionReady]).then(async()=>{
      if(G.disposed)return;
      const {renderer,camera}=G;
      const previous=renderer.getRenderTarget();
      const tasks=[];
      try{
        renderer.setRenderTarget(target);
        tasks.push(renderer.compileAsync(world,camera));
        renderer.setRenderTarget(glowTarget);
        tasks.push(renderer.compileAsync(glowScene,scene.screenCamera));
        renderer.setRenderTarget(null);
        tasks.push(renderer.compileAsync(screen,scene.screenCamera));
      }finally{
        renderer.setRenderTarget(previous);
      }
      await Promise.all([...tasks,surfaces.upload()]);
    }).catch(e=>{
      // Optional warmup can fail on a context being replaced. A live context
      // can still compile normally at first draw.
      if(!G.disposed)scene.compileError=e.message;
    }).finally(()=>{
      if(!G.disposed){scene.preparing=false;requestVisualPreview();}
    });
  }

  // The camera travels around a point in the set. The sign is the anchor
  // on the station, while the alley keeps the centre of the shop in view.
  // Angle and elevation are out of phase so the return is a different shot.
  function followArc(scene,eye,aim,seconds,aspect,p,s,dt){
    const {street}=scene,move=p.autoCamera&&!s.reduced;
    const narrow=clamp((1.54-aspect)/.72);
    // Only the long musical phrase influences the camera. The onsets and
    // high frequencies still move steam, drops and lanterns independently.
    const phrase=s.story||{};
    const open=move?clamp(.91*s.lift+.1*(phrase.lead||0)+.14*(phrase.wake||0)):0;
    if(!move)scene.tracking=0;
    else if(!s.paused&&!s.seeking)scene.tracking=open+((scene.tracking||0)-open)*Math.exp(-dt*.96);
    const lift=scene.tracking||0;
    const angle=(street?.52:2.64)+(move?seconds*(street?.208:.176):0);
    const swing=Math.cos(angle),rise=Math.sin(angle);
    if(street){
      // Keep the near eye inside the covered arcade and let the close
      // shopfronts pass at the edges. The puddles share the same projection.
      const radius=16.45+1.52*rise-2.21*lift+narrow*3.2;
      const bearing=-swing*Math.asin((3.88+.21*lift)/radius);
      eye.set(radius*Math.sin(bearing),1.91+.51*swing+.32*rise+.57*lift,
        -3.8+radius*Math.cos(bearing));
      aim.set(swing*(1.82-.98*narrow),3.48+.24*rise+.41*lift,-3.8);
    }else{
      // Arc inside the clear sector between the nearest lamp and the
      // right-hand catenary. Rails and the departing train stay below the sign.
      const bearing=(49+15.4*swing+3*narrow-6.1*lift)*Math.PI/180;
      const radius=16.26+1.74*swing+1.56*rise-1.53*lift+.65*scene.directorSpace+narrow*4.1;
      const {x,z}=scene.sign.position;
      const sin=Math.sin(bearing),cos=Math.cos(bearing);
      eye.set(x+sin*radius,3.02+.86*swing+.54*rise+.65*lift,z+cos*radius);
      const offset=radius*(.102+.077*swing)*(.95-.6*narrow);
      aim.set(x-offset*cos,2.69+.20*rise+.13*lift,z+offset*sin);
    }
    return (street?41:38.5)+narrow*7;
  }

  function update(G,p,t,s,dt){
    const scene=G.nightwalk,{camera}=G;
    const crest=scene.sectionOpen.value=s.lift;
    const r=s.story||{travel:0,encore:0,lead:0,wake:0};
    scene.journey.value.set(r.travel,r.encore,r.lead,r.wake);
    const {low=0,mid=0,high=0}=s.groove||{};
    const bend=scene.groove.value;
    if(bend.x!==low||bend.y!==mid||bend.z!==high){
      bend.set(low,mid,high);
      for(const pivot of scene.pendants){
        const angle=.52*mid+.28*pivot.phase*low+.11*high*Math.sin(pivot.x);
        const sin=Math.sin(angle),cos=Math.cos(angle);
        for(const {mesh,offset,merged,i} of pivot.pieces){
          mesh.position.set(pivot.x+offset*sin,pivot.y-offset*cos,pivot.z);
          mesh.rotation.z=angle;mesh.updateMatrix();merged.setMatrixAt(i,mesh.matrix);
          merged.instanceMatrix.needsUpdate=true;
        }
      }
    }
    if(scene.hinge)scene.hinge.rotation.y=.09*r.lead+r.travel*(.37+.71*r.lead+.112*mid)+.31*r.encore;
    for(const {light,base,tint,from,to,delay} of scene.circuits){
      const mix=smooth((crest-delay)/.59);
      light.color.lerpColors(base,tint,mix);
      light.intensity=from+(to-from)*mix;
      if(scene.street){
        const x=light.position.x;
        if(Math.abs(x)<.2)light.intensity+=r.travel*19+r.encore*(36+86*crest);
        if(Math.abs(x)>5)light.intensity*=1.-r.encore*.74;
        if(x<-2)light.intensity*=1.-r.encore*.36;
      }else if(light.position.x>0)light.intensity*=1.-r.encore*.61;
    }
    scene.tint??=new G.T.Color();
    scene.startTime??=t;
    const stationTime=t-scene.startTime;
    const slide=p.autoCamera&&!s.reduced?Math.sin(stationTime*.12):0;
    const space=!scene.street&&p.autoCamera&&!s.reduced?s.directorSpace||0:0;
    scene.directorSpace=space;
    const {left=0,right=1}=p.inkArea||{};
    const inkAspect=camera.aspect*Math.min(1,(right-left)/.9);
    const track=p.platformView==='track',distance=Math.max(0,1.16-inkAspect)*11;
    const first=!scene.cameraTarget;
    const target=scene.cameraTarget??=new G.T.Vector3();
    const sight=scene.sight??=new G.T.Vector3(),aim=scene.aim??=new G.T.Vector3();
    const arc=p.platformView==='arc';
    let fov;
    if(arc)fov=followArc(scene,target,aim,stationTime,inkAspect,p,s,dt);
    else {
      if(scene.street)target.set((track?2.65:-2.09)+slide*.51,track?1.55:2.36,20.28+distance-slide*.41);
      else target.set((track?20.5:19.6)+slide*.71+space*.42,(track?2.41:3.94)+slide*.07+space*.18,
        (track?6.38:10.47)+distance-slide*.41+space*1.8);
      aim.set(scene.street?.52:-1.7,scene.street?3.73:2.67,scene.street?-2.53:2.45);
      fov=(scene.street?40:42)+space*2.5;
    }
    if(s.ambient){
      // A wider lens leaves room below the lit sign for immersive lyrics.
      // Drag changes only this view, preserving the user's stage camera.
      fov+=4.5;
      const dx=s.lookX*(scene.street?2.5:1.85);
      target.x+=scene.street?dx:-s.lookY*1.2;
      target.z+=scene.street?-s.lookY*.96:dx;
      target.y+=s.lookY*.65;
      aim.y-=.35+s.lookY*.32;
    }
    // Preserve the instant of a pause. A user changing framing while
    // paused can still move to the newly requested viewpoint.
    const reframe=scene.ambient!==s.ambient||scene.lookX!==s.lookX||scene.lookY!==s.lookY;
    scene.ambient=s.ambient;scene.lookX=s.lookX;scene.lookY=s.lookY;
    const control=reframe||scene.view!==p.platformView||scene.auto!==p.autoCamera||scene.aspect!==camera.aspect||scene.inkAspect!==inkAspect||scene.reduced!==s.reduced;
    scene.view=p.platformView;scene.auto=p.autoCamera;scene.aspect=camera.aspect;scene.inkAspect=inkAspect;scene.reduced=s.reduced;
    const hold=arc&&s.paused&&!s.seeking&&!control;
    const settle=first||s.reduced||s.seeking||s.paused&&control?1:hold?0:1-Math.exp(-dt*8);
    if(!hold&&camera.position.distanceToSquared(target)<.000001)camera.position.copy(target);
    else camera.position.lerp(target,settle);
    if(!hold&&sight.distanceToSquared(aim)<.000001)sight.copy(aim);
    else sight.lerp(aim,settle);
    if(!hold&&camera.fov!==fov){
      camera.fov=Math.abs(camera.fov-fov)<.02?fov:G.T.MathUtils.lerp(camera.fov,fov,settle);
      camera.updateProjectionMatrix();
    }
    // Move the optical centre when tools dock. Keep the lightbox attached to
    // its real surface and the reflected view in sync with the same lens.
    const goal=(1-left-right)*.5;
    const shift=first||s.reduced?goal:G.T.MathUtils.damp(scene.shift??0,goal,16,dt);
    const offset=Math.abs(shift-goal)<.0005?goal:shift;
    if(offset!==scene.shift||control){
      if(Math.abs(offset)>.0001)camera.setViewOffset(camera.aspect,1,camera.aspect*offset,0,camera.aspect,1);
      else if(camera.view?.enabled)camera.clearViewOffset();
      scene.shift=offset;
    }
    camera.lookAt(sight);
    camera.updateMatrixWorld();
    const late=Number(p.platformLight==='late');
    const blend=first||s.reduced?late:G.T.MathUtils.damp(scene.lightMix,late,6.6,dt);
    const mix=Math.abs(blend-late)<.001?late:blend;
    const {blue,late:dusk}=scene.tones;
    if(mix!==scene.lightMix){
      const lerp=G.T.MathUtils.lerp;
      scene.lightMix=mix;
      G.world.fog.color.lerpColors(blue.fog,dusk.fog,mix);G.world.fog.density=lerp(blue.density,dusk.density,mix);
      G.ambient.color.lerpColors(blue.fill,dusk.fill,mix);G.ambient.groundColor.lerpColors(blue.bounce,dusk.bounce,mix);
      G.ambient.intensity=lerp(blue.intensity,dusk.intensity,mix)*(scene.street?.77:.84);
      G.sun.position.set(scene.street?11:-14,scene.street?9:18,scene.street?-5:9);
      G.sun.color.lerpColors(blue.sun,dusk.sun,mix);
      G.sun.intensity=lerp(scene.street?.91:1.12,.57,mix);
      scene.post.uniforms.mistTint.value.lerpColors(blue.haze,dusk.haze,mix);
      const skyStep=Math.round(mix*48);
      if(scene.skyStep!==skyStep){
        scene.skyStep=skyStep;
        const c=scene.skyBrush,color=scene.skyColor,amount=skyStep/48;
        NightwalkDistrict.sky(c,scene.tones,amount,color);scene.sky.needsUpdate=true;
      }
    }
    const slope=Math.tan(camera.fov*Math.PI/360),wetAir=NarrativeCore.weatherCoverage(p.weather);
    scene.post.uniforms.viewSlope.value.set(slope*camera.aspect,slope);
    scene.post.uniforms.mistDensity.value=scene.street?.01+.032*wetAir:.012+.046*wetAir;
    // Retain the ambient service when the score is silent. Each passage
    // has an approach, a long platform pass and a departure out of frame.
    // A fixed media position gives the same pose even after a seek.
    const scheduled=r.gain>0;
    const ticket=r.encore>0?r.encore:r.travel;
    const second=smooth(r.encore/.47);
    const progress=.5+Math.sin(Math.asin(2*ticket-1)/3);
    const coachX=-38+39*progress+54*progress**4+13*second;
    if(r.encore<1)scene.lastDeparture=undefined;
    else scene.lastDeparture??=stationTime;
    const resumed=stationTime-(scene.lastDeparture??stationTime);
    const service=resumed>4?(resumed-4)*5.2%126-40:coachX;
    const trainX=s.reduced?-14:scheduled?service:stationTime*5.2%126-40;
    const trainNose=trainX+5.06;
    scene.train.position.x=trainX;
    scene.train.visible=!scene.street&&trainX<49;
    const trainLight=scene.train.visible?smooth((trainX+40)/8)*(1-smooth((trainX-39)/10)):0;
    scene.headlightSpill.value.set(trainNose,trainLight);
    if(scene.trainHeadlight){
      scene.trainHeadlight.position.x=trainNose;
      scene.trainHeadlight.target.position.x=trainX+21;
      scene.trainHeadlight.color.setRGB(1.-.41*second,.60+.16*second,.32+.68*second);
      scene.trainHeadlight.intensity=105*trainLight;
    }
    if(scene.trainBeam){
      scene.trainBeam.visible=trainLight>.005&&p.weather>.04&&state.qualityLevel>0;
      scene.trainBeam.material.uniforms.strength.value=wetAir*.043*trainLight;
    }
    const effects=G.effectsQuality??state.qualityLevel;
    const flow=s.flow;
    const stone=wetAir<=.65?wetAir*1.4:.91+(wetAir-.65)*(.09/.35);
    scene.trackWetness.value=clamp(stone);
    scene.musicLight=s.musicLight||0;
    if(scene.lampMist){
      scene.lampMist.visible=p.weather>.02&&state.qualityLevel>0;
      scene.lampMist.count=[4,7,10][effects];
      scene.lampMist.material.uniforms.wetAir.value=wetAir*(1.3+1.6*crest);
      scene.lampMist.material.uniforms.crosswind.value=flow.shear+.69*crest+1.54*r.wake-1.26*second+1.06*mid+.56*high;
    }
    const mirrorSize=[384,576,768][effects];
    if(scene.mirror){
      scene.mirror.visible=p.weather>.02;
      scene.mirror.material.uniforms.rainTime.value=s.reduced?0:t+flow.wind*.5;
      scene.mirror.material.uniforms.runoff.value.set(flow.road,flow.wind,flow.mist);
      scene.mirror.material.uniforms.wetness.value=scene.trackWetness.value;
      scene.mirror.material.uniforms.sectionOpen.value=crest;
      scene.mirror.material.uniforms.groove.value.copy(bend);
      const buffer=scene.mirror.getRenderTarget();
      if(scene.mirror.visible&&buffer.width!==mirrorSize)buffer.setSize(mirrorSize,mirrorSize/2);
    }
    updateRain(scene.rain,t+flow.wind*.23,wetAir*p.weatherDensity,!s.reduced,effects,trainLight?trainNose:Infinity,trainLight,flow.shear*1.6+1.34*mid+1.07*high+crest*(scene.street?.3:1.26)+(scene.street?0:2.1*r.wake-2.5*second),crest);
    const stageTitle=scene.street?'霓虹后巷':'末班雨站';
    const sectionLabel=s.betweenLyrics?(s.section==='outro'?'尾奏':'间奏'):'';
    const vocal=sectionLabel?null:s.line;
    const text=s.ambient?(scene.street?'深夜食堂':'末班车 · 23:58'):sectionLabel||vocal?.text||s.trackTitle||stageTitle;
    const family=p.platformFontFamily||'"Segoe UI","Microsoft YaHei",sans-serif';
    const style=p.platformLayout==='scene'?(scene.street?'stagger':'center'):p.platformLayout;
    const layoutKey=JSON.stringify([text,p.platformSize,family,p.fontVersion]);
    if(scene.layoutKey!==layoutKey){
      scene.layoutKey=layoutKey;
      scene.fit=NarrativeLEDLayout.boardLayout(scene.board.getContext('2d'),text,1290,258,{size:Math.round(126*p.platformSize/100),min:51,weight:650,family});
    }
    const fit=scene.fit,elapsed=Math.max(0,s.time-(s.line?.t||0));
    const timingKey=JSON.stringify([s.key,layoutKey,p.platformReveal,s.duration]);
    if(scene.timingKey!==timingKey){
      scene.timingKey=timingKey;
      const plan=p.platformReveal==='timed'&&vocal?ListeningEngine.sweepPlan(vocal,{t:vocal.t+s.duration}):null;
      scene.cueRanges=plan?.ranges||[];scene.timed=!!plan?.timed;
      scene.pageStarts=NarrativeLEDLayout.pageStarts(fit,text,scene.cueRanges,s.line?.t||0,s.duration);
    }
    const page=Math.max(0,scene.pageStarts.findLastIndex(start=>elapsed>=start));
    const caption=sectionLabel?s.trackTitle||'':vocal?(p.boardTranslation?vocal.trans||'':''):s.trackArtist||'';
    const key=JSON.stringify([text,page,caption,layoutKey,style,s.key,p.platformReveal,p.subtitleFamily,p.subtitleVersion]);
    const delta=s.time-scene.mediaTime;
    const continuous=scene.track===s.track&&scene.revision===s.revision&&delta>=0&&delta<.25&&!s.seeking;
    const nextCue=scene.cueIndex!==s.index;
    const adjacent=scene.cueIndex===s.index-1;
    scene.cueIndex=s.index;
    scene.track=s.track;scene.revision=s.revision;scene.mediaTime=s.time;
    if(!continuous||s.reduced)scene.handoffAt=undefined;
    if(key!==scene.key){
      scene.boardRevision++;
      scene.handoffAt=undefined;
      const duration=nextCue
        ? adjacent&&s.line&&s.previous?LyricPresentation.handoffTiming(s.line.t,s.line.t+s.duration,s.previous.t).exit:0
        : Math.min(.18,s.duration*.22);
      if(scene.key&&continuous&&!s.reduced&&!s.paused&&duration>0){
        // Rotate the two existing surfaces. No canvas copy or second GPU
        // texture upload is needed at a lyric boundary.
        [scene.outgoing,scene.board]=[scene.board,scene.outgoing];
        [scene.outgoingTexture,scene.texture]=[scene.texture,scene.outgoingTexture];
        scene.panel.uniforms.ink.value=scene.texture;
        scene.panel.uniforms.outgoing.value=scene.outgoingTexture;
        scene.panel.uniforms.priorProgress.value=scene.panel.uniforms.progress.value;
        scene.handoffAt=nextCue?Math.max(s.time-delta,s.line?.t??s.time):s.time;
        scene.handoffDuration=duration;
      }
      const ctx=scene.board.getContext('2d');
      scene.key=key;ctx.fillStyle='#000';ctx.fillRect(0,0,scene.board.width,scene.board.height);
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.direction='ltr';ctx.font='32px "Microsoft YaHei"';ctx.fillStyle='#536978';
      ctx.fillText(scene.street?stageTitle:'夜 行 线   ·   02',768,60);
      ctx.fillStyle='#142530';ctx.fillRect(112,106,1312,2);
      const rows=NarrativeLEDLayout.boardRows(ctx,fit,page,{width:scene.board.width,top:116,bottom:394,style,family,weight:650,source:text,direction:ListeningEngine.textDirection});
      const ranges=scene.cueRanges,anchors=[];
      const start=rows[0].offset,last=rows.at(-1),end=last.offset+last.text.length;
      scene.boardTypography={family,style,rows:rows.map(({text,left,y,font})=>({text,left,y,font})),
        timed:scene.timed,sweep:ranges.length>0};
      ctx.textAlign='left';
      for(const row of rows){
        ctx.direction=row.rtl?'rtl':'ltr';
        ctx.font=row.font;
        ctx.fillStyle=NarrativeLEDLayout.boardRamp(ctx,row,ranges,s.line?.t||0,s.duration,start,end,anchors,scene.street);
        ctx.fillText(row.text,row.left,row.y);
      }
      scene.particles.load(anchors,fit.size,scene.street);
      if(caption){
        ctx.textAlign='center';ctx.direction=ListeningEngine.textDirection(caption);
        ctx.font='36px '+(p.subtitleFamily||family);ctx.fillStyle='#84929d';
        ctx.fillText(caption,768,429,1312);
      }
      scene.texture.needsUpdate=true;
    }
    const fade=Math.min(s.duration*.43,.56*Math.max(.1,p.pace));
    scene.panel.uniforms.handoff.value=scene.handoffAt===undefined?1:
      NarrativeCore.smooth((s.time-scene.handoffAt)/scene.handoffDuration);
    const pageStart=scene.pageStarts[page],pageDuration=(scene.pageStarts[page+1]??s.duration)-pageStart;
    const intro=Math.max(.04,Math.min(fade,pageDuration*.72)),entryProgress=clamp((elapsed-pageStart)/intro);
    const animated=!s.reduced&&!!vocal&&pageDuration>=.42;
    scene.panel.uniforms.panelRows.value.set(fit.pages[page].length,fit.lineHeight/480,Number(animated));
    scene.panel.uniforms.phrase.value.set(scene.boardTypography.sweep?s.duration:intro,crest,G.canvas.height,wetAir);
    scene.particles.motes.visible=animated&&effects>0&&(scene.street||wetAir>.01);
    scene.panel.uniforms.progress.value=s.reduced||!vocal||s.duration<.10?1:scene.boardTypography.sweep?clamp(elapsed/s.duration):entryProgress;
    scene.panel.uniforms.inkTint.value.set('#f8f2e6');
    if(p.color)scene.panel.uniforms.inkTint.value.lerp(scene.tint.set(p.color),.32);
    const handoffLight=scene.street?1:NarrativeCore.signHandoffLight(scene.panel.uniforms.handoff.value);
    scene.panel.uniforms.power.value=(scene.street?.93:.97)*handoffLight;
    scene.panel.uniforms.time.value=scene.boardTypography.sweep?elapsed:elapsed-pageStart;
    if(scene.boardBounce){
      const {inkTint,priorProgress,progress,handoff}=scene.panel.uniforms;
      const cueLight=G.T.MathUtils.lerp(smooth(priorProgress.value),smooth(progress.value),handoff.value);
      scene.boardBounce.light.value.copy(inkTint.value).multiplyScalar((.042+.070*cueLight*handoffLight)*1.32);
    }
    scene.post.uniforms.amount.value=p.platformFocus;
    scene.post.uniforms.aperture.value=p.spatialDepth||0;
    scene.post.uniforms.bloom.value=p.platformBloom*.64*p.sceneGlow;
    scene.post.uniforms.focus.value=-scene.signView.copy(scene.sign.position).applyMatrix4(camera.matrixWorldInverse).z;
    if(scene.mirror?.visible){
      const {progress,handoff,power}=scene.panel.uniforms;
      const {x,y,z}=camera.position;
      scene.reflectionFrame={
        time:t,
        quality:state.qualityLevel,
        // Reproject immediately on a new camera, lyric, light or target size.
        sceneKey:[camera.aspect,camera.fov,scene.shift,mirrorSize,p.platformView,p.autoCamera,p.platformLight,
          p.exposure,p.color,wetAir,p.weatherDensity,s.reduced,scene.boardRevision,scene.surfaces.loaded].join('|'),
        // Treat the sub-visible tail of the audio envelope as settled.
        motionKey:[low.toFixed(3),mid.toFixed(3),high.toFixed(3),crest.toFixed(3),r.travel.toFixed(3),r.encore.toFixed(3),r.lead.toFixed(3),r.wake.toFixed(3),x.toFixed(3),y.toFixed(3),z.toFixed(3),mix.toFixed(4),
          t,scene.train.visible?trainX:0,progress.value,handoff.value,power.value.toFixed(3),flow.road.toFixed(3),flow.wind.toFixed(3),flow.mist.toFixed(3)].join('|'),
        // Keep interactive framing and the final paused view aligned with the mirror.
        immediate:s.paused||s.seeking||s.reduced||control||!arc&&camera.position.distanceToSquared(target)>.05**2
      };
    }
  }

  function render(G){
    const {renderer,canvas,world,camera,nightwalk:scene}=G;
    const width=canvas.width,height=canvas.height;
    const samples=state.qualityLevel===0?0:scene.samples;
    if(scene.target.samples!==samples){scene.target.dispose();scene.target.samples=samples;}
    if(scene.target.width!==width||scene.target.height!==height)scene.target.setSize(width,height);
    const gw=Math.max(1,Math.round(width/4)),gh=Math.max(1,Math.round(height/4));
    scene.post.uniforms.px.value.set(1/width,1/height);
    renderer.setRenderTarget(scene.target);
    renderer.render(world,camera);
    // Post processing replaces renderer.info with a single quad.
    const frame=renderer.info.render;
    scene.sceneDraws=frame.calls;scene.sceneTriangles=frame.triangles;
    if(scene.post.uniforms.bloom.value>0){
      if(scene.glowTarget.width!==gw||scene.glowTarget.height!==gh)scene.glowTarget.setSize(gw,gh);
      scene.glowMaterial.uniforms.stepSize.value.set(2.5/width,2.5/height);
      scene.glowMaterial.uniforms.wide.value=Number((G.effectsQuality??state.qualityLevel)>0);
      renderer.setRenderTarget(scene.glowTarget);
      renderer.render(scene.glowScene,scene.screenCamera);
    }
    renderer.setRenderTarget(null);
    renderer.render(scene.screen,scene.screenCamera);
  }
  window.NarrativeNightwalk={build,update,render};
})();

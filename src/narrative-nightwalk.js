/* Last train platform. The sign, lights and their reflections share the same scene. */
(() => {
  'use strict';
  const {clamp,smooth}=NarrativeCore;
  const lamps=[
    [-8,-3.88,'#ffc28c',39],[-1,-1.65,'#ffcb99',32],
    [6.1,-1.65,'#ffc594',32],[16,-1.65,'#adcfff',26],[11,4.7,'#ffd1a0',27]
  ];
  const lighting={
    blue:{sky:'#597990',zenith:'#17253d',fog:'#374e64',fill:'#bad8ed',bounce:'#785d50',sun:'#acc9e6',haze:'#607d96',intensity:1.10,density:.028},
    late:{sky:'#2c4058',zenith:'#101629',fog:'#27394e',fill:'#91afcf',bounce:'#59434a',sun:'#9aafd5',haze:'#425a76',intensity:.76,density:.034}
  };
  const rainCapacity=[430,1050,1800];
  function rainfall(G){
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
    const splashGeometry=new T.BufferGeometry(),splashPositions=new Float32Array(240*3);
    splashGeometry.setAttribute('position',new T.BufferAttribute(splashPositions,3).setUsage(T.DynamicDrawUsage));
    const splash=new T.Points(splashGeometry,new T.PointsMaterial({
      color:'#d7d2c2',map:sprite,size:.055,transparent:true,opacity:.64,depthWrite:false
    }));
    splash.frustumCulled=false;splash.layers.set(1);world.add(splash);
    return {mesh,positions,colors,drops,splash,splashPositions};
  }

  function updateRain(rain,t,weather,enabled,quality,trainNose,trainLight){
    if(rain.time===t&&rain.weather===weather&&rain.enabled===enabled&&rain.quality===quality&&rain.trainNose===trainNose&&rain.trainLight===trainLight)return;
    Object.assign(rain,{time:t,weather,enabled,quality,trainNose,trainLight});
    const {mesh,positions,colors,drops,splash,splashPositions}=rain;
    mesh.visible=splash.visible=enabled&&weather>0;
    if(!mesh.visible){rain.count=rain.impacts=rain.lit=0;return;}
    const capacity=rainCapacity[quality]??rainCapacity[1];
    const count=Math.min(capacity,Math.round(capacity*.74*weather));
    const hash=NarrativeCore.hash;
    const wind=.53+.38*Math.sin(t*.79)+.24*Math.sin(t*1.83);
    let spray=0,lit=0;
    for(let i=0;i<count;i++){
      const d=drops[i],height=d.roof?3.35:11.2;
      const age=d.phase+t*d.speed/height;
      const cycle=Math.floor(age);
      const phase=age-cycle;
      if(cycle!==d.cycle){
        d.cycle=cycle;
        const seed=d.seed+cycle*173.3;
        d.x=(hash(seed)-.5)*52;
        d.z=hash(seed+1)*39-19;
        d.drift=(hash(seed+2)-.45)*.9;
      }
      const x=d.x+phase*(wind+d.drift)+.14*Math.sin(d.phaseWind+t*.7);
      const z=d.roof?-.72+d.z*.007:d.z;
      const floor=z<-.42&&z>-5.6?.61:-.065;
      const y=floor+(1-phase)*height;
      const tail=d.tail*d.speed*(d.roof?.75:1);
      const sheltered=!d.roof&&z<-.82&&z>-5.18&&y<4.19;
      let light=0,warm=0;
      for(let k=0;k<lamps.length;k++){
        const [lx,lz]=lamps[k],dx=x-lx,dz=z-lz,dy=y-(k===4?4.35:3.75);
        if(dy>.1)continue;
        const cone=Math.max(0,1-(dx*dx+dz*dz)/(1.25+dy*dy*.74));
        const value=cone/(1+dy*dy*.53);
        light+=value;warm+=value*(k===3?0:1);
      }
      const ahead=x-trainNose;
      if(!sheltered&&ahead>0&&ahead<17){
        const across=Math.abs(z-2.38),rise=Math.abs(y-(.88-ahead*.035));
        const beam=trainLight*(1-ahead/17)*Math.max(0,1-Math.hypot(across*.82,rise)/(.75+ahead*.12));
        if(beam>.04){light+=beam*1.5;warm+=beam;lit++;}
      }
      const j=i*6,brightness=sheltered?0:.11+Math.min(.7,light*.62);
      positions[j]=x;positions[j+1]=y;positions[j+2]=z;
      positions[j+3]=x-(wind+d.drift)*tail/height;positions[j+4]=y+tail;positions[j+5]=z+.04*tail;
      const color=i*8,tint=Math.min(1,warm);
      colors[color]=.29+.32*tint;colors[color+1]=.39+.08*tint;colors[color+2]=.53-.18*tint;colors[color+3]=brightness;
      colors[color+4]=colors[color];colors[color+5]=colors[color+1];colors[color+6]=colors[color+2];colors[color+7]=0;
      if(quality!==0&&!sheltered&&phase>.976&&spray<splashPositions.length){
        const bounce=(phase-.976)/.024,angle=d.phaseWind;
        splashPositions[spray++]=x+Math.cos(angle)*bounce*.13;
        splashPositions[spray++]=floor+.023+Math.sin(bounce*Math.PI)*.085;
        splashPositions[spray++]=z+Math.sin(angle)*bounce*.13;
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
    const {T}=G,loader=new T.TextureLoader(),status={loaded:0,failed:0};
    function load(name,channel){
      return new Promise((resolve,reject)=>{
        const texture=loader.load('assets/narrative/nightwalk/'+name+'-'+channel+'.jpg',image=>{
          if(G.disposed)image.dispose();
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
    return {apply,status};
  }

  function buildAlley(T,put,standard,emission,surfaces){
    const wall=standard('#293243',.78);
    const trim=standard('#182332',.41,.2);
    const concrete=standard('#51545a',.86);
    const window=emission('#eea76d',.38);
    const mint=emission('#79e0cf',1.7);
    const pink=emission('#f58cb5',1.42);
    const paint=standard('#8b7e60');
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
    for(const y of [.78,1.49,3.35])put(trim,0,y,z+.08,11.8,.072,.17);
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
    put(trim,.216,1.12,z+.12,1.43,.68,.10);
    put(glazing,.216,2.39,z+.118,1.36,1.74,.034);
    put(trim,.216,2.4,z+.153,.062,1.79,.08);
    put(mint,.64,1.61,z+.209,.036,.26,.024);
    put(mint,-4.7,3.72,z+.08,2.1,.12,.07);
    put(pink,4.6,3.72,z+.08,1.65,.10,.07);
    for(let i=0;i<13;i++)put(paint,(i-6)*2.7,.001,4.8,1.14,.015,.11);
    for(let i=0;i<10;i++)put(concrete,(i-4.5)*2.3,.12,z+2.3,2.25,.03,.14);
    for(let i=0;i<14;i++){
      const x=(i-6.5)*3.5,height=4+(i*13%11)*.68,depth=z-7-(i%3)*2.5;
      put(i%3?trim:wall,x,height*.5,depth,3.24,height,3.8);
      for(let row=1.4;row<height-.4;row+=1.45){
        if(NarrativeCore.hash(i*7+row)<.35)continue;
        put(window,x-.48,row,depth+1.91,.41,.54,.04);
        put(trim,x+.58,row,depth+1.95,.72,.23,.20);
      }
    }
    for(const x of [-8.2,8.7]){
      put(wall,x,4.2,-2,4.6,8.4,9);
      put(x<0?mint:pink,x<0?-5.85:6.35,4.95,1.2,.08,3.0,.48);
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
    return {x:0,y:5.47,z:z+.25};
  }

  function stationLampMist(T,world){
    const material=new T.ShaderMaterial({
      uniforms:{wetAir:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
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
      fragmentShader:`uniform float wetAir;varying vec2 beamUV;varying vec3 lightColor;
        void main(){
          float fall=1.-beamUV.y;
          float across=(beamUV.x-.5)/(.075+.28*fall);
          float shaft=exp(-across*across*1.8-fall*2.4);
          float ends=smoothstep(0.,.045,fall)*smoothstep(0.,.22,beamUV.y);
          gl_FragColor=vec4(lightColor,wetAir*shaft*ends*.23);
        }`
    });
    const mist=new T.InstancedMesh(new T.PlaneGeometry(1,1),material,10);
    const pose=new T.Object3D(),tint=new T.Color();
    for(let i=0;i<mist.count;i++){
      const trackside=i===9;
      pose.position.set(trackside?11:(i-4)*5.1+1,trackside?-.065:.60,trackside?4.7:-1.65);
      pose.scale.set(trackside?4.5:5,trackside?4.43:3.17,1);
      pose.updateMatrix();mist.setMatrixAt(i,pose.matrix);
      mist.setColorAt(i,tint.set(trackside?'#ffcf98':'#ffdfb4'));
    }
    mist.frustumCulled=false;world.add(mist);
    return mist;
  }

  function build(G,kind='rain_platform'){
    const {T,world}=G;
    const street=kind!=='rain_platform';
    const skyCanvas=document.createElement('canvas');skyCanvas.width=2;skyCanvas.height=192;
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
        shader.uniforms.trackWetness=trackWetness;
        shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 surfacePoint;')
          .replace('#include <project_vertex>',`vec4 surfacePosition=vec4(transformed,1.);
            #ifdef USE_INSTANCING
              surfacePosition=instanceMatrix*surfacePosition;
            #endif
            surfacePoint=(modelMatrix*surfacePosition).xyz;
            #include <project_vertex>`);
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
          varying vec3 surfacePoint;
          uniform float trackWetness;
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
            float warm=lightPool(vec2(2.8,-3.4),vec2(.25,.23));
            float cyan=lightPool(vec2(-6.3,1.),vec2(.30,.18));
            float rose=lightPool(vec2(7.,1.),vec2(.35,.21));
            vec3 wetPoolLight=warm*vec3(.18,.095,.042)+cyan*vec3(.033,.15,.16)+rose*vec3(.14,.05,.105);
          `:`
            float warm=lightPool(vec2(11.,5.),vec2(.33,.22));
            warm+=.64*lightPool(vec2(6.1,-.9),vec2(.46,.27));
            float blue=lightPool(vec2(16.,-.5),vec2(.46,.21));
            vec3 wetPoolLight=warm*vec3(.21,.106,.039)+blue*vec3(.048,.11,.18);
          `;
          shader.fragmentShader=shader.fragmentShader.replace('varying vec3 surfacePoint;',`varying vec3 surfacePoint;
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
              float across=exp(-pow((surfacePoint.z-2.38)/beamWidth,2.));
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
    let boardPosition;
    if(street){
      boardPosition=buildAlley(T,put,standard,emission,surfaces);
      for(const x of [-3.55,0,3.55]){
        const pendant=new T.PointLight('#ffd5a2',18,7,2);
        pendant.position.set(x,2.98,boardPosition.z-1.67);world.add(pendant);
      }
      for(const [x,color,power] of [[-4,'#8debd7',19],[3,'#ffc694',20],[8,'#d58acb',24]]){
        const lamp=new T.PointLight(color,power,10,2);
        lamp.position.set(x,2.6,boardPosition.z+1.4);world.add(lamp);
      }
      for(const [x,color] of [[-6.7,'#72a7c3'],[7.2,'#b798a7']]){
        const wash=new T.PointLight(color,18,9,2);
        wash.position.set(x,2.15,4.45);world.add(wash);
      }
    }else{
    put(stone,0,.27,-3,43,.63,5.2).receiveShadow=true;
    put(pale,0,.595,-.56,42,.026,.22);
    put(steel,0,.31,-.375,43,.18,.07);
    put(stone,0,.565,-.355,43,.073,.16);
    for(let i=-84;i<=84;i++){
      const x=i*.248;
      for(const z of [-.49,-.62])put(pale,x,.613,z,.042,.014,.041);
    }
    for(let i=-15;i<=15;i++)put(steel,i*1.28,.601,-.79,.027,.011,.45);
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
    // A taut contact wire hangs below a sagging messenger between cantilevers.
    const wire=standard('#373e46',.64,.28);
    function wireSegment(x1,y1,x2,y2,thickness){
      const dx=x2-x1,dy=y2-y1;
      const piece=put(wire,(x1+x2)/2,(y1+y2)/2,2.38,Math.hypot(dx,dy),thickness,thickness);
      piece.rotation.z=Math.atan2(dy,dx);
    }
    const supports=[-27.5,-9.5,8.5,26.5,44.5];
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
      put(i%2?cool:glass,x+.7,2.21,-4.61,.87,1.14,.024);
      for(const y of [1.9,2.08,2.40])put(roof,x+.7,y,-4.59,.66,.034,.016);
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

    // The station office and waiting bench form a warm pool behind the platform edge.
    put(masonry,-8,1.98,-4.48,6,2.79,.17);
    put(glass,-8.35,2.19,-4.38,3.05,1.32,.025);
    put(steel,-8.35,2.19,-4.35,.06,1.32,.035);
    put(steel,-8.35,2.19,-4.35,3.04,.05,.035);
    put(stone,-8.35,1.51,-4.32,3.29,.065,.19);
    put(steel,-6.08,1.81,-4.33,.92,2.37,.14);
    put(rail,-6.34,1.68,-4.24,.13,.045,.036);
    put(wood,-3.18,1,-3.43,2.6,.15,.58);
    put(wood,-3.18,1.34,-3.72,2.6,.31,.08);
    for(const x of [-4.23,-2.13])put(steel,x,.81,-3.43,.08,.44,.45);
    put(steel,-12.8,1.42,-3.94,.82,1.69,.58);
    put(cool,-12.8,1.62,-3.64,.58,.68,.04);
    put(steel,-12.8,1.16,-3.62,.61,.06,.035);
    put(steel,9,1.29,-3.85,2.7,1.38,.18);
    put(glass,9,1.48,-3.748,2.38,.64,.03);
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

    // Background railway buildings have irregular windows, rather than repeated lit blocks.
    const windows=new T.InstancedMesh(cube,new T.MeshBasicMaterial({color:'#e7ac74',toneMapped:false}),144);
    const node=new T.Object3D();let count=0;
    for(let i=0;i<22;i++){
      const x=(i-10.5)*3.9,z=-15-(i%4)*4.1,h=2.6+(i*7%9)*.77;
      put(i%3?masonry:roof,x,h/2,z,3.65,h,4.3);
      put(steel,x+.45,h+.2,z,.92,.39,1.1);
      for(let y=1.5;y<h-.35;y+=1.12)for(let side=-1;side<=1;side++){
        if(count>=windows.count||NarrativeCore.hash(i*39+y*7+side)<.66)continue;
        node.position.set(x+side*.86,y,z+2.16);node.scale.set(.32,.38,.025);node.updateMatrix();windows.setMatrixAt(count,node.matrix);
        windows.setColorAt(count++,new T.Color(side%2?'#947052':'#a1bedc'));
      }
    }
    windows.count=count;world.add(windows);
    for(const [x,z,color,strength] of lamps){
      const lamp=new T.SpotLight(color,strength*1.35,12,Math.PI*.33,.72,2);
      lamp.position.set(x,z===4.7?4.35:3.74,z);
      lamp.target.position.set(x+.25,.2,z+.28);
      world.add(lamp,lamp.target);
    }
    put(steel,11,2.2,4.7,.105,4.4,.105,pole);
    put(steel,11,4.51,4.7,.42,.08,.38);
    put(amber,11,4.41,4.7,.27,.14,.26);
    put(steel,11,4.325,4.7,.32,.035,.31);

    const bodywork=surfaces.apply(standard('#49677a',.47,.29),'blue_metal_plate',3.1,'#c6d1d4',.34,true);
    const trainRoof=surfaces.apply(standard('#324658',.58,.21),'blue_metal_plate',2.5,'#8b98a2',.36,true);
    const doorTrim=standard('#202d3b',.5,.28),windowTrim=standard('#1d232b',.5);
    const cabinWall=emission('#9f7958',.30),cabinShadow=emission('#766857',.18);
    const cabinStrip=emission('#f3d4a3',1.28),seats=emission('#526866',.12);
    const darkGlass=emission('#7894aa',.18);
    const cabinGlass=new T.MeshPhysicalMaterial({
      color:'#9dbccc',metalness:.18,roughness:.18,transparent:true,opacity:.20,depthWrite:false
    });
    const livery=standard('#aa8457',.48,.18),runningLight=emission('#fcd7a4',2.2);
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
        box(train,rail,x,2.35,z,9.48,.031,.027);
        box(train,rail,x,.79,z,9.31,.022,.024);
        for(const dx of [-4.38,0,4.38])box(train,doorTrim,x+dx,.89,z+side*.024,.33,.13,.015);
        for(const [bay,dx] of windowCenters.entries()){
          const glassZ=z+side*.013,inner=z-side*.42;
          box(train,bodywork,x+dx,1.455,z-side*.03,1.04,.19,.062);
          box(train,cabinWall,x+dx,1.85,inner,1.025,.70,.027);
          box(train,cabinShadow,x+dx,1.624,inner+side*.025,1.02,.23,.04);
          if((bay+i)%5!==0)box(train,cabinStrip,x+dx,2.13,inner+side*.075,.79,.045,.052);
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
    box(train,doorTrim,4.79,1.31,2.38,.11,2.26,1.71);
    box(train,darkGlass,4.86,1.99,2.38,.065,.61,1.31);
    box(train,doorTrim,4.91,1.99,2.38,.047,.61,.049);
    box(train,rail,4.87,.68,2.38,.095,.14,1.52);
    for(const z of [1.83,2.93])box(train,runningLight,4.93,.93,z,.067,.21,.22);
    const headlight=new T.SpotLight('#ffcb98',105,22,Math.PI*.165,.72,1.8);
    headlight.position.set(5.06,.91,2.38);headlight.target.position.set(21,.20,2.38);
    train.add(headlight,headlight.target);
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
      uniforms:{ink:{value:texture},outgoing:{value:outgoingTexture},handoff:{value:1},street:{value:Number(street)},progress:{value:1},priorProgress:{value:1},time:{value:0},power:{value:1},inkTint:{value:new T.Color("#f8f2e6")}},
      vertexShader:'varying vec2 uvPoint;void main(){uvPoint=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec2 uvPoint;uniform sampler2D ink,outgoing;uniform float progress,priorProgress,time,power,handoff,street;uniform vec3 inkTint;
        vec3 boardInk(vec3 stamp,float clock,float main){
          if(main<.5)return stamp;
          vec2 cue=stamp.gb/max(.004,stamp.r);
          float glow=smoothstep(cue.x,max(cue.x+.012,cue.y),clock);
          return vec3(stamp.r*(.43+.57*glow));
        }
        void main(){
          vec2 grid=uvPoint*vec2(370.,114.);
          vec2 aa=fwidth(grid);
          float pixel=1.-.12*smoothstep(.26,.52,length(fract(grid)-.5))*(1.-smoothstep(.24,.68,max(aa.x,aa.y)));
          float line=step(.17,uvPoint.y)*(1.-step(.774,uvPoint.y));
          float cellX=(floor(grid.x)+.5)/370.;
          float x=mix(cellX,uvPoint.x,smoothstep(.24,.85,aa.x));
          float scan=1.+.022*exp(-pow((uvPoint.y-fract(time*.18))*12.,2.));
          float glass=.014*exp(-pow((uvPoint.y+.28*uvPoint.x-.93)*8.,2.));
          float sweep=smoothstep(x-.11,x+.11,handoff*1.24-.12);
          float change=mix(handoff,sweep,street*line);
          float edge=4.*change*(1.-change);
          float band=sin(floor(grid.y/6.)*2.19+floor(handoff*12.)*.73);
          vec2 offset=vec2(street*line*edge*band*.004,0.);
          vec3 glyph=boardInk(texture2D(ink,uvPoint+offset).rgb,progress,line);
          vec3 previous=boardInk(texture2D(outgoing,uvPoint).rgb,priorProgress,line);
          vec3 signal=mix(previous,glyph,change)*inkTint;
          signal+=glyph*edge*line*mix(.055,.17,street)*mix(vec3(1.,.57,.71),vec3(.48,.82,1.),band*.5+.5);
          vec3 color=vec3(.007,.011,.017)+glass*vec3(.66,.8,1.)+signal*pixel*power*scan;
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const sign=new T.Mesh(new T.PlaneGeometry(9.2,2.27),panel);
    const {x,y,z}=boardPosition||{x:2.25,y:3.86,z:-.63};
    sign.position.set(x,y,z);world.add(sign);
    if(boardBounce)boardBounce.center.value.copy(sign.position);
    put(steel,x,y,z-.13,9.46,2.47,.19);
    put(rail,x,y+1.22,z-.01,9.38,.034,.04);
    if(!street)for(const px of [-2.15,6.65])put(steel,px,2.35,-.77,.13,3.52,.12);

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
        batch.forEach((mesh,i)=>{mesh.updateMatrix();merged.setMatrixAt(i,mesh.matrix);});
        group.remove(...batch);group.add(merged);
        G.extraDisposers??=[];G.extraDisposers.push(()=>merged.dispose());
      }
    }
    const rain=rainfall(G);
    const lampMist=street?null:stationLampMist(T,world);

    // The mirror is rendered at reduced resolution, then softened in the wet surface shader.
    import('./vendor/Reflector.js').then(({Reflector})=>{
      if(G.disposed)return;
      const base=Reflector.ReflectorShader;
      const shader={
        uniforms:{...base.uniforms,rainTime:{value:0},wetness:{value:0},brickLight:{value:new T.Color(G.rig.bounce)}},
        vertexShader:base.vertexShader.replace('varying vec4 vUv;',`varying vec4 vUv;
          varying vec2 stoneUV;varying vec3 worldPoint;`).replace('vUv =',`
          stoneUV=position.xy;worldPoint=(modelMatrix*vec4(position,1.)).xyz;
          vUv =`),
        fragmentShader:base.fragmentShader.replace('varying vec4 vUv;',`varying vec4 vUv;
          varying vec2 stoneUV;varying vec3 worldPoint;uniform float rainTime,wetness;uniform vec3 brickLight;
          float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
          float noise(vec2 p){
            vec2 c=floor(p),f=fract(p);f=f*f*(3.-2.*f);
            return mix(mix(hash(c),hash(c+vec2(1,0)),f.x),
                       mix(hash(c+vec2(0,1)),hash(c+1.),f.x),f.y);
          }`).replace('vec4 base = texture2DProj( tDiffuse, vUv );',`
          vec2 p=vUv.xy/vUv.w;
          float grain=noise(stoneUV*3.6);
          float lowlands=noise(stoneUV*vec2(.46,.92))*.74+grain*.26;
          float puddle=smoothstep(.39,.69,lowlands);
          vec2 cell=floor(stoneUV*1.8),center=vec2(hash(cell),hash(cell+3.))*.6+.2;
          vec2 offset=fract(stoneUV*1.8)-center;
          float age=fract(rainTime*(.6+.43*hash(cell+6.))+hash(cell+1.));
          float ripple=sin((length(offset)-age*.36)*60.)*(1.-age)
            *exp(-abs(length(offset)-age*.36)*30.);
          vec2 uneven=vec2(grain-.5,noise(stoneUV*5.8+13.)-.5);
          p+=(offset*ripple*.007+uneven*.0032)*wetness;
          vec2 blur=vec2(.0018,.0058)*mix(2.5,.36,puddle);
          vec3 base=texture2D(tDiffuse,p).rgb*.4;
          base+=(texture2D(tDiffuse,p+blur).rgb+texture2D(tDiffuse,p-blur).rgb)*.22;
          base+=(texture2D(tDiffuse,p+blur*2.).rgb+texture2D(tDiffuse,p-blur*2.).rgb)*.08;
          float fresnel=.045+.955*pow(1.-abs(normalize(cameraPosition-worldPoint).y),4.);
          ${street?`float seams=mix(.76,1.,smoothstep(.29,.67,grain));
            vec2 border=vec2(16.5,8.)-abs(stoneUV);
            float reflectance=mix(.12,1.08,puddle);`:`float seams=smoothstep(.017,.069,min(abs(fract(stoneUV.x*.81)-.5),abs(fract(stoneUV.y*.94)-.5)));
            vec2 border=vec2(21.5,2.6)-abs(stoneUV);
            float reflectance=mix(.19,1.24,puddle);`}
          float edge=smoothstep(0.,.52,min(border.x,border.y));
          float mask=reflectance*seams*wetness*sqrt(fresnel)*edge;
          vec3 reflected=base*mix(vec3(.81,.89,.97),brickLight,.12)*mix(.82,1.14,puddle);
        `).replace('vec4( blendOverlay( base.rgb, color ), 1.0 )','vec4(reflected, mask)')
      };
      const mirror=new Reflector(new T.PlaneGeometry(street?33:43,street?16:5.2),{shader,textureWidth:768,textureHeight:384,multisample:0,clipBias:.002});
      mirror.material.transparent=true;
      mirror.material.depthWrite=false;
      mirror.renderOrder=1;
      mirror.rotation.x=-Math.PI/2;mirror.position.set(0,street?-.069:.587,street?4:-3);world.add(mirror);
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
        mistLamp:{value:new T.Vector2(street?2.8:11,street?-3.4:4.7)},mistBounce:{value:new T.Color(street?'#9c849f':'#ad8a66')}},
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
          col=col*.40+(texture2D(picture,pointUV+s).rgb+texture2D(picture,pointUV-s).rgb+
              texture2D(picture,pointUV+s*vec2(-1.,1.)).rgb+texture2D(picture,pointUV+s*vec2(1.,-1.)).rgb)*.15;
        }
        // Integrate an exponential height fog along the same ray that rendered the surface.
        vec3 ray=mat3(viewWorld)*vec3((pointUV*2.-1.)*viewSlope,-1.);
        float travel=min(distance,68.);
        vec3 eye=viewWorld[3].xyz;
        vec3 surface=eye+ray*travel;
        float start=max(0.,eye.y)*.83;
        float span=max(0.,surface.y)*.83-start;
        float density=exp(-start)*(abs(span)>.01?(1.-exp(-span))/span:1.);
        float air=min(.35,1.-exp(-mistDensity*density*travel*length(ray)));
        vec2 lightOffset=(surface.xz-mistLamp)*vec2(.14,.19);
        vec3 airColor=mix(mistTint,mistBounce,exp(-dot(lightOffset,lightOffset))*.48);
        col=mix(col,airColor,air);
        vec2 q=(pointUV-.5)*vec2(1.1,.85);
        if(bloom>0.){
          vec2 radius=px*9.;
          vec3 halo=texture2D(glowMap,pointUV).rgb*.22;
          halo+=(texture2D(glowMap,pointUV+vec2(radius.x,0.)).rgb+
                 texture2D(glowMap,pointUV-vec2(radius.x,0.)).rgb+
                 texture2D(glowMap,pointUV+vec2(0.,radius.y)).rgb+
                 texture2D(glowMap,pointUV-vec2(0.,radius.y)).rgb)*.068;
          float core=max(col.r,max(col.g,col.b));
          col+=halo*bloom*(1.-.50*smoothstep(.55,1.6,core));
        }
        gl_FragColor=vec4(col*(1.-smoothstep(.18,.68,length(q))*.34),1.);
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
    G.nightwalk={kind,street,board,texture,outgoing,outgoingTexture,panel,sign,train,trainBeam,trainHeadlight,cabinWindows,rain,lampMist,
      sky,skyBrush:skyCanvas.getContext('2d'),skyColor:new T.Color(),tones,trackWetness,headlightSpill,boardBounce,target,samples,glowTarget,glowMaterial,glowScene,post,screen,
      screenCamera:new T.Camera(),key:'',boardRevision:0,reflectionUpdates:0,signView:new T.Vector3(),surfaces:surfaces.status};
    G.renderer.shadowMap.needsUpdate=true;
  }

  function update(G,p,t,s,dt){
    const scene=G.nightwalk,{camera}=G;
    scene.tint??=new G.T.Color();
    scene.startTime??=t;
    const stationTime=t-scene.startTime;
    const slide=p.autoCamera&&!s.reduced?Math.sin(stationTime*.12):0;
    const space=!scene.street&&p.autoCamera&&!s.reduced?s.directorSpace||0:0;
    scene.directorSpace=space;
    const track=p.platformView==='track',distance=Math.max(0,1.16-camera.aspect)*11;
    const first=!scene.cameraTarget;
    const target=scene.cameraTarget??=new G.T.Vector3();
    if(scene.street)target.set((track?3.8:6.8)+slide*1.25,track?3.9:8.1,19.7+distance-slide*.64);
    else target.set((track?13.7:13.2)+slide*1.5+space*.55,(track?3.15:7.3)+slide*.28+space*.45,
      (track?17.8:18.4)+distance-slide*.61+space*2.7);
    if(first||s.reduced||s.seeking||camera.position.distanceToSquared(target)<.000001)camera.position.copy(target);
    else camera.position.lerp(target,1-Math.exp(-dt*8));
    const fov=39+space*2.5;
    if(Math.abs(camera.fov-fov)>.02||!space&&camera.fov!==39){camera.fov=fov;camera.updateProjectionMatrix();}
    camera.lookAt(scene.street?0:1.7,scene.street?3.15:2.78,scene.street?-3.05:-1.25);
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
        const gradient=c.createLinearGradient(0,0,0,138);
        gradient.addColorStop(0,color.lerpColors(blue.zenith,dusk.zenith,amount).getStyle());
        gradient.addColorStop(1,color.lerpColors(blue.sky,dusk.sky,amount).getStyle());
        c.fillStyle=gradient;c.fillRect(0,0,2,192);scene.sky.needsUpdate=true;
      }
    }
    const slope=Math.tan(camera.fov*Math.PI/360),wetAir=NarrativeCore.weatherCoverage(p.weather);
    scene.post.uniforms.viewSlope.value.set(slope*camera.aspect,slope);
    scene.post.uniforms.mistDensity.value=scene.street?.014+.048*wetAir:.018+.065*wetAir;
    const trainX=s.reduced?-14:stationTime*5.2%126-40;
    const trainNose=trainX+5.06;
    scene.train.position.x=trainX;
    scene.train.visible=!scene.street&&trainX<49;
    const trainLight=scene.train.visible?smooth((trainX+40)/8)*(1-smooth((trainX-39)/10)):0;
    scene.headlightSpill.value.set(trainNose,trainLight);
    if(scene.trainHeadlight)scene.trainHeadlight.intensity=105*trainLight;
    if(scene.trainBeam){
      scene.trainBeam.visible=trainLight>.005&&p.weather>.04&&state.qualityLevel>0;
      scene.trainBeam.material.uniforms.strength.value=wetAir*.043*trainLight;
    }
    const effects=G.effectsQuality??state.qualityLevel;
    scene.trackWetness.value=wetAir<=.65?wetAir*1.4:.91+(wetAir-.65)*(.09/.35);
    scene.musicLight=s.musicLight||0;
    if(scene.lampMist){
      scene.lampMist.visible=p.weather>.02&&state.qualityLevel>0;
      scene.lampMist.count=[4,7,10][effects];
      scene.lampMist.material.uniforms.wetAir.value=wetAir*(1+.63*scene.musicLight);
    }
    const mirrorSize=[384,576,768][effects];
    if(scene.mirror){
      scene.mirror.visible=p.weather>.02;
      scene.mirror.material.uniforms.rainTime.value=s.reduced?0:t;
      scene.mirror.material.uniforms.wetness.value=scene.trackWetness.value;
      const buffer=scene.mirror.getRenderTarget();
      if(scene.mirror.visible&&buffer.width!==mirrorSize)buffer.setSize(mirrorSize,mirrorSize/2);
    }
    updateRain(scene.rain,t,wetAir*p.weatherDensity,!s.reduced,effects,trainLight?trainNose:Infinity,trainLight);
    const stageTitle=scene.street?'霓虹后巷':'末班雨站';
    const sectionLabel=s.betweenLyrics?(s.section==='outro'?'尾奏':'间奏'):'';
    const vocal=sectionLabel?null:s.line;
    const text=sectionLabel||vocal?.text||s.trackTitle||stageTitle,ctx=scene.board.getContext('2d');
    const family=p.platformFontFamily||'"Segoe UI","Microsoft YaHei",sans-serif';
    const style=p.platformLayout==='scene'?(scene.street?'stagger':'center'):p.platformLayout;
    const layoutKey=JSON.stringify([text,p.platformSize,family,p.fontVersion]);
    if(scene.layoutKey!==layoutKey){
      scene.layoutKey=layoutKey;
      scene.fit=NarrativeLEDLayout.boardLayout(ctx,text,1290,258,{size:Math.round(126*p.platformSize/100),min:51,weight:650,family});
    }
    const fit=scene.fit,elapsed=Math.max(0,s.time-(s.line?.t||0));
    const timingKey=JSON.stringify([s.key,layoutKey,p.platformReveal,s.duration]);
    if(scene.timingKey!==timingKey){
      scene.timingKey=timingKey;
      scene.cueRanges=p.platformReveal==='timed'&&vocal?ListeningEngine.sweepPlan(vocal,{t:vocal.t+s.duration}).ranges:[];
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
    if(!continuous||s.reduced||s.paused)scene.handoffAt=undefined;
    if(key!==scene.key){
      scene.boardRevision++;
      scene.handoffAt=undefined;
      const duration=nextCue
        ? adjacent&&s.line&&s.previous?LyricPresentation.handoffTiming(s.line.t,s.line.t+s.duration,s.previous.t).exit:0
        : Math.min(.18,s.duration*.22);
      if(scene.key&&continuous&&!s.reduced&&!s.paused&&duration>0){
        scene.outgoing.getContext('2d').drawImage(scene.board,0,0);
        scene.outgoingTexture.needsUpdate=true;
        scene.panel.uniforms.priorProgress.value=scene.panel.uniforms.progress.value;
        scene.handoffAt=nextCue?Math.max(s.time-delta,s.line?.t??s.time):s.time;
        scene.handoffDuration=duration;
      }
      scene.key=key;ctx.fillStyle='#000';ctx.fillRect(0,0,scene.board.width,scene.board.height);
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.direction='ltr';ctx.font='32px "Microsoft YaHei"';ctx.fillStyle='#536978';
      ctx.fillText(scene.street?stageTitle:'夜 行 线   ·   02',768,60);
      ctx.fillStyle='#142530';ctx.fillRect(112,106,1312,2);
      const rows=NarrativeLEDLayout.boardRows(ctx,fit,page,{width:scene.board.width,top:116,bottom:394,style,family,weight:650,source:text,direction:ListeningEngine.textDirection});
      const ranges=scene.cueRanges;
      const start=rows[0].offset,last=rows.at(-1),end=last.offset+last.text.length;
      scene.boardTypography={family,style,rows:rows.map(({text,left,y,font})=>({text,left,y,font})),
        timed:ranges.length>0&&ListeningEngine.sweepPlan(vocal,{t:vocal.t+s.duration}).timed,sweep:ranges.length>0};
      ctx.textAlign='left';
      for(const row of rows){
        ctx.direction=row.rtl?'rtl':'ltr';
        ctx.font=row.font;
        ctx.fillStyle=NarrativeLEDLayout.boardRamp(ctx,row,ranges,s.line?.t||0,s.duration,start,end);
        ctx.fillText(row.text,row.left,row.y);
      }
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
    const entryProgress=clamp((elapsed-pageStart)/Math.max(.04,Math.min(fade,pageDuration*.72)));
    scene.panel.uniforms.progress.value=s.reduced||!vocal||s.duration<.10?1:scene.boardTypography.sweep?clamp(elapsed/s.duration):entryProgress;
    scene.panel.uniforms.inkTint.value.set('#f8f2e6');
    if(p.color)scene.panel.uniforms.inkTint.value.lerp(scene.tint.set(p.color),.32);
    const handoffLight=scene.street?1:NarrativeCore.signHandoffLight(scene.panel.uniforms.handoff.value);
    scene.panel.uniforms.power.value=(scene.street?.93+.07*(s.features?.fastEnergy||0):.97)*handoffLight;
    scene.panel.uniforms.time.value=t;
    if(scene.boardBounce){
      const {inkTint,priorProgress,progress,handoff}=scene.panel.uniforms;
      const cueLight=G.T.MathUtils.lerp(smooth(priorProgress.value),smooth(progress.value),handoff.value);
      scene.boardBounce.light.value.copy(inkTint.value).multiplyScalar((.042+.070*cueLight*handoffLight)*(1+.56*scene.musicLight));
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
        sceneKey:[camera.aspect,camera.fov,mirrorSize,p.platformView,p.autoCamera,p.platformLight,
          p.exposure,p.color,wetAir,p.weatherDensity,s.reduced,scene.boardRevision,scene.surfaces.loaded].join('|'),
        // Treat the sub-visible tail of the audio envelope as settled.
        motionKey:[x.toFixed(3),y.toFixed(3),z.toFixed(3),mix.toFixed(4),
          t,scene.train.visible?trainX:0,progress.value,handoff.value,power.value.toFixed(3),scene.musicLight.toFixed(3)].join('|'),
        // Keep interactive framing and the final paused view aligned with the mirror.
        immediate:s.paused||s.seeking||s.reduced||camera.position.distanceToSquared(target)>.05**2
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

/* Real NYC Open Data / TUM LoD2 geometry. Lighting is an artistic reconstruction. */
(() => {
 'use strict';
 const root='assets/narrative/new-york/';
 const daylight={night:0,sunset:.52,dawn:1};
 const cityLighting=[
  {sky:'#111f30',fill:'#92b0d4',bounce:'#5f473d',sun:'#90abd3',ambient:.68,direct:.51,lamps:1,ground:.046},
  {sky:'#af928b',fill:'#cfbecb',bounce:'#a18b77',sun:'#ffb47e',ambient:.79,direct:2.12,lamps:.38,ground:.018},
  {sky:'#a9becb',fill:'#cdddec',bounce:'#a3a297',sun:'#fff1d8',ambient:.92,direct:2.76,lamps:.04,ground:.005}
 ];
 function build(G){
  const T=G.T,W=G.world,cv=document.createElement('canvas');cv.width=1280;cv.height=800;
  G.cityLighting=cityLighting.map(profile=>Object.fromEntries(Object.entries(profile).map(([name,value])=>[name,typeof value==='string'?new T.Color(value):value])));
  const context=cv.getContext('2d');context.fillStyle='#000';context.fillRect(0,0,cv.width,cv.height);
  const tex=new T.CanvasTexture(cv);tex.generateMipmaps=false;tex.minFilter=T.LinearFilter;G.textures.push(tex);
  const prior=document.createElement("canvas");prior.width=cv.width;prior.height=cv.height;
  const priorTexture=new T.CanvasTexture(prior);priorTexture.generateMipmaps=false;priorTexture.minFilter=T.LinearFilter;G.textures.push(priorTexture);
  G.lightMask={canvas:cv,texture:tex,prior,priorTexture};G.lyricProjection=new T.Matrix4();G.geographyStatus='loading';
  const field=G.lampField={lampText:{value:tex},lampCamera:{value:G.lyricProjection},lampFade:{value:0},lampWords:{value:1},strokeMode:{value:0},lampProgress:{value:1},lampDrift:{value:0},lastLampText:{value:priorTexture},lastLampCamera:{value:new T.Matrix4()}};
  const lightShader=" uniform sampler2D lampText; uniform mat4 lampCamera; uniform float lampFade,lampWords,lampProgress,lampDrift,strokeMode;uniform sampler2D lastLampText;uniform mat4 lastLampCamera;\n float letterAt(sampler2D map,mat4 camera,vec3 p,float current){\n  vec4 clip=camera*vec4(p,1.);\n  vec2 at=clip.xy/max(.001,clip.w)*.5+.5;at.y+=lampDrift*current;\n  if(clip.w<=0.||any(lessThan(at,vec2(0.)))||any(greaterThan(at,vec2(1.))))return 0.;\n  vec2 ink=texture2D(map,at).rg;float onset=ink.g/max(.005,ink.r);float rest=mix(.13,.018,strokeMode);float word=rest+(1.-rest)*smoothstep(-.01,.033,lampProgress-onset);return ink.r*mix(1.,word,lampWords*current);\n }\n float powered(vec3 p){return mix(letterAt(lastLampText,lastLampCamera,p,0.),letterAt(lampText,lampCamera,p,1.),lampFade);}\n float fixture(vec2 grid,float radius){\n  vec2 cell=abs(fract(grid)-.5),aa=clamp(fwidth(grid),vec2(.015),vec2(.5));\n  vec2 bars=1.-smoothstep(vec2(radius)-aa*.45,vec2(radius)+aa*.45,cell);\n  float a=max(aa.x,aa.y);return mix(bars.x*bars.y,radius*radius*4.,smoothstep(.19,.56,a));\n }";
  const u={reveal:{value:0},resolution:{value:900},night:{value:1},ortho:{value:null},current:{value:null},previous:{value:null},lightSize:{value:new T.Vector2(128,1)},lyricTint:{value:new T.Color('#ffc07a')}};
  G.cityLightUniforms=u;G.cityMaterials=[];
  const ortho=new T.TextureLoader().load(root+'ortho-2024.jpg',t=>{if(G.disposed)t.dispose();},undefined,()=>{if(!G.disposed)G.geographyStatus='error: 纽约航拍底图加载失败';});
  ortho.colorSpace=T.SRGBColorSpace;ortho.anisotropy=Math.min(8,G.renderer.capabilities.getMaxAnisotropy());G.textures.push(ortho);u.ortho.value=ortho;
  const material=new T.MeshStandardMaterial({color:'#c5c9cc',roughness:.79,metalness:.07});
  material.onBeforeCompile=s=>{
   Object.assign(s.uniforms,field);
   s.uniforms.nycCurrent=u.current;s.uniforms.nycPrevious=u.previous;s.uniforms.nycLightSize=u.lightSize;s.uniforms.nycReveal=u.reveal;s.uniforms.nycNight=u.night;s.uniforms.nycOrtho=u.ortho;s.uniforms.nycLyricTint=u.lyricTint;
   s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
    attribute float citySeed;attribute float cityIndex; varying vec3 nycWorld; varying vec3 nycNormal; varying vec2 nycUV; varying float nycSeed; varying float nycIndex;`)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
    nycWorld=(modelMatrix*vec4(position,1.)).xyz;nycNormal=normal;nycUV=uv;nycSeed=citySeed;nycIndex=cityIndex;`);
   s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 nycWorld;varying vec3 nycNormal;varying vec2 nycUV;varying float nycSeed;varying float nycIndex;
    uniform sampler2D nycCurrent;uniform sampler2D nycPrevious;uniform vec2 nycLightSize;uniform sampler2D nycOrtho;uniform float nycReveal;uniform float nycNight;uniform vec3 nycLyricTint;
    ${lightShader}
    float nycHash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}`)
    .replace('#include <color_fragment>',`#include <color_fragment>
    float roof=step(.62,nycNormal.y);vec3 tangent=normalize(vec3(-nycNormal.z,0.,nycNormal.x)+vec3(.00001,0.,0.));
    vec2 wall=vec2(dot(nycWorld,tangent),nycWorld.y);vec2 grid=wall/vec2(mix(1.7,3.0,nycSeed),3.25);
    vec2 cell=floor(grid),f=fract(grid),aa=max(fwidth(grid),vec2(.0001));
    vec2 detail=smoothstep(vec2(.14),vec2(.14)+aa,min(f,1.-f));
    float resolved=1.-smoothstep(.3,1.1,max(aa.x,aa.y));
    float pane=mix(.34,detail.x*detail.y,resolved)*(1.-roof);
    float office=nycHash(floor(cell/vec2(3.,2.))+floor(nycSeed*633.));
    float occupied=mix(.14,step(.79,office)*mix(.35,.72,nycHash(cell+nycSeed)),resolved);
    float lit=occupied*pane;
    float district=.5+.5*sin(nycWorld.x*.007+cos(nycWorld.z*.006)*1.62);
    vec3 masonry=mix(vec3(.39,.32,.26),vec3(.58,.67,.73),smoothstep(.15,.9,nycSeed));
    diffuseColor.rgb*=masonry*mix(.76,1.,smoothstep(0.,12.,nycWorld.y));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.08,.12,.155),pane*.67);
    vec3 aerial=texture2D(nycOrtho,nycUV).rgb;
    diffuseColor.rgb=mix(diffuseColor.rgb,aerial*.78+vec3(.035),roof*.88);
    vec2 buildingUV=(vec2(mod(nycIndex,nycLightSize.x),floor(nycIndex/nycLightSize.x))+.5)/nycLightSize;
    float buildingLight=mix(texture2D(nycPrevious,buildingUV).r,texture2D(nycCurrent,buildingUV).r,nycReveal);
    diffuseColor.rgb*=mix(.69,.81,buildingLight);
    `)
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    float warm=step(.40+(district-.5)*.24,nycHash(cell+nycSeed));
    vec3 lamp=mix(vec3(.52,.75,1.),vec3(1.,.66,.32),warm);
    totalEmissiveRadiance+=lamp*lit*nycNight*mix(.31,.47,buildingLight);
    float streetBounce=(1.-smoothstep(1.,118.,nycWorld.y))*(.52+.48*district);
    vec3 urbanLight=mix(vec3(.19,.29,.40),vec3(.46,.24,.10),district*.79);
    totalEmissiveRadiance+=urbanLight*streetBounce*nycNight*.108;
    totalEmissiveRadiance+=vec3(.75,.84,1.)*buildingLight*.025;
    float roofLamps=fixture(nycWorld.xz/6.4,.21);
    float wallLamps=fixture(grid,.23)*(.52+.35*office);
    vec2 roofCenter=(floor(nycWorld.xz/6.4)+.5)*6.4;
    vec2 shift=(floor(grid)+.5-grid)*vec2(mix(1.7,3.0,nycSeed),3.25);
    vec3 wallCenter=nycWorld+tangent*shift.x+vec3(0.,shift.y,0.);
    float letters=mix(powered(wallCenter)*wallLamps,powered(vec3(roofCenter.x,nycWorld.y,roofCenter.y))*roofLamps,roof);
    totalEmissiveRadiance+=nycLyricTint*letters*mix(1.3,2.05,nycNight);
    `);
  };
  G.cityMaterials.push(material);
  Promise.all([fetch(root+'midtown.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json();}),fetch(root+'midtown.bin').then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer();})]).then(([meta,buffer])=>{
   if(G.disposed||G.built!=='city_lights')return;
   if(meta.partial||meta.stride!==9||buffer.byteLength!==meta.vertices*9*4)throw Error('纽约模型数据不完整');
   const data=new T.InterleavedBuffer(new Float32Array(buffer),9),geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.InterleavedBufferAttribute(data,3,0));geo.setAttribute('normal',new T.InterleavedBufferAttribute(data,3,3));geo.setAttribute('uv',new T.InterleavedBufferAttribute(data,2,6));geo.setAttribute('citySeed',new T.InterleavedBufferAttribute(data,1,8));geo.computeBoundingSphere();
   const ids=new Float32Array(meta.vertices),height=Math.ceil(meta.models/128),current=new Uint8Array(128*height),previous=new Uint8Array(current.length);for(let i=0;i<meta.buildings.length;i++){const b=meta.buildings[i];ids.fill(i,b.offset,b.offset+b.count);}geo.setAttribute('cityIndex',new T.BufferAttribute(ids,1));u.lightSize.value.set(128,height);
   for(const [key,array]of [['current',current],['previous',previous]]){const t=new T.DataTexture(array,128,height,T.RedFormat);t.minFilter=t.magFilter=T.NearestFilter;t.needsUpdate=true;u[key].value=t;G.textures.push(t);}G.cityLights={current,previous,buildings:meta.buildings};
   const mesh=new T.Mesh(geo,material);mesh.castShadow=mesh.receiveShadow=true;W.add(mesh);
   const b=meta.orthoBounds,lat=meta.origin.lat*Math.PI/180,mx=111319.490793*Math.cos(lat),mz=111132;
   const left=(b.west-meta.origin.lon)*mx,right=(b.east-meta.origin.lon)*mx,top=-(b.north-meta.origin.lat)*mz,bottom=-(b.south-meta.origin.lat)*mz;
   G.cityBounds={left:left+22,right:right-22,top:top+22,bottom:bottom-22};
   const groundGeo=new T.PlaneGeometry(right-left,bottom-top,1,1),groundMat=new T.MeshStandardMaterial({map:ortho,color:'#aab8c4',roughness:.97,metalness:0,emissiveMap:ortho,emissive:'#728dad',emissiveIntensity:.018});
   groundMat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,field);
    shader.uniforms.nycNight=u.night;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 lampWorld;')
     .replace('#include <begin_vertex>','#include <begin_vertex>\nlampWorld=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 lampWorld;uniform float nycNight;\n'+lightShader)
     .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      vec3 asphalt=diffuseColor.rgb;
      float shade=dot(asphalt,vec3(.2126,.7152,.0722));
      float chroma=max(asphalt.r,max(asphalt.g,asphalt.b))-min(asphalt.r,min(asphalt.g,asphalt.b));
      float pavement=smoothstep(.031,.21,shade)*(1.-smoothstep(.042,.16,chroma));
      float district=.5+.5*sin(lampWorld.x*.007+cos(lampWorld.z*.006)*1.62);
      vec3 streetBounce=mix(vec3(.12,.23,.39),vec3(.63,.34,.13),district*.81);
      totalEmissiveRadiance+=streetBounce*pavement*nycNight*.13;
      float streetLights=fixture(lampWorld.xz/7.,.21);
      totalEmissiveRadiance+=vec3(1.,.62,.25)*powered(vec3((floor(lampWorld.x/7.)+.5)*7.,lampWorld.y,(floor(lampWorld.z/7.)+.5)*7.))*streetLights*1.8;
     `);
   };
   const ground=new T.Mesh(groundGeo,groundMat);ground.rotation.x=-Math.PI/2;ground.position.set((left+right)/2,-.12,(top+bottom)/2);ground.receiveShadow=true;W.add(ground);G.cityGround=groundMat;
   const apron=new T.Mesh(new T.PlaneGeometry(12000,12000),new T.MeshStandardMaterial({color:'#192630',roughness:1}));apron.rotation.x=-Math.PI/2;apron.position.y=-.3;W.add(apron);
   // The real city is static: camera/lyric changes do not invalidate its shadow map.
   G.renderer.shadowMap.autoUpdate=false;G.renderer.shadowMap.needsUpdate=true;
   G.buildingCount=meta.models;G.cityModelSource={...meta.source,origin:meta.origin,extent:meta.extent,triangles:meta.triangles,models:meta.models};G.geographyStatus='ready';G.key='';
  }).catch(e=>{if(!G.disposed)G.geographyStatus='error: '+e.message;});
 }
 function update(G,p,dt,reduced){
  if(!G.cityLightUniforms)return;
  const target=daylight[p.day]??daylight.night;
  const {damp,lerp}=G.T.MathUtils;
  const blend=reduced?target:damp(G.cityLightLevel??target,target,5.8,dt);
  const level=Math.abs(blend-target)<.001?target:blend;
  G.cityLightLevel=level;
  const sunset=daylight.sunset;
  const day=level>=sunset,amount=day?(level-sunset)/(1-sunset):level/sunset;
  const from=G.cityLighting[day?1:0],to=G.cityLighting[day?2:1];
  G.world.background.lerpColors(from.sky,to.sky,amount);
  G.world.fog.color.copy(G.world.background);
  G.world.fog.density=.00019+p.spatialDepth*.00010;
  G.ambient.color.lerpColors(from.fill,to.fill,amount);
  G.ambient.groundColor.lerpColors(from.bounce,to.bounce,amount);
  G.ambient.intensity=lerp(from.ambient,to.ambient,amount);
  G.sun.color.lerpColors(from.sun,to.sun,amount);
  G.sun.intensity=lerp(from.direct,to.direct,amount);
  G.cityLightUniforms.night.value=lerp(from.lamps,to.lamps,amount)*(.55+.45*p.sceneGlow);
  G.cityLightUniforms.lyricTint.value.set(p.color||'#ffc07a');
  if(G.cityGround)G.cityGround.emissiveIntensity=lerp(from.ground,to.ground,amount);
 }
 function keepPreviousMask(G){
  const {canvas,prior,priorTexture}=G.lightMask;
  if(prior.width!==canvas.width||prior.height!==canvas.height){prior.width=canvas.width;prior.height=canvas.height;}
  const ctx=prior.getContext('2d');
  ctx.clearRect(0,0,prior.width,prior.height);ctx.drawImage(canvas,0,0);
  priorTexture.needsUpdate=true;
  G.lampField.lastLampCamera.value.copy(G.lyricProjection);
 }
 function setMask(G,canvas){if(!G.cityLights)return;const {current,previous,buildings}=G.cityLights,u=G.cityLightUniforms,m=G.lyricProjection.elements,pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;for(let i=0;i<current.length;i++)previous[i]=Math.round(previous[i]*(1-u.reveal.value)+current[i]*u.reveal.value);const next=NarrativeBuildingLights.sample(buildings,pixels,canvas.width,canvas.height,(x,y,z)=>{const depth=m[3]*x+m[7]*y+m[11]*z+m[15];return{x:(m[0]*x+m[4]*y+m[8]*z+m[12])/depth,y:(m[1]*x+m[5]*y+m[9]*z+m[13])/depth,depth};});current.fill(0);current.set(next);u.current.value.needsUpdate=u.previous.value.needsUpdate=true;G.cityGlyphStats={lit:next.filter(n=>n>128).length,total:buildings.length,wholeBuilding:true};}
 window.NarrativeMetropolis={build,update,setMask,keepPreviousMask};
})();

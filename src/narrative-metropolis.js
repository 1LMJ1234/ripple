/* Real NYC Open Data / TUM LoD2 geometry. Lighting is an artistic reconstruction. */
(() => {
 'use strict';
 const root='assets/narrative/new-york/';
 const daylight={night:0,sunset:.52,dawn:1};
 const cityInks={ivory:'#ffedd2',pearl:'#faf6f2',moon:'#ced9df',amber:'#f4d5b7'};
 // Linear-light colours are shared by the glazing, sky, quays and streets.
 // An individual city can change its night palette without tinting lyrics.
 const palettes={
  violet:{cityWindow:'#ffc69c',cityGlass:'#a3acca',cityHorizon:'#ac798c',cityZenith:'#322c52'},
  teal:{cityWindow:'#f0d2aa',cityGlass:'#78bcb4',cityHorizon:'#71a3a0',cityZenith:'#103844'},
  umber:{cityWindow:'#ffbf85',cityGlass:'#ceabb2',cityHorizon:'#cd7656',cityZenith:'#482433'}
 };
 const cityLighting=[
  {sky:'#181523',fill:'#a69fbc',bounce:'#514859',sun:'#ada6c3',ambient:.27,direct:.22,lamps:1,ground:.011},
  {sky:'#af928b',fill:'#cfbecb',bounce:'#a18b77',sun:'#ffb47e',ambient:.79,direct:2.12,lamps:.38,ground:.018},
  {sky:'#a9becb',fill:'#cdddec',bounce:'#a3a297',sun:'#fff1d8',ambient:.92,direct:2.76,lamps:.04,ground:.005}
 ];
 // Warm lift lights climb out of the skyline and dock inside the word
 // being sung. The projected text and the glints share one mask and one
 // clock. No readback is needed beyond the existing building selection.
 function lightGuides(G){
  const {T,lampField:field}=G;
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(288*3),3).setUsage(T.DynamicDrawUsage));
  geometry.setDrawRange(0,0);
  const material=new T.ShaderMaterial({
   transparent:true,blending:T.AdditiveBlending,depthTest:false,depthWrite:false,
   uniforms:{...field,ink:G.cityLightUniforms.lyricTint},
   vertexShader:`
    uniform float lampProgress,lampFade,lampDrift;uniform vec4 phrase;uniform vec3 waterWind;
    varying float alpha,tail;
    void main(){
      float seed=fract(position.x*57.7+position.y*17.4);
      float age=(lampProgress-position.z)*phrase.x*(255./238.);
      // Vary the takeoff, then settle on the glyph at its actual onset.
      float span=.39+.14*seed+.33*phrase.y;
      float q=clamp(-age/span,0.,1.);
      vec2 pt=position.xy;
      pt.y-=lampDrift+q*q*(.055+.083*seed+.13*phrase.y);
      pt.x+=q*(seed-.5)*(.011+.015*phrase.y)+.008*q*waterWind.y;
      alpha=lampFade*(1.-smoothstep(.02,.18,age))*smoothstep(0.,.52,1.-q);
      alpha*=.3+.54*phrase.y;
      tail=q*.86;
      gl_PointSize=clamp((3.+3.*seed+phrase.y*2.)*phrase.w,2.5,12.);
      gl_Position=vec4(pt*2.-1.,0.,1.);
    }`,
   fragmentShader:`
    uniform vec3 ink;varying float alpha,tail;
    void main(){
      vec2 d=gl_PointCoord-.5;
      d*=vec2(1.5,1.31-.82*tail);
      float r=dot(d,d);
      float bead=(.86*exp(-125.*r)+.31*exp(-23.*r))*(1.-smoothstep(.40,.50,abs(gl_PointCoord.y-.5)));
      gl_FragColor=vec4(mix(ink,vec3(1.,.52,.23),.43),alpha*bead);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const points=G.cityGuides=new T.Points(geometry,material);
  points.frustumCulled=false;points.renderOrder=12;G.world.add(points);
 }
 function locateGuides(G,pixels,w,h){
  const geometry=G.cityGuides.geometry,buffer=geometry.getAttribute('position');
  let count=0;
  // Prefer the bottom edge of the letter. Reservoir sampling distributes
  // the fixed pool evenly even when a whole page carries multiple rows.
  for(let y=1;y<h-3;y+=2)for(let x=2+(y%5);x<w;x+=5){
   const i=4*(y*w+x);
   if(pixels[i]<160||pixels[i+8*w]>96)continue;
   const n=count<buffer.count?count:Math.floor(NarrativeCore.hash(x+137*y)*(count+1));
   if(n<buffer.count)buffer.setXYZ(n,(x+.5)/w,1-(y+.5)/h,pixels[i+1]/pixels[i]);
   count++;
  }
  geometry.setDrawRange(0,Math.min(buffer.count,count));buffer.needsUpdate=true;
 }
 function build(G){
  const T=G.T,W=G.world,cv=document.createElement('canvas');cv.width=1280;cv.height=800;
  G.cityLighting=cityLighting.map(profile=>Object.fromEntries(Object.entries(profile).map(([name,value])=>[name,typeof value==='string'?new T.Color(value):value])));
  const context=cv.getContext('2d',{willReadFrequently:true});context.fillStyle='#000';context.fillRect(0,0,cv.width,cv.height);
  const tex=new T.CanvasTexture(cv);tex.generateMipmaps=false;tex.minFilter=T.LinearFilter;G.textures.push(tex);
  const prior=document.createElement("canvas");prior.width=cv.width;prior.height=cv.height;
  const priorTexture=new T.CanvasTexture(prior);priorTexture.generateMipmaps=false;priorTexture.minFilter=T.LinearFilter;G.textures.push(priorTexture);
  G.lightMask={canvas:cv,texture:tex,prior,priorTexture};G.lyricProjection=new T.Matrix4();G.geographyStatus='loading';
  const field=G.lampField={lampText:{value:tex},lampCamera:{value:G.lyricProjection},lampFade:{value:0},lampWords:{value:1},strokeMode:{value:0},lampProgress:{value:1},lampDrift:{value:0},lastLampText:{value:priorTexture},lastLampCamera:{value:new T.Matrix4()}};
  field.cityCrest={value:0};
  field.phrase={value:new T.Vector4()};
  field.waterWind={value:new T.Vector3()};
  field.rail={value:new T.Vector4()};
  field.railPosition={value:new T.Vector3(-530,-530,0)};
  G.cityPalettes={};
  for(const [key,colors] of Object.entries(palettes)){
   const table=G.cityPalettes[key]={};
   for(const [name,hex] of Object.entries(colors)){
    table[name]=new T.Color(hex);
    if(!field[name])field[name]={value:table[name].clone()};
   }
  }
  const lightShader=`${CityNightGrid.paletteShader}
 uniform vec3 waterWind;
 uniform vec4 phrase;
 uniform sampler2D lampText; uniform mat4 lampCamera; uniform float lampFade,lampWords,lampProgress,lampDrift,strokeMode;uniform sampler2D lastLampText;uniform mat4 lastLampCamera;
 vec2 letterAt(sampler2D map,mat4 camera,vec3 p,float current){
  vec4 clip=camera*vec4(p,1.);
  vec2 at=clip.xy/max(.001,clip.w)*.5+.5;at.y+=lampDrift*current;
  if(clip.w<=0.||any(lessThan(at,vec2(0.)))||any(greaterThan(at,vec2(1.))))return vec2(0.);
  vec3 ink=texture2D(map,at).rgb;
  float onset=ink.g/max(.005,ink.r);
  float age=(lampProgress-onset)*min(phrase.x,9.);
  float rest=mix(.38,.046,strokeMode);
  float word=rest+(1.-rest)*smoothstep(-.049,.072,age);
  float warm=smoothstep(-.058,.041,age)*(1.-smoothstep(.065,.32,age));
  word+=warm*phrase.z*(.19+.46*phrase.y);
  return vec2(ink.r*mix(1.,word,lampWords*current),ink.b);
 }
 vec2 projectedInk(vec3 p){return mix(letterAt(lastLampText,lastLampCamera,p,0.),letterAt(lampText,lampCamera,p,1.),lampFade);}
 float powered(vec3 p){return projectedInk(p).x;}
 vec3 scriptTint(vec2 script,vec3 tint){
   float level=mix(1.,smoothstep(.29,.78,script.x),lampWords);
   return tint*mix(.72,1.,level);
 }
 float fixture(vec2 grid,float radius){
  vec2 cell=abs(fract(grid)-.5),aa=clamp(fwidth(grid),vec2(.015),vec2(.5));
  vec2 bars=1.-smoothstep(vec2(radius)-aa*.45,vec2(radius)+aa*.45,cell);
  float a=max(aa.x,aa.y);return mix(bars.x*bars.y,radius*radius*4.,smoothstep(.19,.56,a));
 }`;
  const u={reveal:{value:0},resolution:{value:900},night:{value:1},ortho:{value:null},current:{value:null},previous:{value:null},lightSize:{value:new T.Vector2(128,1)},lyricTint:{value:new T.Color(cityInks.ivory)},music:{value:new T.Vector4()},spectrum:{value:new Float32Array(12)}};
  u.traffic={value:0};
  // Only travelled distances reach the GPU. Note attacks cannot turn a
  // lamp up, and the end of a note cannot rewind a vehicle or a cloud.
  u.travel={value:new T.Vector4()};
  u.districtTravel={value:new Float32Array(12)};
  G.cityLightUniforms=u;G.cityMaterials=[];
  lightGuides(G);
  const ortho=new T.TextureLoader().load(root+'ortho-2024.jpg',t=>{if(G.disposed)t.dispose();},undefined,()=>{if(!G.disposed)G.geographyStatus='error: 纽约航拍底图加载失败';});
  ortho.colorSpace=T.SRGBColorSpace;ortho.anisotropy=Math.min(8,G.renderer.capabilities.getMaxAnisotropy());G.textures.push(ortho);u.ortho.value=ortho;
  const material=new T.MeshStandardMaterial({color:'#c5c9cc',roughness:.79,metalness:.07});
  material.onBeforeCompile=s=>{
   Object.assign(s.uniforms,field);
   s.uniforms.nycCurrent=u.current;s.uniforms.nycPrevious=u.previous;s.uniforms.nycLightSize=u.lightSize;s.uniforms.nycReveal=u.reveal;s.uniforms.nycNight=u.night;s.uniforms.nycOrtho=u.ortho;s.uniforms.nycLyricTint=u.lyricTint;
   s.uniforms.nycTravel=u.travel;s.uniforms.nycBands=u.districtTravel;
   s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
    // The source mesh repeats these attributes on all three corners.
    // Perspective interpolation changes low bits of a building ID as the
    // camera moves, enough to change the occupancy hash across a facade.
    attribute float citySeed;attribute float cityIndex;attribute float cityPeak; varying vec3 nycWorld; flat varying vec3 nycNormal; varying vec2 nycUV; flat varying float nycSeed; flat varying float nycIndex;flat varying float nycPeak;`)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
    nycWorld=(modelMatrix*vec4(position,1.)).xyz;nycNormal=normal;nycUV=uv;nycSeed=citySeed;nycIndex=cityIndex;nycPeak=cityPeak;`);
   s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 nycWorld;flat varying vec3 nycNormal;varying vec2 nycUV;flat varying float nycSeed;flat varying float nycIndex;flat varying float nycPeak;
    uniform sampler2D nycCurrent;uniform sampler2D nycPrevious;uniform vec2 nycLightSize;uniform sampler2D nycOrtho;uniform float nycReveal;uniform float nycNight;uniform vec3 nycLyricTint;uniform vec4 nycTravel;uniform float nycBands[12];
    ${lightShader}
    float nycHash(vec2 q){vec3 a=fract(q.xyx*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}`)
    .replace('#include <color_fragment>',`#include <color_fragment>
    float roof=step(.62,nycNormal.y);vec3 tangent=normalize(vec3(-nycNormal.z,0.,nycNormal.x)+vec3(.00001,0.,0.));
    // Window bays and mullions remain attached to the real facade normals.
    // Integrate sub-pixel floors to avoid the shimmer of a distant moving grid.
    vec2 wall=vec2(dot(nycWorld,tangent),nycWorld.y);
    vec2 bay=vec2(mix(2.3,3.65,nycSeed),mix(3.14,3.96,nycSeed));
    vec2 grid=wall/bay,cell=floor(grid),f=fract(grid),aa=max(fwidth(grid),vec2(.001));
    float tower=step(86.,nycPeak);
    float curtainWall=step(.38,nycSeed)*tower;
    vec2 border=mix(vec2(.147,.164),vec2(.032,.093),curtainWall);
    vec2 detail=smoothstep(border-aa*.4,border+aa*.4,min(f,1.-f));
    float resolved=1.-smoothstep(.34,1.28,max(aa.x,aa.y));
    float pane=mix(.44+.25*curtainWall,detail.x*detail.y,resolved)*(1.-roof);
    float office=nycHash(floor(cell/vec2(2.+floor(nycSeed*4.),1.))+floor(nycSeed*633.));
    float floorGroup=nycHash(vec2(cell.y,floor(nycSeed*197.)));
    float room=nycHash(cell+floor(nycSeed*733.));
    float floorResolve=1.-smoothstep(.35,1.44,aa.y);
    // Group adjacent offices behind the same pane. A warm room keeps
    // its identity throughout the song, even during a change of key.
    float occupancyMask=smoothstep(.20,.70,nycHash(vec2(nycIndex,12.)));
    float occupied=mix(.019+.038*tower,smoothstep(.611,.844,office*.61+floorGroup*.39)*(.36+room*.76),resolved);
    occupied*=.26+.99*occupancyMask;
    occupied*=mix(1.,.46+.91*smoothstep(.19,.78,floorGroup),floorResolve);
    // Parallax of the ceiling and the darker back wall behind the glazing.
    vec3 eye=normalize(cameraPosition-nycWorld);
    float slant=dot(eye,tangent);
    float ceiling=mix(.75,1.19,smoothstep(.05,.95,f.y+.24*eye.y));
    float baffle=smoothstep(.035,.145,abs(f.x+.18*slant-room));
    float lit=occupied*pane*mix(1.,ceiling*(.69+.31*baffle),resolved);
    float district=.5+.5*sin(nycWorld.x*.007+cos(nycWorld.z*.006)*1.62);
    vec3 masonry=mix(vec3(.39,.32,.26),vec3(.58,.67,.73),smoothstep(.15,.9,nycSeed));
    diffuseColor.rgb*=masonry*mix(.76,1.,smoothstep(0.,12.,nycWorld.y));
    float skyline=clamp((nycWorld.y-18.)*.007,0.,1.);
    float viewEdge=pow(1.-min(1.,abs(dot(normalize(cameraPosition-nycWorld),nycNormal))),3.);
    vec3 glass=mix(vec3(.038,.047,.059),cityGlass*.48,skyline*.52+viewEdge*.48);
    diffuseColor.rgb=mix(diffuseColor.rgb,glass,pane*.67);
    vec3 aerial=texture2D(nycOrtho,nycUV).rgb;
    diffuseColor.rgb=mix(diffuseColor.rgb,aerial*.78+vec3(.035),roof*.88);
    vec2 buildingUV=(vec2(mod(nycIndex,nycLightSize.x),floor(nycIndex/nycLightSize.x))+.5)/nycLightSize;
    float buildingLight=mix(texture2D(nycPrevious,buildingUV).r,texture2D(nycCurrent,buildingUV).r,nycReveal);
    vec2 script=projectedInk(nycWorld);
    float daylight=1.-smoothstep(.16,.89,nycNight);
    float quiet=1.-smoothstep(.015,.62,script.y)*.43;
    diffuseColor.rgb*=mix(.62,.72,buildingLight)*quiet;
    // Behind each set of fixed mullions a second plane carries the shadows
    // of corridor partitions. Adjacent floors need not run in the same
    // direction. The far view integrates across the subpixel partitions.
    float band=nycBands[int(clamp(floor(nycSeed*12.),0.,11.))];
    float apartment=mix(nycSeed,floorGroup,floorResolve*.64);
    float corridor=(nycTravel.y*1.46+band*.83+nycTravel.w*.38)*(.60+.69*apartment);
    float shadowShift=waterWind.y*(floorGroup-.5)*4.1*resolved;
    float walk=grid.x+.31*slant+floorGroup*95.+corridor*sign(floorGroup-.5)+shadowShift;
    float blind=abs(fract(walk/(6.5+nycSeed*4.))-.5);
    float drape=mix(.62,smoothstep(.06,.33,blind),resolved);
    // A lift cabin glides behind a service shaft. Its top and bottom turn
    // out of sight, so even sharp bass never causes a floor to flash.
    float shaft=abs(fract((grid.x+nycSeed*21.)/13.)-.5)*13.;
    float liftHeight=mod(23.+nycSeed*153.+nycTravel.x*(9.+9.*nycSeed)+nycTravel.w*5.,nycPeak+52.)-26.;
    float cabin=exp(-.029*pow(abs(nycWorld.y-liftHeight),2.))*(1.-smoothstep(.40,1.37,shaft))*tower;
    `)
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    // Towers share a tenant's lamp temperature across a few floors.
    // Smaller residential buildings keep warmer, individually lit bays.
    float tenancy=nycHash(vec2(floor(cell.y*.25),floor(nycSeed*371.)));
    float block=nycHash(vec2(floor(nycIndex+.5),15.));
    float suiteColor=mix(.5,tenancy,floorResolve);
    float warm=smoothstep(.24,.83,.65*block+.25*suiteColor+.19*district+.12-.15*curtainWall);
    vec3 officeLight=mix(cityGlass,vec3(.96,.94,.92),smoothstep(.12,.75,suiteColor)*.85);
    // In a copper sky the warm light is inside each suite. Keep a few
    // pale offices and the cool glass between them for depth.
    float copper=smoothstep(.15,.46,cityHorizon.r-cityHorizon.b);
    vec3 lamp=mix(officeLight*.84,cityWindow,mix(warm,.32+.68*warm,copper));
    // Concert floors emerge at different heights and at different times
    // in each district. Mullions and tenant partitions remain in the way.
    float rise=clamp(nycWorld.y/max(nycPeak,1.),0.,1.);
    float cue=.17*block+.24*(1.-district)+.2*rise+.15*suiteColor;
    // The viaduct runs along the open avenue u = -174. Its warm train
    // reflects in the nearby upper windows. On the return trip, the
    // river-facing facades catch its light instead, in the opposite order.
    vec2 pos=vec2(dot(nycWorld.xz,vec2(.87462,.48481)),dot(nycWorld.xz,vec2(.48481,-.87462)));
    float districtSide=smoothstep(-390.,430.,pos.y+.20*pos.x);
    float riverSide=smoothstep(-520.,650.,pos.x+.15*pos.y);
    float inward=smoothstep(.0,.92,rail.x)*(1.-smoothstep(.04,.96,rail.y));
    float home=smoothstep(.05,.95,rail.y)*railPosition.z;
    float blockOpen=mix(1.,.90-.57*districtSide,home);
    blockOpen=mix(blockOpen,.26+.54*districtSide,inward);
    float lead=smoothstep(.05,.8,rail.z)*exp(-abs(pos.x+174.)*.009);
    float reaching=clamp(cityCrest*blockOpen+lead*.25,0.,1.);
    float openFloor=smoothstep(cue,cue+.39,reaching);
    float bays=.5+.5*cos((grid.x+block*6.)*1.04+2.*rise);
    float suite=mix(.41,.18+.82*smoothstep(.24,.86,bays),resolved);
    float terrace=1.-smoothstep(.05,.22,abs(fract((grid.y+.5+block*8.)*.125)-.5));
    float houseBand=mix(.24,terrace,floorResolve);
    float spill=(1.-roof)*occupied*(1.-pane)*.012;
    float shade=mix(.15+.13*tower,smoothstep(.14,.68,office*floorGroup),resolved);
    float interior=pane*shade*(.045+.114*apartment);
    vec3 house=lamp*((lit*(.47+.32*apartment)+interior)*(.26+.96*drape)+spill);
    house+=cityWindow*pane*cabin*.84;
    // Alternate copper lanterns and cool observation decks instead of
    // multiplying the existing emissive map. Some offices close their blinds.
    vec3 deck=mix(cityWindow,cityHorizon,.37);
    float reserve=smoothstep(.20,.62,block+.17*district);
    float recess=(.24+.53*reserve)*smoothstep(.18,.82,bays)*openFloor;
    house*=1.-recess*.82;
    house+=pane*openFloor*max(0.,1.-.85*occupied)*(.14+.52*tower)*(.42+.86*occupancyMask)*
      (deck*suite*(.15+.27*(1.-reserve)) + mix(cityWindow,cityGlass,reserve)*houseBand*.43);
    float arc=1.-smoothstep(.027,.12,abs(rise-.84+.058*(1.-bays)));
    house+=openFloor*tower*arc*(.024+.27*pane)*deck*(.49+.57*block)*(1.-roof);
    // A few rooftop lanterns lift the silhouette at the chorus. Offset
    // each bank by district, and keep the existing glazing between floors.
    float ascent=smoothstep(.09+.34*district,.66+.33*district,phrase.y);
    float lantern=smoothstep(.68,.94,rise)*tower*ascent*step(.58,block);
    house+=lantern*(1.-roof)*pane*(.11+.33*houseBand)*cityWindow;
    // Panels facing the sunset carry a continuous amber band fading into
    // cool glass. Grazing panes pick up the silhouettes of adjacent towers.
    float shore=smoothstep(-320.,650.,pos.y);
    float lastLight=mix(1.-shore,shore,home);
    float catchlight=smoothstep(.17,.93,.5+.5*slant)*(.34+.66*block);
    float taper=max(0.,rise-(.40-.26*lastLight));
    // At a distance a pixel spans several offices. Blend toward the
    // average of the random light, not the last room under the sample.
    float shaftLight=mix(.23,smoothstep(.6,.94,nycHash(vec2(cell.x*.08,floor(nycIndex)))),resolved);
    vec3 skytone=mix(vec3(.084,.114,.177),cityHorizon*.93,lastLight);
    float glassLayerLight=(.06+.53*pane)*(.44+.56*curtainWall)*taper*catchlight;
    house+=skytone*glassLayerLight*(.18+shaftLight*.59+openFloor*.34);
    house+=cityWindow*(1.-roof)*(.025+.26*pane)*step(.74,block)*smoothstep(.80,.98,rise)*tower;
    // A lobby and a few floors let through most of the light. Other
    // offices close together, leaving the tower as a single silhouette.
    float lobby=smoothstep(.79,.98,rise)*tower;
    float lateOffice=smoothstep(.46,.80,suiteColor+.18*occupancyMask);
    float opening=mix(.32,1.,max(lateOffice,lobby));
    house*=opening*(.36+.43*occupancyMask+.23*rise);
    // A warm parapet borders roof terraces even from a high camera.
    house+=roof*openFloor*deck*(.022+.077*tower)*(.39+.61*block);
    diffuseColor.rgb=mix(diffuseColor.rgb,cityHorizon*.37,daylight*pane*openFloor*(.34+.51*suite));
    // The horizon stays locked to the eye ray. Scattered sky reflections
    // drift between the vertical panes with the cloud field.
    vec3 ray=reflect(-eye,normalize(nycNormal));
    float horizon=exp(-abs(ray.y+.135)*6.2);
    float wind=nycTravel.z*1.82+nycTravel.w*.46;
    float reflected=pow(.5+.5*sin(ray.x*9.+ray.z*17.+nycSeed*4.-wind),4.);
    float gloss=(.42+.58*viewEdge)*(.28+.72*curtainWall)*(.35+.65*skyline);
    // Blue-grey light remains in shadowed masonry. Broad vertical planes of
    // neighbouring skyline are sampled along the view-dependent reflection.
    // Angular changes in raking light sweep across one pane at a time.
    float skew=waterWind.z*(.47+1.3*block)+waterWind.y*(rise-.6)*2.8;
    float vertical=skew+wall.x*.083+block*14.+dot(ray.xz,vec2(-3.,8.))-wind*dot(tangent.xz,vec2(1.58,.74));
    float mullions=.5+.5*cos(vertical*1.37+.68*sin(vertical*.39));
    float edge=pow(mullions,3.)*(.18+.82*block);
    float glassLayer=curtainWall*(.12+.88*skyline)*(.23+.77*reflected);
    float alley=.008+.014*district+.006*block;
    vec3 skylight=mix(cityGlass,vec3(.40,.44,.63),.13);
    house+=skylight*(1.-roof)*alley*(.42+.48*skyline+.26*viewEdge);
    house+=skylight*(1.-roof)*(.30+.70*pane)*glassLayer*(.013+.29*edge);
    house+=skylight*roof*(.004+.024*skyline)*(.39+.61*block);
    vec3 reflection=mix(cityGlass,cityHorizon,horizon*.80);
    house+=reflection*gloss*pane*(.011+.14*reflected)*(1.-occupied*.64);
    float cap=smoothstep(-3.7,-1.,nycWorld.y-nycPeak)*(1.-roof)*tower;
    house+=mix(cityGlass,cityWindow,nycSeed)*cap*(.022+.037*district);
    float spire=step(420.,nycPeak)*smoothstep(265.,343.,nycWorld.y);
    house+=mix(cityWindow,cityHorizon,step(384.,nycWorld.y))*spire*.55;
    float streetBounce=(1.-smoothstep(1.,68.,nycWorld.y))*(.25+.75*district);
    house+=cityWindow*streetBounce*(1.-roof)*.016;
    float transit=exp(-abs(pos.x+174.)*.013-abs(pos.y-railPosition.x+146.)*.0056);
    float lightTrail=exp(-abs(nycWorld.y-49.-19.*viewEdge)*.029);
    vec3 carriage=mix(cityWindow,vec3(1.,.32,.083),.43);
    float railInk=smoothstep(.01,.13,rail.x)*(1.-smoothstep(.91,1.,rail.x));
    house+=carriage*(.24+.76*pane)*transit*railInk*((.074+1.32*lightTrail)*railPosition.z);
    float returnGlow=exp(-abs(pos.y-(-railPosition.y)+210.)*.0026)*riverSide;
    float fin=.5+.5*cos(grid.x*.72+nycSeed*8.);
    house+=cityWindow*pane*home*(.091*returnGlow+.052*riverSide*fin)*(.15+.85*cityCrest);
    house*=1.-home*(.49*districtSide+.18*(1.-riverSide))*(1.-terrace);
    house+=cityGlass*pane*home*(1.-districtSide)*(.102+.06*bays)*step(.63,tenancy);
    // The rainy evening sky lends distant masonry a little atmospheric
    // separation without painting a fog veil across the nearer glass.
    float farWall=smoothstep(1720.,3500.,distance(cameraPosition,nycWorld));
    house=mix(house,mix(vec3(.102,.069,.084),cityHorizon,.085),farWall*.15);
    totalEmissiveRadiance+=house*nycNight*quiet*(1.-.18*cityCrest);
    totalEmissiveRadiance+=vec3(.92,.83,.64)*buildingLight*.005;
    float roofLamps=fixture(nycWorld.xz/5.15,.30);
    float wallLamps=fixture(grid,.31)*(.67+.33*mix(.5,office,resolved));
    vec2 roofCenter=(floor(nycWorld.xz/5.15)+.5)*5.15;
    vec2 shift=(floor(grid)+.5-grid)*bay;
    vec3 wallCenter=nycWorld+tangent*shift.x+vec3(0.,shift.y,0.);
    float wallInk=mix(script.x,powered(wallCenter),resolved);
    float letters=mix(wallInk*wallLamps,powered(vec3(roofCenter.x,nycWorld.y,roofCenter.y))*roofLamps,roof);
    totalEmissiveRadiance+=scriptTint(script,nycLyricTint)*(letters*.09+script.x*mix(.78,1.12,daylight));
    `);
  };
  G.cityMaterials.push(material);
  Promise.all([fetch(root+'midtown.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json();}),fetch(root+'midtown.bin').then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer();})]).then(([meta,buffer])=>{
   if(G.disposed||G.built!=='city_lights')return;
   if(meta.partial||meta.stride!==9||buffer.byteLength!==meta.vertices*9*4)throw Error('纽约模型数据不完整');
   const data=new T.InterleavedBuffer(new Float32Array(buffer),9),geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.InterleavedBufferAttribute(data,3,0));geo.setAttribute('normal',new T.InterleavedBufferAttribute(data,3,3));geo.setAttribute('uv',new T.InterleavedBufferAttribute(data,2,6));geo.setAttribute('citySeed',new T.InterleavedBufferAttribute(data,1,8));geo.computeBoundingSphere();
   const peaks=new Float32Array(meta.vertices),ids=new Float32Array(meta.vertices),height=Math.ceil(meta.models/128),current=new Uint8Array(128*height),previous=new Uint8Array(current.length);for(let i=0;i<meta.buildings.length;i++){const b=meta.buildings[i];ids.fill(i,b.offset,b.offset+b.count);peaks.fill(b.max[1],b.offset,b.offset+b.count);}geo.setAttribute('cityPeak',new T.BufferAttribute(peaks,1));geo.setAttribute('cityIndex',new T.BufferAttribute(ids,1));u.lightSize.value.set(128,height);
   for(const [key,array]of [['current',current],['previous',previous]]){const t=new T.DataTexture(array,128,height,T.RedFormat);t.minFilter=t.magFilter=T.NearestFilter;t.needsUpdate=true;u[key].value=t;G.textures.push(t);}G.cityLights={current,previous,buildings:meta.buildings};
   const mesh=new T.Mesh(geo,material);mesh.castShadow=mesh.receiveShadow=true;W.add(mesh);
    G.cityStreetStats=CityNightGrid.build(G,data.array,meta.buildings,lightShader);
   const b=meta.orthoBounds,lat=meta.origin.lat*Math.PI/180,mx=111319.490793*Math.cos(lat),mz=111132;
   const left=(b.west-meta.origin.lon)*mx,right=(b.east-meta.origin.lon)*mx,top=-(b.north-meta.origin.lat)*mz,bottom=-(b.south-meta.origin.lat)*mz;
   G.cityBounds={left:left+22,right:right-22,top:top+22,bottom:bottom-22};
   const groundGeo=new T.PlaneGeometry(right-left,bottom-top,1,1),groundMat=new T.MeshStandardMaterial({map:ortho,color:'#aab8c4',roughness:.97,metalness:0,emissiveMap:ortho,emissive:'#728dad',emissiveIntensity:.018});
   groundMat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,field);
    shader.uniforms.nycNight=u.night;shader.uniforms.nycLyricTint=u.lyricTint;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 lampWorld;')
     .replace('#include <begin_vertex>','#include <begin_vertex>\nlampWorld=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 lampWorld;uniform float nycNight;uniform vec3 nycLyricTint;\n'+lightShader)
     .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      vec2 script=projectedInk(lampWorld);
      float daylight=1.-smoothstep(.16,.89,nycNight);
      diffuseColor.rgb*=1.-script.y*.958;
      totalEmissiveRadiance+=scriptTint(script,nycLyricTint)*script.x*mix(.32,.74,daylight);
      vec3 asphalt=diffuseColor.rgb;
      float shade=dot(asphalt,vec3(.2126,.7152,.0722));
      float chroma=max(asphalt.r,max(asphalt.g,asphalt.b))-min(asphalt.r,min(asphalt.g,asphalt.b));
      float pavement=smoothstep(.031,.21,shade)*(1.-smoothstep(.042,.16,chroma));
      float district=.5+.5*sin(lampWorld.x*.007+cos(lampWorld.z*.006)*1.62);
      vec3 streetBounce=mix(cityGlass,cityWindow,district*.81)*.53;
      totalEmissiveRadiance+=streetBounce*pavement*nycNight*.13;
      float streetLights=fixture(lampWorld.xz/7.,.21);
      totalEmissiveRadiance+=scriptTint(script,nycLyricTint)*powered(vec3((floor(lampWorld.x/7.)+.5)*7.,lampWorld.y,(floor(lampWorld.z/7.)+.5)*7.))*streetLights*1.8;
     `);
   };
   const ground=new T.Mesh(groundGeo,groundMat);ground.rotation.x=-Math.PI/2;ground.position.set((left+right)/2,-.12,(top+bottom)/2);ground.receiveShadow=true;W.add(ground);G.cityGround=groundMat;
   const apron=new T.Mesh(new T.PlaneGeometry(12000,12000),new T.MeshStandardMaterial({color:'#192630',roughness:1}));apron.rotation.x=-Math.PI/2;apron.position.y=-.3;W.add(apron);
   // The real city is static: camera/lyric changes do not invalidate its shadow map.
   G.renderer.shadowMap.autoUpdate=false;G.renderer.shadowMap.needsUpdate=true;
   G.buildingCount=meta.models;G.cityModelSource={...meta.source,origin:meta.origin,extent:meta.extent,triangles:meta.triangles,models:meta.models};G.geographyStatus='ready';G.key='';
  }).catch(e=>{if(!G.disposed)G.geographyStatus='error: '+e.message;})
    .finally(()=>{if(!G.disposed)requestVisualPreview();});
 }
 function update(G,p,dt,s){
  const {reduced,time:mediaTime}=s;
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
  G.world.fog.density=lerp(.000047+p.spatialDepth*.000031,.00019+p.spatialDepth*.00010,level);
  G.ambient.color.lerpColors(from.fill,to.fill,amount);
  G.ambient.groundColor.lerpColors(from.bounce,to.bounce,amount);
  G.ambient.intensity=lerp(from.ambient,to.ambient,amount);
  G.sun.color.lerpColors(from.sun,to.sun,amount);
  G.sun.intensity=lerp(from.direct,to.direct,amount);
  G.cityLightUniforms.night.value=lerp(from.lamps,to.lamps,amount)*(.55+.45*p.sceneGlow);
  if(!reduced&&Number.isFinite(mediaTime))G.cityLightUniforms.traffic.value=mediaTime;
  if(G.cityMarkers)G.cityMarkers.opacity=G.cityLightUniforms.night.value*.43;
  const u=G.cityLightUniforms,field=G.lampField;
  field.cityCrest.value=s.crest||0;
  field.waterWind.value.set(s.groove?.low||0,s.groove?.mid||0,s.groove?.high||0);
  const r=s.story||{};
  field.rail.value.set(r.travel||0,r.encore||0,r.lead||0,r.wake||0);
  // Undo the passage's S curve before advancing the cars. A continuous
  // wheel velocity also keeps reflections aligned at the end of a pass.
  field.railPosition.value.set(CityNightGrid.railHead(r.travel||0),CityNightGrid.railHead(r.encore||0),r.gain||0);
  G.railway?.move(r,field.railPosition.value);
  const palette=(p.day==='night'&&G.cityPalettes[p.cityPalette])||G.cityPalettes.violet;
  const blendColor=reduced||!G.cityPalette?1:1-Math.exp(-dt*5.4);
  G.cityPalette=p.cityPalette;
  for(const key in palette)field[key].value.lerp(palette[key],blendColor);
  u.lyricTint.value.set(cityInks[p.cityInk]||cityInks.ivory);
  // The player clock supplies elapsed time. The four damped controls are
  // velocities. A paused clock holds the last position even after the
  // analyser resets. Seeks and track changes start a new trajectory.
  const drive=s.pulse,gain=p.musicLight*(state.musicGlow??100)/100*Math.min(1,state.intensity/78);
  const respond=(v,n,speed)=>{
   if(!drive||!gain||reduced)return 0;
   const goal=gain*Math.max(0,Math.min(1,Number(n)||0));
   return damp(v,goal,goal>v?speed:speed*.66,dt);
  };
  const m=u.music.value,travel=u.travel.value,district=u.districtTravel.value;
  const elapsed=mediaTime-G.cityMediaTime;
  const restart=G.cityTrack!==s.track||!Number.isFinite(elapsed)||elapsed<-.04||elapsed>.55;
  if(restart){
   m.set(0,0,0,0);u.spectrum.value.fill(0);
   travel.set(0,0,0,0);district.fill(0);
  }
  const step=restart||s.paused||s.seeking||reduced?0:Math.max(0,elapsed);
  m.x=respond(m.x,drive?.bass,1.9);
  m.y=respond(m.y,drive?.voice,2.8);
  m.z=respond(m.z,drive?.air,3.3);
  m.w=respond(m.w,(drive?.swell||0)*.78+(drive?.phrase||0)*.22,1.32);
  const bands=u.spectrum.value;
  travel.addScaledVector(m,step);
  for(let i=0;i<12;i++){
   bands[i]=respond(bands[i],drive?.bands?.[i],1.4+1.7*((i*7)%12)/11);
   district[i]+=bands[i]*step;
  }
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
 // The unused blue channel stores a broad penumbra, once per lyric change.
 // Extract red at quarter resolution. Add blue alone, preserving the exact
 // intensity and onset used for word timing and building selection.
 function penumbra(G,canvas){
  const mask=G.lightMask;
  const w=Math.ceil(canvas.width/4),h=Math.ceil(canvas.height/4);
  if(!mask.blur)mask.blur=document.createElement('canvas');
  if(mask.blur.width!==w||mask.blur.height!==h){mask.blur.width=w;mask.blur.height=h;}
  const tmp=mask.blur.getContext('2d',{willReadFrequently:true});
  tmp.filter='blur(7.2px)';tmp.drawImage(canvas,0,0,w,h);tmp.filter='none';
  const image=tmp.getImageData(0,0,w,h),d=image.data;
  for(let i=0;i<d.length;i+=4){
   d[i+2]=Math.min(255,d[i]*2.38);d[i]=d[i+1]=0;d[i+3]=255;
  }
  tmp.putImageData(image,0,0);
  const ctx=canvas.getContext('2d');
  ctx.save();ctx.globalCompositeOperation='lighter';ctx.drawImage(mask.blur,0,0,canvas.width,canvas.height);ctx.restore();
 }
 function setMask(G,canvas){
  if(!G.cityLights)return;
  const {current,previous,buildings}=G.cityLights,u=G.cityLightUniforms,m=G.lyricProjection.elements;
  const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  locateGuides(G,pixels,canvas.width,canvas.height);
  for(let i=0;i<current.length;i++)previous[i]=Math.round(previous[i]*(1-u.reveal.value)+current[i]*u.reveal.value);
  const next=NarrativeBuildingLights.sample(buildings,pixels,canvas.width,canvas.height,(x,y,z)=>{
   const depth=m[3]*x+m[7]*y+m[11]*z+m[15];
   return{x:(m[0]*x+m[4]*y+m[8]*z+m[12])/depth,y:(m[1]*x+m[5]*y+m[9]*z+m[13])/depth,depth};
  });
  current.fill(0);current.set(next);
  u.current.value.needsUpdate=u.previous.value.needsUpdate=true;
  G.cityGlyphStats={lit:next.filter(n=>n>128).length,total:buildings.length,wholeBuilding:true};
 }
 window.NarrativeMetropolis={build,update,setMask,keepPreviousMask,penumbra};
})();

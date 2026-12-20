'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../../../scene-cinema.js'),'utf8');
const materials=require('../../../scene-materials');
function fixture({unavailable=false,compileFailure=false,parallelCompile=false}={}){
  const sources=[];
  const owned={programs:new Set(),shaders:new Set(),vaos:new Set()},listeners=new Map(),uniforms=new Map();let sequence=0,compiles=0,draws=0;
  const create=group=>{const object={id:++sequence};owned[group].add(object);return object;};
  const extension={loseContext(){for(const set of Object.values(owned))set.clear();listeners.get('webglcontextlost')?.({preventDefault(){}});},restoreContext(){listeners.get('webglcontextrestored')?.();}};
  let completed=!parallelCompile;
  const gl=new Proxy({
    createProgram:()=>create('programs'),deleteProgram:object=>owned.programs.delete(object),
    createShader:()=>create('shaders'),deleteShader:object=>owned.shaders.delete(object),
    createVertexArray:()=>create('vaos'),deleteVertexArray:object=>owned.vaos.delete(object),
    shaderSource(shader,text){if(text.includes('out vec4 outColor'))sources.push(text);},
    compileShader(){compiles++;},getShaderParameter:()=>!compileFailure,getProgramParameter:(program,name)=>name==='completion'?completed:!compileFailure,getShaderInfoLog:()=> 'fixture shader failure',getProgramInfoLog:()=> 'fixture link failure',
    getUniformLocation:(program,name)=>({program,name}),getExtension:name=>name==='WEBGL_lose_context'?extension:name==='KHR_parallel_shader_compile'&&parallelCompile?{COMPLETION_STATUS_KHR:'completion'}:null,
    uniform1f(location,value){assert(Number.isFinite(value));uniforms.set(location.name,value);},uniform2f(location,x,y){assert(Number.isFinite(x)&&Number.isFinite(y));},
    uniform3f(location,...values){assert(values.every(Number.isFinite));uniforms.set(location.name,values);},
    uniform4f(location,...values){assert(values.every(Number.isFinite));uniforms.set(location.name,values);},
    uniform3fv(location,values){assert([...values].every(Number.isFinite));},uniform4fv(location,values){assert([...values].every(Number.isFinite));uniforms.set(location.name,Array.from(values));},
    drawArrays(){draws++;}
  },{get:(target,key)=>key in target?target[key]:/^[A-Z_0-9]+$/.test(key)?key:()=>{}});
  const canvas={width:0,height:0,getContext:()=>unavailable?null:gl,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}};
  const sandbox={window:{SceneMaterials:materials},document:{createElement:()=>canvas}};
  for(const file of ['scene-fields','celestial-fields','horizon-fields','optical-fields','tidal-field']){
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../../'+file+'.js'),'utf8'),sandbox);
  }
  vm.runInNewContext(source,sandbox);
  const ctx={save(){},restore(){},drawImage(){}};
  return {api:sandbox.window.SceneCinema,ctx,canvas,owned,listeners,extension,uniforms,sources,complete:()=>{completed=true;},stats:()=>({compiles,draws})};
}
const input=(now,extra={})=>({now,width:1180,height:780,intensity:.8,quality:1,low:.7,mid:.4,high:.2,pace:1,controls:[1,1,1,.5],detail:1,...extra});
for(const fps of [25,30,60,144]){
  const f=fixture();for(let frame=0;frame<=fps*2;frame++)assert(f.api.render(f.ctx,'orrery',input(frame*1000/fps)));
  assert(Math.abs(f.api.inspect().clocks[0].time-2)<1e-8,'world clock is independent of frame rate');
  f.api.suspend();assert.equal(f.api.inspect().active,null,'a suspended scene is no longer marked active');f.api.render(f.ctx,'orrery',input(100000));assert(Math.abs(f.api.inspect().clocks[0].time-2)<1e-8,'resume excludes hidden elapsed time');
  f.api.render(f.ctx,'orrery',input(100025,{pace:0}));assert(Math.abs(f.api.inspect().clocks[0].time-2)<1e-8,'zero speed freezes the scene');
  f.api.render(f.ctx,'orrery',input(100050,{reduced:true}));assert(Math.abs(f.api.inspect().clocks[0].time-2.004)<1e-8,'comfort motion retains slow continuous movement');
  f.api.destroy();f.api.destroy();assert(Object.values(f.owned).every(set=>set.size===0));assert.equal(f.listeners.size,0);assert.equal(f.canvas.width,1);
}
const f=fixture(),scenes=['galaxy','orrery','singularity','lightsea'];
assert(!f.api.render(f.ctx,'museum',input(0)));assert.equal(f.stats().compiles,0);
assert(!f.api.render(f.ctx,'orrery',input(0,{intensity:0})));assert.equal(f.stats().compiles,0);
for(const size of [{width:0},{height:0},{width:NaN},{height:-1}])assert(!f.api.render(f.ctx,'orrery',input(0,size)));
assert.equal(f.stats().compiles,0,'a hidden or invalid viewport does not allocate a shader');
for(let round=0;round<20;round++)for(const scene of scenes){assert(f.api.render(f.ctx,scene,input(round*200)));assert(f.owned.programs.size<=3);assert.equal(f.owned.shaders.size,0);assert(f.api.inspect().width<=1440);}
assert.equal(f.api.inspect().clocks.length,4);
f.extension.loseContext();assert(!f.api.render(f.ctx,'orrery',input(100000)));assert.equal(f.api.inspect().programs,0);
f.extension.restoreContext();assert(f.api.render(f.ctx,'orrery',input(100001)));assert.equal(f.api.inspect().programs,1);f.api.destroy();
const broken=fixture({compileFailure:true});assert(!broken.api.render(broken.ctx,'orrery',input(0)));const attempts=broken.stats().compiles;
for(let i=0;i<100;i++)assert(!broken.api.render(broken.ctx,'orrery',input(i*16)));
assert.equal(broken.stats().compiles,attempts,'failed shaders never compile repeatedly each frame');assert.equal(broken.owned.programs.size,0);assert.equal(broken.owned.shaders.size,0);broken.api.destroy();
const fallback=fixture({unavailable:true});assert(!fallback.api.render(fallback.ctx,'galaxy',input(0)));assert.equal(fallback.api.inspect().ready,false);fallback.api.destroy();
console.log('[PASS] cinematic scenes: integral clocks, zero speed, comfort movement, bounded shader LRU, context recovery, failure suppression and idempotent disposal');
const asyncFixture=fixture({parallelCompile:true});assert(!asyncFixture.api.prepare('orrery'));
const asyncAttempts=asyncFixture.stats().compiles;
for(let i=0;i<100;i++)assert(!asyncFixture.api.render(asyncFixture.ctx,'orrery',input(i*16)));
assert.equal(asyncFixture.stats().compiles,asyncAttempts);assert.equal(asyncFixture.api.inspect().pending,1);assert.equal(asyncFixture.owned.shaders.size,2);
asyncFixture.complete();assert(asyncFixture.api.render(asyncFixture.ctx,'orrery',input(2000)));assert.equal(asyncFixture.api.inspect().pending,0);assert.equal(asyncFixture.owned.shaders.size,0);asyncFixture.api.destroy();
const preview=fixture({parallelCompile:true});
assert(!preview.api.prepare('tidal'));
assert.equal(preview.owned.shaders.size,2);
preview.api.suspend();
assert.equal(preview.api.inspect().pending,0,'a superseded theme releases its incomplete program');
assert.equal(preview.owned.programs.size+preview.owned.shaders.size,0);
assert(!preview.api.prepare('nebula'));preview.complete();
for(const scene of ['nebula','shockwave','aurora','silk','lunar','argent','magnetar','tidal']){
  assert(preview.api.render(preview.ctx,scene,input(55,{centered:true,tiltX:.33,tiltY:-.75,spectrum:new Float32Array(64)})));
  assert.deepEqual(preview.uniforms.get('uFrame'),[.33,-.75,0]);
  assert(preview.owned.programs.size<=3);
  preview.api.suspend();
}
preview.extension.loseContext();preview.extension.restoreContext();
assert(preview.api.render(preview.ctx,'lunar',input(92,{tiltX:1,reduced:true})));
assert.deepEqual(preview.uniforms.get('uFrame'),[0,0,.19]);
preview.api.destroy();assert(Object.values(preview.owned).every(a=>!a.size));
const failedAsync=fixture({parallelCompile:true,compileFailure:true});failedAsync.api.prepare('orrery');failedAsync.complete();assert(!failedAsync.api.render(failedAsync.ctx,'orrery',input(0)));assert.equal(failedAsync.owned.programs.size,0);assert.equal(failedAsync.owned.shaders.size,0);failedAsync.api.destroy();
const interaction=fixture(),burst={scene:'lightsea',x:240,y:180,born:0,power:.25};
assert(interaction.api.render(interaction.ctx,'lightsea',input(250,{bursts:[burst]})));
assert.equal(interaction.uniforms.get('uWaves[0]')[3],.25,'renderer power reaches the cinematic wave');
assert(Math.abs(interaction.uniforms.get('uImpulse')-(1-Math.exp(-2.5))*Math.exp(-.425)*.25)<1e-8,'material light uses a smooth power-weighted envelope');
interaction.api.render(interaction.ctx,'lightsea',input(275,{bursts:[{...burst,strength:0}]}));
assert.equal(interaction.uniforms.get('uWaves[0]')[3],0,'an explicit zero strength is respected');
assert.equal(interaction.uniforms.get('uImpulse'),0,'zero strength suppresses the material light');
interaction.api.render(interaction.ctx,'lightsea',input(300,{bursts:[burst],reduced:true,impulse:1}));
assert(interaction.uniforms.get('uWaves[0]').every(value=>value===0),'comfort mode suppresses pointer waves');
assert.equal(interaction.uniforms.get('uImpulse'),0,'comfort mode also suppresses moon and accretion illumination');
interaction.api.render(interaction.ctx,'lightsea',input(325,{bursts:[{...burst,born:NaN}]}));
assert(interaction.uniforms.get('uWaves[0]').every(value=>value===0),'invalid interaction timestamps cannot poison uniforms');
for(const scene of ['galaxy','singularity']){
  const light={...burst,scene,born:400,power:.8};
  interaction.api.render(interaction.ctx,scene,input(400,{bursts:[light]}));
  assert.equal(interaction.uniforms.get('uImpulse'),0,'new light starts continuously from the existing material');
  interaction.api.render(interaction.ctx,scene,input(650,{bursts:[light]}));
  const lit=interaction.uniforms.get('uImpulse');assert(lit>0&&lit<.8);
  interaction.api.render(interaction.ctx,scene,input(4400,{bursts:[light]}));
  assert(interaction.uniforms.get('uImpulse')<lit*.01,'material light settles back without persistent brightness');
}
interaction.api.destroy();

// Freeze the camera clock. Music changes material inputs only. Legacy beat
// fields, including malformed waves, must never enter the pointer channel.
const nativeLight=fixture(),levels={bass:.125,voice:.25,air:.5,swell:.75};
const channels=[.125,.25,.5,.75];
for(const id of [...scenes,'nebula','shockwave','aurora','silk','lunar','argent','magnetar','tidal']){
  const render=(music,musicGlow=1,reduced=false)=>{
    assert(nativeLight.api.render(nativeLight.ctx,id,input(50,{music,musicGlow,reduced})));
    assert.equal(nativeLight.uniforms.get('uImpulse'),0);
    assert(nativeLight.uniforms.get('uWaves[0]').every(v=>v===0));
    return nativeLight.uniforms.get('uMusic');
  };
  assert.deepEqual(render(levels),channels);
  assert.deepEqual(render({...levels,hit:1,wave:.25,waveStrength:1}),channels);
  assert.deepEqual(render(levels,1.5),channels.map(v=>1.5*v));
  for(const v of [render(levels,1,true),render(levels,0),render(null),render({bass:NaN})])assert.deepEqual(v,[0,0,0,0]);
  for(const [crest,strength,reduced,expected] of [[0,1,false,0],[.75,1,false,.75],[.75,.5,false,.375],[.75,1.5,false,1],[1,0,false,0],[1,1,true,0],[NaN,1,false,0]]){
    render({...levels,crest},strength,reduced);
    assert.equal(nativeLight.uniforms.get('uCrest'),expected,'arrangement in '+id);
  }
  render({...levels,crest:.75});
  assert(nativeLight.api.render(nativeLight.ctx,id,input(170,{paused:true,music:{...levels,crest:0},musicGlow:1})));
  assert.equal(nativeLight.uniforms.get('uCrest'),.75,'hold geometry on pause in '+id);
  const pixel=nativeLight.sources.at(-1);
  assert(pixel.split('uGroove').length>2&&!pixel.slice(pixel.lastIndexOf('void main()')).includes('uGroove'),'rhythm must shape local geometry in '+id);
  assert(!pixel.slice(pixel.lastIndexOf('void main()')).includes('uCrest'),'no arrangement pass in screen space for '+id);
  assert(pixel.split('uCrest').length>2,'scene needs its own arrangement model '+id);
  assert(!pixel.slice(pixel.lastIndexOf('void main()')).includes('uMusic'),'no music pass in screen space for '+id);
  assert(pixel.includes('uMusic.'),'scene must sample score within its surface model '+id);
}
assert.equal(nativeLight.sources.length,12);
nativeLight.api.destroy();
console.log('[PASS] 12 cinematic shaders keep audio in local material inputs, preserve gesture isolation and never apply music in the final screen pass');

const meadowSandbox={window:{}};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../../reed-meadow.js'),'utf8'),meadowSandbox);
const meadow=meadowSandbox.window.ReedMeadow;
function reedGeometry({bursts=[],reduced=false}={}){
  meadow.destroy();const geometry=[];
  const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})},
    {get:(target,name)=>name in target?target[name]:(...args)=>{if(args.length)geometry.push(name,...args);}});
  meadow.render(ctx,input(0,{width:820,height:620,quality:0,reduced,bursts}));geometry.length=0;
  meadow.render(ctx,input(250,{width:820,height:620,quality:0,reduced,bursts}));
  return JSON.stringify(geometry);
}
const reedBurst={scene:'reeds',born:0,x:450,power:.25};
const still=reedGeometry(),moving=reedGeometry({bursts:[reedBurst]});
assert.notEqual(moving,still,'pointer gust displaces projected reeds');
assert.equal(reedGeometry({bursts:[{...reedBurst,born:250}]}),still,'pointer gust begins at zero displacement');
assert.equal(reedGeometry({bursts:[{...reedBurst,power:0}]}),still,'zero power produces no gust');
assert.equal(reedGeometry({bursts:[{...reedBurst,strength:0}]}),still,'explicit strength overrides renderer power');
assert.notEqual(reedGeometry({bursts:[{...reedBurst,power:.8}]}),moving,'gust amplitude follows interaction strength');
assert.equal(reedGeometry({reduced:true,bursts:[reedBurst]}),reedGeometry({reduced:true}),'reduced motion suppresses manual gusts');
assert.equal(reedGeometry({bursts:[{...reedBurst,born:NaN}]}),still,'invalid gust timestamps are ignored');
const recent=Array.from({length:4},(_,i)=>({...reedBurst,x:100+i*160}));
assert.equal(reedGeometry({bursts:[...Array.from({length:100},()=>reedBurst),...recent]}),reedGeometry({bursts:recent}),'only four recent interactions affect geometry');
meadow.suspend();assert.equal(meadow.inspect().active,false);meadow.destroy();
console.log('[PASS] cinematic and meadow interactions honor power, zero strength, gradual gust attack and reduced motion; invalid timestamps and viewport sizes remain safe');
const nodes=[],created=[];
const original={tagName:'CANVAS',width:1770,height:1170,getBoundingClientRect:()=>({x:0,y:0,width:1180,height:780}),after:node=>nodes.push(node)};
function snapshotCanvas(){
 const copied=[],draws=[],context={drawImage(source,...box){copied.push(source);draws.push({source,box,opacity:this.globalAlpha});}};
 const canvas={width:0,height:0,style:{},copied,draws,getContext:()=>context,setAttribute(){},
   remove(){const index=nodes.indexOf(canvas);if(index>=0)nodes.splice(index,1);},
   animate(keyframes){const record={keyframes,progress:0,onfinish:null,cancel(){this.canceled=true;},effect:{getComputedTiming:()=>({progress:record.progress})}};canvas.record=record;return record;}};
 created.push(canvas);return canvas;
}
let transitionClock=0;
const transitionsSandbox={performance:{now:()=>transitionClock},window:{},document:{createElement:snapshotCanvas,getElementById:()=>null},getComputedStyle:node=>({visibility:'visible',opacity:node.visibleOpacity||'1'})};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../../scene-transitions.js'),'utf8'),transitionsSandbox);
const transitions=transitionsSandbox.window.SceneTransitions;
transitions.prepare([original]);transitions.start([original]);assert.equal(nodes.length,1);assert.equal(transitions.status().active,1);assert(transitions.status().bytes<=1280*960*4);
const old=nodes[0],oldFinish=old.record.onfinish;old.record.progress=.4;
old.visibleOpacity='.57';old.getBoundingClientRect=()=>({x:-12,y:-6,width:1218,height:810});
assert.match(old.record.keyframes.at(-1).transform,/scale\(1\.045\)/);
transitions.prepare([original]);assert.equal(nodes.length,1);assert(nodes[0].copied.includes(old));assert.equal(old.width,1);transitions.start([original]);oldFinish();assert.equal(nodes.length,1);
const retained=nodes[0].draws.find(draw=>draw.source===old);
assert.equal(retained.opacity,.57);assert(retained.box[0]<0&&retained.box[1]<0&&retained.box[2]>nodes[0].width);
transitions.cancel();assert.equal(nodes.length,0);assert.equal(transitions.status().bytes,0);
transitions.prepare([original]);transitions.start([original],'scene',false);assert.equal(nodes.length,0);
transitions.prepare([original]);transitions.start([],'atmosphere');assert.equal(nodes.length,0);
transitions.prepare([original]);
transitions.resume(true,false);
assert.equal(transitions.status().snapshot,true);
assert.equal(transitions.status().active,0,'the outgoing frame waits for the destination');
transitionClock=750;
transitions.resume(true,false);
assert.equal(transitions.status().active,1,'a slow renderer releases the snapshot to its fallback');
transitions.resume(false);
assert.equal(transitions.status().active,0);
assert.equal(nodes.length,0);
assert(created.every(canvas=>canvas.width===1&&canvas.height===1));
transitionsSandbox.getComputedStyle=()=>({visibility:'visible',zIndex:'8',opacity:'.65',mixBlendMode:'multiply'});
transitions.prepareAtmosphere(original);transitions.startAtmosphere();assert.equal(nodes.length,1);assert.equal(transitions.status().atmosphereSnapshot,true);
const oldAtmosphere=nodes[0],oldAtmosphereFinish=oldAtmosphere.record.onfinish;oldAtmosphere.record.progress=.5;
transitions.prepareAtmosphere(original);assert.equal(nodes.length,1);assert(nodes[0].copied.includes(oldAtmosphere));transitions.startAtmosphere();oldAtmosphereFinish();assert.equal(nodes.length,1);
assert.equal(nodes[0].draws[0].opacity,.65);assert.equal(nodes[0].draws[1].opacity,.5);
assert.equal(nodes[0].style.opacity,'1');assert.equal(nodes[0].style.mixBlendMode,'multiply');
transitions.prepare([original]);transitions.start([original]);assert.equal(nodes.length,2,'scene and ambient fades coexist');
transitions.cancel();assert.equal(nodes.length,0);assert.equal(transitions.status().bytes,0);
console.log('[PASS] asynchronous shaders never poll blocking compile state; scene crossfades retain visible composition and bound/release their single snapshot');


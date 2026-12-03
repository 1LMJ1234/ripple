'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),P=require('../../../prism-stage');
const optics=require('../../../spatial-optics');
const focused={from:2,to:2,mix:0};
assert.deepEqual(optics.lyricPlane(2,focused,1),{scale:1,blur:0});
assert.deepEqual(optics.lyricPlane(3,focused,0),{scale:1,blur:0});
const near=optics.lyricPlane(1,focused,1),far=optics.lyricPlane(3,focused,1);
assert(near.scale>1&&far.scale<1&&near.blur>0&&far.blur>near.blur);
for(const index of [2,3])assert.equal(optics.lyricPlane(index,{from:2,to:3,mix:.5},1).blur,0);
assert(optics.defocus(2,5,7)>optics.defocus(10,5,7)&&optics.defocus(5,5,7)===0);
const positions=layout=>[...[...layout.lines,...layout.arcs,...layout.polygons].flatMap(p=>p.points.flat()),...layout.dots.flatMap(p=>[p.x,p.y,p.r])];
let cases=0;
for(const style of P.styles)for(const [width,height]of [[520,380],[960,820],[1440,900],[4096,3072]])for(const time of [0,.01,1.99,2,2.01,15.7,3600]){
 const input={style,width,height,time,index:3,energy:.8};const layout=P.compose(input);assert.deepEqual(layout,P.compose(input));assert(positions(layout).every(Number.isFinite));assert(positions(layout).every(n=>Math.abs(n)<20000));assert(layout.lines.length+layout.arcs.length+layout.polygons.length+layout.dots.length<=64);
 const size=P.backingSize(width,height,4);assert(size.width*size.height<=P.MAX_PIXELS);assert(size.ratio<=1.5);
 const reduced=P.compose({...input,reduced:true});assert.deepEqual(reduced,P.compose({...input,time:time+100,energy:.1,reduced:true}));
 cases++;
}
assert.deepEqual(P.styles,['prism','halo','letterpress']);
for(const style of ['__proto__','constructor',{},null,'missing'])assert.equal(P.normalizeFrame({style}).style,'prism');
for(const key of ['time','width','height','energy','index'])for(const n of [NaN,Infinity,-Infinity,-1e30,1e30])assert(positions(P.compose({[key]:n})).every(Number.isFinite));
const normal=P.normalizeFrame({style:'halo',width:900,height:700,time:5,energy:.8});
assert.equal(P.shouldPaint(normal,{...normal}),false);assert.equal(P.shouldPaint(normal,{...normal,time:5.01}),true);assert.equal(P.shouldPaint(normal,{...normal,hidden:true},true),false);assert.equal(P.shouldPaint(normal,{...normal},true),true);
assert.equal(P.normalizeFrame({paused:true,energy:1}).energy,1);
// A depth gate wraps outside the lyric aperture and is invisible at the seam.
const a=P.compose({time:1/.115-1e-7}),b=P.compose({time:1/.115+1e-7});
assert(Math.abs(a.lines[10].alpha-b.lines[10].alpha)<1e-8);
const signatures=P.styles.map(style=>{const p=P.compose({style,time:2});return[p.lines.length,p.arcs.length,p.polygons.length,p.dots.length].join(':');});assert.equal(new Set(signatures).size,3);
const [corridor,orbit,folds]=P.styles.map(style=>P.compose({style,width:1200,height:650,time:0}));
assert(corridor.lines[0].points[0][0]<corridor.lines[0].points[2][0],'Left rails converge toward the vanishing point');
assert(orbit.arcs.every(({points})=>Math.max(...points.map(point=>point[2]))-Math.min(...points.map(point=>point[2]))>.5),'Every orbit travels in depth');
assert.deepEqual(folds.polygons[0].points[1],folds.polygons[1].points[1],'Both paper faces share a projected crease');
assert(folds.polygons[0].points[0][2]>folds.polygons[1].points[0][2],'The back and front faces recede from the crease');
const first=P.transitionWeights({prism:1},'halo',120,380),retarget=P.transitionWeights(first,'letterpress',0,380);assert.deepEqual(retarget,first);assert.deepEqual(P.transitionWeights(first,'letterpress',380,380),{letterpress:1});
for(let i=0;i<500;i++){const p=P.transitionWeights({prism:Math.sin(i),halo:Math.cos(i),letterpress:.3},P.styles[i%3],i,380);assert(Math.abs(Object.values(p).reduce((n,v)=>n+v,0)-1)<1e-6);assert(Object.keys(p).length<=3);}
// A browser lifecycle model verifies that this renderer does no independent scheduling,
// releases its backing store and sleeps with unchanged paused/reduced/hidden frames.
let now=0,reads=0,observed=null,unloaded=null,rafCalls=0;
const gradient=()=>({addColorStop(){}});
const context=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},{get:(obj,key)=>obj[key]||(()=>{}),set:(obj,key,value)=>(obj[key]=value,true)});
const canvas={width:300,height:150,hidden:true,style:{},setAttribute(){},getContext(){return context;},getBoundingClientRect(){reads++;return{width:900,height:600};}};
const sandbox={window:{ResonanceField:require('../../../resonance-field'),SpatialOptics:optics,SceneMaterials:require('../../../scene-materials'),UiMotion:{timing:()=>380}},document:{hidden:false,createElement:()=>canvas},ResizeObserver:class{constructor(callback){this.callback=callback;}observe(){observed=this;}disconnect(){observed=null;}},addEventListener:(type,callback)=>{if(type==='unload')unloaded=callback;},performance:{now:()=>now},devicePixelRatio:4,requestAnimationFrame(){rafCalls++;}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../../prism-stage.js'),'utf8'),sandbox);
const browser=sandbox.window.PrismStage;browser.init({prepend(){}});browser.init({prepend(){throw Error('Mounted twice');}});browser.sync(true);
const initial={style:'prism',time:2,index:1,energy:.7};browser.frame(initial);assert.equal(browser.inspect().canvasCount,1);assert.equal(browser.inspect().painted,1);assert.equal(reads,1);assert(browser.inspect().pixels<=P.MAX_PIXELS);assert(browser.animating());
browser.frame({...initial,paused:true});const frozen=browser.inspect().painted;browser.frame({...initial,paused:true,energy:.01});assert.equal(browser.inspect().painted,frozen);assert.equal(browser.animating(),false);
browser.frame({...initial,paused:true,depth:.8});
assert(browser.inspect().painted===frozen+1&&browser.inspect().defocused>0&&browser.inspect().depth===.8);
browser.frame({...initial,paused:true,depth:.8,glow:0,hue:90});
assert.equal(canvas.style.filter,'hue-rotate(90deg)');
assert.equal(browser.inspect().defocused,0);
assert.equal(browser.animating(),false);
browser.frame({...initial,style:'halo',paused:true});now=100;browser.frame({...initial,style:'halo',paused:true});const visible={...browser.inspect().weights};now=125;browser.frame({...initial,style:'letterpress',paused:true});assert.deepEqual({...browser.inspect().weights},visible);assert(browser.animating());assert(browser.inspect().primitives<=192);
now=510;browser.frame({...initial,style:'letterpress',paused:true});assert.equal(browser.animating(),false);assert.deepEqual({...browser.inspect().weights},{letterpress:1});
browser.frame({...initial,reduced:true});const reducedPaint=browser.inspect().painted;browser.frame({...initial,time:20,energy:.1,reduced:true});assert.equal(browser.inspect().painted,reducedPaint);assert.equal(browser.animating(),false);
sandbox.document.hidden=true;browser.frame({...initial,time:30});assert.equal(browser.inspect().painted,reducedPaint);assert.equal(browser.animating(),false);sandbox.document.hidden=false;
observed.callback([{contentRect:{width:850,height:500}}]);browser.frame(initial);assert.equal(reads,1);assert.equal(rafCalls,0);
browser.sync(false);assert.equal(browser.inspect().pixels,1);assert.equal(browser.animating(),false);assert.equal(canvas.hidden,true);unloaded();assert.equal(observed,null);
console.log('[PASS] '+cases+' deterministic scenery layouts, bounded geometry and resolution, paused/reduced/hidden lifecycle, interruptible blend and no independent RAF');

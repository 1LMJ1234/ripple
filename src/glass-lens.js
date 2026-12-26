/* A static displacement field moves only the live backdrop at the beveled
   rim of the player. The real controls stay above the lens and keep their
   native hit targets. No capture of the desktop, scene, lyrics or artwork. */
(function(root){
  'use strict';
  function displacement(width,height,radius,sheet=false){
    // Budget by surface, not by screen size. A tall transport at high DPI
    // must never claim the larger edit-sheet atlas.
    const scale=Math.min(1,768/width,(sheet?448:128)/height);
    const w=Math.max(2,Math.round(width*scale)),h=Math.max(2,Math.round(height*scale));
    const rgba=new Uint8ClampedArray(w*h*4);
    const a=width*.5,b=height*.5,r=Math.max(1,Math.min(radius,a,b));
    const thickness=Math.min(19,r*.92,b*.32);
    // Most texels are neutral. Fill them in bulk and only evaluate the
    // bevel at the four margins. Keep the full corner quadrants.
    const data=new Uint32Array(rgba.buffer);
    data.fill(new Uint32Array(new Uint8Array([128,128,128,255]).buffer)[0]);
    const bandX=Math.ceil(Math.max(r,thickness)*w/width);
    const bandY=Math.ceil(Math.max(r,thickness)*h/height);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      if(i===bandX&&j>=bandY&&j<h-bandY&&2*bandX<w)i=w-bandX;
      const x=(i+.5)*width/w-a,y=(j+.5)*height/h-b;
      const dx=Math.abs(x)-a+r,dy=Math.abs(y)-b+r;
      const qx=Math.max(0,dx),qy=Math.max(0,dy),magnitude=Math.hypot(qx,qy);
      const inside=r-magnitude-Math.min(0,Math.max(dx,dy));
      if(inside<=0||inside>=thickness)continue;
      const t=inside/thickness;
      // Smooth entrance, steep lip, and a small inverse shoulder. The
      // central reading area and the outermost line have zero displacement.
      // Ease the derivative at both seams so a bright lyric or horizon
      // crossing a rounded corner cannot produce a second hard contour.
      const eased=t*t*(3-2*t);
      const bend=Math.sin(eased*Math.PI)*(1.72-2.95*eased)*127;
      const nx=magnitude?qx/magnitude:Number(dx>dy),ny=magnitude?qy/magnitude:Number(dy>=dx);
      const k=(j*w+i)*4;
      rgba[k]=128-bend*nx*Math.sign(x);rgba[k+1]=128-bend*ny*Math.sign(y);
      rgba[k+2]=128;rgba[k+3]=255;
    }
    return {width:w,height:h,rgba};
  }
  if(typeof module==='object'&&module.exports){module.exports={displacement};return;}
  const NS='http://www.w3.org/2000/svg';
  function element(tag,attrs){
    const node=document.createElementNS(NS,tag);
    for(const [key,val]of Object.entries(attrs))node.setAttribute(key,String(val));
    return node;
  }
  function install(){
    const target=document.querySelector('#playerView .transport');
    if(!target||!window.CSS?.supports('backdrop-filter','url("#rippleGlass")'))return;
    let field='',version=0,timer=0,rootSvg=null,image,offset,pixels=0;
    function create(){
      rootSvg=element('svg',{width:0,height:0,'aria-hidden':true,id:'rippleGlassFilters'});
      const filter=element('filter',{id:'rippleGlass',x:0,y:0,width:'100%',height:'100%','color-interpolation-filters':'sRGB'});
      image=element('feImage',{x:0,y:0,preserveAspectRatio:'none',result:'rim'});
      offset=element('feDisplacementMap',{in:'SourceGraphic',in2:'rim',xChannelSelector:'R',yChannelSelector:'G',scale:0});
      filter.append(image,offset);
      rootSvg.append(filter);document.body.append(rootSvg);
    }
    const cache=new Map();
    let pending='',revision=0,closed=false,builds=0;
    function visible(){
      const body=document.body;
      return !closed&&!document.hidden&&body.dataset.view==='player'
        &&body.classList.contains('mat-liquid')&&body.dataset.glassBudget==='local'
        &&!body.classList.contains('window-resizing');
    }
    async function encode(width,height,radius,sheet=false){
      const map=displacement(width,height,radius,sheet);
      const canvas=document.createElement('canvas');
      canvas.width=map.width;canvas.height=map.height;
      // Force a CPU buffer for this tiny procedurally painted image. A GPU
      // readback during a page transition would wait for all prior draws.
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx)return;
      ctx.putImageData(new ImageData(map.rgba,map.width,map.height),0,0);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      canvas.width=canvas.height=1;
      if(!blob||closed)return;
      const href=await new Promise(resolve=>{
        const reader=new FileReader();
        reader.onloadend=()=>resolve(reader.result);
        reader.readAsDataURL(blob);
      });
      return href?{href,width,height,pixels:map.width*map.height}:null;
    }
    function apply(key,map){
      if(!rootSvg)create();
      // The parent SVG is 0 x 0, so use the host's CSS pixels even at 2x.
      image.setAttribute('width',map.width);
      image.setAttribute('height',map.height);
      image.setAttribute('href',map.href);
      target.style.setProperty('--ripple-lens','url("#rippleGlass")');
      field=key;pixels=map.pixels;version++;
      strength();
    }
    function strength(){
      if(!offset)return;
      const power=Math.max(0,parseFloat(document.documentElement.style.getPropertyValue('--mat-refraction'))||0);
      const next=String(Math.min(22,power*2.3));
      if(offset.getAttribute('scale')!==next)offset.setAttribute('scale',next);
    }
    function dimensions(){
      const w=target.offsetWidth,h=target.offsetHeight;
      if(w<80||h<32)return null;
      const radius=parseFloat(getComputedStyle(target).borderTopLeftRadius)||18;
      return {w,h,radius,key:w+'|'+h+'|'+radius};
    }
    async function update(){
      clearTimeout(timer);timer=0;
      if(!visible())return;
      const box=dimensions();
      if(!box)return;
      const {w,h,radius,key}=box;
      if(key===pending)return;
      const token=++revision;
      pending='';
      if(field===key){strength();return;}
      const existing=cache.get(key);
      if(existing){
        cache.delete(key);cache.set(key,existing);apply(key,existing);
        return;
      }
      pending=key;
      try{
        const map=await encode(w,h,radius);
        if(!map||closed||token!==revision)return;
        builds++;
        cache.set(key,map);
        if(cache.size>3)cache.delete(cache.keys().next().value);
        if(visible()&&dimensions()?.key===key)apply(key,map);
      }catch{
        // The CSS brightness/blur fallback remains usable without a map.
      }finally{
        if(token===revision)pending='';
      }
    }
    function schedule(){
      clearTimeout(timer);
      if(document.body.dataset.view!=='player'||document.hidden)return;
      timer=setTimeout(update,document.body.classList.contains('window-resizing')?190:78);
    }
    const resize=new ResizeObserver(schedule);
    resize.observe(target);
    const budget=new MutationObserver(schedule);
    budget.observe(document.body,{attributes:true,attributeFilter:['data-glass-budget','data-view']});
    document.addEventListener('visibilitychange',schedule);
    root.addEventListener('resize',schedule,{passive:true});
    root.addEventListener('ripple:material',schedule);
    root.addEventListener('beforeunload',()=>{closed=true;revision++;cache.clear();clearTimeout(timer);resize.disconnect();budget.disconnect();},{once:true});
    // A single front sheet may refract its own background. Do not sample
    // the screen or create a texture per child, control, or pointer event.
    const selectors='#quickSettings,#nightMenu,#abMenu,#noiseMenu,#sleepMenu,#speedChoices,#playbackTimelineMenu,#musicFinder,#queueDrawer,#effectPanel,#playerTuning';
    const accessible=matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');
    let owner,overlayImage,overlayOffset,ownerKey='',frame=0,epoch=0;
    const producing=new Map(),held=new Set();
    function requestField(key,w,h,radius){
      if(fields.has(key))return fields.get(key);
      if(producing.has(key))return producing.get(key);
      const task=encode(w,h,radius,true).finally(()=>producing.delete(key));
      producing.set(key,task);
      return task;
    }
    const fields=new Map();
    function release(){
      if(!owner)return;
      owner.removeAttribute('data-optic');
      owner=null;ownerKey='';
    }
    function available(){
      const body=document.body;
      return !closed&&!held.size&&!document.hidden&&!accessible.matches&&body.classList.contains('mat-liquid')&&
        body.dataset.glassBudget==='local'&&!body.classList.contains('window-resizing');
    }
    function offer(){
      const list=[...document.querySelectorAll(selectors)];
      return list.find(el=>el.matches(':popover-open'))||
        list.find(el=>!el.hidden&&!el.matches('[inert],[aria-hidden=true],[data-workspace-flight],[data-tune-resize]')&&
          (el.matches('.open,dialog[open]')||el.id==='playerTuning'&&el.offsetWidth));
    }
    async function refract(){
      const ticket=++epoch;
      const el=available()&&offer();
      if(!el){release();return;}
      const w=el.offsetWidth,h=el.offsetHeight;
      // Chromium filters the full sheet even though only the rim bends.
      // Large editors keep colour transmission and the CSS lip. Avoid
      // running a second, multi-megapixel displacement pass each frame.
      const pixels=w*h*devicePixelRatio*devicePixelRatio;
      if(w<80||h<40||pixels>720000){release();return;}
      const radius=Math.max(8,parseFloat(getComputedStyle(el).borderTopLeftRadius)||18);
      const key=w+'|'+h+'|'+radius;
      if(el!==owner||ownerKey!==key)release();
      try{
        if(!owner){
          const map=await requestField(key,w,h,radius);
          if(!map||ticket!==epoch||!available()||el!==offer()||w!==el.offsetWidth||h!==el.offsetHeight)return;
          fields.set(key,map);
          if(fields.size>3)fields.delete(fields.keys().next().value);
          if(!rootSvg)create();
          if(!overlayImage){
            const f=element('filter',{id:'rippleSheet',x:0,y:0,width:'100%',height:'100%','color-interpolation-filters':'sRGB'});
            overlayImage=element('feImage',{x:0,y:0,preserveAspectRatio:'none',result:'field'});
            overlayOffset=element('feDisplacementMap',{in:'SourceGraphic',in2:'field',xChannelSelector:'R',yChannelSelector:'G',scale:0});
            f.append(overlayImage,overlayOffset);rootSvg.append(f);
          }
          for(const name of ['width','height','href'])overlayImage.setAttribute(name,map[name]);
          owner=el;ownerKey=key;
          owner.setAttribute('data-optic','');
        }
        const power=parseFloat(document.documentElement.style.getPropertyValue('--mat-refraction'))||0;
        const scale=String(Math.min(32,Math.max(0,power*3.8)));
        if(overlayOffset.getAttribute('scale')!==scale)overlayOffset.setAttribute('scale',scale);
      }catch{if(ticket===epoch)release();}
    }
    function order(){
      clearTimeout(frame);
      // A map covers an untransformed rectangle. Reuse the cached map
      // after the editor lands rather than distorting the moving pane.
      if(owner?.matches('[data-workspace-flight],[data-tune-resize]')){epoch++;release();}
      if(!available()){epoch++;release();return;}
      frame=setTimeout(refract,85);
    }
    // Do not keep a changing displacement map on a live range drag.
    function dragging(event){
      const slider=event.target.closest?.('input[type=range],.curve-handle');
      if(!slider||event.button!==0||!slider.closest(selectors))return;
      held.add(event.pointerId);
      order();
    }
    function finished(event){
      if(!held.delete(event.pointerId)||held.size)return;
      order();
    }
    function reset(){
      held.clear();order();
    }
    document.addEventListener('pointerdown',dragging,true);
    for(const type of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(type,finished,true);
    root.addEventListener('blur',reset);
    const panes=new ResizeObserver(order);
    const shown=new MutationObserver(order);
    function watch(){
      for(const n of document.querySelectorAll(selectors)){
        panes.observe(n);
        shown.observe(n,{attributes:true,attributeFilter:['hidden','open','class','aria-hidden','data-workspace-flight','data-tune-resize']});
      }
      order();
    }
    shown.observe(document.body,{attributes:true,attributeFilter:['data-glass-budget','data-material','data-view','data-tune-dock','data-tune-float']});
    requestAnimationFrame(watch);
    document.addEventListener('toggle',event=>{if(event.target.matches(selectors))watch();},true);
    document.addEventListener('visibilitychange',reset);
    accessible.addEventListener('change',order);
    root.addEventListener('ripple:material',order);
    root.addEventListener('resize',order,{passive:true});
    root.addEventListener('beforeunload',()=>{
      clearTimeout(frame);epoch++;fields.clear();panes.disconnect();shown.disconnect();release();
    },{once:true});
    root.GlassLens={inspect:()=>({version,pixels,field,builds,pending,cached:cache.size,dragging:held.size,sheet:owner?.id||null,scale:Number(offset?.getAttribute('scale')||0)})};
    schedule();
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})(typeof window==='object'?window:globalThis);

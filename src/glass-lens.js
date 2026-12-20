/* A static displacement field moves only the live backdrop at the beveled
   rim of the player. The real controls stay above the lens and keep their
   native hit targets. No capture of the desktop, scene, lyrics or artwork. */
(function(root){
  'use strict';
  function displacement(width,height,radius){
    const scale=Math.min(1,768/width,128/height);
    const w=Math.max(2,Math.round(width*scale)),h=Math.max(2,Math.round(height*scale));
    const rgba=new Uint8ClampedArray(w*h*4);
    const a=width*.5,b=height*.5,r=Math.max(1,Math.min(radius,a,b));
    const thickness=Math.min(16,r*.8,b*.32);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const x=(i+.5)*width/w-a,y=(j+.5)*height/h-b;
      const dx=Math.abs(x)-a+r,dy=Math.abs(y)-b+r;
      const qx=Math.max(0,dx),qy=Math.max(0,dy),magnitude=Math.hypot(qx,qy);
      const inside=r-magnitude-Math.min(0,Math.max(dx,dy));
      if(inside<=0||inside>=thickness){
        const k=(j*w+i)*4;
        rgba[k]=rgba[k+1]=rgba[k+2]=128;rgba[k+3]=255;
        continue;
      }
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
    async function encode(width,height,radius){
      const map=displacement(width,height,radius);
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
    root.GlassLens={inspect:()=>({version,pixels,field,builds,pending,cached:cache.size,scale:Number(offset?.getAttribute('scale')||0)})};
    schedule();
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})(typeof window==='object'?window:globalThis);

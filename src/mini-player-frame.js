'use strict';
// Bounds are kept in native display-independent pixels per layout. Legacy files
// contain one rectangle only, which becomes the standard bar's position.
const sizes={bar:[368,158,300,148],pill:[306,118,252,108],cover:[398,186,324,150],record:[370,186,314,154],focus:[320,158,244,148]};
function initialForm(saved) {
  return typeof saved?.form==='string'&&Object.hasOwn(sizes,saved.form)?saved.form:'bar';
}
function place(form,saved,screen,anchor){
  if(!Object.hasOwn(sizes,form))form='bar';
  const [w,h,mw,mh]=sizes[form], prior=saved?.forms?.[form]||(!saved?.forms?saved:null);
  const x=prior?.x??anchor?.x,y=prior?.y??anchor?.y,has=Number.isFinite(x)&&Number.isFinite(y);
  const area=(has?screen.getDisplayMatching({x:Math.round(x),y:Math.round(y),width:w,height:h}):screen.getPrimaryDisplay()).workArea;
  const fit=(v,min,max)=>Math.round(Math.min(max,Math.max(min,v)));
  const width=fit(Number.isFinite(prior?.width)?prior.width:w,mw,Math.min(760,area.width));
  const height=fit(Number.isFinite(prior?.height)?prior.height:h,mh,Math.min(398,area.height));
  return {x:fit(has?x:area.x+area.width-width-26,area.x,area.x+area.width-width),
    y:fit(has?y:area.y+area.height-height-26,area.y,area.y+area.height-height),width,height};
}
function attach(win,screen,saved,write){
  let form=initialForm(saved),timer=0;
  const forms={...saved?.forms};
  const remember=()=>{if(!win.isDestroyed())forms[form]=win.getBounds();};
  const flush=()=>{clearTimeout(timer);write({forms,form});};
  const changed=()=>{remember();clearTimeout(timer);timer=setTimeout(flush,260);};
  win.on('move',changed);win.on('resize',changed);win.on('closed',flush);
  win.on('close',remember);
  return ({layout,width,height}={})=>{
    if(win.isDestroyed()||!Object.hasOwn(sizes,layout))return;
    const current=win.getBounds();
    if(Number.isFinite(width)&&Number.isFinite(height)){
      if(form!==layout)return;
      forms[form]={...current,width,height};
    }else{
      if(form!==layout)remember();
      form=layout;
    }
    win.setBounds(place(form,{forms},screen,current));
    changed();
  };
}
module.exports={attach,place,initialForm};

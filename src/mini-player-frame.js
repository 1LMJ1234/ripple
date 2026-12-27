'use strict';
// Bounds are kept in native display-independent pixels per layout. Legacy files
// contain one rectangle only, which becomes the standard bar's position.
const sizes=require('./mini-player-sizes');
function initialForm(saved) {
  return typeof saved?.form==='string'&&Object.hasOwn(sizes,saved.form)?saved.form:'bar';
}
function place(form,saved,screen,anchor){
  if(!Object.hasOwn(sizes,form))form='bar';
  const [w,h,mw,mh]=sizes[form], prior=saved?.forms?.[form]||(!saved?.forms?saved:null);
  const x=prior?.x??anchor?.x,y=prior?.y??anchor?.y,has=Number.isFinite(x)&&Number.isFinite(y);
  const fit=(v,min,max)=>Math.round(Math.min(max,Math.max(min,v)));
  const wanted={
    width:fit(Number.isFinite(prior?.width)?prior.width:w,mw,760),
    height:fit(Number.isFinite(prior?.height)?prior.height:h,mh,398)
  };
  const area=(has?screen.getDisplayMatching({x:Math.round(x),y:Math.round(y),...wanted}):screen.getPrimaryDisplay()).workArea;
  const width=Math.min(wanted.width,area.width),height=Math.min(wanted.height,area.height);
  return {x:fit(has?x:area.x+area.width-width-26,area.x,area.x+area.width-width),
    y:fit(has?y:area.y+area.height-height-26,area.y,area.y+area.height-height),width,height};
}
function attach(win,screen,saved,write){
  let form=initialForm(saved),timer=0;
  let hasNativeForm=saved?.form===form;
  const forms={...saved?.forms};
  const remember=()=>{if(!win.isDestroyed())forms[form]=win.getBounds();};
  const flush=()=>{clearTimeout(timer);write({forms,form});};
  const changed=()=>{remember();clearTimeout(timer);timer=setTimeout(flush,260);};
  // The constructor has already placed the legacy rectangle. Keep it through
  // the renderer's first layout request, even before a native move event.
  remember();
  const refit=()=>{
    if(win.isDestroyed())return;
    const active=win.getBounds();
    const next=place(form,{forms:{[form]:active}},screen);
    if(Object.keys(next).some(key=>next[key]!==active[key]))win.setBounds(next);
  };
  screen.on('display-removed',refit);
  screen.on('display-metrics-changed',refit);
  win.on('move',changed);win.on('resize',changed);
  win.on('closed',()=>{
    screen.removeListener('display-removed',refit);
    screen.removeListener('display-metrics-changed',refit);
    flush();
  });
  win.on('close',remember);
  return ({layout,width,height,restore,relative}={})=>{
    if(win.isDestroyed()||typeof layout!=='string'||!Object.hasOwn(sizes,layout))return;
    if(restore){
      // Local storage only seeds pre-layout profiles. Never resize a restored
      // native frame to the renderer's default before the first paint.
      if(hasNativeForm)layout=form;
      win.webContents.send('miniPlayer:frame',layout);
      if(layout===form)return;
    }
    hasNativeForm=true;
    const current=win.getBounds();
    if(Number.isFinite(width)&&Number.isFinite(height)){
      if(form!==layout)return;
      // A burst of keys can arrive before the renderer observes its first
      // resize event. Apply each delta to the current native dimensions.
      if(relative===true){
        width+=current.width;
        height+=current.height;
      }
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

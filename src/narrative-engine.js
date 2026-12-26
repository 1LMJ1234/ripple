/* Single scheduler, active GPU context and media-time lyric snapshot. */
(() => {
 'use strict';
 const {ids,ledScenes,clamp,smooth}=NarrativeCore;
 const defaults={weather:.65,musicLight:.65,day:'dawn',location:'city',fog:.95,headlight:.7,fogWriting:'write',fogComposition:'varied',fogFont:'finger',fogSize:100,fogSpot:4.3,fogMemory:3.4,subtitleMotion:'rise',fogGlass:'rain',platformLight:'blue',platformView:'board',platformReveal:'timed',platformFont:'shared',platformLayout:'scene',platformSize:100,autoCamera:true,sensitivity:.7,brightness:1,pace:1,translation:true,cityTilt:18,cityYaw:-102,cityPosition:"north",cityInk:"ivory",cityPalette:"umber",cityReveal:"word",cityMotion:"drift",cityCameraStyle:"flight",cityLayout:"horizontal",cityFont:"shared",citySize:100,platformFocus:.55,platformBloom:1,subtitleLayout:'auto',subtitleSize:100,subtitleBackdrop:'glass',subtitlePreview:false,subtitleSimultaneous:false,platformTranslation:'auto'};
 const musicLightScenes=['rain_platform','fogged_car','city_lights','neon_alley'];
 const nativeFonts={fogFont:['finger','serif','sans','brush','mono','runningInk','wenkai'],cityFont:['sans','serif','brush','mono'],platformFont:[]};
 const projection=!!window.StageView;
 let stored={};if(!projection)try{stored=JSON.parse(localStorage.getItem('ripple-narrative-v1')||'{}');}catch{}
 const settings=Object.fromEntries(ids.map(id=>{const p={...defaults,...stored[id]};delete p.presentation;delete p.presentationSize;for(const k of ['weather','fog','headlight','sensitivity','brightness','pace'])p[k]=clamp(Number(p[k]),0,2);for(const k of ['citySize','fogSize','platformSize'])p[k]=clamp(Number(p[k])||100,60,155);p.fogSpot=clamp(Number(p.fogSpot)||4.3,2.5,8);p.fogMemory=clamp(Number(p.fogMemory),0,6);p.platformFocus=clamp(Number(p.platformFocus),0,1);p.platformBloom=clamp(Number(p.platformBloom),0,1.8);p.subtitleSize=clamp(Number(p.subtitleSize)||100,75,150);p.cityTilt=clamp(Number(p.cityTilt)||defaults.cityTilt,15,88);p.cityYaw=clamp(Number(p.cityYaw)||0,-180,180);for(const [key,allowed]of Object.entries({day:['dawn','sunset','night'],location:['city','street','coast','village','aquarium','ambient','custom'],fogWriting:['write','appear','breathe'],fogComposition:['varied','uniform','vertical','mixed'],subtitleMotion:['rise','veil','phrase','words','still'],fogGlass:['rain','dew','snow'],platformLight:['blue','late'],platformView:['board','track','arc'],platformReveal:['timed','entry'],platformLayout:['scene','center','stagger','sign'],platformTranslation:['auto','on','off'],subtitleBackdrop:['glass','clear'],cityPosition:['roam','north','center','south'],cityInk:['ivory','pearl','moon','amber'],cityPalette:['violet','teal','umber'],cityReveal:['stroke','word','line'],cityCameraStyle:['flight','orbit','manual'],cityLayout:['horizontal','vertical','stagger'],cityMotion:['drift','fade','steady']}))if(!allowed.includes(p[key]))p[key]=defaults[key];if(id==='city_lights'){if(!stored[id]?._initialized)p.day='night';
  // Adopt the requested night look once for existing night profiles.
  // Daylight, camera, brightness and all future colour choices stay local.
  if(!p.cityEveningVersion){
    p.cityPalette=defaults.cityPalette;
    p.cityInk=defaults.cityInk;
    p.cityEveningVersion=1;
  }
  // Migrate only the untouched flight preset. Keep saved manual views and adjustments.
  if(!p.cityFlightVersion&&p.cityTilt===71&&p.cityYaw===12&&p.cityCameraStyle==='flight'&&p.autoCamera!==false){
    p.cityTilt=defaults.cityTilt;p.cityYaw=defaults.cityYaw;
  }
  p.cityFlightVersion=1;if(stored[id]?.autoCamera===false&&!stored[id]?.cityCameraStyle)p.cityCameraStyle='manual';}for(const [key,native]of Object.entries(nativeFonts)){if(key!=='fogFont'&&!p.fontPreferencesVersion&&p[key]===native[0])p[key]='shared';if(p[key]!=='shared'&&!native.includes(p[key])&&!/^font:[A-Za-z]+$/.test(p[key]))p[key]='shared';}
  // Earlier builds persisted the global 'shared' default even when the
  // listener had only adjusted the weather. Keep explicit typefaces intact.
  if(id==='fogged_car'&&!(p.fontPreferencesVersion>=2)&&p.fogFont==='shared'&&p.fogWriting!=='appear')p.fogFont='finger';
  p.fontPreferencesVersion=2;p._initialized=true;if(!LyricPresentation.hasSceneSubtitleLayout(p.subtitleLayout))p.subtitleLayout=defaults.subtitleLayout;return[id,p];}));
 for(const id of ids){
  // The former automatic high camera was also serialized for untouched
  // scenes. Upgrade that preset once, retaining low and fixed viewpoints.
  const p=settings[id];
  if(ledScenes.includes(id)&&!p.arcCameraVersion){
   if(p.platformView==='board'&&p.autoCamera)p.platformView='arc';
   p.arcCameraVersion=1;
  }
  settings[id].subtitlePreview=stored[id]?.subtitlePreview===true;
  settings[id].subtitleSimultaneous=stored[id]?.subtitleSimultaneous===true;
  const light=stored[id]?.musicLight;
  settings[id].musicLight=Number.isFinite(light)?clamp(light):defaults.musicLight;
 }
 const poses=Object.fromEntries(ids.map(id=>[id,{yaw:settings[id].cityYaw,tilt:settings[id].cityTilt,zoom:1,x:0,y:0}]));let active='',last=null,clock=0,G=null,loading=false,generation=0,error='',host=null,controls=null,lyricControls=null,drag=null,lastManual=-1e9,strokes=[];
 const stats={frames:0,renderer:'loading',textureUpdates:0},make=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
 let saveTimer=0,controlsState='',writingPreview=null,backgroundOnly=false,lookX=0,lookY=0;
 function persist(){if(!projection)localStorage.setItem('ripple-narrative-v1',JSON.stringify(settings));}
 function saveSceneSettings(){
  clearTimeout(saveTimer);saveTimer=0;persist();
 }
 window.addEventListener('pagehide',()=>{if(saveTimer)saveSceneSettings();});
 if(ids.some(id=>stored[id]&&(Object.hasOwn(stored[id],'presentation')||Object.hasOwn(stored[id],'presentationSize')))){
  try{persist();}catch{}
 }
 function fogBackgroundControls(container){
  const row=document.createElement('div');
  row.className='narrative-background-picker';
  const file=document.createElement('input');
  file.type='file';file.accept='image/jpeg,image/png,image/webp';file.hidden=true;
  const pick=document.createElement('button');
  pick.type='button';pick.className='secondary-button';
  pick.textContent=NarrativeFogGlass.hasBackground()?'更换窗外图片…':'选择窗外图片…';
  const clear=document.createElement('button');
  clear.type='button';clear.className='secondary-button';clear.textContent='移除自定义图片';
  clear.hidden=!NarrativeFogGlass.hasBackground();
  const note=document.createElement('small');
  note.textContent='JPG、PNG 或 WebP。图片保存在本机，随雾和水珠一起渲染。';
  note.setAttribute('role','status');
  async function save(image){
   pick.disabled=clear.disabled=true;
   try{
    await NarrativeFogGlass.setBackground(image);
    settings.fogged_car.location=image?'custom':'city';persist();
    if(active==='fogged_car')syncControls(true);
    toast(image?'窗外图片已更换':'已恢复都市高楼');
   }catch(error){note.textContent=error.message;}
   finally{pick.disabled=clear.disabled=false;file.value='';}
  }
  pick.onclick=()=>file.click();
  file.onchange=()=>{if(file.files[0])save(file.files[0]);};
  clear.onclick=()=>save(null);
  row.append(file,pick,clear,note);
  container.append(row);
 }
 // The two train/street scenes have identical context attributes. Transfer
 // only a settled renderer and the five common surface sets, never a second
 // scene graph. Expire the transfer if the requested stage is superseded.
 let handoff=null;
 function dropSurface(){
  if(!handoff)return;
  const slot=handoff;handoff=null;clearTimeout(slot.timeout);
  for(const t of slot.surfaceMaps.values())t.dispose();
  slot.renderer.dispose();slot.renderer.forceContextLoss();
 }
 function dispose(next){
  dropSurface();
  if(!G)return;
  const old=G;G=null;old.disposed=true;
  const transfer=ledScenes.includes(next)&&old.built!==next&&old.nightwalk&&!old.nightwalk.preparing
    &&old.surfaceMaps?.size===15&&!old.renderer.getContext().isContextLost();
  const geometry=new Set(),materials=new Set(),textures=new Set(old.textures);
  old.world.traverse(o=>{
   // Three stores instance matrices and tint attributes on the mesh, outside
   // its shared geometry. This covers street furniture, roofs, ballast and fog.
   if(o.isInstancedMesh)o.dispose();
   if(o.geometry)geometry.add(o.geometry);
   for(const m of Array.isArray(o.material)?o.material:[o.material])if(m){
    materials.add(m);
    for(const v of Object.values(m))if(v?.isTexture)textures.add(v);
   }
  });
  for(const g of geometry)g.dispose();
  for(const m of materials)m.dispose();
  if(transfer)for(const t of old.surfaceMaps.values())textures.delete(t);
  for(const t of textures)t.dispose();
  for(const release of old.extraDisposers)release();
  old.sun?.shadow?.map?.dispose();
  if(transfer){
   const {renderer,canvas,surfaceMaps,T}=old;
   renderer.renderLists.dispose();
   handoff={next,renderer,canvas,surfaceMaps,T,timeout:setTimeout(dropSurface,550)};
   return;
  }
  old.renderer.dispose();old.renderer.forceContextLoss();
 }
 const stills=new Map();
 let opening=null,moduleReady;
 function prime(id){
  if(!ids.includes(id)||document.hidden)return null;
  // Resolve the existing shared Three module on intent. No extra camera,
  // GPU context, lyric surface or private photo is created by browsing.
  moduleReady??=import('./vendor/three.module.js').catch(()=>{moduleReady=null;});
  if(!stills.has(id)){
   const photo=new Image();
   photo.decoding='async';
   photo.onload=()=>{if(id===active&&backgroundOnly)requestVisualPreview();};
   photo.src=window.SceneRegistry.byId.get(id).preview;
   stills.set(id,photo);
  }
  return stills.get(id);
 }
 function poster(c,photo,w,h,alpha){
  const z=Math.max(w/photo.naturalWidth,h/photo.naturalHeight);
  const width=photo.naturalWidth*z,height=photo.naturalHeight*z;
  c.save();c.globalCompositeOperation='source-over';c.globalAlpha=alpha;
  c.drawImage(photo,(w-width)/2,(h-height)/2,width,height);c.restore();
 }
 async function prepare(){if(G||loading||error)return;loading=true;const ticket=generation;
 // Start the pen atlas concurrently with the first Three import. A paused
 // player still needs an invalidation when either asynchronous source lands.
 if(active==='fogged_car'||active==='city_lights')NarrativeHandwriting.load().then(()=>{
  if(ticket===generation&&active)requestVisualPreview();
 });
 try{const T=await import('./vendor/three.module.js');if(ticket!==generation)return;const canvas=make(2,2),renderer=new T.WebGLRenderer({canvas,alpha:active==='fogged_car',premultipliedAlpha:active!=='fogged_car',antialias:true,logarithmicDepthBuffer:active==='city_lights',powerPreference:'high-performance'});renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;const world=new T.Scene(),camera=new T.PerspectiveCamera(43,1,.5,8000);G={T,canvas,renderer,world,camera,textures:[],extraDisposers:[],built:'',key:'',pose:{...poses[active]}};canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();if(G?.canvas!==canvas)return;error='图形上下文已丢失，正在恢复';dispose();setTimeout(()=>{if(ticket===generation){error='';requestVisualPreview();}},800);});}
 catch(e){if(ticket===generation)error=e.message;}
 finally{
  loading=false;
  // An intervening scene switch may have invalidated this import. Wake
  // whichever scene is still on screen, without reviving a disposed GPU.
  if(active)requestVisualPreview();
 }
 }
 function build(id){
  G.built=id;
  const {T,world}=G,city=id==='city_lights',rig=SceneMaterials.rig(id);
  G.rig=rig;
  world.background=new T.Color('#101b28');
  world.fog=new T.FogExp2('#162635',city?.00019:.0007);
  G.ambient=new T.HemisphereLight(rig.key,'#273037',.65);
  G.sun=new T.DirectionalLight(rig.key,2);
  G.sun.position.set(city?-1300:-12,city?2300:18,city?1100:10);
  G.sun.castShadow=id!=='fogged_car';
  G.sun.shadow.mapSize.set(2048,2048);
  const radius=city?1600:id==='neon_alley'?22:32;
  Object.assign(G.sun.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius,near:.5,far:city?6000:95});
  G.sun.shadow.bias=-.00019;
  G.sun.shadow.normalBias=city?.16:.032;
  G.sun.shadow.camera.updateProjectionMatrix();
  world.add(G.ambient,G.sun);
  if(id==='fogged_car')NarrativeFogGlass.build(G,settings[id]);
  else if(city){NarrativeMetropolis.build(G);NarrativeHandwriting.load();}
  else NarrativeNightwalk.build(G,id);
 }
 function lightMask(s,p){
  const aspect=Math.round(G.camera.aspect*1000)/1000;
  const {canvas,texture}=G.lightMask;
  const c=canvas.getContext('2d',{willReadFrequently:true});
  // Ambient windows retain building light and rhythm. The immersive
  // caption is separate, so retire the stage projection only on entry.
  if(s.ambient){
    if(G.key==='ambient')return;
    G.key='ambient';G.cityLightChanged=-Infinity;G.cityLyricText='';
    c.fillStyle='#000';c.fillRect(0,0,canvas.width,canvas.height);
    texture.needsUpdate=true;
    NarrativeMetropolis.setMask(G,canvas);
    return;
  }
  const text=s.line?.text||s.trackTitle||'';
  const width=canvas.width,height=Math.round(width/aspect);
  const layoutKey=JSON.stringify([s.key,aspect,p.inkArea.frame,text,p.cityPosition,p.cityLayout,p.cityFont,p.cityFontFamily,p.fontVersion,p.citySize,p.cityReveal,p.cityReveal==='stroke'?NarrativeHandwriting.revision():0]);
  if(G.cityLayout?.key!==layoutKey)G.cityLayout={key:layoutKey,fit:NarrativeCityDirection.layout(c,text,width,height,p)};
  const {fit}=G.cityLayout;
  const start=s.line?.t||0;
  if(!G.cityLayout.pageStarts){
   const ranges=s.line&&p.cityReveal!=='line'?ListeningEngine.sweepPlan(s.line,{t:start+s.duration}).ranges:[];
   G.cityLayout.pageStarts=NarrativeLEDLayout.pageStarts(fit,text,ranges,start,s.duration);
  }
  const page=Math.max(0,G.cityLayout.pageStarts.findLastIndex(at=>s.time-start>=at));
  const key=layoutKey+':'+page;
  const delta=s.time-G.cityMediaTime;
  const continuous=G.cityTrack===s.track&&G.cityRevision===s.revision&&delta>=0&&delta<.25&&!s.seeking&&!s.reduced;
  const nextCue=G.cityCue!==s.index;
  G.cityCue=s.index;
  G.cityTrack=s.track;
  G.cityRevision=s.revision;
  // A pause holds media time. Keep the in-flight blend until the cue changes.
  if(!continuous)G.cityLightChanged=-Infinity;
  if(G.key===key)return;
  NarrativeMetropolis.keepPreviousMask(G);
  G.key=key;
  G.cityLightChanged=continuous&&!s.paused&&s.duration>=.10
    ?(nextCue?Math.max(s.time-delta,s.line?.t??s.time):s.time):-Infinity;
  stats.textureUpdates++;
  if(canvas.height!==height)canvas.height=height;
  c.fillStyle='#000';c.fillRect(0,0,width,height);
  c.font=fit.font;c.textAlign='center';c.textBaseline='middle';
  G.cityLane=NarrativeCityDirection.paint(c,fit,fit.pages[page]||[],s,p,width,height,page);
  NarrativeMetropolis.penumbra(G,canvas);
  texture.needsUpdate=true;G.cityLyricText=text;
  NarrativeMetropolis.setMask(G,canvas);
 }
 function draw(c,w,h,p,t,s,id,dt){
 if(!G&&handoff){
  if(handoff.next!==id||handoff.renderer.getContext().isContextLost())dropSurface();
  else{
   const {T,canvas,renderer,surfaceMaps,timeout}=handoff;handoff=null;clearTimeout(timeout);
   G={T,canvas,renderer,surfaceMaps,world:new T.Scene(),camera:new T.PerspectiveCamera(43,1,.5,8000),
     textures:[],extraDisposers:[],built:'',key:'',pose:{...poses[id]}};
  }
 }
 if(G&&!G.built)build(id);
 if(!G||G.nightwalk?.preparing||G.fogPreparing||G.geographyStatus==='loading'){
  if(!G)prepare();
  const photo=backgroundOnly&&!error&&prime(id);
  if(photo?.naturalWidth){
    opening={photo,start:null};poster(c,photo,w,h,1);
    stats.renderer='poster';return;
  }
  const grad=c.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#1c2b35');grad.addColorStop(1,'#0e1821');
  c.fillStyle=grad;c.fillRect(0,0,w,h);c.fillStyle='#b9c8cc';c.textAlign='center';c.font='14px sans-serif';
  c.fillText(error||'正在准备空间与光线…',w*.5,h*.5);stats.renderer=error?'error':'loading';return;
 }
 // Carry travel distance, never a brightness envelope. A rest or pause
 // holds the current position. Disable/reset only on explicit opt-out.
 if(id!=='city_lights'){
   const flow=G.weatherFlow??={road:0,wind:0,mist:0,shear:0};
   if(s.reduced||!state.musicGlow||!p.musicLight)flow.road=flow.wind=flow.mist=flow.shear=0;
   else if(!s.paused&&!s.seeking){
     flow.road+=dt*(s.body*1.35+s.musicLight*.36);
     flow.wind+=dt*(s.treble*1.74+s.body*.49);
     flow.mist+=dt*(s.musicLight*1.37+s.treble*.46);
     flow.shear+=((s.treble*1.65-s.body*.84)-flow.shear)*(1-Math.exp(-dt/.91));
   }
   s.flow=flow;
 }
 G.sceneCrest=s.crest;G.sceneGroove=s.groove;
 const pose=G.pose,base=poses[id];
 let target=base;
 if(id==='city_lights'){
  base.yaw=p.cityYaw;base.tilt=p.cityTilt;
  const automatic=p.cityCameraStyle!=='manual'&&!drag&&performance.now()-lastManual>2000;
  let mix=G.cityAuto??Number(automatic);
  if(s.reduced)mix=0;
  else if(!s.paused||!automatic)mix+=(Number(automatic)-mix)*(1-Math.exp(-dt*1.65));
  G.cityAuto=mix<.002?0:mix;
  target=NarrativeCityDirection.tour(p,base,t,G.cityAuto*p.cameraGain,s.lift);
 }
 const ease=s.reduced?1:1-Math.exp(-dt*7);
 for(const k of Object.keys(target)){
  const remaining=target[k]-pose[k];
  pose[k]=Math.abs(remaining)<.001?target[k]:pose[k]+remaining*ease;
 }
 const cap=id==='fogged_car'?1080:ledScenes.includes(id)?1760:1440;
 const scale=[.68,.85,1][state.qualityLevel]||.85;
 const rw=Math.max(2,Math.round(Math.min(w,cap)*scale)),rh=Math.max(2,Math.round(h*rw/w));
 if(G.canvas.width!==rw||G.canvas.height!==rh)G.renderer.setSize(rw,rh,false);
 if(G.camera.aspect!==w/h){G.camera.aspect=w/h;G.camera.updateProjectionMatrix();}
 stats.pixelWidth=rw;stats.pixelHeight=rh;
 G.effectsQuality=sceneEffectsLevel();
 G.renderer.toneMappingExposure=p.exposure*(id==='city_lights'?1.40:1);
  p.inkArea=measureInkArea(w,h);
  if(id==='fogged_car'){G.fogUniforms.aspect.value=w/h;NarrativeFogGlass.update(G,p,t,s,strokes,dt,p.inkArea);}
 else if(id==='city_lights'){
  NarrativeMetropolis.update(G,p,dt,s);
  NarrativeCityDirection.camera(G,pose);
  G.lyricProjection.multiplyMatrices(G.camera.projectionMatrix,G.camera.matrixWorldInverse);
  G.lampField.lastLampCamera.value.copy(G.lyricProjection);
  if(G.reframePending&&!drag&&Object.keys(target).every(k=>Math.abs(target[k]-pose[k])<.12)){
   G.reframePending=false;
   if(G.cityLights&&G.lightMask.canvas)NarrativeMetropolis.setMask(G,G.lightMask.canvas);
  }
  lightMask(s,p);
  const age=Math.max(0,s.time-(s.line?.t||0));
  const fading=Number.isFinite(G.cityLightChanged)&&s.duration>=.10;
  const fade=fading?clamp((s.time-G.cityLightChanged)/Math.max(.025,Math.min(.36,s.duration*.42*p.pace))):1;
  G.cityMediaTime=s.time;
  G.cityLightUniforms.reveal.value=smooth(fade);
  G.lampField.lampFade.value=smooth(fade);
  G.lampField.lampWords.value=Number(p.cityReveal!=="line"&&!!s.line&&!s.reduced&&s.duration>=.10);
  G.lampField.lampProgress.value=clamp(age/s.duration)*238/255;G.lampField.strokeMode.value=Number(p.cityReveal==="stroke");
  G.lampField.lampDrift.value=NarrativeCityDirection.motion(p,s,fade);
  const quiet=s.reduced||s.betweenLyrics||!s.line||s.duration<.4||p.cityMotion==='steady';
  G.lampField.phrase.value.set(s.duration,s.lift,quiet?0:1,rh/800);
  if(G.cityGuides)G.cityGuides.visible=!quiet&&p.cityReveal!=='line';
 }else NarrativeNightwalk.update(G,p,t,s,dt);
 const timer=window.SceneGpuTiming,query=timer?.begin(G.renderer.getContext(),'叙事舞台三维与后期');
 try{if(ledScenes.includes(id))NarrativeNightwalk.render(G);else G.renderer.render(G.world,G.camera);}
 finally{timer?.end(query);}
 // Commit the complete offscreen frame in one operation. The ambient
 // glass has real transparency, so source-over would accumulate old ink.
 if(!G||G.renderer.getContext().isContextLost())return;
 c.globalCompositeOperation='copy';
 c.drawImage(G.canvas,0,0,w,h);stats.renderer='three';
 if(strokes.length&&t-strokes[0].t>=NarrativePen.traceLife){
  strokes=strokes.filter(v=>t-v.t<NarrativePen.traceLife);
  if(!strokes.length)host.querySelector('[data-narrative-clear]').hidden=true;
 }
 }

 let subtitles,subtitleCue,subtitleWords=[],subtitlePlan,subtitleHandoff;
 function clearSubtitleHandoff(){
  if(!subtitleHandoff)return;
  LyricPresentation.paintHandoff(subtitles,subtitleHandoff.ghost,null);
  subtitleHandoff.ghost.remove();
  subtitleHandoff=null;
 }
 function renderSubtitles(id,p,s){
  const layout=p.subtitleLayout==='auto'?(id==='fogged_car'?'translation':'off'):p.subtitleLayout;
  const line=s.betweenLyrics?null:s.line;
  const text={current:line?.text,translation:p.translation?line?.trans:'',romanization:line?.romanization,next:s.next?.text};
  const rows=LyricPresentation.subtitleRows(layout,text,p.subtitlePreview);
  if(line&&p.subtitleSimultaneous&&s.simultaneous){
   text.simultaneous=s.simultaneous;
   rows.push('simultaneous');
  }
  if(!rows.length){
   clearSubtitleHandoff();
   if(subtitles)subtitles.hidden=true;
   subtitleCue=null;
   return;
  }
  if(!subtitles){
   subtitles=document.createElement('div');
   subtitles.className='narrative-subtitles';
   subtitles.setAttribute('aria-label','舞台字幕');
   document.body.append(subtitles);
   inkObserver?.observe(subtitles);
  }
  const pacing=ListeningEngine.cuePacing(s.line,s.next);
  const motion=s.reduced||pacing.instant?'still':p.subtitleMotion;
  if(subtitles.dataset.motion!==motion)subtitles.dataset.motion=motion;
  const key=JSON.stringify([id,layout,s.key,motion,rows.map(role=>[role,text[role]])]);
  const ink=ListeningEngine.isInk(motion)&&rows.includes('current')?ListeningEngine.reveal(s.line,s.time,s.next,motion):null;
  const delta=s.time-subtitleCue?.time;
  const continuous=subtitleCue&&!s.seeking&&!s.reduced&&s.revision===subtitleCue.revision&&s.track===subtitleCue.track&&delta>=0&&delta<.26;
  if(!continuous)clearSubtitleHandoff();
  if(key!==subtitleCue?.key||subtitleCue.line!==s.line){
   clearSubtitleHandoff();
   if(motion==='rise'&&continuous&&!s.paused&&s.line&&s.previous&&subtitleCue.motion==='rise'&&id===subtitleCue.id&&layout===subtitleCue.layout&&s.index===subtitleCue.index+1){
    const start=s.line.t;
    const timing=LyricPresentation.handoffTiming(start,start+s.duration,s.previous.t);
    if(s.time-start<timing.enter){
     const ghost=subtitleCue.element;
     ghost.classList.add('narrative-cue-outgoing');
     ghost.setAttribute('aria-hidden','true');
     subtitleHandoff={ghost,start,timing};
    }
   }
   const element=document.createElement('div');
   element.className='narrative-cue';
   if(LyricPresentation.customSubtitleRoles(layout))element.dataset.layout='custom';
   subtitleCue={id,layout,key,line:s.line,motion,track:s.track,revision:s.revision,index:s.index,time:s.time,element};
   subtitleWords=[];
   subtitlePlan=motion==='words'&&s.line?ListeningEngine.sweepPlan(s.line,s.next):null;
   element.append(...rows.map(role=>{
    const row=document.createElement('div');
    row.dataset.role=role;row.dir='auto';
    LyricPresentation.tagLanguage(row,text[role]);
    if(role==='current'&&subtitlePlan){
     row.dataset.reveal='words';
     subtitleWords=ListeningEngine.mountInk(row,subtitlePlan,'lyric-unit',(span,token)=>{
      span.dataset.sweepDir=ListeningEngine.textDirection(token);
     });
    }else if(role==='current'&&ink){
     subtitleWords=ListeningEngine.mountInk(row,ink,'lyric-unit');
    }else row.textContent=text[role];
    return row;
   }));
   // Keep each cue and its glass in the same layer during the handoff.
   if(subtitleHandoff)subtitles.replaceChildren(subtitleHandoff.ghost,element);
   else subtitles.replaceChildren(element);
  }
  subtitleCue.time=s.time;
  subtitles.hidden=false;
  if(subtitles.dataset.backdrop!==p.subtitleBackdrop)subtitles.dataset.backdrop=p.subtitleBackdrop;
  const scale=String(p.subtitleSize/100);
  if(subtitles.style.getPropertyValue('--subtitle-scale')!==scale)subtitles.style.setProperty('--subtitle-scale',scale);
  if(subtitleHandoff){
   const {ghost,start,timing}=subtitleHandoff;
   const frame=LyricPresentation.handoffFrame(timing,s.time-start);
   if(frame)LyricPresentation.paintHandoff(subtitles,ghost,frame);
   else clearSubtitleHandoff();
  }else if(ink){
   subtitleWords.forEach((span,index)=>ListeningEngine.paintInk(span,ink.states[index]));
  }else if(subtitlePlan){
   subtitleWords.forEach((span,index)=>ListeningEngine.paintSweep(span,ListeningEngine.sweepProgress(subtitlePlan.ranges[index],s.time)));
  }
 }
 function setParam(k,value,live=false){
  if(!active||!Object.hasOwn(defaults,k))return;
  if(k==='musicLight')value=clamp(Number(value));
  if(k==='cityTilt')value=clamp(Number(value),15,88);
  if(['citySize','fogSize','platformSize'].includes(k))value=clamp(Number(value),60,155);
  if(k==='cityYaw')value=clamp(Number(value),-180,180);
  if(['cityTilt','cityYaw'].includes(k)&&G){G.reframePending=true;lastManual=performance.now();}
  if(['weather','fog','headlight','sensitivity','brightness','pace'].includes(k))value=clamp(Number(value),0,2);
  if(!window.ListeningStudio?.editSceneCaption?.(active,k,value)){
   settings[active][k]=value;
   if(live){
    clearTimeout(saveTimer);
    saveTimer=setTimeout(saveSceneSettings,180);
   }else saveSceneSettings();
  }
  if(!live)syncControls(true);
  else if(k==='fogSize'||k==='pace')writingPreview?.update(k,value);
  requestVisualPreview();
 }

 function openSceneLyrics(){
  setFocusHidden(false);
  ListeningStudio.openMenu('场景歌词');
  requestAnimationFrame(()=>{
   const group=lyricControls.querySelector('[data-group=subtitles]');
   if(!group)return;
   group.open=true;
   group.querySelector('summary')?.focus({preventScroll:true});
   group.scrollIntoView({block:'nearest'});
  });
 }
 // Keep the composited canvas at viewport size. Place the writing, board and
 // captions in the remaining room using layout boxes, not animated transforms.
 let inkArea,inkObserver;
 function measureInkArea(w,h){
  if(projection)return {key:'screen',left:.05,right:.95,top:.11,bottom:.89,width:w,height:h};
  const body=document.body,{tuneDock,tuneFloat,stageMixer,playerShell}=body.dataset;
  const clean=body.classList.contains('focus-hide');
  const key=[w,h,clean,tuneDock,tuneFloat,stageMixer,playerShell,body.classList.contains('duet-navigation'),state.activeView,active].join('|');
  if(inkArea?.key===key)return inkArea;
  const bounds=document.getElementById('stageInkBounds');
  const stage=playerShell==='stage'&&bounds?.offsetWidth>0;
  const toolbar=host&&!host.hidden&&!clean;
  let left=stage?bounds.offsetLeft:16,right=stage?left+bounds.offsetWidth:w-16;
  if(!stage){
   const side=tuneDock||tuneFloat;
   const panel=document.getElementById('playerTuning');
   if(side&&panel?.offsetWidth){
    if(side==='left')left=Math.max(left,panel.offsetLeft+panel.offsetWidth+16);
    if(side==='right')right=Math.min(right,panel.offsetLeft-16);
   }
  }
  const dock=document.querySelector('#playerView .transport');
  let top=stage?bounds.offsetTop:clean?h*.07:72;
  if(toolbar)top=Math.max(top,host.offsetTop+host.offsetHeight+12);
  let bottom=stage?bounds.offsetTop+bounds.offsetHeight:clean?h*.93:h-(dock?.offsetHeight||86)-36;
  if(subtitles&&!subtitles.hidden&&subtitles.offsetHeight)bottom=Math.min(bottom,subtitles.offsetTop-14);
  const frame=[left,right,top,bottom].map(Math.round).join('/');
  inkArea={key,left:clamp(left/w,0,.72),right:clamp(right/w,.28,1),
   top:clamp(top/h,0,.53),bottom:clamp(bottom/h,.57,1),width:w,height:h};
  inkArea.frame=frame;
  return inkArea;
 }
 function mountControls(){
  controls=document.createElement('section');
  controls.className='setting narrative-settings';
  controls.dataset.panelSection='visual';
  controls.innerHTML='<div class="narrative-options"></div>';
  document.querySelector('.tune-setting')?.after(controls);
  lyricControls=document.createElement('section');
  lyricControls.id='sceneLyricOptions';
  lyricControls.className='studio-inline-settings';
  lyricControls.hidden=true;
  document.getElementById('studioSettings').append(lyricControls);
  for(const form of [controls,lyricControls]){
   form.addEventListener('change',event=>{if(event.target.matches('select'))window.ParticleMotes?.traceAt(event.target);},true);
  }
  host=document.createElement('div');
  host.className='narrative-toolbar';host.hidden=true;
  host.setAttribute('role','group');
  host.setAttribute('aria-label','场景操作');
  const actions=[
   ['reset','回到歌词视角','M4 9V4h5m-5 0 3 3a7 7 0 1 1-1.2 8.5'],
   ['design','场景设计','M4 6h16M4 12h16M4 18h16M9 3v6m6 0v6m-5 0v6'],
   ['exit','退出舞台','M10 5H5v14h5m3-7h8m-3-3 3 3-3 3'],
   ['subtitles','字幕','M6 16h4m3 0h5M4 5h16v14H4z'],
   ['clear','清除手写','M4 15l9-10a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-8 8H8l-4-3a2 2 0 0 1 0-2m4-4 8 6m-5 3h10']
  ];
  host.innerHTML=actions.map(([key,label,path])=>`<button type="button" data-narrative-${key}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${label}</span></button>`).join('');
  document.body.append(host);
  inkObserver=new ResizeObserver(()=>{inkArea=null;});
  for(const node of [host,document.getElementById('stageInkBounds'),document.getElementById('playerTuning'),
    document.querySelector('#playerView .transport'),subtitles])if(node)inkObserver.observe(node);
  host.children[0].onclick=()=>{
   Object.assign(poses[active],{yaw:settings[active].cityYaw,tilt:settings[active].cityTilt,zoom:1,x:0,y:0});
   lastManual=performance.now();
   if(G?.built==='city_lights')G.reframePending=true;
  };
  host.children[1].onclick=()=>{
   setFocusHidden(false);
   if(active==='city_lights'){
    const camera=controls.querySelector('[data-group=camera]');
    if(camera)camera.open=true;
   }
   UiLayout.openDestination('visual:.narrative-settings');
  };
  host.children[2].onclick=()=>ListeningDesign.back();
  host.children[3].onclick=openSceneLyrics;
  const erase=host.querySelector('[data-narrative-clear]');
  erase.title='只清除你在窗上写的痕迹，保留歌词';
  erase.onclick=()=>{
   strokes.length=0;
   if(erase.matches(':focus-visible'))(backgroundOnly?document.getElementById('spaceMenu'):host.querySelector('[data-narrative-design]'))?.focus({preventScroll:true});
   erase.hidden=true;requestVisualPreview();
  };
  bind();
 }
 function syncControls(force=false){
  if(projection)return;
  if(!controls)mountControls();
  const player=state.activeView==='player',stage=document.body.dataset.singleMode==='stage';
  const stamp=active+'|'+player+'|'+stage+'|'+backgroundOnly+'|'+document.body.dataset.singleMode+'|'+(stage?state.trackSelectionGeneration:'');
  if(!force&&stamp===controlsState)return;
  controlsState=stamp;
  controls.hidden=!active;host.hidden=!active||!player||backgroundOnly&&(
    document.body.dataset.singleMode!=='immersive'||!['fogged_car','city_lights'].includes(active));
  if(!active)return;
  host.children[0].hidden=active!=='city_lights';
  host.children[1].hidden=backgroundOnly;
  host.children[2].hidden=!stage||backgroundOnly;
  host.children[3].hidden=backgroundOnly;
  host.querySelector('[data-narrative-clear]').hidden=active!=='fogged_car'||!strokes.length;
  const p={...settings[active],...window.ListeningStudio?.sceneCaptionPrefs?.(active)},key=active+'|'+JSON.stringify(p);
  const sceneChanged=lyricControls.dataset.scene!==active;
  if(!force&&!sceneChanged&&controls.dataset.key===key)return;
  controls.dataset.key=key;
  lyricControls.dataset.scene=active;
  const info={
   fogged_car:['雾窗字迹','歌词跟着歌声写在窗上。拖动玻璃可以自己写几笔，松手后水雾会慢慢回来。'],
   city_lights:['楼灯歌词','选柔白、月灰或浅杏，逐词或逐笔点亮楼窗。'],
   rain_platform:['站台灯牌','调节当前句在站牌上的大小与点亮方式。'],
   neon_alley:['巷口灯牌','调节当前句在巷口灯牌上的大小与点亮方式。']
  }[active];
  const designNote={
   rain_platform:'乐段推向高潮时，檐灯沿站台亮起，斜雨穿过灯束。灯牌文字在「歌词与舞台」调整。',
   fogged_car:'乐声渐强，凝雾从窗底向两侧退开，露出窗外的景色。字迹选项在「歌词与舞台」。',
   neon_alley:'乐声渐强，吊灯沿电缆点亮，橱窗倒影在积水中连成片。灯牌文字在「歌词与舞台」调整。',
   city_lights:'音乐推向高潮，暖窗分区亮至塔冠，岸灯的倒影铺向河心。河岸远景与窗灯为艺术重建。拖动平移，滚轮缩放，Shift + 滚轮调俯角。数据：NYC Open Data / TUM（2017 模型）、NYC OTI（2024 航拍）。'
  }[active];
  const box=controls.querySelector('.narrative-options'),focused=document.activeElement;
  const focusedName=controls.contains(focused)||lyricControls.contains(focused)?focused.name:null;
  const opened=new Map([...box.querySelectorAll('details[data-group]'),...lyricControls.querySelectorAll('details[data-group]')].map(group=>[group.dataset.group,group.open]));
  function sceneBanner(label,note){
   const banner=document.createElement('header');banner.className='scene-lyric-banner';
   const art=document.createElement('img');art.src='assets/scene-previews/'+active+'.png';art.alt='';
   const copy=document.createElement('div');
   const badge=document.createElement('span');badge.textContent=label;
   const heading=document.createElement('h3');heading.textContent=StageCatalog.find(active).label;
   copy.append(badge,heading);
   if(note){const caption=document.createElement('p');caption.className='narrative-note';caption.textContent=note;copy.append(caption);}
   banner.append(art,copy);
   return banner;
  }
  box.replaceChildren(sceneBanner('场景画面',designNote));
  writingPreview?.dispose();
  const lyricBanner=sceneBanner('场景歌词');
  lyricControls.replaceChildren(lyricBanner);
  writingPreview=active==='fogged_car'?NarrativeFogGlass.mountWritingPreview(lyricBanner,p,sceneTypeface):null;
  const groups={};
  const lyricKeys=['pace','fogMemory','platformReveal','fogWriting','fogComposition','fogFont','fogSize','platformSize','platformLayout','platformFont','cityPosition','cityInk','cityReveal','cityMotion','cityLayout','cityFont','citySize'];
  const cameraKeys=['autoCamera','sensitivity','cityTilt','cityYaw','cityCameraStyle','platformFocus','platformView'];
  const fogWindow=active==='fogged_car';
  const glassKeys=['fogGlass','weather','fog'];
  function container(name){
   const group=name.startsWith('subtitle')||name==='translation'&&!ledScenes.includes(active)?'subtitles':
    lyricKeys.includes(name)||name==='translation'?'lyrics':cameraKeys.includes(name)?'camera':
    fogWindow&&name==='location'?'exterior':fogWindow&&glassKeys.includes(name)?'glass':'scene';
   if(groups[group])return groups[group];
   const plain=group==='lyrics';
   const detail=document.createElement(plain?'section':'details');
   detail.className='narrative-group';detail.dataset.group=group;
   const title=document.createElement(plain?'h4':'summary');
   title.textContent={scene:fogWindow?'照明':'灯光与天气',exterior:'窗外景色',glass:'玻璃与水汽',lyrics:info[0],camera:'镜头',subtitles:'底部字幕'}[group];
   const body=document.createElement('div');body.className='narrative-group-options';
   if(plain){
    const copy=document.createElement('p');copy.textContent=info[1];
    detail.append(title,copy,body);
   }else{
    detail.open=opened.get(group)??group!=='subtitles';
    if(group==='subtitles'){
     const status=document.createElement('span');
     status.className='narrative-group-status';
     status.textContent=p.subtitleLayout==='off'?'已关闭':p.subtitleLayout==='auto'?'场景默认':'自定义';
     title.append(status);
    }
    detail.append(title,body);
   }
   (plain||group==='subtitles'?lyricControls:box).append(detail);
   groups[group]=body;
   return body;
  }
  function field(name,label,input,readout){
   const row=document.createElement('div');row.className='narrative-field';
   const title=document.createElement('div');title.className='narrative-field-title';
   const text=document.createElement('label');text.htmlFor=input.id;text.textContent=label;
   title.append(text);
   if(readout)title.append(readout);
   row.append(title,input);container(name).append(row);
  }
  const fontChoices=()=>[['shared','跟随共用字体'],...Object.entries(LYRIC_FONTS).map(([id,font])=>['font:'+id,font.label])];
  function select(name,label,choices,selected=p[name],change=value=>setParam(name,typeof p[name]==='boolean'?value==='true':value)){
   const input=document.createElement('select');
   input.name=name;input.id='scene-field-'+name;
   for(const [value,text]of choices)input.add(new Option(text,String(value)));
   input.value=String(selected);
   input.onchange=()=>change(input.value);
   field(name,label,input);
  }
  function subtitleLayoutFields(){
   const rows=LyricPresentation.customSubtitleRoles(p.subtitleLayout);
   select('subtitleLayout','显示内容',[...LyricPresentation.sceneSubtitleLayouts,['custom','自定义每行']],
     rows?'custom':p.subtitleLayout,value=>setParam('subtitleLayout',
       value==='custom'?LyricPresentation.resizeSubtitleSlots(p.subtitleLayout,2):value));
   if(!rows)return;
   select('subtitleRowCount','字幕行数',[[1,'一行'],[2,'两行'],[3,'三行']],rows.length,
     count=>setParam('subtitleLayout',LyricPresentation.resizeSubtitleSlots(p.subtitleLayout,count)));
   rows.forEach((role,index)=>select('subtitleSlot'+index,'第 '+(index+1)+' 行',LyricPresentation.subtitleSlotChoices(index),role,
     value=>setParam('subtitleLayout',LyricPresentation.setSubtitleSlot(p.subtitleLayout,index,value))));
  }
  function range(name,label,max=1.5,min=0,step=.05){
   const sceneId=active;
   const input=document.createElement('input');
   Object.assign(input,{type:'range',name,id:'scene-field-'+name,min:String(min),max:String(max),step:String(step),value:String(p[name])});
   const readout=document.createElement('output');readout.setAttribute('for',input.id);
   const suffix=['cityTilt','cityYaw'].includes(name)?'°':['citySize','subtitleSize','fogSize','platformSize','fogSpot'].includes(name)?'%':name==='fogMemory'?' 秒':name==='pace'?'×':'';
   const updateReadout=()=>{
    const value=input.valueAsNumber;
    readout.value=name==='musicLight'?Math.round(value*100)+'%':value+suffix;
    input.setAttribute('aria-valuetext',readout.value);
    input.style.setProperty('--field-progress',clamp((value-min)/(max-min))*100+'%');
   };
   updateReadout();
   input.oninput=()=>{
    if(active!==sceneId)return;
    setParam(name,input.valueAsNumber,true);
    updateReadout();
   };
   input.onchange=saveSceneSettings;
   field(name,label,input,readout);
  }
  function fogLayouts(){
   const group=document.createElement('fieldset');group.className='fog-layout-picker';
   const legend=document.createElement('legend');legend.textContent='文字排布';group.append(legend);
   const grid=document.createElement('div');grid.className='fog-layout-tiles';
   for(const [value,label]of [['varied','错落轮换'],['mixed','横竖混排'],['uniform','等大横写'],['vertical','竖写']]){
    const tile=document.createElement('label');tile.className='fog-layout-tile';tile.dataset.layout=value;
    const option=document.createElement('input');
    Object.assign(option,{type:'radio',name:'fogComposition',value,checked:p.fogComposition===value});
    option.onchange=()=>setParam('fogComposition',value);
    const diagram=document.createElement('span');diagram.className='fog-layout-diagram';
    diagram.setAttribute('aria-hidden','true');diagram.innerHTML='<i></i><i></i><i></i>';
    const text=document.createElement('span');text.textContent=label;
    tile.append(option,diagram,text);grid.append(tile);
   }
   const hint=document.createElement('small');
   hint.textContent='横竖混排与竖写适用于东亚文字，英文沿用横排。';
   group.append(grid,hint);container('fogComposition').append(group);
  }
 if(active==='city_lights'){
   select('day','光照',[['dawn','日光'],['sunset','黄昏'],['night','夜间']]);
   if(p.day==='night')select('cityPalette','夜色',[['umber','棕红'],['violet','暮紫'],['teal','松石']]);
 }
 if(active==='fogged_car'){
   select('fogFont','玻璃字形',[['finger','原生指写 · 中文笔顺'],...fontChoices(),['serif','宋体 / 衬线'],['sans','雅黑 / 无衬线'],['brush','楷书 / 手写'],['mono','等宽'],['runningInk','龙藏行草'],['wenkai','霞鹜文楷']]);
   range('fogSize','字迹大小',155,60,5);
   select('fogWriting','玻璃书写',[['write','手指书写'],['breathe','哈气后书写'],['appear','缓缓清雾']]);
   select('location','窗外景色',[['city','都市高楼'],['street','东京夜街 · 实景'],['coast','海岸公路'],['village','山间小镇'],['aquarium','潮汐水族箱'],['ambient','透出当前背景'],...(NarrativeFogGlass.hasBackground()?[['custom','自定义图片']]:[])]);
   fogBackgroundControls(container('location'));
   select('fogGlass','玻璃表面',[['rain','雨窗 · 水珠滑落'],['dew','凝露 · 萤火停驻'],['snow','融雪 · 霜晶化水']]);
   range('fog','水汽浓度',2);
   range('headlight','笔尖照明强度');
   range('fogSpot','光斑半径（屏幕高度）',8,2.5,.1);
 }
 if(active==='city_lights'){
   select('cityCameraStyle','自动运镜',[['flight','穿城飞行'],['orbit','缓速环绕'],['manual','手动取景']]);
   range('sensitivity','拖动灵敏度');
   range('cityTilt','俯视角度',88,15,1);
   range('cityYaw','朝向',180,-180,1);
   select('cityInk','灯字颜色',[['ivory','米白'],['pearl','柔白'],['moon','月灰'],['amber','浅杏']]);
   select('cityReveal','灯字点亮',[['stroke','逐笔灯绘'],['word','逐词'],['line','整句']]);
   select('cityLayout','排版',[['horizontal','横排'],['vertical','竖排'],['stagger','错落楼窗']]);
   select('cityFont','楼窗字体',[...fontChoices(),['sans','无衬线'],['serif','衬线'],['brush','楷体 / 手写'],['mono','等宽']]);
   range('citySize','歌词大小',155,60,5);
   select('cityPosition','歌词位置',[['roam','街区轮换'],['north','靠上'],['center','居中'],['south','靠下']]);
   select('cityMotion','歌词移动',[['drift','漂移入场'],['fade','短移交接'],['steady','原地交接']]);
 }
 if(ledScenes.includes(active)){
   select('platformFont','灯牌字体',fontChoices());
   select('platformLayout','灯牌排布',[['scene','随场景'],['center','居中叠排'],['stagger','错落分行'],['sign','左齐信息牌']]);
   range('platformSize','灯牌字号',145,65,5);
   select('platformReveal','灯牌点亮',[['timed','逐词同步优先'],['entry','切句扫亮']]);
   select('platformLight','场景光线',[['blue','蓝调时刻'],['late','深夜']]);
   select('platformView','机位',[['arc','侧向环绕'],['board','高位取景'],['track','低位取景']]);
   range('platformFocus','景深强度',1,0,.05);
   range('platformBloom','灯光晕染',1.8,0,.05);
   select('autoCamera','镜头移动',[[true,'跟随音乐'],[false,'固定机位']]);
 }
 if(active!=='city_lights')range('weather',active==='fogged_car'?'玻璃水量':'降雨量',2);
 range('brightness','场景亮度',2);
 range('pace','入场时长倍率',2);
 if(active==='fogged_car'){
   fogLayouts();
   range('fogMemory','旧句回雾',6,0,.2);
 }
 subtitleLayoutFields();
 select('subtitleSimultaneous','同起原文',[[false,'关闭'],[true,'并唱时显示']]);
 if(p.subtitleLayout!=='off'||p.subtitleSimultaneous){
   range('subtitleSize','字幕字号',150,75,5);
   select('subtitleMotion','切句动效',[['rise','雾中浮现'],['veil','随唱浮现'],['phrase','词组浮现'],['words','随唱扫亮'],['still','立即切换']]);
   select('subtitlePreview','空行用下一句补位',[[false,'关闭'],[true,'开启']]);
   select('subtitleBackdrop','字幕底板',[['glass','深色玻璃'],['clear','透明']]);
 }
 if(ledScenes.includes(active))select('platformTranslation','灯牌译文',[['auto','字幕已显示时省略'],['on','显示'],['off','隐藏']]);
 if(p.subtitleLayout!=='off')select('translation','底部字幕译文',[[true,'显示'],[false,'隐藏']]);
 if(musicLightScenes.includes(active))range('musicLight','景物随乐变化',1,0,.05);
 if(focusedName){
   const selector=focused.type==='radio'?'[name="'+focusedName+'"]:checked':'[name="'+focusedName+'"]';
   (controls.querySelector(selector)||lyricControls.querySelector(selector))?.focus({preventScroll:true});
  }
  if(sceneChanged)ListeningStudio.refreshSceneSettings();
 }
 function bind(){
  const player=document.getElementById('playerView'),glass=document.getElementById('visualizer');
  const blocked=e=>backgroundOnly&&document.body.dataset.singleMode!=='immersive'||
   e.target.closest('button,input,select,summary,a,.transport,.room-controls,#effectPanel,.narrative-toolbar,[contenteditable],.lyric-line,.lyrics-container,#focusLyric,#playerTuning,[role=dialog]');
  function record(e,end=false){
   const rect=glass.getBoundingClientRect();
   const samples=end?null:e.getCoalescedEvents?.();
   if(samples)for(let i=Math.max(0,samples.length-12);i<samples.length;i++){
    NarrativePen.wipePoint(strokes,drag.contact,samples[i],rect,clock);
   }
   NarrativePen.wipePoint(strokes,drag.contact,e,rect,clock,end);
   if(state.focusHidden||audio.paused)requestVisualPreview();
   host.querySelector('[data-narrative-clear]').hidden=strokes.length===0;
  }
  player.addEventListener('pointerdown',e=>{
   if(drag||e.isPrimary===false||!(['city_lights','fogged_car'].includes(active)||backgroundOnly&&ledScenes.includes(active))||e.button!==0||blocked(e)||
      document.querySelector('#effectPanel:not([hidden]).open')||window.getSelection()?.toString())return;
   drag={id:e.pointerId,lastX:e.clientX,lastY:e.clientY,contact:{}};
   player.setPointerCapture(e.pointerId);lastManual=performance.now();
   if(active==='fogged_car')record(e);
  },true);
  player.addEventListener('pointermove',e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const dx=e.clientX-drag.lastX,dy=e.clientY-drag.lastY;
   drag.lastX=e.clientX;drag.lastY=e.clientY;lastManual=performance.now();
   if(active==='fogged_car')record(e);
   else if(backgroundOnly&&ledScenes.includes(active)){
    lookX=clamp(lookX+dx/Math.max(1,innerWidth)*4,-1,1);
    lookY=clamp(lookY+dy/Math.max(1,innerHeight)*4,-1,1);
    requestVisualPreview();
   }else if(active==='city_lights'){
    const v=poses[active],sensitivity=clamp(settings[active].sensitivity,.2,1.6);
    const yaw=(G?.pose.yaw??v.yaw)*Math.PI/180,scale=1.3*sensitivity*v.zoom;
    v.x=clamp(v.x-(dx*Math.cos(yaw)+dy*Math.sin(yaw))*scale,-1150,1150);
    v.y=clamp(v.y-(-dx*Math.sin(yaw)+dy*Math.cos(yaw))*scale,-1150,1150);
   }
  },true);
  const end=e=>{
   if(drag?.id!==e.pointerId)return;
   if(e.type==='pointerup'&&active==='fogged_car')record(e,true);
   drag=null;
   if(player.hasPointerCapture(e.pointerId))player.releasePointerCapture(e.pointerId);
   if(G?.built==='city_lights')G.reframePending=true;
  };
  for(const event of ['pointerup','pointercancel','lostpointercapture'])player.addEventListener(event,end,true);
  player.addEventListener('wheel',e=>{
   if(active!=='city_lights'||blocked(e))return;
   e.preventDefault();
   if(e.shiftKey)setParam('cityTilt',settings[active].cityTilt+Math.sign(e.deltaY)*2);
   else poses[active].zoom=clamp(poses[active].zoom+e.deltaY*.0007,.56,1.2);
   lastManual=performance.now();if(G)G.reframePending=true;
  },{passive:false});
 }
 function render(c,id,input){if(!ids.includes(id)){deactivate();return false;}if(active&&active!==id){
   if(!SceneTransitions.status().snapshot)SceneTransitions.prepare([c.canvas],!input.reduced&&!document.hidden);
   deactivate(id);
 }
 active=id;backgroundOnly=!!input.backgroundOnly;
 document.body.classList.toggle('narrative-active',!backgroundOnly&&state.activeView==='player');
 document.body.classList.toggle('narrative-ambient',backgroundOnly&&state.activeView==='player');
 syncControls();const dt=last===null?1/60:clamp((input.now-last)/1000,0,.05);last=input.now;if(!input.reduced&&!input.paused)clock+=dt*(window.ListeningStudio?.tuningFor?.(id)?.motion??1);
 const p={...settings[id],...window.ListeningStudio?.sceneCaptionPrefs(id),color:input.color,spatialDepth:state.spatialDepth/100};
 p.exposure=(.24+.76*p.brightness)*(.73+.27*state.intensity/78);
 const tune=window.ListeningStudio?.renderedTuning?.(id);
 p.sceneGlow=state.glow/60*(tune?.light??1);
 if(tune)p.exposure*=.55+.45*tune.light;
 p.weatherDensity=effectiveVisualDensity()/100*(tune?.particles??1);
 p.cameraGain=tune?.camera??1;
 const fontKey=id==='fogged_car'?'fogFont':id==='city_lights'?'cityFont':'platformFont';
 const family=sceneTypeface(String(p[fontKey]||'shared'),input.lyrics.line?.text);
 if(family){
   p[fontKey+'Family']=family;
   p.fontVersion=LyricPresentation.fontVersion(family);
 }
 if(ledScenes.includes(id)){
   p.subtitleFamily=LYRIC_FONTS[document.getElementById('subtitleFont')?.value]?.family||p.platformFontFamily;
   p.subtitleVersion=LyricPresentation.fontVersion(p.subtitleFamily);
 }
 if(ledScenes.includes(id)){
   const layout=p.subtitleLayout==='auto'?'off':p.subtitleLayout;
   const text={translation:p.translation?input.lyrics.line?.trans:''};
   p.boardTranslation=p.platformTranslation==='on'||p.platformTranslation==='auto'
     &&p.translation&&!LyricPresentation.subtitleRows(layout,text).includes('translation');
 }
 const track=state.tracks[state.current],musicLit=musicLightScenes.includes(id),cue=input.lyrics;
 const section=musicLit?LyricPresentation.lyricSection(cue.tail,cue.next,cue.time,input.mediaDuration):'singing';
 const betweenLyrics=section==='interlude'||section==='outro';
 const live=musicLit&&input.analysed&&!input.paused&&!input.reduced&&!audio.seeking;
 // The musical section already has a long transition. Keep it independent
 // of raw note velocities and of the per-frame transport gate during pause.
 const score=musicLit?window.ScenePulse?.material():null;
 const material=live?score:null;
 const reach=p.musicLight*Math.min(1,state.intensity/78);
 const light=material?reach:0;
 const inputCrest=input.crest??(input.pulse&&input.pulse!==window.ScenePulse?.value?input.pulse.crest:score?.crest);
 const crest=input.reduced||!state.musicGlow||!musicLit?0:clamp((Number(inputCrest)||0)*reach/.65);
 const musicLight=light?clamp((.54*material.voice+.32*material.swell+.26*material.energy)*light):0;
 // A route is a position, not a brightness control. Local intensity can
 // soften its material but cannot rewind a train or a hanging door.
 const route=input.story;
 const linked=musicLit&&!input.reduced&&state.musicGlow>0&&reach>0;
 const story={gain:linked?clamp(reach/.65)*clamp(state.musicGlow/100):0};
 for(const key of ['lead','travel','encore','wake'])story[key]=linked?clamp(Number(route?.[key])||0):0;
 // The signed controls already follow media time. Give each material its
 // own local gain and freeze the last position on a true transport pause.
 const movement=input.groove??(input.pulse&&input.pulse!==window.ScenePulse?.value?input.pulse.groove:score?.groove);
 const sway=linked&&!audio.seeking&&(input.analysed||input.paused)?Math.min(1.38,reach/.65):0;
 const groove={low:clamp((movement?.low||0)*sway,-1,1),
   mid:clamp((movement?.mid||0)*sway,-1,1),high:clamp((movement?.high||0)*sway,-1,1)};
 const lift=linked?LyricChoreography.passage({crest,story}):0;
 const lyrics={...cue,crest,lift,story,groove,body:light?clamp(material.bass*light):0,treble:light?clamp(material.air*light):0,reduced:input.reduced,paused:input.paused,seeking:audio.seeking,features:state.visualFeatures,empty:input.empty,
   mediaDuration:input.mediaDuration,trackTitle:track?.title,trackArtist:track?.artist,section,betweenLyrics,musicLight,
   pulse:live?input.pulse||window.ScenePulse?.value:null,
   directorSpace: !material||!light ? 0 : clamp((input.directorSpace||0)*state.musicGlow/100)};
 stats.lyricSection=section;
 if(backgroundOnly){
   // Keep hand wipes, camera motion and the music-driven world. Stage-only
   // strokes, board words and subtitle rows must not duplicate player lyrics.
   if(subtitles&&!subtitles.hidden){clearSubtitleHandoff();subtitleCue=null;subtitles.hidden=true;}
   Object.assign(lyrics,{ambient:true,key:'ambient-'+id,index:-1,line:null,previous:null,next:null,
     trackTitle:'',trackArtist:'',betweenLyrics:false,duration:1,lookX,lookY});
 }else renderSubtitles(id,p,lyrics);
 c.save();c.globalAlpha=1;c.globalCompositeOperation='source-over';c.filter='none';c.shadowBlur=0;
 try{draw(c,input.width,input.height,p,clock,lyrics,id,dt);}
 finally{c.restore();}
 const ready=worldReady(id);
 if(opening&&(!backgroundOnly||input.reduced||error))opening=null;
 if(opening&&ready){
  opening.start??=input.now;
  const alpha=1-smooth(clamp((input.now-opening.start)/320));
  if(alpha>.005){
   poster(c,opening.photo,input.width,input.height,alpha);
   if(input.paused)requestVisualPreview();
  }else opening=null;
 }
 SceneTransitions.resume(!input.reduced,ready||stats.renderer==='poster',[c.canvas]);
 stats.frames++;return true;}
 function frameReady(id){return !opening&&worldReady(id);}
 function worldReady(id){
  return active===id&&Boolean(error||stats.renderer==='three'&&(id!=='fogged_car'||G?.fogLocation));
 }
 function sceneTypeface(choice='shared',text){
  if(choice!=='shared'&&!choice.startsWith('font:'))return;
  const {family}=sharedLyricTypeface(choice);
  const locale=LyricPresentation.language(text);
  return locale&&choice==='shared'?LyricPresentation.fontStack(family,locale):family;
 }
 function deactivate(next){
   clearSubtitleHandoff();subtitleCue=null;
   if(subtitles&&!subtitles.hidden)subtitles.hidden=true;
   if(!active){if(handoff&&handoff.next!==next)dropSurface();return;}
   active='';last=null;generation++;dispose(next);error='';strokes=[];stats.renderer='loading';
   writingPreview?.dispose();writingPreview=null;
   if(host)host.hidden=true;
   if(controls)controls.hidden=true;
   if(lyricControls){delete lyricControls.dataset.scene;lyricControls.hidden=true;}
   document.body.classList.remove('narrative-active','narrative-ambient');
   backgroundOnly=false;lookX=lookY=0;drag=null;opening=null;
 }
 function depthState(){
   const lens=G?.nightwalk?.post.uniforms;
   if(lens)return {amount:lens.aperture.value,boardDistance:lens.focus.value,boardAperture:lens.amount.value};
   if(G?.fogUniforms)return {amount:G.fogUniforms.defocus.value,offset:G.fogUniforms.viewOffset.value.toArray()};
   if(G?.built==='city_lights')return {haze:G.world.fog.density};
   return null;
 }
 function lightState(){
   if(G?.cityLightUniforms)return {crest:G.sceneCrest,groove:G.sceneGroove,mix:G.cityLightLevel,lamps:G.cityLightUniforms.night.value,cueBlend:G.lampField.lampFade.value,
    guides:G.cityGuides?.visible?G.cityGuides.geometry.drawRange.count:0,
    travel:G.cityLightUniforms.travel.value.toArray(),street:G.cityStreetStats,traffic:G.cityLightUniforms.traffic.value,
    music:G.cityLightUniforms.music.value.toArray(),palette:G.cityPalette,window:G.lampField.cityWindow.value.getHexString(),spectrum:Array.from(G.cityLightUniforms.spectrum.value),lyric:G.cityLightUniforms.lyricTint.value.getHexString()};
   if(G?.fogUniforms)return {crest:G.sceneCrest,groove:G.sceneGroove,flow:G.weatherFlow,music:G.fogUniforms.musicLamp.value,condensation:G.traceCondensation,directorGlow:G.fogUniforms.chapterGlow.value};
   const scene=G?.nightwalk;
   if(!scene)return null;
   const buffer=scene.mirror?.getRenderTarget();
   return {crest:G.sceneCrest,groove:G.sceneGroove,flow:G.weatherFlow,mix:scene.lightMix,mist:scene.post.uniforms.mistDensity.value,district:scene.district,
     signs:scene.particles.motes.visible?scene.particles.motes.geometry.drawRange.count:0,
     preparing:scene.preparing,compileError:scene.compileError,programs:G.renderer.info.programs?.length||0,
     reflection:buffer&&{size:[buffer.width,buffer.height],updates:scene.reflectionUpdates},
     headlight:scene.trainHeadlight?.intensity,music:scene.musicLight,board:scene.boardBounce?.light.value.r,
     directorSpace:scene.directorSpace,framing:{x:G.camera.position.x,y:G.camera.position.y,z:G.camera.position.z,fov:G.camera.fov}};
 }
 function suspend(){last=null;drag=null;clearSubtitleHandoff();subtitleCue=null;}
 function wallpaperCaption(id,lyrics,reduced){
  if(active)deactivate();
  if(!settings[id])return;
  const prefs={...settings[id],...window.ListeningStudio?.sceneCaptionPrefs(id)};
  const subtitleLayout=prefs.subtitleLayout==='auto'?'current-translation':prefs.subtitleLayout;
  renderSubtitles(id,{...prefs,subtitleLayout},{...lyrics,reduced,paused:audio.paused,seeking:audio.seeking});
 }
 window.NarrativeScenes={render,prime,frameReady,suspend,deactivate,wallpaperCaption,supported:id=>ids.includes(id),settings,setParam,inspect:()=>({active,clock,lookX,lookY,...stats,depth:depthState(),scenicLight:lightState(),gpu:!!G,error:error||'',geography:G?.geographyStatus,citySource:G?.cityModelSource,cityLyric:G?.cityLyricText,cityGlyph:G?.cityGlyphStats,cityCamera:G?.cityCameraStats,cityLane:G?.cityLane,cityLayout:G?.cityLayout?.fit?.stagger?'stagger':G?.cityLayout?.fit?.vertical?'vertical':'horizontal',cityFont:G?.cityLayout?.fit?.font,cityAuto:G?.cityAuto,cityWords:G?.lampField?.lampWords.value,cityProgress:G?.lampField?.lampProgress.value,nightwalk:G?.nightwalk?.key,buildings:G?.buildingCount||0,lamps:G?.cityLampCount||0,handwriting:G?.handwriting,manualSamples:strokes.length,glass:G?.fogUniforms?.glass.value,wetUploads:G?.wetUploads,water:G?.waterState,fogExterior:G?.fogLocation?.split('|',1)[0],surfaces:G?.nightwalk?.surfaces,samples:G?.nightwalk?.target.samples||0,train:G?.nightwalk&&{x:G.nightwalk.train.position.x,visible:G.nightwalk.train.visible,windows:G.nightwalk.cabinWindows,beam:!!G.nightwalk.trainBeam?.visible},rain:G?.nightwalk&&{streaks:G?.nightwalk.rain.count,impacts:G.nightwalk.rain.impacts,lit:G.nightwalk.rain.lit,quality:G.nightwalk.rain.quality},boardTypography:G?.nightwalk?.boardTypography,boardHandoff:G?.nightwalk?.panel.uniforms.handoff.value,boardProgress:G?.nightwalk?.panel.uniforms.progress.value,boardFontSize:G?.nightwalk?.fit?.size,boardLight:G?.nightwalk?.panel.uniforms.inkTint.value.getHexString(),drawCalls:G?.nightwalk?.sceneDraws||G?.renderer.info.render.calls||0,triangles:G?.nightwalk?.sceneTriangles||G?.renderer.info.render.triangles||0,textures:G?.renderer.info.memory.textures||0,raf:0,view:{...poses[active]}})};
})();

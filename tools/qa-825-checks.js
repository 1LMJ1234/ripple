'use strict';
const zlib=require('node:zlib');
// Decode Chromium's RGB/RGBA PNG to verify rendered blur, not only CSS settings.
function pixels(base64){
  const b=Buffer.from(base64,'base64'),parts=[];let w,h,channels;
  for(let p=8;p<b.length;){const size=b.readUInt32BE(p),type=b.toString('ascii',p+4,p+8),data=b.subarray(p+8,p+8+size);if(type==='IHDR'){w=data.readUInt32BE(0);h=data.readUInt32BE(4);if(data[8]!==8||![2,6].includes(data[9]))throw Error('Unsupported screenshot format');channels=data[9]===6?4:3;}if(type==='IDAT')parts.push(data);p+=size+12;}
  const raw=zlib.inflateSync(Buffer.concat(parts)),stride=w*channels,out=Buffer.alloc(stride*h);let at=0;
  const paeth=(a,b,c)=>{const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);return x<=y&&x<=z?a:y<=z?b:c;};
  for(let y=0;y<h;y++){const filter=raw[at++];for(let x=0;x<stride;x++){const a=x>=channels?out[y*stride+x-channels]:0,c=y&&x>=channels?out[(y-1)*stride+x-channels]:0,u=y?out[(y-1)*stride+x]:0;out[y*stride+x]=(raw[at++]+(filter===0?0:filter===1?a:filter===2?u:filter===3?Math.floor((a+u)/2):paeth(a,u,c)))&255;}}
  return {w,h,channels,data:out};
}
function diff(a,b,r){let sum=0,count=0;for(let y=Math.max(0,Math.ceil(r.y));y<Math.min(a.h,Math.floor(r.y+r.height));y+=2)for(let x=Math.max(0,Math.ceil(r.x));x<Math.min(a.w,Math.floor(r.x+r.width));x+=2)for(let c=0;c<3;c++){sum+=Math.abs(a.data[(y*a.w+x)*a.channels+c]-b.data[(y*b.w+x)*b.channels+c]);count++;}return sum/Math.max(1,count);}
module.exports=async({evaluate,call,click,capture,assert,wait,report})=>{
  await wait(1500);
  await evaluate('ListeningStudio.closeMenu();audio.pause();setPlaybackIntent(false);state.autoHide=false;state.comfortMotion=false;document.body.classList.remove("reduced-motion");setFocusHidden(false);await ListeningDesign.go("collage");MusicSpace.filter("");window.__825tracks=state.tracks;window.__825current=state.current;window.__825queue=[...state.playQueue];');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><defs><pattern id="p" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#dfe8df"/><rect width="8" height="8" fill="#283e37"/><rect x="8" y="8" width="8" height="8" fill="#283e37"/></pattern></defs><rect width="240" height="240" fill="url(#p)"/></svg>';
  await evaluate(`window.__825art='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(${JSON.stringify(svg)});state.tracks=Array.from({length:60},(_,i)=>({...window.__825tracks[0],id:'focus-'+i,title:'渐进景深 '+i,coverUrl:window.__825art}));state.current=0;replacePlayQueue(state.tracks.slice(1).map(t=>t.id));MusicSpace.focusCurrent(true);MusicSpace.clearSelection();MusicSpace.setAtmosphere({mode:'off',strength:16,spread:60});document.activeElement?.blur();`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await wait(450);
  const off=pixels((await call('Page.captureScreenshot',{format:'png'})).data);
  await evaluate('MusicSpace.setAtmosphere({mode:"center"});');await wait(450);
  const on=pixels((await call('Page.captureScreenshot',{format:'png'})).data);
  const area=await evaluate('(()=>{const v=document.querySelector("#collageViewport").getBoundingClientRect(),f=MusicSpace.inspect().blurFocus;return{x:v.x+f.x,y:v.y+f.y,r:f.radius}})()');
  const sample=d=>diff(off,on,{x:area.x+d*area.r-12,y:area.y-16,width:24,height:32});
  const gradient=[0,.7,1.2,2].map(sample);report.blur825={gradient};
  assert(gradient[0]<.5&&gradient[1]>1&&gradient[2]>gradient[1]+3&&gradient[3]>gradient[2]+3,'Rendered focus is clear, with increasing outward blur at four radial samples',gradient);
  await capture('825-clear-center-gradient');
  await evaluate('window.__825samples=[];window.__825sampling=true;requestAnimationFrame(function tick(t){const s=MusicSpace.inspect();window.__825samples.push({t,...s.blurFocus,target:s.blurTarget});if(window.__825sampling)requestAnimationFrame(tick);});window.__825start=MusicSpace.inspect().blurFocus;(()=>{const v=document.querySelector("#collageViewport").getBoundingClientRect();const candidates=[...document.querySelectorAll(".queue-poster")].filter(n=>{const r=n.getBoundingClientRect();return r.x+r.width/2>v.x+70&&r.x+r.width/2<v.right-70&&r.y+r.height/2>v.y+140&&r.y+r.height/2<v.bottom-210;});candidates.sort((a,b)=>{const ar=a.getBoundingClientRect(),br=b.getBoundingClientRect();return Math.hypot(ar.x+ar.width/2-v.x-v.width*.73,ar.y+ar.height/2-v.y-v.height*.4)-Math.hypot(br.x+br.width/2-v.x-v.width*.73,br.y+br.height/2-v.y-v.height*.4);});if(!candidates.length)throw Error("No safe test cover");candidates[0].id="qa825-selected";})();');
  await evaluate('document.querySelector("#qa825-selected").click()');await wait(1100);
  const flight=await evaluate('(()=>{window.__825sampling=false;const a=window.__825samples,s=window.__825start,end=MusicSpace.inspect(),distance=Math.hypot(end.blurFocus.x-s.x,end.blurFocus.y-s.y);return{distance,intermediate:a.filter(p=>{const d=Math.hypot(p.x-s.x,p.y-s.y);return d>2&&d<distance-2}).length,maxStep:Math.max(...a.slice(1).map((p,i)=>Math.hypot(p.x-a[i].x,p.y-a[i].y))),settled:Math.hypot(end.blurFocus.x-end.blurTarget.x,end.blurFocus.y-end.blurTarget.y),raf:end.blurRaf,samples:a.length,p95:a.slice(1).map((p,i)=>p.t-a[i].t).sort((a,b)=>a-b)[Math.floor((a.length-1)*.95)]}})()');
  report.blur825.flight=flight;assert(flight.distance>30&&flight.intermediate>=5&&flight.maxStep<flight.distance*.55&&flight.settled<.2&&flight.raf===0&&flight.p95<85,'Cover selection without a pointer in the wall glides to the cover and stops when settled',flight);
  await capture('825-selected-focus');
  const selectedArea=await evaluate('(()=>{const r=document.querySelector(".queue-poster.expanded").getBoundingClientRect();return{x:r.x+r.width*.2,y:r.y+r.height*.08,width:r.width*.6,height:r.height*.14}})()');
  const selectedOn=pixels((await call('Page.captureScreenshot',{format:'png'})).data);await evaluate('MusicSpace.setAtmosphere({mode:"off"});');await wait(350);const selectedOff=pixels((await call('Page.captureScreenshot',{format:'png'})).data);
  const selectedDifference=diff(selectedOn,selectedOff,selectedArea);report.blur825.selectedDifference=selectedDifference;assert(selectedDifference<.5,'Selected album artwork remains sharp above the outward blur',selectedDifference);
  await evaluate('MusicSpace.clearSelection();MusicSpace.setAtmosphere({mode:"center"});');
  const sweep=await evaluate(`(()=>{
    const v=document.querySelector('#collageViewport').getBoundingClientRect();
    const cards=[...document.querySelectorAll('.queue-poster')].map(n=>{
      const r=n.getBoundingClientRect(),x=Math.round(r.left+r.width/2),y=Math.round(r.top+r.height*.45);
      return {x,y,hit:n.contains(document.elementFromPoint(x,y))};
    }).filter(p=>p.hit&&p.x>v.left+100&&p.x<v.right-60&&p.y>v.top+100&&p.y<v.bottom-220).sort((a,b)=>a.x-b.x);
    return [cards[0],cards.at(-1),cards[Math.floor(cards.length/2)]];
  })()`);
  assert(sweep.every(Boolean)&&sweep[0].x!==sweep[1].x,'Three live covers are available for the pointer sweep',sweep);
  const pointerFrames=[];
  for(const {x,y} of sweep){
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
    pointerFrames.push(await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>{
      const v=document.querySelector('#collageViewport').getBoundingClientRect(),layer=document.querySelector('#collageCenterBlur').style;
      const px=parseFloat(layer.getPropertyValue('--collage-focus-x')),py=parseFloat(layer.getPropertyValue('--collage-focus-y'));
      resolve({error:Math.hypot(px-( ${x}-v.left),py-( ${y}-v.top)),selected:MusicSpace.inspect().selectedInstance});
    }))`));
  }
  report.blur825.pointerFrames=pointerFrames;
  assert(pointerFrames.every(frame=>frame.error<1&&!frame.selected),'The next paint follows each native pointer move before a cover expands',pointerFrames);
  const burst=await evaluate(`(async()=>{
    const viewport=document.querySelector('#collageViewport'),box=viewport.getBoundingClientRect();
    const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const dispatch=(type,x,y=100)=>viewport.dispatchEvent(new PointerEvent(type,{
      isPrimary:true,pointerType:'mouse',clientX:box.left+x,clientY:box.top+y
    }));
    // Exercise a burst and cancellation without waiting for CDP between events.
    const rect=viewport.getBoundingClientRect;
    let reads=0;
    viewport.getBoundingClientRect=()=>{reads++;return rect.call(viewport);};
    try {
      for(const x of [30,55,80,110,145])dispatch('pointermove',x);
      const beforePaint=reads;
      await nextFrame();
      const focus=MusicSpace.inspect().blurFocus,afterPaint=reads;
      dispatch('pointermove',190);
      dispatch('pointerleave',190);
      await nextFrame();
      const afterLeave=MusicSpace.inspect().blurFocus.x,cover=${JSON.stringify(sweep[1])};
      dispatch('pointermove',cover.x-box.left,cover.y-box.top);
      viewport.dispatchEvent(new WheelEvent('wheel',{clientX:cover.x,clientY:cover.y,cancelable:true}));
      await nextFrame();
      dispatch('pointermove',cover.x-box.left+8,cover.y-box.top);
      await nextFrame();
      return {beforePaint,afterPaint,x:focus.x,y:focus.y,afterLeave,hoverAfterWheel:MusicSpace.inspect().hoverKey};
    } finally {
      delete viewport.getBoundingClientRect;
    }
  })()`);
  assert(burst.beforePaint===0&&burst.afterPaint===1&&Math.abs(burst.x-145)<1&&Math.abs(burst.y-100)<1&&Math.abs(burst.afterLeave-190)>1,'A pointer burst uses one layout read and leaving discards the unpainted sample',burst);
  assert(!burst.hoverAfterWheel,'Wheel suppresses hover using the latest pointer sample',burst);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:sweep[2].x+2,y:sweep[2].y});
  await wait(210);
  await evaluate('MusicSpace.setAtmosphere({mode:"center"});window.__825panSamples=[];window.__825panSampling=true;window.__825panLast=performance.now();requestAnimationFrame(function tick(now){window.__825panSamples.push(now-window.__825panLast);window.__825panLast=now;if(window.__825panSampling)requestAnimationFrame(tick);});');
  const p=await evaluate('(()=>{const r=document.querySelector("#collageViewport").getBoundingClientRect();return{x:r.x+r.width*.8,y:r.y+r.height*.3}})()');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});for(let i=1;i<=18;i++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',buttons:1,button:'left',x:p.x-90*i/18,y:p.y+25*i/18});
  const held=await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>{
    const v=document.querySelector('#collageViewport').getBoundingClientRect(),l=document.querySelector('#collageCenterBlur').getBoundingClientRect(),f=MusicSpace.inspect().blurFocus;
    resolve({error:Math.hypot(v.left+f.x-${p.x-90},v.top+f.y-${p.y+25}),layerError:Math.hypot(v.left-l.left,v.top-l.top)});
  }))`);
  assert(held.error<1.5&&held.layerError<1,'Dragging follows the pointer with the sampler fixed to the viewport',held);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:p.x-90,y:p.y+25});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await wait(1450);
  const pan=await evaluate('(()=>{window.__825panSampling=false;const s=MusicSpace.inspect(),v=document.querySelector("#collageViewport").getBoundingClientRect(),r=document.querySelector(".queue-poster.expanded").getBoundingClientRect(),a=window.__825panSamples.sort((a,b)=>a-b);return{focusError:Math.hypot(v.x+s.blurFocus.x-r.x-r.width/2,v.y+s.blurFocus.y-r.y-r.height/2),p95:a[Math.floor(a.length*.95)],samples:a.length,nodes:s.nodes,raf:s.blurRaf,wallRaf:s.wallRaf,layers:document.querySelectorAll("#collageCenterBlur").length}})()');
  report.blur825.drag=pan;assert(pan.focusError<1&&pan.samples>20&&pan.p95<85&&pan.nodes<=100&&pan.raf===0&&pan.wallRaf===0&&pan.layers===1,'Leaving after a drag restores selected-cover focus with bounded rendering and no idle loop',pan);
  await evaluate('MusicSpace.clearSelection();');await wait(1100);
  assert(await evaluate('(()=>{const s=MusicSpace.inspect(),v=document.querySelector("#collageViewport");return Math.hypot(s.blurFocus.x-v.clientWidth/2,s.blurFocus.y-v.clientHeight/2)<.2&&s.blurRaf===0})()'),'Clearing selection glides back to the collage center');
  // Retarget an in-flight focus without resetting its current pose.
  const retarget=await evaluate('(async()=>{const v=document.querySelector("#collageViewport").getBoundingClientRect(),cards=[...document.querySelectorAll(".queue-poster")].filter(n=>{const r=n.getBoundingClientRect();return r.x+r.width/2>v.x+40&&r.x+r.width/2<v.right-40&&r.y+r.height/2>v.y+130&&r.y+r.height/2<v.bottom-190});cards[0].click();await new Promise(r=>setTimeout(r,65));const before=MusicSpace.inspect().blurFocus;cards.at(-1).click();const after=MusicSpace.inspect().blurFocus;await new Promise(r=>setTimeout(r,1100));const s=MusicSpace.inspect();return{jump:Math.hypot(before.x-after.x,before.y-after.y),error:Math.hypot(s.blurFocus.x-s.blurTarget.x,s.blurFocus.y-s.blurTarget.y),raf:s.blurRaf}})()');
  assert(retarget.jump<1&&retarget.error<.2&&retarget.raf===0,'Rapid reselection continues from the current focal pose without snapping',retarget);
  const reduced=await evaluate('(()=>{state.comfortMotion=true;document.body.classList.add("reduced-motion");MusicSpace.clearSelection();document.querySelector(".queue-poster").click();const s=MusicSpace.inspect();state.comfortMotion=false;document.body.classList.remove("reduced-motion");return{s,ok:Math.hypot(s.blurFocus.x-s.blurTarget.x,s.blurFocus.y-s.blurTarget.y)<.2&&s.blurRaf===0}})()');
  assert(reduced.ok,'Reduced motion applies the selected clear focus immediately without a frame loop');
  await evaluate('MusicSpace.clearSelection();MusicSpace.setAtmosphere({mode:"off"});');
  assert(await evaluate('document.querySelector("#collageCenterBlur").hidden&&MusicSpace.inspect().blurRaf===0'),'Disabling blur cancels an in-flight focal transition');
  await evaluate('MusicSpace.setAtmosphere({mode:"center"});MusicSpace.setAtmosphere({mode:"invalid",strength:Infinity,spread:-1});');
  assert(await evaluate('MusicSpace.inspect().atmosphere.mode==="center"&&MusicSpace.inspect().atmosphere.strength===16&&MusicSpace.inspect().atmosphere.spread===60'),'Invalid settings cannot corrupt the focal effect');
  await evaluate('ListeningStudio.openMenu("拼贴氛围");');assert(await evaluate('document.querySelector("#studioMenu").textContent.includes("中心清晰，向四周渐模糊")&&document.querySelector("#studioMenu").textContent.includes("清晰范围")'),'Menu describes the corrected direction and clear focus range');await evaluate('ListeningStudio.closeMenu();');
  await evaluate('state.tracks.forEach((t,i)=>t.coverUrl=window.__825tracks[i%2].coverUrl);MusicSpace.focusCurrent(true);MusicSpace.clearSelection();');
  const quality=await evaluate('state.quality');
  await evaluate('setQuality("eco",false);MusicSpace.setAtmosphere({mode:"center",strength:24});');
  assert(await evaluate('getComputedStyle(document.querySelector("#collageCenterBlur")).backdropFilter==="blur(8px)"'),'Eco keeps the explicit blur with an 8 px limit');
  await evaluate(`setQuality(${JSON.stringify(quality)},false);`);
  for(const theme of ['light','dark'])for(const material of ['default','frosted','liquid']){
    await evaluate(`Appearance.set('${theme}');applyMaterial('${material}');MusicSpace.setAtmosphere({mode:'center',strength:24,spread:80});`);await wait(750);
    assert(await evaluate('(()=>{const l=document.querySelector("#collageCenterBlur"),s=getComputedStyle(l),blur=document.body.dataset.glassBudget==="tint"?8:24;return !l.hidden&&s.backdropFilter===`blur(${blur}px)`&&s.maskImage.includes("radial-gradient")&&s.pointerEvents==="none"})()'),'Outward focus works with '+theme+' '+material);await capture('825-'+theme+'-'+material,0);
  }
  const pressure=await evaluate('(async()=>{state.tracks=Array.from({length:5000},(_,i)=>({...state.tracks[0],id:"focus-pressure-"+i}));state.current=0;replacePlayQueue(state.tracks.slice(1).map(t=>t.id));MusicSpace.focusCurrent(true);MusicSpace.clearSelection();await new Promise(r=>setTimeout(r,1100));const a=[];let last=performance.now();for(let i=0;i<60;i++){await new Promise(r=>requestAnimationFrame(r));const now=performance.now();a.push(now-last);last=now;}a.sort((a,b)=>a-b);const s=MusicSpace.inspect();return{entries:s.entries,nodes:s.nodes,layers:document.querySelectorAll("#collageCenterBlur").length,p95:a[Math.floor(a.length*.95)],blurRaf:s.blurRaf,wallRaf:s.wallRaf}})()');
  report.blur825.pressure=pressure;assert(pressure.entries===5000&&pressure.nodes<=100&&pressure.layers===1&&pressure.p95<60&&pressure.blurRaf===0&&pressure.wallRaf===0,'5000-song focus effect keeps one blur surface, bounded covers and no idle animation',pressure);
  await evaluate('state.tracks=window.__825tracks;state.current=window.__825current;replacePlayQueue(window.__825queue);MusicSpace.refresh();MusicSpace.focusCurrent(true);MusicSpace.clearSelection();document.querySelector(".queue-poster").click();await ListeningDesign.go("immersive");');
  assert(await evaluate('document.querySelector("#collageCenterBlur").hidden&&MusicSpace.inspect().blurRaf===0'),'Leaving collage cancels focus animation and removes blur');
  await evaluate('await ListeningDesign.go("collage");MusicSpace.setAtmosphere({mode:"center",strength:24,spread:80});MusicSpace.focusCurrent(true);ListeningStudio.set("fontSize",120);');await wait(1100);
  assert(await evaluate('!document.querySelector("#collageCenterBlur").hidden&&MusicSpace.inspect().blurRaf===0'),'Returning to collage restores corrected focus effect');
  for(const target of ['stay','lyrics','stage','immersive']){
    await evaluate(`await ListeningDesign.go('collage');replacePlayQueue([]);MusicSpace.focusCurrent(true);document.querySelector('#collageOutcome').value='${target}';document.querySelector('#collageOutcome').dispatchEvent(new Event('change'));`);await click('.queue-poster');await click('.queue-poster.expanded [data-poster-play]');await wait(800);
    assert(await evaluate(`!ListeningDesign.inspect().journey&&(MusicSpace.inspect().view==='${target==='stay'?'collage':'single'}')${target==='stay'?'':`&&MusicSpace.inspect().mode==='${target}'`}`),'Outward blur preserves the shared-cover playback transition to '+target);await evaluate('audio.pause();setPlaybackIntent(false);');
  }
  await evaluate('await ListeningDesign.go("collage");MusicSpace.setAtmosphere({mode:"center",strength:24,spread:80});');
};

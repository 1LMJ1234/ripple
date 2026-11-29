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
  await wait(3700);
  await evaluate('ListeningStudio.closeMenu();audio.pause();setPlaybackIntent(false);state.autoHide=false;setFocusHidden(false);await ListeningDesign.go("collage");MusicSpace.filter("");window.__824tracks=state.tracks;window.__824current=state.current;window.__824queue=[...state.playQueue];');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><defs><pattern id="p" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#dfe8df"/><rect width="8" height="8" fill="#283e37"/><rect x="8" y="8" width="8" height="8" fill="#283e37"/></pattern></defs><rect width="240" height="240" fill="url(#p)"/></svg>';
  await evaluate(`window.__824art='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(${JSON.stringify(svg)});state.tracks=Array.from({length:60},(_,i)=>({...window.__824tracks[0],id:'blur-'+i,title:'中心柔焦 '+i,coverUrl:window.__824art}));state.current=0;replacePlayQueue(state.tracks.slice(1).map(t=>t.id));MusicSpace.focusCurrent(true);MusicSpace.clearSelection();MusicSpace.setAtmosphere({mode:'off',strength:16,spread:60});document.activeElement?.blur();`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4});await wait(450);
  const off=pixels((await call('Page.captureScreenshot',{format:'png'})).data);
  await evaluate('MusicSpace.setAtmosphere({mode:"center"});');await wait(450);
  const on=pixels((await call('Page.captureScreenshot',{format:'png'})).data),rect=await evaluate('(()=>{const r=document.querySelector("#collageCenterBlur").getBoundingClientRect(),v=document.querySelector("#collageViewport").getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,edge:{x:v.x+10,y:v.y+v.height*.3,width:30,height:40}}})()');
  const center=diff(off,on,{x:rect.x+rect.width*.4,y:rect.y+rect.height*.4,width:rect.width*.2,height:rect.height*.2}),edge=diff(off,on,rect.edge);
  report.blur824={centerDifference:center,edgeDifference:edge};assert(center>15&&edge<.5,'Rendered center changes while the outer cover wall remains sharp',report.blur824);await capture('824-center-blur-unselected');
  await click('.queue-poster.current');await wait(450);
  const record=await evaluate('(()=>{const r=document.querySelector(".queue-poster.expanded").getBoundingClientRect();return{x:r.x+r.width*.15,y:r.y+r.height*.08,width:r.width*.7,height:r.height*.15}})()');
  const selectedOn=pixels((await call('Page.captureScreenshot',{format:'png'})).data);await evaluate('MusicSpace.setAtmosphere({mode:"off"});');await wait(300);const selectedOff=pixels((await call('Page.captureScreenshot',{format:'png'})).data);
  report.blur824.selectedDifference=diff(selectedOn,selectedOff,record);assert(report.blur824.selectedDifference<.5,'Selected cover remains optically sharp above the blur sampling layer',report.blur824);
  await evaluate('MusicSpace.setAtmosphere({mode:"center"});MusicSpace.clearSelection();window.__824before=document.querySelector("#collageCenterBlur").getBoundingClientRect().toJSON();');
  const p=await evaluate('(()=>{const r=document.querySelector("#collageViewport").getBoundingClientRect();return{x:r.x+r.width*.8,y:r.y+r.height*.3}})()');
  await evaluate('window.__824panSamples=[];window.__824panSampling=true;window.__824panLast=performance.now();requestAnimationFrame(function tick(now){window.__824panSamples.push(now-window.__824panLast);window.__824panLast=now;if(window.__824panSampling)requestAnimationFrame(tick);});');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});for(let i=1;i<=18;i++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',buttons:1,button:'left',x:p.x-180*i/18,y:p.y+35*i/18});await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:p.x-180,y:p.y+35});await wait(1100);
  const pan=await evaluate('(()=>{const a=window.__824before,b=document.querySelector("#collageCenterBlur").getBoundingClientRect();return{distance:Math.hypot(a.x-b.x,a.y-b.y),nodes:MusicSpace.inspect().nodes,raf:MusicSpace.inspect().wallRaf,layers:document.querySelectorAll("#collageCenterBlur").length,pointer:getComputedStyle(document.querySelector("#collageCenterBlur")).pointerEvents}})()');
  const frameSample=await evaluate('(()=>{window.__824panSampling=false;const s=window.__824panSamples.sort((a,b)=>a-b);return{count:s.length,p95:s[Math.floor(s.length*.95)]};})()');report.blur824.dragFrames=frameSample;assert(frameSample.count>=20&&frameSample.p95<85,'Native drag with center blur keeps a responsive animation cadence',frameSample);
  assert(pan.distance<1&&pan.nodes<=100&&pan.raf===0&&pan.layers===1&&pan.pointer==='none','Drag pans covers under one stationary blur layer without intercepting input or leaving a frame loop',pan);
  await evaluate('MusicSpace.setAtmosphere({mode:"invalid",strength:Infinity,spread:-1});');assert(await evaluate('MusicSpace.inspect().atmosphere.mode==="center"&&MusicSpace.inspect().atmosphere.strength===16&&MusicSpace.inspect().atmosphere.spread===60'),'Invalid blur parameters preserve the last valid settings');
  await evaluate('ListeningStudio.openMenu("拼贴氛围");');
  const centerButton=await evaluate('[...document.querySelectorAll("#studioMenu .studio-option")].findIndex(n=>n.textContent.includes("中心模糊"))');await click('#studioMenu .studio-option:nth-child('+(centerButton+1)+')');
  assert(await evaluate('document.querySelector("#studioMenu").textContent.includes("模糊强度")&&document.querySelector("#studioMenu").textContent.includes("模糊范围")'),'Mode-specific atmosphere menu exposes blur strength and spread');await evaluate('ListeningStudio.closeMenu();');
  await evaluate('state.tracks.forEach((t,i)=>t.coverUrl=window.__824tracks[i%2].coverUrl);MusicSpace.focusCurrent(true);MusicSpace.clearSelection();setLyrics([{t:0,text:"在光与留白之间，慢慢听。"}],"");');await click('.queue-poster.current');
  for(const theme of ['light','dark'])for(const material of ['default','frosted','liquid']){
    await evaluate(`Appearance.set('${theme}');applyMaterial('${material}');MusicSpace.setAtmosphere({mode:'center',strength:24,spread:80});`);await wait(350);
    const style=await evaluate('(()=>{const s=getComputedStyle(document.querySelector("#collageCenterBlur"));return{filter:s.backdropFilter,mask:s.maskImage,visible:!document.querySelector("#collageCenterBlur").hidden}})()');assert(style.visible&&style.filter==='blur(24px)'&&style.mask.includes('radial-gradient'),'Blur remains independent of theme and material '+theme+' '+material,style);await capture('824-'+theme+'-'+material,0);
  }
  const pressure=await evaluate('(async()=>{state.tracks=Array.from({length:5000},(_,i)=>({...state.tracks[0],id:"blur-pressure-"+i}));state.current=0;replacePlayQueue(state.tracks.slice(1).map(t=>t.id));MusicSpace.focusCurrent(true);MusicSpace.clearSelection();await new Promise(r=>setTimeout(r,450));const samples=[];let last=performance.now();for(let i=0;i<90;i++){await new Promise(r=>requestAnimationFrame(r));const now=performance.now();samples.push(now-last);last=now;}samples.sort((a,b)=>a-b);return{entries:MusicSpace.inspect().entries,nodes:MusicSpace.inspect().nodes,layers:document.querySelectorAll("#collageCenterBlur").length,p95:samples[Math.floor(samples.length*.95)],raf:MusicSpace.inspect().wallRaf};})()');
  report.blur824.pressure=pressure;assert(pressure.entries===5000&&pressure.nodes<=100&&pressure.layers===1&&pressure.p95<60&&pressure.raf===0,'5000-entry queue keeps a bounded single blur layer and settles without a frame loop',pressure);
  await evaluate('state.tracks=window.__824tracks;state.current=window.__824current;replacePlayQueue(window.__824queue);MusicSpace.refresh();MusicSpace.focusCurrent(true);await ListeningDesign.go("immersive");ListeningStudio.openMenu();');
  assert(await evaluate('document.querySelector("#collageCenterBlur").hidden&&![...document.querySelectorAll("#studioMenu .studio-option")].some(n=>n.textContent.includes("拼贴氛围"))'),'Leaving collage hides the blur layer and irrelevant atmosphere settings');await evaluate('ListeningStudio.closeMenu();');
  await evaluate('await ListeningDesign.go("collage");MusicSpace.setAtmosphere({mode:"center",strength:24,spread:80});MusicSpace.focusCurrent(true);');
  assert(await evaluate('!document.querySelector("#collageCenterBlur").hidden&&MusicSpace.inspect().atmosphere.strength===24'),'Returning to collage restores the saved center blur');
  for(const target of ['stay','lyrics','stage','immersive']){
    await evaluate(`await ListeningDesign.go('collage');replacePlayQueue([]);MusicSpace.focusCurrent(true);document.querySelector('#collageOutcome').value='${target}';document.querySelector('#collageOutcome').dispatchEvent(new Event('change'));`);await click('.queue-poster');await click('.queue-poster.expanded [data-poster-play]');await wait(800);
    assert(await evaluate(`!ListeningDesign.inspect().journey&&(MusicSpace.inspect().view==='${target==='stay'?'collage':'single'}')${target==='stay'?'':`&&MusicSpace.inspect().mode==='${target}'`}`),'Center-blur playback preserves the shared-cover transition to '+target);await evaluate('audio.pause();setPlaybackIntent(false);');
  }
  await evaluate('await ListeningDesign.go("collage");MusicSpace.setAtmosphere({mode:"center",strength:24,spread:80});ListeningStudio.set("fontSize",120);');
};

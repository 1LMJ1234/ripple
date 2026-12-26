'use strict';
const fs=require('node:fs'),path=require('node:path'),Files=require('../src/creative-files');
module.exports=async({evaluate,call,click,capture,assert,wait,report,out})=>{
  const until=async expression=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await wait(80);}throw Error('Creative operation did not settle');};
  const art=fs.readFileSync(path.join(__dirname,'fixtures/covers/cover-a.svg'),'utf8');
  await evaluate(`ListeningStudio.closeMenu();state.comfortMotion=false;document.body.classList.remove("reduced-motion");state.autoHide=false;state.autoRotate=false;setFocusHidden(false);window.__826cover=state.tracks[state.current].coverUrl;state.tracks[state.current].coverUrl='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(${JSON.stringify(art)});await ListeningDesign.go('immersive');setScene('reeds');setAtmosphere('dust');setLyrics([{t:0,text:'把此刻的风，留给明天。'}],'');audio.loop=true;MusicSpace.seek(1);setPlaybackIntent(true);await playAudio();`);await wait(400);
  const before=await evaluate('({current:state.current,volume:state.volume,queue:[...state.playQueue],policy:ListeningStudio.inspect().prefs.scenePolicy,time:MusicSpace.clock()})');
  await evaluate('window.__826hidden=[];window.__826observer=new MutationObserver(()=>{if(document.body.classList.contains("creative-capture"))window.__826hidden.push(getComputedStyle(document.querySelector("#play")).visibility==="hidden"&&getComputedStyle(document.querySelector(".app-shell")).opacity==="0");});window.__826observer.observe(document.body,{attributes:true,attributeFilter:["class"]});');
  await require('./qa-creative-entry')({click,evaluate,wait});await until('CreativeStudio.inspect().hasBackground&&!CreativeStudio.inspect().busy');
  assert(await evaluate('window.__826observer.disconnect();window.__826hidden.length>0&&window.__826hidden.every(Boolean)'),'Capture hides both interface roots and explicitly visible descendants before the native screenshot');
  const opened=await evaluate('(()=>{const s=CreativeStudio.inspect(),c=document.querySelector("#creativePreview"),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let min=255,max=0;for(let i=0;i<d.length;i+=400){min=Math.min(min,d[i]);max=Math.max(max,d[i]);}return{...s,variance:max-min,renderFrame:state.renderFrame,wake:state.renderWakeTimer,playing:!audio.paused,time:MusicSpace.clock(),policy:ListeningStudio.inspect().prefs.scenePolicy,top:document.querySelector("#creativeStudio").getBoundingClientRect().toJSON(),width:innerWidth,height:innerHeight}})()');
  assert(opened.opened&&opened.hasBackground&&opened.hasCover&&opened.variance>15,'Real scene and data artwork capture into an origin-clean native preview',opened);
  assert(opened.renderFrame===0&&opened.wake===0&&opened.playing&&opened.time!==before.time&&opened.policy===before.policy,'Editing suspends the visual engine while audio continues and scene policy stays unchanged');
  assert(opened.top.x>=0&&opened.top.y>=0&&opened.top.right<=opened.width+1&&opened.top.bottom<=opened.height+1,'Creative dialog fits the native window');await capture('826-workshop-open');
  await click('#art-tab-text');await wait(320);await click('#creativeFillSong');await until('!CreativeStudio.inspect().busy');await click('#creativeTitle');
  await call('Input.insertText',{text:' / 一段桌面之外的风'});await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowLeft',code:'ArrowLeft'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowLeft',code:'ArrowLeft'});
  assert(await evaluate(`state.current===${before.current}&&!audio.paused&&state.volume===${before.volume}`),'Creative text editing and arrow keys never change song, playback or volume');
  const project=await evaluate('CreativeStudio.project()');
  const coverPixels=await evaluate('(async()=>{const p=CreativeStudio.project(),i=new Image();await new Promise((r,j)=>{i.onload=r;i.onerror=j;i.src=p.cover;});const c=document.createElement("canvas");c.width=c.height=600;const x=c.getContext("2d");x.drawImage(i,0,0,600,600);return{accent:[...x.getImageData(408,164,1,1).data],ink:[...x.getImageData(135,330,1,1).data]};})()');
  assert(Math.abs(coverPixels.accent[0]-173)<10&&Math.abs(coverPixels.accent[1]-114)<10&&Math.abs(coverPixels.ink[0]-64)<10&&Math.abs(coverPixels.ink[1]-89)<10,'SVG artwork keeps its full orange and green composition when rasterized',coverPixels);
  const target={value:''};const transfers=Files.createTransfers({documents:()=>out,chooseSave:async()=>({canceled:false,filePath:target.value}),chooseOpen:async()=>({canceled:false,filePaths:[target.value]})});
  target.value=path.join(out,'826-editable.rippleart');assert((await transfers.save({kind:'project',data:project})).ok,'Actual captured design writes an editable project through the shared file service');const restored=await transfers.open();assert(restored.ok,'Actual project reopens from disk');
  const output=[];
  await click('#art-tab-picture');await wait(310);
  for(const [template,format]of [['quiet','desktop'],['lyric','portrait'],['sleeve','square'],['lyric','wide']]){
    await evaluate(`(()=>{const button=document.querySelector('[data-template="${template}"]');button.click();const select=document.querySelector('#creativeStudio [data-design="format"]');select.value='${format}';select.dispatchEvent(new Event('input',{bubbles:true}));})()`);await wait(100);
    assert(await evaluate('(()=>{const c=document.querySelector("#creativePreview").getBoundingClientRect(),s=document.querySelector("#creativeStage").getBoundingClientRect();return c.x>=s.x&&c.y>=s.y&&c.right<=s.right+1&&c.bottom<=s.bottom+1})()'),'Preview composition stays inside its stage '+format);
    if(format==='portrait')await capture('826-portrait-editor');
    const data=await evaluate('(async()=>{const p=CreativeStudio.project(),load=s=>new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.src=s;}),bg=await load(p.background),cover=p.cover?await load(p.cover):null,c=document.createElement("canvas");CreativeCore.paint(c,p.design,bg,cover);return c.toDataURL("image/png");})()');
    target.value=path.join(out,`826-${template}-${format}.png`);const result=await transfers.save({kind:'png',data});assert(result.ok,'Native canvas composition exports real PNG '+template+' '+format);
    const bytes=fs.readFileSync(target.value),[w,h]=require('../src/creative-core').FORMATS[format];assert(bytes.readUInt32BE(16)===w&&bytes.readUInt32BE(20)===h,'Exported PNG dimensions match requested output '+format);output.push({template,format,width:w,height:h,bytes:bytes.length});
  }
  await evaluate(`(async()=>{await CreativeStudio.loadProject(${JSON.stringify(restored.project)});})()`);assert(await evaluate('CreativeStudio.inspect().design.title.includes("桌面之外")'),'Reopened project restores edited text and layout');
  const invalid=await evaluate('(async()=>{const before=CreativeStudio.project();let rejected=false;try{await CreativeStudio.loadProject({...before,background:"file:///private.png"});}catch{rejected=true;}return rejected&&CreativeStudio.project().design.title===before.design.title;})()');assert(invalid,'Invalid project cannot replace the current artwork');
  await click('#art-tab-layout');await wait(310);await click('#creativeGuideToggle');assert(await evaluate('!document.querySelector(".creative-guides").hidden'),'Desktop icon safe area is a preview-only overlay');await capture('826-icon-safe-area');
  for(const theme of ['light','dark'])for(const material of ['default','frosted','liquid']){
    await evaluate(`Appearance.set('${theme}');applyMaterial('${material}');`);await wait(180);
    const a=await evaluate('(()=>{const b=document.querySelector("#creativeExport"),r=b.getBoundingClientRect(),p=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{hit:p===b||b.contains(p),color:getComputedStyle(document.querySelector("#creativeStudio")).color,background:getComputedStyle(document.querySelector("#creativeStudio")).backgroundColor}})()');assert(a.hit&&a.color!==a.background,'Creative export controls remain visible and reachable '+theme+' '+material,a);await capture('826-'+theme+'-'+material,0);
  }
  await click('#creativePresent');await wait(350);
  const desk=await evaluate('({creative:CreativeStudio.inspect(),renderFrame:state.renderFrame,wake:state.renderWakeTimer,sceneAllowed:ListeningStudio.sceneAllowed(),playing:!audio.paused,clock:document.querySelector("#creativeClockTime").textContent})');
  assert(desk.creative.desk&&!desk.creative.opened&&desk.creative.clockTimer&&desk.sceneAllowed&&desk.playing&&/^\d{2}:\d{2}$/.test(desk.clock),'Quiet presentation runs the existing scene and clock while preserving music');await capture('826-quiet-presentation');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});await wait(150);
  assert(await evaluate('!CreativeStudio.inspect().desk&&!CreativeStudio.inspect().clockTimer&&!CreativeStudio.inspect().opened&&!document.body.classList.contains("creative-capture")'),'Escape leaves presentation and clears its timer without opening another mode');
  await evaluate('audio.pause();setPlaybackIntent(false);CreativeStudio.present();');await wait(250);
  const stillA=(await call('Page.captureScreenshot',{format:'png'})).data;await wait(350);const stillB=(await call('Page.captureScreenshot',{format:'png'})).data;
  assert(stillA!==stillB&&await evaluate('audio.paused&&ListeningStudio.sceneAllowed()&&CreativeStudio.inspect().desk'),'Quiet atmosphere continues to animate independently of paused music');
  await evaluate('CreativeStudio.leaveDesk();');
  assert(await evaluate(`state.current===${before.current}&&state.volume===${before.volume}&&JSON.stringify(state.playQueue)===${JSON.stringify(JSON.stringify(before.queue))}`),'Creating and presenting preserve the actual song, queue and volume');
  await evaluate('audio.pause();setPlaybackIntent(false);await ListeningDesign.go("stage");CreativeStudio.open();');await wait(200);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});await wait(100);
  assert(await evaluate('!CreativeStudio.inspect().opened&&MusicSpace.inspect().mode==="stage"'),'Escape closes only the workshop when opened over the lyric stage');
  const guard=await evaluate('ripple.creativeCapture()');assert(!guard.ok,'Scene capture outside an explicit capture operation is rejected');
  await evaluate('state.tracks[state.current].coverUrl=window.__826cover;await ListeningDesign.go("standard");ListeningStudio.set("fontSize",120);');
  report.creative826={source:opened.sourceSize,outputs:output,previewPaints:await evaluate('CreativeStudio.inspect().paintCount'),audioPreserved:true,fileService:'Real disk writes with injected path selection; Windows chooser UI is not automated'};
};

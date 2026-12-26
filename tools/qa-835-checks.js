'use strict';
async function renderDSP() {
 const result={};
 async function render(name,prefs,kind='music',speaker) {
  const c=new OfflineAudioContext(2,96000,48000),b=c.createBuffer(2,96000,48000);
  // Reuse channel views within each pass. Reacquire after rendering as
  // AudioBufferSourceNode.start() may detach the original views.
  for(let i=0,l=b.getChannelData(0),r=b.getChannelData(1);i<96000;i++) {
   const t=i/48000;
   if(kind==='impulse'||kind==='side-impulse'){l[i]=i===100?.5:0;r[i]=kind==='impulse'?l[i]:-l[i];}
   else if(kind==='dynamic'){l[i]=r[i]=(t<1?.04:.5)*Math.sin(2*Math.PI*440*t);}
   else {l[i]=.2*Math.sin(2*Math.PI*70*t)+.12*Math.sin(2*Math.PI*1800*t)+.08*Math.sin(2*Math.PI*6500*t);r[i]=kind==='mono'?l[i]:.15*Math.sin(2*Math.PI*110*t)+.1*Math.sin(2*Math.PI*600*t)+.09*Math.sin(2*Math.PI*9000*t);}
  }
  const g=SoundLabCore.create(c);g.configure(prefs);
  if(speaker===undefined){const s=c.createBufferSource();s.buffer=b;s.connect(g.input);s.start();}else g.audition(speaker);
  g.output.connect(c.destination);
  let deadline,out;
  try{
   out=await Promise.race([c.startRendering(),new Promise((_,fail)=>{
    deadline=setTimeout(()=>fail(Error('Offline render stalled in '+name+' ('+c.state+')')),25000);
   })]);
  }finally{clearTimeout(deadline);}
  const l=out.getChannelData(0),r=out.getChannelData(1),ref=b.getChannelData(0);
  let error=0,difference=0,tail=0,midError=0;
  for(let i=0;i<6000;i++)midError=Math.max(midError,Math.abs((l[i]+r[i])/2-ref[i]));
  for(let i=8000;i<96000;i++){error=Math.max(error,Math.abs(l[i]-ref[i]));difference=Math.max(difference,Math.abs(l[i]-r[i]));}
  for(let i=400;i<6000;i++)tail+=l[i]*l[i]+r[i]*r[i];
  const windowRms=(start,end)=>{let sum=0;for(let i=start;i<end;i++)sum+=l[i]*l[i];return Math.sqrt(sum/(end-start));};
  const spectrum={};if(['neutral','bass','clarity','warmth','impact','air'].includes(name))for(const f of [70,1800,6500,9000]){let re=0,im=0;for(let i=24000;i<96000;i++){const phase=2*Math.PI*f*i/48000;re+=l[i]*Math.cos(phase);im+=l[i]*Math.sin(phase);}spectrum[f]=Math.hypot(re,im)/72000;}
  result[name]={spectrum,midError,...SoundLabCore.metrics(l,r),error,difference,tail,quiet:windowRms(24000,40000),loud:windowRms(65000,85000),graph:g.inspect()};g.dispose();
 }
 await render('bypass',{});
 await render('neutral',{enabled:true});
 await render('surround',{enabled:true,surround:true,intensity:100,device:'headphones'});
 await render('speakers',{enabled:true,surround:true,intensity:100,device:'speakers'});
 await render('mono',{enabled:true,mono:true,surround:true,spread:100,ambience:100});
 await render('monoSpread',{enabled:true,spread:100},'mono');
 for(const key of ['ambience','clarity','bass','warmth','spread','night','impact','air'])await render(key,{enabled:true,[key]:100});
 await render('impulseDry',{enabled:true},'impulse');await render('impulseRoom',{enabled:true,ambience:100},'side-impulse');
 await render('centerRoom',{enabled:true,ambience:100,surround:true},'impulse');
 await render('centerDirect',{enabled:true,ambience:100,surround:true,envelope:0},'impulse');
 await render('dynamicDry',{enabled:true},'dynamic');await render('dynamicNight',{enabled:true,night:100},'dynamic');
 await render('extreme',{enabled:true,surround:true,intensity:100,depth:100,center:100,sub:100,ambience:100,spread:100,bass:100,clarity:100,warmth:100,night:100,left:[6,6,6,6,6,6],right:[6,6,6,6,6,6]});
 for(const [name,speaker] of [['probeLeft',0],['probeCenter',1],['probeRight',2],['probeLFE',5]])await render(name,{enabled:true,surround:true,intensity:100},'music',speaker);
 return result;
}
exports.run=async({evaluate,call,click,capture,assert,wait,report})=>{
 await evaluate('CreativeStudio.close();ListeningStudio.closeMenu();closePanel();state.autoHide=false;setFocusHidden(false);ensureAudioAnalysis();SoundLab.set({enabled:false});setPlaybackIntent(true);audio.loop=true;');await evaluate('(async()=>{await playAudio();})()');
 const r=await evaluate('('+renderDSP.toString()+')()');report.sound835={rendered:r,layouts:[]};
 assert(r.bypass.error<1e-6,'Disabled lab is sample-accurate bypass',r.bypass);
 assert(r.surround.left>.001&&r.surround.right>.001&&r.surround.graph.panners===2&&r.speakers.graph.panners===0&&r.speakers.error>.005&&r.surround.error>.01,'Rear HRTF is active only in the headphone path, speakers use the direct matrix',r.surround);
 for(const key of ['ambience','clarity','bass','warmth','spread','night','impact','air'])assert(Math.abs(r[key].left-r.neutral.left)+Math.abs(r[key].right-r.neutral.right)>.0001&&Number.isFinite(r[key].peak),'Actual sample processing changes '+key,r[key]);
 assert(r.bass.spectrum[70]/r.bass.spectrum[1800]>r.neutral.spectrum[70]/r.neutral.spectrum[1800]*1.2,'Bass effect changes measured low/mid spectral balance');
 assert(r.clarity.spectrum[1800]/r.clarity.spectrum[70]>r.neutral.spectrum[1800]/r.neutral.spectrum[70]*1.1,'Clarity changes measured mid/low spectral balance');
 assert(r.warmth.spectrum[70]/r.warmth.spectrum[6500]>r.neutral.spectrum[70]/r.neutral.spectrum[6500]*1.1,'Warmth changes measured low/high spectral balance');
 assert(r.impact.spectrum[70]/r.impact.spectrum[1800]>r.neutral.spectrum[70]/r.neutral.spectrum[1800]*1.5,'The new kick control selectively boosts 70 Hz');
 assert(r.air.spectrum[6500]/r.air.spectrum[1800]>r.neutral.spectrum[6500]/r.neutral.spectrum[1800]*1.03,'Air brightens upper harmonics relative to midrange');
 assert(r.mono.difference<1e-6&&r.monoSpread.difference<1e-6,'Mono fold-down is equal and mid/side widening preserves a mono centre');
 assert(r.impulseDry.midError<1e-6&&r.centerRoom.midError<1e-6&&r.centerRoom.tail>1e-5&&r.centerRoom.tail<.001,
   'Both ears start on the first audio block. New lateral arrivals cancel at the centre',r.centerRoom);
 assert(r.centerDirect.midError<1e-6&&r.centerDirect.tail<1e-10,'With lateral arrivals off centre impulses remain dry',r.centerDirect);
 assert(r.impulseRoom.tail>r.impulseDry.tail+1e-5,'Room reflections produce an actual finite impulse tail',{dry:r.impulseDry.tail,room:r.impulseRoom.tail});
 assert(r.dynamicNight.loud/r.dynamicNight.quiet<r.dynamicDry.loud/r.dynamicDry.quiet*.6,'Night dynamics reduce measured loud/quiet ratio',{dry:r.dynamicDry.loud/r.dynamicDry.quiet,night:r.dynamicNight.loud/r.dynamicNight.quiet});
 assert(r.extreme.peak<1&&r.extreme.peak>0&&Object.values(r).every(v=>Number.isFinite(v.peak)&&v.peak<1),'Maximum combined effects and EQ stay finite within tested sample bounds',r.extreme);
 assert(r.probeLeft.left>r.probeLeft.right&&r.probeRight.right>r.probeRight.left&&r.probeCenter.correlation>.99&&r.probeLFE.peak>.001,'Speaker audition passes through actual left/right/centre and LFE routes',{left:r.probeLeft,right:r.probeRight,center:r.probeCenter,lfe:r.probeLFE});
 assert(await evaluate('!Object.keys(ripple).some(k=>/audioAI/i.test(k))&&!document.querySelector("#soundAIInstall")&&!SoundLab.visualPaused'),'Packaged app has no retired AI bridge, interface or renderer hook');
 await evaluate('openPanel("audio");');await wait(450);await click('#soundLabOpen');assert(await evaluate('SoundLab.inspect().opened'),'Sound settings open the lab');
 const before=await evaluate('({track:state.tracks[state.current].id,volume:state.volume,time:MusicSpace.clock()})');
 await click('#soundLab [data-sound-tab="field"]');await click('#soundLab [data-tune="headphones"]');await evaluate('window.__835paint=SoundLab.inspect().paints');await wait(500);
 assert(await evaluate('SoundLab.inspect().prefs.surround&&SoundLab.inspect().graph.panners===2&&SoundLab.inspect().paints>window.__835paint&&!audio.paused'),'Surround slider graph and meters run with music');
 for(const width of [0,100]){
  await evaluate('SoundLab.set({width:'+width+'})');
  const g=await evaluate('(()=>{const p=SoundLab.inspect().graph.geometry;return p.map((a,i)=>{const e=document.querySelector("[data-sound-meter=\\""+i+"\\"]").transform.baseVal.getItem(0).matrix;return {...a,uiX:e.e,uiY:e.f};});})()');
  assert(g.slice(0,3).every(p=>p.z<0)&&g.slice(3,5).every(p=>p.z>0)&&g.every(p=>Math.abs(p.uiX-(300+p.x*180))<.001&&Math.abs(p.uiY-(155+p.z*112))<.001),'UI and DSP share accurate front/rear geometry at width '+width,g);
 }
 await click('#soundLab [data-sound-audition="3"]');assert(await evaluate('SoundLab.inspect().graph.audition'),'Native speaker button starts a bounded audition');await wait(700);assert(await evaluate('!SoundLab.inspect().graph.audition&&document.querySelector("#soundAuditionStatus").textContent.includes("结束")'),'Short audition cleans itself up and clears its status');
 const reuse=await evaluate(`(()=>{
   const before=SoundLab.inspect().graph.created;
   const observe=new MutationObserver(()=>{});
   const fixed=['#soundSignalRate','#soundSignalProfile','[data-sound-out=warmth]','[data-ear-out]','#soundLabToggle'];
   for(const selector of fixed)observe.observe(document.querySelector(selector),{childList:true,attributes:true,subtree:true,characterData:true});
   const start=performance.now();
   for(let i=0;i<100;i++)SoundLab.set({depth:i,width:100-i,yaw:i-50,bass:i,ambience:i});
   const ms=performance.now()-start,mutations=observe.takeRecords().length;
   observe.disconnect();
   return {before,after:SoundLab.inspect().graph.created,nodes:SoundLab.inspect().graph.nodes,ms,mutations,
     depth:document.querySelector('[data-sound-out=depth]').textContent,width:document.querySelector('[data-sound-out=width]').textContent};
 })()`);
 assert(reuse.mutations===0&&reuse.depth==='99%'&&reuse.width==='1%','Sliders update the changed values without rewriting unrelated signal, tone or ear controls',reuse);
 assert(reuse.before===reuse.after&&reuse.nodes<150,'One hundred full updates reuse one bounded audio graph',reuse);report.sound835.adjustment=reuse;
 await click('#soundLab [data-sound-tab="effects"]');await evaluate('window.__835paint=SoundLab.inspect().paints');await wait(200);assert(await evaluate('!SoundLab.inspect().frame&&SoundLab.inspect().paints===window.__835paint'),'Hidden meters stop scheduling');
 await evaluate('SoundLab.set({device:"headphones",left:[0,0,0,2.5,0,0],balance:12});');
 for(const id of ['studio','cinema','hall','vocal','night','electronic','acoustic','open']){
  await click('#soundLab [data-sound-preset="'+id+'"]');assert(await evaluate('(()=>{const p=SoundLab.inspect().prefs,a=SoundLabCore.preset('+JSON.stringify(id)+');return SoundLabCore.effectKeys.every(k=>p[k]===a[k])&&p.left[3]===2.5&&p.device==="headphones"&&p.balance===12;})()'),'Preset '+id+' applies without replacing personal/device preferences');
 }
 await click('#soundLab [data-sound-tab="field"]');
 assert(await evaluate('!SoundLab.inspect().frame&&[...document.querySelectorAll("[data-sound-value]")].every(e=>e.textContent==="0%")'),'Disabled surround shows zero meter levels and schedules no field updates');
 // Arrow keys in the tab list navigate categories and must not seek the music.
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
 assert(await evaluate('document.querySelector("[data-sound-tab=effects]").getAttribute("aria-selected")==="true"'),'Tab-list arrow keys navigate sound categories');
 await evaluate('SoundLab.applyPreset("cinema");');
 for(const theme of ['light','dark'])for(const material of ['default','frosted','liquid']) {
  await evaluate(`Appearance.set('${theme}');applyMaterial('${material}');`);
  for(const page of ['field','effects','personal']){
   await click('#soundLab [data-sound-tab="'+page+'"]');
   const layout=await evaluate('(()=>{const d=document.querySelector("#soundLab").getBoundingClientRect(),m=document.querySelector(".sound-lab-body>main"),buttons=[...document.querySelectorAll("#soundLab>header button,#soundLab nav button")].map(e=>{const r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e===h||e.contains(h);});return{d:d.toJSON(),buttons,scrollTop:m.scrollTop,horizontalOverflow:m.scrollWidth>m.clientWidth+2};})()');
   assert(layout.d.x>=0&&layout.d.y>=0&&layout.d.right<=report.conditions[0]+1&&layout.d.bottom<=report.conditions[1]+1&&layout.buttons.every(Boolean)&&!layout.horizontalOverflow&&layout.scrollTop===0,'Sound UI fits '+theme+'/'+material+'/'+page,layout);
   if(material==='liquid'&&page!=='personal')await capture('835-'+page+'-'+theme);
  }
  report.sound835.layouts.push({theme,material});
 }
 // No hardware changes here. Drive the real picker with controlled latency,
 // rejection and disappearance, including a stale enumeration after success.
 const routes=report.sound835.outputPicker=await evaluate(`(async()=>{
   const c=state.audioContext,media=navigator.mediaDevices;
   const select=$('#soundOutput'),refresh=$('#soundOutputRefresh'),note=$('#soundOutputNote');
   const devices=['A','B'].map(id=>({kind:'audiooutput',deviceId:id,label:'QA '+id}));
   const tone=()=>JSON.stringify([SoundLab.inspect().prefs,state.volume,state.eqGains,state.audioFx]);
   const original=tone(),read=()=>({value:select.value,disabled:select.disabled,
     current:[...select.options].filter(o=>o.text.includes('当前输出')).map(o=>o.value),
     missing:!!select.selectedOptions[0]?.disabled,note:note.textContent});
   let sink='A',complete,late,requests=0;
   const saved=[[media,'enumerateDevices'],[c,'sinkId'],[c,'setSinkId']].map(([obj,key])=>[obj,key,Object.getOwnPropertyDescriptor(obj,key)]);
   try{
     Object.defineProperty(c,'sinkId',{configurable:true,get:()=>sink});
     c.setSinkId=id=>new Promise(resolve=>{requests++;complete=()=>{sink=id;resolve();};});
     media.enumerateDevices=async()=>devices;
     await refresh.onclick();
     media.enumerateDevices=()=>new Promise(resolve=>{late=resolve;});
     const pending=refresh.onclick();
     media.enumerateDevices=async()=>devices;
     select.value='B';
     const switching=select.onchange(),busy=select.disabled&&refresh.disabled;
     if(busy)await select.onchange();
     complete();await switching;
     late(devices.slice(0,1));await pending;
     const success=read();
     c.setSinkId=async()=>{throw new Error('simulated rejection');};
     select.value='A';await select.onchange();
     const rejected=read();
     media.enumerateDevices=async()=>devices.slice(0,1);await refresh.onclick();
     const lost=read();
     return {busy,requests,success,rejected,lost,same:original===tone()};
   }finally{
     for(const [obj,key,desc] of saved)if(desc)Object.defineProperty(obj,key,desc);else delete obj[key];
     await refresh.onclick();
   }
 })()`);
 assert(routes.busy&&routes.requests===1&&!routes.success.disabled,'only one sink request can be pending');
 assert(routes.success.value==='B'&&routes.success.current.join()==='B','stale enumeration cannot replace the active sink');
 assert(routes.rejected.value==='B'&&routes.rejected.note.includes('切换未完成'),'rejected selection restores the sink and keeps the failure visible');
 assert(routes.lost.value==='B'&&routes.lost.missing&&!routes.lost.disabled&&routes.same,'missing output can be replaced without changing tone or volume');
 await evaluate('(async()=>{if(state.audioContext.setSinkId)await state.audioContext.setSinkId("");})()');assert(await evaluate('!audio.paused&&state.tracks[state.current].id==='+JSON.stringify(before.track)),'Actual default output switching retains playback');
 await click('#soundLabToggle');assert(await evaluate('!SoundLab.inspect().prefs.enabled'),'Bypass comparison disables lab processing');await wait(350);assert(await evaluate('SoundLab.inspect().graph.nodes===0&&!SoundLab.inspect().graph.releaseTimer'),'Bypass releases HRTF, EQ, room and dynamics nodes');
 await click('#soundLabToggle');await click('#soundLab [data-sound-tab="field"]');await evaluate('SoundLab.set({surround:true});');await click('#soundLab [data-sound-audition="0"]');await click('#soundLabClose');
 assert(await evaluate('!SoundLab.inspect().opened&&!SoundLab.inspect().frame&&!SoundLab.inspect().graph.audition'),'Closing stops visual scheduling and any test source');
 assert(await evaluate('state.tracks[state.current].id==='+JSON.stringify(before.track)+'&&state.volume==='+before.volume+'&&!audio.paused'),'Sound edits retain music and user volume');
 await evaluate('SoundLab.applyPreset("cinema");SoundLab.set({enabled:false,yaw:25,device:"headphones",left:[0,0,0,2.5,0,0]});ListeningStudio.set("fontSize",120);');await wait(350);
};
exports.restart=async({evaluate,assert})=>{
 assert(await evaluate('(()=>{const p=SoundLab.inspect().prefs;return !p.enabled&&p.surround&&p.yaw===25&&p.ambience===SoundLabCore.preset("cinema").ambience&&p.sub===SoundLabCore.preset("cinema").sub&&p.left[3]===2.5&&p.device==="headphones";})()'),'Native restart restores extended sound settings and leaves bypass disabled');
};

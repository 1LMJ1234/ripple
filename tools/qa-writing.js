'use strict';
module.exports=async({evaluate:ev,assert,capture,wait,report,call,seek,click,key})=>{
  const log=report.writing={};
  const until=async (q,max=6000)=>{
    for(const t=Date.now();Date.now()-t<max;){if(await ev(q))return true;await wait(40);}
    return false;
  };
  await ev(`(async()=>{
    await EntryMotion.finished;Appearance.set('dark');setQuality('ultra',false);
    await ListeningDesign.go('stage');await ListeningStudio.chooseScenicStage('fogged_car');
    setPlaybackIntent(false);audio.pause();
  })()`);
  await seek(4.85);
  const lines=[{t:.06,text:'雨，5:20! I miss you.'},{t:6.8,text:'再见'}];
  await ev(`setLyrics(${JSON.stringify(lines)},'');requestVisualPreview();true`);
  const info='NarrativeScenes.inspect().handwriting';
  assert(await until(`${info}?.data==='ready'&&${info}?.authored>=13&&${info}?.progress===1`),'mixed lyrics are complete');
  log.mixed=await ev(info);
  assert(log.mixed.ordered===1&&log.mixed.estimated===0&&log.mixed.font==='finger','Chinese and Latin use pressure paths together');
  await capture('mixed');
  const track=()=>ev(`JSON.stringify([audio.paused,audio.currentTime,state.trackSelectionGeneration,state.tracks[state.current]?.id,
    state.lyrics.map(l=>[l.t,l.text]),NarrativeScenes.inspect().manualSamples])`);
  const before=await track();
  await ev(`ListeningStudio.openMenu('场景歌词');true`);
  const scene='#sceneLyricOptions',button=scene+' .fog-try',canvas=scene+' .fog-sample canvas';
  const playing=`document.querySelector('${button}')?.getAttribute('aria-busy')==='true'`;
  const pixels=()=>ev(`(()=>{
    const canvas=document.querySelector('${canvas}'),{width:w,height:h}=canvas,bar=canvas.closest('header'),r=bar.getBoundingClientRect();
    // Keep readbacks on a separate software surface. Repeated reads of the
    // live canvas make Chromium change its antialiasing during rehearsal.
    const copy=document.createElement('canvas');copy.width=w;copy.height=h;
    const g=copy.getContext('2d',{willReadFrequently:true});g.drawImage(canvas,0,0);
    const p=g.getImageData(0,0,w,h).data;
    let lo=w,hi=0,top=h,bottom=0,total=0;
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const a=p[(j*w+i)*4+3];if(a<28)continue;
      lo=Math.min(lo,i);hi=Math.max(hi,i);top=Math.min(top,j);bottom=Math.max(bottom,j);total++;
    }
    return {w,h,total,lo,hi,top,bottom,span:hi-lo,rise:bottom-top,overflow:bar.scrollWidth-bar.clientWidth,
      left:r.left,right:r.right,viewport:innerWidth,accessible:canvas.getAttribute('aria-label')};
  })()`);
  assert(await until(`document.querySelector('${canvas}')?.width>20`),'sample is initialized when settings are visible');
  await wait(460);
  log.rest=await pixels();
  const visible=p=>p.total>210&&p.lo>0&&p.hi<p.w-1&&p.top>0&&p.bottom<p.h-1&&p.overflow<2&&p.left>=0&&p.right<=p.viewport;
  assert(visible(log.rest)&&log.rest.accessible.includes('雾里见你'),'complete sample fits the banner');
  await capture('writing-ready');
  await click(button);await wait(510);log.partial=await pixels();
  assert(await ev(playing)&&log.partial.total>40&&log.partial.total<log.rest.total*.8,'rehearsal shows an unfinished wet stroke');
  await capture('writing-partial');
  assert(await until(`!(${playing})`),'preview clock stops after one pass');
  log.end=await pixels();
  assert(before===await track(),'preview leaves transport and lyrics untouched');
  assert(log.end.total===log.rest.total,'preview returns to the same ink');
  assert(await ev(`(()=>{const b=document.querySelector('${button}');b.focus({preventScroll:true});return b===document.activeElement;})()`),'keyboard focus reaches replay');
  const enter={key:'Enter',code:'Enter',windowsVirtualKeyCode:13};
  await call('Input.dispatchKeyEvent',{...enter,type:'keyDown',text:'\r'});
  await call('Input.dispatchKeyEvent',{...enter,type:'keyUp'});
  await wait(165);
  assert(await ev(playing),'keyboard can start the preview');
  const set=async(k,v)=>{
    await ev(`NarrativeScenes.setParam('${k}',${JSON.stringify(v)});true`);await wait(350);
  };
  await set('fogComposition','vertical');
  log.vertical=await pixels();
  await capture('writing-vertical');
  // The sample wraps into two columns of two Han characters at default size.
  assert(visible(log.vertical)&&log.vertical.rise>log.rest.rise*1.4&&log.vertical.span<log.rest.span*.75&&
    await ev(`document.querySelector('[name=fogComposition]:checked').value==='vertical'&&!(${playing})`),'vertical layout cancels the old stroke and updates in place');
  await set('fogComposition','mixed');
  log.mixedLayout=await pixels();
  assert(visible(log.mixedLayout)&&log.mixedLayout.rise>log.rest.rise,'mixed layout renders both axes');
  await set('fogComposition','uniform');
  for(const font of ['shared','wenkai','finger']){
    await set('fogFont',font);
    assert(await until(`${info}?.font==='${font}'`),'current lyric respects '+font);
    log[font]=await pixels();
    assert(visible(log[font]),'sample respects '+font);
  }
  await ev(`NarrativeScenes.setParam('fogSize',65,true);true`);await wait(220);
  log.small=await pixels();
  assert(log.small.span<log.finger.span*.85,'dragging size updates the same sample');
  await set('fogSize',100);
  await click(button);
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert(await until(`document.querySelector('${button}').hidden&&!(${playing})`),'reduced motion shows the finished sample without a replay loop');
  assert(visible(await pixels()),'still preview remains legible');
  await call('Emulation.setEmulatedMedia',{features:[]});
  assert(await until(`!document.querySelector('${button}').hidden`),'restoring motion restores replay');
  await click(button);
  await key('Escape','Escape',27);
  assert(await until(`!document.querySelector('#effectPanel').classList.contains('open')&&!(${playing})`),'closing the settings panel stops the sample clock');
  assert(before===await track(),'no preview step has edited playback or lyrics');

  // A short phrase has enough safe area to exercise the whole size range.
  await ev("setLyrics([{t:0,text:'听雨'},{t:6.8,text:'再会'}],'');true");
  await set('fogComposition','varied');
  await seek(.69);await wait(270);
  log.sizes=[];
  for(const value of [60,100,120,155,100]){
    await ev(`NarrativeScenes.setParam('fogSize',${value},true);true`);
    await wait(205);
    const {layout,progress,segments}=await ev(info);
    log.sizes.push({value,size:layout.size,progress,rows:layout.rows,segments});
  }
  const ref=log.sizes[1];
  assert(ref.progress>.02&&ref.progress<.95&&log.sizes.every(s=>s.segments===ref.segments&&s.rows===ref.rows&&
    Math.abs(s.progress-ref.progress)<.001&&Math.abs(s.size/ref.size-s.value/100)<.003),'the full size slider leaves the pen clock and wrapping unchanged');
  await ev("audio.loop=true;setPlaybackIntent(true);playAudio()");
  await ev("ListeningStudio.openMenu('场景歌词');true");await wait(720);
  await click(button);const entered=await ev('audio.currentTime');
  await wait(540);
  assert(await ev(`!audio.paused&&audio.currentTime>${entered}+.25&&(${playing})`),'rehearsal leaves live audio running');
  await key('Escape','Escape',27);await ev('setPlaybackIntent(false);audio.pause()');
  await ev(`ListeningStudio.chooseScenicStage('rain_platform')`);
  assert(await until(`NarrativeScenes.inspect().active==='rain_platform'&&!document.querySelector('${canvas}')`),'switching scenes removes the preview');
};

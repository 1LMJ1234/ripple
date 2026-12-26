'use strict';
// RIPPLE_UI_CHECK=reader and RIPPLE_REVIEW_READING_STRESS=1 in the isolated Electron harness.
module.exports=async ({e,go,wait,theme,runJS,test,click,send,call,snap})=>{
  const layouts=['centered','prose','panes','longroll','turnscale','depthway','lightfield'];
  const until=async(fn,ms=4800)=>{
    const end=Date.now()+ms;
    while(Date.now()<end){
      if(await runJS(fn))return true;
      await wait(90);
    }
    return false;
  };
  function buildLines(hold=false){
    const rows=Array.from({length:48},(_,i)=>({
      t:i*.15,text:['潮水漫过旧石阶','船坞收起最后的灯','风把灯影折成小船','顺着夜色漂向对岸','我们沿着河岸散步','一座桥比昨天更远','抬手接住窗里的光','等天明再说晚安'][i%8]
    }));
    const wide={
      text:'The lights in the distance fell like stars into the river we followed here. Birds disappeared in the evening breeze.',
      trans:'远处亮起的灯像星星落进我们来时的河，水鸟忽然钻进了湿润的晚风里',
      romanization:'Yuǎn chù liàng qǐ de dēng xiàng xīng xīng luò jìn wǒ men lái shí de hé'
    };
    const verse={
      text:'远处亮起的灯像星星落进了我们来时的河，水鸟忽然钻进了湿润的晚风里',
      trans:'The lights in the distance fell like stars into the river we followed here.',
      romanization:'Yuǎn chù liàng qǐ de dēng xiàng xīng xīng luò jìn le wǒ men lái shí de hé'
    };
    for(const i of [0,6,18,36,44])Object.assign(rows[i],wide);
    for(const i of [5,9,13,27,47])Object.assign(rows[i],verse);
    audio.pause();
    // Hold the seventh cue across the real idle timer on an eight-second fixture.
    if(hold)for(const row of rows.slice(7))row.t+=6.4;
    setLyrics(rows);
    MusicSpace.seek(.93);
  }
  const seek=async n=>{
    await runJS(n=>{audio.pause();MusicSpace.seek(.15*n+.03)},n);
    await wait(300);
    test('paused at row '+n,await runJS(n=>audio.paused&&state.lyricIndex===n,n));
  };
  await theme('dark','liquid');
  await runJS(()=>{PlaybackPreferences.set('autoHide',true);PlaybackPreferences.set('lyricTrans',true);PlaybackPreferences.set('comfortMotion',false)});
  await go('lyrics');
  await runJS(buildLines);await wait(360);
  await click('#readingLayers');await wait(230);
  for(const k of ['text','trans','romanization']){
    const sel='#readingLayerFields [data-field='+k+'] input[type=checkbox]';
    if(!await runJS(s=>document.querySelector(s).checked,sel))await click(sel);
  }
  await click('#readingLayers');await wait(290);
  await runJS(()=>ListeningStudio.quickWrite('size',140));
  await seek(6);
  test('three layers at 140% with animations',await runJS(()=>ListeningStudio.quickRead().size===140&&state.autoHide&&!state.comfortMotion));
  const style=async layout=>{await runJS(name=>{noteUserActivity();ListeningStudio.setReadingStyle(name)},layout);await wait(530)};

  function measure(){
    const q=s=>document.querySelector(s),frame=q('#lyricStageBody'),r=frame.getBoundingClientRect();
    const row=q('#lyricLines .lyric-line.active');
    const box=row.getBoundingClientRect();
    const m=v=>Math.round(v*10)/10;
    const layers=[...row.children].filter(x=>x.dataset.layer&&!x.hidden).map(x=>{
      const range=document.createRange();
      range.selectNodeContents(x);
      const a=range.getBoundingClientRect(),font=+parseFloat(getComputedStyle(x).fontSize);
      return [m(a.y-r.y),m(a.bottom-r.y),m(a.x-r.x),m(a.right-r.x),m(font)];
    });
    return {id:MusicSpace.style,i:state.lyricIndex,t:audio.currentTime,clock:MusicSpace.clock(),follow:q('#readingFollow').hidden,auto:state.focusHidden,
      anchor:q('#lyricLines [data-reading-anchor]')?.dataset.lineNumber,
      h:frame.clientHeight,w:frame.clientWidth,y:m(box.top-r.top),bottom:m(box.bottom-r.top),
      scroll:frame.scrollTop,fit:row.style.getPropertyValue('--read-fit'),layers};
  }
  const complete=(v,n=6)=>v&&v.i===n&&v.follow&&v.layers.length===3&&v.layers.every(([y,b,x,r],i)=>
      y>=-1&&x>=-1&&b<=v.h+1&&r<=v.w+1&&b-y>4&&r-x>4&&(!i||y>=v.layers[i-1][1]-1));
  const same=(a,b)=>a.id===b.id&&a.i===b.i&&Math.abs(a.clock-b.clock)<.002;
  const clear=()=>state.focusHidden&&[...document.querySelectorAll(
    '.titlebar,#playerView .transport,#playerView .room-toolbar,.reading-jumps,#readingStatus,.lyric-stage-top'
  )].every(el=>!el.checkVisibility({opacityProperty:true,visibilityProperty:true}));
  for(const [index,id] of layouts.entries()){
    await style(id);
    await seek(5);
    const alternate=await runJS(measure);
    test(id+' translated verse at 140%',complete(alternate,5));
    await seek(6);
    const visible=await runJS(measure);
    test(id+' long verse at 140%',complete(visible));
    const [x,y]=await runJS(i=>{
      const box=document.querySelector('#lyricStageBody').getBoundingClientRect();
      return [Math.round(box.x+box.width*.49)+i,Math.round(box.y+box.height*.55)];
    },index);
    await send('mouseMoved',x-18,y,'none');
    const idle=await until(clear,6000);
    test(id+' all controls fade at rest',idle);
    await wait(210);
    const quiet=await runJS(measure);
    test(id+' idle keeps full cue and clock',complete(quiet)&&same(visible,quiet));
    if(id==='centered'||id==='panes')await snap('idle-'+id,40);
    await send('mouseMoved',x,y,'none');
    await wait(490);
    const awake=await runJS(measure);
    test(id+' pointer restores controls without a jump',!awake.auto&&complete(awake)&&same(visible,awake)&&
      [quiet,awake].every(position=>Math.abs(position.y-visible.y)<1.5));
    await call('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:209});
    await wait(530);
    const browse=await runJS(measure);
    test(id+' wheel browses without seeking',!browse.follow&&same(visible,browse)&&
      (browse.anchor!==awake.anchor||Math.abs(browse.scroll-awake.scroll)>3));
    await click('#readingFollow');
    await wait(510);
    const resumed=await runJS(measure);
    test(id+' return restores cue and clock',complete(resumed)&&same(visible,resumed)&&Math.abs(resumed.y-visible.y)<1.5);
    await snap('resume-'+id,40);
  }

  // The paper editions print the original and translation together. Use the
  // real ink layer, never the exit sheet, pre-rendered spread or sweep copy.
  function paper(){
    const q=s=>document.querySelector(s),camera=q('.book-camera'),host=camera?.querySelector(':scope>.bound-book:not(.book-prepared,.book-edition-outgoing)');
    const row=host?.querySelector('.book-current .book-ink-body:not(.book-ink-finish)');
    if(!row)return null;
    const mask=row.closest('.book-copy').getBoundingClientRect();
    const space=q('#stageInkBounds').getBoundingClientRect(),bar=q('.performance-footer').getBoundingClientRect();
    const top=state.focusHidden?space.top:Math.max(space.top,bar.bottom);
    const lens=new DOMMatrix(getComputedStyle(camera).transform),n=v=>Math.round(v*10)/10;
    const boxes=[...row.children].map(el=>{
      const range=document.createRange();range.selectNodeContents(el);
      const r=range.getBoundingClientRect();
      return {sz:[r.width,r.height].map(n),paper:[r.left-mask.left,r.top-mask.top,mask.right-r.right,mask.bottom-r.bottom].map(n),safe:[r.left-space.left,r.top-top,space.right-r.right,space.bottom-r.bottom].map(n)};
    });
    return {i:state.lyricIndex,t:n(MusicSpace.clock()),hidden:state.focusHidden,lens:[n(lens.e),n(lens.f),+lens.a.toFixed(4)],mode:host.dataset.orientation,boxes};
  }
  const printable=(v,index)=>v&&v.i===index&&v.lens[2]>1.06&&v.boxes.length===2&&v.boxes.every(box=>
    box.sz.every(n=>n>4)&&Math.min(...box.safe)>=-1&&Math.min(...box.paper)>=-2);
  await go('stage');
  await theme('light','liquid');
  for(const layout of ['lyric_paper','lyric_book','vertical']){
    const id=layout==='vertical'?'lyric_book':layout;
    await runJS((id,vertical)=>{
      ListeningStudio.set('stageStyle',id);
      if(vertical){
        const saved=ListeningStudio.inspect().prefs.modeLyrics||{};
        ListeningStudio.set('modeLyrics',{...saved,lyric_book:{...saved.lyric_book,orientation:'vertical'}});
      }
      ListeningStudio.quickWrite('size',140);
    },id,layout==='vertical');
    await runJS(buildLines);
    await wait(650);
    test(layout+' auto focus and spotlight enabled at 140%',await runJS(()=>ListeningStudio.quickRead().size===140&&
      ['#paperAutoFocus','#paperLight'].every(s=>document.querySelector(s).ariaPressed==='true')));
    for(const n of [0,5,6,9,13,18,27,36,44,47]){
      await seek(n);
      const cue=await runJS(paper);
      if(!printable(cue,n))console.log(layout,n,JSON.stringify(cue));
      test(layout+' focused couplet '+n,printable(cue,n)&&cue.mode===(layout==='vertical'?'vertical':'horizontal'));
    }
    await runJS(buildLines,true);await wait(500);
    const first=await runJS(paper);
    test(layout+' steady cue ready',printable(first,6));
    // Sample the displayed camera on both edges of idle. A comparison of the
    // final positions alone misses the short zoom reset during wake-up.
    await runJS(()=>{
      const c=document.querySelector('.book-camera');
      const baseline=getComputedStyle(c).transform;
      const log=window.__readingAudit={frames:0,blank:0,jumps:0,rollback:false,hidden:false,awake:false};
      let t=audio.currentTime;
      const sample=()=>{
        log.frames++;
        if(!c.isConnected||!c.querySelector(':scope>.bound-book:not(.book-prepared,.book-edition-outgoing) .book-current'))log.blank++;
        if(getComputedStyle(c).transform!==baseline)log.jumps++;
        if(audio.currentTime<t-.002||state.lyricIndex!==6)log.rollback=true;
        t=audio.currentTime;
        if(state.focusHidden)log.hidden=true;
        else if(log.hidden)log.awake=true;
        log.next=requestAnimationFrame(sample);
      };
      noteUserActivity();
      sample();
      handlePlaybackCommand('play');
    });
    test(layout+' automatic hide while playing',await until(()=>state.focusHidden&&state.playing,4800));
    await wait(390);
    const hidden=await runJS(paper);
    test(layout+' readable during idle',printable(hidden,6)&&hidden.hidden);
    const [x,y]=await runJS(()=>[Math.round(innerWidth/2),Math.round(innerHeight/2)]);
    await send('mouseMoved',x+(layout==='lyric_paper'?12:layout==='vertical'?-12:4),y,'none');
    await wait(530);
    const motion=await runJS(()=>{
      const log=window.__readingAudit;
      cancelAnimationFrame(log.next);delete window.__readingAudit;
      audio.pause();delete log.next;
      log.clock=MusicSpace.clock();
      return log;
    });
    console.log(layout,'idle motion',JSON.stringify(motion));
    test(layout+' no missing frames, time rollback or lens jumps',motion.frames>20&&!motion.blank&&!motion.jumps&&
      !motion.rollback&&motion.hidden&&motion.awake&&motion.clock>3);
    await snap('focus-'+layout,30);
    const before=await runJS(()=>MusicSpace.clock());
    await call('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:186});
    await wait(450);
    test(layout+' wheel suspends follow',await runJS(()=>!document.querySelector('#paperResume').hidden));
    await click('#paperResume');await wait(460);
    test(layout+' refocus after scroll',printable(await runJS(paper),6)&&await runJS(t=>
      document.querySelector('#paperResume').hidden&&Math.abs(MusicSpace.clock()-t)<.002,before));
    await click('#paperNext');await wait(380);
    test(layout+' next spread suspends follow',await runJS(()=>!document.querySelector('#paperResume').hidden));
    await click('#paperResume');await wait(440);
    test(layout+' refocus after browsing does not seek',printable(await runJS(paper),6)&&await runJS(t=>
      document.querySelector('#paperResume').hidden&&Math.abs(MusicSpace.clock()-t)<.002,before));
  }
};

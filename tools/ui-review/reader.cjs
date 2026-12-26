'use strict';
// Run with RIPPLE_UI_CHECK=reader using run-next-stage-qa.js. All effects and
// bookmarks stay in the isolated fixture profile. The harness mutes output.
module.exports=async ctx=>{
  if(process.env.RIPPLE_REVIEW_READING_STRESS==='1')return require('./reading-focus.cjs')(ctx);
  const {e,go,wait,theme,runJS,ok,test,press,escape,click,change,send,call,rect,close,snap}=ctx;
  const fixture=async()=>runJS(()=>{
    const text=['潮水漫过旧石阶','船坞收起最后的灯','风把灯影折成小船','顺着夜色漂向对岸','我们沿着河岸散步','一座桥比昨天更远','抬手接住窗里的光','等天明再说晚安'];
    const lines=Array.from({length:42},(_,i)=>({t:i*.15,text:text[i%8]}));
    lines[5].text='远处亮起的灯像星星落进了我们来时的河，水鸟忽然钻进了湿润的晚风里';
    lines[5].trans='Lights in the distance';
    lines[5].romanization='distant lights';
    setLyrics(lines);
    state.lyricTrans=true;PlaybackPreferences.set('lyricTrans',true);
    MusicSpace.seek(.48);
  });
  const style=async id=>{
    await runJS(id=>ListeningStudio.setReadingStyle(id),id);
    await wait(320);
    test('saved layout '+id,await runJS(id=>MusicSpace.style===id&&
      document.body.dataset.lyricStyle===id&&localStorage.getItem('ripple-lyric-style')===id,id));
  };
  const pauseAt=async n=>{
    await runJS(n=>{audio.pause();MusicSpace.seek(n*.15+.03);},n);
    await wait(250);
    test('reading clock '+n,await e('state.lyricIndex==='+n));
  };
  const contained=async id=>test(id+' current line, visible translation and no overlap',await runJS(()=>{
    const body=document.querySelector('#lyricStageBody').getBoundingClientRect();
    const row=document.querySelector('#lyricLines .lyric-line.active');
    const r=row.getBoundingClientRect();
    const translation=row.querySelector('.lyric-trans');
    const inside=r.width>0&&r.height>0&&r.x>=body.x-1&&r.y>=body.y-1&&r.right<=body.right+1&&r.bottom<=body.bottom+1;
    const clear=[...document.querySelectorAll('#lyricLines [data-reading-near]:not(.active,[data-reading-out])')].every(other=>{
      const n=other.getBoundingClientRect();
      return n.right<=r.left+2||r.right<=n.left+2||n.bottom<=r.top+2||r.bottom<=n.top+2;
    });
    return inside&&clear&&(!translation||!translation.hidden);
  }));
  await theme('dark','liquid');
  await e('PlaybackPreferences.set("autoHide",true);audio.pause()');
  await go('lyrics');await fixture();await wait(3750);
  await ok('paused reading hides playback controls after natural entry','state.focusHidden&&state.lyricStage');
  test('all reading controls hidden',await runJS(()=>[...document.querySelectorAll(
    '.titlebar,#playerView .transport,#playerView .room-toolbar,.reading-jumps,#readingStatus,.lyric-stage-top'
  )].every(el=>!el.checkVisibility({opacityProperty:true,visibilityProperty:true}))));
  await snap('reading-idle',50);
  await press('Tab','Tab',9);
  await ok('keyboard wakes controls','!state.focusHidden');
  await wait(3450);
  await ok('focused controls remain operable','!state.focusHidden&&document.activeElement.matches(":focus-visible")');
  await send('mouseMoved',212,222,'none');
  await click('#duetPin');
  await ok('pin disables autohide','!state.autoHide');
  await wait(3350);
  await ok('pin holds after timeout','!state.focusHidden');

  await click('#readingStyleMenu');await wait(560);
  await click('[data-menu-key="option-阅读版式"]');await wait(380);
  await ok('all 18 reading choices in settings',"document.querySelectorAll('.reading-layout-options [data-layout]').length===18");
  await click('.reading-layout-options [data-layout=turnscale]');await wait(310);
  await snap('reader-choices',60);
  await ok('settings writes layout and enables undo',"MusicSpace.style==='turnscale'&&!document.querySelector('#settingsUndo').disabled");
  await click('#settingsUndo');await wait(200);
  await ok('settings can undo a reading layout',"MusicSpace.style!=='turnscale'");
  await close();
  await click('#duetTuneLyrics');await wait(470);
  const pick='#playerTuning [data-tool=reading-layout]';
  await ok('all 18 reading choices in quick tune',"document.querySelector('#playerTuning [data-tool=reading-layout]').length===18");
  await change(pick,'turnscale');await wait(350);
  await ok('quick tune writes reading layout while staying in reading',"state.lyricStage&&MusicSpace.style==='turnscale'");
  await snap('reader-quick',50);
  await escape();await wait(450);

  for(const id of await e('ReadingLayout.modes.slice(0,12).map(([id])=>id)')){
    await style(id);
    await ok('legacy reader '+id,'document.querySelector("#lyricLines .active").getBoundingClientRect().height>0');
  }
  for(const id of ['lightfield','panes','longroll','prose','depthway','turnscale']){
    await style(id);
    await contained(id);
    await snap('reader-'+id,50);
  }
  await press('PageDown','PageDown',34);
  await ok('page down enters manual reading','!document.querySelector("#readingFollow").hidden');
  await ok('page advanced without seeking','state.lyricIndex===3&&document.querySelector("[data-reading-anchor]").dataset.lineNumber==="08"');
  await click('#lyricFindOpen');await wait(170);
  await change('#lyricFindInput','distance');await wait(250);
  await ok('search can reveal a distant translated hit','document.querySelector("[data-reading-anchor]").hasAttribute("data-find-current")');
  await click('#lyricFindClose');await wait(250);
  await ok('manual anchor survives search exit','document.querySelector("[data-reading-anchor]").dataset.lineNumber==="08"');
  await click('#readingFollow');await wait(190);
  await ok('return to current follows lyric clock','document.querySelector("[data-reading-anchor]").classList.contains("active")');
  const dial=await rect('#readingDial');
  const x=dial.x+dial.w*.72, y=dial.y+dial.h*.52;
  await send('mousePressed',x,y);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:y-dial.h*.35,buttons:1,button:'left'});
  await wait(100);
  await ok('previewing the dial keeps audio untouched','state.lyricIndex===3&&!document.querySelector("#readingFollow").hidden');
  await send('mouseReleased',x,y-dial.h*.35);
  await e('audio.pause()');
  await wait(280);
  await ok('dial release seeks and follows','state.lyricIndex>=5&&document.querySelector("#readingFollow").hidden');
  await pauseAt(3);
  await click('#lyricLines [data-line-number="05"]');await e('audio.pause()');await wait(200);
  await ok('clicking a lyric seeks to its cue','state.lyricIndex>=4');

  await pauseAt(5);
  await e("ListeningStudio.quickWrite('size',140)");
  await wait(240);
  for(const id of ['panes','longroll','prose','depthway','turnscale','lightfield']){
    await style(id);await contained('large multilingual '+id);
  }
  await snap('reader-large',40);
  await click('#readingLayers');await wait(130);
  await click('#readingLayerFields [data-field=trans] input[type=checkbox]');
  await ok('translation visibility changes in the same rows','document.querySelector(".lyric-line.active .lyric-trans").hidden&&document.querySelector(".lyric-line.active .lyric-trans").offsetHeight===0');
  await click('#readingLayerFields [data-field=trans] input[type=checkbox]');
  await click('#readingLayerFields [data-field=romanization] input[type=checkbox]');
  await escape();await wait(180);

  // Long English originals plus two live caption layers used to crop in
  // paragraph mode and shrink to a narrow column on the spatial layouts.
  await runJS(()=>{
    const lyrics=state.lyrics.slice();
    lyrics[6]={
      t:.9,text:'The lights in the distance fell like stars into the river we followed here. Birds disappeared in the evening breeze.',
      trans:'远处亮起的灯像星星落进我们来时的河，水鸟忽然钻进了湿润的晚风里',
      romanization:'Yuǎn chù liàng qǐ de dēng xiàng xīng xīng luò jìn wǒ men lái shí de hé'
    };
    setLyrics(lyrics);document.body.classList.add('comfort-motion');
  });
  await pauseAt(6);
  for(const id of ['prose','longroll','panes','turnscale','depthway','lightfield']){
    await style(id);await contained('three layers at 140% '+id);
    test('each layer keeps full lines and readable width '+id,await runJS(()=>{
      const body=document.querySelector('#lyricStageBody').getBoundingClientRect();
      const row=document.querySelector('#lyricLines .lyric-line.active');
      const parts=[...row.children].filter(el=>el.dataset.layer&&!el.hidden);
      const available=row.offsetWidth;
      let prev=body.y;
      return parts.length===3&&parts.every(part=>{
        const rect=part.getBoundingClientRect(),start=prev;
        prev=rect.bottom;
        return rect.height>0&&rect.width>=available*.84&&rect.y>=start-1&&
          rect.bottom<=body.bottom+1&&rect.left>=body.left-1&&rect.right<=body.right+1&&
          part.scrollWidth<=part.clientWidth+2;
      });
    }));
    if(id==='prose'||id==='longroll')await snap('reader-triple-'+id,60);
  }
  await e("document.body.classList.remove('comfort-motion')");
  await e("ListeningStudio.quickWrite('size',100)");
  await go('standard');
  await ok('leaving reader restores controls','!state.lyricStage&&!state.focusHidden');
  await go('lyrics');await wait(210);
  await ok('reader remembers layout after mode change','MusicSpace.style==="lightfield"&&document.querySelector("[data-reading-anchor]").classList.contains("active")');
  await go('stage');
  await theme('light','liquid');
  await fixture();
  const pressState=async (sel,expected)=>test(sel+' '+expected,await runJS((s,value)=>document.querySelector(s).ariaPressed===String(value),sel,expected));
  for(const id of ['lyric_paper','lyric_book']){
    await runJS(id=>ListeningStudio.set('stageStyle',id),id);
    await wait(650);
    await pressState('#paperAutoFocus',true);
    await click('#paperWhole');await wait(220);await pressState('#paperWhole',true);
    await snap(id+'-page',50);
    await click('#paperAutoFocus');await wait(220);await pressState('#paperAutoFocus',true);
    await click('#paperLight');await wait(200);await pressState('#paperLight',false);
    await click('#paperLight');await wait(200);await pressState('#paperLight',true);
    const start=await e('audio.currentTime');
    await click('#paperNext');await wait(230);
    await ok('manual spread '+id,'!document.querySelector("#paperResume").hidden');
    test('browsing page leaves audio untouched',Math.abs(start-await e('audio.currentTime'))<.01);
    await click('#paperResume');await wait(240);
    await pressState('#paperAutoFocus',true);
    await click('#stageDesign');await wait(440);
    await ok('paper settings opened from '+id,'document.querySelector("#studioMenu").textContent.includes("自动聚焦")');
    await close();
    await e("ListeningStudio.quickWrite('size',140)");
    for(const n of [0,5,9,13,18]){
      await pauseAt(n);await wait(150);
      const result=await runJS(()=>{
        const camera=document.querySelector('.book-camera');
        const active=camera?.querySelector(':scope>.bound-book:not(.book-prepared) .book-current .book-verse');
        if(!active)return false;
        const range=document.createRange();range.selectNodeContents(active);
        const r=range.getBoundingClientRect();
        const b=document.querySelector('#stageInkBounds').getBoundingClientRect();
        const footer=document.querySelector('.performance-footer').getBoundingClientRect();
        const zoom=new DOMMatrix(getComputedStyle(camera).transform).a;
        return {safe:r.x>=b.x-1&&r.y>=Math.max(b.top,footer.bottom)-1&&r.right<=b.right+1&&r.bottom<=b.bottom+1,
          zoom:zoom>1.06,readable:r.width>0&&r.height>0};
      });
      test('camera follows ink '+id+' '+n,result&&result.safe&&result.readable&&result.zoom);
      if(n===5||n===18)await snap(id+'-focus-'+n,50);
    }
    await e("ListeningStudio.quickWrite('size',100)");
    await pauseAt(3);
  }
};

'use strict';
module.exports = async function deck({e, runJS, test, ok, go, wait, snap, rect, send, press, escape, call, theme, click}) {
  const until=async(fn,max=12000)=>{
    const end=Date.now()+max;
    do {if(await runJS(fn))return true;await wait(85);} while(Date.now()<end);
    return false;
  };
  const ready=()=>until(()=>RecordPlayer3D.ready&&RecordPlayer3D.inspect().sceneOpacity===1&&!RecordPlayer3D.inspect().morphing);
  const idle=()=>until(()=>!RecordRoom.cueActive&&RecordRoom.inspect().phase==='ready'&&!RecordPlayer3D.inspect().morphing);
  const point=async(sel)=>{
    const r=await rect(sel);
    return {x:r.x+r.w*.5,y:r.y+r.h*.5};
  };
  const down=p=>send('mousePressed',p.x,p.y);
  const up=p=>send('mouseReleased',p.x,p.y);
  const touch=async p=>{await down(p);await up(p);await wait(220);};
  const dragTo=async(a,b)=>{
    await down(a);
    for(let i=1;i<=7;i++){
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:a.x+(b.x-a.x)*i/7,y:a.y+(b.y-a.y)*i/7,button:'left',buttons:1});
      await wait(23);
    }
  };
  const flatPoint=(x,y)=>runJS((x,y)=>{
    const p=new DOMPoint(x,y).matrixTransform(document.querySelector('#turntable').getScreenCTM());
    return {x:p.x,y:p.y};
  },x,y);
  const checkNeedle=async(view,progress,flat=false)=>{
    const q=await runJS(v=>RecordGeometry.needle(v),progress);
    const from=await point('#stylus'),to=flat?await flatPoint(q.x,q.y):await runJS(v=>RecordPlayer3D.needlePoint(v),progress);
    await dragTo(from,to);await wait(90);
    const preview=await e('MusicSpace.inspect().preview');
    if(preview===null||Math.abs(preview-progress)>=.035)console.log({view,from,to,progress,preview,hit:await runJS(p=>document.elementFromPoint(p.x,p.y)?.id,from)});
    test(view+' drag follows the physical tip',preview!==null&&Math.abs(preview-progress)<.035);
    await up(to);await wait(250);
    const value=await e('MusicSpace.clock()/MusicSpace.duration()');
    test(view+' release commits only to the selected groove',Math.abs(value-progress)<.05);
    await ok(view+' returns to paused playback','audio.paused&&MusicSpace.inspect().preview===null');
    if(!flat)test(view+' contact lands on the same groove as the drawing',await runJS(()=>{
      const {progress,tip}=RecordPlayer3D.inspect().model;
      const {x,z}=RecordGeometry.worldPoint(progress);
      return Math.hypot(tip[0]-x,tip[1]-RecordGeometry.deck.surface,tip[2]-z)<1e-8;
    }));
  };
  const checkFader=async(level,flat=false)=>{
    const current=await e('state.volume'),p=async v=>flat?flatPoint(578,420.65-1.5656*v):runJS(v=>RecordPlayer3D.volumePoint(v),v);
    const from=await p(current),to=await p(level);
    await dragTo(from,to);await up(to);await wait(210);
    const observed=await e('state.volume');
    if(Math.abs(observed-level)>2)console.log({flat,from,to,level,observed,hit:await runJS(p=>document.elementFromPoint(p.x,p.y)?.outerHTML.slice(0,180),from)});
    test((flat?'2D':'3D')+' fader sets matching master volume',Math.abs(observed-level)<=2);
  };
  await theme('dark','liquid');
  await e("PlaybackPreferences.set('autoHide',false);handlePlaybackCommand('pause')");
  await go('vinyl');
  test('The renderer owns one ready deck',await ready());
  await wait(520);
  await snap('machine',50);
  await checkNeedle('hero',.42);
  await checkFader(29);
  for(const [view,fraction] of [['Top',.69],['Front',.31],['Needle',.82],['Hero',.23]]){
    await click('#deck3d'+view);
    test(view+' arrives',await ready());
    await wait(260);
    await snap(view,70);
    await checkNeedle(view,fraction);
    if(view==='Top')await checkFader(63);
  }
  const from=await point('#stylus'),to=await e('RecordPlayer3D.needlePoint(.8)'),before=await e('MusicSpace.clock()');
  await dragTo(from,to);await escape();await up(to);await wait(190);
  test('Escape cancels the drag',Math.abs(await e('MusicSpace.clock()')-before)<.16);
  await e("document.querySelector('#stylus').focus()");
  await press('Home','Home',36);await ok('Home starts at the outer groove','MusicSpace.clock()<.1');
  await press('ArrowRight','ArrowRight',39);await ok('Right arrow seeks 5s','Math.abs(MusicSpace.clock()-5)<.18');
  await click('#deckPressing');await wait(270);
  await ok('Picture disc available',"document.querySelector('#vinylRoom').hasAttribute('data-picture-disc')");
  await snap('picture-disc',50);
  await click('#deckView2d');
  test('Drawing keeps one shared player',await until(()=>RecordPlayer3D.mode==='2d'&&!RecordPlayer3D.inspect().morphing));
  await wait(350);
  await checkNeedle('drawing',.36,true);
  await checkFader(42,true);
  await snap('drawing-cover',50);
  await click('#deckPressing');
  await snap('drawing',210);
  await e("handlePlaybackCommand('play')");
  test('Flat projection reaches 33 1/3 rpm',await until(()=>Math.abs(RecordPlayer3D.inspect().rpm-100/3)<.01,2200));
  await e("handlePlaybackCommand('pause')");
  test('Flat projection coasts to a stop',await until(()=>RecordPlayer3D.inspect().rpm===0,1600));
  const flatBearing=await e('RecordPlayer3D.inspect().recordAngle');
  const painted=await runJS(()=>{
    const m=new DOMMatrix(getComputedStyle(document.querySelector('#spinningRecord')).transform);
    return Math.atan2(m.b,m.a);
  });
  test('Printed label follows the same shaft angle',Math.abs(Math.sin(painted+flatBearing))<.0002&&Math.cos(painted+flatBearing)>0);
  await click('#deckView3d');test('3D surface returns',await ready());await wait(280);
  await theme('light','liquid');await wait(600);
  await snap('machine-light',50);
  const trigger=async action=>touch(await runJS(key=>RecordPlayer3D.controlPoint(key),action));
  await trigger('play');
  test('Mechanical start button',await until(()=>!audio.paused,2800));
  const start=await e('RecordPlayer3D.inspect().recordAngle');
  await wait(500);
  test('Playing record rotates',Math.abs(await e('RecordPlayer3D.inspect().recordAngle')-start)>.2);
  await ok('Settled speed is 33 1/3 rpm','Math.abs(RecordPlayer3D.inspect().rpm-100/3)<.01');
  const brakeAngle=await e('RecordPlayer3D.inspect().recordAngle');
  await trigger('power');
  test('Power switch pauses',await until(()=>audio.paused,1800));
  test('Resting deck reaches zero speed',await until(()=>RecordPlayer3D.inspect().rpm===0,1800));
  const parked=await e('RecordPlayer3D.inspect().recordAngle');
  test('Coasting continues in the same direction',parked<brakeAngle-.08);
  await wait(230);
  test('Paused pressing holds its orientation',await e('RecordPlayer3D.inspect().recordAngle')===parked);
  await trigger('next');
  await ok('Physical next advances track','state.current===1');
  await snap('depart',90);
  await trigger('previous');
  await ok('Rapid previous returns','state.current===0');
  await trigger('next');
  await ok('Rapid next wins','state.current===1');
  await e("handlePlaybackCommand('pause')");
  test('Arm settles after rapid skips',await idle());await wait(440);
  await ok('Deck holds only the winning record', "RecordPlayer3D.inspect().coverKey.startsWith(state.tracks[1].id+'|')&&RecordPlayer3D.inspect().model.lift===0&&RecordRoom.inspect().pendingTimers===0&&!document.querySelector('#outgoingRecord').childElementCount");
  await snap('arrived',120);
  await click('#deckView2d');
  test('Paused drawing settles',await until(()=>RecordPlayer3D.mode==='2d'&&!RecordPlayer3D.inspect().morphing));await wait(240);
  await touch(await flatPoint(121.5,438));await e("handlePlaybackCommand('pause')");
  await ok('Drawing previous button works','state.current===0');
  test('Paused drawing can finish switching',await idle());
  await checkNeedle('drawing after swap',.35,true);
  await click('#deckView3d');test('GPU returns',await ready());await wait(300);
  await e("MusicSpace.seek(.2);PlaybackPreferences.set('autoHide',true);audio.loop=true");
  await send('mouseMoved',300,220,'none');await trigger('play');
  test('Physical play resumes playback',await until(()=>state.playing&&!audio.paused,2400));
  // Wait for both the idle deadline and transport fade on high-DPI displays.
  test('Auto hide quiets playback and browsing controls while listening',await until(()=>
    state.focusHidden&&['#playerView .transport','#rackSearch'].every(selector=>
      !document.querySelector(selector).checkVisibility({opacityProperty:true,visibilityProperty:true})
    ),5500));
  await snap('idle',50);
  await send('mouseMoved',320,240,'none');await wait(550);
  await ok('Movement restores controls','!state.focusHidden');
  await e("handlePlaybackCommand('pause');PlaybackPreferences.set('autoHide',false)");
  await click('#deckBrowse');await wait(500);
  await ok('Browse shelf expands',"document.querySelector('#vinylRoom').hasAttribute('data-browsing')");
  await snap('browse',90);
  await click('#deckBrowse');await wait(370);
  await click('#recordShelf .sleeve');await snap('sleeve',450);
  await ok('Selected album keeps its songs','!document.querySelector("#pickedRecord").hidden');
  await escape();await wait(430);
  await ok('Escape restores deck','document.querySelector("#pickedRecord").hidden');
  await go('standard');
  await ok('Leaving releases cue', '!RecordRoom.cueActive&&!RecordPlayer3D.inspect().active');
};

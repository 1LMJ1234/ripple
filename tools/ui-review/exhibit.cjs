'use strict';
module.exports = async function exhibit({
  e,
  snap,
  go,
  test,
  ok,
  runJS,
  escape,
  rect,
  send,
  theme,
  wait,
  click,
  key,
  out,
  call,
}) {
  const fs = require('node:fs'),
    path = require('node:path');
  await theme(process.env.RIPPLE_REVIEW_LIGHT ? 'light' : 'dark', 'liquid');
  await go('immersive');
  await e("setQuality('ultra',false);MusicSpace.seek(2.34);state.autoHide=false");
  const scene = async (id) => {
    await runJS((id) => {
      applySceneFromBrowser(id);
    }, id);
    await wait(1135);
  };
  const reportX = () => e('(()=>{const x=ExhibitScenes.inspect();delete x.track;return x})()');
  const point = async (x, y) => {
    await send('mousePressed', x, y);
    await send('mouseReleased', x, y);
    await wait(150);
  };
  const shift = async (x, y, dx, dy) => {
    await send('mousePressed', x, y);
    for (let i = 1; i <= 7; i++) {
      await call('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: x + (dx * i) / 7,
        y: y + (dy * i) / 7,
        button: 'left',
        buttons: 1,
      });
      await wait(21);
    }
    await wait(60);
  };
  const brush = async (x,y,dx,dy) => {
    const dispatch=(type,i)=>call('Input.dispatchMouseEvent',{
      type,x:x+dx*i/7,y:y+dy*i/7,button:'left',buttons:type==='mouseReleased'?0:1,modifiers:8,
      clickCount:type==='mouseMoved'?0:1
    });
    await dispatch('mousePressed',0);
    for(let i=1;i<=7;i++){
      await wait(76);await dispatch('mouseMoved',i);
    }
    await dispatch('mouseReleased',7);
    await wait(120);
  };
  const [W, H] = await e('[innerWidth,innerHeight]');
  await scene('sleeve_exhibit');
  await ok(
    'original sleeve is the single cover',
    "ExhibitScenes.inspect().cover&&getComputedStyle(coverWrap).visibility==='hidden'&&sleeveTarget.checkVisibility({visibilityProperty:true})"
  );
  await snap('cover', 40);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:W*.34,y:H*.35});
  await wait(235);
  test('sleeve catches the room light', (await reportX()).hover>.20);
  await click('#sleeveTarget');
  await wait(460);
  await ok('tap the sleeve for description', "trackDetailOverlay.classList.contains('show')");
  await snap('info', 40);
  await escape();
  await wait(680);
  const r = await rect('#sleeveTarget'),
    px = r.x + r.w * 0.71,
    py = r.y + r.h / 2;
  await shift(px, py, -125, 0);
  await snap('swipe', 30);
  test('rendered album follows gesture', (await reportX()).slide < -20);
  await send('mouseReleased', px - 125, py);
  const until=Date.now()+3300;
  while(Date.now()<until){
    const frame=await reportX();
    if(frame.cover&&Math.abs(frame.slide)<1&&await e('state.current===1'))break;
    await wait(96);
  }
  console.log('switched',await e('[state.current,state.playing,state.scene,trackDetailOverlay.classList.contains("show")]'),await reportX());
  await ok(
    'swipe changes the selection once without leaving scene',
    "state.current===1&&ExhibitScenes.inspect().cover&&Math.abs(ExhibitScenes.inspect().slide)<1&&state.scene==='sleeve_exhibit'&&!trackDetailOverlay.classList.contains('show')"
  );
  if (await e('state.playing')) await click('#play');
  await e(
    "selectTrack(0,false,{deferEnrichment:true});setLyrics([{text:'风把日落写进河流',t:0},{text:'芦苇在岸边轻轻点头',t:8}]);MusicSpace.seek(.6)"
  );
  await wait(900);
  await e("setLyrics([{text:'长夜里',t:0},{text:'下一句只在歌曲中出现',t:6}]);");
  await ok(
    'same preview in both modes',
    "focusLyricNext.textContent===miniLyricNext.textContent&&miniLyricNext.textContent==='下一句只在歌曲中出现'"
  );
  await e("setLyrics([],'pure')");
  await wait(570);
  await ok(
    'empty timeline clears both upcoming lines',
    "!focusLyricNext.textContent&&!miniLyricNext.textContent&&focusLyricMain.textContent.includes('纯音乐')"
  );
  await snap('instrumental', 50);
  await e("setLyrics([{text:'风把日落写进河流',t:0},{text:'芦苇在岸边轻轻点头',t:6}]);MusicSpace.seek(.6)");
  await wait(820);
  await snap('rest', 40);
  await scene('metal_tide');
  const sizes = [];
  for (const choice of ['compact', 'normal', 'large']) {
    await runJS((v) => ListeningPersonalization.set('coverSize', v), choice);
    await wait(550);
    const b = await rect('#coverWrap'),
      t = await reportX();
    sizes.push(b.w);
    test('metal clears ' + choice + ' artwork', t.face[2][1] < b.y);
  }
  console.log(sizes);
  test('three distinct sizes', sizes[0] + 5 < sizes[1] && sizes[1] + 5 < sizes[2]);
  await e("ListeningPersonalization.set('showCover',false)");
  await wait(670);
  let s = await reportX();
  test('ultra forms', s.plates === 768);
  const data = [s];
  await snap('metal', 30);
  await point(...s.scaleCenter);
  s = await reportX();
  data.push(s);
  console.log('contact hit', s.contact, s.touch, s.angle);
  test('strike real surface', s.touch && s.contact > 0);
  await snap('strike', 70);
  await wait(1940);
  s = await reportX();
  test('scale contact dissipates', !s.touch && s.contact === 0);
  await brush(...s.scaleCenter,49,6);
  s=await reportX();data.push(s);
  test('Shift drags excite adjacent scales and leave the camera still',s.waves>1&&Math.abs(s.yaw)<.013);
  await snap('copper-waves',30);
  await shift(W * 0.25, H * 0.39, 121, 42);
  await send('mouseReleased', W * 0.25 + 121, H * 0.39 + 42);
  await wait(600);
  s = await reportX();
  console.log('angle', s.yaw, s.tilt, s.drag);
  test('orbit persists after release', s.yaw > 0.27 && !s.drag);
  await snap('orbit', 20);
  await key('Home', 'Home', 36);
  await wait(800);
  s = await reportX();
  test('Home resets camera', Math.abs(s.yaw) < 0.013);
  await scene('sand_garden');
  await snap('sand', 30);
  let a = await reportX();
  await point(W * 0.45, H * 0.53);
  a = await reportX();
  data.push(a);
  console.log('sand', a.deposits, a.airborne, a.grains);
  test('strike disturbs grains', a.deposits > 0 && a.touch && a.grains > 15000);
  await snap('trace', 60);
  await wait(1240);
  a = await reportX();
  data.push(a);
  test('mark lingers after strike', a.deposits > 0);
  await wait(2460);
  a = await reportX();
  test('mark clears while paused', a.deposits === 0 && !a.touch && a.airborne === 0);
  await brush(W*.40,H*.52,W*.18,H*.06);
  a=await reportX();data.push(a);
  test('Shift drags leave a trail and keep the camera still',a.deposits>=4&&Math.abs(a.yaw)<.013);
  await snap('sand-stroke',30);
  await key('Home','Home',36);
  await wait(220);
  await click('#play');
  await wait(610);
  a = await reportX();
  await wait(430);
  let b = await reportX();
  data.push(a, b);
  test('media time sets grains in motion', b.time > a.time && b.shift > 0 && a.grains > 15000);
  await click('#play');
  await wait(350);
  await e("state.comfortMotion=true;document.body.classList.add('comfort-motion');requestVisualPreview()");
  await point(W * 0.34, H * 0.48);
  a = await reportX();
  test('still contact with comfort motion', a.marker && !a.touch && !a.airborne);
  await go('standard');
  await wait(350);
  test('release active scene and mouse listener', !(await reportX()).id);
  fs.writeFileSync(path.join(out, 'output.json'), JSON.stringify(data, null, 2));
};

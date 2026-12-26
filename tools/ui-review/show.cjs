'use strict';
const fs = require('node:fs');
const path = require('node:path');
module.exports = async function show({ e, go, test, ok, runJS, send, theme, wait, click, out, call, socket }) {
  const stage = process.env.RIPPLE_REVIEW_TAKE === 'stage',
    visit = stage ? 'stage' : 'immersive';
  const scenes = ['sleeve_exhibit', 'metal_tide', 'sand_garden'];
  const stages = ['longtake', 'glass_type', 'arena_live'];
  const until = async (fn, ms = 3000) => {
    const start = Date.now();
    while (!(await fn())) {
      if (Date.now() - start > ms) return false;
      await wait(55);
    }
    return true;
  };
  await theme('dark', 'liquid');
  await e("setQuality('ultra',false);state.autoHide=false");
  const select = async (id) =>
    await runJS(
      (id, stage) => {
        if (stage) ListeningStudio.set('stageStyle', id);
        else applySceneFromBrowser(id);
      },
      id,
      stage
    );
  await select((stage ? stages : scenes)[0]);
  await go(visit);
  const view = async () => await runJS(() => [innerWidth, innerHeight, audio.duration]);
  const [W, H, T] = await view();
  console.log([W, H, T]);
  const inspect = () =>
    e(
      '(()=>{const {id,frames,scaleCenter,contact,touch,deposits,grains,yaw,tilt,airborne}=ExhibitScenes.inspect();return {id,frames,scaleCenter,contact,touch,deposits,grains,yaw,tilt,airborne}})()'
    );
  const point = async (x, y) => {
    await send('mouseMoved', x, y, 'none');
    await send('mousePressed', x, y);
    await wait(72);
    await send('mouseReleased', x, y);
    await wait(128);
  };
  const dragScene = async (u, v, s, t) => {
    const x = u * W,
      y = v * H,
      dx = s * W,
      dy = t * H;
    await send('mousePressed', x, y);
    for (let i = 1; i <= 24; i++) {
      const p = 0.5 - 0.5 * Math.cos((Math.PI * i) / 24);
      await call('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: x + dx * p,
        y: y + dy * p,
        button: 'left',
        buttons: 1,
      });
      await wait(24);
    }
    await send('mouseReleased', x + dx, y + dy);
    await wait(120);
  };
  await runJS(
    (stage, seconds) => {
      audio.loop = true;
      if (!stage) ListeningPersonalization.set('showCover', false);
      state.lyricTrans = false;
      const lines = ['风把日落写进河流', '芦苇在岸边轻轻点头', '等一盏灯亮起', '我们就顺着光往前走'];
      const part = seconds / lines.length;
      setLyrics(
        lines.map((text, index) => ({
          t: part * index,
          text,
          words: [...text].map((text, i, chars) => ({
            text,
            startTime: part * (index + (0.95 * i) / chars.length),
            endTime: part * (index + (0.95 * (i + 1)) / chars.length),
          })),
        }))
      );
      MusicSpace.seek(0);
    },
    stage,
    T
  );
  await wait(1310);
  if (stage) {
    await e('state.autoHide=true;state.focusHideHintShown=true;noteUserActivity()');
    await click('#play');
    await wait(4360);
    await ok('tools receded', 'state.focusHidden===true&&state.playing');
  }
  const reportFilm = [];
  const movie = await require('./movie.cjs')({
    out,
    call,
    socket,
    maxWidth: 1480,
    maxHeight: 860,
    quality: 93,
  });
  const mark = async (label) => {
    movie.mark(label);
    const stamp = await e(
      '({at:audio.currentTime,playing:state.playing,index:state.lyricIndex,style:performanceStage.dataset.studioStyle,mode:document.body.dataset.playerShell,scene:state.scene})'
    );
    reportFilm.push({ label, ...stamp });
  };
  try {
    if (stage) {
      await mark('电影长镜头');
      await wait(4900);
      await mark('切换玻璃浮雕');
      await select(stages[1]);
      await wait(4520);
      await mark('切换演唱会');
      await select(stages[2]);
      await wait(5500);
      await mark('最后一帧');
      test(
        'render clock and room',
        reportFilm.every((d) => d.mode === 'stage' && d.playing) &&
          reportFilm[2].style === stages[1] &&
          reportFilm[3].style === stages[2]
      );
      await ok(
        'no hidden stale scene',
        'state.focusHidden&&!document.querySelector(".stage-layout-copy,.studio-outgoing-set,.scene-transition-snapshot")'
      );
    } else {
      await mark('封套之外');
      await wait(1010);
      await click('#play');
      await wait(630);
      await mark('拖动画面');
      await dragScene(0.19, 0.41, 0.114, -0.074);
      await wait(1130);
      await mark('翻鳞展厅');
      await select(scenes[1]);
      await wait(1360);
      test('sculpture visible', await until(async () => !!(await inspect()).scaleCenter));
      await mark('轻触金属');
      await point(...(await inspect()).scaleCenter);
      const hit = await inspect();
      console.log('contact', hit.contact, hit.touch);
      test('touch real plate', hit.touch && hit.contact > 0);
      await wait(680);
      await mark('拖动视角');
      await dragScene(0.225, 0.345, 0.147, 0.07);
      await wait(1360);
      await mark('共振沙庭');
      await select(scenes[2]);
      await wait(1440);
      await mark('点砂');
      await point(W * 0.45, H * 0.53);
      const sand = await inspect();
      test('disturb particles', sand.deposits > 0 && sand.grains > 15000);
      await wait(930);
      await mark('划过沙纹');
      await dragScene(0.29, 0.5, 0.273, -0.045);
      await wait(1920);
      await mark('最后一帧');
      await ok(
        'same media and mode',
        "state.current===0&&state.playing&&document.body.dataset.playerShell==='immersive'"
      );
    }
  } finally {
    await movie.stop();
    fs.writeFileSync(path.join(out, 'timeline.json'), JSON.stringify(reportFilm, null, 2));
    console.log(reportFilm.map((a) => [a.label, a.at.toFixed(1), a.index].join(' ')).join(','));
  }
  await e('audio.loop=false;audio.pause()');
};

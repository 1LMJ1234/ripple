'use strict';
const sample = String(require('./afterglow.cjs'));
const tasks = Object.freeze([
  'matrix',
  'stage-auto-ink',
  'panel-typing',
  'pv-editor',
  'set-dissolve',
  'room-light',
  'idle-notice',
  'material-matrix',
  'stage-warm',
  'switch-perf',
  'stage-contact',
  'grounded',
  'lyricfx',
  'fonts',
  'room',
  'spatial',
  'listen-film',
  'ambient',
  'new-scenes',
  'optics',
  'choices',
  'restart-matrix',
  'shortcut-race',
  'journey',
  'cover',
  'cover-fit',
  'cover-motion',
  'motion-prefs',
  'handoff',
  'steps',
  'fieldguide',
  'stagelist',
  'stages',
  'scenery',
  'immersive-paths',
  'exhibit',
  'sleeve',
  'inkbox',
  'curves',
  'compose',
  'reader',
  'deck',
  'deck-memory',
  'preference-return',
  'entrance',
  'frames',
  'desktop',
  'remote',
  'project',
  'queue',
  'queue-edges',
  'finder',
  'workshop',
  'show',
  'spaces',
  'sound',
  'personal',
  'baseline',
  'bar',
  'timestamps',
  'dialogs',
  'layout',
  'native-ui',
  'queue-stress',
]);
async function check(ctx) {
  const { wait, evaluate, capture, key, call, assert, report, importAudio } = ctx;
  const { task } = ctx;
  if (!tasks.includes(task)) throw Error('Unknown interface check');
  report.review = task;
  report.audio = { fixtures: 'Local WAV calibration pair', muted: true };
  const e = evaluate,
    snap = async (name, t = 850) => {
      await wait(t);
      if (!/^[a-zA-Z0-9_-]+$/.test(name)) throw Error('Unexpected screenshot name');
      await capture(name);
    };
  const go = async (target) => {
    await e('ListeningDesign.go("' + target + '")');
    await wait(420);
  };
  const info = async (selectors) =>
    console.log(
      await e(
        '(' +
          function (selectors) {
            return selectors
              .split('|')
              .map((sel) => {
                const el = document.querySelector(sel);
                if (!el) return sel + ' missing';
                const r = el.getBoundingClientRect(),
                  cs = getComputedStyle(el);
                return (
                  sel +
                  ' ' +
                  [r.x, r.y, r.width, r.height].map(Math.round).join(' ') +
                  ' ' +
                  cs.display +
                  ' ' +
                  cs.opacity +
                  ' ' +
                  cs.visibility
                );
              })
              .join('\n');
          } +
          ')(' +
          JSON.stringify(selectors) +
          ')'
      )
    );
  await importAudio();
  await e(
    '(()=>{' +
      sample +
      ';(' +
      function () {
        const a = document.createElement('canvas');
        a.width = a.height = 900;
        const ctx = a.getContext('2d');
        paintSleeve(ctx, 900, 0);
        ctx.fillStyle = '#272624';
        ctx.font = '600 75px SimSun';
        ctx.fillText('日 落 之 后', 60, 130);
        ctx.font = '24px Georgia';
        ctx.fillText('A F T E R G L O W', 62, 178);
        ctx.font = '30px SimSun';
        ctx.fillText('沈 屿', 752, 125);
        const coverUrl = a.toDataURL('image/jpeg', 0.95);
        Object.assign(state.tracks[0], { title: '日落之后', artist: '沈屿', album: '暮色来信', coverUrl });
        Object.assign(state.tracks[1], { title: '潮汐之间', artist: '南弦', album: '海岸线' });
        invalidateLibraryRows();
        selectTrack(0, false);
        renderTrackList();
        applyCover(state.tracks[0]);
        applyAmbientPreset('reeds', { announce: false });
        Appearance.set('light');
        state.autoHide = false;
        setVolume(52);
      } +
      ')()})()'
  );
  await go('standard');
  await wait(680);
  // Selecting the new fixture metadata schedules its own lyric load.
  const deadline = Date.now() + 6500;
  while (!(await e("state.lyricEmptyReason==='pure'"))) {
    if (Date.now() > deadline) throw Error('Pending track match before sample lyrics');
    await wait(30);
  }
  await e(
    "setLyrics(['风把日落写进河流','芦苇在岸边轻轻点头','等一盏灯亮起','我们就顺着光往前走'].map((text,i)=>({text,t:i*6})));"
  );
  const layout = async (name) => {
    await e(
      "document.getElementById('settingsLayout').value='" +
        name +
        "';document.getElementById('settingsLayout').dispatchEvent(new Event('change',{bubbles:true}));"
    );
    await wait(350);
  };

  const test = (name, pass) => assert(pass, name);
  const ok = async (name, expr) => test(name, !!(await e(expr)));
  const runJS = async (fn, ...a) => await e('(' + fn + ')(...' + JSON.stringify(a) + ')');
  const escape = () => key('Escape', 'Escape', 27);
  const press = async (key, code, virtual, modifiers = 0) => {
    const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined;
    const fields = { key, code, windowsVirtualKeyCode: virtual, modifiers };
    await call('Input.dispatchKeyEvent', { type: 'keyDown', ...fields, text, unmodifiedText: text });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', ...fields });
    await wait(160);
  };
  const rect = (sel) =>
    runJS((s) => {
      const b = document.querySelector(s);
      if (!b) throw Error('no ' + s);
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }, sel);
  const send = (type, x, y, button = 'left') =>
    call('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button,
      buttons: type === 'mousePressed' ? 1 : 0,
      clickCount: 1,
    });
  const over = async (s) => {
    const r = await rect(s);
    await send('mouseMoved', r.x + r.w / 2, r.y + r.h / 2, 'none');
    await wait(110);
  };
  const drag = async (sel, f, t) => {
    const r = await rect(sel),
      y = r.y + r.h / 2;
    await send('mousePressed', r.x + f * r.w, y);
    for (let i = 1; i <= 9; i++) {
      await call('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: r.x + (f + ((t - f) * i) / 9) * r.w,
        y,
        button: 'left',
        buttons: 1,
      });
      await wait(18);
    }
    await send('mouseReleased', r.x + t * r.w, y);
    await wait(130);
  };
  const change = async (s, v) =>
    runJS(
      (s, v) => {
        const n = document.querySelector(s);
        if (!n) throw Error('no ' + s);
        n.value = v;
        for (const k of ['input', 'change']) n.dispatchEvent(new Event(k, { bubbles: true }));
      },
      s,
      v
    );
  const page = async (id) => {
    await e('UiLayout.openDestination(' + JSON.stringify(id) + ')');
    await wait(370);
  };
  const home = async () => {
    await e('UiLayout.openHome()');
    await wait(410);
  };
  const close = async () => {
    await e('closePanel()');
    await wait(360);
  };
  const theme = async (t, m) => {
    await runJS(
      (t, m) => {
        Appearance.set(t);
        applyMaterial(m);
      },
      t,
      m
    );
    await wait(350);
  };
  await require('./' + task + '.cjs')({
    ...ctx,
    e,
    snap,
    go,
    info,
    test,
    ok,
    layout,
    runJS,
    escape,
    press,
    rect,
    send,
    over,
    drag,
    change,
    page,
    home,
    close,
    theme,
  });
}
module.exports = check;
module.exports.tasks = tasks;

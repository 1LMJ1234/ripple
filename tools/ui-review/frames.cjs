'use strict';
module.exports = async function frames({ e, test, theme, wait, report, out }) {
  const { attach } = require('./targets.cjs');
  await theme('light', 'liquid');
  let mini;
  async function openWindow() {
    await e('ripple.miniPlayerToggle()');
    mini = await attach(report.port, 'mini-player.html', out);
    await wait(420);
  }
  async function shut() {
    mini.close();
    await e('ripple.miniPlayerToggle()');
    await wait(120);
  }
  const metrics = () =>
    mini.e('({w:innerWidth,h:innerHeight,x:screenX,y:screenY,f:document.documentElement.dataset.form})');
  const sendKey = async (key, code) => {
    for (const type of ['keyDown', 'keyUp'])
      await mini.call('Input.dispatchKeyEvent', {
        type,
        key,
        code: key,
        windowsVirtualKeyCode: code,
        nativeVirtualKeyCode: code,
      });
    await wait(105);
  };
  const boxes = () =>
    mini.e(
      '(' +
        function () {
          const r = (s) => document.querySelector(s).getBoundingClientRect();
          const before = r('#artist'),
            after = r('#toggle'),
            title = r('#title'),
            form = r('#form'),
            seek = r('#seek');
          const intersect = (a, b) =>
            Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.5 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0.5;
          return [
            intersect(before, after),
            intersect(title, form),
            intersect(after, seek),
            intersect(after, r('.art')),
            seek.width < 94,
            document.body.scrollWidth > innerWidth + 1,
            document.body.scrollHeight > innerHeight + 1,
          ];
        } +
        ')()'
    );
  await openWindow();
  try {
    const history = [];
    for (let i = 0; i < 5; i++) {
      const start = await metrics();
      await mini.e('window.mini.frame({width:8,height:8,layout:document.documentElement.dataset.form})');
      await wait(310);
      const bounds = await metrics(),
        flags = await boxes();
      console.log('minimum', bounds, flags);
      await mini.snap('min' + i, 130);
      test(
        'sizing ' + bounds.f,
        flags.every((x) => !x)
      );
      await mini.e(
        'window.mini.frame({width:' +
          Math.round(start.w + 21 + i * 3) +
          ',height:' +
          Math.round(start.h + 15 + i * 2) +
          ',layout:document.documentElement.dataset.form})'
      );
      await wait(360);
      await mini.e('document.getElementById("miniGrip").focus()');
      const a = await metrics();
      await sendKey('ArrowRight', 39);
      await sendKey('ArrowDown', 40);
      await wait(310);
      const b = await metrics();
      test('resize with keys ' + bounds.f, b.w > a.w && b.h > a.h);
      history.push(b);
      await mini.e('document.getElementById("miniGrip").blur()');
      await mini.snap('form' + i, 100);
      if (i < 4) {
        await mini.click('#form', 50);
        console.log(
          'motion',
          await mini.e('document.getAnimations().map(a=>a.effect.target.id||a.effect.target.className)')
        );
        await wait(350);
      }
    }
    await shut();
    await openWindow();
    const matches = (a, b) =>
      a.f === b.f &&
      Math.abs(a.w - b.w) < 2 &&
      Math.abs(a.h - b.h) < 2 &&
      Math.abs(a.x - b.x) < 2 &&
      Math.abs(a.y - b.y) < 2;
    console.log('reopen', history[4], await metrics());
    test('focus bounds restored', matches(history[4], await metrics()));
    await mini.call('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    for (let i = 0; i < 5; i++) {
      await mini.click('#form', 90);
      const next = await metrics();
      console.log('reuse', next);
      test('form restored ' + i, matches(history[i], next));
      test(
        'motion reduction ' + i,
        await mini.e('document.getAnimations().every(a=>a.constructor.name!=="Animation")')
      );
    }
    test('frame renderer clean', !mini.errors.length);
  } finally {
    await shut();
  }
};

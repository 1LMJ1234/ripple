'use strict';
const fs = require('node:fs');
const path = require('node:path');
module.exports = async function inkbox({ e, snap, go, test, runJS, escape, theme, wait, click, out }) {
  const checks = [];
  await theme('dark', 'liquid');
  await e("applyAmbientPreset('dusk_beacon',{announce:false})");
  await go('immersive');
  const record = async (tag) => {
    const o = await runJS((tag) => {
      const info = (n) => {
        const style = getComputedStyle(n),
          r = n.getBoundingClientRect();
        return [
          n.id || n.className,
          style.fontSize,
          style.maxHeight,
          style.marginTop,
          n.style.getPropertyValue('--line-ceiling'),
          r.x,
          r.y,
          r.width,
          r.height,
          n.offsetTop,
          n.clientWidth,
          n.clientHeight,
          n.scrollWidth,
          n.scrollHeight,
        ].map((x) => (typeof x === 'number' ? Math.round(x) : x));
      };
      const line = document.querySelector('#focusLyricMain'),
        h = line.parentElement;
      return {
        tag,
        parts: [h, ...h.children, line.querySelector('.lyric-unit') || line.firstElementChild || line].map(
          info
        ),
        long: h.hasAttribute('data-overlong'),
        safe: SceneViewport.read(state).safeRects.map((r) => [r.x, r.y, r.right, r.bottom].map(Math.round)),
        top: document.elementFromPoint(0.33 * innerWidth, 0.83 * innerHeight)?.id,
      };
    }, tag);
    checks.push(o);
    console.log(tag, JSON.stringify(o.parts[1]), o.long, o.top);
  };
  await record('first');
  await wait(1240);
  await record('rest');
  await snap('rest', 92);
  await e("applyAmbientPreset('dusk_beacon',{announce:false})");
  await wait(470);
  await record('next');
  await click('#duetTuneLyrics');
  await wait(525);
  await record('tune');
  await snap('tune', 25);
  await escape();
  await wait(615);
  await record('return');
  await snap('return', 35);
  await e("document.dispatchEvent(new Event('ripple:player-type'))");
  await wait(350);
  await record('type');
  await snap('type', 35);
  await runJS(() => {
    setLyrics([
      { t: 0, text: '暮色落在海上', trans: 'Evening settles over the sea.' },
      { t: 4, text: '你看得见那盏灯吗' },
    ]);
  });
  await wait(705);
  await record('change');
  await snap('change', 35);
  await e('showSceneOnly(true)');
  await wait(570);
  await escape();
  await wait(620);
  await record('wake');
  await snap('wake', 30);
  fs.writeFileSync(path.join(out, 'caption.json'), JSON.stringify(checks, null, 2));
  test(
    'no transient downscaling',
    checks.every((x) => !x.long && parseFloat(x.parts[1][1]) > parseFloat(x.parts[3][1]))
  );
  test('no stale sizes after navigation', new Set(checks.map((o) => o.parts[1][1])).size === 1);
  test(
    'edges beside short lines are interactive',
    checks.filter((x) => x.tag !== 'tune').every((x) => !x.top?.startsWith('focusLyric'))
  );
};

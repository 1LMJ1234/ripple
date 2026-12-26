'use strict';
const fs = require('node:fs');
module.exports = async function cover({
  e,
  snap,
  go,
  test,
  ok,
  runJS,
  page,
  close,
  theme,
  start,
  stop,
  wait,
  click,
  out,
}) {
  const sizes = [],
    label = () => e('ListeningPersonalization.inspect().standardCover||"old"');
  const sample = async (tag, cap = false, larger = false) => {
    await wait(490);
    const r = await runJS(() => {
      const by = (sel) => document.querySelector(sel),
        box = (sel) => {
          const node = by(sel),
            b = node.getBoundingClientRect(),
            cs = getComputedStyle(node);
          return {
            x: b.x,
            y: b.y,
            w: b.width,
            h: b.height,
            b: b.bottom,
            r: b.right,
            s: +parseFloat(cs.fontSize).toFixed(1),
            extra: node.scrollHeight - node.clientHeight,
          };
        };
      const cover = box('#coverWrap'),
        name = box('.jacket-caption'),
        main = box('#miniLyric'),
        next = box('#miniLyricNext'),
        bar = box('#playerView .transport'),
        tools = by('#playerTuning');
      const qt = tools && !tools.hidden ? box('#playerTuning') : null;
      return {
        w: innerWidth,
        h: innerHeight,
        stack: document.body.hasAttribute('data-player-compact'),
        cover,
        name,
        main,
        next,
        bar,
        qt,
        mode: document.body.dataset.playerShell,
      };
    });
    r.tag = tag;
    sizes.push(r);
    const fit =
      r.cover.b < r.name.y + 0.5 &&
      r.name.b < r.bar.y - 3 &&
      r.next.b < r.bar.y + 0.5 &&
      r.main.b <= r.next.y + 2 &&
      r.main.extra <= 2 &&
      r.main.w > 0 &&
      r.name.w > 0 &&
      r.cover.w === r.cover.h;
    console.log(
      tag,
      [
        r.cover.w,
        r.cover.x,
        r.cover.y,
        r.name.b,
        r.main.x,
        r.main.y,
        r.main.w,
        r.main.h,
        r.main.extra,
        r.next.b,
        r.bar.y,
      ].map(Math.round),
      r.stack,
      fit
    );
    if (cap) await snap(tag, 190);
    test(tag + ' frame fit', fit && (r.stack ? r.name.b < r.main.y + 3 : r.cover.r + 16 < r.main.x));
    return r;
  };
  const changeSize = async (id) => {
    await runJS((n) => ListeningPersonalization.set('standardCover', n), id);
  };
  const hit = async (s, t = 320) => {
    await click(s);
    await wait(t);
  };
  const base = await sample('player', true);
  {
    await changeSize('compact');
    const small = await sample('compact', true);
    await changeSize('large');
    const large = await sample('large', true);
    test('three monotonic sizes', small.cover.w < base.cover.w - 9 && large.cover.w > base.cover.w + 9);
    await changeSize('normal');
  }
  await runJS(() => {
    const t = state.tracks[0];
    t.title = '潮汐退去之前 · 和你在最远的灯塔下等一场不会到来的雨 (录音室版)';
    t.artist = '林夕与海岸线乐团 / 许原 / 余音';
    t.album = '日出前两分钟的故事';
    document.getElementById('trackTitle').textContent = t.title;
    document.getElementById('trackArtist').textContent = t.artist;
    document.getElementById('trackAlbum').textContent = t.album;
    setLyrics(
      ['我把最后一封写给远方的信藏在沿海公路的路灯下等你经过', '我们沿着河堤看雾气一点一点散开', '突然间'].map(
        (text, i) => ({ text, t: i * 3 })
      )
    );
  });
  await theme('dark', 'liquid');
  await sample('length', true);
  {
    await changeSize('large');
    await sample('largeLength', true);
    await changeSize('normal');
  }
  await hit('#duetTuning [data-tool=visual],#duetTuneVisual,#duetTunePicture');
  const before = await sample('quick', true);
  {
    const sel = '#playerTuning [data-tool=cover-compact]';
    await hit(sel);
    const small = await sample('quickSmall', true);
    test('quick changes player', small.cover.w < before.cover.w - 8 && (await label()) === 'compact');
    await hit('#playerTuning [data-tool=undo]');
    test(
      'undo quick',
      (await label()) === 'normal' &&
        (await e("document.querySelector('[data-tool=cover-normal]').getAttribute('aria-pressed')==='true'"))
    );
    await hit('#playerTuning [data-tool=close]');
    await page('visual:#entryLayoutSettings');
    const full = '#entryLayoutSettings [data-pref=standardCover][data-value=compact]';
    await hit(full);
    await snap('preference', 300);
    test('full apply', (await label()) === 'compact');
    await hit('#settingsUndo');
    test('undo in full', (await label()) === 'normal');
    await hit(full);
    await close();
    const after = await sample('fullSmall', true);
    test('size changed in full', after.cover.w < base.cover.w - 9);
    await ok(
      'isolated from immersive',
      "ListeningPersonalization.inspect().coverSize==='normal'&&JSON.parse(localStorage.getItem('ripple-personal-listening-v1')).standardCover==='compact'"
    );
  }
  fs.writeFileSync(require('node:path').join(out, 'sizes.json'), JSON.stringify(sizes));
  {
    await stop();
    await start();
    await wait(710);
    await ok(
      'restart remembered standard cover only',
      "ListeningPersonalization.inspect().standardCover==='compact'&&ListeningPersonalization.inspect().coverSize==='normal'"
    );
    await go('standard');
    await ok(
      'size applied on restart',
      'document.getElementById("coverWrap").getBoundingClientRect().width<' + (base.cover.w - 6)
    );
  }
};

'use strict';

// Measure in the actual element's coordinate space, including an in-progress
// reversal. Frame intervals are diagnostics, never a hardware-dependent gate.
module.exports = async function coverMotion({ runJS, theme, click, over, wait, test, send, rect, escape }) {
  await theme(process.env.RIPPLE_REVIEW_LIGHT ? 'light' : 'dark', 'liquid');
  await wait(690);
  const tool = key => '#playerTuning [data-tool=' + key + ']';
  const watch = () => runJS(() => {
    const sleeve = document.getElementById('coverWrap');
    const frames = window.__sleeveBounds = [];
    const sheet = document.getElementById('playerTuning');
    const source = document.getElementById('sourceLabel');
    const lines = ['miniLyric', 'miniLyricNext'].map(id => document.getElementById(id));
    const credits = Array.from(document.querySelectorAll('#trackTitle, .jacket-caption .track-identity > *'));
    const bounds = document.createRange();
    const overlapping = (a, b) => a.width && b.width && a.bottom > b.top && b.bottom > a.top ?
      Math.max(0, Math.min(a.right,b.right) - Math.max(a.left,b.left)) : 0;
    document.addEventListener('click', () => {
      const start = performance.now();
      function sample() {
        if (frames !== window.__sleeveBounds) return;
        const r = sleeve.getBoundingClientRect();
        const moving = sleeve.getAnimations().find(f => f.id === 'listening-reframe');
        const now = performance.now() - start;
        const style = getComputedStyle(sleeve);
        const scale = parseFloat(style.scale) || 1;
        const src = source.getBoundingClientRect();
        const alpha = Number(getComputedStyle(source).opacity);
        const coverLabel = alpha > .05 ? overlapping(r, src) : 0;
        const box = sheet.getBoundingClientRect();
        let occlusion = 0;
        const visible = box.width && Number(getComputedStyle(sheet).opacity) > .05;
        if (visible) occlusion = overlapping(r, box);
        const obstacles = [r, ...credits.map(node => node.getBoundingClientRect())];
        if (alpha > .05) obstacles.push(src);
        let words = 0;
        for (const line of lines) {
          const text = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
          while (text.nextNode()) {
            if (!text.currentNode.textContent.trim()) continue;
            bounds.selectNodeContents(text.currentNode);
            for (const rect of bounds.getClientRects()) {
              if (visible) occlusion = Math.max(occlusion, overlapping(rect,box));
              for (const area of obstacles) words = Math.max(words, overlapping(rect,area));
            }
          }
        }
        frames.push({
          coverLabel, words, occlusion, panelLeft: box.left,
          labelX: src.x, alpha, progress: moving?.effect.getComputedTiming().progress,
          t: now, x: r.x, y: r.y, w: r.width, h: r.height, scale,
          radius: parseFloat(style.borderTopLeftRadius) * scale,
          moving: Boolean(moving),
        });
        if (now < 720 || (moving && now < 2000)) requestAnimationFrame(sample);
        else window.__sleeveComplete = frames;
      }
      sample();
    }, { once: true, capture: true });
  });
  const finish = () => runJS(() => new Promise(resolve => {
    const deadline = performance.now() + 2500;
    function check() {
      if (window.__sleeveComplete === window.__sleeveBounds || performance.now() >= deadline)
        resolve(window.__sleeveBounds);
      else setTimeout(check, 18);
    }
    check();
  }));
  const measure = async (label, selector) => {
    await over(selector);
    await wait(95);
    await watch();
    await click(selector);
    const frames = await finish();
    const a = frames[0], b = frames.at(-1);
    const lo = Math.min(a.w,b.w), hi = Math.max(a.w,b.w);
    const maxGap = Math.max(...frames.slice(2).map((p,i) => p.t - frames[i+1].t));
    const words = Math.max(...frames.map(p => p.words));
    const coverLabel = Math.max(...frames.map(p => p.coverLabel));
    const occlusion = Math.max(...frames.map(p => p.occlusion));
    console.log(label, JSON.stringify({
      coverLabel, words, occlusion,
      start: a.w, end: b.w, firstCallback: Math.round(frames[1].t),
      maxGap: Math.round(maxGap), samples: frames.length,
    }));
    for (const key of ['coverLabel','words','occlusion']) {
      const hit = frames.filter(p => p[key] >= 1);
      if (hit.length) console.log(key + ' collision', hit.length, hit[0], hit.at(-1));
    }
    test(label + ' source stays clear of jacket', coverLabel < 1);
    test(label + ' words stay clear of sleeve, credits and source', words < 1);
    test(label + ' sheet stays clear of words and jacket', occlusion < 1);
    if (b.moving || b.scale !== 1 || !b.radius) console.log('last', label, b);
    test(label + ' intact and settled', !b.moving && b.scale === 1 &&
      frames.every(p => p.w > 0 && Math.abs(p.w - p.h) < 1 && p.radius > 0));
    test(label + ' no overshoot', frames.every(p => p.w >= lo - 1 && p.w <= hi + 1));
    if (hi - lo > 5) {
      test(label + ' visible travel', frames.some(p => p.moving && p.w > lo + 1 && p.w < hi - 1));
      test(label + ' no enlargement beyond source resolution', frames.every(p => p.scale <= 1.001));
      const last = frames.findLast(p => p.moving);
      test(label + ' continuous landing', Math.abs(last.w - b.w) < 2 && Math.abs(last.radius - b.radius) < 1);
    }
    return { a, b, frames };
  };
  const initial = await measure('lyrics', '#duetTuneLyrics');
  await measure('expand', tool('detail'));
  await measure('collapse', tool('return'));
  const back = await measure('close', tool('close'));
  test('the same jacket after closing', Math.abs(initial.a.w - back.b.w) < 1 &&
    Math.hypot(initial.a.x - back.b.x, initial.a.y - back.b.y) < 1);
  const byFocus = process.env.RIPPLE_REVIEW_LIGHT === 'yes';
  if (byFocus) await runJS(() => document.getElementById('duetTuneVisual').focus({ preventScroll: true }));
  else await over('#duetTuneVisual');
  await wait(195);
  await runJS(() => {
    const scene = SceneRegistry.byId.get(SceneRegistry.currentId()) || SceneRegistry.items[0];
    window.__preview = { open: !playerTuning.hidden, ready: false };
    document.getElementById('duetTuneVisual').addEventListener('click', () => {
      requestAnimationFrame(() => {
        const image = playerTuning.querySelector('.qt-landscape img');
        window.__preview.ready = !!image?.complete && image.naturalWidth > 0 &&
          image.getAttribute('src') === scene.preview &&
          playerTuning.querySelector('.qt-scene-name')?.textContent === scene.name;
      });
    }, { once: true, capture: true });
  });
  await click('#duetTuneVisual');
  await wait(690);
  test((byFocus ? 'focus' : 'pointer') + ' primes the current thumbnail before first paint',
    await runJS(() => !window.__preview.open && window.__preview.ready &&
      document.body.dataset.playerShell === 'standard'));
  const size = await measure('compact', tool('cover-compact'));
  test('compact is smaller', size.b.w < size.a.w);
  const prominent = await measure('large', tool('cover-large'));
  test('large leaves more room for artwork', prominent.b.w > size.a.w);
  await measure('normal', tool('cover-normal'));
  const tap = async selector => {
    const box = await rect(selector);
    await send('mousePressed', box.x + box.w/2, box.y + box.h/2);
    await send('mouseReleased', box.x + box.w/2, box.y + box.h/2);
  };
  await tap(tool('cover-compact'));
  await wait(105);
  await watch();
  await tap(tool('cover-normal'));
  const reversal = await finish();
  const start = reversal[0], final = reversal.at(-1);
  const first = reversal.find(p => p.moving);
  console.log('reverse', start.w, first?.w, final.w);
  test('interruption resumes the visible sleeve', !!first && Math.abs(first.w - start.w) < 3);
  test('interruption settles with the intended preference', !final.moving && Math.abs(final.w - size.a.w) < 1 &&
    await runJS(() => ListeningPersonalization.inspect().standardCover === 'normal'));
  const switched = await measure('switch in place', '#duetTuneLyrics');
  test('toolbar changes only the contents of the open sheet',
    switched.frames.every(p => Math.abs(p.panelLeft - switched.a.panelLeft) < 1) &&
    await runJS(() => playerTuning.dataset.page === 'lyrics'));
  await click(tool('side'));
  await wait(560);
  await measure('close on left', tool('close'));
  await measure('open on left', '#duetTuneVisual');
  test('opens from the chosen side', await runJS(() => !playerTuning.hidden && playerTuning.dataset.side === 'left'));

  // Interrupt the actual opening from the keyboard. A stale close callback
  // would otherwise leave the editor inert when immediately opened again.
  await click(tool('close'));
  await wait(460);
  await watch();
  await tap('#duetTuneLyrics');
  await wait(95);
  await escape();
  const interrupted = await finish();
  const stopped = interrupted.at(-1);
  test('Esc reverses the open sheet and returns the sleeve',
    Math.abs(stopped.x - initial.a.x) < 1 && Math.abs(stopped.w - initial.a.w) < 1 &&
    await runJS(() => playerTuning.hidden && !playerTuning.inert && !playerTuning.hasAttribute('data-leaving')));
  await tap('#duetTuneLyrics');
  await wait(160);
  await escape();
  await tap('#duetTuneVisual');
  await wait(590);
  test('reverse the exit without hiding the new controls',
    await runJS(() => !playerTuning.hidden && !playerTuning.inert &&
      playerTuning.dataset.page === 'visual' && playerTuning.querySelector('[data-tool=cover-large]') !== null));

  if (process.env.RIPPLE_REVIEW_LONG) {
    await runJS(() => {
      setLyrics([
        {text:'墨蓝色的晚风一路越过海和远处那些微微发亮的山峦穿过纸上的森林留下叶脉', t:0},
        {text:'听见窗外雨滴落下', t:8},
      ]);
      ListeningStudio.quickWrite('size', 140);
    });
    await wait(500);
    await click(tool('cover-large'));
    await wait(650);
    await measure('wrapped lyrics from left', tool('close'));
    await measure('wrapped lyrics to left', '#duetTuneVisual');
    await click(tool('side'));
    await wait(550);
    await measure('wrapped lyrics from right', tool('close'));
    await measure('wrapped lyrics to right', '#duetTuneVisual');
  }
};

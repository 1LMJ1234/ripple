'use strict';
module.exports = async function stagelist({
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
  over,
  page,
  close,
  theme,
  wait,
  click,
  call,
}) {
  const p = '#stageLibrary ',
    grid = p + '.stage-browser-grid',
    pick = (id) => p + 'button[data-style=' + id + ']',
    cmd = (id) => p + '[data-stage-action=' + id + ']',
    search = p + 'input.stage-search';
  const live = async (scope, button, box) => {
    await wait(370);
    const res = await runJS(
      (scope, button, box) => {
        const el = document.querySelector(scope + ' .stage-view-frame'),
          rect = (node) => {
            const r = node.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height].map((x) => Math.round(x));
          };
        if (!el) return { error: 'missing frame' };
        const art = rect(document.querySelector(button + ' ' + box)),
          over = rect(el.parentElement);
        const reused = !window.__oldFrame || window.__oldFrame === el.contentDocument;
        window.__oldFrame = el.contentDocument;
        return {
          reused,
          visible: getComputedStyle(el).visibility,
          active: el.parentNode.querySelector('.stage-view-note').hidden,
          count: document.querySelectorAll(scope + ' .stage-view-frame').length,
          art,
          over,
          max: Math.max(...art.map((x, i) => Math.abs(x - over[i]))),
        };
      },
      scope,
      button,
      box
    );
    console.log(res);
    test(
      'exact placement of single running surface',
      res.visible === 'visible' && res.active && res.count === 1 && res.max < 3
    );
    test('no reload between cards', res.reused);
  };
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', process.env.RIPPLE_REVIEW_MAT || 'liquid');
  if (!process.env.RIPPLE_REVIEW_LAYOUT) {
    await click('#duetTuneLyrics');
    await wait(350);
    await click('#playerTuning [data-tool=stage]');
    await wait(420);
    for (const i of [1, 2, 3]) {
      const b = '#playerTuning .qt-grid .qt-stage:nth-child(' + i + ')';
      await over(b);
      await live('#playerTuning', b, '.qt-art');
      if (i === 2) await snap('quick', 180);
    }
    await e('window.__oldFrame=null;PlayerTuning.close()');
    await wait(390);
  }
  await go('stage');
  await e("ListeningStudio.set('stageStyle','longtake')");
  await wait(380);
  await page('listening:#stageLibrary');
  if (process.env.RIPPLE_REVIEW_LAYOUT) await layout(process.env.RIPPLE_REVIEW_LAYOUT);
  await snap('list', 350);
  await info(grid + '|' + search + '|' + p + '.stage-commands|' + p + '.stage-categories');
  await ok('all 59', "document.querySelectorAll('.stage-browser-grid [data-style]:not([hidden])').length===59");
  await over(pick('darkroom'));
  await live(grid, pick('darkroom'), '.stage-print');
  await over(pick('facade'));
  await live(grid, pick('facade'), '.stage-print');
  await snap('hover', 170);
  await ok('hover does not commit', "ListeningStudio.quickRead().style==='longtake'");
  await over(search);
  await wait(525);
  await e('window.__oldFrame=null');
  await ok('no abandoned view', "!document.querySelector('#stageLibrary .stage-view-frame')");
  await click(search);
  await call('Input.insertText', { text: '玻璃 浮雕' });
  await wait(220);
  await ok(
    'search',
    "GalleryGrid.cells(document.querySelector('.stage-browser-grid')).map(b=>b.dataset.style).join('')==='glass_type'"
  );
  await ok(
    'only one visible card',
    "Array.from(document.querySelectorAll('.stage-browser-grid [data-style]')).filter(n=>!!n.getClientRects().length).length===1"
  );
  await press('ArrowDown', 'ArrowDown', 40);
  await live(grid, pick('glass_type'), '.stage-print');
  await snap('search', 240);
  await ok('down into one result', "document.activeElement.dataset.style==='glass_type'");
  await press('Enter', 'Enter', 13);
  await wait(370);
  await snap('chosen', 200);
  await ok(
    'select in place',
    "ListeningStudio.quickRead().style==='glass_type' && !document.querySelector('#stageLibrary [data-stage-action=revert]').hidden"
  );
  await click(cmd('revert'));
  await wait(260);
  await ok('select undo', "ListeningStudio.quickRead().style==='longtake'");
  await click(cmd('comparison'));
  await snap('compare', 820);
  await ok(
    'candidate in comparison',
    "Array.from(document.querySelectorAll('#stageLibrary select.stage-choice'),n=>n.value).join(',')==='longtake,glass_type'"
  );
  await escape();
  await wait(435);
  await ok(
    'returns with query',
    "!document.querySelector('#stageLibrary .stage-comparison')&&document.querySelector('.stage-search').value==='玻璃 浮雕'&&document.querySelector('#effectPanel').classList.contains('open')"
  );
  await click(cmd('locate'));
  await wait(350);
  await ok(
    'locate and clear filters',
    "document.activeElement.dataset.style==='longtake' && !document.querySelector('.stage-search').value"
  );
  await click(p + '[data-stage-group=intimate]');
  await snap('limited', 220);
  await ok(
    'only targeted group in paint',
    "Array.from(document.querySelectorAll('.stage-browser-grid [data-style]')).filter(n=>!!n.getClientRects().length).every(n=>StageCatalog.find(n.dataset.style).group==='intimate')"
  );
  await click(cmd('edit'));
  await snap('detail', 500);
  await escape();
  await wait(395);
  await ok(
    'back to group',
    "document.querySelector('.stage-categories [aria-pressed=true]').dataset.stageGroup==='intimate'&&!document.querySelector('#stageLibrary .stage-detail')"
  );
  await click(p + '[data-stage-group=all]');
  await runJS(() => document.querySelector('.stage-browser-grid button').focus());
  await press('End', 'End', 35);
  await snap('last', 600);
  await ok('last stage', "document.activeElement.dataset.style==='chat'");
  await close();
  await ok('unmount clean', "document.querySelector('#stageLibrary').childElementCount===0");
};

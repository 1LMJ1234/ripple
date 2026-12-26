'use strict';
module.exports = async function compose({
  e,
  snap,
  go,
  info,
  test,
  ok,
  layout,
  runJS,
  drag,
  change,
  close,
  theme,
  wait,
  click,
}) {
  const open = async (what) => {
    await runJS((n) => ListeningStudio.openMenu(n, true), what);
    await wait(550);
  };
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', process.env.RIPPLE_REVIEW_MAT || 'liquid');
  const proof = '.lyric-composer .composition-proof',
    showProof = async (name) => {
      await info(
        '.lyric-composer|.composition-lead|#layout-size|.lyric-composer .composition-proof|#settingsPreviewToggle|#studioMenu|#studioSettings'
      );
      const toggle = '#settingsPreviewToggle';
      if (await e("document.querySelector('#settingsPreviewToggle').getAttribute('aria-expanded')!=='true'")) {
        await snap(name + '-compact', 130);
        await click(toggle);
        await wait(200);
      }
      await ok(
        name + ' proof on current line',
        "document.querySelector('.lyric-composer .proof-now')?.textContent===ListeningStudio.previewLine().text&&document.querySelector('.lyric-composer .composition-proof').getClientRects().length>0"
      );
      await ok('no duplicate', '!document.querySelector("#settingsPreview").getClientRects().length');
    };
  const field = (k) => '.lyric-composer [data-layout-key=' + k + ']',
    select = (k, v) => field(k) + ' [data-value=' + v + ']';
  await open('歌词排布');
  if (process.env.RIPPLE_REVIEW_LAYOUT) await layout(process.env.RIPPLE_REVIEW_LAYOUT);
  await showProof('original');
  await snap('original', 280);
  await e("window.__range=document.querySelector('#layout-size');EditSession.clear()");
  await drag('#layout-size', 0.33, 0.76);
  await ok(
    'field survives drag and changes shared',
    "window.__range===document.querySelector('#layout-size')&&ListeningStudio.quickRead().size>=128&&window.__range.value===document.querySelector('#modeLyricSize').value"
  );
  await click('#settingsUndo');
  await ok('one gesture one undo', "ListeningStudio.quickRead().size===100 && window.__range.value==='100'");
  await click('.layout-scope');
  await change('#layout-size', 140);
  await change('#layout-weight', '700');
  await click(select('hierarchy', 'focus'));
  await ok(
    'profile',
    "ListeningStudio.quickRead().size===140 && ListeningStudio.quickRead().local.type && ListeningStudio.quickRead().hierarchy==='focus'&&ListeningStudio.quickRead().weight===700"
  );
  await snap('focused', 180);
  await click(proof + ' .proof-compare');
  await wait(120);
  await ok(
    'proof original no commit',
    "ListeningStudio.quickRead().size===140 && document.querySelector('.lyric-composer .proof-lines').style.getPropertyValue('--preview-size')==='1'"
  );
  await snap('compare', 120);
  await click(proof + ' .proof-compare');
  await wait(150);
  await click(select('light', 'still'));
  await ok('selected light', "ListeningStudio.browseLight()==='still'");
  await click(select('backdrop', 'off'));
  await ok('disabled backdrop', "ListeningStudio.browseLight()==='off'");
  const translated = await e('!!state.lyricTrans');
  await click(field('translation'));
  await wait(190);
  test('translation', (await e('!!state.lyricTrans')) !== translated);
  await click('#settingsUndo');
  await wait(140);
  test('translation undo', (await e('!!state.lyricTrans')) === translated);
  await click('.layout-scope');
  await ok('restore global', 'ListeningStudio.quickRead().size===100');
  await click('.layout-scope');
  await open('歌词字体');
  await snap('fonts', 250);
  await ok(
    'font proof reflects layout',
    "document.querySelector('.lyric-font-setting .proof-lines').style.getPropertyValue('--preview-size')==='1.4'"
  );
  await close();
  await go('lyrics');
  await open('歌词排布');
  await showProof('reading');
  await click(select('alignment', 'left'));
  await change('#layout-lineSpace', 127);
  await snap('reading', 220);
  await ok(
    'reading editable alignment and leading',
    "ListeningStudio.quickRead().alignment==='left'&&ListeningStudio.quickRead().lineSpace===127"
  );
  await click('[data-menu-key="option-阅读版式"]');
  await wait(320);
  await snap('layouts', 170);
  await ok(
    'reading choices preserved',
    "document.querySelectorAll('.reading-layout-options [data-layout]').length===18"
  );
  for (const mode of ['stage', 'immersive', 'vinyl', 'collage', 'standard']) {
    await close();
    await go(mode);
    await open('歌词排布');
    await snap(mode, 150);
    console.log(
      mode,
      await e(
        "[ListeningStudio.quickRead().id,document.querySelector('#studioMenu').dataset.path,ListeningStudio.quickRead().size]"
      )
    );
  }
  await ok(
    'local value preserved on return',
    'ListeningStudio.quickRead().size===140 && ListeningStudio.quickRead().local.type'
  );
};

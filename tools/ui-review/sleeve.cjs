'use strict';
module.exports = async function sleeve({
  e,
  call,
  go,
  test,
  ok,
  snap,
  wait,
  click,
  rect,
  escape,
  theme,
  runJS,
}) {
  await theme('dark', 'liquid');
  await go('vinyl');
  await wait(1350);
  const selector = '#recordShelf .sleeve:nth-of-type(2)';
  const current = await e('state.current');
  const point = async (ref) => {
    const r = await rect(ref);
    return { x: r.x + r.w * 0.5, y: r.y + r.h * 0.38 };
  };
  const mouse = async (type, pt) => {
    await call('Input.dispatchMouseEvent', {
      type,
      ...pt,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: type === 'mouseMoved' ? 0 : 1,
    });
  };
  const clean =
    "!RecordRoom.inspect().dragging&&!document.getElementById('recordGhost')&&!document.querySelector('#vinylRoom:is(.record-dragging,.drop-ready)')";
  const deck = await point('#turntableSurface');
  const from = await point(selector);
  const near = { x: from.x + 13, y: from.y };
  const head = await point('#vinylTitle');
  await mouse('mousePressed', from);
  await mouse('mouseMoved', deck);
  await wait(240);
  await snap('target', 80);
  const acquired = await e(
    "!!document.querySelector('#vinylRoom.drop-ready')&&!!document.getElementById('recordGhost')"
  );
  await mouse('mouseReleased', head);
  await wait(210);
  test('a fast drag enters the deck on its first move', acquired);
  await ok('release coordinates decide the drop', clean + '&&state.current===' + current + '&&audio.paused');
  await mouse('mousePressed', from);
  await mouse('mouseMoved', near);
  await mouse('mouseMoved', deck);
  await escape();
  await mouse('mouseReleased', deck);
  await wait(170);
  await ok('escape cancels and releases capture', clean + '&&state.current===' + current + '&&audio.paused');
  await click(selector);
  await wait(400);
  await ok('next click still selects the sleeve', "!document.getElementById('pickedRecord').hidden");
  await escape();
  await wait(440);
  if (await e("RecordPlayer3D.mode==='3d'")) {
    await click('#deckView2d');
    await wait(970);
  }
  const flat = await point('#turntableSurface');
  await mouse('mousePressed', await point(selector));
  await mouse('mouseMoved', flat);
  await wait(210);
  await snap('drawing', 70);
  await ok('flat rendering uses same target', "!!document.querySelector('#vinylRoom.drop-ready')");
  await mouse('mouseReleased', flat);
  await wait(1260);
  await ok(
    'drop committed once',
    clean + "&&state.current===1&&!audio.paused&&document.querySelector('#pickedRecord').hidden"
  );
  await snap('result', 220);

  // Hold only the initial selection's background match. Saving local lyrics
  // and coming back to this same file must invalidate that old callback.
  const restored = await runJS(async () => {
    const song = state.tracks[0];
    let pending;
    const idle = window.requestIdleCallback;
    window.requestIdleCallback = (callback, options) => {
      if (!pending && options?.timeout === 3500) {
        pending = callback;
        return 0;
      }
      return idle.call(window, callback, options);
    };
    try {
      selectTrack(0, false, { deferEnrichment: true });
    } finally {
      window.requestIdleCallback = idle;
    }
    if (!pending) throw Error('No local deferred match to test');
    const saved = await ripple.cacheSet('offline', 'manual-lyric:' + song.id, {
      lrc: '[00:00.00]海面映着一盏灯\n[00:04.00]沿小径向前',
      source: 'manual',
    });
    if (!saved) throw Error('Failed to save fixture');
    await loadTrackLyrics(song);
    const lines = state.lyrics;
    const revision = state.lyricToken;
    pending();
    return state.lyrics === lines && lines[0]?.text === '海面映着一盏灯' && state.lyricToken === revision;
  });
  test('a late idle match cannot clear newly saved words for the same song', restored);
  await wait(250);
  await ok(
    'the current line stays visible',
    "!$('#deckLyric').hidden&&$('#deckLyric').textContent.includes('海面映着一盏灯')"
  );
};

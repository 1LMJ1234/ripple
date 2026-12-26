'use strict';
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function coverFit({ runJS, theme, click, wait, test, snap, out }) {
  await runJS(() => {
    state.lyricTrans = true;
    setLyrics([
      {
        text: '我把最后一封写给远方的信藏在沿海公路的路灯下等你经过，晚风把白色的信封吹过了海岸',
        trans: '沿着慢慢褪去的潮水，回到那一年的夏天。',
        t: 0,
      },
      { text: '当你沿着河堤向北看，雾气正一点一点散开', t: 5 },
    ]);
    ListeningStudio.quickWrite('size', 140);
  });
  await theme('light', 'liquid');
  await click('#duetTuneLyrics');
  await wait(400);
  await click('#playerTuning [data-tool=pin]');
  const samples = [];
  for (const side of ['right', 'left']) {
    if (side === 'left') await click('#playerTuning [data-tool=side]');
    await wait(460);
    for (const size of ['normal', 'compact', 'large']) {
      await runJS((value) => ListeningPersonalization.set('standardCover', value), size);
      await wait(620);
      const tag = side + '-' + size;
      const metrics = await runJS(() => {
        const box = (sel) => {
          const el = document.querySelector(sel);
          const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
          return { left, right, top, bottom, width, height, overflow: el.scrollHeight - el.clientHeight };
        };
        const panel = document.querySelector('#playerTuning');
        return {
          pin: panel.hasAttribute('data-fixed'),
          side: panel.dataset.side,
          size: ListeningPersonalization.inspect().standardCover,
          lyrics: ListeningStudio.quickRead().size,
          panel: box('#playerTuning'),
          cover: box('#coverWrap'),
          title: box('.jacket-caption'),
          line: box('#miniLyric > .studio-line'),
          translation: box('#miniLyric > .ml-trans'),
          next: box('#miniLyricNext'),
          dock: box('#playerView .transport'),
        };
      });
      samples.push(metrics);
      fs.writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(samples, null, 2));
      const { panel, cover, title, line, translation, next, dock } = metrics;
      const visible = [cover, title, line, translation, next];
      const separate = (a, b) =>
        Math.min(a.right, b.right) <= Math.max(a.left, b.left) + 1 ||
        Math.min(a.bottom, b.bottom) <= Math.max(a.top, b.top) + 1;
      await snap(tag, 150);
      test(
        tag + ' pinned with enlarged lyrics',
        metrics.pin && metrics.side === side && metrics.size === size && metrics.lyrics === 140
      );
      test(
        tag + ' square artwork above title',
        Math.abs(cover.width - cover.height) < 1 && title.top >= cover.bottom - 1
      );
      test(
        tag + ' no lyric clipping',
        line.overflow <= 2 && line.bottom <= translation.top + 1 && translation.bottom <= next.top + 1
      );
      test(tag + ' no collision with artwork', separate(cover, line) && separate(title, line));
      test(
        tag + ' clear of fixed controls',
        visible.every((b) => b.width > 0 && b.height > 0 && separate(b, panel) && b.bottom <= dock.top - 3)
      );
    }
  }
};

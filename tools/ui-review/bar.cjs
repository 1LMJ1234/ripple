'use strict';
const fs = require('node:fs');
const path = require('node:path');
module.exports = async function bar({ e, snap, go, test, runJS, escape, theme, wait, click, out }) {
  const log = [];
  const measure = async (tag) => {
    const report = await runJS((tag) => {
      const sel = (s) => document.querySelector(s),
        rect = (el) => el?.getBoundingClientRect();
      const shown = (el) =>
        el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
        rect(el).width > 0 &&
        rect(el).height > 0;
      const data = (el) => {
        const box = rect(el),
          s = getComputedStyle(el);
        return {
          id: el.id || el.classList[0],
          left: Math.round(box.x),
          top: Math.round(box.y),
          w: Math.round(box.width),
          h: Math.round(box.height),
          bg: s.backgroundColor,
          edge: s.borderRadius,
          filter: s.backdropFilter,
          display: s.display,
          align: s.justifyContent,
          gap: s.gap,
          extra: el.scrollWidth - el.clientWidth,
        };
      };
      const nodes = Array.from(
        document.querySelectorAll(
          '.titlebar,#duetNav,#duetModes,#duetModes button,.room-toolbar,.header-actions,.header-actions button,.room-toolbar button,.transport,.timeline-row,.controls-row,.transport-cluster,.transport .control,.volume-control,#volumeMute,#seek,#volume,#play,.window-controls,#transportMore,#transportPalette,#transportOrder,#mainNavigation,#mainNavigation button'
        )
      )
        .filter(shown)
        .map(data);
      const bar = rect(sel('.transport')),
        play = rect(sel('#play'));
      return {
        tag,
        nodes,
        ghost: !!sel('#deckOptions,.deck-console,#deckSound,#deckPrimary'),
        centre: Math.round(play.x + play.width * 0.5 - bar.x - bar.width * 0.5),
      };
    }, tag);
    log.push(report);
    test(tag + ' uses the shared transport', !report.ghost);
    test(tag + ' keeps play centered', Math.abs(report.centre) <= 1);
    await snap(tag, 165);
    fs.writeFileSync(path.join(out, 'toolbar.json'), JSON.stringify(log, null, 1));
  };
  const tap = async (s) => {
    await click(s);
    await wait(420);
  };
  await theme('light', 'liquid');
  await measure('player');
  await tap('#duetNav');
  await measure('nav');
  await tap('#duetNav');
  await tap('#transportMore');
  await measure('more');
  await tap('#customizeTransport');
  await measure('order');
  await escape();
  await wait(440);
  await theme('dark', 'liquid');
  await e("applyAmbientPreset('dusk_beacon',{announce:false})");
  for (const m of ['immersive', 'stage', 'vinyl', 'lyrics', 'collage']) {
    await go(m);
    await wait(m === 'vinyl' ? 1340 : 530);
    await measure(m);
  }
};

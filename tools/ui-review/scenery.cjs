'use strict';
module.exports = async function scenery({ e, snap, go, test, runJS, theme, wait, out }) {
  const fs = require('node:fs'),
    path = require('node:path');
  const list = process.env.RIPPLE_REVIEW_SCENES?.split(',');
  const hold = Number(process.env.RIPPLE_REVIEW_HOLD) || 900;
  const ids = await e('SceneRegistry.items.map(s=>s.id)');
  console.log('catalog', ids.join(','));
  test('38 scenes with stable identities', ids.length === 38 && new Set(ids).size === 38);
  await theme(process.env.RIPPLE_REVIEW_LIGHT ? 'light' : 'dark', process.env.RIPPLE_REVIEW_FINISH || 'liquid');
  await go('immersive');
  if (process.env.RIPPLE_REVIEW_ULTRA) await e("setQuality('ultra',false);state.qualityLevel=2");
  if (process.env.RIPPLE_REVIEW_LARGE) {
    await e(
      "setLyrics([{text:'从街角一直走到深蓝色的港湾，等晚霞把最后一班渡船送到对岸',t:0,trans:'The last ferry meets the evening light'},{text:'芦苇在岸边轻轻点头',t:6.3}]);ListeningStudio.quickWrite('size',140)"
    );
  }
  await e('MusicSpace.seek(2.34);state.autoHide=false');
  const results = [];
  const all = list || ['sleeve_exhibit', 'metal_tide', 'sand_garden', ...ids.filter((i) => !Exhibits(i))];
  function Exhibits(id) {
    return ['sleeve_exhibit', 'metal_tide', 'sand_garden'].includes(id);
  }
  test(
    'selected scenes exist',
    all.every((id) => ids.includes(id))
  );
  for (const id of all) {
    const stamp = Date.now();
    await runJS((v) => {
      applySceneFromBrowser(v);
    }, id);
    await wait(hold);
    const data = await runJS(
      async (id, focus) => {
        const item = SceneRegistry.byId.get(id),
          src = performance.now();
        if (focus) setFocusHidden(true);
        const ready = () =>
          SceneRegistry.currentId() === id &&
          (!NarrativeScenes.supported(id) || NarrativeScenes.frameReady(id)) &&
          (!ImmersiveScenes.supported(id) || ImmersiveScenes.inspect()?.id === id) &&
          !SceneTransitions.status().snapshot &&
          !SceneTransitions.status().stageWaiting;
        while (!ready() && performance.now() - src < 5400) await new Promise((r) => setTimeout(r, 80));
        const box = (n) => {
          const { x, y, width, height } = n.getBoundingClientRect();
          return [x, y, width, height].map(Math.round);
        };
        const visible = (n) =>
          n?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && n.offsetWidth > 0;
        const surfaces = [...document.querySelectorAll('canvas')]
          .filter((n) => visible(n) && n.clientWidth > innerWidth * 0.75)
          .map((n) => [n.id || n.className || n.parentElement?.className, box(n), [n.width, n.height]]);
        const text = (n) => {
          if (!visible(n)) return null;
          const r = new Range();
          r.selectNodeContents(n);
          return [box(n), box(r), n.scrollWidth - n.clientWidth, n.scrollHeight - n.clientHeight];
        };
        return {
          id,
          renderer: item.renderer,
          mode: document.body.dataset.playerShell,
          active: SceneRegistry.currentId(),
          ready: ready(),
          layout: [innerWidth, innerHeight, devicePixelRatio],
          surfaces,
          ink: text(document.querySelector('#focusLyricMain')),
          next: text(document.querySelector('#focusLyricNext')),
          face: text(document.querySelector('#sleeveTarget')),
          bar: box(document.querySelector('.transport')),
          immersive: ImmersiveScenes.supported(id) ? ImmersiveScenes.inspect() : null,
          exhibit: ExhibitScenes.supported(id) ? ExhibitScenes.inspect() : null,
          renderError: NarrativeScenes.supported(id) ? NarrativeScenes.inspect().error : null,
          verse: window.SceneVerse?.inspect?.(),
          quality: state.qualityLevel,
        };
      },
      id,
      !!process.env.RIPPLE_REVIEW_FOCUS
    );
    if (data.exhibit) delete data.exhibit.track;
    if (process.env.RIPPLE_REVIEW_THUMBNAILS && data.ready) {
      const picture = await runJS(() => {
        const source = document.querySelector('#visualizer');
        const plate = document.createElement('canvas');
        plate.width = 360;
        plate.height = 225;
        const c = plate.getContext('2d', { alpha: false });
        c.imageSmoothingQuality = 'high';
        c.fillStyle = '#151927';
        c.fillRect(0, 0, 360, 225);
        const scale = Math.max(360 / source.width, 225 / source.height);
        const w = source.width * scale, h = source.height * scale;
        c.drawImage(source, (360 - w) / 2, (225 - h) / 2, w, h);
        return plate.toDataURL('image/png');
      });
      fs.writeFileSync(path.join(out, id + '-art.png'), Buffer.from(picture.split(',')[1], 'base64'));
    }
    results.push({ ...data, elapsed: Date.now() - stamp });
    await snap(id, 170);
    console.log(
      data.ready ? 'OK' : 'REVIEW',
      id,
      data.mode,
      data.surfaces.map((x) => x[0]),
      data.ink?.[1],
      Date.now() - stamp
    );
    fs.writeFileSync(path.join(out, 'scenes.json'), JSON.stringify(results, null, 2));
  }
  test(
    'each renderer presented requested scene',
    results.every((r) => r.ready && r.mode === 'immersive' && !r.renderError && (!r.exhibit || r.exhibit.frames > 0))
  );
};

'use strict';
module.exports = async function stages({ e, snap, go, test, runJS, theme, wait, click, out }) {
  const fs = require('node:fs'),
    path = require('node:path');
  const long = '从街角一直走到深蓝色的港湾，等晚霞把最后一班渡船送到对岸';
  const text = process.env.RIPPLE_REVIEW_NORMAL ? '风把日落写进河流' : long;
  const size = process.env.RIPPLE_REVIEW_NORMAL ? 100 : 140;
  const token = process.env.RIPPLE_REVIEW_STAGE_LIST || '';
  const pinned = process.env.RIPPLE_REVIEW_DOCK === 'yes',
    dockLeft = process.env.RIPPLE_REVIEW_LEFT === 'yes',
    focus = process.env.RIPPLE_REVIEW_FOCUS === 'yes';
  await theme(process.env.RIPPLE_REVIEW_LIGHT ? 'light' : 'dark', 'liquid');
  await e("ListeningStudio.set('stageStyle','glass_type')");
  await go('stage');
  await runJS(
    (txt, n, focus) => {
      state.autoHide = false;
      state.lyricTrans = true;
      const words = [...txt].map((text, i) => ({
        text,
        startTime: (i * 5.7) / txt.length,
        endTime: ((i + 1) * 5.7) / txt.length,
      }));
      setLyrics([
        { text: txt, t: 0, words, trans: 'Where the last ferry meets the evening light' },
        { text: '芦苇在岸边轻轻点头', t: 6, trans: 'A breath of wind' },
        { text: '等一盏灯亮起', t: 9 },
        { text: '我们就顺着光往前走', t: 12 },
        { text: '岸上的旧时光', t: 16 },
      ]);
      MusicSpace.seek(2.43);
      ListeningStudio.quickWrite('size', n);
      if (focus) document.body.classList.add('focus-hide');
    },
    text,
    size,
    focus
  );
  await wait(620);
  test('stage to requested type size', (await e('ListeningStudio.quickRead().size')) === size);
  if (pinned) {
    await click('#duetTuneLyrics');
    await wait(320);
    await click('#playerTuning [data-tool=pin]');
    await wait(420);
    if (dockLeft) {
      await click('#playerTuning [data-tool=side]');
      await wait(390);
    }
  }
  if (pinned) {
    const toggle = '#playerTuning .qt-disclosure';
    const compact = await e("document.querySelector('#playerTuning .qt-disclosure').getAttribute('aria-expanded')==='false'");
    if (compact) {
      const h = await e("document.querySelector('.qt-proof').offsetHeight");
      await click(toggle);await wait(140);
      const expanded = await e("({h:document.querySelector('.qt-proof').offsetHeight,w:document.querySelector('.qt-verse').clientWidth,full:document.querySelector('.qt-verse').scrollWidth,visible:!document.querySelector('.qt-proof').hasAttribute('data-compact')})");
      test('expand shows full-size proof without horizontal truncation',expanded.visible && expanded.h >= h && expanded.full <= expanded.w + 1);
      await click(toggle);await wait(120);
      test('fold restores proof position',await e("document.querySelector('.qt-proof').hasAttribute('data-compact')"));
    }
    const proof = await runJS(() => {
      const node = document.querySelector('#playerTuning .qt-verse');
      const cue = ListeningStudio.previewLine();
      return {
        text: node?.textContent,
        words: cue.words?.length,
        sourceEnd: state.lyrics[0].words.at(-1).endTime,
        sampleEnd: cue.words?.at(-1).endTime,
        groups: [...node.querySelectorAll('.lyric-phrase')].map((group) => group.textContent),
        overflow: node.scrollWidth - node.clientWidth,
      };
    });
    test('pinned preview follows the current line', proof.text === text && proof.overflow <= 1);
    test(
      'preview has its own clock and retains every timed unit',
      proof.words === [...text].length && proof.sampleEnd < 2.8 && Math.abs(proof.sourceEnd - 5.7) < 0.001
    );
    if (text === long) {
      test(
        'preview groups complete words, including punctuation',
        ['深蓝色', '港湾，', '最后'].every((word) => proof.groups.some((group) => group.includes(word)))
      );
    }
  }
  const stages = await e('StageCatalog.stages.map(i=>i.id)');
  test('retained stage collection', stages.length === 59 && new Set(stages).size === 59);
  const ids = token ? token.split(',') : stages,
    results = [];
  test(
    'selected stages exist',
    ids.every((id) => stages.includes(id))
  );
  for (const id of ids) {
    await runJS((value) => {
      ListeningStudio.set('stageStyle', value);
    }, id);
    await wait(Number(process.env.RIPPLE_REVIEW_HOLD) || 795);
    if (focus) await e('document.body.classList.add("focus-hide")');
    const okView = await runJS(async (id) => {
      const begin = performance.now(),
        ready = () =>
          (!NarrativeScenes.supported(id) || NarrativeScenes.frameReady(id)) &&
          !document.querySelector('.stage-layout-copy,.studio-outgoing-set,.scene-transition-snapshot') &&
          !document
            .getAnimations()
            .some((a) => a.effect?.target?.id === 'visualizer' && a.playState === 'running');
      while (!ready() && performance.now() - begin < 8200) await new Promise((r) => setTimeout(r, 100));
      return ready();
    }, id);
    if (!okView) console.log('UNSTABLE', id);
    const r = await runJS((txt) => {
      const stage = document.querySelector('#performanceStage'),
        vis = (n) =>
          n && n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && n.offsetWidth > 0;
      const rect = (n) => {
        const r = n.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height].map((a) => Math.round(a));
      };
      const box = (s) => {
        const el = document.querySelector(s);
        return el ? rect(el) : null;
      };
      const surfaces = [
        ...new Set([
          ...stage.querySelectorAll('canvas'),
          ...document.querySelectorAll(
            '#visualizer,#pvStageField,#pvStageBridge,#auroraStageField,#prismStageField'
          ),
        ]),
      ].filter((n) => vis(n) && !n.closest('.stage-layout-copy'));
      const draw = surfaces.map((n) => [n.id || n.parentElement.className, rect(n), [n.width, n.height]]);
      const full = (box) => box.every((a, i) => Math.abs(a - [0, 0, innerWidth, innerHeight][i]) <= 1);
      const elements = Array.from(stage.querySelectorAll('*')).filter(
        (n) => vis(n) && n.textContent.replace(/\s/g, '').includes(txt)
      );
      const leaves = elements.filter(
        (n) =>
          !elements.some((other) => other !== n && n.contains(other)) &&
          getComputedStyle(n).clipPath === 'none' &&
          n.clientWidth !== 1
      );
      const words = leaves.map((n) => {
        const range = new Range();
        range.selectNodeContents(n);
        return [
          n.id || n.className,
          rect(n),
          rect(range),
          n.scrollWidth - n.clientWidth,
          n.scrollHeight - n.clientHeight,
        ];
      });
      return {
        style: stage.dataset.studioStyle,
        actual: [innerWidth, innerHeight, devicePixelRatio],
        rect: rect(stage),
        safe: box('#stageInkBounds'),
        draw,
        words,
        vm: document.body.dataset.playerShell,
        dock: document.body.dataset.tuneDock || document.body.dataset.tuneFloat,
        panel: box('#playerTuning'),
        footer: box('.performance-footer'),
        ink: box('.performance-poem'),
        active: [...stage.children].filter(vis).map((n) => n.id || n.className),
        primary: stage.innerText.trim().replace(/\n/g, ' ').slice(-94),
        full:
          full(rect(stage)) &&
          draw
            .filter(([name]) =>
              /feature-stage|song-picture|^pvStage|^visualizer|^aurora|^prismStage|^typeStageField/.test(name)
            )
            .every(([, rect]) => full(rect)),
      };
    }, text);
    // DOM lyrics can have a font's ascent outside the line box. Test the
    // actual text range against the safe rectangle, not the font metrics.
    const [x, y, width, height] = r.safe;
    const clipped = r.words.filter(([, , [left, top, w, h]]) =>
      left < x - 2 || top < y - 2 || left + w > x + width + 2 || top + h > y + height + 2
    );
    results.push({ id, okView, ...r, clipped });
    await snap(id, 45);
    console.log(
      r.full && r.style === id ? 'OK' : 'REVIEW',
      id,
      r.rect.join(' '),
      r.safe?.join(' '),
      r.draw.map((row) => row[0]).join(',')
    );
    fs.writeFileSync(path.join(out, 'stages.json'), JSON.stringify(results, null, 2));
  }
  for (const row of results) {
    const { id, full, okView, style, active, vm, draw, clipped } = row;
    test(id + ' presented', okView && style === id && vm === 'stage' && (active.length || draw.length));
    test(id + ' stage and background cover the full viewport', full);
    if (row.words.length) test(id + ' DOM lyrics avoid the tools', clipped.length === 0);
  }
};

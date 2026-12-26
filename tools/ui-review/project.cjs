'use strict';
module.exports = async function project({
  e,
  snap,
  go,
  test,
  ok,
  runJS,
  escape,
  drag,
  change,
  page,
  theme,
  wait,
  click,
  report,
  out,
}) {
  const { attach } = require('./targets.cjs');
  await runJS(() => {
    window.__resizeSteps = [];
    window.addEventListener('error', (e) => {
      __resizeSteps.push([
        e.message,
        document.body.dataset.studioStage,
        document.querySelector('dialog:modal')?.id,
        performance.now(),
        document.activeElement.id,
        document.body.dataset.settingsLayout,
      ]);
    });
  });
  const line = '从街角一直走到深蓝色的港湾，等晚霞把最后一班渡船送到对岸';
  const alt = 'The very last ferry meets the evening light';
  await theme('dark', 'liquid');
  await e("ListeningStudio.set('stageStyle','glass_type')");
  await go('stage');
  await runJS(
    (text, trans) => {
      state.autoHide = false;
      state.lyricTrans = true;
      setLyrics([
        { text, t: 0, trans, romanization: 'To the pier' },
        { text: '芦苇在岸边轻轻点头', t: 5.75, trans: 'A breath of wind', romanization: 'Lu wei' },
      ]);
      MusicSpace.seek(2.43);
      ListeningStudio.quickWrite('size', 140);
    },
    line,
    alt
  );
  await wait(640);
  await page('listening:#stageOutputSettings');
  await snap('project-page', 350);
  const slim = await e("effectPanel.dataset.previewPlacement!=='rail'||projectionPage.clientWidth<740");
  test(
    'inline preview respects editor width',
    (await e('!!inlineProjectionView.querySelector("iframe")')) === !slim
  );
  if (slim) {
    await click('#projectionReveal');
    await wait(440);
  }
  await ok('preview aligned in pane', '!!inlineProjectionView.querySelector("iframe")');
  await change('#inlineProjectionCaption', 'translation');
  await change('#inlineProjectionPosition', 'middle');
  await change('#inlineProjectionSize', 145);
  await drag('#inlineProjectionInset', 0.45, 0.75);
  const tweaked = await e('inlineProjectionInset.value');
  test('one drag changes inset', tweaked !== '6');
  await e('EditSession.undo()');
  await ok(
    'single undo restores inset',
    'inlineProjectionInset.value==="6"&&projectionInset.value==="6"&&inlineProjectionSize.value==="145"'
  );
  await snap('project-inline', 520);
  await click('#stageOutputOpen');
  await wait(420);
  await ok(
    'large editor inherits inline values, one rendering preview',
    'projectionSize.value==="145"&&projectionPosition.value==="middle"&&document.querySelectorAll("[data-projection=View] iframe").length===1'
  );
  await ok('opened live preview', "document.querySelector('#projectionDialog').open");
  await change('#projectionScreen', 'preview');
  await change('#projectionCaption', 'translation');
  await change('#projectionPosition', 'top');
  await change('#projectionSize', 180);
  await change('#projectionInset', 18);
  await snap('project-dialog', 950);
  await ok('only local preview', "document.querySelector('#projectionScreen').value==='preview'");
  const original = await e('JSON.stringify(ListeningStudio.quickRead())');
  await click('#projectionStart');
  await wait(760);
  await ok('preview selected', 'StageOutput.inspect().active&&StageOutput.inspect().displayId===null');
  const panel = await attach(report.port, 'stage-view.html', out);
  try {
    const measure = async (orientation, cue, extra, n = 18) => {
      const info = await panel.e(
        '(' +
          function () {
            const el = document.querySelector('#projectionSubtitles');
            const b = el.getBoundingClientRect(),
              r = document.createRange();
            r.selectNodeContents(el);
            const parts = [...r.getClientRects()];
            const within = parts.every(
              (p) => p.x >= b.left - 2 && p.right <= b.right + 2 && p.y >= b.top - 2 && p.bottom <= b.bottom + 2
            );
            return [
              el.hidden,
              document.body.dataset.surtitles,
              el.firstElementChild.textContent,
              el.lastElementChild.textContent,
              b.x / innerWidth,
              b.y / innerHeight,
              b.right / innerWidth,
              b.bottom / innerHeight,
              within,
            ];
          } +
          ')()'
      );
      console.log(orientation, info.slice(4), await e('StageOutput.inspect().health?.style'));
      test(
        orientation + ' independent caption',
        !info[0] && info[1] === orientation && info[2] === cue && info[3] === extra
      );
      const v = n / 100 - 0.004;
      test('bounded in safe area', Math.min(info[4], info[5], 1 - info[6], 1 - info[7]) >= v && info[8]);
    };
    await panel.snap('project-top', 580);
    await measure('top', line, alt);
    await click('#stageOutputOpen');
    await wait(440);
    await change('#projectionPosition', 'middle');
    await change('#projectionCaption', 'lyrics');
    await wait(350);
    await panel.snap('project-middle', 240);
    await measure('middle', line, '');
    await change('#projectionSize', 140);
    await change('#projectionInset', 12);
    await change('#projectionCaption', 'romanization');
    await change('#projectionPosition', 'bottom');
    await wait(370);
    await measure('bottom', line, 'To the pier', 12);
    test('host type values unchanged', original === (await e('JSON.stringify(ListeningStudio.quickRead())')));
    await escape();
    await wait(340);
    await e('MusicSpace.seek(6.07)');
    await wait(550);
    await measure('bottom', '芦苇在岸边轻轻点头', 'Lu wei', 12);
    await panel.snap('project-bottom', 210);
    await e("ListeningStudio.set('stageStyle','folio_rail')");
    await wait(760);
    await measure('bottom', '芦苇在岸边轻轻点头', 'Lu wei', 12);
    await click('#stageOutputOpen');
    await wait(330);
    await click('#projectionReset');
    await wait(440);
    await panel.snap('project-auto', 330);
    test(
      'same host clock, one synchronized cue set',
      await panel.e(
        "document.querySelector('#projectionSubtitles').hidden&&document.querySelector('.folio-row[data-role=current] .folio-line')?.textContent==='芦苇在岸边轻轻点头'"
      )
    );
    await e("ListeningStudio.set('stageStyle','chat')");
    await wait(810);
    await panel.snap('project-chat', 290);
    test(
      'live chat in second window',
      await panel.e(
        "!chatStage.hidden&&chatMessages.children.length===2&&!document.querySelector('#chatFollow')&&chatMessages.querySelector('.current.typing').textContent.includes('芦苇')"
      )
    );
    await e('MusicSpace.seek(7.74)');
    await wait(820);
    await panel.snap('project-spoken', 150);
    test(
      'delivered bubble stays on the host clock',
      await panel.e(
        "chatMessages.querySelector('.current p').textContent==='芦苇在岸边轻轻点头'&&chatMessages.querySelector('.current .chat-subtitle').textContent==='A breath of wind'"
      )
    );
    await change('#projectionCaption', 'translation');
    await change('#projectionPosition', 'middle');
    await wait(580);
    test(
      'hide empty bubbles under independent captions',
      await panel.e(
        "getComputedStyle(chatStage).visibility==='hidden'&&!projectionSubtitles.hidden&&projectionSubtitles.firstChild.textContent==='芦苇在岸边轻轻点头'"
      )
    );
    await panel.snap('project-separate', 130);
    console.log('health', await e('StageOutput.inspect().health'));
    await ok('healthy presenter', 'StageOutput.inspect().health.ready&&!StageOutput.inspect().health.error');
    test('no child errors', !panel.errors.length);
    await click('#projectionStop');
    await wait(540);
    await ok('stopped', '!StageOutput.inspect().active');
    await escape();
  } finally {
    panel.close();
    await e('StageOutput.stop()');
    console.log('window events', await e('window.__resizeSteps'));
  }
};

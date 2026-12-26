'use strict';
module.exports = async function matrix({
  e,
  snap,
  test,
  ok,
  layout,
  escape,
  change,
  start,
  stop,
  wait,
  click,
}) {
  const tap = async (k) => {
    await click('#playerTuning [data-tool="' + k + '"]');
    await wait(318);
  };
  const status = async () =>
    e(
      "({from:document.querySelector('#effectPanel').dataset.fromTuning,layout:document.querySelector('#effectPanel').dataset.settingsLayout,choice:document.querySelector('#settingsLayout').value,detail:EditSession.preferred,header:document.querySelector('#panelSectionTitle').textContent,tool:document.activeElement.dataset.tool})"
    );
  await click('#duetTuneLyrics');
  await wait(350);
  await tap('side');
  await tap('pin');
  await change('#playerTuning [data-tool=size]', 117);
  for (const kind of ['page', 'side', 'float']) {
    await layout(kind);
    for (const pref of ['inline', 'full']) {
      await e("EditSession.prefer('" + pref + "')");
      await tap('detail');
      if (pref === 'inline') await tap('all');
      await snap(kind + '-' + pref, 310);
      const p = await status();
      console.log(p);
      const actual = await e('innerWidth');
      test(
        'layout ' + kind + ' ' + pref,
        p.layout ===
          ((kind === 'side' && actual < 950) || (kind === 'float' && actual < 790) ? 'page' : kind) &&
          p.choice === kind &&
          p.from === (pref === 'inline' ? 'detail' : 'quick') &&
          p.detail === pref
      );
      await ok(
        'precise size and scope',
        'ListeningStudio.quickRead().size===117&&!ListeningStudio.quickRead().local.type'
      );
      await escape();
      await wait(360);
      if (pref === 'inline') {
        test('A detail restored', (await status()).tool === 'all');
        await escape();
        await wait(380);
      }
      await ok(
        'side pin and focus',
        `document.querySelector('#playerTuning').dataset.side==='left'&&document.querySelector('#playerTuning').hasAttribute('data-fixed')&&document.activeElement.dataset.tool==='detail'`
      );
    }
  }
  await stop();
  await start();
  await wait(680);
  await ok(
    'restart independence',
    `EditSession.preferred==='full'&&localStorage.getItem('ripple-settings-layout')==='float'&&JSON.parse(localStorage.getItem('ripple-player-tuning')).pin&&JSON.parse(localStorage.getItem('ripple-player-tuning')).side==='left'&&ListeningStudio.quickRead().size===117`
  );
};

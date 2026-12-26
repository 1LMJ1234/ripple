'use strict';
module.exports = async function baseline({ e, snap, go, page, home, close, theme, click }) {
  await theme('light', 'liquid');
  await snap('standard', 220);
  await click('#duetTuneLyrics');
  await snap('tune', 250);
  await click('#duetTuneVisual');
  await snap('visual', 340);
  await e('PlayerTuning.close()');
  await home();
  await snap('home', 130);
  for (const [name, route] of Object.entries({
    material: 'visual:.material-layout-setting',
    sound: 'audio:.listening-goals',
    eq: 'audio:.eq-setting',
    settings: 'tools:.toggles-setting',
    studio: 'listening:#studioSettings',
    stages: 'listening:#stageLibrary',
    library: 'visual:.scenes',
  })) {
    await page(route);
    await snap(name, 220);
  }
  await close();
  await go('immersive');
  await theme('dark', 'liquid');
  await e("applyAmbientPreset('dusk_beacon',{announce:false})");
  await snap('immersion', 680);
  await click('#duetTuneLyrics');
  await snap('darkTune', 250);
  await e('PlayerTuning.close()');
  await home();
  await snap('darkHome', 150);
  console.log(await e('UiLayout.catalog().map(i=>i.id)'));
};

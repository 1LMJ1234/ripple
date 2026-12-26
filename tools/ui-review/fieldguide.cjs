'use strict';
const fs = require('node:fs');
module.exports = async function fieldguide({
  e,
  snap,
  info,
  test,
  ok,
  layout,
  runJS,
  escape,
  press,
  over,
  change,
  page,
  theme,
  wait,
  click,
  call,
}) {
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', process.env.RIPPLE_REVIEW_MAT || 'liquid');
  const card = (id) => '.scene-grid [data-scene=' + id + ']',
    now = () => e('SceneRegistry.currentId()');
  const first = await now();
  await page('visual:.scenes');
  if (process.env.RIPPLE_REVIEW_LAYOUT) await layout(process.env.RIPPLE_REVIEW_LAYOUT);
  await info(
    '.scene-grid|.scene-shelf|.scene-exhibit|.scene-browser-tools|#scenePolicySelect|.scenes|#sceneTempo|.scene-grid .scene'
  );
  await snap('gallery', 390);
  await ok('all scenes', "document.querySelectorAll('.scene-grid .scene').length===38");
  await click('[data-scene-category="建筑"]');
  await over(card('metal_tide'));
  await wait(200);
  await snap('hover', 180);
  await ok('hover only', "SceneBrowser.inspect().preview==='metal_tide'");
  test('did not switch', first === (await now()));
  await click(card('metal_tide'));
  await snap('detail', 250);
  await ok('details', 'document.querySelector(".landscape-detail").open');
  await click('.landscape-detail .save-scene');
  await escape();
  await wait(320);
  await ok('star without applying', "state.sceneFavorites.has('metal_tide')");
  test('not applied', first === (await now()));
  await click('[data-scene-category="全部"]');
  await click('#sceneFavoritesFilter');
  await wait(240);
  await snap('star', 120);
  await ok(
    'filtered and ordered',
    "document.querySelectorAll('.scene-grid .scene:not([hidden])').length===1 && document.querySelector('.scene-grid .scene').dataset.scene==='metal_tide'"
  );
  await click('#sceneFavoritesFilter');
  await change('#sceneTempo', '可互动');
  await snap('tempo', 180);
  await ok('interactive', "document.querySelectorAll('.scene-grid .scene:not([hidden])').length===38");
  await change('#sceneTempo', '指针经过');
  await ok('pointer interaction filter','document.querySelectorAll(".scene-grid .scene:not([hidden])").length===12');
  await change('#sceneTempo', '拖动');
  await ok('turn the dial and orbit the sculpture','["night_radio","metal_tide"].every(id=>!document.querySelector(".scene-grid .scene[data-scene="+id+"]").hidden)');
  await change('#sceneTempo', '全部动感');
  await click('#sceneSearch');
  await call('Input.insertText', { text: '沙庭' });
  await wait(260);
  await snap('search', 125);
  await ok('one search result', "SceneBrowser.inspect().match==='sand_garden'");
  await press('Enter', 'Enter', 13);
  await wait(310);
  await ok('enter opens details', 'document.querySelector(".landscape-detail").open');
  await escape();
  await wait(240);
  await click('#sceneSearchClear');
  await wait(210);
  await change('#scenePolicySelect', 'custom');
  await click('#scenePolicyModes [data-scope=lyrics]');
  await wait(200);
  await ok(
    'custom applies to right mode',
    "ListeningStudio.inspect().prefs.sceneModes.lyrics===true && document.querySelector('#scenePolicyModes [data-scope=lyrics]').getAttribute('aria-pressed')==='true'"
  );
  await snap('custom', 200);
  await change('#scenePolicySelect', 'immersive');
  await runJS(() => document.querySelector('.scene-grid button').focus());
  await press('ArrowRight', 'ArrowRight', 39);
  await wait(210);
  await ok(
    'arrow in visible order',
    "document.querySelector('.scene-grid').children[1]===document.activeElement"
  );
  await press('End', 'End', 35);
  await snap('bottom', 265);
  await ok(
    'keyboard prevails over scroll',
    "document.querySelector('.scene-exhibit').dataset.preview===document.activeElement.dataset.scene"
  );
  await ok('end', "document.querySelector('.scene-grid').lastElementChild===document.activeElement");
  await click(card('sand_garden'));
  await wait(150);
  await click('.landscape-detail .choose-scene');
  await wait(1050);
  await ok('committed', "document.body.dataset.singleMode==='immersive' && state.scene==='sand_garden'");
  await snap('entered', 450);
};

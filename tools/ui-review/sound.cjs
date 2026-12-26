'use strict';
const fs = require('node:fs');
module.exports = async function sound({
  e,
  snap,
  test,
  ok,
  layout,
  drag,
  change,
  page,
  close,
  theme,
  start,
  stop,
  wait,
  click,
}) {
  const hit = async (s, t = 225) => {
    await click(s);
    await wait(t);
  };
  const r = () => e('SoundLab.status().prefs'),
    dump = async () =>
      e(
        "({fx:state.audioFx,enable:SoundLab.status().prefs.enabled,device:SoundLab.status().prefs.device,output:document.querySelector('.tone-device').textContent,field:document.querySelector('#goal-intensity').value,bass:document.querySelector('#goal-bass').value,dest:document.querySelector('#effectPanel').dataset.settingsDestination,lab:document.querySelector('#soundLab').open,focus:document.activeElement.id||document.activeElement.className})"
      );
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', 'liquid');
  if (process.env.RIPPLE_REVIEW_LAYOUT) await layout(process.env.RIPPLE_REVIEW_LAYOUT);
  const before = JSON.stringify(await r());
  await page('audio:.listening-goals');
  await snap('start', 300);
  await ok(
    'mounted',
    "!!window.SoundPreferences&&document.querySelectorAll('#hearingGoals button').length===3"
  );
  await hit('[data-hearing=bass]');
  await hit('[data-hearing=intensity]');
  await hit('[data-hearing=vocalFocus]');
  test('goals read only', JSON.stringify(await r()) === before);
  await e('EditSession.clear()');
  await drag('#goal-vocalFocus', 0.02, 0.61);
  console.log(await dump());
  await ok('bypassed intent', 'SoundLab.status().prefs.vocalFocus>=55&&!SoundLab.status().prefs.enabled');
  await hit('#settingsUndo');
  test('one drag one undo', JSON.stringify(await r()) === before);
  await hit('[data-hearing=intensity]');
  await hit('.ps-listen .ps-power');
  await ok('explicit enable', 'SoundLab.status().prefs.surround&&SoundLab.status().prefs.enabled');
  await snap('space', 180);
  await hit('#settingsUndo');
  test('restore disabled flags', JSON.stringify(await r()) === before);
  await hit('.ps-destinations button:nth-child(2)', 530);
  console.log(await dump());
  await ok(
    'device page',
    "document.querySelector('#soundLab').open&&!document.querySelector('#soundPersonalPage').hidden"
  );
  await snap('device', 250);
  await change('#soundPersonalPage [data-sound=device]', 'headphones');
  await hit('#soundLabClose', 440);
  await hit('[data-hearing=bass]');
  await ok(
    'headphones update',
    "SoundLab.status().prefs.device==='headphones'&&document.querySelector('.tone-device').textContent.includes('耳机')"
  );
  await change('#goal-bass', 37);
  await e('SoundLab.flush()');
  const headphones = await r();
  await snap('hp', 155);
  await hit('.ps-destinations button:nth-child(2)', 445);
  await change('#soundPersonalPage [data-sound=device]', 'speakers');
  await hit('#soundLabClose', 440);
  console.log(await dump());
  await ok(
    'stale undo ignored',
    "SoundLab.status().prefs.device==='speakers'&&document.querySelector('.tone-device').textContent.includes('音箱') && !EditSession.peek()"
  );
  await change('#goal-bass', 13);
  await e('SoundLab.flush()');
  const speakers = await r();
  await hit('.ps-destinations button:nth-child(2)', 490);
  await change('#soundPersonalPage [data-sound=device]', 'headphones');
  await hit('#soundLabClose', 430);
  test(
    'different values per device',
    JSON.stringify(await r()) === JSON.stringify(headphones) && speakers.bass === 13 && headphones.bass === 37
  );
  await hit('.ps-destinations button:nth-child(3)', 360);
  await snap('fx', 220);
  console.log(await dump());
  await ok('all effects', "document.querySelectorAll('#audioFxSwitch [data-fx]').length===18");
  await hit('.fx-filters button:nth-child(3)');
  await ok(
    'filter preserves effect',
    "state.audioFx==='off'&&document.querySelectorAll('.ps-effect-group:not([hidden]) button').length===2"
  );
  await hit('[data-fx=bass]');
  await drag('#effectStrength', 0.97, 0.36);
  await snap('low', 170);
  await ok('dry/wet mix', "state.audioFx==='bass'&&Math.abs(fxMixValue('bass')-.36)<.08");
  await hit('#settingsUndo');
  await ok('undo only mix', "state.audioFx==='bass'&&fxMixValue('bass')===1");
  await hit('#settingsUndo');
  await ok('undo effect', "state.audioFx==='off'");
  await hit('.fx-filters button:nth-child(4)');
  await hit('[data-fx=concert]');
  await snap('concert', 240);
  await ok(
    'single field',
    'state.audioFx==="concert" && document.querySelector("#effectStrength").parentElement.hidden && document.querySelector("#audioFxSwitch .ps-hint").textContent.includes("预设")'
  );
  test('choosing space does not overwrite lab', JSON.stringify(await r()) === JSON.stringify(headphones));
  await hit('#audioFxSwitch .tone-row button:nth-of-type(3)', 460);
  await ok(
    'field control',
    "document.querySelector('#soundLab').open&&!document.querySelector('#soundFieldPage').hidden"
  );
  await hit('#soundFieldPage [data-room=stage]', 260);
  await snap('field', 220);
  await hit('#soundLabClose', 450);
  await ok('active field visible', "document.querySelector('.ps-current').textContent.includes('暂停')");
  await hit('.fx-filters button:nth-child(5)');
  await hit('[data-fx=bath]');
  await snap('suspended', 210);
  await ok(
    'echo paused',
    "SoundLab.suspendsEcho()&&document.querySelector('.ps-current').textContent.includes('暂停')"
  );
  await hit('[data-fx=off]');
  await ok('off retains field', "state.audioFx==='off'&&SoundLab.status().prefs.surround");
  await hit('#audioFxSwitch .tone-row button:nth-of-type(1)');
  await ok('restore one effect', "state.audioFx==='bath'");
  await hit('[data-fx=off]');
  await hit('.fx-filters button:nth-child(2)');
  await hit('[data-fx=soft]');
  await change('#effectStrength', 74);
  await snap('soft', 330);
  const profile = JSON.stringify(await r());
  await page('audio:.sound-lab-setting');
  await hit('.ps-lab-links [aria-controls=blindOpen]', 440);
  await snap('blind', 265);
  await ok('blind opens', "!!document.querySelector('#blindExit').getClientRects().length");
  await hit('#blindExit', 360);
  if (await e("document.querySelector('#soundLab').open")) await hit('#soundLabClose', 500);
  test('blind exit preserves preferences', JSON.stringify(await r()) === profile);
  await close();
  await stop();
  await start();
  await wait(800);
  await ok('restart strength', "state.audioFx==='soft'&&fxMixValue('soft')===.74");
  test('restart device profile', JSON.stringify(await r()) === profile);
  await e("SoundLab.chooseDevice('speakers')");
  test('retained speaker tone', JSON.stringify(await r()) === JSON.stringify(speakers));
};

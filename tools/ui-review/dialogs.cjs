'use strict';
const fs = require('node:fs');
const path = require('node:path');
module.exports = async function dialogs({
  e,
  snap,
  test,
  ok,
  layout,
  runJS,
  escape,
  page,
  theme,
  wait,
  click,
  out,
  call,
  socket,
}) {
  const hold = Number(process.env.RIPPLE_REVIEW_HOLD) || 700;
  await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', 'liquid');
  if (process.env.RIPPLE_REVIEW_LAYOUT) await layout(process.env.RIPPLE_REVIEW_LAYOUT);
  await page('audio:.listening-goals');
  await wait(380);
  await runJS(() => {
    window.__motion = [];
    for (const event of ['animationstart', 'transitionrun', 'animationcancel', 'transitioncancel']) {
      document.addEventListener(
        event,
        (ev) => {
          if (!ev.target.matches?.('#effectPanel,dialog,.sound-lab-body>main>section') || ev.pseudoElement)
            return;
          __motion.push([
            Math.round(performance.now()),
            ev.target.id,
            ev.type,
            ev.animationName || ev.propertyName,
          ]);
        },
        true
      );
    }
  });
  await e(
    "window.__sameSettings=SettingsPage.scrollArea();window.byDesk=function byDesk(){const p=document.getElementById('effectPanel');return [p.offsetLeft,p.offsetTop,p.offsetWidth,p.offsetHeight]};window.__originalLayout=byDesk()"
  );
  const validate = async () => {
    const q = await runJS(() => {
      const h = document.querySelector('#effectPanel'),
        d = document.querySelector('#soundLab');
      const bounds = (x) => {
        const { x: a, y, width, height } = x.getBoundingClientRect();
        return [a, y, width, height];
      };
      const a = bounds(h),
        b = bounds(d);
      return {
        open: h.classList.contains('open'),
        a,
        b,
        diff: Math.max(...a.map((v, i) => Math.abs(v - b[i]))),
        frost: getComputedStyle(d).backdropFilter,
        overflow: d.scrollWidth - d.clientWidth,
        bodyOverflow: d.querySelector('main').scrollWidth - d.querySelector('main').clientWidth,
      };
    });
    console.log(q);
    test(
      'same glass and geometry',
      q.open && q.diff < 2 && q.frost === 'none' && q.overflow < 3 && q.bodyOverflow < 3
    );
  };
  const film =
    process.env.RIPPLE_REVIEW_FILM &&
    (await require('./movie.cjs')({ out, call, socket, name: 'film', quality: 89 }));
  const mark = (id) => film?.mark(id);
  async function step(id, selector, delay = hold) {
    mark(id);
    await click(selector);
    await wait(delay);
  }
  try {
    await wait(285);
    await step('eq', '.ps-destinations button:first-child');
    await step('lab', '.eq-links [data-page=soundFieldPage]');
    await snap('field', 40);
    await validate();
    await ok('native, live modal', "document.querySelector('#soundLab:modal')!==null");
    await step('effects', '[data-sound-tab=effects]');
    await step('personal', '[data-sound-tab=personal]');
    await validate();
    await snap('personal', 20);
    await step('field', '[data-sound-tab=field]');
    await step('blind', '#blindOpen');
    await step('dismiss blind', '#blindExit');
    await step('lab back', '#soundLabClose');
    await ok(
      'same editor',
      "window.__originalLayout.toString()===window.byDesk().toString()&&!document.querySelector('[data-lab-host]')"
    );
    await step('settings back', '#settingsBack');
    await wait(300);
  } finally {
    if (film) await film.stop();
  }
  const metrics = await e('window.__motion');
  test(
    'workspace entry is not shadowed by native CSS',
    !metrics.some((m) => m[1] === 'soundLab' && m[2] === 'transitionrun')
  );
  console.log(metrics.slice(0, 38));
  fs.writeFileSync(path.join(out, 'events.json'), JSON.stringify(metrics));
  await ok(
    'goals focus preserved',
    "window.__sameSettings===SettingsPage.scrollArea()&&document.querySelector('.ps-destinations button:first-child')===document.activeElement&&document.querySelector('#effectPanel').dataset.settingsDestination==='.listening-goals'"
  );
  await page('audio:.sound-lab-setting');
  await step('first choice', '#soundLabOpen');
  await ok(
    'field focus entry',
    "document.querySelector('#soundLab').open&&document.activeElement.id==='sound-tab-field'"
  );
  await escape();
  await wait(500);
  await ok(
    'back to lab lobby',
    "document.querySelector('#effectPanel').classList.contains('open')&&document.activeElement.id==='soundLabOpen'"
  );
  await e('window.__motion.length=0');
  if (process.env.RIPPLE_REVIEW_REDUCED)
    await call('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
  else await e("if(!state.comfortMotion)document.getElementById('toggleComfort').click()");
  await ok('quiet preference applied', '!motionAllowed()');
  await wait(175);
  await step('direct', '#soundLabOpen', 5);
  await ok('quiet lab motion', "!document.getAnimations().some(a=>a.id==='workspace-enter')");
  await step('blind', '#blindOpen', 205);
  await step('exit', '#blindExit', 200);
  await escape();
  await wait(420);
  console.log('quiet', await e('window.__motion'));
  await ok(
    'no residual surfaces',
    "!document.querySelector('dialog:modal')&&!!document.querySelector('#effectPanel.open')&&document.activeElement.id==='soundLabOpen'"
  );
};

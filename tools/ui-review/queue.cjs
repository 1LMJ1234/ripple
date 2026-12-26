'use strict';
module.exports = async function queue({
  e,
  snap,
  test,
  ok,
  runJS,
  escape,
  press,
  rect,
  send,
  theme,
  wait,
  click,
  out,
  call,
  socket,
}) {
  const fixtures = await require('./collection-data.cjs')({ runJS, socket, count: 32, playlists: 2 });
  const size = await e('innerWidth');
  const film =
    process.env.RIPPLE_REVIEW_FILM && (await require('./movie.cjs')({ out, call, socket, name: 'film' }));
  const mark = (tag) => film?.mark(tag);
  const hit = async (s, ms = 280) => {
    mark(s);
    await click(s);
    await wait(ms);
  };
  const row = (n) => '#queueList .queue-row:nth-of-type(' + n + ')';
  const capture = async (label) => {
    await snap(label, 280);
    console.log(
      label,
      await e(
        "({tab:state.queueTab,focus:document.activeElement.id||document.activeElement.className,active:document.activeElement.closest('.queue-row')?.dataset.queueId,rows:document.querySelectorAll('#queueList .queue-row').length,scroll:document.querySelector('#queueList').scrollTop,q:ids().slice(0,13),saving:queueEdits.inspect(),selecting:document.querySelectorAll('[data-picked]').length})"
      )
    );
  };
  const seq = async () => await e('ids()');
  const check = async (name, s) =>
    test(
      name,
      (await seq()).join('|') === s.join('|') &&
        (await e('JSON.stringify(state.playQueue)===localStorage.getItem("ripple-play-queue")'))
    );
  try {
    await theme(process.env.RIPPLE_REVIEW_DARK ? 'dark' : 'light', process.env.RIPPLE_REVIEW_MAT || 'liquid');
    await runJS(() => {
      const choices = [
        1, 2, 1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 3, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 26,
      ];
      const values = choices.map((n, i) => ({ queueEntryId: 'slot-' + i, trackId: state.tracks[n].id }));
      replacePlayQueue(values);
      queueEdits.reset(state.playQueue);
      window.ids = () => state.playQueue.map((s) => s.queueEntryId);
      state.recentTracks = state.tracks.slice(0, 19).map((t) => t.id);
    });
    await runJS(() => {
      window.__focusLog = [];
      for (const type of ['focusin', 'focusout', 'click', 'pointerdown'])
        document.addEventListener(
          type,
          (ev) => {
            const key = (t) => t?.id || t?.className?.baseVal || String(t?.className || t?.tagName || '');
            __focusLog.push(
              [
                Math.round(performance.now()),
                ev.type,
                key(ev.target),
                key(ev.relatedTarget),
                key(document.activeElement),
              ].join(' ')
            );
          },
          true
        );
    });
    const initial = await seq();
    await hit('#queueButton', 470);
    await capture('upnext');
    const fits = () =>
      runJS(() => {
        const panel = document.getElementById('queueDrawer'),
          list = document.getElementById('queueList');
        const b = panel.getBoundingClientRect(),
          a = list.getBoundingClientRect(),
          c = panel.querySelector('footer').getBoundingClientRect();
        const overflow = [panel, list, document.getElementById('queueEditActions')].map(
          (el) => el.scrollWidth - el.clientWidth
        );
        return {
          viewport: [innerWidth, innerHeight],
          drawer: [b.left, b.top, b.width, b.height],
          height: a.height,
          footer: a.bottom - c.top,
          overflow,
        };
      });
    let a = await fits();
    console.log('bounds', a);
    test('footer and command strip', a.height >= 82 && a.footer <= 2 && Math.max(...a.overflow) === 0);
    await hit('#queueExpand', 400);
    await capture('expanded');
    a = await fits();
    console.log('expanded geometry', a);
    test('table fits', a.height >= 98 && a.footer <= 0 && Math.max(...a.overflow) === 0);
    await e("document.querySelector('#queueList .queue-row').focus()");
    await press('ArrowDown', 'ArrowDown', 40, 1);
    await wait(360);
    const moved = [initial[1], initial[0], ...initial.slice(2)];
    await check('keyboard moves one occurrence', moved);
    await ok('moved focused', "document.activeElement.closest('.queue-row')?.dataset.queueId==='slot-0'");
    await hit('#queueUndo');
    await check('undo', initial);
    await hit('#queueRedo');
    await check('redo', moved);
    await hit('#queueUndo');
    if (process.env.RIPPLE_REVIEW_NATIVE) {
      const from = await rect(row(1) + ' .queue-row-drag'),
        target = await rect(row(3) + ' .queue-row-play');
      const x = from.x + from.w / 2,
        y = from.y + from.h / 2,
        tx = target.x + 41,
        ty = target.y + target.h / 2;
      const ws = socket();
      let payload;
      const receive = (ev) => {
        const { method, params } = JSON.parse(ev.data);
        if (method === 'Input.dragIntercepted') payload = params.data;
      };
      ws.addEventListener('message', receive);
      await call('Input.setInterceptDrags', { enabled: true });
      try {
        await send('mouseMoved', x, y, 'none');
        await send('mousePressed', x, y);
        await call('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: x + 5,
          y: y + 14,
          buttons: 1,
          button: 'left',
        });
        for (let i = 0; i < 15 && !payload; i++) await wait(60);
        test('native drag captured', !!payload);
        for (const type of ['dragEnter', 'dragOver', 'dragOver'])
          await call('Input.dispatchDragEvent', { type, x: tx, y: ty, data: payload });
        await snap('drag', 220);
        await call('Input.dispatchDragEvent', { type: 'drop', x: tx, y: ty, data: payload });
        await wait(410);
      } finally {
        await call('Input.setInterceptDrags', { enabled: false });
        await send('mouseReleased', tx, ty);
        ws.removeEventListener('message', receive);
      }
      await check('real drag preserves duplicate order', [
        initial[1],
        initial[2],
        initial[0],
        ...initial.slice(3),
      ]);
      await hit('#queueUndo');
      await check('undo drag', initial);
    }
    await hit(row(3) + ' .queue-promote');
    await check('promote correct slot', [initial[2], initial[0], initial[1], ...initial.slice(3)]);
    await ok(
      'contact surface has no labels',
      "!document.querySelector('control-glint:not(:has(>control-film))')&&![...document.querySelectorAll('control-glint')].some(g=>g.textContent.trim())"
    );
    await hit('#queueUndo');
    await check('undo promotion', initial);
    await ok('undo focus remains in drawer', "document.activeElement.id==='queueRedo'");
    await hit(row(3) + ' .queue-row-remove');
    await check(
      'remove only desired occurrence',
      initial.filter((_, i) => i !== 2)
    );
    await hit('#toastAction');
    await check('restore one', initial);
    await hit('#queueMulti');
    await hit(row(1) + ' .queue-row-play');
    await hit(row(3) + ' .queue-select');
    await capture('selection');
    a = await fits();
    console.log('selection geometry', a);
    test('all selection edits fit', Math.max(...a.overflow) <= 3 && a.height >= 82);
    await ok(
      'selected duplicates',
      "document.querySelectorAll('#queueDrawer .queue-row[data-picked]').length===2"
    );
    await hit('#queueRemoveSelected');
    await check(
      'batch remove',
      initial.filter((_, i) => i !== 0 && i !== 2)
    );
    await hit('#toastAction');
    await check('batch restore', initial);
    await hit('#queueMulti');
    await escape();
    await wait(350);
    await ok(
      'esc cancels selection only',
      "document.querySelector('#queueDrawer.open:not([data-choosing])')&&document.activeElement.id==='queueMulti'"
    );
    await hit('#queueSearch');
    await call('Input.insertText', { text: '潮汐' });
    await capture('filtered');
    await ok(
      'filter blocks accidental reorder',
      "document.querySelectorAll('#queueList .queue-row').length>=2&&!document.querySelector('#queueList [draggable=true]')"
    );
    await hit('#queueMulti');
    await hit('#queueAllVisible');
    await hit('#queueRemoveSelected');
    await wait(250);
    await ok(
      'empty filtered results',
      "document.querySelector('#queueList .queue-empty')&&state.playQueue.length>0"
    );
    await hit('#toastAction');
    await check('restore filtered deletion', initial);
    await hit('#queueSearchClear');
    await hit('#queueSavePlaylist');
    await ok(
      'save order including current and duplicates',
      "LocalPlaylistsUI.read().at(-1).items.map(s=>s.id).join('|')===[state.tracks[state.current].id,...state.playQueue.map(s=>s.trackId)].join('|')"
    );
    await hit('#queueClear');
    await capture('empty');
    await check('clear all', []);
    await hit('#toastAction');
    await check('undo clear', initial);
    await hit('#queueTabHistory');
    await capture('history');
    await ok(
      'history current',
      "document.querySelector('#queueList [aria-current=true]')&&state.queueTab==='history'&&document.getElementById('queueEditActions').hidden"
    );
    await hit('#queueClear');
    await ok('clear history only', '!state.recentTracks.length&&state.playQueue.length');
    await hit('#toastAction');
    await ok('undo history', 'state.recentTracks.length===19');
    await hit('#queueTabUpNext');
    await hit('#queueExpand');
    await hit(row(3) + ' .queue-row-remove');
    await press('z', 'KeyZ', 90, 2);
    await wait(260);
    await check('Ctrl+Z from live button', initial);
    await press('y', 'KeyY', 89, 2);
    await wait(260);
    await check(
      'Ctrl+Y from live button',
      initial.filter((_, i) => i !== 2)
    );
    await press('z', 'KeyZ', 90, 2);
    await wait(260);
    await check('Ctrl+Z keyboard roundtrip', initial);
    await hit(row(2) + ' .queue-row-remove');
    const enqueued = await e('enqueueTrackNext(state.tracks[4]);state.playQueue[0].queueEntryId');
    await hit('#toastAction');
    await check('later insert survives notification undo', [enqueued, ...initial]);
    await ok(
      'no transient text in effect layers',
      "![...document.querySelectorAll('control-glint')].some(g=>g.hidden||g.textContent.trim())"
    );
    await hit('#queueClose');
    console.log(
      'exit',
      await e(
        "[__focusLog.slice(-17),document.activeElement.id,document.body.className,document.getElementById('queueButton').getBoundingClientRect().toJSON(),document.getElementById('queueDrawer').className]"
      )
    );
    await snap('after', 100);
    await ok('focus return', "document.activeElement.id==='queueButton'");
  } finally {
    fixtures.close();
    if (film) await film.stop();
  }
};

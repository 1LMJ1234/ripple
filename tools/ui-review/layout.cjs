'use strict';
module.exports = async (ctx) => {
  const { report, go, runJS, test, e, wait, snap, ok, press, theme, page } = ctx;
  const { tap, open, shown, back, geometry, controls } = require('./viewport.cjs')(ctx);
  const fixtures = await require('./collection-data.cjs')(ctx);
  try {
    await runJS(() => {
      state.tracks[0].title = '沿海的慢旅程 · A long multilingual title / 静かな夜の音楽';
      state.tracks[0].artist = '演示专辑 · A long multilingual artist name';
      renderTrackList();
      state.mine.loaded = true;
    });
    for (const view of ['library', 'online', 'mine', 'player']) {
      if (await e('state.activeView==="player"')) await tap('#duetNav');
      await geometry('nav-' + view, ['#mainNavigation', '#mainNavigation [data-view=' + view + ']']);
      await tap('#mainNavigation [data-view=' + view + ']', 680);
      const route = await runJS(() => [
        state.activeView,
        document.querySelector('.view.active')?.id,
        localStorage.getItem('ripple-active-view'),
        document.body.dataset.view,
      ]);
      test(
        view + ' route, selection, history and workspace',
        route[0] === view && route[1] === view + 'View' && route[2] === view &&
          route[3] === (view === 'player' ? 'player' : 'browse')
      );
      const box = await geometry(
        view,
        view === 'player'
          ? ['#duetNav', '.transport', '.controls-row', '#volume', '#coverWrap']
          : ['#mainNavigation', '#miniPlayer']
      );
      if (view === 'library')
        await ok(
          'library action has room for its label',
          '(()=>{const b=document.querySelector(".library-play-all");return b.scrollWidth<=b.clientWidth+1&&b.scrollHeight<=b.clientHeight+1})()'
        );
      if (view === 'player') {
        test('playback groups fit', box['.controls-row'].overflow <= 1);
        test('volume has a draggable track', box['#volume'].width >= 40);
        test('cover is square', Math.abs(box['#coverWrap'].width - box['#coverWrap'].height) < 1);
      }
      await snap('01-' + view, 40);
    }
    const actions = await controls(
      'actions',
      [
        '#previous',
        '#next',
        '#likeButton',
        '#queueButton',
        '#listeningToolsButton',
        '#play',
        '#noiseQuick',
        '#transportMore',
      ],
      36
    );
    const play = actions['#play'];
    test(
      'play is round, larger than neighbours and centred',
      Math.abs(play.x + play.width / 2 - report.conditions.active[0] / 2) < 2 &&
        play.height > actions['#previous'].height &&
        Math.abs(play.width - play.height) < 1
    );
    await controls('toolbar', ['#openPanel', '#duetTuneLyrics', '#duetTuneVisual', '#duetNav']);
    const retired = await runJS(() =>
      Object.entries(ExpansionCatalog.retiredScenes).map(([key, to]) => ({
        key,
        to,
        visible: SceneRegistry.byId.has(key),
        target: SceneRegistry.byId.has(to),
        restored: SceneLibrary.normalize({ ...state, scene: key })?.scene,
      }))
    );
    for (const row of retired)
      test(
        'old look ' + row.key + ' maps to ' + row.to + ' (' + row.restored + ')',
        !row.visible && row.target && row.restored === row.to
      );
    await ok(
      'retired controls absent',
      '!document.querySelector("[data-scene=abyss],[data-scene=iridescence],[data-ambient-preset=interference],[data-theme=deepwater],[data-atmosphere=refraction]")'
    );
    await tap('#openPanel');
    const categories = await e(
      'Array.from(document.querySelectorAll("#panelTabs [data-panel-tab]"),n=>n.dataset.panelTab)'
    );
    test('six primary settings categories', categories.length === 6);
    for (const tab of categories) {
      const selector = '#panelTabs [data-panel-tab=' + tab + ']';
      if (!(await shown(selector))) await tap('#settingsBack');
      await tap(selector);
      await ok(
        'selected ' + tab,
        'document.querySelector("' + selector + '").getAttribute("aria-selected")==="true"'
      );
      const n = await e('document.querySelectorAll("#settingsSteps button").length');
      test(tab + ' 1 to 5 secondary headings (' + n + ')', n > 0 && n <= 5);
      const boxes = await geometry(tab, [
        '#effectPanel',
        '#settingsSteps',
        '#closePanel',
        '#settingsSteps [aria-current=page]',
      ]);
      test(tab + ' close button is reachable', boxes['#closePanel'].hit);
      await e("document.querySelector('#settingsSteps button').focus()");
      await press('ArrowLeft', 'ArrowLeft', 37);
      await ok(
        tab + ' previous wraps to last',
        'document.activeElement===document.querySelector("#settingsSteps button:last-child")'
      );
      await press('ArrowRight', 'ArrowRight', 39);
      await ok(
        tab + ' next wraps to first',
        'document.activeElement===document.querySelector("#settingsSteps button:first-child")'
      );
      await ok(
        tab + ' focused route stays inside the scrollport',
        `(()=>{
        const b=document.activeElement,css=getComputedStyle(b);
        return b.matches(':focus-visible')&&parseFloat(css.outlineWidth)>0&&parseFloat(css.outlineOffset)+parseFloat(css.outlineWidth)<=0;
      })()`
      );
      await snap('02-settings-' + tab, 50);
    }
    await page('audio:.eq-setting');
    await snap('03-equalizer', 120);
    await page('playback:.storage-layout-setting');
    await snap('03-cache', 120);
    await ok(
      'storage editor is visible',
      'document.querySelector(".storage-layout-setting").getBoundingClientRect().height>60'
    );
    await tap('#closePanel');
    await ok(
      'closed settings and inactive lists leave layout',
      '["effectPanel","libraryView","onlineView","mineView"].every(id=>!document.getElementById(id).getClientRects().length)'
    );
    const onlyNight = () =>
      runJS(() => {
        const menu = document.getElementById('mainNavigation');
        return (
          menu.hasAttribute('data-behind-tool') &&
          getComputedStyle(menu).opacity === '0' &&
          [...menu.querySelectorAll('*')].every(
            (node) => !node.clientWidth || getComputedStyle(node).pointerEvents === 'none'
          ) &&
          document.getElementById('nightMenu').matches(':popover-open')
        );
      });
    for (const [trigger, id] of Object.entries({
      currentTime: 'playbackTimelineMenu',
      listeningToolsButton: 'abMenu',
      transportFx: 'quickSettings',
      playbackRate: 'speedChoices',
      nightQuick: 'nightMenu',
    })) {
      await open('#' + trigger);
      await geometry('open-' + id, ['#' + id]);
      await snap('03-' + id, 85);
      if (id === 'nightMenu') test('night controls shield the underlying menu', await onlyNight());
      await back();
      test(id + ' closes', !(await shown('#' + id)));
      if (id === 'nightMenu') {
        await ok(
          'night returns to visible trigger',
          'document.activeElement.id==="nightQuick"&&!document.getElementById("mainNavigation").hasAttribute("data-behind-tool")'
        );
        await press('Enter', 'Enter', 13);
        await wait(300);
        test('keyboard reopens only night controls', await onlyNight());
        await back();
      }
      if ((await shown('#transportPalette')) || (await shown('#mainNavigation'))) await back();
      if (id === 'nightMenu')
        await ok('second Escape returns to main menu button', 'document.activeElement.id==="duetNav"');
    }
    await tap('#queueButton');
    await geometry('queue', ['#queueDrawer', '#queueList', '#queueClose']);
    await tap('#queueClose');
    await ok('queue returns focus', 'document.activeElement.id==="queueButton"');
    await page('playback:.advanced-track-setting');
    await tap('#matchCorrect');
    await geometry('matching', [
      '#matchingDialog',
      '#matchingClose',
      '#matchQuery',
      '#matchingDialog > footer',
    ]);
    await back();
    await ok('matching restores the actual settings control', 'document.activeElement.id==="matchCorrect"');
    await tap('#closePanel');
    await tap('#coverWrap');
    await geometry('detail', ['.track-detail', '#trackDetailClose', '#detailTabs', '#trackDetailSearchTitle']);
    await runJS(() => {
      const list = document.getElementById('trackDetailMeta');
      for (let i = 0; i < 20; i++) {
        const row = document.createElement('div'),
          label = document.createElement('dt'),
          value = document.createElement('dd');
        label.textContent = '记录 ' + i;
        value.textContent = '仅用于长内容滚动验证 / Synthetic metadata';
        row.append(label, value);
        list.append(row);
      }
      document.querySelector('.track-detail-body').scrollTop = 1e5;
    });
    await wait(420);
    await geometry('detail-end', [
      '.track-detail',
      '#trackDetailClose',
      '#detailTabs',
      '#trackDetailMeta div:last-child',
    ]);
    await ok(
      'only body scrolls',
      'document.querySelector(".track-detail-body").scrollTop>0&&document.querySelector(".track-detail").scrollTop===0'
    );
    await snap('03-track-detail-long', 100);
    await tap('#trackDetailClose');
    for (const [trigger, dlg, button] of [
      ['shortcutGuideButton', '.shortcut-dialog', 'shortcutGuideClose'],
      ['commandCenterButton', '.command-dialog', 'commandClose'],
    ]) {
      await tap('#duetNav');
      await tap('#' + trigger);
      await geometry(trigger, [dlg, '#' + button]);
      await snap('03-' + trigger, 50);
      await back();
      if (await shown('#mainNavigation')) await back();
    }
    for (const mode of ['standard', 'immersive']) {
      await go(mode);
      await wait(480);
      for (const material of ['default', 'frosted', 'liquid']) {
        await theme('light', material);
        for (const [trigger, id] of [
          ['noiseQuick', 'noiseMenu'],
          ['sleepTimer', 'sleepMenu'],
        ]) {
          const label = mode + '-' + material + '-' + id;
          const more = !(await shown('#' + trigger));
          const anchor = more ? '#transportMore' : '#' + trigger;
          await open('#' + trigger);
          const menu = '#' + id;
          const boxes = await geometry(label, [menu, anchor]);
          const b = boxes[menu],
            a = boxes[anchor];
          test(label + ' separated from trigger', b.bottom <= a.y - 7 || b.y >= a.bottom + 7);
          await ok(
            label + ' popover above transformed controls',
            'document.getElementById("' +
              id +
              '").matches(":popover-open")&&document.getElementById("' +
              id +
              '").parentElement===document.body'
          );
          if (material === 'liquid') await snap('04-' + label, 40);
          if (id === 'sleepMenu') {
            await tap('#sleepMenu [data-sleep="15"]');
            await ok(
              label + ' dismiss on timer selection',
              'state.sleep.mode==="time"&&state.sleep.endAt>Date.now()&&document.getElementById("sleepMenu").hidden'
            );
            await e('setSleepTimer("0")');
          } else {
            await tap('#noiseMenu [data-noise-preset=rain]');
            await ok(
              label + ' applies rain in place',
              'state.noisePreset==="rain"&&!document.getElementById("noiseMenu").hidden'
            );
            await back();
            await ok(
              label + ' Escape restores trigger',
              'document.activeElement.id==="noiseQuick"&&document.getElementById("noiseMenu").hidden'
            );
          }
          if (await shown('#transportPalette')) await back();
        }
      }
    }
    await open('#noiseQuick');
    await page('audio:.noise-setting');
    await ok(
      'settings dismisses noise sheet',
      '!document.getElementById("noiseMenu").matches(":popover-open")'
    );
    await tap('#openNoiseFromPanel');
    await ok(
      'full noise settings return to playback menu',
      'document.getElementById("noiseMenu").matches(":popover-open")&&!document.getElementById("effectPanel").classList.contains("open")'
    );
    await back();
    await go('standard');
    await wait(500);
    // The directory test assumes that the last departure was from home.
    // Prove both restorations using actual navigation instead of clearing data.
    await tap('#openPanel');
    await ok(
      'reopen last full setting after quick tools',
      "document.getElementById('effectPanel').dataset.settingsDestination==='.storage-layout-setting'"
    );
    await tap('#settingsBack');
    await ok('return to directory', "document.getElementById('effectPanel').hasAttribute('data-directory')");
    await tap('#closePanel');
    await require('../qa-settings-usability')(ctx);

    // Keep the real layout and candidate renderer, with a local lookup service.
    await runJS(async () => {
      const root = document.getElementById('matchingDialog'),
        sheet = root.cloneNode(true);
      root.replaceWith(sheet);
      const candidates = Array.from({ length: 22 }, (_, i) => ({
        title: '沿海漫游 · 音乐会版 / A long title '.repeat(i === 2 ? 7 : 1),
        artist: '沈屿',
        album: '潮汐',
        duration: 124 + i,
        version: '现场',
        platform: ['netease', 'qq', 'kugou'][i % 3],
        id: String(i),
      }));
      await TrackMatching.mount(sheet, {
        matchGet: async () => ({ pure: true }),
        matchCandidates: async () => ({ candidates }),
        matchCancel: async () => {},
      }).open();
    });
    await wait(440);
    await tap('#matchSearch');
    await e("document.getElementById('matchCandidates').scrollTop=100000");
    await wait(390);
    await geometry('matching-end', [
      '#matchingClose',
      '#matchCandidates',
      '#matchingDialog > footer',
      '#matchCandidates .match-candidate:last-child',
    ]);
    await ok(
      'only the long result list needs to scroll',
      `(()=>{
      const n=document.getElementById('matchCandidates');
      return n.children.length===22&&n.scrollTop>0&&n.scrollWidth<=n.clientWidth+1&&document.getElementById('matchingDialog').scrollTop===0;
    })()`
    );
    await snap('03-matching-long-results', 50);
    await back();
    await ok('native Escape dismisses matching dialog', "!document.getElementById('matchingDialog').open");
  } finally {
    fixtures.close();
  }
};

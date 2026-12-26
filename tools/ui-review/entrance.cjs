'use strict';
module.exports = async function entrance({ theme, runJS, go, wait, click, test, snap, e, close, change }) {
  await theme(process.env.RIPPLE_REVIEW_LIGHT ? 'light' : 'dark', process.env.RIPPLE_REVIEW_MAT || 'liquid');
  const text = '窗外最后一盏灯亮了，车站渐渐安静下来';
  await runJS((txt) => {
    state.autoHide = false;
    state.comfortMotion = false;
    syncComfortMotion();
    const words = Array.from(txt, (text, i) => ({
      text,
      startTime: i * 0.13 + (i > 6 ? 1.45 : 0),
      endTime: (i + 1) * 0.13 + (i > 6 ? 1.45 : 0),
    }));
    setLyrics([
      { text: txt, t: 0, words },
      { t: 5, text: '从这里看见天光' },
    ]);
    ListeningStudio.quickWrite('appearance', 'words');
    MusicSpace.seek(0.1);
    window.previewOriginal = JSON.stringify(state.lyrics);
  }, text);
  await wait(310);
  await click('#duetTuneLyrics');
  await wait(370);
  const metrics = () =>
    runJS(() => {
      const d = document.querySelector('#playerTuning .qt-verse'),
        spans = [...d.querySelectorAll('.lyric-unit')],
        p = ListeningStudio.previewLine();
      return {
        text: d.textContent,
        words: p.words?.length,
        reveal: d.dataset.reveal,
        stamp: d.dataset.timing,
        overflow: d.scrollWidth - d.clientWidth,
        groups: [...d.querySelectorAll('.lyric-phrase')].map((n) => n.textContent),
        swept: spans.filter((n) => n.style.getPropertyValue('--sung') === '100.0%').length,
        paint: spans.every((n) => getComputedStyle(n).backgroundClip === 'text'),
        synced: window.previewOriginal === JSON.stringify(state.lyrics),
      };
    });
  const start = await metrics();
  console.log('start', JSON.stringify(start));
  test(
    'timed cues available in preview',
    start.words === Array.from(text).length &&
      start.reveal === 'words' &&
      start.paint &&
      start.synced &&
      start.overflow <= 1
  );
  test('do not split a two syllable word', start.groups.includes('最后'));
  await click('#playerTuning [data-tool=replay]');
  await wait(695);
  const mid = await metrics();
  console.log('mid', mid.swept);
  test('preview holds time in the gap', mid.swept === 7 && mid.synced);
  await snap('sample', 80);
  await wait(1880);
  const end = await metrics();
  test('replay completes at same clock', end.synced && end.swept === start.words);
  await runJS(() => {
    MusicSpace.seek(5.1);
  });
  await wait(640);
  console.log('plain', JSON.stringify(await metrics()));
  const plain = await metrics();
  test('plain has no fabricated cue', plain.synced && !plain.words && plain.text === '从这里看见天光');
  await click('#playerTuning [data-tool=close]');
  await wait(380);
  await runJS(() => {
    MusicSpace.seek(0.1);
    ListeningStudio.openMenu('歌词出现', true);
  });
  await wait(495);
  await snap('desktop', 50);
  const before = await e("document.querySelector('.studio-reveal-preview p')?.textContent");
  test('full settings starts with current cue', before === text);
  await runJS(() => MusicSpace.seek(5.1));
  await wait(240);
  await click('.studio-reveal-preview button');
  await wait(370);
  test(
    'replay in full settings picks up next cue',
    await e("document.querySelector('.studio-reveal-preview p')?.textContent==='从这里看见天光'")
  );

  const scopeButton = '#studioMenu [data-menu-key="entrance-scope"]';
  const choose = (name) => '#studioMenu [data-menu-key="option-' + name + '"]';
  const tap = async (selector) => {
    await runJS(
      (s) => document.querySelector(s)?.scrollIntoView({ block: 'center', behavior: 'instant' }),
      selector
    );
    await wait(95);
    await click(selector);
    await wait(245);
  };
  const confirm = async (title, kind, local, mode = 'standard', expectedFocus) => {
    const result = await runJS(() => {
      const current = ListeningStudio.quickRead(),
        menu = document.getElementById('studioMenu');
      const marks = [...menu.querySelectorAll('.studio-option[aria-pressed=true] strong')].map(
        (n) => n.textContent
      );
      const title = menu.querySelector('.studio-mode-intro h3')?.textContent;
      const scope = menu.querySelector('.scope-choice');
      return {
        id: current.id,
        panel: title,
        model: current.label,
        scope: scope?.getAttribute('aria-pressed'),
        private: current.local.entrance,
        active: current.appearance,
        global: ListeningStudio.sharedAppearance(),
        label: current.entrances.find(([id]) => id === current.appearance)?.[1],
        marks,
        focus: document.activeElement?.dataset.menuKey || document.activeElement?.id,
      };
    });
    console.log(title, JSON.stringify(result));
    test(
      title,
      result.id === mode &&
        result.panel === result.model &&
        result.active === kind &&
        result.private === local &&
        result.scope === String(local) &&
        result.global === 'words' &&
        result.marks.length === 1 &&
        result.label === result.marks[0] &&
        (!expectedFocus || result.focus === expectedFocus)
    );
  };
  await confirm('single active global choice', 'words', false);
  await tap(scopeButton);
  await confirm('scope change keeps focus', 'words', true, 'standard', 'entrance-scope');
  await tap(choose('随唱浮现'));
  await confirm('local reveal and global stay independent', 'veil', true);
  await snap('private', 150);
  await tap(scopeButton);
  await confirm('restored global', 'words', false);
  await tap(scopeButton);
  await confirm('remembered earlier reveal', 'veil', true);
  await tap('#settingsUndo');
  await confirm('undo returns to global', 'words', false);
  await tap(choose('水波接字'));
  await confirm('special effect isolates its scope', 'ripple', true);
  await tap('#settingsUndo');
  await confirm('undo effect and scope in one step', 'words', false);
  await tap(scopeButton);
  await confirm('retained old separate effect', 'veil', true);
  await close();
  await e("switchView('library')");
  await wait(430);
  await e("ListeningStudio.openMenu('歌词出现',true)");
  await wait(420);
  await confirm('open from library shows the active playback choice', 'veil', true);
  await close();
  await e("ListeningStudio.set('stageStyle','folio_rail')");
  await go('stage');
  await wait(260);
  await e("ListeningStudio.openMenu('歌词出现',true)");
  await wait(500);
  await confirm('layout default', 'veil', false, 'stage');
  await tap(choose('浮光折射'));
  await snap('stage-selection', 105);
  await confirm('stage-only selection', 'stageGlass', true, 'stage');
  await tap('#settingsUndo');
  await confirm('return to layout default', 'veil', false, 'stage');
  await close();
  await click('#duetTuneLyrics');
  await wait(450);
  const effectSelector = '#playerTuning [data-tool="appearance"]';
  await change(effectSelector, 'fade');
  await wait(370);
  const quick = await runJS(() => {
    const p = ListeningStudio.quickRead();
    return [
      p.appearance,
      p.local.entrance,
      ListeningStudio.sharedAppearance(),
      document.activeElement?.dataset.tool,
      document.querySelector('#playerTuning [data-tool=scope-entrance]')?.getAttribute('aria-pressed'),
    ];
  });
  console.log('quick reveal', quick);
  test('layout override from quick setting keeps global', quick.join('|') === 'fade|true|words|appearance|true');
  await tap('#playerTuning [data-tool="scope-entrance"]');
  test(
    'revert from the quick setting',
    await e(
      "!ListeningStudio.quickRead().local.entrance&&ListeningStudio.quickRead().appearance==='veil'&&ListeningStudio.sharedAppearance()==='words'"
    )
  );
};

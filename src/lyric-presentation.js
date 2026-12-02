/* Lyrics shared by the player, scene captions and the desktop overlay. */
(function (root) {
  'use strict';

  const layouts = Object.freeze({
    off: [],
    current: ['current'],
    translation: ['translation'],
    'translation-current': ['translation', 'current'],
    'current-next': ['current', 'next'],
    'current-translation': ['current', 'translation'],
    'current-reading': ['current', 'romanization'],
    reading: ['romanization'],
    'reading-current': ['romanization', 'current'],
    'current-translation-reading': ['current', 'translation', 'romanization'],
    'reading-translation-next': ['romanization', 'translation', 'next'],
    triple: ['current', 'translation', 'next'],
    pairs: ['current', 'translation', 'next', 'nextTranslation']
  });

  const sceneSubtitleLayouts = Object.freeze([
    ['auto','场景默认'], ['off','关闭'], ['current','当前句'], ['translation','译文'],
    ['current-next','当前句＋下一句'], ['current-translation','当前句＋译文'], ['current-reading','当前句＋罗马音'],
    ['translation-current','译文＋当前句'], ['triple','当前句＋译文＋下一句'],
    ['reading','罗马音'], ['reading-current','罗马音＋当前句'],
    ['current-translation-reading','当前句＋译文＋罗马音'], ['reading-translation-next','罗马音＋译文＋下一句']
  ]);
  const companionLayouts = Object.freeze([
    ['off','仅原文'], ['translation','原文＋译文'], ['reading','原文＋罗马音'],
    ['current-translation-reading','原文＋译文＋罗马音'], ['triple','原文＋译文＋下一句']
  ]);

  const fallback = {
    sans: ['Noto Sans CJK SC', 'Microsoft YaHei UI', 'PingFang SC', 'Noto Sans JP', 'Yu Gothic UI', 'Noto Sans KR', 'Malgun Gothic', 'Segoe UI', 'sans-serif'],
    serif: ['Noto Serif CJK SC', 'SimSun', 'Songti SC', 'Noto Serif JP', 'Yu Mincho', 'Noto Serif KR', 'Batang', 'Georgia', 'serif'],
    mono: ['Cascadia Mono', 'Sarasa Mono SC', 'Noto Sans Mono CJK SC', 'Microsoft YaHei UI', 'Yu Gothic UI', 'Malgun Gothic', 'monospace'],
    cursive: ['Ripple WenKai', 'KaiTi', 'Kaiti SC', 'Yu Mincho', 'Malgun Gothic', 'cursive']
  };
  const generic = new Set(['sans-serif', 'serif', 'monospace', 'cursive', 'system-ui']);
  const fontLoads = new Map();
  const shapedStacks = new Map();

  function fontStack(stack = '', language = '') {
    const key=stack+'|'+language;
    if (shapedStacks.has(key)) return shapedStacks.get(key);
    const families = stack.split(',').map(family => family.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
    const last = families.at(-1);
    const kind = last === 'monospace' ? 'mono' : last === 'serif' || last === 'cursive' ? last : 'sans';
    const used = new Set();
    const serif=kind==='serif'||kind==='cursive';
    const localized=language==='ja'?(serif?['Yu Mincho','Noto Serif JP','Hiragino Mincho ProN']:['Yu Gothic','Noto Sans JP','Meiryo'])
      :language==='ko'?(serif?['Batang','Noto Serif KR']:['Malgun Gothic','Noto Sans KR']):[];
    const result=[...localized,...families.filter(family => !generic.has(family)), ...fallback[kind]]
      .filter(family => {
        const key = family.toLowerCase();
        if (used.has(key)) return false;
        used.add(key);
        return true;
      })
      .map(family => generic.has(family) ? family : `"${family}"`)
      .join(', ');
    shapedStacks.set(key,result);
    return result;
  }

  function language(text) {
    if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja';
    if (/\p{Script=Hangul}/u.test(text)) return 'ko';
    return '';
  }

  function tagLanguage(node,text) {
    const locale=language(text);
    if (locale) node.lang=locale;
    else if (node.hasAttribute('lang')) node.removeAttribute('lang');
  }

  const hasSubtitleLayout=layout=>Object.hasOwn(layouts,layout);
  function lyricSection(line, next, time){
    if(!line)return next?'prelude':'empty';
    if(!next)return 'singing';
    // A real end from timed words can mark a rest. Ordinary LRC leaves the line visible.
    const end=line.words?.at(-1)?.endTime;
    return Number.isFinite(end)&&end>=line.t&&next.t-end>=5.5&&time>=end+.8?'interlude':'singing';
  }

  function subtitleRows(layout, text, previewUpcoming = false) {
    if (!Object.hasOwn(layouts, layout) || layout === 'off') return [];
    const rows = layouts[layout].filter(role => typeof text[role] === 'string' && text[role].trim());
    return !rows.length && previewUpcoming && typeof text.next === 'string' && text.next.trim() ? ['next'] : rows;
  }

  function companionRows(layout, line, next, translation = true, hasNext = false) {
    const text = { translation: translation ? line?.trans : '', romanization: line?.romanization,
      next: hasNext ? '' : next?.text };
    return subtitleRows(layout, text).map(role => ({role, text:text[role]}));
  }

  function handoffTiming(start, end, previousStart, style = 'overlap') {
    const duration = end - start;
    const previousDuration = start - previousStart;
    if (style === 'cut' || !Number.isFinite(previousDuration) || !Number.isFinite(duration)
      || previousDuration < .10 || duration < .10) {
      return { enter: 0, exit: 0, distance: 0, axis: 'y' };
    }
    const span = Math.min(duration, previousDuration);
    const swift = span < .24;
    return {
      enter: Math.min(swift ? .09 : .32, span * .49),
      exit: Math.min(swift ? .066 : .24, span * .38),
      distance: swift ? 3 : style === 'glide' ? 15 : 9,
      axis: style === 'glide' ? 'x' : 'y'
    };
  }

  function handoffFrame(timing, age, direction = 1) {
    if (age < 0 || age >= Math.max(timing.enter, timing.exit)) return null;
    const enter = Math.min(1, age / timing.enter);
    const exit = Math.min(1, age / timing.exit);
    const arrival = enter * enter * (3 - 2 * enter);
    const departure = exit * exit * (3 - 2 * exit);
    const distance = timing.distance * direction;
    return {
      inOpacity: .48 + .52 * arrival,
      inX: timing.axis === 'x' ? distance * (1 - arrival) : 0,
      inY: timing.axis === 'y' ? distance * (1 - arrival) : 0,
      light: Math.sin(Math.PI * enter) ** 1.35,
      outOpacity: .86 * (1 - departure),
      outX: timing.axis === 'x' ? -distance * departure : 0,
      outY: timing.axis === 'y' ? -distance * departure : 0
    };
  }

  function paintHandoff(host, ghost, frame) {
    if (!frame) {
      if (!host.hasAttribute('data-lyric-handoff')) return;
      host.removeAttribute('data-lyric-handoff');
      host.style.removeProperty('--cue-light');
      ghost.hidden = true;
      return;
    }
    if (!host.hasAttribute('data-lyric-handoff')) host.setAttribute('data-lyric-handoff', '');
    host.style.setProperty('--cue-in-alpha', frame.inOpacity.toFixed(3));
    host.style.setProperty('--cue-light',frame.light.toFixed(3));
    host.style.setProperty('--cue-in-shift', `${frame.inX.toFixed(2)}px ${frame.inY.toFixed(2)}px`);
    ghost.style.opacity = frame.outOpacity.toFixed(3);
    ghost.style.translate = `${frame.outX.toFixed(2)}px ${frame.outY.toFixed(2)}px`;
    ghost.hidden = frame.outOpacity < .018;
  }

  function fontVersion(family) {
    if (!family || !root.document?.fonts) return 0;
    if (!fontLoads.has(family)) {
      fontLoads.set(family, 0);
      root.document.fonts.load(`400 48px ${family}`, '雨落青灯 夜航 あの夜 Blue hour')
        .catch(() => [])
        .then(() => {
          fontLoads.set(family, 1);
          root.dispatchEvent(new Event('lyricfontready'));
        });
    }
    return fontLoads.get(family);
  }

  const api = { fontStack, fontVersion, language, tagLanguage, hasSubtitleLayout, lyricSection, subtitleRows, companionRows, companionLayouts, sceneSubtitleLayouts, handoffTiming, handoffFrame, paintHandoff };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LyricPresentation = api;
})(typeof window === 'undefined' ? globalThis : window);

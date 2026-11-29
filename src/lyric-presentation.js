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
    triple: ['current', 'translation', 'next'],
    pairs: ['current', 'translation', 'next', 'nextTranslation']
  });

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

  function subtitleRows(layout, text, previewUpcoming = false) {
    if (!Object.hasOwn(layouts, layout) || layout === 'off') return [];
    const rows = layouts[layout].filter(role => typeof text[role] === 'string' && text[role].trim());
    return !rows.length && previewUpcoming && typeof text.next === 'string' && text.next.trim() ? ['next'] : rows;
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

  function indexAt(lines, time) {
    const list = Array.isArray(lines) ? lines : [];
    if (root.ListeningEngine?.indexAt) return root.ListeningEngine.indexAt(list, time);
    let left = 0, right = list.length;
    while (left < right) {
      const center = (left + right) >>> 1;
      if (list[center].t <= time) left = center + 1;
      else right = center;
    }
    return left - 1;
  }

  // Platform word clocks stay "逐词同步". Plain LRC has no word clock, so any word motion is "逐词估算".
  function precision(line) {
    const words = Array.isArray(line?.words) ? line.words : [];
    let timed = words.length > 0;
    let previous = -Infinity;
    for (const word of words) {
      if (typeof word?.text !== 'string' || !Number.isFinite(word.startTime) || !Number.isFinite(word.endTime)
        || word.endTime < word.startTime || word.startTime < previous) {
        timed = false;
        break;
      }
      previous = word.startTime;
    }
    return timed
      ? { precision: 'word', label: '逐词同步' }
      : { precision: 'line', label: '逐词估算' };
  }

  function cue(lines, mediaTime, offsetMs = 0) {
    const list = Array.isArray(lines) ? lines : [];
    const media = Number.isFinite(mediaTime) ? mediaTime : 0;
    const offset = Number.isFinite(Number(offsetMs)) ? Number(offsetMs) : 0;
    const time = media - offset / 1000;
    const index = indexAt(list, time);
    const line = index >= 0 ? list[index] : null;
    const next = index >= 0 && index + 1 < list.length ? list[index + 1] : null;
    const previous = index > 0 ? list[index - 1] : null;
    const kind = line ? precision(line) : { precision: 'none', label: '' };
    return {
      time,
      mediaTime: media,
      offset,
      index,
      line,
      next,
      previous,
      text: line?.text || '',
      translation: line?.trans || '',
      romanization: line?.romanization || '',
      words: line?.words,
      precision: kind.precision,
      precisionLabel: kind.label
    };
  }

  const api = { fontStack, fontVersion, language, tagLanguage, subtitleRows, handoffTiming, handoffFrame, paintHandoff, indexAt, precision, cue };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LyricPresentation = api;
})(typeof window === 'undefined' ? globalThis : window);

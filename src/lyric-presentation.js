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
  const desktopLargeChoices=Object.freeze([['original','原文'],['translation','译文'],['romanization','罗马音']]);
  const desktopSmallChoices=Object.freeze([['auto','自动补充'],...desktopLargeChoices,['off','隐藏']]);

  function desktopGroupProfile(profile) {
    const role=(key,choices,defaultRole)=>choices.some(([id])=>id===profile?.[key])?profile[key]:defaultRole;
    return {
      count:Number(profile?.count)===1?1:2,
      large:role('large',desktopLargeChoices,'original'),small:role('small',desktopSmallChoices,'auto'),
      nextLarge:role('nextLarge',desktopLargeChoices,'original'),nextSmall:role('nextSmall',desktopSmallChoices,'auto')
    };
  }

  function desktopGroups(profile,current,next,preview=false) {
    const config=desktopGroupProfile(profile);
    function group(text,large,small) {
      const pick=role=>typeof text?.[role]==='string'&&text[role].trim()?{role,text:text[role]}:null;
      const primary=pick(large)||pick('original')||pick('translation')||pick('romanization');
      if(!primary)return {primary:null,companion:null};
      const alternates=(small==='auto'?['translation','romanization','original']:[small])
        .filter(role=>role!=='off'&&role!==primary.role);
      return {primary,companion:alternates.map(pick).find(line=>line&&line.text.trim()!==primary.text.trim())||null};
    }
    const first=group(current,config.large,config.small);
    if(!first.primary&&preview)return {current:group(next,config.large,config.small),next:null,preview:true};
    return {current:first,next:config.count===2&&first.primary?group(next,config.nextLarge,config.nextSmall):null,preview:false};
  }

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

  const customSubtitlePrefix='rows:';
  const subtitleContent=Object.freeze([
    ['current','当前句'],['translation','译文'],['romanization','罗马音'],['next','下一句']
  ]);
  const subtitleSlotChoices=index=>subtitleContent.filter(([role])=>index===0?role!=='next':role!=='current');
  function customSubtitleRoles(layout){
    if(typeof layout!=='string'||!layout.startsWith(customSubtitlePrefix))return null;
    const roles=layout.slice(customSubtitlePrefix.length).split('+');
    if(roles.length>3||new Set(roles).size!==roles.length)return null;
    return roles.every((role,index)=>subtitleSlotChoices(index).some(([value])=>value===role))?roles:null;
  }
  const encodeSubtitleRoles=roles=>customSubtitlePrefix+roles.join('+');
  function resizeSubtitleSlots(layout,count){
    const configured=customSubtitleRoles(layout);
    const preset=Object.hasOwn(layouts,layout)?layouts[layout]:null;
    const total=[1,2,3].includes(Number(count))?Number(count):1;
    const initial=configured||((preset?.length&&preset[0]!=='next')?[preset[0]]:['current']);
    const roles=initial.slice(0,total);
    while(roles.length<total){
      const choices=subtitleSlotChoices(roles.length);
      const candidate=[...(preset||[]),...choices.map(([role])=>role)]
        .find(role=>!roles.includes(role)&&choices.some(([value])=>value===role));
      roles.push(candidate);
    }
    return encodeSubtitleRoles(roles);
  }
  function setSubtitleSlot(layout,index,role){
    const roles=customSubtitleRoles(layout);
    if(!roles||index<0||index>=roles.length||!subtitleSlotChoices(index).some(([value])=>value===role))return layout;
    const conflict=roles.indexOf(role),previous=roles[index];
    roles[index]=role;
    if(conflict>=0&&conflict!==index){
      const choices=subtitleSlotChoices(conflict);
      roles[conflict]=choices.some(([value])=>value===previous)?previous:choices.find(([value])=>!roles.includes(value))[0];
    }
    return encodeSubtitleRoles(roles);
  }
  const hasSceneSubtitleLayout=layout=>sceneSubtitleLayouts.some(([id])=>id===layout)||Boolean(customSubtitleRoles(layout));
  function lyricSection(line,next,time,mediaEnd){
    if(!line)return next?'prelude':'empty';
    // Only authored word endings can identify a rest inside a lyric line.
    const end=line.words?.at(-1)?.endTime;
    if(!Number.isFinite(end)||end<line.t||time<end+.8)return 'singing';
    if(next)return next.t-end>=5.5?'interlude':'singing';
    return Number.isFinite(mediaEnd)&&mediaEnd-end>=3.5&&time<=mediaEnd?'outro':'singing';
  }
  function lyricRestWeight(section,line,next,time){
    if(section==='instrumental')return 1;
    if(!['prelude','interlude','outro'].includes(section))return 0;
    const from=section==='prelude'?0:line.words.at(-1).endTime+.8;
    const nextCue=next?.t??Infinity;
    const amount=Math.max(0,Math.min(1,(time-from)/.72,(nextCue-time)/.92));
    return amount*amount*(3-2*amount);
  }

  function subtitleRows(layout, text, previewUpcoming = false) {
    if(layout==='off')return [];
    const custom=customSubtitleRoles(layout);
    const configured=custom||(Object.hasOwn(layouts,layout)?layouts[layout]:null);
    if(!configured)return [];
    const available=role=>typeof text[role]==='string'&&text[role].trim();
    const rows=[];
    let useNext=Boolean(previewUpcoming&&available('next')&&!configured.includes('next'));
    for(const role of configured){
      if(available(role))rows.push(role);
      else if(custom&&useNext&&(role==='romanization'||role==='translation')){
        rows.push('next');
        useNext=false;
      }
    }
    return !rows.length&&useNext?['next']:rows;
  }

  function companionRows(layout, line, next, translation = true, hasNext = false) {
    const text = { translation: translation ? line?.trans : '', romanization: line?.romanization,
      next: hasNext ? '' : next?.text };
    return subtitleRows(layout, text).map(role => ({role, text:text[role]}));
  }

  function stageCaptionRows(layout, voices, next, translation = true) {
    const normalize = text => text.trim().normalize('NFC').replace(/\s+/gu, ' ');
    const seen = new Set(voices.map(line => normalize(line.text || '')));
    const rows = new Map();
    // Read both voices before the shared preview, so it cannot hide a real companion.
    for (const [voice, line] of voices.entries()) {
      for (const {role, text} of companionRows(layout, line, null, translation)) {
        const key = normalize(text);
        if (seen.has(key)) continue;
        seen.add(key);
        if (!rows.has(role)) rows.set(role, []);
        rows.get(role).push({voice, text:text.trim()});
      }
    }
    const preview = voices.length && companionRows(layout, null, next).find(row => row.role === 'next');
    if (preview && !seen.has(normalize(preview.text))) rows.set('next', [{voice:0, text:preview.text.trim()}]);
    const order = Object.hasOwn(layouts,layout) ? layouts[layout] : [];
    return order.flatMap(role => rows.has(role) ? [{role, cells:rows.get(role)}] : []);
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
    const leaving = -distance * (.32 + .68 * departure);
    return {
      inOpacity: .78 + .22 * arrival,
      inX: timing.axis === 'x' ? distance * (1 - arrival) : 0,
      inY: timing.axis === 'y' ? distance * (1 - arrival) : 0,
      light: .82 * Math.sin(Math.PI * enter) ** 1.35,
      outOpacity: .44 * (1 - departure) ** 2,
      outX: timing.axis === 'x' ? leaving : 0,
      outY: timing.axis === 'y' ? leaving : 0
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

  const api = { fontStack, fontVersion, language, tagLanguage, hasSceneSubtitleLayout, subtitleSlotChoices, customSubtitleRoles, resizeSubtitleSlots, setSubtitleSlot, lyricSection, lyricRestWeight, subtitleRows, companionRows, stageCaptionRows, companionLayouts, sceneSubtitleLayouts, desktopLargeChoices, desktopSmallChoices, desktopGroupProfile, desktopGroups, handoffTiming, handoffFrame, paintHandoff };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LyricPresentation = api;
})(typeof window === 'undefined' ? globalThis : window);

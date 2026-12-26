/* Measured lyric layouts that don't require a background renderer. */
(function (root) {
  'use strict';

  const modes = {
    folio_contact: { before: 1, after: 1, motion: 'words', label:'唱片侧写' },
    folio_arcade: { before: 0, after: 1, motion: 'words', label:'弦上诗笺' },
    folio_cut: { before: 0, after: 0, motion: 'phrase', label:'对白分镜' },
    folio_still: { before: 0, after: 2, motion: 'normal', label: '静读' },
    folio_glow: { before: 0, after: 2, motion: 'words', label: '流光唱词' },
    folio_steps: { before: 1, after: 2, motion: 'phrase', label: '分栏云阶' },
    folio_press: { page: 8, motion: 'normal', label: '夜报' },
    folio_rail: { before: 2, after: 2, motion: 'veil', label: '墨轨' },
    folio_voice: { before: 0, after: 0, motion: 'phrase', label: '分节独白' },
    folio_scatter: { before: 0, after: 0, motion: 'phrase', label: '词岛' },
    folio_ensemble: { before: 3, after: 0, motion: 'words', label: '合唱信笺' },
    folio_loop: { before: 0, after: 1, motion: 'highlight', label: '回音字环' },
    folio_clock: { before: 2, after: 2, motion: 'fade', label: '摆轮诗行' },
    folio_paint: { before: 1, after: 0, motion: 'normal', label: '凝彩字印' },
    folio_frames: { before: 1, after: 1, motion: 'phrase', label: '留光分镜' }
  };
  const has = id => Object.hasOwn(modes, id);

  function plan(id, index, count) {
    if (!has(id) || count < 1 || index < 0) return [];
    const { page, before, after } = modes[id];
    const start = page ? Math.floor(index / page) * page : Math.max(0, index - before);
    const end = Math.min(count, page ? start + page : index + after + 1);
    return Array.from({ length: Math.max(0, end - start) }, (_, offset) => ({
      index: start + offset,
      role: start + offset === index ? 'current' : start + offset < index ? 'before' : 'after',
      headline: Boolean(page && offset === 0)
    }));
  }

  const paintDirections = Object.freeze(['left', 'right', 'up', 'down', 'swing', 'stamp']);
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const restLabels = Object.freeze({ prelude:'前奏', interlude:'间奏', outro:'尾奏', instrumental:'纯音乐' });

  function chapters(lines) {
    const cues = [];
    for (const [index,line] of lines.entries()) {
      const end = line.words?.at(-1)?.endTime;
      const tail = Number.isFinite(end) && end >= line.t ? end : -Infinity;
      const previous = cues.at(-1);
      if (previous?.time === line.t) {
        previous.last = index;
        previous.end = Math.max(previous.end,tail);
      } else cues.push({ first:index,last:index,time:line.t,end:tail });
    }
    const map = Array(lines.length);
    let chapter = 0, start = 0;
    const closes = /[.!?。！？；;][\p{Pe}\p{Pf}"'’”]*$/u;
    for (const [position,cue] of cues.entries()) {
      const previous = cues[position-1];
      if (previous) {
        const count = position-start;
        const gap = cue.time-previous.time;
        const timedBreak = Number.isFinite(previous.end) && cue.time-previous.end >= 5.5;
        const phraseBreak = count >= 3 && gap >= .36 && closes.test((lines[previous.last].text||'').trimEnd());
        if (timedBreak || phraseBreak || (count >= 6 && gap >= .18) || count >= 8) {
          chapter++;
          start = position;
        }
      }
      const frame = { chapter, opening:position===start, before:cues[position-1]?.last, after:cues[position+1]?.last };
      for (let index = cue.first; index <= cue.last; index++) map[index] = frame;
    }
    return map;
  }

  function chapterRows(frame,index) {
    if (!frame) return [];
    return [[frame.before,'before'],[index,'current'],[frame.after,'after']]
      .filter(([i])=>i!==undefined)
      .map(([index,role])=>({index,role}));
  }

  function scatterPlacement(sizes, width, height) {
    if (!sizes.length || sizes.length > 9) return [];
    const inset = 8, gap = 12;
    const spots = [];
    for (let row = 1; row <= 5; row++) {
      for (let column = 1; column <= 7; column++) spots.push({ x: width * column / 8, y: height * row / 6 });
    }
    const priority = sizes.map((size, index) => ({ ...size, index })).sort((a, b) => b.width - a.width);
    const placed = [];
    for (const item of priority) {
      const { index, width: w, height: h } = item;
      if (w + 2 * inset > width || h + 2 * inset > height) return [];
      const lead = placed.length === 0;
      const targetX = lead ? width * .5 : width * (index % 2 ? .78 : .22);
      const targetY = lead ? height * .48 : height * (index % 3 === 0 ? .23 : .76);
      const candidates = spots.map(({ x, y }) => ({
        x: clamp(x - w / 2, inset, width - w - inset),
        y: clamp(y - h / 2, inset, height - h - inset)
      }));
      let best, min = Infinity;
      for (const point of candidates) {
        if (placed.some(p => point.x < p.x + p.width + gap && point.x + w + gap > p.x
          && point.y < p.y + p.height + gap && point.y + h + gap > p.y)) continue;
        const cost = Math.hypot((point.x + w / 2 - targetX) / width, (point.y + h / 2 - targetY) / height);
        if (cost < min) { min = cost; best = point; }
      }
      if (!best) return [];
      placed.push({ ...best, width: w, height: h, index, lead });
    }
    return placed.sort((a, b) => a.index - b.index);
  }

  function arcPlacement(widths, width, fontSize) {
    const spacing = fontSize * .055;
    const total = widths.reduce((sum, value) => sum + value + spacing, -spacing);
    if (!widths.length || total <= 0 || total > width * .96) return [];
    const radius = Math.max(width * .44, total / 1.45);
    let cursor = -total / 2;
    return widths.map(value => {
      const angle = (cursor + value / 2) / radius;
      cursor += value + spacing;
      return { x: radius * Math.sin(angle), y: radius * (1 - Math.cos(angle)), angle: angle * 180 / Math.PI };
    });
  }

  function clockPlacement(heights, activeIndex, width, height) {
    if (activeIndex < 0 || !heights.length) return [];
    const radius = Math.min(width * .67, height * 1.4);
    const centers = Array(heights.length).fill(0);
    const gap = clamp(height * .035, 8, 16);
    for (const direction of [-1, 1]) {
      for (let i = activeIndex + direction; i >= 0 && i < heights.length; i += direction) {
        centers[i] = centers[i - direction] + direction * ((heights[i - direction] + heights[i]) / 2 + gap);
      }
    }
    if (centers.some((y, i) => Math.abs(y) + heights[i] / 2 > height / 2 || Math.abs(y) >= radius)) return [];
    return centers.map(y => ({ x: radius - Math.sqrt(radius * radius - y * y), y, angle: clamp(Math.asin(y / radius) * 180 / Math.PI, -14, 14) }));
  }

  function paintFrame(index, elapsed, duration, quiet, chosen) {
    if (quiet || duration < .1) return { x: 0, y: 0, angle: 0, scale: 1, alpha: 1 };
    const progress = clamp(elapsed / Math.min(.46, duration * .63), 0, 1);
    const remain = (1 - progress) ** 3;
    const style = paintDirections.includes(chosen) ? chosen : paintDirections[index % paintDirections.length];
    const x = style === 'left' ? -1.15 : style === 'right' ? 1.15 : 0;
    const y = style === 'up' ? -.62 : style === 'down' || style === 'swing' ? .62 : 0;
    return { x: x * remain, y: y * remain, angle: style === 'swing' ? -10 * remain : 0,
      scale: 1 + remain * (style === 'stamp' ? .23 : -.04), alpha: 1 - remain * .55 };
  }

  function create() {
    let host, key, previousLines, active, activeBody, upcoming, geometryBody, geometryText, geometryDirty = true;
    let cues = [], chapterMap = [];
    let previousFrame, transition, resizeObserver, typographyObserver, fonts;
    function hide() {
      if (host) host.hidden = true;
      transition?.outgoing?.remove();
      key = '';
      previousFrame = null;
      transition = null;
      cues = [];
    }

    let fitDirty=true;
    function invalidateGeometry() { geometryDirty=fitDirty=true; }

    // Keep the current sentence and its translation together. Adjacent cues
    // remain scrollable. Measure actual typeset rows only on a layout change.
    function fitCue(body,lyric){
      if(!body.clientHeight)return;
      fitDirty=false;
      delete body.dataset.geometry;
      delete lyric.dataset.geometry;
      const rows=[...body.querySelectorAll('.folio-row:is([data-role=current],[data-role=co-current])')];
      const main=lyric.parentElement;
      const scope=main.closest('.folio-duet,.folio-rail-current,.folio-frame-feature')||main;
      const nodes=rows.flatMap(row=>[row,...row.querySelectorAll('.folio-line,.folio-translation')]);
      for(const node of nodes)node.style.fontSize='';
      const view=getComputedStyle(body);
      const rails=scope.classList.contains('folio-rail-current');
      const gutters=rails?2*(parseFloat(view.rowGap)||0):0;
      const height=Math.max(36,body.clientHeight-parseFloat(view.paddingTop)-parseFloat(view.paddingBottom)-gutters-6);
      const fits=()=>scope.offsetHeight<=height+1&&rows.every(row=>row.scrollWidth<=row.clientWidth+2);
      if(!fits()){
        const sizes=nodes.map(node=>[node,parseFloat(getComputedStyle(node).fontSize)]);
        const resize=amount=>{
          for(const [node,base] of sizes){
            const min=node.matches('.folio-line')?14:11;
            node.style.fontSize=Math.max(Math.min(base,min),base*amount)+'px';
          }
        };
        let low=0,high=1;
        for(let i=0;i<7;i++){
          const mid=(low+high)/2;
          resize(mid);
          if(fits())low=mid;
          else high=mid;
        }
        resize(low);
      }
      const row=main.getBoundingClientRect(),viewport=body.getBoundingClientRect();
      const start=viewport.top+Math.min(7,parseFloat(view.paddingTop));
      const bottom=viewport.bottom-Math.min(7,parseFloat(view.paddingBottom));
      if(row.top<start)body.scrollTop+=row.top-start;
      else if(row.bottom>bottom)body.scrollTop+=Math.min(row.top-start,row.bottom-bottom);
      // Feather only the scrollable context. A clipped fragment of a coming
      // line should never appear through the translation of the current one.
      const updateEdges=()=>{
        const spare=Math.max(0,body.scrollHeight-body.clientHeight);
        body.toggleAttribute('data-fade-edge',spare>2);
        const area=main.getBoundingClientRect(),screen=body.getBoundingClientRect();
        const fade=(space,scroll)=>scroll<2?0:Math.max(0,Math.min(space-4,42));
        body.style.setProperty('--edge-start',fade(area.top-screen.top,body.scrollTop)+'px');
        body.style.setProperty('--edge-end',fade(screen.bottom-area.bottom,spare-body.scrollTop)+'px');
      };
      updateEdges();
      body.onscroll=updateEdges;
    }
    function destroy() {
      hide();
      resizeObserver?.disconnect();
      typographyObserver?.disconnect();
      fonts?.removeEventListener('loadingdone',invalidateGeometry);
      host?.remove();
      host = previousLines = active = activeBody = upcoming = geometryBody = geometryText = null;
      chapterMap = [];
      resizeObserver = typographyObserver = fonts = null;
      geometryDirty = true;
    }

    function setGeometry(node, frame) {
      node.style.setProperty('--folio-x', `${frame.x}px`);
      node.style.setProperty('--folio-y', `${frame.y}px`);
      node.style.setProperty('--folio-angle', `${frame.angle || 0}deg`);
    }

    function composeGeometry(id, body, lyric) {
      const clock = id === 'folio_clock';
      if (!clock && id !== 'folio_loop' && id !== 'folio_scatter') return;
      const first = lyric.firstElementChild;
      if (!geometryDirty && geometryBody === body && geometryText === first) return;
      geometryDirty = false;
      geometryBody = body;
      geometryText = first;
      if (clock) {
        delete body.dataset.geometry;
        const rows = [...body.querySelectorAll('.folio-row')];
        const frames = clockPlacement(rows.map(node => node.offsetHeight), rows.indexOf(lyric.parentElement), body.clientWidth, body.clientHeight);
        if (frames.length) {
          rows.forEach((node, i) => setGeometry(node, frames[i]));
          body.dataset.geometry = 'clock';
        }
        return;
      }
      delete lyric.dataset.geometry;
      if (lyric.dir === 'rtl') return;
      const nodes = [...lyric.children];
      if (!nodes.length) return;
      const fontSize = parseFloat(getComputedStyle(lyric).fontSize);
      if (id === 'folio_loop') {
        const frames = arcPlacement(nodes.map(node => node.offsetWidth), lyric.clientWidth, fontSize);
        if (!frames.length) return;
        nodes.forEach((node, i) => setGeometry(node, frames[i]));
        const depth = Math.max(...frames.map(frame => frame.y));
        lyric.style.setProperty('--folio-field-height', `${Math.ceil(depth + fontSize * 1.62)}px`);
        lyric.dataset.geometry = 'arc';
      } else {
        const pieces = nodes.filter(node => node.textContent.trim());
        const style = getComputedStyle(body);
        const caption = lyric.nextElementSibling;
        const captionSpace = caption ? caption.offsetHeight + parseFloat(getComputedStyle(caption).marginBlockStart) : 0;
        const height = Math.min(235, body.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - captionSpace - 8);
        if (height < 72) return;
        const frames = scatterPlacement(pieces.map(node => ({ width: node.offsetWidth, height: node.offsetHeight })), lyric.clientWidth, height);
        if (!frames.length) return;
        pieces.forEach((node, i) => {
          node.toggleAttribute('data-lead', frames[i].lead);
          setGeometry(node, frames[i]);
        });
        lyric.style.setProperty('--folio-field-height', `${height}px`);
        lyric.dataset.geometry = 'scatter';
      }
    }

    // Use a phrase's measured interval; only timed words decide syllable
    // progress. A seek evaluates the same geometry directly, with no timer.
    function tracePhrase(body,style,line,next,time,quiet){
      const end=line.words?.at(-1)?.endTime;
      const length=Math.max(.12,(Number.isFinite(end)&&end>line.t?end:next?.t??line.t+5)-line.t);
      const p=quiet?1:clamp((time-line.t)/length,0,1);
      const score=quiet?null:root.ScenePulse?.material?.();
      const swell=score?.crest||0, grain=score?.groove?.high||0;
      if(style==='folio_arcade'){
        const paths=body.ornament;
        for(let i=0;i<paths.length;i++){
          const value=clamp((p*1.43-.088*i)*1.22,0,1);
          paths[i].style.strokeDashoffset=String(1-value*value*(3-2*value));
        }
        body.ornamentLayer.style.transform='scaleY('+(.65+.38*swell+.15*grain).toFixed(3)+')';
      }else if(style==='folio_contact'){
        body.style.setProperty('--print-scale',(1+.052*swell+.029*p).toFixed(3));
      }else{
        body.style.setProperty('--cut-in',(quiet?1:clamp((time-line.t)/Math.min(.52,length*.42),0,1)).toFixed(3));
        body.style.setProperty('--line-travel',p.toFixed(3));
      }
    }
    function setEdition(body,style,artwork,index){
      const doc=body.ownerDocument;
      if(style==='folio_contact'){
        const cover=doc.createElement('figure');
        cover.className='folio-sleeve';
        cover.setAttribute('aria-hidden','true');
        if(artwork){
          const photo=doc.createElement('img');
          photo.alt='';photo.decoding='async';photo.addEventListener('error',()=>photo.remove(),{once:true});
          photo.src=artwork;cover.append(photo);
        }
        body.prepend(cover);
      }else if(style==='folio_arcade'){
        const svg=tag=>doc.createElementNS('http://www.w3.org/2000/svg',tag);
        const filigree=svg('svg');
        filigree.setAttribute('viewBox','0 0 840 122');
        filigree.setAttribute('preserveAspectRatio','none');
        filigree.setAttribute('aria-hidden','true');
        filigree.classList.add('folio-flourish');
        body.ornamentLayer=filigree;
        body.ornament=Array.from({length:7},(_,k)=>{
          const path=svg('path'),lift=(index%3)*14;
          path.setAttribute('d',`M0 101 C170 ${100-9*k} 212 ${lift+6*k} 350 ${69-6*k} S610 ${101-19*k} 840 43`);
          path.setAttribute('pathLength','1');
          path.style.strokeDasharray='1 1';
          path.style.opacity=String(.86-.096*k);
          filigree.append(path);return path;
        });
        body.append(filigree);
      }else if(style==='folio_cut'){
        body.dataset.angle=['near','wide','close'][Math.max(0,index)%3];
      }
    }

    function render(stage, config, decorate) {
      const { id, index, lines, revision, track, time, size, translation, companions='translation', emptyText, entrance, quiet, seeking, seek, paint, artwork, family, weight } = config;
      if (!host) {
        host = stage.ownerDocument.createElement('section');
        host.className = 'folio-stage';
        stage.append(host);
        resizeObserver = new ResizeObserver(invalidateGeometry);
        resizeObserver.observe(host);
        fonts = host.ownerDocument.fonts;
        fonts.addEventListener('loadingdone',invalidateGeometry);
        typographyObserver = new MutationObserver(invalidateGeometry);
        typographyObserver.observe(host.ownerDocument.body,{attributes:true,attributeFilter:['data-lyric-font']});
      }
      host.hidden = false;
      const mode = modes[id];
      const move=quiet?0:config.tuning?.motion??1;
      const lift=move&&config.score&&config.section==='singing'?Math.min(1,(config.score.crest||0)*move):0;
      const reprise=lift*(config.score?.story?.encore||0);
      // Quantised paper and leading changes avoid reflow for small transients.
      const pressure=Math.round(lift*16),turn=Math.round(reprise*16);
      if(host.dataset.pressure!==pressure+'-'+turn){
        host.dataset.pressure=pressure+'-'+turn;
        host.style.setProperty('--folio-pressure',pressure/16);
        host.style.setProperty('--folio-return',turn/16);
      }
      const engine = root.ListeningEngine;
      const framed = id === 'folio_frames';
      const edition=id==='folio_arcade'||id==='folio_contact'||id==='folio_cut';
      const ensemble = id === 'folio_ensemble';
      const singers = ensemble ? engine.vocalIndices(lines,index,time) : [];
      if (framed && (previousLines!==lines || previousFrame?.revision!==revision || previousFrame?.id!==id)) chapterMap = chapters(lines);
      const chapter = framed ? chapterMap[index] : null;
      const rest = framed||edition ? restLabels[config.section] || '' : '';
      const stamp = [id, index, singers.join(','), revision, track?.id, translation, companions, size, emptyText, artwork, family, weight, rest].join('|');
      const delta = time - previousFrame?.time;
      const canTransition = !rest && !!move && !seeking && previousLines === lines && previousFrame?.id === id
        && previousFrame.track === track?.id && previousFrame.seek === seek && previousFrame.revision === revision
        && previousFrame.index >= 0 && previousFrame.index < index && lines[previousFrame.index+1]?.t === lines[index]?.t
        && delta >= 0 && delta < .22;
      if (key !== stamp || previousLines !== lines) {
        const previousRows = new Map();
        let outgoing;
        if (canTransition) {
          const hostRect=host.getBoundingClientRect();
          for (const row of activeBody.querySelectorAll('.folio-row')) {
            const rect=row.getBoundingClientRect();
            previousRows.set(row.dataset.index,rect);
            if (row.contains(active)&&rect.width>0&&rect.height>0) {
              const {fontFamily,fontSize,lineHeight,textAlign,direction}=getComputedStyle(row);
              outgoing={row,rect,hostRect,typography:{fontFamily,fontSize,lineHeight,textAlign,direction}};
            }
          }
        }
        transition = null;
        key = stamp;
        previousLines = lines;
        active = null;
        upcoming = null;
        cues = [];
        host.dataset.layout = id;
        host.setAttribute('aria-label', mode.label);
        host.style.setProperty('--folio-size', size / 100);
        host.style.setProperty('--folio-family',family||'');
        host.style.setProperty('--folio-weight',weight||'');
        if(family)LyricPresentation.fontVersion(family);
        const document = host.ownerDocument;
        const heading = document.createElement('header');
        const label = document.createElement('span');
        const title = document.createElement('strong');
        label.textContent = mode.label;
        if (mode.page && index >= 0) {
          title.textContent = `第 ${String(Math.floor(index / mode.page) + 1).padStart(2, '0')} / ${String(Math.ceil(lines.length / mode.page)).padStart(2, '0')} 版`;
        }
        heading.append(label, title);
        const body = document.createElement('div');
        activeBody = body;
        invalidateGeometry();
        body.className = 'folio-lines';
        body.dir = 'auto';
        const feature = framed && document.createElement('div');
        const context = framed && document.createElement('div');
        if (framed) {
          feature.className = 'folio-frame-feature';
          context.className = 'folio-frame-context';
          body.dataset.shot = rest ? 'rest' : chapter?.opening ? 'opening' : 'detail';
          if (chapter) body.dataset.chapter = String(chapter.chapter);
          body.append(feature,context);
        }
        const rails = id === 'folio_rail' ? ['before', 'current', 'after'].map(role => {
          const group = document.createElement('div');
          group.className = `folio-rail folio-rail-${role}`;
          body.append(group);
          return group;
        }) : null;
        const singer = singers.at(-1) ?? index;
        const peer = singers.length>1 ? singers[0] : undefined;
        const duet = peer!==undefined && document.createElement('div');
        if (duet) duet.className = 'folio-duet';
        const restPreview = rest ? (chapter?.after ?? (index<0&&lines[0]?engine.indexAt(lines,lines[0].t):-1)) : -1;
        let rows = rest
          ? (restPreview>=0 ? [{index:restPreview,role:'after'}] : [])
          : framed ? chapterRows(chapter,index) : plan(id,index,lines.length);
        if (ensemble) {
          rows=rows.filter(row=>singers.includes(row.index)||lines[row.index].t!==lines[index]?.t);
          for(const voice of singers)if(!rows.some(row=>row.index===voice))rows.push({index:voice});
          rows.sort((a,b)=>a.index-b.index);
          rows=rows.map(row=>({...row,role:row.index===singer?'current':row.index===peer?'co-current':'before'}));
        }
        const hasNext = rows.some(row => row.index === index + 1);
        for (const row of rows) {
          const block = document.createElement('article');
          block.className = 'folio-row';
          block.dataset.role = row.role;
          block.dataset.index = String(row.index);
          block.toggleAttribute('data-headline', row.headline);
          const line = lines[row.index];
          const lyric = document.createElement('p');
          lyric.className = 'folio-line';
          lyric.dir = 'auto';
          lyric.textContent = line.text;
          LyricPresentation.tagLanguage(lyric,line.text);
          block.append(lyric);
          const primary = row.role === 'current', concurrent = row.role === 'co-current';
          if (ensemble && !(duet && (primary || concurrent))) {
            const side = row.index % 2;
            block.dataset.side = side ? 'end' : 'start';
            const mark = document.createElement(side || !artwork ? 'span' : 'img');
            mark.className = 'folio-avatar';
            mark.setAttribute('aria-hidden', 'true');
            if (mark.tagName === 'IMG') { mark.src = artwork; mark.alt = ''; }
            block.prepend(mark);
          }
          if (primary || concurrent) {
            if (primary) {
              active = lyric;
              block.setAttribute('aria-current', 'true');
            } else block.setAttribute('aria-label',line.t===lines[index].t?'同起原文':'重叠声部');
            lyric.dir = engine.textDirection(line.text);
            cues.push({node:lyric,line});
            const companionsRows = LyricPresentation.companionRows(companions,line,lines[index+1],translation,hasNext||concurrent);
            if (companionsRows.length) {
              const group = document.createElement('div');
              group.className = 'folio-companions';
              for (const item of companionsRows) {
                const caption = document.createElement('small');
                caption.className = 'folio-translation';
                caption.dataset.role = item.role;
                caption.dir = 'auto';
                LyricPresentation.tagLanguage(caption,item.text);
                caption.textContent = item.text;
                group.append(caption);
              }
              block.append(group);
            }
          }
          if (row.role === 'after' && !upcoming) upcoming = block;
          if (duet && (primary || concurrent)) {
            if (!duet.parentNode) body.append(duet);
            const lane=engine.vocalOverlaps(lines).lanes.get(row.index);
            if(lane!==undefined)block.style.order=String(lane);
            duet.append(block);
            continue;
          }
          const target = framed ? (primary ? feature : context)
            : rails ? rails[['before', 'current', 'after'].indexOf(row.role)] : body;
          target.append(block);
        }
        if (index < 0 || rest) {
          const prelude = document.createElement('p');
          prelude.className = 'folio-prelude';
          prelude.textContent = rest || (lines.length ? '前奏' : emptyText);
          (framed ? feature : body).replaceChildren(prelude);
        }
        if(edition){
          title.textContent=[track?.title,track?.artist].filter(Boolean).join('　·　');
          setEdition(body,id,artwork,index);
        }
        host.replaceChildren(heading, body);
        if (active) {
          if (canTransition) {
            const line=lines[index], next=lines[index+1];
            const pacing=engine.cuePacing(line,next);
            const opening=chapter?.opening && chapter.chapter!==previousFrame.chapter;
            const timing=LyricPresentation.handoffTiming(line.t,line.t+pacing.duration,lines[previousFrame.index]?.t,opening?'glide':'overlap');
            if(timing.enter){
              transition={previousRows,timing,rows:null,direction:active.dir==='rtl'?-1:1};
              if(outgoing&&!body.querySelector('[data-index="'+outgoing.row.dataset.index+'"]')){
                const layer=document.createElement('div');
                layer.className='folio-cue-outgoing';
                layer.setAttribute('aria-hidden','true');
                layer.inert=true;
                const {row,rect,hostRect,typography}=outgoing;
                Object.assign(row.style,typography,{left:rect.left-hostRect.left+'px',top:rect.top-hostRect.top+'px',width:rect.width+'px',translate:'none'});
                layer.append(row);
                host.append(layer);
                transition.outgoing=layer;
              }
            }
          }
        }
      }
      if(previousFrame?.seek!==seek && transition){
        transition.outgoing?.remove();
        transition=null;
        for(const row of activeBody.querySelectorAll('.folio-row')){
          row.style.translate='';
          row.style.removeProperty('--folio-transition-opacity');
        }
      }
      previousFrame = { id, index, time, seek, revision, track:track?.id,chapter:chapter?.chapter };
      if (framed) {
        const strength=quiet ? 0 : rest ? config.restWeight || 0
          : chapter?.opening ? Math.sin(Math.PI*clamp((time-lines[index].t)/.85,0,1)) : 0;
        activeBody.style.setProperty('--folio-shot-light',strength.toFixed(3));
      }
      if(edition&&active&&!rest)tracePhrase(activeBody,id,lines[index],lines[index+1],time,!move);
      if (active && !rest && id !== 'folio_still') {
        const line = lines[index];
        const composed = id === 'folio_loop' || id === 'folio_scatter';
        const kind = entrance || mode.motion;
        const safeKind = composed && active.dir === 'rtl' && !root.StageEntrance?.match(kind,id) && kind !== 'words' && !engine.isInk(kind) ? 'phrase' : kind;
        for (const cue of cues) {
          const nextIndex=ensemble?engine.indexAt(lines,cue.line.t)+1:index+1;
          decorate(cue.node,cue.line,time,lines[nextIndex],safeKind,id);
        }
        if(fitDirty)fitCue(activeBody,active);
        composeGeometry(id, activeBody, active);
        if (id === 'folio_loop' && upcoming) {
          const lead = Math.min(.42, (lines[index + 1].t - lines[index].t) * .42);
          const remaining = lines[index + 1].t - time;
          const visibility = quiet || lead < .04 ? 1 : .38 + .62 * clamp(1 - remaining / lead, 0, 1);
          upcoming.style.opacity = visibility.toFixed(3);
        }
        if (id === 'folio_paint') {
          const duration = lines[index + 1] ? lines[index + 1].t - line.t : 6;
          const frame = paintFrame(index, time - line.t, duration, !move, paint);
          active.style.transform = `translate(${frame.x.toFixed(3)}em, ${frame.y.toFixed(3)}em) rotate(${frame.angle.toFixed(2)}deg) scale(${frame.scale.toFixed(3)})`;
          active.parentElement.style.opacity = frame.alpha.toFixed(3);
        }
      }
      if(fitDirty&&active&&!rest)fitCue(activeBody,active);
      if (transition && active) {
        const age=time-lines[index].t;
        const frame=!move||seeking||delta<0||delta>=.22?null:LyricPresentation.handoffFrame(transition.timing,age,transition.direction);
        const progress=frame?clamp(age/transition.timing.enter,0,1):1;
        const remaining=move*(1-progress*progress*(3-2*progress));
        if(transition.outgoing){
          if(frame?.outOpacity>0){
            transition.outgoing.style.opacity=String(frame.outOpacity);
            transition.outgoing.style.translate=frame.outX+'px '+frame.outY+'px';
          }else{
            transition.outgoing.remove();
            transition.outgoing=null;
          }
        }
        transition.rows ??= [...activeBody.querySelectorAll('.folio-row')].map(row => {
          const before = transition.previousRows.get(row.dataset.index);
          const after = row.getBoundingClientRect();
          const gliding = transition.timing.axis==='x';
          const x = gliding ? transition.timing.distance*transition.direction
            : before ? clamp(before.left - after.left, -96, 96)
              : id === 'folio_ensemble' ? (row.dataset.side === 'end' ? 16 : -16) : 0;
          const y = gliding ? 0 : before ? clamp(before.top - after.top, -90, 90) : id === 'folio_still' ? 0 : 13;
          return { row, x, y, entering: !before || row.matches('[data-role="current"],[data-role="co-current"]') };
        });
        for (const { row, x, y, entering } of transition.rows) {
          const arc=id==='folio_clock'&&y!==0?44*progress*(1-progress):0;
          row.style.translate = progress < 1 ? `${x * remaining+arc}px ${y * remaining}px` : '';
          row.style.setProperty('--folio-transition-opacity', entering&&frame?String(frame.inOpacity):'');
        }
        if(active.dataset.geometry==='scatter'||active.dataset.geometry==='arc'){
          const scatter=active.dataset.geometry==='scatter';
          const centerX=scatter?active.clientWidth*.5:0, centerY=scatter?active.clientHeight*.5:0;
          for(const piece of active.children){
            const angle=(parseFloat(piece.style.getPropertyValue('--folio-angle'))||0)*Math.PI/180;
            const x=scatter?(parseFloat(piece.style.getPropertyValue('--folio-x'))||0)-centerX:Math.cos(angle)*-40;
            const y=scatter?(parseFloat(piece.style.getPropertyValue('--folio-y'))||0)-centerY:Math.sin(angle)*-40;
            piece.style.translate=progress<1?`${x*remaining*.13}px ${y*remaining*.13}px`:'';
          }
        }
        if (progress === 1) transition = null;
      }
    }

    return { render, hide, destroy, get surface(){return host;} };
  }

  const api = { create, has, plan, chapters, scatterPlacement, arcPlacement, clockPlacement, paintFrame, defaultMotion: id => modes[id]?.motion };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LyricLayoutStage = api;
})(typeof window === 'undefined' ? globalThis : window);

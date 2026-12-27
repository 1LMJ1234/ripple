/* The old right-hand page turns over to become the new left-hand page. */
window.BookStage = (() => {
  const linesPerPage = 8, newsLinesPerColumn = 4;
  let editionTurn,cameraGain=1;
  let view, camera, paperCamera, cameraMove;
  let lightWash, lightShade, viewportWidth, viewportHeight;
  let currentInk, inkTransitions = [];
  let preparedSpread, preparation;
  const cameraAxes = ['x','y','zoom','inkX','inkY','lightRadiusX','lightRadiusY'];

  let host, pages = [], previous, layoutKey, turn, animateInk = false, resizeObserver;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // Hold a physical spread while browsing without changing playback time.
  // Only the main window owns these controls; stage output follows its clock.
  let tools, options, reading, browsing = null, spreadStart = 0, spanLength = 0, lineCount = 0;
  function mount(actions, handlers) {
    if (tools || !actions) return;
    options = handlers;
    tools = element('div', 'book-tools');
    tools.id = 'paperLens';
    tools.hidden = true;
    tools.setAttribute('role','group');
    tools.setAttribute('aria-label','纸面取景');
    const button = (id, label, run, path) => {
      const b = element('button','',path ? '' : label);
      b.type = 'button';
      b.id = 'paper' + id;
      b.title = label;
      b.setAttribute('aria-label', label);
      if (path) b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
      b.onclick = run;
      tools.append(b);
      return b;
    };
    const choose = enabled => {
      browsing = null;
      if (reading?.focus === enabled) options.refresh();
      else options.write('paperFocus',enabled);
    };
    tools.controls = {
      whole: button('Whole','整页',()=>choose(false)),
      focus: button('AutoFocus','自动聚焦',()=>choose(true)),
      light: button('Light','跟句灯光',()=>options.write('spotlight',!reading?.spotlight),'M7 15c0-3-2-2.4-2-6a7 7 0 0 1 14 0c0 3.6-2 3-2 6ZM9 18h6m-5 3h4'),
      back: button('Previous','上一版',()=>browse(-1),'M15 5l-7 7 7 7'),
      next: button('Next','下一版',()=>browse(1),'M9 5l7 7-7 7'),
      resume: button('Resume','回到当前句',resume)
    };
    actions.prepend(tools);
  }
  function syncTools(enabled, frame, first, length) {
    if (!tools) return;
    tools.hidden = !enabled;
    if (!enabled) { reading = null; return; }
    const free = browsing !== null, count = frame.lines.length;
    if (reading && reading.first === first && reading.free === free &&
        reading.length === length && reading.count === count &&
        reading.focus === frame.focus && reading.spotlight === frame.spotlight) return;
    reading = {first, length, free, count, focus:frame.focus, spotlight:frame.spotlight};
    const {whole,focus,light,back,next,resume} = tools.controls;
    whole.setAttribute('aria-pressed',String(!frame.focus || free));
    focus.setAttribute('aria-pressed',String(frame.focus && !free));
    light.setAttribute('aria-pressed',String(frame.spotlight));
    focus.disabled = light.disabled = !count;
    back.disabled = first === 0;
    next.disabled = first + length >= count;
    back.hidden = next.hidden = count <= length;
    const isPaper = frame.style === 'lyric_paper';
    back.title = isPaper ? '上一版' : '上一页';
    next.title = isPaper ? '下一版' : '下一页';
    back.setAttribute('aria-label',back.title);
    next.setAttribute('aria-label',next.title);
    resume.hidden = !free;
    focus.hidden = free;
  }
  function resume() {
    if (browsing === null) return;
    browsing = null;
    options.refresh();
  }
  function browse(delta) {
    if (!reading || !spanLength || !lineCount) return;
    const last = Math.floor((lineCount-1) / spanLength) * spanLength;
    const first = Math.max(0,Math.min(last,spreadStart + delta * spanLength));
    if (browsing === first || delta && first === spreadStart) return;
    browsing = first;
    options.refresh();
  }
  function handleKey(event) {
    if (!reading || !['PageUp','PageDown'].includes(event.key)) return false;
    event.preventDefault();
    browse(event.key === 'PageUp' ? -1 : 1);
    return true;
  }
  function onBrowse(event) {
    if (!reading || !lineCount || !event.target.closest('.bound-book')) return;
    // Native scrolling is kept for lyrics longer than the printed area.
    // A wheel or drag also releases the lens when an entire column fits.
    if (event.type === 'wheel' && (event.ctrlKey || !event.deltaX && !event.deltaY)) return;
    browse(0);
    // A standard wheel has no horizontal delta. vertical-rl starts at the
    // right edge and uses negative scrollLeft to advance through columns.
    if (event.type === 'wheel' && !event.deltaX && !event.shiftKey && host?.dataset.orientation === 'vertical') {
      const copy = event.target.closest('.book-copy');
      if (!copy || !host.contains(copy) || copy.scrollWidth <= copy.clientWidth) return;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? copy.clientWidth
        : event.deltaMode === WheelEvent.DOM_DELTA_LINE ? parseFloat(getComputedStyle(copy.firstElementChild).lineHeight) || 16 : 1;
      copy.scrollLeft -= event.deltaY * unit;
    }
  }

  function makePage(side, number, frame) {
    const {lines, track, translation, index, empty} = frame;
    const line = lines[number];
    const page = element('article', 'book-leaf book-' + side);
    const heading = element('header', 'book-running', side === 'left' ? track?.title : track?.artist);
    const copy = element('div', 'book-copy');
    const verse = element('p', 'book-verse');
    const text = line?.text || (side === 'left' && index < 0 ? (lines.length ? '前奏' : empty) : '');
    const sweep = line && ListeningEngine.sweepPlan(line, lines[number + 1]);
    verse.dir = 'auto';
    LyricPresentation.tagLanguage(verse,text);
    const spans = sweep ? ListeningEngine.mountInk(verse, sweep, 'book-word', (span, token) => {
      if (/\p{L}/u.test(token)) span.dataset.sweepDir = ListeningEngine.textDirection(token);
    }) : [];
    if (!sweep) verse.textContent = text;
    verse.classList.toggle('book-long', Array.from(text).length > 48);
    copy.append(verse);
    if (translation && line?.trans) {
      const caption = element('p', 'book-translation', line.trans);
      caption.dir = 'auto';
      copy.append(caption);
    }
    page.append(heading, copy);
    return {page, copy, verse, sweep, spans};
  }

  // Keep the established first line of each spread, but distribute a short
  // final page across the available leaves instead of leaving the rest blank.
  function printLeaf(side,first,index,frame,columns,reverse=false){
    const stride=columns===3?newsLinesPerColumn:linesPerPage;
    const count=Math.max(0,Math.min(frame.lines.length-first,stride*columns));
    const column=reverse?columns-1-index:index;
    const from=Math.ceil(count*column/columns);
    const to=Math.ceil(count*(column+1)/columns);
    return makePrintPage(side,first+from,frame,to-from,first/stride+column);
  }
  function makePrintPage(side, number, frame, lineCount, numberOnPaper) {
    const {lines, track, style, translation, empty} = frame;
    const page = element('article', 'book-leaf book-' + side);
    const newspaper = style === 'lyric_paper';
    if (!newspaper) {
      // A page block has its own silhouette on both sides of the spine.
      // Keep it out of the grid so it never changes the lyric measurement.
      const block = element('div','book-stock');
      block.setAttribute('aria-hidden','true');
      for (let layer = 8; layer > 0; layer--) {
        const edge = element('i','book-quire');
        edge.style.setProperty('--layer', layer);
        block.append(edge);
      }
      page.append(block);
    }
    const heading = element('header', 'book-running', side === 'left' ? track?.title : track?.artist);
    const copy = element('div', 'book-copy');
    const entries = [];
    const pageLines = lines.slice(number, number + lineCount);

    for (const [offset, line] of pageLines.entries()) {
      const row = element('div','book-text-row');
      if(/^(?:词|曲|作词|作曲|编曲|制作人|混音|演唱|作詞|作曲者|歌词|歌手|录音|Lyrics|Music|Composed|Arranged)\s*[:：]/i.test(line.text))row.classList.add('book-credit');
      const body = element('div','book-ink-body');
      const verse = element(newspaper?'p':'span','book-verse',line.text);
      verse.dir = 'auto';
      LyricPresentation.tagLanguage(verse,line.text);
      body.append(verse);
      const caption = translation && line.trans
        ? element(newspaper?'p':'span','book-translation',line.trans) : null;
      if (caption) {
        caption.dir = 'auto';
        body.append(caption);
      }
      const finish = body.cloneNode(true);
      finish.classList.add('book-ink-finish');
      finish.setAttribute('aria-hidden','true');
      const next = lines[number+offset+1];
      const sweep = line.words?.length ? ListeningEngine.sweepPlan(line,next) : null;
      const spans = sweep ? ListeningEngine.mountInk(finish.firstElementChild,sweep,'book-word',(span,token) => {
        if (/\p{L}/u.test(token)) span.dataset.sweepDir = ListeningEngine.textDirection(token);
      }) : null;
      // The two layers share the same line breaks, including timed-script fragments.
      if (spans) verse.replaceChildren(...spans.map(span=>element('span','',span.textContent)));
      const sheet = element('div','book-ink-sheet');
      sheet.append(body,finish);
      row.append(sheet);
      copy.append(row);
      entries.push({row,verse,caption,finish,sweep,spans,at:line.t,index:number+offset,amount:0});
    }
    if (!lines.length && side === 'left') copy.append(element('p','book-verse',empty));
    if (!newspaper) {
      const folio=element('span','book-folio-number',String(numberOnPaper+1));
      folio.setAttribute('aria-hidden','true');
      page.append(folio);
    }
    if (newspaper) page.append(copy);
    else page.append(heading, copy);
    return {page,copy,entries};
  }

  function composeSpread(style, track, first) {
    const leaves = pages.map(leaf => leaf.page);
    if (host.dataset.orientation === 'vertical') leaves.reverse();
    if (style !== 'lyric_paper') {
      host.replaceChildren(...leaves);
      return;
    }
    const masthead = element('header','book-news-masthead');
    const title = element('h2','book-news-title',track?.title || '旋律日报');
    title.dir = 'auto';
    if (track?.title) title.title = track.title;
    masthead.append(title);
    const lead = element('section','book-news-lead');
    lead.append(element('span','book-imprint','旋律日报'));
    if (track?.artist) {
      const credit = element('p','book-news-artist',track.artist);
      credit.dir = 'auto';
      lead.append(credit);
    }
    lead.append(element('span','book-news-edition','第 '+(first / (newsLinesPerColumn*3) + 1)+' 版'));
    if (track?.coverUrl) {
      const figure = element('figure','book-news-photo-frame');
      const image = element('img','book-news-photo');
      image.alt = '';
      image.src = track.coverUrl;
      image.addEventListener('error',()=>{
        if (!figure.isConnected) return;
        figure.remove();
        refocusLayout();
      },{once:true});
      figure.append(image);
      pages[0].page.prepend(figure);
    }
    for(const leaf of pages){
      if(!leaf.entries.length)continue;
      const secs=Math.max(0,Math.floor(leaf.entries[0].at||0));
      const mark=element('div','book-news-time',String(Math.floor(secs/60)).padStart(2,'0')+' · '+String(secs%60).padStart(2,'0'));
      mark.setAttribute('aria-hidden','true');
      leaf.page.prepend(mark);
    }
    const columns = element('div','book-news-columns');
    columns.append(...leaves);
    host.replaceChildren(masthead,lead,columns);
  }

  function revealRow(leaf) {
    const row = leaf.entries.find(entry => entry.row.classList.contains('book-current'))?.row;
    if (!row) return;
    // The camera is tilted and zoomed. A screen-space distance divided by
    // zoom still contains perspective, so it can overshoot the first glyphs.
    // Keep scrolling in the copy's own coordinates, including vertical-rl
    // where both offsetLeft and scrollLeft may be negative.
    const copy = leaf.copy;
    const vertical = host.dataset.orientation === 'vertical';
    const extent = vertical ? copy.clientWidth : copy.clientHeight;
    const size = vertical ? row.offsetWidth : row.offsetHeight;
    const start = vertical ? row.offsetLeft : row.offsetTop;
    const scroll = vertical ? copy.scrollLeft : copy.scrollTop;
    const pad = Math.max(0,Math.min(4,(extent-size)/2));
    const end = start + size - extent;
    const next = size > extent ? (vertical ? end : start)
      : Math.min(start-pad,Math.max(end+pad,scroll));
    if (Math.abs(next-scroll) > .5) {
      if (vertical) copy.scrollLeft = next;
      else copy.scrollTop = next;
    }
    const viewport = copy.getBoundingClientRect();
    const changed = row.querySelector('.book-verse').getBoundingClientRect();
    leaf.page.style.setProperty('--paper-focus-x', (100 * (changed.left + changed.width / 2 - viewport.left) / Math.max(1,viewport.width)) + '%');
    leaf.page.style.setProperty('--paper-focus-y', (100 * (changed.top + changed.height / 2 - viewport.top) / Math.max(1,viewport.height)) + '%');
  }

  function paintCamera(pose) {
    paperCamera = pose;
    const width = viewportWidth, height = viewportHeight;
    const x = width * .5 - pose.x * pose.zoom;
    const y = height * .46 - pose.y * pose.zoom;
    camera.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${pose.zoom.toFixed(4)})`;
    const lightX = x+pose.inkX*pose.zoom, lightY = y+pose.inkY*pose.zoom;
    const spotX = Math.min(width*.53,pose.lightRadiusX*pose.zoom);
    const spotY = Math.min(height*.43,pose.lightRadiusY*pose.zoom);
    const placeLight = `translate3d(${lightX.toFixed(2)}px,${lightY.toFixed(2)}px,0)`;
    const scaleX = Math.max(spotX*1.3/128,Math.max(lightX,width-lightX)/768);
    const scaleY = Math.max(spotY*1.55/128,Math.max(lightY,height-lightY)/768);
    lightWash.style.transform = `${placeLight} scale(${(width*.47/128).toFixed(4)},${(height*.41/128).toFixed(4)})`;
    lightShade.style.transform = `${placeLight} scale(${scaleX.toFixed(4)},${scaleY.toFixed(4)})`;
  }

  function sampleCamera(move, time) {
    const elapsed = Math.max(0,time-move.start);
    const decay = Math.exp(-move.frequency*elapsed);
    const pose = {leaf:move.target.leaf}, velocity = {};
    for (const axis of cameraAxes) {
      const difference = move.from[axis]-move.target[axis];
      const slope = (move.velocity[axis] || 0)+move.frequency*difference;
      pose[axis] = move.target[axis]+(difference+slope*elapsed)*decay;
      velocity[axis] = (slope-move.frequency*(difference+slope*elapsed))*decay;
    }
    return {pose,velocity};
  }

  function aimCamera(enabled, time, duration = 0, newSpread = false) {
    const entry = (enabled || view.classList.contains('book-spotlight')) && currentInk;
    const leaf = entry && pages.find(page => page.entries?.includes(entry));
    const previousPose = paperCamera;
    const previousMove = cameraMove;
    cameraMove = null;
    viewportWidth = view.clientWidth;
    viewportHeight = view.clientHeight;
    view.classList.toggle('book-view-lit',Boolean(entry));
    if (!entry || viewportWidth < 1 || viewportHeight < 1) {
      paperCamera = null;
      camera.style.transform = '';
      return;
    }
    const place = camera.getBoundingClientRect();
    const worldScaleX = place.width / view.clientWidth || 1;
    const worldScaleY = place.height / view.clientHeight || 1;
    const range = document.createRange();
    range.selectNodeContents(entry.verse);
    const ink = range.getBoundingClientRect();
    let caption;
    if (entry.caption && !entry.caption.hidden) {
      range.selectNodeContents(entry.caption);
      caption = range.getBoundingClientRect();
    }
    const left = caption?.width ? Math.min(ink.left,caption.left) : ink.left;
    const right = caption?.width ? Math.max(ink.right,caption.right) : ink.right;
    const top = caption?.height ? Math.min(ink.top,caption.top) : ink.top;
    const bottom = caption?.height ? Math.max(ink.bottom,caption.bottom) : ink.bottom;
    // Recover the typeset world's coordinates through the current camera transform.
    const inkX = ((ink.left+ink.right)/2-place.left)/worldScaleX;
    const inkY = ((ink.top+ink.bottom)/2-place.top)/worldScaleY;
    const clusterX = ((left+right)/2-place.left)/worldScaleX;
    const clusterY = ((top+bottom)/2-place.top)/worldScaleY;
    // Use the *typeset* line, including translations and vertical writing.
    // Magnify a column instead of fitting the entire folded spread. The
    // current ink must stay inside the usable viewport even with docked tools.
    const bounds=view.closest('#performanceStage')?.querySelector('#stageInkBounds');
    const hasBounds=Boolean(bounds?.offsetWidth && bounds.offsetHeight);
    const topBar=tools?.closest('.performance-footer');
    const barHeight=topBar && (enabled || !document.body.classList.contains('focus-hide')) ? topBar.offsetHeight : 0;
    const x0=hasBounds?bounds.offsetLeft:0;
    const y0=hasBounds?bounds.offsetTop+barHeight:0;
    const safeWidth=hasBounds?bounds.offsetWidth:viewportWidth;
    const safeHeight=hasBounds?Math.max(1,bounds.offsetHeight-barHeight):viewportHeight;
    const news=host.dataset.print==='lyric_paper';
    const readingWidth=Math.max(1,(right-left)/worldScaleX);
    const readingHeight=Math.max(1,(bottom-top)/worldScaleY);
    const limit=Math.min(safeWidth*.91/readingWidth,safeHeight*.86/readingHeight);
    const gain=enabled?cameraGain:0;
    const zoom=Math.max(1,Math.min(limit,1+gain*(news?1.08:.78)));
    const centerX=x0+safeWidth*.5,centerY=y0+safeHeight*.49;
    const column=leaf.copy.getBoundingClientRect();
    const columnX=((column.left+column.right)*.5-place.left)/worldScaleX;
    const columnY=((column.top+column.bottom)*.5-place.top)/worldScaleY;
    const nudge=(d,s)=>Math.min(s,Math.max(-s,d));
    const aimX=centerX+nudge((clusterX-columnX)*zoom*.69,safeWidth*.11);
    const aimY=centerY+nudge((clusterY-columnY)*zoom*.19,safeHeight*.055);
    const pan=Math.min(1,gain*2);
    const dx=nudge(aimX-centerX,Math.max(0,(safeWidth*.94-readingWidth*zoom)*.5));
    const dy=nudge(aimY-centerY,Math.max(0,(safeHeight*.90-readingHeight*zoom)*.5));
    const x=viewportWidth*.5+pan*(clusterX-viewportWidth*.5+(viewportWidth*.5-centerX-dx)/zoom);
    const y=viewportHeight*.46+pan*(clusterY-viewportHeight*.46+(viewportHeight*.46-centerY-dy)/zoom);
    const target = {x,y,inkX,inkY,zoom,leaf:pages.indexOf(leaf),
      lightRadiusX:Math.max(56,ink.width/(2*worldScaleX)+40),
      lightRadiusY:Math.max(40,ink.height/(2*worldScaleY)+32)};
    if (duration > 0 && previousPose) {
      const fromLeaf = previousMove?.target.leaf ?? previousPose.leaf;
      const crossing = newSpread || fromLeaf !== target.leaf;
      const travelTime = crossing ? Math.max(.47,Math.min(.8,duration)) : Math.max(.24,Math.min(.48,duration));
      // Sampling the live trajectory also carries its velocity into the next cue.
      const live = previousMove ? sampleCamera(previousMove,time) : {pose:previousPose,velocity:{}};
      cameraMove = {from:live.pose,velocity:live.velocity,target,start:time,frequency:5.3/travelTime};
      return;
    }
    paintCamera(target);
  }

  function drawCamera(time, snap) {
    if (!cameraMove) return;
    if (!snap && cameraMove.lastTime === time) return;
    cameraMove.lastTime = time;
    const {target} = cameraMove;
    const {pose,velocity} = sampleCamera(cameraMove,time);
    const settled = cameraAxes.every(axis => {
      const threshold = axis === 'zoom' ? .00008 : .075;
      return Math.abs(pose[axis]-target[axis]) < threshold && Math.abs(velocity[axis]) < threshold*8;
    });
    if (snap || settled) {
      cameraMove = null;
      paintCamera(target);
      return;
    }
    paintCamera(pose);
  }

  function paintInk(entry, amount, rise = 0) {
    if (entry.amount === amount && entry.rise === rise) return;
    entry.amount = amount;
    entry.rise = rise;
    entry.finish.style.opacity = amount.toFixed(3);
    const vertical = host.dataset.orientation === 'vertical';
    entry.finish.style.transform = rise > .02
      ? `translate3d(${vertical ? rise.toFixed(2) : 0}px,${vertical ? 0 : rise.toFixed(2)}px,0)` : '';
  }

  function activatePrint(index, time, duration) {
    const leaf = pages.find(page => page.entries.some(entry => entry.index === index));
    const next = leaf?.entries.find(entry => entry.index === index);
    const old = currentInk;
    if (old === next) return;
    if (old) {
      window.LyricParticles?.clear(old.row);
      old.row.classList.remove('book-current');
      old.row.removeAttribute('aria-current');
    }
    currentInk = next;
    if (next) {
      next.row.classList.add('book-current');
      next.row.setAttribute('aria-current','true');
    }
    for (const page of pages) page.page.classList.toggle('book-reading-leaf',page === leaf);
    if (leaf && browsing === null) revealRow(leaf);
    const changed = [old,next].filter(Boolean);
    inkTransitions = inkTransitions.filter(move => !changed.includes(move.entry));
    for (const entry of changed) {
      const target = entry === next ? 1 : 0;
      entry.finish.classList.toggle('book-ink-moving',duration > 0);
      if (duration > 0) {
        const rise = target && entry.amount === 0 ? .32 : (entry.rise || 0);
        inkTransitions.push({entry,target,from:entry.amount,rise,start:time,duration:target ? duration : duration*.78});
      }
      else paintInk(entry,target);
    }
  }

  function drawPrint(time, snap) {
    if (inkTransitions.length) inkTransitions = inkTransitions.filter(move => {
      const progress = snap ? 1 : Math.min(1,Math.max(0,(time-move.start)/move.duration));
      const opacity = progress*progress*(3-2*progress);
      paintInk(move.entry,move.from+(move.target-move.from)*opacity,move.rise*(1-opacity));
      if (progress === 1) move.entry.finish.classList.remove('book-ink-moving');
      return progress < 1;
    });
    const sweep = currentInk?.sweep;
    if (sweep) for (const [index,range] of sweep.ranges.entries()) {
      ListeningEngine.paintSweep(currentInk.spans[index],sweep.instant ? 1 : ListeningEngine.sweepProgress(range,time));
    }
  }

  function finishEdition() {
    editionTurn?.sheet.remove();
    editionTurn = null;
  }

  function drawEdition(time, snap) {
    if (!editionTurn) return;
    const {sheet,start,duration} = editionTurn;
    const progress = (time-start)/duration;
    if (snap || progress >= 1 || progress < 0) {
      finishEdition();
      return;
    }
    if (editionTurn.progress === progress) return;
    editionTurn.progress = progress;
    const slide = progress*progress*(3-2*progress);
    sheet.style.setProperty('--edition-shift',`${-89*slide}%`);
    sheet.style.setProperty('--edition-lift',`${-4.5*Math.sin(Math.PI*progress)}%`);
    sheet.style.setProperty('--edition-tilt',`${-14*Math.sin(Math.PI*progress)}deg`);
    sheet.style.opacity = String(1-Math.max(0,(progress-.58)/.42)**2);
  }

  // Use one scale for the printed words and their timed ink overlay. Fit a
  // complete cue, not the whole column, so the reader keeps the chosen size
  // on shorter lines and can still scroll to the surrounding verses.
  function fitPrinted(leaf) {
    const {copy,entries}=leaf;
    const vertical=host.dataset.orientation==='vertical';
    const limit=(vertical?copy.clientWidth:copy.clientHeight)-4;
    if(limit<32)return;
    for(const {row} of entries)row.style.removeProperty('--book-scale');
    const size=Number(getComputedStyle(host).getPropertyValue('--book-scale'))||1;
    const fits=row=>(vertical?row.offsetWidth:row.offsetHeight)<=limit;
    const crowded=entries.filter(({row})=>!fits(row));
    for(const {row,verse} of crowded){
      let low=Math.min(1,12/parseFloat(getComputedStyle(verse).fontSize)),high=1;
      for(let i=0;i<7;i++){
        const mid=(high+low)/2;
        row.style.setProperty('--book-scale',size*mid);
        if(fits(row))low=mid;
        else high=mid;
      }
      row.style.setProperty('--book-scale',size*low);
    }
  }

  function fitPages() {
    if (pages[0]?.entries) {
      for(const page of pages)fitPrinted(page);
      const leaf = currentInk && pages.find(page=>page.entries.includes(currentInk));
      if (leaf && browsing === null) revealRow(leaf);
      return;
    }
    for (const leaf of pages) {
      const {copy,verse}=leaf;
      const scrollTop = copy.scrollTop;
      verse.style.fontSize = '';
      const fits = () => copy.scrollHeight <= copy.clientHeight + 1 && copy.scrollWidth <= copy.clientWidth + 1;
      if (!fits()) {
        let high = parseFloat(getComputedStyle(verse).fontSize), low = Math.min(14, high);
        for (let i = 0; i < 7 && high - low > .4; i++) {
          const size = (low + high) / 2;
          verse.style.fontSize = size + 'px';
          if (fits()) low = size;
          else high = size;
        }
        verse.style.fontSize = low + 'px';
      }
      copy.scrollTop = scrollTop;
    }
  }

  function refocusLayout() {
    discardPreparation();
    fitPages();
    if (previous && currentInk) aimCamera(previous.focus,previous.time);
  }

  function discardPreparation() {
    if (preparation) cancelIdleCallback(preparation.id);
    preparedSpread?.host.remove();
    preparedSpread = preparation = null;
  }

  function prepareBookSpread(key, first, frame, reverse) {
    if (preparedSpread?.key === key || preparation?.key === key) return;
    discardPreparation();
    const id = requestIdleCallback(() => {
      preparation = null;
      const preparedHost = host.cloneNode(false);
      preparedHost.classList.remove('book-turning');
      preparedHost.classList.add('book-prepared');
      preparedHost.inert = true;
      preparedHost.setAttribute('aria-hidden','true');
      const leaves = ['left','right'].map((side,index) => printLeaf(side,first,index,frame,2,reverse));
      preparedHost.append(...(reverse ? [...leaves].reverse() : leaves).map(leaf=>leaf.page));
      camera.append(preparedHost);
      for (const leaf of leaves) fitPrinted(leaf);
      preparedSpread = {key,host:preparedHost,pages:leaves};
    },{timeout:450});
    preparation = {id,key};
  }

  function copyTurnPage(page) {
    const print = page.cloneNode(true);
    print.removeAttribute('aria-current');
    for (const ink of print.querySelectorAll('.book-ink-finish')) {
      if (+ink.style.opacity === 0) ink.remove();
    }
    return print;
  }

  function makeFace(print, index, side) {
    const face = element('div', 'book-slice-face book-face-' + side);
    face.style.setProperty('--slice-index', index);
    face.append(print);
    return face;
  }

  function startTurn(oldPages, incomingPage, duration, start, reverse) {
    const source = oldPages[reverse ? 0 : 1];
    const oldLeft = oldPages[reverse ? 1 : 0].page;
    oldLeft.classList.add('book-underleaf');
    oldLeft.inert = true;
    oldLeft.setAttribute('aria-hidden', 'true');
    const {scrollTop,scrollLeft} = source;
    const sheet = element('div', 'book-turn');
    sheet.setAttribute('aria-hidden', 'true');
    sheet.dataset.reverse = String(reverse);
    sheet.inert = true;
    const printed = host.dataset.print === 'lyric_book';
    const sliceCount = printed ? 8 : 12;
    const width = host.clientWidth / 2;
    const front = copyTurnPage(source.page);
    const back = copyTurnPage(incomingPage);
    if (printed) {
      // Only the top leaf moves. The signatures stay on the boards.
      // Flatten the completed ink before copying strips of a typeset page.
      for (const side of [front,back]) {
        side.querySelector('.book-stock')?.replaceChildren();
        for (const overlay of side.querySelectorAll('.book-ink-finish')) {
          const line = overlay.previousElementSibling;
          if (line && +overlay.style.opacity > .5) line.classList.add('book-turned-ink');
          overlay.remove();
        }
        for (const wordRun of side.querySelectorAll('.book-verse:has(>span)')) {
          wordRun.textContent = wordRun.textContent;
        }
      }
    }
    const slices = Array.from({length:sliceCount}, (_, index) => {
      const node = element('div', 'book-slice');
      node.append(
        makeFace(front.cloneNode(true), reverse ? sliceCount - index - 1 : index, 'front'),
        makeFace(back.cloneNode(true), reverse ? index : sliceCount - index - 1, 'back')
      );
      return node;
    });
    sheet.style.setProperty('--slices', sliceCount);
    sheet.append(...slices);
    host.append(oldLeft, sheet);
    if (scrollTop || scrollLeft) for (const copy of sheet.querySelectorAll('.book-face-front .book-copy')) {
      if (scrollTop) copy.scrollTop = scrollTop;
      if (scrollLeft) copy.scrollLeft = scrollLeft;
    }
    return {sheet, oldLeft, slices, duration, start, reverse, width, printed, progress:-1};
  }

  function finishTurn() {
    turn?.sheet.remove();
    turn?.oldLeft.remove();
    if (turn) {
      host.classList.remove('book-turning');
      host.style.removeProperty('--turn-shadow');
      host.style.removeProperty('--shadow-x');
    }
    turn = null;
  }

  function drawTurn(time) {
    const progress = Math.max(0, (time - turn.start) / turn.duration);
    if (progress >= 1) {
      finishTurn();
      return;
    }
    if (turn.progress === progress) return;
    turn.progress = progress;
    const count = turn.slices.length;
    const width = turn.width / count;
    // Distances along the sheet stay constant while the strip tangents bend.
    const sweep = progress * progress * (3 - 2 * progress);
    // Tangents approach zero slope at both ends of the turn. The tip
    // stays above the boards even when a short cue starts a fast turn.
    const arch = Math.sin(Math.PI * sweep);
    const curvature = arch * (turn.printed ? 1.24 : .8);
    let x = 0, z = 0;
    const direction = turn.reverse ? -1 : 1;
    const shade = u => Math.sin(Math.PI * sweep + (u - .46) * curvature) * (.25 - u * .12);
    let edgeShade = shade(0).toFixed(3);
    for (const [index, slice] of turn.slices.entries()) {
      const alongPage = (index + .5) / count;
      const angle = Math.PI * sweep + (alongPage - .46) * curvature;
      slice.style.transform = `translate3d(${x*direction}px,0,${z + .8}px) rotateY(${-angle*direction}rad)`;
      // Match the light exactly at the shared edge of adjacent strips.
      slice.style.setProperty('--shade-in', edgeShade);
      edgeShade = shade((index + 1) / count).toFixed(3);
      slice.style.setProperty('--shade-out', edgeShade);
      x += width * Math.cos(angle);
      z += width * Math.sin(angle);
    }
    host.style.setProperty('--turn-shadow',arch.toFixed(3));
    // The pool of shadow follows the projected tip, including the depth
    // displacement from the lamp above the left corner of the book.
    const projected = (x * direction + z * .26) / Math.max(1,turn.width);
    host.style.setProperty('--shadow-x',(50 + 42 * projected).toFixed(1)+'%');
  }

  function hide() {
    browsing = reading = null;
    if (tools) tools.hidden = true;
    if (!view) return;
    finishTurn();
    finishEdition();
    discardPreparation();
    paperCamera = cameraMove = null;
    currentInk = null;
    inkTransitions = [];
    resizeObserver?.disconnect();
    if (host) document.fonts.removeEventListener('loadingdone', refocusLayout);
    resizeObserver = null;
    view?.remove();
    view = camera = host = lightWash = lightShade = previous = layoutKey = null;
    pages = [];
  }

  function render(stage, frame) {
    const {style, orientation, index, time, track, lines, revision, seek, generation, offset, scale, translation, typeface, weight, quiet, empty} = frame;
    const printed = style !== 'bound_book';
    const reverse = style === 'lyric_book' && orientation === 'vertical';
    const newspaper = style === 'lyric_paper';
    const stride = newspaper ? newsLinesPerColumn : printed ? linesPerPage : 1;
    const sides = newspaper ? ['left','middle','right'] : ['left','right'];
    const spreadLength = stride * sides.length;
    if (!printed || previous?.style !== style || previous?.generation !== generation ||
        previous?.preference !== frame.focus || previous?.revision !== revision ||
        previous?.seek !== seek || previous?.track !== track?.id) browsing = null;
    const followInk = frame.focus && browsing === null;
    const spotlight = printed && frame.spotlight && browsing === null;
    if (!host) {
      view = element('div', 'book-view');
      camera = element('div', 'book-camera');
      lightWash = element('div','book-light-wash');
      lightShade = element('div','book-light-shade');
      lightWash.setAttribute('aria-hidden','true');
      lightShade.setAttribute('aria-hidden','true');
      host = element('section', 'bound-book');
      host.setAttribute('aria-label', StageCatalog.find(style)?.label || '灯下诗卷');
      camera.append(host);
      view.append(camera,lightWash,lightShade);
      stage.append(view);
      if (tools) {
        view.addEventListener('wheel',onBrowse,{passive:true});
        view.addEventListener('pointermove',event=>{
          if(event.isPrimary && event.buttons&1 && Math.abs(event.movementY)+Math.abs(event.movementX)>1) onBrowse(event);
        },{passive:true});
      }
      view.addEventListener('transitionend',event => {
        if (event.target === host && (event.propertyName === 'top' || event.propertyName === 'bottom')) refocusLayout();
      });
      document.fonts.addEventListener('loadingdone', refocusLayout);
      resizeObserver = new ResizeObserver(() => {
        refocusLayout();
        if (!turn) return;
        if (pages[0].verse) {
          const nextSize = pages[0].verse.style.fontSize;
          for (const face of turn.sheet.querySelectorAll('.book-face-back .book-verse')) face.style.fontSize = nextSize;
        }
        turn.width = host.clientWidth / 2;
        turn.progress = -1;
        drawTurn(previous.time);
      });
      resizeObserver.observe(view);
      const safeBounds = stage.querySelector('#stageInkBounds');
      if(safeBounds)resizeObserver.observe(safeBounds);
      resizeObserver.observe(host);
    }
    const motion=quiet?0:frame.tuning?.motion??1;
    const gain=frame.tuning?.light??1;
    const previousGain=cameraGain;
    cameraGain=frame.tuning?.camera??1;
    const score=frame.score,rest=frame.section!=='singing';
    const lift=rest||!score?0:Math.min(1,LyricChoreography.passage(score)*motion);
    const edge=score?.story?.encore??0;
    // The return catches the opposite edge. The moving seam stays below
    // the typeset ink, including when camera follow is disabled.
    const material=[Math.round(lift*32),Math.round(edge*lift*32),gain].join('|');
    if(view.dataset.paperLight!==material){
      view.dataset.paperLight=material;
      view.style.setProperty('--paper-gain',gain);
      view.style.setProperty('--paper-spread',(1+lift*.32).toFixed(2));
      view.style.setProperty('--paper-shadow',(.12+lift*.18).toFixed(2));
      view.style.setProperty('--paper-reflex',Math.round(34+lift*(41-64*edge))+'%');
    }
    const first = browsing ?? (index < 0 ? printed ? 0 : -2 : index - index % spreadLength);
    lineCount = lines.length;
    spreadStart = first;
    spanLength = spreadLength;
    syncTools(printed,frame,first,spreadLength);
    const scene = JSON.stringify([style,orientation,track?.id,track?.title,track?.artist,newspaper ? track?.coverUrl : null,generation,revision,translation,typeface,weight,empty]);
    const key = scene+':'+first;
    const preparationOptions = `:${scale}:${followInk}`;
    const continuous = browsing === null && previous && !previous.free && previous.style === style && previous.orientation === orientation && previous.seek === seek && previous.track === track?.id &&
      previous.revision === revision && previous.generation === generation && previous.offset === offset && time >= previous.time && time - previous.time < .25;
    if (previous?.scale !== scale) host.style.setProperty('--book-scale', scale);
    const focusChanged = previous?.focus !== followInk || previous?.spotlight !== spotlight || previousGain!==cameraGain;
    if (focusChanged) host.classList.toggle('book-focus',followInk);
    view.classList.toggle('book-spotlight',spotlight);
    const newSpread = key !== layoutKey;
    let pendingTurn, pendingEdition;
    if (newSpread) {
      finishEdition();
      const prepared = continuous && preparedSpread?.key === key+preparationOptions ? preparedSpread : null;
      if (prepared) preparedSpread = null;
      discardPreparation();
      host.dataset.print = printed ? style : '';
      host.dataset.orientation = reverse ? 'vertical' : 'horizontal';
      host.setAttribute('aria-label', StageCatalog.find(style)?.label || '灯下诗卷');
      const oldPages = pages;
      for (const oldPage of oldPages) {
        oldPage.scrollTop = oldPage.copy.scrollTop;
        oldPage.scrollLeft = oldPage.copy.scrollLeft;
      }
      finishTurn();
      const turnStart = lines[first]?.t ?? time;
      const cueLength = (lines[first+1]?.t ?? turnStart+3)-turnStart;
      const turnDuration = Math.min(.94*motion,cueLength*.72);
      const turnsForward = continuous && frame.turn && !quiet && index === first && previous.index === first-1 && first >= 2 && oldPages.length && turnDuration >= .18 && time-turnStart < turnDuration;
      const outgoing = turnsForward && newspaper ? host.cloneNode(true) : null;
      currentInk = null;
      inkTransitions = [];
      if (prepared) {
        // Observing a fresh host dispatches an initial resize, which would
        // snap the camera to the new cue before the page has turned.
        host.replaceChildren(...prepared.host.children);
        prepared.host.remove();
        pages = prepared.pages;
      } else {
        pages = sides.map((side,i)=>printed
          ? printLeaf(side,first,i,frame,sides.length,reverse)
          : makePage(side,first+i,frame));
        composeSpread(style,track,first);
        fitPages();
      }
      if (outgoing) {
        outgoing.classList.add('book-edition-outgoing');
        outgoing.setAttribute('aria-hidden','true');
        outgoing.inert = true;
        pendingEdition = {sheet:outgoing,oldPages,start:time,duration:Math.max(.42,turnDuration)};
      } else if (turnsForward) {
        const curlDuration = printed ? Math.max(.36,turnDuration) : turnDuration;
        const args = [oldPages,pages[reverse ? 1 : 0].page,curlDuration,printed ? time : turnStart,reverse];
        if (printed) pendingTurn = args;
        else turn = startTurn(...args);
      }
      layoutKey = key;
    } else if (previous?.scale !== scale || focusChanged) fitPages();
    if (turn && (!continuous || !motion || !frame.turn)) finishTurn();
    if (turn) drawTurn(time);
    host.classList.toggle('book-turning', Boolean(turn));
    if (printed) {
      const changedCue = previous?.index !== index || previous?.free !== (browsing !== null);
      if (previous?.free && browsing === null && !newSpread && currentInk?.index===index) {
        const leaf=pages.find(page=>page.entries.includes(currentInk));
        if (leaf) revealRow(leaf);
      }
      let focusDuration = 0;
      if (changedCue || newSpread) {
        const pacing = ListeningEngine.cuePacing(lines[index], lines[index+1]);
        const natural = Boolean(continuous&&!quiet&&previous.index+1===index&&!pacing.instant);
        const inkDuration = natural && pacing.duration >= .19 ? Math.min(.58,Math.max(.16,pacing.duration*.61)) : 0;
        activatePrint(index,time,inkDuration);
        if (natural && pacing.duration >= .28) focusDuration = pacing.duration*.88*motion;
      }
      if (newSpread || changedCue || focusChanged || previous?.scale !== scale) aimCamera(followInk,time,focusDuration,newSpread);
      // Read the next frame's typeset geometry before attaching the animated sheets.
      if (pendingTurn) {
        turn = startTurn(...pendingTurn);
        host.classList.add('book-turning');
        drawTurn(time);
      }
      if (pendingEdition) {
        const {sheet,oldPages,start,duration} = pendingEdition;
        camera.append(sheet);
        sheet.querySelectorAll('.book-copy').forEach((copy,column) => {
          if (oldPages[column].scrollTop) copy.scrollTop = oldPages[column].scrollTop;
        });
        editionTurn = {sheet,start,duration};
      }
      drawCamera(time,quiet||!continuous);
      drawEdition(time,!motion||!continuous||!frame.turn);
      drawPrint(time,!motion||!continuous);
      if(currentInk){
        const fx=frame.lyricDust,entry=currentInk;
        if(!quiet&&browsing===null&&motion&&window.LyricParticles?.manual(fx)){
          const plan=entry.sweep||ListeningEngine.sweepPlan(lines[entry.index],lines[entry.index+1]);
          // The stationary, legible copy is kept intact. Only the transparent
          // highlight layer needs anchors for untimed text.
          const anchors=entry.spans||(entry.sparkSpans??=ListeningEngine.mountInk(entry.finish.firstElementChild,plan,''));
          LyricParticles.dom(entry.row,anchors,plan,time,fx,frame.quality,frame.tuning?.particles);
        }else window.LyricParticles?.clear(entry.row);
      }
      previous = {style,orientation,index,time,seek,generation,offset,scale,track:track?.id,revision,preference:frame.focus,focus:followInk,spotlight,free:browsing!==null};
      const nextFirst = first+spreadLength;
      if (browsing === null && !quiet && frame.turn && style === 'lyric_book' && index >= nextFirst-7 && nextFirst < lines.length) {
        prepareBookSpread(scene+':'+nextFirst+preparationOptions,nextFirst,frame,reverse);
      } else if (preparation || preparedSpread) discardPreparation();
      return;
    }
    if (previous?.focus || previous?.spotlight) aimCamera(false,time);
    if (!continuous || !motion) animateInk = false;
    else if (previous.index !== index) animateInk = previous.index + 1 === index;
    const elapsed = index >= 0 ? time - lines[index].t : 1;
    const cueLength = index >= 0 ? (lines[index + 1]?.t ?? time + 1) - lines[index].t : 1;
    const focusDuration = Math.min(.4*motion, cueLength * .45);
    const focus = !animateInk || focusDuration < .08 ? 1 : Math.max(0, Math.min(1, elapsed / focusDuration));
    for (const [pageIndex, leaf] of pages.entries()) {
      const current = index >= 0 && first + pageIndex === index;
      if (current !== leaf.current) {
        leaf.current = current;
        leaf.wordTime = undefined;
        leaf.page.classList.toggle('book-current', current);
        if (current) leaf.page.setAttribute('aria-current', 'true');
        else leaf.page.removeAttribute('aria-current');
        if (!current) for (const span of leaf.spans) {
          span.classList.remove('book-sounding');
          ListeningEngine.paintSweep(span, 0);
        }
      }
      if (!current){window.LyricParticles?.clear(leaf.verse);continue;}
      if(!quiet&&motion&&leaf.sweep&&window.LyricParticles?.manual(frame.lyricDust)){
        LyricParticles.dom(leaf.verse,leaf.spans,leaf.sweep,time,frame.lyricDust,frame.quality,frame.tuning?.particles);
      }else window.LyricParticles?.clear(leaf.verse);
      if (leaf.focus !== focus) {
        leaf.focus = focus;
        leaf.page.style.setProperty('--ink-focus', 1 - (1 - focus) ** 3);
      }
      const snap = quiet || leaf.sweep?.instant;
      if (leaf.sweep && (leaf.wordTime !== time || leaf.snap !== snap)) {
        leaf.wordTime = time;
        leaf.snap = snap;
        for (const [i, word] of leaf.sweep.ranges.entries()) {
          const progress = snap ? 1 : ListeningEngine.sweepProgress(word, time);
          const span = leaf.spans[i];
          span.classList.toggle('book-sounding', !snap && Boolean(word.text.trim()) && time >= word.startTime && time < word.endTime);
          ListeningEngine.paintSweep(span, progress);
        }
      }
    }
    previous = {style, orientation, index, time, seek, generation, offset, scale, track:track?.id, revision};
  }
  return {render, hide, mount, handleKey, get transitioning(){return Boolean(host?.dataset.print&&(turn||editionTurn));}};
})();

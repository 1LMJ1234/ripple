/* The old right-hand page turns over to become the new left-hand page. */
window.BookStage = (() => {
  const linesPerPage = 8, newsLinesPerColumn = 4;
  let editionTurn;
  let view, camera, paperCamera, cameraMove;
  let lightWash, lightShade, viewportWidth, viewportHeight;
  let currentInk, inkTransitions = [];
  let preparedSpread, preparation;
  const cameraAxes = ['x','y','zoom','inkX','inkY','lightRadiusX','lightRadiusY'];
  const printNotes = [
    '窗外的光在慢慢移动。翻过这一页，远处的街道只剩下风声。偶尔有人经过，脚步过后，又能听见屋里轻轻的回响。',
    '天色将暗未暗的时候，桌沿还留着一线光。纸张有一点粗糙，指尖挪过去，像摸到了那些写在字和字之间的停顿。',
    '过了桥便是一片空地。雨后的石阶透着青色，屋檐仍在滴水。她合上书，在下一声钟响前望了一会儿远处。',
    '风把窗帘推开一条缝，庭院露出一角。灯亮起来以后，玻璃里映出桌子和书，也映出被轻轻折过的那一页。',
    '她把灯芯调低一些。楼下有人搬开木椅，随后是一阵窸窣的响动。等街上的窗户依次熄灭，檐角还有一颗水珠，托着最后一小团亮光。',
    '走廊那端的门没有关严。风拂过杯底，灯火便向书脊偏了一点。她伸手扶住书页，听见阁楼的钟响了两次，便沿着方才停下的地方继续读。',
    '沿河的铺面陆续打烊。最后收起招牌的是卖花人，他把水洒在路面上，石板缝里很快蓄起一条细细的亮线。',
    '信纸上没有日期。墨色已褪得很淡，只有落笔较重的几个字还看得分明。她把信翻过来，纸背留着许多小小的凹痕。',
    '天一亮，街上又能听见推车的响声。窗子打开时，晨风把桌上的收据吹散了一地。她捡起最后一张，才发现那是昨天没读完的一页。',
    '船靠岸时比想象中安静。系缆的人把绳索抛上石阶，等它在栏杆上绕了两圈，才回头叫睡着的同伴起来。',
    '楼梯尽头有一扇窄窄的窗。太阳移到正上方，光线才会落到那块磨平的木板上。书里夹着的叶子也恰好在这一刻露出了细细的叶脉。'
  ];
  let host, pages = [], previous, layoutKey, turn, animateInk = false, resizeObserver;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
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

  function makePrintPage(side, number, frame) {
    const {lines, track, style, translation, empty} = frame;
    const page = element('article', 'book-leaf book-' + side);
    const newspaper = style === 'lyric_paper';
    const heading = element('header', 'book-running', side === 'left' ? track?.title : track?.artist);
    const lineCount = newspaper ? newsLinesPerColumn : linesPerPage;
    const numberOnPaper = number / lineCount;
    const copy = element('div', 'book-copy');
    const entries = [];
    const pageLines = lines.slice(number, number + lineCount);
    if (!newspaper && pageLines.length) copy.append(printNote(numberOnPaper,'book-prose'));
    for (const [offset, line] of pageLines.entries()) {
      const row = element('div','book-text-row');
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
      entries.push({row,verse,caption,finish,sweep,spans,index:number+offset,amount:0});
    }
    if (!lines.length && side === 'left') copy.append(element('p','book-verse',empty));
    const tail = entries.length ? element('div','book-prose-tail') : null;
    if (tail) {
      for (let n=1;n<printNotes.length;n++) tail.append(printNote(numberOnPaper+n,'book-prose'));
      copy.append(tail);
    }
    if (newspaper) page.append(copy);
    else page.append(heading, copy);
    return {page, copy, entries, tail};
  }

  function printNote(number, className = ''){
    const note = element('p','book-print-note '+className,printNotes[number % printNotes.length]);
    note.setAttribute('aria-hidden','true');
    return note;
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
    const columns = element('div','book-news-columns');
    columns.append(...leaves);
    host.replaceChildren(masthead,lead,columns);
  }

  function fitPrintTails(leaves, vertical) {
    leaves = leaves.filter(leaf=>leaf.tail);
    for (const leaf of leaves) leaf.tail.style.maxBlockSize = '';
    const limits = leaves.map(({tail,copy}) => {
      const lineHeight = parseFloat(getComputedStyle(tail.firstElementChild).lineHeight);
      const available = vertical ? tail.offsetLeft : copy.clientHeight-tail.offsetTop;
      return Math.max(0,Math.floor(available/lineHeight))*lineHeight;
    });
    leaves.forEach(({tail},index) => { tail.style.maxBlockSize = limits[index]+'px'; });
  }

  function revealRow(leaf) {
    const row = leaf.entries.find(entry => entry.row.classList.contains('book-current'))?.row;
    if (!row) return;
    const viewport = leaf.copy.getBoundingClientRect(), box = row.getBoundingClientRect();
    const zoom = paperCamera?.zoom || 1;
    if (host.dataset.orientation === 'vertical') {
      if (box.right > viewport.right + 1) leaf.copy.scrollLeft += (box.right - viewport.right) / zoom;
      else if (box.left < viewport.left - 1 && box.width < viewport.width) leaf.copy.scrollLeft -= (viewport.left - box.left) / zoom;
    } else if (box.top < viewport.top || box.bottom > viewport.bottom) {
      const shift = box.height >= viewport.height || box.top < viewport.top
        ? box.top - viewport.top : box.bottom - viewport.bottom;
      leaf.copy.scrollTop += shift / zoom;
    }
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
    const entry = enabled && currentInk;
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
    const copy = leaf.copy.getBoundingClientRect();
    const closeUp = host.dataset.print === 'lyric_paper' ? 2.25 : 2.15;
    const zoom = Math.max(1,Math.min(closeUp,
      view.clientWidth*.78*worldScaleX/Math.max(1,right-left),
      view.clientHeight*.63*worldScaleY/Math.max(1,bottom-top)));
    const vertical = host.dataset.orientation === 'vertical';
    // Keep the reading axis steady even when adjacent lines have different widths.
    const columnX = (copy.left+copy.width*.47-place.left)/worldScaleX;
    const columnY = (copy.top+copy.height*.44-place.top)/worldScaleY;
    const slackX = Math.max(0,view.clientWidth*.42/zoom-(right-left)/(2*worldScaleX));
    const slackY = Math.max(0,view.clientHeight*.33/zoom-(bottom-top)/(2*worldScaleY));
    const x = vertical ? clusterX : clusterX + Math.max(-slackX,Math.min(slackX,columnX-clusterX));
    const y = vertical ? clusterY + Math.max(-slackY,Math.min(slackY,columnY-clusterY)) : clusterY;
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
      old.row.classList.remove('book-current');
      old.row.removeAttribute('aria-current');
    }
    currentInk = next;
    if (next) {
      next.row.classList.add('book-current');
      next.row.setAttribute('aria-current','true');
    }
    for (const page of pages) page.page.classList.toggle('book-reading-leaf',page === leaf);
    if (leaf) revealRow(leaf);
    const changed = [old,next].filter(Boolean);
    inkTransitions = inkTransitions.filter(move => !changed.includes(move.entry));
    for (const entry of changed) {
      const target = entry === next ? 1 : 0;
      entry.finish.classList.toggle('book-ink-moving',duration > 0);
      if (duration > 0) {
        const rise = target && entry.amount === 0 ? 1.4 : (entry.rise || 0);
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

  function fitPages() {
    if (pages[0]?.entries) {
      fitPrintTails(pages,host.dataset.orientation === 'vertical');
      const leaf = currentInk && pages.find(page=>page.entries.includes(currentInk));
      if (leaf) revealRow(leaf);
      return;
    }
    for (const leaf of pages) {
      const {copy,verse}=leaf;
      const scrollTop = copy.scrollTop;
      verse.style.fontSize = '';
      const fits = () => copy.scrollHeight <= copy.clientHeight + 1 && copy.scrollWidth <= copy.clientWidth + 1;
      if (!fits()) {
        let high = parseFloat(getComputedStyle(verse).fontSize), low = Math.min(18, high);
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
    if (previous?.focus) aimCamera(true,previous.time,cameraMove ? .33 : 0);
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
      const leaves = ['left','right'].map((side,index) => makePrintPage(side,first+(reverse ? 1-index : index)*linesPerPage,frame));
      preparedHost.append(...(reverse ? [...leaves].reverse() : leaves).map(leaf=>leaf.page));
      camera.append(preparedHost);
      fitPrintTails(leaves,reverse);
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
    const singleSheet = host.dataset.print === 'lyric_book';
    const sliceCount = singleSheet ? 1 : 12;
    const width = host.clientWidth / 2;
    const front = singleSheet ? source.page : copyTurnPage(source.page);
    const back = singleSheet ? element('article',incomingPage.className) : copyTurnPage(incomingPage);
    const slices = Array.from({length:sliceCount}, (_, index) => {
      const node = element('div', 'book-slice');
      node.append(
        makeFace(singleSheet ? front : front.cloneNode(true), reverse ? sliceCount - index - 1 : index, 'front'),
        makeFace(singleSheet ? back : back.cloneNode(true), reverse ? index : sliceCount - index - 1, 'back')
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
    return {sheet, oldLeft, slices, duration, start, reverse, width, singleSheet, progress:-1};
  }

  function finishTurn() {
    turn?.sheet.remove();
    turn?.oldLeft.remove();
    if (turn) host.classList.remove('book-turning');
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
    if (turn.singleSheet) turn.slices[0].lastElementChild.style.opacity = String(1-Math.max(0,(progress-.63)/.37)**2);
    const count = turn.slices.length;
    const width = turn.width / count;
    // Distances along the sheet stay constant while the strip tangents bend.
    const sweep = progress * progress * (3 - 2 * progress);
    const curvature = Math.sin(Math.PI * progress) * .8;
    let x = 0, z = 0;
    const direction = turn.reverse ? -1 : 1;
    for (const [index, slice] of turn.slices.entries()) {
      const alongPage = (index + .5) / count;
      const angle = Math.PI * sweep + (alongPage - .36) * curvature;
      slice.style.transform = `translate3d(${x*direction}px,0,${z + .8}px) rotateY(${-angle*direction}rad)`;
      slice.style.setProperty('--paper-shade', Math.max(0, Math.sin(angle) * (.18 - alongPage * .09)).toFixed(3));
      x += width * Math.cos(angle);
      z += width * Math.sin(angle);
    }
    const shadow = (Math.sin(Math.PI * progress)*.69).toFixed(3);
    if (turn.singleSheet) turn.oldLeft.style.setProperty('--turn-shadow',shadow);
    else {
      host.style.setProperty('--turn-shadow',shadow);
      host.style.setProperty('--shadow-x',(turn.reverse ? 23+sweep*52 : 77-sweep*52)+'%');
    }
  }

  function hide() {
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
    const {style, orientation, index, time, track, lines, revision, seek, generation, offset, scale, translation, typeface, weight, quiet, empty, focus: followInk} = frame;
    const printed = style !== 'bound_book';
    const reverse = style === 'lyric_book' && orientation === 'vertical';
    const newspaper = style === 'lyric_paper';
    const stride = newspaper ? newsLinesPerColumn : printed ? linesPerPage : 1;
    const sides = newspaper ? ['left','middle','right'] : ['left','right'];
    const spreadLength = stride * sides.length;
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
    }
    const first = index < 0 ? printed ? 0 : -2 : index - index % spreadLength;
    const scene = JSON.stringify([style,orientation,track?.id,track?.title,track?.artist,newspaper ? track?.coverUrl : null,generation,revision,translation,typeface,weight,empty]);
    const key = scene+':'+first;
    const preparationOptions = `:${scale}:${followInk}`;
    const continuous = previous && previous.style === style && previous.orientation === orientation && previous.seek === seek && previous.track === track?.id &&
      previous.revision === revision && previous.generation === generation && previous.offset === offset && time >= previous.time && time - previous.time < .25;
    if (previous?.scale !== scale) host.style.setProperty('--book-scale', scale);
    const focusChanged = previous?.focus !== followInk;
    if (focusChanged) host.classList.toggle('book-focus',followInk);
    view.classList.toggle('book-spotlight',printed && frame.spotlight);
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
      const turnDuration = Math.min(.94,cueLength*.72);
      const turnsForward = continuous && frame.turn && !quiet && index === first && previous.index === first-1 && first >= 2 && oldPages.length && turnDuration >= .18 && time-turnStart < turnDuration;
      const outgoing = turnsForward && newspaper ? host.cloneNode(true) : null;
      currentInk = null;
      inkTransitions = [];
      if (prepared) {
        host.remove();
        host = prepared.host;
        host.classList.remove('book-prepared');
        host.removeAttribute('aria-hidden');
        host.inert = false;
        pages = prepared.pages;
      } else {
        const makeLeaf = printed ? makePrintPage : makePage;
        pages = sides.map((side,offset) => makeLeaf(side,first+(reverse ? 1-offset : offset)*stride,frame));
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
    if (turn && (!continuous || quiet || !frame.turn)) finishTurn();
    if (turn) drawTurn(time);
    host.classList.toggle('book-turning', Boolean(turn));
    if (printed) {
      const changedCue = previous?.index !== index;
      let focusDuration = 0;
      if (changedCue || newSpread) {
        const pacing = ListeningEngine.cuePacing(lines[index], lines[index+1]);
        const natural = Boolean(continuous&&!quiet&&previous.index+1===index&&!pacing.instant);
        const inkDuration = natural && pacing.duration >= .19 ? Math.min(.58,Math.max(.16,pacing.duration*.61)) : 0;
        activatePrint(index,time,inkDuration);
        if (natural) focusDuration = pacing.duration*.88;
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
      drawEdition(time,quiet||!continuous||!frame.turn);
      drawPrint(time,quiet||!continuous);
      previous = {style,orientation,index,time,seek,generation,offset,scale,track:track?.id,revision,focus:followInk};
      const nextFirst = first+spreadLength;
      if (!quiet && frame.turn && style === 'lyric_book' && index >= nextFirst-7 && nextFirst < lines.length) {
        prepareBookSpread(scene+':'+nextFirst+preparationOptions,nextFirst,frame,reverse);
      } else if (preparation || preparedSpread) discardPreparation();
      return;
    }
    if (previous?.focus) aimCamera(false,time);
    if (!continuous || quiet) animateInk = false;
    else if (previous.index !== index) animateInk = previous.index + 1 === index;
    const elapsed = index >= 0 ? time - lines[index].t : 1;
    const cueLength = index >= 0 ? (lines[index + 1]?.t ?? time + 1) - lines[index].t : 1;
    const focusDuration = Math.min(.4, cueLength * .45);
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
      if (!current) continue;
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
  return {render, hide, get transitioning(){return Boolean(host?.dataset.print&&(turn||editionTurn));}};
})();

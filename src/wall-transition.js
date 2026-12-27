// Match covers by queue slot across free layout, filtering and arrangement.
// A song may be queued twice. Across the seam a slot may also have two tiles.
(() => {
  'use strict';
  const running = new Set();
  let active = null, observer = null, generation = 0;

  function stop() {
    generation++;
    observer?.disconnect();
    observer = null;
    for (const animation of running) animation.cancel();
    running.clear();
    active?.removeAttribute('data-reflow');
    active = null;
  }

  function covers(view, nodes) {
    const frame = view.getBoundingClientRect(), result = [];
    for (const node of nodes.values()) {
      const art = node.querySelector('.poster-art'), rect = art.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.right <= frame.left || rect.left >= frame.right ||
          rect.bottom <= frame.top || rect.top >= frame.bottom) continue;
      const copy = node.querySelector('.poster-copy');
      result.push({id:node.dataset.entry, x:rect.left, y:rect.top, w:rect.width, h:rect.height,
        ref:node, art, copy, zoom:node.currentCSSZoom || 1, opacity:+getComputedStyle(node).opacity, caption:+getComputedStyle(copy).opacity,
        rank:Math.hypot(rect.x+rect.width/2-frame.x-frame.width/2, rect.y+rect.height/2-frame.y-frame.height/2)});
    }
    return result.sort((a,b) => a.rank-b.rank);
  }

  function run(node, frames, duration) {
    const animation = node.animate(frames, {duration, easing:'cubic-bezier(.21,.79,.25,1)'});
    running.add(animation);
    const done = () => {
      if (running.delete(animation) && !running.size) stop();
    };
    animation.finished.then(done,done);
    return animation;
  }

  // A resize can replace the underlying grid before the old transforms finish.
  // Recover the painted frame from their original endpoints and eased progress.
  function inFlight(cover) {
    const p = cover.motion?.effect.getComputedTiming().progress ?? 1;
    const at = key => p === 1 ? cover[key] : cover.from[key]*(1-p) + cover[key]*p;
    return {id:cover.id, x:at('x'), y:at('y'), w:at('w'), h:at('h'),
      opacity:at('opacity'), caption:+getComputedStyle(cover.copy).opacity};
  }

  // A new, more central seam copy must not steal a stationary tile. Assign
  // the closest pairs for each queue slot first, even at the viewport edge.
  function match(previous, targets) {
    const slots = new Map(), pairs = [], used = new Set();
    for (const old of previous) {
      if (!slots.has(old.id)) slots.set(old.id, []);
      slots.get(old.id).push(old);
    }
    for (const cover of targets) {
      for (const old of slots.get(cover.id) || []) {
        const distance = Math.hypot(old.x-cover.x+(old.w-cover.w)/2, old.y-cover.y+(old.h-cover.h)/2);
        pairs.push({old, cover, distance});
      }
    }
    for (const {old, cover} of pairs.sort((a,b) => a.distance-b.distance)) {
      if (cover.from || used.has(old)) continue;
      cover.from = old;
      used.add(old);
    }
  }

  function play(view, nodes, previous, deadline) {
    const remaining = deadline - performance.now();
    if (!motionAllowed() || !previous.length || !nodes.size || remaining < 16) return;
    const targets = covers(view,nodes);
    match(previous,targets);
    for (const cover of targets) {
      const {ref,copy,zoom,from:old} = cover;
      if (!old) {
        cover.from = {x:cover.x,y:cover.y+7*zoom,w:cover.w,h:cover.h,opacity:0};
        cover.motion = run(ref, [{opacity:0, transform:'translateY(7px)'}, {opacity:1,transform:'none'}], Math.min(remaining,235));
        continue;
      }
      const distance = Math.hypot(old.x-cover.x,old.y-cover.y);
      const sx = old.w / cover.w, sy = old.h / cover.h;
      if (distance >= .1 || Math.abs(old.w-cover.w) >= .1 || Math.abs(old.h-cover.h) >= .1 || old.opacity < 1) {
        const duration = Math.min(remaining,275+distance*.19);
        const start = {opacity:old.opacity}, end = {transform:'none',opacity:1};
        const {gap,width,height} = ref._wallRect;
        const dx = (old.x-cover.x)/zoom, dy = (old.y-cover.y)/zoom;
        if (Math.abs(sx-sy) > .001) {
          // Very short windows crop the artwork. Change the crop box so that
          // object-fit can preserve both the image and the text proportions.
          start.transform = 'translate('+dx+'px,'+dy+'px)';
          start.width = width+(old.w-cover.w)/zoom+'px';
          start.height = height+(old.h-cover.h)/zoom+'px';
          end.width = width+'px';
          end.height = height+'px';
          const crop = r => ({width:r.w/zoom+'px',height:r.h/zoom+'px'});
          run(cover.art,[crop(old),crop(cover)],duration);
        } else {
          const x = dx + gap/2*(1-sx), y = dy + gap/2*(1-sy);
          start.transform = 'translate('+x+'px,'+y+'px) scale('+sx+','+sy+')';
        }
        cover.motion = run(ref,[start,end],duration);
      }
      if (old.caption !== cover.caption) {
        run(copy,[{opacity:old.caption},{}],Math.min(remaining,300));
      }
    }
    if (!running.size) return;
    active = view;
    view.setAttribute('data-reflow','');
    // Watch only the cards and their parent during this batch. Panning the
    // parent or changing a label must not restart the animation.
    observer = new MutationObserver(records => {
      if (!nodes.size || !view.isConnected || !motionAllowed()) return stop();
      if (records.some(record => record.type === 'attributes')) {
        const current = targets.map(inFlight);
        stop();
        play(view,nodes,current,deadline);
      } else {
        for (const anim of running) if (!anim.effect.target.isConnected) anim.cancel();
      }
    });
    observer.observe(targets[0].ref.parentNode,{childList:true});
    for (const {ref} of targets) observer.observe(ref,{attributes:true,attributeFilter:['style']});
  }

  function capture(view, nodes) {
    const previous = motionAllowed() ? covers(view,nodes) : [];
    stop();
    const ticket = generation;
    return () => {
      if (ticket !== generation) return;
      generation++;
      play(view,nodes,previous,performance.now()+425);
    };
  }
  window.WallTransition = Object.freeze({capture,stop,get moving(){return running.size>0}});
})();

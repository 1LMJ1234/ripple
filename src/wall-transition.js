// Match covers by queue slot across free layout, filtering and arrangement.
// A song may be queued twice. Across the seam a slot may also have two tiles.
(() => {
  'use strict';
  const running = new Set();
  let active = null;
  function stop() {
    for (const animation of running) animation.cancel();
    running.clear();
    active?.removeAttribute('data-reflow');
    active=null;
  }
  function covers(view, nodes) {
    const frame = view.getBoundingClientRect(), result = [];
    for (const node of nodes.values()) {
      const rect = node.querySelector('.poster-art').getBoundingClientRect();
      if (!rect.width || rect.right <= frame.left || rect.left >= frame.right ||
          rect.bottom <= frame.top || rect.top >= frame.bottom) continue;
      result.push({id:node.dataset.entry, x:rect.left, y:rect.top, size:rect.width,
        ref:node, rank:Math.hypot(rect.x+rect.width/2-frame.x-frame.width/2, rect.y+rect.height/2-frame.y-frame.height/2)});
    }
    return result.sort((a,b) => a.rank-b.rank);
  }
  function run(node, frames, duration) {
    const animation = node.animate(frames, {duration, easing:'cubic-bezier(.21,.79,.25,1)'});
    running.add(animation);
    const done = () => {
      if (running.delete(animation) && !running.size && active) {
        active.removeAttribute('data-reflow');active=null;
      }
    };
    animation.finished.then(done,done);
  }
  function capture(view, nodes) {
    const previous = motionAllowed() ? covers(view,nodes) : [];
    stop();
    return () => {
      if (!motionAllowed() || !previous.length || !nodes.size) return;
      const available = new Set(previous);
      for (const cover of covers(view,nodes)) {
        let old = null, best = Infinity;
        for (const candidate of available) {
          if (cover.id !== candidate.id) continue;
          const d = Math.hypot(candidate.x-cover.x, candidate.y-cover.y);
          if (d < best) { best=d; old=candidate; }
        }
        if (!old) {
          run(cover.ref, [{opacity:0, transform:'translateY(7px)'}, {opacity:1,transform:'none'}], 235);
          continue;
        }
        available.delete(old);
        const scale = old.size / cover.size;
        if (best < .5 && Math.abs(scale-1)<.005) continue;
        const inset = cover.ref._wallRect.gap/2 * (1-scale);
        const move = 'translate('+(old.x-cover.x+inset)+'px,'+(old.y-cover.y+inset)+'px) scale('+scale+')';
        run(cover.ref,[{transform:move},{transform:'none'}],Math.min(425,275+best*.19));
        run(cover.ref.querySelector('.poster-copy'),[{opacity:0},{opacity:0,offset:.27},{}],300);
      }
      if (running.size) { active=view; view.setAttribute('data-reflow',''); }
    };
  }
  window.WallTransition = Object.freeze({capture,stop,get moving(){return running.size>0}});
})();

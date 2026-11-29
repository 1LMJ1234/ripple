(() => {
  'use strict';
  const clocks = new Map();
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
  function timeFor(scene, now, pace = 1, reduced = false) {
    let clock = clocks.get(scene);
    if (!clock) { clock = { last: now, time: 0 }; clocks.set(scene, clock); }
    const dt = clock.last === null ? 0 : Math.max(0, Math.min(.05, (now - clock.last) / 1000));
    clock.last = now;
    clock.time += dt * clamp(pace, 0, 6) * (reduced ? .18 : 1);
    return clock.time;
  }
  function path(ctx, points) {
    if (!points.length) return;
    ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
  }
  function project(x, y, z, cx, cy, scale) {
    const perspective = 4.8 / (4.8 + z);
    return { x: cx + x * scale * perspective, y: cy + y * scale * perspective, z };
  }
  function glow(ctx, x, y, radius, color, alpha) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(${color},${alpha})`);
    gradient.addColorStop(.35, `rgba(${color},${alpha * .32})`);
    gradient.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = gradient; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  function render(ctx, scene, p) {
    if (p.intensity <= 0) return;
    const reduced = p.reduced;
    const t = timeFor(scene, p.now, p.pace, reduced);
    const low = clamp(p.low, 0, 1) * (reduced ? .12 : 1);
    const mid = clamp(p.mid, 0, 1) * (reduced ? .12 : 1);
    const high = clamp(p.high, 0, 1) * (reduced ? .12 : 1);
    const w = p.width, h = p.height;
    const cx = w * .58, cy = h * .43;
    const scale = Math.min(w, h) * .255;
    const quality = Math.round(clamp(p.quality, 0, 2));
    // Silver uses shaded facets rather than one strip fill. Keep its facet
    // density bounded separately while retaining the detail control.
    const count = Math.round((scene === 'argent' ? [32, 44, 56][quality] : scene === 'orrery' ? [48, 64, 80][quality] : [48, 72, 96][quality]) * clamp(p.detail, .6, 1.4));
    let impulse = 0;
    const bursts = reduced ? [] : (p.bursts || []).filter(b => b.scene === scene && p.now >= b.born && p.now - b.born < 2400).slice(-4);
    for (const burst of bursts) {
      const age = (p.now - burst.born) / 1000;
      if (burst.scene === scene && age >= 0 && age < 2.4) {
        impulse = Math.max(impulse, Math.sin(Math.min(1, age / .25) * Math.PI / 2) * Math.exp(-age * 1.8));
      }
    }
    const rippleAt = (x, y) => {
      let energy = 0;
      for (const burst of bursts) {
        const age = (p.now - burst.born) / 1000;
        const distance = Math.hypot(x - burst.x, y - burst.y) / scale;
        energy += Math.exp(-Math.pow((distance - age * 1.3) / .2, 2)) * Math.sin(Math.min(1, age * 5) * Math.PI / 2) * Math.exp(-age * 1.3);
      }
      return Math.min(.8, energy);
    };
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.globalAlpha = clamp(p.intensity, 0, 1);
    const sky = ctx.createLinearGradient(0, 0, w, h);
    sky.addColorStop(0, scene === 'singularity' ? '#080710' : '#060d17');
    sky.addColorStop(.6, '#03060c'); sky.addColorStop(1, '#090b13');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    const brightness = clamp(p.glow, .3, 1.6);
    glow(ctx, cx, cy, scale * 2.1, scene === 'singularity' ? '159,104,74' : '89,142,183', .11 * brightness);
    if (scene === 'orrery') {
      // Painter-sorted ribbons make the interlocking rings occlude correctly.
      const quads = [];
      for (let ring = 0; ring < 3; ring++) {
        const tilt = .35 + ring * .89 + Math.sin(t * .12 + ring) * .12;
        const turn = t * (.09 + ring * .025) + ring * 1.08;
        const radius = .92 + ring * .15 + low * .045;
        const sample = (a, r, height = -.024) => {
          const x = Math.cos(a) * r, v = Math.sin(a) * r;
          const y = v * Math.cos(tilt) - height * Math.sin(tilt), z = v * Math.sin(tilt) + height * Math.cos(tilt);
          return project(x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn), z, cx, cy, scale);
        };
        for (let i = 0; i < count; i++) {
          const a = i / count * TAU, b = (i + 1) / count * TAU;
          const width = .035 + mid * .008;
          const points = [sample(a, radius - width), sample(b, radius - width), sample(b, radius + width), sample(a, radius + width)];
          const shine = Math.pow(.5 + .5 * Math.cos(a + turn - .8), ring === 1 ? 6 : 12);
          quads.push({ points, z: points.reduce((v, point) => v + point.z, 0) / 4, shine, ring,
            endShine: Math.pow(.5 + .5 * Math.cos(b + turn - .8), ring === 1 ? 6 : 12) });
          for (const sign of [-1, 1]) {
            const r = radius + sign * width;
            const side = [sample(a,r,-.024),sample(b,r,-.024),sample(b,r,.024),sample(a,r,.024)];
            quads.push({ points: side, z: side.reduce((sum,point)=>sum+point.z,0)/4, shine, ring, side: true, inner: sign < 0 });
          }
        }
      }
      quads.sort((a, b) => b.z - a.z);
      // Opaque metal faces avoid doubled alpha at shared tessellation edges.
      ctx.globalAlpha = 1;
      for (const q of quads) {
        const ripple = rippleAt(q.points[0].x, q.points[0].y);
        const occlusion = .85 + .15 * clamp((q.z + 1.7) / 3.4, 0, 1);
        const light = clamp(.24 + q.shine * .65 * brightness + high * .08 + ripple * .35, 0, 1) * occlusion * clamp(p.intensity, 0, 1);
        const tint = q.ring === 1 ? [218, 185, 135] : [176, 211, 237];
        if (q.side) {
          const gain = (q.inner ? .10 : .17) + q.shine * .24 * brightness;
          path(ctx,q.points); ctx.fillStyle = `rgb(${tint.map(v=>Math.round(v*gain*clamp(p.intensity,0,1))).join(',')})`; ctx.fill();
          continue;
        }
        const endLight = clamp(.24 + q.endShine * .65 * brightness + high * .08 + ripple * .35, 0, 1) * occlusion * clamp(p.intensity, 0, 1);
        const metal = ctx.createLinearGradient(q.points[0].x, q.points[0].y, q.points[1].x, q.points[1].y);
        metal.addColorStop(0, `rgb(${tint.map(v => Math.round(v * light)).join(',')})`);
        metal.addColorStop(1, `rgb(${tint.map(v => Math.round(v * endLight)).join(',')})`);
        path(ctx, q.points); ctx.fillStyle = metal; ctx.fill();
        // A subpixel overlap closes antialiasing cracks between adjacent faces.
        ctx.strokeStyle = metal; ctx.lineWidth = .65; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(q.points[2].x, q.points[2].y); ctx.lineTo(q.points[3].x, q.points[3].y);
        ctx.strokeStyle = `rgba(226,241,255,${(.12 + q.shine * .5) * clamp(p.intensity, 0, 1)})`; ctx.lineWidth = .7; ctx.stroke();
      }
      ctx.globalAlpha = clamp(p.intensity, 0, 1);
      const hub = ctx.createRadialGradient(cx-scale*.025,cy-scale*.03,0,cx,cy,scale*.075);
      hub.addColorStop(0,'#c0ced3'); hub.addColorStop(.28,'#566875'); hub.addColorStop(.72,'#15202b'); hub.addColorStop(1,'#040a11');
      ctx.beginPath();ctx.arc(cx,cy,scale*.075,0,TAU);ctx.fillStyle=hub;ctx.fill();
      glow(ctx, cx, cy, scale * .25, '194,222,247', (.25 + mid * .24) * brightness);
    } else if (scene === 'singularity') {
      const disc = (front) => {
        for (let band = 0; band < 9; band++) {
          const radius = .57 + band * .084 + low * .035;
          const sheet = [];
          for (const edge of [0, 1]) for (let i = 0; i <= count; i++) {
            const a = (front ? 0 : Math.PI) + (edge ? count - i : i) / count * Math.PI;
            const rr = radius + (edge ? .081 : 0);
            const bend = Math.exp(-Math.pow(Math.cos(a) * 4, 2)) * (front ? .02 : -.24);
            sheet.push({ x: cx + Math.cos(a) * rr * scale * 1.65,
              y: cy + (Math.sin(a) * rr * .31 + bend) * scale });
          }
          path(ctx, sheet);
          const emission = ctx.createLinearGradient(cx - scale * 2, cy, cx + scale * 2, cy);
          const alpha = (.30 - band * .026) * brightness * (1 + Math.sin(t * .43 - band * .64) * .10);
          const highlight = .5 + Math.sin(t * .28) * .16;
          emission.addColorStop(0, `rgba(141,88,89,${alpha * .25})`);
          emission.addColorStop(highlight - .17, `rgba(230,173,124,${alpha})`);
          emission.addColorStop(highlight, `rgba(255,227,185,${alpha * 1.5})`);
          emission.addColorStop(1, `rgba(141,88,89,${alpha * .25})`);
          ctx.fillStyle = emission; ctx.fill();
          ctx.beginPath();
          for (let i = 0; i <= count; i++) {
            const a = (front ? 0 : Math.PI) + i / count * Math.PI;
            const bend = Math.exp(-Math.pow(Math.cos(a) * 4, 2)) * (front ? .02 : -.24);
            const x = cx + Math.cos(a) * radius * scale * 1.65;
            const y = cy + (Math.sin(a) * radius * .31 + bend) * scale;
            if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(${band < 3 ? '244,212,165' : '167,115,107'},${(.30 - band * .028 + impulse * .15) * brightness})`;
          ctx.lineWidth = (band < 3 ? 1.2 : .7) + mid * .7; ctx.stroke();
          // A second continuous filament resolves sheet thickness. Its drift
          // follows the integral scene clock, preserving continuity on tuning.
          if (band < 5 && quality > 0) {
            ctx.beginPath();
            for (let i=0;i<=count;i++) {
              const a=(front?0:Math.PI)+i/count*Math.PI;
              const bend=Math.exp(-Math.pow(Math.cos(a)*4,2))*(front?.02:-.24);
              const rr=radius+.035+Math.sin(a*8-t*.22+band)*.004;
              const x=cx+Math.cos(a)*rr*scale*1.65,y=cy+(Math.sin(a)*rr*.31+bend)*scale;
              if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
            }
            ctx.strokeStyle=`rgba(247,202,150,${(.07-band*.009)*brightness})`;ctx.lineWidth=.55;ctx.stroke();
          }
        }
      };
      disc(false);
      const r = scale * (.43 + low * .025);
      glow(ctx, cx, cy, r * 1.65, '230,159,96', .23 * brightness);
      ctx.fillStyle = '#020307'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(241,212,174,${.46 * brightness})`; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(cx, cy, r * 1.025, r, -.18, Math.PI * .95, Math.PI * 1.97); ctx.stroke();
      ctx.strokeStyle=`rgba(255,229,185,${.16*brightness})`;ctx.lineWidth=.6;
      ctx.beginPath();ctx.ellipse(cx,cy,r*1.06,r*1.045,-.18,Math.PI*1.08,Math.PI*1.91);ctx.stroke();
      disc(true);
      // Coherent orbiting knots follow the disc, with no random per-frame noise.
      for (let i = 0; i < [12, 20, 28][quality]; i++) {
        const a = i * 2.39996 + t * (.22 + (i % 3) * .07);
        const radius = .64 + (i % 7) * .084;
        const x = cx + Math.cos(a) * radius * scale * 1.65;
        const y = cy + Math.sin(a) * radius * scale * .31;
        if (Math.sin(a) < 0 && Math.hypot(x - cx, y - cy) < r) continue;
        ctx.fillStyle = `rgba(255,227,190,${(.35 + high * .35) * brightness})`;
        ctx.beginPath(); ctx.ellipse(x, y, 1.8 + high, .7, 0, 0, TAU); ctx.fill();
      }
    } else if (scene === 'argent') {
      // Folded reflective strips, lit by their local slope rather than glow.
      for (let strip = 0; strip < [5, 7, 9][quality]; strip++) {
        const points = [], lower = [];
        const yBase = cy + (strip - ([5, 7, 9][quality] - 1) / 2) * scale * .115;
        for (let i = 0; i <= count; i++) {
          const u = i / count, x = w * (.2 + u * .77);
          const envelope = Math.sin(u * Math.PI);
          const wave = Math.sin(u * 7.2 + t * .32 + strip * .27) * .30
            + Math.sin(u * 12.8 - t * .18 + strip * .42) * (.055 + mid * .07);
          const y = yBase + wave * scale * envelope + low * scale * .045 * Math.sin(u * 5 + strip);
          points.push({ x, y });
          lower.push({ x, y: y + (8 + strip * 1.7 + rippleAt(x, y) * 16) * envelope });
        }
        // Each facet receives its light from the actual local strip slope.
        // Specular bands therefore bend with the sheet instead of sliding
        // independently across a flat horizontal gradient.
        const shade = (index) => {
          const before = points[Math.max(0,index-1)], after = points[Math.min(count,index+1)];
          const slope = (after.y-before.y)/Math.max(1,after.x-before.x);
          const lit = window.SceneMaterials.lighting('argent', [-slope*2.4,-.40,.88]);
          const gain = .27 + lit.diffuse*.50 + lit.specular*1.8 + lit.fresnel*.13;
          return `rgb(${[176,207,223].map(v=>Math.round(Math.min(255,v*gain*brightness*clamp(p.intensity,0,1)))).join(',')})`;
        };
        const shades=points.map((_,i)=>shade(i));
        ctx.globalAlpha=1;
        for(let i=0;i<count;i++) {
          path(ctx,[{x:points[i].x-.25,y:points[i].y},{x:points[i+1].x+.25,y:points[i+1].y},
            {x:lower[i+1].x+.25,y:lower[i+1].y},{x:lower[i].x-.25,y:lower[i].y}]);
          const metal=ctx.createLinearGradient(points[i].x,points[i].y,points[i+1].x,points[i+1].y);
          metal.addColorStop(0,shades[i]);metal.addColorStop(1,shades[i+1]);
          ctx.fillStyle=metal;ctx.fill();
        }
        ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
        ctx.globalAlpha=clamp(p.intensity,0,1);
        ctx.strokeStyle = `rgba(211,233,246,${.16 * brightness})`; ctx.lineWidth = .7; ctx.stroke();
      }
    }
    ctx.restore();
  }
  function suspend() { clocks.forEach(clock => { clock.last = null; }); }
  window.AtelierScenes = { render, timeFor, suspend, pause: suspend, resume: suspend, destroy: () => clocks.clear(),
    inspect: () => [...clocks.entries()].map(([scene, c]) => ({ scene, time: c.time })) };
})();

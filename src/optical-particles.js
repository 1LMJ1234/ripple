(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
  const fract = x => x - Math.floor(x);
  const hash = x => fract(Math.sin(x * 127.1 + 311.7) * 43758.5453);
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const seeds = Array.from({ length: 180 }, (_, i) => ({ x: hash(i + 1), y: hash(i + 251), z: hash(i + 601), phase: hash(i + 911) * TAU, drift: .65 + hash(i + 1213) * .7 }));
  seeds.sort((a, b) => a.z - b.z);
  // A fixed interleaved depth order keeps existing particles in place when
  // quality or density changes. 73 is coprime to the 180-item pool.
  const orderedSeeds = seeds.map((_, i) => seeds[(i * 73) % seeds.length]);
  const populations = new Map(), mistPopulations = new Map();
  const sprites = new Map();
  let mistTexture;
  function sprite(mode, depth) {
    const key = `${mode}:${depth}`;
    if (sprites.has(key)) return sprites.get(key);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 48;
    const ctx = canvas.getContext('2d');
    const tint = mode === 'bio' ? (depth === 1 ? '176,239,184' : '111,229,219') : '164,195,238';
    const glow = ctx.createRadialGradient(24, 24, 0, 24, 24, 23);
    if (mode === 'lens') {
      glow.addColorStop(0, `rgba(${tint},.025)`); glow.addColorStop(.66, `rgba(${tint},.065)`);
      glow.addColorStop(.83, `rgba(${tint},.18)`); glow.addColorStop(1, `rgba(${tint},0)`);
    } else {
      glow.addColorStop(0, `rgba(235,255,251,${depth === 2 ? .48 : .96})`);
      glow.addColorStop(depth === 2 ? .3 : .10, `rgba(${tint},.55)`);
      glow.addColorStop(.48, `rgba(${tint},.08)`); glow.addColorStop(1, `rgba(${tint},0)`);
    }
    ctx.fillStyle = glow; ctx.fillRect(0, 0, 48, 48);
    sprites.set(key, canvas); return canvas;
  }
  function sample(seed, t, mode, out = {}) {
    const travel = t * .018 * seed.drift * (.4 + seed.z);
    const y = fract(seed.y - travel);
    const x = fract(seed.x + Math.sin(t * .16 + seed.phase) * .033 + Math.sin(t * .063 + seed.phase * 1.7) * .018);
    const life = smooth(y * 12) * smooth((1 - y) * 12) * smooth(x * 14) * smooth((1 - x) * 14);
    const pulse = mode === 'bio' ? .44 + .56 * Math.pow(.5 + .5 * Math.sin(t * .63 + seed.phase), 2) : .8 + .2 * Math.sin(t * .21 + seed.phase);
    out.x = x; out.y = y; out.alpha = life * pulse;
    return out;
  }
  function render(ctx, mode, p) {
    const q = Math.round(clamp(p.quality, 0, 2));
    const t = window.AtelierScenes.timeFor(`particle:${mode}`, p.now, p.speed, p.reduced);
    const density = clamp(p.density, 0, 2) * clamp(p.visualDensity, 0, 1.5);
    const count = Math.min(seeds.length, Math.round([30, 52, 78][q] * density * (p.reduced ? .55 : 1)));
    let population = populations.get(mode);
    if (!population) {
      population = { alpha: new Float32Array(seeds.length), last: p.now,
        points: orderedSeeds.map(seed => ({ x: seed.x, y: seed.y, vx: 0, vy: -.018 * seed.drift * (.4 + seed.z) })) };
      population.alpha.fill(1, 0, count);
      populations.set(mode, population);
    }
    const dt = population.last === null ? 0 : clamp((p.now - population.last) / 1000, 0, .05);
    population.last = p.now;
    if (p.intensity <= 0) return;
    const blend = 1 - Math.exp(-dt * 9);
    const music=p.reduced?null:window.ScenePulse?.material?.();
    const crest=music?.crest||0;
    const audio = p.reduced ? 0 : clamp(mode === 'ions' ? music?.air??p.high : mode === 'bio' ? music?.voice??p.mid : music?.bass??p.low, 0, 1);
    const size = clamp(p.size, .5, 1.8);
    const damping=Math.exp(-dt*2.4), step=dt*clamp(p.speed??1,0,3)*(p.reduced?.18:1);
    ctx.save(); ctx.shadowBlur = 0; ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < orderedSeeds.length; i++) {
      const target = i < count ? 1 : 0;
      population.alpha[i] += (target - population.alpha[i]) * blend;
      if (population.alpha[i] < .002) continue;
      const seed = orderedSeeds[i], point = population.points[i];
      const crosswind=Math.sin(seed.phase+point.y*5.+t*.23);
      const flow=mode==='ions'?crosswind*.038:mode==='bio'?.025*Math.sin(4*point.x+t*.31):.014*crosswind;
      const targetX=Math.cos(t*.16+seed.phase)*.0053+Math.cos(t*.063+seed.phase*1.7)*.0011+flow*(audio+crest)*seed.z;
      const targetY=-.018*seed.drift*(.4+seed.z)*(1+crest*.79+audio*(.5+.48*crosswind));
      point.vx = point.vx * damping + targetX * (1 - damping); point.vy = point.vy * damping + targetY * (1 - damping);
      const previousX = point.x, previousY = point.y;
      point.x = fract(point.x + point.vx * step); point.y = fract(point.y + point.vy * step);
      const life = smooth(point.y * 12) * smooth((1 - point.y) * 12) * smooth(point.x * 14) * smooth((1 - point.x) * 14);
      const pulse = mode === 'bio' ? .44 + .56 * Math.pow(.5 + .5 * Math.sin(t * .63 + seed.phase), 2) : .8 + .2 * Math.sin(t * .21 + seed.phase);
      point.alpha = life * pulse;
      const x = point.x * p.width, y = point.y * p.height;
      const near = seed.z > .87, depth = near ? 2 : seed.z > .45 ? 1 : 0;
      ctx.globalAlpha = Math.min(1, clamp(p.intensity, 0, 1) * point.alpha * population.alpha[i] * (near ? .48 : .62 + seed.z * .35) * (1 + audio * .24*crosswind));
      if (mode === 'ions') {
        const dx = point.x - previousX || point.vx * .18, dy = point.y - previousY || point.vy * .18;
        // Do not bridge a wrapped lifecycle with a screen-spanning streak.
        const length = Math.hypot(dx * p.width, dy * p.height) || 1;
        const tx = Math.abs(dx) < .1 ? dx * p.width / length : 0;
        const ty = Math.abs(dy) < .1 ? dy * p.height / length : -1;
        for (let tail = 3; tail >= 1; tail--) {
          ctx.beginPath(); ctx.moveTo(x - tx * tail * 3.4 * size, y - ty * tail * 3.4 * size);
          ctx.lineTo(x - tx * (tail - 1) * 3.4 * size, y - ty * (tail - 1) * 3.4 * size);
          ctx.strokeStyle = `rgba(120,200,242,${(4 - tail) * .13})`; ctx.lineWidth = (.6 + seed.z) * size; ctx.stroke();
        }
        const radius = (2.5 + seed.z * 3) * size;
        ctx.drawImage(sprite('ions', depth), x - radius, y - radius, radius * 2, radius * 2);
      } else {
        const radius = (mode === 'lens' ? 3 + seed.z ** 3 * 18 : 2.7 + seed.z ** 2 * 7) * size;
        ctx.drawImage(sprite(mode, depth), x - radius, y - radius, radius * 2, radius * 2);
        if (mode === 'lens' && near) {
          ctx.beginPath(); ctx.ellipse(x, y, radius * .79, radius * .79, seed.phase, 3.7, 4.8);
          ctx.strokeStyle = 'rgba(211,225,255,.12)'; ctx.lineWidth = .55; ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(fract(x)), fy = smooth(fract(y));
    const a = hash(ix + iy * 53), b = hash(ix + 1 + iy * 53), c = hash(ix + (iy + 1) * 53), d = hash(ix + 1 + (iy + 1) * 53);
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }
  function fogTexture() {
    if (mistTexture) return mistTexture;
    const canvas = document.createElement('canvas'); canvas.width = 192; canvas.height = 96;
    const ctx = canvas.getContext('2d'), data = ctx.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
      const u = x / (canvas.width - 1), v = y / (canvas.height - 1);
      const turbulence = noise(u * 5, v * 3) * .58 + noise(u * 11 + 7, v * 7) * .28 + noise(u * 23, v * 15 + 3) * .14;
      const envelope = Math.pow(Math.sin(u * Math.PI) * Math.sin(v * Math.PI), 1.7);
      const i = (y * canvas.width + x) * 4;
      data.data[i] = 132; data.data[i + 1] = 157; data.data[i + 2] = 182;
      data.data[i + 3] = Math.round(smooth((turbulence - .2) * 1.65) * envelope * 175);
    }
    ctx.putImageData(data, 0, 0); mistTexture = canvas; return canvas;
  }
  function renderMist(ctx, mode, p) {
    const t = window.AtelierScenes.timeFor(`particle:${mode}`, p.now, mode === 'mist' ? p.flow : .7, p.reduced);
    if (p.intensity <= 0) return;
    const count = [5, 8, 11][Math.round(clamp(p.quality, 0, 2))];
    let population = mistPopulations.get(mode);
    if (!population) {
      population = { alpha: new Float32Array(11), last: p.now }; population.alpha.fill(1, 0, count); mistPopulations.set(mode, population);
    }
    const dt = population.last === null ? 0 : clamp((p.now - population.last) / 1000, 0, .05); population.last = p.now;
    const blend = 1 - Math.exp(-dt * 7);
    const texture = fogTexture();
    const score=p.reduced?null:window.ScenePulse?.material?.();
    const clearing=(score?.crest||0)*.10+(score?.story?.wake||0)*.04;
    ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.shadowBlur = 0; ctx.imageSmoothingEnabled = true;
    for (let i = 0; i < 11; i++) {
      population.alpha[i] += ((i < count ? 1 : 0) - population.alpha[i]) * blend;
      if (population.alpha[i] < .002) continue;
      const z = .3 + hash(i + 73) * .7, direction = i % 2 ? 1 : -1;
      const cycle = fract(hash(i + 117) + t * .009 * z * direction);
      const envelope = smooth(cycle * 7) * smooth((1 - cycle) * 7);
      const width = p.width * (.55 + z * .45), height = p.height * (.15 + z * .17);
      const x = cycle * (p.width + width * .3) - width * .65;
      const y = p.height * ((mode === 'haze' ? .09 : .43) + hash(i + 303) * .23 + Math.sin(t * .085 + i * 1.9) * .018 + direction*z*clearing);
      ctx.globalAlpha = clamp(p.intensity, 0, 1) * envelope * population.alpha[i] * (.18 + z * .14) * (mode === 'haze' ? clamp(p.depth, .3, 1.8) : 1);
      ctx.drawImage(texture, x, y, width, height);
    }
    ctx.restore();
  }
  function suspend() { populations.forEach(p => { p.last = null; }); mistPopulations.forEach(p => { p.last = null; }); window.AtelierScenes?.suspend(); }
  window.OpticalParticles = { render, renderMist, sample, fogTexture, suspend, pause: suspend, resume: suspend,
    destroy: () => { populations.clear(); mistPopulations.clear(); sprites.clear(); mistTexture = null; },
    inspect: () => ({ sprites: sprites.size, fogTextures: mistTexture ? 1 : 0,
      mistLayers: [...mistPopulations.entries()].map(([mode, p]) => ({ mode, count: p.alpha.length, visible: p.alpha.filter(a => a >= .002).length })),
      populations: [...populations.entries()].map(([mode, p]) => ({ mode, count: p.points.length,
        visible: p.alpha.filter(a => a >= .002).length, finite: p.points.every(s => [s.x, s.y, s.vx, s.vy].every(Number.isFinite)) })) }) };
})();

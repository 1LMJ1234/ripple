/* Music-driven ambient fields. No timer, DOM measurement, or audio graph here. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2, CAPACITY = 160;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : a));
  const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const follow = (v, to, dt, rate) => v + (to - v) * -Math.expm1(-dt * rate);
  const seeds = Array.from({length: CAPACITY}, (_, i) => ({
    x: .04 + hash(i + 1) * .92, y: .04 + hash(i + 251) * .92,
    z: hash(i + 601), phase: hash(i + 911) * TAU, rate: .5 + hash(i + 1213)
  }));
  const modes = ['constellation', 'sonic', 'chromatic'];
  function flow(index,time,out={}) {
    const s=seeds[Math.abs(index|0)%CAPACITY],t=Number.isFinite(time)?time:0,travel=t*s.rate,phase=s.phase;
    out.x=s.x+Math.sin(travel*.22+phase)*(.018+s.z*.026)+Math.cos(travel*.097+phase*1.7)*.012;
    out.y=s.y+Math.cos(travel*.17+phase)*(.018+s.z*.022)+Math.sin(travel*.071+phase*2.3)*.012;
    out.angle=phase+travel*.15;out.size=.55+s.z*1.45;
    out.twinkle=.65+.35*(.5+.5*Math.sin(t*(.35+s.z*.22)+phase)*Math.cos(t*.17+phase*.7));
    return out;
  }
  // Every mode keeps the same seeded depth. Audio changes the material,
  // never the trajectory or the population of the field.
  function optics(frame,z,out={}){
    const focus=1-Math.abs(z-.64);
    out.radius=.76+.47*z+.095*frame.low;
    out.halo=.17+.18*z+.16*frame.mid;
    out.core=clamp(.13+.64*focus**3+.23*frame.high*focus,0,1);
    return out;
  }
  function create() {
    const points = seeds.map(() => ({x: 0, y: 0, alpha: 0, angle: 0, size: 1}));
    let last = null, time = 0, speed = null, low = 0, mid = 0, high = 0, primed = false;
    const frame = {points, time: 0, low: 0, mid: 0, high: 0, visible: 0, capacity: CAPACITY};
    function update(p) {
      const dt = last === null ? 0 : clamp((p.now - last) / 1000, 0, .05);
      last = p.now;
      const reduced = !!p.reduced, response = reduced ? 0 : clamp(p.response ?? 1, 0, 1.8);
      const nextSpeed = reduced ? 0 : clamp(p.speed ?? 1, 0, 1.8);
      // Integrate the speed. Multiplying absolute time by a slider value jumps.
      speed = speed === null || nextSpeed === 0 ? nextSpeed : follow(speed, nextSpeed, dt, 5);
      time += dt * speed;
      low = reduced ? 0 : follow(low, p.playing ? clamp(p.low, 0, 1) * response : 0, dt, 4);
      mid = reduced ? 0 : follow(mid, p.playing ? clamp(p.mid, 0, 1) * response : 0, dt, 6);
      high = reduced ? 0 : follow(high, p.playing ? clamp(p.high, 0, 1) * response : 0, dt, 8);
      const quality = Math.round(clamp(p.quality ?? 1, 0, 2));
      const count = Math.min(CAPACITY, Math.round([38, 70, 106][quality] * clamp(p.density ?? 1, 0, 2) * (reduced ? .55 : 1)));
      let visible = 0, coverage = 0;
      for (let i = 0; i < CAPACITY; i++) {
        const s = seeds[i], a = points[i], target = i < count ? 1 : 0;
        a.alpha = primed ? follow(a.alpha, target, dt, 5) : target;
        if (a.alpha > .002) visible++;
        coverage+=a.alpha;
        // Bounded curl has no screen-edge wrap or respawn discontinuity.
        flow(i,time,a);
      }
      primed = true;
      Object.assign(frame, {time, low, mid, high, visible,coverage:Math.min(1,coverage/[38,70,106][quality])});
      return frame;
    }
    return {update, suspend: () => { last = null; }, frame};
  }
  function links(points, width, height, reach = 112) {
    // At most 12 candidate checks and 2 links per point, even at full density.
    const bins = new Map(), result = [], radius = Math.max(1, reach), r2 = radius * radius;
    let checks = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i]; if (a.alpha < .01) continue;
      const x = Math.floor(a.x * width / radius), y = Math.floor(a.y * height / radius);
      let checked = 0, joined = 0;
      neighbors: for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const bucket = bins.get((x + dx) + ':' + (y + dy)); if (!bucket) continue;
        for (const j of bucket) {
          if (checked >= 12 || joined >= 2) break neighbors;
          checked++; checks++;
          const b = points[j], distance2 = ((a.x - b.x) * width) ** 2 + ((a.y - b.y) * height) ** 2;
          if (distance2 < r2) { result.push({a: i, b: j, alpha: Math.min(a.alpha, b.alpha) * (1 - distance2 / r2) ** 2}); joined++; }
        }
      }
      const key = x + ':' + y; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(i);
    }
    return {items: result, checks};
  }
  const api = {create, links, flow, optics, seeds, modes, capacity: CAPACITY};
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  const fields = new Map(), sprites = new Map();
  let lastStats = {mode: '', visible: 0, links: 0, checks: 0};
  const tints = ['158,211,240','207,174,242','133,225,204','242,195,151','230,160,202','179,197,250'];
  function glow(tint) {
    if (sprites.has(tint)) return sprites.get(tint);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40;
    const ctx = canvas.getContext('2d'), g = ctx.createRadialGradient(20,20,0,20,20,20);
    g.addColorStop(0,`rgba(${tint},.95)`); g.addColorStop(.15,`rgba(${tint},.68)`);
    g.addColorStop(.5,`rgba(${tint},.12)`); g.addColorStop(1,`rgba(${tint},0)`);
    ctx.fillStyle=g;ctx.fillRect(0,0,40,40);
    // Only the current palette and six prism colors are retained.
    if (sprites.size >= 8) sprites.delete(sprites.keys().next().value);
    sprites.set(tint,canvas);return canvas;
  }
  function render(ctx, mode, p) {
    if (!modes.includes(mode) || p.intensity <= 0 || p.width <= 0 || p.height <= 0) return;
    if (!fields.has(mode)) fields.set(mode,create());
    const frame = fields.get(mode).update(p), w = p.width, h = p.height;
    const tone = /^\d+,\s*\d+,\s*\d+$/.test(p.tint || '') ? p.tint : tints[0];
    const size = clamp(p.size ?? 1,.4,1.8), intensity = clamp(p.intensity,0,1);
    ctx.save();ctx.globalCompositeOperation='screen';ctx.shadowBlur=0;ctx.lineCap='round';
    let network={items:[],checks:0};
    if (mode === 'constellation') {
      network=links(frame.points,w,h,Math.min(170,Math.max(90,Math.min(w,h)*.18)));
      ctx.strokeStyle=`rgb(${tone})`;ctx.lineWidth=.9;
      for (const line of network.items) {
        const a=frame.points[line.a],b=frame.points[line.b];ctx.globalAlpha=intensity*line.alpha*(.5+frame.mid*.3);
        ctx.beginPath();ctx.moveTo(a.x*w,a.y*h);ctx.lineTo(b.x*w,b.y*h);ctx.stroke();
      }
    }
    if (mode === 'sonic') {
      ctx.strokeStyle=`rgb(${tone})`;
      for(let i=0;i<6;i++)for(let shell=0;shell<3;shell++) {
        const s=seeds[i*17],phase=(frame.time*.07+s.phase/TAU+shell/3)%1;
        const envelope=Math.sin(phase*Math.PI)**2, radius=(18+phase*Math.min(w,h)*.24)*size;
        ctx.globalAlpha=intensity*envelope*frame.coverage*(.3+frame.low*.3);ctx.lineWidth=.9+frame.high*.7;
        ctx.beginPath();ctx.ellipse(s.x*w,s.y*h,radius,radius*(.44+s.z*.22),s.phase*.13,0,TAU);ctx.stroke();
      }
    }
    const material={};
    for(let i=0;i<frame.points.length;i++) {
      const a=frame.points[i];if(a.alpha<.002)continue;
      const s=seeds[i],x=a.x*w,y=a.y*h;
      optics(frame,s.z,material);
      const r=(1.5+a.size*1.6)*size*material.radius;
      const tint=mode==='chromatic'?tints[i%tints.length]:tone;
      const shimmer=p.reduced?1:.78+.22*Math.sin(frame.time*.55+s.phase);
      const light=intensity*a.alpha*shimmer,texture=glow(tint);
      const halo=r*(2.35+frame.low*.36);
      ctx.globalAlpha=light*material.halo;
      ctx.drawImage(texture,x-halo,y-halo,halo*2,halo*2);
      ctx.globalAlpha=light*material.core;
      ctx.drawImage(texture,x-r,y-r,r*2,r*2);
      if(mode==='chromatic'&&s.z>.4) {
        const angle=a.angle,dx=Math.cos(angle)*r*1.5,dy=Math.sin(angle)*r*1.5;
        ctx.globalAlpha=light*(.35+frame.high*.23);ctx.fillStyle=`rgb(${tint})`;
        ctx.beginPath();ctx.moveTo(x+dx,y+dy);ctx.lineTo(x-dy*.38,y+dx*.38);ctx.lineTo(x-dx,y-dy);ctx.lineTo(x+dy*.38,y-dx*.38);ctx.closePath();ctx.fill();
      }
    }
    ctx.restore();lastStats={mode,visible:frame.visible,links:network.items.length,checks:network.checks};
  }
  root.ResonanceField={...api,render,suspend:()=>fields.forEach(f=>f.suspend()),inspect:()=>({...lastStats,populations:fields.size,sprites:sprites.size,capacity:CAPACITY,clocks:[...fields].map(([mode,f])=>({mode,time:f.frame.time}))}),destroy:()=>{fields.clear();sprites.clear();}};
})(typeof window === 'object' ? window : globalThis);

(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SceneMaterials = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  const families = {
    metal: { roughness: .28, metal: .82, emission: .04, finish: .82 },
    cloth: { roughness: .72, metal: .08, emission: 0, finish: .65 },
    water: { roughness: .18, metal: 0, emission: .04, finish: .60 },
    stone: { roughness: .58, metal: .16, emission: .02, finish: .75 },
    glass: { roughness: .12, metal: .04, emission: .12, finish: .55 },
    light: { roughness: .42, metal: .1, emission: .56, finish: .50 },
    volume: { roughness: .8, metal: 0, emission: .30, finish: .48 },
    organic: { roughness: .82, metal: 0, emission: 0, finish: .54 }
  };
  const assignments = {
    fogged_car:['glass','雾气与清玻璃'],city_lights:['light','街区窗灯'],rain_platform:['stone','湿站台'],
    neon_alley:['water','街面积水与霓虹倒影'],
    alpine_frost: ['stone','粗岩与积雪'], ink_wash: ['cloth','纸纤维与湿墨沉积'],
    basalt_ember: ['stone','玄武岩与熔岩冷壳'],
    bamboo_dawn: ['organic','竹节、透光叶片与湿石'],
    tidal: ['water','海水与湿石'], reeds: ['organic','苇叶与暖穗'], halo: ['glass','光学镀膜'], cyber: ['metal','微晶地貌'],
    nebula: ['volume','星云尘气'], tunnel: ['metal','光谱舱壁'], galaxy: ['volume','星际尘盘'],
    spectrum: ['metal','金属频阵'], shockwave: ['light','脉冲光场'], prism: ['glass','棱镜晶面'], ripple: ['water','液态镜面'],
    aurora: ['volume','薄层光幕'], silk: ['cloth','细织绸面'], lightsea: ['water','潮面光带'],
    lunar: ['water','月光水面'], gallery: ['stone','抛光黑曜石'], sanctum: ['stone','磨砂石与天光'],
    eclipse: ['volume','尘雾与月缘'], orrery: ['metal','铂金与黄铜'],
    singularity: ['light','引力吸积光盘'], argent: ['metal','液态银箔'], magnetar: ['metal','磁性镀膜']
  };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, Number.isFinite(Number(v)) ? Number(v) : a));
  const unit = v => { const size = Math.hypot(...v) || 1; return v.map(n => n / size); };
  const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);
  // Image-space emitter, key color, bounced color, spread and shadow strength.
  // The scene uses these values in addition to its authored light and material.
  const worldLights = {
    fogged_car: [.17,.20,'#bac8d8','#d6a87b',.40,.64],
    city_lights: [.23,.22,'#94b2d3','#e8af72',.58,.54],
    rain_platform: [.30,.30,'#a8c5e4','#f5c18c',.45,.59],
    neon_alley: [.82,.34,'#f0a8d0','#90cddd',.38,.67],
    alpine_frost: [.28,.28,'#f0c49e','#8ab5d8',.54,.49],
    ink_wash: [.17,.14,'#eeddc2','#a58e76',.62,.28],
    basalt_ember: [.53,.70,'#a0a6ca','#e97535',.43,.67],
    bamboo_dawn: [.26,.25,'#f4d7a1','#759d8c',.45,.62],
    tidal: [.75,.36,'#e7ceb4','#7fadc5',.51,.60],
    reeds: [.23,.405,'#ffd3a2','#b69ab9',.49,.63],
    halo: [.34,.27,'#d8d0fa','#8bb4d4',.43,.41],
    cyber: [.20,.26,'#b5a3e8','#6d9cbb',.51,.65],
    nebula: [.65,.33,'#b3abd6','#6d9dcc',.57,.48],
    tunnel: [.67,.48,'#99d4ea','#bb9bd7',.35,.66],
    galaxy: [.57,.46,'#f1d4b3','#9eaddc',.41,.55],
    spectrum: [.21,.36,'#c1d8df','#beabc9',.42,.53],
    shockwave: [.53,.54,'#f6be9e','#978fc9',.38,.64],
    prism: [.19,.22,'#b1e1ee','#b7a1d5',.39,.60],
    ripple: [.71,.37,'#acd8e5','#759cb6',.48,.56],
    aurora: [.34,.19,'#96e1d4','#a698cb',.53,.48],
    silk: [.25,.27,'#e4b8ce','#8b9dc1',.54,.43],
    lightsea: [.26,.38,'#ffd4a2','#759cb6',.44,.56],
    lunar: [.68,.25,'#d7e4f0','#789eae',.48,.57],
    gallery: [.30,.19,'#e7d3b8','#829dad',.36,.72],
    sanctum: [.47,.13,'#fbe1b3','#9cabc4',.44,.61],
    eclipse: [.69,.34,'#f3c3ad','#958ab6',.37,.61],
    orrery: [.23,.19,'#cfdeed','#d5a77c',.42,.56],
    singularity: [.64,.47,'#ffd3ac','#a3798f',.40,.69],
    argent: [.78,.21,'#d5e3ee','#8d9cb6',.46,.61],
    magnetar: [.70,.29,'#9aceec','#9b90cb',.44,.63]
  };
  function lighting(id, normal, view = [0, 0, 1]) {
    const p = profiles[id];
    if (!p) throw Error('Unknown scene material');
    const n = unit(normal), v = unit(view), l = p.light, half = unit(l.map((value, i) => value + v[i]));
    const nv = clamp(dot(n, v)), nl = clamp(dot(n, l));
    const f0 = .04 * (1 - p.metal) + .68 * p.metal;
    const fresnel = f0 + (1 - f0) * Math.pow(1 - nv, 5);
    const exponent = 8 + Math.pow(1 - p.roughness, 2) * 150;
    const specular = Math.pow(clamp(dot(n, half)), exponent) * fresnel * (1 - p.roughness * .5);
    const bounced = clamp(n[0] * -l[0] + n[1] * -l[1] + n[2] * .26);
    const diffuse = .21 - p.rig.shadow * .12 + nl * (1 - p.metal * .48) * .68 + bounced * .13;
    return { diffuse, specular: specular * (.84 + p.rig.shadow * .52), fresnel, emission: p.emission };
  }
  function rgb(hex) {
    return /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1).match(/../g).map(v => parseInt(v, 16)) : [151, 185, 207];
  }
  function makeRig([x,y,key,bounce,spread,shadow]) {
    // A CSS gradient runs from the lit edge towards the cast shadow.
    const awayX=.5-x, awayY=.5-y;
    const angle=Math.round(Math.atan2(awayX,-awayY)*180/Math.PI+360)%360;
    return Object.freeze({x,y,key,bounce,spread,shadow,
      angle, shadowOffset:Object.freeze([Math.round(awayX*44),Math.round(12+awayY*34)]),
      keyRGB:Object.freeze(rgb(key)), bounceRGB:Object.freeze(rgb(bounce)),
      direction:Object.freeze(unit([(x-.5)*2.15,(y-.5)*2.15,.64]))});
  }
  const rigs = Object.freeze(Object.fromEntries(Object.entries(worldLights).map(([id, light]) => [id, makeRig(light)])));
  const profiles = Object.freeze(Object.fromEntries(Object.entries(assignments).map(([id, [family, label]]) =>
    [id, Object.freeze({id,family,label,...families[family],light:rigs[id].direction,rig:rigs[id]})])));
  const stageLights = Object.freeze(Object.fromEntries(Object.entries({
    // Stage construction materials keep their own source even when the ambient scene changes.
    prism:[.17,.29,'#a5d7eb','#c0a6e5',.53,.46],
    halo:[.33,.28,'#ccb8f1','#87cdd5',.46,.46],
    letterpress:[.19,.19,'#ebc69c','#9bb3bd',.49,.52],
    pv:[.71,.22,'#fad19a','#a49ec7',.40,.45],
    aurora:[.29,.24,'#b5e4dd','#a999e7',.44,.53],
    spotlight:[.51,.17,'#ead3ac','#a6aac4',.51,.57],
    duet:[.24,.37,'#a7d0df','#edbcab',.49,.46],
    wave:[.74,.32,'#a6cfdf','#9299c6',.53,.46],
    bound_book:[.14,.18,'#f3cc92','#ad8770',.58,.58],
    lyric_book:[.21,.18,'#edcf9e','#ae9078',.50,.45],
    lyric_paper:[.70,.17,'#e8d8b9','#9eafba',.58,.43],
    folio:[.22,.21,'#e7caa1','#a4b5c2',.55,.44],
    intimate:[.68,.29,'#dbbfa7','#848eae',.47,.50],
    type:[.28,.25,'#b9cadf','#bc9dc2',.51,.43],
    light:[.23,.31,'#b6d4e8','#c1ade0',.44,.48],
    vinyl:[.19,.17,'#f0d4a7','#96b3c5',.46,.56],
    reading:[.18,.23,'#e6ccad','#a8a4bf',.58,.40],
    collage:[.26,.29,'#c3d7e3','#b8a5ba',.54,.48]
  }).map(([id,light]) => [id,makeRig(light)])));
  function stageRig(id, group) {
    return stageLights[id] || (group === 'scenic' ? rigs[id] : stageLights[group]) || null;
  }
  function swatch(color, alpha) { return `rgba(${color.join(',')},${clamp(alpha)})`; }
  function tint(base, reflected, strength, gain, alpha, white = 0) {
    const color=base.map((value,index) => Math.round(clamp((value*(1-strength)+reflected[index]*strength)*gain + 240*white,0,255)));
    return swatch(color, alpha);
  }
  function gradient(ctx, id, hex, cx, cy, radius, alpha = 1, rotation = 0) {
    const p = profiles[id], x = p.light[0] * radius, y = p.light[1] * radius;
    const dx = x * Math.cos(rotation) + y * Math.sin(rotation), dy = y * Math.cos(rotation) - x * Math.sin(rotation);
    const g = ctx.createLinearGradient(cx + dx, cy + dy, cx - dx, cy - dy);
    const sheen = 1 - p.roughness, base = rgb(hex), {keyRGB,bounceRGB,shadow}=p.rig;
    g.addColorStop(0, tint(base,keyRGB,.25,.55,alpha));
    g.addColorStop(.20, tint(base,keyRGB,.30,.80,alpha));
    g.addColorStop(.32, tint(base,keyRGB,.40,.96,alpha,.035 + sheen*.22));
    g.addColorStop(.40 + p.roughness*.16, tint(base,keyRGB,.16,.64,alpha));
    g.addColorStop(.72, tint(base,bounceRGB,.28,.47-shadow*.24,alpha));
    g.addColorStop(1, tint(base,bounceRGB,.41,.59,alpha));
    return g;
  }
  // Reuse the geometry already being drawn. No extra per-pixel blur or canvas
  // readback is involved; the body and the narrow crest remain separate.
  function stroke(ctx, id, path, hex, cx, cy, radius, width, alpha) {
    ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(.5, width); ctx.strokeStyle = gradient(ctx, id, hex, cx, cy, radius, alpha);
    path ? ctx.stroke(path) : ctx.stroke();
    ctx.restore();
  }
  function pool(ctx,color,x,y,rx,ry,strength) {
    ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
    const light=ctx.createRadialGradient(0,0,0,0,0,1);
    light.addColorStop(0,swatch(color,strength));light.addColorStop(.38,swatch(color,strength*.46));
    light.addColorStop(1,swatch(color,0));ctx.fillStyle=light;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  const plates = new Map();
  function finish(ctx, id, width, height, intensity, environment = true) {
    if (id === 'ink_wash') return;
    if (!profiles[id] || intensity <= 0 || width <= 0 || height <= 0) return;
    const w = Math.min(480, Math.max(1, Math.round(width / 3)));
    const h = Math.min(270, Math.max(1, Math.round(height / 3)));
    const key = `${id}:${w}:${h}:${environment}`;
    let plate = plates.get(key);
    if (plate) { plates.delete(key); plates.set(key, plate); }
    else {
      const p=profiles[id], {x,y,keyRGB,bounceRGB,spread,shadow}=p.rig;
      const make=()=>Object.assign(document.createElement('canvas'),{width:w,height:h});
      const shade=make(), c=shade.getContext('2d');
      const angle=c.createLinearGradient(w*x,h*y,w*(1-x),h*Math.max(.74,1-y));
      angle.addColorStop(0,'rgba(3,5,10,0)');angle.addColorStop(.42,'rgba(3,5,10,0)');
      angle.addColorStop(1,`rgba(3,5,10,${shadow*p.finish*.29})`);
      c.fillStyle=angle;c.fillRect(0,0,w,h);
      const ground=c.createLinearGradient(0,h*.74,0,h);
      ground.addColorStop(0,'rgba(3,5,10,0)');ground.addColorStop(1,`rgba(3,5,10,${shadow*.16})`);
      c.fillStyle=ground;c.fillRect(0,h*.74,w,h*.26);
      plate={shade,air:environment?make():null};
      if(plate.air){
        const air=plate.air.getContext('2d');
        pool(air,keyRGB,w*x,h*y,w*spread,h*spread*1.46,.20+p.emission*.10);
        pool(air,bounceRGB,w*(.19+.6*(1-x)),h*(.68+y*.14),w*(spread+.15),h*.34,.12+shadow*.06);
      }
      plates.set(key, plate);
      while (plates.size > 3) {
        const oldest = plates.keys().next().value;
        release(plates.get(oldest));plates.delete(oldest);
      }
    }
    ctx.save();ctx.globalAlpha=clamp(intensity);ctx.shadowBlur=0;
    if(plate.air){ctx.globalCompositeOperation='destination-over';ctx.drawImage(plate.air,0,0,width,height);}
    ctx.globalCompositeOperation='source-over';ctx.drawImage(plate.shade,0,0,width,height);ctx.restore();
  }
  function release(plate) {
    plate.shade.width=plate.shade.height=1;
    if(plate.air)plate.air.width=plate.air.height=1;
  }
  return { profiles, profile: id => profiles[id] || null, rig: id => rigs[id] || null, stageRig,lighting,gradient,stroke,finish,
    inspect: () => ({ plates:plates.size,bytes:[...plates.values()].reduce((n,p)=>n+p.shade.width*p.shade.height*(p.air?8:4),0),limit:3 }),
    clear: () => { for (const plate of plates.values()) release(plate);plates.clear(); } };
});

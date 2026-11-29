(() => {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
  const hash = x => { const v = Math.sin(x * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const meshes = new Map(), finishes = new Map(), gpuMeshes = new Map();
  let gpu = null;
  const particles = Array.from({ length: 72 }, (_, id) => ({
    id, x: hash(id + 1), y: hash(id + 161), depth: hash(id + 321), phase: hash(id + 601) * Math.PI * 2, alpha: 0
  }));
  let last = null, time = 0, low = 0, mid = 0, high = 0;
  let particleLast = null, particleTime = 0;
  const envelopes = [0, 0, 0];
  function bladeMesh(quality) {
    quality = Math.round(clamp(quality, 0, 2));
    if (gpuMeshes.has(quality)) return gpuMeshes.get(quality);
    const segments = [10, 16, 24][quality], positions = [], normals = [], uvs = [], indices = [];
    const emitQuad = (points, faceNormals) => {
      const offset = positions.length / 3;
      points.forEach((point, i) => { positions.push(...point); normals.push(...faceNormals[i]); });
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      const a = points[1].map((v, k) => v - points[0][k]), b = points[2].map((v, k) => v - points[0][k]);
      const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const outward = cross.reduce((sum, value, k) => sum + value * faceNormals[0][k], 0) >= 0;
      if (outward) indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
      else indices.push(offset, offset + 2, offset + 1, offset, offset + 3, offset + 2);
    };
    for (let i = 0; i < segments; i++) {
      const y0 = i / segments, y1 = (i + 1) / segments;
      const bow = y => Math.sin(y * Math.PI) * .12;
      const normal = (y, sign) => { const d = Math.cos(y * Math.PI) * Math.PI * .12, l = Math.hypot(1, d); return [0, -d * sign / l, sign / l]; };
      const inset = .055;
      for (const side of [-1, 1]) {
        const z0 = bow(y0) + side * .04, z1 = bow(y1) + side * .04;
        emitQuad([[-.5 + inset, y0, z0], [.5 - inset, y0, z0], [.5 - inset, y1, z1], [-.5 + inset, y1, z1]],
          [normal(y0, side), normal(y0, side), normal(y1, side), normal(y1, side)]);
      }
      for (const side of [-1, 1]) {
        const x = side * .5, inner = side * (.5 - inset);
        const front0 = bow(y0) - .04, front1 = bow(y1) - .04;
        const back0 = bow(y0) + .04, back1 = bow(y1) + .04;
        // A real narrow bevel joins each surface to a solid side wall.
        emitQuad([[inner, y0, front0], [x, y0, front0 + .015], [x, y1, front1 + .015], [inner, y1, front1]],
          Array.from({ length: 4 }, () => [side * .707, 0, -.707]));
        emitQuad([[x, y0, front0 + .015], [x, y0, back0 - .015], [x, y1, back1 - .015], [x, y1, front1 + .015]],
          Array.from({ length: 4 }, () => [side, 0, 0]));
        emitQuad([[x, y0, back0 - .015], [inner, y0, back0], [inner, y1, back1], [x, y1, back1 - .015]],
          Array.from({ length: 4 }, () => [side * .707, 0, .707]));
      }
    }
    for (const y of [0, 1]) {
      const contour = [[-.445, -.04], [.445, -.04], [.5, -.025], [.5, .025],
        [.445, .04], [-.445, .04], [-.5, .025], [-.5, -.025]], start = positions.length / 3;
      positions.push(0, y, 0); normals.push(0, y ? 1 : -1, 0); uvs.push(.5, .5);
      contour.forEach(([x, z]) => { positions.push(x, y, z); normals.push(0, y ? 1 : -1, 0); uvs.push(x + .5, z / .08 + .5); });
      for (let i = 0; i < contour.length; i++) {
        const a = start + i + 1, b = start + (i + 1) % contour.length + 1;
        indices.push(start, y ? b : a, y ? a : b);
      }
    }
    const result = { positions: new Float32Array(positions), normals: new Float32Array(normals),
      uvs: new Float32Array(uvs), indices: new Uint16Array(indices), segments, quality };
    gpuMeshes.set(quality, result); return result;
  }
  const metalVertex = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 aPosition;
    layout(location=1) in vec3 aNormal;
    layout(location=2) in vec2 aUv;
    uniform int uCount;
    uniform vec2 uSize;
    uniform vec3 uBands;
    uniform float uTime,uOpening,uReduced;
    uniform vec4 uWaves[4];
    out vec3 vNormal,vPosition;
    out vec2 vUv;
    out float vIndex,vWave;
    void main() {
      float id=float(gl_InstanceID),u=id/max(1.,float(uCount-1));
      float span=min(uSize.x*.72,uSize.y*1.28),height=uSize.y*.53;
      vec2 center=vec2(uSize.x*.60,uSize.y*.44);
      float x=center.x+(u-.5)*span;
      float crest=sin(u*8.16814-uTime*1.1),wave=0.;
      for(int i=0;i<4;i++) {
        vec4 b=uWaves[i]; float d=length((vec2(x,center.y)-b.xy)/uSize);
        wave+=exp(-pow((d-b.z*.26)/.045,2.))*exp(-b.z*1.5)*(1.-exp(-b.z*12.))*b.w;
      }
      wave=min(.7,wave)*mix(1.,.14,uReduced);
      float angle=(.22+sin(u*5.02655)*.17+uBands.x*.28)*uOpening+crest*(.045+uBands.y*.22)+wave*.2;
      float c=cos(angle),s=sin(angle);
      float bw=span/float(uCount)*.69,bh=height*(.91+sin(u*3.14159)*.09);
      vec3 local=vec3(aPosition.x*bw,aPosition.y*bh,aPosition.z*bw);
      local.xz=mat2(c,-s,s,c)*local.xz;
      local.x+=s*.10*(aPosition.y-.5)*bh;
      vec3 n=normalize(vec3(aNormal.x,aNormal.y*bw/bh,aNormal.z)); n.xz=mat2(c,-s,s,c)*n.xz;
      vec2 screen=vec2(x+local.x,center.y-bh*.5+local.y);
      gl_Position=vec4(screen.x/uSize.x*2.-1.,1.-screen.y/uSize.y*2.,local.z/span*.4,1.);
      vNormal=n;vPosition=local;vUv=vec2(aUv.x,aPosition.y);vIndex=u;vWave=wave;
    }`;
  const metalFragment = `#version 300 es
    precision highp float;
    in vec3 vNormal,vPosition;
    in vec2 vUv;
    in float vIndex,vWave;
    uniform vec3 uBands;
    uniform float uTime,uReflection,uIntensity;
    out vec4 outColor;
    void main() {
      vec3 n=normalize(vNormal); if(n.z>0.) n=-n;
      vec3 l=normalize(vec3(-.55,-.3,-1.)),view=vec3(0.,0.,-1.);
      float diffuse=max(0.,dot(n,l));
      vec3 halfVector=normalize(l+view);
      // Long brushed reflections follow the vertical machining direction.
      float anisotropic=pow(max(0.,dot(n,halfVector)),24.)*(.35+.65*pow(max(0.,1.-abs(n.y)),3.));
      float machining=vUv.y*760.;
      float stripe=sin(machining)*.011*(1.-smoothstep(.7,2.4,fwidth(machining)));
      vec3 color=vec3(.040,.063,.084)*( .48+diffuse*.7)+vec3(.30,.39,.45)*anisotropic*uReflection;
      color+=vec3(.19,.25,.29)*pow(1.-abs(n.z),3.)*.18*uReflection;
      float fresnel=.58+.42*pow(1.-abs(dot(n,view)),5.);
      float softbox=pow(max(0.,dot(n,normalize(vec3(.48,-.1,-1.)+view))),12.);
      float panelReflection=.25+.75*exp(-pow((vUv.y-.38)/.36,2.));
      color+=vec3(.22,.28,.32)*softbox*fresnel*panelReflection*.62*uReflection;
      color*=.78+.22*smoothstep(.02,.22,vUv.y)*(1.-smoothstep(.80,1.,vUv.y));
      color*=.70+.30*smoothstep(0.,.09,min(vUv.x,1.-vUv.x));
      float localTreble=step(.75,sin(vIndex*34.+floor(uTime*.7)*1.4))
        *exp(-pow((vUv.y-.25-fract(vIndex*3.7)*.5)/.045,2.));
      color+=vec3(.30,.43,.48)*(localTreble*uBands.z*.38+vWave*.16);
      color*=1.+stripe;
      outColor=vec4(color*uIntensity,1.);
    }`;
  class TitaniumGpu {
    constructor() {
      this.canvas = document.createElement('canvas'); this.resources = new Map(); this.waves = new Float32Array(16);
      this.onLost = e => { e.preventDefault(); this.ready = false; this.resources.clear(); this.program = null; };
      this.onRestored = () => this.init();
      this.canvas.addEventListener('webglcontextlost', this.onLost); this.canvas.addEventListener('webglcontextrestored', this.onRestored); this.init();
    }
    init() {
      this.ready = false; const shaders = [];
      const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, depth: true, antialias: true, premultipliedAlpha: false });
      if (!gl || gl.isContextLost()) return;
      try {
        for (const [type, source] of [[gl.VERTEX_SHADER, metalVertex], [gl.FRAGMENT_SHADER, metalFragment]]) {
          const shader = gl.createShader(type); shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        }
        this.program = gl.createProgram(); shaders.forEach(s => gl.attachShader(this.program, s)); gl.linkProgram(this.program);
        if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.program));
        this.uniforms = Object.fromEntries(['uCount', 'uSize', 'uBands', 'uTime', 'uOpening', 'uReduced', 'uWaves[0]',
          'uReflection', 'uIntensity'].map(n => [n, gl.getUniformLocation(this.program, n)]));
        this.ready = true; this.error = null;
      } catch (e) { this.error = e.message; if (this.program) gl.deleteProgram(this.program); this.program = null; }
      finally { shaders.forEach(s => gl.deleteShader(s)); }
    }
    render(ctx, p) {
      const gl = this.gl; if (!this.ready || gl.isContextLost()) return false;
      const q = Math.round(clamp(p.quality, 0, 2)), dpr = Math.min(window.devicePixelRatio || 1, [1, 1.3, 1.6][q]);
      const width = Math.max(1, Math.round(p.width * dpr)), height = Math.max(1, Math.round(p.height * dpr));
      if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
      const mesh = bladeMesh(q);
      if (!this.resources.has(q)) {
        const vao = gl.createVertexArray(), buffers = []; gl.bindVertexArray(vao);
        [mesh.positions, mesh.normals, mesh.uvs, mesh.indices].forEach((data, i) => {
          const buffer = gl.createBuffer(); buffers.push(buffer); const target = i === 3 ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
          gl.bindBuffer(target, buffer); gl.bufferData(target, data, gl.STATIC_DRAW);
          if (i < 3) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 0, 0); }
        });
        this.resources.set(q, { vao, buffers, count: mesh.indices.length });
      }
      const r = this.resources.get(q); gl.viewport(0, 0, width, height); gl.useProgram(this.program); gl.bindVertexArray(r.vao);
      gl.uniform1i(this.uniforms.uCount, [19, 27, 35][q]); gl.uniform2f(this.uniforms.uSize, p.width, p.height); gl.uniform3fv(this.uniforms.uBands, envelopes);
      for (const [name, value] of Object.entries({ uTime: time, uOpening: clamp(p.opening, .3, 1.7),
        uReduced: p.reduced ? 1 : 0, uReflection: clamp(p.reflection, .3, 1.6), uIntensity: clamp(p.intensity, 0, 1) })) gl.uniform1f(this.uniforms[name], value);
      this.waves.fill(0); (p.bursts || []).filter(b => b.scene === 'titanium' && p.now - b.born < 2400 && p.now >= b.born).slice(-4)
        .forEach((b, i) => this.waves.set([b.x, b.y, (p.now - b.born) / 1000, 1], i * 4));
      gl.uniform4fv(this.uniforms['uWaves[0]'], this.waves); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElementsInstanced(gl.TRIANGLES, r.count, gl.UNSIGNED_SHORT, 0, [19, 27, 35][q]); gl.bindVertexArray(null);
      ctx.globalAlpha = 1; ctx.drawImage(this.canvas, 0, 0, p.width, p.height); return true;
    }
    destroy() {
      const gl = this.gl;
      if (gl && !gl.isContextLost()) {
        this.resources.forEach(r => { r.buffers.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(r.vao); });
        if (this.program) gl.deleteProgram(this.program);
      }
      this.resources.clear(); this.program = null; this.ready = false;
      this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    }
  }
  function advance(now, pace, reduced) {
    const dt = last === null ? 0 : clamp((now - last) / 1000, 0, .05);
    last = now; time += dt * clamp(pace, 0, 1.6) * (reduced ? .16 : 1);
    return dt;
  }
  function mesh(quality) {
    quality = Math.round(clamp(quality, 0, 2));
    if (meshes.has(quality)) return meshes.get(quality);
    const segments = [10, 16, 24][quality], face = new Path2D(), edge = new Path2D();
    const points = [];
    for (let i = 0; i <= segments; i++) {
      const y = i / segments, bow = Math.sin(y * Math.PI) * .32;
      points.push({ x: bow, y });
      if (!i) edge.moveTo(bow + .5, y); else edge.lineTo(bow + .5, y);
    }
    face.moveTo(points[0].x - .5, 0);
    for (const p of points) face.lineTo(p.x - .5, p.y);
    for (let i = segments; i >= 0; i--) face.lineTo(points[i].x + .5, points[i].y);
    face.closePath();
    const result = { face, edge, segments, points }; meshes.set(quality, result); return result;
  }
  function finish(bucket) {
    if (finishes.has(bucket)) return finishes.get(bucket);
    const canvas = document.createElement('canvas'); canvas.width = 80; canvas.height = 256;
    const c = canvas.getContext('2d'), gradient = c.createLinearGradient(0, 0, 80, 10);
    const peak = .25 + bucket / 15 * .5;
    gradient.addColorStop(0, '#0d151e'); gradient.addColorStop(Math.max(.01, peak - .18), '#263849');
    gradient.addColorStop(peak, '#a0b5c3'); gradient.addColorStop(Math.min(.99, peak + .10), '#475d6e'); gradient.addColorStop(1, '#0b121b');
    c.fillStyle = gradient; c.fillRect(0, 0, 80, 256);
    for (let y = 0; y < 256; y += 3) {
      c.fillStyle = `rgba(218,230,235,${.02 + hash(y + 61) * .04})`; c.fillRect(0, y, 80, .5);
    }
    finishes.set(bucket, canvas); return canvas;
  }
  function localWave(p, x, y) {
    let wave = 0;
    for (let i = Math.max(0, p.bursts.length - 4); i < p.bursts.length; i++) {
      const burst = p.bursts[i]; if (burst.scene !== 'titanium') continue;
      const age = (p.now - burst.born) / 1000;
      if (age < 0 || age > 2.4) continue;
      const distance = Math.hypot((x - burst.x) / p.width, (y - burst.y) / p.height);
      wave += Math.exp(-Math.pow((distance - age * .26) / .045, 2)) * Math.exp(-age * 1.5) * (1 - Math.exp(-age * 12));
    }
    return Math.min(.7, wave) * (p.reduced ? .14 : 1);
  }
  function render(ctx, p) {
    if (p.intensity <= 0) { last = p.now; return; }
    const dt = advance(p.now, p.pace, p.reduced);
    const values = [p.low, p.mid, p.high];
    for (let i = 0; i < 3; i++) {
      const target = clamp(values[i], 0, 1) * (p.reduced ? .16 : 1);
      envelopes[i] += (target - envelopes[i]) * (1 - Math.exp(-dt / (target > envelopes[i] ? [.12, .08, .035][i] : [.65, .4, .18][i])));
    }
    [low, mid, high] = envelopes;
    const w = p.width, h = p.height, q = Math.round(clamp(p.quality, 0, 2));
    const cx = w * .60, cy = h * .44, span = Math.min(w * .72, h * 1.28), height = h * .53;
    const count = [19, 27, 35][q], opening = clamp(p.opening, .3, 1.7);
    ctx.save(); ctx.globalAlpha = clamp(p.intensity, 0, 1); ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#060b12'; ctx.fillRect(0, 0, w, h);
    // GPU uses one shared curved, beveled, closed blade mesh per quality tier.
    // Both paths float freely without backing, rails, bolts or floor.
    if (!gpu && !p.forceCanvas) gpu = new TitaniumGpu();
    const gpuRendered = !p.forceCanvas && gpu?.render(ctx, p);
    const shared = gpuRendered ? null : mesh(q);
    for (let i = 0; !gpuRendered && i < count; i++) {
      const u = i / (count - 1), x = cx + (u - .5) * span;
      const crest = Math.sin(u * Math.PI * 2.6 - time * 1.1);
      const wave = localWave(p, x, cy);
      // Separate physical responses: grouped opening, traveling twist, edge light.
      const angle = (.22 + Math.sin(u * Math.PI * 1.6) * .17 + low * .28) * opening
        + crest * (.045 + mid * .22) + wave * .2;
      const bladeWidth = span / count * .69 * (.55 + Math.cos(angle) * .45);
      const shear = Math.sin(angle) * .10 + crest * mid * .018;
      const bladeHeight = height * (.91 + Math.sin(u * Math.PI) * .09);
      const y = cy - bladeHeight / 2;
      const bucket = Math.round(clamp((Math.sin(angle + u * .8) + 1) * 7.5, 0, 15));
      ctx.save(); ctx.translate(x + 2.2, y + 1.8); ctx.transform(bladeWidth, 0, shear * bladeHeight, bladeHeight, 0, 0);
      ctx.fillStyle = '#07101a'; ctx.fill(shared.face); ctx.restore();
      ctx.save(); ctx.translate(x, y); ctx.transform(bladeWidth, 0, shear * bladeHeight, bladeHeight, 0, 0);
      ctx.fillStyle = '#14202c'; ctx.fill(shared.face);
      ctx.save(); ctx.globalAlpha = clamp(p.intensity, 0, 1) * (.32 + clamp(p.reflection, .3, 1.6) * .4);
      ctx.clip(shared.face); ctx.drawImage(finish(bucket), -.5, 0, 1.34, 1); ctx.restore();
      ctx.globalAlpha = clamp(p.intensity, 0, 1) * clamp(p.reflection, .3, 1.6);
      // A brief small edge section catches treble; the entire device stays stable.
      ctx.strokeStyle = `rgba(205,227,237,${.12 + wave * .4})`; ctx.lineWidth = .012; ctx.stroke(shared.edge);
      if (high > .01 && i % 5 === Math.floor(time * .7) % 5) {
        ctx.fillStyle = `rgba(214,233,243,${high * .65})`; ctx.fillRect(.46, .16 + hash(i) * .6, .03, .065);
      }
      ctx.restore();
    }
    ctx.restore();
  }
  function renderParticles(ctx, p) {
    const dt = particleLast === null ? 0 : clamp((p.now - particleLast) / 1000, 0, .05);
    particleLast = p.now;
    if (p.intensity <= 0) return;
    particleTime += dt * clamp(p.speed, 0, 1.8) * (p.reduced ? .16 : 1);
    const count = Math.round([14, 24, 36][Math.round(clamp(p.quality, 0, 2))] * clamp(p.density, 0, 2));
    const blend = 1 - Math.exp(-dt * 7);
    ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0;
    for (const s of particles) {
      s.alpha += ((s.id < count ? 1 : 0) - s.alpha) * blend;
      if (s.alpha < .002) continue;
      const phase = particleTime * (.13 + s.depth * .10) + s.phase;
      const x = p.width * (.26 + s.x * .67 + Math.sin(phase) * .014);
      const y = p.height * (.17 + s.y * .52 + Math.cos(phase * .71) * .011);
      const size = (1.5 + s.depth * 2) * clamp(p.size, .5, 1.8);
      const light = .3 + Math.pow(.5 + .5 * Math.sin(phase * .8), 8) * .5;
      ctx.save(); ctx.translate(x, y); ctx.rotate(phase * .28);
      ctx.globalAlpha = s.alpha * p.intensity * (p.reduced ? .45 : .7);
      ctx.fillStyle = `rgb(${Math.round(95 + light * 100)},${Math.round(110 + light * 100)},${Math.round(120 + light * 100)})`;
      ctx.beginPath(); ctx.moveTo(-size, -.22 * size); ctx.lineTo(size * .8, -.32 * size); ctx.lineTo(size, size * .22); ctx.lineTo(-size * .7, size * .30); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  function suspend() { last = particleLast = null; }
  function reset() {
    suspend(); time = particleTime = low = mid = high = 0; envelopes.fill(0);
    for (const p of particles) p.alpha = 0;
  }
  function destroy() { suspend(); gpu?.destroy(); gpu = null; meshes.clear(); gpuMeshes.clear(); finishes.clear(); for (const p of particles) p.alpha = 0; }
  window.TitaniumScene = { render, renderParticles, suspend, reset, destroy,
    prepare: () => { if (!gpu) gpu = new TitaniumGpu(); return !!gpu.ready; }, pause: suspend, resume: suspend, bladeMesh, context: () => gpu?.gl,
    inspect: () => ({ time, particleTime, envelopes: [...envelopes], meshes: meshes.size + gpuMeshes.size, textures: finishes.size, particles: particles.length,
      gpu: !!gpu?.ready, gpuError: gpu?.error || null, gpuMeshes: gpu?.resources.size || 0, buffers: (gpu?.resources.size || 0) * 4,
      programs: gpu?.ready ? 1 : 0, surface: gpu ? [gpu.canvas.width, gpu.canvas.height] : null,
      visibleParticles: particles.filter(p => p.alpha >= .002).length, finiteParticles: particles.every(p => [p.x, p.y, p.depth, p.alpha].every(Number.isFinite)) }) };
  document.addEventListener('visibilitychange', suspend);
  window.addEventListener('beforeunload', destroy);
})()

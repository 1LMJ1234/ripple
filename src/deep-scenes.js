(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
  const hash = x => { const n = Math.sin(x * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
  const states = new Map(), meshes = new Map(), lights = new Map();
  let gpu = null, lastSize = { width: 1, height: 1, dpr: 1 };
  function stateFor(scene) {
    if (!states.has(scene)) states.set(scene, { scene, time: 0, last: null, envelopes: [0, 0, 0],
      particleLast: null, particleTime: 0, particleHigh: 0, particles: Array.from({ length: 96 }, (_, id) => ({ id,
        x: hash(id + 7), y: hash(id + 107), depth: hash(id + 207), phase: hash(id + 307) * TAU,
        vx: 0, vy: 0, alpha: 0 })) });
    return states.get(scene);
  }
  function ratio(p, key, fallback = 1, particle = false) {
    const source = particle ? p.tuneParticle : p.tuneScene;
    const value = typeof source === 'function' ? source(key) : source?.[key];
    return Number.isFinite(Number(value)) ? clamp(value, 0, 2) : fallback;
  }
  function advance(p) {
    const s = stateFor(p.scene), reduced = !!(p.comfortMotion || p.reduced);
    const dt = s.last === null ? 0 : clamp(Number.isFinite(p.dt) ? p.dt : p.now - s.last, 0, .05);
    s.last = p.now;
    s.time += dt * clamp(p.pace ?? ratio(p, 'pace'), 0, 1.8) * (reduced ? .2 : 1);
    [p.low, p.mid, p.high].forEach((v, i) => {
      const target = clamp(v, 0, 1) * (reduced ? .18 : 1);
      const tau = target > s.envelopes[i] ? [.15, .08, .03][i] : [.75, .42, .2][i];
      s.envelopes[i] += (target - s.envelopes[i]) * (1 - Math.exp(-dt / tau));
    });
    return s;
  }
  function ringRadius(a, layer) {
    return 1 + Math.sin(a * 3 + .8) * .075 + Math.sin(a * 7 - .5) * .025
      + Math.sin(a * 5 + layer * .6) * .018;
  }
  function caveMesh(quality) {
    const key = `abyss:${quality}`;
    if (meshes.has(key)) return meshes.get(key);
    const segments = [32, 48, 64][quality], rings = [4, 5, 7][quality];
    const positions = [], normals = [], uv = [], indices = [];
    for (let layer = 0; layer < rings; layer++) {
      const depth = layer / (rings - 1), radius = 1.08 - depth * .47;
      for (let i = 0; i <= segments; i++) {
        const a = i / segments * TAU, r = ringRadius(a, depth) * radius;
        positions.push(Math.cos(a) * r, Math.sin(a) * r * .72, depth);
        const nx = -Math.cos(a), ny = -Math.sin(a) / .72, nz = -.47;
        const length = Math.hypot(nx, ny, nz); normals.push(nx / length, ny / length, nz / length);
        uv.push(i / segments, depth);
        if (layer < rings - 1 && i < segments) {
          const a0 = layer * (segments + 1) + i, b = a0 + segments + 1;
          indices.push(a0, b, a0 + 1, a0 + 1, b, b + 1);
        }
      }
    }
    const result = { key, positions: new Float32Array(positions), normals: new Float32Array(normals),
      uv: new Float32Array(uv), indices: new Uint16Array(indices), segments, rings };
    meshes.set(key, result); return result;
  }
  function prismMesh() {
    const key = 'refraction:shared';
    if (meshes.has(key)) return meshes.get(key);
    // A faceted optical solid has an angled crown and substantial side depth,
    // rather than the parallel rectangular surfaces of the metal sound wall.
    const outline = [[-.42, .60], [.34, .60], [.46, -.24], [.13, -.74], [-.27, -.64]];
    const corners = [-.26, .26].flatMap(z => outline.map(([x, y]) => [x, y, z]));
    const faces = [[0, 1, 2, 3, 4], [9, 8, 7, 6, 5]];
    for (let i = 0; i < 5; i++) { const next = (i + 1) % 5; faces.push([next, i, i + 5, next + 5]); }
    const positions = [], normals = [], uv = [], indices = [];
    for (let f = 0; f < faces.length; f++) {
      const ids = faces[f];
      const points = ids.map(id => corners[id]);
      const a = points[1].map((v, k) => v - points[0][k]), b = points[2].map((v, k) => v - points[0][k]);
      const normal = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const length = Math.hypot(...normal); const offset = positions.length / 3;
      for (let i = 0; i < points.length; i++) {
        const point = points[i]; positions.push(...point); normals.push(...normal.map(v => v / length));
        uv.push(f < 2 ? (point[0] + .42) / .88 : i === 1 || i === 2 ? 1 : 0,
          f < 2 ? (point[1] + .74) / 1.34 : i > 1 ? 1 : 0);
      }
      for (let i = 1; i < points.length - 1; i++) indices.push(offset, offset + i, offset + i + 1);
    }
    const result = { key, positions: new Float32Array(positions), normals: new Float32Array(normals),
      uv: new Float32Array(uv), indices: new Uint16Array(indices), corners, faces };
    meshes.set(key, result); return result;
  }
  // All qualities select stable members of the same open, curved courtyard.
  // Poses are also compiled into the vertex shader: no extra instance buffers.
  const prismPoses = [
    [-1.20, .42, .88, .65, -.50, -.09], [-.78, -.18, 1.08, .70, .32, .07],
    [-.34, -.62, 1.28, .62, -.42, -.11], [.16, -.68, .90, .88, .55, .12],
    [.65, -.46, 1.46, .67, -.48, .06], [1.08, -.05, 1.15, .72, .38, -.12],
    [1.22, .53, .82, .73, -.62, .12], [.43, .57, .70, .91, .58, -.09],
    [-.44, .63, .78, .80, -.30, .10]
  ];
  const prismIds = [[0, 2, 4, 6, 8], [0, 1, 2, 4, 5, 6, 8], [0, 1, 2, 3, 4, 5, 6, 7, 8]];
  function refractionLayout(quality) {
    return prismIds[Math.round(clamp(quality, 0, 2))].map(id => ({ id, x: prismPoses[id][0], z: prismPoses[id][1],
      height: prismPoses[id][2], width: prismPoses[id][3], angle: prismPoses[id][4], lean: prismPoses[id][5] }));
  }
  function opticalProjection([x, y, z]) { return [x * .95 + z * .34, y * .93 - z * .24, z * .90 - x * .34 + y * .25]; }
  function opticalVertex([x, y, z], pose, angle, low = 0) {
    const c = Math.cos(angle), sn = Math.sin(angle), xx = x * pose.width - (y - .60) * pose.lean;
    return [xx * c + z * sn + pose.x + low * .022, (y - .60) * pose.height + .88, z * c - xx * sn + pose.z];
  }
  const poseConstants = prismPoses.map(p => `vec4(${p.slice(0, 4).map(v => v.toFixed(3)).join(',')})`).join(',');
  const turnConstants = prismPoses.map(p => `vec2(${p.slice(4).map(v => v.toFixed(3)).join(',')})`).join(',');
  const vertex = `#version 300 es
precision highp float;
precision highp int;
    layout(location=0) in vec3 aPosition;
    layout(location=1) in vec3 aNormal;
    layout(location=2) in vec2 aUv;
    uniform int uScene, uCount;
    uniform vec2 uSize;
    uniform vec3 uBands;
    uniform float uTime, uDepth, uFold;
    uniform vec4 uClicks[4];
    out vec3 vNormal, vWorld;
    out vec2 vUv;
    out float vId, vLocal;
    const vec4 poses[9]=vec4[9](${poseConstants});
    const vec2 turns[9]=vec2[9](${turnConstants});
    const int mediumIds[7]=int[7](0,1,2,4,5,6,8);
    vec3 projectOptical(vec3 p) { return vec3(p.x*.95+p.z*.34,p.y*.93-p.z*.24,p.z*.90-p.x*.34+p.y*.25); }
    void main() {
      vec3 p=aPosition, n=aNormal; float id=float(gl_InstanceID);
      float scale=min(uSize.x*.59,uSize.y*.84);
      vec2 center=vec2(uSize.x*.61,uSize.y*.46);
      float local=0.;
      if(uScene==0) {
        p.xy*=1.+uBands.x*.018;
        float persp=1./(1.+p.z*.42*uDepth);
        p.xy*=persp;
        vWorld=p; vId=0.;
      } else {
        scale=min(uSize.x*.29,uSize.y*.27);
        int member=uCount==5?gl_InstanceID*2:uCount==7?mediumIds[gl_InstanceID]:gl_InstanceID;
        vec4 pose=poses[member]; vec2 turn=turns[member];
        float group=float(member)/8.;
        vec2 origin=center+projectOptical(vec3(pose.x,.88-pose.z*.60,pose.y)).xy*scale;
        for(int i=0;i<4;i++) {
          float age=uClicks[i].z;
          local+=exp(-pow(length(origin-uClicks[i].xy)/scale/.55,2.))*uClicks[i].w*exp(-age*1.6);
        }
        float angle=turn.x*(.55+.45*uFold)+sin(uTime*.20+group*6.)*.035
          +sin(group*7.-uTime*.6)*uBands.y*.09+local*.16;
        float c=cos(angle),s=sin(angle);
        p.x=p.x*pose.w-(p.y-.60)*turn.y;
        p.y=(p.y-.60)*pose.z;
        n=vec3(n.x/pose.w,(n.y+turn.y*n.x/pose.w)/pose.z,n.z);
        p.xz=mat2(c,-s,s,c)*p.xz; n.xz=mat2(c,-s,s,c)*n.xz;
        p+=vec3(pose.x,.88,pose.y);
        p.xy+=vec2(uBands.x*.022,0.);
        vWorld=p; vId=group;
      }
      vec3 projected=uScene==0?p:projectOptical(p);
      vec2 screen=center+projected.xy*scale;
      gl_Position=vec4(screen.x/uSize.x*2.-1.,1.-screen.y/uSize.y*2.,(uScene==0? -p.z*.75 : projected.z*.23),1.);
      vNormal=n; vUv=aUv; vLocal=local;
    }`;
  const fragment = `#version 300 es
    precision highp float;
    precision highp int;
    in vec3 vNormal,vWorld;
    in vec2 vUv;
    in float vId,vLocal;
    uniform int uScene;
    uniform vec3 uBands;
    uniform float uTime,uLight,uCaustic,uIntensity;
    out vec4 outColor;
    void main() {
      vec3 n=normalize(vNormal),color;
      if(uScene==0) {
        float strata=sin(vUv.x*108.+vUv.y*28.+sin(vUv.x*37.)*.7);
        float crack=pow(max(0.,sin(vUv.x*81.+vUv.y*19.)),22.);
        float lit=max(0.,dot(n,normalize(vec3(.4,-.65,-.8))));
        float c=pow(max(0.,sin(vUv.x*25.+uTime*.12+uBands.y*.18)
          *sin(vUv.y*24.-uTime*.10)),8.);
        float remote=smoothstep(.15,1.,vUv.y);
        color=mix(vec3(.019,.032,.040),vec3(.037,.090,.106),remote)*(.55+lit*.55);
        color*=1.+strata*.06-crack*.12;
        color+=vec3(.035,.12,.13)*c*uCaustic*(.18+uBands.y*.32)*uLight;
        color+=vec3(.022,.065,.067)*remote*uLight*(.7+uBands.x*.28);
      } else {
        float face=max(0.,dot(n,normalize(vec3(-.55,-.7,-.65))));
        float edge=pow(1.-abs(dot(n,normalize(vec3(-.34,.24,-.90)))),2.);
        float band=sin(vUv.y*4.+vUv.x*2.+vId*1.3+uTime*.055);
        float depthTint=.82+.18*clamp(vUv.y,0.,1.);
        vec3 transmission=mix(vec3(.19,.27,.33),vec3(.48,.62,.67),face)*depthTint;
        float amberMember=1.-step(.03,abs(vId-.750));
        vec3 amber=vec3(.36,.12,-.14)*amberMember*(.50+max(0.,band)*.20);
        float spec=pow(max(0.,dot(n,normalize(vec3(-.18,-.32,-.92)))),24.);
        float seam=pow(max(0.,cos((vUv.y-vUv.x*.72+vId*.18)*17.)),36.)*.026;
        float fleck=pow(max(0.,sin(vUv.y*15.+vId*7.+uTime*.4)),18.)*uBands.z*.10;
        color=transmission+amber+vec3(.62,.70,.72)*spec*.26+vec3(.36,.46,.51)*edge*.13+vec3(seam);
        color+=vec3(.35,.48,.52)*(fleck+vLocal*.13);
        color*=uLight;
      }
      outColor=vec4(color*uIntensity,uScene==0?1.:.84+.12*(1.-abs(n.z)));
    }`;
  class DeepGpu {
    constructor() {
      this.canvas = document.createElement('canvas'); this.resources = new Map(); this.clicks = new Float32Array(16);
      this.destroyed = false;
      this.onLost = e => { e.preventDefault(); this.ready = false; this.resources.clear(); this.program = null; suspend(); };
      this.onRestored = () => { if (!this.destroyed) { this.init(); suspend(); } };
      this.canvas.addEventListener('webglcontextlost', this.onLost);
      this.canvas.addEventListener('webglcontextrestored', this.onRestored); this.init();
    }
    init() {
      if (this.destroyed) return;
      this.ready = false; const shaders = [];
      const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, depth: true, antialias: true, premultipliedAlpha: false });
      if (!gl || gl.isContextLost()) return;
      try {
        for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
          const shader = gl.createShader(type); shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        }
        this.program = gl.createProgram(); shaders.forEach(s => gl.attachShader(this.program, s)); gl.linkProgram(this.program);
        if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.program));
        this.uniforms = Object.fromEntries(['uScene', 'uCount', 'uSize', 'uBands', 'uTime', 'uDepth', 'uFold', 'uClicks[0]',
          'uLight', 'uCaustic', 'uIntensity'].map(n => [n, gl.getUniformLocation(this.program, n)]));
        this.error = null; this.ready = true;
      } catch (e) { this.error = e.message; if (this.program) gl.deleteProgram(this.program); this.program = null; }
      finally { shaders.forEach(s => gl.deleteShader(s)); }
    }
    geometry(mesh) {
      if (this.resources.has(mesh.key)) return this.resources.get(mesh.key);
      const gl = this.gl, buffers = [], vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      [mesh.positions, mesh.normals, mesh.uv, mesh.indices].forEach((data, i) => {
        const buffer = gl.createBuffer(); buffers.push(buffer);
        const target = i === 3 ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER; gl.bindBuffer(target, buffer); gl.bufferData(target, data, gl.STATIC_DRAW);
        if (i < 3) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 0, 0); }
      });
      gl.bindVertexArray(null); const result = { vao, buffers, count: mesh.indices.length }; this.resources.set(mesh.key, result); return result;
    }
    render(ctx, p, s) {
      const gl = this.gl; if (!this.ready || gl.isContextLost()) return false;
      const q = Math.round(clamp(p.quality, 0, 2)), dpr = Math.min(window.devicePixelRatio || 1, [1, 1.25, 1.6][q]);
      const pw = Math.max(1, Math.round(p.width * dpr)), ph = Math.max(1, Math.round(p.height * dpr));
      if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
      const mesh = p.scene === 'abyss' ? caveMesh(q) : prismMesh(), g = this.geometry(mesh);
      gl.viewport(0, 0, pw, ph); gl.useProgram(this.program); gl.bindVertexArray(g.vao);
      gl.uniform1i(this.uniforms.uScene, p.scene === 'abyss' ? 0 : 1);
      const count = p.scene === 'abyss' ? 1 : [5, 7, 9][q]; gl.uniform1i(this.uniforms.uCount, count);
      gl.uniform2f(this.uniforms.uSize, p.width, p.height); gl.uniform3fv(this.uniforms.uBands, s.envelopes);
      for (const [name, value] of Object.entries({ uTime: s.time, uDepth: ratio(p, 'depth'), uFold: ratio(p, 'fold'),
        uLight: ratio(p, 'light'), uCaustic: ratio(p, 'caustic'), uIntensity: clamp(p.intensity ?? 1, 0, 1) })) gl.uniform1f(this.uniforms[name], value);
      this.clicks.fill(0); (p.bursts || []).filter(b => b.scene === p.scene && p.now * 1000 - b.born < 2600).slice(-4).forEach((b, i) => {
        this.clicks.set([b.x, b.y, Math.max(0, p.now - b.born / 1000), p.comfortMotion || p.reduced ? .18 : 1], i * 4);
      });
      gl.uniform4fv(this.uniforms['uClicks[0]'], this.clicks);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0, count);
      gl.bindVertexArray(null); ctx.globalAlpha = 1; ctx.drawImage(this.canvas, 0, 0, p.width, p.height); return true;
    }
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      const gl = this.gl;
      if (gl && !gl.isContextLost()) {
        this.resources.forEach(r => { r.buffers.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(r.vao); });
        if (this.program) gl.deleteProgram(this.program);
      }
      this.resources.clear(); this.ready = false; this.program = null;
      this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
      gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.width = this.canvas.height = 1;
    }
  }
  function path(ctx, points) { ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); }
  function caveFallback(ctx, p, s) {
    const q = Math.round(clamp(p.quality, 0, 2)), mesh = caveMesh(q), cx = p.width * .61, cy = p.height * .46;
    const scale = Math.min(p.width * .59, p.height * .84), depth = ratio(p, 'depth');
    for (let layer = mesh.rings - 2; layer >= 0; layer--) for (let i = 0; i < mesh.segments; i++) {
      const ids = [layer * (mesh.segments + 1) + i, (layer + 1) * (mesh.segments + 1) + i,
        (layer + 1) * (mesh.segments + 1) + i + 1, layer * (mesh.segments + 1) + i + 1];
      const points = ids.map(id => { const j = id * 3, z = mesh.positions[j + 2], f = scale / (1 + z * .42 * depth);
        const pressure = 1 + s.envelopes[0] * .018;
        return [cx + mesh.positions[j] * f * pressure, cy + mesh.positions[j + 1] * f * pressure]; });
      const lit = .5 + Math.max(0, Math.sin(i / mesh.segments * TAU + .4)) * .4;
      const caustic = Math.pow(Math.max(0, Math.sin(i * .52 + s.time * .12 + s.envelopes[1] * .18)
        * Math.sin(layer * 1.7 - s.time * .1)), 8) * ratio(p, 'caustic') * (.18 + s.envelopes[1] * .32);
      const remote = layer / mesh.rings, light = ratio(p, 'light');
      ctx.fillStyle = `rgb(${Math.round(5 + lit * 4 + remote * 4)},${Math.round(10 + lit * 6 + remote * 10 + caustic * 12 * light)},${Math.round(14 + lit * 7 + remote * 11 + caustic * 14 * light)})`;
      path(ctx, points); ctx.closePath(); ctx.fill(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = .7; ctx.stroke();
    }
  }
  function prismFallback(ctx, p, s) {
    const mesh = prismMesh(), layout = refractionLayout(p.quality);
    const scale = Math.min(p.width * .29, p.height * .27), cx = p.width * .61, cy = p.height * .46;
    const faces = [];
    for (const pose of layout) {
      const u = pose.id / 8, origin = opticalProjection([pose.x, .88 - pose.height * .60, pose.z]);
      const ox = cx + origin[0] * scale, oy = cy + origin[1] * scale;
      let local = 0;
      for (const burst of (p.bursts || []).slice(-4)) {
        const age = p.now - burst.born / 1000;
        if (burst.scene !== p.scene || age < 0 || age > 2.6) continue;
        local += Math.exp(-Math.pow(Math.hypot(ox - burst.x, oy - burst.y) / scale / .55, 2))
          * Math.exp(-age * 1.6) * (p.comfortMotion || p.reduced ? .18 : 1);
      }
      const angle = pose.angle * (.55 + .45 * ratio(p, 'fold')) + Math.sin(s.time * .20 + u * 6) * .035
        + Math.sin(u * 7 - s.time * .6) * s.envelopes[1] * .09 + local * .16;
      const vertices = mesh.corners.map(v => opticalVertex(v, pose, angle, s.envelopes[0]));
      for (let f = 0; f < mesh.faces.length; f++) {
        const vs = mesh.faces[f].map(id => vertices[id]);
        const projected = vs.map(opticalProjection), a = vs[1].map((v, k) => v - vs[0][k]), b = vs[2].map((v, k) => v - vs[0][k]);
        const normal = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const length = Math.hypot(...normal);
        faces.push({ vs: projected, z: projected.reduce((a, v) => a + v[2], 0) / vs.length,
          normal: normal.map(v => v / length), u, f, id: pose.id, local });
      }
    }
    faces.sort((a, b) => b.z - a.z);
    for (const face of faces) {
      const light = ratio(p, 'light'), n = face.normal, lit = Math.max(0, (-n[0] * .55 - n[1] * .7 - n[2] * .65) / Math.hypot(.55, .7, .65));
      const edge = Math.pow(1 - Math.abs((-n[0] * .34 + n[1] * .24 - n[2] * .90) / Math.hypot(.34, .24, .90)), 2);
      const amber = face.id === 6 ? .50 + Math.max(0, Math.sin(face.u * 1.3 + s.time * .055 + 2)) * .20 : 0;
      const rgb = [(.19 + .29 * lit) * .9 + .36 * amber + .0468 * edge,
        (.27 + .35 * lit) * .9 + .12 * amber + .0598 * edge,
        (.33 + .34 * lit) * .9 - .14 * amber + .0663 * edge].map(v => Math.round(clamp(v * light, 0, 1) * 255));
      const screen = face.vs.map(v => [cx + v[0] * scale, cy + v[1] * scale]);
      const gradient = ctx.createLinearGradient(screen[0][0], screen[0][1], screen[2][0], screen[2][1]);
      gradient.addColorStop(0, `rgba(${rgb.join(',')},.84)`); gradient.addColorStop(1, `rgba(${rgb.map(v => Math.round(v * .88)).join(',')},.92)`);
      ctx.fillStyle = gradient; path(ctx, screen); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = `rgba(183,218,228,${clamp((.075 + edge * .08) * light, 0, .35)})`; ctx.lineWidth = .75; ctx.stroke();
      if (face.f === 0) {
        const a = screen[0], b = screen[2], c = screen[4];
        ctx.strokeStyle = `rgba(190,218,226,${clamp(light * .08, 0, .2)})`;
        path(ctx, [[a[0] * .65 + c[0] * .35, a[1] * .65 + c[1] * .35],
          [b[0] * .6 + c[0] * .4, b[1] * .6 + c[1] * .4]]); ctx.stroke();
      }
      if (face.f >= 4 && (face.id % 3 === Math.floor(s.time * .4) % 3 || face.local > .004)) {
        const a = face.vs[0], b = face.vs[1];
        ctx.strokeStyle = `rgba(188,212,219,${clamp((s.envelopes[2] * .24 + face.local * .16) * light, 0, .5)})`;
        ctx.lineWidth = 1;
        path(ctx, [[cx + (a[0] * .7 + b[0] * .3) * scale, cy + (a[1] * .7 + b[1] * .3) * scale],
          [cx + (a[0] * .3 + b[0] * .7) * scale, cy + (a[1] * .3 + b[1] * .7) * scale]]); ctx.stroke();
      }
    }
  }
  function lightAtlas(scene) {
    if (lights.has(scene)) return lights.get(scene);
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 128;
    const c = canvas.getContext('2d');
    if (scene === 'abyss') {
      const g = c.createRadialGradient(128, 64, 2, 128, 64, 125);
      g.addColorStop(0, 'rgba(74,154,158,.5)'); g.addColorStop(.34, 'rgba(33,93,110,.22)'); g.addColorStop(1, 'rgba(10,50,65,0)');
      c.fillStyle = g; c.fillRect(0, 0, 256, 128);
    } else {
      for (let i = 0; i < 12; i++) {
        c.fillStyle = i > 9 ? 'rgba(222,169,98,.15)' : 'rgba(156,207,222,.10)';
        c.strokeStyle = i > 9 ? 'rgba(231,178,109,.40)' : 'rgba(192,226,234,.39)'; c.lineWidth = 1.35;
        c.beginPath(); c.moveTo(22 + hash(i) * 160, 34 + hash(i + 4) * 48);
        c.lineTo(38 + hash(i) * 180, 25 + hash(i + 9) * 65); c.lineTo(26 + hash(i) * 184, 64 + hash(i + 17) * 30);
        c.closePath(); c.fill(); c.stroke();
      }
    }
    lights.set(scene, canvas); return canvas;
  }
  function render(ctx, p) {
    if (!['abyss', 'refraction'].includes(p.scene)) return false;
    const s = advance(p); if ((p.intensity ?? 1) <= 0) return true;
    const w = p.width, h = p.height, cx = w * .61, cy = h * .46;
    ctx.save(); ctx.shadowBlur = 0; ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = clamp(p.intensity ?? 1, 0, 1);
    ctx.fillStyle = p.scene === 'abyss' ? '#020d16' : '#080d14'; ctx.fillRect(0, 0, w, h);
    if (p.scene === 'abyss') {
      const source = lightAtlas('abyss'), light = ratio(p, 'light') * (.62 + s.envelopes[0] * .12);
      ctx.globalAlpha = clamp(ctx.globalAlpha * light, 0, 1);
      ctx.drawImage(source, cx - w * .36, cy - h * .35, w * .72, h * .70); ctx.globalAlpha = clamp(p.intensity ?? 1, 0, 1);
      // Two directional shafts have an identifiable source and never cover the whole frame.
      for (let i = 0; i < (p.quality === 0 ? 1 : 2); i++) {
        const beam = ctx.createLinearGradient(cx + w * .03, cy - h * .22, cx - w * .19, cy + h * .29);
        beam.addColorStop(0, 'rgba(86,155,161,.07)'); beam.addColorStop(1, 'rgba(36,100,120,0)');
        ctx.fillStyle = beam; path(ctx, [[cx + w * .09, cy - h * .23], [cx + w * .12, cy - h * .22],
          [cx - w * (.08 + i * .12), cy + h * .27], [cx - w * (.17 + i * .12), cy + h * .25]]); ctx.closePath(); ctx.fill();
      }
    } else {
      const scale = Math.min(w * .29, h * .27);
      const floor = [[-1.72, .88, -.95], [1.70, .88, -.95], [1.70, .88, .96], [-1.72, .88, .96]]
        .map(opticalProjection).map(v => [cx + v[0] * scale, cy + v[1] * scale]);
      ctx.fillStyle = '#0b141d'; path(ctx, [floor[0], floor[1], [floor[1][0], floor[1][1] + 7], [floor[0][0], floor[0][1] + 7]]); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#16232d'; path(ctx, floor); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(145,173,184,.14)'; ctx.lineWidth = .8; ctx.stroke();
      const floorY = Math.min(...floor.map(v => v[1])), floorBottom = Math.max(...floor.map(v => v[1]));
      ctx.save(); path(ctx, floor); ctx.closePath(); ctx.clip();
      ctx.globalAlpha = clamp(ctx.globalAlpha * ratio(p, 'caustic') * (.64 + s.envelopes[2] * .2), 0, 1);
      ctx.drawImage(lightAtlas('refraction'), cx - scale * 1.9 + Math.sin(s.time * .06) * 3,
        floorY - 8, scale * 3.8, floorBottom - floorY + 16);
      ctx.globalAlpha = clamp(p.intensity ?? 1, 0, 1);
      // A click changes the nearby floor caustic together with its own block;
      // it never displaces the complete cached reflection field.
      for (const burst of (p.bursts || []).slice(-4)) {
        const age = p.now - burst.born / 1000;
        if (burst.scene !== p.scene || age < 0 || age > 2.6) continue;
        const radius = Math.min(w * .13, h * .15), x = clamp(burst.x, cx - scale * 1.5, cx + scale * 1.5);
        const y = floorY + (floorBottom - floorY) * .2;
        ctx.save(); ctx.beginPath(); ctx.rect(x - radius, floorY, radius * 2, floorBottom - floorY); ctx.clip();
        ctx.globalAlpha *= Math.exp(-age * 1.6) * ratio(p, 'caustic') * .48 * (p.comfortMotion || p.reduced ? .18 : 1);
        ctx.drawImage(lightAtlas('refraction'), x - radius + Math.sin(age * .7) * 4, y, radius * 2, radius * .68); ctx.restore();
      }
      ctx.restore();
    }
    if (!gpu && !p.forceCanvas) gpu = new DeepGpu();
    const rendered = !p.forceCanvas && gpu?.render(ctx, p, s);
    if (!rendered) (p.scene === 'abyss' ? caveFallback : prismFallback)(ctx, p, s);
    ctx.restore(); return true;
  }
  function renderParticles(ctx, p) {
    if (!['abyss', 'refraction'].includes(p.scene)) return;
    const s = stateFor(p.scene), dt = s.particleLast === null ? 0 : clamp(p.now - s.particleLast, 0, .05); s.particleLast = p.now;
    const intensity = clamp(p.intensity ?? 1, 0, 1); if (intensity <= 0) return;
    const reduced = !!(p.comfortMotion || p.reduced), q = Math.round(clamp(p.quality, 0, 2));
    const speed = Number.isFinite(p.speed) ? clamp(p.speed, 0, 2) : ratio(p, 'speed', 1, true);
    const density = Number.isFinite(p.density) ? clamp(p.density, 0, 2) : ratio(p, 'density', 1, true);
    const size = Number.isFinite(p.size) ? clamp(p.size, 0, 2) : ratio(p, 'size', 1, true);
    const highTarget = clamp(p.high, 0, 1) * (reduced ? .18 : 1);
    s.particleHigh += (highTarget - s.particleHigh) * (1 - Math.exp(-dt / (highTarget > s.particleHigh ? .03 : .2)));
    s.particleTime += dt * speed * (reduced ? .2 : 1);
    const count = Math.round([20, 34, 48][q] * density), blend = 1 - Math.exp(-dt * 6);
    const snow = p.scene === 'abyss'; ctx.save(); ctx.shadowBlur = 0; ctx.globalCompositeOperation = 'source-over';
    for (const a of s.particles) {
      a.alpha += ((a.id < count ? 1 : 0) - a.alpha) * blend;
      // Existing identities continue their bounded physical integration when density fades.
      const clock = s.particleTime, drift = Math.sin(clock * .12 + a.phase) * .003;
      const targetX = drift, targetY = snow ? .007 + a.depth * .012 : -.002 + a.depth * .004;
      const damping = Math.exp(-dt * 2.1); a.vx = a.vx * damping + targetX * (1 - damping); a.vy = a.vy * damping + targetY * (1 - damping);
      for (const b of (p.bursts || []).slice(-4)) {
        const age = p.now - b.born / 1000; if (b.scene !== p.scene || age < 0 || age > 1.8) continue;
        const dx = a.x - b.x / p.width, dy = a.y - b.y / p.height, d = Math.hypot(dx, dy);
        if (d > .18 || d < .002) continue;
        const force = Math.exp(-age * 3) * (.18 - d) * dt * (reduced ? .1 : 1);
        a.vx += dx / d * force; a.vy += dy / d * force;
      }
      const motion = dt * speed * (reduced ? .2 : 1); a.x += a.vx * motion; a.y += a.vy * motion;
      if (a.x < -.03) a.x += 1.06; if (a.x > 1.03) a.x -= 1.06;
      if (a.y < -.03) a.y += 1.06; if (a.y > 1.03) a.y -= 1.06;
      if (a.alpha < .002 || size === 0) continue;
      const beam = Math.exp(-Math.pow((a.x - .55 - (a.y - .4) * -.36) / .18, 2));
      const angle = a.phase + clock * (.09 + a.depth * .06), facing = .12 + Math.pow(Math.max(0, Math.sin(angle)), 5) * .88;
      const treble = a.id % 5 === Math.floor(clock * .4) % 5 ? s.particleHigh : 0;
      const alpha = a.alpha * intensity * (snow ? (.035 + beam * (.39 + treble * .12)) : facing * (.4 + treble * .12));
      if (alpha < .003) continue;
      const r = (snow ? .7 + a.depth * 2.0 : 1.5 + a.depth * 2.8) * size;
      ctx.save(); ctx.translate(a.x * p.width, a.y * p.height); ctx.rotate(angle);
      ctx.globalAlpha = alpha; ctx.fillStyle = snow ? '#99bdbb' : '#b3c4c9';
      ctx.beginPath(); ctx.moveTo(-r, -r * .25); ctx.lineTo(-r * .3, -r * .65); ctx.lineTo(r * .84, -r * .2);
      ctx.lineTo(r * .4, r * .35); ctx.lineTo(-r * .7, r * .5); ctx.closePath(); ctx.fill();
      if (!snow) { ctx.strokeStyle = '#d2e0df'; ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(-r, -r * .25); ctx.lineTo(r * .84, -r * .2); ctx.stroke(); }
      ctx.restore();
    }
    ctx.restore();
  }
  function suspend() { states.forEach(s => { s.last = s.particleLast = null; }); }
  function reset(scene) { if (scene) states.delete(scene); else states.clear(); }
  function destroy() {
    gpu?.destroy(); gpu = null; states.clear(); meshes.clear();
    for (const canvas of lights.values()) canvas.width = canvas.height = 1;
    lights.clear();
  }
  function prepare(scene) {
    if (!['abyss', 'refraction'].includes(scene)) return { gpu: false };
    stateFor(scene); if (typeof document !== 'undefined' && !gpu) gpu = new DeepGpu(); return { gpu: !!gpu?.ready };
  }
  const api = { render, renderParticles, prepare, resize: (width, height, dpr = 1) => { lastSize = { width, height, dpr }; },
    suspend, pause: suspend, resume: suspend, reset, destroy, caveMesh, prismMesh, ringRadius, ratio,
    refractionLayout, opticalProjection, opticalVertex, context: () => gpu?.gl,
    inspect: () => ({ gpu: !!gpu?.ready, error: gpu?.error || null, surface: gpu ? [gpu.canvas.width, gpu.canvas.height] : null,
      gpuMeshes: gpu?.resources.size || 0, buffers: (gpu?.resources.size || 0) * 4, programs: gpu?.ready ? 1 : 0,
      meshes: meshes.size, textures: lights.size, lastSize,
      scenes: [...states.values()].map(s => ({ scene: s.scene, time: s.time, envelopes: [...s.envelopes],
        particleTime: s.particleTime, particles: s.particles.length, visibleParticles: s.particles.filter(a => a.alpha >= .002).length,
        finiteParticles: s.particles.every(a => [a.x, a.y, a.vx, a.vy].every(Number.isFinite)) })) }) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    window.DeepScenes = api;
    document.addEventListener('visibilitychange', suspend);
    window.addEventListener('beforeunload', destroy, { once: true });
  }
})();

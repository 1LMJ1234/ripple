(() => {
  'use strict';
  // A single lazily prepared WebGL context accelerates the shared water mesh
  // and reed instances. Canvas projection remains a complete independent path;
  // Native reeds use ReedMeadow; this mesh supports particle layers.
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(Number(v)) ? Number(v) : a));
  const fract = x => x - Math.floor(x);
  const hash = x => fract(Math.sin(x * 127.1 + 311.7) * 43758.5453123);
  const mix = (a, b, t) => a + (b - a) * t;
  const scenes = ['tidal', 'reeds'];
  const states = new Map();
  const meshes = new Map();
  const sprites = new Map();
  let gpu = null;
  const reedSeeds = Array.from({ length: 240 }, (_, id) => ({
    id, x: hash(id + 101), depth: hash(id + 211), h: hash(id + 461), phase: hash(id + 601) * TAU, alpha: 0
  }));
  const reedDrawOrder = [...reedSeeds].sort((a, b) => a.depth - b.depth);
  const WATER_VERTEX = `#version 300 es
    precision highp float;
    layout(location=0) in vec2 aGrid;
    uniform float uTime, uWave, uLow;
    uniform vec4 uRipples[4];
    out vec3 vNormal;
    out vec2 vGrid;
    out float vCrest;
    void main() {
      float x=aGrid.x, z=aGrid.y, depth=pow(z,1.7);
      float a=x*9.6+depth*14.1-uTime*.62;
      float b=x*23.1-depth*12.7+uTime*.88;
      float c=x*52.7+depth*31.6-uTime*1.12;
      float amplitude=(.45+uLow*.42)*uWave;
      float wave=(sin(a)*.54+sin(b)*.24+sin(c)*.12)*amplitude;
      float dx=(cos(a)*5.184+cos(b)*5.544+cos(c)*6.324)*amplitude;
      float dz=(cos(a)*7.614-cos(b)*3.048+cos(c)*3.792)*amplitude;
      float local=0.;
      for(int i=0;i<4;i++) {
        float age=uRipples[i].z;
        float distance=length(vec2(x,depth)-uRipples[i].xy);
        local+=exp(-pow((distance-age*.20)/.045,2.))*uRipples[i].w;
      }
      float y=depth+(wave+local*.9)*.0487*(.15+depth*.85);
      vNormal=normalize(vec3(-dx*.095,1.,-dz*.095));
      vGrid=vec2(x,depth); vCrest=wave;
      gl_Position=vec4(x*2.-1.,1.-y*2.,0.,1.);
    }`;
  const WATER_FRAGMENT = `#version 300 es
    precision highp float;
    in vec3 vNormal;
    in vec2 vGrid;
    in float vCrest;
    uniform float uTime, uReflection, uHigh;
    out vec4 outColor;
    void main() {
      vec3 n=normalize(vNormal);
      float depth=clamp(vGrid.y,0.,1.);
      vec3 base=mix(vec3(.19,.29,.36),vec3(.035,.12,.17),depth);
      float fresnel=pow(1.-max(0.,dot(n,normalize(vec3(0.,.46,1.)))),3.);
      float diffuse=.44+.35*max(0.,dot(n,normalize(vec3(-.3,.7,.2))));
      float phase=vGrid.x*180.+vGrid.y*216.-uTime*.5;
      float resolved=1.-smoothstep(.7,2.7,fwidth(phase));
      float fine=sin(phase)*.5+.5;
      float streak=smoothstep(.92,.995,fine)*smoothstep(.15,.6,vCrest);
      vec3 view=normalize(vec3(0.,.46,1.));
      vec3 halfLight=normalize(view+normalize(vec3(-.3,.7,.2)));
      float spot=pow(max(0.,dot(n,halfLight)),54.);
      vec3 color=base*diffuse+vec3(.35,.44,.48)*fresnel*.28*uReflection;
      color+=vec3(.54,.65,.68)*(spot*.065+streak*(.026+uHigh*.045)*resolved)*uReflection;
      // Broad sky reflection follows the moving normal; foreground retains
      // deeper body color instead of becoming one uniformly lit plane.
      color+=vec3(.22,.30,.36)*smoothstep(.15,.65,n.z+.24)*(1.-depth)*.12*uReflection;
      outColor=vec4(color,1.);
    }`;
  const REED_VERTEX = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 aLocal;
    layout(location=1) in vec4 aSeed;
    layout(location=2) in float aId;
    layout(location=3) in float aAlpha;
    uniform vec2 uResolution;
    uniform vec4 uViewport;
    uniform vec4 uRipples[4];
    uniform float uTime, uWind, uLow, uMid, uHigh, uHeight;
    out float vKind, vDepth, vAlpha, vLight, vRib, vStem;
    void main() {
      float x=aSeed.x, z=aSeed.y, size=uResolution.y*(.095+z*.22)*(.72+aSeed.z*.4)*uHeight;
      float base=uResolution.y*(.70+z*.34);
      float broad=sin(x*4.5-uTime*.35+z*2.)*(.045+uLow*.17);
      float local=sin(x*10.6-uTime*.9+aSeed.w)*(.017+uMid*.055);
      float impulse=0.;
      for(int i=0;i<4;i++) {
        float age=uRipples[i].z;
        float distance=length(vec2(x,(base-size*.5)/uResolution.y)-uRipples[i].xy);
        impulse+=exp(-pow((distance-age*.24)/.045,2.))*uRipples[i].w*.21;
      }
      float bend=(broad+local+impulse)*uWind;
      float variant=mod(aId,6.);
      float lean=(variant-2.5)*.024;
      float xx=aLocal.x*(.88+mod(aId,3.)*.12)+lean*pow(-aLocal.y,1.8);
      if((aLocal.z>.5 && aLocal.z<1.5)||aLocal.z>2.5) xx+=sin(aSeed.w+uTime*.8)*uMid*.013;
      vec2 screen=vec2(x*uResolution.x+size*(xx*(.72+z*.28)+bend*aLocal.y*aLocal.y),base+size*aLocal.y);
      vec2 uv=(screen-uViewport.xy)/uViewport.zw;
      gl_Position=vec4(uv.x*2.-1.,1.-uv.y*2.,0.,1.);
      vKind=aLocal.z; vDepth=z; vAlpha=aAlpha*(.56+z*.4);vRib=aLocal.x;vStem=aLocal.y;
      vLight=abs(sin(aSeed.w+aLocal.y*.8))*.12;
      if(mod(aId,13.)<.5 && aLocal.z>1.5) vLight+=uHigh*.18;
    }`;
  const REED_FRAGMENT = `#version 300 es
    precision highp float;
    in float vKind, vDepth, vAlpha, vLight, vRib, vStem;
    uniform float uWarmth;
    out vec4 outColor;
    void main() {
      if(vAlpha<.002) discard;
      vec3 color;
      if(vKind<.5) color=mix(vec3(.40,.40,.37),vec3(.52,.46,.36),vDepth);
      else if(vKind<1.5) color=mix(vec3(.26,.31,.35),vec3(.30,.38,.34),vDepth);
      else if(vKind<2.5) color=mix(vec3(.57,.54,.53),vec3(.77,.61,.39),clamp((uWarmth-.35)/1.25,0.,1.));
      else color=mix(vec3(.40,.43,.36),vec3(.58,.52,.35),vDepth);
      color+=vec3(.14,.11,.07)*vLight;
      float rib=vRib*34.;
      float face=.5+.5*rib/(1.+abs(rib));
      color*=.82+face*.24;
      float rim=pow(abs(face-.5)*2.,3.);
      color+=vec3(.19,.14,.075)*rim*step(1.5,vKind)*(1.-step(2.5,vKind))*(.55+vDepth*.45);
      float fiber=vStem*360.+vRib*32.;
      float resolved=1.-smoothstep(.8,2.,fwidth(fiber));
      color*=1.+sin(fiber)*.065*resolved*step(1.5,vKind)*(1.-step(2.5,vKind));
      float alpha=clamp(vAlpha,0.,1.);
      outColor=vec4(color*alpha,alpha);
    }`;
  function waterGeometry(q) {
    const columns = [32, 48, 64][q], rows = [15, 22, 30][q];
    const positions = new Float32Array((rows + 1) * (columns + 1) * 2);
    const indices = new Uint16Array(rows * columns * 6);
    for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
      const i = (row * (columns + 1) + col) * 2; positions[i] = col / columns; positions[i + 1] = row / rows;
    }
    let k = 0;
    for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
      const a = row * (columns + 1) + col, b = a + 1, c = a + columns + 1, d = c + 1;
      indices[k++] = a; indices[k++] = c; indices[k++] = b; indices[k++] = b; indices[k++] = c; indices[k++] = d;
    }
    return { positions, indices };
  }
  function reedGeometry(q) {
    const positions = [], triangles = [];
    const point = (x, y, kind) => { const id = positions.length / 3; positions.push(x, y, kind); return id; };
    const strip = (samples, width, kind) => {
      let previous;
      samples.forEach(([x, y], i) => {
        const half = typeof width === 'function' ? width(i / (samples.length - 1)) : width;
        const before = samples[Math.max(0, i - 1)], after = samples[Math.min(samples.length - 1, i + 1)];
        const dx = after[0] - before[0], dy = after[1] - before[1], length = Math.max(1e-7, Math.hypot(dx, dy));
        const nx = -dy / length, ny = dx / length;
        const pair = [point(x - nx * half, y - ny * half, kind), point(x + nx * half, y + ny * half, kind)];
        pair.zero = half < 1e-7;
        if (previous) {
          if (previous.zero) triangles.push(previous[0], pair[0], pair[1]);
          else if (pair.zero) triangles.push(previous[0], pair[0], previous[1]);
          else triangles.push(previous[0], pair[0], previous[1], previous[1], pair[0], pair[1]);
        }
        previous = pair;
      });
    };
    const steps = [7, 11, 16][q];
    strip(Array.from({ length: steps + 1 }, (_, i) => [Math.sin(i / steps * Math.PI) * .006, -.90 * i / steps]), t => .0036 * (1 - t * .65), 0);
    for (let leaf = 0; leaf < 4; leaf++) {
      const y = -.21 - leaf * .16, dir = leaf % 2 ? -1 : 1, samples = [];
      const leafSteps = [5, 7, 10][q];
      for (let i = 0; i <= leafSteps; i++) {
        const t = i / leafSteps;
        samples.push([dir * .21 * t, y - Math.sin(t * Math.PI) * .072 + t * .055]);
      }
      strip(samples, t => Math.sin(t * Math.PI) * .012, 1);
      // A separate narrow center rib sits on the lamina and bends with it.
      if(q>0) strip(samples, t => Math.sin(t*Math.PI)*.0014, 3);
    }
    const headSteps = [7, 10, 14][q];
    strip(Array.from({ length: headSteps + 1 }, (_, i) => [.005 * Math.sin(i * 1.7), -.88 - i / headSteps * .27]), t => Math.max(.002, Math.sin(t * Math.PI) * .040), 2);
    if (q > 0) for (let i = 0; i < 7; i++) {
      const y = -.92 - i * .03, dir = i % 2 ? -1 : 1;
      const a = point(0, y, 2), b = point(dir * .048, y - .012, 2), c = point(dir * .03, y - .006, 2);
      triangles.push(a, b, c);
    }
    return { positions: new Float32Array(positions), indices: new Uint16Array(triangles) };
  }
  function shaderProgram(gl, vertex, fragment) {
    const shaders = [], program = gl.createProgram();
    try {
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type); shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'landscape shader compile failed');
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'landscape shader link failed');
      return program;
    } catch (error) { gl.deleteProgram(program); throw error; }
    finally { for (const shader of shaders) gl.deleteShader(shader); }
  }
  class LandscapeGpu {
    constructor() {
      this.canvas = document.createElement('canvas'); this.ready = false; this.destroyed = false;
      this.programs = new Map(); this.geometry = new Map(); this.ripples = new Float32Array(16); this.alphas = new Float32Array(240);
      this.onLost = e => { e.preventDefault(); this.ready = false; suspend(); };
      this.onRestored = () => {
        if (this.destroyed) return;
        this.programs.clear(); this.geometry.clear(); this.init(); suspend();
      };
      this.canvas.addEventListener('webglcontextlost', this.onLost); this.canvas.addEventListener('webglcontextrestored', this.onRestored);
      this.init();
    }
    init() {
      if (this.destroyed) return;
      this.gl = this.canvas.getContext('webgl2', { alpha: true, antialias: true, depth: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
      if (!this.gl || this.gl.isContextLost()) return;
      try {
        const gl = this.gl;
        for (const [id, vs, fs] of [['water', WATER_VERTEX, WATER_FRAGMENT], ['reed', REED_VERTEX, REED_FRAGMENT]]) {
          const program = shaderProgram(gl, vs, fs), uniform = {};
          for (const name of ['uTime','uWave','uLow','uMid','uHigh','uReflection','uWind','uHeight','uWarmth','uResolution','uViewport','uRipples[0]']) uniform[name] = gl.getUniformLocation(program, name);
          this.programs.set(id, { program, uniform });
        }
        this.ready = true; this.error = null;
      } catch (error) {
        this.error = error.message; this.releaseResources();
        console.warn('Landscape WebGL unavailable; Canvas fallback remains active:', error.message);
      }
    }
    mesh(kind, quality) {
      const key = `${kind}:${quality}`; if (this.geometry.has(key)) return this.geometry.get(key);
      const gl = this.gl, source = kind === 'water' ? waterGeometry(quality) : reedGeometry(quality);
      const entry = { vao: gl.createVertexArray(), buffers: [], count: source.indices.length };
      gl.bindVertexArray(entry.vao);
      const bind = (location, data, length, divisor = 0, stride = 0, offset = 0, buffer) => {
        if (!buffer) { buffer = gl.createBuffer(); entry.buffers.push(buffer); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, divisor ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); }
        else gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location, length, gl.FLOAT, false, stride, offset); gl.vertexAttribDivisor(location, divisor); return buffer;
      };
      bind(0, source.positions, kind === 'water' ? 2 : 3);
      const index = gl.createBuffer(); entry.buffers.push(index); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, source.indices, gl.STATIC_DRAW);
      if (kind === 'reed') {
        const instances = new Float32Array(240 * 5);
        reedDrawOrder.forEach((seed, i) => instances.set([seed.x, seed.depth, seed.h, seed.phase, seed.id], i * 5));
        const seedBuffer = bind(1, instances, 4, 1, 20, 0); bind(2, null, 1, 1, 20, 16, seedBuffer);
        entry.instanceBuffer = seedBuffer; entry.instanceData = instances;
        entry.activeIds = new Int16Array(240); entry.activeIds.fill(-1); entry.activeCount = -1;
        entry.alphaBuffer = bind(3, this.alphas, 1, 1);
      }
      gl.bindVertexArray(null); this.geometry.set(key, entry); return entry;
    }
    render(c, kind, s, p) {
      if (this.destroyed || !this.ready || this.gl.isContextLost()) return false;
      const gl = this.gl, q = Math.round(clamp(p.quality, 0, 2)), entry = this.mesh(kind, q), program = this.programs.get(kind);
      const top = p.height * (kind === 'water' ? .425 : .10), viewport = [0, top, p.width, p.height - top];
      const ratio = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, [.75, 1, 1.25][q]);
      const width = Math.max(1, Math.min(1920, Math.round(viewport[2] * ratio))), height = Math.max(1, Math.min(1200, Math.round(viewport[3] * ratio)));
      if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
      gl.viewport(0, 0, width, height); gl.useProgram(program.program); gl.bindVertexArray(entry.vao);
      const uniforms = { uTime: s.time, uWave: clamp(p.wave ?? 1, .3, 1.8), uLow: s.env[0], uMid: s.env[1], uHigh: s.env[2],
        uReflection: clamp(p.reflection ?? 1, .3, 1.8), uWind: clamp(p.wind ?? 1, .25, 1.7),
        uHeight: clamp(p.reedHeight ?? 1, .55, 1.5), uWarmth: clamp(p.warmth ?? 1, .35, 1.6) };
      for (const [key, value] of Object.entries(uniforms)) if (program.uniform[key] !== null) gl.uniform1f(program.uniform[key], value);
      if (program.uniform.uResolution !== null) gl.uniform2f(program.uniform.uResolution, p.width, p.height);
      if (program.uniform.uViewport !== null) gl.uniform4fv(program.uniform.uViewport, viewport);
      this.ripples.fill(0); let index = 0;
      for (const burst of (p.bursts || []).slice(-5)) {
        if (burst.scene !== p.scene || index >= 4) continue;
        const age = p.now - burst.born / 1000; if (age < 0 || age > 3) continue;
        this.ripples.set([burst.x / p.width, kind === 'water' ? (burst.y - top) / viewport[3] : burst.y / p.height,
          age, Math.exp(-age * 1.4) * (1 - Math.exp(-age * 9)) * (p.reduced ? .14 : 1)], index++ * 4);
      }
      gl.uniform4fv(program.uniform['uRipples[0]'], this.ripples);
      gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (kind === 'water') {
        gl.disable(gl.BLEND);
        const timer = typeof window !== 'undefined' && window.SceneGpuTiming;
        const query = timer ? timer.begin(gl, '潮汐水面网格') : null;
        try { gl.drawElements(gl.TRIANGLES, entry.count, gl.UNSIGNED_SHORT, 0); }
        finally { if (query) timer.end(query); }
      }
      else {
        // Compact only visible stable identities, retaining depth order. The
        // seed buffer changes at fade thresholds, not on every plant motion.
        let count = 0, changed = false;
        for (const seed of reedDrawOrder) {
          if (seed.alpha < .003) continue;
          if (entry.activeIds[count] !== seed.id) changed = true;
          entry.activeIds[count] = seed.id;
          const offset = count * 5;
          entry.instanceData[offset] = seed.x; entry.instanceData[offset + 1] = seed.depth;
          entry.instanceData[offset + 2] = seed.h; entry.instanceData[offset + 3] = seed.phase;
          entry.instanceData[offset + 4] = seed.id;
          this.alphas[count++] = seed.alpha;
        }
        if (changed || count !== entry.activeCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, entry.instanceBuffer);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, entry.instanceData, 0, count * 5);
          entry.activeCount = count;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, entry.alphaBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.alphas, 0, count);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        if (count) gl.drawElementsInstanced(gl.TRIANGLES, entry.count, gl.UNSIGNED_SHORT, 0, count);
        this.lastReedInstances = count;
      }
      gl.bindVertexArray(null); c.drawImage(this.canvas, ...viewport); s.lastBackend = 'webgl2'; return true;
    }
    releaseResources() {
      const gl = this.gl;
      if (gl && !gl.isContextLost()) {
        for (const entry of this.geometry.values()) { for (const buffer of entry.buffers) gl.deleteBuffer(buffer); gl.deleteVertexArray(entry.vao); }
        for (const entry of this.programs.values()) gl.deleteProgram(entry.program);
      }
      this.geometry.clear(); this.programs.clear(); this.ready = false;
    }
    destroy() {
      if (this.destroyed) return; this.destroyed = true; this.releaseResources();
      this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
      this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.width = this.canvas.height = 1;
    }
    inspect() {
      return { ready: this.ready, error: this.error || null, programs: this.programs.size, meshes: this.geometry.size,
        buffers: [...this.geometry.values()].reduce((count, entry) => count + entry.buffers.length, 0),
        size: [this.canvas.width, this.canvas.height], instancedReeds: this.lastReedInstances || 0,
        reedCapacity: 240, listeners: this.destroyed ? 0 : 2 };
    }
  }
  function accelerated(c, kind, s, p) {
    if (p.forceCanvas) return false;
    if (!gpu) gpu = new LandscapeGpu();
    return gpu.render(c, kind, s, p);
  }
  function state(scene) {
    if (!states.has(scene)) states.set(scene, {
      scene, last: null, time: 0, drift: 0, env: [0, 0, 0], background: null,
      backgroundKey: '', backgroundBuilds: 0, cityLayers: [], cityKey: '', frames: 0, width: 0, height: 0,
      particleLast: null, particleTime: 0, particleEnv: [0, 0, 0], particles: Array.from({ length: 96 }, (_, id) => ({
        id, x: hash(id + 411), y: hash(id + 719), z: hash(id + 829),
        vx: 0, vy: 0, phase: hash(id + 1031) * TAU, alpha: 0
      }))
    });
    return states.get(scene);
  }
  function advance(s, p) {
    const dt = s.last === null ? 0 : clamp(p.now - s.last, 0, .05);
    s.last = p.now; s.frames++;
    const comfort = p.reduced ? .18 : 1;
    s.time += dt * clamp(p.pace ?? 1, 0, 1.8) * comfort;
    // Integrate the position clock; a changed speed never rephases a scene.
    s.drift += dt * clamp(p.pace ?? 1, 0, 1.8) * (.012 + s.env[0] * .002) * comfort;
    const input = [p.low, p.mid, p.high];
    const attack = [.16, .085, .032], release = [.8, .42, .19];
    for (let i = 0; i < 3; i++) {
      const target = clamp(input[i] ?? 0, 0, 1) * comfort;
      s.env[i] += (target - s.env[i]) * (1 - Math.exp(-dt / (target > s.env[i] ? attack[i] : release[i])));
    }
    return dt;
  }
  function waveAt(x, z, time, low, wave = 1) {
    // Analytic scales blend without hard seams; amplitude is bounded.
    return (Math.sin(x * 9.6 + z * 14.1 - time * .62) * .54
      + Math.sin(x * 23.1 - z * 12.7 + time * .88) * .24
      + Math.sin(x * 52.7 + z * 31.6 - time * 1.12) * .12) * (.45 + clamp(low, 0, 1) * .42) * clamp(wave, .3, 1.8);
  }
  function localWave(p, x, y, speed = .22, lifetime = 3) {
    let total = 0;
    const bursts = p.bursts || [];
    for (let i = Math.max(0, bursts.length - 5); i < bursts.length; i++) {
      const b = bursts[i]; if (b.scene !== p.scene) continue;
      const age = (p.now * 1000 - b.born) / 1000;
      if (age <= 0 || age > lifetime) continue;
      const d = Math.hypot((x - b.x) / p.width, (y - b.y) / p.height);
      total += Math.exp(-(((d - age * speed) / .045) ** 2)) * Math.exp(-age * 1.4) * (1 - Math.exp(-age * 9));
    }
    return Math.min(.7, total) * (p.reduced ? .14 : 1);
  }
  function background(s, p, draw) {
    const q = Math.round(clamp(p.quality, 0, 2));
    // Background textures have one entry per scene and a bounded resolution.
    const scale = [.62, .78, 1][q];
    const width = Math.max(2, Math.round(Math.min(1600, p.width) * scale));
    const height = Math.max(2, Math.round(Math.min(1000, p.height) * scale));
    const tone = p.scene === 'reeds' ? Math.round(clamp(p.warmth ?? 1, .35, 1.6) * 20) : 0;
    const key = `${width}:${height}:${q}:${tone}`;
    if (s.backgroundKey !== key) {
      if (!s.background) s.background = document.createElement('canvas');
      s.background.width = width; s.background.height = height;
      draw(s.background.getContext('2d'), width, height, q, tone / 20);
      s.backgroundKey = key; s.backgroundBuilds++;
    }
    s.width = p.width; s.height = p.height;
    return s.background;
  }
  function sky(c, w, h, colors, horizon) {
    const g = c.createLinearGradient(0, 0, 0, h * horizon);
    g.addColorStop(0, colors[0]); g.addColorStop(.7, colors[1]); g.addColorStop(1, colors[2]);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }
  function tidalBackground(c, w, h) {
    sky(c, w, h, ['#101c2a', '#3a4c5b', '#657780'], .43);
    c.fillStyle = 'rgba(97,124,136,.12)';
    c.beginPath(); c.moveTo(0, h * .416); c.bezierCurveTo(w * .11, h * .39, w * .25, h * .412, w * .41, h * .419); c.lineTo(w, h * .425); c.lineTo(w, h * .46); c.lineTo(0, h * .46); c.closePath(); c.fill();
    // Fine low cloud grains are drawn once at an explicitly bounded resolution.
    for (let i = 0; i < 80; i++) {
      c.fillStyle = `rgba(154,175,180,${.005 + hash(i + 94) * .008})`;
      c.fillRect(w * hash(i + 42), h * (.23 + hash(i + 60) * .18), w * (.03 + hash(i + 74) * .06), 1);
    }
  }
  function seaMesh(q) {
    if (meshes.has(q)) return meshes.get(q);
    const rows = [15, 22, 30][q], columns = [32, 48, 64][q];
    const mesh = { rows, columns, points: new Float32Array((rows + 1) * (columns + 1) * 2) };
    for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
      const i = (row * (columns + 1) + col) * 2;
      mesh.points[i] = col / columns; mesh.points[i + 1] = (row / rows) ** 1.7;
    }
    meshes.set(q, mesh); return mesh;
  }
  function polygon(c, points, fill) {
    c.fillStyle = fill; c.beginPath(); c.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
    c.closePath(); c.fill();
  }
  function tidal(c, s, p) {
    const w = p.width, h = p.height, q = Math.round(clamp(p.quality, 0, 2)), horizon = h * .425;
    c.drawImage(background(s, p, tidalBackground), 0, 0, w, h);
    const sea = c.createLinearGradient(0, horizon, 0, h);
    sea.addColorStop(0, '#344c5c'); sea.addColorStop(.36, '#203b4b'); sea.addColorStop(1, '#0b202c');
    const renderedGpu = accelerated(c, 'water', s, p);
    if (!renderedGpu) { c.fillStyle = sea; c.fillRect(0, horizon, w, h - horizon); s.lastBackend = 'canvas-projection'; }
    const mesh = seaMesh(q), wave = clamp(p.wave ?? 1, .3, 1.8), reflection = clamp(p.reflection ?? 1, .3, 1.8);
    for (let row = 0; !renderedGpu && row <= mesh.rows; row++) {
      const z = (row / mesh.rows) ** 1.7, y = mix(horizon, h * 1.04, z);
      const depth = .15 + z * .85;
      c.lineWidth = .5 + z * 1.2;
      c.strokeStyle = `rgba(152,181,194,${(.025 + z * .05) * reflection})`;
      c.beginPath();
      for (let col = 0; col <= mesh.columns; col++) {
        const x = mesh.points[(row * (mesh.columns + 1) + col) * 2], xx = x * w;
        const local = localWave(p, xx, y, .20, 3);
        const yy = y + (waveAt(x, z, s.time, s.env[0], wave) + local * .9) * h * .028 * depth;
        if (!col) c.moveTo(xx, yy); else c.lineTo(xx, yy);
      }
      c.stroke();
      // Broken view-dependent reflections, not a mirrored full-screen image.
      if (row % 2 === 0) for (let k = 0; k < (q === 0 ? 5 : 8); k++) {
        const x = hash(row * 19 + k + 139) * w;
        const shine = Math.max(0, Math.sin(x / w * 12 + s.time * .2 + row * .7));
        if (shine < .65) continue;
        c.strokeStyle = `rgba(176,204,212,${(.035 + shine * .07 + s.env[2] * .07 * hash(k + row)) * reflection})`;
        c.beginPath(); const yy = y + waveAt(x / w, z, s.time, s.env[0], wave) * h * .028 * depth;
        c.moveTo(x, yy); c.lineTo(x + (3 + z * 22) * shine, yy - .5); c.stroke();
      }
    }
    const mist = clamp(p.mist ?? 1, 0, 1.7);
    if (mist > .01) for (let i = 0; i < [2, 3, 4][q]; i++) {
      const x = fract(hash(i + 2210) + s.drift * .16) * (w + 100) - 50;
      c.save(); c.globalAlpha *= .22 * mist;
      c.drawImage(mistSprite(i % 3), x - w * .14, horizon - h * .007, w * .28, h * .04); c.restore();
    }
    // Remote lighthouse: the tapered shaft, roof and foundation share contact.
    const lx = w * .79, ly = horizon + h * .002, lh = h * .105, lw = Math.max(9, w * .012);
    polygon(c, [[lx - lw * 1.3, ly], [lx + lw * 1.2, ly], [lx + lw * .8, ly + h * .01], [lx - lw * 1.7, ly + h * .014]], '#243947');
    polygon(c, [[lx - lw * .65, ly], [lx - lw * .42, ly - lh], [lx + lw * .34, ly - lh], [lx + lw * .57, ly]], '#849399');
    polygon(c, [[lx + lw * .02, ly], [lx + lw * .07, ly - lh], [lx + lw * .34, ly - lh], [lx + lw * .57, ly]], '#4b626e');
    c.fillStyle = '#182b38'; c.fillRect(lx - lw * .5, ly - lh - 2, lw, 4);
    c.fillStyle = '#b2bdaf'; c.fillRect(lx - lw * .31, ly - lh - h * .01, lw * .62, h * .01);
    polygon(c, [[lx - lw * .7, ly - lh - h * .01], [lx, ly - lh - h * .022], [lx + lw * .7, ly - lh - h * .01]], '#1c303e');
    // A short, narrow lighthouse interaction is confined to its distant region.
    const lighthousePulse = localWave(p, lx, ly - lh, .02, 2.5);
    const sweep = Math.sin(s.time * .09) * .025 + lighthousePulse * .07;
    c.fillStyle = `rgba(210,215,176,${.018 + lighthousePulse * .045})`;
    polygon(c, [[lx, ly - lh - h * .006], [w * (.54 + sweep), h * .40], [w * (.54 + sweep), h * .42]], c.fillStyle);
    // Observation platform: broad front deck with connected supports and a rail
    // receding to a narrower rear deck. Each post lands on its matching edge.
    const platform = clamp(p.platform ?? 1, .65, 1.25);
    c.save(); c.translate(w * .76, h * .72); c.scale(platform, platform); c.translate(-w * .76, -h * .72);
    const a = [w * .58, h * .72], b = [w * .94, h * .72], d = [w * .81, h * .60], e = [w * .66, h * .60];
    polygon(c, [a, b, d, e], window.SceneMaterials.gradient(c, 'tidal', '#829aa4', w*.76, h*.66, w*.27, .70));
    polygon(c, [a, b, [b[0], b[1] + h * .017], [a[0], a[1] + h * .017]], '#182c36');
    polygon(c, [b, d, [d[0], d[1] + h * .013], [b[0], b[1] + h * .017]], '#0c202b');
    for (let i = 1; i < 9; i++) {
      c.strokeStyle = 'rgba(112,133,140,.12)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(mix(a[0], b[0], i / 9), a[1]); c.lineTo(mix(e[0], d[0], i / 9), e[1]); c.stroke();
    }
    // Solid piles continue into water, with a dark contact reflection at waterline.
    for (const foot of [[w * .62, h * .72], [w * .90, h * .72], [w * .79, h * .62]]) {
      const end = foot[1] + h * .11;
      c.fillStyle = '#152b36'; c.fillRect(foot[0] - 3, foot[1], 6, end - foot[1]);
      const waterline = c.createLinearGradient(0,end-h*.008,0,end+h*.029);
      waterline.addColorStop(0,'rgba(8,18,26,0)');waterline.addColorStop(.24,'rgba(4,13,21,.5)');
      waterline.addColorStop(1,'rgba(8,18,26,0)');
      c.fillStyle=waterline;c.beginPath();c.ellipse(foot[0],end+h*.009,Math.max(7,w*.011),h*.019,-.12,0,Math.PI*2);c.fill();
      c.fillStyle='rgba(181,208,218,.32)';c.fillRect(foot[0]-3,end-h*.005,1,h*.012);
    }
    for (const edge of [[a, e], [e, d], [d, b]]) {
      const [start, end] = edge, n = Math.max(3, Math.round(Math.abs(start[0] - end[0]) / (w * .035)));
      const railH = h * .063;
      c.strokeStyle = '#718894'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(start[0], start[1] - railH); c.lineTo(end[0], end[1] - railH); c.stroke();
      c.strokeStyle = '#3c5868'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(start[0], start[1] - railH * .44); c.lineTo(end[0], end[1] - railH * .44); c.stroke();
      for (let i = 0; i <= n; i++) {
        const x = mix(start[0], end[0], i / n), y = mix(start[1], end[1], i / n);
        c.fillStyle = '#425c6b'; c.fillRect(x - 1.1, y - railH, 2.2, railH + 2);
      }
    }
    c.fillStyle = `rgba(173,195,202,${(.08 + s.env[1] * .16) * reflection})`;
    c.fillRect(w * .72, h * .634, w * .044, 1.3);
    // A single amber instrument point establishes scale without neon signage.
    c.fillStyle = '#263943'; c.fillRect(w * .716, h * .616, w * .018, h * .014);
    c.fillStyle = '#bfab77'; c.fillRect(w * .727, h * .620, 2, 2); c.restore();
  }
  function reedsBackground(c, w, h, q, warmth) {
    const blend = clamp((warmth - .35) / 1.25, 0, 1);
    const warmColor = (cold, warm) => `rgb(${cold.map((v, i) => Math.round(mix(v, warm[i], blend))).join(',')})`;
    sky(c, w, h, [warmColor([25,29,52], [39,27,45]), warmColor([88,78,115],[137,87,91]), warmColor([143,137,159],[211,162,113])], .65);
    const sun = c.createRadialGradient(w * .76, h * .34, 0, w * .76, h * .34, h * .14);
    sun.addColorStop(0, 'rgba(236,198,139,.26)'); sun.addColorStop(.19, 'rgba(224,179,119,.10)'); sun.addColorStop(1, 'rgba(224,179,119,0)');
    c.fillStyle = sun; c.fillRect(w * .76 - h * .15, h * .19, h * .30, h * .30);
    c.fillStyle = '#d3ac86'; c.beginPath(); c.arc(w * .76, h * .34, h * .028, 0, TAU); c.fill();
    for (let layer = 0; layer < 4; layer++) {
      const baseline = h * (.59 + layer * .09);
      c.fillStyle = ['#625262', '#484457', '#333749', '#212d3b'][layer];
      c.beginPath(); c.moveTo(0, h);
      for (let i = 0; i <= 28; i++) {
        const x = i / 28;
        c.lineTo(x * w, baseline + Math.sin(x * 8.3 + layer * 1.9) * h * .017 + Math.sin(x * 21 + layer) * h * .007);
      }
      c.lineTo(w, h); c.closePath(); c.fill();
    }
  }
  function reedMesh(variant) {
    const key = `reed-${variant}`; if (meshes.has(key)) return meshes.get(key);
    const stem = new Path2D(), leaves = new Path2D(), veins = new Path2D(), head = new Path2D();
    const lean = (variant - 2.5) * .024;
    stem.moveTo(0, 0); stem.bezierCurveTo(lean * .3, -.32, lean * .8, -.65, lean, -.9);
    for (let i = 0; i < 3 + variant % 2; i++) {
      const y = -.21 - i * .16, dir = (i + variant) % 2 ? -1 : 1, reach = .19 + (variant % 3) * .035;
      leaves.moveTo(lean * .4, y);
      leaves.bezierCurveTo(dir * reach * .28, y - .07, dir * reach * .85, y - .11, dir * reach, y + .055);
      leaves.quadraticCurveTo(dir * reach * .43, y - .045, lean * .4, y);
      veins.moveTo(lean*.4,y);veins.quadraticCurveTo(dir*reach*.5,y-.075,dir*reach,y+.055);
    }
    head.moveTo(lean - .013, -.88);
    head.bezierCurveTo(lean - .062, -1.02, lean - .019, -1.12, lean, -1.15);
    head.bezierCurveTo(lean + .056, -1.08, lean + .048, -.97, lean + .016, -.87);
    head.closePath();
    const detail = new Path2D();
    for (let i = 0; i < 9; i++) {
      const y = -.90 - i * .026;
      detail.moveTo(lean, y); detail.lineTo(lean + .032 * (i % 2 ? -1 : 1), y - .013);
    }
    const result = { stem, leaves, veins, head, detail, lean }; meshes.set(key, result); return result;
  }
  function reeds(c, s, p, dt) {
    const w = p.width, h = p.height, q = Math.round(clamp(p.quality, 0, 2));
    c.drawImage(background(s, p, reedsBackground), 0, 0, w, h);
    const vegetation = clamp(p.vegetation ?? 1, .35, 1.6), wind = clamp(p.wind ?? 1, .25, 1.7);
    const count = Math.min(240, Math.round([75, 118, 170][q] * vegetation)), fade = 1 - Math.exp(-dt * 5);
    for (const seed of reedSeeds) seed.alpha += ((seed.id < count ? 1 : 0) - seed.alpha) * fade;
    if (accelerated(c, 'reed', s, p)) return;
    s.lastBackend = 'canvas-projection';
    // Fixed identities survive density/quality changes. Far plants are small,
    // and near stems remain distinct from leaves and textured seed heads.
    for (const seed of reedDrawOrder) {
      if (seed.alpha < .003) continue;
      const z = seed.depth, x = seed.x * w, base = h * (.70 + z * .34);
      const height = h * (.095 + z * .22) * (.72 + seed.h * .40) * clamp(p.heightScale ?? p.reedHeight ?? 1, .55, 1.5);
      const broadGust = Math.sin(seed.x * 4.5 - s.time * .35 + z * 2) * (.045 + s.env[0] * .17);
      const leafBend = Math.sin(seed.x * 10.6 - s.time * .9 + seed.phase) * (.017 + s.env[1] * .055);
      const local = localWave(p, x, base - height * .5, .24, 3) * .21;
      const bend = (broadGust + leafBend + local) * wind;
      const shared = reedMesh(seed.id % 6);
      c.save(); c.globalAlpha = p.intensity * seed.alpha * (.56 + z * .4);
      c.translate(x, base); c.transform(height * (.72 + z * .28), 0, height * bend, height, 0, 0);
      c.strokeStyle = z > .55 ? '#87765f' : '#69685f'; c.lineWidth = .005 + z * .003; c.stroke(shared.stem);
      c.fillStyle = z > .55 ? '#4f625c' : '#4b5760'; c.fill(shared.leaves);
      if(q>0&&z>.3){c.strokeStyle='rgba(166,171,128,.28)';c.lineWidth=.0025;c.stroke(shared.veins);}
      c.fillStyle = z > .5 ? '#c29d6e' : '#9a8576'; c.fill(shared.head);
      if (q > 0 && z > .3) {
        c.strokeStyle = 'rgba(233,207,161,.35)'; c.lineWidth = .004; c.stroke(shared.detail);
      }
      if (seed.id % 13 === 0 && s.env[2] > .004) {
        c.strokeStyle = `rgba(240,218,172,${s.env[2] * .30})`; c.lineWidth = .007; c.stroke(shared.detail);
      }
      c.restore();
    }
  }
  function render(c, options) {
    const p = { ...options, scene: options.scene || 'tidal', reduced: options.reduced || options.comfortMotion };
    if (!scenes.includes(p.scene)) return false;
    const s = state(p.scene);
    if (!(p.intensity > 0)) { s.last = p.now; return true; }
    const dt = advance(s, p);
    c.save(); c.globalCompositeOperation = 'source-over'; c.shadowBlur = 0;
    c.globalAlpha = clamp(p.intensity, 0, 1);
    if (p.scene === 'tidal') tidal(c, s, p);
    else reeds(c, s, p, dt);
    c.restore(); return true;
  }
  function mistSprite(variant) {
    const key = `mist-${variant}`; if (sprites.has(key)) return sprites.get(key);
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 48;
    const c = canvas.getContext('2d');
    // A cached field of overlapping microscopic wet grains gives mist an
    // irregular, curled perimeter. No large translucent ellipse is drawn.
    for (let i = 0; i < 150; i++) {
      const x = hash(i + variant * 701) * 126, y = 24 + Math.sin(x * .062 + variant) * 6 + (hash(i + 81) - .5) * 22;
      const edge = Math.max(0, Math.sin(x / 128 * Math.PI));
      c.fillStyle = `rgba(161,190,201,${edge * (.018 + hash(i + 60) * .05)})`;
      c.fillRect(x, y, 2 + hash(i + 23) * 8, 1 + hash(i + 34) * 3);
    }
    sprites.set(key, canvas); return canvas;
  }
  function renderParticles(c, options) {
    const p = { ...options, scene: options.scene || 'tidal', reduced: options.reduced || options.comfortMotion };
    if (!['tidal', 'reeds'].includes(p.scene)) return false;
    const s = state(p.scene), dt = s.particleLast === null ? 0 : clamp(p.now - s.particleLast, 0, .05);
    s.particleLast = p.now;
    if (!(p.intensity > 0)) return true;
    const q = Math.round(clamp(p.quality, 0, 2)), density = clamp(p.density, 0, 1.8), size = clamp(p.size ?? 1, .4, 1.8);
    const speed = clamp(p.speed ?? 1, 0, 1.8) * (p.reduced ? .18 : 1), fade = 1 - Math.exp(-dt * 5);
    s.particleTime += dt * speed;
    for (let i = 0; i < 3; i++) {
      const current = s.particleEnv[i], target = clamp([p.low, p.mid, p.high][i] ?? 0, 0, 1) * (p.reduced ? .18 : 1);
      s.particleEnv[i] += (target - current) * (1 - Math.exp(-dt / (target > current ? [.16, .085, .032][i] : [.8, .42, .19][i])));
    }
    const count = Math.min(96, Math.round((p.scene === 'tidal' ? [16, 28, 44] : [18, 32, 48])[q] * density));
    c.save(); c.globalCompositeOperation = 'source-over'; c.shadowBlur = 0;
    for (const particle of s.particles) {
      particle.alpha += ((particle.id < count ? 1 : 0) - particle.alpha) * fade;
      if (particle.alpha < .003) continue;
      particle.phase += dt * speed * (.35 + particle.z * .2);
      const force = Math.sin(s.particleTime * .3 + particle.phase + particle.x * 8) * (.003 + s.particleEnv[1] * .002);
      const targetX = p.scene === 'tidal' ? .008 + particle.z * .012 : .008 + s.particleEnv[0] * .014 + force;
      const targetY = p.scene === 'tidal' ? -.001 + force * .5 : .002 + particle.z * .003 - Math.sin(particle.phase * .7) * .004;
      const drag = 1 - Math.exp(-dt * 2.4);
      particle.vx += (targetX - particle.vx) * drag; particle.vy += (targetY - particle.vy) * drag;
      // Local impulses affect neighbouring fibers/spray; velocity relaxes after.
      const x = particle.x * p.width, y = (p.scene === 'tidal' ? .44 + particle.y * .25 : .32 + particle.y * .56) * p.height;
      const impulse = localWave(p, x, y);
      particle.vx += impulse * .008 * dt;
      particle.x = fract(particle.x + particle.vx * dt * speed);
      particle.y = fract(particle.y + particle.vy * dt * speed);
      const boundary = Math.max(0, Math.sin(particle.x * Math.PI)) ** .7;
      c.globalAlpha = p.intensity * particle.alpha * boundary * (p.reduced ? .38 : 1);
      if (p.scene === 'tidal') {
        const scale = (22 + particle.z * 45) * size;
        // Mist lives above the sea; near spray has a directional wet highlight.
        c.globalAlpha *= .36 + particle.z * .32;
        c.drawImage(mistSprite(particle.id % 3), x - scale, y - scale * .25, scale * 2, scale * .75);
        if (particle.id % 3 === 0) {
          c.strokeStyle = `rgba(172,205,217,${.20 + s.particleEnv[2] * .18})`; c.lineWidth = .6;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + 2.6 * size, y - 1.1 * size); c.stroke();
        }
      } else {
        const length = (2.4 + particle.z * 3.4) * size;
        const turning = Math.sin(particle.phase), light = .28 + Math.abs(turning) * .5 + s.particleEnv[2] * .17;
        c.save(); c.translate(x, y); c.rotate(particle.phase * .32);
        c.strokeStyle = `rgba(236,206,151,${light})`; c.lineWidth = .55;
        c.beginPath(); c.moveTo(-length, 0); c.quadraticCurveTo(0, -length * (.25 + .35 * turning), length, .4); c.stroke();
        c.strokeStyle = 'rgba(176,164,146,.38)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(length * .36, length * .60); c.stroke();
        c.restore();
      }
    }
    c.restore(); return true;
  }
  function suspend(scene) {
    for (const [id, s] of states) if (!scene || scene === id) s.last = s.particleLast = null;
  }
  function destroy() {
    suspend();
    for (const s of states.values()) {
      if (s.background) { s.background.width = s.background.height = 1; s.background = null; }
      for (const layer of s.cityLayers) layer.width = layer.height = 1;
    }
    for (const sprite of sprites.values()) sprite.width = sprite.height = 1;
    states.clear(); meshes.clear(); sprites.clear(); for (const r of reedSeeds) r.alpha = 0;
    gpu?.destroy(); gpu = null;
  }
  function reset(scene) {
    for (const [id, s] of states) if (!scene || id === scene) {
      if (s.background) s.background.width = s.background.height = 1;
      for (const layer of s.cityLayers) layer.width = layer.height = 1;
      states.delete(id);
    }
    if (!scene || scene === 'reeds') for (const seed of reedSeeds) seed.alpha = 0;
  }
  function inspect(scene) {
    const s = states.get(scene);
    return s ? { scene, time: s.time, drift: s.drift, envelopes: [...s.env], particleTime: s.particleTime, particleEnvelopes: [...s.particleEnv], frames: s.frames,
      backgroundBuilds: s.backgroundBuilds, width: s.width, height: s.height,
      backgroundPixels: s.background ? s.background.width * s.background.height : 0,
      meshes: meshes.size, sprites: sprites.size, cityLayers: s.cityLayers.length, particlePool: s.particles.length,
      visibleParticles: s.particles.filter(x => x.alpha >= .003).length,
      visibleReeds: scene === 'reeds' ? reedSeeds.filter(x => x.alpha >= .003).length : 0,
      particleSamples: s.particles.slice(0, 4).map(p => ({ id: p.id, x: p.x, y: p.y, alpha: p.alpha })),
      finiteParticles: s.particles.every(x => [x.x, x.y, x.vx, x.vy, x.alpha].every(Number.isFinite)),
      invalidParticleSamples: s.particles.filter(x => ![x.x, x.y, x.vx, x.vy, x.alpha].every(Number.isFinite))
        .slice(0, 4).map(x => ({ id: x.id, x: x.x, y: x.y, vx: x.vx, vy: x.vy, alpha: x.alpha })),
      backend: s.lastBackend || 'canvas-projection', gpu: gpu?.inspect() || null } : null;
  }
  const api = { render, renderParticles, suspend, destroy, reset, inspect, scenes,
    core: { hash, waveAt, clamp, waterGeometry, reedGeometry },
    gpuCanvas: () => gpu?.canvas || null };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    window.LandscapeScenes = api;
    document.addEventListener('visibilitychange', () => suspend());
    window.addEventListener('beforeunload', destroy);
  }
})();

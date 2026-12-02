(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, Number(x) || 0));
  const meshes = new Map();
  const fields = new Map();
  let gpu;
  function knotViewport(cx, cy, scale) {
    // The model's projected silhouette stays within 1.55 radii at every
    // rotation. A little extra room also keeps the antialiased rim intact.
    const radius = scale * 1.75;
    return { left: cx - radius, top: cy - radius, size: radius * 2 };
  }
  const vertexSource = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 aCenter;
    layout(location=1) in vec3 aNormal;
    uniform float uTime, uTube, uScale;
    uniform vec2 uSize, uCenter;
    out vec3 vNormal, vWorld;
    out vec2 vScreen;
    vec3 turn(vec3 p) {
      float c=cos(uTime*.16), s=sin(uTime*.16);
      vec3 v=vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s);
      return vec3(v.x,v.y*.92-v.z*.392,v.y*.392+v.z*.92);
    }
    void main() {
      vec3 p=turn(aCenter+aNormal*uTube);
      vNormal=turn(aNormal); vWorld=p;
      float ww=4.5+p.z;
      vScreen=uCenter+p.xy*uScale*4.5/ww;
      vec2 ndc=vec2(vScreen.x/uSize.x*2.-1.,1.-vScreen.y/uSize.y*2.);
      gl_Position=vec4(ndc*ww, p.z*.12*ww, ww);
    }`;
  const fragmentSource = `#version 300 es
    precision highp float;
    in vec3 vNormal, vWorld;
    in vec2 vScreen;
    uniform float uTime, uBrightness, uIntensity, uScale;
    uniform vec4 uRipples[4];
    out vec4 outColor;
    void main() {
      vec3 n=normalize(vNormal), view=normalize(vec3(0.,0.,-4.5)-vWorld);
      if(dot(n,view)<0.) n=-n;
      vec3 light=normalize(vec3(-.55,-.72,-1.));
      float diffuse=max(0.,dot(n,light));
      float spec=pow(max(0.,dot(n,normalize(light+view))),72.);
      float rim=pow(1.-max(0.,dot(n,view)),2.8);
      float phase=dot(n,view)*5.+vWorld.y*.5+uTime*.08;
      vec3 tint=vec3(.39,.48,.57)+.15*cos(phase+vec3(0.,2.1,4.2));
      float wave=0.;
      for(int i=0;i<4;i++) {
        float age=uRipples[i].z;
        float d=length(vScreen-uRipples[i].xy)/uScale;
        wave+=exp(-pow((d-age*1.2)/.18,2.))*uRipples[i].w;
      }
      vec3 color=tint*(.12+diffuse*.65)+vec3(.92,.96,1.)*spec*.9+tint*rim*.24+vec3(.35,.65,.8)*wave*.35;
      color=vec3(1.)-exp(-color*uBrightness*1.5);
      outColor=vec4(pow(max(color,vec3(0.)),vec3(.4545))*uIntensity,1.);
    }`;
  class KnotGpu {
    constructor() {
      this.canvas = document.createElement('canvas'); this.buffers = []; this.ripples = new Float32Array(16);
      this.onLost = e => { e.preventDefault(); this.ready = false; };
      this.onRestored = () => { this.key = ''; this.buffers = []; this.init(); };
      this.canvas.addEventListener('webglcontextlost', this.onLost);
      this.canvas.addEventListener('webglcontextrestored', this.onRestored);
      this.init();
    }
    init() {
      this.ready = false;
      const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, premultipliedAlpha: false });
      if (!gl) return;
      const shaders = [];
      try {
        for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
          const shader = gl.createShader(type); shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        }
        this.program = gl.createProgram(); shaders.forEach(shader => gl.attachShader(this.program, shader)); gl.linkProgram(this.program);
        if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.program));
        this.uniforms = Object.fromEntries(['uTime', 'uTube', 'uScale', 'uSize', 'uCenter', 'uBrightness', 'uIntensity', 'uRipples[0]'].map(key => [key, gl.getUniformLocation(this.program, key)]));
        this.vao = gl.createVertexArray();
        this.buffers = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()]; this.ready = true;
      } catch (error) {
        this.error = error.message;
        if (this.program) gl.deleteProgram(this.program);
        this.program = null;
      } finally { shaders.forEach(shader => gl.deleteShader(shader)); }
    }
    render(ctx, mesh, p, t, cx, cy, scale, tube, bursts) {
      const gl = this.gl;
      if (!this.ready || gl.isContextLost()) return false;
      const resolution = Math.min(window.devicePixelRatio || 1, p.quality === 0 ? 1 : 1.5);
      const viewport = knotViewport(cx, cy, scale);
      const width = Math.max(1, Math.round(viewport.size * resolution)), height = width;
      if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
      gl.viewport(0, 0, width, height); gl.useProgram(this.program); gl.bindVertexArray(this.vao);
      if (this.key !== mesh) {
        [mesh.vertices.flatMap(v => v.center), mesh.vertices.flatMap(v => v.normal)].forEach((values, index) => {
          gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[index]); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
          gl.enableVertexAttribArray(index); gl.vertexAttribPointer(index, 3, gl.FLOAT, false, 0, 0);
        });
        const indices = mesh.faces.flatMap(f => [f.ids[0], f.ids[1], f.ids[2], f.ids[0], f.ids[2], f.ids[3]]);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers[2]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
        this.indexCount = indices.length; this.key = mesh;
      }
      for (const [key, value] of Object.entries({ uTime: t, uTube: tube, uScale: scale, uBrightness: p.glow, uIntensity: p.intensity })) gl.uniform1f(this.uniforms[key], value);
      gl.uniform2f(this.uniforms.uSize, viewport.size, viewport.size);
      gl.uniform2f(this.uniforms.uCenter, cx - viewport.left, cy - viewport.top);
      this.ripples.fill(0);
      bursts.forEach((b, i) => { const age = (p.now - b.born) / 1000; this.ripples.set([b.x - viewport.left, b.y - viewport.top, age, Math.sin(Math.min(1, age * 5) * Math.PI / 2) * Math.exp(-age * 1.25)], i * 4); });
      gl.uniform4fv(this.uniforms['uRipples[0]'], this.ripples);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const timer=typeof window!=='undefined'&&window.SceneGpuTiming;
      const query=timer?timer.begin(gl,'磁性薄膜网格'):null;
      try{gl.drawElements(gl.TRIANGLES,this.indexCount,gl.UNSIGNED_SHORT,0);}finally{if(query)timer.end(query);}
      gl.bindVertexArray(null);
      ctx.globalAlpha = 1;
      ctx.drawImage(this.canvas, viewport.left, viewport.top, viewport.size, viewport.size);
      return true;
    }
    destroy() {
      const gl = this.gl;
      if (gl && !gl.isContextLost()) {
        this.buffers.forEach(buffer => gl.deleteBuffer(buffer));
        if (this.vao) gl.deleteVertexArray(this.vao);
        if (this.program) gl.deleteProgram(this.program);
      }
      this.buffers = []; this.vao = null; this.program = null; this.ready = false;
      this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    }
  }
  function rotate(x, y, z, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const xx = x * c + z * s, zz = z * c - x * s;
    return [xx, y * .92 - zz * .392, y * .392 + zz * .92];
  }
  function project(v, cx, cy, scale) {
    const p = 4.5 / (4.5 + v[2]);
    return { x: cx + v[0] * scale * p, y: cy + v[1] * scale * p, z: v[2] };
  }
  function knot(u) {
    const r = .88 + .27 * Math.cos(3 * u);
    return [r * Math.cos(2 * u), r * Math.sin(2 * u), .38 * Math.sin(3 * u)];
  }
  function meshFor(segments, sides) {
    const key = `${segments}:${sides}`;
    if (meshes.has(key)) return meshes.get(key);
    const vertices = [], faces = [];
    for (let i = 0; i < segments; i++) {
      const u = i / segments * TAU, center = knot(u), next = knot(u + .0001);
      const tangent = next.map((v, k) => v - center[k]);
      const length = Math.hypot(...tangent);
      for (let k = 0; k < 3; k++) tangent[k] /= length;
      const nl = Math.hypot(tangent[0], tangent[1]);
      const normal = [-tangent[1] / nl, tangent[0] / nl, 0];
      const binormal = [-tangent[2] * normal[1], tangent[2] * normal[0], tangent[0] * normal[1] - tangent[1] * normal[0]];
      for (let j = 0; j < sides; j++) {
        const a = j / sides * TAU;
        vertices.push({ center, normal: normal.map((v, k) => v * Math.cos(a) + binormal[k] * Math.sin(a)), u, point: null, lit: '', nz: 0 });
        faces.push({ ids: [i * sides + j, ((i + 1) % segments) * sides + j,
          ((i + 1) % segments) * sides + (j + 1) % sides, i * sides + (j + 1) % sides], z: 0, visible: true });
      }
    }
    const mesh = { vertices, faces };
    // Three quality tiers and quantized detail levels keep retained geometry bounded.
    if (meshes.size >= 9) meshes.delete(meshes.keys().next().value);
    meshes.set(key, mesh);
    return mesh;
  }
  function fieldFor(lines, steps) {
    const key = `${lines}:${steps}`;
    if (fields.has(key)) return fields.get(key);
    const samples = Array.from({ length: steps + 1 }, (_, i) => {
      const a = .06 + i / steps * (Math.PI - .12);
      const sine = Math.sin(a);
      return { radial: sine * sine * sine, vertical: sine * sine * Math.cos(a) * 1.95 };
    });
    const strands = Array.from({ length: lines }, (_, i) => {
      const phi = i / lines * TAU;
      return { phi, cosine: Math.cos(phi), sine: Math.sin(phi),
        points: Array.from({ length: steps + 1 }, () => ({ x: 0, y: 0 })) };
    });
    const field = { samples, strands };
    if (fields.size >= 9) fields.delete(fields.keys().next().value);
    fields.set(key, field);
    return field;
  }
  function trace(ctx, points) {
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  }
  function render(ctx, scene, p) {
    if (p.intensity <= 0) return;
    const t = window.AtelierScenes.timeFor(scene, p.now, p.pace, p.reduced);
    const q = Math.round(clamp(p.quality, 0, 2));
    const detail = Math.round(clamp(p.detail, .6, 1.4) * 2) / 2;
    const w = p.width, h = p.height, cx = w * .58, cy = h * .43, scale = Math.min(w, h) * .235;
    const intensity = clamp(p.intensity, 0, 1), brightness = clamp(p.glow, .3, 1.6);
    const low = clamp(p.low, 0, 1) * (p.reduced ? .1 : 1), high = clamp(p.high, 0, 1) * (p.reduced ? .1 : 1);
    ctx.save(); ctx.shadowBlur = 0; ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = intensity;
    const sky = ctx.createRadialGradient(cx, cy, scale * .1, cx, cy, Math.max(w, h) * .8);
    sky.addColorStop(0, scene === 'iridescence' ? '#13192a' : '#091c27'); sky.addColorStop(.55, '#040912'); sky.addColorStop(1, '#02050c');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    const bursts = p.reduced ? [] : (p.bursts || []).filter(b => b.scene === scene && p.now >= b.born && p.now - b.born < 2400).slice(-4);
    const localLight = point => {
      let light = 0;
      for (const b of bursts) {
        const age = (p.now - b.born) / 1000;
        const distance = Math.hypot(point.x - b.x, point.y - b.y) / scale;
        light += Math.exp(-Math.pow((distance - age * 1.2) / .18, 2)) * Math.sin(Math.min(1, age * 5) * Math.PI / 2) * Math.exp(-age * 1.25);
      }
      return Math.min(.7, light);
    };
    if (scene === 'iridescence') {
      if (!gpu && typeof document !== 'undefined') gpu = new KnotGpu();
      const mesh = meshFor(Math.round((gpu?.ready ? [96, 128, 160] : [64, 88, 112])[q] * detail), (gpu?.ready ? [12, 20, 28] : [8, 10, 12])[q]);
      const angle = t * .16, tube = .12 + low * .024;
      if (typeof document !== 'undefined') {
        if (gpu.render(ctx, mesh, p, t, cx, cy, scale, tube, bursts)) { ctx.restore(); return; }
      }
      for (const v of mesh.vertices) {
        const xyz = rotate(...v.center.map((x, k) => x + v.normal[k] * tube), angle);
        const n = rotate(...v.normal, angle);
        v.point = project(xyz, cx, cy, scale); v.nz = n[2];
        const diffuse = Math.max(0, n[0] * -.38 + n[1] * -.48 - n[2] * .78);
        const specular = Math.pow(Math.max(0, n[0] * -.2 + n[1] * -.25 - n[2] * .947), 28);
        const edge = Math.pow(1 - Math.abs(n[2]), 2);
        const lighting = (.13 + diffuse * .48 + specular * .72 + localLight(v.point) * .35) * brightness;
        const phase = v.u * .8 + edge * 2.2 + t * .08;
        v.lit = `rgb(${[0, 2.1, 4.2].map(offset => Math.round(clamp((145 + 78 * Math.cos(phase + offset)) * lighting + specular * 58 + high * edge * 20, 0, 255) * intensity)).join(',')})`;
      }
      for (const face of mesh.faces) {
        face.z = face.ids.reduce((sum, id) => sum + mesh.vertices[id].point.z, 0) / 4;
        face.visible = face.ids.reduce((sum, id) => sum + mesh.vertices[id].nz, 0) < .25;
      }
      mesh.faces.sort((a, b) => b.z - a.z);
      ctx.globalAlpha = 1;
      for (const face of mesh.faces) {
        if (!face.visible) continue;
        const vs = face.ids.map(id => mesh.vertices[id]);
        trace(ctx, vs.map(v => v.point)); ctx.closePath();
        const surface = ctx.createLinearGradient(vs[0].point.x, vs[0].point.y, vs[3].point.x, vs[3].point.y);
        surface.addColorStop(0, vs[0].lit); surface.addColorStop(1, vs[3].lit);
        ctx.fillStyle = surface; ctx.fill(); ctx.strokeStyle = surface; ctx.lineWidth = .55; ctx.stroke();
      }
    } else if (scene === 'magnetar') {
      const lines = Math.round([22, 34, 46][q] * detail), steps = [40, 56, 72][q];
      const field = fieldFor(lines, steps);
      const angle = -.3 + Math.sin(t * .09) * .28;
      const cosine = Math.cos(angle), sine = Math.sin(angle);
      const radialScale = 1.15 + low * .1;
      const frontGradient = ctx.createLinearGradient(cx, cy - scale, cx, cy + scale);
      const backGradient = ctx.createLinearGradient(cx, cy - scale, cx, cy + scale);
      for (const [gradient, alpha] of [[frontGradient, .40 * brightness], [backGradient, .09 * brightness]]) {
        gradient.addColorStop(0, `rgba(116,157,247,${alpha * .1})`);
        gradient.addColorStop(.3, `rgba(149,124,239,${alpha})`);
        gradient.addColorStop(.63, `rgba(97,221,213,${alpha})`);
        gradient.addColorStop(1, 'rgba(75,150,190,0)');
      }
      for (const strand of field.strands) {
        const xFactor = strand.cosine * radialScale, zFactor = strand.sine * radialScale;
        for (let i = 0; i <= steps; i++) {
          const sample = field.samples[i];
          const x = sample.radial * xFactor, y = sample.vertical * radialScale, z = sample.radial * zFactor;
          const xx = x * cosine + z * sine, zz = z * cosine - x * sine;
          const yy = y * .92 - zz * .392, depth = y * .392 + zz * .92;
          const perspective = scale * 4.5 / (4.5 + depth);
          const point = strand.points[i];
          point.x = cx + xx * perspective;
          point.y = cy + yy * perspective;
        }
      }
      const pointAlong = (points, a) => {
        const position = Math.max(0, Math.min(steps, (a - .06) / (Math.PI - .12) * steps));
        const index = Math.min(steps - 1, Math.floor(position));
        const fraction = position - index;
        return { x: points[index].x + (points[index + 1].x - points[index].x) * fraction,
          y: points[index].y + (points[index + 1].y - points[index].y) * fraction };
      };
      // Back and front hemispheres carry different weights; moving knots follow the same field curves.
      for (const front of [false, true]) for (let line = 0; line < lines; line++) {
        const strand = field.strands[line];
        const isFront = Math.sin(strand.phi - angle) < 0;
        if (isFront !== front) continue;
        trace(ctx, strand.points);
        window.SceneMaterials.stroke(ctx, 'magnetar', null, '#a2cddd', cx, cy, scale,
          front ? 1.6 : .7, (front ? .13 : .03) * brightness);
        ctx.strokeStyle = front ? frontGradient : backGradient;
        ctx.lineWidth = front ? .85 : .6; ctx.stroke();
        const phase = ((line * .618 + t * (.075 + line % 3 * .012)) % 1 + 1) % 1;
        const fade = Math.sin(phase * Math.PI);
        const a = .1 + phase * (Math.PI - .2);
        const head = pointAlong(strand.points, a);
        ctx.beginPath(); ctx.moveTo(head.x, head.y);
        for (let k = 1; k < 7; k++) {
          const tail = pointAlong(strand.points, Math.max(.06, a - k * .018));
          ctx.lineTo(tail.x, tail.y);
        }
        ctx.lineWidth = front ? 1.5 : .7;
        ctx.strokeStyle = `rgba(174,232,244,${Math.min(.9, (.34 + high * .32 + localLight(head)) * fade * brightness)})`; ctx.stroke();
        ctx.beginPath(); ctx.arc(head.x, head.y, front ? 1.4 : .7, 0, TAU);
        ctx.fillStyle = `rgba(226,249,255,${fade * (front ? .8 : .22)})`; ctx.fill();
      }
    }
    ctx.restore();
  }
  window.OpticalScenes = { render, meshFor, fieldFor, knotViewport, KnotGpu,
    status: () => ({ ready: !!gpu?.ready, error: gpu?.error || null,
      surface: gpu?.ready ? [gpu.canvas.width, gpu.canvas.height] : null }),
    destroy: () => { gpu?.destroy(); gpu = null; meshes.clear(); fields.clear(); } };
  window.addEventListener?.('beforeunload', () => window.OpticalScenes.destroy(), { once: true });
})();

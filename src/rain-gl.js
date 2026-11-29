(() => {
  'use strict';

  const VERTEX = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPosition;
    layout(location = 1) in vec2 aUv;
    out vec2 vUv;
    void main() {
      vUv = aUv;
      gl_Position = vec4(aPosition, 0.0, 1.0);
    }
  `;

  const FRAGMENT = `#version 300 es
    precision highp float;
    precision highp int;
    uniform sampler2D uScene;
    uniform sampler2D uBlurred;
    uniform sampler2D uWater;
    uniform vec2 uResolution;
    uniform float uClarity;
    uniform float uIntensity;
    uniform float uCondensation;
    uniform vec3 uBandLight;
    uniform int uLensDetail;
    in vec2 vUv;
    out vec4 outColor;

    void main() {
      vec4 water = texture(uWater, vUv);
      float depth = water.b;
      vec2 normal = (vec2(water.g, water.r) - 0.5) * 2.0;
      float lensAlpha = smoothstep(0.12, 0.74, water.a);
      vec2 pixel = 1.0 / uResolution;
      float refractionScale = (26.0 + depth * 86.0) * uClarity * (1.0 - uCondensation * 0.24);
      vec2 refractedUv = clamp(vUv + normal * pixel * refractionScale, vec2(0.002), vec2(0.998));
      vec2 dispersion = normal * pixel * (1.2 + depth * 2.4) * uClarity;
      vec3 sceneColor = texture(uScene, vUv).rgb;
      vec3 background = sceneColor;
      if (uLensDetail > 0) {
        background = mix(sceneColor, texture(uBlurred, vUv).rgb, 0.62 + uCondensation * 0.06);
      }
      vec3 refracted = sceneColor;
      // The low and balanced tiers sample the whole RGB lens once. Dispersion
      // uses three samples only in the high tier and only on a wet lens pixel.
      if (lensAlpha > 0.002) {
        if (uLensDetail < 2) refracted = texture(uScene, refractedUv).rgb;
        else {
          refracted.r = texture(uScene, clamp(refractedUv + dispersion, vec2(0.002), vec2(0.998))).r;
          refracted.g = texture(uScene, refractedUv).g;
          refracted.b = texture(uScene, clamp(refractedUv - dispersion, vec2(0.002), vec2(0.998))).b;
        }
      }
      float shadow = 0.0;
      if (uLensDetail > 0) {
        float shadowSample = texture(
          uWater,
          clamp(vUv + vec2(0.0, -(2.0 + depth * 7.0)) * pixel, vec2(0.002), vec2(0.998))
        ).a;
        shadow = smoothstep(0.36, 0.78, shadowSample) * (1.0 - lensAlpha) * 0.24;
      }

      vec3 lensNormal = normalize(vec3(normal * 1.24, max(0.08, depth)));
      vec3 lightDirection = normalize(vec3(-0.58, -0.72, 1.0));
      float specular = pow(max(dot(lensNormal, lightDirection), 0.0), 42.0);
      float rim = smoothstep(0.34, 0.92, length(normal)) * lensAlpha;
      float fresnel = pow(1.0 - max(lensNormal.z, 0.0), 2.2);
      vec3 color = mix(background, refracted * (1.015 + depth * 0.025), lensAlpha);
      color *= 1.0 - shadow;
      float localTreble = step(0.89, sin(vUv.x * 103.7 + vUv.y * 67.3)) * uBandLight.z;
      color += vec3(0.9, 0.96, 1.0) * specular * lensAlpha * (0.46 + uCondensation * localTreble * 0.28);
      color += vec3(0.58, 0.68, 0.8) * rim * (0.025 + fresnel * 0.055);
      color += vec3(0.19, 0.34, 0.47) * rim * uBandLight.y * uCondensation * 0.08;
      color = mix(sceneColor, color, clamp(uIntensity, 0.0, 1.0));
      outColor = vec4(color, 1.0);
    }
  `;

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || 'Rain shader compilation failed';
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  function makeProgram(gl) {
    const program = gl.createProgram();
    let vertex, fragment;
    try {
      vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
      fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
      gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'Rain shader link failed');
      return program;
    } catch (error) {
      gl.deleteProgram(program); throw error;
    } finally {
      if (vertex) gl.deleteShader(vertex); if (fragment) gl.deleteShader(fragment);
    }
  }

  function compactTrail(points, maxAge, maxLength = points.length) {
    const readLimit = Math.min(points.length, Math.max(0, maxLength));
    let writeIndex = 0;
    for (let readIndex = 0; readIndex < readLimit; readIndex += 1) {
      const point = points[readIndex];
      if (point.age > maxAge) continue;
      points[writeIndex] = point;
      writeIndex += 1;
    }
    points.length = writeIndex;
  }

  class RainGlassRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.contextOptions = {
        alpha: true,
        antialias: false,
        powerPreference: 'high-performance',
        premultipliedAlpha: false
      };
      this.gl = canvas?.getContext('webgl2', this.contextOptions);
      this.ready = false;
      this.destroyed = false;
      this.visibleRequested = false;
      this.lastResize = null;
      this.textureStates = [];
      this.buffers = [];
      this.setupRainModel();
      this.handleContextLost = (event) => {
        event.preventDefault();
        // The lost context already invalidates its resources. Drop the old
        // handles now so restoration never attempts to delete stale objects.
        this.releaseGlResources();
        this.suspend();
        this.applyVisibility();
      };
      this.handleContextRestored = () => {
        if (this.destroyed) return;
        this.gl = this.canvas?.getContext('webgl2', this.contextOptions) || this.gl;
        this.suspend();
        this.initializeGl();
      };
      this.canvas?.addEventListener('webglcontextlost', this.handleContextLost, false);
      this.canvas?.addEventListener('webglcontextrestored', this.handleContextRestored, false);
      if (this.gl) this.initializeGl();
    }

    initializeGl() {
      if (this.destroyed || !this.gl || this.gl.isContextLost?.()) return;
      this.releaseGlResources();
      this.ready = false;
      try {
        this.buffers = [];
        this.program = makeProgram(this.gl);
        this.setupGeometry();
        this.setupTextures();
        this.uniforms = {
          scene: this.gl.getUniformLocation(this.program, 'uScene'),
          blurred: this.gl.getUniformLocation(this.program, 'uBlurred'),
          water: this.gl.getUniformLocation(this.program, 'uWater'),
          resolution: this.gl.getUniformLocation(this.program, 'uResolution'),
          clarity: this.gl.getUniformLocation(this.program, 'uClarity'),
          intensity: this.gl.getUniformLocation(this.program, 'uIntensity'),
          condensation: this.gl.getUniformLocation(this.program, 'uCondensation'),
          bandLight: this.gl.getUniformLocation(this.program, 'uBandLight'),
          lensDetail: this.gl.getUniformLocation(this.program, 'uLensDetail')
        };
        this.ready = true;
        if (this.lastResize) {
          this.resize(this.lastResize.width, this.lastResize.height, this.lastResize.dpr);
        } else if (this.canvas) {
          this.gl.viewport(0, 0, Math.max(1, this.canvas.width), Math.max(1, this.canvas.height));
        }
        // Context restoration rebuilds every GPU resource. Keep the user's
        // selected atmosphere visible instead of leaving the new context at
        // the constructor's transparent state.
        this.applyVisibility();
      } catch (error) {
        this.releaseGlResources();
        console.error('Rain WebGL initialization failed:', error);
      }
    }

    setupGeometry() {
      const gl = this.gl;
      const positions = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
      const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
      const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      const bind = (location, values) => {
        const buffer = gl.createBuffer();
        this.buffers.push(buffer);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
      };
      bind(0, positions);
      bind(1, uvs);
      const indexBuffer = gl.createBuffer();
      this.buffers.push(indexBuffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
    }

    setupTextures() {
      const gl = this.gl;
      this.textures = [];
      for (let unit = 0; unit < 3; unit++) {
        const texture = gl.createTexture();
        this.textures.push(texture);
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        // Complete tiny placeholders keep every active sampler valid while
        // ECO deliberately leaves its unused blurred-background texture alone.
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      this.textureStates = this.textures.map(() => ({
        allocated: false,
        width: 0,
        height: 0,
        revision: undefined
      }));
    }

    setupRainModel() {
      this.normalSprite = document.createElement('canvas');
      this.normalSprite.width = 128;
      this.normalSprite.height = 128;
      const context = this.normalSprite.getContext('2d');
      const image = context.createImageData(128, 128);
      for (let y = 0; y < 128; y += 1) {
        for (let x = 0; x < 128; x += 1) {
          const nx = (x + 0.5) / 64 - 1;
          const ny = (y + 0.5) / 64 - 1;
          const angle = Math.atan2(ny, nx);
          const irregular = 1
            + Math.sin(angle * 3 + 0.8) * 0.025
            + Math.sin(angle * 7 - 1.4) * 0.014;
          const radius2 = (nx * nx + ny * ny) / (irregular * irregular);
          if (radius2 > 1) continue;
          const depth = Math.sqrt(1 - radius2);
          const edge = Math.min(1, Math.max(0, (1 - radius2) * 9));
          const offset = (y * 128 + x) * 4;
          image.data[offset] = Math.round((0.5 + ny * 0.48) * 255);
          image.data[offset + 1] = Math.round((0.5 + nx * 0.48) * 255);
          image.data[offset + 2] = Math.round(Math.pow(depth, 0.62) * 255);
          image.data[offset + 3] = Math.round(edge * 255);
        }
      }
      context.putImageData(image, 0, 0);
      this.staticCanvas = document.createElement('canvas');
      this.staticContext = this.staticCanvas.getContext('2d');
      this.waterCanvas = document.createElement('canvas');
      this.waterContext = this.waterCanvas.getContext('2d');
      this.staticDrops = [];
      this.runners = [];
      this.detachedTrails = [];
      this.staticDirty = true;
      this.lastStaticAt = 0;
      this.lastTime = 0;
      this.lastWaterAt = 0;
      this.nextWaterAt = 0;
      this.waterUpdateFps = 0;
      this.waterRevision = 0;
      this.waterParamsKey = '';
      this.logicalWidth = 1;
      this.logicalHeight = 1;
      this.seed = 0x61746e69;
      this.nextDropId = 0;
      this.variant = 'rain';
      this.lensDetail = 1;
      this.bandEnvelope = [0, 0, 0];
      this.lastBandAt = null;
    }

    hash(value) {
      return Math.abs(Math.sin(value * 12.9898 + 78.233) * 43758.5453) % 1;
    }

    random() {
      let seed = this.seed | 0;
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      this.seed = seed >>> 0;
      return this.seed / 4294967296;
    }

    createRunner(size, moving = false, top = false) {
      return {
        id: this.nextDropId++, alpha: 0,
        x: 0.025 + this.random() * 0.95,
        y: top ? -0.16 - this.random() * 0.08 : -0.04 + this.random() * 0.68,
        r: size,
        vx: (this.random() - 0.5) * 4,
        vy: moving ? 20 + this.random() * 48 : 0,
        phase: moving ? 'slip' : 'pinned',
        phaseAge: 0,
        hold: 0.18 + this.random() * 1.7,
        drift: this.random() * Math.PI * 2,
        wobble: 0.7 + this.random() * 0.8,
        lateralPhase: this.random() * Math.PI * 2,
        adhesion: 0.55 + this.random() * 0.9,
        trail: []
      };
    }

    drawNormal(context, x, y, rx, ry, tilt = 0, moving = false, alpha = 1) {
      if (rx < 0.35 || ry < 0.35 || alpha < 0.01) return;
      context.save();
      context.translate(x, y);
      context.rotate(tilt);
      context.globalAlpha = alpha;
      if (moving) {
        context.beginPath();
        context.moveTo(0, -ry);
        context.bezierCurveTo(rx * 0.34, -ry * 0.95, rx * 0.9, -ry * 0.4, rx * 0.82, ry * 0.16);
        context.bezierCurveTo(rx * 0.76, ry * 0.72, rx * 0.38, ry, 0, ry);
        context.bezierCurveTo(-rx * 0.38, ry, -rx * 0.76, ry * 0.72, -rx * 0.82, ry * 0.16);
        context.bezierCurveTo(-rx * 0.9, -ry * 0.4, -rx * 0.34, -ry * 0.95, 0, -ry);
        context.clip();
      }
      context.drawImage(this.normalSprite, -rx, -ry, rx * 2, ry * 2);
      context.restore();
    }

    updateCondensation(time, amount, size, rate, budget) {
      if (time - this.lastStaticAt < 175 && this.staticDrops.length) return;
      this.lastStaticAt = time;
      const target = Math.min(1160, Math.max(0, Math.round(budget * Math.min(1.25, amount))));
      for (let i = 0; i < this.staticDrops.length; i++) {
        const drop = this.staticDrops[i];
        drop.alpha = (drop.alpha ?? 1) + ((i < target ? 1 : 0) - (drop.alpha ?? 1)) * .55;
        if (drop.alpha < .01) continue;
        drop.r += 0.014 * size * rate * (drop.kind === 'large' ? 1.4 : 0.72);
      }
      for (let index = this.staticDrops.length - 1; index >= 0; index -= 1) {
        const drop = this.staticDrops[index];
        if (drop.alpha < .01) continue;
        if (drop.r > 7.4 * size && this.runners.length < 28 && this.random() < 0.18) {
          const runner = this.createRunner(drop.r, this.random() < 0.42);
          runner.x = drop.x;
          runner.y = drop.y;
          this.runners.push(runner);
          this.staticDrops.splice(index, 1);
        }
      }
      const remaining = target - this.staticDrops.length;
      const spawnCount = Math.min(
        Math.max(0, remaining),
        Math.max(4, Math.ceil(remaining * (this.staticDrops.length < target * 0.75 ? 0.48 : 0.03)))
      );
      for (let i = 0; i < spawnCount; i += 1) {
        const roll = this.random();
        const kind = roll < 0.7 ? 'micro' : roll < 0.98 ? 'medium' : 'large';
        const base = kind === 'micro'
          ? 0.58 + Math.pow(this.random(), 1.7) * 1.5
          : kind === 'medium'
            ? 2.1 + Math.pow(this.random(), 1.25) * 4.2
            : 5.4 + this.random() * 4.2;
        let x = this.random();
        let y = this.random();
        if (this.runners.length && this.random() < 0.34) {
          const runner = this.runners[Math.floor(this.random() * this.runners.length)];
          const point = runner.trail[Math.floor(this.random() * Math.max(1, runner.trail.length))] || runner;
          x = Math.max(0.004, Math.min(0.996, point.x + (this.random() - 0.5) * 0.05));
          y = Math.max(0.004, Math.min(0.996, point.y + (this.random() - 0.5) * 0.09));
        } else if (this.random() < 0.44) {
          const lane = Math.floor(this.random() * 9);
          x = Math.max(0.004, Math.min(0.996, 0.04 + this.hash(lane * 17.31 + Math.floor(time / 11000)) * 0.92 + (this.random() - 0.5) * 0.035));
        }
        this.staticDrops.push({
          id: this.nextDropId++, alpha: 0,
          x, y,
          r: base * size,
          kind,
          aspect: 0.76 + this.random() * 0.48,
          tilt: (this.random() - 0.5) * 0.7
        });
      }
      this.staticDirty = true;
    }

    updateRunners(dt, size, rate, trailAmount, low, beat, budget) {
      const minimum = budget < 400 ? 7 : budget < 700 ? 11 : 15;
      const limit = budget < 400 ? 12 : budget < 700 ? 20 : 28;
      while (this.runners.length < minimum) {
        const runner = this.createRunner((11 + Math.pow(this.random(), 0.72) * 18) * size, this.random() < 0.5);
        runner.hold *= 0.25;
        this.runners.push(runner);
      }
      if (this.runners.length < limit && this.random() < dt * 0.17 * rate) {
        this.runners.push(this.createRunner((10 + this.random() * 20) * size, true, true));
      }

      const width = this.logicalWidth;
      const height = this.logicalHeight;
      for (let i = this.runners.length - 1; i >= 0; i -= 1) {
        const a = this.runners[i];
        for (let j = i - 1; j >= 0; j -= 1) {
          const b = this.runners[j];
          const distance = Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);
          if (distance > (a.r + b.r) * 0.68) continue;
          a.r = Math.min(42 * size, Math.sqrt(a.r * a.r + b.r * b.r));
          a.y = Math.max(a.y, b.y);
          a.vy = Math.max(a.vy, b.vy, 16 + a.r);
          a.phase = 'slip';
          a.phaseAge = 0;
          this.runners.splice(j, 1);
          i -= 1;
        }
      }

      for (let i = this.detachedTrails.length - 1; i >= 0; i -= 1) {
        const trail = this.detachedTrails[i];
        for (const point of trail.points) point.age += dt;
        compactTrail(trail.points, trail.life);
        if (!trail.points.length) this.detachedTrails.splice(i, 1);
      }

      for (let index = this.runners.length - 1; index >= 0; index -= 1) {
        const drop = this.runners[index];
        drop.alpha += ((index < limit ? 1 : 0) - drop.alpha) * (1 - Math.exp(-dt * 6));
        if (drop.alpha < .002 && index >= limit) continue;
        drop.phaseAge += dt;
        drop.drift += dt * (0.72 + drop.r * 0.034);
        if (drop.phase === 'pinned' || drop.phase === 'stick') {
          drop.hold -= dt * (0.42 + rate * 0.4 + drop.r * 0.013) / drop.adhesion;
          drop.vy *= Math.pow(0.4, dt * 60);
          if (drop.hold <= 0 || beat > 0.8) {
            drop.phase = 'slip';
            drop.phaseAge = 0;
            drop.vy = Math.max(drop.vy, 13 + drop.r * 1.45);
          }
        } else {
          drop.vy = Math.min(350, drop.vy + dt * (205 + drop.r * 9.4)) * (1 + low * 0.1);
          drop.lateralPhase += dt * (0.35 + drop.wobble * .24);
          drop.vx += (Math.sin(drop.drift * 1.15) * 8 + Math.sin(drop.lateralPhase) * 5) * dt * drop.wobble;
          drop.vx *= Math.pow(0.945, dt * 60);
          drop.y += drop.vy * dt / height;
          drop.x += drop.vx * dt / width;
          if (drop.phase === 'slip' && drop.phaseAge > 0.16) drop.phase = 'run';
          if (drop.phase === 'run' && drop.phaseAge > 0.54 && this.random() < dt * 0.16 / Math.max(0.55, rate)) {
            drop.phase = 'stick';
            drop.phaseAge = 0;
            drop.hold = 0.12 + this.random() * 0.64;
          }
        }
        drop.x = Math.max(0.008, Math.min(0.992, drop.x));
        const trailLife = 1.3 + trailAmount * 1.7;
        for (const point of drop.trail) point.age += dt;
        if (drop.phase === 'run' || drop.phase === 'slip') {
          const last = drop.trail[0];
          if (!last || Math.hypot((drop.x - last.x) * width, (drop.y - last.y) * height) > 2) {
            drop.trail.unshift({ x: drop.x, y: drop.y, r: drop.r, age: 0 });
            for (let staticIndex = this.staticDrops.length - 1; staticIndex >= 0; staticIndex -= 1) {
              const condensation = this.staticDrops[staticIndex];
              const distance = Math.hypot((condensation.x - drop.x) * width, (condensation.y - drop.y) * height);
              if (distance < drop.r * 0.58 + condensation.r * 0.42) {
                drop.r = Math.min(42 * size, Math.sqrt(drop.r * drop.r + condensation.r * condensation.r * 0.36));
                this.staticDrops.splice(staticIndex, 1);
                this.staticDirty = true;
              }
            }
            if (this.staticDrops.length < 1160 && this.random() < 0.31 * trailAmount) {
              const childRadius = drop.r * (0.15 + this.random() * 0.22);
              this.staticDrops.push({
                id: this.nextDropId++, alpha: 0.5,
                x: Math.max(0.003, Math.min(0.997, drop.x + (this.random() - 0.5) * drop.r * 0.8 / width)),
                y: Math.max(0.003, Math.min(0.997, drop.y - drop.r * 0.5 / height)),
                r: childRadius,
                kind: childRadius > 3.2 ? 'medium' : 'micro',
                aspect: 0.76 + this.random() * 0.4,
                tilt: (this.random() - 0.5) * 0.44
              });
              drop.r *= Math.pow(0.982, Math.max(1, dt * 60));
              this.staticDirty = true;
            }
          }
        }
        compactTrail(drop.trail, trailLife, Math.round(24 + trailAmount * 20));
        if (drop.y > 1.1 || drop.r < 1.2) {
          if (drop.trail.length > 2) {
            this.detachedTrails.push({
              // The runner is removed immediately below, so ownership of its
              // compacted trail can move to the detached pool without cloning.
              points: drop.trail,
              r: drop.r,
              life: trailLife
            });
            if (this.detachedTrails.length > 12) this.detachedTrails.shift();
          }
          this.runners.splice(index, 1);
        }
      }
    }

    rebuildStaticMap() {
      const width = this.logicalWidth;
      const height = this.logicalHeight;
      this.staticContext.clearRect(0, 0, width, height);
      for (const drop of this.staticDrops) {
        if (drop.alpha < .002) continue;
        const aspect = Math.max(0.55, drop.aspect || 1);
        this.drawNormal(
          this.staticContext,
          drop.x * width,
          drop.y * height,
          drop.r * aspect,
          drop.r / Math.sqrt(aspect),
          drop.tilt,
          false,
          (drop.kind === 'micro' ? 0.76 : 0.94) * drop.alpha
        );
      }
      this.staticDirty = false;
    }

    updateWaterMap({ time, dt, amount, size, rate, trail, low, beat, budget, interactions = [] }) {
      this.updateCondensation(time, amount, size, rate, budget);
      this.updateRunners(dt, size, rate, trail, low, beat, budget);
      if (this.staticDirty) this.rebuildStaticMap();
      const width = this.logicalWidth;
      const height = this.logicalHeight;
      this.waterContext.clearRect(0, 0, width, height);
      this.waterContext.drawImage(this.staticCanvas, 0, 0);

      for (const detached of this.detachedTrails) {
        for (let i = 0; i < detached.points.length; i += 2) {
          const point = detached.points[i];
          const life = Math.max(0, 1 - point.age / detached.life);
          const radius = Math.max(0.55, point.r * (0.11 + life * 0.13));
          this.drawNormal(this.waterContext, point.x * width, point.y * height, radius * 0.72, radius * 1.3, 0, false, life * 0.56);
        }
      }
      for (const drop of this.runners) {
        if (drop.alpha < .002) continue;
        const trailLife = 1.3 + trail * 1.7;
        for (let i = 1; i < drop.trail.length; i += 2) {
          const point = drop.trail[i];
          const life = Math.max(0, 1 - point.age / trailLife);
          const radius = Math.max(0.55, point.r * (0.1 + life * 0.12));
          this.drawNormal(
            this.waterContext,
            point.x * width,
            point.y * height,
            radius * (0.66 + this.hash(i * 3.7) * 0.24),
            radius * (1.16 + this.hash(i * 5.1) * 0.44),
            (this.hash(i * 8.3) - 0.5) * 0.28,
            false,
            life * 0.62 * drop.alpha
          );
        }
        const speedStretch = Math.min(1, drop.vy / 320);
        const radius = drop.r * (1 + low * 0.08);
        this.drawNormal(
          this.waterContext,
          drop.x * width,
          drop.y * height,
          radius * (1 - speedStretch * 0.12),
          radius * (1.12 + speedStretch * 1.52),
          Math.max(-0.2, Math.min(0.2, drop.vx * 0.008)),
          true,
          0.98 * drop.alpha
        );
      }
      if (this.variant === 'condensation') {
        // Clear only a bounded patch around a real click. A faded radial erase
        // reveals the unblurred cached city without changing any drop identity.
        for (const click of interactions.slice(-4)) {
          if (click.scene !== 'voyage') continue;
          const age = (time - click.born) / 1000; if (age < 0 || age > 2.4) continue;
          const radius = 14 + Math.min(1.6, age) * 18;
          const erase = this.waterContext.createRadialGradient(click.x, click.y, 2, click.x, click.y, radius);
          erase.addColorStop(0, `rgba(0,0,0,${Math.exp(-age * 1.6) * .56})`);
          erase.addColorStop(1, 'rgba(0,0,0,0)');
          this.waterContext.save(); this.waterContext.globalCompositeOperation = 'destination-out';
          this.waterContext.fillStyle = erase; this.waterContext.fillRect(click.x - radius, click.y - radius, radius * 2, radius * 2); this.waterContext.restore();
        }
      }
    }

    applyVisibility() {
      if (!this.canvas) return;
      const visible = this.visibleRequested && this.ready;
      this.canvas.classList.toggle('is-visible', visible);
      this.canvas.style.opacity = visible ? '1' : '0';
      this.canvas.style.visibility = visible ? 'visible' : 'hidden';
    }

    setVisible(visible) {
      this.visibleRequested = Boolean(visible);
      if (!visible) this.suspend();
      this.applyVisibility();
    }

    suspend() {
      this.lastWaterAt = 0; this.nextWaterAt = 0; this.lastBandAt = null;
    }

    releaseGlResources() {
      if (this.gl && !this.gl.isContextLost?.()) {
        for (const buffer of this.buffers) this.gl.deleteBuffer(buffer);
        for (const texture of this.textures || []) this.gl.deleteTexture(texture);
        if (this.vao) this.gl.deleteVertexArray(this.vao);
        if (this.program) this.gl.deleteProgram(this.program);
      }
      this.buffers.length = 0; this.textures = []; this.textureStates = [];
      this.program = this.vao = null; this.ready = false;
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      this.visibleRequested = false; this.suspend();
      this.canvas?.removeEventListener('webglcontextlost', this.handleContextLost, false);
      this.canvas?.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
      this.releaseGlResources();
      this.staticDrops.length = 0; this.runners.length = 0; this.detachedTrails.length = 0;
      this.normalSprite.width = this.normalSprite.height = 1;
      this.staticCanvas.width = this.staticCanvas.height = this.waterCanvas.width = this.waterCanvas.height = 1;
      this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
      this.ready = false; this.applyVisibility();
    }

    inspect() {
      return { ready: this.ready, variant: this.variant, staticDrops: this.staticDrops.length,
        runners: this.runners.length, trails: this.detachedTrails.length, buffers: this.buffers.length,
        textures: this.textures?.length || 0, envelopes: [...this.bandEnvelope], waterRevision: this.waterRevision,
        waterUpdateFps: this.waterUpdateFps, listeners: this.destroyed ? 0 : 2,
        lensDetail: this.lensDetail, maxLensSamples: [3, 5, 7][this.lensDetail],
        finite: [...this.staticDrops, ...this.runners].every(d => [d.x, d.y, d.r].every(Number.isFinite)) };
    }

    resize(width, height, dpr) {
      const safeWidth = Math.max(1, Number(width) || 1);
      const safeHeight = Math.max(1, Number(height) || 1);
      const safeDpr = Math.max(0.25, Number(dpr) || 1);
      this.lastResize = { width: safeWidth, height: safeHeight, dpr: safeDpr };
      const pixelWidth = Math.max(1, Math.floor(safeWidth * safeDpr));
      const pixelHeight = Math.max(1, Math.floor(safeHeight * safeDpr));
      if (!this.canvas) return;
      this.canvas.style.width = `${safeWidth}px`;
      this.canvas.style.height = `${safeHeight}px`;
      if (!this.ready || !this.gl || this.gl.isContextLost?.()) return;
      if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
        this.canvas.width = pixelWidth;
        this.canvas.height = pixelHeight;
      }
      this.logicalWidth = Math.max(2, Math.floor(safeWidth));
      this.logicalHeight = Math.max(2, Math.floor(safeHeight));
      if (this.staticCanvas.width !== this.logicalWidth || this.staticCanvas.height !== this.logicalHeight) {
        this.staticCanvas.width = this.logicalWidth;
        this.staticCanvas.height = this.logicalHeight;
        this.waterCanvas.width = this.logicalWidth;
        this.waterCanvas.height = this.logicalHeight;
        this.staticDirty = true;
        this.lastWaterAt = 0;
        this.nextWaterAt = 0;
        this.waterParamsKey = '';
      }
      this.gl.viewport(0, 0, pixelWidth, pixelHeight);
    }

    upload(unit, source, revision) {
      const gl = this.gl;
      const width = Math.max(0, Number(source?.width) || 0);
      const height = Math.max(0, Number(source?.height) || 0);
      if (!width || !height) return false;
      const state = this.textureStates[unit];
      if (!state) return false;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[unit]);
      const hasRevision = revision !== undefined && revision !== null;
      const sameSize = state.allocated && state.width === width && state.height === height;
      if (sameSize && hasRevision && Object.is(state.revision, revision)) return false;
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      if (!sameSize) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        state.allocated = true;
        state.width = width;
        state.height = height;
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
      }
      state.revision = revision;
      return true;
    }

    render({
      scene, blurred, clarity, intensity, time = performance.now(), dt = 1 / 45,
      amount = 1, size = 1, rate = 1, trail = 1, low = 0, beat = 0, budget = 620,
      mid = 0, high = 0, variant = 'rain', interactions = [],
      lensDetail,
      updateFps = 30, sceneRevision, blurredRevision, waterRevision, revisions
    }) {
      if (!this.ready || !scene || !blurred || this.gl?.isContextLost?.()) return false;
      if (!(intensity > 0) || !(amount > 0)) { this.setVisible(false); return true; }
      this.variant = variant === 'condensation' ? 'condensation' : 'rain';
      this.lensDetail = Number.isInteger(lensDetail)
        ? Math.max(0, Math.min(2, lensDetail))
        : budget < 400 ? 0 : budget < 700 ? 1 : 2;
      const bandDt = this.lastBandAt === null ? 0 : Math.max(0, Math.min(.05, (time - this.lastBandAt) / 1000));
      this.lastBandAt = time;
      for (let i = 0; i < 3; i++) {
        const value = Math.max(0, Math.min(1, [low, mid, high][i] || 0));
        const current = this.bandEnvelope[i];
        this.bandEnvelope[i] += (value - current) * (1 - Math.exp(-bandDt / (value > current ? [.16, .085, .032][i] : [.8, .42, .19][i])));
      }
      const safeUpdateFps = Math.max(25, Math.min(60, Number(updateFps) || 60));
      const paramsKey = [amount, size, rate, trail, budget, this.variant === 'condensation' ? 1 : 0]
        .map((value) => Number(value).toFixed(3))
        .join('|');
      if (paramsKey !== this.waterParamsKey || this.waterUpdateFps !== safeUpdateFps) {
        this.nextWaterAt = 0;
        this.waterUpdateFps = safeUpdateFps;
      }
      if (!this.nextWaterAt) this.nextWaterAt = time;
      const updateInterval = 1000 / safeUpdateFps;
      if (time - this.nextWaterAt > updateInterval * 2.5
        || this.nextWaterAt - time > updateInterval * 2.5) {
        this.nextWaterAt = time;
      }
      const shouldUpdateWater = time + 0.5 >= this.nextWaterAt;
      if (shouldUpdateWater) {
        this.nextWaterAt += updateInterval;
        while (this.nextWaterAt <= time + 0.5) this.nextWaterAt += updateInterval;
        const elapsed = this.lastWaterAt ? (time - this.lastWaterAt) / 1000 : dt;
        this.updateWaterMap({
          time,
          dt: Math.max(1 / 240, Math.min(0.05, elapsed)),
          amount,
          size,
          rate,
          trail,
          low: this.variant === 'condensation' ? 0 : low,
          beat: this.variant === 'condensation' ? 0 : beat,
          budget,
          interactions
        });
        this.lastWaterAt = time;
        this.waterParamsKey = paramsKey;
        this.waterRevision += 1;
      }
      const water = this.waterCanvas;
      const gl = this.gl;
      gl.useProgram(this.program);
      this.upload(0, scene, sceneRevision ?? revisions?.scene);
      if (this.lensDetail > 0) this.upload(1, blurred, blurredRevision ?? revisions?.blurred);
      const externalWaterRevision = waterRevision ?? revisions?.water;
      const effectiveWaterRevision = externalWaterRevision === undefined
        ? this.waterRevision
        : `${externalWaterRevision}:${this.waterRevision}`;
      this.upload(2, water, effectiveWaterRevision);
      gl.uniform1i(this.uniforms.scene, 0);
      gl.uniform1i(this.uniforms.blurred, 1);
      gl.uniform1i(this.uniforms.water, 2);
      gl.uniform2f(this.uniforms.resolution, scene.width, scene.height);
      gl.uniform1f(this.uniforms.clarity, clarity);
      gl.uniform1f(this.uniforms.intensity, intensity);
      gl.uniform1f(this.uniforms.condensation, this.variant === 'condensation' ? 1 : 0);
      gl.uniform3f(this.uniforms.bandLight, ...this.bandEnvelope);
      gl.uniform1i(this.uniforms.lensDetail, this.lensDetail);
      gl.bindVertexArray(this.vao);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
      return true;
    }
  }

  window.RainGlassRenderer = RainGlassRenderer;
})();

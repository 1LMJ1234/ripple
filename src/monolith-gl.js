(() => {
  'use strict';

  const ARCHITECTURE_VERTEX = `#version 300 es
    precision highp float;

    layout(location = 0) in vec3 aPosition;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec3 aOffset;
    layout(location = 3) in vec3 aScale;
    layout(location = 4) in vec4 aMeta;
    layout(location = 5) in vec2 aRotation;

    uniform mat4 uProjection;
    uniform mat4 uView;
    uniform float uTime;
    uniform float uMid;
    uniform float uDepthScale,uReflecting;

    out vec3 vWorld;
    out vec3 vNormal;
    out float vType;
    out float vSeed;
    out float vSide;
    out vec3 vLocal;

    void main() {
      vec3 scale = max(aScale, vec3(0.001));
      vec3 offset = aOffset;
      float isWall = 1.0 - step(0.45, abs(aMeta.x - 1.0));
      // Walls and columns stay rigid. The light moves across the masonry.

      float sculpture = 1.0 - step(0.45, abs(aMeta.x - 5.0));
      float kinetic = sculpture * aMeta.w;
      offset.y += kinetic * sin(uTime * (0.34 + aMeta.y * 0.13) + aMeta.y * 19.0)
        * (0.045 + uMid * 0.16);
      // Recover the rounded-box core and round in world units. Scaling an
      // already rounded cube stretches a wall's corner into a broad pillow.
      float bevel = min(min(scale.x, scale.y), scale.z) * 0.065;
      vec3 core = (aPosition - aNormal * 0.065) / 0.435;
      vec3 local = core * (scale * 0.5 - vec3(bevel)) + aNormal * bevel;
      vec3 normal = normalize(aNormal);
      float kineticAngle = kinetic * (uTime * (0.08 + aMeta.y * 0.055));
      float cosY = cos(aRotation.x + kineticAngle);
      float sinY = sin(aRotation.x + kineticAngle);
      // GLSL matrices are column-major. The previous ordering applied the
      // negative angle and made the vault segments lean away from their arc.
      local.xz = mat2(cosY, sinY, -sinY, cosY) * local.xz;
      normal.xz = mat2(cosY, sinY, -sinY, cosY) * normal.xz;
      float cosZ = cos(aRotation.y);
      float sinZ = sin(aRotation.y);
      local.xy = mat2(cosZ, sinZ, -sinZ, cosZ) * local.xy;
      normal.xy = mat2(cosZ, sinZ, -sinZ, cosZ) * normal.xy;
      vec3 world = offset + local;
      world.z *= uDepthScale;
      normal.z /= max(.5,uDepthScale);
      vWorld = world;
      vNormal = normalize(normal);
      vType = aMeta.x;
      vSeed = aMeta.y;
      vSide = aMeta.z;
      vLocal = aPosition;
      gl_Position = uProjection * uView * vec4(world, 1.0);
      if(uReflecting>.5&&(abs(aMeta.x-2.)<.1||abs(aMeta.x-4.)<.1))gl_Position=vec4(2.,2.,2.,1.);
    }
  `;

  const ARCHITECTURE_FRAGMENT = `#version 300 es
    precision highp float;

    uniform float uTime;
    uniform float uSkylight;
    uniform vec3 uSunPath;
    uniform float uCrest;
    uniform vec4 uStory;
    uniform vec3 uGroove;
    uniform float uLow;
    uniform float uMid;
    uniform float uHigh;
    uniform float uBeat;
    uniform float uIntensity;
    uniform float uDetail;
    uniform float uVariant;
    uniform vec3 uCamera;
    uniform vec3 uCold;
    uniform vec3 uAccent;
    uniform vec3 uDeep;
    uniform vec4 uRipple;

    in vec3 vWorld;
    in vec3 vNormal;
    in float vType;
    in float vSeed;
    in float vSide;
    in vec3 vLocal;

    out vec4 outColor;

    float typeMask(float type) {
      return 1.0 - step(0.45, abs(vType - type));
    }

    float hash21(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float seam(float value) {
      float distanceToEdge = abs(fract(value) - 0.5);
      float antialias = max(fwidth(value) * 0.92, 0.0025);
      return smoothstep(0.452 - antialias, 0.492 + antialias, distanceToEdge);
    }

    ${window.Sanctum.shader}
    void main() {
      vec3 normal = normalize(vNormal);
      vec3 viewDirection = normalize(uCamera - vWorld);
      if(abs(uVariant-1.)<.1){
        outColor=vec4(hall(normal,viewDirection,length(uCamera-vWorld)),1.);
        return;
      }
      vec3 lightDirection = normalize(vec3(-0.38, 0.88, 0.28));
      vec3 halfDirection = normalize(lightDirection + viewDirection);

      float floorMask = typeMask(2.0);
      float guideMask = typeMask(4.0);
      float wallMask = typeMask(1.0);
      float lintelMask = typeMask(3.0);
      float artMask = typeMask(6.0);
      float topSurface = smoothstep(0.56, 0.96, normal.y);
      float sideSurface = 1.0 - abs(normal.y);

      float variation = hash21(vec2(vSeed * 31.1, floor(vWorld.z * 0.14)));
      vec3 obsidian = mix(uDeep, uDeep + vec3(0.018, 0.026, 0.042), variation);
      obsidian *= 0.72 + floorMask * 0.16 + lintelMask * 0.08;
      float sanctumMask = step(0.5, uVariant) * (1.0 - step(1.5, uVariant));
      float abyssMask = step(1.5, uVariant);
      float museumMask = step(2.5, uVariant);
      obsidian += uCold * (0.026 + variation * 0.018) * sanctumMask;
      obsidian += mix(uDeep, uAccent, 0.45) * (0.018 + variation * 0.012) * abyssMask;
      obsidian += mix(uCold, uAccent, 0.18) * (0.032 + variation * 0.014) * museumMask;

      float diffuse = max(dot(normal, lightDirection), 0.0);
      float ceilingPool = exp(-pow((vWorld.x + 5.0) * 0.073, 2.0));
      float skylight = diffuse * (0.11 + topSurface * 0.23) * (0.55 + ceilingPool * 0.45);
      // The floor, rough stone and polished exhibits share the light rig,
      // but have different reflection widths and grazing response.
      float sculptureSurface = typeMask(5.0);
      float roughness = mix(0.72, 0.29, clamp(floorMask + sculptureSurface * 0.85, 0.0, 1.0));
      float specular = pow(max(dot(normal, halfDirection), 0.0), mix(48.0, 108.0, 1.0 - roughness));
      float fresnel = 0.045 + 0.955 * pow(1.0 - max(dot(normal, viewDirection), 0.0), 5.0);
      float areaLight = pow(max(dot(normal, normalize(vec3(0.35,0.85,-0.26) + viewDirection)), 0.0), 12.0);
      float grazing = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.6);
      float edge = grazing * (0.07 + sideSurface * 0.15);

      // The roof openings admit broad pools of indirect light. Local
      // material and face normals determine which edges catch the sky.
      float opening = smoothstep(-.6,.92,cos(vWorld.z*.39+.28*sin(vWorld.x*.8)));
      float columnMask = typeMask(0.0) * sideSurface;
      float sideWash = .19+.81*opening;
      float wallWash = wallMask*sideWash*(.026+.22*sideSurface)*uMid;
      float ceilingLine = lintelMask*topSurface*(.025+.10*uHigh);
      float reflected = floorMask*topSurface*sideWash*(.024+.185*uLow)
        *(.28+.72*pow(grazing,.45))*(1.+.52*uSkylight);
      float indirect = (wallMask+.6*columnMask)*(.025+.13*uSkylight)
        *(.36+.64*opening)*smoothstep(-4.5,5.0,vWorld.y);

      float detailStrength = clamp(uDetail, 0.0, 1.8);
      float floorJoint = floorMask * topSurface * max(
        seam(vWorld.x * 0.16 + vSeed * 0.7),
        seam(vWorld.z * 0.105 + vSeed * 0.3)
      );
      float wallJoint = wallMask * sideSurface * max(
        seam(vWorld.y * 0.145 + vSeed),
        seam(vWorld.z * 0.092 + vSeed * 1.7)
      );
      float sculptureMask = typeMask(5.0);
      float fluting = columnMask * pow(
        0.5 + 0.5 * sin((vLocal.x + vLocal.z) * 31.0 + vSeed * 18.0),
        7.0
      );
      float craftLine = (floorJoint * 0.42 + wallJoint * 0.31 + fluting * 0.13) * detailStrength;

      float ripple = 0.0;
      if (uRipple.z >= 0.0) {
        float radius = uRipple.z * 10.7;
        float distanceToRing = abs(length(vWorld.xz - uRipple.xy) - radius);
        float ringWidth = 0.16 + radius * 0.018;
        float ring = 1.0 - smoothstep(ringWidth, ringWidth * 2.7, distanceToRing);
        float fade = exp(-uRipple.z * 0.86) * uRipple.w;
        ripple = ring * fade * topSurface * (floorMask + guideMask * 0.35);
      }

      vec3 color = obsidian;
      color += mix(uCold,vec3(.97,.83,.66),.34) * (skylight + specular * 0.30);
      float bounce = max(0.0,dot(normal,normalize(vec3(.56,.18,-.65))));
      color += uCold*(edge*.48+bounce*.035);
      color += mix(uCold, uAccent, 0.08) * areaLight * fresnel * (floorMask * 0.18 + sculptureSurface * 0.16);
      color *= 1.0 - floorMask * (1.0 - smoothstep(5.5, 9.0, abs(vWorld.x))) * 0.018;
      color += uAccent * (reflected + wallWash + ceilingLine) + uCold * indirect;
      color += mix(uCold, uAccent, 0.32) * ripple * 0.72;
      color += guideMask * uCold * (0.055 + uLow * 0.14 + opening * 0.045);
      color += uCold * craftLine * (0.036 + uHigh * 0.115);
      color *= 1.0 - (floorJoint + wallJoint) * 0.028 * detailStrength;

      vec2 grainPoint = vWorld.xz * 11.0 + vec2(vWorld.y * 4.0, vSeed * 29.0);
      float grainVisibility = 1.0 - smoothstep(0.35, 1.2, max(fwidth(grainPoint.x), fwidth(grainPoint.y)));
      float stoneGrain = (hash21(floor(grainPoint)) - 0.5) * grainVisibility;
      color += mix(uCold, uAccent, variation) * stoneGrain * 0.0045 * detailStrength
        * (1.0 - sculptureMask);
      float contactShadow = (columnMask + wallMask + sculptureMask)
        * (1.0 - smoothstep(-4.5, -2.2, vWorld.y));
      float baseJoint = floorMask * exp(-abs(abs(vWorld.x)-12.5)*.46);
      color *= 1.0 - clamp(contactShadow*.26+baseJoint*.13,0.0,.34);
      if (artMask > 0.5) {
        vec2 engravingPoint = vLocal.xy * vec2(1.05, 0.82);
        engravingPoint.x += sin(vLocal.y * 9.0 + vSeed * 8.0) * 0.045;
        float engravingRadius = length(engravingPoint);
        float contour = 1.0 - smoothstep(0.014, 0.036,
          abs(engravingRadius - 0.28 - sin(vLocal.x * 13.0 + vSeed * 7.0) * 0.018));
        float innerWash = 1.0 - smoothstep(0.06, 0.32, engravingRadius);
        vec3 artBase = mix(uDeep * 0.82, uCold * 0.13 + uDeep * 0.75,
          clamp(vLocal.y + 0.5, 0.0, 1.0));
        color = artBase + mix(uCold, uAccent, 0.36)
          * (contour * (0.12 + uHigh * 0.08) + innerWash * 0.025);
      }
      float kineticSheen = sculptureMask * museumMask
        * (0.07 + diffuse * 0.16 + specular * 0.54 + uMid * 0.09);
      color += mix(uCold, uAccent, 0.36) * kineticSheen;
      if (uRipple.z >= 0.0) {
        float artResponse = exp(-uRipple.z * 1.16) * uRipple.w * sculptureMask * museumMask;
        color += mix(uCold, uAccent, 0.52) * artResponse * (0.15 + uHigh * 0.24);
      }

      float causticA = sin(vWorld.x * 0.34 + uTime * 1.18 + sin(vWorld.z * 0.17));
      float causticB = sin(vWorld.z * 0.29 - uTime * 0.82 + sin(vWorld.x * 0.21));
      float caustic = pow(max(0.0, causticA * causticB), 4.0)
        * (0.028 + uHigh * 0.08) * abyssMask * detailStrength;
      color += mix(uCold, uAccent, 0.34) * caustic * (topSurface * 0.7 + sideSurface * 0.3);

      float highSheen = smoothstep(0.22, 0.78, uHigh) * specular * 0.13;
      color += uCold * highSheen;
      color *= 0.72 + uIntensity * 0.28;

      float distanceFromCamera = length(uCamera - vWorld);
      float fog = smoothstep(46.0, 112.0, distanceFromCamera);
      vec3 fogColor = mix(uDeep * 0.46, vec3(0.011, 0.017, 0.028), 0.65);
      fogColor += museumMask * mix(uDeep, uCold, 0.14) * 0.075;
      color = mix(color, fogColor, fog * 0.82);
      color = color / (color + vec3(0.92));
      color = pow(max(color, vec3(0.0)), vec3(0.9));
      outColor = vec4(color, 1.0);
    }
  `;

  const SPARK_VERTEX = `#version 300 es
    precision highp float;

    layout(location = 0) in vec3 aPosition;
    layout(location = 1) in float aSeed;

    uniform mat4 uProjection;
    uniform mat4 uView;
    uniform float uTime;
    uniform float uHigh;
    uniform float uBeat;
    uniform float uIntensity;
    uniform float uDpr;
    uniform float uVariant;

    uniform float uDepthScale;
    uniform vec3 uSunPath, uGroove;
    uniform vec4 uStory;
    uniform float uCrest;
    ${window.Sanctum.shafts}
    out float vAlpha;
    out float vTemperature;
    out float vVariant;

    void main() {
      float activity = smoothstep(0.09, 0.64, uHigh + uBeat * 0.34);
      float flicker = pow(max(0.0, sin(uTime * (.36 + aSeed * .57) + aSeed * 47.0)), 3.0);
      float threshold = 0.34 + aSeed * 0.28;
      float gate = smoothstep(threshold - 0.14, threshold + 0.14, activity + flicker * 0.42);
      vec3 position = aPosition;
      float sanctumMask = step(0.5, uVariant) * (1.0 - step(1.5, uVariant));
      float abyssMask = step(1.5, uVariant) * (1.0 - step(2.5, uVariant));
      float museumMask = step(2.5, uVariant);
      position.y += sin(uTime * 1.7 + aSeed * 29.0) * 0.025 * activity;
      position.x += sanctumMask * sin(uTime * 0.17 + aSeed * 31.0) * 0.18;
      position.y += abyssMask * sin(uTime * 0.34 + aSeed * 23.0) * (0.12 + activity * 0.22);
      position.x += museumMask * sin(uTime * 0.21 + aSeed * 37.0) * 0.32;
      position.z += museumMask * cos(uTime * 0.16 + aSeed * 19.0) * 0.24;
      position.y+=sanctumMask*.29*sin(uTime*.43+aSeed*93.);
      float direct=0.,east=0.;
      if(sanctumMask>.5){
        // Particles move in world space. They catch different colours as
        // they pass through the window projections, never a screen overlay.
        position.x+=.43*sin(uTime*.29+aSeed*74.)+.53*uGroove.y;
        position.y+=.25*uGroove.x*cos(19.*aSeed);
        position.z+=.24*cos(uTime*.38+aSeed*99.);
        vec2 west=position.yz+westLight()*(position.x+17.6);
        vec2 other=position.yz+eastLight()*(17.6-position.x);
        west-=vec2(3.17,1.4);other-=vec2(3.17,1.4);
        west.y=mod(west.y+4.1,8.2)-4.1;
        other.y=mod(other.y+4.1,8.2)-4.1;
        direct=exp(-dot(west,west)*.54)*(.23+.81*uCrest);
        east=exp(-dot(other,other)*.54)*smoothstep(.08,.84,uCrest);
      }
      position.z*=uDepthScale;
      vec4 clip = uProjection * uView * vec4(position, 1.0);
      gl_Position = clip;
      float perspectiveScale = clamp(82.0 / max(16.0, clip.w), 0.62, 1.7);
      float variantScale = 1.0 + sanctumMask * 0.28 + abyssMask * 0.44 + museumMask * 0.18;
      gl_PointSize = (0.75 + flicker * 2.15 + uBeat * 0.55) * uDpr * perspectiveScale * variantScale;
      vAlpha = gate * activity * (0.2 + flicker * 0.8) * uIntensity;
      vTemperature = aSeed;
      if(sanctumMask>.5){
        float lit=min(1.,direct+east);
        float sheen=.59+.41*cos(uTime*.64+72.*aSeed+uGroove.z*.57);
        gl_PointSize=(1.7+1.31*sheen+1.67*lit)*uDpr*clamp(13./max(5.,clip.w),.62,2.);
        vAlpha=(.032+lit*(.43+sheen*.53))*uIntensity;
        vTemperature=east/(.0001+direct+east);
      }
      vVariant = uVariant;
    }
  `;

  const SPARK_FRAGMENT = `#version 300 es
    precision highp float;

    uniform vec3 uColor;
    in float vAlpha;
    in float vTemperature;
    in float vVariant;
    out vec4 outColor;

    void main() {
      vec2 point = gl_PointCoord * 2.0 - 1.0;
      float radius = dot(point, point);
      if (radius > 1.0 || vAlpha < 0.004) discard;
      float abyssMask = step(1.5, vVariant) * (1.0 - step(2.5, vVariant));
      float museumMask = step(2.5, vVariant);
      float core = exp(-radius * 7.5);
      float membrane = exp(-pow((sqrt(radius) - 0.68) * 8.5, 2.0));
      core = mix(core, membrane * 0.58 + core * 0.24, abyssMask);
      float diamond = exp(-(abs(point.x) + abs(point.y)) * 5.5);
      core = mix(core, diamond, museumMask);
      float halo = (1.0 - smoothstep(0.08, 1.0, radius)) * 0.22;
      vec3 color = mix(uColor, vec3(0.76, 0.9, 1.0), vTemperature * 0.32);
      if(abs(vVariant-1.)<.5)color=mix(vec3(1.,.79,.43),vec3(.62,.87,1.),vTemperature);
      outColor = vec4(color, (core + halo) * vAlpha);
    }
  `;

  const QUALITY_PROFILES = [
    { pairs: 8, sparks: 18, internalFps: 30 },
    { pairs: 12, sparks: 34, internalFps: 45 },
    { pairs: 16, sparks: 56, internalFps: 60 }
  ];

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || 'Monolith shader compilation failed';
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  function createProgram(gl, vertexSource, fragmentSource) {
    const program = gl.createProgram();
    const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) || 'Monolith shader link failed';
      gl.deleteProgram(program);
      throw new Error(message);
    }
    return program;
  }

  function perspective(fovRadians, aspect, near, far) {
    const out = new Float32Array(16);
    const f = 1 / Math.tan(fovRadians / 2);
    out[0] = f / Math.max(0.001, aspect);
    out[5] = f;
    out[10] = (far + near) / (near - far);
    out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
    return out;
  }

  function normalize(vector) {
    const length = Math.hypot(vector[0], vector[1], vector[2]) || 1;
    return vector.map((value) => value / length);
  }

  function cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function lookAt(eye, center) {
    const z = normalize([eye[0] - center[0], eye[1] - center[1], eye[2] - center[2]]);
    const x = normalize(cross([0, 1, 0], z));
    const y = cross(z, x);
    const out = new Float32Array(16);
    out[0] = x[0]; out[1] = y[0]; out[2] = z[0];
    out[4] = x[1]; out[5] = y[1]; out[6] = z[1];
    out[8] = x[2]; out[9] = y[2]; out[10] = z[2];
    out[12] = -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]);
    out[13] = -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]);
    out[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
    out[15] = 1;
    return out;
  }

  function roundedBoxGeometry(bevel = .065, qualityLevel = 1) {
    const positions = [];
    const normals = [];
    const indices = [];
    const inner = .5 - bevel;
    const shoulder = .5 - bevel * .42;
    // The bevel is represented in the mesh, not faked by a screen-space edge.
    // ECO keeps the corner profile; higher tiers refine the shoulder while
    // reusing the same instanced draw call and material.
    const coordinates = qualityLevel === 0
      ? [-.5, -inner, inner, .5]
      : qualityLevel === 1
        ? [-.5, -shoulder, -inner, inner, shoulder, .5]
        : [-.5, -shoulder, -inner, 0, inner, shoulder, .5];
    const faces = [
      { axis: 2, sign: 1, u: 0, v: 1 },
      { axis: 2, sign: -1, u: 0, v: 1 },
      { axis: 0, sign: 1, u: 2, v: 1 },
      { axis: 0, sign: -1, u: 2, v: 1 },
      { axis: 1, sign: 1, u: 0, v: 2 },
      { axis: 1, sign: -1, u: 0, v: 2 }
    ];
    for (const face of faces) {
      const offset = positions.length / 3;
      for (const v of coordinates) {
        for (const u of coordinates) {
          const point = [0, 0, 0];
          point[face.axis] = face.sign * .5;
          point[face.u] = u;
          point[face.v] = v;
          const core = point.map((value) => Math.max(-inner, Math.min(inner, value)));
          const direction = point.map((value, index) => value - core[index]);
          const length = Math.hypot(...direction) || 1;
          const normal = direction.map((value) => value / length);
          positions.push(
            core[0] + normal[0] * bevel,
            core[1] + normal[1] * bevel,
            core[2] + normal[2] * bevel
          );
          normals.push(...normal);
        }
      }
      const side = coordinates.length;
      for (let row = 0; row < side - 1; row += 1) {
        for (let column = 0; column < side - 1; column += 1) {
          const a = offset + row * side + column;
          const b = a + 1;
          const c = a + side;
          const d = c + 1;
          if (face.sign * (face.axis === 2 ? 1 : -1) > 0) indices.push(a, b, d, a, d, c);
          else indices.push(a, d, b, a, c, d);
        }
      }
    }
    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      indices: new Uint16Array(indices)
    };
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, Number(value) || 0));
  }

  function averageRange(values, start, end) {
    const safeEnd = Math.min(Number(values?.length) || 0, end);
    if (safeEnd <= start) return 0;
    let sum = 0;
    for (let index = start; index < safeEnd; index += 1) sum += clamp(values[index], 0, 1);
    return sum / (safeEnd - start);
  }

  function deterministic(index, salt = 0) {
    return Math.abs(Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453) % 1;
  }

  const colorVectorCache = new Map();

  function colorVector(value, fallback) {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) {
      const numbers = [...value].slice(0, 3).map((channel) => Number(channel) || 0);
      const scale = numbers.some((channel) => channel > 1) ? 255 : 1;
      return new Float32Array([
        clamp(numbers[0] / scale, 0, 1),
        clamp(numbers[1] / scale, 0, 1),
        clamp(numbers[2] / scale, 0, 1)
      ]);
    }
    const text = typeof value === 'string' ? value.trim() : fallback;
    const match = /^#?([0-9a-f]{6})$/i.exec(text || '');
    const hex = (match?.[1] || fallback.replace('#', '')).toLowerCase();
    if (colorVectorCache.has(hex)) return colorVectorCache.get(hex);
    const vector = new Float32Array([
      parseInt(hex.slice(0, 2), 16) / 255,
      parseInt(hex.slice(2, 4), 16) / 255,
      parseInt(hex.slice(4, 6), 16) / 255
    ]);
    colorVectorCache.set(hex, vector);
    return vector;
  }

  class MonolithAtriumRenderer {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.options = options;
      this.contextOptions = {
        alpha: true,
        antialias: options.antialias !== false,
        depth: true,
        powerPreference: 'high-performance',
        premultipliedAlpha: false
      };
      this.gl = canvas?.getContext('webgl2', this.contextOptions);
      this.ready = false;
      this.destroyed = false;
      this.visible = true;
      this.lastResize = null;
      this.lastRenderAt = 0;
      this.hasFrame = false;
      this.qualityLevel = 1;
      this.sceneQuality = -1;
      this.sceneVariant = 'monolith';
      this.instanceCount = 0;
      this.sparkCount = 0;
      this.corridorDepth = 96;
      this.smoothedLow = 0;
      this.smoothedMid = 0;
      this.smoothedHigh = 0;
      this.mirror=null;
      this.viewState=null;
      this.ripple = { x: 0, z: 0, born: -1, strength: 0 };

      this.handleContextLost = (event) => {
        event.preventDefault();
        this.mirror=null;
        this.viewState=null;
        this.ready = false;
        this.hasFrame = false;
        this.lastRenderAt = 0;
        if (this.canvas && this.visible) this.canvas.style.opacity = '0';
      };
      this.handleContextRestored = () => {
        if (this.destroyed) return;
        this.gl = this.canvas?.getContext('webgl2', this.contextOptions) || this.gl;
        this.initializeGl();
      };
      this.handlePointerDown = (event) => {
        if (event.button !== undefined && event.button !== 0) return;
        const bounds = this.canvas?.getBoundingClientRect();
        if (!bounds?.width || !bounds?.height) return;
        this.triggerRipple(
          (event.clientX - bounds.left) / bounds.width,
          (event.clientY - bounds.top) / bounds.height,
          1
        );
      };

      this.canvas?.addEventListener('webglcontextlost', this.handleContextLost, false);
      this.canvas?.addEventListener('webglcontextrestored', this.handleContextRestored, false);
      if (options.interactive !== false) {
        this.canvas?.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
      }
      if (this.gl) this.initializeGl();
    }

    initializeGl() {
      if (this.destroyed || !this.gl || this.gl.isContextLost?.()) return;
      this.ready = false;
      this.hasFrame = false;
      try {
        const gl = this.gl;
        this.architectureProgram = createProgram(gl, ARCHITECTURE_VERTEX, ARCHITECTURE_FRAGMENT);
        this.sparkProgram = createProgram(gl, SPARK_VERTEX, SPARK_FRAGMENT);
        this.setupGeometry();
        this.cacheUniforms();
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        this.sceneQuality = -1;
        this.rebuildScene(this.qualityLevel);
        this.ready = true;
        if (this.lastResize) {
          this.resize(this.lastResize.width, this.lastResize.height, this.lastResize.dpr);
        } else if (this.canvas) {
          gl.viewport(0, 0, Math.max(1, this.canvas.width), Math.max(1, this.canvas.height));
        }
        this.setVisible(this.visible);
      } catch (error) {
        this.ready = false;
        console.error('Monolith WebGL initialization failed:', error);
      }
    }

    setupGeometry() {
      const gl = this.gl;
      const geometry = roundedBoxGeometry(.065, this.qualityLevel);
      this.meshQuality = this.qualityLevel;
      this.architectureVao = gl.createVertexArray();
      gl.bindVertexArray(this.architectureVao);

      this.positionBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, geometry.positions, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      this.normalBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.normalBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, geometry.normals, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

      this.indexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);
      this.indexCount = geometry.indices.length;

      this.instanceBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, 12 * 4, gl.DYNAMIC_DRAW);
      const stride = 12 * 4;
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribDivisor(2, 1);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 3 * 4);
      gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, 6 * 4);
      gl.vertexAttribDivisor(4, 1);
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 2, gl.FLOAT, false, stride, 10 * 4);
      gl.vertexAttribDivisor(5, 1);
      gl.bindVertexArray(null);

      this.sparkVao = gl.createVertexArray();
      gl.bindVertexArray(this.sparkVao);
      this.sparkBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, 4 * 4, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 4 * 4, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 4 * 4, 3 * 4);
      gl.bindVertexArray(null);
    }

    cacheUniforms() {
      const gl = this.gl;
      const architectureNames = [
        'uProjection', 'uView', 'uTime', 'uSkylight', 'uSunPath', 'uCrest', 'uStory', 'uGroove', 'uLow', 'uMid', 'uHigh', 'uBeat',
        'uIntensity', 'uDetail', 'uVariant', 'uCamera', 'uCold', 'uAccent', 'uDeep', 'uRipple',
        'uDepthScale','uReflecting','uPolish','uMirror','uViewport'
      ];
      const sparkNames = [
        'uProjection', 'uView', 'uTime', 'uHigh', 'uBeat', 'uIntensity', 'uDpr', 'uVariant', 'uColor','uDepthScale','uGroove','uStory','uCrest','uSunPath'
      ];
      this.architectureUniforms = {};
      this.sparkUniforms = {};
      for (const name of architectureNames) {
        this.architectureUniforms[name] = gl.getUniformLocation(this.architectureProgram, name);
      }
      for (const name of sparkNames) {
        this.sparkUniforms[name] = gl.getUniformLocation(this.sparkProgram, name);
      }
    }

    rebuildScene(level, variant = this.sceneVariant) {
      if (!this.gl || this.gl.isContextLost?.()) return;
      if (this.meshQuality !== level && this.architectureVao) {
        const gl = this.gl;
        const geometry = roundedBoxGeometry(.065, level);
        gl.bindVertexArray(this.architectureVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, geometry.positions, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.normalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, geometry.normals, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        this.indexCount = geometry.indices.length;
        this.meshQuality = level;
      }
      const profile = QUALITY_PROFILES[level] || QUALITY_PROFILES[1];
      const sceneVariant = ['monolith', 'sanctum', 'abyss', 'museum'].includes(variant) ? variant : 'monolith';
      const instances = [];
      const sparks = [];
      const nearZ = 5.5;
      const spacing = sceneVariant === 'sanctum' ? 8.2 : sceneVariant === 'abyss' ? 8.8 : sceneVariant === 'museum' ? 9.2 : 7.4;
      const depth = spacing * (profile.pairs + 1) + (sceneVariant === 'abyss' ? 30 : sceneVariant === 'museum' ? 27 : 23);
      const centerZ = nearZ - depth * 0.5;
      this.corridorDepth = depth;
      this.sceneVariant = sceneVariant;

      const addInstance = (x, y, z, sx, sy, sz, type, seed, side = 0, rotationY = 0, rotationZ = 0, motion = 0) => {
        instances.push(x, y, z, sx, sy, sz, type, seed, side, motion, rotationY, rotationZ);
      };

      if (sceneVariant === 'monolith') {
        addInstance(0, -4.65, centerZ, 35, .72, depth, 2, .13);
        addInstance(0, 14.15, centerZ, 35, .52, depth, 2, .81);
        addInstance(0, 4.6, nearZ - depth - .8, 35, 18.2, 1.1, 1, .41);
        addInstance(-3.6, -4.23, centerZ, .085, .035, depth * .98, 4, .24);
        addInstance(3.6, -4.23, centerZ, .085, .035, depth * .98, 4, .72);
        for (let index = 0; index < profile.pairs; index += 1) {
          const z = nearZ - index * spacing;
          const seed = deterministic(index, 1.7);
          const height = 10.8 + seed * 5.8 + (index % 3 === 0 ? 1.4 : 0);
          const width = 1.55 + deterministic(index, 4.1) * .38;
          const depthScale = 1.72 + deterministic(index, 8.3) * .55;
          for (const side of [-1, 1]) {
            const x = side * 11.7;
            addInstance(x, -3.91, z, width * 1.7, .7, depthScale * 1.45, 3, seed + .03, side);
            addInstance(x, -3.52 + height * .5, z, width, height, depthScale, 0, seed + (side > 0 ? .17 : 0), side);
            addInstance(x, -3.12 + height, z, width * 1.65, .68, depthScale * 1.4, 3, seed + .21, side);
            addInstance(side * 16.45, 2.2, z, .82, 12.75, 5.8, 1, deterministic(index, side * 5.2), side);
            if (index % 3 === 1) {
              const innerHeight = 7.4 + seed * 3.2;
              addInstance(side * 7.2, -4.02, z - 1.8, 1.2, .46, 1.5, 3, seed + .3, side);
              addInstance(side * 7.2, -3.79 + innerHeight * .5, z - 1.8, .72, innerHeight, 1.02, 0, seed + .37, side);
              addInstance(side * 7.2, -3.48 + innerHeight, z - 1.8, 1.18, .52, 1.45, 3, seed + .4, side);
            }
          }
          if (index % 2 === 0) {
            addInstance(0, 10.75, z - 1.1, 27.2, .54, 1.06, 3, seed + .52);
            addInstance(0, 12.15, z - 1.1, 21.8, .24, .72, 4, seed + .58);
          }
          if (index % 2 === 0) addInstance(0, 13.78, z - 2.15, 3.1, .075, 2.7, 4, seed + .68);
        }
      } else if (sceneVariant === 'sanctum') {
        window.Sanctum.build(addInstance,level);
        this.corridorDepth=nearZ-window.Sanctum.apse;
      } else if (sceneVariant === 'museum') {
        addInstance(0, -4.72, centerZ, 43, .66, depth, 2, .11);
        addInstance(0, 13.9, centerZ, 43, .42, depth, 2, .84);
        addInstance(0, 4.1, nearZ - depth - 1.1, 43, 18.4, 1.05, 1, .43);
        addInstance(-5.25, -4.27, centerZ, .085, .035, depth * .97, 4, .31);
        addInstance(5.25, -4.27, centerZ, .085, .035, depth * .97, 4, .69);
        for (let index = 0; index < profile.pairs; index += 1) {
          const z = nearZ - index * spacing;
          const seed = deterministic(index, 10.6);
          for (const side of [-1, 1]) {
            const x = side * 12.4;
            addInstance(side * 17.25, 2.8, z, .58, 14.7, 5.2, 1, seed + .03, side);
            addInstance(x, -3.98, z, 3.2, .58, 3.25, 3, seed + .08, side);
            addInstance(x, -1.55, z, 1.22, 4.35, 1.34, 0, seed + .18, side);
            addInstance(x, .78, z, 3.0, .34, 2.9, 3, seed + .27, side);
            addInstance(x, 5.15, z, .24, 8.2, 2.65, 4, seed + .34, side);
            // A thin inset and crown turn the repeated columns into a
            // three-part architectural profile without a second mesh pass.
            if (level > 0 || index % 2 === 0) {
              addInstance(x, -3.52, z - .72, 1.48, .11, 1.72, 4, seed + .35, side);
              addInstance(x, 1.03, z - .72, 2.1, .11, 1.72, 4, seed + .37, side);
            }
            if (index % 2 === 1) {
              const frameX = side * 8.35;
              addInstance(frameX, 2.4, z - 1.18, 3.78, 7.75, .16, 6, seed + .4, side);
              addInstance(frameX - 1.98, 2.4, z - 1.1, .27, 8.4, .48, 3, seed + .41, side);
              addInstance(frameX + 1.98, 2.4, z - 1.1, .27, 8.4, .48, 3, seed + .43, side);
              addInstance(frameX, 6.5, z - 1.1, 4.2, .28, .5, 3, seed + .46, side);
              addInstance(frameX, -1.7, z - 1.1, 4.2, .28, .5, 3, seed + .5, side);
              addInstance(frameX, -2.03, z - 1.1, 4.55, .13, .6, 4, seed + .52, side);
            }
          }
          if (index % 2 === 0) {
            addInstance(0, 12.95, z - .8, 22.4, .18, 1.05, 4, seed + .58);
            addInstance(0, 11.85, z - .8, 7.2, .12, 1.45, 5, seed + .63, 0, seed * .42, 0, .34);
          }
          if (index % 3 === 1) {
            const sculptureY = -.42 + seed * .8;
            addInstance(0, -4.18, z - 1.5, 6.8, .28, 5.4, 2, seed + .7);
            addInstance(0, sculptureY, z - 1.5, 6.6, .2, .72, 5, seed + .73, 0, seed * 2.4, .18, .92);
            addInstance(0, sculptureY + 1.05, z - 1.5, 5.1, .18, .64, 5, seed + .78, 0, -seed * 1.8, -.22, 1.08);
            addInstance(0, sculptureY + 2.05, z - 1.5, 3.7, .16, .58, 5, seed + .82, 0, seed * 3.1, .31, 1.2);
          }
        }
        const centerpieceZ = nearZ - depth * .58;
        addInstance(0, -4.1, centerpieceZ, 11.4, .34, 8.6, 2, .86);
        for (let blade = 0; blade < 7; blade += 1) {
          const angle = blade / 7 * Math.PI * 2;
          const radius = 1.5 + (blade % 3) * .72;
          addInstance(
            Math.cos(angle) * radius,
            -.45 + blade * .72,
            centerpieceZ + Math.sin(angle) * radius,
            7.8 - blade * .52,
            .18 + (blade % 2) * .06,
            .58,
            5,
            .88 + blade * .014,
            0,
            angle,
            (blade % 2 ? -.18 : .22),
            .86 + blade * .05
          );
        }
      } else {
        addInstance(0, -4.82, centerZ, 42, .78, depth, 2, .1);
        addInstance(0, 3.5, nearZ - depth - 1.4, 42, 18, 1.2, 1, .42);
        addInstance(0, -4.34, centerZ, .12, .045, depth * .96, 4, .67);
        for (let index = 0; index < profile.pairs; index += 1) {
          const z = nearZ - index * spacing;
          const seed = deterministic(index, 6.4);
          const ruinLean = (deterministic(index, 9.8) - .5) * .13;
          const height = 7.2 + seed * 10.5;
          for (const side of [-1, 1]) {
            const x = side * (9.3 + deterministic(index, side * 2.1) * 4.3);
            addInstance(x, -4.04, z, 2.8, .68, 2.6, 3, seed + .02, side, 0, ruinLean * side);
            addInstance(x, -3.7 + height * .5, z, 1.45, height, 1.55, 0, seed + .2, side, 0, ruinLean * side);
            if (index % 3 !== 1) addInstance(x, -3.3 + height, z, 2.48, .62, 2.35, 3, seed + .34, side, 0, ruinLean * side);
            if (index % 2 === 0) {
              addInstance(side * 17.4, -.7 + seed * 4.2, z + 1.4, 4.4, 7.8 + seed * 3.8, 3.1, 1, seed + .51, side, (seed - .5) * .18, ruinLean * .5);
            }
          }
          if (index % 3 === 0) addInstance(0, -4.24, z + 1.0, 12 + seed * 8, .18, 4.8, 2, seed + .62, 0, (seed - .5) * .24);
        }
        const portalZ = nearZ - depth * .68;
        addInstance(-5.8, 2.2, portalZ, 2.1, 13.2, 2.3, 0, .74, -1);
        addInstance(5.8, 2.2, portalZ, 2.1, 13.2, 2.3, 0, .77, 1);
        addInstance(0, 8.55, portalZ, 13.6, 1.35, 2.55, 3, .81);
        addInstance(0, -3.98, portalZ + .4, 9.6, .16, 2.8, 4, .87);
      }

      const dust=sceneVariant==='sanctum';
      const count=dust?profile.sparks*9:profile.sparks;
      for (let index = 0; index < count; index += 1) {
        const pair = index % (sceneVariant==='sanctum'?8:profile.pairs);
        const side = index % 2 ? 1 : -1;
        const seed = deterministic(index, 12.4 + (sceneVariant === 'abyss' ? 4.2 : sceneVariant === 'sanctum' ? 2.1 : sceneVariant === 'museum' ? 6.7 : 0));
        const z = nearZ - pair * spacing + (deterministic(index, 2.2) - .5) * 2.2;
        const xRange = sceneVariant === 'sanctum' ? 9.6 : sceneVariant === 'abyss' ? 13.8 : sceneVariant === 'museum' ? 12.2 : 12.8;
        const x = side * xRange * (sceneVariant==='sanctum'?deterministic(index,7.9):.72+deterministic(index,7.9)*.28);
        const yBase = sceneVariant === 'sanctum' ? -1.6 : sceneVariant === 'museum' ? -2.1 : -2.8;
        const yRange = sceneVariant === 'sanctum' ? 14.8 : sceneVariant === 'abyss' ? 12.5 : sceneVariant === 'museum' ? 13.8 : 8.4;
        const y = yBase + deterministic(index, 5.6) * yRange;
        if(dust){
          // Sample the first four bays on either side, including the
          // volumes between the beams so the grains enter and leave them.
          const reach=17.6-Math.abs(x);
          const layer=1.4-8.2*(Math.floor(index/2)%4);
          sparks.push(x,3.17-.32*reach+(deterministic(index,5.6)-.5)*5.6,
            layer+side*.23*reach+(deterministic(index,2.2)-.5)*5.4,seed);
        }else sparks.push(x, y, z, seed);
      }

      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(instances), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sparks), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      this.instanceCount = instances.length / 12;
      this.sparkCount = sparks.length / 4;
      this.sceneQuality = level;
      this.qualityLevel = level;
    }

    setVisible(visible) {
      this.visible = Boolean(visible);
      if (!this.canvas) return;
      this.canvas.style.opacity = this.visible && this.ready ? '1' : '0';
    }

    resize(width, height, dpr = 1) {
      const safeWidth = Math.max(1, Number(width) || 1);
      const safeHeight = Math.max(1, Number(height) || 1);
      const safeDpr = Math.max(.25, Number(dpr) || 1);
      this.lastResize = { width: safeWidth, height: safeHeight, dpr: safeDpr };
      if (!this.canvas) return;
      this.canvas.style.width = `${safeWidth}px`;
      this.canvas.style.height = `${safeHeight}px`;
      if (!this.ready || !this.gl || this.gl.isContextLost?.()) return;
      const pixelWidth = Math.max(1, Math.floor(safeWidth * safeDpr));
      const pixelHeight = Math.max(1, Math.floor(safeHeight * safeDpr));
      if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
        this.canvas.width = pixelWidth;
        this.canvas.height = pixelHeight;
        this.hasFrame = false;
      }
      this.gl.viewport(0, 0, pixelWidth, pixelHeight);
    }

    triggerRipple(normalizedX = .5, normalizedY = .72, strength = 1) {
      const x = clamp(normalizedX, 0, 1);
      const y = clamp(normalizedY, 0, 1);
      if(this.sceneVariant==='sanctum'&&this.viewState){
        const {view,projection,eye,depth}=this.viewState;
        const [px,pz]=window.Sanctum.floorPoint(x,y,view,projection,eye,depth);
        this.triggerRippleWorld(px,pz,strength);
        return;
      }
      const nearZ = 6;
      const z = nearZ - (1 - y) * this.corridorDepth * .9;
      const perspectiveWidth = 4.5 + Math.pow(y, .72) * 10.5;
      this.ripple.x = (x * 2 - 1) * perspectiveWidth;
      this.ripple.z = z;
      this.ripple.born = performance.now();
      this.ripple.strength = clamp(strength, .05, 1.6);
    }

    triggerRippleWorld(x = 0, z = 0, strength = 1) {
      this.ripple.x = Number(x) || 0;
      this.ripple.z = Number(z) || 0;
      this.ripple.born = performance.now();
      this.ripple.strength = clamp(strength, .05, 1.6);
    }

    render(params = {}) {
      if (!this.ready || this.destroyed || !this.gl || this.gl.isContextLost?.()) return false;
      const now = Number.isFinite(params.time) ? params.time : performance.now();
      if (this.lastRenderAt && now < this.lastRenderAt) {
        this.lastRenderAt = 0;
        this.hasFrame = false;
      }
      const qualityLevel = Math.round(clamp(params.qualityLevel ?? this.qualityLevel, 0, 2));
      const variant = ['monolith', 'sanctum', 'abyss', 'museum'].includes(params.variant)
        ? params.variant
        : 'monolith';
      if (qualityLevel !== this.sceneQuality || variant !== this.sceneVariant) {
        this.rebuildScene(qualityLevel, variant);
        this.hasFrame = false;
      }
      const profile = QUALITY_PROFILES[qualityLevel];
      const requestedFps = Number(params.internalFps) || profile.internalFps;
      const internalFps = clamp(requestedFps, 20, 60);
      const interval = 1000 / internalFps;
      if (!params.force && this.hasFrame && now - this.lastRenderAt < interval - 1) return true;

      // This renderer may skip host frames at ECO/Balanced quality. Integrate
      // using the elapsed time since its own last draw, not the host frame's
      // delta, or camera/audio motion slows whenever internal FPS is capped.
      const rawDt = this.lastRenderAt ? (now - this.lastRenderAt) / 1000 : 1 / internalFps;
      const dt = rawDt===0?0:clamp(rawDt, 1 / 240, .05);
      this.lastRenderAt = now;
      const bands = params.bands || [];
      const targetLow = clamp(params.low ?? averageRange(bands, 0, 3), 0, 1);
      const targetMid = clamp(params.mid ?? averageRange(bands, 2, 6), 0, 1);
      const targetHigh = clamp(params.high ?? averageRange(bands, 5, 8), 0, 1);
      const lowSmoothing = 1 - Math.exp(-dt * 4.2);
      const midSmoothing = 1 - Math.exp(-dt * 5.2);
      const highSmoothing = 1 - Math.exp(-dt * 8.4);
      this.smoothedLow += (targetLow - this.smoothedLow) * lowSmoothing;
      this.smoothedMid += (targetMid - this.smoothedMid) * midSmoothing;
      this.smoothedHigh += (targetHigh - this.smoothedHigh) * highSmoothing;

      const beat = clamp(params.beat ?? params.beatFlash, 0, 1);
      const intensity = clamp(params.intensity ?? 1, 0, 1.5);
      const pace = clamp(params.pace ?? 1, 0, 1.8);
      const detail = clamp(params.detail ?? 1, 0, 1.8);
      // Integrate speed instead of multiplying absolute time: live tuning and
      // changing bass energy must never teleport sculptures or travelling light.
      const motionStep = (params.paused||params.comfortMotion?0:dt) * (.58 + pace * .42);
      this.sunPath??=new Float32Array(3);
      if(params.comfortMotion||params.musicOff)this.sunPath.fill(0);
      else if(motionStep>0){
        this.sunPath[0]+=motionStep*this.smoothedLow*.62;
        this.sunPath[1]+=motionStep*this.smoothedMid*.91;
        this.sunPath[2]+=motionStep*this.smoothedHigh*1.27;
      }
      this.motionTime = (this.motionTime || 0) + motionStep;
      const architecturalTime = this.motionTime;
      const seconds = architecturalTime;
      const width = Math.max(1, this.canvas.width);
      const height = Math.max(1, this.canvas.height);
      const drift = params.comfortMotion ? 0 : pace;
      const variantCode = variant === 'sanctum' ? 1 : variant === 'abyss' ? 2 : variant === 'museum' ? 3 : 0;
      const desiredCamera = variant === 'sanctum'
        ? [
            -3.06 + Math.sin(seconds * .042) * .41 * drift,
            -1.38 + Math.sin(seconds * .072) * .11 * drift,
            13.66 - .94*Math.sin(seconds*.14)*drift
          ]
        : variant === 'abyss'
          ? [
              Math.sin(seconds * .036) * 1.05 * drift,
              1.75 + Math.sin(seconds * .058) * .3 * drift,
              22.4
            ]
          : variant === 'museum'
            ? [
                Math.sin(seconds * .047) * .76 * drift,
                2.75 + Math.sin(seconds * .066) * .2 * drift,
                21.8
              ]
            : [
              Math.sin(seconds * .055) * .72 * drift,
              4.6 + Math.sin(seconds * .09) * .12 * drift,
              20.5
            ];
      const desiredTarget = variant === 'sanctum'
        ? [1.71, 4.74, -Math.min(50, this.corridorDepth * .5)]
        : variant === 'abyss'
          ? [0, .35, -Math.min(52, this.corridorDepth * .48)]
          : variant === 'museum'
            ? [0, 2.35, -Math.min(50, this.corridorDepth * .49)]
            : [0, .35, -Math.min(43, this.corridorDepth * .46)];
      const cameraEase = 1 - Math.exp(-dt * 4.8);
      if (!this.cameraPosition) this.cameraPosition = desiredCamera.slice();
      if (!this.cameraTarget) this.cameraTarget = desiredTarget.slice();
      for (let axis = 0; axis < 3; axis += 1) {
        this.cameraPosition[axis] += (desiredCamera[axis] - this.cameraPosition[axis]) * cameraEase;
        this.cameraTarget[axis] += (desiredTarget[axis] - this.cameraTarget[axis]) * cameraEase;
      }
      const camera = this.cameraPosition;
      const target = this.cameraTarget;
      const fov = variant === 'sanctum' ? 60 : variant === 'abyss' ? 62 : variant === 'museum' ? 58 : 57;
      const projection = perspective(fov * Math.PI / 180, width / height, .1, 190);
      const view = lookAt(camera, target);
      const depth=variant==='sanctum'?clamp(.47+.47*(params.depth??1.12),.72,1.32):1;
      this.viewState={view,projection,eye:camera,depth};
      const rippleAge = this.ripple.born >= 0 ? Math.max(0, (performance.now() - this.ripple.born) / 1000) : -1;
      if (rippleAge > 3.35) {
        this.ripple.born = -1;
        this.ripple.strength = 0;
      }

      const colors = params.colors || {};
      const cold = colorVector(colors.cold ?? colors.highlight, '#9ab8e8');
      const accent = colorVector(colors.accent, '#688fca');
      const deep = colorVector(colors.deep ?? colors.background, '#060910');
      const gl = this.gl;

      gl.viewport(0, 0, width, height);
      gl.clearColor(deep[0] * .52, deep[1] * .58, deep[2] * .68, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.useProgram(this.architectureProgram);
      gl.bindVertexArray(this.architectureVao);
      const uniforms = this.architectureUniforms;
      gl.uniformMatrix4fv(uniforms.uProjection, false, projection);
      gl.uniformMatrix4fv(uniforms.uView, false, view);
      gl.uniform1f(uniforms.uTime, architecturalTime);
      gl.uniform3fv(uniforms.uSunPath,this.sunPath);
      const story=params.musicOff||params.comfortMotion?null:params.story;
      const g=params.musicOff||params.comfortMotion?null:params.groove;
      gl.uniform3f(uniforms.uGroove,g?.low||0,g?.mid||0,g?.high||0);
      gl.uniform4f(uniforms.uStory,story?.lead||0,story?.travel||0,story?.encore||0,story?.wake||0);
      gl.uniform1f(uniforms.uCrest,params.musicOff||params.comfortMotion?0:clamp(params.crest||0,0,1));
      gl.uniform1f(uniforms.uSkylight, clamp(params.music?.swell||0,0,1));
      gl.uniform1f(uniforms.uLow, this.smoothedLow);
      gl.uniform1f(uniforms.uMid, this.smoothedMid);
      gl.uniform1f(uniforms.uHigh, this.smoothedHigh);
      gl.uniform1f(uniforms.uBeat, beat);
      gl.uniform1f(uniforms.uIntensity, intensity);
      gl.uniform1f(uniforms.uDetail, detail);
      gl.uniform1f(uniforms.uVariant, variantCode);
      gl.uniform3fv(uniforms.uCamera, camera);
      gl.uniform3fv(uniforms.uCold, cold);
      gl.uniform3fv(uniforms.uAccent, accent);
      gl.uniform3fv(uniforms.uDeep, deep);
      gl.uniform4f(
        uniforms.uRipple,
        this.ripple.x,
        this.ripple.z,
        this.ripple.born >= 0 ? rippleAge : -1,
        this.ripple.strength
      );
      gl.uniform1f(uniforms.uDepthScale,depth);
      gl.uniform1f(uniforms.uReflecting,0);
      gl.uniform2f(uniforms.uViewport,width,height);
      const mirror=variant==='sanctum'&&qualityLevel>0;
      gl.uniform1f(uniforms.uPolish,mirror?1:0);
      gl.uniform1i(uniforms.uMirror,0);
      const timer = typeof window !== 'undefined' && window.SceneGpuTiming;
      const query = timer ? timer.begin(gl, '场景建筑网格') : null;
      try {
        const render=()=>gl.drawElementsInstanced(gl.TRIANGLES,this.indexCount,gl.UNSIGNED_SHORT,0,this.instanceCount);
        if(mirror){
          if(!this.mirror)this.mirror=new window.Sanctum.Floor(gl);
          this.mirror.draw({width,height,view,camera,uniforms,quality:qualityLevel,render});
        }else if(this.mirror){
          this.mirror.destroy();this.mirror=null;
        }
        render();
      }
      finally { if (query) timer.end(query); }
      gl.bindVertexArray(null);

      if (this.sparkCount && intensity > .01) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        gl.useProgram(this.sparkProgram);
        gl.bindVertexArray(this.sparkVao);
        const sparkUniforms = this.sparkUniforms;
        gl.uniformMatrix4fv(sparkUniforms.uProjection, false, projection);
        gl.uniformMatrix4fv(sparkUniforms.uView, false, view);
        gl.uniform1f(sparkUniforms.uTime, architecturalTime);
        gl.uniform3fv(sparkUniforms.uSunPath,this.sunPath);
        gl.uniform3f(sparkUniforms.uGroove,g?.low||0,g?.mid||0,g?.high||0);
        gl.uniform4f(sparkUniforms.uStory,story?.lead||0,story?.travel||0,story?.encore||0,story?.wake||0);
        gl.uniform1f(sparkUniforms.uCrest,params.musicOff||params.comfortMotion?0:clamp(params.crest||0,0,1));
        gl.uniform1f(sparkUniforms.uHigh, this.smoothedHigh);
        gl.uniform1f(sparkUniforms.uBeat, beat);
        gl.uniform1f(sparkUniforms.uIntensity, intensity);
        gl.uniform1f(sparkUniforms.uDpr, this.lastResize?.dpr || 1);
        gl.uniform1f(sparkUniforms.uVariant, variantCode);
        gl.uniform1f(sparkUniforms.uDepthScale,depth);
        gl.uniform3fv(sparkUniforms.uColor, cold);
        gl.drawArrays(gl.POINTS, 0, this.sparkCount);
        gl.bindVertexArray(null);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      this.hasFrame = true;
      return true;
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      this.ready = false;
      this.hasFrame = false;
      if (this.canvas) this.canvas.style.opacity = '0';
      this.canvas?.removeEventListener('webglcontextlost', this.handleContextLost, false);
      this.canvas?.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
      this.canvas?.removeEventListener('pointerdown', this.handlePointerDown);
      const gl = this.gl;
      if (gl && !gl.isContextLost?.()) {
        this.mirror?.destroy();this.mirror=null;
        if (this.architectureVao) gl.deleteVertexArray(this.architectureVao);
        if (this.sparkVao) gl.deleteVertexArray(this.sparkVao);
        for (const buffer of [
          this.positionBuffer, this.normalBuffer, this.indexBuffer,
          this.instanceBuffer, this.sparkBuffer
        ]) {
          if (buffer) gl.deleteBuffer(buffer);
        }
        if (this.architectureProgram) gl.deleteProgram(this.architectureProgram);
        if (this.sparkProgram) gl.deleteProgram(this.sparkProgram);
      }
      this.architectureVao = null;
      this.sparkVao = null;
      this.architectureProgram = null;
      this.sparkProgram = null;
      this.gl = null;
    }
  }

  window.MonolithAtriumRenderer = MonolithAtriumRenderer;
})();

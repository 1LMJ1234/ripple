(() => {
  'use strict';

  const VERTEX_SHADER = `#version 300 es
    precision highp float;

    layout(location = 0) in vec3 aPosition;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec2 aUv;
    layout(location = 3) in float aCellIndex;

    uniform mat4 uProjection;
    uniform mat4 uView;
    uniform int uGridSize;
    uniform float uTime;
    uniform float uIdleWave;
    uniform float uAudioIntensity;
    uniform float uResponseRange;
    uniform float uCellFill;
    uniform float uSubBass;
    uniform float uBass;
    uniform float uLowMid;
    uniform float uMid;
    uniform float uHighMid;
    uniform float uTreble;
    uniform float uEnergy;
    uniform float uSmoothness;
    uniform float uDensity;
    uniform vec4 uRipples[6];

    out vec2 vUv;
    out vec3 vNormal;
    out float vElevation;
    out float vDistance;
    out float vRelativeY;
    out float vPeak;
    out float vRipple;
    out float vMeteorRipple;
    out float vRandom;
    out float vZone;
    out vec3 vBandWeights;
    out float vBandActivity;
    out vec3 vContours;
    out float vDepthDelta;

    float hash21(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453123);
    }

    float valueNoise(vec2 p) {
      vec2 cell = floor(p);
      vec2 local = fract(p);
      local = local * local * (3.0 - 2.0 * local);
      float a = hash21(cell);
      float b = hash21(cell + vec2(1.0, 0.0));
      float c = hash21(cell + vec2(0.0, 1.0));
      float d = hash21(cell + vec2(1.0, 1.0));
      return mix(mix(a, b, local.x), mix(c, d, local.x), local.y) * 2.0 - 1.0;
    }

    float instanceRandom(int instanceId) {
      uint value = uint(instanceId) + 0x9e3779b9u;
      value ^= value >> 16;
      value *= 0x7feb352du;
      value ^= value >> 15;
      value *= 0x846ca68bu;
      value ^= value >> 16;
      return float(value & 0x00ffffffu) / 16777215.0;
    }

    float easeLift(float raw, float maxHeight) {
      float x = clamp(raw, 0.0, 1.0);
      float eased = 1.0 - pow(1.0 - x, 2.0);
      float bounce = 4.0 * x * (1.0 - x) * x * x * 0.35;
      return (eased + bounce) * maxHeight;
    }

    float flowLift(float raw, float maxHeight) {
      float x = clamp(raw, 0.0, 1.0);
      return (pow(x, 0.75) + 4.0 * x * (1.0 - x) * 0.12) * maxHeight;
    }

    void main() {
      float side = float(uGridSize);
      float index = aCellIndex;
      float gx = mod(index, side);
      float gz = floor(index / side);
      float spacing = 168.0 / side;
      vec2 gridCenter = vec2((side - 1.0) * 0.5);
      vec2 pos2D = (vec2(gx, gz) - gridCenter) * spacing;
      float centerDist = length(pos2D);
      float rnd = instanceRandom(int(aCellIndex));
      float range = uResponseRange;
      float radius01 = centerDist / 84.0;
      float normalizedRadius = radius01 / max(0.45, range);
      float globalFalloff = 1.0 - smoothstep(0.86, 0.995, normalizedRadius);
      float polarAngle = atan(pos2D.y, pos2D.x);
      // Sonic Topography mapping — three stable spatial homes. The crossfades are
      // wide enough to avoid visible seams, but narrow enough that a listener
      // can read the low core, mid current and high shoreline at a glance.
      float lowRegion = 1.0 - smoothstep(0.28, 0.42, normalizedRadius);
      float midRegion = smoothstep(0.27, 0.38, normalizedRadius)
        * (1.0 - smoothstep(0.62, 0.72, normalizedRadius));
      float highRegion = smoothstep(0.59, 0.70, normalizedRadius)
        * (1.0 - smoothstep(0.90, 0.995, normalizedRadius));
      float regionTotal = max(0.001, lowRegion + midRegion + highRegion);
      vBandWeights = vec3(lowRegion, midRegion, highRegion) / regionTotal;

      // Four coherent fields replace per-cell spikes.  This is one noise call
      // cheaper than the previous terrain and gives neighbouring pillars a
      // shared envelope, which prevents a single column from towering alone.
      float macroNoise = valueNoise(pos2D * 0.034 + vec2(uTime * 0.010, -uTime * 0.008));
      float flowNoise = valueNoise(pos2D * 0.074 + vec2(-uTime * 0.030, uTime * 0.022));
      float detailNoise = valueNoise(pos2D * 0.154 + vec2(uTime * 0.048, -uTime * 0.036));
      float grainNoise = valueNoise(pos2D * 0.29);
      float macro01 = macroNoise * 0.5 + 0.5;
      float flow01 = flowNoise * 0.5 + 0.5;
      // Keep the historical cellNoise marker for diagnostics while sharing
      // the coherent detail field instead of paying for a fifth noise sample.
      float cellNoise = detailNoise;
      float detail01 = cellNoise * 0.5 + 0.5;
      float grain01 = grainNoise * 0.5 + 0.5;

      float spiralPhase = polarAngle * 2.04 - normalizedRadius * 13.4
        + macroNoise * 0.68 + uTime * 0.070;
      float spiralWave = cos(spiralPhase) * 0.5 + 0.5;
      float spiralShoulder = smoothstep(0.16, 0.84, spiralWave);
      float spiralCrest = smoothstep(0.58, 0.95, spiralWave);
      float ringPhase = normalizedRadius * 21.2 - polarAngle * 0.52
        + macroNoise * 0.72 - uTime * 0.11;
      float ringWave = cos(ringPhase) * 0.5 + 0.5;
      float ringShoulder = smoothstep(0.30, 0.86, ringWave);
      float ringCrest = smoothstep(0.68, 0.965, ringWave);

      float regionBed = clamp(lowRegion + midRegion * 0.92 + highRegion * 0.76, 0.0, 1.0);
      float microTerrain = 0.48 + macroNoise * 0.23 + flowNoise * 0.14
        + grainNoise * 0.055 + (rnd - 0.5) * 0.018;
      float idleBreath = sin(uTime * 0.40 + normalizedRadius * 5.0 - polarAngle) * 0.5 + 0.5;
      float idleSurface = mix(microTerrain, microTerrain * 0.74 + idleBreath * 0.26,
        clamp(uSmoothness * 0.58, 0.0, 0.58));
      float idleElevation = (0.055 + max(0.0, idleSurface) * 0.18
        + spiralShoulder * 0.075 + ringShoulder * 0.045) * regionBed * globalFalloff;

      // LOW — a heavy central mesa.  It has the greatest travel, the broadest
      // neighbourhood and the slowest motion; quantisation is intentionally
      // coarse so an entire mass lands together instead of sprouting needles.
      float lowEnergy = clamp(uSubBass * 0.68 + uBass * 0.42, 0.0, 1.0);
      float lowMass = smoothstep(0.20, 0.78,
        macro01 * 0.54 + spiralShoulder * 0.34 + flow01 * 0.12);
      float lowCrown = smoothstep(0.48, 0.90,
        macro01 * 0.48 + spiralCrest * 0.36 + flow01 * 0.16);
      float lowPillarCluster = smoothstep(0.47, 0.82,
        detail01 * 0.42 + grain01 * 0.22 + spiralCrest * 0.36);
      float lowMotion = 0.94 + sin(uTime * 0.66 + macroNoise * 1.2) * 0.06;
      float lowShape = 0.24 + lowMass * 0.29 + spiralShoulder * 0.18
        + lowCrown * 0.19 + lowPillarCluster * 0.30;
      float lowNeighbour = 0.92 + flowNoise * 0.045 + grainNoise * 0.022;
      float lowRaw = pow(lowEnergy, 0.54) * 9.00 * lowRegion * lowShape
        * lowMotion * lowNeighbour;
      float lowStepped = floor(max(0.0, lowRaw) * 5.0 + 0.5) / 5.0;
      float lowLift = mix(lowStepped, lowRaw, uSmoothness * 0.16);
      lowLift = min(lowLift, 7.60 * lowRegion);

      // MID — a travelling spiral current.  It is narrower and quicker than
      // the core, with repeated coherent ridges rather than blocky terraces.
      float midEnergy = clamp(uLowMid * 0.36 + uMid * 0.72, 0.0, 1.0);
      float diagonalWave = sin(dot(pos2D, vec2(0.083, 0.047))
        - uTime * 0.92 + flowNoise * 1.35) * 0.5 + 0.5;
      float travellingRidge = smoothstep(0.52, 0.91,
        diagonalWave * 0.46 + spiralWave * 0.38 + detail01 * 0.16);
      float midCurrent = 0.12 + spiralShoulder * 0.18 + spiralCrest * 0.31
        + travellingRidge * 0.48 + ringShoulder * 0.08;
      float midNeighbour = 0.90 + flowNoise * 0.055 + detailNoise * 0.028;
      float midRaw = pow(midEnergy, 0.70) * 6.35 * midRegion * midCurrent * midNeighbour;
      float midStepped = floor(max(0.0, midRaw) * 8.0 + 0.5) / 8.0;
      float midLift = mix(midStepped, midRaw, uSmoothness * 0.24);
      midLift = min(midLift, 5.20 * midRegion);

      // HIGH — a dense, fast perimeter crown.  The cells are deliberately
      // shorter than both other bands, so sparkle comes from cadence and
      // density rather than a few implausibly tall spikes.
      float highEnergy = clamp(uHighMid * 0.44 + uTreble * 0.70, 0.0, 1.0);
      float highSector = sin(polarAngle * 11.0 + normalizedRadius * 17.0
        - uTime * 4.6 + detailNoise * 1.7) * 0.5 + 0.5;
      float highPattern = highSector * 0.42 + ringWave * 0.28
        + detail01 * 0.18 + grain01 * 0.12;
      float highThreshold = mix(0.68, 0.52, clamp(uDensity, 0.0, 1.0));
      float highCluster = smoothstep(highThreshold - 0.18, highThreshold + 0.18, highPattern);
      float highShimmer = 0.76
        + (sin(uTime * 7.2 + flowNoise * 6.0 + polarAngle * 6.0) * 0.5 + 0.5) * 0.24;
      float highShape = 0.075 + highCluster * 0.46 + ringCrest * 0.28
        + ringShoulder * 0.12;
      float highNeighbour = 0.91 + detailNoise * 0.04 + (rnd - 0.5) * 0.025;
      float highRaw = pow(highEnergy, 0.86) * 4.10 * highRegion
        * highShape * highShimmer * highNeighbour;
      float highStepped = floor(max(0.0, highRaw) * 11.0 + 0.5) / 11.0;
      float highLift = mix(highStepped, highRaw, uSmoothness * 0.12);
      highLift = min(highLift, 3.10 * highRegion);

      vPeak = clamp(max(max(lowLift / 7.60, midLift / 5.20), highLift / 3.10), 0.0, 1.0);

      float impact = clamp(uEnergy, 0.0, 1.0);
      float regionalAccent = lowRegion * lowEnergy * (0.09 + lowMass * 0.13)
        + midRegion * midEnergy * (spiralCrest * 0.16 + travellingRidge * 0.12)
        + highRegion * highEnergy * highCluster * 0.13;
      float audioElevation = (lowLift + midLift + highLift) * uAudioIntensity * globalFalloff;
      audioElevation += impact * regionalAccent * 0.54 * globalFalloff;
      vBandActivity = clamp(
        (lowLift / 7.60 + midLift / 5.20 + highLift / 3.10) * 0.48,
        0.0, 1.0
      );

      float ambient = (microTerrain * 0.12 + spiralShoulder * 0.075
        + ringShoulder * 0.045)
        * uIdleWave * regionBed * globalFalloff;

      float rippleElevation = 0.0;
      float rippleLight = 0.0;
      float meteorRippleLight = 0.0;
      for (int rippleIndex = 0; rippleIndex < 6; rippleIndex++) {
        vec4 ripple = uRipples[rippleIndex];
        if (ripple.z >= 0.0 && abs(ripple.w) > 0.0) {
          float meteorRipple = step(ripple.w, 0.0);
          float rippleStrength = clamp(abs(ripple.w), 0.0, 1.0);
          float distanceFromOrigin = length(pos2D - ripple.xy);
          // The existing four-float interface carries no explicit band id, so
          // infer it from the trigger origin selected by spawnCyberRipple().
          float sourceRadius = length(ripple.xy) / 84.0;
          float sourceLow = 1.0 - smoothstep(0.22, 0.34, sourceRadius);
          float sourceHigh = smoothstep(0.58, 0.69, sourceRadius);
          float sourceMid = max(0.0, 1.0 - sourceLow - sourceHigh);
          vec3 sourceBand = meteorRipple > 0.5
            ? vec3(0.18, 0.38, 0.44)
            : vec3(sourceLow, sourceMid, sourceHigh);
          float waveSpeed = dot(sourceBand, vec3(20.5, 24.5, 28.5));
          float waveRadius = ripple.z * mix(waveSpeed, 26.0, meteorRipple);
          float delta = distanceFromOrigin - waveRadius;
          float sigma = dot(sourceBand, vec3(6.8, 5.25, 3.9));
          sigma = mix(sigma, 4.6, meteorRipple);
          // A travelling wave spreads while its distance damping lowers the
          // crest. Keep broadening bounded by the renderer's 3.45 s lifetime.
          sigma *= 1.0 + min(max(ripple.z, 0.0), 3.45) * 0.18;
          float lightSigma = sigma * 0.62;
          float crest = exp(-(delta * delta) / (2.0 * sigma * sigma));
          float lightCrest = exp(-(delta * delta) / (2.0 * lightSigma * lightSigma));
          float troughOffset = sigma * 0.66;
          float wakeOffset = sigma * 1.58;
          float trailingTrough = exp(-((delta + troughOffset) * (delta + troughOffset))
            / (1.35 * sigma * sigma));
          float softWake = exp(-((delta + wakeOffset) * (delta + wakeOffset))
            / (2.6 * sigma * sigma));
          float seaWave = crest - trailingTrough * 0.28 + softWake * 0.18;
          float fadeDistance = dot(sourceBand, vec3(90.0, 77.0, 65.0));
          fadeDistance = mix(fadeDistance, 72.0, meteorRipple);
          float fade = exp(-waveRadius / fadeDistance)
            * smoothstep(0.0, 0.075, ripple.z) * globalFalloff;
          float amplitude = dot(sourceBand, vec3(0.62, 0.48, 0.34));
          amplitude = mix(amplitude, 0.46, meteorRipple);
          float pulse = seaWave * fade * rippleStrength;
          float lightPulse = (lightCrest + softWake * 0.20) * fade * rippleStrength;
          rippleElevation += pulse * amplitude;
          rippleLight += lightPulse * (1.0 - meteorRipple);
          meteorRippleLight += lightPulse * meteorRipple;
        }
      }

      // A slow relief remains visible in a quiet passage. The moving contour
      // follows a coherent band of cells, without changing their spectrum bin.
      float raised = smoothstep(.21,.91,spiralWave)*(.7+.3*flow01);
      float rim = exp(-abs(ringWave-.782)*11.);
      // Anchor the polished contour to the relief. Only pointer input
      // sends a wave across the disc.
      float incoming = cos(16.5*normalizedRadius+macroNoise*.67);
      float scan = smoothstep(.91,.999,incoming);
      float rest = (.13+.87*uIdleWave)*globalFalloff*regionBed;
      float relief = (raised*1.84+ringCrest*.41+scan*.23)*rest;
      vContours = vec3(raised,rim,scan)*globalFalloff;
      float rawElevation = max(0.0, idleElevation + relief + ambient + audioElevation + rippleElevation);
      // A soft knee keeps impact while guaranteeing that even stacked band and
      // ripple energy cannot produce an isolated skyscraper.
      float elevation = rawElevation <= 4.8
        ? rawElevation
        : 4.8 + (1.0 - exp(-(rawElevation - 4.8) * 0.56)) * 3.15;
      float y01 = aPosition.y + 0.5;
      float totalHeight = 1.0 + elevation;
      vec3 worldPosition = vec3(
        pos2D.x + aPosition.x * spacing * uCellFill,
        aPosition.y > 0.0 ? totalHeight - (0.5 - aPosition.y) * min(totalHeight, spacing * uCellFill) : 0.0,
        pos2D.y + aPosition.z * spacing * uCellFill
      );

      vUv = aUv;
      vNormal = aNormal;
      vElevation = elevation;
      vDistance = centerDist;
      vRelativeY = y01;
      vRipple = clamp(sqrt(rippleLight), 0.0, 1.0);
      vMeteorRipple = clamp(sqrt(meteorRippleLight), 0.0, 1.0);
      vRandom = rnd;
      vZone = smoothstep(0.28, 0.8, radius01);
      vec4 viewPosition = uView * vec4(worldPosition, 1.0);
      float focusDepth = -uView[3].z;
      vDepthDelta = abs(-viewPosition.z - focusDepth);
      vec4 clipPosition = uProjection * viewPosition;
      // Keep the whole disc below the lyric focus area, matching the low,
      // horizon-heavy composition of the reference instead of filling the
      // entire player with foreground blocks.
      clipPosition.y -= clipPosition.w * 0.078;
      gl_Position = clipPosition;
    }
  `;

  const FRAGMENT_SHADER = `#version 300 es
    precision highp float;

    uniform vec3 uBaseColor1;
    uniform vec3 uBaseColor2;
    uniform vec3 uCoolCore;
    uniform vec3 uCoolEdge;
    uniform vec3 uWarmCore;
    uniform vec3 uWarmEdge;
    uniform vec3 uRippleColor;
    uniform vec3 uPeakColor;
    uniform float uWarmth;
    uniform float uBrightness;
    uniform float uSharpness;
    uniform float uPresence;
    uniform float uBrilliance;
    uniform float uAir;
    uniform float uGlowIntensity;

    in vec2 vUv;
    in vec3 vNormal;
    in float vElevation;
    in float vDistance;
    in float vRelativeY;
    in float vPeak;
    in float vRipple;
    in float vMeteorRipple;
    in float vRandom;
    in float vZone;
    in vec3 vBandWeights;
    in float vBandActivity;
    in vec3 vContours;
    in float vDepthDelta;
    out vec4 outColor;

    void main() {
      bool isTop = vNormal.y > 0.5;
      float normElevation = clamp(vElevation / 7.60, 0.0, 1.0);
      float radialFog = smoothstep(42.0, 81.0, vDistance);
      float depthSoftness = smoothstep(26.0, 78.0, vDepthDelta);
      float warmBlend = smoothstep(0.0, 1.0,
        uWarmth * 1.32 + (0.47 - vDistance / 92.0));
      vec3 zoneCore = mix(uCoolCore, uWarmCore, warmBlend);
      vec3 zoneEdge = mix(uCoolEdge, uWarmEdge, warmBlend);
      vec3 lowMaterial = mix(uCoolEdge, uCoolCore, 0.44);
      vec3 midMaterial = mix(uCoolCore, uWarmCore, 0.62);
      vec3 highMaterial = mix(uWarmCore, uPeakColor, 0.52);
      vec3 bandTint = lowMaterial * vBandWeights.x
        + midMaterial * vBandWeights.y
        + highMaterial * vBandWeights.z;
      float bandLuminance = dot(vBandWeights, vec3(0.80, 1.0, 1.26));
      float materialVariation = mix(0.94, 1.045, fract(vRandom * 17.31));
      vec3 glow = mix(zoneCore, bandTint, 0.66) * materialVariation;
      glow = mix(glow, zoneEdge, vZone * 0.12);
      glow = mix(glow, vec3(0.60, 0.48, 0.82), uBrightness * 0.10);
      glow *= bandLuminance * (0.82 + vBandActivity * 0.31);

      float distanceLight = 1.0 - smoothstep(50.0, 84.0, vDistance);
      glow *= uGlowIntensity * (0.43 + distanceLight * 0.57);
      float peakBlend = pow(vPeak, 0.88);
      glow = mix(glow, uPeakColor, peakBlend * 0.30 + vBandWeights.z * 0.055);
      glow = mix(glow, uRippleColor, vRipple * vRipple * 0.78);
      glow = mix(glow, vec3(0.93, 0.91, 1.0), vMeteorRipple * vMeteorRipple * 0.80);
      vec3 traceColor = mix(uPeakColor, mix(zoneCore,uRippleColor,.69),.56);
      float polish = .21*vContours.x + .39*vContours.y + .31*vContours.z;
      polish *= (.63+.47*vBandActivity+.34*peakBlend)*distanceLight;
      glow *= 1.15;

      vec3 normal = normalize(vNormal);
      vec3 keyDirection = normalize(vec3(-0.42, 0.84, 0.31));
      float keyLight = max(dot(normal, keyDirection), 0.0);
      float fillLight = max(dot(normal, normalize(vec3(0.58, 0.36, -0.72))), 0.0);
      float faceLight = 0.43 + keyLight * 0.44 + fillLight * 0.13;
      vec3 body = mix(uBaseColor1, uBaseColor2,
        0.18 + vRelativeY * (0.50 + distanceLight * 0.20));
      // Structured reflectance follows the existing face UVs. Derivative
      // attenuation removes tiny machining lines before they alias in depth.
      float machiningPhase = vUv.x * 52.0 + vUv.y * 7.0;
      float machiningAA = 1.0 - smoothstep(0.8, 2.4, fwidth(machiningPhase));
      float machining = sin(machiningPhase) * 0.012 * machiningAA;
      body *= 1.0 + machining;
      vec3 finalColor;
      if (isTop) {
        float topIntensity = smoothstep(0.012, 0.40, normElevation)
          + peakBlend * 0.14 + vBandActivity * 0.055;
        float edgeDistance = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float edgeAA = max(fwidth(edgeDistance) * 1.55, 0.005);
        float bevel = 1.0 - smoothstep(0.014 - edgeAA, 0.075 + edgeAA, edgeDistance);
        float innerFace = smoothstep(0.038 - edgeAA, 0.11 + edgeAA, edgeDistance);
        vec3 topBase = mix(mix(uBaseColor2, bandTint, 0.16), glow,
          clamp(topIntensity, 0.0, 1.0));
        float microfacet = mix(0.965, 1.035, fract(vRandom * 43.17));
        finalColor = topBase * microfacet * (0.80 + keyLight * 0.20);
        float facingEdge = 0.46 + 0.54 * (1.0 - smoothstep(.32,.98,vUv.x));
        finalColor += mix(glow,zoneEdge,.30)*bevel*facingEdge*(0.22+topIntensity*.20);
        finalColor += mix(zoneEdge, vec3(0.90, 0.91, 1.0), vBandWeights.z)
          * innerFace * (0.018 + uSharpness * 0.025 + uBrilliance * 0.018);
        finalColor += traceColor * polish * (.58 + bevel * .57);
        float diamond = smoothstep(.948,.999,vRandom)*vContours.z;
        // Split the top bevel into cool facets when a ridge carries
        // several active frequency bands. Preserve the .64 terrain geometry.
        float lamina=smoothstep(.24,.79,vBandActivity)*smoothstep(.06,.61,normElevation);
        float facet=smoothstep(.53,.92,vRandom)*max(vContours.y,vContours.z);
        finalColor += mix(uCoolEdge,uPeakColor,vBandWeights.z)*lamina*bevel*(.24+.56*facet);
        finalColor += uPeakColor * diamond * (.19 + .35 * vBandActivity);
        finalColor += traceColor * bevel * facingEdge * (.11 + .21 * topIntensity);
      } else {
        float distanceFromTop = 1.0 - vRelativeY;
        float sideGlow = (1.0 - smoothstep(0.0, 0.50 / mix(1.0, 2.8, uSharpness), distanceFromTop))
          * normElevation;
        float baseOcclusion = mix(0.43, 1.0, smoothstep(0.015, 0.28, vRelativeY));
        float strataCoord = fract(vRelativeY * mix(3.0, 6.0, normElevation)
          + vRandom * 0.14);
        float strataDistance = min(strataCoord, 1.0 - strataCoord);
        float strataAA = max(fwidth(strataCoord) * 1.35, 0.014);
        float strata = 1.0 - smoothstep(0.0, strataAA, strataDistance);
        finalColor = mix(body, glow, sideGlow * 0.94);
        finalColor *= faceLight * baseOcclusion * (1.0 - strata * 0.045);
        // Grazing highlights sit on individual ridges. Filtering the
        // etched line keeps the distant steps from sparkling at subpixel size.
        float ridge=abs(vRelativeY-.42-.41*vBandActivity-.081*vRandom);
        float brush=1.-smoothstep(.0,.034+min(.15,fwidth(vRelativeY)),ridge);
        finalColor += bandTint * (sideGlow*.134+brush*.19*baseOcclusion*vBandActivity);
        float lip=1.-smoothstep(.017,.049+min(.25,fwidth(distanceFromTop)),distanceFromTop);
        finalColor += traceColor*(lip*(.17+polish*.68)+(.05+.11*polish)*vRelativeY*vRelativeY);
        finalColor += zoneEdge * pow(max(dot(normal, normalize(vec3(-0.32,0.46,0.72))),0.0),18.0)
          * (0.018 + vBandActivity * 0.028) * distanceLight;
      }

      finalColor = mix(finalColor, uPeakColor, peakBlend * 0.075);
      finalColor += uRippleColor * vRipple * (0.25 + vBandWeights.x * 0.05);
      finalColor += vec3(0.94, 0.92, 1.0) * vMeteorRipple * 0.42;
      vec3 fogColor = mix(uBaseColor1, uBaseColor2, 0.40);
      float atmosphere = clamp(radialFog * 0.43 + depthSoftness * 0.19, 0.0, 0.60);
      finalColor = mix(finalColor, fogColor, atmosphere);
      finalColor = pow(max(finalColor, vec3(0.0)), vec3(0.917));
      finalColor /= vec3(1.)+.33*max(vec3(.0),finalColor-.78);
      float silhouetteAA = max(fwidth(vDistance) * 1.7, 0.35);
      float alpha = 1.0 - smoothstep(63.0 - silhouetteAA, 82.0 + silhouetteAA, vDistance);
      if (alpha < 0.003) discard;
      outColor = vec4(finalColor, alpha);
    }
  `;

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || 'Unknown shader compilation error';
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  function createProgram(gl) {
    const program = gl.createProgram();
    let vertex;
    let fragment;
    try {
      vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || 'Unknown WebGL link error');
      }
      return program;
    } catch (error) {
      gl.deleteProgram(program);
      throw error;
    } finally {
      if (vertex) gl.deleteShader(vertex);
      if (fragment) gl.deleteShader(fragment);
    }
  }

  function perspective(fovRadians, aspect, near, far) {
    const out = new Float32Array(16);
    const f = 1 / Math.tan(fovRadians / 2);
    out[0] = f / aspect;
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

  function cubeGeometry() {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const faces = [
      { n: [0, 0, 1], p: [[-.5, -.5, .5], [.5, -.5, .5], [.5, .5, .5], [-.5, .5, .5]] },
      { n: [0, 0, -1], p: [[.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5]] },
      { n: [-1, 0, 0], p: [[-.5, -.5, -.5], [-.5, -.5, .5], [-.5, .5, .5], [-.5, .5, -.5]] },
      { n: [1, 0, 0], p: [[.5, -.5, .5], [.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .5]] },
      { n: [0, 1, 0], p: [[-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5], [-.5, .5, -.5]] },
      { n: [0, -1, 0], p: [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5]] }
    ];
    // Chamfer only the exposed top rim. Ten quads per cell instead of a
    // densely subdivided rounded cube keeps the large instanced field bounded.
    const inset = .055;
    const top = [[-.5 + inset, .5, .5 - inset], [.5 - inset, .5, .5 - inset], [.5 - inset, .5, -.5 + inset], [-.5 + inset, .5, -.5 + inset]];
    const rim = [[-.5, .5 - inset, .5], [.5, .5 - inset, .5], [.5, .5 - inset, -.5], [-.5, .5 - inset, -.5]];
    faces[4].p = top;
    for (let side = 0; side < 4; side += 1) {
      faces[side].p = faces[side].p.map(([x, y, z]) => [x, y > 0 ? .5 - inset : y, z]);
      const next = (side + 1) % 4;
      const midX = rim[side][0] + rim[next][0];
      const midZ = rim[side][2] + rim[next][2];
      const length = Math.hypot(midX, 1, midZ);
      faces.push({ n: [midX / length, 1 / length, midZ / length], p: [rim[side], rim[next], top[next], top[side]] });
    }
    for (const face of faces) {
      const offset = positions.length / 3;
      for (const point of face.p) {
        positions.push(...point);
        normals.push(...face.n);
      }
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    }
    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      uvs: new Float32Array(uvs),
      indices: new Uint16Array(indices)
    };
  }

  function visibleCellIndices(gridSize) {
    const cells = [];
    const spacing = 168 / gridSize;
    const center = (gridSize - 1) * .5;
    // vDistance is constant within each cell, so fwidth(vDistance) is zero.
    // The fragment silhouette is completely transparent beyond 82.35 units.
    // Keep a conservative margin and preserve original IDs for stable noise.
    for (let z = 0; z < gridSize; z += 1) {
      for (let x = 0; x < gridSize; x += 1) {
        if (Math.hypot((x - center) * spacing, (z - center) * spacing) <= 83) cells.push(z * gridSize + x);
      }
    }
    return new Float32Array(cells);
  }

  class CyberVoxelRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.contextOptions = {
        alpha: true,
        antialias: true,
        depth: true,
        powerPreference: 'high-performance',
        premultipliedAlpha: false
      };
      this.gl = canvas?.getContext('webgl2', this.contextOptions);
      this.ready = false;
      this.uniforms = {};
      this.lastResize = null;
      this.buffers = [];
      this.destroyed = false;
      this.cellGridSize = 0;
      this.motionTime = 0;
      this.lastTime = null;
      this.bandEnvelopes = new Float32Array(8);
      this.rippleValues = new Float32Array(24);
      this.handleContextLost = (event) => {
        event.preventDefault();
        this.ready = false;
        // The browser releases objects on context loss; do not reuse handles.
        this.buffers = [];
        this.program = this.vao = this.indexBuffer = this.cellBuffer = null;
        this.cellGridSize = 0;
      };
      this.handleContextRestored = () => {
        this.gl = this.canvas?.getContext('webgl2', this.contextOptions) || this.gl;
        this.initializeGl();
      };
      this.canvas?.addEventListener('webglcontextlost', this.handleContextLost, false);
      this.canvas?.addEventListener('webglcontextrestored', this.handleContextRestored, false);
      if (this.gl) this.initializeGl();
    }

    initializeGl() {
      if (this.destroyed || !this.gl || this.gl.isContextLost?.()) return;
      this.releaseGpuResources();
      this.ready = false;
      try {
        this.program = createProgram(this.gl);
        this.setupGeometry();
        this.cacheUniforms();
        this.gl.enable(this.gl.DEPTH_TEST);
        this.gl.depthFunc(this.gl.LEQUAL);
        // Cubes use consistent counter-clockwise faces. Back-face culling pays
        // for the richer material shader, while multisample alpha coverage
        // keeps the soft disc silhouette stable at low and balanced quality.
        this.gl.enable(this.gl.CULL_FACE);
        this.gl.cullFace(this.gl.BACK);
        this.gl.frontFace(this.gl.CCW);
        this.gl.enable(this.gl.SAMPLE_ALPHA_TO_COVERAGE);
        // The canvas itself is alpha-composited by Chromium. Keeping the
        // internal voxel pass opaque avoids expensive per-fragment blending
        // while depth testing still resolves pillar overlap correctly.
        this.gl.disable(this.gl.BLEND);
        this.ready = true;
        if (this.lastResize) {
          this.resize(this.lastResize.width, this.lastResize.height, this.lastResize.dpr);
        } else if (this.canvas) {
          this.gl.viewport(0, 0, Math.max(1, this.canvas.width), Math.max(1, this.canvas.height));
        }
      } catch (error) {
        this.releaseGpuResources();
        console.error('Cyber WebGL initialization failed:', error);
      }
    }

    setupGeometry() {
      const gl = this.gl;
      const geometry = cubeGeometry();
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      const bindAttribute = (location, values, size) => {
        const buffer = gl.createBuffer();
        this.buffers.push(buffer);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      };
      bindAttribute(0, geometry.positions, 3);
      bindAttribute(1, geometry.normals, 3);
      bindAttribute(2, geometry.uvs, 2);
      this.indexBuffer = gl.createBuffer();
      this.buffers.push(this.indexBuffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);
      this.indexCount = geometry.indices.length;
      this.cellBuffer = gl.createBuffer();
      this.buffers.push(this.cellBuffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cellBuffer);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(3, 1);
      gl.bindVertexArray(null);
    }

    updateCells(gridSize) {
      if (gridSize === this.cellGridSize) return;
      const indices = visibleCellIndices(gridSize);
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.cellBuffer);
      this.gl.bufferData(this.gl.ARRAY_BUFFER, indices, this.gl.STATIC_DRAW);
      this.instanceCount = indices.length;
      this.cellGridSize = gridSize;
    }

    releaseGpuResources() {
      const gl = this.gl;
      if (gl && !gl.isContextLost?.()) {
        for (const buffer of this.buffers) gl.deleteBuffer(buffer);
        if (this.vao) gl.deleteVertexArray(this.vao);
        if (this.program) gl.deleteProgram(this.program);
      }
      this.buffers = [];
      this.vao = this.program = this.indexBuffer = this.cellBuffer = null;
      this.cellGridSize = this.instanceCount = 0;
      this.ready = false;
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      this.canvas?.removeEventListener('webglcontextlost', this.handleContextLost, false);
      this.canvas?.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
      this.releaseGpuResources();
    }

    // A background pause or leaving this scene starts a fresh interval. Time
    // is integrated here rather than deriving positions from wall-clock time.
    suspend() { this.lastTime = null; }
    pause() { this.suspend(); }
    resume() { this.suspend(); }

    // Intersect the last displayed camera ray with the typical cap height.
    // Including the projection offset keeps an orbit/zoom from moving a tap.
    pointOnField(u,v) {
      if (!this.ready || !this.camera || !Number.isFinite(u+v)) return null;
      const {eye,view,projection}=this.camera;
      const a=(2*u-1)/projection[0],b=(1-2*v+.078)/projection[5];
      const ray=i=>view[i]*a+view[i+1]*b-view[i+2];
      const distance=(eye[1]-2.2)/Math.max(.001,-ray(4));
      const x=eye[0]+distance*ray(0),z=eye[2]+distance*ray(8);
      const scale=72/Math.max(72,Math.hypot(x,z));
      return {x:x*scale,z:z*scale};
    }

    inspect() {
      return { ready: this.ready, time: this.motionTime, envelopes: [...this.bandEnvelopes],
        gridSize: this.cellGridSize, instances: this.instanceCount, buffers: this.buffers.length,
        programs: this.program ? 1 : 0, vaos: this.vao ? 1 : 0, destroyed: this.destroyed,
        surface: this.canvas ? [this.canvas.width, this.canvas.height] : null };
    }

    cacheUniforms() {
      const names = [
        'uProjection', 'uView', 'uGridSize', 'uTime', 'uIdleWave', 'uAudioIntensity',
        'uResponseRange', 'uCellFill', 'uSubBass', 'uBass', 'uLowMid', 'uMid',
        'uHighMid', 'uTreble', 'uEnergy', 'uSmoothness', 'uDensity', 'uRipples[0]',
        'uBaseColor1', 'uBaseColor2', 'uCoolCore', 'uCoolEdge', 'uWarmCore',
        'uWarmEdge', 'uRippleColor', 'uPeakColor', 'uWarmth', 'uBrightness', 'uSharpness',
        'uPresence', 'uBrilliance', 'uAir', 'uGlowIntensity'
      ];
      for (const name of names) this.uniforms[name] = this.gl.getUniformLocation(this.program, name);
    }

    setVisible(visible) {
      if (!this.canvas) return;
      // Frames are copied into Ripple's primary 2D compositor. Keeping this
      // backing surface hidden avoids a second full-window transparent layer.
      this.canvas.style.opacity = '0';
      this.canvas.style.visibility = 'hidden';
    }

    resize(width, height, dpr) {
      const safeWidth = Math.max(1, Number(width) || 1);
      const safeHeight = Math.max(1, Number(height) || 1);
      const safeDpr = Math.max(0.25, Number(dpr) || 1);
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
      }
      this.gl.viewport(0, 0, pixelWidth, pixelHeight);
    }

    render(params) {
      if (!this.ready || this.gl?.isContextLost?.()) return false;
      const gl = this.gl;
      const gridSize = Math.max(64, Math.min(240, Math.round(params.gridSize || 160)));
      this.updateCells(gridSize);
      const azimuth = (params.azimuth || 120) * Math.PI / 180;
      const elevation = Math.max(8, (params.elevation || 25) * .70) * Math.PI / 180;
      const distance = Math.max(76, (params.distance || 85) * 1.45);
      const eye = [
        distance * Math.cos(elevation) * Math.sin(azimuth),
        distance * Math.sin(elevation),
        distance * Math.cos(elevation) * Math.cos(azimuth)
      ];
      // The reference uses 45 degrees in a square Wallpaper Engine canvas.
      // Ripple is a wider player UI, so 58 degrees keeps the disc cinematic
      // while the increased camera distance preserves its complete silhouette.
      const projection = perspective(58 * Math.PI / 180, this.canvas.width / this.canvas.height, .1, 500);
      const view = lookAt(eye, [0, 0, 0]);
      this.camera={eye,view,projection};
      const inputTime = Number(params.time) || 0;
      const dt = this.lastTime === null ? 0 : Math.max(0, Math.min(.05, inputTime - this.lastTime));
      this.lastTime = inputTime;
      const reduced = !!(params.reduced || params.comfortMotion);
      if (!params.paused && !reduced) this.motionTime += dt;
      const inputBands = params.bands || [];
      for (let i = 0; i < this.bandEnvelopes.length; i++) {
        const target = Math.max(0, Math.min(1, Number(inputBands[i]) || 0)) * (reduced ? .18 : 1);
        const tau = target > this.bandEnvelopes[i] ? [ .12, .12, .075, .075, .075, .035, .035, .035 ][i]
          : [ .7, .7, .4, .4, .4, .18, .18, .18 ][i];
        this.bandEnvelopes[i] += (target - this.bandEnvelopes[i]) * (1 - Math.exp(-dt / tau));
      }
      const bands = this.bandEnvelopes;
      this.rippleValues.fill(0);
      for (let i = 0; i < 6; i++) {
        const offset = i * 4;
        this.rippleValues[offset] = Number(params.ripples?.[offset]) || 0;
        this.rippleValues[offset + 1] = Number(params.ripples?.[offset + 1]) || 0;
        this.rippleValues[offset + 2] = Number.isFinite(params.ripples?.[offset + 2]) ? params.ripples[offset + 2] : -1;
        this.rippleValues[offset + 3] = (Number(params.ripples?.[offset + 3]) || 0) * (reduced ? .15 : 1);
      }
      const set1f = (name, value) => gl.uniform1f(this.uniforms[name], Number(value) || 0);
      const set3fv = (name, value) => gl.uniform3fv(this.uniforms[name], value);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.program);
      gl.bindVertexArray(this.vao);
      gl.uniformMatrix4fv(this.uniforms.uProjection, false, projection);
      gl.uniformMatrix4fv(this.uniforms.uView, false, view);
      gl.uniform1i(this.uniforms.uGridSize, gridSize);
      set1f('uTime', this.motionTime);
      set1f('uIdleWave', params.idleWave * (reduced ? .35 : 1));
      set1f('uAudioIntensity', params.audioIntensity);
      set1f('uResponseRange', params.responseRange);
      set1f('uCellFill', params.cellFill);
      set1f('uSubBass', bands[0]);
      set1f('uBass', ((bands[0] || 0) + (bands[1] || 0)) / 2);
      set1f('uLowMid', bands[2]);
      set1f('uMid', ((bands[3] || 0) + (bands[4] || 0)) / 2);
      set1f('uHighMid', bands[5]);
      set1f('uTreble', ((bands[6] || 0) + (bands[7] || 0)) / 2);
      set1f('uEnergy', params.energy);
      set1f('uSmoothness', params.smoothness);
      set1f('uDensity', params.density);
      gl.uniform4fv(this.uniforms['uRipples[0]'], this.rippleValues);
      set3fv('uBaseColor1', params.colors.base1);
      set3fv('uBaseColor2', params.colors.base2);
      set3fv('uCoolCore', params.colors.coolCore);
      set3fv('uCoolEdge', params.colors.coolEdge);
      set3fv('uWarmCore', params.colors.warmCore);
      set3fv('uWarmEdge', params.colors.warmEdge);
      set3fv('uRippleColor', params.colors.ripple);
      set3fv('uPeakColor', params.colors.peak);
      set1f('uWarmth', params.warmth);
      set1f('uBrightness', params.brightness);
      set1f('uSharpness', params.sharpness);
      set1f('uPresence', bands[5]);
      set1f('uBrilliance', bands[6]);
      set1f('uAir', bands[7]);
      set1f('uGlowIntensity', params.glow);
      const timer = typeof window !== 'undefined' && window.SceneGpuTiming;
      const query = timer ? timer.begin(gl, '频域地貌网格') : null;
      try { gl.drawElementsInstanced(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0, this.instanceCount); }
      finally { if (query) timer.end(query); }
      gl.bindVertexArray(null);
      return true;
    }
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { CyberVoxelRenderer, cubeGeometry, visibleCellIndices, perspective, lookAt };
  if (typeof window !== 'undefined') window.CyberVoxelRenderer = CyberVoxelRenderer;
})();

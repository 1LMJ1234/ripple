(function (root) {
  'use strict';

  const HALF_WIDTH = 54;
  const NEAR = -9;
  const FAR = 88;
  const BUDGETS = [12, 28, 48];
  const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, Number.isFinite(n) ? n : a));
  const mix = (a, b, t) => a + (b - a) * t;
  function smooth(a, b, n) {
    const t = clamp((n - a) / (b - a));
    return t * t * (3 - 2 * t);
  }
  function hash(n) {
    const value = Math.sin(n * 127.1 + 17.4) * 43758.5453;
    return value - Math.floor(value);
  }
  function noise(x, y) {
    const a = Math.floor(x), b = Math.floor(y);
    const u = smooth(0, 1, x - a), v = smooth(0, 1, y - b);
    return mix(mix(hash(a + b * 113), hash(a + b * 113 + 1), u),
      mix(hash(a + (b + 1) * 113), hash(a + (b + 1) * 113 + 1), u), v);
  }

  const channel = d => 1.15 + 4.3 * Math.sin(d * .132 + .78) + 2.1 * Math.sin(d * .059 + 2.1) + d * .025;
  const channelWidth = d => 2.13 + .46 * Math.sin(d * .149 + 1.7) + .29 * Math.sin(d * .325 - .6)
    + .11 * Math.sin(d * .87) + .055 * Math.sin(d * 2.37 + .8);
  const lavaHeight = d => -.48 + .021 * d + .11 * Math.sin(d * .155);
  const channelDistance = (x, d) => Math.abs(x - channel(d)) - channelWidth(d);

  function terrainAt(x, d) {
    const edge = channelDistance(x, d);
    const distance = Math.max(0, edge);
    const bank = smooth(-.39, .67, edge);
    if (!bank) return lavaHeight(d) - .62;
    const side = x < channel(d) ? -1 : 1;
    const ledge = .53 * Math.exp(-((distance - .74) ** 2) / 2.75);
    const slabs = .42 * noise(x * .36, d * .44) + .20 * noise(x * 1.13, d * 1.62);
    const foot = (1.35 + .92 * noise(x * .15, d * .16)) * smooth(.8, 6.4, distance);
    const wall = 6.2 + 4.2 * noise(side * 9.4 + d * .071, 4.7) + 3.55 * noise(x * .137, d * .136);
    const rib = 3.8 * noise(x * .24 + d * .052, d * .13) * smooth(2.5, 14, distance);
    const cliff = (side < 0 ? 6.1 : 10.2) + 1.8 * noise(d * .145, side) + .84 * Math.sin(d * .22);
    const step = smooth(cliff, cliff + 2.2, distance) * (1 - smooth(cliff + 4.8, cliff + 11, distance));
    const cutting = step * (2.05 + 2.9 * noise(d * .155, side * 4)) * smooth(-6, 5, d);
    const shelves = wall * smooth(5.5, 24.5, distance) * (.59 + .36 * noise(x * .31, d * .086));
    const outer = 9.7 * smooth(35, 63, d) * smooth(7.5, 37, distance) * noise(x * .104, d * .076);
    return lavaHeight(d) - .62 + bank * (.74 + ledge + slabs + foot + shelves + rib + cutting + outer);
  }

  function buildGrid(cols, rows, point) {
    const vertices = new Float32Array((cols + 1) * (rows + 1) * 7);
    const indices = new Uint16Array(cols * rows * 6);
    let row = 0, vertexAt = 0, indexAt = 0;
    function step(batch) {
      const end = Math.min(rows+1,row+batch);
      for (; row<end; row++) {
        for (let i=0; i<=cols; i++) {
          const [x, d, y, nx, ny, nz] = point(i / cols, row / rows);
          vertices.set([x,y,-d,nx,ny,nz,1], vertexAt);
          vertexAt += 7;
        }
        if (row < rows) {
          for (let i=0; i<cols; i++) {
            const a = row*(cols+1)+i, b = a+cols+1;
            indices.set([a,a+1,b,a+1,b+1,b], indexAt);
            indexAt += 6;
          }
        }
      }
      return row > rows;
    }
    return { step, mesh:{ vertices, indices } };
  }

  function buildTerrain(quality) {
    const [cols, rows] = [[64, 69], [104, 102], [130, 128]][quality];
    return buildGrid(cols, rows, (u, v) => {
      const d = mix(NEAR, FAR + 19, v ** 1.36);
      const side = u * 2 - 1, abs = Math.abs(side), width = channelWidth(d);
      const offset = abs < .24 ? width * abs / .24 : width + HALF_WIDTH * ((abs - .24) / .76) ** 1.48;
      const x = channel(d) + Math.sign(side) * offset;
      const step = .095;
      const nx = (terrainAt(x - step, d) - terrainAt(x + step, d)) / (2 * step);
      const nz = (terrainAt(x, d + step) - terrainAt(x, d - step)) / (2 * step);
      const normal = Math.hypot(nx, 1, nz);
      return [x, d, terrainAt(x, d), nx / normal, 1 / normal, nz / normal];
    });
  }

  function buildRiver(quality) {
    const [cols, rows] = [[12, 76], [20, 114], [24, 150]][quality];
    return buildGrid(cols, rows, (u, v) => {
      const d = mix(NEAR, FAR, v ** 1.26);
      const x = channel(d) + (u * 2 - 1) * channelWidth(d) * 1.035;
      const normalZ = .021 + .11 * .155 * Math.cos(d * .155);
      const len = Math.hypot(1, normalZ);
      return [x, d, lavaHeight(d), 0, 1 / len, normalZ / len];
    });
  }

  function terrainMesh(quality) {
    const builder=buildTerrain(quality);
    builder.step(Infinity);
    return builder.mesh;
  }

  function riverMesh(quality) {
    const builder=buildRiver(quality);
    builder.step(Infinity);
    return builder.mesh;
  }

  function meshJob(quality) {
    const terrain=buildTerrain(quality), river=buildRiver(quality);
    let result;
    return {
      step() {
        if (result || !terrain.step(7) || !river.step(24)) return result;
        result={terrain:terrain.mesh,river:river.mesh,rocks:rockMesh(quality)};
        return result;
      }
    };
  }

  function subtract(a, b) { return a.map((p, i) => p - b[i]); }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function unit(v) { const n = Math.hypot(...v) || 1; return v.map(x => x / n); }

  function triangle(target, a, b, c, marks) {
    const normal = unit(cross(subtract(b, a), subtract(c, a)));
    target.push(...a, ...normal, marks[0], ...b, ...normal, marks[1], ...c, ...normal, marks[2]);
  }

  function rockMesh(quality) {
    const output = [];
    const count = [92, 152, 198][quality];
    const outcrops = [[-1,4.5,4.1],[1,17,5],[-1,22,3.8],[1,32,6.3],[-1,39,8],[1,53,6.8],[-1,57,7.6]];
    // Pieces broken off the colonnade collect along the cooling margin.
    // Keep the large silhouettes and the first talus deposits in every LOD.
    const talus = [62,134,232][quality];
    for (let index = 0; index < count+talus; index++) {
      const chip = index >= count;
      const i = chip ? 1000+index-count : index;
      const grouped = i < outcrops.length*8;
      const [side, ledgeDepth, ledgeOffset] = grouped ? outcrops[i % outcrops.length] : [i % 2 ? -1 : 1,0,0];
      const d = grouped ? ledgeDepth + (hash(i*8+1)-.5)*4.7 : mix(-4.7,chip?42:80,hash(i*13+3)**1.58);
      const scatter = hash(i * 13 + 11);
      const column = grouped && scatter > .105;
      const radius = chip ? .068 + .46 * hash(i*7+4)**2.2 :
        (column ? .42 : .24) + hash(i * 13 + 7) ** 1.35 * (column ? 1.02 : 1.77);
      const distance = chip ? -.052 + radius*.37 + 3.4*scatter**2.45 :
        grouped ? ledgeOffset+(hash(i*10+3)-.5)*3.6 : .62 + 11 * scatter ** 2.7 + radius * .84;
      const x = channel(d) + side * (channelWidth(d) + distance);
      const ground = terrainAt(x, d) - radius * (chip?.21:.37);
      const height = radius * (column ? 1.75 + 2.18 * hash(i * 13 + 15) : .45 + .82 * hash(i * 13 + 15));
      const sides = column ? 6 : 5 + Math.floor(hash(i * 17 + 15) * 3);
      const angle = hash(i * 5 + 10) * Math.PI * 2;
      const lean = (hash(i * 7 + 13) - .5) * radius * .48;
      const rings = [[], [], []];
      for (let j = 0; j < sides; j++) {
        const a = angle + (j + .13 * hash(i * 18 + j + 2)) / sides * Math.PI * 2;
        const r = radius * (.69 + .37 * hash(i * 11 + j * 2));
        const dx = Math.cos(a) * r, dz = Math.sin(a) * r;
        const tip = (.88 + .22 * hash(i * 31 + j * 3)) * height;
        const foot=Math.min(ground-.14,terrainAt(x+dx, d-dz)-.105);
        rings[0].push([x + dx, foot, -d + dz]);
        rings[1].push([x + dx * .91 + lean, ground + tip * .79, -d + dz * .91 + lean * .38]);
        rings[2].push([x + dx * .69 + lean, ground + tip, -d + dz * .72 + lean * .45]);
      }
      const top = [x + lean, ground + height * 1.02, -d + lean * .45];
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        triangle(output, rings[0][j], rings[1][j], rings[0][k], [.21, .86, .21]);
        triangle(output, rings[0][k], rings[1][j], rings[1][k], [.21, .86, .86]);
        triangle(output, rings[1][j], rings[2][j], rings[1][k], [.86, 1, .86]);
        triangle(output, rings[1][k], rings[2][j], rings[2][k], [.86, 1, 1]);
        triangle(output, top, rings[2][k], rings[2][j], [1, 1, 1]);
      }
    }
    return new Float32Array(output);
  }

  function flakeMesh() {
    const outline = [[.88,.14],[.64,.77],[-.43,.95],[-1.04,.02],[-.66,-.55],[.39,-.72]];
    const top = outline.map(([x, z], i) => [x, .07 + hash(i+41)*.044, z]);
    const bottom = outline.map(([x, z], i) => [x*.94, -.08 - hash(i+52)*.045, z*.93]);
    const output = [];
    for (let i=0; i<outline.length; i++) {
      const j = (i+1) % outline.length;
      triangle(output, [.05,.16,.12], top[j], top[i], [1,1,1]);
      triangle(output, [0,-.12,0], bottom[i], bottom[j], [0,0,0]);
      triangle(output, bottom[i], top[i], bottom[j], [.04,.53,.04]);
      triangle(output, bottom[j], top[i], top[j], [.04,.53,.53]);
    }
    return new Float32Array(output);
  }

  const eye = [4.8, 6.75, 10.3];
  const forward = unit(subtract([.5, 2.3, -29], eye));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const focal = 1.65;
  const view = { eye, forward, right, up, focal };
  function project(x, y, z, aspect, result = []) {
    const a = x - eye[0], b = y - eye[1], c = z - eye[2];
    const depth = a * forward[0] + b * forward[1] + c * forward[2];
    result[0] = .5 + .5 * focal * (a * right[0] + b * right[1] + c * right[2]) / (aspect * depth);
    result[1] = .5 - .5 * focal * (a * up[0] + b * up[1] + c * up[2]) / depth;
    result[2] = depth;
    return result;
  }

  function rockInFront(rocks, ray, distance) {
    if (!rocks?.length) return false;
    const x = eye[0] + ray[0] * distance, z = eye[2] + ray[2] * distance;
    const left = Math.min(eye[0], x), right = Math.max(eye[0], x);
    const near = Math.max(eye[2], z), far = Math.min(eye[2], z);
    for (let at=0; at<rocks.length; at+=21) {
      const ax=rocks[at], bx=rocks[at+7], cx=rocks[at+14];
      const az=rocks[at+2], bz=rocks[at+9], cz=rocks[at+16];
      if (Math.min(ax,bx,cx)>right || Math.max(ax,bx,cx)<left ||
          Math.min(az,bz,cz)>near || Math.max(az,bz,cz)<far) continue;
      const a = [ax,rocks[at+1],az], first = subtract([bx,rocks[at+8],bz],a);
      const second = subtract([cx,rocks[at+15],cz],a);
      const normal = cross(ray,second), det = dot(first,normal);
      if (Math.abs(det)<1e-8) continue;
      const from = subtract(eye,a), u = dot(from,normal)/det;
      if (u<0 || u>1) continue;
      const orthogonal = cross(from,first), v = dot(ray,orthogonal)/det;
      if (v<0 || u+v>1) continue;
      const hit = dot(second,orthogonal)/det;
      if (hit>.22 && hit<distance-.045) return true;
    }
    return false;
  }

  function riverHit(nx, ny, aspect, rocks) {
    if (!Number.isFinite(nx+ny+aspect) || nx < 0 || nx > 1 || ny < 0 || ny > 1 || !(aspect > 0)) return null;
    const u = (nx * 2 - 1) * aspect / focal, v = (1 - ny * 2) / focal;
    const ray = forward.map((value, i) => value + right[i] * u + up[i] * v);
    if (ray[1] > -.025) return null;
    let d = 0, t = 0;
    for (let step = 0; step < 6; step++) {
      t = (lavaHeight(d) - eye[1]) / ray[1];
      d = -(eye[2] + ray[2] * t);
    }
    const x = eye[0] + ray[0] * t;
    if (d < -.5 || d > FAR - 9 || channelDistance(x, d) > -.08) return null;
    for (let step = 1; step < 18; step++) {
      const distance = step / 18 * t;
      const z = -(eye[2] + ray[2] * distance);
      if (eye[1] + ray[1] * distance < terrainAt(eye[0] + ray[0] * distance, z) + .06) return null;
    }
    return rockInFront(rocks,ray,t) ? null : { x, d };
  }

  function spillAt(x, y, d) {
    const lateral = Math.max(0, channelDistance(x, d));
    const height = Math.max(0, y - lavaHeight(d));
    const distance = Math.hypot(lateral, height * .83);
    return (1 - smooth(2.4, 12, distance)) / (1 + distance * distance * .47);
  }

  function shapeBand(value, gain) {
    const band=clamp(value);
    return gain*band/(1+(gain-1)*band);
  }

  function createMotion() {
    const flakes = Array.from({ length: BUDGETS[2] }, () => ({ age: Infinity }));
    let lifetime = 0, flow = 0, cursor = 0, sequence = 0, lastTime = null, emissionClock = 0;
    let lastPacket = -Infinity, nextFlake = 0, transport = 0;
    let staged = 0, peak = 0, pulse = null, lastClick = -Infinity;
    const instances = new Float32Array(BUDGETS[2] * 9);
    const info = { time: 0, flow: 0, count: 0, peak: 0, staged: 0, low: 0, mid: 0, high: 0, pulse };

    function emit(d, side, count, power, cap) {
      lastPacket = emissionClock;
      let emitted = 0;
      for (let i = 0; i < cap && emitted < count; i++) {
        const index = (cursor + i) % cap;
        const flake = flakes[index];
        if (flake.age < flake.life) continue;
        const seed = ++sequence;
        const depth = d + (hash(seed * 7) - .5) * .76;
        const home = channel(depth) + side * channelWidth(depth) * (.49 + .41 * hash(seed * 5 + 1));
        Object.assign(flake, {
          x: home, y: lavaHeight(depth) + .12, d: depth, vx: side * (.38 + .94 * hash(seed * 11 + 6)),
          vd: -.12 - hash(seed * 13 + 6) * .44, vy: .7 + hash(seed * 17 + 4) * 1.05 + power * .47,
          angle: hash(seed * 23) * 6.28, spin: (.42 + hash(seed * 29) * 1.55) * side,
          tilt: hash(seed * 37 + 3) * 1.6,
          size: .045 + hash(seed * 47 + 5) ** .7 * .145, shade: hash(seed * 3 + 11),
          power, age: 0, life: 6 + hash(seed * 31) * 4, settled: false
        });
        emitted++;
      }
      cursor = cap ? (cursor + emitted + 1) % cap : 0;
      staged += emitted;
    }

    function interact(hit, now, reduced) {
      if (!hit || reduced || now - lastClick < 390) return false;
      lastClick = now;
      pulse = { d: hit.d, x: hit.x, born: lifetime, spawned: false };
      return true;
    }

    function step(input) {
      const dt = lastTime === null ? 0 : clamp((input.now - lastTime) / 1000, 0, .055);
      lastTime = input.now;
      const features = input.features || {};
      const playing = Boolean(features.playing && !input.reduced);
      const pace = input.reduced ? 0 : clamp(input.pace ?? .68, 0, 1.8);
      const speed = input.reduced ? 0 : clamp(input.speed ?? 1, 0, 1.8);
      const density = clamp(input.density ?? 1, 0, 1.8);
      const size = clamp(input.size ?? 1, .4, 1.8);
      const budget = BUDGETS[clamp(input.quality, 0, 2) | 0];
      const amount = density > 0 ? Math.min(budget, Math.max(1, Math.round(budget * density))) : 0;
      const cap = input.reduced ? 0 : amount;
      const step = pace * dt;
      const flakeStep = pace > 0 ? dt * speed : 0;
      const low = playing && pace > 0 ? clamp(features.low) : 0;
      // Broader FFT bands average across more bins. Quiet sustained notes
      // still color their own material without qualifying as a transient.
      const mid = playing && pace > 0 ? shapeBand(features.mid,2.6) : 0;
      const high = playing && pace > 0 ? shapeBand(features.high,3.6) : 0;
      lifetime += step;
      emissionClock += dt;
      flow += step * (.79 + .78 * low);
      // Release crust from changing reaches of the flow. Transport distance
      // advances continuously, with no dependency on beat/event counters.
      const carry=playing?clamp(input.material?.swell??(1-(features.silence??1))):0;
      transport+=step*(.49+.74*carry+.36*low);
      if (pulse && lifetime - pulse.born > 2.6) pulse = null;
      if (input.reduced) pulse = null;
      if (step && flakeStep && cap) {
        if (pulse && !pulse.spawned) {
          emit(pulse.d, pulse.x < channel(pulse.d) ? -1 : 1, 2, .45, cap);
          pulse.spawned = true;
        } else if (transport >= nextFlake && emissionClock - lastPacket > .56) {
          const d = 4 + hash(sequence + 81) * 24;
          emit(d, hash(sequence + 84) > .46 ? 1 : -1, 1, .12+.32*mid, cap);
          nextFlake = transport + (.86 + hash(sequence + 63) * 1.31) / Math.sqrt(Math.max(.23,density));
        }
      }
      let count = 0;
      for (let i = 0; i < flakes.length; i++) {
        const flake = flakes[i];
        if (!(flake.age < flake.life)) continue;
        flake.age += flakeStep;
        if (!flake.settled && flakeStep) {
          flake.vy -= flakeStep * 1.7;
          flake.x += flakeStep * flake.vx;
          flake.d += flakeStep * flake.vd;
          flake.y += flakeStep * flake.vy;
          flake.vx += flakeStep * (.04 * Math.sin(flake.angle + lifetime * .23) - flake.vx * .28);
          flake.angle += flakeStep * flake.spin * (1+.66*high);
          const floor = Math.max(terrainAt(flake.x, flake.d), lavaHeight(flake.d)) + .026;
          if (flake.y < floor) { flake.y = floor; flake.settled = true; }
        }
        if (flake.age >= flake.life || count >= cap) continue;
        const cool = clamp(flake.age / flake.life);
        const heat = (.65 + .35 * flake.power) * (1 - cool) ** 2.8;
        const alpha = smooth(0, .13, flake.age) * (1 - smooth(.77, 1, cool));
        const at = count * 9;
        instances[at] = flake.x;
        instances[at+1] = flake.y;
        instances[at+2] = -flake.d;
        instances[at+3] = flake.angle;
        instances[at+4] = flake.tilt;
        instances[at+5] = flake.size * size;
        instances[at+6] = heat;
        instances[at+7] = alpha;
        instances[at+8] = flake.shade;
        count++;
      }
      peak = Math.max(peak, count);
      Object.assign(info, { time: lifetime, flow, low, mid, high, pulse, count, peak, staged });
      return info;
    }

    return { step, interact, instances, info, suspend: () => { lastTime = null; pulse = null; } };
  }

  const api = { BUDGETS, channel, channelWidth, lavaHeight, channelDistance, terrainAt,
    terrainMesh, riverMesh, rockMesh, flakeMesh, meshJob, view, project, riverHit, spillAt, createMotion, hash };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BasaltCore = api;
})(typeof window === 'object' ? window : globalThis);

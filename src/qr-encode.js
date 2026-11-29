(function (root) {
  'use strict';
  // 最小 QR 编码器：字节模式 + L 纠错 + 版本 1-4（单纠错块），固定掩码 0。
  // 足以编码局域网遥控链接（≤80 字节）；结构遵循 ISO/IEC 18004。

  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function () {
    let x = 1;
    for (let i = 0; i < 255; i += 1) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
    for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
  })();
  const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

  function rsGenPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i += 1) {
      const next = new Array(poly.length + 1).fill(0);
      for (let k = 0; k < poly.length; k += 1) { next[k] ^= poly[k]; next[k + 1] ^= gmul(poly[k], EXP[i]); }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenPoly(ecLen);
    const res = new Uint8Array(data.length + ecLen);
    res.set(data);
    for (let i = 0; i < data.length; i += 1) {
      const factor = res[i];
      if (factor) for (let j = 1; j < gen.length; j += 1) res[i + j] ^= gmul(gen[j], factor);
    }
    return res.slice(data.length);
  }

  // 版本 → [数据码字数, 纠错码字数]（L 级，单块）
  const CAPACITY = [[19, 7], [34, 10], [55, 15], [80, 20]];
  const MAX_BYTES = CAPACITY[3][0] - 2;

  function buildCodewords(bytes, version) {
    const [dataCw, ecCw] = CAPACITY[version - 1];
    const bits = [];
    const push = (value, count) => { for (let i = count - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1); };
    push(4, 4);               // byte mode
    push(bytes.length, 8);    // char count（版本 1-9 为 8 位）
    for (const b of bytes) push(b, 8);
    const capBits = dataCw * 8;
    push(0, Math.min(4, capBits - bits.length));            // 终止符
    while (bits.length % 8) bits.push(0);                    // 补到字节
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j += 1) v = (v << 1) | bits[i + j];
      data.push(v);
    }
    for (let pad = 0xEC; data.length < dataCw; pad ^= 0x11 ^ 0xEC) data.push(pad);
    return Uint8Array.from([...data, ...rsEncode(Uint8Array.from(data), ecCw)]);
  }

  function formatBits(mask) {
    const data = (1 << 3) | (mask & 7); // L 级 formatBits = 1
    let rem = data;
    for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    return ((data << 10) | (rem & 0x3ff)) ^ 0x5412;
  }

  function buildMatrix(version, codewords) {
    const size = 17 + version * 4;
    const modules = new Uint8Array(size * size);
    const reserved = new Uint8Array(size * size);
    const set = (x, y, dark) => { modules[y * size + x] = dark ? 1 : 0; reserved[y * size + x] = 1; };
    const inRange = (x, y) => x >= 0 && y >= 0 && x < size && y < size;

    function finder(cx, cy) {
      for (let dy = -4; dy <= 4; dy += 1) for (let dx = -4; dx <= 4; dx += 1) {
        const x = cx + dx, y = cy + dy;
        if (!inRange(x, y)) continue;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, dist !== 2 && dist !== 4);
      }
    }
    function alignment(cx, cy) {
      for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
        set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }

    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    for (let i = 8; i < size - 8; i += 1) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
    if (version >= 2) {
      const edge = 6, far = size - 7;
      const centers = [edge, far];
      for (const r of centers) for (const c of centers) {
        // 三个角落的组合与 finder 图案重叠，跳过
        const isCorner = (r === 6 && c === 6) || (r === 6 && c === far) || (r === far && c === 6);
        if (isCorner) continue;
        alignment(c, r);
      }
    }
    // 预留格式区
    for (let i = 0; i <= 8; i += 1) { if (i !== 6) { reserved[8 * size + i] = 1; reserved[i * size + 8] = 1; } }
    for (let i = 0; i < 8; i += 1) { reserved[8 * size + (size - 1 - i)] = 1; reserved[(size - 1 - i) * size + 8] = 1; }
    modules[(4 * version + 9) * size + 8] = 1; // 暗模块
    reserved[(4 * version + 9) * size + 8] = 1;

    // 数据放置（之字形）
    const totalBits = codewords.length * 8;
    let bitIndex = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert += 1) {
        for (let j = 0; j < 2; j += 1) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!reserved[y * size + x] && bitIndex < totalBits) {
            modules[y * size + x] = (codewords[bitIndex >> 3] >>> (7 - (bitIndex & 7))) & 1;
            bitIndex += 1;
          }
        }
      }
    }

    // 掩码 0：(x+y)%2===0 取反（仅数据区）
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
      if (!reserved[y * size + x] && (x + y) % 2 === 0) modules[y * size + x] ^= 1;
    }

    // 格式信息两份（x=列，y=行）
    const bits = formatBits(0);
    const getBit = (i) => (bits >>> i) & 1;
    for (let i = 0; i <= 5; i += 1) set(8, i, getBit(i));
    set(8, 7, getBit(6));
    set(8, 8, getBit(7));
    set(7, 8, getBit(8));
    for (let i = 9; i < 15; i += 1) set(14 - i, 8, getBit(i));
    for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, getBit(i));
    for (let i = 8; i < 15; i += 1) set(8, size - 15 + i, getBit(i));
    set(8, size - 8, true);

    return { size, modules };
  }

  function qrMatrix(text) {
    const bytes = Array.from(new TextEncoder().encode(String(text ?? '')));
    if (bytes.length > MAX_BYTES) return null;
    let chosen = 0;
    // 需要 4+8+8n 位，留 4 位终止符
    for (let v = 1; v <= 4; v += 1) {
      if (12 + bytes.length * 8 <= CAPACITY[v - 1][0] * 8 - 4) { chosen = v; break; }
    }
    if (!chosen) return null;
    return buildMatrix(chosen, buildCodewords(bytes, chosen));
  }

  function qrSvg(text, pixel = 4, dark = '#101310', light = 'transparent') {
    const qr = qrMatrix(text);
    if (!qr) return '';
    const { size, modules } = qr;
    let path = '';
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
      if (modules[y * size + x]) path += `M${x} ${y}h1v1h-1z`;
    }
    const dim = size * pixel;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
      `<rect width="${size}" height="${size}" fill="${light}"/><path d="${path}" fill="${dark}"/></svg>`;
  }

  const api = { qrMatrix, qrSvg, MAX_BYTES };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QrEncode = api;
})(typeof window === 'object' ? window : globalThis);

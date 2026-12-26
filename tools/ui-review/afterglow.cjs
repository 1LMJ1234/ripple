'use strict';
// Deterministic artwork for the test library, generated entirely in memory.
function paintSleeve(c, n, variant = 0) {
  if (!c || !(n > 0)) return;
  const { sin, cos, PI, abs, floor, min, max } = Math;
  let seed = (132577 + variant * 1357) >>> 0;
  const rnd = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const field = Array.from({ length: 4096 }, () => rnd() * 2 - 1);
  function wave(x) {
    let a = floor(x),
      u = x - a;
    return field[a & 4095] + (field[(a + 1) & 4095] - field[a & 4095]) * u * u * (3 - 2 * u);
  }
  function fb(x) {
    return (
      wave(x) * 0.58 +
      wave(x * 2.2 + 79) * 0.26 +
      wave(x * 5.2 + 24) * 0.126 +
      wave(x * 10.4) * 0.063 +
      wave(x * 24) * 0.036 +
      wave(x * 54.3) * 0.023
    );
  }
  function grad(y, y2, ...colors) {
    const g = c.createLinearGradient(0, y, 0, y2);
    for (let j = 0; j < colors.length; j += 2) g.addColorStop(colors[j], colors[j + 1]);
    return g;
  }
  function sweep(x, y, w, h, color) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x - w, y);
    c.bezierCurveTo(x - 0.14 * w, y - h, x + 0.29 * w, y - h * 0.27, x + w, y + 0.25 * h);
    c.bezierCurveTo(x + 0.34 * w, y + h * 0.12, x - 0.08 * w, y + h * 0.66, x - w, y);
    c.fill();
  }
  function dots(x, y, r, f) {
    c.fillStyle = f;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * PI);
    c.fill();
  }
  c.save();
  c.setTransform(n / 1000, 0, 0, n / 1000, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  const s = variant === 1,
    mist = variant === 2;
  c.fillStyle = grad(
    0,
    600,
    0,
    s ? '#eee8d3' : '#efe1c0',
    0.28,
    '#f5e3bf',
    0.54,
    mist ? '#efcca4' : '#f9d7a9',
    0.82,
    s ? '#ffba76' : '#f9ac7c',
    1,
    '#f2996b'
  );
  c.fillRect(0, 0, 1000, 1000);
  const sx = 683,
    sy = 396;
  const light = c.createRadialGradient(sx, sy, 75, sx, sy, 422);
  light.addColorStop(0, '#ffedafaa');
  light.addColorStop(1, '#ffedaf00');
  c.fillStyle = light;
  c.fillRect(0, 0, 1000, 650);
  dots(sx - 1.5, sy + 1, 111, '#f39657');
  dots(sx, sy, 111, grad(282, 505, 0, '#e34e31', 0.55, s ? '#ee6b30' : '#ed5231', 0.99, '#f47740'));
  for (let i = 0; i < 94; i++) {
    const y = 371 + rnd() * 127,
      x = 95 + rnd() * 920;
    if (abs(x - sx) < 140 && y < 448) continue;
    sweep(x, y, 10 + rnd() ** 3 * 155, 0.4 + rnd() ** 3 * 5, '#fff1bf47');
  }
  for (const [x, y, w, h] of [
    [126, 353, 225, 6],
    [284, 384, 195, 3],
    [839, 420, 142, 3],
    [874, 424, 188, 1.5],
    [582, 454, 192, 6],
    [449, 448, 175, 1.7],
    [593, 460, 119, 2],
    [87, 364, 135, 2],
  ])
    sweep(x, y, w, h, '#ffedc493');
  // Dry brush ridges and broken strata of ink.
  function line(points, x) {
    let j = 1;
    while (j < points.length - 1 && x > points[j][0]) j++;
    let a = points[j - 1],
      b = points[j],
      u = max(0, min(1, (x - a[0]) / (b[0] - a[0])));
    return a[1] + (b[1] - a[1]) * (0.5 * u + 0.5 * u * u * (3 - 2 * u));
  }
  function ridge(pts, amp, paint, hatch, offset) {
    const f = (x) => line(pts, x) + amp * fb(x / 74 + offset + variant * 23) + 1.36 * wave(x * 0.75 + offset);
    c.beginPath();
    c.moveTo(-1, 1000);
    for (let i = -1; i <= 1001; i++) c.lineTo(i, f(i));
    c.lineTo(1001, 1000);
    c.closePath();
    c.fillStyle = paint;
    c.fill();
    if (hatch) {
      c.save();
      c.clip();
      for (let j = 0; j < 295; j++) {
        let x = rnd() * 1000,
          y = f(x) + rnd() ** 2 * 95,
          l = 9 + rnd() ** 3 * 138,
          dir = x < 540 ? 1 : -1;
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(x + dir * l * 0.38, y + 16, x + dir * l * 0.39, y + l * 0.4, x + dir * l, y + l * 0.55);
        c.quadraticCurveTo(x + dir * l * 0.38, y + l * 0.42, x, y + 2 + rnd() * 8);
        c.fillStyle = hatch;
        c.fill();
      }
      c.restore();
    }
    return f;
  }
  ridge(
    [
      [0, 447],
      [128, 392],
      [213, 421],
      [276, 416],
      [339, 458],
      [410, 425],
      [428, 432],
      [451, 420],
      [515, 457],
      [583, 480],
      [640, 470],
      [703, 481],
      [780, 451],
      [812, 458],
      [869, 426],
      [950, 418],
      [1000, 398],
    ],
    27,
    grad(400, 545, 0, '#d68060', 1, '#ffbd87'),
    '#ffe9b82b',
    7
  );
  ridge(
    [
      [0, 446],
      [178, 459],
      [257, 478],
      [369, 465],
      [459, 502],
      [565, 534],
      [668, 498],
      [708, 506],
      [785, 468],
      [894, 460],
      [1000, 435],
    ],
    23,
    grad(426, 560, 0, '#935961', 0.73, '#db8161', 1, '#ffb276'),
    '#ffdea322',
    250
  );
  for (let j = 0; j < 64; j++)
    sweep(240 + rnd() * 740, 513 + rnd() * 37, rnd() * 135, 1 + rnd() * 6, '#ffce923d');
  ridge(
    [
      [0, 422],
      [88, 442],
      [172, 490],
      [243, 499],
      [346, 543],
      [438, 536],
      [532, 556],
      [642, 563],
      [767, 521],
      [824, 541],
      [966, 492],
      [1000, 494],
    ],
    21,
    grad(449, 601, 0, '#50505a', 0.7, '#a16b60', 1, '#eaa776'),
    '#fec09118',
    41
  );
  ridge(
    [
      [0, 521],
      [146, 518],
      [361, 586],
      [554, 602],
      [671, 574],
      [760, 554],
      [865, 507],
      [943, 492],
      [1000, 467],
    ],
    16,
    grad(497, 626, 0, '#254751', 0.63, '#566361', 1, '#edb078'),
    '#f7bf8818',
    397
  );
  for (let j = 0; j < 67; j++)
    sweep(210 + rnd() * 650, 577 + rnd() * 38, rnd() * 106, 0.5 + rnd() * 6, '#ffd69937');
  const deep = s ? '#193940' : '#0c3235';
  const rear = ridge(
    [
      [0, 483],
      [90, 527],
      [185, 539],
      [301, 564],
      [451, 609],
      [589, 616],
      [707, 603],
      [808, 575],
      [938, 562],
      [1000, 528],
    ],
    13,
    grad(500, 679, 0, deep, 0.63, '#345652', 1, '#53716a'),
    null,
    925
  );
  function tree(x, y, h, ink, wind = 0) {
    const w = h * (0.076 + rnd() * 0.096),
      slant = wind * h;
    c.fillStyle = ink;
    c.beginPath();
    c.moveTo(x + slant, y - h);
    for (const sign of [1, -1]) {
      const count = max(5, floor(h * 0.085));
      if (sign < 0) c.moveTo(x + slant, y - h);
      for (let j = 1; j <= count; j++) {
        const v = (j / count) * 0.86,
          xx = x + slant * (1 - v),
          yy = y - h * (1 - v),
          b = w * v ** 0.72 * sign * (0.56 + 0.57 * rnd());
        c.lineTo(xx + b * 0.35, yy - h * 0.075);
        c.lineTo(xx + b, yy - h * 0.012 * rnd());
        c.lineTo(xx + b * 0.71, yy - h * 0.018);
        c.lineTo(xx + b * 0.84, yy + h * 0.012);
        c.lineTo(xx + b * 0.17, yy - h * 0.016);
      }
      c.lineTo(x + h * 0.009 * sign, y);
      c.lineTo(x - h * 0.006 * sign, y);
      c.closePath();
    }
    c.fill();
  }
  for (let i = 0; i < 960; i++) {
    const x = rnd() * 1000;
    tree(x, rear(x) + 3, 3 + (rnd() ** 2 * 15 * abs(x - 580)) / 540, '#284846');
  }
  // Ribbons of warm low-angle light between overlapping headlands.
  const bend = [
    [611, 591, 4],
    [626, 480, 38],
    [655, 695, 75],
    [715, 316, 102],
    [806, 654, 163],
    [962, 153, 230],
    [1000, 51, 221],
  ];
  function course(y) {
    let j = 1;
    while (j < bend.length - 1 && y > bend[j][0]) j++;
    const p = bend[j - 1],
      q = bend[j],
      u = (y - p[0]) / (q[0] - p[0]),
      v = 0.5 - 0.5 * cos(PI * u);
    const width = (p[2] + (q[2] - p[2]) * u) * (0.82 + 0.7 * sin(PI * u) ** 2);
    return [p[1] + (q[1] - p[1]) * v + fb(y * 0.08) * 5, width * 0.5];
  }
  function river() {
    c.save();
    c.beginPath();
    for (let j = 611; j <= 1000; j++) {
      const [x, r] = course(j);
      c.lineTo(x - r + rnd() * 2, j);
    }
    for (let j = 1000; j >= 611; j--) {
      const [x, r] = course(j);
      c.lineTo(x + r - rnd() * 2, j);
    }
    c.closePath();
    c.clip();
    c.fillStyle = grad(609, 955, 0, '#ffe8a5', 0.18, '#f9b457', 0.38, '#e88641', 0.58, '#ffc574', 1, '#ab583f');
    c.fillRect(0, 608, 1000, 395);
    for (let i = 0; i < 2380; i++) {
      const y = 611 + 357 * rnd(),
        [x, r] = course(y),
        g = rnd() * 2 - 1;
      const w = (1 + 16 * rnd() ** 3) * (0.39 + (y - 610) / 163);
      sweep(
        x + g * r,
        y,
        w,
        1.7 * rnd() + 0.3,
        abs(g) > 0.78 ? '#76391b80' : rnd() > 0.48 ? '#ffe7a8a8' : '#a8573436'
      );
    }
    c.restore();
  }
  // Lower ink passes leave copper-coloured slivers along the banks.
  const border = (pts, k, ink, h, seed) => {
    const y = ridge(pts, k, ink, null, seed);
    for (let i = 0; i < 930; i++) {
      let x = rnd() * 1000,
        top = y(x),
        size = h * max(0.05, 1 - (top - pts.reduce((low, e) => min(e[1], low), 1000)) / 190);
      tree(x, top + size * 0.16 + 4, 5 + size * (0.12 + 0.88 * rnd() ** 2), ink, 0.035 * wave(x * 0.018));
    }
  };
  border(
    [
      [0, 548],
      [120, 602],
      [213, 633],
      [326, 663],
      [509, 684],
      [619, 709],
      [680, 735],
      [782, 739],
      [1000, 720],
    ],
    9,
    '#234a46',
    38,
    451
  );
  border(
    [
      [0, 776],
      [225, 781],
      [314, 757],
      [423, 746],
      [598, 705],
      [718, 681],
      [828, 634],
      [1000, 582],
    ],
    8,
    deep,
    61,
    594
  );
  border(
    [
      [0, 650],
      [148, 708],
      [219, 774],
      [306, 793],
      [412, 809],
      [534, 838],
      [589, 869],
      [758, 899],
      [1000, 884],
    ],
    15,
    '#0e3636',
    75,
    742
  );
  border(
    [
      [0, 974],
      [273, 951],
      [521, 911],
      [654, 873],
      [793, 794],
      [921, 720],
      [1000, 722],
    ],
    12,
    '#092c32',
    91,
    865
  );
  river();
  border(
    [
      [0, 742],
      [58, 774],
      [165, 833],
      [278, 890],
      [362, 939],
      [499, 946],
      [708, 907],
      [931, 846],
      [1000, 817],
    ],
    14,
    '#082629',
    85,
    144
  );
  for (const [x, y, h] of [
    [39, 828, 215],
    [82, 856, 166],
    [106, 857, 234],
    [151, 865, 129],
    [183, 881, 156],
    [267, 939, 112],
    [974, 822, 237],
    [915, 836, 168],
    [854, 862, 190],
    [774, 906, 125],
    [697, 916, 111],
  ])
    tree(x, y, h, '#09262a', 0.019);
  c.fillStyle = grad(830, 1000, 0, '#031e2500', 1, '#03191dd9');
  c.fillRect(0, 830, 1000, 170);
  for (const [x, y, w, v] of [
    [320, 346, 20, -0.13],
    [363, 332, 13, 0.22],
    [402, 345, 10, -0.08],
    [448, 317, 15, 0.19],
    [480, 309, 8, 0.3],
    [283, 329, 9, 0.18],
  ]) {
    c.save();
    c.translate(x, y);
    c.rotate(v);
    c.scale(w, w);
    c.fillStyle = '#2e3839';
    c.beginPath();
    c.moveTo(-1, -0.32);
    c.quadraticCurveTo(-0.44, -0.37, 0, -0.06);
    c.quadraticCurveTo(0.42, -0.58, 1, -0.46);
    c.quadraticCurveTo(0.35, -0.4, 0.06, 0.11);
    c.lineTo(-0.05, 0.08);
    c.quadraticCurveTo(-0.39, -0.24, -1, -0.32);
    c.fill();
    c.restore();
  }
  c.restore();
  // Fine uncoated paper fibres, pigment pooling and white pinholes.
  const image = c.getImageData(0, 0, n, n),
    d = image.data;
  for (let j = 0; j < n; j++) {
    const y = (j * 1000) / n,
      row = wave(y * 0.49 + 61) * 1.6;
    for (let i = 0; i < n; i++) {
      const k = 4 * (j * n + i),
        x = (i * 1000) / n;
      let grain =
        (rnd() + rnd() + rnd() - 1.5) * 19 +
        row +
        wave(y * 0.094 + wave(x * 0.06 + 31)) * 2.3 +
        wave(x * 0.18 + wave(y * 0.23)) * 2;
      if (rnd() < 0.0038) grain += rnd() * 78 - 21;
      if (y < 275) grain *= 0.74;
      for (let l = 0; l < 3; l++) d[k + l] += grain * (0.53 + d[k + l] * 0.0026);
    }
  }
  c.putImageData(image, 0, 0);
}

module.exports = paintSleeve;

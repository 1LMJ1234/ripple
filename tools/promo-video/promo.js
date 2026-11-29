const { ipcRenderer } = require('electron');

const canvas = document.querySelector('#promo');
const ctx = canvas.getContext('2d', { alpha: false });
const W = canvas.width;
const H = canvas.height;
const FPS = 30;
const DURATION = 21.2;
const FONT = '"Microsoft YaHei UI", "HarmonyOS Sans SC", "Segoe UI", sans-serif';

const asset = (relativePath) => new URL(relativePath, location.href).href;
const ASSETS = {
  cyber: asset('../../dist/visual-checks-3.4/cyber-all-bands-3.4.0-v4-cyber-agent.png'),
  cyberHigh: asset('../../dist/visual-checks-3.4/cyber-high-v4.png'),
  staged: asset('../../dist/visual-checks-3.4/staged-3.4.0.png'),
  finalUi: asset('../../dist/visual-checks-3.4/final-exe-3.4.0.png'),
  queue: asset('../../dist/visual-checks-3.4/queue-drawer-3.4.0.png'),
  lightsea: asset('../../dist/visual-checks-3.4-scene-pass/lightsea-moondust-fidelity-final-2.png'),
  lunar: asset('../../dist/visual-checks-3.4-scene-pass/lunar-mist-fidelity-final-2.png')
};

const images = {};
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
const easeInOut = (t) => {
  const x = clamp(t);
  return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const windowPulse = (time, start, end, edge = .22) => {
  const fadeIn = clamp((time - start) / edge);
  const fadeOut = clamp((end - time) / edge);
  return Math.min(fadeIn, fadeOut);
};

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

function roundedRect(x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawImageCover(image, x, y, width, height, options = {}) {
  const focusX = options.focusX ?? .5;
  const focusY = options.focusY ?? .5;
  const zoom = options.zoom ?? 1;
  const scale = Math.max(width / image.width, height / image.height) * zoom;
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = clamp(image.width * focusX - sourceWidth / 2, 0, image.width - sourceWidth);
  const sourceY = clamp(image.height * focusY - sourceHeight / 2, 0, image.height - sourceHeight);
  ctx.save();
  if (options.radius) {
    roundedRect(x, y, width, height, options.radius);
    ctx.clip();
  }
  if (options.filter) ctx.filter = options.filter;
  ctx.globalAlpha = options.alpha ?? 1;
  ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
  ctx.restore();
}

function drawBackdrop(image, time, options = {}) {
  const zoom = (options.zoom ?? 1.08) + Math.sin(time * .22) * .015;
  drawImageCover(image, -60, -70, W + 120, H + 140, {
    focusX: options.focusX ?? .5,
    focusY: options.focusY ?? .5,
    zoom,
    filter: `blur(${options.blur ?? 22}px) saturate(${options.saturate ?? .82}) brightness(${options.brightness ?? .48})`
  });
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(3,5,12,.38)');
  shade.addColorStop(.45, 'rgba(3,4,10,.08)');
  shade.addColorStop(1, 'rgba(2,3,8,.82)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
}

function drawVignette(strength = .82) {
  const gradient = ctx.createRadialGradient(W * .5, H * .48, W * .12, W * .5, H * .5, H * .72);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(.62, `rgba(0,0,0,${strength * .25})`);
  gradient.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
}

function drawGrain(time, alpha = .035) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#fff';
  const phase = Math.floor(time * 30);
  for (let index = 0; index < 420; index += 1) {
    const x = ((index * 733 + phase * 193) % W);
    const y = ((index * 419 + phase * 317) % H);
    const size = index % 11 === 0 ? 2 : 1;
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();
}

function drawParticles(time, color = '148,174,255', amount = 42) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let index = 0; index < amount; index += 1) {
    const seed = index * 17.31;
    const x = ((seed * 71 + time * (8 + index % 7)) % (W + 120)) - 60;
    const y = ((seed * 113 - time * (18 + index % 13)) % (H + 180) + H + 180) % (H + 180) - 90;
    const radius = 1 + (index % 5) * .55;
    const alpha = .08 + ((index * 29) % 11) / 60;
    ctx.fillStyle = `rgba(${color},${alpha})`;
    ctx.shadowColor = `rgba(${color},.55)`;
    ctx.shadowBlur = radius * 5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBrand(y, scale = 1, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(72, y);
  ctx.strokeStyle = '#91aaff';
  ctx.lineWidth = 7 * scale;
  ctx.lineCap = 'round';
  [-17, 0, 17].forEach((offset, index) => {
    const height = [30, 58, 42][index] * scale;
    ctx.beginPath();
    ctx.moveTo(offset * scale, -height / 2);
    ctx.lineTo(offset * scale, height / 2);
    ctx.stroke();
  });
  ctx.fillStyle = '#f4f6ff';
  ctx.font = `700 ${28 * scale}px ${FONT}`;
  ctx.letterSpacing = `${8 * scale}px`;
  ctx.fillText('RIPPLE', 50 * scale, 10 * scale);
  ctx.restore();
}

function drawKicker(text, x, y, alpha = 1, color = '#93aaff') {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.font = `700 25px ${FONT}`;
  ctx.letterSpacing = '7px';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawTitle(lines, x, y, size, alpha = 1, options = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = options.color || '#f8f9ff';
  ctx.textAlign = options.align || 'left';
  ctx.font = `${options.weight || 760} ${size}px ${FONT}`;
  ctx.shadowColor = options.glow || 'rgba(116,141,255,.28)';
  ctx.shadowBlur = options.shadowBlur ?? 24;
  const lineHeight = size * (options.lineHeight || 1.22);
  lines.forEach((line, index) => ctx.fillText(line, x, y + index * lineHeight));
  ctx.restore();
}

function drawSub(text, x, y, alpha = 1, options = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = options.color || 'rgba(236,240,255,.66)';
  ctx.textAlign = options.align || 'left';
  ctx.font = `${options.weight || 480} ${options.size || 31}px ${FONT}`;
  ctx.letterSpacing = options.spacing || '1px';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawPill(text, x, y, width, alpha = 1, accent = false) {
  ctx.save();
  ctx.globalAlpha = alpha;
  roundedRect(x, y, width, 72, 36);
  ctx.fillStyle = accent ? 'rgba(115,139,255,.22)' : 'rgba(11,14,26,.62)';
  ctx.fill();
  ctx.strokeStyle = accent ? 'rgba(151,170,255,.52)' : 'rgba(255,255,255,.13)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = accent ? '#dfe6ff' : 'rgba(240,242,255,.72)';
  ctx.font = `600 25px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(text, x + width / 2, y + 46);
  ctx.restore();
}

function drawGlassCard(image, x, y, width, height, options = {}) {
  const radius = options.radius ?? 38;
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.rotate(options.rotate || 0);
  ctx.scale(options.scale || 1, options.scale || 1);
  ctx.translate(-width / 2, -height / 2);
  ctx.shadowColor = 'rgba(0,0,0,.62)';
  ctx.shadowBlur = 70;
  ctx.shadowOffsetY = 28;
  roundedRect(0, 0, width, height, radius);
  ctx.fillStyle = 'rgba(8,10,18,.82)';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  drawImageCover(image, 0, 0, width, height, {
    focusX: options.focusX ?? .5,
    focusY: options.focusY ?? .5,
    zoom: options.zoom ?? 1,
    radius
  });
  roundedRect(0, 0, width, height, radius);
  ctx.strokeStyle = 'rgba(255,255,255,.2)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawScanline(time, alpha = .22) {
  const y = ((time * 390) % (H + 260)) - 130;
  const gradient = ctx.createLinearGradient(0, y - 120, 0, y + 120);
  gradient.addColorStop(0, 'rgba(125,149,255,0)');
  gradient.addColorStop(.5, `rgba(143,163,255,${alpha})`);
  gradient.addColorStop(1, 'rgba(125,149,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, y - 120, W, 240);
}

function drawGlitch(image, time, strength = 1) {
  const slices = 13;
  for (let index = 0; index < slices; index += 1) {
    const sliceY = index * H / slices;
    const sliceHeight = H / slices + 2;
    const offset = Math.sin(index * 7.3 + time * 73) * 22 * strength;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, sliceY, W, sliceHeight);
    ctx.clip();
    drawImageCover(image, offset, 0, W, H, { focusX: .5, focusY: .5, zoom: 1.08 });
    ctx.restore();
  }
}

function drawScene(time) {
  ctx.fillStyle = '#03050b';
  ctx.fillRect(0, 0, W, H);

  if (time < 2.45) {
    const local = time / 2.45;
    drawBackdrop(images.queue, time, { focusX: .82, blur: 28, brightness: .34, saturate: .6 });
    drawBrand(105, .78, .72);
    const enter = easeOut(local / .34);
    drawKicker('THE PROBLEM', 72, 360, enter);
    drawTitle(['歌单散落', '各个平台？'], 72, 478 + (1 - enter) * 70, 92, enter, { lineHeight: 1.12 });
    drawPill('本地曲库', 72, 800, 228, windowPulse(time, .55, 2.25), false);
    drawPill('平台收藏', 320, 840, 228, windowPulse(time, .78, 2.3), false);
    drawPill('在线搜索', 568, 790, 228, windowPulse(time, 1.02, 2.36), false);
    drawPill('播放队列', 816, 855, 200, windowPulse(time, 1.28, 2.4), false);
    drawSub('切来切去，音乐却越来越远。', 72, 1095, easeOut((time - 1.2) / .45), { size: 31 });
  } else if (time < 4.8) {
    const local = time - 2.45;
    drawBackdrop(images.lunar, time, { focusX: .67, focusY: .38, blur: 14, brightness: .5, saturate: .64 });
    const enter = easeOut(local / .4);
    drawKicker('LOCAL MUSIC', 72, 330, enter, '#a9b9ff');
    drawTitle(['本地音乐', '没歌词、没封面？'], 72, 455 + (1 - enter) * 60, 78, enter, { lineHeight: 1.18 });
    drawSub('断网之后，体验也跟着消失。', 72, 720, easeOut((local - .55) / .4), { size: 31 });
    drawGlassCard(images.finalUi, 92, 940, 896, 590, {
      scale: .94 + easeOut((local - .25) / .65) * .06,
      rotate: -.012,
      focusX: .43,
      focusY: .5
    });
  } else if (time < 6.65) {
    const local = time - 4.8;
    drawBackdrop(images.staged, time, { focusX: .54, blur: 22, brightness: .38, saturate: .72 });
    const enter = easeOut(local / .32);
    drawKicker('ENOUGH.', 72, 540, enter, '#ff9fb8');
    drawTitle(['播放器，', '只会「播放」？'], 72, 670 + (1 - enter) * 90, 88, enter, { lineHeight: 1.12 });
    const strike = easeOut((local - .65) / .4);
    ctx.save();
    ctx.globalAlpha = strike;
    ctx.strokeStyle = '#ff91b3';
    ctx.lineWidth = 9;
    ctx.shadowColor = '#ff5a92';
    ctx.shadowBlur = 25;
    ctx.beginPath();
    ctx.moveTo(68, 985);
    ctx.lineTo(965, 875);
    ctx.stroke();
    ctx.restore();
  } else if (time < 8.55) {
    const local = time - 6.65;
    const flash = clamp(1 - local / .26);
    drawBackdrop(images.cyber, time, { focusX: .52, focusY: .56, blur: 8, brightness: .68, saturate: 1.15, zoom: 1.02 });
    if (local < .18) drawGlitch(images.cyber, time, 1 - local / .18);
    ctx.fillStyle = `rgba(232,236,255,${flash * .65})`;
    ctx.fillRect(0, 0, W, H);
    drawVignette(.65);
    const enter = easeOut((local - .12) / .38);
    ctx.save();
    ctx.globalAlpha = enter;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = `800 136px ${FONT}`;
    ctx.letterSpacing = '17px';
    ctx.shadowColor = 'rgba(126,145,255,.8)';
    ctx.shadowBlur = 52;
    ctx.fillText('RIPPLE', W / 2, 840 + (1 - enter) * 80);
    ctx.restore();
    drawSub('让声音被看见', W / 2, 940, easeOut((local - .52) / .4), { align: 'center', size: 40, spacing: '8px', color: '#e7eaff' });
  } else if (time < 11.8) {
    const local = time - 8.55;
    drawBackdrop(images.cyberHigh, time, { focusX: .5, focusY: .62, blur: 3, brightness: .72, saturate: 1.1, zoom: 1.03 });
    drawVignette(.64);
    drawBrand(102, .72, .8);
    drawKicker('SONIC TOPOGRAPHY', 72, 300, easeOut(local / .4));
    drawTitle(['每个频段，', '都有自己的空间。'], 72, 410, 76, easeOut((local - .12) / .45), { lineHeight: 1.18 });
    const labels = [
      ['LOW', '核心起伏', 72, 910, '#9fa8ff'],
      ['MID', '螺旋推进', 390, 850, '#ce8dff'],
      ['HIGH', '外缘爆发', 705, 940, '#f0a6ff']
    ];
    labels.forEach(([title, subtitle, x, y, color], index) => {
      const alpha = easeOut((local - .65 - index * .18) / .38);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.font = `800 39px ${FONT}`;
      ctx.fillText(title, x, y);
      ctx.fillStyle = 'rgba(244,245,255,.66)';
      ctx.font = `500 25px ${FONT}`;
      ctx.fillText(subtitle, x, y + 48);
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha * .55;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + 82);
      ctx.lineTo(x + 238, y + 82);
      ctx.stroke();
      ctx.restore();
    });
    drawSub('低频 · 中频 · 高频独立驱动', 72, 1420, easeOut((local - 1.4) / .4), { size: 29, color: '#dde2ff' });
    drawSub('触发后，波纹像海浪一样扩散消失。', 72, 1480, easeOut((local - 1.65) / .4), { size: 27 });
  } else if (time < 14.75) {
    const local = time - 11.8;
    drawBackdrop(images.lightsea, time, { focusX: .46, blur: 15, brightness: .52, saturate: .9 });
    drawVignette(.7);
    drawGlassCard(images.lightsea, 56, 560, 650, 820, {
      focusX: .48,
      focusY: .55,
      rotate: -.025,
      scale: .94 + easeOut(local / .55) * .06
    });
    drawGlassCard(images.lunar, 482, 720, 548, 750, {
      focusX: .67,
      focusY: .42,
      rotate: .035,
      scale: .91 + easeOut((local - .18) / .6) * .09
    });
    drawKicker('MOOD, ALIVE.', 72, 300, easeOut(local / .42));
    drawTitle(['情绪，', '不只是背景。'], 72, 405, 82, easeOut((local - .08) / .45), { lineHeight: 1.12 });
    drawSub('忧郁光海 · 孤寂月潮 · 真实薄雾', 72, 1595, easeOut((local - 1.1) / .45), { size: 28, color: '#e1e5ff' });
  } else if (time < 17.85) {
    const local = time - 14.75;
    drawBackdrop(images.queue, time, { focusX: .82, blur: 24, brightness: .42, saturate: .72 });
    drawVignette(.74);
    drawKicker('ONE QUEUE', 72, 290, easeOut(local / .4));
    drawTitle(['本地 × 在线', '一个队列。'], 72, 395, 82, easeOut((local - .08) / .45), { lineHeight: 1.16 });
    drawGlassCard(images.queue, 90, 700, 900, 760, {
      focusX: .79,
      focusY: .5,
      zoom: 1.15,
      scale: .92 + easeOut((local - .25) / .62) * .08
    });
    drawPill('下一首播放', 72, 1550, 250, easeOut((local - 1.05) / .32), true);
    drawPill('场景收藏', 342, 1550, 220, easeOut((local - 1.2) / .32), true);
    drawPill('离线缓存', 582, 1550, 210, easeOut((local - 1.35) / .32), true);
    drawPill('桌面歌词', 812, 1550, 210, easeOut((local - 1.5) / .32), true);
  } else {
    const local = time - 17.85;
    drawBackdrop(images.staged, time, { focusX: .52, focusY: .58, blur: 8, brightness: .57, saturate: 1.02, zoom: 1.05 });
    drawVignette(.68);
    const enter = easeOut(local / .48);
    ctx.save();
    ctx.globalAlpha = enter;
    ctx.translate(W / 2, 575 + (1 - enter) * 80);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 320);
    halo.addColorStop(0, 'rgba(133,153,255,.25)');
    halo.addColorStop(1, 'rgba(133,153,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 320, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = `800 150px ${FONT}`;
    ctx.letterSpacing = '18px';
    ctx.shadowColor = 'rgba(121,145,255,.85)';
    ctx.shadowBlur = 54;
    ctx.fillText('RIPPLE', 0, 0);
    ctx.restore();
    drawSub('让声音被看见', W / 2, 700, easeOut((local - .28) / .45), { align: 'center', size: 43, spacing: '9px', color: '#eef0ff' });
    drawSub('本地自由度 × 在线便利性 × 沉浸式视听', W / 2, 790, easeOut((local - .55) / .45), { align: 'center', size: 27 });
    drawPill('WINDOWS · 现在开始', 315, 930, 450, easeOut((local - .85) / .4), true);
    drawSub('RIPPLE 3.4.0', W / 2, 1760, easeOut((local - 1.3) / .4), { align: 'center', size: 22, spacing: '6px', color: 'rgba(230,234,255,.55)' });
  }

  drawParticles(time, time > 17.8 ? '154,170,255' : '177,132,255', time > 6.6 ? 58 : 30);
  drawScanline(time, time > 6.6 ? .1 : .05);
  drawGrain(time);
}

function createNoiseBuffer(audioContext, seconds = 1.2) {
  const frameCount = Math.ceil(audioContext.sampleRate * seconds);
  const buffer = audioContext.createBuffer(1, frameCount, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  return buffer;
}

function createSoundtrack() {
  const audioContext = new AudioContext({ sampleRate: 48000 });
  const destination = audioContext.createMediaStreamDestination();
  const master = audioContext.createGain();
  master.gain.value = .72;
  master.connect(destination);
  const start = audioContext.currentTime + .08;

  const compressor = audioContext.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.knee.value = 18;
  compressor.ratio.value = 5;
  compressor.attack.value = .008;
  compressor.release.value = .28;
  compressor.connect(master);

  const droneFilter = audioContext.createBiquadFilter();
  droneFilter.type = 'lowpass';
  droneFilter.frequency.value = 640;
  droneFilter.Q.value = .7;
  droneFilter.connect(compressor);
  [42, 84, 126].forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    oscillator.type = index ? 'sine' : 'triangle';
    oscillator.frequency.value = frequency;
    oscillator.detune.value = index * 3 - 2;
    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime([.09, .035, .018][index], start + 1.2);
    gain.gain.setValueAtTime([.09, .035, .018][index], start + DURATION - 1.1);
    gain.gain.exponentialRampToValueAtTime(.0001, start + DURATION);
    oscillator.connect(gain).connect(droneFilter);
    oscillator.start(start);
    oscillator.stop(start + DURATION + .1);
  });

  const bed = audioContext.createBufferSource();
  bed.buffer = createNoiseBuffer(audioContext, 2.4);
  bed.loop = true;
  const bedFilter = audioContext.createBiquadFilter();
  bedFilter.type = 'bandpass';
  bedFilter.frequency.value = 1100;
  bedFilter.Q.value = .35;
  const bedGain = audioContext.createGain();
  bedGain.gain.value = .025;
  bed.connect(bedFilter).connect(bedGain).connect(compressor);
  bed.start(start);
  bed.stop(start + DURATION + .1);

  function impact(at, strength = 1) {
    const oscillator = audioContext.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(92, start + at);
    oscillator.frequency.exponentialRampToValueAtTime(31, start + at + .58);
    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(.0001, start + at);
    gain.gain.exponentialRampToValueAtTime(.42 * strength, start + at + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, start + at + .72);
    oscillator.connect(gain).connect(compressor);
    oscillator.start(start + at);
    oscillator.stop(start + at + .75);

    const noise = audioContext.createBufferSource();
    noise.buffer = createNoiseBuffer(audioContext, .7);
    const filter = audioContext.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2100, start + at);
    filter.frequency.exponentialRampToValueAtTime(280, start + at + .52);
    filter.Q.value = .8;
    const noiseGain = audioContext.createGain();
    noiseGain.gain.setValueAtTime(.0001, start + at);
    noiseGain.gain.exponentialRampToValueAtTime(.19 * strength, start + at + .009);
    noiseGain.gain.exponentialRampToValueAtTime(.0001, start + at + .62);
    noise.connect(filter).connect(noiseGain).connect(compressor);
    noise.start(start + at);
  }

  function whoosh(at, duration = .65, strength = 1) {
    const noise = audioContext.createBufferSource();
    noise.buffer = createNoiseBuffer(audioContext, duration + .1);
    const filter = audioContext.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(260, start + at);
    filter.frequency.exponentialRampToValueAtTime(4500, start + at + duration * .7);
    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(.0001, start + at);
    gain.gain.exponentialRampToValueAtTime(.12 * strength, start + at + duration * .45);
    gain.gain.exponentialRampToValueAtTime(.0001, start + at + duration);
    noise.connect(filter).connect(gain).connect(compressor);
    noise.start(start + at);
  }

  [0, 2.45, 4.8, 6.65, 8.55, 11.8, 14.75, 17.85].forEach((time, index) => {
    impact(time + .02, index === 3 || index === 7 ? 1.35 : .75);
    if (index > 0) whoosh(Math.max(0, time - .34), .58, index === 3 ? 1.35 : .82);
  });

  [8.9, 9.55, 10.2].forEach((at, index) => {
    const oscillator = audioContext.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = [196, 247, 330][index];
    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(.0001, start + at);
    gain.gain.exponentialRampToValueAtTime(.045, start + at + .02);
    gain.gain.exponentialRampToValueAtTime(.0001, start + at + .5);
    oscillator.connect(gain).connect(compressor);
    oscillator.start(start + at);
    oscillator.stop(start + at + .55);
  });

  [220, 277.18, 329.63].forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(.0001, start + 17.95);
    gain.gain.exponentialRampToValueAtTime(.06 / (index + 1), start + 18.2 + index * .08);
    gain.gain.exponentialRampToValueAtTime(.0001, start + 21.1);
    oscillator.connect(gain).connect(compressor);
    oscillator.start(start + 17.95);
    oscillator.stop(start + 21.15);
  });

  return { audioContext, stream: destination.stream };
}

async function renderPromo() {
  try {
    const entries = Object.entries(ASSETS);
    const loaded = await Promise.all(entries.map(([, url]) => loadImage(url)));
    entries.forEach(([key], index) => { images[key] = loaded[index]; });

    const videoStream = canvas.captureStream(FPS);
    const soundtrack = createSoundtrack();
    await soundtrack.audioContext.resume();
    const stream = new MediaStream([
      ...videoStream.getVideoTracks(),
      ...soundtrack.stream.getAudioTracks()
    ]);
    const preferredMime = 'video/mp4;codecs=avc1.42E01E,mp4a.40.2';
    const mimeType = MediaRecorder.isTypeSupported(preferredMime)
      ? preferredMime
      : 'video/mp4;codecs=avc1.42E01E';
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 14000000,
      audioBitsPerSecond: 192000
    });
    const chunks = [];
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data?.size) chunks.push(event.data);
    });
    const stopped = new Promise((resolve, reject) => {
      recorder.addEventListener('stop', resolve, { once: true });
      recorder.addEventListener('error', (event) => reject(event.error || new Error('MediaRecorder failed')), { once: true });
    });

    let startTime = 0;
    let lastProgress = -1;
    function frame(now) {
      if (!startTime) startTime = now;
      const time = Math.min(DURATION, (now - startTime) / 1000);
      drawScene(time);
      const progress = Math.floor(time / DURATION * 10) * 10;
      if (progress !== lastProgress) {
        lastProgress = progress;
        ipcRenderer.send('promo:progress', progress);
      }
      if (time < DURATION) requestAnimationFrame(frame);
      else setTimeout(() => recorder.stop(), 180);
    }

    drawScene(0);
    recorder.start(1000);
    requestAnimationFrame(frame);
    await stopped;
    const blob = new Blob(chunks, { type: mimeType });
    const bytes = await blob.arrayBuffer();
    await ipcRenderer.invoke('promo:save', bytes, {
      width: W,
      height: H,
      fps: FPS,
      duration: DURATION,
      mimeType,
      audioTracks: stream.getAudioTracks().length,
      videoTracks: stream.getVideoTracks().length
    });
  } catch (error) {
    ipcRenderer.send('promo:error', error?.stack || error?.message || String(error));
  }
}

renderPromo();


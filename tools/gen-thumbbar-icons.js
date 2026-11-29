'use strict';
// 生成 Windows 任务栏缩略图按钮的 16×16 白色图标 PNG。
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let c = 0xffffffff;
  for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(pixels, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const S = 16;
const canvas = () => Buffer.alloc(S * S * 4);
function put(px, x, y) {
  if (x < 0 || y < 0 || x >= S || y >= S) return;
  const o = (y * S + x) * 4;
  px[o] = 255; px[o + 1] = 255; px[o + 2] = 255; px[o + 3] = 255;
}
function fillRect(px, x0, y0, w, h) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(px, x, y); }
function fillTriangleRight(px, apexX, apexY, height, spread) {
  for (let i = 0; i < height; i++) {
    const width = Math.round((i / (height - 1)) * spread) + 1;
    for (let d = 0; d < width; d++) put(px, apexX + i, apexY - Math.floor(width / 2) + d);
  }
}
function fillTriangleLeft(px, apexX, apexY, height, spread) {
  for (let i = 0; i < height; i++) {
    const width = Math.round(((height - 1 - i) / (height - 1)) * spread) + 1;
    for (let d = 0; d < width; d++) put(px, apexX - i, apexY - Math.floor(width / 2) + d);
  }
}

const icons = {
  prev: (() => { const p = canvas(); fillRect(p, 3, 3, 2, 10); fillTriangleLeft(p, 13, 8, 8, 9); return p; })(),
  next: (() => { const p = canvas(); fillRect(p, 11, 3, 2, 10); fillTriangleRight(p, 3, 8, 8, 9); return p; })(),
  play: (() => { const p = canvas(); fillTriangleRight(p, 4, 8, 9, 10); return p; })(),
  pause: (() => { const p = canvas(); fillRect(p, 4, 3, 3, 10); fillRect(p, 9, 3, 3, 10); return p; })(),
};

const out = path.join(__dirname, '..', 'src', 'assets', 'thumbar');
fs.mkdirSync(out, { recursive: true });
for (const [name, px] of Object.entries(icons)) {
  fs.writeFileSync(path.join(out, name + '.png'), encodePng(px, S));
  console.log('wrote', name + '.png');
}

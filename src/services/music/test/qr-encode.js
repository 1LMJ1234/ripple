'use strict';
const assert = require('node:assert/strict');
const { qrMatrix, qrSvg, MAX_BYTES } = require('../../../qr-encode');

// 容量与尺寸（v1 ≤17 字节、v2 ≤32、v3 ≤53、v4 ≤78）
for (const [len, size] of [[10, 21], [20, 25], [40, 29], [70, 33]]) {
  const qr = qrMatrix('x'.repeat(len));
  assert.equal(qr.size, size, `size for ${len} bytes`);
}
assert.equal(qrMatrix('x'.repeat(MAX_BYTES + 1)), null, 'oversize rejected');

function at(qr, x, y) { return qr.modules[y * qr.size + x]; }

for (const text of ['HELLO', 'http://192.168.1.8:53210/#tk=9f2c1a77b3d84e05a6c19d0f3e2b4a55']) {
  const qr = qrMatrix(text);
  const { size } = qr;
  // 三个 finder：外环黑、次环白、中心 3×3 黑；分隔只查边界内侧
  for (const [cx, cy, sx, sy] of [[3, 3, 7, 3], [size - 4, 3, size - 8, 3], [3, size - 4, 3, size - 8]]) {
    assert.equal(at(qr, cx, cy), 1, 'finder center');
    assert.equal(at(qr, cx - 2, cy), 0, 'finder light ring');
    assert.equal(at(qr, cx - 3, cy), 1, 'finder dark ring');
    assert.equal(at(qr, sx, sy), 0, 'separator light');
  }
  // 时序图案：第 6 行/列交替且偶数位为黑
  for (let i = 8; i < size - 8; i += 2) {
    assert.equal(at(qr, i, 6), 1, 'timing row even dark');
    assert.equal(at(qr, 6, i), 1, 'timing col even dark');
    assert.equal(at(qr, i + 1, 6), 0, 'timing row odd light');
  }
  // 暗模块
  assert.equal(at(qr, 8, size - 8), 1, 'dark module');
  // 两份格式信息一致，且 XOR 0x5412 后等于 L 级掩码 0 的数据位
  const first = [], second = [];
  for (let i = 0; i <= 5; i += 1) first.push(at(qr, 8, i));
  first.push(at(qr, 8, 7), at(qr, 8, 8), at(qr, 7, 8));
  for (let i = 9; i < 15; i += 1) first.push(at(qr, 14 - i, 8));
  for (let i = 0; i < 8; i += 1) second.push(at(qr, size - 1 - i, 8));
  for (let i = 8; i < 15; i += 1) second.push(at(qr, 8, size - 15 + i));
  assert.deepEqual(first, second, 'two format copies identical');
  let value = 0;
  for (let i = 0; i < 15; i += 1) value |= first[i] << i;
  assert.equal((value ^ 0x5412) >>> 10, (1 << 3) | 0, 'format decodes to ECC=L mask=0');
  // 校正图形（v2+ 右下角）：中心黑、四角黑、正交邻位白
  if (size >= 25) {
    const c = size - 7;
    assert.equal(at(qr, c, c), 1, 'alignment center');
    assert.equal(at(qr, c + 2, c), 1, 'alignment ring');
    assert.equal(at(qr, c + 1, c), 0, 'alignment inner light');
  }
}
// SVG 输出包含合法路径且尺寸正确
const svg = qrSvg('HELLO', 4);
assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="84" height="84"/);
assert.ok(svg.includes('<path d="M'));
console.log('QR encode: structure, format info, capacity and svg output passed');

'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version='8.28.0',base='artifacts/qa-8.28',artifact=`dist/release-${version}/Ripple-${version}-Windows-x64.exe`;
const exe=fs.readFileSync(path.join(root,artifact)),sha256=crypto.createHash('sha256').update(exe).digest('hex');
const runs=['common','small','large'].map(size=>{
  const file=`${base}/release-${size}/record-house-qa.json`,r=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
  if(!r.ok||r.errors.length||r.checks.some(c=>!c.ok)||r.package?.sha256!==sha256||r.package.version!==version||!r.spectrum828||!r.aurora827||!r.blur825?.pressure||r.creative826?.outputs?.length!==4)throw Error('Incomplete final package checks '+size);
  if(size==='common'&&!r.studioQueuePan)throw Error('Missing studio regression');
  const gif=fs.readFileSync(path.join(root,base,'release-'+size,'828-native-motion.gif'));if(gif.length!==r.spectrum828.preview.bytes||gif.toString('ascii',0,6)!=='GIF89a'||gif.readUInt16LE(6)!==r.spectrum828.preview.width||gif.readUInt16LE(8)!==r.spectrum828.preview.height)throw Error('Invalid native preview '+size);
  return{size,file,checks:r.checks.length,conditions:r.conditions,package:r.package,spectrum:r.spectrum828};
});
const log=fs.readFileSync(path.join(root,base,'automated-tests.log'),'utf8');if(!log.includes('QQ_NATIVE_OK')||!log.includes('folded 3D mesh, real-onset deduplication')||!log.includes('real PNG/project disk round-trip'))throw Error('Tests incomplete');
const groups=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).scripts.test.split(' && ').length,checks=runs.reduce((n,r)=>n+r.checks,0);
fs.writeFileSync(path.join(root,base,'final-summary.json'),JSON.stringify({ok:true,version,bytes:exe.length,sha256,automatedGroups:groups,checks,runs},null,2));
const rows=runs.map(r=>{const p=r.spectrum.performance;return`| ${r.conditions.join(' × ')} | ${r.checks} | ${p.p95.toFixed(2)} ms | ${p.costP95.toFixed(2)} ms | ${p.sequences} / ${p.waves} | ${(r.spectrum.pixelChange*100).toFixed(1)}% |`;}).join('\n');
fs.writeFileSync(path.join(root,'AUDIT-8.28.0.md'),`# 8.28 光谱剧场验收

2026-10-17。用户要求重新制作不够动态、不够好看的舞台，本版替换极光画面构成。实现细节与边界见 [设计记录](docs/ripple-redesign/8.28-光谱剧场重制作.md)。

## 最终包

[Windows x64 便携包](${artifact})，${exe.length.toLocaleString('en-US')} 字节。SHA-256：\`${sha256}\`。

新舞台界面命名为“光谱剧场”，旧 aurora 标识用于兼容已有偏好。入口：歌词舞台 → 设计舞台 → 舞台镜头 → 光谱剧场。演出强度可选舒缓、现场、爆发；侧栏直达舞台配色。

## 已完成

- 立体折叠曲面、平滑顶点光照、连续色彩、移动背景彩光与纵深光迹；大字号歌词成为画面中心。
- 共用媒体时间的连续切句、推拉与转向，逐字高光继续支持真实词时间；普通歌词仅作装饰入场。
- 既有音频分析器的快速能量和 onset 事件驱动光带舒展、局部扩散光浪与镜头推进。去重每个事件、最多四道光浪、跳进度清除旧波；没有副歌识别或人为伪造鼓点。
- 暖白/暗夜、减少动态、暂停、跨空间退场、旧舞台和既有菜单保持可用。
- 两个受限图层，各约 100 万像素以内；784 个曲面四边形，共 4704 个三角形顶点，一次 GPU 绘制。共用现有调度，最高 60 FPS，不新增 RAF 或音频上下文。上下文丢失回退同一 Canvas 几何，恢复后重建 GPU 资源。

## 最终 EXE 实测

${groups} 组自动测试通过。三个窗口共 ${checks} 项断言通过、渲染异常为零，启动与重启均核对 ${runs[0].package.files} 个运行时文件。三次使用同一 SHA-256 的最终 EXE。

| 窗口 | 断言 | 播放帧间隔 P95 | 舞台回调 P95 | 真实事件 / 同时光浪峰值 | 外侧画面变化 |
|---|---:|---:|---:|---:|---:|
${rows}

3.8 秒短测使用原创 12 秒合成打击乐 WAV，在真实播放与分析器上采样，不模拟事件变量。最高同时五个歌词节点、四道光浪。帧率数据为本机短测，不代表所有硬件或长时间运行表现；回调耗时未包含全部异步 GPU 时间。

原生专项覆盖三档强度、真实鼓点响应、实际窗口像素变化、GPU 上下文丢失/恢复、减少动态、放大字体安全区及两个图层停绘。继续执行 8.27 歌词/配色/时序回归、8.26 工坊和展映、8.25 拼贴中心清晰与五千曲压力检查；普通窗口另跑原有聆听、阅读、材质、键盘和队列检查。

GIF 预览由真实 Electron 窗口 24 帧组成，降低分辨率、色阶与预览帧率；未以合成设计图代替应用画面。测试音频、歌词、封面及配置均为隔离素材，不操作用户私人曲库。PNG/工程回归走实际文件服务，不自动操作 Windows 文件选择器；本次未重新验证真实在线账号授权。

## 画面

[真实窗口动态预览](${base}/release-common/828-native-motion.gif)

![光谱剧场](${base}/release-common/828-dark-1.15.png)

![暖白剧场](${base}/release-common/828-light-1.15.png)

8.27 和以前发布包保留用于回退。
`);
fs.writeFileSync(path.join(root,'RELEASE-8.28.0.md'),`# Ripple 8.28.0 · 光谱剧场

[下载 Windows x64 便携包](${artifact})。正常退出旧版后运行。

歌词舞台 → 设计舞台 → 舞台镜头 → 光谱剧场。当前使用极光舞台的配置自动呈现重做画面，其他已有舞台选择保持。

- 立体折光曲面、纵深光迹和更大的主歌词。
- 持续推拉/转向、连续切句、真实鼓点光浪与局部空间舒展。
- 舒缓 / 现场 / 爆发三档演出强度；四种配色、暖白与暗夜。
- 暂停、减少动态及跨空间停绘；GPU 上下文丢失可回退并恢复。

[真实窗口动态预览](${base}/release-common/828-native-motion.gif)。${groups} 组自动测试、三个窗口共 ${checks} 个断言通过；指标与限制见 [验收](AUDIT-8.28.0.md)。

SHA-256：\`${sha256}\`。8.27.0 保留。
`);
console.log(JSON.stringify({ok:true,version,bytes:exe.length,sha256,checks,groups,runs:runs.map(r=>({size:r.size,checks:r.checks,...r.spectrum.performance,pixelChange:r.spectrum.pixelChange}))},null,2));

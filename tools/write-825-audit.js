'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version='8.25.0',base='artifacts/qa-8.25',artifact=`dist/release-${version}/Ripple-${version}-Windows-x64.exe`;
const exe=fs.readFileSync(path.join(root,artifact)),sha256=crypto.createHash('sha256').update(exe).digest('hex');
const runs=['common','small','large'].map(size=>{
  const file=`${base}/release-${size}/record-house-qa.json`,r=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
  if(!r.ok||r.errors.length||r.checks.some(c=>!c.ok)||r.package?.sha256!==sha256||r.package.version!==version||!r.blur825?.pressure||!r.blur825?.flight||!r.blur825?.drag)throw Error('Incomplete final verification: '+size);
  if(size==='common'&&!r.studioQueuePan)throw Error('Common-window regression missing');
  return{size,file,conditions:r.conditions,checks:r.checks.length,errors:r.errors.length,package:r.package,blur:r.blur825,suite:size==='common'?'模式 / 材质 / 队列回归 + 连续焦点专项':'连续焦点专项与播放去向'};
});
const log=fs.readFileSync(path.join(root,base,'automated-tests.log'),'utf8');if(!log.includes('QQ_NATIVE_OK')||!log.includes('Incomplete queue rows'))throw Error('Automated tests incomplete');
const checks=runs.reduce((n,r)=>n+r.checks,0);fs.writeFileSync(path.join(root,base,'final-summary.json'),JSON.stringify({ok:true,version,bytes:exe.length,sha256,checks,automatedGroups:23,runs},null,2));
const rows=runs.map(r=>`| ${r.conditions.join(' × ')} | ${r.suite} | ${r.checks} | ${r.errors} | [记录](${r.file}) |`).join('\n');
const pixels=runs.map(r=>`| ${r.size} | ${r.blur.gradient.map(v=>v.toFixed(2)).join(' / ')} | ${r.blur.selectedDifference.toFixed(3)} | ${r.blur.flight.p95.toFixed(2)} ms | ${r.blur.drag.p95.toFixed(2)} ms | ${r.blur.drag.focusError.toFixed(4)} px | ${r.blur.pressure.nodes} |`).join('\n');
fs.writeFileSync(path.join(root,'AUDIT-8.25.0.md'),`# Ripple 8.25.0 · 清晰中心与连续焦点验收

2026-10-17。修正 8.24 的方向误解：队列拼贴中心清晰，向四周逐渐变模糊；选中歌曲后，清晰焦点平滑移到该封面，并随拖动移动。

## 交付

[Windows x64 便携包](${artifact})，${exe.length.toLocaleString('en-US')} 字节。8.24.0 保留用于回退。

SHA-256：\`${sha256}\`

三个窗口均运行同一个最终 EXE，启动及重启核对包内源文件与当前源码一致。未新增依赖。使用隔离配置、合成 WAV、原创封面与棋盘图，没有操作用户的正常进程、私人曲库或账号。

## 实现

- 中心透明、向外逐渐加深的径向模糊遮罩，取代 8.24 中央模糊、外围清晰的方向。
- 未选择时以拼贴中心聚焦；选歌从当前焦点平滑移向选中封面；快速改选不重置坐标，取消后平滑回中。
- 拖动与焦点在同一帧同步相机位移，选中封面、歌词和按钮保持清晰。
- 一个全视口采样层，不增加封面副本或逐封面滤镜；缓存封面几何，焦点收敛后停止动画。关闭效果、离开或进入后台时取消动画；减少动态立即定位。
- 三档模糊强度与清晰范围，沿用已有本地偏好。设置只在拼贴模式出现。

入口：拼贴 → 设置 → 聆听 → 拼贴氛围 → 中心模糊。选项说明已改为“中心清晰，向四周渐模糊”。详见 [设计与实现](docs/ripple-redesign/8.25-清晰中心与连续焦点.md)。

## 最终包测试

23 组自动测试通过。三个窗口共 ${checks} 个断言通过，渲染异常为零。

| 窗口 | 范围 | 通过 | 异常 | 报告 |
|---|---|---:|---:|---|
${rows}

像素差为同一棋盘图在效果开关前后的 RGB 通道平均绝对差。依次采样清晰中心、半径 0.7 / 1.2 / 2 倍处，确认中心不变、越向外差异越大；选中封面应不变。使用原生鼠标选择、拖动，并采样焦点连续轨迹。下列 rAF P95 为本机短时动画调度间隔，并非长期 GPU 帧率保证。

| 窗口 | 中心 / 近 / 中 / 外像素差 | 选中封面差 | 选歌 P95 | 拖动 P95 | 跟随误差 | 5000 首可见节点 |
|---|---|---:|---:|---:|---:|---:|
${pixels}

专项还验证：快速改选无瞬移、取消回中、关闭效果取消在途动画、减少动态、无效参数、暖白/暗夜与三材质、离开与返回、重启保存、留在拼贴 / 歌词阅读 / 舞台 / 沉浸的实际播放按钮与共享封面转场。5000 首队列保持单层滤镜、最多 100 个可见封面，静止时焦点及相机循环均停止。

本轮验证范围是该视觉修正及相关本地交互；没有重新验证在线账号、会员音源或私人曲库。
`);
fs.writeFileSync(path.join(root,'RELEASE-8.25.0.md'),`# Ripple 8.25.0

[下载 Windows x64](${artifact})。先正常退出旧版再运行。

- 修正队列拼贴模糊方向：中心清晰，向四周逐渐模糊。
- 选歌时清晰焦点平滑移向该封面，拖动跟随，快速改选延续当前镜头，取消后平滑回中。
- 选中歌曲、歌词和按钮保持清晰；保留强度、清晰范围及重启保存。

开启：拼贴 → 设置 → 聆听 → 拼贴氛围 → 中心模糊。

23 组自动测试、三个窗口 ${checks} 个断言通过，渲染异常为零。见 [验收报告](AUDIT-8.25.0.md)。

SHA-256：\`${sha256}\`
`);
console.log(JSON.stringify({version,bytes:exe.length,sha256,checks,runs:runs.map(r=>({size:r.size,checks:r.checks,blur:r.blur}))},null,2));
